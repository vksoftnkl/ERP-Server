import { OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../database/prisma/prisma.service';
export declare class AccYearPartitionsService implements OnApplicationBootstrap {
    private readonly prisma;
    private readonly logger;
    constructor(prisma: PrismaService);
    onApplicationBootstrap(): Promise<void>;
    ensureMissingYears(): Promise<string[]>;
    ensure(name: string, when: string): Promise<boolean>;
    private partitionCount;
}
