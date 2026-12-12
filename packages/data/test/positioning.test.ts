import { describe, expect, it } from 'vitest';
import {
  cryptoBase,
  equityTicker,
  fetchDaysToCover,
  fetchFundingHistory,
  fetchOpenInterestHistory,
  fetchPerpDelta,
  fetchShortInterest,
  fetchSpotDelta,
  oiPeriodFor,
  takerPeriodEnd,
  takerPeriodFor,
  toOkxSwap,
} from '../src/positioning';

const mockFetch = (routes: Record<string, unknown | ((url: string) => unknown)>): typeof fetch =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) return new Response(`nope ${url}`, { status: 503 });
    const body = typeof routes[key] === 'function' ? (routes[key] as (u: string, i?: RequestInit) => unknown)(url, init) : routes[key];
    if (body instanceof Response) return body;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;

describe('positioning symbol helpers', () => {
  it('maps crypto symbols to OKX swaps and detects equity tickers', () => {
    expect(cryptoBase('BINANCE:BTCUSDT')).toBe('BTC');
    expect(cryptoBase('COINBASE:ETH-USD')).toBe('ETH');
    expect(cryptoBase('AAPL')).toBeNull();
    expect(toOkxSwap('BINANCE:BTCUSDT')).toBe('BTC-USDT-SWAP');
    expect(equityTicker('AAPL')).toBe('AAPL');
    expect(equityTicker('BINANCE:BTCUSDT')).toBeNull();
    expect(equityTicker('SIM:DEMO')).toBeNull();
    expect(oiPeriodFor('5m')).toBe('5m');
    expect(oiPeriodFor('1D')).toBe('1D');
  });
});

describe('crypto positioning feeds', () => {
  it('parses OKX funding history into percent points', async () => {
    const fetcher = mockFetch({
      'funding-rate-history': {
        code: '0',
        data: [
          { fundingTime: '1700000000000', fundingRate: '0.0001', realizedRate: '0.0001' },
          { fundingTime: '1699990000000', fundingRate: '-0.0002', realizedRate: '-0.0002' },
        ],
      },
    });
    const s = await fetchFundingHistory('BINANCE:BTCUSDT', {}, fetcher);
    expect(s.source).toBe('okx');
    expect(s.unit).toBe('%');
    expect(s.points).toEqual([
      { t: 1699990000000, v: -0.02 },
      { t: 1700000000000, v: 0.01 },
    ]);
  });

  it('parses OKX open-interest history as USD notional', async () => {
    const fetcher = mockFetch({
      'open-interest-history': {
        code: '0',
        data: [
          ['1700000000000', '100', '1', '5000000'],
          ['1700086400000', '110', '1.1', '5500000'],
        ],
      },
    });
    const s = await fetchOpenInterestHistory('ETHUSDT', { interval: '1D' }, fetcher);
    expect(s.points.map((p) => p.v)).toEqual([5_000_000, 5_500_000]);
  });

  it('returns an empty series with a note for equities on crypto feeds', async () => {
    const s = await fetchFundingHistory('AAPL', {}, mockFetch({}));
    expect(s.points).toEqual([]);
    expect(s.note).toMatch(/crypto/i);
  });
});

describe('FINRA short interest', () => {
  it('maps consolidated short interest rows onto settlement timestamps', async () => {
    const fetcher = mockFetch({
      consolidatedShortInterest: [
        {
          symbolCode: 'AAPL',
          settlementDate: '2026-10-15',
          currentShortPositionQuantity: 100,
          previousShortPositionQuantity: 90,
          daysToCoverQuantity: 2.5,
          changePercent: 11.1,
          averageDailyVolumeQuantity: 40,
        },
        {
          symbolCode: 'AAPL',
          settlementDate: '2026-10-30',
          currentShortPositionQuantity: 120,
          previousShortPositionQuantity: 100,
          daysToCoverQuantity: 3.1,
          changePercent: 20,
          averageDailyVolumeQuantity: 38,
        },
      ],
    });
    const shares = await fetchShortInterest('AAPL', { fromMs: Date.UTC(2026, 0, 1) }, fetcher);
    expect(shares.points).toHaveLength(2);
    expect(shares.points[1].v).toBe(120);
    const dtc = await fetchDaysToCover('AAPL', { fromMs: Date.UTC(2026, 0, 1) }, fetcher);
    expect(dtc.points.map((p) => p.v)).toEqual([2.5, 3.1]);
  });

  it('returns an empty series with a note for crypto on the equity feed', async () => {
    const s = await fetchShortInterest('BINANCE:BTCUSDT', {}, mockFetch({}));
    expect(s.points).toEqual([]);
    expect(s.note).toMatch(/equit/i);
  });
});

