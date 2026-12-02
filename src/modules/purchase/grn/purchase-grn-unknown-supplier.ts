import { Prisma } from '@prisma/client';
import { effectivePolicyLateral } from 'src/modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { PUR, purConflictMany, purRefuse, type PurErrorDetail } from '../common/purchase.errors';
import { loadPurchaseSettings } from '../common/purchase-settings';
import { sameId, unknownSupplier, unknownSupplierId, unknownSupplierLedgers, unknownSupplierNotHere } from '../common/purchase-unknown-supplier';

/**
 * Pending GRNs plan v3 §4.3 S-C — the GRN's own rules about its supplier, for a save (draft and post: prepare) and the
 * post (postInTx, from the stored lines):
 *  - PH-02, the GRN is under the placeholder ("SUPPLIER NOT KNOWN", purchase.grn_unknown_supplier_id):
 *      · a line receiving a PO line → PUR_GRN_MISMATCH (lines.{i}.poItemId) — the placeholder has no POs;
 *      · an item whose effective stock policy tracks the supplier (stp_track_supplier, read as the stock engine reads it,
 *        on the GRN's date) → PUR_UNKNOWN_SUPPLIER_TRACKED (lines.{i}.itemId, params.line) — N2: the lot would be keyed
 *        on a supplier that is not the real one;
 *      · the duplicate-challan check (D6) is not asked (`underPlaceholder` tells the caller);
 *  - PH-03, every supplier: a line's PO line must be a PO of the GRN's supplier and branch → PUR_GRN_MISMATCH. A gap
 *    until 2026-12-02 (the bill checked it, the GRN did not).
 *  - review S2: another company's placeholder (a live override names it, but not this company's effective setting) →
 *    PUR_UNKNOWN_SUPPLIER_NOT_HERE on header.supplierId — such a GRN could never be billed here.
 * The PO-line refusal under the placeholder carries `rule: 'PLACEHOLDER_PO'` (its own catalogue words).
 * A draft with no supplier yet is judged at its post.
 */
export interface GrnSupplierLine { index: number; lineNo: number; itemId: string; poItemId: string | null | undefined }

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

export async function grnSupplierRules(db: Db, a: {
  companyId: string; branchId: string; docDate: string; supplierId: string | null | undefined; lines: readonly GrnSupplierLine[];
  /** The company's placeholder when the caller has it already (undefined = read it here). */
  placeholderId?: string | null;
}): Promise<{ placeholderId: string | null; underPlaceholder: boolean; problems: PurErrorDetail[] }> {
  const placeholderId = a.placeholderId !== undefined ? a.placeholderId : await unknownSupplierId(db, a.companyId, a.branchId);
  const problems: PurErrorDetail[] = [];
  if (!a.supplierId) return { placeholderId, underPlaceholder: false, problems };
  const underPlaceholder = sameId(a.supplierId, placeholderId);
  const poLines = a.lines.filter((l) => !!l.poItemId);
  if (underPlaceholder) {
    for (const l of poLines) {
      problems.push({ field: `lines.${l.index}.poItemId`, code: PUR.GRN_MISMATCH, rule: 'PLACEHOLDER_PO',
        message: `Line ${l.lineNo}: SUPPLIER NOT KNOWN has no POs — receive a PO line under its own supplier.` });
    }
    const tracked = await trackedBySupplier(db, a.companyId, a.branchId, a.docDate, a.lines.map((l) => l.itemId));
    for (const l of a.lines) {
      if (!tracked.has(l.itemId.toLowerCase())) continue;
      problems.push({ field: `lines.${l.index}.itemId`, code: PUR.UNKNOWN_SUPPLIER_TRACKED, params: { line: l.lineNo },
        message: `Line ${l.lineNo}: this item's stock is kept supplier-wise — pick the real supplier for this GRN.` });
    }
    return { placeholderId, underPlaceholder, problems };
  }
  // S2: another company's placeholder is not a supplier here (its GRN could never be billed: the take-rule reads this company's setting)
  if ((await unknownSupplierLedgers(db, [a.supplierId])).size) {
    problems.push(unknownSupplierNotHere('header.supplierId'));
    return { placeholderId, underPlaceholder, problems };
  }
  if (poLines.length) {
    const pos = await db.$queryRaw<{ poi_id: string; po_refno: string; po_supplier_id: string; po_company_id: string; po_branch_id: string }[]>`
      SELECT poi.poi_id, po.po_refno, po.po_supplier_id, po.po_company_id, po.po_branch_id
        FROM purchase.pur_order_item poi
        JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year
       WHERE poi.poi_id = ANY(${[...new Set(poLines.map((l) => l.poItemId!))]}::uuid[])`;
    const byId = new Map(pos.map((p) => [p.poi_id.toLowerCase(), p]));
    for (const l of poLines) {
      const p = byId.get(l.poItemId!.toLowerCase());
      if (!p) continue;   // an unknown PO line is the save's own 404 (poIdOf)
      if (!sameId(p.po_supplier_id, a.supplierId)) {
        problems.push({ field: `lines.${l.index}.poItemId`, code: PUR.GRN_MISMATCH, message: `Line ${l.lineNo}: ${p.po_refno} is another supplier's PO.` });
      } else if (!sameId(p.po_company_id, a.companyId) || !sameId(p.po_branch_id, a.branchId)) {
        problems.push({ field: `lines.${l.index}.poItemId`, code: PUR.GRN_MISMATCH, message: `Line ${l.lineNo}: ${p.po_refno} is another branch's PO.` });
      }
    }
  }
  return { placeholderId, underPlaceholder, problems };
}

