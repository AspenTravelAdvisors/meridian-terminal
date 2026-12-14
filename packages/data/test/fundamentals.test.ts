import { beforeEach, describe, expect, it } from 'vitest';
import { type CompanyFacts, fetchFundamentals, knownAt, parseCompanyFacts, splitFactorAfter } from '../src/fundamentals';
import { resetSecCache } from '../src/news';

const mockFetch = (routes: Record<string, unknown>, seen: { url: string; ua: string | null }[] = []): typeof fetch =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, ua: new Headers(init?.headers).get('User-Agent') });
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) return new Response(`nope ${url}`, { status: 404 });
    return new Response(JSON.stringify(routes[key]), { status: 200 });
  }) as typeof fetch;

const UA = 'Meridian test contact@example.com';
const at = (filed: string) => knownAt(filed);

/** A calendar-year filer with a 2-for-1 split on 2024-09-03 (hand-built, values chosen to make the arithmetic obvious). */
const SPLIT = { t: Date.UTC(2024, 8, 3, 13, 30), ratio: 2 };

const f = (start: string | undefined, end: string, val: number, filed: string, accn = `acc-${filed}`) => ({ ...(start ? { start } : {}), end, val, accn, form: '10-Q', filed });

const ACME: CompanyFacts = {
  cik: 123,
  entityName: 'ACME CORP',
  facts: {
    dei: {
      EntityCommonStockSharesOutstanding: {
        units: {
          shares: [
            f(undefined, '2024-01-31', 100e6, '2024-02-10'),
            f(undefined, '2024-04-25', 99e6, '2024-05-01'),
            // two share classes on one cover page: summed
            f(undefined, '2024-07-25', 90e6, '2024-08-01'),
            f(undefined, '2024-07-25', 8e6, '2024-08-01'),
            f(undefined, '2025-01-31', 195e6, '2025-02-10'),
          ],
        },
      },
    },
    'us-gaap': {
      EarningsPerShareDiluted: {
        units: {
          'USD/shares': [
            f('2023-01-01', '2023-12-31', 4.0, '2024-02-10'),
            f('2024-01-01', '2024-03-31', 1.2, '2024-05-01'),
            f('2023-01-01', '2023-03-31', 1.0, '2024-05-01'),
            f('2024-01-01', '2024-06-30', 2.5, '2024-08-01'),
            f('2023-01-01', '2023-06-30', 2.1, '2024-08-01'),
            // a discrete quarter (not year-to-date) is not used for TTM
            f('2024-04-01', '2024-06-30', 1.3, '2024-08-01'),
            // after the split: the 10-K restates the prior year on the new share basis
            f('2024-01-01', '2024-12-31', 2.5, '2025-02-10'),
            f('2023-01-01', '2023-12-31', 2.0, '2025-02-10'),
          ],
        },
      },
      EarningsPerShareBasic: {
        units: {
          'USD/shares': [
            // diluted wins for a period both report
            f('2023-01-01', '2023-12-31', 4.1, '2024-02-10'),
            // basic fills a period diluted never reported
            f('2022-01-01', '2022-12-31', 3.0, '2023-02-10'),
          ],
        },
      },
      Revenues: {
        units: {
          USD: [
            f('2023-01-01', '2023-12-31', 1000, '2024-02-10'),
            f('2024-01-01', '2024-03-31', 300, '2024-05-01'),
            f('2023-01-01', '2023-03-31', 250, '2024-05-01'),
          ],
        },
      },
      StockholdersEquity: {
        units: {
          USD: [
            f(undefined, '2023-12-31', 500, '2024-02-10'),
            f(undefined, '2022-12-31', 450, '2024-02-10'),
            f(undefined, '2024-03-31', 520, '2024-05-01'),
          ],
        },
      },
    },
  },
};

describe('knownAt', () => {
  it('makes a filing count from the close of the next session (21:00 UTC the day after the filing date)', () => {
    expect(knownAt('2024-02-10')).toBe(Date.UTC(2024, 1, 11, 21));
  });
});

describe('splitFactorAfter', () => {
  it('multiplies the ratios of splits after the time', () => {
    const splits = [SPLIT, { t: Date.UTC(2025, 5, 1), ratio: 3 }];
    expect(splitFactorAfter(splits, Date.UTC(2024, 0, 1))).toBe(6);
    expect(splitFactorAfter(splits, Date.UTC(2024, 11, 1))).toBe(3);
    expect(splitFactorAfter(splits, Date.UTC(2026, 0, 1))).toBe(1);
  });
});

