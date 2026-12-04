import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

/**
 * Txn date rule plan rev 2.1 §4.0 / §4.7, decisions 15, 18, 58: what this API instance is.
 *
 * - SITE: the shop's own server (the source of truth: numbering, till day, stock). It keeps
 *   the server clock mark and writes the clock log.
 * - LIVE: the online copy vknex-dbsync copies the sites into. It keeps no mark and writes no
 *   clock log (the one-way sync would delete it), and from P3 refuses transaction writes.
 *
 * P0 (decision 58): `SERVER_ROLE` is NOT mandatory. Missing or unknown = SITE, with one loud
 * warning in the boot log; boot never refuses. The env values per server, and any
 * "mandatory" switch, come with the P3 commit.
 */
export type ServerRole = 'SITE' | 'LIVE';

export const SERVER_ROLE_CONFIG_KEY = 'server.role';
export const CLOCK_INTERNET_URL_CONFIG_KEY = 'clock.internetUrl';

let warned = false;

/** `SERVER_ROLE` → the role, warning ONCE per process when it is missing or unknown. */
export function resolveServerRole(raw: string | undefined, log: (line: string) => void = defaultWarn): ServerRole {
  const value = raw?.trim().toUpperCase() ?? '';
  if (value === 'SITE' || value === 'LIVE') {
    return value;
  }
  if (!warned) {
    warned = true;
    log(
      value
        ? `SERVER_ROLE "${raw}" is not SITE or LIVE: running as SITE (txn date rule P0; set it with P3)`
        : 'SERVER_ROLE not set: running as SITE (txn date rule P0; set it with P3)',
    );
  }
  return 'SITE';
}

/** Specs only: forget that the warning was written. */
export function resetServerRoleWarningForTests(): void {
  warned = false;
}

function defaultWarn(line: string): void {
  new Logger('ServerRole').warn(line);
}

/** The role the config resolved at boot (no config, e.g. a bare unit-test service = SITE). */
export function serverRoleOf(config: Pick<ConfigService, 'get'> | null | undefined): ServerRole {
  return config?.get<ServerRole>(SERVER_ROLE_CONFIG_KEY) === 'LIVE' ? 'LIVE' : 'SITE';
}
