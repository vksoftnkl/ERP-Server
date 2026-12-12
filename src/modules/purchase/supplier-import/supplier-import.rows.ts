import { Prisma } from '@prisma/client';
import { isEmail } from 'class-validator';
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
import { gstinHoldersText, matchNameFirst, matchOne, matchState, type Match } from 'src/common/master-import/import-lookups';
import {
  addedOnText,
  applyDtoRefusal as applyRefusal,
  rowStatusOf,
  wordedProblem,
} from 'src/common/master-import/import-problems';
import type {
  ImportFilled,
  ImportProblem,
  ImportRowStatus,
  ImportSeverity,
  ImportSheetRow,
  RawCell,
} from 'src/common/master-import/import-types';
import {
  normalizePartyGstType,
  OVERSEAS_STATE_CODE,
  partyGstTypeWord,
  resolvePartyGstType,
  type PartyGstType,
} from 'src/common/party/party-gst-type';
import { gstinCheckCharOk, gstinKindOf, PARTY_GSTIN_PATTERN, PARTY_PAN_PATTERN } from 'src/common/party/party-gstin';
import {
  lastTenDigits,
  nameExistsParams,
  nameKey,
  nameWithCity,
  nameWithMobile,
  PARTY_NAME_MAX_LENGTH,
  supplierHolderOf,
  type NameHolder,
} from 'src/common/party/party-name-offer';
import { supplierGstRefusal } from '../suppliers/suppliers.service';
import { BANK_KEYS, isBankKey } from './supplier-import.columns';
import {
  codedEntry,
  MSME_ACTIVITIES,
  MSME_CATEGORIES,
  PURCHASE_TYPES,
  stateDisplay,
  type DefaultValue,
  type SupplierImportDefaults,
} from './supplier-import.defaults';
import type { SupplierImportHolders, SupplierImportMasters } from './supplier-import.lookups';
import type { SupplierImportRow, SupplierNameTakenChoice } from './types/supplier-import-api.types';
import { SupplierImportErrorCode as Code } from './types/supplier-import-error-codes';

/**
 * Supplier Import plan rev 1 §5.3 — the row check: one pure function, run by the check AND by
 * every import batch, row by row in file order. It reads the row's cells by kind, matches the
 * lookups, fills the blanks (Overseas, the default template, the GSTIN, the GST type rule), works
 * out the name under the per-file choice, adds the warnings, the bank account, and builds the
 * save's object. No DB.
 */

export interface RowCheckContext {
  /** Every column of the master here (visible and hidden). */
  specs: readonly ImportColumnSpec[];
  /** The file's visible columns, by file column index. */
  byIndex: ReadonlyMap<number, ImportColumnSpec>;
  masters: SupplierImportMasters;
  defaults: SupplierImportDefaults;
  holders: SupplierImportHolders;
  nameTaken: SupplierNameTakenChoice;
}

interface NameInFile {
  rowNo: number;
  name: string;
  city: string | null;
  mobile: string | null;
}

/** What earlier rows of the file left behind; one per run, filled in file order. */
export interface RowCheckMemory {
  names: Map<string, NameInFile>;
  gstins: Map<string, number>;
  phones: Map<string, number>;
}

export function newRowMemory(): RowCheckMemory {
  return { names: new Map(), gstins: new Map(), phones: new Map() };
}

export interface RowCheckOutcome extends SupplierImportRow {
  /** The save's object for a READY / WARNING row; null otherwise. */
  dto: Record<string, unknown> | null;
  /** A "looks like the same supplier" warning (starts unticked, counted). */
  looksSame: boolean;
}

/** Plan rev 1 §4.4b NUMBER_RANGE: Credit days 0–999, Cash disc % 0–100, Agreed days 1–45. */
const RANGES: Readonly<Record<string, { min: number; max: number }>> = {
  supCreditDays: { min: 0, max: 999 },
  supCashDiscPerc: { min: 0, max: 100 },
  supMsmeAgreedDays: { min: 1, max: 45 },
};
const IFSC_PATTERN = /^[A-Z0-9]{11}$/;
const LIST_WORDS = {
  supPurchaseType: { list: PURCHASE_TYPES, allowed: 'Local, Import' },
  supMsmeCategory: { list: MSME_CATEGORIES, allowed: 'Micro, Small, Medium, Not MSME' },
  supMsmeActivity: { list: MSME_ACTIVITIES, allowed: 'Manufacturer, Service, Trader' },
} as const;

