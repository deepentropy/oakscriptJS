/**
 * Line namespace: functions that create, read, change and delete line drawings (`line.*`).
 *
 * @remarks
 * A line joins two points. Its x coordinates are bar indexes (`xloc.bar_index`, the default), UNIX times in ms
 * (`xloc.bar_time`) or percents of the pane's width (`xloc.pane`); its y coordinates are prices. Besides drawing,
 * `line.get_price()` reads the price of a trend line on any bar, for breakout tests.
 *
 * @version 6
 */

import { all as allDrawings, checkBarIndex, isDeleted, register, remove } from '../drawing/registry.js';
import type { ChartPoint, Line, color } from '../types/index.js';

type LineXloc = 'bar_index' | 'bar_time' | 'pane';
type LineExtend = 'none' | 'left' | 'right' | 'both';
type LineYloc = 'price' | 'pane';
type LineStyle = 'solid' | 'dotted' | 'dashed' | 'arrow_left' | 'arrow_right' | 'arrow_both';

/**
 * Draws a line between two chart points and returns its handle, to change or delete it later.
 * With `xloc.bar_index` the x of a point is its `index`, with `xloc.bar_time` its `time`. Lines above
 * `max_lines_count` (default 50) are deleted oldest first.
 * @param first_point - Start of the line (`chart.point.from_index(...)`, `chart.point.now()`...).
 * @param second_point - End of the line.
 * @param xloc - What the x coordinates are: `xloc.bar_index`, `xloc.bar_time` or `xloc.pane`. Default: `xloc.bar_index`.
 * @param extend - Extends the line past its points: `extend.none`, `extend.left`, `extend.right` or `extend.both`.
 *   Default: `extend.none`.
 * @param lineColor - Line colour. Default: blue (#2962FF).
 * @param style - `line.style_solid`, `line.style_dotted`, `line.style_dashed`, `line.style_arrow_left`,
 *   `line.style_arrow_right` or `line.style_arrow_both`. Default: `line.style_solid`.
 * @param width - Line width in pixels. Default: 1.
 * @param force_overlay - When true, the line is drawn on the price pane even if the script has its own pane.
 *   Default: false.
 * @param yloc - What the y coordinates are: `yloc.price` (prices) or `yloc.pane` (percents of the pane's height, 0
 *   bottom edge, 100 top edge: the line stays at that height while the price scale moves; not a PineScript value).
 *   Default: `yloc.price`.
 * @returns The new line.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) line.new(chart.point.from_index(c.i - 20, c.get(low, 20)), chart.point.now(c.high));
 * });
 * ```
 */
export function new_line(
  first_point: ChartPoint,
  second_point: ChartPoint,
  xloc?: LineXloc,
  extend?: LineExtend,
  lineColor?: color,
  style?: LineStyle,
  width?: number,
  force_overlay?: boolean,
  yloc?: LineYloc
): Line;
/**
 * Draws a line from (x1, y1) to (x2, y2) and returns its handle, to change or delete it later.
 * Inside `eachBar` a Series argument is read on the current bar; the optional arguments can also be given by name in
 * an object after the coordinates. A bar index x is rounded down; it may be up to 500 bars after the last bar.
 * Lines above `max_lines_count` (default 50) are deleted oldest first.
 * @param x1 - x of the first point: a bar index, a UNIX time in ms (`xloc.bar_time`) or a percent of the pane's
 *   width (`xloc.pane`).
 * @param y1 - Price of the first point.
 * @param x2 - x of the second point, in the same unit as `x1`.
 * @param y2 - Price of the second point.
 * @param xloc - What the x coordinates are: `xloc.bar_index`, `xloc.bar_time` or `xloc.pane`. Default: `xloc.bar_index`.
 * @param extend - Extends the line past its points: `extend.none`, `extend.left`, `extend.right` or `extend.both`.
 *   Default: `extend.none`.
 * @param lineColor - Line colour. Default: blue (#2962FF).
 * @param style - `line.style_solid`, `line.style_dotted`, `line.style_dashed`, `line.style_arrow_left`,
 *   `line.style_arrow_right` or `line.style_arrow_both`. Default: `line.style_solid`.
 * @param width - Line width in pixels. Default: 1.
 * @param force_overlay - When true, the line is drawn on the price pane even if the script has its own pane.
 *   Default: false.
 * @param yloc - What the y coordinates are: `yloc.price` (prices) or `yloc.pane` (percents of the pane's height, 0
 *   bottom edge, 100 top edge: the line stays at that height while the price scale moves; not a PineScript value).
 *   Default: `yloc.price`.
 * @returns The new line.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) line.new(c.i - 20, c.get(low, 20), c.i, c.low, { color: "#2962FF", extend: extend.right });
 * });
 * ```
 */
