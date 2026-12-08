import { Fragment, type ReactNode } from 'react';
import { slugify } from './guideDocs';
import { unwrap } from './unwrap';

/** Options for docs shown in the Guide panel. Without them, headings get no ids and relative links render as plain text. */
export interface DocLinks {
  /** Give every heading the id `${idPrefix}${slug}`, so links can jump to it. */
  idPrefix?: string;
  /** A click handler for a relative link such as `STRATEGY.md#the-idea`, or undefined to render it as plain text. */
  onDocLink?: (href: string) => (() => void) | undefined;
}

/** Minimal, safe Markdown renderer for analyst briefings (no HTML passthrough). */
function inline(text: string, key: string, links?: DocLinks): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|(?<![\w])_[^_\s][^_]*_(?![\w])|\[[^\]]+\]\((?:https?:\/\/[^)\s]+|[A-Za-z0-9_-]+\.md(?:#[a-z0-9-]+)?)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const id = `${key}-${k++}`;
    if (t.startsWith('**')) out.push(<strong key={id}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={id} className="rounded bg-raised px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const mm = /^\[([^\]]+)\]\((.+)\)$/.exec(t)!;
      const external = /^https?:/.test(mm[2]);
      const go = external ? undefined : links?.onDocLink?.(mm[2]);
      if (external) out.push(<a key={id} href={mm[2]} target="_blank" rel="noreferrer noopener" className="text-accent underline">{mm[1]}</a>);
      else if (go) out.push(<button key={id} type="button" onClick={go} className="text-accent underline">{mm[1]}</button>);
      else out.push(mm[1]);
    } else out.push(<em key={id}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** Block-level Markdown: headings, lists, quotes, rules, pipe tables and fenced code. No raw HTML is ever rendered. */
export function Markdown({ text, links }: { text: string; links?: DocLinks }) {
  const lines = unwrap(text);
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let table: string[][] | null = null;
  let code: string[] | null = null;
  const flush = (k: number) => {
    if (list) {
      const items = list.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`, links)}</li>);
      blocks.push(list.ordered ? <ol key={`l${k}`} className="my-1 ml-5 list-decimal">{items}</ol> : <ul key={`l${k}`} className="my-1 ml-5 list-disc">{items}</ul>);
      list = null;
    }
    if (table) {
      const [head, ...body] = table;
      blocks.push(
        <div key={`t${k}`} className="my-2 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>{head.map((c, j) => <th key={j}>{inline(c, `${k}-h${j}`, links)}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className="align-top">{inline(c, `${k}-${i}-${j}`, links)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      table = null;
    }
  };
  lines.forEach((ln, k) => {
    if (code) {
      if (ln.trim().startsWith('```')) {
        blocks.push(<pre key={`c${k}`} className="my-2 overflow-x-auto rounded bg-raised p-2 font-mono text-[11px] leading-5">{code.join('\n')}</pre>);
        code = null;
      } else code.push(ln);
      return;
    }
    if (ln.trim().startsWith('```')) {
      flush(k);
      code = [];
      return;
    }
    if (/^\s*\|.*\|\s*$/.test(ln)) {
      if (list) flush(k);
      if (/^\s*\|[\s:|-]+\|\s*$/.test(ln)) return; // header separator row
      (table ??= []).push(cells(ln));
      return;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(ln);
    const ul = /^\s*[-*]\s+(.*)$/.exec(ln);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(ln);
    if (ul || ol) {
      if (table) flush(k);
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) {
        flush(k);
        list = { ordered, items: [] };
      }
      list.items.push((ul ?? ol)![1]);
      return;
    }
    flush(k);
    if (h) blocks.push(<div key={k} id={links?.idPrefix ? `${links.idPrefix}${slugify(h[2])}` : undefined} className={`mt-3 scroll-mt-2 font-semibold ${h[1].length <= 2 ? 'text-[15px]' : 'text-[13px]'}`}>{inline(h[2], `${k}`, links)}</div>);
    else if (ln.startsWith('>')) blocks.push(<blockquote key={k} className="my-1 border-l-2 border-warn pl-2 text-dim">{inline(ln.replace(/^>\s?/, ''), `${k}`, links)}</blockquote>);
    else if (/^---+$/.test(ln.trim())) blocks.push(<hr key={k} className="my-2 border-border" />);
    else if (ln.trim()) blocks.push(<p key={k} className="my-1 leading-relaxed">{inline(ln, `${k}`, links)}</p>);
  });
  if (code) blocks.push(<pre key="c-end" className="my-2 overflow-x-auto rounded bg-raised p-2 font-mono text-[11px] leading-5">{(code as string[]).join('\n')}</pre>);
  flush(lines.length);
  return <Fragment>{blocks}</Fragment>;
}
