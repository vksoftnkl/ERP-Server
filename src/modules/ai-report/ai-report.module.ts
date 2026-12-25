import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../settings/appSettings/app-settings.module';
import { AiAskRegistry } from './ai-ask.registry';
import { AiAskService } from './ai-ask.service';
import { AiClaudeClient } from './ai-claude.client';
import { AiFakeClient } from './ai-fake.client';
import { AiOllamaClient } from './ai-ollama.client';
import { AiQueryRunner } from './ai-query.runner';
import { AiReportExceptionFilter } from './ai-report-exception.filter';
import { AiReportController } from './ai-report.controller';
import { AiReportCore } from './ai-report.core';
import { AiSavedReportService } from './ai-saved-report.service';
import { AiSqlAccess } from './ai-sql-access';

/**
 * Ask NexERP (menu 315): a question in plain words → a read-only report over the AI catalogue
 * views (plan-ask-nexerp-2026-12-13). PrismaService, PgService, ConfiguredGridSqlService,
 * RequestContextService and ConfigService come from global modules.
 */
@Module({
  imports: [AppSettingsModule],
  controllers: [AiReportController],
  providers: [
    AiClaudeClient,
    AiFakeClient,
    AiOllamaClient,
    AiSqlAccess,
    AiQueryRunner,
    AiAskRegistry,
    AiReportCore,
    AiAskService,
    AiSavedReportService,
    AiReportExceptionFilter,
  ],
})
export class AiReportModule {}
