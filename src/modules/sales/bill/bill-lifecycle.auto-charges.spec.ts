import { BillLifecycleService } from './bill-lifecycle.service';

const REFUSAL = {
  code: 'SALE_BILL_CHARGE_CHANGED',
  message: 'Freight is now 50.00, not 40.00',
  field: 'cdAmount',
};
const BILL = { sbId: 'bill', sbAccYear: '2026-2027', sbStatus: 'DRAFT' };

/** postDraftInTx with every collaborator but the R3 check answering "fine". */
function postHarness() {
  const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
  const postRefusals = jest.fn(async () => [REFUSAL]);
  const loadParts = jest.fn(async () => ({ items: [] as object[], charges: [], tenders: [] }));
  const postCore = jest.fn(async () => 'POSTED');
  const runGuards = jest.fn(async () => undefined);
  Object.assign(svc, {
    salesContext: {
      resolve: jest.fn(async () => ({ rights: { post: true, override: false }, settings: {} })),
    },
    till: { resolveForMoney: jest.fn(async () => null) },
    bills: { loadParts },
    config: { get: jest.fn(() => undefined) },
    runGuards,
    autoCharges: { postRefusals },
    postCore,
  });
  const post = (bill: Record<string, unknown>, opts: Record<string, unknown> = {}) =>
    (
      svc as unknown as {
        postDraftInTx: (tx: unknown, b: unknown, o: unknown, n: Date) => Promise<unknown>;
      }
    ).postDraftInTx({}, { ...BILL, ...bill }, opts, new Date());
  return { post, postRefusals, postCore, runGuards, loadParts };
}

