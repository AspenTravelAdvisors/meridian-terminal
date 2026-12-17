# INDICATORS.md — Engine Rule Specifications

**Conventions.** Bars are indexed `i`; `C[i-4]` is the close four bars earlier. Each rule below is written in our own words.
Confidence tags: **[HIGH]** widely documented and consistent · **[MED]** documented, minor variant differences · **⚠ VERIFY** sources
disagree or details are uncertain. Every ⚠ VERIFY parameter must be a config input, defaulting as written here, and logged in `VERIFY_LOG.md`.

- **True High** `TH[i] = max(H[i], C[i-1])` · **True Low** `TL[i] = min(L[i], C[i-1])` · **True Range** `TR = TH − TL`
- All "buy" rules have mirrored "sell" rules (swap highs/lows, inequalities, and up/down). Only buy is written out unless the mirror is non-obvious.

---

## §0. Golden-reference verification (do this first)
1. Create `fixtures/<study>/<symbol>_<interval>.csv` with columns `t,o,h,l,c,v` plus expected outputs (e.g. `setup,countdown,tdst_res,tdst_sup`).
2. Brian will export reference values from a platform with licensed DeMark studies (Bloomberg DeMark, or another vendor's verified implementation) and/or hand-check counts against his copy of Jason Perl's *DeMark Indicators*.
3. `pnpm test:golden` must match bar-for-bar. Any mismatch → write a `VERIFY_LOG.md` entry (bar, expected, actual, suspected rule) and ask before changing defaults.
4. Ship a **"Rule Inspector"** dev panel: hover a bar to see which conditions passed or failed for every active DeMark study. This is how disagreements get resolved quickly.

---

## §1. TD Sequential

### 1.1 Price Flip [HIGH]
- **Bearish flip** (arms a Buy Setup) at bar `i`: `C[i-1] > C[i-5]` and `C[i] < C[i-4]`.
- **Bullish flip** (arms a Sell Setup) at bar `i`: `C[i-1] < C[i-5]` and `C[i] > C[i-4]`.

### 1.2 Setup [HIGH]
- **Buy Setup:** starting at the bearish-flip bar (bar 1), nine *consecutive* bars each with `C[i] < C[i-4]`. Any bar failing the condition resets the count to 0.
- Display counts 1–9; optional **setup extension** shows 10+ while the condition persists (config `showSetupExtension`, default on, small font).
- A setup that resets before 9 loses its numbers once the bar that broke it closes; the setup in progress stays numbered
  (config `showFailedSetups`, default off, as on reference charts). This is done by the chart, not the engine, so the
  engine's output for a closed bar never changes (no look-ahead).
- Signal `SEQ_BUY_SETUP_9` on bar 9 close.

### 1.3 Perfection [HIGH]
- A Buy Setup is **perfected** if `L[8] < min(L[6], L[7])` or `L[9] < min(L[6], L[7])` (setup-bar numbering). Strict: a tie
  does not perfect (Symbolik, 2026-10-27).
- If not perfected at 9, it stays "unperfected" until a later bar's low satisfies the condition (deferred perfection), unless a new setup or flip intervenes. Render unperfected 9s with a distinct style. Signal `SEQ_BUY_SETUP_PERFECTED`.

### 1.4 TDST levels [HIGH; ⚠ VERIFY break qualifier]
- After a completed **Buy Setup**: **TDST Resistance** = the highest True High of setup bars 1–9 (confirmed against Symbolik).
- After a completed **Sell Setup**: **TDST Support** = the lowest True Low of setup bars 1–9.
- Config `tdstMode: 'allSetupBars' | 'bar1TrueExtreme'` (default `allSetupBars`). Some sources define it from setup bar 1's true extreme only.
- A level persists until replaced by the next same-direction setup. Draw it as a horizontal level extending right.
- Signals: `TDST_RES_BREAK` (close above), `TDST_SUP_BREAK` (close below). Optional qualifier: the break bar's open or prior close is also beyond the level.

### 1.5 Countdown [HIGH core and bar-13 qualifier; ⚠ VERIFY intersection scope]
- Starts on **Buy Setup bar 9** (bar 9 itself can be Countdown 1). The count is *non-consecutive*.
- A bar counts if `C[i] ≤ L[i-2]`.
- **Bar-13 qualifier:** the 13th qualifying bar also needs `L[13] ≤ C[CD8]` (the close of Countdown bar 8). If it fails, show `+` and keep checking later qualifying bars until both conditions hold.
  Confirmed against Symbolik. Config `cd13Qualifier: 'low_vs_cd8_close' | 'close_vs_cd8_close' | 'none'`, default `low_vs_cd8_close`.
- **Bar-8 qualifier (8 vs 5), elective:** the would-be 8th bar also needs `L[8] ≤ C[CD5]`, else `+` and the count waits
  (config `cd8Qualifier`, default off).
- **Intersection, elective (Sequential only):** the countdown does not start until a bar's high reaches the low of a setup
  bar at least three bars earlier. At setup completion test bars 8 and 9; if neither intersects, postpone and test each later
  bar against the setup bars until one does. While waiting, setup extension bars (10, 11, … of the same run) count as setup
  bars to intersect with (confirmed on a reference chart, VERIFY_LOG note 6). A new setup in either direction drops a pending start. Config
  `requireIntersection` (default off), `intersectionScope: 'anyLaterBar' | 'setupBarsOnly'` (default `anyLaterBar`).
  ⚠ The reference says "later setup counts" without saying whether non-setup bars after the setup may confirm.
- **Aggressive Countdown** option: count bars where `L[i] ≤ L[i-2]` (config `countdownMode: 'standard' | 'aggressive'`).
- **Termination count:** `countdownLength` (default 13).
- **12-bar rule:** a reaction should follow a 13 within 12 bars (`reactionBars`); the status chip stays up for that window.
- Signal `SEQ_BUY_CD_13`.

### 1.6 Cancellation [HIGH]
A Buy Countdown in progress is cancelled when any enabled condition fires (confirmed against Symbolik):
- (a) a **Sell Setup** completes (default on);
- (b) a bar's **true low is above TDST Resistance** of the setup that started the countdown (default on; config
  `cancelOnTdstBreak`; `tdstCancelTest: 'trueExtreme' | 'close'`, default `trueExtreme`).
A completed countdown is never altered.

### 1.7 Recycling [HIGH]
If a new same-direction setup completes while a countdown is active, compare setup sizes (`size = max TH − min TL` over setup bars):
- If `newSize ≥ recycleMin × oldSize` and `newSize ≤ recycleFactor × oldSize` → **recycle**: restart the countdown from the new
  setup (default `recycleMin = 1`, `recycleFactor = 2`, i.e. 100%–200%; Combo uses `recycleMin = 1.618`, see §2).
- A **later** same-direction setup (not the one that started the countdown) that reaches 22 bars also recycles it
  (`recycleOnLongSetup`, default on; `recycleSetupCount`, default 22). Sequential restarts from that bar; Combo from the
  setup's bar 1.
- Otherwise keep the original countdown. Config `recycleMode: 'size' | 'never' | 'always'`. Draw `R` on a recycle.
- **Concurrent countdowns** (`concurrentCountdowns`, default on; ⚠ VERIFY, reference chart, VERIFY_LOG note 9): a later
  same-direction setup that does not recycle the active countdown starts **its own** countdown beside it, instead of being
  ignored. Each countdown counts, cancels and completes on its own (at most 6 per side; the oldest is dropped). The recycle
  test compares the new setup with the **newest** countdown. Each bar shows one number: the highest count among the running
  countdowns, and one 13 when any of them completes. Off = the single-countdown behaviour (later setups are ignored).

