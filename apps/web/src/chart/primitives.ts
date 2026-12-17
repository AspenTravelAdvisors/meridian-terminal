import type { TriggerLevel, VolumeProfile } from '@meridian/engine';
import type { AutoscaleInfo, Coordinate, IChartApi, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, Logical, PrimitiveHoveredItem, SeriesAttachedParameter, SeriesType, Time } from 'lightweight-charts';

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer['draw']>[0];

type Ctx = CanvasRenderingContext2D;
/** Opacity of other studies' labels and ghost candles while one study is soloed (matches render.ts SOLO_FADE). */
const SOLO_ALPHA = 0.15;
export type Dash = 'solid' | 'dashed' | 'dotted';

export function setDash(ctx: Ctx, d: Dash | undefined, w = 1) {
  ctx.setLineDash(d === 'dashed' ? [6 * w, 4 * w] : d === 'dotted' ? [1.5 * w, 3 * w] : []);
}

/** A chart element under the pointer, resolved to a human explanation by `explain.ts`. */
export interface ChartHit {
  kind: 'marker' | 'count' | 'level' | 'segment' | 'pivot' | 'time' | 'cloud' | 'line' | 'histogram' | 'heat' | 'note' | 'fan';
  /** study instance uid ('journal' for notes); absent for anonymous geometry */
  src?: string;
  /** study output id (levels, lines, count columns, clouds) */
  out?: string;
  /** bar index the element belongs to */
  i: number;
  /** text as drawn on the chart */
  text?: string;
  /** engine-provided detail (marker tooltip, note body) */
  tip?: string;
  value?: number;
  /** side of the bar a marker sits on */
  pos?: 'above' | 'below' | 'at';
  color: string;
  provisional?: boolean;
}
type Scored = { hit: ChartHit; prio: number; dist: number };

const LEVEL_ON = { close: 'C', low: 'L', high: 'H' } as const;
/** a trigger level as drawn beside its tick: "C ≤ 98.40" */
export const levelText = (lv: TriggerLevel, fmt: (v: number) => string) => `${LEVEL_ON[lv.on]} ${lv.op} ${fmt(lv.p)}`;
/** a trigger level in words, for the explain card */
export function levelTip(lv: TriggerLevel, fmt: (v: number) => string) {
  const op = { '<': 'below', '≤': 'at or below', '>': 'above', '≥': 'at or above' }[lv.op];
  const how = lv.exact ? 'set by bars that have closed' : 'at least this far; the exact level depends on bars still to come';
  return `Needs the ${lv.on} ${op} ${fmt(lv.p)} (${how})`;
}
/** a pivot is a peak when it is at or above both neighbours on its path (its label then goes above the bar) */
const isPeak = (pts: PivotPath['points'], k: number) => {
  const p = pts[k].price;
  const prev = pts[k - 1]?.price ?? p;
  const next = pts[k + 1]?.price ?? prev;
  return p >= prev && p >= next;
};
/** One pivot label to place: centred on `x`, baseline `y`, pushed `dir` (-1 up for peaks, +1 down for troughs) on overlap. */
export interface PivotLabelBox {
  x: number;
  y: number;
  text: string;
  dir: -1 | 1;
  /** font size in px (default 11) */
  fs?: number;
}
/** row step and approximate glyph box of the 11px bold pivot labels (no canvas needed, so hit-testing agrees) */
const PIVOT_FONT = 11;
const PIVOT_ROW = 12;
const pivotHalfWidth = (text: string, fs = PIVOT_FONT) => (3.5 * text.length * fs) / PIVOT_FONT + 2;
/**
 * Move pivot labels apart so none overprints another: each label, in order, keeps its place unless its box meets one
 * already placed, in which case it steps one row further from its pivot (up above a peak, down below a trough) until it
 * is clear. D-Wave's up and down sequences share bars (one's wave 5 is often the other's start), so their labels collide
 * without this. Returns the adjusted baselines, in input order.
 */
export function layoutPivotLabels(items: PivotLabelBox[], maxRows = 8): number[] {
  const placed: { x1: number; x2: number; y1: number; y2: number }[] = [];
  return items.map((it) => {
    const fs = it.fs ?? PIVOT_FONT;
    const hw = pivotHalfWidth(it.text, fs);
    const up = fs - 1;
    let y = it.y;
    for (let r = 0; r < maxRows; r++) {
      const b = { x1: it.x - hw, x2: it.x + hw, y1: y - up, y2: y + 2 };
      if (!placed.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1)) break;
      y += it.dir * (PIVOT_ROW + fs - PIVOT_FONT);
    }
    placed.push({ x1: it.x - hw, x2: it.x + hw, y1: y - up, y2: y + 2 });
    return y;
  });
}
const better = (a: Scored | null, b: Scored) => (!a || b.prio > a.prio || (b.prio === a.prio && b.dist < a.dist) ? b : a);
const segDist = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

/**
 * x coordinate of a possibly fractional logical index. Lightweight Charts 5.2 returns 0 for a non-integer logical, which
 * collapsed every half-bar-edged level (TDST, risk) and between-bar drawing anchor to the left edge; interpolate instead.
 */
export function logicalX(chart: Pick<IChartApi, 'timeScale'> | null, logical: number): number | null {
  const ts = chart?.timeScale();
  if (!ts || !Number.isFinite(logical)) return null;
  const i0 = Math.floor(logical);
  const x0 = ts.logicalToCoordinate(i0 as Logical);
  const f = logical - i0;
  if (x0 === null || f === 0) return x0;
  const x1 = ts.logicalToCoordinate((i0 + 1) as Logical);
  return x1 === null ? null : x0 + f * (x1 - x0);
}

/** Base series primitive drawing in media (CSS-pixel) coordinates on the series' pane. */
export abstract class BasePrimitive implements ISeriesPrimitive<Time> {
  protected chart: IChartApi | null = null;
  protected series: ISeriesApi<SeriesType> | null = null;
  private request: (() => void) | null = null;
  private readonly views = [
    {
      zOrder: () => this.zOrder,
      renderer: () => ({
        draw: (target: CanvasRenderingTarget2D) =>
          target.useMediaCoordinateSpace(({ context, mediaSize }) => {
            if (!this.chart || !this.series) return;
            context.save();
            this.size = { w: mediaSize.width, h: mediaSize.height };
            try {
              this.draw(context, mediaSize.width, mediaSize.height);
            } finally {
              context.restore();
            }
          }),
      }),
    },
  ];
  protected zOrder: 'bottom' | 'normal' | 'top' = 'normal';
  /** pane size at the last draw (hit tests run between draws) */
  protected size = { w: 0, h: 0 };
  /** report hits to the chart (pointer cursor); off while a drawing tool is active or explanations are disabled */
  explain = true;

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series;
    this.request = p.requestUpdate;
  }
  detached() {
    this.chart = null;
    this.series = null;
    this.request = null;
  }
  paneViews() {
    return this.views;
  }
  update() {
    this.request?.();
  }
  protected x(logical: number): number | null {
    return logicalX(this.chart, logical);
  }
  protected y(price: number): number | null {
    return this.series?.priceToCoordinate(price) ?? null;
  }
  protected visible(): { from: number; to: number } | null {
    const r = this.chart?.timeScale().getVisibleLogicalRange();
    return r ? { from: Math.floor(r.from) - 1, to: Math.ceil(r.to) + 1 } : null;
  }
  protected barSpacing(): number {
    return (this.chart?.timeScale().options().barSpacing as number | undefined) ?? 6;
  }
  protected abstract draw(ctx: Ctx, w: number, h: number): void;
  /** The explainable element at pane-local (x, y), if any. */
  explainAt(_x: number, _y: number): ChartHit | null {
    return null;
  }
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    if (!this.explain || !this.explainAt(x, y)) return null;
    return { externalId: 'explain', zOrder: this.zOrder, cursorStyle: 'pointer' };
  }
}

