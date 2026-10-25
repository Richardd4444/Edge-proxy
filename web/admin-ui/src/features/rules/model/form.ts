import { checkIpOrCidr, parseIpList } from './cidr';
import type {
  GlobalRule,
  HttpMethod,
  IpMode,
  IpRule,
  MatchType,
  PathRateLimitRule,
  PathRule,
  RateLimitAlgorithm,
  RateLimitRule,
  StoreFailurePolicy,
} from './types';

// Valores de formulario (strings tal como los escribe el usuario) y su conversión validada
// al modelo de dominio. La validación de cliente es ayuda al usuario; el Admin API vuelve a validar.

export type Inheritable<T> = T | 'inherit';
export type KeyType = 'ip' | 'global' | 'header';

export interface IpFormValues {
  mode: IpMode;
  allowText: string;
  denyText: string;
}

export interface RateLimitFormValues {
  algorithm: Inheritable<RateLimitAlgorithm>;
  keyType: KeyType;
  headerName: string;
  limit: string;
  windowSeconds: string;
  burst: string;
  onStoreFailure: Inheritable<StoreFailurePolicy>;
}

export interface GlobalFormValues {
  ip: IpFormValues;
  rateLimit: RateLimitFormValues;
}

export interface PathFormValues {
  id: string;
  matchType: MatchType;
  pattern: string;
  methods: HttpMethod[];
  priority: string;
  inheritIp: boolean;
  ip: IpFormValues;
  inheritRateLimit: boolean;
  rateLimit: RateLimitFormValues;
}

/** Errores por campo, con claves tipo `rateLimit.limit`. */
export type FieldErrors = Record<string, string>;

export type ParseResult<T> =
  | { ok: true; value: T; warnings: string[] }
  | { ok: false; errors: FieldErrors; warnings: string[] };

// ---------- dominio → formulario ----------

export function ipToForm(ip: IpRule): IpFormValues {
  return { mode: ip.mode, allowText: ip.allow.join('\n'), denyText: ip.deny.join('\n') };
}

function keyToForm(key: string): Pick<RateLimitFormValues, 'keyType' | 'headerName'> {
  if (key.startsWith('header:')) return { keyType: 'header', headerName: key.slice('header:'.length) };
  return { keyType: key === 'global' ? 'global' : 'ip', headerName: '' };
}

export function rateLimitToForm(rl: RateLimitRule | PathRateLimitRule): RateLimitFormValues {
  return {
    algorithm: rl.algorithm ?? 'inherit',
    ...keyToForm(rl.key),
    limit: String(rl.limit),
    windowSeconds: String(rl.window_seconds),
    burst: String(rl.burst),
    onStoreFailure: rl.on_store_failure ?? 'inherit',
  };
}

export function globalToForm(global: GlobalRule): GlobalFormValues {
  return { ip: ipToForm(global.ip), rateLimit: rateLimitToForm(global.rate_limit) };
}

export function pathToForm(rule: PathRule | null, global: GlobalRule): PathFormValues {
  // Al heredar, se precargan los valores globales para que "definir" parta de ellos.
  const inheritedRateLimit: RateLimitFormValues = {
    ...rateLimitToForm(global.rate_limit),
    algorithm: 'inherit',
    onStoreFailure: 'inherit',
  };
  return {
    id: rule?.id ?? '',
    matchType: rule?.match.type ?? 'prefix',
    pattern: rule?.match.pattern ?? '',
    methods: rule?.match.methods ?? [],
    priority: rule?.priority === undefined ? '' : String(rule.priority),
    inheritIp: rule ? rule.ip === undefined : true,
    ip: ipToForm(rule?.ip ?? global.ip),
    inheritRateLimit: rule ? rule.rate_limit === undefined : true,
    rateLimit: rule?.rate_limit ? rateLimitToForm(rule.rate_limit) : inheritedRateLimit,
  };
}

