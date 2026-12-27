import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { resolveItemTaxRates } from 'src/modules/Inventory/utils/item-tax-rate.helper';
import type { ScvMode, ScvStatus, ScvTitle } from './stock-conversion.constants';
import { StockConversionGateway } from './stock-conversion.gateway';
import type { ScvStoredHeader } from './stock-conversion.present';
import { D, ZERO, lossCheck, sum, type Dec, type LotTake } from './stock-conversion.rules';
import type { NormalDoc, Work, WorkBack, WorkInput, WorkLine, WorkScrap, WorkUse } from './stock-conversion.worker';

type Client = Prisma.TransactionClient | PrismaService;

/** The entry's header row, as the service reads and locks it. */
export interface ScvHeaderRow {
  scvId: string;
  accYear: string;
  companyId: string;
  branchId: string;
  deviceId: string;
  sessionId: string | null;
  mode: ScvMode;
  slno: bigint;
  refno: string;
  docDate: string;
  docDatetime: Date;
  toGodownId: string;
  fromGodownId: string | null;
  packedByEmpId: string | null;
  remarks: string | null;
  status: ScvStatus;
  versionNo: number;
  outSvhId: string | null;
  inSvhId: string | null;
  accVoucherId: string | null;
  postedOn: Date | null;
  cancelledOn: Date | null;
  cancelReason: string | null;
  madeQty: Prisma.Decimal;
  inputValue: Prisma.Decimal;
  packingValue: Prisma.Decimal;
  scrapValue: Prisma.Decimal;
  writtenOffValue: Prisma.Decimal;
  madeValue: Prisma.Decimal;
  deviceCode: string | null;
  packedByName: string | null;
  /** Meat shop step 8b: a paper of a test average. */
  isTest: boolean;
  /** A test's cleaning: its Shop inward; null = none. */
  inwardId: string | null;
  inwardRefno: string | null;
  createdBy: string | null;
}

export interface ScvChildren {
  items: Prisma.StockConversionItemGetPayload<object>[];
  uses: Prisma.StockConversionUseGetPayload<object>[];
  inputs: Prisma.StockConversionInputGetPayload<object>[];
  scrap: Prisma.StockConversionScrapGetPayload<object>[];
}

const day = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);
const dateOf = (iso: string | null | undefined): Date | null => (iso ? new Date(`${iso}T00:00:00Z`) : null);

@Injectable()
export class StockConversionStore {
  constructor(private readonly gateway: StockConversionGateway) {}

  /** The header, optionally locked (FOR UPDATE); null when it is not there. */
  async header(client: Client, scvId: string, accYear: string, lock = false): Promise<ScvHeaderRow | null> {
    const forUpdate = lock ? Prisma.sql`FOR UPDATE OF h` : Prisma.empty;
    const [row] = await client.$queryRaw<ScvHeaderRow[]>`
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_company_id AS "companyId",
             h.scv_branch_id AS "branchId", h.scv_device_id AS "deviceId", h.scv_session_id AS "sessionId",
             h.scv_mode AS "mode", h.scv_slno AS "slno", h.scv_refno AS "refno", h.scv_doc_date::text AS "docDate",
             h.scv_doc_datetime AS "docDatetime", h.scv_to_godown_id AS "toGodownId", h.scv_from_godown_id AS "fromGodownId",
             h.scv_packed_by_emp_id AS "packedByEmpId", h.scv_remarks AS "remarks", h.scv_status AS "status",
             h.scv_version_no AS "versionNo", h.scv_out_svh_id AS "outSvhId", h.scv_in_svh_id AS "inSvhId",
             h.scv_acc_voucher_id AS "accVoucherId", h.scv_posted_on AS "postedOn", h.scv_cancelled_on AS "cancelledOn",
             h.scv_cancel_reason AS "cancelReason", h.scv_made_qty AS "madeQty", h.scv_input_value AS "inputValue",
             h.scv_packing_value AS "packingValue", h.scv_scrap_value AS "scrapValue",
             h.scv_written_off_value AS "writtenOffValue", h.scv_made_value AS "madeValue",
             (SELECT d.dev_code FROM fixed.device_master d WHERE d.dev_id = h.scv_device_id) AS "deviceCode",
             (SELECT e.emp_name FROM public.employee_master e WHERE e.emp_id = h.scv_packed_by_emp_id) AS "packedByName",
             h.scv_is_test AS "isTest", k.scv_id AS "inwardId", k.scv_refno AS "inwardRefno",
             h.scv_created_by AS "createdBy"
        FROM stock.stock_conversion h
        /* LEFT: only a test's cleaning has an inward */
        LEFT JOIN stock.stock_conversion k ON h.scv_link_src_doc_type = 'STOCK_CONVERSION' AND k.scv_id = h.scv_link_src_doc_id
         AND k.scv_acc_year = h.scv_link_src_acc_year
       WHERE h.scv_id = ${scvId}::uuid AND h.scv_acc_year = ${accYear}::bpchar AND h.scv_is_deleted = false
       ${forUpdate}`;
    return row ? { ...row, versionNo: Number(row.versionNo) } : null;
  }

