import { z } from 'zod';
import { bool, defineStudy, int, num } from '../core/params';
import type { Geometry, Segment, SeriesCtx, StudyStatus } from '../core/types';

// ── Dominant Cycles: the Foundation for the Study of Cycles' four-step scan ──
//
// docs/INDICATORS.md §11. The FSC white paper on its Cycle Scanner describes four steps: detrend with a Hodrick–Prescott
// filter, find cycles with a Goertzel DFT, keep the ones a Bartels test calls genuine, and rank them by amplitude per bar.
// It names the methods but not their settings, so the settings it leaves out are ⚠ VERIFY inputs.
//
// No look-ahead: a scan at bar s reads closes up to s. Scans happen at bars with s mod stride = 0, so the same bars are
// scanned whatever the history length, and between scans each bar reads the latest scan's cycles carried forward.

const TAU = 2 * Math.PI;

export const cyclesSchema = z.object({
  window: int(300, 30, 5000, { title: 'Window (bars)', description: 'How many recent closes each scan analyses.' }),
  minPeriod: int(10, 3, 1000, { title: 'Shortest cycle (bars)' }),
  maxPeriod: int(100, 5, 2000, { title: 'Longest cycle (bars)', description: 'Also capped at window ÷ whole cycles required.' }),
  minCycles: int(3, 2, 20, { title: 'Whole cycles required', description: 'A period is only tested when the window holds this many full repetitions of it.' }),
  trendCutoff: int(0, 0, 10000, {
    title: 'Trend cutoff period (bars)',
    group: 'Method',
    verify: 'The FSC white paper uses a Hodrick–Prescott filter but does not publish λ. λ is set so cycles of this length are halved; 0 = twice the longest cycle.',
    description: 'Detrending: cycles longer than this are treated as trend. 0 = twice the longest cycle.',
  }),
  phaseCycles: int(2, 1, 10, {
    title: 'Current phase from the last N cycles',
    group: 'Method',
    verify: 'The white paper reads the current phase from a shorter, recent part of the data without saying how much.',
  }),
  minGenuine: num(49, 0, 100, {
    title: 'Bartels genuine % required',
    group: 'Method',
    step: 1,
    verify: 'The white paper recommends skipping cycles under 49 %. Its own test is "a more sophisticated" Bartels test that is not published; this is the classic one.',
    description: 'Genuine % = (1 − Bartels score) × 100. On pure noise about half of all peaks clear 49 %.',
  }),
  cycles: int(3, 1, 10, { title: 'Cycles in the composite', description: 'The strongest genuine cycles are added together for the cycle line and the projection.' }),
  stride: int(5, 1, 100, { title: 'Rescan every (bars)', description: 'Scans run on bars whose index is a multiple of this. 1 scans every bar (slow on long histories).' }),
  logPrice: bool(false, { title: 'Analyse log prices', description: 'Better for long histories with large percentage moves.' }),
  showTurns: bool(true, { title: 'Label projected turns (CL / CH)', group: 'Display' }),
  projectBars: int(0, 0, 500, { title: 'Project ahead (bars)', group: 'Display', description: '0 = one dominant cycle.' }),
  projectTrend: bool(true, { title: 'Project the trend too', group: 'Display', description: 'Off: the projection is the cycles alone, around a flat line.' }),
  showFit: bool(false, { title: 'Show the fit over the window', group: 'Display' }),
});
export type CyclesCfg = z.infer<typeof cyclesSchema>;

export interface CycleFit {
  period: number;
  amp: number;
  /** phase on the window's last bar: the cycle is amp × cos(2π (t − last) ÷ period + phase) */
  phase: number;
  bartels: number;
  genuine: number;
  /** amplitude per bar */
  strength: number;
}

export interface CycleScan {
  n: number;
  /** genuine cycles, strongest first */
  cycles: CycleFit[];
  /** every spectral peak tested, in period order */
  candidates: CycleFit[];
  /** trend on the last bar and its last step */
  trend: number;
  slope: number;
  /** HP trend over the window (scratch: valid until the next scan) */
  tau: Float64Array;
  /** every period tested, shortest first, with its amplitude and genuine % */
  spectrum: CycleFit[];
}

// scratch buffers, grown on demand (the engine is single-threaded per worker)
let D0 = new Float64Array(0);
let D1 = new Float64Array(0);
let D2 = new Float64Array(0);
let DD = new Float64Array(0);
let L1 = new Float64Array(0);
let L2 = new Float64Array(0);
let TR = new Float64Array(0);
let XS = new Float64Array(0);
let AMP = new Float64Array(0);
let YW = new Float64Array(0);
function ensure(n: number) {
  if (TR.length >= n) return;
  const m = Math.max(n, TR.length * 2, 64);
  D0 = new Float64Array(m);
  D1 = new Float64Array(m);
  D2 = new Float64Array(m);
  DD = new Float64Array(m);
  L1 = new Float64Array(m);
  L2 = new Float64Array(m);
  TR = new Float64Array(m);
  XS = new Float64Array(m);
}

