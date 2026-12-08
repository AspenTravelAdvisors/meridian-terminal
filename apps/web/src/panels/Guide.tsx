import { useMemo, useRef, useState } from 'react';
import research from '../../../../docs/RESEARCH.md?raw';
import strategy from '../../../../docs/STRATEGY.md?raw';
import walkthrough from '../../../../docs/WALKTHROUGH.md?raw';
import { docLinkTarget, slugify, splitDoc, type GuideDoc } from '../lib/guideDocs';
import { Markdown, type DocLinks } from '../lib/markdown';

const DOCS: { file: string; prefix: string; label: string; text: string }[] = [
  { file: 'WALKTHROUGH.md', prefix: 'g-', label: 'Walkthrough', text: walkthrough },
  { file: 'STRATEGY.md', prefix: 's-', label: 'Strategy: how the studies layer', text: strategy },
  { file: 'RESEARCH.md', prefix: 'r-', label: 'Research: which signals held up', text: research },
];

/**
 * The walkthrough (docs/WALKTHROUGH.md), the strategy notes (docs/STRATEGY.md) and the signal research (docs/RESEARCH.md),
 * bundled at build time, with a jump-to-section index and search. Links between the docs jump within the panel.
 */
export function GuidePanel() {
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const docs = useMemo<(GuideDoc & { label: string })[]>(() => DOCS.map((d) => ({ ...splitDoc(d.file, d.prefix, d.text), label: d.label })), []);
  const jump = (id: string) => {
    setQ('');
    requestAnimationFrame(() => box.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: 'start' }));
  };
  const links = (prefix: string): DocLinks => ({
    idPrefix: prefix,
    onDocLink: (href) => {
      const id = docLinkTarget(docs, href);
      return id ? () => jump(id) : undefined;
    },
  });
  const needle = q.trim().toLowerCase();
  const matches = (s: { title: string; body: string }) => !needle || `${s.title}\n${s.body}`.toLowerCase().includes(needle);
  const found = docs.some((d) => d.sections.some(matches));
  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex shrink-0 items-center gap-2 border-b border-border p-2">
        <input className="input flex-1" placeholder="Search the guide" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the guide" />
        <select
          className="input w-40 mobile:w-32"
          aria-label="Jump to section"
          value=""
          // read the value now: React resets this controlled select before the next frame
          onChange={(e) => jump(e.target.value)}
        >
          <option value="">Go to…</option>
          {docs.map((d, i) => (
            <optgroup key={d.file} label={d.label}>
              {i > 0 && <option value={`${d.prefix}top`}>Overview</option>}
              {d.sections.map((s) => (
                <option key={s.title} value={`${d.prefix}${slugify(s.title)}`}>
                  {s.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div ref={box} className="guide min-h-0 flex-1 overflow-auto px-4 py-3 text-[13px] leading-relaxed">
        {docs.map((d, i) => (
          <div key={d.file} id={`${d.prefix}top`} className="scroll-mt-2">
            {i > 0 && !needle && <hr className="my-6 border-border" />}
            {!needle && <Markdown text={d.intro} links={links(d.prefix)} />}
            {d.sections.filter(matches).map((s) => (
              <section key={s.title}>
                <Markdown text={`## ${s.title}\n${s.body}`} links={links(d.prefix)} />
              </section>
            ))}
          </div>
        ))}
        {needle && !found && <p className="text-dim">Nothing in the guide mentions “{q}”.</p>}
      </div>
    </div>
  );
}
