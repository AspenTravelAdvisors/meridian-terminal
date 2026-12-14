import { describe, expect, it } from 'vitest';
import { type Bar, computeStudy, getStudy, resolveConfig, valuation } from '../src';

const closes = [100, 110, 120, 130, 140, 150];
const bars: Bar[] = closes.map((c, i) => ({ t: Date.UTC(2026, 0, 1) + i * 86_400_000, o: c, h: c + 1, l: c - 1, c, v: 1000 }));
const N = NaN;
const aux = {
  epsTtm: Float64Array.from([N, 5, 5, -2, 4, 4]),
  sharesOut: Float64Array.from([N, 1e9, 1e9, 1e9, 2e9, 2e9]),
  revenueTtm: Float64Array.from([N, 1e10, 1e10, 1e10, 0, 2e10]),
  bookEquity: Float64Array.from([N, 5e10, 5e10, -1e9, 5e10, 5e10]),
};
const run = (cfg: Record<string, unknown>) => computeStudy(valuation, resolveConfig(valuation, cfg), bars, { aux });
const vals = (a: ArrayLike<number>) => Array.from(a, (v) => (Number.isNaN(v) ? null : Number(v.toPrecision(10))));

describe('valuation study', () => {
  it('is registered under Fundamentals and asks only for the aux its metric needs', () => {
    expect(getStudy('valuation')?.category).toBe('Fundamentals');
    const need = (metric: string) => valuation.needsAux!(resolveConfig(valuation, { metric }) as Parameters<NonNullable<typeof valuation.needsAux>>[0]);
    expect(need('pe')).toEqual(['epsTtm']);
    expect(need('earningsYield')).toEqual(['epsTtm']);
    expect(need('marketCap')).toEqual(['sharesOut']);
    expect(need('ps')).toEqual(['sharesOut', 'revenueTtm']);
    expect(need('pb')).toEqual(['sharesOut', 'bookEquity']);
  });

  it('P/E = close ÷ TTM EPS, blank when earnings are zero or negative', () => {
    expect(vals(run({ metric: 'pe' }).lines.value)).toEqual([null, 22, 24, null, 35, 37.5]);
  });

  it('earnings yield = 100 × EPS ÷ close, negative when the company loses money', () => {
    expect(vals(run({ metric: 'earningsYield' }).lines.value)).toEqual([null, 4.545454545, 4.166666667, -1.538461538, 2.857142857, 2.666666667]);
  });

  it('market cap = close × shares outstanding', () => {
    expect(vals(run({ metric: 'marketCap' }).lines.value)).toEqual([null, 110e9, 120e9, 130e9, 280e9, 300e9]);
  });

  it('P/S and P/B divide market cap by TTM revenue and book equity, blank when those are not positive', () => {
    expect(vals(run({ metric: 'ps' }).lines.value)).toEqual([null, 11, 12, 13, null, 15]);
    expect(vals(run({ metric: 'pb' }).lines.value)).toEqual([null, 2.2, 2.4, null, 5.6, 6]);
  });

  it('draws an optional average of the plotted values, skipping blanks', () => {
    // P/E values 22, 24, (blank), 35, 37.5 → 2-value averages from the second value on
    expect(vals(run({ metric: 'pe', avgLength: 2 }).lines.avg)).toEqual([null, null, 23, null, 29.5, 36.25]);
  });

  it('draws nothing without aux data', () => {
    const r = computeStudy(valuation, resolveConfig(valuation, {}), bars);
    expect(Array.from(r.lines.value).every(Number.isNaN)).toBe(true);
  });
});