/** λ that halves a cycle of `cutoff` bars: the HP cycle gain λ(2 − 2cos ω)² ÷ (1 + λ(2 − 2cos ω)²) is ½ there. */
export function hpLambda(cutoff: number): number {
  const c = 1 - Math.cos(TAU / cutoff);
  return 1 / (4 * c * c);
}

/**
 * Hodrick–Prescott trend of y[0..n−1]: solves (I + λKᵀK) τ = y (K = second differences), a symmetric pentadiagonal
 * system, by LDLᵀ. Returns a scratch view valid until the next call.
 */
export function hpTrend(y: ArrayLike<number>, n: number, lambda: number): Float64Array {
  ensure(n);
  const tr = TR.subarray(0, n);
  if (n < 3) {
    for (let t = 0; t < n; t++) tr[t] = y[t];
    return tr;
  }
  for (let t = 0; t < n; t++) {
    D0[t] = 1;
    D1[t] = 0;
    D2[t] = 0;
  }
  for (let r = 0; r < n - 2; r++) {
    D0[r] += lambda;
    D0[r + 1] += 4 * lambda;
    D0[r + 2] += lambda;
    D1[r] -= 2 * lambda;
    D1[r + 1] -= 2 * lambda;
    D2[r] += lambda;
  }
  // LDLᵀ: L1[i] = L(i, i−1), L2[i] = L(i, i−2)
  for (let i = 0; i < n; i++) {
    const l2 = i >= 2 ? D2[i - 2] / DD[i - 2] : 0;
    const l1 = i >= 1 ? (D1[i - 1] - (i >= 2 ? l2 * DD[i - 2] * L1[i - 1] : 0)) / DD[i - 1] : 0;
    DD[i] = D0[i] - (i >= 1 ? l1 * l1 * DD[i - 1] : 0) - (i >= 2 ? l2 * l2 * DD[i - 2] : 0);
    L1[i] = l1;
    L2[i] = l2;
  }
  for (let i = 0; i < n; i++) tr[i] = y[i] - (i >= 1 ? L1[i] * tr[i - 1] : 0) - (i >= 2 ? L2[i] * tr[i - 2] : 0);
  for (let i = 0; i < n; i++) tr[i] /= DD[i];
  for (let i = n - 1; i >= 0; i--) tr[i] -= (i + 1 < n ? L1[i + 1] * tr[i + 1] : 0) + (i + 2 < n ? L2[i + 2] * tr[i + 2] : 0);
  return tr;
}

/** Bartels score of segment vectors (re[j], im[j]): exp(−|Σ R_j|² ÷ Σ |R_j|²). 1 = no evidence; e^−k = k segments in phase. */
export function bartelsScore(re: ArrayLike<number>, im: ArrayLike<number>): number {
  let sr = 0;
  let si = 0;
  let ss = 0;
  for (let j = 0; j < re.length; j++) {
    sr += re[j];
    si += im[j];
    ss += re[j] * re[j] + im[j] * im[j];
  }
  return ss > 0 ? Math.exp(-(sr * sr + si * si) / ss) : 1;
}

type ScanCfg = Pick<CyclesCfg, 'minPeriod' | 'maxPeriod' | 'minCycles' | 'trendCutoff' | 'phaseCycles' | 'minGenuine'>;

