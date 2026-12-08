import { describe, expect, it } from 'vitest';
import { docLinkTarget, slugify, splitDoc } from '../src/lib/guideDocs';

describe('Guide docs', () => {
  const walk = splitDoc('WALKTHROUGH.md', 'g-', '# Walk\nintro\n## Quick start\nbody\n### Meridian composites\nmore');
  const strat = splitDoc('STRATEGY.md', 's-', '# Strategy\nwhy\n## The checklist (in Meridian)\n1. step');
  const docs = [walk, strat];

  it('splits a doc at its ## headings and keeps the intro', () => {
    expect(walk.intro).toBe('# Walk\nintro');
    expect(walk.sections.map((s) => s.title)).toEqual(['Quick start']);
    expect(walk.sections[0].body).toContain('### Meridian composites');
  });

  it('slugs headings the way GitHub anchors them', () => {
    expect(slugify('The checklist (in Meridian)')).toBe('the-checklist-in-meridian');
    expect(slugify('Meridian composites')).toBe('meridian-composites');
  });

  it('maps relative doc links to Guide ids', () => {
    expect(docLinkTarget(docs, 'STRATEGY.md')).toBe('s-top');
    expect(docLinkTarget(docs, 'STRATEGY.md#the-checklist-in-meridian')).toBe('s-the-checklist-in-meridian');
    expect(docLinkTarget(docs, 'WALKTHROUGH.md#meridian-composites')).toBe('g-meridian-composites');
  });

  it('ignores docs the Guide does not show and anything that is not a doc link', () => {
    expect(docLinkTarget(docs, 'INDICATORS.md')).toBeUndefined();
    expect(docLinkTarget(docs, 'https://example.com/STRATEGY.md')).toBeUndefined();
    expect(docLinkTarget(docs, '../STRATEGY.md')).toBeUndefined();
  });
});
