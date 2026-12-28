import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { assertMenuRight } from 'src/common/posting/rights';
import {
  resolveActor,
  throwInventoryBadRequest,
  throwInventoryConflict,
  throwInventoryForbidden,
  throwUnprocessable,
} from 'src/common/utils/module-service.utils';
import type { InventoryErrorDetail } from 'src/common/utils/module-service.utils';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import { stockCostWithGst } from 'src/modules/stocks/selling-price-bulk/stock-cost.reader';
import { isHqUserType } from 'src/modules/stocks/selling-price-bulk/types/selling-price-bulk.types';
import { StockErrorCode } from 'src/modules/stocks/types/stock-error-codes';
import { ItemErrorCode } from '../items-master/types/item-error-codes';
import { PriceMasterWriter } from '../item-price-log/price-master-writer.service';
import { PRICE_ORIGIN } from '../item-price-log/types/price-change-log.types';
import { resolveItemTaxRates } from '../utils/item-tax-rate.helper';
import {
  ItemRecipeGateway,
  type BulkGodownRecord,
  type RecipeItemRecord,
  type RecipeRowRecord,
  type RecipeUserRecord,
} from './item-recipe.gateway';
import {
  BULK_GODOWN_SETTING_KEY,
  ITEMS_MENU_ID,
  ItemRecipeErrorCode,
  MADE_FROM_USERS_WORDS,
  RECIPE_LOSS_DP,
  RECIPE_QTY_DP,
  STOCK_POLICY_WORDS,
  type StockPolicy,
} from './item-recipe-error-codes';
import {
  firstChoices,
  recipeCostWot,
  recipeText,
  RECIPE_COST_DP,
  type RecipeCostLine,
  type RecipeCostResult,
} from './recipe-cost.rules';
import type {
  CompositeItemBulkGodownDto,
  CompositeItemRecipeInputDto,
} from './dto/save-item-recipe.dto';
import { ALL_BRANCHES_SCOPE, type RecipeFactsQueryDto } from './dto/recipe-facts-query.dto';
import type {
  ItemBulkGodownPayload,
  ItemRecipeInputPayload,
  LineCostSource,
  RecipeCostLineKeys,
  RecipeFactInput,
  RecipeFacts,
  RecipeFactUsedIn,
  TakenFromRule,
} from './types/item-recipe.types';

type Client = Prisma.TransactionClient | PrismaService;
type Detail = InventoryErrorDetail & {
  params?: Record<string, string | number>;
  confirmable?: boolean;
};

/** Namespace of `ibg_id` (uuid v5 over `item|branch`) — never reused for another table. */
export const ITEM_BULK_GODOWN_ID_NAMESPACE = '3b7e2f90-5c14-4d6a-9e2b-7a1c0d4f8e63';

/**
 * ibg_id = uuid v5 over `item|branch` (lower case): two offline writes of one item and branch
 * are the same row (plan §5.3; the table has no UNIQUE and no default for the id).
 */
