import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import { UserType } from './types/user-administration.enum';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Notes 125 §3 — is the caller VK Softwares' own SUPER ADMIN? Read from
 * user_master, never from the token's `user_type` claim: a role taken away
 * stops counting at once, not when the token expires. An unknown, inactive or
 * deleted caller is not one.
 */
export async function callerIsSuperAdmin(
  client: Prisma.TransactionClient | PrismaService,
  userId: string | null | undefined,
): Promise<boolean> {
  return (await callerUserType(client, userId)) === UserType.SUPER_ADMIN;
}

/**
 * The caller's role, read the same way (user_master, live and active, never the token).
 * Null for an unknown, inactive or deleted caller, or an id that is not a uuid.
 */
export async function callerUserType(
  client: Prisma.TransactionClient | PrismaService,
  userId: string | null | undefined,
): Promise<string | null> {
  if (!userId || !UUID.test(userId)) {
    return null;
  }
  const user = await client.userMaster.findFirst({
    where: { usrId: userId, usrIsActive: true, usrIsDeleted: false },
    select: { usrType: true },
  });
  return user?.usrType ?? null;
}

/**
 * Owner 21-12: whose users a caller may see on Users & Rights (the grid 62 list and GET
 * /user-administration/get). A SUPER ADMIN sees everyone; an ADMIN sees every user but the
 * SUPER ADMIN ones; anyone else (any other role, or none) sees neither SUPER ADMIN nor ADMIN
 * users. A user's own row is always theirs to read (getById).
 */
export function userTypesHiddenFrom(callerType: string | null | undefined): string[] {
  if (callerType === UserType.SUPER_ADMIN) {
    return [];
  }
  if (callerType === UserType.ADMIN) {
    return [UserType.SUPER_ADMIN];
  }
  return [UserType.SUPER_ADMIN, UserType.ADMIN];
}
