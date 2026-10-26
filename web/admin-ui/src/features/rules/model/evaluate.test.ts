import { seedConfig } from '../../../mocks/seed';
import { evaluateRequest } from './evaluate';
import { sortByPrecedence } from './precedence';
import type { EdgeConfig } from './types';

const evaluate = (ip: string, method: 'GET' | 'POST', path: string, headers: Record<string, string> = {}, config: EdgeConfig = seedConfig) =>
  evaluateRequest(config, { ip, method, path, headers }, 12);

// Casos de aceptación del documento que dependen solo de la semántica de reglas.
describe('semántica de reglas (sección 4.4)', () => {
  it('A01: IP no denegada pasa con la regla global', () => {
    const r = evaluate('192.0.2.10', 'GET', '/products');
    expect(r).toMatchObject({ decision: 'allowed', status_code: 200, matched_rule_id: null });
  });

  it('A02: IP en denylist global → 403', () => {
    expect(evaluate('203.0.113.7', 'GET', '/products')).toMatchObject({ decision: 'blocked_ip', status_code: 403 });
  });

  it('A03: login desde IP fuera de su allowlist → 403 aunque la global la permita', () => {
    const r = evaluate('192.0.2.10', 'POST', '/auth/login');
    expect(r).toMatchObject({ decision: 'blocked_ip', matched_rule_id: 'login', ip: { source: 'path', mode: 'allowlist' } });
  });

  it('A05: GET /auth/login no coincide con login (solo POST) y cae en prefix /auth/', () => {
    const r = evaluate('198.51.100.5', 'GET', '/auth/login');
    expect(r.matched_rule_id).toBe('auth');
    expect(r.ip.source).toBe('global');
  });

  it('A06: reports cuenta por X-Api-Key con contadores independientes por clave', () => {
    const a = evaluate('192.0.2.10', 'GET', '/reports/x', { 'x-api-key': 'A' });
    const b = evaluate('192.0.2.10', 'GET', '/reports/x', { 'X-Api-Key': 'B' });
    expect(a.rate_limit.counter_key).toBe('reports:header:X-Api-Key=A');
    expect(b.rate_limit.counter_key).toBe('reports:header:X-Api-Key=B');
  });

  it('A07: reports hereda la denylist global', () => {
    const r = evaluate('203.0.113.9', 'GET', '/reports/x');
    expect(r).toMatchObject({ decision: 'blocked_ip', matched_rule_id: 'reports', ip: { source: 'global' } });
  });

  it('A08: gana el prefijo más largo', () => {
    const r = evaluate('192.0.2.10', 'GET', '/api/v2/users');
    expect(r.matched_rule_id).toBe('api-v2');
    expect(r.shadowed_rule_ids).toEqual(['api']);
  });

  it('A09: exact gana sobre prefix', () => {
    const r = evaluate('198.51.100.5', 'POST', '/auth/login');
    expect(r.matched_rule_id).toBe('login');
    expect(r.shadowed_rule_ids).toContain('auth');
  });

  it('hereda algoritmo y política del global cuando la regla de path no los define', () => {
    const r = evaluate('192.0.2.10', 'GET', '/reports/x');
    expect(r.rate_limit).toMatchObject({ source: 'path', limit: 20, algorithm: 'token_bucket', on_store_failure: 'fail_open' });
  });

  it('deny gana sobre allow', () => {
    const config: EdgeConfig = {
      ...seedConfig,
      global: { ...seedConfig.global, ip: { mode: 'allowlist', allow: ['10.0.0.0/8'], deny: ['10.1.0.0/16'] } },
      paths: [],
    };
    expect(evaluate('10.1.2.3', 'GET', '/', {}, config).decision).toBe('blocked_ip');
    expect(evaluate('10.2.2.3', 'GET', '/', {}, config).decision).toBe('allowed');
  });

  it('glob tiene menor precedencia y el empate se resuelve por priority', () => {
    const ordered = sortByPrecedence([
      { id: 'g', match: { type: 'glob', pattern: '/a/**' } },
      { id: 'p-low', match: { type: 'prefix', pattern: '/a/' }, priority: 1 },
      { id: 'p-high', match: { type: 'prefix', pattern: '/a/' }, priority: 5 },
      { id: 'e', match: { type: 'exact', pattern: '/a/b' } },
    ]);
    expect(ordered.map((r) => r.id)).toEqual(['e', 'p-high', 'p-low', 'g']);
  });
});
