import type { ComboResult } from '@meridian/engine';
import { useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useMemo, useState } from 'react';
import { Field } from '../components/ui';
import { getBarsSourced } from '../data/useBars';
import { type FinderAnalysis, type FinderRow, analyseCycles, compositeReport, dateAhead, defaultCandidates, findCombos, fmtBars, fmtLength, GENUINE_MIN } from '../lib/cycleFinder';
import { fmtNum } from '../lib/format';
import { useWorkspace } from '../state/store';
import { useActive } from './hooks';

/**
 * Cycle Finder (docs/INDICATORS.md §14): the spectrum of the active chart's symbol, its detected and commonly cited
 * cycles measured one by one, a composite of the ones you pick with an out-of-sample test, and a search for the
 * combination that fits the past best. "Draw on chart" puts the composite on the price pane as the Cycle Composite study.
 */

const MAGENTA = '#e040fb';
const HISTORY = [1500, 3000, 5000] as const;
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const pct = (v: number) => (Number.isFinite(v) ? `${v.toFixed(0)}%` : '—');

function NumBox({ label, value, onChange, min, max, hint }: { label: string; value: number; onChange(v: number): void; min: number; max: number; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="input w-20"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Math.round(v))));
        }}
      />
    </Field>
  );
}

/** Amplitude against cycle length (log scale), with the detected peaks and the catalog lengths marked. */
function Spectrum({ a, selected, toggle }: { a: FinderAnalysis; selected: number[]; toggle(p: number): void }) {
  const W = 640;
  const H = 150;
  const padL = 8;
  const padR = 8;
  const top = 14;
  const base = H - 26;
  const lo = Math.log(a.spectrum[0].period);
  const hi = Math.log(a.spectrum[a.spectrum.length - 1].period);
  const x = (p: number) => padL + ((Math.log(p) - lo) / (hi - lo || 1)) * (W - padL - padR);
  const maxA = Math.max(...a.spectrum.map((s) => s.amp), 1e-12);
  const y = (v: number) => base - (v / maxA) * (base - top);
  const line = a.spectrum.map((s, i) => `${i ? 'L' : 'M'}${x(s.period).toFixed(1)},${y(s.amp).toFixed(1)}`).join('');
  const area = `${line}L${x(a.spectrum[a.spectrum.length - 1].period).toFixed(1)},${base}L${x(a.spectrum[0].period).toFixed(1)},${base}Z`;
  const ticks = [10, 20, 50, 100, 200, 500, 1000, 2000].filter((p) => p >= a.spectrum[0].period && p <= a.spectrum[a.spectrum.length - 1].period);
  const onKey = (e: KeyboardEvent, p: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle(p);
    }
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 190 }} role="img" aria-label="Cycle spectrum: amplitude by cycle length">
      <path d={area} fill="var(--accent-2)" opacity={0.14} />
      <path d={line} fill="none" stroke="var(--accent-2)" strokeWidth={1.2} />
      <line x1={padL} x2={W - padR} y1={base} y2={base} stroke="var(--border-strong)" />
      {ticks.map((p) => (
        <g key={p}>
          <line x1={x(p)} x2={x(p)} y1={base} y2={base + 4} stroke="var(--text-faint)" />
          <text x={x(p)} y={base + 14} fontSize={9} textAnchor="middle" fill="var(--text-faint)">
            {p}
          </text>
        </g>
      ))}
      <text x={W - padR} y={H - 2} fontSize={9} textAnchor="end" fill="var(--text-faint)">
        cycle length, bars (log scale)
      </text>
      {a.rows
        .filter((r) => r.source === 'catalog')
        .map((r) => (
          <g key={r.key}>
            <title>{`${r.name} ≈ ${fmtBars(r.period)} bars`}</title>
            <line x1={x(r.period)} x2={x(r.period)} y1={top} y2={base} stroke="var(--text-faint)" strokeDasharray="2 3" opacity={0.6} />
            <text x={x(r.period) + 2} y={top + 2} fontSize={8} fill="var(--text-faint)" transform={`rotate(90 ${x(r.period) + 2} ${top + 2})`}>
              {r.name}
            </text>
          </g>
        ))}
      {a.rows
        .filter((r) => r.source === 'detected')
        .map((r) => {
          const on = selected.includes(r.period);
          const cx = x(r.period);
          const cy = y(a.spectrum.find((s) => s.period === r.period)?.amp ?? 0) - 3;
          const fill = on ? MAGENTA : (r.genuine ?? 0) >= GENUINE_MIN ? 'var(--ok)' : 'var(--text-faint)';
          return (
            <g key={r.key} role="button" tabIndex={0} aria-pressed={on} aria-label={`${r.period}-bar cycle${on ? ', selected' : ''}`} onClick={() => toggle(r.period)} onKeyDown={(e) => onKey(e, r.period)} style={{ cursor: 'pointer' }}>
              <path d={`M${cx - 5},${cy - 8}L${cx + 5},${cy - 8}L${cx},${cy}Z`} fill={fill} />
              <text x={cx} y={cy - 11} fontSize={9} textAnchor="middle" fill={on ? MAGENTA : 'var(--text-dim)'}>
                {r.period}
              </text>
            </g>
          );
        })}
    </svg>
  );
}

