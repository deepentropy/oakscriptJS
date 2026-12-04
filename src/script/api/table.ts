/**
 * @fileoverview Documented type of the `table` script global: tables fixed at a place of the pane, their cells and
 * their look. Inside a bar loop a Series given for a number is read on the current bar.
 * @module script/api/table
 */

import type { Series } from '../../runtime/series.js';
import type { Table } from '../../types/index.js';
import type { TableCellArgs, TableNewArgs } from '../index.js';

/** A number, or a Series read on the current bar (inside a bar loop). */
type Numeric = number | Series;
/** A colour: `color.red`, `"#FF0000"`, `color.new(color.red, 50)`... */
type Colour = string;
/** Where a table sits in the pane (`position.*`). */
type TablePosition = Table['position'];
type HAlign = 'left' | 'center' | 'right';
type VAlign = 'top' | 'center' | 'bottom';
type FontFamily = 'default' | 'monospace';

/**
 * The `table` global: tables fixed at a place of the pane (they do not scroll with the bars), to show values,
 * statistics or a dashboard. Create one with `table.new()`, fill it with `table.cell()`. A column or row outside the
 * table is an error; on a deleted table the functions do nothing.
 */
export interface TableNamespace {
  /**
   * Creates a table fixed at a place of the pane (it does not scroll with the bars) and returns its handle; fill its
   * cells with `table.cell()`. A pane holds one table per position: a live table at the same position (with the same
   * `force_overlay`) is deleted. The arguments after `rows` can also be given by name in an object.
   * @param position - Where the table sits: `position.top_left`, `position.top_center`, `position.top_right`,
   *   `position.middle_left`, `position.middle_center`, `position.middle_right`, `position.bottom_left`,
   *   `position.bottom_center` or `position.bottom_right`.
   * @param columns - Number of columns.
   * @param rows - Number of rows.
   * @param bgcolor - Background colour of the whole table. Default: none (transparent).
   * @param frame_color - Colour of the outer frame. Default: none.
   * @param frame_width - Width of the outer frame in pixels. Default: 0 (no frame).
   * @param border_color - Colour of the lines between the cells. Default: none.
   * @param border_width - Width of the lines between the cells in pixels. Default: 0 (no lines).
   * @param force_overlay - When true, the table is drawn on the price pane even if the script has its own pane.
   *   Default: false.
   * @returns The new table.
   * @example
   * ```js
   * const t = table.new(position.top_right, 2, 1, color.new(color.black, 20));
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.cell(t, 0, 0, "Close", 0, 0, color.white);
   * });
   * ```
   */
  'new'(
    position: TablePosition,
    columns: Numeric,
    rows: Numeric,
    bgcolor?: Colour,
    frame_color?: Colour,
    frame_width?: Numeric,
    border_color?: Colour,
    border_width?: Numeric,
    force_overlay?: boolean
  ): Table;
  /**
   * Creates a table, with the arguments after `rows` given by name (see the first form).
   * @param position - Where the table sits (`position.top_right`, `position.bottom_left`...).
   * @param columns - Number of columns.
   * @param rows - Number of rows.
   * @param args - The other arguments by name: `bgcolor`, `frame_color`, `frame_width`, `border_color`,
   *   `border_width`, `force_overlay`.
   * @returns The new table.
   * @example
   * ```js
   * const t = table.new(position.bottom_left, 2, 3, { bgcolor: color.new(color.black, 20), border_width: 1 });
   * ```
   */
  'new'(position: TablePosition, columns: Numeric, rows: Numeric, args: TableNewArgs): Table;
  /**
   * Creates a table, with every argument given by name (see the first form).
   * @param args - `position`, `columns`, `rows`, and optionally `bgcolor`, `frame_color`, `frame_width`,
   *   `border_color`, `border_width`, `force_overlay`.
   * @returns The new table.
   * @example
   * ```js
   * const t = table.new({ position: position.top_center, columns: 3, rows: 1 });
   * ```
   */
  'new'(args: TableNewArgs): Table;
  /**
   * Creates a table, with its arguments by position only (`table.new()` also takes them by name).
   * @param position - Where the table sits (`position.top_right`, `position.bottom_left`...).
   * @param columns - Number of columns.
   * @param rows - Number of rows.
   * @param bgcolor - Background colour of the whole table. Default: none.
   * @param frame_color - Colour of the outer frame. Default: none.
   * @param frame_width - Width of the outer frame in pixels. Default: 0.
   * @param border_color - Colour of the lines between the cells. Default: none.
   * @param border_width - Width of the lines between the cells in pixels. Default: 0.
   * @param force_overlay - When true, the table is drawn on the price pane. Default: false.
   * @returns The new table.
   * @example
   * ```js
   * const t = table.new_table(position.top_right, 1, 1, color.gray);
   * ```
   */
  new_table(
    position: TablePosition,
    columns: Numeric,
    rows: Numeric,
    bgcolor?: Colour,
    frame_color?: Colour,
    frame_width?: Numeric,
    border_color?: Colour,
    border_width?: Numeric,
    force_overlay?: boolean
  ): Table;

