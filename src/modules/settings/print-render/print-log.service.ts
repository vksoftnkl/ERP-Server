import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { ACC_YEAR_PATTERN, PlgOutputMode, PlgStatus } from './print-render.constants';
import { businessTodayFor, yearHoldingDate } from '../../txn-date/business-day';
import { accYearOf } from '../../till/till-dates';

/**
 * §7 — every render, one row per COPY, immutable.
 *
 * ── WHY A ROW PER COPY AND NOT PER RENDER ──────────────────────────────────
 *
 * Because that is what was printed. A tax invoice goes out as ORIGINAL,
 * DUPLICATE and TRIPLICATE, and `plg_copy_label` "records what was printed on
 * the paper". A single row saying "3 copies" cannot answer the only question
 * anybody asks of this table — which copy went where, and was the duplicate
 * ever issued.
 *
 * ── A REPRINT IS NOT A STATUS TRANSITION ───────────────────────────────────
 *
 * This table IS the record of printing. `sale_bill.sb_print_count` and its
 * siblings stay a denormalised cache of `COUNT(*)` over it, never the truth,
 * and nothing here writes them — save the till's Z counters (notes 117 §7,
 * PRINT_COUNTERS below): a PRINT of a TILL_SESSION_Z / TILL_DAY_Z bumps
 * `tss_print_count` / `tbd_print_count` once per render, so the Z itself can
 * say "REPRINT n" — and since notes 135 a TILL_MOVEMENT / TILL_REMIT bumps
 * `tcm_print_count` (and since delivery tracking P5 a GATE_PASS bumps
 * `sdn_print_count`; since Sales DC P5 a DELIVERY_CHALLAN bumps
 * `sdc_print_count` and a DC_RETURN `sdr_print_count`). Swallowed like the log:
 * a counter never fails a print.
 *
 * ── IMMUTABLE MEANS IMMUTABLE ──────────────────────────────────────────────
 *
 * There is no update and no delete in this file, and the model has no
 * `_is_deleted`, no `_modified_on` and no `_sync_date` to support one. Correcting
 * the record means appending to it.
 *
 * ── WHY A FAILED LOG DOES NOT FAIL A PRINT ─────────────────────────────────
 *
 * The paper is already out of the printer by the time this runs. Throwing here
 * would turn a successful print into a 500, the operator would print again, and
 * the table this exists to keep honest would end up with two renders logged as
 * one — or with none, and a customer holding an invoice the system denies
 * issuing. So every failure here is logged loudly and swallowed, and the
 * missing-partition case, which is the one that actually happens, is repaired
 * and retried rather than reported.
 */

export interface PrintLogEntry {
  /** The RENDER's accounting year — the partition this row lands in. */
  accYear: string;
  companyId: string;
  branchId: string | null;
  deviceId: string | null;
  srcModule: string;
  srcDocType: string;
  srcDocId: string | null;
  /** The DOCUMENT's year. A reprint of last year's bill is logged this year. */
  srcAccYear: string | null;
  purposeId: string;
  templateId: string;
  versionId: string;
  printerId: string | null;
  outputMode: PlgOutputMode;
  copyNo: number;
  copyLabel: string | null;
  lang: string | null;
  /** The answers to ptv_params — ONE object for the whole render. */
  params: Record<string, unknown> | null;
  status: PlgStatus;
  error: string | null;
  pageCount: number | null;
  byteCount: number | null;
  durationMs: number | null;
  printedBy: string | null;
}

/**
 * Notes 117 §7 — the documents whose own print counter this log keeps, by
 * `plg_src_doc_type` (the purpose's ppo_doc_type). One bump per PRINT render
 * (its copy 1), never for a preview or a file.
 */
