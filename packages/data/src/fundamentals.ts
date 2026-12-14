import { cikFor } from './news';
import { cryptoBase, equityTicker } from './positioning';
import { ProviderError, getJson } from './providers/http';
import { yahooSplits } from './providers/yahoo';

/**
 * Company fundamentals from SEC EDGAR XBRL "company facts" (free, no key; SEC asks for a contact in the User-Agent).
 *
 * Every series is POINT-IN-TIME: a value counts from the close of the session after the filing that reported it (`knownAt`),
 * and a later filing that restates a period replaces it only from that later filing on. Values are put on TODAY's share basis with the
 * split history, so they line up with split-adjusted bars: per-share figures (EPS) are divided by the splits that came
 * after the filing, share counts multiplied.
 *
 * The chart turns these into valuation ratios with the bar's close (engine study `valuation`).
 */

export interface FundamentalPoint {
  t: number;
  v: number;
}

export interface Split {
  t: number;
  /** new shares per old share (2 = 2-for-1) */
  ratio: number;
}

export interface FundamentalsSeries {
  symbol: string;
  source: 'sec';
  name?: string;
  cik?: number;
  /** diluted EPS, trailing twelve months, USD per share (today's share basis) */
  epsTtm: FundamentalPoint[];
  /** common shares outstanding from the filing cover page, all classes summed (today's share basis) */
  shares: FundamentalPoint[];
  /** revenue, trailing twelve months, USD */
  revenueTtm: FundamentalPoint[];
  /** stockholders' equity at the latest balance-sheet date, USD */
  equity: FundamentalPoint[];
  /** splits used to normalise the share basis */
  splits: Split[];
  notes: string[];
}

interface XbrlFact {
  start?: string;
  end: string;
  val: number;
  accn: string;
  form?: string;
  filed: string;
  fy?: number;
  fp?: string;
  frame?: string;
}

export interface CompanyFacts {
  cik: number;
  entityName: string;
  facts: Record<string, Record<string, { label?: string; units: Record<string, XbrlFact[]> }>>;
}

const DAY = 86_400_000;
/**
 * 21:00 UTC the day after the filing date: at or after the US close of that next session. Daily bars are stamped at the
 * open and `alignEvents` lets a bar see events up to its stamp + 24 h, so anything earlier would leak a filing made after
 * the close onto that day's own bar. Intraday bars therefore see a filing from the end of the next session (conservative).
 */
const NEXT_CLOSE_MS = DAY + 21 * 3_600_000;

const filedDay = (filed: string): number => {
  const [y, m, d] = filed.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** When a filing's data may be used: after the close of the session following its filing date. */
export function knownAt(filed: string): number {
  return filedDay(filed) + NEXT_CLOSE_MS;
}

/** Share basis of a filing: splits effective on or before the filing date are already reflected in it. */
const basisAt = (filed: string): number => filedDay(filed) + DAY - 1;

/** Product of the ratios of splits after `t` (what converts a value reported at `t` to today's share basis). */
export function splitFactorAfter(splits: readonly Split[], t: number): number {
  let f = 1;
  for (const s of splits) if (s.t > t) f *= s.ratio;
  return f;
}

const EPS_TAGS = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'EarningsPerShareBasic'];
const REVENUE_TAGS = [
  'Revenues',
  'RevenueFromContractWithCustomerExcludingAssessedTax',
  'RevenueFromContractWithCustomerIncludingAssessedTax',
  'SalesRevenueNet',
  'SalesRevenueGoodsNet',
  'RevenuesNetOfInterestExpense',
];
const EQUITY_TAGS = ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'];

const dayNum = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

interface Dated {
  /** period start day (durations only) */
  start: number;
  end: number;
  val: number;
  known: number;
  /** time whose share basis the value is on (see `basisAt`) */
  basis: number;
}

