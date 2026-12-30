import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SalesmanCommissionSummaryDto } from '../../../../reports/salesman-commission/dto/salesman-commission.dto';
import { SalesmanCommissionService } from '../../../../reports/salesman-commission/salesman-commission.service';
import type { ExportPayload } from '../../../../reports/salesman-commission/types/salesman-commission.types';
import type { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
import { refusalText } from './price-list.providers';
import { dmyText, numOf, UUID } from './print-text.utils';

/**
 * Salesman Commission (menu 333, purpose SALESMAN_COMMISSION): the statement of the screen under the Print right. Prompts:
 * month (YYYY-MM-01, required), branch_id and emp_id (blank = all the user may see; the session's branch is not put in, since
 * a statement is of the whole company). Company = the render's docId when it is a uuid, else the session's. cost and profit
 * (also the totals in the heading) are null without the Override right, and so are the counted, slab and rate of a Profit rule.
 */
const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

@Injectable()
export class SalesmanCommissionPrintSource {
  /** The datasets of one render share its context object: the month is worked out once for them. */
  private readonly runs = new WeakMap<object, Promise<ExportPayload>>();

  constructor(private readonly report: SalesmanCommissionService) {}

  data(request: ProviderRequest): Promise<ExportPayload> {
    let run = this.runs.get(request.context);
    if (!run) this.runs.set(request.context, (run = this.load(request)));
    return run;
  }

  private async load({ context, params }: ProviderRequest): Promise<ExportPayload> {
    const dto = plainToInstance(SalesmanCommissionSummaryDto, {
      companyId: context.docId && UUID.test(context.docId) ? context.docId : context.companyId,
      month: text(params.month),
      branchId: text(params.branch_id) ?? null,
      empId: text(params.emp_id) ?? null,
    });
    const problems = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    if (problems.length > 0) {
      const said = problems.flatMap((p) => Object.values(p.constraints ?? {})).join('; ');
      throw new Error(`The print's filters are not what Salesman Commission takes: ${said}`);
    }
    try {
      return await this.report.printData(dto);
    } catch (error) {
      throw new Error(refusalText(error));
    }
  }
}

@Injectable()
export class SalesmanCommissionHeadProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.head';
  readonly label = 'Salesman Commission — heading and totals';
  readonly cardinality = 'one' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow> {
    const d = await this.source.data(request);
    const { totals: t } = d;
    return {
      title: 'SALESMAN COMMISSION',
      company_name: d.companyName,
      branch_name: d.branchName ?? 'All branches',
      month_text: d.label,
      status_text: d.status === 'APPROVED' ? 'APPROVED' : 'NOT APPROVED',
      approved_text: d.approvedOn
        ? `Approved on ${dmyText(d.approvedOn)} by ${d.approvedBy}`
        : null,
      salesmen_text: `${t.salesmen} ${t.salesmen === 1 ? 'salesman' : 'salesmen'}`,
      sales: numOf(t.sales),
      returns: numOf(t.returns),
      earlier: numOf(t.earlier),
      net: numOf(t.net),
      commission: numOf(t.commission),
      brought_forward: numOf(t.broughtForward),
      to_pay: numOf(t.payable),
      next_month: numOf(t.carry),
      // Null while the month is not approved; `entries` 0 = nothing of it is in accounts.
      entries: t.entries ?? null,
      tds: numOf(t.tds),
      owed: numOf(t.owed),
      paid: numOf(t.paid),
      balance: numOf(t.balance),
      cost_total: numOf(d.billTotals?.cost),
      profit_total: numOf(d.billTotals?.profit),
      left_out_text: d.leftOut.map((l) => l.text).join('\n') || null,
      warnings_text: d.warnings.map((w) => w.text).join('\n') || null,
    };
  }
}