  /** The year of this company and branch's POSTED Make with this id, whatever its date; null = none posted. */
  async postedMakeYear(client: Client, scvId: string, companyId: string, branchId: string): Promise<string | null> {
    const [row] = await client.$queryRaw<{ accYear: string }[]>`
      SELECT btrim(h.scv_acc_year) AS "accYear"
        FROM stock.stock_conversion h
       WHERE h.scv_id = ${scvId}::uuid AND h.scv_company_id = ${companyId}::uuid AND h.scv_branch_id = ${branchId}::uuid
         AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
       LIMIT 1`;
    return row?.accYear ?? null;
  }

  async children(client: Client, scvId: string, accYear: string): Promise<ScvChildren> {
    const where = { AccYear: accYear, ConversionId: scvId };
    const [items, uses, inputs, scrap] = await Promise.all([
      client.stockConversionItem.findMany({
        where: { scviConversionId: where.ConversionId, scviAccYear: where.AccYear, scviIsDeleted: false },
        orderBy: { scviLineNo: 'asc' },
      }),
      client.stockConversionUse.findMany({
        where: { scvuConversionId: where.ConversionId, scvuAccYear: where.AccYear, scvuIsDeleted: false },
        orderBy: [{ scvuOutLineNo: 'asc' }, { scvuItemLineNo: 'asc' }, { scvuRecipeLineNo: 'asc' }],
      }),
      client.stockConversionInput.findMany({
        where: { scvnConversionId: where.ConversionId, scvnAccYear: where.AccYear, scvnIsDeleted: false },
        orderBy: { scvnRowNo: 'asc' },
      }),
      client.stockConversionScrap.findMany({
        where: { scvsConversionId: where.ConversionId, scvsAccYear: where.AccYear, scvsIsDeleted: false },
        orderBy: { scvsLineNo: 'asc' },
      }),
    ]);
    return { items, uses, inputs, scrap };
  }

  storedHeader(h: ScvHeaderRow): ScvStoredHeader {
    return {
      scvId: h.scvId,
      slno: h.slno,
      refno: h.refno,
      status: h.status,
      versionNo: h.versionNo,
      docDatetime: h.docDatetime,
      postedOn: h.postedOn,
      cancelledOn: h.cancelledOn,
      cancelReason: h.cancelReason,
      outSvhId: h.outSvhId,
      inSvhId: h.inSvhId,
      accountsVoucherId: h.accVoucherId,
      packedByName: h.packedByName,
      deviceCode: h.deviceCode,
      isTest: h.isTest,
      inwardId: h.inwardId,
      inwardRefno: h.inwardRefno,
    };
  }