### 1.8 Risk levels [MED]
- **Setup buy risk:** find the bar with the lowest True Low among setup bars, then `risk = TL − TR` of that bar.
- **Countdown buy risk:** same calculation over *all* bars from countdown bar 1 through 13, numbered or not.
- Sell: highest True High `+ TR` of that bar. Draw as dashed levels; signal `SEQ_RISK_BREACH` (break qualifiers configurable: close beyond level, prior close not beyond, next open beyond).

---

## §2. TD Combo [MED; version 2 confirmed]
- Uses **the same Setup** as Sequential (§1.1–1.4).
- Countdown begins on **Setup bar 1**, not bar 9.
- A **Buy Combo Countdown** bar must satisfy all of:
  1. `C[i] ≤ L[i-2]`
  2. `L[i] < L[i-1]`
  3. `C[i] < C[i-1]`
  4. `C[i] <` close of the previous Combo countdown bar (first countdown bar: skip this test)
- **Version 2 (less strict)**, config `comboVersion: 'strict' | 'v2'` (default `v2`): from countdown 11 onward, a bar only
  needs a close below the previous countdown bar's close.
- **Version 2 bar 13** (`v2Last`, default `closeVsLow2`; ⚠ VERIFY, reference charts, VERIFY_LOG note 9): the bar that would
  complete the count instead needs `C[i] ≤ L[i-2]` and `L[i] ≤` close of the previous countdown bar. The close may tie or
  exceed the prior close. `closeOnly` keeps the plain v2 test for bar 13 too.
- Countdowns run concurrently, as in §1.7. A countdown starting at setup bar 1 is counted back over the setup bars once the
  setup completes. A bar that already shows a number keeps the higher one.
- Cancellation, recycling and the 12-bar rule: reuse the §1.5–§1.7 machinery with independent config. Intersection and
  8 vs 5 are Sequential-only.
- **Combo recycle minimum** (`recycleMin`, Combo default 1.618; ⚠ VERIFY, reference charts, VERIFY_LOG note 9): a new setup
  recycles a Combo countdown only from 161.8% to 200% of the prior setup's size. A smaller one starts its own concurrent
  countdown. The references only bracket the threshold: 1.30× did not recycle (BTC weekly) and 1.915× did (BTC 2017).
- Signals `COMBO_BUY_13`, `COMBO_SELL_13`. Render Combo numbers in a different color/position than Sequential so both can show at once.

---

## §3. TD D-Wave [MED, ⚠ VERIFY lookbacks after wave 1]
A mechanical Elliott-style labeler built on **N-bar highs and lows**. An "N-bar high" is a high at or above each of the
previous `N` highs (Symbolik: wave 1 is at least a 13-bar high). Config `basis: 'highLow' | 'close'` (default `highLow`),
`nBarTest: 'atLeastPriorN' | 'abovePriorNMinus1'` (default `atLeastPriorN`).

**Up-sequence (defaults, all configurable):**
| Event | Trigger |
|---|---|
| Origin (wave 0) | 21-bar low |
| Wave 1 begins | 13-bar high after the origin |
| Wave 2 begins (wave 1 peak locked at the highest high since 1 began) | 8-bar low |
| Wave 3 begins | 21-bar high |
| Wave 4 begins | 13-bar low |
| Wave 5 begins | 21-bar high |
| Wave A begins | 13-bar low |
| Wave B begins | 8-bar high |
| Wave C begins | 21-bar low |
| Wave C locked | price below Wave A's low (confirms C; see below for where the label sits) |

**Qualifiers and shift rules**
- Wave 3's peak close must exceed Wave 1's peak close, and Wave 5's must exceed Wave 3's. If not, the wave is not confirmed.
- If a Wave 2 pullback is too shallow to trigger and price makes a new high close, **Wave 1 shifts right** to the new high.
- If Wave 4's low close undercuts Wave 2's low close, **Wave 2 shifts right** to where Wave 4 was (and the count re-evaluates).
  Re-evaluating moves **Wave 1 to the old Wave 3 peak**, the highest high since Wave 1 began; the old 3 and 4 are dropped.
  The same applies when price falls below Wave 2 while Wave 3 is still forming (reference chart, VERIFY_LOG note 7).
