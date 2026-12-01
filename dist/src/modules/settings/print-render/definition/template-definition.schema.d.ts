import { z } from 'zod';
export declare const SCHEMA_VERSION = 1;
export declare const LAYOUT_MODES: readonly ["GRAPHIC", "GRID"];
export declare const OUTPUT_MODES: readonly ["PDF", "ESCPOS", "ESCP_DOTMATRIX", "HTML"];
export declare const ORIENTATIONS: readonly ["PORTRAIT", "LANDSCAPE"];
export declare const BAND_TYPES: readonly ["REPORT_HEADER", "PAGE_HEADER", "GROUP_HEADER", "DETAIL", "GROUP_FOOTER", "SUMMARY", "PAGE_FOOTER", "REPORT_FOOTER", "NO_DATA"];
export declare const ELEMENT_KINDS: readonly ["TEXT", "FIELD", "LINE", "RECT", "IMAGE", "BARCODE", "QRCODE", "PAGEBREAK", "CROSSTAB", "CHART"];
export declare const PRINT_ON: readonly ["ALL_PAGES", "FIRST_PAGE", "LAST_PAGE", "NOT_FIRST_PAGE", "NOT_LAST_PAGE"];
export declare const H_ALIGN: readonly ["left", "center", "right", "justify"];
export declare const V_ALIGN: readonly ["top", "middle", "bottom"];
export declare const IMAGE_FIT: readonly ["CONTAIN", "COVER", "STRETCH"];
export declare const CARDINALITY: readonly ["one", "many"];
export declare const AGGREGATE_FUNCTIONS: readonly ["sum", "count", "avg", "min", "max"];
export declare const AGGREGATE_SCOPES: readonly ["GROUP", "PAGE", "REPORT"];
export declare const BARCODE_SYMBOLOGIES: readonly ["code128", "ean13", "ean8", "upca", "upce", "code39", "code93", "codabar", "itf14", "interleaved2of5", "gs1_128", "pdf417", "datamatrix", "azteccode", "auto"];
export declare const LINE_STYLES: readonly ["SOLID", "DASH", "DOT", "DASH_DOT", "DASH_DOT_DOT", "DOUBLE"];
export declare const SHAPES: readonly ["RECT", "ELLIPSE", "TRIANGLE", "RHOMBUS"];
export declare const TEXT_ROTATIONS: readonly [0, 90, 180, 270];
export declare const CHART_TYPES: readonly ["BAR", "STACKED_BAR", "LINE", "PIE"];
export declare const LEGEND_POSITIONS: readonly ["BOTTOM", "TOP", "LEFT", "RIGHT"];
export type BarcodeSymbology = (typeof BARCODE_SYMBOLOGIES)[number];
export declare const CROSSTAB_SORTS: readonly ["LABEL_ASC", "LABEL_DESC", "VALUE_DESC", "VALUE_ASC", "FIRST_SEEN"];
export declare const CROSSTAB_OVERFLOWS: readonly ["FOLD", "CLIP"];
export declare const POSITION_TYPES: readonly ["FIX", "FLOAT"];
export declare const CROSSTAB_BANDS: readonly string[];
export declare const CHART_BANDS: readonly string[];
export declare const MAX_REPORT_PAGES = 20;
export declare const marginsSchema: z.ZodObject<{
    top: z.ZodNumber;
    right: z.ZodNumber;
    bottom: z.ZodNumber;
    left: z.ZodNumber;
}, z.core.$strip>;
export declare const paperSchema: z.ZodObject<{
    code: z.ZodString;
    widthMm: z.ZodNumber;
    heightMm: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    orientation: z.ZodDefault<z.ZodEnum<{
        PORTRAIT: "PORTRAIT";
        LANDSCAPE: "LANDSCAPE";
    }>>;
    margins: z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strip>;
    columns: z.ZodOptional<z.ZodNumber>;
    rows: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export declare const datasetSchema: z.ZodObject<{
    name: z.ZodString;
    provider: z.ZodString;
    cardinality: z.ZodEnum<{
        one: "one";
        many: "many";
    }>;
    params: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export declare const fontSchema: z.ZodObject<{
    family: z.ZodDefault<z.ZodString>;
    size: z.ZodDefault<z.ZodNumber>;
    bold: z.ZodDefault<z.ZodBoolean>;
    italic: z.ZodDefault<z.ZodBoolean>;
    underline: z.ZodDefault<z.ZodBoolean>;
    strikeout: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const styleSchema: z.ZodObject<{
    color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    strokeWidthPt: z.ZodOptional<z.ZodNumber>;
    padding: z.ZodOptional<z.ZodNumber>;
    lineStyle: z.ZodOptional<z.ZodEnum<{
        SOLID: "SOLID";
        DASH: "DASH";
        DOT: "DOT";
        DASH_DOT: "DASH_DOT";
        DASH_DOT_DOT: "DASH_DOT_DOT";
        DOUBLE: "DOUBLE";
    }>>;
}, z.core.$strip>;
export declare const borderSchema: z.ZodObject<{
    top: z.ZodDefault<z.ZodBoolean>;
    right: z.ZodDefault<z.ZodBoolean>;
    bottom: z.ZodDefault<z.ZodBoolean>;
    left: z.ZodDefault<z.ZodBoolean>;
    widthPt: z.ZodDefault<z.ZodNumber>;
    color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    style: z.ZodDefault<z.ZodEnum<{
        SOLID: "SOLID";
        DASH: "DASH";
        DOT: "DOT";
        DASH_DOT: "DASH_DOT";
        DASH_DOT_DOT: "DASH_DOT_DOT";
        DOUBLE: "DOUBLE";
    }>>;
}, z.core.$strip>;
export declare const highlightSchema: z.ZodObject<{
    when: z.ZodString;
    bold: z.ZodOptional<z.ZodBoolean>;
    italic: z.ZodOptional<z.ZodBoolean>;
    underline: z.ZodOptional<z.ZodBoolean>;
    strikeout: z.ZodOptional<z.ZodBoolean>;
    color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
}, z.core.$strip>;
export declare const textElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    value: z.ZodString;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    align: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
        center: "center";
        justify: "justify";
    }>>;
    vAlign: z.ZodDefault<z.ZodEnum<{
        top: "top";
        middle: "middle";
        bottom: "bottom";
    }>>;
    wrap: z.ZodDefault<z.ZodBoolean>;
    ellipsis: z.ZodDefault<z.ZodBoolean>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
    markup: z.ZodDefault<z.ZodBoolean>;
    highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
        when: z.ZodString;
        bold: z.ZodOptional<z.ZodBoolean>;
        italic: z.ZodOptional<z.ZodBoolean>;
        underline: z.ZodOptional<z.ZodBoolean>;
        strikeout: z.ZodOptional<z.ZodBoolean>;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>>;
    kind: z.ZodLiteral<"TEXT">;
}, z.core.$strip>;
export declare const fieldElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    value: z.ZodString;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    align: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
        center: "center";
        justify: "justify";
    }>>;
    vAlign: z.ZodDefault<z.ZodEnum<{
        top: "top";
        middle: "middle";
        bottom: "bottom";
    }>>;
    wrap: z.ZodDefault<z.ZodBoolean>;
    ellipsis: z.ZodDefault<z.ZodBoolean>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
    markup: z.ZodDefault<z.ZodBoolean>;
    highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
        when: z.ZodString;
        bold: z.ZodOptional<z.ZodBoolean>;
        italic: z.ZodOptional<z.ZodBoolean>;
        underline: z.ZodOptional<z.ZodBoolean>;
        strikeout: z.ZodOptional<z.ZodBoolean>;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>>;
    kind: z.ZodLiteral<"FIELD">;
    aggregate: z.ZodOptional<z.ZodObject<{
        fn: z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>;
        scope: z.ZodEnum<{
            GROUP: "GROUP";
            REPORT: "REPORT";
            PAGE: "PAGE";
        }>;
        dataset: z.ZodOptional<z.ZodString>;
        over: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const lineElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"LINE">;
    x1: z.ZodNumber;
    y1: z.ZodNumber;
    x2: z.ZodNumber;
    y2: z.ZodNumber;
    widthPt: z.ZodDefault<z.ZodNumber>;
    gridChar: z.ZodDefault<z.ZodString>;
    arrowStart: z.ZodDefault<z.ZodBoolean>;
    arrowEnd: z.ZodDefault<z.ZodBoolean>;
    arrowSizeMm: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export declare const rectElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"RECT">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    radiusMm: z.ZodDefault<z.ZodNumber>;
    shape: z.ZodDefault<z.ZodEnum<{
        RECT: "RECT";
        ELLIPSE: "ELLIPSE";
        TRIANGLE: "TRIANGLE";
        RHOMBUS: "RHOMBUS";
    }>>;
}, z.core.$strip>;
export declare const imageElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"IMAGE">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    source: z.ZodString;
    fit: z.ZodDefault<z.ZodEnum<{
        CONTAIN: "CONTAIN";
        COVER: "COVER";
        STRETCH: "STRETCH";
    }>>;
}, z.core.$strip>;
export declare const barcodeElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"BARCODE">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    symbology: z.ZodDefault<z.ZodEnum<{
        auto: "auto";
        code128: "code128";
        ean13: "ean13";
        ean8: "ean8";
        upca: "upca";
        upce: "upce";
        code39: "code39";
        code93: "code93";
        codabar: "codabar";
        itf14: "itf14";
        interleaved2of5: "interleaved2of5";
        gs1_128: "gs1_128";
        pdf417: "pdf417";
        datamatrix: "datamatrix";
        azteccode: "azteccode";
    }>>;
    value: z.ZodString;
    showText: z.ZodDefault<z.ZodBoolean>;
    moduleDots: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export declare const qrcodeElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"QRCODE">;
    size: z.ZodNumber;
    value: z.ZodString;
    errorCorrection: z.ZodDefault<z.ZodEnum<{
        M: "M";
        L: "L";
        Q: "Q";
        H: "H";
    }>>;
}, z.core.$strip>;
export declare const pagebreakElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"PAGEBREAK">;
    when: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const crosstabAxisSchema: z.ZodObject<{
    expression: z.ZodString;
    label: z.ZodDefault<z.ZodString>;
    widthMm: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export declare const crosstabMeasureSchema: z.ZodObject<{
    expression: z.ZodString;
    label: z.ZodDefault<z.ZodString>;
    fn: z.ZodDefault<z.ZodEnum<{
        max: "max";
        min: "min";
        count: "count";
        avg: "avg";
        sum: "sum";
    }>>;
    format: z.ZodDefault<z.ZodString>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const crosstabElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"CROSSTAB">;
    w: z.ZodNumber;
    h: z.ZodDefault<z.ZodNumber>;
    dataset: z.ZodString;
    rowBy: z.ZodString;
    columnBy: z.ZodString;
    measure: z.ZodString;
    fn: z.ZodDefault<z.ZodEnum<{
        max: "max";
        min: "min";
        count: "count";
        avg: "avg";
        sum: "sum";
    }>>;
    format: z.ZodDefault<z.ZodString>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    measureLabel: z.ZodDefault<z.ZodString>;
    extraRowBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        widthMm: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    extraColumnBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        widthMm: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    extraMeasures: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        fn: z.ZodDefault<z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>>;
        format: z.ZodDefault<z.ZodString>;
        blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>>>;
    corner: z.ZodDefault<z.ZodString>;
    rowHeaderWidthMm: z.ZodDefault<z.ZodNumber>;
    columnWidthMm: z.ZodDefault<z.ZodNumber>;
    headerHeightMm: z.ZodDefault<z.ZodNumber>;
    rowHeightMm: z.ZodDefault<z.ZodNumber>;
    showRowTotals: z.ZodDefault<z.ZodBoolean>;
    showColumnTotals: z.ZodDefault<z.ZodBoolean>;
    totalsLabel: z.ZodDefault<z.ZodString>;
    rowSort: z.ZodDefault<z.ZodEnum<{
        LABEL_ASC: "LABEL_ASC";
        LABEL_DESC: "LABEL_DESC";
        VALUE_DESC: "VALUE_DESC";
        VALUE_ASC: "VALUE_ASC";
        FIRST_SEEN: "FIRST_SEEN";
    }>>;
    columnSort: z.ZodDefault<z.ZodEnum<{
        LABEL_ASC: "LABEL_ASC";
        LABEL_DESC: "LABEL_DESC";
        VALUE_DESC: "VALUE_DESC";
        VALUE_ASC: "VALUE_ASC";
        FIRST_SEEN: "FIRST_SEEN";
    }>>;
    maxColumns: z.ZodDefault<z.ZodNumber>;
    overflow: z.ZodDefault<z.ZodEnum<{
        FOLD: "FOLD";
        CLIP: "CLIP";
    }>>;
    overflowLabel: z.ZodDefault<z.ZodString>;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    headerFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    gridLines: z.ZodDefault<z.ZodBoolean>;
    headerFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    totalsFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    showSubtotals: z.ZodDefault<z.ZodBoolean>;
    subtotalLabel: z.ZodDefault<z.ZodString>;
    repeatHeader: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const chartSeriesSchema: z.ZodObject<{
    name: z.ZodDefault<z.ZodString>;
    value: z.ZodString;
    color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
}, z.core.$strip>;
export declare const chartElementSchema: z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"CHART">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    chartType: z.ZodDefault<z.ZodEnum<{
        LINE: "LINE";
        BAR: "BAR";
        STACKED_BAR: "STACKED_BAR";
        PIE: "PIE";
    }>>;
    dataset: z.ZodString;
    category: z.ZodString;
    series: z.ZodArray<z.ZodObject<{
        name: z.ZodDefault<z.ZodString>;
        value: z.ZodString;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>;
    fn: z.ZodDefault<z.ZodEnum<{
        max: "max";
        min: "min";
        count: "count";
        avg: "avg";
        sum: "sum";
    }>>;
    title: z.ZodDefault<z.ZodString>;
    showLegend: z.ZodDefault<z.ZodBoolean>;
    legendPosition: z.ZodDefault<z.ZodEnum<{
        BOTTOM: "BOTTOM";
        TOP: "TOP";
        LEFT: "LEFT";
        RIGHT: "RIGHT";
    }>>;
    showValues: z.ZodDefault<z.ZodBoolean>;
    showPercent: z.ZodDefault<z.ZodBoolean>;
    showGrid: z.ZodDefault<z.ZodBoolean>;
    holeSizePct: z.ZodDefault<z.ZodNumber>;
    maxCategories: z.ZodDefault<z.ZodNumber>;
    format: z.ZodDefault<z.ZodString>;
    background: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    titleFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    titleColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    legendFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    legendColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
}, z.core.$strip>;
export declare const elementSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    value: z.ZodString;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    align: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
        center: "center";
        justify: "justify";
    }>>;
    vAlign: z.ZodDefault<z.ZodEnum<{
        top: "top";
        middle: "middle";
        bottom: "bottom";
    }>>;
    wrap: z.ZodDefault<z.ZodBoolean>;
    ellipsis: z.ZodDefault<z.ZodBoolean>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
    markup: z.ZodDefault<z.ZodBoolean>;
    highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
        when: z.ZodString;
        bold: z.ZodOptional<z.ZodBoolean>;
        italic: z.ZodOptional<z.ZodBoolean>;
        underline: z.ZodOptional<z.ZodBoolean>;
        strikeout: z.ZodOptional<z.ZodBoolean>;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>>;
    kind: z.ZodLiteral<"TEXT">;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    value: z.ZodString;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    align: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
        center: "center";
        justify: "justify";
    }>>;
    vAlign: z.ZodDefault<z.ZodEnum<{
        top: "top";
        middle: "middle";
        bottom: "bottom";
    }>>;
    wrap: z.ZodDefault<z.ZodBoolean>;
    ellipsis: z.ZodDefault<z.ZodBoolean>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
    markup: z.ZodDefault<z.ZodBoolean>;
    highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
        when: z.ZodString;
        bold: z.ZodOptional<z.ZodBoolean>;
        italic: z.ZodOptional<z.ZodBoolean>;
        underline: z.ZodOptional<z.ZodBoolean>;
        strikeout: z.ZodOptional<z.ZodBoolean>;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>>;
    kind: z.ZodLiteral<"FIELD">;
    aggregate: z.ZodOptional<z.ZodObject<{
        fn: z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>;
        scope: z.ZodEnum<{
            GROUP: "GROUP";
            REPORT: "REPORT";
            PAGE: "PAGE";
        }>;
        dataset: z.ZodOptional<z.ZodString>;
        over: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"LINE">;
    x1: z.ZodNumber;
    y1: z.ZodNumber;
    x2: z.ZodNumber;
    y2: z.ZodNumber;
    widthPt: z.ZodDefault<z.ZodNumber>;
    gridChar: z.ZodDefault<z.ZodString>;
    arrowStart: z.ZodDefault<z.ZodBoolean>;
    arrowEnd: z.ZodDefault<z.ZodBoolean>;
    arrowSizeMm: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"RECT">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    radiusMm: z.ZodDefault<z.ZodNumber>;
    shape: z.ZodDefault<z.ZodEnum<{
        RECT: "RECT";
        ELLIPSE: "ELLIPSE";
        TRIANGLE: "TRIANGLE";
        RHOMBUS: "RHOMBUS";
    }>>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"IMAGE">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    source: z.ZodString;
    fit: z.ZodDefault<z.ZodEnum<{
        CONTAIN: "CONTAIN";
        COVER: "COVER";
        STRETCH: "STRETCH";
    }>>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"BARCODE">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    symbology: z.ZodDefault<z.ZodEnum<{
        auto: "auto";
        code128: "code128";
        ean13: "ean13";
        ean8: "ean8";
        upca: "upca";
        upce: "upce";
        code39: "code39";
        code93: "code93";
        codabar: "codabar";
        itf14: "itf14";
        interleaved2of5: "interleaved2of5";
        gs1_128: "gs1_128";
        pdf417: "pdf417";
        datamatrix: "datamatrix";
        azteccode: "azteccode";
    }>>;
    value: z.ZodString;
    showText: z.ZodDefault<z.ZodBoolean>;
    moduleDots: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"QRCODE">;
    size: z.ZodNumber;
    value: z.ZodString;
    errorCorrection: z.ZodDefault<z.ZodEnum<{
        M: "M";
        L: "L";
        Q: "Q";
        H: "H";
    }>>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    w: z.ZodOptional<z.ZodNumber>;
    h: z.ZodOptional<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"PAGEBREAK">;
    when: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"CROSSTAB">;
    w: z.ZodNumber;
    h: z.ZodDefault<z.ZodNumber>;
    dataset: z.ZodString;
    rowBy: z.ZodString;
    columnBy: z.ZodString;
    measure: z.ZodString;
    fn: z.ZodDefault<z.ZodEnum<{
        max: "max";
        min: "min";
        count: "count";
        avg: "avg";
        sum: "sum";
    }>>;
    format: z.ZodDefault<z.ZodString>;
    blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    measureLabel: z.ZodDefault<z.ZodString>;
    extraRowBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        widthMm: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    extraColumnBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        widthMm: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    extraMeasures: z.ZodDefault<z.ZodArray<z.ZodObject<{
        expression: z.ZodString;
        label: z.ZodDefault<z.ZodString>;
        fn: z.ZodDefault<z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>>;
        format: z.ZodDefault<z.ZodString>;
        blankWhenZero: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>>>;
    corner: z.ZodDefault<z.ZodString>;
    rowHeaderWidthMm: z.ZodDefault<z.ZodNumber>;
    columnWidthMm: z.ZodDefault<z.ZodNumber>;
    headerHeightMm: z.ZodDefault<z.ZodNumber>;
    rowHeightMm: z.ZodDefault<z.ZodNumber>;
    showRowTotals: z.ZodDefault<z.ZodBoolean>;
    showColumnTotals: z.ZodDefault<z.ZodBoolean>;
    totalsLabel: z.ZodDefault<z.ZodString>;
    rowSort: z.ZodDefault<z.ZodEnum<{
        LABEL_ASC: "LABEL_ASC";
        LABEL_DESC: "LABEL_DESC";
        VALUE_DESC: "VALUE_DESC";
        VALUE_ASC: "VALUE_ASC";
        FIRST_SEEN: "FIRST_SEEN";
    }>>;
    columnSort: z.ZodDefault<z.ZodEnum<{
        LABEL_ASC: "LABEL_ASC";
        LABEL_DESC: "LABEL_DESC";
        VALUE_DESC: "VALUE_DESC";
        VALUE_ASC: "VALUE_ASC";
        FIRST_SEEN: "FIRST_SEEN";
    }>>;
    maxColumns: z.ZodDefault<z.ZodNumber>;
    overflow: z.ZodDefault<z.ZodEnum<{
        FOLD: "FOLD";
        CLIP: "CLIP";
    }>>;
    overflowLabel: z.ZodDefault<z.ZodString>;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    headerFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    gridLines: z.ZodDefault<z.ZodBoolean>;
    headerFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    totalsFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    showSubtotals: z.ZodDefault<z.ZodBoolean>;
    subtotalLabel: z.ZodDefault<z.ZodString>;
    repeatHeader: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    col: z.ZodOptional<z.ZodNumber>;
    row: z.ZodOptional<z.ZodNumber>;
    cols: z.ZodOptional<z.ZodNumber>;
    visible: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodObject<{
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        strokeWidthPt: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodNumber>;
        lineStyle: z.ZodOptional<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    z: z.ZodDefault<z.ZodNumber>;
    positionType: z.ZodDefault<z.ZodEnum<{
        FIX: "FIX";
        FLOAT: "FLOAT";
    }>>;
    removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
    border: z.ZodOptional<z.ZodObject<{
        top: z.ZodDefault<z.ZodBoolean>;
        right: z.ZodDefault<z.ZodBoolean>;
        bottom: z.ZodDefault<z.ZodBoolean>;
        left: z.ZodDefault<z.ZodBoolean>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    stretchWithBand: z.ZodDefault<z.ZodBoolean>;
    group: z.ZodOptional<z.ZodString>;
    kind: z.ZodLiteral<"CHART">;
    w: z.ZodNumber;
    h: z.ZodNumber;
    chartType: z.ZodDefault<z.ZodEnum<{
        LINE: "LINE";
        BAR: "BAR";
        STACKED_BAR: "STACKED_BAR";
        PIE: "PIE";
    }>>;
    dataset: z.ZodString;
    category: z.ZodString;
    series: z.ZodArray<z.ZodObject<{
        name: z.ZodDefault<z.ZodString>;
        value: z.ZodString;
        color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>>;
    fn: z.ZodDefault<z.ZodEnum<{
        max: "max";
        min: "min";
        count: "count";
        avg: "avg";
        sum: "sum";
    }>>;
    title: z.ZodDefault<z.ZodString>;
    showLegend: z.ZodDefault<z.ZodBoolean>;
    legendPosition: z.ZodDefault<z.ZodEnum<{
        BOTTOM: "BOTTOM";
        TOP: "TOP";
        LEFT: "LEFT";
        RIGHT: "RIGHT";
    }>>;
    showValues: z.ZodDefault<z.ZodBoolean>;
    showPercent: z.ZodDefault<z.ZodBoolean>;
    showGrid: z.ZodDefault<z.ZodBoolean>;
    holeSizePct: z.ZodDefault<z.ZodNumber>;
    maxCategories: z.ZodDefault<z.ZodNumber>;
    format: z.ZodDefault<z.ZodString>;
    background: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    font: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    titleFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    titleColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    legendFont: z.ZodOptional<z.ZodObject<{
        family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
        size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
        bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    }, z.core.$strip>>;
    legendColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
}, z.core.$strip>], "kind">;
export declare const pageBorderSchema: z.ZodObject<{
    insetMm: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    widthPt: z.ZodDefault<z.ZodNumber>;
    color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    radiusMm: z.ZodDefault<z.ZodNumber>;
    style: z.ZodDefault<z.ZodEnum<{
        SOLID: "SOLID";
        DASH: "DASH";
        DOT: "DOT";
        DASH_DOT: "DASH_DOT";
        DASH_DOT_DOT: "DASH_DOT_DOT";
        DOUBLE: "DOUBLE";
    }>>;
}, z.core.$strip>;
export declare const watermarkSchema: z.ZodObject<{
    text: z.ZodDefault<z.ZodString>;
    image: z.ZodOptional<z.ZodString>;
    opacity: z.ZodDefault<z.ZodNumber>;
    rotationDeg: z.ZodDefault<z.ZodNumber>;
    fontSizePt: z.ZodDefault<z.ZodNumber>;
    color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    bold: z.ZodDefault<z.ZodBoolean>;
    imageScalePct: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export declare const bandSchema: z.ZodObject<{
    type: z.ZodEnum<{
        DETAIL: "DETAIL";
        REPORT_HEADER: "REPORT_HEADER";
        PAGE_HEADER: "PAGE_HEADER";
        GROUP_HEADER: "GROUP_HEADER";
        GROUP_FOOTER: "GROUP_FOOTER";
        SUMMARY: "SUMMARY";
        PAGE_FOOTER: "PAGE_FOOTER";
        REPORT_FOOTER: "REPORT_FOOTER";
        NO_DATA: "NO_DATA";
    }>;
    heightMm: z.ZodDefault<z.ZodNumber>;
    heightRows: z.ZodOptional<z.ZodNumber>;
    dataset: z.ZodOptional<z.ZodString>;
    groupBy: z.ZodOptional<z.ZodString>;
    groupLevel: z.ZodDefault<z.ZodNumber>;
    printOn: z.ZodDefault<z.ZodEnum<{
        ALL_PAGES: "ALL_PAGES";
        FIRST_PAGE: "FIRST_PAGE";
        LAST_PAGE: "LAST_PAGE";
        NOT_FIRST_PAGE: "NOT_FIRST_PAGE";
        NOT_LAST_PAGE: "NOT_LAST_PAGE";
    }>>;
    autoGrow: z.ZodDefault<z.ZodBoolean>;
    flowLayout: z.ZodDefault<z.ZodBoolean>;
    keepTogether: z.ZodDefault<z.ZodBoolean>;
    keepWithNext: z.ZodDefault<z.ZodBoolean>;
    keepWithLastDetail: z.ZodDefault<z.ZodBoolean>;
    visible: z.ZodOptional<z.ZodString>;
    spacingRows: z.ZodDefault<z.ZodNumber>;
    reportPage: z.ZodDefault<z.ZodNumber>;
    startNewPage: z.ZodDefault<z.ZodBoolean>;
    startNewNumeration: z.ZodDefault<z.ZodBoolean>;
    elements: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        w: z.ZodOptional<z.ZodNumber>;
        h: z.ZodOptional<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        value: z.ZodString;
        font: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        align: z.ZodDefault<z.ZodEnum<{
            left: "left";
            right: "right";
            center: "center";
            justify: "justify";
        }>>;
        vAlign: z.ZodDefault<z.ZodEnum<{
            top: "top";
            middle: "middle";
            bottom: "bottom";
        }>>;
        wrap: z.ZodDefault<z.ZodBoolean>;
        ellipsis: z.ZodDefault<z.ZodBoolean>;
        blankWhenZero: z.ZodDefault<z.ZodBoolean>;
        rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
        markup: z.ZodDefault<z.ZodBoolean>;
        highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
            when: z.ZodString;
            bold: z.ZodOptional<z.ZodBoolean>;
            italic: z.ZodOptional<z.ZodBoolean>;
            underline: z.ZodOptional<z.ZodBoolean>;
            strikeout: z.ZodOptional<z.ZodBoolean>;
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        }, z.core.$strip>>>;
        kind: z.ZodLiteral<"TEXT">;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        w: z.ZodOptional<z.ZodNumber>;
        h: z.ZodOptional<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        value: z.ZodString;
        font: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        align: z.ZodDefault<z.ZodEnum<{
            left: "left";
            right: "right";
            center: "center";
            justify: "justify";
        }>>;
        vAlign: z.ZodDefault<z.ZodEnum<{
            top: "top";
            middle: "middle";
            bottom: "bottom";
        }>>;
        wrap: z.ZodDefault<z.ZodBoolean>;
        ellipsis: z.ZodDefault<z.ZodBoolean>;
        blankWhenZero: z.ZodDefault<z.ZodBoolean>;
        rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
        markup: z.ZodDefault<z.ZodBoolean>;
        highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
            when: z.ZodString;
            bold: z.ZodOptional<z.ZodBoolean>;
            italic: z.ZodOptional<z.ZodBoolean>;
            underline: z.ZodOptional<z.ZodBoolean>;
            strikeout: z.ZodOptional<z.ZodBoolean>;
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        }, z.core.$strip>>>;
        kind: z.ZodLiteral<"FIELD">;
        aggregate: z.ZodOptional<z.ZodObject<{
            fn: z.ZodEnum<{
                max: "max";
                min: "min";
                count: "count";
                avg: "avg";
                sum: "sum";
            }>;
            scope: z.ZodEnum<{
                GROUP: "GROUP";
                REPORT: "REPORT";
                PAGE: "PAGE";
            }>;
            dataset: z.ZodOptional<z.ZodString>;
            over: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        w: z.ZodOptional<z.ZodNumber>;
        h: z.ZodOptional<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"LINE">;
        x1: z.ZodNumber;
        y1: z.ZodNumber;
        x2: z.ZodNumber;
        y2: z.ZodNumber;
        widthPt: z.ZodDefault<z.ZodNumber>;
        gridChar: z.ZodDefault<z.ZodString>;
        arrowStart: z.ZodDefault<z.ZodBoolean>;
        arrowEnd: z.ZodDefault<z.ZodBoolean>;
        arrowSizeMm: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"RECT">;
        w: z.ZodNumber;
        h: z.ZodNumber;
        radiusMm: z.ZodDefault<z.ZodNumber>;
        shape: z.ZodDefault<z.ZodEnum<{
            RECT: "RECT";
            ELLIPSE: "ELLIPSE";
            TRIANGLE: "TRIANGLE";
            RHOMBUS: "RHOMBUS";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"IMAGE">;
        w: z.ZodNumber;
        h: z.ZodNumber;
        source: z.ZodString;
        fit: z.ZodDefault<z.ZodEnum<{
            CONTAIN: "CONTAIN";
            COVER: "COVER";
            STRETCH: "STRETCH";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"BARCODE">;
        w: z.ZodNumber;
        h: z.ZodNumber;
        symbology: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            code128: "code128";
            ean13: "ean13";
            ean8: "ean8";
            upca: "upca";
            upce: "upce";
            code39: "code39";
            code93: "code93";
            codabar: "codabar";
            itf14: "itf14";
            interleaved2of5: "interleaved2of5";
            gs1_128: "gs1_128";
            pdf417: "pdf417";
            datamatrix: "datamatrix";
            azteccode: "azteccode";
        }>>;
        value: z.ZodString;
        showText: z.ZodDefault<z.ZodBoolean>;
        moduleDots: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        w: z.ZodOptional<z.ZodNumber>;
        h: z.ZodOptional<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"QRCODE">;
        size: z.ZodNumber;
        value: z.ZodString;
        errorCorrection: z.ZodDefault<z.ZodEnum<{
            M: "M";
            L: "L";
            Q: "Q";
            H: "H";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        w: z.ZodOptional<z.ZodNumber>;
        h: z.ZodOptional<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"PAGEBREAK">;
        when: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"CROSSTAB">;
        w: z.ZodNumber;
        h: z.ZodDefault<z.ZodNumber>;
        dataset: z.ZodString;
        rowBy: z.ZodString;
        columnBy: z.ZodString;
        measure: z.ZodString;
        fn: z.ZodDefault<z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>>;
        format: z.ZodDefault<z.ZodString>;
        blankWhenZero: z.ZodDefault<z.ZodBoolean>;
        measureLabel: z.ZodDefault<z.ZodString>;
        extraRowBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
            expression: z.ZodString;
            label: z.ZodDefault<z.ZodString>;
            widthMm: z.ZodDefault<z.ZodNumber>;
        }, z.core.$strip>>>;
        extraColumnBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
            expression: z.ZodString;
            label: z.ZodDefault<z.ZodString>;
            widthMm: z.ZodDefault<z.ZodNumber>;
        }, z.core.$strip>>>;
        extraMeasures: z.ZodDefault<z.ZodArray<z.ZodObject<{
            expression: z.ZodString;
            label: z.ZodDefault<z.ZodString>;
            fn: z.ZodDefault<z.ZodEnum<{
                max: "max";
                min: "min";
                count: "count";
                avg: "avg";
                sum: "sum";
            }>>;
            format: z.ZodDefault<z.ZodString>;
            blankWhenZero: z.ZodDefault<z.ZodBoolean>;
        }, z.core.$strip>>>;
        corner: z.ZodDefault<z.ZodString>;
        rowHeaderWidthMm: z.ZodDefault<z.ZodNumber>;
        columnWidthMm: z.ZodDefault<z.ZodNumber>;
        headerHeightMm: z.ZodDefault<z.ZodNumber>;
        rowHeightMm: z.ZodDefault<z.ZodNumber>;
        showRowTotals: z.ZodDefault<z.ZodBoolean>;
        showColumnTotals: z.ZodDefault<z.ZodBoolean>;
        totalsLabel: z.ZodDefault<z.ZodString>;
        rowSort: z.ZodDefault<z.ZodEnum<{
            LABEL_ASC: "LABEL_ASC";
            LABEL_DESC: "LABEL_DESC";
            VALUE_DESC: "VALUE_DESC";
            VALUE_ASC: "VALUE_ASC";
            FIRST_SEEN: "FIRST_SEEN";
        }>>;
        columnSort: z.ZodDefault<z.ZodEnum<{
            LABEL_ASC: "LABEL_ASC";
            LABEL_DESC: "LABEL_DESC";
            VALUE_DESC: "VALUE_DESC";
            VALUE_ASC: "VALUE_ASC";
            FIRST_SEEN: "FIRST_SEEN";
        }>>;
        maxColumns: z.ZodDefault<z.ZodNumber>;
        overflow: z.ZodDefault<z.ZodEnum<{
            FOLD: "FOLD";
            CLIP: "CLIP";
        }>>;
        overflowLabel: z.ZodDefault<z.ZodString>;
        font: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        headerFont: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        gridLines: z.ZodDefault<z.ZodBoolean>;
        headerFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        totalsFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        showSubtotals: z.ZodDefault<z.ZodBoolean>;
        subtotalLabel: z.ZodDefault<z.ZodString>;
        repeatHeader: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        col: z.ZodOptional<z.ZodNumber>;
        row: z.ZodOptional<z.ZodNumber>;
        cols: z.ZodOptional<z.ZodNumber>;
        visible: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodObject<{
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            strokeWidthPt: z.ZodOptional<z.ZodNumber>;
            padding: z.ZodOptional<z.ZodNumber>;
            lineStyle: z.ZodOptional<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        z: z.ZodDefault<z.ZodNumber>;
        positionType: z.ZodDefault<z.ZodEnum<{
            FIX: "FIX";
            FLOAT: "FLOAT";
        }>>;
        removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
        border: z.ZodOptional<z.ZodObject<{
            top: z.ZodDefault<z.ZodBoolean>;
            right: z.ZodDefault<z.ZodBoolean>;
            bottom: z.ZodDefault<z.ZodBoolean>;
            left: z.ZodDefault<z.ZodBoolean>;
            widthPt: z.ZodDefault<z.ZodNumber>;
            color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            style: z.ZodDefault<z.ZodEnum<{
                SOLID: "SOLID";
                DASH: "DASH";
                DOT: "DOT";
                DASH_DOT: "DASH_DOT";
                DASH_DOT_DOT: "DASH_DOT_DOT";
                DOUBLE: "DOUBLE";
            }>>;
        }, z.core.$strip>>;
        stretchWithBand: z.ZodDefault<z.ZodBoolean>;
        group: z.ZodOptional<z.ZodString>;
        kind: z.ZodLiteral<"CHART">;
        w: z.ZodNumber;
        h: z.ZodNumber;
        chartType: z.ZodDefault<z.ZodEnum<{
            LINE: "LINE";
            BAR: "BAR";
            STACKED_BAR: "STACKED_BAR";
            PIE: "PIE";
        }>>;
        dataset: z.ZodString;
        category: z.ZodString;
        series: z.ZodArray<z.ZodObject<{
            name: z.ZodDefault<z.ZodString>;
            value: z.ZodString;
            color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        }, z.core.$strip>>;
        fn: z.ZodDefault<z.ZodEnum<{
            max: "max";
            min: "min";
            count: "count";
            avg: "avg";
            sum: "sum";
        }>>;
        title: z.ZodDefault<z.ZodString>;
        showLegend: z.ZodDefault<z.ZodBoolean>;
        legendPosition: z.ZodDefault<z.ZodEnum<{
            BOTTOM: "BOTTOM";
            TOP: "TOP";
            LEFT: "LEFT";
            RIGHT: "RIGHT";
        }>>;
        showValues: z.ZodDefault<z.ZodBoolean>;
        showPercent: z.ZodDefault<z.ZodBoolean>;
        showGrid: z.ZodDefault<z.ZodBoolean>;
        holeSizePct: z.ZodDefault<z.ZodNumber>;
        maxCategories: z.ZodDefault<z.ZodNumber>;
        format: z.ZodDefault<z.ZodString>;
        background: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        font: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        titleFont: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        titleColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        legendFont: z.ZodOptional<z.ZodObject<{
            family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
            size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
            bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
        }, z.core.$strip>>;
        legendColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
    }, z.core.$strip>], "kind">>>;
}, z.core.$strip>;
export declare const templateDefinitionSchema: z.ZodObject<{
    schemaVersion: z.ZodNumber;
    layoutMode: z.ZodEnum<{
        GRAPHIC: "GRAPHIC";
        GRID: "GRID";
    }>;
    meta: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    paper: z.ZodObject<{
        code: z.ZodString;
        widthMm: z.ZodNumber;
        heightMm: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        orientation: z.ZodDefault<z.ZodEnum<{
            PORTRAIT: "PORTRAIT";
            LANDSCAPE: "LANDSCAPE";
        }>>;
        margins: z.ZodObject<{
            top: z.ZodNumber;
            right: z.ZodNumber;
            bottom: z.ZodNumber;
            left: z.ZodNumber;
        }, z.core.$strip>;
        columns: z.ZodOptional<z.ZodNumber>;
        rows: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>;
    pageBorder: z.ZodOptional<z.ZodObject<{
        insetMm: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        widthPt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        radiusMm: z.ZodDefault<z.ZodNumber>;
        style: z.ZodDefault<z.ZodEnum<{
            SOLID: "SOLID";
            DASH: "DASH";
            DOT: "DOT";
            DASH_DOT: "DASH_DOT";
            DASH_DOT_DOT: "DASH_DOT_DOT";
            DOUBLE: "DOUBLE";
        }>>;
    }, z.core.$strip>>;
    watermark: z.ZodOptional<z.ZodObject<{
        text: z.ZodDefault<z.ZodString>;
        image: z.ZodOptional<z.ZodString>;
        opacity: z.ZodDefault<z.ZodNumber>;
        rotationDeg: z.ZodDefault<z.ZodNumber>;
        fontSizePt: z.ZodDefault<z.ZodNumber>;
        color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        bold: z.ZodDefault<z.ZodBoolean>;
        imageScalePct: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>;
    datasets: z.ZodDefault<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        provider: z.ZodString;
        cardinality: z.ZodEnum<{
            one: "one";
            many: "many";
        }>;
        params: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>>>;
    bands: z.ZodArray<z.ZodObject<{
        type: z.ZodEnum<{
            DETAIL: "DETAIL";
            REPORT_HEADER: "REPORT_HEADER";
            PAGE_HEADER: "PAGE_HEADER";
            GROUP_HEADER: "GROUP_HEADER";
            GROUP_FOOTER: "GROUP_FOOTER";
            SUMMARY: "SUMMARY";
            PAGE_FOOTER: "PAGE_FOOTER";
            REPORT_FOOTER: "REPORT_FOOTER";
            NO_DATA: "NO_DATA";
        }>;
        heightMm: z.ZodDefault<z.ZodNumber>;
        heightRows: z.ZodOptional<z.ZodNumber>;
        dataset: z.ZodOptional<z.ZodString>;
        groupBy: z.ZodOptional<z.ZodString>;
        groupLevel: z.ZodDefault<z.ZodNumber>;
        printOn: z.ZodDefault<z.ZodEnum<{
            ALL_PAGES: "ALL_PAGES";
            FIRST_PAGE: "FIRST_PAGE";
            LAST_PAGE: "LAST_PAGE";
            NOT_FIRST_PAGE: "NOT_FIRST_PAGE";
            NOT_LAST_PAGE: "NOT_LAST_PAGE";
        }>>;
        autoGrow: z.ZodDefault<z.ZodBoolean>;
        flowLayout: z.ZodDefault<z.ZodBoolean>;
        keepTogether: z.ZodDefault<z.ZodBoolean>;
        keepWithNext: z.ZodDefault<z.ZodBoolean>;
        keepWithLastDetail: z.ZodDefault<z.ZodBoolean>;
        visible: z.ZodOptional<z.ZodString>;
        spacingRows: z.ZodDefault<z.ZodNumber>;
        reportPage: z.ZodDefault<z.ZodNumber>;
        startNewPage: z.ZodDefault<z.ZodBoolean>;
        startNewNumeration: z.ZodDefault<z.ZodBoolean>;
        elements: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            w: z.ZodOptional<z.ZodNumber>;
            h: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            value: z.ZodString;
            font: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            align: z.ZodDefault<z.ZodEnum<{
                left: "left";
                right: "right";
                center: "center";
                justify: "justify";
            }>>;
            vAlign: z.ZodDefault<z.ZodEnum<{
                top: "top";
                middle: "middle";
                bottom: "bottom";
            }>>;
            wrap: z.ZodDefault<z.ZodBoolean>;
            ellipsis: z.ZodDefault<z.ZodBoolean>;
            blankWhenZero: z.ZodDefault<z.ZodBoolean>;
            rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
            markup: z.ZodDefault<z.ZodBoolean>;
            highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
                when: z.ZodString;
                bold: z.ZodOptional<z.ZodBoolean>;
                italic: z.ZodOptional<z.ZodBoolean>;
                underline: z.ZodOptional<z.ZodBoolean>;
                strikeout: z.ZodOptional<z.ZodBoolean>;
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            }, z.core.$strip>>>;
            kind: z.ZodLiteral<"TEXT">;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            w: z.ZodOptional<z.ZodNumber>;
            h: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            value: z.ZodString;
            font: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            align: z.ZodDefault<z.ZodEnum<{
                left: "left";
                right: "right";
                center: "center";
                justify: "justify";
            }>>;
            vAlign: z.ZodDefault<z.ZodEnum<{
                top: "top";
                middle: "middle";
                bottom: "bottom";
            }>>;
            wrap: z.ZodDefault<z.ZodBoolean>;
            ellipsis: z.ZodDefault<z.ZodBoolean>;
            blankWhenZero: z.ZodDefault<z.ZodBoolean>;
            rotation: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>, z.ZodLiteral<180>, z.ZodLiteral<270>]>>;
            markup: z.ZodDefault<z.ZodBoolean>;
            highlights: z.ZodDefault<z.ZodArray<z.ZodObject<{
                when: z.ZodString;
                bold: z.ZodOptional<z.ZodBoolean>;
                italic: z.ZodOptional<z.ZodBoolean>;
                underline: z.ZodOptional<z.ZodBoolean>;
                strikeout: z.ZodOptional<z.ZodBoolean>;
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            }, z.core.$strip>>>;
            kind: z.ZodLiteral<"FIELD">;
            aggregate: z.ZodOptional<z.ZodObject<{
                fn: z.ZodEnum<{
                    max: "max";
                    min: "min";
                    count: "count";
                    avg: "avg";
                    sum: "sum";
                }>;
                scope: z.ZodEnum<{
                    GROUP: "GROUP";
                    REPORT: "REPORT";
                    PAGE: "PAGE";
                }>;
                dataset: z.ZodOptional<z.ZodString>;
                over: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            w: z.ZodOptional<z.ZodNumber>;
            h: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"LINE">;
            x1: z.ZodNumber;
            y1: z.ZodNumber;
            x2: z.ZodNumber;
            y2: z.ZodNumber;
            widthPt: z.ZodDefault<z.ZodNumber>;
            gridChar: z.ZodDefault<z.ZodString>;
            arrowStart: z.ZodDefault<z.ZodBoolean>;
            arrowEnd: z.ZodDefault<z.ZodBoolean>;
            arrowSizeMm: z.ZodDefault<z.ZodNumber>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"RECT">;
            w: z.ZodNumber;
            h: z.ZodNumber;
            radiusMm: z.ZodDefault<z.ZodNumber>;
            shape: z.ZodDefault<z.ZodEnum<{
                RECT: "RECT";
                ELLIPSE: "ELLIPSE";
                TRIANGLE: "TRIANGLE";
                RHOMBUS: "RHOMBUS";
            }>>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"IMAGE">;
            w: z.ZodNumber;
            h: z.ZodNumber;
            source: z.ZodString;
            fit: z.ZodDefault<z.ZodEnum<{
                CONTAIN: "CONTAIN";
                COVER: "COVER";
                STRETCH: "STRETCH";
            }>>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"BARCODE">;
            w: z.ZodNumber;
            h: z.ZodNumber;
            symbology: z.ZodDefault<z.ZodEnum<{
                auto: "auto";
                code128: "code128";
                ean13: "ean13";
                ean8: "ean8";
                upca: "upca";
                upce: "upce";
                code39: "code39";
                code93: "code93";
                codabar: "codabar";
                itf14: "itf14";
                interleaved2of5: "interleaved2of5";
                gs1_128: "gs1_128";
                pdf417: "pdf417";
                datamatrix: "datamatrix";
                azteccode: "azteccode";
            }>>;
            value: z.ZodString;
            showText: z.ZodDefault<z.ZodBoolean>;
            moduleDots: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            w: z.ZodOptional<z.ZodNumber>;
            h: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"QRCODE">;
            size: z.ZodNumber;
            value: z.ZodString;
            errorCorrection: z.ZodDefault<z.ZodEnum<{
                M: "M";
                L: "L";
                Q: "Q";
                H: "H";
            }>>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            w: z.ZodOptional<z.ZodNumber>;
            h: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"PAGEBREAK">;
            when: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"CROSSTAB">;
            w: z.ZodNumber;
            h: z.ZodDefault<z.ZodNumber>;
            dataset: z.ZodString;
            rowBy: z.ZodString;
            columnBy: z.ZodString;
            measure: z.ZodString;
            fn: z.ZodDefault<z.ZodEnum<{
                max: "max";
                min: "min";
                count: "count";
                avg: "avg";
                sum: "sum";
            }>>;
            format: z.ZodDefault<z.ZodString>;
            blankWhenZero: z.ZodDefault<z.ZodBoolean>;
            measureLabel: z.ZodDefault<z.ZodString>;
            extraRowBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
                expression: z.ZodString;
                label: z.ZodDefault<z.ZodString>;
                widthMm: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strip>>>;
            extraColumnBys: z.ZodDefault<z.ZodArray<z.ZodObject<{
                expression: z.ZodString;
                label: z.ZodDefault<z.ZodString>;
                widthMm: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strip>>>;
            extraMeasures: z.ZodDefault<z.ZodArray<z.ZodObject<{
                expression: z.ZodString;
                label: z.ZodDefault<z.ZodString>;
                fn: z.ZodDefault<z.ZodEnum<{
                    max: "max";
                    min: "min";
                    count: "count";
                    avg: "avg";
                    sum: "sum";
                }>>;
                format: z.ZodDefault<z.ZodString>;
                blankWhenZero: z.ZodDefault<z.ZodBoolean>;
            }, z.core.$strip>>>;
            corner: z.ZodDefault<z.ZodString>;
            rowHeaderWidthMm: z.ZodDefault<z.ZodNumber>;
            columnWidthMm: z.ZodDefault<z.ZodNumber>;
            headerHeightMm: z.ZodDefault<z.ZodNumber>;
            rowHeightMm: z.ZodDefault<z.ZodNumber>;
            showRowTotals: z.ZodDefault<z.ZodBoolean>;
            showColumnTotals: z.ZodDefault<z.ZodBoolean>;
            totalsLabel: z.ZodDefault<z.ZodString>;
            rowSort: z.ZodDefault<z.ZodEnum<{
                LABEL_ASC: "LABEL_ASC";
                LABEL_DESC: "LABEL_DESC";
                VALUE_DESC: "VALUE_DESC";
                VALUE_ASC: "VALUE_ASC";
                FIRST_SEEN: "FIRST_SEEN";
            }>>;
            columnSort: z.ZodDefault<z.ZodEnum<{
                LABEL_ASC: "LABEL_ASC";
                LABEL_DESC: "LABEL_DESC";
                VALUE_DESC: "VALUE_DESC";
                VALUE_ASC: "VALUE_ASC";
                FIRST_SEEN: "FIRST_SEEN";
            }>>;
            maxColumns: z.ZodDefault<z.ZodNumber>;
            overflow: z.ZodDefault<z.ZodEnum<{
                FOLD: "FOLD";
                CLIP: "CLIP";
            }>>;
            overflowLabel: z.ZodDefault<z.ZodString>;
            font: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            headerFont: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            gridLines: z.ZodDefault<z.ZodBoolean>;
            headerFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            totalsFill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            showSubtotals: z.ZodDefault<z.ZodBoolean>;
            subtotalLabel: z.ZodDefault<z.ZodString>;
            repeatHeader: z.ZodDefault<z.ZodBoolean>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            row: z.ZodOptional<z.ZodNumber>;
            cols: z.ZodOptional<z.ZodNumber>;
            visible: z.ZodOptional<z.ZodString>;
            style: z.ZodOptional<z.ZodObject<{
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                fill: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                stroke: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                strokeWidthPt: z.ZodOptional<z.ZodNumber>;
                padding: z.ZodOptional<z.ZodNumber>;
                lineStyle: z.ZodOptional<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            z: z.ZodDefault<z.ZodNumber>;
            positionType: z.ZodDefault<z.ZodEnum<{
                FIX: "FIX";
                FLOAT: "FLOAT";
            }>>;
            removeLineWhenBlank: z.ZodDefault<z.ZodBoolean>;
            border: z.ZodOptional<z.ZodObject<{
                top: z.ZodDefault<z.ZodBoolean>;
                right: z.ZodDefault<z.ZodBoolean>;
                bottom: z.ZodDefault<z.ZodBoolean>;
                left: z.ZodDefault<z.ZodBoolean>;
                widthPt: z.ZodDefault<z.ZodNumber>;
                color: z.ZodDefault<z.ZodUnion<[z.ZodString, z.ZodString]>>;
                style: z.ZodDefault<z.ZodEnum<{
                    SOLID: "SOLID";
                    DASH: "DASH";
                    DOT: "DOT";
                    DASH_DOT: "DASH_DOT";
                    DASH_DOT_DOT: "DASH_DOT_DOT";
                    DOUBLE: "DOUBLE";
                }>>;
            }, z.core.$strip>>;
            stretchWithBand: z.ZodDefault<z.ZodBoolean>;
            group: z.ZodOptional<z.ZodString>;
            kind: z.ZodLiteral<"CHART">;
            w: z.ZodNumber;
            h: z.ZodNumber;
            chartType: z.ZodDefault<z.ZodEnum<{
                LINE: "LINE";
                BAR: "BAR";
                STACKED_BAR: "STACKED_BAR";
                PIE: "PIE";
            }>>;
            dataset: z.ZodString;
            category: z.ZodString;
            series: z.ZodArray<z.ZodObject<{
                name: z.ZodDefault<z.ZodString>;
                value: z.ZodString;
                color: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            }, z.core.$strip>>;
            fn: z.ZodDefault<z.ZodEnum<{
                max: "max";
                min: "min";
                count: "count";
                avg: "avg";
                sum: "sum";
            }>>;
            title: z.ZodDefault<z.ZodString>;
            showLegend: z.ZodDefault<z.ZodBoolean>;
            legendPosition: z.ZodDefault<z.ZodEnum<{
                BOTTOM: "BOTTOM";
                TOP: "TOP";
                LEFT: "LEFT";
                RIGHT: "RIGHT";
            }>>;
            showValues: z.ZodDefault<z.ZodBoolean>;
            showPercent: z.ZodDefault<z.ZodBoolean>;
            showGrid: z.ZodDefault<z.ZodBoolean>;
            holeSizePct: z.ZodDefault<z.ZodNumber>;
            maxCategories: z.ZodDefault<z.ZodNumber>;
            format: z.ZodDefault<z.ZodString>;
            background: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            font: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            titleFont: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            titleColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
            legendFont: z.ZodOptional<z.ZodObject<{
                family: z.ZodOptional<z.ZodDefault<z.ZodString>>;
                size: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
                bold: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                italic: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                underline: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
                strikeout: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
            }, z.core.$strip>>;
            legendColor: z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodString]>>;
        }, z.core.$strip>], "kind">>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type TemplateDefinition = z.infer<typeof templateDefinitionSchema>;
export type TemplateDefinitionInput = z.input<typeof templateDefinitionSchema>;
export type Band = z.infer<typeof bandSchema>;
export type BandType = (typeof BAND_TYPES)[number];
export type ReportElement = z.infer<typeof elementSchema>;
export type ElementKind = (typeof ELEMENT_KINDS)[number];
export type PaperSpec = z.infer<typeof paperSchema>;
export type PageBorder = z.infer<typeof pageBorderSchema>;
export type Watermark = z.infer<typeof watermarkSchema>;
export type ElementBorder = z.infer<typeof borderSchema>;
export type Highlight = z.infer<typeof highlightSchema>;
export type LineStyle = (typeof LINE_STYLES)[number];
export type Shape = (typeof SHAPES)[number];
export type ChartType = (typeof CHART_TYPES)[number];
export type LegendPosition = (typeof LEGEND_POSITIONS)[number];
export type ChartElement = z.infer<typeof chartElementSchema>;
export type ChartSeries = z.infer<typeof chartSeriesSchema>;
export type Margins = z.infer<typeof marginsSchema>;
export type DatasetBinding = z.infer<typeof datasetSchema>;
export type FontSpec = z.infer<typeof fontSchema>;
export type StyleSpec = z.infer<typeof styleSchema>;
export type LayoutMode = (typeof LAYOUT_MODES)[number];
export type OutputMode = (typeof OUTPUT_MODES)[number];
export type HorizontalAlign = (typeof H_ALIGN)[number];
export type VerticalAlign = (typeof V_ALIGN)[number];
export type AggregateFunction = (typeof AGGREGATE_FUNCTIONS)[number];
export type AggregateScope = (typeof AGGREGATE_SCOPES)[number];
export type CrosstabSort = (typeof CROSSTAB_SORTS)[number];
export type CrosstabOverflow = (typeof CROSSTAB_OVERFLOWS)[number];
export type PositionType = (typeof POSITION_TYPES)[number];
export type CrosstabAxis = z.infer<typeof crosstabAxisSchema>;
export type CrosstabMeasure = z.infer<typeof crosstabMeasureSchema>;
export type CrosstabElement = z.infer<typeof crosstabElementSchema>;
export type TextLikeElement = z.infer<typeof textElementSchema> | z.infer<typeof fieldElementSchema>;
export declare const isTextLike: (element: ReportElement) => element is TextLikeElement;
