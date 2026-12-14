import { resetSecCache } from '@meridian/data';
import { describe, expect, it } from 'vitest';
import { handle } from '../src';

const env = {};
const noNet = (async () => new Response('offline', { status: 503 })) as unknown as typeof fetch;
const get = (path: string, headers: Record<string, string> = {}) => handle(new Request(`http://localhost${path}`, { headers }), env, noNet);
const post = (path: string, body: unknown) =>
  handle(new Request(`http://localhost${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, noNet);

describe('API', () => {
  it('health reports the rule-based analyst without a key', async () => {
    const r = await get('/api/health');
    expect(await r.json()).toMatchObject({ ok: true, analyst: 'rule-based', providers: { okx: true, finra: true } });
  });
  it('serves rated news events from the built-in calendar without SEC, and filings with it', async () => {
    const r = await get(`/api/news?symbol=JPM&from=${Date.UTC(2023, 0, 1)}&to=${Date.UTC(2023, 11, 31)}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toMatch(/s-maxage=3600/);
    const j = (await r.json()) as { events: { scope: string; headline: string }[]; notes: string[] };
    expect(j.events.some((e) => e.scope === 'industry' && e.headline.includes('Silicon Valley Bank'))).toBe(true);
    expect(j.notes.join(' ')).toMatch(/SEC_USER_AGENT/);
    const sec = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('company_tickers')) return new Response(JSON.stringify({ '0': { cik_str: 19617, ticker: 'JPM' } }));
      if (url.includes('CIK0000019617'))
        return new Response(
          JSON.stringify({
            sic: '6021',
            filings: { recent: { accessionNumber: ['1-2'], filingDate: ['2023-04-14'], acceptanceDateTime: ['2023-04-14T06:46:00.000Z'], form: ['8-K'], items: ['2.02'], primaryDocument: ['e.htm'] } },
          }),
        );
      return new Response('offline', { status: 503 });
    }) as unknown as typeof fetch;
    const r2 = await handle(new Request(`http://localhost/api/news?symbol=JPM&from=${Date.UTC(2023, 0, 1)}&to=${Date.UTC(2023, 11, 31)}`), { SEC_USER_AGENT: 'Meridian test ops@example.com' }, sec);
    const j2 = (await r2.json()) as { events: { source: string; headline: string }[]; sources: string[] };
    expect(j2.sources).toContain('sec');
    expect(j2.events.find((e) => e.source === 'sec')?.headline).toBe('8-K: Earnings release');
    expect((await get('/api/news?symbol=%3Cbad%3E')).status).toBe(400);
  });
  it('serves positioning series and rejects bad kinds', async () => {
    const funding = {
      code: '0',
      data: [{ fundingTime: '1700000000000', fundingRate: '0.0001', realizedRate: '0.0001' }],
    };
    const finra = [
      {
        symbolCode: 'AAPL',
        settlementDate: '2026-10-30',
        currentShortPositionQuantity: 100,
        previousShortPositionQuantity: 90,
        daysToCoverQuantity: 2.5,
        changePercent: 11,
        averageDailyVolumeQuantity: 40,
      },
    ];
    const fetcher = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('funding-rate-history')) return new Response(JSON.stringify(funding), { status: 200 });
      if (url.includes('consolidatedShortInterest')) return new Response(JSON.stringify(finra), { status: 200 });
      return new Response('offline', { status: 503 });
    }) as unknown as typeof fetch;
    const c = await handle(new Request('http://localhost/api/positioning?symbol=BINANCE:BTCUSDT&kind=funding'), env, fetcher);
    expect(c.status).toBe(200);
    const cj = (await c.json()) as { points: { v: number }[]; source: string };
    expect(cj.source).toBe('okx');
    expect(cj.points[0].v).toBeCloseTo(0.01);
    const e = await handle(new Request('http://localhost/api/positioning?symbol=AAPL&kind=shortInterest'), env, fetcher);
    expect(((await e.json()) as { points: unknown[] }).points).toHaveLength(1);
    expect((await get('/api/positioning?symbol=AAPL&kind=nope')).status).toBe(400);
  });
  it('serves spot and perp taker delta for the CVD studies with a short CDN cache', async () => {
    const t0 = Date.UTC(2026, 0, 1);
    const fetcher = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/v3/klines')) return new Response(JSON.stringify([[t0, '1', '1', '1', '1', '10', t0 + 3_599_999, '0', 5, '7', '0', '0']]));
      if (url.includes('taker-volume-contract')) return new Response(JSON.stringify({ code: '0', data: [[String(t0), '2', '5']] }));
      return new Response('offline', { status: 503 });
    }) as unknown as typeof fetch;
    const spot = await handle(new Request('http://localhost/api/positioning?symbol=BINANCE:BTCUSDT&kind=spotDelta&interval=1h'), env, fetcher);
    expect(spot.status).toBe(200);
    expect(spot.headers.get('Cache-Control')).toMatch(/s-maxage=60/);
    expect(((await spot.json()) as { points: { v: number }[] }).points.map((p) => p.v)).toEqual([4]);
    const perp = await handle(new Request('http://localhost/api/positioning?symbol=BINANCE:BTCUSDT&kind=perpDelta&interval=1h'), env, fetcher);
    expect(((await perp.json()) as { points: { v: number }[]; source: string }).points.map((p) => p.v)).toEqual([3]);
  });
  it('serves point-in-time fundamentals from SEC company facts', async () => {
    resetSecCache();
    const facts = {
      cik: 320193,
      entityName: 'APPLE INC',
      facts: {
        dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2025-10-17', val: 15e9, accn: 'a', filed: '2025-10-31' }] } } },
        'us-gaap': { EarningsPerShareDiluted: { units: { 'USD/shares': [{ start: '2024-09-29', end: '2025-09-27', val: 7.46, accn: 'a', filed: '2025-10-31' }] } } },
      },
    };
    const fetcher = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('company_tickers.json')) return new Response(JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' } }), { status: 200 });
      if (url.includes('companyfacts/CIK0000320193.json')) return new Response(JSON.stringify(facts), { status: 200 });
      if (url.includes('finance/chart/AAPL')) return new Response(JSON.stringify({ chart: { result: [{ meta: { symbol: 'AAPL' }, indicators: { quote: [{}] } }], error: null } }), { status: 200 });
      return new Response('offline', { status: 503 });
    }) as unknown as typeof fetch;
    const r = await handle(new Request('http://localhost/api/fundamentals?symbol=AAPL'), { SEC_USER_AGENT: 'Meridian test contact@example.com' }, fetcher);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toMatch(/s-maxage/);
    const j = (await r.json()) as { epsTtm: { v: number }[]; shares: { v: number }[]; name: string };
    expect(j.name).toBe('APPLE INC');
    expect(j.epsTtm[0].v).toBe(7.46);
    expect(j.shares[0].v).toBe(15e9);
    const off = (await (await get('/api/fundamentals?symbol=AAPL')).json()) as { notes: string[] };
    expect(off.notes.join(' ')).toMatch(/SEC_USER_AGENT/);
    expect((await get('/api/fundamentals?symbol=%3Cx%3E')).status).toBe(400);
  });
  it('serves simulated bars in wire format with CDN caching', async () => {
    const r = await get('/api/bars?symbol=SIM:DEMO&interval=1D&limit=50');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toMatch(/s-maxage/);
    const j = (await r.json()) as { bars: number[][]; simulated: boolean; symbol: string };
    expect(j.simulated).toBe(true);
    expect(j.symbol).toBe('SIM:DEMO');
    expect(j.bars).toHaveLength(50);
    expect(j.bars[0]).toHaveLength(6);
  });
  it('serves ratio charts of two symbols, and scans them like any symbol', async () => {
    const r = await get(`/api/bars?symbol=${encodeURIComponent('sim:demo / sim:trend')}&interval=1D&limit=50`);
    expect(r.status).toBe(200);
    const j = (await r.json()) as { bars: number[][]; symbol: string; components: { symbol: string }[] };
    expect(j.symbol).toBe('SIM:DEMO/SIM:TREND');
    expect(j.components.map((c) => c.symbol)).toEqual(['SIM:DEMO', 'SIM:TREND']);
    expect(j.bars).toHaveLength(50);
    expect((await get(`/api/bars?symbol=${encodeURIComponent('SIM:DEMO//SIM:TREND')}`)).status).toBe(400);
    const s = await post('/api/scan', { symbols: ['SIM:DEMO/SIM:TREND'], interval: '1D', lookback: 50 });
    expect(((await s.json()) as { rows: unknown[] }).rows).toHaveLength(1);
  });
  it('validates input and reports provider failures honestly', async () => {
    expect((await get('/api/bars?symbol=<script>')).status).toBe(400);
    expect((await get('/api/bars?symbol=AAPL&interval=7m')).status).toBe(400);
    const r = await get('/api/bars?symbol=AAPL');
    expect(r.status).toBe(502);
    expect(((await r.json()) as { error: string }).error).toMatch(/all providers failed/);
  });
  it('runs the screener and MTF matrix server-side', async () => {
    const s = await post('/api/scan', { symbols: ['SIM:DEMO', 'SIM:TREND'], interval: '1D', lookback: 50 });
    const sj = (await s.json()) as { rows: { symbol: string; statuses: Record<string, unknown>; signals: unknown[] }[] };
    expect(sj.rows).toHaveLength(2);
    expect(sj.rows[0].statuses['td-sequential']).toBeTruthy();
    const m = await post('/api/matrix', { symbols: ['SIM:DEMO'], intervals: ['1D', '1W'] });
    const mj = (await m.json()) as { cells: { cell?: { label: string } }[] };
    expect(mj.cells).toHaveLength(2);
    expect(mj.cells[0].cell?.label).toBeTruthy();
    expect((await post('/api/scan', { symbols: ['SIM:DEMO'], studies: [{ id: 'nope' }] })).status).toBe(400);
  });
  it('screens with an exhaustion template, fetching the weekly bars its rules read', async () => {
    const { EXHAUSTION_TEMPLATES } = await import('@meridian/engine');
    for (const t of EXHAUSTION_TEMPLATES) {
      const s = await post('/api/scan', { symbols: ['SIM:DEMO', 'SIM:CHOP'], interval: t.interval, lookback: 400, rules: t.rules });
      expect(s.status).toBe(200);
      const sj = (await s.json()) as { rows: { error?: string; signals: { id: string; study: string; barsAgo: number }[] }[] };
      expect(sj.rows.map((r) => r.error)).toEqual([undefined, undefined]);
      for (const r of sj.rows) for (const g of r.signals.filter((x) => x.study === 'rules')) expect(g.id).toBe(t.side === 'long' ? 'RULE_LONG_ENTRY' : 'RULE_SHORT_ENTRY');
    }
    // a template that can't be parsed is rejected, not ignored
    expect((await post('/api/scan', { symbols: ['SIM:DEMO'], rules: { trigger: 'sometimes' } })).status).toBe(400);
  });
  it('screens with every exhaustion template at once, tagging each entry with its template', async () => {
    const { EXHAUSTION_TEMPLATES } = await import('@meridian/engine');
    const ids = EXHAUSTION_TEMPLATES.map((t) => t.id);
    const s = await post('/api/scan', { symbols: ['SIM:DEMO', 'SIM:CHOP'], interval: '1D', lookback: 400, studies: [], templates: ids });
    expect(s.status).toBe(200);
    const sj = (await s.json()) as { rows: { error?: string; signals: { id: string; study: string; template?: string }[] }[] };
    expect(sj.rows.map((r) => r.error)).toEqual([undefined, undefined]);
    for (const r of sj.rows) for (const g of r.signals) {
      expect(g.study).toBe('template');
      expect(ids).toContain(g.template);
    }
    expect((await post('/api/scan', { symbols: ['SIM:DEMO'], templates: ['nope'] })).status).toBe(400);
  });
  it('reruns a Signal Tester test read-only and reproducibly', async () => {
    const strategy = { exitOnOpposite: true, stop: 'level', stopPct: 5, atrMult: 2, atrLength: 14, timeStopBars: 20, takeProfitPct: 0, feesBps: 2, slippageBps: 3, entryAt: 'nextOpen', allowShort: false };
    const qs = `symbol=SIM:DEMO&interval=1D&study=td-sequential&signals=SEQ_BUY_SETUP_9,SEQ_SELL_SETUP_9&horizons=1,5,20&bars=800&strategy=${encodeURIComponent(JSON.stringify(strategy))}`;
    const a = await get(`/api/tester?${qs}`);
    expect(a.status).toBe(200);
    const aj = (await a.json()) as { schema: string; replay: string; runs: { hashes: { run: string }; data: { bars: number; toT: number; provider: string }; spec: { studyConfig: Record<string, unknown> }; strategy: { equity: unknown[] } }[] };
    expect(aj.schema).toBe('meridian.test-export/1');
    const run = aj.runs[0];
    expect(run.data.provider).toBe('sim');
    expect(run.strategy.equity).toHaveLength(run.data.bars);
    expect(a.headers.get('x-meridian-run')).toBe(run.hashes.run);
    // the replay link pins the window and reproduces the run exactly
    const b = await get(aj.replay);
    const bj = (await b.json()) as typeof aj;
    expect(bj.runs[0].hashes.run).toBe(run.hashes.run);
    // identical apart from the bar count asked for (the original asked for 800 and dropped the forming bar)
    expect({ ...bj.runs[0], data: { ...bj.runs[0].data, requestedBars: 0 } }).toEqual({ ...run, data: { ...run.data, requestedBars: 0 } });
    const csv = await get(`${aj.replay}&format=csv&part=equity`);
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect((await csv.text()).split('\n')[0]).toBe('run_hash,symbol,date,equity,buy_hold,equity_value');
    expect((await get('/api/tester?symbol=SIM:DEMO&study=nope&signals=X')).status).toBe(400);
    expect((await get('/api/tester?symbol=SIM:DEMO&study=td-sequential&signals=X&cfg={bad')).status).toBe(400);
    expect((await post('/api/tester', {})).status).toBe(405);
    // an evaluation window and a walk-forward
    const w = (await (await get(`/api/tester?${qs}&from=2025-01-01&until=2025-12-31`)).json()) as { replay: string; runs: { data: { evaluated: { from: string; to: string } }; strategy: { equity: unknown[] } }[] };
    expect(w.runs[0].data.evaluated).toMatchObject({ from: '2025-01-01', to: '2025-12-31' });
    expect(w.replay).toMatch(/from=2025-01-01&until=2025-12-31/);
    expect((await get(`/api/tester?${qs}&from=2099-01-01`)).status).toBe(422);
    const wf = { trainYears: 1, testYears: 1, metricHorizon: 5, minEvents: 1, param: { key: 'setupLength', values: [8, 9] } };
    const f = (await (await get(`/api/tester?${qs}&wf=${encodeURIComponent(JSON.stringify(wf))}`)).json()) as { schema: string; folds: unknown[]; trials: number };
    expect(f.schema).toBe('meridian.walk-forward/1');
    expect(f.trials).toBe(f.folds.length * 2);
    // combined rules with a weekly condition, replayed exactly
    const rules = { trigger: 'rising', longEntry: { combine: 'all', conditions: [{ kind: 'signal', study: 'td-sequential', signal: 'SEQ_BUY_SETUP_9', withinBars: 0 }, { kind: 'compare', interval: '1W', left: { kind: 'price', field: 'c' }, op: '>', right: { kind: 'line', study: 'sma', cfg: { length: 10 }, output: 'ma' } }] } };
    const ru = (await (await get(`/api/tester?symbol=SIM:DEMO&interval=1D&study=rules&bars=800&horizons=5&rules=${encodeURIComponent(JSON.stringify(rules))}`)).json()) as typeof aj & { runs: { data: { aux?: { interval: string }[] } }[] };
    expect(ru.runs[0].data.aux?.[0].interval).toBe('1W');
    expect(((await (await get(ru.replay)).json()) as typeof aj).runs[0].hashes.run).toBe(ru.runs[0].hashes.run);
    expect((await get('/api/tester?symbol=SIM:DEMO&study=rules')).status).toBe(400);
  });
  it('holdings screenshot reader explains it needs a key and validates the image', async () => {
    const png = 'A'.repeat(200);
    const r = await post('/api/holdings/extract', { image: png, mediaType: 'image/png' });
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: string }).error).toMatch(/ANTHROPIC_API_KEY/);
    expect((await post('/api/holdings/extract', { image: png, mediaType: 'image/tiff' })).status).toBe(400);
    expect((await post('/api/holdings/extract', { image: 'x', mediaType: 'image/png' })).status).toBe(400);
  });
  it('falls back to a deterministic rule-based briefing', async () => {
    const r = await post('/api/analyst', { symbol: 'SIM:DEMO', interval: '1D', context: { simulated: true, chips: [{ text: 'B-Setup 7', dir: 'bull' }], recentSignals: [{ id: 'SEQ_BUY_SETUP_9', barsAgo: 2, dir: 'bull' }] } });
    expect(r.headers.get('x-meridian-analyst')).toBe('rule-based');
    const t = await r.text();
    expect(t).toMatch(/Simulated data/);
    expect(t).toMatch(/not investment advice/);
  });
  it('404s unknown routes, 405s wrong methods, and only reflects allowed origins', async () => {
    expect((await get('/api/nope')).status).toBe(404);
    expect((await get('/api/scan')).status).toBe(405);
    expect((await get('/api/health', { origin: 'https://evil.example' })).headers.get('access-control-allow-origin')).toBeNull();
    expect((await get('/api/health', { origin: 'http://localhost' })).headers.get('access-control-allow-origin')).toBe('http://localhost');
  });
});

