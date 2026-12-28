import { Prisma } from '@prisma/client';
import { RIGHT_COLUMN, type MenuRight, type MenuRights } from '../../../../common/posting/rights';
import { throwForbidden } from '../../../../common/utils/module-shared.utils';
import type { PrismaService } from '../../../../database/prisma/prisma.service';
import { readDayCutoff } from '../../../txn-date/business-day';
import { daysOf } from './meat-day.rules';
import { birdPairsSql, birdsSql, type BirdPair, type MeatDayScope } from './meat-day.sql';
import { MEAT_DAY_MAX_DAYS, type MeatDayItem, type MeatDayPayload } from './types/meat-day.types';

/**
 * What the Meat Day Report (menu 327) and the Test Average (menu 334) read and refuse in the same way: the branch with its
 * business day, the bird with the ones made from it, the period, one read-only snapshot. Each report gives its own codes.
 */
export type ReportDb = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
export type BirdRow = MeatDayItem & { minKg: Dec | null; maxKg: Dec | null };

export type ReportRefusal = 'RANGE_REVERSED' | 'RANGE_TOO_LONG' | 'BRANCH_NOT_IN_COMPANY' | 'NO_BIRD';
/** Throws the report's own 422. */
export type Refuse = (why: ReportRefusal, field: string, message: string) => never;

export interface ReportBranch extends MeatDayScope {
  companyName: string | null;
  branchName: string | null;
  /** The day cut-off, 'HH:MM'. */
  dayStart: string;
  nowUs: number;
}

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 } as const;

export function readOnlySnapshot<T>(prisma: PrismaService, work: (db: ReportDb) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    // the lists differ from call to call: a generic plan after five runs is seconds, not milliseconds
    await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
    await tx.$executeRaw`SET LOCAL jit = off`;
    // three months of bills are sorted in memory, not on disk
    await tx.$executeRaw`SET LOCAL work_mem = '64MB'`;
    return work(tx);
  }, TX_OPTIONS);
}

/** The branch with its day cut-off, or the refusal. A deleted branch is no branch of the company. */
export async function branchOf(db: ReportDb, q: MeatDayScope, refuse: Refuse): Promise<ReportBranch> {
  const [row] = await db.$queryRaw<{ branchName: string; companyName: string; nowUs: bigint }[]>`
      SELECT b.br_name AS "branchName", c.comp_name AS "companyName", (EXTRACT(EPOCH FROM now()) * 1000000)::bigint AS "nowUs"
        FROM public.branch_master b
        JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_id = ${q.branchId}::uuid AND b.br_comp_id = ${q.companyId}::uuid AND b.br_is_deleted IS NOT TRUE`;
  if (!row) return refuse('BRANCH_NOT_IN_COMPANY', 'branchId', 'That branch is not part of this company.');
  const scope = { companyId: q.companyId, branchId: q.branchId };
  return { ...scope, companyName: row.companyName, branchName: row.branchName, dayStart: await readDayCutoff(db, scope), nowUs: Number(row.nowUs) };
}

/** The birds one can pick: the ones made from another bird are inside that bird's report. */
export async function birdsToPick(db: ReportDb, q: MeatDayScope): Promise<BirdRow[]> {
  const { birds, parents } = await birdFamilies(db, q);
  return birds.filter((b) => !parents.has(b.itemId));
}

/** The bird asked for, else the first, with the live items made from it; or the refusal. */
export async function birdOf(db: ReportDb, q: MeatDayScope & { birdItemId?: string }, refuse: Refuse): Promise<{ bird: BirdRow; cutting: BirdRow[] }> {
  const { birds, parents } = await birdFamilies(db, q);
  // the cutting item is inside its bird's report: asked for, it answers that one
  const bird = birds.find((b) => (q.birdItemId ? b.itemId === rootOf(q.birdItemId, parents) : !parents.has(b.itemId)));
  if (!bird) {
    const message = q.birdItemId && birds.length ? 'This item is not set up as a live bird.' : 'No item is set up as a live bird.';
    return refuse('NO_BIRD', 'birdItemId', message);
  }
  return { bird, cutting: birds.filter((b) => b !== bird && rootOf(b.itemId, parents) === bird.itemId) };
}

async function birdFamilies(db: ReportDb, q: MeatDayScope): Promise<{ birds: BirdRow[]; parents: Map<string, string> }> {
  const birds = await db.$queryRaw<BirdRow[]>(birdsSql(q.companyId));
  const pairs = await db.$queryRaw<BirdPair[]>(birdPairsSql({ companyId: q.companyId, branchId: q.branchId }));
  return { birds, parents: parentsOf(birds, pairs) };
}

/** bird → the bird it is made from. Only birds of the company, no circle: a bird that would close one stays a bird of its own. */
function parentsOf(birds: readonly MeatDayItem[], pairs: readonly BirdPair[]): Map<string, string> {
  const known = new Set(birds.map((b) => b.itemId));
  const parents = new Map<string, string>();
  for (const { fromItemId, toItemId } of pairs) {
    if (!known.has(fromItemId) || !known.has(toItemId) || parents.has(toItemId) || rootOf(fromItemId, parents) === toItemId) continue;
    parents.set(toItemId, fromItemId);
  }
  return parents;
}

function rootOf(itemId: string, parents: ReadonlyMap<string, string>): string {
  let id = itemId;
  while (parents.has(id)) id = parents.get(id)!;
  return id;
}

export function checkRange(from: string, to: string, refuse: Refuse): void {
  if (from > to) refuse('RANGE_REVERSED', 'from', `${from} is after ${to}.`);
  if (daysOf(from, to) > MEAT_DAY_MAX_DAYS) refuse('RANGE_TOO_LONG', 'to', `The report covers ${MEAT_DAY_MAX_DAYS} days at most.`);
}

/** A second right on the row View already read, refused in the same shape. */
export function assertAlso(rights: MenuRights, right: MenuRight, of: { menuId: number; codePrefix: string; action: string }): void {
  if (rights[right]) return;
  const message = `This user may not ${of.action} (menu ${of.menuId}: ${RIGHT_COLUMN[right]} is not granted)`;
  throwForbidden(message, [{ field: 'userId', message, code: `${of.codePrefix}_RIGHT_${right.toUpperCase()}` }]);
}

export const nameOf = ({ itemId, name }: MeatDayItem): MeatDayItem => ({ itemId, name });

export const headOf = (p: ReportBranch): Pick<MeatDayPayload, 'company' | 'branch'> => ({
  company: { companyId: p.companyId, name: p.companyName },
  branch: { branchId: p.branchId, name: p.branchName },
});

export const dmyOf = (iso: string): string => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
