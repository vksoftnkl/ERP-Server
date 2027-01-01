import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { promisify } from 'node:util';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import { isUniqueConstraintError } from 'src/common/utils/module-shared.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { bugCaptureRoleOf } from 'src/modules/bug-log/bug-log.utils';
import { GST_CREDENTIALS_MENU } from './config/gst-config.constants';
import { GstConfigSupport } from './config/gst-config.support';
import { GST_DOC_CODES, gstRefuse } from './gst-refuse';

export type GstEnvironment = 'SANDBOX' | 'PRODUCTION';

export interface SenderState {
  companyId: string;
  branchId: string;
  environment: GstEnvironment;
  /** This server may send, type, and leave out for the branch. */
  sends: boolean;
  /** The server that does, null while nobody took it (the first writing action takes it). */
  serverName: string | null;
  thisServer: string;
  takenOn: string | null;
  /** '' when it sends, else the code a writing action would be refused with. */
  why: string;
  /** "Send from this server" would work here. */
  canTake: boolean;
}

interface SenderRow {
  id: string;
  serverKey: string;
  serverName: string | null;
  takenOn: Date;
}

/**
 * Which server makes the e-invoices of a branch, and never two of them
 * (plan-einvoice-ewaybill-2026-12-31 D1, D2). Two locks here, before any write:
 *
 *   1. SERVER_ROLE=SITE must be WRITTEN. The rest of the server takes a missing value as SITE;
 *      here a missing one is no.
 *   2. `gst_sender` names one server per branch by its key: a hash of the machine's own id with the
 *      database host, port and name. A restored copy, a second PC or a test database has another
 *      key. GST_SERVER_KEY in the env replaces it (a machine whose id changed).
 *
 * A key read from the same table by the same rule, so a shop without a GSP login needs no set-up:
 * the first writing action makes the row.
 */