export function bulkGodownId(itemId: string, branchId: string): string {
  const hash = createHash('sha1')
    .update(Buffer.from(ITEM_BULK_GODOWN_ID_NAMESPACE.replace(/-/g, ''), 'hex'))
    .update(`${itemId.toLowerCase()}|${branchId.toLowerCase()}`, 'utf8')
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const num = (value: Prisma.Decimal.Value | null | undefined): number | null =>
  value === null || value === undefined ? null : new Prisma.Decimal(value).toNumber();
const unique = (ids: readonly (string | null | undefined)[]): string[] => [
  ...new Set(ids.filter((id): id is string => !!id)),
];
/** "12.5 Box": a quantity in words for a refusal. */
const qtyWords = (qty: Prisma.Decimal, unit: string | null): string =>
  `${qty.toDecimalPlaces(3).toFixed()}${unit ? ` ${unit}` : ''}`;

/** One input's cost as the tab reads it. */
interface InputCost {
  costWot: Prisma.Decimal | null;
  source: LineCostSource;
}

/** What the card save hands the recipe step: the item as saved, and as it stood before. */
export interface CardRecipeSaveArgs {
  itemId: string;
  /** The stored row before this save; null on a create. */
  before: { itemStockPolicy: string; itemDefaultTaxId?: string | null } | null;
  /** The item's tax as this save leaves it (Q24 is judged when it or the first choices change). */
  taxId?: string | null;
  recipeInputs: CompositeItemRecipeInputDto[] | undefined;
  bulkGodowns: CompositeItemBulkGodownDto[] | undefined;
  /** Q24: the operator saw ITEM_RECIPE_GST_BELOW_INPUT and saves anyway. */
  gstConfirmed: boolean;
}

/** The recipe and bulk rows a card save leaves, as the card's answer carries them. */
export interface CardRecipeRows {
  recipe_inputs: ItemRecipeInputPayload[];
  bulk_godowns: ItemBulkGodownPayload[];
}

/**
 * Kit phase 1 A (plan §4, §6) — the item card's Made from tab on the server:
 *  - `facts` — GET /items/recipe/facts (View on menu 29);
 *  - `syncCardRecipe` — POST /items/create's recipe_inputs[] / bulk_godowns[] and the §6.3
 *    refusals, inside the card save's transaction;
 *  - `fillEmptyLineCosts` — RP7: a made item's price line with no cost takes the recipe cost;
 *  - `recipeCosts` / `lineKeys` — the recipe cost (recipe-cost.rules.ts) for the card, RP7 and
 *    menu 30's lines (Cost = recipe cost, Filter Made from).
 * Costs are WITHOUT GST; with GST is stockCostWithGst() only (plan §4.1).
 */
@Injectable()
export class ItemRecipeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ItemRecipeGateway,
    private readonly requestContext: RequestContextService,
    private readonly appSettings: AppSettingValueService,
    private readonly priceWriter: PriceMasterWriter,
  ) {}

  // ── costs ────────────────────────────────────────────────────────────────

  /**
   * Each input's cost per 1 of its base unit at a scope (plan §4.2): an input with a recipe (a
   * pack; one level, Q10) costs its own recipe cost, worked from ITS inputs' line costs (never
   * deeper); any other input its base-unit line cost (ItemRecipeGateway.baseLineCosts).
   * A Normal input that is itself made (CLEANED MEAT from live birds, meat shop step 5) is taken
   * from the shelf: its own stock cost at the branch, else its line cost, never its birds'.
   */
  async inputCosts(
    client: Client,
    scope: { companyId: string | null; branchId: string | null },
    inputIds: readonly string[],
    known?: Map<string, RecipeItemRecord>,
  ): Promise<{ costs: Map<string, InputCost>; items: Map<string, RecipeItemRecord> }> {
    const ids = unique(inputIds);
    const items = known ?? (await this.gateway.items(client, ids));
    const made = ids.filter((id) => (items.get(id)?.recipeRowCount ?? 0) > 0);
    const fromShelf = made.filter((id) => endsChain(items.get(id)!));
    const withRecipe = made.filter((id) => !fromShelf.includes(id));
    const innerRows = await this.gateway.recipeRows(client, withRecipe);
    const plain = ids.filter((id) => !withRecipe.includes(id));
    const lineCosts = await this.gateway.baseLineCosts(client, scope, [
      ...plain,
      ...innerRows.map((row) => row.inputItemId),
    ]);
    const stockCosts =
      fromShelf.length && scope.companyId && scope.branchId
        ? await this.gateway.stockCosts(
            client,
            { companyId: scope.companyId, branchId: scope.branchId },
            fromShelf,
          )
        : new Map<string, Prisma.Decimal>();
    const costs = new Map<string, InputCost>();
    for (const id of plain) {
      const costWot = stockCosts.get(id) ?? lineCosts.get(id)?.costWot ?? null;
      costs.set(id, { costWot, source: costWot ? 'LINE' : 'NONE' });
    }
    for (const id of withRecipe) {
      const result = recipeCostWot(
        innerRows
          .filter((row) => row.itemId === id)
          .map((row) => toCostLine(row, lineCosts.get(row.inputItemId)?.costWot ?? null)),
        items.get(id)?.packingCharge ?? 0,
      );
      costs.set(id, { costWot: result.costWot, source: result.costWot ? 'RECIPE' : 'NONE' });
    }
    return { costs, items };
  }

  /** The recipe cost of each made item that has a recipe, at a scope (items without one are absent). */
  async recipeCosts(
    client: Client,
    scope: { companyId: string | null; branchId: string | null },
    madeItemIds: readonly string[],
  ): Promise<Map<string, RecipeCostResult>> {
    const rows = await this.gateway.recipeRows(client, madeItemIds);
    if (!rows.length) {
      return new Map();
    }
    const made = await this.gateway.items(client, unique(rows.map((row) => row.itemId)));
    const { costs } = await this.inputCosts(
      client,
      scope,
      rows.map((row) => row.inputItemId),
    );
    const out = new Map<string, RecipeCostResult>();
    for (const itemId of unique(rows.map((row) => row.itemId))) {
      out.set(
        itemId,
        recipeCostWot(
          rows
            .filter((row) => row.itemId === itemId)
            .map((row) => toCostLine(row, costs.get(row.inputItemId)?.costWot ?? null)),
          made.get(itemId)?.packingCharge ?? 0,
        ),
      );
    }
    return out;
  }

  /**
   * Menu 30 (plan §6.4): the four recipe keys of each grid line, at the screen's branch.
   * `recipeCostWot` = recipe cost × the line's unit factor (6 dp); `recipeCost` =
   * stockCostWithGst(recipeCostWot, the line's GST %).
   */
  async lineKeys<
    T extends {
      itemId: string;
      unitFactor: number | null;
      unitName: string | null;
      taxPerc: number;
    },
  >(
    client: Client,
    scope: { companyId: string; branchId: string },
    lines: readonly T[],
  ): Promise<Array<T & RecipeCostLineKeys>> {
    const costs = await this.recipeCosts(
      client,
      scope,
      lines.map((line) => line.itemId),
    );
    return lines.map((line) => {
      const result = costs.get(line.itemId);
      if (!result) {
        return {
          ...line,
          recipeCostWot: null,
          recipeCost: null,
          recipeText: null,
          recipeMissing: null,
        };
      }
      const factor = new Prisma.Decimal(line.unitFactor ?? 1);
      const wot = result.costWot
        ? result.costWot.times(factor).toDecimalPlaces(RECIPE_COST_DP, Prisma.Decimal.ROUND_HALF_UP)
        : null;
      return {
        ...line,
        recipeCostWot: num(wot),
        recipeCost: wot ? stockCostWithGst(wot, line.taxPerc) : null,
        recipeText: recipeText(result, { unitFactor: factor, unitName: line.unitName }),
        recipeMissing: result.missing
          ? (result.missing.inputName ?? result.missing.inputItemId)
          : null,
      };
    });
  }

  // ── GET /items/recipe/facts ─────────────────────────────────────────────

  /**
   * Plan §6.2. View on menu 29, else 403 ITEM_RECIPE_RIGHT_VIEW; then the scope (NIT 8,
   * assertFactsScope): the branch is the login's own unless head office, and of `companyId`.
   * Read-only.
   */
  async facts(query: RecipeFactsQueryDto): Promise<RecipeFacts> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: ITEMS_MENU_ID,
      right: 'view',
      codePrefix: 'ITEM_RECIPE',
      action: 'open the item card',
    });
    const client = this.prisma;
    const scopes = query.scopes ?? [];
    await this.assertFactsScope(client, query.companyId, query.branchId, scopes);
    const { companyId, branchId } = query;
    const itemId = query.itemId ?? null;
    const savedRows = itemId ? await this.gateway.recipeRows(client, [itemId]) : [];
    const typedIds = query.inputIds ?? [];
    const candidateIds = unique([...savedRows.map((row) => row.inputItemId), ...typedIds]).filter(
      (id) => id !== itemId,
    );
    const allItems = await this.gateway.items(client, [
      ...candidateIds,
      ...(itemId ? [itemId] : []),
    ]);
    const inputIds = candidateIds.filter((id) => allItems.has(id));
    const { costs } = await this.inputCosts(client, { companyId, branchId }, inputIds, allItems);
    // S2 (user 11-28: exact now) — the same costs at each scope of the card's price lines, by
    // the reader RP7 uses for a line of that scope (fillEmptyLineCosts → recipeCosts →
    // inputCosts): ALL = All branches lines only; a branch = its own line before the All
    // branches one; a pack input by its own recipe at that scope.
    const costsByScope = new Map<string, Map<string, InputCost>>();
    for (const scope of scopes) {
      costsByScope.set(
        scope,
        scope === branchId.toLowerCase()
          ? costs
          : (
              await this.inputCosts(
                client,
                { companyId, branchId: scope === ALL_BRANCHES_SCOPE ? null : scope },
                inputIds,
                allItems,
              )
            ).costs,
      );
    }
    const taxes = await resolveItemTaxRates(client, inputIds);
    const branch = (await this.gateway.branches(client, [branchId])).get(branchId) ?? null;
    const setting = await this.bulkGodownOf(client, companyId, branchId);
    const users = await this.gateway.usersOf(client, [...inputIds, ...(itemId ? [itemId] : [])]);
    const packUsers = new Set(users.filter((u) => u.isPackOfInput).map((u) => u.inputItemId));
    const ownRows = new Map(
      (await this.gateway.bulkGodowns(client, inputIds, branchId))
        .filter((row) => row.godownOk)
        .map((row) => [row.itemId, row]),
    );

    // Family (picture 2, box 11): the bulk the card is about — the item itself when a pack takes
    // it as its first choice (SUGAR's card), else the item's first input when the item is a pack
    // or that input is a bulk (a pack's card).
    const item = itemId ? (allItems.get(itemId) ?? null) : null;
    const isFamilyHead = (id: string) =>
      users.some((u) => u.inputItemId === id && u.isPackOfInput && u.isFirstChoice);
    const firstInput = firstChoices(savedRows)[0]?.inputItemId ?? inputIds[0] ?? null;
    const familyHead =
      itemId && isFamilyHead(itemId)
        ? itemId
        : firstInput && (item?.isPackOfInput || isFamilyHead(firstInput))
          ? firstInput
          : null;
    const familyParts = familyHead
      ? users.filter((u) => u.inputItemId === familyHead && u.isPackOfInput && u.isFirstChoice)
      : [];
    const usedInRows = itemId ? users.filter((u) => u.inputItemId === itemId) : [];

    const stock = await this.gateway.saleableStock(client, { companyId, branchId }, [
      ...inputIds,
      ...usedInRows.map((u) => u.itemId),
      ...familyParts.map((u) => u.itemId),
      ...(familyHead ? [familyHead] : []),
    ]);
    const shopGodownId = branch?.defaultGodownId ?? null;

    const inputs: RecipeFactInput[] = inputIds.map((id) => {
      const info = allItems.get(id)!;
      const own = ownRows.get(id);
      const isBulk = packUsers.has(id);
      const [godownId, godownName, rule]: [string | null, string | null, TakenFromRule] = own
        ? [own.godownId, own.godownName, 'OWN_ROW']
        : isBulk && setting
          ? [setting.godownId, setting.godownName, 'BULK_GODOWN']
          : [shopGodownId, branch?.defaultGodownName ?? null, 'SHOP'];
      const cost = costs.get(id) ?? { costWot: null, source: 'NONE' as const };
      return {
        itemId: id,
        itemName: info.itemName,
        baseUnitId: info.baseUnitId,
        baseUnitName: info.baseUnitName,
        baseUnitUqc: info.baseUnitUqc,
        taxPerc: taxes.get(id)?.taxPerc ?? 0,
        lineCostWot: num(cost.costWot),
        lineCostSource: cost.source,
        lineCostWotByScope: Object.fromEntries(
          scopes.map((scope) => [scope, num(costsByScope.get(scope)?.get(id)?.costWot ?? null)]),
        ),
        hasRecipe: info.recipeRowCount > 0,
        isPackOfInput: info.isPackOfInput,
        recipeLineCount: info.recipeLineCount,
        stockPolicy: info.stockPolicy,
        isBulk,
        isActive: info.isActive && !info.isDeleted,
        isService: info.isService,
        takenFromGodownId: godownId,
        takenFromGodownName: godownName,
        takenFromRule: rule,
        stockQty: stock.at(id, godownId).toNumber(),
      };
    });

    const shelf = await this.gateway.shelfLevels(
      client,
      { branchId, godownId: shopGodownId },
      usedInRows.map((u) => u.itemId),
    );
    const usedIn: RecipeFactUsedIn[] = usedInRows.map((u) => ({
      itemId: u.itemId,
      itemName: u.itemName,
      baseUnitName: u.baseUnitName,
      qtyPer1: u.qtyPer1.toNumber(),
      lineNo: u.lineNo,
      choiceNo: u.choiceNo,
      isPackOfInput: u.isPackOfInput,
      stockPolicy: u.stockPolicy,
      shelfMin: num(shelf.get(u.itemId)?.minLevel),
      fillUpTo: num(shelf.get(u.itemId)?.maxLevel),
      onShelf: (shopGodownId ? stock.at(u.itemId, shopGodownId) : stock.total(u.itemId)).toNumber(),
    }));

    let family: RecipeFacts['family'] = null;
    if (familyHead) {
      const head =
        allItems.get(familyHead) ??
        (await this.gateway.items(client, [familyHead])).get(familyHead)!;
      const seen = new Set<string>();
      const parts = familyParts
        .filter((u) => (seen.has(u.itemId) ? false : (seen.add(u.itemId), true)))
        .sort((a, b) => b.qtyPer1.comparedTo(a.qtyPer1) || a.itemName.localeCompare(b.itemName))
        .map((u) => {
          const qty = stock.total(u.itemId);
          return {
            itemId: u.itemId,
            itemName: u.itemName,
            qty: qty.toNumber(),
            unitName: u.baseUnitName,
            qtyPer1: u.qtyPer1.toNumber(),
            inBase: qty
              .times(u.qtyPer1)
              .toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP)
              .toNumber(),
          };
        });
      const loose = stock.total(familyHead);
      const total = parts.reduce((sum, p) => sum.plus(p.inBase), loose);
      family = {
        inputItemId: familyHead,
        inputName: head.itemName,
        baseUnitName: head.baseUnitName,
        looseQty: loose.toNumber(),
        parts,
        total: total.toNumber(),
      };
    }

    const companyBranches = await this.gateway.companyBranches(client, companyId);
    const branches: RecipeFacts['branches'] = [];
    for (const b of companyBranches) {
      const set =
        b.branchId === branchId ? setting : await this.bulkGodownOf(client, companyId, b.branchId);
      branches.push({
        branchId: b.branchId,
        branchName: b.branchName,
        settingGodownId: set?.godownId ?? null,
        settingGodownName: set?.godownName ?? null,
        defaultGodownId: b.defaultGodownId,
        defaultGodownName: b.defaultGodownName,
      });
    }

    return {
      inputs,
      usedIn,
      family,
      bulkGodown: {
        settingGodownId: setting?.godownId ?? null,
        settingGodownName: setting?.godownName ?? null,
        branchDefaultGodownId: shopGodownId,
        branchDefaultGodownName: branch?.defaultGodownName ?? null,
      },
      branches,
    };
  }

  /**
   * NIT 8 — the facts answer another branch's line costs and stock, so they follow menu 30's
   * rule (SellingPriceBulkService.assertBranchAllowed): a head office login reads any branch; any
   * other login only its own — the token's (device) branch, else user_master.usr_branch_id; a
   * login with neither has none. 403 STOCK_PRICE_BRANCH_HQ_ONLY (menu 30's code and words).
   * Then the branch must be one of `companyId`'s: 400 ITEM_UNKNOWN_BRANCH /
   * ITEM_BRANCH_OTHER_COMPANY. `branchId` first (field `branchId`), then each branch of
   * `scopes` (field `scopes`; ALL is everyone's).
   */
  private async assertFactsScope(
    client: Client,
    companyId: string,
    branchId: string,
    scopes: readonly string[],
  ): Promise<void> {
    const asked: Array<{ id: string; field: 'branchId' | 'scopes' }> = [
      { id: branchId.toLowerCase(), field: 'branchId' },
      ...scopes
        .filter((scope) => scope !== ALL_BRANCHES_SCOPE)
        .map((scope) => ({ id: scope.toLowerCase(), field: 'scopes' as const })),
    ];
    const hq = isHqUserType(this.requestContext.getUserType());
    let own: string | null = null;
    if (!hq) {
      const userId = this.requestContext.getUserId();
      own =
        (
          this.requestContext.getBranchId() ??
          (userId ? await this.gateway.userBranchId(client, userId) : null)
        )?.toLowerCase() ?? null;
    }
    const known = new Map(
      [...(await this.gateway.branches(client, unique(asked.map((a) => a.id)))).values()].map(
        (b) => [b.branchId.toLowerCase(), b],
      ),
    );
    for (const { id, field } of asked) {
      if (!hq && own !== id) {
        throwInventoryForbidden<Detail>("Another branch's prices need head office", [
          {
            field,
            code: StockErrorCode.PRICE_BRANCH_HQ_ONLY,
            message: own
              ? `Only head office may read another branch's costs and stock (branch ${id}${field === 'scopes' ? ', in scopes' : ''}). Open the card on your own branch.`
              : 'This login has no branch of its own (no device branch, no branch on the user), so only head office may read the Made from facts.',
          },
        ]);
      }
      const branch = known.get(id);
      if (!branch) {
        throwInventoryBadRequest<Detail>('Validation failed', [
          {
            field,
            code: ItemErrorCode.UNKNOWN_BRANCH,
            message: `No branch found with id ${id}`,
          },
        ]);
      }
      if ((branch.companyId ?? '').toLowerCase() !== companyId.toLowerCase()) {
        throwInventoryBadRequest<Detail>('Validation failed', [
          {
            field,
            code: ItemErrorCode.BRANCH_OTHER_COMPANY,
            message: `${branch.branchName} belongs to another company, not to companyId ${companyId}.`,
          },
        ]);
      }
    }
  }

  /**
   * The branch's `inventory.bulk_godown` through the settings resolver — only when it names a
   * live godown OF THAT BRANCH (a value the save check would refuse is not followed).
   */
  private async bulkGodownOf(
    client: Client,
    companyId: string,
    branchId: string,
  ): Promise<{ godownId: string; godownName: string } | null> {
    const effective = await this.appSettings.resolveEffective({ companyId, branchId });
    const value = effective.find((e) => e.asdKey === BULK_GODOWN_SETTING_KEY)?.value?.trim();
    if (!value || !/^[0-9a-f-]{36}$/i.test(value)) {
      return null;
    }
    const godown = (await this.gateway.godowns(client, [value])).get(value);
    return godown && godown.isLive && godown.branchId === branchId
      ? { godownId: godown.godownId, godownName: godown.godownName }
      : null;
  }

  // ── the card: GET ───────────────────────────────────────────────────────

  /** The card's recipe and bulk rows (GET /items/get, and the save's answer). */
  async readCard(client: Client, itemId: string): Promise<CardRecipeRows> {
    return (await this.readCards(client, [itemId]))[0];
  }

  /** The same of several items, in the order asked. */
  async readCards(client: Client, itemIds: readonly string[]): Promise<CardRecipeRows[]> {
    const [rows, bulk] = await Promise.all([
      this.gateway.recipeRows(client, itemIds),
      this.gateway.bulkGodowns(client, itemIds),
    ]);
    // The database answers ids in small letters; a caller may ask in capitals.
    return itemIds.map((asked) => {
      const itemId = asked.toLowerCase();
      return this.toCardRows(
        rows.filter((row) => row.itemId === itemId),
        bulk.filter((row) => row.itemId === itemId),
      );
    });
  }

  private toCardRows(rows: RecipeRowRecord[], bulk: BulkGodownRecord[]): CardRecipeRows {
    return {
      recipe_inputs: rows.map((row) => ({
        iri_id: row.iriId,
        iri_line_no: row.lineNo,
        iri_choice_no: row.choiceNo,
        iri_input_item_id: row.inputItemId,
        iri_qty: row.qty.toNumber(),
        iri_loss_pct: row.lossPct.toNumber(),
        input_item_name: row.inputName,
        input_base_unit_name: row.inputBaseUnitName,
      })),
      bulk_godowns: bulk.map((row) => ({
        ibg_id: row.ibgId,
        ibg_branch_id: row.branchId,
        ibg_godown_id: row.godownId,
        branch_name: row.branchName,
        godown_name: row.godownName,
      })),
    };
  }

  // ── the card: save (POST /items/create, in its transaction) ────────────

  /**
   * Plan §6.1 / §6.3 — runs after the item row and its other children are written, in the card
   * save's transaction, so a refusal rolls the whole save back. Judges the END STATE: the item as
   * saved, and the recipe this save leaves (the payload's rows when sent, else the stored ones).
   * Hard refusals first; ITEM_RECIPE_GST_BELOW_INPUT (confirmable) last.
   *
   * recipe_inputs[] (omitted = untouched, [] = all removed): matched by iri_id, else by line +
   * choice; new rows added, changed rows updated, unclaimed rows soft-deleted.
   * bulk_godowns[] (same rule): matched by branch; the id is uuid v5 of item + branch.
   */
  async syncCardRecipe(
    tx: Prisma.TransactionClient,
    args: CardRecipeSaveArgs,
  ): Promise<CardRecipeRows> {
    const { itemId } = args;
    const item = (await this.gateway.items(tx, [itemId])).get(itemId)!;
    const actor = resolveActor(null, this.requestContext.getUserId());
    const stored = await tx.itemRecipeInput.findMany({
      where: { iriItemId: itemId, iriIsDeleted: false },
      orderBy: [{ iriLineNo: 'asc' }, { iriChoiceNo: 'asc' }, { iriCreatedOn: 'asc' }],
    });

    // 1 · the payload's own shape.
    const sent = args.recipeInputs;
    type EndRow = {
      index: number | null;
      iriId: string | null;
      lineNo: number;
      choiceNo: number;
      inputItemId: string;
      qty: Prisma.Decimal;
      lossPct: Prisma.Decimal;
      /** Added, or its input changed: the input is checked as a new pick. */
      newPick: boolean;
    };
    let end: EndRow[];
    const claimed = new Map<string, EndRow>();
    if (sent !== undefined) {
      const storedIds = new Set(stored.map((row) => row.iriId));
      sent.forEach((row, index) => {
        if (row.iri_id && !storedIds.has(row.iri_id)) {
          throwInventoryBadRequest<Detail>('Row is not part of this item', [
            {
              field: `recipe_inputs.${index}.iri_id`,
              code: 'ITEM_CHILD_NOT_OF_ITEM',
              message:
                `iri_id ${row.iri_id} is not a live recipe row of this item. Leave iri_id out to add ` +
                'a new row.',
            },
          ]);
        }
      });
      const keyAt = new Map<string, number>();
      const idAt = new Map<string, number>();
      sent.forEach((row, index) => {
        const firstId = row.iri_id ? idAt.get(row.iri_id) : undefined;
        if (row.iri_id && firstId !== undefined) {
          throwInventoryBadRequest<Detail>('Duplicate rows in one save', [
            {
              field: `recipe_inputs.${index}.iri_id`,
              code: 'ITEM_DUPLICATE_CHILD_ROWS',
              message: `recipe_inputs[${firstId}] and recipe_inputs[${index}] name the same iri_id.`,
            },
          ]);
        }
        if (row.iri_id) idAt.set(row.iri_id, index);
        const key = `${row.iri_line_no}|${row.iri_choice_no ?? 1}`;
        const first = keyAt.get(key);
        if (first !== undefined) {
          throwInventoryBadRequest<Detail>('Duplicate rows in one save', [
            {
              field: `recipe_inputs.${index}`,
              code: 'ITEM_DUPLICATE_CHILD_ROWS',
              message: `recipe_inputs[${first}] and recipe_inputs[${index}] are the same line ${row.iri_line_no}, choice ${row.iri_choice_no ?? 1}.`,
            },
          ]);
        }
        keyAt.set(key, index);
      });
      const byKey = new Map(stored.map((row) => [`${row.iriLineNo}|${row.iriChoiceNo}`, row]));
      const takenIds = new Set(sent.map((row) => row.iri_id).filter((id): id is string => !!id));
      end = sent.map((row, index) => {
        // NIT 10: rounded to the columns' scale (numeric(18,6) / numeric(7,4)) FIRST, then
        // judged — as the database would store it, so a qty that rounds to 0 or a loss that
        // rounds to 100 is the coded refusal, never a CHECK 500; and the row is written rounded.
        const qtySent = new Prisma.Decimal(row.iri_qty);
        const lossSent = new Prisma.Decimal(row.iri_loss_pct ?? 0);
        const qty = qtySent.toDecimalPlaces(RECIPE_QTY_DP, Prisma.Decimal.ROUND_HALF_UP);
        const lossRounded = lossSent.toDecimalPlaces(RECIPE_LOSS_DP, Prisma.Decimal.ROUND_HALF_UP);
        const loss = lossRounded.isZero() ? new Prisma.Decimal(0) : lossRounded;
        if (!qty.greaterThan(0)) {
          this.refuse(
            ItemRecipeErrorCode.QTY_INVALID,
            `recipe_inputs.${index}.iri_qty`,
            qty.equals(qtySent)
              ? `iri_qty must be above 0 (row ${index + 1}).`
              : `iri_qty must be above 0 at ${RECIPE_QTY_DP} decimals: ${qtySent.toFixed()} is ${qty.toFixed()} (row ${index + 1}).`,
            { unit: item.baseUnitName ?? 'unit' },
          );
        }
        if (loss.lessThan(0) || !loss.lessThan(100)) {
          this.refuse(
            ItemRecipeErrorCode.LOSS_INVALID,
            `recipe_inputs.${index}.iri_loss_pct`,
            loss.equals(lossSent)
              ? `iri_loss_pct must be from 0 to below 100 (row ${index + 1}).`
              : `iri_loss_pct must be from 0 to below 100 at ${RECIPE_LOSS_DP} decimals: ${lossSent.toFixed()} is ${loss.toFixed()} (row ${index + 1}).`,
          );
        }
        if (row.iri_input_item_id === itemId) {
          this.refuse(
            ItemRecipeErrorCode.INPUT_SELF,
            `recipe_inputs.${index}.iri_input_item_id`,
            'An item cannot be its own input.',
          );
        }
        const keyMatch = byKey.get(`${row.iri_line_no}|${row.iri_choice_no ?? 1}`);
        const match = row.iri_id
          ? stored.find((s) => s.iriId === row.iri_id)
          : keyMatch && !takenIds.has(keyMatch.iriId) && !claimed.has(keyMatch.iriId)
            ? keyMatch
            : undefined;
        const endRow: EndRow = {
          index,
          iriId: match?.iriId ?? null,
          lineNo: row.iri_line_no,
          choiceNo: row.iri_choice_no ?? 1,
          inputItemId: row.iri_input_item_id,
          qty,
          lossPct: loss,
          newPick: !match || match.iriInputItemId !== row.iri_input_item_id,
        };
        if (match) claimed.set(match.iriId, endRow);
        return endRow;
      });
    } else {
      end = stored.map((row) => ({
        index: null,
        iriId: row.iriId,
        lineNo: row.iriLineNo,
        choiceNo: row.iriChoiceNo,
        inputItemId: row.iriInputItemId,
        qty: row.iriQty,
        lossPct: row.iriLossPct,
        newPick: false,
      }));
    }
    const fieldOf = (row: EndRow, column: string) =>
      row.index === null ? 'recipe_inputs' : `recipe_inputs.${row.index}.${column}`;

    // 2 · the inputs.
    const inputs = await this.gateway.items(
      tx,
      end.map((row) => row.inputItemId),
    );
    const nameOf = (id: string) => inputs.get(id)?.itemName ?? id;
    const twice = new Map<string, EndRow>();
    for (const row of end) {
      const first = twice.get(row.inputItemId);
      if (first) {
        this.refuse(
          ItemRecipeErrorCode.INPUT_TWICE,
          fieldOf(row, 'iri_input_item_id'),
          `${nameOf(row.inputItemId)} is on line ${first.lineNo} (choice ${first.choiceNo}) and line ${row.lineNo} (choice ${row.choiceNo}).`,
          { input: nameOf(row.inputItemId) },
        );
      }
      twice.set(row.inputItemId, row);
      const input = inputs.get(row.inputItemId);
      const otherCompany = !!input?.itemCompanyId && input.itemCompanyId !== item.itemCompanyId;
      if (
        row.newPick &&
        (!input || input.isDeleted || !input.isActive || input.isService || otherCompany)
      ) {
        this.refuse(
          ItemRecipeErrorCode.INPUT_NOT_STOCK,
          fieldOf(row, 'iri_input_item_id'),
          `${nameOf(row.inputItemId)} is ${!input ? 'not an item' : input.isDeleted ? 'deleted' : !input.isActive ? 'inactive' : input.isService ? 'a service' : "another company's item"}: it cannot be an input.`,
          { input: nameOf(row.inputItemId) },
        );
      }
      // NIT 6: an item with no stock of its own has nothing to take from. Judged on a new pick
      // (added, or its input changed); the other side — turning a live input into No stock — is
      // refused on the input's own card (ITEM_IN_USE below). A kept row can still name one: a
      // restore revives a deleted made item's rows as they were (reviveForItem), and offline
      // edits can meet (N8); it is not judged again here, and B1's posting refuses it.
      if (row.newPick && input?.stockPolicy === 'NO_STOCK') {
        this.refuse(
          ItemRecipeErrorCode.INPUT_NO_STOCK,
          fieldOf(row, 'iri_input_item_id'),
          `${input.itemName} has the Stock policy "${STOCK_POLICY_WORDS.NO_STOCK}": it holds no stock, so it cannot be an input.`,
          { input: input.itemName },
        );
      }
    }

    // 3 · the tick, the policy and one level (Q10, Q17, Q20).
    const lineCount = new Set(end.map((row) => row.lineNo)).size;
    if (item.isPackOfInput && lineCount !== 1) {
      this.refuse(
        ItemRecipeErrorCode.PACK_NEEDS_ONE_INPUT,
        'item_is_pack_of_input',
        `"A pack of its input" needs exactly one input line; this item has ${lineCount}.`,
      );
    }
    if (item.stockPolicy !== 'NORMAL' && end.length === 0) {
      this.refuse(
        ItemRecipeErrorCode.POLICY_NEEDS_RECIPE,
        'item_stock_policy',
        `Stock policy ${item.stockPolicy} needs at least one input row.`,
        { policy: STOCK_POLICY_WORDS[item.stockPolicy as StockPolicy] ?? item.stockPolicy },
      );
    }
    for (const row of end) {
      const level = inputLevelBreak(item, inputs.get(row.inputItemId));
      if (level) {
        this.refuse(level.code, fieldOf(row, 'iri_input_item_id'), level.message, level.params);
      }
    }
    // The live made items that take THIS item as an input (read once: one level, and NIT 6).
    const users =
      end.length > 0 || item.stockPolicy === 'NO_STOCK'
        ? (await this.gateway.usersOf(tx, [itemId])).filter((u) => u.itemId !== itemId)
        : [];
    if (end.length > 0) {
      const level = usersLevelBreak(item, users);
      if (level) {
        this.refuse(level.code, 'recipe_inputs', level.message, level.params);
      }
    }
    if (item.stockPolicy === 'NO_STOCK' && args.before?.itemStockPolicy !== 'NO_STOCK') {
      // NIT 6, the input's side: an item that live recipes take as an input keeps stock of its
      // own. 409 ITEM_IN_USE (the item master's code; params what / count, as the delete's).
      // N5: its words are the variant row field=item_stock_policy, picked by this error's field.
      const makers = unique(users.map((u) => u.itemId));
      if (makers.length) {
        const names = unique(users.map((u) => u.itemName));
        throwInventoryConflict<Detail>('This item is still in use', [
          {
            field: 'item_stock_policy',
            code: ItemErrorCode.IN_USE,
            message:
              `Used by ${makers.length} Made from recipes of other items (${names.slice(0, 5).join(', ')}` +
              `${names.length > 5 ? ', …' : ''}). An input keeps stock of its own: take it out of ` +
              `those recipes first, or keep its Stock policy.`,
            params: { what: MADE_FROM_USERS_WORDS, count: makers.length },
          },
        ]);
      }
      const held = await this.gateway.stockAnywhere(tx, itemId);
      if (held) {
        this.refuse(
          ItemRecipeErrorCode.NO_STOCK_HAS_STOCK,
          'item_stock_policy',
          `${item.itemName} has ${held.qty.toFixed()} on hand at ${held.branchName}.`,
          {
            item: item.itemName,
            qty: qtyWords(held.qty, item.baseUnitName),
            branch: held.branchName,
          },
        );
      }
    }

    // 4 · bulk godown rows. NIT 4: a row is judged only when this save writes it — new, its
    // godown changed, or brought back to active — so a stored row whose godown has since gone
    // inactive (or moved branch) does not block every later save of the card.
    const bulkSent = args.bulkGodowns;
    const bulkLive =
      bulkSent !== undefined
        ? await tx.itemBulkGodown.findMany({ where: { ibgItemId: itemId, ibgIsDeleted: false } })
        : [];
    const bulkKept = (row: CompositeItemBulkGodownDto): boolean => {
      const own = bulkLive.find((l) => l.ibgBranchId === row.ibg_branch_id);
      return !!own && own.ibgGodownId === row.ibg_godown_id && own.ibgIsActive;
    };
    if (bulkSent !== undefined) {
      const [godowns, branches] = await Promise.all([
        this.gateway.godowns(
          tx,
          bulkSent.map((row) => row.ibg_godown_id),
        ),
        this.gateway.branches(
          tx,
          bulkSent.map((row) => row.ibg_branch_id),
        ),
      ]);
      const seen = new Set<string>();
      bulkSent.forEach((row, index) => {
        const branchName = branches.get(row.ibg_branch_id)?.branchName ?? row.ibg_branch_id;
        if (seen.has(row.ibg_branch_id)) {
          this.refuse(
            ItemRecipeErrorCode.BULK_GODOWN_TWICE,
            `bulk_godowns.${index}.ibg_branch_id`,
            `${branchName} has two bulk godown rows.`,
            { branch: branchName },
          );
        }
        seen.add(row.ibg_branch_id);
        if (bulkKept(row)) {
          return;
        }
        const godown = godowns.get(row.ibg_godown_id);
        if (!godown || !godown.isLive || godown.branchId !== row.ibg_branch_id) {
          const godownName = godown?.godownName ?? row.ibg_godown_id;
          this.refuse(
            ItemRecipeErrorCode.BULK_GODOWN_NOT_IN_BRANCH,
            `bulk_godowns.${index}.ibg_godown_id`,
            `${godownName} is not a live godown of ${branchName}.`,
            { godown: godownName, branch: branchName },
          );
        }
      });
    }

    // 5 · Q24, confirmable: the item's GST below the highest first-choice input's. Judged when the
    // save decides it — a new item, a changed tax, or changed first-choice inputs — so a hamper
    // kept at a lower rate on purpose is not asked again at every unrelated save.
    const firsts = firstChoices(end);
    const firstIds = (rows: Array<{ lineNo: number; choiceNo: number; inputItemId: string }>) =>
      firstChoices(rows)
        .map((r) => `${r.lineNo}:${r.inputItemId}`)
        .join('|');
    const decides =
      args.before === null ||
      (args.before.itemDefaultTaxId ?? null) !== (args.taxId ?? null) ||
      firstIds(end) !==
        firstIds(
          stored.map((r) => ({
            lineNo: r.iriLineNo,
            choiceNo: r.iriChoiceNo,
            inputItemId: r.iriInputItemId,
          })),
        );
    if (firsts.length && !args.gstConfirmed && decides) {
      const taxes = await resolveItemTaxRates(tx, [
        itemId,
        ...firsts.map((row) => row.inputItemId),
      ]);
      const rate = taxes.get(itemId)?.taxPerc ?? 0;
      const top = firsts
        .map((row) => ({ row, rate: taxes.get(row.inputItemId)?.taxPerc ?? 0 }))
        .reduce((hi, x) => (x.rate > hi.rate ? x : hi));
      if (rate < top.rate) {
        throwInventoryConflict<Detail>('GST below an input', [
          {
            field: 'item_default_tax_id',
            code: ItemRecipeErrorCode.GST_BELOW_INPUT,
            message:
              `${item.itemName} is at ${rate} % GST; ${nameOf(top.row.inputItemId)} inside is at ${top.rate} %. ` +
              'Save again with item_recipe_gst_confirmed to keep it.',
            params: {
              item: item.itemName,
              rate,
              input: nameOf(top.row.inputItemId),
              inputRate: top.rate,
            },
            confirmable: true,
          },
        ]);
      }
    }

    // 6 · write.
    const now = new Date();
    if (sent !== undefined) {
      const stale = stored.filter((row) => !claimed.has(row.iriId)).map((row) => row.iriId);
      if (stale.length) {
        await tx.itemRecipeInput.updateMany({
          where: { iriId: { in: stale } },
          data: { iriIsDeleted: true, iriModifiedOn: now, iriModifiedBy: actor },
        });
      }
      for (const row of end) {
        const was = row.iriId ? stored.find((s) => s.iriId === row.iriId) : undefined;
        if (was) {
          const same =
            was.iriLineNo === row.lineNo &&
            was.iriChoiceNo === row.choiceNo &&
            was.iriInputItemId === row.inputItemId &&
            was.iriQty.equals(row.qty) &&
            was.iriLossPct.equals(row.lossPct) &&
            was.iriIsActive;
          if (!same) {
            await tx.itemRecipeInput.update({
              where: { iriId: was.iriId },
              data: {
                iriLineNo: row.lineNo,
                iriChoiceNo: row.choiceNo,
                iriInputItemId: row.inputItemId,
                iriQty: row.qty,
                iriLossPct: row.lossPct,
                iriIsActive: true,
                iriModifiedOn: now,
                iriModifiedBy: actor,
              },
            });
          }
        } else {
          await tx.itemRecipeInput.create({
            data: {
              iriItemId: itemId,
              iriLineNo: row.lineNo,
              iriChoiceNo: row.choiceNo,
              iriInputItemId: row.inputItemId,
              iriQty: row.qty,
              iriLossPct: row.lossPct,
              iriCreatedOn: now,
              iriCreatedBy: actor,
              iriModifiedOn: now,
              iriModifiedBy: actor,
            },
          });
        }
      }
    }
    if (bulkSent !== undefined) {
      const live = bulkLive;
      const keep = new Set<string>();
      for (const row of bulkSent) {
        // A live row of the branch (whatever its id: an older write) is changed in place.
        const own = live.find((l) => l.ibgBranchId === row.ibg_branch_id);
        if (own) {
          keep.add(own.ibgId);
          if (own.ibgGodownId !== row.ibg_godown_id || !own.ibgIsActive) {
            await tx.itemBulkGodown.update({
              where: { ibgId: own.ibgId },
              data: {
                ibgGodownId: row.ibg_godown_id,
                ibgIsActive: true,
                ibgModifiedOn: now,
                ibgModifiedBy: actor,
              },
            });
          }
          continue;
        }
        const ibgId = bulkGodownId(itemId, row.ibg_branch_id);
        keep.add(ibgId);
        await tx.itemBulkGodown.upsert({
          where: { ibgId },
          create: {
            ibgId,
            ibgItemId: itemId,
            ibgBranchId: row.ibg_branch_id,
            ibgGodownId: row.ibg_godown_id,
            ibgCreatedOn: now,
            ibgCreatedBy: actor,
            ibgModifiedOn: now,
            ibgModifiedBy: actor,
          },
          update: {
            ibgGodownId: row.ibg_godown_id,
            ibgIsDeleted: false,
            ibgIsActive: true,
            ibgModifiedOn: now,
            ibgModifiedBy: actor,
          },
        });
      }
      const gone = live.filter((l) => !keep.has(l.ibgId)).map((l) => l.ibgId);
      if (gone.length) {
        await tx.itemBulkGodown.updateMany({
          where: { ibgId: { in: gone } },
          data: { ibgIsDeleted: true, ibgModifiedOn: now, ibgModifiedBy: actor },
        });
      }
    }
    return this.readCard(tx, itemId);
  }

  /**
   * RP7 (decision 28): every live price line of a made item in force today whose cost w/o GST is
   * 0 / null takes the recipe cost — ipm_cost_wot = recipe cost (at the line's own company and
   * branch scope) × the line's unit factor, ipm_cost_price = stockCostWithGst(that, the item's
   * GST %) — through PriceMasterWriter (logged ITEM_CARD). A line with a cost is never touched;
   * a scope where the recipe has no cost leaves its lines as they are. Answers the lines changed.
   */
  async fillEmptyLineCosts(tx: Prisma.TransactionClient, itemId: string): Promise<number> {
    const lines = (await this.gateway.priceLinesOfItem(tx, itemId)).filter(
      (line) => !line.costWot || !line.costWot.greaterThan(0),
    );
    if (!lines.length) {
      return 0;
    }
    const item = (await this.gateway.items(tx, [itemId])).get(itemId);
    if (!item || item.recipeRowCount === 0) {
      return 0;
    }
    const taxPerc = (await resolveItemTaxRates(tx, [itemId])).get(itemId)?.taxPerc ?? 0;
    const byScope = new Map<string, Prisma.Decimal | null>();
    const actorId = this.requestContext.getUserId()?.trim() || null;
    let changed = 0;
    for (const line of lines) {
      const scope = { companyId: line.companyId ?? item.itemCompanyId, branchId: line.branchId };
      const key = `${scope.companyId ?? ''}|${scope.branchId ?? ''}`;
      if (!byScope.has(key)) {
        byScope.set(
          key,
          (await this.recipeCosts(tx, scope, [itemId])).get(itemId)?.costWot ?? null,
        );
      }
      const recipe = byScope.get(key);
      if (!recipe) continue;
      const wot = recipe
        .times(line.unitFactor ?? 1)
        .toDecimalPlaces(RECIPE_COST_DP, Prisma.Decimal.ROUND_HALF_UP);
      const withGst = stockCostWithGst(wot, taxPerc);
      if (withGst === null) continue;
      await this.priceWriter.updatePrice(tx, PRICE_ORIGIN.ITEM_CARD, line.ipmId, {
        ipmCostWot: wot,
        ipmCostPrice: new Prisma.Decimal(withGst),
        ipmUpdatedOn: new Date(),
        ...(actorId && /^[0-9a-f-]{36}$/i.test(actorId) ? { ipmUpdatedBy: actorId } : {}),
      });
      changed += 1;
    }
    return changed;
  }

  /**
   * Item delete (user 2026-11-28): the deleted item's OWN recipe rows (it is the made item) and
   * its bulk godown rows are soft-deleted in the delete's transaction, stamped now and by the
   * login — after the item row, so at or after its deletion instant, which is how
   * reviveForItem (the restore) tells them from rows an earlier save removed. (An item that is
   * an INPUT of a live recipe is refused before this: ITEM_IN_USE, ITEM_DELETE_REFERENCES.)
   */
  async retireForItem(
    tx: Prisma.TransactionClient,
    itemId: string,
  ): Promise<{ recipeRows: number; bulkRows: number }> {
    const now = new Date();
    const actor = resolveActor(null, this.requestContext.getUserId());
    const recipe = await tx.itemRecipeInput.updateMany({
      where: { iriItemId: itemId, iriIsDeleted: false },
      data: { iriIsDeleted: true, iriModifiedOn: now, iriModifiedBy: actor },
    });
    const bulk = await tx.itemBulkGodown.updateMany({
      where: { ibgItemId: itemId, ibgIsDeleted: false },
      data: { ibgIsDeleted: true, ibgModifiedOn: now, ibgModifiedBy: actor },
    });
    return { recipeRows: recipe.count, bulkRows: bulk.count };
  }

  /**
   * Fix batch 2 Q1 (user 2026-11-28): POST /items/restore brings back the rows retireForItem took
   * with the item — those soft-deleted at or after `deletedOn`, the item's deletion instant (its
   * itemModifiedOn, which nothing moves while it is deleted; a deleted item's card cannot be
   * saved). Rows an earlier card save removed are stamped before it and stay deleted. Stamps as
   * the other children's restore: `*_modified_on` = now, `*_modified_by` = the login.
   *
   * As restore treats the other children (a price or reorder row whose godown was deleted since
   * comes back as it was), a revived row is NOT judged for what its input has become: an input
   * deleted, inactive or set to "No stock of its own" since is revived. The card save judges an
   * input only on a new pick, so a plain re-save passes and the card shows the row to change.
   * Two rules are kept on the recipe the restore leaves:
   *  - one level (Q10): an input given a recipe since (a pack's input, or a hamper as an input),
   *    or this item now taken by a live pack (or, not a pack itself, by a hamper) — 409 with the
   *    card save's code and params, `rule` RESTORE, and nothing is restored. The other item is
   *    the one to put right (this one cannot be edited while deleted), then restore again;
   *  - one input once, one bulk row per branch: a deleted row whose input (branch) already has a
   *    live row of this item — only an offline write lands one on a deleted item — stays
   *    deleted; the live row stands.
   */
  async reviveForItem(
    tx: Prisma.TransactionClient,
    itemId: string,
    deletedOn: Date,
  ): Promise<{ recipeRows: number; bulkRows: number }> {
    // The live rows (none, but for an offline write) and the rows deleted with the item.
    const [recipe, bulk] = await Promise.all([
      tx.itemRecipeInput.findMany({
        where: {
          iriItemId: itemId,
          OR: [{ iriIsDeleted: false }, { iriIsDeleted: true, iriModifiedOn: { gte: deletedOn } }],
        },
        orderBy: [{ iriLineNo: 'asc' }, { iriChoiceNo: 'asc' }, { iriCreatedOn: 'asc' }],
      }),
      tx.itemBulkGodown.findMany({
        where: {
          ibgItemId: itemId,
          OR: [{ ibgIsDeleted: false }, { ibgIsDeleted: true, ibgModifiedOn: { gte: deletedOn } }],
        },
      }),
    ]);
    const liveInputs = new Set(recipe.filter((r) => !r.iriIsDeleted).map((r) => r.iriInputItemId));
    const liveBranches = new Set(bulk.filter((b) => !b.ibgIsDeleted).map((b) => b.ibgBranchId));
    const recipeBack = recipe.filter((r) => r.iriIsDeleted && !liveInputs.has(r.iriInputItemId));
    const bulkBack = bulk.filter((b) => b.ibgIsDeleted && !liveBranches.has(b.ibgBranchId));

    if (recipeBack.length) {
      const facts = await this.gateway.items(tx, [
        itemId,
        ...recipeBack.map((r) => r.iriInputItemId),
      ]);
      const item = facts.get(itemId)!;
      const users = (await this.gateway.usersOf(tx, [itemId])).filter((u) => u.itemId !== itemId);
      const level =
        recipeBack
          .map((r) => inputLevelBreak(item, facts.get(r.iriInputItemId)))
          .find((b): b is LevelBreak => b !== null) ?? usersLevelBreak(item, users);
      if (level) {
        throwInventoryConflict<Detail & { rule: string }>('Item cannot be restored', [
          {
            field: 'recipe_inputs',
            code: level.code,
            message: `${level.message} Put that right first, then restore ${item.itemName}.`,
            params: level.params,
            rule: 'RESTORE',
          },
        ]);
      }
    }

    const now = new Date();
    const actor = resolveActor(null, this.requestContext.getUserId());
    const recipeRows = recipeBack.length
      ? (
          await tx.itemRecipeInput.updateMany({
            where: { iriId: { in: recipeBack.map((r) => r.iriId) }, iriIsDeleted: true },
            data: { iriIsDeleted: false, iriModifiedOn: now, iriModifiedBy: actor },
          })
        ).count
      : 0;
    const bulkRows = bulkBack.length
      ? (
          await tx.itemBulkGodown.updateMany({
            where: { ibgId: { in: bulkBack.map((b) => b.ibgId) }, ibgIsDeleted: true },
            data: { ibgIsDeleted: false, ibgModifiedOn: now, ibgModifiedBy: actor },
          })
        ).count
      : 0;
    return { recipeRows, bulkRows };
  }

  /**
   * Scrap fields (Q14, Q16) before the item row is written — ck_item_scrap_fields and
   * ck_item_scrap_of_not_self would otherwise answer a 500. `next` is the item as this save
   * leaves it.
   */
  assertScrapFields(next: {
    itemId: string | null;
    /** The item's name as this save leaves it (the {item} of ITEM_SCRAP_OF_SELF). */
    itemName?: string | null;
    isScrap: boolean;
    scrapRate: unknown;
    scrapOfItemId: string | null | undefined;
  }): void {
    const hasRate = next.scrapRate !== null && next.scrapRate !== undefined;
    if (!next.isScrap && (hasRate || !!next.scrapOfItemId)) {
      this.refuse(
        ItemRecipeErrorCode.SCRAP_FIELDS_WITHOUT_TICK,
        hasRate ? 'item_scrap_rate' : 'item_scrap_of_item_id',
        'item_scrap_rate and item_scrap_of_item_id are for an item ticked item_is_scrap; tick it or clear them.',
      );
    }
    if (
      next.itemId &&
      next.scrapOfItemId &&
      next.scrapOfItemId.toLowerCase() === next.itemId.toLowerCase()
    ) {
      this.refuse(
        ItemRecipeErrorCode.SCRAP_OF_SELF,
        'item_scrap_of_item_id',
        'item_scrap_of_item_id cannot be the item itself.',
        { item: next.itemName?.trim() || 'This item' },
      );
    }
  }

  private refuse(
    code: ItemRecipeErrorCode,
    field: string,
    message: string,
    params?: Record<string, string | number>,
  ): never {
    return throwUnprocessable<Detail>('Made from check', [
      { field, code, message, ...(params ? { params } : {}) },
    ]);
  }
}

