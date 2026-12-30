import type { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ImportColumnSpec } from 'src/common/master-import/import-columns';
import { addedOnText, wordedProblem } from 'src/common/master-import/import-problems';
import type { ImportProblem } from 'src/common/master-import/import-types';
import { nameKey } from 'src/common/party/party-name-offer';
import type { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import { ItemErrorCode } from '../items-master/types/item-error-codes';
import { ItemEanErrorCode } from '../items-ean-code-master/types/item-ean-error-codes';
import { ItemPriceErrorCode } from '../items-price-master/types/item-price-error-codes';
import { ItemReorderErrorCode } from '../items-reorder-master/types/item-reorder-error-codes';
import { DESIGN_KEY, PRICE_KEYS, REORDER_KEYS, UNIT_KEYS } from './item-import.columns';
import type { ItemImportHolders, TaxEntry } from './item-import.lookups';
import { money } from './item-import.prices';
import { itemProblem } from './item-import.new-masters';
import { barcodesOf, MASTER_WORDS } from './item-import.rows';
import { ItemImportErrorCode as Code } from './types/item-import-error-codes';

/**
 * Item Import rev 1 §4.3 — a refused composite save as row problems, moved out of the service
 * (review fix batch 14-12) so it can be tested alone: a name / barcode / code / SKU taken since the
 * check in the import's own words (with who holds it), any unit's barcode taken (ITEM_EAN_CODE_TAKEN,
 * fix 2; rev 3: on the Unit n barcode column it was typed in), a price below the cess
 * (ITEM_PRICE_NEGATIVE_FIGURE, the backstop of
 * fix 1), a master deleted or switched off since the check on its column with its name, the card's
 * HSN codes as they are, anything else ITEM_IMPORT_ROW_FAILED with the server's
 * message. `refusalProblems` never throws (fix 5): a failure while reading the refusal is
 * ROW_FAILED, so one row cannot lose the whole batch answer.
 */

/** The refused row: the save's object, and its cells as the check showed them (outcome.values). */
export interface RefusedRow {
  dto: SaveItemCompositeDto;
  values: Readonly<Record<string, string>>;
}

export type RefusalMasters = Readonly<Record<keyof typeof MASTER_WORDS, readonly { id: string; name: string }[]>>;

/** What the mapping reads besides the row. */
export interface RefusalContext {
  specs: readonly ImportColumnSpec[];
  taxes: readonly TaxEntry[];
  /** The masters as the check read them: the name of one that is gone now. */
  masters: RefusalMasters;
  /** Who holds these names / codes / SKUs / barcodes now (loadItemHolders of this company). */
  loadHolders: (input: { names: string[]; codes: string[]; skus: string[]; barcodes: string[] }) => Promise<ItemImportHolders>;
}

type RefusalDetail = { code?: unknown; field?: unknown; message?: unknown; params?: { state?: unknown } };

const SLOTS = ['a', 'b', 'c', 'd'] as const;

const TAKEN_CODES = new Set<string>([
  ItemErrorCode.NAME_TAKEN,
  ItemErrorCode.BARCODE_TAKEN,
  ItemErrorCode.CODE_TAKEN,
  ItemErrorCode.SKU_TAKEN,
  ItemEanErrorCode.CODE_TAKEN,
]);

function detailsOf(error: HttpException): RefusalDetail[] {
  const body = error.getResponse();
  return typeof body === 'object' && body !== null && Array.isArray((body as { errors?: unknown }).errors)
    ? (body as { errors: RefusalDetail[] }).errors
    : [];
}

/** The item save's reference checks and foreign keys: a master the row names is not live any more. */
const MASTER_GONE_CODES = new Set<string>([
  ItemErrorCode.REFERENCE_RETIRED,
  ItemErrorCode.UNKNOWN_GROUP,
  ItemErrorCode.UNKNOWN_BRAND,
  ItemErrorCode.UNKNOWN_CATEGORY,
  ItemErrorCode.UNKNOWN_SECTION,
  ItemErrorCode.UNKNOWN_SUPPLIER,
  ItemErrorCode.UNKNOWN_TAX_RATE,
  ItemErrorCode.UNKNOWN_TRACK_PRESET,
  ItemErrorCode.UNKNOWN_UNIT,
  ItemErrorCode.STICKER_DESIGN_INVALID,
  ItemReorderErrorCode.GODOWN_OUT_OF_SCOPE,
]);

/** The refusal's field → its master. The column has the same key, but for the unit and the godown. */
const MASTER_OF_FIELD: Readonly<Record<string, keyof typeof MASTER_WORDS>> = {
  item_group_id: 'groups',
  item_brand_id: 'brands',
  item_category_id: 'categories',
  item_section_id: 'sections',
  item_supplier_id: 'suppliers',
  item_default_tax_id: 'taxes',
  item_track_preset_id: 'presets',
  [DESIGN_KEY]: 'designs',
  item_base_unit_id: 'units',
  ir_godown_id: 'godowns',
};

/** The column and the name of the master that is gone; null when the refusal does not say which. */
function masterGone(detail: RefusalDetail, row: RefusedRow, ctx: RefusalContext, column: (key: string) => string): ImportProblem | null {
  const field = typeof detail.field === 'string' ? detail.field : '';
  const list = MASTER_OF_FIELD[field];
  if (!list) return null;
  const { dto } = row;
  const id = field === 'ir_godown_id' ? dto.reorders?.[0]?.ir_godown_id : (dto as unknown as Record<string, unknown>)[field];
  const key =
    field === 'ir_godown_id'
      ? REORDER_KEYS.godown
      : field === 'item_base_unit_id'
        ? UNIT_KEYS.unit(unitNumbers(dto).get(String(id)) ?? 1)
        : field;
  const value = ctx.masters[list].find((entry) => entry.id === id)?.name ?? row.values[key];
  if (!value) return null;
  const off = detail.params?.state === 'inactive';
  return itemProblem({
    severity: 'ERROR',
    code: off ? Code.SWITCHED_OFF : Code.NOT_FOUND,
    field: key,
    column: column(key),
    params: { ...(off ? { kind: column(key) } : {}), value, master: MASTER_WORDS[list] },
  });
}

/** ROW_FAILED with the refusal's own words ("CODE: message"). */
function rowFailed(code: string, message: string): ImportProblem {
  return wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message: code ? `${code}: ${message}` : message });
}

