package main

import (
	"context"
	"edgeproxy/internal/telemetry"
	"encoding/json"
	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"
	"log"
	"math/rand/v2"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"
)

func number(k string, def int) int {
	n, e := strconv.Atoi(os.Getenv(k))
	if e != nil {
		return def
	}
	return n
}
func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	shutdown, e := telemetry.Init(ctx, "edge-mock")
	if e != nil {
		log.Fatal(e)
	}
	defer shutdown(context.Background())
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/healthz" {
			w.WriteHeader(200)
			return
		}
		delay := number("LATENCY_MS", 120)
		if rand.IntN(100) == 0 {
			delay = number("TAIL_LATENCY_MS", 800)
		}
		timer := time.NewTimer(time.Duration(delay) * time.Millisecond)
		defer timer.Stop()
		select {
		case <-r.Context().Done():
			return
		case <-timer.C:
		}
		w.Header().Set("Content-Type", "application/json")
		if rand.IntN(100) < number("ERROR_PERCENT", 0) {
			w.WriteHeader(503)
		}
		json.NewEncoder(w).Encode(map[string]any{"method": r.Method, "path": r.URL.Path, "query": r.URL.RawQuery, "request_id": r.Header.Get("X-Request-Id"), "traceparent": r.Header.Get("traceparent")})
	})
	s := &http.Server{Addr: ":8081", Handler: otelhttp.NewHandler(h, "mock.request"), ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		s.Shutdown(c)
	}()
	if e = s.ListenAndServe(); e != nil && e != http.ErrServerClosed {
		log.Fatal(e)
	}
}
