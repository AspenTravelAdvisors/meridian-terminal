import { UNIVERSES } from '@meridian/data';
import { useEffect, useMemo, useRef } from 'react';
import { mergeUniverses, portfolioUniverses } from '../lib/portfolioUniverses';
import { usePortfolio, useWatchlists } from '../state/store';

/**
 * Every symbol list a panel can run on: watchlists (★), portfolio accounts ("Portfolio: …") and, unless `builtIn` is
 * false, the built-in lists. Keys are display names; values are symbols.
 */
export function useUniverses({ builtIn = true }: { builtIn?: boolean } = {}): Record<string, string[]> {
  const lists = useWatchlists((s) => s.lists);
  const accounts = usePortfolio((s) => s.accounts);
  const txs = usePortfolio((s) => s.txs);
  return useMemo(() => {
    const held = portfolioUniverses(accounts, txs);
    return { ...Object.fromEntries(lists.map((l) => [`★ ${l.name}`, l.symbols])), ...held, ...(builtIn ? UNIVERSES : {}) };
  }, [lists, accounts, txs, builtIn]);
}

/** The picked universes that still exist (a deleted or renamed portfolio or watchlist drops out) and their combined symbols. */
export function usePicked(universes: Record<string, string[]>, value: string[]) {
  return useMemo(() => {
    const picked = value.filter((k) => k in universes);
    return { picked, ...mergeUniverses(universes, picked) };
  }, [universes, value]);
}

/**
 * Tick one or more universes (portfolios, watchlists, built-in lists); the panel runs on their combined symbols.
 * `max` caps how many symbols the panel uses; the menu says so when the pick is bigger. `note` adds a line of its own.
 */
export function UniversePicker({
  universes,
  value,
  onChange,
  label = 'Universes',
  groupLabel = 'Universes to scan',
  max,
  note,
}: {
  universes: Record<string, string[]>;
  value: string[];
  onChange(v: string[]): void;
  label?: string;
  groupLabel?: string;
  max?: number;
  note?: (total: number) => string | null;
}) {
  const keys = Object.keys(universes);
  const held = keys.filter((k) => k.startsWith('Portfolio: '));
  const total = mergeUniverses(universes, value).symbols.length;
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  const summary = value.length === 0 ? 'Pick a universe' : value.length === 1 ? `${value[0]} (${total})` : `${value.length} universes (${total})`;
  const extra = note?.(total);
  const ref = useRef<HTMLDetailsElement>(null);
  // close on a click outside or Escape, like a menu
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) {
        el.open = false;
        if (e instanceof KeyboardEvent) el.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary className="input flex min-w-44 cursor-pointer list-none items-center justify-between gap-2" aria-label={label}>
        <span className="truncate">{summary}</span>
        <span className="text-faint">▾</span>
      </summary>
      <div className="absolute z-20 mt-1 max-h-80 w-72 overflow-auto rounded-md border border-border bg-panel p-2 shadow-lg" role="group" aria-label={groupLabel}>
        <div className="mb-1 flex flex-wrap gap-1 text-[11px]">
          {held.length > 1 && (
            <button type="button" className="btn-ghost h-6" onClick={() => onChange([...value.filter((k) => !held.includes(k)), ...held.filter((k) => k !== 'Portfolio: all accounts')])}>
              All portfolios
            </button>
          )}
          <button type="button" className="btn-ghost h-6" onClick={() => onChange([])} disabled={!value.length}>
            Clear
          </button>
        </div>
        {keys.map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12px] hover:bg-raised">
            <input type="checkbox" checked={value.includes(k)} onChange={() => toggle(k)} />
            <span className="flex-1 truncate">{k}</span>
            <span className="text-faint">{universes[k].length}</span>
          </label>
        ))}
        {!keys.length && <p className="px-1 py-0.5 text-[11px] text-faint">No watchlists or portfolios yet.</p>}
        {max !== undefined && total > max && <p className="mt-1 text-[10px] text-warn">{total} symbols: only the first {max} are used.</p>}
        {extra && <p className="mt-1 text-[10px] text-faint">{extra}</p>}
      </div>
    </details>
  );
}
