import { Body, Controller, Get, Injectable, Post, Query, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID, Validate } from 'class-validator';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { PUR, purNotFound, purRefuse } from '../common/purchase.errors';
import { jsonSafe, supplierCompanyProblem, supplierRow, type Tx } from '../common/purchase-doc.helpers';
import { assertNotUnknownSupplier } from '../common/purchase-unknown-supplier';
import { assertWorkCompany } from './bill-read.company';
import { billLayoutId } from './bill-read.learn';
import { isDbCheck, PUR_BILL_EXCEL_NOT_READY } from './bill-read.excel-ready';
import type { BrSheetLayout } from './bill-read.sheet';
import { PageLayoutOfTwoRule, plainSheetLayout, SheetLayoutOfTwoRule } from './bill-read.sheet.dto';
import type { BrLayout } from './bill-read.types';

/**
 * Supplier Bill Layouts (menu 318) — the layout taught once for a supplier's bill, per kind (PDF / SCAN / XLSX: an Excel or CSV file).
 * purchase.pur_bill_layout: ONE row per company + supplier + kind; pbl_id = uuid v5 of the three (billLayoutId), so the
 * primary key is the rule and two branches that teach the same supplier offline meet in one row. A save is an upsert that
 * adds 1 to the version; a layout is switched off, never deleted. The LIST is grid 249 (configured grid; tokens
 * icompany_id, isupplier_id, iinactive): there is no list route here.
 * Rights (menu_verbs of 318 = VIEW, CREATE, EDIT): get = View; save = Create for a new layout, Edit for one that exists;
 * active = Edit. Every route is bound to the company the login works in.
 */
export const BILL_LAYOUT_MENU_ID = 318;
export const PBL = { NOT_FOUND: 'PBL_NOT_FOUND', KIND_MISMATCH: 'PBL_KIND_MISMATCH' } as const;

export class SaveBillLayoutDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() supplierId!: string;
  @ApiProperty({ enum: ['PDF', 'SCAN', 'XLSX'], description: 'PDF = bills that carry their text; SCAN = scans and photos; XLSX = Excel and CSV files.' }) @IsIn(['PDF', 'SCAN', 'XLSX']) kind!: 'PDF' | 'SCAN' | 'XLSX';
  @ApiProperty({ description: 'The Layout of purchase/bill-read/parse (its detectedLayout, as the Teach screen corrected it): { kind, table { x0, y0, x1, y1 }, headWords [], columns [ { meaning, x0, x1 } ], spots { billNo, billDate, total }, charges? [ { name, chargeId, spot? { x, y, w, h } | null, item? true } ] }. layout.kind must be `kind`. charges = the charges taught for the supplier\'s printed rows: the newest saved layout of either kind gives them to every bill of the supplier; spot = the box drawn round a charge printed outside the table (fractions of the page, w and h above 0, on the page): its next bills find that charge by its name, the box when the name is not there; item true (chargeId null, no spot) = the printed row of exactly that name is an item, not a charge. '
    + 'Kind XLSX: the detectedLayout of purchase/bill-read/parse-sheet: { kind, sheet, columns [ { heading, col, meaning } ], header { billNo, billDate, total: { label, cell } } }; headings and labels may be sent as printed.',
    type: 'object', additionalProperties: true })
  @Type(() => Object) @Validate(PageLayoutOfTwoRule) @Validate(SheetLayoutOfTwoRule) layout!: BrLayout | BrSheetLayout;
  @ApiPropertyOptional({ description: 'Omitted = a new layout is on, one that exists stays as it is.' }) @IsOptional() @IsBoolean() isActive?: boolean;
}
export class BillLayoutRefDto {
  @ApiProperty() @IsUUID() pblId!: string;
}
export class BillLayoutActiveDto extends BillLayoutRefDto {
  @ApiProperty() @IsBoolean() active!: boolean;
}

@Injectable()
export class PurchaseBillLayoutService {
  constructor(private readonly prisma: PrismaService, private readonly ctx: RequestContextService) {}

