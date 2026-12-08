/**
 * Linefill namespace: functions that fill the area between two lines (`linefill.*`).
 *
 * @remarks
 * A linefill colours the space between two lines and follows them when they move. It is deleted with either line,
 * and two lines share one linefill.
 *
 * @version 6
 */

import { Stamped, all as allDrawings, isDeleted, liveFillsOf, register, remove } from '../drawing/registry.js';
import type { Linefill, Line, color } from '../types/index.js';

/**
 * Fills the area between two lines with a colour and returns the linefill's handle. The fill follows the lines when
 * they move or extend, and is deleted when either line is deleted. Two lines have one linefill: when they already
 * have one, that linefill gets the new colour and is returned instead of a new one. An `na` line gives `na`.
 * The arguments can also be given by name in an object.
 * @param line1 - The first line.
 * @param line2 - The second line.
 * @param fillColor - Fill colour; a transparent one (`color.new(color.blue, 85)`) keeps the bars visible.
 *   Default: none.
 * @returns The linefill.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i !== c.n - 1) return;
 *   const top = line.new(c.i - 20, c.get(high, 20), c.i, c.high, { extend: extend.right });
 *   const bottom = line.new(c.i - 20, c.get(low, 20), c.i, c.low, { extend: extend.right });
 *   linefill.new(top, bottom, color.new(color.blue, 85));
 * });
 * ```
 */
export function new_linefill(line1: Line, line2: Line, fillColor?: color): Linefill {
  // PineScript: an na line gives an na linefill
  if (line1 === null || line1 === undefined || line2 === null || line2 === undefined) return null as unknown as Linefill;
  let found: Linefill | undefined;
  for (const fill of liveFillsOf(line1)) {
    const has = (l: Line): boolean => fill.line1 === l || fill.line2 === l;
    if (has(line2) && (!found || Touched.get(fill) > Touched.get(found))) found = fill;
  }
  if (found) {
    found.color = fillColor;
    Touched.set(found, ++touchCount);
    return found;
  }
  const fill = register('linefill', {
    line1,
    line2,
    color: fillColor
  });
  Touched.set(fill, ++touchCount);
  return fill;
}

/** Order in which the linefills were created or returned by `linefill.new` (the last one wins a lookup); 0 before. */
class Touched extends Stamped {
  #touch = 0;
  static get(fill: Linefill): number {
    return #touch in fill ? fill.#touch : 0;
  }
  static set(fill: Linefill, order: number): void {
    // The construction's value is used: a bundler drops a `new` whose result is unused and whose constructor only
    // writes to `this` (#224)
    const stamped = #touch in fill ? (fill as unknown as Touched) : new Touched(fill);
    stamped.#touch = order;
  }
}
let touchCount = 0;

/**
 * Returns the first line of a linefill, to read or move it.
 * @param id - The linefill.
 * @returns The first line given to `linefill.new()`.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lf = linefill.new(line.new(c.i - 5, c.high, c.i, c.high), line.new(c.i - 5, c.low, c.i, c.low));
 *   line.set_color(linefill.get_line1(lf), color.green);
 * });
 * ```
 */
export function get_line1(id: Linefill): Line {
  return id.line1;
}

/**
 * Returns the second line of a linefill, to read or move it.
 * @param id - The linefill.
 * @returns The second line given to `linefill.new()`.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lf = linefill.new(line.new(c.i - 5, c.high, c.i, c.high), line.new(c.i - 5, c.low, c.i, c.low));
 *   line.set_color(linefill.get_line2(lf), color.red);
 * });
 * ```
 */
export function get_line2(id: Linefill): Line {
  return id.line2;
}

/**
 * Changes the fill colour. Does nothing on a deleted linefill.
 * @param id - The linefill.
 * @param fillColor - New fill colour.
 * @returns The same linefill.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lf = linefill.new(line.new(c.i - 5, c.high, c.i, c.high), line.new(c.i - 5, c.low, c.i, c.low));
 *   linefill.set_color(lf, c.close > c.open ? color.new(color.green, 80) : color.new(color.red, 80));
 * });
 * ```
 */
export function set_color(id: Linefill, fillColor: color): Linefill {
  if (isDeleted(id)) return id;
  id.color = fillColor;
  return id;
}

/**
 * Removes the fill from the chart and from `linefill.all`; the two lines stay. Afterwards its setters do nothing;
 * deleting it again does nothing.
 * @param id - The linefill to delete; na (`undefined`) deletes nothing.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lf = linefill.new(line.new(c.i - 5, c.high, c.i, c.high), line.new(c.i - 5, c.low, c.i, c.low));
 *   if (c.close < c.open) linefill.delete(lf);
 * });
 * ```
 */
export function delete_linefill(id: Linefill): void {
  remove('linefill', id);
}


/**
 * Returns the linefills that are still on the chart, oldest first. The array is a copy.
 * (In a script, `linefill.all` is read as a value, without a call.)
 * @returns The live linefills in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) for (const lf of linefill.all) linefill.set_color(lf, color.new(color.gray, 80));
 * });
 * ```
 */
export function all(): Linefill[] {
  return allDrawings('linefill');
}

// Alias to match PineScript API
export { new_linefill as new };
export { delete_linefill as delete };