- Once Wave C breaks Wave A's low close, Wave 5 is locked permanently.
- **Where the C label sits** (config `cLabel`, default `untilWave3`; ⚠ VERIFY, reference charts, VERIFY_LOG notes 7–9):
  breaking Wave A confirms C and fires `DWAVE_C_LOCKED` on that bar, but the C label keeps moving to each new extreme of the
  move until the next sequence reaches Wave 3, so C lands on the low of the whole decline (the next sequence's origin) even
  when that sequence starts a Wave 1 and then fails. `trailExtreme` stops trailing at the next sequence's Wave 1;
  `firstBreak` freezes C on the first bar past Wave A.
- **Both directions** (`direction`, default `both`; reference charts, VERIFY_LOG notes 7, 9): the up and the down sequence are
  drawn at once. A leg the two share (one sequence's 5 → A is the other's 0 → 1) is drawn in alternating dashes of both
  colours. `auto` shows only the further-advanced sequence.
- Down-sequence mirrors everything.
- Presets: `"High/low 21/13/8"` (default), `"Close-based 21/13/8"` (closes, strict N − 1 test), and `"Alt (H/L) 8/5/13"`
  (8/5/13/8/21/13/8/21 ladder seen at some vendors).
- Mark with `+` where a wave was first recognised when its end later shifts right.
- Optional **Fibonacci guides**: ideal Wave 2 retrace 61.8% of Wave 1; Wave 3 and 5 projections (1.618×, 2.618×) drawn as faint levels.
- Outputs: wave labels at locked pivots (provisional labels hollow), connecting polyline, signals `DWAVE_3_START`, `DWAVE_5_START`, `DWAVE_5_COMPLETE`, `DWAVE_C_LOCKED`.

---

## §4. TD Propulsion [⚠ VERIFY — lowest confidence, transcribe from Brian's source before finalizing]
Purpose: after a swing forms, project a **momentum trigger** and an **exhaustion target** from a pullback.

**Up (bullish) construction, provisional:**
1. Identify a swing low `A` and the subsequent swing high `B` using TD Points (§6.1, level configurable, default 2).
2. Momentum `M = (B − A) × propRatio` (default `propRatio = 0.236`; Bloomberg-style preset `0.25`).
3. A valid pullback low `P` must retrace at least `M` from `B` (`P ≤ B − M`) and must stay above `A`.
4. **Propulsion Up (trigger)** = `P + M`. **Propulsion Up Target (exhaustion)** = `P + 2M` (configurable multiplier).
5. Option `refPrice: 'swingHigh' | 'closeOfHighBar'` for computing `M` (some practitioners use the high bar's close).

Down mirrors: swing high → swing low → bounce high `P'`; trigger `P' − M`, target `P' − 2M`.

Signals `PROP_UP_TRIGGER` (close above trigger), `PROP_UP_TARGET_HIT`, and the down equivalents. Keep the whole module behind
a `propulsionRules` config object so Brian can swap in book-verified definitions without code changes.

---

## §5. TD Range Projection + Tolerance Levels [HIGH formula, MED tolerance]
For the **previous** bar (H, L, O, C):
Use the bar's **true** high and low (`TH`, `TL`; Symbolik), config `rpPrices: 'true' | 'plain'` (default `true`):
- If `C < O`: `X = TH + 2TL + C`
- If `C > O`: `X = 2TH + TL + C`
- If `C = O`: `X = TH + TL + 2C`
- **Projected High** `= X/2 − TL` · **Projected Low** `= X/2 − TH`
- ⚠ Variant toggle: compare `C` vs. *prior close* instead of `O` (`rpBasis: 'open' | 'priorClose'`).
- Render as a box or two short lines spanning the current bar (and the next bar on the right edge).

**Tolerance levels** (for the current bar, when it opens inside the projection): `UpTol = O_today + k × TR_prev`,
`DnTol = O_today − k × TR_prev` with `k = 0.15` default. **Buffer levels** replace them when the bar opens outside the
projection (`bufferK`, ⚠ VERIFY: the reference gives no size; default 0.15). Exceeding the buffer in the direction of the open
(signal `RP_BUFFER_UP` / `RP_BUFFER_DOWN`) suggests the bar resolves outside the projection.
Classification for the current bar (signal `RP_*`): if price touches the Projected High before `DnTol`, expect a close above the
projected high; mirror for the low. Implement as a provisional intrabar state finalized on close.

Also add **TD REBO** (Range Expansion Breakout) as a sibling study: levels = `Base ± 0.236/0.618/1.0 × R`, where `Base` is
the open (or prior close) and `R` the prior bar's true (or chart) range, optionally averaged over N bars. 23.6% is a low-risk
entry area, 61.8% a likely exhaustion area. Direction bias from whether the prior close was up or down. All ratios configurable.

---

## §6. Supporting DeMark-style studies

### 6.1 TD Points [HIGH]
Level-`n` TD Point High: `H[i]` greater than the highs of the `n` bars on each side (`n` = 1…21). TD Point Low mirrors. They confirm only `n` bars later, so they are marked provisional until then.

### 6.2 TD Lines [MED, ⚠ VERIFY qualifiers]
- **Supply line:** connect the most recent TD Point High to the most recent prior TD Point High that is *higher* (a descending line). **Demand line:** most recent TD Point Low to a prior *lower* one (ascending). Level selectable (1–21).
- ⚠ The reference also has a **Cancelled** line state (drawn differently, permanent); its rule is not yet known.
- **Upside breakout qualifiers** (each toggleable): (Q1) the close before the break bar is below the close two bars before it; (Q2) the break bar opens above the line and trades a tick above it; (Q3) the prior bar's `C − TL` (buying pressure) projected forward exceeds the line value. A breakout passing ≥ 1 enabled qualifier is "qualified".
- **Projection target:** the distance from the line to the lowest low between the two anchor points, added to the line value at breakout.

### 6.3 TD DeMarker I [MED] *(required)*
```
DeMax[i] = H[i] − H[i-1] if H[i] > H[i-1] else 0
DeMin[i] = L[i-1] − L[i] if L[i] < L[i-1] else 0
DeM1 = Σ_n DeMax / (Σ_n DeMax + Σ_n DeMin)      default n = 13, output 0–100
```
- Zones: overbought ≥ 60, oversold ≤ 40 (configurable; 70/30 preset).
- **Duration analysis:** count consecutive bars in a zone. If > 13 bars (configurable), flag "extreme / trend" and suppress reversal signals.
- Signals: `DEM1_OB_EXIT` and `DEM1_OS_EXIT`, plus optional DeMark-style qualified entry: exit from oversold where the close is above the prior one or two bars' close/high.

### 6.4 TD DeMarker II *(required)*
```
BP[i] = max(0, H[i] − C[i-1]) + (C[i] − L[i])
SP[i] = max(0, C[i-1] − L[i]) + (H[i] − C[i])
DeM2 = Σ_n BP / (Σ_n BP + Σ_n SP) × 100         default n = 8
```
Same zone and duration logic as DeMarker I. Symbolik describes the components with the bar's own low and high, so plain `L`/`H`
are the default (`rangeBasis: 'plain' | 'true'`). ⚠ It does not mention the `max(0, …)` clamp; keep it on by default
(`clampPriorClose`) because without it gaps can push the reading below 0.

### 6.5 TD REI + TD POQ [MED]
- For each bar: `X = (H − H[i-2]) + (L − L[i-2])`, counted only when the **price-overlap condition** holds (`H ≥ L[i-5] or H ≥ L[i-6]`, and `L ≤ H[i-7] or L ≤ H[i-8]`); otherwise 0. ⚠ Exact lags must be verified.
- `REI = Σ_5 X / Σ_5 (|H − H[i-2]| + |L − L[i-2]|) × 100`, range ±100, zones ±40 (configurable).
- **TD POQ** buy qualifier after REI has been oversold for ≥ 6 bars: the close is above the prior close, the next open is at or below the prior two highs, then price trades above the higher of the prior two highs. Mirror for sells.

### 6.6 TD Pressure ⚠ VERIFY
Volume-weighted buying vs. selling pressure ratio over `n = 5`: per bar `(C − O) / (TH − TL) × V`, normalized 0–100. Duration zones as in DeMarker.

### 6.7 TD Differential family [MED]
- `BP = C − TL`, `SP = TH − C`.
- **Differential Up:** two consecutive lower closes, current BP > prior BP, and current SP < prior SP. Down mirrors.
- **Reverse Differential Up** (continuation): two consecutive higher closes, current BP < prior BP, and current SP > prior SP. Mirror for down.
- **Anti-Differential** (buy): closes go down, down, up, down (the current bar is the last down close), and the up-close bar's
  low is below the low of the bar before it. Follow-through (`ANTIDIFF_UP_CONFIRM`): the next bar trades above the signal
  bar's high or closes above its close. Sell mirrors (the reference's sell wording has a typo; the mirror is assumed).
  Config `antiPattern` (default `D,D,U,D`), `antiUpBarLow` (default on). On by default.
- ⚠ **Reverse Differential** stays off by default: as written above it coincides with Differential Down, and the reference
  does not give conditions that separate them.

### 6.8 Open-based patterns [MED]
- **TD Open buy:** the open is below the prior low, then price reverses up to the prior **close** (Symbolik). Config
  `openRef: 'priorClose' | 'priorLow'` (default `priorClose`).
- **TD Trap buy:** the open is inside the prior bar's range, then price breaks above the prior high.
- **TD Clop buy:** the open is below both the prior open and prior close, then price rallies above both.
- **TD Clopwin buy:** the open and close are both within the prior bar's open–close range, and the close is above the prior close.
- **TD Camouflage buy:** the close is below the prior close but above the open, and the low is below the true low two bars earlier.
- Sell versions mirror. All are intrabar-triggered (provisional) and finalize on close.

### 6.9 TD Moving Averages ⚠ VERIFY construction
- **TD MA I:** a 5-bar SMA of lows that is plotted only after a low exceeds the highest high of the prior 12 bars and stays active for 4 bars, extending while the condition re-triggers. Mirror with highs.
  **Breakout:** a close beyond an active MA I line is confirmed when the next bar opens beyond that close and then trades
  beyond its own open (`TDMA1_UP_BREAKOUT` / `TDMA1_DN_BREAKOUT`; Symbolik). Meant as an exit / trend check.
- **TD MA II:** a short (3) and a long (34) simple moving average of the close on the price chart; bullish while the short is
  above the long. Optional percent offset (`offsetPct`, default 0). Periods are configurable.

### 6.10 TD Trend Factor [MED]
From a pivot price `P`, plot levels at `P × (1 ± k × 0.0556)` for `k = 1..4` (5.56% steps; 11.1% and 22.2% are emphasized).
Pivot (`pivotMode: 'auto' | 'point' | 'manual'`, default `auto`): once price has rallied 5.56% from the swing low, the peak is
the reference high and follows new highs; a 5.56% decline from it makes the trough the reference low, and so on. The reference
price is the bar's high if it closed up on the prior close, otherwise its close (mirror for lows). `point` uses the latest
TD Point (level 3).

---

## §7. Ichimoku Kinko Hyo [HIGH]
Defaults `tenkan=9, kijun=26, senkouB=52, displacement=26`; presets for crypto (20/60/120/30) and custom values.
```
Tenkan  = (HH_9 + LL_9) / 2
Kijun   = (HH_26 + LL_26) / 2
SenkouA = (Tenkan + Kijun) / 2         plotted displacement bars FORWARD
SenkouB = (HH_52 + LL_52) / 2          plotted displacement bars FORWARD
Chikou  = C                            plotted displacement bars BACK
```
- Render the cloud as a filled area between A and B, with color by `A > B`. Extend into **future whitespace bars** (append future timestamps from the session calendar).
- Chikou is plotted back in time and is never used for signals on the current bar, which avoids look-ahead.
- Signals: TK cross classified **strong / neutral / weak** by position relative to the cloud, price-cloud breakout, Kumo twist (future), Chikou cross of price, and flat-Kijun "magnet" detection.
- Optional **Ichimoku time theory** markers (9, 17, 26, 33, 42, 65, 76 bars from a selected pivot).

---

## §8. Composite & meta studies (Meridian originals)
- **Exhaustion Confluence:** a weighted score combining Sequential/Combo state, DeMarker zone duration, REI, TDST proximity, and HTF alignment. Weights and output come with a breakdown tooltip.
- **Signal Heat Strip:** a one-pixel-tall strip under price showing which DeMark events fired on each bar (hover for detail).
- **Count Consensus:** shows where Sequential standard, aggressive, and Combo strict/v2 agree or disagree, to visualize rule sensitivity.
- **Exhaustion Zone (where):** on each bar, gather one level per source on the near side of the close (buy side: at or below
  it; sell side: at or above it): the opposite setup's TDST, the setup and countdown risk levels, the Ichimoku cloud edge price
  meets first, the Kijun, and the TD Lines / Propulsion objective in that direction. Ignore levels more than `maxDistAtr` ATR
  away. Among bands `zoneAtr` ATR tall holding at least `minLevels` levels, pick the one with the most weight (ties: nearest the
  close) and pad it by `padAtr` ATR. Signal `ZONE_*_TEST` when a bar trades into the previous bar's zone (once per visit).
  Every weight and threshold is an input. A map of levels, not a forecast.
- **Exhaustion Window (when):** from the current Sequential and Combo state, project the bar a setup 9 completes (setup length
  minus the current count) and, for each active countdown, the earliest bar it can reach its final count (one count per bar)
  and an estimate at its observed rate (counts so far ÷ bars since it started, floored at `minRate`). A pending final bar is
  at least one bar away. Signal `WINDOW_*_NEAR` when the earliest 13 is `nearBars` away or less. Projections can be voided by
  cancellation or recycling.
  - *Trigger levels.* Each mark carries the price its bar j must reach for the count to complete on j (buy side below; the
    sell side is the mirror). **Exact** when the rule's reference bar has closed; otherwise a **bound** carried back through
    bars still to come, so the real level can only be further away. A low test is dropped when the close test implies it.
    - Setup 9: close < close of bar j − 4. If that bar is still to come it is a setup bar too, so step back 4 at a time to the
      last closed bar.
    - Sequential 13: close ≤ low of bar j − 2 (aggressive mode: low ≤). On the earliest mark (and when earliest = estimate)
      every bar from here counts, so a reference still to come steps back 2 at a time (low ≤ close ≤ low two bars before).
      On an estimate mark only a closed reference gives a level. Once countdown bar 8 has closed, also the bar-13 qualifier
      against its close (low, or close, per `cd13Qualifier`).
    - Combo 13: countdown closes only fall, so the latest one (C) bounds the 13 on any path, exact at count 12. Version 2
      with `closeVsLow2`: low ≤ countdown-12's close, and close ≤ low of bar j − 2 (closed reference, or on the earliest mark
      a chain through countdown bars, each closing below C). Strict / `closeOnly`: close < countdown-12's close; strict
      adds close ≤ low of bar j − 2, and, one bar out, low < the last bar's low and close < its close.
