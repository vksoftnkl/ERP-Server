import type { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { GstConfigSupport } from './config/gst-config.support';
import { databaseIdentity, GstSenderService, keyOf } from './gst-sender.service';
import { refusalOf } from './gst-refuse';

const DOC = {
  companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
  branchId: '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
};

describe('GstSenderService', () => {
  const make = (role: string | undefined, stored: string | null) => {
    const rows = [
      stored === null
        ? []
        : [{ id: 'x', serverKey: stored, serverName: 'SHOP-PC', takenOn: new Date() }],
    ];
    const tx = {
      $queryRaw: jest.fn(
        async () =>
          rows.shift() ?? [
            { id: 'x', serverKey: keyOf('K', ''), serverName: 'me', takenOn: new Date() },
          ],
      ),
      $executeRaw: jest.fn(async () => 1),
    };
    const env: Record<string, string | undefined> = { SERVER_ROLE: role, GST_SERVER_KEY: 'K' };
    const service = new GstSenderService(
      tx as unknown as PrismaService,
      { get: (k: string) => env[k] } as unknown as ConfigService,
      { actor: () => 'SYSTEM' } as unknown as GstConfigSupport,
    );
    return { tx, ensure: () => service.ensure(tx as unknown as Prisma.TransactionClient, DOC) };
  };
  const codeOf = async (run: () => Promise<void>) =>
    run().then(
      () => 'ok',
      (e: unknown) => refusalOf(e)?.code,
    );

  it.each([
    [undefined, 'GST_SERVER_ROLE_MISSING'],
    ['', 'GST_SERVER_ROLE_MISSING'],
    ['LIVE', 'GST_NOT_THIS_SERVER'],
  ])('refuses with SERVER_ROLE %p before it reads anything', async (role, code) => {
    const { tx, ensure } = make(role, null);
    await expect(codeOf(ensure)).resolves.toBe(code);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('takes the branch when nobody has it', async () => {
    const { tx, ensure } = make('SITE', null);
    await expect(codeOf(ensure)).resolves.toBe('ok');
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('passes on the server that has it and refuses on another, by name', async () => {
    await expect(codeOf(make('SITE', keyOf('K', '')).ensure)).resolves.toBe('ok');
    const other = make('SITE', 'other');
    await expect(other.ensure()).rejects.toMatchObject({
      response: { errors: [{ code: 'GST_OTHER_SERVER_SENDS', params: { server: 'SHOP-PC' } }] },
    });
    expect(other.tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('knows one database by any name of this PC, never by its password', () => {
    expect(databaseIdentity('postgresql://a:b@localhost/ERP?schema=public')).toBe(
      '127.0.0.1:5432/ERP',
    );
    expect(databaseIdentity('postgresql://c:d@127.0.0.1:5432/ERP')).toBe('127.0.0.1:5432/ERP');
    expect(databaseIdentity('postgresql://c:d@192.168.1.9:5432/ERP')).not.toBe(
      '127.0.0.1:5432/ERP',
    );
    expect(databaseIdentity('')).toBe('');
  });
});
