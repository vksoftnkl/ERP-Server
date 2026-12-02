import { HttpException } from '@nestjs/common';
import {
  assertNotUnknownSupplier, GRN_UNKNOWN_SUPPLIER_KEY, isUnknownSupplierLedger, placeholderIdOf, sameId, unknownSupplier, unknownSupplierId, unknownSupplierLedgers,
} from './purchase-unknown-supplier';
import { GRN_UNKNOWN_SUPPLIER_SETTING_KEY } from 'src/modules/settings/appSettings/app-settings.validation';

// Pending GRNs plan v3 §4.3 S-B — the placeholder supplier ("SUPPLIER NOT KNOWN") helpers
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const REAL = '01a2aaaa-0000-7000-8000-000000000002';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

describe('placeholder supplier helpers (S-B)', () => {
  it('one key spelling, shared with App Settings', () => {
    expect(GRN_UNKNOWN_SUPPLIER_KEY).toBe('purchase.grn_unknown_supplier_id');
    expect(GRN_UNKNOWN_SUPPLIER_SETTING_KEY).toBe(GRN_UNKNOWN_SUPPLIER_KEY);
  });

  it('placeholderIdOf: a uuid trimmed and lower-cased; blank / junk = none', () => {
    expect(placeholderIdOf(`  ${PH.toUpperCase()} `)).toBe(PH);
    expect(placeholderIdOf('')).toBeNull();
    expect(placeholderIdOf(null)).toBeNull();
    expect(placeholderIdOf('SUPPLIER NOT KNOWN')).toBeNull();
    expect(sameId(PH.toUpperCase(), PH)).toBe(true);
    expect(sameId(PH, null)).toBe(false);
  });

  it('unknownSupplierId reads the effective company setting (fn_app_settings_effective, the key)', async () => {
    const q = jest.fn().mockResolvedValue([{ value: PH.toUpperCase() }]);
    expect(await unknownSupplierId({ $queryRaw: q } as never, 'c', 'b')).toBe(PH);
    const text = sqlText(q.mock.calls[0][0]);
    expect(text).toContain('fn_app_settings_effective');
    expect(q.mock.calls[0]).toContain(GRN_UNKNOWN_SUPPLIER_KEY);
    expect(await unknownSupplierId({ $queryRaw: jest.fn().mockResolvedValue([]) } as never, 'c', 'b')).toBeNull();
    expect(await unknownSupplierId({ $queryRaw: jest.fn().mockResolvedValue([{ value: null }]) } as never, 'c', 'b')).toBeNull();
  });

  it('unknownSupplier adds the name; none set → null (no name read)', async () => {
    const q = jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('fn_app_settings_effective') ? [{ value: PH }] : [{ sup_name: 'ZT SUPPLIER NOT KNOWN' }]));
    expect(await unknownSupplier({ $queryRaw: q } as never, 'c', 'b')).toEqual({ id: PH, name: 'ZT SUPPLIER NOT KNOWN' });
    const none = jest.fn().mockResolvedValue([]);
    expect(await unknownSupplier({ $queryRaw: none } as never, 'c', 'b')).toBeNull();
    expect(none).toHaveBeenCalledTimes(1);
  });

  it('unknownSupplierLedgers: any live override of the key, any company; no ids → no query', async () => {
    const q = jest.fn().mockResolvedValue([{ id: PH }]);
    expect([...await unknownSupplierLedgers({ $queryRaw: q } as never, [PH.toUpperCase(), REAL, null])]).toEqual([PH]);
    expect(sqlText(q.mock.calls[0][0])).toContain('FROM public.app_setting_value');
    const none = jest.fn();
    expect((await unknownSupplierLedgers({ $queryRaw: none } as never, [null, undefined, 'not-an-id'])).size).toBe(0);
    expect(none).not.toHaveBeenCalled();
    expect(await isUnknownSupplierLedger({ $queryRaw: jest.fn().mockResolvedValue([]) } as never, REAL)).toBe(false);
  });

  it('assertNotUnknownSupplier: 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE naming every field that holds it; else passes', async () => {
    const q = jest.fn().mockResolvedValue([{ id: PH }]);
    const e = await assertNotUnknownSupplier({ $queryRaw: q } as never, [
      { id: REAL, field: 'header.partyId' }, { id: PH, field: 'lines.0.ledgerId' }, { id: PH.toUpperCase(), field: 'lines.2.ledgerId' },
    ]).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { field: string; code: string }[] }).errors).toEqual([
      expect.objectContaining({ field: 'lines.0.ledgerId', code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE' }),
      expect.objectContaining({ field: 'lines.2.ledgerId', code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE' }),
    ]);
    await expect(assertNotUnknownSupplier({ $queryRaw: jest.fn().mockResolvedValue([]) } as never, [{ id: REAL, field: 'header.supplierId' }])).resolves.toBeUndefined();
  });
});
