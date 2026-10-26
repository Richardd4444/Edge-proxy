import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/renderApp';

it('simula una petición y explica la regla aplicada', async () => {
  const user = userEvent.setup();
  renderApp('/simulator');
  await user.type(await screen.findByLabelText(/IP de cliente/), '192.0.2.10');
  await user.selectOptions(screen.getByLabelText(/Método/), 'POST');
  await user.clear(screen.getByLabelText(/^Path/));
  await user.type(screen.getByLabelText(/^Path/), '/auth/login');
  await user.click(screen.getByRole('button', { name: 'Simular' }));

  expect(await screen.findByText('Bloqueada por IP')).toBeInTheDocument();
  expect(screen.getByText('HTTP 403')).toBeInTheDocument();
  expect(screen.getByText(/Coincide la regla de path "login"/)).toBeInTheDocument();
  expect(screen.getByText('Modo allowlist: la IP no está en la lista allow.')).toBeInTheDocument();
});

it('valida la IP antes de simular', async () => {
  const user = userEvent.setup();
  renderApp('/simulator');
  await user.type(await screen.findByLabelText(/IP de cliente/), 'no-es-ip');
  await user.click(screen.getByRole('button', { name: 'Simular' }));
  expect(screen.getByLabelText(/IP de cliente/)).toHaveAccessibleDescription(/IP individual IPv4 o IPv6/);
});
