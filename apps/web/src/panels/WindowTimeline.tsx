import type { Interval } from '@meridian/data';
import { useQueries } from '@tanstack/react-query';
import { type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { getBarsSourced } from '../data/useBars';
import { compute } from '../engine/compute';
import { type Alignment, findAlignments, KIND_LABEL, packLanes, TF_SHORT, tfRank, triggerGroups, type WindowItem, windowItems, type WindowKind } from '../lib/windowTimeline';
import { useWorkspace } from '../state/store';
import { type StatusResult, useActive } from './hooks';

/**
 * Window Timeline: every timeframe's Exhaustion Window projections on one shared calendar, with the stretches where
 * two or more timeframes overlap on the same side lit up as a beam. Reads the same engine study as the chart marks.
 */

const BASE_TFS: Interval[] = ['1M', '1W', '1D'];
const RANGES = [
  { id: '1M', days: 31 },
  { id: '3M', days: 92 },
  { id: '6M', days: 183 },
  { id: '1Y', days: 366 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];
type SideFilter = 'all' | 'buy' | 'sell';
interface Prefs {
  side: SideFilter;
  range: RangeId;
  nines: boolean;
  combo: boolean;
  h4: boolean;
}
const DEFAULT_PREFS: Prefs = { side: 'all', range: '3M', nines: true, combo: true, h4: false };
const PREFS_KEY = 'meridian:window-timeline';

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* private mode: preferences just don't persist */
  }
}

const DAY = 86_400_000;
const KIND_ORDER: Record<WindowKind, number> = { seq13: 0, combo13: 1, setup9: 2 };
const isIntraday = (tf: Interval) => tfRank(tf) < tfRank('1D');

const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'short' });
const fmtAt = (t: number, intraday: boolean) => (intraday ? timeFmt : dayFmt).format(t);
/** a span's last moment (spans are end-exclusive) */
const lastOf = (x: { to: number }) => x.to - 1;

function spanText(x: { from: number; to: number }, intraday: boolean) {
  const a = fmtAt(x.from, intraday);
  const b = fmtAt(lastOf(x), intraday);
  return a === b ? a : `${a} → ${b}`;
}

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function itemName(x: WindowItem) {
  const s = x.side === 'buy' ? 'B' : 'S';
  return x.kind === 'setup9' ? `${s}9` : x.kind === 'seq13' ? `${s}13` : `Combo ${s}13`;
}

function describeItem(x: WindowItem) {
  const intra = isIntraday(x.tf);
  const n = x.kind === 'setup9' ? 9 : 13;
  const when = x.minBars === x.estBars ? `due ${fmtAt(x.from, intra)}` : `earliest ${fmtAt(x.from, intra)} · est. ${fmtAt(lastOf(x), intra)}`;
  return `${TF_SHORT(x.tf)} · ${x.side} · ${KIND_LABEL[x.kind]} · count ${x.count}/${n} · ${when} · ${x.minBars === x.estBars ? x.minBars : `${x.minBars}–${x.estBars}`} bars`;
}

function describeAlign(a: Alignment, now: number) {
  const days = Math.max(1, Math.round((a.to - a.from) / DAY));
  const lead = a.from > now ? `in ${Math.max(1, Math.round((a.from - now) / DAY))}d` : 'now';
  return `${a.side} alignment · ${a.tfs.map(TF_SHORT).join('+')} · ${spanText(a, a.tfs.some(isIntraday))} · ${days}d long · ${lead}`;
}

