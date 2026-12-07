import { Prisma } from '@prisma/client';
import { isEmail } from 'class-validator';
import { wordingFor } from 'src/common/error-wording/error-wording';
import {
  cellShown,
  dmyOf,
  readDate,
  readDecimal,
  readDigits,
  readInt,
  readText,
  readUpper,
  readYesNo,
} from 'src/common/master-import/import-cells';
import type { ImportColumnSpec } from 'src/common/master-import/import-columns';
import type {
  ImportFilled,
  ImportProblem,
  ImportRowStatus,
  ImportSeverity,
  ImportSheetRow,
  RawCell,
} from 'src/common/master-import/import-types';
import { gstAddressGaps, type PartyGstAddressKey } from 'src/common/party/party-gst-address';
import {
  normalizePartyGstType,
  OVERSEAS_STATE_CODE,
  partyGstTypeWord,
  resolvePartyGstType,
  type PartyGstType,
} from 'src/common/party/party-gst-type';
import { gstinCheckCharOk, gstinKindOf, PARTY_GSTIN_PATTERN, PARTY_PAN_PATTERN } from 'src/common/party/party-gstin';
import {
  holderOf,
  lastTenDigits,
  nameExistsParams,
  nameKey,
  nameWithArea,
  nameWithMobile,
  PARTY_NAME_MAX_LENGTH,
  type NameHolder,
} from 'src/common/party/party-name-offer';
import { customerGstRefusal } from '../customer/customer.service';
import { lotExpiry } from '../posting/loyalty-ledger.service';
import type { LoyaltyScheme } from '../posting/types/loyalty.types';
import {
  isLoyaltyKey,
  LOYALTY_CARD_KEY,
  LOYALTY_CARD_MAX,
  LOYALTY_EXPIRY_KEY,
  LOYALTY_POINTS_KEY,
} from './customer-import.columns';
import { stateDisplay, type CustomerImportDefaults, type DefaultValue } from './customer-import.defaults';
import type { CustomerImportHolders, CustomerImportMasters, GstinHolderEntry } from './customer-import.lookups';
import { CustomerImportErrorCode as Code } from './types/customer-import-error-codes';
import type {
  CustomerImportLoyalty,
  CustomerImportRow,
  NameTakenChoice,
} from './types/customer-import-api.types';

/**
 * Customer Import plan rev 3 §5.3 — the row check: one pure function, run by the check AND by
 * every import batch, row by row in file order. It reads the row's cells by kind, matches the
 * lookups, fills the blanks (the default template, the GSTIN, the GST type rule), works out the
 * name under the per-file choice, adds the warnings, and builds the save's object. No DB.
 */

export interface RowCheckContext {
  /** Every column of the master here (visible and hidden). */
  specs: readonly ImportColumnSpec[];
  /** The file's visible columns, by file column index. */
  byIndex: ReadonlyMap<number, ImportColumnSpec>;
  masters: CustomerImportMasters;
  defaults: CustomerImportDefaults;
  holders: CustomerImportHolders;
  nameTaken: NameTakenChoice;
  loyalty: RowLoyaltyContext;
}

/** Addendum L: what the Loyalty step reads, loaded once per request. */
export interface RowLoyaltyContext {
  /** The import's business day, YYYY-MM-DD (the txn date rule's working date). */
  day: string;
  /**
   * The program a NEW customer of each Customer type would earn under (L1: `resolveScheme`, the
   * importing branch, the day, bill type ALL), by type id; '' = no type. Missing = none.
   */
  schemes: ReadonlyMap<string, LoyaltyScheme | null>;
  /** Cards on live wallets of the company, upper case → the customer's name. */
  cardHolders: ReadonlyMap<string, string>;
  /** Every card of the WHOLE file, upper case → its rows (cardRowsOf). */
  cardRows: ReadonlyMap<string, readonly number[]>;
}

/** No program, no card: the context of a file without the Loyalty block. */
export function noLoyalty(day: string): RowLoyaltyContext {
  return { day, schemes: new Map(), cardHolders: new Map(), cardRows: new Map() };
}

interface NameInFile {
  rowNo: number;
  name: string;
  areaId: string | null;
  mobile: string | null;
}

/** What earlier rows of the file left behind; one per run, filled in file order. */
export interface RowCheckMemory {
  names: Map<string, NameInFile>;
  gstins: Map<string, number>;
  mobiles: Map<string, number>;
}

export function newRowMemory(): RowCheckMemory {
  return { names: new Map(), gstins: new Map(), mobiles: new Map() };
}

export interface RowCheckOutcome extends CustomerImportRow {
  /** The save's object for a READY / WARNING row; null otherwise. */
  dto: Record<string, unknown> | null;
  /** Addendum L: the expiry date as typed (YYYY-MM-DD); null = the program's rule (opening()). */
  loyaltyExpiryTyped: string | null;
  /** A "looks like the same customer" warning (starts unticked, counted). */
  looksSame: boolean;
}

const PHONE_KEYS = new Set(['cusTel', 'cusPhone1', 'cusPhone2', 'cusWhatsappNo']);
const ADDRESS_KEY_OF: Record<PartyGstAddressKey, string> = {
  addr1: 'cusAddr1',
  city: 'cusCity',
  district: 'cusDistrict',
  pin: 'cusPin',
};
const STATUS_RANK: Record<ImportRowStatus, number> = { READY: 0, WARNING: 1, ERROR: 2, DUPLICATE: 3 };
const SEVERITY_STATUS: Partial<Record<ImportSeverity, ImportRowStatus>> = {
  ERROR: 'ERROR',
  WARNING: 'WARNING',
  DUPLICATE: 'DUPLICATE',
};
const GSTIN_HOLDER_WORD: Record<GstinHolderEntry['kind'], string> = {
  SUPPLIER: 'supplier',
  CUSTOMER: 'customer',
  LEDGER: 'ledger',
};
const MAX_SHOWN = 3;

