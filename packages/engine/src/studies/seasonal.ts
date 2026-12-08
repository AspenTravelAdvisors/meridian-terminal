import { z } from 'zod';
import { bool, defineStudy, int } from '../core/params';
import type { Geometry, Segment, StudyStatus } from '../core/types';

// ── Seasonal Composite and Decennial Pattern (docs/INDICATORS.md §12–13) ────
//
// Two of the cycle views the Foundation for the Study of Cycles publishes: the average path through the calendar year, and
// calendar-year returns grouped by the year's last digit. Both are built from the symbol's own history.
//
// No look-ahead: a year enters the statistics on the first bar of a later year, so bar i only ever sees years that had
// ended before it. Per bar the work is O(1); a year ending costs O(years × 53) once.

const DAY = 86_400_000;
const BINS = 53;

/** UTC calendar year of t, and its start / the next year's start */
function yearSpan(t: number): { y: number; y0: number; y1: number } {
  const y = new Date(t).getUTCFullYear();
  return { y, y0: Date.UTC(y, 0, 1), y1: Date.UTC(y + 1, 0, 1) };
}
/** week-of-year bin 0…52 */
const binAt = (t: number, y0: number) => Math.min(BINS - 1, Math.floor((t - y0) / (7 * DAY)));

const pct = (logv: number) => (Math.exp(logv) - 1) * 100;

// ── Seasonal Composite ───────────────────────────────────────────────────────

export const seasonalSchema = z.object({
  minYears: int(5, 2, 200, { title: 'Complete years required' }),
  detrend: bool(true, {
    title: 'Remove each year’s drift',
    verify: 'FSC does not say how its yearly paths are normalised. On: each year ends at 0, so the composite is the shape of the year. Off: raw year-to-date returns.',
  }),
  horizon: int(4, 1, 26, { title: 'Look ahead (weeks)', description: 'For the forward change statistics in the Data Window and status chip.' }),
  turnWindow: int(4, 1, 13, { title: 'Turn window (± weeks)', description: 'A seasonal low is the composite’s lowest week within this many weeks either side.' }),
  showTurns: bool(true, { title: 'Label seasonal turns (SL / SH)', group: 'Display' }),
  showProjection: bool(true, { title: 'Project the next year', group: 'Display' }),
});
export type SeasonalCfg = z.infer<typeof seasonalSchema>;

interface SeasonalState {
  y: number;
  y0: number;
  y1: number;
  /** previous year's last close (NaN when the series does not hold it) */
  c0: number;
  lastClose: number;
  /** this year's raw year-to-date log return by bin (NaN = no bar yet) */
  path: number[];
  /** complete years: calendar year and raw path */
  doneYears: number[];
  donePaths: number[][];
  /** composite (NaN until minYears) and its turns */
  S: number[];
  low: boolean[];
  high: boolean[];
  fwdAvg: number[];
  fwdUp: number[];
  fwdN: number[];
  bin: number;
  barsThisYear: number;
  barsLastYear: number;
}

function seasonalStats(cfg: SeasonalCfg, st: SeasonalState) {
  const n = st.donePaths.length;
  const ok = n >= cfg.minYears;
  for (let b = 0; b < BINS; b++) {
    let s = 0;
    for (const p of st.donePaths) s += cfg.detrend ? p[b] - (p[BINS - 1] * (b + 1)) / BINS : p[b];
    st.S[b] = ok ? s / n : NaN;
  }
  const w = cfg.turnWindow;
  for (let b = 0; b < BINS; b++) {
    let lo = ok;
    let hi = ok;
    for (let k = 1; k <= w && (lo || hi); k++) {
      const after = st.S[(b + k) % BINS];
      const before = st.S[(b - k + BINS * 2) % BINS];
      // ties go to the earlier bin
      if (!(st.S[b] <= after && st.S[b] < before)) lo = false;
      if (!(st.S[b] >= after && st.S[b] > before)) hi = false;
    }
    st.low[b] = lo;
    st.high[b] = hi;
  }
  // forward change over `horizon` bins, raw, from consecutive complete years
  const h = cfg.horizon;
  for (let b = 0; b < BINS; b++) {
    let sum = 0;
    let up = 0;
    let cnt = 0;
    for (let j = 0; j + 1 < n; j++) {
      if (st.doneYears[j + 1] !== st.doneYears[j] + 1) continue;
      const p = st.donePaths[j];
      const e = b + h;
      const v = e < BINS ? p[e] - p[b] : p[BINS - 1] + st.donePaths[j + 1][e - BINS] - p[b];
      sum += v;
      if (v > 0) up++;
      cnt++;
    }
    st.fwdAvg[b] = cnt ? pct(sum / cnt) : NaN;
    st.fwdUp[b] = cnt ? (up / cnt) * 100 : NaN;
    st.fwdN[b] = cnt;
  }
}