export function new_line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  xloc?: LineXloc,
  extend?: LineExtend,
  lineColor?: color,
  style?: LineStyle,
  width?: number,
  force_overlay?: boolean,
  yloc?: LineYloc
): Line;
export function new_line(...args: unknown[]): Line {
  let x1: number, y1: number, x2: number, y2: number, rest: unknown[];
  if (typeof args[0] === 'object' && args[0] !== null) {
    const [p1, p2, ...others] = args as [ChartPoint, ChartPoint, ...unknown[]];
    const xloc = (others[0] as LineXloc | undefined) ?? 'bar_index';
    [x1, y1, x2, y2, rest] = [pointX(p1, xloc), p1.price, pointX(p2, xloc), p2.price, others];
  } else {
    [x1, y1, x2, y2] = args as [number, number, number, number];
    rest = args.slice(4);
  }
  const [xloc, extend, lineColor, style, width, force_overlay, yloc] = rest as [
    LineXloc?, LineExtend?, color?, LineStyle?, number?, boolean?, LineYloc?,
  ];
  x1 = checkBarIndex('line.new', 'x1', x1, xloc);
  x2 = checkBarIndex('line.new', 'x2', x2, xloc);
  return register('line', {
    x1,
    y1,
    x2,
    y2,
    xloc: xloc ?? 'bar_index',
    yloc: yloc ?? 'price',
    extend: extend ?? 'none',
    color: lineColor,
    style: style || 'solid',
    width: width ?? 1,
    force_overlay: force_overlay ?? false,
  });
}

/**
 * Returns the price of the line at a bar index, for example to test whether the close crossed a trend line.
 * The line is read as extended on both sides whatever its `extend`, so any bar has a price.
 * Only for lines placed with `xloc.bar_index`: other lines throw an error.
 * @param id - The line.
 * @param x - Bar index to read the price at.
 * @returns The price on the line at `x`; NaN for a vertical line (x1 equal to x2) or a deleted line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(high, 10), c.i - 1, c.get(high, 1));
 *   if (c.close > line.get_price(l, c.i)) label.new(c.i, c.high, "Break");
 * });
 * ```
 */
export function get_price(id: Line, x: number): number {
  const { x1, y1, x2, y2, xloc } = id;
  if (xloc !== 'bar_index') {
    throw new Error("'line.get_price' must be used with lines created using 'xloc=xloc.bar_index'.");
  }
  if (x2 === x1) return NaN;
  return y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
}

/**
 * Returns the x coordinate of the line's first point.
 * @param id - The line.
 * @returns A bar index, a UNIX time in ms or a pane percent, by the line's xloc; NaN for a deleted line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(low, 10), c.i, c.low);
 *   const length = c.i - line.get_x1(l); // 10
 * });
 * ```
 */
export function get_x1(id: Line): number {
  return id.x1;
}

/**
 * Returns the x coordinate of the line's second point.
 * @param id - The line.
 * @returns A bar index, a UNIX time in ms or a pane percent, by the line's xloc; NaN for a deleted line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(low, 10), c.i, c.low);
 *   const bars = line.get_x2(l) - line.get_x1(l); // 10
 * });
 * ```
 */
export function get_x2(id: Line): number {
  return id.x2;
}

/**
 * Returns the price of the line's first point.
 * @param id - The line.
 * @returns The price of the first point; NaN for a deleted line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(low, 10), c.i, c.low);
 *   const rising = c.low > line.get_y1(l);
 * });
 * ```
 */
export function get_y1(id: Line): number {
  return id.y1;
}

