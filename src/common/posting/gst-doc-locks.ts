import { Prisma } from '@prisma/client';

type LocksClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * What the e-invoice and the e-way bill of one register row say about editing and cancelling it
 * (plan-einvoice-ewaybill-2026-12-31 E5 / E7, picture 16). Computed on every read, never stored.
 */
export interface GstDocLocks {
  /** A made e-invoice, alive on the portal. */
  irnLive: boolean;
  /** A made e-way bill whose time is not over. */
  ewbLive: boolean;
  /** A made e-way bill whose time is over: no edit, no transport change, but the bill may be cancelled. */
  ewbEnded?: boolean;
  /** The e-invoice was cancelled on the portal: the portal never takes that bill number again. */
  irnCancelled?: boolean;
  irnCancelledOn?: Date | null;
  leftOut?: boolean;
  inFile?: boolean;
  /** A send is going on this minute (claim not over). */
  beingSent?: boolean;
  /** Sent, or due to be sent, and no answer yet. */
  waiting?: boolean;
  irn?: string | null;
}

interface LockRow {
  irn_live: boolean | null;
  ewb_live: boolean | null;
  ewb_ended: boolean | null;
  irn_cancelled: boolean | null;
  irn_cancelled_on: Date | null;
  left_out: boolean | null;
  in_file: boolean | null;
  being_sent: boolean | null;
  waiting: boolean | null;
  irn: string | null;
}

/**
 * The first lock of everyone who changes the papers of a document, in a statement of its own. "E-way
 * bill made again" closes the old row and INSERTS a new one: whoever waited on the old row only
 * would go on without ever seeing the new one. The next statement after this lock sees it.
 *
 * NO KEY UPDATE, so that it does not hold up an insert that only refers to the register row.
 */
export async function lockGstRegisterRow(
  client: LocksClient,
  gdrId: string,
  accYear?: string | null,
): Promise<void> {
  const year = accYear ? Prisma.sql`AND gdr_acc_year = ${accYear}::char(9)` : Prisma.empty;
  await client.$queryRaw`
    SELECT gdr_id FROM accounts.acc_voucher_doc_register
     WHERE gdr_id = ${gdrId}::uuid ${year} FOR NO KEY UPDATE`;
}

/**
 * Read AND LOCK the live e-invoice and e-way rows of a register row (FOR UPDATE), so an edit or a
 * cancel and a send of the same bill wait for each other. Deleted rows are ignored. The register
 * row is locked first, as GstDocStore.lockOne does: always register, e-invoice, e-way bill.
 *
 * `accYear` keeps the read in one partition. Without it every partition's (gdr_id, acc_year) key is
 * probed once: the sales verbs carry only the register id, which is unique over all years.
 */
export async function readGstDocLocks(
  client: LocksClient,
  gdrId: string | null,
  accYear?: string | null,
): Promise<GstDocLocks> {
  if (!gdrId) {
    return { irnLive: false, ewbLive: false };
  }
  await lockGstRegisterRow(client, gdrId, accYear);
  const eYear = accYear ? Prisma.sql`AND gde_acc_year = ${accYear}::char(9)` : Prisma.empty;
  const wYear = accYear ? Prisma.sql`AND gdw_acc_year = ${accYear}::char(9)` : Prisma.empty;
  const [row] = await client.$queryRaw<LockRow[]>`
    WITH e AS (
      SELECT gde_status::text AS st, gde_irn AS irn, gde_cancelled_on AS cancelled_on, gde_claim_upto AS claim_upto,
             (gde_next_attempt_on IS NOT NULL OR gde_ask_first) AS due
        FROM accounts.acc_voucher_doc_einvoice
       WHERE gde_gdr_id = ${gdrId}::uuid ${eYear} AND gde_is_deleted = false
         FOR UPDATE
    ), w AS (
      SELECT gdw_status::text AS st, COALESCE(gdw_extended_upto, gdw_valid_upto) AS valid_upto, gdw_claim_upto AS claim_upto,
             (gdw_next_attempt_on IS NOT NULL OR gdw_ask_first) AS due
        FROM accounts.acc_voucher_doc_ewaybill
       WHERE gdw_gdr_id = ${gdrId}::uuid ${wYear} AND gdw_is_deleted = false
         FOR UPDATE
    )
    SELECT COALESCE(e.st = 'GENERATED', false) AS irn_live,
           COALESCE(w.st = 'GENERATED' AND (w.valid_upto IS NULL OR w.valid_upto >= now()), false) AS ewb_live,
           COALESCE(w.st = 'EXPIRED' OR (w.st = 'GENERATED' AND w.valid_upto < now()), false) AS ewb_ended,
           COALESCE(e.st = 'CANCELED', false) AS irn_cancelled, e.cancelled_on AS irn_cancelled_on,
           (COALESCE(e.st = 'LEFT_OUT', false) OR COALESCE(w.st = 'LEFT_OUT', false)) AS left_out,
           (COALESCE(e.st = 'IN_FILE', false) OR COALESCE(w.st = 'IN_FILE', false)) AS in_file,
           (COALESCE(e.claim_upto > now(), false) OR COALESCE(w.claim_upto > now(), false)) AS being_sent,
           (COALESCE(e.st IN ('PENDING', 'FAILED') AND e.due, false)
             OR COALESCE(w.st IN ('PENDING', 'FAILED') AND w.due, false)) AS waiting,
           e.irn
      FROM (SELECT 1) one
      -- one row always comes back: a bill can have either paper, both or none
      LEFT JOIN e ON true
      LEFT JOIN w ON true
     LIMIT 1`;
  return {
    irnLive: row?.irn_live ?? false,
    ewbLive: row?.ewb_live ?? false,
    ewbEnded: row?.ewb_ended ?? false,
    irnCancelled: row?.irn_cancelled ?? false,
    irnCancelledOn: row?.irn_cancelled_on ?? null,
    leftOut: row?.left_out ?? false,
    inFile: row?.in_file ?? false,
    beingSent: row?.being_sent ?? false,
    waiting: row?.waiting ?? false,
    irn: row?.irn ?? null,
  };
}