function toCostLine(row: RecipeRowRecord, inputLineCostWot: Prisma.Decimal | null): RecipeCostLine {
  return {
    lineNo: row.lineNo,
    choiceNo: row.choiceNo,
    inputItemId: row.inputItemId,
    inputName: row.inputName,
    inputUnitName: row.inputBaseUnitName,
    qtyPer1: row.qty,
    lossPct: row.lossPct,
    inputLineCostWot,
  };
}

/** One break of the one-level rule (Q10): the code, the developer's message and the params. */
export interface LevelBreak {
  code: ItemRecipeErrorCode;
  message: string;
  params: Record<string, string>;
}

/**
 * Meat shop step 5: a made input that is not a pack and whose Stock policy is Normal has stock of
 * its own, so it is taken from the shelf and the chain ends there (BONELESS from CLEANED MEAT,
 * which was cleaned from LIVE BROILER).
 */
function endsChain(input: Pick<RecipeItemRecord, 'isPackOfInput' | 'stockPolicy'>): boolean {
  return !input.isPackOfInput && (input.stockPolicy ?? 'NORMAL') === 'NORMAL';
}

/**
 * Q10 on one recipe row: an input with a recipe of its own under a pack, or a hamper (a recipe
 * that is not a pack, and not Normal: endsChain) as an input. The card save (every row it leaves) and the restore (every
 * row it brings back) both judge it.
 */
