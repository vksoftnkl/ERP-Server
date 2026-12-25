import type { AskAnswer, AskAnswerColumn } from '../ai-answer.schema';
import { fyStartYear, type ReadyPeriod } from './question-reader';

/**
 * The ready-made reports of Ask NexERP on Ollama (plan-ask-nexerp-ollama-2026-12-24 §4). The local
 * AI names one of them; the SQL is ours, over the same catalogue views the Claude engine uses, and
 * goes through the same guard, read-only login and row cap.
 *
 * Relative periods stay relative in the SQL (current_date), so a saved report moves with the day.
 */

export const READY_REPORT_IDS = [
  'sales_total',
  'sales_by_month',
  'sales_by_area',
  'top_items',
  'top_customers',
  'sales_returns',
  'stopped_customers',
  'purchase_total',
  'top_suppliers',
  'stock_value',
  'negative_stock',
  'below_reorder',
  'customer_dues',
  'supplier_dues',
  'receipts_total',
  'payments_total',
  'money_by_mode',
  'customer_count',
  'supplier_count',
] as const;
export type ReadyReportId = (typeof READY_REPORT_IDS)[number];

/** The options one report runs with, after the server has checked them. */
export interface ReadyOptions {
  period: ReadyPeriod | null;
  branches: readonly string[];
  top: number | null;
  olderThanDays: number | null;
  payType: 'CASH' | 'CREDIT' | null;
  rank: 'qty' | 'bills' | null;
  chart: 'bar' | 'line' | null;
  todayIso: string;
}

export interface ReadyReport {
  /** What the AI reads to choose it. */
  about: string;
  /** What the user reads in a refusal. */
  name: string;
  /** period: asked for when missing; now: today's position only; months: compares months. */
  time: 'period' | 'now' | 'months';
  branch: boolean;
  top: boolean;
  olderThan?: boolean;
  payType?: boolean;
  build(o: ReadyOptions): AskAnswer;
}

// ─── pieces ──────────────────────────────────────────────────────────────────

const quote = (text: string): string => `'${text.replace(/'/g, "''")}'`;
const pad = (n: number): string => String(n).padStart(2, '0');
const iso = (d: Date): string => d.toISOString().slice(0, 10);
const day = (text: string): string => text.split('-').reverse().join('/');
const FY_START = "make_date(extract(year FROM current_date - interval '3 months')::integer, 4, 1)";
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The WHERE piece of a period on a date column. */
export function periodSql(col: string, p: ReadyPeriod): string {
  switch (p.kind) {
    case 'today':
      return `${col} = current_date`;
    case 'yesterday':
      return `${col} = current_date - 1`;
    case 'this_week':
      return `${col} >= date_trunc('week', current_date)::date AND ${col} <= current_date`;
    case 'last_week':
      return `${col} >= date_trunc('week', current_date)::date - 7 AND ${col} < date_trunc('week', current_date)::date`;
    case 'this_month':
      return `${col} >= date_trunc('month', current_date)::date AND ${col} <= current_date`;
    case 'last_month':
      return `${col} >= (date_trunc('month', current_date) - interval '1 month')::date AND ${col} < date_trunc('month', current_date)::date`;
    case 'last_days':
      return `${col} > current_date - ${p.days} AND ${col} <= current_date`;
    case 'fy':
      return p.current
        ? `${col} >= ${FY_START} AND ${col} <= current_date`
        : `${col} BETWEEN DATE '${p.startYear}-04-01' AND DATE '${p.startYear + 1}-03-31'`;
    case 'month': {
      const last = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
      return `${col} BETWEEN DATE '${p.year}-${pad(p.month)}-01' AND DATE '${p.year}-${pad(p.month)}-${last}'`;
    }
  }
}