describe('taker-delta feeds (CVD)', () => {
  const H = 3_600_000;
  const T0 = Date.UTC(2026, 11, 1);
  // Binance kline: [open, o, h, l, c, volume, closeTime, quoteVol, trades, takerBuyBase, takerBuyQuote, ignore]
  const kline = (open: number, vol: number, takerBuy: number) => [open, '1', '1', '1', '1', String(vol), open + H - 1, '0', 10, String(takerBuy), '0', '0'];

  it('derives spot delta (2 × taker buy − volume) from Binance klines, stamped at the bucket close, dropping the forming bucket', async () => {
    let seen = '';
    const fetcher = mockFetch({
      '/api/v3/klines': (url: string) => {
        seen = url;
        return [kline(T0, 10, 7), kline(T0 + H, 8, 2), kline(T0 + 2 * H, 5, 5)];
      },
    });
    const s = await fetchSpotDelta('COINBASE:BTC-USD', { interval: '1h', now: T0 + 2 * H + 60_000 }, fetcher);
    expect(seen).toContain('symbol=BTCUSDT');
    expect(seen).toContain('interval=1h');
    expect(s.kind).toBe('spotDelta');
    expect(s.source).toBe('binance');
    expect(s.unit).toBe('BTC');
    // 2·7 − 10 = 4, 2·2 − 8 = −4; the third bucket is still forming
    expect(s.points).toEqual([
      { t: T0 + H, v: 4 },
      { t: T0 + 2 * H, v: -4 },
    ]);
  });

  it('keeps a Binance pair that is already USD-stable quoted, and pages back to the requested start', async () => {
    const urls: string[] = [];
    const fetcher = mockFetch({
      '/api/v3/klines': (url: string) => {
        urls.push(url);
        const endTime = new URL(url).searchParams.get('endTime');
        // a full page of 1000 hourly buckets whose last open is at or before endTime
        const lastOpen = endTime ? Number(endTime) + 1 - H : T0 + 1999 * H;
        return Array.from({ length: 1000 }, (_, k) => kline(lastOpen - (999 - k) * H, 2, 1));
      },
    });
    const s = await fetchSpotDelta('BINANCE:ETHFDUSD', { interval: '1h', fromMs: T0, now: T0 + 2000 * H }, fetcher);
    expect(urls[0]).toContain('symbol=ETHFDUSD');
    expect(urls).toHaveLength(2);
    expect(s.points[0].t).toBe(T0 + H);
    expect(s.points.every((p) => p.v === 0)).toBe(true);
  });

  it('derives perp delta (buy − sell) from OKX contract taker volume in coin units', async () => {
    let seen = '';
    const fetcher = mockFetch({
      'taker-volume-contract': (url: string) => {
        seen = url;
        // newest first: [ts, sellVol, buyVol]
        return { code: '0', data: [[String(T0 + 2 * H), '1', '1'], [String(T0 + H), '3', '1'], [String(T0), '2', '5']] };
      },
    });
    const s = await fetchPerpDelta('BINANCE:BTCUSDT', { interval: '1h', now: T0 + 2 * H + 60_000 }, fetcher);
    expect(seen).toContain('instId=BTC-USDT-SWAP');
    expect(seen).toContain('period=1H');
    expect(seen).toContain('unit=0');
    expect(s.kind).toBe('perpDelta');
    expect(s.source).toBe('okx');
    expect(s.points).toEqual([
      { t: T0 + H, v: 3 },
      { t: T0 + 2 * H, v: -2 },
    ]);
  });

  it('uses UTC-aligned OKX periods for daily and longer charts, with calendar month ends', () => {
    expect(takerPeriodFor('1m')).toBe('5m');
    expect(takerPeriodFor('4h')).toBe('4H');
    expect(takerPeriodFor('1D')).toBe('1Dutc');
    expect(takerPeriodFor('3M')).toBe('1Mutc');
    expect(takerPeriodEnd(Date.UTC(2026, 1, 1), '1Mutc')).toBe(Date.UTC(2026, 2, 1));
    expect(takerPeriodEnd(T0, '1H')).toBe(T0 + H);
  });

  it('returns empty series with a note for non-crypto symbols', async () => {
    const spot = await fetchSpotDelta('AAPL', {}, mockFetch({}));
    const perp = await fetchPerpDelta('AAPL', {}, mockFetch({}));
    expect(spot.points).toEqual([]);
    expect(spot.note).toMatch(/crypto/i);
    expect(perp.points).toEqual([]);
    expect(perp.note).toMatch(/crypto/i);
  });
});
