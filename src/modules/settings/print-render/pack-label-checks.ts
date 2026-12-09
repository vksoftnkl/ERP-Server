import { Injectable, Logger } from '@nestjs/common';
import { wordingFor } from 'src/common/error-wording/error-wording';
import { resolveStatutoryLimit } from 'src/common/posting/statutory.service';
import { STATUTORY_CODES } from 'src/common/posting/statutory.types';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { STICKER_LABEL_FIELDS } from './data/providers/sticker-label.provider';
import { TemplateDefinition } from './definition/template-definition.schema';
import { TextMeasurer } from './engine/layout/text-measure';
import { RenderWarning } from './types/print-render-api.types';

/**
 * Kit phase 1 B2 (sticker S-P3, plan §14.2 item 3): a PACK_LABEL design's
 * legal checks, as render warnings (never a refusal — the label still
 * prints; Qt shows the words from X-Print-Warning-Texts):
 *
 *   STICKER_PACK_FIELD_MISSING  the design prints none of a must-have field
 *       (LM PC r.6 / FSSAI labelling: net qty, MRP, use by, batch, the
 *       packer's name and address, the FSSAI licence no). `use_by_text`
 *       stands for `use_by`. Only a TEXT / FIELD element prints a field: a
 *       BARCODE / QRCODE bound to it does not count (review NIT 10).
 *   STICKER_NETQTY_TOO_SMALL  the net qty's figures print lower than
 *       LM_NETQTY_MIN_HEIGHT for the label's area band (LM PC r.7 Table I;
 *       statutory_limits rows UPTO_<cm²> / ABOVE_<cm²>). The figure height is
 *       the face's cap height at the element's font size (default 9 pt); with
 *       the net qty bound in more than one place the tallest counts.
 *
 * The law numbers come from statutory_limits for the render's company on
 * today's date (IST); no row in force → no height check.
 *
 * Where they run (review SHOULD-FIX 7, user 2026-12-09): the designer's
 * /print-render/preview and the sticker preview (/stickers/preview) only —
 * the places a design is made and checked. Sticker job print / reprint /
 * resend PDFs never carry them, so a counter is not asked Continue / Stop on
 * every job (LabelRenderRequest.packChecks).
 */

export const PACK_LABEL_PURPOSE_CODE = 'PACK_LABEL';

export const PACK_FIELD_MISSING = 'STICKER_PACK_FIELD_MISSING';
export const NETQTY_TOO_SMALL = 'STICKER_NETQTY_TOO_SMALL';

/** The fields every pack label must print, in the order they are named. */
export const PACK_MUST_FIELDS = [
  'net_qty',
  'mrp',
  'use_by',
  'batch',
  'packer_name',
  'packer_address',
  'fssai_no',
] as const;

/** A must-have field another field prints for it. */
const PRINTED_BY: Readonly<Record<string, readonly string[]>> = {
  use_by: ['use_by', 'use_by_text'],
};

interface TextElementLike {
  kind?: unknown;
  value?: unknown;
  font?: { family?: string; size?: number; bold?: boolean; italic?: boolean };
}

/**
 * The elements that print their value as text (TEXT, FIELD). A BARCODE or a
 * QRCODE bound to a field encodes it but does not print it for a person to
 * read, so it never counts as "printed" (review NIT 10).
 */
const PRINTS_TEXT: ReadonlySet<string> = new Set(['TEXT', 'FIELD']);

/** Each text element's value (TEXT / FIELD only) with the label fields it binds. */
export function labelBindings(
  definition: Pick<TemplateDefinition, 'bands'>,
  datasetNames: readonly string[],
): Array<{ element: TextElementLike; fields: Set<string> }> {
  const names = [...new Set(datasetNames.filter((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)))];
  if (names.length === 0) {
    return [];
  }
  const pattern = new RegExp(`\\b(?:${names.join('|')})\\.([A-Za-z_][A-Za-z0-9_]*)`, 'g');
  const out: Array<{ element: TextElementLike; fields: Set<string> }> = [];
  for (const band of definition.bands ?? []) {
    for (const raw of band.elements ?? []) {
      const element = raw as TextElementLike;
      if (
        typeof element.kind !== 'string' ||
        !PRINTS_TEXT.has(element.kind) ||
        typeof element.value !== 'string' ||
        !element.value.includes('{{')
      ) {
        continue;
      }
      const fields = new Set([...element.value.matchAll(pattern)].map((match) => match[1]));
      if (fields.size > 0) {
        out.push({ element, fields });
      }
    }
  }
  return out;
}

/** The must-have fields the design never binds, in PACK_MUST_FIELDS order. */
export function missingPackFields(bound: ReadonlySet<string>): string[] {
  return PACK_MUST_FIELDS.filter((field) =>
    (PRINTED_BY[field] ?? [field]).every((name) => !bound.has(name)),
  );
}

/**
 * The area band of a label (cm²) among the bands in force: the smallest
 * UPTO_<n> with area ≤ n, else the largest ABOVE_<n> with area > n.
 */
