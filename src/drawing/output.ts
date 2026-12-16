/**
 * Renderable form of the live drawing objects (labels, lines, boxes, linefills, polylines, tables): the
 * `IndicatorResult` fields `labels`, `lines`, `boxes`, `linefills`, `polylines` and `tables`.
 *
 * Conversion rules:
 * - x coordinates become bar times: a `bar_index` x is the time of that bar, or of a future bar after the last bar
 *   (see {@link barTime}); a `bar_time` x (UNIX ms, as PineScript) is converted to the unit of the bar times and the
 *   object keeps `xloc: 'bar_time'` (a renderer places a time after the last bar on the chart's own calendar); a `pane`
 *   x (percent of the pane's width) is kept in the time fields, with `xloc: 'pane'`
 * - a `pane` y (percent of the pane's height) is kept in the price fields, with `yloc: 'pane'`
 * - an object with an `na` coordinate (or a bar index before the first bar) is not drawn, as in PineScript
 * - a property the script did not set is omitted (the renderer uses the PineScript default); a colour set to `na`
 *   is 'transparent'
 * - `force_overlay` is kept only when true
 *
 * @module drawing/output
 */

import { all } from './registry.js';
import { barInterval, barTime } from './bar-time.js';
import type { Box, ChartPoint, Label, Line, Polyline, Table, color } from '../types/index.js';
import type {
  BoxData,
  LabelData,
  LineDrawingData,
  LinefillData,
  PolylineData,
  TableCellData,
  TableData,
} from '../types/metadata.js';

/** Drawing fields of an IndicatorResult; a kind without live objects is undefined. */
export interface DrawingOutputs {
  labels?: LabelData[];
  lines?: LineDrawingData[];
  boxes?: BoxData[];
  linefills?: LinefillData[];
  polylines?: PolylineData[];
  tables?: TableData[];
}

/** A colour of the result: 'transparent' for na (null), '#rrggbb' for a numeric colour. */
function colorOut(c: color | null | undefined): string | undefined {
  if (c === undefined) return undefined;
  if (c === null || (typeof c === 'number' && Number.isNaN(c))) return 'transparent';
  return typeof c === 'number' ? `#${(c & 0xffffff).toString(16).padStart(6, '0')}` : c;
}

/** The object without its undefined fields (so that the result has only the properties that were set). */
function compact<T extends object>(obj: T): T {
  for (const k of Object.keys(obj) as Array<keyof T>) if (obj[k] === undefined) delete obj[k];
  return obj;
}

const overlay = (flag: boolean | undefined): true | undefined => (flag ? true : undefined);

type Xloc = 'bar_index' | 'bar_time' | 'pane';

/** xloc of the result: omitted for bar indexes. */
const xlocOut = (xloc: Xloc): 'bar_time' | 'pane' | undefined => (xloc === 'bar_time' || xloc === 'pane' ? xloc : undefined);

/** yloc of a line, box or polyline: omitted for prices. */
const ylocOut = (yloc: string | undefined): 'pane' | undefined => (yloc === 'pane' ? 'pane' : undefined);

/**
 * Converts the live drawing objects of the registry. `bars` are the chart bars (their `time` in `timeUnit`, 's' by
 * default as lightweight-charts); they give the time of a bar index.
 */
