import { wordingFor, type UserWording } from 'src/common/error-wording/error-wording';
import { stockCostWithGst } from '../selling-price-bulk/stock-cost.reader';
import { SHOP_OUTWARD_LINE, type ScvMode, type ScvStatus, type ScvTitle } from './stock-conversion.constants';
import { defaultActual, qtyText, sum, ZERO, type Dec, type LotTake } from './stock-conversion.rules';
import { isWeighed, type ScvProblem, type Work, type WorkInput } from './stock-conversion.worker';

/**
 * Kit phase 1 B1 — the ONE document shape (plan §10.2) every route answers with: /save, /validate,
 * /get, /post and /cancel. Numbers are JSON numbers (quantities 3–6 dp, money 2 dp, rates 6 dp),
 * dates `YYYY-MM-DD`, instants ISO with the IST offset. `problems` only on /validate.
 */

export interface ScvHeaderOut {
  scvId: string | null;
  accYear: string;
  companyId: string;
  branchId: string;
  deviceId: string;
  deviceCode: string | null;
  mode: ScvMode;
  title: ScvTitle;
  slno: number | null;
  refno: string | null;
  docDate: string;
  docDatetime: string | null;
  toGodownId: string;
  toGodownName: string | null;
  fromGodownId: string | null;
  fromGodownName: string | null;
  packedByEmpId: string | null;
  packedByName: string | null;
  remarks: string | null;
  status: ScvStatus | null;
  versionNo: number | null;
  postedOn: string | null;
  cancelledOn: string | null;
  cancelReason: string | null;
  outSvhId: string | null;
  inSvhId: string | null;
  accountsVoucherId: string | null;
  /** Meat shop step 8b, only on a paper of a test average: true, and on its cleaning the Shop inward it belongs to. */
  isTest?: true;
  /** Only when a live bird is made from a live bird: to the cutting area, or back to the store. */
  shopMove?: 'INWARD' | 'OUTWARD';
  inwardId?: string;
  inwardRefno?: string;
}

export interface ScvLotOut {
  lotId: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  qty: number;
}

export interface ScvItemOut {
  lineId: string | null;
  lineNo: number;
  itemId: string;
  itemName: string;
  itemCode: string | null;
  unitId: string | null;
  unitName: string | null;
  isPack: boolean;
  /** The item's tick "Count with weight", as inputs[] have it: a live bird, so this Make is a Shop inward. */
  countWithWeight: boolean;
  inputText: string;
  /** N4 (11-30): a Make line made from ONE input — that input's id; several inputs / a Break: null. */
  inputItemId: string | null;
  inputPer1: number | null;
  qty: number;
  inputNeeded: number | null;
  inputUnitName: string | null;
  batchNo: string | null;
  packedOn: string;
  expiryDate: string | null;
  expirySuggested: string | null;
  expiryCap: string | null;
  expiryCapFrom: { lotId: string | null; batchNo: string | null; expiryDate: string; itemName: string } | null;
  packingRate: number;
  /** N4 (11-30): what packing put into the line's value (packing rate × qty plus the rounding paisa; may be −0.01). */
  packingValue: number;
  costRate: number;
  costRateWithGst: number | null;
  value: number;
  taxPerc: number;
  mrp: number | null;
  price: number | null;
  newMrp: number | null;
  newPrice: number | null;
  /** null on a POSTED / CANCELLED entry (N3, 11-30): no live stock is read for it. */
  onShelf: number | null;
  shelfMin: number | null;
  stickers: number;
  lotId: string | null;
  inStock: number | null;
  choices: Array<{
    recipeLineNo: number;
    inputItemId: string;
    inputName: string;
    options: Array<{ inputItemId: string; inputName: string; choiceNo: number; stockQty: number }>;
  }>;
  srcConversion: { scvId: string; accYear: string; refno: string; docDate: string } | null;
  problem: string | null;
}