- **Forward Cone (what next):** the range of outcomes over the next `horizon` bars (default 21; presets 8 / 13 / 21 / 34),
  read from what followed past bars in the same state. It fits nothing and extrapolates nothing.
  - *State.* Each bar gets a **phase** from Sequential: per side, rank 5 = countdown 13 completed within `reactionBars`,
    4 = countdown at 8–12, 3 = setup 9 completed within `recentBars`, 2 = countdown at 1–7, 1 = setup at 5–8, 0 = none; the
    side with the higher rank gives the phase, equal non-zero ranks are "mixed". Plus the **cloud position** (close above /
    inside / below the Ichimoku cloud) and the **DeM I zone** (oversold / neutral / overbought at that study's defaults).
  - *Volatility.* σ = square root of the mean squared log return: a simple mean over the first `volLength` returns, then
    exponential with α = 2 ÷ (`volLength` + 1). A bar is usable once `volLength` returns exist.
  - *Filing outcomes.* When bar i closes, it completes the h-bar move of bar i − h for h = 1…horizon. Each move,
    z = ln(close i ÷ close i−h) ÷ σ at bar i−h, is added to the histograms (z ÷ √h in 160 bins of 0.05 over ±4) of bar i−h's
    four keys: full state, phase + cloud, phase, all bars. At h = horizon that bar becomes a **case**. Cases at least a
    horizon apart are counted as **non-overlapping**.
  - *Forecast on bar i.* Use the finest key with ≥ `minSamples` cases of which ≥ `minIndependent` are non-overlapping;
    otherwise all bars (needs `minSamples`). Read the 10/25/50/75/90% quantiles for each step, blend them with the all-bars
    quantiles with weight n ÷ (n + `shrink`), n = non-overlapping cases, scale each band about the median by its width
    factor, and convert to price: close × exp(z × σ at bar i).
  - *Lean.* Up when the share of cases that closed higher exceeds the all-bars share by at least `edge` and by `confidence`
    standard errors of a share on the non-overlapping cases, and is above half (down mirrored). A new lean fires
    `CONE_BULL` / `CONE_BEAR`; a close outside the 80% range drawn at that signal (by more than one bin) fires
    `CONE_BREAK_UP` / `CONE_BREAK_DOWN` once.
  - *Scorecard.* Each forecast is scored against the close `horizon` bars later: inside the 80% and 50% bands or not,
    quantile (pinball) loss of the matched forecast against the all-bars one, and whether a lean was right. Each score moves
    the 80% width factor by `adapt` × 0.8 after a miss and −`adapt` × 0.2 after a hit (50% band: ±`adapt` × 0.5), clamped
    to 0.5–3, so each band settles where it holds its target share.
  - *Levels (when the cases lean).* From the matched state's 150 most recent cases: target = median best excursion (highs
    for an up lean) within the horizon; stop = the nearest Sequential setup or countdown risk level on the losing side,
    else the adverse excursion 80% of cases stayed inside. "First in" = share of cases reaching that level before the
    other; a bar reaching both counts as stopped. Ghost candles (off by default) replay the case whose close-to-close path
    is nearest the median path, rescaled to the current close and volatility.
  - *No look-ahead.* An outcome is filed on the bar that completes it, and a case's whole horizon precedes the bar using it.
    Per bar: `horizon` × 4 histogram increments and two quantile reads.

