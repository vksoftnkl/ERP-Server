import { Module } from '@nestjs/common';
import { SalesmanCommissionController } from './salesman-commission.controller';
import { SalesmanCommissionExceptionFilter } from './salesman-commission-exception.filter';
import { SalesmanCommissionService } from './salesman-commission.service';

/** Salesman Commission (menu 333): /reports/salesman-commission/*. The service is exported for the print providers. */
@Module({
  controllers: [SalesmanCommissionController],
  providers: [SalesmanCommissionService, SalesmanCommissionExceptionFilter],
  exports: [SalesmanCommissionService],
})
export class SalesmanCommissionModule {}
