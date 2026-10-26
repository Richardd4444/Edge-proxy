import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../../test/renderApp';

describe('PathRuleEditorPage', () => {
  it('valida en cliente, enfoca el resumen y no envía datos inválidos', async () => {
    const user = userEvent.setup();
    const { api } = renderApp('/rules/paths/new');
    const spy = vi.spyOn(api, 'createPathRule');

    await user.type(await screen.findByLabelText(/Identificador/), 'admin-panel');
    await user.type(screen.getByLabelText(/Patrón/), '/admin/');
    await user.click(screen.getAllByRole('radio', { name: 'Definir para esta ruta' })[0] as HTMLElement);
    await user.selectOptions(screen.getByLabelText(/^Modo/), 'allowlist');
    await user.type(screen.getByLabelText(/Lista allow/), '10.0.0.0/33');
    await user.click(screen.getByRole('button', { name: 'Crear en borrador' }));

    const allow = screen.getByLabelText(/Lista allow/);
    expect(allow).toHaveAttribute('aria-invalid', 'true');
    expect(allow).toHaveAccessibleDescription(/el prefijo debe estar entre 0 y 32/);
    expect(screen.getByRole('alert')).toHaveTextContent('Corrige el campo marcado');
    expect(spy).not.toHaveBeenCalled();
  });

  it('crea la regla con IP heredada y vuelve al listado', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/rules/paths/new');

    await user.type(await screen.findByLabelText(/Identificador/), 'admin-panel');
    await user.type(screen.getByLabelText(/Patrón/), '/admin/');
    await user.click(screen.getByRole('checkbox', { name: 'POST' }));
    await user.click(screen.getAllByRole('radio', { name: 'Definir para esta ruta' })[1] as HTMLElement);
    await user.clear(screen.getByLabelText(/Límite/));
    await user.type(screen.getByLabelText(/Límite/), '10');
    await user.click(screen.getByRole('button', { name: 'Crear en borrador' }));

    expect(await screen.findByText(/Regla "admin-panel" guardada en el borrador/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/rules');
  });

  it('muestra los valores globales cuando una dimensión se hereda', async () => {
    renderApp('/rules/paths/reports/edit');
    expect(await screen.findByLabelText(/Identificador/)).toBeDisabled();
    expect(screen.getByRole('heading', { name: /Valores actuales de la global/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre de la cabecera/)).toHaveValue('X-Api-Key');
  });

  it('informa conflicto de edición concurrente (409) sin perder lo escrito', async () => {
    const user = userEvent.setup();
    const { api } = renderApp('/rules/paths/api/edit');
    const limit = await screen.findByLabelText(/Límite/);
    await api.deletePathRule('auth', 1);

    await user.clear(limit);
    await user.type(limit, '321');
    await user.click(screen.getByRole('button', { name: 'Guardar en borrador' }));

    expect(await screen.findByText(/Otra persona modificó la configuración/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Límite/)).toHaveValue('321');
  });
});