/** A problem with its catalogue wording ({placeholders} filled); bare when there is no row. */
export function wordedProblem(input: {
  severity: ImportSeverity;
  code: string;
  field?: string | null;
  column?: string | null;
  params?: Record<string, string>;
  message?: string;
}): ImportProblem {
  const params = { ...(input.column ? { column: input.column } : {}), ...(input.params ?? {}) };
  const problem: ImportProblem = {
    severity: input.severity,
    code: input.code,
    field: input.field ?? null,
    column: input.column ?? null,
    ...(Object.keys(params).length > 0 ? { params } : {}),
  };
  const words = wordingFor({ code: input.code, field: input.field ?? undefined, params });
  if (words) {
    problem.title = words.title;
    problem.line = words.line;
    problem.todo = words.todo;
  }
  if (input.message) {
    problem.message = input.message;
  }
  return problem;
}

/** dd/MM/yyyy in India time (a customer's created-on). */
export function addedOnText(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) {
    return '';
  }
  // Review S1: by parts, not toLocaleDateString — the Windows exe's small-ICU Node prints a
  // locale string in US order. The parts are the same whatever the order of the locale.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')}`;
}

/** `supplier "X", customer "Y"` (at most 3, then "and N more"), as gstinInUseRefusal says it. */
export function gstinHoldersText(holders: readonly GstinHolderEntry[]): string {
  const named = holders
    .slice(0, MAX_SHOWN)
    .map((h) => `${GSTIN_HOLDER_WORD[h.kind]} "${h.name}"`)
    .join(', ');
  return holders.length > MAX_SHOWN ? `${named} and ${holders.length - MAX_SHOWN} more` : named;
}

type Match<T> = { kind: 'OK'; entry: T } | { kind: 'NONE' } | { kind: 'MANY' };

function matchOne<T>(value: string, entries: readonly T[], keysOf: (entry: T) => (string | null)[], idOf: (entry: T) => string): Match<T> {
  const key = nameKey(value);
  const hits = new Map<string, T>();
  for (const entry of entries) {
    if (keysOf(entry).some((k) => k !== null && nameKey(k) === key)) {
      hits.set(idOf(entry), entry);
    }
  }
  if (hits.size === 0) {
    return { kind: 'NONE' };
  }
  if (hits.size > 1) {
    return { kind: 'MANY' };
  }
  return { kind: 'OK', entry: [...hits.values()][0] };
}

/** A State cell: its 2-digit code ("33", 33, "9" → "09", "33 · Tamil Nadu") or its name. */
function matchState(value: string, masters: CustomerImportMasters): Match<CustomerImportMasters['states'][number]> {
  const coded = /^(\d{1,2})(?:\s*[·.\-–]\s*.*)?$/.exec(value.trim());
  if (coded) {
    const code = coded[1].padStart(2, '0');
    const state = masters.states.find((entry) => entry.code === code);
    return state ? { kind: 'OK', entry: state } : { kind: 'NONE' };
  }
  return matchOne(value, masters.states, (state) => [state.name], (state) => state.code);
}

/** Opening points: a number of 0 or more with at most 2 decimals (below numeric(18,4)'s cap). */
function readPoints(raw: RawCell): Prisma.Decimal | null {
  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return null;
    }
    text = String(raw);
  } else {
    text = cellShown(raw).replace(/,/g, '').trim();
  }
  if (!/^\d+(\.\d+)?$/.test(text)) {
    return null;
  }
  const value = new Prisma.Decimal(text);
  return value.decimalPlaces() > 2 || value.gte('1e14') ? null : value;
}

/** A card no as the row check reads it: spaces collapsed, trimmed; null when blank. */
function cardOf(raw: RawCell | undefined): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  const read = readText(raw, { collapse: true });
  return read.kind === 'OK' ? read.value : null;
}

/**
 * Addendum L, read once over the WHOLE file (so a batch agrees with the check): every card no
 * → its rows (upper case), and whether any row has opening points or a card at all.
 */
export function loyaltyInFile(
  rows: readonly ImportSheetRow[],
  byIndex: ReadonlyMap<number, ImportColumnSpec>,
): { cardRows: Map<string, number[]>; wanted: boolean } {
  const indexOf = (key: string) => [...byIndex].find(([, spec]) => spec.key === key)?.[0];
  const cardIndex = indexOf(LOYALTY_CARD_KEY);
  const pointsIndex = indexOf(LOYALTY_POINTS_KEY);
  const cardRows = new Map<string, number[]>();
  let wanted = false;
  for (const row of rows) {
    const card = cardIndex === undefined ? null : cardOf(row.cells.get(cardIndex));
    if (card !== null) {
      wanted = true;
      const key = card.toUpperCase();
      cardRows.set(key, [...(cardRows.get(key) ?? []), row.rowNo]);
    }
    const points = pointsIndex === undefined ? undefined : row.cells.get(pointsIndex);
    if (points !== undefined && points !== null && cellShown(points) !== '') {
      wanted = true;
    }
  }
  return { cardRows, wanted };
}

