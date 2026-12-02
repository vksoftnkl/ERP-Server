import { Prisma } from '@prisma/client';
import { PUR, purConflict } from '../common/purchase.errors';
import { assertSupplierOfCompany, statusLog, TxnStatusDocType, TxnStatusEvent } from '../common/purchase-doc.helpers';
import { sameId } from '../common/purchase-unknown-supplier';
import { withUniqueFallback } from '../common/purchase-savepoint';

/**
 * Pending GRNs plan v3 §4.3 S-D — a purchase bill and the placeholder supplier ("SUPPLIER NOT KNOWN",
 * purchase.grn_unknown_supplier_id):
 *  - PH-04 the take-rule: a bill takes its own supplier's GRNs and the placeholder's, nothing else (PUR_GRN_MISMATCH) —
 *    at save / validate (loadGrnLines) and again under the post, with the bill's GRNs held FOR UPDATE, so a GRN another
 *    bill re-pointed in between is refused 409;
 *  - PH-05 the re-point: at the bill's POST each placeholder GRN on it becomes the bill supplier's — the GRN, its posted
 *    voucher's header party, its challan-short rows, its transport band's from-name, and the descriptive party columns of
 *    its stock voucher(s) (header, lines, ledger rows; never a lot key, a qty or a value) — plus the trail step
 *    SUPPLIER_SET. A draft bill changes nothing; a later cancel of the bill leaves the GRN with the real supplier.
 */
export interface RepointGrn { grnId: string; accYear: string; refno: string }

type Tx = Prisma.TransactionClient;

/** PH-04: may a bill of `billSupplierId` take a GRN of `grnSupplierId`? Its own, or the placeholder's. */
export function grnTakeable(grnSupplierId: string | null | undefined, billSupplierId: string, placeholderId: string | null | undefined): boolean {
  return sameId(grnSupplierId, billSupplierId) || (!!placeholderId && sameId(grnSupplierId, placeholderId));
}

/** The bill's GRNs still under the placeholder, once each, in GRN-number order — /validate's repointGrns[] and the post's list. */
export function repointGrnsOf(facts: Iterable<{ grn_id: string; gri_acc_year: string; grn_refno: string; grn_supplier_id: string | null }>,
                              placeholderId: string | null | undefined, billSupplierId: string): RepointGrn[] {
  if (!placeholderId || sameId(placeholderId, billSupplierId)) return [];
  const out = new Map<string, RepointGrn>();
  for (const f of facts) {
    if (!sameId(f.grn_supplier_id, placeholderId) || out.has(f.grn_id)) continue;
    out.set(f.grn_id, { grnId: f.grn_id, accYear: f.gri_acc_year.trim(), refno: f.grn_refno });
  }
  return [...out.values()].sort((a, b) => a.refno.localeCompare(b.refno));
}

/** The bill's GRNs held FOR UPDATE (id order: two bills never wait on each other crosswise) — before the post reads them. */
export async function lockGrnsOfLines(tx: Tx, griIds: readonly string[]): Promise<void> {
  if (!griIds.length) return;
  await tx.$queryRaw`
    SELECT g.grn_id FROM purchase.pur_grn g
     WHERE (g.grn_id, g.grn_acc_year) IN (SELECT gri.gri_grn_id, gri.gri_acc_year FROM purchase.pur_grn_item gri WHERE gri.gri_id = ANY(${[...new Set(griIds)]}::uuid[]))
     ORDER BY g.grn_id FOR UPDATE OF g`;
}

/**
 * PH-05 — re-point the placeholder GRNs to the bill's supplier, inside the bill's post transaction (the GRNs already held
 * by lockGrnsOfLines). D5 first: the bill's supplier must be this company's or a shared one (422 PUR_SUPPLIER_OTHER_COMPANY).
 * Each write is guarded on the placeholder still being there; the GRN header's own guard failing is a 409 PUR_GRN_MISMATCH.
 */
