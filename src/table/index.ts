/**
 * Table namespace
 * Functions for creating and filling table drawing objects.
 *
 * @remarks
 * A table is drawn at a fixed position of the pane (`position.*`), not at a bar. Tables have no getters in
 * PineScript; the script API returns the live tables in `result.tables`.
 *
 * PineScript rules:
 * - `table.cell` defines a cell: the arguments it does not give get their default, a previous definition of the
 *   cell is replaced
 * - `table.cell_set_*` changes one property of a cell (a cell that was not defined is created)
 * - a column or row outside the table is a runtime error
 * - a deleted table is `na`: its functions do nothing
 * - one live table per position and pane: `table.new` or `table.set_position` at the position of a live table with
 *   the same `force_overlay` deletes that table (#176, #182); a table with `force_overlay = true` and one without
 *   keep each their own position, also in an overlay script
 *
 * @version 6
 */

import { all as allDrawings, isDeleted, register, remove } from '../drawing/registry.js';
import type { Table, TableCell, color } from '../types/index.js';

type TablePosition = Table['position'];
type HAlign = 'left' | 'center' | 'right';
type VAlign = 'top' | 'center' | 'bottom';
type FontFamily = 'default' | 'monospace';

/** Deletes the live tables other than `keep` at `position` with the same `force_overlay` (#176, #182). */
function freePosition(position: TablePosition, force_overlay: boolean, keep?: Table): void {
  for (const old of allDrawings('table')) {
    if (old !== keep && old.position === position && (old.force_overlay ?? false) === force_overlay) remove('table', old);
  }
}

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
 * const t = table.new(position.top_right, 2, 1, { bgcolor: color.new(color.black, 20), border_width: 1 });
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.cell(t, 0, 0, "Close", { text_color: color.white });
 * });
 * ```
 */
export function new_table(
  position: TablePosition,
  columns: number,
  rows: number,
  bgcolor?: color,
  frame_color?: color,
  frame_width?: number,
  border_color?: color,
  border_width?: number,
  force_overlay?: boolean
): Table {
  freePosition(position, force_overlay ?? false);
  return register('table', {
    position,
    columns,
    rows,
    bgcolor,
    frame_color,
    frame_width,
    border_color,
    border_width,
    force_overlay: force_overlay ?? false,
    cells: new Map(),
    merges: [],
  });
}

function checkCell(caller: string, id: Table, column: number, row: number): void {
  if (!(column >= 0 && column < id.columns && row >= 0 && row < id.rows)) {
    throw new RangeError(
      `${caller}: column ${column}, row ${row} is outside the table (${id.columns} columns, ${id.rows} rows).`
    );
  }
}

const key = (column: number, row: number): string => `${column},${row}`;

/** The cell at column / row, created when it was not defined. */
function cellOf(caller: string, id: Table, column: number, row: number): TableCell {
  checkCell(caller, id, column, row);
  const cells = (id.cells ??= new Map());
  let cell = cells.get(key(column, row));
  if (!cell) cells.set(key(column, row), (cell = { text: '' }));
  return cell;
}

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
 * @param text_halign - Horizontal alignment of the text: `text.align_left`, `text.align_center` or
 *   `text.align_right`. Default: `text.align_center`.
 * @param text_valign - Vertical alignment of the text: `text.align_top`, `text.align_center` or
 *   `text.align_bottom`. Default: `text.align_center`.
 * @param text_size - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in
 *   points. Default: `size.auto`.
 * @param bgcolor - Background colour of the cell. Default: none (the table's background shows).
 * @param tooltip - Text shown when the pointer is over the cell. Default: none.
 * @param text_font_family - `font.family_default` or `font.family_monospace`. Default: `font.family_default`.
 * @param text_formatting - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
 *   Default: `text.format_none`.
 * @example
 * ```js
 * const t = table.new(position.bottom_right, 2, 1);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.cell(t, 1, 0, str.tostring(c.close, "#.##"), { bgcolor: color.teal, text_color: color.white });
 * });
 * ```
 */
export function cell(
  table_id: Table,
  column: number,
  row: number,
  text?: string,
  width?: number,
  height?: number,
  text_color?: color,
  text_halign?: HAlign,
  text_valign?: VAlign,
  text_size?: string | number,
  bgcolor?: color,
  tooltip?: string,
  text_font_family?: FontFamily,
  text_formatting?: number
): void {
  if (isDeleted(table_id)) return;
  checkCell('table.cell()', table_id, column, row);
  (table_id.cells ??= new Map()).set(key(column, row), {
    text: text ?? '',
    width,
    height,
    text_color,
    text_halign,
    text_valign,
    text_size,
    bgcolor,
    tooltip,
    text_font_family,
    text_formatting,
  });
}

/** Sets one property of a cell (the cell is created when it was not defined); nothing on a deleted table. */
function setCell<K extends keyof TableCell>(name: string, field: K, table_id: Table, column: number, row: number, value: TableCell[K]): void {
  if (isDeleted(table_id)) return;
  cellOf(`table.${name}()`, table_id, column, row)[field] = value;
}

/**
 * Changes the text of a cell and keeps its other properties. A cell that was not written yet is created.
 * A column or row outside the table is an error; on a deleted table it does nothing.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - New text; `\n` starts a new line.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.cell_set_text(t, 0, 0, "Close " + str.tostring(c.close, "#.##"));
 * });
 * ```
 */
