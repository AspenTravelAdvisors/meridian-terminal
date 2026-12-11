import { BasePrimitive } from './primitives';
import { tint } from './styleElements';

/**
 * Extreme-zone glow for studies in their own pane (RSI, Stochastics, DeMarker, REI, Confluence, …): wherever the
 * study's line is past an overbought / oversold level the area between the level and the line glows in the level's
 * signal colour, and while the latest bar is still in the zone the pane's top or bottom edge glows too, so what a
 * study is flashing reads at a glance. Overlay studies on the price pane never get it (too busy).
 */
export interface GlowZone {
  /** the level the study is measured against */
  level: number;
  /** values past the level on this side are in the zone (inclusive, like the engine's zone counts) */
  side: 'above' | 'below';
  /** signal colour from the palette: bull, bear, or warn for an extreme with no direction */
  color: string;
  values: ArrayLike<number>;
  /**
   * Histogram columns or a stepped count: light the zone behind each bar past the level, from the level to the pane
   * edge, instead of the area under a line (the series' own columns would cover that, and a step touches the level
   * for a single bar)
   */
  columns?: boolean;
  /** false: no glow along the pane's edge while the latest bar is in the zone */
  edge?: boolean;
}

/** Where the latest bar stands against a zone: the last closed bar is in it, only the forming bar is, or neither. */
export type ZoneNow = 'closed' | 'forming' | null;

export const inZone = (v: number, level: number, side: GlowZone['side']): boolean => Number.isFinite(v) && (side === 'above' ? v >= level : v <= level);

/**
 * State of the newest bar against a zone. Bars at and after `provisionalFrom` are still forming: a zone entered only
 * by the forming bar glows weaker and is never reported as `closed`, so nothing finalises before the bar closes.
 */
export function zoneNow(values: ArrayLike<number>, level: number, side: GlowZone['side'], provisionalFrom: number): ZoneNow {
  const n = values.length;
  if (!n) return null;
  const lastClosed = Math.min(n, provisionalFrom) - 1;
  if (lastClosed === n - 1) return inZone(values[n - 1], level, side) ? 'closed' : null;
  // a forming bar that has already left the zone wins over the closed bar: show what the chart shows now
  if (!inZone(values[n - 1], level, side)) return null;
  return lastClosed >= 0 && inZone(values[lastClosed], level, side) ? 'closed' : 'forming';
}

/** Opacity of the fill at the level and at the line's furthest excursion. */
const FILL_NEAR = 0.16;
const FILL_FAR = 0.62;
/** blur radius (px) of the halo around the line or columns past the level */
const HALO = 7;
/** Pane-edge glow while the latest bar is in a zone: edge opacity, whole-pane wash, and depth (share of the pane, min px). */
const EDGE = 0.5;
const WASH = 0.08;
const EDGE_DEPTH = 0.35;
const EDGE_MIN = 16;

/** `color` at alpha `a` (0–1) times its own. */
const alpha = (color: string, a: number): string => tint(color, Math.min(1, a) * 100);

export class ExtremeGlowPrimitive extends BasePrimitive {
  protected override zOrder = 'bottom' as const;
  private zones: GlowZone[] = [];
  private provisionalFrom = Infinity;
  /** opacity multiplier (another study is soloed) */
  private k = 1;

  setData(zones: GlowZone[], provisionalFrom: number, k = 1) {
    this.zones = zones;
    this.provisionalFrom = provisionalFrom;
    this.k = k;
    this.update();
  }

