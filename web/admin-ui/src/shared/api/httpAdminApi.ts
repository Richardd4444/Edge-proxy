import {
  draftSchema,
  simulationResultSchema,
  statusSchema,
  versionDetailSchema,
  versionListSchema,
  versionSummarySchema,
  type AdminApi,
} from './contract';
import { createHttpClient, type HttpClientOptions } from './httpClient';

export function createHttpAdminApi(options: HttpClientOptions): AdminApi {
  const request = createHttpClient(options);
  const id = encodeURIComponent;

  return {
    getDraft: () => request('/v1/draft', draftSchema),
    updateGlobal: (global, revision) =>
      request('/v1/draft/global', draftSchema, { method: 'PUT', body: global, ifMatch: revision }),
    createPathRule: (rule, revision) =>
      request('/v1/draft/paths', draftSchema, { method: 'POST', body: rule, ifMatch: revision }),
    updatePathRule: (ruleId, rule, revision) =>
      request(`/v1/draft/paths/${id(ruleId)}`, draftSchema, { method: 'PUT', body: rule, ifMatch: revision }),
    deletePathRule: (ruleId, revision) =>
      request(`/v1/draft/paths/${id(ruleId)}`, draftSchema, { method: 'DELETE', ifMatch: revision }),
    discardDraft: () => request('/v1/draft', draftSchema, { method: 'DELETE' }),

    listVersions: () => request('/v1/versions', versionListSchema),
    getVersion: (version) => request(`/v1/versions/${version}`, versionDetailSchema),
    publish: (comment, revision) =>
      request('/v1/versions', versionSummarySchema, { method: 'POST', body: { comment }, ifMatch: revision }),
    rollback: (version, comment) =>
      request(`/v1/versions/${version}/rollback`, versionSummarySchema, { method: 'POST', body: { comment } }),

    simulate: (body) => request('/v1/simulate', simulationResultSchema, { method: 'POST', body }),
    getStatus: () => request('/v1/status', statusSchema),
  };
}
