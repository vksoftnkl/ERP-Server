import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LedGstPartyRegType,
  LedItcEligibility,
  LedObType,
} from '../types/account-ledger-master-enum';
import { AccLedgerProfile } from '../../accGroupMaster/types/acc-group-master-enum';
import { LedgerBankAccountPayloadDto } from '../../ledgerBankAccount/dto/ledger-bank-account-response.dto';
export class AccountLedgerMasterErrorFieldDto {
  @ApiProperty({ example: 'ledName' })
  field!: string;

  @ApiProperty({ example: 'Duplicate ledName is not allowed for this company and group' })
  message!: string;
}
export class AccountLedgerMasterErrorResponseDto {
  @ApiProperty({ example: false })
  success!: false;
  @ApiProperty({ example: 'Validation failed' })
  message!: string;
  @ApiProperty({ type: AccountLedgerMasterErrorFieldDto, isArray: true })
  errors!: AccountLedgerMasterErrorFieldDto[];
}
export class AccountLedgerMasterPayloadDto {
  @ApiProperty({ format: 'uuid' })
  ledId!: string;
  @ApiPropertyOptional({ nullable: true })
  ledCompanyId!: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Name of the company' })
  ledCompanyName!: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  ledBranchId!: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Name of the branch' })
  ledBranchName!: string | null;
  @ApiProperty({ format: 'uuid' })
  ledGroupId!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Name of the account group' })
  ledGroupName!: string | null;
  @ApiPropertyOptional({
    enum: AccLedgerProfile,
    enumName: 'AccLedgerProfile',
    nullable: true,
    description: 'Ledger profile inherited from the account group',
  })
  ledGroupLedgerProfile!: AccLedgerProfile | null;
  @ApiProperty({ maxLength: 200 })
  ledName!: string;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  ledAlias!: string | null;
  @ApiPropertyOptional({ maxLength: 50, nullable: true })
  ledShort!: string | null;
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  ledTallyName!: string | null;
  @ApiPropertyOptional({ maxLength: 150, nullable: true })
  ledTallyGroupName!: string | null;
  @ApiPropertyOptional({ maxLength: 64, nullable: true })
  ledTallyGuid!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Tally master id (BigInt serialized as string)',
  })
  ledTallyMasterId!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Tally alter id (BigInt serialized as string)',
  })
  ledTallyAlterId!: string | null;
  @ApiProperty()
  ledCategory!: string;
  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  ledLedgerType!: string | null;
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  ledMailingName!: string | null;
  @ApiProperty()
  ledIsBillByBill!: boolean;
  @ApiProperty()
  ledIsCostCenterReq!: boolean;
  @ApiProperty()
  ledIsInterestApplicable!: boolean;
  @ApiPropertyOptional({ nullable: true })
  ledInterestRate!: number | null;
  @ApiPropertyOptional({ nullable: true })
  ledContactPerson!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledEmail!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledTel!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledPhone1!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledPhone2!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledWhatsappNo!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledAddr1!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledAddr2!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledAddr3!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledCity!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledDistrict!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledStateName!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledStateCode!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledPin!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledCountry!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionName!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionAddr1!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionAddr2!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionAddr3!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionCity!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionDistrict!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionStateName!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledRegionCountry!: string | null;
  @ApiPropertyOptional({
    enum: LedGstPartyRegType,
    enumName: 'LedGstPartyRegType',
    nullable: true,
  })
  ledGstPartyRegType!: LedGstPartyRegType | null;
  @ApiPropertyOptional({ nullable: true })
  ledGstinNo!: string | null;
  @ApiPropertyOptional({ nullable: true })
  ledPanNo!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ledAadharNo!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ledEcommerceGstin!: string | null;

  @ApiProperty()
  ledIsSez!: boolean;

  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  ledTypeOfSupply!: string | null;

  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  ledHsnSac!: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'The inventory.tax_rate_master row this ledger carries when it appears as a taxable ' +
      'line. Null on a party or bank ledger.',
  })
  ledTaxId!: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Name of the tax rate' })
  ledTaxName!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Total GST rate of ledTaxId — 18 means 18%, charged as 9+9 locally',
  })
  ledTaxRatePerc!: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Taxability of ledTaxId (TAXABLE | EXEMPT | NIL_RATED | NON_GST | ZERO_RATED). ' +
      'Read-only; it lives on the rate, not on the ledger.',
  })
  ledTaxTaxability!: string | null;

  @ApiPropertyOptional({ maxLength: 30, nullable: true })
  ledGstPartyType!: string | null;

  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  ledTanNo!: string | null;

  @ApiPropertyOptional({ maxLength: 21, nullable: true })
  ledCin!: string | null;

  @ApiPropertyOptional({ maxLength: 25, nullable: true })
  ledUdyamNo!: string | null;

  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  ledMsmeType!: string | null;

  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  ledGstDutyHead!: string | null;

  @ApiPropertyOptional({ maxLength: 15, nullable: true })
  ledRoundingMethod!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ledRoundingLimit!: number | null;

  @ApiProperty()
  ledIsTdsApplicable!: boolean;

  @ApiPropertyOptional({ maxLength: 40, nullable: true })
  ledTdsDeducteeType!: string | null;

  @ApiPropertyOptional({ maxLength: 80, nullable: true })
  ledTdsNatureOfPayment!: string | null;

  @ApiProperty()
  ledIsTcsApplicable!: boolean;

  @ApiPropertyOptional({
    enum: LedItcEligibility,
    enumName: 'LedItcEligibility',
    nullable: true,
    description:
      'GST input tax credit eligibility. Drives GSTR-3B 4(A) vs 4(D). Null on a ledger ' +
      'with no ITC question to answer.',
  })
  ledItcEligibility!: LedItcEligibility | null;

  @ApiProperty({
    description:
      'This party or expense attracts reverse charge; the document flag defaults from it.',
  })
  ledIsReverseCharge!: boolean;

  // The six below are READ-ONLY (§3.1): they are absent from the save DTO because a
  // shared ledger spans every company and cannot carry one balance. Opening balances
  // live in accounts.acc_opening_balance, keyed on company + branch + acc_year.
  @ApiProperty()
  ledObAmount!: number;

  @ApiProperty({
    enum: LedObType,
    enumName: 'LedObType',
  })
  ledObType!: LedObType;

  @ApiPropertyOptional({ nullable: true })
  ledObAsOn!: string | null;

  @ApiProperty()
  ledTotalDr!: number;

  @ApiProperty()
  ledTotalCr!: number;

  @ApiProperty()
  ledTotalBalance!: number;

  @ApiPropertyOptional({ nullable: true })
  ledSortOrder!: number | null;

  @ApiProperty()
  ledIsActive!: boolean;

  @ApiProperty()
  ledIsDeleted!: boolean;

  @ApiProperty()
  ledAllowEdit!: boolean;

  @ApiProperty()
  ledIsEntry!: boolean;

  @ApiProperty()
  ledAllowSms!: boolean;

  @ApiPropertyOptional({ nullable: true })
  ledRemarks!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ledSyncDate!: string | null;

  @ApiProperty()
  ledCreatedOn!: string;

  @ApiPropertyOptional({ nullable: true })
  ledCreatedBy!: string | null;

  @ApiProperty()
  ledModifiedOn!: string;

  @ApiPropertyOptional({ nullable: true })
  ledModifiedBy!: string | null;

  @ApiProperty({ type: LedgerBankAccountPayloadDto, isArray: true })
  ledgerBankAccount!: LedgerBankAccountPayloadDto[];

  @ApiPropertyOptional({
    type: () => LedgerOwnerDto,
    isArray: true,
    description:
      'Single get only: the live masters owning the ledger. Not empty = edit / delete it in that master ' +
      '(the ledger route answers LEDGER_OWNED_BY_MASTER).',
  })
  ledOwners?: LedgerOwnerDto[];
}

