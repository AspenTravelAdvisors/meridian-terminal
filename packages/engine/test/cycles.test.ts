import { describe, expect, it } from 'vitest';
import { bartelsScore, computeStudy, cycles, defaultsOf, hpLambda, hpTrend, resolveConfig, scanCycles } from '../src';
import { barsFromCloses, randomWalk } from './helpers';

const TAU = 2 * Math.PI;
/** a gently rising line plus fixed cycles; `cs` = [period, amplitude, phase at t = 0] */
const synth = (n: number, cs: [number, number, number][], slope = 0.02, base = 100) =>
  Array.from({ length: n }, (_, t) => base + slope * t + cs.reduce((a, [p, amp, ph]) => a + amp * Math.cos((TAU * t) / p + ph), 0));

/** distance from bar i to the nearest t0 + k·p */
const dist = (i: number, t0: number, p: number) => Math.abs(((((i - t0) % p) + p + p / 2) % p) - p / 2);
/** wrap an angle to (−π, π] */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe('Hodrick–Prescott trend', () => {
  it('leaves a straight line unchanged (its second differences are zero)', () => {
    const y = Float64Array.from({ length: 50 }, (_, t) => 3 + 0.5 * t);
    const tr = hpTrend(y, y.length, 1e5);
    for (let t = 0; t < y.length; t++) expect(tr[t]).toBeCloseTo(y[t], 8);
  });

  it('solves (I + λKᵀK) τ = y exactly', () => {
    const y = Float64Array.from(randomWalk(120, 3), (b) => b.c);
    const lam = 1600;
    const tr = Float64Array.from(hpTrend(y, y.length, lam));
    const n = y.length;
    // residual: τ + λ Kᵀ K τ − y, with K the (n − 2) × n second-difference matrix
    const kt = new Float64Array(n);
    for (let r = 0; r < n - 2; r++) {
      const d2 = tr[r] - 2 * tr[r + 1] + tr[r + 2];
      kt[r] += d2;
      kt[r + 1] -= 2 * d2;
      kt[r + 2] += d2;
    }
    for (let t = 0; t < n; t++) expect(tr[t] + lam * kt[t] - y[t]).toBeCloseTo(0, 7);
  });

  it('λ halves the cycle at the cutoff period', () => {
    // gain of the HP cycle component at ω: λ(2 − 2cos ω)² ÷ (1 + λ(2 − 2cos ω)²) = ½ at the cutoff
    for (const pc of [20, 60, 200]) {
      const lam = hpLambda(pc);
      const g = lam * (2 - 2 * Math.cos(TAU / pc)) ** 2;
      expect(g / (1 + g)).toBeCloseTo(0.5, 10);
    }
  });
});

describe('Bartels score', () => {
  it('k segments in phase score e^−k; segments that cancel score 1', () => {
    expect(bartelsScore([1, 1, 1], [0.5, 0.5, 0.5])).toBeCloseTo(Math.exp(-3), 12);
    expect(bartelsScore([1, -1], [0, 0])).toBeCloseTo(1, 12);
    // hand check: vectors (1,0), (0,1): |R|² = 2, Σ|Rj|² = 2 → e^−1
    expect(bartelsScore([1, 0], [0, 1])).toBeCloseTo(Math.exp(-1), 12);
  });
});