import { assertPublicHttps, isPrivateAddress, notifyRoute } from '../src/routes/notify';
describe('notify SSRF guard', () => {
  it('rejects private, non-https and credentialed targets', async () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '::1', '::ffff:10.0.0.1', 'fd00::1']) expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    const pub = async () => ['93.184.216.34'];
    await expect(assertPublicHttps('http://example.com/hook', pub)).rejects.toThrow(/https/);
    await expect(assertPublicHttps('https://user:pw@example.com/', pub)).rejects.toThrow(/credentials/);
    await expect(assertPublicHttps('https://169.254.169.254/latest', pub)).rejects.toThrow(/private/);
    await expect(assertPublicHttps('https://rebind.example/', async () => ['10.0.0.5'])).rejects.toThrow(/private/);
    await expect(assertPublicHttps('https://hooks.example.com/x', pub)).resolves.toBeInstanceOf(URL);
  });
});

describe('notify email recipients', () => {
  const sent: string[] = [];
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)).to[0]);
    return new Response('{}', { status: 200 });
  }) as unknown as typeof fetch;
  const post = (to: string, ip: string) =>
    new Request('https://app.test/api/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ channel: 'email', to, subject: 's', text: 't' }),
    });
  const env = { RESEND_API_KEY: 'test-key', ALERT_EMAIL_TO: 'Me@Example.com, alerts@example.org' };

  it('sends only to addresses in ALERT_EMAIL_TO (case-insensitive)', async () => {
    const r = await notifyRoute(post('me@example.com', '203.0.113.1'), env, fakeFetch);
    expect(r.status).toBe(200);
    expect(sent).toEqual(['me@example.com']);
  });

  it('refuses any other recipient without calling the mail API', async () => {
    sent.length = 0;
    await expect(notifyRoute(post('stranger@example.net', '203.0.113.2'), env, fakeFetch)).rejects.toMatchObject({ status: 403 });
    expect(sent).toEqual([]);
  });

  it('is off when ALERT_EMAIL_TO is unset, even with a Resend key', async () => {
    await expect(notifyRoute(post('me@example.com', '203.0.113.3'), { RESEND_API_KEY: 'test-key' }, fakeFetch)).rejects.toMatchObject({ status: 501 });
  });
});
