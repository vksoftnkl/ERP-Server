import { GstListService } from './gst-list.service';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const NONE = { lastDayToday: 0, soon: 0, tooLate: 0, waiting: 0, failed: 0 };

/** The box when NexERP opens (picture 15). Its counts are proved by the e2e; here: when it shows. */
describe('GstListService.reminder', () => {
  const run = async (counts: Partial<typeof NONE>, settings: Record<string, string> = {}) => {
    const resolveEffective = jest
      .fn()
      .mockResolvedValue(Object.entries(settings).map(([asdKey, value]) => ({ asdKey, value })));
    const service = new GstListService(
      { deviceId: () => 'DEV' } as never,
      {} as never,
      {} as never,
      { resolveEffective } as never,
    );
    const parts = service as unknown as Record<'assertScope' | 'run', unknown>;
    parts.assertScope = jest.fn().mockResolvedValue('USER');
    const query = (parts.run = jest.fn().mockResolvedValue([{ ...NONE, ...counts }]));
    return { box: await service.reminder({ companyId: COMPANY }), query, resolveEffective };
  };

  it('shows when something can still be sent, and not for too late alone', async () => {
    for (const key of ['lastDayToday', 'soon', 'waiting', 'failed'] as const) {
      expect((await run({ [key]: 1 })).box).toMatchObject({ show: true, [key]: 1, warnDays: 7 });
    }
    expect((await run({ tooLate: 3 })).box).toMatchObject({ show: false, tooLate: 3 });
    expect((await run({})).box.show).toBe(false);
  });

  it('a counter with the setting off gets show false and zeros, and no search is made', async () => {
    const { box, query, resolveEffective } = await run(
      { lastDayToday: 2 },
      { 'sales.gst_reminder': 'false', 'sales.gst_warn_days': '5' },
    );
    expect(box).toEqual({ show: false, ...NONE, warnDays: 5 });
    expect(query).not.toHaveBeenCalled();
    expect(resolveEffective).toHaveBeenCalledWith(expect.objectContaining({ deviceId: 'DEV' }));
  });
});
