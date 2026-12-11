/**
 * @fileoverview Types and constants of the PineScript `strategy.*` API.
 *
 * OakScriptJS does not simulate orders. The script API (`oakscriptjs/script`) declares the strategy,
 * forwards every `strategy.*` call to a {@link StrategyEngine} that the host supplies, and reads the
 * `strategy.*` variables from it. The engine fills the orders, keeps the trades and computes the
 * results.
 *
 * Names follow PineScript v6: option objects use the PineScript argument names, and the engine
 * receives them unchanged. An `na` (NaN) numeric argument is removed before the call, since in
 * PineScript it means "not given". The deprecated `when` argument does not exist: use `if`.
 *
 * @module strategy
 */

export type StrategyDirection = 'long' | 'short';
export type StrategyQtyType = 'fixed' | 'cash' | 'percent_of_equity';
export type StrategyCommissionType = 'percent' | 'cash_per_contract' | 'cash_per_order';
export type StrategyOcaType = 'none' | 'cancel' | 'reduce';
/** `strategy.direction.*`, for `strategy.risk.allow_entry_in`. */
export type StrategyRiskDirection = 'all' | 'long' | 'short';
export type StrategyRiskValueType = 'percent_of_equity' | 'cash';

/** PineScript `strategy.*` constants. */
export const STRATEGY_CONSTANTS = {
  long: 'long',
  short: 'short',
  fixed: 'fixed',
  cash: 'cash',
  percent_of_equity: 'percent_of_equity',
  commission: { percent: 'percent', cash_per_contract: 'cash_per_contract', cash_per_order: 'cash_per_order' },
  direction: { all: 'all', long: 'long', short: 'short' },
  oca: { none: 'none', cancel: 'cancel', reduce: 'reduce' },
} as const;

/** Arguments of the PineScript `strategy()` declaration, after `title`. */
export interface StrategyOptions {
  /** Short name shown in the legend. Default: the title. */
  shorttitle?: string;
  /** true: drawn over the price chart; false: in its own pane. Default: false. */
  overlay?: boolean;
  /** Number format of the values: `format.price`, `format.volume`, `format.percent`... Default: the symbol's price format. */
  format?: string;
  /** Decimals shown for the values. Default: the symbol's. */
  precision?: number;
  /** Price scale the strategy uses: `scale.right`, `scale.left` or `scale.none`. */
  scale?: string;
  /** Not in PineScript: percents of the pane's height left empty above and below the values of a strategy on no
   *  scale over the price series (`{ top: 75, bottom: 0 }`). Default: the pane's margins. */
  scale_margins?: { top?: number; bottom?: number };
  /** Most entries allowed in the same direction; 0 and 1 both allow one. Default: 0. */
  pyramiding?: number;
  /** true: runs the bar again after an order fills inside it, so new orders can be sent at once. Default: false. */
  calc_on_order_fills?: boolean;
  /** true: runs on every price update of the live bar, not only when it closes. Default: false. */
  calc_on_every_tick?: boolean;
  /** Runs the strategy on each tick of the history bars too (the reference app's "On history bar tick"). */
  calc_on_every_history_tick?: boolean;
  /** History length kept for the script's Series. Default: worked out from the script. */
  max_bars_back?: number;
  /** Ticks the price must go past a limit price before the limit order fills. Default: 0. */
  backtest_fill_limits_assumption?: number;
  /** Unit of `default_qty_value`: `strategy.fixed` (contracts / shares), `strategy.cash` or `strategy.percent_of_equity`. Default: `strategy.percent_of_equity`. */
  default_qty_type?: StrategyQtyType;
  /** Size of an order that gives no `qty`, in the unit of `default_qty_type`. Default: 100. */
  default_qty_value?: number;
  /** Money the account starts with, in the account currency. Default: 100000. */
  initial_capital?: number;
  /** Account currency; default: the symbol currency. */
  currency?: string;
  /** Ticks added to market and stop fills. */
  slippage?: number;
  /** How `commission_value` is read: `strategy.commission.percent` (of the order value), `.cash_per_contract` or `.cash_per_order`. Default: percent. */
  commission_type?: StrategyCommissionType;
  /** Commission per order, in the unit of `commission_type`. Default: 0. */
  commission_value?: number;
  /** true: orders fill at the close of the bar that sent them instead of the next bar's open. Default: false. */
  process_orders_on_close?: boolean;
  /** Which entry an exit closes first: "FIFO" (the oldest) or "ANY" (the one named by `from_entry`). Default: "FIFO". */
  close_entries_rule?: 'FIFO' | 'ANY';
  /** Share of a long position's value the account must hold, in percent (100: no leverage). Default: 100. */
  margin_long?: number;
  /** Share of a short position's value the account must hold, in percent. Default: 100. */
  margin_short?: number;
  /** true: outputs are drawn in the order the script writes them. Default: false. */
  explicit_plot_zorder?: boolean;
  /** Most `line` drawings kept on the chart (the oldest go). Default: 50. */
  max_lines_count?: number;
  /** Most labels kept on the chart (the oldest go). Default: 50. */
  max_labels_count?: number;
  /** Most boxes kept on the chart (the oldest go). Default: 50. */
  max_boxes_count?: number;
  /** Runs only on the last this many bars; 0 runs on all. Default: 0. */
  calc_bars_count?: number;
  /** Yearly risk-free rate, in percent, for the Sharpe and Sortino ratios. Default: 2. */
  risk_free_rate?: number;
  /** true: fills orders with the bars of a lower timeframe inside each bar, for more exact fills. Default: false. */
  use_bar_magnifier?: boolean;
  /** true: on synthetic charts (Heikin Ashi...) orders fill at the real prices. Default: false. */
  fill_orders_on_standard_ohlc?: boolean;
  /** Most polylines kept on the chart (the oldest go). Default: 50. */
  max_polylines_count?: number;
}

