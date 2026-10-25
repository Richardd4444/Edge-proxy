import { screen, within } from '@testing-library/react';
import { renderApp } from '../../test/renderApp';

it('muestra versión por instancia y métricas recientes', async () => {
  renderApp('/status');
  const table = await screen.findByRole('table', { name: /Instancias del proxy/ });
  expect(within(table).getAllByRole('row')).toHaveLength(4);
  expect(within(table).getAllByText('v12')).toHaveLength(3);
  expect(screen.getByText('Peticiones / min')).toBeInTheDocument();
  expect(screen.getByText('429 rate limit / min')).toBeInTheDocument();
});
