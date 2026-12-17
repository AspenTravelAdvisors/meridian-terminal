# Changelog

## Unreleased

### Changed
- **New look, modelled on a modern retail trading workspace** in place of the dense desktop-terminal style. Widgets
  sit flush and square on a black canvas, split by thin 4 px gutters, with plain bold tab titles. The top bar glows green
  or orange with the active chart's latest move and has an **Add panel** button on the right. Buttons and inputs are
  small-radius dark rectangles; intervals are plain text with the selected one boxed; table headers are bold sentence
  case with no row lines. Price colours are bright green / orange (`up`/`down`/`bull`/`bear` in the standard palette;
  the colorblind palette is unchanged). Charts sit on black (new `--chart-bg` token) with no grid or scale borders and a
  dashed crosshair. Meridian keeps its own mark and icon set.

### Added
- **Elliott Wave (multi-degree)** (Studies → Trend). A mechanical Elliott count at up to three degrees, I–V › (1)–(5) ›
  i–v, with A–B–C corrections and each wave subdivided into five or three inside its own pivots. Elliott's rules (wave 4
  clear of wave 1, wave 3 never the shortest) re-label the count when broken. For the wave still forming at each degree it
  draws Fibonacci targets with prices and an invalidation level. Labels, ladders and ratios are inputs; signals `EW_*` come
  from the largest degree. The D-Wave machine is shared, with D-Wave's own behaviour unchanged. Pivot paths can now start
  a new piece mid-path (`Pivot.start`) and segment labels can carry their price (`Segment.price`). Rules in
  `INDICATORS.md` §16.
- **Spot CVD and Perp CVD** (Studies → Volume, crypto). Cumulative volume delta: aggressive (taker) buying minus
  selling, in coins. Spot reads Binance spot klines; Perp reads OKX swap taker volume. Display the running total or each
  bar's delta, reset it every UTC day / week / month, add an MA, and get bull / bear divergence signals when price makes
  a new lookback high or low that the CVD does not confirm. Served at `/api/positioning?kind=spotDelta|perpDelta` and
  summed into bars with the new engine `sumEvents` (closed buckets only, no look-ahead). Rules in `INDICATORS.md` §9.1.
- **Valuation study (Studies → Fundamentals).** P/E (TTM diluted EPS), earnings yield, market cap, price/sales and
  price/book for US stocks, with an optional long average. Fundamentals come free from SEC EDGAR company facts through
  the new `GET /api/fundamentals`. They are point-in-time: each filing counts from the close of the trading day after it
  was filed, and restatements apply only from their own filing. Splits are taken out with Yahoo's split history so the
  ratios line up with split-adjusted bars. Market cap prints as 4.86T / 312.5B on the axis and legend (new `format:
  'compact'` on line outputs). Needs `SEC_USER_AGENT`. See `INDICATORS.md` §15.
- **Glow on more panes, and stronger.** Count Consensus (a variant at ±13), Perp Funding (±extreme), Perp Long/Short
  (new *Longs crowded at* 2.5 / *Shorts crowded at* 0.75 inputs) and Perp Open Interest in *OI change %* mode (±5 %,
  amber because it has no direction) now glow too. Lines past a level get a halo. Histograms and stepped counts light
  the zone behind each bar out to the pane edge. A pane whose latest bar is in a zone is tinted, with a deeper edge glow.
  `hline.extreme` takes `dir: 'warn'` and several `of` ids.
- **Overbought / oversold glow on oscillator panes.** RSI, Stochastic, Stochastic RSI, CCI, Williams %R, MFI, DeMarker I
  and II, REI, Pressure and Exhaustion Confluence fill red past overbought and green past oversold, and the pane's top or
  bottom edge glows while the latest bar is in a zone. The edge glow is fainter when only the forming bar is in the zone.
  Studies on the price pane are left alone. You can turn it off in Settings, and hiding a level hides its glow. Engine
  `hline` outputs now carry an optional `extreme: { side, dir, of? }` tag. It is display only, and the counts and
  signals do not change.
- **Portfolios (several at once) in the MTF Matrix, Signal Tester and template alerts.** Their symbol pickers are now
  the screener's checklist: tick any portfolio accounts (or **All portfolios**), watchlists and built-in lists and the
  panel runs on the combined symbols. The matrix takes up to 60 symbols (was 30) and adds an **In** column; the tester
  keeps **Active chart symbol** as a tick-box (up to 20 symbols); template alerts list watchlists and portfolios (not
  built-in lists). The checklist now closes on a click outside or Escape.