/** Strategy properties passed to the engine: the declared values, else the PineScript defaults. */
export interface StrategyProperties {
  /** Most entries in the same direction (0 and 1 allow one). */
  pyramiding: number;
  /** Runs the bar again after a fill inside it. */
  calc_on_order_fills: boolean;
  /** Runs on every price update of the live bar. */
  calc_on_every_tick: boolean;
  /** Runs on each price step of the history bars. */
  calc_on_every_history_tick: boolean;
  /** Ticks the price must pass a limit price by before it fills. */
  backtest_fill_limits_assumption: number;
  /** Unit of `default_qty_value`. */
  default_qty_type: StrategyQtyType;
  /** Size of an order that gives no `qty`. */
  default_qty_value: number;
  /** Money the account starts with. */
  initial_capital: number;
  /** undefined: the symbol currency. */
  currency?: string;
  /** Ticks added against you to market and stop fills. */
  slippage: number;
  /** How `commission_value` is read. */
  commission_type: StrategyCommissionType;
  /** Commission per order. */
  commission_value: number;
  /** Orders fill at the close of the bar that sent them. */
  process_orders_on_close: boolean;
  /** "FIFO": exits close the oldest entry first; "ANY": the entry they name. */
  close_entries_rule: 'FIFO' | 'ANY';
  /** Margin of long positions, in percent of their value. */
  margin_long: number;
  /** Margin of short positions, in percent of their value. */
  margin_short: number;
  /** Runs on the last this many bars; 0: all. */
  calc_bars_count: number;
  /** Yearly risk-free rate in percent (Sharpe, Sortino). */
  risk_free_rate: number;
  /** Fills orders with lower-timeframe bars. */
  use_bar_magnifier: boolean;
  /** Fills at real prices on synthetic charts. */
  fill_orders_on_standard_ohlc: boolean;
}

/** Default values of the `strategy()` options, used for every option a strategy leaves out. */
export const STRATEGY_DEFAULTS: StrategyProperties = {
  pyramiding: 0,
  calc_on_order_fills: false,
  calc_on_every_tick: false,
  calc_on_every_history_tick: false,
  backtest_fill_limits_assumption: 0,
  // v6 values; PineScript v5: fixed / 1 / 1000000 and margins 0
  default_qty_type: 'percent_of_equity',
  default_qty_value: 100,
  initial_capital: 100000,
  slippage: 0,
  commission_type: 'percent',
  commission_value: 0,
  process_orders_on_close: false,
  close_entries_rule: 'FIFO',
  margin_long: 100,
  margin_short: 100,
  calc_bars_count: 0,
  risk_free_rate: 2,
  use_bar_magnifier: false,
  fill_orders_on_standard_ohlc: false,
};

