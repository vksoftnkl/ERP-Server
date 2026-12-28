import { Module } from '@nestjs/common';
import { TestAverageController } from './test-average.controller';
import { TestAverageService } from './test-average.service';

/** Test Average (menu 334), /stock/reports/test-average/*. The service is exported for the print providers. */
@Module({
  controllers: [TestAverageController],
  providers: [TestAverageService],
  exports: [TestAverageService],
})
export class TestAverageModule {}
