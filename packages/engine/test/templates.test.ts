import { describe, expect, it } from 'vitest';
import { type AlertSpec, type Bar, EXHAUSTION_TEMPLATES, type RuleCondition, evaluateAlert, evaluateRules, getStudy, intervalMs, ruleIntervals, scanBars, templateById, templateIntervals } from '../src';
import { randomWalk } from './helpers';

const DAY = 86_400_000;
/** Weekly bars from 7 consecutive daily bars (t = first day). */
function weekly(d: readonly Bar[]): Bar[] {
  const out: Bar[] = [];
  for (let k = 0; k + 7 <= d.length; k += 7) {
    const w = d.slice(k, k + 7);
    out.push({ t: w[0].t, o: w[0].o, h: Math.max(...w.map((b) => b.h)), l: Math.min(...w.map((b) => b.l)), c: w[6].c, v: w.reduce((a, b) => a + b.v, 0) });
  }
  return out;
}
const bars = randomWalk(3000, 11);
const wk = weekly(bars);
const auxFor = (t: (typeof EXHAUSTION_TEMPLATES)[number], w = wk) => Object.fromEntries(ruleIntervals(t.rules, t.interval).map((iv) => [iv, { bars: w, intervalMs: intervalMs(iv) }]));
const entriesOf = (t: (typeof EXHAUSTION_TEMPLATES)[number]) => evaluateRules({ bars, intervalMs: DAY }, t.rules, auxFor(t), t.interval).entries;
const alertOf = (t: (typeof EXHAUSTION_TEMPLATES)[number]): AlertSpec => ({
  id: 'a',
  name: t.name,
  symbol: 'SIM',
  interval: t.interval,
  condition: { kind: 'rules', label: t.name, template: t.id, side: t.side, rules: t.rules },
  mode: 'every_bar',
  timing: 'close',
  channels: { app: true, browser: false },
  enabled: true,
  createdAt: 0,
});

