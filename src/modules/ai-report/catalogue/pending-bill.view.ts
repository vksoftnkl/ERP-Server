import {
  billsWith,
  SUNDRY_CREDITORS_GROUP_ID,
  SUNDRY_DEBTORS_GROUP_ID,
  type SqlScope,
} from '../../reports/party-outstanding/party-outstanding.sql';
import { parseBuckets } from '../../reports/party-outstanding/party-outstanding.ageing';
import type { OutstandingSide } from '../../reports/party-outstanding/types/party-outstanding.types';
import type { AiView } from './catalogue.types';
import { renderSql, slot } from './sql-render';

/**
 * pending_bill — the bills pending TODAY, by Party Outstanding's own rules (plan §10 risk 4):
 * the report's grp / pty / cand / sums / bill / ob / o CTEs (party-outstanding.sql.ts,
 * `billsWith`) are rendered with D = today, every branch of the company, the side's default
 * group (rootRole), on-account rows included — the screen's defaults.
 *
 * Each side runs in its own sub-select (the CTE names repeat). A party on both sides (a
 * customer that is also a supplier) brings each of its bills to both: owed on the bill's own
 * side, on-account on the other. One row per bill is kept — the owed one when there is one —
 * so SUM never counts a bill twice. Branch scope ($2) is applied outside the builder, which
 * takes one branch or all.
 */
const ROOT_GROUP_SQL = (pinned: string, name: string): string => `
  SELECT COALESCE((
    SELECT g.acc_group_id FROM accounts.acc_group_master g
     WHERE g.acc_group_is_deleted = false
       AND (g.acc_group_company_id IS NULL OR g.acc_group_company_id = $1::uuid)
       AND (g.acc_group_id = '${pinned}'::uuid OR lower(btrim(g.acc_group_name)) = '${name}')
     ORDER BY (g.acc_group_id = '${pinned}'::uuid) DESC, g.acc_group_company_id NULLS LAST
     LIMIT 1), '00000000-0000-0000-0000-000000000000'::uuid)`;

const SLOTS = {
  [slot('company')]: '$1::uuid',
  [slot('today')]: '$3::date',
  [slot('fy')]: `
    SELECT btrim(fy.fy_year_name) FROM public.fiscal_years fy
     WHERE fy.comp_id = $1::uuid AND fy.is_deleted = false
       AND $3::date BETWEEN fy.fy_begin_date AND fy.fy_end_date
     ORDER BY fy.fy_begin_date DESC
     LIMIT 1`,
  [slot('root-RECEIVABLE')]: ROOT_GROUP_SQL(SUNDRY_DEBTORS_GROUP_ID, 'sundry debtors'),
  [slot('root-PAYABLE')]: ROOT_GROUP_SQL(SUNDRY_CREDITORS_GROUP_ID, 'sundry creditors'),
};

/** Party Outstanding's scope for today, all branches, the side's default group (resolveScope's defaults). */
export function pendingBillScope(side: OutstandingSide): SqlScope {
  const receivable = side === 'RECEIVABLE';
  return {
    companyId: slot('company'),
    asOn: slot('today'),
    today: slot('today'),
    fyName: slot('fy'),
    branchId: null,
    side,
    owedSide: receivable ? 'DR' : 'CR',
    traType: receivable ? 'R' : 'P',
    group: { groupId: slot(`root-${side}`), rootRole: true },
    areaId: null,
    salesmanId: null,
    collectionDay: null,
    partyId: null,
    ageBy: 'BILL_DATE',
    edges: parseBuckets(null) ?? [30, 60, 90, 180],
    includeOnAccount: true,
    onlyOverdue: false,
    minDueDays: null,
    maxDueDays: null,
    deductPdc: false,
    hideZero: true,
  };
}

function sideSql(side: OutstandingSide): string {
  return `(${renderSql(billsWith(pendingBillScope(side), true), SLOTS)}
    SELECT '${side}'::text AS side, o.abl_id, o.abl_acc_year, o.party_id, o.abl_branch_id,
           o.abl_bill_type, o.abl_src_doc_type, o.doc_refno, o.abl_doc_date, o.due_eff,
           o.age_days, o.overdue_days, o.bill_amount, o.pending, o.is_owed, o.signed
      FROM o)`;
}

let cached: string | null = null;

