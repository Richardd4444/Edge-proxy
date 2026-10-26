import { Badge } from '../../../shared/components/Badge';
import { ALGORITHM_LABEL, describeRateLimit, IP_MODE_LABEL, STORE_FAILURE_LABEL } from '../model/describe';
import type { IpRule, PathRateLimitRule, RateLimitRule } from '../model/types';

export function InheritedBadge() {
  return <Badge tone="info">Heredado de global</Badge>;
}

export function IpSummary({ ip }: { ip: IpRule }) {
  return (
    <dl className="kv">
      <dt>Modo</dt>
      <dd>{IP_MODE_LABEL[ip.mode]}</dd>
      {ip.mode !== 'off' ? (
        <>
          <dt>Deny</dt>
          <dd>{ip.deny.length > 0 ? <ul className="chip-list">{ip.deny.map((e) => <li key={e}>{e}</li>)}</ul> : 'Ninguna'}</dd>
          {ip.mode === 'allowlist' ? (
            <>
              <dt>Allow</dt>
              <dd>{ip.allow.length > 0 ? <ul className="chip-list">{ip.allow.map((e) => <li key={e}>{e}</li>)}</ul> : 'Ninguna'}</dd>
            </>
          ) : null}
        </>
      ) : null}
    </dl>
  );
}

export function RateLimitSummary({ rateLimit, global }: { rateLimit: RateLimitRule | PathRateLimitRule; global: RateLimitRule }) {
  const algorithm = rateLimit.algorithm ?? global.algorithm;
  const onFailure = rateLimit.on_store_failure ?? global.on_store_failure;
  return (
    <dl className="kv">
      <dt>Límite</dt>
      <dd>{describeRateLimit(rateLimit)}</dd>
      <dt>Algoritmo</dt>
      <dd>
        {ALGORITHM_LABEL[algorithm] ?? algorithm} {rateLimit.algorithm === undefined ? <InheritedBadge /> : null}
      </dd>
      <dt>Si falla el contador</dt>
      <dd>
        {STORE_FAILURE_LABEL[onFailure] ?? onFailure} {rateLimit.on_store_failure === undefined ? <InheritedBadge /> : null}
      </dd>
    </dl>
  );
}
