import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Draft } from '../../../shared/api/contract';
import { Alert } from '../../../shared/components/Alert';
import { Button } from '../../../shared/components/Button';
import { Field } from '../../../shared/components/Field';
import { PageHeader } from '../../../shared/components/PageHeader';
import { ErrorState, LoadingState } from '../../../shared/components/States';
import { useDraft, useDraftMutation } from '../api/queries';
import { parsePathForm, pathToForm, type FieldErrors, type PathFormValues } from '../model/form';
import { HTTP_METHODS, MATCH_TYPES, type HttpMethod, type MatchType } from '../model/types';
import { FormFeedback } from './FormFeedback';
import { InheritToggle } from './InheritToggle';
import { IpFields } from './IpFields';
import { RateLimitFields } from './RateLimitFields';
import { InheritedBadge, IpSummary, RateLimitSummary } from './RuleSummary';

const MATCH_HINT: Record<MatchType, string> = {
  exact: 'Coincide solo con el path idéntico, p. ej. /auth/login. Máxima precedencia.',
  prefix: 'Coincide con todo path que empiece igual, p. ej. /reports/. Gana el prefijo más largo.',
  glob: '* = un segmento, ** = cualquier cantidad de segmentos, ? = un carácter. Menor precedencia.',
};

export function PathRuleEditorPage() {
  const { ruleId } = useParams();
  const draftQuery = useDraft();
  const title = ruleId ? `Editar regla "${ruleId}"` : 'Nueva regla de path';

  if (draftQuery.isPending) return <><PageHeader title={title} /><LoadingState /></>;
  if (draftQuery.isError) return <><PageHeader title={title} /><ErrorState error={draftQuery.error} onRetry={() => void draftQuery.refetch()} /></>;

  const existing = ruleId ? draftQuery.data.config.paths.find((r) => r.id === ruleId) : undefined;
  if (ruleId && !existing) {
    return (
      <>
        <PageHeader title={title} />
        <Alert tone="warning" title="La regla no existe">
          <p>Es posible que otra persona la haya eliminado.</p>
          <Link to="/rules">Volver a reglas</Link>
        </Alert>
      </>
    );
  }
  return <PathRuleForm key={ruleId ?? 'new'} title={title} draft={draftQuery.data} editingId={ruleId ?? null} />;
}

function PathRuleForm({ title, draft, editingId }: { title: string; draft: Draft; editingId: string | null }) {
  const navigate = useNavigate();
  const mutation = useDraftMutation();
  const { global } = draft.config;
  const others = draft.config.paths.filter((r) => r.id !== editingId);
  const [values, setValues] = useState<PathFormValues>(() =>
    pathToForm(draft.config.paths.find((r) => r.id === editingId) ?? null, global),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempt, setAttempt] = useState(0);
  const warnings = parsePathForm(values, others).warnings;

  const set = <K extends keyof PathFormValues>(key: K, value: PathFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  function toggleMethod(method: HttpMethod, checked: boolean) {
    set('methods', checked ? HTTP_METHODS.filter((m) => m === method || values.methods.includes(m)) : values.methods.filter((m) => m !== method));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAttempt((n) => n + 1);
    const result = parsePathForm(values, others);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const input = editingId
      ? ({ kind: 'update', id: editingId, rule: result.value, revision: draft.revision } as const)
      : ({ kind: 'create', rule: result.value, revision: draft.revision } as const);
    mutation.mutate(input, {
      onSuccess: () =>
        navigate('/rules', { state: { flash: `Regla "${result.value.id}" guardada en el borrador. Publica para aplicarla.` } }),
    });
  }

  return (
    <>
      <PageHeader
        title={title}
        description="Cuando coincide, la regla de path tiene precedencia sobre la global. Solo reemplaza lo que define: lo que se deja en «Heredar» se toma de la regla global."
      />
      <form className="stack" onSubmit={onSubmit} noValidate>
        <FormFeedback errors={errors} warnings={warnings} submitError={mutation.error} attempt={attempt} />

        <fieldset>
          <legend>Coincidencia</legend>
          <div className="stack">
            <div className="form-grid">
              <Field label="Identificador" required error={errors.id} hint={editingId ? 'El identificador no se puede cambiar.' : 'Minúsculas, números, - o _. p. ej. login'}>
                {(control) => (
                  <input {...control} className="input" value={values.id} disabled={editingId !== null} spellCheck={false} autoCapitalize="off" onChange={(e) => set('id', e.target.value)} />
                )}
              </Field>
              <Field label="Prioridad" error={errors.priority} hint="Desempata reglas del mismo tipo y longitud. Mayor gana. Por defecto 0.">
                {(control) => (
                  <input {...control} className="input" inputMode="numeric" value={values.priority} onChange={(e) => set('priority', e.target.value)} />
                )}
              </Field>
              <Field label="Tipo" required hint={MATCH_HINT[values.matchType]}>
                {(control) => (
                  <select {...control} className="select" value={values.matchType} onChange={(e) => set('matchType', e.target.value as MatchType)}>
                    {MATCH_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Patrón" required error={errors.pattern} hint="Debe empezar por /.">
                {(control) => (
                  <input {...control} className="input mono" value={values.pattern} spellCheck={false} autoCapitalize="off" placeholder="/reports/" onChange={(e) => set('pattern', e.target.value)} />
                )}
              </Field>
            </div>
            <fieldset>
              <legend>Métodos HTTP</legend>
              <p className="field__hint">Si no marcas ninguno, la regla aplica a todos los métodos. Con métodos marcados, el resto de métodos usa la regla global u otra regla.</p>
              <div className="checkbox-group">
                {HTTP_METHODS.map((m) => (
                  <label key={m} className="checkbox">
                    <input type="checkbox" checked={values.methods.includes(m)} onChange={(e) => toggleMethod(m, e.target.checked)} />
                    {m}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </fieldset>

        <fieldset>
          <legend>Reglas de IP</legend>
          <div className="stack">
            <InheritToggle dimension="reglas de IP" inherit={values.inheritIp} onChange={(v) => set('inheritIp', v)} />
            {values.inheritIp ? (
              <div className="inherit-box">
                <h4>Valores actuales de la global <InheritedBadge /></h4>
                <IpSummary ip={global.ip} />
              </div>
            ) : (
              <IpFields values={values.ip} errors={errors} onChange={(ip) => set('ip', ip)} />
            )}
          </div>
        </fieldset>

        <fieldset>
          <legend>Rate limit</legend>
          <div className="stack">
            <InheritToggle dimension="rate limit" inherit={values.inheritRateLimit} onChange={(v) => set('inheritRateLimit', v)} />
            {values.inheritRateLimit ? (
              <div className="inherit-box">
                <h4>Valores actuales de la global <InheritedBadge /></h4>
                <RateLimitSummary rateLimit={global.rate_limit} global={global.rate_limit} />
                <p className="field__hint">El contador de esta regla es independiente del global.</p>
              </div>
            ) : (
              <RateLimitFields values={values.rateLimit} errors={errors} inheritFrom={global.rate_limit} onChange={(rateLimit) => set('rateLimit', rateLimit)} />
            )}
          </div>
        </fieldset>

        <div className="form-actions">
          <Link className="btn btn--ghost" to="/rules">Cancelar</Link>
          <Button type="submit" variant="primary" loading={mutation.isPending}>
            {editingId ? 'Guardar en borrador' : 'Crear en borrador'}
          </Button>
        </div>
      </form>
    </>
  );
}
