import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { NullableStringStrict, OptionalBoolean, OptionalUuid, RequiredUuid, TrimmedString } from 'src/common/dto/dtoDecorators';

/**
 * WhatsApp plan §5.3 — request bodies and queries of /api/v1/whatsapp/*.
 * Every key a client sends is declared (forbidNonWhitelisted).
 */

const ACC_YEAR = /^\d{4}-\d{4}$/;
/** The documents this build sends (receipts later). */
export const WA_DOC_TYPE_VALUES = ['SALE_BILL', 'SALES_ORDER'] as const;

export class WaCompanyDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;
}

export class WaActivateDto extends WaCompanyDto {
  @ApiProperty({ description: "VK's one-time activation code (case, spaces and dashes ignored)", example: 'ABCD-EFGH-JKMN-PQRS' })
  @TrimmedString(40)
  @IsNotEmpty()
  activationCode!: string;

  @ApiPropertyOptional({
    description:
      'Use this code although the company is already activated here (VK re-key / recovery). Without it a healthy ' +
      'activation answers 409 WA_ALREADY_ACTIVATED and the code is not spent.',
  })
  @OptionalBoolean()
  replace?: boolean;
}

export class WaDisconnectDto extends WaCompanyDto {
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @NullableStringStrict(200)
  reason?: string | null;
}

export class WaTestDto extends WaCompanyDto {
  @ApiProperty({ example: '919865322154', description: 'A mobile number: 10 digits, or + and the country code' })
  @TrimmedString(40)
  @IsNotEmpty()
  phone!: string;
}

export class WaOnPostTickDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  vchrTypeId!: number;

  @ApiProperty()
  @IsBoolean()
  on!: boolean;
}

/**
 * Settings: every value is judged by the service (WA_SETTING_INVALID with
 * field = the key), so the declared type is loose on purpose.
 */
export class WaSettingsSaveDto extends WaCompanyDto {
  @ApiPropertyOptional({ type: String, enum: ['en', 'ta'] })
  @IsOptional()
  defaultLanguage?: unknown;

  @ApiPropertyOptional({ type: String, example: '0.115', description: 'Decimal string or number, 0 to 9999, ≤ 4 decimals' })
  @IsOptional()
  ratePerMessage?: unknown;

  @ApiPropertyOptional({ type: String, example: '0.8631', description: 'A coupon: decimal string or number, 0 to 9999, ≤ 4 decimals' })
  @IsOptional()
  ratePerOffer?: unknown;

  @ApiPropertyOptional({ type: String, example: '18', description: '0–100, ≤ 2 decimals' })
  @IsOptional()
  rateGstPercent?: unknown;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  fallbackClickToChat?: unknown;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 10 })
  @IsOptional()
  logRetentionYears?: unknown;

  @ApiPropertyOptional({
    type: [WaOnPostTickDto],
    description: "WhatsApp on Post ticks, saved as this company's whatsapp.on_post_types (Sales Bill (3) and Sales Order (4) in this build; 3 covers the shop's own bill types)",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => WaOnPostTickDto)
  onPostTypes?: WaOnPostTickDto[];
}

/** One document: what a send and the look before it name. */
export class WaDocumentDto extends WaCompanyDto {
  @ApiProperty({ format: 'uuid', description: "The sender's branch" })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ enum: WA_DOC_TYPE_VALUES })
  @IsIn(WA_DOC_TYPE_VALUES)
  docType!: (typeof WA_DOC_TYPE_VALUES)[number];

  @ApiProperty({ format: 'uuid', description: 'sb_id / so_id' })
  @RequiredUuid()
  docId!: string;

  @ApiProperty({ example: '2026-2027' })
  @IsString()
  @Matches(ACC_YEAR)
  docAccYear!: string;
}

export class WaSendDto extends WaDocumentDto {
  @ApiPropertyOptional({ description: 'A number typed in the send popup: goes first, never copied to the master' })
  @NullableStringStrict(40)
  phone?: string | null;

  @ApiPropertyOptional({ enum: ['en', 'ta'], nullable: true })
  @IsOptional()
  @IsIn(['en', 'ta'])
  lang?: string | null;

  @ApiPropertyOptional({
    description: 'Send again to a number it went to or may have gone to (answer to 409 WA_ALREADY_DELIVERED / WA_MAYBE_SENT)',
  })
  @OptionalBoolean()
  confirmResend?: boolean;

  @ApiPropertyOptional({ description: 'Send a bill before its e-invoice is made (answer to 409 WA_EINVOICE_PENDING)' })
  @OptionalBoolean()
  confirmWithoutIrn?: boolean;
}

export class WaRetryDto extends WaCompanyDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  wmlId!: string;

  @ApiProperty({ example: '2026-2027' })
  @IsString()
  @Matches(ACC_YEAR)
  accYear!: string;

  @ApiPropertyOptional({ description: 'Send again one that went or may have gone (answer to 409 WA_ALREADY_DELIVERED / WA_MAYBE_SENT)' })
  @OptionalBoolean()
  confirmResend?: boolean;

  @ApiPropertyOptional({ description: 'Send a bill before its e-invoice is made (answer to 409 WA_EINVOICE_PENDING)' })
  @OptionalBoolean()
  confirmWithoutIrn?: boolean;
}

export class WaStoppedQueryDto extends WaCompanyDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'The customer or supplier (led_id)' })
  @OptionalUuid()
  partyId?: string;

  @ApiPropertyOptional({ description: 'The number a message would go to, as typed. Without it: all numbers of the party' })
  @NullableStringStrict(40)
  phone?: string | null;
}

export class WaAllowAgainDto extends WaCompanyDto {
  @ApiProperty({ format: 'uuid', description: 'The customer or supplier (led_id)' })
  @RequiredUuid()
  partyId!: string;

  @ApiProperty({ type: Boolean, description: 'true = the user confirmed that he asked for it; else 400 WA_ALLOW_AGAIN_CONFIRM' })
  @IsOptional()
  customerAsked?: unknown;
}
