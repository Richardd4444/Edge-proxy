import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toUserMessage } from '../../../shared/api/errors';
import { Alert } from '../../../shared/components/Alert';
import { Badge } from '../../../shared/components/Badge';
import { Button } from '../../../shared/components/Button';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { PageHeader } from '../../../shared/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../../../shared/components/States';
import { useAuth } from '../../auth/AuthProvider';
import { canEdit } from '../../auth/session';
import { useDraft, useDraftMutation } from '../api/queries';
import { sortByPrecedence } from '../model/precedence';
import type { PathRule } from '../model/types';
import { InheritedBadge, IpSummary, RateLimitSummary } from './RuleSummary';

type PendingAction = { kind: 'delete'; rule: PathRule } | { kind: 'discard' } | null;

function readFlash(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const { flash } = state as Record<string, unknown>;
  return typeof flash === 'string' ? flash : null;
}

export function RulesPage() {
  const { session } = useAuth();
  const editable = canEdit(session);
  const location = useLocation();
  const navigate = useNavigate();
  const draftQuery = useDraft();
  const mutation = useDraftMutation();
  const [pending, setPending] = useState<PendingAction>(null);
  const [message, setMessage] = useState<string | null>(() => readFlash(location.state));

  const header = (
    <PageHeader
      title="Reglas"
      description="La regla global aplica por defecto. Las reglas por path se muestran en orden de precedencia: exact > prefix más largo > glob; ante empate gana la mayor prioridad."
      actions={
        editable ? (
          <Button variant="primary" onClick={() => navigate('/rules/paths/new')}>
            Nueva regla de path
          </Button>
        ) : null
      }
    />
  );

  if (draftQuery.isPending) return <>{header}<LoadingState label="Cargando reglas…" /></>;
  if (draftQuery.isError) return <>{header}<ErrorState error={draftQuery.error} onRetry={() => void draftQuery.refetch()} /></>;

  const draft = draftQuery.data;
  const { global, paths } = draft.config;
  const ordered = sortByPrecedence(paths);

  function confirmPending() {
    if (!pending) return;
    const input =
      pending.kind === 'delete'
        ? ({ kind: 'delete', id: pending.rule.id, revision: draft.revision } as const)
        : ({ kind: 'discard', revision: draft.revision } as const);
    mutation.mutate(input, {
      onSuccess: () => {
        setMessage(
          pending.kind === 'delete'
            ? `Regla "${pending.rule.id}" eliminada del borrador. Publica para aplicar el cambio.`
            : 'Cambios descartados. El borrador coincide con la versión activa.',
        );
        setPending(null);
      },
    });
  }

  return (
    <>
      {header}
      <div className="stack">
        {message ? <Alert tone="success">{message}</Alert> : null}

        {draft.has_unpublished_changes ? (
          <Alert tone="warning" title="Hay cambios sin publicar">
            <p>
              Estás viendo el borrador (basado en la versión {draft.based_on_version}). El proxy sigue usando la versión
              activa hasta que publiques.
            </p>
            <div className="row">
              <Link className="btn btn--primary btn--small" to="/versions">Revisar y publicar</Link>
              {editable ? (
                <Button size="small" variant="ghost" onClick={() => { mutation.reset(); setPending({ kind: 'discard' }); }}>
                  Descartar cambios
                </Button>
              ) : null}
            </div>
          </Alert>
        ) : null}

        <section className="card" aria-labelledby="global-title">
          <div className="card__header">
            <h2 id="global-title">Regla global <Badge tone="neutral">por defecto</Badge></h2>
            {editable ? <Link className="btn btn--secondary btn--small" to="/rules/global/edit">Editar regla global</Link> : null}
          </div>
          <div className="grid-2">
            <div>
              <h3>IP</h3>
              <IpSummary ip={global.ip} />
            </div>
            <div>
              <h3>Rate limit</h3>
              <RateLimitSummary rateLimit={global.rate_limit} global={global.rate_limit} />
            </div>
          </div>
        </section>

        <section aria-labelledby="paths-title">
          <h2 id="paths-title">Reglas por path ({ordered.length})</h2>
          {ordered.length === 0 ? (
            <div className="card">
              <EmptyState title="No hay reglas por path">
                <p>Todo el tráfico usa la regla global.</p>
              </EmptyState>
            </div>
          ) : (
            <ol className="rule-list" aria-label="Reglas por path en orden de precedencia">
              {ordered.map((rule, index) => (
                <li key={rule.id} className="card">
                  <div className="card__header">
                    <h3>
                      <span className="rank">#{index + 1} </span>
                      {rule.id}
                    </h3>
                    {editable ? (
                      <div className="row">
                        <Link className="btn btn--secondary btn--small" to={`/rules/paths/${encodeURIComponent(rule.id)}/edit`} aria-label={`Editar regla ${rule.id}`}>
                          Editar
                        </Link>
                        <Button size="small" variant="ghost" aria-label={`Eliminar regla ${rule.id}`} onClick={() => { mutation.reset(); setPending({ kind: 'delete', rule }); }}>
                          Eliminar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="rule-item__meta">
                    <Badge tone="info">{rule.match.type}</Badge>
                    <code>{rule.match.pattern}</code>
                    <Badge tone="neutral">{rule.match.methods?.length ? rule.match.methods.join(', ') : 'Todos los métodos'}</Badge>
                    <Badge tone="neutral">Prioridad {rule.priority ?? 0}</Badge>
                  </div>
                  <div className="grid-2">
                    <div>
                      <h4>IP {rule.ip ? null : <InheritedBadge />}</h4>
                      <IpSummary ip={rule.ip ?? global.ip} />
                    </div>
                    <div>
                      <h4>Rate limit {rule.rate_limit ? null : <InheritedBadge />}</h4>
                      <RateLimitSummary rateLimit={rule.rate_limit ?? global.rate_limit} global={global.rate_limit} />
                      {rule.rate_limit ? null : <p className="field__hint">Mismos valores que la global, con contador propio de esta regla.</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'delete' ? `¿Eliminar la regla "${pending.rule.id}"?` : '¿Descartar los cambios sin publicar?'}
        confirmLabel={pending?.kind === 'delete' ? 'Eliminar regla' : 'Descartar cambios'}
        tone="danger"
        busy={mutation.isPending}
        onCancel={() => setPending(null)}
        onConfirm={confirmPending}
      >
        <p>
          {pending?.kind === 'delete'
            ? 'Las peticiones que coincidían con esta regla pasarán a evaluarse con la siguiente regla en precedencia o con la global. El cambio queda en el borrador hasta que publiques.'
            : 'Se perderán todas las modificaciones del borrador y volverá a ser igual a la versión activa.'}
        </p>
        {mutation.isError ? <Alert tone="danger">{toUserMessage(mutation.error)}</Alert> : null}
      </ConfirmDialog>
    </>
  );
}
