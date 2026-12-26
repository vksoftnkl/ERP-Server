import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
/** $disconnect() waits for every open transaction, and with some waiting for others it never ends. */
export const DISCONNECT_MS = 3_000;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(configService: ConfigService) {
    const databaseUrl = configService.get<string>('database.url');
    const loggingEnabled = configService.get<boolean>('database.logging', false);
    const options: Prisma.PrismaClientOptions = {
      log: loggingEnabled ? ['query', 'info', 'warn', 'error'] : ['error'],
    };
    if (databaseUrl) {
      options.datasources = {
        db: {
          url: databaseUrl,
        },
      };
    }
    super(options);
  }
  async onModuleDestroy(): Promise<void> {
    let limit: NodeJS.Timeout | undefined;
    const tooLong = new Promise<void>((resolve) => {
      limit = setTimeout(resolve, DISCONNECT_MS);
    });
    await Promise.race([this.$disconnect(), tooLong]);
    clearTimeout(limit);
  }
}