/** Facts of the first tag that has them, then other tags only for periods no earlier tag reported. */
function mergedFacts(gaap: CompanyFacts['facts'][string] | undefined, tags: readonly string[], unit: string, duration: boolean): Dated[] {
  const out: Dated[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const list = gaap?.[tag]?.units?.[unit];
    if (!list) continue;
    const mine = new Set<string>();
    for (const x of list) {
      if (!Number.isFinite(x.val) || !x.end || !x.filed) continue;
      if (duration !== !!x.start) continue;
      const key = `${x.start ?? ''}|${x.end}`;
      if (seen.has(key)) continue;
      mine.add(key);
      out.push({ start: x.start ? dayNum(x.start) : NaN, end: dayNum(x.end), val: x.val, known: knownAt(x.filed), basis: basisAt(x.filed) });
    }
    for (const k of mine) seen.add(k);
  }
  return out.sort((a, b) => a.known - b.known);
}

/** Group a sorted fact list into batches that became known at the same time. */
function* byKnown<T extends { known: number }>(facts: readonly T[]): Generator<[number, T[]]> {
  for (let k = 0; k < facts.length; ) {
    const t = facts[k].known;
    const batch: T[] = [];
    while (k < facts.length && facts[k].known === t) batch.push(facts[k++]);
    yield [t, batch];
  }
}

/** Append unless it repeats the last value. */
function pushPoint(out: FundamentalPoint[], t: number, v: number): void {
  if (!Number.isFinite(v)) return;
  if (out.length && out[out.length - 1].v === v) return;
  out.push({ t, v });
}

const isAnnual = (p: Dated) => p.end - p.start >= 350 && p.end - p.start <= 380;
const near = (a: number, b: number, tol = 10) => Math.abs(a - b) <= tol;

/**
 * Trailing twelve months from the periods known so far: latest fiscal year + the year-to-date after it − the same
 * year-to-date a year earlier. Falls back to the fiscal year alone when no later year-to-date (or no comparable) exists.
 */
function ttmOf(periods: Iterable<Dated>): number {
  const list = [...periods];
  let fy: Dated | undefined;
  for (const p of list) if (isAnnual(p) && (!fy || p.end > fy.end)) fy = p;
  if (!fy) return NaN;
  let ytd: Dated | undefined;
  for (const p of list) if (near(p.start, fy.end + 1) && p.end > fy.end && !isAnnual(p) && (!ytd || p.end > ytd.end)) ytd = p;
  if (!ytd) return fy.val;
  const len = ytd.end - ytd.start;
  const prior = list.find((p) => near(p.start, fy.start) && near(p.end, ytd.end - 364, 12) && near(p.end - p.start, len));
  return prior ? fy.val + ytd.val - prior.val : fy.val;
}

/** Point-in-time TTM series; `perShare` divides by later splits, otherwise values are not split-sensitive. */
function ttmSeries(facts: Dated[], splits: readonly Split[], perShare: boolean): FundamentalPoint[] {
  const known = new Map<string, Dated>();
  const out: FundamentalPoint[] = [];
  for (const [t, batch] of byKnown(facts)) {
    for (const f of batch) {
      const val = perShare ? f.val / splitFactorAfter(splits, f.basis) : f.val;
      known.set(`${f.start}|${f.end}`, { ...f, val });
    }
    pushPoint(out, t, ttmOf(known.values()));
  }
  return out;
}

/** Point-in-time "latest balance-sheet date" series of instant facts. */
function instantSeries(facts: Dated[]): FundamentalPoint[] {
  const byEnd = new Map<number, number>();
  const out: FundamentalPoint[] = [];
  for (const [t, batch] of byKnown(facts)) {
    for (const f of batch) byEnd.set(f.end, f.val);
    pushPoint(out, t, byEnd.get(Math.max(...byEnd.keys())) as number);
  }
  return out;
}

/** Cover-page share counts: classes reported on one filing for the same date are summed, then normalised to today's basis. */
function sharesFacts(list: XbrlFact[] | undefined, splits: readonly Split[]): Dated[] {
  const groups = new Map<string, { end: number; known: number; basis: number; vals: Set<number> }>();
  for (const x of list ?? []) {
    if (!Number.isFinite(x.val) || !(x.val > 0) || !x.end || !x.filed || x.start) continue;
    const key = `${x.accn}|${x.end}`;
    const g = groups.get(key) ?? { end: dayNum(x.end), known: knownAt(x.filed), basis: basisAt(x.filed), vals: new Set<number>() };
    g.vals.add(x.val);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      let sum = 0;
      for (const v of g.vals) sum += v;
      return { start: NaN, end: g.end, known: g.known, basis: g.basis, val: sum * splitFactorAfter(splits, g.basis) };
    })
    .sort((a, b) => a.known - b.known);
}

