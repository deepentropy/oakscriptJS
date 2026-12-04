/**
 * @fileoverview The documented type of the `alert` global of the script API: the `alert()` call and its
 * `alert.freq_*` constants.
 * @module script/api/alert
 */

/**
 * `alert(message, freq)` sends an alert message to the app's alert engine, which fires the calls made on the live
 * (realtime) bar; `alert.freq_all`, `alert.freq_once_per_bar` and `alert.freq_once_per_bar_close` choose how often
 * it may fire.
 */
export interface AlertApi {
  /**
   * Sends an alert message. Inside `eachBar()` / `strategy.eachBar()` it is a call on the current bar (put it in an
   * `if`); at the top level of the script it is a call on every bar. The app fires the calls of the live bar for
   * the alerts that the user created on the script.
   * @param message - The alert text. At the top level it can also be an array with one text per bar; a bar whose
   *   text is `undefined` makes no call.
   * @param freq - How often the alert may fire: `alert.freq_all` (on every call), `alert.freq_once_per_bar` (the
   *   first call of each bar) or `alert.freq_once_per_bar_close` (when the bar closes). Another value throws.
   *   Default: `alert.freq_once_per_bar`.
   * @example
   * ```js
   * const up = ta.crossover(close, ta.sma(close, 20));
   * eachBar((c) => {
   *   if (c.get(up) === 1) alert("Close crossed above the average", alert.freq_once_per_bar_close);
   * });
   * ```
   */
  (
    message: string | ReadonlyArray<string | undefined>,
    freq?: 'all' | 'once_per_bar' | 'once_per_bar_close'
  ): void;

  /** Frequency for `alert()`: the alert fires on every call, several times per bar if need be. */
  readonly freq_all: 'all';

  /** Frequency for `alert()`: the alert fires on the first call of a bar only. The default. */
  readonly freq_once_per_bar: 'once_per_bar';

  /** Frequency for `alert()`: the alert fires only when the bar closes, if the call was made on it. */
  readonly freq_once_per_bar_close: 'once_per_bar_close';
}
