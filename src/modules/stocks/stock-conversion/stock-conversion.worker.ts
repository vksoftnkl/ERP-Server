import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import { BULK_GODOWN_SETTING_KEY } from 'src/modules/settings/appSettings/app-settings.validation';
import { ItemRecipeGateway, type RecipeRowRecord } from 'src/modules/Inventory/item-recipe/item-recipe.gateway';
import { inputLevelBreak, usersLevelBreak } from 'src/modules/Inventory/item-recipe/item-recipe.service';
import { resolveItemTaxRates } from 'src/modules/Inventory/utils/item-tax-rate.helper';
import { resolveBelowCostPolicy } from '../selling-price-bulk/below-cost-policy.helper';
import { money as moneyText } from '../selling-price-bulk/purchase-price-step.rules';
import { stockCostWithGst } from '../selling-price-bulk/stock-cost.reader';
import type { BelowCostPolicy } from '../selling-price-bulk/types/selling-price-bulk.types';
import { EMPTY_BAG_SETTING_KEY, SHOP_OUTWARD_LINE, ScvErrorCode, type ScvMode, type ScvTitle } from './stock-conversion.constants';
import {
  StockConversionGateway,
  type ScvItemFact,
  type ScvLedgerSplit,
  type ScvLotFact,
  type ScvPolicy,
  type ScvSourceMake,
} from './stock-conversion.gateway';
import {
  D,
  ZERO,
  assignTakes,
  breakWork,
  canMake,
  defaultActual,
  defaultBack,
  emptyBags,
  expiredOn,
  expiryCapOf,
  inputCost,
  ledgerValue,
  lossCheck,
  madeLineValue,
  pickLots,
  qty6,
  qtyText,
  rate6,
  suggestedExpiry,
  sum,
  usedQtys,
  type Dec,
  type InputCost,
  type LossCheck,
  type LotTake,
} from './stock-conversion.rules';

type Client = Prisma.TransactionClient | PrismaService;

/** App Settings, Meat shop: WARN | REFUSE a kg a bird outside the item's limits (as Purchase Entry and the GRN). */
const KG_PER_BIRD_SETTING_KEY = 'meatshop.kg_per_bird_check';

/**
 * Kit phase 1 B1 — the worked document (plan §10.2 / §10.3 / §11): one builder for /validate,
 * /save, the GET of a draft and the post, so the screen's preview and the post can never disagree
 * about a rule. It reads, never writes.
 *
 * A Make is worked twice at post: first as a preview (the lots each use will take, picked here by
 * the item's issue strategy — the OUT voucher then NAMES them), then `recost` with the REPACK_OUT
 * ledger rows the engine actually wrote (their cost), which every figure after it follows.
 */

// ── the normalised request (from the DTO, or from the stored rows of a draft) ──────

export interface NormalItem {
  lineNo: number;
  lineId: string | null;
  itemId: string;
  qty: Dec;
  batchNo: string | null;
  expiryDate: string | null;
  packingRate: Dec | null;
  newMrp: Dec | null;
  newPrice: Dec | null;
  stickers: number | null;
  choices: Array<{ recipeLineNo: number; inputItemId: string }>;
  lotId: string | null;
}

export interface NormalInput {
  inputItemId: string;
  fromGodownId: string | null;
  actualUsed: Dec | null;
  /** An input counted with weight: how many went in; undefined = not sent (an older client): a draft keeps its own. */
  count?: number | null;
  /** A stored draft's kg a bird (a request never sends it: it is read from the last receipt). */
  perCount?: Dec | null;
}

export interface NormalScrap {
  lineNo: number;
  itemId: string;
  fromInputItemId: string | null;
  qty: Dec;
  rate: Dec | null;
  intoGodownId: string | null;
  suggested?: boolean;
}

export interface NormalBack {
  inputItemId: string;
  lotId: string;
  back: Dec;
}

/**
 * P1 (plan §9 stock_conversion_use, §10.3 rule 3): one use row as a save froze it. A stored DRAFT
 * is worked (its GET and its post) from these, never from the live recipe: a recipe edited after
 * the save neither refuses nor changes the post; only stock and prices are read again.
 */
export interface FrozenUse {
  itemLineNo: number;
  recipeLineNo: number;
  choiceNo: number;
  inputItemId: string;
  per1: Dec;
  lossPct: Dec;
  needed: Dec;
}

export interface NormalDoc {
  scvId: string | null;
  accYear: string;
  companyId: string;
  branchId: string;
  deviceId: string;
  mode: ScvMode;
  docDate: string;
  toGodownId: string;
  fromGodownId: string | null;
  packedByEmpId: string | null;
  remarks: string | null;
  confirmAboveLoss: boolean;
  confirmBelowCost: boolean;
  confirmKgPerCount?: boolean;
  items: NormalItem[];
  inputs: NormalInput[];
  scrap: NormalScrap[];
  back: NormalBack[];
  /** A stored Make's frozen use rows (P1); null = read the live recipe (a /validate or /save body). */
  frozen: FrozenUse[] | null;
  /** Known once saved: the number, and the device code a blank batch is built from. */
  slno: bigint | null;
  deviceCode: string | null;
  /** A phone's entry: when it was made. Its kg a bird is the one of that moment. Absent = now. */
  docTime?: Date;
}

// ── problems ─────────────────────────────────────────────────────────────

/** SAVE: refused by /save (and a draft cannot hold it). POST: refused by /post (stock, cost, caps). */
export type ProblemStage = 'SAVE' | 'POST';

export interface ScvProblem {
  code: string;
  field: string;
  line: number | null;
  message: string;
  params?: Record<string, string | number>;
  rule?: string;
  status: 400 | 404 | 409 | 422;
  stage: ProblemStage;
  /** A 409 the operator may post past: LOSS = confirmAboveLoss, COST = confirmBelowCost, KG = confirmKgPerCount. */
  confirm?: 'LOSS' | 'COST' | 'KG';
}

// ── the worked document ──────────────────────────────────────────────────

export interface WorkUse {
  /** 0-based position = its REPACK_OUT line − 1. */
  index: number;
  lineNo: number;
  recipeLineNo: number;
  choiceNo: number;
  inputItemId: string;
  per1: Dec;
  lossPct: Dec;
  needed: Dec;
  used: Dec;
  /** The lots it takes (lotId '' = no lot named: the engine resolves an untracked item's own). */
  splits: LotTake[];
  outValue: Dec;
  value: Dec;
  scrapValue: Dec;
  writtenOff: Dec;
}

export interface WorkChoice {
  recipeLineNo: number;
  inputItemId: string;
  inputName: string;
  options: Array<{ inputItemId: string; inputName: string; choiceNo: number; stockQty: number }>;
}

export interface WorkLine {
  lineNo: number;
  lineId: string | null;
  itemId: string;
  fact: ScvItemFact | null;
  qty: Dec;
  uses: WorkUse[];
  choices: WorkChoice[];
  batchNo: string | null;
  typedExpiry: string | null;
  expirySuggested: string | null;
  expiryCap: (LotTake & { itemName: string }) | null;
  expiry: string | null;
  packingRate: Dec;
  fromInputs: Dec;
  packingValue: Dec;
  value: Dec;
  costRate: Dec;
  taxPerc: number;
  mrp: Dec | null;
  price: Dec | null;
  newMrp: Dec | null;
  newPrice: Dec | null;
  onShelf: Dec;
  shelfMin: Dec | null;
  stickers: number;
  lotId: string | null;
  /** Break: the Make that made the lot, and the lot's stock in the From godown. */
  src: ScvSourceMake | null;
  inStock: Dec;
  lot: ScvLotFact | null;
  problem: string | null;
}

export interface WorkInput {
  rowNo: number;
  inputItemId: string;
  fact: ScvItemFact | null;
  godownId: string;
  /** How the From godown was chosen; STORED on a posted / cancelled entry (read as it posted). */
  fromRule: 'SENT' | 'OWN_ROW' | 'BULK_GODOWN' | 'TO_GODOWN' | 'STORED';
  uses: WorkUse[];
  actualTyped: Dec | null;
  /** A Shop inward's typed kg that is not the kg made (rule SAME_KG): stored and shown as typed, so that the post refuses it too. */
  refusedKg?: Dec;
  /** An input counted with weight (birds): how many, the kg one weighed on arrival; else null. */
  count: number | null;
  perCount: Dec | null;
  sameScrap: Dec;
  loss: LossCheck;
  inStock: Dec;
  allowsNegative: boolean;
  short: boolean;
  shortBy: Dec;
  canMake: Dec | null;
  canMakeLine: number | null;
  outValue: Dec;
  cost: InputCost;
  problem: string | null;
}

export interface WorkBack {
  rowNo: number;
  inputItemId: string;
  fact: ScvItemFact | null;
  lotId: string;
  lot: ScvLotFact | null;
  /** The source use's qty per 1; null on a POSTED / CANCELLED Break (not stored, NIT 4). */
  per1: Dec | null;
  backDefault: Dec;
  back: Dec;
  rateWot: Dec;
  value: Dec;
  bucket: 'SALEABLE' | 'EXPIRED';
  godownId: string;
  /** The broken lines it comes from (their item ids, for words). */
  fromItemIds: string[];
  problem: string | null;
}

