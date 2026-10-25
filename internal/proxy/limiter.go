package proxy

import (
	"context"
	"crypto/sha256"
	"edgeproxy/internal/rules"
	"fmt"
	"github.com/redis/go-redis/v9"
	"time"
)

// The server clock and a single Lua transaction serialize all replicas.
const bucketLua = `
local t=redis.call('TIME'); local now=tonumber(t[1])+tonumber(t[2])/1000000
local limit=tonumber(ARGV[1]); local window=tonumber(ARGV[2]); local cap=limit+tonumber(ARGV[3]); local rate=limit/window
local state=redis.call('HMGET',KEYS[1],'tokens','at'); local tokens=tonumber(state[1]) or cap; local at=tonumber(state[2]) or now
tokens=math.min(cap,tokens+math.max(0,now-at)*rate)
local allowed=0; if tokens>=1 then tokens=tokens-1; allowed=1 end
redis.call('HSET',KEYS[1],'tokens',tokens,'at',now);redis.call('PEXPIRE',KEYS[1],math.ceil(cap/rate*1000)+1000)
return {allowed,math.floor(tokens),math.ceil(math.max(0,1-tokens)/rate),math.ceil(now+(cap-tokens)/rate)}
`
const slidingLua = `
local t=redis.call('TIME');local now=tonumber(t[1])*1000000+tonumber(t[2]);local win=tonumber(ARGV[2])*1000000;local cap=tonumber(ARGV[1])+tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-win)
local n=redis.call('ZCARD',KEYS[1]);local allowed=0
if n<cap then redis.call('ZADD',KEYS[1],now,ARGV[4]);n=n+1;allowed=1 end
redis.call('PEXPIRE',KEYS[1],math.ceil(win/1000)+1000)
local oldest=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES');local reset=now+win;if oldest[2] then reset=tonumber(oldest[2])+win end
return {allowed,cap-n,math.max(1,math.ceil((reset-now)/1000000)),math.ceil(reset/1000000)}
`

type LimitResult struct {
	Allowed                 bool
	Remaining, Retry, Reset int64
}

func Limit(ctx context.Context, c *redis.Client, r rules.Resolved, key, nonce string) (LimitResult, error) {
	h := sha256.Sum256([]byte(key))
	policy := sha256.Sum256([]byte(fmt.Sprintf("%+v", r.Rate)))
	k := fmt.Sprintf("rl:{%s:%x}:%x", r.ID, h, policy[:8])
	script := bucketLua
	if r.Rate.Algorithm == "sliding_window" {
		script = slidingLua
	}
	ctx, cancel := context.WithTimeout(ctx, 100*time.Millisecond)
	defer cancel()
	v, e := c.Eval(ctx, script, []string{k}, r.Rate.Limit, r.Rate.Window, r.Rate.Burst, nonce).Int64Slice()
	if e != nil {
		return LimitResult{}, e
	}
	if len(v) != 4 {
		return LimitResult{}, fmt.Errorf("invalid counter response")
	}
	return LimitResult{v[0] == 1, v[1], v[2], v[3]}, nil
}
