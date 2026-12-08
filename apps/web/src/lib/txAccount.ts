/**
 * The account a new manual transaction goes into. When the Portfolio panel is filtered to one account, that account wins,
 * so the new row appears in the list being viewed; otherwise the form's choice, if it still exists, else the first account.
 */
export function formAccount(accounts: readonly { id: string }[], chosen: string | undefined, filter: string): string | undefined {
  const has = (id: string | undefined): id is string => !!id && accounts.some((a) => a.id === id);
  if (filter !== 'all' && has(filter)) return filter;
  return has(chosen) ? chosen : accounts[0]?.id;
}
