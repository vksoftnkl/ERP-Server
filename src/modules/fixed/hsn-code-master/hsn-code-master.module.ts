import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { HsnCodeMasterController } from './hsn-code-master.controller';
import { HsnCodeMasterService } from './hsn-code-master.service';

@Module({
  imports: [AuditLogModule],
  controllers: [HsnCodeMasterController],
  providers: [HsnCodeMasterService],
})
export class HsnCodeMasterModule {}