/**
 * One row. `memory` carries the earlier rows' names, GSTINs and mobiles; this row's are added
 * to it before it returns.
 */
export function checkCustomerRow(row: ImportSheetRow, ctx: RowCheckContext, memory: RowCheckMemory): RowCheckOutcome {
  const values: Record<string, string> = {};
  const filled: Record<string, ImportFilled> = {};
  const marks: Record<string, 'ERROR' | 'WARNING'> = {};
  const problems: ImportProblem[] = [];
  let duplicate: ImportProblem | null = null;
  let looksSame = false;
  /** The save's values, by DTO key. */
  const data: Record<string, unknown> = {};

  const headerOf = (key: string): string => ctx.specs.find((spec) => spec.key === key)?.header ?? key;
  const visible = (key: string): boolean => ctx.specs.some((spec) => spec.key === key && !spec.hidden);
  const mark = (key: string, level: 'ERROR' | 'WARNING') => {
    if (marks[key] !== 'ERROR') {
      marks[key] = level;
    }
  };
  const add = (
    severity: ImportSeverity,
    code: string,
    key: string | null,
    params?: Record<string, string>,
  ): ImportProblem => {
    const problem = wordedProblem({ severity, code, field: key, column: key ? headerOf(key) : null, params });
    problems.push(problem);
    if (key && (severity === 'ERROR' || severity === 'WARNING')) {
      mark(key, severity);
    }
    return problem;
  };
  const dup = (code: string, params?: Record<string, string>) => {
    duplicate ??= wordedProblem({ severity: 'DUPLICATE', code, field: 'cusName', column: headerOf('cusName'), params });
  };

  // 1 · the cells, by kind. A cell of a hidden column is never read.
  const cells = new Map<string, RawCell>();
  for (const [index, spec] of ctx.byIndex) {
    const raw = row.cells.get(index);
    if (raw !== undefined && raw !== null && cellShown(raw) !== '') {
      cells.set(spec.key, raw);
    }
  }
  const lookupCells = new Map<string, string>();
  for (const spec of ctx.specs) {
    const raw = cells.get(spec.key);
    if (raw === undefined) {
      continue;
    }
    const shown = cellShown(raw);
    values[spec.key] = shown;
    if (isLoyaltyKey(spec.key)) {
      continue; // step 8
    }
    const tooLong = (text: string) => spec.maxLength !== undefined && [...text].length > spec.maxLength;
    switch (spec.kind) {
      case 'TEXT': {
        const read = readText(raw, { collapse: spec.key === 'cusName' });
        if (read.kind !== 'OK') {
          break;
        }
        values[spec.key] = read.value;
        if (tooLong(read.value)) {
          add('ERROR', Code.TOO_LONG, spec.key, { max: String(spec.maxLength) });
        } else if (spec.key === 'cusEmail' && !isEmail(read.value)) {
          add('ERROR', Code.EMAIL_INVALID, spec.key, { value: shown });
        } else {
          data[spec.key] = read.value;
        }
        break;
      }
      case 'DIGITS': {
        const read = readDigits(raw);
        const code =
          spec.key === 'cusPin' ? Code.PIN_INVALID : spec.key === 'cusAadharNo' ? Code.AADHAAR_INVALID : Code.PHONE_INVALID;
        if (read.kind !== 'OK') {
          add('ERROR', code, spec.key, { value: shown });
          break;
        }
        values[spec.key] = read.value;
        if (
          (spec.exactLength !== undefined && read.value.length !== spec.exactLength) ||
          (spec.maxLength !== undefined && read.value.length > spec.maxLength)
        ) {
          add('ERROR', code, spec.key, { value: shown });
        } else {
          data[spec.key] = read.value;
        }
        break;
      }
      case 'UPPER': {
        const read = readUpper(raw);
        if (read.kind !== 'OK') {
          break;
        }
        values[spec.key] = read.value;
        const isGstin = spec.key === 'cusGstNo';
        // A GSTIN also needs its check character right: the customer card refuses a
        // mismatch on every save, so an import must not create one (2026-12-07).
        const ok = isGstin
          ? PARTY_GSTIN_PATTERN.test(read.value) && gstinCheckCharOk(read.value)
          : PARTY_PAN_PATTERN.test(read.value);
        if (!ok) {
          add('ERROR', isGstin ? Code.GSTIN_INVALID : Code.PAN_INVALID, spec.key, { value: shown });
        } else {
          data[spec.key] = read.value;
        }
        break;
      }
      case 'YESNO': {
        const read = readYesNo(raw);
        if (read.kind === 'OK') {
          values[spec.key] = read.value ? 'Yes' : 'No';
          data[spec.key] = read.value;
        } else {
          add('ERROR', Code.YES_NO, spec.key, { value: shown });
        }
        break;
      }
      case 'INT': {
        const read = readInt(raw);
        if (read.kind === 'OK') {
          values[spec.key] = String(read.value);
          data[spec.key] = read.value;
        } else {
          add('ERROR', Code.NUMBER_INVALID, spec.key, { value: shown });
        }
        break;
      }
      case 'DECIMAL': {
        const read = readDecimal(raw);
        if (read.kind === 'OK') {
          values[spec.key] = read.value;
          data[spec.key] = read.value;
        } else {
          add('ERROR', Code.NUMBER_INVALID, spec.key, { value: shown });
        }
        break;
      }
      case 'DATE': {
        const read = readDate(raw);
        if (read.kind === 'OK') {
          values[spec.key] = dmyOf(read.value);
          data[spec.key] = read.value;
        } else {
          add('ERROR', Code.DATE_INVALID, spec.key, { value: shown });
        }
        break;
      }
      case 'LOOKUP':
        lookupCells.set(spec.key, shown);
        break;
    }
  }

  // 4 · the lookups (Area, Customer type, Price level, State, GST type).
  const lookupError = (key: string, notFound: string, result: Match<unknown>, shown: string) => {
    add('ERROR', result.kind === 'MANY' ? Code.NAME_AMBIGUOUS : notFound, key, { value: shown });
  };
  let areaName: string | null = null;
  const areaCell = lookupCells.get('cusAreaId');
  if (areaCell !== undefined) {
    const hit = matchOne(areaCell, ctx.masters.areas, (a) => [a.name], (a) => a.id);
    if (hit.kind === 'OK') {
      data.cusAreaId = hit.entry.id;
      values.cusAreaId = hit.entry.name;
      areaName = hit.entry.name;
    } else {
      lookupError('cusAreaId', Code.AREA_NOT_FOUND, hit, areaCell);
    }
  }
  const groupCell = lookupCells.get('cusGroupId');
  if (groupCell !== undefined) {
    const hit = matchOne(groupCell, ctx.masters.groups, (g) => [g.name], (g) => g.id);
    if (hit.kind === 'OK') {
      data.cusGroupId = hit.entry.id;
      values.cusGroupId = hit.entry.name;
    } else {
      lookupError('cusGroupId', Code.TYPE_NOT_FOUND, hit, groupCell);
    }
  }
  const levelCell = lookupCells.get('cusPriceLevelId');
  if (levelCell !== undefined) {
    const hit = matchOne(levelCell, ctx.masters.priceLevels, (p) => [p.name, p.short], (p) => String(p.id));
    if (hit.kind === 'OK') {
      data.cusPriceLevelId = hit.entry.id;
      values.cusPriceLevelId = hit.entry.name;
    } else {
      lookupError('cusPriceLevelId', Code.PRICE_LEVEL_NOT_FOUND, hit, levelCell);
    }
  }
  let typedState: { code: string; name: string } | null = null;
  const stateCell = lookupCells.get('cusStateCode');
  if (stateCell !== undefined) {
    const hit = matchState(stateCell, ctx.masters);
    if (hit.kind === 'OK') {
      typedState = hit.entry;
      values.cusStateCode = stateDisplay(hit.entry.code, hit.entry.name);
    } else {
      lookupError('cusStateCode', Code.STATE_NOT_FOUND, hit, stateCell);
    }
  }
  let typedGstType: PartyGstType | null = null;
  let gstTypeBad = false;
  const gstTypeCell = lookupCells.get('cusGstType');
  if (gstTypeCell !== undefined) {
    const normalized = normalizePartyGstType(gstTypeCell);
    if (normalized === 'INVALID' || normalized === null) {
      gstTypeBad = true;
      add('ERROR', Code.GST_TYPE_INVALID, 'cusGstType', { value: gstTypeCell });
    } else {
      typedGstType = normalized;
      values.cusGstType = partyGstTypeWord(normalized);
    }
  }

  // 5 · the defaults for what is still blank (State waits for the GSTIN, step 6).
  const fill = (key: string, value: DefaultValue, display: string, how: ImportFilled) => {
    data[key] = value;
    if (visible(key)) {
      values[key] = display;
      filled[key] = how;
    }
  };
  for (const [key, entry] of ctx.defaults.byKey) {
    if (key === 'cusStateCode' || cells.has(key) || data[key] !== undefined) {
      continue;
    }
    fill(key, entry.value, entry.display, entry.source === 'CARD' ? 'CARD' : 'DEFAULT');
    if (key === 'cusAreaId') {
      areaName = entry.display;
    }
  }
  for (const key of ['cusGroupId', 'cusAreaId', 'cusPriceLevelId']) {
    if (data[key] === undefined && !lookupCells.has(key)) {
      add('ERROR', Code.NO_DEFAULT, key);
    }
  }

  // 6 · GST: the State (GSTIN, Overseas = 96, the template), the type rule, the address.
  const gstin = typeof data.cusGstNo === 'string' ? data.cusGstNo : null;
  const gstinBad = cells.has('cusGstNo') && gstin === null;
  const gstinState =
    gstin && gstinKindOf(gstin) === 'NORMAL'
      ? (ctx.masters.states.find((s) => s.code === gstin.slice(0, 2)) ?? null)
      : null;
  let stateCode: string | null = null;
  let stateName: string | null = null;
  if (typedState) {
    stateCode = typedState.code;
    stateName = typedState.name;
    if (gstinState && gstinState.code !== typedState.code) {
      add('ERROR', Code.STATE_GSTIN_DIFFER, 'cusStateCode', {
        gstinState: gstinState.code,
        gstinStateName: gstinState.name,
        state: typedState.name,
      });
      mark('cusGstNo', 'ERROR');
    }
  } else if (stateCell === undefined) {
    const overseasState = ctx.masters.states.find((s) => s.code === OVERSEAS_STATE_CODE) ?? null;
    const templateState = ctx.defaults.byKey.get('cusStateCode');
    if (gstinState) {
      stateCode = gstinState.code;
      stateName = gstinState.name;
      if (visible('cusStateCode')) {
        values.cusStateCode = stateDisplay(stateCode, stateName);
        filled.cusStateCode = 'GSTIN';
      }
    } else if (typedGstType === 'OVERSEAS' && overseasState) {
      stateCode = overseasState.code;
      stateName = overseasState.name;
      if (visible('cusStateCode')) {
        values.cusStateCode = stateDisplay(stateCode, stateName);
        filled.cusStateCode = 'RULE';
      }
    } else if (templateState) {
      stateCode = String(templateState.value);
      stateName = templateState.stateName ?? null;
      if (visible('cusStateCode')) {
        values.cusStateCode = templateState.display;
        filled.cusStateCode = templateState.source === 'CARD' ? 'CARD' : 'DEFAULT';
      }
    } else {
      add('ERROR', Code.NO_DEFAULT, 'cusStateCode');
    }
  }
  if (stateCode) {
    data.cusStateCode = stateCode;
    data.cusStateName = stateName;
  }

  // Q7: a blank GST type is Regular with a GSTIN, Unregistered without; never the template.
  let gstType: PartyGstType | null = typedGstType;
  if (!gstTypeBad && typedGstType === null && !gstinBad) {
    gstType = gstin ? 'REGULAR' : 'UNREGISTERED';
    if (visible('cusGstType')) {
      values.cusGstType = partyGstTypeWord(gstType);
      filled.cusGstType = 'RULE';
    }
  }
  if (gstType && !gstinBad && stateCode && !marks.cusStateCode) {
    const result = resolvePartyGstType({ rawType: gstType, gstin, stateCode });
    if ('type' in result) {
      data.cusGstType = result.type;
    } else {
      const detail = customerGstRefusal(result.refusal);
      const key = detail.field ?? 'cusGstType';
      problems.push(
        wordedProblem({ severity: 'ERROR', code: detail.code, field: key, column: headerOf(key) }),
      );
      mark(key, 'ERROR');
    }
  }
  // Review N8: the address a GST type needs does not depend on the State, so it is reported
  // alongside a State / GSTIN error (one round of fixing, not two).
  if (gstType) {
    for (const gap of gstAddressGaps(gstType, {
      addr1: data.cusAddr1 as string | undefined,
      city: data.cusCity as string | undefined,
      district: data.cusDistrict as string | undefined,
      pin: data.cusPin as string | undefined,
    })) {
      const key = ADDRESS_KEY_OF[gap];
      if (!marks[key]) {
        add('ERROR', Code.GST_ADDRESS, key);
      }
    }
  }

  // 2 · the name, under the per-file choice (decision 48: never a join).
  const typedName = typeof data.cusName === 'string' ? data.cusName : null;
  const mobile = typeof data.cusPhone1 === 'string' ? lastTenDigits(data.cusPhone1) : null;
  const areaId = typeof data.cusAreaId === 'string' ? data.cusAreaId : null;
  let finalName: string | null = null;
  let nameInFile: string | undefined;
  let sameAs: { name: string; areaId: string | null; mobile: string | null; customerId: string | null } | null = null;
  if (!cells.has('cusName')) {
    add('ERROR', Code.NAME_BLANK, 'cusName');
  } else if (typedName !== null) {
    const holder = holderOf(typedName, ctx.holders.names);
    const earlier = memory.names.get(nameKey(typedName)) ?? null;
    if (!holder && !earlier) {
      finalName = typedName;
    } else if (ctx.nameTaken === 'SKIP') {
      if (holder?.kind === 'CUSTOMER') {
        dup(Code.ALREADY_CUSTOMER, { addedOn: addedOnText(holder.createdOn) });
      } else if (earlier) {
        dup(Code.SAME_NAME_IN_FILE, { row: String(earlier.rowNo) });
      } else if (holder) {
        dup(Code.NAME_TAKEN, { ...nameExistsParams(holder, typedName) });
      }
    } else {
      const renamed = renameRow({
        typedName,
        choice: ctx.nameTaken,
        areaName: areaId ? areaName : null,
        mobile,
        holders: ctx.holders.names,
        memory,
      });
      if (renamed.kind === 'DUPLICATE') {
        dup(renamed.code, renamed.params);
      } else if (renamed.kind === 'ERROR') {
        add('ERROR', renamed.code, 'cusName', renamed.params);
      } else if (renamed.kind === 'RENAMED') {
        finalName = renamed.name;
        nameInFile = typedName;
        values.cusName = renamed.name;
        filled.cusName = 'RENAMED';
        add('NOTE', Code.RENAMED, 'cusName', { nameInFile: typedName, newName: renamed.name });
        if (holder?.kind === 'CUSTOMER') {
          sameAs = { name: holder.name, areaId: holder.areaId, mobile: lastTenDigits(holder.phone), customerId: holder.id };
        } else if (!holder && earlier) {
          sameAs = { name: earlier.name, areaId: earlier.areaId, mobile: earlier.mobile, customerId: null };
        }
      }
      // 'NO_AREA': the area itself is in error; the row is already an Error.
    }
  }
  if (finalName !== null) {
    data.cusName = finalName;
  }

  // 2.5 · "looks like the same customer" (decisions 50–52; only a customer or an earlier row).
  // One warning per fact: a LOOKS_SAME_MOBILE row gets no MOBILE_IN_USE for that customer, and
  // no MOBILE_TWICE_IN_FILE when it was an earlier row it looks like.
  let sameMobileCustomerId: string | null = null;
  let sameMobileEarlierRow = false;
  if (sameAs && finalName) {
    if (mobile && sameAs.mobile === mobile) {
      add('WARNING', Code.LOOKS_SAME_MOBILE, 'cusPhone1', { holder: sameAs.name, mobile, newName: finalName });
      mark('cusName', 'WARNING');
      looksSame = true;
      if (sameAs.customerId) {
        sameMobileCustomerId = sameAs.customerId;
      } else {
        sameMobileEarlierRow = true;
      }
    }
    if (ctx.nameTaken === 'AREA' && areaId && sameAs.areaId === areaId) {
      add('WARNING', Code.LOOKS_SAME_AREA, 'cusAreaId', { holder: sameAs.name, area: areaName ?? '', newName: finalName });
      mark('cusName', 'WARNING');
      looksSame = true;
    }
  }

  // 7 · the warnings: GSTIN on another party or earlier in the file; mobile likewise.
  let gstinWarned = false;
  if (gstin) {
    const others = ctx.holders.gstins.get(gstin) ?? [];
    if (others.length > 0) {
      add('WARNING', Code.GSTIN_IN_USE, 'cusGstNo', { holders: gstinHoldersText(others) });
      gstinWarned = true;
    }
    const earlierRow = memory.gstins.get(gstin);
    if (earlierRow !== undefined) {
      add('WARNING', Code.GSTIN_TWICE_IN_FILE, 'cusGstNo', { row: String(earlierRow) });
      gstinWarned = true;
    }
  }
  if (mobile && visible('cusPhone1')) {
    const others = (ctx.holders.mobiles.get(mobile) ?? []).filter((h) => h.id !== sameMobileCustomerId);
    if (others.length > 0) {
      add('WARNING', Code.MOBILE_IN_USE, 'cusPhone1', { value: mobile, customer: others[0].name });
    }
    const earlierRow = memory.mobiles.get(mobile);
    if (earlierRow !== undefined && !sameMobileEarlierRow) {
      add('WARNING', Code.MOBILE_TWICE_IN_FILE, 'cusPhone1', { row: String(earlierRow) });
    }
  }

  // 8 · Addendum L: opening loyalty points, their expiry, the card, the program (L1–L3).
  let loyalty: CustomerImportLoyalty | null = null;
  let loyaltyExpiryTyped: string | null = null;
  {
    const dayText = dmyOf(ctx.loyalty.day);
    let points: string | null = null;
    const pointsRaw = cells.get(LOYALTY_POINTS_KEY);
    if (pointsRaw !== undefined) {
      const read = readPoints(pointsRaw);
      if (read === null) {
        add('ERROR', Code.POINTS_INVALID, LOYALTY_POINTS_KEY, { value: values[LOYALTY_POINTS_KEY] ?? '' });
      } else {
        values[LOYALTY_POINTS_KEY] = read.toFixed(2);
        if (read.gt(0)) {
          points = read.toFixed(2); // 0 = no opening points
        }
      }
    }
    let cardNo: string | null = null;
    const card = cardOf(cells.get(LOYALTY_CARD_KEY));
    if (card !== null) {
      values[LOYALTY_CARD_KEY] = card;
      const key = card.toUpperCase();
      if ([...card].length > LOYALTY_CARD_MAX) {
        add('ERROR', Code.CARD_TOO_LONG, LOYALTY_CARD_KEY, { max: String(LOYALTY_CARD_MAX) });
      } else if (!/^[A-Za-z0-9-]+$/.test(card)) {
        add('ERROR', Code.VALUE_INVALID, LOYALTY_CARD_KEY, { value: card });
      } else {
        cardNo = card;
      }
      const otherRows = (ctx.loyalty.cardRows.get(key) ?? []).filter((rowNo) => rowNo !== row.rowNo);
      if (otherRows.length > 0) {
        add('ERROR', Code.CARD_TWICE_IN_FILE, LOYALTY_CARD_KEY, { row: String(otherRows[0]) });
      }
      const holder = ctx.loyalty.cardHolders.get(key);
      if (holder !== undefined) {
        add('ERROR', Code.CARD_IN_USE, LOYALTY_CARD_KEY, { card, holder });
      }
    }
    // The expiry is read only with points (L2); before the business day is an error.
    const expiryRaw = cells.get(LOYALTY_EXPIRY_KEY);
    if (points !== null && expiryRaw !== undefined) {
      const read = readDate(expiryRaw);
      if (read.kind === 'OK' && read.value >= ctx.loyalty.day) {
        loyaltyExpiryTyped = read.value;
        values[LOYALTY_EXPIRY_KEY] = dmyOf(read.value);
      } else {
        add('ERROR', Code.EXPIRY_INVALID, LOYALTY_EXPIRY_KEY, {
          value: values[LOYALTY_EXPIRY_KEY] ?? '',
          date: dayText,
        });
      }
    }
    if (points !== null || card !== null) {
      // User 05-12: points or a card need Allow loyalty = Yes. A blank cell is set Yes for this
      // row (over the template / card default); a cell that says No makes the row an Error.
      const allowRaw = cells.get('cusAllowLoyalty');
      if (allowRaw === undefined) {
        data.cusAllowLoyalty = true;
        if (visible('cusAllowLoyalty')) {
          values.cusAllowLoyalty = 'Yes';
          filled.cusAllowLoyalty = 'LOYALTY';
        }
      } else if (data.cusAllowLoyalty === false) {
        add('ERROR', Code.LOYALTY_OFF, 'cusAllowLoyalty', { value: cellShown(allowRaw) });
      }
      // L1: the program of a new customer of this Customer type; a type in error is already one.
      const groupId = typeof data.cusGroupId === 'string' ? data.cusGroupId : null;
      const scheme = marks.cusGroupId === 'ERROR' ? null : (ctx.loyalty.schemes.get(groupId ?? '') ?? null);
      if (!scheme && marks.cusGroupId !== 'ERROR') {
        add('ERROR', Code.NO_LOYALTY_SCHEME, points !== null ? LOYALTY_POINTS_KEY : LOYALTY_CARD_KEY);
      }
      let expiresOn: string | null = loyaltyExpiryTyped;
      if (points !== null && expiresOn === null && scheme && !marks[LOYALTY_EXPIRY_KEY]) {
        // L2: the program's own rule from the business day — EARN's lotExpiry, one function.
        expiresOn = lotExpiry(scheme, ctx.loyalty.day);
        if (expiresOn) {
          values[LOYALTY_EXPIRY_KEY] = dmyOf(expiresOn);
          filled[LOYALTY_EXPIRY_KEY] = 'RULE';
        }
      }
      loyalty = {
        points,
        expiresOn: points !== null ? expiresOn : null,
        cardNo,
        schemeId: scheme?.lscId ?? null,
        schemeName: scheme?.name ?? null,
      };
    }
  }

  // The memory for later rows.
  if (finalName) {
    memory.names.set(nameKey(finalName), { rowNo: row.rowNo, name: finalName, areaId, mobile });
  }
  if (gstin && !memory.gstins.has(gstin)) {
    memory.gstins.set(gstin, row.rowNo);
  }
  if (mobile && !memory.mobiles.has(mobile)) {
    memory.mobiles.set(mobile, row.rowNo);
  }

  // Status: DUPLICATE, ERROR, WARNING, READY. A Duplicate row lists only its duplicate problem.
  let status: ImportRowStatus = 'READY';
  if (duplicate) {
    status = 'DUPLICATE';
  } else {
    for (const problem of problems) {
      const next = SEVERITY_STATUS[problem.severity];
      if (next && STATUS_RANK[next] > STATUS_RANK[status]) {
        status = next;
      }
    }
  }
  // Review (a): a Duplicate row has no red / amber cells — the screen greys the whole row — and,
  // as it lists only its duplicate problem, no marks of the problems it does not list either.
  const finalProblems = duplicate ? [duplicate] : problems;
  const finalMarks = duplicate ? {} : marks;

  let dto: Record<string, unknown> | null = null;
  if (status === 'READY' || status === 'WARNING') {
    dto = buildDto(data, ctx.defaults, gstinWarned);
  }
  return {
    rowNo: row.rowNo,
    status,
    ticked: (status === 'READY' || status === 'WARNING') && !looksSame,
    values,
    filled,
    marks: finalMarks,
    problems: finalProblems,
    ...(nameInFile !== undefined && status !== 'DUPLICATE' ? { nameInFile } : {}),
    loyalty,
    dto,
    // Review N5: only a row that would be imported counts as "looks like the same customer".
    looksSame: looksSame && (status === 'READY' || status === 'WARNING'),
    loyaltyExpiryTyped,
  };
}

