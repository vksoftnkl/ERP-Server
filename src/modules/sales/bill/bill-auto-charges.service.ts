import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { assertMenuRight } from '../../../common/posting/rights';
import { throwSalesNotFound } from 'src/common/utils/module-service.utils';
import { SalesContextService } from '../posting/sales-context.service';
import { TransportBandService } from '../posting/transport-band.service';
import { BILL_SOURCE_KEYS, resolveSourceLines } from '../posting/source-lines';
import { flatTransportOf } from './bill-transport-input';
import { SALES_MENU_ID } from '../posting/sales-doc.utils';
import { SALES_ERROR_CODES, type SalesRefusal } from '../posting/types/posting.types';
import { throwSalesRefusals } from '../posting/sales.errors';
import { readRateLockUser } from './bill-rate-discount-lock';
import { istTodayYmd } from './bill-delivery-read';
import {
  calcTypeOf,
  round2,
  round3,
  workOutCharges,
  AUTO_ROLES,
  type AutoRole,
  type CalcType,
  type Kept,
  type LineOut,
  type OrderLineRate,
  type WorkOutLine,
  type WorkOutResult,
} from './bill-auto-charges';
import {
  keptOf,
  orderIdsOf,
  orderRateKey,
  postedZeroRoles,
  readCarrySources,
  readChallanOrderIds,
  readChargeRoles,
  readOrderLineRates,
  readStoredBill,
  readWorkOutFacts,
  roleOf,
  sourceOrderIds,
  type LineSource,
  type StoredBill,
  type StoredLine,
  type WorkOutFacts,
} from './bill-auto-charges.reader';
import {
  autoChargeRefusals,
  rolesNotWorked,
  type RuleBill,
  type RuleCharge,
  type RuleLine,
} from './bill-auto-charges.rule';
import type { BillAutoChargesDto } from './dto/bill-auto-charges.dto';
import type { SaveBillDto } from './dto/save-bill.dto';
import type { BillErrorDetail, BillErrorResponse } from './types/bill-api.types';

type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);
const dec = (v: unknown): Dec =>
  v === null || v === undefined || v === '' ? ZERO : new Prisma.Decimal(String(v));

export const FREIGHT_CALC_KEY = 'sales.freight_calc_type';
export const LOADING_CALC_KEY = 'sales.loading_calc_type';
/** Nothing is worked out (a manual or pre-R3 bill): no master is read. */
const NO_FACTS: WorkOutFacts = {
  km: { ship: null, cust: null, area: null },
  items: new Map(),
  units: new Map(),
  prices: new Map(),
  bands: [],
  loadRows: [],
};
const MANUAL: { freight: CalcType; loading: CalcType } = { freight: 'manual', loading: 'manual' };

type Client = Prisma.TransactionClient;

interface LoadAnswer {
  calcType: CalcType;
  on: boolean;
  carried: boolean;
  bags: string;
  amount: string;
  /** The part of amount that is billed qty × the order lines' rates (owner 23-12). */
  orderAmount: string;
}

/** `/bills/auto-charges` answer (addendum 2 §5.2) — decimals as strings. */
export interface AutoChargesAnswer {
  chargesStamped: boolean;
  freight: {
    calcType: CalcType;
    on: boolean;
    carried: boolean;
    km: number | null;
    kmFrom: string | null;
    ratePerKg: string | null;
    rateKept: boolean;
    band: { frId: string; fromKm: number; toKm: number } | null;
    /** Σ kg of the freight lines the MODE works out (order lines are charged by their rate). */
    kg: string;
    amount: string;
    orderAmount: string;
    note: string | null;
  };
  loading: LoadAnswer;
  unloading: LoadAnswer;
  items: {
    key: string;
    sbiId: string | null;
    kept: boolean;
    fromOrder: boolean;
    kgPerUnit: string;
    hasFreight: boolean;
    freightQty: string;
    freightAmt: string;
    loadQty: string;
    loadAmt: string;
    unloadQty: string;
    unloadAmt: string;
    notes: string[];
  }[];
}

