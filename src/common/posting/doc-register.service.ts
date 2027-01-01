import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  einvoiceKindOf,
  einvoiceOnFor,
  ewayPossible,
  type EinvoiceCompany,
} from '../../modules/gst/gst-need.rule';
import { StatutoryService } from './statutory.service';
import { STATUTORY_CODES } from './statutory.types';
import type { RegisterDetailLine, RegisterDoc, RegisterWriteResult } from './doc-register.types';

/**
 * §3.3 — the GST view of a posted document (flow §5.7).
 *
 * ── Everything here is a SNAPSHOT ──────────────────────────────────────────
 *
 * The party's name, address, state and GSTIN are copied off the DOCUMENT, not
 * joined from `customers`. A walk-in types a GSTIN onto the bill and that
 * typed GSTIN is what makes the sale B2B — a join would show a blank, and
 * editing the master next month would silently rewrite a return already filed.
 *
 * ── The two applicability flags are the SERVER's to decide ─────────────────
 *
 * `gdr_is_einvoice_applicable` and `gdr_is_ewaybill_applicable` come from the
 * need rule (`modules/gst/gst-need.rule.ts`) and `StatutoryService` on the
 * DOCUMENT's date, never from the client. The till computes them too, offline,
 * from the same law pack — but what gets filed is what the server decided.
 *
 * ── A needed e-invoice / e-way bill has its row from the first moment ───────
 *
 * `write()` makes the PENDING `acc_voucher_doc_einvoice` / `_ewaybill` row, so
 * the document is in the list E-invoice and E-way Bills at once; `cancel()` puts
 * an unmade one to NA and `retire()` deletes it with its register row. A fault
 * in that part is logged and never stops the document itself.
 *
 * ── A cancel CANCELS; an amend REISSUES ────────────────────────────────────
 *
 * `cancel()` sets the row CANCELED with a reason and a date. `reissue()`
 * cancels the old row and writes a new one, and the IRN history stays on the
 * OLD row — which is the point: the old IRN was really generated, was really
 * cancelled at the portal, and a register that forgot it could not answer a
 * notice.
 */
@Injectable()
export class DocRegisterService {
  private readonly logger = new Logger(DocRegisterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly statutory: StatutoryService,
  ) {}

