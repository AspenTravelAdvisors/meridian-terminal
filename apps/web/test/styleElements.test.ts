import { type AnyStudyDef, type Bar, type StudyResult, computeStudy, defaultsOf, getStudy, ichimoku, sequential } from '@meridian/engine';
import { describe, expect, it } from 'vitest';
import { groupKey, shown, styleElements, tint } from '../src/chart/styleElements';

const keys = (def: AnyStudyDef, r?: StudyResult) => styleElements(def, defaultsOf(def), r).map((e) => [e.key, e.kind]);

describe('styleElements (Style tab sections)', () => {
  it('gives Sequential one section per setup / countdown side; its count columns are styled through those groups', () => {
    const els = keys(sequential as AnyStudyDef);
    expect(els).toContainEqual(['g:buy-setup', 'text']);
    expect(els).toContainEqual(['g:sell-cd', 'text']);
    expect(els).toContainEqual(['tdst_res', 'level']);
    // the setup / countdown label columns name both of their sides' groups, so they get no section of their own
    expect(els.find(([k]) => k === 'setup_lbl' || k === 'cd_lbl')).toBeUndefined();
    const buy = styleElements(sequential as AnyStudyDef, defaultsOf(sequential as AnyStudyDef)).find((e) => e.key === 'g:buy-setup')!;
    expect(buy).toMatchObject({ color: 'bull', font: 10 });
  });

  it('gives D-Wave up / down wave paths and the Fibonacci guides', () => {
    const dw = getStudy('td-dwave')!;
    expect(keys(dw)).toEqual([
      ['g:up-wave', 'path'],
      ['g:down-wave', 'path'],
      ['g:fib', 'segment'],
    ]);
  });

  it('offers D-Wave’s wave sections a 2× wave 5 switch, and nothing else one', () => {
    const dw = getStudy('td-dwave')!;
    const els = styleElements(dw, defaultsOf(dw));
    expect(els.find((e) => e.key === 'g:up-wave')?.bigLabel).toEqual({ text: '5', title: 'Wave 5 at 2× size' });
    expect(els.find((e) => e.key === 'g:down-wave')?.bigLabel?.text).toBe('5');
    expect(els.find((e) => e.key === 'g:fib')?.bigLabel).toBeUndefined();
  });

  it('styles every plotted output of a standard study (Ichimoku lines and cloud)', () => {
    const els = keys(ichimoku as AnyStudyDef);
    expect(els.map(([, k]) => k)).toContain('cloud');
    expect(els.filter(([, k]) => k === 'line').length).toBeGreaterThanOrEqual(4);
  });

  it('groups a study’s ungrouped markers by colour, named by role only when there is more than one', () => {
    const def = { ...(getStudy('td-dwave') as AnyStudyDef), styleGroups: undefined, outputs: () => [] };
    const r = { markers: [{ color: 'bull' }, { color: 'bear' }, { color: 'bull' }], geometry: { segments: [{ color: 'info' }] } } as unknown as StudyResult;
    const els = styleElements(def, {}, r);
    expect(els.map((e) => [e.key, e.title])).toEqual([
      ['g:text.bull', 'Labels · bullish'],
      ['g:text.bear', 'Labels · bearish'],
      ['g:line.info', 'Lines'],
    ]);
    expect(groupKey('text', undefined, 'bull')).toBe('g:text.bull');
    expect(groupKey('text', 'buy-setup', 'bull')).toBe('g:buy-setup');
  });

  it('lists D-Wave sections from a real run without duplicating its declared groups', () => {
    const dw = getStudy('td-dwave')!;
    const bars: Bar[] = Array.from({ length: 300 }, (_, i) => {
      const c = 100 + 20 * Math.sin(i / 9) + i * 0.05;
      return { t: i * 86_400_000, o: c, h: c + 1, l: c - 1, c, v: 1 };
    });
    const r = computeStudy(dw, defaultsOf(dw), bars);
    const ks = styleElements(dw, defaultsOf(dw), r).map((e) => e.key);
    expect(new Set(ks).size).toBe(ks.length);
    expect(ks.slice(0, 2)).toEqual(['g:up-wave', 'g:down-wave']);
  });
});

describe('tint / shown', () => {
  it('applies opacity to hex and multiplies an rgba alpha', () => {
    expect(tint('#ff0000', 50)).toBe('rgba(255, 0, 0, 0.5)');
    expect(tint('rgba(0, 0, 255, 0.5)', 50)).toBe('rgba(0, 0, 255, 0.25)');
    expect(tint('#ff0000', undefined)).toBe('#ff0000');
    expect(tint('#ff0000', 100)).toBe('#ff0000');
  });
  it('treats an unset visibility as the element default', () => {
    expect(shown(undefined)).toBe(true);
    expect(shown({}, true)).toBe(false);
    expect(shown({ visible: true }, true)).toBe(true);
    expect(shown({ visible: false })).toBe(false);
  });
});
