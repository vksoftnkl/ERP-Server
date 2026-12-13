import { Prisma } from '@prisma/client';
import type {
  StockBucket,
  StockVoucherCancelResult,
  StockVoucherPayload,
  StockVoucherStatus,
} from '../../stock-voucher/types/stock-voucher.types';

/**
 * The link a TRANSFER_IN must carry back to its despatch.
 *
 * `ck_svh_transfer_in_link` enforces the id, and the engine matches the
 * receipt's lines against that despatch's transit rows. They are constants
 * rather than payload fields for that reason: a receipt that names some other
 * module's document is not a receipt, and there is nothing for the client to
 * choose here.
 */
export const TRANSFER_LINK_SRC_MODULE = 'STOCK';
export const TRANSFER_LINK_SRC_DOC_TYPE = 'STOCK_VOUCHER';

/**
 * BO-I07 (owner 13-12) — which screen a TRANSFER_OUT belongs to, and so whose
 * rights judge it: GODOWN = Godown Transfer (menu 41), BRANCH = Branch
 * Outward (menu 192).
 */
export type TransferKind = 'GODOWN' | 'BRANCH';

/**
 * Decided exactly as the engine (`v_same := svh_to_branch_id IS NULL OR
 * svh_to_branch_id = svh_branch_id`) and the two list grids (183 Godown
 * Transfer, 184 Branch Outward) decide it: another branch named = BRANCH.
 */
export function transferKindOf(
  toBranchId: string | null | undefined,
  branchId: string | null | undefined,
): TransferKind {
  // Review NIT 4: a uuid may arrive in either case; Postgres compares values.
  return toBranchId && toBranchId.toLowerCase() !== (branchId ?? '').toLowerCase()
    ? 'BRANCH'
    : 'GODOWN';
}

/**
 * Review NIT 3 — the godown transfers of the `svh` alias: every TRANSFER_OUT
 * that is not a branch outward (the NOT of grid 184's test, as the /txn/adjacent
 * split). For StockVoucherService.list's `scope`.
 */
export const GODOWN_TRANSFER_SCOPE_SQL = Prisma.sql`AND NOT (svh.svh_to_branch_id IS NOT NULL AND svh.svh_to_branch_id <> svh.svh_branch_id)`;

/**
 * One `stock_transit` row as the screens read it.
 *
 * `remainingQty` is `sent − received − damage`, which is also what the
 * GENERATED `stt_short_qty` holds — the same figure under two names because it
 * means two different things depending on when you ask. While the transfer is
 * open it is what is still owed; once it closes it is what was lost.
 */
export interface StockTransitRow {
  sttId: string;
  status: string;
  itemId: string;
  itemCode: string | null;
  itemName: string;
  lotId: string;
  batchNo: string | null;
  expiryDate: string | null;
  toGodownId: string;
  toGodownName: string | null;
  bucket: StockBucket;
  baseUomId: string;
  unitName: string | null;
  sentQty: number;
  receivedQty: number;
  damageQty: number;
  /** sent − received − damage. What a second receipt must open with. */
  remainingQty: number;
  costRate: number;
  /** The without-tax cost, stamped at despatch too (REVIEW's `stt_cost_rate_wot`). */
  costRateWot: number;
  transitValue: number;
  lrNo: string | null;
  vehicleNo: string | null;
  expectedOn: string | null;
  sentOn: string | null;
  receivedOn: string | null;
}

/**
 * §4.3 — what the despatch answers with.
 *
 * `sameBranch` is the whole point of the shape: forms 3 and 4 are one endpoint,
 * the engine decides which happened by looking at `svh_to_branch_id`, and the
 * screen cannot know how to finish until it is told. `status` is read back off
 * the row, never assumed from the request.
 */
export interface StockTransferDespatchResult extends StockVoucherPayload {
  /** true = godown → godown, POSTED, no transit row. false = a lorry left. */
  sameBranch: boolean;
  status: StockVoucherStatus;
  /** Ledger rows written: 2 per line same-branch, 1 per line inter-branch. */
  ledgerRows: number;
  transitRows: number;
  transit: StockTransitRow[];
}

/** §6 — one line of the receipt screen, opened at the REMAINDER. */
export interface StockTransferPrefillRow extends StockTransitRow {
  /** The line number the receipt grid should give this row. */
  lineNo: number;
}

export interface StockTransferPrefill {
  outVoucher: {
    svhId: string;
    accYear: string;
    refno: string;
    docDate: string;
    status: StockVoucherStatus;
    fromBranchId: string;
    /** Notes 154 #3 — the names, so the receipt screen reads no master for them. */
    fromBranchName: string | null;
    fromGodownId: string | null;
    fromGodownName: string | null;
    toBranchId: string | null;
    toGodownId: string | null;
    toGodownName: string | null;
  };
  rows: StockTransferPrefillRow[];
}

/**
 * Notes 154 #1 — one inbound worklist row: a transit row, the despatch it
 * belongs to (enough to open the prefill: outVoucherId + outAccYear) and who
 * sent it.
 */
export interface StockTransferInboundRow extends StockTransitRow {
  outVoucherId: string;
  /** The DESPATCH's year, which prefill takes — not always the receipt's. */
  outAccYear: string;
  outRefno: string | null;
  fromBranchId: string;
  fromBranchName: string | null;
  fromGodownName: string | null;
  daysInFlight: number;
}

/**
 * Notes 154 #1 — GET /stock/transfer/receive: a receipt read back, the shape
 * of the transfer GET (header, lines, transit). The header also names the
 * despatch it answers — linkSrcDocId / linkSrcAccYear are already on it — and
 * the branch that sent it; `transit` is that despatch's rows, so a reopened
 * draft can see what is still owed.
 */
export interface StockTransferReceiptPayload extends StockVoucherPayload {
  header: StockVoucherPayload['header'] & {
    /** The despatch's printed number (svh_refno of linkSrcDocId). */
    linkSrcRefno: string | null;
    /** The despatch's own branch — where the stock came from. */
    fromBranchId: string | null;
    fromBranchName: string | null;
  };
  transit: StockTransitRow[];
}

/**
 * §8.2 — BOTH documents, because the receipt closing does not mean the transfer
 * closed. The OUT flips to RECEIVED only when no transit row of it has anything
 * left; a short keeps it open on purpose, and that is the loss report.
 */
export interface StockTransferReceiveResult {
  inVoucher: StockVoucherPayload & { ledgerRows: number; status: StockVoucherStatus };
  outVoucher: {
    svhId: string;
    accYear: string;
    refno: string;
    status: StockVoucherStatus;
    /** true when every transit row of the OUT is settled. */
    closed: boolean;
  };
  transit: StockTransitRow[];
}

/** §1.1 — what a short settlement answers with. */
export interface StockTransferSettleShortResult {
  outVoucher: { svhId: string; accYear: string; refno: string; status: StockVoucherStatus };
  /** Transit rows flipped PARTIAL → RECEIVED with their short kept. */
  rowsSettled: number;
  shortQty: number;
  shortValue: number;
  /** The DR reason / CR INVENTORY voucher under PERPETUAL; null under PERIODIC or when nothing was short. */
  accountsVoucherId: string | null;
  accountsVoucherRefno: string | null;
  transit: StockTransitRow[];
}

/** §9.2 — a same-branch cancel, with the shape it reversed named explicitly. */
export interface StockTransferCancelResult extends StockVoucherCancelResult {
  sameBranch: boolean;
}
