import { seedConfig } from '../../../mocks/seed';
import { globalToForm, parseGlobalForm, parsePathForm, pathToForm, type PathFormValues } from './form';

const base = (): PathFormValues => ({ ...pathToForm(null, seedConfig.global), id: 'nueva', pattern: '/nueva/' });

describe('parsePathForm', () => {
  it('omite ip y rate_limit cuando se heredan', () => {
    const result = parsePathForm(base(), seedConfig.paths);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ id: 'nueva', match: { type: 'prefix', pattern: '/nueva/' } });
      expect(result.warnings[0]).toMatch(/hereda IP y rate limit/);
    }
  });

  it('rechaza CIDR inválido con mensaje claro', () => {
    const values = { ...base(), inheritIp: false, ip: { mode: 'denylist' as const, denyText: '10.0.0.0/40', allowText: '' } };
    const result = parsePathForm(values, seedConfig.paths);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors['ip.deny']).toContain('entre 0 y 32');
  });

  it('exige al menos una entrada en allowlist', () => {
    const values = { ...base(), inheritIp: false, ip: { mode: 'allowlist' as const, denyText: '', allowText: '' } };
    const result = parsePathForm(values, seedConfig.paths);
    expect(!result.ok && result.errors['ip.allow']).toBeTruthy();
  });

  it('detecta id duplicado y conflicto de precedencia ambigua', () => {
    const dup = parsePathForm({ ...base(), id: 'login' }, seedConfig.paths);
    expect(!dup.ok && dup.errors.id).toContain('Ya existe');

    const conflict = parsePathForm({ ...base(), id: 'otra', matchType: 'prefix', pattern: '/reports/' }, seedConfig.paths);
    expect(!conflict.ok && conflict.errors.pattern).toContain('Conflicto con la regla "reports"');

    const resolved = parsePathForm({ ...base(), id: 'otra', pattern: '/reports/', priority: '10' }, seedConfig.paths);
    expect(resolved.ok).toBe(true);
  });

  it('valida números, patrones y cabecera', () => {
    const values: PathFormValues = {
      ...base(),
      pattern: 'sin-barra',
      inheritRateLimit: false,
      rateLimit: { ...base().rateLimit, limit: '0', windowSeconds: '1.5', burst: '-1', keyType: 'header', headerName: 'X Api' },
    };
    const result = parsePathForm(values, []);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ['pattern', 'rateLimit.burst', 'rateLimit.headerName', 'rateLimit.limit', 'rateLimit.windowSeconds'].sort(),
      );
    }
  });

  it('round-trip de una regla existente conserva campos heredados dentro del rate limit', () => {
    const reports = seedConfig.paths.find((r) => r.id === 'reports');
    if (!reports) throw new Error('seed');
    const result = parsePathForm(pathToForm(reports, seedConfig.global), seedConfig.paths.filter((r) => r.id !== 'reports'));
    expect(result.ok && result.value).toEqual(reports);
  });
});

it('parseGlobalForm hace round-trip de la configuración global', () => {
  const result = parseGlobalForm(globalToForm(seedConfig.global));
  expect(result.ok && result.value).toEqual(seedConfig.global);
});
