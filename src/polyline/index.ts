/**
 * Polyline namespace: functions that draw shapes through many points (`polyline.*`).
 *
 * @remarks
 * A polyline joins a list of chart points with straight or curved segments, open or closed, and can fill the closed
 * shape: channels, patterns, zig-zags, curves. The `curved` flag goes to the renderer (`result.polylines` of the
 * script API), which draws the curve.
 *
 * @version 6
 */

import type { ChartPoint, Polyline, color } from '../types/index.js';
import { all as allDrawings, checkBarIndex, register, remove } from '../drawing/registry.js';

// Re-export the Polyline type for convenience
export type { Polyline };

// Internal counter for generating unique IDs
let polylineIdCounter = 0;

/**
 * Generates a unique ID for a polyline
 */
function generateId(): string {
  return `polyline_${++polylineIdCounter}`;
}

/**
 * Draws a shape through a list of chart points and returns its handle, to delete it later. The points are copied:
 * changing the array afterwards does not move the polyline. With `xloc.bar_index` the x of a point is its `index`,
 * with `xloc.bar_time` its `time`. The arguments after `points` can also be given by name in an object. Polylines
 * above `max_polylines_count` (default 50) are deleted oldest first.
 * @param points - The points, in drawing order (`chart.point.from_index(...)`, `chart.point.now()`...).
 * @param curved - When true, the segments are curves through the points instead of straight lines. Default: false.
 * @param closed - When true, the last point is joined back to the first one. Default: false.
 * @param xloc - What the x coordinates of the points are: `xloc.bar_index`, `xloc.bar_time` or `xloc.pane`.
 *   Default: `xloc.bar_index`.
 * @param line_color - Colour of the segments. Default: blue (#2962FF).
 * @param fill_color - Colour that fills the inside of the shape. Default: none.
 * @param line_style - `line.style_solid`, `line.style_dotted` or `line.style_dashed`. Default: `line.style_solid`.
 * @param line_width - Width of the segments in pixels; a width under 1 is drawn as 1. Default: 1.
 * @param force_overlay - When true, the polyline is drawn on the price pane even if the script has its own pane.
 *   Default: false.
 * @param yloc - What the prices of the points are: `yloc.price` (prices) or `yloc.pane` (percents of the pane's height,
 *   0 bottom edge, 100 top edge; not a PineScript value). Default: `yloc.price`.
 * @returns The new polyline.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i !== c.n - 1) return;
 *   const points = [0, 1, 2, 3, 4].map((k) => chart.point.from_index(c.i - k * 5, c.get(close, k * 5)));
 *   polyline.new(points, { curved: true, line_color: color.orange, line_width: 2 });
 * });
 * ```
 */
export function new_polyline(
  points: ChartPoint[],
  curved: boolean = false,
  closed: boolean = false,
  xloc: 'bar_index' | 'bar_time' | 'pane' = 'bar_index',
  line_color: color = '#2962FF',
  fill_color: color | null = null,
  line_style: 'solid' | 'dotted' | 'dashed' = 'solid',
  line_width: number = 1,
  force_overlay: boolean = false,
  yloc: 'price' | 'pane' = 'price'
): Polyline {
  // Validate line_width is positive
  if (line_width < 1) {
    console.warn('polyline.new(): line_width must be at least 1. Using 1.');
    line_width = 1;
  }

  if (xloc === 'bar_index') for (const point of points) if (point.index !== null) checkBarIndex('polyline.new', 'points', point.index, xloc);

  const polyline: Polyline = {
    id: generateId(),
    points: [...points], // Create a copy of the points array
    curved,
    closed,
    xloc,
    yloc,
    line_color,
    fill_color,
    line_style,
    line_width,
    force_overlay,
  };

  return register('polyline', polyline);
}

/**
 * Removes the polyline from the chart and from `polyline.all`. Deleting it again does nothing.
 * @param id - The polyline to delete; na (`undefined`) deletes nothing.
 * @example
 * ```js
 * eachBar((c) => {
 *   const p = polyline.new([chart.point.from_index(c.i - 5, c.get(low, 5)), chart.point.now(c.high)]);
 *   if (c.i < c.n - 1) polyline.delete(p); // keep only the polyline of the last bar
 * });
 * ```
 */
export function delete_polyline(id: Polyline): void {
  remove('polyline', id);
}

/**
 * Returns the polylines that are still on the chart, oldest first, as `polyline.all` does. The array is a copy.
 * @returns The live polylines in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1 && polyline.get_all().length > 10) polyline.delete(polyline.get_all()[0]);
 * });
 * ```
 */
export function get_all(): readonly Polyline[] {
  return allDrawings('polyline');
}

/**
 * Returns the polylines that are still on the chart, oldest first. The array is a copy.
 * (In a script, `polyline.all` is read as a value, without a call.)
 * @returns The live polylines in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) for (const p of polyline.all) polyline.delete(p);
 * });
 * ```
 */
export function all(): Polyline[] {
  return allDrawings('polyline');
}

/**
 * Deletes every live polyline at once.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) polyline.clear_all();
 * });
 * ```
 */
export function clear_all(): void {
  for (const p of allDrawings('polyline')) remove('polyline', p);
}

/**
 * Starts the numbering of the polyline ids again from 1 (the `id` of the next polyline is "polyline_1"). Meant for
 * tests; a script has no use for it.
 */
export function reset_id_counter(): void {
  polylineIdCounter = 0;
}

// Aliases to match PineScript API
export { new_polyline as new };
export { delete_polyline as delete };
