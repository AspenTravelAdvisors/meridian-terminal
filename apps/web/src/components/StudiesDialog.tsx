import { type AnyStudyDef, CATEGORIES, type Category, type JsonSchema, STUDIES, type StudyResult, defaultsOf, getStudy, inputsSchema, resolveConfig } from '@meridian/engine';
import { type SignalPalette, palette, resolveColor } from '@meridian/ui';
import { AlertTriangle, RotateCcw, Search, Star } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FONT_SIZES, PATH_WIDTH, type StyleElement, WIDTHS, shown, styleElements } from '../chart/styleElements';
import { useIsMobile } from '../lib/useMedia';
import { DEMARK_STACK, STACK_NAME } from '../state/stack';
import { activePane, newStudy, stackStudies, useLayouts, useScripts, useSettings, useStudyDefaults, useUi, useWorkspace } from '../state/store';
import type { OutputStyle, StudyInstanceCfg, TfBucket } from '../state/types';
import { Field, Modal, Switch, TabPanel, Tabs } from './ui';

const CAT_LABEL: Record<Category | 'Favorites' | 'Templates' | 'Scripts', string> = {
  Favorites: '★ Favorites',
  DeMark: 'DeMark-style',
  Meridian: 'Meridian composites',
  Cycles: 'Cycles (FSC method)',
  Ichimoku: 'Ichimoku',
  Trend: 'Trend',
  Momentum: 'Momentum',
  Volatility: 'Volatility',
  Volume: 'Volume',
  Fundamentals: 'Fundamentals',
  Custom: 'Custom',
  Templates: 'Templates',
  Scripts: 'My scripts',
};

