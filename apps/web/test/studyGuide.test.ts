import { STUDIES } from '@meridian/engine';
import { describe, expect, it } from 'vitest';
import { STUDY_GUIDE } from '../src/chart/studyGuide';

describe('plain-English study guide', () => {
  it('covers every study with a summary and buy and sell guidance', () => {
    for (const s of STUDIES) {
      const g = STUDY_GUIDE[s.id];
      expect(g, s.id).toBeDefined();
      for (const k of ['plain', 'buy', 'sell'] as const) expect(g![k].length, `${s.id}.${k}`).toBeGreaterThan(20);
    }
  });

  it('has no entries for studies that do not exist', () => {
    const ids = new Set(STUDIES.map((s) => s.id));
    expect(Object.keys(STUDY_GUIDE).filter((k) => !ids.has(k))).toEqual([]);
  });

  it('never uses DeMark trademarks as study names', () => {
    for (const [id, g] of Object.entries(STUDY_GUIDE))
      expect(`${g.plain} ${g.buy} ${g.sell}`, id).not.toMatch(/\bTD (Sequential|Combo|D-Wave|Propulsion|Lines?)\b/);
  });
});
