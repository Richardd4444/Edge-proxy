import { expect, test } from '@playwright/test';

// Flujo crítico contra el adaptador mock: login → editar regla → publicar → rollback (A10/A17 a nivel de UI).
test('editar, publicar y hacer rollback desde la UI', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Reglas' })).toBeVisible();
  await page.getByRole('link', { name: 'Editar regla api', exact: true }).click();
  await page.getByLabel(/Límite/).fill('150');
  await page.getByRole('button', { name: 'Guardar en borrador' }).click();
  await expect(page.getByText('Hay cambios sin publicar')).toBeVisible();

  await page.getByRole('link', { name: 'Revisar y publicar' }).click();
  await page.getByRole('button', { name: 'Publicar versión' }).click();
  const publish = page.getByRole('dialog', { name: '¿Publicar el borrador?' });
  await publish.getByLabel(/Comentario/).fill('Subir límite de /api/');
  await publish.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByText(/Versión 13 publicada/)).toBeVisible();

  await page.getByRole('button', { name: 'Restaurar versión 12' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar versión' }).click();
  await expect(page.getByRole('row', { name: /v14/ }).getByText('Rollback a v12')).toBeVisible();

  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Estado' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Estado' })).toBeVisible();
  await expect(page.getByText('Versión activa: v14')).toBeVisible();
});

test('el simulador explica la decisión', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Usuario').fill('viewer');
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Simulador' }).click();
  await page.getByRole('button', { name: 'Prefijo más largo' }).click();
  await page.getByRole('button', { name: 'Simular' }).click();
  await expect(page.getByText('Permitida')).toBeVisible();
  await expect(page.getByText(/Coincide la regla de path "api-v2"/)).toBeVisible();
});

test('sin desbordamiento horizontal en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/login');
  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  for (const path of ['/rules', '/rules/paths/login/edit', '/simulator', '/versions', '/status']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `overflow en ${path}`).toBeLessThanOrEqual(0);
  }
});
