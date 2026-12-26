import { Prisma } from '@prisma/client';
import type { SaveSalesmanCommSchemeDto } from '../dto/save-salesman-comm-scheme.dto';
import type { SalesmanCommSchemeErrorDetail } from '../types/salesman-comm-scheme-api.types';
import { SalesmanCommSchemeErrorCode as Code } from '../types/salesman-comm-scheme-error-codes';

type Decimal = Prisma.Decimal;
const D = (v: string | null | undefined): Decimal => new Prisma.Decimal(v ?? 0);

const TARGET_TYPES = ['QTY', 'AMOUNT', 'PROFIT'];
const COMMISSION_TYPES = ['PERCENT', 'AMOUNT'];
/** The target of every row of an All Items scheme. */
export const ALL_ITEMS = 'All Items';

export interface DraftRow {
  /** Place in the request, for errors[].field. */
  index: number;
  slno: number;
  groupSlno: number | null;
  targetId: string | null;
  itemUnitId: string | null;
  from: Decimal;
  to: Decimal | null;
  targetType: string | null;
  commissionType: string | null;
  commission: Decimal | null;
}

export interface DraftGroup {
  index: number;
  slno: number;
  name: string;
  targetQty: Decimal | null;
  commission: Decimal;
}

export interface SchemeDraft {
  name: string;
  fromDate: string;
  toDate: string;
  basedOn: SaveSalesmanCommSchemeDto['basedOn'];
  manualGroup: boolean;
  isActive: boolean;
  empIds: string[];
  groups: DraftGroup[];
  rows: DraftRow[];
}

/**
 * The scheme as it will be stored. A column the screen hides is not read: groups without the manual group tick, the slab
 * columns with it, the target of All Items, the unit of anything but an item.
 */
export function draftOf(dto: SaveSalesmanCommSchemeDto): SchemeDraft {
  const manual = dto.manualGroup;
  return {
    name: dto.name ?? '',
    fromDate: dto.fromDate,
    toDate: dto.toDate,
    basedOn: dto.basedOn,
    manualGroup: manual,
    isActive: dto.isActive,
    empIds: (dto.salesmen ?? []).map((s) => s.empId.toLowerCase()),
    groups: (manual ? (dto.groups ?? []) : []).map((g, index) => ({
      index,
      slno: g.slno,
      name: g.name,
      targetQty: g.targetQty ? D(g.targetQty) : null,
      commission: D(g.commission),
    })),
    rows: (dto.rows ?? []).map((r, index) => ({
      index,
      slno: r.slno,
      groupSlno: manual ? (r.groupSlno ?? null) : null,
      targetId: dto.basedOn === 'ALL' ? null : (r.targetId?.toLowerCase() ?? null),
      itemUnitId: dto.basedOn === 'ITEM' ? (r.itemUnitId?.toLowerCase() ?? null) : null,
      from: manual ? D(null) : D(r.from),
      to: manual || !r.to ? null : D(r.to),
      targetType: manual ? null : (r.targetType ?? null),
      commissionType: manual ? null : (r.commissionType ?? null),
      commission: manual ? D(null) : r.commission ? D(r.commission) : null,
    })),
  };
}

const error = (
  field: string,
  code: string,
  message: string,
  params?: Record<string, string | number>,
): SalesmanCommSchemeErrorDetail => ({
  field,
  code,
  message,
  ...(params ? { params } : {}),
});

/** What can be told from the request alone. */
export function collectDraftErrors(d: SchemeDraft): SalesmanCommSchemeErrorDetail[] {
  const out: SalesmanCommSchemeErrorDetail[] = [];
  if (!d.name) out.push(error('name', Code.NAME_REQUIRED, 'name is required'));
  if (d.toDate < d.fromDate) out.push(error('toDate', Code.DATES, 'toDate is before fromDate'));
  if (d.manualGroup && d.basedOn === 'ALL') {
    out.push(
      error('manualGroup', 'VALIDATION_IS_IN', 'a manual group cannot be based on ALL (All Items)'),
    );
  }
  if (d.empIds.length === 0) {
    out.push(error('salesmen', Code.SALESMAN_REQUIRED, 'at least one salesman is required'));
  }
  if (d.manualGroup) out.push(...groupErrors(d));
  else if (d.rows.length === 0) {
    out.push(error('rows', Code.ROWS_REQUIRED, 'at least one row is required'));
  }
  for (const row of d.rows) out.push(...rowErrors(d, row));
  return out;
}

function groupErrors(d: SchemeDraft): SalesmanCommSchemeErrorDetail[] {
  if (d.groups.length === 0) {
    return [error('groups', Code.GROUP_REQUIRED, 'at least one group is required')];
  }
  const out: SalesmanCommSchemeErrorDetail[] = [];
  for (const g of d.groups) {
    const at = `groups.${g.index}`;
    if (!g.targetQty?.gt(0)) {
      out.push(
        error(`${at}.targetQty`, Code.GROUP_TARGET, 'targetQty must be above 0', { name: g.name }),
      );
    }
    if (g.commission.lt(0)) {
      out.push(error(`${at}.commission`, 'VALIDATION_MIN', 'commission must not be below 0'));
    }
    if (!d.rows.some((r) => r.groupSlno === g.slno)) {
      out.push(
        error(at, Code.GROUP_EMPTY, `group ${g.slno} has no rows`, {
          name: g.name,
        }),
      );
    }
  }
  return out;
}

