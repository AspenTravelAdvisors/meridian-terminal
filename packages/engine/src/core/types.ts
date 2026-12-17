import type { z } from 'zod';

/** Normalized OHLCV bar. `t` is the bar OPEN time in epoch ms (UTC). */
export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  /** false while the bar is still forming (live). Defaults to true. */
  final?: boolean;
}

export type Category =
  | 'DeMark'
  | 'Trend'
  | 'Momentum'
  | 'Volatility'
  | 'Volume'
  | 'Ichimoku'
  | 'Meridian'
  | 'Cycles'
  | 'Fundamentals'
  | 'Custom';

/** Semantic colour roles resolved by the theme (and the colorblind-safe palette). */
export type ColorRole =
  | 'bull'
  | 'bear'
  | 'bullAlt'
  | 'bearAlt'
  | 'neutral'
  | 'warn'
  | 'info'
  | 'accent'
  | 'muted';

export type Color = ColorRole | `#${string}` | `rgba(${string})`;

export type Pane = 'price' | 'own';

export interface LineOutput {
  kind: 'line';
  id: string;
  title: string;
  color: Color;
  width?: number;
  style?: 'solid' | 'dashed' | 'dotted';
  /** 'level' lines are horizontal levels: runs of equal values are drawn as discrete segments. */
  render?: 'line' | 'step' | 'level' | 'dots';
  /** Plot the value N bars to the right (+) or left (−) of the bar that computed it (Ichimoku). */
  offset?: number;
  /** Label printed at the right end of level segments. */
  label?: string;
  hiddenByDefault?: boolean;
  /** 'compact' prints large values as 4.86T / 312.5B / 1.2M on the price axis and in the legend (market cap). */
  format?: 'compact';
}

export interface HistogramOutput {
  kind: 'histogram';
  id: string;
  title: string;
  color: Color;
  negColor?: Color;
  hiddenByDefault?: boolean;
}

export interface CloudOutput {
  kind: 'cloud';
  id: string;
  title: string;
  /** ids of the two line outputs bounding the cloud */
  a: string;
  b: string;
  upColor: Color;
  downColor: Color;
  offset?: number;
  hiddenByDefault?: boolean;
}

export interface HLineOutput {
  kind: 'hline';
  id: string;
  title: string;
  value: number;
  color: Color;
  style?: 'solid' | 'dashed' | 'dotted';
  /**
   * Marks the level as an extreme (overbought / oversold): where output `of` (default: the study's first line or
   * histogram; several ids glow each one) is past the level on `side`, the chart glows in the colour of `dir`
   * (`warn` for extremes with no direction, such as an open-interest surge). `edge: false` keeps the glow on the line
   * but drops the bar along the pane's edge. Display only.
   */
  extreme?: { side: 'above' | 'below'; dir: 'bull' | 'bear' | 'warn'; of?: string | string[]; edge?: false };
}

/** A numeric column that is not drawn (counts, states) but is shown in the Data Window and used by golden tests. */
export interface DataOutput {
  kind: 'data';
  id: string;
  title: string;
}

/**
 * Text labels drawn from a numeric column (one per bar, NaN = none) instead of one Marker object per bar.
 * Sign selects the side: value > 0 → above the bar in `posColor`, value < 0 → below in `negColor`;
 * the text is |value|. Used for the dense setup/countdown numbers (tens of thousands per chart).
 */
export interface LabelsOutput {
  kind: 'labels';
  id: string;
  title: string;
  row: number;
  posColor: Color;
  negColor: Color;
  /** |value| above this is drawn muted (e.g. setup extension 10+) */
  mutedAbove?: number;
  size?: 1 | 2 | 3;
  /**
   * Style groups (StudyDef.styleGroups) whose settings draw this column's above-bar (+) and below-bar (−) labels, so
   * one "Buy setup" style covers the 1–8 counts in the column and the 9 drawn as a marker.
   */
  posGroup?: string;
  negGroup?: string;
  /**
   * Display-only: the chart hides the labels of a run whose `count` column (a data output id) ended before reaching
   * ±`length`, keeping the run still open. The column itself is unchanged, so this cannot look ahead.
   */
  hideFailedRuns?: { count: string; length: number };
}

export type OutputSpec = LineOutput | HistogramOutput | CloudOutput | HLineOutput | DataOutput | LabelsOutput;

export interface SignalSpec {
  id: string;
  dir: SignalDir;
  description: string;
}

export type SignalDir = 'bull' | 'bear' | 'neutral';

export type MarkerPos = 'above' | 'below' | 'at';

