// Live acceptance A01-A13, A15 and A17 through CloudFront -> ALB -> proxy -> mock.
// Publishes audited test versions and always rolls back to the version that was active at start.
import { writeFileSync } from 'node:fs';
import { chromium } from '../../web/admin-ui/node_modules/playwright-core/index.mjs';

const api = process.env.EDGE_API_URL, proxy = process.env.PROXY_URL, me = process.env.EDGE_CLIENT_IP;
const results = [];
let accessToken, originalVersion, published = false;

async function request(path, method = 'GET', body, revision) {
  const response = await fetch(api + path, {method, headers: {authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(revision ? {'if-match': String(revision)} : {})}, ...(body ? {body: JSON.stringify(body)} : {})});
  return {status: response.status, data: await response.json()};
}
async function hit(path, {method = 'GET', headers = {}} = {}) {
  const response = await fetch(proxy + path, {method, headers, ...(method === 'POST' ? {body: '{}'} : {})});
  await response.arrayBuffer();
  const h = name => response.headers.get(name);
  return {status: response.status, limit: h('x-ratelimit-limit'), remaining: h('x-ratelimit-remaining'), retryAfter: h('retry-after')};
}
function record(id, ok, detail) {
  results.push({id, pass: Boolean(ok), detail});
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`);
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function config(loginAllow, extraDeny = []) {
  return {
    global: {ip: {mode: 'denylist', allow: [], deny: ['203.0.113.0/24', '2001:db8::/32', '1.2.3.4/32', ...extraDeny]},
      rate_limit: {algorithm: 'token_bucket', key: 'ip', limit: 100, window_seconds: 60, burst: 0, on_store_failure: 'fail_closed'}},
    paths: [
      {id: 'login', match: {type: 'exact', pattern: '/auth/login', methods: ['POST']}, priority: 100, ip: {mode: 'allowlist', allow: loginAllow, deny: []}, rate_limit: {algorithm: 'token_bucket', key: 'ip', limit: 5, window_seconds: 60, burst: 0, on_store_failure: 'fail_closed'}},
      {id: 'auth', match: {type: 'prefix', pattern: '/auth/', methods: ['POST']}, rate_limit: {algorithm: 'token_bucket', key: 'ip', limit: 50, window_seconds: 60, burst: 0, on_store_failure: 'fail_closed'}},
      {id: 'reports', match: {type: 'prefix', pattern: '/reports/'}, rate_limit: {algorithm: 'token_bucket', key: 'header:X-Api-Key', limit: 20, window_seconds: 60, burst: 5, on_store_failure: 'fail_open'}},
      {id: 'api', match: {type: 'prefix', pattern: '/api/'}, rate_limit: {algorithm: 'token_bucket', key: 'ip', limit: 30, window_seconds: 60, burst: 0, on_store_failure: 'fail_open'}},
      {id: 'api-v2', match: {type: 'prefix', pattern: '/api/v2/'}, rate_limit: {algorithm: 'token_bucket', key: 'ip', limit: 40, window_seconds: 60, burst: 0, on_store_failure: 'fail_open'}},
    ],
  };
}

// Replaces the draft with cfg, publishes it and measures propagation to every healthy instance.
async function publish(cfg, comment) {
  let draft = (await request('/v1/draft')).data;
  let rev = draft.revision;
  const step = async (path, method, body) => {
    const r = await request(path, method, body, rev);
    if (r.status !== 200) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.data)}`);
    rev = r.data.revision;
  };
  await step('/v1/draft/global', 'PUT', cfg.global);
  for (const p of draft.config.paths) await step(`/v1/draft/paths/${encodeURIComponent(p.id)}`, 'DELETE');
  for (const p of cfg.paths) await step('/v1/draft/paths', 'POST', p);
  const started = Date.now();
  const v = await request('/v1/versions', 'POST', {comment}, rev);
  if (v.status !== 200) throw new Error(`publish -> ${v.status}`);
  published = true;
  return {version: v.data.version, seconds: await propagation(v.data.version, started)};
}
async function propagation(version, started) {
  for (;;) {
    const s = (await request('/v1/status')).data;
    const healthy = s.instances.filter(x => x.healthy);
    if (healthy.length >= 2 && healthy.every(x => x.config_version === version)) return (Date.now() - started) / 1000;
    if (Date.now() - started > 90000) return Infinity;
    await sleep(2000);
  }
}