export interface ScvInputOut {
  rowNo: number;
  inputItemId: string;
  inputName: string;
  unitName: string | null;
  forText: string;
  fromGodownId: string;
  fromGodownName: string | null;
  fromRule: string;
  /** Make: the input's stock a Make may take (lots expired before the entry date left out, U1). null on a POSTED / CANCELLED entry (N3). */
  inStock: number | null;
  allowsNegative: boolean;
  needed: number;
  /** As typed; null = blank. */
  actualUsed: number | null;
  /** P2 (11-30): what a blank Actual used means = needed + sameMaterialScrap (no loss). Break: null. */
  actualUsedDefault: number | null;
  /** An item counted with weight (live birds): the entry is a cleaning and shows the four below; else null. */
  countWithWeight: boolean;
  count: number | null;
  /** The kg a bird of the last receipt (a posted entry: as it was then). */
  perCount: number | null;
  /** true = Actual used was typed; false = birds × perCount, answered in actualUsedDefault (actualUsed null). */
  weighed: boolean | null;
  /** Cleaned kg ÷ live kg, %. */
  madePct: number | null;
  sameMaterialScrap: number;
  lossQty: number;
  lossPct: number;
  allowedPct: number;
  allowedQty: number;
  check: 'WITHIN' | 'ABOVE' | 'SHORT' | null;
  shortBy: number;
  canMake: number | null;
  lots: ScvLotOut[];
  costRate: number;
  value: number;
  scrapValue: number;
  writtenOffQty: number;
  writtenOffValue: number;
  intoItems: number;
  perUnitMade: number;
  bucket: string;
  per1: number | null;
  back: number | null;
  backDefault: number | null;
  problem: string | null;
}

export interface ScvScrapOut {
  lineNo: number;
  itemId: string;
  itemName: string;
  fromInputItemId: string | null;
  fromInputName: string | null;
  sameMaterial: boolean;
  unitName: string | null;
  qty: number;
  rate: number;
  value: number;
  intoGodownId: string;
  intoGodownName: string | null;
  suggested: boolean;
  lotId: string | null;
}

export interface ScvProblemOut {
  code: string;
  field: string;
  line: number | null;
  message: string;
  params?: Record<string, string | number>;
  rule?: string;
  status: number;
  stage: 'SAVE' | 'POST';
  confirmable: boolean;
  user: UserWording | null;
}

export interface ScvDocument {
  header: ScvHeaderOut;
  items: ScvItemOut[];
  inputs: ScvInputOut[];
  scrap: ScvScrapOut[];
  totals: {
    lines: number;
    inputs: number;
    madeQty: number;
    madeValue: number;
    inputValue: number;
    packingValue: number;
    scrapValue: number;
    writtenOffValue: number;
    backValue: number;
    outValue: number;
    backScaled: boolean;
  };
  checks: {
    aboveLoss: Array<{ inputItemId: string; lossPct: number; allowedPct: number; writtenOffQty: number; writtenOffValue: number }>;
    belowCost: Array<{ lineNo: number; price: number; costWithGst: number }>;
    short: Array<{ inputItemId: string; shortBy: number; canMake: number | null; lineNo: number | null; allowsNegative: boolean }>;
    canMake: Array<{ lineNo: number; qty: number }>;
  };
  problems?: ScvProblemOut[];
}

/** What the stored header adds to a worked document. */
export interface ScvStoredHeader {
  scvId: string;
  slno: bigint | number | null;
  refno: string;
  status: ScvStatus;
  versionNo: number;
  docDatetime: Date | null;
  postedOn: Date | null;
  cancelledOn: Date | null;
  cancelReason: string | null;
  outSvhId: string | null;
  inSvhId: string | null;
  accountsVoucherId: string | null;
  packedByName: string | null;
  deviceCode: string | null;
  isTest?: boolean;
  inwardId?: string | null;
  inwardRefno?: string | null;
}

const num = (v: Dec | null | undefined): number | null => (v === null || v === undefined ? null : v.toNumber());
const n0 = (v: Dec | null | undefined): number => (v ? v.toNumber() : 0);

/** An instant as ISO text on the shop's clock (+05:30). */
export function istIso(at: Date | null | undefined): string | null {
  if (!at) return null;
  const t = new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19);
  return `${t}+05:30`;
}

/** A cleaning's live kg worked from its birds. */
const worked = (r: WorkInput): boolean => r.count !== null && r.actualTyped !== null && !isWeighed(r);

const NO_COUNT = { countWithWeight: false, count: null, perCount: null, weighed: null, madePct: null };

/** A cleaning's birds; a posted entry keeps them when the item's tick is taken off later. */
function countOf(r: WorkInput): Pick<ScvInputOut, 'countWithWeight' | 'count' | 'perCount' | 'weighed' | 'madePct'> {
  if (!r.fact?.countWithWeight && r.count === null) return NO_COUNT;
  const live = r.actualTyped;
  return {
    countWithWeight: true,
    count: r.count,
    perCount: num(r.perCount),
    weighed: live === null ? null : isWeighed(r),
    madePct: live?.greaterThan(0) ? r.loss.needed.times(100).dividedBy(live).toDecimalPlaces(1).toNumber() : null,
  };
}

