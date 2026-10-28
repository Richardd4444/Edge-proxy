package admin

import (
	"context"
	"edgeproxy/internal/rules"
	"edgeproxy/internal/store"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/aws/aws-lambda-go/events"
	"net/http"
	"net/netip"
	"sort"
	"strconv"
	"strings"
	"time"
)

type API struct {
	DB *store.DB
	// ReadOnlyClient is the Cognito app client of the MCP; its tokens never write, whatever the user's group.
	ReadOnlyClient string
}

func response(code int, v any) events.APIGatewayV2HTTPResponse {
	b, _ := json.Marshal(v)
	return events.APIGatewayV2HTTPResponse{StatusCode: code, Headers: map[string]string{"content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff"}, Body: string(b)}
}
func fail(code int, msg string) events.APIGatewayV2HTTPResponse {
	return response(code, map[string]any{"message": msg, "code": http.StatusText(code)})
}
func (a *API) Handle(ctx context.Context, r events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, error) {
	// Only the unauthenticated OPTIONS route reaches here without claims; API Gateway adds the CORS headers.
	if r.RequestContext.HTTP.Method == "OPTIONS" {
		return events.APIGatewayV2HTTPResponse{StatusCode: 204}, nil
	}
	claims := map[string]string{}
	if r.RequestContext.Authorizer != nil && r.RequestContext.Authorizer.JWT != nil {
		claims = r.RequestContext.Authorizer.JWT.Claims
	}
	groups := strings.FieldsFunc(claims["cognito:groups"], func(r rune) bool { return r == '[' || r == ']' || r == ',' || r == ' ' || r == '"' })
	editor, viewer := false, false
	for _, group := range groups {
		editor = editor || group == "edge-admin"
		viewer = viewer || group == "edge-viewer"
	}
	if a.ReadOnlyClient != "" && claims["client_id"] == a.ReadOnlyClient {
		editor, viewer = false, editor || viewer
	}
	if claims["sub"] == "" || claims["token_use"] != "access" {
		return fail(401, "Autenticación requerida"), nil
	}
	if !editor && !viewer {
		return fail(403, "Sin acceso"), nil
	}
	method, p := r.RequestContext.HTTP.Method, r.RawPath
	if method != "GET" && p != "/v1/simulate" && !editor {
		return fail(403, "Solo lectura"), nil
	}
	if len(r.Body) > 180000 {
		return fail(413, "Configuración demasiado grande"), nil
	}
	s, e := a.DB.Load(ctx)
	if e != nil {
		return fail(503, "Configuración no disponible"), nil
	}
	old := s.Draft.Revision
	decode := func(v any) bool { return json.Unmarshal([]byte(r.Body), v) == nil }
	save := func(v *store.Version) events.APIGatewayV2HTTPResponse {
		if issues := rules.Validate(s.Draft.Config); len(issues) > 0 {
			return response(422, map[string]any{"message": "Configuración inválida", "errors": issues})
		}
		s.Draft.Revision++
		e := a.DB.Save(ctx, s, old, v)
		if errors.Is(e, store.ErrConflict) {
			return fail(409, "El borrador cambió; recarga e intenta de nuevo")
		}
		if e != nil {
			return fail(503, "No fue posible guardar")
		}
		if v != nil {
			return response(200, v)
		}
		return response(200, s.Draft)
	}
	if (strings.HasPrefix(p, "/v1/draft/") && method != "GET") || (p == "/v1/versions" && method == "POST") {
		rev, _ := strconv.Atoi(strings.Trim(r.Headers["if-match"], "\""))
		if rev != old {
			return fail(409, "El borrador cambió; recarga e intenta de nuevo"), nil
		}
	}
	switch {
	case p == "/v1/draft" && method == "GET":
		return response(200, s.Draft), nil
	case p == "/v1/draft" && method == "DELETE":
		s.Draft.Config = s.Active.Config
		s.Draft.Dirty = false
		return save(nil), nil
	case p == "/v1/draft/global" && method == "PUT":
		if !decode(&s.Draft.Config.Global) {
			return fail(422, "JSON inválido"), nil
		}
		s.Draft.Dirty = true
		return save(nil), nil
	case p == "/v1/draft/paths" && method == "POST":
		var v rules.Rule
		if !decode(&v) {
			return fail(422, "JSON inválido"), nil
		}
		s.Draft.Config.Paths = append(s.Draft.Config.Paths, v)
		s.Draft.Dirty = true
		return save(nil), nil
	case strings.HasPrefix(p, "/v1/draft/paths/") && (method == "PUT" || method == "DELETE"):
		id := strings.TrimPrefix(p, "/v1/draft/paths/")
		i := -1
		for n, v := range s.Draft.Config.Paths {
			if v.ID == id {
				i = n
				break
			}
		}
		if i < 0 {
			return fail(404, "Regla no encontrada"), nil
		}
		if method == "DELETE" {
			s.Draft.Config.Paths = append(s.Draft.Config.Paths[:i], s.Draft.Config.Paths[i+1:]...)
		} else {
			var v rules.Rule
			if !decode(&v) || v.ID != id {
				return fail(422, "ID inválido"), nil
			}
			s.Draft.Config.Paths[i] = v
		}
		s.Draft.Dirty = true
		return save(nil), nil
	case p == "/v1/versions" && method == "GET":
		raw, e := a.DB.List(ctx, "version#")
		if e != nil {
			return fail(503, "Historial no disponible"), nil
		}
		vs := []store.Version{}
		for _, b := range raw {
			var v store.Version
			if json.Unmarshal(b, &v) == nil {
				v.Active = v.Version == s.Active.Version
				vs = append(vs, v)
			}
		}
		sort.Slice(vs, func(i, j int) bool { return vs[i].Version > vs[j].Version })
		return response(200, vs), nil
	case strings.HasPrefix(p, "/v1/versions/") && method == "GET":
		n, e := strconv.Atoi(strings.TrimPrefix(p, "/v1/versions/"))
		if e != nil {
			return fail(404, "Versión inválida"), nil
		}
		var v store.Version
		if e = a.DB.Get(ctx, fmt.Sprintf("version#%09d", n), &v); e != nil {
			return fail(404, "Versión no encontrada"), nil
		}
		v.Active = v.Version == s.Active.Version
		return response(200, v), nil
	case method == "POST" && (p == "/v1/versions" || strings.HasSuffix(p, "/rollback")):
		var body struct {
			Comment string `json:"comment"`
		}
		if !decode(&body) || len(strings.TrimSpace(body.Comment)) < 1 || len(body.Comment) > 1000 {
			return fail(422, "Comentario requerido (máximo 1000 caracteres)"), nil
		}
		v := store.Version{Version: s.Active.Version + 1, PublishedAt: time.Now().UTC().Format(time.RFC3339), PublishedBy: claims["sub"], Comment: body.Comment, Kind: "publish", Active: true, Config: s.Draft.Config}
		if p != "/v1/versions" {
			n, e := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(p, "/v1/versions/"), "/rollback"))
			if e != nil {
				return fail(404, "Versión inválida"), nil
			}
			var prev store.Version
			if a.DB.Get(ctx, fmt.Sprintf("version#%09d", n), &prev) != nil {
				return fail(404, "Versión no encontrada"), nil
			}
			v.Config = prev.Config
			v.Kind = "rollback"
			v.RollbackOf = &n
		}
		s.Active = v
		s.Draft.Config = v.Config
		s.Draft.Based = v.Version
		s.Draft.Dirty = false
		return save(&v), nil
	case p == "/v1/simulate" && method == "POST":
		var b struct {
			IP      string            `json:"ip"`
			Method  string            `json:"method"`
			Path    string            `json:"path"`
			Headers map[string]string `json:"headers"`
			Target  string            `json:"target"`
		}
		if !decode(&b) {
			return fail(422, "JSON inválido"), nil
		}
		ip, e := netip.ParseAddr(b.IP)
		if e != nil || !strings.HasPrefix(b.Path, "/") || (b.Target != "active" && b.Target != "draft") {
			return fail(422, "IP, path o destino inválido"), nil
		}
		c := s.Active.Config
		var ver any = s.Active.Version
		if b.Target == "draft" {
			c = s.Draft.Config
			ver = "draft"
		}
		rr := rules.Resolve(c, b.Method, b.Path)
		ok, entry := rules.Allowed(rr.IP, ip)
		decision, code := "allowed", 200
		if !ok {
			decision, code = "blocked_ip", 403
		}
		var id any
		if rr.ID != "global" {
			id = rr.ID
		}
		return response(200, map[string]any{"decision": decision, "status_code": code, "matched_rule_id": id, "shadowed_rule_ids": rr.Shadowed, "evaluated_version": ver, "ip": map[string]any{"source": rr.IPSource, "mode": rr.IP.Mode, "matched_entry": entry}, "rate_limit": map[string]any{"source": rr.RateSource, "counter_key": rr.ID + ":" + rr.Rate.Key, "limit": rr.Rate.Limit, "window_seconds": rr.Rate.Window, "burst": rr.Rate.Burst, "algorithm": rr.Rate.Algorithm, "on_store_failure": rr.Rate.Failure, "remaining": nil}, "explanation": []string{"Regla: " + rr.ID, "IP: " + decision, "Dry-run: no consume ni modifica contadores; remaining es desconocido"}}), nil
	case p == "/v1/status" && method == "GET":
		raw, e := a.DB.List(ctx, "instance#")
		if e != nil {
			return fail(503, "Estado no disponible"), nil
		}
		instances := []map[string]any{}
		metrics := map[string]map[string]any{}
		for _, b := range raw {
			var v map[string]any
			if json.Unmarshal(b, &v) != nil {
				continue
			}
			last, _ := time.Parse(time.RFC3339, fmt.Sprint(v["last_seen"]))
			if time.Since(last) > 5*time.Minute {
				continue
			}
			v["healthy"] = time.Since(last) < 45*time.Second
			instances = append(instances, v)
			if ms, ok := v["metrics"].([]any); ok {
				for _, m := range ms {
					mm := m.(map[string]any)
					minute := mm["minute"].(string)
					if metrics[minute] == nil {
						metrics[minute] = map[string]any{"minute": minute, "requests": float64(0), "blocked_ip": float64(0), "rate_limited": float64(0)}
					}
					for _, k := range []string{"requests", "blocked_ip", "rate_limited"} {
						metrics[minute][k] = metrics[minute][k].(float64) + mm[k].(float64)
					}
				}
			}
			delete(v, "metrics")
		}
		rows := []map[string]any{}
		for _, v := range metrics {
			rows = append(rows, v)
		}
		sort.Slice(rows, func(i, j int) bool { return rows[i]["minute"].(string) < rows[j]["minute"].(string) })
		return response(200, map[string]any{"active_version": s.Active.Version, "generated_at": time.Now().UTC().Format(time.RFC3339), "instances": instances, "metrics": rows}), nil
	}
	return fail(404, "Ruta no encontrada"), nil
}