/**
 * Returns the price of the line's second point.
 * @param id - The line.
 * @returns The price of the second point; NaN for a deleted line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(low, 10), c.i, c.low);
 *   const change = line.get_y2(l) - line.get_y1(l);
 * });
 * ```
 */
export function get_y2(id: Line): number {
  return id.y2;
}

/**
 * Makes a new line with the same points and style as `id` (it counts toward `max_lines_count`).
 * Changing the copy does not change the original.
 * @param id - The line to copy.
 * @returns The new line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.high, c.i, c.high);
 *   line.set_y1(line.copy(l), c.low); // a second line from the same start bar, at the low
 * });
 * ```
 */
export function copy(id: Line): Line {
  return register('line', { ...id });
}

/**
 * Moves the x coordinate of the line's first point. Does nothing on a deleted line.
 * @param id - The line.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the line's xloc. A bar index is rounded down.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_x1(l, c.i - 20);
 * });
 * ```
 */
export function set_x1(id: Line, x: number): Line {
  if (isDeleted(id)) return id;
  x = checkBarIndex('line.set_x***', 'x1', x, id.xloc);
  id.x1 = x;
  return id;
}

/**
 * Moves the x coordinate of the line's second point. Does nothing on a deleted line.
 * @param id - The line.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the line's xloc. A bar index is rounded down.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_x2(l, c.i + 10); // reach 10 bars into the future
 * });
 * ```
 */
export function set_x2(id: Line, x: number): Line {
  if (isDeleted(id)) return id;
  x = checkBarIndex('line.set_x***', 'x2', x, id.xloc);
  id.x2 = x;
  return id;
}

/**
 * Moves the price of the line's first point. Does nothing on a deleted line.
 * @param id - The line.
 * @param y - New price.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_y1(l, c.get(low, 10));
 * });
 * ```
 */
export function set_y1(id: Line, y: number): Line {
  if (isDeleted(id)) return id;
  id.y1 = y;
  return id;
}

/**
 * Moves the price of the line's second point. Does nothing on a deleted line.
 * @param id - The line.
 * @param y - New price.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_y2(l, c.high);
 * });
 * ```
 */
export function set_y2(id: Line, y: number): Line {
  if (isDeleted(id)) return id;
  id.y2 = y;
  return id;
}

/**
 * Moves the line's first point (x and price). Does nothing on a deleted line.
 * @param id - The line.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the line's xloc. A bar index is rounded down.
 * @param y - New price.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_xy1(l, c.i - 20, c.get(low, 20));
 * });
 * ```
 */
export function set_xy1(id: Line, x: number, y: number): Line {
  if (isDeleted(id)) return id;
  x = checkBarIndex('line.set_x***', 'x1', x, id.xloc);
  id.x1 = x;
  id.y1 = y;
  return id;
}

/**
 * Moves the line's second point (x and price). Does nothing on a deleted line.
 * @param id - The line.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the line's xloc. A bar index is rounded down.
 * @param y - New price.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i - 1, c.low);
 *   line.set_xy2(l, c.i, c.close);
 * });
 * ```
 */
export function set_xy2(id: Line, x: number, y: number): Line {
  if (isDeleted(id)) return id;
  x = checkBarIndex('line.set_x***', 'x2', x, id.xloc);
  id.x2 = x;
  id.y2 = y;
  return id;
}

/**
 * Changes what the line's x coordinates are and sets both of them in that unit. Does nothing on a deleted line.
 * @param id - The line.
 * @param x1 - New x of the first point, in the unit of `xloc`.
 * @param x2 - New x of the second point, in the unit of `xloc`.
 * @param xloc - `xloc.bar_index` (bar indexes), `xloc.bar_time` (UNIX times in ms) or `xloc.pane` (percents of the
 *   pane's width).
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_xloc(l, c.get(time) - 3600000, c.get(time), xloc.bar_time);
 * });
 * ```
 */
export function set_xloc(id: Line, x1: number, x2: number, xloc: 'bar_index' | 'bar_time' | 'pane'): Line {
  if (isDeleted(id)) return id;
  id.x1 = x1;
  id.x2 = x2;
  id.xloc = xloc;
  return id;
}

