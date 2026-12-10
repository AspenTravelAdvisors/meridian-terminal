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
  /** signal colour (bull or bear from the palette, or the level's own Style colour) */
  color: string;
  values: ArrayLike<number>;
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

/** Opacity of the fill at the level and at the line's furthest excursion, and of the pane-edge glow. */
const FILL_NEAR = 0.06;
const FILL_FAR = 0.42;
const EDGE = 0.22;
/** share of the pane height the edge glow fades across */
const EDGE_DEPTH = 0.28;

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
    for (const z of this.zones) {
      const ly = this.y(z.level);
      if (ly === null) continue;
      if (vr) this.fill(ctx, z, ly, w, h, vr);
      const now = zoneNow(z.values, z.level, z.side, this.provisionalFrom);
      if (now) this.edge(ctx, z, w, h, now === 'closed' ? 1 : 0.45);
    }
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
    this.area(ctx, z, ly, from, Math.min(to, split - 1), grad(1));
    if (split <= to) this.area(ctx, z, ly, Math.max(from, split - 1), to, grad(0.5));
    ctx.restore();
  }

  /** Fills the polygons between the line (bars a…b) and the level, broken at gaps. */
  private area(ctx: CanvasRenderingContext2D, z: GlowZone, ly: number, a: number, b: number, style: CanvasGradient) {
    if (b < a) return;
    ctx.fillStyle = style;
    let open = false;
    let x0 = 0;
    let xl = 0;
    const close = () => {
      if (!open) return;
      ctx.lineTo(xl, ly);
      ctx.lineTo(x0, ly);
      ctx.closePath();
      ctx.fill();
      open = false;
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
      xl = x;
    }
    close();
  }

  /** Soft glow along the pane edge on the zone's side, with a thin bright rim. */
  private edge(ctx: CanvasRenderingContext2D, z: GlowZone, w: number, h: number, k: number) {
    const top = z.side === 'above';
    const depth = h * EDGE_DEPTH;
    const g = ctx.createLinearGradient(0, top ? 0 : h, 0, top ? depth : h - depth);
    g.addColorStop(0, alpha(z.color, EDGE * k * this.k));
    g.addColorStop(1, alpha(z.color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, top ? 0 : h - depth, w, depth);
    ctx.fillStyle = alpha(z.color, 0.85 * k * this.k);
    ctx.fillRect(0, top ? 0 : h - 2, w, 2);
  }
}