export function cell_set_text(table_id: Table, column: number, row: number, value: TableCell['text']): void {
  setCell('cell_set_text', 'text', table_id, column, row, value);
}

/**
 * Changes the width of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - Width in percent of the pane's width; 0 fits the text.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Trend");
 * table.cell_set_width(t, 0, 0, 10);
 * ```
 */
export function cell_set_width(table_id: Table, column: number, row: number, value: TableCell['width']): void {
  setCell('cell_set_width', 'width', table_id, column, row, value);
}

/**
 * Changes the height of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - Height in percent of the pane's height; 0 fits the text.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Trend");
 * table.cell_set_height(t, 0, 0, 5);
 * ```
 */
export function cell_set_height(table_id: Table, column: number, row: number, value: TableCell['height']): void {
  setCell('cell_set_height', 'height', table_id, column, row, value);
}

/**
 * Changes the text colour of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - New text colour (`color.red`, `"#FF0000"`...).
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.cell_set_text_color(t, 0, 0, c.close > c.open ? color.green : color.red);
 * });
 * ```
 */
export function cell_set_text_color(table_id: Table, column: number, row: number, value: TableCell['text_color']): void {
  setCell('cell_set_text_color', 'text_color', table_id, column, row, value);
}

/**
 * Changes the horizontal alignment of the text of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - `text.align_left`, `text.align_center` or `text.align_right`.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Volume", { width: 15 });
 * table.cell_set_text_halign(t, 0, 0, text.align_left);
 * ```
 */
export function cell_set_text_halign(table_id: Table, column: number, row: number, value: TableCell['text_halign']): void {
  setCell('cell_set_text_halign', 'text_halign', table_id, column, row, value);
}

/**
 * Changes the vertical alignment of the text of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - `text.align_top`, `text.align_center` or `text.align_bottom`.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Volume", { height: 8 });
 * table.cell_set_text_valign(t, 0, 0, text.align_bottom);
 * ```
 */
export function cell_set_text_valign(table_id: Table, column: number, row: number, value: TableCell['text_valign']): void {
  setCell('cell_set_text_valign', 'text_valign', table_id, column, row, value);
}

/**
 * Changes the text size of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - `size.tiny`, `size.small`, `size.normal`, `size.large`, `size.huge`, `size.auto`, or a size in points.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Signal");
 * table.cell_set_text_size(t, 0, 0, size.large);
 * ```
 */
export function cell_set_text_size(table_id: Table, column: number, row: number, value: TableCell['text_size']): void {
  setCell('cell_set_text_size', 'text_size', table_id, column, row, value);
}

/**
 * Changes the background colour of a cell. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - New background colour.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.cell_set_bgcolor(t, 0, 0, c.close > c.open ? color.teal : color.maroon);
 * });
 * ```
 */
export function cell_set_bgcolor(table_id: Table, column: number, row: number, value: TableCell['bgcolor']): void {
  setCell('cell_set_bgcolor', 'bgcolor', table_id, column, row, value);
}

/**
 * Changes the tooltip of a cell: the text shown when the pointer is over it. A cell that was not written yet is
 * created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - Tooltip text.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "ATR");
 * table.cell_set_tooltip(t, 0, 0, "Average true range over 14 bars");
 * ```
 */
