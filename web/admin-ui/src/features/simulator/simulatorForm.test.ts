import { parseSimulatorForm } from './simulatorForm';

it('valida IP, path y cabeceras', () => {
  const bad = parseSimulatorForm({ ip: '10.0.0.0/8', method: 'GET', path: 'x', headersText: 'sin-dos-puntos', target: 'active' });
  expect(bad.ok).toBe(false);
  if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(['headers', 'ip', 'path']);
});

it('construye la petición y quita la query string', () => {
  const ok = parseSimulatorForm({ ip: '2001:db8::1', method: 'POST', path: '/a?b=1', headersText: 'X-Api-Key: A\n', target: 'draft' });
  expect(ok).toEqual({ ok: true, request: { ip: '2001:db8::1', method: 'POST', path: '/a', headers: { 'X-Api-Key': 'A' }, target: 'draft' } });
});
