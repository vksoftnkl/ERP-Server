import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppVersionModule } from '../app-version/app-version.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { ClockModule } from '../clock/clock.module';
import { UsersModule } from '../users/users.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { TokenService } from './token.service';
import { AuthSessionService } from './auth-session.service';
@Module({
  // AuditLogModule: POST /auth/change-password writes one audit row (no password, no hash).
  // ClockModule: the login's clock checks and the mark raise (txn date rule P0).
  imports: [UsersModule, ConfigModule, AppVersionModule, AuditLogModule, ClockModule],
  controllers: [AuthController],
  providers: [AuthService, TokenService, AuthSessionService],
  exports: [TokenService, AuthSessionService],
})
export class AuthModule {}
