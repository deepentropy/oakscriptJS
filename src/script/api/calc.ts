/**
 * @fileoverview The documented type of the `calc` namespace of the script API (plain-English calculations).
 * @module script/api/calc
 */

import type { Series } from '../../runtime/series.js';

/**
 * Plain-English names for the most used calculations, beside the `ta.*` functions: averages, crosses, comparisons,
 * changes, highs and lows. Each function takes Series or numbers and computes a whole Series in one call, so call it
 * at the top level of the script, before any `eachBar()` loop (inside a loop it throws). A condition comes back as a
 * Series of 1 (true) and 0 (false). A length or a number of bars is a whole number, 1 or more.
 */
export interface CalcNamespace {
  /**
   * Moving average of the last `length` values, of the kind you choose. Use it to smooth a price or any Series.
   * `NaN` on the first bars, until the window is full.
   * @param source - Values to average: a Series such as `close`, or a number.
   * @param length - Number of bars in the window: a whole number, 1 or more.
   * @param kind - 'simple', 'exponential', 'weighted', 'smoothed' (the average of `ta.rsi`), 'hull' or
   *   'volume-weighted' (weighted by `volume`). Another text throws. Default: 'simple'.
   * @returns Series of the averages.
   * @example
   * ```js
   * const fast = calc.average(close, 9, 'exponential');
   * plot(fast, "Fast average");
   * ```
   */
  average(source: Series | number, length: number, kind?: string): Series;

  /**
   * Tests whether `a` crosses above `b`: 1 on the bar where `a` goes from at or below `b` to above it, else 0.
   * Use it for buy signals such as a fast average crossing a slow one.
   * @param a - The line that crosses: a Series or a number.
   * @param b - The line it crosses: a Series or a level.
   * @returns Series of 1 on the crossing bars, 0 elsewhere.
   * @example
   * ```js
   * const up = calc.crossesAbove(calc.average(close, 9), calc.average(close, 21));
   * plotshape(up, "Up", { style: shape.triangleup, location: location.belowbar });
   * ```
   */
  crossesAbove(a: Series | number, b: Series | number): Series;

  /**
   * Tests whether `a` crosses below `b`: 1 on the bar where `a` goes from at or above `b` to below it, else 0.
   * @param a - The line that crosses: a Series or a number.
   * @param b - The line it crosses: a Series or a level.
   * @returns Series of 1 on the crossing bars, 0 elsewhere.
   * @example
   * ```js
   * const down = calc.crossesBelow(ta.rsi(close, 14), 70);
   * plotshape(down, "Down", { style: shape.triangledown, location: location.abovebar });
   * ```
   */
  crossesBelow(a: Series | number, b: Series | number): Series;

  /**
   * Tests whether `a` and `b` cross, in either direction: 1 on the bar where they swap sides, else 0.
   * @param a - The first line: a Series or a number.
   * @param b - The second line: a Series or a number.
   * @returns Series of 1 on the crossing bars, 0 elsewhere.
   * @example
   * ```js
   * const crossed = calc.crosses(close, calc.average(close, 50));
   * bgcolor(color.when(crossed, color.new(color.yellow, 80)));
   * ```
   */
  crosses(a: Series | number, b: Series | number): Series;

  /**
   * Tests whether `a` is above `b` on each bar. Values closer than 1e-10 count as equal; a NaN on either side
   * gives 0.
   * @param a - The value tested: a Series or a number.
   * @param b - The value it is compared with: a Series or a number.
   * @returns Series of 1 where `a` is above `b`, 0 elsewhere.
   * @example
   * ```js
   * const uptrend = calc.above(close, calc.average(close, 200));
   * ```
   */
  above(a: Series | number, b: Series | number): Series;

  /**
   * Tests whether `a` is below `b` on each bar. Values closer than 1e-10 count as equal; a NaN on either side
   * gives 0.
   * @param a - The value tested: a Series or a number.
   * @param b - The value it is compared with: a Series or a number.
   * @returns Series of 1 where `a` is below `b`, 0 elsewhere.
   * @example
   * ```js
   * const oversold = calc.below(ta.rsi(close, 14), 30);
   * ```
   */
  below(a: Series | number, b: Series | number): Series;

  /**
   * Tests whether `value` is between two limits on each bar, both limits included. A NaN gives 0.
   * @param value - The value tested: a Series or a number.
   * @param lowLimit - The lower limit: a Series or a number.
   * @param highLimit - The upper limit: a Series or a number.
   * @returns Series of 1 where `lowLimit <= value <= highLimit`, 0 elsewhere.
   * @example
   * ```js
   * const neutral = calc.between(ta.rsi(close, 14), 40, 60);
   * ```
   */
  between(value: Series | number, lowLimit: Series | number, highLimit: Series | number): Series;

  /**
   * The value from `bars` bars before, on each bar (`calc.previous(close)` is the previous close). The first bars,
   * which have no earlier bar, get `NaN`.
   * @param source - A Series or a number.
   * @param bars - How many bars back: a whole number, 1 or more. Default: 1.
   * @returns Series of the earlier values.
   * @example
   * ```js
   * const gapUp = calc.above(open, calc.previous(high));
   * ```
   */
  previous(source: Series | number, bars?: number): Series;

