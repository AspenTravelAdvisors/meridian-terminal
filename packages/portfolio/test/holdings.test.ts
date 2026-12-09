import { describe, expect, it } from 'vitest';
import { buildLedger, holdingUnitCost, holdingsToTransactions, normalizeHoldings, transactionSchema } from '../src';

const accounts = [{ id: 'a', name: 'From screenshot', currency: 'USD', lotMethod: 'FIFO' as const }];

describe('holdings snapshot import', () => {
  it('picks the per-share cost from average cost, then total basis, then the snapshot price', () => {
    expect(holdingUnitCost({ symbol: 'A', qty: 10, avgCost: 12.5, costBasis: 999 })).toEqual({ cost: 12.5, source: 'avg' });
    expect(holdingUnitCost({ symbol: 'A', qty: 10, costBasis: 150 })).toEqual({ cost: 15, source: 'total' });
    expect(holdingUnitCost({ symbol: 'A', qty: 10, price: 20 })).toEqual({ cost: 20, source: 'price' });
    expect(holdingUnitCost({ symbol: 'A', qty: 4, marketValue: 100 })).toEqual({ cost: 25, source: 'price' });
    expect(holdingUnitCost({ symbol: 'A', qty: 4 })).toEqual({ source: 'none' });
  });

  it('cleans symbols, drops empty rows and merges a repeated symbol with a weighted cost', () => {
    const rows = normalizeHoldings([
      { symbol: ' aapl ', qty: 10, avgCost: 100 },
      { symbol: '$AAPL', qty: 30, avgCost: 200 },
      { symbol: '', qty: 5 },
      { symbol: 'MSFT', qty: 0 },
      { symbol: 'BRK.B', qty: 2, costBasis: 800, buyDate: 'March 2021' },
    ]);
    expect(rows.map((r) => r.symbol)).toEqual(['AAPL', 'BRK.B']);
    expect(rows[0].qty).toBe(40);
    expect(rows[0].avgCost).toBe(175);
    expect(rows[1].buyDate).toBeUndefined(); // not ISO → treated as unknown
  });

  it('makes one transfer-in lot per position, dating unknown buys on the as-of date', () => {
    const txs = holdingsToTransactions(
      [
        { symbol: 'NVDA', qty: 100, avgCost: 85.2, buyDate: '2024-03-04' },
        { symbol: 'SPY', qty: 10, price: 600 },
      ],
      { accountId: 'a', asOf: '2026-12-09', cash: 1234.567 },
    );
    expect(txs).toHaveLength(3);
    for (const t of txs) expect(transactionSchema.safeParse(t).success).toBe(true);
    expect(txs[0]).toMatchObject({ type: 'transfer_in', symbol: 'NVDA', qty: 100, price: 85.2, date: '2024-03-04', source: 'screenshot' });
    expect(txs[1]).toMatchObject({ type: 'transfer_in', symbol: 'SPY', date: '2026-12-09', price: 600 });
    expect(txs[1].note).toMatch(/buy date unknown/);
    expect(txs[1].note).toMatch(/used the snapshot price/);
    expect(txs[2]).toMatchObject({ type: 'cash_in', amount: 1234.57, date: '2026-12-09' });

    const L = buildLedger(accounts, txs);
    expect(L.warnings).toEqual([]);
    expect(L.positions.find((p) => p.symbol === 'NVDA')?.avgCost).toBeCloseTo(85.2, 6);
    expect(L.cash.a).toBeCloseTo(1234.57, 2); // shares arrive without spending cash
  });

  it('is deterministic and rejects a bad as-of date', () => {
    const rows = [{ symbol: 'GLD', qty: 3, costBasis: 600 }];
    expect(holdingsToTransactions(rows, { accountId: 'a', asOf: '2026-01-02' })).toEqual(holdingsToTransactions(rows, { accountId: 'a', asOf: '2026-01-02' }));
    expect(() => holdingsToTransactions(rows, { accountId: 'a', asOf: '01/02/2026' })).toThrow();
  });
});
