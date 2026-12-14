# Architecture

```
apps/web            React 19 + Vite UI (dockview panels, Lightweight Charts, Zustand, TanStack Query)
apps/server         Web-standard API handlers (Request → Response): market data, scan, matrix, analyst, notify, accounts,
                    sync, push and the alert scheduler (Postgres via Drizzle)
packages/engine     Pure-TS indicator + signal engine, zero DOM dependencies (Web Worker and Node)
packages/data       Provider adapters, router, sessions/holidays, resampling, chart transforms, CSV
packages/portfolio  Ledger (lots, realized gains), returns (TWR/XIRR), risk, broker CSV importers
packages/ui         Theme tokens (dark/light CSS variables) and palettes (standard + colorblind-safe)
scripts/            Vercel Build Output writer, self-host server, shared security headers
fixtures/           Golden-reference fixtures (hand-computed today; reference CSVs to come)
```

## Engine (`packages/engine`)

- **Studies are pure definitions.** A `StudyDef` has a Zod schema, `init(cfg)` returning plain structured-cloneable state, and
  `update(cfg, state, ctx, writer)`, which runs once per bar and is O(1) amortized. Optional `geometry` and `status` give the
  pivots, segments and profiles and the chips used by panels.
- **The runner owns history.** `SeriesStore` holds columnar `Float64Array`s (t/o/h/l/c/v). Each `StudyInstance` holds its output
  columns. `Engine.load()` bulk-loads closed bars and runs each study in its own tight loop. `Engine.update()` is the live path.
- **Provisional bars.** A forming bar (`final === false`) is evaluated on a `structuredClone` fork of the committed state, so
  committed state never sees an unclosed bar. Counts on it render hollow and finalize when the bar closes.
- **No look-ahead.** A property test checks every study: output at bar *i* is identical whether or not bars after *i* exist.
  Intrabar-order studies (Range Projection) are flagged and tested with realistic tick paths.
- **Determinism.** The engine has no wall clock and no unseeded randomness; ESLint enforces this. The tester's random
  baseline uses a seeded `mulberry32` generator.
- **Sell rules mirror buy rules.** They run in mirrored price space (h′ = −l, l′ = −h, c′ = −c), so both sides share one
  implementation.
- **Multi-timeframe.** `alignHTF` maps a higher-timeframe series onto the base bars using only HTF bars that have *closed*
  by each base bar's close.
- **Meridian Script** (`script/dsl.ts`) is a vectorized DSL. The browser runs it in a worker that removes network, storage
  and messaging globals and enforces a time budget. `checkScriptLookAhead` replays prefixes to detect future leaks.

## Data (`packages/data`)

- `router.ts` resolves a symbol to a provider chain (`parseSymbol`) and tries each provider in turn. It records fallbacks and
  never substitutes simulated data for a real symbol.
- `positioning.ts` fetches free leverage/positioning series: OKX public perpetual funding, open interest and long/short
  account ratio for crypto, and FINRA consolidated short interest (days to cover / shares short) for US equities. No API
  keys. Served at `GET /api/positioning` and aligned onto chart bars as study aux (`alignEvents`). It also serves the
  per-bucket taker delta behind the CVD studies (`spotDelta` from Binance spot klines, `perpDelta` from OKX swap taker
  volume), which the chart sums into bars with `sumEvents` instead of carrying a value forward.
- `news.ts` + `newsCalendar.ts` build rated news events: a built-in calendar of landmark market-wide, industry and coin
  events (offline, deterministic) and, for US stocks, SEC EDGAR 8-K filings rated by item. SEC needs a User-Agent with a
  contact, so filings are on only when `SEC_USER_AGENT` is set; the ticker→CIK table is cached per server instance for a
  day. Served at `GET /api/news` (CDN-cached for an hour) and placed on bars as study aux (`bucketEvents`). The chart adds
  the headlines to the News study's marker tooltips (`apps/web/src/chart/news.ts`), since the engine only sees weights.
