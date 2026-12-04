/**
 * @fileoverview The documented type of the `ta` namespace of the script API (technical analysis).
 * @module script/api/ta
 */

import type { Series } from '../../runtime/series.js';

/**
 * Technical analysis functions and values of the script API: moving averages, oscillators, bands, crosses,
 * pivots and volume indicators.
 *
 * Each function computes a whole Series (one value per bar) in one call, so call it at the top level of the
 * script, before any `eachBar()` loop, and read the value of a bar with `c.get(series)` inside the loop. Missing
 * values (`na`) are `NaN`. Conditions come back as Series of 1 (true) and 0 (false).
 */
export interface TaNamespace {
  // ── Moving averages ────────────────────────────────────────────────────────

  /**
   * Simple moving average: the mean of the last `length` values. Use it to smooth a price or any Series.
   * Missing values are skipped (the window holds the last `length` valid values); `NaN` until `length` values exist.
   * @param source - Series to average, e.g. `close`.
   * @param length - Number of values in the window (a fraction is truncated). A Series gives one length per bar.
   * @returns Series of the averages.
   * @example
   * ```js
   * const ma = ta.sma(close, 20);
   * plot(ma, "SMA 20", { color: color.blue });
   * ```
   */
  sma(source: Series, length: number | Series): Series;

  /**
   * Exponential moving average with the smoothing factor `2 / (length + 1)`: recent values weigh more than in
   * `ta.sma`. The first value is the simple average of the first `length` valid values; `NaN` before it, and on a
   * bar whose source is missing.
   * @param source - Series to average.
   * @param length - Number of bars of the average (at least 1).
   * @returns Series of the averages.
   * @example
   * ```js
   * const fast = ta.ema(close, 12);
   * plot(fast, "Fast EMA");
   * ```
   */
  ema(source: Series, length: number): Series;

  /**
   * Running moving average (Wilder's smoothing) with the smoothing factor `1 / length`, the average used by
   * `ta.rsi` and `ta.atr`. Starts with the simple average of the first `length` valid values; `NaN` before it.
   * @param source - Series to average.
   * @param length - Number of bars of the average (at least 1).
   * @returns Series of the averages.
   * @example
   * ```js
   * const avgRange = ta.rma(high.sub(low), 14);
   * plot(avgRange, "Average range");
   * ```
   */
  rma(source: Series, length: number): Series;

  /**
   * Weighted moving average: the newest value has the weight `length`, the one before `length - 1`, and so on
   * down to 1. `NaN` on a bar whose source is missing and until `length` valid values exist.
   * @param source - Series to average.
   * @param length - Number of values in the window (at least 1). A Series gives one length per bar.
   * @returns Series of the averages.
   * @example
   * ```js
   * const wma = ta.wma(close, 10);
   * plot(wma, "WMA 10");
   * ```
   */
  wma(source: Series, length: number | Series): Series;

  /**
   * Hull moving average: a weighted average of `2 * wma(source, length / 2) - wma(source, length)` over
   * `sqrt(length)` bars, smooth with little lag.
   * @param source - Series to average.
   * @param length - Number of bars (at least 1).
   * @returns Series of the averages.
   * @example
   * ```js
   * const hull = ta.hma(close, 21);
   * plot(hull, "HMA");
   * ```
   */
  hma(source: Series, length: number): Series;

  /**
   * Arnaud Legoux moving average: a moving average whose weights follow a bell curve placed toward the newest
   * values, smooth with little lag. `NaN` on the first `length - 1` bars and when the window holds a missing value.
   * @param source - Series to average.
   * @param length - Number of bars in the window. Default: 9.
   * @param offset - Where the peak of the weights sits, from 0 (oldest bar) to 1 (newest bar). Default: 0.85.
   * @param sigma - Width of the bell curve: a higher value gives flatter weights. Default: 6.
   * @param floor - When true, the peak position `offset * (length - 1)` is rounded down to a whole bar.
   *   Default: false.
   * @returns Series of the averages.
   * @example
   * ```js
   * const alma = ta.alma(close, 9, 0.85, 6);
   * plot(alma, "ALMA");
   * ```
   */
  alma(source: Series, length?: number, offset?: number, sigma?: number, floor?: boolean): Series;

  /**
   * Symmetrically weighted moving average over 4 bars with the weights 1, 2, 2, 1 (newest to oldest).
   * `NaN` on the first 3 bars and when one of the 4 values is missing.
   * @param source - Series to average.
   * @returns Series of the averages.
   * @example
   * ```js
   * plot(ta.swma(close), "SWMA");
   * ```
   */
  swma(source: Series): Series;

  /**
   * Volume-weighted moving average: `sma(source * volume, length) / sma(volume, length)`, so bars with more
   * volume weigh more. Uses the chart volume unless a third argument gives another one.
   * @param source - Series to average.
   * @param length - Number of bars (at least 1).
   * @param vol - Volume Series to weigh with. Default: the chart `volume`.
   * @returns Series of the averages (`NaN` where the summed volume is 0).
   * @example
   * ```js
   * const vwma = ta.vwma(close, 20);
   * plot(vwma, "VWMA");
   * ```
   */
  vwma(source: Series, length: number, vol?: Series): Series;

