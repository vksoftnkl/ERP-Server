import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /clock/reset — why the stop is cleared (at least 10 letters, judged by the service). */
export class ClockResetDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Server clock set right after the CMOS battery change',
    description: 'At least 10 letters, spaces at the ends not counted: 422 CLOCK_RESET_REASON_REQUIRED otherwise.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

export class ClockTimeDto {
  @ApiProperty({ example: '2026-12-04T15:30:12.345+05:30', description: "This server's time, ISO on the shop's clock." })
  serverTime!: string;
  @ApiProperty({ example: 1796377212345, description: 'The same instant in milliseconds since 1970 (UTC).' })
  epochMs!: number;
}

export class ClockTimeSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: ClockTimeDto }) data!: ClockTimeDto;
}

export class ClockResetResultDto {
  @ApiProperty({ type: String, nullable: true, description: 'The mark before (ISO +05:30); null on LIVE or when there was none.' })
  markBefore!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The mark now (ISO +05:30); null on LIVE.' })
  markAfter!: string | null;
  @ApiProperty({ example: '2026-12-04T15:30:12.345+05:30' }) serverTime!: string;
}

export class ClockResetSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: ClockResetResultDto }) data!: ClockResetResultDto;
}