export function StudiesDialog() {
  const open = useUi((s) => s.studiesOpen);
  const close = () => useUi.getState().set({ studiesOpen: false });
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'Favorites' | 'Templates' | 'Scripts'>('DeMark');
  const favs = useStudyDefaults((s) => s.favorites);
  const toggleFav = useStudyDefaults((s) => s.toggleFavorite);
  const templates = useLayouts((s) => s.templates);
  const scripts = useScripts((s) => s.scripts);
  const mobile = useIsMobile(); // on a phone, focusing search on open would cover the list with the keyboard
  const paneStudies = useWorkspace((s) => (s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0])?.studies);
  // how many of each study the active chart already has, so a second tap is never a silent duplicate
  const onChart = useMemo(() => {
    const n = new Map<string, number>();
    for (const st of paneStudies ?? []) n.set(st.id, (n.get(st.id) ?? 0) + 1);
    return n;
  }, [paneStudies]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) return STUDIES.filter((d) => `${d.name} ${d.shortName} ${d.description} ${d.id}`.toLowerCase().includes(s));
    if (cat === 'Favorites') return STUDIES.filter((d) => favs.includes(d.id));
    return STUDIES.filter((d) => d.category === cat);
  }, [q, cat, favs]);

  const add = (d: AnyStudyDef) => {
    const p = activePane();
    useWorkspace.getState().addStudy(p.id, d.id);
    useUi.getState().toast({ title: `Added ${d.name}`, tone: 'ok' });
  };

  return (
    <Modal open={open} onOpenChange={(o) => !o && close()} title="Indicators & studies" width={820} description="Search and add studies to the active chart">
      <div className="flex h-[60vh] min-h-80 mobile:h-full mobile:min-h-0 mobile:flex-col">
        <aside className="w-48 shrink-0 border-r border-border p-2 mobile:flex mobile:w-full mobile:gap-1 mobile:overflow-x-auto mobile:border-r-0 mobile:border-b">
          {(['Favorites', ...CATEGORIES.filter((c) => c !== 'Custom'), 'Scripts', 'Templates'] as const).map((c) => (
            <button key={c} className="btn-ghost w-full justify-start mobile:w-auto mobile:shrink-0" data-active={!q && cat === c} onClick={() => (setCat(c), setQ(''))}>
              {CAT_LABEL[c]}
              <span className="ml-auto text-[10px] text-faint">{c === 'Favorites' ? favs.length : c === 'Templates' ? templates.length + 1 : c === 'Scripts' ? scripts.length : STUDIES.filter((d) => d.category === c).length}</span>
            </button>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="size-4 text-dim" />
            <input autoFocus={!mobile} className="h-7 flex-1 bg-transparent outline-none placeholder:text-faint" placeholder="Search studies…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search studies" />
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {!q && cat === 'Templates' ? (
              <TemplatesList close={close} />
            ) : !q && cat === 'Scripts' ? (
              <ul>
                {scripts.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 border-b border-border/50 px-3 py-2 hover:bg-raised/60">
                    <button className="flex-1 text-left font-medium" onClick={() => {
                      const p = activePane();
                      const st = newStudy('script');
                      st.scriptId = s.id;
                      useWorkspace.getState().updatePane(p.id, { studies: [...p.studies, st] });
                      close();
                    }}>{s.name}</button>
                    <span className="text-[11px] text-faint">Meridian Script</span>
                  </li>
                ))}
                {!scripts.length && <li className="p-6 text-center text-dim">No saved scripts yet — write one in the Script Editor panel.</li>}
              </ul>
            ) : (
              <ul>
                {list.map((d) => (
                  <li key={d.id} className="group flex items-start gap-2 border-b border-border/50 px-3 py-2 hover:bg-raised/60">
                    <button className="mt-0.5 text-faint hover:text-warn" aria-label={favs.includes(d.id) ? 'Remove favorite' : 'Add favorite'} onClick={() => toggleFav(d.id)}>
                      <Star className={`size-3.5 ${favs.includes(d.id) ? 'fill-warn text-warn' : ''}`} />
                    </button>
                    <button className="min-w-0 flex-1 text-left" onClick={() => add(d)}>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{d.name}</span>
                        <span className="text-[10px] text-faint">{d.overlay ? 'overlay' : 'pane'}</span>
                        {onChart.has(d.id) && <span className="chip bg-accent/15 text-accent" title="Already on the active chart — remove copies from the chart legend or the Object Tree">on chart{onChart.get(d.id)! > 1 ? ` ×${onChart.get(d.id)}` : ''}</span>}
                        {d.verify?.length ? <span className="chip bg-warn/15 text-warn" title="Has ⚠ VERIFY parameters — see docs/VERIFY_LOG.md">⚠ verify</span> : null}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-dim">{d.description}</div>
                    </button>
                    <button className="btn opacity-0 group-hover:opacity-100" onClick={() => add(d)}>Add</button>
                  </li>
                ))}
                {!list.length && <li className="p-6 text-center text-dim">No studies match “{q}”.</li>}
              </ul>
            )}
          </div>
          <div className="border-t border-border px-3 py-1.5 text-[10px] text-faint">
            “DeMark-style” studies are independent implementations from documented rules; TD Sequential® and related names are trademarks of DeMark Analytics.
          </div>
        </div>
      </div>
    </Modal>
  );
}

