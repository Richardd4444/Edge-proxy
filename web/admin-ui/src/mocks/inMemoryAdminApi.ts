import { checkIpOrCidr } from '../features/rules/model/cidr';
import { evaluateRequest } from '../features/rules/model/evaluate';
import type { EdgeConfig, PathRule } from '../features/rules/model/types';
import type { AdminApi, Draft, SystemStatus, VersionDetail, VersionSummary } from '../shared/api/contract';
import { ApiError, type ApiFieldError } from '../shared/api/errors';
import { seedConfig } from './seed';

// Adaptador en memoria del Admin API para desarrollo local, demos y pruebas e2e.
// Reproduce el contrato (409 por revisión, 422 por validación, 403 por rol) pero NO es un control de seguridad.

const PROPAGATION_STEP_MS = 8_000;
const INSTANCES = [
  { id: 'proxy-task-1a', availability_zone: 'us-east-1a' },
  { id: 'proxy-task-1b', availability_zone: 'us-east-1b' },
  { id: 'proxy-task-1c', availability_zone: 'us-east-1c' },
];

const clone = <T>(value: T): T => structuredClone(value);
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function serverValidate(config: EdgeConfig): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const checkList = (list: string[], path: string) =>
    list.forEach((entry, i) => {
      const result = checkIpOrCidr(entry);
      if (!result.valid) errors.push({ path: `${path}[${i}]`, message: `CIDR inválido "${entry}": ${result.reason}` });
    });
  checkList(config.global.ip.allow, 'global.ip.allow');
  checkList(config.global.ip.deny, 'global.ip.deny');
  const ids = new Set<string>();
  config.paths.forEach((rule, i) => {
    if (ids.has(rule.id)) errors.push({ path: `paths[${i}].id`, message: `id duplicado "${rule.id}"` });
    ids.add(rule.id);
    if (!rule.match.pattern.startsWith('/')) errors.push({ path: `paths[${i}].match.pattern`, message: 'debe empezar por "/"' });
    if (rule.ip) {
      checkList(rule.ip.allow, `paths[${i}].ip.allow`);
      checkList(rule.ip.deny, `paths[${i}].ip.deny`);
    }
  });
  return errors;
}

export interface InMemoryOptions {
  latencyMs?: number;
  getActor: () => { username: string; canEdit: boolean } | null;
  now?: () => number;
}