/** Every barcode of the save (the main one, then the EAN rows), as typed. */
function barcodesOfDto(dto: SaveItemCompositeDto): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const code of [dto.item_default_barcode, ...(dto.ean_codes ?? []).map((ean) => ean.ean_code)]) {
    const text = typeof code === 'string' ? code.trim() : '';
    if (text && !seen.has(text.toUpperCase())) {
      seen.add(text.toUpperCase());
      out.push(text);
    }
  }
  return out;
}

/** UPPER(barcode) → the column key it was typed in (rev 3: Unit 1 / 2 / 3 barcode, comma lists). */
function barcodeKeys(values: Readonly<Record<string, string>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of [1, 2, 3] as const) {
    const key = UNIT_KEYS.barcode(n);
    for (const code of barcodesOf(values[key] ?? '')) {
      if (!out.has(code.toUpperCase())) out.set(code.toUpperCase(), key);
    }
  }
  return out;
}

const dec = (value: unknown): Prisma.Decimal => {
  try {
    return new Prisma.Decimal(typeof value === 'number' || typeof value === 'string' ? value : 0);
  } catch {
    return new Prisma.Decimal(0);
  }
};

/**
 * The unit number of each unit of the save (rev 3): Unit 1 = the first (biggest) row, then 2, 3 in
 * the order saved (iuc_unit_slno, else as listed), as the file's blocks are.
 */
function unitNumbers(dto: SaveItemCompositeDto): Map<string, 1 | 2 | 3> {
  const out = new Map<string, 1 | 2 | 3>();
  const rows = [...(dto.unit_conversions ?? [])]
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.iuc_unit_id)
    .sort((a, b) => (Number(a.row.iuc_unit_slno ?? 0) || a.index + 1) - (Number(b.row.iuc_unit_slno ?? 0) || b.index + 1));
  rows.forEach(({ row }, index) => {
    if (index < 3) out.set(row.iuc_unit_id, (index + 1) as 1 | 2 | 3);
  });
  return out;
}

/**
 * The backstop of review fix 1: the price lines of the save whose w/o tax figure is below 0, each as
 * PRICE_BELOW_CESS on the with-tax column (the check raises the same before any save).
 */
function belowCessProblems(dto: SaveItemCompositeDto, ctx: RefusalContext, column: (key: string) => string): ImportProblem[] {
  const tax = ctx.taxes.find((entry) => entry.id === dto.item_default_tax_id);
  const cess = money(tax?.cessQty ?? new Prisma.Decimal(0));
  const numbers = unitNumbers(dto);
  const out: ImportProblem[] = [];
  for (const line of (dto.prices ?? []) as unknown as Record<string, unknown>[]) {
    const n = numbers.get(String(line.ipm_uc_unit_id ?? ''));
    if (!n) continue;
    const pairs: [string, string, string][] = [
      ['ipm_cost_price', 'ipm_cost_wot', PRICE_KEYS.cost(n)],
      ...SLOTS.map((slot): [string, string, string] => [`ipm_sales_price_${slot}`, `ipm_price_${slot}_wot`, PRICE_KEYS.price(n, slot)]),
    ];
    for (const [priceField, wotField, key] of pairs) {
      if (dec(line[wotField]).lessThan(0)) {
        out.push(
          wordedProblem({
            severity: 'ERROR',
            code: Code.PRICE_BELOW_CESS,
            field: key,
            column: column(key),
            params: { value: money(dec(line[priceField])), cess },
          }),
        );
      }
    }
  }
  return out;
}