/** `strategy.entry()` / `strategy.order()` arguments after `id` and `direction`. */
export interface StrategyEntryOptions {
  /** Contracts / shares to trade. Default: from `default_qty_type` and `default_qty_value`. */
  qty?: number;
  /** Limit price: the order fills at this price or better. Left out with `stop` too: a market order. */
  limit?: number;
  /** Stop price: the order fills once the price reaches it. With `limit`: a stop-limit order. */
  stop?: number;
  /** Name of a one-cancels-all group the order belongs to. */
  oca_name?: string;
  /** What a fill in the group does to the others: `strategy.oca.cancel`, `.reduce` or `.none`. Default: none. */
  oca_type?: StrategyOcaType;
  /** Text shown with the order's fill on the chart and in the trade list. */
  comment?: string;
  /** Text of the alert sent when the order fills. */
  alert_message?: string;
  /** true: the order's fill sends no alert. Default: false. */
  disable_alert?: boolean;
}

/** `strategy.exit()` arguments after `id`. `profit`, `loss`, `trail_points` and `trail_offset` are in ticks. */
export interface StrategyExitOptions {
  /** Id of the entry to exit. Default: every open entry. */
  from_entry?: string;
  /** Contracts / shares to exit. Default: the whole position (see `qty_percent`). */
  qty?: number;
  /** Share of the position to exit, in percent. Default: 100. */
  qty_percent?: number;
  /** Take-profit distance from the entry price, in ticks. */
  profit?: number;
  /** Take-profit price. */
  limit?: number;
  /** Stop-loss distance from the entry price, in ticks. */
  loss?: number;
  /** Stop-loss price. */
  stop?: number;
  /** Price at which the trailing stop starts. */
  trail_price?: number;
  /** Distance from the entry, in ticks, at which the trailing stop starts. */
  trail_points?: number;
  /** Distance the trailing stop keeps from the best price, in ticks. */
  trail_offset?: number;
  /** Name of the one-cancels-all group of the exit's orders. Default: one group per exit. */
  oca_name?: string;
  /** Text shown with the exit fill. */
  comment?: string;
  /** Text shown when the take-profit fills. Default: `comment`. */
  comment_profit?: string;
  /** Text shown when the stop-loss fills. Default: `comment`. */
  comment_loss?: string;
  /** Text shown when the trailing stop fills. Default: `comment`. */
  comment_trailing?: string;
  /** Text of the alert sent when the exit fills. */
  alert_message?: string;
  /** Alert text when the take-profit fills. Default: `alert_message`. */
  alert_profit?: string;
  /** Alert text when the stop-loss fills. Default: `alert_message`. */
  alert_loss?: string;
  /** Alert text when the trailing stop fills. Default: `alert_message`. */
  alert_trailing?: string;
  /** true: the exit sends no alert. Default: false. */
  disable_alert?: boolean;
}

/** `strategy.close()` arguments after `id`. */
export interface StrategyCloseOptions {
  /** Text shown with the closing fill. */
  comment?: string;
  /** Contracts / shares to close. Default: all of the entry. */
  qty?: number;
  /** Share to close, in percent. Default: 100. */
  qty_percent?: number;
  /** Text of the alert sent when it fills. */
  alert_message?: string;
  /** true: closes at the current bar's close instead of the next bar's open. Default: false. */
  immediately?: boolean;
  /** true: sends no alert. Default: false. */
  disable_alert?: boolean;
}

/** `strategy.close_all()` arguments. */
export interface StrategyCloseAllOptions {
  /** Text shown with the closing fill. */
  comment?: string;
  /** Text of the alert sent when it fills. */
  alert_message?: string;
  /** true: closes at the current bar's close instead of the next bar's open. Default: false. */
  immediately?: boolean;
  /** true: sends no alert. Default: false. */
  disable_alert?: boolean;
}

/** A `strategy.risk.*` rule. */
export type StrategyRiskRule =
  | { rule: 'allow_entry_in'; direction: StrategyRiskDirection }
  | { rule: 'max_cons_loss_days'; count: number; alert_message?: string }
  | { rule: 'max_drawdown'; value: number; type: StrategyRiskValueType; alert_message?: string }
  | { rule: 'max_intraday_filled_orders'; count: number; alert_message?: string }
  | { rule: 'max_intraday_loss'; value: number; type: StrategyRiskValueType; alert_message?: string }
  | { rule: 'max_position_size'; contracts: number };

/**
 * One trade, as the PineScript `strategy.opentrades.*(i)` / `strategy.closedtrades.*(i)` functions
 * return it. Times are UNIX milliseconds. The `exit_*` fields are for closed trades only; `exit_id` and the
 * comments are undefined when the engine does not provide them.
 */
