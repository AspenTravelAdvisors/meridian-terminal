/**
 * Plain-English reading guide for every study, shown in the click card ("what this means").
 * Written for this app in our own words. Exact rules live in docs/INDICATORS.md; the evidence on which signals held up
 * lives in docs/RESEARCH.md. These describe how a study is usually read, not a recommendation to trade.
 */
export interface StudyGuide {
  /** what the study is telling you, without jargon */
  plain: string;
  /** what a buy (bullish) signal looks like in this study */
  buy: string;
  /** what a sell (bearish) signal looks like in this study */
  sell: string;
}

const MA = (kind: string): StudyGuide => ({
  plain: `${kind} of recent prices, drawn as one line. It smooths out the day-to-day noise so you can see which way price is really heading: above a rising line is an uptrend, below a falling line a downtrend.`,
  buy: 'A close back above the line, especially when the line itself has turned up. A shorter average crossing above a longer one is the classic buy cross.',
  sell: 'A close below the line, especially when the line has turned down. A shorter average crossing below a longer one is the classic sell cross.',
});

export const STUDY_GUIDE: Record<string, StudyGuide> = {
  // ── DeMark-style ──────────────────────────────────────────────────────────
  'td-sequential': {
    plain:
      'Counts how long a move has run without a break. Nine closes in a row lower (or higher) than four bars earlier is a "setup" (the move is mature). After that a slower count to 13 looks for the point where the move is exhausted.',
    buy: 'A buy 13 after a decline is the main signal. A buy 9 (best when perfected) says the decline is mature, not over. A close above TDST resistance says sellers lost control. Meridian’s research found buy 13s the most reliable end-of-decline signal on stocks and ETFs, paying off over 20–40 bars.',
    sell: 'A sell 13 after a rally, best when the weekly chart also has a sell 13. A sell 9 says the rally is mature. A close below TDST support says buyers lost control. In the research, sell 13s worked for trimming or hedging, not as short entries.',
  },
  'td-combo': {
    plain:
      'A stricter cousin of Sequential. It starts counting toward 13 right from the first setup bar, and each counted bar must make a new low and a lower close (mirror for highs), so its 13s are rarer.',
    buy: 'A buy 13 after a decline. Combo v2 was the most consistent end-of-decline signal in Meridian’s research; a Combo 13 and a Sequential 13 within about 10 bars of each other was stronger still.',
    sell: 'A sell 13 after a rally: the advance may stall. Treat it as a reason to trim or protect gains, ideally with a weekly sell 13 alongside.',
  },
  'td-dwave': {
    plain:
      'Labels the market’s swings as waves 1 to 5 up, then A-B-C down (and the mirror), using fixed rules about new highs and lows. It tells you roughly where you are in a larger move.',
    buy: 'The start of wave 1 or wave 3 in an up-sequence (the trend is building), or a completed wave 5 or a locked wave C in a down-sequence (the decline may be finished).',
    sell: 'A completed wave 5 or locked wave C in an up-sequence (the rally may be finished), or the start of wave 3 or 5 in a down-sequence.',
  },
  'td-propulsion': {
    plain:
      'After a swing and a pullback, it draws a trigger level (where the move would resume) and a target (where the resumed move is likely to tire).',
    buy: 'A close above the up trigger: the advance is resuming. A downside target being hit is also a buy clue, because the decline may be spent.',
    sell: 'A close below the down trigger: the decline is resuming. An upside target being hit is a sell clue, because the advance may be spent.',
  },
  'td-range-projection': {
    plain:
      'Estimates today’s high and low from yesterday’s prices, plus small tolerance levels around the open. It tells you whether the bar is likely to finish above, below or inside its expected range.',
    buy: 'Price touches the projected high before the downside tolerance, or closes above the projected high, or opens above the range and pushes past the upper buffer.',
    sell: 'Price touches the projected low before the upside tolerance, or closes below the projected low, or opens below the range and pushes past the lower buffer.',
  },
  'td-demarker-1': {
    plain:
      'A 0–100 gauge comparing how hard price has been pushing to new highs versus new lows. High means overbought, low means oversold. How long it stays there matters: a short stay hints at a turn, a long stay means a strong trend.',
    buy: 'The line leaves the oversold zone after a short stay, best "qualified" by a close above the prior bars. A long stay in overbought is a sign of strength, not a sell.',
    sell: 'The line leaves the overbought zone after a short stay. A long stay in oversold is a sign of weakness, not a buy.',
  },
  'td-demarker-2': {
    plain:
      'A 0–100 gauge of buying pressure versus selling pressure, measured from each bar’s close against its range and the prior close. Read it like DeMarker I.',
    buy: 'Leaves oversold after a short stay. Staying overbought a long time means buyers are firmly in charge.',
    sell: 'Leaves overbought after a short stay. Staying oversold a long time means sellers are firmly in charge.',
  },
  'td-lines': {
    plain:
      'Draws a falling trendline across recent swing highs (supply) and a rising one across recent swing lows (demand). A close through a line suggests the short-term trend has changed, and it projects a target.',
    buy: 'A qualified close above the supply line (double arrow), then the upside target. An unqualified break is weaker.',
    sell: 'A qualified close below the demand line (double arrow), then the downside target.',
  },
  'td-points': {
    plain:
      'Marks swing highs and lows: bars whose high (or low) stands out from the bars on each side. They are the anchors for the Lines and Propulsion studies. A point is only confirmed a few bars later.',
    buy: 'A confirmed point low: a swing low is in place, and later lows that hold above it build an uptrend.',
    sell: 'A confirmed point high: a swing high is in place, and later highs that stay below it build a downtrend.',
  },
  'td-rei': {
    plain:
      'A ±100 gauge of how far price is stretching its range, counting only when price still overlaps earlier bars. POQ markers are entries that fire once price turns after a long stretch.',
    buy: 'A POQ buy after REI has been oversold for several bars, or REI leaving oversold after a short stay.',
    sell: 'A POQ sell after REI has been overbought for several bars, or REI leaving overbought after a short stay.',
  },
  'td-pressure': {
    plain:
      'A 0–100 gauge of whether volume is flowing in on up bars (buying pressure) or down bars (selling pressure). Read the zones like DeMarker.',
    buy: 'Leaves oversold after a short stay: selling is drying up. A long stay in overbought means strong buying.',
    sell: 'Leaves overbought after a short stay: buying is drying up. A long stay in oversold means strong selling.',
  },
  'td-differential': {
    plain:
      'Two-bar patterns where the closes go one way but the hidden buying and selling pressure goes the other. They flag a short-term turn, or (Reverse Differential) that the trend will carry on.',
    buy: 'A Differential buy (two lower closes while buying pressure rises), a Reverse Differential up in an uptrend, or a confirmed Anti-Differential buy.',
    sell: 'A Differential sell (two higher closes while selling pressure rises), a Reverse Differential down in a downtrend, or a confirmed Anti-Differential sell.',
  },
  'td-open-patterns': {
    plain:
      'One-bar patterns based on where today opens compared with yesterday, then whether price reverses through a key level from yesterday. They are short-term entry timing tools.',
    buy: 'Open, Trap, Clop, Clopwin or Camouflage buy: typically a weak open that recovers above yesterday’s close, high or open.',
    sell: 'The matching sell patterns: typically a strong open that fails back below yesterday’s close, low or open.',
  },
  'td-ma-1': {
    plain:
      'A short moving average that appears only after a strong burst in one direction, and then acts as a trailing support or resistance line while it is drawn.',
    buy: 'The average of lows switches on after an upside burst (trend support), or a confirmed close above the active average of highs.',
    sell: 'The average of highs switches on after a downside burst (trend resistance), or a confirmed close below the active average of lows.',
  },
  'td-ma-2': {
    plain: 'A fast (3-bar) and a slow (34-bar) moving average on price. While the fast one is above the slow one the trend is up.',
    buy: 'The fast average crosses above the slow one.',
    sell: 'The fast average crosses below the slow one.',
  },
  'td-trend-factor': {
    plain:
      'Draws levels in fixed 5.56% steps above and below a recent swing price. Moves often pause at these steps, especially at 11.1% and 22.2%.',
    buy: 'Price holding at a step below the pivot (especially −11.1% or −22.2%) and turning up, or reclaiming a step it had lost.',
    sell: 'Price stalling at a step above the pivot (especially +11.1% or +22.2%), or falling back through a step it had gained.',
  },
  'td-rebo': {
    plain:
      'Breakout levels set at fixed fractions of yesterday’s range above and below today’s open. The 23.6% level is a low-risk entry area; 61.8% is where a move often tires.',
    buy: 'A close beyond the top level, best when the prior close was up (the bias favours the upside).',
    sell: 'A close beyond the bottom level, best when the prior close was down.',
  },

  // ── Meridian composites ──────────────────────────────────────────────────
  'meridian-confluence': {
    plain:
      'One 0–100 score that adds up how many exhaustion clues agree: Sequential and Combo progress, DeMarker, REI, closeness to TDST and the higher timeframe. Hover the line for the breakdown.',
    buy: 'The buy score crosses above its threshold: several studies agree a decline is stretched. In the research its edge was smaller than a 13 on its own, so use it as context.',
    sell: 'The sell score crosses above its threshold: several studies agree a rally is stretched.',
  },
  'meridian-consensus': {
    plain:
      'Runs four versions of the Sequential and Combo rules side by side and shows where they agree. More agreement means the signal does not depend on one rule choice.',
    buy: 'Enough variants finish a buy 13 within a few bars of each other.',
    sell: 'Enough variants finish a sell 13 within a few bars of each other.',
  },
  'meridian-zone': {
    plain:
      'Shows WHERE a move is most likely to stall: the price band where the most support levels cluster below price (buy zone) and resistance levels above it (sell zone). A map, not a forecast.',
    buy: 'Price trades down into the buy zone. That is context, not an entry: wait for a trigger such as a bullish price flip or a qualified break of a supply line (Lines study).',
    sell: 'Price trades up into the sell zone. Wait for a trigger such as a bearish price flip or a qualified demand-line break (Lines study).',
  },
  'meridian-window': {
    plain:
      'Shows WHEN a 9 or 13 could complete: the earliest possible bar and an estimate at the count’s own pace, drawn as marks past the last bar. The tick on each mark is where price must be on that day for it to trigger (a hollow dot means at least that far).',
    buy: 'A buy 13 window is near: a possible end of the decline is a few bars away, so start watching for the 13 and a trigger.',
    sell: 'A sell 13 window is near: a possible end of the rally is a few bars away, so consider protecting gains.',
  },
  'meridian-cone': {
    plain:
      'Shows the range of what happened next after past bars that looked like today (same count phase, cloud position and DeMarker zone), scaled to today’s volatility. The dashed line is the typical outcome; the bands hold half and four in five of the cases.',
    buy: 'The cone leans up (similar bars closed higher clearly more often than usual), or price closes above the 80% band drawn at the last lean.',
    sell: 'The cone leans down, or price closes below the 80% band drawn at the last lean.',
  },
  'news-events': {
    plain:
      'Marks big company, industry or market-wide news, but only where price actually reacted and the short-term trend flipped nearby. It explains why a turn happened.',
    buy: 'A marker below the bar: the news came with a bullish price flip, so the market took it well.',
    sell: 'A marker above the bar: the news came with a bearish price flip, so the market took it badly.',
  },

  // ── Cycles ───────────────────────────────────────────────────────────────
  cycles: {
    plain:
      'Finds the strongest repeating rhythms in price (for example a 40-bar cycle) and adds them into one wave, projected ahead. Peaks and troughs in that wave are when turns are due, not guaranteed.',
    buy: 'The composite wave makes a projected low: a cycle low is due around here. Look for price to confirm with a turn of its own.',
    sell: 'The composite wave makes a projected high: a cycle high is due around here.',
  },
  'cycle-composite': {
    plain:
      'Fits cycle lengths you choose to the price history and draws their combined wave forward. It is a fit in hindsight: check the out-of-sample test before trusting it.',
    buy: 'A trough in the projected wave, if the out-of-sample test shows the fit has projected well before.',
    sell: 'A peak in the projected wave, with the same check.',
  },
  seasonal: {
    plain:
      'The average path this symbol has taken through the calendar year, built from its past years. It shows which weeks have tended to be strong or weak.',
    buy: 'The week the seasonal path usually bottoms: historically a stronger stretch tends to follow.',
    sell: 'The week the seasonal path usually peaks: historically a weaker stretch tends to follow.',
  },
  decennial: {
    plain:
      'Average yearly return grouped by the last digit of the year (years ending in 0, 1, 2…), shown beside this year so far. A long-range backdrop, not a timing tool.',
    buy: 'This year’s digit has historically been a strong year, and this year is tracking it.',
    sell: 'This year’s digit has historically been a weak year, and this year is tracking it.',
  },

  // ── Ichimoku ─────────────────────────────────────────────────────────────
  ichimoku: {
    plain:
      'A full trend picture in one study. The cloud is the key: price above it is an uptrend, below it a downtrend, inside it undecided. The fast and slow lines show momentum, and the lagging line confirms.',
    buy: 'A close above the cloud, the fast line crossing above the slow line (strongest above the cloud), the future cloud turning bullish, or the lagging line crossing above past price.',
    sell: 'A close below the cloud, the fast line crossing below the slow line (strongest below the cloud), the future cloud turning bearish, or the lagging line crossing below past price.',
  },

  // ── Standard library ─────────────────────────────────────────────────────
  sma: MA('A plain average'),
  ema: MA('An average that weights recent prices more'),
  wma: MA('A weighted average that favours recent prices'),
  hma: MA('A fast, smooth average with little lag'),
  dema: MA('A double-smoothed fast average'),
  tema: MA('A triple-smoothed fast average'),
  vwap: {
    plain:
      'The average price paid today, weighted by volume. Big traders use it as a fair-value line: above it buyers are in control, below it sellers are.',
    buy: 'A close back above VWAP, or a pullback that holds at VWAP in an uptrend. Price at a lower band is stretched to the downside.',
    sell: 'A close below VWAP, or a bounce that fails at VWAP in a downtrend. Price at an upper band is stretched to the upside.',
  },
  bollinger: {
    plain:
      'A band around a moving average that widens when price is volatile and narrows when it is quiet. Price near the bands is stretched; a tight squeeze often comes before a big move.',
    buy: 'A close back inside the bands after closing below the lower band: the selloff overshot and is snapping back.',
    sell: 'A close back inside after closing above the upper band. In a strong trend, though, price can ride a band for a long time.',
  },
  keltner: {
    plain: 'A channel around a moving average set by average bar size. It shows the normal range for price to move in.',
    buy: 'A close above the upper channel starts or confirms an uptrend; in a range, a dip to the lower channel is a buy area.',
    sell: 'A close below the lower channel starts or confirms a downtrend; in a range, a rally to the upper channel is a sell area.',
  },
  donchian: {
    plain: 'The highest high and lowest low of the last N bars. It is the classic breakout channel.',
    buy: 'A new N-bar high: price breaks out above the channel.',
    sell: 'A new N-bar low: price breaks down below the channel.',
  },
  atr: {
    plain:
      'How big a typical bar is, including gaps. It has no direction; it tells you how volatile the market is, so you can size positions and place stops.',
    buy: 'No buy signal of its own. Falling ATR in a quiet base often comes before a breakout; use a multiple of ATR below entry as a stop.',
    sell: 'No sell signal of its own. A spike in ATR during a selloff shows panic; use a multiple of ATR above a short entry as a stop.',
  },
  supertrend: {
    plain: 'A trailing stop line that sits under price in an uptrend and over it in a downtrend, and flips sides when price crosses it.',
    buy: 'The line flips below price: the trend has turned up.',
    sell: 'The line flips above price: the trend has turned down.',
  },
  psar: {
    plain: 'Dots that trail price and speed up as the trend goes on. When price touches the dots they jump to the other side.',
    buy: 'The dots flip below price: the trend has turned up.',
    sell: 'The dots flip above price: the trend has turned down.',
  },
  adx: {
    plain:
      'ADX measures how strong the trend is, not its direction. +DI and −DI show which side is winning. A rising ADX above about 20–25 means a real trend is in force.',
    buy: '+DI crosses above −DI, ideally with ADX rising: buyers are taking control of a trend.',
    sell: '−DI crosses above +DI, ideally with ADX rising: sellers are taking control.',
  },
  rsi: {
    plain:
      'A 0–100 gauge of recent gains versus losses. Above 70 is overbought (up a lot, quickly); below 30 is oversold. In strong trends it can stay there a long time.',
    buy: 'RSI climbs back above 30 after being oversold, or price makes a lower low while RSI makes a higher low (bullish divergence).',
    sell: 'RSI falls back below 70 after being overbought, or price makes a higher high while RSI makes a lower high (bearish divergence).',
  },
  stochastic: {
    plain:
      'Shows where today’s close sits within the recent high-low range (0–100). Near the top means closing strong; near the bottom, closing weak.',
    buy: '%K crosses above %D while both are in the oversold zone (below 20).',
    sell: '%K crosses below %D while both are in the overbought zone (above 80).',
  },
  'stoch-rsi': {
    plain: 'A Stochastic applied to RSI. It is very fast and sensitive, so it suits short-term timing.',
    buy: '%K crosses above %D below 20.',
    sell: '%K crosses below %D above 80.',
  },
  macd: {
    plain:
      'The gap between a fast and a slow moving average. Above zero, short-term momentum is stronger than the long-term trend. The histogram shows whether that momentum is growing or fading.',
    buy: 'The MACD line crosses above its signal line, or above zero. Shrinking negative histogram bars warn a buy cross is coming.',
    sell: 'The MACD line crosses below its signal line, or below zero. Shrinking positive histogram bars warn a sell cross is coming.',
  },
  cci: {
    plain:
      'How far price is from its average, in units of its normal wobble. Above +100 is unusually high; below −100 unusually low.',
    buy: 'CCI rises back above −100 after an oversold dip, or pushes above +100 at the start of a new uptrend.',
    sell: 'CCI falls back below +100 after an overbought spike, or drops below −100 at the start of a new downtrend.',
  },
  'williams-r': {
    plain: 'Where the close sits relative to the recent high, from 0 (at the high) to −100 (at the low).',
    buy: 'It rises back above −80 after being oversold.',
    sell: 'It falls back below −20 after being overbought.',
  },
  roc: {
    plain: 'The percent change in price over the last N bars. Above zero price is higher than N bars ago; the slope shows speed.',
    buy: 'ROC crosses above zero, or turns up from a deep negative reading.',
    sell: 'ROC crosses below zero, or turns down from a high positive reading.',
  },
  mfi: {
    plain: 'Like RSI but weighted by volume (0–100), so it shows whether money is flowing in or out. Above 80 overbought, below 20 oversold.',
    buy: 'MFI rises back above 20, or diverges upward while price makes a new low.',
    sell: 'MFI falls back below 80, or diverges downward while price makes a new high.',
  },
  obv: {
    plain: 'A running total of volume: added on up days, subtracted on down days. It shows whether volume is backing the price move.',
    buy: 'OBV makes a new high before price does, or rises while price is flat: buyers are quietly accumulating.',
    sell: 'OBV makes a new low before price does, or falls while price is flat: sellers are distributing.',
  },
  cmf: {
    plain: 'Whether recent bars closed near their highs on heavy volume (buying, above zero) or near their lows (selling, below zero).',
    buy: 'CMF crosses above zero and stays there.',
    sell: 'CMF crosses below zero and stays there.',
  },
  'ad-line': {
    plain: 'A running total of volume weighted by where each bar closed in its range. Rising means accumulation, falling means distribution.',
    buy: 'The line rises while price falls or stalls (bullish divergence).',
    sell: 'The line falls while price rises or stalls (bearish divergence).',
  },
  volume: {
    plain: 'How much traded each bar, green on up bars and red on down bars, with an average line. Heavy volume shows conviction behind a move.',
    buy: 'A volume spike on an up bar from a low or a breakout: strong buying. A spike on a capitulation low can also mark a bottom.',
    sell: 'A volume spike on a down bar, or a breakdown on heavy volume: strong selling. A huge spike at a top can mark a blow-off.',
  },
  'volume-profile-session': {
    plain:
      'How much traded at each price in the session. The point of control (most-traded price) and value area act as magnets and as support or resistance.',
    buy: 'Price holds above the point of control or the top of the value area, or rejects the bottom of the value area and turns up.',
    sell: 'Price falls back below the point of control or the bottom of the value area, or rejects the top of it and turns down.',
  },
  'spot-cvd': {
    plain:
      'Who is in a hurry on the spot market. Each bar adds the coins bought with market buy orders and subtracts the coins sold with market sell orders. A rising line means buyers are paying up; a falling line means sellers are hitting bids. Spot buying is real demand, not leverage.',
    buy: 'Price makes a new low but the spot CVD holds above its own low (selling is drying up), or spot CVD climbs while price stalls (absorption under the market).',
    sell: 'Price makes a new high but the spot CVD stays below its own high: the rally is not backed by spot buyers.',
  },
  'perp-cvd': {
    plain:
      'The same buyer-versus-seller tally on crypto perpetual futures, where most leverage lives. Compare it with Spot CVD: a move driven by perps alone, with spot not joining, is more likely to reverse.',
    buy: 'Price makes a new low but the perp CVD does not (shorts are no longer pressing), especially while spot CVD is rising.',
    sell: 'Price makes a new high but the perp CVD does not, or perp CVD surges while spot CVD falls: leveraged longs chasing without spot demand.',
  },
  'funding-rate': {
    plain:
      'What crypto futures traders pay each other to stay long or short. Very positive means longs are crowded; very negative means shorts are crowded. Crowded trades tend to unwind.',
    buy: 'Funding is extremely negative (shorts crowded): a squeeze higher becomes more likely.',
    sell: 'Funding is extremely positive (longs crowded): a flush lower becomes more likely.',
  },
  'open-interest': {
    plain: 'How much money is tied up in crypto futures positions. Rising means new leverage is coming in; falling means positions are closing.',
    buy: 'Price rises with open interest rising (new money backing the move), or open interest drops sharply after a selloff (forced selling is done).',
    sell: 'Price falls with open interest rising (new shorts pressing), or price rises while open interest falls (the rally is only shorts covering).',
  },
  'long-short-ratio': {
    plain: 'How many crypto accounts are long versus short. Above 1 more accounts are long. The crowd is often wrong at extremes.',
    buy: 'An unusually low ratio (most accounts short): contrarian buy context.',
    sell: 'An unusually high ratio (most accounts long): contrarian sell context.',
  },
  'short-interest': {
    plain:
      'How many shares are sold short, as days of normal volume it would take to buy them back. High days-to-cover means a big short book that could fuel a squeeze.',
    buy: 'Shares short drop sharply (bears giving up), or high days-to-cover while price starts rising (squeeze fuel).',
    sell: 'Shares short rise sharply: more traders are betting on a fall.',
  },
  valuation: {
    plain:
      'What the market pays for the company, from its SEC filings: P/E (price ÷ last twelve months of earnings per share), earnings yield, market cap, price/sales or price/book. US stocks only.',
    buy: 'Valuation near the low end of its own history (below its long average) while exhaustion studies point up: cheap and turning.',
    sell: 'Valuation stretched far above its own average while exhaustion studies point down: expensive and tiring.',
  },
  'pivot-points': {
    plain: 'Support and resistance levels worked out from the prior period’s high, low and close. P is the centre; R levels sit above, S levels below.',
    buy: 'Price holds above P, or bounces off S1 or S2. A close above R1 is a breakout.',
    sell: 'Price stays below P, or fails at R1 or R2. A close below S1 is a breakdown.',
  },
  zigzag: {
    plain: 'Joins the swing highs and lows that reversed by at least a set percentage, filtering out the noise so you can see the trend’s structure.',
    buy: 'A confirmed swing low that is higher than the last one: higher lows build an uptrend.',
    sell: 'A confirmed swing high that is lower than the last one: lower highs build a downtrend.',
  },
  'elliott-wave': {
    plain:
      'Counts the market’s swings as Elliott waves at up to three sizes at once: big waves I to V (then A-B-C), each split into medium waves (1) to (5), each split again into small waves i to v. Waves that go with the trend split into five, corrections into three (a-b-c). Dotted lines are Fibonacci targets for the wave still forming; the dashed line is where that count would be proven wrong.',
    buy: 'In an up count: wave 2 or 4 holding at its usual retracement (50–61.8% for 2, about 38% for 4) above its invalidation line, so wave 3 or 5 can start; or a down count finishing wave 5 or C near its targets.',
    sell: 'In an up count: wave 5 or C reaching its targets (the advance may be complete), or price closing past the invalidation line. In a down count: wave 2 or 4 failing at its retracement.',
  },
  linreg: {
    plain: 'The best straight line through recent closes, with bands around it. The slope shows the trend; the bands show how far price usually strays.',
    buy: 'Price at the lower band while the line slopes up: a pullback in an uptrend.',
    sell: 'Price at the upper band while the line slopes down: a bounce in a downtrend.',
  },
  'relative-strength': {
    plain: 'This symbol’s price divided by a benchmark (like SPY). Rising means it is beating the market; falling means it is lagging.',
    buy: 'The line makes a 52-bar high: the symbol is a market leader.',
    sell: 'The line makes a 52-bar low: the symbol is a laggard.',
  },
  correlation: {
    plain: 'How closely this symbol moves with another, from +1 (in lockstep) through 0 (unrelated) to −1 (opposite).',
    buy: 'No buy signal of its own. Use it to see whether a signal in the other market is likely to carry over to this one.',
    sell: 'No sell signal of its own. A correlation breaking down can warn that a usual relationship has changed.',
  },
  hv: {
    plain: 'How much price has been swinging, as an annual percentage. It has no direction; it shows whether the market is calm or wild.',
    buy: 'No buy signal of its own. Very low volatility often comes before a big move, in either direction.',
    sell: 'No sell signal of its own. A spike in volatility during a decline shows fear; extreme spikes often come near the end of a selloff.',
  },
};
