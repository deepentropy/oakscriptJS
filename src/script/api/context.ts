/**
 * @fileoverview The documented types of the chart and symbol context namespaces of the script API: `timeframe`,
 * `syminfo`, `barstate`, `session`, `barmerge`, `ticker`, `dividends`, `splits`, `earnings`, `request` and `chart`.
 * @module script/api/context
 */

import type { Series } from '../../runtime/series.js';
import type { ChartPoint } from '../../types/index.js';
import type { TimeframeInfo } from '../../timeframe/index.js';
import type {
  EventRequestArgs,
  SecurityArgs,
  SecurityLowerTfArgs,
  SecurityValue,
  SeedArgs,
} from '../index.js';

// ── timeframe ────────────────────────────────────────────────────────────────

/**
 * The timeframe of the chart and timeframe string helpers.
 *
 * A timeframe string is a multiplier and a unit letter: no letter for minutes (`"1"`, `"15"`, `"60"`, `"240"`), `"S"`
 * seconds, `"D"` days, `"W"` weeks, `"M"` months, `"T"` ticks. Without a multiplier 1 is used (`"D"` is `"1D"`).
 * The chart values come from the app; inside a `request.security` expression they describe the requested timeframe.
 */
export interface TimeframeNamespace {
  /**
   * Number of seconds in a timeframe. A month counts 2,628,003 seconds (365 / 12 days); a tick timeframe gives
   * `NaN`. Without an argument, or with `""`, the chart timeframe.
   * @param tf - Timeframe string, e.g. `"60"`, `"1D"`, `"W"`, `"30S"`. Default: the chart timeframe.
   * @returns The number of seconds. Throws for a string that is not a timeframe (`"1H"`).
   * @example
   * ```js
   * const barMinutes = timeframe.in_seconds() / 60;
   * const dayLength = Math.max(1, Math.round(1440 / barMinutes));
   * plot(ta.sma(close, dayLength), "One-day average");
   * ```
   */
  in_seconds(tf?: string): number;

  /**
   * The timeframe string of a number of seconds. When no timeframe lasts exactly that long, the next longer one is
   * returned (`45` gives `"1"`); when several do, the larger unit wins (`604800` gives `"1W"`). From 365 days the
   * result is `"12M"`.
   * @param seconds - Duration in seconds.
   * @returns A timeframe string such as `"60"`, `"1D"` or `"1W"`.
   * @example
   * ```js
   * const higher = timeframe.from_seconds(timeframe.in_seconds() * 4);
   * const higherClose = request.security("", higher, () => close);
   * plot(higherClose, "Close x4");
   * ```
   */
  from_seconds(seconds: number): string;

  /**
   * Describes any timeframe string with the same fields as the chart values (`period`, `multiplier`, `isintraday`,
   * `isdaily`...). Use it to test a timeframe chosen in the inputs.
   * @param timeframe - Timeframe string, e.g. `"5"`, `"60"`, `"D"`, `"1W"`, `"30S"`.
   * @returns An object with `period` (always with its multiplier: `"D"` becomes `"1D"`), `multiplier` and the
   *   `is*` flags. Throws for a string that is not a timeframe.
   * @example
   * ```js
   * const tf = input.timeframe("D", "Higher timeframe");
   * const isDayOrMore = timeframe.info(tf).isdwm;
   * plot(request.security("", tf, () => close), isDayOrMore ? "Daily+ close" : "Intraday close");
   * ```
   */
  info(timeframe: string): TimeframeInfo;

  /**
   * Chart timeframe with its multiplier: `"1"`, `"60"`, `"1D"`, `"1W"`, `"30S"`. Throws when the app did not
   * give it.
   */
  readonly period: string;

  /**
   * Timeframe of the chart the script runs on, e.g. `"60"` or `"1D"`, also inside a `request.security` expression
   * (where `timeframe.period` is the requested timeframe).
   */
  readonly main_period: string;

  /** Number before the unit of the chart timeframe: 60 for `"60"`, 1 for `"1D"`, 4 for `"4W"`. */
  readonly multiplier: number;

  /** True on a minutes, seconds or ticks chart. */
  readonly isintraday: boolean;

  /** True on a chart of days (`"1D"`, `"2D"`...). */
  readonly isdaily: boolean;

  /** True on a chart of weeks. */
  readonly isweekly: boolean;

  /** True on a chart of months. */
  readonly ismonthly: boolean;

  /** True on a chart of minutes (and hours: `"60"`, `"240"`). */
  readonly isminutes: boolean;

  /** True on a chart of seconds. */
  readonly isseconds: boolean;

  /** True on a chart of ticks. */
  readonly isticks: boolean;

