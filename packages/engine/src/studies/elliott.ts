import { z } from 'zod';
import { bool, choice, int, num, text } from '../core/params';
import type { Color, Geometry, Pivot, Segment, SeriesCtx, StudyDef, StudyStatus, Writer } from '../core/types';
import type { Sg } from './demark/common';
import { type DWaveCfg, type Seq, at, dwaveSchema, newSeq, pivots as seqPivots, step } from './demark/dwave';

/**
 * Elliott Wave, multi-degree (INDICATORS §16, Meridian original). The largest degree runs the D-Wave machine (§3) on a
 * larger ladder with Elliott's hard rules; each of its waves is counted again at the next degree down, at draw time,
 * over the bars of that wave. Projections are Fibonacci levels for the wave still forming at each degree.
 */

const BASE = { lbOrigin: 21, lbW1: 13, lbW2: 8, lbW3: 21, lbW4: 13, lbW5: 21, lbA: 13, lbB: 8, lbC: 21 } as const;
export const MAX_DEGREES = 3;

const NOTATIONS = ['roman', 'circled', 'paren', 'arabic', 'romanParen', 'romanLower'] as const;
type Notation = (typeof NOTATIONS)[number];
const notationMeta = (title: string) => ({
  title,
  group: 'Labels',
  description: 'roman I II III · circled ① ② ③ · paren (1) (2) (3) · arabic 1 2 3 · romanParen (i) (ii) (iii) · romanLower i ii iii (corrections A B C, Ⓐ Ⓑ Ⓒ, (A) (B) (C) or a b c to match).',
});
const ratios = (def: string, title: string) => text(def, { title, group: 'Projections', description: 'Comma-separated ratios.' });

export const elliottSchema = z.object({
  degrees: int(3, 1, MAX_DEGREES, { title: 'Degrees shown', group: 'Degrees', description: 'How many degrees of trend to label, largest first.' }),
  topScale: num(1.618, 0.25, 4, {
    title: 'Largest-degree ladder ×',
    group: 'Degrees',
    step: 0.001,
    description: 'Multiplies the 21/13/8 N-bar ladder for the largest degree (1.618 → 34/21/13).',
  }),
  degreeRatio: num(0.382, 0.1, 0.9, {
    title: 'Ladder ratio per degree',
    group: 'Degrees',
    step: 0.001,
    description: 'Each smaller degree uses the ladder above times this (0.382 → 13/8/5, then 5/3/2).',
  }),
  basis: choice(['highLow', 'close'] as const, 'highLow', { title: 'Price basis', group: 'Degrees', description: 'highLow: N-bar highs/lows · close: N-bar high/low closes.' }),
  nBarTest: choice(['atLeastPriorN', 'abovePriorNMinus1'] as const, 'atLeastPriorN', {
    title: 'N-bar high test',
    group: 'Degrees',
    description: 'atLeastPriorN: at or above each of the previous N bars · abovePriorNMinus1: strictly above the previous N − 1 bars.',
  }),
  direction: choice(['auto', 'up', 'down'] as const, 'auto', {
    title: 'Count shown',
    group: 'Degrees',
    description: 'auto: the up or down count, whichever is further advanced.',
  }),
  strictRules: bool(true, {
    title: 'Elliott’s rules',
    group: 'Rules',
    description: 'Wave 4 may not enter wave 1’s range and wave 3 may not be the shortest; a break re-labels the count.',
  }),
  notation0: choice(NOTATIONS, 'roman', notationMeta('Largest degree labels')),
  notation1: choice(NOTATIONS, 'paren', notationMeta('Middle degree labels')),
  notation2: choice(NOTATIONS, 'romanLower', notationMeta('Smallest degree labels')),
  projections: choice(['all', 'largest', 'smallest', 'off'] as const, 'all', {
    title: 'Projections',
    group: 'Projections',
    description: 'Fibonacci targets for the wave still forming: at every degree, the largest or the smallest only, or none.',
  }),
  showInvalidation: bool(true, { title: 'Invalidation levels', group: 'Projections', description: 'Price past this level changes the count.' }),
  r2: ratios('0.5, 0.618', 'Wave 2: retrace of wave 1'),
  r3: ratios('1, 1.618, 2.618', 'Wave 3: × wave 1'),
  r4: ratios('0.236, 0.382, 0.5', 'Wave 4: retrace of wave 3'),
  r5: ratios('0.618, 1, 1.618', 'Wave 5: × wave 1'),
  rA: ratios('0.382, 0.5, 0.618', 'Wave A: retrace of waves 1–5'),
  rB: ratios('0.5, 0.618, 0.786', 'Wave B: retrace of wave A'),
  rC: ratios('1, 1.618', 'Wave C: × wave A'),
  projBars: int(20, 0, 500, { title: 'Projection length (bars)', group: 'Projections' }),
  keepCompleted: int(2, 0, 20, { title: 'Completed sequences kept', group: 'Display' }),
});
export type ElliottCfg = z.infer<typeof elliottSchema>;