- **Trigger prices on the Exhaustion Window marks.** Each projected line past the last bar (B9/S9, B13/S13 earliest and
  est., Combo 13) now carries a tick at the price its bar must reach for the count to complete there, labelled with the
  test (`C < 36.46`, `L ≤ 35.79`). A filled dot is the exact level, set by bars that have closed; a hollow dot is a bound
  carried through bars still to come, and the real level can only be further away. Hover a dot for the rule in words.
  Exact rules in INDICATORS §8.
- **Screener: Run all templates, and several universes at once.** *Run all templates* scans with all five exhaustion
  templates in one pass (one bar fetch per symbol) and names the templates that fired on each row, with a per-template
  count. The *Template* menu has the same as **All templates**. *Universes* is now a checklist: tick several portfolios,
  watchlists or built-in lists (or **All portfolios**) and the screen runs on their combined symbols, with an **In** column
  showing where each symbol came from. Picks over 40 symbols go to the server in batches. `scanBars` and `POST /api/scan`
  take `templates` (template ids); entries come back as `study: 'template'` with the template's id.
- **Create a portfolio from a screenshot of your holdings** (*Portfolio → From screenshot*, or *Create from screenshot*
  on an empty portfolio). Claude vision reads the positions table (`POST /api/holdings/extract`, needs
  `ANTHROPIC_API_KEY`); you review and edit the rows next to the image, then create a new account or add to an existing one.
  Buy dates are optional: undated lots open on a chosen as-of date. Missing cost falls back to the price on the screenshot.
  The *Import* tab is now *Import CSV*.
- **Cycle Composite study and Cycle Finder panel (FSC style).** The composite draws chosen cycle lengths (or the strongest
  distinct genuine ones) as one magenta curve on its own scale across the price chart and past the last bar, with dated
  cycle lows and highs. With *Test bars* set it fits without the last bars, projects through them and reports the test
  correlation against 200 random-phase redraws. The **Cycle Finder** panel shows the amplitude spectrum with its peaks,
  commonly cited cycles (Hurst-style, annual, 40-month, 4-year, 9-year, decennial, Kuznets, Kondratieff) converted to
  bars, each cycle's next turn, harmonics, and a BIC-ranked search for the combination that fits the past best, with its
  out-of-sample score beside it. *Draw on chart* sends the choice to the study. New `Wave` geometry draws the curve.
  `INDICATORS.md` §14.
- **Seasonal Composite and Decennial Pattern (FSC method)** in the Cycles category, the two other cycle views on
  cycles.org, built from the symbol's own complete past years. *Seasonal* averages each year's path by week of the year
  (each year's own drift removed by default, ⚠ VERIFY), marks the weeks where the average bottoms and peaks (`SL` / `SH`,
  `SEASONAL_LOW` / `SEASONAL_HIGH`), projects the next year on the price chart with dated seasonal low and high, and reports
  how the next 4 weeks went in past years. *Decennial* groups calendar-year returns by the year's last digit and shows this
  digit's average beside the year so far. A year counts only once it has ended, so neither looks ahead. `INDICATORS.md`
  §12–13.
- **Dominant Cycles (FSC method)**, in a new **Cycles** category of the Studies dialog. It follows the four steps the
  Foundation for the Study of Cycles (cycles.org) publishes for its Cycle Scanner: detrend with a Hodrick–Prescott filter,
  measure every cycle length with a Goertzel DFT over whole cycles, keep the spectral peaks a Bartels test scores at least
  49 % genuine, and rank them by amplitude per bar. Its pane shows the composite of the strongest cycles against the
  detrended price; the price pane gets a dashed projection one dominant cycle ahead and dated *Cycle low* / *Cycle high*
  marks. `CL` / `CH` labels and the `CYCLE_LOW` / `CYCLE_HIGH` signals (alerts, screener, tester) mark the composite's
  projected turns. The pane is rescanned every 5 bars at fixed bar indices, so it never looks ahead. The white paper gives
  no λ, phase length or Bartels variant, so those are ⚠ VERIFY inputs (`INDICATORS.md` §11, `VERIFY_LOG.md`).
- **Large D-Wave 5s.** D-Wave's *Up wave* and *Down wave* Style sections have a **Wave 5 at 2× size** switch (off by
  default) that draws the 5 label at twice the section's font size, so completed fifth waves stand out. Labels that would
  collide still move apart, and a big 5 under a trough drops lower to clear its pivot. Studies opt in with
  `StyleGroupSpec.bigLabel`.
