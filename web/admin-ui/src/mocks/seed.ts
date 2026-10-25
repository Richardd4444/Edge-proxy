import type { EdgeConfig } from '../features/rules/model/types';

// Configuración de ejemplo del documento de la prueba (sección 4.4) + reglas para los casos A08/A09.
// Rangos de documentación (RFC 5737 / RFC 3849): no son datos reales.

export const seedConfig: EdgeConfig = {
  global: {
    ip: { mode: 'denylist', deny: ['203.0.113.0/24', '2001:db8::/32'], allow: [] },
    rate_limit: {
      algorithm: 'token_bucket',
      key: 'ip',
      limit: 100,
      window_seconds: 60,
      burst: 20,
      on_store_failure: 'fail_open',
    },
  },
  paths: [
    {
      id: 'login',
      match: { type: 'exact', pattern: '/auth/login', methods: ['POST'] },
      priority: 100,
      ip: { mode: 'allowlist', allow: ['198.51.100.0/24'], deny: [] },
      rate_limit: { key: 'ip', limit: 5, window_seconds: 60, burst: 0, on_store_failure: 'fail_closed' },
    },
    {
      id: 'reports',
      match: { type: 'prefix', pattern: '/reports/' },
      rate_limit: { key: 'header:X-Api-Key', limit: 20, window_seconds: 60, burst: 5 },
    },
    {
      id: 'auth',
      match: { type: 'prefix', pattern: '/auth/' },
      rate_limit: { key: 'ip', limit: 30, window_seconds: 60, burst: 5 },
    },
    {
      id: 'api',
      match: { type: 'prefix', pattern: '/api/' },
      rate_limit: { key: 'ip', limit: 200, window_seconds: 60, burst: 40 },
    },
    {
      id: 'api-v2',
      match: { type: 'prefix', pattern: '/api/v2/' },
      rate_limit: { key: 'ip', limit: 50, window_seconds: 60, burst: 10 },
    },
  ],
};
