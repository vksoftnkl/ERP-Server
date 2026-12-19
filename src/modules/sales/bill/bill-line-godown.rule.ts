import type { Prisma } from '@prisma/client';
import type { SalesRefusal } from '../posting/types/posting.types';
import { SaleBillErrorCode } from './types/sale-bill-error-codes';

/**
 * Sales Bill rework R2, C8 (b) (addendum §5.2 S5): a bill line whose godown
 * belongs to ANOTHER branch is refused, one entry per line:
 * 422 SALE_BILL_GODOWN_NOT_IN_BRANCH, field sbiGodownId, line n,
 * params { godown, branch }.
 *
 * It runs on the draft save (create and edit, both paths of /bills/create), and
 * in the guard list /bills/validate, /bills/post and /bills/amend share. It does
 * NOT run on retender, void or cancel, so a POSTED bill that already holds such
 * a line is left as it is (owner answer 5, 19-12): only a draft or an edit of
 * it must fix the line. Dev on 18-12: 5 posted, 6 drafts (e.g. bil00054,
 * Coimbatore on Chennai's godown).
 *
 * A line with no godown keeps today's server default (no refusal here); a
 * godown id with no row is not this rule's to judge.
 */
export interface BillGodownLine {
  lineNo: number;
  godownId: string | null | undefined;
}

export interface BillGodownFact {
  gdlId: string;
  gdlName: string;
  gdlBranchId: string;
}

/** The pure half: the refusals for the lines, given the godowns and the bill's branch name. */
export function godownNotInBranchRefusals(
  branchId: string,
  branchName: string,
  lines: readonly BillGodownLine[],
  godowns: ReadonlyMap<string, BillGodownFact>,
): SalesRefusal[] {
  const refusals: SalesRefusal[] = [];
  // A line split over lots repeats its number: one refusal per line and godown.
  const seen = new Set<string>();
  for (const line of lines) {
    const godown = line.godownId ? godowns.get(line.godownId) : undefined;
    if (!godown || godown.gdlBranchId === branchId) {
      continue;
    }
    const key = `${line.lineNo}|${godown.gdlId}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    refusals.push({
      code: SaleBillErrorCode.GODOWN_NOT_IN_BRANCH,
      message: `Line ${line.lineNo}: ${godown.gdlName} is not a godown of ${branchName}.`,
      field: 'sbiGodownId',
      line: line.lineNo,
      params: { godown: godown.gdlName, branch: branchName },
    });
  }
  return refusals;
}

export type BillGodownReader = Pick<Prisma.TransactionClient, 'godownLocation' | 'branchMaster'>;

/** Reads the lines' godowns (and the branch name, only when one is foreign) and judges them. */
export async function billLineGodownRefusals(
  client: BillGodownReader,
  branchId: string,
  lines: readonly BillGodownLine[],
): Promise<SalesRefusal[]> {
  const ids = [...new Set(lines.map((l) => l.godownId).filter((g): g is string => !!g))];
  if (ids.length === 0) {
    return [];
  }
  const rows = await client.godownLocation.findMany({
    where: { gdlId: { in: ids } },
    select: { gdlId: true, gdlName: true, gdlBranchId: true },
  });
  if (rows.every((r) => r.gdlBranchId === branchId)) {
    return [];
  }
  const branch = await client.branchMaster.findFirst({
    where: { brId: branchId },
    select: { brName: true },
  });
  return godownNotInBranchRefusals(
    branchId,
    branch?.brName ?? 'this branch',
    lines,
    new Map(rows.map((r) => [r.gdlId, r])),
  );
}