/**
 * Sales Bill rework R3 "charges" (addendum 2 rev 2, S3–S6): the ONE place the bill's
 * freight, loading and unloading are worked out and judged.
 *  - `answer`       POST /bills/auto-charges — the screen shows what this says (A2-8);
 *  - `stampFor`     a new bill's calc types + sb_charges_stamped (A2-9);
 *  - `readBefore`   the stored bill a save / amend is about to change, read BEFORE it writes
 *                   (its kept rates, A2-26 / R-14);
 *                   (the amend of a POSTED bill retries no gap and keeps its zeros, owner 23-12);
 *  - `checkAndKeep` after a save's writes: the save check (S4), then the kept figures (A2-25);
 *  - `postRefusals` a bare /bills/post of a stored draft (kept rates, no gap retried);
 *  - `dryRun`       /bills/validate: what the save would refuse, as REFUSE entries.
 */
@Injectable()
export class BillAutoChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salesContext: SalesContextService,
    private readonly requestContext: RequestContextService,
  ) {}

  // ── the route ─────────────────────────────────────────────────────────────

  async answer(dto: BillAutoChargesDto): Promise<AutoChargesAnswer> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId() ?? null,
      menuId: SALES_MENU_ID.SALE_BILL,
      right: 'view',
      codePrefix: 'SALES',
      action: 'open sales bills',
    });
    const client = this.prisma as unknown as Client;
    const stored = dto.sbId ? await readStoredBill(client, { ...dto, sbId: dto.sbId }) : null;
    if (dto.sbId && !stored) {
      throwSalesNotFound<BillErrorDetail, BillErrorResponse>(
        'Bill not found',
        'sbId',
        `No active bill found with id ${dto.sbId}`,
        SALES_ERROR_CODES.NOT_FOUND,
      );
    }
    const companyId = stored?.companyId ?? dto.sbCompanyId;
    const branchId = stored?.branchId ?? dto.sbBranchId;
    const stamped = stored ? stored.stamped : true;
    const calc = stored
      ? stored.stamped
        ? await this.calcOfStored(stored)
        : MANUAL
      : await this.calcTypesFor(companyId, branchId);
    // A bill from before 23-12-2026 may hold an order's charge ROW carried as typed. The route
    // reads that off the STORED rows itself. carriedRoles, when sent, only narrows it: the roles
    // whose carried row is still on the screen ([] = the user removed them all).
    const carried = new Set<AutoRole>(
      AUTO_ROLES.filter(
        (role) =>
          stored?.charges.some((c) => c.role === role && c.srcCdId && !c.amount.isZero()) &&
          (dto.carriedRoles === undefined || dto.carriedRoles.includes(role)),
      ),
    );
    const sources = await this.sourcesOfRequest(client, dto, stored);
    const lines: SourcedLine[] = dto.items.map((l, i) => ({
      key: l.key ?? String(i + 1),
      sbiId: l.sbiId ?? null,
      itemId: l.sbiItemId,
      unitId: l.sbiItemUnitId,
      // The column's 3 places, as the save stores it: the answer is what the save will want.
      qty: round3(dec(l.sbiBillQty)),
      ...sources[i],
    }));
    const posted = postedOf(stored);
    const result = await this.workOut(client, {
      companyId,
      branchId,
      stamped,
      calc,
      on: {
        FREIGHT: dto.sbHasFreight === true,
        LOADING: dto.sbHasLoad === true,
        UNLOADING: dto.sbHasUnload === true,
      },
      skip: carried,
      carried,
      custId: dto.sbCustId ?? null,
      shipAddrId: dto.sbShipAddrId ?? null,
      lines,
      kept: stored?.stamped ? keptOf(stored) : null,
      retryGaps: true,
      posted,
    });
    return toAnswer(result);
  }

  // ── the save ──────────────────────────────────────────────────────────────

  /** A2-9: a new bill's calc types come from the company setting; it is an R3 bill. */
  async stampFor(
    companyId: string,
    branchId: string,
  ): Promise<{ sbFreightCalcType: CalcType; sbLoadingCalcType: CalcType; sbChargesStamped: true }> {
    const calc = await this.calcTypesFor(companyId, branchId);
    return {
      sbFreightCalcType: calc.freight,
      sbLoadingCalcType: calc.loading,
      sbChargesStamped: true,
    };
  }

  /** The stored bill as it stands BEFORE a save / amend writes (its kept rates). */
  readBefore(
    client: Client,
    keys: { sbId: string; sbAccYear: string },
  ): Promise<StoredBill | null> {
    return readStoredBill(client, keys);
  }

  /**
   * After a save's writes, inside its transaction: the S4 check on the bill as written
   * (422 SALE_BILL_CHARGE_* rolls the whole save back), then the kept figures A2-25 —
   * sb_freight_km, sb_freight_rate_per_kg and every line's sbi_kg_per_unit. A bill from
   * before R3 is left exactly as it is (A2-28) and answers null.
   *
   * `sentShipAddrId`: the ship-to as the save sent it (undefined = not sent). A save that only
   * clears the ship-to writes no transport band (hasContent), so the stored row still names the
   * old address; the bill is judged on what the screen shows.
   *
   * `amend`: `before` was POSTED until this amend unwound it, so it keeps the charges it had
   * worked out itself, and stays without those it was posted without (owner 23-12).
   */
  async checkAndKeep(
    tx: Client,
    keys: { sbId: string; sbAccYear: string },
    before: StoredBill | null,
    sentShipAddrId?: string | null,
    amend = false,
  ): Promise<KeptFigures | null> {
    const written = await readStoredBill(tx, keys);
    if (!written?.stamped) {
      return null;
    }
    const now = sentShipAddrId === undefined ? written : { ...written, shipAddrId: sentShipAddrId };
    const kept = before?.stamped ? keptOf(before) : null;
    const { refusals, expected } = await this.judge(
      tx,
      now,
      kept,
      true,
      before?.charges ?? [],
      amend ? before : null,
    );
    if (refusals.length > 0) {
      throwSalesRefusals('The bill’s freight / loading / unloading do not match', refusals);
    }
    return this.keep(tx, now, expected);
  }

  /** A bare /bills/post of a stored draft: its own kept rates, no gap retried (A2-27). */
  async postRefusals(
    tx: Client,
    keys: { sbId: string; sbAccYear: string },
  ): Promise<SalesRefusal[]> {
    const now = await readStoredBill(tx, keys);
    if (!now?.stamped) {
      return [];
    }
    return (await this.judge(tx, now, keptOf(now), false, now.charges, null)).refusals;
  }

  /**
   * /bills/validate: the save check on the body, with the stored bill's kept rates. What the
   * body leaves out is the stored figure, and every figure is taken at its column's scale, so
   * the dry run answers what the save would.
   */
  async dryRun(tx: Client, dto: SaveBillDto): Promise<SalesRefusal[]> {
    const stored = dto.sbId ? await readStoredBill(tx, { sbId: dto.sbId }) : null;
    if (stored && !stored.stamped) {
      return [];
    }
    const calc = stored
      ? await this.calcOfStored(stored)
      : await this.calcTypesFor(dto.sbCompanyId, dto.sbBranchId);
    // In line order, as the stored bill is read: the last line with weight takes the paisa left.
    const lines =
      dto.items
        ?.map((l, i) => sentLine(l, i, storedById(stored, l.sbiId)))
        .sort((x, y) => x.lineNo - y.lineNo) ?? null;
    const header = (sent: unknown, was: Dec | undefined) =>
      sent === undefined ? (was ?? ZERO) : round2(dec(sent));
    const headSrcType = dto.sbSrcDocType !== undefined ? dto.sbSrcDocType : stored?.srcDocType;
    const headSrcId = dto.sbSrcDocId !== undefined ? dto.sbSrcDocId : stored?.srcDocId;
    const from = lines ?? stored?.lines ?? [];
    const bill: RuleBill = {
      stamped: true,
      calc,
      on: {
        FREIGHT: dto.sbHasFreight ?? stored?.on.FREIGHT ?? false,
        LOADING: dto.sbHasLoad ?? stored?.on.LOADING ?? false,
        UNLOADING: dto.sbHasUnload ?? stored?.on.UNLOADING ?? false,
      },
      header: {
        FREIGHT: header(dto.sbFreightAmt, stored?.header.FREIGHT),
        LOADING: header(dto.sbLoadAmt, stored?.header.LOADING),
        UNLOADING: header(dto.sbUnloadAmt, stored?.header.UNLOADING),
      },
      orderIds: new Set([
        ...orderIdsOf(headSrcType, headSrcId, from),
        ...(await readChallanOrderIds(tx, headSrcType, headSrcId, from)),
      ]),
      lines: lines ?? stored?.lines ?? [],
      charges: dto.charges
        ? await this.sentCharges(tx, dto.charges, stored)
        : (stored?.charges ?? []),
    };
    const { refusals } = await this.judgeRule(tx, bill, {
      companyId: stored?.companyId ?? dto.sbCompanyId,
      branchId: stored?.branchId ?? dto.sbBranchId,
      custId: dto.sbCustId !== undefined ? (dto.sbCustId ?? null) : (stored?.custId ?? null),
      shipAddrId: shipAddrAfterSave(dto, stored),
      lines: lines ?? (stored?.lines ?? []).map(workLineOf),
      kept: stored ? keptOf(stored) : null,
      retryGaps: true,
      storedCharges: stored?.charges ?? [],
      posted: postedOf(stored),
    });
    return refusals;
  }

  /** The body's charge rows as the save would store them (0.00 rows count as none). */
  private async sentCharges(
    tx: Client,
    charges: NonNullable<SaveBillDto['charges']>,
    stored: StoredBill | null,
  ): Promise<RuleCharge[]> {
    const was = new Map((stored?.charges ?? []).map((c) => [c.cdId, c]));
    const rows = charges.map((c) => {
      const prior = c.cdId ? was.get(c.cdId) : undefined;
      return { c, prior, chgId: c.cdChgId ?? prior?.chgId ?? null };
    });
    const roles = await readChargeRoles(
      tx,
      rows.map((r) => r.chgId).filter((id): id is string => !!id),
    );
    return rows
      .filter(({ c }) => c.cdIsActive !== false)
      .map(({ c, prior, chgId }) => {
        const or = <T>(sent: T | undefined, before: T | undefined, none: T): T =>
          sent !== undefined ? sent : (before ?? none);
        return {
          role: chgId ? roleOf(roles.get(chgId), c.cdRole) : roleOf(null, c.cdRole),
          method: or<string | null>(c.cdMethod, prior?.method, null),
          type: or<string | null>(c.cdType, prior?.type, null),
          beforeTax: or<boolean | null>(c.cdBeforeTax, prior?.beforeTax, false) === true,
          taxApl: or<boolean | null>(c.cdTaxApl, prior?.taxApl, false) === true,
          taxCode: or<string | null>(c.cdTaxCode, prior?.taxCode, null),
          amount: c.cdAmount === undefined ? (prior?.amount ?? ZERO) : dec(c.cdAmount),
          srcCdId: or<string | null>(c.cdSrcCdId, prior?.srcCdId, null),
          carryBasis: or<string | null>(c.cdCarryBasis, prior?.carryBasis, null),
        };
      });
  }

  // ── internals ─────────────────────────────────────────────────────────────

  async calcTypesFor(
    companyId: string,
    branchId: string,
  ): Promise<{ freight: CalcType; loading: CalcType }> {
    const values = await this.salesContext.values(companyId, branchId, null, [
      FREIGHT_CALC_KEY,
      LOADING_CALC_KEY,
    ]);
    return {
      freight: calcTypeOf(values[FREIGHT_CALC_KEY]),
      loading: calcTypeOf(values[LOADING_CALC_KEY]),
    };
  }

  /** A stamped bill's own types; one somehow stamped without them takes the setting. */
  private async calcOfStored(bill: StoredBill): Promise<{ freight: CalcType; loading: CalcType }> {
    if (bill.freightCalcType && bill.loadingCalcType) {
      return {
        freight: calcTypeOf(bill.freightCalcType),
        loading: calcTypeOf(bill.loadingCalcType),
      };
    }
    const setting = await this.calcTypesFor(bill.companyId, bill.branchId);
    return {
      freight: bill.freightCalcType ? calcTypeOf(bill.freightCalcType) : setting.freight,
      loading: bill.loadingCalcType ? calcTypeOf(bill.loadingCalcType) : setting.loading,
    };
  }

  private async canEditRate(client: Client): Promise<boolean> {
    const user = await readRateLockUser(client, this.requestContext.getUserId());
    return user?.editRate === true;
  }

  /** The save check on a stored bill, as it stands. */
  private judge(
    tx: Client,
    bill: StoredBill,
    kept: Kept | null,
    retryGaps: boolean,
    storedCharges: readonly RuleCharge[],
    posted: StoredBill | null,
  ): Promise<{ refusals: SalesRefusal[]; expected: WorkOutResult }> {
    return this.calcOfStored(bill).then((calc) =>
      this.judgeRule(
        tx,
        {
          stamped: true,
          calc,
          on: bill.on,
          header: bill.header,
          orderIds: sourceOrderIds(bill),
          lines: bill.lines,
          charges: bill.charges,
        },
        {
          companyId: bill.companyId,
          branchId: bill.branchId,
          custId: bill.custId,
          shipAddrId: bill.shipAddrId,
          lines: bill.lines.map(workLineOf),
          kept,
          retryGaps,
          storedCharges,
          posted,
        },
      ),
    );
  }

  /** Works the bill's own lines out again and judges it against that. */
  private async judgeRule(
    tx: Client,
    bill: RuleBill,
    q: {
      companyId: string;
      branchId: string;
      custId: string | null;
      shipAddrId: string | null;
      lines: SourcedLine[];
      kept: Kept | null;
      retryGaps: boolean;
      /** The charge rows the bill held before this save. */
      storedCharges: readonly RuleCharge[];
      /** The bill as it stood POSTED, when this is its amend. */
      posted: StoredBill | null;
    },
  ): Promise<{ refusals: SalesRefusal[]; expected: WorkOutResult }> {
    const { storedCharges, posted, ...facts } = q;
    const { skip, carried } = rolesNotWorked(bill);
    const expected = await this.workOut(tx, {
      ...facts,
      posted,
      stamped: true,
      calc: bill.calc,
      on: bill.on,
      skip,
      carried,
    });
    const refusals = autoChargeRefusals({
      bill,
      expected,
      // Read only when a typed / carried role row asks for the rate right.
      canEditRate: skip.size > 0 && (await this.canEditRate(tx)),
      storedCharges,
      postedCharges: posted?.charges ?? [],
      sources: await readCarrySources(
        tx,
        bill.charges.filter((c) => c.srcCdId && c.role).map((c) => c.srcCdId!),
      ),
    });
    return { refusals, expected };
  }

  /**
   * Where each line of the bill on screen comes from: as sent, resolved to its order line /
   * challan line as a save resolves it; what a request leaves out is the stored line's.
   */
  private async sourcesOfRequest(
    client: Client,
    dto: BillAutoChargesDto,
    stored: StoredBill | null,
  ): Promise<LineSource[]> {
    const lines = dto.items.map((l) => ({ ...l }));
    await resolveSourceLines(
      client,
      lines as unknown as Record<string, unknown>[],
      BILL_SOURCE_KEYS,
      ['SALES_ORDER', 'DELIVERY_CHALLAN'],
    );
    return lines.map((l) => {
      const was = storedById(stored, l.sbiId ?? undefined);
      return {
        srcDocType: l.sbiSrcDocType !== undefined ? l.sbiSrcDocType : (was?.srcDocType ?? null),
        srcItemId: l.sbiSrcItemId !== undefined ? l.sbiSrcItemId : (was?.srcItemId ?? null),
      };
    });
  }

  private async workOut(
    client: Client,
    q: {
      companyId: string;
      branchId: string;
      stamped: boolean;
      calc: { freight: CalcType; loading: CalcType };
      on: Record<AutoRole, boolean>;
      skip: ReadonlySet<AutoRole>;
      carried: ReadonlySet<AutoRole>;
      custId: string | null;
      shipAddrId: string | null;
      lines: SourcedLine[];
      kept: Kept | null;
      retryGaps: boolean;
      /** The bill as it stood POSTED, when this is its amend. */
      posted: StoredBill | null;
    },
  ): Promise<WorkOutResult> {
    const manual = q.calc.freight === 'manual' && q.calc.loading === 'manual';
    const facts =
      !q.stamped || manual
        ? NO_FACTS
        : await readWorkOutFacts(client, {
            companyId: q.companyId,
            branchId: q.branchId,
            custId: q.custId,
            shipAddrId: q.shipAddrId,
            lines: q.lines,
            needPrices: q.calc.freight === 'item_basis' || q.calc.loading === 'item_basis',
            onDate: istTodayYmd(),
          });
    // Owner 23-12 (as 3.0): a line from a Sales Order line takes that line's saved rates.
    const rates =
      !q.stamped || manual
        ? new Map<string, OrderLineRate>()
        : await readOrderLineRates(client, q.companyId, q.lines, q.posted?.lines);
    const lines: WorkOutLine[] = q.lines.map(({ srcDocType, srcItemId, ...line }) => ({
      ...line,
      order: rates.get(orderRateKey({ srcDocType, srcItemId }) ?? '') ?? null,
    }));
    return workOutCharges({
      companyId: q.companyId,
      branchId: q.branchId,
      stamped: q.stamped,
      calc: q.calc,
      on: q.on,
      skip: q.skip,
      carried: q.carried,
      postedZero: postedZeroRoles(q.posted),
      custId: q.custId,
      shipAddrId: q.shipAddrId,
      km: facts.km,
      lines,
      items: facts.items,
      units: facts.units,
      prices: facts.prices,
      bands: facts.bands,
      loadRows: facts.loadRows,
      kept: q.kept,
      retryGaps: q.retryGaps && !q.posted,
    });
  }

  /** A2-25: the kept figures, written only where they changed. */
  private async keep(tx: Client, bill: StoredBill, result: WorkOutResult): Promise<KeptFigures> {
    const { km, ratePerKg: rate } = result.keep;
    if (km !== bill.freightKm || !sameDec(rate, bill.freightRatePerKg)) {
      await tx.$executeRaw`
        UPDATE sales.sale_bill
           SET sb_freight_km = ${km}::int,
               sb_freight_rate_per_kg = ${rate === null ? null : rate.toFixed(4)}::numeric
         WHERE sb_id = ${bill.sbId}::uuid AND sb_acc_year = ${bill.accYear}::char(9)`;
    }
    const lines = bill.lines.map((l, i) => ({
      id: l.sbiId,
      was: l.kgPerUnit,
      kg: result.keep.kg ? (result.items[i]?.kgPerUnit ?? null) : null,
    }));
    const changed = lines.filter((l) => !sameDec(l.kg, l.was));
    if (changed.length > 0) {
      await tx.$executeRaw`
        UPDATE sales.sale_bill_item AS i
           SET sbi_kg_per_unit = v.kg::numeric
          FROM unnest(${changed.map((l) => l.id)}::uuid[],
                      ${changed.map((l) => l.kg?.toFixed(6) ?? null)}::text[]) AS v(id, kg)
         WHERE i.sbi_id = v.id AND i.sbi_acc_year = ${bill.accYear}::char(9)`;
    }
    return {
      sbFreightKm: km,
      sbFreightRatePerKg: rate,
      kgByLine: new Map(lines.map((l) => [l.id, l.kg])),
    };
  }
}