- **Signal research and exhaustion templates.** `docs/RESEARCH.md` (also in the Guide panel) records a study of about 45
  signal combinations on 107 symbols, 2007–2018 to choose and 2019–2026 to check, against random entries. Buy 13s (Combo v2
  and Sequential, best when both agree) held up in both periods on stocks and ETFs; sell signals needed a weekly 13 and marked
  stalls rather than declines; DeMarker/REI duration and the Confluence score added no measurable edge. The five rules that held
  up are `EXHAUSTION_TEMPLATES` in the engine (`signals/templates.ts`) and are used by:
  - **Screener → Template**, which scans with combined rules (`scanBars` and `POST /api/scan` accept `rules`, fetching closed
    higher-timeframe bars as needed);
  - **Alerts → Template**, a new `rules` alert condition, for one symbol or every symbol in a watchlist, evaluated the same way
    in the browser and by the server scheduler;
  - **Signal Tester → Combined rules → Research: …** templates, to re-test them.
- **Strategy notes in the Guide.** The Guide panel (phone: More → Guide) now includes `docs/STRATEGY.md` after the
  walkthrough: how the DeMark-style studies are layered, the checklist and the default stack. It has its own group in
  *Go to…* and is covered by search. References between the walkthrough and the strategy notes are links that jump within
  the panel (and work as relative links on GitHub).
- **Large 9s and 13s** (Settings → *Setup 9s and countdown 13s*): an option to draw DeMark-style setup 9s and countdown 13s
  in large bold digits with arrows on perfected setups, so they stand out like they do on the reference charts. Engine
  markers carry a `signal` role (`setup`, `countdown`, `perfection`) that the chart uses to pick them out.
- **AI analyst keeps, saves and searches briefings.** The last briefing (its question, text and key levels) is held in the
  panel across tab switches, phone navigation and reloads until you ask for a new one. Streaming carries on while the panel
  is hidden. **Save** adds it to a library (up to 500), or turn on *Save every briefing*. The **Saved** tab searches
  titles, questions, briefing text, tags and level names and values. It also takes `#tag`, `sym:AAPL` and
  `kind:portfolio`, highlights matches and shows a snippet. Saved briefings show up in the command palette (Ctrl/⌘ K) and
  sync to your account (`meridian.analyst`).
- **Level alerts from the analyst.** A chart briefing lists its key levels (TDST, risk levels, projections) with the distance
  from the close. **Alert** or **Alert all** creates price alerts that follow those levels. Each later finished briefing of
  the same symbol and timeframe moves them to the new value and resets their direction toward price. Their generated name
  updates too unless you renamed them, and a fired one-shot alert is re-armed. A level that drops out of the data keeps its
  last value and is flagged. Alerts panel shows *Follows … from AI briefings* with **Stop following**. Switch: *Keep level
  alerts updated*.
- **Window Timeline** panel (tab next to DeMark Status; phone: More): the Exhaustion Window projections of the monthly,
  weekly and daily charts (and optionally 4-hour) drawn as bars on one calendar, from the earliest date a 13 can complete to
  the estimate at its pace so far, with setup 9s as diamonds. Where two or more timeframes overlap on the same side, a beam
  and a `W+D`-style bar in the alignment lane mark it, and a list gives each upcoming overlap with its counts. Side, range
  (1M–1Y), 9s, Combo and 4H filters; dark theme uses a neon-on-grid look, light theme a blueprint version. Logic in
  `apps/web/src/lib/windowTimeline.ts` (unit-tested); the engine is unchanged.
- **Solo a study** from the chart legend: tap or click a study's name and every other study fades to 15% (price-scale tags
  hidden, heat strip filtered) while the soloed one draws slightly thicker. Its row is outlined, and Hide, Settings and Remove
  become labelled, phone-sized chips. Tap again or press `Esc` to release.
- **Market-Moving News** (Studies → Meridian composites): boxed `CO` / `IND` / `MKT` markers for significant company,
  industry and market-wide news, shown only where the news moved price (true range ≥ 1.5× its average) and a price flip
  happened within 3 bars. Sources are free: SEC 8-K filings rated by item (set `SEC_USER_AGENT`) and a built-in calendar of
  landmark events matched to the symbol's sector. Hover a marker for the headlines. Signals `NEWS_AT_FLIP_UP` /
  `NEWS_AT_FLIP_DOWN` / `NEWS_EVENT`. `GET /api/news`; `@meridian/data` → `news.ts`; engine study `studies/std/news.ts`;
  rules in `INDICATORS.md` §10.
- **Positioning overlays** (Studies → Volume): crypto **Perp Funding Rate**, **Perp Open Interest**, **Perp Long/Short
  Ratio** (free OKX public feeds) and equities **Short Interest** (FINRA days to cover + shares-short % change, free public
  Query API, no key). Chart loads `/api/positioning` as aux and aligns with no look-ahead. Not percent of float; not live
  broker leverage. `@meridian/data` → `positioning.ts`; engine studies in `studies/std/positioning.ts`.
