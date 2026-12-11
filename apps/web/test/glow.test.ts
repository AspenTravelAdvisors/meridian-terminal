import { defaultsOf, getStudy, type HLineOutput } from '@meridian/engine';
import { describe, expect, it } from 'vitest';
import { inZone, zoneNow } from '../src/chart/glow';

describe('extreme-zone glow', () => {
  it('counts a value at the level as in the zone, like the engine zone counts', () => {
    expect(inZone(70, 70, 'above')).toBe(true);
    expect(inZone(69.9, 70, 'above')).toBe(false);
    expect(inZone(30, 30, 'below')).toBe(true);
    expect(inZone(NaN, 30, 'below')).toBe(false);
  });

  it('glows full strength once a closed bar is in the zone', () => {
    expect(zoneNow([50, 72, 75], 70, 'above', 3)).toBe('closed');
    expect(zoneNow([50, 72, 65], 70, 'above', 3)).toBe(null);
  });

  it('glows weaker when only the forming bar is in the zone (no look-ahead)', () => {
    expect(zoneNow([50, 60, 75], 70, 'above', 2)).toBe('forming');
    expect(zoneNow([50, 72, 75], 70, 'above', 2)).toBe('closed');
    // the forming bar has already left the zone: show what the chart shows now
    expect(zoneNow([50, 72, 60], 70, 'above', 2)).toBe(null);
    expect(zoneNow([], 70, 'above', 0)).toBe(null);
  });

  it('tags overbought red (bear, above) and oversold green (bull, below) on own-pane oscillators', () => {
    for (const id of ['rsi', 'stochastic', 'stoch-rsi', 'cci', 'williams-r', 'mfi', 'td-demarker-1', 'td-demarker-2', 'td-rei', 'td-pressure']) {
      const def = getStudy(id)!;
      expect(def, id).toBeDefined();
      expect(def.overlay, id).toBe(false);
      const hl = def.outputs(defaultsOf(def)).filter((o): o is HLineOutput => o.kind === 'hline' && !!o.extreme);
      expect(hl.map((o) => [o.id, o.extreme?.side, o.extreme?.dir]), id).toEqual([
        ['ob', 'above', 'bear'],
        ['os', 'below', 'bull'],
      ]);
    }
  });

  it('drops the pane-edge bar on DeMarker I only', () => {
    const edges = (id: string) => {
      const def = getStudy(id)!;
      return def.outputs(defaultsOf(def)).flatMap((o) => (o.kind === 'hline' && o.extreme ? [o.extreme.edge] : []));
    };
    expect(edges('td-demarker-1')).toEqual([false, false]);
    expect(edges('td-demarker-2')).toEqual([undefined, undefined]);
    expect(edges('rsi')).toEqual([undefined, undefined]);
  });

  it('points the Confluence thresholds at their own histograms (buy up glows green, sell down glows red)', () => {
    const def = getStudy('meridian-confluence')!;
    const hl = def.outputs(defaultsOf(def)).filter((o): o is HLineOutput => o.kind === 'hline');
    expect(hl.map((o) => o.extreme)).toEqual([
      { side: 'above', dir: 'bull', of: 'buy' },
      { side: 'below', dir: 'bear', of: 'sell' },
    ]);
  });

  const extremes = (id: string, cfg: Record<string, unknown> = {}) => {
    const def = getStudy(id)!;
    return def
      .outputs({ ...defaultsOf(def), ...cfg })
      .filter((o): o is HLineOutput => o.kind === 'hline' && !!o.extreme)
      .map((o) => [o.value, o.extreme]);
  };

  it('glows Count Consensus when any variant reaches a sell 13 (red) or buy 13 (green)', () => {
    const all = ['seqStd', 'seqAgg', 'comboStrict', 'comboV2'];
    expect(extremes('meridian-consensus')).toEqual([
      [13, { side: 'above', dir: 'bear', of: all }],
      [-13, { side: 'below', dir: 'bull', of: all }],
    ]);
  });

  it('glows funding past ±extremePct, where its crowded signals fire', () => {
    expect(extremes('funding-rate', { extremePct: 0.08 })).toEqual([
      [0.08, { side: 'above', dir: 'bear', of: 'funding' }],
      [-0.08, { side: 'below', dir: 'bull', of: 'funding' }],
    ]);
  });

  it('glows open-interest surges and drops amber, and only in change % mode (USD has no extreme on its scale)', () => {
    expect(extremes('open-interest', { mode: 'changePct' })).toEqual([
      [5, { side: 'above', dir: 'warn' }],
      [-5, { side: 'below', dir: 'warn' }],
    ]);
    expect(extremes('open-interest', { mode: 'usd' })).toEqual([]);
  });

  it('glows the long/short ratio at its configurable crowded levels', () => {
    expect(extremes('long-short-ratio')).toEqual([
      [2.5, { side: 'above', dir: 'bear' }],
      [0.75, { side: 'below', dir: 'bull' }],
    ]);
    expect(extremes('long-short-ratio', { crowdedLong: 3 })[0][0]).toBe(3);
  });

  it('leaves overlay studies without extreme levels', () => {
    for (const id of ['ichimoku', 'td-sequential']) {
      const def = getStudy(id)!;
      expect(def.outputs(defaultsOf(def)).some((o) => o.kind === 'hline' && o.extreme)).toBe(false);
    }
  });
});
