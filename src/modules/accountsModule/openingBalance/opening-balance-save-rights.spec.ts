import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OpeningBalanceService } from './opening-balance.service';
import { BillWiseService } from './bill-wise.service';
import {
  missingSaveRights,
  openingBillEffect,
  openingRowEffect,
  tallyEffect,
} from './opening-balance.rights';
import type { SaveOpeningBalanceDto } from './dto/save-opening-balance.dto';
import type { SaveOpeningBillsDto } from './dto/save-opening-bill.dto';
import * as guards from './opening-balance.guards';

/**
 * Owner 12-12: the Opening Balances (menu 55) save rights follow what a save actually DOES to the stored set —
 * Create to add, Edit to change a saved row, Delete to remove one (absent under replace:true, or sent with 0); an
 * unchanged echo and replace:true on their own need nothing; a save that does nothing needs Create or Edit.
 * Judged inside the transaction, after the stored rows are read and before the date check or any write.
 */

jest.mock('./opening-balance.guards', () => ({
  ...jest.requireActual('./opening-balance.guards'),
  loadVisibleLedgers: jest.fn(),
  openingDateRefusals: jest.fn(),
  staleLaterYears: jest.fn(),
  countBillsByOpening: jest.fn(),
}));
jest.mock('../reconcile/books-reconcile.guard', () => ({ assertBooksReconcile: jest.fn().mockResolvedValue(undefined) }));
jest.mock('src/modules/purchase/common/purchase-unknown-supplier', () => ({
  assertNotUnknownSupplier: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./ledger-roles', () => ({ resolveOpeningDifferenceLedger: jest.fn().mockResolvedValue(null) }));
jest.mock('../ledgerRole/ledger-map.helper', () => ({ resolveRoleLedger: jest.fn().mockResolvedValue(null) }));

const D = (v: number | string) => new Prisma.Decimal(v);
const USER = '019e0000-0000-7000-8000-000000000001';
const CO = '019e0000-0000-7000-8000-0000000000c0';
const BR = '019e0000-0000-7000-8000-0000000000b0';
const YEAR = '2026-2027';
const LED_A = '019e0000-0000-7000-8000-00000000000a';
const LED_B = '019e0000-0000-7000-8000-00000000000b';
const LED_C = '019e0000-0000-7000-8000-00000000000c';
const PARTY = '019e0000-0000-7000-8000-0000000000aa';

type Rights = { view?: boolean; create?: boolean; edit?: boolean; delete?: boolean };
/** One user_menus row as loadRights reads it; null = no row at all. */
const rightsRow = (r: Rights | null) =>
  r === null
    ? []
    : [
        {
          um_can_view: r.view ?? true,
          um_can_create: r.create ?? false,
          um_can_edit: r.edit ?? false,
          um_can_delete: r.delete ?? false,
          um_can_print: false,
          um_can_export: false,
          um_can_post: false,
          um_can_cancel: false,
          um_can_amend: false,
          um_can_override: false,
          um_can_retender: false,
        },
      ];

const CREATE_ONLY: Rights = { create: true };
const EDIT_ONLY: Rights = { edit: true };
const DELETE_ONLY: Rights = { delete: true };
const VIEW_ONLY: Rights = { view: true };

/** The 403's errors[].code list, or null when the save went through. */
async function refusedCodes(p: Promise<unknown>): Promise<string[] | null> {
  try {
    await p;
    return null;
  } catch (e) {
    if (!(e instanceof ForbiddenException)) {
      throw e;
    }
    const body = e.getResponse() as { errors: Array<{ code: string; field: string; message: string }> };
    body.errors.forEach((err) => expect(err.field).toBe('userId'));
    return body.errors.map((err) => err.code);
  }
}

const ledgerMap = new Map(
  [
    { ledId: LED_A, ledName: 'ZT CASH', nature: 'Assets', billWise: false },
    { ledId: LED_B, ledName: 'ZT CAPITAL', nature: 'Liabilities', billWise: false },
    { ledId: LED_C, ledName: 'ZT BANK', nature: 'Assets', billWise: false },
    { ledId: PARTY, ledName: 'ZT DEBTOR', nature: 'Assets', billWise: true },
  ].map((l) => [
    l.ledId,
    {
      ledId: l.ledId,
      ledName: l.ledName,
      ledCompanyId: CO,
      ledIsBillByBill: l.billWise,
      groupName: l.nature,
      groupNature: l.nature,
    },
  ]),
);

beforeEach(() => {
  jest.clearAllMocks();
  (guards.loadVisibleLedgers as jest.Mock).mockResolvedValue(ledgerMap);
  (guards.openingDateRefusals as jest.Mock).mockResolvedValue({ booksBegin: '2026-04-01', refusals: [] });
  (guards.staleLaterYears as jest.Mock).mockResolvedValue([]);
  (guards.countBillsByOpening as jest.Mock).mockResolvedValue(new Map());
});

// ─── The pure rules ─────────────────────────────────────────────────────────

describe('missingSaveRights (owner 12-12)', () => {
  const r = (x: Rights) => ({ create: !!x.create, edit: !!x.edit, delete: !!x.delete });
  it('needs each right on its own, in the order Create, Edit, Delete', () => {
    expect(missingSaveRights(r({}), { adds: 1, changes: 1, removes: 1 })).toEqual(['create', 'edit', 'delete']);
    expect(missingSaveRights(r({ edit: true }), { adds: 1, changes: 1, removes: 1 })).toEqual(['create', 'delete']);
    expect(missingSaveRights(r({ create: true, edit: true, delete: true }), { adds: 1, changes: 1, removes: 1 })).toEqual([]);
  });
  it('never implies one right from another', () => {
    expect(missingSaveRights(r({ edit: true, delete: true }), { adds: 1, changes: 0, removes: 0 })).toEqual(['create']);
    expect(missingSaveRights(r({ create: true, delete: true }), { adds: 0, changes: 1, removes: 0 })).toEqual(['edit']);
    expect(missingSaveRights(r({ create: true, edit: true }), { adds: 0, changes: 0, removes: 1 })).toEqual(['delete']);
  });
  it('a save that does nothing needs Create OR Edit — refused as Edit without either', () => {
    const none = { adds: 0, changes: 0, removes: 0 };
    expect(missingSaveRights(r({ create: true }), none)).toEqual([]);
    expect(missingSaveRights(r({ edit: true }), none)).toEqual([]);
    expect(missingSaveRights(r({ delete: true }), none)).toEqual(['edit']);
    expect(missingSaveRights(r({}), none)).toEqual(['edit']);
  });
  it('a removal alone needs only Delete', () => {
    expect(missingSaveRights(r({ delete: true }), { adds: 0, changes: 0, removes: 2 })).toEqual([]);
  });
});

describe('openingRowEffect', () => {
  const stored = { opAmount: D('100.00'), opDrCr: 'D', opRemarks: 'old', opTenantId: null };
  it('classifies add / none / remove / same / change', () => {
    expect(openingRowEffect({ opAmount: 5, opDrCr: 'D' as never }, null, undefined)).toBe('ADD');
    expect(openingRowEffect({ opAmount: 0, opDrCr: 'D' as never }, null, undefined)).toBe('NONE');
    expect(openingRowEffect({ opAmount: 0, opDrCr: 'D' as never }, stored, undefined)).toBe('REMOVE');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'D' as never }, stored, undefined)).toBe('SAME');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'D' as never, opRemarks: ' old ' }, stored, null)).toBe('SAME');
    expect(openingRowEffect({ opAmount: 100.5, opDrCr: 'D' as never }, stored, undefined)).toBe('CHANGE');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'C' as never }, stored, undefined)).toBe('CHANGE');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'D' as never, opRemarks: 'new' }, stored, undefined)).toBe('CHANGE');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'D' as never, opRemarks: null }, stored, undefined)).toBe('CHANGE');
    expect(openingRowEffect({ opAmount: 100, opDrCr: 'D' as never }, stored, USER)).toBe('CHANGE');
  });
});

