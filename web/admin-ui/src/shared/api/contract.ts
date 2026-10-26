import { z } from 'zod/mini';
import { edgeConfigSchema } from '../../features/rules/model/schemas';
import type { EdgeConfig, GlobalRule, HttpMethod, PathRule } from '../../features/rules/model/types';

// Contrato del Admin API consumido por la UI. Debe mantenerse alineado con el OpenAPI del servicio admin.

export const draftSchema = z.object({
  /** Revisión del borrador para control de concurrencia optimista (If-Match). */
  revision: z.number(),
  based_on_version: z.number(),
  has_unpublished_changes: z.boolean(),
  config: edgeConfigSchema,
});
export type Draft = z.infer<typeof draftSchema>;

export const versionSummarySchema = z.object({
  version: z.number(),
  published_at: z.string(),
  published_by: z.string(),
  comment: z.string(),
  kind: z.enum(['publish', 'rollback']),
  rollback_of: z.nullable(z.number()),
  active: z.boolean(),
});
export type VersionSummary = z.infer<typeof versionSummarySchema>;
export const versionListSchema = z.array(versionSummarySchema);

export const versionDetailSchema = z.extend(versionSummarySchema, { config: edgeConfigSchema });
export type VersionDetail = z.infer<typeof versionDetailSchema>;

export const decisionSchema = z.enum(['allowed', 'blocked_ip', 'rate_limited']);
export type Decision = z.infer<typeof decisionSchema>;

const sourceSchema = z.enum(['path', 'global']);
export type RuleSource = z.infer<typeof sourceSchema>;

export const simulationResultSchema = z.object({
  decision: decisionSchema,
  status_code: z.number(),
  matched_rule_id: z.nullable(z.string()),
  shadowed_rule_ids: z.array(z.string()),
  evaluated_version: z.union([z.number(), z.literal('draft')]),
  ip: z.object({
    source: sourceSchema,
    mode: z.enum(['off', 'denylist', 'allowlist']),
    matched_entry: z.nullable(z.string()),
  }),
  rate_limit: z.object({
    source: sourceSchema,
    counter_key: z.string(),
    limit: z.number(),
    window_seconds: z.number(),
    burst: z.number(),
    algorithm: z.string(),
    on_store_failure: z.string(),
    remaining: z.nullable(z.number()),
  }),
  explanation: z.array(z.string()),
});
export type SimulationResult = z.infer<typeof simulationResultSchema>;

export interface SimulationRequest {
  ip: string;
  method: HttpMethod;
  path: string;
  headers: Record<string, string>;
  /** Evaluar contra la versión activa o contra el borrador sin publicar. */
  target: 'active' | 'draft';
}

export const statusSchema = z.object({
  active_version: z.number(),
  generated_at: z.string(),
  instances: z.array(
    z.object({
      id: z.string(),
      availability_zone: z.string(),
      config_version: z.number(),
      last_reload_at: z.string(),
      healthy: z.boolean(),
    }),
  ),
  metrics: z.array(
    z.object({
      minute: z.string(),
      requests: z.number(),
      blocked_ip: z.number(),
      rate_limited: z.number(),
    }),
  ),
});
export type SystemStatus = z.infer<typeof statusSchema>;

export interface AdminApi {
  getDraft(): Promise<Draft>;
  updateGlobal(global: GlobalRule, revision: number): Promise<Draft>;
  createPathRule(rule: PathRule, revision: number): Promise<Draft>;
  updatePathRule(id: string, rule: PathRule, revision: number): Promise<Draft>;
  deletePathRule(id: string, revision: number): Promise<Draft>;
  discardDraft(): Promise<Draft>;

  listVersions(): Promise<VersionSummary[]>;
  getVersion(version: number): Promise<VersionDetail>;
  publish(comment: string, revision: number): Promise<VersionSummary>;
  rollback(version: number, comment: string): Promise<VersionSummary>;

  simulate(request: SimulationRequest): Promise<SimulationResult>;
  getStatus(): Promise<SystemStatus>;
}

export type { EdgeConfig };
