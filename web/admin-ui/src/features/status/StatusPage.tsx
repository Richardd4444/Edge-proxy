import { useQuery } from '@tanstack/react-query';
import { useAdminApi } from '../../app/ApiProvider';
import { Alert } from '../../shared/components/Alert';
import { Badge } from '../../shared/components/Badge';
import { Button } from '../../shared/components/Button';
import { PageHeader } from '../../shared/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../../shared/components/States';
import { formatDateTime, formatInteger, formatPercent, formatTime } from '../../shared/lib/format';
import { queryKeys } from '../rules/api/queries';

const REFRESH_MS = 10_000;

export function StatusPage() {
  const api = useAdminApi();
  const statusQuery = useQuery({
    queryKey: queryKeys.status,
    queryFn: () => api.getStatus(),
    refetchInterval: REFRESH_MS,
  });

  const header = (
    <PageHeader
      title="Estado"
      description="Versión de configuración cargada por cada instancia del proxy y métricas recientes. Se actualiza cada 10 s."
      actions={<Button size="small" onClick={() => void statusQuery.refetch()} loading={statusQuery.isFetching}>Actualizar</Button>}
    />
  );

  if (statusQuery.isPending) return <>{header}<LoadingState label="Cargando estado…" /></>;
  if (statusQuery.isError && !statusQuery.data) return <>{header}<ErrorState error={statusQuery.error} onRetry={() => void statusQuery.refetch()} /></>;

  const status = statusQuery.data;
  const outdated = status.instances.filter((i) => i.config_version !== status.active_version);
  const unhealthy = status.instances.filter((i) => !i.healthy);
  // La última muestra puede ser un minuto incompleto: se usa la penúltima como "último minuto cerrado".
  const last = status.metrics.at(-2) ?? status.metrics.at(-1);

  return (
    <>
      {header}
      <div className="stack">
        {statusQuery.isError ? <Alert tone="warning">No se pudo actualizar; se muestran los últimos datos ({formatTime(status.generated_at)}).</Alert> : null}

        <section className="card" aria-labelledby="instances-title">
          <div className="card__header">
            <h2 id="instances-title">Instancias</h2>
            <span>Versión activa: <strong>v{status.active_version}</strong></span>
          </div>
          {outdated.length > 0 ? (
            <Alert tone="info">
              {outdated.length} de {status.instances.length} instancias aún no cargan la v{status.active_version}. La propagación objetivo es ≤ 60 s;
              si persiste, revisa la alarma de configuración desfasada.
            </Alert>
          ) : null}
          {unhealthy.length > 0 ? <Alert tone="danger">{unhealthy.length} instancia(s) no saludable(s).</Alert> : null}
          {status.instances.length === 0 ? (
            <EmptyState title="No hay instancias reportando">
              <p>Si el proxy debería estar en ejecución, revisa las tareas de ECS y la alarma de ausencia de datos.</p>
            </EmptyState>
          ) : (
            <table className="table table--responsive">
              <caption className="visually-hidden">Instancias del proxy y versión de configuración cargada</caption>
              <thead>
                <tr>
                  <th scope="col">Instancia</th>
                  <th scope="col">Zona</th>
                  <th scope="col">Versión cargada</th>
                  <th scope="col">Última recarga</th>
                  <th scope="col">Salud</th>
                </tr>
              </thead>
              <tbody>
                {status.instances.map((inst) => (
                  <tr key={inst.id}>
                    <td data-label="Instancia"><code>{inst.id}</code></td>
                    <td data-label="Zona">{inst.availability_zone}</td>
                    <td data-label="Versión cargada">
                      v{inst.config_version}{' '}
                      {inst.config_version === status.active_version ? <Badge tone="success">Al día</Badge> : <Badge tone="warning">Propagando</Badge>}
                    </td>
                    <td data-label="Última recarga">{formatDateTime(inst.last_reload_at)}</td>
                    <td data-label="Salud">{inst.healthy ? <Badge tone="success">Saludable</Badge> : <Badge tone="danger">No saludable</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card stack" aria-labelledby="metrics-title">
          <h2 id="metrics-title">Métricas recientes</h2>
          {!last ? (
            <EmptyState title="Sin métricas en los últimos 15 minutos">
              <p>Puede ser falta de tráfico o un problema de telemetría.</p>
            </EmptyState>
          ) : (
            <>
              <div className="metric-tiles">
                <MetricTile label="Peticiones / min" value={formatInteger(last.requests)} />
                <MetricTile label="403 IP denegada / min" value={formatInteger(last.blocked_ip)} detail={ratio(last.blocked_ip, last.requests)} />
                <MetricTile label="429 rate limit / min" value={formatInteger(last.rate_limited)} detail={ratio(last.rate_limited, last.requests)} />
              </div>
              <p className="field__hint">Último minuto completo: {formatTime(last.minute)}.</p>
              <details>
                <summary>Ver los últimos {status.metrics.length} minutos</summary>
                <table className="table">
                  <caption className="visually-hidden">Peticiones, 403 y 429 por minuto</caption>
                  <thead>
                    <tr>
                      <th scope="col">Minuto</th>
                      <th scope="col" className="num">Peticiones</th>
                      <th scope="col" className="num">403</th>
                      <th scope="col" className="num">429</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...status.metrics].reverse().map((m) => (
                      <tr key={m.minute}>
                        <td>{formatTime(m.minute)}</td>
                        <td className="num">{formatInteger(m.requests)}</td>
                        <td className="num">{formatInteger(m.blocked_ip)}</td>
                        <td className="num">{formatInteger(m.rate_limited)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function ratio(part: number, total: number): string {
  return total > 0 ? `${formatPercent(part / total)} del total` : '';
}

function MetricTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="card metric-tile">
      <div className="metric-tile__value">{value}</div>
      <div className="metric-tile__label">{label}</div>
      {detail ? <div className="field__hint">{detail}</div> : null}
    </div>
  );
}
