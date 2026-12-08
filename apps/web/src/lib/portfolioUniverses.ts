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
