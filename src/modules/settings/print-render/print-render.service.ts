import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, PrintTemplate, PrintTemplateDataset, PrintTemplateVersion } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { PackLabelChecks } from './pack-label-checks';
import {
  buildSettingsErrorResponse,
  throwSettingsBadRequest,
  throwSettingsNotFound,
  throwUnprocessable,
} from 'src/common/utils/module-service.utils';
import { PrintTemplateAssignmentService } from '../print-template-assignment/print-template-assignment.service';
import { DatasetRunError, DatasetRunnerService } from './data/dataset-runner.service';
import {
  LabelRunBinds,
  labelBindValues,
  labelLineAnswers,
  labelLineCode,
} from './data/label-sql-binds';
import { RenderParamError, readParamSpecs, resolveRenderParams } from './data/render-params';
import {
  PrintRenderDefinitionError,
  buildDefinition,
  buildDefinitionFromBody,
  labelSheetOf,
} from './definition/definition-from-version';
import {
  STICKER_LABEL_DATASET_NAME,
  STICKER_LABEL_PROVIDER_CODE,
  stickerSampleRows,
} from './data/providers/sticker-label.provider';
import { isUsableDpi, moduleWidthMm } from './engine/label/bar-snap';
import { LabelSheetSpec, cellTransform, impose } from './engine/label/label-sheet';
import { LayoutPage } from './engine/layout/layout-tree.types';
import { LabelBarcodeFit, LabelSheetCell } from './engine/renderers/pdfkit.renderer';
import { OutputMode, TemplateDefinition } from './definition/template-definition.schema';
import { LayoutEngine } from './engine/layout/layout.engine';
import { LayoutTree } from './engine/layout/layout-tree.types';
import { EscPRenderer } from './engine/renderers/grid/escp.renderer';
import { EscPosRenderer } from './engine/renderers/grid/escpos.renderer';
import { PdfKitRenderer } from './engine/renderers/pdfkit.renderer';
import { IRenderer } from './engine/renderers/renderer.types';
import { PrintLogEntry, PrintLogService } from './print-log.service';
import {
  ACC_YEAR_PATTERN,
  IMPLEMENTED_RENDERERS,
  LAYOUT_MODE_FOR_RENDERER,
  MAX_COPIES,
  RENDERER_FOR_LAYOUT_MODE,
  RENDERER_FOR_OUTPUT_MODE,
  RENDER_COPY_TIMEOUT_MS,
  RENDER_TIMEOUT_MS,
  RecordableOutputMode,
} from './print-render.constants';
import {
  PrintRenderErrorDetail,
  PrintRenderErrorResponse,
  RenderContext,
  RenderOutcome,
  RenderWarning,
  ResolvedDataset,
} from './types/print-render-api.types';
import { PrintRenderErrorCode } from './types/print-render-error-codes';

/**
 * §8 — the renderer.
 *
 * The piece the whole printing subsystem is arranged around: it takes a
 * REVISION's body, runs the datasets that revision declares, and returns a PDF
 * or an ESC/POS stream.
 *
 * ── ONE SEQUENCE, TWO ENTRY POINTS ─────────────────────────────────────────
 *
 * `preview` and `print` differ in three things and nothing else: where the
 * revision comes from (named, or resolved through the assignment ladder),
 * whether an unsaved body may stand in for the stored one, and whether the
 * result is written to print_log. Everything between — parameters, datasets,
 * layout, renderer, copies — is one path, called from both. A second copy of
 * that path is precisely how a preview starts disagreeing with the print, which
 * is the failure this module exists to make impossible.
 *
 * ── WHY THE SERVER AND NOT THE CLIENT ──────────────────────────────────────
 *
 * 3.0 rendered on the client, and the result was that every template existed
 * twice — once in the designer and once in whatever the printer actually got —
 * with no way to tell which was authoritative. The body lives on the version
 * precisely so `print_log.plg_version_id` can point at the exact bytes that
 * were rendered; a client-side renderer would make that pointer a claim about
 * something the server never saw.
 */

/** STICKER_BARCODE_TOO_WIDE's detail: the job line, the wording's params, the figures. */
type BarcodeTooWideDetail = PrintRenderErrorDetail & {
  line?: number;
  params: Record<string, string | number>;
  meta: Record<string, unknown>;
};

/** PRINT_RENDER_LABEL_SQL_NO_ROW's detail (owner 19-12), shaped as STICKER_BARCODE_TOO_WIDE's. */
type LabelSqlNoRowDetail = BarcodeTooWideDetail;

/** A prompt refusal of one sticker line (a label design with SQL): the job line rides along. */
type LineParamErrorDetail = PrintRenderErrorDetail & { line?: number };

/**
 * One label line's own data on the SQL label path (owner 19-12): its SQL
 * datasets' first rows and the prompts they were bound with.
 */
interface LabelLineData {
  readonly data: Record<string, unknown>;
  readonly params: Record<string, unknown>;
}

/** Sticker lines whose SQL runs at once (the read-only pool holds 10). */
const LABEL_SQL_CONCURRENCY = 4;

/** `items` mapped `limit` at a time, results in item order. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

/** The symbology as a person names it, for a refusal's words. */
const SYMBOLOGY_NAMES: Readonly<Record<string, string>> = {
  code128: 'Code 128',
  ean13: 'EAN-13',
  ean8: 'EAN-8',
  upca: 'UPC-A',
  upce: 'UPC-E',
  code39: 'Code 39',
  code93: 'Code 93',
  itf14: 'ITF-14',
  interleaved2of5: 'Interleaved 2 of 5',
  gs1_128: 'GS1-128',
  codabar: 'Codabar',
};

/** WhatsApp decision 16: the design a WhatsApp PDF uses, tried in this order. */
export const WHATSAPP_ASSIGNMENT_LADDER = ['WHATSAPP', 'PDF', 'PRINT'] as const;

/** The ladder's "nothing assigned at this mode" (PTA NONE_RESOLVES is a 404). */
function isNotFound(error: unknown): boolean {
  return error instanceof NotFoundException;
}

interface RevisionBundle {
  readonly template: PrintTemplate;
  readonly version: PrintTemplateVersion;
  readonly datasets: PrintTemplateDataset[];
}

export interface PreviewRequest {
  readonly versionId: string;
  readonly context: RenderContext;
  readonly params: Record<string, unknown>;
  readonly outputMode?: OutputMode;
  readonly copies?: number;
  readonly copyLabels?: readonly string[];
  /** An unsaved body, allowed only against a DRAFT revision. */
  readonly body?: Record<string, unknown>;
  /**
   * SEVERAL documents in one file — a list screen printing what it has ticked.
   *
   * Left out, the render is of `context.docId`, which is the single-document
   * case and by far the common one. Given, it replaces it: each id gets its own
   * dataset pass and its own layout, and the pages are merged the way copies
   * already are. The company, the year and the design are one value for the
   * whole batch, so every document in it has to share them.
   */
  readonly docIds?: readonly string[];
}

export interface PrintRequest {
  readonly purposeId: string;
  /** Defaults to the purpose's own ppo_src_module. */
  readonly srcModule?: string;
  /** Defaults to the purpose's own ppo_doc_type. */
  readonly srcDocType?: string;
  readonly context: RenderContext;
  readonly params: Record<string, unknown>;
  readonly outputMode?: OutputMode;
  /**
   * §5's vocabulary (PRINT | PREVIEW | PDF | EMAIL | WHATSAPP | ESCPOS), which
   * is a RESOLUTION AXIS: a counter may be assigned one design for the paper it
   * prints and another for the PDF it mails. Distinct from `outputMode` above,
   * which names a renderer.
   */
  readonly assignmentOutputMode?: string;
  readonly copies?: number;
  readonly isReprint?: boolean;
}

export interface RecordPrintRequest {
  /** The revision the popup rendered — what `plg_version_id` points at. */
  readonly versionId: string;
  readonly context: RenderContext;
  /** A batch. Left out, the print was of `context.docId`. */
  readonly docIds?: readonly string[];
  readonly outputMode: RecordableOutputMode;
  /** The whole render's, as the client read them off the response. */
  readonly pageCount?: number;
  readonly byteCount?: number;
}

/** One sticker line as the label path lays it out (plan §4.4). */
export interface LabelRunRow {
  /** The `label` dataset's row: the keys of STICKER_LABEL_FIELDS. */
  readonly row: Record<string, unknown>;
  /** How many of this label (1-9,999). */
  readonly labels: number;
  /**
   * The sticker job line this row prints (1-based), named on a refusal about
   * it (STICKER_BARCODE_TOO_WIDE `line`). Left out by the previews.
   */
  readonly lineNo?: number;
  /**
   * Owner 19-12: what the line knows beyond its label row — item, unit
   * (item_unit_conversion id), lot, batch and the job's price level — which
   * a design's SQL datasets bind (label-sql-binds.ts). Left out = all null.
   */
  readonly binds?: LabelRunBinds;
}

