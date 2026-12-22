import { ConfiguredGridColumnsQueryDto } from './dto/configured-grid-columns-query.dto';
import { ConfiguredGridColumnsResponseDto } from './dto/configured-grid-columns-response.dto';
import { RunConfiguredGridQueryDto } from './dto/run-configured-grid-query.dto';
import { ConfiguredGridRunResponseDto } from './dto/configured-grid-run-response.dto';
import { ConfiguredGridSqlService } from './configured-grid-sql.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RequestContextService } from '../request-context/request-context.service';
export declare class ConfiguredGridSqlController {
    private readonly configuredGridSqlService;
    private readonly prisma;
    private readonly requestContext;
    constructor(configuredGridSqlService: ConfiguredGridSqlService, prisma: PrismaService, requestContext: RequestContextService);
    columns(query: ConfiguredGridColumnsQueryDto): Promise<ConfiguredGridColumnsResponseDto>;
    run(query: RunConfiguredGridQueryDto): Promise<ConfiguredGridRunResponseDto>;
    private rowScopeFor;
}
