package rules

import (
	"net/netip"
	"testing"
)

func TestPrecedenceAndInheritance(t *testing.T) {
	c := Default()
	c.Global.IP = IP{Mode: "denylist", Deny: []string{"203.0.113.0/24", "2001:db8::/32"}}
	c.Paths = []Rule{{ID: "api", Match: Match{Type: "prefix", Pattern: "/api/"}}, {ID: "v2", Match: Match{Type: "prefix", Pattern: "/api/v2/"}}, {ID: "exact", Match: Match{Type: "exact", Pattern: "/api/v2/users", Methods: []string{"POST"}}, Rate: &Rate{Key: "global", Limit: 5, Window: 60}}}
	for _, tt := range []struct{ method, path, id string }{{"GET", "/products", "global"}, {"GET", "/api/v2/users", "v2"}, {"POST", "/api/v2/users", "exact"}, {"GET", "/api/users", "api"}} {
		r := Resolve(c, tt.method, tt.path)
		if r.ID != tt.id {
			t.Fatalf("%+v -> %s", tt, r.ID)
		}
		if ok, _ := Allowed(r.IP, netip.MustParseAddr("203.0.113.2")); ok {
			t.Fatal("did not inherit deny")
		}
	}
	if len(Validate(c)) != 0 {
		t.Fatal(Validate(c))
	}
}
func TestIPDenyWins(t *testing.T) {
	for _, s := range []string{"192.0.2.3", "2001:db8::1"} {
		r := IP{Mode: "allowlist", Allow: []string{s}, Deny: []string{s}}
		if ok, _ := Allowed(r, netip.MustParseAddr(s)); ok {
			t.Fatal(s)
		}
	}
}
func TestValidation(t *testing.T) {
	c := Default()
	c.Global.IP.Deny = []string{"invalid/90"}
	if len(Validate(c)) == 0 {
		t.Fatal("accepted invalid CIDR")
	}
	c = Default()
	r := Rule{ID: "a", Match: Match{Type: "exact", Pattern: "/same"}}
	c.Paths = []Rule{r, r}
	if len(Validate(c)) == 0 {
		t.Fatal("accepted conflicting rules")
	}
}

// Same cases as globToRegExp in web/admin-ui: the UI preview and the proxy must agree.
func TestGlobMatchesAdminUISemantics(t *testing.T) {
	for _, tt := range []struct {
		pattern, path string
		want          bool
	}{
		{"/a/**", "/a/b", true},
		{"/a/**", "/a/b/c", true},
		{"/a/*", "/a/b", true},
		{"/a/*", "/a/b/c", false},
		{"/a/*/c", "/a/b/c", true},
		{"/a/?", "/a/b", true},
		{"/a/?", "/a//", false},
		{"/v[1]", "/v[1]", true},
		{"/v[1]", "/v1", false},
		{"/a.b", "/axb", false},
		{"/**/health", "/x/y/health", true},
	} {
		c := Default()
		c.Paths = []Rule{{ID: "g", Match: Match{Type: "glob", Pattern: tt.pattern}}}
		if got := Resolve(c, "GET", tt.path).ID == "g"; got != tt.want {
			t.Errorf("glob %q on %q: got %v, want %v", tt.pattern, tt.path, got, tt.want)
		}
	}
}
func TestGlobWithBracketIsValid(t *testing.T) {
	c := Default()
	c.Paths = []Rule{{ID: "g", Match: Match{Type: "glob", Pattern: "/v[1"}}}
	if issues := Validate(c); len(issues) != 0 {
		t.Fatal(issues)
	}
}