function TemplatesList({ close }: { close(): void }) {
  const { templates, saveTemplate, removeTemplate } = useLayouts();
  const pane = useWorkspace((s) => s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0]);
  return (
    <div className="p-3">
      <button
        className="btn mb-3"
        onClick={() => {
          const name = prompt('Template name', `${pane.studies.length} studies`);
          if (name) saveTemplate(name, pane.studies);
        }}
      >
        Save active chart’s studies as template
      </button>
      <ul>
        <li className="flex items-center gap-2 border-b border-border/50 py-2">
          <span className="flex-1 font-medium">{STACK_NAME} <span className="text-[10px] text-faint">built in</span></span>
          <span className="text-[11px] text-dim" title={DEMARK_STACK.map((s) => `${getStudy(s.id)?.shortName ?? s.id}: ${s.role}`).join('\n')}>
            {DEMARK_STACK.map((s) => getStudy(s.id)?.shortName ?? s.id).join(', ')}
          </span>
          <button
            className="btn"
            onClick={() => {
              useWorkspace.getState().updatePane(pane.id, { studies: stackStudies() });
              close();
            }}
          >
            Apply
          </button>
        </li>
        {templates.map((t) => (
          <li key={t.id} className="flex items-center gap-2 border-b border-border/50 py-2">
            <span className="flex-1 font-medium">{t.name}</span>
            <span className="text-[11px] text-dim">{t.studies.map((s) => getStudy(s.id)?.shortName ?? s.id).join(', ')}</span>
            <button
              className="btn"
              onClick={() => {
                useWorkspace.getState().updatePane(pane.id, { studies: t.studies.map((s) => ({ ...s, uid: `s${Math.random().toString(36).slice(2, 9)}` })) });
                close();
              }}
            >
              Apply
            </button>
            <button className="btn-ghost" onClick={() => removeTemplate(t.id)}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Study settings: Inputs (generated from the Zod schema) / Style / Visibility ──
const BUCKETS: TfBucket[] = ['minutes', 'hours', 'days', 'weeks', 'months'];

export function StudySettingsDialog() {
  const target = useUi((s) => s.studySettings);
  const pane = useWorkspace((s) => s.panes.find((p) => p.id === target?.paneId));
  const study = pane?.studies.find((s) => s.uid === target?.uid);
  const def = study ? getStudy(study.id) : undefined;
  const close = () => useUi.getState().set({ studySettings: null });
  const [tab, setTab] = useState('inputs');
  const [draft, setDraft] = useState<StudyInstanceCfg | null>(null);
  // the study's latest drawing on the chart, so the Style tab lists what it actually draws
  const result = useUi((s) => (target ? s.runtime[target.paneId]?.results.find((r) => r.id === target.uid) : undefined));
  const cur = draft && draft.uid === study?.uid ? draft : study ?? null;
  if (!target || !study || !def || !cur) return null;
  const schema = inputsSchema(def);
  const setCfg = (cfg: Record<string, unknown>) => setDraft({ ...cur, cfg });
  const apply = () => {
    useWorkspace.getState().updateStudy(target.paneId, study.uid, { cfg: resolveConfig(def, cur.cfg), style: cur.style, visibility: cur.visibility });
    setDraft(null);
    close();
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && (setDraft(null), close())}
      title={def.name}
      width={640}
      footer={
        <>
          <button className="btn mr-auto" onClick={() => setCfg(defaultsOf(def))} title="Reset inputs to defaults">
            <RotateCcw className="size-3.5" /> Defaults
          </button>
          <button className="btn" title="New instances of this study start with these inputs and this style" onClick={() => (useStudyDefaults.getState().setDefault(def.id, cur.cfg, cur.style), useUi.getState().toast({ title: 'Saved as default for new instances', tone: 'ok' }))}>
            Save as default
          </button>
          <button className="btn" onClick={() => (setDraft(null), close())}>Cancel</button>
          <button className="btn btn-primary" onClick={apply}>OK</button>
        </>
      }
    >
      <Tabs tabs={[{ id: 'inputs', label: 'Inputs' }, { id: 'style', label: 'Style' }, { id: 'visibility', label: 'Visibility' }]} value={tab} onChange={setTab}>
        <TabPanel value="inputs" className="p-4">
          <p className="mb-3 text-[11px] text-dim">{def.description}</p>
          {def.presets && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="label">Presets</span>
              {Object.entries(def.presets).map(([name, patch]) => (
                <button key={name} className="btn h-6" onClick={() => setCfg(resolveConfig(def, { ...defaultsOf(def), ...patch }))}>
                  {name}
                </button>
              ))}
            </div>
          )}
          <SchemaForm schema={schema} value={cur.cfg} onChange={setCfg} />
        </TabPanel>
        <TabPanel value="style" className="p-4">
          <StyleTab def={def} cfg={cur.cfg} result={result} style={cur.style} onChange={(style) => setDraft({ ...cur, style })} />
        </TabPanel>
        <TabPanel value="visibility" className="p-4">
          <p className="mb-3 text-[11px] text-dim">Show this study only on the selected timeframes.</p>
          <div className="flex flex-col gap-2">
            {BUCKETS.map((b) => (
              <Switch key={b} label={b[0].toUpperCase() + b.slice(1)} checked={cur.visibility[b] !== false} onChange={(v) => setDraft({ ...cur, visibility: { ...cur.visibility, [b]: v } })} />
            ))}
          </div>
        </TabPanel>
      </Tabs>
    </Modal>
  );
}

/** Generic form from JSON Schema (zod → toJSONSchema). Groups by `group`, nested objects become fieldsets. */
export function SchemaForm({ schema, value, onChange }: { schema: JsonSchema; value: Record<string, unknown>; onChange(v: Record<string, unknown>): void }) {
  const props = Object.entries(schema.properties ?? {});
  const groups = new Map<string, [string, JsonSchema][]>();
  for (const [k, p] of props) {
    const g = p.type === 'object' ? (p.title ?? k) : (p.group ?? 'General');
    groups.set(g, [...(groups.get(g) ?? []), [k, p]]);
  }
  return (
    <div className="flex flex-col gap-4">
      {[...groups.entries()].map(([g, fields]) => (
        <fieldset key={g} className="rounded-md border border-border p-3">
          <legend className="px-1 text-[10px] font-semibold uppercase tracking-wider text-faint">{g}</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map(([k, p]) =>
              p.type === 'object' ? (
                <div key={k} className="sm:col-span-2">
                  {p.verify && <VerifyNote note={String(p.verify)} />}
                  <SchemaForm schema={p} value={(value[k] as Record<string, unknown>) ?? {}} onChange={(v) => onChange({ ...value, [k]: v })} />
                </div>
              ) : (
                <SchemaField key={k} name={k} p={p} v={value[k]} onChange={(v) => onChange({ ...value, [k]: v })} />
              ),
            )}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function VerifyNote({ note }: { note: string }) {
  return (
    <div className="mb-2 flex items-start gap-1.5 rounded bg-warn/10 px-2 py-1 text-[11px] text-warn">
      <AlertTriangle className="mt-0.5 size-3 shrink-0" /> <span>⚠ VERIFY — {note}</span>
    </div>
  );
}

function SchemaField({ name, p, v, onChange }: { name: string; p: JsonSchema; v: unknown; onChange(v: unknown): void }) {
  const title = (
    <span className="flex items-center gap-1">
      {p.title ?? name}
      {p.verify && (
        <span className="cursor-help text-warn" title={`⚠ VERIFY — ${p.verify}`}>
          ⚠
        </span>
      )}
    </span>
  );
  const id = `f-${name}`;
  if (p.type === 'boolean')
    return (
      <div className="flex flex-col gap-1">
        <Switch id={id} checked={!!v} onChange={onChange} label={p.title ?? name} />
        {p.verify && <span className="text-[10px] text-warn">⚠ {String(p.verify)}</span>}
        {p.description && <span className="text-[10px] text-faint">{p.description}</span>}
      </div>
    );
  if (p.enum)
    return (
      <Field label={title} hint={p.description}>
        <select id={id} className="input" value={String(v)} onChange={(e) => onChange(e.target.value)}>
          {p.enum.map((o) => (
            <option key={String(o)} value={String(o)}>
              {String(o)}
            </option>
          ))}
        </select>
      </Field>
    );
  if (p.type === 'number' || p.type === 'integer')
    return (
      <Field label={title} hint={p.description}>
        <input
          id={id}
          className="input"
          type="number"
          min={p.minimum}
          max={p.maximum}
          step={p.step ?? (p.type === 'integer' ? 1 : 0.01)}
          value={Number.isFinite(v as number) ? (v as number) : ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      </Field>
    );
  return (
    <Field label={title} hint={p.description}>
      <input id={id} className="input" value={String(v ?? '')} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

const DASHES = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
] as const;
const PLOTS = [
  { value: 'line', label: 'Line' },
  { value: 'step', label: 'Step' },
  { value: 'dots', label: 'Dots' },
] as const;
const COLOR_LABELS: Partial<Record<StyleElement['kind'], [string, string]>> = {
  histogram: ['Rising colour', 'Falling colour'],
  cloud: ['Up fill', 'Down fill'],
  labels: ['Above-bar colour', 'Below-bar colour'],
};

/** `#rrggbb` for a colour input (palette colours may be #rgb, #rrggbbaa or rgb[a]()) */
export function toHex(c: string): string {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
  if (/^#[0-9a-f]{8}$/i.test(c)) return c.slice(0, 7).toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toLowerCase();
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (m) return `#${m[1].split(',').slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('')}`;
  return '#888888';
}

/** Per-element style sections (TradingView / Symbolik style): show, colour + opacity, font size, line width and style. */
function StyleTab({ def, cfg, result, style, onChange }: { def: AnyStudyDef; cfg: Record<string, unknown>; result?: StudyResult; style: Record<string, OutputStyle>; onChange(s: Record<string, OutputStyle>): void }) {
  const palName = useSettings((s) => s.palette);
  const pal = palette(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', palName);
  const els = useMemo(() => styleElements(def, cfg, result), [def, cfg, result]);
  if (!els.length) return <p className="text-dim">This study draws nothing to style yet — it only adds values to the Data Window. Sections appear here once it draws labels or lines on the chart.</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-[11px] text-dim">Each section styles one thing the study draws. Unchanged settings follow the theme palette.</p>
        <button className="btn h-6" onClick={() => onChange({})} disabled={!Object.keys(style).length} title="Back to the study's own colours and sizes">
          <RotateCcw className="size-3.5" /> Reset style
        </button>
      </div>
      {els.map((e) => (
        <StyleSection key={e.key} el={e} s={style[e.key] ?? {}} pal={pal} set={(patch) => onChange({ ...style, [e.key]: { ...style[e.key], ...patch } })} />
      ))}
    </div>
  );
}

function StyleSection({ el, s, pal, set }: { el: StyleElement; s: OutputStyle; pal: SignalPalette; set(p: OutputStyle): void }) {
  const k = el.kind;
  const id = `st-${el.key.replace(/[^a-z0-9]/gi, '-')}`;
  const [c1, c2] = COLOR_LABELS[k] ?? ['Colour', ''];
  const hasFont = k === 'text' || k === 'labels' || k === 'path';
  const hasWidth = k === 'line' || k === 'level' || k === 'segment' || k === 'path';
  const hasDash = k === 'line' || k === 'level' || k === 'segment' || k === 'hline';
  const widths = k === 'path' ? [1, PATH_WIDTH, 2, 3, 4] : WIDTHS;
  const on = shown(s, el.hiddenByDefault);
  return (
    <details open className="rounded-md border border-border">
      <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-1.5 font-medium">
        <span className="flex-1">{el.title}</span>
        <span className="flex gap-1" aria-hidden>
          <span className="size-3 rounded-sm border border-border" style={{ background: s.color ?? toHex(resolveColor(el.color, pal)) }} />
          {el.color2 && <span className="size-3 rounded-sm border border-border" style={{ background: s.color2 ?? toHex(resolveColor(el.color2, pal)) }} />}
        </span>
      </summary>
      <div className="grid grid-cols-[8rem_1fr] items-center gap-x-3 gap-y-2 border-t border-border/60 px-3 py-2">
        <label className="label" htmlFor={`${id}-show`}>Show</label>
        <Switch id={`${id}-show`} checked={on} onChange={(v) => set({ visible: v })} ariaLabel={`Show ${el.title}`} />
        <span className="label">{c1}</span>
        <ColorField value={s.color} fallback={toHex(resolveColor(el.color, pal))} onChange={(color) => set({ color })} opacity={s.opacity ?? el.opacity ?? 100} onOpacity={(opacity) => set({ opacity })} label={`${el.title} ${c1.toLowerCase()}`} />
        {el.color2 !== undefined && (
          <>
            <span className="label">{c2}</span>
            <ColorField value={s.color2} fallback={toHex(resolveColor(el.color2, pal))} onChange={(color2) => set({ color2 })} opacity={s.opacity ?? el.opacity ?? 100} label={`${el.title} ${c2.toLowerCase()}`} />
          </>
        )}
        {hasFont && (
          <>
            <label className="label" htmlFor={`${id}-font`}>Font size</label>
            <select id={`${id}-font`} className="input w-44" value={s.font ?? el.font} onChange={(e) => set({ font: Number(e.target.value) })}>
              {FONT_SIZES.map((f) => (
                <option key={f} value={f}>
                  {f}px{f === el.font ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </>
        )}
        {el.bigLabel && (
          <>
            <label className="label" htmlFor={`${id}-big`}>{el.bigLabel.title}</label>
            <Switch id={`${id}-big`} checked={!!s.bigLabel} onChange={(v) => set({ bigLabel: v })} ariaLabel={`${el.title}: ${el.bigLabel.title}`} />
          </>
        )}
        {k === 'line' && (
          <>
            <label className="label" htmlFor={`${id}-plot`}>Plot type</label>
            <select id={`${id}-plot`} className="input w-44" value={s.plot ?? 'line'} onChange={(e) => set({ plot: e.target.value as OutputStyle['plot'] })}>
              {PLOTS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </>
        )}
        {hasWidth && (
          <>
            <label className="label" htmlFor={`${id}-width`}>Line width</label>
            <select id={`${id}-width`} className="input w-44" value={s.width ?? el.width ?? 1} onChange={(e) => set({ width: Number(e.target.value) })}>
              {widths.map((w) => (
                <option key={w} value={w}>
                  {w}px
                </option>
              ))}
            </select>
          </>
        )}
        {hasDash && (
          <>
            <label className="label" htmlFor={`${id}-dash`}>Line style</label>
            <select id={`${id}-dash`} className="input w-44" value={s.dash ?? el.dash ?? ''} onChange={(e) => set({ dash: (e.target.value || undefined) as OutputStyle['dash'] })}>
              {!el.dash && <option value="">As drawn</option>}
              {DASHES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    </details>
  );
}

/** Swatch + hex field (+ opacity %), like the colour rows in TradingView's and Symbolik's study settings. */
function ColorField({ value, fallback, onChange, opacity, onOpacity, label }: { value?: string; fallback: string; onChange(c: string): void; opacity: number; onOpacity?: (o: number) => void; label: string }) {
  const hex = value ?? fallback;
  const [text, setText] = useState(hex.slice(1).toUpperCase());
  useEffect(() => setText(hex.slice(1).toUpperCase()), [hex]);
  const commit = () => {
    const t = text.trim().replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(t)) onChange(`#${t.toLowerCase()}`);
    else setText(hex.slice(1).toUpperCase());
  };
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent" value={hex} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <input className="input w-20 font-mono uppercase" value={text} maxLength={7} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} aria-label={`${label} hex`} />
      {onOpacity && (
        <span className="flex items-center gap-1">
          <input className="input w-[4.5rem] text-right" type="number" min={0} max={100} step={5} value={opacity} onChange={(e) => onOpacity(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} aria-label={`${label} opacity`} />
          <span className="text-[11px] text-dim">%</span>
        </span>
      )}
    </div>
  );
}
