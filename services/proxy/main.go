package main

import (
	"context"
	"crypto/tls"
	"edgeproxy/internal/proxy"
	"edgeproxy/internal/store"
	"edgeproxy/internal/telemetry"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/redis/go-redis/v9"
	"log"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	shutdown, e := telemetry.Init(ctx, "edge-proxy")
	if e != nil {
		log.Fatal(e)
	}
	defer shutdown(context.Background())
	c, e := config.LoadDefaultConfig(ctx)
	if e != nil {
		log.Fatal(e)
	}
	db := &store.DB{Client: dynamodb.NewFromConfig(c), Table: os.Getenv("CONFIG_TABLE")}
	opts := &redis.Options{Addr: os.Getenv("REDIS_ADDR"), PoolSize: 128, MinIdleConns: 8, DialTimeout: time.Second, ReadTimeout: 100 * time.Millisecond, WriteTimeout: 100 * time.Millisecond, MaxRetries: -1}
	if os.Getenv("REDIS_TLS") != "false" {
		opts.TLSConfig = &tls.Config{MinVersion: tls.VersionTLS12}
	}
	rc := redis.NewClient(opts)
	defer rc.Close()
	cidrs := []netip.Prefix{}
	for _, s := range strings.Split(os.Getenv("TRUSTED_PROXY_CIDRS"), ",") {
		if s == "" {
			continue
		}
		p, e := netip.ParsePrefix(s)
		if e != nil {
			log.Fatal(e)
		}
		cidrs = append(cidrs, p)
	}
	p, e := proxy.New(db, rc, os.Getenv("UPSTREAM_URL"), cidrs)
	if e != nil {
		log.Fatal(e)
	}
	if e = p.Reload(ctx); e != nil {
		log.Printf("Waiting for initial configuration: %v", e)
	}
	go p.Loop(ctx)
	server := &http.Server{Addr: ":8080", Handler: p, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768}
	go func() {
		<-ctx.Done()
		drain, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		server.Shutdown(drain)
	}()
	if e = server.ListenAndServe(); e != nil && e != http.ErrServerClosed {
		log.Fatal(e)
	}
}
