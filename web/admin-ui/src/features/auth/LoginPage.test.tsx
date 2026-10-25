import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ApiProvider } from '../../app/ApiProvider';
import { routes } from '../../app/router';
import { createTestApi } from '../../test/renderApp';
import { AuthProvider } from './AuthProvider';

function renderLoggedOut(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <ApiProvider api={createTestApi()}>
        <QueryClientProvider client={new QueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApiProvider>
    </AuthProvider>,
  );
  return router;
}

it('redirige a login, inicia sesión, vuelve a la página pedida y cierra sesión', async () => {
  const user = userEvent.setup();
  const router = renderLoggedOut('/versions');
  expect(await screen.findByRole('heading', { name: 'Administración de reglas' })).toBeInTheDocument();

  await user.type(screen.getByLabelText(/Usuario/), 'admin');
  await user.type(screen.getByLabelText(/Contraseña/), 'x');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Versiones' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/versions');

  await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Administración de reglas' })).toBeInTheDocument();
});

it('muestra error con credenciales incorrectas', async () => {
  const user = userEvent.setup();
  renderLoggedOut('/login');
  await user.type(await screen.findByLabelText(/Usuario/), 'otro');
  await user.type(screen.getByLabelText(/Contraseña/), 'x');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.');
});