  /**
   * Volume-weighted average price with the chart volume, restarted on each anchor bar. Without an anchor it
   * restarts on each new trading day (on daily, weekly and monthly charts every bar starts again).
   * @param source - Price Series to average, usually `hlc3`.
   * @param anchor - Series that is non-zero on the bars where the sums restart, e.g.
   *   `timeframe.change("W")`. Default: a new trading day.
   * @returns Series of the average price since the last anchor.
   * @example
   * ```js
   * const vwap = ta.vwap(hlc3);
   * plot(vwap, "VWAP", { color: color.orange });
   * ```
   */
  vwap(source: Series, anchor?: Series): Series;
  /**
   * Volume-weighted average price with bands at a multiple of the volume-weighted standard deviation.
   * @param source - Price Series to average, usually `hlc3`.
   * @param anchor - Series that is non-zero on the bars where the sums restart, or `undefined` for a new trading
   *   day.
   * @param stdev_mult - Distance of the bands from the average, in standard deviations.
   * @returns Tuple `[vwap, upper, lower]` of Series.
   * @example
   * ```js
   * const [vwap, upper, lower] = ta.vwap(hlc3, undefined, 2);
   * plot(upper, "Upper");
   * plot(lower, "Lower");
   * ```
   */
  vwap(source: Series, anchor: Series | undefined, stdev_mult: number): [Series, Series, Series];

  /**
   * Volume-weighted average price with bands, with an explicit volume. Same as `ta.vwap(source, anchor,
   * stdev_mult)` with another volume Series; without an anchor the sums never restart.
   * @param source - Price Series to average.
   * @param volume - Volume Series to weigh with.
   * @param anchor - Series that is non-zero on the bars where the sums restart, or `undefined` for no restart.
   * @param stdev_mult - Distance of the bands from the average, in standard deviations.
   * @returns Tuple `[vwap, upper, lower]` of Series.
   * @example
   * ```js
   * const [vwap, upper, lower] = ta.vwapBands(hlc3, volume, timeframe.change("D"), 1);
   * plot(vwap, "VWAP");
   * ```
   */
  vwapBands(
    source: Series,
    volume: Series,
    anchor: Series | undefined,
    stdev_mult: number
  ): [Series, Series, Series];

  // ── Oscillators and momentum ───────────────────────────────────────────────

  /**
   * Relative strength index, from 0 to 100: the share of the average gains in the average gains and losses
   * over `length` bars (Wilder's smoothing). Above 70 is often read as overbought, below 30 as oversold.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars of the averages (at least 1).
   * @returns Series of values from 0 to 100.
   * @example
   * ```js
   * const rsi = ta.rsi(close, 14);
   * plot(rsi, "RSI");
   * hline(70, "Overbought");
   * ```
   */
  rsi(source: Series, length: number): Series;
  /**
   * Relative strength index from two averages you computed yourself: `100 - 100 / (1 + up / down)`; 100 when
   * `down` is 0, 0 when `up` is 0.
   * @param up - Average of the upward changes.
   * @param down - Average of the downward changes.
   * @returns Series of values from 0 to 100.
   * @example
   * ```js
   * const up = ta.rma(ta.change(close).mul(close.gt(close.offset(1))), 14);
   * const down = ta.rma(ta.change(close).neg().mul(close.lt(close.offset(1))), 14);
   * plot(ta.rsi(up, down), "RSI");
   * ```
   */
  rsi(up: Series, down: Series): Series;

  /**
   * Moving average convergence divergence: the gap between a fast and a slow exponential average, its own
   * average (the signal line) and the difference of the two (the histogram).
   * @param source - Series to measure, e.g. `close`.
   * @param fastLength - Length of the fast exponential average, e.g. 12.
   * @param slowLength - Length of the slow exponential average, e.g. 26.
   * @param signalLength - Length of the exponential average of the MACD line, e.g. 9.
   * @returns Tuple `[macdLine, signalLine, histogram]` of Series.
   * @example
   * ```js
   * const [macdLine, signalLine, hist] = ta.macd(close, 12, 26, 9);
   * plot(hist, "Histogram", { style: plot.style_columns });
   * plot(macdLine, "MACD");
   * ```
   */
  macd(
    source: Series,
    fastLength: number,
    slowLength: number,
    signalLength: number
  ): [Series, Series, Series];

  /**
   * Stochastic %K, from 0 to 100: where `source` sits in the range between the lowest `low` and the highest
   * `high` of the last `length` bars. Smooth it with `ta.sma` for the %D line. A bar where it cannot be computed
   * keeps the previous value.
   * @param source - Series to place in the range, usually `close`.
   * @param highSource - Series of highs, usually `high`.
   * @param lowSource - Series of lows, usually `low`.
   * @param length - Number of bars of the range (at least 1).
   * @returns Series of values from 0 to 100.
   * @example
   * ```js
   * const k = ta.sma(ta.stoch(close, high, low, 14), 3);
   * plot(k, "%K");
   * plot(ta.sma(k, 3), "%D");
   * ```
   */
  stoch(source: Series, highSource: Series, lowSource: Series, length: number): Series;

