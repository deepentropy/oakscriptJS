/**
 * @fileoverview Documented type of the `strategy` script global: the `strategy()` declaration and the `strategy.*`
 * namespace (constants, order calls, results, trades, risk rules).
 * @module script/api/strategy
 */

import type { Series } from '../../runtime/series.js';
import type {
  StrategyCloseAllOptions,
  StrategyCloseOptions,
  StrategyDirection,
  StrategyEntryOptions,
  StrategyExitOptions,
  StrategyOptions,
  StrategyRiskDirection,
  StrategyRiskValueType,
  StrategyTrade,
} from '../../strategy/index.js';
import type { BarContext } from '../index.js';

/** `strategy.commission.*`: how `commission_value` of `strategy()` is counted. */
export interface StrategyCommissionConstants {
  /** Commission in percent of the order value (`commission_value: 0.1` is 0.1 %). */
  readonly percent: 'percent';
  /** Commission in money for each contract (or share) traded. */
  readonly cash_per_contract: 'cash_per_contract';
  /** Commission in money for each filled order, whatever its size. */
  readonly cash_per_order: 'cash_per_order';
}

/** `strategy.direction.*`: the directions allowed by `strategy.risk.allow_entry_in()`. */
export interface StrategyRiskDirectionConstants {
  /** Long and short entries are both allowed. */
  readonly all: 'all';
  /** Only long entries open a position. */
  readonly long: 'long';
  /** Only short entries open a position. */
  readonly short: 'short';
}

/** `strategy.oca.*`: how the orders of one OCA group (`oca_name`) act on each other. */
export interface StrategyOcaConstants {
  /** No group: the order does not act on other orders. */
  readonly none: 'none';
  /** When one order of the group fills, the other orders of the group are cancelled. */
  readonly cancel: 'cancel';
  /** When one order of the group fills, the quantity of the other orders of the group is reduced by the filled quantity. */
  readonly reduce: 'reduce';
}

/** `strategy.risk.*`: rules that stop or limit trading. Call them at the top level, after `strategy()`. */
export interface StrategyRiskNamespace {
  /**
   * Lets entries open positions in one direction only. An entry in the other direction then only closes the open
   * position instead of reversing it.
   * @param direction - `strategy.direction.all`, `strategy.direction.long` or `strategy.direction.short`.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Long only", { overlay: true });
   * strategy.risk.allow_entry_in(strategy.direction.long);
   * ```
   */
  allow_entry_in(direction: StrategyRiskDirection): void;
  /**
   * Stops trading after a number of losing days in a row: pending orders are cancelled, the position is closed
   * and no new order is placed.
   * @param count - Number of consecutive losing days that stops trading.
   * @param alert_message - Message of the alert sent when the rule fires. Default: none.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Guarded", { overlay: true });
   * strategy.risk.max_cons_loss_days(3);
   * ```
   */
  max_cons_loss_days(count: number, alert_message?: string): void;
  /**
   * Stops trading when the drawdown of the equity reaches a limit: pending orders are cancelled, the position is
   * closed and no new order is placed.
   * @param value - Largest drawdown allowed, in percent of the equity or in money (see `type`).
   * @param type - `"percent_of_equity"` or `"cash"` (`strategy.percent_of_equity`, `strategy.cash`).
   * @param alert_message - Message of the alert sent when the rule fires. Default: none.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Guarded", { overlay: true });
   * strategy.risk.max_drawdown(20, strategy.percent_of_equity);
   * ```
   */
  max_drawdown(value: number, type: StrategyRiskValueType, alert_message?: string): void;
  /**
   * Limits the number of filled orders in one trading day: when it is reached, pending orders are cancelled, the
   * position is closed and trading stops until the next day.
   * @param count - Largest number of filled orders per day.
   * @param alert_message - Message of the alert sent when the rule fires. Default: none.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Intraday", { overlay: true });
   * strategy.risk.max_intraday_filled_orders(10);
   * ```
   */
  max_intraday_filled_orders(count: number, alert_message?: string): void;
  /**
   * Limits the loss of one trading day: when it is reached, pending orders are cancelled, the position is closed
   * and trading stops until the next day.
   * @param value - Largest daily loss, in percent of the equity or in money (see `type`).
   * @param type - `"percent_of_equity"` or `"cash"` (`strategy.percent_of_equity`, `strategy.cash`).
   * @param alert_message - Message of the alert sent when the rule fires. Default: none.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Intraday", { overlay: true });
   * strategy.risk.max_intraday_loss(500, strategy.cash);
   * ```
   */
  max_intraday_loss(value: number, type: StrategyRiskValueType, alert_message?: string): void;
  /**
   * Caps the size of the position: an entry that would go past it is reduced to fit.
   * @param contracts - Largest absolute position size, in contracts (shares, units).
   * @returns Nothing.
   * @example
   * ```js
   * strategy("Capped", { overlay: true });
   * strategy.risk.max_position_size(100);
   * ```
   */
  max_position_size(contracts: number): void;
}

