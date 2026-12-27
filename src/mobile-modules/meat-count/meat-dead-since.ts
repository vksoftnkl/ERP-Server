import { Prisma } from '@prisma/client';
import { throwConflict } from '../../common/utils/module-shared.utils';
import { MEAT_COUNT_CODES, type MeatCountError } from '../../modules/stocks/physical-stock-voucher/meat-sheet.service';
import { accYearOf } from '../../modules/till/till-dates';
import { istIso } from '../../modules/txn-date/business-day';
import type { MeatEntry } from './meat-entry';

type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

const DAYS_BACK = 7;

export interface DeadSince {
  id: string;
  itemId: string;
  godownId: string;
  birds: number;
  at: Date;
}

/**
 * The dead birds written off (posted, with a number of birds) since the last count of that bird in that godown, at most 7 days
 * back, oldest first. The ones saved with a count carry the count's own time: they are not "since" it.
 */
export async function deadSinceCount(client: Client, s: { companyId: string; branchId: string }, birds: readonly string[], now: Date, godownId?: string): Promise<DeadSince[]> {
  if (!birds.length) return [];
  const from = new Date(now.getTime() - DAYS_BACK * 86_400_000);
  const years = [...new Set([from, now].map((d) => accYearOf(istIso(d).slice(0, 10))))];
  const voucher = (h: string, type: string) => {
    const a = Prisma.raw(h);
    return Prisma.sql`${a}.svh_company_id = ${s.companyId}::uuid AND ${a}.svh_branch_id = ${s.branchId}::uuid AND ${a}.svh_acc_year = ANY(${years}::bpchar[])
         AND ${a}.svh_voucher_type = ${type} AND ${a}.svh_status = 'POSTED' AND NOT ${a}.svh_is_deleted`;
  };
  return client.$queryRaw<DeadSince[]>`
    WITH dead AS MATERIALIZED (
      SELECT h.svh_id AS id, i.svi_item_id AS item, i.svi_godown_id AS godown, h.svh_doc_datetime AS at, SUM(i.svi_count)::int AS birds
        FROM stock.stock_voucher h
        JOIN stock.stock_voucher_item i ON i.svi_voucher_id = h.svh_id AND i.svi_acc_year = h.svh_acc_year AND NOT i.svi_is_deleted
         AND i.svi_item_id = ANY(${[...birds]}::uuid[]) AND i.svi_count > 0 AND i.svi_bucket = 'SALEABLE'
         ${godownId ? Prisma.sql`AND i.svi_godown_id = ${godownId}::uuid` : Prisma.empty}
       WHERE ${voucher('h', 'DAMAGE')} AND h.svh_doc_datetime > ${from}::timestamptz
       GROUP BY 1, 2, 3, 4)
    SELECT d.id AS "id", d.item AS "itemId", d.godown AS "godownId", d.birds AS "birds", d.at AS "at"
      FROM dead d
     WHERE NOT EXISTS (
             SELECT 1
               FROM stock.stock_voucher c
               JOIN stock.stock_voucher_item ci ON ci.svi_voucher_id = c.svh_id AND ci.svi_acc_year = c.svh_acc_year AND NOT ci.svi_is_deleted
                AND ci.svi_item_id = d.item AND ci.svi_godown_id = d.godown AND ci.svi_counted_qty IS NOT NULL
              WHERE ${voucher('c', 'PHYSICAL')} AND c.svh_doc_datetime >= d.at)
     ORDER BY d.at, d.id`;
}

/** Asked per dead-birds entry of a count: they may be the ones Mortality already took out of the stock. */
export async function requireNoDeadAgain(client: Client, s: { companyId: string; branchId: string }, godownId: string, entries: readonly MeatEntry[], at: Date): Promise<void> {
  const known = await deadSinceCount(client, s, entries.map((e) => e.item.itemId), at, godownId);
  const again = entries.flatMap((e): Array<MeatCountError & { birds: number }> => {
    const mine = known.filter((d) => d.itemId === e.item.itemId);
    if (!mine.length) return [];
    const birds = mine.reduce((n, d) => n + d.birds, 0);
    const time = clock(mine[mine.length - 1].at);
    return [
      {
        field: e.field,
        code: MEAT_COUNT_CODES.DEAD_ALREADY_ENTERED,
        confirmable: true,
        // on the error itself: the wording "1 dead bird" is picked by it
        birds,
        message:
          birds === 1
            ? `${e.item.itemName}: 1 dead bird is already entered at ${time}. Is this another one?`
            : `${e.item.itemName}: ${birds} dead birds are already entered, the last at ${time}. Are these other ones?`,
        params: { item: e.item.itemName, birds: String(birds), time },
      },
    ];
  });
  if (again.length) throwConflict<MeatCountError & { birds: number }>('Dead birds already entered', again);
}

/** '11:40 AM' on the shop's clock. */
function clock(at: Date): string {
  const [h, m] = istIso(at).slice(11, 16).split(':');
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`;
}