export interface Marker {
  /** bar index where the marker is drawn */
  i: number;
  /** bar index at which the marker became known (≥ i). Used for no-look-ahead checks and replay. */
  at: number;
  text: string;
  pos: MarkerPos;
  color: Color;
  /** stacking row away from the bar (0 = closest) so several studies can label the same bar */
  row?: number;
  size?: 1 | 2 | 3;
  /** hollow = unperfected / unconfirmed; muted = extension / low emphasis */
  style?: 'solid' | 'hollow' | 'muted' | 'boxed';
  price?: number;
  tooltip?: string;
  provisional?: boolean;
  /**
   * DeMark-style signal role, so the chart can emphasise it: a completed setup (`style` solid = perfected), a completed
   * countdown, or a deferred perfection
   */
  signal?: 'setup' | 'countdown' | 'perfection';
  /** style group (StudyDef.styleGroups id) the user styles this label with; ungrouped labels are styled by colour */
  group?: string;
}

export interface SignalEvent {
  i: number;
  id: string;
  dir: SignalDir;
  study: string;
  price?: number;
  label?: string;
  provisional?: boolean;
}

/** Geometry describing the *current* state (e.g. D-Wave pivots, TD Lines). Rebuilt every bar. */
export interface Pivot {
  i: number;
  price: number;
  label: string;
  locked: boolean;
  /** where this pivot was first recognised, when it has since shifted right (drawn as "+") */
  first?: { i: number; price: number };
  /** per-pivot colour (overrides `Geometry.polylineColor`), e.g. D-Wave colours its up and down sequences apart */
  color?: Color;
  /** style group of the path this pivot belongs to (see Marker.group) */
  group?: string;
  /** first point of a new piece of the path: no leg is drawn into it, and when unlabelled no dot (Elliott subdivisions) */
  start?: boolean;
}

export interface Segment {
  i1: number;
  p1: number;
  i2: number;
  p2: number;
  color: Color;
  label?: string;
  style?: 'solid' | 'dashed' | 'dotted';
  width?: number;
  /** extend to the right edge of the chart */
  extend?: boolean;
  /** where the label sits: past the segment's end (default) or above its start */
  labelAt?: 'start' | 'end';
  /** append the level's price to the label (projection targets) */
  price?: boolean;
  /** style group (see Marker.group) */
  group?: string;
}

/**
 * A forecast fan past bar `i0`: step k (0-based) is bar i0 + k + 1. Each band is the range that held `level` of the
 * time among the cases behind it; `mid` is their median path. All arrays have one price per step.
 */
export interface Fan {
  i0: number;
  /** price the fan starts from (the close of bar i0) */
  p0: number;
  mid: number[];
  /** widest band first */
  bands: { level: number; lo: number[]; hi: number[] }[];
  /** which way the cases lean versus all bars: 1 up, −1 down, 0 no lean */
  dir: -1 | 0 | 1;
  color: Color;
  label?: string;
}

