package proxy

import (
	"context"
	"edgeproxy/internal/rules"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strconv"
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
