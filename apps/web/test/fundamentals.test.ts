import { knownAt } from '@meridian/data';
import type { Bar } from '@meridian/engine';
import { describe, expect, it } from 'vitest';
import { fundamentalsColumns } from '../src/chart/aux';
import type { FundamentalsDto } from '../src/lib/api';

const DAY = 86_400_000;
// daily bars stamped at the 14:30 UTC open, Mon 5 Feb – Fri 9 Feb 2024
const bars: Bar[] = [5, 6, 7, 8, 9].map((d) => ({ t: Date.UTC(2024, 1, d, 14, 30), o: 1, h: 1, l: 1, c: 1, v: 1 }));
const split = { t: Date.UTC(2024, 1, 8, 14, 30), ratio: 2 }; // 2-for-1, ex-date Thu 8 Feb

const dto: FundamentalsDto = {
  symbol: 'ACME',
  source: 'sec',
  // a 10-Q filed after the close on Tue 6 Feb (on today's basis: EPS 1.00, 200M shares)
  epsTtm: [{ t: knownAt('2024-02-06'), v: 1 }],
  shares: [{ t: knownAt('2024-02-06'), v: 200e6 }],
  revenueTtm: [],
  equity: [],
  splits: [split],
  notes: [],
};

describe('fundamentalsColumns', () => {
  it('first shows a filing on the bar after its filing day, never on the filing day itself', () => {
    const c = fundamentalsColumns(bars, DAY, dto, ['epsTtm'], 'split');
    expect(c.epsTtm.map((v) => (Number.isNaN(v) ? null : v))).toEqual([null, null, 1, 1, 1]);
  });

  it('puts per-share data back on each bar’s own basis on an unadjusted chart', () => {
    const c = fundamentalsColumns(bars, DAY, dto, ['epsTtm', 'sharesOut'], 'none');
    // Wed 7 Feb is before the split: EPS × 2, shares ÷ 2; from the ex-date on, today's basis
    expect(c.epsTtm.slice(2)).toEqual([2, 1, 1]);
    expect(c.sharesOut.slice(2)).toEqual([100e6, 200e6, 200e6]);
  });
});