function CycleRow({ r, a, on, toggle }: { r: FinderRow; a: FinderAnalysis; on: boolean; toggle(p: number): void }) {
  const ampTxt = a.log ? `${(r.amp * 100).toFixed(1)}%` : fmtNum(r.amp, 2);
  return (
    <tr style={on ? { background: 'color-mix(in srgb, #e040fb 10%, transparent)' } : undefined}>
      <td>
        <input type="checkbox" checked={on} onChange={() => toggle(r.period)} aria-label={`Use the ${fmtBars(r.period)}-bar cycle`} />
      </td>
      <td className="tabular-nums">{fmtLength(r.period, a.bpy)}</td>
      <td title={r.note}>
        {r.source === 'detected' ? <span>Detected peak</span> : <span>{r.name}</span>}
        {r.harmonic && <span className="text-faint"> · {r.harmonic}</span>}
      </td>
      <td className="tabular-nums text-right">{ampTxt}</td>
      <td className="tabular-nums text-right">{a.log ? (r.strength * 1e4).toFixed(2) : fmtNum(r.strength, 4)}</td>
      <td className="tabular-nums text-right" style={{ color: (r.genuine ?? 0) >= GENUINE_MIN ? 'var(--ok)' : undefined }}>
        {r.genuine === null ? '—' : pct(r.genuine)}
      </td>
      <td className="tabular-nums">{fmtDate(dateAhead(a, r.nextLow))}</td>
      <td className="tabular-nums">{fmtDate(dateAhead(a, r.nextHigh))}</td>
    </tr>
  );
}

