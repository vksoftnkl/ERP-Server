import type { ConfigService } from '@nestjs/config';
export type ServerRole = 'SITE' | 'LIVE';
export declare const SERVER_ROLE_CONFIG_KEY = "server.role";
export declare const CLOCK_INTERNET_URL_CONFIG_KEY = "clock.internetUrl";
export declare function resolveServerRole(raw: string | undefined, log?: (line: string) => void): ServerRole;
export declare function resetServerRoleWarningForTests(): void;
export declare function serverRoleOf(config: Pick<ConfigService, 'get'> | null | undefined): ServerRole;
