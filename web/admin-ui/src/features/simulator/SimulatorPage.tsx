import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAdminApi } from '../../app/ApiProvider';
import type { Decision, SimulationRequest, SimulationResult } from '../../shared/api/contract';
import { toUserMessage } from '../../shared/api/errors';
import { Alert } from '../../shared/components/Alert';
import { Badge, type BadgeTone } from '../../shared/components/Badge';
import { Button } from '../../shared/components/Button';
import { Field } from '../../shared/components/Field';
import { PageHeader } from '../../shared/components/PageHeader';
import type { FieldErrors } from '../rules/model/form';
import { HTTP_METHODS, type HttpMethod } from '../rules/model/types';
import { EXAMPLES, parseSimulatorForm, type SimulatorValues } from './simulatorForm';

const DECISION: Record<Decision, { label: string; tone: BadgeTone }> = {
  allowed: { label: 'Permitida', tone: 'success' },
  blocked_ip: { label: 'Bloqueada por IP', tone: 'danger' },
  rate_limited: { label: 'Limitada por rate limit', tone: 'warning' },
};

export function SimulatorPage() {
  const api = useAdminApi();
  const [values, setValues] = useState<SimulatorValues>({ ip: '', method: 'GET', path: '/', headersText: '', target: 'active' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const simulation = useMutation({ mutationFn: (request: SimulationRequest) => api.simulate(request) });

  const set = <K extends keyof SimulatorValues>(key: K, value: SimulatorValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseSimulatorForm(values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    simulation.mutate(parsed.request);
  }

  return (
    <>
      <PageHeader
        title="Simulador"
        description="Prueba una petición sin enviar tráfico real: muestra qué regla se aplica, la decisión y por qué. El dry-run no consume contadores de rate limit."
      />
      <div className="grid-2">
        <form className="card stack" onSubmit={onSubmit} noValidate aria-labelledby="sim-form-title">
          <h2 id="sim-form-title">Petición</h2>
          <div className="row" role="group" aria-label="Ejemplos">
            {EXAMPLES.map((ex) => (
              <Button key={ex.label} size="small" variant="ghost" onClick={() => { setErrors({}); setValues((v) => ({ ...v, ...ex.values })); }}>
                {ex.label}
              </Button>
            ))}
          </div>
          <Field label="IP de cliente" required error={errors.ip} hint="La IP real que vería el proxy (no la de X-Forwarded-For enviada por el cliente).">
            {(control) => <input {...control} className="input mono" value={values.ip} spellCheck={false} placeholder="192.0.2.10" onChange={(e) => set('ip', e.target.value)} />}
          </Field>
          <div className="form-grid">
            <Field label="Método" required>
              {(control) => (
                <select {...control} className="select" value={values.method} onChange={(e) => set('method', e.target.value as HttpMethod)}>
                  {HTTP_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              )}
            </Field>
            <Field label="Path" required error={errors.path}>
              {(control) => <input {...control} className="input mono" value={values.path} spellCheck={false} autoCapitalize="off" onChange={(e) => set('path', e.target.value)} />}
            </Field>
          </div>
          <Field label="Cabeceras" error={errors.headers} hint='Una por línea con formato "Nombre: valor", p. ej. X-Api-Key: A'>
            {(control) => <textarea {...control} className="textarea" value={values.headersText} spellCheck={false} onChange={(e) => set('headersText', e.target.value)} />}
          </Field>
          <fieldset>
            <legend>Evaluar contra</legend>
            <div className="checkbox-group">
              <label className="checkbox">
                <input type="radio" name="target" checked={values.target === 'active'} onChange={() => set('target', 'active')} />
                Versión activa
              </label>
              <label className="checkbox">
                <input type="radio" name="target" checked={values.target === 'draft'} onChange={() => set('target', 'draft')} />
                Borrador sin publicar
              </label>
            </div>
          </fieldset>
          <div className="form-actions">
            <Button type="submit" variant="primary" loading={simulation.isPending}>Simular</Button>
          </div>
        </form>

        <section className="card" aria-labelledby="sim-result-title" aria-live="polite" aria-busy={simulation.isPending}>
          <h2 id="sim-result-title">Resultado</h2>
          {simulation.isError ? <Alert tone="danger">{toUserMessage(simulation.error)}</Alert> : null}
          {simulation.isPending ? <p>Evaluando…</p> : null}
          {simulation.isIdle ? <p className="field__hint">Completa la petición y pulsa «Simular», o elige un ejemplo.</p> : null}
          {simulation.isSuccess ? <SimulationResultView result={simulation.data} /> : null}
        </section>
      </div>
    </>
  );
}

function SimulationResultView({ result }: { result: SimulationResult }) {
  const decision = DECISION[result.decision];
  return (
    <div className="stack">
      <div className="row">
        <Badge tone={decision.tone}>{decision.label}</Badge>
        <strong>HTTP {result.status_code}</strong>
        <span className="field__hint">
          Evaluado contra {result.evaluated_version === 'draft' ? 'el borrador' : `la versión ${result.evaluated_version}`}
        </span>
      </div>
      <dl className="kv">
        <dt>Regla aplicada</dt>
        <dd>{result.matched_rule_id ? <code>{result.matched_rule_id}</code> : 'Global (ninguna regla de path coincide)'}</dd>
        {result.shadowed_rule_ids.length > 0 ? (
          <>
            <dt>Coincidían pero perdieron</dt>
            <dd>{result.shadowed_rule_ids.join(', ')}</dd>
          </>
        ) : null}
        <dt>IP</dt>
        <dd>
          {result.ip.mode} · origen {result.ip.source === 'global' ? 'global' : 'regla de path'}
          {result.ip.matched_entry ? <> · coincide con <code>{result.ip.matched_entry}</code></> : null}
        </dd>
        <dt>Rate limit</dt>
        <dd>
          {result.rate_limit.limit} / {result.rate_limit.window_seconds} s (burst {result.rate_limit.burst}) · {result.rate_limit.algorithm} ·{' '}
          {result.rate_limit.on_store_failure} · origen {result.rate_limit.source === 'global' ? 'global' : 'regla de path'}
        </dd>
        <dt>Contador</dt>
        <dd><code>{result.rate_limit.counter_key}</code></dd>
      </dl>
      <div>
        <h3>Explicación</h3>
        <ol className="explanation">
          {result.explanation.map((line, i) => <li key={i}>{line}</li>)}
        </ol>
      </div>
    </div>
  );
}