export function inputLevelBreak(
  item: Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput' | 'recipeRowCount'>,
  input:
    | Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput' | 'recipeRowCount' | 'stockPolicy'>
    | undefined,
): LevelBreak | null {
  if (!input || input.recipeRowCount === 0) {
    return null;
  }
  if (item.isPackOfInput) {
    return {
      code: ItemRecipeErrorCode.PACK_INPUT_HAS_RECIPE,
      message: `${input.itemName} has a recipe of its own; a pack's input is bought, not made.`,
      params: { input: input.itemName },
    };
  }
  if (!input.isPackOfInput && !endsChain(input)) {
    return {
      code: ItemRecipeErrorCode.INPUT_IS_HAMPER,
      message: `${input.itemName} is made from several items (a hamper); an input may be a pack, never a hamper.`,
      params: { input: input.itemName },
    };
  }
  return null;
}

/**
 * Q10 on the live made items that take this item as an input, once it has a recipe: a pack's
 * input is bought (never made), and a hamper's input may be a pack or have stock of its own.
 */
export function usersLevelBreak(
  item: Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput' | 'stockPolicy'>,
  users: readonly RecipeUserRecord[],
): LevelBreak | null {
  const pack = users.find((u) => u.isPackOfInput);
  if (pack) {
    return {
      code: ItemRecipeErrorCode.USED_AS_PACK_INPUT,
      message: `${item.itemName} is the input of the pack ${pack.itemName}: a bulk cannot be made from something.`,
      params: { item: item.itemName, pack: pack.itemName },
    };
  }
  const hamper = users.find((u) => !u.isPackOfInput);
  if (hamper && !item.isPackOfInput && !endsChain(item)) {
    return {
      code: ItemRecipeErrorCode.IS_HAMPER_INPUT,
      message: `${item.itemName} goes into ${hamper.itemName}; with several inputs it would be a hamper inside a hamper.`,
      params: { item: item.itemName, hamper: hamper.itemName },
    };
  }
  return null;
}
