import type { BrSheetLine } from './bill-read.sheet';
import { BRS } from './bill-read.sheet';
import type { BrCheck } from './bill-read.types';

/**
 * Read bill from Excel: which of our items a line of a sheet is, by what stands in it exactly (plan-purchase-excel-2026-12-28, 8.5).
 * Pure: the service reads the items of all lines first, one query for each kind of key.
 *   supplier's file   barcode → the supplier's item code → remembered name → our item with exactly this name (for a look)
 *   our template      our item code → barcode → our item with exactly this name → remembered name
 * A supplier's code is never compared with our own codes. Two keys of different items = for a look, never a silent choice.
 */
export const BRM = {
  /** Taken because its name is exactly that of one of our items. */
  ITEM_SAME_NAME: 'BR_ITEM_SAME_NAME',
  /** The item code, the barcode and the name of the line are not the same item. */
  ITEM_KEYS_DIFFER: 'BR_ITEM_KEYS_DIFFER',
} as const;

export type BrSheetHow = 'BARCODE' | 'CODE' | 'ITEM_CODE' | 'LEARNED' | 'NAME';
export type BrKeyItems = Map<string, Set<string>>;
/** The items by barcode (as printed), by code (upper case: the supplier's codes, in our template our own) and by exact name (lower case). */
export interface BrSheetItems { barcode: BrKeyItems; code: BrKeyItems; name: BrKeyItems }
export interface BrSheetMatchOptions { template: boolean; csv: boolean }

type Key = keyof BrSheetItems;
const WORD: Record<Key, string> = { barcode: 'barcode', code: 'item code', name: 'name' };

export const keyText = (line: Pick<BrSheetLine, 'cells'>, key: Key): string | null => {
  const v = line.cells[key]?.value;
  const t = typeof v === 'string' ? v.trim() : '';
  return !t ? null : key === 'code' ? t.toUpperCase() : key === 'name' ? t.toLowerCase() : t;
};

/** The longest barcode zeros are put in front for (EAN-13). */
const FULL = 13;
/** A number cell (and any cell of a .csv, which has no kinds) may have lost the zeros in front of a barcode or code: the texts it may have been. */
export function withZeros(line: Pick<BrSheetLine, 'cells'>, key: 'barcode' | 'code', csv: boolean): string[] {
  const t = keyText(line, key);
  if (!t || !(csv || line.cells[key]?.num) || !/^\d+$/.test(t)) return [];
  return Array.from({ length: Math.max(0, FULL - t.length) }, (_, i) => t.padStart(t.length + i + 1, '0'));
}

/** The item of a line, or null. `look` = it must be looked at. What is doubtful goes to `checks`; a barcode or code found with zeros in front gets them. */
export function itemOfSheetLine(line: BrSheetLine, items: BrSheetItems, learnt: string | null, opts: BrSheetMatchOptions, checks: BrCheck[]): { itemId: string; how: BrSheetHow; look: boolean } | null {
  const say = (code: string, cells: string[], message: string) => checks.push({ code, level: 'LOOK', lineNo: line.lineNo, cells, message: `Line ${line.lineNo}: ${message}` });
  const find = (key: Key): { ids: Set<string>; zeros?: string } | null => {
    const t = keyText(line, key);
    if (!t) return null;
    const ids = items[key].get(t);
    if (ids?.size) return { ids };
    if (key === 'name') return null;
    const longer = withZeros(line, key, opts.csv).filter((z) => items[key].get(z)?.size);
    return longer.length ? { ids: new Set(longer.flatMap((z) => [...items[key].get(z)!])), zeros: longer[0] } : null;
  };
  const found = { barcode: find('barcode'), code: find('code'), name: find('name') };
  // in our own template a code or barcode that none of our items has is a slip, whatever the item is taken by
  const nobodys = (by?: Key): boolean => {
    const slips = opts.template ? (['code', 'barcode'] as const).filter((k) => k !== by && keyText(line, k) && !found[k]) : [];
    if (slips.length) say(BRM.ITEM_KEYS_DIFFER, ['name'], `none of our items has the ${slips.map((k) => `${WORD[k]} ${String(line.cells[k]?.value)}`).join(' or the ')}. It is taken by its ${by ? WORD[by] : 'remembered name'}. Check the item.`);
    return slips.length > 0;
  };
  const steps: (Key | 'learnt')[] = opts.template ? ['code', 'barcode', 'name', 'learnt'] : ['barcode', 'code', 'learnt', 'name'];
  for (const key of steps) {
    if (key === 'learnt') { if (learnt) return { itemId: learnt, how: 'LEARNED', look: nobodys() }; continue; }
    const hit = found[key];
    if (!hit) continue;
    if (hit.ids.size > 1) { say('BR_ITEM_AMBIGUOUS', ['name'], `${WORD[key]} ${String(line.cells[key]?.value)} is on ${hit.ids.size} of our items. Pick the item.`); continue; }
    const itemId = [...hit.ids][0];
    let look = false;
    const cell = line.cells[key];
    if (hit.zeros && cell) {
      const more = hit.zeros.length - String(cell.value).trim().length;
      checks.push({ code: BRS.ZERO_ADDED, level: 'LOOK', lineNo: line.lineNo, cells: [key], message: `${cell.at ?? `Line ${line.lineNo}`}: ${more === 1 ? 'a 0 was' : `${more} zeros were`} put in front of ${String(cell.value)}. Check it.` });
      cell.value = hit.zeros; cell.state = 'LOOK'; look = true;
    }
    // another key of the line that names another item; a name remembered for this very item is no doubt
    const others = (['barcode', 'code', 'name'] as const).filter((k) => k !== key && found[k] && !found[k].ids.has(itemId) && !(k === 'name' && learnt === itemId));
    if (others.length) {
      look = true;
      say(BRM.ITEM_KEYS_DIFFER, ['name'], `the ${[key, ...others].map((k) => WORD[k]).join(' and the ')} are not the same item. It is taken by its ${WORD[key]}. Check the item.`);
    } else if (nobodys(key)) look = true;
    else if (key === 'name' && !opts.template) {
      look = true;
      say(BRM.ITEM_SAME_NAME, ['name'], 'taken by its name, which is the same as our item name. Check the item.');
    }
    return { itemId, how: key === 'barcode' ? 'BARCODE' : key === 'name' ? 'NAME' : opts.template ? 'ITEM_CODE' : 'CODE', look };
  }
  return null;
}