  /**
   * A stored DRAFT as the request it was saved from (the GET and the post re-work it). A Make carries
   * its use rows as FROZEN (P1): the worker builds its uses from them, never from the live recipe,
   * and no use row is turned into an "or" pick (S3: a pick a later recipe edit dropped is no refusal).
   */
  toNormal(h: ScvHeaderRow, c: ScvChildren, flags: { confirmAboveLoss?: boolean; confirmBelowCost?: boolean; confirmKgPerCount?: boolean } = {}): NormalDoc {
    const make = h.mode === 'MAKE';
    return {
      scvId: h.scvId,
      accYear: h.accYear,
      companyId: h.companyId,
      branchId: h.branchId,
      deviceId: h.deviceId,
      mode: h.mode,
      docDate: h.docDate,
      toGodownId: h.toGodownId,
      fromGodownId: h.fromGodownId,
      packedByEmpId: h.packedByEmpId,
      remarks: h.remarks,
      confirmAboveLoss: flags.confirmAboveLoss === true,
      confirmBelowCost: flags.confirmBelowCost === true,
      confirmKgPerCount: flags.confirmKgPerCount === true,
      items: c.items.map((i) => ({
        lineNo: i.scviLineNo,
        lineId: i.scviId,
        itemId: i.scviItemId,
        qty: D(i.scviQty),
        batchNo: i.scviBatchNo,
        expiryDate: day(i.scviExpiryDate),
        packingRate: D(i.scviPackingRate),
        newMrp: i.scviNewMrp ? D(i.scviNewMrp) : null,
        newPrice: i.scviNewPrice ? D(i.scviNewPrice) : null,
        stickers: i.scviStickers,
        choices: [],
        lotId: make ? null : i.scviLotId,
      })),
      frozen: make
        ? c.uses.map((u) => ({
            itemLineNo: u.scvuItemLineNo,
            recipeLineNo: u.scvuRecipeLineNo,
            choiceNo: u.scvuChoiceNo,
            inputItemId: u.scvuInputItemId,
            per1: D(u.scvuQtyPer1),
            lossPct: D(u.scvuLossPct),
            needed: D(u.scvuNeededQty),
          }))
        : null,
      inputs: make
        ? c.inputs.map((r) => ({
            inputItemId: r.scvnInputItemId,
            fromGodownId: r.scvnGodownId,
            actualUsed: r.scvnActualQty ? D(r.scvnActualQty) : null,
            count: r.scvnCount,
            perCount: r.scvnQtyPerCount ? D(r.scvnQtyPerCount) : null,
          }))
        : [],
      back: make
        ? []
        : c.inputs.filter((r) => r.scvnLotId).map((r) => ({ inputItemId: r.scvnInputItemId, lotId: r.scvnLotId as string, back: D(r.scvnActualQty) })),
      scrap: c.scrap.map((s) => ({
        lineNo: s.scvsLineNo,
        itemId: s.scvsItemId,
        fromInputItemId: s.scvsFromInputItemId,
        qty: D(s.scvsQty),
        rate: D(s.scvsRate),
        intoGodownId: s.scvsGodownId,
        suggested: s.scvsIsSuggested,
      })),
      slno: h.slno,
      deviceCode: h.deviceCode,
    };
  }