const PRINT_COUNTERS: Readonly<Record<string, (docId: string, accYear: string) => Prisma.Sql>> = {
  TILL_SESSION_Z: (docId, accYear) => Prisma.sql`
    UPDATE accounts.till_session SET tss_print_count = tss_print_count + 1
     WHERE tss_id = ${docId}::uuid AND tss_acc_year = ${accYear}::char(9)`,
  TILL_DAY_Z: (docId, accYear) => Prisma.sql`
    UPDATE accounts.till_business_day SET tbd_print_count = tbd_print_count + 1
     WHERE tbd_id = ${docId}::uuid AND tbd_acc_year = ${accYear}::char(9)`,
  // Notes 135: the movement slip and the remittance memo, so a second print says REPRINT.
  TILL_MOVEMENT: (docId, accYear) => Prisma.sql`
    UPDATE accounts.till_cash_movement SET tcm_print_count = tcm_print_count + 1
     WHERE tcm_id = ${docId}::uuid AND tcm_acc_year = ${accYear}::char(9)`,
  TILL_REMIT: (docId, accYear) => Prisma.sql`
    UPDATE accounts.till_cash_movement SET tcm_print_count = tcm_print_count + 1
     WHERE tcm_id = ${docId}::uuid AND tcm_acc_year = ${accYear}::char(9)`,
  // Delivery tracking P5: the gate pass (purpose GATE_PASS, doc type
  // DELIVERY_NOTE), so a second print says DUPLICATE (head.copy_mark) and the
  // note's get answers sdnPrintCount > 0.
  DELIVERY_NOTE: (docId, accYear) => Prisma.sql`
    UPDATE sales.sale_delivery_note SET sdn_print_count = sdn_print_count + 1
     WHERE sdn_id = ${docId}::uuid AND sdn_acc_year = ${accYear}::char(9)`,
  // Sales DC P5: the challan (purpose DELIVERY_CHALLAN) and the challan return
  // (purpose DC_RETURN), so a second print says REPRINT (header.reprint_mark of
  // sales.dc.header / sales.dcr.header) and their /get answers sdcPrintCount /
  // sdrPrintCount > 0. Once per printed document, as above.
  DELIVERY_CHALLAN: (docId, accYear) => Prisma.sql`
    UPDATE sales.sale_dc SET sdc_print_count = sdc_print_count + 1
     WHERE sdc_id = ${docId}::uuid AND sdc_acc_year = ${accYear}::char(9)`,
  DC_RETURN: (docId, accYear) => Prisma.sql`
    UPDATE sales.sale_dc_return SET sdr_print_count = sdr_print_count + 1
     WHERE sdr_id = ${docId}::uuid AND sdr_acc_year = ${accYear}::char(9)`,
};

