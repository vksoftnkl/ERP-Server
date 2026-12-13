import { Module } from '@nestjs/common';
import { BugCheckRunner } from './bug-check.runner';
import { BugCheckScheduler } from './bug-check.scheduler';
import { BugErrorRecorder } from './bug-error.recorder';
import { BugLogExceptionFilter } from './bug-log-exception.filter';
import { BugLogController } from './bug-log.controller';
import { BugLogService } from './bug-log.service';

/**
 * Bug capture P2 (Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md), menu 311 Bug Log:
 *   - BugErrorRecorder: every status >= 500 answer → an ERROR row (registered as the server-error
 *     sink every exception filter calls; SITE servers only);
 *   - BugCheckRunner + BugCheckScheduler: the audit.bug_check rules, nightly 02:00 IST and at start
 *     when the last run is over 20 h old (SITE servers only);
 *   - BugLogController: /bug-log list, export, one row, Mark fixed, Run checks now, the runs.
 * PrismaService, PgService, ConfiguredGridSqlService, RequestContextService and ConfigService are global.
 */
@Module({
  controllers: [BugLogController],
  providers: [BugErrorRecorder, BugCheckRunner, BugCheckScheduler, BugLogService, BugLogExceptionFilter],
})
export class BugLogModule {}
