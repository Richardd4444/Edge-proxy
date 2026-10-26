import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../features/auth/AuthProvider';
import { canEdit, type Session } from '../features/auth/session';
import { createInMemoryAdminApi } from '../mocks/inMemoryAdminApi';
import type { AdminApi } from '../shared/api/contract';
import { createHttpAdminApi } from '../shared/api/httpAdminApi';
import { env } from '../shared/config/env';

const ApiContext = createContext<AdminApi | null>(null);

/** Puente entre React y el cliente: el cliente se crea una vez y consulta la sesión vigente al hacer cada petición. */
class SessionSource {
  session: Session | null = null;
  onUnauthorized: () => void = () => undefined;

  update(session: Session | null, onUnauthorized: () => void) {
    this.session = session;
    this.onUnauthorized = onUnauthorized;
  }
}

function createClient(source: SessionSource): AdminApi {
  if (env.apiMode === 'http') {
    return createHttpAdminApi({
      baseUrl: env.apiBaseUrl,
      getAccessToken: () => source.session?.accessToken ?? null,
      onUnauthorized: () => source.onUnauthorized(),
    });
  }
  return createInMemoryAdminApi({
    getActor: () => (source.session ? { username: source.session.username, canEdit: canEdit(source.session) } : null),
  });
}

export function ApiProvider({ children, api }: { children: ReactNode; api?: AdminApi }) {
  const { session, logout } = useAuth();
  const [source] = useState(() => new SessionSource());
  const [client] = useState(() => api ?? createClient(source));

  useLayoutEffect(() => {
    source.update(session, () => logout('Tu sesión expiró. Inicia sesión de nuevo.'));
  }, [source, session, logout]);

  return <ApiContext.Provider value={client}>{children}</ApiContext.Provider>;
}

export function useAdminApi(): AdminApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useAdminApi debe usarse dentro de ApiProvider');
  return api;
}
