import { z } from 'zod/mini';
import {
  HTTP_METHODS,
  IP_MODES,
  MATCH_TYPES,
  RATE_LIMIT_ALGORITHMS,
  STORE_FAILURE_POLICIES,
  type EdgeConfig,
} from './types';

// Validación runtime de la configuración que llega del Admin API.

const ipRule = z.object({
  mode: z.enum(IP_MODES),
  allow: z.array(z.string()),
  deny: z.array(z.string()),
});

const rateLimit = z.object({
  algorithm: z.enum(RATE_LIMIT_ALGORITHMS),
  key: z.string(),
  limit: z.number(),
  window_seconds: z.number(),
  burst: z.number(),
  on_store_failure: z.enum(STORE_FAILURE_POLICIES),
});

const pathRateLimit = z.object({
  algorithm: z.exactOptional(z.enum(RATE_LIMIT_ALGORITHMS)),
  key: z.string(),
  limit: z.number(),
  window_seconds: z.number(),
  burst: z.number(),
  on_store_failure: z.exactOptional(z.enum(STORE_FAILURE_POLICIES)),
});

const pathRule = z.object({
  id: z.string(),
  match: z.object({
    type: z.enum(MATCH_TYPES),
    pattern: z.string(),
    methods: z.exactOptional(z.array(z.enum(HTTP_METHODS))),
  }),
  priority: z.exactOptional(z.number()),
  ip: z.exactOptional(ipRule),
  rate_limit: z.exactOptional(pathRateLimit),
});

export const edgeConfigSchema: z.ZodMiniType<EdgeConfig> = z.object({
  global: z.object({ ip: ipRule, rate_limit: rateLimit }),
  paths: z.array(pathRule),
});