  /**
   * Commodity channel index: `(source - sma) / (0.015 * mean deviation)` over `length` bars. Readings above
   * +100 or below -100 mark strong moves. A flat window keeps the previous value.
   * @param source - Series to measure, usually `hlc3`.
   * @param length - Number of bars (at least 1).
   * @returns Series of index values (unbounded).
   * @example
   * ```js
   * const cci = ta.cci(hlc3, 20);
   * plot(cci, "CCI");
   * ```
   */
  cci(source: Series, length: number): Series;

  /**
   * Money flow index, from 0 to 100: a volume-weighted version of the RSI built from the chart volume. Above 80
   * is often read as overbought, below 20 as oversold.
   * @param source - Price Series, usually `hlc3`.
   * @param length - Number of bars (at least 1).
   * @returns Series of values from 0 to 100.
   * @example
   * ```js
   * const mfi = ta.mfi(hlc3, 14);
   * plot(mfi, "MFI");
   * ```
   */
  mfi(source: Series, length: number): Series;

  /**
   * Williams %R, from -100 to 0: where the close sits in the high-low range of the last `length` bars
   * (0 = at the highest high, -100 = at the lowest low). Uses the chart high, low and close.
   * @param length - Number of bars (at least 1). Default: 14.
   * @returns Series of values from -100 to 0 (`NaN` when the range is 0).
   * @example
   * ```js
   * const wpr = ta.wpr(14);
   * plot(wpr, "%R");
   * ```
   */
  wpr(length?: number): Series;

  /**
   * True strength index, from -1 to 1: the bar-to-bar change smoothed twice with exponential averages, divided
   * by the change size smoothed the same way. Not multiplied by 100.
   * @param source - Series to measure, e.g. `close`.
   * @param shortLength - Length of the second (short) smoothing.
   * @param longLength - Length of the first (long) smoothing.
   * @returns Series of values from -1 to 1 (`NaN` when the source does not move).
   * @example
   * ```js
   * const tsi = ta.tsi(close, 13, 25);
   * plot(tsi, "TSI");
   * ```
   */
  tsi(source: Series, shortLength: number, longLength: number): Series;

  /**
   * Chande momentum oscillator, from -100 to 100: `100 * (sum of gains - sum of losses) / (sum of gains + sum
   * of losses)` over the last `length` bars.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars (at least 1).
   * @returns Series of values from -100 to 100 (`NaN` when every change in the window is 0).
   * @example
   * ```js
   * const cmo = ta.cmo(close, 9);
   * plot(cmo, "CMO");
   * ```
   */
  cmo(source: Series, length: number): Series;

  /**
   * Center of gravity oscillator: `-sum(source[i] * (i + 1)) / sum(source)` over the last `length` bars
   * (`i` = 0 for the newest bar). Turns tend to show early.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars (at least 1). Default: 10.
   * @returns Series of oscillator values (`NaN` when the window holds a missing value).
   * @example
   * ```js
   * const cog = ta.cog(close, 10);
   * plot(cog, "COG");
   * ```
   */
  cog(source: Series, length?: number): Series;

  /**
   * Rank correlation index, from -100 to 100: how steadily the source rose (+100) or fell (-100) over the
   * last `length` bars, from the rank order of the values. The first value is on bar `length`.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars (at least 1).
   * @returns Series of values from -100 to 100.
   * @example
   * ```js
   * const rci = ta.rci(close, 9);
   * plot(rci, "RCI");
   * ```
   */
  rci(source: Series, length: number): Series;

  /**
   * Momentum: `source - source[length]`, the change over `length` bars. `NaN` on the first `length` bars.
   * @param source - Series to measure.
   * @param length - Number of bars back (at least 1).
   * @returns Series of differences.
   * @example
   * ```js
   * const mom = ta.mom(close, 10);
   * plot(mom, "Momentum");
   * ```
   */
  mom(source: Series, length: number): Series;

  /**
   * Rate of change in percent: `100 * (source - source[length]) / source[length]`. `NaN` on the first `length`
   * bars.
   * @param source - Series to measure.
   * @param length - Number of bars back (at least 1).
   * @returns Series of percentages (5 means +5%).
   * @example
   * ```js
   * const roc = ta.roc(close, 9);
   * plot(roc, "ROC");
   * ```
   */
  roc(source: Series, length: number): Series;

  /**
   * Change over `length` bars: `source - source[length]`. With the default length, the difference from the
   * previous bar. `NaN` on the first `length` bars.
   * @param source - Series to measure.
   * @param length - Number of bars back (at least 1). Default: 1.
   * @returns Series of differences.
   * @example
   * ```js
   * const diff = ta.change(close);
   * plot(diff, "Change", { style: plot.style_histogram });
   * ```
   */
  change(source: Series, length?: number): Series;

  // ── Volatility and bands ───────────────────────────────────────────────────

  /**
   * True range of each bar: the largest of `high - low`, `|high - previous close|` and `|low - previous close|`.
   * Uses the chart high, low and close.
   * @param handleNa - What to return when the previous close is missing (the first bar): true gives
   *   `high - low`, false gives `NaN`. Default: false.
   * @returns Series of true ranges, in price units.
   * @example
   * ```js
   * const range = ta.tr(true);
   * plot(range, "True range");
   * ```
   */
  tr(handleNa?: boolean): Series;

