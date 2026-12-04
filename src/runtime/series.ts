/**
 * @fileoverview Simplified Series class for lazy time-series computation
 * Represents a time-series of values with lazy evaluation
 * @module runtime/series
 */

import * as compare from '../compare/index.js';
import type { Bar } from '../types/index.js';

/**
 * Function that computes a value for each bar
 */
export type SeriesExtractor = (bar: Bar, index: number, data: Bar[]) => number;

/**
 * Host-side: an array of bars with a version number that grows on every change, so the Series made on it know when
 * their cached values are stale. Scripts do not use it: their Series are made on the chart's bars.
 *
 * @example
 * ```typescript
 * const barData = new BarData(bars);
 * const close = Series.fromBars(barData, 'close');
 * const values1 = close.toArray(); // Computes and caches
 * 
 * barData.push(newBar); // Increments version
 * const values2 = close.toArray(); // Detects stale cache, recomputes
 * ```
 */
export class BarData {
  private _bars: Bar[];
  private _version: number = 0;

  /**
   * Create a new BarData wrapper
   * @param bars - Initial bar data (defaults to empty array)
   */
  constructor(bars: Bar[] = []) {
    this._bars = bars;
  }

  /**
   * Get the current version number
   * Version increments whenever data is mutated
   */
  get version(): number {
    return this._version;
  }

  /**
   * Get the underlying bar array
   * Note: Direct mutations to this array will NOT increment version
   * Use the provided mutation methods instead
   */
  get bars(): Bar[] {
    return this._bars;
  }

  /**
   * Get the number of bars
   */
  get length(): number {
    return this._bars.length;
  }

  /**
   * Add a new bar to the end
   * @param bar - Bar to add
   */
  push(bar: Bar): void {
    this._bars.push(bar);
    this._version++;
  }

  /**
   * Remove and return the last bar
   * @returns The removed bar, or undefined if empty
   */
  pop(): Bar | undefined {
    const bar = this._bars.pop();
    if (bar !== undefined) {
      this._version++;
    }
    return bar;
  }

  /**
   * Replace a bar at a specific index
   * @param index - Index to update
   * @param bar - New bar data
   */
  set(index: number, bar: Bar): void {
    if (index >= 0 && index < this._bars.length) {
      this._bars[index] = bar;
      this._version++;
    }
  }

  /**
   * Update the last bar (useful for real-time/streaming updates)
   * @param bar - New bar data
   */
  updateLast(bar: Bar): void {
    if (this._bars.length > 0) {
      this._bars[this._bars.length - 1] = bar;
      this._version++;
    }
  }

  /**
   * Replace all bars with new data
   * @param bars - New bar array
   */
  setAll(bars: Bar[]): void {
    this._bars = bars;
    this._version++;
  }

  /**
   * Manually increment version (for advanced use cases)
   * Call this after direct mutations to the bars array
   */
  invalidate(): void {
    this._version++;
  }

  /**
   * Get a bar at a specific index
   * @param index - Bar index
   * @returns Bar at that index, or undefined
   */
  at(index: number): Bar | undefined {
    return this._bars[index];
  }

  /**
   * Create a BarData from an existing Bar array
   * @param bars - Bar array
   * @returns New BarData instance
   */
  static from(bars: Bar[]): BarData {
    return new BarData(bars);
  }
}

/** Largest history reference of a script series (PineScript max_bars_back limit). */
export const MAX_BARS_BACK = 5000;

/** PineScript's runtime error RE10008 text. */
export function historyError(bar: number, barsBack: number): string {
  return (
    `Error on bar ${bar}: The script attempts to reference historical data that is too far from the current bar ` +
    `(${barsBack} bars back). The history-referencing length for the expression must be a value between 0 and ${MAX_BARS_BACK}.`
  );
}

/**
 * Hooks of an incremental script run (#196, set by the script runtime during a run only): a Series created by the
 * script gets a slot, and toArray() reuses the values of the previous run up to the first bar that changed.
 * @internal
 */
export interface SeriesRunHooks {
  created(series: Series): void;
  /** The values of the previous run (indexes below `from` are kept; the array is reused), or null to compute every bar */
  prefix(series: Series, bars: readonly Bar[]): { values: number[]; from: number } | null;
  computed(series: Series, values: number[]): void;
}

let runHooks: SeriesRunHooks | null = null;

/** @internal */
export function setSeriesRunHooks(hooks: SeriesRunHooks | null): void {
  runHooks = hooks;
}

