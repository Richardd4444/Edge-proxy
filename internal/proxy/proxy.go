package proxy

import (
	"context"
	"crypto/rand"
	"edgeproxy/internal/rules"
	"edgeproxy/internal/store"
	"edgeproxy/internal/telemetry"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/redis/go-redis/v9"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/trace"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type Snapshot struct {
	Version int
	Config  rules.Config
	Reload  string
}
type Proxy struct {
	DB           *store.DB
	Redis        *redis.Client
	Current      atomic.Pointer[Snapshot]
	Reverse      *httputil.ReverseProxy
	Trusted      []netip.Prefix
	Instance, AZ string
	mu           sync.Mutex
	minutes      map[string]map[string]any
	transport    *transport
}
type timing struct{ upstream time.Duration }
type timingKey struct{}
type transport struct {
	base      http.RoundTripper
	mu        sync.Mutex
	failures  int
	openUntil time.Time
	probing   bool
}

func (t *transport) RoundTrip(r *http.Request) (*http.Response, error) {
	t.mu.Lock()
	if time.Now().Before(t.openUntil) || t.probing {
		t.mu.Unlock()
		return nil, errors.New("upstream circuit open")
	}
	probe := !t.openUntil.IsZero()
	if probe {
		t.probing = true
	}
	t.mu.Unlock()
	start := time.Now()
	var resp *http.Response
	var err error
	tries := 1
	if (r.Method == "GET" || r.Method == "HEAD" || r.Method == "OPTIONS") && (r.Body == nil || r.Body == http.NoBody) {
		tries = 3
	}
	for i := 0; i < tries; i++ {
		ctx, span := otel.Tracer("edge").Start(r.Context(), "upstream", trace.WithSpanKind(trace.SpanKindClient))
		req := r.Clone(ctx)
		otel.GetTextMapPropagator().Inject(ctx, propagation.HeaderCarrier(req.Header))
		resp, err = t.base.RoundTrip(req)
		span.End()
		if err == nil && (resp.StatusCode < 500 || i == tries-1) {
			break
		}
		if i < tries-1 {
			if resp != nil {
				io.Copy(io.Discard, io.LimitReader(resp.Body, 65536))
				resp.Body.Close()
			}
			timer := time.NewTimer(time.Duration(25*(1<<i)+int(time.Now().UnixNano()%25)) * time.Millisecond)
			select {
			case <-r.Context().Done():
				timer.Stop()
				err = r.Context().Err()
			case <-timer.C:
			}
			if r.Context().Err() != nil {
				break
			}
		}
	}
	elapsed := time.Since(start)
	if tm, ok := r.Context().Value(timingKey{}).(*timing); ok {
		tm.upstream += elapsed
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.probing = false
	if err != nil || (resp != nil && resp.StatusCode >= 500) {
		t.failures++
		if t.failures >= 5 || probe {
			t.openUntil = time.Now().Add(10 * time.Second)
			telemetry.Metric("CircuitOpen", 1, "Count")
		}
	} else {
		t.failures = 0
		t.openUntil = time.Time{}
	}
	return resp, err
}
func New(db *store.DB, rc *redis.Client, upstream string, trusted []netip.Prefix) (*Proxy, error) {
	u, e := url.Parse(upstream)
	if e != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return nil, fmt.Errorf("invalid upstream URL")
	}
	p := &Proxy{DB: db, Redis: rc, Trusted: trusted, Instance: os.Getenv("HOSTNAME"), AZ: os.Getenv("AVAILABILITY_ZONE"), minutes: map[string]map[string]any{}}
	if p.Instance == "" {
		p.Instance, _ = os.Hostname()
	}
	if endpoint := os.Getenv("ECS_CONTAINER_METADATA_URI_V4"); endpoint != "" {
		client := &http.Client{Timeout: time.Second}
		if resp, err := client.Get(endpoint + "/task"); err == nil {
			var metadata struct {
				AvailabilityZone string
				TaskARN          string
			}
			if json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&metadata) == nil {
				p.AZ = metadata.AvailabilityZone
				if metadata.TaskARN != "" {
					p.Instance = metadata.TaskARN[strings.LastIndex(metadata.TaskARN, "/")+1:]
				}
			}
			resp.Body.Close()
		}
	}
	p.transport = &transport{base: &http.Transport{Proxy: http.ProxyFromEnvironment, DialContext: (&net.Dialer{Timeout: 500 * time.Millisecond, KeepAlive: 30 * time.Second}).DialContext, MaxIdleConns: 1024, MaxIdleConnsPerHost: 512, MaxConnsPerHost: 1024, IdleConnTimeout: 90 * time.Second, TLSHandshakeTimeout: time.Second, ResponseHeaderTimeout: 2 * time.Second, ForceAttemptHTTP2: true}}
	p.Reverse = &httputil.ReverseProxy{Transport: p.transport, Rewrite: func(r *httputil.ProxyRequest) {
		xff := r.In.Header.Get("X-Forwarded-For")
		r.SetURL(u)
		r.Out.Header.Set("X-Forwarded-For", xff)
		r.Out.Header.Set("X-Forwarded-Proto", "https")
		r.Out.Header.Del("X-Origin-Verify")
		r.Out.Header.Del("CloudFront-Viewer-Address")
	}, ErrorHandler: func(w http.ResponseWriter, r *http.Request, e error) {
		code := 502
		var ne net.Error
		if errors.Is(e, context.DeadlineExceeded) || (errors.As(e, &ne) && ne.Timeout()) {
			code = 504
		}
		http.Error(w, http.StatusText(code), code)
	}}
	return p, nil
}
func (p *Proxy) Reload(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	s, e := p.DB.Load(ctx)
	if e != nil {
		return e
	}
	if issues := rules.Validate(s.Active.Config); len(issues) > 0 {
		return fmt.Errorf("invalid stored config")
	}
	old := p.Current.Load()
	if old == nil || old.Version != s.Active.Version {
		p.Current.Store(&Snapshot{s.Active.Version, s.Active.Config, time.Now().UTC().Format(time.RFC3339)})
	}
	return nil
}
func (p *Proxy) Loop(ctx context.Context) {
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if e := p.Reload(ctx); e != nil {
				telemetry.Metric("ConfigReloadErrors", 1, "Count")
				slog.Error("configuration reload failed")
			}
			s := p.Current.Load()
			if s == nil {
				continue
			}
			p.mu.Lock()
			metrics := []map[string]any{}
			for minute, v := range p.minutes {
				tm, _ := time.Parse(time.RFC3339, minute)
				if time.Since(tm) > 15*time.Minute {
					delete(p.minutes, minute)
				} else {
					copy := map[string]any{}
					for k, x := range v {
						copy[k] = x
					}
					metrics = append(metrics, copy)
				}
			}
			p.mu.Unlock()
			e := p.DB.PutEphemeral(ctx, "instance#"+p.Instance, map[string]any{"id": p.Instance, "availability_zone": p.AZ, "config_version": s.Version, "last_reload_at": s.Reload, "last_seen": time.Now().UTC().Format(time.RFC3339), "metrics": metrics})
			if e != nil {
				slog.Error("heartbeat failed")
			}
			telemetry.Metric("ConfigVersion", float64(s.Version), "Count")
			telemetry.Metric("Goroutines", float64(runtime.NumGoroutine()), "Count")
			var mem runtime.MemStats
			runtime.ReadMemStats(&mem)
			telemetry.Metric("HeapBytes", float64(mem.HeapAlloc), "Bytes")
			telemetry.Metric("GCPauseTotal", float64(mem.PauseTotalNs)/1e6, "Milliseconds")
			stats := p.Redis.PoolStats()
			telemetry.Metric("RedisConnections", float64(stats.TotalConns), "Count")
			p.transport.mu.Lock()
			circuitOpen := time.Now().Before(p.transport.openUntil)
			p.transport.mu.Unlock()
			if circuitOpen {
				telemetry.Metric("CircuitOpen", 1, "Count")
			} else {
				telemetry.Metric("CircuitOpen", 0, "Count")
			}
		}
	}
}
func (p *Proxy) ClientIP(r *http.Request) (netip.Addr, error) {
	host, _, e := net.SplitHostPort(r.RemoteAddr)
	if e != nil {
		return netip.Addr{}, e
	}
	a, e := netip.ParseAddr(host)
	if e != nil {
		return a, e
	}
	trusted := false
	for _, cidr := range p.Trusted {
		if cidr.Contains(a) {
			trusted = true
			break
		}
	}
	if !trusted {
		return a.Unmap(), nil
	} // Only the private ALB security group may reach this listener.
	// CloudFront overwrites this header. The distribution-to-origin association must also be enforced.
	a, e = viewerAddr(r.Header.Get("CloudFront-Viewer-Address"))
	if e != nil {
		return netip.Addr{}, fmt.Errorf("missing trusted viewer address")
	}
	return a, nil
}

