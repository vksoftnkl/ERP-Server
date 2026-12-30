import { Prisma } from '@prisma/client';
import type { ImportColumnSpec } from 'src/common/master-import/import-columns';
import {
  cellShown,
  readDecimal,
  readDigits,
  readInt,
  readText,
  readYesNo,
  type CellResult,
} from 'src/common/master-import/import-cells';
import { wordingFor } from 'src/common/error-wording/error-wording';
import {
  addedOnText,
  applyDtoRefusal as engineApplyDtoRefusal,
  rowStatusOf,
} from 'src/common/master-import/import-problems';
import type {
  ImportCheckRow,
  ImportFilled,
  ImportProblem,
  ImportSeverity,
  ImportSheetRow,
  RawCell,
} from 'src/common/master-import/import-types';
import { nameKey } from 'src/common/party/party-name-offer';
import { hsnProblem, type HsnCheckMode } from '../items-master/item-hsn-check.service';
import {
  BIG_UNIT_KEY,
  DEFAULT_UNIT_KEY,
  DESIGN_KEY,
  FOOD_TYPE_WORDS,
  ITC_WORDS,
  PRICE_KEYS,
  REORDER_KEYS,
  REORDER_TYPE_WORDS,
  SWITCH_KEYS,
  UNIT_KEYS,
  YESNO_ATTRIBUTES,
} from './item-import.columns';
import { CARD_START, cardStartDisplay, type ItemImportDefaults, type TemplateUnitRow } from './item-import.defaults';
import {
  matchMaster,
  matchTax,
  type GroupEntry,
  type CategoryEntry,
  type ItemImportHolders,
  type ItemImportMasters,
  type MasterEntry,
  type PresetEntry,
  type TaxEntry,
  type UnitEntry,
} from './item-import.lookups';
import {
  figureOf,
  markupOf,
  money,
  priceFindings,
  round2,
  shareOf,
  withoutTax,
  type BelowCostAction,
  type PriceTax,
} from './item-import.prices';
import { fitsColumn, mostOf, type NumberLimits } from './item-import.limits';
import { chainOf, isWhole, ratioText, templateWeights, unitChain, unitWeights, type ChainUnit } from './item-import.units';
import { itemProblem, KIND_WORD, MASTER_NAME_MAX, NEW_MASTER_ID, type NewMasterRef } from './item-import.new-masters';
import type { ItemImportPriceLevel, NewMasterKind } from './types/item-import-api.types';
import { ItemImportErrorCode as Code } from './types/item-import-error-codes';

/**
 * Item Import plan rev 1 §5.2 / §5.3, rev 3 (addendum 1, 17-12) — one item row checked, and the
 * composite DTO it saves as. Pure: every master, holder and setting comes in `ItemRowContext`, read
 * once per call. Order: name → duplicate name → lookups → defaults (template, group, category,
 * card) → HSN → units (biggest first, the last = the base) → barcodes (one comma list per unit) →
 * code / SKU → prices (one switch; a named unit's blank cost worked out, owner 17-12 Q42) →
 * reorder → Yes/No, numbers, lengths. Status = the worst severity. Each row also carries `tips`:
 * how a blank cost was worked out, and each figure's other figure at the item's tax (R3-14).
 */

export interface ItemRowContext {
  companyId: string;
  branchId: string;
  specs: readonly ImportColumnSpec[];
  /** Column key → the file column it is read from (visible columns the file has). */
  cellIndex: ReadonlyMap<string, number>;
  masters: ItemImportMasters;
  defaults: ItemImportDefaults;
  /** Names of the groups / brands switched off (nameKey): never offered as new. */
  switchedOff: Readonly<Record<NewMasterKind, ReadonlySet<string>>>;
  holders: ItemImportHolders;
  /** The switched-on levels, in column order. */
  levels: readonly ItemImportPriceLevel[];
  skipMrp: boolean;
  belowCost: BelowCostAction;
  /** The most each numeric column of the save holds. */
  limits: NumberLimits;
  hsn: { mode: HsnCheckMode; minDigits: number; inList: ReadonlySet<string> };
}

/** What earlier rows of the file hold (per call, file order). */
export interface ItemRowMemory {
  names: Map<string, number>;
  barcodes: Map<string, number>;
  codes: Map<string, number>;
  skus: Map<string, number>;
}

export function newRowMemory(): ItemRowMemory {
  return { names: new Map(), barcodes: new Map(), codes: new Map(), skus: new Map() };
}

export interface ItemRowOutcome extends ImportCheckRow {
  /** Column key → the tooltip line(s) of that cell (R3-14); {} when none. */
  tips: Record<string, string>;
  /** The composite save's object (READY / WARNING rows); null otherwise. */
  dto: Record<string, unknown> | null;
  /** The main barcode scans as another item. */
  looksSame: boolean;
  /** The HSN check warned: the save carries item_hsn_confirmed after the user's Yes. */
  hsnWarning: boolean;
  /** The groups / brands it names that do not exist; the dto has NEW_MASTER_ID in their place. */
  newMasters: NewMasterRef[];
}

export const MASTER_WORDS = {
  units: 'Units',
  groups: 'Item Groups',
  brands: 'Brands',
  categories: 'Categories',
  sections: 'Sections',
  taxes: 'Tax Rates',
  presets: 'Stock Track Presets',
  suppliers: 'Suppliers',
  godowns: "this branch's godowns",
  designs: 'the label designs',
} as const;

const BARCODE_MAX = 64;
const INTEGER_MAX = new Prisma.Decimal(2_147_483_647);
const MAX_MATCHES_SHOWN = 3;

/** A number of 0 or more at `places` (weights, holds, quantities). */
export function readNumber(raw: RawCell, places: number): CellResult<Prisma.Decimal> {
  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { kind: 'INVALID', shown: cellShown(raw) };
    }
    text = String(raw);
  } else {
    text = cellShown(raw).replace(/,/g, '');
    if (!text) {
      return { kind: 'BLANK' };
    }
  }
  if (!/^\d+(\.\d+)?$|^\.\d+$|^\d+(\.\d+)?e[-+]?\d+$/i.test(text)) {
    return { kind: 'INVALID', shown: cellShown(raw) };
  }
  return { kind: 'OK', value: new Prisma.Decimal(text).toDecimalPlaces(places, Prisma.Decimal.ROUND_HALF_UP) };
}

/** The codes of a barcode cell: commas (or semicolons) between them, spaces trimmed. */
export function barcodesOf(raw: RawCell): string[] {
  const shown = cellShown(raw);
  return shown
    ? shown
        .split(/[,;]/)
        .map((code) => code.trim())
        .filter((code) => code !== '')
    : [];
}

/** What the holder query needs of the whole sheet: every name, code, SKU and barcode typed. */
export function holderInputsOf(rows: readonly ImportSheetRow[], cellIndex: ReadonlyMap<string, number>) {
  const out = { names: [] as string[], codes: [] as string[], skus: [] as string[], barcodes: [] as string[] };
  const at = (row: ImportSheetRow, key: string): RawCell => {
    const index = cellIndex.get(key);
    return index === undefined ? null : (row.cells.get(index) ?? null);
  };
  for (const row of rows) {
    const name = cellShown(at(row, 'item_name_en'));
    if (name) out.names.push(name);
    const code = cellShown(at(row, 'item_code'));
    if (code) out.codes.push(code);
    const sku = cellShown(at(row, 'item_sku'));
    if (sku) out.skus.push(sku);
    for (const n of [1, 2, 3] as const) {
      out.barcodes.push(...barcodesOf(at(row, UNIT_KEYS.barcode(n))));
    }
  }
  return out;
}