  /** True on a chart of days, weeks or months. */
  readonly isdwm: boolean;

  /**
   * Marks the bars that open a new period of another timeframe, e.g. the first bar of each day on an intraday
   * chart. The first bar of the chart is 0. Follows the session and the holidays of the symbol.
   * @param tf - Timeframe of the periods, e.g. `"D"`, `"W"`, `"240"`; `""` is the chart timeframe.
   * @returns Series of 1 on the first bar of each new period and 0 elsewhere.
   * @example
   * ```js
   * const newDay = timeframe.change("D");
   * plotshape(newDay, "New day", { location: location.bottom, color: color.blue });
   * ```
   */
  change(tf: string): Series;
}

// ── syminfo ──────────────────────────────────────────────────────────────────

/**
 * Properties of the chart symbol: ticker, exchange, price step, currency, company and analysts' figures. Inside a
 * `request.security` expression they describe the requested symbol (`main_tickerid` stays the chart's).
 *
 * A field the symbol does not have is na: `""` for a text (test it with `na(...)`), `NaN` for a number. A field the
 * app does not know stops the script with an error.
 */
export interface SyminfoNamespace {
  /** Smallest price step of the symbol, e.g. 0.01. Equals `minmove / pricescale`. */
  readonly mintick: number;

  /** Number of price-scale units in one price step: `mintick = minmove / pricescale` (1 for most symbols). */
  readonly minmove: number;

  /** Price scale of the symbol: 100 for prices with 2 decimals, 32 for prices in 1/32. */
  readonly pricescale: number;

  /** Money value of a one-point price move for one contract (1 for stocks). */
  readonly pointvalue: number;

  /** Smallest quantity that can be traded (1 for whole shares). */
  readonly mincontract: number;

  /** Time zone of the exchange, e.g. `"America/New_York"`. The default time zone of the date and time functions. */
  readonly timezone: string;

  /**
   * Full symbol id with its exchange prefix, e.g. `"NASDAQ:AAPL"`. Pass it to `request.security` for the chart
   * symbol.
   */
  readonly tickerid: string;

  /** Symbol id of the chart itself, also inside a `request.security` expression on another symbol. */
  readonly main_tickerid: string;

  /** Symbol name without the exchange prefix, e.g. `"AAPL"`. */
  readonly ticker: string;

  /** Exchange prefix of the symbol id, e.g. `"NASDAQ"`; `""` without one. */
  readonly prefix: string;

  /** Session type of the bars: `"regular"` (regular hours) or `"extended"` (with pre and post market). */
  readonly session: string;

  /** Type of the symbol: `"stock"`, `"fund"`, `"index"`, `"futures"`, `"forex"`, `"crypto"`... */
  readonly type: string;

  /** Currency the prices are in, e.g. `"USD"`. */
  readonly currency: string;

  /** Base currency of a pair: `"BTC"` for a BTC/USD symbol, `"EUR"` for EUR/USD; `""` for a stock or an index. */
  readonly basecurrency: string;

  /** Root of the symbol: `"ES"` for a continuous future `"ES1!"` or a contract `"ESZ2026"`; the ticker otherwise. */
  readonly root: string;

  /** Full name of the symbol, e.g. `"Apple Inc."`. */
  readonly description: string;

  /** Two-letter code of the country the symbol trades in, e.g. `"US"`. */
  readonly country: string;

  /** Contract a continuous future stands for, e.g. `"ESZ2026"`; `""` for other symbols. */
  readonly current_contract: string;

  /** Last trading day of a futures contract (UNIX time in ms); na for other symbols. */
  readonly expiration_date: number;

  /** Sector of the company, e.g. `"Electronic Technology"`; `""` when it has none. */
  readonly sector: string;

  /** Industry of the company; `""` when it has none. */
  readonly industry: string;

  /** International Securities Identification Number of the symbol, e.g. `"US0378331005"`. */
  readonly isin: string;

  /** Unit of the volume: `"base"` (units of the base currency), `"quote"`, `"tick"` or `"n/a"`. */
  readonly volumetype: string;

  /** Number of employees of the company. */
  readonly employees: number;

  /** Number of shareholders of the company. */
  readonly shareholders: number;

  /** Total number of shares the company has issued. */
  readonly shares_outstanding_total: number;

  /** Number of shares free to trade (without the shares held by insiders and large holders). */
  readonly shares_outstanding_float: number;

  /** Number of analysts who rate the symbol "buy". */
  readonly recommendations_buy: number;

  /** Number of analysts who rate the symbol "strong buy". */
  readonly recommendations_buy_strong: number;

  /** Number of analysts who rate the symbol "hold". */
  readonly recommendations_hold: number;