// viewerAddr parses CloudFront-Viewer-Address ("ip:port"). AWS documents only the IPv4 form and
// an IPv6 viewer may arrive unbracketed, which net.SplitHostPort rejects, so split on the last colon.
func viewerAddr(v string) (netip.Addr, error) {
	i := strings.LastIndexByte(v, ':')
	if i < 0 {
		return netip.Addr{}, errors.New("missing viewer port")
	}
	if _, e := strconv.ParseUint(v[i+1:], 10, 16); e != nil {
		return netip.Addr{}, errors.New("invalid viewer port")
	}
	return netip.ParseAddr(strings.TrimSuffix(strings.TrimPrefix(v[:i], "["), "]"))
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(c int) {
	if w.status == 0 {
		w.status = c
		w.ResponseWriter.WriteHeader(c)
	}
}
func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(200)
	}
	return w.ResponseWriter.Write(b)
}
func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/healthz" {
		w.WriteHeader(200)
		return
	}
	s := p.Current.Load()
	if r.URL.Path == "/readyz" {
		if s == nil {
			w.WriteHeader(503)
		} else {
			w.WriteHeader(200)
		}
		return
	}
	if s == nil {
		http.Error(w, "Not ready", 503)
		return
	}
	start := time.Now()
	ctx := otel.GetTextMapPropagator().Extract(r.Context(), propagation.HeaderCarrier(r.Header))
	// SERVER and CLIENT kinds make the X-Ray exporter emit a segment and a downstream call, not orphan subsegments.
	ctx, span := otel.Tracer("edge").Start(ctx, "proxy.request", trace.WithSpanKind(trace.SpanKindServer))
	defer span.End()
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	tm := &timing{}
	r = r.WithContext(context.WithValue(ctx, timingKey{}, tm))
	var random [16]byte
	rand.Read(random[:])
	id := hex.EncodeToString(random[:])
	r.Header.Set("X-Request-Id", id)
	w.Header().Set("X-Request-Id", id)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	sw := &statusWriter{ResponseWriter: w}
	decision, ruleID := "upstream_error", "global"
	defer func() {
		total := time.Since(start)
		own := total - tm.upstream
		if own < 0 {
			own = 0
		}
		span.SetAttributes(attribute.String("rule_id", ruleID), attribute.String("decision", decision))
		telemetry.Metric("Requests", 1, "Count")
		telemetry.Request(ruleID, decision, float64(own.Microseconds())/1000)
		telemetry.Metric("ProxyDuration", float64(own.Microseconds())/1000, "Milliseconds")
		telemetry.Metric("UpstreamDuration", float64(tm.upstream.Microseconds())/1000, "Milliseconds")
		if sw.status >= 500 {
			telemetry.Metric("Errors", 1, "Count")
		}
		if sw.status == 403 {
			telemetry.Metric("BlockedIP", 1, "Count")
		}
		if sw.status == 429 {
			telemetry.Metric("RateLimited", 1, "Count")
		}
		if decision != "allowed" || random[0] == 0 || span.IsRecording() {
			slog.Info("request", "request_id", id, "trace_id", trace.SpanContextFromContext(ctx).TraceID().String(), "rule_id", ruleID, "decision", decision, "status", sw.status, "proxy_ms", float64(own.Microseconds())/1000, "upstream_ms", float64(tm.upstream.Microseconds())/1000)
		}
		minute := start.UTC().Truncate(time.Minute).Format(time.RFC3339)
		p.mu.Lock()
		v := p.minutes[minute]
		if v == nil {
			v = map[string]any{"minute": minute, "requests": 0, "blocked_ip": 0, "rate_limited": 0}
			p.minutes[minute] = v
		}
		v["requests"] = v["requests"].(int) + 1
		if decision == "blocked_ip" || decision == "rate_limited" {
			v[decision] = v[decision].(int) + 1
		}
		p.mu.Unlock()
	}()
	ip, e := p.ClientIP(r)
	if e != nil {
		http.Error(sw, "Invalid forwarding metadata", 400)
		return
	}
	r.Header.Set("X-Forwarded-For", ip.String())
	_, rs := otel.Tracer("edge").Start(ctx, "resolve_rules")
	rr := rules.Resolve(s.Config, r.Method, r.URL.Path)
	ruleID = rr.ID
	rs.End()
	_, is := otel.Tracer("edge").Start(ctx, "check_ip")
	ok, _ := rules.Allowed(rr.IP, ip)
	is.End()
	if !ok {
		decision = "blocked_ip"
		http.Error(sw, "Forbidden", 403)
		return
	}
	r.Body = http.MaxBytesReader(sw, r.Body, 1<<20)
	if r.ContentLength > 1<<20 {
		http.Error(sw, "Request too large", 413)
		return
	}
	key := rules.ClientKey(rr.Rate, ip.String(), r.Header)
	if strings.HasPrefix(rr.Rate.Key, "header:") && key == "" {
		http.Error(sw, "Required rate limit header missing", 400)
		return
	}
	lc, ls := otel.Tracer("edge").Start(ctx, "rate_limit")
	st := time.Now()
	lr, e := Limit(lc, p.Redis, rr, key, id)
	ls.End()
	telemetry.Metric("StoreDuration", float64(time.Since(st).Microseconds())/1000, "Milliseconds")
	if e != nil {
		telemetry.Metric("StoreErrors", 1, "Count")
		if rr.Rate.Failure == "fail_closed" {
			decision = "rate_limited"
			sw.Header().Set("Retry-After", "1")
			sw.Header().Set("X-RateLimit-Limit", strconv.Itoa(rr.Rate.Limit))
			sw.Header().Set("X-RateLimit-Remaining", "0")
			sw.Header().Set("X-RateLimit-Reset", strconv.FormatInt(time.Now().Add(time.Second).Unix(), 10))
			http.Error(sw, "Counter temporarily unavailable", 429)
			return
		}
	} else {
		sw.Header().Set("X-RateLimit-Limit", strconv.Itoa(rr.Rate.Limit))
		sw.Header().Set("X-RateLimit-Remaining", strconv.FormatInt(lr.Remaining, 10))
		sw.Header().Set("X-RateLimit-Reset", strconv.FormatInt(lr.Reset, 10))
		if !lr.Allowed {
			decision = "rate_limited"
			sw.Header().Set("Retry-After", strconv.FormatInt(max(1, lr.Retry), 10))
			http.Error(sw, "Too Many Requests", 429)
			return
		}
	}
	decision = "allowed"
	p.Reverse.ServeHTTP(sw, r)
	if sw.status >= 500 {
		decision = "upstream_error"
	}
}