/**
 * One row. `memory` carries the earlier rows' names, GSTINs and phones; this row's are added to
 * it before it returns.
 */
export function checkSupplierRow(row: ImportSheetRow, ctx: RowCheckContext, memory: RowCheckMemory): RowCheckOutcome {
  const values: Record<string, string> = {};
  const filled: Record<string, ImportFilled> = {};
  const marks: Record<string, 'ERROR' | 'WARNING'> = {};
  const problems: ImportProblem[] = [];
  let duplicate: ImportProblem | null = null;
  let looksSame = false;
  /** The save's values, by DTO key (the bank columns by their item key). */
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
    duplicate ??= wordedProblem({ severity: 'DUPLICATE', code, field: 'supName', column: headerOf('supName'), params });
  };
  const fill = (key: string, value: DefaultValue, display: string, how: ImportFilled) => {
    data[key] = value;
    if (visible(key)) {
      values[key] = display;
      filled[key] = how;
    }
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
    const tooLong = (text: string) => spec.maxLength !== undefined && [...text].length > spec.maxLength;
    const range = RANGES[spec.key];
    const outOfRange = (n: number) => range !== undefined && (n < range.min || n > range.max);
    switch (spec.kind) {
      case 'TEXT': {
        const read = readText(raw, { collapse: spec.key === 'supName' });
        if (read.kind !== 'OK') {
          break;
        }
        values[spec.key] = read.value;
        if (tooLong(read.value)) {
          add('ERROR', Code.TOO_LONG, spec.key, { max: String(spec.maxLength) });
        } else if (spec.key === 'supMailId' && !isEmail(read.value)) {
          add('ERROR', Code.EMAIL_INVALID, spec.key, { value: shown });
        } else {
          data[spec.key] = read.value;
        }
        break;
      }
      case 'DIGITS': {
        const read = readDigits(raw);
        const code = spec.key === 'supPincode' ? Code.PIN_INVALID : Code.PHONE_INVALID;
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
        let ok: boolean;
        let code: string;
        if (spec.key === 'supGstNo') {
          // The check character too: the card refuses a mismatch on every save.
          ok = PARTY_GSTIN_PATTERN.test(read.value) && gstinCheckCharOk(read.value);
          code = Code.GSTIN_INVALID;
        } else if (spec.key === BANK_KEYS.ifsc) {
          ok = IFSC_PATTERN.test(read.value);
          code = Code.IFSC_INVALID;
        } else {
          ok = PARTY_PAN_PATTERN.test(read.value);
          code = Code.PAN_INVALID;
        }
        if (!ok) {
          add('ERROR', code, spec.key, { value: shown });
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
        if (read.kind !== 'OK') {
          add('ERROR', Code.NUMBER_INVALID, spec.key, { value: shown });
          break;
        }
        values[spec.key] = String(read.value);
        if (spec.key === 'supMsmeAgreedDays' && read.value === 0) {
          break; // decision 37: 0 = none, as the card's spin
        }
        if (outOfRange(read.value)) {
          add('ERROR', Code.NUMBER_RANGE, spec.key, { value: shown, min: String(range!.min), max: String(range!.max) });
        } else {
          data[spec.key] = read.value;
        }
        break;
      }
      case 'DECIMAL': {
        const read = readDecimal(raw);
        if (read.kind !== 'OK') {
          add('ERROR', Code.NUMBER_INVALID, spec.key, { value: shown });
          break;
        }
        values[spec.key] = read.value;
        if (range !== undefined && (new Prisma.Decimal(read.value).lt(range.min) || new Prisma.Decimal(read.value).gt(range.max))) {
          add('ERROR', Code.NUMBER_RANGE, spec.key, { value: shown, min: String(range.min), max: String(range.max) });
        } else {
          data[spec.key] = read.value;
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

  // 2 · the lookups (Supplier group, State, GST type, Purchase type, MSME words).
  const lookupError = (key: string, notFound: string, result: Match<unknown>, shown: string) => {
    add('ERROR', result.kind === 'MANY' ? Code.NAME_AMBIGUOUS : notFound, key, { value: shown });
  };
  const groupCell = lookupCells.get('supGroupId');
  if (groupCell !== undefined) {
    // Decision 36: by name, short name or alias, among live, active groups; the name first
    // (review 12-12): short name / alias only when no group has that name.
    const hit = matchNameFirst(groupCell, ctx.masters.groups, (g) => g.name, (g) => [g.short, g.alias], (g) => g.id);
    if (hit.kind === 'OK') {
      data.supGroupId = hit.entry.id;
      values.supGroupId = hit.entry.name;
    } else {
      lookupError('supGroupId', Code.GROUP_NOT_FOUND, hit, groupCell);
    }
  }
  let typedState: { code: string; name: string } | null = null;
  const stateCell = lookupCells.get('supStateCode');
  if (stateCell !== undefined) {
    const hit = matchState(stateCell, ctx.masters.states);
    if (hit.kind === 'OK') {
      typedState = hit.entry;
      values.supStateCode = stateDisplay(hit.entry.code, hit.entry.name);
    } else {
      lookupError('supStateCode', Code.STATE_NOT_FOUND, hit, stateCell);
    }
  }
  let typedGstType: PartyGstType | null = null;
  let gstTypeBad = false;
  const gstTypeCell = lookupCells.get('supGstType');
  if (gstTypeCell !== undefined) {
    const normalized = normalizePartyGstType(gstTypeCell);
    if (normalized === 'INVALID' || normalized === null) {
      gstTypeBad = true;
      add('ERROR', Code.GST_TYPE_INVALID, 'supGstType', { value: gstTypeCell });
    } else {
      typedGstType = normalized;
      values.supGstType = partyGstTypeWord(normalized);
    }
  }
  for (const [key, words] of Object.entries(LIST_WORDS)) {
    const cell = lookupCells.get(key);
    if (cell === undefined) {
      continue;
    }
    const entry = codedEntry(cell, words.list);
    if (entry) {
      data[key] = entry.code;
      values[key] = entry.word;
    } else {
      add('ERROR', Code.NOT_IN_LIST, key, { value: cell, allowed: words.allowed });
    }
  }

  // 3 · Overseas (Q12): a blank Purchase type is IMPORT, a blank Import / overseas Yes (RULE).
  const overseas = typedGstType === 'OVERSEAS';
  if (overseas) {
    if (!cells.has('supPurchaseType')) {
      fill('supPurchaseType', 'IMPORT', 'Import', 'RULE');
    }
    if (!cells.has('supIsImport')) {
      fill('supIsImport', true, 'Yes', 'RULE');
    }
  }

  // 4 · the defaults for what is still blank (State waits for the GSTIN, step 5).
  for (const [key, entry] of ctx.defaults.byKey) {
    if (key === 'supStateCode' || cells.has(key) || data[key] !== undefined) {
      continue;
    }
    fill(key, entry.value, entry.display, entry.source === 'CARD' ? 'CARD' : 'DEFAULT');
  }
  if (data.supGroupId === undefined && !lookupCells.has('supGroupId')) {
    add('ERROR', Code.NO_DEFAULT, 'supGroupId');
  }

  // 5 · GST: the State (GSTIN, Overseas = 96, the template), the type rule, the card's codes.
  const gstin = typeof data.supGstNo === 'string' ? data.supGstNo : null;
  const gstinBad = cells.has('supGstNo') && gstin === null;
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
      add('ERROR', Code.STATE_GSTIN_DIFFER, 'supStateCode', {
        gstinState: gstinState.code,
        gstinStateName: gstinState.name,
        state: typedState.name,
      });
      mark('supGstNo', 'ERROR');
    }
  } else if (stateCell === undefined) {
    const overseasState = ctx.masters.states.find((s) => s.code === OVERSEAS_STATE_CODE) ?? null;
    const templateState = ctx.defaults.byKey.get('supStateCode');
    if (gstinState) {
      stateCode = gstinState.code;
      stateName = gstinState.name;
      if (visible('supStateCode')) {
        values.supStateCode = stateDisplay(stateCode, stateName);
        filled.supStateCode = 'GSTIN';
      }
    } else if (overseas && overseasState) {
      stateCode = overseasState.code;
      stateName = overseasState.name;
      if (visible('supStateCode')) {
        values.supStateCode = stateDisplay(stateCode, stateName);
        filled.supStateCode = 'RULE';
      }
    } else if (templateState) {
      stateCode = String(templateState.value);
      stateName = templateState.stateName ?? null;
      if (visible('supStateCode')) {
        values.supStateCode = templateState.display;
        filled.supStateCode = templateState.source === 'CARD' ? 'CARD' : 'DEFAULT';
      }
    } else {
      add('ERROR', Code.NO_DEFAULT, 'supStateCode');
    }
  }
  if (stateCode) {
    data.supStateCode = stateCode;
    data.supStateName = stateName;
  }

  // A blank GST type is Regular with a GSTIN, Unregistered without; never the template.
  let gstType: PartyGstType | null = typedGstType;
  if (!gstTypeBad && typedGstType === null && !gstinBad) {
    gstType = gstin ? 'REGULAR' : 'UNREGISTERED';
    if (visible('supGstType')) {
      values.supGstType = partyGstTypeWord(gstType);
      filled.supGstType = 'RULE';
    }
  }
  if (gstType && !gstinBad && stateCode && !marks.supStateCode) {
    const result = resolvePartyGstType({ rawType: gstType, gstin, stateCode });
    if ('type' in result) {
      data.supGstType = result.type;
    } else {
      const detail = supplierGstRefusal(result.refusal);
      const key = detail.field ?? 'supGstType';
      problems.push(wordedProblem({ severity: 'ERROR', code: detail.code, field: key, column: headerOf(key) }));
      mark(key, 'ERROR');
    }
  }

  // 6 · the name, under the per-file choice (decision 7: never a join).
  const typedName = typeof data.supName === 'string' ? data.supName : null;
  const mobile = typeof data.supPhone === 'string' ? lastTenDigits(data.supPhone) : null;
  // Decision 32: the City after the default template filled it.
  const city = typeof data.supCity === 'string' && data.supCity.trim() !== '' ? data.supCity : null;
  const cityBad = cells.has('supCity') && data.supCity === undefined;
  let finalName: string | null = null;
  let nameInFile: string | undefined;
  let sameAs: { name: string; city: string | null; mobile: string | null; supplierId: string | null } | null = null;
  if (!cells.has('supName')) {
    add('ERROR', Code.NAME_BLANK, 'supName');
  } else if (typedName !== null) {
    const holder = supplierHolderOf(typedName, ctx.holders.names);
    const earlier = memory.names.get(nameKey(typedName)) ?? null;
    if (!holder && !earlier) {
      finalName = typedName;
    } else if (ctx.nameTaken === 'SKIP') {
      if (holder?.kind === 'SUPPLIER') {
        dup(Code.ALREADY_SUPPLIER, { addedOn: addedOnText(holder.supplierCreatedOn ?? holder.createdOn) });
      } else if (earlier) {
        dup(Code.SAME_NAME_IN_FILE, { row: String(earlier.rowNo) });
      } else if (holder) {
        dup(Code.NAME_TAKEN, { ...nameExistsParams(holder, typedName) });
      }
    } else {
      const renamed = renameRow({
        typedName,
        choice: ctx.nameTaken,
        city,
        cityBad,
        mobile,
        holders: ctx.holders.names,
        memory,
      });
      if (renamed.kind === 'DUPLICATE') {
        dup(renamed.code, renamed.params);
      } else if (renamed.kind === 'ERROR') {
        add('ERROR', renamed.code, 'supName', renamed.params);
      } else if (renamed.kind === 'RENAMED') {
        finalName = renamed.name;
        nameInFile = typedName;
        values.supName = renamed.name;
        filled.supName = 'RENAMED';
        add('NOTE', Code.RENAMED, 'supName', { nameInFile: typedName, newName: renamed.name });
        if (holder?.kind === 'SUPPLIER') {
          sameAs = {
            name: holder.name,
            city: holder.supplierCity ?? null,
            mobile: lastTenDigits(holder.supplierPhone ?? null),
            supplierId: holder.id,
          };
        } else if (holder?.kind === 'CUSTOMER') {
          // Decision 7: a separate supplier with its own account, still ticked.
          add('WARNING', Code.NAME_IS_CUSTOMER, 'supName', { holder: holder.name, newName: renamed.name });
        } else if (!holder && earlier) {
          sameAs = { name: earlier.name, city: earlier.city, mobile: earlier.mobile, supplierId: null };
        }
      }
      // 'CITY_IN_ERROR': the City itself is in error; the row is already an Error.
    }
  }
  if (finalName !== null) {
    data.supName = finalName;
  }

  // 6.5 · "looks like the same supplier" (decision 33; only a supplier or an earlier row). One
  // warning per fact (decision 34): a LOOKS_SAME_MOBILE row gets no PHONE_IN_USE for that
  // supplier, and no PHONE_TWICE_IN_FILE when it was an earlier row it looks like.
  let sameMobileSupplierId: string | null = null;
  let sameMobileEarlierRow = false;
  if (sameAs && finalName) {
    if (mobile && sameAs.mobile === mobile) {
      add('WARNING', Code.LOOKS_SAME_MOBILE, 'supPhone', { holder: sameAs.name, mobile, newName: finalName });
      mark('supName', 'WARNING');
      looksSame = true;
      if (sameAs.supplierId) {
        sameMobileSupplierId = sameAs.supplierId;
      } else {
        sameMobileEarlierRow = true;
      }
    }
    if (ctx.nameTaken === 'CITY' && city && sameAs.city && nameKey(sameAs.city) === nameKey(city)) {
      add('WARNING', Code.LOOKS_SAME_CITY, 'supCity', { holder: sameAs.name, city: city.trim(), newName: finalName });
      mark('supName', 'WARNING');
      looksSame = true;
    }
  }

  // 7 · the warnings: the GSTIN on a supplier (looks the same), on another party, or earlier in
  // the file; the phone likewise.
  let gstinWarned = false;
  if (gstin) {
    const others = ctx.holders.gstins.get(gstin) ?? [];
    const suppliers = others.filter((holder) => holder.kind === 'SUPPLIER');
    const rest = others.filter((holder) => holder.kind !== 'SUPPLIER');
    if (suppliers.length > 0) {
      add('WARNING', Code.LOOKS_SAME_GSTIN, 'supGstNo', { holder: suppliers[0].name });
      looksSame = true;
      gstinWarned = true;
    }
    if (rest.length > 0) {
      add('WARNING', Code.GSTIN_IN_USE, 'supGstNo', { holders: gstinHoldersText(rest) });
      gstinWarned = true;
    }
    const earlierRow = memory.gstins.get(gstin);
    if (earlierRow !== undefined) {
      add('WARNING', Code.GSTIN_TWICE_IN_FILE, 'supGstNo', { row: String(earlierRow) });
      gstinWarned = true;
    }
  }
  if (mobile && visible('supPhone')) {
    const others = (ctx.holders.phones.get(mobile) ?? []).filter((h) => h.id !== sameMobileSupplierId);
    if (others.length > 0) {
      add('WARNING', Code.PHONE_IN_USE, 'supPhone', { value: mobile, supplier: others[0].name });
    }
    const earlierRow = memory.phones.get(mobile);
    if (earlierRow !== undefined && !sameMobileEarlierRow) {
      add('WARNING', Code.PHONE_TWICE_IN_FILE, 'supPhone', { row: String(earlierRow) });
    }
  }

  // 8 · the bank account (Q9): Bank name and Account no together; a blank holder = the name as
  // typed in the file (decision 35).
  const bankTyped = [...cells.keys()].some(isBankKey);
  if (bankTyped) {
    const missing = [BANK_KEYS.bankName, BANK_KEYS.accountNo].filter((key) => !cells.has(key));
    if (missing.length > 0) {
      add('ERROR', Code.BANK_INCOMPLETE, missing[0]);
    } else if (!cells.has(BANK_KEYS.holder) && typedName !== null) {
      fill(BANK_KEYS.holder, typedName, typedName, 'RULE');
    }
  }

  // The memory for later rows.
  if (finalName) {
    memory.names.set(nameKey(finalName), { rowNo: row.rowNo, name: finalName, city, mobile });
  }
  if (gstin && !memory.gstins.has(gstin)) {
    memory.gstins.set(gstin, row.rowNo);
  }
  if (mobile && !memory.phones.has(mobile)) {
    memory.phones.set(mobile, row.rowNo);
  }

  // Status: DUPLICATE, ERROR, WARNING, READY. A Duplicate row lists only its duplicate problem
  // and has no red / amber cells (the screen greys the whole row).
  const status: ImportRowStatus = rowStatusOf(problems, duplicate);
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
    dto,
    // Only a row that would be imported counts as "looks like the same supplier".
    looksSame: looksSame && (status === 'READY' || status === 'WARNING'),
  };
}

type RenameResult =
  | { kind: 'RENAMED'; name: string }
  | { kind: 'DUPLICATE'; code: string; params: Record<string, string> }
  | { kind: 'ERROR'; code: string; params: Record<string, string> }
  | { kind: 'CITY_IN_ERROR' };

/** §5.3 step 5, Add the city / Add the mobile: the new name, or why the row is skipped. */
export function renameRow(input: {
  typedName: string;
  choice: 'CITY' | 'MOBILE';
  city: string | null;
  /** The City cell is there but in error (the row is already an Error). */
  cityBad?: boolean;
  mobile: string | null;
  holders: readonly NameHolder[];
  memory: RowCheckMemory;
}): RenameResult {
  const { typedName, choice } = input;
  if (choice === 'MOBILE' && !input.mobile) {
    return { kind: 'DUPLICATE', code: Code.NO_MOBILE_TO_ADD, params: {} };
  }
  if (choice === 'CITY' && !input.city) {
    return input.cityBad ? { kind: 'CITY_IN_ERROR' } : { kind: 'DUPLICATE', code: Code.NO_CITY_TO_ADD, params: {} };
  }
  // A name that already ends with the bracket cannot be formed again: the "new" name is the
  // typed one, which is taken.
  const formed = choice === 'CITY' ? nameWithCity(typedName, input.city) : nameWithMobile(typedName, input.mobile);
  const newName = formed ?? typedName;
  if ([...newName].length > PARTY_NAME_MAX_LENGTH) {
    return { kind: 'ERROR', code: Code.NEW_NAME_TOO_LONG, params: { newName } };
  }
  const holder = supplierHolderOf(newName, input.holders);
  if (holder?.kind === 'SUPPLIER') {
    // The re-import case: importing the same file twice stays safe.
    return {
      kind: 'DUPLICATE',
      code: Code.ALREADY_SUPPLIER,
      params: { addedOn: addedOnText(holder.supplierCreatedOn ?? holder.createdOn) },
    };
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
  'supName', 'supShort', 'supGstNo', 'supPanNo', 'supGstType', 'supGroupId', 'supPurchaseType', 'supDrugLiscenceNo',
  'supIsActive', 'supAddr1', 'supAddr2', 'supAddr3', 'supCity', 'supDistrict', 'supStateCode', 'supStateName',
  'supPincode', 'supCountry', 'supTel', 'supPhone', 'supMailId', 'supWhatsappNo', 'supWebsiteAddress',
  'supChequePreName', 'supCreditDays', 'supCashDiscPerc', 'supCollectionDays', 'supNotes', 'supMsmeCategory',
  'supMsmeActivity', 'supMsmeAgreement', 'supMsmeAgreedDays', 'supDrugLicenceExpiry', 'supFssaiNo', 'supFssaiValidTo',
  'supShowNotesOnEntry', 'supIsImport', 'supRegionName', 'supRegionAddr1', 'supRegionAddr2', 'supRegionAddr3',
  'supRegionCity', 'supRegionDistrict', 'supRegionStateName', 'supRegionCountry',
]);

/**
 * §5.3 step 8 — the SaveSupplierDto object: the company and branch of decision 31, never a supId
 * or supLinkLedId (Q7: every ADDED row has a new ledger), supGstinConfirmed with a GSTIN warning,
 * one bank account (default, active) or none. The percentage goes as the number the DTO takes
 * (two places already).
 */
export function buildDto(
  data: Record<string, unknown>,
  defaults: SupplierImportDefaults,
  gstinConfirmed: boolean,
): Record<string, unknown> {
  const dto: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (DTO_KEYS.has(key) && value !== undefined && value !== null) {
      dto[key] = key === 'supCashDiscPerc' ? Number(value) : value;
    }
  }
  dto.supCompanyId = defaults.companyId;
  dto.supBranchId = defaults.branchId;
  if (gstinConfirmed) {
    dto.supGstinConfirmed = true;
  }
  if (typeof data[BANK_KEYS.bankName] === 'string' && typeof data[BANK_KEYS.accountNo] === 'string') {
    const item: Record<string, unknown> = {
      lbaBankName: data[BANK_KEYS.bankName],
      lbaAccountNo: data[BANK_KEYS.accountNo],
      lbaAccountHolder: data[BANK_KEYS.holder],
      lbaIsDefault: true,
      lbaIsActive: true,
    };
    for (const key of [BANK_KEYS.ifsc, BANK_KEYS.branch, BANK_KEYS.upi]) {
      if (typeof data[key] === 'string') {
        item[key] = data[key];
      }
    }
    dto.ledgerBankAccount = [item];
  }
  return dto;
}