// ── Text markers (DeMark counts, pattern labels, journal notes) ─────────────
export interface MarkerItem {
  i: number;
  text: string;
  pos: 'above' | 'below' | 'at';
  color: string;
  row: number;
  size: 1 | 2 | 3;
  style: 'solid' | 'hollow' | 'muted' | 'boxed';
  provisional?: boolean;
  price?: number;
  /** study uid, or 'journal' */
  src?: string;
  tip?: string;
  /** DeMark-style signal role (engine Marker.signal): emphasised when `TextMarkersPrimitive.emphasis` is on */
  signal?: 'setup' | 'countdown' | 'perfection';
  /** font size multiplier from the study's Style tab (1 = the study's own sizes) */
  scale?: number;
}
export interface LabelColumn {
  src: string;
  out: string;
  values: Float64Array;
  row: number;
  posColor: string;
  negColor: string;
  /** above-bar (+) / below-bar (−) labels turned off in the Style tab */
  posHidden?: boolean;
  negHidden?: boolean;
  /** font size multipliers of the above- and below-bar labels */
  posScale?: number;
  negScale?: number;
  mutedAbove?: number;
  provisionalFrom: number; // indices ≥ this are provisional
}

/** A label waiting for layout; `off` is set when the labels on its bar side are stacked. */
interface Cand {
  i: number;
  pos: 'above' | 'below' | 'at';
  row: number;
  text: string;
  color: string;
  size: number;
  style: MarkerItem['style'];
  provisional: boolean;
  price?: number;
  /** belongs to a study other than the soloed one */
  faded?: boolean;
  signal?: MarkerItem['signal'];
  scale?: number;
  /** distance from the bar to this label's near edge, after stacking the labels closer to the bar */
  off?: number;
  hit: () => ChartHit;
}

/** Font size of a label: compact 10/12/13 px, or large 9s and 13s when emphasised. */
const fontOf = (c: { size: number; signal?: MarkerItem['signal']; scale?: number }, emphasis: boolean): number =>
  Math.round((emphasis && c.signal === 'countdown' ? 24 : emphasis && c.signal === 'setup' ? 21 : c.size === 3 ? 13 : c.size === 2 ? 12 : 10) * (c.scale ?? 1));
/** 12px label rows a count column's label takes at font multiplier `scale` */
const columnRows = (scale = 1) => Math.max(1, Math.ceil((10 * scale * 0.8 + 4) / 12));
/** A perfected setup (solid 9) or a deferred perfection gets an arrow when emphasised. */
const arrowOf = (c: { signal?: MarkerItem['signal']; style: MarkerItem['style'] }, emphasis: boolean): number =>
  !emphasis ? 0 : c.signal === 'setup' && c.style !== 'hollow' ? 11 : c.signal === 'perfection' ? 7 : 0;
/** Vertical room a stacked label takes (12 px for a compact count). */
const extentOf = (c: Cand, emphasis: boolean): number => {
  const a = arrowOf(c, emphasis);
  return c.signal === 'perfection' && a ? a + 5 : fontOf(c, emphasis) * 0.8 + 4 + (a ? a + 3 : 0);
};

export class TextMarkersPrimitive extends BasePrimitive {
  private markers: MarkerItem[] = [];
  private byIndex = new Map<number, MarkerItem[]>();
  private columns: LabelColumn[] = [];
  private highs: ArrayLike<number> = [];
  private lows: ArrayLike<number> = [];
  private boxes: { x1: number; y1: number; x2: number; y2: number; hit: ChartHit }[] = [];
  hollowProvisional = true;
  /** study uid soloed in the legend: labels of other studies fade back and give way to its labels */
  solo: string | null = null;
  /** draw DeMark-style 9s and 13s large, with arrows on perfected setups */
  emphasis = false;
  bg = '#0b0f14';
  protected override zOrder = 'top' as const;

  setData(markers: MarkerItem[], columns: LabelColumn[], highs: ArrayLike<number>, lows: ArrayLike<number>) {
    this.markers = markers;
    this.byIndex.clear();
    for (const m of markers) {
      const a = this.byIndex.get(m.i);
      if (a) a.push(m);
      else this.byIndex.set(m.i, [m]);
    }
    this.columns = columns;
    this.highs = highs;
    this.lows = lows;
    this.update();
  }

  /** 12px label rows stacked on one side of bar `i` (counts and bar-anchored markers), so other overlays can sit clear of them */
  depth(i: number, pos: 'above' | 'below'): number {
    const dense = this.barSpacing() < 5.5;
    let n = 0;
    if (!dense)
      for (const col of this.columns) {
        const v = col.values[i];
        if (Number.isFinite(v) && v !== 0 && v > 0 === (pos === 'above') && !(v > 0 ? col.posHidden : col.negHidden)) n += columnRows(v > 0 ? col.posScale : col.negScale);
      }
    for (const m of this.byIndex.get(i) ?? [])
      if (m.price === undefined && m.pos === pos && (!dense || m.size >= 2))
        // a large 9 or 13 takes more than one 12px row
        n += this.emphasis && m.signal ? Math.ceil(extentOf({ ...m, provisional: !!m.provisional, hit: () => null as never }, true) / 12) : 1;
    return n;
  }