@Injectable()
export class SalesmanCommissionSalesmenProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.salesmen';
  readonly label = 'Salesman Commission — one row per salesman';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { salesmen } = await this.source.data(request);
    return salesmen.slice(0, request.rowLimit).map((s, i) => ({
      sl_no: i + 1,
      salesman: s.name,
      branch: s.branchName,
      bills: s.billCount,
      sales: numOf(s.sales),
      returns: numOf(s.returns),
      earlier: numOf(s.earlier),
      net: numOf(s.net),
      commission: numOf(s.commission),
      brought_forward: numOf(s.broughtForward),
      to_pay: numOf(s.payable),
      next_month: numOf(s.carry),
    }));
  }
}

@Injectable()
export class SalesmanCommissionRulesProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.rules';
  readonly label = 'Salesman Commission — how it is worked out';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { rules, salesmen } = await this.source.data(request);
    const names = new Map(salesmen.map((s) => [s.empId, s.name]));
    return rules.slice(0, request.rowLimit).map((r, i) => ({
      sl_no: i + 1,
      emp_id: r.empId, // two salesmen can have one name
      salesman: names.get(r.empId) ?? null,
      scheme: r.schemeName,
      rule: r.ruleText,
      net_sales: numOf(r.netSales),
      counted: numOf(r.counted),
      counted_unit: r.countedUnit ?? null,
      slab: r.slabText ?? null,
      rate: r.rateText ?? null,
      commission: numOf(r.commission),
      cost: numOf(r.cost),
      profit: numOf(r.profit),
    }));
  }
}

@Injectable()
export class SalesmanCommissionBillsProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.bills';
  readonly label = 'Salesman Commission — bills and returns of the salesmen';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { bills } = await this.source.data(request);
    return bills.slice(0, request.rowLimit).map((b, i) => ({
      sl_no: i + 1,
      salesman: b.salesman,
      date: dmyText(b.date),
      bill_no: b.refno,
      branch: b.branchName,
      customer: b.customer,
      what: b.what,
      scheme: b.schemeName,
      rule: b.ruleText,
      value: numOf(b.value),
      salesmen_count: b.salesmenCount,
      share: numOf(b.share),
      qty_share: numOf(b.qtyShare),
      qty_unit: b.qtyUnit,
      commission: numOf(b.commission),
      cost: numOf(b.cost),
      profit: numOf(b.profit),
    }));
  }
}

@Injectable()
export class SalesmanCommissionLeftOutProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.left_out';
  readonly label = 'Salesman Commission — bills and lines left out';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { leftOutRows } = await this.source.data(request);
    return leftOutRows.slice(0, request.rowLimit).map((l, i) => ({
      sl_no: i + 1,
      date: dmyText(l.date),
      bill_no: l.refno,
      branch: l.branchName,
      customer: l.customer,
      item: l.item,
      salesman: l.salesman,
      reason: l.reason,
      value: numOf(l.value),
    }));
  }
}

/** The second small table. No row for a salesman who is not in accounts, so the band is empty until the month is posted. */
@Injectable()
export class SalesmanCommissionAccountsProvider implements PrintDataProvider {
  readonly code = 'reports.salesman_commission.accounts';
  readonly label = 'Salesman Commission — in accounts, one row per entry';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: SalesmanCommissionPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { salesmen } = await this.source.data(request);
    return salesmen
      .filter((s) => s.voucherNo)
      .slice(0, request.rowLimit)
      .map((s, i) => ({
        sl_no: i + 1,
        salesman: s.name,
        branch: s.branchName,
        entry: s.voucherNo ?? null,
        ledger: s.partyLedgerName ?? null,
        owed: numOf(s.owed),
        tds: numOf(s.tds),
        paid: numOf(s.paid),
        balance: numOf(s.balance),
      }));
  }
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const SALESMAN_COMMISSION_PRINT_PROVIDERS = [
  SalesmanCommissionHeadProvider,
  SalesmanCommissionSalesmenProvider,
  SalesmanCommissionRulesProvider,
  SalesmanCommissionBillsProvider,
  SalesmanCommissionLeftOutProvider,
  SalesmanCommissionAccountsProvider,
] as const;