export function CycleFinderPanel() {
  const { pane } = useActive();
  const addStudy = useWorkspace((s) => s.addStudy);
  const updateStudy = useWorkspace((s) => s.updateStudy);
  const [limit, setLimit] = useState<(typeof HISTORY)[number]>(3000);
  const [log, setLog] = useState(true);
  const [minPeriod, setMinPeriod] = useState(10);
  const [maxPeriod, setMaxPeriod] = useState(0);
  const [testPct, setTestPct] = useState(20);
  const [maxCycles, setMaxCycles] = useState(3);
  const [selected, setSelected] = useState<number[]>([]);
  const [combos, setCombos] = useState<{ from: number[]; res: ComboResult[] } | null>(null);

  const bars = useQuery({
    queryKey: ['cycle-finder', pane.symbol, pane.interval, limit],
    queryFn: () => getBarsSourced(pane.symbol, pane.interval, limit, 600_000),
    staleTime: 600_000,
    retry: 0,
  });
  const a = useMemo(() => (bars.data ? analyseCycles(bars.data.bars, { log, minPeriod, maxPeriod, testPct }) : null), [bars.data, log, minPeriod, maxPeriod, testPct]);
  const report = useMemo(() => (a && selected.length ? compositeReport(a, selected) : null), [a, selected]);

  const toggle = (p: number) => {
    setSelected((s) => (s.includes(p) ? s.filter((q) => q !== p) : [...s, p].sort((x, y) => x - y)));
  };
  const search = () => {
    if (!a) return;
    const from = selected.length >= 2 ? selected : defaultCandidates(a);
    setCombos({ from, res: from.length ? findCombos(a, from, Math.min(maxCycles, from.length)) : [] });
  };
  const draw = (withTest: boolean) => {
    if (!a || !selected.length) return;
    const cfg = { periods: selected.map(fmtBars).join(', '), logPrice: log, trendCutoff: a.cutoff, testBars: withTest ? a.test : 0, window: 0 };
    const existing = pane.studies.find((s) => s.id === 'cycle-composite');
    if (existing) updateStudy(pane.id, existing.uid, { cfg: { ...existing.cfg, ...cfg }, visible: true });
    else addStudy(pane.id, 'cycle-composite', cfg);
  };

  const unit = pane.interval === '1W' ? 'weekly' : pane.interval === '1M' ? 'monthly' : pane.interval === '1D' ? 'daily' : pane.interval;
  return (
    <div className="panel-body flex flex-col gap-3 overflow-auto">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <span className="section-title">
            {pane.symbol} · {unit}
          </span>
          <span className="text-[11px] text-faint">{a ? `${a.n} bars · ${fmtDate(a.lastT - (a.n - 1) * a.msPerBar)} → ${fmtDate(a.lastT)}` : bars.isLoading ? 'Loading bars…' : ''}</span>
        </div>
        <Field label="History">
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value) as (typeof HISTORY)[number])}>
            {HISTORY.map((h) => (
              <option key={h} value={h}>
                {h} bars
              </option>
            ))}
          </select>
        </Field>
        <NumBox label="Shortest" value={minPeriod} onChange={setMinPeriod} min={4} max={500} />
        <NumBox label="Longest" value={maxPeriod} onChange={setMaxPeriod} min={0} max={5000} hint="0 = bars ÷ 3" />
        <NumBox label="Test %" value={testPct} onChange={setTestPct} min={0} max={50} hint="held out" />
        <NumBox label="Max cycles" value={maxCycles} onChange={setMaxCycles} min={1} max={4} />
        <label className="flex items-center gap-1.5 pb-1 text-[12px]">
          <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} /> Log prices
        </label>
      </div>

      {bars.isError && <div style={{ color: 'var(--danger)' }}>Could not load bars for {pane.symbol}.</div>}
      {bars.data && !a && <div className="text-faint">Not enough bars to scan: try more history or a shorter shortest cycle.</div>}

      {a && (
        <>
          <section>
            <div className="section-title">Spectrum</div>
            <Spectrum a={a} selected={selected} toggle={toggle} />
            <div className="text-[11px] text-faint">
              Triangles mark peaks: green passes the Bartels test (≥ {GENUINE_MIN}% genuine), magenta is selected. Dashed lines are commonly cited cycles. Click a peak or tick a row to
              build a composite.
            </div>
          </section>

          <section className="rounded-md border p-2" style={{ borderColor: MAGENTA }}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="section-title" style={{ color: MAGENTA }}>
                Composite {selected.length ? selected.map(fmtBars).join(' · ') : '(pick cycles below)'}
              </span>
              <span className="grow" />
              <button className="btn" onClick={search} title="Rank combinations of the selected cycles (or the strongest genuine peaks) by BIC on the fit bars">
                Find best combination
              </button>
              <button className="btn" disabled={!selected.length} onClick={() => draw(true)} title="Draw the composite fitted on all but the test bars, then projected through them">
                Draw with test
              </button>
              <button className="btn btn-primary" disabled={!selected.length} onClick={() => draw(false)}>
                Draw on chart
              </button>
              {selected.length > 0 && (
                <button className="btn btn-ghost" onClick={() => setSelected([])}>
                  Clear
                </button>
              )}
            </div>
            {report && (
              <div className="mt-2 grid gap-x-6 gap-y-1 text-[12px]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                <div>
                  Fit r² <b className="tabular-nums">{report.r2.toFixed(2)}</b> <span className="text-faint">(hindsight, all bars)</span>
                </div>
                <div>
                  Test r <b className="tabular-nums">{Number.isFinite(report.testR) ? report.testR.toFixed(2) : '—'}</b>{' '}
                  <span className="text-faint">
                    on the last {a.test} bars; beats {pct(report.beats)} of random-phase cycles
                  </span>
                </div>
                <div>
                  Next lows: <span className="tabular-nums">{report.lows.map((h) => fmtDate(dateAhead(a, h))).join(', ') || '—'}</span>
                </div>
                <div>
                  Next highs: <span className="tabular-nums">{report.highs.map((h) => fmtDate(dateAhead(a, h))).join(', ') || '—'}</span>
                </div>
              </div>
            )}
            {report && Number.isFinite(report.beats) && report.beats < 90 && (
              <div className="mt-1 text-[11px]" style={{ color: 'var(--warn)' }}>
                This combination did not project the held-out bars better than chance: treat its future turns as a guess.
              </div>
            )}
            {combos && (
              <div className="mt-2">
                <div className="text-[11px] text-faint">
                  Searched {combos.from.map(fmtBars).join(', ')}, up to {Math.min(maxCycles, combos.from.length)} at a time. Ranked by BIC on the fit bars only; the test column is out of sample.
                </div>
                {combos.res.length === 0 ? (
                  <div className="text-faint">No genuine peaks to search: tick two or more cycles first.</div>
                ) : (
                  <table className="table mt-1">
                    <thead>
                      <tr>
                        <th>Cycles</th>
                        <th className="text-right">Fit r²</th>
                        <th className="text-right">Test r</th>
                        <th className="text-right">Beats random</th>
                        <th className="text-right">BIC</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combos.res.map((c) => (
                        <tr key={c.periods.join('-')} tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setSelected([...c.periods].sort((x, y) => x - y))} onKeyDown={(e) => e.key === 'Enter' && setSelected([...c.periods].sort((x, y) => x - y))} title="Use this combination">
                          <td className="tabular-nums">{[...c.periods].sort((x, y) => x - y).map(fmtBars).join(' · ')}</td>
                          <td className="tabular-nums text-right">{c.r2.toFixed(2)}</td>
                          <td className="tabular-nums text-right">{Number.isFinite(c.testR) ? c.testR.toFixed(2) : '—'}</td>
                          <td className="tabular-nums text-right" style={{ color: c.beats >= 95 ? 'var(--ok)' : undefined }}>
                            {pct(c.beats)}
                          </td>
                          <td className="tabular-nums text-right">{c.bic.toFixed(0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>

          <section>
            <div className="section-title">Cycles</div>
            <table className="table">
              <thead>
                <tr>
                  <th aria-label="Use" />
                  <th>Length</th>
                  <th>Source</th>
                  <th className="text-right">Amplitude</th>
                  <th className="text-right" title="Amplitude per bar of length (FSC ranking)">
                    Strength
                  </th>
                  <th className="text-right" title="Bartels test: share of a genuine, repeating cycle">
                    Genuine
                  </th>
                  <th>Next low</th>
                  <th>Next high</th>
                </tr>
              </thead>
              <tbody>
                {a.rows.map((r) => (
                  <CycleRow key={r.key} r={r} a={a} on={selected.includes(r.period)} toggle={toggle} />
                ))}
              </tbody>
            </table>
            <div className="mt-1 text-[11px] text-faint">
              Each row is fitted on its own. Dates count bars ahead at the recent bar spacing. A fit to the past is not a forecast: trust a composite only when its test r is high and it beats
              random phases. The chart study refits on the bars the chart has loaded, so its phases can differ slightly.
            </div>
          </section>
        </>
      )}
    </div>
  );
}