export function drawingOutputs(bars: ReadonlyArray<{ time: number }>, timeUnit: 's' | 'ms' = 's'): DrawingOutputs {
  // Only a bar index after the last bar reads the bar interval, and finding it reads every bar: found on the first one
  let interval: number | undefined;
  const msUnit = timeUnit === 'ms' ? 1 : 1000;
  const xTime = (x: number, xloc: Xloc): number =>
    xloc === 'pane'
      ? x
      : xloc === 'bar_time'
        ? x / msUnit
        : barTime(bars, x, x < bars.length ? undefined : (interval ??= barInterval(bars)));
  const ok = (...values: number[]): boolean => values.every(Number.isFinite);

  const lineData = (l: Line): LineDrawingData | undefined => {
    const time1 = xTime(l.x1, l.xloc);
    const time2 = xTime(l.x2, l.xloc);
    if (!ok(time1, time2, l.y1, l.y2)) return undefined;
    return compact({
      time1,
      price1: l.y1,
      time2,
      price2: l.y2,
      xloc: xlocOut(l.xloc),
      yloc: ylocOut(l.yloc),
      color: colorOut(l.color),
      width: l.width,
      style: l.style,
      extend: l.extend,
      forceOverlay: overlay(l.force_overlay),
    });
  };

  const labelData = (l: Label): LabelData | undefined => {
    const time = xTime(l.x, l.xloc);
    // abovebar / belowbar labels are placed at the bar, not at y; a label placed on the pane has no bar: at y
    const yloc = l.xloc === 'pane' && l.yloc !== 'pane' ? 'price' : l.yloc;
    if (!ok(time) || ((yloc === 'price' || yloc === 'pane') && !ok(l.y))) return undefined;
    return compact({
      time,
      price: l.y,
      xloc: xlocOut(l.xloc),
      text: l.text ?? '',
      color: colorOut(l.color),
      textColor: colorOut(l.textcolor),
      style: l.style,
      size: l.size as LabelData['size'],
      yloc,
      textAlign: l.textalign,
      tooltip: l.tooltip,
      fontFamily: l.text_font_family,
      textFormatting: l.text_formatting,
      forceOverlay: overlay(l.force_overlay),
    });
  };

  const boxData = (b: Box): BoxData | undefined => {
    const time1 = xTime(b.left, b.xloc);
    const time2 = xTime(b.right, b.xloc);
    if (!ok(time1, time2, b.top, b.bottom)) return undefined;
    return compact({
      time1,
      price1: b.top,
      time2,
      price2: b.bottom,
      xloc: xlocOut(b.xloc),
      yloc: ylocOut(b.yloc),
      bgColor: colorOut(b.bgcolor),
      borderColor: colorOut(b.border_color),
      borderWidth: b.border_width,
      borderStyle: b.border_style,
      text: b.text,
      textColor: colorOut(b.text_color),
      textSize: b.text_size as BoxData['textSize'],
      textHAlign: b.text_halign,
      textVAlign: b.text_valign,
      textWrap: b.text_wrap,
      fontFamily: b.text_font_family,
      textFormatting: b.text_formatting,
      extend: b.extend,
      forceOverlay: overlay(b.force_overlay),
    });
  };

  const polylineData = (p: Polyline): PolylineData | undefined => {
    const points: PolylineData['points'] = [];
    for (const point of p.points as ChartPoint[]) {
      const x = p.xloc === 'bar_time' ? point.time : point.index;
      const time = x === null ? NaN : xTime(x, p.xloc);
      if (ok(time, point.price)) points.push({ time, price: point.price });
    }
    if (points.length === 0) return undefined;
    return compact({
      points,
      xloc: xlocOut(p.xloc),
      yloc: ylocOut(p.yloc),
      curved: p.curved,
      closed: p.closed,
      lineColor: colorOut(p.line_color),
      fillColor: p.fill_color === null ? undefined : colorOut(p.fill_color),
      lineStyle: p.line_style,
      lineWidth: p.line_width,
      forceOverlay: overlay(p.force_overlay),
    });
  };

  const tableData = (t: Table): TableData => {
    const cells: TableCellData[] = [];
    for (const [key, c] of t.cells ?? []) {
      const [column, row] = key.split(',').map(Number) as [number, number];
      cells.push(
        compact({
          row,
          column,
          text: c.text ?? '',
          bgColor: colorOut(c.bgcolor),
          textColor: colorOut(c.text_color),
          textSize: c.text_size as TableCellData['textSize'],
          width: c.width,
          height: c.height,
          textHAlign: c.text_halign,
          textVAlign: c.text_valign,
          tooltip: c.tooltip,
          fontFamily: c.text_font_family,
          textFormatting: c.text_formatting,
        })
      );
    }
    cells.sort((a, b) => a.row - b.row || a.column - b.column);
    const merges = (t.merges ?? []).map((m) => ({
      startColumn: m.start_column,
      startRow: m.start_row,
      endColumn: m.end_column,
      endRow: m.end_row,
    }));
    return compact({
      position: t.position,
      columns: t.columns,
      rows: t.rows,
      cells,
      merges: merges.length ? merges : undefined,
      bgColor: colorOut(t.bgcolor),
      frameColor: colorOut(t.frame_color),
      frameWidth: t.frame_width,
      borderColor: colorOut(t.border_color),
      borderWidth: t.border_width,
      forceOverlay: overlay(t.force_overlay),
    });
  };

  const convert = <T, R>(items: T[], fn: (item: T) => R | undefined): R[] | undefined => {
    const out: R[] = [];
    for (const item of items) {
      const r = fn(item);
      if (r !== undefined) out.push(r);
    }
    return out.length ? out : undefined;
  };

  return {
    labels: convert(all('label'), labelData),
    lines: convert(all('line'), lineData),
    boxes: convert(all('box'), boxData),
    linefills: convert(all('linefill'), (f): LinefillData | undefined => {
      const line1 = lineData(f.line1);
      const line2 = lineData(f.line2);
      return line1 && line2 ? compact({ line1, line2, color: colorOut(f.color) }) : undefined;
    }),
    polylines: convert(all('polyline'), polylineData),
    tables: convert(all('table'), tableData),
  };
}
