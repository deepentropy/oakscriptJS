/**
 * Label namespace: functions that create, read, change and delete label drawings (`label.*`).
 *
 * @remarks
 * A label is a text box or a shape at one point of the chart: a bar index (`xloc.bar_index`, the default), a UNIX
 * time in ms (`xloc.bar_time`) or a percent of the pane's width (`xloc.pane`), and a price, a percent of the pane's
 * height (`yloc.pane`), or above / below the bar with `yloc.abovebar` / `yloc.belowbar`.
 *
 * @version 6
 */

import { all as allDrawings, checkBarIndex, isDeleted, register, remove } from '../drawing/registry.js';
import type { ChartPoint, Label, color } from '../types/index.js';

type LabelXloc = 'bar_index' | 'bar_time' | 'pane';
type LabelYloc = 'price' | 'abovebar' | 'belowbar' | 'pane';
type LabelStyle = NonNullable<Label['style']>;

/**
 * Draws a label at a chart point and returns its handle, to change or delete it later.
 * With `xloc.bar_index` the x of the point is its `index`, with `xloc.bar_time` its `time`. Labels above
 * `max_labels_count` (default 50) are deleted oldest first.
 * @param point - Where the label points (`chart.point.now()`, `chart.point.from_index(...)`...).
 * @param text - Text of the label; `\n` starts a new line. Default: "".
 * @param xloc - What the x coordinate is: `xloc.bar_index`, `xloc.bar_time` or `xloc.pane`. Default: `xloc.bar_index`.
 * @param yloc - `yloc.price` (at the point's price), `yloc.abovebar` or `yloc.belowbar` (above the high / below the
 *   low of the bar), or `yloc.pane` (the point's price is a percent of the pane's height, 0 bottom edge, 100 top
 *   edge; not a PineScript value). Default: `yloc.price`.
 * @param labelColor - Colour of the label box or shape. Default: blue (#2962FF).
 * @param style - `label.style_label_down`, `label.style_label_up`, `label.style_label_left`... or a shape style
 *   (`label.style_circle`, `label.style_triangleup`...). Default: `label.style_label_down`.
 * @param textcolor - Text colour. Default: white.
 * @param size - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in points.
 *   Default: `size.normal`.
 * @param textalign - Alignment of the text lines: `text.align_left`, `text.align_center` or `text.align_right`.
 *   Default: `text.align_center`.
 * @param tooltip - Text shown when the pointer is over the label. Default: none.
 * @param text_font_family - `font.family_default` or `font.family_monospace`. Default: `font.family_default`.
 * @param force_overlay - When true, the label is drawn on the price pane even if the script has its own pane.
 *   Default: false.
 * @param text_formatting - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
 *   Default: `text.format_none`.
 * @returns The new label.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) label.new(chart.point.now(c.high), "Last", { style: label.style_label_down });
 * });
 * ```
 */
export function new_label(
  point: ChartPoint,
  text?: string,
  xloc?: LabelXloc,
  yloc?: LabelYloc,
  labelColor?: color,
  style?: LabelStyle,
  textcolor?: color,
  size?: string | number,
  textalign?: 'left' | 'center' | 'right',
  tooltip?: string,
  text_font_family?: 'default' | 'monospace',
  force_overlay?: boolean,
  text_formatting?: number
): Label;
/**
 * Draws a label at (x, y) and returns its handle, to change or delete it later.
 * Inside `eachBar` a Series argument is read on the current bar; the optional arguments can also be given by name in
 * an object after the coordinates. A bar index x is rounded down. Labels above `max_labels_count` (default 50) are
 * deleted oldest first.
 * @param x - A bar index, a UNIX time in ms (`xloc.bar_time`) or a percent of the pane's width (`xloc.pane`).
 * @param y - Price of the label (a percent of the pane's height with `yloc.pane`; not used with `yloc.abovebar` /
 *   `yloc.belowbar`).
 * @param text - Text of the label; `\n` starts a new line. Default: "".
 * @param xloc - What the x coordinate is: `xloc.bar_index`, `xloc.bar_time` or `xloc.pane`. Default: `xloc.bar_index`.
 * @param yloc - `yloc.price` (at `y`), `yloc.abovebar` or `yloc.belowbar` (above the high / below the low of the
 *   bar), or `yloc.pane` (`y` is a percent of the pane's height, 0 bottom edge, 100 top edge; not a PineScript value).
 *   Default: `yloc.price`.
 * @param labelColor - Colour of the label box or shape. Default: blue (#2962FF).
 * @param style - `label.style_label_down`, `label.style_label_up`, `label.style_label_left`... or a shape style
 *   (`label.style_circle`, `label.style_triangleup`...). Default: `label.style_label_down`.
 * @param textcolor - Text colour. Default: white.
 * @param size - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in points.
 *   Default: `size.normal`.
 * @param textalign - Alignment of the text lines: `text.align_left`, `text.align_center` or `text.align_right`.
 *   Default: `text.align_center`.
 * @param tooltip - Text shown when the pointer is over the label. Default: none.
 * @param text_font_family - `font.family_default` or `font.family_monospace`. Default: `font.family_default`.
 * @param force_overlay - When true, the label is drawn on the price pane even if the script has its own pane.
 *   Default: false.
 * @param text_formatting - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
 *   Default: `text.format_none`.
 * @returns The new label.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) label.new(c.i, c.high, "Last", { color: color.gray, textcolor: color.white });
 * });
 * ```
 */