export interface ElliottState {
  seq: [Seq, Seq];
}

// ── degrees ────────────────────────────────────────────────────────────────

const ladderCache = new WeakMap<object, DWaveCfg[]>();
const DWAVE_DEFAULTS = dwaveSchema.parse({});

/** The §3 machine's config at each degree: the base ladder × topScale × degreeRatio^d, rounded, at least 2. */
export function degreeConfigs(cfg: ElliottCfg): DWaveCfg[] {
  const hit = ladderCache.get(cfg);
  if (hit) return hit;
  const out: DWaveCfg[] = [];
  for (let d = 0; d < MAX_DEGREES; d++) {
    const f = cfg.topScale * cfg.degreeRatio ** d;
    const lb = Object.fromEntries(Object.entries(BASE).map(([k, n]) => [k, Math.max(2, Math.round(n * f))])) as Record<keyof typeof BASE, number>;
    out.push({ ...DWAVE_DEFAULTS, ...lb, basis: cfg.basis, nBarTest: cfg.nBarTest, cLabel: 'untilWave3', direction: 'both', showFib: false, keepCompleted: cfg.keepCompleted });
  }
  ladderCache.set(cfg, out);
  return out;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const CIRCLED = ['①', '②', '③', '④', '⑤'];
const CIRCLED_ABC: Record<string, string> = { A: 'Ⓐ', B: 'Ⓑ', C: 'Ⓒ' };

/** Display text of an internal wave label ('1'–'5', 'A'–'C') in a degree's notation. */
export function waveText(n: Notation, label: string): string {
  const k = Number(label);
  if (k >= 1 && k <= 5) {
    switch (n) {
      case 'roman':
        return ROMAN[k - 1];
      case 'circled':
        return CIRCLED[k - 1];
      case 'paren':
        return `(${k})`;
      case 'arabic':
        return label;
      case 'romanParen':
        return `(${ROMAN[k - 1].toLowerCase()})`;
      case 'romanLower':
        return ROMAN[k - 1].toLowerCase();
    }
  }
  switch (n) {
    case 'circled':
      return CIRCLED_ABC[label] ?? label;
    case 'paren':
      return `(${label})`;
    case 'romanParen':
      return `(${label.toLowerCase()})`;
    case 'romanLower':
      return label.toLowerCase();
    default:
      return label;
  }
}

const notationOf = (cfg: ElliottCfg, d: number): Notation => [cfg.notation0, cfg.notation1, cfg.notation2][d] ?? 'arabic';
const DEG_COLOR: Color[] = ['warn', 'info', 'accent'];

export function parseRatios(s: string): number[] {
  return s
    .split(/[,;\s]+/)
    .map(Number)
    .filter((v) => Number.isFinite(v) && v > 0);
}

// ── subdividing a wave ──────────────────────────────────────────────────────

const SILENT: Writer = { i: 0, provisional: false, line() {}, marker() {}, signal() {}, inspect() {}, inspecting: false };
/** waves that split into five; the rest (2, 4, B) split into three */
const FIVE = new Set(['1', '3', '5', 'A', 'C']);

/** The count of one wave at the next degree down: its pivots (internal labels) and how far that count has got. */
interface Sub {
  pts: Pivot[];
  /** true when a five-wave count has finished its wave 5 (or a three its c) inside a wave still forming */
  complete: boolean;
}

/**
 * Count the wave from (i0, p0) at a smaller degree, running bars i0+1 … end. `five` asks for 1-2-3-4-5, otherwise a-b-c
 * (labels 'A', 'B', 'C'). `done`: the larger wave has ended at bar `end`, price `endP`.
 */
function subdivide(dc: DWaveCfg, x: SeriesCtx, strict: boolean, i0: number, p0: number, up: boolean, five: boolean, end: number, endP: number, done: boolean): Sub {
  const s: Sg = up ? 1 : -1;
  const q = newSeq();
  q.anchored = true;
  q.strict = strict;
  q.o = at(i0, s * p0);
  for (let i = i0 + 1; i <= end; i++) step(dc, q, x, s, i, SILENT, 0);
  const raw = q.phase >= 1 ? seqPivots(q, s) : [];
  const lab = (l: string) => raw.find((p) => p.label === l);
  let pts: Pivot[];
  let complete = false;
  if (five) {
    pts = raw.filter((p) => p.label >= '1' && p.label <= '5').map(({ i, price, label, locked }) => ({ i, price, label, locked }));
    if (q.phase >= 6) {
      complete = true;
      for (const p of pts) p.locked = true;
    }
    if (done) {
      // a finished wave ends on an extreme, so its smaller count ends on an odd wave; one leg alone is no subdivision
      while (pts.length && Number(pts[pts.length - 1].label) % 2 === 0) pts.pop();
      if (pts.length <= 1) return { pts: [], complete: false };
    }
  } else {
    const a = lab('1');
    const b = lab('2');
    pts = [];
    if (a) pts.push({ i: a.i, price: a.price, label: 'A', locked: q.phase >= 2 || done });
    if (b) pts.push({ i: b.i, price: b.price, label: 'B', locked: q.phase >= 3 || done });
    if (q.phase >= 3) {
      const c = q.phase >= 5 ? q.w5 : q.w3;
      pts.push({ i: c.i, price: s * c.p, label: 'C', locked: done });
    }
    if (done && pts.length < 3) return { pts: [], complete: false };
  }
  if (done && pts.length) {
    // the last smaller wave ends where the larger one does
    const last = pts[pts.length - 1];
    last.i = end;
    last.price = endP;
    for (const p of pts) p.locked = true;
  }
  return { pts, complete };
}

// ── the whole count ─────────────────────────────────────────────────────────

/** The chain of waves still forming at one degree: where it starts, its pivots so far, and whether it is a three. */
export interface DevChain {
  deg: number;
  start: Pivot;
  pts: Pivot[];
  three: boolean;
  /** the subdivision already shows its last wave complete (no wave is forming at this degree) */
  complete: boolean;
}

export interface ElliottCount {
  /** pivots per degree (internal labels), each piece starting with an unlabelled start point */
  pieces: Pivot[][];
  /** forming chains, largest degree first */
  dev: DevChain[];
  /** +1 up count, −1 down count, 0 none */
  dir: number;
}

function shownSeqs(cfg: ElliottCfg, st: ElliottState): number[] {
  const [u, d] = st.seq;
  if (cfg.direction === 'up') return [0];
  if (cfg.direction === 'down') return [1];
  return [u.phase > d.phase || (u.phase === d.phase && u.lastEvent >= d.lastEvent) ? 0 : 1];
}

export function elliottCount(cfg: ElliottCfg, st: ElliottState, x: SeriesCtx): ElliottCount {
  const dcs = degreeConfigs(cfg);
  const degrees = Math.max(1, Math.min(MAX_DEGREES, cfg.degrees));
  const pieces: Pivot[][] = Array.from({ length: degrees }, () => []);
  const dev: DevChain[] = [];
  const last = x.len - 1;
  const startPt = (p: Pivot): Pivot => ({ i: p.i, price: p.price, label: '', locked: true, start: true });

  const build = (deg: number, start: Pivot, pts: Pivot[], forming: boolean): void => {
    pieces[deg].push(startPt(start), ...pts);
    if (deg + 1 >= degrees) return;
    let prev = start;
    pts.forEach((p, k) => {
      const formingWave = forming && k === pts.length - 1;
      if (p.price !== prev.price) {
        const five = FIVE.has(p.label);
        const sub = subdivide(dcs[deg + 1], x, cfg.strictRules, prev.i, prev.price, p.price > prev.price, five, formingWave ? last : p.i, p.price, !formingWave);
        if (formingWave) dev.push({ deg: deg + 1, start: prev, pts: sub.pts, three: !five, complete: sub.complete });
        if (sub.pts.length) build(deg + 1, prev, sub.pts, formingWave);
      }
      prev = p;
    });
  };

  let dir = 0;
  for (const k of shownSeqs(cfg, st)) {
    const q = st.seq[k];
    const s: Sg = k === 0 ? 1 : -1;
    for (const done of q.done) if (done.length > 1) build(0, done[0], done.slice(1).map((p) => ({ ...p, locked: true })), false);
    if (q.phase >= 1) {
      const pv = seqPivots(q, s);
      dir = s;
      dev.push({ deg: 0, start: pv[0], pts: pv.slice(1), three: false, complete: false });
      build(0, pv[0], pv.slice(1), true);
    }
  }
  dev.sort((a, b) => a.deg - b.deg);
  return { pieces, dev, dir };
}

// ── projections ─────────────────────────────────────────────────────────────

export interface Projection {
  deg: number;
  /** the wave the level is for (internal label) */
  wave: string;
  kind: 'target' | 'invalid';
  ratio?: number;
  retrace?: boolean;
  /** bar the level is drawn from */
  i: number;
  price: number;
}

/** Fibonacci targets and the invalidation level for the wave forming in `c` (INDICATORS §16 projection table). */
export function projectChain(cfg: ElliottCfg, c: DevChain): Projection[] {
  if (c.complete || !c.pts.length) return [];
  const out: Projection[] = [];
  const pt: Record<string, Pivot> = { '0': c.start };
  for (const p of c.pts) pt[p.label] = p;
  const dv = c.pts[c.pts.length - 1].label;
  const P = (l: string) => pt[l]?.price ?? NaN;
  const I = (l: string) => pt[l]?.i ?? c.start.i;
  const retrace = (wave: string, from: string, to: string, rs: string) => {
    for (const r of parseRatios(rs)) out.push({ deg: c.deg, wave, kind: 'target', ratio: r, retrace: true, i: I(to), price: P(to) - r * (P(to) - P(from)) });
  };
  const extend = (wave: string, anchor: string, from: string, to: string, ks: string) => {
    for (const k of parseRatios(ks)) out.push({ deg: c.deg, wave, kind: 'target', ratio: k, i: I(anchor), price: P(anchor) + k * (P(to) - P(from)) });
  };
  const invalid = (wave: string, at: string) => {
    if (cfg.showInvalidation && pt[at]) out.push({ deg: c.deg, wave, kind: 'invalid', i: I(at), price: P(at) });
  };
  // the point before A: the start of a three, wave 5 of a five
  const x = c.three ? '0' : '5';
  switch (dv) {
    case '1':
      invalid('1', '0');
      break;
    case '2':
      retrace('2', '0', '1', cfg.r2);
      extend('3', '2', '0', '1', cfg.r3);
      invalid('2', '0');
      break;
    case '3':
      extend('3', '2', '0', '1', cfg.r3);
      invalid('3', '2');
      break;
    case '4':
      retrace('4', '2', '3', cfg.r4);
      extend('5', '4', '0', '1', cfg.r5);
      invalid('4', cfg.strictRules ? '1' : '2');
      break;
    case '5':
      extend('5', '4', '0', '1', cfg.r5);
      invalid('5', '4');
      break;
    case 'A':
      if (!c.three) retrace('A', '0', '5', cfg.rA);
      invalid('A', c.three ? '0' : '5');
      break;
    case 'B':
      retrace('B', x, 'A', cfg.rB);
      extend('C', 'B', x, 'A', cfg.rC);
      invalid('B', x);
      break;
    case 'C':
      extend('C', 'B', x, 'A', cfg.rC);
      invalid('C', c.three ? 'B' : '5');
      break;
  }
  // a deep projection from a low price can cross zero: no such price exists for a positive series
  return out.filter((p) => Number.isFinite(p.price) && (c.start.price <= 0 || p.price > 0));
}

export function elliottProjections(cfg: ElliottCfg, count: ElliottCount): Projection[] {
  if (cfg.projections === 'off' || !count.dev.length) return [];
  const live = count.dev.filter((c) => c.pts.length && !c.complete);
  const chains = cfg.projections === 'largest' ? live.filter((c) => c.deg === 0) : cfg.projections === 'smallest' ? live.slice(-1) : live;
  // a smaller degree often shares a level with a larger one (wave i starts where wave (5) does): draw it once, larger first
  const seen = new Set<string>();
  return chains
    .flatMap((c) => projectChain(cfg, c))
    .filter((p) => {
      const k = `${p.kind}|${p.price}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

const pct = (r: number) => `${+(r * 100).toFixed(1)}%`;

// ── study ───────────────────────────────────────────────────────────────────

export const elliottWave: StudyDef<ElliottCfg, ElliottState> = {
  id: 'elliott-wave',
  name: 'Elliott Wave (multi-degree)',
  shortName: 'Elliott',
  version: '1.0.0',
  category: 'Trend',
  description:
    'Mechanical Elliott wave count at up to three degrees (I-II-III › (1)-(2)-(3) › i-ii-iii) with Elliott’s rules, and Fibonacci targets and invalidation levels for the wave still forming at each degree.',
  overlay: true,
  schema: elliottSchema,
  presets: {
    'Three degrees (default)': {},
    'Two degrees, larger': { degrees: 2, topScale: 2.618 },
    'Close-based': { basis: 'close', nBarTest: 'abovePriorNMinus1' },
    'Circled / (i) notation': { notation0: 'circled', notation1: 'arabic', notation2: 'romanParen' },
  },
  outputs: () => [{ kind: 'data', id: 'wave', title: 'Largest-degree wave (+up / −down)' }],
  styleGroups: [
    { id: 'deg0', title: 'Largest degree', kind: 'path' },
    { id: 'deg1', title: 'Middle degree', kind: 'path' },
    { id: 'deg2', title: 'Smallest degree', kind: 'path' },
    { id: 'proj0', title: 'Largest-degree targets', kind: 'line' },
    { id: 'proj1', title: 'Middle-degree targets', kind: 'line' },
    { id: 'proj2', title: 'Smallest-degree targets', kind: 'line' },
    { id: 'invalid', title: 'Invalidation levels', kind: 'line' },
  ],
  signals: [
    { id: 'EW_1_START', dir: 'bull', description: 'Up count: largest-degree wave 1 begins' },
    { id: 'EW_3_START', dir: 'bull', description: 'Up count: largest-degree wave 3 begins' },
    { id: 'EW_5_START', dir: 'bull', description: 'Up count: largest-degree wave 5 begins' },
    { id: 'EW_5_COMPLETE', dir: 'bear', description: 'Up count: largest-degree wave 5 complete (wave A begins)' },
    { id: 'EW_C_LOCKED', dir: 'bear', description: 'Up count: largest-degree wave C locked' },
    { id: 'EW_DOWN_1_START', dir: 'bear', description: 'Down count: largest-degree wave 1 begins' },
    { id: 'EW_DOWN_3_START', dir: 'bear', description: 'Down count: largest-degree wave 3 begins' },
    { id: 'EW_DOWN_5_START', dir: 'bear', description: 'Down count: largest-degree wave 5 begins' },
    { id: 'EW_DOWN_5_COMPLETE', dir: 'bull', description: 'Down count: largest-degree wave 5 complete' },
    { id: 'EW_DOWN_C_LOCKED', dir: 'bull', description: 'Down count: largest-degree wave C locked' },
  ],
  init: (cfg) => {
    const mk = (): Seq => ({ ...newSeq(), strict: cfg.strictRules, tag: 'EW', name: 'Elliott' });
    return { seq: [mk(), mk()] };
  },
  update(cfg, st, x, w) {
    const dc = degreeConfigs(cfg)[0];
    step(dc, st.seq[0], x, 1, w.i, w, cfg.keepCompleted);
    step(dc, st.seq[1], x, -1, w.i, w, cfg.keepCompleted);
    const [u, d] = st.seq;
    w.line(0, u.phase >= d.phase ? u.phase : -d.phase);
  },
  geometry(cfg, st, x) {
    const count = elliottCount(cfg, st, x);
    const pivots: Pivot[] = [];
    // smallest degree first: its labels claim the rows nearest the bars, larger degrees stack outside them
    for (let d = count.pieces.length - 1; d >= 0; d--) {
      const n = notationOf(cfg, d);
      for (const p of count.pieces[d]) pivots.push({ ...p, label: p.label ? waveText(n, p.label) : '', color: DEG_COLOR[d], group: `deg${d}` });
    }
    const end = x.len - 1 + cfg.projBars;
    const segments: Segment[] = elliottProjections(cfg, count).map((p) => {
      const name = waveText(notationOf(cfg, p.deg), p.wave);
      const label = p.kind === 'invalid' ? `${name} invalid` : `${name} ${p.retrace ? pct(p.ratio!) : `${p.ratio}×`}`;
      const inv = p.kind === 'invalid';
      return { i1: p.i, p1: p.price, i2: Math.max(end, p.i + 1), p2: p.price, color: inv ? 'muted' : DEG_COLOR[p.deg], style: inv ? 'dashed' : 'dotted', label, price: true, group: inv ? 'invalid' : `proj${p.deg}` };
    });
    const g: Geometry = { pivots, segments, polylineColor: DEG_COLOR[0] };
    return g;
  },
  status(cfg, st, x): StudyStatus {
    const count = elliottCount(cfg, st, x);
    if (!count.dev.length) return { chips: [], values: { position: '' } };
    const parts = count.dev.filter((c) => c.pts.length).map((c) => waveText(notationOf(cfg, c.deg), c.pts[c.pts.length - 1].label) + (c.complete ? '✓' : ''));
    const position = parts.join(' › ');
    const top = count.dev[0].pts[count.dev[0].pts.length - 1]?.label ?? '';
    // waves 1, 3, 5 and B run with the count, 2, 4, A and C against it
    const withCount = ['1', '3', '5', 'B'].includes(top);
    const bull = count.dir > 0 === withCount;
    const phase = Math.max(st.seq[0].phase, st.seq[1].phase);
    const proj = elliottProjections({ ...cfg, projections: 'smallest' }, count);
    const tgt = proj.find((p) => p.kind === 'target');
    const inv = proj.find((p) => p.kind === 'invalid');
    return {
      chips: [{ text: `EW ${count.dir < 0 ? '↓' : ''}${position}`, dir: bull ? 'bull' : 'bear', strength: phase / 8 }],
      values: { position, target: tgt?.price ?? null, invalidation: inv?.price ?? null },
    };
  },
};
