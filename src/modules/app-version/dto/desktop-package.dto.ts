import { ApiProperty } from '@nestjs/swagger';

/** GET app-version/desktop/package: what NexERP-Update.exe on a billing PC reads. */
export class DesktopPackageResponseDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The desktop build this server expects',
  })
  expectedBuild!: number | null;

  @ApiProperty({ description: 'true = a login from any other desktop build is refused (426)' })
  enforce!: boolean;

  @ApiProperty({
    description: 'downloadUrl is set. false = nothing expected, or not ready yet: ask again later',
  })
  ready!: boolean;

  @ApiProperty({ type: String, nullable: true })
  downloadUrl!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Lowercase hex; null when unknown' })
  downloadSha256!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Bytes; null when unknown' })
  downloadSize!: number | null;
}
