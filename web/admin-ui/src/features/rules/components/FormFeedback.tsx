import { useEffect, useRef } from 'react';
import { toUserMessage } from '../../../shared/api/errors';
import { Alert } from '../../../shared/components/Alert';
import type { FieldErrors } from '../model/form';

interface FormFeedbackProps {
  errors: FieldErrors;
  warnings: string[];
  submitError: unknown;
  /** Cambia en cada intento de envío para volver a enfocar el resumen. */
  attempt: number;
}

/** Resumen de errores (recibe el foco tras un envío fallido), avisos no bloqueantes y errores del servidor. */
export function FormFeedback({ errors, warnings, submitError, attempt }: FormFeedbackProps) {
  const summaryRef = useRef<HTMLDivElement>(null);
  const errorCount = Object.keys(errors).length;

  useEffect(() => {
    if (attempt > 0 && (errorCount > 0 || submitError)) summaryRef.current?.focus();
  }, [attempt, errorCount, submitError]);

  return (
    <>
      <div ref={summaryRef} tabIndex={-1}>
        {errorCount > 0 ? (
          <Alert tone="danger" title={`Corrige ${errorCount === 1 ? 'el campo marcado' : `los ${errorCount} campos marcados`} antes de guardar`}>
            <ul>
              {Object.entries(errors).map(([key, message]) => (
                <li key={key}>{message}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {submitError ? <Alert tone="danger" title="No se guardaron los cambios">{toUserMessage(submitError)}</Alert> : null}
      </div>
      {warnings.length > 0 ? (
        <Alert tone="warning" title="Revisa antes de guardar">
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
    </>
  );
}
