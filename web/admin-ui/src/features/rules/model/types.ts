// Modelo de configuración del Edge Proxy (sección 4.4 del documento de la prueba).

export const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const IP_MODES = ['off', 'denylist', 'allowlist'] as const;
export type IpMode = (typeof IP_MODES)[number];

export const RATE_LIMIT_ALGORITHMS = ['token_bucket', 'sliding_window'] as const;
export type RateLimitAlgorithm = (typeof RATE_LIMIT_ALGORITHMS)[number];

export const STORE_FAILURE_POLICIES = ['fail_open', 'fail_closed'] as const;
export type StoreFailurePolicy = (typeof STORE_FAILURE_POLICIES)[number];

export const MATCH_TYPES = ['exact', 'prefix', 'glob'] as const;
export type MatchType = (typeof MATCH_TYPES)[number];

/** `ip`, `global` o `header:<Nombre>` */
export type RateLimitKey = string;

export interface IpRule {
  mode: IpMode;
  allow: string[];
  deny: string[];
}

export interface RateLimitRule {
  algorithm: RateLimitAlgorithm;
  key: RateLimitKey;
  limit: number;
  window_seconds: number;
  burst: number;
  on_store_failure: StoreFailurePolicy;
}

/**
 * En una regla de path, algorithm y on_store_failure son opcionales:
 * si se omiten se heredan del rate limit global.
 */
export interface PathRateLimitRule {
  algorithm?: RateLimitAlgorithm;
  key: RateLimitKey;
  limit: number;
  window_seconds: number;
  burst: number;
  on_store_failure?: StoreFailurePolicy;
}

export interface PathMatch {
  type: MatchType;
  pattern: string;
  /** Vacío u omitido = aplica a todos los métodos. */
  methods?: HttpMethod[];
}

export interface PathRule {
  id: string;
  match: PathMatch;
  priority?: number;
  /** Omitido = se hereda de la regla global. */
  ip?: IpRule;
  /** Omitido = se hereda de la regla global. */
  rate_limit?: PathRateLimitRule;
}

export interface GlobalRule {
  ip: IpRule;
  rate_limit: RateLimitRule;
}

export interface EdgeConfig {
  global: GlobalRule;
  paths: PathRule[];
}