export function cell_set_tooltip(table_id: Table, column: number, row: number, value: TableCell['tooltip']): void {
  setCell('cell_set_tooltip', 'tooltip', table_id, column, row, value);
}

/**
 * Changes the font of a cell's text. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - `font.family_default` or `font.family_monospace`.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "123.45");
 * table.cell_set_text_font_family(t, 0, 0, font.family_monospace);
 * ```
 */
export function cell_set_text_font_family(table_id: Table, column: number, row: number, value: TableCell['text_font_family']): void {
  setCell('cell_set_text_font_family', 'text_font_family', table_id, column, row, value);
}

/**
 * Makes a cell's text bold, italic, both or plain. A cell that was not written yet is created.
 * @param table_id - The table.
 * @param column - Column of the cell, from 0.
 * @param row - Row of the cell, from 0.
 * @param value - `text.format_bold`, `text.format_italic`, their sum, or `text.format_none`.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * table.cell(t, 0, 0, "Summary");
 * table.cell_set_text_formatting(t, 0, 0, text.format_bold + text.format_italic);
 * ```
 */
export function cell_set_text_formatting(table_id: Table, column: number, row: number, value: TableCell['text_formatting']): void {
  setCell('cell_set_text_formatting', 'text_formatting', table_id, column, row, value);
}

/**
 * Joins a block of cells into one cell, for a title over several columns for example. The merged cell shows the
 * content and look of its start (top-left) cell. Merging the same block again does nothing. A cell outside the table,
 * or an end before the start, is an error; on a deleted table it does nothing.
 * @param table_id - The table.
 * @param start_column - Column of the top-left cell of the block, from 0.
 * @param start_row - Row of the top-left cell of the block, from 0.
 * @param end_column - Column of the bottom-right cell of the block (not before `start_column`).
 * @param end_row - Row of the bottom-right cell of the block (not before `start_row`).
 * @example
 * ```js
 * const t = table.new(position.top_right, 2, 2);
 * table.cell(t, 0, 0, "Daily stats");
 * table.merge_cells(t, 0, 0, 1, 0); // the title spans both columns
 * ```
 */
export function merge_cells(
  table_id: Table,
  start_column: number,
  start_row: number,
  end_column: number,
  end_row: number
): void {
  if (isDeleted(table_id)) return;
  checkCell('table.merge_cells()', table_id, start_column, start_row);
  checkCell('table.merge_cells()', table_id, end_column, end_row);
  if (end_column < start_column || end_row < start_row) {
    throw new RangeError('table.merge_cells(): the end cell is before the start cell.');
  }
  // One merge per range, as PineScript: merging the same cells again (a script that merges on every bar) keeps one.
  const merges = (table_id.merges ??= []);
  if (!merges.some((m) => m.start_column === start_column && m.start_row === start_row && m.end_column === end_column && m.end_row === end_row)) {
    merges.push({ start_column, start_row, end_column, end_row });
  }
}

/**
 * Empties a block of cells (text and look), and removes the merges that start inside it. Without an end, only the
 * start cell is cleared. A cell outside the table is an error; on a deleted table it does nothing.
 * @param table_id - The table.
 * @param start_column - Column of the top-left cell of the block, from 0.
 * @param start_row - Row of the top-left cell of the block, from 0.
 * @param end_column - Column of the bottom-right cell of the block. Default: `start_column`.
 * @param end_row - Row of the bottom-right cell of the block. Default: `start_row`.
 * @example
 * ```js
 * const t = table.new(position.top_right, 3, 3);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.clear(t, 0, 0, 2, 2); // empty all nine cells
 * });
 * ```
 */
export function clear(
  table_id: Table,
  start_column: number,
  start_row: number,
  end_column: number = start_column,
  end_row: number = start_row
): void {
  if (isDeleted(table_id)) return;
  checkCell('table.clear()', table_id, start_column, start_row);
  checkCell('table.clear()', table_id, end_column, end_row);
  const inside = (column: number, row: number): boolean =>
    column >= start_column && column <= end_column && row >= start_row && row <= end_row;
  for (let column = start_column; column <= end_column; column++) {
    for (let row = start_row; row <= end_row; row++) table_id.cells?.delete(key(column, row));
  }
  if (table_id.merges) table_id.merges = table_id.merges.filter((m) => !inside(m.start_column, m.start_row));
}

