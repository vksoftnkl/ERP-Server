/** Meat Day Report: fixed.menu_master id. The one place it is written. */
export const MEAT_DAY_MENU_ID = 327;
/** `MEAT_DAY_RIGHT_VIEW` / `_PRINT` / `_EXPORT` come from the shared rights helper. */
export const MEAT_DAY_CODE_PREFIX = 'MEAT_DAY';
/** The most days of one run, first and last included. */
export const MEAT_DAY_MAX_DAYS = 92;

/** Every refusal. Rights are 403, the others 422. Wording: prisma/seed/Error_Messages.json. */
export const MEAT_DAY_ERROR = {
  RIGHT_VIEW: 'MEAT_DAY_RIGHT_VIEW',
  RIGHT_PRINT: 'MEAT_DAY_RIGHT_PRINT',
  RIGHT_EXPORT: 'MEAT_DAY_RIGHT_EXPORT',
  RANGE_REVERSED: 'MEAT_DAY_RANGE_REVERSED',
  RANGE_TOO_LONG: 'MEAT_DAY_RANGE_TOO_LONG',
  NO_BIRD: 'MEAT_DAY_NO_BIRD',
  BRANCH_NOT_IN_COMPANY: 'MEAT_DAY_BRANCH_NOT_IN_COMPANY',
} as const;

export interface MeatDayItem {
  itemId: string;
  name: string;
}

export interface MeatDayOptions {
  company: { companyId: string; name: string | null };
  branch: { branchId: string; name: string | null };
  /** By name, without the ones made from another bird: they are inside that bird's report. Empty = nothing is set up as a live bird; Show then answers MEAT_DAY_NO_BIRD. */
  birds: MeatDayItem[];
  /** The branch's business day. */
  today: string;
  /** The day cut-off and the start of shift 2, 'HH:MM'. */
  dayStart: string;
  shift2Start: string;
  maxDays: number;
  defaults: { from: string; to: string; birdItemId: string | null };
  rights: { print: boolean; export: boolean };
}

/** Numbers of birds. `...Kg` = the same in kg, 3 decimals. short: plus = short, minus = over; null = not counted. */
export interface BirdCells {
  had: number;
  bought: number;
  sent: number;
  soldAlive: number;
  /** Moved to the cutting item by a Shop inward, less the ones brought back: still in the shop. Only when the bird has a second live item. */
  toCutting?: number;
  cleaned: number;
  dead: number;
  /** Signed: plus came in, minus went out. */
  other: number;
  shouldBe: number;
  counted: number | null;
  short: number | null;
  shouldBeKg: string;
  countedKg: string | null;
  shortKg: string | null;
  /** Rupees, 2 decimals. */
  shortValue: string | null;
}

/** Kg, 3 decimals. short: plus = short, minus = over; null = not counted. */
export interface MeatCells {
  had: string;
  cleaned: string;
  billed: string;
  challan: string;
  spoiled: string;
  /** Signed: plus came in, minus went out. */
  other: string;
  shouldBe: string;
  counted: string | null;
  short: string | null;
  /** short / (had + cleaned), 1 decimal. */
  shortPct: string | null;
  /** Rupees, 2 decimals. */
  shortValue: string | null;
}

export interface MeatDayLine {
  /** Business day. */
  date: string;
  shift: 1 | 2;
  startAt: string;
  endAt: string;
  /** The line starts at a count, not at the set time. */
  startsAtCount: boolean;
  /** The shift is still running: its figures are up to now. */
  open: boolean;
  /** Birds or meat were counted in this shift. */
  counted: boolean;
  /** Counted, but a godown or an item with stock was left out: that part is taken as "should be". */
  partCounted: boolean;
  birds: BirdCells;
  meat: MeatCells;
  /** Rupees, 2 decimals, birds and meat; plus = short. null = not counted. */
  shortValue: string | null;
  /** How many papers of this line were saved after its count. */
  lateEntries: number;
}