@Injectable()
export class GstSenderService {
  private readonly logger = new Logger(GstSenderService.name);
  private key: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly support: GstConfigSupport,
  ) {}

  /** GET /gst/sender/get. Menu 270 View. */
  async get(q: {
    branchId: string;
    companyId: string;
    environment?: GstEnvironment;
  }): Promise<SenderState> {
    await this.support.requireRight(GST_CREDENTIALS_MENU, 'view', 'see which server sends');
    await this.assertBranch(q);
    return this.state(q);
  }

  /** POST /gst/sender/take: "Send from this server". Menu 270 Post. */
  async take(q: {
    branchId: string;
    companyId: string;
    environment?: GstEnvironment;
  }): Promise<SenderState> {
    await this.support.requireRight(GST_CREDENTIALS_MENU, 'post', 'send from this server');
    await this.assertBranch(q);
    this.assertRole();
    const environment = q.environment ?? 'PRODUCTION';
    const key = await this.serverKey();
    const actor = this.support.actor();
    await this.prisma.$transaction(async (tx) => {
      const before = await this.row(tx, q.branchId, environment, true);
      if (before?.serverKey === key) {
        return;
      }
      const name = serverName();
      const [after] = before
        ? await tx.$queryRaw<{ id: string }[]>`
            UPDATE public.gst_sender
               SET gsd_server_key = ${key}, gsd_server_name = ${name}, gsd_taken_on = now(), gsd_taken_by = ${actor},
                   gsd_modified_on = now(), gsd_modified_by = ${actor}
             WHERE gsd_id = ${before.id}::uuid RETURNING gsd_id AS id`
        : await this.insert(tx, q, environment, key, actor);
      await this.support.audit(tx, {
        action: before ? 'update' : 'New',
        table: 'gst_sender',
        screen: 'GST Login',
        pk: after.id,
        displayName: `Send from this server (${environment})`,
        // The key itself is written nowhere but in its own table.
        before: before ? { serverName: before.serverName, environment } : null,
        after: { serverName: name, environment },
        notes: before
          ? `E-invoices are sent from ${name} now, before from ${before.serverName ?? 'another server'}`
          : `E-invoices are sent from ${name}`,
      });
    });
    return this.state(q);
  }

  /** The two refusals of every writing GST route that need no database: 409 GST_NOT_THIS_SERVER / GST_SERVER_ROLE_MISSING. */
  assertRole(): void {
    const role = bugCaptureRoleOf(this.config);
    if (role === 'LIVE') {
      gstRefuse(
        GST_DOC_CODES.NOT_THIS_SERVER,
        'This is the online copy: e-invoices are made on the shop server',
        'server',
      );
    }
    if (role === 'NONE') {
      gstRefuse(
        GST_DOC_CODES.SERVER_ROLE_MISSING,
        'SERVER_ROLE is not written in the env of this server',
        'server',
      );
    }
  }

  /**
   * This server writes for the branch, or 409 GST_OTHER_SERVER_SENDS. With no row yet it takes the
   * branch. In the caller's transaction, so a refused document leaves no row behind.
   */
  async ensure(
    tx: Prisma.TransactionClient,
    doc: { companyId: string; branchId: string },
  ): Promise<void> {
    this.assertRole();
    const key = await this.serverKey();
    let row = await this.row(tx, doc.branchId, 'PRODUCTION');
    if (!row) {
      await tx.$executeRaw`
        INSERT INTO public.gst_sender (gsd_company_id, gsd_branch_id, gsd_environment, gsd_server_key, gsd_server_name,
                                       gsd_taken_on, gsd_taken_by, gsd_created_by)
        VALUES (${doc.companyId}::uuid, ${doc.branchId}::uuid, 'PRODUCTION', ${key}, ${serverName()},
                now(), ${this.support.actor()}, ${this.support.actor()})
        ON CONFLICT (gsd_branch_id, gsd_environment) WHERE gsd_is_deleted = false DO NOTHING`;
      row = await this.row(tx, doc.branchId, 'PRODUCTION');
    }
    if (row && row.serverKey !== key) {
      const server = row.serverName ?? 'Another server';
      gstRefuse(
        GST_DOC_CODES.OTHER_SERVER_SENDS,
        `${server} makes the e-invoices of this branch`,
        'server',
        { server },
      );
    }
  }

  /** May this server write for the branch, without writing anything (the `can` flags of /documents/get). */
  async sendsFor(branchId: string): Promise<boolean> {
    if (bugCaptureRoleOf(this.config) !== 'SITE') {
      return false;
    }
    const row = await this.row(this.prisma, branchId, 'PRODUCTION');
    return !row || row.serverKey === (await this.serverKey());
  }

  private async state(q: {
    branchId: string;
    companyId: string;
    environment?: GstEnvironment;
  }): Promise<SenderState> {
    const environment = q.environment ?? 'PRODUCTION';
    const role = bugCaptureRoleOf(this.config);
    const row = await this.row(this.prisma, q.branchId, environment);
    const mine = !!row && row.serverKey === (await this.serverKey());
    const why =
      role === 'LIVE'
        ? GST_DOC_CODES.NOT_THIS_SERVER
        : role === 'NONE'
          ? GST_DOC_CODES.SERVER_ROLE_MISSING
          : row && !mine
            ? GST_DOC_CODES.OTHER_SERVER_SENDS
            : '';
    return {
      companyId: q.companyId,
      branchId: q.branchId,
      environment,
      sends: why === '',
      serverName: row?.serverName ?? null,
      thisServer: serverName(),
      takenOn: row?.takenOn.toISOString() ?? null,
      why,
      canTake: role === 'SITE' && !mine,
    };
  }

  private async assertBranch(q: { branchId: string; companyId: string }): Promise<void> {
    this.support.assertCompany(q.companyId);
    if (!(await isLiveBranchOf(this.prisma, q.companyId, q.branchId))) {
      gstRefuse(
        GST_DOC_CODES.BRANCH_NOT_ALLOWED,
        'The branch asked for is not a live branch of this company',
        'branchId',
      );
    }
  }

  private async row(
    client: Prisma.TransactionClient | PrismaService,
    branchId: string,
    environment: GstEnvironment,
    lock = false,
  ): Promise<SenderRow | null> {
    const rows = await client.$queryRaw<SenderRow[]>`
      SELECT gsd_id AS id, gsd_server_key AS "serverKey", gsd_server_name AS "serverName", gsd_taken_on AS "takenOn"
        FROM public.gst_sender
       WHERE gsd_branch_id = ${branchId}::uuid AND gsd_environment = ${environment} AND gsd_is_deleted = false
       ${lock ? Prisma.sql`FOR UPDATE` : Prisma.empty}`;
    return rows[0] ?? null;
  }

  private async insert(
    tx: Prisma.TransactionClient,
    q: { branchId: string; companyId: string },
    environment: GstEnvironment,
    key: string,
    actor: string,
  ): Promise<{ id: string }[]> {
    try {
      return await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO public.gst_sender (gsd_company_id, gsd_branch_id, gsd_environment, gsd_server_key, gsd_server_name,
                                       gsd_taken_on, gsd_taken_by, gsd_created_by)
        VALUES (${q.companyId}::uuid, ${q.branchId}::uuid, ${environment}, ${key}, ${serverName()}, now(), ${actor}, ${actor})
        RETURNING gsd_id AS id`;
    } catch (error) {
      // Two servers pressed it in the same second: the other one has it.
      if (isUniqueConstraintError(error)) {
        gstRefuse(
          GST_DOC_CODES.OTHER_SERVER_SENDS,
          'Another server took this branch just now',
          'server',
          {
            server: 'Another server',
          },
        );
      }
      throw error;
    }
  }

  private serverKey(): Promise<string> {
    this.key ??= this.readKey();
    return this.key;
  }

  private async readKey(): Promise<string> {
    const given = this.config.get<string>('GST_SERVER_KEY')?.trim();
    if (given) {
      return keyOf(given, '');
    }
    return keyOf(
      await machineId(this.logger),
      databaseIdentity(this.config.get<string>('database.url') ?? ''),
    );
  }
}

export function keyOf(machine: string, database: string): string {
  return createHash('sha256').update(`${machine}|${database}`).digest('hex');
}

/** host:port/name of the database. localhost, 127.0.0.1 and ::1 are one place; a user or password never counts. */
export function databaseIdentity(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const place = host === 'localhost' || host === '::1' || host === '' ? '127.0.0.1' : host;
    return `${place}:${u.port || '5432'}/${decodeURIComponent(u.pathname.replace(/^\//, ''))}`;
  } catch {
    return '';
  }
}

export function serverName(): string {
  return hostname().slice(0, 100) || 'server';
}

/** The operating system's own id of this installation; the host name when it cannot be read. */
async function machineId(logger: Logger): Promise<string> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await promisify(execFile)(
        'reg',
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'],
        { timeout: 5000, windowsHide: true },
      );
      const id = /MachineGuid\s+REG_SZ\s+(\S+)/.exec(stdout)?.[1];
      if (id) return id.toLowerCase();
    } else {
      const id = (await readFile('/etc/machine-id', 'utf8')).trim();
      if (id) return id;
    }
  } catch (error) {
    logger.warn(
      `The machine id cannot be read (${error instanceof Error ? error.message : String(error)}); the host name is used`,
    );
  }
  return `host:${hostname().toLowerCase()}`;
}