/** composite k bins after bin b0, continuing into the next year */
function ahead(st: SeasonalState, b0: number, k: number): number {
  const j = b0 + k;
  return (j < BINS ? st.S[j] : st.S[BINS - 1] + st.S[j - BINS]) - st.S[b0];
}

export const seasonal = defineStudy(seasonalSchema, {
  id: 'seasonal',
  name: 'Seasonal Composite (FSC method)',
  shortName: 'Seasonal',
  version: '1.0.0',
  category: 'Cycles',
  description:
    'The average path through the calendar year, built from this symbol’s complete past years, as the Foundation for the Study of Cycles charts seasonality. Marks the seasonal highs and lows and projects the next year.',
  overlay: false,
  verify: [{ key: 'detrend', note: 'Each year’s drift removed before averaging; FSC’s normalisation is not published' }],
  outputs: () => [
    { kind: 'line', id: 'seasonal', title: 'Seasonal path %', color: 'accent', width: 2 },
    { kind: 'data', id: 'years', title: 'Years in the composite' },
    { kind: 'data', id: 'fwdAvg', title: 'Next weeks: average change %' },
    { kind: 'data', id: 'fwdUp', title: 'Next weeks: % of years up' },
    { kind: 'data', id: 'fwdYears', title: 'Next weeks: years measured' },
    { kind: 'hline', id: 'zero', title: 'Start of year', value: 0, color: 'muted', style: 'dotted' },
  ],
  signals: [
    { id: 'SEASONAL_LOW', dir: 'bull', description: 'First bar of the week where the seasonal composite bottoms' },
    { id: 'SEASONAL_HIGH', dir: 'bear', description: 'First bar of the week where the seasonal composite peaks' },
  ],
  styleGroups: [
    { id: 'lowLabels', title: 'Seasonal low labels (SL)', kind: 'text' },
    { id: 'highLabels', title: 'Seasonal high labels (SH)', kind: 'text' },
    { id: 'projection', title: 'Projection', kind: 'line' },
    { id: 'lowDates', title: 'Seasonal low dates', kind: 'time' },
    { id: 'highDates', title: 'Seasonal high dates', kind: 'time' },
  ],
  init: (): SeasonalState => ({
    y: NaN,
    y0: 0,
    y1: -Infinity,
    c0: NaN,
    lastClose: NaN,
    path: new Array<number>(BINS).fill(NaN),
    doneYears: [],
    donePaths: [],
    S: new Array<number>(BINS).fill(NaN),
    low: new Array<boolean>(BINS).fill(false),
    high: new Array<boolean>(BINS).fill(false),
    fwdAvg: new Array<number>(BINS).fill(NaN),
    fwdUp: new Array<number>(BINS).fill(NaN),
    fwdN: new Array<number>(BINS).fill(0),
    bin: -1,
    barsThisYear: 0,
    barsLastYear: 0,
  }),
  update(cfg, st, x, w) {
    const i = w.i;
    const t = x.t[i];
    let newBin = false;
    if (t >= st.y1) {
      const first = Number.isNaN(st.y);
      if (!first && Number.isFinite(st.c0)) {
        // the year just ended: carry empty bins forward and file it
        const p = st.path.slice();
        for (let b = 0; b < BINS; b++) if (Number.isNaN(p[b])) p[b] = b ? p[b - 1] : 0;
        st.doneYears.push(st.y);
        st.donePaths.push(p);
        seasonalStats(cfg, st);
      }
      const span = yearSpan(t);
      st.c0 = !first && span.y === st.y + 1 ? st.lastClose : NaN;
      st.y = span.y;
      st.y0 = span.y0;
      st.y1 = span.y1;
      st.path.fill(NaN);
      st.barsLastYear = first ? 0 : st.barsThisYear;
      st.barsThisYear = 0;
      st.bin = -1;
    }
    const b = binAt(t, st.y0);
    if (b !== st.bin) {
      newBin = st.bin !== -1 || i > 0;
      st.bin = b;
    }
    if (Number.isFinite(st.c0)) st.path[b] = Math.log(x.c[i] / st.c0);
    st.barsThisYear++;
    st.lastClose = x.c[i];
    const n = st.donePaths.length;
    if (!n) return;
    w.line(0, pct(st.S[b]));
    w.line(1, n);
    w.line(2, st.fwdAvg[b]);
    w.line(3, st.fwdUp[b]);
    w.line(4, st.fwdN[b]);
    if (w.inspecting) {
      w.inspect('Complete years', n >= cfg.minYears, `${n} (need ${cfg.minYears})`);
      w.inspect('Seasonal low week', st.low[b], `week ${b + 1}`);
      w.inspect('Seasonal high week', st.high[b], `week ${b + 1}`);
    }
    if (!newBin) return;
    const tip = `week ${b + 1} of the ${n}-year seasonal composite`;
    if (st.low[b]) {
      w.signal('SEASONAL_LOW', 'bull', x.l[i], 'Seasonal low');
      if (cfg.showTurns) w.marker({ i, text: 'SL', pos: 'below', color: 'bull', row: 2, style: 'muted', tooltip: `Seasonal low: ${tip}`, group: 'lowLabels' });
    }
    if (st.high[b]) {
      w.signal('SEASONAL_HIGH', 'bear', x.h[i], 'Seasonal high');
      if (cfg.showTurns) w.marker({ i, text: 'SH', pos: 'above', color: 'bear', row: 2, style: 'muted', tooltip: `Seasonal high: ${tip}`, group: 'highLabels' });
    }
  },
  geometry(cfg, st, ctx): Geometry {
    const T = ctx.len - 1;
    if (!cfg.showProjection || T < 0 || st.donePaths.length < cfg.minYears || st.bin < 0) return {};
    const bpb = st.barsLastYear > 0 ? st.barsLastYear / BINS : ctx.intervalMs > 0 ? (7 * DAY) / ctx.intervalMs : 0;
    if (!(bpb > 0)) return {};
    const b0 = st.bin;
    const c = ctx.c[T];
    const segments: Segment[] = [];
    let lo = 1;
    let hi = 1;
    let prevI = T;
    let prevP = c;
    for (let k = 1; k <= BINS; k++) {
      const v = ahead(st, b0, k);
      if (v < ahead(st, b0, lo)) lo = k;
      if (v > ahead(st, b0, hi)) hi = k;
      const ik = T + Math.round(k * bpb);
      if (ik <= prevI) continue;
      const p = c * Math.exp(v);
      segments.push({ i1: prevI, p1: prevP, i2: ik, p2: p, color: 'accent', style: 'dashed', width: 2, group: 'projection', label: k === BINS ? `Seasonal (${st.donePaths.length} yrs)` : undefined });
      prevI = ik;
      prevP = p;
    }
    const timeMarks = [
      { i: T + Math.round(lo * bpb), label: 'Seasonal low', color: 'bull' as const, group: 'lowDates' },
      { i: T + Math.round(hi * bpb), label: 'Seasonal high', color: 'bear' as const, group: 'highDates' },
    ].sort((a, b) => a.i - b.i);
    return { segments, timeMarks };
  },
  status(cfg, st): StudyStatus {
    const n = st.donePaths.length;
    if (n < cfg.minYears || st.bin < 0) return { chips: [{ text: `Seasonal: ${n}/${cfg.minYears} years`, dir: 'neutral' }] };
    const avg = st.fwdAvg[st.bin];
    const up = st.fwdUp[st.bin];
    const dir = avg > 0 && up > 50 ? 'bull' : avg < 0 && up < 50 ? 'bear' : 'neutral';
    const text = Number.isFinite(avg) ? `Seasonal next ${cfg.horizon}w ${avg >= 0 ? '+' : '−'}${Math.abs(avg).toFixed(1)}% · ${up.toFixed(0)}% up` : 'Seasonal';
    return {
      chips: [{ text, dir }],
      values: { years: n, week: st.bin + 1, path: pct(st.S[st.bin]), fwdAvg: Number.isFinite(avg) ? avg : null, fwdUp: Number.isFinite(up) ? up : null, fwdYears: st.fwdN[st.bin] },
    };
  },
});