type RenameResult =
  | { kind: 'RENAMED'; name: string }
  | { kind: 'DUPLICATE'; code: string; params: Record<string, string> }
  | { kind: 'ERROR'; code: string; params: Record<string, string> }
  | { kind: 'NO_AREA' };

/** §5.3 step 2, Add the area / Add the mobile: the new name, or why the row is skipped. */
export function renameRow(input: {
  typedName: string;
  choice: 'AREA' | 'MOBILE';
  areaName: string | null;
  mobile: string | null;
  holders: readonly NameHolder[];
  memory: RowCheckMemory;
}): RenameResult {
  const { typedName, choice } = input;
  if (choice === 'MOBILE' && !input.mobile) {
    return { kind: 'DUPLICATE', code: Code.NO_MOBILE_TO_ADD, params: {} };
  }
  if (choice === 'AREA' && !input.areaName) {
    return { kind: 'NO_AREA' };
  }
  // A name that already ends with the bracket cannot be formed again: the "new" name is the
  // typed one, which is taken (point 3).
  const formed = choice === 'AREA' ? nameWithArea(typedName, input.areaName) : nameWithMobile(typedName, input.mobile);
  const newName = formed ?? typedName;
  if ([...newName].length > PARTY_NAME_MAX_LENGTH) {
    return { kind: 'ERROR', code: Code.NEW_NAME_TOO_LONG, params: { newName } };
  }
  const holder = holderOf(newName, input.holders);
  if (holder?.kind === 'CUSTOMER') {
    return { kind: 'DUPLICATE', code: Code.ALREADY_CUSTOMER, params: { addedOn: addedOnText(holder.createdOn) } };
  }
  if (holder) {
    return { kind: 'DUPLICATE', code: Code.NEW_NAME_TAKEN, params: { newName, ...nameExistsParams(holder, newName) } };
  }
  const earlier = input.memory.names.get(nameKey(newName));
  if (earlier || formed === null) {
    return { kind: 'DUPLICATE', code: Code.SAME_NAME_IN_FILE, params: { row: String(earlier?.rowNo ?? '') } };
  }
  return { kind: 'RENAMED', name: newName };
}

