import { type AdjustMode, type BarsResponse, type Interval, type Quote, type SymbolInfo, type WireBar, fromWire, isExpression, parseSymbol, simBars, simInfo } from '@meridian/data';
import type { Bar } from '@meridian/engine';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The site password gate (apps/server/src/gate.ts) answers 401 + `x-meridian-auth: required` when the session has
 * expired: go to the sign-in page and come back here afterwards.
 */
export function signInIfRequired(res: Response): void {
  if (res.status === 401 && res.headers.get('x-meridian-auth') === 'required' && typeof location !== 'undefined')
    location.assign(`/__login?next=${encodeURIComponent(location.pathname + location.search)}`);
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    throw new ApiError(0, e instanceof Error ? `network error: ${e.message}` : 'network error');
  }
  signInIfRequired(res);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON (e.g. static host without the API) */
  }
  if (!res.ok || body === null) throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? `HTTP ${res.status}${body === null ? ' (API unavailable)' : ''}`);
  return body as T;
}

export interface ClientBars extends Omit<BarsResponse, 'bars'> {
  bars: Bar[];
  serverTime?: number;
  /** generated in the browser because the API was unreachable (SIM:* only) */
  local?: boolean;
}

/**
 * Fetch bars from /api/bars. SIM:* symbols fall back to in-browser generation when the API is unreachable
 * (static hosting / offline). Real symbols never fall back to simulated data.
 */
export async function fetchBarsClient(symbol: string, interval: Interval, opts: { to?: number; limit?: number; adjust?: AdjustMode; signal?: AbortSignal } = {}): Promise<ClientBars> {
  const q = new URLSearchParams({ symbol, interval, limit: String(opts.limit ?? 1500), adjust: opts.adjust ?? 'split' });
  if (opts.to) q.set('to', String(Math.floor(opts.to)));
  try {
    const j = await getJson<Omit<BarsResponse, 'bars'> & { bars: WireBar[]; serverTime: number }>(`/api/bars?${q}`, { signal: opts.signal });
    return { ...j, bars: j.bars.map(fromWire) };
  } catch (e) {
    const p = parseSymbol(symbol);
    if (p.provider === 'sim' && !isExpression(symbol) && e instanceof ApiError && (e.status === 0 || e.status === 404 || e.status >= 500)) {
      const bars = simBars(p.ticker, interval, Date.now(), opts.to, opts.limit ?? 1500);
      return { symbol: p.canonical, interval, provider: 'sim', info: simInfo(p.ticker), bars, events: { splits: [], dividends: [] }, adjust: 'split', simulated: true, hasMore: bars.length > 0, local: true };
    }
    throw e;
  }
}

export async function searchClient(q: string, signal?: AbortSignal): Promise<SymbolInfo[]> {
  try {
    return (await getJson<{ results: SymbolInfo[] }>(`/api/search?q=${encodeURIComponent(q)}`, { signal })).results;
  } catch {
    const { searchCurated } = await import('@meridian/data');
    return searchCurated(q, 25);
  }
}

export async function quotesClient(symbols: string[]): Promise<Quote[]> {
  if (!symbols.length) return [];
  return (await getJson<{ quotes: Quote[] }>(`/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`)).quotes;
}

export const postJson = <T>(url: string, body: unknown, signal?: AbortSignal) =>
  getJson<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

export async function health(): Promise<{ ok: boolean; analyst: string; providers: Record<string, boolean> } | null> {
  try {
    return await getJson('/api/health');
  } catch {
    return null;
  }
}

export type PositioningKind = 'funding' | 'openInterest' | 'longShort' | 'shortInterest' | 'daysToCover' | 'spotDelta' | 'perpDelta';

export interface PositioningSeriesDto {
  kind: string;
  symbol: string;
  source: string;
  unit: string;
  points: { t: number; v: number }[];
  note?: string;
  serverTime?: number;
}

/** Free positioning feeds: OKX funding/OI/L-S and Binance/OKX taker delta for crypto, FINRA short interest for US equities. */
export async function fetchPositioningClient(
  symbol: string,
  kind: PositioningKind,
  opts: { interval?: string; from?: number; signal?: AbortSignal } = {},
): Promise<PositioningSeriesDto> {
  const q = new URLSearchParams({ symbol, kind });
  if (opts.interval) q.set('interval', opts.interval);
  if (opts.from) q.set('from', String(Math.floor(opts.from)));
  return getJson(`/api/positioning?${q}`, { signal: opts.signal });
}

export interface FundamentalsDto {
  symbol: string;
  source: string;
  name?: string;
  epsTtm: { t: number; v: number }[];
  shares: { t: number; v: number }[];
  revenueTtm: { t: number; v: number }[];
  equity: { t: number; v: number }[];
  splits: { t: number; ratio: number }[];
  notes: string[];
}

const fundamentalsCache = new Map<string, { at: number; p: Promise<FundamentalsDto> }>();

/** SEC EDGAR fundamentals (point-in-time, today's share basis) for the Valuation study; cached for an hour per symbol. */
export function fetchFundamentalsClient(symbol: string): Promise<FundamentalsDto> {
  const hit = fundamentalsCache.get(symbol);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.p;
  const p = getJson<FundamentalsDto>(`/api/fundamentals?symbol=${encodeURIComponent(symbol)}`);
  p.catch(() => fundamentalsCache.delete(symbol));
  fundamentalsCache.set(symbol, { at: Date.now(), p });
  return p;
}

export interface NewsEventDto {
  t: number;
  scope: 'ticker' | 'industry' | 'market';
  weight: 1 | 2 | 3;
  headline: string;
  source: string;
  precise: boolean;
  url?: string;
}

export interface NewsFeedDto {
  symbol: string;
  events: NewsEventDto[];
  sectors: string[];
  sources: string[];
  notes: string[];
}

/** Rated company (SEC 8-K), industry and market-wide events for the Market-Moving News study. */
export async function fetchNewsClient(symbol: string, opts: { from?: number; to?: number; signal?: AbortSignal } = {}): Promise<NewsFeedDto> {
  const q = new URLSearchParams({ symbol });
  if (opts.from !== undefined) q.set('from', String(Math.max(0, Math.floor(opts.from))));
  if (opts.to !== undefined) q.set('to', String(Math.floor(opts.to)));
  return getJson(`/api/news?${q}`, { signal: opts.signal });
}