## §9. Positioning overlays (external feeds)
These studies do **not** derive from OHLC. The chart loads an auxiliary series from free public APIs and aligns it onto
bars with `alignEvents` (no look-ahead: a bar only sees events dated at or before its close; values carry forward as a
step series). Without aux the pane stays empty.

| Study id | Asset class | Metric | Free source | Notes |
|---|---|---|---|---|
| `funding-rate` | Crypto perps | Settled funding rate (%) | OKX public funding-rate history | Positive → longs pay shorts. Signals at ±`extremePct`. |
| `open-interest` | Crypto perps | OI notional (USD) or % change | OKX rubik open-interest history | Display mode `usd` or `changePct`. Surge / drop at ±5 % change (`changePct` draws the ±5 levels). |
| `long-short-ratio` | Crypto perps | Accounts long ÷ accounts short | OKX rubik long-short account ratio | Horizontal line at 1.0. Crowded levels `crowdedLong` (2.5) and `crowdedShort` (0.75) are display only, with no signal. They are a chart aid, not a published rule, so tune them per market. |
| `short-interest` | US equities | Days to cover + optional shares-short % change | FINRA consolidated short interest (public Query API, no key) | Twice-monthly settlement snapshots. **Not** percent of float (float is not free). |

| `spot-cvd` | Crypto spot | Cumulative taker delta (base units) | Binance spot klines (public mirror) | See §9.1. |
| `perp-cvd` | Crypto perps | Cumulative taker delta (base units) | OKX rubik contract taker volume | See §9.1. |

Crypto symbols (`BINANCE:BTCUSDT`, `COINBASE:ETH-USD`, bare `BTCUSDT`, …) map to OKX `{BASE}-USDT-SWAP`. Equity symbols use
the plain ticker against FINRA. Wrong asset class → empty series with a note from `/api/positioning`.

### §9.1 Cumulative Volume Delta (`spot-cvd`, `perp-cvd`)
Measures aggressive buying against aggressive selling. A *taker* is the side of a trade that crossed the spread with a
market (or marketable) order. Meridian's own rules; no published standard defines the signals below.

- **Per-bucket delta (server, `/api/positioning?kind=spotDelta|perpDelta`).**
  - *Spot:* Binance spot klines for the charted Binance stablecoin pair, else `{BASE}USDT` (so `COINBASE:BTC-USD` reads
    Binance `BTCUSDT` flow). delta = 2 × taker-buy base volume − total base volume (= taker buys − taker sells).
  - *Perp:* OKX `taker-volume-contract` for `{BASE}-USDT-SWAP` in coin units (`unit=0`). delta = buy volume − sell volume.
    OKX periods: 1m charts use 5m buckets; 1D / 1W / 1M / 3M use the UTC-aligned `1Dutc` / `1Wutc` / `1Mutc`. OKX keeps
    the latest 1,440 buckets per period.
  - Each point is stamped with the time its bucket **closed**. A bucket that has not closed yet is dropped, so the
    forming bar never shows a partial delta. At most 5 pages per request (5,000 spot / 500 perp buckets).
- **Onto bars (`sumEvents`).** Bar *i* gets the sum of the buckets that closed in (close of bar *i*−1, close of bar *i*].
  Finer buckets add up; a coarser bucket lands whole on the bar it closes in (on a 1m chart each perp value appears on
  the last 1m bar of its 5 minutes). A bar with no bucket is NaN (feed gap), not zero.
- **CVD.** Running sum of the bar deltas from the first bar with data. `anchor` (`none` · `day` · `week` · `month`)
  restarts the sum at 0 on the first bar of each UTC period. A bar with no delta is not plotted and does not advance the
  sum. `display: delta` plots each bar's delta as a histogram instead. Optional `maLength` SMA of the CVD (0 = off).
- **Divergence signals** (`divLength` *L*, default 20; 0 = off). Compared against the previous *L* bars that had a
  delta, since the last anchor reset (the first *L* such bars after a reset cannot signal):
  - `*_CVD_BEAR_DIV` (bear): close ≥ highest of those *L* closes **and** CVD < highest of those *L* CVD values.
  - `*_CVD_BULL_DIV` (bull): close ≤ lowest of those *L* closes **and** CVD > lowest of those *L* CVD values.
  - Edge-triggered: fires on the first bar of a run where the condition holds, not again until it has lapsed.
  - Prefix `SPOT` for `spot-cvd`, `PERP` for `perp-cvd`.
- **No look-ahead.** A bar only sees buckets closed by its own close; the engine never derives delta from OHLCV.

## §10. Market-Moving News (`news-events`, external feeds)
Not derived from OHLC alone. The chart loads rated events from `GET /api/news` and places each one on the bar it happens
in, or on the next bar when it falls between bars (overnight, a weekend). Events before the first bar or after the last
bar closes are dropped (`bucketEvents`). Three aux columns hold each bar's largest event weight per scope: `newsTicker`,
`newsIndustry`, `newsMarket`. Without aux the study draws nothing.

**Sources (free, no API key):**

| Scope | Source | Weight (1 notable · 2 major · 3 landmark) |
|---|---|---|
| Company (`CO`) | SEC EDGAR 8-K filings for US registrants. Needs `SEC_USER_AGENT` on the server. | By the filing's most important item: 1.03 bankruptcy, 1.05 cyber incident, 3.01 delisting, 4.02 restatement, 5.01 change in control = 3; 2.01 deal closed, 2.02 earnings, 2.05 restructuring, 2.06 impairment, 4.01 auditor change = 2; 1.01/1.02 agreements, 5.02 officer change, 7.01, 8.01 = 1. Amendments (8-K/A) and filings with only votes or exhibits are ignored. |
| Company (`CO`) | Built-in calendar: crypto coins (halvings, the Merge, ETF launches) and a few equity events no filing describes. | Per entry. |
| Industry (`IND`) | Built-in calendar, matched to the symbol's sector (built-in ticker table, else the SEC industry code; crypto symbols are `crypto`). | Per entry. |
| Market (`MKT`) | Built-in calendar (crashes, central-bank shocks, elections, wars). Crypto symbols get only entries flagged as having moved crypto too. Symbol expressions get these only. | Per entry. |

Calendar dates are the first session that reacted. Day-precision events sit at 15:00 UTC (inside the US session year-round).
EDGAR acceptance times are US Eastern wall-clock values and are converted to UTC.

**Rule, per event bar `e`** (every threshold is an input):
1. *Importance:* an enabled scope (`ticker`, `industry`, `market`) has weight ≥ `minWeight` (default 2) on bar `e`.
2. *Reaction* (`requireReaction`, default on): for some bar `j` in `e … e + reactionBars − 1` (default 2 bars, which covers
   news after the close), `TR[j] ÷ mean(TR[j−atrLength … j−1]) ≥ reactionAtr` (defaults 14 bars, 1.5×). Fewer than
   `atrLength` prior bars → the mean of those available.
3. *Price flip* (`requireFlip`, default on): a price flip (§1.1, lookback `flipLookback`, default 4) on some bar `f` with
   `|f − e| ≤ flipWindow` (default 3). The nearest flip already seen wins; on a tie, the later one.
4. The event qualifies on the first bar where 1–3 all hold, and is dropped once `e + max(flipWindow, reactionBars − 1)` has
   passed without that.

