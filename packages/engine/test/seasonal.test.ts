import { describe, expect, it } from 'vitest';
import { type Bar, computeStudy, decennial, resolveConfig, seasonal } from '../src';
import { randomWalk } from './helpers';

const DAY = 86_400_000;
const yearOf = (t: number) => new Date(t).getUTCFullYear();
const binOf = (t: number) => Math.min(52, Math.floor((t - Date.UTC(yearOf(t), 0, 1)) / (7 * DAY)));

/** one bar per calendar day from `from` to `to` (inclusive), close = f(t) */
function daily(from: number, to: number, f: (t: number) => number): Bar[] {
  const out: Bar[] = [];
  let prev = f(from);
  for (let t = from; t <= to; t += DAY) {
    const c = f(t);
    out.push({ t, o: prev, h: Math.max(prev, c) * 1.001, l: Math.min(prev, c) * 0.999, c, v: 1000 });
    prev = c;
  }
  return out;
}

/** Naive seasonal composite from the years complete before bar i (docs/INDICATORS.md §12), by grouping on Date. */
function oracleSeasonal(bars: Bar[], i: number, detrend: boolean): { s: number[]; years: number } {
  const first = yearOf(bars[0].t);
  const cur = yearOf(bars[i].t);
  const byYear = new Map<number, Bar[]>();
  for (const b of bars.slice(0, i + 1)) byYear.set(yearOf(b.t), [...(byYear.get(yearOf(b.t)) ?? []), b]);
  const sum = new Array(53).fill(0);
  let years = 0;
  for (let y = first + 1; y < cur; y++) {
    const prev = byYear.get(y - 1);
    const rows = byYear.get(y);
    if (!prev || !rows) continue;
    const c0 = prev[prev.length - 1].c;
    const p: number[] = [];
    for (let b = 0; b < 53; b++) {
      const last = rows.filter((r) => binOf(r.t) <= b).at(-1);
      p.push(last ? Math.log(last.c / c0) : b ? p[b - 1] : 0);
    }
    for (let b = 0; b < 53; b++) sum[b] += detrend ? p[b] - (p[52] * (b + 1)) / 53 : p[b];
    years++;
  }
  return { s: sum.map((v) => v / years), years };
}

