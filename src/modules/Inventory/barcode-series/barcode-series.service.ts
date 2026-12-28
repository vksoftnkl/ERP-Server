import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import {
  DEFAULT_ACTOR,
  throwConflict,
  throwUnprocessable,
  type ModuleErrorDetail,
} from 'src/common/utils/module-shared.utils';
import { AppSettingsErrorCode } from '../../settings/appSettings/types/app-settings-error-codes';
import {
  AUTO_BARCODE_DEFAULT_LENGTH,
  AUTO_BARCODE_DIGITS_KEY,
  AUTO_BARCODE_KEY,
  AUTO_BARCODE_LENGTH_KEY,
  WEIGHT_BARCODE_KEY,
  barcodeOf,
  firstDigitsOk,
  afterWeightLabels,
  isWeightLabel,
  rangeHitsWeightRule,
  rangeIsWeightLabels,
  rangeTotal,
  weightRuleOf,
  type WeightRule,
} from './barcode-series.rules';

type Client = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>;
type Params = Record<string, string | number>;

/** App Settings (menu 246): its Edit tick guards the three settings. */
export const APP_SETTINGS_MENU_ID = 246;

/** Two saves of first digits at once are judged one after the other. */
const SERIES_LOCK = 'inventory.item_barcode_series';

export interface AutoBarcodeSettings {
  enabled: boolean;
  /** Null when not set. */
  digits: string | null;
  length: number;
}

interface SeriesRow {
  id: string;
  branchId: string;
  serverKey: string;
  digits: string;
  length: number;
  lastNo: number;
  /** Its place by age: made earlier (then by id) = lower. */
  rank: number;
  branchName: string;
  companyId: string;
  companyName: string;
  synced: boolean;
}

/** Why a branch cannot get numbers now. */
export type SeriesProblem =
  | 'NO_DIGITS'
  | 'OTHER_SERVER'
  | 'DIGITS_CLASH'
  | 'WAIT_SYNC'
  | 'NONE_LEFT';

export interface SeriesState {
  settings: AutoBarcodeSettings;
  /** This server's counter of the branch's current digits and length; null = none. */
  row: { id: string; digits: string; length: number; lastNo: number } | null;
  total: number;
  problem: { code: SeriesProblem; params: Params } | null;
}

export interface UsedByOther {
  branchName: string;
  companyName: string | null;
  firstDigits: string;
  length: number;
}

const ANOTHER_COMPANY = 'Another company';
/** Candidates looked at in one read. */
const CANDIDATE_BLOCK = 500;
/** Reads before a range full of other barcodes counts as used up: 100,000 numbers. */
const MAX_LOOKS = 200;

/**
 * The counter of the barcodes made at print. One row per branch, database
 * server, first digits and length; only the server named in the row gives its
 * numbers (plan 3.4). Overlapping first digits are found inside THIS database
 * only: another shop's own server never sends its rows here (vknex-dbsync does
 * not pass them on), so there every shop needs first digits of its own by hand.
 */
@Injectable()
export class BarcodeSeriesService {
  constructor(private readonly requestContext: RequestContextService) {}

  /** The number PostgreSQL gives each installation. 19 digits, so text. */
  async serverKey(client: Client): Promise<string> {
    const [row] = await client.$queryRaw<{ key: string }[]>`
      SELECT system_identifier::text AS key FROM pg_control_system()`;
    return row.key;
  }

  async settings(
    client: Client,
    companyId: string,
    branchId: string,
  ): Promise<AutoBarcodeSettings> {
    const rows = await client.$queryRaw<{ key: string; value: string | null }[]>`
      SELECT out_asd_key AS key,
             CASE WHEN out_asd_key = ${AUTO_BARCODE_KEY} THEN out_effective_value::boolean::text
                  ELSE btrim(out_effective_value) END AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key IN (${AUTO_BARCODE_KEY}, ${AUTO_BARCODE_LENGTH_KEY}, ${AUTO_BARCODE_DIGITS_KEY})`;
    const value = (key: string) => rows.find((row) => row.key === key)?.value ?? null;
    return {
      enabled: value(AUTO_BARCODE_KEY) === 'true',
      digits: value(AUTO_BARCODE_DIGITS_KEY) || null,
      length: Number(value(AUTO_BARCODE_LENGTH_KEY)) || AUTO_BARCODE_DEFAULT_LENGTH,
    };
  }