  protected draw(ctx: Ctx) {
    const vr = this.visible();
    if (!vr) return;
    const spacing = this.barSpacing();
    const dense = spacing < 5.5;
    const from = Math.max(0, vr.from);
    const to = Math.min(this.highs.length - 1, vr.to);
    ctx.textAlign = 'center';
    this.boxes = [];
    // Collect every label, then stack each bar side compactly in row order (empty rows leave no gap) and draw
    // the most important first; small labels that would overlap one already drawn are dropped.
    const cands: Cand[] = [];
    const solo = this.solo;
    const add = (c: Cand, src?: string) => {
      if (solo && src && src !== 'journal' && src !== solo) c.faded = true;
      cands.push(c);
    };
    for (const col of this.columns) {
      if (dense) continue;
      for (let i = from; i <= to; i++) {
        const v = col.values[i];
        if (!Number.isFinite(v) || v === 0) continue;
        if (v > 0 ? col.posHidden : col.negHidden) continue;
        const pos = v > 0 ? 'above' : 'below';
        const a = Math.abs(v);
        const color = v > 0 ? col.posColor : col.negColor;
        const provisional = i >= col.provisionalFrom;
        add({ i, pos, row: col.row, text: String(a), color, size: 1, scale: v > 0 ? col.posScale : col.negScale, style: col.mutedAbove !== undefined && a > col.mutedAbove ? 'muted' : 'solid', provisional, hit: () => ({ kind: 'count', src: col.src, out: col.out, i, value: v, text: String(a), color, provisional }) }, col.src);
      }
    }
    for (let i = from; i <= to; i++) {
      const ms = this.byIndex.get(i);
      if (!ms) continue;
      for (const m of ms)
        if (!dense || m.size >= 2)
          add({ i: m.i, pos: m.pos, row: m.row, text: m.text, color: m.color, size: m.size, style: m.style, provisional: !!m.provisional, price: m.price, signal: m.signal, scale: m.scale, hit: () => ({ kind: m.src === 'journal' ? 'note' : 'marker', src: m.src, i: m.i, text: m.text, tip: m.tip, pos: m.pos, color: m.color, provisional: m.provisional }) }, m.src);
    }
    const slots = new Map<string, Cand[]>();
    for (const c of cands) {
      if (c.price !== undefined) continue;
      const k = `${c.i}|${c.pos}`;
      const a = slots.get(k);
      if (a) a.push(c);
      else slots.set(k, [c]);
    }
    const emph = this.emphasis;
    for (const a of slots.values()) {
      a.sort((p, q) => p.row - q.row);
      let off = 6;
      for (const c of a) {
        c.off = off;
        off += extentOf(c, emph);
      }
    }
    // the soloed study's labels are placed first; faded labels only fill space that is left
    const prio = (c: Cand) => (emph && c.signal ? 40 : 0) + c.size * 10 + (c.style === 'boxed' ? 5 : 0) - (c.style === 'muted' ? 3 : 0) - (c.faded ? 100 : 0);
    const order = cands.map((c, k) => ({ c, k, p: prio(c) })).sort((a, b) => b.p - a.p || a.c.row - b.c.row || a.k - b.k);
    const occ = new Map<number, { x1: number; x2: number; y1: number; y2: number }[]>();
    const CELL = 24;
    const clashes = (b: { x1: number; x2: number; y1: number; y2: number }) => {
      for (let g = Math.floor(b.x1 / CELL); g <= Math.floor(b.x2 / CELL); g++)
        for (const o of occ.get(g) ?? []) if (b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1) return true;
      return false;
    };
    const claim = (b: { x1: number; x2: number; y1: number; y2: number }) => {
      for (let g = Math.floor(b.x1 / CELL); g <= Math.floor(b.x2 / CELL); g++) {
        const a = occ.get(g);
        if (a) a.push(b);
        else occ.set(g, [b]);
      }
    };
    for (const { c } of order) {
      const x = this.x(c.i);
      if (x === null) continue;
      const anchor = c.price ?? (c.pos === 'above' ? this.highs[c.i] : this.lows[c.i]);
      const ya = this.y(anchor);
      if (ya === null) continue;
      const fs = fontOf(c, emph);
      const off = c.off ?? 6;
      const arrow = arrowOf(c, emph);
      // a deferred perfection is drawn as its arrow alone
      if (emph && c.signal === 'perfection' && arrow) {
        const ay = c.pos === 'above' ? ya - off : ya + off;
        const box = { x1: x - arrow / 2, x2: x + arrow / 2, y1: c.pos === 'above' ? ay - arrow : ay, y2: c.pos === 'above' ? ay : ay + arrow };
        claim(box);
        this.drawArrow(ctx, x, ay, arrow, c.pos === 'above' ? 'down' : 'up', c.color, c.provisional, c.faded);
        this.boxes.push({ ...box, hit: c.hit() });
        continue;
      }
      let y = c.pos === 'above' ? ya - off : c.pos === 'below' ? ya + off + fs * 0.7 : ya + fs * 0.35;
      ctx.font = `${c.size >= 2 || fs > 13 ? 700 : 500} ${fs}px ui-sans-serif, system-ui, sans-serif`;
      const tw = ctx.measureText(c.text).width;
      // tight ink box for overlap tests, so single-digit counts on neighbouring bars still fit side by side
      let ink = { x1: x - tw / 2, x2: x + tw / 2, y1: y - fs * 0.75, y2: y + 1 };
      if ((c.size < 2 || c.faded) && clashes(ink)) continue;
      // a large 9 or 13 that would cover one already drawn on a nearby bar steps further out from its bar
      if (emph && c.signal && !c.faded && c.pos !== 'at')
        for (let k = 0; k < 4 && clashes(ink); k++) {
          y += (c.pos === 'above' ? -1 : 1) * (fs * 0.8 + 2);
          ink = { x1: x - tw / 2, x2: x + tw / 2, y1: y - fs * 0.75, y2: y + 1 };
        }
      claim(ink);
      this.drawLabel(ctx, x, y, fs, c);
      // perfected setup: an arrow beyond the 9, pointing the way price is expected to turn (sell ▼ above, buy ▲ below)
      if (arrow) {
        const ay = c.pos === 'above' ? y - fs * 0.75 - 3 : y + 3;
        const box = { x1: x - arrow / 2, x2: x + arrow / 2, y1: c.pos === 'above' ? ay - arrow : ay, y2: c.pos === 'above' ? ay : ay + arrow };
        claim(box);
        this.drawArrow(ctx, x, ay, arrow, c.pos === 'above' ? 'down' : 'up', c.color, c.provisional, c.faded);
      }
      const half = tw / 2 + 3;
      this.boxes.push({ x1: x - half, x2: x + half, y1: y - fs - 1, y2: y + 3, hit: c.hit() });
    }
  }

