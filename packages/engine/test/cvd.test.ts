import { describe, expect, it } from 'vitest';
import { type Bar, computeStudy, perpCvd, resolveConfig, spotCvd, sumEvents } from '../src';

const H = 3_600_000;
const T0 = Date.UTC(2026, 0, 1);

const bars = (closes: number[], ms = H, start = T0): Bar[] =>
  closes.map((c, i) => ({ t: start + i * ms, o: c, h: c + 1, l: c - 1, c, v: 1000 }));

const nan = (a: ArrayLike<number>) => Array.from(a, (v) => (Number.isNaN(v) ? null : v));

describe('sumEvents', () => {
  it('sums each bucket into the bar it closes in, without look-ahead', () => {
    const b = bars([1, 1, 1, 1]);
    // points are stamped with the time the bucket closed (= the bar close for same-size buckets)
    const ev = [
      { t: b[0].t + H, v: 5 },
      { t: b[1].t + H, v: -3 },
      // bar 2 has no bucket (feed gap)
      { t: b[3].t + H, v: 2 },
    ];
    expect(nan(sumEvents(b, H, ev))).toEqual([5, -3, null, 2]);
  });

  it('adds several finer buckets together and lands a coarser bucket on the bar it closes in', () => {
    const b = bars([1, 1], 4 * H);
    const fine = [1, 2, 3, 4, 10, 20, 30, 40].map((v, k) => ({ t: T0 + (k + 1) * H, v }));
    expect(nan(sumEvents(b, 4 * H, fine))).toEqual([10, 100]);
    // a 5-bar bucket on a 1-bar chart is only known when it closes: it lands on the last bar, not the first
    const b1 = bars([1, 1, 1, 1, 1, 1]);
    expect(nan(sumEvents(b1, H, [{ t: T0 + 5 * H, v: 7 }]))).toEqual([null, null, null, null, 7, null]);
  });

  it('drops buckets before the first bar and after the last bar closes, and skips non-finite values', () => {
    const b = bars([1, 1]);
    const ev = [
      { t: T0, v: 99 }, // closed exactly when bar 0 opened: before the window
      { t: T0 + H, v: NaN },
      { t: T0 + H, v: 4 },
      { t: T0 + 3 * H, v: 99 }, // after the last bar closes
    ];
    expect(nan(sumEvents(b, H, ev))).toEqual([4, null]);
  });
});

describe.each([
  ['spot-cvd', spotCvd, 'spotDelta', 'SPOT_CVD'],
  ['perp-cvd', perpCvd, 'perpDelta', 'PERP_CVD'],
] as const)('%s study', (_id, def, auxName, sig) => {
  it(`reads the ${auxName} aux column`, () => {
    expect(def.needsAux?.(def.schema.parse({}))).toEqual([auxName]);
  });

  it('accumulates the per-bar taker delta and leaves gaps where the feed has none', () => {
    const b = bars([10, 11, 12, 13, 14]);
    const delta = Float64Array.from([NaN, 5, -2, NaN, 4]);
    const r = computeStudy(def, resolveConfig(def, {}), b, { aux: { [auxName]: delta }, intervalMs: H });
    // nothing before the first delta; a missing bucket is not plotted as a flat (zero) bar
    expect(nan(r.lines.cvd)).toEqual([null, 5, 3, null, 7]);
  });

  it('plots the raw per-bar delta in delta mode', () => {
    const b = bars([10, 11, 12]);
    const delta = Float64Array.from([3, -1, 2]);
    const r = computeStudy(def, resolveConfig(def, { display: 'delta' }), b, { aux: { [auxName]: delta }, intervalMs: H });
    expect(nan(r.lines.delta)).toEqual([3, -1, 2]);
  });

  it('resets the running total at each UTC day when anchored to the day', () => {
    const b = bars([1, 1, 1, 1], 12 * H); // two bars per day
    const delta = Float64Array.from([1, 2, 3, 4]);
    const r = computeStudy(def, resolveConfig(def, { anchor: 'day' }), b, { aux: { [auxName]: delta }, intervalMs: 12 * H });
    expect(nan(r.lines.cvd)).toEqual([1, 3, 3, 7]);
  });

  it('fires a bearish divergence when price makes a new high that the CVD does not confirm', () => {
    // closes climb to a new 3-bar high on bar 4 while CVD falls back below its earlier peak
    const b = bars([10, 11, 12, 11, 13, 14]);
    const delta = Float64Array.from([5, 5, 5, -8, -1, -1]);
    const r = computeStudy(def, resolveConfig(def, { divLength: 3 }), b, { aux: { [auxName]: delta }, intervalMs: H });
    const bears = r.signals.filter((s) => s.id === `${sig}_BEAR_DIV`).map((s) => s.i);
    // edge-triggered: bar 5 is still diverging but does not fire again
    expect(bears).toEqual([4]);
  });

  it('fires a bullish divergence when price makes a new low that the CVD does not confirm', () => {
    const b = bars([20, 19, 18, 19, 17]);
    const delta = Float64Array.from([-5, -5, -5, 8, 1]);
    const r = computeStudy(def, resolveConfig(def, { divLength: 3 }), b, { aux: { [auxName]: delta }, intervalMs: H });
    expect(r.signals.filter((s) => s.id === `${sig}_BULL_DIV`).map((s) => s.i)).toEqual([4]);
  });

  it('does not fire when the CVD confirms the new high', () => {
    const b = bars([10, 11, 12, 13]);
    const delta = Float64Array.from([1, 1, 1, 1]);
    const r = computeStudy(def, resolveConfig(def, { divLength: 3 }), b, { aux: { [auxName]: delta }, intervalMs: H });
    expect(r.signals).toEqual([]);
  });

  it('stays empty without aux (no fabrication from price or volume)', () => {
    const r = computeStudy(def, resolveConfig(def, {}), bars([1, 2, 3, 4, 5]), { intervalMs: H });
    expect(r.lines.cvd.every((v) => Number.isNaN(v))).toBe(true);
    expect(r.signals).toEqual([]);
  });
});