- **Ratio and spread charts** (symbol expressions): type `SPY/RSP`, `ETHUSDT/BTCUSDT`, `XOM - CVX` or `(XLY + XLK)/2` in
  symbol search to chart arithmetic on symbols, with every study, alerts, the screener, the MTF Matrix, the tester and
  watchlist quotes. The first symbol sets the bar times. OHLC is combined field by field with no look-ahead. `ETH/BTC`
  suggests the Binance cross pair first. Charts show an **Expression** badge. `@meridian/data` → `expression.ts`; see
  `ARCHITECTURE.md` § "Symbol expressions".
- The price axis shows enough decimals for small prices (a 0.003 ratio no longer reads `0.00`).
- **Forward Cone** (Studies → Meridian, in the default stack): the range of outcomes for the next 21 bars (8 / 13 / 34 as
  presets), taken from what followed past bars in the same Sequential phase, cloud position and DeM I zone and scaled by
  current volatility. Draws a median path with 50% and 80% bands past the last bar, target and stop lines with the share of
  cases that reached each first when the cases lean, and optional ghost candles. Scores every forecast out of sample
  (range coverage, gain over the all-bars forecast, lean calls) and corrects its own band width from those scores. The
  DeMark Status panel reads it out in plain words. Signals: `CONE_BULL`, `CONE_BEAR`, `CONE_BREAK_UP`, `CONE_BREAK_DOWN`.
  Engine: `studies/cone.ts`; rules in `INDICATORS.md` §8. Geometry gains `fans` and `ghosts`.
- **Options overlay (theoretical)** for strategy mode: each stock trade becomes a call or put chosen by days to expiry
  (monthly or exact), strike by delta or moneyness, contracts or a premium budget; ask/bid execution, fees, time decay,
  realized-volatility-based IV that changes over the trade, and an earnings event premium that disappears after the report.
  The option win rate is shown beside the stock trades' win rate. Clearly labelled a theoretical simulation; there is no
  historical option-quote backtest (no options data source). `@meridian/portfolio` → `optionsBacktest.ts`.
- **Comparison and uncertainty** in the Signal Tester: seeded bootstrap 95% intervals and p-values for event means; average
  win/loss, expectancy (with interval) and payoff; exposure-matched buy & hold and a random-dates benchmark for the same
  trades; a per-device count of parameter sets tried per dataset, with a best-of-N adjusted p; **Save run** and a side-by-side
  **Saved runs** view with an equity overlay and JSON export. Engine: `signals/uncertainty.ts`.
- **Capital and execution assumptions** in strategy mode: starting capital, sizing (% of equity, fixed $, fixed shares, or
  % of equity risked to the stop), max open positions (overlap without leverage), whole shares, commission per order, a
  declared gap-through-level fill, a declared rule for a candle that touches both stop and target, and an entry-bar stop
  check. Results show dollar P/L per trade, start and end capital, most positions open at once, gap fills, stop-and-target
  bars and skipped signals by reason. All of it is in the run record, CSV (shares, notional, P/L, equity value) and the API.

### Changed
- **D-Wave wave C sits on the extreme of the move:** breaking wave A now confirms C (`DWAVE_C_LOCKED` still fires on
  that bar), and the C label keeps following new lows (highs for a down sequence) until the next sequence's wave 1 begins,
  matching Symbolik (VERIFY_LOG note 8). New setting *Wave C label* (`cLabel`); `firstBreak` restores the old placement.
- **DeMark-style studies checked against a BTC weekly reference chart** (VERIFY_LOG note 9). Sequential and Combo now run
  **concurrent countdowns**: a later setup that does not recycle the running countdown starts its own, and each bar shows
  the highest count (`concurrentCountdowns`, default on). Combo defaults to **version 2**, with a bar-13 rule that lets the
  close tie the prior close if it is at or below the low two bars back (`v2Last`); this also resolves the SPX 2011-10-04
  Combo 13. A Combo countdown is recycled only by a setup 161.8–200% the size of the prior one (`recycleMin`); a smaller
  one runs beside it. D-Wave's wave C trails until the next sequence reaches wave 3 (`cLabel: untilWave3`), and D-Wave
  draws both directions by default. All five Sequential 13s, all four Combo 13s and both D-Wave C placements on the
  reference now match. Each new rule is a setting, so the old behaviour stays one switch away.
