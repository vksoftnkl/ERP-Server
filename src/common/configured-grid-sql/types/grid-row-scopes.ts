/**
 * Owner 21-12: the Users & Rights list (menu 58, grid 62 "MAIN LIST - COMPUTER USERS", its
 * Show Only Deleted view too) shows each caller only the users their role may see
 * (userTypesHiddenFrom): a SUPER ADMIN sees everyone, an ADMIN everyone but the SUPER ADMIN
 * users, anyone else neither SUPER ADMIN nor ADMIN users. The paging total counts only what
 * is shown.
 *
 * Keyed by grid id; the value is the grid's user-id output column. The caller's role is read
 * from user_master on every run (callerUserType), never from the token. The condition is
 * applied by the server after the grid's own SQL and the search, so a grid edited in the
 * designer keeps it; one that drops the id column fails the run (SQL_FAILED) rather than
 * showing the rows.
 */
export const GRIDS_HIDING_USERS_BY_ROLE: ReadonlyMap<bigint, string> = new Map([[62n, 'usr_id']]);

/** The WHERE condition (fixed SQL from code, no request text) over the grid's output rows. */
export function hiddenUsersScope(idColumn: string, hiddenTypes: readonly string[]): string {
  const column = `"${idColumn.replace(/"/g, '""')}"`;
  const types = hiddenTypes.map((type) => `'${type.replace(/'/g, "''")}'`).join(', ');
  return (
    `${column}::text NOT IN (SELECT su.usr_id::text FROM public.user_master su ` +
    `WHERE su.usr_type IN (${types}))`
  );
}
