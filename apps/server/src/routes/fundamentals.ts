import { SYMBOL_RE, fetchFundamentals } from '@meridian/data';
import { z } from 'zod';
import { HttpError, type ServerEnv, json, query, rateLimit } from '../http';

const qSchema = z.object({ symbol: z.string().regex(SYMBOL_RE, 'invalid symbol') });

/**
 * GET /api/fundamentals?symbol= — point-in-time EPS (TTM), shares outstanding, revenue (TTM) and equity from SEC EDGAR,
 * on today's share basis, for the Valuation study. Crypto and non-SEC symbols get empty series with a note.
 */
export async function fundamentalsRoute(req: Request, env: ServerEnv, fetcher: typeof fetch, now = Date.now()): Promise<Response> {
  rateLimit(req, 'fundamentals', 60, now);
  const q = query(req, qSchema);
  try {
    const series = await fetchFundamentals(q.symbol, { secUserAgent: env.SEC_USER_AGENT?.trim() || undefined, now, signal: req.signal }, fetcher);
    // filings land a few times a quarter
    return json({ ...series, serverTime: now }, { cache: 'public, s-maxage=21600, stale-while-revalidate=86400', headers: { 'X-Meridian-Provider': 'sec' } });
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
}
