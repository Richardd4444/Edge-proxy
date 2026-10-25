import { useState } from 'react';
import { formatDateTime } from '../../shared/lib/format';
import { Link } from 'react-router-dom';
import type { VersionSummary } from '../../shared/api/contract';
import { toUserMessage } from '../../shared/api/errors';
import { Alert } from '../../shared/components/Alert';
import { Badge } from '../../shared/components/Badge';
import { Button } from '../../shared/components/Button';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { Field } from '../../shared/components/Field';
import { PageHeader } from '../../shared/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../../shared/components/States';
import { useAuth } from '../auth/AuthProvider';
import { canEdit } from '../auth/session';
import { useDraft } from '../rules/api/queries';
import { DiffView } from './DiffView';
import { useRelease, useVersion, useVersions } from './queries';


type Pending = { kind: 'publish' } | { kind: 'rollback'; target: VersionSummary } | null;

export function VersionsPage() {
  const { session } = useAuth();
  const editable = canEdit(session);
  const versionsQuery = useVersions();
  const draftQuery = useDraft();
  const release = useRelease();
  const [pending, setPending] = useState<Pending>(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);

  const header = <PageHeader title="Versiones" description="Historial auditado de configuraciones publicadas. Publicar o restaurar crea una versión nueva; la propagación a todas las instancias tarda hasta 60 s." />;

  if (versionsQuery.isPending || draftQuery.isPending) return <>{header}<LoadingState label="Cargando versiones…" /></>;
  if (versionsQuery.isError) return <>{header}<ErrorState error={versionsQuery.error} onRetry={() => void versionsQuery.refetch()} /></>;
  if (draftQuery.isError) return <>{header}<ErrorState error={draftQuery.error} onRetry={() => void draftQuery.refetch()} /></>;

  const versions = versionsQuery.data;
  const draft = draftQuery.data;
  const active = versions.find((v) => v.active);

  function open(next: Exclude<Pending, null>) {
    release.reset();
    setComment(next.kind === 'rollback' ? `Rollback a la versión ${next.target.version}` : '');
    setCommentError(undefined);
    setPending(next);
  }

  function confirm() {
    if (!pending) return;
    if (comment.trim().length < 5) {
      setCommentError('Describe el motivo del cambio (mínimo 5 caracteres); queda en la auditoría.');
      return;
    }
    const input =
      pending.kind === 'publish'
        ? ({ kind: 'publish', comment: comment.trim(), revision: draft.revision } as const)
        : ({ kind: 'rollback', version: pending.target.version, comment: comment.trim() } as const);
    release.mutate(input, {
      onSuccess: (created) => {
        setPending(null);
        setMessage(
          `Versión ${created.version} publicada${created.rollback_of ? ` (rollback a la versión ${created.rollback_of})` : ''}. Las instancias la aplicarán en un máximo de 60 s.`,
        );
      },
    });
  }

  return (
    <>
      {header}
      <div className="stack">
        {message ? (
          <Alert tone="success">
            <p>{message}</p>
            <Link to="/status">Ver propagación en Estado</Link>
          </Alert>
        ) : null}

        <section className="card" aria-labelledby="draft-title">
          <div className="card__header">
            <h2 id="draft-title">Cambios pendientes</h2>
            {editable && draft.has_unpublished_changes ? (
              <Button variant="primary" onClick={() => open({ kind: 'publish' })}>Publicar versión</Button>
            ) : null}
          </div>
          {draft.has_unpublished_changes && active ? (
            <DraftDiff activeVersion={active.version} draftConfig={draft.config} />
          ) : (
            <p>No hay cambios sin publicar. <Link to="/rules">Editar reglas</Link></p>
          )}
        </section>

        <section className="card" aria-labelledby="history-title">
          <h2 id="history-title">Historial</h2>
          {versions.length === 0 ? (
            <EmptyState title="Aún no hay versiones publicadas" />
          ) : (
            <table className="table table--responsive">
              <caption className="visually-hidden">Versiones publicadas, de la más reciente a la más antigua</caption>
              <thead>
                <tr>
                  <th scope="col" className="num">Versión</th>
                  <th scope="col">Publicada</th>
                  <th scope="col">Autor</th>
                  <th scope="col">Comentario</th>
                  <th scope="col">Estado</th>
                  {editable ? <th scope="col"><span className="visually-hidden">Acciones</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.version}>
                    <td data-label="Versión" className="num">v{v.version}</td>
                    <td data-label="Publicada">{formatDateTime(v.published_at)}</td>
                    <td data-label="Autor">{v.published_by}</td>
                    <td data-label="Comentario">
                      {v.comment}
                      {v.kind === 'rollback' && v.rollback_of !== null ? <> <Badge tone="warning">Rollback a v{v.rollback_of}</Badge></> : null}
                    </td>
                    <td data-label="Estado">{v.active ? <Badge tone="success">Activa</Badge> : <Badge>Anterior</Badge>}</td>
                    {editable ? (
                      <td data-label="Acciones">
                        {v.active ? null : (
                          <Button size="small" onClick={() => open({ kind: 'rollback', target: v })} aria-label={`Restaurar versión ${v.version}`}>
                            Restaurar
                          </Button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {versions.length >= 2 ? <CompareVersions versions={versions} /> : null}
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'rollback' ? `¿Restaurar la versión ${pending.target.version}?` : '¿Publicar el borrador?'}
        confirmLabel={pending?.kind === 'rollback' ? 'Restaurar versión' : 'Publicar'}
        tone={pending?.kind === 'rollback' ? 'danger' : 'primary'}
        busy={release.isPending}
        onCancel={() => setPending(null)}
        onConfirm={confirm}
      >
        {pending?.kind === 'rollback' ? (
          <>
            <p>
              Se creará la versión {(active?.version ?? 0) + 1} con el contenido de la versión {pending.target.version} y se aplicará a todas las
              instancias del proxy en un máximo de 60 s.
            </p>
            {draft.has_unpublished_changes ? (
              <Alert tone="warning">El borrador tiene cambios sin publicar que se reemplazarán por el contenido restaurado.</Alert>
            ) : null}
          </>
        ) : (
          <p>
            Se creará la versión {(active?.version ?? 0) + 1} y se aplicará a todas las instancias del proxy en un máximo de 60 s. Si la configuración no es
            válida, el Admin API la rechaza y la versión activa se mantiene.
          </p>
        )}
        <Field label="Comentario para la auditoría" required error={commentError}>
          {(control) => <input {...control} className="input" value={comment} maxLength={200} onChange={(e) => setComment(e.target.value)} />}
        </Field>
        {release.isError ? <Alert tone="danger">{toUserMessage(release.error)}</Alert> : null}
      </ConfirmDialog>
    </>
  );
}

function DraftDiff({ activeVersion, draftConfig }: { activeVersion: number; draftConfig: unknown }) {
  const activeQuery = useVersion(activeVersion);
  if (activeQuery.isPending) return <LoadingState label="Calculando diferencias…" />;
  if (activeQuery.isError) return <ErrorState error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />;
  return (
    <>
      <p>Diferencias entre la versión activa (v{activeVersion}) y el borrador:</p>
      <DiffView before={activeQuery.data.config} after={draftConfig} label={`Diferencias entre v${activeVersion} y el borrador`} />
    </>
  );
}

function CompareVersions({ versions }: { versions: VersionSummary[] }) {
  const [from, setFrom] = useState(versions[1]?.version ?? 0);
  const [to, setTo] = useState(versions[0]?.version ?? 0);
  const fromQuery = useVersion(from);
  const toQuery = useVersion(to);

  const selector = (label: string, value: number, onChange: (v: number) => void) => (
    <Field label={label} required>
      {(control) => (
        <select {...control} className="select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {versions.map((v) => <option key={v.version} value={v.version}>v{v.version} · {v.comment}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <section className="card stack" aria-labelledby="compare-title">
      <h2 id="compare-title">Comparar versiones</h2>
      <div className="form-grid">
        {selector('Desde', from, setFrom)}
        {selector('Hasta', to, setTo)}
      </div>
      {fromQuery.isError || toQuery.isError ? (
        <ErrorState error={fromQuery.error ?? toQuery.error} onRetry={() => { void fromQuery.refetch(); void toQuery.refetch(); }} />
      ) : fromQuery.isPending || toQuery.isPending ? (
        <LoadingState label="Cargando versiones…" />
      ) : (
        <DiffView before={fromQuery.data.config} after={toQuery.data.config} label={`Diferencias entre v${from} y v${to}`} />
      )}
    </section>
  );
}
