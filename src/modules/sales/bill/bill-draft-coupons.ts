import { Prisma } from '@prisma/client';

/** A coupon on a bill as the screen and `sb_draft_coupons` hold it. */
export interface BillCouponRef {
  lcpCode: string;
  amount: number | null;
}

type CouponSent = { lcpCode: string; amount?: string | number | null };

/** The coupons a bill that is not posted yet holds. A bad value reads as none. */
export function readDraftCoupons(value: Prisma.JsonValue | null | undefined): BillCouponRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    const { lcpCode, amount } = raw as { lcpCode?: unknown; amount?: unknown };
    if (typeof lcpCode !== 'string' || lcpCode === '') return [];
    return [{ lcpCode, amount: typeof amount === 'number' ? amount : null }];
  });
}

/** A save that names its coupons names every coupon part too: a line without one has none, whatever it had before. */
export function fillCouponParts(dto: {
  sbCoupons?: readonly unknown[] | null;
  items?: { sbiCouponAmt?: string | number }[];
}): void {
  if (!dto.sbCoupons) return;
  for (const item of dto.items ?? []) item.sbiCouponAmt ??= 0;
}

/** What goes into the column: NULL when the bill has no coupon. */
export function toDraftCouponsJson(
  coupons: readonly CouponSent[],
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (coupons.length === 0) return Prisma.DbNull;
  return coupons.map((c) => ({
    lcpCode: c.lcpCode,
    amount: c.amount === undefined || c.amount === null ? null : Number(c.amount),
  }));
}