@Injectable()
export class PrintLogService {
  private readonly logger = new Logger(PrintLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The accounting year the RENDER happened in.
   *
   * The company's year holding today (the business day, company cut-off), with
   * `fiscal_years.fy_is_current` only when no year holds it (txn date rule
   * decision 63: Start New Year never moves the flag, so from 01/04 the new
   * year holds today while the flag still names the old one).
   *
   * The April–March fallback is for the render that happens before any year
   * exists — a fresh install's first print — and is the Indian financial year
   * of today on the shop's clock.
   */
  async currentAccYear(companyId: string, fallback: string | null): Promise<string> {
    let today: string | null = null;
    try {
      today = await businessTodayFor(this.prisma, { companyId });
      const current = await yearHoldingDate(this.prisma, companyId, today);
      if (current && ACC_YEAR_PATTERN.test(current.fyYearName)) {
        return current.fyYearName;
      }
    } catch (error) {
      this.logger.warn(
        `Could not read the current fiscal year for company ${companyId}: ` +
          `${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (fallback && ACC_YEAR_PATTERN.test(fallback)) return fallback;

    // The shop's calendar day (Asia/Kolkata is UTC+05:30) when the database could not say.
    return accYearOf(today ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  }

  /** One row per copy, written together. Returns the ids, or [] if it could not. */
  async record(entries: readonly PrintLogEntry[]): Promise<string[]> {
    if (entries.length === 0) return [];

    try {
      const ids = await this.insert(entries);
      await this.bumpPrintCounters(entries);
      return ids;
    } catch (error) {
      if (this.isMissingPartition(error)) {
        const accYear = entries[0].accYear;
        this.logger.warn(
          `public.print_log has no partition for ${accYear} — creating it and retrying. ` +
            'A new accounting year needs fn_create_printing_partitions before its first print.',
        );
        try {
          await this.createPartition(accYear);
          const ids = await this.insert(entries);
          await this.bumpPrintCounters(entries);
          return ids;
        } catch (retryError) {
          this.reportSwallowed(entries, retryError);
          return [];
        }
      }

      this.reportSwallowed(entries, error);
      return [];
    }
  }

  /** PRINT_COUNTERS: one bump per printed document (copy 1 of a SUCCESS PRINT). */
  private async bumpPrintCounters(entries: readonly PrintLogEntry[]): Promise<void> {
    for (const entry of entries) {
      const counter = PRINT_COUNTERS[entry.srcDocType];
      if (
        !counter ||
        (entry.outputMode !== 'PRINT' && entry.outputMode !== 'REPRINT') ||
        entry.status !== 'SUCCESS' ||
        entry.copyNo !== 1 ||
        !entry.srcDocId ||
        !entry.srcAccYear
      ) {
        continue;
      }
      try {
        await this.prisma.$executeRaw(counter(entry.srcDocId, entry.srcAccYear));
      } catch (error) {
        this.logger.error(
          `Could not bump the print count of ${entry.srcDocType} ${entry.srcDocId}: ` +
            `${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private async insert(entries: readonly PrintLogEntry[]): Promise<string[]> {
    const written = await this.prisma.$transaction(
      entries.map((entry) =>
        this.prisma.printLog.create({
          data: {
            plgAccYear: entry.accYear,
            plgCompanyId: entry.companyId,
            plgBranchId: entry.branchId,
            plgDeviceId: entry.deviceId,
            plgSrcModule: entry.srcModule,
            plgSrcDocType: entry.srcDocType,
            plgSrcDocId: entry.srcDocId,
            plgSrcAccYear: entry.srcAccYear,
            plgPurposeId: entry.purposeId,
            plgTemplateId: entry.templateId,
            // The point of the whole versioning design: a real FK to the exact
            // bytes that were rendered, so "what did this bill look like" is
            // enforced rather than snapshotted and hoped for.
            plgVersionId: entry.versionId,
            plgPrinterId: entry.printerId,
            plgOutputMode: entry.outputMode,
            plgCopyNo: entry.copyNo,
            plgCopyLabel: entry.copyLabel,
            plgLang: entry.lang,
            plgParams: (entry.params ?? Prisma.JsonNull) as Prisma.InputJsonValue,
            plgStatus: entry.status,
            plgError: entry.error,
            plgPageCount: entry.pageCount,
            plgByteCount: entry.byteCount,
            plgDurationMs: entry.durationMs,
            plgPrintedBy: entry.printedBy,
          },
          select: { plgId: true },
        }),
      ),
    );

    return written.map((row) => row.plgId);
  }

  private async createPartition(accYear: string): Promise<void> {
    if (!ACC_YEAR_PATTERN.test(accYear)) {
      throw new Error(`'${accYear}' is not an accounting year, so no partition can be made for it`);
    }
    // The function is what §0 provides for exactly this, and it validates the
    // year's shape again on its own side.
    await this.prisma
      .$executeRaw`SELECT public.fn_create_printing_partitions(${accYear}::character(9))`;
  }

  private isMissingPartition(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /no partition of relation .*print_log.* found/i.test(message);
  }

  /**
   * A swallowed failure, said out loud.
   *
   * The message carries what the row WOULD have said, because the alternative
   * to a log line here is no record of the print anywhere at all.
   */
  private reportSwallowed(entries: readonly PrintLogEntry[], error: unknown): void {
    const first = entries[0];
    this.logger.error(
      `print_log could not be written for ${entries.length} copy/copies of ` +
        `${first.srcModule}/${first.srcDocType}/${first.srcDocId ?? '-'} ` +
        `(version ${first.versionId}, ${first.outputMode}): ` +
        `${error instanceof Error ? error.message : String(error)}. ` +
        'The render itself succeeded and the paper is out; this is a hole in the print history, ' +
        'not a failed print.',
      error instanceof Error ? error.stack : undefined,
    );
  }
}