/** What a save kept (A2-25), for the row objects the save hands on. */
export interface KeptFigures {
  sbFreightKm: number | null;
  sbFreightRatePerKg: Dec | null;
  /** sbiId → its kg a unit. */
  kgByLine: ReadonlyMap<string, Dec | null>;
}

const sameDec = (a: Dec | null, b: Dec | null) => (a === null || b === null ? a === b : a.eq(b));

/** A line to work out, with where it comes from (its order line's rates are read from that). */
type SourcedLine = Omit<WorkOutLine, 'order'> & LineSource;

function workLineOf(l: StoredLine): SourcedLine {
  return {
    key: l.sbiId,
    sbiId: l.sbiId,
    itemId: l.itemId,
    unitId: l.unitId,
    qty: l.qty,
    srcDocType: l.srcDocType,
    srcItemId: l.srcItemId,
  };
}

const storedById = (stored: StoredBill | null, sbiId: string | undefined) =>
  sbiId ? stored?.lines.find((l) => l.sbiId === sbiId) : undefined;

/** One body line, as the rule and the work-out read it; what it leaves out is the stored figure. */
function sentLine(
  l: NonNullable<SaveBillDto['items']>[number],
  index: number,
  was: StoredLine | undefined,
): RuleLine & WorkOutLine & Pick<StoredLine, 'srcDocType' | 'srcDocId' | 'srcItemId'> {
  const qty3 = (sent: unknown, before: Dec | undefined) =>
    sent === undefined ? (before ?? ZERO) : round3(dec(sent));
  const amt2 = (sent: unknown, before: Dec | undefined) =>
    sent === undefined ? (before ?? ZERO) : round2(dec(sent));
  return {
    key: String(index + 1),
    sbiId: l.sbiId ?? null,
    itemId: l.sbiItemId,
    unitId: l.sbiItemUnitId,
    qty: qty3(l.sbiBillQty, was?.qty),
    lineNo: l.sbiLineNo ?? index + 1,
    hasFreight: l.sbiHasFreight ?? was?.hasFreight ?? false,
    freightQty: qty3(l.sbiFreightQty, was?.freightQty),
    freightAmt: amt2(l.sbiFreightAmt, was?.freightAmt),
    loadQty: qty3(l.sbiLoadQty, was?.loadQty),
    loadAmt: amt2(l.sbiLoadAmt, was?.loadAmt),
    unloadQty: qty3(l.sbiUnloadQty, was?.unloadQty),
    unloadAmt: amt2(l.sbiUnloadAmt, was?.unloadAmt),
    chrgBeforeTax:
      l.sbiChrgBeforeTax === undefined
        ? (was?.chrgBeforeTax ?? null)
        : l.sbiChrgBeforeTax === null
          ? null
          : dec(l.sbiChrgBeforeTax),
    srcDocType: l.sbiSrcDocType !== undefined ? l.sbiSrcDocType : (was?.srcDocType ?? null),
    srcDocId: l.sbiSrcDocId !== undefined ? l.sbiSrcDocId : (was?.srcDocId ?? null),
    srcItemId: l.sbiSrcItemId !== undefined ? l.sbiSrcItemId : (was?.srcItemId ?? null),
  };
}