export interface WorkScrap {
  lineNo: number;
  itemId: string;
  fact: ScvItemFact | null;
  fromInputItemId: string | null;
  sameMaterial: boolean;
  qty: Dec;
  rate: Dec;
  value: Dec;
  godownId: string;
  suggested: boolean;
  lotId: string | null;
}

export interface Work {
  doc: NormalDoc;
  title: ScvTitle;
  lines: WorkLine[];
  inputs: WorkInput[];
  backs: WorkBack[];
  scrap: WorkScrap[];
  /** Make: Σ OUT (inputs). Break: Σ OUT (the items broken). */
  outValue: Dec;
  packingValue: Dec;
  scrapValue: Dec;
  writtenOff: Dec;
  backValue: Dec;
  madeQty: Dec;
  madeValue: Dec;
  belowCostPolicy: BelowCostPolicy;
  breakScaled: boolean;
  problems: ScvProblem[];
  names: { godown: Map<string, string>; item: Map<string, string> };
}

@Injectable()
export class StockConversionWorker {
  constructor(
    private readonly gateway: StockConversionGateway,
    private readonly recipes: ItemRecipeGateway,
    private readonly appSettings: AppSettingValueService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════
  //  shared checks
  // ═══════════════════════════════════════════════════════════════════════

  private async settings(doc: NormalDoc) {
    const effective = await this.appSettings.resolveEffective({ companyId: doc.companyId, branchId: doc.branchId });
    const value = (key: string) => effective.find((e) => e.asdKey === key)?.value?.trim() || null;
    return {
      // Lower case, as grid 226 compares it (lower(btrim(value))); usableBulkGodown() judges it.
      bulkGodownId: value(BULK_GODOWN_SETTING_KEY)?.toLowerCase() ?? null,
      emptyBagItemId: value(EMPTY_BAG_SETTING_KEY),
      belowCost: resolveBelowCostPolicy(effective),
      kgPerCountRefuse: value(KG_PER_BIRD_SETTING_KEY)?.toUpperCase() === 'REFUSE',
    };
  }

  /**
   * Header facts both modes check: each godown of this branch, the packer's company (N5). The date is
   * not judged here any more: the txn date rule (menu 43, 15-12) judges it in the service — the guard's
   * TXN_DATE_OUTSIDE_YEAR on the fiscal_years row retires the April–March SCV_DATE_OUTSIDE_YEAR, which
   * only shadowed it. NIT 6 (fix batch 2): each godown comes with the field it was named in —
   * header.toGodownId, header.fromGodownId, inputs.N.fromGodownId, scrap.N.intoGodownId — and a
   * godown of another branch is refused once, at the first field naming it (the header first).
   */
  private async headerProblems(client: Client, doc: NormalDoc, godowns: Array<{ id: string; field: string }>, problems: ScvProblem[]) {
    if (doc.packedByEmpId) {
      const emp = await this.gateway.employee(client, doc.packedByEmpId);
      if (emp && otherCompany(emp.companyId, doc.companyId)) {
        problems.push(companyMismatch('header.packedByEmpId', null, 'packer', emp.name));
      }
    }
    const names = await this.gateway.names(client, { godowns: godowns.map((g) => g.id) });
    const seen = new Set<string>();
    for (const { id, field } of godowns) {
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      const g = names.godown.get(id);
      if (!g || !g.live || g.branchId.toLowerCase() !== doc.branchId.toLowerCase()) {
        problems.push({
          code: ScvErrorCode.GODOWN_NOT_IN_BRANCH,
          field,
          line: null,
          message: `Godown ${g?.name ?? id} is not a live godown of this branch.`,
          params: { godown: g?.name ?? id },
          status: 422,
          stage: 'SAVE',
        });
      }
    }
    return names.godown;
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  MAKE
  // ═══════════════════════════════════════════════════════════════════════

  async buildMake(client: Client, doc: NormalDoc): Promise<Work> {
    const problems: ScvProblem[] = [];
    const set = await this.settings(doc);
    const items = doc.items.filter((i) => i.qty.greaterThan(0));
    if (!items.length) {
      problems.push({ code: ScvErrorCode.NO_LINES, field: 'items', line: null, message: 'No line has a qty.', status: 422, stage: 'SAVE' });
    }
    const madeIds = items.map((i) => i.itemId);
    const frozen = doc.frozen;
    // the live recipe: judged at /validate and /save; for a stored draft (P1) only its "or" options are shown
    const recipeRows = await this.recipes.recipeRows(client, madeIds);
    const users = frozen ? [] : await this.recipes.usersOf(client, madeIds);
    // a Shop outward names the cutting item as the input of the store item: the card of the cutting item says whether it may
    const back = frozen ? [] : items.flatMap((i) => i.choices.filter((x) => x.recipeLineNo === SHOP_OUTWARD_LINE).map((x) => x.inputItemId));
    const backRows = back.length ? await this.recipes.recipeRows(client, back) : [];
    const facts = await this.gateway.items(client, [
      ...madeIds,
      ...recipeRows.map((r) => r.inputItemId),
      ...(frozen ?? []).map((u) => u.inputItemId),
      // S3: a pick that is not on the recipe is named too (SCV_CHOICE_NOT_LISTED's {input})
      ...items.flatMap((i) => i.choices.map((c) => c.inputItemId)),
      ...doc.scrap.map((s) => s.itemId),
      ...(set.emptyBagItemId && /^[0-9a-f-]{36}$/i.test(set.emptyBagItemId) ? [set.emptyBagItemId] : []),
    ]);
    const nameOf = (id: string) => facts.get(id)?.itemName ?? id;

    // 1 · the made lines and their uses (the recipe frozen here; the "or" picks).
    const seenItem = new Set<string>();
    const lines: WorkLine[] = [];
    const uses: WorkUse[] = [];
    const addUse = (line: WorkLine, u: { recipeLineNo: number; choiceNo: number; inputItemId: string; per1: Dec; lossPct: Dec; needed: Dec }) => {
      const use: WorkUse = { index: uses.length, lineNo: line.lineNo, ...u, used: ZERO, splits: [], outValue: ZERO, value: ZERO, scrapValue: ZERO, writtenOff: ZERO };
      uses.push(use);
      line.uses.push(use);
    };
    for (const it of items) {
      const fact = facts.get(it.itemId) ?? null;
      const line = blankLine(it, fact);
      lines.push(line);
      const field = `items.${it.lineNo}`;
      if (seenItem.has(it.itemId)) {
        problems.push(p422(ScvErrorCode.ITEM_TWICE, field, it.lineNo, `${nameOf(it.itemId)} is on two lines.`, { item: nameOf(it.itemId) }));
        line.problem = 'ITEM_TWICE';
        continue;
      }
      seenItem.add(it.itemId);
      if (fact && otherCompany(fact.companyId, doc.companyId)) {
        problems.push(companyMismatch(`${field}.itemId`, it.lineNo, 'item', fact.itemName));
        line.problem = 'COMPANY_MISMATCH';
        continue;
      }
      const outward = it.choices.find((x) => x.recipeLineNo === SHOP_OUTWARD_LINE);
      const rows = recipeRows.filter((r) => r.itemId === it.itemId);
      // V4 b (fix batch 2): a made item missing, deleted or switched off — on a body and on a stored
      // draft alike (a draft saved before the item was switched off is refused at its post)
      if (!fact || fact.isDeleted || !fact.isActive) {
        problems.push(
          p422(ScvErrorCode.ITEM_INACTIVE, `${field}.itemId`, it.lineNo, `${nameOf(it.itemId)} is switched off or deleted.`, { item: nameOf(it.itemId) }),
        );
        line.problem = 'ITEM_INACTIVE';
        continue;
      }
      if (frozen) {
        // P1: the use rows as the save froze them; the recipe checks were made at that save.
        const own = frozen.filter((u) => u.itemLineNo === it.lineNo).sort((a, b) => a.recipeLineNo - b.recipeLineNo);
        if (own.length === 0) {
          problems.push(p422(ScvErrorCode.ITEM_NO_RECIPE, field, it.lineNo, `${nameOf(it.itemId)} has no Made from.`, { item: nameOf(it.itemId) }));
          line.problem = 'ITEM_NO_RECIPE';
          continue;
        }
        if (fact.stockPolicy === 'NO_STOCK') {
          problems.push(p422(ScvErrorCode.ITEM_NO_STOCK, field, it.lineNo, `${fact.itemName} has no stock of its own; it is made at the bill.`, { item: fact.itemName }));
          line.problem = 'ITEM_NO_STOCK';
          continue;
        }
        for (const f of own) {
          addUse(line, { recipeLineNo: f.recipeLineNo, choiceNo: f.choiceNo, inputItemId: f.inputItemId, per1: f.per1, lossPct: f.lossPct, needed: f.needed });
          // the "or" drop-down as the live recipe offers it now (shown only; a re-save judges it)
          const opts = rows.filter((r) => r.lineNo === f.recipeLineNo).sort((a, b) => a.choiceNo - b.choiceNo);
          if (opts.length > 1) {
            const options = opts.map((o) => ({ inputItemId: o.inputItemId, inputName: o.inputName, choiceNo: o.choiceNo, stockQty: 0 }));
            if (!options.some((o) => o.inputItemId === f.inputItemId)) {
              options.push({ inputItemId: f.inputItemId, inputName: nameOf(f.inputItemId), choiceNo: f.choiceNo, stockQty: 0 });
            }
            line.choices.push({ recipeLineNo: f.recipeLineNo, inputItemId: f.inputItemId, inputName: nameOf(f.inputItemId), options });
          }
        }
        line.packingRate = it.packingRate ?? fact.packingCharge;
        continue;
      }
      if (outward) {
        const input = facts.get(outward.inputItemId);
        const pair = backRows.find((r) => r.itemId === outward.inputItemId && r.inputItemId === it.itemId);
        if (!fact.countWithWeight || !input?.countWithWeight || !pair || !D(pair.qty).equals(1)) {
          const params = { item: nameOf(outward.inputItemId), input: fact.itemName };
          problems.push({
            ...p422(ScvErrorCode.INWARD_NOT_LIVE_ITEMS, `${field}.choices`, it.lineNo, `${params.item} cannot go back into ${params.input}: both must be live birds, the first made 1 kg for 1 kg from the second.`, params),
            rule: 'ONE_FOR_ONE',
          });
          line.problem = 'INWARD_NOT_LIVE_ITEMS';
          continue;
        }
        addUse(line, { recipeLineNo: SHOP_OUTWARD_LINE, choiceNo: 1, inputItemId: outward.inputItemId, per1: D(1), lossPct: ZERO, needed: qty6(it.qty) });
        continue;
      }
      if (rows.length === 0) {
        problems.push(p422(ScvErrorCode.ITEM_NO_RECIPE, field, it.lineNo, `${nameOf(it.itemId)} has no Made from.`, { item: nameOf(it.itemId) }));
        line.problem = 'ITEM_NO_RECIPE';
        continue;
      }
      if (fact.stockPolicy === 'NO_STOCK') {
        problems.push(p422(ScvErrorCode.ITEM_NO_STOCK, field, it.lineNo, `${fact.itemName} has no stock of its own; it is made at the bill.`, { item: fact.itemName }));
        line.problem = 'ITEM_NO_STOCK';
        continue;
      }
      // a recipe row twice (offline sync): one line + choice twice, or one input twice in a line
      const byLine = new Map<number, RecipeRowRecord[]>();
      for (const r of rows) byLine.set(r.lineNo, [...(byLine.get(r.lineNo) ?? []), r]);
      const broken = [...byLine.values()].some(
        (opts) =>
          new Set(opts.map((o) => o.choiceNo)).size !== opts.length || new Set(opts.map((o) => o.inputItemId)).size !== opts.length,
      );
      if (broken) {
        problems.push(p422(ScvErrorCode.RECIPE_BROKEN, field, it.lineNo, `${fact.itemName}'s Made from has a row twice.`, { item: fact.itemName }));
        line.problem = 'RECIPE_BROKEN';
        continue;
      }
      for (const pick of it.choices) {
        const opts = byLine.get(pick.recipeLineNo);
        if (!opts || !opts.some((o) => o.inputItemId === pick.inputItemId)) {
          problems.push(
            p422(ScvErrorCode.CHOICE_NOT_LISTED, `${field}.choices`, it.lineNo, `${nameOf(pick.inputItemId)} is not a choice for ${fact.itemName}.`, {
              input: nameOf(pick.inputItemId),
              item: fact.itemName,
            }),
          );
          line.problem = 'CHOICE_NOT_LISTED';
        }
      }
      for (const [recipeLineNo, opts] of [...byLine.entries()].sort((a, b) => a[0] - b[0])) {
        const sorted = [...opts].sort((a, b) => a.choiceNo - b.choiceNo);
        const asked = it.choices.find((c) => c.recipeLineNo === recipeLineNo)?.inputItemId;
        const chosen = sorted.find((o) => o.inputItemId === asked) ?? sorted[0];
        addUse(line, {
          recipeLineNo,
          choiceNo: chosen.choiceNo,
          inputItemId: chosen.inputItemId,
          per1: D(chosen.qty),
          lossPct: D(chosen.lossPct),
          needed: qty6(it.qty.times(D(chosen.qty))),
        });
        if (sorted.length > 1) {
          line.choices.push({
            recipeLineNo,
            inputItemId: chosen.inputItemId,
            inputName: chosen.inputName,
            options: sorted.map((o) => ({ inputItemId: o.inputItemId, inputName: o.inputName, choiceNo: o.choiceNo, stockQty: 0 })),
          });
        }
      }
      line.packingRate = it.packingRate ?? fact.packingCharge;
      // NIT 9 backstop: one level on the recipe this entry uses, as the facts stand now.
      for (const use of line.uses) {
        const input = facts.get(use.inputItemId);
        const level = inputLevelBreak(fact, input);
        if (level) {
          problems.push({ code: level.code, field: `${field}.choices`, line: it.lineNo, message: level.message, params: level.params, status: 422, stage: 'SAVE' });
          line.problem = level.code;
        }
      }
      const level = usersLevelBreak(fact, users.filter((u) => u.inputItemId === it.itemId && u.itemId !== it.itemId));
      if (level) {
        problems.push({ code: level.code, field, line: it.lineNo, message: level.message, params: level.params, status: 422, stage: 'SAVE' });
        line.problem = level.code;
      }
    }
    // Q10: an item made here that also goes in.
    for (const line of lines) {
      if (uses.some((u) => u.inputItemId === line.itemId)) {
        problems.push(p422(ScvErrorCode.ITEM_IS_INPUT, `items.${line.lineNo}`, line.lineNo, `${nameOf(line.itemId)} is made on this entry and also goes into it.`, { item: nameOf(line.itemId) }));
        line.problem = 'ITEM_IS_INPUT';
      }
    }

    // 2 · What goes in: one row per input item, its From godown (Q15 / Q18).
    const inputIds = [...new Set(uses.map((u) => u.inputItemId))];
    const ownRows = new Map(
      (await this.recipes.bulkGodowns(client, inputIds, doc.branchId)).filter((r) => r.godownOk).map((r) => [r.itemId, r.godownId]),
    );
    const bulkUsers = new Set((await this.recipes.usersOf(client, inputIds)).filter((u) => u.isPackOfInput).map((u) => u.inputItemId));
    const settingGodown = set.bulkGodownId && /^[0-9a-f-]{36}$/i.test(set.bulkGodownId) ? set.bulkGodownId : null;
    const settingFact = settingGodown
      ? (await this.gateway.names(client, { godowns: [settingGodown] })).godown.get(settingGodown)
      : undefined;
    // Review NIT 5: the setting as grid 226 (To Pack) reads it, so To Pack and the Make pick one godown.
    const bulkGodown = usableBulkGodown(settingGodown, settingFact, doc.branchId);
    const inputs: WorkInput[] = inputIds.map((id, k) => {
      const sent = doc.inputs.find((r) => r.inputItemId === id);
      const [ruleGodown, rule]: [string, WorkInput['fromRule']] = ownRows.get(id)
        ? [ownRows.get(id)!, 'OWN_ROW']
        : bulkUsers.has(id) && bulkGodown
          ? [bulkGodown, 'BULK_GODOWN']
          : [doc.toGodownId, 'TO_GODOWN'];
      const [godownId, fromRule]: [string, WorkInput['fromRule']] =
        sent?.fromGodownId && sent.fromGodownId.toLowerCase() !== ruleGodown.toLowerCase()
          ? [sent.fromGodownId, 'SENT']
          : [ruleGodown, rule];
      const own = uses.filter((u) => u.inputItemId === id);
      return {
        rowNo: k + 1,
        inputItemId: id,
        fact: facts.get(id) ?? null,
        godownId,
        fromRule,
        uses: own,
        actualTyped: sent?.actualUsed ?? null,
        count: null,
        perCount: null,
        sameScrap: ZERO,
        loss: lossCheck({ inputItemId: id, actual: null, sameScrap: ZERO, uses: own }),
        inStock: ZERO,
        allowsNegative: true,
        short: false,
        shortBy: ZERO,
        canMake: null,
        canMakeLine: null,
        outValue: ZERO,
        cost: inputCost({ actual: ZERO, outValue: ZERO, writtenOffQty: ZERO, scrapValue: ZERO, usesNeeded: own.map((u) => u.needed) }),
        problem: null,
      };
    });
    for (const row of inputs) {
      if (row.fact?.stockPolicy === 'NO_STOCK') {
        const maker = lines.find((l) => l.uses.some((u) => u.inputItemId === row.inputItemId));
        const item = maker ? nameOf(maker.itemId) : '';
        problems.push(
          p422(ScvErrorCode.INPUT_NO_STOCK, `inputs.${row.rowNo}`, maker?.lineNo ?? null, `${row.fact.itemName} in ${item}'s Made from has no stock of its own.`, {
            input: row.fact.itemName,
            item,
          }),
        );
        row.problem = 'INPUT_NO_STOCK';
      }
    }

    const inward = this.inward(lines, inputs, doc.scrap, problems);
    await this.cleaning(client, doc, inputs, set.kgPerCountRefuse, problems, inward);

    // 3 · scrap (Q14 / Q16) and the empty-bag suggestion (N4).
    const scrap: WorkScrap[] = [];
    for (const s of doc.scrap) {
      if (!s.qty.greaterThan(0)) continue;
      scrap.push(this.scrapLine(s, facts, inputs, doc, problems, 'MAKE'));
    }
    const sameScrapOf = (id: string) => sum(scrap.filter((s) => s.sameMaterial && s.fromInputItemId === id).map((s) => s.qty));
    const bag = set.emptyBagItemId ? facts.get(set.emptyBagItemId) : undefined;
    // Only a NEW entry's body is suggested to: a stored draft (frozen) or an existing one (scvId) keeps what its first save decided, a 0 line the operator typed is not stored.
    if (!inward && doc.frozen === null && doc.scvId === null && bag && bag.isScrap && !bag.isDeleted && bag.isActive && bag.baseUomId && !otherCompany(bag.companyId, doc.companyId)) {
      for (const row of inputs) {
        // P2: a blank Actual used = needed + its same-material scrap back
        const actual = row.actualTyped ?? defaultActual({ sameScrap: sameScrapOf(row.inputItemId), uses: row.uses });
        const count = emptyBags(actual, row.fact?.bigFactor ?? null);
        const named = doc.scrap.some((s) => s.itemId === bag.itemId && (s.fromInputItemId ?? (inputs.length === 1 ? row.inputItemId : null)) === row.inputItemId);
        if (count > 0 && !named) {
          const lineNo = Math.max(0, ...scrap.map((x) => x.lineNo), ...doc.scrap.map((x) => x.lineNo)) + 1;
          scrap.push(
            this.scrapLine({ lineNo, itemId: bag.itemId, fromInputItemId: row.inputItemId, qty: D(count), rate: null, intoGodownId: null, suggested: true }, facts, inputs, doc, problems, 'MAKE'),
          );
        }
      }
    }
    for (const row of inputs) {
      row.sameScrap = sameScrapOf(row.inputItemId);
      row.loss = lossCheck({ inputItemId: row.inputItemId, actual: row.actualTyped, sameScrap: row.sameScrap, uses: row.uses });
      usedQtys({ inputItemId: row.inputItemId, actual: row.loss.actual, sameScrap: row.sameScrap, uses: row.uses }).forEach((q, i) => {
        row.uses[i].used = q;
      });
      if (row.loss.belowNeeded) {
        problems.push(
          p422(ScvErrorCode.ACTUAL_BELOW_NEEDED, `inputs.${row.rowNo}.actualUsed`, null, `${nameOf(row.inputItemId)}: ${qtyText(row.loss.actual)} used cannot make packs that hold ${qtyText(row.loss.needed.plus(row.sameScrap))}.`, {
            input: nameOf(row.inputItemId),
            actual: qtyText(row.loss.actual),
            needed: qtyText(row.loss.needed.plus(row.sameScrap)),
          }),
        );
        // a cleaning: more meat than the birds weighed, in its own words
        if (row.fact?.countWithWeight) problems[problems.length - 1].rule = 'CLEANING';
        row.problem = 'ACTUAL_BELOW_NEEDED';
      }
    }

    // 4 · the godowns and the date.
    const godownNames = await this.headerProblems(
      client,
      doc,
      [
        { id: doc.toGodownId, field: 'header.toGodownId' },
        ...inputs.map((r) => ({ id: r.godownId, field: `inputs.${r.rowNo}.fromGodownId` })),
        ...scrap.map((s) => ({ id: s.godownId, field: `scrap.${s.lineNo}.intoGodownId` })),
      ],
      problems,
    );

    // 5 · stock, the pick (preview), the costs.
    const policies = await this.gateway.policies(client, { companyId: doc.companyId, branchId: doc.branchId, onDate: doc.docDate }, inputIds);
    const onHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId }, madeIds);
    // U1: an input's stock is what a Make may take — its lots that expired before the entry date are out
    const inHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId, usableOn: doc.docDate }, inputIds);
    const avg = await this.gateway.avgRates(client, { companyId: doc.companyId, branchId: doc.branchId }, inputIds);
    for (const row of inputs) {
      const policy = policies.get(row.inputItemId) ?? defaultPolicy();
      row.inStock = inHand(row.inputItemId, row.godownId);
      row.allowsNegative = policy.allowNegative !== 'BLOCK';
      const all = await this.gateway.holdings(client, {
        companyId: doc.companyId,
        branchId: doc.branchId,
        godownId: row.godownId,
        itemId: row.inputItemId,
        strategy: policy.issueStrategy === 'MANUAL' ? 'FEFO' : policy.issueStrategy,
      });
      // U1 (B1 blocker): a lot that expired before the entry date is never picked (FEFO put it first).
      // V2 (fix batch 2): stock, so stage POST like SCV_INPUT_SHORT — a draft saves, the post refuses.
      const holdings = all.filter((h) => !expiredOn(h.expiryDate, doc.docDate));
      if (!holdings.length && all.length && row.loss.actual.greaterThan(0) && !row.problem) {
        const godown = godownNames.get(row.godownId)?.name ?? row.godownId;
        problems.push({
          code: ScvErrorCode.INPUT_ONLY_EXPIRED,
          field: `inputs.${row.rowNo}.fromGodownId`,
          line: null,
          message: `Only expired ${nameOf(row.inputItemId)} is left in ${godown}.`,
          params: { input: nameOf(row.inputItemId), godown },
          status: 409,
          stage: 'POST',
        });
        row.problem = 'INPUT_ONLY_EXPIRED';
      }
      const lots = holdings.map((h) => ({
        lotId: h.lotId,
        batchNo: h.batchNo,
        expiryDate: h.expiryDate,
        available: h.available,
        rateWot: (policy.valuation === 'LOT_ACTUAL' ? (h.lotRateWot ?? h.avgRateWot) : h.avgRateWot) ?? ZERO,
      }));
      let takes = pickLots(lots, row.loss.actual);
      const taken = sum(takes.map((t) => t.qty));
      if (taken.lessThan(row.loss.actual) && !policy.tracksAny) {
        // an untracked item with no holding to give: the engine resolves its own lot
        takes = [...takes, { lotId: '', batchNo: null, expiryDate: null, qty: row.loss.actual.minus(taken), rateWot: avg.get(row.inputItemId) ?? ZERO }];
      }
      assignTakes(takes, row.uses.map((u) => u.used)).forEach((splits, i) => {
        row.uses[i].splits = splits;
      });
      const short = row.inStock.lessThan(row.loss.actual);
      const noLot = policy.tracksAny && holdings.length === 0;
      row.short = short || noLot;
      row.shortBy = short ? row.loss.actual.minus(row.inStock) : noLot ? row.loss.actual : ZERO;
      if (row.short && (!row.allowsNegative || noLot)) {
        row.problem = row.problem ?? 'INPUT_SHORT';
      }
    }
    // canMake (the other lines' needs held)
    const totalNeed = (id: string) => sum(uses.filter((u) => u.inputItemId === id).map((u) => u.needed));
    const haveOf = (id: string) => inputs.find((r) => r.inputItemId === id)?.inStock ?? ZERO;
    const canOf = new Map<number, Dec>();
    for (const line of lines) {
      if (!line.uses.length) continue;
      canOf.set(line.lineNo, canMake({ uses: line.uses.map((u) => ({ inputItemId: u.inputItemId, per1: u.per1, needed: u.needed })) }, haveOf, totalNeed));
    }
    for (const row of inputs) {
      const first = lines.find((l) => l.uses.some((u) => u.inputItemId === row.inputItemId));
      row.canMakeLine = first?.lineNo ?? null;
      row.canMake = first ? (canOf.get(first.lineNo) ?? null) : null;
      if (row.problem === 'INPUT_SHORT') {
        const godown = godownNames.get(row.godownId)?.name ?? row.godownId;
        problems.push({
          code: ScvErrorCode.INPUT_SHORT,
          field: `inputs.${row.rowNo}`,
          line: row.canMakeLine,
          message: `${nameOf(row.inputItemId)}: ${godown} has ${qtyText(row.inStock)} of the ${qtyText(row.loss.actual)} needed; ${qtyText(row.canMake ?? ZERO)} can be made now.`,
          params: { input: nameOf(row.inputItemId), godown, have: qtyText(row.inStock), needed: qtyText(row.loss.actual), canMake: qtyText(row.canMake ?? ZERO) },
          status: 422,
          stage: 'POST',
        });
      }
    }
    // the choices' stock (for the "or" drop-down)
    const optionIds = lines.flatMap((l) => l.choices.flatMap((c) => c.options.map((o) => o.inputItemId)));
    if (optionIds.length) {
      const optHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId, usableOn: doc.docDate }, optionIds);
      for (const line of lines) {
        for (const c of line.choices) {
          const row = inputs.find((r) => r.inputItemId === c.inputItemId);
          for (const o of c.options) o.stockQty = optHand(o.inputItemId, row?.godownId ?? doc.toGodownId).toNumber();
        }
      }
    }

    const work: Work = {
      doc,
      title: lines.length > 0 && lines.every((l) => l.fact?.isPackOfInput) ? 'REPACK' : 'MAKE',
      lines,
      inputs,
      backs: [],
      scrap,
      outValue: ZERO,
      packingValue: ZERO,
      scrapValue: ZERO,
      writtenOff: ZERO,
      backValue: ZERO,
      madeQty: sum(lines.map((l) => l.qty)),
      madeValue: ZERO,
      belowCostPolicy: set.belowCost,
      breakScaled: false,
      problems,
      names: { godown: new Map([...godownNames].map(([k, v]) => [k, v.name])), item: new Map([...facts].map(([k, v]) => [k, v.itemName])) },
    };
    // the made items' shelf, prices and tax
    const taxes = await resolveItemTaxRates(client, madeIds, new Date(`${doc.docDate}T00:00:00Z`));
    const prices = await this.gateway.priceLines(client, { companyId: doc.companyId, branchId: doc.branchId }, madeIds);
    const shelf = await this.recipes.shelfLevels(client, { branchId: doc.branchId, godownId: doc.toGodownId }, madeIds);
    for (const line of lines) {
      line.taxPerc = taxes.get(line.itemId)?.taxPerc ?? 0;
      const pl = prices.get(line.itemId);
      line.mrp = pl?.mrp ?? null;
      line.price = pl && pl.prices[1].greaterThan(0) ? pl.prices[1] : null;
      line.onShelf = onHand(line.itemId, doc.toGodownId);
      line.shelfMin = shelf.get(line.itemId)?.minLevel ? D(shelf.get(line.itemId)!.minLevel) : null;
    }
    this.costMake(work);
    return work;
  }

  /**
   * Meat shop step 8b, Shop inward: a live bird made from another live bird (A1 to the cutting area), and the Shop outward, the
   * same the other way round (SHOP_OUTWARD_LINE). The birds only change their name, so birds, kg and value are the same on both
   * sides: kg used = kg made, no loss, no packing charge, no scrap. Any other shape of such an entry could not keep the birds and
   * is refused at the post.
   */
  private inward(lines: WorkLine[], inputs: WorkInput[], scrap: readonly NormalScrap[], problems: ScvProblem[]): boolean {
    const made = lines.find((l) => l.fact?.countWithWeight);
    const from = inputs.find((r) => r.fact?.countWithWeight);
    if (!made || !from) return false;
    const item = made.fact!.itemName;
    const input = from.fact!.itemName;
    if (lines.length > 1 || inputs.length > 1 || made.uses.length !== 1 || !made.uses[0].per1.equals(1)) {
      problems.push({
        ...p422(ScvErrorCode.INWARD_NOT_LIVE_ITEMS, `items.${made.lineNo}`, made.lineNo, `${item} is a live bird: make it alone, from ${input} only, 1 kg for 1 kg.`, { item, input }),
        rule: 'ONE_FOR_ONE',
        stage: 'POST',
      });
      made.problem = made.problem ?? 'INWARD_NOT_LIVE_ITEMS';
      return true;
    }
    made.packingRate = ZERO;
    made.stickers = 0;
    for (const s of scrap.filter((x) => x.qty.greaterThan(0))) {
      problems.push({
        ...p422(ScvErrorCode.INWARD_NOT_LIVE_ITEMS, `scrap.${s.lineNo}`, null, `These birds only move, there is no scrap: all of ${input} becomes ${item}. Remove the scrap line.`, { item, input }),
        rule: 'SCRAP',
        stage: 'POST',
      });
    }
    if (from.actualTyped && !from.actualTyped.equals(made.qty)) {
      const params = { item, made: qtyText(made.qty), actual: qtyText(from.actualTyped) };
      problems.push({
        ...p422(ScvErrorCode.INWARD_KG_REQUIRED, `inputs.${from.rowNo}.actualUsed`, null, `${params.made} kg of ${item} cannot use ${params.actual} kg of ${input}: the same birds weigh the same. Type the kg on the scale.`, params),
        rule: 'SAME_KG',
        stage: 'POST',
      });
      from.problem = from.problem ?? 'INWARD_KG_REQUIRED';
      from.refusedKg = from.actualTyped;
    }
    from.actualTyped = made.qty;
    return true;
  }

  /**
   * Meat shop step 4 (plan-meat-shop-step4-cleaning-2026-12-25): an input ticked "Count with weight" makes the entry a
   * cleaning. It needs the birds and who cleaned; its live kg is birds × the last receipt's kg a bird unless typed. What
   * is missing refuses the POST only: a draft may wait for it. Every other Make passes through untouched.
   */
  private async cleaning(client: Client, doc: NormalDoc, inputs: WorkInput[], refuseKg: boolean, problems: ScvProblem[], inward: boolean): Promise<void> {
    const live = inputs.filter((r) => r.fact?.countWithWeight);
    for (const row of inputs.filter((r) => !r.fact?.countWithWeight)) {
      // the item's tick was taken off after the draft was saved: it keeps the birds it was saved with
      const kept = doc.inputs.find((i) => i.inputItemId === row.inputItemId && i.count && i.perCount);
      if (kept) {
        row.count = kept.count!;
        row.perCount = kept.perCount!;
      }
    }
    if (!live.length) return;
    const arrivals = await this.gateway.lastArrivals(client, { companyId: doc.companyId, branchId: doc.branchId, accYear: doc.accYear, onDate: doc.docDate, before: doc.docTime }, live.map((r) => r.inputItemId));
    const post = (code: ScvErrorCode, field: string, message: string, params: Record<string, string>) =>
      problems.push({ ...p422(code, field, null, message, params), stage: 'POST' });
    for (const row of live) {
      const sent = doc.inputs.find((i) => i.inputItemId === row.inputItemId);
      const name = row.fact!.itemName;
      row.count = sent?.count ?? null;
      row.perCount = sent?.perCount ?? arrivals.get(row.inputItemId)?.perCount ?? null;
      if (row.count === null) {
        post(ScvErrorCode.COUNT_REQUIRED, `inputs.${row.rowNo}.count`, `${name}: enter the number of birds.`, { input: name });
        row.problem = row.problem ?? 'COUNT_REQUIRED';
        continue;
      }
      if (row.actualTyped === null) {
        if (row.perCount) row.actualTyped = liveKg(row.count, row.perCount);
        else {
          post(ScvErrorCode.COUNT_KG_REQUIRED, `inputs.${row.rowNo}.actualUsed`, `${name}: no bird receipt to take the kg a bird from. Type the live kg.`, { input: name });
          row.problem = row.problem ?? 'COUNT_KG_REQUIRED';
        }
      } else if (inward || isWeighed(row)) {
        const kg = row.actualTyped.dividedBy(row.count);
        const { countMinKg: min, countMaxKg: max } = row.fact!;
        if ((min && kg.lessThan(min)) || (max && kg.greaterThan(max))) {
          const limits = min && max ? `${min.toFixed(3)} to ${max.toFixed(3)}` : min ? `${min.toFixed(3)} or more` : `${max!.toFixed(3)} or less`;
          problems.push({
            code: ScvErrorCode.COUNT_KG_OUTSIDE,
            field: `inputs.${row.rowNo}.actualUsed`,
            line: null,
            message: `${name}: ${kg.toFixed(3)} kg a bird. The item allows ${limits}.`,
            params: { input: name, kg: kg.toFixed(3), limits },
            stage: 'POST',
            ...(refuseKg ? { status: 422 as const, rule: 'REFUSE' } : { status: 409 as const, confirm: 'KG' as const }),
          });
        }
      }
    }
    if (!doc.packedByEmpId) post(ScvErrorCode.CLEANED_BY_REQUIRED, 'header.packedByEmpId', inward ? 'Pick who took the birds.' : 'Pick who cleaned the birds.', {});
  }

  /** Post: the uses' lots and values as the REPACK_OUT ledger rows hold them (line = use + 1). */
  recostMake(work: Work, out: ScvLedgerSplit[]): void {
    for (const use of work.lines.flatMap((l) => l.uses)) {
      const rows = out.filter((r) => r.lineNo === use.index + 1);
      use.splits = rows.map((r) => ({ lotId: r.lotId ?? '', batchNo: r.batchNo, expiryDate: r.expiryDate, qty: r.qty, rateWot: r.rateWot }));
      use.outValue = sum(rows.map((r) => r.valueWot));
    }
    this.costMake(work, true);
  }

  /** Plan §4.3 over the uses' splits: written off, scrap, into the items, the made lines, expiry, Q4. */
  private costMake(work: Work, fromLedger = false): void {
    const { doc } = work;
    // what this step judges is judged again on every run (the post re-costs from the ledger)
    const own = new Set<string>([
      ScvErrorCode.LOSS_ABOVE_ALLOWED,
      ScvErrorCode.EXPIRY_BEFORE_PACKED,
      ScvErrorCode.EXPIRY_AFTER_INPUT,
      ScvErrorCode.PRICE_ABOVE_MRP,
      ScvErrorCode.PRICE_BELOW_COST,
      ScvErrorCode.SCRAP_ABOVE_INPUT,
    ]);
    work.problems = work.problems.filter((p) => !own.has(p.code));
    for (const row of work.inputs) {
      for (const use of row.uses) {
        if (!fromLedger) use.outValue = sum(use.splits.map((s) => ledgerValue(s.rateWot, s.qty)));
      }
      row.outValue = sum(row.uses.map((u) => u.outValue));
      const scrapValue = sum(work.scrap.filter((s) => s.fromInputItemId === row.inputItemId).map((s) => s.value));
      row.cost = inputCost({
        actual: row.loss.actual,
        outValue: row.outValue,
        // shown as posted anyway; the post refuses it unless confirmed
        writtenOffQty: row.loss.excessQty,
        scrapValue,
        usesNeeded: row.uses.map((u) => u.needed),
      });
      row.uses.forEach((u, i) => {
        u.value = row.cost.useValues[i];
        u.scrapValue = row.cost.useScrap[i];
        u.writtenOff = row.cost.useWrittenOff[i];
      });
      // U3: scrap + written off above the input's OUT value would put a negative value into its items
      if (row.cost.intoItems.lessThan(0)) {
        work.problems.push(scrapAboveInput(work, work.scrap.filter((x) => x.fromInputItemId === row.inputItemId), {
          scrapValue: row.cost.scrapValue,
          input: work.names.item.get(row.inputItemId) ?? row.inputItemId,
          room: row.outValue.minus(row.cost.writtenOffValue),
        }));
      }
      if (row.loss.above && !row.loss.belowNeeded) {
        const name = work.names.item.get(row.inputItemId) ?? row.inputItemId;
        work.problems.push({
          code: ScvErrorCode.LOSS_ABOVE_ALLOWED,
          field: `inputs.${row.rowNo}.actualUsed`,
          line: null,
          message: `${name}: loss ${qtyText(row.loss.lossQty)} is ${row.loss.lossPct.toFixed(2)} % of ${qtyText(row.loss.needed)}, above its ${row.loss.allowedPct.toFixed(2)} %; ${row.cost.writtenOffValue.toFixed(2)} would be written off.`,
          params: {
            input: name,
            loss: qtyText(row.loss.lossQty),
            lossPct: row.loss.lossPct.toFixed(2),
            needed: qtyText(row.loss.needed),
            allowedPct: row.loss.allowedPct.toFixed(2),
            allowedQty: qtyText(row.loss.allowedQty),
            writtenOff: `${qtyText(row.loss.excessQty)} (${row.cost.writtenOffValue.toFixed(2)})`,
          },
          status: 409,
          stage: 'POST',
          confirm: 'LOSS',
        });
      }
    }
    for (const line of work.lines) {
      const made = madeLineValue(sum(line.uses.map((u) => u.value)), line.packingRate, line.qty);
      line.fromInputs = made.fromInputs;
      line.packingValue = made.packingValue;
      line.value = made.value;
      line.costRate = made.costRate;
      // expiry: the cap from the lots its uses take (decision 15)
      const cap = expiryCapOf(line.uses.flatMap((u) => u.splits));
      const capUse = cap ? line.uses.find((u) => u.splits.includes(cap)) : undefined;
      line.expiryCap = cap ? { ...cap, itemName: work.names.item.get(capUse?.inputItemId ?? '') ?? '' } : null;
      line.expirySuggested = suggestedExpiry(doc.docDate, line.fact?.expiryDays ?? null, cap?.expiryDate ?? null);
      line.expiry = line.typedExpiry ?? line.expirySuggested;
      const name = line.fact?.itemName ?? line.itemId;
      if (line.typedExpiry && line.typedExpiry < doc.docDate) {
        work.problems.push(p422(ScvErrorCode.EXPIRY_BEFORE_PACKED, `items.${line.lineNo}.expiryDate`, line.lineNo, 'Expiry is before the packed-on date.'));
      } else if (line.typedExpiry && cap?.expiryDate && line.typedExpiry > cap.expiryDate) {
        work.problems.push({
          code: ScvErrorCode.EXPIRY_AFTER_INPUT,
          field: `items.${line.lineNo}.expiryDate`,
          line: line.lineNo,
          message: `${name} expires ${dmy(cap.expiryDate)} with ${cap.batchNo ?? 'a lot'} of ${line.expiryCap?.itemName ?? ''} inside.`,
          params: { item: name, cap: dmy(cap.expiryDate), lot: cap.batchNo ?? '', input: line.expiryCap?.itemName ?? '' },
          status: 422,
          stage: 'POST',
        });
      }
      // Q4: a typed RET against the MRP and against this Make's own cost with GST (decision 26)
      if (line.newPrice) {
        const mrp = line.newMrp ?? line.mrp;
        if (mrp && mrp.greaterThan(0) && line.newPrice.greaterThan(mrp)) {
          work.problems.push(
            p422(ScvErrorCode.PRICE_ABOVE_MRP, `items.${line.lineNo}.newPrice`, line.lineNo, `RET ${line.newPrice.toFixed(2)} is above the MRP ${mrp.toFixed(2)}.`, {
              price: line.newPrice.toFixed(2),
              mrp: mrp.toFixed(2),
            }),
          );
        }
        const withGst = stockCostWithGst(line.costRate, line.taxPerc);
        if (withGst !== null && line.newPrice.lessThan(D(withGst)) && work.belowCostPolicy !== 'allow') {
          const restrict = work.belowCostPolicy === 'restrict';
          work.problems.push({
            code: ScvErrorCode.PRICE_BELOW_COST,
            field: `items.${line.lineNo}.newPrice`,
            line: line.lineNo,
            message: `RET ${line.newPrice.toFixed(2)} of ${name} is below this Make's cost ${D(withGst).toFixed(2)} (with GST).`,
            params: { price: line.newPrice.toFixed(2), item: name, cost: D(withGst).toFixed(2) },
            status: restrict ? 422 : 409,
            stage: 'POST',
            ...(restrict ? {} : { confirm: 'COST' as const }),
          });
        }
      }
    }
    work.outValue = sum(work.inputs.map((r) => r.outValue));
    work.writtenOff = sum(work.inputs.map((r) => r.cost.writtenOffValue));
    work.scrapValue = sum(work.scrap.map((s) => s.value));
    work.packingValue = sum(work.lines.map((l) => l.packingValue));
    work.madeValue = sum(work.lines.map((l) => l.value));
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  BREAK (plan §11.3)
  // ═══════════════════════════════════════════════════════════════════════

  async buildBreak(client: Client, doc: NormalDoc): Promise<Work> {
    const problems: ScvProblem[] = [];
    const items = doc.items.filter((i) => i.qty.greaterThan(0));
    if (!items.length) {
      problems.push({ code: ScvErrorCode.NO_LINES, field: 'items', line: null, message: 'No line has a qty.', status: 422, stage: 'SAVE' });
    }
    const fromGodown = doc.fromGodownId ?? '';
    if (!fromGodown) {
      problems.push({
        code: 'VALIDATION_IS_UUID',
        field: 'header.fromGodownId',
        line: null,
        message: 'A Break needs header.fromGodownId: the godown the items broken are in.',
        status: 400,
        stage: 'SAVE',
      });
    }
    const lotIds = items.map((i) => i.lotId).filter((x): x is string => !!x);
    const lots = await this.gateway.lots(client, lotIds);
    const facts = await this.gateway.items(client, [...items.map((i) => i.itemId), ...doc.scrap.map((s) => s.itemId)]);
    const nameOf = (id: string) => facts.get(id)?.itemName ?? id;
    const lines: WorkLine[] = [];
    const seen = new Set<string>();
    const backMap = new Map<string, WorkBack>();
    /** What each broken line was made from, whether or not it can come back. */
    const madeFrom = new Map<WorkLine, string[]>();
    const order: string[] = [];
    for (const it of items) {
      const fact = facts.get(it.itemId) ?? null;
      const line = blankLine(it, fact);
      line.packingRate = ZERO; // a Break puts no packing in
      lines.push(line);
      const field = `items.${it.lineNo}`;
      const name = nameOf(it.itemId);
      if (!it.lotId) {
        problems.push(p422(ScvErrorCode.BREAK_LOT_REQUIRED, `${field}.lotId`, it.lineNo, `Which batch of ${name} is broken?`, { item: name }));
        line.problem = 'BREAK_LOT_REQUIRED';
        continue;
      }
      const key = `${it.itemId}|${it.lotId}`;
      if (seen.has(key)) {
        problems.push(p422(ScvErrorCode.ITEM_TWICE, field, it.lineNo, `${name} is on two lines.`, { item: name }));
        line.problem = 'ITEM_TWICE';
        continue;
      }
      seen.add(key);
      if (fact && otherCompany(fact.companyId, doc.companyId)) {
        problems.push(companyMismatch(`${field}.itemId`, it.lineNo, 'item', fact.itemName));
        line.problem = 'COMPANY_MISMATCH';
        continue;
      }
      const lot = lots.get(it.lotId) ?? null;
      line.lot = lot;
      line.batchNo = lot?.batchNo ?? null;
      line.expiry = lot?.expiryDate ?? null;
      const batch = lot?.batchNo ?? 'This batch';
      const src = lot && lot.itemId === it.itemId
        ? await this.gateway.sourceMake(client, { companyId: doc.companyId, branchId: doc.branchId, itemId: it.itemId, lotId: it.lotId })
        : null;
      line.src = src;
      if (!src) {
        problems.push(p422(ScvErrorCode.BREAK_NOT_MADE_HERE, `${field}.lotId`, it.lineNo, `${batch} of ${name} was not made by a Make at this branch.`, { batch, item: name }));
        line.problem = 'BREAK_NOT_MADE_HERE';
        continue;
      }
      if (fromGodown) {
        line.inStock = await this.gateway.lotOnHand(client, { companyId: doc.companyId, branchId: doc.branchId, godownId: fromGodown, itemId: it.itemId, lotId: it.lotId, bucket: 'SALEABLE' });
      }
      // the default back: the source line's uses, into the lots their OUT rows took
      const srcUses = await this.gateway.sourceUses(client, src.scvId, src.accYear, src.lineNo);
      madeFrom.set(line, srcUses.map((u) => u.inputItemId));
      const outRows = src.outSvhId ? await this.gateway.ledgerSplits(client, src.outSvhId, src.accYear) : [];
      for (const u of srcUses) {
        const takes = outRows
          .filter((r) => r.lineNo === u.outLineNo && r.lotId)
          .map((r) => ({ lotId: r.lotId as string, qty: r.qty, rateWot: r.rateWot }));
        for (const b of defaultBack(u.per1, it.qty, takes)) {
          const k = `${u.inputItemId}|${b.lotId}`;
          let row = backMap.get(k);
          if (!row) {
            row = {
              rowNo: 0,
              inputItemId: u.inputItemId,
              fact: null,
              lotId: b.lotId,
              lot: null,
              per1: u.per1,
              backDefault: ZERO,
              back: ZERO,
              rateWot: ZERO,
              value: ZERO,
              bucket: 'SALEABLE',
              godownId: doc.toGodownId,
              fromItemIds: [],
              problem: null,
            };
            backMap.set(k, row);
            order.push(k);
          }
          // a rate weighted by qty when two broken lines give back into one lot
          const valueBefore = row.rateWot.times(row.backDefault);
          row.backDefault = row.backDefault.plus(b.qty);
          row.rateWot = rate6(valueBefore.plus(b.rateWot.times(b.qty)).dividedBy(row.backDefault));
          if (!row.fromItemIds.includes(it.itemId)) row.fromItemIds.push(it.itemId);
        }
      }
    }
    // the back rows: facts, lots, bucket, the operator's Back
    const backs = order.map((k) => backMap.get(k)!);
    const backFacts = await this.gateway.items(client, [...new Set([...backs.map((b) => b.inputItemId), ...[...madeFrom.values()].flat()])]);
    // meat shop step 8b: a Break carries no birds and gives back only into the last inward's lots
    for (const [line, ids] of madeFrom) {
      const bird = line.fact?.countWithWeight ? ids.map((id) => backFacts.get(id)).find((f) => f?.countWithWeight) : undefined;
      if (!bird) continue;
      const params = { item: line.fact!.itemName, input: bird.itemName };
      problems.push({
        ...p422(ScvErrorCode.INWARD_NOT_LIVE_ITEMS, `items.${line.lineNo}`, line.lineNo, `${params.item} is a live bird made from ${params.input}: a Break would lose the birds. Cancel the Shop inward instead (Alt+X).`, params),
        rule: 'BREAK',
        stage: 'POST',
      });
      line.problem = line.problem ?? 'INWARD_NOT_LIVE_ITEMS';
    }
    const backLots = await this.gateway.lots(client, backs.map((b) => b.lotId));
    backs.forEach((b, i) => {
      b.rowNo = i + 1;
      b.fact = backFacts.get(b.inputItemId) ?? null;
      b.lot = backLots.get(b.lotId) ?? null;
      b.bucket = b.lot?.expiryDate && b.lot.expiryDate < doc.docDate ? 'EXPIRED' : 'SALEABLE';
      const sent = doc.back.find((x) => x.inputItemId === b.inputItemId && x.lotId === b.lotId);
      b.back = sent ? qty6(sent.back) : b.backDefault;
      if (b.back.greaterThan(b.backDefault)) {
        const src = lines.find((l) => b.fromItemIds.includes(l.itemId));
        const input = b.fact?.itemName ?? b.inputItemId;
        problems.push(
          p422(ScvErrorCode.BREAK_BACK_ABOVE, `back.${b.rowNo}.back`, src?.lineNo ?? null, `${input}: only ${qtyText(b.backDefault)} went into ${qtyText(src?.qty ?? ZERO)} ${src?.fact?.itemName ?? ''}.`, {
            input,
            default: qtyText(b.backDefault),
            qty: qtyText(src?.qty ?? ZERO),
            item: src?.fact?.itemName ?? '',
          }),
        );
        b.problem = 'BREAK_BACK_ABOVE';
      }
    });
    for (const [k, v] of backFacts) facts.set(k, v);
    // scrap at a Break (a crushed item) comes into the Inputs back to godown
    const scrap: WorkScrap[] = [];
    const backInputs = backs.map((b) => ({ inputItemId: b.inputItemId, godownId: doc.toGodownId }));
    for (const s of doc.scrap) {
      if (!s.qty.greaterThan(0)) continue;
      scrap.push(this.scrapLine(s, facts, backInputs, doc, problems, 'BREAK'));
    }
    const godownNames = await this.headerProblems(
      client,
      doc,
      [
        { id: doc.toGodownId, field: 'header.toGodownId' },
        ...(fromGodown ? [{ id: fromGodown, field: 'header.fromGodownId' }] : []),
        ...scrap.map((s) => ({ id: s.godownId, field: `scrap.${s.lineNo}.intoGodownId` })),
      ],
      problems,
    );
    // stock to break (POST: stock moves)
    for (const line of lines) {
      if (line.problem || !line.lotId) continue;
      if (line.inStock.lessThan(line.qty)) {
        const godown = godownNames.get(fromGodown)?.name ?? fromGodown;
        problems.push({
          code: ScvErrorCode.BREAK_ABOVE_STOCK,
          field: `items.${line.lineNo}.qty`,
          line: line.lineNo,
          message: `${godown} has ${qtyText(line.inStock)} of ${line.fact?.itemName ?? ''} ${line.batchNo ?? ''}.`,
          params: { godown, have: qtyText(line.inStock), item: line.fact?.itemName ?? '', batch: line.batchNo ?? '' },
          status: 422,
          stage: 'POST',
        });
        line.problem = 'BREAK_ABOVE_STOCK';
      }
    }
    const work: Work = {
      doc,
      title: 'BREAK',
      lines,
      inputs: [],
      backs,
      scrap,
      outValue: ZERO,
      packingValue: ZERO,
      scrapValue: ZERO,
      writtenOff: ZERO,
      backValue: ZERO,
      madeQty: sum(lines.map((l) => l.qty)),
      madeValue: ZERO,
      belowCostPolicy: 'allow',
      breakScaled: false,
      problems,
      names: { godown: new Map([...godownNames].map(([k, v]) => [k, v.name])), item: new Map([...facts].map(([k, v]) => [k, v.itemName])) },
    };
    // preview OUT: each lot at what the engine relieves it at (its own rate, else the average)
    const policies = await this.gateway.policies(client, { companyId: doc.companyId, branchId: doc.branchId, onDate: doc.docDate }, lines.map((l) => l.itemId));
    const avg = await this.gateway.avgRates(client, { companyId: doc.companyId, branchId: doc.branchId }, lines.map((l) => l.itemId));
    for (const line of lines) {
      if (!line.lotId) continue;
      const lotRate =
        policies.get(line.itemId)?.valuation === 'LOT_ACTUAL'
          ? await this.gateway.lotRate(client, { companyId: doc.companyId, branchId: doc.branchId, itemId: line.itemId, lotId: line.lotId })
          : null;
      line.costRate = lotRate ?? avg.get(line.itemId) ?? line.src?.costRate ?? ZERO;
      line.value = ledgerValue(line.costRate, line.qty);
    }
    this.costBreak(work);
    return work;
  }

  /** Post: what the broken lines' REPACK_OUT ledger rows hold (line k = items[k-1]). */
  recostBreak(work: Work, out: ScvLedgerSplit[]): void {
    work.lines.forEach((line, k) => {
      const rows = out.filter((r) => r.lineNo === k + 1);
      line.value = sum(rows.map((r) => r.valueWot));
      line.costRate = line.qty.greaterThan(0) ? rate6(line.value.dividedBy(line.qty)) : ZERO;
    });
    this.costBreak(work);
  }

  private costBreak(work: Work): void {
    work.outValue = sum(work.lines.map((l) => l.value));
    work.scrapValue = sum(work.scrap.map((s) => s.value));
    // U3: the scrap worth more than what was broken (judged again on the post's ledger figures)
    work.problems = work.problems.filter((p) => p.code !== ScvErrorCode.SCRAP_ABOVE_INPUT);
    if (work.lines.length && work.lines.every((l) => !!l.lotId) && work.scrapValue.greaterThan(work.outValue)) {
      work.problems.push(scrapAboveInput(work, work.scrap, {
        scrapValue: work.scrapValue,
        input: [...new Set(work.lines.map((l) => l.fact?.itemName ?? l.itemId))].join(', '),
        room: work.outValue,
      }));
    }
    const bw = breakWork(work.outValue, work.scrapValue, work.backs.map((b) => ({ back: b.back, rateWot: b.rateWot })));
    work.backs.forEach((b, i) => {
      b.value = bw.rows[i].value;
      b.rateWot = bw.rows[i].rateWot;
    });
    work.backValue = bw.backValue;
    work.writtenOff = bw.writtenOff;
    work.breakScaled = bw.scaled;
    work.madeValue = work.outValue;
  }

  // ═══════════════════════════════════════════════════════════════════════

  /** One scrap line: Scrap item, From input (one input = that one), same material, rate, godown. */
  private scrapLine(
    s: NormalScrap,
    facts: Map<string, ScvItemFact>,
    inputs: ReadonlyArray<{ inputItemId: string; godownId: string }>,
    doc: NormalDoc,
    problems: ScvProblem[],
    mode: ScvMode,
  ): WorkScrap {
    const fact = facts.get(s.itemId) ?? null;
    const name = fact?.itemName ?? s.itemId;
    const field = `scrap.${s.lineNo}`;
    if (fact && otherCompany(fact.companyId, doc.companyId)) {
      problems.push(companyMismatch(`${field}.itemId`, null, 'scrap item', name));
    } else if (!fact || !fact.isScrap || fact.isDeleted || !fact.isActive) {
      problems.push(p422(ScvErrorCode.SCRAP_NOT_SCRAP_ITEM, `${field}.itemId`, null, `${name} is not ticked Scrap.`, { item: name }));
    }
    let from = s.fromInputItemId;
    const ids = [...new Set(inputs.map((i) => i.inputItemId))];
    if (!from && mode === 'MAKE') {
      if (ids.length === 1) {
        from = ids[0];
      } else if (ids.length > 1) {
        problems.push({
          ...p422(ScvErrorCode.SCRAP_FROM_INVALID, `${field}.fromInputItemId`, null, `${name} names no input it came off; this entry has ${ids.length} inputs.`, { item: name }),
          rule: 'MISSING',
        });
      }
    }
    if (from && !ids.includes(from)) {
      const input = facts.get(from)?.itemName ?? from;
      problems.push(p422(ScvErrorCode.SCRAP_FROM_INVALID, `${field}.fromInputItemId`, null, `${input} does not go into this entry.`, { input }));
    }
    const rate = (s.rate ?? fact?.scrapRate ?? ZERO).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
    const qty = qty6(s.qty);
    const godownId = s.intoGodownId ?? (mode === 'MAKE' ? (inputs.find((i) => i.inputItemId === from)?.godownId ?? doc.toGodownId) : doc.toGodownId);
    return {
      lineNo: s.lineNo,
      itemId: s.itemId,
      fact,
      fromInputItemId: from ?? null,
      sameMaterial: !!from && fact?.scrapOfItemId === from,
      qty,
      rate,
      value: ledgerValue(rate, qty),
      godownId,
      suggested: s.suggested === true,
      lotId: null,
    };
  }
}

