import { z } from 'zod';
import { bool, defineStudy, int, text } from '../core/params';
import type { Geometry, SeriesCtx, StudyStatus } from '../core/types';
import { mulberry32 } from '../signals/tester';
import { hpLambda, hpTrend, scanCycles } from './cycles';

// ── Cycle Composite and the Cycle Finder's maths (docs/INDICATORS.md §14) ───
//
// A least-squares fit of chosen cycle lengths to detrended price, the composite they make, an out-of-sample test against
// random phases, and a BIC-ranked search over combinations. The composite is a fit over the whole window (current-state
// geometry, redrawn every bar), not a signal: the test is what says whether it projected anything.

const TAU = 2 * Math.PI;
const DAY = 86_400_000;
const YEAR = 365.25 * DAY;

export interface CycleModel {
  periods: number[];
  amp: number[];
  /** phase at the fit's last bar: cycle j is amp × cos(2π h ÷ period + phase) at h bars after it */
  phase: number[];
  mean: number;
  r2: number;
  n: number;
}

/** Solve A β = b (A is m × m, row-major, symmetric positive semi-definite) with a tiny ridge and partial pivoting. */
function solve(A: Float64Array, b: Float64Array, m: number): Float64Array {
  const M = Float64Array.from(A);
  const v = Float64Array.from(b);
  let tr = 0;
  for (let i = 0; i < m; i++) tr += M[i * m + i];
  const ridge = (1e-12 * tr) / m || 1e-300;
  for (let i = 0; i < m; i++) M[i * m + i] += ridge;
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r * m + c]) > Math.abs(M[piv * m + c])) piv = r;
    if (piv !== c) {
      for (let k = 0; k < m; k++) [M[c * m + k], M[piv * m + k]] = [M[piv * m + k], M[c * m + k]];
      [v[c], v[piv]] = [v[piv], v[c]];
    }
    const d = M[c * m + c];
    if (d === 0) continue;
    for (let r = c + 1; r < m; r++) {
      const f = M[r * m + c] / d;
      if (!f) continue;
      for (let k = c; k < m; k++) M[r * m + k] -= f * M[c * m + k];
      v[r] -= f * v[c];
    }
  }
  const x = new Float64Array(m);
  for (let r = m - 1; r >= 0; r--) {
    let s = v[r];
    for (let k = r + 1; k < m; k++) s -= M[r * m + k] * x[k];
    const d = M[r * m + r];
    x[r] = d ? s / d : 0;
  }
  return x;
}

/** Basis column k of the design (0 = constant, 2j + 1 = cos, 2j + 2 = sin of period j) at bar t of an n-bar fit. */
const basis = (periods: number[], k: number, t: number, n: number) => {
  if (k === 0) return 1;
  const j = (k - 1) >> 1;
  const a = (TAU * (t - (n - 1))) / periods[j];
  return k & 1 ? Math.cos(a) : Math.sin(a);
};

function modelFrom(periods: number[], beta: Float64Array, rss: number, tss: number, n: number): CycleModel {
  const amp: number[] = [];
  const phase: number[] = [];
  for (let j = 0; j < periods.length; j++) {
    const a = beta[2 * j + 1];
    const b = beta[2 * j + 2];
    amp.push(Math.hypot(a, b));
    phase.push(Math.atan2(-b, a));
  }
  return { periods: periods.slice(), amp, phase, mean: beta[0], r2: tss > 0 ? 1 - rss / tss : NaN, n };
}

/** Least squares of x[0..n−1] on a constant plus a cosine and sine at each period (any positive length in bars). */
export function fitCycles(x: ArrayLike<number>, n: number, periods: number[]): CycleModel {
  const m = 2 * periods.length + 1;
  const G = new Float64Array(m * m);
  const g = new Float64Array(m);
  const row = new Float64Array(m);
  let sx = 0;
  let sxx = 0;
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < m; k++) row[k] = basis(periods, k, t, n);
    const xt = x[t];
    sx += xt;
    sxx += xt * xt;
    for (let r = 0; r < m; r++) {
      g[r] += row[r] * xt;
      for (let c = 0; c < m; c++) G[r * m + c] += row[r] * row[c];
    }
  }
  const beta = solve(G, g, m);
  let rss = 0;
  for (let t = 0; t < n; t++) {
    let f = 0;
    for (let k = 0; k < m; k++) f += beta[k] * basis(periods, k, t, n);
    rss += (x[t] - f) ** 2;
  }
  return modelFrom(periods, beta, rss, sxx - (sx * sx) / n, n);
}

