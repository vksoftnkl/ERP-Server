import { Module } from '@nestjs/common';
import { ConfiguredGridSqlModule } from 'src/common/configured-grid-sql/configured-grid-sql.module';
import { CommonPostingModule } from 'src/common/posting/posting.module';
import { AuditLogModule } from 'src/modules/audit-log/audit-log.module';
import { AppSettingsModule } from 'src/modules/settings/appSettings/app-settings.module';
import { GstAuthService } from './client/gst-auth.service';
import { GstHttpClient } from './client/gst-http.client';
import { GstCompanyCredentialService } from './config/gst-company-credential.service';
import { GstConfigSupport } from './config/gst-config.support';
import { GstCryptoService } from './config/gst-crypto.service';
import { GstProviderAccountService } from './config/gst-provider-account.service';
import { GstProviderPartsService } from './config/gst-provider-parts.service';
import { GstProviderService } from './config/gst-provider.service';
import { GstCompanyCredentialController } from './controllers/gst-company-credential.controller';
import { GstProviderAccountController } from './controllers/gst-provider-account.controller';
import {
  GstProviderEndpointController,
  GstProviderErrorMapController,
  GstProviderFieldMapController,
  GstProviderServiceController,
} from './controllers/gst-provider-parts.controllers';
import { GstProviderController } from './controllers/gst-provider.controller';
import {
  GstByHandController,
  GstDocumentsController,
} from './controllers/gst-documents.controllers';
import { GstDocStore } from './documents/gst-doc.store';
import { GstDocumentsService } from './documents/gst-documents.service';
import { GstListService } from './documents/gst-list.service';
import { GstExceptionFilter } from './gst-exception.filter';
import { GstSenderService } from './gst-sender.service';
import { GstPayloadLoader } from './payload/gst-payload.loader';

/**
 * The GSP layer (plan-backend-gsp.md §1): the config routes of the GST Providers /
 * GST Login screens (notes 79 R1–R9), and the documents of
 * plan-einvoice-ewaybill-2026-12-31, phase 1: the list, the check, numbers by hand,
 * and which server sends. Nothing is sent yet; the worker is phase 3.
 */
@Module({
  imports: [AuditLogModule, CommonPostingModule, ConfiguredGridSqlModule, AppSettingsModule],
  controllers: [
    GstProviderController,
    GstProviderServiceController,
    GstProviderEndpointController,
    GstProviderFieldMapController,
    GstProviderErrorMapController,
    GstProviderAccountController,
    GstCompanyCredentialController,
    GstDocumentsController,
    GstByHandController,
  ],
  providers: [
    GstCryptoService,
    GstConfigSupport,
    GstProviderService,
    GstProviderPartsService,
    GstProviderAccountService,
    GstCompanyCredentialService,
    GstHttpClient,
    GstAuthService,
    GstExceptionFilter,
    GstDocStore,
    GstDocumentsService,
    GstListService,
    GstPayloadLoader,
    GstSenderService,
  ],
  exports: [GstCryptoService, GstAuthService, GstHttpClient],
})
export class GstModule {}