export function new_label(
  x: number,
  y: number,
  text?: string,
  xloc?: LabelXloc,
  yloc?: LabelYloc,
  labelColor?: color,
  style?: LabelStyle,
  textcolor?: color,
  size?: string | number,
  textalign?: 'left' | 'center' | 'right',
  tooltip?: string,
  text_font_family?: 'default' | 'monospace',
  force_overlay?: boolean,
  text_formatting?: number
): Label;
export function new_label(...args: unknown[]): Label {
  let x: number, y: number, rest: unknown[];
  if (typeof args[0] === 'object' && args[0] !== null) {
    const point = args[0] as ChartPoint;
    rest = args.slice(1);
    x = pointX(point, (rest[1] as LabelXloc | undefined) ?? 'bar_index');
    y = point.price;
  } else {
    [x, y] = args as [number, number];
    rest = args.slice(2);
  }
  const [text, xloc, yloc, labelColor, style, textcolor, size, textalign, tooltip, text_font_family,
    force_overlay, text_formatting] = rest as [
    string?, LabelXloc?, LabelYloc?, color?, LabelStyle?, color?, (string | number)?,
    ('left' | 'center' | 'right')?, string?, ('default' | 'monospace')?, boolean?, number?,
  ];
  x = checkBarIndex('label.new', 'x', x, xloc);
  return register('label', {
    x,
    y,
    xloc: xloc ?? 'bar_index',
    yloc: yloc ?? 'price',
    // a label without text has the text "" (label.get_text gives "")
    text: text ?? '',
    tooltip,
    color: labelColor,
    style,
    textcolor,
    size,
    textalign,
    text_font_family,
    force_overlay: force_overlay ?? false,
    text_formatting,
  });
}

/**
 * Returns the x coordinate of the label.
 * @param id - The label.
 * @returns A bar index, a UNIX time in ms or a pane percent, by the label's xloc; NaN for a deleted label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i - 5, c.high, "Pivot");
 *   const age = c.i - label.get_x(lb); // 5
 * });
 * ```
 */
export function get_x(id: Label): number {
  return id.x;
}

/**
 * Returns the price of the label.
 * @param id - The label.
 * @returns The label's price; NaN for a deleted label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "High");
 *   const above = c.close > label.get_y(lb);
 * });
 * ```
 */
export function get_y(id: Label): number {
  return id.y;
}

/**
 * Returns the text of the label.
 * @param id - The label.
 * @returns The label text ("" when it was created without one).
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Up");
 *   if (label.get_text(lb) === "Up") label.set_color(lb, color.green);
 * });
 * ```
 */
export function get_text(id: Label): string | undefined {
  return id.text;
}

/**
 * Makes a new label with the same position, text and style as `id` (it counts toward `max_labels_count`).
 * Changing the copy does not change the original.
 * @param id - The label to copy.
 * @returns The new label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Mark");
 *   label.set_y(label.copy(lb), c.low); // the same label at the low
 * });
 * ```
 */
export function copy(id: Label): Label {
  return register('label', { ...id });
}

// =============================================================================
// POSITION SETTERS
// =============================================================================

/**
 * Moves the label to another x. Does nothing on a deleted label.
 * @param id - The label.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the label's xloc. A bar index is rounded down.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Next");
 *   label.set_x(lb, c.i + 5);
 * });
 * ```
 */
export function set_x(id: Label, x: number): Label {
  if (isDeleted(id)) return id;
  x = checkBarIndex('label.set_x', 'x', x, id.xloc);
  id.x = x;
  return id;
}

