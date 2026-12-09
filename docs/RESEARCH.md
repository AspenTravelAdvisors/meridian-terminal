# Research — which exhaustion signals held up

A study run on 2026-12-08 to answer one question: **of all the DeMark-style and Meridian studies, which signal or combination
most reliably marks the end of a decline or a rally?** It tested about 45 combinations, each on the buy and the sell side.
The winners became the **exhaustion templates** in the screener, the Signal Tester and alerts (`packages/engine/src/signals/templates.ts`).

This is a record of what happened in past data, not a forecast and not investment advice. [STRATEGY.md](STRATEGY.md) says how
the studies are meant to be layered; this note says what the data supported. Where they disagree, it's flagged below for Brian to
decide. Nothing in the default chart stack was changed.

## Data
- **107 symbols.** 62 large US stocks (the *US mega caps* universe plus 40 more large caps), 25 ETFs (sector, index, bonds,
  commodities, regional banks, biotech, chips), 8 futures and FX pairs, 12 crypto pairs.
- **Daily bars, 2007-01 to 2026-12-07** (up to 5,000 per symbol, Yahoo, split- and dividend-adjusted). Weekly bars from 2005,
  for the weekly conditions. Crypto daily bars came from Binance and cover only 2024 onward (weekly from 2017–2020), so crypto
  carries little weight in the results.
- **Two periods.** 2007–2018 was used to choose the rules; 2019–2026 was only used to check them. A rule counts only if it held
  up in both.

## Method
- **Engine:** the same engine code the app runs (the `td-sequential`, `td-combo` v2, `td-demarker-1` and `td-rei` with a 5-bar
  duration limit, `meridian-consensus`, `meridian-confluence`, `meridian-zone`, `td-lines` level 3, `td-dwave` and `sma`
  studies). The final templates were re-run through `evaluateRules`, the code path the screener, tester and alerts use.
- **Events:** a rule fires on the bar it turns true. Entry is at that bar's close. Buy rules are measured long, sell rules short.
- **Outcome:** the return over the next 5, 10, 20 and 40 bars, compared with the same number of **random entries** on the same
  symbol and period (seeded, so reproducible). In a rising market every buy "works"; what counts is the gap to random.
- **Scale:** the gap divided by that symbol's normal 20-bar move (a *z* of 0.25 means a quarter of a normal month's swing).
  That stops volatile names from dominating.
- **Honest error bars:** signals cluster in time (hundreds of stocks gave a buy 13 in March 2020), so the t-statistic is
  computed on **monthly averages**, not on individual signals. The table also says in how many calendar years the rule beat
  random.
- **Trade check:** each rule also ran as a strategy: next-open entry, stop at the Sequential (countdown) risk level, exit after
  20 bars, 10 bps cost per side.
- About 90 rule/side pairs were tested, so a few look good by luck. Only rules that were positive in **both** periods, with
  monthly t ≥ 1.5 in at least one, are kept.

## Results (US stocks and ETFs, daily bars, 20 bars after the signal)

Price change after the signal vs after a random day. For the sell rules, a smaller gain than random is the signal working.

| Template | 2007–18 signals | 2007–18 after signal | Years beating random | 2019–26 signals | 2019–26 after signal | Years beating random |
|---|---|---|---|---|---|---|
| **Combo 13 below the 200-day** (buy) | 444 | +2.5% vs +1.1% | 8 of 11 | 398 | +3.0% vs +1.3% | 8 of 8 |
| **Sequential 13 below the 200-day** (buy) | 586 | +2.5% vs +1.1% | 9 of 11 | 441 | +2.8% vs +1.3% | 7 of 8 |
| **Sequential and Combo 13 agree** (buy) | 258 | +4.2% vs +1.1% | 7 of 11 | 207 | +3.0% vs +1.3% | 7 of 8 |
| **Weekly Combo 13 + daily sell 9** (sell) | 283 | +0.1% vs +1.3% | 10 of 10 | 180 | −0.2% vs +1.5% | 4 of 8 |
| **Weekly Sequential 13 + daily Combo 13** (sell) | 245 | −0.1% vs +1.3% | 10 of 10 | 156 | +0.7% vs +1.5% | 5 of 7 |
| Daily sell 13, no weekly (for comparison) | 1,922 | +1.0% vs +1.3% | 8 of 11 | 1,397 | +0.9% vs +1.5% | 7 of 8 |