  /**
   * A POSTED / CANCELLED entry exactly as it was posted: every figure from its own rows (and the
   * lots from its REPACK_OUT ledger rows), never re-worked against today's recipe or stock.
   */
  async postedWork(client: Client, h: ScvHeaderRow, c: ScvChildren): Promise<Work> {
    const doc = this.toNormal(h, c);
    const make = h.mode === 'MAKE';
    const ids = [
      ...c.items.map((i) => i.scviItemId),
      ...c.uses.map((u) => u.scvuInputItemId),
      ...c.inputs.map((r) => r.scvnInputItemId),
      ...c.scrap.map((s) => s.scvsItemId),
    ];
    const facts = await this.gateway.items(client, ids);
    const lots = await this.gateway.lots(client, [...c.items.map((i) => i.scviLotId), ...c.inputs.map((r) => r.scvnLotId)].filter((x): x is string => !!x));
    const names = await this.gateway.names(client, {
      godowns: [h.toGodownId, h.fromGodownId ?? '', ...c.inputs.map((r) => r.scvnGodownId), ...c.scrap.map((s) => s.scvsGodownId)],
    });
    const out = h.outSvhId ? await this.gateway.ledgerSplits(client, h.outSvhId, h.accYear) : [];
    const taxes = await resolveItemTaxRates(client, c.items.map((i) => i.scviItemId), new Date(`${h.docDate}T00:00:00Z`));
    const prices = await this.gateway.priceLines(client, { companyId: h.companyId, branchId: h.branchId }, c.items.map((i) => i.scviItemId));

    const uses: WorkUse[] = c.uses.map((u, k) => {
      const outLine = u.scvuOutLineNo ?? k + 1;
      const rows = out.filter((r) => r.lineNo === outLine);
      return {
        index: outLine - 1,
        lineNo: u.scvuItemLineNo,
        recipeLineNo: u.scvuRecipeLineNo,
        choiceNo: u.scvuChoiceNo,
        inputItemId: u.scvuInputItemId,
        per1: D(u.scvuQtyPer1),
        lossPct: D(u.scvuLossPct),
        needed: D(u.scvuNeededQty),
        used: D(u.scvuUsedQty),
        splits: rows.map((r) => ({ lotId: r.lotId ?? '', batchNo: r.batchNo, expiryDate: r.expiryDate, qty: r.qty, rateWot: r.rateWot })),
        outValue: sum(rows.map((r) => r.valueWot)),
        value: D(u.scvuValue),
        scrapValue: D(u.scvuScrapValue),
        writtenOff: D(u.scvuWrittenOffValue),
      };
    });

    const lines: WorkLine[] = c.items.map((i) => {
      const own = uses.filter((u) => u.lineNo === i.scviLineNo);
      const fact = facts.get(i.scviItemId) ?? null;
      const capTake = own.flatMap((u) => u.splits).reduce<LotTake | null>(
        (best, t) => (t.expiryDate && (!best || t.expiryDate < (best.expiryDate as string)) ? t : best),
        null,
      );
      const capUse = capTake ? own.find((u) => u.splits.includes(capTake)) : undefined;
      const pl = prices.get(i.scviItemId);
      const lot = i.scviLotId ? (lots.get(i.scviLotId) ?? null) : null;
      return {
        lineNo: i.scviLineNo,
        lineId: i.scviId,
        itemId: i.scviItemId,
        fact,
        qty: D(i.scviQty),
        uses: own,
        choices: [],
        batchNo: i.scviBatchNo ?? lot?.batchNo ?? null,
        typedExpiry: day(i.scviExpiryDate),
        expirySuggested: day(i.scviExpiryDate),
        expiryCap: capTake ? { ...capTake, itemName: facts.get(capUse?.inputItemId ?? '')?.itemName ?? '' } : null,
        expiry: day(i.scviExpiryDate) ?? lot?.expiryDate ?? null,
        packingRate: D(i.scviPackingRate),
        fromInputs: sum(own.map((u) => u.value)),
        packingValue: make ? D(i.scviValue).minus(sum(own.map((u) => u.value))) : ZERO,
        value: D(i.scviValue),
        costRate: D(i.scviCostRate),
        taxPerc: taxes.get(i.scviItemId)?.taxPerc ?? 0,
        mrp: pl?.mrp ?? null,
        price: pl && pl.prices[1].greaterThan(0) ? pl.prices[1] : null,
        newMrp: i.scviNewMrp ? D(i.scviNewMrp) : null,
        newPrice: i.scviNewPrice ? D(i.scviNewPrice) : null,
        onShelf: ZERO,
        shelfMin: null,
        stickers: i.scviStickers,
        lotId: i.scviLotId,
        src: i.scviSrcConversionId
          ? { scvId: i.scviSrcConversionId, accYear: (i.scviSrcAccYear ?? '').trim(), refno: '', docDate: '', outSvhId: null, lineId: '', lineNo: 0, qty: ZERO, costRate: ZERO }
          : null,
        inStock: ZERO,
        lot,
        problem: null,
      };
    });
    // a Break line's source Make, for words
    for (const line of lines) {
      if (line.src) {
        const [s] = await client.$queryRaw<Array<{ refno: string; docDate: string }>>`
          SELECT scv_refno AS "refno", scv_doc_date::text AS "docDate" FROM stock.stock_conversion
           WHERE scv_id = ${line.src.scvId}::uuid AND scv_acc_year = ${line.src.accYear}::bpchar`;
        if (s) {
          line.src.refno = s.refno;
          line.src.docDate = s.docDate;
        }
      }
    }

    const inputs: WorkInput[] = make
      ? c.inputs.map((r) => {
          const own = uses.filter((u) => u.inputItemId === r.scvnInputItemId);
          const loss = lossCheck({ inputItemId: r.scvnInputItemId, actual: r.scvnActualQty ? D(r.scvnActualQty) : null, sameScrap: D(r.scvnSameScrapQty), uses: own });
          const value = D(r.scvnValue);
          const wo = D(r.scvnWrittenOffValue);
          const scrapValue = D(r.scvnScrapValue);
          const needed = sum(own.map((u) => u.needed));
          const into = value.minus(wo).minus(scrapValue);
          return {
            rowNo: r.scvnRowNo,
            inputItemId: r.scvnInputItemId,
            fact: facts.get(r.scvnInputItemId) ?? null,
            godownId: r.scvnGodownId,
            fromRule: 'STORED' as const,
            uses: own,
            actualTyped: r.scvnActualQty ? D(r.scvnActualQty) : null,
            count: r.scvnCount,
            perCount: r.scvnQtyPerCount ? D(r.scvnQtyPerCount) : null,
            sameScrap: D(r.scvnSameScrapQty),
            loss: { ...loss, excessQty: D(r.scvnWrittenOffQty) },
            inStock: ZERO,
            allowsNegative: true,
            short: false,
            shortBy: ZERO,
            canMake: null,
            canMakeLine: null,
            outValue: value,
            cost: {
              writtenOffValue: wo,
              scrapValue,
              intoItems: into,
              useValues: own.map((u) => u.value),
              useScrap: own.map((u) => u.scrapValue),
              useWrittenOff: own.map((u) => u.writtenOff),
              perUnitMade: needed.greaterThan(0) ? into.dividedBy(needed).toDecimalPlaces(6) : ZERO,
              costRate: D(r.scvnCostRate),
            },
            problem: null,
          };
        })
      : [];
    const backs: WorkBack[] = make
      ? []
      : c.inputs.map((r) => ({
          rowNo: r.scvnRowNo,
          inputItemId: r.scvnInputItemId,
          fact: facts.get(r.scvnInputItemId) ?? null,
          lotId: r.scvnLotId ?? '',
          lot: r.scvnLotId ? (lots.get(r.scvnLotId) ?? null) : null,
          // NIT 4 (fix batch 2): the source use's qty per 1 is not stored on a Break's row: null, not 0
          per1: null,
          backDefault: D(r.scvnNeededQty),
          back: D(r.scvnActualQty),
          rateWot: D(r.scvnCostRate),
          value: D(r.scvnValue),
          bucket: r.scvnBucket === 'EXPIRED' ? 'EXPIRED' : 'SALEABLE',
          godownId: r.scvnGodownId,
          fromItemIds: [],
          problem: null,
        }));
    const scrap: WorkScrap[] = c.scrap.map((s) => ({
      lineNo: s.scvsLineNo,
      itemId: s.scvsItemId,
      fact: facts.get(s.scvsItemId) ?? null,
      fromInputItemId: s.scvsFromInputItemId,
      sameMaterial: s.scvsSameMaterial,
      qty: D(s.scvsQty),
      rate: D(s.scvsRate),
      value: D(s.scvsValue),
      godownId: s.scvsGodownId,
      suggested: s.scvsIsSuggested,
      lotId: s.scvsLotId,
    }));
    const title: ScvTitle = make ? (lines.length > 0 && lines.every((l) => l.fact?.isPackOfInput) ? 'REPACK' : 'MAKE') : 'BREAK';
    return {
      doc,
      title,
      lines,
      inputs,
      backs,
      scrap,
      outValue: make ? D(h.inputValue) : D(h.madeValue),
      packingValue: D(h.packingValue),
      scrapValue: D(h.scrapValue),
      writtenOff: D(h.writtenOffValue),
      backValue: make ? ZERO : D(h.inputValue),
      madeQty: D(h.madeQty),
      madeValue: D(h.madeValue),
      belowCostPolicy: 'allow',
      breakScaled: false,
      problems: [],
      names: {
        godown: new Map([...names.godown].map(([k, v]) => [k, v.name])),
        item: new Map([...facts].map(([k, v]) => [k, v.itemName])),
      },
    };
  }