  /** The branch's counter and what stands in its way. `lock`: hold the branch's counters to the end of the transaction. */
  async state(
    client: Client,
    companyId: string,
    askedBranchId: string,
    lock = false,
  ): Promise<SeriesState> {
    // Compared with the rows below, and the database answers ids in small letters.
    const branchId = askedBranchId.toLowerCase();
    if (lock) {
      await this.lockBranch(client, branchId);
    }
    const settings = await this.settings(client, companyId, branchId);
    const none = (code: SeriesProblem, params: Params = {}): SeriesState => ({
      settings,
      row: null,
      total: 0,
      problem: { code, params },
    });
    if (!settings.digits) {
      return none('NO_DIGITS');
    }
    const serverKey = await this.serverKey(client);
    const { digits, length } = settings;
    const rows = await this.liveRows(client, length);
    const row = rows.find(
      (r) => r.serverKey === serverKey && r.branchId === branchId && r.digits === digits,
    );
    if (!row) {
      return none('OTHER_SERVER', { digits });
    }
    const total = rangeTotal(digits, length);
    const answer = (code?: SeriesProblem, params: Params = {}): SeriesState => ({
      settings,
      row: { id: row.id, digits, length, lastNo: row.lastNo },
      total,
      problem: code ? { code, params } : null,
    });
    // Two shops set the same digits offline: the older row keeps them (plan 3.5).
    const older = rows.find((r) => this.clash(r, row) && r.rank < row.rank);
    if (older) {
      return answer('DIGITS_CLASH', {
        branch: this.nameOf(older, branchId),
        digits: older.digits,
      });
    }
    if (row.lastNo === 0 && !row.synced && (await this.isSyncingShop(client))) {
      return answer('WAIT_SYNC', { digits });
    }
    const weightRules = await this.weightRules(client);
    return row.lastNo >= total ||
      weightRules.some((rule) => rangeIsWeightLabels(rule, digits, length))
      ? answer('NONE_LEFT', { total, digits })
      : answer();
  }

  /** The first digits other branches hold, for App Settings. */
  async usedByOthers(client: Client, branchId: string): Promise<UsedByOther[]> {
    const seen = new Map<string, UsedByOther>();
    for (const row of await this.liveRows(client)) {
      if (row.branchId === branchId.toLowerCase()) {
        continue;
      }
      const visible = this.maySee(row);
      seen.set(`${row.branchId}|${row.digits}|${row.length}`, {
        branchName: visible ? row.branchName : ANOTHER_COMPANY,
        companyName: visible ? row.companyName : null,
        firstDigits: row.digits,
        length: row.length,
      });
    }
    return [...seen.values()];
  }

  /**
   * The next `count` numbers nobody uses, after the last one given (plan 3.6).
   * Fewer than `count` = the range ends there, or the next 100,000 numbers are taken: other first
   * digits are the answer to both. Takes nothing: `advance` does.
   */
  async freeNumbers(
    client: Client,
    series: NonNullable<SeriesState['row']>,
    count: number,
  ): Promise<{ runningNo: number; barcode: string }[]> {
    const { digits, length } = series;
    const total = rangeTotal(digits, length);
    const weightRules = await this.weightRules(client);
    const free: { runningNo: number; barcode: string }[] = [];
    let from = series.lastNo + 1;
    for (let looks = 0; free.length < count && looks < MAX_LOOKS; looks += 1) {
      from = afterWeightLabels(weightRules, digits, length, from);
      if (from > total) {
        break;
      }
      const block = Array.from({ length: Math.min(CANDIDATE_BLOCK, total - from + 1) }, (_, i) => ({
        runningNo: from + i,
        barcode: barcodeOf(digits, length, from + i),
      }));
      const taken = await this.taken(
        client,
        block.map((entry) => entry.barcode),
      );
      free.push(
        ...block.filter(
          ({ barcode }) =>
            !taken.has(barcode) && !weightRules.some((rule) => isWeightLabel(rule, barcode)),
        ),
      );
      from += CANDIDATE_BLOCK;
    }
    return free.slice(0, count);
  }

  /**
   * Which of these codes are in use, in any company: an EAN (a deleted one too:
   * its stickers may still be on the shelf), an item's Barcode box or Item Code,
   * a batch number, a coupon. The codes are digits, so letter case cannot matter.
   */
  async taken(client: Client, codes: readonly string[]): Promise<Set<string>> {
    const list = [...codes];
    const rows = await client.$queryRaw<{ code: string }[]>`
      SELECT btrim(ean_code) AS code FROM inventory.item_ean_codes WHERE ean_code = ANY(${list}::text[])
      UNION
      SELECT btrim(item_default_barcode) FROM inventory.item_master WHERE btrim(item_default_barcode) = ANY(${list}::text[])
      UNION
      SELECT btrim(item_code) FROM inventory.item_master WHERE btrim(item_code) = ANY(${list}::text[])
      UNION
      SELECT slt_key_batch FROM stock.stock_lot WHERE slt_key_batch = ANY(${list}::text[]) AND slt_is_deleted = false
      UNION
      SELECT upper(lcp_code) FROM sales.loyalty_coupon WHERE upper(lcp_code) = ANY(${list}::text[]) AND lcp_is_deleted = false`;
    return new Set(rows.map((row) => row.code));
  }

