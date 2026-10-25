import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../shared/api/errors';
import { createTestApi, renderApp, viewerSession } from '../../../test/renderApp';

describe('RulesPage', () => {
  it('muestra carga y luego las reglas por path ordenadas por precedencia', async () => {
    renderApp('/rules');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando reglas');

    const list = await screen.findByRole('list', { name: /orden de precedencia/i });
    const titles = within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(['#1 login', '#2 reports', '#3 api-v2', '#4 auth', '#5 api']);
  });

  it('indica qué partes se heredan de la global', async () => {
    renderApp('/rules');
    const list = await screen.findByRole('list', { name: /orden de precedencia/i });
    const reports = within(list).getAllByRole('listitem').find((li) => li.textContent?.includes('reports'));
    if (!reports) throw new Error('no reports');
    expect(within(reports).getByRole('heading', { name: /^IP Heredado de global$/ })).toBeInTheDocument();
  });

  it('muestra error útil con reintento', async () => {
    const api = createTestApi();
    let calls = 0;
    const real = api.getDraft.bind(api);
    api.getDraft = () => (++calls === 1 ? Promise.reject(new ApiError(503, 'down', { requestId: 'req-1' })) : real());
    renderApp('/rules', { api });

    expect(await screen.findByRole('alert')).toHaveTextContent('no está disponible en este momento (referencia: req-1)');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('list', { name: /orden de precedencia/i })).toBeInTheDocument();
  });

  it('muestra estado vacío sin reglas de path', async () => {
    const api = createTestApi();
    const real = api.getDraft.bind(api);
    api.getDraft = async () => {
      const draft = await real();
      return { ...draft, config: { ...draft.config, paths: [] } };
    };
    renderApp('/rules', { api });
    expect(await screen.findByText('No hay reglas por path')).toBeInTheDocument();
  });

  it('pide confirmación antes de eliminar y deja el cambio pendiente de publicar', async () => {
    const user = userEvent.setup();
    renderApp('/rules');
    await user.click(await screen.findByRole('button', { name: 'Eliminar regla api' }));

    const dialog = screen.getByRole('dialog', { name: '¿Eliminar la regla "api"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar regla' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(/Regla "api" eliminada del borrador/)).toBeInTheDocument();
    expect(screen.getByText('Hay cambios sin publicar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eliminar regla api' })).not.toBeInTheDocument();
  });

  it('el diálogo se cierra con Escape y devuelve el foco', async () => {
    const user = userEvent.setup();
    renderApp('/rules');
    const trigger = await screen.findByRole('button', { name: 'Eliminar regla login' });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('un usuario de solo lectura no ve acciones de edición', async () => {
    renderApp('/rules', { session: viewerSession });
    await screen.findByRole('list', { name: /orden de precedencia/i });
    expect(screen.queryByRole('button', { name: /Nueva regla/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Editar/ })).not.toBeInTheDocument();
  });
});
