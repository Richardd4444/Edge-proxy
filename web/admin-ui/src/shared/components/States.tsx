import type { ReactNode } from 'react';
import { toUserMessage } from '../api/errors';
import { Alert } from './Alert';
import { Button } from './Button';

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Alert tone="danger" title="No se pudo cargar la información">
      <p>{toUserMessage(error)}</p>
      {onRetry ? <Button onClick={onRetry}>Reintentar</Button> : null}
    </Alert>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <p><strong>{title}</strong></p>
      {children}
    </div>
  );
}
