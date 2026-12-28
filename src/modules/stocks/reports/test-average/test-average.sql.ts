import { Prisma } from '@prisma/client';
import { testDaysOf, type MeatDayScope } from '../meat-day/meat-day.sql';
import type { MeatDayItem } from '../meat-day/types/meat-day.types';

export interface TestRow {
  date: string;
  inputItemId: string;
  at: Date;
  employee: string | null;
  birds: number;
  liveKg: Prisma.Decimal;
  meatKg: Prisma.Decimal;
  refno: string;
  meats: MeatDayItem[];
}

/** Each test behind the figures of testsSql: the same papers, one by one, oldest first. */
export function testItemsSql(s: MeatDayScope, birds: readonly string[], from: string, to: string): Prisma.Sql {
  const { scope, on, cleaning } = testDaysOf(s, birds, from, to);
  return Prisma.sql`
      SELECT h.scv_doc_date::text AS "date", n.scvn_input_item_id AS "inputItemId", h.scv_doc_datetime AS "at", e.emp_name AS "employee",
             n.scvn_count::int AS "birds", n.scvn_actual_qty AS "liveKg", n.scvn_needed_qty AS "meatKg", h.scv_refno AS "refno",
             (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('itemId', m.item_id, 'name', m.item_name_en)), '[]'::jsonb)
                FROM stock.stock_conversion_item i
                JOIN inventory.item_master m ON m.item_id = i.scvi_item_id
               WHERE i.scvi_conversion_id = h.scv_id AND i.scvi_acc_year = h.scv_acc_year AND NOT i.scvi_is_deleted) AS "meats"
        FROM stock.stock_conversion h
        JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year
         AND n.scvn_count IS NOT NULL AND NOT n.scvn_is_deleted
        /* LEFT: a test may name nobody */
        LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
       WHERE h.scv_company_id = ${scope.companyId}::uuid AND h.scv_branch_id = ${scope.branchId}::uuid AND h.scv_acc_year = ANY(${scope.years}::bpchar[])
         AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted AND h.scv_is_test AND ${on} AND ${cleaning}
       ORDER BY h.scv_doc_datetime, h.scv_id, n.scvn_row_no`;
}