/** The four FSC steps over y[0..n−1] (oldest first). null when the window is shorter than minCycles × minPeriod. */
export function scanCycles(y: ArrayLike<number>, n: number, cfg: ScanCfg): CycleScan | null {
  if (n < cfg.minCycles * cfg.minPeriod) return null;
  const maxP = Math.min(cfg.maxPeriod, Math.floor(n / cfg.minCycles));
  // 1. detrend
  const tau = hpTrend(y, n, hpLambda(cfg.trendCutoff || 2 * cfg.maxPeriod));
  for (let t = 0; t < n; t++) XS[t] = y[t] - tau[t];
  // 2. Goertzel per period over whole cycles ending on the last bar, one segment per cycle
  if (AMP.length < maxP + 2) AMP = new Float64Array(maxP + 2);
  const fits: (CycleFit | null)[] = [];
  for (let p = cfg.minPeriod; p <= maxP; p++) {
    const w = TAU / p;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const coeff = 2 * cw;
    const k = Math.floor(n / p);
    let rr = 0;
    let ri = 0;
    let pr = 0;
    let pi = 0;
    let ss = 0;
    for (let j = 0; j < k; j++) {
      let s1 = 0;
      let s2 = 0;
      for (let t = n - (j + 1) * p; t < n - j * p; t++) {
        const s0 = XS[t] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      // R_j = Σ x(t) e^(−iω(t − last)): the phase reference is the last bar for every whole-cycle segment
      const re = s1 - s2 * cw;
      const im = s2 * sw;
      rr += re;
      ri += im;
      ss += re * re + im * im;
      if (j < cfg.phaseCycles) {
        pr += re;
        pi += im;
      }
    }
    const amp = (2 * Math.hypot(rr, ri)) / (k * p);
    AMP[p] = amp;
    const bartels = ss > 0 ? Math.exp(-(rr * rr + ri * ri) / ss) : 1;
    fits[p] = { period: p, amp, phase: Math.atan2(pi, pr), bartels, genuine: (1 - bartels) * 100, strength: amp / p };
  }
  // 3. peaks of the amplitude spectrum, tested with Bartels; 4. ranked by strength
  const candidates: CycleFit[] = [];
  for (let p = cfg.minPeriod + 1; p < maxP; p++) if (AMP[p] > AMP[p - 1] && AMP[p] >= AMP[p + 1]) candidates.push(fits[p]!);
  const cycles = candidates.filter((c) => c.genuine >= cfg.minGenuine).sort((a, b) => b.strength - a.strength || a.period - b.period);
  const spectrum: CycleFit[] = [];
  for (let p = cfg.minPeriod; p <= maxP; p++) spectrum.push(fits[p]!);
  return { n, cycles, candidates, trend: tau[n - 1], slope: tau[n - 1] - tau[n - 2], tau, spectrum };
}

/** A scan's composite, as plain numbers (study state must be structured-cloneable). */
interface Model {
  /** bar the scan ran on (−1 = none yet) */
  s: number;
  per: number[];
  amp: number[];
  th: number[];
  trend: number;
  slope: number;
  dom: number;
  genuine: number;
  strength: number;
  /** offsets h (bars after s) where the composite has a local low / high, from 0 to stride + maxPeriod */
  lows: number[];
  highs: number[];
}

interface CyclesState extends Model {
  lastLow: number;
  lastHigh: number;
}

function comp(m: Pick<Model, 'per' | 'amp' | 'th'>, h: number): number {
  let v = 0;
  for (let k = 0; k < m.per.length; k++) v += m.amp[k] * Math.cos((TAU * h) / m.per[k] + m.th[k]);
  return v;
}

/** local lows / highs of the composite at offsets 0…last */
function turns(m: Pick<Model, 'per' | 'amp' | 'th'>, last: number, lows: number[], highs: number[]) {
  lows.length = 0;
  highs.length = 0;
  let a = comp(m, -1);
  let b = comp(m, 0);
  for (let h = 0; h <= last; h++) {
    const c = comp(m, h + 1);
    if (b < a && b <= c) lows.push(h);
    else if (b > a && b >= c) highs.push(h);
    a = b;
    b = c;
  }
}

const srcAt = (cfg: CyclesCfg, c: number) => (cfg.logPrice ? Math.log(c) : c);

/** Scan the window ending at bar i into `m` (returns the scan, or null when there are too few bars). */
function scanAt(cfg: CyclesCfg, m: Model, x: SeriesCtx, i: number, ahead: number): CycleScan | null {
  const n = Math.min(cfg.window, i + 1);
  if (n < cfg.minCycles * cfg.minPeriod) return null;
  if (YW.length < n) YW = new Float64Array(Math.max(n, YW.length * 2));
  for (let t = 0; t < n; t++) YW[t] = srcAt(cfg, x.c[i - n + 1 + t]);
  const r = scanCycles(YW, n, cfg);
  m.s = i;
  const top = r ? r.cycles.slice(0, cfg.cycles) : [];
  m.per = top.map((c) => c.period);
  m.amp = top.map((c) => c.amp);
  m.th = top.map((c) => c.phase);
  m.trend = r ? r.trend : NaN;
  m.slope = r ? r.slope : NaN;
  m.dom = top.length ? top[0].period : NaN;
  m.genuine = top.length ? top[0].genuine : NaN;
  m.strength = top.length ? top[0].strength : NaN;
  if (top.length) turns(m, ahead, m.lows, m.highs);
  else {
    m.lows.length = 0;
    m.highs.length = 0;
  }
  return r;
}

const newModel = (): Model => ({ s: -1, per: [], amp: [], th: [], trend: NaN, slope: NaN, dom: NaN, genuine: NaN, strength: NaN, lows: [], highs: [] });

/** first offset ≥ h in a sorted list, as bars from h (NaN = none in range) */
function nextOf(list: number[], h: number): number {
  for (const v of list) if (v >= h) return v - h;
  return NaN;
}

// the projection and status chip rescan the newest bar; geometry and status are asked for together, so keep one result
let memo: { c: Float64Array; len: number; last: number; cfg: CyclesCfg; m: Model; scan: { n: number; tau: Float64Array } | null } | null = null;
function current(cfg: CyclesCfg, ctx: SeriesCtx) {
  const T = ctx.len - 1;
  if (memo && memo.c === ctx.c && memo.len === ctx.len && memo.last === ctx.c[T] && memo.cfg === cfg) return memo;
  const m = newModel();
  const H = cfg.projectBars || cfg.maxPeriod;
  const r = T >= 0 ? scanAt(cfg, m, ctx, T, Math.max(H, cfg.maxPeriod)) : null;
  memo = { c: ctx.c, len: ctx.len, last: ctx.c[T], cfg, m, scan: r ? { n: r.n, tau: Float64Array.from(r.tau) } : null };
  return memo;
}

export const cycles = defineStudy(cyclesSchema, {
  id: 'cycles',
  name: 'Dominant Cycles (FSC method)',
  shortName: 'Cycles',
  version: '1.0.0',
  category: 'Cycles',
  description:
    'Detrends price, finds its cycles with a Goertzel spectrum, keeps those a Bartels test calls genuine and ranks them by strength per bar, as the Foundation for the Study of Cycles describes. Plots the composite of the strongest cycles and projects it ahead.',
  overlay: false,
  verify: [
    { key: 'trendCutoff', note: 'HP λ not published by FSC: set from a cutoff period, default twice the longest cycle' },
    { key: 'phaseCycles', note: 'Current phase from the last 2 cycles; FSC says only "a shorter subset"' },
    { key: 'minGenuine', note: 'Classic Bartels test at FSC’s 49 % threshold; FSC’s own variant is unpublished' },
  ],
  outputs: () => [
    { kind: 'line', id: 'cycle', title: 'Composite cycle', color: 'accent', width: 2 },
    { kind: 'line', id: 'detrended', title: 'Detrended price', color: 'muted' },
    { kind: 'data', id: 'period', title: 'Dominant period' },
    { kind: 'data', id: 'genuine', title: 'Genuine %' },
    { kind: 'data', id: 'strength', title: 'Strength (amplitude per bar)' },
    { kind: 'data', id: 'nextLow', title: 'Bars to projected low' },
    { kind: 'data', id: 'nextHigh', title: 'Bars to projected high' },
    { kind: 'hline', id: 'zero', title: 'Trend', value: 0, color: 'muted', style: 'dotted' },
  ],
  signals: [
    { id: 'CYCLE_LOW', dir: 'bull', description: 'The composite of the dominant cycles makes a projected low on this bar' },
    { id: 'CYCLE_HIGH', dir: 'bear', description: 'The composite of the dominant cycles makes a projected high on this bar' },
  ],
  styleGroups: [
    { id: 'lowLabels', title: 'Projected low labels (CL)', kind: 'text' },
    { id: 'highLabels', title: 'Projected high labels (CH)', kind: 'text' },
    { id: 'projection', title: 'Projection', kind: 'line' },
    { id: 'lowDates', title: 'Projected low dates', kind: 'time' },
    { id: 'highDates', title: 'Projected high dates', kind: 'time' },
    { id: 'fit', title: 'Fit over the window', kind: 'line' },
  ],
  init: (): CyclesState => ({ ...newModel(), lastLow: -1e9, lastHigh: -1e9 }),
  update(cfg, st, x, w) {
    const i = w.i;
    if (i % cfg.stride === 0) scanAt(cfg, st, x, i, cfg.stride + cfg.maxPeriod);
    if (st.s < 0 || !st.per.length) {
      if (w.inspecting) w.inspect('Dominant cycle', false, st.s < 0 ? 'no scan yet (too few bars)' : `no cycle cleared ${cfg.minGenuine}% genuine at the scan on bar ${st.s}`);
      return;
    }
    const h = i - st.s;
    w.line(0, comp(st, h));
    w.line(1, srcAt(cfg, x.c[i]) - (st.trend + st.slope * h));
    w.line(2, st.dom);
    w.line(3, st.genuine);
    w.line(4, st.strength);
    w.line(5, nextOf(st.lows, h));
    w.line(6, nextOf(st.highs, h));
    const isLow = st.lows.includes(h);
    const isHigh = st.highs.includes(h);
    if (w.inspecting) {
      const parts = st.per.map((p, k) => `${p} bars (amp ${st.amp[k].toPrecision(3)})`).join(', ');
      w.inspect('Dominant cycle', true, `${st.dom} bars, ${st.genuine.toFixed(0)}% genuine, strength ${st.strength.toPrecision(3)}; scanned on bar ${st.s}`);
      w.inspect('Composite', true, parts);
      w.inspect('Projected low on this bar', isLow, `next low in ${nextOf(st.lows, h)} bars`);
      w.inspect('Projected high on this bar', isHigh, `next high in ${nextOf(st.highs, h)} bars`);
    }
    const gap = st.dom / 2;
    const tip = `${st.dom}-bar cycle, ${st.genuine.toFixed(0)}% genuine`;
    if (isLow && i - st.lastLow >= gap) {
      st.lastLow = i;
      w.signal('CYCLE_LOW', 'bull', x.l[i], `Cycle low (${st.dom})`);
      if (cfg.showTurns) w.marker({ i, text: 'CL', pos: 'below', color: 'bull', row: 1, style: 'muted', tooltip: `Projected cycle low: ${tip}`, group: 'lowLabels' });
    }
    if (isHigh && i - st.lastHigh >= gap) {
      st.lastHigh = i;
      w.signal('CYCLE_HIGH', 'bear', x.h[i], `Cycle high (${st.dom})`);
      if (cfg.showTurns) w.marker({ i, text: 'CH', pos: 'above', color: 'bear', row: 1, style: 'muted', tooltip: `Projected cycle high: ${tip}`, group: 'highLabels' });
    }
  },
  geometry(cfg, _st, ctx): Geometry {
    const { m, scan } = current(cfg, ctx);
    if (!m.per.length || !scan) return {};
    const T = ctx.len - 1;
    const H = Math.min(cfg.projectBars || m.dom, 500);
    const path = (h: number) => (cfg.projectTrend ? m.trend + m.slope * h : m.trend) + comp(m, h);
    const off = srcAt(cfg, ctx.c[T]) - path(0);
    const price = (v: number) => (cfg.logPrice ? Math.exp(v) : v);
    const segments: Segment[] = [];
    for (let h = 0; h < H; h++)
      segments.push({ i1: T + h, p1: price(path(h) + off), i2: T + h + 1, p2: price(path(h + 1) + off), color: 'accent', style: 'dashed', width: 2, group: 'projection', label: h === H - 1 ? `${m.dom}-bar cycle` : undefined });
    if (cfg.showFit) {
      const n = scan.n;
      const fit = (t: number) => price(scan.tau[t] + comp(m, t - (n - 1)));
      for (let t = 0; t < n - 1; t++) segments.push({ i1: T - n + 1 + t, p1: fit(t), i2: T - n + 2 + t, p2: fit(t + 1), color: 'info', style: 'dotted', width: 1, group: 'fit' });
    }
    const timeMarks: NonNullable<Geometry['timeMarks']> = [];
    for (const h of m.lows) if (h >= 1 && h <= H) timeMarks.push({ i: T + h, label: 'Cycle low', color: 'bull', group: 'lowDates' });
    for (const h of m.highs) if (h >= 1 && h <= H) timeMarks.push({ i: T + h, label: 'Cycle high', color: 'bear', group: 'highDates' });
    timeMarks.sort((a, b) => a.i - b.i);
    return { segments, timeMarks };
  },
  status(cfg, _st, ctx): StudyStatus {
    const { m } = current(cfg, ctx);
    if (!m.per.length) return { chips: [{ text: 'No genuine cycle', dir: 'neutral' }] };
    const lo = nextOf(m.lows, 1);
    const hi = nextOf(m.highs, 1);
    const chips: StudyStatus['chips'] = [{ text: `Cycle ${m.dom} · ${m.genuine.toFixed(0)}%`, dir: 'neutral', strength: m.genuine / 100 }];
    if (Number.isFinite(lo) && !(hi < lo)) chips.push({ text: `Low in ${lo + 1}`, dir: 'bull' });
    else if (Number.isFinite(hi)) chips.push({ text: `High in ${hi + 1}`, dir: 'bear' });
    return {
      chips,
      values: { period: m.dom, genuine: Math.round(m.genuine), strength: m.strength, cycles: m.per.join(', '), nextLow: Number.isFinite(lo) ? lo + 1 : null, nextHigh: Number.isFinite(hi) ? hi + 1 : null },
    };
  },
});