  async advance(client: Client, seriesId: string, lastNo: number): Promise<void> {
    await client.$executeRaw`
      UPDATE inventory.item_barcode_series
         SET ibs_last_no = ${lastNo}::bigint, ibs_modified_on = now(), ibs_modified_by = ${this.actor()}::uuid
       WHERE ibs_id = ${seriesId}::uuid`;
  }

  /** One save (or reset) of App Settings: tell it each entry before the write, then `finish` after the last. */
  settingsSave(client: Client, startedAt: number): BarcodeSettingsSave {
    return new BarcodeSettingsSave(this, client, this.requestContext.getUserId(), startedAt);
  }

  // ─── For BarcodeSettingsSave ──────────────────────────────────────────────

  async lockSeries(client: Client): Promise<void> {
    await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${SERIES_LOCK}))`;
  }

  /**
   * THE lock of a branch's counters, whichever first digits it has: a print holds it from before
   * it reads the settings, a save from before it changes them. A print holds one branch only and
   * saves come one by one (lockSeries), so they never wait for each other in a circle.
   */
  async lockBranch(client: Client, branchId: string): Promise<void> {
    await client.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext(${SERIES_LOCK}), hashtext(${branchId.toLowerCase()}))`;
  }

  /** The branches a setting written at this target can reach; above a branch only those with first digits of their own. */
  async branchesOf(
    client: Client,
    companyId: string | null,
    branchId: string | null,
  ): Promise<{ companyId: string; branchId: string }[]> {
    return client.$queryRaw`
      SELECT b.br_comp_id AS "companyId", b.br_id AS "branchId"
        FROM public.branch_master b
       WHERE CASE WHEN ${branchId}::uuid IS NOT NULL THEN b.br_id = ${branchId}::uuid
                  ELSE b.br_is_deleted = false
                   AND (${companyId}::uuid IS NULL OR b.br_comp_id = ${companyId}::uuid)
                   AND EXISTS (SELECT 1 FROM public.app_setting_value v
                                WHERE v.asv_branch_id = b.br_id AND v.asv_setting_key = ${AUTO_BARCODE_DIGITS_KEY}
                                  AND v.asv_is_deleted = false) END`;
  }

  /**
   * After a save changed what a branch's digits or length come to (plan 4.6):
   * the counter of the new range is found again with its old count, or made,
   * and a counter that never gave a number and is not used now is dropped.
   */
  async moveBranch(
    client: Client,
    place: { companyId: string; branchId: string },
    before: AutoBarcodeSettings,
    digitsSaved: boolean,
    field: string,
  ): Promise<void> {
    const { branchId } = place;
    const { digits, length } = await this.settings(client, place.companyId, branchId);
    const serverKey = await this.serverKey(client);
    const rows = await this.liveRows(client);
    const mine = rows.filter((r) => r.branchId === branchId && r.serverKey === serverKey);
    const current = digits
      ? mine.find((r) => r.digits === digits && r.length === length)
      : undefined;
    const changed = digits !== before.digits || length !== before.length;

    // A page saved again unchanged, or a length changed here for digits that belong to
    // another server, ties nothing to this server.
    const ofAnotherServer =
      !current &&
      (digitsSaved
        ? !changed &&
          rows.some((r) => r.branchId === branchId && r.digits === digits && r.length === length)
        : !mine.some((r) => r.digits === digits));
    if (digits && !ofAnotherServer && (changed || !current)) {
      const range = { branchId, serverKey, digits, length };
      const other = rows.find((r) => this.clash(r, range) && (!current || r.rank < current.rank));
      if (other) {
        const branch = this.nameOf(other, branchId);
        throwConflict<ModuleErrorDetail & { params: Params }>('First digits already used', [
          {
            field,
            code: AppSettingsErrorCode.BARCODE_DIGITS_TAKEN,
            message: `${branch} already uses ${other.digits}. Choose others.`,
            params: { branch, digits: other.digits },
          },
        ]);
      }
      const weight = (await this.weightRules(client)).find((rule) =>
        rangeHitsWeightRule(rule, digits, length),
      );
      if (weight) {
        throwUnprocessable<ModuleErrorDetail & { params: Params }>('Invalid setting value', [
          {
            field,
            code: AppSettingsErrorCode.BARCODE_DIGITS_WEIGHT,
            message: `Barcodes of ${length} digits starting with ${weight.prefix} are read as weight labels. Choose others.`,
            params: { length, prefix: weight.prefix },
          },
        ]);
      }
      if (!current) {
        await client.$executeRaw`
          INSERT INTO inventory.item_barcode_series
                 (ibs_company_id, ibs_branch_id, ibs_server_key, ibs_first_digits, ibs_length, ibs_created_by)
          VALUES (${place.companyId}::uuid, ${branchId}::uuid, ${serverKey}, ${digits}, ${length}, ${this.actor()}::uuid)`;
      }
    }
    await client.$executeRaw`
      UPDATE inventory.item_barcode_series
         SET ibs_is_deleted = true, ibs_modified_on = now(), ibs_modified_by = ${this.actor()}::uuid
       WHERE ibs_server_key = ${serverKey} AND ibs_branch_id = ${branchId}::uuid
         AND ibs_is_deleted = false AND ibs_last_no = 0
         AND (ibs_first_digits, ibs_length) IS DISTINCT FROM (${digits}::text, ${length}::int)`;
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  private actor(): string {
    return this.requestContext.getUserId() ?? DEFAULT_ACTOR;
  }

  private async liveRows(client: Client, length: number | null = null): Promise<SeriesRow[]> {
    const rows = await client.$queryRaw<
      (Omit<SeriesRow, 'lastNo' | 'rank'> & { lastNo: bigint })[]
    >`
      SELECT s.ibs_id AS id, s.ibs_branch_id AS "branchId", s.ibs_server_key AS "serverKey",
             s.ibs_first_digits AS digits, s.ibs_length::int AS length, s.ibs_last_no AS "lastNo",
             s.ibs_sync_date IS NOT NULL AS synced,
             b.br_name AS "branchName", c.comp_id AS "companyId", c.comp_name AS "companyName"
        FROM inventory.item_barcode_series s
        JOIN public.branch_master b ON b.br_id = s.ibs_branch_id
        JOIN public.companys c ON c.comp_id = s.ibs_company_id
       WHERE s.ibs_is_deleted = false AND (${length}::int IS NULL OR s.ibs_length = ${length}::int)
       ORDER BY s.ibs_created_on, s.ibs_id`;
    // At most 10^12: a JS number holds it exactly.
    return rows.map((row, rank) => ({ ...row, rank, lastNo: Number(row.lastNo) }));
  }

  /** Same length, one begins with the other, and not the same branch on the same server. */
  private clash(
    a: Pick<SeriesRow, 'branchId' | 'serverKey' | 'digits' | 'length'>,
    b: Pick<SeriesRow, 'branchId' | 'serverKey' | 'digits' | 'length'>,
  ): boolean {
    return (
      a.length === b.length &&
      (a.branchId !== b.branchId || a.serverKey !== b.serverKey) &&
      (a.digits.startsWith(b.digits) || b.digits.startsWith(a.digits))
    );
  }

  /** A login bound to a company sees that company's branches; one bound to none sees all. */
  private maySee(row: SeriesRow): boolean {
    const home = this.requestContext.getHomeCompanyId();
    return !home || home === row.companyId;
  }

  private nameOf(row: SeriesRow, branchId: string): string {
    if (row.branchId === branchId) {
      return 'This branch on another server';
    }
    return this.maySee(row) ? row.branchName : ANOTHER_COMPANY;
  }

  /**
   * A shop server that syncs: some company or branch has been to the main
   * server, and this is not the main server itself, which carries vknex-dbsync's
   * capture trigger. A single shop without sync is never one (plan 3.5).
   */
  async isSyncingShop(client: Client): Promise<boolean> {
    const [row] = await client.$queryRaw<{ shop: boolean }[]>`
      SELECT (EXISTS (SELECT 1 FROM public.companys WHERE comp_sync_date IS NOT NULL)
              OR EXISTS (SELECT 1 FROM public.branch_master WHERE br_sync_date IS NOT NULL))
         AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_vknex_sync_capture') AS shop`;
    return row.shop;
  }

  /** The weight label rule of every live branch, as its bill reads it. */
  private async weightRules(client: Client): Promise<WeightRule[]> {
    const rows = await client.$queryRaw<{ value: string | null }[]>`
      SELECT DISTINCT e.out_effective_value AS value
        FROM public.branch_master b
       CROSS JOIN LATERAL public.fn_app_settings_effective(b.br_comp_id, b.br_id, NULL::uuid, NULL::uuid) e
       WHERE b.br_is_deleted = false AND e.out_asd_key = ${WEIGHT_BARCODE_KEY}`;
    return rows.map((row) => weightRuleOf(row.value)).filter((rule): rule is WeightRule => !!rule);
  }
}