export function areaBand(areaCm2: number, bands: readonly string[]): string | null {
  const upto = bands
    .map((band) => ({ band, n: /^UPTO_(\d+(?:\.\d+)?)$/.exec(band)?.[1] }))
    .filter((entry): entry is { band: string; n: string } => entry.n !== undefined)
    .map((entry) => ({ band: entry.band, n: Number(entry.n) }))
    .filter((entry) => areaCm2 <= entry.n)
    .sort((left, right) => left.n - right.n);
  if (upto.length > 0) {
    return upto[0].band;
  }
  const above = bands
    .map((band) => ({ band, n: /^ABOVE_(\d+(?:\.\d+)?)$/.exec(band)?.[1] }))
    .filter((entry): entry is { band: string; n: string } => entry.n !== undefined)
    .map((entry) => ({ band: entry.band, n: Number(entry.n) }))
    .filter((entry) => areaCm2 > entry.n)
    .sort((left, right) => right.n - left.n);
  return above[0]?.band ?? null;
}

/** "1.8" — a millimetre or cm² figure as the warning shows it (1 dp, no ".0"). */
export function figureText(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
}

/** A coded warning with its catalogue words (line + todo); a plain sentence when the catalogue has none. */
export function wordedWarning(
  code: string,
  params: Record<string, string>,
  fallback: string,
): RenderWarning {
  const words = wordingFor({ code, params });
  return {
    kind: code,
    message: words ? [words.line, words.todo].filter(Boolean).join(' ') : fallback,
  };
}

const FIELD_LABELS = new Map(STICKER_LABEL_FIELDS.map((field) => [field.name, field.label]));

/** IST today as 'YYYY-MM-DD'. */
function istToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

@Injectable()
export class PackLabelChecks {
  private readonly logger = new Logger(PackLabelChecks.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly measurer: TextMeasurer,
  ) {}

  /** The warnings of one label design; [] for a design of another purpose. */
  async check(args: {
    purposeId: string | null;
    companyId: string | null;
    definition: Pick<TemplateDefinition, 'bands'>;
    /** The `label` dataset's names in the design (its own name, and `label`). */
    datasetNames: readonly string[];
    labelWidthMm: number;
    labelHeightMm: number;
  }): Promise<RenderWarning[]> {
    if (!args.purposeId) {
      return [];
    }
    const purpose = await this.prisma.printPurpose.findFirst({
      where: { ppoId: args.purposeId },
      select: { ppoCode: true },
    });
    if (purpose?.ppoCode !== PACK_LABEL_PURPOSE_CODE) {
      return [];
    }
    const bindings = labelBindings(args.definition, args.datasetNames);
    const bound = new Set(bindings.flatMap((binding) => [...binding.fields]));
    const warnings: RenderWarning[] = [];

    const missing = missingPackFields(bound);
    if (missing.length > 0) {
      const fields = missing.map((field) => FIELD_LABELS.get(field) ?? field).join(', ');
      warnings.push(
        wordedWarning(
          PACK_FIELD_MISSING,
          { fields },
          `This pack label does not print ${fields}: every pack must show them.`,
        ),
      );
    }

    const netQty = bindings.filter((binding) => binding.fields.has('net_qty'));
    if (netQty.length > 0 && args.companyId) {
      const height = Math.max(
        ...netQty.map((binding) =>
          this.measurer.capHeightMm({
            family: binding.element.font?.family ?? 'NotoSans',
            sizePt: binding.element.font?.size ?? 9,
            bold: binding.element.font?.bold ?? false,
            italic: binding.element.font?.italic ?? false,
          }),
        ),
      );
      const area = (args.labelWidthMm * args.labelHeightMm) / 100;
      const min = await this.minHeight(args.companyId, area);
      if (min !== null && height + 1e-9 < min) {
        const params = { height: figureText(height), area: figureText(area), min: figureText(min) };
        warnings.push(
          wordedWarning(
            NETQTY_TOO_SMALL,
            params,
            `Net qty prints ${params.height} mm high; a ${params.area} cm² label needs at least ${params.min} mm.`,
          ),
        );
      }
    }
    return warnings;
  }

  /** LM_NETQTY_MIN_HEIGHT for this label area, or null when no row is in force. */
  private async minHeight(companyId: string, areaCm2: number): Promise<number | null> {
    const today = istToday();
    const rows = await this.prisma.$queryRaw<Array<{ band: string }>>`
      SELECT DISTINCT s.stl_applies_to AS band
        FROM public.statutory_limits s
       WHERE s.stl_code = ${STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT}
         AND s.stl_is_deleted = false
         AND s.stl_is_active = true
         AND (s.stl_company_id IS NULL OR s.stl_company_id = ${companyId}::uuid)
         AND s.stl_effective_from <= ${today}::date
         AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= ${today}::date)`;
    const band = areaBand(
      areaCm2,
      rows.map((row) => row.band),
    );
    if (!band) {
      return null;
    }
    const limit = await resolveStatutoryLimit(
      this.prisma,
      companyId,
      STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT,
      today,
      band,
    );
    if (!limit) {
      this.logger.warn(
        `No ${STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT} row for band ${band} on ${today}`,
      );
    }
    return limit?.value ?? null;
  }
}
