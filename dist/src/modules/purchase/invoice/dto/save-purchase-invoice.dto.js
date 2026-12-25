"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PurchaseSettingsQueryDto = exports.PurchaseItemPriceRowsQueryDto = exports.PurchaseInvoiceHoldDto = exports.GrnLinesQueryDto = exports.CancelPurchaseInvoiceDto = exports.PostPurchaseInvoiceDto = exports.GetPurchaseInvoiceQueryDto = exports.SavePurchaseInvoiceDto = exports.PurchaseInvoiceHeaderDto = exports.PurchaseTransportDto = exports.PurchaseChargeDto = exports.PurchaseChargePayeeDto = exports.PurchaseInvoiceLineDto = exports.PurchasePriceRowDto = exports.PurchasePriceRowLevelDto = exports.PurchaseAllocDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const bill_read_learn_1 = require("../../bill-read/bill-read.learn");
class PurchaseAllocDto {
    godownId;
    bucket;
    batchNo;
    mfgDate;
    expiryDate;
    mrp;
    salePrice;
    serialNo;
    warrantyTo;
    sizeId;
    colourId;
    model;
    qty;
    freeQty;
}
exports.PurchaseAllocDto = PurchaseAllocDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['SALEABLE', 'DAMAGED'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['SALEABLE', 'DAMAGED']),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "bucket", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "mfgDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseAllocDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseAllocDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "serialNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "warrantyTo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "sizeId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "colourId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], PurchaseAllocDto.prototype, "model", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseAllocDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseAllocDto.prototype, "freeQty", void 0);
class PurchasePriceRowLevelDto {
    level;
    price;
    wot;
    markupPerc;
    kept;
    typed;
}
exports.PurchasePriceRowLevelDto = PurchasePriceRowLevelDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: '1–4 = Price A–D (fixed.price_levels).' }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(4),
    __metadata("design:type", Number)
], PurchasePriceRowLevelDto.prototype, "level", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The price with tax (the item\'s sales GST), rounded to the row\'s R.Off.' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchasePriceRowLevelDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'The price w/o tax (the server works it again from the price).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowLevelDto.prototype, "wot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'What the card saves in ipm_price_x_markup_perc: the typed % (By % / By User), else what the price earns on the cost w/o tax.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowLevelDto.prototype, "markupPerc", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'The card\'s kept figure: % on a By % / By User row, ₹ on a By Rs row (with tax). Null = no figure yet.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowLevelDto.prototype, "kept", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The kept figure was typed (shown as typed on reopen).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchasePriceRowLevelDto.prototype, "typed", void 0);
class PurchasePriceRowDto {
    kind;
    uomId;
    unitName;
    ratio;
    unitFactor;
    ipmId;
    target;
    scopeLabel;
    mrp;
    salePrice;
    profitType;
    roundOff;
    costWot;
    cost;
    edited;
    levels;
    maxPrice;
    minPrice;
    locked;
    laterBill;
}
exports.PurchasePriceRowDto = PurchasePriceRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BOUGHT', 'CHAIN'] }),
    (0, class_validator_1.IsIn)(['BOUGHT', 'CHAIN']),
    __metadata("design:type", String)
], PurchasePriceRowDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'item_unit_conversion.iuc_id of the row\'s unit (a unit of the line\'s item).' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchasePriceRowDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'CHAIN: "÷ 12" / "× 24".' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "ratio", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'The row unit\'s factor to the base unit (as item-price-rows gives it).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "unitFactor", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'Echo of item-price-rows; the server sets it again at save.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "ipmId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['OWN', 'ALL', 'NONE'], nullable: true, description: 'Echo of item-price-rows; the server sets it again at save.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['OWN', 'ALL', 'NONE']),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "target", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'Echo of item-price-rows (not stored).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "scopeLabel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: "Echo of item-price-rows: the row's stock key MRP (not stored; the line's MRP is the key)." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: "Echo of item-price-rows: the row's sale price key (not stored)." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The row\'s Rule: By % / By Rs / By User (else PUR_PRICE_ROW_BAD).' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], PurchasePriceRowDto.prototype, "profitType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The row\'s R.Off: 0, 0.01, 0.05, 0.10, 0.50, 1.00 or 5.00 (else PUR_PRICE_ROW_BAD).' }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchasePriceRowDto.prototype, "roundOff", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The row\'s cost w/o tax (one of its unit) the prices were worked on.' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchasePriceRowDto.prototype, "costWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Cost with the item\'s sales GST (the server works it again).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchasePriceRowDto.prototype, "cost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'A figure of the row was typed on the bill.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchasePriceRowDto.prototype, "edited", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [PurchasePriceRowLevelDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(4),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchasePriceRowLevelDto),
    __metadata("design:type", Array)
], PurchasePriceRowDto.prototype, "levels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'MRP (ipm_max_price).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "maxPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'MIN (ipm_min_price).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "minPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Object, nullable: true, description: 'Echo of item-price-rows (not stored).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "locked", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Object, nullable: true, description: 'Echo of item-price-rows (not stored).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], PurchasePriceRowDto.prototype, "laterBill", void 0);
class PurchaseInvoiceLineDto {
    lineNo;
    itemId;
    uomId;
    grnItemId;
    grnItemAccYear;
    poItemId;
    sisterSaleItemId;
    sisterSaleItemAccYear;
    poItemAccYear;
    costIncl;
    billedQty;
    receivedQty;
    damagedQty;
    freeQty;
    billedCount;
    receivedCount;
    damagedCount;
    rate;
    discPct;
    discPerQty;
    discAmt;
    schPct;
    schPerQty;
    schAmt;
    extraDiscAmt;
    taxId;
    cessPct;
    cessPerUnit;
    weight;
    mrp;
    sellA;
    sellB;
    sellC;
    sellD;
    markupAPct;
    markupBPct;
    markupCPct;
    markupDPct;
    minPrice;
    remarks;
    srcQty;
    srcRate;
    allocs;
    priceRows;
}
exports.PurchaseInvoiceLineDto = PurchaseInvoiceLineDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'item_unit_conversion.iuc_id' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The GRN line this bill line bills (pur_grn_item.gri_id), whole. Unit, received / damaged / free and the batches come from it, locked; stock is already in (the bill revalues it — P13).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "grnItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "grnItemAccYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'DOC-04: the PO line this bill line receives (pur_order_item.poi_id) — goods came with the bill; the qty billed (base units) reduces what the PO still has pending and may not exceed it.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "poItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "DOC-08: the sister company sale line this purchase line pulls (sales.sale_bill_item.sbi_id) — see GET /purchase/sister-bills/lines." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "sisterSaleItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "sisterSaleItemAccYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "poItemAccYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'ENT-04: the cost per billed unit INCLUDING GST / cess, as typed — the rate is back-solved from it (after disc % and scheme %); the answer\'s line rate is the result.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "costIncl", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "billedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Defaults to billed − damaged.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "receivedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "damagedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "freeQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Meat shop step 2: birds on the supplier\'s bill. Read only for an item ticked Count with weight on a direct line (needed to Post).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "billedCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Birds that arrived alive. Defaults to billedCount − damagedCount.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "receivedCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Birds that arrived dead (their kg = damagedQty); Post writes them off.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "damagedCount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "rate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "discPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "discPerQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "discAmt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "schPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "schPerQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "schAmt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "extraDiscAmt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'tax_rate_master.tax_id — the GST % is read from it.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "taxId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "cessPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "cessPerUnit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "weight", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "sellA", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "sellB", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "sellC", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "sellD", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'ENT-18: markup % on the cost without tax; with no sellA the server prices Sell A from it (GST added).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "markupAPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'P8: as markupAPct, for Sell B — used only when sellB is empty.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "markupBPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'P8: as markupAPct, for Sell C — used only when sellC is empty.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "markupCPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'P8: as markupAPct, for Sell D — used only when sellD is empty.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceLineDto.prototype, "markupDPct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: "P9: the line's MSP (minimum selling price), as typed. Saved on the line (pii_min_price) only when sent; omitted = NULL on the line, and /validate shows the item's current minimum at this branch (minPrice). On Post, under the same price policy as Sell A–D, a saved MSP is written to item_price_master.ipm_min_price when it differs (0 = no minimum); NULL leaves it alone. Re-send a draft's piiMinPrice on re-save." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "minPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], PurchaseInvoiceLineDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'The PO / GRN qty the line was brought in with. Accepted so a screen can send back what it holds; the server works its own for a GRN / PO line (pii_src_qty) and keeps none for a direct line.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "srcQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'The PO / GRN rate — as srcQty (pii_src_rate).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Object)
], PurchaseInvoiceLineDto.prototype, "srcRate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [PurchaseAllocDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchaseAllocDto),
    __metadata("design:type", Array)
], PurchaseInvoiceLineDto.prototype, "allocs", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [PurchasePriceRowDto], description: 'PI item card prices (plan 2026-12-21 §5.2): the item card rows the line shows — the bought unit + the units that follow (GET item-price-rows). Omit = today\'s Sell A–D / Markup path. Post (Update cost and prices) writes them as held.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchasePriceRowDto),
    __metadata("design:type", Array)
], PurchaseInvoiceLineDto.prototype, "priceRows", void 0);
class PurchaseChargePayeeDto {
    partyId;
    amount;
}
exports.PurchaseChargePayeeDto = PurchaseChargePayeeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Ledger id (an employee\'s own ledger, a transporter …)' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseChargePayeeDto.prototype, "partyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseChargePayeeDto.prototype, "amount", void 0);
class PurchaseChargeDto {
    chgId;
    rate;
    amount;
    payees;
}
exports.PurchaseChargeDto = PurchaseChargeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'charge_master.chg_id (module P / B)' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseChargeDto.prototype, "chgId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Per-unit rate / % / fixed amount; default = the master\'s.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseChargeDto.prototype, "rate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'A typed amount wins over the method.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseChargeDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [PurchaseChargePayeeDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchaseChargePayeeDto),
    __metadata("design:type", Array)
], PurchaseChargeDto.prototype, "payees", void 0);
class PurchaseTransportDto {
    vehicleNo;
    driverName;
    mode;
    transporterId;
    transporterName;
    transporterGstin;
    lrNo;
    lrDate;
    distanceKm;
    remarks;
}
exports.PurchaseTransportDto = PurchaseTransportDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'pur_invoice.pi_vehicle_no. Omit = keep the saved one; null / blank = clear.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", Object)
], PurchaseTransportDto.prototype, "vehicleNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'pur_invoice.pi_driver_name. Omit = keep the saved one; null / blank = clear.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", Object)
], PurchaseTransportDto.prototype, "driverName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['ROAD', 'RAIL', 'AIR', 'SHIP'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['ROAD', 'RAIL', 'AIR', 'SHIP']),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'public.transporter_master.trn_id' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "transporterId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Typed name; default = the transporter master\'s name.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "transporterName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(15),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "transporterGstin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "lrNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "lrDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseTransportDto.prototype, "distanceKm", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], PurchaseTransportDto.prototype, "remarks", void 0);
class PurchaseInvoiceHeaderDto {
    piId;
    companyId;
    branchId;
    accYear;
    deviceId;
    sessionId;
    supplierId;
    supplierInvNo;
    supplierInvDate;
    docDate;
    goodsReceivedOn;
    godownId;
    mode;
    creditDays;
    invoiceAmountPrinted;
    tcsAmount;
    ewbNo;
    ewbDate;
    irn;
    ackNo;
    remarks;
    agentId;
    billFromGstin;
    transport;
    overrideWarnings;
    overrideReason;
    post;
    gstBill;
    receivedById;
}
exports.PurchaseInvoiceHeaderDto = PurchaseInvoiceHeaderDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Set to update a draft.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'fixed.device_master.dev_id — the number series.' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "sessionId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The supplier = its ledger (sup_id = led_id).' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "supplierInvNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "supplierInvDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Our entry / posting date.' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "goodsReceivedOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['CREDIT'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['CREDIT', 'CASH']),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceHeaderDto.prototype, "creditDays", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The bill total as printed — compared with net payable.' }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], PurchaseInvoiceHeaderDto.prototype, "invoiceAmountPrinted", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseInvoiceHeaderDto.prototype, "tcsAmount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(15),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "ewbNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "ewbDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "irn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "ackNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'purchase.pur_agent.pag_id (= the agent\'s ledger, Agents master menu 28). Omit / null = no agent.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], PurchaseInvoiceHeaderDto.prototype, "agentId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "Bill from: which of the supplier's GSTINs the bill is from (the master's, or one of its ledger's BILL_TO / BOTH addresses — see supplier-context billFrom[]). Default the master's. Its state against the place of supply decides CGST+SGST vs IGST." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(15),
    __metadata("design:type", Object)
], PurchaseInvoiceHeaderDto.prototype, "billFromGstin", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: PurchaseTransportDto, nullable: true, description: 'Omit = keep the saved band and vehicle / driver; null = remove the band and clear vehicle / driver; an object = write the band (all blank = remove) — its vehicleNo / driverName are kept when absent.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PurchaseTransportDto),
    __metadata("design:type", Object)
], PurchaseInvoiceHeaderDto.prototype, "transport", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'With post: go past the WARN items that need a right (needsRight = OVERRIDE, e.g. PUR_RATE_ABOVE_PO: no payment hold). Needs the Override right on menu 24; logged on the bill\'s trail.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchaseInvoiceHeaderDto.prototype, "overrideWarnings", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Why the warnings were overridden — kept in the trail.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], PurchaseInvoiceHeaderDto.prototype, "overrideReason", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Save and post in one transaction.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchaseInvoiceHeaderDto.prototype, "post", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true, description: "PI item card prices (plan 2026-12-21 §3.4) — 3.0's GST Bill tick. false = the supplier's bill carries no GST: every line and on-bill charge at 0 % GST / cess, no tax id, no input GST, reverse charge off. A COMPOSITION / UNREGISTERED supplier's bill is saved false whatever is sent; a sister-sale bill cannot be false (PUR_GST_BILL_LOCKED)." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchaseInvoiceHeaderDto.prototype, "gstBill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'Received by — an employee (public.employee_master.emp_id), else 422 PUR_RECEIVED_BY_NOT_FOUND. Omitted on a re-save = the saved one is kept; null = cleared.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], PurchaseInvoiceHeaderDto.prototype, "receivedById", void 0);
class SavePurchaseInvoiceDto {
    header;
    lines;
    charges;
    billRead;
}
exports.SavePurchaseInvoiceDto = SavePurchaseInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: PurchaseInvoiceHeaderDto }),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PurchaseInvoiceHeaderDto),
    __metadata("design:type", PurchaseInvoiceHeaderDto)
], SavePurchaseInvoiceDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [PurchaseInvoiceLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchaseInvoiceLineDto),
    __metadata("design:type", Array)
], SavePurchaseInvoiceDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [PurchaseChargeDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchaseChargeDto),
    __metadata("design:type", Array)
], SavePurchaseInvoiceDto.prototype, "charges", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: bill_read_learn_1.BillReadPostDto, description: 'Read bill: this bill was filled from a file. Acted on only when the bill is POSTED by this call, after the post has committed: the printed names are learned for the items the posted lines carry, and one log row is written. It never changes, stops or rolls back the bill; without it the call behaves exactly as before. On a draft save (header.post false) it is checked and dropped: send it again with the post.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => bill_read_learn_1.BillReadPostDto),
    __metadata("design:type", bill_read_learn_1.BillReadPostDto)
], SavePurchaseInvoiceDto.prototype, "billRead", void 0);
class GetPurchaseInvoiceQueryDto {
    piId;
    accYear;
}
exports.GetPurchaseInvoiceQueryDto = GetPurchaseInvoiceQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GetPurchaseInvoiceQueryDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], GetPurchaseInvoiceQueryDto.prototype, "accYear", void 0);
class PostPurchaseInvoiceDto {
    piId;
    accYear;
    overrideWarnings;
    overrideReason;
    billRead;
}
exports.PostPurchaseInvoiceDto = PostPurchaseInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PostPurchaseInvoiceDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PostPurchaseInvoiceDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Go past the WARN items that need a right (Override on menu 24); logged.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PostPurchaseInvoiceDto.prototype, "overrideWarnings", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], PostPurchaseInvoiceDto.prototype, "overrideReason", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: bill_read_learn_1.BillReadPostDto, description: 'Read bill: this bill was filled from a file. Acted on only when the bill is POSTED by this call, after the post has committed: the printed names are learned for the items the posted lines carry, and one log row is written. It never changes, stops or rolls back the bill; without it the call behaves exactly as before.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => bill_read_learn_1.BillReadPostDto),
    __metadata("design:type", bill_read_learn_1.BillReadPostDto)
], PostPurchaseInvoiceDto.prototype, "billRead", void 0);
class CancelPurchaseInvoiceDto {
    piId;
    accYear;
    reason;
}
exports.CancelPurchaseInvoiceDto = CancelPurchaseInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CancelPurchaseInvoiceDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], CancelPurchaseInvoiceDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], CancelPurchaseInvoiceDto.prototype, "reason", void 0);
const toIdList = (value) => {
    if (value === undefined || value === null)
        return undefined;
    const parts = Array.isArray(value) ? value.flatMap((v) => String(v).split(',')) : String(value).split(',');
    return parts.map((x) => x.trim()).filter((x) => x.length > 0);
};
class GrnLinesQueryDto {
    companyId;
    branchId;
    supplierId;
    piId;
    grnItemIds;
}
exports.GrnLinesQueryDto = GrnLinesQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLinesQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLinesQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLinesQueryDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The draft being edited — its own GRN lines are listed as free.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLinesQueryDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, description: 'Pending GRNs PE-S2 (Make bill → openFromGrnLines): only these GRN lines (pur_grn_item.gri_id), a comma list. Omit = every pending line of the supplier and of SUPPLIER NOT KNOWN.',
        example: '01a2…,01a3…' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => toIdList(value)),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], GrnLinesQueryDto.prototype, "grnItemIds", void 0);