/** Sets one property of a table; nothing on a deleted table. */
function setTable<K extends keyof Table>(table_id: Table, field: K, value: Table[K]): void {
  if (isDeleted(table_id)) return;
  table_id[field] = value;
}

/**
 * Moves the table to another place of the pane. A live table already at that position (with the same
 * `force_overlay`) is deleted. Does nothing on a deleted table.
 * @param table_id - The table.
 * @param position - New place: `position.top_left`, `position.top_center`, `position.top_right`,
 *   `position.middle_left`, `position.middle_center`, `position.middle_right`, `position.bottom_left`,
 *   `position.bottom_center` or `position.bottom_right`.
 * @example
 * ```js
 * const where = input.string("Top right", "Table", { options: ["Top right", "Bottom left"] });
 * const t = table.new(position.top_right, 1, 1);
 * if (where === "Bottom left") table.set_position(t, position.bottom_left);
 * ```
 */
export function set_position(table_id: Table, position: TablePosition): void {
  if (isDeleted(table_id)) return;
  freePosition(position, table_id.force_overlay ?? false, table_id);
  table_id.position = position;
}

/**
 * Changes the background colour of the whole table (cells with their own background keep it). Does nothing on a
 * deleted table.
 * @param table_id - The table.
 * @param value - New background colour.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1);
 * eachBar((c) => {
 *   if (c.i === c.n - 1) table.set_bgcolor(t, c.close > c.open ? color.new(color.green, 80) : color.new(color.red, 80));
 * });
 * ```
 */
export function set_bgcolor(table_id: Table, value: Table['bgcolor']): void {
  setTable(table_id, 'bgcolor', value);
}

/**
 * Changes the colour of the outer frame of the table. Does nothing on a deleted table.
 * @param table_id - The table.
 * @param value - New frame colour.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1, { frame_width: 1 });
 * table.set_frame_color(t, color.gray);
 * ```
 */
export function set_frame_color(table_id: Table, value: Table['frame_color']): void {
  setTable(table_id, 'frame_color', value);
}

/**
 * Changes the width of the outer frame of the table. Does nothing on a deleted table.
 * @param table_id - The table.
 * @param value - New frame width in pixels; 0 hides the frame.
 * @example
 * ```js
 * const t = table.new(position.top_right, 1, 1, { frame_color: color.gray });
 * table.set_frame_width(t, 2);
 * ```
 */
export function set_frame_width(table_id: Table, value: Table['frame_width']): void {
  setTable(table_id, 'frame_width', value);
}

/**
 * Changes the colour of the lines between the cells. Does nothing on a deleted table.
 * @param table_id - The table.
 * @param value - New border colour.
 * @example
 * ```js
 * const t = table.new(position.top_right, 2, 2, { border_width: 1 });
 * table.set_border_color(t, color.silver);
 * ```
 */
export function set_border_color(table_id: Table, value: Table['border_color']): void {
  setTable(table_id, 'border_color', value);
}

/**
 * Changes the width of the lines between the cells. Does nothing on a deleted table.
 * @param table_id - The table.
 * @param value - New border width in pixels; 0 hides the lines.
 * @example
 * ```js
 * const t = table.new(position.top_right, 2, 2, { border_color: color.silver });
 * table.set_border_width(t, 1);
 * ```
 */
export function set_border_width(table_id: Table, value: Table['border_width']): void {
  setTable(table_id, 'border_width', value);
}

/**
 * Removes the table from the pane and from `table.all`. Afterwards the table functions do nothing on it; deleting it
 * again does nothing.
 * @param table_id - The table to delete; na (`undefined`) deletes nothing.
 * @example
 * ```js
 * const show = input.bool(true, "Show table");
 * const t = table.new(position.top_right, 1, 1);
 * if (!show) table.delete(t);
 * ```
 */
export function delete_table(table_id: Table): void {
  remove('table', table_id);
}

/**
 * Returns the tables that are still on the pane, oldest first. The array is a copy.
 * (In a script, `table.all` is read as a value, without a call.)
 * @returns The live tables in creation order.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.i === c.n - 1) for (const t of table.all) table.set_bgcolor(t, color.new(color.black, 50));
 * });
 * ```
 */
export function all(): Table[] {
  return allDrawings('table');
}

// Alias to match PineScript API
export { new_table as new };
export { delete_table as delete };