export interface MeatDayTotals {
  days: number;
  shifts: number;
  shiftsCounted: number;
  birds: { bought: number; sent: number; soldAlive: number; toCutting?: number; cleaned: number; dead: number; other: number; short: number | null; shortKg: string | null };
  meat: { cleaned: string; billed: string; challan: string; spoiled: string; other: string; short: string | null };
  shortValue: string | null;
  /** Kg of meat from 100 kg of birds, 1 decimal; null = nothing cleaned. */
  yieldKgPer100: string | null;
  /** The same of the period's test averages only, all of them added by kg. Absent = no test. One day: `test.pct` of /line. */
  testKgPer100?: string;
  lateEntries: number;
}

export interface MeatDayPayload {
  company: { companyId: string; name: string | null };
  branch: { branchId: string; name: string | null };
  from: string;
  to: string;
  dayStart: string;
  shift2Start: string;
  bird: MeatDayItem;
  /** The live items made from it (BROILER CUTTING). Absent = none. */
  cutting?: MeatDayItem[];
  meats: MeatDayItem[];
  lines: MeatDayLine[];
  totals: MeatDayTotals;
  asOf: string;
  rights: { print: boolean; export: boolean };
}

export interface MeatDayOther {
  what: string;
  birds: number | null;
  kg: string;
}

/** One live item of a line. `toCutting` leaves it, `fromStore` comes in; `back` = brought back, plus in the store and minus in cutting. */
export interface MeatDayPlace {
  itemId: string;
  item: string;
  place: 'STORE' | 'CUTTING';
  had: number;
  bought: number;
  sent: number;
  soldAlive: number;
  toCutting: number;
  back: number;
  fromStore: number;
  cleaned: number;
  dead: number;
  other: number;
  shouldBe: number;
  counted: number | null;
  short: number | null;
  shouldBeKg: string;
  countedKg: string | null;
  shortKg: string | null;
}

/** The kg on the scale at the Shop inwards of a line: what was TAKEN. averageKg / diffKg null = an inward without a receipt before it. */
export interface MeatDayScale {
  birds: number;
  kg: string;
  averageKg: string | null;
  diffKg: string | null;
  /** The same of the birds brought back to the store, plus figures. Absent = none. */
  back?: Omit<MeatDayScale, 'back'>;
}

/** The test average of the line's business day, beside its other cleanings: kg of meat from 100 kg of birds. */
export interface MeatDayTest {
  date: string;
  tests: number;
  birds: number;
  liveKg: string;
  meatKg: string;
  pct: string | null;
  /** The day without its tests; null = nothing else was cleaned. */
  othersPct: string | null;
  /** others - test: minus = the day gave less meat than the test. */
  diffPct: string | null;
}

export interface MeatDayLineDetail extends MeatDayLine {
  challans: Array<{ party: string; kg: string }>;
  countedBy: string[];
  /** Oldest first. */
  countRefnos: string[];
  /** How many counts were saved for the shift. The last one of each item is the one used. */
  counts: number;
  yieldKgPer100: string | null;
  /** What "other" is made of. */
  birdsOther: MeatDayOther[];
  meatOther: MeatDayOther[];
  /** Customers' goods billed but still on the shelf at the count: already taken off "counted". */
  undelivered: { birdsKg: string; meatKg: string };
  /** Left out of the count although stock should be there. */
  notCounted: Array<{ itemId: string; item: string; godown: string; kg: string }>;
  late: Array<{ refno: string; savedAt: string }>;
  /** Store first, then cutting. Both keys only when the bird has a second live item. */
  places?: MeatDayPlace[];
  scale?: MeatDayScale | null;
  /** On both lines of the day. Absent = no test that day. */
  test?: MeatDayTest;
  /**
   * Counts dated on another day than the one they were taken on: on the lines of the day they are dated (they are NOT counted
   * there) and on the line `date` / `shift` they do count in.
   */
  otherDayCounts: Array<{ refno: string; docDate: string; takenAt: string; date: string; shift: 1 | 2 }>;
}

export interface MeatDayLinePayload {
  bird: MeatDayItem;
  asOf: string;
  /** null = the shift has not started yet. */
  line: MeatDayLineDetail | null;
}

export interface MeatDayExport extends MeatDayPayload {
  printedAs: string;
  totalRows: number;
}
