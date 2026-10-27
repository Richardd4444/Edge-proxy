package proxy

import (
	"context"
	"edgeproxy/internal/rules"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"go.opentelemetry.io/otel"
	sdk "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestClientIPDoesNotTrustClientHeader(t *testing.T) {
	p := &Proxy{Trusted: []netip.Prefix{netip.MustParsePrefix("10.42.0.0/16")}}
	r := httptest.NewRequest("GET", "http://example/products", nil)
	r.RemoteAddr = "192.0.2.10:1234"
	r.Header.Set("X-Forwarded-For", "1.2.3.4")
	r.Header.Set("CloudFront-Viewer-Address", "1.2.3.4:1")
	ip, e := p.ClientIP(r)
	if e != nil || ip.String() != "192.0.2.10" {
		t.Fatalf("%v %v", ip, e)
	}
	r.RemoteAddr = "10.42.10.9:1234"
	r.Header.Set("CloudFront-Viewer-Address", "[2001:db8::5]:50000")
	ip, e = p.ClientIP(r)
	if e != nil || ip.String() != "2001:db8::5" {
		t.Fatalf("%v %v", ip, e)
	}
}
func TestTransportDoesNotRetryPOST(t *testing.T) {
	n := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { n++; w.WriteHeader(503) }))
	defer s.Close()
	tr := &transport{base: http.DefaultTransport}
	req, _ := http.NewRequest("POST", s.URL, nil)
	resp, e := tr.RoundTrip(req)
	if e != nil {
		t.Fatal(e)
	}
	resp.Body.Close()
	if n != 1 {
		t.Fatalf("POST attempted %d times", n)
	}
}
func TestDistributedLimiter(t *testing.T) {
	addr := os.Getenv("TEST_REDIS_ADDR")
	if addr == "" {
		addr = miniredis.RunT(t).Addr()
	}
	for _, algorithm := range []string{"token_bucket", "sliding_window"} {
		t.Run(algorithm, func(t *testing.T) {
			a := redis.NewClient(&redis.Options{Addr: addr})
			defer a.Close()
			b := redis.NewClient(&redis.Options{Addr: addr})
			defer b.Close()
			rr := rules.Resolve(rules.Default(), "GET", "/")
			rr.ID = "test" + strconv.FormatInt(time.Now().UnixNano(), 10)
			rr.Rate.Limit = 5
			rr.Rate.Window = 60
			rr.Rate.Algorithm = algorithm
			var mu sync.Mutex
			allowed := 0
			var wg sync.WaitGroup
			for i := 0; i < 20; i++ {
				wg.Add(1)
				go func(i int) {
					defer wg.Done()
					c := a
					if i%2 == 0 {
						c = b
					}
					r, e := Limit(context.Background(), c, rr, "same", strconv.Itoa(i))
					mu.Lock()
					defer mu.Unlock()
					if e != nil {
						t.Error(e)
					}
					if r.Allowed {
						allowed++
					}
				}(i)
			}
			wg.Wait()
			if allowed != 5 {
				t.Fatalf("allowed=%d, want 5", allowed)
			}
		})
	}
}