  /**
   * The difference between the value and the value `bars` bars before (`close - close 1 bar ago`). `NaN` on the
   * first bars.
   * @param source - A Series or a number.
   * @param bars - How many bars back: a whole number, 1 or more. Default: 1.
   * @returns Series of the differences, in the units of the source.
   * @example
   * ```js
   * plot(calc.change(close, 5), "5-bar change", { style: plot.style_histogram });
   * ```
   */
  change(source: Series | number, bars?: number): Series;

  /**
   * The change in percent since `bars` bars before: `(value - earlier) / earlier * 100`. `NaN` on the first bars;
   * an earlier value of 0 gives an infinite or `NaN` result.
   * @param source - A Series or a number.
   * @param bars - How many bars back: a whole number, 1 or more. Default: 1.
   * @returns Series of the changes in percent (5 means +5 %).
   * @example
   * ```js
   * const roc = calc.percentChange(close, 10);
   * plot(roc, "10-bar change %");
   * ```
   */
  percentChange(source: Series | number, bars?: number): Series;

  /**
   * The highest value of the last `length` bars, the current bar included.
   * @param source - A Series such as `high`, or a number.
   * @param length - Number of bars in the window: a whole number, 1 or more.
   * @returns Series of the highest values.
   * @example
   * ```js
   * plot(calc.highest(high, 20), "20-bar high");
   * ```
   */
  highest(source: Series | number, length: number): Series;

  /**
   * The lowest value of the last `length` bars, the current bar included.
   * @param source - A Series such as `low`, or a number.
   * @param length - Number of bars in the window: a whole number, 1 or more.
   * @returns Series of the lowest values.
   * @example
   * ```js
   * plot(calc.lowest(low, 20), "20-bar low");
   * ```
   */
  lowest(source: Series | number, length: number): Series;

  /**
   * Tests whether the value rose on each of the last `bars` bars (each bar above the one before it).
   * @param source - A Series or a number.
   * @param bars - How many rises in a row: a whole number, 1 or more. Default: 1.
   * @returns Series of 1 where the value rose on each of those bars, 0 elsewhere.
   * @example
   * ```js
   * const climbing = calc.isRising(calc.average(close, 20), 3);
   * ```
   */
  isRising(source: Series | number, bars?: number): Series;

  /**
   * Tests whether the value fell on each of the last `bars` bars (each bar below the one before it).
   * @param source - A Series or a number.
   * @param bars - How many falls in a row: a whole number, 1 or more. Default: 1.
   * @returns Series of 1 where the value fell on each of those bars, 0 elsewhere.
   * @example
   * ```js
   * const sliding = calc.isFalling(close, 3);
   * ```
   */
  isFalling(source: Series | number, bars?: number): Series;

  /**
   * Standard deviation of the last `length` values (dividing by `length`): how far the values spread around their
   * mean. `NaN` until the window is full.
   * @param source - A Series or a number.
   * @param length - Number of bars in the window: a whole number, 1 or more.
   * @returns Series of the deviations, in the units of the source.
   * @example
   * ```js
   * const spread = calc.standardDeviation(close, 20);
   * plot(calc.average(close, 20).add(spread.mul(2)), "Upper band");
   * ```
   */
  standardDeviation(source: Series | number, length: number): Series;

  /**
   * Picks one of two values on each bar: `whenTrue` where the condition holds, `whenFalse` elsewhere. A condition
   * holds when it is not 0 and not NaN.
   * @param condition - The condition: a Series of 1 / 0, or a number.
   * @param whenTrue - Value used where the condition holds: a Series or a number.
   * @param whenFalse - Value used elsewhere: a Series or a number.
   * @returns Series of the picked values.
   * @example
   * ```js
   * const body = calc.ifElse(calc.above(close, open), close.sub(open), 0);
   * plot(body, "Up body");
   * ```
   */
  ifElse(condition: Series | number, whenTrue: Series | number, whenFalse: Series | number): Series;

  /**
   * Tests whether every condition holds on each bar (a logical "and"). A condition holds when it is not 0 and not
   * NaN. Give at least one condition.
   * @param conditions - The conditions: Series of 1 / 0, or numbers.
   * @returns Series of 1 where all of them hold, 0 elsewhere.
   * @example
   * ```js
   * const buy = calc.all(calc.above(close, open), calc.below(ta.rsi(close, 14), 40));
   * ```
   */
  all(...conditions: Array<Series | number>): Series;

  /**
   * Tests whether at least one condition holds on each bar (a logical "or"). A condition holds when it is not 0 and
   * not NaN. Give at least one condition.
   * @param conditions - The conditions: Series of 1 / 0, or numbers.
   * @returns Series of 1 where one of them holds, 0 elsewhere.
   * @example
   * ```js
   * const extreme = calc.any(calc.above(ta.rsi(close, 14), 70), calc.below(ta.rsi(close, 14), 30));
   * ```
   */
  any(...conditions: Array<Series | number>): Series;
}