/** Turn an EDGAR company-facts document into point-in-time series (pure; see the module comment). */
export function parseCompanyFacts(cf: CompanyFacts, splits: readonly Split[] = []): Omit<FundamentalsSeries, 'symbol' | 'source' | 'splits'> {
  const notes: string[] = [];
  const gaap = cf.facts?.['us-gaap'];
  const dei = cf.facts?.dei;
  if (!gaap) notes.push('This company does not file in us-gaap (for example IFRS filers); valuation data is unavailable.');
  const epsTtm = ttmSeries(mergedFacts(gaap, EPS_TAGS, 'USD/shares', true), splits, true);
  const revenueTtm = ttmSeries(mergedFacts(gaap, REVENUE_TAGS, 'USD', true), splits, false);
  const equity = instantSeries(mergedFacts(gaap, EQUITY_TAGS, 'USD', false));
  let sharesList = dei?.EntityCommonStockSharesOutstanding?.units?.shares;
  if (!sharesList?.length) sharesList = gaap?.CommonStockSharesOutstanding?.units?.shares;
  const shares = instantSeries(sharesFacts(sharesList, splits));
  if (gaap && !epsTtm.length) notes.push('No USD earnings per share in this company’s filings.');
  if (gaap && !shares.length) notes.push('No shares-outstanding figure in this company’s filings.');
  return { name: cf.entityName, cik: cf.cik, epsTtm, shares, revenueTtm, equity, notes };
}

const empty = (symbol: string, note: string): FundamentalsSeries => ({
  symbol,
  source: 'sec',
  epsTtm: [],
  shares: [],
  revenueTtm: [],
  equity: [],
  splits: [],
  notes: [note],
});

/**
 * Point-in-time fundamentals for a US-listed stock. Split history comes from Yahoo unless `splits` is given; without it
 * the series stay on each filing's own share basis and a note says so.
 */
export async function fetchFundamentals(
  symbol: string,
  opts: { secUserAgent?: string; splits?: Split[]; now?: number; signal?: AbortSignal } = {},
  fetcher: typeof fetch = fetch,
): Promise<FundamentalsSeries> {
  const ticker = cryptoBase(symbol) ? null : equityTicker(symbol);
  if (!ticker) return empty(symbol, 'Valuation data covers US-listed stocks that file with the SEC.');
  if (!opts.secUserAgent) return empty(symbol, 'Valuation data is off: set SEC_USER_AGENT on the server (SEC requires a contact in the User-Agent).');
  const now = opts.now ?? Date.now();
  const cik = await cikFor(ticker, opts.secUserAgent, fetcher, now, opts.signal);
  if (cik === null) return empty(symbol, `${ticker} is not an SEC registrant; valuation data is unavailable.`);
  const notes: string[] = [];
  // both requests run together; each settles on its own so neither can reject unobserved
  const [factsR, splitsR] = await Promise.allSettled([
    getJson<CompanyFacts>('sec', `https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`, fetcher, {
      headers: { 'User-Agent': opts.secUserAgent },
      timeoutMs: 15_000,
      signal: opts.signal,
    }),
    opts.splits ? Promise.resolve(opts.splits) : yahooSplits(ticker, fetcher, opts.signal),
  ]);
  if (factsR.status === 'rejected') {
    // funds and trusts (ETFs) have a CIK but no XBRL financial statements
    if (factsR.reason instanceof ProviderError && factsR.reason.status === 404) return empty(symbol, `${ticker} has no financial statements on EDGAR (funds and ETFs do not); valuation data is unavailable.`);
    throw factsR.reason;
  }
  let splits: Split[] = [];
  if (splitsR.status === 'fulfilled') splits = splitsR.value;
  else notes.push('Split history is unavailable, so values from before a stock split may be off by the split ratio.');
  const parsed = parseCompanyFacts(factsR.value, splits);
  return { symbol, source: 'sec', ...parsed, splits, notes: [...notes, ...parsed.notes] };
}
