import type { AnyStudyDef, StudyResult, StyleGroupSpec } from '@meridian/engine';
import type { OutputStyle } from '../state/types';

/**
 * The things a study draws that the user can style one by one in its Style tab: each plotted output (by output id) and
 * each style group of markers / geometry. Declared groups (StudyDef.styleGroups) carry a name; anything a study draws
 * without a group is grouped by its colour, so every study gets a Style section for everything it draws.
 */
export type ElementKind = 'line' | 'level' | 'histogram' | 'cloud' | 'hline' | 'labels' | 'text' | 'segment' | 'path' | 'time' | 'fan';

export type Dash = 'solid' | 'dashed' | 'dotted';

export interface StyleElement {
  /** key in StudyInstanceCfg.style */
  key: string;
  title: string;
  kind: ElementKind;
  /** default colour: a theme role ('bull', 'accent' …) or a hex */
  color: string;
  /** default second colour (negative bars, below-bar labels, a cloud's down fill) */
  color2?: string;
  width?: number;
  dash?: Dash;
  /** default font size in px of the element's smallest labels */
  font?: number;
  /** default opacity 0–100 */
  opacity?: number;
  hiddenByDefault?: boolean;
  /** a label the element can draw at 2× size (StyleGroupSpec.bigLabel), switched by OutputStyle.bigLabel */
  bigLabel?: { text: string; title: string };
}

/** Base font of a size-1 label (TextMarkersPrimitive) and of a wave label (LevelsPrimitive). */
export const TEXT_FONT = 10;
export const PATH_FONT = 11;
export const PATH_WIDTH = 1.5;
export const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24];
export const WIDTHS = [1, 2, 3, 4];

type GeoKind = 'text' | 'line' | 'path' | 'time';
const KIND_OF: Record<GeoKind, ElementKind> = { text: 'text', line: 'segment', path: 'path', time: 'time' };
const KIND_TITLE: Record<GeoKind, string> = { text: 'Labels', line: 'Lines', path: 'Wave path', time: 'Time marks' };
const ROLE_TITLE: Record<string, string> = {
  bull: 'bullish',
  bear: 'bearish',
  bullAlt: 'bullish (alt)',
  bearAlt: 'bearish (alt)',
  neutral: 'neutral',
  warn: 'warning',
  info: 'info',
  accent: 'accent',
  muted: 'muted',
};

/** Style key of a marker / segment / pivot / time mark: its declared group, else its kind and colour. */
export const groupKey = (kind: GeoKind, group: string | undefined, color: string): string => (group ? `g:${group}` : `g:${kind}.${color}`);

export const styleGroupsOf = (def: AnyStudyDef, cfg: Record<string, unknown>): StyleGroupSpec[] =>
  typeof def.styleGroups === 'function' ? def.styleGroups(cfg) : (def.styleGroups ?? []);

