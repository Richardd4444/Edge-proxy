// Validación de IP individual o CIDR (IPv4 e IPv6) sin dependencias externas.

const IPV4_OCTET = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export function isIpv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((p) => IPV4_OCTET.test(p));
}

export function isIpv6(value: string): boolean {
  if (value.length === 0 || value.includes('%')) return false;

  let address = value;
  let groupsAvailable = 8;
  // IPv6 con IPv4 embebida al final, p. ej. ::ffff:192.0.2.1
  const lastColon = address.lastIndexOf(':');
  const tail = address.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!isIpv4(tail)) return false;
    address = address.slice(0, lastColon + 1) + '0';
    groupsAvailable = 7;
  }

  const doubleColon = address.split('::');
  if (doubleColon.length > 2) return false;

  const toGroups = (s: string) => (s === '' ? [] : s.split(':'));
  const head = toGroups(doubleColon[0] ?? '');
  const rest = doubleColon.length === 2 ? toGroups(doubleColon[1] ?? '') : [];
  const groups = [...head, ...rest];

  if (!groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return false;
  if (doubleColon.length === 2) return groups.length < groupsAvailable;
  return groups.length === groupsAvailable;
}

export type CidrCheck = { valid: true } | { valid: false; reason: string };

export function checkIpOrCidr(raw: string): CidrCheck {
  const value = raw.trim();
  if (value === '') return { valid: false, reason: 'está vacío' };

  const [address = '', prefix, extra] = value.split('/');
  if (extra !== undefined) return { valid: false, reason: 'tiene más de un "/"' };

  const v4 = isIpv4(address);
  const v6 = !v4 && isIpv6(address);
  if (!v4 && !v6) return { valid: false, reason: 'no es una dirección IPv4 ni IPv6 válida' };

  if (prefix === undefined) return { valid: true };
  if (!/^\d{1,3}$/.test(prefix)) return { valid: false, reason: 'el prefijo debe ser un número' };

  const max = v4 ? 32 : 128;
  if (Number(prefix) > max) {
    return { valid: false, reason: `el prefijo debe estar entre 0 y ${max} para ${v4 ? 'IPv4' : 'IPv6'}` };
  }
  return { valid: true };
}

/** Convierte el texto de un textarea (una entrada por línea o separada por comas) en lista. */
export function parseIpList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

function ipv4ToBigInt(ip: string): bigint {
  return ip.split('.').reduce((acc, octet) => (acc << 8n) + BigInt(Number(octet)), 0n);
}

function ipv6ToBigInt(ip: string): bigint {
  let address = ip;
  const lastColon = address.lastIndexOf(':');
  const tail = address.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = ipv4ToBigInt(tail);
    address = `${address.slice(0, lastColon + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const [head = '', rest] = address.split('::');
  const headGroups = head === '' ? [] : head.split(':');
  const restGroups = rest === undefined || rest === '' ? [] : rest.split(':');
  const zeros = rest === undefined ? [] : Array<string>(8 - headGroups.length - restGroups.length).fill('0');
  return [...headGroups, ...zeros, ...restGroups].reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g, 16)), 0n);
}

/** ¿`ip` (IPv4 o IPv6, sin prefijo) pertenece a `entry` (IP o CIDR)? Familias distintas nunca coinciden. */
export function ipInCidr(ip: string, entry: string): boolean {
  const [network = '', prefixText] = entry.trim().split('/');
  const ipIs4 = isIpv4(ip);
  const netIs4 = isIpv4(network);
  if (ipIs4 !== netIs4) return false;
  if (!ipIs4 && !(isIpv6(ip) && isIpv6(network))) return false;

  const bits = ipIs4 ? 32 : 128;
  const prefix = prefixText === undefined ? bits : Number(prefixText);
  const toBig = ipIs4 ? ipv4ToBigInt : ipv6ToBigInt;
  const shift = BigInt(bits - prefix);
  return toBig(ip) >> shift === toBig(network) >> shift;
}