- **D-Wave legs shared by the up and down sequence** (one's 5 → A is the other's 0 → 1) are drawn in alternating red and
  green dashes instead of one colour hiding the other.
- **D-Wave colours and label spacing:** up sequences draw red and down sequences green (each pivot carries its own colour,
  so one study can draw two colours). Wave labels and `+` marks now sit beyond the counts and markers stacked on that bar
  instead of a fixed 8 px from the high or low, so they no longer print over Sequential/Combo numbers.
- **D-Wave labels no longer overlap each other:** when up- and down-sequence labels (or a `+` mark) land on the same or
  neighbouring bars, for example one sequence's wave 5 on the other's start, the later label steps one row further from
  its pivot until it is clear. Hover explanations follow the moved labels.
- Strategy stops and targets now also apply on the entry bar when entering at the open (switch: *Check stops on the entry
  bar*). Signal exits default to the next open. With both switched back, results match the previous simulator exactly.
- **Combined signal rules** in the Signal Tester: long/short entry and exit groups (ALL / ANY) built from study signals
  (within N bars) and comparisons of price, study lines and numbers, each on the chart's or a higher timeframe without
  look-ahead. Entry and exit rules are separate. Strategy exits can fill at the next open (now the default) or the signal close.
  Rules are part of the run record, its hashes (including the higher-timeframe bars) and the API (`study=rules&rules=…`).
- **Signal Tester periods:** a date range with YTD/1/3/5/10-year presets; **train / test** with the test period hidden until
  you freeze the parameters, a side-by-side comparison, and a per-device log that warns when a test period has been seen
  by more than one parameter set; **walk-forward** over calendar-year folds (rolling or anchored), optionally choosing one
  study parameter per fold on training data, with the pooled out-of-sample row and the trial count. **Results by year**
  for events and strategy. Signals count in a period only if their horizon ends inside it, and a property test pins that
  no period's results read later bars. `GET /api/tester` takes `from` / `until` and `wf`.
- **Reproducible Signal Tester exports.** Export JSON (full run record per symbol: engine version, every study parameter,
  data provider, adjustment, date range, bar count, signals, per-event returns, trades, per-bar equity, pooled stats) or CSV
  parts keyed by run hash. Records carry spec / bars / run hashes, so identical runs are provably identical and data
  revisions are visible. The browser and the API build records with the same engine function (`buildTestRun`).
- **`GET /api/tester`** — a read-only, deterministic rerun of a Signal Tester test (JSON or CSV). Each export's API link pins
  the data window (last bar and closed-bar count).
- **Position Scenarios** (bottom dock; phone More page): enter an option position (e.g. 3 × Dec 18 $250 calls at $3.15) and
  compare holding, closing now, or selling some at a limit, across stock prices, dates and post-earnings volatility. Shows
  dollar P/L and remaining capital, plus position delta, one-day theta, vega, breakeven and the volatility your bid implies.
  Black-Scholes math lives in `@meridian/portfolio` (`options.ts`) with hand-computed and property tests. Labelled as a
  theoretical simulation, not a historical-quote backtest, and it never shows a win probability.
- Every statistical result names its dataset: the Signal Tester (per symbol), the DeMark Status signal statistics and the
  status bar each show provider, adjustment method, first and last date and bar count.
- The Signal Tester labels the event study's population (buy signals measured long, sell signals measured short, entry at the
  signal close) and the strategy's (long only or long and short, trades per side, what sell signals do, entry at next open),
  so the two tables are not read as the same test.
- **Exhaustion Zone** (Studies → Meridian, in the default stack): *where* a move is likely to stall. It collects the support
  levels below the close (TDST, Sequential setup and countdown risk, the Ichimoku cloud edge and Kijun, TD Lines and
  Propulsion downside targets), finds the band of one ATR holding the most weighted levels, and draws it as a dashed
  **Buy zone** box; the **Sell zone** mirrors it above price. `ZONE_BUY_TEST` / `ZONE_SELL_TEST` fire when price trades into
  the zone. The zone on past bars is off by default (Style → "(history)").
- **Exhaustion Window** (Studies → Meridian, in the default stack): *when* a setup 9 or countdown 13 can complete. Dotted
  time marks past the last bar show the earliest bar (every bar qualifies) and an estimate at the countdown's own pace so far,
  for Sequential and Combo on both sides. `WINDOW_BUY_NEAR` / `WINDOW_SELL_NEAR` fire when a 13 is 3 bars away or less.
- Time marks take a colour, and their labels stack instead of overprinting. Hidden-by-default clouds can be switched on in
  Style.