describe('parseCompanyFacts', () => {
  const r = parseCompanyFacts(ACME, [SPLIT]);

  it('builds trailing-twelve-month EPS point-in-time, on today’s share basis', () => {
    // FY + year-to-date − prior year-to-date; pre-split values ÷ 2
    expect(r.epsTtm).toEqual([
      { t: at('2023-02-10'), v: 1.5 }, // FY2022 basic 3.00 (diluted missing)
      { t: at('2024-02-10'), v: 2.0 }, // FY2023 diluted 4.00
      { t: at('2024-05-01'), v: 2.1 }, // 4.00 + 1.20 − 1.00
      { t: at('2024-08-01'), v: 2.2 }, // 4.00 + 2.50 − 2.10
      { t: at('2025-02-10'), v: 2.5 }, // FY2024 after the split
    ]);
  });

  it('sums share classes per cover page and scales pre-split counts up', () => {
    expect(r.shares).toEqual([
      { t: at('2024-02-10'), v: 200e6 },
      { t: at('2024-05-01'), v: 198e6 },
      { t: at('2024-08-01'), v: 196e6 },
      { t: at('2025-02-10'), v: 195e6 },
    ]);
  });

  it('builds TTM revenue and uses the latest balance-sheet equity', () => {
    expect(r.revenueTtm).toEqual([
      { t: at('2024-02-10'), v: 1000 },
      { t: at('2024-05-01'), v: 1050 },
    ]);
    expect(r.equity).toEqual([
      { t: at('2024-02-10'), v: 500 },
      { t: at('2024-05-01'), v: 520 },
    ]);
  });

  it('never uses a value before it was filed (no look-ahead)', () => {
    for (const s of [r.epsTtm, r.shares, r.revenueTtm, r.equity]) for (let k = 1; k < s.length; k++) expect(s[k].t).toBeGreaterThan(s[k - 1].t);
    // the restated FY2023 (2.00, filed 2025) must not rewrite the 2024 points
    expect(r.epsTtm.find((p) => p.t === at('2024-02-10'))?.v).toBe(2.0);
  });

  it('uses the latest filed version of a period once it is known (restatements)', () => {
    const restated: CompanyFacts = {
      cik: 1,
      entityName: 'R',
      facts: {
        'us-gaap': {
          EarningsPerShareDiluted: {
            units: { 'USD/shares': [f('2023-01-01', '2023-12-31', 4.0, '2024-02-10'), f('2023-01-01', '2023-12-31', 3.6, '2024-04-15', 'amend')] },
          },
        },
      },
    };
    expect(parseCompanyFacts(restated).epsTtm).toEqual([
      { t: at('2024-02-10'), v: 4.0 },
      { t: at('2024-04-15'), v: 3.6 },
    ]);
  });

  it('notes filers that report outside us-gaap in USD', () => {
    const ifrs: CompanyFacts = { cik: 2, entityName: 'FOREIGN PLC', facts: { 'ifrs-full': { Revenue: { units: { EUR: [f('2023-01-01', '2023-12-31', 5, '2024-03-01')] } } } } };
    const out = parseCompanyFacts(ifrs);
    expect(out.epsTtm).toEqual([]);
    expect(out.notes.join(' ')).toMatch(/IFRS|us-gaap/i);
  });
});

describe('fetchFundamentals', () => {
  beforeEach(() => resetSecCache());

  const routes = {
    'company_tickers.json': { '0': { cik_str: 123, ticker: 'ACME', title: 'ACME CORP' } },
    'companyfacts/CIK0000000123.json': ACME,
    'finance/chart/ACME': { chart: { result: [{ meta: { symbol: 'ACME' }, indicators: { quote: [{}] }, events: { splits: { x: { date: SPLIT.t / 1000, numerator: 2, denominator: 1 } } } }], error: null } },
  };

  it('fetches EDGAR company facts with the SEC user agent and Yahoo split history', async () => {
    const seen: { url: string; ua: string | null }[] = [];
    const r = await fetchFundamentals('ACME', { secUserAgent: UA }, mockFetch(routes, seen));
    expect(r.source).toBe('sec');
    expect(r.name).toBe('ACME CORP');
    expect(r.splits).toEqual([SPLIT]);
    expect(r.epsTtm.at(-1)).toEqual({ t: at('2025-02-10'), v: 2.5 });
    expect(seen.filter((s) => s.url.includes('sec.gov')).every((s) => s.ua === UA)).toBe(true);
  });

  it('says split history is missing and keeps going when Yahoo fails', async () => {
    const { 'finance/chart/ACME': _drop, ...noYahoo } = routes;
    const r = await fetchFundamentals('ACME', { secUserAgent: UA }, mockFetch(noYahoo));
    expect(r.splits).toEqual([]);
    expect(r.epsTtm.length).toBeGreaterThan(0);
    expect(r.notes.join(' ')).toMatch(/split/i);
  });

  it('returns a note, not an error, for a registrant without financial statements (an ETF)', async () => {
    const etf = { ...routes, 'company_tickers.json': { '0': { cik_str: 884394, ticker: 'SPY', title: 'SPDR S&P 500 ETF TRUST' } } };
    let unhandled = 0;
    const onUnhandled = () => unhandled++;
    process.on('unhandledRejection', onUnhandled);
    try {
      const r = await fetchFundamentals('SPY', { secUserAgent: UA }, mockFetch(etf));
      expect(r.epsTtm).toEqual([]);
      expect(r.notes.join(' ')).toMatch(/no financial statements/);
      await new Promise((res) => setTimeout(res, 10));
      expect(unhandled).toBe(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('returns an empty series with a note for crypto, unknown tickers and a missing user agent', async () => {
    const crypto = await fetchFundamentals('BINANCE:BTCUSDT', { secUserAgent: UA }, mockFetch(routes));
    expect(crypto.epsTtm).toEqual([]);
    expect(crypto.notes.join(' ')).toMatch(/US-listed/);
    const unknown = await fetchFundamentals('ZZZZ', { secUserAgent: UA }, mockFetch(routes));
    expect(unknown.notes.join(' ')).toMatch(/not an SEC registrant/);
    const noUa = await fetchFundamentals('ACME', {}, mockFetch(routes));
    expect(noUa.notes.join(' ')).toMatch(/SEC_USER_AGENT/);
  });
});
