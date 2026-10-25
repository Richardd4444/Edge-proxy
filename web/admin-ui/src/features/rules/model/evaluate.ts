import type { Decision, SimulationRequest, SimulationResult } from '../../../shared/api/contract';
import { ipInCidr } from './cidr';
import { describeMatch, resolvePathRule } from './precedence';
import type { EdgeConfig, IpRule } from './types';

// Evaluación dry-run de una petición (sección 4.4). La implementación de referencia vive en el proxy;
// esta copia se usa en el adaptador mock y documenta la semántica esperada en las pruebas.

function evaluateIp(ip: IpRule, clientIp: string): { blocked: boolean; matched: string | null; reason: string } {
  if (ip.mode === 'off') return { blocked: false, matched: null, reason: 'Modo de IP "off": no se filtra por IP.' };

  const denied = ip.deny.find((entry) => ipInCidr(clientIp, entry));
  if (denied) return { blocked: true, matched: denied, reason: `La IP está en la lista deny (${denied}); deny siempre gana.` };

  if (ip.mode === 'denylist') return { blocked: false, matched: null, reason: 'Modo denylist: la IP no está en la lista deny.' };

  const allowed = ip.allow.find((entry) => ipInCidr(clientIp, entry));
  return allowed
    ? { blocked: false, matched: allowed, reason: `Modo allowlist: la IP está permitida por ${allowed}.` }
    : { blocked: true, matched: null, reason: 'Modo allowlist: la IP no está en la lista allow.' };
}

export function evaluateRequest(
  config: EdgeConfig,
  request: Omit<SimulationRequest, 'target'>,
  evaluatedVersion: number | 'draft',
): SimulationResult {
  const explanation: string[] = [];
  const { rule, shadowed } = resolvePathRule(config, request.path, request.method);

  if (rule) {
    explanation.push(`Coincide la regla de path "${rule.id}" (${describeMatch(rule)}).`);
    if (shadowed.length > 0) {
      explanation.push(`También coincidían ${shadowed.map((r) => `"${r.id}"`).join(', ')}, pero tienen menor precedencia.`);
    }
  } else {
    explanation.push('Ninguna regla de path coincide con el método y path: se aplica la regla global.');
  }

  const ipSource = rule?.ip ? 'path' : 'global';
  const ipRule = rule?.ip ?? config.global.ip;
  if (rule && !rule.ip) explanation.push('La regla de path no define IP: se hereda la configuración de IP global.');
  const ipResult = evaluateIp(ipRule, request.ip);
  explanation.push(ipResult.reason);

  const rlSource = rule?.rate_limit ? 'path' : 'global';
  const global = config.global.rate_limit;
  const rl = { ...global, ...rule?.rate_limit };
  if (rule && !rule.rate_limit) explanation.push('La regla de path no define rate limit: se hereda el global.');

  let keyValue: string;
  if (rl.key === 'global') keyValue = 'global';
  else if (rl.key.startsWith('header:')) {
    const headerName = rl.key.slice('header:'.length).toLowerCase();
    const found = Object.entries(request.headers).find(([k]) => k.toLowerCase() === headerName);
    keyValue = found ? `${rl.key}=${found[1]}` : `${rl.key}=(ausente)`;
  } else keyValue = 'ip';
  const counterKey = `${rlSource === 'path' && rule ? rule.id : 'global'}:${keyValue}`;

  let decision: Decision = 'allowed';
  let statusCode = 200;
  if (ipResult.blocked) {
    decision = 'blocked_ip';
    statusCode = 403;
    explanation.push('Resultado: 403 Forbidden. No se evalúa el rate limit.');
  } else {
    explanation.push(
      `Rate limit ${rl.algorithm}: ${rl.limit} peticiones / ${rl.window_seconds} s (burst ${rl.burst}), contador "${counterKey}" independiente.`,
    );
    explanation.push('Resultado: la petición se reenviaría al upstream (el dry-run no consume el contador).');
  }

  return {
    decision,
    status_code: statusCode,
    matched_rule_id: rule?.id ?? null,
    shadowed_rule_ids: shadowed.map((r) => r.id),
    evaluated_version: evaluatedVersion,
    ip: { source: ipSource, mode: ipRule.mode, matched_entry: ipResult.matched },
    rate_limit: {
      source: rlSource,
      counter_key: counterKey,
      limit: rl.limit,
      window_seconds: rl.window_seconds,
      burst: rl.burst,
      algorithm: rl.algorithm,
      on_store_failure: rl.on_store_failure,
      remaining: null,
    },
    explanation,
  };
}