/**
 * A save of these settings is over in this time or refused: a print may hold the branch, and
 * after 15 s the app answers 408 (TimeoutInterceptor) while the save would still go through.
 */
const SAVE_LIMIT_MS = 12_000;

const isLockTimeout = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2010' &&
  error.meta?.code === '55P03';

/** The three settings inside one App Settings save: right, first-digits rules, then the counters. */
export class BarcodeSettingsSave {
  private readonly places = new Map<
    string,
    {
      companyId: string;
      branchId: string;
      before: AutoBarcodeSettings;
      digitsSaved: boolean;
      field: string;
    }
  >();
  private started = false;

  constructor(
    private readonly series: BarcodeSeriesService,
    private readonly client: Client,
    private readonly userId: string | null,
    /** Before the transaction was asked for: waiting for a connection counts too. */
    private readonly startedAt: number,
  ) {}

  /** Before an entry of one of the three keys is written. `value` undefined = a reset. */
  async entry(
    target: { key: string; scope: string; companyId: string | null; branchId: string | null },
    value: string | null | undefined,
    field: string,
  ): Promise<void> {
    if (!this.started) {
      this.started = true;
      await assertMenuRight(this.client, {
        userId: this.userId,
        menuId: APP_SETTINGS_MENU_ID,
        right: 'edit',
        codePrefix: 'APP_SETTING',
        action: 'change the barcode settings',
      });
      await this.lock(field, () => this.series.lockSeries(this.client));
    }
    if (target.key === AUTO_BARCODE_KEY) {
      return;
    }
    const isDigits = target.key === AUTO_BARCODE_DIGITS_KEY;
    if (isDigits && value !== undefined) {
      this.assertDigits(target.scope, value, field);
    }
    for (const place of await this.series.branchesOf(
      this.client,
      target.companyId,
      target.branchId,
    )) {
      const seen = this.places.get(place.branchId);
      if (!seen) {
        await this.lock(field, () => this.series.lockBranch(this.client, place.branchId));
        const before = await this.series.settings(this.client, place.companyId, place.branchId);
        this.places.set(place.branchId, { ...place, before, digitsSaved: isDigits, field });
      } else if (isDigits) {
        Object.assign(seen, { digitsSaved: true, field });
      }
    }
  }