/** Plain keys the save takes, nothing else (forbidNonWhitelisted). */
const DTO_KEYS = new Set([
  'cusName', 'cusShort', 'cusGstNo', 'cusPanNo', 'cusGstType', 'cusGroupId', 'cusAreaId', 'cusPriceLevelId',
  'cusIsActive', 'cusAddr1', 'cusAddr2', 'cusAddr3', 'cusCity', 'cusDistrict', 'cusStateCode', 'cusStateName',
  'cusPin', 'cusCountry', 'cusTel', 'cusPhone1', 'cusPhone2', 'cusWhatsappNo', 'cusEmail', 'cusAadharNo',
  'cusCreditAllowed', 'cusCreditDays', 'cusCreditBillLimit', 'cusCreditAmtLimit', 'cusDebitGraceDays',
  'cusAllowDiscount', 'cusAllowLoyalty', 'cusAllowPromotion', 'cusEnableSms', 'cusOverdueSms', 'cusOverdueBilling',
  'cusTcsApplicable', 'cusItcollExempted', 'cusFreightCharge', 'cusLoadingCharge', 'cusUnloadingCharge',
  'cusContactPerson', 'cusTransportName', 'cusLandmark', 'cusDistanceKm', 'cusBirthDate', 'cusMarriageDate',
  'cusNotes', 'cusCollectionDays', 'cusRegionName', 'cusRegionAddr1', 'cusRegionAddr2', 'cusRegionAddr3',
  'cusRegionCity', 'cusRegionDistrict', 'cusRegionStateName', 'cusRegionCountry',
]);