/**
 * SF2 (fix batch 2): the lines a save keeps, numbered 1..n in their order before they are stored.
 * The request numbers its lines by position (normalize), so a Qty-0 line dropped by the build left a
 * gap the screen does not have (it squeezes the rows), and the post's refusals marked the wrong row.
 * Renumbered together: the made / broken lines, their uses' item line number, an input row's line
 * (canMakeLine), the scrap lines, and the problems' `line` and items.N / scrap.N fields. A /save
 * refusal is raised before this and keeps the positions as sent; /validate never renumbers.
 * Returns the maps used (number as sent → number stored); their inverse (sentNumbers) lets the post
 * of a /save with post: true name its refusals by the positions as sent too.
 */
export function renumberLines(work: Work): LineNumbers {
  const numbers: LineNumbers = {
    line: new Map(work.lines.map((l, k) => [l.lineNo, k + 1])),
    scrap: new Map(work.scrap.map((s, k) => [s.lineNo, k + 1])),
  };
  work.lines.forEach((l, k) => {
    l.lineNo = k + 1;
    for (const u of l.uses) u.lineNo = k + 1;
  });
  for (const r of work.inputs) {
    if (r.canMakeLine !== null) r.canMakeLine = numbers.line.get(r.canMakeLine) ?? r.canMakeLine;
  }
  work.scrap.forEach((s, k) => (s.lineNo = k + 1));
  work.problems = renameProblems(work.problems, numbers);
  return numbers;
}