  /** Number of analysts who rate the symbol "sell". */
  readonly recommendations_sell: number;

  /** Number of analysts who rate the symbol "strong sell". */
  readonly recommendations_sell_strong: number;

  /** Total number of analysts' ratings. */
  readonly recommendations_total: number;

  /** Date of the analysts' ratings (UNIX time in ms). */
  readonly recommendations_date: number;

  /** Average of the analysts' price targets. */
  readonly target_price_average: number;

  /** Highest analyst price target. */
  readonly target_price_high: number;

  /** Lowest analyst price target. */
  readonly target_price_low: number;

  /** Median of the analysts' price targets. */
  readonly target_price_median: number;

  /** Number of analysts' price targets. */
  readonly target_price_estimates: number;

  /** Date of the analysts' price targets (UNIX time in ms). */
  readonly target_price_date: number;
}

// ── barstate ─────────────────────────────────────────────────────────────────

/**
 * Where each bar stands in the data: first, last, closed, history or live. Each value is a Series of 1 (true) and
 * 0 (false), one value per bar: pass it to a plot as a condition, or read it in a bar loop with
 * `c.get(barstate.islast) === 1`.
 */
export interface BarstateNamespace {
  /** 1 on the first bar of the data. */
  readonly isfirst: Series;

  /** 1 on the last bar of the chart. */
  readonly islast: Series;

  /** 1 on closed bars: every bar but the last, and the last bar once the app says it has closed. */
  readonly isconfirmed: Series;

  /** 1 on the last bar when it receives live updates. */
  readonly isrealtime: Series;

  /** 1 on every bar but a live last bar. */
  readonly ishistory: Series;

  /** 1 on every history bar, and on a live last bar at its first update. */
  readonly isnew: Series;

  /** 1 on the last closed history bar: the last bar when it is closed and not live, else the bar before it. */
  readonly islastconfirmedhistory: Series;
}

// ── session ──────────────────────────────────────────────────────────────────

/**
 * Trading session values: where each bar sits in the trading hours of the symbol, and the session types. The flags
 * are Series of 1 (true) and 0 (false). Market, pre market and post market follow the regular hours; on a daily,
 * weekly or monthly chart every bar is a first, last and market bar.
 */
export interface SessionNamespace {
  /** Session type of regular trading hours (compare with `syminfo.session`). */
  readonly regular: 'regular';

  /** Session type with the pre and post market hours (compare with `syminfo.session`). */
  readonly extended: 'extended';

  /** 1 on the first bar of each session period (including pre market when the bars have it). */
  readonly isfirstbar: Series;

  /** 1 on the last bar of each session period. */
  readonly islastbar: Series;

  /** 1 on bars inside the regular trading hours. */
  readonly ismarket: Series;

  /** 1 on bars before the regular hours open (pre market). */
  readonly ispremarket: Series;

  /** 1 on bars after the regular hours close (post market). */
  readonly ispostmarket: Series;

  /** 1 on the first bar of the regular trading hours of each day. */
  readonly isfirstbar_regular: Series;

  /** 1 on the last bar of the regular trading hours of each day. */
  readonly islastbar_regular: Series;
}

// ── barmerge ─────────────────────────────────────────────────────────────────

/** How `request.security` and the event requests place their values on the chart bars. */
export interface BarmergeNamespace {
  /** A value shows only on the bar where it appears; the bars between are na. */
  readonly gaps_on: 'gaps_on';

  /** A value stays on every bar until the next one (the default). */
  readonly gaps_off: 'gaps_off';

  /**
   * A period's value shows from the first chart bar of that period. On history it reads values that were not known
   * yet: use it with values of the previous period (`high.offset(1)`).
   */
  readonly lookahead_on: 'lookahead_on';

  /** A period's value shows from the chart bar that completes the period (the default, no future values). */
  readonly lookahead_off: 'lookahead_off';
}

// ── ticker ───────────────────────────────────────────────────────────────────

/** Symbol ids for `request.security`: Heikin Ashi bars of a symbol, and back to its standard bars. */
export interface TickerNamespace {
  /**
   * The symbol id of the Heikin Ashi bars of a symbol: `request.security` on it computes the expression on Heikin
   * Ashi candles.
   * @param symbol - Symbol id, e.g. `syminfo.tickerid`.
   * @returns The symbol id that selects Heikin Ashi bars.
   * @example
   * ```js
   * const haClose = request.security(ticker.heikinashi(syminfo.tickerid), "", () => close);
   * plot(haClose, "Heikin Ashi close");
   * ```
   */
  heikinashi(symbol: string): string;

