import { HttpException } from '@nestjs/common';
import type { GstDocLocks } from 'src/common/posting/gst-doc-locks';
import { assertNoLiveGstNumber } from './voucher-gst.guard';

const free: GstDocLocks = { irnLive: false, ewbLive: false };

describe('assertNoLiveGstNumber', () => {
  it.each<[string, Partial<GstDocLocks>, string]>([
    ['being sent', { beingSent: true, irnLive: true }, 'GST_BEING_SENT'],
    ['in a JSON file', { inFile: true }, 'GST_IN_FILE'],
    ['with a live e-invoice', { irnLive: true, irn: 'abc' }, 'VCH_IRN_LIVE'],
    ['with a live e-way bill', { ewbLive: true }, 'GST_CANCEL_FIRST'],
  ])('refuses the cancel of a voucher %s', (_state, locks, code) => {
    let error: unknown;
    try {
      assertNoLiveGstNumber({ ...free, ...locks }, 'crn00001');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect((error as HttpException).getResponse()).toMatchObject({ errors: [{ code }] });
  });

  it.each<[string, Partial<GstDocLocks>]>([
    ['nothing made', {}],
    ['left out', { leftOut: true }],
    ['cancelled on the portal', { irnCancelled: true }],
    ['an e-way bill whose time is over', { ewbEnded: true }],
  ])('lets a voucher go with %s', (_state, locks) => {
    expect(() => assertNoLiveGstNumber({ ...free, ...locks }, 'crn00001')).not.toThrow();
  });
});
