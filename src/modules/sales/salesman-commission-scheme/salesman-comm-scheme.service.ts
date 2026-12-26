import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_AUDIT_ACTOR,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesForbidden,
  throwSalesNotFound,
} from 'src/common/utils/module-service.utils';
import { isOfflineSite } from 'src/config/offline-site';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { AuditAction } from '../../audit-log/types/audit-log.types';
import { ddmmyyyy } from '../../txn-date/business-day';
import type { SaveSalesmanCommSchemeDto } from './dto/save-salesman-comm-scheme.dto';
import type {
  BasedOn,
  SalesmanCommSchemeErrorDetail,
  SalesmanCommSchemeErrorResponse,
  SalesmanCommSchemePayload,
  SalesmanCommSchemeSaved,
} from './types/salesman-comm-scheme-api.types';
import { SalesmanCommSchemeErrorCode as Code } from './types/salesman-comm-scheme-error-codes';
import {
  ALL_ITEMS,
  SchemeDraft,
  collectDraftErrors,
  collectGroupItemErrors,
  collectSlabErrors,
  draftOf,
} from './utils/salesman-comm-scheme.rules';

type Tx = Prisma.TransactionClient;
type Client = Tx | PrismaService;

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
/** audit.audit_screen 175. */
const AUDIT_SCREEN = 'Salesman Commission Scheme';

const LIVE_SCHEME = {
  company: { select: { compName: true } },
  salesmen: {
    where: { cseIsDeleted: false },
    orderBy: { cseSlno: 'asc' },
    include: {
      employee: { select: { empName: true, empCode: true, empBranchId: true } },
    },
  },
  groups: { where: { csgIsDeleted: false }, orderBy: { csgSlno: 'asc' } },
  items: {
    where: { csiIsDeleted: false },
    orderBy: { csiSlno: 'asc' },
    include: {
      item: { select: { itemNameEn: true } },
      itemBrand: { select: { brand_name: true } },
      itemSection: { select: { secName: true } },
      itemGroup: { select: { itgName: true } },
      unit: { select: { unit: { select: { unit_name: true } } } },
    },
  },
} satisfies Prisma.SalesmanCommSchemeInclude;
type SchemeRow = Prisma.SalesmanCommSchemeGetPayload<{
  include: typeof LIVE_SCHEME;
}>;

const dayOf = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const isoDay = (day: Date): string => day.toISOString().slice(0, 10);
/** 500 -> "500.00", 1.2525 -> "1.2525". */
const money = (v: Prisma.Decimal): string => v.toFixed(Math.max(2, v.decimalPlaces()));

