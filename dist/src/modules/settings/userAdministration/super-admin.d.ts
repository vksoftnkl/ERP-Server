import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../database/prisma/prisma.service';
export declare function callerIsSuperAdmin(client: Prisma.TransactionClient | PrismaService, userId: string | null | undefined): Promise<boolean>;
export declare function callerUserType(client: Prisma.TransactionClient | PrismaService, userId: string | null | undefined): Promise<string | null>;
export declare function userTypesHiddenFrom(callerType: string | null | undefined): string[];