export interface LabelRenderRequest {
  readonly versionId: string;
  readonly context: RenderContext;
  /** Empty = the SAMPLE rows of stickers.label, 2 labels each (the designer's Preview). */
  readonly rows: readonly LabelRunRow[];
  /** First cell on a SHEET (labels down > 1); a roll always starts at 1. */
  readonly startAt?: number | null;
  /** The printer's own dpi when Qt reports it; else the design's snap dpi. */
  readonly printDpi?: number | null;
  /** An unsaved body, DRAFT revisions only (as /preview). */
  readonly body?: Record<string, unknown>;
  /** One label as a person reads it, alone on its page (the sticker preview pane). */
  readonly singleLabel?: boolean;
  /** Bands built in code standing in for the stored ones (Test print). */
  readonly bands?: TemplateDefinition['bands'];
  /**
   * Kit phase 1 B2 (review SHOULD-FIX 7, user 2026-12-09): run a PACK_LABEL
   * design's legal checks (STICKER_PACK_FIELD_MISSING,
   * STICKER_NETQTY_TOO_SMALL). true only where a design is made and checked
   * — the designer's Preview and the sticker preview; a sticker job's print,
   * reprint and resend leave it out, so no counter is asked Continue / Stop
   * on every job. Never with `bands` (Test print).
   *
   * E09 / E11 (2026-12-16): the same previews also get a note when a
   * barcode is printed at a narrower bar than its design asks, to fit its
   * box ("set 2 dots in the design"); a job narrows it without a word.
   */
  readonly packChecks?: boolean;
  /**
   * Owner 19-12 (D4): the designer's Preview answers to the revision's
   * prompts. Read only with `rows` empty and only by a design with SQL
   * datasets: answered, its SQL runs with them and each row it returns is
   * laid out as one label (2 each, as the SAMPLE rows); unanswered, the
   * SAMPLE rows print with the SQL run at the prompts' defaults.
   */
  readonly params?: Record<string, unknown>;
}

export interface LabelRenderOutcome extends RenderOutcome {
  readonly labelCount: number;
  /** The dpi the page and the bars were snapped to. */
  readonly printDpi: number;
  /** The start cell actually used (1 on a roll). */
  readonly startAt: number;
  readonly sheet: LabelSheetSpec;
}

export interface PrintOutcome extends RenderOutcome {
    readonly printLogIds: readonly string[];
    readonly assignment: {
    readonly ptaId: string;
    readonly scope: string;
    readonly printerName: string | null;
    readonly printerSource: string;
    readonly outputMode: string;
  };
}

@Injectable()
export class PrintRenderService {
  private readonly logger = new Logger(PrintRenderService.name);

  private readonly renderers: Readonly<Partial<Record<OutputMode, IRenderer>>>;

