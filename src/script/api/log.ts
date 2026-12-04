/**
 * @fileoverview The documented type of the `log` namespace of the script API (messages for the logs panel).
 * @module script/api/log
 */

/**
 * Messages for the app's logs panel, at three levels: `log.info`, `log.warning` and `log.error`. Use them to follow
 * values while you write a script. Inside `eachBar()` / `strategy.eachBar()` a call makes one message on the
 * current bar; at the top level of the script it makes one message on every bar. A run keeps its newest 10,000
 * messages.
 */
export interface LogNamespace {
  /**
   * Writes an information message to the logs panel, on the current bar inside a bar loop, on every bar at the top
   * level. With arguments, `message` is a pattern whose `{0}`, `{1}`... are replaced by the arguments, as in
   * `str.format()`; a Series argument gives its value on the bar.
   * @param message - The text, or a pattern with `{0}`, `{1}`... At the top level it can also be an array with one
   *   text per bar; a bar whose text is `undefined` gets no message.
   * @param args - Values for the placeholders of the pattern: numbers, texts, Series... Default: none.
   * @example
   * ```js
   * eachBar((c) => {
   *   if (c.i === c.n - 1) log.info("Last close {0}", c.close);
   * });
   * ```
   */
  info(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void;

  /**
   * Writes a warning message to the logs panel, on the current bar inside a bar loop, on every bar at the top
   * level. With arguments, `message` is a pattern whose `{0}`, `{1}`... are replaced by the arguments, as in
   * `str.format()`; a Series argument gives its value on the bar.
   * @param message - The text, or a pattern with `{0}`, `{1}`... At the top level it can also be an array with one
   *   text per bar; a bar whose text is `undefined` gets no message.
   * @param args - Values for the placeholders of the pattern: numbers, texts, Series... Default: none.
   * @example
   * ```js
   * eachBar((c) => {
   *   if (c.volume === 0) log.warning("No volume on bar {0}", c.i);
   * });
   * ```
   */
  warning(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void;

  /**
   * Writes an error message to the logs panel, on the current bar inside a bar loop, on every bar at the top level.
   * It does not stop the script. With arguments, `message` is a pattern whose `{0}`, `{1}`... are replaced by the
   * arguments, as in `str.format()`; a Series argument gives its value on the bar.
   * @param message - The text, or a pattern with `{0}`, `{1}`... At the top level it can also be an array with one
   *   text per bar; a bar whose text is `undefined` gets no message.
   * @param args - Values for the placeholders of the pattern: numbers, texts, Series... Default: none.
   * @example
   * ```js
   * eachBar((c) => {
   *   if (c.high < c.low) log.error("High below low on bar {0}", c.i);
   * });
   * ```
   */
  error(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void;
}