The buy edge keeps growing to 40 bars (Combo 13 across all symbols: 3.4 percentage points over random at 40 bars in 2019–26). A
typical buy 13 still went about 7% against the position at some point in the next 20 bars, and the risk-level stop was hit in
about 3 trades in 10.

## Findings
1. **A buy countdown 13 is the most reliable end-of-decline signal.** Combo (version 2) was the most consistent: it beat random
   entries in every year from 2019 to 2026. Sequential was close behind. Requiring both within 10 bars gave the biggest average
   gain, from fewer signals.
2. **The payoff is slow.** The gap to random builds over 20–40 bars (one to two months), not days. Treat a 13 as a turn in the
   coming weeks, not a bounce tomorrow.
3. **The sell side is weaker, and needs the weekly chart.** A daily sell 13 on its own showed almost no edge. With a weekly sell
   13 in the past four weeks, rallies stalled: roughly flat for a month where a random day gained about 1.4%. That is a reason to
   trim, hedge or tighten a stop. As a short entry it lost money in both periods (profit factor below 1 in every sell variant),
   because the market's upward drift outweighed the edge.
4. **It worked on stocks and ETFs, not on futures, FX or crypto.** For futures and FX the 13s were at or below random. Crypto had
   too little daily history to judge. Use the templates on equities.
5. **Several confirmations in the strategy checklist did not add anything measurable:**
   - DeMarker I or REI leaving its zone after a short stay: on its own about random, and *combined* with a 13 it did not beat the
     13 alone in 2007–18 (then did better in 2019–26, so the evidence is mixed at best).
   - Exhaustion Confluence crossing 60 did about as well as a setup 9: a clear edge in 2007–18 that halved in 2019–26, and
     less than a 13 alone. Exhaustion Zone tests had a small edge in 2007–18 and none in 2019–26.
   - D-Wave wave 5 / C, TDST breaks, price flips and TD Line breaks: each on its own was within noise of random entries (wave 5
     did well in 2019–26 only).
   - A setup 9, perfected or not, had a small edge that halved in 2019–26. It says a move is mature, not that it is over.
   - A buy 13 *above* the 200-day average (a dip in an uptrend) was rare and did worse than random in 2019–26. Nearly every buy
     13 already happens below the 200-day; the template's filter only removes these.
6. **Triggers manage risk; they don't add edge.** Waiting for a bullish price flip (or a qualified TD Line break) after the 13
   gave about the same 20-bar result, but fewer trades hit the risk-level stop (about 1 in 4 instead of 1 in 3) and more
   finished in profit (52% instead of 46–49%). In 2007–18 the gain from entering later was smaller, so use the trigger for timing and stop placement, not
   as extra confirmation.

## What this suggests for STRATEGY.md (for Brian to decide)
- Keep **Sequential + Combo** as the core, and treat their **agreement** as the strongest buy evidence.
- The **DeMarker/REI duration** step and the **Exhaustion Confluence** score were not supported by this data as confirmations.
  They may still help read context on a chart; this study can't measure that.
- On the sell side, require a **weekly** 13 before acting, and act by reducing exposure rather than shorting.
- Use the price flip or TD Line break to **time the entry and place the stop**.

## Caveats
- **Survivorship.** The stock list is today's large caps, which all survived 2007–2026. Stocks that fell and stayed down are
  missing, which flatters buy signals.
- **One long bull market.** Both periods were mostly rising markets for US equities. Results in a long bear market may differ.
- **Daily bars only.** Intraday timeframes were not tested.
- **Overlap.** Neighbouring signals share most of their 20-bar windows; the monthly clustering and year counts are there so this
  doesn't overstate the evidence, but the numbers are still estimates with wide error bars.
- **No costs in the event study** (the trade check used 10 bps a side).

## Use and re-check it
- **Screener → Template:** pick one of the five templates and scan a universe. Rows show only symbols where it fired within the
  lookback (5 bars by default). **Run all templates** screens with all five at once and names the ones that fired.
- **Alerts → Template:** set an alert for the current symbol or every symbol in a watchlist. It fires at the daily close on the
  bar the template turns true, and it runs on the server when you are signed in.
- **Signal Tester → Combined rules → Load a template → "Research: …":** re-test any template on your own symbols, periods and
  costs. Compare the edge with the random-entry baseline, not with zero.