  /** Write the register row and its detail lines. Returns `gdrId`. */
  async write(
    tx: Prisma.TransactionClient,
    doc: RegisterDoc,
    opts: {
      /** No longer read: the need rule asks the company itself, with its start date. */
      companyEinvoiceFlag?: boolean;
      interState?: boolean;
      /**
       * The state whose intra-state e-way floor applies, when it is not the
       * filed place of supply: a challan / challan return with a blank POS is
       * judged by the company's own state (user 11-16), while the register
       * still files the POS as given. Absent = doc.placeOfSupplyCode.
       */
      ewayStateCode?: string | null;
    } = {},
  ): Promise<RegisterWriteResult> {
    const interState = opts.interState ?? doc.supplyNature === 'INTER_STATE';

    const [einvoiceApplicable, eway] = await Promise.all([
      this.einvoiceNeeded(tx, doc),
      ewayPossible(doc)
        ? this.statutory.ewayApplicable(
            doc.companyId,
            doc.billValue,
            doc.docDate,
            {
              interState,
              stateCode:
                opts.ewayStateCode !== undefined
                  ? opts.ewayStateCode
                  : (doc.placeOfSupplyCode ?? null),
            },
            tx,
          )
        : { applicable: false },
    ]);

    const [row] = await tx.$queryRaw<{ gdr_id: string }[]>`
      INSERT INTO accounts.acc_voucher_doc_register (
        gdr_source_module, gdr_tran_nature, gdr_doc_flow, gdr_doc_sign,
        gdr_source_doc_id, gdr_acc_year, gdr_company_id, gdr_branch_id,
        gdr_voucher_type_id, gdr_voucher_id, gdr_voucher_no, gdr_voucher_date,
        gdr_voucher_refno,
        gdr_doc_type, gdr_doc_no, gdr_doc_date, gdr_doc_ref_no, gdr_doc_status,
        gdr_supply_class, gdr_taxability, gdr_supply_nature,
        gdr_place_of_supply_code, gdr_place_of_supply_name,
        gdr_is_reverse_charge, gdr_is_einvoice_applicable, gdr_is_ewaybill_applicable,
        gdr_party_type, gdr_party_id, gdr_party_name,
        gdr_party_addr1, gdr_party_addr2, gdr_party_addr3,
        gdr_party_location, gdr_party_pin,
        gdr_party_state_code, gdr_party_state_name,
        gdr_party_gst_type, gdr_party_gstin,
        gdr_gross_value, gdr_discount_value, gdr_taxable_value,
        gdr_cgst_value, gdr_sgst_value, gdr_igst_value,
        gdr_cess_value, gdr_state_cess_value, gdr_tcs_value,
        gdr_other_charge, gdr_round_off, gdr_bill_value,
        gdr_remarks, gdr_igst_on_intra, gdr_created_by
      ) VALUES (
        ${doc.sourceModule ?? 'SALES'}::accounts."GdrSourceModule",
        ${doc.tranNature}::accounts."GdrTranNature",
        ${doc.docFlow}::accounts."GdrDocFlow",
        ${doc.docSign}::int,
        ${doc.sourceDocId}::uuid, ${doc.accYear}::char(9),
        ${doc.companyId}::uuid, ${doc.branchId}::uuid,
        ${doc.voucherTypeId}::int, ${doc.voucherId}::uuid,
        ${doc.voucherNo}::bigint, ${doc.voucherDate}::date,
        ${doc.voucherRefno ?? null},
        ${doc.docType}::accounts."GdrDocType", ${doc.docNo}, ${doc.docDate}::date,
        ${doc.docRefNo ?? null}, 'POSTED'::accounts."GdrDocStatus",
        ${doc.supplyClass ?? null}::accounts."GdrSupplyClass",
        ${doc.taxability}::accounts."GdrTaxability",
        ${doc.supplyNature ?? null}::accounts."GdrSupplyNature",
        ${doc.placeOfSupplyCode ?? null}, ${doc.placeOfSupplyName ?? null},
        ${doc.isReverseCharge ?? false}, ${einvoiceApplicable}, ${eway.applicable},
        ${doc.partyType ?? 'CUSTOMER'}::accounts."GdrPartyType", ${doc.partyId}::uuid, ${doc.partyName ?? null},
        ${doc.partyAddr1 ?? null}, ${doc.partyAddr2 ?? null}, ${doc.partyAddr3 ?? null},
        ${doc.partyLocation ?? null}, ${doc.partyPin ?? null},
        ${doc.partyStateCode ?? null}, ${doc.partyStateName ?? null},
        ${doc.partyGstType ?? null}, ${doc.partyGstin ?? null},
        ${money(doc.grossValue)}::numeric, ${money(doc.discountValue)}::numeric,
        ${money(doc.taxableValue)}::numeric,
        ${money(doc.cgstValue)}::numeric, ${money(doc.sgstValue)}::numeric,
        ${money(doc.igstValue)}::numeric,
        ${money(doc.cessValue)}::numeric, ${money(doc.stateCessValue)}::numeric,
        ${money(doc.tcsValue)}::numeric,
        ${money(doc.otherCharge)}::numeric, ${money(doc.roundOff)}::numeric,
        ${money(doc.billValue)}::numeric,
        ${doc.remarks ?? null}, ${doc.igstOnIntra ?? false}, ${uuidOrNull(doc.createdBy)}::uuid
      )
      RETURNING gdr_id`;

    const gdrId = row.gdr_id;
    const lineCount = await this.writeDetails(tx, doc, gdrId);
    if (einvoiceApplicable || eway.applicable) {
      await this.writePending(tx, doc, gdrId, einvoiceApplicable, eway.applicable);
    }

    return {
      gdrId,
      einvoiceApplicable,
      ewaybillApplicable: eway.applicable,
      lineCount,
    };
  }