- `fundamentals.ts` turns SEC EDGAR XBRL company facts into point-in-time series (TTM diluted EPS, cover-page shares,
  TTM revenue, stockholders' equity), each counting from the close of the trading day after its filing, on today's share basis
  with Yahoo's split history. Same `SEC_USER_AGENT` rule as news. Served at `GET /api/fundamentals` (CDN-cached for 6 h)
  and aligned onto bars as aux for the Valuation study (`alignEvents`). See `INDICATORS.md` §15.
- `sessions.ts` derives exchange calendars from rules (the NYSE holiday rules include an Easter computation).
  `transform.ts` does session-anchored resampling, Heikin Ashi, Renko, range bars, split/dividend adjustment and live-bar
  merging.
- The wire format is `[t, o, h, l, c, v, (0 if provisional)]`, which keeps payloads compact.

### Symbol expressions

`expression.ts` lets any symbol field hold arithmetic on symbols, such as `SPY/RSP` (cap- vs equal-weight S&P 500),
`ETHUSDT/BTCUSDT`, `XOM - CVX` or `(XLY + XLK)/2`. Other platforms call these ratio, relative-strength or spread charts.
`fetchBars` and `fetchQuotes` detect an expression with `isExpression`, so `/api/bars`, `/api/quotes`, the screener,
the MTF matrix, the tester and background alerts all accept one without changes of their own.

- **Grammar.** Operands are symbols or positive numbers. The operators are `+ - * /` with the usual precedence, and
  parentheses group. `+` and `-` need spaces around them so `BRK-B` and `BTC-USD` stay tickers. An expression may use at most
  6 symbols and 120 characters. `printExpression` gives a canonical text (operands through `parseSymbol`, fixed spacing), which
  is the response's `symbol` and the cache key.
- **Fetching.** Each symbol goes through its own provider chain in parallel, with the same window (`to`, `limit`, adjust
  mode). A failure names the symbol that failed. `hasMore` is true only when every symbol has more history. `components`
  lists each symbol's provider.
- **Alignment (no look-ahead).** The first symbol sets the bar times, calendar and time zone. Each other symbol contributes
  its bar for the same period: the exact open time for intraday intervals, and for 1D/1W/1M/3M the local trading day,
  Monday-based week, month or quarter (`periodKey`), because providers stamp those bars differently. When a symbol has no bar
  for the period (holiday, weekend), its last earlier close stands in for all four prices. Bars before every symbol has
  history are dropped, as are non-finite results (division by zero).
- **OHLC.** Open, high, low and close are each computed field by field, and then high and low are widened to cover open and
  close. A ratio's true intrabar extremes cannot be recovered from OHLC, so this is the usual charting convention. The
  DeMark-style studies read these highs and lows. Volume is 0. A bar is provisional when any matched component bar is.
- **Live.** An expression polls (it never opens a Binance stream), on the first symbol's market hours.

## Server (`apps/server`)

- `handle(req, env, fetcher)` routes web-standard `Request`s, so the same code runs as a Vercel Node function, under
  `scripts/serve.mjs` and inside the Vite dev server.
- Routes: `GET /api/bars|search|quotes|positioning|news|health|tester`, `POST /api/scan|matrix|analyst|holdings/extract|notify`; accounts under
  `/api/account/*`, `GET|POST /api/sync`, `/api/push/*`, `GET /api/alerts/activity` and `GET|POST /api/cron/alerts`. Inputs are
  validated with Zod. The server rate-limits per client and sets CDN cache headers on market data.
- `analyst` streams Claude output (`@anthropic-ai/sdk`, adaptive thinking, server-side refusal fallback), with
  `stop_reason` handling. Without a key it uses a deterministic rule-based briefing. The client (`apps/web/src/panels/Analyst.tsx`)
  streams outside the React tree into `useAnalystSession` (`meridian.analyst.last`, this device only), so the last briefing
  is held across panel switches and reloads until a new one starts. Saved briefings live in `useAnalystLibrary`
  (`meridian.analyst`, synced; merged by id, newer edit wins). Search, key-level filtering and level-alert updates are
  pure functions in `apps/web/src/lib/analyst.ts`.
- `holdings/extract` reads one screenshot of a broker's holdings page with Claude vision and structured output (JSON
  schema; adaptive thinking; server-side refusal fallback) and returns the rows; nothing is stored. It needs
  `ANTHROPIC_API_KEY` (503 without it). The client downscales the image to stay under Vercel's 4.5 MB body limit, shows the
  rows for review beside the image, and turns them into one `transfer_in` lot per position with
  `holdingsToTransactions` (`packages/portfolio/src/holdings.ts`); a missing buy date opens the lot on a chosen as-of date.
