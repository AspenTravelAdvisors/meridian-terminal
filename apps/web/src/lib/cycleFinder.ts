import { type Bar, type ComboResult, barsPerYear, catalogInBars, compositeAt, cycleTest, detrendHP, distinctPeriods, fitCycles, scanCycles, searchCycleCombos, turnsOf } from '@meridian/engine';

/**
 * Cycle Finder analysis (docs/INDICATORS.md §14), kept free of React so it can be tested: the spectrum of a series, its
 * detected and catalog cycles fitted one by one, a composite of the chosen ones with its out-of-sample test, and the
 * BIC-ranked combination search.
 */

export interface FinderOpts {
  log: boolean;
  minPeriod: number;
  /** 0 = bars ÷ 3 */
  maxPeriod: number;
  /** share of the bars held out for the test, in % */
  testPct: number;
}

export interface FinderRow {
  key: string;
  period: number;
  source: 'detected' | 'catalog';
  name: string;
  note?: string;
  /** amplitude: a fraction of price for log prices, price units otherwise */
  amp: number;
  strength: number;
  /** Bartels genuine % at the nearest whole period (null outside the scanned range) */
  genuine: number | null;
  /** bars from the last bar to this cycle's next low / high */
  nextLow: number;
  nextHigh: number;
  harmonic?: string;
}

export interface FinderAnalysis {
  n: number;
  bpy: number;
  msPerBar: number;
  lastT: number;
  maxP: number;
  cutoff: number;
  test: number;
  log: boolean;
  y: Float64Array;
  spectrum: { period: number; amp: number; genuine: number }[];
  rows: FinderRow[];
}

export const GENUINE_MIN = 49;
const TAU = 2 * Math.PI;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Bars from the fit's last bar to a single cycle's next low and high (in 0 < h ≤ period). */
export function nextTurns(period: number, phase: number): { low: number; high: number } {
  const w = TAU / period;
  const low = mod(Math.PI - phase, TAU) / w;
  const high = mod(-phase, TAU) / w;
  return { low: low > 1e-9 ? low : period, high: high > 1e-9 ? high : period };
}

export function analyseCycles(bars: Bar[], o: FinderOpts): FinderAnalysis | null {
  const fin = bars.filter((b) => b.final !== false && b.c > 0);
  const n = fin.length;
  if (n < 3 * Math.max(o.minPeriod, 4)) return null;
  const y = Float64Array.from(fin, (b) => (o.log ? Math.log(b.c) : b.c));
  const t = fin.map((b) => b.t);
  const bpy = barsPerYear(t, n);
  const k = Math.min(n - 1, Math.max(1, Math.round(bpy) || 50));
  const msPerBar = (t[n - 1] - t[n - 1 - k]) / k;
  const maxP = Math.max(o.minPeriod + 2, Math.min(o.maxPeriod || Math.floor(n / 3), Math.floor(n / 3)));
  const cutoff = 2 * maxP;
  const scan = scanCycles(y, n, { minPeriod: o.minPeriod, maxPeriod: maxP, minCycles: 3, trendCutoff: cutoff, phaseCycles: 2, minGenuine: 0 });
  if (!scan) return null;
  const spectrum = scan.spectrum.map((c) => ({ period: c.period, amp: c.amp, genuine: c.genuine }));
  const genuineAt = (p: number) => spectrum.find((s) => s.period === Math.round(p))?.genuine ?? null;
  const x = detrendHP(y, n, cutoff);
  const row = (key: string, period: number, source: FinderRow['source'], name: string, note?: string): FinderRow => {
    const m = fitCycles(x, n, [period]);
    const turns = nextTurns(period, m.phase[0]);
    return { key, period, source, name, note, amp: m.amp[0], strength: m.amp[0] / period, genuine: genuineAt(period), nextLow: turns.low, nextHigh: turns.high };
  };
  const detected = [...scan.candidates].sort((a, b) => b.strength - a.strength).slice(0, 12);
  const rows: FinderRow[] = [
    ...detected.map((c) => row(`d${c.period}`, c.period, 'detected', `${c.period}-bar peak`)),
    ...catalogInBars(bpy, n, 2, o.minPeriod).map((c) => row(`c${c.id}`, c.period, 'catalog', c.name, c.note)),
  ];
  // harmonics: a cycle about 2× or 3× a shorter one in the list
  for (const r of rows) {
    for (const q of rows) {
      if (q === r) continue;
      const ratio = r.period / q.period;
      const mult = Math.abs(ratio - 2) <= 0.1 ? 2 : Math.abs(ratio - 3) <= 0.15 ? 3 : 0;
      if (mult) {
        r.harmonic = `≈ ${mult} × ${fmtBars(q.period)}`;
        break;
      }
    }
  }
  return { n, bpy, msPerBar, lastT: t[n - 1], maxP, cutoff, test: Math.round((n * o.testPct) / 100), log: o.log, y, spectrum, rows };
}

export interface CompositeReport {
  periods: number[];
  r2: number;
  testR: number;
  beats: number;
  /** bars ahead of the last bar */
  lows: number[];
  highs: number[];
}

/** Fit the chosen cycles on all bars (r², next turns) and on all but the test bars (projection skill). */
export function compositeReport(a: FinderAnalysis, periods: number[]): CompositeReport | null {
  if (!periods.length) return null;
  const t = a.test >= 3 && a.n - a.test >= 30 ? cycleTest(a.y, a.n, periods, a.test, a.cutoff) : null;
  const m = fitCycles(detrendHP(a.y, a.n, a.cutoff), a.n, periods);
  const H = Math.ceil(Math.max(...periods));
  const curve = Array.from({ length: H + 2 }, (_, h) => compositeAt(m, h));
  const turns = turnsOf(curve, 1, H);
  return { periods, r2: m.r2, testR: t?.r ?? NaN, beats: t?.beats ?? NaN, lows: turns.lows.slice(0, 3), highs: turns.highs.slice(0, 3) };
}

/** The search's default candidates: the 10 strongest genuine detected peaks, neighbours within 20 % merged. */
export function defaultCandidates(a: FinderAnalysis): number[] {
  const det = a.rows.filter((r) => r.source === 'detected' && (r.genuine ?? 0) >= GENUINE_MIN).sort((p, q) => q.strength - p.strength);
  return distinctPeriods(det.map((r) => r.period)).slice(0, 10);
}

export function findCombos(a: FinderAnalysis, candidates: number[], maxCycles: number): ComboResult[] {
  return searchCycleCombos(a.y, a.n, candidates, { maxCycles, test: a.n - a.test >= 30 ? a.test : 0, cutoff: a.cutoff, top: 10 });
}

export const fmtBars = (p: number) => (Number.isInteger(p) ? String(p) : p.toFixed(1));

/** "184 bars · 3.5 y", "40 bars · 8 wk" — the length in bars and in calendar time. */
export function fmtLength(bars: number, bpy: number): string {
  const years = bars / bpy;
  const cal = !Number.isFinite(years) ? '' : years >= 1 ? `${years.toFixed(years >= 10 ? 0 : 1)} y` : years * 12 >= 1 ? `${(years * 12).toFixed(1)} mo` : `${Math.round(years * 52.18)} wk`;
  return cal ? `${fmtBars(bars)} bars · ${cal}` : `${fmtBars(bars)} bars`;
}

/** Calendar time `h` bars after the last bar, from the recent bar spacing. */
export const dateAhead = (a: Pick<FinderAnalysis, 'lastT' | 'msPerBar'>, h: number) => a.lastT + h * a.msPerBar;