/**
 * The `strategy` global: call it to declare a strategy, and use its members to place orders and read the results.
 *
 * OakScript does not fill orders itself: the host (the app's backtester) supplies the order engine. Order calls and
 * the per-bar results (`strategy.position_size`, `strategy.equity`...) work only inside `strategy.eachBar()`;
 * `strategy.initial_capital`, `strategy.account_currency`, the constants and the risk rules work anywhere after
 * `strategy()`. A value the engine does not provide throws "... is not provided by the strategy engine".
 */
export interface StrategyNamespace {
  /**
   * Declares the script as a strategy and sets its name and its backtest properties (capital, order size,
   * commission...). Call it once, at the top of the script, instead of `indicator()`.
   * @param title - Name of the strategy, shown on the chart and in the lists.
   * @param options - Strategy properties, e.g. `overlay` (default false: own pane), `initial_capital` (default
   *   100000), `default_qty_type` (default `strategy.percent_of_equity`), `default_qty_value` (default 100),
   *   `pyramiding` (default 0), `commission_type`, `commission_value` (default 0), `slippage` (ticks, default 0),
   *   `process_orders_on_close` (default false). Default: all defaults.
   * @returns Nothing.
   * @example
   * ```js
   * strategy("MA Cross", { overlay: true, initial_capital: 10000, default_qty_type: strategy.percent_of_equity, default_qty_value: 50 });
   * ```
   */
  (title: string, options?: StrategyOptions): void;

  /** Direction of a long order: buys (`strategy.entry("L", strategy.long)`). */
  readonly long: 'long';
  /** Direction of a short order: sells (`strategy.entry("S", strategy.short)`). */
  readonly short: 'short';
  /** Order size type: `default_qty_value` is a number of contracts (shares, units). */
  readonly fixed: 'fixed';
  /** Order size type: `default_qty_value` is an amount of money; also the money type of the risk rules. */
  readonly cash: 'cash';
  /** Order size type: `default_qty_value` is a percent of the equity; also the percent type of the risk rules. */
  readonly percent_of_equity: 'percent_of_equity';
  /** Commission types for the `commission_type` property of `strategy()`. */
  readonly commission: StrategyCommissionConstants;
  /** Directions for `strategy.risk.allow_entry_in()`. */
  readonly direction: StrategyRiskDirectionConstants;
  /** One-cancels-all group types for the `oca_type` option of `strategy.entry()` / `strategy.order()`. */
  readonly oca: StrategyOcaConstants;

  /**
   * The strategy's bar loop: runs the callback once per bar, oldest first, at the bar's close. Before each call the
   * engine fills the orders placed earlier; place, change or cancel orders and read the results inside it. Compute
   * every Series (`ta.*`) before it and read them with `c.get()`. A script has one `strategy.eachBar()`.
   * @param fn - Called with the bar context `c` (`c.i`, `c.close`, `c.get(series)`...); what it returns becomes
   *   the value of that bar (true / false give 1 / 0, nothing gives NaN).
   * @returns A Series of the values returned by `fn`, one per bar.
   * @example
   * ```js
   * const up = ta.crossover(ta.sma(close, 10), ta.sma(close, 30));
   * strategy.eachBar((c) => {
   *   if (c.get(up) === 1) strategy.entry("Long", strategy.long);
   * });
   * ```
   */
  eachBar(fn: (c: BarContext) => number | boolean | void): Series;

