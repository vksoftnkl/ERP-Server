import { requestOriginOf } from './request-origin';

describe('requestOriginOf', () => {
  const origin = (host: string | undefined, protocol = 'https') =>
    requestOriginOf({ headers: { host }, protocol });

  it('protocol + Host header', () => {
    expect(origin('192.168.0.10:3000')).toBe('https://192.168.0.10:3000');
    expect(origin('SHOP_PC', 'http')).toBe('http://SHOP_PC');
    expect(origin('[fe80::1]:3000')).toBe('https://[fe80::1]:3000');
  });

  it('null for a missing Host or one that is more than host:port', () => {
    for (const host of [undefined, '', 'a/b', 'u@h', 'h:port', 'h?x', 'a b', '"h"']) {
      expect(origin(host)).toBeNull();
    }
  });
});
