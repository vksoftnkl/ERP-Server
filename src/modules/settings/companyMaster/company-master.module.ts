import { Module } from '@nestjs/common';
import { AccYearPartitionsModule } from '../../../common/acc-year-partitions/acc-year-partitions.module';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { BranchMasterModule } from '../branchMaster/branch-master.module';
import { CompanyMasterController } from './company-master.controller';
import { CompanyMasterExceptionFilter } from './company-master-exception.filter';
import { CompanyMasterService } from './company-master.service';

@Module({
  imports: [AuditLogModule, BranchMasterModule, AccYearPartitionsModule],
  controllers: [CompanyMasterController],
  providers: [CompanyMasterService, CompanyMasterExceptionFilter],
})
export class CompanyMasterModule {}
