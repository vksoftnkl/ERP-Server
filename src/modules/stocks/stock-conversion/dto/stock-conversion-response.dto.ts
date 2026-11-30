import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Swagger only: the one document shape every /stock/conversion route answers with (plan §10.2;
 * the TypeScript is ScvDocument in stock-conversion.present.ts). Numbers are JSON numbers, dates
 * YYYY-MM-DD, instants ISO with +05:30.
 */
class ScvHeaderResponseDto {
  @ApiProperty({ format: 'uuid', nullable: true }) scvId!: string | null;
  @ApiProperty({ example: '2026-2027' }) accYear!: string;
  @ApiProperty({ format: 'uuid' }) companyId!: string;
  @ApiProperty({ format: 'uuid' }) branchId!: string;
  @ApiProperty({ format: 'uuid' }) deviceId!: string;
  @ApiProperty({ nullable: true, example: 'D14' }) deviceCode!: string | null;
  @ApiProperty({ enum: ['MAKE', 'BREAK'] }) mode!: string;
  @ApiProperty({ enum: ['REPACK', 'MAKE', 'BREAK'] }) title!: string;
  @ApiProperty({ nullable: true }) slno!: number | null;
  @ApiProperty({ nullable: true, example: 'SCV/2026-2027/D14/00012' }) refno!: string | null;
  @ApiProperty() docDate!: string;
  @ApiProperty({ nullable: true }) docDatetime!: string | null;
  @ApiProperty({ format: 'uuid' }) toGodownId!: string;
  @ApiProperty({ nullable: true }) toGodownName!: string | null;
  @ApiProperty({ nullable: true }) fromGodownId!: string | null;
  @ApiProperty({ nullable: true }) fromGodownName!: string | null;
  @ApiProperty({ nullable: true }) packedByEmpId!: string | null;
  @ApiProperty({ nullable: true }) packedByName!: string | null;
  @ApiProperty({ nullable: true }) remarks!: string | null;
  @ApiProperty({ nullable: true, enum: ['DRAFT', 'POSTED', 'CANCELLED'] }) status!: string | null;
  @ApiProperty({ nullable: true }) versionNo!: number | null;
  @ApiProperty({ nullable: true }) postedOn!: string | null;
  @ApiProperty({ nullable: true }) cancelledOn!: string | null;
  @ApiProperty({ nullable: true }) cancelReason!: string | null;
  @ApiProperty({ nullable: true }) outSvhId!: string | null;
  @ApiProperty({ nullable: true }) inSvhId!: string | null;
  @ApiProperty({ nullable: true }) accountsVoucherId!: string | null;
}

class ScvTotalsResponseDto {
  @ApiProperty() lines!: number;
  @ApiProperty() inputs!: number;
  @ApiProperty() madeQty!: number;
  @ApiProperty() madeValue!: number;
  @ApiProperty() inputValue!: number;
  @ApiProperty() packingValue!: number;
  @ApiProperty() scrapValue!: number;
  @ApiProperty() writtenOffValue!: number;
  @ApiProperty() backValue!: number;
  @ApiProperty() outValue!: number;
  @ApiProperty() backScaled!: boolean;
}

class ScvDocumentResponseDto {
  @ApiProperty({ type: ScvHeaderResponseDto }) header!: ScvHeaderResponseDto;
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description:
      'lineId, lineNo, itemId, itemName, itemCode, unitId, unitName, isPack, inputText, inputItemId (a one-input Make line: its input; else null), inputPer1, qty, inputNeeded, inputUnitName, batchNo, packedOn, expiryDate, expirySuggested, expiryCap, expiryCapFrom { lotId, batchNo, expiryDate, itemName }, packingRate, packingValue (packing in the line value, the rounding paisa included), costRate, costRateWithGst, value, taxPerc, mrp, price, newMrp, newPrice, onShelf (null on a POSTED / CANCELLED entry), shelfMin, stickers, lotId, inStock (Break; null on a POSTED / CANCELLED entry; Make null), choices [ { recipeLineNo, inputItemId, inputName, options [ { inputItemId, inputName, choiceNo, stockQty } ] } ], srcConversion { scvId, accYear, refno, docDate } (Break), problem',
  })
  items!: object[];
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description:
      'Make (What goes in): rowNo, inputItemId, inputName, unitName, forText, fromGodownId, fromGodownName, fromRule (SENT | OWN_ROW | BULK_GODOWN | TO_GODOWN; STORED on a posted / cancelled entry), inStock (Make: stock a Make may take, lots expired before the entry date left out; null on a POSTED / CANCELLED entry; Break: always null), allowsNegative, needed, actualUsed (as typed; null = blank), actualUsedDefault (what blank means: needed + sameMaterialScrap; Break null), sameMaterialScrap, lossQty, lossPct, allowedPct, allowedQty, check (WITHIN | ABOVE | SHORT), shortBy, canMake, lots [ { lotId, batchNo, expiryDate, qty } ], costRate, value, scrapValue, writtenOffQty, writtenOffValue, intoItems, perUnitMade, bucket. Break (What comes back): the same keys with per1 (null on a POSTED / CANCELLED entry), backDefault, back, bucket (SALEABLE | EXPIRED), costRate = cost back, value; fromGodownId = the godown it comes back to (fromRule BACK_TO).',
  })
  inputs!: object[];
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: 'lineNo, itemId, itemName, fromInputItemId, fromInputName, sameMaterial, unitName, qty, rate, value, intoGodownId, intoGodownName, suggested, lotId',
  })
  scrap!: object[];
  @ApiProperty({ type: ScvTotalsResponseDto }) totals!: ScvTotalsResponseDto;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'aboveLoss [ { inputItemId, lossPct, allowedPct, writtenOffQty, writtenOffValue } ], belowCost [ { lineNo, price, costWithGst } ], short [ { inputItemId, shortBy, canMake, lineNo, allowsNegative } ], canMake [ { lineNo, qty } ]',
  })
  checks!: object;
  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'object' },
    description: '/validate only: { code, field, line, message, params, rule?, status, stage (SAVE | POST), confirmable, user { title, line, todo } }',
  })
  problems?: object[];
  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'object' },
    description: '/cancel, /post and /save with post: true: the Q4 price notes { code, field, lineNo, message, params, rule?, user }. /cancel: PUR_PRICE_RESTORED / PUR_PRICE_KEPT_ON_CANCEL. /post: PUR_PRICE_KEPT_NEWER (field items.N; params n, item, unit, when, who, source) for a typed price another writer beat; usually empty.',
  })
  notes?: object[];
}

export class StockConversionDocumentResponseDto {
  @ApiProperty({ example: true }) success!: boolean;
  @ApiProperty() message!: string;
  @ApiProperty({ type: ScvDocumentResponseDto }) data!: ScvDocumentResponseDto;
}