class PurchaseInvoiceHoldDto {
    piId;
    accYear;
    hold;
    reason;
}
exports.PurchaseInvoiceHoldDto = PurchaseInvoiceHoldDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseInvoiceHoldDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseInvoiceHoldDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'true = put on payment hold; false = release (needs the Override right on menu 24).' }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PurchaseInvoiceHoldDto.prototype, "hold", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Why — kept on the bill and in its trail.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], PurchaseInvoiceHoldDto.prototype, "reason", void 0);
class PurchaseItemPriceRowsQueryDto {
    companyId;
    branchId;
    itemId;
    uomId;
    mrp;
    salePrice;
    piId;
    accYear;
    docDate;
}
exports.PurchaseItemPriceRowsQueryDto = PurchaseItemPriceRowsQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'item_unit_conversion.iuc_id — the unit the line buys in.' }),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "The line's MRP (a stock-bucket item gets its bucket's row)." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseItemPriceRowsQueryDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "The line's sale price key (a sale-price-tracked item)." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseItemPriceRowsQueryDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The draft being edited (its own lines are not a later bill).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "The bill's date (YYYY-MM-DD), for the later-bill test. Default: the draft's, else today." }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], PurchaseItemPriceRowsQueryDto.prototype, "docDate", void 0);
class PurchaseSettingsQueryDto {
    companyId;
    branchId;
}
exports.PurchaseSettingsQueryDto = PurchaseSettingsQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseSettingsQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseSettingsQueryDto.prototype, "branchId", void 0);
//# sourceMappingURL=save-purchase-invoice.dto.js.map