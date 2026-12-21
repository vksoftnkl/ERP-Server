import { Prisma } from '@prisma/client';
import type { SaveItemQtyPriceDto } from '../items-qty-price-master/dto/save-item-qty-price.dto';
import { dayOfInput, type QtySlab, type SlabCard } from '../items-qty-price-master/qty-slab.rules';
import {
  belowCostSeverity,
  cardProblems,
  cardRowOf,
  judgeSlabs,
  pricesAfter,
  sameCost,
  sameKey,
  sameSlabFigures,
  scheduledFromOf,
  slabAfterSave,
  slabBasisMoved,
  slabProblemField,
  slabProblems,
  slabsJudgedNow,
  slabsToJudge,
  storedCardRowOf,
  unitCardAfter,
  type CardPriceRecord,
  type SentCardRow,
  type StoredCardRow,
  type StoredSlab,
} from './item-qty-rates.rules';

const d = (value: string | number) => new Prisma.Decimal(String(value));
const COMPANY = 'c0000000-0000-7000-8000-000000000001';
const BRANCH = 'b0000000-0000-7000-8000-000000000001';
const OTHER = 'b0000000-0000-7000-8000-000000000009';
const BOX = 'u0000000-0000-7000-8000-0000000000b0';
const PC = 'u0000000-0000-7000-8000-0000000000c0';
const TODAY = '2026-11-06';
const caller = { companyId: COMPANY, branchId: BRANCH };
const ctx = {
  activeLevels: [1, 2],
  levelNames: new Map([
    [1, 'Whole Sale'],
    [2, 'Retail'],
  ]),
};

const priceRow = (overrides: Partial<CardPriceRecord> = {}): CardPriceRecord => ({
  ipmId: 'IPM-H',
  ipmUcUnitId: BOX,
  ipmCompanyId: COMPANY,
  ipmBranchId: BRANCH,
  ipmKeyMrp: d(-1),
  ipmKeySp: d(-1),
  ipmEffectiveFrom: new Date('1900-01-01T00:00:00Z'),
  ipmEffectiveTo: new Date('9999-12-31T00:00:00Z'),
  ipmIsDeleted: false,
  ipmCostPrice: d(3270),
  ipmCostWot: d('2771.186441'),
  ipmMaxPrice: d(4600),
  ipmMinPrice: d(3300),
  ipmProfitType: 'By Rs',
  ipmRoundOff: d(1),
  ipmSalesPriceA: d(3600),
  ipmSalesPriceB: d(3760),
  ipmSalesPriceC: d(0),
  ipmSalesPriceD: d(0),
  ...overrides,
});

const stored = (overrides: Partial<StoredCardRow> = {}): StoredCardRow => ({
  ...storedCardRowOf(priceRow()),
  ...overrides,
});

const sentRow = (overrides: Partial<SentCardRow> = {}): SentCardRow => ({
  index: 0,
  lineNo: 1,
  uomId: BOX,
  unitName: 'BOX',
  key: { mrp: null, salePrice: null },
  levels: [],
  costPrice: null,
  maxPrice: null,
  minPrice: null,
  profitType: null,
  stored: stored(),
  ownStored: true,
  ...overrides,
});

const qtySlab = (overrides: Partial<QtySlab> = {}): QtySlab => ({
  iqpId: 'S1',
  companyId: COMPANY,
  branchId: BRANCH,
  partyId: null,
  priceLevel: null,
  fromQty: d(10),
  toQty: null,
  priceMode: 'F',
  discPct: null,
  flatOff: null,
  price: d(3400),
  isTaxIncl: true,
  effectiveFrom: '2026-11-01',
  effectiveTo: null,
  isActive: true,
  modifiedOn: null,
  ...overrides,
});

