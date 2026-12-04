/**
 * @fileoverview The documented type of the `color` namespace of the script API (colour constants and functions).
 * @module script/api/color
 */

import type { Series } from '../../runtime/series.js';

/**
 * Colours for plots, fills, backgrounds, bars and drawings: named colour constants (`color.red`, `color.teal`...)
 * and functions that build a colour (`color.rgb`, `color.new`), read its parts (`color.r`, `color.t`) or choose one
 * per bar (`color.when`, `color.from_gradient`). A colour is a text ("#2962FF", "rgba(41, 98, 255, 0.5)");
 * transparency goes from 0 (opaque) to 100 (invisible). A missing colour (na) is `undefined`.
 */
export interface ColorNamespace {
  // ── Building colours ───────────────────────────────────────────────────────

  /**
   * Makes a colour from its red, green and blue parts, with an optional transparency.
   * A part is clamped to 0-255 and a fraction is truncated; a `NaN` part counts as 0.
   * @param red - Red part, 0-255.
   * @param green - Green part, 0-255.
   * @param blue - Blue part, 0-255.
   * @param transp - Transparency, 0 (opaque) to 100 (invisible), clamped to that range; `NaN` is invisible.
   *   Default: 0.
   * @returns The colour as "rgb(r, g, b)", or "rgba(r, g, b, alpha)" when it is transparent.
   * @example
   * ```js
   * const orange = color.rgb(255, 140, 0);
   * plot(close, "Close", { color: orange });
   * ```
   */
  rgb(red: number, green: number, blue: number, transp?: number): string;

  /**
   * Makes a colour from a hexadecimal text "RRGGBB" ("#" optional), with an optional transparency.
   * @param hex - The colour as six hexadecimal digits, e.g. "#FF9800" or "ff9800".
   * @param transp - Transparency, 0 (opaque) to 100 (invisible). Default: 0.
   * @returns The colour as "rgb(r, g, b)" or "rgba(r, g, b, alpha)".
   * @example
   * ```js
   * plot(close, "Close", { color: color.from_hex("#FF9800", 20) });
   * ```
   */
  from_hex(hex: string, transp?: number): string;

  /**
   * The same colour with another transparency: use it for fills and backgrounds you can see through.
   * Its red, green and blue parts are kept, its own transparency is replaced. A missing colour (`undefined`) gives
   * black with that transparency.
   * @param baseColor - The colour to start from: a constant such as `color.red`, a "#RRGGBB" or "rgb(...)" text.
   * @param transp - The new transparency, 0 (opaque) to 100 (invisible), clamped to that range; `NaN` is invisible.
   * @returns The colour with the new transparency.
   * @example
   * ```js
   * bgcolor(color.when(close.gt(open), color.new(color.green, 85)));
   * ```
   */
  'new'(baseColor: string | number | null | undefined, transp: number): string;

  /**
   * Another name of `color.new()`: the same colour with another transparency.
   * @param baseColor - The colour to start from.
   * @param transp - The new transparency, 0 (opaque) to 100 (invisible).
   * @returns The colour with the new transparency.
   * @example
   * ```js
   * const shade = color.new_color(color.blue, 70);
   * ```
   */
  new_color(baseColor: string | number | null | undefined, transp: number): string;

  /**
   * The colour faded by `amount`, from 0 (unchanged) to 1 (invisible): `color.fade(color.red, 0.8)` is
   * `color.new(color.red, 80)`.
   * @param c - The colour to fade.
   * @param amount - How much to fade it: 0 (unchanged) to 1 (invisible). A value outside 0-1 throws.
   * @returns The faded colour.
   * @example
   * ```js
   * bgcolor(color.when(close.lt(open), color.fade(color.red, 0.9)));
   * ```
   */
  fade(c: string, amount: number): string;

  // ── Choosing a colour per bar ──────────────────────────────────────────────

  /**
   * One colour per bar, picked by a condition: `colorTrue` on the bars where `cond` holds (not 0 and not NaN),
   * `colorFalse` on the others. Pass the result as the `color` of `plot()`, `fill()`, `bgcolor()` or `barcolor()`.
   * @param cond - The condition: a Series of 1 / 0, e.g. `close.gt(open)`.
   * @param colorTrue - Colour of the bars where the condition holds.
   * @param colorFalse - Colour of the other bars.
   * @returns An array with one colour per bar.
   * @example
   * ```js
   * plot(close, "Close", { color: color.when(close.gt(open), color.green, color.red) });
   * ```
   */
  when(cond: Series, colorTrue: string, colorFalse: string): string[];
  /**
   * One colour per bar, picked by a condition: `colorTrue` on the bars where `cond` holds (not 0 and not NaN), no
   * colour (`undefined`) on the others, which `bgcolor()` and `barcolor()` leave as they are.
   * @param cond - The condition: a Series of 1 / 0, e.g. `close.gt(open)`.
   * @param colorTrue - Colour of the bars where the condition holds.
   * @param colorFalse - Colour of the other bars. Default: none (`undefined`).
   * @returns An array with one colour, or `undefined`, per bar.
   * @example
   * ```js
   * bgcolor(color.when(ta.rsi(close, 14).gt(70), color.new(color.red, 85)));
   * ```
   */
  when(cond: Series, colorTrue: string, colorFalse?: string): Array<string | undefined>;

