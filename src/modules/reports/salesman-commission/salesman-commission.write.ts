import { Prisma } from '@prisma/client';
import { type EmpResult, r4 } from './salesman-commission.engine';
import type { LeftOutSum } from './salesman-commission.present';
import type { Db } from './salesman-commission.sql';
import type { ShopRow, Totals } from './types/salesman-commission.types';

export interface Approval {
  companyId: string;
  /** Who approved sits here. */
  branchId: string;
  accYear: string;
  /** YYYY-MM-01 */
  month: string;
  actor: string;
  shopsChecked: boolean;
  shops: ShopRow[];
  leftOut: LeftOutSum[];
  totals: Totals;
  salesmen: EmpResult[];
}

const DOCS_AT_ONCE = 5000;

/** Writes the four tables of an approved month, once. The ids are made by the database (uuidv7) before the rows need them. */
export async function insertApproval(
  db: Db,
  a: Approval,
): Promise<{ monthId: string; approvedOn: Date }> {
  const rules = a.salesmen.flatMap((e) => e.rules);
  const ids = await db.$queryRaw<{ id: string; now: Date }[]>`
    SELECT uuidv7() AS id, now() AS now FROM generate_series(1, ${1 + a.salesmen.length + rules.length}::int)`;
  const next = ids[Symbol.iterator]();
  const newId = (): string => (next.next().value as { id: string }).id;
  const approvedOn = ids[0].now;
  const { companyId, branchId, accYear } = a;

  const monthId = newId();
  await db.salesmanCommMonth.create({
    data: {
      ccmId: monthId,
      ccmCompanyId: companyId,
      ccmBranchId: branchId,
      ccmAccYear: accYear,
      ccmMonth: new Date(`${a.month}T00:00:00Z`),
      ccmStatus: 'APPROVED',
      ccmApprovedOn: approvedOn,
      ccmApprovedBy: a.actor,
      ccmSyncChecked: a.shopsChecked,
      ccmShopState: a.shops as unknown as Prisma.InputJsonValue,
      ccmLeftOut: a.leftOut as unknown as Prisma.InputJsonValue,
      ccmTotalCommission: a.totals.commission,
      ccmTotalPayable: a.totals.payable,
      ccmTotalCarry: a.totals.carry,
      ccmCreatedBy: a.actor,
    },
  });

  const emps = a.salesmen.map((e) => ({ e, id: newId() }));
  await db.salesmanCommMonthEmp.createMany({
    data: emps.map(({ e, id }) => ({
      cmeId: id,
      cmeMonthId: monthId,
      cmeCompanyId: companyId,
      cmeBranchId: branchId,
      cmeAccYear: accYear,
      cmeEmpId: e.empId,
      cmeEmpName: e.name,
      cmeEmpBranchId: e.branchId,
      cmeBillCount: e.billCount,
      cmeSales: e.sales,
      cmeReturns: e.returns,
      cmeEarlier: e.earlier,
      cmeCommission: e.commission,
      cmeBroughtFwd: e.broughtFwd,
      cmePayable: e.payable,
      cmeCarry: e.carry,
      cmeCreatedBy: a.actor,
    })),
  });

  const ruleRows = emps.flatMap(({ e, id }) =>
    e.rules.map((r) => ({ r, empRow: id, id: newId() })),
  );
  await db.salesmanCommMonthRule.createMany({
    data: ruleRows.map(({ r, empRow, id }) => ({
      cmrId: id,
      cmrMonthEmpId: empRow,
      cmrCompanyId: companyId,
      cmrBranchId: branchId,
      cmrAccYear: accYear,
      cmrSchemeId: r.schemeId,
      cmrSchemeName: r.schemeName,
      cmrRuleKind: r.ruleKind,
      cmrTargetId: r.targetId,
      cmrTargetName: r.targetName,
      cmrTargetType: r.targetType,
      cmrUnitName: r.unitName,
      cmrQty: r.qty,
      cmrAmount: r.amount,
      cmrProfit: r.profit,
      cmrSlabFrom: r.slabFrom,
      cmrSlabTo: r.slabTo,
      cmrCommType: r.commType,
      cmrRate: r.rate,
      cmrIsCorrection: r.isCorrection,
      cmrCommission: r.commission,
      cmrCreatedBy: a.actor,
    })),
  });

  // A big month has many thousands: one JSON parameter a batch instead of 22 parameters a row.
  const docs = ruleRows.flatMap(({ r, id }) =>
    r.docs.map((d) => ({
      rule: id,
      emp: r.empId,
      type: d.docType,
      doc: d.docId,
      yr: d.accYear,
      refno: d.refno,
      date: d.date,
      branch: d.branchId,
      rev: d.revision,
      kind: d.kind,
      n: d.salesmenCount,
      value: d.value.toString(),
      qty: r4(d.qty).toString(),
      amount: r4(d.amount).toString(),
      profit: r4(d.profit).toString(),
      no_cost: r4(d.noCost).toString(),
      commission: d.commission.toString(),
      items: d.items ?? [],
    })),
  );
  for (let i = 0; i < docs.length; i += DOCS_AT_ONCE) {
    await db.$executeRaw`
      INSERT INTO sales.salesman_comm_month_doc
             (cmd_month_rule_id, cmd_company_id, cmd_branch_id, cmd_acc_year, cmd_emp_id, cmd_doc_type, cmd_doc_id,
              cmd_doc_acc_year, cmd_doc_refno, cmd_doc_date, cmd_doc_branch_id, cmd_revision, cmd_kind, cmd_salesmen_count,
              cmd_value, cmd_qty, cmd_amount, cmd_profit, cmd_no_cost, cmd_commission, cmd_items, cmd_created_by)
      SELECT x.rule, ${companyId}::uuid, ${branchId}::uuid, ${accYear}::bpchar, x.emp, x.type, x.doc, x.yr, x.refno, x.date,
             x.branch, x.rev, x.kind, x.n, x.value, x.qty, x.amount, x.profit, x.no_cost, x.commission, x.items, ${a.actor}
        FROM jsonb_to_recordset(${JSON.stringify(docs.slice(i, i + DOCS_AT_ONCE))}::jsonb)
             AS x(rule uuid, emp uuid, type text, doc uuid, yr text, refno text, date date, branch uuid, rev int, kind text,
                  n int, value numeric, qty numeric, amount numeric, profit numeric, no_cost numeric, commission numeric, items jsonb)`;
  }
  return { monthId, approvedOn };
}
