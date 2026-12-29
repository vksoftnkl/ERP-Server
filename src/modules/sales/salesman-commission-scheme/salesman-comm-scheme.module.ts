import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { SalesmanCommSchemeController } from './salesman-comm-scheme.controller';
import { SalesmanCommSchemeExceptionFilter } from './salesman-comm-scheme-exception.filter';
import { SalesmanCommSchemeService } from './salesman-comm-scheme.service';

/** Salesman Commission Schemes (menu 332): what a salesman earns in a month. The list is grid 263. */
@Module({
  imports: [AuditLogModule],
  controllers: [SalesmanCommSchemeController],
  providers: [SalesmanCommSchemeService, SalesmanCommSchemeExceptionFilter],
  // The print providers sales.salesman_comm_scheme.* read a scheme through it.
  exports: [SalesmanCommSchemeService],
})
export class SalesmanCommSchemeModule {}