/**
 * A series: one number per bar, oldest bar first, NaN where the value is missing (na). `close`, `open`, `high`,
 * `low`, `volume`, the `ta.*` results and `input.source()` are Series.
 *
 * JavaScript operators do not work on a Series (`close - open` throws): use its methods, which work on all the bars
 * at once and return a new Series. The other operand can be a Series or a plain number. Comparisons and logic give
 * a Series of 1 (true) and 0 (false). Inside `eachBar()`, read the number of the current bar with `c.get(series)`.
 * Values are computed when first read, then kept.
 *
 * @example
 * ```js
 * const body = close.sub(open);
 * const up = close.gt(open);
 * plot(up.iff(body, body.neg()), "Body size");
 * ```
 */
export class Series {
  private extractor: SeriesExtractor;
  private dataSource: BarData;
  private cached: number[] | null = null;
  private cachedVersion: number = -1;

  /**
   * True for the built-in price series (`open`, `high`, `low`, `close`, `volume`, `hl2`...): their history covers
   * every bar, so `offset()` may reach further than 5000 bars back.
   */
  fullHistory = false;

  /**
   * Makes a Series that computes its value on each bar with a function. Scripts rarely need it: Series come from the
   * builtins, `ta.*` and the Series methods.
   * @param data - The bars the series is aligned to (an array of bars, or a {@link BarData}).
   * @param extractor - Gives the value of bar `index`: `(bar, index, bars) => number`; NaN for na.
   * @example
   * ```js
   * const range = new Series(close.bars, (bar) => bar.high - bar.low);
   * ```
   */
  constructor(data: Bar[] | BarData, extractor: SeriesExtractor) {
    // Support both Bar[] and BarData for backward compatibility
    this.dataSource = data instanceof BarData ? data : new BarData(data);
    this.extractor = extractor;
    runHooks?.created(this);
  }

  /** The bars this series is aligned to (`{ time, open, high, low, close, volume }`, oldest first). */
  get bars(): Bar[] {
    return this.dataSource.bars;
  }

  /** The {@link BarData} holding the bars this series is aligned to. */
  get barData(): BarData {
    return this.dataSource;
  }

  // ============================================
  // Static Factory Methods
  // ============================================

  /**
   * Makes the Series of one field of the bars (the price series). In a script, use the globals `open`, `high`, `low`,
   * `close`, `volume` instead.
   * @param bars - The bars (an array of bars, or a {@link BarData}).
   * @param field - `'open'`, `'high'`, `'low'`, `'close'` or `'volume'`.
   * @returns A Series of that field; NaN where a bar does not have it.
   * @example
   * ```js
   * const myClose = Series.fromBars(close.bars, "close");
   * ```
   */
  static fromBars(bars: Bar[] | BarData, field: 'open' | 'high' | 'low' | 'close' | 'volume'): Series {
    const series = new Series(bars, (bar) => bar[field] ?? NaN);
    series.fullHistory = true;
    return series;
  }

  /**
   * Makes a Series with the same value on every bar. The Series methods also take plain numbers, so a script seldom
   * needs it.
   * @param bars - The bars to align to (an array of bars, or a {@link BarData}).
   * @param value - The value of every bar (NaN for na).
   * @returns A Series of `value`.
   * @example
   * ```js
   * const level = Series.constant(close.bars, 50);
   * ```
   */
  static constant(bars: Bar[] | BarData, value: number): Series {
    return new Series(bars, () => value);
  }

  /**
   * Makes a Series from an array with one value per bar, oldest first. In a script, `seriesOf(values)` does the same
   * on the chart bars.
   * @param bars - The bars the values belong to (an array of bars, or a {@link BarData}).
   * @param values - One number per bar, oldest first; a missing value reads as NaN.
   * @returns A Series of the values.
   * @throws When read on other bars with a different length than `values` (e.g. a series computed on the
   *   chart bars and read inside a `request.security` expression, which runs on the other timeframe's bars).
   * @example
   * ```js
   * const doubled = Series.fromArray(close.bars, close.toArray().map((v) => v * 2));
   * ```
   */
  static fromArray(bars: Bar[] | BarData, values: number[]): Series {
    const origin = bars instanceof BarData ? bars.bars : bars;
    return new Series(bars, (_bar, i, data) => {
      if (data !== origin && data.length !== values.length) {
        throw new Error(
          `Series values were computed on other bars (${values.length} values, ${data.length} bars). ` +
            'Inside request.security(), compute the series inside the expression, e.g. () => ta.ema(close, 10).'
        );
      }
      return values[i] ?? NaN;
    });
  }

  // ============================================
  // Arithmetic Operations
  // ============================================