/** The refusal as row problems; may throw (a holder lookup) — `refusalProblems` is the safe one. */
export async function problemsOfRefusal(error: HttpException, row: RefusedRow, ctx: RefusalContext): Promise<ImportProblem[]> {
  const errors = detailsOf(error);
  if (errors.length === 0) {
    return [wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message: error.message })];
  }
  const { dto } = row;
  const allBarcodes = barcodesOfDto(dto);
  const holders = errors.some((detail) => typeof detail.code === 'string' && TAKEN_CODES.has(detail.code))
    ? await ctx.loadHolders({
        names: [dto.item_name_en],
        codes: dto.item_code ? [dto.item_code] : [],
        skus: dto.item_sku ? [dto.item_sku] : [],
        barcodes: allBarcodes,
      })
    : null;
  const column = (key: string) => ctx.specs.find((spec) => spec.key === key)?.header.replace(/\s*\*$/, '') ?? key;
  return errors.flatMap((detail): ImportProblem[] => {
    const code = typeof detail.code === 'string' ? detail.code : '';
    const message = typeof detail.message === 'string' ? detail.message : error.message;
    if (MASTER_GONE_CODES.has(code)) {
      return [masterGone(detail, row, ctx, column) ?? rowFailed(code, message)];
    }
    switch (code) {
      case ItemErrorCode.NAME_TAKEN: {
        const holder = holders?.names.get(nameKey(dto.item_name_en)) ?? holders?.names.values().next().value;
        return [
          wordedProblem({
            severity: 'DUPLICATE',
            code: Code.ALREADY_ITEM,
            field: 'item_name_en',
            column: column('item_name_en'),
            params: { addedOn: addedOnText(holder?.createdOn ?? null) },
          }),
        ];
      }
      case ItemErrorCode.BARCODE_TAKEN: {
        const main = dto.item_default_barcode ?? '';
        // Rev 3: the main code sits in its unit's barcode cell (the base's, else the next unit up's).
        const mainKey = barcodeKeys(row.values).get(main.trim().toUpperCase()) ?? UNIT_KEYS.barcode(1);
        return [
          wordedProblem({
            severity: 'ERROR',
            code: Code.BARCODE_TAKEN,
            field: mainKey,
            column: column(mainKey),
            params: {
              value: main,
              holder: holders?.barcodes.get(main.trim().toUpperCase()) ?? holders?.barcodes.values().next().value ?? '',
            },
          }),
        ];
      }
      case ItemEanErrorCode.CODE_TAKEN: {
        // Review fix 2: a unit's barcode put on another item between the check and the save — each
        // one now held, on the column it was typed in.
        const keys = barcodeKeys(row.values);
        const taken = allBarcodes.filter((barcode) => holders?.barcodes.has(barcode.toUpperCase()));
        if (taken.length === 0) {
          return [rowFailed(code, message)];
        }
        return taken.map((barcode) => {
          const key = keys.get(barcode.toUpperCase()) ?? UNIT_KEYS.barcode(1);
          return wordedProblem({
            severity: 'ERROR',
            code: Code.BARCODE_TAKEN,
            field: key,
            column: column(key),
            params: { value: barcode, holder: holders!.barcodes.get(barcode.toUpperCase())! },
          });
        });
      }
      case ItemErrorCode.CODE_TAKEN:
      case ItemErrorCode.SKU_TAKEN: {
        const key = code === ItemErrorCode.CODE_TAKEN ? 'item_code' : 'item_sku';
        const value = (key === 'item_code' ? dto.item_code : dto.item_sku) ?? '';
        const map = key === 'item_code' ? holders?.codes : holders?.skus;
        return [
          wordedProblem({
            severity: 'ERROR',
            code: Code.VALUE_TAKEN,
            field: key,
            column: column(key),
            params: { value, holder: map?.get(value.trim().toLowerCase()) ?? map?.values().next().value ?? '' },
          }),
        ];
      }
      case ItemPriceErrorCode.NEGATIVE_FIGURE: {
        // Review fix 1 backstop: should never come, the check refuses a price below the cess first.
        const located = belowCessProblems(dto, ctx, column);
        return located.length > 0 ? located : [rowFailed(code, message)];
      }
      case ItemErrorCode.HSN_NOT_IN_LIST:
      case ItemErrorCode.HSN_TOO_SHORT:
        return [wordedProblem({ severity: 'ERROR', code, field: 'item_hsn_code', column: column('item_hsn_code') })];
      default:
        return [rowFailed(code, message)];
    }
  });
}

/**
 * Review fix 5 — the refusal as row problems, never a throw: when reading the refusal fails (the
 * holder lookup, an odd body), the row is ROW_FAILED with the refusal's own words and `onFail` is
 * told (the service logs it). The rest of the batch carries on.
 */
export async function refusalProblems(
  error: HttpException,
  row: RefusedRow,
  ctx: RefusalContext,
  onFail?: (failure: unknown) => void,
): Promise<ImportProblem[]> {
  try {
    return await problemsOfRefusal(error, row, ctx);
  } catch (failure) {
    onFail?.(failure);
    let first: RefusalDetail | undefined;
    try {
      first = detailsOf(error)[0];
    } catch {
      first = undefined;
    }
    const code = typeof first?.code === 'string' ? first.code : '';
    const message = typeof first?.message === 'string' ? first.message : error.message;
    return [rowFailed(code, message)];
  }
}