  /**
   * Places an order that opens or adds to a position. An entry in the other direction first closes the open
   * position (a reversal); entries in the same direction beyond the first follow the `pyramiding` property. Without
   * `limit` or `stop` it is a market order, filled at the next bar's open. Calling it again with the id of a pending
   * order changes that order.
   * @param id - Name of the entry; exits refer to it with `from_entry`.
   * @param direction - `strategy.long` or `strategy.short`.
   * @param options - `qty` (default: from `default_qty_type` / `default_qty_value`), `limit` and `stop` prices,
   *   `oca_name`, `oca_type`, `comment`, `alert_message`, `disable_alert`. NaN values count as not given. Default: {}.
   * @returns Nothing.
   * @example
   * ```js
   * const up = ta.crossover(ta.ema(close, 12), ta.ema(close, 26));
   * strategy.eachBar((c) => {
   *   if (c.get(up) === 1) strategy.entry("Long", strategy.long, { comment: "EMA cross" });
   * });
   * ```
   */
  entry(id: string, direction: StrategyDirection, options?: StrategyEntryOptions): void;
  /**
   * Places a plain order: a buy (`strategy.long`) or a sell (`strategy.short`) that adds to or reduces the position,
   * with no reversal and no `pyramiding` limit. Without `limit` or `stop` it is a market order. Calling it again with
   * the id of a pending order changes that order.
   * @param id - Name of the order.
   * @param direction - `strategy.long` (buy) or `strategy.short` (sell).
   * @param options - `qty` (default: from `default_qty_type` / `default_qty_value`), `limit` and `stop` prices,
   *   `oca_name`, `oca_type`, `comment`, `alert_message`, `disable_alert`. NaN values count as not given. Default: {}.
   * @returns Nothing.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   if (c.close > c.get(close, 1)) strategy.order("Buy", strategy.long, { qty: 1 });
   * });
   * ```
   */
  order(id: string, direction: StrategyDirection, options?: StrategyEntryOptions): void;
  /**
   * Places the exit orders of an entry: a stop loss, a take profit and / or a trailing stop. They wait while the
   * entry is pending and are cancelled with its position. Calling it again with the same id moves the orders (e.g.
   * a stop updated on every bar).
   * @param id - Name of the exit order.
   * @param options - `from_entry` (default: every open entry), `qty` / `qty_percent` (default: 100 % of the
   *   position), prices `stop`, `limit`, `trail_price`, distances in ticks `loss`, `profit`, `trail_points`,
   *   `trail_offset`, comments and alert messages. Give at least one price or distance. NaN values count as not given.
   *   Default: {}.
   * @returns Nothing.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   const avg = strategy.position_avg_price;
   *   if (strategy.position_size > 0) strategy.exit("Exit", { from_entry: "Long", stop: avg * 0.98, limit: avg * 1.04 });
   * });
   * ```
   */
  exit(id: string, options?: StrategyExitOptions): void;
  /**
   * Closes the open trades of an entry with a market order, filled at the next bar's open (or at this bar's close with
   * `immediately: true`).
   * @param id - Name of the entry to close.
   * @param options - `qty` / `qty_percent` (default: the whole position of the entry), `comment`, `alert_message`,
   *   `immediately` (default false), `disable_alert`. Default: {}.
   * @returns Nothing.
   * @example
   * ```js
   * const down = ta.crossunder(ta.ema(close, 12), ta.ema(close, 26));
   * strategy.eachBar((c) => {
   *   if (c.get(down) === 1) strategy.close("Long", { comment: "Cross down" });
   * });
   * ```
   */
  close(id: string, options?: StrategyCloseOptions): void;
  /**
   * Closes the whole position, whatever entries opened it, with a market order filled at the next bar's open (or at
   * this bar's close with `immediately: true`).
   * @param options - `comment`, `alert_message`, `immediately` (default false), `disable_alert`. Default: {}.
   * @returns Nothing.
   * @example
   * ```js
   * const rsi = ta.rsi(close, 14);
   * strategy.eachBar((c) => {
   *   if (c.get(rsi) > 70) strategy.close_all({ comment: "RSI > 70" });
   * });
   * ```
   */
  close_all(options?: StrategyCloseAllOptions): void;
  /**
   * Cancels the pending orders (entries, orders or exits) with this id. Filled orders are not affected.
   * @param id - Name of the orders to cancel.
   * @returns Nothing.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   if (c.close < c.open) strategy.cancel("Breakout");
   * });
   * ```
   */
  cancel(id: string): void;
  /**
   * Cancels every pending order of the strategy. Filled orders and the position are not affected.
   * @returns Nothing.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   if (c.i === c.n - 1) strategy.cancel_all();
   * });
   * ```
   */
  cancel_all(): void;
  /**
   * Reads one open trade: its entry, size and profit so far.
   * @param index - Number of the open trade, 0 for the oldest, `strategy.opentrades - 1` for the newest.
   * @returns The trade (`entry_id`, `entry_price`, `entry_bar_index`, `entry_time`, `size`, `profit`, `commission`,
   *   `max_runup`, `max_drawdown`...), or undefined when there is no such trade.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   const trade = strategy.opentrade(0);
   *   if (trade && c.i - trade.entry_bar_index >= 10) strategy.close(trade.entry_id);
   * });
   * ```
   */
  opentrade(index: number): StrategyTrade | undefined;
  /**
   * Reads one closed trade: its entry, exit and result.
   * @param index - Number of the closed trade, 0 for the oldest, `strategy.closedtrades - 1` for the newest.
   * @returns The trade (`entry_*` and `exit_*` fields, `size`, `profit`, `profit_percent`, `commission`...), or
   *   undefined when there is no such trade.
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   const last = strategy.closedtrade(strategy.closedtrades - 1);
   *   if (last && last.exit_bar_index === c.i && last.profit < 0) alert("Losing trade closed");
   * });
   * ```
   */
  closedtrade(index: number): StrategyTrade | undefined;
  /**
   * Gives the quantity an entry without `qty` would get if it filled at a price, from the `default_qty_type` and
   * `default_qty_value` properties and the current equity. Not every engine provides it.
   * @param fill_price - Price the order would fill at.
   * @returns The quantity, in contracts (shares, units).
   * @example
   * ```js
   * strategy.eachBar((c) => {
   *   const half = Math.floor(strategy.default_entry_qty(c.close) / 2);
   *   if (strategy.position_size === 0) strategy.entry("Half", strategy.long, { qty: half });
   * });
   * ```
   */
  default_entry_qty(fill_price: number): number;
  /** Risk rules that stop or limit trading (drawdown, daily loss, position size...). */
  readonly risk: StrategyRiskNamespace;