describe('openingBillEffect', () => {
  const open = {
    ablDocRefno: 'INV-1',
    ablDocDate: new Date('2026-01-10T00:00:00.000Z'),
    ablDueDate: new Date('2026-02-09T00:00:00.000Z'),
    ablCreditDays: 30,
    ablGraceDays: 0,
    ablDrCr: 'DR',
    ablBillAmount: D(500),
    ablNarration: null,
    ablAllocAmount: D(0),
    ablDiscAmount: D(0),
    ablWriteoffAmount: D(0),
  };
  const echo = {
    ablId: 'b1',
    ablDocRefno: 'INV-1',
    ablDocDate: '2026-01-10',
    ablDueDate: '2026-02-09',
    ablCreditDays: 30,
    ablGraceDays: 0,
    ablDrCr: 'DR',
    ablBillAmount: 500,
  } as never as SaveOpeningBillsDto['bills'][number];

  it('a bill without ablId adds; an unknown ablId does nothing (400 later)', () => {
    expect(openingBillEffect({ ...echo, ablId: undefined }, null)).toBe('ADD');
    expect(openingBillEffect(echo, null)).toBe('NONE');
  });
  it('an open bill: every written field counts, an omitted due date clears it', () => {
    expect(openingBillEffect(echo, open)).toBe('SAME');
    expect(openingBillEffect({ ...echo, ablBillAmount: 501 }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablDocRefno: 'INV-2' }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablDocDate: '2026-01-11' }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablDueDate: undefined }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablCreditDays: undefined }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablGraceDays: 3 }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablDrCr: 'CR' as never }, open)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablNarration: 'x' }, open)).toBe('CHANGE');
  });
  it('a frozen bill: only what is sent of due / days / narration (and a refused fixed-part change) counts', () => {
    const frozen = { ...open, ablAllocAmount: D(100) };
    expect(openingBillEffect({ ...echo, ablDueDate: undefined, ablCreditDays: undefined }, frozen)).toBe('SAME');
    expect(openingBillEffect({ ...echo, ablNarration: 'paid part' }, frozen)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablDueDate: '2026-03-01' }, frozen)).toBe('CHANGE');
    expect(openingBillEffect({ ...echo, ablBillAmount: 400 }, frozen)).toBe('CHANGE');
  });
  it('tallies adds, changes and removes', () => {
    expect(tallyEffect(['ADD', 'SAME', 'CHANGE', 'REMOVE', 'NONE', 'ADD'], 2)).toEqual({ adds: 2, changes: 1, removes: 3 });
  });
});