/** The period in words, with its dates as of the day of the question. */
export function periodText(p: ReadyPeriod, todayIso: string): string {
  const t = new Date(`${todayIso}T00:00:00Z`);
  const plus = (n: number): string => iso(new Date(t.getTime() + n * 86_400_000));
  const span = (from: string, to: string): string => `${day(from)} – ${day(to)}`;
  const monthStart = `${todayIso.slice(0, 7)}-01`;
  const monday = -((t.getUTCDay() + 6) % 7);
  switch (p.kind) {
    case 'today':
      return `today (${day(todayIso)})`;
    case 'yesterday':
      return `yesterday (${day(plus(-1))})`;
    case 'this_week':
      return `this week (${span(plus(monday), todayIso)})`;
    case 'last_week':
      return `last week (${span(plus(monday - 7), plus(monday - 1))})`;
    case 'this_month':
      return `this month (${span(monthStart, todayIso)})`;
    case 'last_month': {
      const end = new Date(new Date(`${monthStart}T00:00:00Z`).getTime() - 86_400_000);
      return `last month (${span(`${iso(end).slice(0, 7)}-01`, iso(end))})`;
    }
    case 'last_days':
      return `last ${p.days} days (${span(plus(1 - p.days), todayIso)})`;
    case 'fy':
      return p.current
        ? `this financial year (${span(`${fyStartYear(todayIso)}-04-01`, todayIso)})`
        : `financial year ${p.startYear}-${p.startYear + 1}`;
    case 'month':
      return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
  }
}

function where(o: ReadyOptions, dateCol: string | null, ...more: Array<string | false>): string {
  const parts = [
    ...(dateCol && o.period ? [periodSql(dateCol, o.period)] : []),
    ...more.filter((m): m is string => Boolean(m)),
    ...(o.branches.length ? [`branch_name IN (${o.branches.map(quote).join(', ')})`] : []),
  ];
  return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
}

const branchText = (o: ReadyOptions): string =>
  o.branches.length ? o.branches.join(', ') : 'all branches';
/** "… — last month (…) · all branches" */
const titled = (name: string, o: ReadyOptions): string =>
  `${name} — ${o.period ? periodText(o.period, o.todayIso) : 'now'} · ${branchText(o)}`;

type ColumnSpec = [
  field: string,
  header: string,
  type: AskAnswerColumn['type'],
  total?: 'sum' | undefined,
];
function columns(specs: readonly ColumnSpec[]): AskAnswerColumn[] {
  return specs.map(([field, header, type, total]) => ({
    field,
    header,
    type,
    align: type === 'text' ? 'left' : type === 'date' || type === 'datetime' ? 'center' : 'right',
    total: total ?? 'none',
  }));
}

function answer(
  o: ReadyOptions,
  a: {
    title: string;
    counts: string;
    sql: string;
    cols: readonly ColumnSpec[];
    chart?: [AskAnswer['chart']['type'], string, string];
  },
): AskAnswer {
  const chart = a.chart ?? ['none', '', ''];
  return {
    kind: 'ANSWER',
    title: a.title,
    counts: `${a.counts} · ${branchText(o)}`,
    sql: a.sql,
    columns: columns(a.cols),
    chart: {
      type: chart[0] === 'none' ? 'none' : (o.chart ?? chart[0]),
      labelField: chart[1],
      valueField: chart[2],
    },
    reply: '',
  };
}

const NET = 'net value after discount, before GST · returns taken off';
const limitOf = (o: ReadyOptions, fallback: number | null): string => {
  const n = o.top ?? fallback;
  return n === null ? '' : ` LIMIT ${n}`;
};

function dues(side: 'RECEIVABLE' | 'PAYABLE') {
  const who = side === 'RECEIVABLE' ? 'Customer' : 'Supplier';
  return (o: ReadyOptions): AskAnswer => {
    const older = o.olderThanDays;
    return answer(o, {
      title: titled(
        `${o.top ? `Top ${o.top} ` : ''}${who} dues${older === null ? '' : ` older than ${older} days`}`,
        o,
      ),
      counts:
        `bills pending today that ${side === 'RECEIVABLE' ? 'they owe us' : 'we owe them'}` +
        `${older === null ? '' : `, more than ${older} days from the bill date`} · advances left out · ranked by amount pending`,
      sql:
        'SELECT party_name, count(*) AS bills, round(sum(pending_value), 2) AS pending, ' +
        'round(COALESCE(sum(pending_value) FILTER (WHERE days_overdue > 0), 0), 2) AS overdue, max(days_old) AS oldest_days ' +
        `FROM pending_bill${where(o, null, `side = '${side}'`, 'NOT is_on_account', older !== null && `days_old > ${older}`)} ` +
        `GROUP BY party_name ORDER BY pending DESC, party_name${limitOf(o, null)}`,
      cols: [
        ['party_name', who, 'text'],
        ['bills', 'Bills', 'count', 'sum'],
        ['pending', 'Pending', 'money', 'sum'],
        ['overdue', 'Overdue', 'money', 'sum'],
        ['oldest_days', 'Oldest (days)', 'count'],
      ],
      chart: ['hbar', 'party_name', 'pending'],
    });
  };
}

