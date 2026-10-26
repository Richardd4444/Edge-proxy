import { Field } from '../../../shared/components/Field';
import { ALGORITHM_LABEL, STORE_FAILURE_LABEL } from '../model/describe';
import type { FieldErrors, Inheritable, KeyType, RateLimitFormValues } from '../model/form';
import {
  RATE_LIMIT_ALGORITHMS,
  STORE_FAILURE_POLICIES,
  type RateLimitAlgorithm,
  type RateLimitRule,
  type StoreFailurePolicy,
} from '../model/types';

interface RateLimitFieldsProps {
  values: RateLimitFormValues;
  errors: FieldErrors;
  onChange: (values: RateLimitFormValues) => void;
  /** Si se pasa, algoritmo y política pueden heredarse de la global. */
  inheritFrom?: RateLimitRule;
}

export function RateLimitFields({ values, errors, onChange, inheritFrom }: RateLimitFieldsProps) {
  const set = <K extends keyof RateLimitFormValues>(key: K, value: RateLimitFormValues[K]) => onChange({ ...values, [key]: value });

  return (
    <div className="stack">
      <div className="form-grid form-grid--3">
        <Field label="Límite (peticiones)" required error={errors['rateLimit.limit']} hint="Entero entre 1 y 1.000.000.">
          {(control) => (
            <input {...control} className="input" inputMode="numeric" value={values.limit} onChange={(e) => set('limit', e.target.value)} />
          )}
        </Field>
        <Field label="Ventana (segundos)" required error={errors['rateLimit.windowSeconds']} hint="Entre 1 y 86.400.">
          {(control) => (
            <input {...control} className="input" inputMode="numeric" value={values.windowSeconds} onChange={(e) => set('windowSeconds', e.target.value)} />
          )}
        </Field>
        <Field label="Ráfaga (burst)" required error={errors['rateLimit.burst']} hint="Peticiones extra toleradas; 0 = sin ráfaga.">
          {(control) => (
            <input {...control} className="input" inputMode="numeric" value={values.burst} onChange={(e) => set('burst', e.target.value)} />
          )}
        </Field>
      </div>

      <div className="form-grid">
        <Field label="Clave de conteo" required hint="Qué se cuenta para aplicar el límite.">
          {(control) => (
            <select {...control} className="select" value={values.keyType} onChange={(e) => set('keyType', e.target.value as KeyType)}>
              <option value="ip">Por IP de cliente</option>
              <option value="header">Por cabecera (p. ej. API key)</option>
              <option value="global">Global (un contador para todos)</option>
            </select>
          )}
        </Field>
        {values.keyType === 'header' ? (
          <Field label="Nombre de la cabecera" required error={errors['rateLimit.headerName']} hint="p. ej. X-Api-Key">
            {(control) => (
              <input {...control} className="input" value={values.headerName} spellCheck={false} autoCapitalize="off" onChange={(e) => set('headerName', e.target.value)} />
            )}
          </Field>
        ) : null}
      </div>

      <div className="form-grid">
        <Field label="Algoritmo" required error={errors['rateLimit.algorithm']}>
          {(control) => (
            <select
              {...control}
              className="select"
              value={values.algorithm}
              onChange={(e) => set('algorithm', e.target.value as Inheritable<RateLimitAlgorithm>)}
            >
              {inheritFrom ? (
                <option value="inherit">Heredar de global ({ALGORITHM_LABEL[inheritFrom.algorithm]})</option>
              ) : null}
              {RATE_LIMIT_ALGORITHMS.map((a) => (
                <option key={a} value={a}>{ALGORITHM_LABEL[a]}</option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label="Si falla el almacén de contadores"
          required
          error={errors['rateLimit.onStoreFailure']}
          hint="fail_open prioriza disponibilidad; fail_closed prioriza protección."
        >
          {(control) => (
            <select
              {...control}
              className="select"
              value={values.onStoreFailure}
              onChange={(e) => set('onStoreFailure', e.target.value as Inheritable<StoreFailurePolicy>)}
            >
              {inheritFrom ? (
                <option value="inherit">Heredar de global ({STORE_FAILURE_LABEL[inheritFrom.on_store_failure]})</option>
              ) : null}
              {STORE_FAILURE_POLICIES.map((p) => (
                <option key={p} value={p}>{STORE_FAILURE_LABEL[p]}</option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </div>
  );
}