describe('cycle scan (FSC four steps)', () => {
  const cfg = defaultsOf(cycles) as Parameters<typeof scanCycles>[2];

  it('finds a pure cycle: period, amplitude and the phase on the last bar', () => {
    const y = Float64Array.from(synth(300, [[40, 3, 0.7]]));
    const r = scanCycles(y, y.length, cfg);
    expect(r).not.toBeNull();
    const d = r!.cycles[0];
    expect(d.period).toBe(40);
    expect(d.amp).toBeGreaterThan(2.7);
    expect(d.amp).toBeLessThan(3.1);
    // phase at the last bar t = 299
    expect(Math.abs(wrap(d.phase - ((TAU * 299) / 40 + 0.7)))).toBeLessThan(0.1);
    // 7 whole cycles fully in phase: genuine ≈ 1 − e^−7
    expect(d.genuine).toBeGreaterThan(99);
  });

  it('ranks by strength per bar, not by amplitude (white paper example: 60/200 beats 110/300)', () => {
    // scaled to the window: amplitude 3 at 66 bars (0.045 per bar) vs amplitude 2 at 36 bars (0.056 per bar)
    const y = Float64Array.from(synth(300, [[66, 3, 0.2], [36, 2, 1.1]]));
    const r = scanCycles(y, y.length, cfg)!;
    expect(r.cycles.map((c) => c.period).slice(0, 2)).toEqual([36, 66]);
    expect(r.cycles[1].amp).toBeGreaterThan(r.cycles[0].amp);
  });

  it('drops cycles below the genuine threshold', () => {
    const y = Float64Array.from(randomWalk(300, 9), (b) => b.c);
    const r = scanCycles(y, y.length, { ...cfg, minGenuine: 49 })!;
    for (const c of r.cycles) expect(c.genuine).toBeGreaterThanOrEqual(49);
    for (const c of r.candidates) expect(c.genuine >= 49).toBe(r.cycles.includes(c));
  });

  it('needs minCycles × minPeriod bars', () => {
    const y = Float64Array.from(synth(29, [[10, 1, 0]]));
    expect(scanCycles(y, y.length, cfg)).toBeNull();
  });
});

describe('Dominant Cycles study', () => {
  const closes = synth(420, [[40, 4, 0.3]], 0.05);
  const bars = barsFromCloses(closes);
  const cfg = resolveConfig(cycles, {});
  const r = computeStudy(cycles, cfg, bars);

  it('reports the dominant period once enough bars exist', () => {
    expect(Number.isNaN(r.lines.period[20])).toBe(true);
    for (const i of [200, 300, 419]) expect(r.lines.period[i]).toBe(40);
  });

  it('fires CYCLE_LOW on the true troughs and CYCLE_HIGH on the crests (±1 bar)', () => {
    // troughs of cos(2πt/40 + 0.3): 2πt/40 + 0.3 = π (mod 2π) → t ≈ 18.1 + 40k
    const lows = r.signals.filter((s) => s.id === 'CYCLE_LOW' && s.i >= 200).map((s) => s.i);
    const highs = r.signals.filter((s) => s.id === 'CYCLE_HIGH' && s.i >= 200).map((s) => s.i);
    expect(lows.length).toBeGreaterThanOrEqual(5);
    expect(highs.length).toBeGreaterThanOrEqual(5);
    // crests: 2πt/40 + 0.3 = 0 (mod 2π) → t ≈ 38.1 + 40k
    for (const i of lows) expect(dist(i, 18.1, 40)).toBeLessThanOrEqual(1.5);
    for (const i of highs) expect(dist(i, 38.1, 40)).toBeLessThanOrEqual(1.5);
  });

  it('counts the bars to the next projected low and high', () => {
    const i = 400; // next trough at 418.1, next crest at 438.1
    expect(r.lines.nextLow[i]).toBeGreaterThanOrEqual(17);
    expect(r.lines.nextLow[i]).toBeLessThanOrEqual(19);
    expect(r.lines.nextHigh[i]).toBeGreaterThanOrEqual(37);
    expect(r.lines.nextHigh[i]).toBeLessThanOrEqual(39);
  });

  it('projects the next turns past the last bar, dated as time marks, and a path starting at the last close', () => {
    const g = r.geometry;
    const lows = (g.timeMarks ?? []).filter((m) => m.label === 'Cycle low').map((m) => m.i);
    // last bar 419; next trough ≈ 458.1
    expect(lows.some((i) => Math.abs(i - 458) <= 1)).toBe(true);
    const seg = g.segments ?? [];
    expect(seg[0].i1).toBe(419);
    expect(seg[0].p1).toBeCloseTo(closes[419], 9);
    expect(seg.at(-1)!.i2).toBe(419 + 40);
    expect(r.status?.chips[0].text).toMatch(/^Cycle 40/);
  });

  it('is deterministic', () => {
    const again = computeStudy(cycles, cfg, bars);
    expect(Array.from(again.lines.cycle)).toEqual(Array.from(r.lines.cycle));
    expect(again.signals).toEqual(r.signals);
  });
});