/** A candle drawn past the last bar as an illustration (never a bar of the series). */
export interface GhostBar {
  i: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

/**
 * A curve on its own vertical scale (the chart fits it to the visible part of the price pane), e.g. a cycle composite.
 * values[k] belongs to bar i0 + k and may run past the last bar; it is drawn solid up to `last`, dashed after.
 */
export interface Wave {
  i0: number;
  values: number[];
  /** last bar with data */
  last: number;
  /** bar where a fit ends and an out-of-sample test begins (drawn as a divider) */
  cut?: number;
  color: Color;
  label?: string;
  group?: string;
}

export interface Geometry {
  pivots?: Pivot[];
  /** curves on their own scale (cycle composites) */
  waves?: Wave[];
  polylineColor?: Color;
  segments?: Segment[];
  /** volume profiles (per session or a fixed range) drawn as horizontal histograms */
  profiles?: VolumeProfile[];
  /** time markers that may lie in the future (index > last bar) */
  timeMarks?: { i: number; label: string; color?: Color; group?: string; levels?: TriggerLevel[] }[];
  /** forecast fans drawn past the last bar */
  fans?: Fan[];
  /** illustrative candles past the last bar */
  ghosts?: GhostBar[];
}

/**
 * A price the bar on a time mark must reach for the projected event to trigger (Exhaustion Window): `on op p`, e.g. the
 * close at or below 98.4. `exact`: the rule's own reference is a bar that has already closed, so this is the level.
 * Otherwise it is a bound carried through the bars still to come, and the real level can only be further away.
 */
export interface TriggerLevel {
  p: number;
  on: 'close' | 'low' | 'high';
  op: '<' | '≤' | '>' | '≥';
  exact: boolean;
}

export interface VolumeProfile {
  i1: number;
  i2: number;
  rows: { p1: number; p2: number; vol: number; up: number }[];
  poc: number;
  vah: number;
  val: number;
  total: number;
}

/**
 * A named set of drawn elements the user styles together in the study's Style tab (e.g. D-Wave "Up wave"). Markers,
 * pivots, segments and time marks name their set in `group`; anything without one is styled by its colour instead.
 */
export interface StyleGroupSpec {
  id: string;
  title: string;
  /** decides the controls: text → colour + font size; line → colour + width + line style; path → both */
  kind: 'text' | 'line' | 'path' | 'time';
  /** a label of this group the Style tab can offer to draw at twice its font size (D-Wave's wave 5), with the switch's title */
  bigLabel?: { text: string; title: string };
}

export interface InspectRow {
  study: string;
  rule: string;
  pass: boolean;
  detail?: string;
}

/** Shared bar history passed to every study. Arrays may be longer than `len`; read only indices < len. */
export interface SeriesCtx {
  t: Float64Array;
  o: Float64Array;
  h: Float64Array;
  l: Float64Array;
  c: Float64Array;
  v: Float64Array;
  /** number of valid bars, including a provisional bar if one is being evaluated */
  len: number;
  /** interval duration in ms (0 if unknown) */
  intervalMs: number;
  /** auxiliary aligned series (benchmark closes, HTF data), keyed by name */
  aux: Record<string, Float64Array>;
}

export interface Writer {
  /** current bar index */
  i: number;
  provisional: boolean;
  line(k: number, v: number): void;
  marker(m: Omit<Marker, 'at' | 'provisional'>): void;
  signal(id: string, dir: SignalDir, price?: number, label?: string): void;
  /** Rule Inspector hook; a no-op unless the runner is inspecting this bar. */
  inspect(rule: string, pass: boolean, detail?: string): void;
  inspecting: boolean;
}

/**
 * A study definition. `init` returns a PLAIN, structured-cloneable state object (no class instances,
 * no closures) so the runner can fork it to evaluate a provisional bar without touching committed state.
 */
export interface StudyDef<Cfg extends object = Record<string, unknown>, S = unknown> {
  id: string;
  name: string;
  shortName: string;
  version: string;
  category: Category;
  description: string;
  /** true → draws on the price pane; false → own pane */
  overlay: boolean;
  schema: z.ZodType<Cfg>;
  presets?: Record<string, Partial<Cfg>>;
  /** ⚠ VERIFY knobs, documented in docs/VERIFY_LOG.md */
  verify?: { key: string; note: string }[];
  outputs(cfg: Cfg): OutputSpec[];
  signals?: SignalSpec[];
  /** named style groups for the study's markers and geometry (Style tab sections), in display order */
  styleGroups?: StyleGroupSpec[] | ((cfg: Cfg) => StyleGroupSpec[]);
  /** true when outputs depend on the ORDER of intrabar ticks (live data can legitimately differ from history) */
  intrabar?: boolean;
  /** auxiliary series this study needs, e.g. ['benchmark'] */
  needsAux?(cfg: Cfg): string[];
  init(cfg: Cfg): S;
  /**
   * Process bar `i` (0-based; history in ctx up to and including i).
   * `intra` is a scratch object that persists across provisional ticks of the same bar and is
   * cleared after the bar is committed (used by intrabar-sequenced studies such as Range Projection).
   */
  update(cfg: Cfg, s: S, ctx: SeriesCtx, w: Writer, intra: Record<string, unknown>): void;
  /** Current-state geometry (pivots, sloped lines). */
  geometry?(cfg: Cfg, s: S, ctx: SeriesCtx): Geometry;
  /** Compact state summary for status cards / MTF matrix / screener. */
  status?(cfg: Cfg, s: S, ctx: SeriesCtx): StudyStatus;
  /** Map result columns to golden-fixture columns (INDICATORS.md §0). */
  golden?(r: StudyResult, i: number): Record<string, number>;
}

export interface StudyStatus {
  /** short chips such as "B-Setup 7", "S-CD 12" */
  chips: { text: string; dir: SignalDir; strength?: number }[];
  values?: Record<string, number | string | boolean | null>;
}

export interface StudyResult {
  id: string;
  len: number;
  outputs: OutputSpec[];
  lines: Record<string, Float64Array>;
  markers: Marker[];
  signals: SignalEvent[];
  geometry: Geometry;
  status: StudyStatus | null;
  /** true when the last bar was evaluated provisionally */
  provisional: boolean;
  inspect?: InspectRow[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStudyDef = StudyDef<any, any>;