function rowErrors(d: SchemeDraft, r: DraftRow): SalesmanCommSchemeErrorDetail[] {
  const out: SalesmanCommSchemeErrorDetail[] = [];
  const at = `rows.${r.index}`;
  const n = { n: r.slno };
  if (d.manualGroup && !d.groups.some((g) => g.slno === r.groupSlno)) {
    out.push(error(`${at}.groupSlno`, 'VALIDATION_IS_IN', 'groupSlno must be the slno of a group'));
  }
  if (d.basedOn !== 'ALL' && !r.targetId) {
    out.push(error(`${at}.targetId`, Code.ROW_TARGET, 'targetId is required', n));
  } else if (d.basedOn === 'ITEM' && !r.itemUnitId) {
    out.push(error(`${at}.itemUnitId`, Code.ROW_UNIT, 'itemUnitId is required for an item', n));
  }
  if (d.manualGroup) return out;

  if (r.from.lt(0)) {
    out.push(error(`${at}.from`, 'VALIDATION_MIN', 'from must not be below 0'));
  } else if (r.to && !r.to.gt(r.from)) {
    out.push(error(`${at}.to`, Code.ROW_RANGE, 'to must be above from', n));
  }
  if (!TARGET_TYPES.includes(r.targetType ?? '')) {
    out.push(
      error(`${at}.targetType`, Code.ROW_TYPES, `targetType: ${TARGET_TYPES.join(', ')}`, n),
    );
  } else if (!COMMISSION_TYPES.includes(r.commissionType ?? '')) {
    const message = `commissionType: ${COMMISSION_TYPES.join(', ')}`;
    out.push(error(`${at}.commissionType`, Code.ROW_TYPES, message, n));
  } else if (r.commissionType === 'PERCENT') {
    if (!r.commission || r.commission.lt(0) || r.commission.gt(100)) {
      out.push(
        error(`${at}.commission`, Code.ROW_COMMISSION, 'a percentage is between 0 and 100', n),
      );
    }
  } else if (!r.commission) {
    out.push(error(`${at}.commission`, 'VALIDATION_IS_NOT_EMPTY', 'commission is required'));
  } else if (r.commission.lt(0)) {
    out.push(error(`${at}.commission`, 'VALIDATION_MIN', 'commission must not be below 0'));
  }
  return out;
}

/** The slabs of each target: same unit and types, no overlap, no hole of more than 1, the last End empty. */
export function collectSlabErrors(
  rows: readonly DraftRow[],
  nameOf: (row: DraftRow) => string,
): SalesmanCommSchemeErrorDetail[] {
  const byTarget = new Map<string | null, DraftRow[]>();
  for (const r of rows) byTarget.set(r.targetId, [...(byTarget.get(r.targetId) ?? []), r]);

  const out: SalesmanCommSchemeErrorDetail[] = [];
  for (const slabs of byTarget.values()) {
    const target = nameOf(slabs[0]);
    const kindOf = (r: DraftRow) => `${r.itemUnitId}|${r.targetType}|${r.commissionType}`;
    const other = slabs.find((r) => kindOf(r) !== kindOf(slabs[0]));
    if (other) {
      const message = `the rows of ${target} differ in unit, targetType or commissionType`;
      out.push(error(`rows.${other.index}`, Code.SLAB_MIXED, message, { target }));
      continue;
    }
    const sorted = [...slabs].sort((a, b) => a.from.comparedTo(b.from) || a.slno - b.slno);
    sorted.forEach((slab, i) => {
      const next = sorted.at(i + 1);
      if (next && (!slab.to || next.from.lt(slab.to))) {
        const [a, b] = [slab.slno, next.slno].sort((x, y) => x - y);
        const message = `rows ${a} and ${b} of ${target} overlap`;
        out.push(
          error(`rows.${next.index}.from`, Code.SLAB_OVERLAP, message, {
            a,
            b,
            target,
          }),
        );
      } else if (slab.to && (!next || next.from.minus(slab.to).gt(1))) {
        const x = slab.to.toString();
        const y = next ? next.from.toString() : 'no limit';
        const field = next ? `rows.${next.index}.from` : `rows.${slab.index}.to`;
        const message = `${target}: nothing between ${x} and ${y}`;
        out.push(error(field, Code.SLAB_GAP, message, { target, x, y }));
      }
    });
  }
  return out;
}

/** One item (brand, group, section) is in one manual group, once. */
export function collectGroupItemErrors(
  d: SchemeDraft,
  nameOf: (row: DraftRow) => string,
): SalesmanCommSchemeErrorDetail[] {
  const groupOf = new Map(d.groups.map((g) => [g.slno, g]));
  const seen = new Map<string | null, DraftRow>();
  const out: SalesmanCommSchemeErrorDetail[] = [];
  for (const r of d.rows) {
    const first = seen.get(r.targetId);
    if (!first) {
      seen.set(r.targetId, r);
      continue;
    }
    const params = {
      item: nameOf(r),
      name: groupOf.get(first.groupSlno ?? 0)?.name ?? '',
    };
    const message = `${params.item} is already in group ${params.name}`;
    out.push(error(`rows.${r.index}.targetId`, Code.GROUP_ITEM_TWICE, message, params));
  }
  return out;
}