  protected draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.zones.length || this.k <= 0) return;
    const vr = this.visible();
    // one edge glow per side and colour (Consensus measures four lines against the same level)
    const edges = new Map<string, { z: GlowZone; k: number }>();
    for (const z of this.zones) {
      const ly = this.y(z.level);
      if (ly === null) continue;
      if (vr) this.fill(ctx, z, ly, w, h, vr);
      const now = zoneNow(z.values, z.level, z.side, this.provisionalFrom);
      if (!now || z.edge === false) continue;
      const key = `${z.side}|${z.color}`;
      const k = now === 'closed' ? 1 : 0.45;
      if ((edges.get(key)?.k ?? 0) < k) edges.set(key, { z, k });
    }
    for (const { z, k } of edges.values()) this.edge(ctx, z, w, h, k);
  }

  /** Area between the level and the line, clipped to the zone side of the level. */
  private fill(ctx: CanvasRenderingContext2D, z: GlowZone, ly: number, w: number, h: number, vr: { from: number; to: number }) {
    const from = Math.max(0, vr.from);
    const to = Math.min(z.values.length - 1, vr.to);
    if (to < from) return;
    // furthest excursion on screen sets where the gradient peaks
    let far = ly;
    let any = false;
    for (let i = from; i <= to; i++) {
      if (!inZone(z.values[i], z.level, z.side)) continue;
      const y = this.y(z.values[i]);
      if (y === null) continue;
      any = true;
      far = z.side === 'above' ? Math.min(far, y) : Math.max(far, y);
    }
    if (!any) return;
    ctx.save();
    ctx.beginPath();
    if (z.side === 'above') ctx.rect(0, 0, w, ly);
    else ctx.rect(0, ly, w, h - ly);
    ctx.clip();
    const grad = (k: number) => {
      const g = ctx.createLinearGradient(0, ly, 0, far === ly ? ly + (z.side === 'above' ? -1 : 1) : far);
      g.addColorStop(0, alpha(z.color, FILL_NEAR * k * this.k));
      g.addColorStop(1, alpha(z.color, FILL_FAR * k * this.k));
      return g;
    };
    // closed bars at full strength; the forming bar's piece (from the last closed bar on) at half
    const split = Math.min(to + 1, Math.max(from, this.provisionalFrom));
    if (z.columns) {
      const edge = z.side === 'above' ? 0 : h;
      const band = (k: number) => {
        const g = ctx.createLinearGradient(0, ly, 0, edge);
        g.addColorStop(0, alpha(z.color, FILL_NEAR * k * this.k));
        g.addColorStop(1, alpha(z.color, FILL_FAR * k * this.k));
        return g;
      };
      this.columns(ctx, z, ly, edge, from, Math.min(to, split - 1), band(1));
      if (split <= to) this.columns(ctx, z, ly, edge, split, to, band(0.5));
    } else {
      this.area(ctx, z, ly, from, Math.min(to, split - 1), grad(1), 1);
      if (split <= to) this.area(ctx, z, ly, Math.max(from, split - 1), to, grad(0.5), 0.5);
    }
    ctx.restore();
  }

  /** A band from the level to the pane edge behind every bar past the level; neighbouring bars merge into one. */
  private columns(ctx: CanvasRenderingContext2D, z: GlowZone, ly: number, edge: number, a: number, b: number, style: CanvasGradient) {
    if (b < a) return;
    const sp = Math.max(3, this.barSpacing());
    ctx.fillStyle = style;
    for (let i = a; i <= b; i++) {
      if (!inZone(z.values[i], z.level, z.side)) continue;
      const x = this.x(i);
      if (x === null) continue;
      ctx.fillRect(x - sp / 2, Math.min(ly, edge), sp, Math.abs(edge - ly));
    }
  }

  /** Fills the polygons between the line (bars a…b) and the level, broken at gaps. */
  private area(ctx: CanvasRenderingContext2D, z: GlowZone, ly: number, a: number, b: number, style: CanvasGradient, k: number) {
    if (b < a) return;
    ctx.fillStyle = style;
    let open = false;
    let x0 = 0;
    let xl = 0;
    // the line itself, traced again with a halo (the series draws its own line on top)
    const line: [number, number][] = [];
    const close = () => {
      if (!open) return;
      ctx.lineTo(xl, ly);
      ctx.lineTo(x0, ly);
      ctx.closePath();
      ctx.fill();
      open = false;
      this.halo(ctx, z, line, k);
      line.length = 0;
    };
    for (let i = a; i <= b; i++) {
      const v = z.values[i];
      const x = Number.isFinite(v) ? this.x(i) : null;
      const y = x === null ? null : this.y(v);
      if (x === null || y === null) {
        close();
        continue;
      }
      if (!open) {
        ctx.beginPath();
        ctx.moveTo(x, ly);
        ctx.lineTo(x, y);
        x0 = x;
        open = true;
      } else ctx.lineTo(x, y);
      line.push([x, y]);
      xl = x;
    }
    close();
  }

  private halo(ctx: CanvasRenderingContext2D, z: GlowZone, pts: [number, number][], k: number) {
    if (pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
    ctx.strokeStyle = alpha(z.color, 0.9 * k * this.k);
    ctx.shadowColor = alpha(z.color, k * this.k);
    ctx.shadowBlur = HALO;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  /** The whole pane tinted, a glow along the edge on the zone's side, and a bright rim. */
  private edge(ctx: CanvasRenderingContext2D, z: GlowZone, w: number, h: number, k: number) {
    const top = z.side === 'above';
    ctx.fillStyle = alpha(z.color, WASH * k * this.k);
    ctx.fillRect(0, 0, w, h);
    const depth = Math.min(h, Math.max(EDGE_MIN, h * EDGE_DEPTH));
    const g = ctx.createLinearGradient(0, top ? 0 : h, 0, top ? depth : h - depth);
    g.addColorStop(0, alpha(z.color, EDGE * k * this.k));
    g.addColorStop(1, alpha(z.color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, top ? 0 : h - depth, w, depth);
    ctx.fillStyle = alpha(z.color, k * this.k);
    ctx.fillRect(0, top ? 0 : h - 3, w, 3);
  }
}
