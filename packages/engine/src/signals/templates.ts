import type { RuleCondition, RuleOperand, RuleSet } from './rules';

/**
 * Exhaustion templates: the signal combinations that held up in the 2026-12 study (docs/RESEARCH.md), as combined rules
 * the screener, the Signal Tester and alerts all read. Each one is plain data, so a screen, a backtest and an alert built
 * from the same template fire on exactly the same bars.
 *
 * The evidence lines summarise the study (US stocks and ETFs, daily bars, 2007–2018 to choose, 2019–2026 to check).
 * They describe history, not a forecast.
 */
export interface SignalTemplate {
  id: string;
  name: string;
  /** 'long' templates mark a likely end of a decline; 'short' templates mark a likely stall of a rally */
  side: 'long' | 'short';
  /** chart timeframe the rules were tested on */
  interval: '1D';
  /** screener default: show symbols whose rule fired within this many bars */
  lookback: number;
  /** one line on what it is and how to use it */
  description: string;
  /** one line on what the study found */
  evidence: string;
  rules: RuleSet;
}

const close: RuleOperand = { kind: 'price', field: 'c' };
const sma200: RuleOperand = { kind: 'line', study: 'sma', cfg: { length: 200 }, output: 'ma' };
const COMBO_V2 = { comboVersion: 'v2' };
const signal = (study: string, id: string, withinBars = 0, cfg?: Record<string, unknown>, interval?: string): RuleCondition => ({
  kind: 'signal',
  study,
  signal: id,
  withinBars,
  ...(cfg ? { cfg } : {}),
  ...(interval ? { interval } : {}),
});
const below200: RuleCondition = { kind: 'compare', left: close, op: '<', right: sma200 };

export const EXHAUSTION_TEMPLATES: SignalTemplate[] = [
  {
    id: 'buy-combo13',
    name: 'Buy exhaustion: Combo 13 below the 200-day',
    side: 'long',
    interval: '1D',
    lookback: 5,
    description: 'A DeMark-style Combo (version 2) buy 13 while the close is below its 200-day average: a decline that has run its course.',
    evidence: 'Most consistent signal in the study: beat random entries in 8 of 11 years (2007–18) and 8 of 8 (2019–26); +3.0% vs +1.3% after 20 days in 2019–26.',
    rules: { trigger: 'rising', longEntry: { combine: 'all', conditions: [signal('td-combo', 'COMBO_BUY_13', 0, COMBO_V2), below200] } },
  },
  {
    id: 'buy-seq13',
    name: 'Buy exhaustion: Sequential 13 below the 200-day',
    side: 'long',
    interval: '1D',
    lookback: 5,
    description: 'A DeMark-style Sequential buy countdown 13 while the close is below its 200-day average.',
    evidence: 'Beat random entries in 9 of 11 years (2007–18) and 7 of 8 (2019–26); +2.8% vs +1.3% after 20 days in 2019–26.',
    rules: { trigger: 'rising', longEntry: { combine: 'all', conditions: [signal('td-sequential', 'SEQ_BUY_CD_13'), below200] } },
  },
  {
    id: 'buy-seq-combo-agree',
    name: 'Buy exhaustion: Sequential and Combo 13 agree',
    side: 'long',
    interval: '1D',
    lookback: 5,
    description: 'Both a Sequential and a Combo buy 13 within 10 bars of each other. Rarer than either alone; the largest average edge.',
    evidence: 'Largest edge in 2007–18 (+4.2% vs +1.1% after 20 days); +3.0% vs +1.3% in 2019–26. Fewer signals, so wider error bars.',
    rules: { trigger: 'rising', longEntry: { combine: 'all', conditions: [signal('td-sequential', 'SEQ_BUY_CD_13', 10), signal('td-combo', 'COMBO_BUY_13', 10, COMBO_V2)] } },
  },
  {
    id: 'sell-weekly-combo13-daily-9',
    name: 'Sell warning: weekly Combo 13 + daily sell 9',
    side: 'short',
    interval: '1D',
    lookback: 5,
    description: 'A daily sell setup 9 within 4 weeks of a weekly Combo sell 13. Marks a rally that is likely to stall: a cue to trim or protect, not to short.',
    evidence: 'Afterwards price went roughly flat for 20 days (+0.1% in 2007–18, −0.2% in 2019–26) where a random day gained 1.3–1.5%. Beat random entries in 10 of 10 years (2007–18), 4 of 8 (2019–26).',
    rules: { trigger: 'rising', shortEntry: { combine: 'all', conditions: [signal('td-combo', 'COMBO_SELL_13', 4, COMBO_V2, '1W'), signal('td-sequential', 'SEQ_SELL_SETUP_9')] } },
  },
  {
    id: 'sell-weekly-seq13-daily-combo13',
    name: 'Sell warning: weekly Sequential 13 + daily Combo 13',
    side: 'short',
    interval: '1D',
    lookback: 5,
    description: 'A daily Combo sell 13 within 4 weeks of a weekly Sequential sell 13: exhaustion on two timeframes. A cue to trim or protect, not to short.',
    evidence: 'Price gained −0.1% (2007–18) and +0.7% (2019–26) over 20 days, where a random day gained 1.3–1.5%. Beat random entries in 10 of 10 years and 5 of 7. Daily sell 13s without the weekly one showed almost no edge.',
    rules: { trigger: 'rising', shortEntry: { combine: 'all', conditions: [signal('td-sequential', 'SEQ_SELL_CD_13', 4, undefined, '1W'), signal('td-combo', 'COMBO_SELL_13', 0, COMBO_V2)] } },
  },
];

export const templateById = (id: string): SignalTemplate | undefined => EXHAUSTION_TEMPLATES.find((t) => t.id === id);