function lotsOf(takes: readonly LotTake[]): ScvLotOut[] {
  const by = new Map<string, ScvLotOut & { q: Dec }>();
  for (const t of takes) {
    const key = t.lotId || '';
    const row = by.get(key) ?? { lotId: t.lotId || null, batchNo: t.batchNo, expiryDate: t.expiryDate, qty: 0, q: ZERO };
    row.q = row.q.plus(t.qty);
    by.set(key, row);
  }
  return [...by.values()].map(({ q, ...r }) => ({ ...r, qty: q.toNumber() }));
}

export function presentProblems(problems: readonly ScvProblem[]): ScvProblemOut[] {
  return problems.map((p) => {
    const detail = { code: p.code, field: p.field, ...(p.params ? { params: p.params } : {}), ...(p.rule ? { rule: p.rule } : {}) };
    return {
      code: p.code,
      field: p.field,
      line: p.line,
      message: p.message,
      ...(p.params ? { params: p.params } : {}),
      ...(p.rule ? { rule: p.rule } : {}),
      status: p.status,
      stage: p.stage,
      confirmable: !!p.confirm,
      user: wordingFor(detail as Record<string, unknown>),
    };
  });
}

function shopMoveOf(work: Work): Pick<ScvHeaderOut, 'shopMove'> {
  if (work.doc.mode !== 'MAKE' || !work.lines.some((l) => l.fact?.countWithWeight) || !work.inputs.some((r) => r.fact?.countWithWeight)) return {};
  return { shopMove: work.lines.some((l) => l.uses.some((u) => u.recipeLineNo === SHOP_OUTWARD_LINE)) ? 'OUTWARD' : 'INWARD' };
}

