import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ApiProvider } from '../app/ApiProvider';
import { routes } from '../app/router';
import { AuthProvider } from '../features/auth/AuthProvider';
import type { Session } from '../features/auth/session';
import { createInMemoryAdminApi } from '../mocks/inMemoryAdminApi';
import type { AdminApi } from '../shared/api/contract';

export const editorSession: Session = { username: 'admin', role: 'editor', accessToken: null, expiresAt: Date.now() + 3_600_000 };
export const viewerSession: Session = { ...editorSession, username: 'viewer', role: 'viewer' };

export function createTestApi(session: Session = editorSession): AdminApi {
  return createInMemoryAdminApi({
    latencyMs: 0,
    getActor: () => ({ username: session.username, canEdit: session.role === 'editor' }),
  });
}

interface Options {
  session?: Session;
  api?: AdminApi;
}

export function renderApp(path: string, { session = editorSession, api = createTestApi(session) }: Options = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const utils = render(
    <AuthProvider initialSession={session}>
      <ApiProvider api={api}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApiProvider>
    </AuthProvider>,
  );
  return { ...utils, router, api };
}
