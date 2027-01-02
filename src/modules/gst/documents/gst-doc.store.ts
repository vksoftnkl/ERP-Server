import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import {
  loadRights,
  NO_RIGHTS,
  type MenuRight,
  type MenuRights,
  RIGHT_COLUMN,
} from 'src/common/posting/rights';
import { lockGstDocumentRow, lockGstRegisterRow } from 'src/common/posting/gst-doc-locks';
import { throwForbidden } from 'src/common/utils/module-shared.utils';
import { GST_DOC_CODES, gstRefuse } from '../gst-refuse';

type Client = Prisma.TransactionClient | PrismaService;

/** A document as every route names it. */
export interface GstDocKey {
  gdrId: string;
  accYear: string;
}

/** One register row with both its papers, and what the law and the branch say about it. */
export interface GstDocRow {
  gdrId: string;
  accYear: string;
  companyId: string;
  branchId: string;
  branchName: string;
  menuId: number | null;
  baseTypeId: number;
  typeName: string;
  sourceModule: string;
  tranNature: string;
  docFlow: string;
  docType: string;
  sourceDocId: string;
  voucherId: string;
  docNo: string;
  docDate: string;
  partyId: string;
  partyName: string | null;
  partyGstin: string | null;
  billValue: Prisma.Decimal;
  billCancelled: boolean;
  /** The GST number we file under: the branch's own, else the company's. */
  sellerGstin: string | null;
  neverEinvoice: boolean;
  neverEway: boolean;
  lastDay: string | null;
  einvCancelHours: number | null;
  ewayCancelHours: number | null;
  extendHours: number | null;
  docAgeDays: number | null;
  hasTransport: boolean;
  eId: string | null;
  eStatus: string | null;
  irn: string | null;
  ackNo: string | null;
  ackOn: Date | null;
  signedQr: string | null;
  eMadeVia: string | null;
  eEnvironment: string | null;
  eAmountDiffers: boolean | null;
  ePortalValue: Prisma.Decimal | null;
  eCode: string | null;
  eMessage: string | null;
  eTries: number | null;
  eLastTry: Date | null;
  eNextTry: Date | null;
  eAskFirst: boolean | null;
  eClaimUpto: Date | null;
  eBatchId: string | null;
  eLeftReason: string | null;
  eCancelledOn: Date | null;
  eCancelledVia: string | null;
  eCancelReason: string | null;
  wId: string | null;
  wStatus: string | null;
  ewbNo: string | null;
  madeOn: Date | null;
  validUpto: Date | null;
  vehicleNo: string | null;
  wMadeVia: string | null;
  wEnvironment: string | null;
  wAmountDiffers: boolean | null;
  wPortalValue: Prisma.Decimal | null;
  wCode: string | null;
  wMessage: string | null;
  wTries: number | null;
  wLastTry: Date | null;
  wNextTry: Date | null;
  wAskFirst: boolean | null;
  wClaimUpto: Date | null;
  wBatchId: string | null;
  wLeftReason: string | null;
  wCancelledOn: Date | null;
  wCancelledVia: string | null;
  wCancelReason: string | null;
}

/** The two books menus judge as vouchers do, the sales forms as sales does: each form keeps its own right codes. */
const SALES_MENUS: readonly number[] = [12, 13, 182, 251];
const EXPENSE_MENU = 277;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One law figure on the document's date, by StatutoryService's precedence. */
const law = (code: string) => Prisma.sql`
  (SELECT s.stl_value FROM public.statutory_limits s
    WHERE s.stl_code = ${code} AND s.stl_is_deleted = false AND s.stl_is_active = true
      AND (s.stl_company_id IS NULL OR s.stl_company_id = g.gdr_company_id) AND s.stl_applies_to = 'ALL'
      AND (s.stl_aato_class IS NULL OR s.stl_aato_class = c.comp_aato_class)
      AND s.stl_effective_from <= g.gdr_doc_date AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= g.gdr_doc_date)
    ORDER BY (s.stl_company_id IS NOT NULL) DESC, (s.stl_aato_class IS NOT NULL) DESC, s.stl_effective_from DESC LIMIT 1)`;