/** One numbering to another: the made / broken lines' and the scrap lines' (old → new). */
export interface LineNumbers {
  line: Map<number, number>;
  scrap: Map<number, number>;
}

/** renumberLines' maps turned round: number stored → number as sent. */
export function sentNumbers(stored: LineNumbers): LineNumbers {
  const flip = (m: Map<number, number>) => new Map([...m].map(([sent, kept]) => [kept, sent]));
  return { line: flip(stored.line), scrap: flip(stored.scrap) };
}

/**
 * Copies of `problems` with their items.N / scrap.N field and their `line` (always a made / broken
 * line's number; a scrap problem has none) put into another numbering. A number the map does not
 * hold is left as it is. The originals are not touched.
 */
export function renameProblems(problems: readonly ScvProblem[], to: LineNumbers): ScvProblem[] {
  return problems.map((p) => {
    const m = /^(items|scrap)\.(\d+)(\..*)?$/.exec(p.field);
    const map = m?.[1] === 'scrap' ? to.scrap : to.line;
    const field = m && map.has(Number(m[2])) ? `${m[1]}.${map.get(Number(m[2]))}${m[3] ?? ''}` : p.field;
    const line = p.line !== null ? (to.line.get(p.line) ?? p.line) : null;
    return { ...p, field, line };
  });
}