  /**
   * Average true range: the running moving average (`ta.rma`) of the true range over `length` bars, a measure
   * of volatility in price units. Uses the chart high, low and close.
   * @param length - Number of bars (at least 1).
   * @returns Series of average ranges.
   * @example
   * ```js
   * const atr = ta.atr(14);
   * plot(close.sub(atr.mul(2)), "Stop");
   * ```
   */
  atr(length: number): Series;

  /**
   * Bollinger Bands: a simple moving average with bands `mult` standard deviations above and below it.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars of the average and the deviation.
   * @param mult - Distance of the bands, in standard deviations, e.g. 2.
   * @returns Tuple `[middle, upper, lower]` of Series.
   * @example
   * ```js
   * const [middle, upper, lower] = ta.bb(close, 20, 2);
   * fill(plot(upper, "Upper"), plot(lower, "Lower"), { color: color.new(color.blue, 90) });
   * ```
   */
  bb(source: Series, length: number, mult: number): [Series, Series, Series];

  /**
   * Bollinger Bands width in percent of the middle band: `100 * (upper - lower) / middle`. Low values mark
   * quiet markets.
   * @param source - Series to measure, e.g. `close`.
   * @param length - Number of bars of the average and the deviation.
   * @param mult - Distance of the bands, in standard deviations.
   * @returns Series of widths in percent (`NaN` when the middle band is 0).
   * @example
   * ```js
   * const width = ta.bbw(close, 20, 2);
   * plot(width, "BB width");
   * ```
   */
  bbw(source: Series, length: number, mult: number): Series;

  /**
   * Keltner Channels: an exponential average of `source` with bands at `mult` times the exponential average
   * of the true range (or of `high - low`) above and below it. Uses the chart high, low and close.
   * @param source - Series of the middle line, e.g. `close`.
   * @param length - Number of bars of the averages.
   * @param mult - Multiplier of the range for the bands.
   * @param useTrueRange - True: the bands use the true range; false: `high - low`. Default: true.
   * @returns Tuple `[middle, upper, lower]` of Series.
   * @example
   * ```js
   * const [middle, upper, lower] = ta.kc(close, 20, 1.5);
   * plot(upper, "Upper");
   * plot(lower, "Lower");
   * ```
   */
  kc(
    source: Series,
    length: number,
    mult: number,
    useTrueRange?: boolean
  ): [Series, Series, Series];

  /**
   * Keltner Channels width as a ratio of the middle line: `(upper - lower) / middle` (0.05 is a width of 5%).
   * Uses the chart high, low and close.
   * @param source - Series of the middle line, e.g. `close`.
   * @param length - Number of bars of the averages. Default: 20.
   * @param mult - Multiplier of the range for the bands. Default: 2.
   * @param useTrueRange - True: the bands use the true range; false: `high - low`. Default: true.
   * @returns Series of ratios.
   * @example
   * ```js
   * const width = ta.kcw(close, 20, 2);
   * plot(width, "KC width");
   * ```
   */
  kcw(source: Series, length?: number, mult?: number, useTrueRange?: boolean): Series;

  /**
   * Standard deviation over the last `length` values: how far the values spread around their mean. Missing
   * values are skipped; `NaN` until `length` values exist.
   * @param source - Series to measure.
   * @param length - Number of values in the window. A Series gives one length per bar.
   * @param biased - True divides by `length` (whole population); false by `length - 1` (sample). Default: true.
   * @returns Series of deviations, in the units of the source.
   * @example
   * ```js
   * const sd = ta.stdev(close, 20);
   * plot(sd, "Std dev");
   * ```
   */
  stdev(source: Series, length: number | Series, biased?: boolean): Series;

  /**
   * Variance over the last `length` values: the mean of the squared distances to the mean (the square of
   * `ta.stdev`). Missing values are skipped; `NaN` until `length` values exist.
   * @param source - Series to measure.
   * @param length - Number of values in the window. A Series gives one length per bar.
   * @param biased - True divides by `length` (whole population); false by `length - 1` (sample). Default: true.
   * @returns Series of variances.
   * @example
   * ```js
   * const v = ta.variance(close, 20);
   * plot(v, "Variance");
   * ```
   */
  variance(source: Series, length: number | Series, biased?: boolean): Series;

  /**
   * Mean absolute deviation: the average distance of the last `length` values from their simple average.
   * `NaN` when one of these values is missing.
   * @param source - Series to measure.
   * @param length - Number of bars (at least 1).
   * @returns Series of deviations, in the units of the source.
   * @example
   * ```js
   * const md = ta.dev(close, 20);
   * plot(md, "Mean deviation");
   * ```
   */
  dev(source: Series, length: number): Series;

  /**
   * Parabolic SAR (stop and reverse): a trailing level below the price in an up trend and above it in a down
   * trend, which flips when the price crosses it. Uses the chart high, low and close. `NaN` on the first bar.
   * @param start - Starting acceleration factor. Default: 0.02.
   * @param inc - Step added to the acceleration on each new extreme. Default: 0.02.
   * @param max - Largest acceleration factor. Default: 0.2.
   * @returns Series of stop levels, in price units.
   * @example
   * ```js
   * const sar = ta.sar(0.02, 0.02, 0.2);
   * plot(sar, "SAR", { style: plot.style_cross });
   * ```
   */
  sar(start?: number, inc?: number, max?: number): Series;

