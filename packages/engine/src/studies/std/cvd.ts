import { z } from 'zod';
import { extInit, extPush, extValue, smaInit, smaPush, type Extreme, type Sma } from '../../core/rolling';
import { choice, defineStudy, int } from '../../core/params';
import { periodKey } from '../../core/time';
import type { Color } from '../../core/types';

/**
 * Cumulative Volume Delta from exchange taker flow. Each bar's delta is the base-asset volume bought by aggressive
 * (taker) buyers minus the volume sold by aggressive sellers, loaded by the chart as aux (`spotDelta` from Binance spot
 * klines, `perpDelta` from OKX perpetual-swap taker volume; see packages/data/positioning.ts). The engine never infers
 * delta from price or total volume: without aux the pane stays empty. Rules: docs/INDICATORS.md §9.1.
 */

const schema = z.object({
  display: choice(['cvd', 'delta'] as const, 'cvd', {
    title: 'Display',
    description: 'cvd: running total of the taker delta. delta: each bar’s own buy − sell volume.',
  }),
  anchor: choice(['none', 'day', 'week', 'month'] as const, 'none', {
    title: 'Reset every',
    description: 'Start the running total again at each UTC day, week or month. none: one total over the whole chart.',
  }),
  maLength: int(0, 0, 500, { title: 'CVD MA (0 = off)' }),
  divLength: int(20, 0, 500, {
    title: 'Divergence lookback (0 = off)',
    description: 'Signal when the close reaches its highest (lowest) of this many prior bars but the CVD does not.',
  }),
});

interface CvdState {
  cvd: number;
  key: number;
  ma: Sma;
  /** prior-window extremes of close and CVD, over bars that had a delta */
  cHi: Extreme;
  cLo: Extreme;
  dHi: Extreme;
  dLo: Extreme;
  /** bars pushed into the windows since the last reset */
  seen: number;
  wasBear: boolean;
  wasBull: boolean;
}

const fresh = (len: number) => ({
  cHi: extInit(len, true),
  cLo: extInit(len, false),
  dHi: extInit(len, true),
  dLo: extInit(len, false),
  seen: 0,
  wasBear: false,
  wasBull: false,
});

function makeCvd(spec: { id: string; name: string; shortName: string; aux: 'spotDelta' | 'perpDelta'; sig: string; color: Color; description: string }) {
  const bear = `${spec.sig}_BEAR_DIV`;
  const bull = `${spec.sig}_BULL_DIV`;
  return defineStudy(schema, {
    id: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    version: '1.0.0',
    category: 'Volume',
    description: spec.description,
    overlay: false,
    needsAux: () => [spec.aux],
    outputs: (cfg) =>
      cfg.display === 'delta'
        ? [
            { kind: 'histogram', id: 'delta', title: 'Taker delta', color: 'bull', negColor: 'bear' },
            { kind: 'hline', id: 'zero', title: 'Zero', value: 0, color: 'muted' },
          ]
        : [
            { kind: 'line', id: 'cvd', title: 'CVD', color: spec.color, width: 2 },
            { kind: 'line', id: 'ma', title: 'CVD MA', color: '#ff9800' },
            { kind: 'hline', id: 'zero', title: 'Zero', value: 0, color: 'muted', style: 'dashed' },
          ],
    signals: [
      { id: bear, dir: 'bear', description: 'Close at its highest of the lookback while the CVD is below its own high (buying not confirming)' },
      { id: bull, dir: 'bull', description: 'Close at its lowest of the lookback while the CVD is above its own low (selling not confirming)' },
    ],
    init: (cfg): CvdState => ({
      cvd: 0,
      key: NaN,
      ma: smaInit(Math.max(1, cfg.maLength)),
      ...fresh(Math.max(1, cfg.divLength)),
    }),
    update(cfg, s, x, w) {
      const i = w.i;
      if (cfg.anchor !== 'none') {
        const k = periodKey(x.t[i], cfg.anchor);
        if (k !== s.key) {
          s.key = k;
          s.cvd = 0;
          s.ma = smaInit(Math.max(1, cfg.maLength));
          Object.assign(s, fresh(Math.max(1, cfg.divLength)));
        }
      }
      const d = x.aux[spec.aux]?.[i];
      if (d === undefined || !Number.isFinite(d)) return;
      s.cvd += d;
      if (cfg.display === 'delta') w.line(0, d);
      else {
        w.line(0, s.cvd);
        if (cfg.maLength > 0) w.line(1, smaPush(s.ma, s.cvd));
      }
      if (cfg.divLength <= 0) return;
      const c = x.c[i];
      let isBear = false;
      let isBull = false;
      if (s.seen >= cfg.divLength) {
        isBear = c >= extValue(s.cHi) && s.cvd < extValue(s.dHi);
        isBull = c <= extValue(s.cLo) && s.cvd > extValue(s.dLo);
        if (isBear && !s.wasBear) w.signal(bear, 'bear', c);
        if (isBull && !s.wasBull) w.signal(bull, 'bull', c);
      }
      s.wasBear = isBear;
      s.wasBull = isBull;
      extPush(s.cHi, c);
      extPush(s.cLo, c);
      extPush(s.dHi, s.cvd);
      extPush(s.dLo, s.cvd);
      s.seen++;
    },
  });
}

export const spotCvd = makeCvd({
  id: 'spot-cvd',
  name: 'Spot CVD',
  shortName: 'Spot CVD',
  aux: 'spotDelta',
  sig: 'SPOT_CVD',
  color: '#26a69a',
  description:
    'Cumulative volume delta on the spot market: aggressive (taker) buying minus selling, in base units. Free feed from Binance spot taker volume; crypto only.',
});

export const perpCvd = makeCvd({
  id: 'perp-cvd',
  name: 'Perp CVD',
  shortName: 'Perp CVD',
  aux: 'perpDelta',
  sig: 'PERP_CVD',
  color: '#7e57c2',
  description:
    'Cumulative volume delta on perpetual futures: aggressive (taker) buying minus selling, in base units. Free feed from OKX swap taker volume; crypto only.',
});
