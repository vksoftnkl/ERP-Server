import { WaEventsService } from './wa-events.service';

const conn = { wacCompanyId: 'co' } as never;

describe('events applied by the poller', () => {
  const LEDGERS = [
    { id: 'L1', name: 'A', raw: ['98653 22154', null, null], stoppedOn: null, isParty: true },
    { id: 'L2', name: 'B', raw: [null, '04222322154', '+91 9865322154'], stoppedOn: new Date(), isParty: true },
    // last 10 digits match but the number is a landline after normalising: not the same number
    { id: 'L3', name: 'C', raw: ['0 9865322154 9', null, null], stoppedOn: null, isParty: true },
  ];
  const STOP = {
    id: 12, kind: 'STOP', clientRef: null, wamid: null, status: null, at: '2026-11-17T10:00:00Z',
    metaErrorCode: null, metaErrorTitle: null, reply: 'STOP_ALL', fromPhone: '919865322154', detail: null,
  } as const;
  /** What a STOP does; `ledgerRows`: how many rows the ledger's UPDATE changes. */
  const typedStop = async (kept: 'NEW' | 'SAME' | 'OVER', ledgers: unknown[], ledgerRows = 1) => {
    const tx = {
      $queryRaw: jest.fn(async (strings: string[]) => {
        const text = strings.join('?');
        if (text.includes('UPDATE sales.customers')) return [{ cus_id: 'C1', cus_name: 'A' }];
        // his customers: one agreed under that number, one under another number with the same last digits
        if (text.includes('c.cus_wa_offers AND')) {
          return ledgers.length === 0 ? [] : [
            { cus_id: 'C1', numbers: ['9865322154', null] },
            { cus_id: 'C2', numbers: ['0 9865322154 9'] },
          ];
        }
        return ledgers;
      }),
      $executeRaw: jest.fn(async (strings: string[]) => (strings.join('?').includes('led_wa_all_off_on') ? ledgerRows : 1)),
    };
    const audit = { logEntityChange: jest.fn() };
    const add = jest.fn().mockResolvedValue(kept);
    const events = new WaEventsService({} as never, {} as never, audit as never, {} as never, { add } as never);
    const changed = await events.apply(tx as never, conn, STOP as never);
    const writes = tx.$executeRaw.mock.calls.map((c) => (c[0] as unknown as string[]).join('?'));
    return { changed, tx, audit, add, writes };
  };

  it('typed STOP: the number is kept, every ledger of the company with it gets the date, audited, and the yes to offers goes', async () => {
    const { changed, tx, audit, add, writes } = await typedStop('NEW', LEDGERS);
    expect(changed).toBe(true);
    expect(add).toHaveBeenCalledWith(tx, 'co', '919865322154', new Date(STOP.at));
    // L1 stopped and audited; L2 already stopped; L3 untouched. C1 no longer agrees to offers, audited too.
    expect(writes.filter((s) => s.includes('led_wa_all_off_on'))).toHaveLength(1);
    expect(audit.logEntityChange).toHaveBeenCalledTimes(2);
    expect(audit.logEntityChange.mock.calls[0][0]).toMatchObject({ pk: 'L1', tableName: 'acc_ledger_master' });
    expect(audit.logEntityChange.mock.calls[1][0]).toMatchObject({ pk: 'C1', tableName: 'customers', modifiedRecord: { cusWaOffers: false } });
    expect(tx.$queryRaw.mock.calls.at(-1)).toEqual(expect.arrayContaining([['C1']]));
    // One mark for the WhatsApp Log, on the last message to the number.
    expect(writes.filter((s) => s.includes("wml_reply = 'STOP_ALL'"))).toHaveLength(1);
  });

  it('typed STOP from a number nobody has: kept all the same', async () => {
    expect((await typedStop('NEW', [])).changed).toBe(true);
    expect((await typedStop('SAME', [])).changed).toBe(false);
  });

  it('typed STOP from before "Allow again", come late: nothing is touched', async () => {
    const { changed, tx, writes } = await typedStop('OVER', LEDGERS);
    expect([changed, writes.length, tx.$queryRaw.mock.calls.length]).toEqual([false, 0, 0]);
  });

  it('N5: a STOP that finds the ledger already stopped (the UPDATE changed no row) writes no audit row for it', async () => {
    const { audit } = await typedStop('SAME', [LEDGERS[0]], 0);
    expect(audit.logEntityChange.mock.calls.filter(([l]) => l.tableName === 'acc_ledger_master')).toEqual([]);
  });

  it('a STATUS for a message of another company (or none) changes nothing', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]), $executeRaw: jest.fn() };
    const events = new WaEventsService({} as never, {} as never, {} as never, {} as never, {} as never);
    await expect(
      events.apply(tx as never, conn, {
        id: 1, kind: 'STATUS', clientRef: '01a1e9ef-bb41-7016-a8b9-ac751d576673', wamid: 'w', status: 'READ', at: null,
        metaErrorCode: null, metaErrorTitle: null, reply: null, fromPhone: null, detail: null,
      }),
    ).resolves.toBe(false);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('a STATUS moves the row by rank only (READ, then a late DELIVERED keeps READ)', async () => {
    let row = { wml_id: 'w', wml_acc_year: '2026-2027', wml_status: 'SENT', wml_sent_on: new Date(), wml_delivered_on: null, wml_read_on: null, wml_failed_on: null, wml_error_code: null, wml_meta_error_code: null, wml_error_text: null, wml_party_id: null, wml_party_name: null } as Record<string, unknown>;
    const tx = {
      $queryRaw: jest.fn(async () => [row]),
      $executeRaw: jest.fn(async (_s: string[], status: string, _sent: Date, delivered: Date, read: Date) => {
        row = { ...row, wml_status: status, wml_delivered_on: delivered, wml_read_on: read };
        return 1;
      }),
    };
    const events = new WaEventsService({} as never, {} as never, {} as never, {} as never, {} as never);
    const ev = (status: string, at: string) => ({ id: 1, kind: 'STATUS', clientRef: '01a1e9ef-bb41-7016-a8b9-ac751d576673', wamid: 'w', status, at, metaErrorCode: null, metaErrorTitle: null, reply: null, fromPhone: null, detail: null });
    await events.apply(tx as never, conn, ev('READ', '2026-11-17T10:00:20Z'));
    await events.apply(tx as never, conn, ev('DELIVERED', '2026-11-17T10:00:10Z'));
    await events.apply(tx as never, conn, ev('DELIVERED', '2026-11-17T10:00:10Z'));
    expect(row.wml_status).toBe('READ');
    expect(row.wml_delivered_on).toEqual(new Date('2026-11-17T10:00:10Z'));
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('S3: a row still SENDING (an unconfirmed send) that an event settles is handed back for its status step', async () => {
    const base = { wml_id: 'w1', wml_acc_year: '2026-2027', wml_sent_on: null, wml_delivered_on: null, wml_read_on: null, wml_failed_on: null, wml_error_code: null, wml_meta_error_code: null, wml_error_text: null, wml_party_id: null, wml_party_name: null };
    const ev = (status: string) => ({ id: 1, kind: 'STATUS', clientRef: '01a1e9ef-bb41-7016-a8b9-ac751d576673', wamid: 'w', status, at: '2026-11-17T10:00:10Z', metaErrorCode: status === 'FAILED' ? 131026 : null, metaErrorTitle: null, reply: null, fromPhone: null, detail: null });
    const events = new WaEventsService({} as never, {} as never, {} as never, {} as never, {} as never);
    const settled: unknown[] = [];
    const sending = { $queryRaw: jest.fn(async () => [{ ...base, wml_status: 'SENDING' }]), $executeRaw: jest.fn(async () => 1) };
    await events.apply(sending as never, conn, ev('DELIVERED'), settled as never);
    expect(settled).toEqual([{ wmlId: 'w1', accYear: '2026-2027', result: 'SENT' }]);
    const failing = { $queryRaw: jest.fn(async () => [{ ...base, wml_status: 'SENDING' }]), $executeRaw: jest.fn(async () => 1) };
    await events.apply(failing as never, conn, ev('FAILED'), settled as never);
    expect(settled[1]).toEqual({ wmlId: 'w1', accYear: '2026-2027', result: 'FAILED' });
    // a SENT row going DELIVERED filed its step on the send path already
    const sent = { $queryRaw: jest.fn(async () => [{ ...base, wml_status: 'SENT' }]), $executeRaw: jest.fn(async () => 1) };
    await events.apply(sent as never, conn, ev('DELIVERED'), settled as never);
    expect(settled).toHaveLength(2);
  });
});