  /** After the last write: the counters follow what the settings now come to. */
  async finish(): Promise<void> {
    for (const { before, digitsSaved, field, ...place } of this.places.values()) {
      await this.series.moveBranch(this.client, place, before, digitsSaved, field);
    }
    if (this.started) {
      this.timeLeft('asvValue');
    }
  }

  /** Waits for the lock no longer than the save has left. */
  private async lock(field: string, take: () => Promise<void>): Promise<void> {
    const limit = String(this.timeLeft(field));
    await this.client.$queryRaw`SELECT set_config('lock_timeout', ${limit}, true)`;
    try {
      await take();
    } catch (error) {
      if (isLockTimeout(error)) {
        this.refuseBusy(field);
      }
      throw error;
    }
  }

  private timeLeft(field: string): number {
    const left = this.startedAt + SAVE_LIMIT_MS - Date.now();
    return left > 0 ? left : this.refuseBusy(field);
  }

  private refuseBusy(field: string): never {
    throwConflict<ModuleErrorDetail>('Barcodes are busy', [
      {
        field,
        code: AppSettingsErrorCode.BARCODE_BUSY,
        message: 'Barcodes are being made at this branch: nothing was saved, try again',
      },
    ]);
  }

  private assertDigits(scope: string, value: string | null, field: string): void {
    const refuse = (message: string, rule?: string): never =>
      throwUnprocessable<ModuleErrorDetail & { rule?: string }>('Invalid setting value', [
        {
          field,
          code: AppSettingsErrorCode.BARCODE_DIGITS_INVALID,
          message,
          ...(rule ? { rule } : {}),
        },
      ]);
    // One value for a company would give every branch the same digits.
    if (scope !== 'BRANCH') {
      refuse('First digits belong to one branch: they are set at BRANCH scope only.', 'SCOPE');
    }
    if (value && !firstDigitsOk(value)) {
      refuse(`"${value}": first digits are 1 to 3 digits and do not start with 0.`);
    }
  }
}