  /**
   * The symbol id of the standard bars of a symbol: removes the Heikin Ashi marking of `ticker.heikinashi`, and
   * returns any other id unchanged.
   * @param symbol - Symbol id, e.g. `syminfo.tickerid`.
   * @returns The symbol id of the standard bars.
   * @example
   * ```js
   * const realClose = request.security(ticker.standard(syminfo.tickerid), "", () => close);
   * plot(realClose, "Close");
   * ```
   */
  standard(symbol: string): string;
}

// ── dividends / splits / earnings ────────────────────────────────────────────

/** Fields of `request.dividends`, and the next announced dividend of the chart symbol. */
export interface DividendsNamespace {
  /** The dividend after taxes (the default field of `request.dividends`). */
  readonly net: 'net';

  /** The dividend before taxes. */
  readonly gross: 'gross';

  /** Amount of the next announced dividend (net); na when none is announced. */
  readonly future_amount: number;

  /** Ex-date of the next announced dividend (UNIX time in ms); na when none is announced. */
  readonly future_ex_date: number;

  /** Payment date of the next announced dividend (UNIX time in ms); na when none is announced. */
  readonly future_pay_date: number;
}

/** Fields of `request.splits`: the two numbers of a split ratio. */
export interface SplitsNamespace {
  /** The number of shares after the split (2 for a 2-for-1 split). */
  readonly numerator: 'numerator';

  /** The number of shares before the split (1 for a 2-for-1 split). */
  readonly denominator: 'denominator';
}

/** Fields of `request.earnings`, and the next announced earnings release of the chart symbol. */
export interface EarningsNamespace {
  /** The reported earnings per share (the default field of `request.earnings`). */
  readonly actual: 'actual';

  /** The analysts' estimate of the earnings per share. */
  readonly estimate: 'estimate';

  /** The standardized earnings per share. */
  readonly standardized: 'standardized';

  /** Estimated earnings per share of the next release; na when none is announced. */
  readonly future_eps: number;

  /** Estimated revenue of the next release; na when none is announced. */
  readonly future_revenue: number;

  /** Time of the next release (UNIX time in ms); na when none is announced. */
  readonly future_time: number;

  /** End of the fiscal period of the next release (UNIX time in ms); na when none is announced. */
  readonly future_period_end_time: number;
}

// ── request ──────────────────────────────────────────────────────────────────

/** Named arguments of `request.splits`: those of the other event requests, without `currency`. */
export type SplitsRequestArgs = Omit<EventRequestArgs, 'currency'>;

/**
 * Data of other timeframes and other symbols: values computed on their bars, lower-timeframe values, seed series,
 * dividends, splits and earnings. The arguments after the first ones can be given by position or by name in a last
 * object (`{ lookahead: barmerge.lookahead_on }`); an unknown name stops the script with the closest names.
 */
export interface RequestNamespace {
  /**
   * Computes `expression` on the bars of another timeframe or another symbol and places its values on the chart
   * bars. Compute every Series the expression needs inside it: a Series computed outside runs on the chart bars and
   * stops the script. Return an array to get several Series at once.
   * @param symbol - Symbol id: `""` or `syminfo.tickerid` for the chart symbol, `"NASDAQ:AAPL"` for another one,
   *   `ticker.heikinashi(...)` for Heikin Ashi bars.
   * @param timeframe - Timeframe string, e.g. `"D"`, `"W"`, `"60"`; `""` is the chart timeframe.
   * @param expression - Function that returns a Series, a number, or an array of them, computed on those bars.
   * @param gaps - `barmerge.gaps_off` keeps a value on every bar until the next one; `barmerge.gaps_on` shows it only
   *   where it appears. Default: `barmerge.gaps_off`.
   * @param lookahead - `barmerge.lookahead_off` shows a period's value from the bar that completes it;
   *   `barmerge.lookahead_on` from its first bar. Default: `barmerge.lookahead_off`.
   * @param ignore_invalid_symbol - True to get na for a symbol that does not exist instead of stopping the script.
   *   Default: false.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const dailyEma = request.security("", "D", () => ta.ema(close, 20));
   * const [prevHigh, prevLow] = request.security("", "D", () => [high.offset(1), low.offset(1)]);
   * plot(dailyEma, "Daily EMA");
   * ```
   */
  security<T extends SecurityValue>(
    symbol: string,
    timeframe: string,
    expression: () => T,
    gaps?: string,
    lookahead?: string,
    ignore_invalid_symbol?: boolean
  ): T extends unknown[] ? Series[] : Series;
  /**
   * Computes `expression` on the bars of another timeframe or symbol, with the other arguments by name.
   * @param symbol - Symbol id; `""` is the chart symbol.
   * @param timeframe - Timeframe string; `""` is the chart timeframe.
   * @param expression - Function that returns a Series, a number, or an array of them.
   * @param args - Named arguments: `gaps`, `lookahead`, `ignore_invalid_symbol`. `currency` (other than `""`) and
   *   `calc_bars_count` are not supported and stop the script.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const weekOpen = request.security("", "W", () => open, { lookahead: barmerge.lookahead_on });
   * plot(weekOpen, "Week open", { style: plot.style_stepline });
   * ```
   */
  security<T extends SecurityValue>(
    symbol: string,
    timeframe: string,
    expression: () => T,
    args: SecurityArgs<T>
  ): T extends unknown[] ? Series[] : Series;
  /**
   * Computes `expression` on the bars of another timeframe or symbol, with every argument by name.
   * @param args - Named arguments: `symbol`, `timeframe`, `expression` (required), `gaps`, `lookahead`,
   *   `ignore_invalid_symbol`.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const weekly = request.security({ symbol: "", timeframe: "W", expression: () => close });
   * plot(weekly, "Weekly close");
   * ```
   */
  security<T extends SecurityValue>(
    args: SecurityArgs<T> & { symbol: string; timeframe: string; expression: () => T }
  ): T extends unknown[] ? Series[] : Series;