  /**
   * Writes a cell of a table: its text and look. The properties not given get their default, so calling it again
   * replaces the whole cell; use `table.cell_set_*()` to change one property. A column or row outside the table is an
   * error; on a deleted table it does nothing. The arguments after `row` can also be given by name in an object.
   * @param table_id - The table (from `table.new()`).
   * @param column - Column of the cell, from 0 (left).
   * @param row - Row of the cell, from 0 (top).
   * @param text - Text of the cell; `\n` starts a new line. Default: "".
   * @param width - Width of the cell in percent of the pane's width; 0 fits the text. Default: 0.
   * @param height - Height of the cell in percent of the pane's height; 0 fits the text. Default: 0.
   * @param text_color - Text colour. Default: dark gray (#363A45).
   * @param text_halign - `text.align_left`, `text.align_center` or `text.align_right`. Default: `text.align_center`.
   * @param text_valign - `text.align_top`, `text.align_center` or `text.align_bottom`. Default: `text.align_center`.
   * @param text_size - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in
   *   points. Default: `size.auto`.
   * @param bgcolor - Background colour of the cell. Default: none (the table's background shows).
   * @param tooltip - Text shown when the pointer is over the cell. Default: none.
   * @param text_font_family - `font.family_default` or `font.family_monospace`. Default: `font.family_default`.
   * @param text_formatting - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
   *   Default: `text.format_none`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.bottom_right, 2, 1);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.cell(t, 1, 0, str.tostring(c.close, "#.##"), 0, 0, color.white, text.align_right);
   * });
   * ```
   */
  cell(
    table_id: Table,
    column: Numeric,
    row: Numeric,
    text?: string,
    width?: Numeric,
    height?: Numeric,
    text_color?: Colour,
    text_halign?: HAlign,
    text_valign?: VAlign,
    text_size?: string | number,
    bgcolor?: Colour,
    tooltip?: string,
    text_font_family?: FontFamily,
    text_formatting?: number
  ): void;
  /**
   * Writes a cell, with the arguments after `row` given by name (see the first form).
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param args - The other arguments by name: `text`, `width`, `height`, `text_color`, `text_halign`, `text_valign`,
   *   `text_size`, `bgcolor`, `tooltip`, `text_font_family`, `text_formatting`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, { text: "Trend", bgcolor: color.teal, text_color: color.white });
   * ```
   */
  cell(table_id: Table, column: Numeric, row: Numeric, args: TableCellArgs): void;
  /**
   * Writes a cell, with its text by position and the arguments after it by name (see the first form).
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param text - Text of the cell; `\n` starts a new line.
   * @param args - The other arguments by name: `width`, `height`, `text_color`, `text_halign`, `text_valign`,
   *   `text_size`, `bgcolor`, `tooltip`, `text_font_family`, `text_formatting`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Trend", { text_size: size.small, tooltip: "50-bar trend" });
   * ```
   */
  cell(table_id: Table, column: Numeric, row: Numeric, text: string, args: TableCellArgs): void;
  /**
   * Writes a cell, with every argument given by name (see the first form).
   * @param args - `table_id`, `column`, `row`, and optionally `text`, `width`, `height`, `text_color`,
   *   `text_halign`, `text_valign`, `text_size`, `bgcolor`, `tooltip`, `text_font_family`, `text_formatting`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell({ table_id: t, column: 0, row: 0, text: "Trend" });
   * ```
   */
  cell(args: TableCellArgs): void;