  private actor() {
    const u = this.ctx.getUserId();
    if (!u) purRefuse('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
    return u;
  }
  /** The company this login works in; a layout of another company is "not found" (never named). */
  private workCompany(): string { return (this.ctx.getCompanyId() ?? '').toLowerCase(); }

  /** Whether the supplier already has a layout of this kind (decides Create or Edit for a save). */
  async exists(companyId: string, supplierId: string, kind: 'PDF' | 'SCAN' | 'XLSX'): Promise<boolean> {
    const [r] = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM purchase.pur_bill_layout WHERE pbl_id = ${billLayoutId(companyId, supplierId, kind)}::uuid AND NOT pbl_is_deleted`;
    return Number(r.n) > 0;
  }

  async save(dto: SaveBillLayoutDto) {
    const actor = this.actor();
    assertWorkCompany(this.ctx, dto.companyId);
    if (dto.layout.kind !== dto.kind) purRefuse(`The layout says ${dto.layout.kind}, the request says ${dto.kind}.`, PBL.KIND_MISMATCH, 'layout.kind');
    const db = this.prisma as unknown as Tx;
    await assertNotUnknownSupplier(db, [{ id: dto.supplierId, field: 'supplierId' }]);
    const sup = await supplierRow(db, dto.supplierId);
    const problem = supplierCompanyProblem(sup, dto.companyId, 'supplierId');
    if (problem) purRefuse(problem.message, problem.code, problem.field);
    const id = billLayoutId(dto.companyId, dto.supplierId, dto.kind);
    const layout = JSON.stringify(dto.layout.kind === 'XLSX' ? plainSheetLayout(dto.layout) : dto.layout);
    // one statement: the row is made at version 1, or saved again at its version + 1 (a deleted row comes back, numbered on)
    const written = this.prisma.$executeRaw`
      INSERT INTO purchase.pur_bill_layout (pbl_id, pbl_company_id, pbl_supplier_id, pbl_kind, pbl_version, pbl_layout, pbl_is_active, pbl_created_by)
      VALUES (${id}::uuid, ${dto.companyId}::uuid, ${dto.supplierId}::uuid, ${dto.kind}, 1, ${layout}::jsonb, ${dto.isActive ?? true}, ${actor})
      ON CONFLICT (pbl_id) DO UPDATE SET
        pbl_version = LEAST(pur_bill_layout.pbl_version + 1, 32767), pbl_layout = EXCLUDED.pbl_layout,
        pbl_is_active = CASE WHEN ${dto.isActive ?? null}::boolean IS NULL AND NOT pur_bill_layout.pbl_is_deleted THEN pur_bill_layout.pbl_is_active
                             ELSE COALESCE(${dto.isActive ?? null}::boolean, true) END,
        pbl_is_deleted = false, pbl_modified_on = now(), pbl_modified_by = ${actor}`;
    await written.catch((error: unknown) => {
      if (dto.kind === 'XLSX' && isDbCheck(error, 'ck_pbl_kind')) purRefuse('This database does not take Excel layouts yet (ck_pbl_kind).', PUR_BILL_EXCEL_NOT_READY, 'kind');
      throw error;
    });
    return this.get(id);
  }

  async setActive(dto: BillLayoutActiveDto) {
    const actor = this.actor();
    const n = await this.prisma.$executeRaw`
      UPDATE purchase.pur_bill_layout SET pbl_is_active = ${dto.active}, pbl_modified_on = now(), pbl_modified_by = ${actor}
       WHERE pbl_id = ${dto.pblId}::uuid AND NOT pbl_is_deleted AND pbl_company_id::text = ${this.workCompany()}`;
    if (!n) purNotFound(`Bill layout ${dto.pblId} not found`, PBL.NOT_FOUND, 'pblId');
    return this.get(dto.pblId);
  }

  async get(pblId: string) {
    const [row] = await this.prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT l.pbl_id AS "pblId", l.pbl_company_id AS "companyId", l.pbl_supplier_id AS "supplierId", s.sup_name AS "supplierName",
             l.pbl_kind AS kind, l.pbl_version::int AS version, l.pbl_layout AS layout, l.pbl_is_active AS "isActive",
             l.pbl_created_on AS "createdOn", l.pbl_created_by AS "createdBy", l.pbl_modified_on AS "modifiedOn", l.pbl_modified_by AS "modifiedBy",
             (SELECT u.usr_login_name FROM public.user_master u WHERE u.usr_id::text = l.pbl_created_by::text) AS "createdByName",
             (SELECT u.usr_login_name FROM public.user_master u WHERE u.usr_id::text = l.pbl_modified_by::text) AS "modifiedByName",
             (SELECT count(*)::int FROM purchase.pur_bill_read_log b WHERE b.pbr_layout_id = l.pbl_id AND NOT b.pbr_is_deleted) AS "billsRead"
        FROM purchase.pur_bill_layout l JOIN purchase.suppliers s ON s.sup_id = l.pbl_supplier_id
       WHERE l.pbl_id = ${pblId}::uuid AND NOT l.pbl_is_deleted AND l.pbl_company_id::text = ${this.workCompany()}`;
    if (!row) purNotFound(`Bill layout ${pblId} not found`, PBL.NOT_FOUND, 'pblId');
    return jsonSafe(row);
  }
}

@ApiTags('Purchase — Supplier bill layouts (Read bill)')
@ApiBearerAuth()
@Controller('purchase/bill-layouts')
export class PurchaseBillLayoutController {
  constructor(private readonly service: PurchaseBillLayoutService, private readonly prisma: PrismaService, private readonly ctx: RequestContextService) {}
  private async right(right: MenuRight, action: string) {
    await assertMenuRight(this.prisma, { userId: this.ctx.getUserId(), menuId: BILL_LAYOUT_MENU_ID, right, codePrefix: 'PBL', action });
  }

