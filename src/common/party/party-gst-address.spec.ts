import { gstAddressGaps } from './party-gst-address';

describe('gstAddressGaps (Customer Import plan rev 3, CI-12)', () => {
  const full = { addr1: '12 Main Rd', city: 'Coimbatore', district: 'Coimbatore', pin: '641001' };

  it.each(['REGULAR', 'Composition', 'SEZ', 'sez unit'])('asks the four parts of a %s party', (type) => {
    expect(gstAddressGaps(type, {})).toEqual(['addr1', 'city', 'district', 'pin']);
    expect(gstAddressGaps(type, full)).toEqual([]);
    expect(gstAddressGaps(type, { ...full, city: '  ', pin: null })).toEqual(['city', 'pin']);
  });

  it.each(['UNREGISTERED', 'OVERSEAS', null, '', 'nonsense'])('asks nothing of %p', (type) => {
    expect(gstAddressGaps(type, {})).toEqual([]);
  });
});