// ---------- validadores ----------

const HEADER_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const RULE_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;

function parseInteger(raw: string, min: number, max: number): number | string {
  const value = raw.trim();
  if (value === '') return 'Es obligatorio.';
  if (!/^-?\d+$/.test(value)) return 'Debe ser un número entero.';
  const n = Number(value);
  if (n < min || n > max) return `Debe estar entre ${min} y ${max}.`;
  return n;
}

function validateIpList(text: string, field: string, errors: FieldErrors): string[] {
  const entries = parseIpList(text);
  const invalid = entries
    .map((entry) => ({ entry, check: checkIpOrCidr(entry) }))
    .filter((x) => !x.check.valid);
  if (invalid.length > 0) {
    errors[field] = invalid
      .map(({ entry, check }) => `"${entry}" ${check.valid ? '' : check.reason}`)
      .join('; ');
  }
  return entries;
}

function parseIp(values: IpFormValues, prefix: string, errors: FieldErrors, warnings: string[]): IpRule {
  const allow = validateIpList(values.allowText, `${prefix}.allow`, errors);
  const deny = validateIpList(values.denyText, `${prefix}.deny`, errors);

  if (values.mode === 'allowlist' && allow.length === 0) {
    errors[`${prefix}.allow`] ??= 'En modo allowlist debes indicar al menos una IP o CIDR; si no, se bloquearía todo el tráfico.';
  }
  const both = allow.filter((a) => deny.includes(a));
  if (both.length > 0) warnings.push(`${both.join(', ')} está en allow y deny: deny siempre gana.`);
  if (values.mode === 'denylist' && allow.length > 0) {
    warnings.push('En modo denylist la lista allow no se usa para permitir tráfico.');
  }
  if (values.mode === 'off' && (allow.length > 0 || deny.length > 0)) {
    warnings.push('El modo off ignora las listas de IP.');
  }
  for (const [name, list] of [['allow', allow], ['deny', deny]] as const) {
    if (new Set(list).size !== list.length) warnings.push(`La lista ${name} tiene entradas duplicadas.`);
  }
  return { mode: values.mode, allow, deny };
}

function parseRateLimitCommon(values: RateLimitFormValues, prefix: string, errors: FieldErrors) {
  let key = values.keyType as string;
  if (values.keyType === 'header') {
    const name = values.headerName.trim();
    if (!HEADER_TOKEN.test(name)) {
      errors[`${prefix}.headerName`] = 'Indica un nombre de cabecera HTTP válido, p. ej. X-Api-Key.';
    }
    key = `header:${name}`;
  }
  const limit = parseInteger(values.limit, 1, 1_000_000);
  const windowSeconds = parseInteger(values.windowSeconds, 1, 86_400);
  const burst = parseInteger(values.burst, 0, 1_000_000);
  if (typeof limit === 'string') errors[`${prefix}.limit`] = limit;
  if (typeof windowSeconds === 'string') errors[`${prefix}.windowSeconds`] = windowSeconds;
  if (typeof burst === 'string') errors[`${prefix}.burst`] = burst;
  return {
    key,
    limit: typeof limit === 'number' ? limit : 0,
    window_seconds: typeof windowSeconds === 'number' ? windowSeconds : 0,
    burst: typeof burst === 'number' ? burst : 0,
  };
}

export function parseGlobalForm(values: GlobalFormValues): ParseResult<GlobalRule> {
  const errors: FieldErrors = {};
  const warnings: string[] = [];
  const ip = parseIp(values.ip, 'ip', errors, warnings);
  const common = parseRateLimitCommon(values.rateLimit, 'rateLimit', errors);
  const { algorithm, onStoreFailure } = values.rateLimit;
  if (algorithm === 'inherit') errors['rateLimit.algorithm'] = 'La regla global debe definir el algoritmo.';
  if (onStoreFailure === 'inherit') errors['rateLimit.onStoreFailure'] = 'La regla global debe definir la política.';

  if (Object.keys(errors).length > 0 || algorithm === 'inherit' || onStoreFailure === 'inherit') {
    return { ok: false, errors, warnings };
  }
  return {
    ok: true,
    warnings,
    value: { ip, rate_limit: { ...common, algorithm, on_store_failure: onStoreFailure } },
  };
}