/** The items (lower-case ids) whose effective policy at (company, branch, date) keeps stock supplier-wise. */
export async function trackedBySupplier(db: Db, companyId: string, branchId: string, docDate: string, itemIds: readonly string[]): Promise<Set<string>> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return new Set();
  const rows = await db.$queryRaw<{ item_id: string }[]>`
    SELECT itm.item_id
      FROM inventory.item_master itm
      ${effectivePolicyLateral({
        companyId: Prisma.sql`${companyId}::uuid`,
        branchId: Prisma.sql`${branchId}::uuid`,
        itemId: Prisma.raw('itm.item_id'),
        itemGroupId: Prisma.raw('itm.item_group_id'),
        onDate: Prisma.sql`${docDate.slice(0, 10)}::date`,
      })}
     WHERE itm.item_id = ANY(${ids}::uuid[]) AND COALESCE(stp.stp_track_supplier, false)`;
  return new Set(rows.map((r) => r.item_id.toLowerCase()));
}

// ── the company switch purchase.grn_supplier_required (user 2026-12-02 evening) ──────────────────────────────────────

/** GRN rework #13 (D2, user 2026-11-04): a draft may wait for its supplier; a post — and an amend — may not (switch ON). */
export const SUPPLIER_REQUIRED = { field: 'header.supplierId', code: 'PUR_SUPPLIER_REQUIRED', message: 'Pick the supplier — a GRN posts against its supplier.' } as const;

/** Switch ON (the default): the placeholder is refused as a GRN's supplier — save (draft and post) and post. */
export function realSupplierRequired(): PurErrorDetail {
  return { field: 'header.supplierId', code: PUR.GRN_REAL_SUPPLIER_REQUIRED,
    message: 'This company needs the real supplier on every GRN (purchase.grn_supplier_required) — SUPPLIER NOT KNOWN is not taken.' };
}

/**
 * What a GRN POSTED with no supplier meets, by the company switch `purchase.grn_supplier_required` (no value = ON):
 *  - ON  → PUR_SUPPLIER_REQUIRED (422, as before the switch);
 *  - OFF, a placeholder set → ASK: 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK, confirmable, params.name, until the ack is sent;
 *  - OFF, none set → PUR_UNKNOWN_SUPPLIER_NOT_SET (422).
 */
export type BlankSupplierOutcome =
  | { kind: 'REQUIRED' } | { kind: 'NOT_SET' } | { kind: 'ASK'; placeholder: { id: string; name: string } };

export async function blankSupplierOutcome(db: Prisma.TransactionClient, companyId: string, branchId: string): Promise<BlankSupplierOutcome> {
  const settings = await loadPurchaseSettings(db, companyId, branchId);
  if (settings.grnSupplierRequired) return { kind: 'REQUIRED' };
  const placeholder = await unknownSupplier(db, companyId, branchId);
  return placeholder ? { kind: 'ASK', placeholder } : { kind: 'NOT_SET' };
}

const NOT_SET_MESSAGE = 'No supplier is picked, and SUPPLIER NOT KNOWN is not set in App Settings — pick the supplier, or ask the admin to set it.';
const askMessage = (name: string) => `No supplier is picked — save this GRN under ${name}? The bill will set the real supplier. Send unknownSupplierConfirmed: true to go on.`;

/** The strip's entry for a GRN with no supplier (validate, a draft's refusals[]): REFUSE for REQUIRED / NOT_SET, WARN for ASK. */
export function blankSupplierIssue(o: BlankSupplierOutcome): PurErrorDetail & { level: 'REFUSE' | 'WARN' } {
  if (o.kind === 'REQUIRED') return { ...SUPPLIER_REQUIRED, level: 'REFUSE' };
  if (o.kind === 'NOT_SET') return { field: 'header.supplierId', code: PUR.UNKNOWN_SUPPLIER_NOT_SET, message: NOT_SET_MESSAGE, level: 'REFUSE' };
  return { field: 'header.supplierId', code: PUR.GRN_UNKNOWN_SUPPLIER_ASK, message: askMessage(o.placeholder.name), params: { name: o.placeholder.name }, level: 'WARN' };
}

/**
 * A post (save + post, an amend, /grns/post) with no supplier: refuses as blankSupplierOutcome says, or — switch OFF, a
 * placeholder set and the operator's ack (`confirmed`) — returns the placeholder's id: the GRN goes under it, and every
 * placeholder rule applies from there (no PO lines, no supplier-wise items, no duplicate-challan question).
 */
export async function resolveBlankSupplier(db: Prisma.TransactionClient, a: { companyId: string; branchId: string; confirmed: boolean }): Promise<string> {
  const o = await blankSupplierOutcome(db, a.companyId, a.branchId);
  if (o.kind === 'REQUIRED') purRefuse(SUPPLIER_REQUIRED.message, SUPPLIER_REQUIRED.code, SUPPLIER_REQUIRED.field);
  if (o.kind === 'NOT_SET') purRefuse(NOT_SET_MESSAGE, PUR.UNKNOWN_SUPPLIER_NOT_SET, 'header.supplierId');
  if (!a.confirmed) {
    const message = askMessage(o.placeholder.name);
    purConflictMany(message, [{ field: 'header.supplierId', code: PUR.GRN_UNKNOWN_SUPPLIER_ASK, message, params: { name: o.placeholder.name }, confirmable: true }]);
  }
  return o.placeholder.id;
}