  /** The label path draws through the PDF renderer's own label method. */
  private readonly pdfRenderer: PdfKitRenderer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly datasetRunner: DatasetRunnerService,
    private readonly assignments: PrintTemplateAssignmentService,
    private readonly printLog: PrintLogService,
    private readonly layout: LayoutEngine,
    pdf: PdfKitRenderer,
    escpos: EscPosRenderer,
    escp: EscPRenderer,
    // Kit phase 1 B2. Optional so the engine's own specs build the service without it.
    @Optional() private readonly packChecks?: PackLabelChecks,
  ) {
    this.renderers = { PDF: pdf, ESCPOS: escpos, ESCP_DOTMATRIX: escp };
    this.pdfRenderer = pdf;
  }

  // ─── Preview ───────────────────────────────────────────────────────────

  /**
   * Render a named revision — the designer's Preview.
   *
   * Nothing is logged. A preview is not a render of record: it is not on paper,
   * nobody received it, and a designer iterating a layout would put fifty rows
   * into an immutable table that exists to answer "what did the customer get".
   */
  async preview(request: PreviewRequest): Promise<RenderOutcome> {
    const bundle = await this.loadVersion(request.versionId, request.context.companyId);

    // Sticker printing S-P1 (plan §4.4): a label design previews through the
    // ONE label path — the SAMPLE rows of stickers.label, imposed on the
    // worked-out page — never as a one-page document.
    if (labelSheetOf(bundle.version)) {
      return this.renderLabelBundle(bundle, {
        versionId: request.versionId,
        context: request.context,
        rows: [],
        ...(request.body ? { body: request.body } : {}),
        // The designer is where a pack label's legal checks are shown.
        packChecks: true,
        // Owner 19-12 (D4): a design with SQL datasets runs them with these.
        params: request.params,
      });
    }

    const context = await this.withCurrentAccYear(request.context);

    const definition = request.body
      ? this.buildFromUnsavedBody(bundle, request.body)
      : this.build(bundle);

    return this.renderDefinition({
      bundle,
      definition: definition.definition,
      layoutMode: definition.layoutMode,
      context,
      params: request.params,
      requestedMode: request.outputMode,
      copies: request.copies ?? 1,
      copyLabels: request.copyLabels ?? [],
      docType: 'PREVIEW',
      ...(request.docIds && request.docIds.length > 0 ? { docIds: request.docIds } : {}),
    });
  }

  // ─── Labels (sticker printing S-P1) ────────────────────────────────────

  /**
   * THE label path (plan §4.4, decision 24): the designer's Preview of a label
   * design, the sticker jobs, the sticker preview and Test print all render
   * here, so what the designer shows is what the printer gets.
   *
   *   1. the definition is built from the revision with the paper = ONE label
   *      (w × h, margins 0) — the label as a person reads it;
   *   2. each row is laid out once with the `label` dataset = that row (once
   *      per copy only when the body reads `copy_no`);
   *   3. the labels are imposed across, then down, continuing in the free
   *      cells, from `startAt` on a sheet; the last page's spare cells blank;
   *   4. cell origins and the page are whole dots of the print dpi, and a
   *      linear barcode with `moduleDots` becomes vector bars on whole dots.
   *
   * Nothing is logged here: a sticker job is its own log (decision 25).
   */
  async renderLabels(request: LabelRenderRequest): Promise<LabelRenderOutcome> {
    const bundle = await this.loadVersion(request.versionId, request.context.companyId);
    return this.renderLabelBundle(bundle, request);
  }

  private async renderLabelBundle(
    bundle: RevisionBundle,
    request: LabelRenderRequest,
  ): Promise<LabelRenderOutcome> {
    const stored = labelSheetOf(bundle.version);
    if (!stored) {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'This design has no label sheet',
        [
          {
            field: 'versionId',
            code: PrintRenderErrorCode.LABEL_SHEET_MISSING,
            message:
              `Revision ${bundle.version.ptvRevNo} of ${bundle.template.ptlCode} has no label sheet ` +
              '(label size, across, down, dpi), so it cannot be printed as labels.',
          },
        ],
      );
    }
    const context = await this.withCurrentAccYear(request.context);
    const dpi = isUsableDpi(request.printDpi) ? Math.round(request.printDpi) : stored.dpi;

    // The sticker preview pane shows one label as it is read: no cells, no turn.
    const sheet: LabelSheetSpec = request.singleLabel
      ? {
          ...stored,
          across: 1,
          down: 1,
          gapXMm: 0,
          gapYMm: 0,
          rotate: 0,
          paperCode: 'LABEL',
          marginLeftMm: 0,
          marginRightMm: 0,
          marginTopMm: 0,
          marginBottomMm: 0,
        }
      : stored;

    // 1. The definition, on ONE label's paper. The version still wins for the
    // datasets; only the page is the label instead of the sheet.
    const zero = new Prisma.Decimal(0);
    const onLabel: RevisionBundle = {
      ...bundle,
      version: {
        ...bundle.version,
        ptvPaperCode: 'LABEL',
        ptvOrientation: 'PORTRAIT',
        ptvWidthMm: new Prisma.Decimal(stored.labelWidthMm),
        ptvHeightMm: new Prisma.Decimal(stored.labelHeightMm),
        ptvMarginTopMm: zero,
        ptvMarginBottomMm: zero,
        ptvMarginLeftMm: zero,
        ptvMarginRightMm: zero,
        ...(request.bands ? { ptvBody: JSON.stringify({ bands: request.bands }) } : {}),
      },
    };
    const built =
      request.body && !request.bands
        ? this.buildFromUnsavedBody(onLabel, request.body)
        : this.build(onLabel);
    if (built.layoutMode !== 'GRAPHIC') {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'A label design must be a page design',
        [
          {
            field: 'ptvEngine',
            code: PrintRenderErrorCode.LABEL_NOT_PAGE_DESIGN,
            message: 'Label designs use the JSON_BANDS engine; this revision lays out in character cells.',
          },
        ],
      );
    }
    const definition = built.definition;

    // The label dataset binds per row; any other dataset the design declares
    // (a letterhead, say) is read once for the whole run.
    const labelDataset = bundle.datasets.find(
      (dataset) =>
        dataset.ptdSourceKind === 'PROVIDER' &&
        (dataset.ptdProviderCode ?? '').toLowerCase() === STICKER_LABEL_PROVIDER_CODE,
    );
    const labelName = labelDataset?.ptdName ?? STICKER_LABEL_DATASET_NAME;
    const samples = (): LabelRunRow[] => stickerSampleRows().map((row) => ({ row, labels: 2 }));
    const emptyPass = {
      data: {} as Record<string, unknown>,
      resolved: [] as readonly ResolvedDataset[],
      warnings: [] as RenderWarning[],
    };

    // Owner 19-12: a design with an SQL dataset runs it once PER LINE
    // (labelSqlRun). Test print's bands are built in code and read no data.
    const hasSql = bundle.datasets.some((dataset) => dataset.ptdSourceKind === 'SQL');
    let params: Record<string, unknown>;
    let pass: { data: Record<string, unknown>; resolved: readonly ResolvedDataset[]; warnings: RenderWarning[] };
    let rows: readonly LabelRunRow[];
    let perLine: readonly LabelLineData[] | null = null;
    if (!hasSql) {
      // The provider way (S-P1): the label dataset binds per row; any other
      // dataset the design declares (a letterhead, say) is read once.
      const others = bundle.datasets.filter((dataset) => dataset !== labelDataset);
      params = this.resolveParams(bundle.version, {});
      pass =
        others.length > 0
          ? await this.runDatasets({ ...bundle, datasets: others }, { ...context, docId: null }, params)
          : emptyPass;
      rows = request.rows.length > 0 ? request.rows : samples();
    } else if (request.bands) {
      params = {};
      pass = emptyPass;
      rows = request.rows.length > 0 ? request.rows : samples();
    } else {
      const sql = await this.labelSqlRun({ bundle, request, context, labelDataset, definition });
      params = sql.params;
      pass = sql.pass;
      rows = sql.rows;
      perLine = sql.perLine;
    }

    // 2. Layout: once per row, or per copy when the body reads copy_no.
    const perCopy = (request.bands ? JSON.stringify(request.bands) : onLabel.version.ptvBody).includes(
      'copy_no',
    );
    const started = Date.now();
    // Kit phase 1 B2: a pack label's legal checks come first (the header keeps
    // at most 20 texts). Only when asked (the designer's Preview, the sticker
    // preview — SHOULD-FIX 7); never on a job's PDF nor on Test print (bands
    // built in code).
    const packWarnings =
      this.packChecks && request.packChecks === true && !request.bands
        ? await this.packChecks.check({
            purposeId: bundle.template.ptlPurposeId ?? null,
            companyId: context.companyId ?? null,
            definition,
            datasetNames: [labelName, STICKER_LABEL_DATASET_NAME],
            labelWidthMm: stored.labelWidthMm,
            labelHeightMm: stored.labelHeightMm,
          })
        : [];
    const warnings: RenderWarning[] = [...packWarnings, ...pass.warnings];
    const seen = new Set<string>();
    const note = (kind: string, message: string): void => {
      if (!seen.has(message)) {
        seen.add(message);
        warnings.push({ kind, message });
      }
    };
    const layouts: LayoutPage[][] = rows.map((entry, rowIndex) => {
      const copies = perCopy ? Math.max(1, Math.trunc(entry.labels)) : 1;
      const line = perLine?.[rowIndex] ?? null;
      const lineParams = line?.params ?? params;
      return Array.from({ length: copies }, (_unused, copyIndex) => {
        const row = {
          ...entry.row,
          copy_no: copyIndex + 1,
          copy_count: entry.labels,
        };
        // SQL path: the line's own SQL rows win over the provider row's
        // `label` alias, so a design may name its SQL dataset `label`.
        const datasets = line
          ? {
              [STICKER_LABEL_DATASET_NAME]: row,
              ...(labelDataset ? { [labelDataset.ptdName]: row } : {}),
              ...pass.data,
              ...line.data,
            }
          : { ...pass.data, [labelName]: row, [STICKER_LABEL_DATASET_NAME]: row };
        const tree = this.layout.render({
          definition,
          datasets,
          ctx: {
            ...lineParams,
            companyId: context.companyId,
            branchId: context.branchId,
            accYear: context.accYear,
            docId: null,
            docType: 'LABEL_JOB',
            userId: context.userId,
            deviceId: context.deviceId,
            lang: bundle.version.ptvLang,
            copyNo: copyIndex + 1,
            copyLabel: '',
            copies: entry.labels,
            params: lineParams,
          },
          sys: {
            now: new Date().toISOString(),
            template: bundle.template.ptlName,
            templateCode: bundle.template.ptlCode,
            revNo: bundle.version.ptvRevNo,
          },
        });
        for (const warning of tree.warnings) {
          note(warning.kind, warning.message);
        }
        if (tree.pageCount > 1) {
          note(
            'overflow',
            `The label for "${typeof entry.row.item_name === 'string' ? entry.row.item_name : ''}" needs ` +
              "more than one label's height; " +
              'only the first part is printed.',
          );
        }
        return tree.pages[0] ?? { index: 0, primitives: [] };
      });
    });
    const layoutMs = Date.now() - started;

    // 2b. E09 / E11 (2026-12-16): every vector barcode fits its box and the
    // label — at the design's bar, or narrower down to 0.25 mm — or the run
    // is refused here, before anything is drawn (a job's number rolls back
    // with it): a cut barcode does not scan. Test print's bands are a printer
    // check built in code, not a design; its renderer leaves out a barcode
    // that cannot fit, with a warning.
    if (!request.bands) {
      this.assertLabelBarcodesFit({
        bundle,
        rows,
        layouts,
        dpi,
        labelWidthMm: stored.labelWidthMm,
        note: request.packChecks === true ? note : null,
      });
    }

    // 3. Impose, on whole dots of the print dpi.
    const run = impose(
      sheet,
      rows.map((entry) => entry.labels),
      { startAt: request.startAt ?? 1, dpi },
    );
    const pages: LabelSheetCell[][] = run.pages.map((page) =>
      page.map((placed) => ({
        ...cellTransform(sheet, placed, dpi),
        label: layouts[placed.rowIndex][perCopy ? placed.copyIndex : 0],
      })),
    );

    // 4. Draw.
    const renderStarted = Date.now();
    const label = `${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} (${run.labelCount} labels)`;
    const rendered = await this.withTimeout(
      this.pdfRenderer.renderLabelSheet(
        {
          pageWidthPt: run.page.widthPt,
          pageHeightPt: run.page.heightPt,
          dpi,
          labelWidthMm: stored.labelWidthMm,
          labelHeightMm: stored.labelHeightMm,
          pages,
          warnings: [],
        },
        { creationDate: new Date() },
      ),
      RENDER_TIMEOUT_MS * Math.max(1, Math.ceil(run.pages.length / 200)),
      label,
    );
    for (const message of rendered.warnings) {
      note('renderer', message);
    }
    if (warnings.length > 0) {
      this.logger.warn(
        `Label render of ${label} produced ${warnings.length} warning(s): ${warnings
          .slice(0, 5)
          .map((warning) => warning.message)
          .join(' | ')}`,
      );
    }
    this.logger.log(
      `Rendered labels ${label} · ${run.pages.length}p · ${dpi} dpi · layout ${layoutMs}ms · ` +
        `render ${rendered.durationMs}ms · ${(rendered.bytes.length / 1024).toFixed(0)}KB`,
    );

    return {
      bytes: rendered.bytes,
      contentType: rendered.contentType,
      extension: rendered.extension,
      outputMode: 'PDF',
      pageCount: run.pages.length,
      pagesPerCopy: [run.pages.length],
      copies: 1,
      copyLabels: [''],
      templateId: bundle.template.ptlId,
      templateName: bundle.template.ptlName,
      versionId: bundle.version.ptvId,
      revNo: bundle.version.ptvRevNo,
      status: bundle.version.ptvStatus,
      engine: bundle.version.ptvEngine,
      paperCode: sheet.paperCode,
      layoutMs,
      renderMs: Date.now() - renderStarted,
      detailRows: rows.length,
      datasets: pass.resolved,
      warnings,
      labelCount: run.labelCount,
      printDpi: dpi,
      startAt: run.startAt,
      sheet,
    };
  }

  /**
   * E09 / E11: each row's barcodes against their boxes and the label
   * (barcode-fit.ts, through the renderer that will draw them). The first
   * that cannot fit even at the narrowest bar refuses the run, naming the
   * line, item, value and design and the millimetres needed and available;
   * a narrowed one is a note on the previews only.
   */
  private assertLabelBarcodesFit(input: {
    bundle: RevisionBundle;
    rows: readonly LabelRunRow[];
    layouts: readonly (readonly LayoutPage[])[];
    dpi: number;
    labelWidthMm: number;
    note: ((kind: string, message: string) => void) | null;
  }): void {
    input.layouts.forEach((copies, rowIndex) => {
      for (const page of copies) {
        for (const barcode of this.pdfRenderer.fitLabelBarcodes(page, input.dpi, input.labelWidthMm)) {
          if (!barcode.fit.fits) {
            this.pdfRenderer.dropPendingBarcodeWarnings();
            this.refuseBarcodeTooWide(input, input.rows[rowIndex], barcode);
          }
          if (input.note && barcode.fit.moduleDots < barcode.fit.designDots) {
            input.note(
              'barcode',
              `Barcode printed at ${barcode.fit.moduleDots} dots, not the design's ` +
                `${barcode.fit.designDots}, to fit its box: set ${barcode.fit.moduleDots} dots ` +
                'on the barcode in the Print Designer',
            );
          }
        }
      }
    });
  }

  /** 422 STICKER_BARCODE_TOO_WIDE for one label's barcode (field barcode, the job line if any). */
  private refuseBarcodeTooWide(
    input: { bundle: RevisionBundle; dpi: number; labelWidthMm: number },
    entry: LabelRunRow | undefined,
    barcode: LabelBarcodeFit,
  ): never {
    const { fit } = barcode;
    const itemName = typeof entry?.row.item_name === 'string' ? entry.row.item_name.trim() : '';
    const design = input.bundle.template.ptlName;
    const revNo = input.bundle.version.ptvRevNo;
    const needed = fit.neededMm.toFixed(1);
    const available = Math.max(0, fit.availableMm).toFixed(1);
    const kind = SYMBOLOGY_NAMES[barcode.symbology] ?? barcode.symbology;
    const lineNo = entry?.lineNo;
    const who = lineNo ? `Line ${lineNo}${itemName ? ` (${itemName})` : ''}: ` : itemName ? `${itemName}: ` : '';
    const message =
      `${who}the ${kind} barcode ${barcode.value} needs ${needed} mm even at ${fit.moduleDots} dots ` +
      `(${moduleWidthMm(fit.moduleDots, input.dpi).toFixed(2)} mm bars), but ${design} rev ${revNo} ` +
      `has ${available} mm for it; a cut barcode does not scan, so nothing is printed`;
    throwUnprocessable<BarcodeTooWideDetail>('A barcode is too wide for its label', [
      {
        field: 'barcode',
        code: PrintRenderErrorCode.LABEL_BARCODE_TOO_WIDE,
        message,
        ...(lineNo ? { line: lineNo } : {}),
        params: {
          ...(itemName ? { item: itemName } : {}),
          value: barcode.value,
          design,
          needed,
          available,
          dots: fit.moduleDots,
        },
        meta: {
          value: barcode.value,
          symbology: barcode.symbology,
          neededMm: Number(fit.neededMm.toFixed(2)),
          availableMm: Number(Math.max(0, fit.availableMm).toFixed(2)),
          moduleDots: fit.moduleDots,
          designDots: fit.designDots,
          dpi: input.dpi,
          labelWidthMm: input.labelWidthMm,
          templateId: input.bundle.template.ptlId,
          templateCode: input.bundle.template.ptlCode,
          versionId: input.bundle.version.ptvId,
          revNo,
        },
      },
    ]);
  }

  // ─── Labels from SQL (owner 19-12) ─────────────────────────────────────

  /**
   * The SQL label path (label-sql-binds.ts): a label design's SQL datasets
   * run ONCE PER LINE, bound with the line's answers (code / copies /
   * price_level, where declared) and the label binds. Each label takes its
   * datasets' first row: none is a refusal on a job, reprint or resend
   * (PRINT_RENDER_LABEL_SQL_NO_ROW, before anything is drawn, so the job's
   * number rolls back) and a warning on the previews; more than one is a
   * warning. A non-SQL dataset other than the stickers.label provider (a
   * letterhead) is still read once for the run, with the first line's prompts.
   *
   * The designer's Preview (no rows, D4) runs the SQL ONCE: with the
   * request's answers, each row the Detail band's dataset (else the first SQL
   * dataset) returns is one label; with none, the SAMPLE rows print over the
   * SQL's run at the prompts' defaults. A required prompt left blank is the
   * normal PRINT_RENDER_PARAM_REQUIRED.
   */
  private async labelSqlRun(input: {
    bundle: RevisionBundle;
    request: LabelRenderRequest;
    context: RenderContext;
    labelDataset: PrintTemplateDataset | undefined;
    definition: TemplateDefinition;
  }): Promise<{
    params: Record<string, unknown>;
    pass: { data: Record<string, unknown>; resolved: readonly ResolvedDataset[]; warnings: RenderWarning[] };
    rows: readonly LabelRunRow[];
    perLine: readonly LabelLineData[];
  }> {
    const { bundle, request, labelDataset } = input;
    const context: RenderContext = { ...input.context, docId: null };
    const sqlDatasets = bundle.datasets.filter((dataset) => dataset.ptdSourceKind === 'SQL');
    const onceDatasets = bundle.datasets.filter(
      (dataset) => dataset !== labelDataset && dataset.ptdSourceKind !== 'SQL',
    );
    const sqlBundle: RevisionBundle = { ...bundle, datasets: sqlDatasets };
    // The designer's Preview and the sticker preview warn where a job refuses.
    const preview = request.packChecks === true;
    const warnings: RenderWarning[] = [];
    const warn = (kind: string, message: string): void => {
      if (!warnings.some((warning) => warning.message === message)) {
        warnings.push({ kind, message });
      }
    };
    const runOnce = async (params: Record<string, unknown>) =>
      onceDatasets.length > 0
        ? this.runDatasets({ ...bundle, datasets: onceDatasets }, context, params)
        : { data: {} as Record<string, unknown>, resolved: [] as readonly ResolvedDataset[], warnings: [] };

    // ── A job, a reprint, a resend, the sticker preview: one run per line.
    if (request.rows.length > 0) {
      const declared = new Set(readParamSpecs(bundle.version.ptvParams).specs.map((spec) => spec.name));
      const lineParams = request.rows.map((entry) =>
        this.resolveLineParams(bundle.version, labelLineAnswers(declared, entry.row, entry.binds), entry.lineNo),
      );
      const passes = await mapLimit(request.rows, LABEL_SQL_CONCURRENCY, (entry, index) =>
        this.runDatasets(sqlBundle, context, lineParams[index], labelBindValues(entry.binds, entry.labels)),
      );
      const perLine = passes.map((linePass, index): LabelLineData => {
        const entry = request.rows[index];
        for (const warning of linePass.warnings) {
          warn(warning.kind, warning.message);
        }
        const first = this.firstLabelRows(sqlDatasets, linePass);
        const who = this.labelLineName(entry);
        if (first.empty.length > 0) {
          if (!preview) {
            this.refuseLabelSqlNoRow(bundle, entry, first.empty[0]);
          }
          const code = labelLineCode(entry.row);
          warn(
            'label-sql',
            `${who}the design's dataset '${first.empty[0]}' found no row for ` +
              `${code ? `code ${code}` : 'it (no barcode or item code)'}, so its fields print blank; ` +
              'a sticker job refuses this line',
          );
        }
        for (const many of first.many) {
          warn(
            'label-sql',
            `${who}the design's dataset '${many.name}' returned ${many.count} rows; the label uses the first`,
          );
        }
        return { data: first.data, params: lineParams[index] };
      });
      const once = await runOnce(lineParams[0]);
      return {
        params: lineParams[0],
        pass: {
          data: once.data,
          resolved: [...once.resolved, ...(passes[passes.length - 1]?.resolved ?? [])],
          warnings: [...once.warnings, ...warnings],
        },
        rows: request.rows,
        perLine,
      };
    }

    // ── The designer's Preview (D4): the SQL runs once.
    const supplied = request.params ?? {};
    const answered = Object.keys(supplied).length > 0;
    const params = this.resolveParams(bundle.version, supplied);
    const sqlPass = await this.runDatasets(sqlBundle, context, params, labelBindValues(null, null));
    for (const warning of sqlPass.warnings) {
      warn(warning.kind, warning.message);
    }
    const samples = stickerSampleRows();
    const driving = answered ? this.drivingSqlDataset(input.definition, sqlDatasets) : null;
    const drivingRows = driving ? this.rowsOfValue(sqlPass.data[driving.ptdName]) : [];
    let rows: LabelRunRow[];
    let perLine: LabelLineData[];
    if (driving && drivingRows.length > 0) {
      const rest = this.firstLabelRows(
        sqlDatasets.filter((dataset) => dataset !== driving),
        sqlPass,
      );
      for (const name of rest.empty) {
        warn('label-sql', `The design's dataset '${name}' found no row for these answers, so its fields print blank`);
      }
      rows = drivingRows.map(() => ({ row: samples[0], labels: 2 }));
      perLine = drivingRows.map((value) => ({
        data: { ...rest.data, [driving.ptdName]: driving.ptdRole === 'MASTER' ? value : [value] },
        params,
      }));
    } else {
      const first = this.firstLabelRows(sqlDatasets, sqlPass);
      for (const name of first.empty) {
        warn(
          'label-sql',
          `The design's dataset '${name}' found no row for ${answered ? 'these answers' : "its prompts' defaults"}, ` +
            'so its fields print blank',
        );
      }
      for (const many of first.many) {
        warn('label-sql', `The design's dataset '${many.name}' returned ${many.count} rows; each label uses the first`);
      }
      rows = samples.map((row) => ({ row, labels: 2 }));
      perLine = rows.map(() => ({ data: first.data, params }));
    }
    const once = await runOnce(params);
    return {
      params,
      pass: {
        data: once.data,
        resolved: [...once.resolved, ...sqlPass.resolved],
        warnings: [...once.warnings, ...warnings],
      },
      rows,
      perLine,
    };
  }

  /**
   * Each SQL dataset's FIRST row, shaped as the dataset is (a MASTER's row, a
   * DETAIL's one-row list, so a Detail band over it lays out once), with the
   * datasets that found none and those that found more. A nested child
   * dataset is kept as it came: its rows hang under its parent's row.
   */
  private firstLabelRows(
    datasets: readonly PrintTemplateDataset[],
    pass: { data: Record<string, unknown>; resolved: readonly ResolvedDataset[] },
  ): { data: Record<string, unknown>; empty: string[]; many: Array<{ name: string; count: number }> } {
    const data: Record<string, unknown> = {};
    const empty: string[] = [];
    const many: Array<{ name: string; count: number }> = [];
    for (const dataset of datasets) {
      const name = dataset.ptdName;
      const value = pass.data[name];
      if (dataset.ptdParentNo !== null && dataset.ptdParentNo !== undefined) {
        data[name] = value;
        continue;
      }
      const rows = this.rowsOfValue(value);
      const count = pass.resolved.find((resolved) => resolved.name === name)?.rowCount ?? rows.length;
      if (count === 0) {
        empty.push(name);
      } else if (count > 1) {
        many.push({ name, count });
      }
      data[name] = dataset.ptdRole === 'MASTER' ? (rows[0] ?? {}) : rows.slice(0, 1);
    }
    return { data, empty, many };
  }

  /** A dataset's value as rows: a DETAIL's list, a MASTER's one row ({} = none). */
  private rowsOfValue(value: unknown): unknown[] {
    if (Array.isArray(value)) {
      return value;
    }
    if (value && typeof value === 'object' && Object.keys(value).length > 0) {
      return [value];
    }
    return [];
  }

  /** The designer Preview's label source: the Detail band's SQL dataset, else the first SQL one. */
  private drivingSqlDataset(
    definition: TemplateDefinition,
    sqlDatasets: readonly PrintTemplateDataset[],
  ): PrintTemplateDataset | null {
    const detail = definition.bands.find((band) => band.type === 'DETAIL' && band.dataset);
    return (
      (detail ? sqlDatasets.find((dataset) => dataset.ptdName === detail.dataset) : undefined) ??
      sqlDatasets[0] ??
      null
    );
  }

  /** "Line 3 (Toor dal): " — or the item alone on a preview, or nothing. */
  private labelLineName(entry: LabelRunRow): string {
    const itemName = typeof entry.row.item_name === 'string' ? entry.row.item_name.trim() : '';
    return entry.lineNo
      ? `Line ${entry.lineNo}${itemName ? ` (${itemName})` : ''}: `
      : itemName
        ? `${itemName}: `
        : '';
  }

  /**
   * The revision's prompts for one sticker line: the defaults, with the
   * line's answers. A refusal is the normal prompt error, with the job line.
   */
  private resolveLineParams(
    version: PrintTemplateVersion,
    answers: Record<string, unknown>,
    lineNo: number | undefined,
  ): Record<string, unknown> {
    try {
      return resolveRenderParams(version.ptvParams, answers);
    } catch (error) {
      if (error instanceof RenderParamError && lineNo) {
        throwSettingsBadRequest<LineParamErrorDetail>(
          `Line ${lineNo}: ${error.message}`,
          error.details.map((detail) => ({ ...detail, line: lineNo })),
        );
      }
      this.asBadRequest(error);
    }
  }

  /** 422 PRINT_RENDER_LABEL_SQL_NO_ROW for one line (field datasets.<name>, the job line if any). */
  private refuseLabelSqlNoRow(bundle: RevisionBundle, entry: LabelRunRow, dataset: string): never {
    const itemName = typeof entry.row.item_name === 'string' ? entry.row.item_name.trim() : '';
    const code = labelLineCode(entry.row);
    const design = bundle.template.ptlName;
    const revNo = bundle.version.ptvRevNo;
    const lineNo = entry.lineNo;
    const message =
      `${this.labelLineName(entry)}${design} rev ${revNo} found no row in its dataset '${dataset}' for ` +
      `${code ? `code ${code}` : 'a line with no barcode or item code'}, so the label would print blank; ` +
      'nothing is printed';
    throwUnprocessable<LabelSqlNoRowDetail>('A label found no data', [
      {
        field: `datasets.${dataset}`,
        code: PrintRenderErrorCode.LABEL_SQL_NO_ROW,
        message,
        ...(lineNo ? { line: lineNo } : {}),
        params: {
          item: itemName,
          dataset,
          design,
          code: code ?? '',
        },
        meta: {
          dataset,
          code,
          binds: labelBindValues(entry.binds, entry.labels),
          templateId: bundle.template.ptlId,
          templateCode: bundle.template.ptlCode,
          versionId: bundle.version.ptvId,
          revNo,
        },
      },
    ]);
  }

  // ─── Print ─────────────────────────────────────────────────────────────

  /**
   * Render what the assignment ladder says to render, and log it.
   *
   * The template is NOT a parameter. Which design wins for this counter is §5's
   * question and it is already answered by data — "one row IS one choice" — so
   * a render that could be told which template to use would be a second place
   * to decide, and the two would drift.
   */
  async print(request: PrintRequest): Promise<PrintOutcome> {
    const context = await this.withCurrentAccYear(request.context);
    const purpose = await this.loadPurpose(request.purposeId, context.companyId);

    // ppo_allow_reprint is the purpose's own answer to whether this may be
    // printed twice. Refused here rather than at the printer, because the
    // paper is unrecoverable once it is out.
    if (request.isReprint && !purpose.ppoAllowReprint) {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'This purpose does not allow reprints',
        [
          {
            field: 'isReprint',
            code: PrintRenderErrorCode.REPRINT_NOT_ALLOWED,
            message:
              'ppoAllowReprint is false for this purpose, so it may be printed once. Change the ' +
              'purpose if that is wrong; there is no override on the render.',
          },
        ],
      );
    }

    const resolution = await this.assignments.resolve({
      purposeId: request.purposeId,
      companyId: context.companyId,
      branchId: context.branchId ?? undefined,
      deviceId: context.deviceId ?? undefined,
      ...(request.assignmentOutputMode ? { outputMode: request.assignmentOutputMode } : {}),
    });

    if (!resolution.publishedRevId) {
      throwSettingsNotFound<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'The assigned template has no published revision',
        'purposeId',
        `Template ${resolution.ptaTemplateName ?? resolution.ptaTemplateId} is assigned at the ` +
          `${resolution.scope} scope but its publish pointer is empty — either nothing has been ` +
          'published yet, or the live revision was retired, which releases the pointer and is ' +
          'what withdrawing a design means.',
        PrintRenderErrorCode.NOT_PUBLISHED,
      );
    }

    const bundle = await this.loadVersion(resolution.publishedRevId, context.companyId);
    const built = this.build(bundle);

    const copies = Math.min(request.copies ?? resolution.copies ?? 1, MAX_COPIES);

    const outcome = await this.renderDefinition({
      bundle,
      definition: built.definition,
      layoutMode: built.layoutMode,
      context: request.context,
      params: request.params,
      requestedMode: request.outputMode ?? this.rendererForAssignment(resolution.ptaOutputMode),
      copies,
      copyLabels: resolution.copyLabels,
      docType: request.srcDocType ?? purpose.ppoDocType,
    });

    const accYear = await this.printLog.currentAccYear(context.companyId, context.accYear);

    const entries: PrintLogEntry[] = outcome.copyLabels.map((label, index) => ({
      accYear,
      companyId: context.companyId,
      branchId: context.branchId,
      deviceId: context.deviceId,
      srcModule: request.srcModule ?? purpose.ppoSrcModule,
      srcDocType: request.srcDocType ?? purpose.ppoDocType,
      srcDocId: context.docId,
      srcAccYear: context.accYear,
      purposeId: request.purposeId,
      templateId: bundle.template.ptlId,
      versionId: bundle.version.ptvId,
      printerId: resolution.ptaPrinterId,
      outputMode: request.isReprint ? 'REPRINT' : 'PRINT',
      copyNo: index + 1,
      copyLabel: label || null,
      lang: bundle.version.ptvLang,
      params: Object.keys(request.params).length > 0 ? request.params : null,
      status: 'SUCCESS',
      error: null,
      pageCount: outcome.pagesPerCopy[index] ?? null,
      // The whole render's size, on every copy's row. The copies are laid out
      // separately and emitted as one stream, so a per-copy byte count would
      // have to be invented. §7's authoritative column list adds plg_render_id
      // and plg_output_bytes, at which point this becomes a render-level fact
      // recorded once; until that correction lands this is the honest
      // approximation, and it is documented in the module README.
      byteCount: outcome.bytes.length,
      durationMs: outcome.layoutMs + outcome.renderMs,
      printedBy: context.userId,
    }));

    const printLogIds = await this.printLog.record(entries);

    return {
      ...outcome,
      printLogIds,
      assignment: {
        ptaId: resolution.ptaId,
        scope: resolution.scope,
        printerName: resolution.ptaPrinterName,
        printerSource: resolution.printerSource,
        outputMode: resolution.ptaOutputMode,
      },
    };
  }

  // ─── WhatsApp ──────────────────────────────────────────────────────────

  /**
   * WhatsApp plan §5.1 / decision 16 — the PDF a WhatsApp message carries.
   *
   * The purpose is named by CODE (the company's own fork of it first, else the
   * shipped one). The design is the assignment ladder's winner for output mode
   * WHATSAPP, else PDF, else PRINT — a counter that never set a WhatsApp design
   * still sends the paper it prints. It is rendered as a PDF, one copy (the
   * purpose's first copy label), and **no print_log row is written**:
   * plg_output_mode has no WHATSAPP (conflict §12.2); the message log keeps the
   * revision id instead.
   *
   * Never throws: `{ ok: false, reason }` — NO_DESIGN when no assignment
   * resolves, nothing is published, or the winner cannot make a PDF (a thermal
   * GRID design); FAILED for anything the render itself refused. Supplied
   * params the revision does not declare are dropped, so one call shape serves
   * every design of the purpose.
   */
  async renderForWhatsApp(request: {
    purposeCode: string;
    context: RenderContext;
    params: Record<string, unknown>;
  }): Promise<
    | { ok: true; bytes: Buffer; versionId: string; templateCode: string; assignmentMode: string }
    | { ok: false; reason: 'NO_DESIGN' | 'FAILED'; message: string }
  > {
    try {
      const context = await this.withCurrentAccYear(request.context);
      const purpose = await this.prisma.printPurpose.findFirst({
        where: {
          ppoCode: request.purposeCode,
          ppoIsDeleted: false,
          ppoIsActive: true,
          OR: [{ ppoCompanyId: null }, { ppoCompanyId: context.companyId }],
        },
        orderBy: [{ ppoCompanyId: { sort: 'asc', nulls: 'last' } }],
        select: { ppoId: true, ppoDocType: true },
      });
      if (!purpose) {
        return { ok: false, reason: 'NO_DESIGN', message: `No print purpose ${request.purposeCode}` };
      }
      let resolution: Awaited<ReturnType<PrintTemplateAssignmentService['resolve']>> | null = null;
      for (const outputMode of WHATSAPP_ASSIGNMENT_LADDER) {
        try {
          resolution = await this.assignments.resolve({
            purposeId: purpose.ppoId,
            companyId: context.companyId,
            branchId: context.branchId ?? undefined,
            deviceId: context.deviceId ?? undefined,
            outputMode,
          });
          break;
        } catch (error) {
          if (!isNotFound(error)) throw error;
        }
      }
      if (!resolution || !resolution.publishedRevId) {
        return {
          ok: false,
          reason: 'NO_DESIGN',
          message: resolution
            ? `${resolution.ptaTemplateCode ?? resolution.ptaTemplateId} has no published revision`
            : `No ${WHATSAPP_ASSIGNMENT_LADDER.join(' / ')} assignment resolves for ${request.purposeCode}`,
        };
      }
      const bundle = await this.loadVersion(resolution.publishedRevId, context.companyId);
      const built = this.build(bundle);
      if (built.layoutMode !== 'GRAPHIC') {
        return {
          ok: false,
          reason: 'NO_DESIGN',
          message: `${bundle.template.ptlCode} is a ${built.layoutMode} (roll) design and cannot make a PDF`,
        };
      }
      const declared = new Set(
        (Array.isArray(bundle.version.ptvParams) ? (bundle.version.ptvParams as { name?: unknown }[]) : [])
          .map((p) => (typeof p?.name === 'string' ? p.name : ''))
          .filter(Boolean),
      );
      const params = Object.fromEntries(
        Object.entries(request.params).filter(([name]) => declared.has(name)),
      );
      const outcome = await this.renderDefinition({
        bundle,
        definition: built.definition,
        layoutMode: built.layoutMode,
        context,
        params,
        requestedMode: 'PDF',
        copies: 1,
        copyLabels: resolution.copyLabels.slice(0, 1),
        docType: purpose.ppoDocType,
      });
      return {
        ok: true,
        bytes: outcome.bytes,
        versionId: outcome.versionId,
        templateCode: bundle.template.ptlCode,
        assignmentMode: resolution.ptaOutputMode,
      };
    } catch (error) {
      const message =
        error instanceof HttpException
          ? JSON.stringify(error.getResponse()).slice(0, 280)
          : error instanceof Error
            ? error.message
            : String(error);
      this.logger.warn(`WhatsApp render of ${request.purposeCode} failed: ${message}`);
      return { ok: false, reason: 'FAILED', message };
    }
  }

  // ─── Record ────────────────────────────────────────────────────────────

  /**
   * Log a print that has already happened — the print dialog's paper and PDFs.
   *
   * The dialog renders through `preview`, because its Format button lets the
   * operator choose the design and `print` only takes the ladder's winner. So
   * the render is not the print: the operator looks, then prints or saves from
   * the popup, and that act is what this writes. One row per document, pointing
   * at the revision the popup rendered, with the source quad taken from that
   * revision's purpose.
   *
   * Nothing is rendered. The version is loaded only to prove it is visible to
   * this company and to find its template and purpose.
   */
  async recordPrint(request: RecordPrintRequest): Promise<string[]> {
    const context = await this.withCurrentAccYear(request.context);
    const bundle = await this.loadVersion(request.versionId, context.companyId);
    const purposeId = bundle.template.ptlPurposeId;
    const purpose = await this.loadPurpose(purposeId, context.companyId);
    const accYear = await this.printLog.currentAccYear(context.companyId, context.accYear);

    const docs: readonly (string | null)[] =
      request.docIds && request.docIds.length > 0 ? request.docIds : [context.docId];

    return this.printLog.record(
      docs.map((docId) => ({
        accYear,
        companyId: context.companyId,
        branchId: context.branchId,
        deviceId: context.deviceId,
        srcModule: purpose.ppoSrcModule,
        srcDocType: purpose.ppoDocType,
        srcDocId: docId,
        srcAccYear: context.accYear,
        purposeId,
        templateId: bundle.template.ptlId,
        versionId: bundle.version.ptvId,
        // The browser's printer, which has no printer_profile row.
        printerId: null,
        outputMode: request.outputMode,
        copyNo: 1,
        copyLabel: null,
        lang: bundle.version.ptvLang,
        params: null,
        status: 'SUCCESS',
        error: null,
        // A batch's page count is the whole file's; which document had how many
        // pages is not known here, and dividing would invent it.
        pageCount: docs.length === 1 ? (request.pageCount ?? null) : null,
        // The whole file on every row, as `print` does for copies.
        byteCount: request.byteCount ?? null,
        durationMs: null,
        printedBy: context.userId,
      })),
    );
  }

  // ─── The shared path ───────────────────────────────────────────────────

  /**
   * The context, with the accounting year filled in where the caller named none.
   *
   * `:acc_year` is a PARTITION key — `sales.sale_quotation` and its siblings are
   * partitioned by list on it — so a dataset that binds it and gets null reads
   * nothing, or is refused outright. Every screen printing today's document was
   * therefore made to send a year it could only have got from the row it was
   * already holding, which is asking a caller for something the server knows
   * better: `fiscal_years.fy_is_current` is the company's OWN answer, and it
   * outranks the calendar for a chain that has not yet rolled over.
   *
   * This only fills a BLANK; it never overrides. A reprint of last year's paper
   * still names last year, and that is the one case where the caller genuinely
   * knows something the session does not.
   */
  private async withCurrentAccYear(context: RenderContext): Promise<RenderContext> {
    const named = context.accYear?.trim();
    if (named && ACC_YEAR_PATTERN.test(named)) {
      return { ...context, accYear: named };
    }
    return {
      ...context,
      accYear: await this.printLog.currentAccYear(context.companyId, null),
    };
  }

  private async renderDefinition(input: {
    bundle: RevisionBundle;
    definition: TemplateDefinition;
    layoutMode: 'GRAPHIC' | 'GRID';
    context: RenderContext;
    params: Record<string, unknown>;
    requestedMode: OutputMode | undefined;
    copies: number;
    copyLabels: readonly string[];
    docType: string;
    /** A BATCH: one layout pass per id, merged into one file. See `docs` below. */
    docIds?: readonly string[];
  }): Promise<RenderOutcome> {
    const { bundle, definition, layoutMode, context } = input;
    const outputMode = this.chooseRenderer(layoutMode, input.requestedMode);
    const renderer = this.renderers[outputMode];

    if (!renderer) {
      // chooseRenderer already refuses an unimplemented mode; this is the
      // compiler's proof, not a second check.
      const message = `No renderer registered for ${outputMode}`;
      throw new InternalServerErrorException(
        buildSettingsErrorResponse<PrintRenderErrorDetail, PrintRenderErrorResponse>(message, [
          { field: 'outputMode', code: PrintRenderErrorCode.NO_RENDERER, message },
        ]),
      );
    }

    const params = this.resolveParams(bundle.version, input.params);

    /*
     * WHICH documents this render is of.
     *
     * One element for the ordinary render — the document the context names, or
     * null for a report whose subject is its parameters. Several for a BATCH:
     * the list screen ticking five bills and asking for one PDF.
     *
     * A batch is not a new pipeline. It is this one, walked once per document,
     * and the reason it can be is `mergeTrees` below: laying out several trees
     * and emitting them as a single stream is already how copies work, and a
     * document is a coarser version of the same idea.
     */
    const docs: readonly (string | null)[] =
      input.docIds && input.docIds.length > 0 ? input.docIds : [context.docId];

    const copies = Math.max(1, Math.min(input.copies, MAX_COPIES));
    const labels = this.labelsFor(copies, input.copyLabels);

    const started = Date.now();

    const trees: LayoutTree[] = [];
    let resolved: readonly ResolvedDataset[] = [];
    const warnings: RenderWarning[] = [];

    for (const docId of docs) {
      /*
       * A dataset pass PER DOCUMENT, because `:doc_id` is what the queries bind.
       *
       * This sits inside the loop rather than above it, which is the one thing
       * about a batch that is easy to get wrong: hoisting it would read the
       * first document's rows and then lay them out once per id, producing a
       * perfectly valid PDF of the same bill N times.
       *
       * A single-document render still makes exactly one pass — the loop is
       * over a one-element list — so nothing about the ordinary path changes.
       */
      const pass = await this.runDatasets(bundle, { ...context, docId }, params);

      // The LAST document's datasets are what `inspect` reports. A batch has no
      // single answer to "which datasets ran", and reporting the first would be
      // no more true than reporting the last; what matters is that one of them
      // is real. Warnings, in contrast, are collected from every pass — a
      // document that read nothing is exactly what an operator needs told.
      resolved = pass.resolved;
      warnings.push(...pass.warnings);

      // Each copy is laid out SEPARATELY, because it is a different document:
      // its copy label is in scope, so a design that prints 'ORIGINAL FOR
      // RECIPIENT' renders different text, and its page numbering has to start
      // again at one.
      for (const [index, label] of labels.entries()) {
        trees.push(
          this.layout.render({
            definition,
            datasets: pass.data,
            ctx: {
              ...params,
              companyId: context.companyId,
              branchId: context.branchId,
              accYear: context.accYear,
              // THIS document's id, not the context's. The context carries null
              // for a batch, and binding it here would blank every reference a
              // design makes to the document it is printing.
              docId,
              docType: input.docType,
              userId: context.userId,
              deviceId: context.deviceId,
              lang: bundle.version.ptvLang,
              copyNo: index + 1,
              copyLabel: label,
              copies,
              params,
            },
            sys: {
              now: new Date().toISOString(),
              template: bundle.template.ptlName,
              templateCode: bundle.template.ptlCode,
              revNo: bundle.version.ptvRevNo,
            },
          }),
        );
      }
    }

    const layoutMs = Date.now() - started;
    const merged = this.mergeTrees(trees);

    /*
     * The budget scales with the work, because a flat one is a ceiling on the
     * feature rather than on a pathological design. Fifty bills at three copies
     * each is 150 layouts through one renderer, and the 30s that comfortably
     * covers a single invoice would fail it for being large rather than wrong.
     */
    const renderStarted = Date.now();
    const rendered = await this.withTimeout(
      renderer.render(merged, {
        creationDate: new Date(),
        timeoutMs: RENDER_COPY_TIMEOUT_MS * trees.length,
      }),
      RENDER_TIMEOUT_MS * docs.length,
      `${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo}` +
        (docs.length > 1 ? ` (${docs.length} documents)` : ''),
    );

    const allWarnings: RenderWarning[] = [
      ...warnings,
      ...merged.warnings.map((warning) => ({ kind: warning.kind, message: warning.message })),
      ...rendered.warnings.map((message) => ({ kind: 'renderer', message })),
    ];

    if (allWarnings.length > 0) {
      // Logged rather than returned on the customer's copy: a design referencing
      // a missing field still prints, and the operator needs to know, but the
      // person at the counter does not.
      this.logger.warn(
        `Render of ${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} produced ` +
          `${allWarnings.length} warning(s): ${allWarnings
            .slice(0, 5)
            .map((warning) => warning.message)
            .join(' | ')}`,
      );
    }

    this.logger.log(
      `Rendered ${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} · ${outputMode} · ` +
        (docs.length > 1 ? `${docs.length} docs · ` : '') +
        `${copies} cop${copies === 1 ? 'y' : 'ies'} · ${merged.pageCount}p · ` +
        `layout ${layoutMs}ms · render ${rendered.durationMs}ms · ` +
        `${(rendered.bytes.length / 1024).toFixed(0)}KB`,
    );

    return {
      bytes: rendered.bytes,
      contentType: rendered.contentType,
      extension: rendered.extension,
      outputMode,
      pageCount: merged.pageCount,
      // One entry per LAYOUT, which for a single-document render is one per copy
      // — the meaning `print_log` writes a row from. A batch has `docs × copies`
      // of them, in document-then-copy order; `print` never sends `docIds`, so
      // the log never sees that shape.
      pagesPerCopy: trees.map((tree) => tree.pageCount),
      copies,
      copyLabels: labels,
      templateId: bundle.template.ptlId,
      templateName: bundle.template.ptlName,
      versionId: bundle.version.ptvId,
      revNo: bundle.version.ptvRevNo,
      status: bundle.version.ptvStatus,
      engine: bundle.version.ptvEngine,
      paperCode: definition.paper.code,
      layoutMs,
      renderMs: Date.now() - renderStarted,
      detailRows: merged.stats.detailRows,
      datasets: resolved,
      warnings: allWarnings,
    };
  }

  // ─── Steps ─────────────────────────────────────────────────────────────

  /**
   * The purpose, which says what is being printed and how many copies it
   * normally carries.
   *
   * A shipped purpose (ppo_company_id NULL) is visible to every company; a
   * company's own fork of it is visible only to that company. Both readings are
   * deliberate — NULLS NOT DISTINCT on ux_ppo_code dedupes the shipped rows
   * against each other only, so a shipped SALE_INVOICE and a company's own
   * SALE_INVOICE coexist by design, which is what makes forking possible.
   */
  private async loadPurpose(
    purposeId: string,
    companyId: string,
  ): Promise<{ ppoSrcModule: string; ppoDocType: string; ppoAllowReprint: boolean }> {
    const purpose = await this.prisma.printPurpose.findFirst({
      where: {
        ppoId: purposeId,
        ppoIsDeleted: false,
        ppoIsActive: true,
        OR: [{ ppoCompanyId: null }, { ppoCompanyId: companyId }],
      },
      select: { ppoSrcModule: true, ppoDocType: true, ppoAllowReprint: true },
    });

    if (!purpose) {
      throwSettingsNotFound<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'Print purpose not found',
        'purposeId',
        `No active print purpose has id ${purposeId} for this company. A purpose is what makes ` +
          'a thing printable at all — 3.0 kept this list in C++ as a magic integer, and it is a ' +
          'table now.',
        PrintRenderErrorCode.PURPOSE_NOT_FOUND,
      );
    }

    return purpose;
  }

  private async loadVersion(versionId: string, companyId: string): Promise<RevisionBundle> {
    const version = await this.prisma.printTemplateVersion.findFirst({
      where: { ptvId: versionId, ptvIsDeleted: false },
      include: {
        template: true,
        datasets: {
          where: { ptdIsDeleted: false },
          orderBy: [{ ptdDatasetNo: 'asc' }],
        },
      },
    });

    if (!version) {
      throwSettingsNotFound<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'Revision not found',
        'versionId',
        `No undeleted print_template_version has id ${versionId}`,
        PrintRenderErrorCode.VERSION_NOT_FOUND,
      );
    }

    // A shipped design (ptl_company_id NULL) is visible to every company; one
    // that belongs to a company is visible only to it. Without this a version
    // id — which the caller supplies — would be a cross-tenant read of a
    // competitor's design and of every query inside it.
    const owner = version.template.ptlCompanyId;
    if (owner !== null && owner !== companyId) {
      throwSettingsNotFound<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'Revision not found',
        'versionId',
        `Revision ${versionId} belongs to another company`,
        PrintRenderErrorCode.VERSION_NOT_FOUND,
      );
    }

    return { template: version.template, version, datasets: version.datasets };
  }

  private build(bundle: RevisionBundle): {
    definition: TemplateDefinition;
    layoutMode: 'GRAPHIC' | 'GRID';
  } {
    try {
      const built = buildDefinition(bundle.version, bundle.datasets);
      return { definition: built.definition, layoutMode: built.layoutMode };
    } catch (error) {
      this.asBadRequest(error);
    }
  }

  /**
   * A body held in hand rather than one stored — the canvas's unsaved change.
   *
   * Refused against a PUBLISHED or RETIRED revision, and not as a formality: a
   * live revision is frozen precisely so that `print_log`'s reference to it
   * stays true, and a preview that showed something OTHER than what that
   * revision holds would put a picture in front of the operator that no
   * document will ever match. The way through is the same one the save path
   * offers — a version row with no ptvId becomes the next revision.
   */
  private buildFromUnsavedBody(
    bundle: RevisionBundle,
    body: Record<string, unknown>,
  ): { definition: TemplateDefinition; layoutMode: 'GRAPHIC' | 'GRID' } {
    if (bundle.version.ptvStatus !== 'DRAFT') {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        'A live revision can only be previewed as it stands',
        [
          {
            field: 'body',
            code: PrintRenderErrorCode.REVISION_FROZEN,
            message:
              `Revision ${bundle.version.ptvRevNo} is ${bundle.version.ptvStatus}, so it is frozen ` +
              'and previewing a different body against it would show a design nothing will print. ' +
              'Save the change as a new revision (send a version row with no ptvId) and preview that.',
          },
        ],
      );
    }

    try {
      const built = buildDefinitionFromBody(bundle.version, bundle.datasets, body);
      return { definition: built.definition, layoutMode: built.layoutMode };
    } catch (error) {
      this.asBadRequest(error);
    }
  }

  private resolveParams(
    version: PrintTemplateVersion,
    supplied: Record<string, unknown>,
  ): Record<string, unknown> {
    try {
      return resolveRenderParams(version.ptvParams, supplied);
    } catch (error) {
      this.asBadRequest(error);
    }
  }

  private async runDatasets(
    bundle: RevisionBundle,
    context: RenderContext,
    params: Record<string, unknown>,
    /** The label path's line binds (owner 19-12); every other render leaves them out. */
    labelBinds?: Record<string, unknown>,
  ): Promise<{
    data: Record<string, unknown>;
    resolved: readonly ResolvedDataset[];
    warnings: RenderWarning[];
  }> {
    try {
      const result = await this.datasetRunner.run({
        datasets: bundle.datasets,
        context,
        params,
        lang: bundle.version.ptvLang,
        ...(labelBinds ? { labelBinds } : {}),
      });
      return { data: result.data, resolved: result.resolved, warnings: [...result.warnings] };
    } catch (error) {
      this.asBadRequest(error);
    }
  }

  // ─── Renderer choice ───────────────────────────────────────────────────

  private rendererForAssignment(assignmentMode: string): OutputMode | undefined {
    const mapped = RENDERER_FOR_OUTPUT_MODE[assignmentMode];
    return mapped === undefined || mapped === 'BY_LAYOUT' ? undefined : mapped;
  }

  /**
   * Which renderer draws this design.
   *
   * A GRID design in a PDF is not a degraded render, it is a wrong one: its
   * coordinates are character cells and the PDF renderer reads millimetres, so
   * the two are refused against each other rather than reinterpreted. That is
   * also why an explicit request can be turned down — asking for a PDF of a
   * thermal receipt is a question with no right answer, and quietly answering
   * the other one produces a page nobody can use.
   */
  private chooseRenderer(
    layoutMode: 'GRAPHIC' | 'GRID',
    requested: OutputMode | undefined,
  ): OutputMode {
    const mode = requested ?? RENDERER_FOR_LAYOUT_MODE[layoutMode];

    if (!IMPLEMENTED_RENDERERS.includes(mode)) {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        `There is no ${mode} renderer`,
        [
          {
            field: 'outputMode',
            code: PrintRenderErrorCode.NO_RENDERER,
            message: `Available renderers: ${IMPLEMENTED_RENDERERS.join(', ')}.`,
          },
        ],
      );
    }

    if (LAYOUT_MODE_FOR_RENDERER[mode] !== layoutMode) {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        `A ${layoutMode} design cannot be rendered as ${mode}`,
        [
          {
            field: 'outputMode',
            code: PrintRenderErrorCode.MODE_MISMATCH,
            message:
              layoutMode === 'GRID'
                ? `This revision's engine lays out in CHARACTER CELLS, and ${mode} draws in ` +
                  'millimetres. Render it as ESCPOS or ESCP_DOTMATRIX, or design it with a page ' +
                  'engine (JSON_BANDS) if it is meant for a sheet.'
                : `This revision's engine lays out in MILLIMETRES, and ${mode} draws on a ` +
                  'character grid. Render it as PDF, or design it with ESCPOS_TEXT if it is meant ' +
                  'for a roll.',
          },
        ],
      );
    }

    return mode;
  }

  // ─── Copies ────────────────────────────────────────────────────────────

  /**
   * What each copy says it is.
   *
   * The purpose supplies the labels ('ORIGINAL,DUPLICATE,TRIPLICATE'), and
   * running out of them is normal rather than an error — a fourth copy of a
   * three-label invoice is still a copy, and it prints with no label instead of
   * a wrong one. Deciding that the second print of a tax invoice is a DUPLICATE
   * is a rule about GST and lives here in the service layer, which is exactly
   * where §7 says it belongs.
   *
   * 'NA' is what the seed writes for a purpose with one copy, and it means "this
   * paper says nothing about which copy it is" — not that the copy is called NA.
   */
  private labelsFor(copies: number, labels: readonly string[]): string[] {
    const usable = labels.filter((label) => label && label.toUpperCase() !== 'NA');
    return Array.from({ length: copies }, (_unused, index) => usable[index] ?? '');
  }

  /**
   * The copies, as one stream.
   *
   * Merged as TREES rather than as bytes, so both renderers get the same
   * treatment from one code path: the PDF renderer draws the pages in sequence
   * into one document, and the grid renderers emit page after page with their
   * own form feed or cut between — which is what a thermal printer needs
   * between two receipts and what a PDF viewer needs to show three copies of an
   * invoice as one file.
   *
   * Each tree keeps its own page numbering, because it was laid out separately.
   * `pageCount` here is the sum, which is what the paper tray sees.
   */
  private mergeTrees(trees: readonly LayoutTree[]): LayoutTree {
    if (trees.length === 1) return trees[0];

    const pages = trees.flatMap((tree) => tree.pages);

    return {
      ...trees[0],
      pageCount: pages.length,
      // Re-indexed so a renderer that trusts `index` sees a contiguous document.
      // The expressions were already evaluated against the per-copy numbering,
      // so nothing a reader sees changes.
      pages: pages.map((page, index) => ({ ...page, index })),
      warnings: trees.flatMap((tree) => tree.warnings),
      stats: {
        detailRows: trees.reduce((sum, tree) => sum + tree.stats.detailRows, 0),
        bandsEmitted: trees.reduce((sum, tree) => sum + tree.stats.bandsEmitted, 0),
        durationMs: trees.reduce((sum, tree) => sum + tree.stats.durationMs, 0),
      },
    };
  }

  // ─── Failure ───────────────────────────────────────────────────────────

  /**
   * The module's own errors, as a 400 carrying the paths that failed.
   *
   * Every one of them names a place in the design or the request — `bands.3.
   * elements.7.value`, `datasets.items.ptdSql`, `params.from_date` — because
   * the person who has to fix a refused render is looking at a designer, and a
   * message with no path sends them to read the whole template.
   */
  private asBadRequest(error: unknown): never {
    if (
      error instanceof PrintRenderDefinitionError ||
      error instanceof DatasetRunError ||
      error instanceof RenderParamError
    ) {
      throwSettingsBadRequest<PrintRenderErrorDetail, PrintRenderErrorResponse>(
        error.message,
        error.details,
      );
    }
    throw error;
  }

  private async withTimeout<T>(work: Promise<T>, timeoutMs: number, label: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;

    const expiry = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new InternalServerErrorException(
              buildSettingsErrorResponse<PrintRenderErrorDetail, PrintRenderErrorResponse>(
                `Rendering ${label} exceeded the ${timeoutMs}ms limit and was abandoned.`,
                [
                  {
                    field: 'request',
                    code: PrintRenderErrorCode.TIMED_OUT,
                    message: `Rendering ${label} exceeded the ${timeoutMs}ms limit and was abandoned.`,
                  },
                ],
              ),
            ),
          ),
        timeoutMs,
      );
    });

    try {
      return await Promise.race([work, expiry]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