function blankLine(it: NormalItem, fact: ScvItemFact | null): WorkLine {
  const stickers = it.stickers ?? (fact?.sticker ? it.qty.floor().toNumber() : 0);
  return {
    lineNo: it.lineNo,
    lineId: it.lineId,
    itemId: it.itemId,
    fact,
    qty: qty6(it.qty),
    uses: [],
    choices: [],
    batchNo: it.batchNo,
    typedExpiry: it.expiryDate,
    expirySuggested: null,
    expiryCap: null,
    expiry: it.expiryDate,
    packingRate: it.packingRate ?? fact?.packingCharge ?? ZERO,
    fromInputs: ZERO,
    packingValue: ZERO,
    value: ZERO,
    costRate: ZERO,
    taxPerc: 0,
    mrp: null,
    price: null,
    newMrp: it.newMrp,
    newPrice: it.newPrice,
    onShelf: ZERO,
    shelfMin: null,
    stickers: Math.min(stickers, it.qty.floor().toNumber()),
    lotId: it.lotId,
    src: null,
    inStock: ZERO,
    lot: null,
    problem: null,
  };
}

/**
 * Q18 / review NIT 5: the branch's Bulk godown setting (inventory.bulk_godown) the way grid 226
 * (To Pack) reads it — its `bulk` CTE: a godown of THIS branch that is not deleted and is active.
 * Anything else (an inactive or deleted godown, one of another branch, a godown that is gone) is
 * ignored, and the input falls back to the next rule (the To godown), as the grid falls back to
 * the shelf godown. The id compares in lower case, as the grid's lower(btrim(value)).
 */