  /**
   * Computes `expression` on the bars of a lower timeframe and gives, for each chart bar, the values of all the
   * lower bars inside it. The result is a plain array per chart bar (oldest first), not a Series: read it in a bar
   * loop with `values[c.i]`. A timeframe higher than the chart's stops the script.
   * @param symbol - Symbol id; `""` or `syminfo.tickerid` is the chart symbol.
   * @param timeframe - Lower timeframe string, e.g. `"1"`, `"15"`, `"1T"`.
   * @param expression - Function that returns a Series, a number, or an array of them.
   * @param ignore_invalid_symbol - True to get empty arrays for a symbol that does not exist instead of stopping the
   *   script. Default: false.
   * @returns One array of numbers per chart bar (empty when no lower bar is inside it), or one such list per element
   *   when the expression returns an array.
   * @example
   * ```js
   * const vols = request.security_lower_tf("", "15", () => volume);
   * const maxVolume = eachBar((c) => Math.max(0, ...vols[c.i]));
   * plot(maxVolume, "Largest 15m volume");
   * ```
   */
  security_lower_tf<T extends SecurityValue>(
    symbol: string,
    timeframe: string,
    expression: () => T,
    ignore_invalid_symbol?: boolean
  ): T extends unknown[] ? number[][][] : number[][];
  /**
   * Lower-timeframe values per chart bar, with the other arguments by name.
   * @param symbol - Symbol id; `""` is the chart symbol.
   * @param timeframe - Lower timeframe string.
   * @param expression - Function that returns a Series, a number, or an array of them.
   * @param args - Named arguments: `ignore_invalid_symbol`. `currency`, `ignore_invalid_timeframe` and
   *   `calc_bars_count` are not supported and stop the script.
   * @returns One array of numbers per chart bar, or one such list per element of an array expression.
   * @example
   * ```js
   * const closes = request.security_lower_tf("", "5", () => close, { ignore_invalid_symbol: true });
   * const count = eachBar((c) => closes[c.i].length);
   * plot(count, "5m bars");
   * ```
   */
  security_lower_tf<T extends SecurityValue>(
    symbol: string,
    timeframe: string,
    expression: () => T,
    args: SecurityLowerTfArgs<T>
  ): T extends unknown[] ? number[][][] : number[][];
  /**
   * Lower-timeframe values per chart bar, with every argument by name.
   * @param args - Named arguments: `symbol`, `timeframe`, `expression` (required), `ignore_invalid_symbol`.
   * @returns One array of numbers per chart bar, or one such list per element of an array expression.
   * @example
   * ```js
   * const highs = request.security_lower_tf({ symbol: "", timeframe: "1", expression: () => high });
   * const first = eachBar((c) => highs[c.i][0] ?? NaN);
   * plot(first, "First minute high");
   * ```
   */
  security_lower_tf<T extends SecurityValue>(
    args: SecurityLowerTfArgs<T> & { symbol: string; timeframe: string; expression: () => T }
  ): T extends unknown[] ? number[][][] : number[][];