function ticks(t0: number, t1: number, spanDays: number) {
  const minor: number[] = [];
  const major: { t: number; label: string }[] = [];
  const d = new Date(startOfDay(t0));
  if (spanDays <= 45) {
    for (; d.getTime() <= t1; d.setDate(d.getDate() + 1)) {
      const t = d.getTime();
      if (d.getDay() === 1) major.push({ t, label: dayFmt.format(t) });
      else minor.push(t);
    }
  } else {
    let lastYear = d.getFullYear();
    for (; d.getTime() <= t1; d.setDate(d.getDate() + 1)) {
      const t = d.getTime();
      if (d.getDate() === 1) {
        const y = d.getFullYear();
        major.push({ t, label: y !== lastYear ? String(y) : monthFmt.format(t) });
        lastYear = y;
      } else if (spanDays <= 200 && d.getDay() === 1) minor.push(t);
    }
  }
  return { minor, major };
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function openTf(tf: Interval) {
  const ws = useWorkspace.getState();
  ws.setInterval(ws.activePaneId, tf);
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { id: T; text: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tron-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.text}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, text, title }: { on: boolean; onChange: (v: boolean) => void; text: string; title: string }) {
  return (
    <div className="tron-seg">
      <button type="button" aria-pressed={on} onClick={() => onChange(!on)} title={title}>
        {text}
      </button>
    </div>
  );
}

type Focus = { kind: 'items'; items: WindowItem[] } | { kind: 'align'; a: Alignment } | null;

const LABEL_W = 40;
const PAD_R = 48;
const AXIS_H = 22;
const CHIP_H = 15;
const CHIP_PITCH = 18;
const MAX_CHIP_LANES = 3;
const LANE_H = 14;
const LANE_GAP = 5;
const ROW_PAD = 7;
const MIN_ROW = 28;
const CONF_H = 38;
/** the plot never grows past this many pixels, however far out a window lies */
const MAX_PLOT_W = 24_000;
/** rough advance of one character of the 10px monospace flag text */
const CHAR_W = 6.4;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const leadText = (t: number, now: number) => (t > now ? `in ${Math.max(1, Math.round((t - now) / DAY))}d` : 'now');