describe('BillLifecycleService — freight / loading / unloading (Sales Bill R3)', () => {
  it('a bare post of a stored draft refuses what the check refuses', async () => {
    const h = postHarness();

    await expect(h.post({ sbChargesStamped: true })).rejects.toMatchObject({
      status: 422,
      response: { errors: [{ code: 'SALE_BILL_CHARGE_CHANGED', field: 'cdAmount' }] },
    });
    expect(h.postCore).not.toHaveBeenCalled();
  });

  it('a post tells the tax check when the bill was made and when it reached this server', async () => {
    const h = postHarness();
    const made = new Date('2027-01-01T09:00:00Z');
    const arrived = new Date('2027-01-01T12:00:00Z');
    const bill = { sbSessionId: 'till-1', sbBillDatetime: made, sbCreatedOn: arrived };
    const told = () => (h.runGuards.mock.calls.at(-1) as unknown[])[4];

    await h.post(bill, { chargesChecked: true });
    expect(told()).toMatchObject({
      arrival: { sessionId: 'till-1', docTime: made, arrivedAt: arrived },
    });
    await h.post(bill, { chargesChecked: true, fromPhone: true });
    expect(told()).toMatchObject({ arrival: 'phone' });
  });

  it('does not check twice in save-and-post, nor a bill from before R3', async () => {
    const h = postHarness();

    await expect(h.post({ sbChargesStamped: true }, { chargesChecked: true })).resolves.toBe(
      'POSTED',
    );
    await expect(h.post({ sbChargesStamped: false })).resolves.toBe('POSTED');
    expect(h.postRefusals).not.toHaveBeenCalled();
  });

  it('nor a bill of a Sales Order or of a challan: no other bill can use its charges up (owner 23-12)', async () => {
    const h = postHarness();
    const checked = { chargesChecked: true };
    for (const type of ['SALES_ORDER', 'DELIVERY_CHALLAN']) {
      const head = { sbChargesStamped: true, sbSrcDocType: type, sbSrcDocId: 'doc' };
      await expect(h.post(head, checked)).resolves.toBe('POSTED');
      h.loadParts.mockResolvedValueOnce({
        items: [{ sbiSrcDocType: type, sbiSrcDocId: 'doc', sbiSrcItemId: 'line' }],
        charges: [],
        tenders: [],
      });
      await expect(h.post({ sbChargesStamped: true }, checked)).resolves.toBe('POSTED');
    }
    expect(h.postRefusals).not.toHaveBeenCalled();
    // Its bare post is judged like any draft's.
    await expect(
      h.post({ sbChargesStamped: true, sbSrcDocType: 'SALES_ORDER', sbSrcDocId: 'doc' }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('save-and-post tells the post its save has checked them', async () => {
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    const postDraftInTx = jest.fn(async () => null);
    Object.assign(svc, {
      bills: {
        prepareSave: jest.fn(),
        createBillInTx: jest.fn(async () => BILL),
        lockHeader: jest.fn(async () => BILL),
      },
      postDraftInTx,
    });

    await (svc as unknown as BillLifecycleService).saveAndPostInTx({} as never, {} as never);

    expect(postDraftInTx).toHaveBeenCalledWith(
      {},
      BILL,
      expect.objectContaining({ chargesChecked: true }),
      expect.any(Date),
    );
  });

  it('an amend tells its save that the bill was POSTED', async () => {
    const applySaveInTx = jest.fn(async () => {
      throw new Error('stop here');
    });
    const tx = {
      $queryRaw: jest.fn(async () => []),
      saleBillItem: { findMany: jest.fn(async () => []) },
      saleBill: { update: jest.fn(async () => BILL) },
      txnStatusLog: { findFirst: jest.fn(async () => null), create: jest.fn(async () => ({})) },
    };
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, {
      stock: { lockGoods: jest.fn() },
      coupons: { lock: jest.fn(async () => false) },
      couponGiving: { givenIds: jest.fn(async () => []), prepare: jest.fn(async () => false) },
      prisma: { $transaction: jest.fn(async (cb: (t: unknown) => unknown) => cb(tx)) },
      bills: {
        lockHeader: jest.fn(async () => ({ ...BILL, sbStatus: 'POSTED', sbRevisionNo: 1 })),
        getById: jest.fn(async () => ({})),
        applySaveInTx,
      },
      salesContext: {
        resolve: jest.fn(async () => ({
          actor: 'a',
          rights: { amend: true },
          settings: { allowPostedAmend: true },
        })),
      },
      assertUnwindable: jest.fn(),
      assertNumbersGone: jest.fn(),
      unwind: jest.fn(async () => ({ restateVoucherId: null })),
    });

    await expect(
      (svc as unknown as { amend: (d: unknown) => Promise<unknown> }).amend({
        sbId: 'bill',
        baseRevision: 1,
        editRemark: 'x',
        items: [],
      }),
    ).rejects.toThrow('stop here');

    expect((applySaveInTx.mock.calls[0] as unknown[])[5]).toMatchObject({ amend: true });
  });

  it('cancel locks the order of a challan named without its line, before anything is unwound', async () => {
    const DC = '01a1e000-0000-7000-8000-0000000000d1';
    const DC_LINE = '01a1e000-0000-7000-8000-0000000001a1';
    const ORDER = '01a1e000-0000-7000-8000-0000000005a1';
    const locked: unknown[] = [];
    const tx = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join('?');
        if (sql.includes('sdi_dc_id = ANY')) return [{ sdi_id: DC_LINE }];
        if (sql.includes('AS head_so_id')) {
          return [{ line_so_id: null, soi_id: null, head_so_id: ORDER }];
        }
        if (sql.includes('FOR UPDATE OF h')) locked.push(values[0]);
        return [];
      }),
      saleBillItem: {
        findMany: jest.fn(async () => [
          { sbiSrcDocType: 'DELIVERY_CHALLAN', sbiSrcDocId: DC, sbiSrcItemId: null },
        ]),
      },
    };
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, {
      stock: { lockGoods: jest.fn() },
      coupons: { lock: jest.fn(async () => false) },
      couponGiving: { givenIds: jest.fn(async () => []), prepare: jest.fn(async () => false) },
      assertUnwindable: jest.fn(),
      assertNumbersGone: jest.fn(),
      unwind: jest.fn(async () => {
        throw new Error('unwinding');
      }),
    });

    await expect(
      (svc as unknown as BillLifecycleService).cancelIn(
        tx as never,
        { ...BILL, sbSrcDocType: 'DELIVERY_CHALLAN', sbSrcDocId: DC } as never,
        {} as never,
        'x',
        new Date(),
      ),
    ).rejects.toThrow('unwinding');

    expect(locked).toEqual([[ORDER]]);
  });

  it('proposes an order charge with its role, but not freight / loading / unloading (owner 23-12)', async () => {
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, {
      prisma: { $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb({})) },
      chargeCarry: {
        propose: jest.fn(async () => [
          {
            srcChargeId: 'cd',
            srcAccYear: '2026-2027',
            chargeId: 'chg',
            chargeName: 'Freight',
            role: 'FREIGHT',
            amount: 100,
            alreadyCarried: 0,
            proposed: 40,
            basis: 'PRORATA',
            completesOrder: false,
          },
          ...['LOADING', 'UNLOADING', 'CASH_DISC'].map((role) => ({
            srcChargeId: `cd-${role}`,
            srcAccYear: '2026-2027',
            chargeId: 'chg',
            chargeName: role,
            role,
            amount: 100,
            alreadyCarried: 0,
            proposed: 40,
            basis: 'PRORATA',
            completesOrder: false,
          })),
        ]),
      },
    });
    const out = await (
      svc as unknown as { proposals: (s: unknown, c: unknown) => Promise<{ charges: unknown }> }
    ).proposals(
      { srcDocType: 'SALES_ORDER', srcDocId: 'o', srcDocYear: '2026-2027', items: [], tenders: [] },
      { settings: {} },
    );

    // The bill takes the three from the order LINES' rates (/bills/auto-charges).
    expect(out.charges).toEqual([
      {
        cdSrcCdId: 'cd-CASH_DISC',
        cdSrcAccYear: '2026-2027',
        cdChgId: 'chg',
        chgName: 'CASH_DISC',
        cdRole: 'CASH_DISC',
        orderId: 'o',
        orderRefno: null,
        orderAmount: 100,
        carriedSoFar: 0,
        proposed: 40,
        basis: 'PRORATA',
        isFinalBill: false,
      },
    ]);
  });
});
