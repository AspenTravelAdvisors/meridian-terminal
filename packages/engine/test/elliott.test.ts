import { describe, expect, it } from 'vitest';
import { type Pivot, type Writer, computeStudy, defaultsOf, degreeConfigs, dwave, elliottWave, parseRatios, resolveConfig, waveText, type ElliottCfg } from '../src';
import { at, newSeq, pivots, step } from '../src/studies/demark/dwave';
import { barsFromCloses } from './helpers';

/** Piecewise-linear closes through the given [bars, target] legs. */
function legs(start: number, spec: [number, number][]): number[] {
  const out: number[] = [start];
  let p = start;
  for (const [n, target] of spec) {
    for (let k = 1; k <= n; k++) out.push(p + ((target - p) * k) / n);
    p = target;
  }
  return out;
}

/** Closes along a nested Elliott shape: a five (or three) whose legs split again, `depth` levels down. */
const FIVE = { d: [1, -0.55, 1.7, -0.5, 1.0], t: [0.18, 0.12, 0.3, 0.14, 0.26] };
const THREE = { d: [1, -0.6, 1], t: [0.38, 0.24, 0.38] };
function nested(p0: number, p1: number, bars: number, depth: number, five: boolean): number[] {
  if (depth === 0 || bars < 6) return Array.from({ length: bars }, (_, k) => p0 + ((p1 - p0) * (k + 1)) / bars);
  const sh = five ? FIVE : THREE;
  const sum = sh.d.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let p = p0;
  let used = 0;
  sh.d.forEach((dd, k) => {
    const lastLeg = k === sh.d.length - 1;
    const q = lastLeg ? p1 : p + ((p1 - p0) * dd) / sum;
    const n = lastLeg ? bars - used : Math.round(bars * sh.t[k]);
    out.push(...nested(p, q, n, depth - 1, k % 2 === 0));
    used += n;
    p = q;
  });
  return out;
}

const arabic = { notation0: 'arabic', notation1: 'arabic', notation2: 'arabic' } as const;
const run = (closes: number[], cfg: Partial<ElliottCfg>) => computeStudy(elliottWave, resolveConfig(elliottWave, cfg), barsFromCloses(closes));
const labelled = (r: ReturnType<typeof run>, group = 'deg0') => (r.geometry.pivots ?? []).filter((p) => p.group === group && p.label);
const find = (ps: Pivot[], label: string) => ps.find((p) => p.label === label);

describe('Elliott Wave: degrees and labels', () => {
  it('scales the 21/13/8 ladder by 1.618 for the largest degree and 0.382 per degree down', () => {
    const [d0, d1, d2] = degreeConfigs(defaultsOf(elliottWave) as ElliottCfg);
    const ladder = (d: typeof d0) => [d.lbOrigin, d.lbW1, d.lbW2, d.lbW3, d.lbW4, d.lbW5, d.lbA, d.lbB, d.lbC];
    expect(ladder(d0)).toEqual([34, 21, 13, 34, 21, 34, 21, 13, 34]);
    expect(ladder(d1)).toEqual([13, 8, 5, 13, 8, 13, 8, 5, 13]);
    expect(ladder(d2)).toEqual([5, 3, 2, 5, 3, 5, 3, 2, 5]);
  });

  it('writes each degree in its own notation', () => {
    expect(['1', '2', '3', '4', '5', 'A', 'B', 'C'].map((l) => waveText('roman', l))).toEqual(['I', 'II', 'III', 'IV', 'V', 'A', 'B', 'C']);
    expect(['1', '3', 'B'].map((l) => waveText('paren', l))).toEqual(['(1)', '(3)', '(B)']);
    expect(['1', '3', 'B'].map((l) => waveText('romanLower', l))).toEqual(['i', 'iii', 'b']);
    expect(['2', '4', 'C'].map((l) => waveText('romanParen', l))).toEqual(['(ii)', '(iv)', '(c)']);
    expect(['1', '5', 'A'].map((l) => waveText('circled', l))).toEqual(['①', '⑤', 'Ⓐ']);
    expect(parseRatios('0.5, 0.618;1  x -2')).toEqual([0.5, 0.618, 1]);
  });
});

