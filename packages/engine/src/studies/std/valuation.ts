import { z } from 'zod';
import { smaInit, smaPush } from '../../core/rolling';
import { choice, defineStudy, int } from '../../core/params';

/**
 * Valuation ratios from point-in-time SEC fundamentals (aux columns loaded by the chart from `/api/fundamentals`, see
 * packages/data/src/fundamentals.ts) and the bar's close. Fundamentals count from the close of the session after their
 * filing, so a bar never sees a report filed after it. The engine stays pure: without aux the pane stays empty.
 */

const METRICS = ['pe', 'earningsYield', 'marketCap', 'ps', 'pb'] as const;
type Metric = (typeof METRICS)[number];

const TITLE: Record<Metric, string> = {
  pe: 'P/E (TTM)',
  earningsYield: 'Earnings yield %',
  marketCap: 'Market cap (USD)',
  ps: 'Price / sales (TTM)',
  pb: 'Price / book',
};

const AUX: Record<Metric, string[]> = {
  pe: ['epsTtm'],
  earningsYield: ['epsTtm'],
  marketCap: ['sharesOut'],
  ps: ['sharesOut', 'revenueTtm'],
  pb: ['sharesOut', 'bookEquity'],
};

const pos = (v: number | undefined): v is number => Number.isFinite(v) && (v as number) > 0;

export const valuation = defineStudy(
  z.object({
    metric: choice(METRICS, 'pe', {
      title: 'Metric',
      description: 'P/E and earnings yield use trailing-twelve-month diluted EPS; P/S uses TTM revenue; P/B uses the latest stockholders’ equity.',
    }),
    avgLength: int(0, 0, 5000, { title: 'Average (bars, 0 = off)', description: 'Moving average of the plotted values, e.g. 1260 daily bars ≈ 5 years.' }),
  }),
  {
    id: 'valuation',
    name: 'Valuation (P/E, Market Cap)',
    shortName: 'Valuation',
    version: '1.0.0',
    category: 'Fundamentals',
    description:
      'P/E, earnings yield, market cap, price/sales or price/book from SEC EDGAR filings (US stocks). Each filing counts from the close of the trading day after it was filed; values are put on the chart’s split-adjusted share basis.',
    overlay: false,
    needsAux: (cfg) => AUX[cfg.metric],
    outputs: (cfg) => [
      { kind: 'line', id: 'value', title: TITLE[cfg.metric], color: '#26a69a', width: 2, ...(cfg.metric === 'marketCap' ? { format: 'compact' as const } : {}) },
      ...(cfg.avgLength > 0
        ? ([{ kind: 'line' as const, id: 'avg', title: `Average (${cfg.avgLength})`, color: 'muted' as const, style: 'dashed' as const, ...(cfg.metric === 'marketCap' ? { format: 'compact' as const } : {}) }] as const)
        : []),
    ],
    init: (cfg) => ({ avg: smaInit(Math.max(1, cfg.avgLength)) }),
    update(cfg, s, x, w) {
      const c = x.c[w.i];
      const eps = x.aux.epsTtm?.[w.i];
      const shares = x.aux.sharesOut?.[w.i];
      let v = NaN;
      switch (cfg.metric) {
        case 'pe':
          if (pos(eps)) v = c / eps;
          break;
        case 'earningsYield':
          if (Number.isFinite(eps) && c > 0) v = (100 * (eps as number)) / c;
          break;
        case 'marketCap':
          if (pos(shares)) v = c * shares;
          break;
        case 'ps': {
          const rev = x.aux.revenueTtm?.[w.i];
          if (pos(shares) && pos(rev)) v = (c * shares) / rev;
          break;
        }
        case 'pb': {
          const eq = x.aux.bookEquity?.[w.i];
          if (pos(shares) && pos(eq)) v = (c * shares) / eq;
          break;
        }
      }
      if (!Number.isFinite(v)) return;
      w.line(0, v);
      if (cfg.avgLength > 0) {
        const a = smaPush(s.avg, v);
        if (Number.isFinite(a)) w.line(1, a);
      }
    },
  },
);
