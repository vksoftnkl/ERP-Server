import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, Matches } from 'class-validator';
import { RequiredUuid, TrimmedString } from 'src/common/dto/dtoDecorators';
import { TXN_DOC_TYPES, type TxnDocType } from '../txn-adjacent.registry';

/**
 * PO rework C17 — `GET /txn/find`: open a document by its number, typed or
 * scanned. The same registry as `/txn/adjacent`; its own DTO.
 */
export class TxnFindQueryDto {
  @ApiProperty({ enum: TXN_DOC_TYPES, example: 'PURCHASE_ORDER' })
  @IsIn(TXN_DOC_TYPES)
  docType!: TxnDocType;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-2027', description: 'The year — the partition searched.' })
  @Matches(/^\d{4}-\d{4}$/)
  accYear!: string;

  @ApiProperty({
    example: '711',
    minLength: 1,
    maxLength: 60,
    description:
      'The number as printed / scanned (PO/2026-2027/D14/00711, any case), or its last digits ' +
      '(711 or 00711 finds every number whose serial is 711: …/D14/00711, …/D8/00711).',
  })
  @TrimmedString(60)
  @IsNotEmpty()
  number!: string;
}

export class TxnFindMatchDto {
  @ApiProperty({ format: 'uuid' }) docId!: string;
  @ApiProperty({ example: '2026-2027' }) accYear!: string;
  @ApiProperty({ example: 'PO/2026-2027/D14/00711' }) refno!: string;
  @ApiProperty({ example: '2026-11-30' }) docDate!: string;
  @ApiProperty({ example: 'POSTED' }) status!: string;
}

export class TxnFindPayloadDto {
  @ApiProperty({
    type: [TxnFindMatchDto],
    description:
      'An exact number (any case) when there is one; else every number ending in the typed serial. ' +
      'Newest first, at most 10. Never empty: no match is a 404.',
  })
  matches!: TxnFindMatchDto[];
}

export class TxnFindSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: TxnFindPayloadDto }) data!: TxnFindPayloadDto;
}