- **The time axis extends past the last bar to the furthest projection.** Projected time marks (Exhaustion Window, Ichimoku
  time counts) and forward zone boxes get dated slots, so the axis shows when they land, and each projected mark's label
  carries its date (`B13 est. · Nov 14`). When a series loads with the newest bar in view, the view widens once to include the
  furthest mark (the future never takes more than half the width); the scroll-to-newest button does the same.

### Fixed
- AI analyst snapshot: Exhaustion Zone level *counts* (`buyLevels`, `sellLevels`) and other off-scale values are no longer
  sent as price "levels to watch". A level now needs a level-like name and a value within 5× of the last close.
- **Changing symbol or timeframe left the chart mis-scrolled and mis-scaled until a reload.** For one render after a change,
  the chart received the previous series' bars under the new symbol/interval and anchored its view to them, and study lines
  kept the previous series' points on the shared time axis while the new results computed. Both shifted the view once the new
  data arrived: switching 1D → 1W showed the first few weekly bars at the right edge. Bars now never outlive their series
  (late fetches, polls and backfills for the old one are dropped), studies without current results are cleared, and a new
  series turns price-axis auto-scale back on (dragging the axis had left the old symbol's price range in place).
- **D-Wave lost the wave-3 peak when wave 4 fell below wave 2.** Wave 2 moved to the new low, but wave 1 stayed at its old
  high and then jumped to the next, lower high. Wave 1 now moves to the old wave-3 peak, the highest high since it began, as
  on Symbolik's BTC 4H chart (VERIFY_LOG note 7).
- **TDST and risk levels did not draw.** Lightweight Charts 5.2 returns x = 0 for a fractional bar index. Every horizontal level
  (TDST, setup/countdown risk, Propulsion, TD Points, TD Line targets) is drawn from half-bar edges, so each line collapsed to
  zero width. Volume profiles and drawings anchored between bars had the same problem. Fractional positions are now
  interpolated between neighbouring bars.

- **MTF Matrix scored 13s wrongly.** Combo's "bars since 13" overwrote Sequential's, so a fresh Sequential 13 was missed
  whenever a Combo 13 was on record, and a Combo 13 was credited under the Sequential 13 weight. The `combo13` weight was never
  applied. Cells now keep both, and the panel re-weights with the engine's own `matrixScore`.
- **Dotted and dashed guides drew solid.** Study segments carry their dash as `style`, but the chart read `dash`, so D-Wave's
  Fibonacci guides and broken TD Lines were drawn as solid lines. They now draw dotted and dashed.
- The signal heat strip is taller (8 px) with a 16 px click zone, and snaps to the nearest event on tightly packed bars.

### Changed
- **Failed setups are no longer numbered.** A setup that resets before 9 loses its 1, 2, 3… once the bar that broke it
  closes, so choppy stretches stay clear; the setup in progress keeps its numbers. Sequential → Inputs → **Show failed
  setups** brings them back. The chart does the hiding; the engine's output is unchanged.
- **Less overlap on the chart.** Labels on each side of a bar now stack tightly, so empty rows leave no gaps. The most important
  labels are drawn first: 9s, boxed 13s and qualified breaks. A small count or marker that would overlap one already drawn is
  left out. Hover still explains whatever is drawn.
- Expired TDST and risk levels are faded and have no text label. Live levels run to the price scale, and their label sits at the
  right edge beside the price tag. A level or guide label that would overlap another is left out.
- Unqualified TD Line breaks (`↑`) are drawn small and faded. Qualified breaks (`⇡`) are unchanged.

### Added
- Unit tests with hand-computed fixtures for Exhaustion Confluence, Count Consensus and the MTF Matrix score.
- **Default DeMark-style stack** (`docs/STRATEGY.md`): new charts open with Sequential, Combo v2, TD Lines (level 3, no targets),
  DeMarker I and REI. DeMarker I and REI flag 6+ bars in a zone as extreme. Volume is no longer a default study. Also available
  as the built-in template **Studies → Templates → DeMark-style stack**.
- Active levels (TDST, risk, …) get a price-scale tag. TDST levels that span the visible bars are kept within the autoscaled
  price range, as on reference DeMark charts.

## 0.3.0 — 2026-10-27 (current; review this as the combined demo)

0.3.0 contains everything from 0.1.0 and 0.2.0 plus the items below, and it is the single build to review. Brian waived the
phase-by-phase GATE demos ("as advanced as possible in first run") and asked that the current version incorporate every
feature. The full feature list is in `README.md` § Features and the user guide is `docs/WALKTHROUGH.md`.

### Accounts, sync and background alerts
- **Passkey accounts:** sign up and sign in with Face ID, Touch ID, Windows Hello or a security key, with no passwords. On
  Apple devices passkeys sync through iCloud Keychain. Includes extra passkeys per device, a one-time recovery code, sign
  out and delete account. Without `SIGNUP_CODE` only the owner's (first) account can be created.
- **Cloud sync** of watchlists, alerts and alert log, portfolio, journal notes, drawings, layouts and templates, scripts,
  study defaults, settings and the workspace. Edits on two devices are merged by id. Data survives clearing a browser's
  site data.
- **Server-side alert scheduler** (`/api/cron/alerts`): checks every account's alerts with Meridian closed, using the
  same evaluator as the browser, at most once per bar. It delivers by **Web Push** (iPhone/iPad via the Home Screen app,
  Mac, Windows, Android), webhook and e-mail. Open tabs stand down while the scheduler is running.
- **Postgres** with a Drizzle schema: Neon on Vercel (`DATABASE_URL`), embedded PGlite for dev, tests and `pnpm serve`. This
  closes the "Postgres-compatible schema" item.
- Setup guide: `docs/ACCOUNTS.md`.

### Scripts everywhere
- Meridian Script signals now work in **alerts** (browser and server), the **screener** and the **signal tester**.
  Server-side scripts run in a QuickJS WebAssembly sandbox with no network, a memory ceiling and a deadline.

### Charts and data
- **Renko / Range box size:** Chart type → Box size… sets auto (ATR length) or a fixed price amount.
- **Non-US listings** (XETRA, Frankfurt, Toronto, TSX-V, London, Euronext, SIX, Milan, Madrid, Tokyo, Hong Kong, ASX,
  NSE/BSE) get their own session hours, time zone and currency in search and on the chart. Bars finalize at the local
  close. Local holidays outside the NYSE are not modelled yet.

### Engine performance
- Columnar signal and marker buffers, a bulk commit loop and no-copy one-shot results: about 15% less CPU per run. A new
  test checks that bulk load equals bar-by-bar update for every study.
- `pnpm bench` now measures the bundled engine. The old Vitest harness inflated timings about 1.6×. On the shared build
  containers the best runs are under 150 ms and medians straddle it (`docs/PERFORMANCE.md`).

### Decisions recorded
- Brian approved the three Vercel stack adaptations (CLAUDE.md, `docs/ARCHITECTURE.md`).

### DeMark-style rules reconciled with Symbolik (from the verification work)

Rules were checked against Symbolik's DeMARK help pages (public Sequential article and the subscriber "Indicator Descriptions"
article) and changed to match. Details, previous behaviour and what is still open are in `docs/VERIFY_LOG.md`. Old behaviour
is available as a config option where noted. Studies already on a saved chart keep the input values they were saved with
(renamed or removed inputs take the new defaults); use **Reset inputs** in the Studies dialog, or re-add the study, to get the
new defaults everywhere.