describe('Seasonal Composite', () => {
  // a rising price with a yearly swing: high near day 91, low near day 274 of each year
  const bars = daily(Date.UTC(2000, 0, 1), Date.UTC(2011, 11, 31), (t) => {
    const d = (t - Date.UTC(2000, 0, 1)) / DAY;
    const doy = (t - Date.UTC(yearOf(t), 0, 1)) / DAY;
    return 100 * Math.exp(0.0002 * d + 0.05 * Math.sin((2 * Math.PI * doy) / 365.25));
  });
  const cfg = resolveConfig(seasonal, {});
  const r = computeStudy(seasonal, cfg, bars);
  const at = (y: number, m: number, d: number) => bars.findIndex((b) => b.t === Date.UTC(y, m, d));

  it('waits for minYears complete years (2000 has no prior close, so 2001–2005 make five at the start of 2006)', () => {
    expect(r.lines.seasonal[at(2005, 11, 31)]).toBeNaN();
    expect(r.lines.years[at(2006, 0, 1)]).toBe(5);
    expect(r.lines.years[at(2011, 6, 1)]).toBe(10);
  });

  it('matches a naive oracle, detrended and raw', () => {
    for (const detrend of [true, false]) {
      const rr = computeStudy(seasonal, resolveConfig(seasonal, { detrend }), bars);
      for (const i of [at(2006, 0, 1), at(2008, 3, 15), at(2011, 11, 31)]) {
        const o = oracleSeasonal(bars, i, detrend);
        expect(rr.lines.seasonal[i]).toBeCloseTo((Math.exp(o.s[binOf(bars[i].t)]) - 1) * 100, 9);
      }
    }
  });

  it('matches the oracle on weekly bars of a random walk', () => {
    const wk = randomWalk(1600, 5).map((b, k) => ({ ...b, t: Date.UTC(1995, 0, 2) + k * 7 * DAY }));
    const rr = computeStudy(seasonal, cfg, wk);
    for (const i of [600, 1000, 1599]) {
      const o = oracleSeasonal(wk, i, true);
      expect(rr.lines.years[i]).toBe(o.years);
      expect(rr.lines.seasonal[i]).toBeCloseTo((Math.exp(o.s[binOf(wk[i].t)]) - 1) * 100, 9);
    }
  });

  it('fires SEASONAL_HIGH near week 13 and SEASONAL_LOW near week 39, on the first bar of the bin', () => {
    const highs = r.signals.filter((s) => s.id === 'SEASONAL_HIGH');
    const lows = r.signals.filter((s) => s.id === 'SEASONAL_LOW');
    expect(highs.length).toBeGreaterThanOrEqual(5);
    expect(lows.length).toBeGreaterThanOrEqual(5);
    for (const s of highs) expect(Math.abs(binOf(bars[s.i].t) - 13)).toBeLessThanOrEqual(1);
    for (const s of lows) expect(Math.abs(binOf(bars[s.i].t) - 39)).toBeLessThanOrEqual(1);
    for (const s of [...highs, ...lows]) expect(binOf(bars[s.i - 1].t)).not.toBe(binOf(bars[s.i].t));
  });

  it('forward change over the next 4 weeks: up in spring, down in late summer', () => {
    // from mid-January the swing still rises; from mid-July it falls
    const jan = at(2011, 0, 15);
    const jul = at(2011, 6, 15);
    expect(r.lines.fwdAvg[jan]).toBeGreaterThan(0);
    expect(r.lines.fwdUp[jan]).toBe(100);
    expect(r.lines.fwdAvg[jul]).toBeLessThan(0);
    expect(r.lines.fwdUp[jul]).toBe(0);
    // years 2001–2009 each have a complete next year by mid-2011
    expect(r.lines.fwdYears[jul]).toBe(9);
  });

  it('projects a year ahead with dated seasonal turns', () => {
    const g = r.geometry;
    const seg = g.segments ?? [];
    expect(seg[0].i1).toBe(bars.length - 1);
    expect(seg[0].p1).toBeCloseTo(bars.at(-1)!.c, 9);
    const marks = g.timeMarks ?? [];
    const hi = marks.find((m) => m.label === 'Seasonal high');
    const lo = marks.find((m) => m.label === 'Seasonal low');
    // last bar 2011-12-31; about one bar per day ahead: next high ≈ day 91 of 2012, low ≈ day 274
    expect(Math.abs(hi!.i - (bars.length - 1) - 91)).toBeLessThanOrEqual(10);
    expect(Math.abs(lo!.i - (bars.length - 1) - 274)).toBeLessThanOrEqual(10);
  });
});

describe('Decennial Pattern', () => {
  // price is flat within a year and steps on 1 January: +10% in years ending 5, +5% ending 0, −2% otherwise
  const ret = (y: number) => (y % 10 === 5 ? 0.1 : y % 10 === 0 ? 0.05 : -0.02);
  const level = (y: number) => {
    let p = 100;
    for (let k = 1990; k <= y; k++) p *= 1 + ret(k);
    return p;
  };
  const bars = daily(Date.UTC(1990, 0, 1), Date.UTC(2015, 11, 31), (t) => level(yearOf(t)));
  const r = computeStudy(decennial, resolveConfig(decennial, {}), bars);
  const at = (y: number, m: number, d: number) => bars.findIndex((b) => b.t === Date.UTC(y, m, d));

  it('averages complete years by last digit, from years before the bar only', () => {
    // 1990 has no prior close; years ending 5 before 2015: 1995 and 2005
    const i = at(2015, 5, 1);
    expect(r.lines.avg[i]).toBeCloseTo(10, 9);
    expect(r.lines.upShare[i]).toBe(100);
    expect(r.lines.years[i]).toBe(2);
    const j = at(2014, 5, 1);
    expect(r.lines.avg[j]).toBeCloseTo(-2, 9);
    expect(r.lines.upShare[j]).toBe(0);
    // ending 0: only 2000 (1990 lacks a prior close, 2010 is the current year) → below minYears
    expect(r.lines.avg[at(2010, 5, 1)]).toBeNaN();
    expect(r.lines.years[at(2010, 5, 1)]).toBe(1);
  });

  it('tracks this year so far', () => {
    expect(r.lines.ytd[at(2015, 3, 1)]).toBeCloseTo(10, 9);
    expect(r.lines.ytd[at(2014, 3, 1)]).toBeCloseTo(-2, 9);
    expect(r.lines.ytd[at(1990, 3, 1)]).toBeNaN();
  });

  it('reports the current digit in the status chip', () => {
    expect(r.status?.chips[0]).toMatchObject({ text: 'Year ending 5: avg +10.0% · 2/2 up', dir: 'bull' });
    expect(r.status?.values?.d4).toBeCloseTo(-2, 9);
  });
});