/** The final HSN codes of every row need one list lookup: the typed ones plus every default. */
export function hsnCandidatesOf(
  rows: readonly ImportSheetRow[],
  cellIndex: ReadonlyMap<string, number>,
  masters: ItemImportMasters,
  defaults: ItemImportDefaults,
): string[] {
  const out = new Set<string>();
  const index = cellIndex.get('item_hsn_code');
  for (const row of rows) {
    const read = index === undefined ? null : readDigits(row.cells.get(index) ?? null);
    if (read?.kind === 'OK') out.add(read.value);
  }
  const template = defaults.byKey.get('item_hsn_code');
  if (template) out.add(String(template.value));
  for (const entry of [...masters.groups, ...masters.categories]) {
    if (entry.hsn?.trim()) out.add(entry.hsn.trim());
  }
  return [...out];
}

/** The tax as the price grid works it out. */
export function priceTaxOf(tax: TaxEntry): PriceTax {
  return { gst: tax.rate, cessPerc: tax.cessPerc, cessQty: tax.cessQty };
}

type Mark = 'ERROR' | 'WARNING';

/**
 * A tip's words: the catalogue's line (R3-14), else these (a catalogue not loaded yet). A `side`
 * asks for that variant row; a catalogue that has only the plain row of the code (an older
 * catalogue, before TIP_FROM_UNIT side=without) gets these words too, never the plain line.
 */
export function tipText(code: string, params: Record<string, string>, side?: 'with' | 'without'): string {
  const words = wordingFor({ code, params, ...(side ? { side } : {}) });
  const plainOnly = side !== undefined && words?.line !== undefined && wordingFor({ code, params })?.line === words.line;
  if (words?.line && !plainOnly) {
    return words.line;
  }
  if (code === Code.TIP_TWIN) {
    return `${side === 'with' ? 'With' : 'Without'} tax ${params.value} at ${params.tax}.`;
  }
  if (side === 'without') {
    return `Blank in the file: worked out from ${params.column} without tax ${params.value} ${params.op} ${params.count}.`;
  }
  return `Blank in the file: worked out from ${params.column} ${params.value} ${params.op} ${params.count}.`;
}

/**
 * Rev 3 fix batch B (owner 17-12) — the words of ITEM_IMPORT_UNIT1_FROM_TEMPLATE when the catalogue
 * has no row for it yet (catalogue 2026-12-17.3 carries it).
 */
const UNIT1_FROM_TEMPLATE_WORDS = {
  title: 'Unit 1 from the template',
  line: 'Unit 1 is blank, so these figures go on {unit} (from the default item template).',
  todo: 'Type Unit 1 yourself if they are for another unit.',
};

/** A cost or price as saved: with tax and without. */
interface Figure {
  price: Prisma.Decimal;
  wot: Prisma.Decimal;
}

/**
 * Follow-up to fix batch A (17-12) — the source figure a worked-out cost's tip names, when the
 * split ran on an unrounded w/o tax figure: the paisa figure when it gives the same answer
 * (102.68 ÷ 10 = 10.27), else the fewest places that do (0.892857 × 120 = 107.14, where 0.89 × 120
 * would read 106.80). The tip always adds up to the figure in the cell.
 */
export function sourceShown(exact: Prisma.Decimal, fromHolds: Prisma.Decimal, toHolds: Prisma.Decimal, worked: Prisma.Decimal): string {
  for (const places of [2, 4, 6, 8]) {
    const shown = exact.toDecimalPlaces(places, Prisma.Decimal.ROUND_HALF_UP);
    if (round2(shown.times(toHolds).div(fromHolds)).equals(worked)) {
      return places === 2 ? shown.toFixed(2) : shown.toFixed(places).replace(/0+$/, '').replace(/\.$/, '');
    }
  }
  return exact.toDecimalPlaces(10, Prisma.Decimal.ROUND_HALF_UP).toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
}

