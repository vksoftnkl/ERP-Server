import { Injectable } from '@nestjs/common';
import { AuditScreenType, Prisma } from '@prisma/client';
import { isIP } from 'node:net';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  AuditAction,
  CaptureScreenSnapshotInput,
  CreateAuditLogInput,
  LogDocumentRevisionInput,
  LogEntityChangeInput,
} from './types/audit-log.types';
import { ListAuditLogQueryDto } from './dto/list-audit-log-query.dto';
import { AuditLogListItem, AuditLogListMeta } from './types/audit-log-api.types';
import {
  AUDIT_SCREENS_RECORDING_PRESENT_FIELDS_ONLY,
  getAuditScreenSql,
} from './audit-screen-sql.constants';
import { throwBadRequest } from '../../common/utils/module-shared.utils';
import { AuditLogErrorCode, type AuditLogErrorDetail } from './types/audit-log-error-codes';
import type { AuditReadScope } from './audit-log-access.service';
import { stylesheetDigest } from './audit-text-digest';
import { itemChildDisplayName } from './audit-item-history';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NUMERIC_ID_PATTERN = /^\d+$/;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;
const DISPLAY_FIELD_PATTERN = /\b(name|title)\b/i;
const AUDIT_LOG_SELECT = {
  logId: true,
  logDate: true,
  logAction: true,
  logScreenId: true,
  logTableName: true,
  logPk: true,
  logDisplayName: true,
  logOriginalRecord: true,
  logModifiedRecord: true,
  logChangedFields: true,
  logNotes: true,
  logUserId: true,
  logBranchId: true,
  logEntityId: true,
  logRevNo: true,
  logDeviceName: true,
  auditScreen: { select: { screenName: true, screenType: true } },
} satisfies Prisma.AuditLogSelect;
type AuditWriteClient = Prisma.TransactionClient | PrismaService;
type AuditLogListRecord = Prisma.AuditLogGetPayload<{
  select: typeof AUDIT_LOG_SELECT;
}>;
type AuditFieldDefinition = {
  /** The first of `sourceFieldNames`, or null when the expression names no column. */
  sourceFieldName: string | null;
  /**
   * Every column the label may be read from, in order. One for a plain column;
   * each argument of a `COALESCE(a, b, c)` for a label several tables share on a
   * multi-table screen (Print Template: template, revision and dataset rows).
   */
  sourceFieldNames: string[];
  targetFieldName: string;
};
type ResolvedAuditScreen = {
  screenId: number;
  auditFields: AuditFieldDefinition[];
  /** Multi-table screens record only the labels a row actually has (no null padding). */
  presentFieldsOnly: boolean;
  /** A document screen: its changed fields are kept whole (History reads its status keys). */
  isTransaction: boolean;
};
type PreparedAuditLogListRecord = {
  record: AuditLogListRecord;
  screenName: string;
  auditFields: AuditFieldDefinition[];
  originalRecord: Prisma.JsonValue | null;
  modifiedRecord: Prisma.JsonValue | null;
  changedFields: Prisma.JsonValue | null;
};
type AuditReferenceLookupType =
  | 'accountGroup'
  | 'area'
  | 'branch'
  | 'category'
  | 'city'
  | 'company'
  | 'customer'
  | 'customerGroup'
  | 'device'
  | 'employee'
  | 'employeeDepartment'
  | 'employeeDesignation'
  | 'godownGroup'
  | 'godownLocation'
  | 'item'
  | 'itemBrand'
  | 'itemGroup'
  | 'itemSection'
  | 'itemTax'
  | 'ledger'
  | 'printPurpose'
  | 'printTemplate'
  | 'printerProfile'
  | 'state'
  | 'supplierGroup'
  | 'tenderType'
  | 'unit'
  | 'unitConversion'
  | 'unitRate'
  | 'user';
type AuditReferenceNameLookup = Partial<
  Record<AuditReferenceLookupType, ReadonlyMap<string, string>>