  /**
   * Changes the text of a cell and keeps its other properties. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - New text; `\n` starts a new line.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.cell_set_text(t, 0, 0, "Close " + str.tostring(c.close, "#.##"));
   * });
   * ```
   */
  cell_set_text(table_id: Table, column: Numeric, row: Numeric, value: string): void;
  /**
   * Changes the width of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - Width in percent of the pane's width; 0 fits the text.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Trend");
   * table.cell_set_width(t, 0, 0, 10);
   * ```
   */
  cell_set_width(table_id: Table, column: Numeric, row: Numeric, value: Numeric): void;
  /**
   * Changes the height of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - Height in percent of the pane's height; 0 fits the text.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Trend");
   * table.cell_set_height(t, 0, 0, 5);
   * ```
   */
  cell_set_height(table_id: Table, column: Numeric, row: Numeric, value: Numeric): void;
  /**
   * Changes the text colour of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - New text colour.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.cell_set_text_color(t, 0, 0, c.close > c.open ? color.green : color.red);
   * });
   * ```
   */
  cell_set_text_color(table_id: Table, column: Numeric, row: Numeric, value: Colour): void;
  /**
   * Changes the horizontal alignment of the text of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - `text.align_left`, `text.align_center` or `text.align_right`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Volume", { width: 15 });
   * table.cell_set_text_halign(t, 0, 0, text.align_left);
   * ```
   */
  cell_set_text_halign(table_id: Table, column: Numeric, row: Numeric, value: HAlign): void;
  /**
   * Changes the vertical alignment of the text of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - `text.align_top`, `text.align_center` or `text.align_bottom`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Volume", { height: 8 });
   * table.cell_set_text_valign(t, 0, 0, text.align_bottom);
   * ```
   */
  cell_set_text_valign(table_id: Table, column: Numeric, row: Numeric, value: VAlign): void;
  /**
   * Changes the text size of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in
   *   points.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Signal");
   * table.cell_set_text_size(t, 0, 0, size.large);
   * ```
   */
  cell_set_text_size(table_id: Table, column: Numeric, row: Numeric, value: string | number): void;
  /**
   * Changes the background colour of a cell. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - New background colour.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.cell_set_bgcolor(t, 0, 0, c.close > c.open ? color.teal : color.maroon);
   * });
   * ```
   */
  cell_set_bgcolor(table_id: Table, column: Numeric, row: Numeric, value: Colour): void;
  /**
   * Changes the tooltip of a cell: the text shown when the pointer is over it. A cell that was not written yet is
   * created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - Tooltip text.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "ATR");
   * table.cell_set_tooltip(t, 0, 0, "Average true range over 14 bars");
   * ```
   */
  cell_set_tooltip(table_id: Table, column: Numeric, row: Numeric, value: string): void;
  /**
   * Changes the font of a cell's text. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - `font.family_default` or `font.family_monospace`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "123.45");
   * table.cell_set_text_font_family(t, 0, 0, font.family_monospace);
   * ```
   */
  cell_set_text_font_family(
    table_id: Table,
    column: Numeric,
    row: Numeric,
    value: FontFamily
  ): void;
  /**
   * Makes a cell's text bold, italic, both or plain. A cell that was not written yet is created.
   * @param table_id - The table.
   * @param column - Column of the cell, from 0.
   * @param row - Row of the cell, from 0.
   * @param value - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.cell(t, 0, 0, "Summary");
   * table.cell_set_text_formatting(t, 0, 0, text.format_bold + text.format_italic);
   * ```
   */
  cell_set_text_formatting(table_id: Table, column: Numeric, row: Numeric, value: number): void;

