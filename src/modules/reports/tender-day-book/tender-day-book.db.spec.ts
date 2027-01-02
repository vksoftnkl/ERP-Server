import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { labelledMoneyLinesSql } from './tender-day-book.sql';

/**
 * The labelling on the real tables: one ZT company with its own tenders and vouchers, written in ONE transaction and
 * rolled back. Nothing stays. Run by hand:
 *   TENDER_BOOK_DB=1 npx jest tender-day-book.db
 */
const describeDb = process.env.TENDER_BOOK_DB === '1' ? describe : describe.skip;

class RollBack extends Error {}
const YEAR = '2026-2027';
const DAY = '2027-01-01';

describeDb('Day Book by tender on the database (rolled back)', () => {
  const prisma = new PrismaClient();
  const [comp, branch] = [randomUUID(), randomUUID()];
  const [clearing, bank, cash] = [randomUUID(), randomUUID(), randomUUID()];
  const party = randomUUID();
  const upi = { id: randomUUID(), type: 3, ledger: clearing, settles: bank as string | null };
  const upi2 = { ...upi, id: randomUUID() };
  const bankT = { id: randomUUID(), type: 6, ledger: bank, settles: null as string | null };
  const cashT = { id: randomUUID(), type: 1, ledger: cash, settles: null as string | null };
  const names = new Map<string, string>([
    [upi.id, 'UPI'],
    [upi2.id, 'UPI 2'],
    [bankT.id, 'BANK'],
    [cashT.id, 'CASH'],
    [clearing, 'clearing'],
    [bank, 'bank'],
    [cash, 'cash'],
  ]);
  let tx: Prisma.TransactionClient;
  let undo: () => void = () => undefined;
  let done: Promise<unknown>;
  let no = 0;
  const vids = new Map<string, string>();
  const read = new Map<string, string[]>();

  /** One real row copied with `change`; generated columns are left to the table. */
  async function copyRow(table: string, change: Record<string, unknown>, where = 'true') {
    const [{ cols }] = await tx.$queryRaw<{ cols: string }[]>`
      SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) AS cols FROM pg_attribute
       WHERE attrelid = ${table}::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`;
    const added = await tx.$executeRawUnsafe(
      `INSERT INTO ${table} (${cols})
       SELECT ${cols} FROM (SELECT (jsonb_populate_record(NULL::${table}, to_jsonb(x) || $1::jsonb)).*
                              FROM (SELECT * FROM ${table} WHERE ${where} LIMIT 1) x) y`,
      JSON.stringify(change),
    );
    if (added !== 1) throw new Error(`no row to copy in ${table}: ${where}`);
  }

  beforeAll(async () => {
    await new Promise<void>((ready, failed) => {
      done = prisma
        .$transaction(
          async (t) => {
            tx = t;
            ready();
            await new Promise<void>((_, stop) => (undo = () => stop(new RollBack())));
          },
          { maxWait: 10_000, timeout: 120_000 },
        )
        .catch((e: unknown) => {
          if (!(e instanceof RollBack)) failed(e as Error);
        });
    });
    await copyRow('public.companys', {
      comp_id: comp, comp_name: `ZT-TDB ${comp}`, comp_code: comp.slice(0, 8), comp_gstin_no: null,
    });
    await copyRow('public.branch_master', {
      br_id: branch, br_comp_id: comp, br_name: 'ZT A', br_code: branch.slice(0, 8), br_is_default: false,
    });
    for (const [id, type] of [[clearing, 'GENERAL'], [bank, 'BANK'], [cash, 'CASH'], [party, 'PARTY']]) {
      await copyRow(
        'accounts.acc_ledger_master',
        {
          led_id: id, led_name: `ZT ${id}`, led_tally_guid: null, led_tally_master_id: null,
          led_tally_name: null,
        },
        `led_ledger_type = '${type}'`,
      );
    }
    for (const t of [upi, upi2, bankT, cashT]) {
      await copyRow(
        'accounts.acc_tender_master',
        {
          tnd_id: t.id, tnd_company_id: comp, tnd_branch_id: null, tnd_name: names.get(t.id),
          tnd_short_name: t.id.slice(0, 8), tnd_ledger_id: t.ledger,
          tnd_settlement_ledger_id: t.settles, tnd_is_default: false, tnd_hotkey: null,
          tnd_is_deleted: false,
        },
        `tnd_type_id = ${t.type}`,
      );
    }

    await book('UPI and bank', [[clearing, 'DR', 100], [bank, 'DR', 18]], [[upi, 100], [bankT, 18]]);
    await book('UPI out of the bank', [[bank, 'CR', 40]], [[upi, 40]]);
    await book('surcharge', [[clearing, 'DR', 306]], [[upi, 300]]);
    await book('surcharge, two tenders', [[clearing, 'DR', 306]], [[upi, 100], [upi2, 200]]);
    await book('cash, short', [[cash, 'DR', 20]], [[cashT, 15]]);
    await book('UPI 0.00', [[clearing, 'DR', 50]], [[upi, 0]]);
    await book('bank 0.00', [[bank, 'DR', 50]], [[bankT, 0]]);
    await book('UPI 0.00 and 50.00', [[clearing, 'DR', 50]], [[upi, 0], [upi2, 50]]);
    await book('no row', [[clearing, 'CR', 7]], []);
    const asi = randomUUID();
    await copyRow('accounts.acc_settlement_import', {
      asi_id: asi, asi_company_id: comp, asi_branch_id: branch, asi_acc_year: YEAR,
      asi_tender_id: upi2.id, asi_bank_ledger_id: bank, asi_file_hash: asi, asi_payout_ref: null,
    });
    await book('settlement', [[clearing, 'CR', 100], [bank, 'DR', 98]], [], {
      avh_src_doc_type: 'TENDER_SETTLEMENT',
      avh_src_doc_id: asi,
    });

    const sql = labelledMoneyLinesSql({
      companyId: comp, accYear: YEAR, branchId: null, upTo: DAY, from: DAY, sessionId: null,
    });
    const found = await tx.$queryRaw<
      {
        voucher_id: string;
        ledger_id: string;
        ledger_type: string;
        tender_id: string | null;
        side: string;
        amount: Prisma.Decimal;
      }[]
    >`${sql}`;
    for (const l of found) {
      const text = [names.get(l.ledger_id), l.ledger_type, l.side];
      text.push(l.tender_id ? names.get(l.tender_id) : 'none', l.amount.toFixed(2));
      read.set(l.voucher_id, [...(read.get(l.voucher_id) ?? []), text.join(' ')]);
    }
  }, 120_000);

  afterAll(async () => {
    undo();
    await done;
    await prisma.$disconnect();
  });

  type Leg = [ledger: string, side: 'DR' | 'CR', amount: number];
  type Row = [tender: typeof upi, amount: number];

  /** A voucher with its legs and tender rows. */
  async function book(name: string, legs: Leg[], rows: Row[], head: Record<string, unknown> = {}) {
    const [vid, src] = [randomUUID(), randomUUID()];
    no += 1;
    await copyRow(
      'accounts.acc_voucher_header',
      {
        avh_voucher_id: vid, avh_company_id: comp, avh_branch_id: branch, avh_acc_year: YEAR,
        avh_voucher_date: DAY, avh_voucher_no: no, avh_voucher_slno: no, avh_voucher_refno: `zt${no}`,
        avh_voucher_status: 'DRAFT', avh_src_doc_type: 'SALE_BILL', avh_src_doc_id: src,
        avh_doc_refno: null, avh_client_uuid: null, avh_session_id: null,
        avh_reversal_voucher_id: null, avh_reversal_acc_year: null, avh_is_deleted: false,
        avh_total_debit: 0, avh_total_credit: 0, ...head,
      },
      `avh_acc_year = '${YEAR}' AND avh_src_doc_type = 'SALE_BILL' AND avh_voucher_status = 'POSTED'`,
    );
    // a party leg makes it balance: a voucher is POSTED only so
    const net = legs.reduce((n, [, side, amount]) => n + (side === 'DR' ? amount : -amount), 0);
    const all: Leg[] = [...legs, [party, net > 0 ? 'CR' : 'DR', Math.abs(net)]];
    for (const [i, [ledger, side, amount]] of all.entries()) {
      await copyRow(
        'accounts.acc_vouchers',
        {
          av_id: randomUUID(), av_voucher_id: vid, av_acc_year: YEAR, av_row_no: i + 1,
          av_ledger_id: ledger, av_dr_cr: side, av_amount: amount, av_is_deleted: false,
        },
        `av_acc_year = '${YEAR}' AND av_dr_cr = '${side}' AND av_role IS NULL AND av_doc_id IS NULL`,
      );
    }
    await tx.$executeRaw`UPDATE accounts.acc_voucher_header SET avh_voucher_status = 'POSTED'
       WHERE avh_voucher_id = ${vid}::uuid AND avh_acc_year = ${YEAR}::char(9)`;
    for (const [t, amount] of rows) {
      await copyRow(
        'accounts.acc_tender_detail',
        {
          td_id: randomUUID(), td_company_id: comp, td_branch_id: branch, td_acc_year: YEAR,
          td_src_doc_type: 'SALE_BILL', td_src_doc_id: src, td_voucher_id: null, td_replaces_id: null,
          td_tender_id: t.id, td_tender_type_id: t.type, td_tender_ledger_id: t.ledger,
          td_settle_ledger_id: t.settles, td_amount: amount, td_surcharge_amt: 0, td_total_amt: amount,
          td_received_amt: 0, td_change_amt: 0, td_dr_cr: legs[0][1], td_is_deleted: false,
        },
        `td_acc_year = '${YEAR}' AND td_tender_type_id = ${t.type} AND td_src_doc_type = 'SALE_BILL' AND NOT td_is_deleted`,
      );
    }
    vids.set(name, vid);
  }

  /** The lines the report makes of a voucher. */
  const lines = (name: string) => read.get(vids.get(name)!)?.sort() ?? [];

  it('a bill paid half by UPI and half into the bank: the UPI row labels clearing only', () => {
    expect(lines('UPI and bank')).toEqual([
      'bank BANK DR BANK 18.00',
      'clearing CLEARING DR UPI 100.00',
    ]);
  });

  it('UPI money paid straight out of the bank: no clearing leg, so the UPI row labels the bank', () => {
    expect(lines('UPI out of the bank')).toEqual(['bank BANK CR UPI 40.00']);
  });

  it('a surcharge on a clearing leg goes with its tenders, in proportion', () => {
    expect(lines('surcharge')).toEqual(['clearing CLEARING DR UPI 306.00']);
    expect(lines('surcharge, two tenders')).toEqual([
      'clearing CLEARING DR UPI 102.00',
      'clearing CLEARING DR UPI 2 204.00',
    ]);
  });

  it('a cash leg its rows do not fill keeps the rest with no tender', () => {
    expect(lines('cash, short')).toEqual(['cash CASH DR CASH 15.00', 'cash CASH DR none 5.00']);
  });

  it('rows of 0.00 only: no divide by zero, and the whole leg stays with no tender', () => {
    expect(lines('UPI 0.00')).toEqual(['clearing CLEARING DR none 50.00']);
    expect(lines('bank 0.00')).toEqual(['bank BANK DR none 50.00']);
    // beside a row with money it changes nothing
    expect(lines('UPI 0.00 and 50.00')).toEqual(['clearing CLEARING DR UPI 2 50.00']);
  });

  it('a clearing leg with no tender row at all stays, with no tender', () => {
    expect(lines('no row')).toEqual(['clearing CLEARING CR none 7.00']);
  });

  it('a settlement: out of clearing under the statement’s tender, the bank leg with none', () => {
    expect(lines('settlement')).toEqual([
      'bank BANK DR none 98.00',
      'clearing CLEARING CR UPI 2 100.00',
    ]);
  });
});
