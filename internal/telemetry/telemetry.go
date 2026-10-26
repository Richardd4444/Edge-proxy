package telemetry

import (
	"context"
	"encoding/json"
	"go.opentelemetry.io/contrib/propagators/aws/xray"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/resource"
	sdk "go.opentelemetry.io/otel/sdk/trace"
	"log/slog"
	"math/rand/v2"
	"os"
	"sync"
	"time"
)

var mu sync.Mutex
var aggregates = map[string]*aggregate{}

type aggregate struct {
	Name, Unit string
	N          int
	Sum        float64
	Samples    []float64
	Dimensions map[string]string
}

func Init(ctx context.Context, name string) (func(context.Context) error, error) {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	opts := []sdk.TracerProviderOption{sdk.WithResource(resource.NewSchemaless(attribute.String("service.name", name))), sdk.WithSampler(sdk.ParentBased(percentSampler{})), sdk.WithIDGenerator(xray.NewIDGenerator())}
	if os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT") != "" {
		e, err := otlptracehttp.New(ctx)
		if err != nil {
			return nil, err
		}
		opts = append(opts, sdk.WithBatcher(e))
	}
	p := sdk.NewTracerProvider(opts...)
	otel.SetTracerProvider(p)
	otel.SetTextMapPropagator(propagation.TraceContext{})
	done := make(chan struct{})
	go func() {
		tick := time.NewTicker(10 * time.Second)
		defer tick.Stop()
		for {
			select {
			case <-done:
				return
			case <-tick.C:
				Flush()
			}
		}
	}()
	return func(c context.Context) error { close(done); Flush(); return p.Shutdown(c) }, nil
}
func Metric(name string, value float64, unit string) { record(name, value, unit, "", nil) }
func Request(rule, decision string, duration float64) {
	d := map[string]string{"Rule": rule, "Decision": decision}
	record("RuleRequests", 1, "Count", rule+":"+decision, d)
	record("RuleDuration", duration, "Milliseconds", rule+":"+decision, d)
}
func record(name string, value float64, unit, key string, d map[string]string) {
	mu.Lock()
	defer mu.Unlock()
	key = name + ":" + key
	a := aggregates[key]
	if a == nil {
		a = &aggregate{Name: name, Unit: unit, Dimensions: d}
		aggregates[key] = a
	}
	a.N++
	a.Sum += value
	if len(a.Samples) < 100 {
		a.Samples = append(a.Samples, value)
	} else if n := rand.IntN(a.N); n < 100 {
		a.Samples[n] = value
	}
}
func Flush() {
	mu.Lock()
	batch := aggregates
	aggregates = map[string]*aggregate{}
	mu.Unlock()
	for _, a := range batch {
		dims := []string{"Environment"}
		m := map[string]any{"Environment": os.Getenv("ENVIRONMENT")}
		if a.Dimensions != nil {
			dims = append(dims, "Rule", "Decision")
			for k, v := range a.Dimensions {
				m[k] = v
			}
		}
		m["_aws"] = map[string]any{"Timestamp": time.Now().UnixMilli(), "CloudWatchMetrics": []any{map[string]any{"Namespace": "EdgeProxy", "Dimensions": [][]string{dims}, "Metrics": []any{map[string]string{"Name": a.Name, "Unit": a.Unit}}}}}
		if a.Unit == "Milliseconds" {
			m[a.Name] = a.Samples
		} else if a.Name == "ConfigVersion" || a.Name == "Goroutines" || a.Name == "HeapBytes" || a.Name == "CircuitOpen" || a.Name == "RedisConnections" {
			m[a.Name] = a.Samples[len(a.Samples)-1]
		} else {
			m[a.Name] = a.Sum
		}
		json.NewEncoder(os.Stdout).Encode(m)
	}
}

// Random sampling avoids coupling probability to X-Ray timestamp bits.
type percentSampler struct{}

func (percentSampler) ShouldSample(p sdk.SamplingParameters) sdk.SamplingResult {
	d := sdk.Drop
	if rand.IntN(100) == 0 {
		d = sdk.RecordAndSample
	}
	return sdk.SamplingResult{Decision: d}
}
func (percentSampler) Description() string { return "Random1Percent" }
