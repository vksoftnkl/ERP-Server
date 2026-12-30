import { Module } from '@nestjs/common';
import { CommonPostingModule } from '../../../common/posting/posting.module';
import { TxnDateModule } from '../../txn-date/txn-date.module';
import { SalesmanCommissionAccountsService } from './salesman-commission.accounts.service';
import { SalesmanCommissionController } from './salesman-commission.controller';
import { SalesmanCommissionExceptionFilter } from './salesman-commission-exception.filter';
import { SalesmanCommissionService } from './salesman-commission.service';

/** Salesman Commission (menu 333): /reports/salesman-commission/*. The service is exported for the print providers. */
@Module({
  imports: [CommonPostingModule, TxnDateModule],
  controllers: [SalesmanCommissionController],
  providers: [
    SalesmanCommissionService,
    SalesmanCommissionAccountsService,
    SalesmanCommissionExceptionFilter,
  ],
  exports: [SalesmanCommissionService],
})
export class SalesmanCommissionModule {}
