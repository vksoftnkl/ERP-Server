import { HttpException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { assertMenuRight, loadRights } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { houseErrorCodeOf } from 'src/common/bug-capture/server-error-sink';
import { isUniqueConstraintError } from 'src/common/utils/module-shared.utils';
import { AUTO_BARCODE_LOW_LEFT, barcodeOf } from '../barcode-series/barcode-series.rules';
import {
  APP_SETTINGS_MENU_ID,
  BarcodeSeriesService,
  type SeriesProblem,
  type SeriesState,
} from '../barcode-series/barcode-series.service';
import { ItemEanErrorCode } from '../items-ean-code-master/types/item-ean-error-codes';
import { ItemsMasterService } from '../items-master/items-master.service';
import type { StickerBarcodesMakeDto } from './dto/sticker-request.dto';
import type { StickerBarcodesMadeDto, StickerBarcodeStateDto } from './dto/sticker-response.dto';
import { StickerLinesService } from './sticker-lines.service';
import { refuseSticker, stickerStatusOf } from './sticker.errors';
import { STICKER_MAX_LINES, STICKER_MENU_ID } from './sticker.rules';
import { STICKER_ERROR, type StickerErrorCode } from './types/sticker-error-codes';

const ITEM_MENU_ID = 29;
/** Tries after a database error. A LookAgain is tried until the time is over: somebody else got on. */
const MAX_TRIES = 3;
/**
 * The answer, or the refusal, must be out before the app-wide 15 s limit
 * (TimeoutInterceptor): it would say 408 while the barcodes are still saved.
 */
const MAKE_LIMIT_MS = 12_000;

const PROBLEM_CODE: Record<SeriesProblem, StickerErrorCode> = {
  NO_DIGITS: STICKER_ERROR.BARCODE_NO_DIGITS,
  OTHER_SERVER: STICKER_ERROR.BARCODE_OTHER_SERVER,
  WAIT_SYNC: STICKER_ERROR.BARCODE_WAIT_SYNC,
  DIGITS_CLASH: STICKER_ERROR.BARCODE_DIGITS_CLASH,
  NONE_LEFT: STICKER_ERROR.BARCODE_NONE_LEFT,
};

/** Somebody took a number (or a line got its barcode) between the look and the lock. */
class LookAgain extends Error {}
/** MAKE_LIMIT_MS is over. */
class OutOfTime extends Error {}

/** One item + unit to have a barcode; `line` = its place in the request, from 1. */
interface Wanted {
  itemId: string;
  unitId: string;
  line: number;
}
type Lines = Awaited<ReturnType<StickerLinesService['unitBarcodes']>>;

/**
 * Barcodes made when a sticker is printed (auto-barcode plan, sections 3 and 4).
 * The numbers come from the branch's counter (BarcodeSeriesService) and are
 * saved in the item by ItemsMasterService, as if they were typed on its card.
 */
@Injectable()
export class StickerBarcodesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly lines: StickerLinesService,
    private readonly series: BarcodeSeriesService,
    private readonly items: ItemsMasterService,
  ) {}

  async state(scope: { companyId: string; branchId: string }): Promise<StickerBarcodeStateDto> {
    const userId = this.requestContext.getUserId();
    const mayView =
      userId && (await loadRights(this.prisma, userId, APP_SETTINGS_MENU_ID)).view === true;
    if (!mayView) {
      await this.lines.assertRight('view');
    }
    await this.lines.assertBranchInCompany(scope.companyId, scope.branchId);

    const state = await this.series.state(this.prisma, scope.companyId, scope.branchId);
    const series = state.problem ? PROBLEM_CODE[state.problem.code] : null;
    const seriesParams = state.problem?.params ?? {};
    const canPrint = !!userId && (await loadRights(this.prisma, userId, STICKER_MENU_ID)).print;
    const canEdit = !!userId && (await loadRights(this.prisma, userId, ITEM_MENU_ID)).edit;
    // The first one /make would refuse with.
    const reasonCode = !canPrint
      ? STICKER_ERROR.RIGHT_PRINT
      : !canEdit
        ? STICKER_ERROR.ITEM_RIGHT_EDIT
        : !state.settings.enabled
          ? STICKER_ERROR.BARCODE_OFF
          : series;
    return {
      enabled: state.settings.enabled,
      canMake: reasonCode === null,
      reasonCode,
      reasonParams: reasonCode === series ? seriesParams : {},
      seriesCode: series,
      seriesParams,
      length: state.settings.length,
      firstDigits: state.settings.digits,
      ...this.figures(state),
      used: state.row?.lastNo ?? 0,
      total: state.total,
      syncingShop: await this.series.isSyncingShop(this.prisma),
      usedByOthers: await this.series.usedByOthers(this.prisma, scope.branchId),
    };
  }

  async make(body: StickerBarcodesMakeDto): Promise<StickerBarcodesMadeDto> {
    await this.lines.assertRight('print');
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: ITEM_MENU_ID,
      right: 'edit',
      codePrefix: 'STICKER_ITEM',
      action: 'make barcodes: they are saved in the item',
    });
    await this.lines.assertBranchInCompany(body.companyId, body.branchId);
    const wanted = new Map<string, Wanted>();
    body.lines.forEach((line, index) => {
      const itemId = line.itemId.toLowerCase();
      const unitId = line.unitId.toLowerCase();
      const key = `${itemId}|${unitId}`;
      wanted.set(key, wanted.get(key) ?? { itemId, unitId, line: index + 1 });
    });
    const pairs = [...wanted.values()];
    if (pairs.length === 0) {
      refuseSticker(STICKER_ERROR.NOTHING_TO_PRINT, 'No line was sent', 'lines');
    }
    if (pairs.length > STICKER_MAX_LINES) {
      refuseSticker(
        STICKER_ERROR.TOO_MANY_ITEMS,
        `One call takes at most ${STICKER_MAX_LINES} lines, got ${pairs.length}`,
        'lines',
      );
    }
    const deadline = Date.now() + MAKE_LIMIT_MS;
    const timeLeft = () => {
      const left = deadline - Date.now();
      if (left <= 0) {
        throw new OutOfTime('Making the barcodes took too long');
      }
      return left;
    };
    for (let attempt = 1; ; attempt += 1) {
      try {
        const left = timeLeft();
        return await this.prisma.$transaction(
          async (tx) => {
            const limit = String(timeLeft());
            await tx.$queryRaw`
              SELECT set_config('lock_timeout', ${limit}, true), set_config('statement_timeout', ${limit}, true)`;
            const answer = await this.makeOnce(tx, body.companyId, body.branchId, pairs);
            timeLeft();
            return answer;
          },
          { maxWait: left, timeout: left },
        );
      } catch (error) {
        const outOfTime = error instanceof OutOfTime || isTimeout(error);
        if (!outOfTime && !this.worthAnotherTry(error)) {
          throw error;
        }
        if (outOfTime || (attempt >= MAX_TRIES && !(error instanceof LookAgain))) {
          refuseSticker(
            STICKER_ERROR.BARCODE_BUSY,
            'Others are making barcodes or saving these items: nothing was made, try again',
            'lines',
          );
        }
      }
    }
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  /** Locks, always in this order: the branch's counters, the barcode values, the items by id. */
  private async makeOnce(
    tx: Prisma.TransactionClient,
    companyId: string,
    branchId: string,
    pairs: readonly Wanted[],
  ): Promise<StickerBarcodesMadeDto> {
    if (!(await this.series.settings(tx, companyId, branchId)).enabled) {
      refuseSticker(
        STICKER_ERROR.BARCODE_OFF,
        'Making barcodes at print is off for this branch',
        'branchId',
      );
    }
    const before = await this.look(tx, companyId, pairs);
    if (before.every((line) => line.barcode)) {
      return this.answer(before, new Map(), await this.series.state(tx, companyId, branchId));
    }

    const state = await this.series.state(tx, companyId, branchId, true);
    // Whoever held the counter may have made these very barcodes (a repeated request).
    const lines = await this.look(tx, companyId, pairs);
    const needing = lines.filter((line) => !line.barcode);
    if (needing.length === 0) {
      return this.answer(lines, new Map(), state);
    }
    if (state.problem || !state.row) {
      this.refuseSeries(state);
    }
    const numbers = await this.series.freeNumbers(tx, state.row, needing.length);
    if (numbers.length < needing.length) {
      const { digits } = state.row;
      if (numbers.length === 0) {
        // The rest of the range is in use elsewhere (typed barcodes, codes, batches).
        this.refuseSeries({
          ...state,
          problem: { code: 'NONE_LEFT', params: { total: state.total, digits } },
        });
      }
      refuseSticker(
        STICKER_ERROR.BARCODE_TOO_FEW,
        `${needing.length} barcodes are needed and ${numbers.length} are left for ${digits}`,
        'lines',
        { params: { needed: needing.length, left: numbers.length, digits } },
      );
    }

    const barcodes = numbers.map((number) => number.barcode);
    await this.items.lockForBarcodes(
      tx,
      needing.map((line) => line.itemId),
      barcodes.map((barcode) => `barcode:${barcode}`),
    );
    // An item card saved meanwhile may have given a line its barcode or taken a number.
    const locked = await this.lines.unitBarcodes(tx, companyId, needing);
    if (
      locked.some(
        (line, i) =>
          line.itemName === null ||
          !line.unitFound ||
          line.barcode ||
          line.isDefaultUnit !== needing[i].isDefaultUnit,
      ) ||
      (await this.series.taken(tx, barcodes)).size > 0
    ) {
      throw new LookAgain('The items or the numbers changed while the barcodes were made');
    }

    const made = new Map(needing.map((line, i) => [`${line.itemId}|${line.unitId}`, barcodes[i]]));
    await this.items.addBarcodesMadeAtPrint(
      tx,
      needing.map(({ itemId, unitId, isDefaultUnit }, i) => ({
        itemId,
        unitId,
        isDefaultUnit,
        barcode: barcodes[i],
      })),
    );
    const lastNo = numbers[numbers.length - 1].runningNo;
    await this.series.advance(tx, state.row.id, lastNo);
    return this.answer(lines, made, { ...state, row: { ...state.row, lastNo } });
  }

  /** The lines as they are now; one that names no item, or no unit of it, refuses all. */
  private async look(
    tx: Prisma.TransactionClient,
    companyId: string,
    pairs: readonly Wanted[],
  ): Promise<Lines> {
    const lines = await this.lines.unitBarcodes(tx, companyId, pairs);
    lines.forEach((line, index) => {
      if (line.itemName === null) {
        refuseSticker(
          STICKER_ERROR.ITEM_NOT_FOUND,
          `No live item ${line.itemId} in this company`,
          'itemId',
          { line: pairs[index].line },
        );
      }
      if (!line.unitFound) {
        refuseSticker(
          STICKER_ERROR.BARCODE_UNIT_INVALID,
          `The unit of ${line.itemName} was removed from the item`,
          'unitId',
          { line: pairs[index].line, params: { item: line.itemName } },
        );
      }
    });
    return lines;
  }

  private refuseSeries(state: SeriesState): never {
    const { code, params } = state.problem ?? { code: 'NO_DIGITS' as const, params: {} };
    const words: Record<SeriesProblem, string> = {
      NO_DIGITS: 'This branch has no first digits for its barcodes',
      OTHER_SERVER: `First digits ${params.digits} were saved on another server`,
      WAIT_SYNC: `First digits ${params.digits} have not been to the main server yet`,
      DIGITS_CLASH: `${params.branch} already uses first digits ${params.digits}`,
      NONE_LEFT: `All ${params.total} numbers of ${params.digits} are used`,
    };
    refuseSticker(PROBLEM_CODE[code], words[code], 'branchId', { params });
  }

  private figures(
    state: SeriesState,
  ): Pick<StickerBarcodesMadeDto, 'nextNumber' | 'left' | 'lowLeft'> {
    const { row, total, problem } = state;
    const left = row && problem?.code !== 'NONE_LEFT' ? total - row.lastNo : 0;
    return {
      nextNumber: row && left > 0 ? barcodeOf(row.digits, row.length, row.lastNo + 1) : null,
      left,
      lowLeft: !!row && left < AUTO_BARCODE_LOW_LEFT,
    };
  }

  private answer(
    lines: Lines,
    made: ReadonlyMap<string, string>,
    state: SeriesState,
  ): StickerBarcodesMadeDto {
    return {
      lines: lines.map(({ itemId, itemName, unitId, unitName, barcode }) => {
        const number = made.get(`${itemId}|${unitId}`);
        return {
          itemId,
          itemName: itemName ?? '',
          unitId,
          unitName,
          barcode: number ?? barcode ?? '',
          made: number !== undefined,
        };
      }),
      made: made.size,
      ...this.figures(state),
    };
  }

  /** The number was taken by another save, or two saves crossed. */
  private worthAnotherTry(error: unknown): boolean {
    return (
      error instanceof LookAgain ||
      isUniqueConstraintError(error) ||
      (error instanceof HttpException &&
        houseErrorCodeOf(error.getResponse()) === ItemEanErrorCode.CODE_TAKEN) ||
      isDeadlock(error)
    );
  }
}

/** PostgreSQL's own code of a failed query, or Prisma's. */
function dbCodeOf(error: unknown): string {
  const { code, meta, message } = (error ?? {}) as {
    code?: string;
    meta?: { code?: string };
    message?: string;
  };
  // A model query gives its PostgreSQL code in the text only.
  return (code === 'P2010' ? meta?.code : code) ?? /code: "(\w{5})"/.exec(message ?? '')?.[1] ?? '';
}

const isDeadlock = (error: unknown): boolean => ['P2034', '40P01'].includes(dbCodeOf(error));

/** The transaction could not start or ran out of time (P2028), or a query did (lock / statement timeout). */
const isTimeout = (error: unknown): boolean =>
  ['P2028', '55P03', '57014'].includes(dbCodeOf(error));
