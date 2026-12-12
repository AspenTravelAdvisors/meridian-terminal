import { parseSymbol } from './symbols';
import { binanceGet } from './providers/crypto';
import { ProviderError, getJson, postJson } from './providers/http';

/** A dated scalar used as an auxiliary chart series (funding, OI, short interest, taker delta, …). */
export interface PositionPoint {
  /** epoch ms when the value became known (settlement / snapshot time; for taker delta, when its bucket closed) */
  t: number;
  v: number;
}

export type PositioningKind = 'funding' | 'openInterest' | 'longShort' | 'shortInterest' | 'spotDelta' | 'perpDelta';

export interface PositioningSeries {
  kind: PositioningKind;
  symbol: string;
  /** venue / publisher that produced the points */
  source: string;
  unit: string;
  points: PositionPoint[];
  /** human note shown in the UI when the feed only covers one asset class */
  note?: string;
}

const DAY = 86_400_000;

/** Extract the crypto base (BTC, ETH, …) from Meridian symbols, or null for non-crypto. */
export function cryptoBase(symbol: string): string | null {
  const { provider, ticker } = parseSymbol(symbol);
  if (provider === 'binance' || provider === 'coinbase' || /^[A-Z0-9]{2,10}(USDT|USDC|FDUSD|USD)$/i.test(ticker.replace(/-/g, ''))) {
    const raw = ticker.toUpperCase().replace(/-/g, '');
    const m = /^([A-Z0-9]+?)(USDT|USDC|FDUSD|USD)$/.exec(raw);
    return m?.[1] ?? null;
  }
  // bare curated crypto like "BTC" from search
  if (/^(BTC|ETH|SOL|BNB|XRP|ADA|DOGE|AVAX|LINK|DOT|LTC|TRX|SUI|NEAR|APT|ARB|OP|PEPE|WIF|TON|SHIB)$/.test(ticker.toUpperCase())) {
    return ticker.toUpperCase();
  }
  return null;
}

/** OKX USDT-margined swap id for a Meridian crypto symbol. */
export function toOkxSwap(symbol: string): string | null {
  const ccy = cryptoBase(symbol);
  return ccy ? `${ccy}-USDT-SWAP` : null;
}