>;
const normalizeAuditFieldLookupToken = (value: string): string =>
  value
    .replace(/["'`]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
const createAuditReferenceTypeMap = (
  entries: readonly (readonly [string, AuditReferenceLookupType])[],
): ReadonlyMap<string, AuditReferenceLookupType> =>
  new Map(
    entries.map(
      ([label, lookupType]) => [normalizeAuditFieldLookupToken(label), lookupType] as const,
    ),
  );
const GLOBAL_AUDIT_FIELD_REFERENCE_TYPES = createAuditReferenceTypeMap([
  // Review list 11-19 step 3: who made / changed / approved a row reads as a person, on
  // every screen. Only a uuid that names a user_master row is swapped; a stamp that holds
  // a login name or anything else is shown as it was stored.
  ['Approved By', 'user'],
  ['Area ID', 'area'],
  ['Base Unit ID', 'unit'],
  ['Branch ID', 'branch'],
  ['City ID', 'city'],
  ['Company ID', 'company'],
  ['Company IDs', 'company'],
  ['Created By', 'user'],
  ['Customer Group ID', 'customerGroup'],
  ['Customer ID', 'customer'],
  ['Default Tax ID', 'itemTax'],
  ['Default UOM ID', 'unit'],
  ['Department ID', 'employeeDepartment'],
  ['Designation ID', 'employeeDesignation'],
  ['Device ID', 'device'],
  ['Employee ID', 'employee'],
  ['Item ID', 'item'],
  ['Ledger ID', 'ledger'],
  ['Locked By', 'user'],
  ['Modified By', 'user'],
  ['State ID', 'state'],
  ['Supplier Group ID', 'supplierGroup'],
  ['Tax ID', 'itemTax'],
  ['Tender Type ID', 'tenderType'],
  ['Unit ID', 'unit'],
  ['Unit Rate ID', 'unitRate'],
  ['User ID', 'user'],
]);
/**
 * Inventory review 11-20: a raw stamp a screen with no label map hands over (tax_created_by,
 * trlModifiedBy, sptCreatedBy …) reads as a person too. Matched on the key's snake form,
 * after the label maps; only a uuid that names a user_master row is swapped.
 */
const USER_STAMP_KEY_PATTERN =
  /(^|_)(created_by|modified_by|updated_by|approved_by|locked_by|deleted_by|cancelled_by)$/;
const SCREEN_AUDIT_FIELD_REFERENCE_TYPES = new Map<
  string,
  ReadonlyMap<string, AuditReferenceLookupType>
>([
  [
    'Account Group Master',
    createAuditReferenceTypeMap([
      ['Child IDs', 'accountGroup'],
      ['Group ID', 'accountGroup'],
      ['Parent Group ID', 'accountGroup'],
    ]),
  ],
  ['Account Ledger Master', createAuditReferenceTypeMap([['Group ID', 'accountGroup']])],
  [
    'Category Master',
    createAuditReferenceTypeMap([
      ['Parent Category ID', 'category'],
      ['Path IDs Cache', 'category'],
    ]),
  ],
  [
    'Godown Location Master',
    createAuditReferenceTypeMap([
      ['Godown ID', 'godownGroup'],
      ['Parent Location ID', 'godownLocation'],
      ['Path IDs Cache', 'godownLocation'],
    ]),
  ],
  [
    'Item Brand Master',
    createAuditReferenceTypeMap([
      ['Parent Brand ID', 'itemBrand'],
      ['Path IDs', 'itemBrand'],
    ]),
  ],
  [
    'Item EAN Code Master',
    createAuditReferenceTypeMap([
      ['Godown ID', 'godownLocation'],
      // ean_uc_unit_id points at item_unit_conversion, not the unit master.
      ['Unit ID', 'unitConversion'],
    ]),
  ],
  [
    'Item Group Master',
    createAuditReferenceTypeMap([
      ['Parent Group ID', 'itemGroup'],
      ['Path IDs Cache', 'itemGroup'],
    ]),
  ],
  [
    'Item Price Master',
    createAuditReferenceTypeMap([
      ['Godown ID', 'godownLocation'],
      // ipm_uc_unit_id points at item_unit_conversion, not the unit master.
      ['Unit ID', 'unitConversion'],
    ]),
  ],
  [
    'Item Reorder Master',
    createAuditReferenceTypeMap([
      ['Godown ID', 'godownLocation'],
      // ir_uc_unit_id points at item_unit_conversion, not the unit master.
      ['Unit ID', 'unitConversion'],
    ]),
  ],
  [
    'Item Section Master',
    createAuditReferenceTypeMap([
      ['Parent Section ID', 'itemSection'],
      ['Path IDs', 'itemSection'],
    ]),
  ],
  // Review list 11-19 step 3 (audit batch): the labels below hold ids the history shows by name.
  [
    'Charge Master',
    createAuditReferenceTypeMap([
      ['Ledger', 'ledger'],
      ['Tax Rate', 'itemTax'],
    ]),
  ],
  [
    'Employee Master',
    createAuditReferenceTypeMap([
      ['Staff Advance Ledger', 'ledger'],
      ['Commission Ledger', 'ledger'],
    ]),
  ],
  ['Posting Ledger Map', createAuditReferenceTypeMap([['Ledger', 'ledger']])],
  [
    'Print Template',
    createAuditReferenceTypeMap([
      ['Purpose', 'printPurpose'],
      ['Forked From', 'printTemplate'],
    ]),
  ],
  [
    'Print Template Assignments',
    createAuditReferenceTypeMap([
      ['Purpose', 'printPurpose'],
      ['Template', 'printTemplate'],
      ['Printer', 'printerProfile'],
    ]),
  ],
  // Inventory review 11-20.
  [
    'Tax Rate Master',
    createAuditReferenceTypeMap([
      ['Supersedes', 'itemTax'],
      ['Ledger', 'ledger'],
    ]),
  ],
  ['Stock Reason Master', createAuditReferenceTypeMap([['Ledger', 'ledger']])],
]);
/**
 * Review list 11-19 H9 — personal numbers are masked in the history READ (every row, old
 * and new): the stored audit keeps the value, as every other audited field does, and the
 * view shows the last 4 only. Keyed by screen, then by label (normalised). HR review
 * step 5 (20/11) adds the bank account number, with the same intent.
 */
const MASKED_AUDIT_FIELDS_BY_SCREEN = new Map<string, ReadonlySet<string>>([
  [
    'Employee Master',
    new Set(
      ['PAN', 'Aadhaar', 'Bank Account No'].map((label) => normalizeAuditFieldLookupToken(label)),
    ),
  ],
]);
/**
 * Review list 11-19 step 3 (user 2026-11-19): Sync Date, Modified On and Modified By are no
 * audited change on any screen — every save moves them, and log_date / log_user_name say
 * when and who. Matched on the key's snake form: the label, or a raw column name such as
 * compSyncDate / ipm_updated_on that a screen without a label map hands over.
 */
const NOISE_STAMP_KEY_PATTERN =
  /(^|_)(sync_date|synced_on|modified_on|modified_by|updated_on|updated_by)$/;
/** The App Theme Template screen (118), whose rows before 11-19 hold the whole stylesheet. */
const THEME_TEMPLATE_SCREEN_NAME = 'App Theme Template';
/** Where an older theme template row keeps the text: its label, or the raw column. */
const STYLESHEET_TEXT_KEYS: ReadonlySet<string> = new Set(['Stylesheet', 'tplQss', 'tpl_qss']);
/** A device as people know it: its name, else its code (D1, D2 …), else the uid. */
export const deviceDisplayName = (device: {
  devDeviceName: string | null;
  devCode: string | null;
  devDeviceUid: string;
}): string => device.devDeviceName?.trim() || device.devCode?.trim() || device.devDeviceUid;
const MASK_VISIBLE_TAIL = 4;
/** "ABCDE1234F" → "XXXXXX234F"; four characters or fewer are masked whole. */
export const maskAuditValue = (value: string): string => {
  const text = value.trim();
  if (!text) {
    return value;
  }
  if (text.length <= MASK_VISIBLE_TAIL) {
    return 'X'.repeat(text.length);
  }
  return 'X'.repeat(text.length - MASK_VISIBLE_TAIL) + text.slice(-MASK_VISIBLE_TAIL);
};
/**
 * Same-screen history: one record on the screen is written under several primary keys,
 * so the History button's `record_pk` is widened to all of them (the rows stay on the
 * SAME screen id, unlike RELATED_AUDIT_SCREENS_BY_SCREEN_NAME). Answers for both
 * `screen_id` and `screen_name`.
 *  - Print Template: the template id brings its revisions' and datasets' rows.
 *  - App Settings: a setting key (or one override's asvId) brings every override of
 *    that key, deleted (reset) ones included — a reset and a new override is a new asvId.
 *  - Posting Ledger Map: a role code (or one almId) brings every mapping of that role.
 *  - Tax Rate Master: the rate id brings its ledger lines' rows.
 */
type SameScreenRecordExpansion = (prisma: PrismaService, recordPk: string) => Promise<string[]>;
const SAME_SCREEN_RECORD_EXPANSION_BY_SCREEN_NAME = new Map<string, SameScreenRecordExpansion>([
  [
    'Print Template',
    async (prisma, ptlId) => {
      if (!UUID_PATTERN.test(ptlId)) {
        return [];
      }
      const versions = await prisma.printTemplateVersion.findMany({
        where: { ptvTemplateId: ptlId },
        select: { ptvId: true },
      });
      const versionIds = versions.map((version) => version.ptvId);
      if (versionIds.length === 0) {
        return [];
      }
      const datasets = await prisma.printTemplateDataset.findMany({
        where: { ptdVersionId: { in: versionIds } },
        select: { ptdId: true },
      });
      return [...versionIds, ...datasets.map((dataset) => dataset.ptdId)];
    },
  ],
  [
    'App Settings',
    async (prisma, recordPk) => {
      let settingKey = recordPk;
      let target: Prisma.AppSettingValueWhereInput = {};
      if (UUID_PATTERN.test(recordPk)) {
        const override = await prisma.appSettingValue.findUnique({
          where: { asvId: recordPk },
          select: {
            asvSettingKey: true,
            asvScope: true,
            asvCompanyId: true,
            asvBranchId: true,
            asvDeviceId: true,
            asvUserId: true,
          },
        });
        if (!override) {
          return [];
        }
        settingKey = override.asvSettingKey;
        // One override's id = the history of that setting on that same target.
        target = {
          asvScope: override.asvScope,
          asvCompanyId: override.asvCompanyId,
          asvBranchId: override.asvBranchId,
          asvDeviceId: override.asvDeviceId,
          asvUserId: override.asvUserId,
        };
      }
      const overrides = await prisma.appSettingValue.findMany({
        where: { asvSettingKey: settingKey, ...target },
        select: { asvId: true },
      });
      return overrides.map((override) => override.asvId);
    },
  ],
  [
    'Posting Ledger Map',
    async (prisma, recordPk) => {
      let role = recordPk.trim().toUpperCase();
      if (UUID_PATTERN.test(recordPk)) {
        const mapping = await prisma.accLedgerMap.findUnique({
          where: { almId: recordPk },
          select: { almRole: true },
        });
        if (!mapping) {
          return [];
        }
        role = mapping.almRole;
      }
      const mappings = await prisma.accLedgerMap.findMany({
        where: { almRole: role },
        select: { almId: true },
      });
      return mappings.map((mapping) => mapping.almId);
    },
  ],
  [
    // Inventory review 11-20: a rate's History brings its ledger lines' rows (each is
    // audited under its own trl_id), the removed ones included.
    'Tax Rate Master',
    async (prisma, taxId) => {
      if (!UUID_PATTERN.test(taxId)) {
        return [];
      }
      const lines = await prisma.taxRateLedger.findMany({
        where: { trlTaxId: taxId },
        select: { trlId: true },
      });
      return lines.map((line) => line.trlId);
    },
  ],
]);
/**
 * A composite screen edits its own row plus child rows that live in their own
 * tables and are audited under their own screen names with their own primary
 * keys. `record_pk` on the list endpoint carries the *parent* id, so the child
 * log rows are found by translating that parent id into the child PKs at query
 * time. Soft-deleted children are deliberately included — their history is
 * still part of the parent's trail.
 */
type RelatedAuditScreen = {
  screenName: string;
  findChildPks: (prisma: PrismaService, parentPk: string) => Promise<string[]>;
};
const RELATED_AUDIT_SCREENS_BY_SCREEN_NAME = new Map<string, readonly RelatedAuditScreen[]>([
  [
    'Item Master',
    [
      {
        screenName: 'Item Unit Conversion Master',
        findChildPks: async (prisma, itemId) => {
          const rows = await prisma.itemUnitConversion.findMany({
            where: { iucItemId: itemId },
            select: { iucId: true },
          });
          return rows.map((row) => row.iucId);
        },
      },
      {
        screenName: 'Item Price Master',
        findChildPks: async (prisma, itemId) => {
          const rows = await prisma.itemPriceMaster.findMany({
            where: { ipmItemId: itemId },
            select: { ipmId: true },
          });
          return rows.map((row) => row.ipmId);
        },
      },
      {
        screenName: 'Item EAN Code Master',
        findChildPks: async (prisma, itemId) => {
          const rows = await prisma.itemEanCode.findMany({
            where: { eanItemId: itemId },
            select: { eanId: true },
          });
          return rows.map((row) => row.eanId);
        },
      },
      {
        screenName: 'Item Reorder Master',
        findChildPks: async (prisma, itemId) => {
          const rows = await prisma.itemReorder.findMany({
            where: { irItemId: itemId },
            select: { irId: true },
          });
          return rows.map((row) => row.irId);
        },
      },
    ],
  ],
]);
@Injectable()
export class AuditLogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContextService: RequestContextService,
  ) {}
  async captureScreenSnapshot(
    input: CaptureScreenSnapshotInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Prisma.JsonValue | null> {
    const client = tx ?? this.prisma;
    const screen = await client.auditScreen.findFirst({
      where: {
        screenId: input.screenId,
        screenStatus: true,
      },
      select: {
        screenId: true,
      },
    });
    if (!screen) {
      throwAuditLogInvalid(
        `No active audit screen found with id ${input.screenId}`,
        'screenId',
        AuditLogErrorCode.SCREEN_NOT_FOUND,
      );
    }
    // Snapshot SQL templates are intentionally disabled.
    return null;
  }
  /**
   * `scope` is the caller's read right (AuditLogAccessService.resolveReadScope, which the
   * controller asks first): a list of screen ids narrows the rows to those screens.
   */
  async list(
    queryDto: ListAuditLogQueryDto,
    scope?: AuditReadScope,
  ): Promise<{ items: AuditLogListItem[]; meta: AuditLogListMeta }> {
    // ── 1. Sanitize pagination params ──────────────────────────────────────────
    const limit = Math.min(queryDto.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const page = queryDto.page ?? DEFAULT_PAGE;
    const cursor = queryDto.cursor?.trim() || undefined;
    const includeTotal = queryDto.include_total === true; // opt-in to avoid COUNT(*)

    // ── 2. Build WHERE clause ──────────────────────────────────────────────────
    const { where, compositeHistory } = await this.buildWhereClause(queryDto);
    if (scope?.screenIds) {
      // AND, so no other filter can widen it.
      where.AND = [...this.whereAndOf(where), { logScreenId: { in: scope.screenIds } }];
    }

    // ── 3. Consistent ORDER BY (must match the composite index) ───────────────
    const orderBy: Prisma.AuditLogOrderByWithRelationInput[] = [
      { logDate: 'desc' },
      { logId: 'desc' },
    ];

    // ── 4. Single DB round-trip: data  +  optional COUNT  ─────────────────────
    const findArgs: Prisma.AuditLogFindManyArgs = {
      where,
      select: AUDIT_LOG_SELECT,
      orderBy,
      take: limit,
      ...(cursor
        ? { cursor: { logId: cursor }, skip: 1 } // cursor path
        : { skip: (page - 1) * limit }), // offset path
    };

    const [records, total] = await Promise.all([
      this.prisma.auditLog.findMany(findArgs) as unknown as Promise<AuditLogListRecord[]>,
      includeTotal ? this.prisma.auditLog.count({ where }) : Promise.resolve(null),
    ]);

    // ── 5. Prepare records once; derive lookup keys in the same pass ───────────
    // Item master review 11-20 (Q12 step 1): a composite record's History (the
    // Item and its unit / price / barcode / reorder rows) skips "update" rows
    // that changed nothing — every card save used to write one for the header.
    // Paging still walks the stored rows (next_cursor below), so none is lost.
    const preparedRecords = records
      .map((r) => this.prepareAuditLogListRecord(r))
      .filter(
        (prepared) =>
          !compositeHistory ||
          prepared.record.logAction !== 'update' ||
          !this.isEmptyChange(prepared.changedFields),
      );

    // Extract unique IDs in one pass — avoids iterating arrays multiple times
    const userIds = [
      ...new Set(records.map((r) => r.logUserId).filter((id): id is string => id !== null)),
    ];
    const branchIds = [
      ...new Set(records.map((r) => r.logBranchId).filter((id): id is string => id !== null)),
    ];

    // ── 6. All secondary lookups fire in parallel ──────────────────────────────
    const [userNameById, branchNameById, auditReferenceNameLookup] = await Promise.all([
      this.getUserNameByIds(userIds), // pass pre-extracted IDs
      this.getBranchNameByIds(branchIds),
      this.getAuditReferenceNameLookup(preparedRecords),
    ]);

    // ── 7. Assemble response ───────────────────────────────────────────────────
    const nextCursor =
      records.length === limit ? (records[records.length - 1]?.logId ?? null) : null;

    return {
      items: preparedRecords.map((r) =>
        this.toListItem(r, userNameById, branchNameById, auditReferenceNameLookup),
      ),
      meta: {
        page: cursor ? null : page,
        limit,
        total,
        total_pages: total !== null ? Math.ceil(total / limit) : null,
        next_cursor: nextCursor,
      },
    };
  }

  private whereAndOf(where: Prisma.AuditLogWhereInput): Prisma.AuditLogWhereInput[] {
    if (!where.AND) {
      return [];
    }
    return Array.isArray(where.AND) ? where.AND : [where.AND];
  }

  // ─── Extracted: WHERE builder ─────────────────────────────────────────────────

  /**
   * `compositeHistory`: the call is a History button on a composite screen (Item
   * Master), whose trail spans its child screens.
   */
  private async buildWhereClause(
    queryDto: ListAuditLogQueryDto,
  ): Promise<{ where: Prisma.AuditLogWhereInput; compositeHistory: boolean }> {
    const where: Prisma.AuditLogWhereInput = {};

    if (queryDto.action?.trim()) {
      where.logAction = this.normalizeAction(queryDto.action) as
        | 'insert'
        | 'update'
        | 'approve'
        | 'cancel';
    }

    // screen_name + record_pk are resolved together: on a composite screen the
    // record's trail spans the parent screen and its child screens.
    // AND (not OR) so the scope filter can't be widened by the `search` OR below.
    const recordScope = await this.buildRecordScopeFilter(queryDto);
    // A composite trail names its own screen id inside its parent branch: at the
    // top level it would drop every child row (item master review 11-20, Q12).
    if (queryDto.screen_id !== undefined && !recordScope?.composite) {
      where.logScreenId = queryDto.screen_id;
    }
    if (recordScope) {
      where.AND = [recordScope.filter];
    }

    // ── Date range ──────────────────────────────────────────────────────────────
    const dateFrom = queryDto.date_from
      ? this.parseDateBoundary(queryDto.date_from, 'start')
      : undefined;
    const dateTo = queryDto.date_to ? this.parseDateBoundary(queryDto.date_to, 'end') : undefined;

    if (dateFrom && dateTo && dateFrom > dateTo) {
      throwAuditLogInvalid(
        'date_from must be less than or equal to date_to',
        'date_from',
        AuditLogErrorCode.DATE_RANGE_INVALID,
      );
    }

    if (dateFrom || dateTo) {
      where.logDate = {
        ...(dateFrom && { gte: dateFrom }),
        ...(dateTo && { lte: dateTo }),
      };
    }

    // ── Full-text search ────────────────────────────────────────────────────────
    if (queryDto.search?.trim()) {
      const search = queryDto.search.trim();
      where.OR = [
        { logTableName: { contains: search, mode: 'insensitive' } },
        { logPk: { contains: search, mode: 'insensitive' } },
        { logDisplayName: { contains: search, mode: 'insensitive' } },
        { logNotes: { contains: search, mode: 'insensitive' } },
        { auditScreen: { is: { screenName: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    return { where, compositeHistory: recordScope?.composite ?? false };
  }

  /**
   * Builds the `screen_name` / `record_pk` part of the WHERE clause. For a
   * composite screen queried by a single record (e.g. `Item Master` +
   * `record_pk=<item_id>`) the filter also matches the logs its child screens
   * wrote — item unit conversions, prices, EAN codes and reorders — by
   * translating the item id into each child table's primary keys.
   */
  private async buildRecordScopeFilter(
    queryDto: ListAuditLogQueryDto,
  ): Promise<{ filter: Prisma.AuditLogWhereInput; composite: boolean } | null> {
    const screenName = queryDto.screen_name?.trim();
    const recordPk = queryDto.record_pk?.trim();
    const screenFilter: Prisma.AuditLogWhereInput = screenName
      ? { auditScreen: { is: { screenName } } }
      : {};
    if (!recordPk) {
      return screenName ? { filter: screenFilter, composite: false } : null;
    }
    // The Qt History buttons ask by screen_id; the same-screen widening needs the name.
    const expandScreenName =
      screenName ??
      (queryDto.screen_id !== undefined ? await this.screenNameOf(queryDto.screen_id) : null);
    const expandSameScreen = expandScreenName
      ? SAME_SCREEN_RECORD_EXPANSION_BY_SCREEN_NAME.get(expandScreenName)
      : undefined;
    const ownPkFilter: Prisma.AuditLogWhereInput['logPk'] = expandSameScreen
      ? { in: [...new Set([recordPk, ...(await expandSameScreen(this.prisma, recordPk))])] }
      : recordPk;
    // Item master review 11-20 (Q12): by the name the screen_id resolves to as
    // well — the Qt History asks by screen_id=25 and used to get the header only.
    const relatedScreens = expandScreenName
      ? RELATED_AUDIT_SCREENS_BY_SCREEN_NAME.get(expandScreenName)
      : undefined;
    // Child PKs are looked up by a UUID parent id; anything else can only be
    // the parent screen's own key.
    if (!relatedScreens || !UUID_PATTERN.test(recordPk)) {
      return { filter: { ...screenFilter, logPk: ownPkFilter }, composite: false };
    }
    // The parent's own rows, on the screen the call named (by id and/or name).
    const ownScreenFilter: Prisma.AuditLogWhereInput = {
      ...screenFilter,
      ...(queryDto.screen_id !== undefined ? { logScreenId: queryDto.screen_id } : {}),
    };
    const relatedFilters = await Promise.all(
      relatedScreens.map(async (relatedScreen): Promise<Prisma.AuditLogWhereInput | null> => {
        const childPks = await relatedScreen.findChildPks(this.prisma, recordPk);
        if (childPks.length === 0) {
          return null;
        }
        return {
          auditScreen: { is: { screenName: relatedScreen.screenName } },
          logPk: { in: childPks },
        };
      }),
    );
    return {
      filter: {
        OR: [
          { ...ownScreenFilter, logPk: ownPkFilter },
          ...relatedFilters.filter(
            (relatedFilter): relatedFilter is Prisma.AuditLogWhereInput => relatedFilter !== null,
          ),
        ],
      },
      composite: true,
    };
  }
  private async screenNameOf(screenId: number): Promise<string | null> {
    const screen = await this.prisma.auditScreen.findFirst({
      where: { screenId },
      select: { screenName: true },
    });
    return screen?.screenName ?? null;
  }
  async createAuditLog(input: CreateAuditLogInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: this.auditLogData(input),
    });
  }
  private auditLogData(input: CreateAuditLogInput) {
    const action = this.normalizeAction(input.action);
    const prismaAction = action as unknown as Prisma.AuditLogUncheckedCreateInput['logAction'];
    const normalizedTableName = input.tableName.trim();
    if (!normalizedTableName) {
      throwAuditLogInvalid('tableName is required for audit log', 'tableName', AuditLogErrorCode.TABLE_NAME_REQUIRED);
    }
    const resolvedUserId = this.resolveAuditUserId(input.userId);
    const resolvedIpAddress = this.resolveAuditIpAddress();
    return {
      logAction: prismaAction,
      logScreenId: input.screenId,
      logTableName: normalizedTableName,
      logPk: this.normalizePk(input.pk),
      logDisplayName: this.normalizeOptionalText(input.displayName),
      logEntityId: this.normalizeUuid(input.entityId),
      logOriginalRecord: this.toJsonInput(input.originalRecord),
      logModifiedRecord: this.toJsonInput(input.modifiedRecord),
      logChangedFields: this.toJsonInput(input.changedFields),
      logUserId: resolvedUserId,
      logBranchId: this.normalizeUuid(input.branchId),
      logIp: resolvedIpAddress,
      logNotes: this.normalizeOptionalText(input.notes),
    } satisfies Prisma.AuditLogUncheckedCreateInput;
  }
  /** logEntityChange for many NEW records of one table and screen: the same rows, in one insert. */
  async logNewEntities(
    inputs: ReadonlyArray<
      Omit<LogEntityChangeInput, 'action' | 'originalRecord'> & { modifiedRecord: object }
    >,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (!inputs.length) {
      return;
    }
    const client = tx ?? this.prisma;
    const screen = await this.resolveAuditScreen({ ...inputs[0], action: 'insert' }, client);
    await client.auditLog.createMany({
      data: inputs.map((input) =>
        this.auditLogData({
          ...input,
          action: 'insert',
          screenId: screen.screenId,
          // An insert keeps its record on the original side, as logEntityChange does.
          originalRecord: this.projectAuditRecord(
            this.toNullableJson(input.modifiedRecord),
            screen.auditFields,
            screen.presentFieldsOnly,
          ),
          modifiedRecord: undefined,
          changedFields: undefined,
        }),
      ),
    });
  }
  async logEntityChange(input: LogEntityChangeInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const action = this.normalizeAction(input.action);
    const screen = await this.resolveAuditScreen(input, client);
    const screenId = screen.screenId;
    const originalRecord = this.projectAuditRecord(
      this.toNullableJson(input.originalRecord),
      screen.auditFields,
      screen.presentFieldsOnly,
    );
    const isModifiedRecordProvided = input.modifiedRecord !== undefined;
    let modifiedRecord = this.projectAuditRecord(
      this.toNullableJson(input.modifiedRecord),
      screen.auditFields,
      screen.presentFieldsOnly,
    );
    if (!isModifiedRecordProvided) {
      const pk = this.normalizePk(input.pk);
      if (pk !== null) {
        modifiedRecord = this.projectAuditRecord(
          await this.captureScreenSnapshot(
            {
              screenId,
              keyNo: pk,
              accYear: input.accYear ?? null,
            },
            tx,
          ),
          screen.auditFields,
          screen.presentFieldsOnly,
        );
      }
    }
    if (!isModifiedRecordProvided && modifiedRecord === null) {
      throwAuditLogInvalid(
        'modifiedRecord is required when auto snapshot is unavailable',
        'modifiedRecord',
        AuditLogErrorCode.RECORD_REQUIRED,
      );
    }
    if (action === 'insert') {
      const insertOriginalRecord = originalRecord ?? modifiedRecord;
      if (insertOriginalRecord === null) {
        throwAuditLogInvalid(
          'originalRecord or modifiedRecord is required for insert audit log',
          'modifiedRecord',
          AuditLogErrorCode.RECORD_REQUIRED,
        );
      }
      await this.createAuditLog(
        {
          action,
          screenId,
          tableName: input.tableName,
          pk: input.pk,
          displayName: input.displayName,
          entityId: input.entityId,
          originalRecord: insertOriginalRecord,
          modifiedRecord: undefined,
          changedFields: undefined,
          userId: input.userId,
          branchId: input.branchId,
          notes: input.notes,
        },
        tx,
      );
      return;
    }
    if (action === 'update' && (originalRecord === null || modifiedRecord === null)) {
      throwAuditLogInvalid(
        'originalRecord and modifiedRecord are required for update audit log',
        'originalRecord',
        AuditLogErrorCode.RECORD_REQUIRED,
      );
    }
    const computedChangedFields = this.computeChangedFields(originalRecord, modifiedRecord);
    // Review list 11-19 step 3: the stamps every save moves are no change (a screen with
    // no label map still hands them over raw). Document screens keep theirs whole.
    const changedFields = screen.isTransaction
      ? computedChangedFields
      : this.dropNoiseStamps(computedChangedFields);
    if (action === 'update' && input.skipWhenUnchanged && this.isEmptyChange(changedFields)) {
      return;
    }
    await this.createAuditLog(
      {
        action,
        screenId,
        tableName: input.tableName,
        pk: input.pk,
        displayName: input.displayName,
        entityId: input.entityId,
        originalRecord,
        modifiedRecord,
        changedFields,
        userId: input.userId,
        branchId: input.branchId,
        notes: input.notes,
      },
      tx,
    );
  }
  /**
   * Notes 89 — ONE audit row per save of a transaction document, carrying the
   * whole document before the save (log_original_record; SQL NULL on a create)
   * and after it (log_modified_record), both in the shape of the screen's /get
   * response. Not projected through the screen's audit fields: a snapshot is
   * only useful whole. log_changed_fields holds the HEADER's {field:{from,to}}
   * as masters do; the lines are diffed by the History dialog from the two
   * snapshots. log_rev_no counts this document's revisions on this screen —
   * ux_audit_log_revision refuses a second claim to the same number, and the
   * save's own row lock on the document is what keeps two saves from racing.
   *
   * Call it inside the save's transaction, after the save, with `before` read
   * before anything was touched; the separate per-line rows are not written.
   */
  async logDocumentRevision(
    input: LogDocumentRevisionInput,
    tx?: Prisma.TransactionClient,
  ): Promise<{ revNo: number }> {
    const client = tx ?? this.prisma;
    const revision = this.documentRevision(input);
    const { docId } = revision;
    const screen = await this.resolveAuditScreen(
      {
        action: 'update',
        tableName: revision.tableName,
        screenName: input.screenName,
        screenType: 'transaction',
      },
      client,
    );
    const last = await client.auditLog.aggregate({
      _max: { logRevNo: true },
      where: { logScreenId: screen.screenId, logPk: docId, logRevNo: { not: null } },
    });
    const revNo = (last._max.logRevNo ?? 0) + 1;
    await client.auditLog.create({
      data: this.revisionData(revision, input, {
        screenId: screen.screenId,
        deviceName: await this.resolveDeviceName(client, input.deviceId),
        revNo,
      }),
    });
    return { revNo };
  }
  /**
   * logDocumentRevision for many documents of ONE table, screen and device: the same rows, in one
   * insert. The caller holds every document's lock.
   */
  async logDocumentRevisions(
    inputs: readonly LogDocumentRevisionInput[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (!inputs.length) {
      return;
    }
    const client = tx ?? this.prisma;
    const revisions = inputs.map((input) => this.documentRevision(input));
    const { screenId } = await this.resolveAuditScreen(
      {
        action: 'update',
        tableName: revisions[0].tableName,
        screenName: inputs[0].screenName,
        screenType: 'transaction',
      },
      client,
    );
    const last = await client.auditLog.groupBy({
      by: ['logPk'],
      _max: { logRevNo: true },
      where: {
        logScreenId: screenId,
        logPk: { in: revisions.map(({ docId }) => docId) },
        logRevNo: { not: null },
      },
    });
    const lastRevNo = new Map(last.map((row) => [row.logPk, row._max.logRevNo ?? 0]));
    const deviceName = await this.resolveDeviceName(client, inputs[0].deviceId);
    await client.auditLog.createMany({
      data: revisions.map((revision, index) =>
        this.revisionData(revision, inputs[index], {
          screenId,
          deviceName,
          revNo: (lastRevNo.get(revision.docId) ?? 0) + 1,
        }),
      ),
    });
  }
  /** What a revision row holds of the document itself; refuses one without its key or its "after". */
  private documentRevision(input: LogDocumentRevisionInput) {
    const tableName = input.tableName.trim();
    const docId = this.normalizePk(input.docId);
    if (!tableName || docId === null) {
      throwAuditLogInvalid(
        'tableName and docId are required for a document revision',
        'docId',
        AuditLogErrorCode.REVISION_KEY_REQUIRED,
      );
    }
    const after = this.toNullableJson(input.after);
    if (after === null) {
      throwAuditLogInvalid('after is required for a document revision', 'after', AuditLogErrorCode.REVISION_AFTER_REQUIRED);
    }
    const before = this.toNullableJson(input.before);
    const changedFields =
      before === null
        ? null
        : this.computeChangedFields(this.documentHeaderOf(before), this.documentHeaderOf(after));
    return { tableName, docId, before, after, changedFields };
  }
  private revisionData(
    {
      tableName,
      docId,
      before,
      after,
      changedFields,
    }: ReturnType<AuditLogService['documentRevision']>,
    input: LogDocumentRevisionInput,
    row: { screenId: number; deviceName: string | null; revNo: number },
  ) {
    return {
      logAction: before === null ? 'insert' : 'update',
      logScreenId: row.screenId,
      logTableName: tableName,
      logPk: docId,
      logEntityId: this.normalizeUuid(docId),
      logDisplayName: this.normalizeOptionalText(input.displayName),
      logOriginalRecord: before === null ? Prisma.DbNull : (before as Prisma.InputJsonValue),
      logModifiedRecord: after as Prisma.InputJsonValue,
      logChangedFields:
        changedFields === null ? Prisma.DbNull : (changedFields as Prisma.InputJsonValue),
      logUserId: this.resolveAuditUserId(input.userId),
      logBranchId: this.normalizeUuid(input.branchId),
      logDeviceName: row.deviceName,
      logIp: this.resolveAuditIpAddress(),
      logNotes: this.normalizeOptionalText(input.notes),
      logRevNo: row.revNo,
    } satisfies Prisma.AuditLogUncheckedCreateInput;
  }
  /** The header of a /get-shaped document: its `header` object, else its non-array fields. */
  private documentHeaderOf(document: Prisma.JsonValue): Prisma.JsonValue {
    if (!this.isJsonObject(document)) {
      return document;
    }
    const header = document.header ?? null;
    if (this.isJsonObject(header)) {
      return header;
    }
    return Object.fromEntries(
      Object.entries(document).filter(([, value]) => !Array.isArray(value)),
    );
  }
  /** The counter that made the save: the session's device, else the document's. */
  private async resolveDeviceName(
    client: AuditWriteClient,
    documentDeviceId: string | null | undefined,
  ): Promise<string | null> {
    const devId =
      this.normalizeUuid(this.requestContextService.getDeviceId()) ??
      this.normalizeUuid(documentDeviceId);
    if (!devId) {
      return null;
    }
    const device = await client.deviceMaster.findUnique({
      where: { devId },
      select: { devDeviceName: true, devDeviceUid: true },
    });
    return device ? device.devDeviceName?.trim() || device.devDeviceUid : null;
  }
  private async resolveAuditScreen(
    input: LogEntityChangeInput,
    tx: AuditWriteClient,
  ): Promise<ResolvedAuditScreen> {
    if (input.screenId !== undefined) {
      if (!Number.isInteger(input.screenId) || input.screenId <= 0) {
        throwAuditLogInvalid('screenId must be a positive integer', 'screenId', AuditLogErrorCode.SCREEN_ID_INVALID);
      }
      const existingScreen = await tx.auditScreen.findFirst({
        where: {
          screenId: input.screenId,
          screenStatus: true,
        },
        select: {
          screenId: true,
          screenName: true,
          screenType: true,
          screenAuditSql: true,
        },
      });
      if (!existingScreen) {
        throwAuditLogInvalid(
          `No active audit screen found with id ${input.screenId}`,
          'screenId',
          AuditLogErrorCode.SCREEN_NOT_FOUND,
        );
      }
      const resolvedScreen = await this.syncAuditScreenSqlIfNeeded(tx, existingScreen);
      return {
        screenId: resolvedScreen.screenId,
        auditFields: this.extractAuditFields(resolvedScreen.screenAuditSql),
        presentFieldsOnly: AUDIT_SCREENS_RECORDING_PRESENT_FIELDS_ONLY.has(
          existingScreen.screenName,
        ),
        isTransaction: existingScreen.screenType === 'transaction',
      };
    }
    const screenName = input.screenName?.trim();
    if (!screenName) {
      throwAuditLogInvalid('Either screenId or screenName is required', 'screenName', AuditLogErrorCode.SCREEN_REQUIRED);
    }
    const existingScreen = await tx.auditScreen.findFirst({
      where: {
        screenName,
        screenStatus: true,
      },
      select: {
        screenId: true,
        screenName: true,
        screenType: true,
        screenAuditSql: true,
      },
      orderBy: {
        screenId: 'asc',
      },
    });
    if (existingScreen) {
      const resolvedScreen = await this.syncAuditScreenSqlIfNeeded(tx, existingScreen);
      return {
        screenId: resolvedScreen.screenId,
        auditFields: this.extractAuditFields(resolvedScreen.screenAuditSql),
        presentFieldsOnly: AUDIT_SCREENS_RECORDING_PRESENT_FIELDS_ONLY.has(
          existingScreen.screenName,
        ),
        isTransaction: existingScreen.screenType === 'transaction',
      };
    }
    const screenAuditSql = getAuditScreenSql(screenName);
    const screenType = this.normalizeScreenType(input.screenType);
    const createdScreen = await tx.auditScreen.create({
      data: {
        screenName,
        screenType,
        screenStatus: true,
        screenAuditSql,
      },
      select: {
        screenId: true,
        screenAuditSql: true,
      },
    });
    return {
      screenId: createdScreen.screenId,
      auditFields: this.extractAuditFields(createdScreen.screenAuditSql),
      presentFieldsOnly: AUDIT_SCREENS_RECORDING_PRESENT_FIELDS_ONLY.has(screenName),
      isTransaction: screenType === 'transaction',
    };
  }
  private async syncAuditScreenSqlIfNeeded(
    tx: AuditWriteClient,
    screen: { screenId: number; screenName: string; screenAuditSql: string | null },
  ): Promise<{ screenId: number; screenAuditSql: string | null }> {
    const desiredScreenAuditSql = getAuditScreenSql(screen.screenName);
    if (!desiredScreenAuditSql || screen.screenAuditSql === desiredScreenAuditSql) {
      return {
        screenId: screen.screenId,
        screenAuditSql: screen.screenAuditSql,
      };
    }
    return tx.auditScreen.update({
      where: {
        screenId: screen.screenId,
      },
      data: {
        screenAuditSql: desiredScreenAuditSql,
      },
      select: {
        screenId: true,
        screenAuditSql: true,
      },
    });
  }
  private normalizeAction(action: string): AuditAction {
    const normalizedAction = action.trim().toLowerCase();
    switch (normalizedAction) {
      case 'new':
        return 'insert';
      case 'insert':
      case 'update':
      case 'approve':
      case 'cancel':
        return normalizedAction;
      default:
        throwAuditLogInvalid(`Unsupported audit action: ${action}`, 'action', AuditLogErrorCode.ACTION_UNSUPPORTED);
    }
  }
  private parseDateBoundary(value: string, boundary: 'start' | 'end'): Date {
    const normalized = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
      const suffix = boundary === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z';
      return new Date(`${normalized}${suffix}`);
    }
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
      throwAuditLogInvalid(
        `Invalid date value: ${value}`,
        boundary === 'start' ? 'date_from' : 'date_to',
        AuditLogErrorCode.DATE_INVALID,
      );
    }
    return parsed;
  }
  private toListItem(
    preparedRecord: PreparedAuditLogListRecord,
    userNameById: ReadonlyMap<string, string>,
    branchNameById: ReadonlyMap<string, string>,
    auditReferenceNameLookup: AuditReferenceNameLookup,
  ): AuditLogListItem {
    const { record, screenName } = preparedRecord;
    const maskedFields = MASKED_AUDIT_FIELDS_BY_SCREEN.get(screenName);
    const forView = (value: Prisma.JsonValue | null): Prisma.JsonValue | null => {
      const named = this.resolveAuditReferenceNames(value, screenName, auditReferenceNameLookup);
      return maskedFields ? this.maskAuditFields(named, maskedFields) : named;
    };
    const originalRecord = forView(preparedRecord.originalRecord);
    const modifiedRecord = forView(preparedRecord.modifiedRecord);
    const changedFields = forView(preparedRecord.changedFields);
    // Item master review 11-20 (Q12): an item's unit / price / barcode / reorder
    // row reads by its unit, not by the stored "<item>:<unit row>:…" ids.
    const displayName =
      itemChildDisplayName(screenName, modifiedRecord ?? originalRecord) ??
      this.normalizeOptionalText(record.logDisplayName) ??
      this.findAuditDisplayName(modifiedRecord) ??
      this.findAuditDisplayName(originalRecord);
    const userName = record.logUserId ? (userNameById.get(record.logUserId) ?? null) : null;
    const branchName = record.logBranchId ? (branchNameById.get(record.logBranchId) ?? null) : null;
    return {
      log_id: record.logId,
      log_date: record.logDate.toISOString(),
      log_action: record.logAction === 'insert' ? 'New' : record.logAction,
      log_screen_id: record.logScreenId,
      screen_name: screenName,
      log_table_name: record.logTableName,
      log_pk: displayName ?? record.logPk,
      log_display_name: displayName,
      log_original_record: originalRecord,
      log_modified_record: modifiedRecord,
      log_changed_fields: changedFields,
      log_user_id: userName ? null : record.logUserId,
      log_user_name: userName,
      log_branch_id: branchName ? null : record.logBranchId,
      log_branch_name: branchName,
      log_notes: record.logNotes,
      log_entity_id: record.logEntityId,
      log_rev_no: record.logRevNo,
      log_device_name: record.logDeviceName,
    };
  }
  /** H9: the masked labels' text values, top level or as a diff's from / to, shown as last-4. */
  private maskAuditFields(
    value: Prisma.JsonValue | null,
    maskedFields: ReadonlySet<string>,
  ): Prisma.JsonValue | null {
    if (value === null || !this.isJsonObject(value)) {
      return value;
    }
    const maskLeaf = (leaf: Prisma.JsonValue): Prisma.JsonValue =>
      typeof leaf === 'string' ? maskAuditValue(leaf) : leaf;
    const masked: Prisma.JsonObject = {};
    for (const [fieldName, fieldValue] of Object.entries(value)) {
      const normalizedFieldValue = (fieldValue ?? null) as Prisma.JsonValue;
      if (!maskedFields.has(this.normalizeAuditFieldLookup(fieldName))) {
        // A whole-record snapshot ({from: null, to: {…}}) nests the fields one level down.
        masked[fieldName] = this.isJsonObject(normalizedFieldValue)
          ? this.maskAuditFields(normalizedFieldValue, maskedFields)
          : normalizedFieldValue;
        continue;
      }
      masked[fieldName] = this.isAuditDiffLeaf(normalizedFieldValue)
        ? { from: maskLeaf(normalizedFieldValue.from), to: maskLeaf(normalizedFieldValue.to) }
        : maskLeaf(normalizedFieldValue);
    }
    return masked;
  }
  private prepareAuditLogListRecord(record: AuditLogListRecord): PreparedAuditLogListRecord {
    const screenName = record.auditScreen.screenName;
    const auditFields = this.extractAuditFields(getAuditScreenSql(screenName));
    let originalRecord = this.renameAuditRecordFields(record.logOriginalRecord, auditFields);
    let modifiedRecord = this.renameAuditRecordFields(record.logModifiedRecord, auditFields);
    let changedFields = this.renameAuditRecordFields(record.logChangedFields, auditFields);
    if (screenName === THEME_TEMPLATE_SCREEN_NAME) {
      // Read side only: an older row's whole stylesheet text reads as the newer rows'
      // Stylesheet Hash / Size / Lines. The stored row is not touched.
      originalRecord = this.digestStylesheetText(originalRecord);
      modifiedRecord = this.digestStylesheetText(modifiedRecord);
      changedFields = this.digestStylesheetChange(changedFields);
    }
    if (record.auditScreen.screenType !== 'transaction') {
      // Older rows of the masters still hold Sync Date / Modified On / Modified By.
      changedFields = this.dropNoiseStamps(changedFields);
    }
    return { record, screenName, auditFields, originalRecord, modifiedRecord, changedFields };
  }
  /** A top-level change of a stamp every save moves: Sync Date, Modified On, Modified By. */
  private isNoiseStampKey(key: string): boolean {
    return NOISE_STAMP_KEY_PATTERN.test(this.toSnakeCase(key));
  }
  /** The changed fields without the noise stamps (labels, or raw column names). */
  private dropNoiseStamps(changedFields: Prisma.JsonValue | null): Prisma.JsonValue | null {
    if (changedFields === null || !this.isJsonObject(changedFields)) {
      return changedFields;
    }
    return Object.fromEntries(
      Object.entries(changedFields).filter(([key]) => !this.isNoiseStampKey(key)),
    );
  }
  private isEmptyChange(changedFields: Prisma.JsonValue | null): boolean {
    return (
      changedFields === null ||
      (this.isJsonObject(changedFields) && Object.keys(changedFields).length === 0)
    );
  }
  /** A theme template record with the stylesheet's whole text: the text as its digest. */
  private digestStylesheetText(record: Prisma.JsonValue | null): Prisma.JsonValue | null {
    if (record === null || !this.isJsonObject(record)) {
      return record;
    }
    const digested: Prisma.JsonObject = {};
    for (const [key, value] of Object.entries(record)) {
      if (!STYLESHEET_TEXT_KEYS.has(key)) {
        digested[key] = value ?? null;
        continue;
      }
      Object.assign(digested, this.stylesheetDigestFields(value ?? null));
    }
    return digested;
  }
  /** The theme template's changed fields: a stylesheet text change as the digest values that moved. */
  private digestStylesheetChange(changedFields: Prisma.JsonValue | null): Prisma.JsonValue | null {
    if (changedFields === null || !this.isJsonObject(changedFields)) {
      return changedFields;
    }
    const digested: Prisma.JsonObject = {};
    for (const [key, value] of Object.entries(changedFields)) {
      const change = value ?? null;
      if (!STYLESHEET_TEXT_KEYS.has(key) || !this.isAuditDiffLeaf(change)) {
        digested[key] = change;
        continue;
      }
      const from = this.stylesheetDigestFields(change.from);
      const to = this.stylesheetDigestFields(change.to);
      for (const label of Object.keys(to)) {
        if (from[label] !== to[label]) {
          digested[label] = { from: from[label] ?? null, to: to[label] ?? null };
        }
      }
    }
    return digested;
  }
  private stylesheetDigestFields(text: Prisma.JsonValue | null): Prisma.JsonObject {
    if (typeof text !== 'string') {
      return { 'Stylesheet Hash': null, 'Stylesheet Size': null, 'Stylesheet Lines': null };
    }
    const digest = stylesheetDigest(text);
    return {
      'Stylesheet Hash': digest.stylesheetHash,
      'Stylesheet Size': digest.stylesheetSize,
      'Stylesheet Lines': digest.stylesheetLines,
    };
  }
  private renameAuditRecordFields(
    record: Prisma.JsonValue | null,
    auditFields: readonly AuditFieldDefinition[],
  ): Prisma.JsonValue | null {
    if (record === null || auditFields.length === 0 || !this.isJsonObject(record)) {
      return record;
    }
    const renamedRecord: Prisma.JsonObject = {};
    for (const [key, value] of Object.entries(record)) {
      const auditField = this.findAuditFieldDefinitionByKey(key, auditFields);
      const targetKey = auditField?.targetFieldName ?? key;
      renamedRecord[targetKey] = value as Prisma.JsonValue;
    }
    return renamedRecord;
  }
  private findAuditFieldDefinitionByKey(
    key: string,
    auditFields: readonly AuditFieldDefinition[],
  ): AuditFieldDefinition | null {
    const lookupTokens = new Set(this.buildAuditFieldLookupTokens(key));
    if (lookupTokens.size === 0) {
      return null;
    }
    for (const auditField of auditFields) {
      const candidateFieldNames = [...auditField.sourceFieldNames, auditField.targetFieldName];
      for (const candidateFieldName of candidateFieldNames) {
        const candidateTokens = this.buildAuditFieldLookupTokens(candidateFieldName);
        if (candidateTokens.some((token) => lookupTokens.has(token))) {
          return auditField;
        }
      }
    }
    return null;
  }
  private async getAuditReferenceNameLookup(
    preparedRecords: readonly PreparedAuditLogListRecord[],
  ): Promise<AuditReferenceNameLookup> {
    const referenceIdsByType = new Map<AuditReferenceLookupType, Set<string>>();
    for (const preparedRecord of preparedRecords) {
      this.collectAuditReferenceIds(
        preparedRecord.originalRecord,
        preparedRecord.screenName,
        referenceIdsByType,
      );
      this.collectAuditReferenceIds(
        preparedRecord.modifiedRecord,
        preparedRecord.screenName,
        referenceIdsByType,
      );
      this.collectAuditReferenceIds(
        preparedRecord.changedFields,
        preparedRecord.screenName,
        referenceIdsByType,
      );
    }
    const entries = await Promise.all(
      Array.from(referenceIdsByType.entries()).map(async ([lookupType, ids]) => [
        lookupType,
        await this.fetchAuditReferenceNameMap(lookupType, Array.from(ids)),
      ]),
    );
    return Object.fromEntries(entries) as AuditReferenceNameLookup;
  }
  private collectAuditReferenceIds(
    value: Prisma.JsonValue | null,
    screenName: string,
    referenceIdsByType: Map<AuditReferenceLookupType, Set<string>>,
  ): void {
    if (value === null) {
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        this.collectAuditReferenceIds(item, screenName, referenceIdsByType);
      }
      return;
    }
    if (!this.isJsonObject(value)) {
      return;
    }
    for (const [fieldName, fieldValue] of Object.entries(value)) {
      const normalizedFieldValue = (fieldValue ?? null) as Prisma.JsonValue;
      const lookupType = this.resolveAuditFieldReferenceType(screenName, fieldName);
      if (!lookupType) {
        this.collectAuditReferenceIds(normalizedFieldValue, screenName, referenceIdsByType);
        continue;
      }
      if (this.isAuditDiffLeaf(normalizedFieldValue)) {
        this.collectAuditReferenceLeafId(normalizedFieldValue.from, lookupType, referenceIdsByType);
        this.collectAuditReferenceLeafId(normalizedFieldValue.to, lookupType, referenceIdsByType);
        continue;
      }
      this.collectAuditReferenceLeafId(normalizedFieldValue, lookupType, referenceIdsByType);
    }
  }
  private collectAuditReferenceLeafId(
    value: Prisma.JsonValue,
    lookupType: AuditReferenceLookupType,
    referenceIdsByType: Map<AuditReferenceLookupType, Set<string>>,
  ): void {
    if (value === null) {
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        this.collectAuditReferenceLeafId(item, lookupType, referenceIdsByType);
      }
      return;
    }
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
      return;
    }
    const normalizedValue = String(value).trim();
    if (!normalizedValue || !this.isValidAuditReferenceId(lookupType, normalizedValue)) {
      return;
    }
    const existingIds = referenceIdsByType.get(lookupType) ?? new Set<string>();
    existingIds.add(normalizedValue);
    referenceIdsByType.set(lookupType, existingIds);
  }
  private resolveAuditReferenceNames(
    value: Prisma.JsonValue | null,
    screenName: string,
    auditReferenceNameLookup: AuditReferenceNameLookup,
  ): Prisma.JsonValue | null {
    if (value === null) {
      return null;
    }
    if (Array.isArray(value)) {
      return value.map((item) =>
        this.resolveAuditReferenceNames(item, screenName, auditReferenceNameLookup),
      );
    }
    if (!this.isJsonObject(value)) {
      return value;
    }
    const transformedValue: Prisma.JsonObject = {};
    for (const [fieldName, fieldValue] of Object.entries(value)) {
      const normalizedFieldValue = (fieldValue ?? null) as Prisma.JsonValue;
      const lookupType = this.resolveAuditFieldReferenceType(screenName, fieldName);
      if (!lookupType) {
        transformedValue[fieldName] = this.resolveAuditReferenceNames(
          normalizedFieldValue,
          screenName,
          auditReferenceNameLookup,
        );
        continue;
      }
      if (this.isAuditDiffLeaf(normalizedFieldValue)) {
        transformedValue[fieldName] = {
          from: this.resolveAuditReferenceLeafValue(
            normalizedFieldValue.from,
            lookupType,
            auditReferenceNameLookup,
          ),
          to: this.resolveAuditReferenceLeafValue(
            normalizedFieldValue.to,
            lookupType,
            auditReferenceNameLookup,
          ),
        };
        continue;
      }
      transformedValue[fieldName] = this.resolveAuditReferenceLeafValue(
        normalizedFieldValue,
        lookupType,
        auditReferenceNameLookup,
      );
    }
    return transformedValue;
  }
  private resolveAuditReferenceLeafValue(
    value: Prisma.JsonValue,
    lookupType: AuditReferenceLookupType,
    auditReferenceNameLookup: AuditReferenceNameLookup,
  ): Prisma.JsonValue {
    if (value === null) {
      return null;
    }
    if (Array.isArray(value)) {
      return value.map((item) =>
        this.resolveAuditReferenceLeafValue(item, lookupType, auditReferenceNameLookup),
      );
    }
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
      return value;
    }
    const normalizedValue = String(value).trim();
    if (!normalizedValue) {
      return value;
    }
    return auditReferenceNameLookup[lookupType]?.get(normalizedValue) ?? value;
  }
  private resolveAuditFieldReferenceType(
    screenName: string,
    fieldName: string,
  ): AuditReferenceLookupType | null {
    const normalizedFieldName = this.normalizeAuditFieldLookup(fieldName);
    const screenResolver = SCREEN_AUDIT_FIELD_REFERENCE_TYPES.get(screenName);
    if (screenResolver?.has(normalizedFieldName)) {
      return screenResolver.get(normalizedFieldName) ?? null;
    }
    const globalType = GLOBAL_AUDIT_FIELD_REFERENCE_TYPES.get(normalizedFieldName);
    if (globalType) {
      return globalType;
    }
    return USER_STAMP_KEY_PATTERN.test(this.toSnakeCase(fieldName)) ? 'user' : null;
  }
  private isValidAuditReferenceId(lookupType: AuditReferenceLookupType, value: string): boolean {
    if (lookupType === 'tenderType') {
      return NUMERIC_ID_PATTERN.test(value);
    }
    return UUID_PATTERN.test(value);
  }
  private isAuditDiffLeaf(
    value: Prisma.JsonValue,
  ): value is Prisma.JsonObject & { from: Prisma.JsonValue; to: Prisma.JsonValue } {
    return (
      this.isJsonObject(value) &&
      Object.prototype.hasOwnProperty.call(value, 'from') &&
      Object.prototype.hasOwnProperty.call(value, 'to')
    );
  }
  private findAuditDisplayName(value: Prisma.JsonValue | null): string | null {
    if (!this.isJsonObject(value)) {
      return null;
    }
    for (const [fieldName, fieldValue] of Object.entries(value)) {
      const normalizedFieldValue = (fieldValue ?? null) as Prisma.JsonValue;
      if (
        !DISPLAY_FIELD_PATTERN.test(fieldName) ||
        fieldName.toLowerCase().startsWith('parent ') ||
        fieldName.toLowerCase().includes('contact')
      ) {
        continue;
      }
      if (
        normalizedFieldValue === null ||
        Array.isArray(normalizedFieldValue) ||
        this.isJsonObject(normalizedFieldValue)
      ) {
        continue;
      }
      const normalizedValue = String(normalizedFieldValue).trim();
      if (normalizedValue) {
        return normalizedValue;
      }
    }
    return null;
  }
  private async fetchAuditReferenceNameMap(
    lookupType: AuditReferenceLookupType,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (ids.length === 0) {
      return new Map<string, string>();
    }
    switch (lookupType) {
      case 'accountGroup': {
        const groups = await this.prisma.accGroupMaster.findMany({
          where: {
            accGroupId: {
              in: [...ids],
            },
          },
          select: {
            accGroupId: true,
            accGroupName: true,
          },
        });
        return new Map(groups.map((group) => [group.accGroupId, group.accGroupName]));
      }
      case 'area': {
        const areas = await this.prisma.areaMaster.findMany({
          where: {
            armId: {
              in: [...ids],
            },
          },
          select: {
            armId: true,
            armName: true,
          },
        });
        return new Map(areas.map((area) => [area.armId, area.armName]));
      }
      case 'branch':
        return this.getBranchNameByIds(ids);
      case 'category': {
        const categories = await this.prisma.categoryMaster.findMany({
          where: {
            categoryId: {
              in: [...ids],
            },
          },
          select: {
            categoryId: true,
            categoryName: true,
          },
        });
        return new Map(categories.map((category) => [category.categoryId, category.categoryName]));
      }
      case 'city': {
        const cities = await this.prisma.cityMaster.findMany({
          where: {
            ctmId: {
              in: [...ids],
            },
          },
          select: {
            ctmId: true,
            ctmName: true,
          },
        });
        return new Map(cities.map((city) => [city.ctmId, city.ctmName]));
      }
      case 'company': {
        const companies = await this.prisma.company.findMany({
          where: {
            compId: {
              in: [...ids],
            },
          },
          select: {
            compId: true,
            compName: true,
          },
        });
        return new Map(companies.map((company) => [company.compId, company.compName]));
      }
      case 'customer': {
        const customers = await this.prisma.customer.findMany({
          where: {
            cusId: {
              in: [...ids],
            },
          },
          select: {
            cusId: true,
            cusName: true,
            cusCode: true,
          },
        });
        return new Map(
          customers.map((customer) => [
            customer.cusId,
            customer.cusName?.trim() || customer.cusCode?.trim() || customer.cusId,
          ]),
        );
      }
      case 'customerGroup': {
        const groups = await this.prisma.custGroup.findMany({
          where: {
            cgrId: {
              in: [...ids],
            },
          },
          select: {
            cgrId: true,
            cgrName: true,
          },
        });
        return new Map(groups.map((group) => [group.cgrId, group.cgrName]));
      }
      case 'device': {
        const devices = await this.prisma.deviceMaster.findMany({
          where: { devId: { in: [...ids] } },
          select: { devId: true, devDeviceName: true, devCode: true, devDeviceUid: true },
        });
        return new Map(devices.map((device) => [device.devId, deviceDisplayName(device)]));
      }
      case 'employee': {
        // Deleted employees too: the history names whoever the row pointed at then.
        const employees = await this.prisma.employeeMaster.findMany({
          where: { empId: { in: [...ids] } },
          select: { empId: true, empName: true, empCode: true },
        });
        return new Map(
          employees.map((employee) => [
            employee.empId,
            employee.empName?.trim() || employee.empCode?.trim() || employee.empId,
          ]),
        );
      }
      case 'printPurpose': {
        const purposes = await this.prisma.printPurpose.findMany({
          where: { ppoId: { in: [...ids] } },
          select: { ppoId: true, ppoName: true },
        });
        return new Map(purposes.map((purpose) => [purpose.ppoId, purpose.ppoName]));
      }
      case 'printTemplate': {
        const templates = await this.prisma.printTemplate.findMany({
          where: { ptlId: { in: [...ids] } },
          select: { ptlId: true, ptlName: true, ptlCode: true },
        });
        return new Map(
          templates.map((template) => [
            template.ptlId,
            `${template.ptlName} (${template.ptlCode})`,
          ]),
        );
      }
      case 'printerProfile': {
        const printers = await this.prisma.printerProfile.findMany({
          where: { prfId: { in: [...ids] } },
          select: { prfId: true, prfName: true },
        });
        return new Map(printers.map((printer) => [printer.prfId, printer.prfName]));
      }
      case 'user':
        return this.getUserNameByIds(ids);
      case 'employeeDepartment': {
        const departments = await this.prisma.employeeDepartment.findMany({
          where: {
            edptId: {
              in: [...ids],
            },
          },
          select: {
            edptId: true,
            edptName: true,
          },
        });
        return new Map(departments.map((department) => [department.edptId, department.edptName]));
      }
      case 'employeeDesignation': {
        const designations = await this.prisma.employeeDesignation.findMany({
          where: {
            edId: {
              in: [...ids],
            },
          },
          select: {
            edId: true,
            edName: true,
          },
        });
        return new Map(designations.map((designation) => [designation.edId, designation.edName]));
      }
      case 'godownGroup': {
        const godownLocations = await this.prisma.godownLocation.findMany({
          where: {
            gdlId: {
              in: [...ids],
            },
          },
          select: {
            gdlId: true,
            gdlName: true,
            gdlParentId: true,
            gdlLevel: true,
            gdlSort: true,
          },
          orderBy: [{ gdlLevel: 'asc' }, { gdlSort: 'asc' }, { gdlName: 'asc' }],
        });
        const godownNameById = new Map<string, string>();
        for (const location of godownLocations) {
          if (!godownNameById.has(location.gdlId)) {
            godownNameById.set(location.gdlId, location.gdlName);
          }
        }
        return godownNameById;
      }
      case 'godownLocation': {
        const locations = await this.prisma.godownLocation.findMany({
          where: {
            gdlId: {
              in: [...ids],
            },
          },
          select: {
            gdlId: true,
            gdlName: true,
          },
        });
        return new Map(locations.map((location) => [location.gdlId, location.gdlName]));
      }
      case 'item': {
        const items = await this.prisma.itemMaster.findMany({
          where: {
            itemId: {
              in: [...ids],
            },
          },
          select: {
            itemId: true,
            itemNameEn: true,
          },
        });
        return new Map(items.map((item) => [item.itemId, item.itemNameEn]));
      }
      case 'itemBrand': {
        const brands = await this.prisma.itemBrandMaster.findMany({
          where: {
            brand_id: {
              in: [...ids],
            },
          },
          select: {
            brand_id: true,
            brand_name: true,
          },
        });
        return new Map(brands.map((brand) => [brand.brand_id, brand.brand_name]));
      }
      case 'itemGroup': {
        const groups = await this.prisma.itemGroupMaster.findMany({
          where: {
            itgId: {
              in: [...ids],
            },
          },
          select: {
            itgId: true,
            itgName: true,
          },
        });
        return new Map(groups.map((group) => [group.itgId, group.itgName]));
      }
      case 'itemSection': {
        const sections = await this.prisma.itemSectionMaster.findMany({
          where: {
            secId: {
              in: [...ids],
            },
          },
          select: {
            secId: true,
            secName: true,
          },
        });
        return new Map(sections.map((section) => [section.secId, section.secName]));
      }
      case 'itemTax': {
        // Every id this resolves — itg_default_tax_id, item_default_tax_id and
        // ith_tax_id — is a tax_rate_master id since
        // 20260912110000_repoint_items_to_tax_rate_master, which re-keyed the
        // items rather than copying ids. A log row written before it carries a
        // retired item_tax_master id, matches nothing here and shows the raw id.
        const taxes = await this.prisma.taxRateMaster.findMany({
          where: {
            taxId: {
              in: [...ids],
            },
          },
          select: {
            taxId: true,
            taxName: true,
          },
        });
        return new Map(taxes.map((tax) => [tax.taxId, tax.taxName]));
      }
      case 'ledger': {
        const ledgers = await this.prisma.accLedgerMaster.findMany({
          where: {
            ledId: {
              in: [...ids],
            },
          },
          select: {
            ledId: true,
            ledName: true,
          },
        });
        return new Map(ledgers.map((ledger) => [ledger.ledId, ledger.ledName]));
      }
      case 'state': {
        const states = await this.prisma.stateMaster.findMany({
          where: {
            stmId: {
              in: [...ids],
            },
          },
          select: {
            stmId: true,
            stmName: true,
          },
        });
        return new Map(states.map((state) => [state.stmId, state.stmName]));
      }
      case 'supplierGroup': {
        const groups = await this.prisma.supplierGroup.findMany({
          where: {
            spgId: {
              in: [...ids],
            },
          },
          select: {
            spgId: true,
            spgName: true,
          },
        });
        return new Map(groups.map((group) => [group.spgId, group.spgName]));
      }
      case 'tenderType': {
        const tenderTypeIds = ids.map((id) => Number(id)).filter((id) => Number.isInteger(id));
        const tenderTypes = await this.prisma.accTenderType.findMany({
          where: {
            ttmTypeId: {
              in: tenderTypeIds,
            },
          },
          select: {
            ttmTypeId: true,
            ttmTypeName: true,
          },
        });
        return new Map(
          tenderTypes.map((tenderType) => [
            tenderType.ttmTypeId.toString(),
            tenderType.ttmTypeName,
          ]),
        );
      }
      case 'unit': {
        const units = await this.prisma.unit.findMany({
          where: {
            unit_id: {
              in: [...ids],
            },
          },
          select: {
            unit_id: true,
            unit_name: true,
          },
        });
        return new Map(units.map((unit) => [unit.unit_id, unit.unit_name]));
      }
      case 'unitConversion': {
        // Child tables store iuc_id where the UI shows a unit, so resolve one
        // hop out to the unit behind the conversion.
        const conversions = await this.prisma.itemUnitConversion.findMany({
          where: {
            iucId: {
              in: [...ids],
            },
          },
          select: {
            iucId: true,
            unit: {
              select: {
                unit_name: true,
              },
            },
          },
        });
        return new Map(
          conversions.map((conversion) => [conversion.iucId, conversion.unit.unit_name]),
        );
      }
      case 'unitRate': {
        const unitRates = await this.prisma.itemPriceMaster.findMany({
          where: {
            ipmId: {
              in: [...ids],
            },
          },
          select: {
            ipmId: true,
            item: {
              select: {
                itemNameEn: true,
              },
            },
            // ipm_uc_unit_id is a FK to item_unit_conversion; the unit is one hop out.
            itemUnitConversion: {
              select: {
                unit: {
                  select: {
                    unit_name: true,
                  },
                },
              },
            },
            godown: {
              select: {
                gdlName: true,
              },
            },
          },
        });
        return new Map(
          unitRates.map((unitRate) => [
            unitRate.ipmId,
            [
              unitRate.item.itemNameEn,
              unitRate.itemUnitConversion.unit.unit_name,
              unitRate.godown?.gdlName,
            ]
              .filter(Boolean)
              .join(' / '),
          ]),
        );
      }
    }
  }
  /** A user's display name, else the login name (a blank display name is common). */
  private async getUserNameByIds(userIds: readonly string[]): Promise<Map<string, string>> {
    const users = await this.prisma.userMaster.findMany({
      where: {
        usrId: {
          in: [...userIds],
        },
      },
      select: {
        usrId: true,
        usrDisplayName: true,
        usrLoginName: true,
      },
    });
    return new Map(
      users.map((user) => [user.usrId, user.usrDisplayName?.trim() || user.usrLoginName]),
    );
  }
  private async getBranchNameByIds(branchIds: readonly string[]): Promise<Map<string, string>> {
    const branches = await this.prisma.branchMaster.findMany({
      where: {
        brId: {
          in: [...branchIds],
        },
      },
      select: {
        brId: true,
        brName: true,
      },
    });
    return new Map(branches.map((branch) => [branch.brId, branch.brName]));
  }
  private normalizeScreenType(screenType?: string): AuditScreenType {
    const normalizedScreenType = screenType?.trim().toLowerCase();
    switch (normalizedScreenType) {
      case undefined:
      case '':
      case 'other':
        return 'other';
      case 'master':
        return 'master';
      case 'transaction':
        return 'transaction';
      case 'settings':
        return 'settings';
      default:
        throwAuditLogInvalid(
          `Unsupported audit screen type: ${screenType}`,
          'screenType',
          AuditLogErrorCode.SCREEN_TYPE_UNSUPPORTED,
        );
    }
  }
  /**
   * The stored shape of a record: one key per label, in label order. A label the record
   * has no key for is stored as null, unless `presentFieldsOnly` (multi-table screens,
   * where most labels belong to another table's rows), when it is left out.
   */
  private projectAuditRecord(
    record: Prisma.JsonValue | null,
    auditFields: readonly AuditFieldDefinition[],
    presentFieldsOnly = false,
  ): Prisma.JsonValue | null {
    if (record === null || auditFields.length === 0 || !this.isJsonObject(record)) {
      return record;
    }
    const projectedRecord: Prisma.JsonObject = {};
    for (const auditField of auditFields) {
      const key = this.findAuditFieldSourceKey(record, auditField);
      if (key === null) {
        if (!presentFieldsOnly) {
          projectedRecord[auditField.targetFieldName] = null;
        }
        continue;
      }
      projectedRecord[auditField.targetFieldName] = record[key] ?? null;
    }
    return projectedRecord;
  }
  /** The record key a label reads: its first source column present, else the label itself. */
  private findAuditFieldSourceKey(
    record: Prisma.JsonObject,
    auditField: AuditFieldDefinition,
  ): string | null {
    for (const sourceFieldName of auditField.sourceFieldNames) {
      const sourceKey = this.findAuditFieldKey(record, sourceFieldName);
      if (sourceKey) {
        return sourceKey;
      }
    }
    return this.findAuditFieldKey(record, auditField.targetFieldName);
  }
  private findAuditFieldKey(record: Prisma.JsonObject, auditFieldName: string): string | null {
    const lookupTokens = new Set(this.buildAuditFieldLookupTokens(auditFieldName));
    if (lookupTokens.size === 0) {
      return null;
    }
    for (const key of Object.keys(record)) {
      const keyTokens = this.buildAuditFieldLookupTokens(key);
      if (keyTokens.some((token) => lookupTokens.has(token))) {
        return key;
      }
    }
    return null;
  }
  private buildAuditFieldLookupTokens(value: string): string[] {
    const normalizedValue = value.trim();
    if (!normalizedValue) {
      return [];
    }
    const normalizedSnake = this.toSnakeCase(normalizedValue);
    return Array.from(
      new Set(
        [
          this.normalizeAuditFieldLookup(normalizedValue),
          normalizedSnake,
          this.normalizeAuditFieldLookup(this.toCamelCase(normalizedSnake)),
        ].filter(Boolean),
      ),
    );
  }
  private extractAuditFields(screenAuditSql?: string | null): AuditFieldDefinition[] {
    const normalizedSql = screenAuditSql?.trim();
    if (!normalizedSql) {
      return [];
    }
    const selectClause = extractSelectList(normalizedSql);
    if (selectClause === null) {
      return [];
    }
    const fields = this.splitSelectClause(selectClause)
      .map((fieldExpression) => this.extractAuditFieldDefinition(fieldExpression))
      .filter((field): field is AuditFieldDefinition => Boolean(field));
    const seen = new Set<string>();
    return fields.filter((field) => {
      if (seen.has(field.targetFieldName)) {
        return false;
      }
      seen.add(field.targetFieldName);
      return true;
    });
  }
  private splitSelectClause(selectClause: string): string[] {
    return splitTopLevel(selectClause, ',');
  }
  private extractAuditFieldDefinition(fieldExpression: string): AuditFieldDefinition | null {
    const normalizedExpression = fieldExpression.trim();
    if (!normalizedExpression) {
      return null;
    }
    const explicitAliasMatch = normalizedExpression.match(
      /^(?<source>[\s\S]+?)\s+as\s+("(?<quotedAlias>[^"]+)"|(?<alias>[A-Za-z_][A-Za-z0-9_]*))\s*$/i,
    );
    if (explicitAliasMatch?.groups) {
      const targetFieldName =
        explicitAliasMatch.groups.quotedAlias ?? explicitAliasMatch.groups.alias ?? null;
      if (!targetFieldName) {
        return null;
      }
      const sourceFieldNames = this.extractSourceFieldNames(explicitAliasMatch.groups.source);
      return {
        sourceFieldName: sourceFieldNames[0] ?? null,
        sourceFieldNames,
        targetFieldName,
      };
    }
    const sourceFieldName = this.extractSourceFieldName(normalizedExpression);
    if (!sourceFieldName) {
      return null;
    }
    return {
      sourceFieldName,
      sourceFieldNames: [sourceFieldName],
      targetFieldName: sourceFieldName,
    };
  }
  /** Each argument's column for `COALESCE(a, b, …)`, else the one column the expression ends in. */
  private extractSourceFieldNames(expression: string): string[] {
    const coalesceArguments = coalesceArgumentsOf(expression);
    if (coalesceArguments) {
      return coalesceArguments
        .map((argument) => this.extractSourceFieldName(argument))
        .filter((fieldName): fieldName is string => Boolean(fieldName));
    }
    const sourceFieldName = this.extractSourceFieldName(expression);
    return sourceFieldName ? [sourceFieldName] : [];
  }
  private extractSourceFieldName(expression: string): string | null {
    const expressionWithoutCast = expression
      .trim()
      .replace(/::\s*("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)(\[\])?\s*$/g, '')
      .trim();
    const quotedIdentifierMatch = expressionWithoutCast.match(/"([^"]+)"\s*$/);
    if (quotedIdentifierMatch) {
      return quotedIdentifierMatch[1];
    }
    const identifierMatch = expressionWithoutCast.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/);
    return identifierMatch?.[1] ?? null;
  }
  private toSnakeCase(value: string): string {
    return this.normalizeAuditFieldLookup(value.replace(/([a-z0-9])([A-Z])/g, '$1_$2'));
  }
  private toCamelCase(value: string): string {
    const normalized = this.normalizeAuditFieldLookup(value);
    if (!normalized) {
      return '';
    }
    return normalized
      .split('_')
      .filter(Boolean)
      .map((segment, index) =>
        index === 0 ? segment : `${segment.charAt(0).toUpperCase()}${segment.slice(1)}`,
      )
      .join('');
  }
  private normalizeAuditFieldLookup(value: string): string {
    return normalizeAuditFieldLookupToken(value);
  }
  private computeChangedFields(
    originalRecord: Prisma.JsonValue | null,
    modifiedRecord: Prisma.JsonValue | null,
  ): Prisma.JsonValue | null {
    const diff = this.computeJsonDiff(originalRecord, modifiedRecord);
    return diff ?? null;
  }
  private computeJsonDiff(
    left: Prisma.JsonValue | null,
    right: Prisma.JsonValue | null,
  ): Prisma.JsonValue | undefined {
    if (this.areJsonValuesEqual(left, right)) {
      return undefined;
    }
    if (this.isJsonObject(left) && this.isJsonObject(right)) {
      const diff: Prisma.JsonObject = {};
      const keys = new Set<string>([...Object.keys(left), ...Object.keys(right)]);
      for (const key of keys) {
        const hasLeft = Object.prototype.hasOwnProperty.call(left, key);
        const hasRight = Object.prototype.hasOwnProperty.call(right, key);
        const leftValue = hasLeft ? (left[key] as Prisma.JsonValue) : null;
        const rightValue = hasRight ? (right[key] as Prisma.JsonValue) : null;
        const childDiff = this.computeJsonDiff(leftValue, rightValue);
        if (childDiff !== undefined) {
          diff[key] = childDiff;
        }
      }
      return Object.keys(diff).length > 0 ? diff : undefined;
    }
    return {
      from: left ?? null,
      to: right ?? null,
    };
  }
  private areJsonValuesEqual(
    left: Prisma.JsonValue | null,
    right: Prisma.JsonValue | null,
  ): boolean {
    if (left === right) {
      return true;
    }
    if (left === null || right === null) {
      return false;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      if (left.length !== right.length) {
        return false;
      }
      for (let index = 0; index < left.length; index += 1) {
        if (!this.areJsonValuesEqual(left[index], right[index])) {
          return false;
        }
      }
      return true;
    }
    if (this.isJsonObject(left) && this.isJsonObject(right)) {
      const leftKeys = Object.keys(left);
      const rightKeys = Object.keys(right);
      if (leftKeys.length !== rightKeys.length) {
        return false;
      }
      for (const key of leftKeys) {
        if (!Object.prototype.hasOwnProperty.call(right, key)) {
          return false;
        }
        if (
          !this.areJsonValuesEqual(left[key] as Prisma.JsonValue, right[key] as Prisma.JsonValue)
        ) {
          return false;
        }
      }
      return true;
    }
    return false;
  }
  private isJsonObject(value: Prisma.JsonValue | null): value is Prisma.JsonObject {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }
  private toJsonInput(
    value: unknown,
  ): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return Prisma.JsonNull;
    }
    return this.normalizeJsonValue(value) as Prisma.InputJsonValue;
  }
  private toNullableJson(value: unknown): Prisma.JsonValue | null {
    if (value === undefined || value === null) {
      return null;
    }
    return this.normalizeJsonValue(value);
  }
  private normalizeJsonValue(value: unknown): Prisma.JsonValue {
    return JSON.parse(
      JSON.stringify(value, (_key, nestedValue: unknown) =>
        typeof nestedValue === 'bigint' ? nestedValue.toString() : nestedValue,
      ),
    ) as Prisma.JsonValue;
  }
  private normalizePk(value: string | number | bigint | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const normalized = String(value).trim();
    return normalized || null;
  }
  private normalizeOptionalText(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const normalized = value.trim();
    return normalized || null;
  }
  private normalizeUuid(value: string | number | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const normalized = String(value).trim();
    if (!normalized) {
      return null;
    }
    return UUID_PATTERN.test(normalized) ? normalized : null;
  }
  private resolveAuditUserId(providedUserId: string | number | null | undefined): string | null {
    const explicitUserId = this.normalizeUuid(providedUserId);
    if (explicitUserId) {
      return explicitUserId;
    }
    return this.normalizeUuid(this.requestContextService.getUserId());
  }
  private resolveAuditIpAddress(): string | null {
    const requestIpAddress = this.requestContextService.getIpAddress();
    return this.normalizeIpAddress(requestIpAddress);
  }
  private normalizeIpAddress(value: string | null | undefined): string | null {
    if (!value) {
      return null;
    }
    const normalized = value.trim();
    if (!normalized) {
      return null;
    }
    return isIP(normalized) === 0 ? null : normalized;
  }
}