/**
 * Moves the label to another price. Does nothing on a deleted label.
 * @param id - The label.
 * @param y - New price.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Low");
 *   label.set_y(lb, c.low);
 * });
 * ```
 */
export function set_y(id: Label, y: number): Label {
  if (isDeleted(id)) return id;
  id.y = y;
  return id;
}

/**
 * Moves the label to another x and price. Does nothing on a deleted label.
 * @param id - The label.
 * @param x - New x: a bar index, a UNIX time in ms or a pane percent, by the label's xloc. A bar index is rounded down.
 * @param y - New price.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i - 1, c.get(close, 1), "Close");
 *   label.set_xy(lb, c.i, c.close);
 * });
 * ```
 */
export function set_xy(id: Label, x: number, y: number): Label {
  if (isDeleted(id)) return id;
  x = checkBarIndex('label.set_x', 'x', x, id.xloc);
  id.x = x;
  id.y = y;
  return id;
}

/**
 * Changes what the label's x coordinate is and sets it in that unit. Does nothing on a deleted label.
 * @param id - The label.
 * @param x - New x, in the unit of `xloc`.
 * @param xloc - `xloc.bar_index` (bar index), `xloc.bar_time` (UNIX time in ms) or `xloc.pane` (percent of the
 *   pane's width).
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Now");
 *   label.set_xloc(lb, c.get(time), xloc.bar_time);
 * });
 * ```
 */
export function set_xloc(id: Label, x: number, xloc: 'bar_index' | 'bar_time' | 'pane'): Label {
  if (isDeleted(id)) return id;
  id.x = x;
  id.xloc = xloc;
  return id;
}

/**
 * Sets how the label is placed vertically. Does nothing on a deleted label.
 * @param id - The label.
 * @param yloc - `yloc.price` (at the label's price), `yloc.abovebar` (above the bar's high), `yloc.belowbar`
 *   (below the bar's low) or `yloc.pane` (its y is a percent of the pane's height, 0 bottom edge, 100 top edge).
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.close, "Buy", { style: label.style_label_up });
 *   label.set_yloc(lb, yloc.belowbar);
 * });
 * ```
 */
export function set_yloc(id: Label, yloc: LabelYloc): Label {
  if (isDeleted(id)) return id;
  id.yloc = yloc;
  return id;
}

// =============================================================================
// CONTENT SETTERS
// =============================================================================

/**
 * Sets the text of the label. Does nothing on a deleted label.
 * @param id - The label.
 * @param text - New text; `\n` starts a new line.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "");
 *   label.set_text(lb, str.tostring(c.close, "#.##"));
 * });
 * ```
 */
export function set_text(id: Label, text: string): Label {
  if (isDeleted(id)) return id;
  id.text = text;
  return id;
}

/**
 * Sets the text shown when the pointer is over the label. Does nothing on a deleted label.
 * @param id - The label.
 * @param tooltip - New tooltip text.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "H");
 *   label.set_tooltip(lb, "High " + str.tostring(c.high));
 * });
 * ```
 */
export function set_tooltip(id: Label, tooltip: string): Label {
  if (isDeleted(id)) return id;
  id.tooltip = tooltip;
  return id;
}

// =============================================================================
// STYLING SETTERS
// =============================================================================

/**
 * Sets the colour of the label box or shape. Does nothing on a deleted label.
 * @param id - The label.
 * @param labelColor - New colour (`color.red`, `"#FF0000"`, `color.new(color.red, 50)`...).
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Bar");
 *   label.set_color(lb, c.close > c.open ? color.green : color.red);
 * });
 * ```
 */
export function set_color(id: Label, labelColor: color): Label {
  if (isDeleted(id)) return id;
  id.color = labelColor;
  return id;
}

/**
 * Sets the text colour of the label. Does nothing on a deleted label.
 * @param id - The label.
 * @param textColor - New text colour.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Note", { style: label.style_none });
 *   label.set_textcolor(lb, color.orange);
 * });
 * ```
 */
export function set_textcolor(id: Label, textColor: color): Label {
  if (isDeleted(id)) return id;
  id.textcolor = textColor;
  return id;
}