/** A refusal of the house pipe on the bank item ("ledgerBankAccount.0.lbaIfscCode") names its column. */
export function bankFieldOf(field: string | null | undefined): string | null {
  if (!field) {
    return null;
  }
  const match = /^ledgerBankAccount(?:\.\d+|\[\d+\])?\.(lba[A-Za-z]+)$/.exec(field);
  return match ? match[1] : field;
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
  applyRefusal(
    outcome,
    details.map((detail) => ({ field: bankFieldOf(detail.field) })),
    specs,
    Code.VALUE_INVALID,
  );
}

/**
 * The names the holders must be read for before the check (one query): each row's typed name
 * and its city / mobile forms (the city typed, else the default template's), the GSTINs and the
 * phones.
 */
export function candidateNamesOf(
  rows: readonly ImportSheetRow[],
  byIndex: ReadonlyMap<number, ImportColumnSpec>,
  defaults: SupplierImportDefaults,
): { names: string[]; gstins: string[]; phones: string[] } {
  const indexOf = (key: string): number | null => {
    for (const [index, spec] of byIndex) {
      if (spec.key === key) {
        return index;
      }
    }
    return null;
  };
  const nameAt = indexOf('supName');
  const cityAt = indexOf('supCity');
  const phoneAt = indexOf('supPhone');
  const gstinAt = indexOf('supGstNo');
  const defaultCity = defaults.byKey.get('supCity')?.display ?? null;
  const names: string[] = [];
  const gstins: string[] = [];
  const phones: string[] = [];
  for (const row of rows) {
    const nameRead = nameAt === null ? null : readText(row.cells.get(nameAt) ?? null, { collapse: true });
    const phoneRead = phoneAt === null ? null : readDigits(row.cells.get(phoneAt) ?? null);
    const phone = phoneRead?.kind === 'OK' ? phoneRead.value : null;
    if (phone) {
      phones.push(phone);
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
    const cityRead = cityAt === null ? null : readText(row.cells.get(cityAt) ?? null);
    const city = cityRead?.kind === 'OK' ? cityRead.value : cityRead?.kind === 'BLANK' || cityRead === null ? defaultCity : null;
    const withCity = nameWithCity(name, city);
    const withMobile = nameWithMobile(name, phone);
    if (withCity) {
      names.push(withCity);
    }
    if (withMobile) {
      names.push(withMobile);
    }
  }
  return { names, gstins, phones };
}