- `notify` relays alert webhooks and email. Webhook URLs must be public HTTPS; private, loopback and link-local addresses
  are refused (SSRF guard).
- **Database** (`src/db`): a Drizzle schema plus matching idempotent DDL, run on cold start. With `DATABASE_URL` it uses
  Neon's HTTP driver (no transactions, so every write is a single conditional statement). Without it, off Vercel, it uses
  PGlite (real Postgres in WASM), which is also what the tests run against. Every user-owned row has `user_id` and
  cascades on account deletion.
- **Accounts** (`routes/account.ts`, `auth.ts`): WebAuthn passkeys (SimpleWebAuthn) with discoverable credentials.
  Challenges are kept in the database because serverless instances share no memory. Sessions are random tokens, and only
  their SHA-256 is stored. The cookie is HttpOnly, SameSite=Lax and `__Host-` on HTTPS. Cookie-authenticated writes reject
  a foreign `Origin`.
- **Sync** (`routes/sync.ts`): one JSON document per persisted browser store, keyed by its persist name, with a revision.
  A write carries its base revision and is applied with `UPDATE … WHERE rev = base`. A stale write returns the server copy
  and the client merges.
- **Scheduler** (`alerts.ts`, `routes/alerts.ts`): `/api/cron/alerts` takes a row lock in `server_kv` (runs closer than
  45 s apart are skipped), reads every account's alerts, drawings and scripts documents, fetches each market once and
  evaluates with `evaluateAlert` from the engine, the same function the browser uses. Firings go to `alert_events`. Per-alert
  state (`lastFiredBar`, once-mode `done`, errors) goes to `alert_state` rather than into the user's document, so the
  scheduler never writes over a document someone is editing. Delivery is Web Push (`web-push`, VAPID keys from env or
  generated once into `server_kv`), webhook and e-mail.
- **Script sandbox** (`scriptSandbox.ts`): server-side script alerts run in QuickJS compiled to WebAssembly, with a fresh
  runtime per run, no host objects, an interrupt deadline and a WebAssembly memory with a hard maximum. The QuickJS
  per-runtime limit alone misses large array storage. The script API is the same `build` function as the browser's,
  injected as source text (it is written to be self-contained for that reason).

## Web (`apps/web`)

- **Workers:** `engine.worker` holds one incremental `Engine` per chart and chooses append or full load.
  A `compute.worker` pool runs screener, matrix, tester, status and alert evaluation. `script.worker` is the sandbox.
- **State:** Zustand stores persisted to `localStorage`: workspace, layouts, settings, drawings, watchlists, alerts,
  portfolio, journal and scripts. When signed in, `state/account.ts` mirrors each store to the account. It watches for
  local changes by hashing the persisted string, pushes after 1.5 s, and pulls on focus and every 30 s. Remote documents
  are applied through `localStorage` + `persist.rehydrate()`, so each store's own partialize and migrate logic is reused.
  Conflicting edits are merged by `state/merge.ts`. Bar snapshots and journal images go to IndexedDB. Runtime chart state is shared with
  panels through `useUi.runtime`.
- **Charts:** `ChartPane` connects data, engine and runtime. `ChartSurface` owns the Lightweight Charts instance, the series
  primitives (text markers, levels, heat strip, drawings) and the `DrawingController`. Each study in its own pane also
  gets a `chart/glow.ts` primitive. It glows the study past the `hline` outputs tagged `extreme` (overbought / oversold). A small bus syncs crosshair and time
  across linked panes.