  @Get('get') @Version(API_VERSION)
  @ApiOperation({ summary: 'One supplier bill layout. View on menu 318. The list is grid 249.',
    description: 'data: { pblId, companyId, supplierId, supplierName, kind PDF | SCAN | XLSX, version, layout (the Layout of bill-read/parse, for XLSX of bill-read/parse-sheet), isActive, createdOn, createdBy, modifiedOn, modifiedBy, billsRead }. '
      + '403 PBL_RIGHT_VIEW; 404 PBL_NOT_FOUND (also a layout of a company the login does not work in).' })
  async get(@Query() q: BillLayoutRefDto) {
    await this.right('view', 'see a supplier bill layout');
    return { success: true, message: 'Bill layout', data: await this.service.get(q.pblId) };
  }

  @Post('save') @Version(API_VERSION)
  @ApiOperation({ summary: 'Save the layout of a supplier + kind: made at version 1, or saved again at version + 1 (one row per company + supplier + kind; the id is derived from the three). Create on menu 318 for a new one, Edit for one that exists.',
    description: 'data: as /get. 400 VALIDATION_BILL_READ_LAYOUT (the layout is not a Layout), VALIDATION_BILL_SHEET_LAYOUT (that of a sheet); 403 PBL_RIGHT_CREATE / PBL_RIGHT_EDIT / AUTH_COMPANY_NOT_ALLOWED; 404 PUR_SUPPLIER_NOT_FOUND; '
      + '422 PBL_KIND_MISMATCH (layout.kind is not kind), PUR_SUPPLIER_OTHER_COMPANY, PUR_UNKNOWN_SUPPLIER_NOT_HERE, PUR_BILL_EXCEL_NOT_READY.' })
  async save(@Body() dto: SaveBillLayoutDto) {
    assertWorkCompany(this.ctx, dto.companyId);
    const exists = await this.service.exists(dto.companyId, dto.supplierId, dto.kind);
    await this.right(exists ? 'edit' : 'create', exists ? 'save a supplier bill layout again' : 'teach a supplier bill layout');
    const data = await this.service.save(dto) as { version?: number };
    return { success: true, message: `Bill layout saved (version ${data.version})`, data };
  }

  @Post('active') @Version(API_VERSION)
  @ApiOperation({ summary: 'Switch a supplier bill layout on or off (off = Read bill reads that supplier the general way). Edit on menu 318.',
    description: 'data: as /get. 403 PBL_RIGHT_EDIT; 404 PBL_NOT_FOUND.' })
  async active(@Body() dto: BillLayoutActiveDto) {
    await this.right('edit', 'switch a supplier bill layout on or off');
    return { success: true, message: dto.active ? 'Bill layout switched on' : 'Bill layout switched off', data: await this.service.setActive(dto) };
  }
}
