package admin

import (
	"context"
	"edgeproxy/internal/rules"
	"edgeproxy/internal/store"
	"encoding/json"
	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAdminAuthorizationAndContract(t *testing.T) {
	state := store.State{Draft: store.Draft{Revision: 1, Based: 1, Config: rules.Default()}, Active: store.Version{Version: 1, Config: rules.Default()}}
	b, _ := json.Marshal(state)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/x-amz-json-1.0")
		json.NewEncoder(w).Encode(map[string]any{"Item": map[string]any{"pk": map[string]string{"S": "state"}, "data": map[string]string{"S": string(b)}}})
	}))
	defer s.Close()
	client := dynamodb.NewFromConfig(aws.Config{Region: "us-east-2", Credentials: credentials.NewStaticCredentialsProvider("test", "test", "")}, func(o *dynamodb.Options) { o.BaseEndpoint = aws.String(s.URL) })
	api := API{DB: &store.DB{Client: client, Table: "test"}, ReadOnlyClient: "mcp-client"}
	invalid := `{"ip":{"mode":"denylist","deny":["bad"]},"rate_limit":{}}`
	for _, tt := range []struct {
		group, method, path, body, client string
		want                              int
	}{{"edge-viewer", "GET", "/v1/draft", "", "ui-client", 200}, {"edge-viewer", "PUT", "/v1/draft/global", "{}", "ui-client", 403}, {"edge-admin", "POST", "/v1/simulate", `{"ip":"192.0.2.1","method":"GET","path":"/","headers":{},"target":"active"}`, "ui-client", 200}, {"edge-admin", "PUT", "/v1/draft/global", invalid, "ui-client", 422}, {"not-edge-admin", "GET", "/v1/draft", "", "ui-client", 403},
		// The MCP client signs in with a password and no PKCE, so even an admin's token from it only reads.
		{"edge-admin", "PUT", "/v1/draft/global", invalid, "mcp-client", 403}, {"edge-admin", "GET", "/v1/draft", "", "mcp-client", 200}, {"edge-viewer", "GET", "/v1/draft", "", "mcp-client", 200}} {
		r := events.APIGatewayV2HTTPRequest{RawPath: tt.path, Body: tt.body, Headers: map[string]string{"if-match": "1"}, RequestContext: events.APIGatewayV2HTTPRequestContext{HTTP: events.APIGatewayV2HTTPRequestContextHTTPDescription{Method: tt.method}, Authorizer: &events.APIGatewayV2HTTPRequestContextAuthorizerDescription{JWT: &events.APIGatewayV2HTTPRequestContextAuthorizerJWTDescription{Claims: map[string]string{"sub": "test-user", "token_use": "access", "cognito:groups": "[" + tt.group + "]", "client_id": tt.client}}}}}
		res, e := api.Handle(context.Background(), r)
		if e != nil || res.StatusCode != tt.want {
			t.Errorf("%s %s group=%s client=%s: %d %s %v", tt.method, tt.path, tt.group, tt.client, res.StatusCode, res.Body, e)
		}
	}
}
func TestPreflightNeedsNoClaimsButRequestsDo(t *testing.T) {
	api := API{}
	for method, want := range map[string]int{"OPTIONS": 204, "GET": 401} {
		r := events.APIGatewayV2HTTPRequest{RawPath: "/v1/draft", RequestContext: events.APIGatewayV2HTTPRequestContext{HTTP: events.APIGatewayV2HTTPRequestContextHTTPDescription{Method: method}}}
		res, e := api.Handle(context.Background(), r)
		if e != nil || res.StatusCode != want || (method == "OPTIONS" && res.Body != "") {
			t.Errorf("%s without claims: %d %q %v", method, res.StatusCode, res.Body, e)
		}
	}
}
