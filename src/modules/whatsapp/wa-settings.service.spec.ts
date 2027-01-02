import { HttpException } from '@nestjs/common';
import { WaSettingsService, parseOnPostTypes } from './wa-settings.service';

/** Review S7 — "WhatsApp on Post" is the company's whatsapp.on_post_types (JSON list of voucher type ids). */
const item = (key: string, value: string | null) => ({ asdKey: key, value });

const ORDER_TYPE = { vchr_type_id: 4, vchr_type_name: 'Sales Order', vchr_parent_id: null };

function harness(effective: { asdKey: string; value: string | null }[], types = [ORDER_TYPE]) {
  const appSettings = {
    resolveEffective: jest.fn().mockResolvedValue(effective),
    save: jest.fn().mockResolvedValue([]),
  };
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue(types),
  };
  const svc = new WaSettingsService(prisma as never, appSettings as never);
  return { svc, appSettings, prisma };
}

describe('parseOnPostTypes', () => {
  it('reads a JSON list of voucher type ids; anything else is []', () => {
    expect(parseOnPostTypes('[4]')).toEqual([4]);
    expect(parseOnPostTypes(' [12, 4, 4, 3] ')).toEqual([3, 4, 12]);
    for (const bad of [null, undefined, '', '[]', 'x', '{"4":true}', '4', '["4"]', '[4.5, -1, 0]']) {
      expect(parseOnPostTypes(bad as string | null)).toEqual([]);
    }
  });
});

