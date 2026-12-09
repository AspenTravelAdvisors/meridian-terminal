import { type Account, type Transaction, buildLedger } from '@meridian/portfolio';

/**
 * Screener universes from the portfolio: one per account that has open positions (its symbols), plus
 * "all accounts" when more than one account holds something. Fully sold positions are left out.
 */
export function portfolioUniverses(accounts: Account[], txs: Transaction[]): Record<string, string[]> {
  if (!txs.length) return {};
  const { positions } = buildLedger(accounts, txs);
  const out: Record<string, string[]> = {};
  const per = accounts.map((a) => [a, positions.filter((p) => p.accounts.includes(a.id)).map((p) => p.symbol)] as const).filter(([, syms]) => syms.length);
  if (per.length > 1) out['Portfolio: all accounts'] = positions.map((p) => p.symbol);
  for (const [a, syms] of per) out[`Portfolio: ${a.name}`] = syms;
  return out;
}

/**
 * The screener's combined universe when several are ticked (e.g. two portfolios and a watchlist): every symbol once, in
 * the order the universes were picked, with the names of the universes each symbol came from.
 */
export function mergeUniverses(universes: Record<string, string[]>, keys: readonly string[]): { symbols: string[]; from: Record<string, string[]> } {
  const from: Record<string, string[]> = {};
  const symbols: string[] = [];
  for (const k of keys)
    for (const s of universes[k] ?? []) {
      if (!from[s]) {
        from[s] = [];
        symbols.push(s);
      }
      if (!from[s].includes(k)) from[s].push(k);
    }
  return { symbols, from };
}
