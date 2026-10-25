import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createTestApi, renderApp } from '../../test/renderApp';

describe('VersionsPage', () => {
  it('publica el borrador tras confirmar con comentario', async () => {
    const user = userEvent.setup();
    const api = createTestApi();
    await api.deletePathRule('api', 1);
    renderApp('/versions', { api });

    expect(await screen.findByLabelText('Diferencias entre v12 y el borrador')).toHaveTextContent('Eliminado:');
    await user.click(screen.getByRole('button', { name: 'Publicar versión' }));
    const dialog = screen.getByRole('dialog', { name: '¿Publicar el borrador?' });

    await user.click(within(dialog).getByRole('button', { name: 'Publicar' }));
    expect(within(dialog).getByLabelText(/Comentario/)).toHaveAccessibleDescription(/mínimo 5 caracteres/);

    await user.type(within(dialog).getByLabelText(/Comentario/), 'Quitar regla api');
    await user.click(within(dialog).getByRole('button', { name: 'Publicar' }));

    expect(await screen.findByText(/Versión 13 publicada/)).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /v13/ });
    expect(within(row).getByText('Activa')).toBeInTheDocument();
    expect(within(row).getByText('admin')).toBeInTheDocument();
  });

  it('hace rollback a una versión anterior con confirmación y queda auditado', async () => {
    const user = userEvent.setup();
    renderApp('/versions');
    await user.click(await screen.findByRole('button', { name: 'Restaurar versión 11' }));
    const dialog = screen.getByRole('dialog', { name: '¿Restaurar la versión 11?' });
    expect(within(dialog).getByText(/Se creará la versión 13/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar versión' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(/rollback a la versión 11/)).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /v13/ });
    expect(within(row).getByText('Rollback a v11')).toBeInTheDocument();
    expect(within(row).getByText('Activa')).toBeInTheDocument();
  });

  it('muestra diferencias entre dos versiones', async () => {
    renderApp('/versions');
    expect(await screen.findByLabelText('Diferencias entre v11 y v12')).toHaveTextContent('Añadido:');
  });
});