- **Sequential / Combo:** TDST cancellation now needs the whole bar beyond the level; recycling at 100–200% of the prior
  setup size or when a later setup reaches 22 bars; strict perfection. Sequential gains elective **Intersection** (postpones
  the countdown start) and **8 vs 5** deferral; both show the 13 chip for the **12-bar** reaction window.
- **D-Wave:** built on N-bar highs/lows (at or above the previous N bars); a `+` marks where a wave was first recognised.
- **DeMarker II:** plain low/high components. **Anti-Differential:** down, down, up, down with the up-bar low check, now on,
  with a follow-through signal. **Reverse Differential** is off by default (unresolved).
- **TD MA I** breakout confirmation signals; **TD MA II** is now short/long moving averages on the price chart.
- **Range Projection** uses true high/low and adds buffer levels for outside opens; **REBO** 23.6% / 61.8% with base, range
  type and averaging; **TD Open** reverses to the prior close; **Trend Factor** auto pivot follows 5.56% swings; Points and
  Lines go up to level 21.

### Chart explanations and navigation
- Chart elements explain themselves: hover a count, marker, level, line, cloud, wave label or the heat strip for a tooltip;
  click or tap for a card with what it means, its value and date, the study description and a settings shortcut. The engine's
  marker tooltips (TDST value, cancel reason, risk level) appear here for the first time. Toggle in Settings.
- Charts open with the newest bar at the right edge. A symbol or timeframe change keeps the zoom and either jumps to the
  newest bar (default) or keeps the position relative to it (Settings). A » button returns to the newest bar after scrolling
  back.

### Fixes
- After a symbol switch, or when cached bars were replaced by fresh ones, the chart kept the old bar positions and could open
  in the middle of history or on empty space.