describe('item-qty-rates.rules', () => {
  describe('cardRowOf', () => {
    it('stands on the headline in force today here, the branch row before the chain row', () => {
      const rows = [
        priceRow({ ipmId: 'CHAIN', ipmBranchId: null }),
        priceRow({ ipmId: 'BRANCH' }),
        priceRow({ ipmId: 'BUCKET', ipmKeyMrp: d(40), ipmSalesPriceA: d(38) }),
      ];
      expect(cardRowOf(rows, TODAY, caller)?.row.ipmId).toBe('BRANCH');
    });

    it('with no headline, stands on the dearest-MRP bucket', () => {
      const rows = [
        priceRow({ ipmId: 'M40', ipmKeyMrp: d(40) }),
        priceRow({ ipmId: 'M55', ipmKeyMrp: d(55) }),
      ];
      const answer = cardRowOf(rows, TODAY, caller);
      expect(answer?.row.ipmId).toBe('M55');
      expect(answer?.key).toEqual({ mrp: 55, salePrice: null });
      expect(cardRowOf([], TODAY, caller)).toBeNull();
    });
  });

  describe('scheduledFromOf', () => {
    it('is the first later day a row takes over, else null', () => {
      const today = priceRow({ ipmId: 'NOW', ipmEffectiveTo: new Date('2026-11-30T00:00:00Z') });
      const later = priceRow({
        ipmId: 'LATER',
        ipmEffectiveFrom: new Date('2026-12-01T00:00:00Z'),
      });
      // a later CHAIN row is shadowed by the branch row, so it does not take over
      const shadowed = priceRow({
        ipmId: 'SHADOW',
        ipmBranchId: null,
        ipmEffectiveFrom: new Date('2026-11-20T00:00:00Z'),
      });
      expect(
        scheduledFromOf([today, later, shadowed], { mrp: null, salePrice: null }, TODAY, caller),
      ).toBe('2026-12-01');
      expect(
        scheduledFromOf([priceRow()], { mrp: null, salePrice: null }, TODAY, caller),
      ).toBeNull();
    });
  });

  describe('pricesAfter', () => {
    it('takes the sent level over the stored one, the stored one for a level not sent', () => {
      const prices = pricesAfter({ levels: [{ level: 2, price: d(3921) }], stored: stored() });
      expect(prices.map((p) => p.toFixed())).toEqual(['3600', '3921', '0', '0']);
      expect(
        pricesAfter({ levels: [{ level: 1, price: d(5) }], stored: null }).map((p) => p.toFixed()),
      ).toEqual(['5', '0', '0', '0']);
    });
  });

  describe('cardProblems (§4.2 3.3 / 3.4)', () => {
    it('refuses a headline price above its MRP after the save — the typed MRP first', () => {
      const typed = cardProblems(
        [sentRow({ maxPrice: d(3700), levels: [{ level: 1, price: d(3757) }] })],
        ctx,
      );
      expect(typed).toEqual([
        expect.objectContaining({
          code: 'ITEM_QTY_PRICE_ABOVE_MRP',
          severity: 'REFUSE',
          level: 1,
          price: 3757,
        }),
        expect.objectContaining({ code: 'ITEM_QTY_PRICE_ABOVE_MRP', level: 2, price: 3760 }),
      ]);
      expect(typed[0].field).toBe('rates.rows.0.levels');
      // the stored MRP when none is typed; MRP 0 = none
      expect(cardProblems([sentRow({ levels: [{ level: 1, price: d(4700) }] })], ctx)).toHaveLength(
        1,
      );
      expect(
        cardProblems(
          [sentRow({ stored: stored({ maxPrice: d(0) }), levels: [{ level: 1, price: d(9999) }] })],
          ctx,
        ),
      ).toEqual([]);
    });

    it('judges a sale-price bucket row against its own MRP too (2026-12-21: the item card types one there)', () => {
      const typed = cardProblems(
        [
          sentRow({
            key: { mrp: null, salePrice: 350 },
            maxPrice: d(3700),
            levels: [{ level: 1, price: d(3757) }],
          }),
        ],
        ctx,
      );
      expect(typed.map((p) => [p.code, p.level])).toEqual([
        ['ITEM_QTY_PRICE_ABOVE_MRP', 1],
        ['ITEM_QTY_PRICE_ABOVE_MRP', 2],
      ]);
    });

    it('skips the MRP ceiling under inventory.skip_mrp, as the item card (2026-12-21)', () => {
      const rows = [sentRow({ maxPrice: d(3700), levels: [{ level: 1, price: d(3757) }] })];
      expect(cardProblems(rows, { ...ctx, skipMrp: true })).toEqual([]);
      expect(cardProblems(rows, { ...ctx, skipMrp: false })).toHaveLength(2);
    });

    it('does not judge an MRP bucket row against a typed MRP (its MRP is the bucket key)', () => {
      expect(
        cardProblems(
          [
            sentRow({
              key: { mrp: 40, salePrice: null },
              maxPrice: d(1),
              levels: [{ level: 1, price: d(38) }],
            }),
          ],
          ctx,
        ),
      ).toEqual([]);
    });

    it('asks when a By User unit changed cost but kept every active price', () => {
      const byUser = stored({ profitType: 'By User' });
      const asked = cardProblems([sentRow({ stored: byUser, costPrice: d(3430) })], ctx);
      expect(asked).toEqual([
        expect.objectContaining({
          code: 'ITEM_QTY_PRICE_BY_USER_PRICES_KEPT',
          severity: 'ASK',
          cost: 3430,
        }),
      ]);
      // a new price, the same cost, or a rule that is not By User: no question
      expect(
        cardProblems(
          [sentRow({ stored: byUser, costPrice: d(3430), levels: [{ level: 1, price: d(3700) }] })],
          ctx,
        ),
      ).toEqual([]);
      expect(cardProblems([sentRow({ stored: byUser, costPrice: d(3270) })], ctx)).toEqual([]);
      expect(cardProblems([sentRow({ costPrice: d(3430) })], ctx)).toEqual([]);
      // a key with no row of its own (the main row answers for it, S8): no cost of its own changed
      expect(
        cardProblems(
          [sentRow({ key: { mrp: 40, salePrice: null }, stored: byUser, ownStored: false, costPrice: d(3430) })],
          ctx,
        ),
      ).toEqual([]);
      // the Rule sent decides, not the stored one
      expect(
        cardProblems([sentRow({ costPrice: d(3430), profitType: 'By User' })], ctx),
      ).toHaveLength(1);
    });
  });

  describe('unitCardAfter', () => {
    const base = {
      key: { mrp: null, salePrice: null },
      stockCost: d(311) as Prisma.Decimal | null,
      skipMrp: false,
      inclTax: true,
      taxPerc: d(18),
    };
    it("judges a slab's cost as the card rows (rule A3): the higher of the row's cost and the stock cost", () => {
      // the row's own cost above the stock cost: the row's — typed, else stored
      expect(unitCardAfter({ ...base, stored: stored(), sent: null }).cost.toFixed()).toBe('3270');
      expect(
        unitCardAfter({
          ...base,
          stored: stored(),
          sent: sentRow({ costPrice: d(3430) }),
        }).cost.toFixed(),
      ).toBe('3430');
      // the stock cost above the row's: the stock cost (a typed cost below the stock is judged on stock)
      expect(
        unitCardAfter({ ...base, stockCost: d(3500), stored: stored(), sent: null }).cost.toFixed(),
      ).toBe('3500');
      expect(
        unitCardAfter({
          ...base,
          stockCost: d(3500),
          stored: stored(),
          sent: sentRow({ costPrice: d(10) }),
        }).cost.toFixed(),
      ).toBe('3500');
      // no row: the stock cost; neither: 0 (not known)
      expect(unitCardAfter({ ...base, stored: null, sent: null }).cost.toFixed()).toBe('311');
      expect(
        unitCardAfter({ ...base, stockCost: null, stored: null, sent: null }).cost.toFixed(),
      ).toBe('0');
    });

    it("costs a bucket card the same way: its row's own cost against its MRP's stock cost", () => {
      const bucketKey = { mrp: 40, salePrice: null };
      expect(
        unitCardAfter({ ...base, key: bucketKey, stored: stored(), sent: null }).cost.toFixed(),
      ).toBe('3270');
      expect(
        unitCardAfter({ ...base, key: bucketKey, stored: null, sent: null }).cost.toFixed(),
      ).toBe('311');
      // an MRP with no lot (U2): no stock cost — the row's own cost alone
      expect(
        unitCardAfter({ ...base, key: bucketKey, stockCost: null, stored: stored(), sent: null })
          .cost.toFixed(),
      ).toBe('3270');
    });

    it("drops a row's own MRP under inventory.skip_mrp; an MRP bucket's MRP still binds", () => {
      expect(
        unitCardAfter({ ...base, skipMrp: true, stored: stored(), sent: sentRow({ maxPrice: d(4800) }) })
          .mrp.toFixed(),
      ).toBe('0');
      expect(
        unitCardAfter({
          ...base,
          skipMrp: true,
          key: { mrp: 40, salePrice: null },
          stored: stored(),
          sent: null,
        }).mrp.toFixed(),
      ).toBe('40');
    });

    it('takes the MRP from the bucket key, else typed, else stored; Min sent else stored', () => {
      const card = unitCardAfter({
        ...base,
        stored: stored(),
        sent: sentRow({ maxPrice: d(4800), minPrice: d(3350) }),
      });
      expect([card.mrp.toFixed(), card.min.toFixed(), card.hasPriceRow]).toEqual([
        '4800',
        '3350',
        true,
      ]);
      const bucket = unitCardAfter({
        ...base,
        key: { mrp: 40, salePrice: null },
        stored: stored(),
        sent: null,
      });
      expect(bucket.mrp.toFixed()).toBe('40');
      expect(unitCardAfter({ ...base, stored: null, sent: null }).hasPriceRow).toBe(false);
    });
  });

  describe('slabAfterSave', () => {
    const dto = (overrides: Partial<SaveItemQtyPriceDto> = {}) =>
      ({
        iqp_item_id: 'ITEM',
        iqp_item_unit_id: PC,
        iqp_effective_from: '2026-11-06',
        ...overrides,
      }) as SaveItemQtyPriceDto;

    it('keeps the stored value of every field an update leaves out', () => {
      const old: StoredSlab = { uomId: PC, slab: qtySlab({ iqpId: 'S1', priceLevel: 2 }) };
      const after = slabAfterSave(dto({ iqp_id: 'S1', iqp_price: 3350 }), old);
      expect(after.slab.price?.toFixed()).toBe('3350');
      expect(after.slab).toMatchObject({
        priceLevel: 2,
        branchId: BRANCH,
        priceMode: 'F',
        effectiveFrom: '2026-11-06',
      });
      // an explicit null clears
      expect(
        slabAfterSave(dto({ iqp_id: 'S1', iqp_price_level: null }), old).slab.priceLevel,
      ).toBeNull();
    });

    it("gives a new slab the writer's defaults", () => {
      const after = slabAfterSave(dto({ iqp_disc_pct: 2 }), null);
      expect(after.slab).toMatchObject({
        priceMode: 'P',
        isTaxIncl: false,
        isActive: true,
        companyId: null,
      });
      expect(after.slab.fromQty.toFixed()).toBe('0');
    });

    it('review R5: a sent date is the day the writer stores (one parse), not its first ten characters', () => {
      expect(dayOfInput('2026-12-03')).toBe('2026-12-03');
      expect(dayOfInput('2026-12-03T23:00:00-10:00')).toBe('2026-12-04');
      expect(dayOfInput('2026-12-03T00:30:00+05:30')).toBe('2026-12-02');
      expect(dayOfInput('not a date')).toBe('not a date');
      const after = slabAfterSave(
        dto({ iqp_effective_from: '2026-12-03T23:00:00-10:00', iqp_effective_to: '2026-12-31T20:00:00-05:00' }),
        null,
      );
      expect([after.slab.effectiveFrom, after.slab.effectiveTo]).toEqual(['2026-12-04', '2027-01-01']);
      // so a slab sent with the stored day in another zone's clock is a change only when the day moves
      const old: StoredSlab = { uomId: PC, slab: qtySlab({ iqpId: 'S1', effectiveFrom: '2026-12-04' }) };
      const same = slabAfterSave(dto({ iqp_id: 'S1', iqp_effective_from: '2026-12-03T23:00:00-10:00' }), old);
      expect(sameSlabFigures(same, old)).toBe(true);
      const moved = slabAfterSave(dto({ iqp_id: 'S1', iqp_effective_from: '2026-12-04T23:00:00-10:00' }), old);
      expect(sameSlabFigures(moved, old)).toBe(false);
    });
  });

  describe('slabsToJudge (C7)', () => {
    const storedSlabs: StoredSlab[] = [
      { uomId: BOX, slab: qtySlab({ iqpId: 'KEEP' }) },
      { uomId: BOX, slab: qtySlab({ iqpId: 'GONE' }) },
      { uomId: BOX, slab: qtySlab({ iqpId: 'ENDED', effectiveTo: '2026-11-05' }) },
      { uomId: BOX, slab: qtySlab({ iqpId: 'OFF', isActive: false }) },
      { uomId: BOX, slab: qtySlab({ iqpId: 'ELSEWHERE', branchId: OTHER }) },
      { uomId: BOX, slab: qtySlab({ iqpId: 'EDITED' }) },
    ];
    it('is stored + sent − deleted, active, in force today or later, visible here', () => {
      const judged = slabsToJudge({
        stored: storedSlabs,
        sent: [
          {
            iqp_id: 'EDITED',
            iqp_item_id: 'I',
            iqp_item_unit_id: BOX,
            iqp_effective_from: '2026-11-01',
            iqp_price: 3000,
          },
          {
            iqp_item_id: 'I',
            iqp_item_unit_id: PC,
            iqp_effective_from: '2026-11-06',
            iqp_branch_id: BRANCH,
            iqp_price_mode: 'F',
            iqp_price: 800,
          },
        ] as SaveItemQtyPriceDto[],
        deleteIds: ['GONE'],
        companyId: COMPANY,
        branchId: BRANCH,
        today: TODAY,
      });
      expect(judged.map((j) => [j.iqpId, j.slabIndex])).toEqual([
        ['KEEP', null],
        ['EDITED', 0],
        [null, 1],
      ]);
      expect(judged[1].slab.price?.toFixed()).toBe('3000');
    });

    it('matches ids in any case: a sent / deleted uuid in capitals is the stored slab', () => {
      const id = 'a0000000-0000-7000-8000-0000000000ef';
      const judged = slabsToJudge({
        stored: [
          { uomId: BOX, slab: qtySlab({ iqpId: id }) },
          { uomId: BOX, slab: qtySlab({ iqpId: 'b0000000-0000-7000-8000-0000000000ee' }) },
        ],
        sent: [
          {
            iqp_id: id.toUpperCase(),
            iqp_item_id: 'I',
            iqp_item_unit_id: BOX,
            iqp_effective_from: '2026-11-01',
            iqp_price: 3000,
          },
        ] as SaveItemQtyPriceDto[],
        deleteIds: ['B0000000-0000-7000-8000-0000000000EE'],
        companyId: COMPANY.toUpperCase(),
        branchId: BRANCH.toUpperCase(),
        today: TODAY,
      });
      // the stored row is replaced by the sent one (not judged twice), the deleted one is gone
      expect(judged.map((j) => [j.iqpId, j.slabIndex])).toEqual([[id.toUpperCase(), 0]]);
      // the edit keeps the stored scope (company / branch) and is judged here
      expect(judged[0].slab).toMatchObject({ companyId: COMPANY, branchId: BRANCH });
      expect(judged[0].slab.price?.toFixed()).toBe('3000');
    });
  });

  // Test fixes S1 (owner Q8 "judge only changed", 2026-12-03).
  describe('S1 — sameSlabFigures / slabBasisMoved / slabsJudgedNow', () => {
    const card = (overrides: Partial<SlabCard> = {}): SlabCard => ({
      prices: [d(3600), d(3760), d(0), d(0)],
      hasPriceRow: true,
      cost: d(3270),
      mrp: d(4600),
      min: d(0),
      basis: { inclTax: true, taxPerc: d(18) },
      ...overrides,
    });
    const at = (slab: Partial<QtySlab>, uomId = BOX): StoredSlab => ({ uomId, slab: qtySlab(slab) });

    it('sameSlabFigures: ids and audit aside, any figure, scope, date or flag is a change', () => {
      const a = at({ iqpId: 'A', modifiedOn: '2026-11-01T00:00:00Z' });
      expect(sameSlabFigures(a, at({ iqpId: 'a', companyId: COMPANY.toUpperCase() }))).toBe(true);
      expect(sameSlabFigures(a, at({ price: d('3400.00') }))).toBe(true);
      expect(sameSlabFigures(a, at({ price: d('3400.01') }))).toBe(false);
      expect(sameSlabFigures(a, at({ toQty: d(50) }))).toBe(false);
      expect(sameSlabFigures(a, at({ effectiveTo: '2026-12-31' }))).toBe(false);
      expect(sameSlabFigures(a, at({ isActive: false }))).toBe(false);
      expect(sameSlabFigures(a, at({ branchId: null }))).toBe(false);
      expect(sameSlabFigures(a, at({}, PC))).toBe(false);
    });

    it('slabBasisMoved: cost / MRP / Min / a new price row move every slab of the unit', () => {
      const slab = qtySlab({ priceMode: 'P', discPct: d(10), price: null, priceLevel: 1 });
      expect(slabBasisMoved(slab, card(), card(), [1, 2])).toBe(false);
      expect(slabBasisMoved(slab, card(), card({ cost: d(3300) }), [1, 2])).toBe(true);
      expect(slabBasisMoved(slab, card(), card({ mrp: d(4500) }), [1, 2])).toBe(true);
      expect(slabBasisMoved(slab, card(), card({ min: d(125) }), [1, 2])).toBe(true);
      expect(slabBasisMoved(slab, card({ hasPriceRow: false }), card(), [1, 2])).toBe(true);
    });

    it('slabBasisMoved: P / R move with the price of the levels they are judged at; F only when a level gains / loses its price', () => {
      const moved = card({ prices: [d(3650), d(3760), d(0), d(0)] });
      const pAtWs = qtySlab({ priceMode: 'P', discPct: d(10), price: null, priceLevel: 1 });
      const rAtRetail = qtySlab({ priceMode: 'R', flatOff: d(50), price: null, priceLevel: 2 });
      const rBlank = qtySlab({ priceMode: 'R', flatOff: d(50), price: null, priceLevel: null });
      expect(slabBasisMoved(pAtWs, card(), moved, [1, 2])).toBe(true);
      expect(slabBasisMoved(rAtRetail, card(), moved, [1, 2])).toBe(false);
      expect(slabBasisMoved(rBlank, card(), moved, [1, 2])).toBe(true);
      // an inactive level's price is no basis of a level-blank slab
      expect(
        slabBasisMoved(rBlank, card(), card({ prices: [d(3600), d(3760), d(99), d(0)] }), [1, 2]),
      ).toBe(false);
      const fixed = qtySlab({ priceLevel: null });
      expect(slabBasisMoved(fixed, card(), moved, [1, 2])).toBe(false);
      expect(
        slabBasisMoved(fixed, card({ prices: [d(3600), d(0), d(0), d(0)] }), card(), [1, 2]),
      ).toBe(true);
    });

    it('slabsJudgedNow keeps new and changed slabs, and an untouched one only when its card moves', () => {
      const stored: StoredSlab[] = [
        at({ iqpId: 'UNTOUCHED' }),
        at({ iqpId: 'SENT-SAME' }),
        at({ iqpId: 'SENT-CHANGED' }),
        at({ iqpId: 'OTHER-UNIT' }, PC),
      ];
      const entries = slabsToJudge({
        stored,
        sent: [
          { iqp_id: 'sent-same', iqp_item_id: 'I', iqp_item_unit_id: BOX, iqp_effective_from: '2026-11-01' },
          {
            iqp_id: 'SENT-CHANGED',
            iqp_item_id: 'I',
            iqp_item_unit_id: BOX,
            iqp_effective_from: '2026-11-01',
            iqp_price: 3300,
          },
          { iqp_item_id: 'I', iqp_item_unit_id: BOX, iqp_effective_from: '2026-11-06', iqp_price: 3500 },
        ] as SaveItemQtyPriceDto[],
        deleteIds: [],
        companyId: COMPANY,
        branchId: BRANCH,
        today: TODAY,
      });
      const ids = (cards: Map<string, { card: SlabCard; before: SlabCard }>) =>
        slabsJudgedNow(entries, { stored, cards, activeLevels: [1, 2] }).map(
          (e) => e.iqpId ?? `new:${e.slabIndex}`,
        );
      // nothing on the card moves: the changed and the new slab only
      expect(ids(new Map([[BOX, { card: card(), before: card() }]]))).toEqual([
        'SENT-CHANGED',
        'new:2',
      ]);
      // BOX's Min moves (QSP-E06): every BOX slab is judged again; PC's is not
      expect(ids(new Map([[BOX, { card: card({ min: d(3450) }), before: card() }]]))).toEqual([
        'UNTOUCHED',
        'sent-same',
        'SENT-CHANGED',
        'new:2',
      ]);
    });
  });

  describe('sameKey / sameCost (exact Decimals, no epsilon)', () => {
    it('sameKey is the same bucket only for the same figures', () => {
      expect(sameKey({ mrp: null, salePrice: null }, { mrp: null, salePrice: null })).toBe(true);
      expect(sameKey({ mrp: 99.5, salePrice: null }, { mrp: 99.5, salePrice: null })).toBe(true);
      expect(sameKey({ mrp: 0.1 + 0.2, salePrice: null }, { mrp: 0.3, salePrice: null })).toBe(
        false,
      );
      expect(sameKey({ mrp: 100, salePrice: null }, { mrp: 100.0000001, salePrice: null })).toBe(
        false,
      );
      expect(sameKey({ mrp: 100, salePrice: null }, { mrp: null, salePrice: null })).toBe(false);
    });

    it('sameCost: equal at 2 decimals half-up is unchanged (C-c)', () => {
      expect(sameCost(d('12.345678'), d('12.35'))).toBe(true);
      expect(sameCost(d('12.345678'), d('12.345678'))).toBe(true);
      expect(sameCost(d('12.344999'), d('12.35'))).toBe(false);
      expect(sameCost(d('3270'), d('3270.004'))).toBe(true);
      expect(sameCost(d('3270.01'), d('3270'))).toBe(false);
    });
  });

  describe('slabProblems', () => {
    it('refuses zero / MRP / Min, and words below cost by the policy', () => {
      const card = unitCardAfter({
        stored: stored(),
        sent: null,
        key: { mrp: null, salePrice: null },
        stockCost: null,
        skipMrp: false,
        inclTax: true,
        taxPerc: d(18),
      });
      const entries = [
        {
          slab: qtySlab({ iqpId: 'LOW', price: d(3300) }),
          uomId: BOX,
          slabIndex: null,
          iqpId: 'LOW',
        },
        { slab: qtySlab({ iqpId: '', price: d(3200) }), uomId: BOX, slabIndex: 2, iqpId: null },
      ];
      const judged = judgeSlabs(
        entries,
        new Map([[BOX, { card, unitName: 'BOX' }]]),
        [1, 2],
        card.basis,
      );
      const warn = slabProblems(judged, { ...ctx, policy: 'warning' });
      // Min 3300, cost 3270: 3300 each passes; 3200 each is under the Min at both active levels
      expect(warn.map((p) => [p.code, p.severity, p.level, p.field])).toEqual([
        ['ITEM_QTY_PRICE_BELOW_MIN', 'REFUSE', 1, 'slabs.2.iqp_price'],
        ['ITEM_QTY_PRICE_BELOW_MIN', 'REFUSE', 2, 'slabs.2.iqp_price'],
      ]);
      expect(warn[0].message).toBe(
        'Slab 3 · BOX 10 and more at Whole Sale: 3200.00 each is below the Min 3300.00.',
      );

      const cheap = judgeSlabs(
        [
          {
            slab: qtySlab({ priceLevel: 1, price: d(3301) }),
            uomId: BOX,
            slabIndex: null,
            iqpId: 'S9',
          },
        ],
        new Map([[BOX, { card: { ...card, cost: d(3400) }, unitName: 'BOX' }]]),
        [1, 2],
        card.basis,
      );
      expect(slabProblems(cheap, { ...ctx, policy: 'warning' })[0]).toMatchObject({
        code: 'ITEM_QTY_PRICE_BELOW_COST',
        severity: 'ASK',
        iqpId: 'S9',
        field: 'iqp_id',
        cost: 3400,
      });
      expect(slabProblems(cheap, { ...ctx, policy: 'restrict' })[0].severity).toBe('REFUSE');
      expect(slabProblems(cheap, { ...ctx, policy: 'allow' })[0].severity).toBe('INFO');
    });

    it('names a sent slab slabs.<i>.<the figure its mode prices by>, a stored one iqp_id (C-e)', () => {
      const at = (priceMode: string, slabIndex: number | null) =>
        slabProblemField({ slab: qtySlab({ priceMode }), slabIndex });
      expect([at('P', 0), at('R', 1), at('F', 2), at('p', 3), at('F', null)]).toEqual([
        'slabs.0.iqp_disc_pct',
        'slabs.1.iqp_flat_off',
        'slabs.2.iqp_price',
        'slabs.3.iqp_disc_pct',
        'iqp_id',
      ]);
    });

    it('belowCostSeverity maps the three policy values', () => {
      expect([
        belowCostSeverity('restrict'),
        belowCostSeverity('warning'),
        belowCostSeverity('allow'),
      ]).toEqual(['REFUSE', 'ASK', 'INFO']);
    });
  });
});
