import { resolveConfig } from '../core/params';
import { computeStudies } from '../core/runner';
import type { Bar, StudyStatus } from '../core/types';
import { getStudy } from '../registry';
import { type RuleSet, evaluateRules, intervalMs, ruleIntervals } from './rules';
import { templateById } from './templates';

export interface ScanStudy {
  id: string;
  cfg?: Record<string, unknown>;
}

export interface ScanRow {
  symbol: string;
  last: number;
  changePct: number;
  bars: number;
  statuses: Record<string, StudyStatus | null>;
  /** `study` is 'rules' for a combined-rules entry and 'template' for an exhaustion-template entry (then `template` names it) */
  signals: { id: string; study: string; dir: string; barsAgo: number; price?: number; template?: string }[];
  error?: string;
}

/** Combined rules for a scan: entries that fired within the lookback are listed as `RULE_LONG_ENTRY` / `RULE_SHORT_ENTRY`. */
export interface ScanRules {
  rules: RuleSet;
  /** the interval of `bars` */
  interval: string;
  /** closed bars of every higher timeframe the rules read (see `ruleIntervals`) */
  aux?: Record<string, readonly Bar[]>;
}

/**
 * Several exhaustion templates in one scan (the screener's "Run all templates"): each template's entries that fired within
 * the lookback are listed with `study: 'template'` and `template: <id>`, so one bar fetch serves every template.
 */
export interface ScanTemplates {
  ids: string[];
  /** the interval of `bars` */
  interval: string;
  /** closed bars of every higher timeframe the templates read (see `templateIntervals`) */
  aux?: Record<string, readonly Bar[]>;
}

/** Higher timeframes the given templates read on top of `interval`, deduplicated. Unknown ids are skipped. */
export function templateIntervals(ids: readonly string[], interval: string): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const t = templateById(id);
    if (t) for (const iv of ruleIntervals(t.rules, interval)) out.add(iv);
  }
  return [...out];
}

/** Run studies over one symbol's bars and summarize — identical in the browser worker and on the server. */
export function scanBars(symbol: string, bars: readonly Bar[], studies: ScanStudy[], opts: { lookback?: number; signals?: string[]; rules?: ScanRules; templates?: ScanTemplates } = {}): ScanRow {
  const lookback = opts.lookback ?? 10;
  const reqs = studies
    .map((s) => {
      const def = getStudy(s.id);
      return def ? { def, cfg: resolveConfig(def, s.cfg ?? {}), key: s.id } : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const n = bars.length;
  const row: ScanRow = {
    symbol,
    last: n ? bars[n - 1].c : NaN,
    changePct: n > 1 ? (100 * (bars[n - 1].c - bars[n - 2].c)) / bars[n - 2].c : NaN,
    bars: n,
    statuses: {},
    signals: [],
  };
  if (!n) return row;
  const results = computeStudies(reqs, bars);
  const want = opts.signals?.length ? new Set(opts.signals) : null;
  for (const r of results) {
    row.statuses[r.id] = r.status;
    for (const s of r.signals) {
      const ago = n - 1 - s.i;
      if (ago > lookback) continue;
      if (want && !want.has(s.id)) continue;
      row.signals.push({ id: s.id, study: r.id, dir: s.dir, barsAgo: ago, price: s.price });
    }
  }
  if (opts.rules) {
    const r = opts.rules;
    const aux = Object.fromEntries(Object.entries(r.aux ?? {}).map(([iv, b]) => [iv, { bars: b, intervalMs: intervalMs(iv) }]));
    const ev = evaluateRules({ bars, intervalMs: intervalMs(r.interval) }, r.rules, aux, r.interval);
    for (const e of ev.entries) {
      const ago = n - 1 - e.i;
      if (ago <= lookback) row.signals.push({ id: e.id, study: 'rules', dir: e.dir, barsAgo: ago, price: bars[e.i].c });
    }
  }
  if (opts.templates) {
    const tp = opts.templates;
    const aux = Object.fromEntries(Object.entries(tp.aux ?? {}).map(([iv, b]) => [iv, { bars: b, intervalMs: intervalMs(iv) }]));
    for (const id of tp.ids) {
      const t = templateById(id);
      if (!t) continue;
      const ev = evaluateRules({ bars, intervalMs: intervalMs(tp.interval) }, t.rules, aux, tp.interval);
      for (const e of ev.entries) {
        const ago = n - 1 - e.i;
        if (ago <= lookback) row.signals.push({ id: e.id, study: 'template', template: t.id, dir: e.dir, barsAgo: ago, price: bars[e.i].c });
      }
    }
  }
  row.signals.sort((a, b) => a.barsAgo - b.barsAgo);
  return row;
}