  /**
   * The entry's children as the worked document has them: deleted and written again on every
   * save (a DRAFT moved nothing) and once more at post with the posted figures and lots.
   */
  async writeChildren(
    tx: Prisma.TransactionClient,
    work: Work,
    h: { scvId: string; accYear: string; companyId: string; branchId: string },
    actor: string,
    posted?: {
      lineLots: Map<number, string | null>;
      scrapLots: Map<number, string | null>;
      oldPrices: Map<number, unknown>;
      batchOf: (lineNo: number) => string | null;
    },
  ): Promise<void> {
    const key = { conv: h.scvId, year: h.accYear };
    await tx.stockConversionItem.deleteMany({ where: { scviConversionId: key.conv, scviAccYear: key.year } });
    await tx.stockConversionUse.deleteMany({ where: { scvuConversionId: key.conv, scvuAccYear: key.year } });
    await tx.stockConversionInput.deleteMany({ where: { scvnConversionId: key.conv, scvnAccYear: key.year } });
    await tx.stockConversionScrap.deleteMany({ where: { scvsConversionId: key.conv, scvsAccYear: key.year } });
    const base = { company: h.companyId, branch: h.branchId };
    const make = work.doc.mode === 'MAKE';
    if (work.lines.length) {
      await tx.stockConversionItem.createMany({
        data: work.lines.map((l) => ({
          scviAccYear: key.year,
          scviConversionId: key.conv,
          scviCompanyId: base.company,
          scviBranchId: base.branch,
          scviLineNo: l.lineNo,
          scviItemId: l.itemId,
          scviUomId: l.fact?.baseUomId as string,
          scviQty: l.qty,
          scviGodownId: make ? work.doc.toGodownId : (work.doc.fromGodownId as string),
          scviLotId: make ? (posted?.lineLots.get(l.lineNo) ?? null) : l.lotId,
          scviBatchNo: make ? (posted ? posted.batchOf(l.lineNo) : l.batchNo) : l.batchNo,
          scviMfgDate: make ? dateOf(work.doc.docDate) : null,
          scviExpiryDate: make ? dateOf(posted ? l.expiry : l.typedExpiry) : dateOf(l.expiry),
          scviPackingRate: make ? l.packingRate : ZERO,
          scviNewMrp: l.newMrp,
          scviNewPrice: l.newPrice,
          scviOldPrices: (posted?.oldPrices.get(l.lineNo) as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull,
          scviStickers: make ? l.stickers : 0,
          scviSrcConversionId: l.src?.scvId ?? null,
          scviSrcAccYear: l.src?.accYear ?? null,
          scviCostRate: l.costRate,
          scviValue: l.value,
          scviCreatedBy: actor,
        })),
      });
    }
    if (make) {
      const uses = work.lines.flatMap((l) => l.uses);
      if (uses.length) {
        await tx.stockConversionUse.createMany({
          data: uses.map((u) => ({
            scvuAccYear: key.year,
            scvuConversionId: key.conv,
            scvuCompanyId: base.company,
            scvuBranchId: base.branch,
            scvuItemLineNo: u.lineNo,
            scvuRecipeLineNo: u.recipeLineNo,
            scvuChoiceNo: u.choiceNo,
            scvuInputItemId: u.inputItemId,
            scvuQtyPer1: u.per1,
            scvuLossPct: u.lossPct,
            scvuNeededQty: u.needed,
            scvuUsedQty: u.used,
            scvuValue: nonNeg(u.value),
            scvuScrapValue: nonNeg(u.scrapValue),
            scvuWrittenOffValue: posted ? nonNeg(u.writtenOff) : ZERO,
            scvuOutLineNo: u.index + 1,
            scvuCreatedBy: actor,
          })),
        });
      }
      if (work.inputs.length) {
        await tx.stockConversionInput.createMany({
          data: work.inputs.map((r) => ({
            scvnAccYear: key.year,
            scvnConversionId: key.conv,
            scvnCompanyId: base.company,
            scvnBranchId: base.branch,
            scvnRowNo: r.rowNo,
            scvnInputItemId: r.inputItemId,
            scvnUomId: r.fact?.baseUomId as string,
            scvnGodownId: r.godownId,
            scvnNeededQty: r.loss.needed,
            scvnActualQty: r.refusedKg ?? r.actualTyped,
            scvnCount: r.count,
            scvnQtyPerCount: r.count === null ? null : r.perCount,
            scvnSameScrapQty: r.sameScrap,
            scvnLossQty: r.loss.lossQty,
            scvnAllowedQty: r.loss.allowedQty,
            scvnWrittenOffQty: posted ? r.loss.excessQty : ZERO,
            scvnLotId: posted ? (r.uses.flatMap((u) => u.splits).find((s) => s.lotId)?.lotId ?? null) : null,
            scvnBucket: 'SALEABLE',
            scvnCostRate: r.cost.costRate,
            scvnValue: r.outValue,
            scvnWrittenOffValue: posted ? r.cost.writtenOffValue : ZERO,
            scvnScrapValue: r.cost.scrapValue,
            scvnCreatedBy: actor,
          })),
        });
      }
    } else if (work.backs.length) {
      await tx.stockConversionInput.createMany({
        data: work.backs.map((b) => ({
          scvnAccYear: key.year,
          scvnConversionId: key.conv,
          scvnCompanyId: base.company,
          scvnBranchId: base.branch,
          scvnRowNo: b.rowNo,
          scvnInputItemId: b.inputItemId,
          scvnUomId: b.fact?.baseUomId as string,
          scvnGodownId: b.godownId,
          scvnNeededQty: b.backDefault,
          scvnActualQty: b.back,
          scvnLotId: b.lotId,
          scvnBucket: b.bucket,
          scvnCostRate: b.rateWot,
          scvnValue: b.value,
          scvnCreatedBy: actor,
        })),
      });
    }
    if (work.scrap.length) {
      await tx.stockConversionScrap.createMany({
        data: work.scrap.map((s) => ({
          scvsAccYear: key.year,
          scvsConversionId: key.conv,
          scvsCompanyId: base.company,
          scvsBranchId: base.branch,
          scvsLineNo: s.lineNo,
          scvsItemId: s.itemId,
          scvsUomId: s.fact?.baseUomId as string,
          scvsFromInputItemId: s.fromInputItemId,
          scvsSameMaterial: s.sameMaterial,
          scvsQty: s.qty,
          scvsRate: s.rate,
          scvsValue: s.value,
          scvsGodownId: s.godownId,
          scvsLotId: posted?.scrapLots.get(s.lineNo) ?? null,
          scvsIsSuggested: s.suggested,
          scvsCreatedBy: actor,
        })),
      });
    }
  }

  /**
   * The header's totals as the worked document has them. V1 (fix batch 2): the packing value is
   * stored SIGNED — the 6 dp cost rate can round a large qty's line a paisa under its inputs
   * (madeLineValue), a packing of −0.01 — so the header, the lines and the SCV voucher agree. The
   * relaxed ck_scv_totals (the fix-3 migration) takes it; until it is applied that one case fails.
   */
  totals(work: Work): {
    scvLineCount: number;
    scvMadeQty: Dec;
    scvInputValue: Dec;
    scvPackingValue: Dec;
    scvScrapValue: Dec;
    scvWrittenOffValue: Dec;
    scvMadeValue: Dec;
  } {
    const make = work.doc.mode === 'MAKE';
    return {
      scvLineCount: work.lines.length,
      scvMadeQty: work.madeQty,
      scvInputValue: nonNeg(make ? work.outValue : work.backValue),
      scvPackingValue: work.packingValue,
      scvScrapValue: nonNeg(work.scrapValue),
      scvWrittenOffValue: nonNeg(work.writtenOff),
      scvMadeValue: nonNeg(work.madeValue),
    };
  }
}

const nonNeg = (v: Dec): Dec => (v.lessThan(0) ? ZERO : v);