  /**
   * Computes `expression` on a seed data series (data published as a separate series), on the chart timeframe. It
   * is `request.security` on the symbol the app gives that series (by default `"<SOURCE>:<SYMBOL>"` upper-cased).
   * @param source - Name of the seed data source.
   * @param symbol - Name of the series in that source.
   * @param expression - Function that returns a Series, a number, or an array of them.
   * @param ignore_invalid_symbol - True to get na for a series that does not exist instead of stopping the script.
   *   Default: false.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const activity = request.seed("seed_crypto_santiment", "BTC_DEV_ACTIVITY", () => close);
   * plot(activity, "Dev activity");
   * ```
   */
  seed<T extends SecurityValue>(
    source: string,
    symbol: string,
    expression: () => T,
    ignore_invalid_symbol?: boolean
  ): T extends unknown[] ? Series[] : Series;
  /**
   * A seed data series, with the other arguments by name.
   * @param source - Name of the seed data source.
   * @param symbol - Name of the series in that source.
   * @param expression - Function that returns a Series, a number, or an array of them.
   * @param args - Named arguments: `ignore_invalid_symbol`. `calc_bars_count` is not supported and stops the script.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const options = { ignore_invalid_symbol: true };
   * const activity = request.seed("seed_crypto_santiment", "BTC_DEV_ACTIVITY", () => close, options);
   * plot(activity, "Dev activity");
   * ```
   */
  seed<T extends SecurityValue>(
    source: string,
    symbol: string,
    expression: () => T,
    args: SeedArgs<T>
  ): T extends unknown[] ? Series[] : Series;
  /**
   * A seed data series, with every argument by name.
   * @param args - Named arguments: `source`, `symbol`, `expression` (required), `ignore_invalid_symbol`.
   * @returns A Series on the chart bars, or one Series per element when the expression returns an array.
   * @example
   * ```js
   * const source = "seed_crypto_santiment";
   * const activity = request.seed({ source, symbol: "BTC_DEV_ACTIVITY", expression: () => close });
   * plot(activity, "Dev activity");
   * ```
   */
  seed<T extends SecurityValue>(
    args: SeedArgs<T> & { source: string; symbol: string; expression: () => T }
  ): T extends unknown[] ? Series[] : Series;

  /**
   * The dividend per share of a symbol, as declared (not adjusted for later splits), on the chart bars. With the
   * default lookahead off, a dividend shows from the first bar that closes after the end of its ex-date's period
   * (the next day on a daily chart). na before the first dividend.
   * @param ticker - Symbol id; `""` or `syminfo.tickerid` is the chart symbol.
   * @param field - `dividends.net` or `dividends.gross`. Default: `dividends.net`.
   * @param gaps - `barmerge.gaps_on` shows the value only on the bar where it appears. Default: `barmerge.gaps_off`.
   * @param lookahead - `barmerge.lookahead_on` shows it from the first bar of its period. Default:
   *   `barmerge.lookahead_off`.
   * @param ignore_invalid_symbol - True to get na for a symbol that does not exist. Default: false.
   * @param currency - Currency conversion is not supported: leave it out (any value but `""` or `"NONE"` stops the
   *   script).
   * @returns Series of the last dividend.
   * @example
   * ```js
   * const dividend = request.dividends(syminfo.tickerid);
   * plot(dividend.mul(4).div(close).mul(100), "Yield %");
   * ```
   */
  dividends(
    ticker: string,
    field?: string,
    gaps?: string,
    lookahead?: string,
    ignore_invalid_symbol?: boolean,
    currency?: string
  ): Series;
  /**
   * The dividend per share of a symbol, with the arguments after `field` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param field - `dividends.net` or `dividends.gross`.
   * @param args - Named arguments: `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last dividend.
   * @example
   * ```js
   * const gross = request.dividends("", dividends.gross, { gaps: barmerge.gaps_on });
   * plot(gross, "Gross dividend", { style: plot.style_circles });
   * ```
   */
  dividends(ticker: string, field: string, args: EventRequestArgs): Series;
  /**
   * The dividend per share of a symbol, with the arguments after `ticker` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param args - Named arguments: `field`, `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last dividend.
   * @example
   * ```js
   * const dividend = request.dividends("", { field: dividends.net });
   * plot(dividend, "Dividend");
   * ```
   */
  dividends(ticker: string, args: EventRequestArgs): Series;
  /**
   * The dividend per share of a symbol, with every argument by name.
   * @param args - Named arguments: `ticker` (required), `field`, `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last dividend.
   * @example
   * ```js
   * const dividend = request.dividends({ ticker: syminfo.tickerid });
   * plot(dividend, "Dividend");
   * ```
   */
  dividends(args: EventRequestArgs & { ticker: string }): Series;

