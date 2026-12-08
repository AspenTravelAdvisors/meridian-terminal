import { describe, expect, it } from 'vitest';
import {
  barsPerYear,
  catalogInBars,
  compositeAt,
  computeStudy,
  cycleComposite,
  cycleTest,
  distinctPeriods,
  fitCycles,
  mulberry32,
  parsePeriods,
  resolveConfig,
  searchCycleCombos,
  turnsOf,
} from '../src';
import { barsFromCloses } from './helpers';

const TAU = 2 * Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** sum of cycles [period, amplitude, phase at t = 0] plus optional seeded noise */
function series(n: number, cs: [number, number, number][], noise = 0, seed = 3, trend = 0) {
  const rnd = mulberry32(seed);
  return Float64Array.from({ length: n }, (_, t) => trend * t + cs.reduce((a, [p, amp, ph]) => a + amp * Math.cos((TAU * t) / p + ph), 0) + noise * (rnd() - 0.5));
}

describe('least-squares cycle fit', () => {
  it('recovers amplitude and last-bar phase of non-integer periods exactly', () => {
    const n = 400;
    const x = series(n, [[37.5, 2, 0.4], [91.2, 1.2, -1.3]]);
    const m = fitCycles(x, n, [37.5, 91.2]);
    expect(m.r2).toBeCloseTo(1, 9);
    expect(m.amp[0]).toBeCloseTo(2, 6);
    expect(m.amp[1]).toBeCloseTo(1.2, 6);
    expect(wrap(m.phase[0] - ((TAU * (n - 1)) / 37.5 + 0.4))).toBeCloseTo(0, 6);
    // the composite read back into the window reproduces the series
    for (const t of [0, 123, n - 1]) expect(compositeAt(m, t - (n - 1)) + m.mean).toBeCloseTo(x[t], 6);
  });
});

describe('out-of-sample test', () => {
  it('a real two-cycle signal projects well and beats random phases', () => {
    const y = series(800, [[50, 3, 0.2], [120, 4, 1]], 2, 7, 0.01);
    const t = cycleTest(y, 800, [50, 120], 160, 240);
    expect(t.train).toBe(640);
    expect(t.r).toBeGreaterThan(0.8);
    expect(t.beats).toBeGreaterThanOrEqual(95);
  });

  it('cycles that are not in the data have no skill', () => {
    const y = series(800, [[50, 3, 0.2]], 1, 7);
    const t = cycleTest(y, 800, [83, 147], 160, 300);
    expect(Math.abs(t.r)).toBeLessThan(0.5);
  });

  it('is deterministic', () => {
    const y = series(500, [[40, 1, 0]], 1, 9);
    expect(cycleTest(y, 500, [40], 100, 80)).toEqual(cycleTest(y, 500, [40], 100, 80));
  });
});

describe('combination search', () => {
  it('ranks the true pair first by BIC, without looking at the test bars', () => {
    const y = series(900, [[50, 3, 0.2], [120, 4, 1]], 3, 11);
    const res = searchCycleCombos(y, 900, [30, 50, 75, 120, 200], { maxCycles: 3, test: 180, cutoff: 400 });
    expect(res[0].periods).toEqual([50, 120]);
    expect(res[0].r2).toBeGreaterThan(0.8);
    expect(res[0].testR).toBeGreaterThan(0.8);
    // 5 + 10 + 10 subsets, the best 10 returned in BIC order
    expect(res).toHaveLength(10);
    for (let k = 1; k < res.length; k++) expect(res[k].bic).toBeGreaterThanOrEqual(res[k - 1].bic);
  });

  it('BIC on the training bars matches a direct fit', () => {
    const y = series(600, [[45, 2, 0]], 2, 4);
    const [best] = searchCycleCombos(y, 600, [45, 90], { maxCycles: 1, test: 100, cutoff: 180 });
    const t = cycleTest(y, 600, best.periods, 100, 180);
    expect(best.r2).toBeCloseTo(t.model.r2, 9);
    expect(best.testR).toBeCloseTo(t.r, 9);
  });
});

describe('catalog and helpers', () => {
  it('converts catalog cycles to bars from the series spacing', () => {
    // weekday bars for 20 years: about 261 bars a year
    const t: number[] = [];
    for (let d = Date.UTC(2000, 0, 3); d < Date.UTC(2020, 0, 1); d += 86_400_000) if (![0, 6].includes(new Date(d).getUTCDay())) t.push(d);
    const bpy = barsPerYear(t, t.length);
    expect(bpy).toBeGreaterThan(259);
    expect(bpy).toBeLessThan(263);
    const cat = catalogInBars(bpy, t.length);
    const k40 = cat.find((c) => c.id === 'k40m')!;
    expect(k40.period).toBeCloseTo((1217.5 / 365.25) * bpy, 9);
    // needs two whole repetitions: 9-year fits in 20 years of bars; 10-year falls a few bars short; 18-year does not fit
    expect(cat.some((c) => c.id === 'juglar')).toBe(true);
    expect(cat.some((c) => c.id === 'decennial')).toBe(false);
    expect(cat.some((c) => c.id === 'kuznets')).toBe(false);
  });

  it('drops cycles within 20% of a stronger one', () => {
    expect(distinctPeriods([176, 181, 25, 210, 30, 357])).toEqual([176, 25, 30, 357]);
  });

  it('parses period lists and finds turns', () => {
    expect(parsePeriods('184, 357;  40 x 1 184')).toEqual([184, 357, 40]);
    expect(turnsOf([3, 2, 1, 2, 3, 2, 1], 1, 5)).toEqual({ lows: [2], highs: [4] });
  });
});

describe('Cycle Composite study', () => {
  const closes = Array.from(series(600, [[60, 0.08, 0.5], [150, 0.12, 2]], 0, 1, 0.002), (v) => 100 * Math.exp(v));
  const bars = barsFromCloses(closes);

  it('draws one wave from the first bar to half the longest cycle past the last bar, with dated future turns', () => {
    const r = computeStudy(cycleComposite, resolveConfig(cycleComposite, { periods: '60, 150' }), bars);
    const w = r.geometry.waves![0];
    expect(w.i0).toBe(0);
    expect(w.last).toBe(599);
    expect(w.values).toHaveLength(600 + 75);
    expect(w.cut).toBeUndefined();
    const marks = r.geometry.timeMarks ?? [];
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) expect(m.i).toBeGreaterThan(599);
    // HP detrending trims part of the 150-bar cycle near the window's ends
    expect(r.status?.values?.r2 as number).toBeGreaterThan(0.9);
  });

  it('with a test, fits without the last bars and reports their projection skill', () => {
    const r = computeStudy(cycleComposite, resolveConfig(cycleComposite, { periods: '60, 150', testBars: 120 }), bars);
    const w = r.geometry.waves![0];
    expect(w.cut).toBe(479);
    expect(r.status?.values?.testR as number).toBeGreaterThan(0.9);
    expect(r.status?.values?.beats as number).toBeGreaterThanOrEqual(95);
  });

  it('finds its own cycles when none are given', () => {
    const r = computeStudy(cycleComposite, resolveConfig(cycleComposite, {}), bars);
    expect(String(r.status?.values?.periods)).toMatch(/60|150/);
  });
});