/**
 * Sets the label style: a box with a tip on one side, a box centred on the point, a shape, or text only.
 * Does nothing on a deleted label.
 * @param id - The label.
 * @param style - A `label.style_*` constant: `label.style_label_down`, `label.style_label_up`,
 *   `label.style_label_left`, `label.style_label_right`, `label.style_label_center`, the corner styles
 *   (`label.style_label_lower_left`...), the shapes (`label.style_circle`, `label.style_xcross`...),
 *   `label.style_text_outline` or `label.style_none`.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.low, "Low");
 *   label.set_style(lb, label.style_label_up);
 * });
 * ```
 */
export function set_style(
  id: Label,
  style: 'none' | 'xcross' | 'cross' | 'triangleup' | 'triangledown' | 'flag' | 'circle' |
        'arrowup' | 'arrowdown' | 'label_up' | 'label_down' | 'label_left' | 'label_right' |
        'label_lower_left' | 'label_lower_right' | 'label_upper_left' | 'label_upper_right' |
        'label_center' | 'square' | 'diamond' | 'text_outline'
): Label {
  if (isDeleted(id)) return id;
  id.style = style;
  return id;
}

/**
 * Sets the size of the label text (and of its shape for the shape styles). Does nothing on a deleted label.
 * @param id - The label.
 * @param size - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in points.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Big");
 *   label.set_size(lb, size.large);
 * });
 * ```
 */
export function set_size(id: Label, size: string | number): Label {
  if (isDeleted(id)) return id;
  id.size = size;
  return id;
}

/**
 * Sets how the lines of a multi-line text are aligned. Does nothing on a deleted label.
 * @param id - The label.
 * @param align - `text.align_left`, `text.align_center` or `text.align_right`.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Open\nClose");
 *   label.set_textalign(lb, text.align_left);
 * });
 * ```
 */
export function set_textalign(id: Label, align: 'left' | 'center' | 'right'): Label {
  if (isDeleted(id)) return id;
  id.textalign = align;
  return id;
}

/**
 * Sets the font family of the label text. Does nothing on a deleted label.
 * @param id - The label.
 * @param font - `font.family_default` or `font.family_monospace`.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, str.tostring(c.close, "0.00"));
 *   label.set_text_font_family(lb, font.family_monospace);
 * });
 * ```
 */
export function set_text_font_family(id: Label, font: 'default' | 'monospace'): Label {
  if (isDeleted(id)) return id;
  id.text_font_family = font;
  return id;
}

/**
 * Removes the label from the chart and from `label.all`. Afterwards its getters return NaN and its setters do
 * nothing; deleting it again does nothing.
 * @param id - The label to delete; na (`undefined`) deletes nothing.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Last");
 *   if (c.i < c.n - 1) label.delete(lb); // keep only the label of the last bar
 * });
 * ```
 */
export function delete_label(id: Label): void {
  remove('label', id);
}

/** x coordinate of a chart point for an object's xloc (`na` when the point has no such coordinate). */
function pointX(point: ChartPoint, xloc: 'bar_index' | 'bar_time' | 'pane'): number {
  const x = xloc === 'bar_time' ? point.time : point.index;
  return x ?? NaN;
}

/**
 * Returns the labels that are still on the chart, oldest first. The array is a copy.
 * (In a script, `label.all` is read as a value, without a call.)
 * @returns The live labels in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) for (const lb of label.all) label.set_textcolor(lb, color.yellow);
 * });
 * ```
 */
export function all(): Label[] {
  return allDrawings('label');
}

/**
 * Moves the label to a chart point: its `index` for a `xloc.bar_index` label, its `time` for a `xloc.bar_time` label
 * (NaN when the point has none), and its `price`. Does nothing on a deleted label.
 * @param id - The label.
 * @param point - The new position.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Here");
 *   label.set_point(lb, chart.point.now(c.low));
 * });
 * ```
 */
export function set_point(id: Label, point: ChartPoint): Label {
  if (isDeleted(id)) return id;
  id.x = pointX(point, id.xloc);
  id.y = point.price;
  return id;
}

/**
 * Makes the label text bold and / or italic. Does nothing on a deleted label.
 * @param id - The label.
 * @param formatting - `text.format_none`, `text.format_bold`, `text.format_italic`, or
 *   `text.format_bold + text.format_italic`.
 * @returns The same label.
 * @example
 * ```js
 * eachBar((c) => {
 *   const lb = label.new(c.i, c.high, "Signal");
 *   label.set_text_formatting(lb, text.format_bold);
 * });
 * ```
 */
export function set_text_formatting(id: Label, formatting: number): Label {
  if (isDeleted(id)) return id;
  id.text_formatting = formatting;
  return id;
}

// Script names: label.new / label.delete
export { new_label as new };
export { delete_label as delete };