func TestProxyPreservesRequest(t *testing.T) {
	redisServer := miniredis.RunT(t)
	rc := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	defer rc.Close()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.Method != "POST" || r.URL.Path != "/base/orders" || r.URL.RawQuery != "x=1&x=2" || string(body) != "payload" || r.Header.Get("X-Custom") != "preserved" {
			t.Errorf("forwarding lost request semantics")
		}
		if r.Header.Get("X-Forwarded-For") != "192.0.2.5" {
			t.Errorf("spoofed forwarded address")
		}
		w.WriteHeader(201)
	}))
	defer upstream.Close()
	p, e := New(nil, rc, upstream.URL+"/base", nil)
	if e != nil {
		t.Fatal(e)
	}
	p.Current.Store(&Snapshot{Version: 1, Config: rules.Default()})
	r := httptest.NewRequest("POST", "http://proxy/orders?x=1&x=2", strings.NewReader("payload"))
	r.RemoteAddr = "192.0.2.5:1234"
	r.Header.Set("X-Forwarded-For", "1.2.3.4")
	r.Header.Set("X-Custom", "preserved")
	w := httptest.NewRecorder()
	p.ServeHTTP(w, r)
	if w.Code != 201 || w.Header().Get("X-RateLimit-Limit") != "100" {
		t.Fatalf("unexpected response %d", w.Code)
	}
}
func TestFailClosedAndFailOpen(t *testing.T) {
	redisServer := miniredis.RunT(t)
	addr := redisServer.Addr()
	redisServer.Close()
	rc := redis.NewClient(&redis.Options{Addr: addr, MaxRetries: -1, DialTimeout: 10 * time.Millisecond})
	defer rc.Close()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) }))
	defer upstream.Close()
	for _, policy := range []string{"fail_closed", "fail_open"} {
		p, e := New(nil, rc, upstream.URL, nil)
		if e != nil {
			t.Fatal(e)
		}
		c := rules.Default()
		c.Global.Rate.Failure = policy
		p.Current.Store(&Snapshot{Version: 1, Config: c})
		r := httptest.NewRequest("GET", "http://proxy/products", nil)
		r.RemoteAddr = "192.0.2.5:1234"
		w := httptest.NewRecorder()
		p.ServeHTTP(w, r)
		want := 200
		if policy == "fail_closed" {
			want = 429
		}
		if w.Code != want {
			t.Errorf("%s: %d != %d", policy, w.Code, want)
		}
	}
}
func TestSpanKindsFormDistributedTrace(t *testing.T) {
	recorder := tracetest.NewSpanRecorder()
	previous := otel.GetTracerProvider()
	otel.SetTracerProvider(sdk.NewTracerProvider(sdk.WithSpanProcessor(recorder)))
	defer otel.SetTracerProvider(previous)
	redisServer := miniredis.RunT(t)
	rc := redis.NewClient(&redis.Options{Addr: redisServer.Addr()})
	defer rc.Close()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) }))
	defer upstream.Close()
	p, e := New(nil, rc, upstream.URL, nil)
	if e != nil {
		t.Fatal(e)
	}
	p.Current.Store(&Snapshot{Version: 1, Config: rules.Default()})
	r := httptest.NewRequest("GET", "http://proxy/products", nil)
	r.RemoteAddr = "192.0.2.5:1234"
	p.ServeHTTP(httptest.NewRecorder(), r)
	kinds := map[string]trace.SpanKind{}
	var root, client trace.SpanContext
	for _, s := range recorder.Ended() {
		kinds[s.Name()] = s.SpanKind()
		if s.Name() == "proxy.request" {
			root = s.SpanContext()
		}
		if s.Name() == "upstream" {
			client = s.Parent()
		}
	}
	if kinds["proxy.request"] != trace.SpanKindServer || kinds["upstream"] != trace.SpanKindClient {
		t.Fatalf("unexpected span kinds %v", kinds)
	}
	if client.SpanID() != root.SpanID() {
		t.Fatalf("upstream span is not a child of the request span")
	}
}

// AWS documents only the IPv4 form of CloudFront-Viewer-Address; accept IPv6 with or without brackets.
func TestViewerAddressFormats(t *testing.T) {
	p := &Proxy{Trusted: []netip.Prefix{netip.MustParsePrefix("10.42.0.0/16")}}
	for header, want := range map[string]string{
		"198.51.100.10:46532":              "198.51.100.10",
		"[2001:db8::5]:50000":              "2001:db8::5",
		"2001:db8::5:50000":                "2001:db8::5",
		"2001:db8:85a3::8a2e:370:7334:443": "2001:db8:85a3::8a2e:370:7334",
		"":                                 "",
		"not-an-ip:443":                    "",
		"198.51.100.10:http":               "",
	} {
		r := httptest.NewRequest("GET", "http://example/products", nil)
		r.RemoteAddr = "10.42.10.9:1234"
		r.Header.Set("CloudFront-Viewer-Address", header)
		ip, e := p.ClientIP(r)
		if want == "" {
			if e == nil {
				t.Errorf("%q: expected an error, got %v", header, ip)
			}
			continue
		}
		if e != nil || ip.String() != want {
			t.Errorf("%q: got %v %v, want %s", header, ip, e, want)
		}
	}
}