/** The stored bill when it is POSTED: what is on screen is its amend. */
function postedOf(stored: StoredBill | null): StoredBill | null {
  return stored?.status === 'POSTED' ? stored : null;
}

/** The ship-to the save would leave: a band that is written is replaced whole. */
function shipAddrAfterSave(dto: SaveBillDto, stored: StoredBill | null): string | null {
  if (dto.sbShipAddrId !== undefined) {
    return dto.sbShipAddrId ?? null;
  }
  return TransportBandService.hasContent(flatTransportOf(dto))
    ? null
    : (stored?.shipAddrId ?? null);
}

const s = (v: Dec, places: number) => v.toFixed(places, Prisma.Decimal.ROUND_HALF_UP);

export function toAnswer(r: WorkOutResult): AutoChargesAnswer {
  const role = (o: WorkOutResult['loading']) => ({
    calcType: o.calcType,
    on: o.on,
    carried: o.carried,
    bags: s(o.bags, 3),
    amount: s(o.amount, 2),
    orderAmount: s(o.orderAmount, 2),
  });
  return {
    chargesStamped: r.chargesStamped,
    freight: {
      calcType: r.freight.calcType,
      on: r.freight.on,
      carried: r.freight.carried,
      km: r.freight.km,
      kmFrom: r.freight.kmFrom,
      ratePerKg: r.freight.ratePerKg === null ? null : s(r.freight.ratePerKg, 4),
      rateKept: r.freight.rateKept,
      band: r.freight.band,
      kg: s(r.freight.kg, 3),
      amount: s(r.freight.amount, 2),
      orderAmount: s(r.freight.orderAmount, 2),
      note: r.freight.note,
    },
    loading: role(r.loading),
    unloading: role(r.unloading),
    items: r.items.map((l: LineOut) => ({
      key: l.key,
      sbiId: l.sbiId,
      kept: l.kept,
      fromOrder: l.fromOrder,
      kgPerUnit: s(l.kgPerUnit, 6),
      hasFreight: l.hasFreight,
      freightQty: s(l.freightQty, 3),
      freightAmt: s(l.freightAmt, 2),
      loadQty: s(l.loadQty, 3),
      loadAmt: s(l.loadAmt, 2),
      unloadQty: s(l.unloadQty, 3),
      unloadAmt: s(l.unloadAmt, 2),
      notes: l.notes,
    })),
  };
}

/**
 * A2-12: a 0.00 charge row is not saved. Left out of the array, a stored one sent at 0 is
 * soft-deleted by the charge sync. A row that names no amount at all is left to that sync.
 */
export function dropZeroCharges<T extends { cdAmount?: string | number | null }>(
  charges: T[] | undefined,
): T[] | undefined {
  return charges?.filter((c) => c.cdAmount === undefined || !dec(c.cdAmount).isZero());
}