  /**
   * A colour between two colours, in proportion to where `value` lies between `bottom_value` and `top_value`
   * (with numbers: one colour). `bottom_color` at or below the bottom, `top_color` at or above the top, a mix in
   * between. A `NaN` value or limit, or equal limits, give a fully transparent colour; limits in the wrong order give
   * `bottom_color`.
   * @param value - The value that sets the position in the gradient.
   * @param bottom_value - The value that gets `bottom_color`.
   * @param top_value - The value that gets `top_color`.
   * @param bottom_color - Colour at the bottom; a missing colour (`undefined`) counts as fully transparent.
   * @param top_color - Colour at the top; a missing colour (`undefined`) counts as fully transparent.
   * @returns The colour of that position.
   * @example
   * ```js
   * const mid = color.from_gradient(50, 0, 100, color.red, color.green);
   * ```
   */
  from_gradient(
    value: number,
    bottom_value: number,
    top_value: number,
    bottom_color: string | null | undefined,
    top_color: string | null | undefined
  ): string;
  /**
   * One colour per bar, between two colours, in proportion to where `value` lies between `bottom_value` and
   * `top_value` on that bar. Use it to shade a plot or a background by an oscillator. Any argument can be a Series
   * (a colour: an array with one colour per bar, as made by `color.when`); with only numbers and colours it gives one
   * colour. Same rules as the number form on each bar.
   * @param value - The value that sets the position in the gradient: a Series or a number.
   * @param bottom_value - The value that gets `bottom_color`: a Series or a number.
   * @param top_value - The value that gets `top_color`: a Series or a number.
   * @param bottom_color - Colour at the bottom, or one colour per bar.
   * @param top_color - Colour at the top, or one colour per bar.
   * @returns An array with one colour per bar (one colour when no argument varies per bar).
   * @example
   * ```js
   * const rsi = ta.rsi(close, 14);
   * plot(rsi, "RSI", { color: color.from_gradient(rsi, 30, 70, color.red, color.green) });
   * ```
   */
  from_gradient(
    value: number | Series,
    bottom_value: number | Series,
    top_value: number | Series,
    bottom_color: string | null | undefined | readonly (string | null | undefined)[],
    top_color: string | null | undefined | readonly (string | null | undefined)[]
  ): string | string[];

  // ── Reading a colour ───────────────────────────────────────────────────────

  /**
   * The red part of a colour.
   * @param clr - The colour, e.g. `color.orange` or "#FF9800".
   * @returns The red part, 0-255.
   * @example
   * ```js
   * const red = color.r(color.orange);
   * ```
   */
  r(clr: string | number): number;

  /**
   * The green part of a colour.
   * @param clr - The colour, e.g. `color.orange` or "#FF9800".
   * @returns The green part, 0-255.
   * @example
   * ```js
   * const green = color.g(color.orange);
   * ```
   */
  g(clr: string | number): number;

  /**
   * The blue part of a colour.
   * @param clr - The colour, e.g. `color.orange` or "#FF9800".
   * @returns The blue part, 0-255.
   * @example
   * ```js
   * const blue = color.b(color.orange);
   * ```
   */
  b(clr: string | number): number;

  /**
   * The transparency of a colour, a whole number from 0 (opaque) to 100 (invisible). A missing colour (`undefined`)
   * gives 100.
   * @param clr - The colour.
   * @returns The transparency, 0-100.
   * @example
   * ```js
   * const lighter = color.new(color.blue, Math.min(color.t(color.blue) + 50, 100));
   * ```
   */
  t(clr: string | number | null | undefined): number;

  // ── Colour constants ───────────────────────────────────────────────────────

  /** Aqua, "#00BCD4". */
  readonly aqua: '#00BCD4';
  /** Black (a dark grey-blue), "#363A45". */
  readonly black: '#363A45';
  /** Blue, "#2962FF": the default colour of `plot()`. */
  readonly blue: '#2962FF';
  /** Fuchsia, "#E040FB". */
  readonly fuchsia: '#E040FB';
  /** Gray, "#787B86". */
  readonly gray: '#787B86';
  /** Green, "#4CAF50". */
  readonly green: '#4CAF50';
  /** Lime (a bright green), "#00E676". */
  readonly lime: '#00E676';
  /** Maroon, "#880E4F". */
  readonly maroon: '#880E4F';
  /** Navy, "#311B92". */
  readonly navy: '#311B92';
  /** Olive, "#808000". */
  readonly olive: '#808000';
  /** Orange, "#FF9800". */
  readonly orange: '#FF9800';
  /** Purple, "#9C27B0". */
  readonly purple: '#9C27B0';
  /** Red, "#F23645". */
  readonly red: '#F23645';
  /** Silver (a light grey), "#B2B5BE". */
  readonly silver: '#B2B5BE';
  /** Teal, "#089981". */
  readonly teal: '#089981';
  /** White, "#FFFFFF". */
  readonly white: '#FFFFFF';
  /** Yellow, "#FDD835". */
  readonly yellow: '#FDD835';
}
