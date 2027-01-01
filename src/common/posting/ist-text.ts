const IST_MS = 330 * 60_000;

/** An instant as the IST day it falls on, 'DD-MM-YYYY' ('' for none): the {date} of a message. */
export function istDayText(at: Date | null | undefined): string {
  return at ? dayText(new Date(at.getTime() + IST_MS).toISOString()) : '';
}

/** 'YYYY-MM-DD…' → 'DD-MM-YYYY'. */
export function dayText(isoDay: string): string {
  return `${isoDay.slice(8, 10)}-${isoDay.slice(5, 7)}-${isoDay.slice(0, 4)}`;
}

/** Today in IST, 'YYYY-MM-DD'. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);
}