  /** Filled triangle `h` px tall whose flat side sits at `y`, extending away from the bar (`up` = drawn below a buy 9). */
  private drawArrow(ctx: Ctx, x: number, y: number, h: number, dir: 'up' | 'down', color: string, provisional: boolean, faded?: boolean) {
    const w = h * 1.2;
    ctx.globalAlpha = faded ? SOLO_ALPHA : 1;
    ctx.beginPath();
    if (dir === 'down') {
      // sits above a sell 9: base on top, tip pointing down toward the label
      ctx.moveTo(x - w / 2, y - h);
      ctx.lineTo(x + w / 2, y - h);
      ctx.lineTo(x, y);
    } else {
      ctx.moveTo(x - w / 2, y + h);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (provisional && this.hollowProvisional) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawLabel(ctx: Ctx, x: number, y: number, fs: number, c: Cand) {
    const { text, color, provisional } = c;
    // large signal labels drop the box and the hollow outline: size and the arrow carry the meaning
    const big = this.emphasis && c.signal !== undefined;
    const style = big && (c.style === 'boxed' || c.style === 'hollow') ? 'solid' : c.style;
    ctx.globalAlpha = (style === 'muted' ? 0.55 : 1) * (c.faded ? SOLO_ALPHA : 1);
    const hollow = style === 'hollow' || (provisional && this.hollowProvisional);
    if (big && !hollow) {
      // a background halo keeps big digits legible over candles and level lines
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = this.bg;
      ctx.strokeText(text, x, y);
    }
    if (style === 'boxed') {
      const tw = ctx.measureText(text).width + 6;
      ctx.fillStyle = this.bg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      setDash(ctx, provisional ? 'dashed' : 'solid');
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, y - fs + 1, tw, fs + 3, 3);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    } else if (hollow) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.strokeText(text, x, y);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  override explainAt(x: number, y: number): ChartHit | null {
    let best: Scored | null = null;
    for (const b of this.boxes)
      if (x >= b.x1 - 2 && x <= b.x2 + 2 && y >= b.y1 - 2 && y <= b.y2 + 2) best = better(best, { hit: b.hit, prio: 0, dist: Math.hypot(x - (b.x1 + b.x2) / 2, y - (b.y1 + b.y2) / 2) });
    return best?.hit ?? null;
  }
}

// ── Levels, geometry, clouds, profiles ──────────────────────────────────────
export interface LevelRun {
  i1: number;
  i2: number;
  price: number;
  color: string;
  dash: Dash;
  width: number;
  label?: string;
  src?: string;
  out?: string;
  /** another study is soloed: drawn faded and without its price-scale tag */
  faded?: boolean;
}
export interface GeoSegment {
  i1: number;
  p1: number;
  i2: number;
  p2: number;
  color: string;
  dash?: Dash;
  width?: number;
  label?: string;
  labelAt?: 'start' | 'end';
  /** append the level's price to the label (Elliott projection targets) */
  price?: boolean;
  src?: string;
}
export interface PivotPath {
  /** `start`: first point of a new piece of the path (no leg drawn into it; no dot when unlabelled) */
  points: { i: number; price: number; label: string; locked: boolean; first?: { i: number; price: number }; start?: boolean }[];
  color: string;
  /** line width (default 1.5) and label font size (default 11) from the Style tab */
  width?: number;
  font?: number;
  /** a label drawn at twice the font size (the Style tab's "Wave 5 at 2× size") */
  bigLabel?: string;
  src?: string;
}
/** Font size in px of a pivot's label: the path's font, doubled for its big label. */
export const pivotFont = (p: Pick<PivotPath, 'font' | 'bigLabel'>, label: string): number => (p.font ?? PIVOT_FONT) * (p.bigLabel !== undefined && label === p.bigLabel ? 2 : 1);
/** One drawn leg of a pivot path in screen space; `key` names it by its bar-and-price ends (lower bar first). */
export interface PathLeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  key: string;
}
/** Legs of a pivot path: consecutive on-screen pivots, broken where a new sequence starts at its '0'. */
export function pathLegs(p: PivotPath, xOf: (i: number) => number | null, yOf: (price: number) => number | null): PathLeg[] {
  const out: PathLeg[] = [];
  let prev: { i: number; price: number; x: number; y: number } | null = null;
  p.points.forEach((pt, k) => {
    const x = xOf(pt.i);
    const y = yOf(pt.price);
    if (x === null || y === null) return;
    if (k > 0 && (pt.label === '0' || pt.start)) prev = null;
    if (prev) {
      const [u, v] = prev.i <= pt.i ? [prev, pt] : [pt, prev];
      out.push({ x1: prev.x, y1: prev.y, x2: x, y2: y, key: `${u.i}|${u.price}|${v.i}|${v.price}` });
    }
    prev = { i: pt.i, price: pt.price, x, y };
  });
  return out;
}
/** A forecast fan past bar `i0` (step k is bar i0 + k + 1): nested bands, widest first, around a median path. */
export interface FanShape {
  src?: string;
  i0: number;
  p0: number;
  mid: number[];
  bands: { level: number; lo: number[]; hi: number[]; fill: string }[];
  color: string;
  label?: string;
}
/** A curve on its own vertical scale (cycle composite): fitted to the visible part of the pane, dashed past `last`. */
export interface WaveShape {
  src?: string;
  i0: number;
  values: number[];
  last: number;
  cut?: number;
  color: string;
  width?: number;
  dash?: Dash;
  label?: string;
}
export interface GhostCandle {
  i: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** another study is soloed */
  faded?: boolean;
}
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;
export interface CloudData {
  src?: string;
  out?: string;
  a: Float64Array;
  b: Float64Array;
  offset: number;
  up: string;
  down: string;
}

export class LevelsPrimitive extends BasePrimitive {
  runs: LevelRun[] = [];
  segments: GeoSegment[] = [];
  paths: PivotPath[] = [];
  /** label rows the marker layer stacks above/below a bar; pivot labels are pushed past them */
  clearance: (i: number, pos: 'above' | 'below') => number = () => 0;
  timeMarks: { i: number; label: string; color: string; src?: string; levels?: TriggerLevel[] }[] = [];
  profiles: (VolumeProfile & { color: string; upColor: string })[] = [];
  vrvp: (VolumeProfile & { color: string; upColor: string }) | null = null;
  clouds: CloudData[] = [];
  fans: FanShape[] = [];
  waves: WaveShape[] = [];
  /** illustrative candles past the last bar, drawn faint */
  ghosts: GhostCandle[] = [];
  ghostColors = { up: '#22c55e', down: '#f43f5e' };
  textColor = '#8b9aab';
  /** chart background, behind trigger-level labels */
  labelBg = '#0d0e10';
  /** index of the newest bar: labelled runs reaching it (active TDST and risk levels) get a price-scale tag */
  last = -1;
  protected override zOrder = 'normal' as const;
  private axisViews: ISeriesPrimitiveAxisView[] = [];