// ─── POST /opening-balances/create ──────────────────────────────────────────

const storedOpening = (opId: string, ledgerId: string, amount: number, drCr = 'D') => ({
  opId,
  opLedgerId: ledgerId,
  opAmount: D(amount),
  opDrCr: drCr,
  opSource: 'MANUAL',
  opIsStale: false,
  opStaleSince: null,
  opStaleReason: null,
  opRemarks: null,
  opTenantId: null,
});

function openingHarness(stored: ReturnType<typeof storedOpening>[], rights: Rights | null) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue(rightsRow(rights)),
    accOpeningBalance: {
      findMany: jest.fn().mockResolvedValue(stored),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({ opId: 'op-new' }),
    },
    accBillBalance: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
  const ctx = { getUserId: () => USER };
  const appSettings = {
    resolveEffective: jest.fn().mockResolvedValue([{ asdKey: 'accounts.cogs_mode', value: 'PERIODIC' }]),
  };
  const service = new OpeningBalanceService(prisma as never, ctx as never, appSettings as never, {} as never);
  const writes = () =>
    tx.accOpeningBalance.create.mock.calls.length +
    tx.accOpeningBalance.update.mock.calls.length +
    tx.accOpeningBalance.updateMany.mock.calls.length;
  return { service, tx, writes };
}

