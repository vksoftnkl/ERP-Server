import { Prisma } from '@prisma/client';
import type { SalesRefusal } from '../posting/types/posting.types';
import { type AutoRole, type CalcType, type WorkOutResult } from './bill-auto-charges';
import { type CarrySourceFact } from './bill-auto-charges.reader';
type Dec = Prisma.Decimal;
export interface RuleLine {
    lineNo: number;
    hasFreight: boolean;
    freightQty: Dec;
    freightAmt: Dec;
    loadQty: Dec;
    loadAmt: Dec;
    unloadQty: Dec;
    unloadAmt: Dec;
    chrgBeforeTax: Dec | null;
}
export interface RuleCharge {
    role: AutoRole | null;
    method: string | null;
    type: string | null;
    beforeTax: boolean;
    taxApl: boolean;
    taxCode: string | null;
    amount: Dec;
    srcCdId: string | null;
    carryBasis: string | null;
}
export interface RuleBill {
    stamped: boolean;
    calc: {
        freight: CalcType;
        loading: CalcType;
    };
    on: Record<AutoRole, boolean>;
    header: Record<AutoRole, Dec>;
    orderIds: ReadonlySet<string>;
    lines: RuleLine[];
    charges: RuleCharge[];
}
export declare const CHARGE_LABEL: Record<AutoRole, string>;
export declare function rolesNotWorked(bill: Pick<RuleBill, 'charges'>): {
    skip: Set<AutoRole>;
    carried: Set<AutoRole>;
};
export declare function autoChargeRefusals(input: {
    bill: RuleBill;
    expected: WorkOutResult;
    canEditRate: boolean;
    storedCharges: readonly RuleCharge[];
    postedCharges: readonly RuleCharge[];
    sources: ReadonlyMap<string, CarrySourceFact>;
}): SalesRefusal[];
export {};