  /**
   * Joins a block of cells into one cell, for a title over several columns for example. The merged cell shows the
   * content and look of its start (top-left) cell. Merging the same block again does nothing. A cell outside the
   * table, or an end before the start, is an error.
   * @param table_id - The table.
   * @param start_column - Column of the top-left cell of the block, from 0.
   * @param start_row - Row of the top-left cell of the block, from 0.
   * @param end_column - Column of the bottom-right cell of the block (not before `start_column`).
   * @param end_row - Row of the bottom-right cell of the block (not before `start_row`).
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 2, 2);
   * table.cell(t, 0, 0, "Daily stats");
   * table.merge_cells(t, 0, 0, 1, 0); // the title spans both columns
   * ```
   */
  merge_cells(
    table_id: Table,
    start_column: Numeric,
    start_row: Numeric,
    end_column: Numeric,
    end_row: Numeric
  ): void;
  /**
   * Empties a block of cells (text and look), and removes the merges that start inside it. Without an end, only the
   * start cell is cleared. A cell outside the table is an error.
   * @param table_id - The table.
   * @param start_column - Column of the top-left cell of the block, from 0.
   * @param start_row - Row of the top-left cell of the block, from 0.
   * @param end_column - Column of the bottom-right cell of the block. Default: `start_column`.
   * @param end_row - Row of the bottom-right cell of the block. Default: `start_row`.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 3, 3);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.clear(t, 0, 0, 2, 2); // empty all nine cells
   * });
   * ```
   */
  clear(
    table_id: Table,
    start_column: Numeric,
    start_row: Numeric,
    end_column?: Numeric,
    end_row?: Numeric
  ): void;

  /**
   * Moves the table to another place of the pane. A live table already at that position (with the same
   * `force_overlay`) is deleted. Does nothing on a deleted table.
   * @param table_id - The table.
   * @param position - New place: `position.top_left`, `position.top_center`, `position.top_right`,
   *   `position.middle_left`, `position.middle_center`, `position.middle_right`, `position.bottom_left`,
   *   `position.bottom_center` or `position.bottom_right`.
   * @returns Nothing.
   * @example
   * ```js
   * const where = input.string("Top right", "Table", { options: ["Top right", "Bottom left"] });
   * const t = table.new(position.top_right, 1, 1);
   * if (where === "Bottom left") table.set_position(t, position.bottom_left);
   * ```
   */
  set_position(table_id: Table, position: TablePosition): void;
  /**
   * Changes the background colour of the whole table (cells with their own background keep it). Does nothing on a
   * deleted table.
   * @param table_id - The table.
   * @param value - New background colour.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * eachBar((c) => {
   *   if (c.i === c.n - 1) table.set_bgcolor(t, c.close > c.open ? color.new(color.green, 80) : color.new(color.red, 80));
   * });
   * ```
   */
  set_bgcolor(table_id: Table, value: Colour): void;
  /**
   * Changes the colour of the outer frame of the table. Does nothing on a deleted table.
   * @param table_id - The table.
   * @param value - New frame colour.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1, { frame_width: 1 });
   * table.set_frame_color(t, color.gray);
   * ```
   */
  set_frame_color(table_id: Table, value: Colour): void;
  /**
   * Changes the width of the outer frame of the table. Does nothing on a deleted table.
   * @param table_id - The table.
   * @param value - New frame width in pixels; 0 hides the frame.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1, { frame_color: color.gray });
   * table.set_frame_width(t, 2);
   * ```
   */
  set_frame_width(table_id: Table, value: Numeric): void;
  /**
   * Changes the colour of the lines between the cells. Does nothing on a deleted table.
   * @param table_id - The table.
   * @param value - New border colour.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 2, 2, { border_width: 1 });
   * table.set_border_color(t, color.silver);
   * ```
   */
  set_border_color(table_id: Table, value: Colour): void;
  /**
   * Changes the width of the lines between the cells. Does nothing on a deleted table.
   * @param table_id - The table.
   * @param value - New border width in pixels; 0 hides the lines.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 2, 2, { border_color: color.silver });
   * table.set_border_width(t, 1);
   * ```
   */
  set_border_width(table_id: Table, value: Numeric): void;

  /**
   * Removes the table from the pane and from `table.all`. Afterwards the table functions do nothing on it; deleting
   * it again does nothing.
   * @param table_id - The table to delete.
   * @returns Nothing.
   * @example
   * ```js
   * const show = input.bool(true, "Show table");
   * const t = table.new(position.top_right, 1, 1);
   * if (!show) table.delete(t);
   * ```
   */
  delete(table_id: Table): void;
  /**
   * Removes the table from the pane and from `table.all` (the same as `table.delete()`).
   * @param table_id - The table to delete.
   * @returns Nothing.
   * @example
   * ```js
   * const t = table.new(position.top_right, 1, 1);
   * table.delete_table(t);
   * ```
   */
  delete_table(table_id: Table): void;

  /** The tables still on the pane, oldest first (a new array on each read). */
  readonly all: Table[];
}
