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
import {
  addedOnText,
  applyDtoRefusal as engineApplyDtoRefusal,
  rowStatusOf,
  wordedProblem,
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
  FOOD_TYPE_WORDS,
  ITC_WORDS,
  MAIN_BARCODE_KEY,
  PRICE_KEYS,
  REORDER_KEYS,
  REORDER_TYPE_WORDS,
  STOCK_POLICY_ALL_WORDS,
  STOCK_POLICY_WORDS,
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
import { markupOf, money, pairOf, priceFindings, round2, type BelowCostAction, type PriceTax } from './item-import.prices';
import { isWhole, ratioText, templateWeights, unitChain, unitWeights, type ChainUnit } from './item-import.units';
import type { ItemImportPriceLevel } from './types/item-import-api.types';
import { ItemImportErrorCode as Code } from './types/item-import-error-codes';

/**
 * Item Import plan rev 1 §5.2 / §5.3 — one item row checked, and the composite DTO it saves as.
 * Pure: every master, holder and setting comes in `ItemRowContext`, read once per call. Order:
 * name → duplicate name → lookups → defaults (template, group, category, card) → HSN → units →
 * barcodes → code / SKU → prices → reorder → Yes/No, numbers, lengths. Status = the worst severity.
 */

export interface ItemRowContext {
  companyId: string;
  branchId: string;
  specs: readonly ImportColumnSpec[];
  /** Column key → the file column it is read from (visible columns the file has). */
  cellIndex: ReadonlyMap<string, number>;
  masters: ItemImportMasters;
  defaults: ItemImportDefaults;
  holders: ItemImportHolders;
  /** The switched-on levels, in column order. */
  levels: readonly ItemImportPriceLevel[];
  skipMrp: boolean;
  belowCost: BelowCostAction;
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
  /** The composite save's object (READY / WARNING rows); null otherwise. */
  dto: Record<string, unknown> | null;
  /** The main barcode scans as another item. */
  looksSame: boolean;
  /** The HSN check warned: the save carries item_hsn_confirmed after the user's Yes. */
  hsnWarning: boolean;
}

const MASTER_WORDS = {
  units: 'Units',
  groups: 'Item Groups',
  brands: 'Brands',
  categories: 'Categories',
  sections: 'Sections',
  taxes: 'Tax Rates',
  presets: 'Stock Track Presets',
  suppliers: 'Suppliers',
  godowns: "this branch's godowns",
} as const;

const BARCODE_MAX = 64;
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
    for (const key of [MAIN_BARCODE_KEY, UNIT_KEYS.barcodes(1), UNIT_KEYS.barcodes(2), UNIT_KEYS.barcodes(3)]) {
      out.barcodes.push(...barcodesOf(at(row, key)));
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
  const problems: ImportProblem[] = [];
  let duplicate: ImportProblem | null = null;
  let looksSame = false;
  let hsnWarning = false;

  for (const key of ctx.cellIndex.keys()) {
    const shown = cellShown(raw(key));
    if (shown) values[key] = shown;
  }
  const add = (severity: ImportSeverity, code: string, key: string | null, params: Record<string, string> = {}) => {
    const problem = wordedProblem({ severity, code, field: key, column: key ? columnOf(key) : null, params });
    problems.push(problem);
    if (key && (severity === 'ERROR' || severity === 'WARNING') && marks[key] !== 'ERROR') {
      marks[key] = severity;
    }
    return problem;
  };
  const fill = (key: string, display: string, kind: ImportFilled) => {
    if (visible(key)) {
      values[key] = display;
      filled[key] = kind;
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
      dto: status === 'READY' || status === 'WARNING' ? dto : null,
      looksSame,
      hsnWarning,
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
  const lookup = <T extends MasterEntry>(key: string, entries: readonly T[], master: keyof typeof MASTER_WORDS) => {
    const read = readText(raw(key));
    if (read.kind !== 'OK') return { kind: 'BLANK' as const };
    const match = matchMaster(read.value, entries);
    if (match.kind === 'OK') return { kind: 'OK' as const, entry: match.entry };
    if (match.kind === 'MANY') {
      add('ERROR', Code.NAME_AMBIGUOUS, key, { value: read.value, matches: match.names.slice(0, MAX_MATCHES_SHOWN).join(', ') });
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
  ): T | null => {
    const typed = lookup(key, entries, master);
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

  const group = resolve<GroupEntry>('item_group_id', ctx.masters.groups, 'groups', true);
  const brand = resolve('item_brand_id', ctx.masters.brands, 'brands', true);
  const category = resolve<CategoryEntry>('item_category_id', ctx.masters.categories, 'categories', false);
  const section = resolve('item_section_id', ctx.masters.sections, 'sections', false);
  const supplier = resolve('item_supplier_id', ctx.masters.suppliers, 'suppliers', false);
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

  // ── 5. units ─────────────────────────────────────────────────────────────────────────────
  const unitRead = (n: 1 | 2 | 3) => lookup<UnitEntry>(UNIT_KEYS.unit(n), ctx.masters.units, 'units');
  const base0 = unitRead(1);
  const u2 = unitRead(2);
  const u3 = unitRead(3);
  const numberCell = (key: string, places: number): Prisma.Decimal | null => {
    const read = readNumber(raw(key), places);
    if (read.kind === 'INVALID') {
      add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
      return null;
    }
    return read.kind === 'OK' ? read.value : null;
  };
  const filledCell = (key: string) => readText(raw(key)).kind !== 'BLANK';
  /** Unit n's own columns (holds, weight, barcodes, prices) typed with no unit = UNIT_BLANK. */
  const unitColumnsOf = (n: 2 | 3): string[] => [
    UNIT_KEYS.holds(n),
    UNIT_KEYS.weight(n),
    UNIT_KEYS.barcodes(n),
    PRICE_KEYS.cost(n),
    PRICE_KEYS.costWot(n),
    ...ctx.levels.flatMap((level) => [PRICE_KEYS.price(n, level.slot), PRICE_KEYS.priceWot(n, level.slot)]),
    PRICE_KEYS.mrp(n),
    PRICE_KEYS.min(n),
  ];
  for (const n of [2, 3] as const) {
    const read = n === 2 ? u2 : u3;
    if (read.kind === 'BLANK') {
      for (const key of unitColumnsOf(n)) {
        if (filledCell(key)) add('ERROR', Code.UNIT_BLANK, key, { unitColumn: columnOf(UNIT_KEYS.unit(n)) });
      }
    }
  }
  if (u3.kind !== 'BLANK' && u2.kind === 'BLANK') {
    add('ERROR', Code.UNIT_BLANK, UNIT_KEYS.unit(3), { unitColumn: columnOf(UNIT_KEYS.unit(2)) });
  }

  let base: UnitEntry | null = null;
  let templateRows: TemplateUnitRow[] | null = null;
  const typedExtra = u2.kind !== 'BLANK' || u3.kind !== 'BLANK';
  if (base0.kind === 'OK') {
    base = base0.entry;
  } else if (base0.kind === 'BLANK') {
    const rows = ctx.defaults.units;
    const liveUnit = (id: string | null | undefined) => (id ? (ctx.masters.units.find((u) => u.id === id) ?? null) : null);
    if (rows && rows.length > 0) {
      const baseRow = rows.find((r) => r.isBase) ?? rows[rows.length - 1];
      base = liveUnit(baseRow.unitId);
      if (typedExtra || rows.length === 1) {
        fill(UNIT_KEYS.unit(1), baseRow.name, 'DEFAULT');
      } else {
        templateRows = rows;
        fill(UNIT_KEYS.unit(1), String(ctx.defaults.byKey.get(UNIT_KEYS.unit(1))?.display ?? baseRow.name), 'DEFAULT');
      }
    } else if (liveUnit(group?.unitId)) {
      base = liveUnit(group?.unitId);
      fill(UNIT_KEYS.unit(1), base!.name, 'GROUP');
    } else if (liveUnit(category?.unitId)) {
      base = liveUnit(category?.unitId);
      fill(UNIT_KEYS.unit(1), base!.name, 'CATEGORY');
    } else if (!groupBad) {
      missing(UNIT_KEYS.unit(1));
    }
  }

  const holds2 = u2.kind === 'OK' ? numberCell(UNIT_KEYS.holds(2), 6) : null;
  const holds3 = u3.kind === 'OK' ? numberCell(UNIT_KEYS.holds(3), 6) : null;
  const weights = ([1, 2, 3] as const).map((n) => numberCell(UNIT_KEYS.weight(n), 6));
  const chain: ChainUnit[] = [];
  let unitsOk = base !== null;
  if (base) {
    chain.push({ unitId: base.id, name: base.name, holds: new Prisma.Decimal(1), weight: weights[0] });
  }
  for (const n of [2, 3] as const) {
    const read = n === 2 ? u2 : u3;
    if (read.kind !== 'OK') {
      if (read.kind === 'BAD') unitsOk = false;
      continue;
    }
    const holdsKey = UNIT_KEYS.holds(n);
    const holds = n === 2 ? holds2 : holds3;
    if (chain.some((unit) => unit.unitId === read.entry.id)) {
      add('ERROR', Code.UNIT_TWICE, UNIT_KEYS.unit(n), { unit: read.entry.name });
      unitsOk = false;
      continue;
    }
    if (holds === null) {
      if (!filledCell(holdsKey)) {
        add('ERROR', Code.HOLDS_MISSING, holdsKey, {
          unitColumn: columnOf(UNIT_KEYS.unit(n)),
          unit: read.entry.name,
          base: base?.name ?? columnOf(UNIT_KEYS.unit(1)),
        });
      }
      unitsOk = false;
      continue;
    }
    if (!holds.greaterThan(1)) {
      add('ERROR', Code.HOLDS_TOO_SMALL, holdsKey);
      unitsOk = false;
      continue;
    }
    chain.push({ unitId: read.entry.id, name: read.entry.name, holds, weight: weights[n - 1] });
  }
  const c2 = chain.find((unit) => u2.kind === 'OK' && unit.unitId === u2.entry.id) ?? null;
  const c3 = chain.find((unit) => u3.kind === 'OK' && unit.unitId === u3.entry.id) ?? null;
  if (c2 && c3 && !c3.holds.greaterThan(c2.holds)) {
    add('ERROR', Code.UNIT3_NOT_BIGGER, UNIT_KEYS.holds(3), { u3: c3.holds.toString(), u2: c2.holds.toString() });
    unitsOk = false;
  } else {
    if (c2 && base && !isWhole(c2.holds)) {
      add('WARNING', Code.UNIT_NOT_WHOLE, UNIT_KEYS.holds(2), { u3name: c2.name, ratio: ratioText(c2.holds), u2name: base.name });
    }
    if (c3) {
      const below = c2 ?? chain[0];
      const ratio = c3.holds.div(below.holds);
      if (!isWhole(ratio)) {
        add('WARNING', Code.UNIT_NOT_WHOLE, UNIT_KEYS.holds(3), { u3name: c3.name, ratio: ratioText(ratio), u2name: below.name });
      }
    }
  }
  if (chain.length > 1) {
    add('NOTE', Code.MORE_UNITS, UNIT_KEYS.unit(1), {
      units: chain
        .slice(1)
        .map((unit) => `${unit.name} (${unit.holds.toString()})`)
        .join(', '),
    });
    const { weights: worked, worked: isWorked } = unitWeights(chain);
    chain.forEach((unit, index) => {
      if (isWorked[index]) {
        const n = index === 0 ? 1 : unit === c2 ? 2 : 3;
        fill(UNIT_KEYS.weight(n as 1 | 2 | 3), worked[index].toString(), 'RULE');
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
  const defaultUnit = pickRowUnit(DEFAULT_UNIT_KEY);
  const bigUnit = pickRowUnit(BIG_UNIT_KEY);
  if (defaultUnit === null && base && !templateRows) fill(DEFAULT_UNIT_KEY, base.name, 'CARD');

  let unitConversions: Record<string, unknown>[] = [];
  if (unitsOk && base && defaultUnit !== 'BAD' && bigUnit !== 'BAD') {
    if (templateRows) {
      // Review fix 3: a typed Base weight goes on the template's base row, and the other rows'
      // weights are worked out from it as for typed units (unitWeights: base kg × holds).
      const reworked = weights[0] === null ? null : templateWeights(templateRows, weights[0]);
      unitConversions = templateRows.map((r, index) => {
        const out: Record<string, unknown> = { ...r.row, iuc_base_unit_id: base!.id };
        if (reworked && reworked[index] !== null) out.iuc_uom_weight = Number(reworked[index]!.toFixed(6));
        if (defaultUnit) out.iuc_is_default_unit = r.unitId === defaultUnit;
        if (bigUnit) out.iuc_is_big_unit = r.unitId === bigUnit;
        return out;
      });
    } else {
      unitConversions = unitChain(chain, { defaultUnitId: defaultUnit, bigUnitId: bigUnit }).map((r) => ({ ...r }));
    }
  }

  // ── 6. barcodes ──────────────────────────────────────────────────────────────────────────
  const barcodeUnit: Record<string, ChainUnit | null> = {
    [MAIN_BARCODE_KEY]: chain[0] ?? null,
    [UNIT_KEYS.barcodes(1)]: chain[0] ?? null,
    [UNIT_KEYS.barcodes(2)]: c2,
    [UNIT_KEYS.barcodes(3)]: c3,
  };
  const eanCodes: Record<string, unknown>[] = [];
  const seenInRow = new Set<string>();
  let mainBarcode: string | null = null;
  for (const key of [MAIN_BARCODE_KEY, UNIT_KEYS.barcodes(1), UNIT_KEYS.barcodes(2), UNIT_KEYS.barcodes(3)]) {
    let codes: string[];
    if (key === MAIN_BARCODE_KEY) {
      const shown = cellShown(raw(key));
      if (/[,;]/.test(shown)) {
        // Review fix 4: the main barcode is one code; a list belongs in More barcodes.
        add('ERROR', Code.BARCODE_ONE_ONLY, key, { value: shown, more: columnOf(UNIT_KEYS.barcodes(1)) });
        continue;
      }
      codes = shown ? [shown] : [];
    } else {
      codes = barcodesOf(raw(key));
    }
    for (const code of codes) {
      const upper = code.toUpperCase();
      if (code.length > BARCODE_MAX) {
        add('ERROR', Code.TOO_LONG, key, { max: String(BARCODE_MAX) });
        continue;
      }
      if (seenInRow.has(upper)) {
        add('ERROR', Code.BARCODE_TWICE, key, { value: code });
        continue;
      }
      seenInRow.add(upper);
      register.barcodes.push(upper);
      const earlier = memory.barcodes.get(upper);
      const holder = ctx.holders.barcodes.get(upper);
      if (holder !== undefined) {
        if (key === MAIN_BARCODE_KEY) {
          looksSame = true;
          duplicate = add('DUPLICATE', Code.LOOKS_SAME_BARCODE, key, { holder });
        } else {
          add('ERROR', Code.BARCODE_TAKEN, key, { value: code, holder });
        }
      } else if (earlier !== undefined) {
        add('ERROR', Code.BARCODE_TWICE_IN_FILE, key, { value: code, row: String(earlier) });
      }
      if (key === MAIN_BARCODE_KEY) mainBarcode = code;
      const unit = barcodeUnit[key];
      if (unit) {
        eanCodes.push({
          ean_unit_id: unit.unitId,
          ean_code: code,
          ean_sl_no: eanCodes.length + 1,
          ean_is_default: eanCodes.length === 0,
          ean_is_active: true,
        });
      }
    }
  }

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

  // ── 8. prices ────────────────────────────────────────────────────────────────────────────
  const priceTax = tax ? priceTaxOf(tax) : null;
  const moneyCell = (key: string): Prisma.Decimal | null => {
    const read = readDecimal(raw(key));
    if (read.kind === 'INVALID') {
      add('ERROR', Code.NUMBER_INVALID, key, { value: read.shown });
      return null;
    }
    return read.kind === 'OK' ? new Prisma.Decimal(read.value) : null;
  };
  /** A price pair: the twin worked out (filled TAX), PRICE_PAIR_DIFFER, or PRICE_BELOW_CESS. */
  const pair = (priceKey: string, wotKey: string) => {
    const result = pairOf(moneyCell(priceKey), moneyCell(wotKey), priceTax);
    if (result.kind === 'BLANK') return null;
    if (result.kind === 'DIFFER') {
      add('ERROR', Code.PRICE_PAIR_DIFFER, priceKey, { twin: columnOf(wotKey), tax: tax?.name ?? '' });
      marks[wotKey] = 'ERROR';
      return null;
    }
    if (result.kind === 'BELOW_CESS') {
      // Review fix 1: w/o tax would be below 0; the price table refuses it (chk_ipm_nonnegative).
      add('ERROR', Code.PRICE_BELOW_CESS, priceKey, { value: money(result.price), cess: money(result.cess) });
      return null;
    }
    if (result.worked === 'WOT') fill(wotKey, money(result.wot), 'TAX');
    if (result.worked === 'PRICE') fill(priceKey, money(result.price), 'TAX');
    return { price: result.price, wot: result.wot };
  };
  const prices: Record<string, unknown>[] = [];
  let baseCost: { price: Prisma.Decimal; wot: Prisma.Decimal } | null = null;
  const pricedUnits = templateRows ? [chain[0]].filter(Boolean) : chain;
  pricedUnits.forEach((unit, index) => {
    const n = index === 0 ? 1 : unit === c2 ? 2 : 3;
    let cost = pair(PRICE_KEYS.cost(n), PRICE_KEYS.costWot(n));
    if (n === 1) {
      baseCost = cost;
    } else if (!cost && baseCost && !filledCell(PRICE_KEYS.cost(n)) && !filledCell(PRICE_KEYS.costWot(n))) {
      // Decision 6: a blank Unit 2 / 3 cost = the base cost × holds.
      const from: { price: Prisma.Decimal; wot: Prisma.Decimal } = baseCost;
      cost = { price: round2(from.price.times(unit.holds)), wot: round2(from.wot.times(unit.holds)) };
      fill(PRICE_KEYS.cost(n), money(cost.price), 'RULE');
      fill(PRICE_KEYS.costWot(n), money(cost.wot), 'RULE');
    }
    const levels = ctx.levels.map((level) => ({
      slot: level.slot,
      key: PRICE_KEYS.price(n, level.slot),
      pair: pair(PRICE_KEYS.price(n, level.slot), PRICE_KEYS.priceWot(n, level.slot)),
    }));
    const mrp = ctx.skipMrp ? null : moneyCell(PRICE_KEYS.mrp(n));
    const min = moneyCell(PRICE_KEYS.min(n));
    if (!cost && levels.every((level) => !level.pair) && !mrp && !min) {
      return;
    }
    const zero = new Prisma.Decimal(0);
    const findings = priceFindings(
      {
        cost: cost?.price ?? zero,
        mrp: mrp ?? zero,
        min: min ?? zero,
        levels: levels.map((level) => ({ slot: level.slot, price: level.pair?.price ?? zero })),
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
      line[`ipm_sales_price_${level.slot}`] = (level.pair?.price ?? zero).toNumber();
      line[`ipm_price_${level.slot}_wot`] = (level.pair?.wot ?? zero).toNumber();
      line[`ipm_price_${level.slot}_markup_perc`] = markupOf(
        level.pair?.price ?? zero,
        level.pair?.wot ?? zero,
        cost?.wot ?? zero,
      ).toNumber();
    }
    prices.push(line);
  });

  // ── 9. reorder ───────────────────────────────────────────────────────────────────────────
  const reorders: Record<string, unknown>[] = [];
  const figure = (key: string) => numberCell(key, 3);
  const roMin = figure(REORDER_KEYS.min);
  const roMax = figure(REORDER_KEYS.max);
  const roLevel = figure(REORDER_KEYS.level);
  const roQty = figure(REORDER_KEYS.qty);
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
    if (max.greaterThan(0) && min.greaterThan(max)) {
      add('ERROR', Code.REORDER_MIN_MAX, REORDER_KEYS.min, { min: min.toString(), max: max.toString() });
    } else if (level.greaterThan(0) && (level.lessThan(min) || (max.greaterThan(0) && level.greaterThan(max)))) {
      add('ERROR', Code.REORDER_LEVEL, REORDER_KEYS.level, { level: level.toString() });
    }
    if (base) {
      reorders.push({
        ir_branch_id: ctx.branchId,
        ir_unit_id: base.id,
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
  else if (packing.kind === 'OK') plain.item_packing_charge = new Prisma.Decimal(packing.value).toNumber();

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
  // Stock policy: only Normal (an imported item has no recipe; coordinator 14-12).
  const policy = word('item_stock_policy', STOCK_POLICY_WORDS, (text) =>
    STOCK_POLICY_WORDS.find((w) => w.value === text.trim().toUpperCase()),
  );
  if (policy === undefined) {
    if (ctx.defaults.policyNotNormal) fill('item_stock_policy', STOCK_POLICY_ALL_WORDS.NORMAL, 'RULE');
    else templateOr('item_stock_policy');
  }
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
  if (!group || !brand || !tax || !hsn || !base) {
    return outcome(null);
  }
  const dto: Record<string, unknown> = {
    item_company_id: ctx.companyId,
    item_branch_id: null,
    item_name_en: name,
    ...(itemCode ? { item_code: itemCode } : {}),
    ...(itemSku ? { item_sku: itemSku } : {}),
    item_group_id: group.id,
    item_brand_id: brand.id,
    item_category_id: category?.id ?? null,
    item_section_id: section?.id ?? null,
    item_supplier_id: supplier?.id ?? null,
    item_default_tax_id: tax.id,
    item_hsn_code: hsn,
    item_track_preset_id: presetId,
    item_base_unit_id: base.id,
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
