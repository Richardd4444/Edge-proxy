// live-check creates disposable Cognito users without sending mail, exercises
// Hosted UI + PKCE in Chromium, then removes only those disposable users.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider"
	"github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider/types"
	"os"
	"os/exec"
	"strings"
	"time"
)

func check(ctx context.Context, c *cognitoidentityprovider.Client, role string) error {
	var b [24]byte
	if _, e := rand.Read(b[:]); e != nil {
		return e
	}
	username := "edge-smoke-" + hex.EncodeToString(b[:6]) + "@example.invalid"
	password := "Aa1!" + hex.EncodeToString(b[:])
	pool := os.Getenv("EDGE_USER_POOL")
	_, e := c.AdminCreateUser(ctx, &cognitoidentityprovider.AdminCreateUserInput{UserPoolId: &pool, Username: &username, MessageAction: types.MessageActionTypeSuppress, UserAttributes: []types.AttributeType{{Name: aws.String("email"), Value: &username}, {Name: aws.String("email_verified"), Value: aws.String("true")}}})
	if e != nil {
		return e
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if _, e := c.AdminDeleteUser(cleanup, &cognitoidentityprovider.AdminDeleteUserInput{UserPoolId: &pool, Username: &username}); e != nil {
			fmt.Fprintln(os.Stderr, "temporary user cleanup failed")
		}
	}()
	if _, e = c.AdminSetUserPassword(ctx, &cognitoidentityprovider.AdminSetUserPasswordInput{UserPoolId: &pool, Username: &username, Password: &password, Permanent: true}); e != nil {
		return e
	}
	if _, e = c.AdminAddUserToGroup(ctx, &cognitoidentityprovider.AdminAddUserToGroupInput{UserPoolId: &pool, Username: &username, GroupName: aws.String("edge-" + role)}); e != nil {
		return e
	}
	script := os.Getenv("EDGE_CHECK_SCRIPT")
	if script == "" {
		script = "scripts/live-check/browser.mjs"
	}
	cmd := exec.CommandContext(ctx, "node", script)
	cmd.Env = append(os.Environ(), "EDGE_TEST_USER="+username, "EDGE_TEST_PASSWORD="+password, "EDGE_TEST_ROLE="+role)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}
func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Minute)
	defer cancel()
	cfg, e := config.LoadDefaultConfig(ctx)
	if e == nil {
		c := cognitoidentityprovider.NewFromConfig(cfg)
		roles := []string{"admin", "viewer"}
		if r := os.Getenv("EDGE_CHECK_ROLES"); r != "" {
			roles = strings.Split(r, ",")
		}
		for _, role := range roles {
			e = check(ctx, c, role)
			if e != nil {
				break
			}
		}
	}
	if e != nil {
		fmt.Fprintln(os.Stderr, "live check failed:", e)
		os.Exit(1)
	}
}