  /**
   * Supertrend: a trailing line at `factor` average true ranges from the middle of the bar, below the price in an
   * up trend and above it in a down trend. Uses the chart high, low and close.
   * @param factor - Multiplier of the average true range, e.g. 3.
   * @param atrLength - Number of bars of the average true range, e.g. 10.
   * @returns Tuple `[supertrend, direction]`: the line, and the direction (-1 in an up trend, 1 in a down trend).
   * @example
   * ```js
   * const [line, direction] = ta.supertrend(3, 10);
   * plot(line, "Supertrend", { color: color.when(direction.lt(0), color.green, color.red) });
   * ```
   */
  supertrend(factor: number, atrLength: number): [Series, Series];

  /**
   * Directional movement index: the plus and minus directional indicators and the average directional index
   * (trend strength, 0 to 100). Uses the chart high, low and close.
   * @param diLength - Number of bars of the directional indicators, e.g. 14.
   * @param adxSmoothing - Number of bars of the ADX smoothing, e.g. 14.
   * @returns Tuple `[plusDI, minusDI, adx]` of Series.
   * @example
   * ```js
   * const [plusDI, minusDI, adx] = ta.dmi(14, 14);
   * plot(adx, "ADX");
   * ```
   */
  dmi(diLength: number, adxSmoothing: number): [Series, Series, Series];

  /**
   * Ichimoku cloud lines, computed from the chart high, low and close. The two leading spans are already moved
   * `displacement` bars forward (their value on a bar comes from `displacement` bars earlier). The lagging span is
   * the close: draw it `displacement` bars back with `plot(lagging, "Lagging", { offset: -displacement })` (no value
   * of the tuple reads a future bar).
   * @param conversionPeriods - Bars of the conversion line (midpoint of the high-low range), e.g. 9.
   * @param basePeriods - Bars of the base line, e.g. 26.
   * @param laggingSpan2Periods - Bars of the second leading span, e.g. 52.
   * @param displacement - Number of bars the spans are moved, e.g. 26.
   * @returns Tuple `[conversion, base, leadA, leadB, lagging]` of Series.
   * @example
   * ```js
   * const [conversion, base, leadA, leadB, lagging] = ta.ichimoku(9, 26, 52, 26);
   * plot(lagging, "Lagging", { offset: -26 });
   * fill(plot(leadA, "Lead A"), plot(leadB, "Lead B"), { color: color.new(color.teal, 85) });
   * ```
   */
  ichimoku(
    conversionPeriods: number,
    basePeriods: number,
    laggingSpan2Periods: number,
    displacement: number
  ): [Series, Series, Series, Series, Series];

  // ── Crosses and conditions ─────────────────────────────────────────────────

  /**
   * Crossover: 1 on the bar where `a` moves above `b` (it was at or below `b` on the last bar where both had a
   * value), 0 elsewhere.
   * @param a - Series that crosses.
   * @param b - Series or fixed level it crosses.
   * @returns Series of 1 / 0.
   * @example
   * ```js
   * const buy = ta.crossover(ta.ema(close, 9), ta.ema(close, 21));
   * plotshape(buy, "Buy", { style: shape.triangleup, location: location.belowbar });
   * ```
   */
  crossover(a: Series, b: Series | number): Series;

  /**
   * Crossunder: 1 on the bar where `a` moves below `b` (it was at or above `b` on the last bar where both had a
   * value), 0 elsewhere.
   * @param a - Series that crosses.
   * @param b - Series or fixed level it crosses.
   * @returns Series of 1 / 0.
   * @example
   * ```js
   * const exitSignal = ta.crossunder(ta.rsi(close, 14), 70);
   * plotshape(exitSignal, "Exit", { style: shape.xcross, location: location.abovebar });
   * ```
   */
  crossunder(a: Series, b: Series | number): Series;

  /**
   * Cross in either direction: 1 on the bar where `a` moves to the other side of `b` (bars where they are equal
   * do not count as a side), 0 elsewhere.
   * @param a - First Series.
   * @param b - Second Series or a fixed level.
   * @returns Series of 1 / 0.
   * @example
   * ```js
   * const [macdLine, signalLine] = ta.macd(close, 12, 26, 9);
   * bgcolor(color.when(ta.cross(macdLine, signalLine), color.new(color.gray, 85)));
   * ```
   */
  cross(a: Series, b: Series | number): Series;

  /**
   * Rising: 1 when the source went up on each of the last `length` bars, 0 otherwise.
   * @param source - Series to test.
   * @param length - Number of rises in a row needed (at least 1).
   * @returns Series of 1 / 0.
   * @example
   * ```js
   * const up3 = ta.rising(close, 3);
   * bgcolor(color.when(up3, color.new(color.green, 85)));
   * ```
   */
  rising(source: Series, length: number): Series;

  /**
   * Falling: 1 when the source went down on each of the last `length` bars, 0 otherwise.
   * @param source - Series to test.
   * @param length - Number of falls in a row needed (at least 1).
   * @returns Series of 1 / 0.
   * @example
   * ```js
   * const down3 = ta.falling(close, 3);
   * bgcolor(color.when(down3, color.new(color.red, 85)));
   * ```
   */
  falling(source: Series, length: number): Series;