/** The composite h bars after the fit's last bar (h ≤ 0 reads back into the fit window). */
export function compositeAt(m: Pick<CycleModel, 'periods' | 'amp' | 'phase'>, h: number): number {
  let v = 0;
  for (let j = 0; j < m.periods.length; j++) v += m.amp[j] * Math.cos((TAU * h) / m.periods[j] + m.phase[j]);
  return v;
}

/** HP-detrended copy of y[0..n−1] (cutoff in bars, see hpLambda). */
export function detrendHP(y: ArrayLike<number>, n: number, cutoff: number): Float64Array {
  const tau = hpTrend(y, n, hpLambda(cutoff));
  const x = new Float64Array(n);
  for (let t = 0; t < n; t++) x[t] = y[t] - tau[t];
  return x;
}

function corr(a: ArrayLike<number>, b: ArrayLike<number>, n: number): number {
  let sa = 0;
  let sb = 0;
  for (let k = 0; k < n; k++) {
    sa += a[k];
    sb += b[k];
  }
  const ma = sa / n;
  const mb = sb / n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let k = 0; k < n; k++) {
    ab += (a[k] - ma) * (b[k] - mb);
    aa += (a[k] - ma) ** 2;
    bb += (b[k] - mb) ** 2;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : NaN;
}

export const RANDOM_PHASE_DRAWS = 200;

/**
 * Projection skill over `truth` (the detrended series over the test bars): correlation of the model's projection with
 * it, and the % of random-phase redraws of the same cycles that correlate worse.
 */
export function projectionSkill(m: Pick<CycleModel, 'periods' | 'amp' | 'phase'>, truth: ArrayLike<number>): { r: number; beats: number } {
  const H = truth.length;
  if (H < 3) return { r: NaN, beats: NaN };
  const p = new Float64Array(H);
  for (let h = 1; h <= H; h++) p[h - 1] = compositeAt(m, h);
  const r = corr(p, truth, H);
  if (!Number.isFinite(r)) return { r, beats: NaN };
  const rnd = mulberry32(1);
  const ph = m.phase.slice();
  let worse = 0;
  for (let d = 0; d < RANDOM_PHASE_DRAWS; d++) {
    for (let j = 0; j < ph.length; j++) ph[j] = rnd() * TAU;
    for (let h = 1; h <= H; h++) p[h - 1] = compositeAt({ periods: m.periods, amp: m.amp, phase: ph }, h);
    const rr = corr(p, truth, H);
    if (rr < r) worse++;
  }
  return { r, beats: (worse / RANDOM_PHASE_DRAWS) * 100 };
}

export interface CycleTest {
  /** model fitted on the training bars (its last bar is the last training bar) */
  model: CycleModel;
  train: number;
  /** detrended whole window (the truth over the test bars) */
  full: Float64Array;
  r: number;
  beats: number;
}

/** Fit on y[0..n−test−1] (detrended on those bars only), project over the last `test` bars and score it (§14). */
export function cycleTest(y: ArrayLike<number>, n: number, periods: number[], test: number, cutoff: number): CycleTest {
  const train = n - test;
  const xt = detrendHP(y, train, cutoff);
  const model = fitCycles(xt, train, periods);
  const full = detrendHP(y, n, cutoff);
  const s = test > 0 ? projectionSkill(model, full.subarray(train)) : { r: NaN, beats: NaN };
  return { model, train, full, r: s.r, beats: s.beats };
}

export interface ComboResult {
  periods: number[];
  bic: number;
  r2: number;
  /** out-of-sample correlation and the % of random-phase redraws it beats */
  testR: number;
  beats: number;
}

/**
 * Every subset of 1…maxCycles of `candidates`, fitted on the training bars and ranked by BIC (the test bars never enter
 * the ranking). Returns the best `top`, each with its out-of-sample score.
 */
