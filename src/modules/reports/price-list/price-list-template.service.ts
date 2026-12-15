import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import type {
  PriceListTemplateDeleteDto,
  PriceListTemplateGetDto,
  PriceListTemplateRenameDto,
  PriceListTemplateSaveDto,
  PriceListTemplatesQueryDto,
} from './dto/price-list-template.dto';
import {
  PRICE_LIST_ERROR,
  assertPriceListRight,
  assertPriceListView,
  refuse400,
  refuse404,
  refuse409,
} from './price-list.errors';
import { PRICE_LIST_GRID, assertGridScope, runPriceListGrid, type GridPage } from './price-list-grids';
import { TEMPLATE_NAME_MAX, checkTemplateChoices } from './price-list.rules';

/**
 * Price List templates (plan §5.2, decision 12, Q49): the company's saved
 * choices. No unique name in the DB (two offline branches may both save
 * "Weekly"): the server answers 409 PRICE_LIST_TEMPLATE_NAME_TAKEN with the
 * existing id, and "Replace" resends as an update of that id (EDIT). The
 * optimistic-lock stamp is COALESCE(modified_on, created_on) as grid 239's
 * `modified_on` gives it (ISO, ms, Z); a save without it is not checked.
 */

type PltRow = Prisma.PriceListTemplateGetPayload<object>;

export interface TemplateSaved {
  templateId: string;
  modifiedOn: string;
}

export function stampOf(row: Pick<PltRow, 'pltModifiedOn' | 'pltCreatedOn'>): string {
  return (row.pltModifiedOn ?? row.pltCreatedOn).toISOString();
}

/** A JS instant at ms, so the stamp compares with grid 239's `.MS"Z"` text. */
function nowMs(): Date {
  return new Date();
}

