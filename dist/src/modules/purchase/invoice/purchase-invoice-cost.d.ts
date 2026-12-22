import { Prisma } from '@prisma/client';
import { type CalcIn, type CalcLineIn, type CalcOut } from '../common/purchase-calc';
export type SupplierTaxMode = 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';
export declare function gstBillState(taxMode: SupplierTaxMode, sent: boolean | null | undefined, fromSisterSale: boolean, stored?: boolean | null): {
    gstBill: boolean;
    locked: 'SUPPLIER' | 'SISTER_SALE' | null;
    refuse: boolean;
};
export declare function costWotUnitOf(landedPerBase: Prisma.Decimal, factor: Prisma.Decimal.Value): Prisma.Decimal;
export declare function piecesOf(billedQty: Prisma.Decimal.Value, receivedQty: Prisma.Decimal.Value | null | undefined, damagedQty: Prisma.Decimal.Value | null | undefined, freeQty: Prisma.Decimal.Value | null | undefined): Prisma.Decimal;
export declare function cessShareOf(cessPerUnit: Prisma.Decimal.Value | null | undefined, billedQty: Prisma.Decimal.Value, pieces: Prisma.Decimal.Value): Prisma.Decimal;
export declare function costInclRaw(wotUnit: Prisma.Decimal, gstPct: Prisma.Decimal.Value, cessPct: Prisma.Decimal.Value, cessShare: Prisma.Decimal.Value, itcClass: string | null): Prisma.Decimal;
export declare function costInclOf(wotUnit: Prisma.Decimal, gstPct: Prisma.Decimal.Value, cessPct: Prisma.Decimal.Value, cessShare: Prisma.Decimal.Value, itcClass: string | null): Prisma.Decimal;
export declare function chargeShareOf(args: {
    shown: Prisma.Decimal.Value;
    netGross: Prisma.Decimal.Value;
    gstPct: Prisma.Decimal.Value;
    cessPct: Prisma.Decimal.Value;
    cessPerUnit: Prisma.Decimal.Value;
    billedQty: Prisma.Decimal.Value;
    pieces: Prisma.Decimal.Value;
}): Prisma.Decimal;
export declare function rateFromCostIncl(args: {
    costIncl: Prisma.Decimal.Value;
    gstPct: Prisma.Decimal.Value;
    cessPct: Prisma.Decimal.Value;
    cessPerUnit: Prisma.Decimal.Value;
    billedQty: Prisma.Decimal.Value;
    receivedQty: Prisma.Decimal.Value | null | undefined;
    damagedQty: Prisma.Decimal.Value | null | undefined;
    freeQty: Prisma.Decimal.Value | null | undefined;
    discPct: Prisma.Decimal.Value | null | undefined;
    discPerQty: Prisma.Decimal.Value | null | undefined;
    discAmt?: Prisma.Decimal.Value | null;
    schPct: Prisma.Decimal.Value | null | undefined;
    schPerQty: Prisma.Decimal.Value | null | undefined;
    schAmt?: Prisma.Decimal.Value | null;
    extraDiscAmt?: Prisma.Decimal.Value | null;
    chargeShare?: Prisma.Decimal.Value | null;
}): Prisma.Decimal | null;
export interface TypedCostLine {
    costIncl?: number | null;
    rate: number;
    billedQty: number;
    receivedQty?: number | null;
    damagedQty?: number | null;
    freeQty?: number | null;
    discPct?: number | null;
    discPerQty?: number | null;
    discAmt?: number | null;
    schPct?: number | null;
    schPerQty?: number | null;
    schAmt?: number | null;
    extraDiscAmt?: number | null;
}
export declare function solveTypedCostIncl(calcIn: CalcIn, lines: TypedCostLine[], billTaxed: boolean, linesIn: () => CalcLineIn[]): CalcOut;
