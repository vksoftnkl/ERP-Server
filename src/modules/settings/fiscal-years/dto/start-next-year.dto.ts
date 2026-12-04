import { ApiProperty } from '@nestjs/swagger';
import { RequiredUuid } from '../../../../common/dto/dtoDecorators';

/** POST /fiscal-years/start-next — the company whose next year to start. */
export class StartNextYearDto {
  @ApiProperty({ format: 'uuid', description: 'The company (the one this login works in).' })
  @RequiredUuid()
  companyId!: string;
}

export class StartedYearDto {
  @ApiProperty({ format: 'uuid', description: 'UUID v5 of (company, year name): the same on every server.' })
  fyId!: string;
  @ApiProperty({ example: '2027-2028' }) fyYearName!: string;
  @ApiProperty({ example: '2027-04-01' }) fyBeginDate!: string;
  @ApiProperty({ example: '2028-03-31' }) fyEndDate!: string;
  @ApiProperty({ example: 'OPEN' }) fyStatus!: string;
  @ApiProperty({ example: '2026-2027', description: 'The year it follows (fy_prev_fy_id).' })
  previousYear!: string;
}

export class StartedYearSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: StartedYearDto }) data!: StartedYearDto;
}
