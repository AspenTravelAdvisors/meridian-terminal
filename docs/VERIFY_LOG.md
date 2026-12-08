# VERIFY_LOG.md
Track every ⚠ VERIFY rule: what was implemented, the pinned test, and how it was resolved.

Every row below is a config input in the study's schema (shown in the Studies dialog with a ⚠ marker) and defaults exactly as
`docs/INDICATORS.md` describes it. The defaults are pinned by `packages/engine/test/verify.test.ts`; behaviour is pinned by the
tests listed per row. "open" = implemented as written, still to be checked against Brian's reference charts/data.
**fixed** = changed on 2026-10-27 to match Symbolik (notes 4–5); the previous behaviour is kept as a config option where one
existed.

| Date | Study | Rule / parameter | Default implemented | Pinned test | Reference checked | Status |
|---|---|---|---|---|---|---|
| 2026-12-08 | Seasonal Composite (FSC method) | Year normalisation (`detrend`) | on: each year's path minus its own drift × (week + 1) ÷ 53, so every year ends at 0 | `seasonal.test.ts` › matches a naive oracle, detrended and raw; `verify.test.ts` | cycles.org seasonality charts (method not stated) | open |
| 2026-12-08 | Dominant Cycles (FSC method) | HP detrending λ (`trendCutoff`) | 0 = λ that halves a cycle of twice `maxPeriod` bars | `cycles.test.ts` › Hodrick–Prescott trend…; `verify.test.ts` | FSC Cycle Scanner white paper (names the HP filter, no λ) | open — FSC's λ is unpublished |
| 2026-12-08 | Dominant Cycles (FSC method) | Current phase (`phaseCycles`) | 2: phase from the two most recent whole cycles | `cycles.test.ts` › finds a pure cycle…; `verify.test.ts` | FSC white paper ("a shorter subset", no length) | open |
| 2026-12-08 | Dominant Cycles (FSC method) | Bartels test and threshold (`minGenuine`) | classic Bartels on whole-cycle segments, keep genuine ≥ **49 %** | `cycles.test.ts` › Bartels score…, drops cycles below…; `verify.test.ts` | FSC white paper (49 % threshold, genuine % = (1 − score) × 100) | open — FSC uses "a more sophisticated" unpublished variant. On noise the classic score is uniform, so ~half of noise peaks pass 49 % |
| 2026-10-27 | DeMark-style Sequential | TDST mode (`tdstMode`) | `allSetupBars` (highest true high / lowest true low of setup bars 1–9); `bar1TrueExtreme` option | `sequential.test.ts` › sets TDST resistance…(14.5); `demark.test.ts` › bar1TrueExtreme TDST uses only setup bar 1 | Symbolik help ¹ ² | **confirmed** — TDST is the highest true high / lowest true low of the whole completed setup |
| 2026-10-27 | DeMark-style Sequential | TDST break qualifier (`tdstBreakQualifier`) | off | `verify.test.ts` | Symbolik descriptions ² | open — reference marks TDST qualified/disqualified when breakout qualifiers are on; exact qualifier not given |
| 2026-10-27 | DeMark-style Sequential | CD13 qualifier (`cd13Qualifier`) | `low_vs_cd8_close` (bar 13 low ≤ close of CD bar 8, else deferred "+") | `sequential.test.ts` › defers bar 13 with "+"… | Symbolik help ¹ ² | **confirmed** — buy 13 low ≤ CD8 close (sell: high ≥), "+" on deferral |
| 2026-10-27 | DeMark-style Sequential / Combo | Cancellation (`cancelOnOppositeSetup`, `cancelOnTdstBreak`, `tdstCancelTest`) | on / on / **`trueExtreme`** (buy: true low above TDST resistance) | `symbolik.test.ts` › TDST cancellation uses the whole bar; Sequential oracle | Symbolik help ¹ ² | **fixed** — was `close`; `close` stays an option |
| 2026-10-27 | DeMark-style Sequential | Intersection (`requireIntersection`, `intersectionScope`) | off / `anyLaterBar` — when on, *postpones* the countdown start until a bar's high reaches the low of a setup bar ≥ 3 bars earlier | `symbolik.test.ts` › elective intersection postpones the countdown start | Symbolik help ¹ ² | **fixed** — replaces `cancelOnIntersectionFailure` (which blocked the countdown and tested bars 8–9 vs 1–3 only). Removed from Combo (Sequential-only per reference). Extension bars count as setup bars while waiting (reference chart, note 6). ⚠ open: whether non-setup bars may confirm (`intersectionScope`) |
| 2026-12-07 | DeMark-style Combo | Recycle minimum (`recycleMin`) | **1.618** for Combo (recycle at 161.8–200%); Sequential stays 1 | `demark.test.ts` › recycle window…; `verify.test.ts` | Symbolik reference charts (note 9; note 6 BTC 2017) | **fixed** — a 1.30× setup recycled the countdown behind the vendor's 2025-07-07 weekly Combo 13. ⚠ open: the references only bracket the threshold between 1.30 and 1.915 |
| 2026-10-27 | DeMark-style Sequential / Combo | Recycling (`recycleFactor`, `recycleMode`, `recycleOnLongSetup`, `recycleSetupCount`) | **2.0** (100–200%), `size`, **on**, **22** | `symbolik.test.ts` › Recycling…; Sequential oracle | Symbolik help ¹ ² | **fixed** — was 1.618 and an off-by-default 18-bar toggle; the long-setup rule only applies to a *later* setup |
| 2026-10-27 | DeMark-style Sequential / Combo | Perfection test | buy: bar 8 or 9 low **<** min(bar 6, bar 7 low) | `symbolik.test.ts` › a tie with bars 6–7 does not perfect the 9 | Symbolik descriptions ² | **fixed** — was ≤ |
| 2026-10-27 | DeMark-style Sequential | 8-vs-5 deferral (`cd8Qualifier`) | off (elective): would-be 8 needs low ≤ CD5 close, else "+" | `symbolik.test.ts` › elective 8-vs-5 deferral | Symbolik help ¹ ² | **added** |
| 2026-10-27 | DeMark-style Sequential / Combo | 12-bar rule (`reactionBars`) | 12 — the 13 status chip stays up for 12 bars | `symbolik.test.ts` › 12-bar reaction window | Symbolik help ¹ ² | **added** |
| 2026-10-27 | DeMark-style Combo | Version 2 threshold (`v2From`) | bar 11+ (only a lower close than the previous countdown bar) | `demark.test.ts` › v2 relaxes the rules from countdown 11 | Symbolik descriptions ² | **confirmed** — v1 keeps the same rules throughout (our `strict`); v2 relaxes bars 11–13; the default v2 variant compares closes |
| 2026-12-07 | DeMark-style Sequential / Combo | Concurrent countdowns (`concurrentCountdowns`) | **on**: a later setup that does not recycle starts its own countdown (max 6 per side); each bar shows the highest count | `sequential.test.ts` › concurrent oracle over random walks; `demark.test.ts` › Combo labels | Symbolik reference chart (note 9) | **fixed** — later setups were ignored while a countdown ran. Off restores that |
| 2026-12-07 | DeMark-style Combo | Default version (`comboVersion`) and v2 bar 13 (`v2Last`) | **`v2`** / **`closeVsLow2`**: bar 13 needs C ≤ low 2 bars back and low ≤ previous countdown close | `demark.test.ts` › v2 bar 13… | Symbolik reference charts (notes 6, 9) | **fixed** — default was `strict`; bar 13 used the plain v2 close test. Resolves note 6 (b). `closeOnly` keeps the old test |
| 2026-10-27 | DeMark-style D-Wave | Basis / N-bar test (`basis`, `nBarTest`) | **`highLow`** / **`atLeastPriorN`** (wave 1 = a high at or above the previous 13 highs) | `demark.test.ts` › an N-bar high is a high at or above…; `verify.test.ts` | Symbolik descriptions ² | **fixed** — was closes, strictly above N − 1. "Close-based 21/13/8" kept as a preset |
| 2026-10-27 | DeMark-style D-Wave | Lookback ladder (`lbOrigin…lbC`) | 21/13/8/21/13/21/13/8/21 | `verify.test.ts` › D-Wave ladder | Symbolik descriptions ² | wave 1 = 13 **confirmed**; the rest open (reference only says the later waves use Fibonacci lookbacks) |
| 2026-10-27 | DeMark-style D-Wave | "+" first-recognition mark | drawn where a wave was first recognised when its end later shifts right | `demark.test.ts` › shifts wave 2 right… | Symbolik descriptions ² | **added** |
| 2026-10-29 | DeMark-style D-Wave | Re-evaluation when wave 2 shifts right | wave 1 moves to the old wave-3 peak (highest high since wave 1 began) | `demark.test.ts` › re-evaluates wave 1 to the old wave-3 peak… | Symbolik reference chart (note 7) | **fixed** — wave 1 used to stay put, then "extend" to a lower, later high |
| 2026-12-07 | DeMark-style D-Wave | Wave C label placement (`cLabel`) and directions shown (`direction`) | **`untilWave3`** — C keeps trailing new extremes until the next sequence reaches wave 3 / **`both`** | `demark.test.ts` › places wave C at the extreme of the move…; `verify.test.ts` | Symbolik reference charts (notes 7–9) | **fixed** — `trailExtreme` stopped C at the next wave 1, which misses the BTC weekly C (note 9); `direction` was `auto` (one sequence) |
| 2026-11-23 | DeMark-style D-Wave | Wave C label placement (`cLabel`) | **`trailExtreme`** — breaking wave A confirms C (signal on that bar); the label follows the move to its extreme until the next sequence's wave 1 | `demark.test.ts` › places wave C at the extreme of the move…; `verify.test.ts` | Symbolik reference charts (notes 7–8) | **fixed** — C used to freeze on the first bar past wave A; kept as `firstBreak` |
| 2026-10-27 | DeMark-style Propulsion | Ratio / construction (`propulsionRules`) | 0.236 ratio, trigger P + M, target P + 2M, level-2 points, swing-high reference, pullback above A | `verify.test.ts`; `demark.test.ts` › projects trigger P + M and target P + 2M | Symbolik descriptions ² | open — reference names a Momentum level and an Exhaustion level (matches our trigger/target), but gives no formula |
| 2026-10-27 | DeMark-style Lines | Breakout qualifiers Q1–Q3 (`useQ1..3`) | all on | `demark.test.ts` › draws a supply line…flags a break | Symbolik descriptions ² | open — reference adds a third **Cancelled** line state; qualifier and cancel rules not given |
| 2026-10-27 | DeMark-style DeMarker II | Components (`rangeBasis`, `clampPriorClose`) | **`plain`** (C − L, H − C) / clamp on | `demark.test.ts` › uses the plain low and high…; `verify.test.ts` | Symbolik descriptions ² | **fixed** — was true low / true high (four on/off switches replaced). ⚠ open: the reference does not mention the clamp; kept because it holds the 0–100 range through gaps |
| 2026-10-27 | DeMark-style REI | Overlap lags (`lagA1/A2/B1/B2`) | 5/6 and 7/8 | `verify.test.ts` › REI lags; `demark.test.ts` › is bounded to ±100 | Symbolik descriptions ² | open — no lags given; 6-bar duration rule consistent with our POQ |
| 2026-10-27 | DeMark-style Pressure | Length / volume weighting | 5 bars, volume-weighted | `verify.test.ts` › TD Pressure | Symbolik descriptions ² | open — reference describes cumulative, ROC and ratio forms using price and/or volume; no formula |
| 2026-10-27 | DeMark-style Differential | Reverse Differential (`reverse`) | **off** | `verify.test.ts` | Symbolik help ¹ ² | **issue** — see note 1; turned off by default because it duplicates Differential Down. The reference gives no conditions that separate them |
| 2026-10-27 | DeMark-style Differential | Anti-Differential (`anti`, `antiPattern`, `antiUpBarLow`) | **on**, **`D,D,U,D`**, on; follow-through signal on the next bar | `symbolik.test.ts` › Anti-Differential… | Symbolik descriptions ² | **fixed** — was off with `D,U,D,U`. Sell mirrored (the reference's sell wording has a typo) |
| 2026-10-27 | DeMark-style MA I | Lengths (`maLength`, `lookback`, `activeBars`) + breakout | 5 / 12 / 4; breakout confirmed by next open beyond the close, then a move beyond that open | `symbolik.test.ts` › TD MA I…; `verify.test.ts` › TD MA | Symbolik descriptions ² | breakout rule **added**; construction still open |
| 2026-10-27 | DeMark-style MA II | Construction (`fast`, `slow`, `offsetPct`) | short 3 / long 34 SMA of the close on the price chart, offset 0 | `symbolik.test.ts` › TD MA II…; `verify.test.ts` | Symbolik descriptions ² | **fixed** — was a 3- vs 34-bar ROC filter in its own pane. Lengths open (not given) |
| 2026-10-27 | DeMark-style Range Projection | Comparison basis (`rpBasis`) | `open` (C vs O); `priorClose` option | `demark.test.ts` › C = O…priorClose basis | Symbolik descriptions ² | **confirmed** |
| 2026-10-27 | DeMark-style Range Projection | Prices / buffer (`rpPrices`, `bufferK`) | **`true`** high/low; buffer 0.15 × prior TR when the open is outside the projection | `symbolik.test.ts` › Range Projection… | Symbolik descriptions ² | **fixed** — was plain H/L, no buffer. ⚠ open: buffer size not given (defaults to the tolerance's 0.15) |
| 2026-10-27 | DeMark-style Open Patterns | TD Open reference level (`openRef`) | **`priorClose`**: open below prior low, then trades up to the prior close | `symbolik.test.ts` › TD Open… | Symbolik descriptions ² | **fixed** — was prior low (kept as an option) |
| 2026-10-27 | DeMark-style Open Patterns | Camouflage | close < prior close, close > open, low < true low 2 bars back | — | Symbolik descriptions ² | open — **ambiguous**: the reference's Camouflage example matches the first two tests, and its *Reverse* Camouflage lists the same three comparisons without directions. Unchanged |
| 2026-10-27 | DeMark-style REBO | Ratios / base / range (`r1`, `r2`, `r3`, `base`, `rangeType`, `avgBars`) | **0.236** / 0.618 / 1.0 × prior true range from the open, 1 bar | `symbolik.test.ts` › REBO… | Symbolik descriptions ² | **fixed** — r1 was 0.382; base, range type and averaging added |
| 2026-10-27 | DeMark-style Trend Factor | Auto pivot (`pivotMode`) | **`auto`**: 5.56% swing tracking; high if the peak bar closed up, else its close (mirror for lows) | `symbolik.test.ts` › Trend Factor… | Symbolik descriptions ² | **fixed** — was the latest level-3 TD Point (kept as `point`). Level spacing unchanged (linear 5.56% steps; the reference does not list its ratios) |
| 2026-10-27 | DeMark-style Points / Lines | Max level (`level`) | 1–21 | `symbolik.test.ts` › Points and Lines accept levels up to 21 | Symbolik descriptions ² | **fixed** — was 10 / 5 |

## Notes

1. **Reverse Differential Up ≡ Differential Down as written.** INDICATORS §6.7 gives Reverse Differential Up the same two-bar
   conditions as Differential Down (two lower closes with buying pressure rising and selling pressure falling), so as written the
   two patterns always fire together with opposite labels. Still implemented verbatim behind the `reverse` toggle, now off by
   default; needs the correct conditions from the reference before it is trusted.
2. **Intrabar order (Range Projection).** Range Projection's "which level was touched first" outcome depends on tick order inside
   the bar. History only has OHLC, so historical bars use a documented convention while live bars use real tick order. The
   study is flagged `intrabar: true` and the no-look-ahead property test feeds it monotonic tick paths.
3. **Golden data.** `fixtures/` holds hand-computed fixtures (`HAND-*`) for Sequential, Combo and DeMarker I. They are verified
   bar-for-bar by `pnpm test:golden` (unchanged by the 2026-10-27 fixes), and Sequential is additionally cross-checked against
   an independently written oracle on random data (updated to the Symbolik cancellation and recycling rules).
   Reference-platform CSVs (INDICATORS §0) are still needed to close the remaining open rows.
4. **Symbolik check (2026-10-27).** ¹ Symbolik is DeMark Analytics' own platform. Its public help centre
   (help.symbolik.com: "DeMARK Sequential Indicator" and "The DeMARK Indicator List") was read on 2026-10-27; rule
   summaries above are in our own words.
5. **Symbolik "DeMARK Indicator Descriptions" (2026-10-27).** ² Subscriber article (help.symbolik.com, article 360040907874),
   pasted into the session by the user; summarised above in our own words, nothing copied. Its chart images were not
   received, so no bar-by-bar comparison has been made yet. It also gives rules for studies we don't ship yet (Alignment,
   Channels 1–3, Directional, Flip-Flop, Exit 1, In Range, Point Reversal, LV, Double Point, Gap/Lap); see that article if any
   are added.
6. **Reference-chart check (2026-10-27).** Brian supplied screenshots of Symbolik's charts. They are kept outside the repo
   because the material is copyrighted. Expected counts were read off the screenshots and run against public OHLC for the
   same bars (Yahoo `^GSPC`/`QQQ`/`NVDA` daily, Coinbase `BTC-USD` daily). They live as local, git-ignored `REF-*` fixtures
   (8 files; see `fixtures/README.md`). The vendor's feed may differ slightly. BTC 2017 was charted on Kraken, so only its
   first eight Combo counts are compared.
   - **Pass bar for bar with the current defaults:** 13 setup 9s (SPX 2011 and 2018, QQQ 2010, NVDA 2024, BTC 2018) and 10
     TDST levels. Sequential: two QQQ 2010 countdowns 1–13 (13s on 06-30 and 08-24). Combo: BTC 2018 1–13 (13 on 12-14),
     SPX 2011 1–12, and the BTC 2017 recycled count. This confirms the whole-bar TDST cancel (SPX 2011-07-07 closed above
     1345.20 while its true low stayed below, and the count went on) and the 200 % recycle window (BTC 2017).
   - **Intersection extension bars:** NVDA 2024 sell setup 9 = 05-24, countdown 1 = 06-04. The intersecting bar is 05-31,
     whose low reaches the high of 05-28 (setup bar 10). Bars 1–9 alone never intersect, so the test now includes the
     setup run's extension bars (`symbolik.test.ts` › setup extension bars…).
   - **Still open, not changed:**
     - (a) NVDA: after "+" on 07-10 the vendor prints 13 on 07-11, whose close (127.40) is below the high two bars
       earlier (133.82). Only the 13-vs-8 test passes there.
     - (b) ~~SPX 2011-10-04 Combo 13 (close 1123.95 above the prior close and the prior countdown close): neither `strict`
       nor `v2` produces it.~~ Resolved 2026-12-07 by the v2 bar-13 rule (`v2Last`, note 9).
     - (c) SPX 2018: an arrow on 04-02 for the 03-27 buy setup, despite a flip on 03-29 (deferred perfection survives a
       flip).
     - (d) Display: the vendor hides failed setups (done 2026-10-29: `showFailedSetups`, default off) and counts past 9, removes cancelled or recycled countdown numbers, and
       draws a Combo countdown risk level (≈ 1024 on SPX 2011 = 1074.77 − true range 50.35).
     The fixtures leave these cells blank.
7. **Reference-chart check, D-Wave (2026-10-29).** Brian sent a Symbolik chart of BTC-USD 4H, Sep 12–Oct 29 2026, next to
   Meridian's. Meridian's chart was reproduced from Coinbase 1H candles grouped into UTC 4H bars.
   - **Down-sequence passes label for label:** 0 87,397 (09-21), 1 82,709 (09-24), 2 87,249 (10-02), 3 80,315 (10-08),
     4 84,262 (10-12), 5 79,107 (10-24), then A, B and C on 10-28/29 with C's "+" on 10-29.
   - **Up-sequence fixed:** 0 74,888 (09-15), 1 81,925, 2 80,085, 3 87,397 (09-21), 4 82,709. On 10-15 wave 4 fell below wave
     2. Meridian kept wave 1 at 81,925 and moved it to the 10-16 high (82,831) when price passed 81,925. The vendor puts
     wave 1 on the 09-21 peak and wave 2 on the 10-24 low (79,107), which is what the fix now produces.
   - **C placement (fixed 2026-11-23, note 8):** the vendor draws the earlier down-sequence's C at the 09-21 peak (87,397).
     Meridian used to lock C at 82,087 on the first bar past wave A, with the rest of the rally becoming the next sequence's
     0. The vendor also shows both directions at once; Meridian's `direction: auto` shows one.
8. **Reference-chart check, D-Wave wave C (2026-11-23).** Brian sent Symbolik and Meridian charts of BTC-USD 1D on
   2026-11-23. Both have the up-sequence's A and B in the same places, but the vendor puts C at the low of the whole
   November decline (the same bar as the down-sequence's wave 3, about 55k), while Meridian froze C on the first bar below
   wave A (about 78k). Taken with note 7, the vendor treats the break of wave A as confirmation and keeps the C label on the
   extreme of the move. Meridian now does the same by default (`cLabel: 'trailExtreme'`): C trails new extremes until the
   next sequence's wave 1 begins; `DWAVE_C_LOCKED` still fires on the break bar. `firstBreak` keeps the old placement.
9. **Reference-chart check, BTC weekly (2026-12-07).** Brian sent Symbolik's Coinbase BTCUSD weekly chart (to the week of
   2026-12-07) next to Meridian's. Meridian's bars were rebuilt as Monday-start UTC weeks from Coinbase daily candles.
   - **Sequential:** the vendor's five 13s (weeks of 2022-04-18, 2022-06-20, 2024-05-13, 2024-11-11, 2025-07-14) now all
     match. Three of them come from a second countdown that a later, non-recycling setup started while the first was still
     running, and the vendor labels each bar with the highest running count (`concurrentCountdowns`).
   - **Combo:** the 13s of 2022-09-26, 2024-04-01 and 2025-09-29 match. They need version 2 and a bar-13 test that lets the
     close tie or beat the prior close as long as it is at or below the low two bars back (`v2Last`).
   - **Combo 2025-07-07:** the vendor's 13 comes from the 2024-04-01 setup's countdown running on beside the one the
     2024-11-18 setup starts. That setup is 1.30× the size, inside the 100–200 % window, so it used to recycle the older
     countdown. The BTC 2017 reference recycles at 1.915×. A Combo recycle minimum anywhere between the two fits every
     reference (all golden fixtures pass; Sequential's weekly 13s are unchanged at any value in that range); the default is
     161.8 % (`recycleMin`). All four Combo 13s now match.
   - **D-Wave:** the vendor draws both directions at once (now the default, `direction: both`). The 2021–22 up-sequence's C
     sits at the 2022-11-21 low, and the latest one on the 40,811 low (week of 2026-11-30). `trailExtreme` (note 8) stopped
     that C at the 2026-02-02 low (≈ 60,001) because the next sequence started a wave 1 in May 2026 before falling below its
     origin. C now trails until the next sequence reaches wave 3 (`cLabel: untilWave3`). Rechecked: the BTC 1D C of note 8
     and the 4H C of note 7 (87,394 on 09-21) are unchanged. On 4H the earlier up-sequence's C now also trails to the 09-15
     low, the bar where the vendor starts the next 0; the 4H screenshot does not show whether the vendor draws a C there.