// ─── Audit field SQL scanning (review list 11-19 G1) ─────────────────────────
//
// The label SQL is read, never run: its select list says which record keys are kept and
// what they are called. Quoted text ('…' literals, "…" labels) and bracketed text ((…)
// sub-queries and calls, […] subscripts) are skipped, so a label such as "Fin Year From"
// or a sub-query's own FROM can neither end the select list nor split a field.

/**
 * Calls `visit(index, depth)` for every character outside quotes, `depth` being the
 * count of ( and [ open BEFORE that character. Stops early when `visit` returns true.
 * A doubled quote ('' or "") inside quotes closes and reopens, which reads the same.
 */
function scanUnquoted(text: string, visit: (index: number, depth: number) => boolean | void): void {
  let depth = 0;
  let quote: "'" | '"' | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote !== null) {
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (visit(index, depth) === true) {
      return;
    }
    if (character === '(' || character === '[') {
      depth += 1;
    } else if ((character === ')' || character === ']') && depth > 0) {
      depth -= 1;
    }
  }
}

/** `text` cut at every top-level `separator` (outside quotes and brackets), trimmed, blanks dropped. */
function splitTopLevel(text: string, separator: string): string[] {
  const cuts: number[] = [];
  scanUnquoted(text, (index, depth) => {
    if (depth === 0 && text[index] === separator) {
      cuts.push(index);
    }
  });
  const parts: string[] = [];
  let start = 0;
  for (const cut of [...cuts, text.length]) {
    const part = text.slice(start, cut).trim();
    if (part) {
      parts.push(part);
    }
    start = cut + 1;
  }
  return parts;
}