export function presentWork(work: Work, stored: ScvStoredHeader | null, opts: { problems?: boolean } = {}): ScvDocument {
  const { doc } = work;
  const godownName = (id: string | null) => (id ? (work.names.godown.get(id) ?? null) : null);
  const itemName = (id: string | null) => (id ? (work.names.item.get(id) ?? id) : null);
  const make = doc.mode === 'MAKE';
  // N3: a POSTED / CANCELLED entry reads no live stock: its In stock / On shelf are null, not 0
  const live = !stored || stored.status === 'DRAFT';
  const liveQty = (v: Dec) => (live ? v.toNumber() : null);

  const header: ScvHeaderOut = {
    scvId: stored?.scvId ?? doc.scvId,
    accYear: doc.accYear,
    companyId: doc.companyId,
    branchId: doc.branchId,
    deviceId: doc.deviceId,
    deviceCode: stored?.deviceCode ?? doc.deviceCode,
    mode: doc.mode,
    title: work.title,
    slno: stored?.slno !== undefined && stored?.slno !== null ? Number(stored.slno) : doc.slno !== null ? Number(doc.slno) : null,
    refno: stored?.refno ?? null,
    docDate: doc.docDate,
    docDatetime: istIso(stored?.docDatetime),
    toGodownId: doc.toGodownId,
    toGodownName: godownName(doc.toGodownId),
    fromGodownId: doc.fromGodownId,
    fromGodownName: godownName(doc.fromGodownId),
    packedByEmpId: doc.packedByEmpId,
    packedByName: stored?.packedByName ?? null,
    remarks: doc.remarks,
    status: stored?.status ?? null,
    versionNo: stored?.versionNo ?? null,
    postedOn: istIso(stored?.postedOn),
    cancelledOn: istIso(stored?.cancelledOn),
    cancelReason: stored?.cancelReason ?? null,
    outSvhId: stored?.outSvhId ?? null,
    inSvhId: stored?.inSvhId ?? null,
    accountsVoucherId: stored?.accountsVoucherId ?? null,
    ...(stored?.isTest ? { isTest: true as const } : {}),
    ...shopMoveOf(work),
    ...(stored?.inwardId ? { inwardId: stored.inwardId, inwardRefno: stored.inwardRefno ?? '' } : {}),
  };

  const items: ScvItemOut[] = work.lines.map((l) => {
    const firstUse = l.uses[0];
    const pack = !!l.fact?.isPackOfInput;
    const one = l.uses.length === 1;
    const withGst = make ? stockCostWithGst(l.costRate, l.taxPerc) : null;
    return {
      lineId: l.lineId,
      lineNo: l.lineNo,
      itemId: l.itemId,
      itemName: l.fact?.itemName ?? l.itemId,
      itemCode: l.fact?.itemCode ?? null,
      unitId: l.fact?.baseUomId ?? null,
      unitName: l.fact?.baseUnitName ?? null,
      isPack: pack,
      countWithWeight: l.fact?.countWithWeight ?? false,
      inputText: make ? (one ? (itemName(firstUse.inputItemId) ?? '') : `${l.uses.length} inputs`) : '',
      inputItemId: make && one ? firstUse.inputItemId : null,
      inputPer1: make && one ? num(firstUse.per1) : null,
      qty: l.qty.toNumber(),
      inputNeeded: make && one ? num(firstUse.needed) : null,
      inputUnitName: make && one ? (work.inputs.find((r) => r.inputItemId === firstUse.inputItemId)?.fact?.baseUnitName ?? null) : null,
      batchNo: l.batchNo,
      packedOn: doc.docDate,
      expiryDate: l.expiry,
      expirySuggested: l.expirySuggested,
      expiryCap: l.expiryCap?.expiryDate ?? null,
      expiryCapFrom: l.expiryCap?.expiryDate
        ? { lotId: l.expiryCap.lotId || null, batchNo: l.expiryCap.batchNo, expiryDate: l.expiryCap.expiryDate, itemName: l.expiryCap.itemName }
        : null,
      packingRate: l.packingRate.toNumber(),
      packingValue: l.packingValue.toNumber(),
      costRate: l.costRate.toNumber(),
      costRateWithGst: withGst,
      value: l.value.toNumber(),
      taxPerc: l.taxPerc,
      mrp: num(l.mrp),
      price: num(l.price),
      newMrp: num(l.newMrp),
      newPrice: num(l.newPrice),
      onShelf: liveQty(l.onShelf),
      shelfMin: num(l.shelfMin),
      stickers: l.stickers,
      lotId: l.lotId,
      inStock: make ? null : liveQty(l.inStock),
      choices: l.choices,
      srcConversion: l.src ? { scvId: l.src.scvId, accYear: l.src.accYear, refno: l.src.refno, docDate: l.src.docDate } : null,
      problem: l.problem,
    };
  });

  const inputs: ScvInputOut[] = make
    ? work.inputs.map((r) => {
        const madeBy = work.lines.filter((l) => l.uses.some((u) => u.inputItemId === r.inputItemId));
        const madeQty = sum(madeBy.map((l) => l.qty));
        const unit = madeBy[0]?.fact?.baseUnitName ?? '';
        const packs = madeBy.every((l) => l.fact?.isPackOfInput);
        const forText = packs
          ? `${madeBy.length} ${madeBy.length === 1 ? 'pack' : 'packs'} · ${qtyText(madeQty)} ${unit}`.trim()
          : madeBy.length === 1
            ? `${madeBy[0].fact?.itemName ?? ''} × ${qtyText(madeQty)}`
            : `${madeBy.length} items · ${qtyText(madeQty)} ${unit}`.trim();
        return {
          rowNo: r.rowNo,
          inputItemId: r.inputItemId,
          inputName: r.fact?.itemName ?? r.inputItemId,
          unitName: r.fact?.baseUnitName ?? null,
          forText,
          fromGodownId: r.godownId,
          fromGodownName: godownName(r.godownId),
          fromRule: r.fromRule,
          inStock: liveQty(r.inStock),
          allowsNegative: r.allowsNegative,
          needed: r.loss.needed.toNumber(),
          // birds × kg a bird is a default, never "typed": echoed back as typed it would freeze when the birds change
          actualUsed: r.refusedKg ? r.refusedKg.toNumber() : worked(r) ? null : num(r.actualTyped),
          actualUsedDefault: (worked(r) ? r.actualTyped! : defaultActual({ sameScrap: r.sameScrap, uses: r.uses })).toNumber(),
          ...countOf(r),
          sameMaterialScrap: r.sameScrap.toNumber(),
          lossQty: r.loss.lossQty.toNumber(),
          lossPct: r.loss.lossPct.toNumber(),
          allowedPct: r.loss.allowedPct.toNumber(),
          allowedQty: r.loss.allowedQty.toNumber(),
          check: r.short ? 'SHORT' : r.loss.above ? 'ABOVE' : 'WITHIN',
          shortBy: r.shortBy.toNumber(),
          canMake: num(r.canMake),
          lots: lotsOf(r.uses.flatMap((u) => u.splits)),
          costRate: r.cost.costRate.toNumber(),
          value: r.outValue.toNumber(),
          scrapValue: r.cost.scrapValue.toNumber(),
          writtenOffQty: r.loss.excessQty.toNumber(),
          writtenOffValue: r.cost.writtenOffValue.toNumber(),
          intoItems: r.cost.intoItems.toNumber(),
          perUnitMade: r.cost.perUnitMade.toNumber(),
          bucket: 'SALEABLE',
          per1: null,
          back: null,
          backDefault: null,
          problem: r.problem,
        };
      })
    : work.backs.map((b) => ({
        rowNo: b.rowNo,
        inputItemId: b.inputItemId,
        inputName: b.fact?.itemName ?? b.inputItemId,
        unitName: b.fact?.baseUnitName ?? null,
        forText: b.fromItemIds.map((id) => itemName(id)).join(', '),
        fromGodownId: b.godownId,
        fromGodownName: godownName(b.godownId),
        fromRule: 'BACK_TO',
        // parked item 2 (fix batch 2): a back row's stock is never read — null on a draft too, not 0
        inStock: null,
        allowsNegative: true,
        needed: b.backDefault.toNumber(),
        actualUsed: b.back.toNumber(),
        actualUsedDefault: null,
        ...NO_COUNT,
        sameMaterialScrap: 0,
        lossQty: 0,
        lossPct: 0,
        allowedPct: 0,
        allowedQty: 0,
        check: null,
        shortBy: 0,
        canMake: null,
        lots: [{ lotId: b.lotId, batchNo: b.lot?.batchNo ?? null, expiryDate: b.lot?.expiryDate ?? null, qty: b.back.toNumber() }],
        costRate: b.rateWot.toNumber(),
        value: b.value.toNumber(),
        scrapValue: 0,
        writtenOffQty: 0,
        writtenOffValue: 0,
        intoItems: 0,
        perUnitMade: 0,
        bucket: b.bucket,
        per1: num(b.per1),
        back: b.back.toNumber(),
        backDefault: b.backDefault.toNumber(),
        problem: b.problem,
      }));

  const scrap: ScvScrapOut[] = work.scrap.map((s) => ({
    lineNo: s.lineNo,
    itemId: s.itemId,
    itemName: s.fact?.itemName ?? s.itemId,
    fromInputItemId: s.fromInputItemId,
    fromInputName: itemName(s.fromInputItemId),
    sameMaterial: s.sameMaterial,
    unitName: s.fact?.baseUnitName ?? null,
    qty: s.qty.toNumber(),
    rate: s.rate.toNumber(),
    value: s.value.toNumber(),
    intoGodownId: s.godownId,
    intoGodownName: godownName(s.godownId),
    suggested: s.suggested,
    lotId: s.lotId,
  }));

  const below = work.problems.filter((p) => p.code === 'SCV_PRICE_BELOW_COST');
  const out: ScvDocument = {
    header,
    items,
    inputs,
    scrap,
    totals: {
      lines: work.lines.length,
      inputs: make ? work.inputs.length : work.backs.length,
      madeQty: work.madeQty.toNumber(),
      madeValue: work.madeValue.toNumber(),
      inputValue: make ? work.outValue.toNumber() : work.backValue.toNumber(),
      packingValue: work.packingValue.toNumber(),
      scrapValue: work.scrapValue.toNumber(),
      writtenOffValue: work.writtenOff.toNumber(),
      backValue: work.backValue.toNumber(),
      outValue: work.outValue.toNumber(),
      backScaled: work.breakScaled,
    },
    checks: {
      aboveLoss: work.inputs
        .filter((r) => r.loss.above)
        .map((r) => ({
          inputItemId: r.inputItemId,
          lossPct: r.loss.lossPct.toNumber(),
          allowedPct: r.loss.allowedPct.toNumber(),
          writtenOffQty: r.loss.excessQty.toNumber(),
          writtenOffValue: r.cost.writtenOffValue.toNumber(),
        })),
      belowCost: below.map((p) => {
        const line = work.lines.find((l) => l.lineNo === p.line);
        return {
          lineNo: p.line ?? 0,
          price: n0(line?.newPrice),
          costWithGst: line ? (stockCostWithGst(line.costRate, line.taxPerc) ?? 0) : 0,
        };
      }),
      short: work.inputs
        .filter((r) => r.short)
        .map((r) => ({ inputItemId: r.inputItemId, shortBy: r.shortBy.toNumber(), canMake: num(r.canMake), lineNo: r.canMakeLine, allowsNegative: r.allowsNegative })),
      canMake: make
        ? work.inputs
            .filter((r) => r.short && r.canMakeLine !== null && r.canMake !== null)
            .map((r) => ({ lineNo: r.canMakeLine as number, qty: (r.canMake as Dec).toNumber() }))
            .filter((x, i, all) => all.findIndex((y) => y.lineNo === x.lineNo) === i)
        : [],
    },
  };
  if (opts.problems) {
    out.problems = presentProblems(work.problems);
  }
  return out;
}