// ── Decennial Pattern ────────────────────────────────────────────────────────

export const decennialSchema = z.object({
  minYears: int(2, 1, 50, { title: 'Years per digit required' }),
});
export type DecennialCfg = z.infer<typeof decennialSchema>;

interface DecennialState {
  y: number;
  y1: number;
  c0: number;
  lastClose: number;
  sum: number[];
  up: number[];
  n: number[];
}

const digitOf = (y: number) => ((y % 10) + 10) % 10;
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;

export const decennial = defineStudy(decennialSchema, {
  id: 'decennial',
  name: 'Decennial Pattern (FSC method)',
  shortName: 'Decennial',
  version: '1.0.0',
  category: 'Cycles',
  description:
    'Calendar-year returns grouped by the last digit of the year, from this symbol’s complete past years, as the Foundation for the Study of Cycles charts the decennial cycle. Shows the average for this year’s digit beside this year so far.',
  overlay: false,
  outputs: () => [
    { kind: 'histogram', id: 'avg', title: 'Average for this digit %', color: 'bull', negColor: 'bear' },
    { kind: 'line', id: 'ytd', title: 'This year so far %', color: 'accent', width: 2 },
    { kind: 'data', id: 'upShare', title: '% of years up' },
    { kind: 'data', id: 'years', title: 'Years with this digit' },
    { kind: 'hline', id: 'zero', title: 'Zero', value: 0, color: 'muted', style: 'dotted' },
  ],
  init: (): DecennialState => ({ y: NaN, y1: -Infinity, c0: NaN, lastClose: NaN, sum: new Array<number>(10).fill(0), up: new Array<number>(10).fill(0), n: new Array<number>(10).fill(0) }),
  update(cfg, st, x, w) {
    const i = w.i;
    const t = x.t[i];
    if (t >= st.y1) {
      const first = Number.isNaN(st.y);
      if (!first && Number.isFinite(st.c0)) {
        const r = Math.log(st.lastClose / st.c0);
        const d = digitOf(st.y);
        st.sum[d] += r;
        st.n[d]++;
        if (r > 0) st.up[d]++;
      }
      const span = yearSpan(t);
      st.c0 = !first && span.y === st.y + 1 ? st.lastClose : NaN;
      st.y = span.y;
      st.y1 = span.y1;
    }
    st.lastClose = x.c[i];
    const d = digitOf(st.y);
    const n = st.n[d];
    w.line(0, n >= cfg.minYears ? pct(st.sum[d] / n) : NaN);
    w.line(1, Number.isFinite(st.c0) ? (x.c[i] / st.c0 - 1) * 100 : NaN);
    w.line(2, n ? (st.up[d] / n) * 100 : NaN);
    w.line(3, n);
    if (w.inspecting) w.inspect(`Years ending ${d}`, n >= cfg.minYears, `${n} complete (need ${cfg.minYears})`);
  },
  status(cfg, st): StudyStatus {
    if (Number.isNaN(st.y)) return { chips: [] };
    const d = digitOf(st.y);
    const n = st.n[d];
    const values: Record<string, number | null> = {};
    for (let k = 0; k < 10; k++) values[`d${k}`] = st.n[k] ? pct(st.sum[k] / st.n[k]) : null;
    if (n < cfg.minYears) return { chips: [{ text: `Year ending ${d}: ${n}/${cfg.minYears} years`, dir: 'neutral' }], values };
    const avg = pct(st.sum[d] / n);
    const upShare = st.up[d] / n;
    const dir = avg > 0 && upShare > 0.5 ? 'bull' : avg < 0 && upShare < 0.5 ? 'bear' : 'neutral';
    return { chips: [{ text: `Year ending ${d}: avg ${signed(avg)} · ${st.up[d]}/${n} up`, dir }], values };
  },
});