/** One item row: its problems, what it shows, and the save's object. */
export function checkItemRow(row: ImportSheetRow, ctx: ItemRowContext, memory: ItemRowMemory): ItemRowOutcome {
  const specByKey = new Map(ctx.specs.map((spec) => [spec.key, spec] as const));
  const visible = (key: string) => {
    const spec = specByKey.get(key);
    return spec !== undefined && !spec.hidden;
  };
  const columnOf = (key: string) => (specByKey.get(key)?.header ?? key).replace(/\s*\*$/, '');
  const raw = (key: string): RawCell => {
    const index = ctx.cellIndex.get(key);
    return index === undefined ? null : (row.cells.get(index) ?? null);
  };
  const values: Record<string, string> = {};
  const filled: Record<string, ImportFilled> = {};
  const marks: Record<string, Mark> = {};
  const tips: Record<string, string> = {};
  const problems: ImportProblem[] = [];
  let duplicate: ImportProblem | null = null;
  let looksSame = false;
  let hsnWarning = false;
  const newMasters: NewMasterRef[] = [];

  for (const key of ctx.cellIndex.keys()) {
    const shown = cellShown(raw(key));
    if (shown) values[key] = shown;
  }
  const add = (severity: ImportSeverity, code: string, key: string | null, params: Record<string, string> = {}) => {
    const problem = itemProblem({ severity, code, field: key, column: key ? columnOf(key) : null, params });
    problems.push(problem);
    if (key && (severity === 'ERROR' || severity === 'WARNING') && marks[key] !== 'ERROR') {
      marks[key] = severity;
    }
    return problem;
  };
  /** The figure does not fit its DB column: the row's own ERROR (29-12), with the most to type. */
  const tooBig = (key: string, value: string, max: Prisma.Decimal, min = '0') =>
    add('ERROR', Code.NUMBER_RANGE, key, { min, max: max.toFixed(), value });
  const fill = (key: string, display: string, kind: ImportFilled) => {
    if (visible(key)) {
      values[key] = display;
      filled[key] = kind;
    }
  };
  const addTip = (key: string, text: string) => {
    if (visible(key)) {
      tips[key] = tips[key] ? `${tips[key]}\n${text}` : text;
    }
  };
  const missing = (key: string) =>
    add('ERROR', ctx.defaults.gone.includes(key) ? Code.DEFAULT_GONE : Code.NO_DEFAULT, key);
  /** Barcodes, code and SKU of a row that would be imported: a later row with one of them is told. */
  const register: { barcodes: string[]; code: string | null; sku: string | null } = { barcodes: [], code: null, sku: null };
  const outcome = (dto: Record<string, unknown> | null): ItemRowOutcome => {
    const status = rowStatusOf(problems, duplicate);
    if (status === 'READY' || status === 'WARNING') {
      for (const code of register.barcodes) {
        if (!memory.barcodes.has(code)) memory.barcodes.set(code, row.rowNo);
      }
      if (register.code && !memory.codes.has(register.code)) memory.codes.set(register.code, row.rowNo);
      if (register.sku && !memory.skus.has(register.sku)) memory.skus.set(register.sku, row.rowNo);
    }
    return {
      rowNo: row.rowNo,
      status,
      ticked: status === 'READY' || status === 'WARNING',
      values,
      filled,
      marks,
      problems,
      tips,
      dto: status === 'READY' || status === 'WARNING' ? dto : null,
      looksSame,
      hsnWarning,
      newMasters,
    };
  };

  // ── 1. name, and a name already used ──────────────────────────────────────────────────────
  const nameRead = readText(raw('item_name_en'), { collapse: true });
  const name = nameRead.kind === 'OK' ? nameRead.value : '';
  if (!name) {
    add('ERROR', Code.NAME_BLANK, 'item_name_en');
  } else {
    values.item_name_en = name;
    if (name.length > 200) add('ERROR', Code.TOO_LONG, 'item_name_en', { max: '200' });
    const holder = ctx.holders.names.get(nameKey(name));
    const earlier = memory.names.get(nameKey(name));
    if (holder) {
      duplicate = add('DUPLICATE', Code.ALREADY_ITEM, 'item_name_en', { addedOn: addedOnText(holder.createdOn) });
    } else if (earlier !== undefined) {
      duplicate = add('DUPLICATE', Code.SAME_NAME_IN_FILE, 'item_name_en', { row: String(earlier) });
    } else {
      memory.names.set(nameKey(name), row.rowNo);
    }
    if (duplicate) {
      return outcome(null);
    }
  }

  // ── 2. lookups, 3. defaults ───────────────────────────────────────────────────────────────
  /** A group / brand no master has: a WARNING, and an entry with no tax, HSN, unit or tracking (29-12). */
  const newMaster = (key: string, value: string, kind: NewMasterKind, master: keyof typeof MASTER_WORDS) => {
    const typed = value.replace(/\s+/g, ' ').trim();
    const ref: NewMasterRef = { kind, key: nameKey(typed), name: typed };
    if (ctx.switchedOff[kind].has(ref.key)) {
      add('ERROR', Code.SWITCHED_OFF, key, { kind: KIND_WORD[kind], value: typed, master: MASTER_WORDS[master] });
      return null;
    }
    if (typed.length > MASTER_NAME_MAX) {
      add('ERROR', Code.TOO_LONG, key, { max: String(MASTER_NAME_MAX) });
      return null;
    }
    add('WARNING', kind === 'GROUP' ? Code.NEW_GROUP : Code.NEW_BRAND, key, { value: typed });
    newMasters.push(ref);
    return { id: NEW_MASTER_ID, name: typed, others: [], taxId: null, hsn: null, unitId: null, presetId: null };
  };
  const lookup = <T extends MasterEntry>(
    key: string,
    entries: readonly T[],
    master: keyof typeof MASTER_WORDS,
    /** Groups and brands: a name that is not found. */
    notFound?: (value: string) => T | null,
  ) => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return { kind: 'BLANK' as const };
    const match = matchMaster(read.value, entries);
    if (match.kind === 'OK') return { kind: 'OK' as const, entry: match.entry };
    if (match.kind === 'MANY') {
      add('ERROR', Code.NAME_AMBIGUOUS, key, { value: read.value, matches: match.names.slice(0, MAX_MATCHES_SHOWN).join(', ') });
    } else if (notFound) {
      const entry = notFound(read.value);
      if (entry) return { kind: 'OK' as const, entry };
    } else {
      add('ERROR', Code.NOT_FOUND, key, { value: read.value, master: MASTER_WORDS[master] });
    }
    return { kind: 'BAD' as const };
  };
  const templateEntry = <T extends MasterEntry>(key: string, entries: readonly T[]): T | null => {
    const value = ctx.defaults.byKey.get(key)?.value;
    return typeof value === 'string' ? (entries.find((entry) => entry.id === value) ?? null) : null;
  };
  /** Cell → template → (none, or a refusal for a required column). */
  const resolve = <T extends MasterEntry>(
    key: string,
    entries: readonly T[],
    master: keyof typeof MASTER_WORDS,
    required: boolean,
    notFound?: (value: string) => T | null,
  ): T | null => {
    const typed = lookup(key, entries, master, notFound);
    if (typed.kind === 'OK') return typed.entry;
    if (typed.kind === 'BAD') return null;
    const fromTemplate = templateEntry(key, entries);
    if (fromTemplate) {
      fill(key, fromTemplate.name, 'DEFAULT');
      return fromTemplate;
    }
    if (required) missing(key);
    return null;
  };

  const group = resolve<GroupEntry>('item_group_id', ctx.masters.groups, 'groups', true, (value) =>
    newMaster('item_group_id', value, 'GROUP', 'groups'),
  );
  // A blank Brand = no brand, never the template's (owner 29-12).
  const brand = resolve<MasterEntry>('item_brand_id', ctx.masters.brands, 'brands', false, (value) =>
    newMaster('item_brand_id', value, 'BRAND', 'brands'),
  );
  const category = resolve<CategoryEntry>('item_category_id', ctx.masters.categories, 'categories', false);
  const section = resolve('item_section_id', ctx.masters.sections, 'sections', false);
  const supplier = resolve('item_supplier_id', ctx.masters.suppliers, 'suppliers', false);
  // A file without the column (made before 30-12) imports as before: no design, not even the template's.
  const design = ctx.cellIndex.has(DESIGN_KEY) ? resolve(DESIGN_KEY, ctx.masters.designs, 'designs', false) : null;
  const groupTyped = readText(raw('item_group_id')).kind !== 'BLANK';
  const groupBad = groupTyped && !group;

  // Tax: cell (name, else rate) → template → group → category.
  let tax: TaxEntry | null = null;
  const taxRead = readText(raw('item_default_tax_id'));
  if (taxRead.kind === 'OK') {
    const match = matchTax(taxRead.value, ctx.masters.taxes);
    if (match.kind === 'OK') {
      tax = match.entry;
    } else if (match.kind === 'RATE_MANY') {
      add('ERROR', Code.TAX_RATE_AMBIGUOUS, 'item_default_tax_id', {
        value: taxRead.value,
        taxes: match.names.slice(0, MAX_MATCHES_SHOWN).join(', '),
      });
    } else if (match.kind === 'MANY') {
      add('ERROR', Code.NAME_AMBIGUOUS, 'item_default_tax_id', {
        value: taxRead.value,
        matches: match.names.slice(0, MAX_MATCHES_SHOWN).join(', '),
      });
    } else {
      add('ERROR', Code.NOT_FOUND, 'item_default_tax_id', { value: taxRead.value, master: MASTER_WORDS.taxes });
    }
  } else {
    const liveTax = (id: string | null | undefined) => (id ? (ctx.masters.taxes.find((t) => t.id === id) ?? null) : null);
    const fromTemplate = templateEntry('item_default_tax_id', ctx.masters.taxes);
    const fromGroup = liveTax(group?.taxId);
    const fromCategory = liveTax(category?.taxId);
    if (fromTemplate) {
      tax = fromTemplate;
      fill('item_default_tax_id', tax.name, 'DEFAULT');
    } else if (fromGroup) {
      tax = fromGroup;
      fill('item_default_tax_id', tax.name, 'GROUP');
    } else if (fromCategory) {
      tax = fromCategory;
      fill('item_default_tax_id', tax.name, 'CATEGORY');
    } else if (!groupBad) {
      missing('item_default_tax_id');
    }
  }

  // HSN: cell (digits, up to 8) → template → group → category.
  let hsn: string | null = null;
  const hsnRaw = raw('item_hsn_code');
  const hsnRead = readDigits(hsnRaw);
  if (hsnRead.kind === 'OK') {
    if (hsnRead.value.length > 8) {
      add('ERROR', Code.HSN_INVALID, 'item_hsn_code', { value: cellShown(hsnRaw) });
    } else {
      hsn = hsnRead.value;
    }
  } else if (hsnRead.kind === 'INVALID') {
    add('ERROR', Code.HSN_INVALID, 'item_hsn_code', { value: hsnRead.shown });
  } else {
    const ok = (code: string | null | undefined) => (code && /^\d{1,8}$/.test(code.trim()) ? code.trim() : null);
    const fromTemplate = ok(ctx.defaults.byKey.get('item_hsn_code')?.value as string | undefined);
    const fromGroup = ok(group?.hsn);
    const fromCategory = ok(category?.hsn);
    if (fromTemplate) {
      hsn = fromTemplate;
      fill('item_hsn_code', hsn, 'DEFAULT');
    } else if (fromGroup) {
      hsn = fromGroup;
      fill('item_hsn_code', hsn, 'GROUP');
    } else if (fromCategory) {
      hsn = fromCategory;
      fill('item_hsn_code', hsn, 'CATEGORY');
    } else if (!groupBad) {
      missing('item_hsn_code');
    }
  }

  // Tracked as: cell → template → the group's policy (the item follows its group) → Plain stock.
  let presetId: string | null = null;
  const presetTyped = lookup<PresetEntry>('item_track_preset_id', ctx.masters.presets, 'presets');
  if (presetTyped.kind === 'OK') {
    presetId = presetTyped.entry.id;
  } else if (presetTyped.kind === 'BLANK') {
    const fromTemplate = templateEntry('item_track_preset_id', ctx.masters.presets);
    const groupPreset = group?.presetId ? ctx.masters.presets.find((p) => p.id === group.presetId) : undefined;
    if (fromTemplate) {
      presetId = fromTemplate.id;
      fill('item_track_preset_id', fromTemplate.name, 'DEFAULT');
    } else if (groupPreset) {
      fill('item_track_preset_id', groupPreset.name, 'GROUP');
    } else {
      const plain = ctx.masters.presets.find((p) => p.code === 'NONE') ?? null;
      presetId = plain?.id ?? null;
      fill('item_track_preset_id', plain?.name ?? 'Plain stock', 'RULE');
    }
  }

  // ── 4. HSN check (the card's, ItemHsnCheckService) ───────────────────────────────────────
  if (hsn && ctx.hsn.mode !== 'OFF') {
    const problem = hsnProblem(hsn, ctx.hsn.inList.has(hsn), ctx.hsn.minDigits);
    if (problem) {
      const severity = ctx.hsn.mode === 'WARN' ? 'WARNING' : 'ERROR';
      add(severity, problem.code, 'item_hsn_code');
      hsnWarning = severity === 'WARNING';
    }
  }

  // ── 5. units (rev 3, R3-1 / R3-2 / R3-12) ────────────────────────────────────────────────
  // Unit 1 = the biggest; "Unit 2 in one Unit 1" / "Unit 3 in one Unit 2" = how many of it make one
  // of the unit before (the card's iuc_unit_factor); the last unit filled is the base.
  const unitRead = (n: 1 | 2 | 3) => lookup<UnitEntry>(UNIT_KEYS.unit(n), ctx.masters.units, 'units');
  const u1 = unitRead(1);
  const u2 = unitRead(2);
  const u3 = unitRead(3);
  const unitReads = { 1: u1, 2: u2, 3: u3 } as const;
  const numberCell = (key: string, places: number, column: string, min?: string): Prisma.Decimal | null => {
    const read = readNumber(raw(key), places);
    if (read.kind === 'INVALID') {
      add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
      return null;
    }
    if (read.kind === 'OK' && !fitsColumn(ctx.limits, column, read.value)) {
      tooBig(key, cellShown(raw(key)), mostOf(ctx.limits, column, places), min);
      return null;
    }
    return read.kind === 'OK' ? read.value : null;
  };
  const filledCell = (key: string) => readText(raw(key)).kind !== 'BLANK';
  /** Unit n's own columns (count, kg, barcode, prices) typed with no unit = UNIT_BLANK. */
  const unitColumnsOf = (n: 2 | 3): string[] => [
    UNIT_KEYS.count(n),
    UNIT_KEYS.weight(n),
    UNIT_KEYS.barcode(n),
    PRICE_KEYS.cost(n),
    ...ctx.levels.map((level) => PRICE_KEYS.price(n, level.slot)),
    PRICE_KEYS.mrp(n),
    PRICE_KEYS.min(n),
  ];
  for (const n of [2, 3] as const) {
    if (unitReads[n].kind === 'BLANK') {
      for (const key of unitColumnsOf(n)) {
        if (filledCell(key)) add('ERROR', Code.UNIT_BLANK, key, { unitColumn: columnOf(UNIT_KEYS.unit(n)) });
      }
    }
  }
  if (u3.kind !== 'BLANK' && u2.kind === 'BLANK') {
    add('ERROR', Code.UNIT_BLANK, UNIT_KEYS.unit(3), { unitColumn: columnOf(UNIT_KEYS.unit(2)) });
  }
  // Q51: with the biggest unit first, a lone Unit 2 (or 3) has no unit to sit inside.
  if (u1.kind === 'BLANK' && u2.kind !== 'BLANK') {
    add('ERROR', Code.UNIT_BLANK, UNIT_KEYS.unit(2), { unitColumn: columnOf(UNIT_KEYS.unit(1)) });
  }
  const typedExtra = u2.kind !== 'BLANK' || u3.kind !== 'BLANK';
  const weightOf = {
    1: numberCell(UNIT_KEYS.weight(1), 6, 'iuc_uom_weight'),
    2: numberCell(UNIT_KEYS.weight(2), 6, 'iuc_uom_weight'),
    3: numberCell(UNIT_KEYS.weight(3), 6, 'iuc_uom_weight'),
  } as const;
  /** A unit's name as the check words it: the unit, else what was typed, else its column. */
  const unitWord = (n: 1 | 2 | 3) => {
    const read = unitReads[n];
    if (read.kind === 'OK') return read.entry.name;
    const typed = readText(raw(UNIT_KEYS.unit(n)));
    return typed.kind === 'OK' ? typed.value : columnOf(UNIT_KEYS.unit(n));
  };

  let base: UnitEntry | null = null;
  let templateRows: TemplateUnitRow[] | null = null;
  /** The units of a typed (or single default) chain, biggest first, with each one's unit number. */
  let chain: ChainUnit[] = [];
  let numbers: (1 | 2 | 3)[] = [];
  let unitsOk = true;
  const liveUnit = (id: string | null | undefined) => (id ? (ctx.masters.units.find((u) => u.id === id) ?? null) : null);
  /** One unit (a one-row template, the group's or the category's): Unit 1, the base. */
  const singleChain = (unit: UnitEntry) => chainOf([{ unitId: unit.id, name: unit.name, count: null, weight: weightOf[1] }]);

  // The counts are checked whenever a Unit 2 / Unit 3 is named (Unit 1 typed or not).
  const entries: { n: 1 | 2 | 3; entry: UnitEntry; count: Prisma.Decimal | null }[] = [];
  if (u1.kind === 'OK') entries.push({ n: 1, entry: u1.entry, count: null });
  for (const n of [2, 3] as const) {
    const read = unitReads[n];
    if (read.kind !== 'OK') {
      if (read.kind === 'BAD') unitsOk = false;
      continue;
    }
    if (n === 3 && u2.kind !== 'OK') {
      unitsOk = false;
      continue;
    }
    if (entries.some((entry) => entry.entry.id === read.entry.id)) {
      add('ERROR', Code.UNIT_TWICE, UNIT_KEYS.unit(n), { unit: read.entry.name });
      unitsOk = false;
      continue;
    }
    const countKey = UNIT_KEYS.count(n);
    const above = unitWord((n - 1) as 1 | 2);
    const count = numberCell(countKey, 6, 'iuc_unit_factor', '1');
    if (count === null) {
      if (!filledCell(countKey)) {
        add('ERROR', Code.HOLDS_MISSING, countKey, { unitColumn: columnOf(UNIT_KEYS.unit(n)), unit: read.entry.name, above });
      }
      unitsOk = false;
      continue;
    }
    if (!count.greaterThan(1)) {
      add('ERROR', Code.HOLDS_TOO_SMALL, countKey, { unit: read.entry.name, above });
      unitsOk = false;
      continue;
    }
    if (!isWhole(count)) {
      add('WARNING', Code.UNIT_NOT_WHOLE, countKey, { u3name: above, ratio: ratioText(count), u2name: read.entry.name });
    }
    // Unit 1 holds the counts multiplied: each may fit where the product does not.
    const before = entries.reduce((holds, entry) => holds.times(entry.count ?? 1), new Prisma.Decimal(1));
    if (!fitsColumn(ctx.limits, 'iuc_to_base_factor', before.times(count))) {
      const max = mostOf(ctx.limits, 'iuc_to_base_factor', 0).div(before).toDecimalPlaces(0, Prisma.Decimal.ROUND_DOWN);
      tooBig(countKey, cellShown(raw(countKey)), max, '1');
      unitsOk = false;
      continue;
    }
    entries.push({ n, entry: read.entry, count });
  }

  if (u1.kind === 'OK') {
    chain = chainOf(entries.map((e) => ({ unitId: e.entry.id, name: e.entry.name, count: e.count, weight: weightOf[e.n] })));
    numbers = entries.map((e) => e.n);
    base = entries[entries.length - 1].entry;
  } else if (u1.kind === 'BAD') {
    unitsOk = false;
  } else if (typedExtra) {
    unitsOk = false; // UNIT_BLANK above
  } else {
    // Unit 1 blank (R3-12): the template's units, else the group's / category's one unit.
    const rows = ctx.defaults.units;
    if (rows && rows.length > 0) {
      const baseRow = rows.find((r) => r.isBase) ?? rows[rows.length - 1];
      base = liveUnit(baseRow.unitId);
      if (rows.length === 1 && base) {
        chain = singleChain(base);
        numbers = [1];
        fill(UNIT_KEYS.unit(1), baseRow.name, 'DEFAULT');
      } else {
        templateRows = rows;
        fill(UNIT_KEYS.unit(1), String(ctx.defaults.byKey.get(UNIT_KEYS.unit(1))?.display ?? baseRow.name), 'DEFAULT');
      }
    } else if (liveUnit(group?.unitId)) {
      base = liveUnit(group?.unitId);
      chain = singleChain(base!);
      numbers = [1];
      fill(UNIT_KEYS.unit(1), base!.name, 'GROUP');
    } else if (liveUnit(category?.unitId)) {
      base = liveUnit(category?.unitId);
      chain = singleChain(base!);
      numbers = [1];
      fill(UNIT_KEYS.unit(1), base!.name, 'CATEGORY');
    } else if (!groupBad) {
      missing(UNIT_KEYS.unit(1));
    }
  }
  if (!unitsOk) {
    chain = [];
    numbers = [];
  }
  // R3-2: the weight typed once (Unit 1 kg, else the biggest unit with one) is split by the base
  // units; a typed Unit 2 kg / Unit 3 kg is kept (Q41).
  if (chain.length > 0) {
    const { weights: worked, worked: isWorked } = unitWeights(chain);
    chain.forEach((_unit, index) => {
      if (!isWorked[index]) return;
      const key = UNIT_KEYS.weight(numbers[index]);
      fill(key, worked[index].toString(), 'RULE');
      if (!fitsColumn(ctx.limits, 'iuc_uom_weight', worked[index])) {
        tooBig(key, worked[index].toFixed(), mostOf(ctx.limits, 'iuc_uom_weight', 6));
      }
    });
  }

  /** The units of this row a Default / Big unit cell may name. */
  const rowUnits: UnitEntry[] = templateRows
    ? templateRows.map((r) => ctx.masters.units.find((u) => u.id === r.unitId)!).filter(Boolean)
    : chain.map((unit) => ctx.masters.units.find((u) => u.id === unit.unitId)!).filter(Boolean);
  const pickRowUnit = (key: string): string | null | 'BAD' => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return null;
    const match = matchMaster(read.value, rowUnits);
    if (match.kind === 'OK') return match.entry.id;
    add('ERROR', Code.UNIT_NOT_OF_ITEM, key, { value: read.value });
    return 'BAD';
  };
  // Fix batch 2 (17-12): units that failed have no row units to pick from, and no base to show —
  // the Default / Big unit cells are not judged (no extra UNIT_NOT_OF_ITEM) nor filled.
  const defaultUnit = unitsOk ? pickRowUnit(DEFAULT_UNIT_KEY) : null;
  const bigUnit = unitsOk ? pickRowUnit(BIG_UNIT_KEY) : null;
  // R3-4: a blank Default unit is the base (the last unit).
  if (unitsOk && defaultUnit === null && base && !templateRows) fill(DEFAULT_UNIT_KEY, base.name, 'CARD');

  let unitConversions: Record<string, unknown>[] = [];
  const baseUnit = base;
  if (unitsOk && baseUnit && defaultUnit !== 'BAD' && bigUnit !== 'BAD') {
    if (templateRows) {
      // R3-12: a typed Unit 1 kg goes on the template's first (biggest) row, and the other rows'
      // weights are worked out from it (kg of one base unit × the row's base units).
      const reworked = weightOf[1] === null ? null : templateWeights(templateRows, weightOf[1]);
      unitConversions = templateRows.map((r, index) => {
        const out: Record<string, unknown> = { ...r.row, iuc_base_unit_id: baseUnit.id };
        if (reworked && reworked[index] !== null) out.iuc_uom_weight = Number(reworked[index]!.toFixed(6));
        if (defaultUnit) out.iuc_is_default_unit = r.unitId === defaultUnit;
        if (bigUnit) out.iuc_is_big_unit = r.unitId === bigUnit;
        return out;
      });
    } else {
      unitConversions = unitChain(chain, { defaultUnitId: defaultUnit, bigUnitId: bigUnit }).map((r) => ({ ...r }));
    }
  }

  /**
   * The unit each Unit n block saves on (its barcodes, its price line): the typed chain's units; on
   * template units, Unit 1 = the template's first (biggest) row (R3-12).
   */
  const blockUnits: { n: 1 | 2 | 3; unitId: string; holds: Prisma.Decimal | null }[] = templateRows
    ? [{ n: 1, unitId: templateRows[0].unitId, holds: null }]
    : chain.map((unit, index) => ({ n: numbers[index], unitId: unit.unitId, holds: unit.holds }));

  // Fix batch B (owner 17-12): Unit 1 blank and the template's 2+ units — a Unit 1 figure, barcode or
  // reorder figure typed goes on the template's FIRST (biggest) unit, as built; the row says so (a
  // WARNING on the Unit 1 column), since a per-piece figure would land on the box.
  if (templateRows && templateRows.length > 1) {
    const unit1Keys = [
      UNIT_KEYS.weight(1),
      UNIT_KEYS.barcode(1),
      PRICE_KEYS.cost(1),
      ...ctx.levels.map((level) => PRICE_KEYS.price(1, level.slot)),
      PRICE_KEYS.mrp(1),
      PRICE_KEYS.min(1),
      REORDER_KEYS.min,
      REORDER_KEYS.max,
      REORDER_KEYS.level,
      REORDER_KEYS.qty,
    ];
    if (unit1Keys.some(filledCell)) {
      const unit = templateRows[0].name;
      const problem = add('WARNING', Code.UNIT1_FROM_TEMPLATE, UNIT_KEYS.unit(1), { unit });
      if (!problem.line) {
        problem.title = UNIT1_FROM_TEMPLATE_WORDS.title;
        problem.line = UNIT1_FROM_TEMPLATE_WORDS.line.replace('{unit}', unit);
        problem.todo = UNIT1_FROM_TEMPLATE_WORDS.todo;
      }
    }
  }

  // ── 6. barcodes (R3-6: one comma list per unit) ──────────────────────────────────────────
  const codesOf = (n: 1 | 2 | 3) => barcodesOf(raw(UNIT_KEYS.barcode(n)));
  // The item's main barcode = the base unit's first code, else the next unit up's (Q45).
  const namedUnits: (1 | 2 | 3)[] = blockUnits.length > 0 ? blockUnits.map((u) => u.n) : ([1, 2, 3] as const).filter((n) => unitReads[n].kind === 'OK');
  const mainN = [...namedUnits].reverse().find((n) => codesOf(n).length > 0) ?? null;
  const eanCodes: Record<string, unknown>[] = [];
  const seenInRow = new Set<string>();
  let mainBarcode: string | null = null;
  for (const n of [1, 2, 3] as const) {
    const key = UNIT_KEYS.barcode(n);
    const unit = blockUnits.find((u) => u.n === n) ?? null;
    codesOf(n).forEach((code, index) => {
      const isMain = n === mainN && index === 0;
      const upper = code.toUpperCase();
      if (code.length > BARCODE_MAX) {
        add('ERROR', Code.TOO_LONG, key, { max: String(BARCODE_MAX) });
        return;
      }
      if (seenInRow.has(upper)) {
        add('ERROR', Code.BARCODE_TWICE, key, { value: code });
        return;
      }
      seenInRow.add(upper);
      register.barcodes.push(upper);
      const earlier = memory.barcodes.get(upper);
      const holder = ctx.holders.barcodes.get(upper);
      if (holder !== undefined) {
        if (isMain) {
          looksSame = true;
          duplicate = add('DUPLICATE', Code.LOOKS_SAME_BARCODE, key, { holder });
        } else {
          add('ERROR', Code.BARCODE_TAKEN, key, { value: code, holder });
        }
      } else if (earlier !== undefined) {
        add('ERROR', Code.BARCODE_TWICE_IN_FILE, key, { value: code, row: String(earlier) });
      }
      if (isMain) mainBarcode = code;
      if (unit) {
        eanCodes.push({ ean_unit_id: unit.unitId, ean_code: code, ean_is_default: isMain, ean_is_active: true });
      }
    });
  }
  // The main code first (the card's default row), then the others in unit order.
  eanCodes.sort((a, b) => Number(b.ean_is_default) - Number(a.ean_is_default));
  eanCodes.forEach((ean, index) => {
    ean.ean_sl_no = index + 1;
  });

  // ── 7. item code, SKU ────────────────────────────────────────────────────────────────────
  const uniqueText = (key: 'item_code' | 'item_sku', max: number, taken: Map<string, string>, seen: Map<string, number>) => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return null;
    if (read.value.length > max) {
      add('ERROR', Code.TOO_LONG, key, { max: String(max) });
      return null;
    }
    const lower = read.value.toLowerCase();
    const holder = taken.get(lower);
    const earlier = seen.get(lower);
    if (holder !== undefined) {
      add('ERROR', Code.VALUE_TAKEN, key, { value: read.value, holder });
    } else if (earlier !== undefined) {
      add('ERROR', Code.VALUE_TWICE_IN_FILE, key, { value: read.value, row: String(earlier) });
    }
    return read.value;
  };
  const itemCode = uniqueText('item_code', 50, ctx.holders.codes, memory.codes);
  const itemSku = uniqueText('item_sku', 60, ctx.holders.skus, memory.skus);
  register.code = itemCode?.toLowerCase() ?? null;
  register.sku = itemSku?.toLowerCase() ?? null;

  // ── 8. prices (rev 3: R3-3 owner 17-12, R3-5, R3-7) ──────────────────────────────────────
  const priceTax = tax ? priceTaxOf(tax) : null;
  /** A cost, price, MRP or Min price cell (every such column is as wide as ipm_max_price). */
  const moneyCell = (key: string): Prisma.Decimal | null => {
    const read = readDecimal(raw(key));
    if (read.kind === 'INVALID') {
      add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
      return null;
    }
    const value = read.kind === 'OK' ? new Prisma.Decimal(read.value) : null;
    if (value && !fitsColumn(ctx.limits, 'ipm_max_price', value)) {
      tooBig(key, cellShown(raw(key)), mostOf(ctx.limits, 'ipm_max_price', 2));
      return null;
    }
    return value;
  };
  /** A switch (R3-5): Yes / No as typed; blank = `blank` (filled RULE); not Yes / No = YES_NO. */
  const switchOf = (key: string, blank: boolean): boolean => {
    const read = readYesNo(raw(key));
    if (read.kind === 'OK') return read.value;
    if (read.kind === 'INVALID') add('ERROR', Code.YES_NO, key, { value: read.shown });
    else fill(key, blank ? 'Yes' : 'No', 'RULE');
    return blank;
  };
  const pricesWithTax = switchOf(SWITCH_KEYS.prices, true);
  const costWithTax = switchOf(SWITCH_KEYS.cost, pricesWithTax);
  /** The tip with a figure's other figure at the item's tax (Q44). */
  const twinTip = (key: string, figure: Figure, typedWithTax: boolean) => {
    if (!tax) return;
    addTip(
      key,
      typedWithTax
        ? tipText(Code.TIP_TWIN, { value: money(figure.wot), tax: tax.name }, 'without')
        : tipText(Code.TIP_TWIN, { value: money(figure.price), tax: tax.name }, 'with'),
    );
  };
  const zero = new Prisma.Decimal(0);
  /** Cost cells whose figure is worked out (blank, or a typed 0). */
  const workedKeys = new Set<string>();
  /**
   * A figure through its switch: the twin worked out (and its tip unless `tip` is false), or
   * PRICE_BELOW_CESS. A 0 is "not set" (decision 7): never judged, no twin, no tip.
   */
  const figureAt = (key: string, value: Prisma.Decimal, typedWithTax: boolean, tip = true): Figure | 'BAD' => {
    if (value.isZero()) {
      return { price: zero, wot: zero };
    }
    const out = figureOf(value, typedWithTax, priceTax);
    if (out.kind === 'BELOW_CESS') {
      // Review fix 1: w/o tax would be below 0; the price table refuses it (chk_ipm_nonnegative).
      add('ERROR', Code.PRICE_BELOW_CESS, key, { value: money(out.price), cess: money(out.cess) });
      return 'BAD';
    }
    const result = { price: out.price, wot: out.wot };
    if (!fitsColumn(ctx.limits, 'ipm_cost_price', out.price) || !fitsColumn(ctx.limits, 'ipm_cost_wot', out.wot)) {
      // Said in the cell's own terms: a worked-out cost is shown as "Cost with tax?" says.
      const typed = filledCell(key) && !value.isZero() && !workedKeys.has(key);
      const cellWithTax = typed ? typedWithTax : costWithTax;
      const most = mostOf(ctx.limits, 'ipm_cost_price', 2);
      const max =
        cellWithTax || !priceTax ? most : withoutTax(most, priceTax).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
      tooBig(key, typed ? cellShown(raw(key)) : (cellWithTax ? out.price : out.wot).toFixed(2), max);
      return 'BAD';
    }
    if (tip && out.twinWorked) twinTip(key, result, typedWithTax);
    return result;
  };
  /** A figure that is set: not 0 (decision 7). */
  const isSet = (value: Prisma.Decimal | null | undefined): boolean => value !== null && value !== undefined && !value.isZero();
  /** A typed cost / price cell: null = blank, 'BAD' = refused (its problem added). */
  const typedFigure = (key: string, typedWithTax: boolean): Figure | null | 'BAD' => {
    const value = moneyCell(key);
    if (value === null) return filledCell(key) ? 'BAD' : null;
    return figureAt(key, value, typedWithTax);
  };

  // The cost of each unit as typed; then (Q42, owner 17-12) a NAMED unit's blank (or 0) cost = its
  // share of the nearest unit with a typed cost — above first (÷ the counts), else below (× the
  // counts), from the typed figure, to the paisa. Selling prices, MRP and Min are never worked out.
  const typedCost = new Map<number, Figure | null | 'BAD'>();
  const typedValue = new Map<number, Prisma.Decimal>();
  for (const unit of blockUnits) {
    const value = moneyCell(PRICE_KEYS.cost(unit.n));
    if (value === null) {
      typedCost.set(unit.n, filledCell(PRICE_KEYS.cost(unit.n)) ? 'BAD' : null);
      continue;
    }
    typedValue.set(unit.n, value);
    typedCost.set(unit.n, figureAt(PRICE_KEYS.cost(unit.n), value, costWithTax));
  }
  // Fix batch A (owner 17-12): a per-unit cess is a flat sum on EVERY unit, so a cost typed WITH
  // tax under such a tax is split WITHOUT tax (BOX w/o 102.68 → DZ 10.27, PCS 0.86, to the paisa),
  // and each unit's with-tax figure is worked out by the card's per-line formula (rate % + cess
  // per unit). A tax of rates only splits the typed figure as before (the same rule, no paisa drift).
  // Follow-up (17-12): the split starts from the UNROUNDED w/o figure of the typed cost and is
  // rounded to the paisa once, at the end, for each unit — going up never multiplies a rounded
  // figure (PCS 6.00 with tax → BOX w/o 0.892857… × 120 = 107.14, not 0.89 × 120 = 106.80).
  const splitWithoutTax = priceTax !== null && costWithTax && priceTax.cessQty.greaterThan(0);
  const costOf = new Map<number, Figure | null>();
  blockUnits.forEach((unit, index) => {
    const own = typedCost.get(unit.n) ?? null;
    // Owner 17-12 ~14:10: a typed 0 COST is a blank cell — worked out from the nearest typed cost
    // like one (BOX 60, DZ 0 → DZ 6.00); with no cost to work from it stays "not set" (no cost).
    const typedZero = own !== null && own !== 'BAD' && !isSet(typedValue.get(unit.n));
    if (own !== null && !typedZero) {
      costOf.set(unit.n, own === 'BAD' ? null : own);
      return;
    }
    if (!unit.holds) {
      costOf.set(unit.n, null);
      return;
    }
    // Fix batch 3: a typed 0 is "not set" (decision 7) and is no source.
    const hasTyped = (u: (typeof blockUnits)[number]) =>
      u.holds !== null && isSet(typedValue.get(u.n)) && typedCost.get(u.n) !== 'BAD';
    const above = blockUnits.slice(0, index).reverse().find(hasTyped);
    const source = above ?? blockUnits.slice(index + 1).find(hasTyped);
    if (!source) {
      costOf.set(unit.n, null);
      return;
    }
    const from = splitWithoutTax ? withoutTax(typedValue.get(source.n)!, priceTax!) : typedValue.get(source.n)!;
    const share = shareOf(from, source.holds!, unit.holds);
    const key = PRICE_KEYS.cost(unit.n);
    workedKeys.add(key);
    const worked = splitWithoutTax ? figureAt(key, share.value, false, false) : figureAt(key, share.value, costWithTax, false);
    // Fix batch 1: the cell shows the worked figure and says where it came from even when it is
    // refused (BELOW_CESS), so the error never sits on an empty cell. The cell is in the switch's
    // terms: with tax under "Cost with tax? Yes".
    const shown = splitWithoutTax && worked !== 'BAD' ? worked.price : share.value;
    fill(key, money(shown), 'RULE');
    // The "worked out" line goes first, the twin's after it.
    addTip(
      key,
      tipText(
        Code.TIP_FROM_UNIT,
        {
          column: columnOf(PRICE_KEYS.cost(source.n)),
          value: splitWithoutTax ? sourceShown(from, source.holds!, unit.holds, share.value) : money(from),
          op: share.op,
          count: ratioText(share.count),
        },
        splitWithoutTax ? 'without' : undefined,
      ),
    );
    if (worked === 'BAD') {
      costOf.set(unit.n, null);
      return;
    }
    if (isSet(worked.price) || isSet(worked.wot)) twinTip(key, worked, costWithTax);
    costOf.set(unit.n, worked);
  });

  const prices: Record<string, unknown>[] = [];
  for (const unit of blockUnits) {
    const n = unit.n;
    const cost = costOf.get(n) ?? null;
    const levels = ctx.levels.map((level) => {
      const read = typedFigure(PRICE_KEYS.price(n, level.slot), pricesWithTax);
      return { slot: level.slot, figure: read === 'BAD' ? null : read };
    });
    // MRP and Min price are always with tax (R3-5).
    const mrp = ctx.skipMrp ? null : moneyCell(PRICE_KEYS.mrp(n));
    const min = moneyCell(PRICE_KEYS.min(n));
    // Fix batch 3: a 0 is "not set" (decision 7) — a unit whose figures are all 0 or blank gets no
    // price line (a Decimal 0 is an object: `!mrp` never caught it).
    const figureSet = (figure: Figure | null | undefined) => !!figure && (isSet(figure.price) || isSet(figure.wot));
    if (!figureSet(cost) && !levels.some((level) => figureSet(level.figure)) && !isSet(mrp) && !isSet(min)) {
      continue;
    }
    const findings = priceFindings(
      {
        cost: cost?.price ?? zero,
        mrp: mrp ?? zero,
        min: min ?? zero,
        levels: levels.map((level) => ({ slot: level.slot, price: level.figure?.price ?? zero })),
      },
      { skipMrp: ctx.skipMrp, belowCost: ctx.belowCost },
    );
    for (const finding of findings) {
      switch (finding.code) {
        case 'MIN_ABOVE_MRP':
          add('ERROR', Code.MIN_ABOVE_MRP, PRICE_KEYS.min(n), { min: money(finding.min), mrp: money(finding.mrp) });
          break;
        case 'MRP_BELOW_COST':
          add('WARNING', Code.MRP_BELOW_COST, PRICE_KEYS.mrp(n), { mrp: money(finding.mrp), cost: money(finding.cost) });
          break;
        case 'PRICE_ABOVE_MRP':
          add('ERROR', Code.PRICE_ABOVE_MRP, PRICE_KEYS.price(n, finding.slot), {
            value: money(finding.value),
            mrp: money(finding.mrp),
          });
          break;
        case 'PRICE_BELOW_COST':
          add(finding.severity, Code.PRICE_BELOW_COST, PRICE_KEYS.price(n, finding.slot), {
            value: money(finding.value),
            cost: money(finding.cost),
          });
          break;
        case 'PRICE_BELOW_MIN':
          add('ERROR', Code.PRICE_BELOW_MIN, PRICE_KEYS.price(n, finding.slot), {
            value: money(finding.value),
            min: money(finding.min),
          });
          break;
      }
    }
    const line: Record<string, unknown> = {
      ipm_uc_unit_id: unit.unitId,
      ipm_company_id: ctx.companyId,
      ipm_branch_id: null,
      ipm_godown_id: null,
      ipm_sl_no: prices.length + 1,
      ipm_profit_type: 'By User',
      ipm_round_off: 0.01,
      ipm_cost_price: (cost?.price ?? zero).toNumber(),
      ipm_cost_wot: (cost?.wot ?? zero).toNumber(),
      ipm_max_price: (mrp ?? zero).toNumber(),
      ipm_min_price: (min ?? zero).toNumber(),
      ipm_is_active: true,
    };
    for (const level of levels) {
      const markup = markupOf(level.figure?.price ?? zero, level.figure?.wot ?? zero, cost?.wot ?? zero);
      const markupColumn = `ipm_price_${level.slot}_markup_perc`;
      if (!fitsColumn(ctx.limits, markupColumn, markup)) {
        add('ERROR', Code.MARKUP_TOO_BIG, PRICE_KEYS.price(n, level.slot), {
          value: cellShown(raw(PRICE_KEYS.price(n, level.slot))),
          max: mostOf(ctx.limits, markupColumn, 0).toFixed(),
          cost: money(cost!.price),
        });
      }
      line[`ipm_sales_price_${level.slot}`] = (level.figure?.price ?? zero).toNumber();
      line[`ipm_price_${level.slot}_wot`] = (level.figure?.wot ?? zero).toNumber();
      line[markupColumn] = markup.toNumber();
    }
    prices.push(line);
  }

  // ── 9. reorder ───────────────────────────────────────────────────────────────────────────
  const reorders: Record<string, unknown>[] = [];
  const roMin = numberCell(REORDER_KEYS.min, 3, 'ir_min_level');
  const roMax = numberCell(REORDER_KEYS.max, 3, 'ir_max_level');
  const roLevel = numberCell(REORDER_KEYS.level, 3, 'ir_reorder_level');
  const roQty = numberCell(REORDER_KEYS.qty, 3, 'ir_reorder_qty');
  const anyFigure = [REORDER_KEYS.min, REORDER_KEYS.max, REORDER_KEYS.level, REORDER_KEYS.qty].some(filledCell);
  if (anyFigure) {
    let godownId: string | null = null;
    const godown = lookup(REORDER_KEYS.godown, ctx.masters.godowns, 'godowns');
    if (godown.kind === 'OK') {
      godownId = godown.entry.id;
    } else if (godown.kind === 'BLANK') {
      if (ctx.masters.godowns.length === 1) {
        godownId = ctx.masters.godowns[0].id;
        fill(REORDER_KEYS.godown, ctx.masters.godowns[0].name, 'RULE');
      } else if (ctx.masters.godowns.length === 0) {
        add('ERROR', Code.REORDER_NO_GODOWN, REORDER_KEYS.godown);
      } else {
        add('ERROR', Code.REORDER_GODOWN, REORDER_KEYS.godown, { count: String(ctx.masters.godowns.length) });
      }
    }
    let type = 'Purchase';
    const typeRead = readText(raw(REORDER_KEYS.type));
    if (typeRead.kind === 'OK') {
      const word = REORDER_TYPE_WORDS.find((w) => w.toLowerCase() === typeRead.value.toLowerCase());
      if (word) {
        type = word;
      } else {
        add('ERROR', Code.NOT_IN_LIST, REORDER_KEYS.type, { value: typeRead.value, allowed: REORDER_TYPE_WORDS.join(', ') });
      }
    } else {
      fill(REORDER_KEYS.type, type, 'CARD');
    }
    const min = roMin ?? new Prisma.Decimal(0);
    const max = roMax ?? new Prisma.Decimal(0);
    const level = roLevel ?? new Prisma.Decimal(0);
    const maxRefused = roMax === null && filledCell(REORDER_KEYS.max);
    // A blank Max is saved as 0, and the reorder save refuses a Min above it.
    if (min.greaterThan(max) && !maxRefused) {
      add('ERROR', Code.REORDER_MIN_MAX, REORDER_KEYS.min, { min: min.toString(), max: max.toString() });
    } else if (level.greaterThan(0) && (level.lessThan(min) || (max.greaterThan(0) && level.greaterThan(max)))) {
      add('ERROR', Code.REORDER_LEVEL, REORDER_KEYS.level, { level: level.toString() });
    }
    // Fix batch C (owner 17-12): the file's Min / Max / Reorder level / Reorder qty are in Unit 1 (the
    // biggest unit, the one bought in; on template units its first row), and the row is saved on
    // that unit as the card's Reorder tab does (any unit of the item): Reorder → PO, the PO line
    // and the AI stock view read ir_uc_unit_id with its to-base factor.
    const reorderUnitId = blockUnits.find((unit) => unit.n === 1)?.unitId ?? null;
    if (baseUnit && reorderUnitId) {
      reorders.push({
        ir_branch_id: ctx.branchId,
        ir_unit_id: reorderUnitId,
        ir_godown_id: godownId,
        ir_sl_no: 1,
        ir_min_level: min.toNumber(),
        ir_max_level: max.toNumber(),
        ir_reorder_level: level.toNumber(),
        ir_reorder_qty: (roQty ?? new Prisma.Decimal(0)).toNumber(),
        ir_reorder_type: type,
        ir_is_active: true,
      });
    }
  }

  // ── 10. Yes / No, numbers, words, lengths ────────────────────────────────────────────────
  const plain: Record<string, unknown> = {};
  const templateOr = (key: string) => {
    const own = ctx.defaults.byKey.get(key);
    if (own) {
      fill(key, own.display, 'DEFAULT');
      return own.value;
    }
    const card = cardStartDisplay(key);
    if (card) fill(key, card.display, 'CARD');
    return card?.value ?? null;
  };
  for (const key of [...YESNO_ATTRIBUTES.map((c) => c.key), 'item_barcode_sticker', 'item_is_expiry_item']) {
    const read = readYesNo(raw(key));
    if (read.kind === 'OK') plain[key] = read.value;
    else if (read.kind === 'INVALID') add('ERROR', Code.YES_NO, key, { value: read.shown });
    else plain[key] = templateOr(key);
  }
  plain.item_incl_tax = ctx.defaults.byKey.get('item_incl_tax')?.value ?? CARD_START.item_incl_tax;
  for (const key of ['item_sort_order', 'item_expiry_days', 'item_intimate_before_days']) {
    const read = readInt(raw(key));
    if (read.kind === 'OK') plain[key] = read.value;
    // Digits only, and still not taken: more than an integer column holds.
    else if (read.kind === 'INVALID' && /^\d+$/.test(read.shown)) tooBig(key, read.shown, INTEGER_MAX);
    else if (read.kind === 'INVALID') add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
    else plain[key] = templateOr(key);
  }
  for (const key of ['item_min_shelf_life_pct', 'item_shortage_pct']) {
    const read = readDecimal(raw(key));
    if (read.kind === 'INVALID') add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
    else if (read.kind === 'OK') {
      if (new Prisma.Decimal(read.value).greaterThan(100)) {
        add('ERROR', Code.NUMBER_RANGE, key, { min: '0', max: '100', value: cellShown(raw(key)) });
      } else {
        plain[key] = new Prisma.Decimal(read.value).toNumber();
      }
    }
  }
  const packing = readDecimal(raw('item_packing_charge'));
  if (packing.kind === 'INVALID') add('ERROR', Code.NUMBER_INVALID, 'item_packing_charge', { value: packing.shown });
  else if (packing.kind === 'OK') {
    const charge = new Prisma.Decimal(packing.value);
    if (fitsColumn(ctx.limits, 'item_packing_charge', charge)) {
      plain.item_packing_charge = charge.toNumber();
    } else {
      tooBig('item_packing_charge', cellShown(raw('item_packing_charge')), mostOf(ctx.limits, 'item_packing_charge', 2));
    }
  }

  const word = <T extends { word: string; value: string | null }>(key: string, list: readonly T[], extra: (text: string) => T | undefined) => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return undefined;
    const typed = read.value.toLowerCase().replace(/[\s_-]+/g, ' ');
    const hit = list.find((w) => w.word.toLowerCase().replace(/[\s_-]+/g, ' ') === typed) ?? extra(read.value);
    if (!hit) {
      add('ERROR', Code.NOT_IN_LIST, key, { value: read.value, allowed: list.map((w) => w.word).join(', ') });
      return null;
    }
    return hit;
  };
  const itc = word('item_itc_class', ITC_WORDS, (text) =>
    ITC_WORDS.find((w) => (w.value ?? 'ELIGIBLE') === text.trim().toUpperCase()),
  );
  if (itc === undefined) plain.item_itc_class = templateOr('item_itc_class');
  else if (itc) plain.item_itc_class = itc.value;
  const food = word('item_food_type', FOOD_TYPE_WORDS, (text) => FOOD_TYPE_WORDS.find((w) => w.value === text.trim().toUpperCase()));
  if (food === undefined) {
    const own = ctx.defaults.byKey.get('item_food_type');
    if (own) {
      fill('item_food_type', own.display, 'DEFAULT');
      plain.item_food_type = own.value;
    }
  } else if (food) plain.item_food_type = food.value;
  // Stock policy: no column (R3-8); always Normal (an imported item has no recipe; coordinator 14-12).
  plain.item_stock_policy = 'NORMAL';

  const text = (key: string, max: number) => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return;
    if (read.value.length > max) add('ERROR', Code.TOO_LONG, key, { max: String(max) });
    else plain[key] = read.value;
  };
  text('item_name_ta', 200);
  text('item_alias', 200);
  text('item_notes', 250);
  text('item_label_note', 500);

  // ── 11. the save's object ────────────────────────────────────────────────────────────────
  if (!group || !tax || !hsn || !baseUnit) {
    return outcome(null);
  }
  const dto: Record<string, unknown> = {
    item_company_id: ctx.companyId,
    item_branch_id: null,
    item_name_en: name,
    ...(itemCode ? { item_code: itemCode } : {}),
    ...(itemSku ? { item_sku: itemSku } : {}),
    item_group_id: group.id,
    item_brand_id: brand?.id ?? null,
    item_category_id: category?.id ?? null,
    item_section_id: section?.id ?? null,
    item_supplier_id: supplier?.id ?? null,
    ...(design ? { [DESIGN_KEY]: design.id } : {}),
    item_default_tax_id: tax.id,
    item_hsn_code: hsn,
    item_track_preset_id: presetId,
    item_base_unit_id: baseUnit.id,
    ...plain,
    item_default_barcode: mainBarcode ?? (eanCodes[0]?.ean_code as string | undefined) ?? null,
    unit_conversions: unitConversions,
    prices,
    ean_codes: eanCodes,
    reorders,
  };
  return outcome(dto);
}

/** The DTO safety net: each refusal of the house pipe is ITEM_IMPORT_VALUE_INVALID on its column. */
export function applyDtoRefusal(
  outcome: ItemRowOutcome,
  details: readonly { field?: string | null }[],
  specs: readonly ImportColumnSpec[],
): void {
  engineApplyDtoRefusal(outcome, details, specs, Code.VALUE_INVALID);
}