  /**
   * Bars since a condition: 0 on a bar where the condition is true, then 1, 2, 3... until it is true again. `NaN`
   * until the condition was first true.
   * @param condition - Condition Series: true on the bars where it is non-zero and not NaN.
   * @returns Series of bar counts.
   * @example
   * ```js
   * const sinceCross = ta.barssince(ta.crossover(close, ta.sma(close, 50)));
   * plot(sinceCross, "Bars since cross");
   * ```
   */
  barssince(condition: Series): Series;

  /**
   * Value when a condition was true: on each bar, the value `source` had on the bar of the `occurrence`-th most
   * recent bar where the condition was true. `NaN` while there were not enough such bars.
   * @param condition - Condition Series: true on the bars where it is non-zero and not NaN.
   * @param source - Series whose value is taken.
   * @param occurrence - Which true bar, counting back: 0 is the most recent, 1 the one before, and so on.
   * @returns Series of the remembered values.
   * @example
   * ```js
   * const lastCrossLow = ta.valuewhen(ta.crossover(close, ta.sma(close, 20)), low, 0);
   * plot(lastCrossLow, "Low at last cross");
   * ```
   */
  valuewhen(condition: Series, source: Series, occurrence: number): Series;

  // ── Window statistics ──────────────────────────────────────────────────────

  /**
   * Highest value of the last `length` bars of the chart `high`.
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of the highest highs (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const top = ta.highest(20);
   * plot(top, "20-bar high");
   * ```
   */
  highest(length: number): Series;
  /**
   * Highest value of the last `length` values of a Series, e.g. a 20-bar high for a breakout. Missing values are
   * skipped; `NaN` on the first `length - 1` bars.
   * @param source - Series to search.
   * @param length - Number of bars (a fraction is truncated). A Series gives one length per bar.
   * @returns Series of the highest values.
   * @example
   * ```js
   * const top = ta.highest(close, 20);
   * plotshape(close.gte(top), "New high", { location: location.abovebar });
   * ```
   */
  highest(source: Series, length: number | Series): Series;

  /**
   * Lowest value of the last `length` bars of the chart `low`.
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of the lowest lows (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const bottom = ta.lowest(20);
   * plot(bottom, "20-bar low");
   * ```
   */
  lowest(length: number): Series;
  /**
   * Lowest value of the last `length` values of a Series. Missing values are skipped; `NaN` on the first
   * `length - 1` bars.
   * @param source - Series to search.
   * @param length - Number of bars (a fraction is truncated). A Series gives one length per bar.
   * @returns Series of the lowest values.
   * @example
   * ```js
   * const bottom = ta.lowest(close, 20);
   * plot(bottom, "20-bar low of close");
   * ```
   */
  lowest(source: Series, length: number | Series): Series;

  /**
   * Offset to the bar with the highest chart `high` of the last `length` bars: 0 for the current bar, -1 for the
   * bar before, and so on (always 0 or negative).
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of offsets (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const ago = ta.highestbars(20);
   * plot(ago, "Bars since 20-bar high");
   * ```
   */
  highestbars(length: number): Series;
  /**
   * Offset to the bar with the highest value of the last `length` values of a Series: 0 for the current bar,
   * -1 for the bar before, and so on (always 0 or negative; the newest bar wins a tie).
   * @param source - Series to search.
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of offsets (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const ago = ta.highestbars(close, 20);
   * plot(ago, "Offset of highest close");
   * ```
   */
  highestbars(source: Series, length: number | Series): Series;

  /**
   * Offset to the bar with the lowest chart `low` of the last `length` bars: 0 for the current bar, -1 for the
   * bar before, and so on (always 0 or negative).
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of offsets (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const ago = ta.lowestbars(20);
   * plot(ago, "Bars since 20-bar low");
   * ```
   */
  lowestbars(length: number): Series;
  /**
   * Offset to the bar with the lowest value of the last `length` values of a Series: 0 for the current bar,
   * -1 for the bar before, and so on (always 0 or negative; the newest bar wins a tie).
   * @param source - Series to search.
   * @param length - Number of bars. A Series gives one length per bar.
   * @returns Series of offsets (`NaN` on the first `length - 1` bars).
   * @example
   * ```js
   * const ago = ta.lowestbars(close, 20);
   * plot(ago, "Offset of lowest close");
   * ```
   */
  lowestbars(source: Series, length: number | Series): Series;

  /**
   * Range of the last `length` values: highest minus lowest. Missing values are skipped; `NaN` until `length`
   * values exist.
   * @param source - Series to measure.
   * @param length - Number of values (at least 1).
   * @returns Series of ranges, in the units of the source.
   * @example
   * ```js
   * const width = ta.range(close, 20);
   * plot(width, "20-bar range");
   * ```
   */
  range(source: Series, length: number): Series;

  /**
   * All-time highest value: the highest value of the source from the first bar up to each bar. Missing values
   * are skipped.
   * @param source - Series to search.
   * @returns Series of running highest values (`NaN` until the first value).
   * @example
   * ```js
   * plot(ta.max(high), "All-time high");
   * ```
   */
  max(source: Series): Series;