export function WindowTimelinePanel() {
  const { pane } = useActive();
  const symbol = pane.symbol;
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      savePrefs(next);
      return next;
    });
  const tfs = useMemo<Interval[]>(() => (prefs.h4 ? [...BASE_TFS, '4h'] : BASE_TFS), [prefs.h4]);

  const qs = useQueries({
    queries: tfs.map((tf) => ({
      queryKey: ['window-timeline', symbol, tf],
      queryFn: async () => {
        const { bars: all, source } = await getBarsSourced(symbol, tf, 600);
        const bars = all.filter((b) => b.final !== false);
        if (!bars.length) return { items: [] as WindowItem[] };
        const [r] = await compute<StatusResult[]>({ op: 'statuses', bars, studies: [{ key: 'win', id: 'meridian-window' }] });
        const values = (r?.status?.values ?? {}) as Record<string, number | null>;
        return { items: windowItems(tf, values, bars[bars.length - 1].t, source.calendar) };
      },
      staleTime: 120_000,
      retry: 1,
    })),
  });

  const [stageRef, width] = useWidth<HTMLDivElement>();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [focus, setFocus] = useState<Focus>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // the clock only moves the NOW line and the x-range; refresh it each minute
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(h);
  }, []);
  // a new symbol or range starts back at today
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = 0;
    setScrollLeft(0);
  }, [symbol, prefs.range]);

  const keep = (x: WindowItem) => (prefs.side === 'all' || x.side === prefs.side) && (prefs.nines || x.kind !== 'setup9') && (prefs.combo || x.kind !== 'combo13');
  const rows = tfs.map((tf, k) => {
    const q = qs[k];
    const items = (q.data?.items ?? []).filter(keep).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.side === b.side ? 0 : a.side === 'buy' ? -1 : 1));
    return { tf, items, loading: q.isLoading, error: q.isError };
  });
  const visible = rows.flatMap((r) => r.items);
  const alignments = findAlignments(visible);
  const upcoming = alignments.filter((a) => a.to > now);

  // ── time scale: the range picks the zoom (how many days fill the panel); the plot runs on to the furthest window ──
  const spanDays = RANGES.find((r) => r.id === prefs.range)?.days ?? 92;
  const day0 = startOfDay(now);
  // start a little before today, far enough to show a higher-timeframe bar that is already forming
  const earliest = Math.min(...visible.map((v) => v.from), day0);
  const t0 = Math.max(day0 - spanDays * DAY * 0.12, Math.min(day0 - spanDays * DAY * 0.03, earliest - spanDays * DAY * 0.01));
  const t1 = day0 + spanDays * DAY;
  const viewW = Math.max(60, width - LABEL_W);
  const pxPerMs = viewW / (t1 - t0);
  const x = (t: number) => (t - t0) * pxPerMs;
  const tAt = (px: number) => t0 + px / pxPerMs;
  const furthest = Math.max(t1, ...visible.map((v) => v.to));
  const tEnd = furthest > t1 ? Math.min(furthest + (t1 - t0) * 0.04, tAt(MAX_PLOT_W)) : t1;
  const plotW = furthest > t1 ? Math.ceil(x(tEnd) + PAD_R) : viewW;
  const scrollable = plotW > viewW + 1;
  const cx = (t: number) => Math.min(plotW, Math.max(0, x(t)));
  const beyond = visible.filter((v) => v.from >= tEnd);

  // ── trigger dates: one flag per side and day, stacked into lanes under the month axis ──
  const groups = triggerGroups(
    visible.filter((v) => v.from < tEnd),
    startOfDay,
  );
  const flags = groups.map((g) => {
    const intra = g.items.some((it) => isIntraday(it.tf));
    const text = fmtAt(g.t, intra);
    const first = Math.min(...g.items.map((it) => it.from));
    const fx = Math.max(1, cx(first));
    return { g, first, text, x0: fx, x1: fx + text.length * CHAR_W + 10 };
  });
  const flagLanes = packLanes(flags, MAX_CHIP_LANES);
  const laneCount = flags.length ? Math.max(...flagLanes) + 1 : 0;
  const RAIL_H = laneCount ? 6 + laneCount * CHIP_PITCH : 0;
  const railTop = AXIS_H + 4;

  let y = AXIS_H + RAIL_H;
  const layout = rows.map((r) => {
    const h = Math.max(MIN_ROW, ROW_PAD * 2 + r.items.length * LANE_H + Math.max(0, r.items.length - 1) * LANE_GAP);
    const top = y;
    y += h;
    return { ...r, top, h };
  });
  const rowsTop = AXIS_H + RAIL_H;
  const rowsBottom = y;
  const height = rowsBottom + CONF_H;
  const laneY = new Map<WindowItem, number>();
  for (const r of layout) r.items.forEach((it, k) => laneY.set(it, r.top + ROW_PAD + k * (LANE_H + LANE_GAP)));
  const { minor, major } = ticks(t0, tEnd, spanDays);

  // ── what lies off screen to the right, for the "later" button ──
  const viewRight = tAt(scrollLeft + viewW);
  const later = flags.filter((f) => f.first > viewRight);

  const scrollToT = (t: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const left = Math.max(0, Math.min(plotW - viewW, x(t) - viewW * 0.2));
    el.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const scrollHome = () => scrollRef.current?.scrollTo({ left: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });

  // drag the plot with the mouse to pan; a drag never counts as a click on a bar
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrollable || e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!(e.buttons & 1)) {
      drag.current = null;
      return;
    }
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 4) return;
    d.moved = true;
    e.currentTarget.scrollLeft = d.left - dx;
  };
  const onPointerUp = () => {
    if (drag.current && !drag.current.moved) drag.current = null;
  };
  const onClickCapture = (e: MouseEvent) => {
    if (drag.current?.moved) {
      e.stopPropagation();
      e.preventDefault();
    }
    drag.current = null;
  };

  const color = (side: 'buy' | 'sell') => (side === 'buy' ? 'var(--tron-buy)' : 'var(--tron-sell)');
  const onKey = (e: KeyboardEvent, f: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      f();
    }
  };
  const focusItems = (items: WindowItem[]) => setFocus({ kind: 'items', items });
  const focusedAlign = focus?.kind === 'align' ? focus.a : null;
  const focusedItems = focus?.kind === 'items' ? focus.items : null;
  const isLit = (it: WindowItem) => (focusedItems?.includes(it) ?? false) || (focusedAlign?.items.includes(it) ?? false);
  const loading = rows.some((r) => r.loading);

  let hud: string;
  if (focusedItems) hud = focusedItems.map(describeItem).join('  |  ');
  else if (focusedAlign) hud = describeAlign(focusedAlign, now);
  else if (upcoming[0]) hud = `next: ${describeAlign(upcoming[0], now)}`;
  else if (loading) hud = 'scanning timeframes…';
  else if (!visible.length) hud = 'no active 9 or 13 counts on these timeframes';
  else hud = 'no cross-timeframe alignment · windows do not overlap';

  const triggers = [...visible].filter((v) => v.to > now).sort((a, b) => a.from - b.from || tfRank(b.tf) - tfRank(a.tf));

  return (
    <div className="panel-body tron">
      <div className="tron-head">
        <div className="min-w-0">
          <div className="tron-title">
            Window Timeline <span className="tron-sym">{symbol}</span>
          </div>
          <div className="tron-sub">DeMark-style 9 / 13 windows across timeframes</div>
        </div>
        <div className="tron-controls">
          <Seg
            label="Side"
            value={prefs.side}
            onChange={(side) => setPrefs({ side })}
            options={[
              { id: 'all', text: 'All' },
              { id: 'buy', text: 'Buy' },
              { id: 'sell', text: 'Sell' },
            ]}
          />
          <Seg label="Zoom" value={prefs.range} onChange={(range) => setPrefs({ range })} options={RANGES.map((r) => ({ id: r.id, text: r.id }))} />
          <Toggle on={prefs.nines} onChange={(nines) => setPrefs({ nines })} text="9s" title="Show setup 9s (they count toward alignments)" />
          <Toggle on={prefs.combo} onChange={(combo) => setPrefs({ combo })} text="Combo" title="Show Combo 13 windows" />
          <Toggle on={prefs.h4} onChange={(h4) => setPrefs({ h4 })} text="4H" title="Add a 4-hour row" />
        </div>
      </div>

      <div className="tron-stage" ref={stageRef}>
        {width > 0 && (
          <div className="tron-frame">
            {/* fixed label column: stays put while the plot scrolls */}
            <svg width={LABEL_W} height={height} className="block shrink-0" role="group" aria-label="Timeframes">
              <line x1={0} x2={LABEL_W} y1={AXIS_H} y2={AXIS_H} style={{ stroke: 'var(--tron-edge)' }} />
              {RAIL_H > 0 && (
                <text x={6} y={railTop + 11} className="tron-tf tron-tf-sm">
                  DUE
                </text>
              )}
              {layout.map((r) => (
                <g key={r.tf}>
                  <line x1={0} x2={LABEL_W} y1={r.top} y2={r.top} style={{ stroke: 'var(--tron-grid-2)' }} />
                  <g
                    role="button"
                    tabIndex={0}
                    className="tron-hit"
                    aria-label={`Open the ${r.tf} chart`}
                    onClick={() => openTf(r.tf)}
                    onKeyDown={(e) => onKey(e, () => openTf(r.tf))}
                  >
                    <rect x={0} y={r.top} width={LABEL_W - 6} height={r.h} style={{ fill: 'transparent' }} />
                    <text x={8} y={r.top + r.h / 2 + 4} className="tron-tf">
                      {TF_SHORT(r.tf)}
                    </text>
                  </g>
                </g>
              ))}
              <line x1={0} x2={LABEL_W} y1={rowsBottom} y2={rowsBottom} style={{ stroke: 'var(--tron-grid-2)' }} />
              <text x={8} y={rowsBottom + 23} className="tron-tf tron-tf-sm">
                ALN
              </text>
              <line x1={LABEL_W - 0.5} x2={LABEL_W - 0.5} y1={0} y2={height} style={{ stroke: 'var(--tron-grid-2)' }} />
            </svg>

            <div
              ref={scrollRef}
              className="tron-scroll"
              data-pan={scrollable || undefined}
              tabIndex={scrollable ? 0 : -1}
              role="region"
              aria-label={scrollable ? 'Timeline; scroll sideways or use the arrow keys to see later windows' : 'Timeline'}
              onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onClickCapture={onClickCapture}
            >
              <svg width={plotW} height={height} role="group" aria-label={`Window timeline for ${symbol}`} className="block">
                <defs>
                  <filter id={`${uid}-glow`} x="-20%" y="-200%" width="140%" height="500%">
                    <feGaussianBlur stdDeviation="2.6" />
                  </filter>
                  {(['buy', 'sell'] as const).map((s) => (
                    <pattern key={s} id={`${uid}-hatch-${s}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="5" height="5" style={{ fill: color(s), fillOpacity: 0.08 }} />
                      <line x1="0" y1="0" x2="0" y2="5" style={{ stroke: color(s), strokeWidth: 2, strokeOpacity: 0.55 }} />
                    </pattern>
                  ))}
                </defs>

                {/* grid */}
                {minor.map((t) => (
                  <line key={`m${t}`} x1={x(t)} x2={x(t)} y1={rowsTop} y2={rowsBottom} style={{ stroke: 'var(--tron-grid)' }} />
                ))}
                {major.map((m) => (
                  <g key={`M${m.t}`}>
                    <line x1={x(m.t)} x2={x(m.t)} y1={AXIS_H - 5} y2={height - 4} style={{ stroke: 'var(--tron-grid-2)' }} />
                    <text x={x(m.t) + 3} y={AXIS_H - 9} className="tron-axis">
                      {m.label}
                    </text>
                  </g>
                ))}
                <line x1={0} x2={plotW} y1={AXIS_H} y2={AXIS_H} style={{ stroke: 'var(--tron-edge)' }} />

                {/* alignment beams, behind the bands */}
                {alignments.map((a, k) => {
                  const on = focusedAlign === a;
                  const x0 = cx(a.from);
                  const w = Math.max(2, cx(a.to) - x0);
                  return (
                    <g key={k}>
                      <rect x={x0} y={rowsTop} width={w} height={rowsBottom - rowsTop} style={{ fill: color(a.side), fillOpacity: on ? 0.2 : 0.09 }} />
                      <line x1={x0} x2={x0} y1={rowsTop} y2={height - 6} strokeDasharray="2 3" style={{ stroke: color(a.side), strokeOpacity: 0.7 }} />
                      <line x1={x0 + w} x2={x0 + w} y1={rowsTop} y2={height - 6} strokeDasharray="2 3" style={{ stroke: color(a.side), strokeOpacity: 0.7 }} />
                    </g>
                  );
                })}

                {/* trigger-date flags: a date chip on the rail, a drop line down to each window it marks */}
                {flags.map((f, k) => {
                  const c = color(f.g.side);
                  const fy = railTop + flagLanes[k] * CHIP_PITCH;
                  const lit = f.g.items.some(isLit);
                  const dim = focus !== null && !lit;
                  const bottom = Math.max(...f.g.items.map((it) => laneY.get(it) ?? rowsTop));
                  const label = `${f.g.items.map((it) => `${TF_SHORT(it.tf)} ${itemName(it)}`).join(', ')} due ${f.text}, ${leadText(f.first, now)}`;
                  return (
                    <g
                      key={`${f.g.side}${f.g.t}`}
                      role="button"
                      tabIndex={0}
                      className="tron-hit"
                      aria-label={label}
                      style={{ opacity: dim ? 0.35 : 1 }}
                      onMouseEnter={() => focusItems(f.g.items)}
                      onMouseLeave={() => setFocus(null)}
                      onFocus={() => focusItems(f.g.items)}
                      onBlur={() => setFocus(null)}
                      onClick={() => openTf(f.g.items[0].tf)}
                      onKeyDown={(e) => onKey(e, () => openTf(f.g.items[0].tf))}
                    >
                      <line
                        x1={f.x0}
                        x2={f.x0}
                        y1={fy + CHIP_H}
                        y2={bottom}
                        strokeDasharray={lit ? undefined : '1 3'}
                        style={{ stroke: c, strokeOpacity: lit ? 0.95 : 0.5, strokeWidth: lit ? 1.4 : 1 }}
                      />
                      <rect x={f.x0} y={fy} width={f.x1 - f.x0} height={CHIP_H} className="tron-glow" filter={`url(#${uid}-glow)`} style={{ fill: c, opacity: lit ? 0.9 : 0.35 }} />
                      <rect x={f.x0} y={fy} width={f.x1 - f.x0} height={CHIP_H} rx={1} style={{ fill: c, stroke: lit ? 'var(--tron-text)' : 'none', strokeWidth: 1 }} />
                      <text x={f.x0 + 5} y={fy + 11} className="tron-flag">
                        {f.text}
                      </text>
                    </g>
                  );
                })}

                {/* timeframe rows */}
                {layout.map((r) => (
                  <g key={r.tf}>
                    <line x1={0} x2={plotW} y1={r.top} y2={r.top} style={{ stroke: 'var(--tron-grid-2)' }} />
                    {(r.loading || r.error || !r.items.length) && (
                      <text x={Math.max(8, scrollLeft + 8)} y={r.top + r.h / 2 + 3} className="tron-axis">
                        {r.loading ? 'scanning…' : r.error ? 'no data' : 'no active count'}
                      </text>
                    )}
                    {r.items.map((it, k) => {
                      const ly = laneY.get(it) ?? r.top;
                      const x0 = x(it.from);
                      const w = Math.max(3, x(it.to) - x0);
                      const c = color(it.side);
                      const lit = isLit(it);
                      const dim = focus !== null && !lit;
                      const label = itemName(it);
                      const select = () => openTf(it.tf);
                      return (
                        <g
                          key={k}
                          role="button"
                          tabIndex={0}
                          className="tron-hit"
                          aria-label={describeItem(it)}
                          style={{ opacity: dim ? 0.4 : 1 }}
                          onMouseEnter={() => focusItems([it])}
                          onMouseLeave={() => setFocus(null)}
                          onFocus={() => focusItems([it])}
                          onBlur={() => setFocus(null)}
                          onClick={select}
                          onKeyDown={(e) => onKey(e, select)}
                        >
                          {it.kind === 'setup9' ? (
                            <>
                              <line x1={x0} x2={x0 + w} y1={ly + LANE_H / 2} y2={ly + LANE_H / 2} style={{ stroke: c, strokeWidth: 1, strokeOpacity: 0.6 }} />
                              <path
                                d={`M${x0 + w / 2} ${ly} l${LANE_H / 2} ${LANE_H / 2} l${-LANE_H / 2} ${LANE_H / 2} l${-LANE_H / 2} ${-LANE_H / 2}z`}
                                className="tron-glow"
                                filter={`url(#${uid}-glow)`}
                                style={{ fill: c }}
                              />
                              <path
                                d={`M${x0 + w / 2} ${ly} l${LANE_H / 2} ${LANE_H / 2} l${-LANE_H / 2} ${LANE_H / 2} l${-LANE_H / 2} ${-LANE_H / 2}z`}
                                style={{ fill: 'var(--tron-panel)', stroke: c, strokeWidth: lit ? 2 : 1.4 }}
                              />
                              <text x={x0 + w / 2 + LANE_H / 2 + 4} y={ly + LANE_H - 3.5} className="tron-label" style={{ fill: c }}>
                                {label}
                              </text>
                            </>
                          ) : (
                            <>
                              <rect x={x0} y={ly} width={w} height={LANE_H} rx={1.5} className="tron-glow" filter={`url(#${uid}-glow)`} style={{ fill: c, opacity: it.kind === 'combo13' ? 0.45 : undefined }} />
                              <rect
                                x={x0}
                                y={ly}
                                width={w}
                                height={LANE_H}
                                rx={1.5}
                                strokeDasharray={it.kind === 'combo13' ? '3 2' : undefined}
                                style={
                                  it.kind === 'combo13'
                                    ? { fill: `url(#${uid}-hatch-${it.side})`, stroke: c, strokeWidth: lit ? 1.8 : 1 }
                                    : { fill: c, fillOpacity: 'var(--tron-fill)', stroke: c, strokeWidth: lit ? 1.8 : 1 }
                                }
                              />
                              {/* leading edge: the earliest bar the count can finish on */}
                              <rect x={x0} y={ly - 1} width={2} height={LANE_H + 2} style={{ fill: c }} />
                              {w > label.length * 6.5 + 10 ? (
                                <text x={x0 + 6} y={ly + LANE_H - 3.5} className="tron-label" style={{ fill: 'var(--tron-text)' }}>
                                  {label}
                                </text>
                              ) : (
                                <text x={x0 + w + 4} y={ly + LANE_H - 3.5} className="tron-label" style={{ fill: c }}>
                                  {label}
                                </text>
                              )}
                            </>
                          )}
                        </g>
                      );
                    })}
                  </g>
                ))}
                <line x1={0} x2={plotW} y1={rowsBottom} y2={rowsBottom} style={{ stroke: 'var(--tron-grid-2)' }} />

                {/* confluence lane */}
                {alignments.map((a, k) => {
                  const x0 = cx(a.from);
                  const w = Math.max(3, cx(a.to) - x0);
                  const c = color(a.side);
                  const on = focusedAlign === a;
                  const tfText = a.tfs.map(TF_SHORT).join('+');
                  const long = `${tfText} · ${fmtAt(a.from, a.tfs.some(isIntraday))}`;
                  const text = w > long.length * 6.5 + 8 ? long : w > tfText.length * 6.5 + 6 ? tfText : '';
                  const ly = rowsBottom + 12 + (a.side === 'sell' && alignments.some((b) => b.side === 'buy' && b.from < a.to && b.to > a.from) ? 13 : 0);
                  return (
                    <g
                      key={k}
                      role="button"
                      tabIndex={0}
                      className="tron-hit"
                      aria-label={describeAlign(a, now)}
                      onMouseEnter={() => setFocus({ kind: 'align', a })}
                      onMouseLeave={() => setFocus(null)}
                      onFocus={() => setFocus({ kind: 'align', a })}
                      onBlur={() => setFocus(null)}
                      onClick={() => openTf(a.tfs[a.tfs.length - 1])}
                      onKeyDown={(e) => onKey(e, () => openTf(a.tfs[a.tfs.length - 1]))}
                    >
                      <rect x={x0} y={ly} width={w} height={11} className="tron-glow" filter={`url(#${uid}-glow)`} style={{ fill: c }} />
                      <rect x={x0} y={ly} width={w} height={11} style={{ fill: c, stroke: on ? 'var(--tron-text)' : 'none', strokeWidth: 1 }} />
                      {text && (
                        <text x={x0 + w / 2} y={ly + 8.5} textAnchor="middle" className="tron-label" style={{ fill: 'var(--tron-bg)', fontWeight: 700 }}>
                          {text}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* NOW */}
                <g className="tron-now">
                  <line x1={x(now)} x2={x(now)} y1={AXIS_H - 3} y2={height - 4} className="tron-glow" filter={`url(#${uid}-glow)`} style={{ stroke: 'var(--tron-line)', strokeWidth: 3 }} />
                  <line x1={x(now)} x2={x(now)} y1={AXIS_H - 3} y2={height - 4} style={{ stroke: 'var(--tron-line)', strokeWidth: 1 }} />
                  <rect x={Math.max(0, x(now) - 14)} y={2} width={28} height={11} rx={1} style={{ fill: 'var(--tron-line)' }} />
                  <text x={Math.max(14, x(now))} y={10.5} textAnchor="middle" className="tron-label" style={{ fill: 'var(--tron-bg)', fontWeight: 700 }}>
                    NOW
                  </text>
                </g>
              </svg>
            </div>
          </div>
        )}
        <div className="tron-floor" aria-hidden />

        {scrollLeft > 8 && (
          <button type="button" className="tron-nav tron-nav-l" onClick={scrollHome} title="Scroll back to today">
            ‹ now
          </button>
        )}
        {scrollable && later.length > 0 && (
          <button
            type="button"
            className="tron-nav tron-nav-r"
            onClick={() => scrollToT(later[0].first)}
            title={`Scroll to the next trigger date off screen${later.length > 1 ? ` (${later.length - 1} more after it)` : ''}`}
            style={{ color: color(later[0].g.side), borderColor: color(later[0].g.side) }}
          >
            {later[0].text}
            {later.length > 1 && <span> +{later.length - 1}</span>} ›
          </button>
        )}
        {beyond.length > 0 && (
          <span className="tron-beyond" title={beyond.map(describeItem).join('\n')}>
            +{beyond.length} too far out to draw
          </span>
        )}
      </div>

      <div className="tron-hud" aria-live="polite">
        {hud}
      </div>

      <div className="tron-list">
        <div className="tron-list-head">Alignments {upcoming.length > 0 && <span>· {upcoming.length}</span>}</div>
        {!upcoming.length && <p className="tron-empty">{loading ? 'Scanning…' : 'None ahead. Windows on different timeframes do not overlap yet.'}</p>}
        {upcoming.slice(0, 8).map((a, k) => {
          const intra = a.tfs.some(isIntraday);
          const lowest = a.tfs[a.tfs.length - 1];
          const parts = [...a.items].sort((p, q) => tfRank(q.tf) - tfRank(p.tf)).map((it) => `${TF_SHORT(it.tf)} ${KIND_LABEL[it.kind]} ${it.count}/${it.kind === 'setup9' ? 9 : 13}`);
          return (
            <button
              key={k}
              type="button"
              className="tron-row"
              aria-pressed={focusedAlign === a}
              onMouseEnter={() => setFocus({ kind: 'align', a })}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus({ kind: 'align', a })}
              onBlur={() => setFocus(null)}
              onClick={() => openTf(lowest)}
              title={`Open the ${lowest} chart`}
            >
              <span className="tron-pill" style={{ color: color(a.side), borderColor: color(a.side) }}>
                {a.side}
              </span>
              <span className="tron-tfs">{a.tfs.map(TF_SHORT).join('+')}</span>
              <span className="tron-when">{spanText(a, intra)}</span>
              <span className="tron-lead">{leadText(a.from, now)}</span>
              <span className="tron-parts">{[...new Set(parts)].join(' · ')}</span>
            </button>
          );
        })}
      </div>

      <div className="tron-list">
        <div className="tron-list-head">Trigger dates {triggers.length > 0 && <span>· {triggers.length}</span>}</div>
        {!triggers.length && <p className="tron-empty">{loading ? 'Scanning…' : 'No 9 or 13 windows ahead.'}</p>}
        {triggers.map((it, k) => {
          const intra = isIntraday(it.tf);
          const c = color(it.side);
          const n = it.kind === 'setup9' ? 9 : 13;
          return (
            <button
              key={k}
              type="button"
              className="tron-trig"
              aria-pressed={focusedItems?.length === 1 && focusedItems[0] === it}
              onMouseEnter={() => focusItems([it])}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => focusItems([it])}
              onBlur={() => setFocus(null)}
              onClick={() => scrollToT(it.from)}
              title="Show it on the timeline"
            >
              <span className="tron-trig-date" style={{ color: c }}>
                {fmtAt(it.from, intra)}
              </span>
              <span className="tron-lead">{leadText(it.from, now)}</span>
              <span className="tron-trig-what">
                <b>{TF_SHORT(it.tf)}</b> <span style={{ color: c }}>{itemName(it)}</span> · count {it.count}/{n}
              </span>
              <span className="tron-lead">{it.minBars === it.estBars ? '' : `to ${fmtAt(lastOf(it), intra)}`}</span>
            </button>
          );
        })}
      </div>

      <p className="tron-note">
        The dated flags under the months mark the earliest day each window opens. Bars run from there (bright edge) to where the count lands at its pace so
        far. Hatched bars are Combo, diamonds are setup 9s. Scroll sideways, drag, or use the arrow keys to see windows further out; the zoom buttons set how
        many days fill the panel. A cancel or recycle can void a window first: it says when to watch, not that a turn will come.
      </p>
    </div>
  );
}