const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
try {
  const page = await browser.newPage();
  page.on('response', async r => { if (r.url().includes('/oauth2/token') && r.status() === 200) accessToken = (await r.json()).access_token; });
  await page.goto(process.env.EDGE_UI_URL, {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: 'Iniciar sesión', exact: true}).click();
  await page.locator('input[name="username"]:visible').fill(process.env.EDGE_TEST_USER);
  await page.locator('input[name="password"]:visible').fill(process.env.EDGE_TEST_PASSWORD);
  await page.locator('input[name="signInSubmitButton"]:visible, button[type="submit"]:visible').first().click();
  await page.waitForURL('**/rules', {timeout: 45000});
  await page.waitForTimeout(1000);
  if (!accessToken) throw new Error('no access token');

  const start = (await request('/v1/draft')).data;
  if (start.has_unpublished_changes) throw new Error('draft has unpublished changes; refusing to overwrite');
  originalVersion = start.based_on_version;

  // Phase 1: caller outside the login allowlist.
  const p1 = await publish(config(['198.51.100.0/24']), 'Acceptance phase 1 - login allowlist excludes caller');
  record('A10', p1.seconds <= 60, {version: p1.version, propagation_s: p1.seconds});
  let r = await hit('/products');
  record('A01', r.status === 200 && r.limit === '100', r);
  r = await hit('/auth/login', {method: 'POST'});
  record('A03', r.status === 403, r);
  const simLogin = (await request('/v1/simulate', 'POST', {ip: me, method: 'POST', path: '/auth/login', headers: {}, target: 'active'})).data;
  const other = await hit('/auth/other', {method: 'POST'});
  record('A09', simLogin.matched_rule_id === 'login' && r.status === 403 && other.limit === '50', {simulated: simLogin.matched_rule_id, shadowed: simLogin.shadowed_rule_ids, exact_status: r.status, prefix_limit: other.limit});
  r = await hit('/auth/login');
  const simGet = (await request('/v1/simulate', 'POST', {ip: me, method: 'GET', path: '/auth/login', headers: {}, target: 'active'})).data;
  record('A05', r.status === 200 && r.limit === '100' && simGet.matched_rule_id === null, {...r, simulated: simGet.matched_rule_id});
  const codesA = [];
  for (let i = 0; i < 30; i++) codesA.push((await hit('/reports/x', {headers: {'X-Api-Key': 'A'}})).status);
  const b = await hit('/reports/x', {headers: {'X-Api-Key': 'B'}});
  record('A06', codesA.includes(429) && b.status === 200, {key_a_200: codesA.filter(c => c === 200).length, key_a_first_429: codesA.indexOf(429) + 1, key_b: b.status, limit_plus_burst: 25});
  const v2 = await hit('/api/v2/users'), v1 = await hit('/api/x');
  record('A08', v2.limit === '40' && v1.limit === '30', {api_v2_limit: v2.limit, api_limit: v1.limit});
  r = await hit('/products', {headers: {'X-Forwarded-For': '1.2.3.4'}});
  record('A15a', r.status === 200, {note: '1.2.3.4 is denied; spoofed header must be ignored', ...r});
  const draft = (await request('/v1/draft')).data;
  const bad = structuredClone(draft.config.global); bad.ip.deny = [...bad.ip.deny, '10.0.0.300/8'];
  const rejected = await request('/v1/draft/global', 'PUT', bad, draft.revision);
  const still = (await request('/v1/status')).data;
  record('A11', rejected.status === 422 && still.active_version === p1.version, {status: rejected.status, errors: rejected.data.errors, active_version: still.active_version});

  // A13: one fresh system-wide counter (100/min per IP) shared by every healthy instance.
  const a13cfg = config(['198.51.100.0/24']); a13cfg.global.rate_limit.on_store_failure = 'fail_open';
  const p13 = await publish(a13cfg, 'Acceptance A13 - fresh global counter');
  const before = (await request('/v1/status')).data.instances.filter(x => x.healthy).length;
  const t0 = Date.now(); const codes = [];
  for (let wave = 0; wave < 8; wave++) codes.push(...(await Promise.all(Array.from({length: 20}, () => hit('/products').then(x => x.status)))));
  const elapsed = (Date.now() - t0) / 1000, allowed = codes.filter(c => c === 200).length;
  const bound = 100 + Math.ceil(elapsed * 100 / 60);
  record('A13', before >= 2 && allowed >= 100 && allowed <= bound, {instances: before, sent: codes.length, allowed, rate_limited: codes.filter(c => c === 429).length, elapsed_s: elapsed, max_expected_with_refill: bound, propagation_s: p13.seconds});

  // Phase 2: caller inside the login allowlist.
  const p2 = await publish(config([`${me}/32`]), 'Acceptance phase 2 - login allowlist includes caller');
  const login = [];
  for (let i = 0; i < 6; i++) login.push(await hit('/auth/login', {method: 'POST'}));
  record('A04', login.slice(0, 5).every(x => x.status === 200) && login[5].status === 429 && Number(login[5].retryAfter) >= 1, {statuses: login.map(x => x.status), retry_after: login[5].retryAfter, limit: login[5].limit, propagation_s: p2.seconds});

  // Phase 3: caller in the global denylist.
  const p3 = await publish(config([`${me}/32`], [`${me}/32`]), 'Acceptance phase 3 - caller in global denylist');
  r = await hit('/products');
  record('A02', r.status === 403, {...r, propagation_s: p3.seconds});
  r = await hit('/reports/x', {headers: {'X-Api-Key': 'C'}});
  record('A07', r.status === 403, r);
  const spoofed = await hit('/products', {headers: {'X-Forwarded-For': '8.8.8.8'}});
  record('A15b', spoofed.status === 403, {note: 'caller denied; spoofed allowed IP must not bypass', ...spoofed});
} catch (error) {
  console.error('FAIL acceptance:', error.name, String(error.message).split('\n')[0].replace(/https?:\/\/\S+/g, '[URL omitted]'));
  process.exitCode = 1;
} finally {
  if (published) {
    const started = Date.now();
    const restored = await request(`/v1/versions/${originalVersion}/rollback`, 'POST', {comment: 'Acceptance A17 - restore version active before the run'});
    const seconds = await propagation(restored.data.version, started);
    const history = (await request('/v1/versions')).data;
    const entry = history.find(v => v.version === restored.data.version);
    const back = await hit('/products');
    record('A17', restored.status === 200 && entry?.active && entry.kind === 'rollback' && entry.rollback_of === originalVersion && back.status === 200, {version: restored.data.version, rollback_of: entry?.rollback_of, published_by_present: Boolean(entry?.published_by), propagation_s: seconds, traffic_after: back.status});
  }
  writeFileSync('loadtest/acceptance-results.json', JSON.stringify({measured_at: new Date().toISOString(), path: 'CloudFront -> ALB -> proxy -> mock', original_version: originalVersion, results}, null, 2));
  if (results.some(x => !x.pass)) process.exitCode = 1;
  await browser.close();
}
