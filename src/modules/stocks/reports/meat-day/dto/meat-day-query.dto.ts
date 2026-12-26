import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsISO8601, IsString, Matches } from 'class-validator';
import { OptionalUuid, RequiredUuid } from 'src/common/dto/dtoDecorators';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Ids compare with the database's lower-case uuid text. */
const LowerCaseId = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class MeatDayOptionsDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  @LowerCaseId()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'A branch of the company.' })
  @RequiredUuid()
  @LowerCaseId()
  branchId!: string;
}

class MeatDayBirdDto extends MeatDayOptionsDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'A live bird of /options birds[]. Absent = the first of them.' })
  @OptionalUuid()
  @LowerCaseId()
  birdItemId?: string;
}

export class MeatDayQueryDto extends MeatDayBirdDto {
  @ApiProperty({ example: '2026-12-23', description: 'First business day, YYYY-MM-DD.' })
  @IsString()
  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'from must be a calendar date' })
  from!: string;

  @ApiProperty({ example: '2026-12-25', description: 'Last business day, YYYY-MM-DD. At most 92 days in all.' })
  @IsString()
  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'to must be a calendar date' })
  to!: string;
}

export class MeatDayLineDto extends MeatDayBirdDto {
  @ApiProperty({ example: '2026-12-24', description: 'The line’s business day, YYYY-MM-DD.' })
  @IsString()
  @Matches(DAY, { message: 'date must be YYYY-MM-DD' })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'date must be a calendar date' })
  date!: string;

  @ApiProperty({ enum: [1, 2] })
  @Type(() => Number)
  @IsIn([1, 2])
  shift!: 1 | 2;
}
