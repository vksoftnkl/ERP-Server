import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppUpdateInfoDto } from '../../app-version/dto/check-update.dto';
/** `clockStop` in the login answer (txn date rule P0, TD-09). */
export class LoginClockStopDto {
  @ApiProperty({ example: 'TXN_CLOCK_BEHIND_LAST_ENTRY' })
  code!: 'TXN_CLOCK_BEHIND_LAST_ENTRY';
  @ApiProperty({ example: '2026-12-04T18:02:00.000+05:30', description: 'The last saved work (the mark), +05:30.' })
  markAt!: string;
  @ApiProperty({ example: '2026-12-04T15:30:12.345+05:30', description: "The server's time now, +05:30." })
  serverTime!: string;
}
export class LoginResponseDto {
  @ApiProperty()
  access_token!: string;
  @ApiProperty()
  refresh_token!: string;
  @ApiProperty({ example: 'Bearer' })
  token_type!: string;
  @ApiProperty({
    example: '7a9a4d16-9940-4b65-a7bc-57e83887a112',
    description: 'Authenticated user identifier',
  })
  usrId!: string;
  @ApiPropertyOptional({ description: 'User type (e.g. ADMIN, USER)' })
  user_type!: string | null;
  @ApiProperty({ description: 'User display name' })
  user_name!: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Device identifier' })
  device_id!: string | null;
  @ApiPropertyOptional({ description: 'Device name' })
  device_name!: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'Company ID linked to the device' })
  dev_company_id!: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'Branch ID linked to the device' })
  dev_branch_id!: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'User ID linked to the device' })
  dev_user_id!: string | null;
  @ApiPropertyOptional({ description: 'Device type (e.g. Desktop, Mobile)' })
  device_type!: string | null;
  @ApiProperty({
    example: false,
    description:
      'Review step 6 (U8): true = an administrator reset this password. The session may call ' +
      'POST /auth/change-password only (every other guarded route answers 403 ' +
      'AUTH_PASSWORD_CHANGE_REQUIRED) until the user changes it. Open Change Password before ' +
      'the main window. On a refresh: still true while the password is not changed.',
  })
  mustChangePassword!: boolean;
  @ApiProperty({
    example: false,
    description:
      'Review step 6: the user\'s "Allow rate / discount change" (user_master.usr_edit_rate) at ' +
      'login / refresh. false = lock the line Rate, the discounts and the price level for this ' +
      'user (the server refuses them on save anyway: SALES_RATE_CHANGE_NOT_ALLOWED, ' +
      'SALES_DISC_NOT_ALLOWED, SALES_PRICE_LEVEL_NOT_ALLOWED).',
  })
  usrEditRate!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '7.50',
    description:
      "Review step 6: the user's max discount % on a Sale Bill (user_master.usr_max_disc_perc) " +
      'as a decimal string, at login / refresh. null = no limit. Over it the save answers ' +
      'SALES_LINE_DISC_OVER_USER_MAX / SALES_BILL_DISC_OVER_USER_MAX.',
  })
  usrMaxDiscPerc!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '200.00',
    description:
      'Coupons step 4: the highest Quick Coupon amount this user may give ' +
      '(user_master.usr_max_coupon_amt) as a decimal string, at login / refresh. null = not ' +
      'set: the user cannot give a Quick Coupon. For the window only; the server reads the ' +
      'table again at every coupon.',
  })
  usrMaxCouponAmt!: string | null;
  @ApiProperty({
    example: true,
    description:
      'Txn date rule P0: the user\'s "Change date" tick (user_master.usr_edit_date) at login / ' +
      'refresh. false = documents are dated today only (the server refuses anything else: ' +
      'TXN_DATE_NO_RIGHT).',
  })
  usrEditDate!: boolean;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 3,
    description:
      'Txn date rule P0: "Back date days" (user_master.usr_back_date_days) with the tick: at most ' +
      'this many days before today; null = no day limit. Always null without the tick.',
  })
  usrBackDateDays!: number | null;
  @ApiProperty({
    example: '2026-12-04T15:30:12.345+05:30',
    description: "Txn date rule P0: the server's time at login / refresh, ISO on the shop's clock (+05:30).",
  })
  serverTime!: string;
  @ApiProperty({
    type: LoginClockStopDto,
    nullable: true,
    description:
      'Txn date rule P0: null, except for a SUPER ADMIN let in while the server clock is behind ' +
      'the last saved work (system.clock_check BLOCK): open the main window, then the clock-stop ' +
      'popup with the reason box (POST /clock/reset). Always null on a refresh and in WARN / OFF.',
  })
  clockStop!: LoginClockStopDto | null;
  @ApiPropertyOptional({
    type: AppUpdateInfoDto,
    description:
      'Login only, and only when the request sent X-App-Platform + X-App-Build: whether a ' +
      'newer build is available. A notice only; the key is absent for every other client.',
  })
  appUpdate?: AppUpdateInfoDto;
}