### Known gaps
- On Vercel Hobby, Vercel Cron runs the scheduler once a day. Minute-by-minute background alerts need Vercel Pro
  (`ALERT_CRON_SCHEDULE="* * * * *"`) or a free external scheduler hitting `/api/cron/alerts` (`docs/ACCOUNTS.md`).
- Real iPhones/Safari, live push delivery, e-mail (needs a Resend key) and Alpaca/Twelve Data (need keys) are untested
  from the build sandbox. Passkeys are tested end to end with Chromium's virtual authenticator.
- Journal screenshots don't sync. They stay on the device that took them.
- ⚠ VERIFY rules: reconciled with Symbolik's documentation above; what is still open is in `docs/VERIFY_LOG.md`.

## 0.2.0 — 2026-10-27

### Phones
- Dedicated mobile shell: the active chart fills the screen; Watchlist, DeMark status, Alerts and More are bottom tabs; panels
  open full screen with a back button; dialogs become full-screen sheets; drawing tools are a swipeable strip; the tab bar
  turns compact in landscape.
- Touch sizing (36 px minimum targets, 16 px inputs so iOS doesn't zoom), safe-area insets, no double-tap delay, horizontal
  scrolling for wide tables, and PNG app icons with web-app metadata for home-screen install.
- The desktop dock is lazy-loaded, so phones never download it.

### Guide
- `docs/WALKTHROUGH.md`: every feature, how to read each DeMark-style study, and six strategic playbooks, with keyboard and
  settings references. Rendered in-app as the **Guide** panel, with search and section jumps.
- The Markdown renderer now joins soft-wrapped lines and supports tables and fenced code (this also helps analyst briefings).

### Fixes
- Switching between two symbols that both had data crashed the chart: the previous symbol's results were drawn against the
  new bars. Results now reset on a series change, and the renderer ignores stale results.
- Bars finalize at the real session close (a daily NYSE bar no longer stays provisional overnight), and resampled buckets
  stay provisional until their period ends.
- Pressing Enter quickly in symbol search no longer picks the previous search's first result.
- Watchlist rows are reachable by keyboard; the shortcut list no longer shows a wrong replay binding.
- A build-time chunk cycle that could break module initialization was removed (one acyclic `core` chunk).

## 0.1.0 — 2026-10-27 (first run)

All of SPEC §9 was built in one pass at Brian's request ("as advanced as possible in first run"). The GATE demos were not
held phase by phase; review this release as the combined demo.

### Engine
- Incremental engine: columnar history, O(1) amortized `update`, a batch `load`, provisional bars evaluated on forked state,
  and a Rule Inspector.
- 17 DeMark-style studies, Ichimoku, 33 standard studies and 2 Meridian composites (53 total). Every ⚠ VERIFY rule is an input.
- Tests: hand-computed fixtures, an independent Sequential oracle, no-look-ahead property tests for every study, golden
  fixtures, and VERIFY default pinning (`verify.test.ts`).
- Signal tools: event study with a seeded random baseline, a strategy backtester (TD risk-level stops, fees, slippage),
  scanner, MTF matrix, and the Meridian Script DSL with a look-ahead checker.

### Data, portfolio, server
- Provider router (Yahoo, Stooq, Alpaca, Twelve Data, Binance, Coinbase, SIM) with fallbacks, plus rule-based exchange
  calendars, resampling, Heikin Ashi/Renko/range transforms and corporate-action adjustment.
- Portfolio ledger: tax lots, realized ST/LT, TWR, XIRR, drawdown, VaR, correlation and income. Broker CSV import presets
  for Schwab, Fidelity, IBKR and Robinhood.
- Web-standard API: bars, search, quotes, scan, matrix, a streaming AI analyst with a rule-based fallback, and
  alert relay with an SSRF guard.
- Vercel Build Output (static + one Node function, strict CSP) and a self-host server that sends the same headers.

### Web
- Dockable workstation with 1–8 linked charts, 9 chart types, 18 drawing tools, bar replay, a volume profile, alerts,
  watchlists, screener, matrix, tester, script editor, journal, portfolio and AI analyst panels. Includes a command palette,
  hotkeys, dark and light themes, a colorblind-safe palette, deep links and an offline service worker.
- E2E smoke suite (Playwright) runs against the production build.

### Known gaps
- Live provider endpoints are untested from the build sandbox.
- The 150 ms engine target is not met on the build containers (see `docs/PERFORMANCE.md`).
- ⚠ VERIFY rules still need checking against reference data. One inconsistency is noted in `docs/VERIFY_LOG.md`.
- Persistence is browser-only (no accounts); alerts evaluate only while the app is open.
