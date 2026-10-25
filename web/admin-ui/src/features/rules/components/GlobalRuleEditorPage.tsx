import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../../shared/components/Button';
import { PageHeader } from '../../../shared/components/PageHeader';
import { ErrorState, LoadingState } from '../../../shared/components/States';
import type { Draft } from '../../../shared/api/contract';
import { useDraft, useDraftMutation } from '../api/queries';
import { globalToForm, parseGlobalForm, type FieldErrors, type GlobalFormValues } from '../model/form';
import { FormFeedback } from './FormFeedback';
import { IpFields } from './IpFields';
import { RateLimitFields } from './RateLimitFields';

const TITLE = 'Editar regla global';

export function GlobalRuleEditorPage() {
  const draftQuery = useDraft();
  if (draftQuery.isPending) return <><PageHeader title={TITLE} /><LoadingState /></>;
  if (draftQuery.isError) return <><PageHeader title={TITLE} /><ErrorState error={draftQuery.error} onRetry={() => void draftQuery.refetch()} /></>;
  return <GlobalRuleForm draft={draftQuery.data} />;
}

function GlobalRuleForm({ draft }: { draft: Draft }) {
  const navigate = useNavigate();
  const mutation = useDraftMutation();
  const [values, setValues] = useState<GlobalFormValues>(() => globalToForm(draft.config.global));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempt, setAttempt] = useState(0);
  const warnings = parseGlobalForm(values).warnings;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAttempt((n) => n + 1);
    const result = parseGlobalForm(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    mutation.mutate(
      { kind: 'updateGlobal', global: result.value, revision: draft.revision },
      { onSuccess: () => navigate('/rules', { state: { flash: 'Regla global guardada en el borrador. Publica para aplicarla.' } }) },
    );
  }

  return (
    <>
      <PageHeader title={TITLE} description="Se aplica a toda petición que no coincida con una regla de path, y es la base de la que heredan las reglas de path." />
      <form className="stack" onSubmit={onSubmit} noValidate>
        <FormFeedback errors={errors} warnings={warnings} submitError={mutation.error} attempt={attempt} />
        <fieldset>
          <legend>Reglas de IP</legend>
          <IpFields values={values.ip} errors={errors} onChange={(ip) => setValues({ ...values, ip })} />
        </fieldset>
        <fieldset>
          <legend>Rate limit</legend>
          <RateLimitFields values={values.rateLimit} errors={errors} onChange={(rateLimit) => setValues({ ...values, rateLimit })} />
        </fieldset>
        <div className="form-actions">
          <Link className="btn btn--ghost" to="/rules">Cancelar</Link>
          <Button type="submit" variant="primary" loading={mutation.isPending}>Guardar en borrador</Button>
        </div>
      </form>
    </>
  );
}