export function usableBulkGodown(
  settingGodownId: string | null,
  godown: { branchId: string; live: boolean } | undefined,
  branchId: string,
): string | null {
  if (!settingGodownId || !godown || !godown.live) return null;
  return godown.branchId.toLowerCase() === branchId.toLowerCase() ? settingGodownId.toLowerCase() : null;
}

function defaultPolicy(): ScvPolicy {
  return { issueStrategy: 'FEFO', valuation: 'WAVG', allowNegative: 'ALLOW', tracksAny: false };
}

/** Birds × kg a bird, to the gram. */
export function liveKg(count: number, perCount: Dec): Dec {
  return perCount.times(count).toDecimalPlaces(3);
}

/** The live kg was typed off a scale, not birds × the last receipt's kg a bird. */
export function isWeighed(r: { count: number | null; perCount: Dec | null; actualTyped: Dec | null }): boolean {
  return r.actualTyped !== null && !(r.count !== null && r.perCount !== null && r.actualTyped.equals(liveKg(r.count, r.perCount)));
}

function p422(code: string, field: string, line: number | null, message: string, params?: Record<string, string | number>): ScvProblem {
  return { code, field, line, message, ...(params ? { params } : {}), status: 422, stage: 'SAVE' };
}

/** N5: a row of another company (a NULL company — a shared item, an employee of none — passes). */
function otherCompany(rowCompanyId: string | null | undefined, companyId: string): boolean {
  return !!rowCompanyId && rowCompanyId.toLowerCase() !== companyId.toLowerCase();
}

