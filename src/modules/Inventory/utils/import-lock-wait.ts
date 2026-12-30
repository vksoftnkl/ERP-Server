import type { Prisma } from '@prisma/client';
import { isLockTimeoutError, throwInventoryConflict } from 'src/common/utils/module-service.utils';
import { ItemErrorCode } from '../items-master/types/item-error-codes';

/** Fits, with a second wait, in the 5 s a Prisma transaction lives by default. */
export const IMPORT_LOCK_WAIT_MS = 2_000;

/**
 * Item, group and brand saves beside a running Item Import. The import keeps what it creates
 * locked until its commit, minutes away: names, codes and barcodes, and the short name series of
 * the groups and brands. `work` waits IMPORT_LOCK_WAIT_MS for any one lock, then the save is
 * refused in words (409; they do not say who, another save may hold it too), so its transaction ends and its connection is free. A caller with a
 * lock_timeout of its own (the import, the barcode stickers) keeps it, and the raw error.
 */
export async function withImportLockWait<T>(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  work: () => Promise<T>,
): Promise<T> {
  const [row] = await client.$queryRaw<Array<{ set: string | null }>>`
    SELECT CASE WHEN current_setting('lock_timeout') = '0'
                THEN set_config('lock_timeout', ${String(IMPORT_LOCK_WAIT_MS)}, true) END AS set`;
  if (!row?.set) {
    return work();
  }
  let done: T;
  try {
    done = await work();
  } catch (error) {
    if (!isLockTimeoutError(error)) {
      throw error;
    }
    throwInventoryConflict('Someone else is saving these items', [
      {
        field: 'request',
        code: ItemErrorCode.WAITS_FOR_IMPORT,
        message: 'Someone else is saving these items, groups or brands. Nothing was saved here. Try again in a moment.',
      },
    ]);
  }
  await client.$queryRaw`SELECT set_config('lock_timeout', '0', true)`;
  return done;
}