**Outputs.** A boxed marker on bar `e` (text `CO`, `IND`, `MKT` or a `+` join), below the bar for a bullish flip and above for
a bearish one, coloured to match; neutral (`info`, above) when the flip requirement is off and none was near. Its `at` is the
qualifying bar, so a flip after the news finalizes the marker later: **no look-ahead**. Signals `NEWS_AT_FLIP_UP` (bull),
`NEWS_AT_FLIP_DOWN` (bear) and `NEWS_EVENT` (neutral) fire on the qualifying bar. A `news` data column holds the scope bits
(1 company + 2 industry + 4 market), negative for a bearish flip. Headlines are not engine output: the chart adds them to
each marker's tooltip from the same `/api/news` response.

## §11. Dominant Cycles (`cycles`, Foundation for the Study of Cycles method)
A cycle-analysis study following the four steps the Foundation for the Study of Cycles (FSC, cycles.org) describes in its
public Cycle Scanner white paper (L. von Thienen): detrend, find cycles with a Goertzel DFT, keep the cycles that pass a
Bartels test, and rank them by strength per bar. The white paper names the methods but not their settings; every setting
below that it does not give is a ⚠ VERIFY input. Written in our own words; the study is labelled "FSC-method", not an FSC
product.

**Scan at bar `s`** (uses closes up to `s` only):
1. *Window.* The last `N = min(window, s + 1)` closes (default 300), natural log when `logPrice` is on. A scan needs
   `N ≥ minCycles × minPeriod`. Periods run from `minPeriod` (default 10) to `P = min(maxPeriod, ⌊N ÷ minCycles⌋)`
   (defaults 100 and 3), whole bars.
2. *Detrend* ⚠ VERIFY. Hodrick–Prescott trend τ of the window: minimise Σ(y − τ)² + λ Σ(Δ²τ)². λ comes from a cutoff
   period `Pc` (the period the filter halves): λ = 1 ÷ (4 (1 − cos(2π ÷ Pc))²). `trendCutoff` = 0 (default) means
   Pc = 2 × `maxPeriod`. Detrended series x = y − τ.
3. *Spectrum (Goertzel).* For each period p: k = ⌊N ÷ p⌋ whole cycles ending at bar s, split into k segments of p bars
   (segment 0 is the most recent). Each segment's Goertzel output at ω = 2π ÷ p gives a vector R_j = Σ x(t) e^(−iω(t − s))
   (the phase reference is bar s for every segment, since each is a whole cycle). R = Σ R_j.
   Amplitude A(p) = 2|R| ÷ (k p). Phase at bar s θ(p) = arg(Σ_{j < phaseCycles} R_j) ⚠ VERIFY (`phaseCycles`, default 2:
   the white paper takes the current phase from a shorter, recent part of the data). The cycle is A cos(ω(t − s) + θ).
