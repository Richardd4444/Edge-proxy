// Package rules owns validation and deterministic evaluation for both planes.
package rules

import (
	"fmt"
	"net/http"
	"net/netip"
	"regexp"
	"sort"
	"strings"
	"sync"
)

type IP struct {
	Mode  string   `json:"mode"`
	Allow []string `json:"allow"`
	Deny  []string `json:"deny"`
}
type Rate struct {
	Algorithm string `json:"algorithm,omitempty"`
	Key       string `json:"key"`
	Limit     int    `json:"limit"`
	Window    int    `json:"window_seconds"`
	Burst     int    `json:"burst"`
	Failure   string `json:"on_store_failure,omitempty"`
}
type Global struct {
	IP   IP   `json:"ip"`
	Rate Rate `json:"rate_limit"`
}
type Match struct {
	Type    string   `json:"type"`
	Pattern string   `json:"pattern"`
	Methods []string `json:"methods,omitempty"`
}
type Rule struct {
	ID       string `json:"id"`
	Match    Match  `json:"match"`
	Priority int    `json:"priority,omitempty"`
	IP       *IP    `json:"ip,omitempty"`
	Rate     *Rate  `json:"rate_limit,omitempty"`
}
type Config struct {
	Global Global `json:"global"`
	Paths  []Rule `json:"paths"`
}
type Issue struct {
	Path    string `json:"path"`
	Message string `json:"message"`
}
type Resolved struct {
	ID         string
	IP         IP
	Rate       Rate
	IPSource   string
	RateSource string
	Shadowed   []string
}

var idPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)
var headerPattern = regexp.MustCompile("^[!#$%&'*+.^_`|~0-9A-Za-z-]+$")

func Default() Config {
	return Config{Global: Global{IP: IP{Mode: "off", Allow: []string{}, Deny: []string{}}, Rate: Rate{Algorithm: "token_bucket", Key: "ip", Limit: 100, Window: 60, Burst: 0, Failure: "fail_closed"}}, Paths: []Rule{}}
}
func prefix(s string) (netip.Prefix, error) {
	if p, e := netip.ParsePrefix(s); e == nil {
		return p.Masked(), nil
	}
	a, e := netip.ParseAddr(s)
	if e != nil {
		return netip.Prefix{}, e
	}
	return netip.PrefixFrom(a, a.BitLen()), nil
}
func Validate(c Config) []Issue {
	out := []Issue{}
	add := func(p, m string) { out = append(out, Issue{p, m}) }
	checkIP := func(p string, r IP) {
		if r.Mode != "off" && r.Mode != "denylist" && r.Mode != "allowlist" {
			add(p+".mode", "Modo de IP inválido")
		}
		for _, v := range append(append([]string{}, r.Allow...), r.Deny...) {
			if _, e := prefix(v); e != nil {
				add(p, "IP o CIDR inválido: "+v)
			}
		}
	}
	checkRate := func(p string, r Rate) {
		if r.Algorithm != "token_bucket" && r.Algorithm != "sliding_window" {
			add(p+".algorithm", "Algoritmo inválido")
		}
		if r.Limit < 1 || r.Limit > 1000000 || r.Window < 1 || r.Window > 86400 || r.Burst < 0 || r.Burst > 1000000 {
			add(p, "Límite, ventana o burst fuera de rango")
		}
		if r.Failure != "fail_open" && r.Failure != "fail_closed" {
			add(p+".on_store_failure", "Política inválida")
		}
		if r.Key != "ip" && r.Key != "global" && !(strings.HasPrefix(r.Key, "header:") && headerPattern.MatchString(strings.TrimPrefix(r.Key, "header:"))) {
			add(p+".key", "Clave inválida")
		}
	}
	checkIP("global.ip", c.Global.IP)
	checkRate("global.rate_limit", c.Global.Rate)
	if len(c.Paths) > 500 {
		add("paths", "Máximo 500 reglas")
	}
	ids := map[string]bool{}
	for i, r := range c.Paths {
		p := fmt.Sprintf("paths.%d", i)
		if !idPattern.MatchString(r.ID) || ids[r.ID] {
			add(p+".id", "ID inválido o duplicado")
		}
		ids[r.ID] = true
		if !strings.HasPrefix(r.Match.Pattern, "/") || len(r.Match.Pattern) > 2048 {
			add(p+".match.pattern", "El path debe comenzar por / y tener máximo 2048 caracteres")
		}
		switch r.Match.Type {
		case "exact", "prefix", "glob":
		default:
			add(p+".match.type", "Tipo inválido")
		}
		for _, m := range r.Match.Methods {
			if !strings.Contains("|GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|", "|"+m+"|") {
				add(p+".match.methods", "Método inválido")
			}
		}
		if r.IP != nil {
			checkIP(p+".ip", *r.IP)
		}
		if r.Rate != nil {
			checkRate(p+".rate_limit", mergeRate(c.Global.Rate, *r.Rate))
		}
		for j := 0; j < i; j++ {
			q := c.Paths[j]
			if q.Match.Type == r.Match.Type && q.Match.Pattern == r.Match.Pattern && q.Priority == r.Priority && methodsOverlap(q.Match.Methods, r.Match.Methods) {
				add(p+".match", "Conflicto de precedencia con "+q.ID)
			}
		}
	}
	return out
}
func methodsOverlap(a, b []string) bool {
	if len(a) == 0 || len(b) == 0 {
		return true
	}
	for _, x := range a {
		for _, y := range b {
			if x == y {
				return true
			}
		}
	}
	return false
}
func mergeRate(g, p Rate) Rate {
	if p.Algorithm == "" {
		p.Algorithm = g.Algorithm
	}
	if p.Failure == "" {
		p.Failure = g.Failure
	}
	return p
}

