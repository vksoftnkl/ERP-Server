import { Injectable } from '@nestjs/common';
import { assertMenuRight } from '../../../../../common/posting/rights';
import { PrismaService } from '../../../../../database/prisma/prisma.service';
import { SALESMAN_COMM_SCHEME_MENU_ID } from '../../../../sales/salesman-commission-scheme/salesman-comm-scheme.controller';
import { SalesmanCommSchemeService } from '../../../../sales/salesman-commission-scheme/salesman-comm-scheme.service';
import type {
  BasedOn,
  SalesmanCommSchemePayload,
} from '../../../../sales/salesman-commission-scheme/types/salesman-comm-scheme-api.types';
import type { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
import { refusalText } from './price-list.providers';
import { dmyText, numOf, qtyText, UUID } from './print-text.utils';

/**
 * Salesman Commission Scheme (menu 332, purpose SALESMAN_COMM_SCHEME): one scheme as its entry screen shows it, under the
 * View and Print rights. docId = csc_id; a scheme has no accounting year. A normal scheme has no groups, a manual one no
 * slabs: then those datasets or fields are empty. The words are the screen's own.
 */
const BASED_ON_WORD: Record<BasedOn, string> = {
  ITEM: 'Item',
  BRAND: 'Brand',
  GROUP: 'Group',
  SECTION: 'Section',
  ALL: 'All Items',
};
const TARGET_TYPE_WORD: Record<string, string> = { QTY: 'Qty', AMOUNT: 'Amount', PROFIT: 'Profit' };

type SchemeRow = SalesmanCommSchemePayload['rows'][number];

function commissionTypeText({ targetType, commissionType }: SchemeRow): string | null {
  if (!commissionType) return null;
  if (commissionType === 'PERCENT') {
    return targetType === 'PROFIT' ? 'Percentage (of profit)' : 'Percentage (of sales, no GST)';
  }
  return targetType === 'QTY' ? 'Amount (₹ for each unit)' : 'Amount (once a month)';
}

@Injectable()
export class SalesmanCommSchemePrintSource {
  /** The datasets of one render share its context object: the scheme is read once for them. */
  private readonly runs = new WeakMap<object, Promise<SalesmanCommSchemePayload>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly schemes: SalesmanCommSchemeService,
  ) {}

  data(request: ProviderRequest): Promise<SalesmanCommSchemePayload> {
    let run = this.runs.get(request.context);
    if (!run) this.runs.set(request.context, (run = this.load(request)));
    return run;
  }

  private async load({ context }: ProviderRequest): Promise<SalesmanCommSchemePayload> {
    const { docId, userId } = context;
    if (!docId || !UUID.test(docId)) {
      throw new Error(
        'This prints one scheme and the render named none. Send docId, the schemeId.',
      );
    }
    try {
      for (const right of ['view', 'print'] as const) {
        await assertMenuRight(this.prisma, {
          userId,
          menuId: SALESMAN_COMM_SCHEME_MENU_ID,
          right,
          codePrefix: 'SMC',
          action: `${right === 'view' ? 'open' : right} a salesman commission scheme`,
        });
      }
      return await this.schemes.get(docId);
    } catch (error) {
      throw new Error(refusalText(error));
    }
  }
}

@Injectable()
export class SalesmanCommSchemeHeadProvider implements PrintDataProvider {
  readonly code = 'sales.salesman_comm_scheme.head';
  readonly label = 'Salesman Commission Scheme — heading';
  readonly cardinality = 'one' as const;
  constructor(private readonly source: SalesmanCommSchemePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow> {
    const s = await this.source.data(request);
    return {
      title: 'SALESMAN COMMISSION SCHEME',
      company_name: s.companyName,
      scheme_name: s.name,
      from_date: dmyText(s.fromDate),
      to_date: dmyText(s.toDate),
      based_on: BASED_ON_WORD[s.basedOn],
      is_manual_group: s.manualGroup,
      status_text: s.isActive ? 'ACTIVE' : 'NOT ACTIVE',
      salesmen_count: s.salesmen.length,
      salesmen_text: s.salesmen.map((e) => e.empName).join(', '),
    };
  }
}

@Injectable()
export class SalesmanCommSchemeSalesmenProvider implements PrintDataProvider {
  readonly code = 'sales.salesman_comm_scheme.salesmen';
  readonly label = 'Salesman Commission Scheme — its salesmen';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommSchemePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { salesmen } = await this.source.data(request);
    return salesmen.slice(0, request.rowLimit).map((e, i) => ({
      sl_no: i + 1,
      salesman: e.empName,
      code: e.empCode,
      branch: e.branchName,
    }));
  }
}

@Injectable()
export class SalesmanCommSchemeGroupsProvider implements PrintDataProvider {
  readonly code = 'sales.salesman_comm_scheme.groups';
  readonly label = 'Salesman Commission Scheme — manual groups';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommSchemePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { groups } = await this.source.data(request);
    return groups.slice(0, request.rowLimit).map((g) => ({
      sl_no: g.slno,
      group: g.name,
      target_qty: numOf(g.targetQty),
      target_qty_text: qtyText(g.targetQty),
      commission: numOf(g.commission),
    }));
  }
}

@Injectable()
export class SalesmanCommSchemeRowsProvider implements PrintDataProvider {
  readonly code = 'sales.salesman_comm_scheme.rows';
  readonly label = 'Salesman Commission Scheme — targets and slabs';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommSchemePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { rows, groups, basedOn, manualGroup } = await this.source.data(request);
    const groupNames = new Map(groups.map((g) => [g.slno, g.name]));
    return rows.slice(0, request.rowLimit).map((r) => {
      const isBaseUnit = basedOn !== 'ITEM' && r.targetType === 'QTY';
      return {
        sl_no: r.slno,
        group: r.groupSlno === null ? null : (groupNames.get(r.groupSlno) ?? null),
        target: r.targetName ?? BASED_ON_WORD.ALL,
        unit: r.unitName ?? (isBaseUnit ? 'base unit' : null),
        start: manualGroup ? null : numOf(r.from),
        start_text: manualGroup ? null : qtyText(r.from),
        end: numOf(r.to),
        end_text: manualGroup ? null : r.to === null ? 'no limit' : qtyText(r.to),
        target_type: r.targetType ? TARGET_TYPE_WORD[r.targetType] : null,
        commission: manualGroup ? null : numOf(r.commission),
        commission_type: commissionTypeText(r),
      };
    });
  }
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const SALESMAN_COMM_SCHEME_PRINT_PROVIDERS = [
  SalesmanCommSchemeHeadProvider,
  SalesmanCommSchemeSalesmenProvider,
  SalesmanCommSchemeGroupsProvider,
  SalesmanCommSchemeRowsProvider,
] as const;