export async function repointPlaceholderGrns(tx: Tx, a: {
  grns: readonly RepointGrn[]; companyId: string; deviceId: string | null;
  placeholder: { id: string; name: string }; supplier: { id: string; name: string }; billRefno: string; actor: string;
}): Promise<void> {
  if (!a.grns.length) return;
  await assertSupplierOfCompany(tx, a.supplier.id, a.companyId);
  const P = a.placeholder.id, X = a.supplier.id, now = new Date();
  for (const g of a.grns) {
    const [hdr] = await tx.$queryRaw<{ grn_company_id: string; grn_branch_id: string; grn_device_id: string | null }[]>`
      UPDATE purchase.pur_grn SET grn_supplier_id = ${X}::uuid, grn_modified_by = ${a.actor}, grn_modified_on = ${now}
       WHERE grn_id = ${g.grnId}::uuid AND grn_acc_year = ${g.accYear}::bpchar AND grn_supplier_id = ${P}::uuid
         AND grn_status = 'POSTED' AND NOT grn_is_deleted
      RETURNING grn_company_id, grn_branch_id, grn_device_id`;
    if (!hdr) purConflict(`${g.refno} is no longer under SUPPLIER NOT KNOWN — another bill took it. Open the bill again.`, PUR.GRN_MISMATCH, 'lines');
    // its voucher's header party (the voucher has no leg on the supplier: Dr Stock / Cr GRNI / Cr loadmen). A placeholder
    // GRN posts with NO party (S3, user 2026-12-02; one posted before that names the placeholder). The real supplier is set
    // only where no other live voucher already holds ux_avh_doc_refno's key (company, supplier, type, year, doc_refno) —
    // one device's GRN number at two branches — else the label is skipped (no error) and the trail says so.
    // review N-a: in a SAVEPOINT — another bill or a real GRN of the supplier taking the same key between the NOT EXISTS and this
    // UPDATE (23505) skips the label like the NOT EXISTS does, never a 500 of the whole bill post
    const labelled = await withUniqueFallback(tx, 'grn_repoint_label', () => tx.$queryRaw<{ id: string }[]>`
      UPDATE accounts.acc_voucher_header h SET avh_party_id = ${X}::uuid, avh_modified_by = ${a.actor}, avh_modified_on = ${now}
       WHERE h.avh_src_module = 'PURCHASE' AND h.avh_src_doc_type = 'GRN' AND h.avh_src_doc_id = ${g.grnId}::uuid
         AND h.avh_acc_year = ${g.accYear}::char(9) AND (h.avh_party_id IS NULL OR h.avh_party_id = ${P}::uuid)
         AND NOT EXISTS (
           SELECT 1 FROM accounts.acc_voucher_header o
            WHERE o.avh_company_id = h.avh_company_id AND o.avh_party_id = ${X}::uuid AND o.avh_voucher_type_id = h.avh_voucher_type_id
              AND o.avh_acc_year = h.avh_acc_year AND o.avh_doc_refno = h.avh_doc_refno AND o.avh_voucher_id <> h.avh_voucher_id
              AND NOT o.avh_is_deleted AND o.avh_voucher_status <> 'CANCELLED')
      RETURNING h.avh_voucher_id AS id`, async () => [] as { id: string }[]);
    let labelNote = '';
    if (!labelled.length) {
      const [held] = await tx.$queryRaw<{ refno: string | null }[]>`
        SELECT h.avh_doc_refno AS refno FROM accounts.acc_voucher_header h
         WHERE h.avh_src_module = 'PURCHASE' AND h.avh_src_doc_type = 'GRN' AND h.avh_src_doc_id = ${g.grnId}::uuid
           AND h.avh_acc_year = ${g.accYear}::char(9) AND (h.avh_party_id IS NULL OR h.avh_party_id = ${P}::uuid) AND NOT h.avh_is_deleted
         LIMIT 1`;
      if (held) labelNote = ` (voucher party not set: ${a.supplier.name} already has voucher ${held.refno ?? g.refno})`;
    }
    // the challan-short rows it opened (qty-only; the bill adopts them next)
    await tx.$executeRaw`
      UPDATE purchase.pur_shortage SET psh_supplier_id = ${X}::uuid, psh_modified_by = ${a.actor}, psh_modified_on = ${now}
       WHERE psh_src_doc_type = 'GRN' AND psh_src_doc_id = ${g.grnId}::uuid AND psh_supplier_id = ${P}::uuid`;
    // the transport band's FROM party, when it is the placeholder (review N9): the real supplier's name, GSTIN, address,
    // place, PIN, phone and state from his master; no address-book row (the placeholder had none)
    await tx.$executeRaw`
      UPDATE public.txn_transport_detail t
         SET ttd_from_name = left(s.sup_name, 200), ttd_from_gstin = NULLIF(upper(btrim(s.sup_gst_no)), ''),
             ttd_from_addr = left(NULLIF(concat_ws(', ', NULLIF(btrim(s.sup_addr1), ''), NULLIF(btrim(s.sup_addr2), ''), NULLIF(btrim(s.sup_addr3), '')), ''), 500),
             ttd_from_place = left(NULLIF(btrim(s.sup_city), ''), 100), ttd_from_pin = NULLIF(btrim(s.sup_pincode), ''),
             ttd_from_phone = NULLIF(btrim(s.sup_phone), ''), ttd_from_stcd = NULLIF(btrim(s.sup_state_code), ''), ttd_from_addr_id = NULL,
             ttd_modified_by = ${a.actor}, ttd_modified_on = ${now}
        FROM purchase.suppliers s
       WHERE s.sup_id = ${X}::uuid AND t.ttd_doc_type = 'GRN' AND t.ttd_doc_id = ${g.grnId}::uuid AND NOT t.ttd_is_deleted
         AND t.ttd_from_name = ${a.placeholder.name}`;
    // the stock voucher(s) of every revision: descriptive party columns only — never a lot, qty or value
    const shadows = await tx.$queryRaw<{ svh_id: string }[]>`
      SELECT svh_id FROM stock.stock_voucher
       WHERE svh_link_src_module = 'PURCHASE' AND svh_link_src_doc_type = 'GRN' AND svh_link_src_doc_id = ${g.grnId}::uuid AND svh_acc_year = ${g.accYear}::bpchar`;
    const ids = shadows.map((s) => s.svh_id);
    if (ids.length) {
      await tx.$executeRaw`
        UPDATE stock.stock_voucher SET svh_supplier_id = ${X}::uuid,
               svh_party_ref = CASE WHEN lower(btrim(svh_party_ref)) = ${P} THEN ${X} ELSE svh_party_ref END,
               svh_modified_by = ${a.actor}, svh_modified_on = ${now}
         WHERE svh_id = ANY(${ids}::uuid[]) AND svh_acc_year = ${g.accYear}::bpchar AND svh_supplier_id = ${P}::uuid`;
      await tx.$executeRaw`
        UPDATE stock.stock_voucher_item SET svi_supplier_id = ${X}::uuid, svi_modified_by = ${a.actor}, svi_modified_on = ${now}
         WHERE svi_voucher_id = ANY(${ids}::uuid[]) AND svi_acc_year = ${g.accYear}::bpchar AND svi_supplier_id = ${P}::uuid`;
      await tx.$executeRaw`
        UPDATE stock.stock_ledger SET sml_party_id = ${X}::uuid
         WHERE sml_src_doc_id = ANY(${ids}::uuid[]) AND sml_acc_year = ${g.accYear}::bpchar AND sml_party_id = ${P}::uuid`;
    }
    await statusLog(tx, { companyId: hdr.grn_company_id, branchId: hdr.grn_branch_id, accYear: g.accYear, docType: TxnStatusDocType.GRN, docId: g.grnId, refno: g.refno,
      event: TxnStatusEvent.SUPPLIER_SET, from: 'POSTED', to: 'POSTED', actor: a.actor, deviceId: a.deviceId,
      remarks: `${a.placeholder.name} → ${a.supplier.name} by bill ${a.billRefno}${labelNote}`.slice(0, 250) });
  }
}