/** Salesman Commission Schemes: a header, its salesmen, its manual groups and its rows, always saved whole. */
@Injectable()
export class SalesmanCommSchemeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly ctx: RequestContextService,
    private readonly config: ConfigService,
  ) {}

  async get(schemeId: string): Promise<SalesmanCommSchemePayload> {
    return this.payload(this.prisma, await this.require(this.prisma, schemeId));
  }

  async save(dto: SaveSalesmanCommSchemeDto): Promise<SalesmanCommSchemeSaved> {
    const companyId = this.companyId();
    await this.assertHeadOffice(companyId);
    if (dto.companyId?.toLowerCase() !== companyId.toLowerCase()) {
      this.companyRequired("companyId must be the login's company");
    }
    const draft = draftOf(dto);
    this.assertNone(collectDraftErrors(draft));

    return this.prisma.$transaction(async (tx) => {
      // Name and clash look at the company's other schemes: one save at a time per company.
      await this.lock(tx, companyId);
      const old = dto.schemeId ? await this.require(tx, dto.schemeId) : null;
      if (old) this.assertNotChanged(dto.modifiedOn, old.cscModifiedOn);

      const { empNames, targetNames } = await this.checkPicks(tx, companyId, draft, old);
      await this.assertNameFree(tx, companyId, draft.name, old?.cscId ?? null);
      if (draft.isActive) {
        await this.assertNoClash(tx, companyId, draft, old?.cscId ?? null, empNames, targetNames);
      }

      const actor = this.actor();
      const header = {
        cscName: draft.name,
        cscFrom: dayOf(draft.fromDate),
        cscTo: dayOf(draft.toDate),
        cscBasedOn: draft.basedOn,
        cscIsManualGroup: draft.manualGroup,
        cscIsActive: draft.isActive,
      };
      const before = old ? await this.payload(tx, old) : null;
      let schemeId: string;
      if (old) {
        schemeId = old.cscId;
        const on = this.stampAfter(old.cscModifiedOn);
        await this.deleteChildren(tx, schemeId, on, actor);
        await tx.salesmanCommScheme.update({
          where: { cscId: schemeId },
          data: { ...header, cscModifiedOn: on, cscModifiedBy: actor },
        });
      } else {
        const made = await tx.salesmanCommScheme.create({
          data: { ...header, cscCompanyId: companyId, cscCreatedBy: actor },
          select: { cscId: true },
        });
        schemeId = made.cscId;
      }
      await this.insertChildren(tx, schemeId, draft, actor);

      const after = await this.payload(tx, await this.require(tx, schemeId));
      await this.audit(tx, before ? 'update' : 'insert', after, before, after, 'Scheme saved');
      return { schemeId, modifiedOn: after.modifiedOn };
    }, TX_OPTIONS);
  }

  /** Header and rows get the same time: grid 263 shows a deleted scheme with the rows that went with it. */
  async remove(schemeId: string): Promise<{ schemeId: string; deleted: true }> {
    const companyId = this.companyId();
    await this.assertHeadOffice(companyId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, companyId);
      const old = await this.require(tx, schemeId);
      const before = await this.payload(tx, old);
      const on = this.stampAfter(old.cscModifiedOn);
      const actor = this.actor();
      await this.deleteChildren(tx, old.cscId, on, actor);
      await tx.salesmanCommScheme.update({
        where: { cscId: old.cscId },
        data: {
          cscIsDeleted: true,
          cscIsActive: false,
          cscModifiedOn: on,
          cscModifiedBy: actor,
        },
      });
      await this.audit(tx, 'cancel', before, before, null, 'Scheme deleted');
      return { schemeId: old.cscId, deleted: true as const };
    }, TX_OPTIONS);
  }

  // ─── checks against the database ────────────────────────────────────────────

  private async checkPicks(tx: Tx, companyId: string, d: SchemeDraft, old: SchemeRow | null) {
    const errors: SalesmanCommSchemeErrorDetail[] = [];
    const onScheme = new Set(old?.salesmen.map((s) => s.cseEmpId));
    const empNames = await this.checkSalesmen(tx, companyId, d, onScheme, errors);

    const targetIds = d.rows.flatMap((r) => (r.targetId ? [r.targetId] : []));
    const targetNames = await this.targetNames(tx, companyId, d.basedOn, targetIds);
    const unitIds = d.rows.flatMap((r) => (r.itemUnitId ? [r.itemUnitId] : []));
    const units = unitIds.length
      ? await tx.itemUnitConversion.findMany({
          where: { iucId: { in: unitIds }, iucIsDeleted: false },
          select: { iucId: true, iucItemId: true },
        })
      : [];
    const itemOfUnit = new Map(units.map((u) => [u.iucId, u.iucItemId]));
    for (const r of d.rows) {
      if (r.targetId && !targetNames.has(r.targetId)) {
        errors.push({
          field: `rows.${r.index}.targetId`,
          code: Code.ROW_TARGET,
          message: `targetId ${r.targetId} was not found`,
          params: { n: r.slno },
        });
      } else if (r.itemUnitId && itemOfUnit.get(r.itemUnitId) !== r.targetId) {
        errors.push({
          field: `rows.${r.index}.itemUnitId`,
          code: Code.ROW_UNIT,
          message: `itemUnitId ${r.itemUnitId} is not a unit of the item`,
          params: { n: r.slno },
        });
      }
    }
    this.assertNone(errors);

    const nameOf = (r: { targetId: string | null }): string =>
      (r.targetId && targetNames.get(r.targetId)) || ALL_ITEMS;
    this.assertNone(
      d.manualGroup ? collectGroupItemErrors(d, nameOf) : collectSlabErrors(d.rows, nameOf),
    );
    return { empNames, targetNames };
  }

  /**
   * A new one must be someone the Salesman dropdown (95) offers. One the saved scheme already has may stay after leaving
   * (D17): taking him off would also take his commission of the months not approved yet.
   */
  private async checkSalesmen(
    tx: Tx,
    companyId: string,
    d: SchemeDraft,
    onScheme: ReadonlySet<string>,
    errors: SalesmanCommSchemeErrorDetail[],
  ): Promise<Map<string, string>> {
    const found = await tx.employeeMaster.findMany({
      where: { empId: { in: d.empIds }, empCompanyId: companyId },
      select: {
        empId: true,
        empName: true,
        empIsActive: true,
        empIsDeleted: true,
        empStatus: true,
      },
    });
    const byId = new Map(found.map((e) => [e.empId, e]));
    const seen = new Set<string>();
    d.empIds.forEach((empId, i) => {
      const e = byId.get(empId);
      const works =
        e?.empIsActive && !e.empIsDeleted && e.empStatus?.trim().toUpperCase() !== 'RESIGNED';
      // Someone of another company is not named.
      const name = e?.empName ?? `Line ${i + 1}`;
      const field = `salesmen.${i}.empId`;
      if (seen.has(empId)) {
        const message = `${name} is in the list twice`;
        errors.push({
          field,
          code: Code.SALESMAN_TWICE,
          message,
          params: { name },
        });
      } else if (!works && !(e && onScheme.has(empId))) {
        const message = `${name} is not an active employee of the company`;
        errors.push({
          field,
          code: Code.SALESMAN_INVALID,
          message,
          params: { name },
        });
      }
      seen.add(empId);
    });
    return new Map(found.map((e) => [e.empId, e.empName]));
  }

  private async targetNames(
    tx: Tx,
    companyId: string,
    basedOn: BasedOn,
    ids: string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const id = { in: ids };
    switch (basedOn) {
      case 'ITEM': {
        const rows = await tx.itemMaster.findMany({
          where: {
            itemId: id,
            itemIsDeleted: false,
            OR: [{ itemCompanyId: companyId }, { itemCompanyId: null }],
          },
          select: { itemId: true, itemNameEn: true },
        });
        return new Map(rows.map((r) => [r.itemId, r.itemNameEn]));
      }
      case 'BRAND': {
        const rows = await tx.itemBrandMaster.findMany({
          where: { brand_id: id, brand_is_deleted: false },
          select: { brand_id: true, brand_name: true },
        });
        return new Map(rows.map((r) => [r.brand_id, r.brand_name]));
      }
      case 'SECTION': {
        const rows = await tx.itemSectionMaster.findMany({
          where: { secId: id, secIsDeleted: false },
          select: { secId: true, secName: true },
        });
        return new Map(rows.map((r) => [r.secId, r.secName]));
      }
      case 'GROUP': {
        const rows = await tx.itemGroupMaster.findMany({
          where: { itgId: id, itgIsDeleted: false },
          select: { itgId: true, itgName: true },
        });
        return new Map(rows.map((r) => [r.itgId, r.itgName]));
      }
      default:
        return new Map();
    }
  }

  private async assertNameFree(tx: Tx, companyId: string, name: string, ownId: string | null) {
    const taken = await tx.$queryRaw<unknown[]>`
      SELECT 1
        FROM sales.salesman_comm_scheme
       WHERE csc_company_id = ${companyId}::uuid
         AND csc_is_deleted = false
         AND lower(btrim(csc_name)) = lower(${name}::text)
         AND csc_id IS DISTINCT FROM ${ownId}::uuid
       LIMIT 1`;
    if (taken.length > 0) this.conflict('name', `name ${name} is already used`, Code.NAME_TAKEN);
  }

  /** D9: two active schemes may not cover the same salesman, target and day. Units, target types and groups do not matter. */
  private async assertNoClash(
    tx: Tx,
    companyId: string,
    d: SchemeDraft,
    ownId: string | null,
    empNames: Map<string, string>,
    targetNames: Map<string, string>,
  ) {
    const targetIds = d.rows.flatMap((r) => (r.targetId ? [r.targetId] : []));
    const [hit] = await tx.$queryRaw<
      {
        emp_id: string;
        target_id: string | null;
        name: string;
        from: string;
        to: string;
      }[]
    >`
      SELECT e.cse_emp_id AS emp_id, t.target_id, s.csc_name AS name,
             s.csc_from::text AS "from", s.csc_to::text AS "to"
        FROM sales.salesman_comm_scheme s
        JOIN sales.salesman_comm_scheme_emp e ON e.cse_scheme_id = s.csc_id AND e.cse_is_deleted = false
        JOIN sales.salesman_comm_scheme_item i ON i.csi_scheme_id = s.csc_id AND i.csi_is_deleted = false
       CROSS JOIN LATERAL (SELECT COALESCE(i.csi_item_id, i.csi_brand_id, i.csi_section_id, i.csi_item_group_id) AS target_id) t
       WHERE s.csc_company_id = ${companyId}::uuid
         AND s.csc_is_deleted = false
         AND s.csc_is_active
         AND s.csc_id IS DISTINCT FROM ${ownId}::uuid
         AND s.csc_based_on = ${d.basedOn}::text
         AND s.csc_from <= ${d.toDate}::date
         AND s.csc_to >= ${d.fromDate}::date
         AND e.cse_emp_id = ANY(${d.empIds}::uuid[])
         AND (s.csc_based_on = 'ALL' OR t.target_id = ANY(${targetIds}::uuid[]))
       ORDER BY s.csc_from, s.csc_id, e.cse_slno, i.csi_slno
       LIMIT 1`;
    if (!hit) return;
    const params = {
      salesman: empNames.get(hit.emp_id) ?? '',
      target: (hit.target_id && targetNames.get(hit.target_id)) || ALL_ITEMS,
      name: hit.name,
      x: ddmmyyyy(hit.from),
      y: ddmmyyyy(hit.to),
    };
    this.conflict(
      'rows',
      `${params.salesman} already has ${params.target} in scheme ${params.name}`,
      Code.SCHEME_CLASH,
      params,
    );
  }

  private assertNotChanged(sent: string | null | undefined, stored: Date | null): void {
    const sentTime = sent ? new Date(sent).getTime() : null;
    if (sentTime !== (stored?.getTime() ?? null)) {
      this.conflict('modifiedOn', 'someone else saved this scheme', Code.CHANGED);
    }
  }

  /** Plan 5.3: a shop's own server in a chain refuses; a company with one active branch writes on its own server. */
  private async assertHeadOffice(companyId: string): Promise<void> {
    if (!isOfflineSite(this.config)) return;
    const branches = await this.prisma.branchMaster.count({
      where: { brCompId: companyId, brIsActive: true, brIsDeleted: false },
    });
    if (branches <= 1) return;
    const message =
      'This install is an offline site (CLOUD_SYNC_ENABLED) of a company with branches';
    throwSalesForbidden<SalesmanCommSchemeErrorDetail, SalesmanCommSchemeErrorResponse>(message, [
      { field: 'request', message, code: Code.OFFLINE },
    ]);
  }

  // ─── writing ────────────────────────────────────────────────────────────────

  private async lock(tx: Tx, companyId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${`salesman_comm_scheme|${companyId.toLowerCase()}`}::text, 0)))::int AS locked`;
  }

  /** Never the time of the save before: grid 263 tells a deleted scheme's rows from rows replaced earlier by it. */
  private stampAfter(last: Date | null): Date {
    return new Date(Math.max(Date.now(), (last?.getTime() ?? 0) + 1));
  }

  private async deleteChildren(tx: Tx, schemeId: string, on: Date, by: string): Promise<void> {
    await tx.salesmanCommSchemeEmp.updateMany({
      where: { cseSchemeId: schemeId, cseIsDeleted: false },
      data: {
        cseIsDeleted: true,
        cseIsActive: false,
        cseModifiedOn: on,
        cseModifiedBy: by,
      },
    });
    await tx.salesmanCommSchemeItem.updateMany({
      where: { csiSchemeId: schemeId, csiIsDeleted: false },
      data: {
        csiIsDeleted: true,
        csiIsActive: false,
        csiModifiedOn: on,
        csiModifiedBy: by,
      },
    });
    await tx.salesmanCommSchemeGroup.updateMany({
      where: { csgSchemeId: schemeId, csgIsDeleted: false },
      data: {
        csgIsDeleted: true,
        csgIsActive: false,
        csgModifiedOn: on,
        csgModifiedBy: by,
      },
    });
  }

  private async insertChildren(
    tx: Tx,
    schemeId: string,
    d: SchemeDraft,
    by: string,
  ): Promise<void> {
    await tx.salesmanCommSchemeEmp.createMany({
      data: d.empIds.map((empId, i) => ({
        cseSchemeId: schemeId,
        cseSlno: i + 1,
        cseEmpId: empId,
        cseCreatedBy: by,
      })),
    });
    const groups = d.groups.length
      ? await tx.salesmanCommSchemeGroup.createManyAndReturn({
          data: d.groups.map((g) => ({
            csgSchemeId: schemeId,
            csgSlno: g.slno,
            csgName: g.name,
            csgTargetQty: g.targetQty as Prisma.Decimal,
            csgCommission: g.commission,
            csgCreatedBy: by,
          })),
          select: { csgId: true, csgSlno: true },
        })
      : [];
    const groupIds = new Map(groups.map((g) => [g.csgSlno, g.csgId]));
    await tx.salesmanCommSchemeItem.createMany({
      data: d.rows.map((r) => ({
        csiSchemeId: schemeId,
        csiGroupId: r.groupSlno === null ? null : groupIds.get(r.groupSlno),
        csiSlno: r.slno,
        csiItemId: d.basedOn === 'ITEM' ? r.targetId : null,
        csiBrandId: d.basedOn === 'BRAND' ? r.targetId : null,
        csiSectionId: d.basedOn === 'SECTION' ? r.targetId : null,
        csiItemGroupId: d.basedOn === 'GROUP' ? r.targetId : null,
        csiItemUnitId: r.itemUnitId,
        csiFrom: r.from,
        csiTo: r.to,
        csiTargetType: r.targetType,
        csiCommType: r.commissionType,
        csiCommission: r.commission as Prisma.Decimal,
        csiCreatedBy: by,
      })),
    });
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  private companyId(): string {
    return this.ctx.getCompanyId() ?? this.companyRequired('pick a company at login');
  }

  private async require(client: Client, schemeId: string): Promise<SchemeRow> {
    const row = await client.salesmanCommScheme.findFirst({
      where: {
        cscId: schemeId,
        cscCompanyId: this.companyId(),
        cscIsDeleted: false,
      },
      include: LIVE_SCHEME,
    });
    if (!row) {
      throwSalesNotFound<SalesmanCommSchemeErrorDetail, SalesmanCommSchemeErrorResponse>(
        'Scheme not found',
        'schemeId',
        `schemeId ${schemeId} was not found`,
        Code.NOT_FOUND,
      );
    }
    return row;
  }

  private async payload(client: Client, s: SchemeRow): Promise<SalesmanCommSchemePayload> {
    // employee_master has no link to its branch in the schema.
    const branchIds = s.salesmen.flatMap((x) => x.employee.empBranchId ?? []);
    const branches = await client.branchMaster.findMany({
      where: { brId: { in: branchIds } },
      select: { brId: true, brName: true },
    });
    const branchNames = new Map(branches.map((b) => [b.brId, b.brName]));
    const groupSlno = new Map(s.groups.map((g) => [g.csgId, g.csgSlno]));
    return {
      schemeId: s.cscId,
      modifiedOn: s.cscModifiedOn?.toISOString() ?? null,
      name: s.cscName,
      companyId: s.cscCompanyId,
      companyName: s.company.compName,
      fromDate: isoDay(s.cscFrom),
      toDate: isoDay(s.cscTo),
      basedOn: s.cscBasedOn as BasedOn,
      manualGroup: s.cscIsManualGroup,
      isActive: s.cscIsActive,
      salesmen: s.salesmen.map((x) => ({
        empId: x.cseEmpId,
        empName: x.employee.empName,
        empCode: x.employee.empCode,
        branchName: branchNames.get(x.employee.empBranchId ?? '') ?? null,
      })),
      groups: s.groups.map((g) => ({
        slno: g.csgSlno,
        name: g.csgName,
        targetQty: g.csgTargetQty.toString(),
        commission: money(g.csgCommission),
      })),
      rows: s.items
        .map((r) => ({
          slno: r.csiSlno,
          groupSlno: groupSlno.get(r.csiGroupId ?? '') ?? null,
          targetId: r.csiItemId ?? r.csiBrandId ?? r.csiSectionId ?? r.csiItemGroupId,
          targetName:
            r.item?.itemNameEn ??
            r.itemBrand?.brand_name ??
            r.itemSection?.secName ??
            r.itemGroup?.itgName ??
            null,
          itemUnitId: r.csiItemUnitId,
          unitName: r.unit?.unit.unit_name ?? null,
          from: r.csiFrom.toString(),
          to: r.csiTo?.toString() ?? null,
          targetType: r.csiTargetType,
          commission: money(r.csiCommission),
          commissionType: r.csiCommType,
        }))
        .sort((a, b) => (a.groupSlno ?? 0) - (b.groupSlno ?? 0) || a.slno - b.slno),
    };
  }

  // ─── small things ───────────────────────────────────────────────────────────

  private actor(): string {
    return this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR;
  }

  private async audit(
    tx: Tx,
    action: Extract<AuditAction, 'insert' | 'update' | 'cancel'>,
    s: SalesmanCommSchemePayload,
    originalRecord: SalesmanCommSchemePayload | null,
    modifiedRecord: SalesmanCommSchemePayload | null,
    notes: string,
  ): Promise<void> {
    await this.auditLog.logEntityChange(
      {
        action,
        tableName: 'salesman comm scheme',
        screenName: AUDIT_SCREEN,
        screenType: 'master',
        pk: s.schemeId,
        displayName: s.name,
        originalRecord,
        modifiedRecord,
        userId: this.actor(),
        notes,
      },
      tx,
    );
  }

  private assertNone(errors: SalesmanCommSchemeErrorDetail[]): void {
    if (errors.length > 0) {
      throwSalesBadRequest<SalesmanCommSchemeErrorDetail, SalesmanCommSchemeErrorResponse>(
        'Validation failed',
        errors,
      );
    }
  }

  private companyRequired(message: string): never {
    throwSalesBadRequest<SalesmanCommSchemeErrorDetail, SalesmanCommSchemeErrorResponse>(message, [
      { field: 'companyId', message, code: Code.COMPANY_REQUIRED },
    ]);
  }

  private conflict(
    field: string,
    message: string,
    code: Code,
    params?: Record<string, string>,
  ): never {
    throwSalesConflict<SalesmanCommSchemeErrorDetail, SalesmanCommSchemeErrorResponse>(message, [
      { field, message, code, ...(params ? { params } : {}) },
    ]);
  }
}
