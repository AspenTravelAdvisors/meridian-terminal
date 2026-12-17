# Meridian Terminal — Walkthrough

This guide covers every part of Meridian: what each tool does, how to read it, and how to combine the tools into a
repeatable way of working. You can read it here or in the app (desktop: **Panels → Guide**; phone: **More → Guide**).

> Meridian is an analysis tool, not investment advice. Its DeMark-style studies describe *exhaustion*: how stretched a move
> is. They are probabilistic, they are wrong often, and they never tell you what price will do next. Every strategy idea below
> is a way to organise evidence. Test it yourself before you rely on it.

A few honesty notes before you start:
- **"DeMark-style".** The studies are Meridian's own implementations of publicly described rules. They aren't licensed from
  or endorsed by DeMark Analytics. Rules marked **⚠ verify** in the Studies dialog are implemented exactly as written in Meridian's
  spec, but nobody has checked them against reference charts yet. Treat their output as provisional.
- **Simulated data is labelled.** Symbols starting with `SIM:` are generated series for practice and demos, badged
  **SIMULATED**. A real symbol never silently falls back to simulated prices.
- **Your data stays in your browser unless you sign in.** Without an account, watchlists, drawings, alerts, portfolio and
  journal live only in this browser's storage. With an account (person icon in the top bar, or More → Account) they sync to
  your other devices, and alerts run on the server with Meridian closed. See [Account and sync](#account-sync-and-background-alerts).

---

## Quick start (five minutes)

1. **Open a market.** Click the symbol box (top left) or just start typing a ticker: `SPY`, `AAPL`, `BINANCE:BTCUSDT`,
   `EURUSD=X`, `ES=F`. To practise on data that never changes, use `SIM:DEMO`.
2. **Pick a timeframe** from the toolbar (`1m` … `M`; the arrow menu has `30m` and `3M`).
3. **Read the default studies.** New charts open with the **DeMark-style stack**: Sequential (with TDST and risk levels),
   Combo, TD Lines, DeMarker I and REI. [STRATEGY.md](STRATEGY.md) (also at the end of the in-app Guide) explains how the studies
   work together. The small numbers above and
   below the bars are setup counts (1–9). The boxed **13** is a completed countdown. To put the stack on an existing chart, use
   **Studies → Templates → DeMark-style stack**.
4. **Check the DeMark Status panel** (right side; on phones, the **DeMark** tab). It summarises the live count on the daily,
   weekly and monthly charts and shows how past signals on this symbol played out.
5. **Hover (or tap) a bar with the Rule Inspector open** to see exactly which rule conditions passed on that bar.
6. **Add an alert** (Alert button / Alerts tab) for a signal you care about, such as *Seq BUY SETUP 9*, so you don't have to
   watch the screen.

Deep links work too: `/?symbol=BINANCE:ETHUSDT&interval=4h` opens straight to that chart.

---

## The screen

### Desktop
- **Top bar:** symbol, compare (**+**), timeframes, chart type and price scale, Studies, Alert, Replay, chart grid and
  saved layouts, Panels menu, undo/redo, snapshot, command palette, shortcuts, theme and settings.
- **Left rail:** drawing tools, magnet, hide-all and remove-all drawings.
- **Centre:** the chart grid (1 to 8 charts).
- **Docked panels:** drag any panel tab to rearrange; drag the edges to resize. The layout is saved automatically. Close a
  panel with its ×, and reopen it from **Panels**.
- **Status bar:** data source (and fallbacks), bar count, engine time, last update, and the chart-library attribution.

### Phone
- The chart fills the screen. Pinch to zoom, drag to pan, and tap a bar to see its values.
- **Top bar:** symbol · timeframe · studies (*f*) · drawing tools (pencil) · **⋮** for chart type, price scale, compare, replay,
  volume profile, snapshot, undo/redo, theme and settings.
- **Bottom tabs:** Chart, Watchlist, DeMark, Alerts, and **More** (every other tool). Picking a symbol anywhere, whether in a
  watchlist, screener row or status row, takes you back to the chart.
- Dialogs open full screen. Add Meridian to your home screen (Share → *Add to Home Screen* on iOS, *Install app* on Android)
  and it runs like an app.

---

## Charts

### Symbols and data sources
| You type | Data comes from |
|---|---|
| `AAPL`, `SPY`, `^GSPC`, `ES=F`, `EURUSD=X` | Yahoo, with Stooq as a fallback (Alpaca / Twelve Data if the server has keys) |
| `BINANCE:BTCUSDT` | Binance, with a live WebSocket stream; Coinbase as a fallback |
| `SIM:DEMO`, `SIM:TREND`, `SIM:CHOP` | Simulated series for practice (always badged) |
| `SAP.DE`, `RY.TO`, `VOD.L`, `7203.T` | Yahoo, on the listing's own exchange hours, time zone and currency |

The **Symbol** panel shows the exchange, session calendar, time zone and which provider actually served the data.

### Ratio and spread charts (symbol expressions)
Type arithmetic on symbols into symbol search to chart one market against another, like `SPY/RSP` or `ETHUSDT/BTCUSDT`.
Other platforms call these *ratio*, *relative-strength* or *spread* charts. A rising `SPY/RSP` means the cap-weighted
S&P 500 is beating the equal-weighted one, so leadership is narrowing to the largest stocks. A rising `ETH/BTC` means ether
is outperforming bitcoin.

- Use `/ * + -` and parentheses: `SPY/RSP`, `GLD/SLV`, `XOM - CVX`, `(XLY + XLK)/2`, `QQQ*100`. Put spaces around `+` and
  `-`. `BRK-B` without spaces stays a ticker.
- Typing `ETH/BTC` offers **BINANCE:ETHBTC** first: the real cross pair, which streams live. Next it offers the ratio of the
  two USDT pairs. On Yahoo, `ETH` and `BTC` are Grayscale ETFs, so the expression as typed is listed last.
- The chart shows an **Expression** badge. Every study works on it, including Sequential, Combo, TDST, DeMarker and
  Ichimoku, and so do alerts, the screener, the MTF Matrix, the Signal Tester and watchlists.
- How the bars are built: the first symbol sets the bar times. Open, high, low and close are each divided (or added, …)
  field by field, then high and low are widened to cover the open and close. There is no volume, so volume-based studies
  read zero. If one market is closed on a day the other trades, its last close is used.

### Timeframes, sessions and the forming bar
Bars follow each market's real session: NYSE hours and holidays, CME's overnight session, FX's 24×5 week, and crypto 24×7.
The **last bar is "forming"** until its session or period actually closes. A daily stock bar closes at 16:00 New York time;
a weekly bar closes at the Friday close.

While a bar is forming, every study evaluates it **provisionally**. Its counts are drawn hollow and tagged `PROV` in the legend,
and they can still change or disappear. **Nothing is final until the bar closes.** This is the most important habit in
Meridian: never act on a provisional 9 or 13 as if it were complete.

### Chart types and scales
- **Candles, hollow candles, bars, line, area, baseline.**
- **Heikin Ashi** smooths the candles for *display*. Studies still run on the real prices underneath.
- **Renko** and **Range** bars replace time with price movement, and studies run on the bricks. By default the box size is
  set from recent volatility (average true range, 14 bars). **Chart type → Box size…** changes the ATR length or sets a
  fixed size in price units.
- **Scales:** regular, logarithmic (use it for long histories), percent, and indexed to 100 (use it to compare symbols).
- **Adjustment:** split-adjusted (default), split + dividend, or unadjusted.
- **Compare (+):** overlay up to five other symbols.
- **Visible-range volume profile:** volume by price for whatever is on screen.

### Reading what's on the chart
- **Hover** any count, marker, level, line, cloud, wave label or the heat strip for a one-line tooltip. **Click** (or **tap** on
  a phone) to open a card that says what the element means, its value and bar date, and the study's description, with a
  shortcut to the study's settings. Every study's card also has an **In plain English** section: what the study is telling you
  without jargon, and what its **buy signals** and **sell signals** look like (text in `apps/web/src/chart/studyGuide.ts`). It
  is a reading guide, not advice; [RESEARCH.md](RESEARCH.md) has the evidence on which signals held up. `Esc`, the ×, or
  clicking empty chart closes it.
- Charts open with the **newest bar at the right edge**. Changing the symbol or timeframe keeps your zoom; by default it jumps
  back to the newest bar (Settings can keep your position instead). When you scroll back in history, a **»** button at the
  bottom right returns to the newest bar.

### Multiple charts, link groups and layouts
- **Grid** (top bar): 1, 2, 3, 4, 6 or 8 charts. New panes copy the active chart's studies at other timeframes.
- **Link groups:** click the small dot in a chart's top-right corner to cycle colours. Charts with the same colour share their
  symbol (and their timeframe, if *Link groups also sync interval* is on). **Crosshair sync** and **date-range sync** are in
  the grid menu.
- **Saved layouts** store the grid, every chart's symbol, timeframe and studies, and the panel arrangement. Save one per
  routine, for example "Morning top-down" or "Crypto intraday".
- `Alt 1…8` focuses a chart. `←`/`→` scroll and `+`/`−` zoom.

---

## Studies: adding and configuring

Press `/` or click **Studies**. Browse by category, search, star favourites, or open **Scripts** (your own) and
**Templates** (saved sets of studies).

**Solo a study:** click or tap its name in the chart legend. That study stays bright (its lines get 1 px thicker) and every
other study fades back, like solo on a mixing board. The price-scale tags of the faded studies are hidden and the signal heat
strip shows only the soloed study's signals. Its row is outlined, and its **Hide**, **Settings** and **Remove** buttons
appear as labelled chips large enough to tap on a phone. Tap the name again, or press `Esc`, to bring every study back.
Hovering a name with a mouse still shows the small icon buttons without soloing.

Click the gear next to a study's name in the chart legend (or **Settings** on a soloed study) to open its settings:
- **Inputs** are generated from the study's rules. A **⚠** badge marks rules still awaiting verification. **Presets** apply
  common variants, such as the crypto Ichimoku periods or the 70/30 zones for DeMarker.
- **Style:** one section for each thing the study draws, like the display settings in TradingView or Symbolik. Each
  section has **Show**, **Colour** (swatch, hex and opacity %), and where they apply **Font size**, **Line width**,
  **Line style** and **Plot type**. DeMark-style studies name their sections: Sequential and Combo have *Buy / Sell
  setup* and *Buy / Sell countdown*, where one setting covers the 1–8 counts and the 9 or 13. D-Wave has *Up wave*, *Down
  wave* and *Fibonacci guides*; each wave section has a **Wave 5 at 2× size** switch that draws that sequence's 5 label
  twice as large as its other wave labels. Other studies get a section per plotted line, histogram, cloud or level, and their labels
  and lines are grouped by colour (for example *Labels · bullish*). **Reset style** goes back to the theme palette.
- **Visibility:** show the study only on certain timeframe buckets (minutes, hours, days, weeks, months).
- **Save as default** applies these inputs and this style to every new instance; **Defaults** resets the inputs.

The **DeMark-style stack** template is built in (see [STRATEGY.md § The default layout](STRATEGY.md#the-default-layout)).

Template workflow: set up a chart the way you like, then **Studies → Templates → Save active chart's studies as template**.
Apply it to any chart in one click.

---

## DeMark-style studies — what each one tells you

All of them share two ideas. **True high/low** includes the previous close, so gaps count. And **every buy rule has a mirrored
sell rule.**

### Sequential — setup, TDST, countdown
**Price flip.** Before a buy setup can begin, the closes must "flip": the prior close was above the close five bars before it,
and the current close drops below the close four bars back. (The sell flip mirrors this.)

**Setup (1–9).** From the flip, count consecutive bars that close below the close four bars earlier. Any bar that fails resets
the count. **Setup 9** (`Seq BUY SETUP 9`) means the decline has been persistent. Read it as *the move is mature*, not *the
move is over*.

**Perfection.** A buy 9 is *perfected* when the low of bar 8 or 9 undercuts the lows of bars 6 and 7. An unperfected 9 is
drawn differently and can perfect later. A perfected 9 shows the sellers actually pushed into new lows at the end.

**TDST levels.** A completed buy setup draws **TDST resistance** at the highest true high of its nine bars. A completed sell
setup draws **TDST support** at its lowest true low. Each level is drawn from the completed setup until the next same-direction
setup replaces it, and the active ones are tagged on the price scale. These levels are the "trend test": a close back above TDST resistance after
a buy setup says buyers have retaken the whole setup range. Breaks fire `TDST RES BREAK` / `TDST SUP BREAK`.

**Countdown (1–13).** After a 9, Meridian starts counting bars, not necessarily consecutive, that close at or below the low
two bars earlier. The **13th** count also has to undercut the close of countdown bar 8. If it doesn't, you see a **`+`** and
the 13 is deferred until a later bar qualifies. **`Seq BUY CD 13`** marks a longer-duration exhaustion than a setup 9. A
reaction is expected within about **12 bars** of the 13 (the status chip stays up for that window); if none comes, the trend
is likely to continue. Two elective inputs tighten the count: **8 vs 5** (bar 8 must also reach the close of bar 5, else `+`)
and **Intersection** (the countdown waits until a bar's high gets back to the low of a setup bar three or more bars earlier,
so a runaway setup doesn't start counting straight away).

**Cancellation and recycling.** A countdown in progress is cancelled when an opposite setup completes, or when a whole bar
clears the setup's TDST level (for a buy countdown: the true low is above TDST resistance). Both are switchable, and a
close-only TDST test is available. A countdown **recycles** (restarts, shown as `R`) when a later same-direction setup is
100–200% the size of the one that started it, or when a later setup runs on to 22 bars. These rules exist so a count doesn't
run on after the trend underneath has changed.

**Risk levels.** For each completed setup and countdown, Meridian draws a dashed **risk level** at the extreme bar's true low
minus its true range (mirrored for sells). It is a natural "the idea was wrong" line. `SEQ RISK BREACH` fires if price
closes through it.

Useful inputs: aggressive countdown (uses lows instead of closes, so it counts faster and noisier), setup extension (10+),
show failed setups (keeps the numbers of setups that reset before 9; off by default), TDST mode, and the countdown-13
qualifier.

### Combo
Same setup as Sequential, but the countdown begins on **setup bar 1**, and each counted bar must meet stricter tests: a close
at or below the low two bars back, a lower low and a lower close than the prior bar, and a close below the previous counted
bar's close. **Version 2** relaxes the rules from count 11 on. Cancellation, recycling and the 12-bar window work as in Sequential
(Intersection and 8 vs 5 are Sequential-only). Combo often finishes at a different time than Sequential. When both show 13
near the same place, the two methods agree.

### D-Wave
A mechanical, Elliott-style wave labeller built from N-bar highs and lows (default ladder 21/13/8; wave 1 is a high at or
above the previous 13 highs). It labels waves 0–5 and A–C, shifts waves when price forces it (for example, wave 2 moves right
if wave 4 undercuts it), and confirms wave C when price trades below wave A's low. The C label then keeps following the move to its extreme
until the next sequence reaches wave 3. A **`+`** marks where a wave was first
recognised before it shifted right. Both directions are drawn at once: up sequences in red and down sequences in green. Where
they share a leg (one sequence's 5 → A is the other's 0 → 1), the leg is drawn in alternating red and green dashes. The wave
labels sit past any counts or markers stacked on the same bar. A close-based preset is available. Use it to see **where in a larger advance or decline** you are. A setup 9 during wave 5
reads very differently from one during wave 3. The optional Fibonacci guides show the "ideal" retracement and extension zones.

### Propulsion ⚠
From a swing low → swing high, momentum *M* is a fraction of the range (default 23.6%). A pullback that gives back at least
*M* without breaking the swing low sets a **trigger** (pullback + M) and a **target** (pullback + 2M). A close through the
trigger suggests the trend is resuming. Lowest-confidence study in the set. Verify it before you trust it.

### Range Projection and REBO
**Range Projection** uses the previous bar's open, true high, true low and close to project the current bar's likely **high
and low**. **Tolerance levels** sit a fraction of the prior true range above and below today's open when it opens inside the
projection; when it opens outside, **buffer levels** take their place, and clearing the buffer in the direction of the open
(`RP BUFFER UP/DOWN`) suggests the bar resolves outside the projection. If price reaches the projected high *before* the
downside tolerance, that's read as "expect a close above the projection" (and mirrored). Because "which came first" depends on
the order of ticks inside the bar, this study is honest about history: past bars use a fixed convention, and only live bars
use real tick order.

**REBO** (range expansion breakout) draws levels at 23.6%, 61.8% and 100% of the prior range from the open (or the prior
close), biased by the prior bar's direction. 23.6% is a low-risk entry area and 61.8% a likely exhaustion area, though price
often runs past it. The range can be true or chart range, averaged over several bars. Use these as intraday reference levels.

### DeMarker I and II
Oscillators (0–100) of how much recent bars pushed to new highs vs. new lows (I) or of buying vs. selling pressure built from
the bar's high and close against the prior close and its own low (II: buying = high − prior close plus close − low; selling =
prior close − low plus high − close). Zones default to 60/40. **Duration matters:** a short visit to an extreme that
ends is a classic reversal cue (`DEM1 OS EXIT`). A long stay (more than 13 bars by default) is flagged as a *trend*, and
reversal signals are suppressed. The **qualified** variants require the exit bar to also beat the prior bars' closes.

### REI and POQ
**REI** (range expansion index, ±100) measures range expansion only when bars overlap. That filters out runaway gaps. **POQ**
is a qualified entry after REI has stayed oversold (or overbought) for six or more bars and then shows a specific
open-and-break pattern. Good for timing *after* exhaustion is already visible elsewhere.

### Pressure ⚠
Volume-weighted buying vs. selling pressure (0–100) with DeMarker-style zones. Use it to check whether volume confirms a count.

### Differential family
Two-bar patterns that compare buying pressure (close − true low) and selling pressure (true high − close) against the closes.
**Differential** shows pressure diverging from two lower (or higher) closes, which hints at exhaustion. **Reverse
Differential** is meant to show continuation. ⚠ As written in Meridian's spec, Reverse Differential Up uses the same
conditions as Differential Down, so it is **off by default** until its exact rule is confirmed. **Anti-Differential** marks a
low that forms without two straight down closes: down, down, up, then down, where the up bar dipped below the bar before it.
`ANTIDIFF UP CONFIRM` fires if the next bar trades above the signal bar's high or closes above its close (mirror for highs).

### Open-based patterns
**TD Open, Trap, Clop, Clopwin, Camouflage.** Each compares today's open with yesterday's range or open/close, then waits for
price to trade through a reference level (TD Open: an open beyond yesterday's range that reverses back to yesterday's
close). They trigger *during* the bar (provisional) and finalize at the close. They are short-term entry-timing tools.

### Points, Lines and Trend Factor
- **TD Points** are swing highs and lows of a chosen level (a high with *n* lower highs on each side). They confirm *n* bars
  later, so a point is provisional until then.
- **TD Lines** connect the two most recent descending point highs (supply) or ascending point lows (demand). A **qualified
  breakout** must pass at least one of three tests; the projection target is printed on the chart.
- **Trend Factor** draws levels every 5.56% from a pivot (11.1% and 22.2% are emphasised). The automatic pivot is the latest
  swing high once price has rallied 5.56% from the prior low (or the swing low after a 5.56% decline). It uses the bar's high
  if that bar closed up, otherwise its close (mirrored for lows). These are quick reference grids for targets and stops.
- Point levels go up to 21 for both Points and Lines.

### Moving Averages I and II ⚠
**MA I** appears only after a strong thrust (a low above the highest high of the prior 12 bars) and stays for a few bars. Its
presence says momentum is unusually strong. A close through the opposite MA I line counts as a breakout only once the next
bar opens beyond that close and then trades beyond its own open (`TDMA1 UP/DN BREAKOUT`). **MA II** plots a short (3) and long
(34) moving average on the price chart: bullish while the short is above the long, with an optional percent offset.

### Meridian composites
All five are under **Studies → Meridian**. Exhaustion Confluence and Count Consensus each add a pane and are not in the default
stack. Exhaustion Zone, Exhaustion Window and Forward Cone draw on the price pane and are part of the default stack.

**Exhaustion Zone** answers "where is this move most likely to stall?" Each support level the other studies already draw below
price (TDST, setup and countdown risk, the Ichimoku cloud edge and Kijun, TD Line and Propulsion downside targets) is a
candidate. The study looks for the band one ATR tall holding the most of them and draws it as a dashed green **Buy zone (n)**
box, n being how many levels it holds. The red **Sell zone** does the same with resistance above price. A zone needs at least 2
levels; a lone level is just that level. Weights (TDST counts double), the band height, padding and minimum are under Inputs.
Price trading into a zone fires `ZONE_BUY_TEST` / `ZONE_SELL_TEST`. The status card and Data Window list the levels; Style →
"(history)" shows how the zone moved on past bars. Read it as a map, not a target: a buy zone that gives way on a close means
every support in it failed.

**Exhaustion Window** answers "when can the count finish?" Dotted lines past the last bar mark where a setup 9 (`B9` / `S9`)
completes if it keeps going, and where each running countdown can reach 13. When every bar so far has counted, one mark (`B13`)
shows it; otherwise `earliest` is the soonest it can happen (every bar from here counts) and `est.` is where it lands at the
pace so far. Combo marks are lighter (`Combo B13`). Each mark's label carries its date, the time axis runs on past the last bar to the
furthest mark, and a chart that opens on the newest bar widens to show them. To see where the windows of several
timeframes line up, open the **Window Timeline** panel (below). `WINDOW_BUY_NEAR` / `WINDOW_SELL_NEAR` fire when a 13 is 3 bars away or less.
A countdown can still be cancelled or recycled first, so the window says when to watch, not that a turn will come.

**Forward Cone** answers "what usually came next?" It finds every past bar on this chart that was in the same state as the
newest bar (the Sequential count phase, the side of the Ichimoku cloud, the DeM I zone) and shows where price went over the
following 21 bars, scaled to today's volatility. Nobody can predict 21 individual candles; this is the range that held.

- **On the chart:** a shaded fan to the right of the last bar. The dashed line is the median outcome, the darker band held
  half of the cases and the lighter band four in five. The numbers at its right edge are those moves in percent from the
  last close. The fan is green when the cases lean up, red when they lean down and blue when they do not lean.
- **The lean:** the cases lean only when clearly more (or fewer) of them closed higher than is normal for this chart, and
  only when enough separate cases back it. Neighbouring bars share most of their next 21 bars, so the card also shows how
  many cases are a full horizon apart. With too few, the match is loosened step by step, down to "all bars", which is a
  plain volatility range.
- **Levels:** when the cases lean, a dashed **Target** (the median best move of those cases) and **Stop** (the nearest
  Sequential risk level, or the adverse move four in five cases stayed inside) are drawn, each with the share of cases that
  reached it first. A bar that touched both counts as stopped.
- **Track record:** every forecast is scored against the close that came 21 bars later, so the record is out of sample.
  The DeMark Status panel says how often the 80% range held and whether matching on state beat the all-bars forecast. If it
  did not, read the fan as a volatility range and ignore the lean. The fan corrects its own width from these scores.
- **Signals:** `CONE_BULL` / `CONE_BEAR` when a lean appears, and `CONE_BREAK_UP` / `CONE_BREAK_DOWN` when price closes
  outside the range drawn at that signal: the setup failed or over-delivered. Both work in alerts and the Signal Tester.
- **Options (Inputs):** *Bars ahead* (presets 8, 13, 21, 34; shorter is narrower and is scored more often), *Show ghost
  candles* (one similar past case replayed faintly from the last close: an illustration, off by default), *Show the range
  drawn at the last lean signal*, and the matching thresholds. Style → "(as forecast)" overlays where each past forecast
  put price, to see the track record on the chart.

Together they give the "where and when" for the [checklist in STRATEGY.md](STRATEGY.md#the-checklist-in-meridian):
a buy 13 due inside the window while price sits in
the buy zone, on more than one timeframe, is the confluence worth waiting for. The trigger and risk rules still apply.

**Exhaustion Confluence** answers "how stretched is this move?" with one 0–100 score per side. Green bars above zero are the
**buy** score (a decline is stretched), red bars below zero the **sell** score (a rally is stretched). The dashed lines are the
threshold (60). Crossing it fires `CONFLUENCE_BUY` / `CONFLUENCE_SELL`; a score of 25 or more also shows a status chip.

The score is a weighted average of seven parts, each worth 0 to 1 (weights are editable under Inputs → Weights):

| Part | Weight | Full credit when |
|---|---|---|
| Sequential setup | 1 | the setup reaches 9 (a completed 9 or 13 stays at full credit for 5 bars) |
| Sequential countdown | 2 | the countdown reaches 13 |
| Combo countdown | 1.5 | the Combo countdown reaches 13 |
| DeMarker I | 1 | 5 bars in the zone. Credit drops to 0 once the stay passes the duration limit (13 bars) |
| REI | 1 | REI is in its zone |
| TDST proximity | 1 | the close is on the opposite setup's TDST level, fading to 0 at 1.5 ATR away |
| Higher timeframe | 1.5 | the next timeframe's setup is at 9 or its countdown at 13. Off by default: turn on *Use higher timeframe* |

With the higher timeframe off the weights add up to 7.5, so a fresh Sequential 13 alone scores about 27. Reaching 60 takes
several parts at once. Hover a bar (or use the Rule Inspector) to see which parts contributed. The score is context, not an
entry: wait for the trigger and use the risk level, as in [STRATEGY.md](STRATEGY.md#the-checklist-in-meridian).

**Count Consensus** answers "does this 13 depend on which rules I use?" It runs four variants side by side: Sequential
standard (blue), Sequential aggressive (purple), Combo strict (orange) and Combo v2 (teal). Each line steps through its
countdown, sell countdowns up toward +13 and buy countdowns down toward −13. The histogram counts how many variants finished a
13 within the last 5 bars. When at least 3 of 4 agree, a boxed `3/4` or `4/4` marker appears and `CONSENSUS_BUY_13` /
`CONSENSUS_SELL_13` fires. A 4/4 signal holds whichever rule set you prefer. One that only one variant produces is fragile.
Widening the window lets Combo (which often finishes earlier) and Sequential (later) agree on the same move.

**Signal heat strip** (Settings): a strip along the bottom of the price pane showing which DeMark-style events fired on each
bar. Click or hover a cell for the detail.

**Overbought / oversold glow** (Settings, on by default): studies in their own pane glow where they push past their extreme
levels, so you can see what each one is flashing at a glance. Past overbought a line glows red, with the area between it
and the level filled. Past oversold it glows green. For histograms and stepped counts, each bar past the level lights up
the zone behind it, out to the pane edge. While the latest bar is still in a zone, the whole pane takes on a tint and
that edge glows. Both are fainter when only the forming bar is in the zone, since the bar can still close back out.
DeMarker I has no edge glow and no tint; only its line glows.
Studies on the price pane never glow, because that pane would get too busy. Hiding a level in the study's Style tab
turns off its glow.

| Study | Red | Green |
|---|---|---|
| RSI, Stochastic, Stochastic RSI, CCI, Williams %R, MFI, DeMarker I and II, REI, Pressure | above overbought | below oversold |
| Exhaustion Confluence | sell score past the threshold | buy score past the threshold |
| Count Consensus | a variant completes a sell 13 (+13) | a variant completes a buy 13 (−13) |
| Perp Funding Rate | funding ≥ +extreme (longs crowded) | funding ≤ −extreme (shorts crowded) |
| Perp Long/Short Ratio | ratio ≥ *Longs crowded at* (2.5) | ratio ≤ *Shorts crowded at* (0.75) |

**Perp Open Interest** glows amber, not red or green, when OI changes by 5 % or more over the lookback. A surge or drop
says positioning moved fast, not which way price goes. It needs *Display: OI change %*, because the USD view has no
threshold on its scale.

**Market-Moving News** (Studies → Meridian composites) marks significant news on the price pane, but only where it mattered:
the news moved this symbol (a bar with a range at least 1.5× its recent average, on the day or the day after) **and** a
price flip happened within 3 bars either side. That keeps the chart to the handful of events that coincided with a turn.

- `CO` = company news (an 8-K filing: earnings, a deal closing, bankruptcy, restatement, …, or a coin event such as a
  halving), `IND` = industry news (the SVB failure for banks, an OPEC decision for energy, DeepSeek for chips), `MKT` =
  market-wide news (Brexit, an emergency Fed cut, the 2025 tariff shock).
- **Below the bar, green:** the nearby flip turned price up. **Above, red:** it turned down. Hover for the headline(s) and how
  far away the flip was; the stars give the importance (★ notable, ★★ major, ★★★ landmark).
- A marker can appear a few bars **after** the news: when the flip comes later, the marker is placed back on the news bar once
  the flip prints. Nothing is ever shown before it could have been known.
- Settings: pick the scopes, the minimum importance (default ★★), the flip window, and the reaction threshold. Turn off
  **Only near a price flip** or **Require a price reaction** to see every rated event.
- Alerts, the screener and the Signal Tester can use `NEWS_AT_FLIP_UP` / `NEWS_AT_FLIP_DOWN`, e.g. "after a market-wide
  shock at a bullish flip, what did this symbol do over the next 20 bars?"
- Company filings need `SEC_USER_AGENT` on the server (an app name and a contact e-mail; SEC asks every automated client
  for one). Without it you still get the industry and market-wide calendar. The calendar is built in and updated with the
  app; it does not stream live headlines.

**Large 9s and 13s** (Settings → *Setup 9s and countdown 13s* → *Large, with perfection arrows*): draws completed setup 9s
and countdown 13s (Sequential and Combo) in large bold digits so they stand out from the small running counts. A perfected 9
gets an arrow beyond it (▼ over a sell 9, ▲ under a buy 9), and a perfection that arrives after the 9 is drawn as an arrow
alone. *Compact* (the default) keeps the small boxed style.

---

## Cycles (FSC method)

The *Cycles (FSC method)* category holds four studies built on the published work of the Foundation for the Study
of Cycles (cycles.org): Dominant Cycles, Cycle Composite, Seasonal Composite and Decennial Pattern. The Cycle Finder
panel goes with them.

**Dominant Cycles** (Studies → *Cycles (FSC method)*) looks for regular rhythms in price the way the Foundation for the
Study of Cycles describes for its Cycle Scanner. Each scan takes the last 300 closes and:

1. removes the trend (a Hodrick–Prescott filter, so what is left swings around zero);
2. measures how strongly every cycle length from 10 to 100 bars is present (a Goertzel spectrum);
3. keeps the peaks that repeat in phase across the window: the Bartels test turns that into a *genuine %*, and a cycle
   needs 49 % or more;
4. ranks what is left by **strength**, its amplitude per bar. A 60-bar swing of 200 points moves price more per bar than a
   110-bar swing of 300 points, so it ranks first even though it is smaller.

**Reading it.** The study's pane draws the **composite** (the strongest three cycles added together) over the **detrended
price**. When the two move together, the cycles are describing the market well; when they drift apart, they are not. On
the price chart a dashed line projects trend plus composite one dominant cycle ahead, starting at the last close, with dated
**Cycle low** and **Cycle high** marks. `CL` / `CH` labels mark bars where the composite made a projected low or high; the
same turns are the `CYCLE_LOW` / `CYCLE_HIGH` signals for alerts, the screener and the Signal Tester. The status chip reads
like `Cycle 42 · 78% · Low in 5`.

**Caveats.**
- Cycles are timing tools, not price targets: use the dates, not the height of the projection.
- A genuine % of 49 is a low bar. On pure noise about half of all spectral peaks pass it. Prefer cycles above 80 % that
  persist over several scans (watch *Dominant period* in the Data Window).
- The pane is rescanned every 5 bars (*Rescan every*), so it changes in small steps and never uses later bars. The
  projection and status chip are rescanned on the newest bar and are redrawn as it changes.
- Turn on *Analyse log prices* for long histories with big percentage moves (crypto, decades of stock data).
- The white paper does not publish its λ, how much recent data sets the phase, or its exact Bartels variant. Those three
  inputs carry ⚠ marks and may change once they can be checked against the FSC's own tool.

**Seasonal Composite** averages the path of every complete past year, week by week: the same kind of chart the Foundation
draws for the Dow over about 90 years, but from this symbol's own history. By default each year's own gain or loss is
removed first, so the line shows the *shape* of a typical year rather than the average annual return. `SL` / `SH` labels
(and the `SEASONAL_LOW` / `SEASONAL_HIGH` signals) mark the first bar of the weeks where that shape bottoms and peaks. The
price chart gets a dashed projection of the next year with dated *Seasonal low* and *Seasonal high*. The Data Window and the
status chip say how the next 4 weeks went in past years (average change, % of years up), which is the number to check
before trusting a seasonal turn. It needs 5 complete years, so use it on daily charts with at least that much history, or
on weekly charts.

**Decennial Pattern** groups calendar-year returns by the last digit of the year (years ending in 5, in 0, …), as the
Foundation does for 1900–2019. Its pane shows the average for the current year's digit as a histogram and this year so far
as a line. With one century of data each digit has only ten years behind it, so treat it as background, not a signal. Use
a weekly or monthly chart: a daily chart's first load holds only a few years.

**Cycle Composite and the Cycle Finder.** The FSC's own charts draw a composite of a few chosen cycles (say 184 and 357
weeks on the S&P 500) right across the price chart and into the future. The **Cycle Finder** panel (Panels → *Cycle
Finder*; phone: More) helps you choose them, and the **Cycle Composite** study draws the result.

1. Open the finder with a weekly or daily chart active. It loads up to 5,000 bars and draws the **spectrum**: how strong each
   cycle length is, on a log scale. Triangles mark the peaks (green when the Bartels test calls them genuine); dashed lines
   mark commonly cited cycles (Hurst-style 20/40/80-day, annual, 40-month, 4-year, 9-year, decennial, …).
2. The table lists each peak and each catalog cycle measured on its own: amplitude, strength, genuine %, which other
   length it is a harmonic of, and when that cycle alone next bottoms and peaks.
3. Tick cycles (or click their triangles) to build a composite. The magenta box gives its fit r² (hindsight), its
   **test r** (fitted without the last 20 % of bars, then projected through them) and the share of random-phase cycles it
   beats, plus the composite's next lows and highs.
4. **Find best combination** tries every set of up to 3 of the ticked cycles (or of the strongest genuine peaks) and ranks
   them by BIC on the fitted part only. Click a row to use it.
5. **Draw on chart** adds or updates the Cycle Composite study: a magenta curve on its own scale, solid over history and
   dashed ahead, with dated *Cycle low* / *Cycle high* marks. **Draw with test** also draws the divider where the fit ends,
   so you can see how the projection did on bars it never saw.

On SPY weekly since 1993 the finder's two strongest genuine peaks are 183 and 360 weeks, and the search ranks that pair
first, close to the 184/357 the FSC charts use. Its test r on the last 7 years is about 0.56, better than 98 % of random
phases. That is evidence of some timing skill, not a forecast: a composite with a low test r or one that beats fewer than
90 % of random phases is a curve fitted to the past, and the panel says so.

---

## Ichimoku and the standard library

**Ichimoku** (9/26/52, crypto preset 20/60/120/30): Tenkan and Kijun are range midpoints. The cloud is plotted 26 bars into
the **future** using real future session times. Chikou is plotted 26 bars back and is never used for current-bar signals.
Signals classify TK crosses as strong/neutral/weak by cloud position, and flag cloud breaks, Kumo twists, Chikou crosses and a
flat Kijun ("magnet"). Optional time-theory marks are drawn at 9/17/26/33/42/65/76 bars from a pivot.

**Standard library (39):** SMA/EMA/WMA/HMA/DEMA/TEMA, VWAP, Supertrend, Parabolic SAR, ADX/DMI, pivot points, ZigZag, linear
regression channel, Bollinger, Keltner, Donchian, ATR, historical volatility, RSI, Stochastic, Stoch RSI, MACD, CCI,
Williams %R, ROC, MFI, OBV, Chaikin Money Flow, A/D line, Volume, session volume profile, relative strength vs. a benchmark,
correlation, and six **positioning** studies (Studies → Volume): Perp Funding Rate, Perp Open Interest, Perp Long/Short
Ratio (crypto, free OKX feeds), Spot CVD and Perp CVD (aggressive buying minus selling on Binance spot and OKX perps)
and Equity Short Interest / days to cover (US equities, free FINRA snapshots). Under
Studies → Fundamentals, **Valuation** plots P/E, earnings yield, market cap, price/sales or price/book for US stocks from
SEC filings, each filing counting from the day after it was filed (needs `SEC_USER_AGENT`, like company news).

**Elliott Wave (multi-degree)** (Studies → Trend) counts waves at up to three sizes at once. The largest waves are
labelled I–V then A–B–C (amber). Each is counted again inside itself, (1)–(5) or (A)–(B)–(C) (blue), and again,
i–v or a–b–c (violet). Waves with the trend (1, 3, 5, A, C) split into five, corrections (2, 4, B) into three. Labels for
the same pivot stack outwards, smallest nearest the bar, so the end of wave III also reads (5) and v. The largest degree
uses D-Wave's machine on a 34/21/13 ladder, the smaller ones 13/8/5 and 5/3/2. With **Elliott's rules** on (default), a
wave 4 that dips into wave 1's range, or a wave 5 that would leave wave 3 the shortest, re-labels the count rather than
breaking a rule. For the wave still forming at each degree, dotted **projections** mark the usual Fibonacci targets
(for example wave 3 at 1, 1.618 and 2.618 × wave 1, or wave 4 at 23.6–50 % of wave 3), with their prices. A dashed
**invalidation** line marks where that count would be proven wrong. The status chip reads the position from largest to
smallest, e.g. `EW III › (3) › iii`. Labels, ladders and ratio sets are all inputs. Rules are in `INDICATORS.md` §16.
Screenshots on the simulated series: [light](screenshots/elliott-demo-light.png), [dark](screenshots/elliott-demo-dark.png).

How they complement the DeMark-style set: use a **trend filter** (200-period MA, Supertrend, ADX, or the Ichimoku cloud) to
decide *which direction of exhaustion matters*. Use **volatility** (ATR, Bollinger width) to size stops. Use **volume** (OBV,
CMF, the profile) to check whether a move had participation. Use **positioning** to see whether leverage is crowded the same
way as price exhaustion (funding extremes, rising OI, high days to cover). Put **Spot CVD** and **Perp CVD** side by side:
a rally that perp buyers drive while spot CVD falls is leverage chasing, and often fades.

---

## Drawing tools

18 tools: trend line, ray, extended line, horizontal line and ray, vertical line, parallel channel, Fibonacci retracement,
extension and time zones, rectangle, ellipse, freehand path, text, price label, long and short position, and measure.

- Pick a tool (left rail, or the pencil on phones), then click/tap the chart. Two-point tools take two clicks.
  **Path** keeps adding points until you press `Enter`.
- **Magnet** (weak/strong) snaps points to the bar's open, high, low or close.
- Click a drawing to select it. Drag its handles, press `Delete` to remove it, `Ctrl/⌘ Z` to undo. Double-click a text or label
  drawing to edit it.
- **Long/short position** shows entry, stop, target and the reward-to-risk ratio. Set the stop on a TD risk level to make the
  plan concrete.
- Drawings belong to the **symbol**, so they appear on every chart and timeframe of that symbol. Manage them in the
  **Object Tree**.
- Price-crossing alerts can be attached to a drawing (Alerts → Drawing).

---

## Inspecting: Rule Inspector, Data Window, Object Tree

- **Rule Inspector.** Hover or tap any bar. For every DeMark-style study on the chart it lists each rule condition, whether it
  passed, and the exact values compared (for example `C=39.61 vs 39.31 · count 1`). Use it to learn the rules, to settle "why
  is there no 9 here?", and to check counts against another platform.
- **Data Window.** Every study output at the crosshair bar.
- **Object Tree.** Studies and drawings on the chart: show or hide, change colour, line style or text, clone, bring forward
  or send backward, and delete. Studies open their settings from here too.

---

## Watchlists and the DeMark Status panel

**Watchlists:** create several lists (Core, crypto, sector ETFs and so on), add symbols with **+**, and reorder them.
Each row shows last price, change, and the current daily DeMark-style chip (for example `S-CD6` = sell countdown at 6). Click a
row to load it.

**DeMark Status** (for the active symbol):
- One row each for **D / W / M**, with the live chips: setup count, countdown count, Combo count, TDST broken or intact. On the
  right it shows the most recent 9/13 and how many bars ago it fired. Tap a row to open that timeframe.
- **Active chart levels:** TDST resistance and support, setup risk levels, and current counts.
- **Signal statistics:** how this symbol behaved in the 20 bars after each past buy/sell 9 and 13: sample size, median
  return, hit rate, and **edge** (the average minus a random-entry baseline). Sell signals are measured as shorts.

The statistics are the reality check. If a symbol's past sell 9s were followed by *further* gains most of the time, a new
sell 9 on that symbol deserves little weight.

**Window Timeline** (tab next to DeMark Status; on phones, More → Window Timeline) puts the Exhaustion Window of every
timeframe on one calendar, so you can see at a glance when they line up:
- One row each for **M / W / D** (turn on **4H** for a fourth). Each running countdown is a bar from the earliest date it
  can reach 13 (the bright left edge) to the date it lands on at its pace so far. Solid bars are Sequential, hatched bars
  Combo, diamonds setup 9s. Green is buy, orange is sell. A **Today** line marks the current date.
- Where bars from two or more timeframes overlap on the same side, a shaded **beam** runs down the rows and the **Align** lane
  at the bottom shows a bar labelled with the timeframes (`W+D`). Sequential and Combo on the same timeframe don't count:
  that's what Count Consensus is for.
- The **Due** rail under the months flags the date each window opens (the earliest bar a 9 or 13 can print), in the
  side's colour, with a dotted line down to the bar it marks. Windows of one side that open on the same day share a flag.
- The timeline scrolls sideways past the chosen range to the furthest window: swipe on a trackpad, shift-scroll, drag
  with the mouse, or tab to it and use the arrow keys. The button at the top right names the next trigger date off
  screen and jumps to it; **‹ Today** jumps back to today.
- Hover or tab to any bar or flag for its count and dates in the readout line under the timeline. The **Alignments** list gives
  every overlap still ahead, with the counts behind it. **Trigger dates** lists every window still ahead by the date it
  opens, how many days away it is and where it is expected to land; click one to scroll the timeline to it. Click a bar, a row label or an alignment to open that timeframe's
  chart (an alignment opens its lowest timeframe).
- Controls: **All / Buy / Sell**, zoom **1M / 3M / 6M / 1Y** (how many days fill the panel; scroll for the rest),
  and **9s** / **Combo** to hide those marks; hidden marks also stop counting toward alignments. Your choices are
  remembered on this device.

Dates come from each timeframe's own bars and trading calendar, so a weekly bar covers its whole week and daily bars skip
weekends and holidays. As with the chart marks, a countdown can be cancelled or recycled before its window arrives.

---

## Screener and MTF Matrix

**Screener.** Tick one or more universes (US mega caps, sector ETFs, index ETFs, crypto majors, futures and FX, simulated, any of your
watchlists, or your portfolio: one universe per account that has open positions, listed as **Portfolio: *account name***,
plus **Portfolio: all accounts** when more than one account holds something), a timeframe, the studies to evaluate, and how recent a signal must be ("within N bars"). Optionally keep only rows
with specific signals. Scans run on the server with the same engine as the chart. Sort by signal recency, symbol or change, and click a row to
chart it.

The *Universes* menu is a checklist: tick several (two portfolios and a watchlist, say) to scan their combined symbols, each
listed once. **All portfolios** ticks every account's universe in one click; **Clear** unticks everything. With more than one
ticked, an **In** column shows which universes each symbol came from. Picks over 40 symbols are scanned in batches of 40.

**Templates.** The *Template* menu holds the five **exhaustion templates** from [RESEARCH.md](RESEARCH.md), the combinations that
held up over 107 symbols from 2007 to 2026. Three mark the likely end of a decline (*Combo 13 below the 200-day*, *Sequential 13
below the 200-day*, *Sequential and Combo 13 agree*); two mark a rally likely to stall (*weekly Combo 13 + daily sell 9*, *weekly
Sequential 13 + daily Combo 13*). Picking one sets the timeframe to daily, the lookback to 5 bars and the status columns to
Sequential and Combo, and shows what the template is and what the study found. The scan then lists only symbols where the
template fired within the lookback, labelled **Buy exhaustion** or **Sell warning** with how many bars ago. Templates that read
the weekly chart fetch weekly bars too, and only use weeks that have closed. The study found them useful on stocks and ETFs,
not on futures, FX or crypto. *Custom* returns to picking signals yourself.

**Run all templates** (next to *Scan*) scans the ticked universes with all five templates at once: daily bars, a 5-bar
lookback, one bar fetch per symbol. The *Template* menu switches to **All templates**. Rows show symbols where at least one
template fired, naming each one (green for the buy templates, orange for the sell warnings) with how many bars ago. A line
above the table counts the symbols each template matched. To change the timeframe or lookback, pick **All templates** in the
menu, set them, and press *Scan*.

**MTF Matrix.** Rows are symbols; columns are timeframes (15m to 1M). Each cell summarises the Sequential and Combo state as a
signed score: **+** means buy-side exhaustion (a decline is getting stretched), **−** means sell-side. **Confluence** is the
weighted average across the row. **Weights** lets you weight setups, fresh 9s, countdowns, fresh Sequential 13s
(`cd13`), Combo countdowns and fresh Combo 13s (`combo13`), and give higher timeframes more say. A 9 or 13 counts as fresh for
3 bars.

*Symbols* is the same checklist as the screener's *Universes*: tick one or more portfolios (or **All portfolios**),
watchlists or built-in lists and the matrix builds one row per symbol, each listed once, with an **In** column when more
than one list is ticked. It builds at most 60 symbols at a time.

Reading it: a strong row reading (for example +60 with weekly and monthly both positive) means the stretch shows on several
timeframes. Mixed signs mean the timeframes disagree, which is useful too: it often means a short-term counter-move inside a
larger trend.

---

## Signal Tester

**Event study** (default): tick the symbols in the *Symbols* checklist (**Active chart symbol**, built-in
lists, watchlists, portfolio accounts or **All portfolios**; several at once are combined, up to 20 symbols), a timeframe, a study and its signals,
and horizons (for example `1,5,10,20,60` bars). For each horizon you get the number of events, mean and median return, hit
rate, the worst (MAE) and best (MFE) excursions, the 10th/90th percentiles, a **random-entry baseline** (same symbols, same
horizons, seeded and reproducible), and **edge** (mean minus baseline). The histogram shows the full distribution.

**Strategy mode:** turn signals into trades. Options:
- Enter at the next bar's open or at the signal bar's close.
- Stop at the **TD risk level**, a percentage, an ATR multiple, or none.
- Time stop, take-profit, exit on the opposite signal, and allowing shorts.
- Fees and slippage in basis points per side.

You get an equity curve, drawdown and a trade list.

**Capital and execution assumptions** (the second strategy row). Every choice is stated under the results, so a reader knows
what the numbers assume:
- **Starting capital** and **position size**: a % of equity (100% = one fully invested position), a fixed dollar amount, a
  fixed share count, or the % of equity you'd lose if the stop is hit (risk sizing; entries without a stop are skipped).
  **Whole shares** rounds down.
- **Max open positions**: 1 means one trade at a time. Above 1, new signals open more positions while others are still
  open. Gross exposure never exceeds equity (no leverage), so a later position gets whatever capital is left.
- **Gap through stop/target**: a bar that opens beyond the level fills at the open (realistic, the default) or at the
  level (optimistic).
- **Stop and target in one candle**: daily bars don't say which came first. Count it as the stop (conservative, the default),
  the target, or whichever is nearer the open. The results count how many exits this rule decided, and how many were gap fills.
- **Check stops on the entry bar**: when you enter at the open, that same bar's range can already hit the stop (on by
  default).
- **Commission** per order in dollars, on top of fees and slippage in basis points.

The trade list shows shares, dollar P/L and whether an exit was a gap fill or a stop-and-target bar. The results show starting
and ending capital, the most positions open at once, and skipped signals by reason. With the defaults, the simulator matches
the earlier one-position version trade for trade (a regression test pins 33 configurations), except that stops now also
apply on the entry bar.

**The event study and strategy mode test different things.** The event study measures every selected signal, buy signals long
and sell signals short, from the signal bar's close, with no stops and no overlap rules. Strategy mode takes one position at a
time from the next open (by default), skips signals while a trade is open and, with shorts off, uses sell signals only as
exits. Each table states its own population (how many buy and sell signals, how many trades long and short) so the two are
never read as one test.

**Every result names its data.** The event study, the strategy and the DeMark Status signal statistics load up to 5,000 bars of
their own history; the chart loads 1,500 and scrolls back for more. Each result shows its symbol, provider, adjustment
method, first and last date and bar count, and the status bar shows the same for the active chart.

**Options (theoretical).** In strategy mode, set *Instrument → Shares + options (theoretical)*. Each stock trade then also
becomes an option trade: a call for a long and a put for a short, on the same entry and exit dates. You choose:
- the **expiration**: days to expiry, then either the monthly (third-Friday) expiration on or after it, or exactly that
  many days;
- the **strike**: by delta (0.50 ≈ at the money) or by % out of the money, rounded to a strike step;
- the **size**: a number of contracts, or a premium budget per trade (trades it can't afford are skipped and counted);
- **execution**: you buy at the ask and sell at the bid (spread as % of mid with a $0.05 minimum), plus a fee per contract;
- **volatility**: a fixed implied volatility, or trailing 20-day realized volatility × a multiplier (it changes over the
  trade, so a volatility drop costs money). Enter **earnings dates** to add an event premium of N volatility points in the
  days before each report; it disappears once the report is out. The price gap itself comes from the real stock data;
- optionally, **close at N days to expiry**; otherwise a contract held to expiration settles at intrinsic value.

The results show option trades, the option win rate next to the stock trades' win rate, total P/L, premium spent, return on
premium, average win and loss, how many expired worthless, and a trade list (contract, delta, volatility in and out, ask
and bid, stock and option returns, whether earnings fell inside). A warning box says that this is a **theoretical
simulation**. Meridian has no historical option quotes, so it can't show what these contracts actually traded at; a
real-quote backtest would need an options data provider. The JSON export includes the overlay and its settings. For a
position you already hold, use **Position Scenarios** (below).

**Uncertainty, comparison and trial count.**
- The event-study table shows a **95% interval** for each mean (a seeded bootstrap, so it reproduces exactly) and a **p**
  value. An interval that spans 0 means the sample can't tell the signal from no effect. p-values treat events as
  independent; overlapping horizons make them look better than they are.
- Strategy mode adds **average win and loss** (% and $), **expectancy per trade** with its 95% interval, and **payoff**.
  It also shows two benchmarks that take the same exposure: **buy & hold at the same average exposure** (what being
  invested that much earned, with no timing) and **the same trades at random dates** (same count, side, holding period
  and costs), which tells you how often random timing beat the strategy.
- **Trial count:** every distinct parameter set you run on a dataset (symbols, timeframe and period) is counted on this
  device. Above the results, a note gives the p-value adjusted for that many tries: the chance the best of N tries looks
  this good by luck. Reset the count when you start a genuinely new question.
- **Save run** keeps a summary of the run (up to 30). **Saved runs** shows them side by side: events, mean and interval,
  hit rate, edge, p before and after trials, trade statistics, the exposure benchmarks, drawdown, run hashes and data, plus
  an equity overlay. You can rename runs and export them as JSON.

**Combined rules.** Choose *Study → Combined rules…* to build entries and exits from several conditions, for example "daily
buy setup 9 AND weekly close above its 40-week SMA". There are four groups (long entry, long exit, short entry, short exit),
each set to ALL or ANY of its conditions. A condition is either:
- a **signal**: a study fired a given signal on this bar or within the last N bars;
- a **comparison**: price, a study line or a number compared with another (`>`, `<`, `≥`, `≤`, crosses above, crosses below).

Each condition can use the chart's timeframe or a higher one (1W, 1M…). A higher-timeframe value counts only once that bar
has closed, so a weekly condition never sees the week in progress. Lines drawn ahead of price (the Ichimoku cloud) are
read where they're drawn; lines drawn from later bars (Chikou) are refused. Entries fire on the bar the rule turns true (or
on every true bar, if you choose). Exits are separate rules that fire on every bar they're true. In strategy mode, **Signal
exits** sets whether exit rules and opposite signals fill at the next open (the default) or at the signal bar's close. Two
templates are included, plus the five *Research:* exhaustion templates the screener and alerts use (see
[RESEARCH.md](RESEARCH.md)), so you can re-test them on your own symbols and periods. The panel shows how many bars each condition was true. Combined rules export, hash and replay
through `GET /api/tester?study=rules&rules=…` like any other test. Walk-forward doesn't support them yet.

**Periods and out-of-sample testing.** *Period* picks what the test evaluates:
- **All history** — every bar loaded (up to 5,000).
- **Date range** — a from/to window, with presets for YTD, 1, 3, 5 and 10 years. Studies still warm up on the bars before
  the window, so a count already in progress at the start is right.
- **Train / test** — training dates and test dates. Only the training results are shown. When you're happy with the
  settings, **Freeze parameters & evaluate test period** runs exactly those settings on the test dates, then shows train and
  test side by side. The panel remembers which parameter sets have looked at each test period on this device. From the
  second one on, it warns you that the test period is no longer truly unseen.
- **Walk-forward** — calendar-year folds (for example 5 years of training, then 1 year of testing, rolling or anchored).
  Optionally choose one study parameter and candidate values. Each fold picks the best value on its training years, freezes
  it, and measures it on the following year. The pooled test row is the honest result. The panel shows how many parameter
  evaluations were made, and you can export the whole result as JSON.

One rule applies everywhere: a signal counts in a period only if its whole horizon also ends inside that period. Results for
a period never use bars after it, and training signals never reach into the test years. A property test checks this:
rewriting every bar after a window doesn't change that window's results.

**Results by year** sit under every run: signals, events, mean and hit rate at the selected horizon, plus the strategy's
yearly return, trades and drawdown for a single symbol.

**Reproducible exports.** After a run, the bar above the results exports it:
- **Export JSON** — one record per symbol with everything needed to rerun it and everything it produced: the engine version,
  the study and *every* parameter (defaults included, so a later default change can't silently change a rerun), signals,
  horizons and baseline seed, strategy settings, data provider, adjustment method, first and last date, bar count, every
  signal, each event's return at each horizon, trades and per-bar equity (daily on daily bars), plus the pooled table.
- **CSV** — summary (configuration and statistics as key/value rows), signals, event returns, trades and equity. Every row
  starts with the run hash and symbol, so files from different runs can be joined or compared.
- **Copy API link** — a read-only `GET /api/tester?…` link that reruns the same test on the same data window (it pins the
  last bar and the bar count). Add `&format=csv&part=equity` (or `summary`, `signals`, `events`, `trades`) for CSV.
  `&from=2021-01-01&until=2023-12-31` evaluates a window; `&wf={"trainYears":5,"testYears":1,"metricHorizon":20}` (URL
  encoded) runs a walk-forward, and `&symbols=SPY,QQQ` pools several symbols in it.

Each record carries three hashes. **spec** changes when any setting changes, **bars** changes when the data changes (for
example the provider revised history inside the window), and **run** covers both plus the engine version. Two runs with the
same run hash produced the same numbers. Same settings and same bars give byte-identical output.

From a script, sign in once and reuse the cookie (the site password gate covers `/api`):

```bash
curl -c meridian.cookies -d "password=$SITE_PASSWORD" https://your-host/__login
curl -b meridian.cookies "https://your-host/api/tester?symbol=SPY&interval=1D&study=td-combo&signals=COMBO_BUY_13&horizons=5,20"
```

Script studies run only in your browser, so their exports have no API link (the record stores a hash of the script source).

How to use it well:
- **Look at *n* first.** Fewer than about 30 events is an anecdote. Pool symbols to get more.
- **Compare against the baseline, not zero.** In a rising market every buy signal "works". Edge is what the signal adds.
- **Check the median and MAE, not just the mean.** One huge winner can carry the mean. MAE tells you how much heat you would
  have taken.
- **Don't tune until it looks good.** If you try 20 variations, one will look great by chance. Decide the rule first, test it
  once, then confirm it on different symbols or a different period.
- Everything here is in-sample history with costs you chose. It describes the past. It doesn't promise the future.

---

## Alerts

Create alerts from the **Alerts** panel (or the Alert button). Conditions:
- **Signal**: any signal from any study on the chart, for example *Seq BUY CD 13* or *DEM1 OS EXIT QUALIFIED*.
- **Price**: crosses above or below, is above, is below.
- **Study value**: a study output crosses a value, for example DeMarker I crossing 40.
- **Drawing**: price crosses one of your drawn lines.
- **Script**: a `signal()` from one of your saved Meridian Scripts.
- **Template**: one of the exhaustion templates from [RESEARCH.md](RESEARCH.md), for this chart's symbol or for **every symbol
  in the watchlists and portfolios you tick** (one alert per symbol; symbols that already have it are skipped). Templates run on the daily bars they
  were tested on and fire at the close of the bar the template turns true. The weekly ones also read closed weekly bars, on the
  server as well as in the browser.

Options:
- **Once** or **every bar**.
- Evaluate on **bar close (final)** or **intrabar**. Intrabar alerts are faster but can fire on a count that later disappears.
- Expiry date.
- Delivery: in-app toast, **Notify my devices** (a browser notification; push to every device you turned on when signed in),
  webhook URL, or e-mail (if the server is configured).

Every firing is recorded in the **Alert Log** with the bar, the message, whether it was provisional, and where it was delivered.

**Where alerts run.** Signed out, alerts are checked **in your browser while Meridian is open** (every 30 seconds) and stop
when you close the tab. Signed in, the **server** checks them and pushes to your devices **with Meridian closed**, as often
as its scheduler runs. The line under the Create button tells you which is happening. The server and your browser share one
record of what fired, so an alert never fires twice for the same bar. Setup for minute-by-minute server checks is in
**Account → Background alerts** and `docs/ACCOUNTS.md`.

A good set to start with: the **Template** alerts for your watchlist. The buy templates flag a decline that has likely run its
course; the sell warnings flag a rally on anything you hold that is likely to stall (a reason to trim or protect, not to short).
Add *TDST break* on anything you hold.

---

## Bar replay — practice without hindsight

**Replay** (top bar or ⋮ menu) → click a bar to start there. Everything after that bar disappears, and studies recompute bar by
bar exactly as they would have live. Step with the buttons or `Shift ←/→`, or play at 1–25×. Replay stops at the live edge.

Use it to rehearse a playbook: stop at a setup 9 and write down (in the Journal) what you would do and where your
invalidation is, then step forward and grade yourself. Ten replays teach more than a hundred static charts, because you can't
see the answer.

---

## Meridian Script — your own studies

**More → Script Editor** (desktop: the Script Editor panel). It's a small JavaScript-like language with series built in
(`open high low close volume hl2 hlc3 time`) and functions: `sma ema rma wma highest lowest stdev change atr tr rsi
crossover crossunder nz series map2`, plus `input()`, `plot()`, `hline()`, `signal()` and `meta()`.

```
meta({ name: 'EMA ribbon', overlay: true })
const fast = ema(close, input('Fast', 8, { min: 2, max: 100 }))
const slow = ema(close, input('Slow', 21, { min: 5, max: 300 }))
plot(fast, { title: 'Fast', color: '#29b6f6' })
plot(slow, { title: 'Slow', color: '#ff9800' })
signal(crossover(fast, slow), { id: 'RIBBON_UP', dir: 'bull', text: '▲' })
```

- **Run** executes it on the active chart in a locked-down worker: no network, no storage, and a 3-second time limit.
- Every run also performs a **look-ahead check**: it replays shorter histories and warns if any value changes when future
  bars are added. A script that "peeks" will be flagged.
- **Save**, then **Add to chart**. The chart re-runs the script whenever you save, and its signals are drawn as markers.
- Saved scripts also work in **Alerts** (condition *Script*), the **Screener** (toggle it under *Scripts*; the scan then runs
  in your browser) and the **Signal Tester** (pick it under *My scripts*). Server-side alerts run scripts in an isolated
  interpreter with no network access.

---

## Portfolio

- **Accounts:** one or more, each with a lot method (FIFO, LIFO, HIFO, or specific lot).
- **Transactions:** buys, sells, dividends, cash in and out, fees and splits, entered by hand or **imported**. CSV presets
  detect Schwab, Fidelity, IBKR (Flex), Robinhood and Meridian exports; anything else can be mapped column by column.
  Duplicates are detected on re-import. **Load sample portfolio** gives you something to explore.
- **From screenshot:** *Portfolio → From screenshot.* Choose, paste (Ctrl/⌘+V) or drop a screenshot of your broker's
  holdings page. The AI reads symbol, shares, cost and (if shown) buy date into a table beside the image; fix or remove rows,
  then **Create portfolio** (a new account) or add them to an existing one. Each position arrives as a transfer-in lot at its
  cost per share, so no cash is spent; a cash line becomes a deposit. **Buy dates are optional:** lots without one open on
  the *Date for unknown buy dates* (default today, or the date on the screenshot), so holding periods and returns before
  that day are unknown. Where the screenshot shows no cost, the price on it is used until you type the real cost. Needs
  `ANTHROPIC_API_KEY` on the server; **Enter by hand** uses the same table without a screenshot.
- **Holdings:** quantity, cost, last price, value, unrealized and day P&L, weight, and each position's **DeMark-style status on
  D / W / M**. That last column is the bridge between your holdings and the charts.
- **Performance:** time-weighted return (TWR) and money-weighted return (XIRR), max drawdown, volatility, Sharpe, Sortino,
  beta vs. SPY, 95% one-day historical VaR, the equity curve and a correlation matrix.
- **Income:** dividends and interest by month.
- **Position sizing:** equity × risk-per-trade ÷ (entry − stop), capped at a maximum position size. The stop defaults to the
  nearest TD level below the entry (or −5%). This is how you turn a risk level into a share count.

### Position Scenarios (options)

*Bottom dock → Position Scenarios; on a phone, More → Position Scenarios.* Enter an option position you hold (symbol, call or
put, strike, expiration, contracts, premium paid) and compare three plans across stock prices, dates and post-earnings
volatility:

- **Hold** every contract.
- **Close all now** at your bid (or the model's, if you leave the bid blank).
- **Sell some at a limit** and hold the rest (for example sell 2 of 3 at $6.30).

Each cell shows the dollar P/L and the capital remaining: cash after the entry and any sales, plus what the open contracts
would sell for. Set **Capital before trade** to see it against your account; leave it blank to see it against the premium paid.

The volatility inputs drive everything. Use the IV before earnings, the first session after the report, and the IV you expect
after it; the **Post-earnings IVs to compare** table shows how much the volatility drop alone changes each plan. Enter **Your
bid now** and the panel shows the volatility that bid implies, with a button to use it.

What it is and isn't:
- A **theoretical simulation** (Black-Scholes, European style, with your volatility), not a backtest on historical option
  quotes. The panel says so at the top.
- It gives **dollar outcomes per scenario**, not a probability of profit. A stock signal's hit rate from the Signal Tester is
  not a probability for an option, which also depends on timing, strike and volatility.
- Execution rules are declared on the panel: exits fill at the model mid minus half the spread, less the per-contract fee; a
  worthless contract expires without a fee; a limit counts as filled only if the modelled bid reaches it at that price and
  date (an earlier touch that later reversed is not modelled).

---

## Journal

Write notes pinned to a bar (the crosshair bar or the last bar) with tags and an optional chart snapshot. Notes appear as
markers on the chart. Each note lists the signals that fired within ±3 bars of it on the current chart, so a review shows
what the indicators said at the time. Filter by symbol or text, and tick **reviewed** when you've graded a note.

---

## AI analyst

**More → AI Analyst** (desktop: AI Analyst panel). Choose **Chart** or **Portfolio** and press **Brief me**, or ask a specific
question. Meridian sends the engine's structured output: active chips, recent signals and how many bars ago they fired, TDST and
risk levels, recent returns, the multi-timeframe matrix and, for portfolios, positions and weights. It never sends a screenshot.

- The briefing is told to use only numbers from that data, to state uncertainty, to flag simulated data, and to end with
  *analysis only*. Still check every number against the chart.
- Without a server API key you get a deterministic, rule-based summary of the same data instead.

**The last briefing stays put.** The panel keeps your last briefing until you press **Brief me** or a suggestion again. That
includes its question, its text and its key levels. Switching panels, moving around on a phone or reloading the page does
not clear it, and a briefing keeps streaming while the panel is hidden. If the chart now shows another symbol, a note says
which chart the briefing came from. **×** clears it, and the copy button copies it as Markdown.

**Saving and finding briefings.** Press **Save** (or turn on *Save every briefing* in the Saved tab). Saved briefings sync
to your account when you are signed in. In the **Saved** tab, type to search. Every word must match somewhere in the
title, question, text, tags or key levels, and you can search a level by value (e.g. `40.93`). Filters: `#tag`,
`sym:AAPL`, `kind:chart` / `kind:portfolio`, or the *SYMBOL only* scope. Open a result to read it, add comma-separated tags,
rename, copy or delete it. You can also search saved briefings straight from the command palette (Ctrl/⌘ K).

**Key levels and alerts.** Under a chart briefing, **Key levels** lists the price levels from the snapshot with the distance
from the close. **Alert** creates a price alert that fires when price reaches that level (crosses above if price is below
it, crosses below if price is above). **Alert all** does the same for every level. While *Keep level alerts updated* is
on, each later finished briefing of the same symbol and timeframe moves these alerts to the new level and resets the
direction toward price. Their generated name follows too unless you renamed them, and a fired *only once* alert is re-armed.
Paused alerts stay paused. A stopped or failed briefing changes nothing. If a level is no longer in the data (for
example, a TDST that was cancelled), the alert keeps its last price and the Alerts panel marks it. **Stop following** in the
Alerts panel freezes an alert at its current price.

---

## Strategic playbooks

These are **frameworks for organising evidence**, not trading rules. Each ends with how to check it in the tester.

### 1. Exhaustion reversal (counter-trend)
*Idea:* a stretched move that also loses momentum is more likely to pause or reverse.
1. **Context first.** Open the MTF Matrix or the DeMark Status panel. A daily buy setup matters more when the weekly is also
   stretched the same way, and less when the monthly trend is strongly the other way.
2. **The count.** A *perfected* buy 9 is the first sign. A buy 13 (Sequential or Combo, ideally both nearby) is stronger.
   Ignore anything still marked `PROV`.
3. **Confirmation.** Look for DeMarker I/II leaving oversold *after a short stay* (a long stay is a trend, and is suppressed),
   REI oversold followed by a POQ, or a Differential pattern on the low.
4. **Invalidation.** The setup or countdown **risk level** is the line where the idea is wrong. Size with Portfolio → Position
   sizing using that stop.
5. **What would cancel it:** a bar that clears TDST in the trend's direction, or a fresh same-direction setup that recycles
   the countdown.
*Test it:* Signal Tester → Sequential → *Seq BUY CD 13* across a universe. Compare the edge and MAE against *Seq BUY SETUP 9*
alone.

### 2. Trend continuation (with the trend)
*Idea:* when exhaustion signals **fail**, the trend is strong.
1. In an uptrend, a **sell setup that can't hold** (price closes above the sell setup's TDST, or a sell countdown gets
   cancelled) is a continuation cue.
2. A **TDST break** in the trend's direction (`TDST RES BREAK` after a buy setup) says buyers retook the whole setup range.
3. Look for a **Propulsion trigger** ⚠ or a qualified **TD Line** breakout to time re-entry after a pullback.
4. Trend filters keep you honest: price above a rising 200-period MA or the Ichimoku cloud, and ADX rising.
*Test it:* event study on `TDST RES BREAK` with horizons 5–60, and compare it with the baseline on the same universe.

### 3. Intraday timing with projections
1. Before the session, note **Range Projection**'s projected high and low and the **REBO** levels.
2. Watch which tolerance level gets touched first. That ordering is the study's read on the day.
3. Use the open patterns (**Trap**, **Clop**, **Open**) as triggers near those levels.
4. These are provisional until the close by design. Judge them at the close, not mid-bar.

### 4. Top-down routine (a five-minute daily scan)
1. **MTF Matrix** on your watchlist → sort by confluence → note the 3–5 most stretched names.
2. **Screener** → *Template* → a buy template (or a sell warning for what you hold). These are the combinations that held up in
   [RESEARCH.md](RESEARCH.md); a plain *SETUP 9 / CD 13 within 3 bars* filter casts a wider net.
3. For each candidate, open a **2-chart layout** (weekly + daily, linked) and check the DeMark Status statistics for that symbol.
4. Create **alerts** for the next decisive event, such as the 13 completing or a TDST break, instead of watching.
5. Write one **journal** line per idea with its invalidation level.

### 5. Portfolio risk review (weekly)
1. Portfolio → Holdings → **DeMark status** column. Flag positions showing **sell-side** exhaustion on W or M against a long
   position.
2. Performance → **correlation** and **VaR**. Find concentration you didn't intend.
3. Use the **AI analyst** in Portfolio mode for a plain-English summary, then verify its claims.
4. For trims and adds, use **Position sizing** with TD risk levels as stops, so each position risks a similar amount.

### 6. The research loop
**Hypothesis → Tester → Replay → Alerts → Journal → review.** Write the rule down, test it once across many symbols, practise
it in replay, automate the watching with alerts, journal every live instance, and review monthly.

### Mistakes to avoid
- Treating a **9 as a reversal call**. It's a maturity marker; many trends run through several 9s.
- Acting on **provisional** counts mid-bar.
- Ignoring **perfection**, **TDST** and **cancellation**. They are half of what makes the count meaningful.
- Fighting a **long-duration** oscillator reading (DeMarker in the zone for weeks). That's a trend, and Meridian suppresses the
  signal for a reason.
- **Overfitting** the tester, or trusting a 12-event sample.
- Forgetting a chart is **simulated**.

---

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Start typing | Symbol search |
| `/` | Studies dialog |
| `Ctrl/⌘ K` | Command palette (every action, searchable) |
| `Alt T / H / V / F / R / M` | Trend line / horizontal / vertical / Fibonacci / rectangle / measure |
| `Esc` | Cancel the tool or deselect |
| `Delete` / `Backspace` | Delete the selected drawing |
| `Enter` | Finish a path drawing |
| `Ctrl/⌘ Z` · `Ctrl/⌘ Y` | Undo · redo drawings |
| `←` / `→` · `+` / `−` | Scroll · zoom |
| `Shift ←` / `Shift →` | Replay: step back / forward |
| `Alt S` | Snapshot the active chart |
| `Alt 1…8` | Focus chart pane N |
| `?` | Shortcut help |

---

## Account, sync and background alerts

Open the **person icon** in the top bar (phone: **More → Account**).

- **Create account with a passkey.** Pick a username and confirm with Face ID, Touch ID or Windows Hello. There's no
  password. On Apple devices the passkey syncs through iCloud Keychain, so your Mac signs in with the passkey made on your
  iPhone. **Save the recovery code** shown once. It signs you in if you lose every device.
- **Sync** starts at once. This device's data is merged into the account, edits upload a moment later, and other devices'
  edits arrive when you switch back to the app (and every 30 seconds). The dot on the person icon is green when synced.
- **Notifications on your devices → Turn on for this device**, then **Send a test**. On iPhone/iPad, add Meridian to the
  Home Screen first (Share → Add to Home Screen) and turn notifications on from the installed app.
- **Background alerts** shows when the server last checked your alerts. "Running" means alerts arrive with every tab
  closed. If it isn't running every minute, the panel shows the one-time setup.
- **Passkeys:** rename, remove, or add one for a device outside iCloud. **Sign out** keeps this device's data.
  **Delete account** removes the cloud copy.

---

## Settings

- **Theme:** dark, light, or follow the system. **Signal palette:** standard, or colourblind-safe (Okabe–Ito). Every signal
  also carries a text label.
- **Time zone:** the exchange's, UTC, or your local time.
- **Legend values**, **signal heat strip**, **overbought / oversold glow** on oscillator panes, and **hollow provisional
  counts** (keep this on).
- **Explain chart elements on hover / tap**, and whether a symbol or timeframe change **jumps to the newest bar** or **keeps
  your position** relative to it.
- **Live updates:** streaming for crypto, polling for other markets while they're open.
- **Default adjustment** for new charts, the **magnet** strength, and **confirm destructive actions**.

---

## Data, privacy and limits

- Market data comes from public endpoints through Meridian's server. Every response says which provider served it, and the
  status bar shows any fallbacks.
- Real symbols never fall back to simulated data. If every provider fails, the chart says so and offers the demo series.
- Signed out, your settings, layouts, drawings, watchlists, alerts, scripts, journal and portfolio are stored **only in this
  browser**, and clearing site data deletes them. Signed in, they are also kept in your account and restored when you sign
  in again. Journal screenshots stay on the device that took them.
- Signed out, alerts only run while the app is open.
- Study rules marked ⚠ are unverified. The full list, with the test that pins each default, is in `docs/VERIFY_LOG.md`.

---

## Glossary

- **Bar close / final:** the moment a bar's period ends. Only then are counts permanent.
- **Provisional (PROV):** a value computed on the forming bar. It can still change.
- **True high / low / range:** high/low extended to the prior close if there was a gap; the range between them.
- **Price flip:** the close pattern that starts a setup.
- **Setup 9 / Countdown 13:** consecutive and non-consecutive exhaustion counts.
- **Perfection:** the late-setup bars undercut (or exceed) the earlier ones, which completes the setup's shape.
- **TDST:** the level from a completed setup's extreme. A close beyond it challenges the setup.
- **Risk level:** a setup or countdown's "idea is wrong" line.
- **Recycling:** restarting a countdown from a newer, comparable setup.
- **Confluence:** agreement of exhaustion readings across studies or timeframes.
- **Edge:** a signal's average outcome minus a random-entry baseline.
- **MAE / MFE:** the worst and best move during a trade or horizon.