  setData(p: Partial<Pick<LevelsPrimitive, 'runs' | 'segments' | 'paths' | 'timeMarks' | 'profiles' | 'clouds' | 'fans' | 'waves' | 'ghosts' | 'last'>>) {
    Object.assign(this, p);
    this.axisViews = this.runs
      .filter((r) => r.label && r.i2 === this.last && !r.faded)
      .map((r) => ({
        coordinate: () => this.y(r.price) ?? -1000,
        text: () => this.series?.priceFormatter().format(r.price) ?? r.price.toFixed(2),
        textColor: () => '#ffffff',
        backColor: () => r.color,
      }));
    this.update();
  }
  priceAxisViews() {
    return this.axisViews;
  }
  /** TDST levels spanning the visible bars stay on screen, as on reference DeMark charts */
  autoscaleInfo(from: Logical, to: Logical): AutoscaleInfo | null {
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of this.runs) {
      if (!r.out?.startsWith('tdst') || r.i2 < from || r.i1 > to) continue;
      lo = Math.min(lo, r.price);
      hi = Math.max(hi, r.price);
    }
    // a fan on screen is kept whole: its widest band and any ghost candles
    for (const f of this.fans) {
      if (f.i0 + f.mid.length < from || f.i0 > to || !f.bands.length) continue;
      for (const v of f.bands[0].lo) if (Number.isFinite(v)) lo = Math.min(lo, v);
      for (const v of f.bands[0].hi) if (Number.isFinite(v)) hi = Math.max(hi, v);
      for (const g of this.ghosts) {
        lo = Math.min(lo, g.l);
        hi = Math.max(hi, g.h);
      }
    }
    return lo <= hi ? { priceRange: { minValue: lo, maxValue: hi } } : null;
  }
  /**
   * Cycle composites: each curve is scaled to the band between 8% and 92% of the pane height over the visible bars (its
   * values are not prices). Solid over the data, dashed past the last bar; a dotted divider marks where a fit ends and
   * its out-of-sample test begins.
   */
  private drawWaves(ctx: Ctx, w: number, h: number, vr: { from: number; to: number }) {
    for (const wv of this.waves) {
      const a = Math.max(vr.from, wv.i0);
      const b = Math.min(vr.to, wv.i0 + wv.values.length - 1);
      if (b <= a) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = a; i <= b; i++) {
        const v = wv.values[i - wv.i0];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (!(hi > lo)) continue;
      const top = h * 0.08;
      const bot = h * 0.92;
      const yOf = (v: number) => bot - ((v - lo) / (hi - lo)) * (bot - top);
      ctx.strokeStyle = wv.color;
      ctx.lineWidth = wv.width ?? 2;
      ctx.lineJoin = 'round';
      const stroke = (from: number, to: number, dashed: boolean) => {
        if (to <= from) return;
        setDash(ctx, dashed ? 'dashed' : (wv.dash ?? 'solid'), ctx.lineWidth);
        ctx.beginPath();
        let started = false;
        for (let i = from; i <= to; i++) {
          const x = this.x(i);
          if (x === null) continue;
          const y = yOf(wv.values[i - wv.i0]);
          if (started) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          started = true;
        }
        ctx.stroke();
      };
      stroke(a, Math.min(b, wv.last), false);
      stroke(Math.max(a, wv.last), b, true);
      if (wv.cut !== undefined && wv.cut >= a && wv.cut <= b) {
        const x = this.x(wv.cut);
        if (x !== null) {
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1;
          setDash(ctx, 'dotted');
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = wv.color;
          ctx.textAlign = 'right';
          ctx.fillText('fit', x - 4, h - 38);
          ctx.textAlign = 'left';
          ctx.fillText('out-of-sample test', x + 4, h - 38);
        }
      }
      if (wv.label && w >= 360) {
        ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = wv.color;
        ctx.textAlign = 'left';
        ctx.fillText(wv.label, 8, h - 22);
      }
      ctx.setLineDash([]);
    }
  }
  setVrvp(v: LevelsPrimitive['vrvp']) {
    this.vrvp = v;
    this.update();
  }