function partyCount(kind: 'CUSTOMER' | 'SUPPLIER', field: 'area_name' | 'state_name') {
  const what = kind === 'CUSTOMER' ? 'Customers' : 'Suppliers';
  const by = field === 'area_name' ? 'area' : 'state';
  return (o: ReadyOptions): AskAnswer =>
    answer(o, {
      title: `${what} by ${by} — now`,
      counts: `every ${kind.toLowerCase()} card, active or not`,
      sql:
        `SELECT COALESCE(NULLIF(btrim(${field}), ''), '(not set)') AS ${field}, count(*) AS parties, ` +
        'count(*) FILTER (WHERE is_active) AS active_parties ' +
        `FROM party WHERE party_kind IN ('${kind}', 'BOTH') ` +
        `GROUP BY COALESCE(NULLIF(btrim(${field}), ''), '(not set)') ORDER BY parties DESC, ${field}${limitOf(o, null)}`,
      cols: [
        [field, by === 'area' ? 'Area' : 'State', 'text'],
        ['parties', what, 'count', 'sum'],
        ['active_parties', 'Active', 'count', 'sum'],
      ],
      chart: ['hbar', field, 'parties'],
    });
}

function vouchers(kind: 'RECEIPT' | 'PAYMENT') {
  const receipt = kind === 'RECEIPT';
  return (o: ReadyOptions): AskAnswer =>
    answer(o, {
      title: titled(receipt ? 'Receipts by party' : 'Payments by party', o),
      counts:
        `posted ${kind.toLowerCase()} vouchers · post-dated cheques in their own column · vouchers with no single party are one row` +
        (receipt
          ? ' · money taken at the counter on sale bills is not here (ask cash, card, UPI)'
          : ''),
      sql:
        "SELECT COALESCE(party_name, '(no single party)') AS party_name, count(*) AS vouchers, " +
        'round(sum(amount), 2) AS amount, round(sum(COALESCE(post_dated_amount, 0)), 2) AS post_dated ' +
        `FROM receipt_payment${where(o, 'voucher_date', `kind = '${kind}'`)} ` +
        `GROUP BY COALESCE(party_name, '(no single party)') ORDER BY amount DESC, party_name${limitOf(o, null)}`,
      cols: [
        ['party_name', receipt ? 'Received from' : 'Paid to', 'text'],
        ['vouchers', 'Vouchers', 'count', 'sum'],
        ['amount', receipt ? 'Received' : 'Paid', 'money', 'sum'],
        ['post_dated', 'Post-dated cheques', 'money', 'sum'],
      ],
      chart: ['hbar', 'party_name', 'amount'],
    });
}

// ─── the reports ─────────────────────────────────────────────────────────────