export function searchCycleCombos(y: ArrayLike<number>, n: number, candidates: number[], opts: { maxCycles: number; test: number; cutoff: number; top?: number }): ComboResult[] {
  const K = candidates.length;
  const train = n - opts.test;
  if (!K || train < 10) return [];
  const x = detrendHP(y, train, opts.cutoff);
  const full = opts.test > 0 ? detrendHP(y, n, opts.cutoff) : null;
  // the Gram matrix of every candidate column, once; a subset's normal equations are its sub-block
  const M = 2 * K + 1;
  const G = new Float64Array(M * M);
  const g = new Float64Array(M);
  const row = new Float64Array(M);
  let sx = 0;
  let sxx = 0;
  for (let t = 0; t < train; t++) {
    for (let k = 0; k < M; k++) row[k] = basis(candidates, k, t, train);
    sx += x[t];
    sxx += x[t] * x[t];
    for (let r = 0; r < M; r++) {
      g[r] += row[r] * x[t];
      for (let c = r; c < M; c++) G[r * M + c] += row[r] * row[c];
    }
  }
  for (let r = 0; r < M; r++) for (let c = 0; c < r; c++) G[r * M + c] = G[c * M + r];
  const tss = sxx - (sx * sx) / train;
  const scored: { idx: number[]; bic: number; r2: number; beta: Float64Array }[] = [];
  const maxC = Math.min(opts.maxCycles, K);
  const pick: number[] = [];
  const visit = (start: number) => {
    if (pick.length) {
      const cols = [0, ...pick.flatMap((j) => [2 * j + 1, 2 * j + 2])];
      const m = cols.length;
      const A = new Float64Array(m * m);
      const b = new Float64Array(m);
      for (let r = 0; r < m; r++) {
        b[r] = g[cols[r]];
        for (let c = 0; c < m; c++) A[r * m + c] = G[cols[r] * M + cols[c]];
      }
      const beta = solve(A, b, m);
      let fit = 0;
      for (let r = 0; r < m; r++) fit += beta[r] * b[r];
      const rss = Math.max(sxx - fit, 1e-300);
      scored.push({ idx: pick.slice(), bic: train * Math.log(rss / train) + m * Math.log(train), r2: tss > 0 ? 1 - rss / tss : NaN, beta });
    }
    if (pick.length === maxC) return;
    for (let j = start; j < K; j++) {
      pick.push(j);
      visit(j + 1);
      pick.pop();
    }
  };
  visit(0);
  scored.sort((a, b) => a.bic - b.bic || a.idx.length - b.idx.length);
  return scored.slice(0, opts.top ?? 10).map((s) => {
    const periods = s.idx.map((j) => candidates[j]);
    const model = modelFrom(periods, s.beta, 0, 0, train);
    const sk = full ? projectionSkill(model, full.subarray(train)) : { r: NaN, beats: NaN };
    return { periods, bic: s.bic, r2: s.r2, testR: sk.r, beats: sk.beats };
  });
}

/** Local lows and highs of values[from..to] (indices into values). */
export function turnsOf(values: ArrayLike<number>, from: number, to: number): { lows: number[]; highs: number[] } {
  const lows: number[] = [];
  const highs: number[] = [];
  for (let k = Math.max(1, from); k <= Math.min(to, values.length - 2); k++) {
    const a = values[k - 1];
    const b = values[k];
    const c = values[k + 1];
    if (b < a && b <= c) lows.push(k);
    else if (b > a && b >= c) highs.push(k);
  }
  return { lows, highs };
}

/** Bars per year of a series: (bars − 1) ÷ years spanned (NaN with fewer than two bars). */
export function barsPerYear(t: ArrayLike<number>, n: number): number {
  return n >= 2 && t[n - 1] > t[0] ? ((n - 1) * YEAR) / (t[n - 1] - t[0]) : NaN;
}

export interface CatalogCycle {
  id: string;
  name: string;
  /** length in calendar days */
  days: number;
  note: string;
}

/** Commonly cited cycles (names, not claims: each is measured on the data like any other length). */
export const CYCLE_CATALOG: CatalogCycle[] = [
  { id: 'h20d', name: '20-day', days: 28, note: 'Hurst-style nominal cycle (20 trading days)' },
  { id: 'h40d', name: '40-day', days: 56, note: 'Hurst-style nominal cycle (40 trading days)' },
  { id: 'h80d', name: '80-day', days: 112, note: 'Hurst-style nominal cycle (80 trading days)' },
  { id: 'h20w', name: '20-week', days: 140, note: 'Hurst-style nominal cycle' },
  { id: 'h40w', name: '40-week', days: 280, note: 'Hurst-style nominal cycle' },
  { id: 'annual', name: 'Annual', days: 365.25, note: 'Calendar year (see Seasonal Composite)' },
  { id: 'h18m', name: '18-month', days: 548, note: 'Hurst-style nominal cycle' },
  { id: 'k40m', name: '40-month', days: 1217.5, note: 'Kitchin inventory cycle; the FSC’s 40-month stock cycle' },
  { id: 'pres', name: '4-year', days: 1461, note: 'Presidential / election cycle' },
  { id: 'h54m', name: '54-month', days: 1643, note: 'Hurst-style nominal cycle' },
  { id: 'juglar', name: '9-year', days: 3287, note: 'Juglar business-investment cycle' },
  { id: 'decennial', name: 'Decennial', days: 3652.5, note: '10-year cycle (see Decennial Pattern)' },
  { id: 'kuznets', name: '18-year', days: 6574.5, note: 'Kuznets / real-estate cycle' },
  { id: 'kondratieff', name: '54-year', days: 19723.5, note: 'Kondratieff long wave' },
];