  /**
   * All-time lowest value: the lowest value of the source from the first bar up to each bar. Missing values
   * are skipped.
   * @param source - Series to search.
   * @returns Series of running lowest values (`NaN` until the first value).
   * @example
   * ```js
   * plot(ta.min(low), "All-time low");
   * ```
   */
  min(source: Series): Series;

  /**
   * Median of the last `length` values (the mean of the two middle values for an even length). Missing values
   * are skipped; `NaN` until `length` values exist.
   * @param source - Series to measure.
   * @param length - Number of values (at least 1).
   * @returns Series of medians.
   * @example
   * ```js
   * plot(ta.median(close, 20), "Median");
   * ```
   */
  median(source: Series, length: number): Series;

  /**
   * Mode of the last `length` values: the most frequent value (the smallest one when several are as frequent).
   * Missing values are skipped; `NaN` until `length` values exist.
   * @param source - Series to measure.
   * @param length - Number of values (at least 1).
   * @returns Series of modes.
   * @example
   * ```js
   * plot(ta.mode(close, 20), "Mode");
   * ```
   */
  mode(source: Series, length: number): Series;

  /**
   * Percentile of the last `length` values, interpolated between the two nearest ranks (so the result may not be
   * one of the values). `NaN` on the first `length - 1` bars.
   * @param source - Series to measure.
   * @param length - Number of bars (at least 1).
   * @param percentage - Percentile to return, from 0 to 100 (50 is the median).
   * @returns Series of percentile values.
   * @example
   * ```js
   * const p90 = ta.percentile_linear_interpolation(close, 50, 90);
   * plot(p90, "90th percentile");
   * ```
   */
  percentile_linear_interpolation(source: Series, length: number, percentage: number): Series;

  /**
   * Percentile of the last `length` values by the nearest rank: always one of the values in the window.
   * `NaN` on the first `length - 1` bars.
   * @param source - Series to measure.
   * @param length - Number of bars (at least 1).
   * @param percentage - Percentile to return, from 0 to 100 (100 is the largest value).
   * @returns Series of percentile values.
   * @example
   * ```js
   * const p10 = ta.percentile_nearest_rank(close, 50, 10);
   * plot(p10, "10th percentile");
   * ```
   */
  percentile_nearest_rank(source: Series, length: number, percentage: number): Series;

  /**
   * Percent rank, from 0 to 100: the share of the previous `length` values that are at or below the current
   * value. `NaN` on the first `length` bars.
   * @param source - Series to measure.
   * @param length - Number of previous bars to compare with (at least 1).
   * @returns Series of values from 0 to 100.
   * @example
   * ```js
   * const rank = ta.percentrank(close, 100);
   * plot(rank, "Percent rank");
   * ```
   */
  percentrank(source: Series, length: number): Series;

  /**
   * Correlation coefficient of two Series over the last `length` bars, from -1 (move in opposite directions) to
   * 1 (move together).
   * @param a - First Series.
   * @param b - Second Series.
   * @param length - Number of bars (at least 1).
   * @returns Series of values from -1 to 1 (`NaN` when one Series is flat over the window).
   * @example
   * ```js
   * const corr = ta.correlation(close, volume, 20);
   * plot(corr, "Price / volume correlation");
   * ```
   */
  correlation(a: Series, b: Series, length: number): Series;

  /**
   * Linear regression: the least-squares line through the last `length` values, read on the current bar (or
   * `offset` bars back along the line). `NaN` when the window holds a missing value.
   * @param source - Series to fit.
   * @param length - Number of bars (at least 1).
   * @param offset - Bars back along the line where it is read: 0 is the current bar, a negative value projects
   *   ahead. Default: 0.
   * @returns Series of fitted values.
   * @example
   * ```js
   * const fit = ta.linreg(close, 50);
   * plot(fit, "Regression");
   * ```
   */
  linreg(source: Series, length: number, offset?: number): Series;

  /**
   * Cumulative sum of the source from the first bar. A missing value adds nothing and gives `NaN` on its own
   * bar only.
   * @param source - Series to add up.
   * @returns Series of running totals.
   * @example
   * ```js
   * const totalVolume = ta.cum(volume);
   * plot(totalVolume, "Cumulative volume");
   * ```
   */
  cum(source: Series): Series;

  // ── Pivots and zigzag ──────────────────────────────────────────────────────

  /**
   * Pivot high of the chart `high`: a bar higher than the `rightbars` bars after it and at least as high as the
   * `leftbars` bars before it. The value appears `rightbars` bars after the pivot bar, when it is confirmed;
   * `NaN` on the other bars.
   * @param leftbars - Bars to the left of the pivot.
   * @param rightbars - Bars to the right of the pivot.
   * @returns Series of the pivot high price on the confirming bar, `NaN` elsewhere.
   * @example
   * ```js
   * const ph = ta.pivothigh(5, 5);
   * plot(ph, "Pivot high", { style: plot.style_circles, offset: -5 });
   * ```
   */
  pivothigh(leftbars: number, rightbars: number | Series): Series;
  /**
   * Pivot high of a Series: a value higher than the `rightbars` values after it and at least as high as the
   * `leftbars` values before it. The value appears `rightbars` bars after the pivot bar; `NaN` on the other bars.
   * @param source - Series to search.
   * @param leftbars - Bars to the left of the pivot. A Series gives one length per bar.
   * @param rightbars - Bars to the right of the pivot. A Series gives one length per bar.
   * @returns Series of the pivot value on the confirming bar, `NaN` elsewhere.
   * @example
   * ```js
   * const ph = ta.pivothigh(close, 3, 3);
   * plot(ph, "Pivot high", { style: plot.style_circles, offset: -3 });
   * ```
   */
  pivothigh(source: Series, leftbars: number | Series, rightbars: number | Series): Series;

