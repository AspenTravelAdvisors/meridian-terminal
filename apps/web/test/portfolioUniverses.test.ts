import type { Account, Transaction } from '@meridian/portfolio';
import { describe, expect, it } from 'vitest';
import { mergeUniverses, portfolioUniverses } from '../src/lib/portfolioUniverses';

const acct = (id: string, name: string): Account => ({ id, name, currency: 'USD', lotMethod: 'FIFO' });
let n = 0;
const tx = (accountId: string, type: Transaction['type'], symbol: string, qty: number): Transaction => ({ id: `t${n++}`, accountId, date: '2026-01-02', type, symbol, qty, price: 10 });

describe('portfolioUniverses (screener universes from portfolio holdings)', () => {
  const accounts = [acct('a', 'Brokerage'), acct('b', 'Crypto'), acct('c', 'Empty IRA')];

  it('gives each account with open positions a universe of its symbols, plus one for all accounts', () => {
    const u = portfolioUniverses(accounts, [tx('a', 'buy', 'SPY', 10), tx('a', 'buy', 'aapl', 5), tx('b', 'buy', 'BTC-USD', 0.5), tx('b', 'buy', 'SPY', 1)]);
    expect(u).toEqual({
      'Portfolio: all accounts': ['AAPL', 'BTC-USD', 'SPY'],
      'Portfolio: Brokerage': ['AAPL', 'SPY'],
      'Portfolio: Crypto': ['BTC-USD', 'SPY'],
    });
  });

  it('drops fully sold positions and accounts with nothing open', () => {
    const u = portfolioUniverses(accounts, [tx('a', 'buy', 'SPY', 10), tx('a', 'sell', 'SPY', 10), tx('b', 'buy', 'ETH-USD', 2)]);
    expect(u).toEqual({ 'Portfolio: Crypto': ['ETH-USD'] });
  });

  it('skips the all-accounts entry when only one account holds anything, and returns nothing for an empty portfolio', () => {
    expect(Object.keys(portfolioUniverses(accounts, [tx('a', 'buy', 'SPY', 1)]))).toEqual(['Portfolio: Brokerage']);
    expect(portfolioUniverses(accounts, [])).toEqual({});
  });
});

describe('mergeUniverses (screening several universes at once)', () => {
  const u = { 'Portfolio: Brokerage': ['AAPL', 'SPY'], 'Portfolio: Crypto': ['BTC-USD', 'SPY'], '★ Tech': ['MSFT', 'AAPL'] };

  it('lists each symbol once, in pick order, with every universe it came from', () => {
    expect(mergeUniverses(u, ['Portfolio: Crypto', 'Portfolio: Brokerage', '★ Tech'])).toEqual({
      symbols: ['BTC-USD', 'SPY', 'AAPL', 'MSFT'],
      from: { 'BTC-USD': ['Portfolio: Crypto'], SPY: ['Portfolio: Crypto', 'Portfolio: Brokerage'], AAPL: ['Portfolio: Brokerage', '★ Tech'], MSFT: ['★ Tech'] },
    });
  });

  it('ignores universes that no longer exist and returns nothing for an empty pick', () => {
    expect(mergeUniverses(u, ['gone', '★ Tech']).symbols).toEqual(['MSFT', 'AAPL']);
    expect(mergeUniverses(u, [])).toEqual({ symbols: [], from: {} });
  });
});