// globs caches compiled patterns: Resolve runs on every request and patterns only change on publish.
var globs sync.Map

// globMatch mirrors globToRegExp in the admin UI so its preview and the proxy agree:
// ** matches across segments, * and ? stay within one, everything else is literal.
func globMatch(pattern, uri string) bool {
	if re, ok := globs.Load(pattern); ok {
		return re.(*regexp.Regexp).MatchString(uri)
	}
	var b strings.Builder
	b.WriteString("^")
	for i := 0; i < len(pattern); i++ {
		switch {
		case pattern[i] == '*' && i+1 < len(pattern) && pattern[i+1] == '*':
			b.WriteString(".*")
			i++
		case pattern[i] == '*':
			b.WriteString("[^/]*")
		case pattern[i] == '?':
			b.WriteString("[^/]")
		default:
			b.WriteString(regexp.QuoteMeta(pattern[i : i+1]))
		}
	}
	b.WriteString("$")
	re := regexp.MustCompile(b.String())
	globs.Store(pattern, re)
	return re.MatchString(uri)
}
func rank(r Rule) int {
	switch r.Match.Type {
	case "exact":
		return 3
	case "prefix":
		return 2
	}
	return 1
}
func Resolve(c Config, method, uri string) Resolved {
	matches := []Rule{}
	for _, r := range c.Paths {
		if len(r.Match.Methods) > 0 && !methodsOverlap(r.Match.Methods, []string{method}) {
			continue
		}
		ok := false
		switch r.Match.Type {
		case "exact":
			ok = uri == r.Match.Pattern
		case "prefix":
			ok = strings.HasPrefix(uri, r.Match.Pattern)
		case "glob":
			ok = globMatch(r.Match.Pattern, uri)
		}
		if ok {
			matches = append(matches, r)
		}
	}
	sort.Slice(matches, func(i, j int) bool {
		a, b := matches[i], matches[j]
		if rank(a) != rank(b) {
			return rank(a) > rank(b)
		}
		if a.Match.Type == "prefix" && len(a.Match.Pattern) != len(b.Match.Pattern) {
			return len(a.Match.Pattern) > len(b.Match.Pattern)
		}
		if a.Priority != b.Priority {
			return a.Priority > b.Priority
		}
		return a.ID < b.ID
	})
	out := Resolved{ID: "global", IP: c.Global.IP, Rate: c.Global.Rate, IPSource: "global", RateSource: "global", Shadowed: []string{}}
	if len(matches) > 0 {
		r := matches[0]
		out.ID = r.ID
		if r.IP != nil {
			out.IP = *r.IP
			out.IPSource = "path"
		}
		if r.Rate != nil {
			out.Rate = mergeRate(c.Global.Rate, *r.Rate)
			out.RateSource = "path"
		}
		for _, r := range matches[1:] {
			out.Shadowed = append(out.Shadowed, r.ID)
		}
	}
	return out
}
func Allowed(r IP, a netip.Addr) (bool, *string) {
	if r.Mode == "off" {
		return true, nil
	}
	for _, v := range r.Deny {
		p, e := prefix(v)
		if e == nil && p.Contains(a.Unmap()) {
			return false, &v
		}
	}
	if r.Mode == "denylist" {
		return true, nil
	}
	for _, v := range r.Allow {
		p, e := prefix(v)
		if e == nil && p.Contains(a.Unmap()) {
			return true, &v
		}
	}
	return false, nil
}
func ClientKey(r Rate, ip string, h http.Header) string {
	if r.Key == "global" {
		return "global"
	}
	if strings.HasPrefix(r.Key, "header:") {
		return h.Get(strings.TrimPrefix(r.Key, "header:"))
	}
	return ip
}