function validatePattern(type: MatchType, raw: string): string | null {
  const pattern = raw.trim();
  if (pattern === '') return 'Es obligatorio.';
  if (!pattern.startsWith('/')) return 'Debe empezar por "/".';
  if (pattern.length > 512) return 'Máximo 512 caracteres.';
  if (/\s/.test(pattern)) return 'No puede contener espacios.';
  if (/[?#]/.test(pattern) && type !== 'glob') return 'No incluyas query string ni fragmento (?, #).';
  if (type !== 'glob' && pattern.includes('*')) return 'El comodín * solo se permite en reglas glob.';
  if (type === 'glob' && pattern.includes('#')) return 'No incluyas fragmento (#).';
  return null;
}

function methodsOverlap(a: readonly HttpMethod[] | undefined, b: readonly HttpMethod[]): boolean {
  if (!a || a.length === 0 || b.length === 0) return true;
  return a.some((m) => b.includes(m));
}

export function parsePathForm(
  values: PathFormValues,
  otherRules: readonly PathRule[],
): ParseResult<PathRule> {
  const errors: FieldErrors = {};
  const warnings: string[] = [];

  const id = values.id.trim();
  if (!RULE_ID.test(id)) {
    errors.id = 'Usa minúsculas, números, "-" o "_" (máx. 63, empieza por letra o número).';
  } else if (otherRules.some((r) => r.id === id)) {
    errors.id = `Ya existe una regla con id "${id}".`;
  }

  const patternError = validatePattern(values.matchType, values.pattern);
  if (patternError) errors.pattern = patternError;
  const pattern = values.pattern.trim();

  let priority: number | undefined;
  if (values.priority.trim() !== '') {
    const parsed = parseInteger(values.priority, 0, 10_000);
    if (typeof parsed === 'string') errors.priority = parsed;
    else priority = parsed;
  }

  const conflict = otherRules.find(
    (r) =>
      r.match.type === values.matchType &&
      r.match.pattern === pattern &&
      (r.priority ?? 0) === (priority ?? 0) &&
      methodsOverlap(r.match.methods, values.methods),
  );
  if (conflict && !errors.pattern) {
    errors.pattern = `Conflicto con la regla "${conflict.id}": mismo tipo, patrón, métodos y prioridad. Cambia la prioridad o los métodos para que la precedencia no sea ambigua.`;
  }

  const ip = values.inheritIp ? undefined : parseIp(values.ip, 'ip', errors, warnings);

  let rateLimit: PathRateLimitRule | undefined;
  if (!values.inheritRateLimit) {
    const common = parseRateLimitCommon(values.rateLimit, 'rateLimit', errors);
    rateLimit = { ...common };
    if (values.rateLimit.algorithm !== 'inherit') rateLimit.algorithm = values.rateLimit.algorithm;
    if (values.rateLimit.onStoreFailure !== 'inherit') rateLimit.on_store_failure = values.rateLimit.onStoreFailure;
  }

  if (values.inheritIp && values.inheritRateLimit) {
    warnings.push('La regla hereda IP y rate limit de la global: solo aporta contadores independientes.');
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors, warnings };

  const rule: PathRule = {
    id,
    match: { type: values.matchType, pattern, ...(values.methods.length > 0 ? { methods: values.methods } : {}) },
  };
  if (priority !== undefined) rule.priority = priority;
  if (ip) rule.ip = ip;
  if (rateLimit) rule.rate_limit = rateLimit;
  return { ok: true, value: rule, warnings };
}
