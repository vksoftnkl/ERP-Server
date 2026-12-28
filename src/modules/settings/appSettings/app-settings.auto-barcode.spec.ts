import { Prisma } from '@prisma/client';
import type { RequestContextService } from '../../../common/request-context/request-context.service';
import {
  BarcodeSeriesService,
  BarcodeSettingsSave,
} from '../../Inventory/barcode-series/barcode-series.service';
import { barcodeLengthWarnings, normalizeKeyedValue } from './app-settings.validation';

const DIGITS = 'inventory.label_auto_barcode_digits';
const LENGTH = 'inventory.label_auto_barcode_length';

describe('barcode at print: the settings', () => {
  it('first digits are trimmed', () => {
    expect(normalizeKeyedValue(DIGITS, ' 11 ')).toBe('11');
  });

  it('a warning only for the lengths of product barcodes, at the entry that was sent', () => {
    const at = (value: string | null) =>
      barcodeLengthWarnings([{ asvSettingKey: LENGTH, asvValue: value }]);
    expect(['5', '6', '7', '9', '10', '11', null].flatMap(at)).toEqual([]);
    expect(
      barcodeLengthWarnings([
        { asvSettingKey: DIGITS, asvValue: '8' },
        { asvSettingKey: LENGTH, asvValue: '13' },
      ]),
    ).toEqual([
      expect.objectContaining({
        field: 'data[1].asvValue',
        code: 'APP_SETTING_BARCODE_LENGTH_PRODUCT',
        params: { length: '13' },
      }),
    ]);
    expect([...at('8'), ...at('12')]).toHaveLength(2);
  });

  const branch = { companyId: 'c', branchId: 'b' };
  const save = (startedAt = Date.now()) => {
    const client = {
      $queryRaw: jest.fn().mockResolvedValue([{ um_can_edit: true }]),
      $executeRaw: jest.fn(),
    };
    const series = new BarcodeSeriesService({
      getUserId: () => 'u',
    } as unknown as RequestContextService);
    const settings = { enabled: true, digits: '11', length: 6 };
    jest.spyOn(series, 'branchesOf').mockResolvedValue([branch]);
    jest.spyOn(series, 'settings').mockResolvedValue(settings);
    const moved = jest.spyOn(series, 'moveBranch').mockResolvedValue();
    return {
      step: new BarcodeSettingsSave(series, client, 'u', startedAt),
      client,
      moved,
      settings,
    };
  };
  const target = (key: string, scope = 'BRANCH') => ({ key, scope, ...branch });

  it('no Edit on App Settings: 403 before anything', async () => {
    const { step, client } = save();
    client.$queryRaw.mockResolvedValue([]);
    await expect(step.entry(target(DIGITS), '11', 'f')).rejects.toMatchObject({
      response: { errors: [{ code: 'APP_SETTING_RIGHT_EDIT' }] },
    });
    expect(client.$executeRaw).not.toHaveBeenCalled();
  });

  it.each(['COMPANY', 'GLOBAL'])('first digits at %s are refused, blank too', async (scope) => {
    for (const value of ['11', null]) {
      await expect(save().step.entry(target(DIGITS, scope), value, 'f')).rejects.toMatchObject({
        response: { errors: [{ code: 'APP_SETTING_BARCODE_DIGITS_INVALID', rule: 'SCOPE' }] },
      });
    }
  });

  const busy = { response: { errors: [{ code: 'APP_SETTING_BARCODE_BUSY' }] } };
  it('a print holds the branch too long: refused, any other failure goes out', async () => {
    const fail = (code: string) =>
      new Prisma.PrismaClientKnownRequestError('x', {
        code: 'P2010',
        clientVersion: '6',
        meta: { code },
      });
    const held = save();
    held.client.$executeRaw.mockResolvedValueOnce(0).mockRejectedValue(fail('55P03'));
    await expect(held.step.entry(target(DIGITS), '11', 'f')).rejects.toMatchObject(busy);
    const broken = save();
    broken.client.$executeRaw.mockRejectedValue(fail('42P01'));
    await expect(broken.step.entry(target(DIGITS), '11', 'f')).rejects.toMatchObject({
      code: 'P2010',
    });
  });

  it('past 12 s nothing is saved, whatever took the time; other settings have no such limit', async () => {
    const late = save(Date.now() - 12_001);
    await expect(late.step.entry(target(DIGITS), '11', 'f')).rejects.toMatchObject(busy);
    await expect(save(0).step.finish()).resolves.toBeUndefined();
    const start = Date.now();
    const slow = save(start);
    await slow.step.entry(target(DIGITS), '11', 'f');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 12_001);
    await expect(slow.step.finish()).rejects.toMatchObject(busy);
    clock.mockRestore();
  });

  it('digits and length of one page are judged once, after both are written', async () => {
    const { step, moved, settings } = save();
    await step.entry(target(LENGTH), '7', 'data[0].asvValue');
    await step.entry(target(DIGITS), '12', 'data[1].asvValue');
    expect(moved).not.toHaveBeenCalled();
    await step.finish();
    expect(moved.mock.calls.map((call) => call.slice(1))).toEqual([
      [branch, settings, true, 'data[1].asvValue'],
    ]);
  });
});