const obDto = (rows: Array<{ opLedgerId: string; opAmount: number; opDrCr?: string; opRemarks?: string | null }>, replace = true) =>
  ({
    opCompanyId: CO,
    opBranchId: null,
    opAccYear: YEAR,
    replace,
    rows: rows.map((r) => ({ opDrCr: 'D', ...r })),
  }) as never as SaveOpeningBalanceDto;

describe('POST /opening-balances/create — rights follow the effect (owner 12-12)', () => {
  it('Create-only adds to an empty year with replace:true → OK', async () => {
    const h = openingHarness([], CREATE_ONLY);
    const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }, { opLedgerId: LED_B, opAmount: 100, opDrCr: 'C' }]));
    expect(out.created).toBe(2);
    expect(h.tx.accOpeningBalance.create).toHaveBeenCalledTimes(2);
  });

  it('Create-only re-sends the saved rows unchanged plus a new one → OK, the echo is not written', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], CREATE_ONLY);
    const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }, { opLedgerId: LED_B, opAmount: 100, opDrCr: 'C' }]));
    expect(out).toMatchObject({ created: 1, updated: 0, deleted: 0 });
    expect(h.tx.accOpeningBalance.update).not.toHaveBeenCalled();
  });

  it('Create-only changes a saved amount → 403 OPB_RIGHT_EDIT, before the date check and any write', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], CREATE_ONLY);
    expect(await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 150 }])))).toEqual(['OPB_RIGHT_EDIT']);
    expect(h.writes()).toBe(0);
    expect(guards.openingDateRefusals).not.toHaveBeenCalled();
  });

  it('Create-only changes only a remark → 403 OPB_RIGHT_EDIT', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], CREATE_ONLY);
    expect(await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100, opRemarks: 'typed' }])))).toEqual([
      'OPB_RIGHT_EDIT',
    ]);
  });

  it('Edit-only changes a saved amount → OK', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], EDIT_ONLY);
    const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 150 }]));
    expect(out).toMatchObject({ created: 0, updated: 1 });
    expect(h.tx.accOpeningBalance.update).toHaveBeenCalledTimes(1);
  });

  it('Edit-only adds a row → 403 OPB_RIGHT_CREATE', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], EDIT_ONLY);
    expect(
      await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }, { opLedgerId: LED_B, opAmount: 100, opDrCr: 'C' }]))),
    ).toEqual(['OPB_RIGHT_CREATE']);
    expect(h.writes()).toBe(0);
  });

  it('removing a saved row by ABSENCE without Delete → 403 OPB_RIGHT_DELETE', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100), storedOpening('op-b', LED_B, 100, 'C')], {
      create: true,
      edit: true,
    });
    expect(await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }])))).toEqual(['OPB_RIGHT_DELETE']);
    expect(h.writes()).toBe(0);
  });

  it('removing a saved row by absence WITH Delete (Delete only) → OK, soft deleted', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100), storedOpening('op-b', LED_B, 100, 'C')], DELETE_ONLY);
    const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }]));
    expect(out.deleted).toBe(1);
    expect(h.tx.accOpeningBalance.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { opId: { in: ['op-b'] }, opAccYear: YEAR } }),
    );
  });

  it('a saved row sent with 0 without Delete → 403 OPB_RIGHT_DELETE; with Delete → OK, soft deleted', async () => {
    const refused = openingHarness([storedOpening('op-a', LED_A, 100)], { create: true, edit: true });
    expect(await refusedCodes(refused.service.save(obDto([{ opLedgerId: LED_A, opAmount: 0 }], false)))).toEqual([
      'OPB_RIGHT_DELETE',
    ]);
    expect(refused.writes()).toBe(0);

    const ok = openingHarness([storedOpening('op-a', LED_A, 100)], DELETE_ONLY);
    const out = await ok.service.save(obDto([{ opLedgerId: LED_A, opAmount: 0 }], false));
    expect(out.skippedZero).toBe(1);
    expect(ok.tx.accOpeningBalance.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ opIsDeleted: true }) }),
    );
  });

  it('an absent row that still has opening bills is retained, not removed — no Delete needed', async () => {
    const h = openingHarness([storedOpening('op-p', PARTY, 500)], CREATE_ONLY);
    (guards.countBillsByOpening as jest.Mock).mockResolvedValue(new Map([['op-p', 2]]));
    const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }]));
    expect(out.deleted).toBe(0);
    expect(out.retainedWithBills).toEqual([{ opId: 'op-p', ledId: PARTY, ledName: 'ZT DEBTOR', billCount: 2 }]);
  });

  it('replace:true on its own (nothing added, changed or removed) needs Create or Edit — either will do', async () => {
    for (const rights of [CREATE_ONLY, EDIT_ONLY]) {
      const h = openingHarness([storedOpening('op-a', LED_A, 100)], rights);
      const out = await h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }]));
      expect(out).toMatchObject({ created: 0, updated: 0, deleted: 0, staledAccYears: [] });
      expect(h.writes()).toBe(0);
      expect(guards.staleLaterYears).not.toHaveBeenCalled();
    }
  });

  it('view-only → 403 on any save: a no-op as OPB_RIGHT_EDIT, an add as OPB_RIGHT_CREATE', async () => {
    const noop = openingHarness([storedOpening('op-a', LED_A, 100)], VIEW_ONLY);
    expect(await refusedCodes(noop.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }])))).toEqual(['OPB_RIGHT_EDIT']);
    const empty = openingHarness([], VIEW_ONLY);
    expect(await refusedCodes(empty.service.save(obDto([])))).toEqual(['OPB_RIGHT_EDIT']);
    const add = openingHarness([], VIEW_ONLY);
    expect(await refusedCodes(add.service.save(obDto([{ opLedgerId: LED_A, opAmount: 1 }])))).toEqual(['OPB_RIGHT_CREATE']);
  });

  it('a Delete-only user may not call a no-op save either (OPB_RIGHT_EDIT)', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100)], DELETE_ONLY);
    expect(await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 100 }])))).toEqual(['OPB_RIGHT_EDIT']);
  });

  it('no user_menus row → 403, and every missing right is listed in the order Create, Edit, Delete', async () => {
    const h = openingHarness([storedOpening('op-a', LED_A, 100), storedOpening('op-b', LED_B, 100, 'C')], null);
    expect(
      await refusedCodes(h.service.save(obDto([{ opLedgerId: LED_A, opAmount: 120 }, { opLedgerId: LED_C, opAmount: 20, opDrCr: 'C' }]))),
    ).toEqual(['OPB_RIGHT_CREATE', 'OPB_RIGHT_EDIT', 'OPB_RIGHT_DELETE']);
    expect(h.writes()).toBe(0);
  });
});