function buildSql(): string {
  return `
SELECT x.side,
       CASE WHEN x.side = 'RECEIVABLE' THEN x.signed ELSE -x.signed END AS signed_value,
       CASE WHEN c.cus_id IS NOT NULL AND sp.sup_id IS NOT NULL THEN 'BOTH'
            WHEN sp.sup_id IS NOT NULL THEN 'SUPPLIER'
            WHEN c.cus_id IS NOT NULL THEN 'CUSTOMER'
            ELSE 'OTHER' END::text AS party_kind,
       l.led_name::text AS party_name,
       x.party_id,
       br.br_name::text AS branch_name,
       am.arm_name::text AS area_name,
       (CASE x.abl_src_doc_type
          WHEN 'SALE_BILL' THEN 'SALE BILL'
          WHEN 'SALE_RETURN' THEN 'SALE RETURN'
          WHEN 'PURCHASE_BILL' THEN 'PURCHASE BILL'
          WHEN 'GRN' THEN 'GOODS RECEIPT'
          WHEN 'PURCHASE_RETURN' THEN 'PURCHASE RETURN'
          WHEN 'RECEIPT_ADVANCE' THEN 'ADVANCE'
          WHEN 'SALES_ORDER' THEN 'ORDER ADVANCE'
          WHEN 'OPENING_BALANCE' THEN 'OPENING'
          ELSE CASE WHEN x.abl_bill_type = 'JOURNAL' THEN 'JOURNAL'
                    ELSE replace(COALESCE(x.abl_src_doc_type, x.abl_bill_type), '_', ' ') END
        END)::text AS doc_type,
       x.doc_refno::text AS doc_no,
       x.abl_doc_date AS doc_date,
       x.due_eff AS due_date,
       x.age_days::int AS days_old,
       x.overdue_days::int AS days_overdue,
       x.bill_amount AS bill_value,
       x.pending AS pending_value,
       (NOT x.is_owed) AS is_on_account
  FROM (
    SELECT DISTINCT ON (u.abl_id, u.abl_acc_year) u.*
      FROM (${sideSql('RECEIVABLE')}
            UNION ALL
            ${sideSql('PAYABLE')}) u
     ORDER BY u.abl_id, u.abl_acc_year, u.is_owed DESC, u.side
  ) x
  JOIN public.branch_master br ON br.br_id = x.abl_branch_id
  JOIN accounts.acc_ledger_master l ON l.led_id = x.party_id
  LEFT JOIN sales.customers c ON c.cus_id = x.party_id AND c.cus_is_deleted = false
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = x.party_id AND sp.sup_is_deleted = false
  LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
 WHERE x.abl_branch_id = ANY ($2::uuid[])`;
}

export const PENDING_BILL_VIEW: AiView = {
  name: 'pending_bill',
  title: 'Pending bills (dues)',
  grain: 'one row per bill still pending today, by the Party Outstanding rules',
  description:
    'Today only: dues on another date are on the Party Outstanding screen. RECEIVABLE = the party ' +
    'owes us, PAYABLE = we owe the party. Advances and other on-account money are rows with ' +
    'is_on_account true; leave them out for "dues" unless the user asks for the net. SUM(signed_value) ' +
    'per party is what the party owes us after everything (minus = we owe them). Pick dues by side ' +
    'only: "customers" who owe us = side RECEIVABLE, "suppliers" we owe = side PAYABLE. Never filter ' +
    'party_kind for dues: ledgers that are not set up as a customer or supplier (party_kind OTHER, ' +
    'e.g. opening dues and advances) owe and are owed too, and the Party Outstanding screen counts them.',
  columns: [
    {
      name: 'side',
      type: 'text',
      meaning: "'RECEIVABLE' (they owe us) or 'PAYABLE' (we owe them)",
    },
    {
      name: 'signed_value',
      type: 'numeric',
      meaning: 'pending value toward us: plus = they owe us, minus = we owe them',
    },
    {
      name: 'party_kind',
      type: 'text',
      meaning:
        "'CUSTOMER', 'SUPPLIER', 'BOTH' or 'OTHER': the cards the ledger has; only when the user asks by that (never to pick dues: use side)",
    },
    { name: 'party_name', type: 'text', meaning: 'party (ledger) name' },
    { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
    { name: 'branch_name', type: 'text', meaning: 'branch of the bill' },
    { name: 'area_name', type: 'text', meaning: "customer's area (NULL for suppliers)" },
    {
      name: 'doc_type',
      type: 'text',
      meaning:
        "'SALE BILL', 'SALE RETURN', 'PURCHASE BILL', 'GOODS RECEIPT', 'PURCHASE RETURN', 'ADVANCE', " +
        "'ORDER ADVANCE', 'OPENING', 'JOURNAL' and other voucher kinds",
    },
    { name: 'doc_no', type: 'text', meaning: 'bill number' },
    { name: 'doc_date', type: 'date', meaning: 'bill date' },
    { name: 'due_date', type: 'date', meaning: 'due date, or bill date + credit days' },
    { name: 'days_old', type: 'integer', meaning: 'days since the bill date' },
    {
      name: 'days_overdue',
      type: 'integer',
      meaning: 'days past the due date and grace days (0 when not due or on-account)',
    },
    { name: 'bill_value', type: 'numeric', meaning: 'bill amount' },
    {
      name: 'pending_value',
      type: 'numeric',
      meaning: 'amount still pending on the bill (always plus)',
    },
    {
      name: 'is_on_account',
      type: 'boolean',
      meaning: 'true for money held on account (advance, excess paid), not a due',
    },
  ],
  sql: () => (cached ??= buildSql()),
};