export class LedgerOwnerDto {
  @ApiProperty({ example: 'employee' })
  role!: string;

  @ApiProperty({ example: 'Suresh Krishna' })
  name!: string;

  @ApiProperty({ example: 'Employee' })
  master!: string;
}

export class AccountLedgerMasterDeleteResultDto {
  @ApiProperty({ format: 'uuid' })
  ledId!: string;

  @ApiProperty({ example: true })
  deleted!: true;
}

export class AccountLedgerMasterSuccessSingleDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Account ledger fetched successfully' })
  message!: string;

  @ApiProperty({ type: AccountLedgerMasterPayloadDto })
  data!: AccountLedgerMasterPayloadDto;
}

export class AccountLedgerMasterSuccessDeleteDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Account ledger deleted successfully' })
  message!: string;

  @ApiProperty({ type: AccountLedgerMasterDeleteResultDto })
  data!: AccountLedgerMasterDeleteResultDto;
}

export class AccountLedgerMasterSuccessListDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Account ledgers saved successfully' })
  message!: string;

  @ApiProperty({ type: AccountLedgerMasterPayloadDto, isArray: true })
  data!: AccountLedgerMasterPayloadDto[];
}

export class AccountLedgerMasterBankAccountSingleDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Ledger bank account fetched successfully' })
  message!: string;

  @ApiProperty({ type: LedgerBankAccountPayloadDto })
  data!: LedgerBankAccountPayloadDto;
}

export class AccountLedgerMasterBankAccountListDataDto {
  @ApiProperty({ type: LedgerBankAccountPayloadDto, isArray: true })
  data!: LedgerBankAccountPayloadDto[];

  @ApiProperty({ example: 2, description: 'Number of active bank accounts for the ledger' })
  total!: number;
}

export class AccountLedgerMasterBankAccountListDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Ledger bank accounts fetched successfully' })
  message!: string;

  @ApiProperty({ type: AccountLedgerMasterBankAccountListDataDto })
  data!: AccountLedgerMasterBankAccountListDataDto;
}

export class AccountLedgerMasterBankAccountsDeleteResultDto {
  @ApiProperty({ format: 'uuid' })
  lbaId!: string;

  @ApiProperty({ example: true })
  deleted!: true;
}

export class AccountLedgerMasterBankAccountsDeleteDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Ledger bank account deleted successfully' })
  message!: string;

  @ApiProperty({ type: AccountLedgerMasterBankAccountsDeleteResultDto })
  data!: AccountLedgerMasterBankAccountsDeleteResultDto;
}
