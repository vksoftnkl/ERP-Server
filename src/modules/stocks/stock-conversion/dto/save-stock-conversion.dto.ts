import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, Matches, ValidateNested } from 'class-validator';
import {
  NullableInteger,
  NullableNumber,
  NullableStringStrict,
  NullableUuid,
  OptionalUuid,
  RequiredInteger,
  RequiredNumber,
  RequiredUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';
import { SCV_MODES, type ScvMode } from '../stock-conversion.constants';

/**
 * Kit phase 1 B1 — the body of POST /stock/conversion/save and /validate (plan §10.1). Every key
 * the screen sends is declared (the house pipe refuses an unknown one). Quantities are the base
 * unit; money and rates w/o GST. `null` and an absent key mean the same: the server's default.
 */

const MAX_LINES = 500;
const ACC_YEAR = /^\d{4}-\d{4}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ScvChoiceDto {
  @ApiProperty({ minimum: 1, description: 'The recipe line (item_recipe_input.iri_line_no) of the "or" pick.' })
  @RequiredInteger(1)
  recipeLineNo!: number;

  @ApiProperty({ format: 'uuid', description: 'The input picked: one of that line\'s choices (Q19).' })
  @RequiredUuid()
  inputItemId!: string;
}

export class ScvItemDto {
  @ApiProperty({ minimum: 1, description: 'Sent, but numbered by the server in the order sent (the answer\'s lineNo; a Qty-0 line is stored with no gap).' })
  @RequiredInteger(1)
  lineNo!: number;

  @ApiProperty({ format: 'uuid', description: 'Make: the item made. Break: the item broken.' })
  @RequiredUuid()
  itemId!: string;

  @ApiProperty({ minimum: 0, description: 'Qty to make / to break, base unit. 0 = the line is dropped at save.' })
  @RequiredNumber(0)
  qty!: number;

  @ApiPropertyOptional({ nullable: true, maxLength: 100, description: 'Make: blank = the entry\'s number (D14-00012).' })
  @NullableStringStrict(100)
  batchNo?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2027-05-23', description: 'Make: a typed expiry (never later than the input lots inside). Blank = suggested.' })
  @IsOptional()
  @Matches(DAY, { message: 'expiryDate must be YYYY-MM-DD' })
  expiryDate?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Make: packing per 1 base unit w/o GST. Blank = the item\'s Made from packing charge.' })
  @NullableNumber(0)
  packingRate?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Make (Q4): a typed MRP; at post it becomes the item\'s MRP at this branch.' })
  @NullableNumber(0)
  newMrp?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Make (Q4): a typed RET (level 2); at post it becomes the price at this branch.' })
  @NullableNumber(0)
  newPrice?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Make: pack labels to print, 0..qty. Blank = qty when the item is ticked Sticker, else 0.' })
  @NullableInteger(0)
  stickers?: number | null;

  @ApiPropertyOptional({ type: [ScvChoiceDto], description: 'Make: the "or" picks (Q19); a recipe line not named takes its first choice.' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScvChoiceDto)
  choices?: ScvChoiceDto[];

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Break: the lot broken (grid 228).' })
  @NullableUuid()
  lotId?: string | null;
}

export class ScvInputDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  inputItemId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Blank = its own bulk godown row, else the branch\'s Bulk godown (a bulk), else the To godown (Q15 / Q18).' })
  @NullableUuid()
  fromGodownId?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Actual used, base unit. Blank = needed + same-material scrap back.' })
  @NullableNumber(0)
  actualUsed?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, description: 'An item counted with weight (live birds): how many went in. actualUsed blank then = count × the last receipt\'s kg each. Ignored for other items.' })
  @NullableInteger(1)
  count?: number | null;
}

export class ScvScrapDto {
  @ApiProperty({ minimum: 1, description: 'Sent, but numbered by the server in the order sent (the answer\'s lineNo; a Qty-0 line is stored with no gap).' })
  @RequiredInteger(1)
  lineNo!: number;

  @ApiProperty({ format: 'uuid', description: 'An item ticked Scrap (dropdown 85).' })
  @RequiredUuid()
  itemId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'The input it came off (its value comes off that input\'s items). Blank on a one-input Make = that input.' })
  @NullableUuid()
  fromInputItemId?: string | null;

  @ApiProperty({ minimum: 0, description: 'Base unit. 0 = dropped at save; a 0 line for the empty-bag item also stops its suggestion (N4).' })
  @RequiredNumber(0)
  qty!: number;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'w/o GST per base unit. Blank = the item\'s Scrap rate (none = 0).' })
  @NullableNumber(0)
  rate?: number | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Blank = the input\'s From godown (Make), the Inputs back to godown (Break).' })
  @NullableUuid()
  intoGodownId?: string | null;

  @ApiPropertyOptional({ description: 'Echoed back from the answer: the line was the empty-bag suggestion (N4). Kept on the row.' })
  @IsOptional()
  @IsBoolean()
  suggested?: boolean;
}