describe('exhaustion templates', () => {
  it('have unique ids and refer only to studies, signals and outputs that exist', () => {
    expect(new Set(EXHAUSTION_TEMPLATES.map((t) => t.id)).size).toBe(EXHAUSTION_TEMPLATES.length);
    for (const t of EXHAUSTION_TEMPLATES) {
      expect(templateById(t.id)).toBe(t);
      // a long template only enters long, a short one only short; neither carries exits (screens and alerts read entries)
      expect(!!t.rules.longEntry).toBe(t.side === 'long');
      expect(!!t.rules.shortEntry).toBe(t.side === 'short');
      expect(t.rules.longExit ?? t.rules.shortExit).toBeUndefined();
      const conds: RuleCondition[] = [...(t.rules.longEntry?.conditions ?? []), ...(t.rules.shortEntry?.conditions ?? [])];
      for (const c of conds)
        if (c.kind === 'signal') {
          const def = getStudy(c.study);
          expect(def, c.study).toBeDefined();
          // flips are emitted only when the study is asked to; every other signal is in the study's list
          expect(def!.signals?.some((s) => s.id === c.signal), `${c.study} ${c.signal}`).toBe(true);
        }
    }
  });

  it('evaluate on daily bars (with weekly bars where a template reads them) and fire on synthetic data', () => {
    for (const t of EXHAUSTION_TEMPLATES) {
      const e = entriesOf(t);
      for (const x of e) expect(x.id).toBe(t.side === 'long' ? 'RULE_LONG_ENTRY' : 'RULE_SHORT_ENTRY');
    }
    // the plain daily templates fire somewhere on 3000 random-walk bars (the weekly ones may not on synthetic data)
    expect(entriesOf(templateById('buy-combo13')!).length).toBeGreaterThan(0);
    expect(entriesOf(templateById('buy-seq13')!).length).toBeGreaterThan(0);
  });

  it('screen rows list exactly the rule entries inside the lookback', () => {
    for (const t of EXHAUSTION_TEMPLATES) {
      const e = entriesOf(t);
      // end the series just after an entry (or anywhere) so the lookback window has something to find
      const end = e.length ? Math.min(bars.length, e[e.length - 1].i + 3) : bars.length;
      const view = bars.slice(0, end);
      const wview = wk.filter((w) => w.t + 7 * DAY <= view[view.length - 1].t + DAY);
      const aux = Object.fromEntries(ruleIntervals(t.rules, t.interval).map((iv) => [iv, wview]));
      const row = scanBars('SIM', view, [{ id: 'td-sequential' }], { lookback: t.lookback, rules: { rules: t.rules, interval: t.interval, aux } });
      const want = evaluateRules({ bars: view, intervalMs: DAY }, t.rules, Object.fromEntries(Object.entries(aux).map(([iv, b]) => [iv, { bars: b, intervalMs: intervalMs(iv) }])), t.interval)
        .entries.filter((x) => view.length - 1 - x.i <= t.lookback)
        .map((x) => view.length - 1 - x.i)
        .sort((a, b) => a - b);
      expect(row.signals.filter((s) => s.study === 'rules').map((s) => s.barsAgo)).toEqual(want);
      if (e.length) expect(want.length).toBeGreaterThan(0);
    }
  });

  it('one scan with every template lists the same entries as one scan per template, tagged by template', () => {
    const ids = EXHAUSTION_TEMPLATES.map((t) => t.id);
    expect(templateIntervals(ids, '1D')).toEqual(['1W']);
    expect(templateIntervals(['nope', 'buy-seq13'], '1D')).toEqual([]);
    const lookback = 400;
    const view = bars.slice(0, 2500);
    const wview = wk.filter((w) => w.t + 7 * DAY <= view[view.length - 1].t + DAY);
    const all = scanBars('SIM', view, [], { lookback, templates: { ids: [...ids, 'nope'], interval: '1D', aux: { '1W': wview } } });
    expect(all.signals.every((s) => s.study === 'template' && ids.includes(s.template!))).toBe(true);
    let total = 0;
    for (const t of EXHAUSTION_TEMPLATES) {
      const one = scanBars('SIM', view, [], { lookback, rules: { rules: t.rules, interval: t.interval, aux: { '1W': wview } } });
      const want = one.signals.filter((s) => s.study === 'rules').map((s) => [s.id, s.barsAgo]);
      expect(all.signals.filter((s) => s.template === t.id).map((s) => [s.id, s.barsAgo]), t.id).toEqual(want);
      total += want.length;
    }
    expect(total).toBeGreaterThan(0);
    // sorted newest first across templates
    const ago = all.signals.map((s) => s.barsAgo);
    expect(ago).toEqual(ago.slice().sort((a, b) => a - b));
  });

  it('a rules alert fires on the last bar exactly when the rules enter there, and never reads later bars', () => {
    const t = templateById('buy-combo13')!;
    const full = new Set(entriesOf(t).map((e) => e.i));
    expect(full.size).toBeGreaterThan(0);
    let fired = 0;
    // walk the series bar by bar as a live alert would see it: the decision at bar i uses bars 0..i only
    for (let i = 400; i < bars.length; i++) {
      const hit = evaluateAlert(alertOf(t), bars.slice(0, i + 1));
      expect(hit?.fired, `bar ${i}`).toBe(full.has(i));
      if (hit?.fired) {
        fired++;
        expect(hit.message).toBe(t.name);
      }
    }
    expect(fired).toBe([...full].filter((i) => i >= 400).length);
    // ~2,600 full alert evaluations: about 5 s alone, more when the whole suite runs in parallel
  }, 30_000);

  it('a weekly-reading rules alert uses the higher-timeframe bars it is given', () => {
    const t = templateById('sell-weekly-seq13-daily-combo13')!;
    const want = new Set(entriesOf(t).map((e) => e.i));
    const last = bars.length - 1;
    const hit = evaluateAlert(alertOf(t), bars, { ruleAux: { '1W': wk } });
    expect(hit?.fired).toBe(want.has(last));
    // without its weekly bars the alert reports the missing data instead of guessing
    expect(() => evaluateAlert(alertOf(t), bars)).toThrow(/1W/);
  });
});