export function createInMemoryAdminApi(options: InMemoryOptions): AdminApi {
  const latency = options.latencyMs ?? 250;
  const now = options.now ?? Date.now;

  const t0 = now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const versions: VersionDetail[] = [
    { version: 10, published_at: iso(t0 - 5 * 86_400_000), published_by: 'ana.ops', comment: 'Configuración inicial', kind: 'publish', rollback_of: null, active: false, config: { ...clone(seedConfig), paths: [] } },
    { version: 11, published_at: iso(t0 - 2 * 86_400_000), published_by: 'ana.ops', comment: 'Regla de login y reports', kind: 'publish', rollback_of: null, active: false, config: { ...clone(seedConfig), paths: clone(seedConfig.paths.slice(0, 2)) } },
    { version: 12, published_at: iso(t0 - 3_600_000), published_by: 'carlos.sre', comment: 'Límites para /api y /auth', kind: 'publish', rollback_of: null, active: true, config: clone(seedConfig) },
  ];
  let activatedAt = t0 - 3_600_000;
  let previousVersion = 11;
  let draft: Draft = { revision: 1, based_on_version: 12, has_unpublished_changes: false, config: clone(seedConfig) };

  const active = () => versions.find((v) => v.active) ?? (versions.at(-1) as VersionDetail);
  const summary = ({ config, ...rest }: VersionDetail): VersionSummary => clone(rest);

  async function guard(mutation: boolean) {
    await delay(latency);
    const actor = options.getActor();
    if (!actor) throw new ApiError(401, 'unauthorized');
    if (mutation && !actor.canEdit) throw new ApiError(403, 'forbidden');
    return actor;
  }

  function checkRevision(revision: number) {
    if (revision !== draft.revision) throw new ApiError(409, 'revision mismatch');
  }

  function commitDraft(config: EdgeConfig): Draft {
    const errors = serverValidate(config);
    if (errors.length > 0) throw new ApiError(422, 'invalid config', { fieldErrors: errors });
    draft = {
      revision: draft.revision + 1,
      based_on_version: active().version,
      has_unpublished_changes: JSON.stringify(config) !== JSON.stringify(active().config),
      config,
    };
    return clone(draft);
  }

  function activate(config: EdgeConfig, by: string, comment: string, rollbackOf: number | null): VersionSummary {
    const errors = serverValidate(config);
    if (errors.length > 0) throw new ApiError(422, 'invalid config', { fieldErrors: errors });
    previousVersion = active().version;
    versions.forEach((v) => (v.active = false));
    const created: VersionDetail = {
      version: previousVersion + 1,
      published_at: iso(now()),
      published_by: by,
      comment,
      kind: rollbackOf === null ? 'publish' : 'rollback',
      rollback_of: rollbackOf,
      active: true,
      config: clone(config),
    };
    versions.push(created);
    activatedAt = now();
    draft = { revision: draft.revision + 1, based_on_version: created.version, has_unpublished_changes: false, config: clone(config) };
    return summary(created);
  }

  function findPath(id: string): PathRule {
    const rule = draft.config.paths.find((r) => r.id === id);
    if (!rule) throw new ApiError(404, 'not found');
    return rule;
  }

  return {
    async getDraft() {
      await guard(false);
      return clone(draft);
    },
    async updateGlobal(global, revision) {
      await guard(true);
      checkRevision(revision);
      return commitDraft({ ...clone(draft.config), global: clone(global) });
    },
    async createPathRule(rule, revision) {
      await guard(true);
      checkRevision(revision);
      return commitDraft({ ...clone(draft.config), paths: [...clone(draft.config.paths), clone(rule)] });
    },
    async updatePathRule(id, rule, revision) {
      await guard(true);
      checkRevision(revision);
      findPath(id);
      return commitDraft({
        ...clone(draft.config),
        paths: draft.config.paths.map((r) => (r.id === id ? clone(rule) : clone(r))),
      });
    },
    async deletePathRule(id, revision) {
      await guard(true);
      checkRevision(revision);
      findPath(id);
      return commitDraft({ ...clone(draft.config), paths: clone(draft.config.paths.filter((r) => r.id !== id)) });
    },
    async discardDraft() {
      await guard(true);
      return commitDraft(clone(active().config));
    },

    async listVersions() {
      await guard(false);
      return versions.map(summary).reverse();
    },
    async getVersion(version) {
      await guard(false);
      const found = versions.find((v) => v.version === version);
      if (!found) throw new ApiError(404, 'not found');
      return clone(found);
    },
    async publish(comment, revision) {
      const actor = await guard(true);
      checkRevision(revision);
      if (!draft.has_unpublished_changes) throw new ApiError(422, 'No hay cambios para publicar.');
      return activate(draft.config, actor.username, comment, null);
    },
    async rollback(version, comment) {
      const actor = await guard(true);
      const target = versions.find((v) => v.version === version);
      if (!target) throw new ApiError(404, 'not found');
      if (target.active) throw new ApiError(422, 'La versión ya está activa.');
      return activate(target.config, actor.username, comment, version);
    },

    async simulate(request) {
      await guard(false);
      const source = request.target === 'draft' ? draft.config : active().config;
      return evaluateRequest(source, request, request.target === 'draft' ? 'draft' : active().version);
    },
    async getStatus() {
      await guard(false);
      const t = now();
      const elapsed = t - activatedAt;
      const status: SystemStatus = {
        active_version: active().version,
        generated_at: iso(t),
        instances: INSTANCES.map((inst, i) => {
          const propagated = elapsed >= (i + 1) * PROPAGATION_STEP_MS;
          return {
            ...inst,
            config_version: propagated ? active().version : previousVersion,
            last_reload_at: iso(propagated ? activatedAt + (i + 1) * PROPAGATION_STEP_MS : activatedAt - 3_600_000),
            healthy: true,
          };
        }),
        metrics: Array.from({ length: 15 }, (_, k) => {
          const minute = Math.floor(t / 60_000) - (14 - k);
          const wave = Math.sin(minute / 3);
          return {
            minute: iso(minute * 60_000),
            requests: Math.round(5000 + 600 * wave + (minute % 7) * 40),
            blocked_ip: Math.round(30 + 12 * Math.abs(wave)),
            rate_limited: Math.round(55 + 25 * Math.cos(minute / 2)),
          };
        }),
      };
      return status;
    },
  };
}