  protected draw(ctx: Ctx, w: number, h: number) {
    const vr = this.visible();
    if (!vr) return;
    // clouds (Ichimoku kumo, band fills)
    for (const c of this.clouds) {
      for (let k = vr.from; k < vr.to; k++) {
        const j = k - c.offset;
        const a0 = c.a[j];
        const b0 = c.b[j];
        const a1 = c.a[j + 1];
        const b1 = c.b[j + 1];
        if (![a0, b0, a1, b1].every(Number.isFinite)) continue;
        const x0 = this.x(k);
        const x1 = this.x(k + 1);
        const ya0 = this.y(a0);
        const yb0 = this.y(b0);
        const ya1 = this.y(a1);
        const yb1 = this.y(b1);
        if (x0 === null || x1 === null || ya0 === null || yb0 === null || ya1 === null || yb1 === null) continue;
        ctx.fillStyle = a0 >= b0 ? c.up : c.down;
        ctx.beginPath();
        ctx.moveTo(x0, ya0);
        ctx.lineTo(x1, ya1);
        ctx.lineTo(x1, yb1);
        ctx.lineTo(x0, yb0);
        ctx.closePath();
        ctx.fill();
      }
    }
    this.drawWaves(ctx, w, h, vr);
    // forecast fans: bands filled widest first so the inner band reads darker, then the median path
    const fanEnds: { f: FanShape; x: number; top: number }[] = [];
    for (const f of this.fans) {
      const n = f.mid.length;
      if (!n || f.i0 + n < vr.from || f.i0 > vr.to) continue;
      const x0 = this.x(f.i0);
      const y0 = this.y(f.p0);
      const xs = f.mid.map((_, k) => this.x(f.i0 + k + 1));
      if (x0 === null || y0 === null || xs.some((v) => v === null)) continue;
      const ys = (vals: number[]) => vals.map((v) => this.y(v));
      let top = y0;
      for (const b of f.bands) {
        const hi = ys(b.hi);
        const lo = ys(b.lo);
        if (hi.some((v) => v === null) || lo.some((v) => v === null)) continue;
        ctx.fillStyle = b.fill;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (let k = 0; k < n; k++) ctx.lineTo(xs[k]!, hi[k]!);
        for (let k = n - 1; k >= 0; k--) ctx.lineTo(xs[k]!, lo[k]!);
        ctx.closePath();
        ctx.fill();
        for (const v of hi) top = Math.min(top, v!);
      }
      const mid = ys(f.mid);
      if (!mid.some((v) => v === null)) {
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1.5;
        setDash(ctx, 'dashed');
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (let k = 0; k < n; k++) ctx.lineTo(xs[k]!, mid[k]!);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      fanEnds.push({ f, x: xs[n - 1]!, top });
    }
    // ghost candles: one past case replayed from the last close, faint so they never read as real bars
    if (this.ghosts.length) {
      const bw = Math.max(1, Math.floor(this.barSpacing() * 0.6));
      for (const g of this.ghosts) {
        ctx.globalAlpha = 0.35 * (g.faded ? SOLO_ALPHA : 1);
        const x = this.x(g.i);
        const yo = this.y(g.o);
        const yc = this.y(g.c);
        const yh = this.y(g.h);
        const yl = this.y(g.l);
        if (x === null || yo === null || yc === null || yh === null || yl === null) continue;
        ctx.fillStyle = g.c >= g.o ? this.ghostColors.up : this.ghostColors.down;
        ctx.fillRect(Math.round(x), yh, 1, Math.max(1, yl - yh));
        ctx.fillRect(Math.round(x - bw / 2), Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo)));
      }
      ctx.globalAlpha = 1;
    }
    // session volume profiles
    for (const p of this.profiles) this.drawProfile(ctx, p, false, w);
    if (this.vrvp) this.drawProfile(ctx, this.vrvp, true, w);
    // horizontal level runs: expired runs are faded and unlabelled (hover still explains them); only the live
    // levels, which also carry a price-scale tag, get a text label, and a label overlapping another is skipped
    ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
    const taken: { x1: number; x2: number; y1: number; y2: number }[] = [];
    const label = (text: string, color: string, x: number, y: number, align: 'left' | 'right') => {
      const tw = ctx.measureText(text).width;
      const b = align === 'right' ? { x1: x - tw, x2: x, y1: y - 9, y2: y + 1 } : { x1: x, x2: x + tw, y1: y - 9, y2: y + 1 };
      if (taken.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1)) return false;
      taken.push(b);
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(text, x, y);
      return true;
    };
    for (const r of this.runs) {
      if (r.i2 < vr.from || r.i1 > vr.to) continue;
      const x1 = this.x(r.i1 - 0.5);
      let x2 = this.x(r.i2 + 0.5);
      const y = this.y(r.price);
      if (x1 === null || x2 === null || y === null) continue;
      const live = r.i2 === this.last;
      // live levels run on to the price scale, like a price line, with their label in the empty right margin
      if (live) x2 = Math.max(x2, w);
      ctx.globalAlpha = live ? 1 : 0.45;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      setDash(ctx, r.dash);
      ctx.beginPath();
      ctx.moveTo(x1, Math.round(y) + 0.5);
      ctx.lineTo(x2, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (live && r.label && x2 - x1 > 28) label(r.label, r.color, w - 4, y - 3, 'right');
    }
    ctx.setLineDash([]);
    // free segments (TD Lines, Fibonacci guides, regression channel, RP next bar)
    for (const s of this.segments) {
      const x1 = this.x(s.i1);
      const x2 = this.x(s.i2);
      const y1 = this.y(s.p1);
      const y2 = this.y(s.p2);
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width ?? 1;
      setDash(ctx, s.dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const text = s.label && s.price ? `${s.label} · ${this.fmt(s.p2)}` : s.label;
      if (text && s.labelAt === 'start') {
        // above the segment's start; when that would reach the level tags at the right edge (about 60 px), to the left
        // of the start instead; below the line when another label already sits above it
        const start = Math.min(x1, x2);
        const fits = start + 4 + ctx.measureText(text).width <= w - 60;
        const lx = fits ? start + 4 : start - 6;
        const align = fits ? 'left' : 'right';
        if (!label(text, s.color, lx, y1 - 4, align)) label(text, s.color, lx, y1 + 12, align);
      }
      else if (text) {
        if (x2 + 40 < w) label(text, s.color, x2 + 3, y2 - 3, 'left');
        else {
          // the line runs off the right edge: label it where it meets the price scale
          const ye = y1 + ((w - x1) / (x2 - x1 || 1)) * (y2 - y1);
          label(text, s.color, w - 4, ye - 4, 'right');
        }
      }
    }
    ctx.setLineDash([]);
    // fan labels: the headline above the fan, and where the median and the widest band end, as moves from the last close
    for (const { f, x, top } of fanEnds) {
      // the headline needs room: on a narrow pane it would print over the legend (the status panel carries it there)
      if (f.label && w >= 520) label(f.label, f.color, Math.min(w - 4, x), top - 6, 'right');
      // beside the fan's end when there is room, otherwise tucked inside it
      const out = x + 44 <= w;
      const n = f.mid.length;
      const end = (v: number, inside: number) => {
        const y = this.y(v);
        if (y !== null) label(signedPct(100 * (v / f.p0 - 1)), f.color, out ? x + 4 : x - 3, y + (out ? 3 : inside), out ? 'left' : 'right');
      };
      end(f.mid[n - 1], -3);
      if (f.bands.length) {
        end(f.bands[0].hi[n - 1], 11);
        end(f.bands[0].lo[n - 1], -3);
      }
    }
    // pivot paths (D-Wave, ZigZag). A leg drawn by two paths of different colours (a D-Wave up and down sequence sharing
    // pivots) alternates their colours in dashes, so neither hides the other.
    const legs = this.paths.map((p) => pathLegs(p, (i) => this.x(i), (v) => this.y(v)));
    const colorsOf = new Map<string, string[]>();
    const widthOf = new Map<string, number>();
    legs.forEach((ls, k) => {
      const pw = this.paths[k].width ?? 1.5;
      for (const l of ls) {
        widthOf.set(l.key, Math.max(widthOf.get(l.key) ?? 0, pw));
        const cs = colorsOf.get(l.key);
        if (!cs) colorsOf.set(l.key, [this.paths[k].color]);
        else if (!cs.includes(this.paths[k].color)) cs.push(this.paths[k].color);
      }
    });
    legs.forEach((ls, k) => {
      ctx.lineWidth = this.paths[k].width ?? 1.5;
      ctx.strokeStyle = this.paths[k].color;
      ctx.beginPath();
      let lx = NaN;
      let ly = NaN;
      for (const l of ls) {
        if (colorsOf.get(l.key)!.length > 1) continue;
        if (l.x1 !== lx || l.y1 !== ly) ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        lx = l.x2;
        ly = l.y2;
      }
      ctx.stroke();
    });
    const DASH = 7;
    const shared = new Set<string>();
    for (const ls of legs)
      for (const l of ls) {
        const cs = colorsOf.get(l.key)!;
        if (cs.length < 2 || shared.has(l.key)) continue;
        shared.add(l.key);
        ctx.lineWidth = widthOf.get(l.key) ?? 1.5;
        cs.forEach((c, j) => {
          ctx.strokeStyle = c;
          ctx.setLineDash([DASH, DASH * (cs.length - 1)]);
          ctx.lineDashOffset = -j * DASH;
          ctx.beginPath();
          ctx.moveTo(l.x1, l.y1);
          ctx.lineTo(l.x2, l.y2);
          ctx.stroke();
        });
      }
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    // pivot dots and labels, laid out together so one sequence's labels never overprint another's
    ctx.textAlign = 'center';
    for (const { p, pt, x, y, ty, plus, fs } of this.pivotLabels()) {
      ctx.font = `700 ${fs}px ui-sans-serif, system-ui, sans-serif`;
      if (plus) {
        // "+" where the wave was first recognised before it shifted right
        ctx.fillStyle = p.color;
        ctx.fillText('+', x, ty);
        continue;
      }
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, (p.width ?? 1.5) + 1.5), 0, Math.PI * 2);
      if (pt.locked) {
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width ?? 1.5;
        ctx.stroke();
      }
      if (pt.label && pt.label !== '◦') {
        ctx.fillStyle = p.color;
        if (pt.locked) ctx.fillText(pt.label, x, ty);
        else {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1;
          ctx.strokeText(pt.label, x, ty);
        }
      }
    }
    // time marks (Ichimoku time theory) — may lie in the future
    ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
    // labels of nearby marks stack upward instead of overprinting (rowEnd = right edge of the last label in each row)
    const rowEnd: number[] = [];
    const placed = this.timeMarks
      .map((m) => ({ m, x: this.x(m.i) }))
      .filter((p): p is { m: LevelsPrimitive['timeMarks'][number]; x: number } => p.x !== null && p.x >= 0 && p.x <= w)
      .sort((a, b) => a.x - b.x);
    for (const { m, x } of placed) {
      const half = ctx.measureText(m.label).width / 2 + 3;
      // keep the label inside the plot: a mark near the right edge would otherwise run under the price scale
      const lx = Math.max(half, Math.min(w - half, x));
      let row = rowEnd.findIndex((end) => lx - half >= end);
      if (row < 0) row = rowEnd.push(-Infinity) - 1;
      rowEnd[row] = lx + half;
      ctx.strokeStyle = m.color;
      setDash(ctx, 'dotted');
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = m.color;
      ctx.textAlign = 'center';
      ctx.fillText(m.label, lx, h - 16 - row * 12);
    }
    // trigger levels on the marks: a tick and dot where price must be on that bar (hollow = a bound that tightens as bars close)
    const boxes: { x0: number; x1: number; y: number }[] = [];
    for (const { m, x } of placed) {
      for (const lv of m.levels ?? []) {
        const y = this.y(lv.p);
        if (y === null || y < 0 || y > h) continue;
        ctx.strokeStyle = m.color;
        ctx.fillStyle = m.color;
        const cx = x + 0.5;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 7, y);
        ctx.lineTo(cx - 3, y);
        ctx.moveTo(cx + 3, y);
        ctx.lineTo(cx + 7, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, y, 3, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        if (lv.exact) ctx.fill();
        else ctx.stroke();
        ctx.lineWidth = 1;
        // the price beside the tick, on a backing so it reads over clouds and lines; labels of nearby marks step down
        // a row instead of overprinting (the dot stays at the price)
        const text = levelText(lv, this.fmt);
        const tw = ctx.measureText(text).width;
        const x0 = x + 10 + tw + 2 <= w ? x + 10 : x - 9 - tw;
        let ty = y;
        for (let k = 0; k < 6 && boxes.some((b) => b.x0 < x0 + tw + 2 && x0 - 2 < b.x1 && Math.abs(b.y - ty) < 12); k++) ty += 12;
        boxes.push({ x0: x0 - 2, x1: x0 + tw + 2, y: ty });
        ctx.fillStyle = this.labelBg;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x0 - 2, ty - 6.5, tw + 4, 13);
        ctx.globalAlpha = 1;
        ctx.fillStyle = m.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x0, ty);
        ctx.textBaseline = 'alphabetic';
      }
    }
  }

  private fmt = (v: number) => this.series?.priceFormatter().format(v) ?? v.toFixed(2);

  /** baseline of a pivot label: past the bar's stacked counts/markers (12px rows), with a gap even when there are none */
  private pivotLabelY(i: number, y: number, peak: boolean, fs = PIVOT_FONT): number {
    const n = this.clearance(i, peak ? 'above' : 'below');
    // a label under a trough hangs from its baseline's top: a taller font moves the baseline down by the extra height
    return peak ? y - Math.max(14, 12 * n + 12) : y + Math.max(22, 12 * n + 16) + Math.max(0, fs - PIVOT_FONT);
  }

  /** every on-screen pivot (and "+" first-recognition mark) with its label baseline after overlap avoidance */
  private pivotLabels() {
    const vr = this.visible();
    const out: { p: PivotPath; pt: PivotPath['points'][number]; x: number; y: number; ty: number; plus: boolean; dir: -1 | 1; text: string; fs: number }[] = [];
    for (const p of this.paths)
      p.points.forEach((pt, k) => {
        // off-screen pivots still anchor their path's line but need no label (completed sequences pile up on long histories)
        if (!vr || pt.i < vr.from - 2 || pt.i > vr.to + 2) return;
        // an unlabelled start point only begins a new piece of the path (it repeats the larger wave's pivot)
        if (pt.start && !pt.label) return;
        const x = this.x(pt.i);
        const y = this.y(pt.price);
        if (x === null || y === null) return;
        const peak = isPeak(p.points, k);
        const dir = peak ? -1 : 1;
        const fs = pivotFont(p, pt.label);
        out.push({ p, pt, x, y, ty: this.pivotLabelY(pt.i, y, peak, fs), plus: false, dir, text: pt.label && pt.label !== '◦' ? pt.label : '', fs });
        if (pt.first) {
          const fx = this.x(pt.first.i);
          const fy = this.y(pt.first.price);
          if (fx !== null && fy !== null) out.push({ p, pt, x: fx, y: fy, ty: this.pivotLabelY(pt.first.i, fy, peak), plus: true, dir, text: '+', fs: p.font ?? PIVOT_FONT });
        }
      });
    // labelled pivots claim their place first; "+" marks and unlabelled dots give way
    const order = out.map((_, j) => j).filter((j) => out[j].text).sort((a, b) => Number(out[a].plus) - Number(out[b].plus) || a - b);
    const ys = layoutPivotLabels(order.map((j) => ({ x: out[j].x, y: out[j].ty, text: out[j].text, dir: out[j].dir, fs: out[j].fs })));
    order.forEach((j, r) => (out[j].ty = ys[r]));
    return out;
  }

  override explainAt(x: number, y: number): ChartHit | null {
    const vr = this.visible();
    if (!vr) return null;
    let best: Scored | null = null;
    const near = 5;
    for (const { p, pt, x: px, y: py, ty, plus, fs } of this.pivotLabels()) {
      if (plus) continue;
      // the label sits clear of the bar's count stack (and of other pivots' labels), so measure to the nearer of the
      // pivot and its label's middle as laid out
      const d = Math.min(Math.hypot(x - px, y - py), Math.hypot(x - px, y - (ty - 0.4 * fs)));
      // the wave label sits beside the pivot, so accept a generous radius (wider for a 2× label)
      if (d <= Math.max(10, fs)) best = better(best, { hit: { kind: 'pivot', src: p.src, i: pt.i, text: pt.label, value: pt.price, color: p.color, provisional: !pt.locked }, prio: 3, dist: d });
    }
    for (const r of this.runs) {
      if (r.i2 < vr.from || r.i1 > vr.to) continue;
      const x1 = this.x(r.i1 - 0.5);
      const x2 = this.x(r.i2 + 0.5);
      const ry = this.y(r.price);
      if (x1 === null || x2 === null || ry === null || x < x1 || (x > x2 && r.i2 !== this.last)) continue;
      const d = Math.abs(y - ry);
      if (d <= near) best = better(best, { hit: { kind: 'level', src: r.src, out: r.out, i: r.i1, text: r.label, value: r.price, color: r.color }, prio: 2, dist: d });
    }
    for (const s of this.segments) {
      const x1 = this.x(s.i1);
      const x2 = this.x(s.i2);
      const y1 = this.y(s.p1);
      const y2 = this.y(s.p2);
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
      const d = segDist(x, y, x1, y1, x2, y2);
      if (d <= near) {
        const l = this.chart?.timeScale().coordinateToLogical(x as Coordinate);
        const t = x2 === x1 ? 0 : (x - x1) / (x2 - x1);
        best = better(best, { hit: { kind: 'segment', src: s.src, i: l === null || l === undefined ? s.i2 : Math.round(l), text: s.label, value: s.p1 + t * (s.p2 - s.p1), color: s.color }, prio: 2, dist: d });
      }
    }
    for (const m of this.timeMarks) {
      const mx = this.x(m.i);
      if (mx === null) continue;
      const tip = m.levels?.length ? m.levels.map((lv) => levelTip(lv, this.fmt)).join('\n') : undefined;
      // a trigger level's dot first: it names its own price
      for (const lv of m.levels ?? []) {
        const ly = this.y(lv.p);
        if (ly === null) continue;
        const d = Math.hypot(x - mx, y - ly);
        if (d <= 7) best = better(best, { hit: { kind: 'time', src: m.src, i: m.i, text: m.label, tip: levelTip(lv, this.fmt), value: lv.p, color: m.color }, prio: 2, dist: d });
      }
      const d = Math.abs(x - mx);
      if (d <= 4) best = better(best, { hit: { kind: 'time', src: m.src, i: m.i, text: m.label, tip, color: m.color }, prio: 1, dist: d });
    }
    if (!best) {
      // inside a fan's widest band: the range at that step
      const l = this.chart?.timeScale().coordinateToLogical(x as Coordinate);
      const at = l === null || l === undefined ? NaN : Math.round(l);
      const fmt = (v: number) => this.series?.priceFormatter().format(v) ?? v.toFixed(2);
      for (const f of this.fans) {
        const k = at - f.i0 - 1;
        const b = f.bands[0];
        if (!b || !(k >= 0 && k < f.mid.length)) continue;
        const yh = this.y(b.hi[k]);
        const yl = this.y(b.lo[k]);
        if (yh === null || yl === null || y < yh - 2 || y > yl + 2) continue;
        const tip = `${k + 1} bar${k ? 's' : ''} ahead · ${f.bands.map((r) => `${Math.round(100 * r.level)}% range ${fmt(r.lo[k])} – ${fmt(r.hi[k])}`).join(' · ')}`;
        return { kind: 'fan', src: f.src, i: at, text: f.label, tip, value: f.mid[k], color: f.color };
      }
    }
    if (!best && this.clouds.length) {
      const l = this.chart?.timeScale().coordinateToLogical(x as Coordinate);
      const k = l === null || l === undefined ? NaN : Math.round(l);
      for (const c of this.clouds) {
        const j = k - c.offset;
        const ya = this.y(c.a[j]);
        const yb = this.y(c.b[j]);
        if (ya === null || yb === null || !Number.isFinite(c.a[j]) || !Number.isFinite(c.b[j])) continue;
        if (y >= Math.min(ya, yb) && y <= Math.max(ya, yb)) return { kind: 'cloud', src: c.src, out: c.out, i: k, color: c.a[j] >= c.b[j] ? c.up : c.down, value: c.a[j] - c.b[j] };
      }
    }
    return best?.hit ?? null;
  }

  private drawProfile(ctx: Ctx, p: VolumeProfile & { color: string; upColor: string }, right: boolean, w: number) {
    let x1: number;
    let width: number;
    if (right) {
      width = w * 0.22;
      x1 = w - width;
    } else {
      const a = this.x(p.i1 - 0.5);
      const b = this.x(p.i2 + 0.5);
      if (a === null || b === null || b < 0 || a > w) return;
      x1 = a;
      width = (b - a) * 0.9;
    }
    const max = Math.max(...p.rows.map((r) => r.vol), 1e-12);
    for (const r of p.rows) {
      const y1 = this.y(r.p2);
      const y2 = this.y(r.p1);
      if (y1 === null || y2 === null) continue;
      const hgt = Math.max(1, y2 - y1 - 1);
      const len = (width * r.vol) / max;
      const inVa = r.p2 > p.val && r.p1 < p.vah;
      ctx.globalAlpha = inVa ? 0.42 : 0.2;
      ctx.fillStyle = p.color;
      if (right) ctx.fillRect(w - len, y1, len, hgt);
      else ctx.fillRect(x1, y1, len, hgt);
      ctx.fillStyle = p.upColor;
      const lu = (width * r.up) / max;
      if (right) ctx.fillRect(w - len, y1, lu, hgt);
      else ctx.fillRect(x1, y1, lu, hgt);
    }
    ctx.globalAlpha = 1;
    const yp = this.y(p.poc);
    if (yp !== null) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(right ? w - width : x1, yp);
      ctx.lineTo(right ? w : x1 + width, yp);
      ctx.stroke();
    }
  }
}