- **Study style.** `chart/styleElements.ts` lists what a study draws as Style-tab sections: one per output id, plus style
  groups. Markers, segments, pivots and time marks name a group in their `group` field, and `StudyDef.styleGroups` titles
  those groups. Label columns name the groups for their two sides in `posGroup` and `negGroup`. Anything drawn without a
  group is keyed by kind and colour (`g:text.bull`). `StudyRenderer` reads `StudyInstanceCfg.style[key]` with the same
  keys. Groups are display-only: they never change a study's values or signals.
- **Layout:** `dockview-react`, with the layout JSON persisted per workspace and saved layouts restoring both the grid and the
  docks.
- **Two shells.** `App` picks `DesktopShell` (top bar, drawing rail, dock) or `MobileShell` (full-screen chart, bottom tabs,
  panels full screen) from a media query, and sets `data-shell` on `<html>` for the `mobile:` CSS variant. Both are lazy
  chunks; the dock library lives only in the desktop chunk. Panels are shared through `components/panelRegistry.tsx`.
  `openPanel()` focuses a dock panel on desktop and switches tabs on phones.
- **Chunks.** Workspace packages plus app `state/` and `lib/` form one `core` chunk that every feature chunk depends on. Without
  that grouping, the bundler produced cross-chunk import cycles that broke module initialization order. Check with any chunk
  graph tool after changing `manualChunks`.

## Vercel adaptation of the original stack

`CLAUDE.md` specifies Fastify, SQLite/Drizzle and a WebSocket fan-out. Those need a long-running server, which a Vercel
deployment doesn't have. The equivalents here are:

| Spec | Here | Why |
|---|---|---|
| Fastify + Zod | web-standard handlers + Zod in one Node function | runs unchanged on Vercel, Node and Vite |
| SQLite (Drizzle) bar cache | CDN cache headers + IndexedDB in the browser | serverless functions have no durable disk |
| WebSocket fan-out | browser → Binance WebSocket directly; polling for other markets | Vercel functions can't hold sockets |
| SQLite user data (multi-user) | Postgres (Neon on Vercel, PGlite locally), Drizzle schema; browser storage stays the working copy | serverless functions have no durable disk |
| Alert worker/scheduler | `/api/cron/alerts`, triggered by Vercel Cron or any external scheduler, plus the in-app evaluator while signed out or while the scheduler is idle | no long-running workers |

Brian approved these adaptations on 2026-10-27.

### Site password gate

The deployment is private: one shared password (`SITE_PASSWORD`) protects every page and every `/api` route.
`apps/server/src/gate.ts` runs as Vercel Routing Middleware (`functions/_middleware.func`, emitted by
`scripts/build-vercel.mjs`) in front of the CDN and the API function, and in front of `pnpm serve`. It runs in the app,
so it needs no Vercel plan feature.

- **Sign in / out:** `/__login` (form) and `/__logout`. A session is an HttpOnly, Secure, SameSite=Lax cookie that lasts 30
  days, signed with HMAC-SHA256 keyed by the password. Changing the password signs everyone out.
- **Signed out:** pages redirect to `/__login?next=…` (same-site paths only). `/api` returns `401` with
  `x-meridian-auth: required`; the app then sends you to sign in.
- **Production fails closed:** a production build with no `SITE_PASSWORD` serves a "locked" page and `503` for the API,
  never the open site. Preview builds and `pnpm serve` are open when the password is unset.
- **Limits:** about 10 password attempts per minute per address, counted per instance, so use a long passphrase. The
  service worker never caches the sign-in page or a redirect as the app shell. `pnpm dev` (Vite) is not gated.
- **Scheduler:** `/api/cron/*` passes the gate only with the `CRON_SECRET` (as Vercel Cron sends it: `Authorization: Bearer …`,
  or `?key=`). Without `CRON_SECRET` the scheduler stays behind the password, so set it for background alerts.
  Passkey accounts (docs/ACCOUNTS.md) sit behind the gate: sign in to the site first, then to your account.
