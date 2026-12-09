import type { Transaction } from './types';

/**
 * Holdings snapshot import (e.g. read from a screenshot of a broker's positions page). A snapshot has no trade
 * history, so each position becomes one `transfer_in` lot: shares arrive with their cost basis but no cash leaves
 * the account. When the buy date is unknown the lot opens on the snapshot's as-of date and says so in its note.
 */
export interface HoldingRow {
  symbol: string;
  qty: number;
  /** average cost per share */
  avgCost?: number;
  /** total cost basis for the position */
  costBasis?: number;
  /** last price shown on the snapshot */
  price?: number;
  marketValue?: number;
  /** YYYY-MM-DD when the snapshot shows it */
  buyDate?: string;
  name?: string;
}

export type CostSource = 'avg' | 'total' | 'price' | 'none';

const pos = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Per-share cost for a row: the average cost, else total basis ÷ shares, else the snapshot price (flagged), else none. */
export function holdingUnitCost(h: HoldingRow): { cost?: number; source: CostSource } {
  if (pos(h.avgCost)) return { cost: h.avgCost, source: 'avg' };
  if (pos(h.costBasis) && pos(h.qty)) return { cost: h.costBasis / h.qty, source: 'total' };
  if (pos(h.price)) return { cost: h.price, source: 'price' };
  if (pos(h.marketValue) && pos(h.qty)) return { cost: h.marketValue / h.qty, source: 'price' };
  return { source: 'none' };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Upper-case and tidy symbols, drop rows without a symbol or a positive share count, merge repeated symbols. */
export function normalizeHoldings(rows: HoldingRow[]): HoldingRow[] {
  const out = new Map<string, HoldingRow>();
  for (const r of rows) {
    const symbol = (r.symbol ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/^\$/, '');
    if (!symbol || !/^[A-Z0-9.:/^=-]{1,40}$/.test(symbol) || !pos(r.qty)) continue;
    const row: HoldingRow = { ...r, symbol, buyDate: r.buyDate && ISO.test(r.buyDate) ? r.buyDate : undefined };
    const prev = out.get(symbol);
    if (!prev) {
      out.set(symbol, row);
      continue;
    }
    // same symbol twice (e.g. two lots or two account sections): add shares, weight the per-share cost
    const a = holdingUnitCost(prev);
    const b = holdingUnitCost(row);
    const qty = prev.qty + row.qty;
    const avgCost = a.cost !== undefined && b.cost !== undefined && a.source !== 'price' && b.source !== 'price' ? (a.cost * prev.qty + b.cost * row.qty) / qty : undefined;
    out.set(symbol, {
      ...prev,
      qty,
      avgCost,
      costBasis: undefined,
      price: prev.price ?? row.price,
      marketValue: prev.marketValue !== undefined && row.marketValue !== undefined ? prev.marketValue + row.marketValue : undefined,
      buyDate: [prev.buyDate, row.buyDate].filter(Boolean).sort()[0],
    });
  }
  return [...out.values()];
}

export interface HoldingsImportOptions {
  accountId: string;
  /** date used for lots whose buy date is unknown, YYYY-MM-DD */
  asOf: string;
  /** cash balance shown on the snapshot; becomes a deposit on the as-of date */
  cash?: number;
  /** id factory (defaults to a deterministic `snap-<n>` sequence) */
  newId?: (i: number) => string;
}

export function holdingsToTransactions(rows: HoldingRow[], o: HoldingsImportOptions): Transaction[] {
  if (!ISO.test(o.asOf)) throw new Error(`asOf must be YYYY-MM-DD, got "${o.asOf}"`);
  const id = o.newId ?? ((i: number) => `snap-${i}`);
  const txs: Transaction[] = [];
  normalizeHoldings(rows).forEach((h) => {
    const { cost, source } = holdingUnitCost(h);
    const notes: string[] = [];
    if (!h.buyDate) notes.push(`buy date unknown — opened on ${o.asOf}`);
    if (source === 'price') notes.push('cost basis not shown — used the snapshot price');
    if (source === 'none') notes.push('cost basis not shown');
    txs.push({
      id: id(txs.length),
      accountId: o.accountId,
      date: h.buyDate ?? o.asOf,
      type: 'transfer_in',
      symbol: h.symbol,
      qty: h.qty,
      ...(cost !== undefined ? { price: round(cost, 6) } : {}),
      note: ['From holdings snapshot', ...notes].join('; ').slice(0, 500),
      source: 'screenshot',
    });
  });
  if (pos(o.cash)) txs.push({ id: id(txs.length), accountId: o.accountId, date: o.asOf, type: 'cash_in', amount: round(o.cash, 2), note: 'Cash balance from holdings snapshot', source: 'screenshot' });
  return txs;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