4. *Candidates.* Periods strictly inside (minPeriod, P) whose amplitude is a local peak: A(p) > A(p − 1) and A(p) ≥ A(p + 1).
5. *Bartels test.* Bartels score B = exp(−|R|² ÷ Σ|R_j|²) (the chance that k segment vectors with random phases add up to a
   resultant this long). Genuine % = (1 − B) × 100. A candidate is kept when genuine % ≥ `minGenuine` (default 49, the
   white paper's threshold) ⚠ VERIFY: the white paper calls its test "a more sophisticated" Bartels test and does not
   publish it. Note: on pure noise B is uniform on 0–1, so about half of noise peaks pass 49 %; k whole cycles in phase give
   at most 1 − e^(−k).
6. *Rank.* Strength = A ÷ p (amplitude per bar). Sort kept cycles by strength, highest first (ties: shorter period);
   the first is the **dominant cycle**. The composite uses the top `cycles` (default 3).
7. *Trend at s.* τ(s) and slope τ(s) − τ(s − 1).

**Per bar `i`** (the model is the latest scan at a bar `s ≤ i` with `s mod stride = 0`, default stride 5, so scans
happen at the same bars whatever the history length):
- `cycle` = Σ A_k cos(ω_k (i − s) + θ_k) over the composite cycles (the scan's projection carried forward).
- `detrended` = y(i) − (τ(s) + slope × (i − s)).
- Data columns: `period` (dominant), `genuine`, `strength`, `nextLow` / `nextHigh` (bars until the composite's next local
  low / high, searched up to `maxPeriod` bars ahead; 0 = this bar).
- **Turns.** Under the current model, bar i is a projected low when v(i) < v(i − 1) and v(i) ≤ v(i + 1) (high mirrored).
  `CYCLE_LOW` (bull) / `CYCLE_HIGH` (bear) fire on bar i, with a `CL` / `CH` marker, unless the same kind fired less than
  half the dominant period ago. These are projected turns, not confirmed ones.
- No scan yet, or no cycle passes: the lines are NaN and nothing fires.

**Projection (current state, redrawn every bar).** A fresh scan at the last bar T draws on the price pane: the path
τ(T) + slope × h (`projectTrend`, default on) + composite(h), for h = 0 … H (`projectBars`, 0 = one dominant period),
shifted so it starts at the last close (exp() back to price when `logPrice`); and dated time marks at the composite's
projected lows and highs within H. `showFit` (off) also draws trend + composite back over the window. The status chip shows
the dominant period, its genuine % and the next projected turn.

**Cost.** A scan is O(N × (P − minPeriod)) plus an O(N) HP solve; per bar between scans O(`cycles`). With defaults a
1,500-bar chart does 300 scans (a few ms); 50,000 bars take well under a second. Raise `stride` for long histories.

## §12. Seasonal Composite (`seasonal`, FSC seasonality)
The Foundation for the Study of Cycles publishes average yearly paths (e.g. the Dow over about 90 years). This study builds
that average from the symbol's own history. The site does not say how years are normalised; the detrending choice is
⚠ VERIFY.

- *Calendar.* Years are UTC calendar years, by each bar's open time (on weekly bars a year's last bar can close a few
  days into January). A bar's **bin** is its week of the year: ⌊(t − 1 Jan 00:00 UTC) ÷ 7 days⌋,
  capped at 52 (53 bins, 0–52).
- *Year path.* A year counts once it is **complete** (a bar of a later year has arrived) and the series holds the previous
  year's last close C₀. Its path p(b) = ln(close of the last bar in bins ≤ b ÷ C₀) for b = 0…52; bins with no bar take the
  previous bin's value (bin 0 empty → 0).
- *Detrend* ⚠ VERIFY (`detrend`, default on). Each path has its own year's drift removed: p(b) − p(52) × (b + 1) ÷ 53, so
  every year ends at 0 and the average shows the shape of the year rather than the average annual gain. Off: raw paths.
- *Composite.* S(b) = mean of the complete years' paths. Needs ≥ `minYears` years (default 5).
- *Forward change* (raw, not detrended). For each complete year y whose next year is also complete, the log change from
  the end of bin b to the end of bin b + `horizon` (default 4 bins, wrapping into year y + 1). `fwdAvg` = mean of those as a
  % change, `fwdUp` = % of them that were positive, `fwdYears` = how many.
- *Turns.* Bin b is a **seasonal low** when S(b) is the lowest value within ±`turnWindow` bins (default 4, wrapping around
  the year; ties go to the earlier bin), high mirrored. `SEASONAL_LOW` (bull) / `SEASONAL_HIGH` (bear) and an `SL` / `SH`
  marker fire on the first bar of such a bin.
- *Per bar i* (statistics from years completed before bar i): `seasonal` = (e^S(bin i) − 1) × 100; data columns `years`,
  `fwdAvg`, `fwdUp`, `fwdYears`.
- *Projection (current state).* From the last bar T in bin b₀, the composite over the next 53 bins, S(b₀ + k) − S(b₀),
  continued into the following year as S(52) + S(j); each bin is `barsPerBin` bars (the bar count of the last complete
  year ÷ 53), price = close(T) × e^(…). Dashed line plus dated *Seasonal low* / *Seasonal high* marks at the lowest and
  highest points. Detrended, the projection is the year's shape only (no drift).
- *No look-ahead.* A year enters every statistic on the first bar of the next year.

## §13. Decennial Pattern (`decennial`, FSC decennial cycle)
The Foundation shows calendar-year returns grouped by the last digit of the year (1900–2019). This study builds the same
table from the symbol's history.

- *Year return.* A complete year (a bar of a later year has arrived) whose previous year's last close is in the series:
  r = ln(last close ÷ previous year's last close).
- *By digit d = year mod 10:* mean log return as a % change (e^mean − 1) × 100, % of years up, count.
- *Per bar i* (from years completed before bar i, digit of bar i's year): histogram `avg` (only when the digit has
  ≥ `minYears` years, default 2), line `ytd` = this year's change so far, (close ÷ previous year's last close − 1) × 100;
  data columns `upShare`, `years`.
- *Status.* "Year ending d: avg ±x% · u/n up"; bull when avg > 0 and more than half were up, bear when avg < 0 and fewer
  than half were up, otherwise neutral. Values carry every digit's average.
- No signals. Weekly or monthly bars give the decades this needs; a daily chart's first load holds only a few years.

## §14. Cycle Composite (`cycle-composite`) and the Cycle Finder panel
The FSC Cycles App draws a composite of chosen cycles across the whole chart and into the future. This study does the same
from a list of cycle lengths, and the Cycle Finder panel helps choose them. **The composite is a fit, not a signal:** it
uses every bar in its window, so its past part is drawn in hindsight and changes as bars arrive. It is current-state
geometry (like D-Wave's pivots) and emits no signals. Its honest check is the out-of-sample test below.

**Fit.** Window = the last `window` bars (0 = all), log prices when `logPrice` (default on). Detrend with the HP filter of
§11, cutoff `trendCutoff` (0 = twice the longest cycle). Least squares of the detrended series x on a constant plus
cos(2π(t − T)/P_j) and sin(2π(t − T)/P_j) for each length P_j (any positive number of bars), T = the fit's last bar.
Coefficients (a_j, b_j) give amplitude A_j = √(a_j² + b_j²) and phase θ_j = atan2(−b_j, a_j); the composite is
Σ A_j cos(2π h ÷ P_j + θ_j) at h bars after T. Fit quality r² = 1 − RSS ÷ TSS. With an empty `periods` list the lengths are
the `autoCycles` (default 3) strongest genuine cycles of a §11 scan of the window (minPeriod 10, maxPeriod window ÷ 3),
skipping any within 20 % of a stronger one already chosen (neighbouring peaks are one cycle; fitting both makes a beat).

**Out-of-sample test** (`testBars` = H > 0). Fit on the window minus its last H bars, with the HP filter run on those bars
only, and project over the last H. The truth is the HP-detrended series of the whole window over those H bars. Test r =
Pearson correlation of projection and truth. The baseline redraws every phase at random (200 draws, seeded mulberry32 with
seed 1, so results are deterministic); the composite *beats* the share of draws whose correlation is lower than its own.

**Drawing.** One curve from the window's first bar to `projectBars` past the last bar (0 = half the longest cycle), scaled
to the visible part of the chart (its own vertical scale, not price). Solid over the data, dashed past the last bar; with a
test, a divider marks where the fit ends. Dated *Cycle low* / *Cycle high* marks at the composite's first two local lows and
first two local highs past the last bar.

**Catalog** (commonly cited cycles, in calendar time, converted to bars with the series' bars per year = (bars − 1) ÷ years
spanned): Hurst-style nominal 20, 40 and 80 days, 20 and 40 weeks, 18 and 54 months; annual; 40-month (Kitchin, the FSC's
40-month stock cycle); 4-year (presidential); 9-year (Juglar); decennial (10 years); 18-year (Kuznets / real estate);
54-year (Kondratieff). Shown only when the window holds at least two repetitions. These are names, not claims: each is
measured on the data like any other length.

**Cycle Finder panel.** Loads up to 5,000 bars of the active chart's symbol and interval, runs a §11 scan (shortest 10,
longest = bars ÷ 3, all candidates kept) and draws the amplitude spectrum with its peaks and their genuine %. Each detected
peak and catalog cycle is fitted on its own (amplitude as % of price for log prices, strength, genuine % from the scan at
the nearest whole period, next projected low and high). **Find best combination:** candidates = the ticked cycles, or else
the 10 strongest genuine peaks with neighbours within 20 % merged as above; every subset of 1 to `maxCycles` (default 3) is fitted on the training part (all but the
test share, default 20 %) and ranked by BIC = n ln(RSS ÷ n) + (2k + 1) ln n, which trades fit against the number of
cycles. The ranking never looks at the test part; the test r and random-phase share are reported beside it. A row is
marked as a harmonic when its length is 2× (±5 %) or 3× (±5 %) another listed length. Turn dates count bars ahead at the
average spacing of the last year of bars. *Draw on chart* writes the chosen lengths into a Cycle Composite study on the
active chart (same log setting and trend cutoff); *Draw with test* also sets `testBars` to the panel's test share. The
study refits on the bars the chart has loaded, so its phases and r² can differ slightly from the panel's.

## §15. Valuation (`valuation`, SEC fundamentals)
Not derived from OHLC alone. The chart loads point-in-time fundamentals from `GET /api/fundamentals` (SEC EDGAR XBRL
company facts, free; needs `SEC_USER_AGENT` on the server) and aligns them onto bars with `alignEvents`. The study divides
or multiplies the bar's close by them. Without aux it draws nothing. US stocks that file in us-gaap only; crypto, ETFs and
IFRS filers get an empty series with a note.

| Metric | Formula | Blank when |
|---|---|---|
| `pe` | close ÷ TTM diluted EPS | EPS ≤ 0 |
| `earningsYield` | 100 × TTM diluted EPS ÷ close | never (negative when the company loses money) |
| `marketCap` | close × shares outstanding | no share count |
| `ps` | close × shares ÷ TTM revenue | revenue ≤ 0 |
| `pb` | close × shares ÷ stockholders' equity | equity ≤ 0 |

`avgLength` (0 = off) adds a moving average of the plotted values (e.g. 1260 daily bars ≈ 5 years).

**Building the series (`packages/data/src/fundamentals.ts`):**
- *Point-in-time.* A value counts from 21:00 UTC the day after its filing date (`knownAt`). That is after the next
  session's close, because daily bars are stamped at the open and `alignEvents` lets a bar see events up to its stamp
  + 24 h. A filing made after the close therefore never reaches its own day's bar, and intraday bars see it a session
  late. A later filing that restates a period replaces it only from that later filing on.
- *TTM.* Latest fiscal year (350–380 days) + the year-to-date period that starts right after it − the same year-to-date a
  year earlier (±10 days). Without a later year-to-date, or without the comparable, the fiscal year alone.
- *Tags.* EPS: `EarningsPerShareDiluted`, then `…BasicAndDiluted`, then `…Basic`. Revenue: `Revenues`, then the
  ASC 606 and older sales tags. Equity: `StockholdersEquity`, then the variant including non-controlling interest. A
  lower tag only fills periods no higher tag reported. Shares: the cover-page `dei:EntityCommonStockSharesOutstanding`
  (share classes on one filing summed), else `us-gaap:CommonStockSharesOutstanding`.
- *Splits.* Values are put on today's share basis using Yahoo's split history. A filing reflects splits on or before its
  filing date; EPS is divided, and shares multiplied, by the splits after it. On an unadjusted chart (`adjust: none`) the
  client puts each bar back on its own date's basis. Dividend adjustment (`adjust: all`) lowers past closes, so past
  ratios read slightly low there.

Not covered: forward (estimate-based) P/E, ADR share ratios (a foreign filer's ADR price × its ordinary-share count is
not its market cap), non-USD reporters.

## §16. Elliott Wave, multi-degree (`elliott-wave`, Meridian original) [MED]
A mechanical Elliott wave count at up to three degrees of trend at once, with Fibonacci projections for the wave that is
still forming. It is not a DeMark study. It reuses the §3 wave machine (N-bar highs and lows, shift-right rules, `+`
first-recognition marks) and adds Elliott's hard rules and the nesting of degrees.

**Degrees and ladders.** Degree 0 is the largest. Each degree runs the §3 machine on the 21/13/8/21/13/21/13/8/21 ladder
scaled by `topScale × degreeRatio^d`, rounded, with a minimum of 2. The defaults (`topScale` 1.618, `degreeRatio` 0.382)
give 34/21/13 for degree 0, 13/8/5 for degree 1 and 5/3/2 for degree 2. `degrees` (1–3, default 3) sets how many are shown.
`basis` and `nBarTest` work as in §3.

**Largest degree.** Runs on every bar, as the up and the down sequence of §3 (with `cLabel: untilWave3`). `direction`
(`auto` default, `up`, `down`) picks the sequence drawn; `auto` takes the further-advanced one, as D-Wave's `auto` does.
The last `keepCompleted` (default 2) completed sequences stay drawn and are subdivided too.

**Subdividing a wave (degrees 1 and 2).** Every wave of a degree is counted again at the next degree down, over the bars
from the wave's start pivot to its end pivot. For the wave still forming, the count runs to the last bar.
- The smaller count starts at the larger wave's start pivot and runs in that wave's direction. Its origin is fixed there and
  moves only to a lower low (higher high for a down wave). No N-bar low test moves it.
- **A subdivision never restarts.** Where §3 would lock a wave C (a finished five, then a three whose C breaks wave A) and
  start a new sequence, the smaller count instead folds. Its wave-5 peak becomes wave 1 and the C low becomes wave 2, and
  the count goes on: a five followed by a three make waves 1 and 2 of the next larger degree. A C beyond the anchor
  restarts the count, as in §3.
- **Five or three.** Waves 1, 3, 5, A and C split into five (1-2-3-4-5). Waves 2, 4 and B split into three (a-b-c). This
  is the zigzag pattern (5-3-5), the most common correction. Inside a three, a and c split into five and b into three.
- **Five-wave subdivision.** Shows the smaller waves 1 to 5 the machine finds. Anything past its wave 5 is dropped: a forming
  wave whose subdivision already shows a completed 5 is drawn as complete. A finished wave whose smaller count stopped
  at 1 has no subdivision drawn. One that stopped at 3 is drawn as 1-2-3, so the chart shows it did not split into five.
- **Three-wave subdivision.** a is the smaller count's wave 1 and b its wave 2. c is the end of the larger wave once the
  smaller count reaches its wave 3. For a forming wave, c is the latest extreme past b.
- In a finished wave the last smaller pivot is placed on the larger wave's end pivot, and every smaller label is locked.
- Signals come from the largest degree only (`EW_1_START`, `EW_3_START`, `EW_5_START`, `EW_5_COMPLETE`, `EW_C_LOCKED`
  and the `EW_DOWN_*` mirrors), at the same bars as the §3 events.

**Elliott's rules** (`strictRules`, default on; applies at every degree). §3 already enforces that wave 2 may not pass the
start of wave 1. Strict mode adds two:
- *Wave 4 may not enter wave 1's range.* If wave 4's low goes below wave 1's peak (still above wave 2), re-evaluate
  exactly as §3 does when wave 4 undercuts wave 2. The old wave 3 peak becomes wave 1 and the wave-4 low becomes wave 2.
  The same applies on the bar wave 4 would begin.
- *Wave 3 may not be the shortest.* If wave 3 is shorter than wave 1, wave 5 may not grow longer than wave 3. When it
  does, the old 3 becomes wave 1, the old 4 wave 2, and the advance in progress becomes wave 3. Lengths are measured on
  the `basis` prices.
Diagonals, which may break the overlap rule, are not recognised.

**Labels** (`notation0`, `notation1`, `notation2`), one per degree, in the usual degree notation:
| Choice | Impulse | Correction |
|---|---|---|
| `roman` (degree 0 default) | I II III IV V | A B C |
| `circled` | ① ② ③ ④ ⑤ | Ⓐ Ⓑ Ⓒ |
| `paren` (degree 1 default) | (1) (2) (3) (4) (5) | (A) (B) (C) |
| `arabic` | 1 2 3 4 5 | A B C |
| `romanParen` | (i) (ii) (iii) (iv) (v) | (a) (b) (c) |
| `romanLower` (degree 2 default) | i ii iii iv v | a b c |

The status chip names the position from largest to smallest degree, e.g. `III › (3) › iii`.

**Projections** (`projections`: `all` default, `largest`, `smallest`, `off`). Each degree gets projections for the wave still
forming. The developing wave of degree 0 is its sequence's current phase. For a smaller degree it is the last wave of the
subdivision of the larger forming wave. Ratios are comma-separated inputs. `S` is the start of the sequence (for a
three-wave subdivision, the start of a) and `Pk` the end of wave k. Differences are signed, so one formula serves up and
down sequences: a retracement of a wave runs back toward its start, and a projection repeats a wave's length from an anchor.
| Forming wave | Targets (default ratios) | Invalidation |
|---|---|---|
| 2 | `P1 − r·(P1 − S)`, r ∈ `r2` (0.5, 0.618) | `S` |
| 3 | `P2 + k·(P1 − S)`, k ∈ `r3` (1, 1.618, 2.618) | `P2` |
| 4 | `P3 − r·(P3 − P2)`, r ∈ `r4` (0.236, 0.382, 0.5) | `P1` (strict) or `P2` |
| 5 | `P4 + k·(P1 − S)`, k ∈ `r5` (0.618, 1, 1.618) | `P4` |
| A | `P5 − r·(P5 − S)`, r ∈ `rA` (0.382, 0.5, 0.618) | `P5` |
| B | `PA − r·(PA − P5)`, r ∈ `rB` (0.5, 0.618, 0.786) | `P5` |
| C | `PB + k·(PA − P5)`, k ∈ `rC` (1, 1.618) | `P5` |
| b | `Pa − r·(Pa − S)`, r ∈ `rB` | `S` |
| c | `Pb + k·(Pa − S)`, k ∈ `rC` | `Pb` |

While a correction (2, 4, B or b) is forming, the next wave's targets are also drawn, measured from the correction's current extreme. Each target is a
dotted level from its anchor to `projBars` (default 20) bars past the last bar, labelled with the wave, the ratio and the
price. Targets past zero are dropped. Invalidation is a dashed level (`showInvalidation`, default on): price past it
means the count changes.
These are the usual Fibonacci guidelines for wave relationships. They are not rules, and the count may shift before any
of them is reached.

---

Every study in this file must appear in the Studies dialog with Inputs generated from its Zod schema and documented ⚠ VERIFY knobs.