/**
 * §5.3 step 8 — the SaveCustomerDto object: the company and branch of decision 25, never a
 * cusId or cusLinkLedId (decision 48), cusGstinConfirmed with a GSTIN warning. Money goes as
 * the number the DTO takes (two places already).
 */
export function buildDto(
  data: Record<string, unknown>,
  defaults: CustomerImportDefaults,
  gstinConfirmed: boolean,
): Record<string, unknown> {
  const dto: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (DTO_KEYS.has(key) && value !== undefined && value !== null) {
      dto[key] = key === 'cusCreditAmtLimit' ? Number(value) : value;
    }
  }
  dto.cusCompanyId = defaults.companyId;
  dto.cusBranchId = defaults.branchId;
  if (gstinConfirmed) {
    dto.cusGstinConfirmed = true;
  }
  return dto;
}

/**
 * The DTO safety net (§5.3 step 8): each refusal of the house pipe becomes VALUE_INVALID on its
 * column, and the row an Error. Should never fire once the cell readers are right.
 */
export function applyDtoRefusal(
  outcome: RowCheckOutcome,
  details: readonly { field?: string | null }[],
  specs: readonly ImportColumnSpec[],
): void {
  for (const detail of details) {
    const key = detail.field ?? null;
    const header = specs.find((spec) => spec.key === key)?.header ?? key ?? '';
    outcome.problems.push(
      wordedProblem({
        severity: 'ERROR',
        code: Code.VALUE_INVALID,
        field: key,
        column: header,
        params: { value: key ? (outcome.values[key] ?? '') : '' },
      }),
    );
    if (key) {
      outcome.marks[key] = 'ERROR';
    }
  }
  outcome.status = 'ERROR';
  outcome.ticked = false;
  outcome.dto = null;
}