export interface StrategyTrade {
  /** Id of the entry order. */
  entry_id: string;
  /** Price the entry filled at. */
  entry_price: number;
  /** Bar number of the entry (0 = first bar). */
  entry_bar_index: number;
  /** Time of the entry, in UNIX milliseconds. */
  entry_time: number;
  /** undefined when the order had no comment, or when the engine does not keep it apart from the id. */
  entry_comment?: string;
  /** Signed quantity: positive for a long trade, negative for a short trade. */
  size: number;
  /** Profit of the trade in the account currency (negative for a loss), after commission. */
  profit: number;
  /** Profit of the trade in percent of its entry value. */
  profit_percent: number;
  /** Commission paid for the trade. */
  commission: number;
  /** Largest open profit the trade reached, in the account currency. */
  max_runup: number;
  /** Largest open profit in percent. */
  max_runup_percent: number;
  /** Largest open loss the trade reached, in the account currency. */
  max_drawdown: number;
  /** Largest open loss in percent. */
  max_drawdown_percent: number;
  /** Id of the order that closed the trade. */
  exit_id?: string;
  /** Price the exit filled at. */
  exit_price?: number;
  /** Bar number of the exit. */
  exit_bar_index?: number;
  /** Time of the exit, in UNIX milliseconds. */
  exit_time?: number;
  /** Comment of the exit order. */
  exit_comment?: string;
}

/** Numeric `strategy.*` variables. */
export const STRATEGY_NUMBER_VARIABLES = [
  'position_size',
  'position_avg_price',
  'equity',
  'initial_capital',
  'netprofit',
  'netprofit_percent',
  'openprofit',
  'openprofit_percent',
  'grossprofit',
  'grossprofit_percent',
  'grossloss',
  'grossloss_percent',
  'opentrades',
  'closedtrades',
  'wintrades',
  'losstrades',
  'eventrades',
  'avg_trade',
  'avg_trade_percent',
  'avg_winning_trade',
  'avg_winning_trade_percent',
  'avg_losing_trade',
  'avg_losing_trade_percent',
  'max_drawdown',
  'max_drawdown_percent',
  'max_runup',
  'max_runup_percent',
  'max_contracts_held_all',
  'max_contracts_held_long',
  'max_contracts_held_short',
  'margin_liquidation_price',
] as const;

/** Text `strategy.*` variables. */
export const STRATEGY_TEXT_VARIABLES = ['position_entry_name', 'account_currency'] as const;

export type StrategyNumberVariable = (typeof STRATEGY_NUMBER_VARIABLES)[number];
export type StrategyTextVariable = (typeof STRATEGY_TEXT_VARIABLES)[number];
export type StrategyVariable = StrategyNumberVariable | StrategyTextVariable;

/**
 * The order engine the host supplies. OakScriptJS calls it in this order on each bar `i` of
 * `strategy.eachBar()`:
 *
 * 1. `processBar(i)`: fill the orders placed before bar `i` (at the open and inside the bar);
 * 2. the script runs at the close of bar `i`: order calls and variable reads;
 * 3. `processClose(i)`: after the script; with `process_orders_on_close`, fill the new market orders
 *    at the close.
 */
export interface StrategyEngine {
  processBar(bar: number): void;
  processClose(bar: number): void;
  entry(id: string, direction: StrategyDirection, options: StrategyEntryOptions): void;
  order(id: string, direction: StrategyDirection, options: StrategyEntryOptions): void;
  exit(id: string, options: StrategyExitOptions): void;
  close(id: string, options: StrategyCloseOptions): void;
  close_all(options: StrategyCloseAllOptions): void;
  cancel(id: string): void;
  cancel_all(): void;
  /** Current value of a `strategy.*` variable; undefined when the engine does not provide it. */
  get(variable: StrategyVariable): number | string | undefined;
  /** Open trade number `index` (0 = oldest); undefined when it does not exist. */
  openTrade(index: number): StrategyTrade | undefined;
  /** Closed trade number `index` (0 = oldest); undefined when it does not exist. */
  closedTrade(index: number): StrategyTrade | undefined;
  /** `strategy.risk.*` rules; optional. */
  risk?(rule: StrategyRiskRule): void;
  /** `strategy.default_entry_qty(fill_price)`; optional. */
  defaultEntryQty?(fillPrice: number): number;
  /**
   * The engine state at the end of a bar (orders, positions, trades, equity), for an incremental script run
   * (createScriptRun, #196); optional. With {@link restore}, a live update of a strategy calculates the newest bars
   * only: the engine of the next run gets the state of the last confirmed bar. Without them, every update is a full run.
   */
  save?(): unknown;
  /** Puts back a state given by {@link save} (on a new engine of the same script and bars). */
  restore?(state: unknown): void;
}