/**
 * Sets whether the line continues past its points. Does nothing on a deleted line.
 * @param id - The line.
 * @param extend - `extend.none`, `extend.left`, `extend.right` or `extend.both`.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(low, 10), c.i, c.low);
 *   line.set_extend(l, extend.right);
 * });
 * ```
 */
export function set_extend(id: Line, extend: 'none' | 'left' | 'right' | 'both'): Line {
  if (isDeleted(id)) return id;
  id.extend = extend;
  return id;
}

/**
 * Sets the line colour. Does nothing on a deleted line.
 * @param id - The line.
 * @param lineColor - New colour (`color.red`, `"#FF0000"`, `color.new(color.red, 50)`...).
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.get(close, 10), c.i, c.close);
 *   line.set_color(l, c.close > c.get(close, 10) ? color.green : color.red);
 * });
 * ```
 */
export function set_color(id: Line, lineColor: color): Line {
  if (isDeleted(id)) return id;
  id.color = lineColor;
  return id;
}

/**
 * Sets the line style (solid, dotted, dashed, or with arrow heads). Does nothing on a deleted line.
 * @param id - The line.
 * @param style - `line.style_solid`, `line.style_dotted`, `line.style_dashed`, `line.style_arrow_left`,
 *   `line.style_arrow_right` or `line.style_arrow_both`.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_style(l, line.style_dashed);
 * });
 * ```
 */
export function set_style(id: Line, style: 'solid' | 'dotted' | 'dashed' | 'arrow_left' | 'arrow_right' | 'arrow_both'): Line {
  if (isDeleted(id)) return id;
  id.style = style;
  return id;
}

/**
 * Sets the line width. Does nothing on a deleted line.
 * @param id - The line.
 * @param width - New width in pixels.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_width(l, 3);
 * });
 * ```
 */
export function set_width(id: Line, width: number): Line {
  if (isDeleted(id)) return id;
  id.width = width;
  return id;
}

/**
 * Removes the line from the chart and from `line.all`. The linefills that use it are deleted too.
 * Afterwards its getters return NaN and its setters do nothing; deleting it again does nothing.
 * @param id - The line to delete; na (`undefined`) deletes nothing.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 1, c.get(close, 1), c.i, c.close);
 *   if (c.i < c.n - 1) line.delete(l); // keep only the line of the last bar
 * });
 * ```
 */
export function delete_line(id: Line): void {
  remove('line', id);
}

/** x coordinate of a chart point for an object's xloc (`na` when the point has no such coordinate). */
function pointX(point: ChartPoint, xloc: 'bar_index' | 'bar_time' | 'pane'): number {
  const x = xloc === 'bar_time' ? point.time : point.index;
  return x ?? NaN;
}

/**
 * Returns the lines that are still on the chart, oldest first. The array is a copy: later changes do not affect it.
 * (In a script, `line.all` is read as a value, without a call.)
 * @returns The live lines in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) for (const l of line.all) line.set_color(l, color.gray);
 * });
 * ```
 */
export function all(): Line[] {
  return allDrawings('line');
}

/**
 * Moves the line's first point to a chart point: its `index` for a `xloc.bar_index` line, its `time` for a
 * `xloc.bar_time` line (NaN when the point has none), and its `price`. Does nothing on a deleted line.
 * @param id - The line.
 * @param point - The new first point.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_first_point(l, chart.point.from_index(c.i - 20, c.get(low, 20)));
 * });
 * ```
 */
export function set_first_point(id: Line, point: ChartPoint): Line {
  if (isDeleted(id)) return id;
  id.x1 = pointX(point, id.xloc);
  id.y1 = point.price;
  return id;
}

/**
 * Moves the line's second point to a chart point (see `line.set_first_point`). Does nothing on a deleted line.
 * @param id - The line.
 * @param point - The new second point.
 * @returns The same line.
 * @example
 * ```js
 * eachBar((c) => {
 *   const l = line.new(c.i - 10, c.low, c.i, c.low);
 *   line.set_second_point(l, chart.point.now(c.high));
 * });
 * ```
 */
export function set_second_point(id: Line, point: ChartPoint): Line {
  if (isDeleted(id)) return id;
  id.x2 = pointX(point, id.xloc);
  id.y2 = point.price;
  return id;
}

// Script names: line.new / line.delete
export { new_line as new };
export { delete_line as delete };