/** Catalog cycles in bars for a series with `bpy` bars per year, keeping those that fit `minRepeats` times in `nBars`. */
export function catalogInBars(bpy: number, nBars: number, minRepeats = 2, minBars = 6): (CatalogCycle & { period: number })[] {
  if (!(bpy > 0)) return [];
  return CYCLE_CATALOG.map((c) => ({ ...c, period: (c.days / 365.25) * bpy })).filter((c) => c.period >= minBars && c.period * minRepeats <= nBars);
}

/**
 * Keep cycles in the given (strongest-first) order, skipping any within `ratio` of one already kept: neighbouring
 * spectral peaks (176 and 181 bars) are one cycle, and fitting both makes a spurious beat.
 */
export function distinctPeriods(periods: number[], ratio = 1.2): number[] {
  const out: number[] = [];
  for (const p of periods) if (!out.some((q) => Math.max(p, q) / Math.min(p, q) < ratio)) out.push(p);
  return out;
}

/** "184, 357" → [184, 357] (positive numbers only, duplicates dropped). */
export function parsePeriods(s: string): number[] {
  const out: number[] = [];
  for (const part of s.split(/[,;\s]+/)) {
    const v = Number(part);
    if (Number.isFinite(v) && v >= 2 && !out.includes(v)) out.push(v);
  }
  return out;
}

// ── the chart study ──────────────────────────────────────────────────────────

export const cycleCompositeSchema = z.object({
  periods: text('', {
    title: 'Cycle lengths (bars)',
    description: 'Comma-separated, e.g. 184, 357. Empty = the strongest genuine cycles found automatically. The Cycle Finder panel fills this in.',
  }),
  autoCycles: int(3, 1, 8, { title: 'Automatic: how many cycles' }),
  window: int(0, 0, 20000, { title: 'Fit window (bars)', description: '0 = every bar on the chart.' }),
  logPrice: bool(true, { title: 'Fit log prices' }),
  trendCutoff: int(0, 0, 100000, { title: 'Trend cutoff period (bars)', group: 'Method', description: '0 = twice the longest cycle.' }),
  testBars: int(0, 0, 20000, {
    title: 'Out-of-sample test (last N bars)',
    group: 'Method',
    description: 'Fit without the last N bars and project over them, so that stretch of the curve is an honest forecast. The status shows how it did against random phases.',
  }),
  projectBars: int(0, 0, 5000, { title: 'Project ahead (bars)', group: 'Display', description: '0 = half the longest cycle.' }),
  showTurns: bool(true, { title: 'Date the projected turns', group: 'Display' }),
});
export type CycleCompositeCfg = z.infer<typeof cycleCompositeSchema>;

interface CompositeFit {
  periods: number[];
  model: CycleModel;
  /** bar index of the window's first bar, the fit's last bar and the chart's last bar */
  i0: number;
  tf: number;
  T: number;
  proj: number;
  test: number;
  r: number;
  beats: number;
  values: number[];
}

let memo: { c: Float64Array; len: number; last: number; cfg: CycleCompositeCfg; fit: CompositeFit | null } | null = null;

