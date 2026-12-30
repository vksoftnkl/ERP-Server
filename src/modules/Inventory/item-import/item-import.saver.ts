import { ConflictException, HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ImportProblem } from 'src/common/master-import/import-types';
import { wordedProblem } from 'src/common/master-import/import-problems';
import {
  isLockTimeoutError,
  isPrismaErrorCode,
  throwConflict,
  throwUnprocessable,
} from 'src/common/utils/module-service.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import {
  ITEM_BRAND_SHORT_SERIES,
  ITEM_GROUP_SHORT_SERIES,
  lockCodeSeries,
} from 'src/modules/settings/shared/code-series-lock';
import { SaveItemBrandDto } from '../items-brand-master/dto/save-item-brand.dto';
import { ItemsBrandMasterService } from '../items-brand-master/items-brand-master.service';
import { SaveItemGroupDto } from '../items-group-master/dto/save-item-group.dto';
import { ItemsGroupMasterService } from '../items-group-master/items-group-master.service';
import type { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import { ItemsMasterService, uniqueLockKeys } from '../items-master/items-master.service';
import { findMastersByKey, itemProblem, KIND_COLUMN, KIND_WORD, type NewMasterRef } from './item-import.new-masters';
import type { ItemImportResult, ItemImportRunPayload, NewMasterKind } from './types/item-import-api.types';
import { ItemImportErrorCode as Code } from './types/item-import-error-codes';

/**
 * Item Import (plan 2026-12-29): one request = ONE transaction. The approved new groups and brands
 * are created first, then every item through the Item card's composite save; if any of them fails,
 * nothing of the request is saved.
 */

/** 5,000 items take about 4 minutes on the dev machine; a slow shop PC gets this long. */
export const IMPORT_TX_MS = 15 * 60_000;
/** The longest one wait for another save's lock. */
const LOCK_WAIT_MS = 30_000;
/** Someone may create one of the new masters while the import waits: look again and link to it. */
const MAX_TRIES = 3;

/** One row to save: its DTO, and the new masters it names (NEW_MASTER_ID in the DTO). */
export interface ImportSaveRow {
  rowNo: number;
  dto: SaveItemCompositeDto;
  newMasters: readonly NewMasterRef[];
}

export interface ImportSaveAnswer {
  results: ItemImportResult[];
  created: ItemImportRunPayload['created'];
}

/** Why the transaction was undone, and the row(s) that made it so. */
class ImportStopped extends Error {
  constructor(
    readonly rowNos: readonly number[],
    readonly why: ImportProblem[] | { error: unknown; row: ImportSaveRow },
  ) {
    super('Item import undone');
  }
}
/** Each refusal as "CODE field: message". */
const causeOf = (errors: readonly { code?: unknown; field?: unknown; message?: unknown; line?: unknown }[]): string =>
  errors.map((e) => `${String(e.code)} ${String(e.field ?? '')}: ${String(e.message ?? e.line ?? '')}`).join('; ');

/** A new master's name was taken after it was looked for. */
class MasterNameTaken extends Error {}

@Injectable()
export class ItemImportSaver {
  private readonly logger = new Logger(ItemImportSaver.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly itemsMasterService: ItemsMasterService,
    private readonly itemsGroupMasterService: ItemsGroupMasterService,
    private readonly itemsBrandMasterService: ItemsBrandMasterService,
  ) {}

  /**
   * Saves every row, or none. `problemsOf`: a refused item save as the row's problems (read after
   * the roll back, on another connection).
   */
  async saveAll(
    rows: readonly ImportSaveRow[],
    fileName: string,
    problemsOf: (error: HttpException, row: ImportSaveRow) => Promise<ImportProblem[]>,
  ): Promise<ImportSaveAnswer> {
    if (rows.length === 0) {
      return { results: [], created: { groups: [], brands: [] } };
    }
    const started = Date.now();
    for (let attempt = 1; ; attempt += 1) {
      try {
        const answer = await this.prisma.$transaction((tx) => this.saveIn(tx, rows, fileName), {
          maxWait: 10_000,
          timeout: IMPORT_TX_MS,
        });
        this.logger.log(`Item import: ${rows.length} item(s) saved in ${Date.now() - started} ms`);
        return answer;
      } catch (error) {
        const last = attempt >= MAX_TRIES;
        if (error instanceof MasterNameTaken && !last) {
          continue;
        }
        if (error instanceof ImportStopped) {
          this.logUndone(error, Date.now() - started);
          return this.undone(rows, error, problemsOf);
        }
        this.refuseWhole(error, rows.length);
        throw error;
      }
    }
  }

  private async saveIn(
    tx: Prisma.TransactionClient,
    rows: readonly ImportSaveRow[],
    fileName: string,
  ): Promise<ImportSaveAnswer> {
    await tx.$queryRaw`SELECT set_config('lock_timeout', ${String(LOCK_WAIT_MS)}, true)`;
    // The items' names and barcodes first, then the masters' series: no other save takes both.
    await this.itemsMasterService.lockForImport(
      tx,
      rows.flatMap(({ dto }) =>
        uniqueLockKeys({
          name: dto.item_name_en,
          code: dto.item_code,
          sku: dto.item_sku,
          barcode: dto.item_default_barcode,
        }),
      ),
    );
    const groups = await this.resolveMasters(tx, 'GROUP', rows, fileName);
    const brands = await this.resolveMasters(tx, 'BRAND', rows, fileName);
    const results: ItemImportResult[] = [];
    for (const row of rows) {
      const idOf = (kind: NewMasterKind) => {
        const ref = row.newMasters.find((entry) => entry.kind === kind);
        return ref && (kind === 'GROUP' ? groups : brands).ids.get(ref.key);
      };
      const groupId = idOf('GROUP');
      const brandId = idOf('BRAND');
      const dto: SaveItemCompositeDto = {
        ...row.dto,
        ...(groupId ? { item_group_id: groupId } : {}),
        ...(brandId ? { item_brand_id: brandId } : {}),
      };
      try {
        const saved = await this.itemsMasterService.saveComposite(dto, {
          auditNote: `Imported from ${fileName}, row ${row.rowNo}`,
          importTx: tx,
        });
        results.push({
          rowNo: row.rowNo,
          status: 'ADDED',
          itemId: saved.item.item_id,
          itemName: saved.item.item_name_en,
        });
      } catch (error) {
        if (isLockTimeoutError(error) || isPrismaErrorCode(error, 'P2028')) {
          throw error;
        }
        throw new ImportStopped([row.rowNo], { error, row });
      }
    }
    return { results, created: { groups: groups.created, brands: brands.created } };
  }

  /** The id of each new master the rows name: looked up again under the lock, else created. */
  private async resolveMasters(
    tx: Prisma.TransactionClient,
    kind: NewMasterKind,
    rows: readonly ImportSaveRow[],
    fileName: string,
  ): Promise<{ ids: Map<string, string>; created: string[] }> {
    const wanted = new Map<string, NewMasterRef>();
    for (const ref of rows.flatMap((row) => row.newMasters)) {
      if (ref.kind === kind && !wanted.has(ref.key)) {
        wanted.set(ref.key, ref);
      }
    }
    const ids = new Map<string, string>();
    const created: string[] = [];
    if (wanted.size === 0) {
      return { ids, created };
    }
    await lockCodeSeries(tx, kind === 'GROUP' ? ITEM_GROUP_SHORT_SERIES : ITEM_BRAND_SHORT_SERIES);
    const found = await findMastersByKey(tx, kind, [...wanted.keys()]);
    for (const { key, name } of wanted.values()) {
      const rowNos = rows
        .filter((row) => row.newMasters.some((ref) => ref.kind === kind && ref.key === key))
        .map((row) => row.rowNo);
      const holder = found.get(key);
      if (holder?.active) {
        ids.set(key, holder.id);
        continue;
      }
      if (holder) {
        throw new ImportStopped(rowNos, [
          itemProblem({
            severity: 'ERROR',
            code: Code.SWITCHED_OFF,
            field: kind === 'GROUP' ? 'item_group_id' : 'item_brand_id',
            column: KIND_COLUMN[kind],
            params: { kind: KIND_WORD[kind], value: name, master: kind === 'GROUP' ? 'Item Groups' : 'Brands' },
          }),
        ]);
      }
      try {
        ids.set(key, await this.createMaster(tx, kind, name, `Created by item import from ${fileName}`));
      } catch (error) {
        // The only refusal a plain name can meet: saved meanwhile without the series lock.
        if (error instanceof ConflictException) {
          throw new MasterNameTaken(`${KIND_WORD[kind]} "${name}" was created by someone else`);
        }
        throw error;
      }
      created.push(name);
    }
    return { ids, created };
  }

  /** The card's own save (short name, path, level, History). */
  private async createMaster(
    tx: Prisma.TransactionClient,
    kind: NewMasterKind,
    name: string,
    auditNote: string,
  ): Promise<string> {
    if (kind === 'GROUP') {
      const dto = Object.assign(new SaveItemGroupDto(), { itg_name: name });
      return (await this.itemsGroupMasterService.save(dto, { tx, auditNote })).itg_id;
    }
    const dto = Object.assign(new SaveItemBrandDto(), { brand_name: name });
    return (await this.itemsBrandMasterService.save(dto, { tx, auditNote })).brand_id;
  }

  /** The row(s) and the cause in one line; a failure that is no refusal with its stack. */
  private logUndone({ rowNos, why }: ImportStopped, ms: number): void {
    const line = (cause: string) => `Item import undone at row ${rowNos.join(', ')} after ${ms} ms: ${cause}`;
    if (Array.isArray(why)) {
      this.logger.warn(line(causeOf(why)));
    } else if (why.error instanceof HttpException) {
      const body = why.error.getResponse() as { errors?: unknown };
      this.logger.warn(line(Array.isArray(body?.errors) ? causeOf(body.errors) : why.error.message));
    } else {
      const { error } = why;
      this.logger.error(line(error instanceof Error ? error.message : String(error)), error instanceof Error ? error.stack : undefined);
    }
  }

  /** The failing row(s) with their own reason; every other one says which row undid it. */
  private async undone(
    rows: readonly ImportSaveRow[],
    stopped: ImportStopped,
    problemsOf: (error: HttpException, row: ImportSaveRow) => Promise<ImportProblem[]>,
  ): Promise<ImportSaveAnswer> {
    let own: ImportProblem[];
    if (Array.isArray(stopped.why)) {
      own = stopped.why;
    } else if (stopped.why.error instanceof HttpException) {
      own = await problemsOf(stopped.why.error, stopped.why.row);
    } else {
      const { error } = stopped.why;
      const message = error instanceof Error ? error.message : String(error);
      own = [wordedProblem({ severity: 'ERROR', code: Code.ROW_FAILED, message })];
    }
    const failed = new Set(stopped.rowNos);
    const others = [
      itemProblem({ severity: 'ERROR', code: Code.ROLLED_BACK, params: { row: String(stopped.rowNos[0]) } }),
    ];
    return {
      results: rows.map(({ rowNo }) => ({
        rowNo,
        status: 'NOT_ADDED',
        problems: failed.has(rowNo) ? own : others,
      })),
      created: { groups: [], brands: [] },
    };
  }

  /** Not one row's fault: the whole request is refused in words. */
  private refuseWhole(error: unknown, rows: number): void {
    if (isLockTimeoutError(error) || error instanceof MasterNameTaken) {
      throwConflict('Items are being saved by someone else', [
        {
          field: 'request',
          code: Code.BUSY,
          message: 'Another import or save holds these items, groups or brands. Nothing was saved: try again in a few minutes.',
        },
      ]);
    }
    if (isPrismaErrorCode(error, 'P2028')) {
      const minutes = String(IMPORT_TX_MS / 60_000);
      throwUnprocessable('The import took too long', [
        {
          field: 'request',
          code: Code.TOOK_TOO_LONG,
          message: `${rows} rows were not saved within ${minutes} minutes. Nothing was saved: import fewer rows at once.`,
          params: { rows: String(rows), minutes },
        },
      ]);
    }
  }
}