/**
 * The names the holders must be read for before the check (one query, decision 41): each row's
 * typed name and its area / mobile forms. The area is the typed one when it matches, else the
 * default template's.
 */
export function candidateNamesOf(
  rows: readonly ImportSheetRow[],
  byIndex: ReadonlyMap<number, ImportColumnSpec>,
  masters: CustomerImportMasters,
  defaults: CustomerImportDefaults,
): { names: string[]; gstins: string[]; mobiles: string[] } {
  const indexOf = (key: string): number | null => {
    for (const [index, spec] of byIndex) {
      if (spec.key === key) {
        return index;
      }
    }
    return null;
  };
  const nameAt = indexOf('cusName');
  const areaAt = indexOf('cusAreaId');
  const mobileAt = indexOf('cusPhone1');
  const gstinAt = indexOf('cusGstNo');
  const defaultArea = defaults.byKey.get('cusAreaId')?.display ?? null;
  const names: string[] = [];
  const gstins: string[] = [];
  const mobiles: string[] = [];
  for (const row of rows) {
    const nameRead = nameAt === null ? null : readText(row.cells.get(nameAt) ?? null, { collapse: true });
    const mobileRead = mobileAt === null ? null : readDigits(row.cells.get(mobileAt) ?? null);
    const mobile = mobileRead?.kind === 'OK' ? mobileRead.value : null;
    if (mobile) {
      mobiles.push(mobile);
    }
    const gstinRead = gstinAt === null ? null : readUpper(row.cells.get(gstinAt) ?? null);
    if (gstinRead?.kind === 'OK') {
      gstins.push(gstinRead.value);
    }
    if (nameRead?.kind !== 'OK') {
      continue;
    }
    const name = nameRead.value;
    names.push(name);
    let areaName = defaultArea;
    const areaCell = areaAt === null ? null : row.cells.get(areaAt);
    if (areaCell !== undefined && areaCell !== null && cellShown(areaCell) !== '') {
      const hit = matchOne(cellShown(areaCell), masters.areas, (a) => [a.name], (a) => a.id);
      areaName = hit.kind === 'OK' ? hit.entry.name : null;
    }
    const withArea = nameWithArea(name, areaName);
    const withMobile = nameWithMobile(name, mobile);
    if (withArea) {
      names.push(withArea);
    }
    if (withMobile) {
      names.push(withMobile);
    }
  }
  return { names, gstins, mobiles };
}
