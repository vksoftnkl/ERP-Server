import { Module } from '@nestjs/common';
import { AccYearPartitionsService } from './acc-year-partitions.service';

/**
 * The accounting-year partitions: made after a company create, and checked when the server starts
 * (see AccYearPartitionsService). Imported by CompanyMasterModule; one instance for the app.
 */
@Module({
  providers: [AccYearPartitionsService],
  exports: [AccYearPartitionsService],
})
export class AccYearPartitionsModule {}