/** N5 — SCV_COMPANY_MISMATCH (422): `what` = item | scrap item | packer. */
function companyMismatch(field: string, line: number | null, what: 'item' | 'scrap item' | 'packer', name: string): ScvProblem {
  return p422(ScvErrorCode.COMPANY_MISMATCH, field, line, `${name} belongs to another company.`, { what, name });
}

/**
 * U3 — SCV_SCRAP_ABOVE_INPUT (422, SAVE; costMake / costBreak judge it again on the post's ledger
 * figures), at the Qty of the largest of `lines` (the first of equals). `room` is what the scrap may
 * take: a Make input's OUT value less its write-off; a Break's value broken. Both money params are
 * the house money text (P2's `money`: en-IN grouping, 2 dp — "1,200.00"); the wording row adds the ₹.
 * NIT 5 (fix batch 2): {scrap} names every scrap item of `lines` (joined with ", ", each once, in line
 * order), so it matches {scrapValue}, their total; the field stays on the largest line.
 */
function scrapAboveInput(work: Work, lines: readonly WorkScrap[], f: { scrapValue: Dec; input: string; room: Dec }): ScvProblem {
  const top = lines.reduce<WorkScrap | null>((best, x) => (!best || x.value.greaterThan(best.value) ? x : best), null);
  const nameOf = (s: WorkScrap) => s.fact?.itemName ?? work.names.item.get(s.itemId) ?? s.itemId;
  const scrap = [...new Set(lines.map(nameOf))].join(', ');
  return p422(
    ScvErrorCode.SCRAP_ABOVE_INPUT,
    top ? `scrap.${top.lineNo}.qty` : 'scrap',
    null,
    `${scrap} is ${moneyText(f.scrapValue)}, but the ${f.input} used is only ${moneyText(f.room)}.`,
    { scrap, scrapValue: moneyText(f.scrapValue), input: f.input, outValue: moneyText(f.room) },
  );
}

/** dd-MM-yyyy (the screen's date) from `YYYY-MM-DD`. */
export function dmy(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '';
}