describe('Elliott Wave: nested degrees', () => {
  // a decline to an origin, then a five-wave advance whose legs split three levels down, then a three-wave correction
  const closes = [...nested(200, 100, 150, 0, true), ...nested(100, 400, 1500, 3, true), ...nested(400, 250, 500, 3, false)];
  const r = run(closes, { ...arabic, topScale: 2.618, direction: 'up', keepCompleted: 4 });
  const piv = r.geometry.pivots ?? [];
  const deg = (d: number) => piv.filter((p) => p.group === `deg${d}`);

  it.each([1, 2])('subdivides every degree-%i wave’s parent inside the parent’s start and end pivots', (d) => {
    const up = deg(d - 1);
    const dn = deg(d);
    expect(dn.filter((p) => p.label).length).toBeGreaterThan(0);
    const at = (ps: Pivot[], p: Pivot) => ps.findIndex((q) => q.i === p.i && q.price === p.price && q.start === p.start);
    // walk the smaller degree piece by piece: each starts on a larger pivot and, when finished, ends on the next one
    let pieces = 0;
    for (let k = 0; k < dn.length; ) {
      expect(dn[k].start).toBe(true);
      let e = k + 1;
      while (e < dn.length && !dn[e].start) e++;
      const piece = dn.slice(k + 1, e);
      // the larger wave this piece belongs to: the next labelled larger pivot after a larger pivot at the piece's start
      const j0 = Math.max(at(up, { ...dn[k], start: undefined }), at(up, dn[k]));
      expect(j0).toBeGreaterThanOrEqual(0);
      const parent = up.slice(j0 + 1).find((p) => p.label)!;
      const last = piece[piece.length - 1];
      if (parent.locked) expect([last.i, last.price]).toEqual([parent.i, parent.price]);
      // 1, 3, 5, A and C split into numbered waves; 2, 4 and B into a-b-c
      const five = ['1', '3', '5', 'A', 'C'].includes(parent.label);
      for (const p of piece) expect(five ? /^[1-5]$/.test(p.label) : /^[ABC]$/.test(p.label)).toBe(true);
      pieces++;
      k = e;
    }
    expect(pieces).toBeGreaterThanOrEqual(2);
  });

  it('finds finished five-wave and three-wave subdivisions', () => {
    const d1 = deg(1).filter((p) => p.label);
    expect(d1.some((p) => p.label === '5' && p.locked)).toBe(true);
    expect(d1.some((p) => p.label === 'C' && p.locked)).toBe(true);
  });

  it('draws the smallest degree first so its labels sit nearest the bars', () => {
    const firstOf = (g: string) => piv.findIndex((p) => p.group === g);
    expect(firstOf('deg2')).toBeLessThan(firstOf('deg1'));
    expect(firstOf('deg1')).toBeLessThan(firstOf('deg0'));
  });

  it('names its position from the largest degree to the smallest', () => {
    const def = computeStudy(elliottWave, defaultsOf(elliottWave), barsFromCloses(closes.slice(0, 1200)));
    expect(def.status?.chips[0].text).toMatch(/^EW ↓?[IVABC]+( › \([1-5ABC]\)✓?)?( › [ivabc]+✓?)?$/);
  });
});

describe('Elliott Wave: subdivisions stay anchored', () => {
  it('folds a finished five and the three after it into waves 1 and 2 instead of restarting', () => {
    // five waves up from 59.5, an A-B-C whose C breaks A (130) but holds the anchor, then a new high
    const c = legs(100, [[60, 60], [30, 100], [25, 80], [40, 140], [25, 120], [30, 160], [25, 130], [15, 145], [40, 100], [30, 170]]);
    const bars = barsFromCloses(c);
    const x = { t: Float64Array.from(bars, (b) => b.t), o: Float64Array.from(bars, (b) => b.o), h: Float64Array.from(bars, (b) => b.h), l: Float64Array.from(bars, (b) => b.l), c: Float64Array.from(bars, (b) => b.c), v: Float64Array.from(bars, (b) => b.v), len: bars.length, intervalMs: 0, aux: {} };
    const silent: Writer = { i: 0, provisional: false, line() {}, marker() {}, signal() {}, inspect() {}, inspecting: false };
    const count = (anchored: boolean) => {
      const q = newSeq();
      q.anchored = anchored;
      q.o = at(60, 59.5);
      for (let i = 61; i < bars.length; i++) step(defaultsOf(dwave) as never, q, x, 1, i, silent, 0);
      return pivots(q, 1).map((p) => `${p.label}:${p.price}`);
    };
    expect(count(true)).toEqual(['0:59.5', '1:160.5', '2:99.5', '3:170.5']);
    // the D-Wave machine itself completes the sequence and starts over from the C low
    expect(count(false)[0]).toBe('0:99.5');
  });
});