// ── Signal heat strip (SPEC §8) ─────────────────────────────────────────────
/** Drawn strip height and the taller band at the bottom of the pane that accepts clicks/hovers (px). */
const HEAT_H = 8;
const HEAT_HIT = 16;
const HEAT_MIN_W = 3;

export class HeatStripPrimitive extends BasePrimitive {
  private cells = new Map<number, { bull: number; bear: number; neutral: number }>();
  colors = { bull: '#22c55e', bear: '#f43f5e', neutral: '#94a3b8' };
  enabled = true;
  protected override zOrder = 'top' as const;
  setData(cells: Map<number, { bull: number; bear: number; neutral: number }>) {
    this.cells = cells;
    this.update();
  }
  override explainAt(x: number, y: number): ChartHit | null {
    if (!this.enabled || y < this.size.h - HEAT_HIT) return null;
    const l = this.chart?.timeScale().coordinateToLogical(x as Coordinate);
    if (l === null || l === undefined) return null;
    // cells are drawn at least HEAT_MIN_W wide, so on tightly packed bars also accept the nearest neighbour
    const reach = Math.round(HEAT_MIN_W / 2 / Math.max(1, this.barSpacing()));
    const r = Math.round(l);
    for (let d = 0; d <= reach; d++)
      for (const i of d ? [r - d, r + d] : [r]) {
        const c = this.cells.get(i);
        if (c) return { kind: 'heat', i, color: c.bull >= c.bear ? this.colors.bull : this.colors.bear };
      }
    return null;
  }
  protected draw(ctx: Ctx, _w: number, h: number) {
    if (!this.enabled) return;
    const vr = this.visible();
    if (!vr) return;
    const sp = Math.max(HEAT_MIN_W, this.barSpacing() * 0.8);
    for (let i = vr.from; i <= vr.to; i++) {
      const c = this.cells.get(i);
      if (!c) continue;
      const x = this.x(i);
      if (x === null) continue;
      const tot = c.bull + c.bear + c.neutral;
      let y = h - 2;
      for (const k of ['bull', 'bear', 'neutral'] as const) {
        if (!c[k]) continue;
        const hh = Math.max(3, (HEAT_H * c[k]) / tot);
        ctx.fillStyle = this.colors[k];
        ctx.fillRect(x - sp / 2, y - hh, sp, hh);
        y -= hh;
      }
    }
  }
}
