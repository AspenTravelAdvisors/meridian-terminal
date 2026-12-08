/** Heading anchors the way GitHub makes them for these docs: lowercase, runs of anything else become one hyphen. */
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export interface GuideDoc {
  /** File name the docs use to link to each other, e.g. `STRATEGY.md`. */
  file: string;
  /** Prefix for this doc's element ids in the Guide panel, so two docs can share heading names. */
  prefix: string;
  /** Everything before the first `## ` heading. */
  intro: string;
  sections: { title: string; body: string }[];
}

/** Split a Markdown doc at its `## ` headings. */
export function splitDoc(file: string, prefix: string, text: string): GuideDoc {
  const sections: GuideDoc['sections'] = [];
  let cur: GuideDoc['sections'][number] | null = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) {
      cur = { title: line.slice(3).trim(), body: '' };
      sections.push(cur);
    } else if (cur) cur.body += `${line}\n`;
  }
  return { file, prefix, intro: text.split('\n## ')[0], sections };
}

/**
 * The Guide element id a relative doc link points at: `STRATEGY.md` → the top of that doc, `STRATEGY.md#the-idea` → that
 * heading. Undefined for a file the Guide does not show.
 */
export function docLinkTarget(docs: GuideDoc[], href: string): string | undefined {
  const m = /^([A-Za-z0-9_-]+\.md)(?:#([a-z0-9-]+))?$/.exec(href);
  const doc = m && docs.find((d) => d.file === m[1]);
  if (!doc) return undefined;
  return `${doc.prefix}${m[2] ?? 'top'}`;
}