/** Equity ticker for FINRA (plain US symbols only). */
export function equityTicker(symbol: string): string | null {
  const { provider, ticker } = parseSymbol(symbol);
  if (provider === 'binance' || provider === 'coinbase' || provider === 'sim') return null;
  if (cryptoBase(symbol)) return null;
  // FINRA uses the listing ticker; refuse expressions and exotic prefixes
  if (/[+\-/*()]/.test(symbol) && symbol.includes(' ')) return null;
  if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(ticker)) return null;
  return ticker;
}

type OkxPeriod = '5m' | '15m' | '30m' | '1H' | '4H' | '1D';

/** Map a Meridian chart interval onto an OKX rubik period. */
export function oiPeriodFor(interval: string): OkxPeriod {
  switch (interval) {
    case '1m':
    case '5m':
      return '5m';
    case '15m':
      return '15m';
    case '30m':
      return '30m';
    case '1h':
      return '1H';
    case '4h':
      return '4H';
    default:
      return '1D';
  }
}

async function okxGet<T>(path: string, fetcher: typeof fetch, signal?: AbortSignal): Promise<T> {
  return getJson<T>('okx', `https://www.okx.com${path}`, fetcher, { signal });
}

/**
 * Settled perpetual funding rates from OKX (free, no key). Rates are the contractual period rate
 * (typically 8h); the study plots them in percent.
 */
export async function fetchFundingHistory(
  symbol: string,
  opts: { limit?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const swap = toOkxSwap(symbol);
  if (!swap) {
    return { kind: 'funding', symbol, source: 'okx', unit: '%', points: [], note: 'Funding rate is for crypto perpetual futures only.' };
  }
  const want = Math.min(Math.max(opts.limit ?? 300, 1), 1000);
  const points: PositionPoint[] = [];
  let before: string | undefined;
  while (points.length < want) {
    const q = new URLSearchParams({ instId: swap, limit: String(Math.min(100, want - points.length)) });
    if (before) q.set('before', before);
    const j = await okxGet<{ code: string; data?: { fundingTime: string; fundingRate: string; realizedRate?: string }[]; msg?: string }>(
      `/api/v5/public/funding-rate-history?${q}`,
      fetcher,
      opts.signal,
    );
    if (j.code !== '0') throw new ProviderError('okx', j.msg || `code ${j.code}`);
    const rows = j.data ?? [];
    if (!rows.length) break;
    for (const r of rows) {
      const t = Number(r.fundingTime);
      const v = Number(r.realizedRate ?? r.fundingRate) * 100; // → percent
      if (Number.isFinite(t) && Number.isFinite(v)) points.push({ t, v });
    }
    const oldest = rows[rows.length - 1]?.fundingTime;
    if (!oldest || oldest === before) break;
    before = oldest;
    if (rows.length < 100) break;
  }
  points.sort((a, b) => a.t - b.t);
  const dedup = points.filter((p, i) => i === 0 || p.t !== points[i - 1].t);
  return { kind: 'funding', symbol, source: 'okx', unit: '%', points: dedup };
}

/**
 * Open interest history from OKX rubik stats (free, no key). Values are notional USD.
 */
export async function fetchOpenInterestHistory(
  symbol: string,
  opts: { interval?: string; limit?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const swap = toOkxSwap(symbol);
  if (!swap) {
    return { kind: 'openInterest', symbol, source: 'okx', unit: 'USD', points: [], note: 'Open interest is for crypto perpetual futures only.' };
  }
  const period = oiPeriodFor(opts.interval ?? '1D');
  const j = await okxGet<{ code: string; data?: string[][]; msg?: string }>(
    `/api/v5/rubik/stat/contracts/open-interest-history?instId=${encodeURIComponent(swap)}&period=${period}`,
    fetcher,
    opts.signal,
  );
  if (j.code !== '0') throw new ProviderError('okx', j.msg || `code ${j.code}`);
  // [ts, oi (contracts), oiCcy, oiUsd]
  const points = (j.data ?? [])
    .map((r): PositionPoint => ({ t: Number(r[0]), v: Number(r[3] ?? r[1]) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v) && p.v > 0)
    .sort((a, b) => a.t - b.t);
  const limit = opts.limit ?? 500;
  return { kind: 'openInterest', symbol, source: 'okx', unit: 'USD', points: points.slice(-limit) };
}

/** Long/short account ratio (accounts long ÷ accounts short) from OKX. */
export async function fetchLongShortRatio(
  symbol: string,
  opts: { interval?: string; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const ccy = cryptoBase(symbol);
  if (!ccy) {
    return { kind: 'longShort', symbol, source: 'okx', unit: 'ratio', points: [], note: 'Long/short ratio is for crypto perpetual futures only.' };
  }
  const period = oiPeriodFor(opts.interval ?? '1D');
  const j = await okxGet<{ code: string; data?: string[][]; msg?: string }>(
    `/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=${encodeURIComponent(ccy)}&period=${period}`,
    fetcher,
    opts.signal,
  );
  if (j.code !== '0') throw new ProviderError('okx', j.msg || `code ${j.code}`);
  const points = (j.data ?? [])
    .map((r): PositionPoint => ({ t: Number(r[0]), v: Number(r[1]) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
  return { kind: 'longShort', symbol, source: 'okx', unit: 'ratio', points };
}

interface FinraShortRow {
  symbolCode: string;
  settlementDate: string;
  currentShortPositionQuantity: number;
  previousShortPositionQuantity: number;
  daysToCoverQuantity: number;
  changePercent: number;
  averageDailyVolumeQuantity: number;
}

async function finraShortRows(
  ticker: string,
  fromMs: number,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<FinraShortRow[]> {
  const fromIso = new Date(fromMs).toISOString().slice(0, 10);
  const rows = await postJson<FinraShortRow[]>(
    'finra',
    'https://api.finra.org/data/group/otcMarket/name/consolidatedShortInterest',
    {
      compareFilters: [
        { compareType: 'EQUAL', fieldName: 'symbolCode', fieldValue: ticker },
        { compareType: 'GREATER_THAN_OR_EQUAL', fieldName: 'settlementDate', fieldValue: fromIso },
      ],
      limit: 500,
    },
    fetcher,
    { signal },
  );
  const list = Array.isArray(rows) ? rows : [];
  const byDate = new Map<string, FinraShortRow>();
  for (const r of list) if (r.settlementDate) byDate.set(r.settlementDate, r);
  return [...byDate.values()].sort((a, b) => a.settlementDate.localeCompare(b.settlementDate));
}

/**
 * FINRA consolidated short interest (free public Query API, no key). Twice-monthly settlement
 * snapshots: shares short. Not percent of float (float is not free).
 */
export async function fetchShortInterest(
  symbol: string,
  opts: { fromMs?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const ticker = equityTicker(symbol);
  const note = 'FINRA short interest is a twice-monthly settlement snapshot, not live leverage.';
  if (!ticker) {
    return {
      kind: 'shortInterest',
      symbol,
      source: 'finra',
      unit: 'shares',
      points: [],
      note: 'Short interest is for US equities (FINRA). Crypto uses Funding Rate / Open Interest instead.',
    };
  }
  const rows = await finraShortRows(ticker, opts.fromMs ?? Date.now() - 3 * 365 * DAY, fetcher, opts.signal);
  const points = rows
    .map((r) => ({ t: Date.parse(`${r.settlementDate}T21:00:00Z`), v: Number(r.currentShortPositionQuantity) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  return { kind: 'shortInterest', symbol, source: 'finra', unit: 'shares', points, note };
}

/** Days-to-cover companion series for the same FINRA rows. */
export async function fetchDaysToCover(
  symbol: string,
  opts: { fromMs?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const ticker = equityTicker(symbol);
  if (!ticker) {
    return {
      kind: 'shortInterest',
      symbol,
      source: 'finra',
      unit: 'days',
      points: [],
      note: 'Short interest is for US equities (FINRA). Crypto uses Funding Rate / Open Interest instead.',
    };
  }
  const rows = await finraShortRows(ticker, opts.fromMs ?? Date.now() - 3 * 365 * DAY, fetcher, opts.signal);
  const points = rows
    .map((r) => ({ t: Date.parse(`${r.settlementDate}T21:00:00Z`), v: Number(r.daysToCoverQuantity) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  return {
    kind: 'shortInterest',
    symbol,
    source: 'finra',
    unit: 'days',
    points,
    note: 'FINRA short interest is a twice-monthly settlement snapshot, not live leverage.',
  };
}

// ── Taker delta (CVD) ──────────────────────────────────────────────────────
/** Most pages fetched per delta request, so one chart load stays inside the venues' public rate limits. */
const DELTA_PAGES = 5;

const SPOT_IV: Record<string, string> = { '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1D': '1d', '1W': '1w', '1M': '1M', '3M': '1M' };

/** Binance spot pair for taker flow: a Binance stablecoin pair as charted, else `{BASE}USDT` (the deepest spot book). */
export function binanceSpotPair(symbol: string): string | null {
  const { provider, ticker } = parseSymbol(symbol);
  const raw = ticker.toUpperCase().replace(/-/g, '');
  if (provider === 'binance' && /^[A-Z0-9]{2,15}(USDT|USDC|FDUSD)$/.test(raw)) return raw;
  const base = cryptoBase(symbol);
  return base ? `${base}USDT` : null;
}

/**
 * Spot taker delta per bucket from Binance klines (public mirror, no key): taker buy base volume minus the rest of the
 * volume, i.e. 2 × takerBuy − volume, in base units. Points are stamped at the bucket close; the forming bucket is
 * dropped so the chart never shows a partial delta as final. Pages back to `fromMs` (at most 5 × 1000 buckets).
 */
export async function fetchSpotDelta(
  symbol: string,
  opts: { interval?: string; fromMs?: number; now?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const pair = binanceSpotPair(symbol);
  if (!pair) {
    return { kind: 'spotDelta', symbol, source: 'binance', unit: 'base', points: [], note: 'Spot CVD is for crypto only (Binance spot taker volume).' };
  }
  const unit = cryptoBase(symbol) ?? pair.replace(/(USDT|USDC|FDUSD)$/, '');
  const iv = SPOT_IV[opts.interval ?? '1D'] ?? '1d';
  const now = opts.now ?? Date.now();
  const points: PositionPoint[] = [];
  let endTime: number | undefined;
  for (let page = 0; page < DELTA_PAGES; page++) {
    const q = new URLSearchParams({ symbol: pair, interval: iv, limit: '1000' });
    if (endTime !== undefined) q.set('endTime', String(endTime));
    let rows: (string | number)[][];
    try {
      rows = await binanceGet<(string | number)[][]>(`/api/v3/klines?${q}`, fetcher, opts.signal);
    } catch (e) {
      if (page === 0) throw e;
      break; // keep the pages already loaded
    }
    if (!rows.length) break;
    for (const r of rows) {
      const close = Number(r[6]);
      if (!(close < now)) continue; // still forming
      const v = 2 * Number(r[9]) - Number(r[5]);
      if (Number.isFinite(close) && Number.isFinite(v)) points.push({ t: close + 1, v });
    }
    const oldest = Number(rows[0][0]);
    if (rows.length < 1000 || opts.fromMs === undefined || !(oldest > opts.fromMs)) break;
    endTime = oldest - 1;
  }
  return { kind: 'spotDelta', symbol, source: 'binance', unit, points: sortDedup(points), note: `Binance ${pair} spot taker flow.` };
}

export type TakerPeriod = '5m' | '15m' | '30m' | '1H' | '4H' | '1Dutc' | '1Wutc' | '1Mutc';

/** OKX taker-volume period for a chart interval. Daily and longer use the UTC-aligned periods so buckets match bars. */
export function takerPeriodFor(interval: string): TakerPeriod {
  switch (interval) {
    case '1m':
    case '5m':
      return '5m';
    case '15m':
      return '15m';
    case '30m':
      return '30m';
    case '1h':
      return '1H';
    case '4h':
      return '4H';
    case '1W':
      return '1Wutc';
    case '1M':
    case '3M':
      return '1Mutc';
    default:
      return '1Dutc';
  }
}

const TAKER_MS: Record<Exclude<TakerPeriod, '1Mutc'>, number> = {
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1H': 3_600_000,
  '4H': 14_400_000,
  '1Dutc': DAY,
  '1Wutc': 7 * DAY,
};

/** When an OKX taker bucket that opens at `ts` closes (calendar month end for monthly buckets). */
export function takerPeriodEnd(ts: number, period: TakerPeriod): number {
  if (period === '1Mutc') {
    const d = new Date(ts);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  return ts + TAKER_MS[period];
}

/**
 * Perpetual-swap taker delta per bucket from OKX contract taker volume (free, no key): buy volume − sell volume in coin
 * units for `{BASE}-USDT-SWAP`. Stamped at the bucket close; the forming bucket is dropped. Pages back to `fromMs` (at
 * most 5 × 100 buckets; OKX keeps the latest 1,440 per period).
 */
export async function fetchPerpDelta(
  symbol: string,
  opts: { interval?: string; fromMs?: number; now?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  const swap = toOkxSwap(symbol);
  if (!swap) {
    return { kind: 'perpDelta', symbol, source: 'okx', unit: 'base', points: [], note: 'Perp CVD is for crypto perpetual futures only.' };
  }
  const period = takerPeriodFor(opts.interval ?? '1D');
  const now = opts.now ?? Date.now();
  const points: PositionPoint[] = [];
  let end: string | undefined;
  for (let page = 0; page < DELTA_PAGES; page++) {
    const q = new URLSearchParams({ instId: swap, period, unit: '0', limit: '100' });
    if (end) q.set('end', end);
    let rows: string[][];
    try {
      const j = await okxGet<{ code: string; data?: string[][]; msg?: string }>(`/api/v5/rubik/stat/taker-volume-contract?${q}`, fetcher, opts.signal);
      if (j.code !== '0') throw new ProviderError('okx', j.msg || `code ${j.code}`);
      rows = j.data ?? [];
    } catch (e) {
      if (page === 0) throw e;
      break;
    }
    if (!rows.length) break;
    let oldest = Infinity;
    for (const r of rows) {
      const ts = Number(r[0]);
      if (!Number.isFinite(ts)) continue;
      oldest = Math.min(oldest, ts);
      const close = takerPeriodEnd(ts, period);
      if (close > now) continue; // still forming
      const v = Number(r[2]) - Number(r[1]); // [ts, sellVol, buyVol]
      if (Number.isFinite(v)) points.push({ t: close, v });
    }
    if (rows.length < 100 || opts.fromMs === undefined || !(oldest > opts.fromMs) || String(oldest) === end) break;
    end = String(oldest);
  }
  return { kind: 'perpDelta', symbol, source: 'okx', unit: cryptoBase(symbol) ?? 'base', points: sortDedup(points), note: `OKX ${swap} taker flow.` };
}

function sortDedup(points: PositionPoint[]): PositionPoint[] {
  points.sort((a, b) => a.t - b.t);
  return points.filter((p, i) => i === 0 || p.t !== points[i - 1].t);
}

/** Fetch one positioning series by kind. */
export async function fetchPositioning(
  symbol: string,
  kind: PositioningKind | 'daysToCover',
  opts: { interval?: string; fromMs?: number; now?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<PositioningSeries> {
  switch (kind) {
    case 'spotDelta':
      return fetchSpotDelta(symbol, opts, fetcher);
    case 'perpDelta':
      return fetchPerpDelta(symbol, opts, fetcher);
    case 'funding':
      return fetchFundingHistory(symbol, opts, fetcher);
    case 'openInterest':
      return fetchOpenInterestHistory(symbol, opts, fetcher);
    case 'longShort':
      return fetchLongShortRatio(symbol, opts, fetcher);
    case 'shortInterest':
      return fetchShortInterest(symbol, opts, fetcher);
    case 'daysToCover':
      return fetchDaysToCover(symbol, opts, fetcher);
  }
}
