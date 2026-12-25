import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty } from 'class-validator';
import {
  NullableStringStrict,
  OptionalBoolean,
  OptionalInteger,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';

export class SaveHsnCodeMasterDto {
  @ApiPropertyOptional({ description: 'Present = change that row; its code stays as it is.' })
  @OptionalInteger(1)
  hsnId?: number;

  @ApiProperty({ description: 'HSN (goods) or SAC (services, starts with 99): 4, 6 or 8 digits.' })
  @TrimmedString(50)
  @IsNotEmpty()
  hsnCode!: string;

  @ApiProperty({ maxLength: 200 })
  @TrimmedString(200)
  hsnName!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @NullableStringStrict(2000)
  hsnDescription?: string | null;

  @ApiPropertyOptional()
  @OptionalBoolean()
  hsnIsActive?: boolean;
}