const SQL_WORD_CHARACTER = /[A-Za-z0-9_$]/;

/**
 * The select list of `SELECT <list> FROM …`: everything up to the first FROM keyword
 * outside quotes and brackets. Null when the text is not a SELECT or has no such FROM.
 */
export function extractSelectList(sql: string): string | null {
  const head = /^\s*select\s+/i.exec(sql);
  if (!head) {
    return null;
  }
  const body = sql.slice(head[0].length);
  let end = -1;
  scanUnquoted(body, (index, depth) => {
    if (
      depth === 0 &&
      body.slice(index, index + 4).toLowerCase() === 'from' &&
      !SQL_WORD_CHARACTER.test(body[index - 1] ?? ' ') &&
      !SQL_WORD_CHARACTER.test(body[index + 4] ?? ' ')
    ) {
      end = index;
      return true;
    }
    return false;
  });
  if (end < 0) {
    return null;
  }
  const selectList = body.slice(0, end).trim();
  return selectList || null;
}

/** The arguments of an expression that is exactly `COALESCE( … )` (any case, optional cast), else null. */
function coalesceArgumentsOf(expression: string): string[] | null {
  const text = expression
    .trim()
    .replace(/::\s*("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)(\[\])?\s*$/, '')
    .trim();
  const head = /^coalesce\s*\(/i.exec(text);
  if (!head || !text.endsWith(')')) {
    return null;
  }
  const open = head[0].length - 1;
  let close = -1;
  scanUnquoted(text, (index, depth) => {
    if (index > open && depth === 1 && text[index] === ')') {
      close = index;
      return true;
    }
    return false;
  });
  // The paren that closes COALESCE must be the last character: "COALESCE(a) + b" is not one.
  if (close !== text.length - 1) {
    return null;
  }
  return splitTopLevel(text.slice(open + 1, close), ',');
}

/** Notes 119: an audit refusal — the same 400 and message as before, with its code. */
function throwAuditLogInvalid(message: string, field: string, code: AuditLogErrorCode): never {
  throwBadRequest<AuditLogErrorDetail>(message, [{ field, message, code }]);
}
