// load is an arrival-rate HTTP generator. It reports client latency, not proxy-only latency.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

type profile struct {
	Name     string
	Rate     int
	Duration time.Duration
}
type result struct {
	Profile  string      `json:"profile"`
	Rate     int         `json:"target_rpm"`
	Duration float64     `json:"duration_seconds"`
	Sent     int64       `json:"sent"`
	Dropped  int64       `json:"dropped"`
	Statuses map[int]int `json:"statuses"`
	P50      float64     `json:"p50_ms"`
	P95      float64     `json:"p95_ms"`
	P99      float64     `json:"p99_ms"`
}

func run(p profile, url string) result {
	client := &http.Client{Timeout: 10 * time.Second, Transport: &http.Transport{MaxIdleConns: 2000, MaxIdleConnsPerHost: 1000, MaxConnsPerHost: 2000, ForceAttemptHTTP2: true}}
	defer client.CloseIdleConnections()
	r := result{Profile: p.Name, Rate: p.Rate, Duration: p.Duration.Seconds(), Statuses: map[int]int{}}
	var mu sync.Mutex
	latencies := []float64{}
	var wg sync.WaitGroup
	slots := make(chan struct{}, 2000)
	start := time.Now()
	total := int(p.Duration.Minutes() * float64(p.Rate))
	for i := 0; i < total; i++ {
		target := start.Add(time.Duration(int64(i) * int64(time.Minute) / int64(p.Rate)))
		if d := time.Until(target); d > 0 {
			time.Sleep(d)
		}
		select {
		case slots <- struct{}{}:
		default:
			r.Dropped++
			continue
		}
		wg.Add(1)
		atomic.AddInt64(&r.Sent, 1)
		go func() {
			defer wg.Done()
			defer func() { <-slots }()
			t := time.Now()
			req, _ := http.NewRequestWithContext(context.Background(), "GET", url+"/products", nil)
			resp, e := client.Do(req)
			status := 0
			if e == nil {
				status = resp.StatusCode
				io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
			}
			ms := float64(time.Since(t).Microseconds()) / 1000
			mu.Lock()
			r.Statuses[status]++
			latencies = append(latencies, ms)
			mu.Unlock()
		}()
	}
	wg.Wait()
	sort.Float64s(latencies)
	if len(latencies) > 0 {
		r.P50 = latencies[(len(latencies)-1)*50/100]
		r.P95 = latencies[(len(latencies)-1)*95/100]
		r.P99 = latencies[(len(latencies)-1)*99/100]
	}
	return r
}
func main() {
	url := os.Getenv("PROXY_URL")
	if url == "" {
		fmt.Fprintln(os.Stderr, "PROXY_URL is required")
		os.Exit(1)
	}
	profiles := []profile{{"nominal", 5000, 2 * time.Minute}, {"burst", 50000, 10 * time.Minute}, {"stress-90k", 90000, 2 * time.Minute}, {"stress-150k", 150000, 2 * time.Minute}}
	if os.Getenv("LOAD_PROFILE") == "task-loss" {
		profiles = []profile{{"task-loss", 20000, 4 * time.Minute}}
	}
	if os.Getenv("SMOKE_ONLY") == "true" {
		profiles = []profile{{"smoke", 300, 10 * time.Second}}
	}
	results := []result{}
	for _, p := range profiles {
		r := run(p, url)
		results = append(results, r)
		json.NewEncoder(os.Stdout).Encode(r)
		b, _ := json.MarshalIndent(map[string]any{"measured_at": time.Now().UTC().Format(time.RFC3339), "latency_scope": "client_end_to_end", "profiles": results}, "", "  ")
		if e := os.WriteFile("loadtest/live-results.json", b, 0644); e != nil {
			fmt.Fprintln(os.Stderr, e)
			os.Exit(1)
		}
	}
}
