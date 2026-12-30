import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { picksOf } from './bill-read.charges';
import { layoutProblem } from './bill-read.dto';
import { sheetLayoutProblem } from './bill-read.sheet.dto';
import type { BrSheetLayout } from './bill-read.sheet';
import type { BrChargePick, BrLayout } from './bill-read.types';

/** A printed name this supplier used before, and the item (and unit) it was posted as. */
export interface BrLearnedName { nameNorm: string; itemId: string; uomId: string | null }
/** The supplier's saved layout for a kind of bill. */
export interface BrSavedLayout { id: string; kind: 'PDF' | 'SCAN'; version: number; layout: BrLayout }
/** His saved layout for .xlsx and .csv files. */
export interface BrSavedSheetLayout { id: string; kind: 'XLSX'; version: number; layout: BrSheetLayout }

/**
 * What Read bill has LEARNED (migration 20261223130000_purchase_bill_read): a supplier's printed item names
 * (purchase.pur_supplier_item_name), its saved layouts (purchase.pur_bill_layout) and the company switch purchase.read_bill.
 * Every read is bound to the company it is asked for (psn_company_id / pbl_company_id = companyId): a layout or a learned
 * name of one company is never an answer for another.
 */
@Injectable()
export class BillReadLearnRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Learned names of this supplier in this company, for these normalised names (normaliseBillItemName). Only while their item is one the company can still buy: not switched off, not deleted. */
  async learnedNames(companyId: string, supplierId: string, nameNorms: string[]): Promise<BrLearnedName[]> {
    if (!nameNorms.length) return [];
    const rows = await this.prisma.$queryRaw<{ name_norm: string; item_id: string; uom_id: string | null }[]>`
      SELECT psn_name_norm AS name_norm, psn_item_id AS item_id, psn_uom_id AS uom_id
        FROM purchase.pur_supplier_item_name JOIN inventory.item_master im ON im.item_id = psn_item_id
       WHERE psn_company_id = ${companyId}::uuid AND psn_supplier_id = ${supplierId}::uuid
         AND psn_name_norm = ANY(${nameNorms}::text[]) AND NOT psn_is_deleted
         AND im.item_is_active AND NOT im.item_is_deleted AND (im.item_company_id IS NULL OR im.item_company_id = psn_company_id)`;
    return rows.map((r) => ({ nameNorm: r.name_norm, itemId: r.item_id, uomId: r.uom_id }));
  }

  /** The supplier's ACTIVE layout of this kind in this company, or null. A stored layout that is not a Layout is no layout. */
  async activeLayout(companyId: string, supplierId: string, kind: 'PDF' | 'SCAN'): Promise<BrSavedLayout | null> {
    const row = await this.layoutRow(companyId, supplierId, kind);
    return row && !layoutProblem(row.layout) ? { id: row.id, kind, version: Number(row.version), layout: row.layout as BrLayout } : null;
  }
  /** The same for a sheet (kind XLSX). */
  async activeSheetLayout(companyId: string, supplierId: string): Promise<BrSavedSheetLayout | null> {
    const row = await this.layoutRow(companyId, supplierId, 'XLSX');
    return row && !sheetLayoutProblem(row.layout) ? { id: row.id, kind: 'XLSX', version: Number(row.version), layout: row.layout as BrSheetLayout } : null;
  }
  private async layoutRow(companyId: string, supplierId: string, kind: 'PDF' | 'SCAN' | 'XLSX'): Promise<{ id: string; version: number; layout: unknown } | null> {
    const [row] = await this.prisma.$queryRaw<{ id: string; version: number; layout: unknown }[]>`
      SELECT pbl_id AS id, pbl_kind AS kind, pbl_version::int AS version, pbl_layout AS layout
        FROM purchase.pur_bill_layout
       WHERE pbl_company_id = ${companyId}::uuid AND pbl_supplier_id = ${supplierId}::uuid AND pbl_kind = ${kind}
         AND pbl_is_active AND NOT pbl_is_deleted
       LIMIT 1`;
    return row ?? null;
  }

  /**
   * The charges taught for the supplier (owner 26-12-2026: PDF and photo alike): those of its NEWEST active layout of
   * EITHER kind in this company, newest by the last save (pbl_modified_on, else pbl_created_on), so the last save wins and
   * a pick taken out is out for both kinds. A stored layout that is not a Layout is passed over, and so is that of a sheet (XLSX:
   * it holds no charges; layoutProblem takes PDF and SCAN only). None = []. A pick's spot (a box
   * drawn on the Teach, 28-12) comes with it.
   * No LIMIT: a supplier has at most one row per kind (pbl_id = billLayoutId(company, supplier, kind)).
   */
  async layoutCharges(companyId: string, supplierId: string): Promise<BrChargePick[]> {
    const rows = await this.prisma.$queryRaw<{ layout: unknown }[]>`
      SELECT pbl_layout AS layout
        FROM purchase.pur_bill_layout
       WHERE pbl_company_id = ${companyId}::uuid AND pbl_supplier_id = ${supplierId}::uuid
         AND pbl_is_active AND NOT pbl_is_deleted
       ORDER BY COALESCE(pbl_modified_on, pbl_created_on) DESC, pbl_id`;
    const newest = rows.find((r) => !layoutProblem(r.layout));
    return picksOf((newest?.layout as BrLayout | undefined)?.charges);
  }

  /**
   * purchase.read_bill for the company (COMPANY scope, BOOL, catalog default false), resolved the way every setting is
   * (fn_app_settings_effective). null = the setting is not defined in this database (migration not applied).
   */
  async readBillEnabled(companyId: string): Promise<boolean | null> {
    const rows = await this.prisma.$queryRaw<{ value: string | null }[]>`
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'purchase.read_bill'`;
    if (!rows.length) return null;
    return ['true', '1', 'yes', 'y', 'on'].includes((rows[0].value ?? '').trim().toLowerCase());
  }
}