describe('Elliott Wave: Elliott’s rules (strict)', () => {
  const one = { ...arabic, degrees: 1, topScale: 1, direction: 'up' } as const;

  it('re-labels when wave 4 enters wave 1’s range: the old 3 becomes 1 and the wave-4 low becomes 2', () => {
    // 1 tops at 100.5 (high), 2 bottoms at 79.5, 3 tops at 140.5, then a fall to 95: below wave 1, above wave 2
    const c = legs(100, [[60, 60], [30, 100], [25, 80], [40, 140], [25, 95]]);
    const strict = labelled(run(c, one));
    expect(find(strict, '1')?.price).toBe(140.5);
    expect(find(strict, '2')?.price).toBe(94.5);
    expect(find(strict, '3')).toBeUndefined();
    const loose = labelled(run(c, { ...one, strictRules: false }));
    expect(find(loose, '3')?.price).toBe(140.5);
    expect(find(loose, '4')?.price).toBe(94.5);
  });

  it('re-labels when wave 3 would be the shortest: old 3 → 1, old 4 → 2, the advance → 3', () => {
    // wave 1 = 41 (59.5 → 100.5), wave 3 = 26 (84.5 → 110.5), wave 4 holds above wave 1, wave 5 runs 48 > 26
    const c = legs(100, [[60, 60], [30, 100], [20, 85], [25, 110], [15, 103], [40, 150]]);
    const strict = labelled(run(c, one));
    expect(find(strict, '1')?.price).toBe(110.5);
    expect(find(strict, '2')?.price).toBe(102.5);
    expect(find(strict, '3')?.price).toBe(150.5);
    expect(find(strict, '5')).toBeUndefined();
    const loose = labelled(run(c, { ...one, strictRules: false }));
    expect(loose.map((p) => p.label)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('with the rules off, its largest degree fires on the same bars as D-Wave on the same ladder', () => {
    const c = [...nested(200, 100, 120, 0, true), ...nested(100, 400, 900, 2, true), ...nested(400, 250, 300, 2, false)];
    const bars = barsFromCloses(c);
    const ew = computeStudy(elliottWave, resolveConfig(elliottWave, { topScale: 1, strictRules: false }), bars).signals.map((s) => `${s.i}|${s.id}`);
    const dw = computeStudy(dwave, defaultsOf(dwave), bars).signals.map((s) => `${s.i}|${s.id.replace(/^DWAVE_/, 'EW_')}`);
    expect(ew.length).toBeGreaterThan(5);
    expect(ew).toEqual(dw);
  });
});

describe('Elliott Wave: projections', () => {
  const one = { ...arabic, degrees: 1, topScale: 1, direction: 'up' } as const;
  const segs = (r: ReturnType<typeof run>) => r.geometry.segments ?? [];

  it('projects wave 3 from the end of wave 2 by multiples of wave 1, invalid below wave 2', () => {
    const c = legs(100, [[60, 60], [30, 100], [25, 80], [40, 140]]);
    const r = run(c, one);
    const piv = r.geometry.pivots ?? [];
    const S = piv.find((p) => p.start)!;
    const P1 = find(piv, '1')!;
    const P2 = find(piv, '2')!;
    expect(find(piv, '3')?.locked).toBe(false);
    const t = segs(r).filter((s) => s.label?.startsWith('3 ') && s.label !== '3 invalid');
    expect(t.map((s) => s.label)).toEqual(['3 1×', '3 1.618×', '3 2.618×']);
    t.forEach((s, k) => {
      expect(s.p1).toBeCloseTo(P2.price + [1, 1.618, 2.618][k] * (P1.price - S.price), 9);
      expect(s.i1).toBe(P2.i);
      expect(s.price).toBe(true);
      expect(s.i2).toBe(c.length - 1 + 20);
    });
    const inv = segs(r).find((s) => s.label === '3 invalid')!;
    expect(inv.p1).toBe(P2.price);
    expect(inv.style).toBe('dashed');
  });

  it('while wave 2 forms: its retracements of wave 1, the wave-3 targets from its low, invalid at the start', () => {
    const c = legs(100, [[60, 60], [30, 100], [25, 80]]);
    const r = run(c, one);
    const piv = r.geometry.pivots ?? [];
    const S = piv.find((p) => p.start)!;
    const P1 = find(piv, '1')!;
    const P2 = find(piv, '2')!;
    const by = (l: string) => segs(r).find((s) => s.label === l)!;
    expect(by('2 61.8%').p1).toBeCloseTo(P1.price - 0.618 * (P1.price - S.price), 9);
    expect(by('2 50%').i1).toBe(P1.i);
    expect(by('3 1.618×').p1).toBeCloseTo(P2.price + 1.618 * (P1.price - S.price), 9);
    expect(by('2 invalid').p1).toBe(S.price);
  });

  it('while wave 4 forms: retracements of wave 3, wave-5 targets, and invalid at wave 1’s peak (strict)', () => {
    const c = legs(100, [[60, 60], [30, 100], [25, 80], [40, 140], [20, 120]]);
    const r = run(c, one);
    const piv = r.geometry.pivots ?? [];
    const S = piv.find((p) => p.start)!;
    const [P1, P2, P3, P4] = ['1', '2', '3', '4'].map((l) => find(piv, l)!);
    const by = (l: string) => segs(r).find((s) => s.label === l)!;
    expect(by('4 38.2%').p1).toBeCloseTo(P3.price - 0.382 * (P3.price - P2.price), 9);
    expect(by('5 1×').p1).toBeCloseTo(P4.price + (P1.price - S.price), 9);
    expect(by('4 invalid').p1).toBe(P1.price);
    expect(segs(run(c, { ...one, strictRules: false })).find((s) => s.label === '4 invalid')!.p1).toBe(P2.price);
  });

  it('can be limited to the largest degree, or switched off', () => {
    const c = [...nested(200, 100, 120, 0, true), ...nested(100, 400, 900, 2, true)].slice(0, 1000);
    const groups = (cfg: Partial<ElliottCfg>) => new Set(segs(run(c, { topScale: 4, ...cfg })).map((s) => s.group));
    expect([...groups({ projections: 'largest' })].every((g) => g === 'proj0' || g === 'invalid')).toBe(true);
    expect(groups({ projections: 'off' }).size).toBe(0);
    expect(groups({ projections: 'all', showInvalidation: false }).has('invalid')).toBe(false);
  });
});