// ─── POST /opening-balances/bills ───────────────────────────────────────────

const storedBill = (ablId: string, refno: string, amount: number, extra: Partial<Record<string, unknown>> = {}) => ({
  ablId,
  ablDocRefno: refno,
  ablDocDate: new Date('2026-01-10T00:00:00.000Z'),
  ablDueDate: null,
  ablCreditDays: 0,
  ablGraceDays: 0,
  ablDrCr: 'DR',
  ablBillAmount: D(amount),
  ablAllocAmount: D(0),
  ablDiscAmount: D(0),
  ablWriteoffAmount: D(0),
  ablPendingAmount: D(amount),
  ablStatus: 'OPEN',
  ablNarration: null,
  ...extra,
});
const echoBill = (b: ReturnType<typeof storedBill>) => ({
  ablId: b.ablId,
  ablDocRefno: b.ablDocRefno,
  ablDocDate: '2026-01-10',
  ablCreditDays: b.ablCreditDays,
  ablGraceDays: b.ablGraceDays,
  ablDrCr: b.ablDrCr,
  ablBillAmount: b.ablBillAmount.toNumber(),
});
const newBill = (refno: string, amount: number) => ({
  ablDocRefno: refno,
  ablDocDate: '2026-02-01',
  ablCreditDays: 0,
  ablGraceDays: 0,
  ablDrCr: 'DR',
  ablBillAmount: amount,
});