function compositeFit(cfg: CycleCompositeCfg, ctx: SeriesCtx): CompositeFit | null {
  const T = ctx.len - 1;
  if (memo && memo.c === ctx.c && memo.len === ctx.len && memo.last === ctx.c[T] && memo.cfg === cfg) return memo.fit;
  let fit: CompositeFit | null = null;
  const n = cfg.window ? Math.min(cfg.window, ctx.len) : ctx.len;
  if (n >= 30) {
    const y = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      const c = ctx.c[T - n + 1 + t];
      y[t] = cfg.logPrice ? Math.log(c) : c;
    }
    let periods = parsePeriods(cfg.periods);
    if (!periods.length) {
      const scan = scanCycles(y, n, { minPeriod: 10, maxPeriod: Math.floor(n / 3), minCycles: 3, trendCutoff: cfg.trendCutoff, phaseCycles: 2, minGenuine: 49 });
      periods = scan ? distinctPeriods(scan.cycles.map((c) => c.period)).slice(0, cfg.autoCycles) : [];
    }
    if (periods.length) {
      const test = n - cfg.testBars >= 30 ? cfg.testBars : 0;
      const cutoff = cfg.trendCutoff || 2 * Math.max(...periods);
      const ct = cycleTest(y, n, periods, test, cutoff);
      const proj = Math.min(cfg.projectBars || Math.round(Math.max(...periods) / 2), 5000);
      const tf = T - test;
      const i0 = T - n + 1;
      const values: number[] = [];
      for (let i = i0; i <= T + proj; i++) values.push(compositeAt(ct.model, i - tf));
      fit = { periods, model: ct.model, i0, tf, T, proj, test, r: ct.r, beats: ct.beats, values };
    }
  }
  memo = { c: ctx.c, len: ctx.len, last: ctx.c[T], cfg, fit };
  return fit;
}

const fmtP = (p: number) => (Number.isInteger(p) ? String(p) : p.toFixed(1));

export const cycleComposite = defineStudy(cycleCompositeSchema, {
  id: 'cycle-composite',
  name: 'Cycle Composite (FSC style)',
  shortName: 'Cycle Comp',
  version: '1.0.0',
  category: 'Cycles',
  description:
    'Fits chosen cycle lengths to price and draws their composite across the chart and into the future on its own scale, as the FSC Cycles App does. A fit in hindsight, not a signal: use the out-of-sample test (or the Cycle Finder panel) to see whether it projected anything.',
  overlay: true,
  outputs: () => [],
  styleGroups: [
    { id: 'wave', title: 'Composite', kind: 'line' },
    { id: 'lowDates', title: 'Projected low dates', kind: 'time' },
    { id: 'highDates', title: 'Projected high dates', kind: 'time' },
  ],
  init: () => ({}),
  update() {
    // geometry only: the composite is refitted on the whole window each time it is drawn
  },
  geometry(cfg, _st, ctx): Geometry {
    const f = compositeFit(cfg, ctx);
    if (!f) return {};
    const parts = [`Cycle composite ${f.periods.map(fmtP).join(' · ')}`, `fit r² ${f.model.r2.toFixed(2)}`];
    if (f.test) parts.push(`test r ${f.r.toFixed(2)}, beats ${f.beats.toFixed(0)}% of random phases`);
    const geo: Geometry = { waves: [{ i0: f.i0, values: f.values, last: f.T, cut: f.test ? f.tf : undefined, color: '#e040fb', label: parts.join(' · '), group: 'wave' }] };
    if (cfg.showTurns) {
      const t = turnsOf(f.values, f.T - f.i0 + 1, f.values.length - 2);
      const lows = t.lows.slice(0, 2);
      const highs = t.highs.slice(0, 2);
      geo.timeMarks = [
        ...lows.map((k) => ({ i: f.i0 + k, label: 'Cycle low', color: 'bull' as const, group: 'lowDates' })),
        ...highs.map((k) => ({ i: f.i0 + k, label: 'Cycle high', color: 'bear' as const, group: 'highDates' })),
      ].sort((a, b) => a.i - b.i);
    }
    return geo;
  },
  status(cfg, _st, ctx): StudyStatus {
    const f = compositeFit(cfg, ctx);
    if (!f) return { chips: [{ text: 'No cycles to fit', dir: 'neutral' }] };
    const { lows, highs } = turnsOf(f.values, f.T - f.i0 + 1, f.values.length - 2);
    const lo = lows.length ? f.i0 + lows[0] - f.T : NaN;
    const hi = highs.length ? f.i0 + highs[0] - f.T : NaN;
    const chips: StudyStatus['chips'] = [{ text: `Composite ${f.periods.map(fmtP).join('·')}`, dir: 'neutral', strength: Math.max(0, f.model.r2) }];
    if (Number.isFinite(lo) && !(hi < lo)) chips.push({ text: `Low in ${lo}`, dir: 'bull' });
    else if (Number.isFinite(hi)) chips.push({ text: `High in ${hi}`, dir: 'bear' });
    return {
      chips,
      values: { periods: f.periods.map(fmtP).join(', '), r2: f.model.r2, testBars: f.test, testR: Number.isFinite(f.r) ? f.r : null, beats: Number.isFinite(f.beats) ? f.beats : null, nextLow: Number.isFinite(lo) ? lo : null, nextHigh: Number.isFinite(hi) ? hi : null },
    };
  },
});