@Injectable()
export class PriceListTemplateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly grids: ConfiguredGridSqlService,
  ) {}

  /** Grid 239 — the company's templates. */
  async list(q: PriceListTemplatesQueryDto): Promise<GridPage> {
    await this.assertView();
    const companyId = q.companyId.toLowerCase();
    await assertGridScope(this.prisma, companyId, null);
    return runPriceListGrid(this.grids, PRICE_LIST_GRID.TEMPLATES, { icompany_id: companyId }, {
      page: q.page,
      limit: q.limit,
      sortBy: 'name',
      sortDir: 'asc',
      defaultLimit: 200,
    });
  }

  async get(q: PriceListTemplateGetDto) {
    await this.assertView();
    const row = await this.live(q.templateId);
    const [user] = await this.prisma.$queryRaw<{ name: string | null }[]>`
      SELECT COALESCE(NULLIF(btrim(usr_display_name), ''), usr_login_name) AS name
        FROM public.user_master WHERE usr_id = ${row.pltModifiedBy ?? row.pltCreatedBy}::uuid`;
    return {
      templateId: row.pltId,
      companyId: row.pltCompanyId,
      name: row.pltName,
      opensWith: row.pltOpensWith,
      choices: row.pltChoices as Record<string, unknown>,
      savedBy: user?.name ?? '',
      modifiedOn: stampOf(row),
    };
  }

  /** CREATE for a new template, EDIT with templateId ("Replace" included). */
  async save(dto: PriceListTemplateSaveDto): Promise<TemplateSaved> {
    const rights = await this.assertView();
    const isNew = !dto.templateId;
    if (isNew) assertPriceListRight(rights, 'create', 'save a new price list template');
    else assertPriceListRight(rights, 'edit', 'change a price list template');
    const name = this.checkName(dto.name);
    const checked = checkTemplateChoices(dto.choices);
    if (!checked.ok) {
      refuse400(PRICE_LIST_ERROR.TEMPLATE_CHOICES_INVALID, checked.field, checked.message);
    }
    const companyId = dto.companyId.toLowerCase();
    await assertGridScope(this.prisma, companyId, null);
    const userId = this.userId();
    return this.prisma.$transaction(async (tx) => {
      let current: PltRow | null = null;
      if (!isNew) {
        current = await this.live(dto.templateId!, tx);
        if (current.pltCompanyId !== companyId) {
          refuse404(PRICE_LIST_ERROR.TEMPLATE_NOT_FOUND, 'templateId', 'This template was deleted.');
        }
        this.checkStamp(current, dto.expectedModifiedOn);
      }
      await this.refuseTakenName(tx, companyId, name, current?.pltId ?? null, null);
      const at = nowMs();
      const opensWith = dto.opensWith ?? false;
      if (opensWith) {
        // Opens-with is one per company: clear the others without touching their stamps.
        await tx.priceListTemplate.updateMany({
          where: {
            pltCompanyId: companyId,
            pltOpensWith: true,
            pltIsDeleted: false,
            ...(current ? { NOT: { pltId: current.pltId } } : {}),
          },
          data: { pltOpensWith: false },
        });
      }
      const saved = current
        ? await tx.priceListTemplate.update({
            where: { pltId: current.pltId },
            data: {
              pltName: name,
              pltChoices: checked.choices as Prisma.InputJsonValue,
              pltOpensWith: opensWith,
              pltModifiedOn: at,
              pltModifiedBy: userId,
            },
          })
        : await tx.priceListTemplate.create({
            data: {
              pltCompanyId: companyId,
              pltName: name,
              pltChoices: checked.choices as Prisma.InputJsonValue,
              pltOpensWith: opensWith,
              pltCreatedOn: at,
              pltCreatedBy: userId,
            },
          });
      return { templateId: saved.pltId, modifiedOn: stampOf(saved) };
    });
  }

  async rename(dto: PriceListTemplateRenameDto): Promise<TemplateSaved> {
    const rights = await this.assertView();
    assertPriceListRight(rights, 'edit', 'change a price list template');
    const name = this.checkName(dto.name);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.live(dto.templateId, tx);
      this.checkStamp(current, dto.expectedModifiedOn);
      await this.refuseTakenName(tx, current.pltCompanyId, name, current.pltId, 'rename');
      const saved = await tx.priceListTemplate.update({
        where: { pltId: current.pltId },
        data: { pltName: name, pltModifiedOn: nowMs(), pltModifiedBy: this.userId() },
      });
      return { templateId: saved.pltId, modifiedOn: stampOf(saved) };
    });
  }

  /** A soft delete (the row stays for the cloud sync). */
  async remove(dto: PriceListTemplateDeleteDto): Promise<{ templateId: string }> {
    const rights = await this.assertView();
    assertPriceListRight(rights, 'delete', 'delete a price list template');
    return this.prisma.$transaction(async (tx) => {
      const current = await this.live(dto.templateId, tx);
      this.checkStamp(current, dto.expectedModifiedOn);
      await tx.priceListTemplate.update({
        where: { pltId: current.pltId },
        data: { pltIsDeleted: true, pltOpensWith: false, pltModifiedOn: nowMs(), pltModifiedBy: this.userId() },
      });
      return { templateId: current.pltId };
    });
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  private userId(): string {
    return this.requestContext.getUserId() ?? '';
  }

  private assertView() {
    return assertPriceListView(this.prisma, this.requestContext.getUserId());
  }

  private async live(templateId: string, db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<PltRow> {
    const row = await db.priceListTemplate.findFirst({
      where: { pltId: templateId.toLowerCase(), pltIsDeleted: false },
    });
    if (!row) refuse404(PRICE_LIST_ERROR.TEMPLATE_NOT_FOUND, 'templateId', 'This template was deleted.');
    return row;
  }

  private checkName(raw: string): string {
    const name = (raw ?? '').trim();
    if (!name) refuse400(PRICE_LIST_ERROR.TEMPLATE_NAME_EMPTY, 'name', 'Give the template a name.');
    if (name.length > TEMPLATE_NAME_MAX) {
      refuse400(PRICE_LIST_ERROR.TEMPLATE_NAME_TOO_LONG, 'name', 'A template name can have 80 letters.');
    }
    return name;
  }

  /** 409 CHANGED when the client's stamp is not the row's (absent = not checked). */
  private checkStamp(row: PltRow, expected: string | null | undefined): void {
    if (expected === null || expected === undefined) return;
    const want = new Date(expected);
    if (Number.isNaN(want.getTime()) || want.toISOString() !== stampOf(row)) {
      refuse409(
        PRICE_LIST_ERROR.TEMPLATE_CHANGED,
        'expectedModifiedOn',
        'Someone changed this template after you opened it.',
        { data: { templateId: row.pltId, modifiedOn: stampOf(row) } },
      );
    }
  }

  /** 409 NAME_TAKEN: another live template of the company with this name (case and spaces ignored). */
  private async refuseTakenName(
    tx: Prisma.TransactionClient,
    companyId: string,
    name: string,
    exceptId: string | null,
    action: 'rename' | null,
  ): Promise<void> {
    const [taken] = await tx.$queryRaw<{ id: string; stamp: Date }[]>`
      SELECT t.plt_id::text AS id, COALESCE(t.plt_modified_on, t.plt_created_on) AS stamp
        FROM inventory.price_list_template t
       WHERE t.plt_company_id = ${companyId}::uuid
         AND t.plt_is_deleted = false
         AND lower(btrim(t.plt_name)) = lower(${name})
         AND (${exceptId}::uuid IS NULL OR t.plt_id <> ${exceptId}::uuid)
       ORDER BY COALESCE(t.plt_modified_on, t.plt_created_on) DESC, t.plt_id DESC
       LIMIT 1`;
    if (!taken) return;
    refuse409(PRICE_LIST_ERROR.TEMPLATE_NAME_TAKEN, 'name', 'A template with this name already exists.', {
      detail: action ? { action } : {},
      data: { existingTemplateId: taken.id, existingModifiedOn: taken.stamp.toISOString() },
    });
  }
}