function billHarness(opening: { opId: string; amount: number } | null, stored: ReturnType<typeof storedBill>[], rights: Rights | null) {
  const openingRow = opening && {
    opId: opening.opId,
    opCompanyId: CO,
    opBranchId: BR,
    opLedgerId: PARTY,
    opAmount: D(opening.amount),
    opDrCr: 'D',
    opIsDeleted: false,
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue(rightsRow(rights)),
    accOpeningBalance: {
      findFirst: jest.fn().mockResolvedValue(openingRow),
      create: jest.fn().mockResolvedValue({ opId: 'op-new' }),
      update: jest.fn().mockResolvedValue({}),
    },
    accBillBalance: {
      findMany: jest.fn(({ where }: { where: { ablId?: { in: string[] } } }) =>
        Promise.resolve(where.ablId ? stored.filter((b) => where.ablId!.in.includes(b.ablId)) : stored),
      ),
      create: jest.fn().mockResolvedValue({ ablId: 'bill-new' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
  const ctx = { getUserId: () => USER };
  const txnDate = { checkPartyDate: jest.fn().mockReturnValue([]) };
  const service = new BillWiseService(prisma as never, ctx as never, txnDate as never);
  const writes = () =>
    tx.accOpeningBalance.create.mock.calls.length +
    tx.accOpeningBalance.update.mock.calls.length +
    tx.accBillBalance.create.mock.calls.length +
    tx.accBillBalance.update.mock.calls.length +
    tx.accBillBalance.updateMany.mock.calls.length;
  return { service, tx, writes };
}

const billsDto = (bills: unknown[], opId?: string, replace = true) =>
  ({ companyId: CO, branchId: BR, accYear: YEAR, partyId: PARTY, ...(opId ? { opId } : {}), bills, replace }) as never as SaveOpeningBillsDto;

describe('POST /opening-balances/bills — rights follow the effect (owner 12-12)', () => {
  const X = storedBill('bill-x', 'INV-X', 500);

  it("Create-only opens a party's first breakup with replace:true → OK", async () => {
    const h = billHarness(null, [], CREATE_ONLY);
    const out = await h.service.save(billsDto([newBill('INV-1', 100), newBill('INV-2', 50)]));
    expect(out.created).toBe(2);
    expect(h.tx.accOpeningBalance.create).toHaveBeenCalledTimes(1);
  });

  it('Create-only re-sends the saved bills unchanged plus a new one → OK, the echo is not written', async () => {
    const h = billHarness({ opId: 'op-p', amount: 500 }, [X], CREATE_ONLY);
    const out = await h.service.save(billsDto([echoBill(X), newBill('INV-Y', 50)], 'op-p'));
    expect(out).toMatchObject({ created: 1, updated: 0, deleted: 0 });
    expect(h.tx.accBillBalance.update).not.toHaveBeenCalled();
  });

  it('Create-only changes a saved bill → 403 OPB_RIGHT_EDIT, before the date check and any write', async () => {
    const h = billHarness({ opId: 'op-p', amount: 500 }, [X], CREATE_ONLY);
    expect(await refusedCodes(h.service.save(billsDto([{ ...echoBill(X), ablBillAmount: 600 }], 'op-p')))).toEqual([
      'OPB_RIGHT_EDIT',
    ]);
    expect(h.writes()).toBe(0);
    expect(guards.openingDateRefusals).not.toHaveBeenCalled();
  });

  it('Edit-only changes a saved bill → OK', async () => {
    const h = billHarness({ opId: 'op-p', amount: 500 }, [X], EDIT_ONLY);
    const out = await h.service.save(billsDto([{ ...echoBill(X), ablNarration: 'typed' }]));
    expect(out).toMatchObject({ created: 0, updated: 1 });
  });

  it('Edit-only adds a bill → 403 OPB_RIGHT_CREATE', async () => {
    const h = billHarness({ opId: 'op-p', amount: 500 }, [X], EDIT_ONLY);
    expect(await refusedCodes(h.service.save(billsDto([echoBill(X), newBill('INV-Y', 50)], 'op-p')))).toEqual([
      'OPB_RIGHT_CREATE',
    ]);
    expect(h.writes()).toBe(0);
  });

  it('removing a saved bill by absence without Delete → 403 OPB_RIGHT_DELETE; with Delete → OK', async () => {
    const Y = storedBill('bill-y', 'INV-Y', 100);
    const refused = billHarness({ opId: 'op-p', amount: 600 }, [X, Y], { create: true, edit: true });
    expect(await refusedCodes(refused.service.save(billsDto([echoBill(X)], 'op-p')))).toEqual(['OPB_RIGHT_DELETE']);
    expect(refused.writes()).toBe(0);

    const ok = billHarness({ opId: 'op-p', amount: 600 }, [X, Y], DELETE_ONLY);
    const out = await ok.service.save(billsDto([echoBill(X)], 'op-p'));
    expect(out.deleted).toBe(1);
    expect(ok.tx.accBillBalance.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ablId: { in: ['bill-y'] }, ablAccYear: YEAR } }),
    );
  });

  it('a breakup sent back wholly unchanged writes nothing (no figure rewrite, no stale) — Create or Edit will do', async () => {
    for (const rights of [CREATE_ONLY, EDIT_ONLY]) {
      const h = billHarness({ opId: 'op-p', amount: 500 }, [X], rights);
      const out = await h.service.save(billsDto([echoBill(X)], 'op-p'));
      expect(out).toMatchObject({ created: 0, updated: 0, deleted: 0, staledAccYears: [] });
      expect(h.writes()).toBe(0);
      expect(guards.staleLaterYears).not.toHaveBeenCalled();
    }
  });

  it('an unchanged breakup whose opening figure does not tie is still re-synced (as before)', async () => {
    const h = billHarness({ opId: 'op-p', amount: 450 }, [X], EDIT_ONLY);
    await h.service.save(billsDto([echoBill(X)], 'op-p'));
    expect(h.tx.accOpeningBalance.update).toHaveBeenCalledTimes(1);
  });

  it('a receipted bill: a narration change needs Edit; echoing it unchanged needs nothing', async () => {
    const F = storedBill('bill-f', 'INV-F', 500, { ablAllocAmount: D(100), ablPendingAmount: D(400), ablStatus: 'PARTIAL' });
    const refused = billHarness({ opId: 'op-p', amount: 500 }, [F], CREATE_ONLY);
    expect(await refusedCodes(refused.service.save(billsDto([{ ...echoBill(F), ablNarration: 'part paid' }], 'op-p')))).toEqual([
      'OPB_RIGHT_EDIT',
    ]);
    const ok = billHarness({ opId: 'op-p', amount: 500 }, [F], CREATE_ONLY);
    const out = await ok.service.save(billsDto([echoBill(F)], 'op-p'));
    expect(out.frozenUnchanged).toBe(1);
    expect(ok.writes()).toBe(0);
  });

  it('view-only → 403 (a no-op as OPB_RIGHT_EDIT, a first breakup as OPB_RIGHT_CREATE)', async () => {
    const noop = billHarness({ opId: 'op-p', amount: 500 }, [X], VIEW_ONLY);
    expect(await refusedCodes(noop.service.save(billsDto([echoBill(X)], 'op-p')))).toEqual(['OPB_RIGHT_EDIT']);
    const first = billHarness(null, [], VIEW_ONLY);
    expect(await refusedCodes(first.service.save(billsDto([newBill('INV-1', 10)])))).toEqual(['OPB_RIGHT_CREATE']);
    expect(first.writes()).toBe(0);
  });

  it('every missing right is listed: add + change + remove with no rights row', async () => {
    const Y = storedBill('bill-y', 'INV-Y', 100);
    const h = billHarness({ opId: 'op-p', amount: 600 }, [X, Y], null);
    expect(
      await refusedCodes(h.service.save(billsDto([{ ...echoBill(X), ablGraceDays: 5 }, newBill('INV-Z', 5)], 'op-p'))),
    ).toEqual(['OPB_RIGHT_CREATE', 'OPB_RIGHT_EDIT', 'OPB_RIGHT_DELETE']);
  });
});