export const READY_REPORTS: Readonly<Record<ReadyReportId, ReadyReport>> = {
  sales_total: {
    about: 'total sales, how much we sold, how many sale bills, for a period (branch by branch)',
    name: 'total sales and number of bills',
    time: 'period',
    branch: true,
    top: false,
    payType: true,
    build: (o) => {
      const kind =
        o.payType === 'CREDIT' ? 'Credit sales' : o.payType === 'CASH' ? 'Cash sales' : 'Sales';
      return answer(o, {
        title: titled(kind, o),
        counts: o.payType
          ? `posted ${o.payType.toLowerCase()} sale bills · net value after discount, before GST · returns NOT taken off`
          : `posted sale bills and returns · ${NET}`,
        sql:
          "SELECT branch_name, count(*) FILTER (WHERE doc_kind = 'BILL') AS bills, round(sum(taxable_value), 2) AS net_sales, " +
          'round(sum(tax_value), 2) AS gst, round(sum(net_value), 2) AS total_with_gst ' +
          `FROM sales_bill${where(o, 'doc_date', o.payType !== null && `doc_kind = 'BILL' AND pay_type = '${o.payType}'`)} ` +
          'GROUP BY branch_name ORDER BY net_sales DESC, branch_name',
        cols: [
          ['branch_name', 'Branch', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_sales', 'Net sales', 'money', 'sum'],
          ['gst', 'GST', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['bar', 'branch_name', 'net_sales'],
      });
    },
  },
  sales_by_month: {
    about: 'compare sales between months, this month against last month, sales month by month',
    name: 'sales month by month',
    time: 'months',
    branch: true,
    top: false,
    build: (o) => {
      const p = o.period;
      const wanted =
        p?.kind === 'fy'
          ? periodSql('doc_date', p)
          : "doc_date >= (date_trunc('month', current_date) - interval '1 month')::date AND doc_date <= current_date";
      const text = p?.kind === 'fy' ? periodText(p, o.todayIso) : 'this month and last month';
      return answer(o, {
        title: `Sales month by month — ${text} · ${branchText(o)}`,
        counts: `posted sale bills and returns · ${NET}`,
        sql:
          "SELECT to_char(date_trunc('month', doc_date), 'Mon YYYY') AS month, count(*) FILTER (WHERE doc_kind = 'BILL') AS bills, " +
          'round(sum(taxable_value), 2) AS net_sales, round(sum(net_value), 2) AS total_with_gst ' +
          `FROM sales_bill${where({ ...o, period: null }, null, wanted)} ` +
          "GROUP BY date_trunc('month', doc_date) ORDER BY date_trunc('month', doc_date)",
        cols: [
          ['month', 'Month', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_sales', 'Net sales', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['bar', 'month', 'net_sales'],
      });
    },
  },
  sales_by_area: {
    about: 'sales split by customer area',
    name: 'sales by area',
    time: 'period',
    branch: true,
    top: true,
    build: (o) =>
      answer(o, {
        title: titled(o.top ? `Top ${o.top} areas by sales` : 'Sales by area', o),
        counts: `posted sale bills and returns by the customer's area · ${NET}`,
        sql:
          "SELECT COALESCE(NULLIF(btrim(area_name), ''), '(no area)') AS area_name, count(*) FILTER (WHERE doc_kind = 'BILL') AS bills, " +
          'round(sum(taxable_value), 2) AS net_sales, round(sum(net_value), 2) AS total_with_gst ' +
          `FROM sales_bill${where(o, 'doc_date')} ` +
          `GROUP BY COALESCE(NULLIF(btrim(area_name), ''), '(no area)') ORDER BY net_sales DESC, area_name${limitOf(o, null)}`,
        cols: [
          ['area_name', 'Area', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_sales', 'Net sales', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['hbar', 'area_name', 'net_sales'],
      }),
  },
  top_items: {
    about:
      'items ranked by what was sold, best selling items, which items sold most, sales item by item',
    name: 'top items sold',
    time: 'period',
    branch: true,
    top: true,
    build: (o) => {
      const byQty = o.rank === 'qty';
      return answer(o, {
        title: titled(`Top ${o.top ?? 10} items sold`, o),
        counts: `posted sale bills and returns · ${NET} · ranked by ${byQty ? 'quantity in the base unit, free quantity included' : 'value'}`,
        sql:
          'SELECT item_name, base_unit_name, round(sum(qty_base), 3) AS qty, round(sum(taxable_value), 2) AS value ' +
          `FROM sales_line${where(o, 'doc_date')} ` +
          `GROUP BY item_id, item_name, base_unit_name ORDER BY ${byQty ? 'qty' : 'value'} DESC, item_name${limitOf(o, 10)}`,
        cols: [
          ['item_name', 'Item', 'text'],
          ['base_unit_name', 'Unit', 'text'],
          ['qty', 'Qty', 'qty'],
          ['value', 'Value', 'money', 'sum'],
        ],
        chart: ['hbar', 'item_name', byQty ? 'qty' : 'value'],
      });
    },
  },
  top_customers: {
    about: 'customers ranked by how much they bought or by their number of bills, best customers',
    name: 'top customers',
    time: 'period',
    branch: true,
    top: true,
    build: (o) => {
      const byBills = o.rank === 'bills';
      return answer(o, {
        title: titled(`Top ${o.top ?? 10} customers`, o),
        counts: `posted sale bills and returns by the name on the bill · ${NET} · ranked by ${byBills ? 'number of bills' : 'value'}`,
        sql:
          "SELECT customer_name, count(*) FILTER (WHERE doc_kind = 'BILL') AS bills, round(sum(taxable_value), 2) AS net_sales, " +
          'round(sum(net_value), 2) AS total_with_gst, max(doc_date) AS last_date ' +
          `FROM sales_bill${where(o, 'doc_date')} ` +
          `GROUP BY customer_name ORDER BY ${byBills ? 'bills DESC, net_sales' : 'net_sales'} DESC, customer_name${limitOf(o, 10)}`,
        cols: [
          ['customer_name', 'Customer', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_sales', 'Net sales', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
          ['last_date', 'Last date', 'date'],
        ],
        chart: ['hbar', 'customer_name', byBills ? 'bills' : 'net_sales'],
      });
    },
  },
  sales_returns: {
    about: 'sale returns: goods customers returned, how many returns and their value',
    name: 'sale returns',
    time: 'period',
    branch: true,
    top: false,
    build: (o) =>
      answer(o, {
        title: titled('Sale returns', o),
        counts: 'posted sale returns · value after discount, before GST',
        sql:
          'SELECT branch_name, count(*) AS returns, round(-sum(taxable_value), 2) AS return_value, round(-sum(net_value), 2) AS total_with_gst ' +
          `FROM sales_bill${where(o, 'doc_date', "doc_kind = 'RETURN'")} GROUP BY branch_name ORDER BY return_value DESC, branch_name`,
        cols: [
          ['branch_name', 'Branch', 'text'],
          ['returns', 'Returns', 'count', 'sum'],
          ['return_value', 'Return value', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['bar', 'branch_name', 'return_value'],
      }),
  },
  stopped_customers: {
    about: 'customers who stopped buying from us',
    name: 'customers who stopped buying',
    time: 'now',
    branch: true,
    top: true,
    build: (o) =>
      answer(o, {
        title: `Customers who stopped buying — no bill in the last 30 days · ${branchText(o)}`,
        counts:
          'customers with posted sale bills in the 90 days before the last 30 days and none since · ranked by what they bought then',
        sql:
          'WITH recent AS (SELECT party_id, max(doc_date) AS last_bill_date, round(sum(taxable_value), 2) AS value_before ' +
          `FROM sales_bill${where(o, null, "doc_kind = 'BILL'", 'doc_date > current_date - 120')} GROUP BY party_id) ` +
          'SELECT p.party_name, p.phone, p.area_name, r.last_bill_date, current_date - r.last_bill_date AS days_since, r.value_before ' +
          'FROM recent r JOIN party p ON p.party_id = r.party_id WHERE r.last_bill_date <= current_date - 30 ' +
          `ORDER BY r.value_before DESC, p.party_name${limitOf(o, null)}`,
        cols: [
          ['party_name', 'Customer', 'text'],
          ['phone', 'Phone', 'text'],
          ['area_name', 'Area', 'text'],
          ['last_bill_date', 'Last bill', 'date'],
          ['days_since', 'Days since', 'count'],
          ['value_before', 'Bought before', 'money', 'sum'],
        ],
      }),
  },
  purchase_total: {
    about: 'total purchases, how much we bought, how many purchase bills, for a period',
    name: 'total purchases',
    time: 'period',
    branch: true,
    top: false,
    build: (o) =>
      answer(o, {
        title: titled('Purchases', o),
        counts:
          'posted purchase bills and purchase returns · net value after discount, before GST · returns taken off',
        sql:
          "SELECT branch_name, count(DISTINCT concat(acc_year, '/', doc_no)) FILTER (WHERE doc_kind = 'PURCHASE') AS bills, " +
          'round(sum(taxable_value), 2) AS net_purchase, round(sum(tax_value), 2) AS gst, round(sum(net_value), 2) AS total_with_gst ' +
          `FROM purchase_line${where(o, 'doc_date')} GROUP BY branch_name ORDER BY net_purchase DESC, branch_name`,
        cols: [
          ['branch_name', 'Branch', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_purchase', 'Net purchase', 'money', 'sum'],
          ['gst', 'GST', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['bar', 'branch_name', 'net_purchase'],
      }),
  },
  top_suppliers: {
    about: 'suppliers ranked by how much we bought from them',
    name: 'top suppliers',
    time: 'period',
    branch: true,
    top: true,
    build: (o) =>
      answer(o, {
        title: titled(`Top ${o.top ?? 10} suppliers`, o),
        counts:
          'posted purchase bills and purchase returns · net value after discount, before GST · returns taken off · ranked by value',
        sql:
          "SELECT supplier_name, count(DISTINCT concat(acc_year, '/', branch_name, '/', doc_no)) FILTER (WHERE doc_kind = 'PURCHASE') AS bills, " +
          'round(sum(taxable_value), 2) AS net_purchase, round(sum(net_value), 2) AS total_with_gst ' +
          `FROM purchase_line${where(o, 'doc_date')} GROUP BY supplier_name ORDER BY net_purchase DESC, supplier_name${limitOf(o, 10)}`,
        cols: [
          ['supplier_name', 'Supplier', 'text'],
          ['bills', 'Bills', 'count', 'sum'],
          ['net_purchase', 'Net purchase', 'money', 'sum'],
          ['total_with_gst', 'Total with GST', 'money', 'sum'],
        ],
        chart: ['hbar', 'supplier_name', 'net_purchase'],
      }),
  },
  stock_value: {
    about: 'value of the stock now, in total or by item group',
    name: 'stock value by item group',
    time: 'now',
    branch: true,
    top: false,
    build: (o) =>
      answer(o, {
        title: titled('Stock value by item group', o),
        counts:
          'stock on hand now at cost without tax · all stock includes damaged, expired and quarantine',
        sql:
          "SELECT COALESCE(group_name, '(no group)') AS group_name, count(DISTINCT item_id) FILTER (WHERE qty_on_hand <> 0) AS items, " +
          "round(COALESCE(sum(stock_value) FILTER (WHERE bucket = 'SALEABLE'), 0), 2) AS saleable_value, round(COALESCE(sum(stock_value), 0), 2) AS stock_value " +
          `FROM stock_now${where(o, null)} GROUP BY COALESCE(group_name, '(no group)') ORDER BY stock_value DESC, group_name`,
        cols: [
          ['group_name', 'Item group', 'text'],
          ['items', 'Items', 'count', 'sum'],
          ['saleable_value', 'Sellable stock', 'money', 'sum'],
          ['stock_value', 'All stock', 'money', 'sum'],
        ],
        chart: ['hbar', 'group_name', 'stock_value'],
      }),
  },
  negative_stock: {
    about: 'items with negative (minus) stock, stock below zero',
    name: 'items with negative stock',
    time: 'now',
    branch: true,
    top: true,
    build: (o) =>
      answer(o, {
        title: titled('Items with negative stock', o),
        counts: 'stock below zero now, per branch, godown and kind of stock, in the base unit',
        sql:
          'SELECT branch_name, godown_name, bucket, item_name, base_unit_name, round(sum(qty_on_hand), 3) AS qty_on_hand ' +
          `FROM stock_now${where(o, null)} GROUP BY branch_name, godown_name, bucket, item_id, item_name, base_unit_name ` +
          `HAVING sum(qty_on_hand) < 0 ORDER BY qty_on_hand, item_name${limitOf(o, null)}`,
        cols: [
          ['branch_name', 'Branch', 'text'],
          ['godown_name', 'Godown', 'text'],
          ['bucket', 'Kind', 'text'],
          ['item_name', 'Item', 'text'],
          ['base_unit_name', 'Unit', 'text'],
          ['qty_on_hand', 'In stock', 'qty'],
        ],
      }),
  },
  below_reorder: {
    about: 'items below their reorder level, items to order again, low stock',
    name: 'items below reorder level',
    time: 'now',
    branch: true,
    top: true,
    build: (o) =>
      answer(o, {
        title: titled('Items below reorder level', o),
        counts:
          "sellable stock now, at or below the reorder level · a level set for one godown is compared with that godown's stock · quantity already on order is not counted · in the base unit",
        sql:
          "SELECT branch_name, COALESCE(reorder_godown, 'Whole branch') AS level_for, item_name, base_unit_name, round(sum(qty_on_hand), 3) AS qty_on_hand, round(max(reorder_level), 3) AS reorder_level, " +
          'round(max(reorder_level) - sum(qty_on_hand), 3) AS shortfall ' +
          `FROM stock_now${where(o, null, "bucket = 'SALEABLE'", 'reorder_level IS NOT NULL')} GROUP BY branch_name, reorder_godown, item_id, item_name, base_unit_name ` +
          `HAVING sum(qty_on_hand) <= max(reorder_level) ORDER BY branch_name, item_name, level_for${limitOf(o, null)}`,
        cols: [
          ['branch_name', 'Branch', 'text'],
          ['level_for', 'Level set for', 'text'],
          ['item_name', 'Item', 'text'],
          ['base_unit_name', 'Unit', 'text'],
          ['qty_on_hand', 'In stock', 'qty'],
          ['reorder_level', 'Reorder level', 'qty'],
          ['shortfall', 'Short by', 'qty'],
        ],
      }),
  },
  customer_dues: {
    about:
      'money customers still owe us now: dues, pending, outstanding, baaki, total or per customer',
    name: 'customer dues',
    time: 'now',
    branch: true,
    top: true,
    olderThan: true,
    build: dues('RECEIVABLE'),
  },
  supplier_dues: {
    about:
      'money we still owe suppliers now: supplier dues, what we have to pay, total or per supplier',
    name: 'supplier dues',
    time: 'now',
    branch: true,
    top: true,
    olderThan: true,
    build: dues('PAYABLE'),
  },
  receipts_total: {
    about: 'receipt vouchers: money received from parties in a period',
    name: 'receipts',
    time: 'period',
    branch: true,
    top: true,
    build: vouchers('RECEIPT'),
  },
  payments_total: {
    about: 'payment vouchers: money we paid to suppliers or others in a period',
    name: 'payments',
    time: 'period',
    branch: true,
    top: true,
    build: vouchers('PAYMENT'),
  },
  money_by_mode: {
    about: 'money collected in cash, card, UPI or bank, for a period',
    name: 'money by cash, card, UPI',
    time: 'period',
    branch: true,
    top: false,
    build: (o) =>
      answer(o, {
        title: titled('Money by mode', o),
        counts:
          'money lines of posted sale bills, sale returns, receipts, payments and order advances · credit sales are not money',
        sql:
          "SELECT mode, count(*) AS lines, round(COALESCE(sum(amount) FILTER (WHERE direction = 'IN'), 0), 2) AS received, " +
          "round(COALESCE(sum(amount) FILTER (WHERE direction = 'OUT'), 0), 2) AS paid_out, round(sum(signed_amount), 2) AS net_amount " +
          `FROM money_by_mode${where(o, 'doc_date')} GROUP BY mode ORDER BY received DESC, mode`,
        cols: [
          ['mode', 'Mode', 'text'],
          ['lines', 'Lines', 'count', 'sum'],
          ['received', 'Received', 'money', 'sum'],
          ['paid_out', 'Paid out', 'money', 'sum'],
          ['net_amount', 'Net', 'money', 'sum'],
        ],
        chart: ['bar', 'mode', 'received'],
      }),
  },
  customer_count: {
    about: 'how many customers we have, by area',
    name: 'number of customers by area',
    time: 'now',
    branch: false,
    top: true,
    build: partyCount('CUSTOMER', 'area_name'),
  },
  supplier_count: {
    about: 'how many suppliers we have, by state',
    name: 'number of suppliers by state',
    time: 'now',
    branch: false,
    top: true,
    build: partyCount('SUPPLIER', 'state_name'),
  },
};