export class ScvBackDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  inputItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'The lot it goes back to (as the answer\'s inputs[].lots[0].lotId).' })
  @RequiredUuid()
  lotId!: string;

  @ApiProperty({ minimum: 0, description: 'Back, base unit: at most the default (SCV_BREAK_BACK_ABOVE).' })
  @RequiredNumber(0)
  back!: number;
}

export class ScvHeaderDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'A saved DRAFT to update; absent = a new entry.' })
  @OptionalUuid()
  scvId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'A NEW entry\'s own id (uuidv7) minted by the client: the same save sent again answers the entry already made instead of making a second one.' })
  @OptionalUuid()
  newScvId?: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ format: 'uuid', description: 'fixed.device_master: the number series (per device).' })
  @RequiredUuid()
  deviceId!: string;

  @ApiProperty({ enum: SCV_MODES, description: 'Fixed once saved (SCV_MODE_LOCKED).' })
  @IsIn(SCV_MODES as readonly string[], { message: `mode must be one of ${SCV_MODES.join(', ')}` })
  mode!: ScvMode;

  @ApiProperty({ example: '2026-11-24' })
  @TrimmedString(10)
  @Matches(DAY, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiProperty({ format: 'uuid', description: 'Make: where the items made go. Break: where the inputs come back to.' })
  @RequiredUuid()
  toGodownId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Break: where the items broken are (required for a Break).' })
  @NullableUuid()
  fromGodownId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  packedByEmpId?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 250 })
  @NullableStringStrict(250)
  remarks?: string | null;

  @ApiPropertyOptional({ description: 'Save and post in one call (needs Post on menu 43 too).' })
  @IsOptional()
  @IsBoolean()
  post?: boolean;

  @ApiPropertyOptional({ description: 'Post anyway past SCV_LOSS_ABOVE_ALLOWED (Q1 b).' })
  @IsOptional()
  @IsBoolean()
  confirmAboveLoss?: boolean;

  @ApiPropertyOptional({ description: 'Post past SCV_PRICE_BELOW_COST under inventory.below_cost_price = warning.' })
  @IsOptional()
  @IsBoolean()
  confirmBelowCost?: boolean;

  @ApiPropertyOptional({ description: 'Post past SCV_COUNT_KG_OUTSIDE (a typed live kg outside the item\'s kg a bird).' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerCount?: boolean;
}

export class SaveStockConversionDto {
  @ApiProperty({ type: ScvHeaderDto })
  @ValidateNested()
  @Type(() => ScvHeaderDto)
  header!: ScvHeaderDto;

  @ApiProperty({ type: [ScvItemDto], description: 'Make: the items made. Break: the items broken.' })
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ScvItemDto)
  items!: ScvItemDto[];

  @ApiPropertyOptional({ type: [ScvInputDto], description: 'Make: per input row (From godown, Actual used). Rows of inputs no line uses are ignored.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ScvInputDto)
  inputs?: ScvInputDto[];

  @ApiPropertyOptional({ type: [ScvScrapDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ScvScrapDto)
  scrap?: ScvScrapDto[];

  @ApiPropertyOptional({ type: [ScvBackDto], description: 'Break: what comes back per input × lot (absent = the default).' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ScvBackDto)
  back?: ScvBackDto[];
}

/** POST /stock/conversion/post. */
export class PostStockConversionDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  scvId!: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmAboveLoss?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmBelowCost?: boolean;

  @ApiPropertyOptional({ description: 'Post past SCV_COUNT_KG_OUTSIDE (a typed live kg outside the item\'s kg a bird).' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerCount?: boolean;
}

/** POST /stock/conversion/cancel. A blank reason is SCV_CANCEL_REASON_REQUIRED (422). */
export class CancelStockConversionDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  scvId!: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 250 })
  @NullableStringStrict(250)
  reason?: string | null;
}

/** GET /stock/conversion/get. */
export class GetStockConversionQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  scvId!: string;
}

/** GET /stock/cleaning/setup and /stock/cleaning/day. */
export class StockCleaningQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ example: '2026-12-25' })
  @TrimmedString(10)
  @Matches(DAY, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;
}
