import http from 'k6/http';
import { check } from 'k6';
const mode = __ENV.MODE || 'nominal';
const profiles = {
  nominal: { executor: 'constant-arrival-rate', rate: 5000, timeUnit: '1m', duration: '5m', preAllocatedVUs: 150, maxVUs: 500 },
  burst: { executor: 'constant-arrival-rate', rate: 50000, timeUnit: '1m', duration: '10m', preAllocatedVUs: 1200, maxVUs: 2500 },
  stress: { executor: 'ramping-arrival-rate', startRate: 100, timeUnit: '1s', preAllocatedVUs: 1000, maxVUs: 4000, stages: [{target: 500, duration: '2m'}, {target: 1000,duration:'2m'}, {target:2000,duration:'2m'}] },
};
export const options = { scenarios: { traffic: profiles[mode] }, thresholds: { http_req_failed: ['rate<0.01'], checks: ['rate>0.99'] } };
export default function () {
  const response = http.get(`${__ENV.PROXY_URL}/products`, { headers: { 'X-Request-Id': `k6-${__VU}-${__ITER}` } });
  check(response, { 'forwarded': r => r.status === 200 });
}
export function handleSummary(data) { return { 'loadtest/results.json': JSON.stringify(data, null, 2) }; }