  /**
   * One number of the last split ratio of a symbol on the chart bars (2 and 1 for a 2-for-1 split). With the
   * default lookahead off, a split shows from the first bar that closes after the end of its day's period. na
   * before the first split.
   * @param ticker - Symbol id; `""` or `syminfo.tickerid` is the chart symbol.
   * @param field - `splits.numerator` or `splits.denominator` (required).
   * @param gaps - `barmerge.gaps_on` shows the value only on the bar where it appears. Default: `barmerge.gaps_off`.
   * @param lookahead - `barmerge.lookahead_on` shows it from the first bar of its period. Default:
   *   `barmerge.lookahead_off`.
   * @param ignore_invalid_symbol - True to get na for a symbol that does not exist. Default: false.
   * @returns Series of the numerator or the denominator of the last split.
   * @example
   * ```js
   * const split = request.splits(syminfo.tickerid, splits.numerator, barmerge.gaps_on);
   * plotshape(split.gt(0), "Split", { location: location.bottom });
   * ```
   */
  splits(
    ticker: string,
    field: string,
    gaps?: string,
    lookahead?: string,
    ignore_invalid_symbol?: boolean
  ): Series;
  /**
   * One number of the last split ratio, with the arguments after `field` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param field - `splits.numerator` or `splits.denominator`.
   * @param args - Named arguments: `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the numerator or the denominator of the last split.
   * @example
   * ```js
   * const ratio = request.splits("", splits.denominator, { lookahead: barmerge.lookahead_off });
   * plot(ratio, "Split denominator");
   * ```
   */
  splits(ticker: string, field: string, args: SplitsRequestArgs): Series;
  /**
   * One number of the last split ratio, with the arguments after `ticker` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param args - Named arguments: `field` (required), `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the numerator or the denominator of the last split.
   * @example
   * ```js
   * const ratio = request.splits("", { field: splits.numerator });
   * plot(ratio, "Split numerator");
   * ```
   */
  splits(ticker: string, args: SplitsRequestArgs): Series;
  /**
   * One number of the last split ratio, with every argument by name.
   * @param args - Named arguments: `ticker` and `field` (required), `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the numerator or the denominator of the last split.
   * @example
   * ```js
   * const ratio = request.splits({ ticker: syminfo.tickerid, field: splits.numerator });
   * plot(ratio, "Split numerator");
   * ```
   */
  splits(args: SplitsRequestArgs & { ticker: string }): Series;

  /**
   * The earnings per share of the last release of a symbol (adjusted for later splits) on the chart bars. With the
   * default lookahead off, a release shows from the first bar after the period of the chart timeframe it was
   * published in (the next day on a daily chart). Releases still to come are left out; na before the first one.
   * A field the app has no data for stops the script.
   * @param ticker - Symbol id; `""` or `syminfo.tickerid` is the chart symbol.
   * @param field - `earnings.actual`, `earnings.estimate` or `earnings.standardized`. Default: `earnings.actual`.
   * @param gaps - `barmerge.gaps_on` shows the value only on the bar where it appears. Default: `barmerge.gaps_off`.
   * @param lookahead - `barmerge.lookahead_on` shows it from the first bar of its period. Default:
   *   `barmerge.lookahead_off`.
   * @param ignore_invalid_symbol - True to get na for a symbol that does not exist. Default: false.
   * @param currency - Currency conversion is not supported: leave it out (any value but `""` or `"NONE"` stops the
   *   script).
   * @returns Series of the last earnings per share.
   * @example
   * ```js
   * const eps = request.earnings(syminfo.tickerid, earnings.actual);
   * plot(eps, "EPS", { style: plot.style_stepline });
   * ```
   */
  earnings(
    ticker: string,
    field?: string,
    gaps?: string,
    lookahead?: string,
    ignore_invalid_symbol?: boolean,
    currency?: string
  ): Series;
  /**
   * The earnings per share of the last release, with the arguments after `field` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param field - `earnings.actual`, `earnings.estimate` or `earnings.standardized`.
   * @param args - Named arguments: `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last earnings per share.
   * @example
   * ```js
   * const estimate = request.earnings("", earnings.estimate, { gaps: barmerge.gaps_on });
   * plot(estimate, "EPS estimate", { style: plot.style_circles });
   * ```
   */
  earnings(ticker: string, field: string, args: EventRequestArgs): Series;
  /**
   * The earnings per share of the last release, with the arguments after `ticker` by name.
   * @param ticker - Symbol id; `""` is the chart symbol.
   * @param args - Named arguments: `field`, `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last earnings per share.
   * @example
   * ```js
   * const eps = request.earnings("", { field: earnings.actual });
   * plot(eps, "EPS");
   * ```
   */
  earnings(ticker: string, args: EventRequestArgs): Series;
  /**
   * The earnings per share of the last release, with every argument by name.
   * @param args - Named arguments: `ticker` (required), `field`, `gaps`, `lookahead`, `ignore_invalid_symbol`.
   * @returns Series of the last earnings per share.
   * @example
   * ```js
   * const eps = request.earnings({ ticker: syminfo.tickerid });
   * plot(eps, "EPS");
   * ```
   */
  earnings(args: EventRequestArgs & { ticker: string }): Series;
}