describe('WaSettingsService (S7)', () => {
  it('reads the company\'s effective value (COMPANY, else GLOBAL, else the default []) — no voucher type column', async () => {
    const h = harness([item('whatsapp.on_post_types', '[4]')]);
    await expect(h.svc.onPostSetting('co')).resolves.toEqual({ ids: [4], defined: true });
    expect(h.appSettings.resolveEffective).toHaveBeenCalledWith({ companyId: 'co' });
    const got = await h.svc.get('co');
    expect(got.onPostTypes).toEqual([
      { vchrTypeId: 4, vchrTypeName: 'Sales Order', vchrParentId: null, kind: 'ORDER', templateName: 'nex_order_confirm_v1', on: true },
    ]);
    const sql = (h.prisma.$queryRaw.mock.calls[0][0] as string[]).join('?');
    expect(sql).not.toContain('whatsapp_after_post');
  });

  it('no setting on the database (migration not applied) reads as [] — get works, tick off', async () => {
    const h = harness([]);
    await expect(h.svc.onPostSetting('co')).resolves.toEqual({ ids: [], defined: false });
    expect((await h.svc.get('co')).onPostTypes[0].on).toBe(false);
  });

  it('save writes the company\'s list through AppSettingValueService (COMPANY scope, audited there), keeping types it does not serve', async () => {
    const h = harness([item('whatsapp.on_post_types', '[3]')]);
    await h.svc.save('co', { onPostTypes: [{ vchrTypeId: 4, on: true }] });
    expect(h.appSettings.save).toHaveBeenCalledWith([
      expect.objectContaining({ asvSettingKey: 'whatsapp.on_post_types', asvScope: 'COMPANY', asvCompanyId: 'co', asvValue: '[3,4]' }),
    ]);
  });

  it('save of an unchanged tick writes nothing', async () => {
    const h = harness([item('whatsapp.on_post_types', '[4]')]);
    await h.svc.save('co', { onPostTypes: [{ vchrTypeId: 4, on: true }] });
    expect(h.appSettings.save).not.toHaveBeenCalled();
  });

  it('save while the setting is missing: 400 WA_SETTING_INVALID on onPostTypes, nothing written', async () => {
    const h = harness([]);
    const e = await h.svc.save('co', { defaultLanguage: 'en', onPostTypes: [{ vchrTypeId: 4, on: true }] }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(HttpException);
    expect((e as HttpException).getStatus()).toBe(400);
    expect(((e as HttpException).getResponse() as { errors: { code: string; field: string }[] }).errors).toEqual([
      expect.objectContaining({ code: 'WA_SETTING_INVALID', field: 'onPostTypes' }),
    ]);
    expect(h.appSettings.save).not.toHaveBeenCalled();
  });

  it('a type this build does not serve is refused (field onPostTypes)', async () => {
    const h = harness([item('whatsapp.on_post_types', '[]')]);
    const e = await h.svc.save('co', { onPostTypes: [{ vchrTypeId: 12, on: true }] }).catch((x: unknown) => x);
    expect(((e as HttpException).getResponse() as { errors: { field: string }[] }).errors[0].field).toBe('onPostTypes');
    expect(h.appSettings.save).not.toHaveBeenCalled();
  });
});

describe('on-post ticks: Sales Bill (3) and Sales Order (4)', () => {
  it('each with its own message and its own tick', async () => {
    const got = await harness([item('whatsapp.on_post_types', '[3]')], [
      { vchr_type_id: 3, vchr_type_name: 'Sales Bill', vchr_parent_id: null },
      { vchr_type_id: 4, vchr_type_name: 'Sales Order', vchr_parent_id: null },
    ]).svc.get('co');
    expect(got.onPostTypes.map((t) => [t.vchrTypeId, t.kind, t.templateName, t.on])).toEqual([
      [3, 'BILL', 'nex_bill_v1', true],
      [4, 'ORDER', 'nex_order_confirm_v1', false],
    ]);
  });
  it('a missing or unreadable setting = neither goes by itself', async () => {
    for (const stored of [[], [item('whatsapp.on_post_types', 'x')], [item('whatsapp.on_post_types', '[]')]]) {
      expect(await harness(stored).svc.goesOnPost('co', 'SALE_BILL')).toBe(false);
      expect(await harness(stored).svc.goesOnPost('co', 'SALES_ORDER')).toBe(false);
    }
  });
});

describe('ratePerOffer (the coupon charge), beside ratePerMessage', () => {
  it('get answers it as text with 4 decimals; no stored value, or a bad one, reads as the default', async () => {
    expect(await harness([item('whatsapp.rate_per_offer', '0.9')]).svc.get('co')).toMatchObject({ ratePerOffer: '0.9000', ratePerMessage: '0.1150' });
    for (const stored of [[], [item('whatsapp.rate_per_offer', 'x')]]) {
      expect(await harness(stored).svc.get('co')).toMatchObject({ ratePerOffer: '0.8631' });
    }
  });

  it('save writes only what was sent', async () => {
    for (const [sent, stored] of [['0', '0'], ['0.8631', '0.8631'], [1.5, '1.5'], ['9999', '9999']]) {
      const h = harness([]);
      await h.svc.save('co', { ratePerOffer: sent });
      expect(h.appSettings.save).toHaveBeenCalledWith([
        expect.objectContaining({ asvSettingKey: 'whatsapp.rate_per_offer', asvScope: 'COMPANY', asvCompanyId: 'co', asvValue: stored }),
      ]);
    }
  });

  it('five decimals, a minus, a text, empty, null, over 9999: 400 WA_SETTING_INVALID, one line per field, nothing written', async () => {
    for (const bad of ['0.12345', '-1', 'abc', '', null, '10000']) {
      const h = harness([]);
      const e = (await h.svc.save('co', { ratePerOffer: bad, ratePerMessage: '-2', defaultLanguage: 'ta' }).catch((x: unknown) => x)) as HttpException;
      expect(e.getStatus()).toBe(400);
      expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors.map((x) => [x.code, x.field])).toEqual([
        ['WA_SETTING_INVALID', 'ratePerMessage'],
        ['WA_SETTING_INVALID', 'ratePerOffer'],
      ]);
      expect(h.appSettings.save).not.toHaveBeenCalled();
    }
  });

  it('a list, an object or true is no charge, GST, years, language or tick: 400 on each, nothing written', async () => {
    const h = harness([]);
    const sent = { defaultLanguage: ['ta'], ratePerMessage: [1], ratePerOffer: [1], rateGstPercent: [18], fallbackClickToChat: [true], logRetentionYears: [2] };
    const e = (await h.svc.save('co', sent).catch((x: unknown) => x)) as HttpException;
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors.map((x) => [x.code, x.field])).toEqual(
      Object.keys(sent).map((k) => ['WA_SETTING_INVALID', k]),
    );
    for (const bad of [{ a: 1 }, true]) {
      await expect(h.svc.save('co', { ratePerOffer: bad })).rejects.toBeInstanceOf(HttpException);
    }
    expect(h.appSettings.save).not.toHaveBeenCalled();
  });
});