  /**
   * Adds a Series or a number to this series, bar by bar (the `+` of two values). NaN on either side gives NaN.
   * @param other - Series or number to add.
   * @returns A Series of the sums.
   * @example
   * ```js
   * const mid = high.add(low).div(2);
   * ```
   */
  add(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a + b;
    });
  }

  /**
   * Subtracts a Series or a number from this series, bar by bar (the `-` of two values). NaN on either side gives NaN.
   * @param other - Series or number to subtract.
   * @returns A Series of the differences.
   * @example
   * ```js
   * const body = close.sub(open);
   * ```
   */
  sub(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a - b;
    });
  }

  /**
   * Multiplies this series by a Series or a number, bar by bar (the `*` of two values). NaN on either side gives NaN.
   * @param other - Series or number to multiply by.
   * @returns A Series of the products.
   * @example
   * ```js
   * const upper = ta.sma(close, 20).mul(1.02);
   * ```
   */
  mul(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a * b;
    });
  }

  /**
   * Raises this series to a power, bar by bar (`math.pow` on a series). NaN on either side gives NaN; a negative base
   * with a fractional exponent gives NaN.
   * @param exponent - Series or number exponent.
   * @returns A Series of `this ** exponent`.
   * @example
   * ```js
   * const squared = close.sub(ta.sma(close, 20)).pow(2);
   * ```
   */
  pow(exponent: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof exponent === 'number' ? exponent : exponent.extractor(bar, i, data);
      return Math.pow(a, b);
    });
  }

  /**
   * Divides this series by a Series or a number, bar by bar (the `/` of two values). A division by 0 gives
   * +/-Infinity (which `na()` treats as na), 0 / 0 and NaN on either side give NaN.
   * @param other - Series or number to divide by.
   * @returns A Series of the quotients.
   * @example
   * ```js
   * const range = high.sub(low);
   * const ratio = range.gt(0).iff(close.sub(open).div(range), 0);
   * ```
   */
  div(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a / b; // PineScript: x / 0 is +/-Infinity (na() is true for it), 0 / 0 is na
    });
  }

  /**
   * Remainder of the division of this series by a Series or a number, bar by bar (the `%` of two values). The
   * remainder has the sign of this series; a divisor of 0 and NaN on either side give NaN.
   * @param other - Series or number to divide by.
   * @returns A Series of the remainders.
   * @example
   * ```js
   * const everyFifth = bar_index.mod(5).eq(0);
   * ```
   */
  mod(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return b !== 0 ? a % b : NaN;
    });
  }

  /**
   * Changes the sign of every value (the unary `-`). NaN stays NaN.
   * @returns A Series of the opposite values.
   * @example
   * ```js
   * const drop = close.sub(close.offset(1)).neg();
   * ```
   */
  neg(): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      return -this.extractor(bar, i, data);
    });
  }

  // ============================================
  // Comparison Operations (PineScript operators: tolerance 1e-10, false with na; see src/compare)
  // ============================================

  /**
   * Tests whether this series is above a Series or a number, bar by bar (`a > b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const up = close.gt(open);
   * ```
   */
  gt(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.gt(a, b) ? 1 : 0;
    });
  }

  /**
   * Tests whether this series is above or equal to a Series or a number, bar by bar (`a >= b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const atOrAbove = close.gte(ta.sma(close, 50));
   * ```
   */
  gte(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.ge(a, b) ? 1 : 0;
    });
  }

  /**
   * Tests whether this series is below a Series or a number, bar by bar (`a < b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const oversold = ta.rsi(close, 14).lt(30);
   * ```
   */
  lt(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.lt(a, b) ? 1 : 0;
    });
  }

  /**
   * Tests whether this series is below or equal to a Series or a number, bar by bar (`a <= b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const atOrBelow = low.lte(ta.lowest(low, 20).offset(1));
   * ```
   */
  lte(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.le(a, b) ? 1 : 0;
    });
  }

  /**
   * Tests whether this series equals a Series or a number, bar by bar (`a == b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const doji = close.eq(open);
   * ```
   */
  eq(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.eq(a, b) ? 1 : 0;
    });
  }

  /**
   * Tests whether this series differs from a Series or a number, bar by bar (`a != b`).
   * Values closer than 1e-10 count as equal, and a NaN on either side gives 0 (false), never NaN.
   * @param other - Series or number to compare with.
   * @returns A Series of 1 where it is true, 0 where it is false.
   * @example
   * ```js
   * const moved = close.neq(close.offset(1));
   * ```
   */
  neq(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return compare.ne(a, b) ? 1 : 0;
    });
  }

  // ============================================
  // Logical Operations (for boolean series)
  // ============================================

  /**
   * Logical "and" of two conditions, bar by bar. A value is true when it is not 0 and not NaN.
   * @param other - The other condition: a Series or a number.
   * @returns A Series of 1 where both are true, 0 elsewhere.
   * @example
   * ```js
   * const strongUp = close.gt(open).and(volume.gt(ta.sma(volume, 20)));
   * ```
   */
  and(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a && b ? 1 : 0;
    });
  }

  /**
   * Logical "or" of two conditions, bar by bar. A value is true when it is not 0 and not NaN.
   * @param other - The other condition: a Series or a number.
   * @returns A Series of 1 where at least one is true, 0 elsewhere.
   * @example
   * ```js
   * const extreme = ta.rsi(close, 14).gt(70).or(ta.rsi(close, 14).lt(30));
   * ```
   */
  or(other: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      const b = typeof other === 'number' ? other : other.extractor(bar, i, data);
      return a || b ? 1 : 0;
    });
  }

  /**
   * Logical "not" of a condition, bar by bar: true (not 0, not NaN) becomes 0, and 0 or NaN becomes 1.
   * @returns A Series of 1 where this series is false, 0 where it is true.
   * @example
   * ```js
   * const notUp = close.gt(open).not();
   * ```
   */
  not(): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const a = this.extractor(bar, i, data);
      return !a ? 1 : 0;
    });
  }

  // ============================================
  // Conditional Selection
  // ============================================

  /**
   * Picks one of two values on each bar, with this series as the condition (the `cond ? x : y` of a series). The
   * condition is true when it is not 0 and not NaN; 0 and NaN pick `falseValue`.
   * @param trueValue - Series or number used where the condition is true.
   * @param falseValue - Series or number used where the condition is false.
   * @returns A Series of the picked values.
   * @example
   * ```js
   * const range = high.sub(low);
   * const ratio = range.gt(0).iff(close.sub(open).div(range), 0);
   * plot(ratio, "Body / range");
   * ```
   */
  iff(trueValue: Series | number, falseValue: Series | number): Series {
    return new Series(this.dataSource, (bar, i, data) => {
      const condition = this.extractor(bar, i, data);
      // Truthy: nonzero and not NaN
      const isTruthy = condition !== 0 && !Number.isNaN(condition);

      if (isTruthy) {
        return typeof trueValue === 'number' ? trueValue : trueValue.extractor(bar, i, data);
      } else {
        return typeof falseValue === 'number' ? falseValue : falseValue.extractor(bar, i, data);
      }
    });
  }

  // ============================================
  // Offset/History
  // ============================================

  /**
   * Shifts the series back in time: on each bar, the value `offset` bars earlier (`close.offset(1)` is the previous
   * close). The first `offset` bars, which have no earlier bar, get NaN.
   * @param offset - Number of bars back: 0 (the series itself) or more, a whole number. A series computed by the
   *   script can look back at most 5000 bars; the price series (`close`, `high`...) any number.
   * @returns A Series of the earlier values.
   * @throws RangeError when `offset` is negative (it would read a future bar); an error past 5000 bars.
   * @example
   * ```js
   * const change = close.sub(close.offset(1));
   * const higherHigh = high.gt(high.offset(1));
   * ```
   */
  offset(offset: number): Series {
    if (offset < 0) throw new RangeError(`Series.offset(${offset}): the offset cannot be negative (it would read a future bar).`);
    if (!Number.isInteger(offset)) throw new RangeError(`Series.offset(${offset}): the offset is a whole number of bars.`);
    // PineScript runtime error RE10008: a script series keeps at most 5000 bars of history
    if (offset > MAX_BARS_BACK && !this.fullHistory) throw new Error(historyError(0, Math.floor(offset)));
    return new Series(this.dataSource, (_bar, i, data) => {
      const targetIndex = i - offset;
      if (targetIndex < 0 || targetIndex >= data.length) {
        return NaN;
      }
      return this.extractor(data[targetIndex]!, targetIndex, data);
    });
  }

  // ============================================
  // Computation & Access
  // ============================================

  /**
   * Gives the values of all the bars as a plain array, oldest bar first (NaN for na). The values are computed on the
   * first read and kept until the bars change; the array is shared, so copy it before changing it.
   * @returns One number per bar, oldest first.
   * @example
   * ```js
   * const values = ta.sma(close, 20).toArray();
   * const shifted = seriesOf(values.map((v) => v * 1.01));
   * ```
   */
  toArray(): number[] {
    // Check if cache is valid by comparing versions
    if (this.cached !== null && this.cachedVersion === this.dataSource.version) {
      return this.cached;
    }

    // Recompute and update cache
    const bars = this.dataSource.bars;
    const prefix = runHooks?.prefix(this, bars) ?? null;
    if (prefix) {
      // the run's own array of the previous run: its first values are kept, the newest computed in place
      const n = bars.length;
      const values = prefix.values;
      const from = Math.min(prefix.from, n);
      values.length = n;
      for (let i = from; i < n; i++) values[i] = this.extractor(bars[i]!, i, bars);
      this.cached = values;
    } else {
      this.cached = bars.map((bar, i) => this.extractor(bar, i, bars));
    }
    this.cachedVersion = this.dataSource.version;
    runHooks?.computed(this, this.cached);
    return this.cached;
  }

  /**
   * Computes the values now and returns a Series that stores them, without links to the series it was built from.
   * Use it on a long chain of methods to compute it once and free the steps in between.
   * @returns A Series of the same values, stored.
   * @example
   * ```js
   * const spread = high.sub(low).div(close).mul(100).materialize();
   * ```
   */
  materialize(): Series {
    const values = this.toArray();
    // Create a copy of values to ensure no shared references
    const valuesCopy = [...values];
    return Series.fromArray(this.dataSource, valuesCopy);
  }

  /**
   * Invalidate cache (when data changes)
   * 
   * Note: With BarData versioning, manual invalidation is rarely needed.
   * The cache is automatically invalidated when the underlying BarData changes.
   * This method is kept for backward compatibility and advanced use cases.
   * 
   * @internal
   */
  _invalidate(): void {
    this.cached = null;
    this.cachedVersion = -1;
  }

  /**
   * Compute all values (alias for toArray)
   * @returns Array of computed values
   * @internal
   */
  _compute(): number[] {
    return this.toArray();
  }

  /**
   * Reads the value of one bar by its position: 0 is the oldest bar, `bar_index` counts the same way. This is not
   * the "bars back" of `offset()`: inside a bar loop, read the current bar with `c.get(series)` and earlier bars with
   * `c.get(series, k)`.
   * @param index - Bar position, 0 for the oldest bar.
   * @returns The value of that bar; NaN when there is no such bar.
   * @example
   * ```js
   * const firstClose = close.get(0);
   * ```
   */
  get(index: number): number {
    const values = this.toArray();
    return values[index] ?? NaN;
  }

  /**
   * Reads the value of the newest bar.
   * @returns The value of the last bar; NaN when there are no bars.
   * @example
   * ```js
   * const lastRsi = ta.rsi(close, 14).last();
   * ```
   */
  last(): number {
    const values = this.toArray();
    return values[values.length - 1] ?? NaN;
  }

  /**
   * Gives the number of bars of the series (a method, not a property).
   * @returns The number of bars.
   * @example
   * ```js
   * const bars = close.length();
   * ```
   */
  length(): number {
    return this.dataSource.length;
  }

  /**
   * A Series holds the values of all the bars, so JavaScript operators cannot use it: without this guard
   * `close - open` is NaN, `close > open` false and `` `${rsi}` `` "[object Object]", with no error. The
   * conversion throws instead, with the Series method or bar-loop read to use.
   */
  [Symbol.toPrimitive](hint: 'number' | 'string' | 'default'): never {
    if (hint === 'string') {
      throw new TypeError(
        'A Series is not a text: read the value of one bar inside eachBar(), e.g. str.tostring(c.get(rsi)), ' +
          'or pass the Series itself to plot() / plotshape().'
      );
    }
    throw new TypeError(
      'JavaScript operators (+ - * / % ** < > <= >= ==) do not work on a Series: use its methods, ' +
        'a.add(b) a.sub(b) a.mul(b) a.div(b) a.mod(b) a.pow(b) a.neg(), a.gt(b) a.gte(b) a.lt(b) a.lte(b) a.eq(b) a.neq(b), ' +
        'a.and(b) a.or(b) a.not(), cond.iff(x, y), a.offset(1) for a[1]; or read numbers inside eachBar() with c.get(a).'
    );
  }

  /**
   * Gives the values as `{ time, value }` points for a chart line, oldest first, leaving out the NaN bars.
   * @returns The points; `time` is the bar time, in the unit of the bars.
   * @example
   * ```js
   * const points = ta.sma(close, 20).toTimeValuePairs();
   * ```
   */
  toTimeValuePairs(): Array<{ time: any; value: number }> {
    const values = this.toArray();
    const bars = this.dataSource.bars;
    return bars.map((bar, i) => ({
      time: bar.time,
      value: values[i]!
    })).filter(point => !Number.isNaN(point.value));
  }
}
