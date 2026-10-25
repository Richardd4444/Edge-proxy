import { checkIpOrCidr, ipInCidr, parseIpList } from './cidr';

describe('checkIpOrCidr', () => {
  it.each(['10.0.0.1', '203.0.113.0/24', '0.0.0.0/0', '2001:db8::/32', '::1', '::', 'fe80::1/64', '::ffff:192.0.2.1', '2001:0db8:0000:0000:0000:0000:0000:0001/128'])(
    'acepta %s',
    (value) => expect(checkIpOrCidr(value)).toEqual({ valid: true }),
  );

  it.each([
    ['256.1.1.1', 'no es una dirección'],
    ['10.0.0.0/33', 'entre 0 y 32'],
    ['2001:db8::/129', 'entre 0 y 128'],
    ['10.0.0.0/abc', 'número'],
    ['1.2.3', 'no es una dirección'],
    ['2001:db8:::1', 'no es una dirección'],
    ['10.0.0.0/8/8', 'más de un'],
    ['01.2.3.4', 'no es una dirección'],
  ])('rechaza %s', (value, reason) => {
    const result = checkIpOrCidr(value);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toContain(reason);
  });
});

describe('ipInCidr', () => {
  it('evalúa IPv4 por prefijo', () => {
    expect(ipInCidr('203.0.113.7', '203.0.113.0/24')).toBe(true);
    expect(ipInCidr('203.0.114.7', '203.0.113.0/24')).toBe(false);
    expect(ipInCidr('192.0.2.1', '192.0.2.1')).toBe(true);
    expect(ipInCidr('8.8.8.8', '0.0.0.0/0')).toBe(true);
  });

  it('evalúa IPv6 y no mezcla familias', () => {
    expect(ipInCidr('2001:db8:1::5', '2001:db8::/32')).toBe(true);
    expect(ipInCidr('2001:db9::5', '2001:db8::/32')).toBe(false);
    expect(ipInCidr('203.0.113.7', '2001:db8::/32')).toBe(false);
  });
});

it('parseIpList separa por líneas y comas e ignora vacíos', () => {
  expect(parseIpList(' 10.0.0.1 ,\n\n2001:db8::/32\n')).toEqual(['10.0.0.1', '2001:db8::/32']);
});