  /** E1. A document that cannot need one (every bill to a customer without a GST number) asks the database nothing. */
  private async einvoiceNeeded(tx: Prisma.TransactionClient, doc: RegisterDoc): Promise<boolean> {
    const kind = einvoiceKindOf(doc);
    if (kind === 'NONE') {
      return false;
    }
    const [company] = await tx.$queryRaw<EinvoiceCompany[]>`
      SELECT comp_einvoice_applicable AS "on", to_char(comp_einvoice_date, 'YYYY-MM-DD') AS "startDate"
        FROM public.companys WHERE comp_id = ${doc.companyId}::uuid`;
    if (!einvoiceOnFor(company ?? null, doc.docDate)) {
      return false;
    }
    if (kind === 'SALE') {
      return true;
    }
    const law = await this.statutory.limit(
      doc.companyId,
      STATUTORY_CODES.EINV_RCM_SELF,
      doc.docDate,
      'ALL',
      null,
      tx,
    );
    return law?.value === 1;
  }

  /**
   * The rows the list and the sender work from. PENDING with no next try: Not made, and
   * nothing sends it by itself. In a SAVEPOINT, because a sale is never lost over its GST
   * paperwork: a fault is logged with the document, which is saved without the rows
   * (phase-1/sql/fill-again.sql of the plan puts missing rows back; its `since` is then a
   * moment before the first such line in the log).
   */
  private async writePending(
    tx: Prisma.TransactionClient,
    doc: RegisterDoc,
    gdrId: string,
    einvoice: boolean,
    ewaybill: boolean,
  ): Promise<void> {
    const by = uuidOrNull(doc.createdBy);
    await tx.$executeRaw`SAVEPOINT gst_pending`;
    try {
      if (einvoice) {
        await tx.$executeRaw`
          INSERT INTO accounts.acc_voucher_doc_einvoice
                 (gde_gdr_id, gde_voucher_id, gde_acc_year, gde_company_id, gde_branch_id, gde_status, gde_created_by)
          VALUES (${gdrId}::uuid, ${doc.voucherId}::uuid, ${doc.accYear}::char(9), ${doc.companyId}::uuid,
                  ${doc.branchId}::uuid, 'PENDING'::accounts."GdeStatus", ${by}::uuid)`;
      }
      if (ewaybill) {
        await tx.$executeRaw`
          INSERT INTO accounts.acc_voucher_doc_ewaybill
                 (gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status, gdw_created_by)
          VALUES (${gdrId}::uuid, ${doc.voucherId}::uuid, ${doc.accYear}::char(9), ${doc.companyId}::uuid,
                  ${doc.branchId}::uuid, 'PENDING'::accounts."GdwStatus", ${by}::uuid)`;
      }
      await tx.$executeRaw`RELEASE SAVEPOINT gst_pending`;
    } catch (error) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT gst_pending`;
      this.logger.error(
        `The e-invoice / e-way rows of ${doc.docNo} (register ${gdrId}, ${doc.accYear}) were not made; ` +
          `the document is saved. ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * The LIVE register row of a source document, for the tables that carry no
   * `*_doc_register_id` of their own (challans, returns). The most recent
   * non-cancelled row wins; with none, the most recent row — a cancelled
   * document still has a register history to show.
   */
  async registerIdOf(
    c: Prisma.TransactionClient,
    sourceDocId: string,
    accYear: string,
  ): Promise<string | null> {
    const rows = await c.$queryRaw<{ gdr_id: string }[]>`
      SELECT gdr_id FROM accounts.acc_voucher_doc_register
       WHERE gdr_source_doc_id = ${sourceDocId}::uuid AND gdr_acc_year = ${accYear}::char(9)
         AND gdr_is_deleted = false
       ORDER BY (gdr_doc_status <> 'CANCELED'::accounts."GdrDocStatus") DESC, gdr_created_on DESC
       LIMIT 1`;
    return rows[0]?.gdr_id ?? null;
  }

  /** The live register row a VOUCHER wrote (the Voucher Register's own key). */
  async registerIdOfVoucher(
    c: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
  ): Promise<string | null> {
    const rows = await c.$queryRaw<{ gdr_id: string }[]>`
      SELECT gdr_id FROM accounts.acc_voucher_doc_register
       WHERE gdr_voucher_id = ${voucherId}::uuid AND gdr_acc_year = ${accYear}::char(9)
         AND gdr_is_deleted = false
       ORDER BY (gdr_doc_status <> 'CANCELED'::accounts."GdrDocStatus") DESC, gdr_created_on DESC
       LIMIT 1`;
    return rows[0]?.gdr_id ?? null;
  }

  /**
   * The LIVE register row already holding an INWARD document's key, as
   * `uq_acc_voucher_doc_register_doc_in` (notes 104) keys it: company, branch,
   * year, doc type, PARTY, doc no, doc date — neither deleted nor CANCELED. On
   * the purchase side `gdr_doc_no` is the supplier's number, unique only per
   * supplier, and a cancelled booking of it may be made again. Null when the
   * document may be filed.
   *
   * A writer asks before `write()` so the operator is told WHICH voucher holds
   * the number; the index stays the guard for the race between two posts.
   */
  async liveInwardHolderOf(
    c: Prisma.TransactionClient,
    doc: Pick<
      RegisterDoc,
      'companyId' | 'branchId' | 'accYear' | 'docType' | 'partyId' | 'docNo' | 'docDate'
    >,
  ): Promise<{ gdrId: string; voucherId: string; voucherRefno: string | null } | null> {
    const rows = await c.$queryRaw<
      { gdr_id: string; gdr_voucher_id: string; gdr_voucher_refno: string | null }[]
    >`
      SELECT gdr_id, gdr_voucher_id, gdr_voucher_refno
        FROM accounts.acc_voucher_doc_register
       WHERE gdr_company_id = ${doc.companyId}::uuid
         AND gdr_branch_id  = ${doc.branchId}::uuid
         AND gdr_acc_year   = ${doc.accYear}::char(9)
         AND gdr_doc_type   = ${doc.docType}::accounts."GdrDocType"
         AND gdr_party_id   = ${doc.partyId}::uuid
         AND gdr_doc_no     = ${doc.docNo}
         AND gdr_doc_date   = ${doc.docDate}::date
         AND gdr_doc_flow   = 'INWARD'::accounts."GdrDocFlow"
         AND gdr_is_deleted = false
         AND gdr_doc_status <> 'CANCELED'::accounts."GdrDocStatus"
       LIMIT 1`;
    const row = rows[0];
    return row
      ? { gdrId: row.gdr_id, voucherId: row.gdr_voucher_id, voucherRefno: row.gdr_voucher_refno }
      : null;
  }

  /**
   * Cancel the register row. `chk_gdr_doc_cancel_date` makes the date
   * mandatory, so nothing here may leave it out.
   *
   * An e-invoice or e-way bill not made yet is no longer needed: NA, in the same
   * statement. A made or cancelled number stays as it is: it really existed.
   */
  async cancel(
    tx: Prisma.TransactionClient,
    gdrId: string,
    accYear: string,
    reason: string,
    actor = 'SYSTEM',
  ): Promise<number> {
    const by = uuidOrNull(actor);
    return tx.$executeRaw`
      WITH e AS (
        UPDATE accounts.acc_voucher_doc_einvoice
           SET gde_status = 'NA'::accounts."GdeStatus", gde_next_attempt_on = NULL,
               gde_modified_on = now(), gde_modified_by = ${by}::uuid
         WHERE gde_gdr_id = ${gdrId}::uuid AND gde_acc_year = ${accYear}::char(9)
           AND gde_is_deleted = false AND gde_status IN ('PENDING', 'FAILED')
      ), w AS (
        UPDATE accounts.acc_voucher_doc_ewaybill
           SET gdw_status = 'NA'::accounts."GdwStatus", gdw_next_attempt_on = NULL,
               gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
         WHERE gdw_gdr_id = ${gdrId}::uuid AND gdw_acc_year = ${accYear}::char(9)
           AND gdw_is_deleted = false AND gdw_status IN ('PENDING', 'FAILED')
      )
      UPDATE accounts.acc_voucher_doc_register
         SET gdr_doc_status        = 'CANCELED'::accounts."GdrDocStatus",
             gdr_doc_cancel_reason = ${reason},
             gdr_doc_canceled_on   = now(),
             gdr_updated_on        = now(),
             gdr_updated_by        = ${by}::uuid
       WHERE gdr_id       = ${gdrId}::uuid
         AND gdr_acc_year = ${accYear}::char(9)
         AND gdr_doc_status <> 'CANCELED'::accounts."GdrDocStatus"`;
  }

  /**
   * Amend of a document nothing was declared for: RETIRE the row (soft delete)
   * so the re-post can file the same document number again.
   *
   * Not `cancel()`: the three unique rules in the way of an OUTWARD re-post —
   * `uq_acc_voucher_doc_register_source`, `_doc_out` and `_voucher` — are
   * partial on `gdr_is_deleted` only, so a CANCELED row still holds the number
   * and the re-post answered 23505. (Only the INWARD key, `_doc_in`, skips
   * CANCELED rows — notes 104: a SUPPLIER's number may be booked again once
   * its voucher is cancelled; our own numbers may not.) And not a lie either:
   * a CANCELED row asserts the
   * invoice was cancelled, and an amended one was not. There is no IRN or
   * e-way bill history to keep here — `assertAmendable` refuses the amend of a
   * declared document before anything is unwound; that case is `reissue()`.
   *
   * The unmade e-invoice / e-way rows go with it, in the same statement; the
   * re-post's `write()` makes the new ones.
   */
  async retire(
    tx: Prisma.TransactionClient,
    gdrId: string,
    accYear: string,
    actor = 'SYSTEM',
  ): Promise<number> {
    const by = uuidOrNull(actor);
    return tx.$executeRaw`
      WITH e AS (
        UPDATE accounts.acc_voucher_doc_einvoice
           SET gde_is_deleted = true, gde_next_attempt_on = NULL, gde_modified_on = now(), gde_modified_by = ${by}::uuid
         WHERE gde_gdr_id = ${gdrId}::uuid AND gde_acc_year = ${accYear}::char(9) AND gde_is_deleted = false
      ), w AS (
        UPDATE accounts.acc_voucher_doc_ewaybill
           SET gdw_is_deleted = true, gdw_next_attempt_on = NULL, gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
         WHERE gdw_gdr_id = ${gdrId}::uuid AND gdw_acc_year = ${accYear}::char(9) AND gdw_is_deleted = false
      )
      UPDATE accounts.acc_voucher_doc_register
         SET gdr_is_deleted = true,
             gdr_updated_on = now(),
             gdr_updated_by = ${by}::uuid
       WHERE gdr_id         = ${gdrId}::uuid
         AND gdr_acc_year   = ${accYear}::char(9)
         AND gdr_is_deleted = false`;
  }

  /**
   * Amend: cancel the old row and write a new one.
   *
   * The IRN and e-way bill history stay on the OLD row — `acc_voucher_doc_
   * einvoice` and `_ewaybill` key on `gdr_id`, and they are the record of what
   * was actually declared. Moving them to the new row would erase the fact
   * that a different invoice once existed under the same number.
   */
  async reissue(
    tx: Prisma.TransactionClient,
    oldGdrId: string,
    doc: RegisterDoc,
    opts: {
      reason?: string;
      actor?: string;
      companyEinvoiceFlag?: boolean;
      interState?: boolean;
    } = {},
  ): Promise<RegisterWriteResult> {
    await this.cancel(
      tx,
      oldGdrId,
      doc.accYear,
      opts.reason ?? 'Superseded by an amendment',
      opts.actor ?? 'SYSTEM',
    );
    return this.write(tx, doc, opts);
  }

  private async writeDetails(
    tx: Prisma.TransactionClient,
    doc: RegisterDoc,
    gdrId: string,
  ): Promise<number> {
    if (doc.lines.length === 0) {
      return 0;
    }

    const values = doc.lines.map(inStateRates).map(
      (l) => Prisma.sql`(
        ${gdrId}::uuid, ${doc.voucherId}::uuid, ${l.rowNo}::int,
        ${doc.accYear}::char(9), ${doc.companyId}::uuid, ${doc.branchId}::uuid,
        -- The detail table has its own two enums, label-compatible with the
        -- register's but distinct types: a GdrTaxability cast here is a 42804.
        ${l.taxability}::accounts."VoucherDocDetailTaxability",
        ${l.supplyNature}::accounts."VoucherDocDetailSupplyNature",
        ${l.itemId ?? null}::uuid, ${l.itemCode ?? null}, ${l.itemName ?? null},
        ${l.description ?? null}, ${l.hsnCode ?? null}, ${l.unitId ?? null}::uuid,
        ${num(l.qty, 4)}::numeric, ${money(l.rate)}::numeric, ${money(l.discount)}::numeric,
        ${l.isService}, ${money(l.taxableValue)}::numeric,
        ${num(l.totalTaxRate, 2)}::numeric, ${l.taxId ?? null}::uuid,
        ${num(l.cgstRate, 2)}::numeric, ${num(l.sgstRate, 2)}::numeric,
        ${num(l.igstRate, 2)}::numeric, ${num(l.cessRate, 2)}::numeric,
        ${money(l.cgstAmount)}::numeric, ${money(l.sgstAmount)}::numeric,
        ${money(l.igstAmount)}::numeric, ${money(l.cessAmount)}::numeric,
        ${money(l.cgstAmount + l.sgstAmount + l.igstAmount + l.cessAmount)}::numeric,
        ${money(l.otherAmount)}::numeric, ${money(l.totalValue)}::numeric,
        ${money(l.billValue)}::numeric,
        ${l.taxableLedgerId ?? null}::uuid, ${l.cgstLedgerId ?? null}::uuid,
        ${l.sgstLedgerId ?? null}::uuid, ${l.igstLedgerId ?? null}::uuid,
        ${l.cessLedgerId ?? null}::uuid, ${l.itcEligibility ?? null},
        ${uuidOrNull(doc.createdBy)}::uuid
      )`,
    );

    return tx.$executeRaw`
      INSERT INTO accounts.acc_voucher_doc_detail (
        vtx_gdr_id, vtx_voucher_id, vtx_row_no,
        vtx_acc_year, vtx_company_id, vtx_branch_id,
        vtx_taxability, vtx_supply_nature,
        vtx_item_id, vtx_item_code, vtx_item_name,
        vtx_item_description, vtx_hsn_code, vtx_unit_id,
        vtx_item_qty, vtx_item_rate, vtx_item_discount,
        vtx_is_service, vtx_taxable_value,
        vtx_total_tax_rate, vtx_tax_id,
        vtx_cgst_rate, vtx_sgst_rate, vtx_igst_rate, vtx_cess_rate,
        vtx_cgst_amount, vtx_sgst_amount, vtx_igst_amount, vtx_cess_amount,
        vtx_total_tax_amount, vtx_other_amount, vtx_total_value,
        vtx_bill_value,
        vtx_taxable_ledger_id, vtx_cgst_ledger_id, vtx_sgst_ledger_id, vtx_igst_ledger_id,
        vtx_cess_ledger_id, vtx_itc_eligibility,
        vtx_created_by
      )
      VALUES ${Prisma.join(values)}`;
  }
}

/**
 * The line carries the item's whole rate block — the price lookup answers
 * cgst 9 / sgst 9 / igst 18 for an 18% item, and the screens copy all three —
 * but the register holds only the rates the supply actually charged.
 * chk_acc_voucher_doc_detail_supply_tax_logic refuses an INTRA_STATE row with
 * an IGST rate (and the reverse), so the unused pair is zeroed here, once, for
 * every document that writes the register.
 */
function inStateRates(l: RegisterDetailLine): RegisterDetailLine {
  return l.supplyNature === 'INTER_STATE'
    ? { ...l, cgstRate: 0, sgstRate: 0 }
    : { ...l, igstRate: 0 };
}

function money(v: number): string {
  return num(v, 2);
}

/**
 * `gdr_created_by` / `gdr_updated_by` / `vtx_created_by` are uuid columns, not
 * the varchar actor the rest of accounts carries: the nil actor and 'SYSTEM'
 * become NULL here rather than a 42804 the operator cannot read.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidOrNull(v: string | null | undefined): string | null {
  return v && UUID.test(v) && v !== '00000000-0000-0000-0000-000000000000' ? v : null;
}

function num(v: number, decimals: number): string {
  const f = Math.pow(10, decimals);
  return (Math.round((v + Number.EPSILON * Math.sign(v || 1)) * f) / f).toFixed(decimals);
}
