import type { IpMode, PathRateLimitRule, RateLimitRule } from './types';

export const IP_MODE_LABEL: Record<IpMode, string> = {
  off: 'Sin filtro de IP (off)',
  denylist: 'Denylist: se bloquea lo listado',
  allowlist: 'Allowlist: solo pasa lo listado',
};

export const ALGORITHM_LABEL: Record<string, string> = {
  token_bucket: 'Token bucket',
  sliding_window: 'Sliding window',
};

export const STORE_FAILURE_LABEL: Record<string, string> = {
  fail_open: 'fail_open (dejar pasar)',
  fail_closed: 'fail_closed (bloquear)',
};

export function describeKey(key: string): string {
  if (key === 'ip') return 'por IP de cliente';
  if (key === 'global') return 'global (un solo contador)';
  if (key.startsWith('header:')) return `por cabecera ${key.slice('header:'.length)}`;
  return key;
}

export function describeRateLimit(rl: RateLimitRule | PathRateLimitRule): string {
  const burst = rl.burst > 0 ? ` + ráfaga ${rl.burst}` : ', sin ráfaga';
  return `${rl.limit} peticiones / ${rl.window_seconds} s${burst}, ${describeKey(rl.key)}`;
}
