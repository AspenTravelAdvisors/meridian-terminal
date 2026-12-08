import type { Bar } from '@meridian/engine';
import { describe, expect, it } from 'vitest';
import { analyseCycles, compositeReport, defaultCandidates, findCombos, fmtLength, nextTurns } from '../src/lib/cycleFinder';

const DAY = 86_400_000;
/** weekdays from 2000-01-03 with two cycles (60 and 150 bars) on a rising trend */
function bars(n: number): Bar[] {
  const out: Bar[] = [];
  let t = Date.UTC(2000, 0, 3);
  for (let i = 0; i < n; i++) {
    const c = Math.exp(4 + 0.0004 * i + 0.04 * Math.cos((2 * Math.PI * i) / 60 + 1) + 0.06 * Math.cos((2 * Math.PI * i) / 150 + 2));
    out.push({ t, o: c, h: c, l: c, c, v: 1 });
    t += new Date(t).getUTCDay() === 5 ? 3 * DAY : DAY;
  }
  return out;
}

describe('cycle finder', () => {
  const a = analyseCycles(bars(1500), { log: true, minPeriod: 10, maxPeriod: 0, testPct: 20 })!;

  it('finds both cycles among the detected peaks and lists catalog cycles in bars', () => {
    expect(a.n).toBe(1500);
    expect(a.bpy).toBeGreaterThan(255);
    const det = a.rows.filter((r) => r.source === 'detected').map((r) => r.period);
    expect(det.some((p) => Math.abs(p - 60) <= 2)).toBe(true);
    expect(det.some((p) => Math.abs(p - 150) <= 4)).toBe(true);
    expect(a.rows.some((r) => r.source === 'catalog' && r.name === 'Annual')).toBe(true);
    expect(a.spectrum.length).toBe(a.maxP - 10 + 1);
  });

  it('single-cycle turns fall within one period', () => {
    for (const ph of [-3, -1, 0, 0.5, 2, 3.1]) {
      const t = nextTurns(40, ph);
      expect(t.low).toBeGreaterThan(0);
      expect(t.low).toBeLessThanOrEqual(40);
      expect(Math.abs(Math.abs(t.low - t.high) - 20)).toBeLessThan(1e-9);
    }
  });

  it('the composite of the true cycles projects well out of sample', () => {
    const r = compositeReport(a, [60, 150])!;
    expect(r.r2).toBeGreaterThan(0.9);
    expect(r.testR).toBeGreaterThan(0.8);
    expect(r.beats).toBeGreaterThanOrEqual(95);
    expect(r.lows.length).toBeGreaterThan(0);
    expect(r.lows.every((h) => h >= 1)).toBe(true);
  });

  it('the combination search ranks the true pair near the top', () => {
    const cands = defaultCandidates(a);
    expect(cands.length).toBeGreaterThanOrEqual(2);
    const res = findCombos(a, [...new Set([...cands, 60, 150])], 2);
    const top = res[0].periods.slice().sort((x, y) => x - y);
    expect(top).toEqual([60, 150]);
  });

  it('formats lengths in bars and calendar time', () => {
    expect(fmtLength(184, 52.18)).toBe('184 bars · 3.5 y');
    expect(fmtLength(40, 52.18)).toBe('40 bars · 9.2 mo');
    expect(fmtLength(5, 261)).toBe('5 bars · 1 wk');
  });

  it('returns null for too few bars', () => {
    expect(analyseCycles(bars(20), { log: true, minPeriod: 10, maxPeriod: 0, testPct: 20 })).toBeNull();
  });
});