  /**
   * Pivot low of the chart `low`: a bar lower than the `rightbars` bars after it and at most as low as the
   * `leftbars` bars before it. The value appears `rightbars` bars after the pivot bar, when it is confirmed;
   * `NaN` on the other bars.
   * @param leftbars - Bars to the left of the pivot.
   * @param rightbars - Bars to the right of the pivot.
   * @returns Series of the pivot low price on the confirming bar, `NaN` elsewhere.
   * @example
   * ```js
   * const pl = ta.pivotlow(5, 5);
   * plot(pl, "Pivot low", { style: plot.style_circles, offset: -5 });
   * ```
   */
  pivotlow(leftbars: number, rightbars: number | Series): Series;
  /**
   * Pivot low of a Series: a value lower than the `rightbars` values after it and at most as low as the
   * `leftbars` values before it. The value appears `rightbars` bars after the pivot bar; `NaN` on the other bars.
   * @param source - Series to search.
   * @param leftbars - Bars to the left of the pivot. A Series gives one length per bar.
   * @param rightbars - Bars to the right of the pivot. A Series gives one length per bar.
   * @returns Series of the pivot value on the confirming bar, `NaN` elsewhere.
   * @example
   * ```js
   * const pl = ta.pivotlow(close, 3, 3);
   * plot(pl, "Pivot low", { style: plot.style_circles, offset: -3 });
   * ```
   */
  pivotlow(source: Series, leftbars: number | Series, rightbars: number | Series): Series;

  /**
   * ZigZag of the chart: the turning points of the price that are at least `deviation` percent apart, found on the
   * chart's highs and lows. The last point may move as new bars come in.
   * @param deviation - Smallest move between two points, in percent. Default: 5.
   * @param depth - Bars at the start used to find the first point. Default: 10.
   * @param backstep - Bars a new high or low must beat, and bars a point must wait before it is confirmed.
   *   Default: 3.
   * @returns Tuple `[price, direction, isPivot]` of Series: the point price on point bars (`NaN` elsewhere), the
   *   direction (1 up, -1 down, 0 before the first point) and 1 / 0 on point bars.
   * @example
   * ```js
   * const [points, direction, isPivot] = ta.zigzag(5, 10, 3);
   * plot(points, "ZigZag", { style: plot.style_circles });
   * ```
   */
  zigzag(deviation?: number, depth?: number, backstep?: number): [Series, Series, Series];

  // ── Volume values of the chart (read them, do not call them) ───────────────

  /**
   * On-balance volume of the chart: a running total that adds the volume on up closes and subtracts it on down
   * closes. A Series, not a function: read it as `ta.obv`.
   * @example
   * ```js
   * plot(ta.obv, "OBV");
   * ```
   */
  readonly obv: Series;

  /**
   * Price-volume trend of the chart: a running total of the close change in fraction of the previous close
   * times the volume. A Series, not a function.
   * @example
   * ```js
   * plot(ta.pvt, "PVT");
   * ```
   */
  readonly pvt: Series;

  /**
   * Accumulation / distribution of the chart: a running total of
   * `((close - low) - (high - close)) / (high - low) * volume`. Bars with `high == low` add nothing. A Series,
   * not a function.
   * @example
   * ```js
   * plot(ta.accdist, "Accumulation / distribution");
   * ```
   */
  readonly accdist: Series;

  /**
   * Negative volume index of the chart: starts at 1 and follows the close change only on bars where the volume
   * falls. A Series, not a function.
   * @example
   * ```js
   * plot(ta.nvi, "NVI");
   * ```
   */
  readonly nvi: Series;

  /**
   * Positive volume index of the chart: starts at 1 and follows the close change only on bars where the volume
   * rises. A Series, not a function.
   * @example
   * ```js
   * plot(ta.pvi, "PVI");
   * ```
   */
  readonly pvi: Series;

  /**
   * Intraday intensity index of the chart: `(2 * close - high - low) / (high - low) * volume` on each bar
   * (`NaN` where `high == low`). A Series, not a function.
   * @example
   * ```js
   * plot(ta.iii, "III", { style: plot.style_histogram });
   * ```
   */
  readonly iii: Series;

  /**
   * Williams accumulation / distribution of the chart: a running total of the close move beyond the previous
   * close (against the low on up closes, the high on down closes). A Series, not a function.
   * @example
   * ```js
   * plot(ta.wad, "WAD");
   * ```
   */
  readonly wad: Series;

  /**
   * Williams variable accumulation / distribution of the chart: `(close - open) / (high - low) * volume` on each
   * bar (`NaN` where `high == low`). A Series, not a function.
   * @example
   * ```js
   * plot(ta.wvad, "WVAD", { style: plot.style_histogram });
   * ```
   */
  readonly wvad: Series;
}
