export declare const UNITS_CHOICES: readonly ["TWO", "EVERY", "FIRST", "BASE"];
export type UnitsChoice = (typeof UNITS_CHOICES)[number];
export declare const PAPER_CHOICES: readonly ["STANDARD", "COMPACT"];
export type PaperChoice = (typeof PAPER_CHOICES)[number];
export declare const GROUP_BY_CHOICES: readonly ["GROUP", "BRAND", "CATEGORY", "NONE"];
export type GroupByChoice = (typeof GROUP_BY_CHOICES)[number];
export declare const NO_PRICE_CHOICES: readonly ["LEAVE_OUT", "ASK_US"];
export type NoPriceChoice = (typeof NO_PRICE_CHOICES)[number];
export declare const CHANGED_SINCE_MODES: readonly ["NONE", "LAST_LIST", "DATE"];
export type ChangedSinceMode = (typeof CHANGED_SINCE_MODES)[number];
export declare const SHOW_CHOICES: readonly ["ALL", "NO_PRICE", "SHORT", "SCHEMES", "AHEAD", "CHANGED", "OWN"];
export type ShowChoice = (typeof SHOW_CHOICES)[number];
export type UnitRole = 'FIRST' | 'BASE' | 'OTHER';
export interface RunChoices {
    companyId: string;
    branchId: string;
    asOn: string;
    customerId: string | null;
    units: UnitsChoice;
    paper: PaperChoice;
    stock: boolean;
    groupIds: string[];
    brandIds: string[];
    categoryIds: string[];
    groupBy: GroupByChoice;
    priceListOnly: boolean;
    godownId: string | null;
    withGst: boolean;
    noPrice: NoPriceChoice;
    changedSince: {
        mode: ChangedSinceMode;
        date: string | null;
    };
    onlyChanged: boolean;
    columns: {
        mrp: boolean;
        gst: boolean;
        offers: boolean;
        costMin: boolean;
    };
    paperLevelIds: number[] | null;
    compactLevelId: number | null;
    print: {
        qtyOffers: boolean;
        schemes: boolean;
        itemCode: boolean;
        newPagePerGroup: boolean;
        tamil: boolean | null;
    };
    greeting: string | null;
    message: string | null;
    validUntil: string | null;
    templateId: string | null;
}
export interface PriceLevel {
    id: number;
    name: string;
    short: string;
    letter: string;
}
export interface PriceListRights {
    view: boolean;
    print: boolean;
    export: boolean;
    send: boolean;
    seeCost: boolean;
    createTemplate: boolean;
    editTemplate: boolean;
    deleteTemplate: boolean;
}
export interface AheadEntry {
    levelId: number;
    from: string;
    price: string;
}
export interface UnitCell {
    iucId: string;
    unitName: string;
    factor: string;
    role: UnitRole;
    mrp: string | null;
    levels: Record<string, string | null>;
    cust: string | null;
    custOwn: boolean;
    custHidden?: boolean;
    cost?: string | null;
    min?: string | null;
    changed: Record<string, 'UP' | 'DOWN'>;
    aheadLevels: number[];
}
export interface RowStock {
    inHand: string;
    ordered: string;
    available: string;
    unit: string | null;
}
export interface PriceListRow {
    rowKey: string;
    itemId: string;
    code: string | null;
    name: string;
    nameTa: string | null;
    groupKey: string;
    groupName: string;
    unitsText: string;
    units: UnitCell[];
    gstPerc: string | null;
    offerChip: 'QTY' | null;
    offers: {
        levelId: number;
        text: string;
    }[];
    schemeNos: number[];
    chips: string[];
    noPrice: boolean;
    changed: boolean;
    ahead: boolean;
    stock: RowStock | null;
}
export interface SchemeEntry {
    no: number;
    id: string;
    name: string;
    datesText: string;
    offerText: string;
    conditionsText: string;
    coversText: string;
    kind: 'ITEM' | 'BILL';
    levelId: number | null;
}
export type CustRateHiddenReason = 'COST_LEVEL' | 'MIN_LEVEL';
export interface RunCustomer {
    id: string;
    name: string;
    area: string | null;
    levelId: number | null;
    levelName: string | null;
    lang: string;
    rateHidden?: boolean;
    rateHiddenReason?: CustRateHiddenReason | null;
}
export interface RunHead {
    companyId: string;
    companyName: string;
    branchId: string;
    branchName: string;
    asOn: string;
    asOnText: string;
    customer: RunCustomer | null;
    withGst: boolean;
    units: UnitsChoice;
    paper: PaperChoice;
    tamil: boolean;
}
export interface RunTiles {
    products: number;
    customerOwnRates: number | null;
    noPrice: number;
    shortAfterOrders: number | null;
    schemes: number;
    schemeProducts: number;
    changesAhead: number;
    changedSince: number | null;
}
export interface ChangedSinceFrom {
    mode: ChangedSinceMode;
    date: string | null;
    sentOnText: string | null;
}
export interface RunWarning {
    code: string;
    field: string;
    message: string;
}
export interface RowsPage {
    total: number;
    page: number;
    limit: number;
    rows: PriceListRow[];
}
export interface RunPayload extends RowsPage {
    runId: string;
    asOfText: string;
    fyText: string | null;
    head: RunHead;
    levels: PriceLevel[];
    tiles: RunTiles;
    changedSinceFrom: ChangedSinceFrom;
    groups: {
        key: string;
        name: string;
        count: number;
    }[];
    schemes: SchemeEntry[];
    warnings: RunWarning[];
}
export interface OptionsPayload {
    company: {
        id: string;
        name: string;
        phone: string | null;
    };
    branch: {
        id: string;
        name: string;
        phone: string | null;
    };
    today: string;
    fyText: string | null;
    levels: PriceLevel[];
    godowns: {
        id: string;
        name: string;
    }[];
    applyQtyPrices: boolean;
    rights: PriceListRights;
    opensWithTemplateId: string | null;
    defaults: {
        units: UnitsChoice;
        paper: PaperChoice;
        withGst: boolean;
        priceListOnly: boolean;
        groupBy: GroupByChoice;
        compactLevelId: number | null;
    };
}
export interface ItemPanePayload {
    itemId: string;
    name: string;
    nameTa: string | null;
    units: (UnitCell & {
        ahead: AheadEntry[];
    })[];
    offers: {
        kind: 'QTY' | 'OWN';
        text: string;
    }[];
    schemes: {
        no: number;
        name: string;
        datesText: string;
        offerText: string;
    }[];
    stock: {
        inHand: string;
        inHandBig: string | null;
        unit: string | null;
        bigUnit: string | null;
        godowns: {
            godownId: string;
            name: string;
            qty: string;
        }[];
        ordered: string;
        openOrders: {
            orderId: string;
            refNo: string | null;
            dateText: string;
            customer: string | null;
            qty: string;
            unit: string | null;
        }[];
        available: string;
    } | null;
    paper: {
        standardLine: string;
        compactLine: string;
    };
}
