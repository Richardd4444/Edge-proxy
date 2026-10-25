import { isIpv4, isIpv6 } from '../rules/model/cidr';
import type { FieldErrors } from '../rules/model/form';
import type { HttpMethod } from '../rules/model/types';
import type { SimulationRequest } from '../../shared/api/contract';

export interface SimulatorValues {
  ip: string;
  method: HttpMethod;
  path: string;
  headersText: string;
  target: 'active' | 'draft';
}

const HEADER_LINE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+)\s*:\s*(.*)$/;

export function parseSimulatorForm(values: SimulatorValues): { ok: true; request: SimulationRequest } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const ip = values.ip.trim();
  if (!isIpv4(ip) && !isIpv6(ip)) errors.ip = 'Escribe una IP individual IPv4 o IPv6 (sin prefijo CIDR).';

  const path = values.path.trim();
  if (!path.startsWith('/')) errors.path = 'El path debe empezar por "/".';
  else if (/\s/.test(path)) errors.path = 'El path no puede contener espacios.';

  const headers: Record<string, string> = {};
  const badLines: number[] = [];
  values.headersText.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    const match = HEADER_LINE.exec(line.trim());
    if (match?.[1] !== undefined && match[2] !== undefined) headers[match[1]] = match[2];
    else badLines.push(i + 1);
  });
  if (badLines.length > 0) errors.headers = `Formato "Nombre: valor" inválido en la(s) línea(s) ${badLines.join(', ')}.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // El path se envía sin query string: las reglas no evalúan la query.
  return { ok: true, request: { ip, method: values.method, path: path.split('?')[0] ?? path, headers, target: values.target } };
}

export const EXAMPLES: { label: string; values: Omit<SimulatorValues, 'target'> }[] = [
  { label: 'IP permitida → /products', values: { ip: '192.0.2.10', method: 'GET', path: '/products', headersText: '' } },
  { label: 'IP en denylist global', values: { ip: '203.0.113.7', method: 'GET', path: '/products', headersText: '' } },
  { label: 'Login fuera de allowlist', values: { ip: '192.0.2.10', method: 'POST', path: '/auth/login', headersText: '' } },
  { label: 'GET /auth/login', values: { ip: '198.51.100.5', method: 'GET', path: '/auth/login', headersText: '' } },
  { label: 'Reports con API key', values: { ip: '192.0.2.10', method: 'GET', path: '/reports/x', headersText: 'X-Api-Key: A' } },
  { label: 'Prefijo más largo', values: { ip: '192.0.2.10', method: 'GET', path: '/api/v2/users', headersText: '' } },
];