  /** Size of the current position: positive when long, negative when short, 0 when flat. */
  readonly position_size: number;
  /** Average entry price of the current position; NaN when flat. */
  readonly position_avg_price: number;
  /** Current equity: initial capital + net profit + open profit, in the account currency. */
  readonly equity: number;
  /** Starting capital of the backtest (the `initial_capital` property); readable anywhere after `strategy()`. */
  readonly initial_capital: number;
  /** Profit of all closed trades, after commission, in the account currency. */
  readonly netprofit: number;
  /** `strategy.netprofit` in percent of the initial capital. */
  readonly netprofit_percent: number;
  /** Profit or loss of the open trades not yet realized, in the account currency. */
  readonly openprofit: number;
  /** `strategy.openprofit` in percent. */
  readonly openprofit_percent: number;
  /** Sum of the profits of the winning closed trades, in the account currency. */
  readonly grossprofit: number;
  /** `strategy.grossprofit` in percent of the initial capital. */
  readonly grossprofit_percent: number;
  /** Sum of the losses of the losing closed trades, as a positive amount in the account currency. */
  readonly grossloss: number;
  /** `strategy.grossloss` in percent of the initial capital. */
  readonly grossloss_percent: number;
  /** Number of open trades (a number, not a function: read a trade with `strategy.opentrade(i)`). */
  readonly opentrades: number;
  /** Number of closed trades (a number, not a function: read a trade with `strategy.closedtrade(i)`). */
  readonly closedtrades: number;
  /** Number of closed trades with a profit. */
  readonly wintrades: number;
  /** Number of closed trades with a loss. */
  readonly losstrades: number;
  /** Number of closed trades that broke even (profit 0). */
  readonly eventrades: number;
  /** Average profit per closed trade, in the account currency; NaN before the first closed trade. */
  readonly avg_trade: number;
  /** Average profit per closed trade, in percent; NaN before the first closed trade. */
  readonly avg_trade_percent: number;
  /** Average profit of the winning trades, in the account currency; NaN before the first one. */
  readonly avg_winning_trade: number;
  /** Average profit of the winning trades, in percent; NaN before the first one. */
  readonly avg_winning_trade_percent: number;
  /** Average loss of the losing trades, as a positive amount in the account currency; NaN before the first one. */
  readonly avg_losing_trade: number;
  /** Average loss of the losing trades, as a positive percent; NaN before the first one. */
  readonly avg_losing_trade_percent: number;
  /** Largest drop of the equity from a peak so far, in the account currency. */
  readonly max_drawdown: number;
  /** `strategy.max_drawdown` in percent. */
  readonly max_drawdown_percent: number;
  /** Largest rise of the equity from a low so far, in the account currency. */
  readonly max_runup: number;
  /** `strategy.max_runup` in percent. */
  readonly max_runup_percent: number;
  /** Largest position held so far, long or short, in contracts (shares, units). */
  readonly max_contracts_held_all: number;
  /** Largest long position held so far, in contracts (shares, units). */
  readonly max_contracts_held_long: number;
  /** Largest short position held so far, in contracts (shares, units). */
  readonly max_contracts_held_short: number;
  /** Price at which a margin call would close part of the current position; NaN when there is none. */
  readonly margin_liquidation_price: number;
  /** Id of the entry that opened the current position (its oldest open trade); empty when flat. */
  readonly position_entry_name: string;
  /** Currency of the account the results are counted in (e.g. "USD"); readable anywhere after `strategy()`. */
  readonly account_currency: string;
}