// ── chart ────────────────────────────────────────────────────────────────────

/** `chart.point.*`: points (time or bar index, and price) for drawings such as polylines. */
export interface ChartPointNamespace {
  /**
   * A point with every coordinate. Give the time or the bar index (the other one can be null), as the drawing's
   * `xloc` expects.
   * @param time - UNIX time in ms, or null.
   * @param index - Bar index, or null.
   * @param price - Price of the point.
   * @returns The new point.
   * @example
   * ```js
   * eachBar((c) => {
   *   if (c.i === c.n - 1) polyline.new([chart.point.new(null, c.i - 10, c.low), chart.point.new(null, c.i, c.high)]);
   * });
   * ```
   */
  'new'(time: number | null, index: number | null, price: number): ChartPoint;

  /**
   * A point with every coordinate (the same as `chart.point.new`).
   * @param time - UNIX time in ms, or null.
   * @param index - Bar index, or null.
   * @param price - Price of the point.
   * @returns The new point.
   * @example
   * ```js
   * const p = chart.point.new_point(null, 0, 100);
   * ```
   */
  new_point(time: number | null, index: number | null, price: number): ChartPoint;

  /**
   * A point at a time and a price (its bar index is null), for drawings placed with `xloc.bar_time`.
   * @param time - UNIX time in ms.
   * @param price - Price of the point.
   * @returns The new point.
   * @example
   * ```js
   * eachBar((c) => {
   *   const points = [chart.point.from_time(c.get(time), c.low), chart.point.from_time(c.get(time), c.high)];
   *   if (c.i === c.n - 1) polyline.new(points, { xloc: xloc.bar_time });
   * });
   * ```
   */
  from_time(time: number, price: number): ChartPoint;

  /**
   * A point at a bar index and a price (its time is null), for drawings placed with `xloc.bar_index`.
   * @param index - Bar index.
   * @param price - Price of the point.
   * @returns The new point.
   * @example
   * ```js
   * eachBar((c) => {
   *   const points = [chart.point.from_index(c.i - 20, c.low), chart.point.from_index(c.i, c.high)];
   *   if (c.i === c.n - 1) polyline.new(points);
   * });
   * ```
   */
  from_index(index: number, price: number): ChartPoint;

  /**
   * A copy of a point.
   * @param point - The point to copy.
   * @returns A new point with the same time, index and price.
   * @example
   * ```js
   * const a = chart.point.from_index(0, 100);
   * const b = chart.point.copy(a);
   * ```
   */
  copy(point: ChartPoint): ChartPoint;

  /**
   * The point of the current bar: its time, its bar index and a price. Call it inside a bar loop.
   * @param price - Price of the point. Default: the close of the bar.
   * @returns The point of the current bar.
   * @example
   * ```js
   * eachBar((c) => {
   *   if (c.i === c.n - 1) polyline.new([chart.point.from_index(c.i - 10, c.low), chart.point.now(c.high)]);
   * });
   * ```
   */
  now(price?: number): ChartPoint;
}

/** The chart the script runs on: its colours, the bars in view, its type, and chart points for drawings. */
export interface ChartNamespace {
  /** Foreground (text) colour of the chart, e.g. `"#DBDBDB"` on a dark chart. */
  readonly fg_color: string;

  /** Background colour of the chart, e.g. `"#0F0F0F"` on a dark chart. */
  readonly bg_color: string;

  /**
   * Time (UNIX ms) of the first bar in view; the first bar's time when the app does not give it. A script that reads
   * it is calculated again when the chart scrolls.
   */
  readonly left_visible_bar_time: number;

  /**
   * Time (UNIX ms) of the last bar in view; the last bar's time when the app does not give it. A script that reads
   * it is calculated again when the chart scrolls.
   */
  readonly right_visible_bar_time: number;

  /** True when the chart shows standard bars or candles (none of the types below). */
  readonly is_standard: boolean;

  /** True on a Heikin Ashi chart. */
  readonly is_heikinashi: boolean;

  /** True on a Renko chart. */
  readonly is_renko: boolean;

  /** True on a Kagi chart. */
  readonly is_kagi: boolean;

  /** True on a Line break chart. */
  readonly is_linebreak: boolean;

  /** True on a Point and figure chart. */
  readonly is_pnf: boolean;

  /** True on a Range chart. */
  readonly is_range: boolean;

  /** Chart points (time or bar index, and price) for drawings. */
  readonly point: ChartPointNamespace;
}
