import { Prisma } from '@prisma/client';
import { throwConflict } from '../utils/module-shared.utils';
import { withFigures, type PartyRefusal } from './party-balance.service';

/**
 * Masters batch 2026-12-01, user decision 3 (SUP-G07, LED-E05): a GST No already on ANOTHER
 * supplier, customer or ledger of the same company is a warning, not a block. The save is
 * refused once with 409 PARTY_GSTIN_IN_USE, `confirmable: true`, naming the other parties;
 * the screen asks "Save anyway?" and re-posts with its `…GstinConfirmed: true` flag — the
 * item card's HSN pattern (ITEM_HSN_NOT_IN_LIST + item_hsn_confirmed).
 *
 * "Same company": a row of company C clashes with rows of C and shared rows; a shared row
 * (no company) is seen by every company, so it clashes with any row. The party's own other
 * role (a customer and a supplier on one ledger) has the same id and never counts.
 */
export const PARTY_GSTIN_IN_USE = 'PARTY_GSTIN_IN_USE';

export type GstinHolderKind = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER';

export interface GstinHolder {
  id: string;
  name: string;
  kind: GstinHolderKind;
  companyId: string | null;
}

type GstinClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

const KIND_WORD: Record<GstinHolderKind, string> = {
  SUPPLIER: 'supplier',
  CUSTOMER: 'customer',
  LEDGER: 'ledger',
};

/** Trimmed, upper case; '' = none. */
export function normalizeGstinForCompare(gstin: string | null | undefined): string {
  return (gstin ?? '').trim().toUpperCase();
}

/**
 * The live parties other than `excludeId` holding `gstin` within reach of `companyId`
 * (null = a shared row: every company). One entry per id: a supplier or customer is named
 * as such, not again as its ledger.
 */
export async function findGstinHolders(
  client: GstinClient,
  input: { gstin: string; companyId: string | null; excludeId?: string | null },
): Promise<GstinHolder[]> {
  const gstin = normalizeGstinForCompare(input.gstin);
  if (!gstin) {
    return [];
  }
  const rows = await client.$queryRaw<
    { id: string; name: string | null; kind: GstinHolderKind; company_id: string | null }[]
  >`
    SELECT x.id, x.name, x.kind, x.company_id
      FROM (
        SELECT s.sup_id AS id, s.sup_name AS name, 'SUPPLIER' AS kind, s.sup_company_id AS company_id, 1 AS pref
          FROM purchase.suppliers s
         WHERE s.sup_is_deleted = false AND upper(btrim(s.sup_gst_no)) = ${gstin}
        UNION ALL
        SELECT c.cus_id, c.cus_name, 'CUSTOMER', c.cus_company_id, 2
          FROM sales.customers c
         WHERE c.cus_is_deleted = false AND upper(btrim(c.cus_gst_no)) = ${gstin}
        UNION ALL
        SELECT l.led_id, l.led_name, 'LEDGER', l.led_company_id, 3
          FROM accounts.acc_ledger_master l
         WHERE l.led_is_deleted = false AND upper(btrim(l.led_gstin_no)) = ${gstin}
      ) x
     WHERE (${input.excludeId ?? null}::uuid IS NULL OR x.id <> ${input.excludeId ?? null}::uuid)
       AND (${input.companyId}::uuid IS NULL OR x.company_id IS NULL
            OR x.company_id = ${input.companyId}::uuid)
     ORDER BY x.pref, x.name`;
  const seen = new Set<string>();
  const out: GstinHolder[] = [];
  for (const row of rows) {
    if (typeof row.id !== 'string' || seen.has(row.id)) {
      continue;
    }
    seen.add(row.id);
    out.push({ id: row.id, name: row.name ?? '', kind: row.kind, companyId: row.company_id });
  }
  return out;
}

/** The 409 detail: the field, the code, the other parties, `confirmable: true`. */
export function gstinInUseRefusal(
  field: string,
  gstin: string,
  holders: readonly GstinHolder[],
): PartyRefusal & { confirmable: true; holders: GstinHolder[] } {
  const named = holders
    .slice(0, 3)
    .map((h) => `${KIND_WORD[h.kind]} "${h.name}"`)
    .join(', ');
  const more = holders.length > 3 ? ` and ${holders.length - 3} more` : '';
  const refusal = withFigures(
    {
      field,
      code: PARTY_GSTIN_IN_USE,
      message: `GSTIN ${gstin} is already on ${named}${more}. Send the confirm flag to save anyway.`,
    },
    `This GST No is already on ${named}${more}.`,
  );
  return { ...refusal, confirmable: true, holders: [...holders] };
}

/**
 * Refuses (409 PARTY_GSTIN_IN_USE) a GSTIN another party of the company holds, unless the
 * operator confirmed. The caller decides when to ask (a create, or a changed GSTIN / company).
 */
export async function assertGstinFree(
  client: GstinClient,
  input: {
    gstin: string | null | undefined;
    companyId: string | null;
    excludeId?: string | null;
    field: string;
    confirmed?: boolean;
  },
): Promise<void> {
  const gstin = normalizeGstinForCompare(input.gstin);
  if (!gstin || input.confirmed === true) {
    return;
  }
  const holders = await findGstinHolders(client, {
    gstin,
    companyId: input.companyId,
    excludeId: input.excludeId ?? null,
  });
  if (holders.length > 0) {
    throwConflict('GST No already used by another party', [
      gstinInUseRefusal(input.field, gstin, holders),
    ]);
  }
}

/**
 * Whether a save must ask: a create, or an update whose GSTIN (any case) or company
 * changes. An unchanged pair that is already doubled (dev data has some) is not asked
 * again on every address edit.
 */
export function gstinCheckNeeded(
  isCreate: boolean,
  next: { gstin: string | null | undefined; companyId: string | null },
  stored: { gstin: string | null | undefined; companyId: string | null } | null,
): boolean {
  if (!normalizeGstinForCompare(next.gstin)) {
    return false;
  }
  if (isCreate || !stored) {
    return true;
  }
  return (
    normalizeGstinForCompare(next.gstin) !== normalizeGstinForCompare(stored.gstin) ||
    (next.companyId ?? null) !== (stored.companyId ?? null)
  );
}