/** Who asks, what he may, and the documents with their papers. */
@Injectable()
export class GstDocStore {
  constructor(
    readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  userId(): string | null {
    const id = this.requestContext.getUserId();
    return id && UUID.test(id) ? id : null;
  }

  deviceId(): string | null {
    return this.requestContext.getDeviceId() ?? null;
  }

  /** 403 AUTH_COMPANY_NOT_ALLOWED for another company than the login's. */
  assertCompany(companyId: string): void {
    if (companyId.toLowerCase() !== this.requestContext.getCompanyId()?.toLowerCase()) {
      gstRefuse(
        GST_DOC_CODES.COMPANY_NOT_ALLOWED,
        'This login does not work in the company asked for',
        'companyId',
      );
    }
  }

  async rightsOn(menuIds: readonly (number | null)[]): Promise<Map<number, MenuRights>> {
    const userId = this.userId();
    const ids = [...new Set(menuIds.filter((id): id is number => id !== null))];
    const rights = await Promise.all(
      ids.map((id) =>
        userId ? loadRights(this.prisma, userId, id) : Promise.resolve({ ...NO_RIGHTS }),
      ),
    );
    return new Map(ids.map((id, i) => [id, rights[i]]));
  }

  /** 403 with the form's own right code (SALES_RIGHT_POST, VCH_RIGHT_VIEW) unless every right is held on the document's own form. */
  assertRights(
    doc: GstDocRow,
    rights: ReadonlyMap<number, MenuRights>,
    needed: readonly MenuRight[],
  ): MenuRights {
    const held = (doc.menuId !== null && rights.get(doc.menuId)) || { ...NO_RIGHTS };
    const missing = needed.find((r) => !held[r]);
    if (missing) {
      const prefix =
        doc.menuId !== null && SALES_MENUS.includes(doc.menuId)
          ? 'SALES'
          : doc.menuId === EXPENSE_MENU
            ? 'EXP'
            : 'VCH';
      const message = `This user may not do this on ${doc.typeName} (menu ${doc.menuId ?? 'none'}: ${RIGHT_COLUMN[missing]} is not granted)`;
      throwForbidden(message, [
        { field: 'userId', message, code: `${prefix}_RIGHT_${missing.toUpperCase()}` },
      ]);
    }
    return held;
  }

  /** The one document a route names, of the login's own company. 404 GST_DOC_NOT_FOUND otherwise. */
  async one(key: GstDocKey, client: Client = this.prisma): Promise<GstDocRow> {
    const [row] = await this.load([key], client);
    if (!row) {
      gstRefuse(
        GST_DOC_CODES.NOT_FOUND,
        `No document ${key.gdrId} of ${key.accYear} in this company`,
        'gdrId',
      );
    }
    return row;
  }

  /**
   * Lock a document and its papers, then read it: always the document, register, e-invoice, e-way
   * bill. The bill's own edit and cancel take the same rows in the same order (readGstDocLocks), so
   * whoever comes second sees what the first one did, and nobody waits in a circle.
   */
  async lockOne(tx: Prisma.TransactionClient, key: GstDocKey): Promise<GstDocRow> {
    await lockGstDocumentRow(tx, key.gdrId, key.accYear);
    await lockGstRegisterRow(tx, key.gdrId, key.accYear);
    await tx.$queryRaw`
      SELECT gde_id FROM accounts.acc_voucher_doc_einvoice
       WHERE gde_gdr_id = ${key.gdrId}::uuid AND gde_acc_year = ${key.accYear}::char(9) AND gde_is_deleted = false FOR UPDATE`;
    await tx.$queryRaw`
      SELECT gdw_id FROM accounts.acc_voucher_doc_ewaybill
       WHERE gdw_gdr_id = ${key.gdrId}::uuid AND gdw_acc_year = ${key.accYear}::char(9) AND gdw_is_deleted = false FOR UPDATE`;
    return this.one(key, tx);
  }

  /** The documents named, in the order asked; one of another company or not there is left out. */
  async load(keys: readonly GstDocKey[], client: Client = this.prisma): Promise<GstDocRow[]> {
    const companyId = this.requestContext.getCompanyId();
    if (keys.length === 0 || !companyId) {
      return [];
    }
    return client.$queryRaw<GstDocRow[]>`
      SELECT g.gdr_id AS "gdrId", btrim(g.gdr_acc_year) AS "accYear", g.gdr_company_id AS "companyId", g.gdr_branch_id AS "branchId",
             b.br_name AS "branchName",
             COALESCE(vt.vchr_menu_id, rt.vchr_menu_id,
                      CASE COALESCE(vt.vchr_parent_id, vt.vchr_type_id) WHEN 3 THEN 12 WHEN 18 THEN 13 END)::int AS "menuId",
             COALESCE(vt.vchr_parent_id, vt.vchr_type_id)::int AS "baseTypeId",
             COALESCE(rt.vchr_type_name, vt.vchr_type_name) AS "typeName",
             g.gdr_source_module::text AS "sourceModule", g.gdr_tran_nature::text AS "tranNature",
             g.gdr_doc_flow::text AS "docFlow", g.gdr_doc_type::text AS "docType",
             g.gdr_source_doc_id AS "sourceDocId", g.gdr_voucher_id AS "voucherId", g.gdr_doc_no AS "docNo",
             to_char(g.gdr_doc_date, 'YYYY-MM-DD') AS "docDate",
             g.gdr_party_id AS "partyId", g.gdr_party_name AS "partyName", NULLIF(btrim(g.gdr_party_gstin), '') AS "partyGstin",
             g.gdr_bill_value AS "billValue", (g.gdr_doc_status = 'CANCELED') AS "billCancelled",
             COALESCE(NULLIF(btrim(b.br_gstin_no), ''), NULLIF(btrim(c.comp_gstin_no), '')) AS "sellerGstin",
             (g.gdr_doc_type IN ('DELIVERY_CHALLAN', 'CHALLAN') OR g.gdr_tran_nature::text = 'PURCHASE_RETURN') AS "neverEinvoice",
             (g.gdr_source_module::text = 'ACCOUNTS') AS "neverEway",
             to_char(g.gdr_doc_date + ${law('EINV_REPORT_DAYS')}::int - 1, 'YYYY-MM-DD') AS "lastDay",
             ${law('EINV_CANCEL_HOURS')}::int AS "einvCancelHours",
             ${law('EWAY_CANCEL_HOURS')}::int AS "ewayCancelHours",
             ${law('EWAY_EXTEND_HOURS')}::int AS "extendHours",
             ${law('EWAY_DOC_AGE_DAYS')}::int AS "docAgeDays",
             EXISTS (SELECT 1 FROM public.txn_transport_detail t
                      WHERE t.ttd_doc_id = g.gdr_source_doc_id AND t.ttd_acc_year = g.gdr_acc_year::char(9)
                        AND t.ttd_is_deleted = false AND t.ttd_distance_km > 0) AS "hasTransport",
             e.gde_id AS "eId", e.gde_status::text AS "eStatus", e.gde_irn AS "irn", e.gde_ack_no AS "ackNo", e.gde_ack_on AS "ackOn",
             e.gde_signed_qrcode AS "signedQr", e.gde_made_via AS "eMadeVia", e.gde_environment AS "eEnvironment",
             e.gde_amount_differs AS "eAmountDiffers", e.gde_portal_value AS "ePortalValue",
             e.gde_last_error_code AS "eCode", e.gde_last_message AS "eMessage", e.gde_attempt_count AS "eTries",
             e.gde_last_attempt_on AS "eLastTry", e.gde_next_attempt_on AS "eNextTry", e.gde_ask_first AS "eAskFirst",
             e.gde_claim_upto AS "eClaimUpto", e.gde_batch_id AS "eBatchId", e.gde_left_reason AS "eLeftReason",
             e.gde_cancelled_on AS "eCancelledOn", e.gde_cancelled_via AS "eCancelledVia", e.gde_cancel_reason AS "eCancelReason",
             w.gdw_id AS "wId", w.gdw_status::text AS "wStatus", w.gdw_no AS "ewbNo", w.gdw_generated_on AS "madeOn",
             COALESCE(w.gdw_extended_upto, w.gdw_valid_upto) AS "validUpto", w.gdw_vehicle_no AS "vehicleNo",
             w.gdw_generated_via AS "wMadeVia", w.gdw_environment AS "wEnvironment",
             w.gdw_amount_differs AS "wAmountDiffers", w.gdw_portal_value AS "wPortalValue",
             w.gdw_last_error_code AS "wCode", w.gdw_last_message AS "wMessage", w.gdw_attempt_count AS "wTries",
             w.gdw_last_attempt_on AS "wLastTry", w.gdw_next_attempt_on AS "wNextTry", w.gdw_ask_first AS "wAskFirst",
             w.gdw_claim_upto AS "wClaimUpto", w.gdw_batch_id AS "wBatchId", w.gdw_left_reason AS "wLeftReason",
             w.gdw_cancelled_on AS "wCancelledOn", w.gdw_cancelled_via AS "wCancelledVia", w.gdw_cancel_reason AS "wCancelReason"
        FROM unnest(${keys.map((k) => k.gdrId)}::uuid[], ${keys.map((k) => k.accYear)}::text[]) WITH ORDINALITY d(id, yr, ord)
        JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = d.id AND g.gdr_acc_year = d.yr
        JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = g.gdr_voucher_type_id
        -- LEFT: a type with no parent is its own base type
        LEFT JOIN accounts.acc_voucher_types rt ON rt.vchr_type_id = vt.vchr_parent_id
        JOIN public.branch_master b ON b.br_id = g.gdr_branch_id
        JOIN public.companys c ON c.comp_id = g.gdr_company_id
        -- LEFT: most documents need neither paper and have no row
        LEFT JOIN accounts.acc_voucher_doc_einvoice e
          ON e.gde_gdr_id = g.gdr_id AND e.gde_acc_year = g.gdr_acc_year AND e.gde_is_deleted = false
        LEFT JOIN accounts.acc_voucher_doc_ewaybill w
          ON w.gdw_gdr_id = g.gdr_id AND w.gdw_acc_year = g.gdr_acc_year AND w.gdw_is_deleted = false
       WHERE g.gdr_company_id = ${companyId}::uuid AND g.gdr_is_deleted = false
       ORDER BY d.ord`;
  }
}