export function styleElements(def: AnyStudyDef, cfg: Record<string, unknown>, result?: StudyResult | null): StyleElement[] {
  const out: StyleElement[] = [];
  const seen = new Set<string>();
  const push = (e: StyleElement) => {
    if (seen.has(e.key)) return;
    seen.add(e.key);
    out.push(e);
  };
  const outputs = def.outputs(cfg);
  // colours the declared groups draw in by default, from the label columns that use them
  const groupColor = new Map<string, string>();
  for (const o of outputs)
    if (o.kind === 'labels') {
      if (o.posGroup) groupColor.set(o.posGroup, o.posColor);
      if (o.negGroup) groupColor.set(o.negGroup, o.negColor);
    }
  const g = result?.geometry;
  const items: { kind: GeoKind; group?: string; color: string; dash?: Dash; width?: number }[] = [];
  if (result) {
    for (const m of result.markers) items.push({ kind: 'text', group: m.group, color: m.color });
    for (const s of g?.segments ?? []) items.push({ kind: 'line', group: s.group, color: s.color, dash: s.style, width: s.width });
    for (const p of g?.pivots ?? []) items.push({ kind: 'path', group: p.group, color: p.color ?? g?.polylineColor ?? 'accent' });
    for (const t of g?.timeMarks ?? []) items.push({ kind: 'time', group: t.group, color: t.color ?? 'muted' });
  }
  for (const it of items) if (it.group && !groupColor.has(it.group)) groupColor.set(it.group, it.color);
  // a group of segments shows the dash and width its first segment is drawn with (D-Wave's dotted Fibonacci guides)
  const lineLook = new Map<string, { dash: Dash; width: number }>();
  for (const it of items) {
    const key = groupKey(it.kind, it.group, it.color);
    if (it.kind === 'line' && !lineLook.has(key)) lineLook.set(key, { dash: it.dash ?? 'solid', width: it.width ?? 1 });
  }
  const geoDefaults = (k: GeoKind, key = ''): Partial<StyleElement> =>
    k === 'text' ? { font: TEXT_FONT } : k === 'path' ? { width: PATH_WIDTH, font: PATH_FONT } : k === 'line' ? (lineLook.get(key) ?? { width: 1 }) : {};

  // named groups first: they are what a DeMark-style study is read by (setups, countdowns, waves)
  for (const sg of styleGroupsOf(def, cfg)) {
    const k = sg.kind as GeoKind;
    push({ key: `g:${sg.id}`, title: sg.title, kind: KIND_OF[k], color: groupColor.get(sg.id) ?? 'accent', ...geoDefaults(k, `g:${sg.id}`), ...(sg.bigLabel ? { bigLabel: sg.bigLabel } : {}) });
  }
  for (const o of outputs) {
    if (o.kind === 'line')
      push({ key: o.id, title: o.title, kind: o.render === 'level' ? 'level' : 'line', color: o.color, width: o.width ?? 1, dash: o.style ?? 'solid', hiddenByDefault: o.hiddenByDefault });
    else if (o.kind === 'histogram') push({ key: o.id, title: o.title, kind: 'histogram', color: o.color, color2: o.negColor ?? o.color, opacity: 80, hiddenByDefault: o.hiddenByDefault });
    else if (o.kind === 'cloud') push({ key: o.id, title: o.title, kind: 'cloud', color: o.upColor, color2: o.downColor, opacity: 16, hiddenByDefault: o.hiddenByDefault });
    else if (o.kind === 'hline') push({ key: o.id, title: o.title, kind: 'hline', color: o.color, dash: o.style ?? 'solid' });
    // a column drawn with style groups is styled in those groups' sections
    else if (o.kind === 'labels' && !(o.posGroup && o.negGroup)) push({ key: o.id, title: o.title, kind: 'labels', color: o.posColor, color2: o.negColor, font: TEXT_FONT });
  }
  // ungrouped geometry, by kind and colour; named by colour only when a kind comes in more than one
  const loose = items.filter((it) => !it.group);
  const colorsOf = new Map<GeoKind, Set<string>>();
  for (const it of loose) colorsOf.set(it.kind, (colorsOf.get(it.kind) ?? new Set()).add(it.color));
  for (const it of loose) {
    const many = (colorsOf.get(it.kind)?.size ?? 0) > 1;
    const title = many ? `${KIND_TITLE[it.kind]} · ${ROLE_TITLE[it.color] ?? it.color}` : KIND_TITLE[it.kind];
    const key = groupKey(it.kind, undefined, it.color);
    push({ key, title, kind: KIND_OF[it.kind], color: it.color, ...geoDefaults(it.kind, key) });
  }
  // declared groups that are not drawn right now still get a section (above); undeclared ones appear once drawn
  for (const it of items) if (it.group && !seen.has(`g:${it.group}`)) push({ key: `g:${it.group}`, title: it.group, kind: KIND_OF[it.kind], color: it.color, ...geoDefaults(it.kind, `g:${it.group}`) });
  if (g?.fans?.length) push({ key: 'g:fan', title: 'Forecast fan', kind: 'fan', color: g.fans[0].color, opacity: 100 });
  return out;
}

/** `color` at `opacity` percent (hex, rgb() or rgba(); an rgba's own alpha is multiplied). */
export function tint(color: string, opacity: number | undefined): string {
  if (opacity === undefined || opacity >= 100) return color;
  const k = Math.max(0, opacity) / 100;
  if (color.startsWith('#')) {
    const h = color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color.slice(0, 7);
    const a = color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1;
    const n = parseInt(h.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${+(a * k).toFixed(3)})`;
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(color);
  if (!m) return color;
  const [r, gg, b, a = '1'] = m[1].split(',').map((x) => x.trim());
  return `rgba(${r}, ${gg}, ${b}, ${+(Number(a) * k).toFixed(3)})`;
}

/** Whether an element is drawn under style `s`. */
export const shown = (s: OutputStyle | undefined, hiddenByDefault?: boolean): boolean => (s?.visible === undefined ? !hiddenByDefault : s.visible);
