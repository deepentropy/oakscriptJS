/**
 * @fileoverview PineScript-style script API — write an indicator as a flat
 * script instead of the explicit calculate() convention.
 *
 * ```typescript
 * import { indicator, input, plot, ta } from 'oakscriptjs/script';
 *
 * indicator('My SMA', { overlay: true });
 * const length = input.int(20, 'Length', { minval: 1 });
 * const src = input.source('close', 'Source');
 * plot(ta.sma(src, length), 'SMA', { color: '#2962FF' });
 * ```
 *
 * Execution model: the host calls {@link executeScript} with the script body,
 * the bars and the current input values. Declaration calls (indicator, input.*,
 * plot, hline, fill, alertcondition, alert) run as the body executes and are collected
 * into a {@link ScriptRunResult}: the declarative configs (inputConfig,
 * plotConfig, hlineConfig, fillConfig) plus an IndicatorResult with the plot
 * data. Re-running the body with new bars or inputs is PineScript's
 * recalculation model.
 *
 * `input.*` is idempotent like PineScript: it declares the input AND returns
 * its current value (the host-supplied override, else the default).
 *
 * The OHLCV builtins (open/high/low/close/volume/hl2/hlc3/ohlc4/hlcc4) are
 * Series bound to a module-level BarData that the host swaps per run, so
 * derived Series memoize between identical runs and recompute when the bars
 * version bumps.
 *
 * One script executes at a time (module-level context) — hosts that run many
 * scripts must serialize executions, which a Web Worker does naturally.
 *
 * @module script
 */

import type { Bar } from '../types/index.js';
import type {
  ArrowData,
  BarColorData,
  BgColorData,
  BoxData,
  FillData,
  FillGradient,
  IndicatorResult,
  LabelData,
  LabelStyle,
  LineDrawingData,
  LinefillData,
  MarkerData,
  MarkerLocation,
  MarkerPosition,
  MarkerShape,
  MarkerSize,
  ScriptSize,
  PlotBarData,
  PlotCandleData,
  PolylineData,
  ShapeStyle,
  TableCellData,
  TableData,
  TableMergeData,
  TablePosition,
  TimeValue,
} from '../types/metadata.js';
import type {
  ArrowConfig,
  BarColorConfig,
  CandleConfig,
  FillConfig,
  HLineConfig,
  InputConfig,
  InputCondition,
  PlotConfig,
  ShapeConfig,
} from '../runtime/types.js';
import { BarData, Series, MAX_BARS_BACK, historyError } from '../runtime/series.js';
import * as taSeries from '../ta-series.js';
import type { TaNamespace } from './api/ta.js';
import type { StrategyNamespace } from './api/strategy.js';
import type {
  BarmergeNamespace,
  BarstateNamespace,
  ChartNamespace,
  DividendsNamespace,
  EarningsNamespace,
  RequestNamespace,
  SessionNamespace,
  SplitsNamespace,
  SyminfoNamespace,
  TickerNamespace,
  TimeframeNamespace,
} from './api/context.js';
import type { CalcNamespace } from './api/calc.js';
import type { ColorNamespace } from './api/color.js';
import type { LogNamespace } from './api/log.js';
import type { AlertApi } from './api/alert.js';
import type { TableNamespace } from './api/table.js';
import { taStep, type BarStep } from '../ta/step.js';
import * as incremental from './incremental.js';
import { outerWrites } from './closure-writes.js';
import * as scriptConstants from './constants.js';
import { drawingNamespace, isPlainObject, namedArguments, unknownArgument } from './drawing-args.js';
import * as colorCore from '../color/index.js';
import * as compareCore from '../compare/index.js';
import { inputColorDefault, isColorText } from '../color/parse.js';
import { fixnan as fixnanValues, isNA, nz as nzValue } from '../utils/index.js';
import { externalSource } from '../utils/source-resolver.js';
import * as lineCore from '../line/index.js';
import * as labelCore from '../label/index.js';
import * as boxCore from '../box/index.js';
import * as linefillCore from '../linefill/index.js';
import * as polylineCore from '../polyline/index.js';
import * as tableCore from '../table/index.js';
import * as chartPointCore from '../chartpoint/index.js';
import * as textCore from '../text/index.js';
import * as mathCore from '../math/index.js';
import {
  createdDrawingKinds,
  droppedDrawings,
  resetDrawings,
  restoreDrawingCheckpoint,
  restoreDrawingState,
  saveDrawingCheckpoint,
  saveDrawingState,
  setDrawingBar,
  setDrawingLimits,
  holdDrawing,
  releaseDrawing,
  type DrawingKind,
  type DrawingVariable,
} from '../drawing/registry.js';
export { holdDrawing, releaseDrawing, type DrawingVariable } from '../drawing/registry.js';

/**
 * A variable that holds one drawing (a line, label, box...) from bar to bar and keeps it alive: the object it holds is
 * never deleted by the `max_*_count` limit of the script. Use it to create one object and move it, instead of a new
 * object on each bar. Assigning another object (or `undefined` for na) releases the one before, which the limit can
 * delete again. Declare it in the script body (outside the bar loops), then read and write `.value` in a bar loop.
 * @param initial - The object held from the start. Default: none (`.value` is `undefined`).
 * @returns A box whose `.value` is the held object, or `undefined`.
 * @example
 * ```js
 * const level = varDrawing();
 * eachBar((c) => {
 *   if (c.get(barstate.islast) === 1) level.value = line.new(c.i - 20, c.close, c.i, c.close, { color: color.orange });
 * });
 * ```
 */
// Without an initial object the kind is not known: `.value` is any drawing, so `line.delete(v.value)` checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function varDrawing<T extends object = any>(initial?: T): DrawingVariable<T> {
  const box = persist<T | undefined>(initial ? holdDrawing(initial) : undefined);
  return {
    get value() {
      return box.value;
    },
    set value(next: T | undefined) {
      const current = box.value;
      if (next === current) return;
      releaseDrawing(current);
      box.value = next ? holdDrawing(next) : undefined;
    },
  };
}
import { drawingOutputs } from '../drawing/output.js';
import * as timeframeCore from '../timeframe/index.js';
import * as timeCore from '../time/index.js';
import * as strCore from '../str/index.js';
import { formatMessage } from '../str/messageformat.js';
import { tickScale } from '../str/numberformat.js';
import { TradingCalendar, type SessionSpec } from '../session/calendar.js';
import { SessionBars, sessionFlags, strayPeriods, type SessionFlags } from '../session/bars.js';
import { afterCompletion, heikinAshi, mapToChart, periodsOf, resample } from '../security/resample.js';
import { securityLowerTf, securityOther, type OtherSymbolChart } from '../security/other.js';
import { eventsOnBars } from '../security/events.js';
import { position } from '../types/index.js';
import type { Box, ChartPoint, Label, Line, Linefill, Polyline, Table } from '../types/index.js';
import {
  STRATEGY_CONSTANTS,
  STRATEGY_DEFAULTS,
  STRATEGY_NUMBER_VARIABLES,
  STRATEGY_TEXT_VARIABLES,
  type StrategyCloseAllOptions,
  type StrategyCloseOptions,
  type StrategyDirection,
  type StrategyEngine,
  type StrategyEntryOptions,
  type StrategyExitOptions,
  type StrategyNumberVariable,
  type StrategyOptions,
  type StrategyProperties,
  type StrategyRiskDirection,
  type StrategyRiskRule,
  type StrategyRiskValueType,
  type StrategyTextVariable,
  type StrategyTrade,
  type StrategyVariable,
} from '../strategy/index.js';
import { sessionPeriods, type SessionPeriods } from '../session/context.js';

/** Everything one run of a script produced. */
export interface ScriptRunResult {
  metadata: {
    title: string;
    shortTitle?: string;
    overlay: boolean;
    precision?: number;
    format?: string;
    scale?: 'right' | 'left' | 'none';
    /** indicator / strategy `scale_margins` when the script gives them: fractions of the pane's
     *  height (0.75 = 75%), a side not given left out. */
    scaleMargins?: { top?: number; bottom?: number };
    /** indicator(..., { pane }) when the script gives it (not PineScript); `overlay` is the pane it gave. */
    pane?: 'price' | 'separate' | 'auto';
  };
  inputConfig: InputConfig[];
  plotConfig: PlotConfig[];
  hlineConfig: HLineConfig[];
  fillConfig: FillConfig[];
  shapeConfig: ShapeConfig[];
  arrowConfig: ArrowConfig[];
  barColorConfig: BarColorConfig[];
  /** plotcandle() / plotbar() declarations */
  candleConfig: CandleConfig[];
  /**
   * The kinds of drawing objects (label.new, line.new, box.new, linefill.new, polyline.new, table.new) the run
   * created, even the ones deleted since: the drawing groups a user can show or hide.
   */
  drawingKinds: DrawingKind[];
  /**
   * The plot(), plotshape(), plotchar(), plotarrow(), plotcandle() and plotbar() declarations in the order the
   * script made them (the id of each in its own config). PineScript numbers a script's outputs in this order.
   */
  outputs: ScriptOutput[];
  defaultInputs: Record<string, unknown>;
  alertConfig: AlertConditionConfig[];
  /** Strategy properties (declared values, else the PineScript defaults) when the script declares strategy(). */
  strategyConfig?: StrategyProperties;
  /**
   * The renderable output: plots keyed by plotConfig ids, plot-pair fills, markers, arrows, background and bar
   * colours, candles and bars, and the drawings (labels, lines, boxes, linefills, polylines, tables) alive after the
   * last bar. `outputValues`: per plotshape() / plotchar() / plotarrow() id, the value of its series on each bar where
   * it is not na (a condition gives 1 or 0), at the bar it was computed on (the offset not applied).
   */
  result: IndicatorResult & { alerts?: AlertState[]; alertCalls?: AlertCall[]; outputValues?: Record<string, TimeValue[]>; logs?: LogEntry[] };
  /** The script called alert() during the run (PineScript `hasAlertFunction` is known at compile time: a host that
   *  needs it before any bar runs reads the source). */
  hasAlertFunction: boolean;
  /** The script read `chart.left_visible_bar_time` or `chart.right_visible_bar_time`: it has to be calculated again when
   *  the visible range of the chart changes. */
  usesVisibleRange: boolean;
  /**
   * Things the run did that a script usually does not mean, in plain words: drawings deleted because there were more
   * than the maximum count (`indicator(max_labels_count)`...). Empty when there is nothing to say.
   */
  warnings: string[];
}

export interface AlertConditionConfig {
  id: string;
  title: string;
  message?: string;
}

/** Per-run alert evaluation: whether the condition is true on the last bar, and on which bars it is true. */
export interface AlertState {
  id: string;
  title: string;
  message?: string;
  triggered: boolean;
  /** Times of the bars (as given in the input bars) on which the condition is true (not na, not 0), oldest first. */
  times: number[];
}

/** How often an alert() call may trigger the alert (PineScript `alert.freq_*`). */
export type AlertFrequency = 'all' | 'once_per_bar' | 'once_per_bar_close';

/** One alert() call: the time of the bar it ran on (as given in the input bars), its message and frequency. */
export interface AlertCall {
  time: number;
  message: string;
  freq: AlertFrequency;
}

/** One output declaration of a script: plot(), plotshape() ('shape'), plotchar() ('char'), plotarrow() ('arrow'),
 *  plotcandle() ('candle') or plotbar() ('bar'), with its id in plotConfig / shapeConfig / arrowConfig / candleConfig. */
export interface ScriptOutput {
  kind: 'plot' | 'shape' | 'char' | 'arrow' | 'candle' | 'bar';
  id: string;
  title?: string;
}

/** Handle returned by plot()/hline() so fill() can reference them. */
export interface PlotHandle {
  id: string;
  kind: 'plot' | 'hline';
}

interface Collector {
  declaration?: 'indicator' | 'strategy';
  title: string;
  shortTitle?: string;
  overlay: boolean;
  precision?: number;
  format?: string;
  /** indicator(..., { scale }) / strategy(..., { scale }): the price scale the script uses. */
  scale?: 'right' | 'left' | 'none';
  /** indicator / strategy `scale_margins`, in fractions of the pane's height. */
  scaleMargins?: { top?: number; bottom?: number };
  inputValues: Record<string, unknown>;
  inputConfig: InputConfig[];
  inputIds: Set<string>;
  defaultInputs: Record<string, unknown>;
  plotConfig: PlotConfig[];
  plots: Record<string, TimeValue[]>;
  hlineConfig: HLineConfig[];
  fills: FillData[];
  fillConfig: FillConfig[];
  shapeConfig: ShapeConfig[];
  markers: MarkerData[];
  outputValues: Record<string, TimeValue[]>;
  arrowConfig: ArrowConfig[];
  arrows: ArrowData[];
  barColorConfig: BarColorConfig[];
  bgColors: BgColorData[];
  barColors: BarColorData[];
  candleConfig: CandleConfig[];
  plotCandles: Record<string, PlotCandleData[]>;
  plotBars: Record<string, PlotBarData[]>;
  outputs: ScriptOutput[];
  alertConfig: AlertConditionConfig[];
  alerts: AlertState[];
  alertCalls: AlertCall[];
  /** log.*() messages of the run. */
  logs: LogEntry[];
  hasAlertFunction: boolean;
  usesVisibleRange: boolean;
  strategy?: StrategyRun;
  /** Strict mode (`ScriptOptions.strict`): mistakes are errors. */
  strict: boolean;
  /** indicator(..., { pane: 'auto' }): the pane is chosen from the plotted values at the end of the run. */
  paneAuto?: boolean;
  /** indicator(..., { pane }) as given. */
  pane?: 'price' | 'separate' | 'auto';
  /** Plot ids taken (`ScriptOptions.plotIds` 'title'). */
  plotIdsTaken?: Set<string>;
  /** Plots that took a colour of the palette so far. */
  paletteUsed?: number;
}

/** State of the strategy of the current run. */
interface StrategyRun {
  properties: StrategyProperties;
  engine?: StrategyEngine;
  /** strategy.eachBar() has run (it runs once per script run). */
  looped: boolean;
  /** Inside the strategy.eachBar() callback. */
  inLoop: boolean;
}

/** Bars for the current run. Module-level and REUSED across runs so builtins
 *  and every Series derived from them keep their version-keyed memoization. */
const ctxBars = new BarData([]);

let ctx: Collector | null = null;

function collector(): Collector {
  if (!ctx) {
    throw new Error(
      'oakscriptjs/script functions can only run inside executeScript() — ' +
        'the host (chart/worker) drives script execution.'
    );
  }
  return ctx;
}

function freshCollector(inputValues: Record<string, unknown>, strict = false): Collector {
  return {
    strict,
    title: 'Untitled',
    overlay: false,
    inputValues,
    inputConfig: [],
    inputIds: new Set(),
    defaultInputs: {},
    plotConfig: [],
    plots: {},
    hlineConfig: [],
    fills: [],
    fillConfig: [],
    shapeConfig: [],
    markers: [],
    outputValues: {},
    arrowConfig: [],
    arrows: [],
    barColorConfig: [],
    bgColors: [],
    barColors: [],
    candleConfig: [],
    plotCandles: {},
    plotBars: {},
    outputs: [],
    alertConfig: [],
    alerts: [],
    alertCalls: [],
    logs: [],
    hasAlertFunction: false,
    usesVisibleRange: false,
  };
}

/** Stable input id from the title ("ATR / Range Period" → "atr_range_period"). */
function slugId(title: string | undefined, fallback: string, taken: Set<string>): string {
  const base =
    (title ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || fallback;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  taken.add(id);
  return id;
}

/** A value as it is written in a script, for messages. */
function shown(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean' || v === null || v === undefined) return String(v);
  return Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : typeof v;
}

/** Up to three of `names` close to `name` (spelling mistakes), closest first. */
function closeNames(name: string, names: readonly string[]): string[] {
  const bare = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const same = names.filter((k) => bare(k) === bare(name));
  if (same.length) return same;
  const n = name.toLowerCase();
  const dist = (a: string, b: string): number => {
    const row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let diag = row[0]!;
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const up = row[j]!;
        row[j] = Math.min(up + 1, row[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
        diag = up;
      }
    }
    return row[b.length]!;
  };
  return names
    .map((k) => ({ k, d: dist(n, k.toLowerCase()) }))
    .filter(({ k, d }) => d <= Math.max(2, Math.floor(name.length / 3)) || k.toLowerCase().includes(n) || n.includes(k.toLowerCase()))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map(({ k }) => k);
}

/** Strict mode: every input value given by the host has a name the script declares. */
function checkInputNames(c: Collector, inputs: Record<string, unknown>): void {
  const names = c.inputConfig.map((i) => i.id);
  for (const key of Object.keys(inputs)) {
    if (c.inputIds.has(key)) continue;
    const near = closeNames(key, names);
    throw new ScriptError(
      `There is no input "${key}".` + (near.length ? ` Did you mean "${near.join('", "')}"?` : '') +
        (names.length ? ` The inputs are: ${names.join(', ')}.` : ' The script has no inputs.')
    );
  }
}

/** Strict mode: the value the host gives an input has its type, range and options. */
function checkInputValue(config: InputConfig, id: string, value: unknown): void {
  const name = config.title ? `"${config.title}" (${id})` : `"${id}"`;
  const fail = (why: string): never => {
    throw new ScriptError(`Input ${name}: ${why}`);
  };
  switch (config.type) {
    case 'int':
    case 'float':
    case 'price':
    case 'time':
      if (typeof value !== 'number' || Number.isNaN(value)) fail(`${shown(value)} is not a number.`);
      if (config.type === 'int' && !Number.isInteger(value)) fail(`${value} is not a whole number.`);
      if (config.min !== undefined && (value as number) < config.min) fail(`${value} is below the minimum, ${config.min}.`);
      if (config.max !== undefined && (value as number) > config.max) fail(`${value} is above the maximum, ${config.max}.`);
      break;
    case 'bool':
      if (typeof value !== 'boolean') fail(`${shown(value)} is not true or false.`);
      break;
    case 'color':
      if (!isColorText(value)) fail(`${shown(value)} is not a colour. Write it as "#ff0000" or "rgba(255, 0, 0, 0.5)".`);
      break;
    case 'source':
      if (typeof value !== 'string' || (!SOURCES[value] && !externalSource(value))) {
        fail(`${shown(value)} is not a price source. The sources are: ${Object.keys(SOURCES).join(', ')}.`);
      }
      break;
    default:
      if (typeof value !== 'string') fail(`${shown(value)} is not a text.`);
  }
  if (config.options && !config.options.includes(value as string | number)) {
    fail(`${shown(value)} is not one of the choices: ${config.options.map(shown).join(', ')}.`);
  }
}

/** Strict mode: the named options of a declaration call are known and its colours are colours. */
function checkOptions(fn: string, options: object | undefined, keys: readonly string[], colorKeys: readonly string[] = ['color']): void {
  if (!ctx?.strict || options === undefined) return;
  if (!isPlainObject(options)) throw new ScriptError(`${fn}(): the options are an object, e.g. { color: color.red }.`);
  for (const [key, v] of Object.entries(options)) {
    if (!keys.includes(key)) {
      const near = closeNames(key, keys);
      throw new ScriptError(
        `${fn}(): there is no option "${key}".` + (near.length ? ` Did you mean "${near.join('", "')}"?` : '') +
          ` The options are: ${keys.join(', ')}.`
      );
    }
    if (colorKeys.includes(key)) checkColor(`${fn}(): the ${key}`, v);
  }
}

/** Strict mode: a colour argument (a colour or per-bar colours; na entries are allowed) holds colours only. */
function checkColor(what: string, v: unknown): void {
  if (v === undefined || v === null) return;
  const bad = Array.isArray(v) ? v.find((x) => x !== undefined && x !== null && x !== '' && !isColorText(x)) : isColorText(v) ? undefined : v;
  if (bad !== undefined) {
    const name = typeof bad === 'string' ? bad.trim().toLowerCase() : '';
    if (/^[a-z]+$/.test(name) && typeof (colorCore as Record<string, unknown>)[name] === 'string') {
      throw new ScriptError(`${what} ${shown(bad)} is a colour name: write color.${name} (without quotes).`);
    }
    throw new ScriptError(`${what} ${shown(bad)} is not a colour. Write a colour as color.red, "#ff0000" or "rgba(255, 0, 0, 0.5)".`);
  }
}

/** The warnings of the run that ends (see `ScriptRunResult.warnings`). */
function runWarnings(): string[] {
  const out: string[] = [];
  const option: Record<string, string> = { line: 'max_lines_count', label: 'max_labels_count', box: 'max_boxes_count', polyline: 'max_polylines_count', linefill: 'max_lines_count' };
  for (const [kind, n] of Object.entries(droppedDrawings())) {
    if (!n || kind === 'table') continue;
    out.push(
      `${n} ${kind}${n > 1 ? 's were' : ' was'} deleted because the script made more than the maximum number of ${kind}s; ` +
        `the oldest go first. To keep more, raise ${option[kind]} in indicator(), e.g. indicator("...", { ${option[kind]}: 500 }).`
    );
  }
  return out;
}

/**
 * indicator(..., { pane: 'auto' }): the plots belong on the price chart when nine values in ten (all plots together) are
 * within the price range of the bars, widened by a quarter on each side (plots with display 'none' do not count); a script
 * without plots goes on the price chart.
 */
function plotsOnPrices(c: Collector): boolean {
  const b = ctxBars.bars;
  let lo = Infinity;
  let hi = -Infinity;
  for (const bar of b) {
    if (bar.low < lo) lo = bar.low;
    if (bar.high > hi) hi = bar.high;
  }
  if (!(hi >= lo)) return true;
  const margin = (hi - lo) * 0.25;
  let inside = 0;
  let total = 0;
  // the plots shown on the chart only (display 'none': values for alerts or other scripts)
  const shown = c.plotConfig.filter((p) => p.display !== 'none').map((p) => c.plots[p.id] ?? []);
  for (const points of shown) {
    for (const p of points) {
      total++;
      if (p.value >= lo - margin && p.value <= hi + margin) inside++;
    }
  }
  return total === 0 || inside >= total * 0.9;
}

// ── Host entry ───────────────────────────────────────────────────────────────

/** What the host passes to its strategy engine factory when the script declares strategy(). */
export interface StrategySetup {
  properties: StrategyProperties;
  bars: readonly Bar[];
  chart: Readonly<ChartContext>;
}

export interface ScriptOptions {
  /** Creates the order engine of a strategy script; called by strategy(). */
  strategyEngine?: (setup: StrategySetup) => StrategyEngine;
  /**
   * Records the strategy engine's answers of each bar and the `varip` values, for the intrabar runs of a strategy
   * (see {@link executeIntrabar}). The host keeps one recorder for the main run of a backtest and its intrabar runs.
   */
  recorder?: StrategyRecorder;
  /**
   * Strict mode: mistakes that PineScript lets pass silently throw a {@link ScriptError} with a plain message: an input
   * value of the wrong type, out of its range or not one of its options, an input name the script does not declare,
   * an unknown option of plot() / hline() / plotshape() / plotchar() / bgcolor() / barcolor(), a text that is not a
   * colour. Default false (PineScript behaviour); {@link defineIndicator} turns it on.
   */
  strict?: boolean;
  /**
   * Colours of the plots that give none: true for {@link DEFAULT_PALETTE} (each plot without a colour takes the next
   * one), or a list of colours. Default false: every plot without a colour is blue, as in PineScript.
   */
  palette?: boolean | readonly string[];
  /**
   * The ids of the plots in `plotConfig` and `result.plots`: 'index' (default, as PineScript numbers them: plot0,
   * plot1...) or 'title' (made from the title as the inputs' ids are: "Fast MA" gives fast_ma), which stay the same when
   * plots are added or moved.
   */
  plotIds?: 'index' | 'title';
}

/** The colours given in turn to plots without a colour when `ScriptOptions.palette` is true. */
export const DEFAULT_PALETTE: readonly string[] = ['#2962FF', '#FF6D00', '#00897B', '#AB47BC', '#F23645', '#43A047', '#FBC02D', '#8D6E63'];

/** A mistake found in strict mode (see `ScriptOptions.strict`): the message says what to change. */
export class ScriptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScriptError';
  }
}

let scriptOptions: ScriptOptions = {};

/** The `varip` values of a replayed bar in a script without `varip`. */
const NO_VARIP: unknown[] = [];

/** Intrabar run of the current run (see {@link executeIntrabar}); null in a main run. */
interface IntrabarRun {
  /** The bar calculated inside the bar: the last bar of the run. */
  bar: number;
  /** Bar index of the chart's last bar (`last_bar_index`, `barstate.islast`, `BarContext.n`). */
  lastBarIndex: number;
  engine: StrategyEngine;
  recorder: StrategyRecorder;
}
let intrabarRun: IntrabarRun | null = null;

/**
 * Answers of the strategy engine recorded in the main run of a strategy, bar by bar, and its `varip` values: an
 * intrabar run replays the bars before its bar from them (see {@link executeIntrabar}). Create one per backtest and
 * pass it to the main run (`ScriptOptions.recorder`) and to every intrabar run.
 */
export class StrategyRecorder {
  /** Per bar: the values the engine returned to the strategy.eachBar() callback (strategy.*, trades...), in order. */
  readonly answers: unknown[][] = [];
  /** Per bar: the `varip` values when the bar's strategy.eachBar() callback started in the main run. */
  readonly varipStarts: unknown[][] = [];
  /** Current `varip` values: kept through the intrabar runs (no rollback). */
  readonly varip: unknown[] = [];
  /**
   * Why the intrabar runs of this recorder calculate all the bars before their bar (a feature that is not resumed,
   * or a verification difference); null while they are resumed (see {@link executeIntrabar}).
   */
  get intrabarFullRunReason(): string | null {
    return intrabarChains.get(this)?.reason ?? null;
  }
}

/** Module state of a run, saved around a nested run (an intrabar run inside the bar loop of the main run). */
interface RunState {
  bars: Bar[];
  ctx: Collector | null;
  chartCtx: ChartContext;
  runNow: number;
  scriptOptions: ScriptOptions;
  currentBar: number;
  missingSymbols: SymbolDataRequest[];
  sessionCache: typeof sessionCache;
  intrabarRun: IntrabarRun | null;
  varip: VaripRun;
  drawings: ReturnType<typeof saveDrawingState>;
  random: ReturnType<typeof mathCore.saveRandom>;
}

function saveRunState(): RunState {
  return {
    bars: ctxBars.bars,
    ctx,
    chartCtx,
    runNow,
    scriptOptions,
    currentBar,
    missingSymbols,
    sessionCache,
    intrabarRun,
    varip: varipRun,
    drawings: saveDrawingState(),
    random: mathCore.saveRandom(),
  };
}

function restoreRunState(st: RunState): void {
  ctxBars.setAll(st.bars);
  ctx = st.ctx;
  chartCtx = st.chartCtx;
  runNow = st.runNow;
  scriptOptions = st.scriptOptions;
  currentBar = st.currentBar;
  missingSymbols = st.missingSymbols;
  sessionCache = st.sessionCache;
  intrabarRun = st.intrabarRun;
  varipRun = st.varip;
  restoreDrawingState(st.drawings);
  mathCore.restoreRandom(st.random);
}

/**
 * Runs a script body against `bars` with the given input overrides and
 * collects everything it declared. `chart` describes the bars (chart timeframe,
 * exchange time zone, session type) for the PineScript values that depend on them. `options.strategyEngine`
 * supplies the order engine of strategy scripts. This is the host-side entry — editor
 * panels, workers and tests call it; scripts never do.
 */
export function executeScript(
  body: () => void,
  barsInput: Bar[],
  inputs: Record<string, unknown> = {},
  chart: ChartContext = {},
  options: ScriptOptions = {}
): ScriptRunResult {
  return runBody(body, barsInput, inputs, chart, options, null);
}

/** executeScript(), as part of an incremental run (`inc`, see createScriptRun) or alone (null). */
function runBody(
  body: () => void,
  barsInput: Bar[],
  inputs: Record<string, unknown>,
  chart: ChartContext,
  options: ScriptOptions,
  inc: incremental.ActiveRun | null
): ScriptRunResult {
  // A run inside another one (an intrabar run of a strategy) puts the outer run back when it ends.
  const outer = ctx ? saveRunState() : null;
  // A main run with a recorder starts a new backtest: its intrabar runs start again (#206).
  if (options.recorder) intrabarChains.delete(options.recorder);
  // A plain run inside an incremental one is not part of it.
  const outerInc = inc ? incremental.beginRun(inc) : incremental.suspendRun();
  ctxBars.setAll(barsInput);
  chartCtx = { ...chart };
  runNow = chart.now ?? Date.now();
  scriptOptions = options;
  ctx = freshCollector(inputs, options.strict === true);
  intrabarRun = null;
  varipRun = { slot: 0, recorder: options.recorder ?? null, mode: 'live', scratch: null };
  currentBar = -1;
  resetDrawings();
  mathCore.resetRandom();
  missingSymbols = [];
  try {
    try {
      body();
    } catch (err) {
      // An expression of request.security runs on no bar and without the symbol's properties while its bars are not
      // given (syminfo.sector there throws): the run waits for the data, not on the error.
      if (missingSymbols.length && !(err instanceof MissingSymbolDataError)) throw new MissingSymbolDataError(missingSymbols);
      throw err;
    }
    if (missingSymbols.length) throw new MissingSymbolDataError(missingSymbols);
    if (ctx.strict) checkInputNames(ctx, inputs);
    if (ctx.paneAuto) ctx.overlay = plotsOnPrices(ctx);
    // the outputs read the drawings: not a drawing of the script
    if (inc) incremental.bodyDone();
    const c = ctx;
    return {
      metadata: {
        title: c.title,
        shortTitle: c.shortTitle,
        overlay: c.overlay,
        precision: c.precision,
        format: c.format,
        ...(c.scale ? { scale: c.scale } : {}),
        ...(c.scaleMargins ? { scaleMargins: c.scaleMargins } : {}),
        ...(c.pane ? { pane: c.pane } : {}),
      },
      inputConfig: c.inputConfig,
      plotConfig: c.plotConfig,
      hlineConfig: c.hlineConfig,
      fillConfig: c.fillConfig,
      shapeConfig: c.shapeConfig,
      arrowConfig: c.arrowConfig,
      barColorConfig: c.barColorConfig,
      candleConfig: c.candleConfig,
      drawingKinds: createdDrawingKinds(),
      outputs: c.outputs,
      defaultInputs: c.defaultInputs,
      alertConfig: c.alertConfig,
      strategyConfig: c.strategy?.properties,
      result: {
        metadata: { title: c.title, shorttitle: c.shortTitle, overlay: c.overlay, precision: c.precision },
        plots: c.plots,
        fills: c.fills.length ? c.fills : undefined,
        markers: c.markers.length ? c.markers : undefined,
        outputValues: Object.keys(c.outputValues).length ? c.outputValues : undefined,
        arrows: c.arrows.length ? c.arrows : undefined,
        bgColors: c.bgColors.length ? c.bgColors : undefined,
        barColors: c.barColors.length ? c.barColors : undefined,
        plotCandles: Object.keys(c.plotCandles).length ? c.plotCandles : undefined,
        plotBars: Object.keys(c.plotBars).length ? c.plotBars : undefined,
        ...(intrabarRun ? {} : drawingOutputs(ctxBars.bars, chartCtx.timeUnit)),
        alerts: c.alerts.length ? c.alerts : undefined,
        alertCalls: c.alertCalls.length ? c.alertCalls : undefined,
        // By bar, in call order on each bar (the top-level calls make theirs on every bar at once).
        logs: c.logs.length ? [...c.logs].sort((x, y) => x.bar - y.bar).slice(-MAX_LOG_ENTRIES) : undefined,
      },
      hasAlertFunction: c.hasAlertFunction,
      usesVisibleRange: c.usesVisibleRange,
      warnings: runWarnings(),
    };
  } finally {
    ctx = null;
    if (outer) restoreRunState(outer);
    incremental.endRun(outerInc);
  }
}

/** What {@link executeIntrabar} needs besides the script. */
export interface IntrabarOptions {
  /** The bar calculated inside the bar: `bars` ends with it, as it stands at the tick (close = the tick price). */
  bar: number;
  /** Bar index of the chart's last bar (the main run's last bar). */
  lastBarIndex: number;
  /** The strategy engine of the main run: the order calls and `strategy.*` reads of bar `bar` go to it. */
  engine: StrategyEngine;
  /** The recorder of the main run. */
  recorder: StrategyRecorder;
  /**
   * Resume the run from the state at the start of the bar (default true, #206); false calculates all the bars before
   * it, as before.
   */
  resume?: boolean;
  /**
   * Resumed runs also calculated in full and compared, the first ones of a backtest (default 2): a difference makes the
   * next intrabar runs full ones (a script that keeps state outside persist() boxes).
   */
  verify?: number;
}

/** What {@link executeIntrabar} calculated. */
export interface IntrabarUpdate {
  /** First bar calculated: 0 for a full run, else the bar of the previous intrabar run (#206) */
  from: number;
  /** The run was resumed from the state of the bar before `from` */
  incremental: boolean;
  /** Why the intrabar runs of the backtest are full runs (null: resumed) */
  fullRunReason: string | null;
}

/** The intrabar runs of a backtest (one recorder): each one resumes from the state the previous one kept (#206). */
interface IntrabarChain {
  body: () => void;
  inputs: Record<string, unknown>;
  chart: ChartContext;
  engine: StrategyEngine;
  lastBarIndex: number;
  /** State kept by the last run (null: the next run is a full one that records it) */
  memory: incremental.RunMemory | null;
  /** Bars of the last run */
  n: number;
  reason: string | null;
  verifyLeft: number;
}
const intrabarChains = new WeakMap<StrategyRecorder, IntrabarChain>();

/**
 * The live engine of an intrabar run with its calls logged (`log`, to compare two runs) and its order calls, when
 * `writes` is given, kept there instead of made (a resumed run gives them to the engine once it has ended: a run
 * stopped in the middle makes none).
 */
function intrabarEngine(engine: StrategyEngine, log: unknown[] | null, writes: Array<() => void> | null): StrategyEngine {
  const read = <T>(name: string, args: unknown[], value: T): T => {
    log?.push([name, ...args, value]);
    return value;
  };
  const write = (name: string, args: unknown[], call: () => void): void => {
    log?.push([name, ...args]);
    if (writes) writes.push(call);
    else call();
  };
  return {
    ...forward(engine),
    entry: (id, direction, options) => write('entry', [id, direction, options], () => engine.entry(id, direction, options)),
    order: (id, direction, options) => write('order', [id, direction, options], () => engine.order(id, direction, options)),
    exit: (id, options) => write('exit', [id, options], () => engine.exit(id, options)),
    close: (id, options) => write('close', [id, options], () => engine.close(id, options)),
    close_all: (options) => write('close_all', [options], () => engine.close_all(options)),
    cancel: (id) => write('cancel', [id], () => engine.cancel(id)),
    cancel_all: () => write('cancel_all', [], () => engine.cancel_all()),
    get: (name) => read('get', [name], engine.get(name)),
    openTrade: (index) => read('openTrade', [index], engine.openTrade(index)),
    closedTrade: (index) => read('closedTrade', [index], engine.closedTrade(index)),
    defaultEntryQty: engine.defaultEntryQty
      ? (price) => read('defaultEntryQty', [price], engine.defaultEntryQty!(price))
      : undefined,
  };
}

/** Puts the `varip` values back to a copy taken before a run. */
function setVarip(recorder: StrategyRecorder, values: unknown[]): void {
  recorder.varip.length = 0;
  recorder.varip.push(...values);
}

/**
 * Host-side: runs a strategy once more on one bar, inside the bar (calculation on order fills, or on the ticks of
 * history bars). Scripts never call it. `bars` holds the bars up to that bar, the last one as it stands at the tick
 * (its close is the tick price, its high and low the extremes reached so far). The script's variables come back to
 * their state at the start of the bar, except `varip` ones. In strategy.eachBar(), the bars before replay the engine's
 * answers that the main run recorded (their order calls are dropped), and the bar itself calls `options.engine`
 * without processBar / processClose (the host is filling its orders). That bar is a confirmed history bar
 * (`barstate.isconfirmed`); `barstate.islast`, `last_bar_index` and `BarContext.n` keep the chart's last bar. Risk
 * rules are not declared again, and the outputs (plots, drawings) are dropped. Re-entrant: the host calls it inside
 * the bar loop of the main run.
 *
 * Resumed runs: the intrabar runs of a backtest (same recorder, script, inputs, chart and engine) keep the state of
 * the script as createScriptRun does, so a run calculates its bar only (and the bars since the previous intrabar run);
 * the order calls and `strategy.*` reads are the same as in a full run. The bars before `options.bar` must be the main
 * run's (the same on every call). A script that keeps state outside `persist()` boxes, or uses a feature that is not
 * resumed, gets full runs (`fullRunReason`); the first resumed runs are also calculated in full and compared
 * (`verify`). A resumed run gives its order calls to the engine once it has ended.
 * @param body - The script body, as given to executeScript().
 * @param bars - The bars up to and including the bar calculated inside, oldest first.
 * @param inputs - Input values by input id, as given to the main run.
 * @param chart - The chart context of the main run.
 * @param options - The bar, the chart's last bar index, the main run's engine and recorder, and the resume settings.
 * @returns The first bar calculated, whether the run was resumed, and why the runs are full ones (or null).
 */
export function executeIntrabar(
  body: () => void,
  bars: Bar[],
  inputs: Record<string, unknown>,
  chart: ChartContext,
  options: IntrabarOptions
): IntrabarUpdate {
  const recorder = options.recorder;
  // History bars are confirmed, also on their ticks (the reference app: a barstate.isconfirmed entry fills on them).
  const runChart: ChartContext = { ...chart, lastBarConfirmed: true, realtime: false };
  const execute = (engine: StrategyEngine, inc: incremental.ActiveRun | null): void => {
    const run: IntrabarRun = { bar: options.bar, lastBarIndex: options.lastBarIndex, engine, recorder };
    runBody(
      () => {
        intrabarRun = run;
        varipRun = { slot: 0, recorder, mode: 'live', scratch: null };
        body();
      },
      bars,
      inputs,
      runChart,
      { strategyEngine: () => engine },
      inc
    );
  };
  const fullRun = (reason: string | null): IntrabarUpdate => {
    execute(options.engine, null);
    return { from: 0, incremental: false, fullRunReason: reason };
  };
  if (options.resume === false) return fullRun('resume: false');
  const n = bars.length;
  if (options.bar !== n - 1) return fullRun('the bar is not the last of the bars');

  let chain = intrabarChains.get(recorder);
  if (
    !chain || chain.body !== body || chain.engine !== options.engine || chain.lastBarIndex !== options.lastBarIndex ||
    !sameResult(chain.inputs, inputs) || !sameChart(chain.chart, runChart)
  ) {
    chain = {
      body,
      inputs,
      chart: runChart,
      engine: options.engine,
      lastBarIndex: options.lastBarIndex,
      memory: null,
      n: 0,
      reason: null,
      verifyLeft: options.verify ?? 2,
    };
    intrabarChains.set(recorder, chain);
  }
  if (chain.reason) return fullRun(chain.reason);

  const memory = chain.memory;
  // A resumed run changes the memory in place: it is usable again only when the run has ended.
  chain.memory = null;
  if (!memory || n < chain.n) {
    const inc = newActiveRun('record', bars, 0, null);
    execute(options.engine, inc);
    if (inc.blocked) chain.reason = inc.blocked;
    else {
      chain.memory = inc.next;
      chain.n = n;
    }
    return { from: 0, incremental: false, fullRunReason: chain.reason };
  }

  const from = chain.n - 1;
  const start = incremental.plainCopy(recorder.varip);
  if (start === incremental.NOT_COPIED) {
    chain.reason = 'a varip value that is not plain data';
    return fullRun(chain.reason);
  }
  const verifying = chain.verifyLeft > 0;
  const log: unknown[] | null = verifying ? [] : null;
  const writes: Array<() => void> = [];
  const inc = newActiveRun('resume', bars, from, memory);
  try {
    execute(intrabarEngine(options.engine, log, writes), inc);
  } catch (err) {
    // The run is calculated in full instead: the varip values back to the start, the kept order calls dropped. An
    // error of the script is the full run's (it throws it again).
    setVarip(recorder, start as unknown[]);
    if (err instanceof incremental.ResumeAborted) chain.reason = err.reason;
    return fullRun(chain.reason);
  }
  if (verifying) {
    chain.verifyLeft--;
    const resumedVarip = incremental.plainCopy(recorder.varip);
    setVarip(recorder, start as unknown[]);
    const fullLog: unknown[] = [];
    execute(intrabarEngine(options.engine, fullLog, null), null);
    if (resumedVarip === incremental.NOT_COPIED || !sameResult(log, fullLog) || !sameResult(resumedVarip, recorder.varip)) {
      chain.reason = 'a resumed intrabar run differs from a full run (state kept outside persist()?)';
      return { from: 0, incremental: false, fullRunReason: chain.reason };
    }
  } else {
    for (const call of writes) call();
  }
  chain.memory = inc.next;
  chain.n = n;
  return { from, incremental: true, fullRunReason: null };
}

/** The state of an incremental run: a recorded one (full), or one resumed at bar `from` from `prev`. */
function newActiveRun(
  mode: 'record' | 'resume',
  b: Bar[],
  from: number,
  prev: incremental.RunMemory | null
): incremental.ActiveRun {
  const next = incremental.emptyMemory(b.length);
  // the block that draws stays the one of the previous run (the forming bar may not draw)
  if (mode === 'resume' && prev) next.drawingBlock = prev.drawingBlock;
  return {
    mode,
    from,
    bars: b,
    prev: mode === 'resume' ? prev : null,
    next,
    seriesSlot: 0,
    taSlot: 0,
    blockSlot: 0,
    plotSlot: 0,
    boxSlot: 0,
    drawSlot: 0,
    block: -1,
    boxes: [],
    blocked: null,
    reusePlots: false,
  };
}

// ── Incremental runs (#196) ──────────────────────────────────────────────────

/** The result of {@link ScriptRun.update}. */
export interface ScriptRunUpdate extends ScriptRunResult {
  /** First bar calculated: the forming bar of the previous update (a resumed run), or 0 (a full run) */
  from: number;
  /** The update was resumed from the state of the last confirmed bar */
  incremental: boolean;
}

export interface ScriptRunOptions extends ScriptOptions {
  /**
   * Resumed updates also calculated in full and compared, the first ones of the run (default 2): a difference makes
   * the next updates full runs (a script that keeps state outside persist() boxes)
   */
  verify?: number;
  /**
   * The points of a plot are kept in one array from one update to the next (default false: a resumed update gives a
   * copy of the points it keeps, which reads every point). A resumed update then changes the `plots[id]` arrays of the
   * previous result in place: the host reads them before the next update and does not keep them.
   */
  reusePlots?: boolean;
}

/** What the host knows about an update (see {@link ScriptRun.update}). */
export interface ScriptRunUpdateOptions {
  /**
   * Index of the first bar that differs from the bars of the previous update, when the host knows it
   * (`bars.length - 1` for a new price of the forming bar; the index of the previous forming bar when bars were added
   * after it). The bars before it are then not compared with the previous ones, which reads every bar. The host
   * answers for it: a change before this index is not seen. An index before the forming bar of the previous update
   * gives a full run. Default: the bars are compared.
   */
  changedFrom?: number;
}

/** A script calculated again on each update of the chart bars (see {@link createScriptRun}). */
export interface ScriptRun {
  /**
   * The script on `bars`: resumed from the forming bar of the previous update when the bars before it did not change
   * (a live update of the forming bar, or new bars after it), else a full run.
   */
  update(bars: Bar[], chart?: ChartContext, options?: ScriptRunUpdateOptions): ScriptRunUpdate;
  /** Why the updates are full runs: a feature that is not resumed, or a verification difference (null: resumed) */
  readonly fullRunReason: string | null;
}

/** Chart context fields that only change the last bar (barstate of the forming bar). */
const LAST_BAR_FIELDS = new Set(['lastBarConfirmed', 'lastBarNew', 'realtime', 'now']);

/** The visible range of the chart: part of the chart only for a script that reads it. */
const VISIBLE_RANGE_FIELDS = new Set(['leftVisibleBarTime', 'rightVisibleBarTime']);

function sameChart(a: ChartContext, b: ChartContext, visibleRange = true): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (LAST_BAR_FIELDS.has(k) || (!visibleRange && VISIBLE_RANGE_FIELDS.has(k))) continue;
    if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

/** The bar values an update compares with the next one. */
interface BarsCopy {
  n: number;
  values: Float64Array;
}

/** `b` in `copy` from bar `from` on (the bars before are already there); a new copy when `copy` is null. */
function copyBars(b: readonly Bar[], copy: BarsCopy | null = null, from = 0): BarsCopy {
  let values = copy?.values ?? new Float64Array(Math.max(16, b.length) * 6);
  if (values.length < b.length * 6) {
    const grown = new Float64Array(b.length * 12);
    grown.set(values.subarray(0, from * 6));
    values = grown;
  }
  for (let i = from; i < b.length; i++) {
    const x = b[i]!;
    const o = i * 6;
    values[o] = x.time as number;
    values[o + 1] = x.open;
    values[o + 2] = x.high;
    values[o + 3] = x.low;
    values[o + 4] = x.close;
    values[o + 5] = x.volume ?? NaN;
  }
  return { n: b.length, values };
}

/** a and b are the same number (NaN equal to NaN, -0 not 0) */
const sameNumber = (a: number, b: number): boolean => a === b ? a !== 0 || 1 / a === 1 / b : a !== a && b !== b;

/** The first `count` bars of `b` have the values of `copy`. */
function sameBars(copy: BarsCopy, b: readonly Bar[], count: number): boolean {
  const v = copy.values;
  for (let i = 0; i < count; i++) {
    const x = b[i]!;
    const o = i * 6;
    if (
      !sameNumber(v[o]!, x.time as number) || !sameNumber(v[o + 1]!, x.open) || !sameNumber(v[o + 2]!, x.high) ||
      !sameNumber(v[o + 3]!, x.low) || !sameNumber(v[o + 4]!, x.close) || !sameNumber(v[o + 5]!, x.volume ?? NaN)
    ) {
      return false;
    }
  }
  return true;
}

/** Two run results with the same values (numbers compared with Object.is: NaN equal, -0 not 0). */
function sameResult(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!sameResult((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

/**
 * Host-side: a script that calculates only the newest bars on a live update. Scripts never call it. The first
 * update is a full run; it keeps,
 * for the next one, what the script created (its Series, ta.* calls, eachBar() blocks, persist() boxes and plots) with
 * their state at the end of the last confirmed bar. An update whose bars are the same up to the forming bar of the
 * previous update (a new price of the forming bar, or new bars after it) runs the script again from that bar only;
 * the result is the same as a full run on the same bars. Other changes (history loaded, inputs, symbol, timeframe or
 * other chart fields) run it in full.
 *
 * The state the script keeps from one bar to the next has to be in `persist()` boxes (not in `let` variables outside the
 * eachBar() callbacks, which a resumed run cannot put back). The first resumed updates are also calculated in full and
 * compared (`verify`): a difference makes the next updates full runs. Not resumed yet, so calculated in full: drawings,
 * request.security, strategies, varip, timenow, last_bar_index, BarContext.n, barstate.islastconfirmedhistory
 * (`fullRunReason` names the first one met).
 * @param body - The script body, a function that runs the script's statements.
 * @param inputs - Input values by input id. Default: `{}` (every input at its default).
 * @param chart - The chart context (timeframe, time zone, session, symbol...); an update can give a new one.
 *   Default: `{}`.
 * @param options - The executeScript() options, plus `verify` (resumed updates also run in full and compared) and
 *   `reusePlots` (the plot points kept in one array from one update to the next). Default: `{}`.
 * @returns A run: call `update(bars, chart?, { changedFrom }?)` on each change of the bars; `fullRunReason` says why
 *   it does not resume.
 */
export function createScriptRun(
  body: () => void,
  inputs: Record<string, unknown> = {},
  chart: ChartContext = {},
  options: ScriptRunOptions = {}
): ScriptRun {
  let memory: incremental.RunMemory | null = null;
  let previous: BarsCopy | null = null;
  let previousChart: ChartContext = chart;
  let reason: string | null = null;
  let verifyLeft = options.verify ?? 2;
  /** A bar calculated so far read the visible range. */
  let rangeRead = false;
  /** The log messages of the last update: a resumed update keeps those of the bars it does not calculate again. */
  let lastLogs: LogEntry[] | undefined;

  const newRun = (mode: 'record' | 'resume', b: Bar[], from: number): incremental.ActiveRun =>
    newActiveRun(mode, b, from, memory);

  const full = (b: Bar[], c: ChartContext): ScriptRunUpdate => {
    memory = null;
    if (reason) return { ...runBody(body, b, inputs, c, options, null), from: 0, incremental: false };
    const inc = newRun('record', b, 0);
    const result = runBody(body, b, inputs, c, options, inc);
    if (inc.blocked) reason = inc.blocked;
    else memory = inc.next;
    return { ...result, from: 0, incremental: false };
  };

  return {
    get fullRunReason() {
      return reason;
    },
    update(b: Bar[], c: ChartContext = previousChart, update: ScriptRunUpdateOptions = {}): ScriptRunUpdate {
      const last = previous;
      const m = memory;
      const resumable =
        !reason && m !== null && last !== null && last.n >= 1 && b.length >= last.n && sameChart(previousChart, c, rangeRead) &&
        // the host's word on the first changed bar, or the bars before the forming bar compared one by one
        (update.changedFrom !== undefined ? update.changedFrom >= last.n - 1 : sameBars(last, b, last.n - 1));
      previousChart = c;
      let out: ScriptRunUpdate;
      if (!resumable) {
        out = full(b, c);
      } else {
        const from = last!.n - 1;
        const inc = newRun('resume', b, from);
        inc.reusePlots = options.reusePlots === true;
        let result: ScriptRunResult | null = null;
        try {
          result = runBody(body, b, inputs, c, options, inc);
          result.result.logs = resumedLogs(lastLogs, result.result.logs, from);
          result.usesVisibleRange ||= rangeRead;
        } catch (err) {
          // the memory is changed in place by a resumed run: an error leaves it unusable
          memory = null;
          previous = null;
          if (!(err instanceof incremental.ResumeAborted)) throw err;
          reason = err.reason;
        }
        if (result && verifyLeft > 0) {
          verifyLeft--;
          const check = runBody(body, b, inputs, c, options, null);
          check.usesVisibleRange = result.usesVisibleRange;
          if (!sameResult(result, check)) {
            reason = 'a resumed update differs from a full run (state kept outside persist()?)';
            result = check;
          }
        }
        if (result && !reason) {
          memory = inc.next;
          out = { ...result, from, incremental: true };
        } else {
          out = result && reason ? { ...result, from: 0, incremental: false } : full(b, c);
          memory = null;
        }
      }
      previous = out.incremental && last ? copyBars(b, last, last.n - 1) : copyBars(b);
      lastLogs = out.result.logs;
      rangeRead = out.usesVisibleRange;
      return out;
    },
  };
}

// ── varip ────────────────────────────────────────────────────────────────────

/** How `varip` boxes read and write in the running code. */
interface VaripRun {
  /** Next slot (boxes are numbered in their call order in the script). */
  slot: number;
  recorder: StrategyRecorder | null;
  /** live: the recorder's current values; replay: the copy of a replayed bar's start values. */
  mode: 'live' | 'replay';
  scratch: unknown[] | null;
}
let varipRun: VaripRun = { slot: 0, recorder: null, mode: 'live', scratch: null };

/** A `varip` variable: `.value` reads and writes it. */
export interface VaripVariable<T> {
  /** The current value of the variable. */
  value: T;
}

/**
 * A strategy variable that keeps the changes made while a bar is calculated again inside the bar (on order fills or
 * ticks). A plain variable comes back to its value at the start of the bar on each of those runs; a `varip` one does
 * not, so it can count fills or ticks. Declare it once in the script body (outside the callbacks), in the same order
 * on each run; read and write `.value` in strategy.eachBar(). Without intrabar runs it is a plain variable.
 * @param initial - The starting value.
 * @returns A box whose `.value` reads and writes the variable.
 * @example
 * ```js
 * const updatesInTrade = varip(0);
 * strategy.eachBar((c) => {
 *   if (strategy.position_size !== 0) updatesInTrade.value += 1;
 * });
 * ```
 */
export function varip<T>(initial: T): VaripVariable<T> {
  collector();
  // the intrabar runs of a backtest resume with varip values read in strategy.eachBar() (#206)
  if (!intrabarRun) incremental.nonIncremental('varip');
  const slot = varipRun.slot++;
  const state = varipRun;
  const rec = state.recorder;
  if (!rec) {
    let current = initial;
    return {
      get value() {
        return current;
      },
      set value(v: T) {
        current = v;
      },
    };
  }
  if (rec.varip.length <= slot) rec.varip[slot] = initial;
  const store = (): unknown[] => {
    // elsewhere, a resumed run would keep values of the bars before calculated with older varip values
    if (incremental.active && !ctx?.strategy?.inLoop) incremental.nonIncremental('varip used outside strategy.eachBar()');
    return state.mode === 'replay' && state.scratch ? state.scratch : rec.varip;
  };
  return {
    get value() {
      return store()[slot] as T;
    },
    set value(v: T) {
      store()[slot] = v;
    },
  };
}

// ── persist ──────────────────────────────────────────────────────────────────

/** A `persist` variable: `.value` reads and writes it. */
export interface PersistVariable<T> {
  /** The current value of the variable. */
  value: T;
}

/**
 * A variable that keeps its value from one bar to the next, kept by the runtime. Declare it in the script body
 * (outside the callbacks), in the same order on each run, and read and write `.value` in one eachBar() callback. On a
 * live chart the runtime saves its value at the end of the last confirmed bar and puts it back before the forming bar
 * is calculated again, so only the newest bar is calculated: prefer it to a `let` variable outside the callback.
 * The script is calculated in full on each update (same results, slower) when the variable is used outside an
 * eachBar() callback, by two eachBar() blocks, or holds something else than plain data (numbers, strings, booleans,
 * arrays, plain objects, Map, Set). Calling it inside a bar loop throws.
 * @param initial - The value before the first bar.
 * @returns A box whose `.value` reads and writes the variable.
 * @example
 * ```js
 * const dir = persist(0);
 * const trend = eachBar((c) => {
 *   if (c.close > c.get(close, 1)) dir.value = 1;
 *   else if (c.close < c.get(close, 1)) dir.value = -1;
 *   return dir.value;
 * });
 * ```
 */
export function persist<T>(initial: T): PersistVariable<T> {
  collector();
  if (currentBar >= 0) {
    throw new Error('persist() is declared in the script body, outside the eachBar() callback (once per run).');
  }
  let current = initial;
  const run = incremental.active;
  if (!run) {
    return {
      get value() {
        return current;
      },
      set value(v: T) {
        current = v;
      },
    };
  }
  const slot = run.boxSlot++;
  run.boxes[slot] = {
    get: () => current,
    set: (v) => {
      current = v as T;
    },
  };
  if (run.mode === 'resume') run.next.boxOwner[slot] = run.prev?.boxOwner[slot];
  const touch = (): void => {
    if (incremental.active !== run) return;
    if (run.block < 0) {
      incremental.nonIncremental('persist() used outside eachBar()');
      return;
    }
    const owner = run.next.boxOwner[slot];
    if (owner === undefined) run.next.boxOwner[slot] = run.block;
    else if (owner !== run.block) incremental.nonIncremental('persist() used by two eachBar() blocks');
  };
  return {
    get value() {
      touch();
      return current;
    },
    set value(v: T) {
      touch();
      current = v;
    },
  };
}

// ── Declarations ─────────────────────────────────────────────────────────────

/**
 * Margins of a script on no scale (`scale.none`) over the price series: percents of the pane's
 * height left empty above and below its values, as the built-in Volume keeps its columns in the bottom quarter
 * (`{ top: 75, bottom: 0 }`). Without them, the pane's margins. Each side 0 to 100, together under 100.
 */
export interface ScaleMargins {
  /** Percent of the pane's height above the highest value. Default: the pane's top margin. */
  top?: number;
  /** Percent of the pane's height below the lowest value. Default: the pane's bottom margin. */
  bottom?: number;
}

/** The checked margins of a declaration (fractions of the pane's height), or undefined when not given. */
function declaredMargins(caller: string, m: ScaleMargins | undefined): { top?: number; bottom?: number } | undefined {
  if (m === undefined || m === null) return undefined;
  if (typeof m !== 'object') throw new ScriptError(`${caller}: scale_margins is { top, bottom }, got ${shown(m)}.`);
  const side = (name: 'top' | 'bottom'): number | undefined => {
    const v = m[name];
    if (v === undefined) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
      throw new ScriptError(`${caller}: scale_margins.${name} is a percent from 0 to 100, got ${shown(v)}.`);
    }
    return v / 100;
  };
  const top = side('top');
  const bottom = side('bottom');
  if ((top ?? 0) + (bottom ?? 0) >= 1) throw new ScriptError(`${caller}: scale_margins top and bottom together are under 100.`);
  if (top === undefined && bottom === undefined) return undefined;
  return { ...(top !== undefined ? { top } : {}), ...(bottom !== undefined ? { bottom } : {}) };
}

/** Options of {@link indicator}. */
export interface IndicatorOptions {
  /** Short name shown in the chart legend. Default: the title. */
  shorttitle?: string;
  /** true: drawn on the price pane; false: in its own pane below the chart. Default: false. */
  overlay?: boolean;
  /** Number of decimals of the values shown in the legend and on the price scale. Default: the host's choice (the symbol's precision). */
  precision?: number;
  /** Number format of the values: `format.price`, `format.volume`, `format.percent`, `format.mintick` or `format.inherit`. Default: `format.inherit`. */
  format?: string;
  /** The price scale the script uses: `scale.right`, `scale.left` or `scale.none`. Default: the host's choice. */
  scale?: 'right' | 'left' | 'none';
  /** Margins of the script's scale when it is on no scale over the price series: {@link ScaleMargins}. Default: the pane's. */
  scale_margins?: ScaleMargins;
  /** Most lines kept alive; above it the oldest are deleted (a few more may stay for a moment). Default: 50. */
  max_lines_count?: number;
  /** Most labels kept alive; above it the oldest are deleted. Default: 50. */
  max_labels_count?: number;
  /** Most boxes kept alive; above it the oldest are deleted. Default: 50. */
  max_boxes_count?: number;
  /** Most polylines kept alive; above it the oldest are deleted. Default: 50. */
  max_polylines_count?: number;
  /**
   * Where the script is drawn, instead of `overlay` (give one of the two): 'price' (on the price pane), 'separate'
   * (its own pane) or 'auto' (chosen from the plotted values: the price pane when they are prices, like an average;
   * its own pane otherwise, like an RSI). Default: not set (`overlay` decides).
   */
  pane?: 'price' | 'separate' | 'auto';
}

/**
 * Declares the script as an indicator: its title, its pane and how its values are shown. Call it once, at the top
 * of the script (a script declares either `indicator()` or `strategy()`). A script without a declaration runs with
 * the title "Untitled" in its own pane.
 * @param title - Name of the script, shown in the legend and the settings.
 * @param options - Pane, short title, number format and drawing limits. Default: `{}` (own pane).
 * @example
 * ```js
 * indicator("My SMA", { overlay: true, precision: 2 });
 * plot(ta.sma(close, 20), "SMA");
 * ```
 */
export function indicator(title: string, options: IndicatorOptions = {}): void {
  const c = collector();
  declare(c, 'indicator');
  c.title = title;
  c.shortTitle = options.shorttitle;
  if (options.pane !== undefined) {
    if (!['price', 'separate', 'auto'].includes(options.pane)) {
      throw new ScriptError(`indicator(): pane is 'price', 'separate' or 'auto', got ${shown(options.pane)}.`);
    }
    if (options.overlay !== undefined) throw new ScriptError('indicator(): give overlay or pane, not both.');
  }
  c.overlay = options.pane === 'price' ? true : options.pane === undefined ? (options.overlay ?? false) : false;
  c.paneAuto = options.pane === 'auto';
  c.pane = options.pane;
  c.precision = options.precision;
  c.format = options.format;
  c.scale = options.scale;
  c.scaleMargins = declaredMargins('indicator()', options.scale_margins);
  setDrawingLimits({
    line: options.max_lines_count,
    label: options.max_labels_count,
    box: options.max_boxes_count,
    polyline: options.max_polylines_count,
  });
}

function declare(c: Collector, kind: 'indicator' | 'strategy'): void {
  if (c.declaration) {
    throw new Error(`${kind}(): the script already declared ${c.declaration}(); a script has one declaration.`);
  }
  c.declaration = kind;
}

/** Options of every `input.*` kind: where the input is listed in the settings and how it behaves. */
export interface InputOptions {
  /** Group title: every input with the same `group` is listed under it, at the place of the group's first input. Default: no group. */
  group?: string;
  /** Inputs with the same `inline` id share one row of their group (ungrouped inputs share rows among themselves). Default: a row of its own. */
  inline?: string;
  /** Help text shown next to the input. Default: none. */
  tooltip?: string;
  /** true: the host asks for the value when the script is added to a chart. Default: false. */
  confirm?: boolean;
  /**
   * Where the value is shown besides the settings: `display.all`, `display.none`, `display.status_line` or
   * `display.data_window`. Default: 'none' for bool, color, time and text_area inputs, 'all' for the others.
   */
  display?: InputConfig['display'];
  /**
   * false greys the input out in the settings (it keeps its value). A boolean (`active: showMa`), or a condition on
   * input ids that a host can apply without running the script (`active: 'ma_1'`,
   * `active: { input: 'type', ne: 'None' }`). Default: true.
   */
  active?: boolean | InputCondition;
  /**
   * The id of the input (letters, digits and _): the name of its value in the inputs given to the run. Default: made
   * from the title ("Fast length" gives fast_length), which changes when the title changes.
   */
  id?: string;
}

/** Options of `input.int()` and `input.float()`. */
export interface NumericInputOptions extends InputOptions {
  /** Smallest value the user can enter. Default: no minimum. */
  minval?: number;
  /** Largest value the user can enter. Default: no maximum. */
  maxval?: number;
  /** Step of the arrows of the number field. Default: the host's choice (1 for an int). */
  step?: number;
  /** The values to choose from (the host shows a drop-down list). Default: a free number field. */
  options?: number[];
}

/** A field of an enum made with `defineEnum()`: its name and title. `String(field)` is the title. */
export interface EnumField {
  /** The field's name, as written in `defineEnum()` (`"sma"`). */
  readonly name: string;
  /** The field's title, shown in the settings (`"Simple"`); the name when the title was empty. */
  readonly title: string;
  /** The title, so `String(field)` and `str.tostring(field)` give it. */
  toString(): string;
}

/** Options of `input.enum()`. */
export interface EnumInputOptions extends InputOptions {
  /** The fields to choose from, all of the default's enum. Default: every field of the enum. */
  options?: EnumField[];
}

/** A class, not a plain object: a field passed where the options can be is not read as named arguments. */
class EnumFieldValue implements EnumField {
  constructor(readonly name: string, readonly title: string) {
    Object.freeze(this);
  }
  toString(): string {
    return this.title;
  }
}

/** The fields of each enum, by field: `input.enum()` lists them from its default. */
const enumFieldsOf = new WeakMap<EnumField, readonly EnumField[]>();

/**
 * Makes an enum: a fixed set of named fields, each with a title, for a choice list (`input.enum()`) or a state with
 * a few values. Fields compare with `===`; `field.name` is the name, `field.title` and `String(field)` the title.
 * @param fields - An object of field names and titles, e.g. `{ sma: "Simple", ema: "Exponential" }`; an empty title
 *   is the name.
 * @returns A frozen object with one {@link EnumField} per name.
 * @example
 * ```js
 * const MaType = defineEnum({ sma: "Simple", ema: "Exponential" });
 * const maType = input.enum(MaType.sma, "Average");
 * plot(maType === MaType.ema ? ta.ema(close, 20) : ta.sma(close, 20), "MA");
 * ```
 */
export function defineEnum<K extends string>(fields: Record<K, string>): { readonly [P in K]: EnumField } {
  if (!isPlainObject(fields) || Object.keys(fields).length === 0) {
    throw new TypeError('defineEnum(): the fields are an object of names and titles, e.g. { sma: "Simple", ema: "Exponential" }.');
  }
  const list: EnumField[] = [];
  const out: Record<string, EnumField> = {};
  for (const [name, title] of Object.entries(fields)) {
    if (title !== undefined && typeof title !== 'string') throw new TypeError(`defineEnum(): the title of "${name}" is a string.`);
    const field = new EnumFieldValue(name, title || name);
    list.push(field);
    out[name] = field;
  }
  for (const field of list) enumFieldsOf.set(field, list);
  return Object.freeze(out) as { readonly [P in K]: EnumField };
}

/** Options of `input.string()`, `input.timeframe()`, `input.session()` and `input.symbol()`. */
export interface StringInputOptions extends InputOptions {
  /** The values to choose from (the host shows a drop-down list). Default: a free text field (or the kind's own picker). */
  options?: string[];
}

/** The InputConfig fields of the common input options (unset options are left out). */
function common(opts: InputOptions): Partial<InputConfig> {
  const out: Partial<InputConfig> = {};
  if (opts.group !== undefined) out.group = opts.group;
  if (opts.inline !== undefined) out.inline = opts.inline;
  if (opts.tooltip !== undefined) out.tooltip = opts.tooltip;
  if (opts.confirm !== undefined) out.confirm = opts.confirm;
  if (opts.display !== undefined) out.display = opts.display;
  if (opts.active !== undefined) out.active = opts.active;
  if (opts.id !== undefined) out.id = opts.id;
  return out;
}

/** Declares the input in the collector and returns its current value (the
 *  host-supplied override when present, else the default). */
function registerInput<T>(config: Omit<InputConfig, 'id'>, fallbackId: string): T {
  const c = collector();
  const wanted = (config as Partial<InputConfig>).id;
  let id: string;
  if (wanted !== undefined) {
    if (typeof wanted !== 'string' || !/^[A-Za-z_]\w*$/.test(wanted)) {
      throw new ScriptError(`input id ${shown(wanted)}: letters, digits and _ only, not starting with a digit, e.g. "fast_length".`);
    }
    if (c.inputIds.has(wanted)) throw new ScriptError(`Two inputs have the id "${wanted}": give each its own.`);
    c.inputIds.add(wanted);
    id = wanted;
  } else {
    id = slugId(config.title, fallbackId, c.inputIds);
  }
  c.inputConfig.push({ ...config, id });
  c.defaultInputs[id] = config.defval;
  const value = c.inputValues[id];
  if (c.strict && value !== undefined) checkInputValue({ id, ...config }, id, value);
  return (value === undefined ? config.defval : value) as T;
}

/** `idKind`: the kind in the id of an input without title (a price input keeps the ids of the float input it was). */
function registerNumeric(type: 'int' | 'float' | 'price', defval: number, title?: string, opts: NumericInputOptions = {}, idKind: string = type): number {
  const v = registerInput<unknown>(
    { type, defval, title, min: opts.minval, max: opts.maxval, step: opts.step, ...(opts.options ? { options: opts.options } : {}), ...common(opts) },
    `input_${idKind}`
  );
  return typeof v === 'number' ? v : defval;
}

/** Named arguments of an input: its options, with `title` (and `defval` when every argument is named). */
type InputArgs<O, D> = O & { title?: string; defval?: D };

const COMMON_INPUT_KEYS = ['tooltip', 'inline', 'group', 'confirm', 'display', 'active', 'id'] as const;
/** The PineScript arguments of each input kind (named arguments are checked against them). */
const INPUT_KEYS: Record<string, readonly string[]> = {
  int: ['defval', 'title', 'minval', 'maxval', 'step', 'options', ...COMMON_INPUT_KEYS],
  float: ['defval', 'title', 'minval', 'maxval', 'step', 'options', ...COMMON_INPUT_KEYS],
  enum: ['defval', 'title', 'options', ...COMMON_INPUT_KEYS],
  price: ['defval', 'title', ...COMMON_INPUT_KEYS],
  bool: ['defval', 'title', ...COMMON_INPUT_KEYS],
  string: ['defval', 'title', 'options', ...COMMON_INPUT_KEYS],
  text_area: ['defval', 'title', ...COMMON_INPUT_KEYS],
  color: ['defval', 'title', ...COMMON_INPUT_KEYS],
  source: ['defval', 'title', ...COMMON_INPUT_KEYS],
  timeframe: ['defval', 'title', 'options', ...COMMON_INPUT_KEYS],
  session: ['defval', 'title', 'options', ...COMMON_INPUT_KEYS],
  symbol: ['defval', 'title', 'options', ...COMMON_INPUT_KEYS],
  time: ['defval', 'title', ...COMMON_INPUT_KEYS],
};

/**
 * The default, title and options of an `input.*` call, as PineScript writes it: `(defval, title, options)`,
 * `(defval, { title, ...options })` or every argument by name (`{ defval, title, ...options }`). An unknown named
 * argument throws with the closest names (`min` for `minval`).
 */
function inputArgs<D, O extends object>(
  kind: string,
  defvalOrArgs: unknown,
  titleOrArgs: unknown,
  opts: O | undefined
): { defval: D; title: string | undefined; opts: O } {
  const name = `input.${kind}`;
  const keys = INPUT_KEYS[kind]!;
  let named: Record<string, unknown> = {};
  let defval = defvalOrArgs;
  let title: unknown = titleOrArgs;
  if (isPlainObject(defvalOrArgs)) {
    named = { ...defvalOrArgs };
    defval = named.defval;
    title = undefined;
  } else if (isPlainObject(titleOrArgs)) {
    named = { ...titleOrArgs };
    title = undefined;
  }
  if (opts !== undefined) {
    if (!isPlainObject(opts)) throw new TypeError(`${name}(): the options are an object, e.g. { tooltip: "..." }.`);
    named = { ...named, ...opts };
  }
  for (const key of Object.keys(named)) if (!keys.includes(key)) throw unknownArgument(name, key, keys);
  if (title !== undefined && typeof title !== 'string') {
    throw new TypeError(`${name}(): the title is a string, got ${typeof title}.`);
  }
  const { defval: namedDefval, title: namedTitle, ...rest } = named;
  return {
    defval: (defval ?? namedDefval) as D,
    title: (title as string | undefined) ?? (namedTitle as string | undefined),
    opts: rest as O,
  };
}

/**
 * Script inputs: each `input.*` call declares a setting the user can change AND returns its current value (the
 * user's value when there is one, else the default). The arguments after the default can be named:
 * `input.int(14, "Length", { minval: 1 })`, `input.int(14, { title: "Length", minval: 1 })` or
 * `input.int({ defval: 14, title: "Length" })`. The input id is the title in snake case ("Fast length" is
 * `fast_length`); keep titles stable, a renamed input loses the user's value.
 */
export const input = strictNamespace('input', {
  /**
   * Declares a whole-number setting (a length, a count) and returns its value, rounded to an integer.
   * @param defval - Default value, or every argument by name (`{ defval, title, minval... }`).
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_int`).
   * @param opts - `minval`, `maxval`, `step`, `options` (a choice list) and the common input options.
   * @returns The current value: the user's value, else `defval`.
   * @example
   * ```js
   * const length = input.int(14, "Length", { minval: 1, maxval: 500 });
   * plot(ta.rsi(close, length), "RSI");
   * ```
   */
  int(defval: number | InputArgs<NumericInputOptions, number>, title?: string | InputArgs<NumericInputOptions, number>, opts?: NumericInputOptions): number {
    const a = inputArgs<number, NumericInputOptions>('int', defval, title, opts);
    return Math.round(registerNumeric('int', a.defval, a.title, a.opts));
  },
  /**
   * Declares a decimal-number setting (a multiplier, a percent, a level) and returns its value.
   * @param defval - Default value, or every argument by name (`{ defval, title, minval... }`).
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_float`).
   * @param opts - `minval`, `maxval`, `step`, `options` (a choice list) and the common input options.
   * @returns The current value: the user's value, else `defval`.
   * @example
   * ```js
   * const mult = input.float(2.0, "Multiplier", { minval: 0.1, step: 0.1 });
   * const [basis, upper, lower] = ta.bb(close, 20, mult);
   * ```
   */
  float(defval: number | InputArgs<NumericInputOptions, number>, title?: string | InputArgs<NumericInputOptions, number>, opts?: NumericInputOptions): number {
    const a = inputArgs<number, NumericInputOptions>('float', defval, title, opts);
    return registerNumeric('float', a.defval, a.title, a.opts);
  },
  /**
   * Declares an on / off setting (a checkbox) and returns its value. Shown only in the settings by default.
   * @param defval - Default value, or every argument by name (`{ defval, title... }`).
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_bool`).
   * @param opts - The common input options (`group`, `inline`, `tooltip`, `confirm`, `display`, `active`, `id`).
   * @returns The current value: the user's value, else `defval`.
   * @example
   * ```js
   * const showMa = input.bool(true, "Show MA");
   * plot(ta.sma(close, 20), "MA", { display: showMa ? display.all : display.none });
   * ```
   */
  bool(defval: boolean | InputArgs<InputOptions, boolean>, title?: string | InputArgs<InputOptions, boolean>, opts?: InputOptions): boolean {
    const a = inputArgs<boolean, InputOptions>('bool', defval, title, opts);
    return registerInput<boolean>({ type: 'bool', defval: a.defval, title: a.title, ...common(a.opts) }, 'input_bool');
  },
  /**
   * Declares a text setting and returns its value; with `options`, a drop-down list of choices.
   * @param defval - Default value (one of `options` when they are given), or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_string`).
   * @param opts - `options` (a choice list) and the common input options.
   * @returns The current value: the user's value, else `defval`.
   * @example
   * ```js
   * const maType = input.string("EMA", "MA type", { options: ["SMA", "EMA"] });
   * const ma = maType === "SMA" ? ta.sma(close, 20) : ta.ema(close, 20);
   * ```
   */
  string(defval: string | InputArgs<StringInputOptions, string>, title?: string | InputArgs<StringInputOptions, string>, opts?: StringInputOptions): string {
    const a = inputArgs<string, StringInputOptions>('string', defval, title, opts);
    return registerInput<string>({ type: 'string', defval: a.defval, title: a.title, options: a.opts.options, ...common(a.opts) }, 'input_string');
  },
  /**
   * Declares a multi-line text setting (lines separated by a newline) and returns its value, e.g. a list of levels
   * the script parses. Shown only in the settings by default.
   * @param defval - Default text, or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_text_area`).
   * @param opts - The common input options.
   * @returns The current text: the user's text, else `defval`.
   * @example
   * ```js
   * const text = input.text_area("100\n105\n110", "Levels");
   * for (const lvl of text.split("\n")) hline(Number(lvl), "Level " + lvl);
   * ```
   */
  text_area(defval: string | InputArgs<InputOptions, string>, title?: string | InputArgs<InputOptions, string>, opts?: InputOptions): string {
    const a = inputArgs<string, InputOptions>('text_area', defval, title, opts);
    return registerInput<string>({ type: 'text_area', defval: a.defval, title: a.title, ...common(a.opts) }, 'input_text_area');
  },
  /**
   * Declares a colour setting (a colour picker) and returns its value. The default's transparency is kept to 2
   * decimals (`color.new(c, 90)` gives the alpha byte 26); a value given by the host is used as it is. Shown only in
   * the settings by default.
   * @param defval - Default colour (`color.blue`, `"#2962FF"`, `color.new(...)`), or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_color`).
   * @param opts - The common input options.
   * @returns The current colour string: the user's colour, else `defval`.
   * @example
   * ```js
   * const lineColor = input.color(color.teal, "Line colour");
   * plot(ta.ema(close, 20), "EMA", { color: lineColor });
   * ```
   */
  color(defval: string | InputArgs<InputOptions, string>, title?: string | InputArgs<InputOptions, string>, opts?: InputOptions): string {
    const a = inputArgs<string, InputOptions>('color', defval, title, opts);
    return registerInput<string>({ type: 'color', defval: inputColorDefault(a.defval), title: a.title, ...common(a.opts) }, 'input_color');
  },
  /**
   * Declares a source setting (the price a calculation reads) and returns it as a Series. The choices are `open`,
   * `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4`, `hlcc4`, and the outputs of other scripts on the chart
   * when the host allows it (an unknown source gives `close`).
   * @param defval - Default source, by name (`"close"`) or as the built-in Series (`close`), or every argument by
   *   name. Default: `"close"`.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_source`).
   * @param opts - The common input options.
   * @returns The chosen source as a Series.
   * @example
   * ```js
   * const src = input.source(close, "Source");
   * plot(ta.sma(src, 20), "SMA");
   * ```
   */
  source(defval: string | Series = 'close', title?: string | InputArgs<InputOptions, string | Series>, opts?: InputOptions): Series {
    const a = inputArgs<string | Series, InputOptions>('source', defval, title, opts);
    const name = registerInput<string>({ type: 'source', defval: sourceName(a.defval ?? 'close'), title: a.title, ...common(a.opts) }, 'input_source');
    return sourceSeries(name);
  },
  /**
   * Declares a timeframe setting (a timeframe picker) and returns its value, for `request.security()` or
   * `timeframe.change()`.
   * @param defval - Default timeframe: `"60"` (60 minutes), `"D"`, `"W"`, `"M"`...; `""` is the chart's timeframe.
   *   Or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_timeframe`).
   * @param opts - `options` (a choice list of timeframes) and the common input options.
   * @returns The current timeframe string (`""`: the chart's timeframe).
   * @example
   * ```js
   * const tf = input.timeframe("D", "Higher timeframe");
   * const htfClose = request.security("", tf, () => close);
   * ```
   */
  timeframe(defval: string | InputArgs<StringInputOptions, string>, title?: string | InputArgs<StringInputOptions, string>, opts?: StringInputOptions): string {
    const a = inputArgs<string, StringInputOptions>('timeframe', defval, title, opts);
    return registerInput<string>({ type: 'timeframe', defval: a.defval, title: a.title, options: a.opts.options, ...common(a.opts) }, 'input_timeframe');
  },
  /**
   * Declares a trading-hours setting and returns its value, a session string for `time()` or `inSession()`.
   * @param defval - Default session: `"HHMM-HHMM"`, optionally followed by `:` and the days (1 = Sunday ...
   *   7 = Saturday), e.g. `"0930-1600"` or `"0930-1600:23456"`. Or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_session`).
   * @param opts - `options` (a choice list of sessions) and the common input options.
   * @returns The current session string.
   * @example
   * ```js
   * const sess = input.session("0930-1600", "Session");
   * bgcolor(color.when(na(time("", sess)).not(), color.new(color.blue, 90)));
   * ```
   */
  session(defval: string | InputArgs<StringInputOptions, string>, title?: string | InputArgs<StringInputOptions, string>, opts?: StringInputOptions): string {
    const a = inputArgs<string, StringInputOptions>('session', defval, title, opts);
    return registerInput<string>({ type: 'session', defval: a.defval, title: a.title, options: a.opts.options, ...common(a.opts) }, 'input_session');
  },
  /**
   * Declares a symbol setting (a symbol search) and returns its value, a ticker id for `request.security()` of
   * another symbol.
   * @param defval - Default ticker id, `"EXCHANGE:TICKER"` (`"NASDAQ:MSFT"`), or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_symbol`).
   * @param opts - `options` (a choice list of symbols) and the common input options.
   * @returns The current ticker id.
   * @example
   * ```js
   * const other = input.symbol("NASDAQ:MSFT", "Compare with");
   * plot(request.security(other, "", () => close), "Other close");
   * ```
   */
  symbol(defval: string | InputArgs<StringInputOptions, string>, title?: string | InputArgs<StringInputOptions, string>, opts?: StringInputOptions): string {
    const a = inputArgs<string, StringInputOptions>('symbol', defval, title, opts);
    return registerInput<string>({ type: 'symbol', defval: a.defval, title: a.title, options: a.opts.options, ...common(a.opts) }, 'input_symbol');
  },
  /**
   * Declares a price-level setting (a number field) and returns its value. With `confirm: true` the host can ask the
   * user to pick it on the chart; an `inline` id shared with an `input.time()` makes one chart point of both.
   * @param defval - Default price, or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_float`).
   * @param opts - The common input options.
   * @returns The current price: the user's value, else `defval`.
   * @example
   * ```js
   * const level = input.price(100, "Level", { confirm: true });
   * hline(level, "Level");
   * ```
   */
  price(defval: number | InputArgs<InputOptions, number>, title?: string | InputArgs<InputOptions, number>, opts?: InputOptions): number {
    const a = inputArgs<number, InputOptions>('price', defval, title, opts);
    return registerNumeric('price', a.defval, a.title, a.opts, 'float');
  },
  /**
   * Declares a choice among the fields of an enum made with `defineEnum()` and returns the chosen field. The
   * settings list the fields by title; the host stores the field's name.
   * @param defval - Default field (`MaType.sma`), or every argument by name. It must be one of `options`.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_enum`).
   * @param opts - `options` (only these fields of the enum) and the common input options.
   * @returns The chosen field; compare it with `===`.
   * @example
   * ```js
   * const MaType = defineEnum({ sma: "Simple", ema: "Exponential" });
   * const maType = input.enum(MaType.sma, "Average");
   * const ma = maType === MaType.ema ? ta.ema(close, 20) : ta.sma(close, 20);
   * ```
   */
  enum<F extends EnumField>(defval: F | InputArgs<EnumInputOptions, F>, title?: string | InputArgs<EnumInputOptions, F>, opts?: EnumInputOptions): F {
    const a = inputArgs<F, EnumInputOptions>('enum', defval, title, opts);
    const fields = a.defval === undefined ? undefined : enumFieldsOf.get(a.defval);
    if (!fields) throw new TypeError('input.enum(): the default is a field of an enum made with defineEnum(), e.g. input.enum(MaType.sma, "Average").');
    const choices = a.opts.options ?? fields;
    for (const f of choices) {
      if (!fields.includes(f)) throw new TypeError('input.enum(): the options are fields of the enum of the default.');
    }
    if (!choices.includes(a.defval)) throw new TypeError('input.enum(): the default is one of the options.');
    const name = registerInput<unknown>(
      {
        type: 'enum',
        defval: a.defval.name,
        title: a.title,
        options: choices.map((f) => f.name),
        optionsTitles: Object.fromEntries(choices.map((f) => [f.name, f.title])),
        ...common(a.opts),
      },
      'input_enum'
    );
    return (choices.find((f) => f.name === name) ?? a.defval) as F;
  },
  /**
   * Declares a date-and-time setting and returns it as a UNIX time in milliseconds. With `confirm: true` the host
   * can ask the user to pick it on the chart. Shown only in the settings by default.
   * @param defval - Default time in ms, usually from `timestamp()`, or every argument by name.
   * @param title - Label in the settings, or the options with `title` in them. Default: none (id `input_time`).
   * @param opts - The common input options.
   * @returns The current time in ms: the user's value, else `defval`.
   * @example
   * ```js
   * const start = input.time(timestamp("2024-01-01"), "Start");
   * bgcolor(color.when(time.gte(start), color.new(color.green, 90)));
   * ```
   */
  time(defval: number | InputArgs<InputOptions, number>, title?: string | InputArgs<InputOptions, number>, opts?: InputOptions): number {
    const a = inputArgs<number, InputOptions>('time', defval, title, opts);
    const v = registerInput<unknown>({ type: 'time', defval: a.defval, title: a.title, ...common(a.opts) }, 'input_time');
    return typeof v === 'number' ? v : a.defval;
  },
});

// ── OHLCV builtins ───────────────────────────────────────────────────────────

/**
 * Opening price of each bar, as a Series. In a bar loop, `c.open` is the value of the current bar.
 * @example
 * ```js
 * const body = close.sub(open);
 * plot(body, "Body", { style: plot.style_columns });
 * ```
 */
export const open = Series.fromBars(ctxBars, 'open');
/**
 * Highest price of each bar, as a Series. In a bar loop, `c.high` is the value of the current bar.
 * @example
 * ```js
 * plot(ta.highest(high, 20), "20-bar high");
 * ```
 */
export const high = Series.fromBars(ctxBars, 'high');
/**
 * Lowest price of each bar, as a Series. In a bar loop, `c.low` is the value of the current bar.
 * @example
 * ```js
 * plot(ta.lowest(low, 20), "20-bar low");
 * ```
 */
export const low = Series.fromBars(ctxBars, 'low');
/**
 * Closing price of each bar, as a Series (on the forming bar, the latest price). The usual source of indicators.
 * In a bar loop, `c.close` is the value of the current bar.
 * @example
 * ```js
 * plot(ta.sma(close, 20), "SMA");
 * ```
 */
export const close = Series.fromBars(ctxBars, 'close');
/**
 * Traded volume of each bar, as a Series (NaN when the data has no volume). In a bar loop, `c.volume`.
 * @example
 * ```js
 * plot(volume, "Volume", { style: plot.style_columns });
 * ```
 */
export const volume = Series.fromBars(ctxBars, 'volume');
/**
 * Median price of each bar, (high + low) / 2, as a Series.
 * @example
 * ```js
 * plot(ta.sma(hl2, 10), "Median SMA");
 * ```
 */
export const hl2 = new Series(ctxBars, (b) => (b.high + b.low) / 2);
/**
 * Typical price of each bar, (high + low + close) / 3, as a Series.
 * @example
 * ```js
 * plot(ta.sma(hlc3, 20), "Typical SMA");
 * ```
 */
export const hlc3 = new Series(ctxBars, (b) => (b.high + b.low + b.close) / 3);
/**
 * Average price of each bar, (open + high + low + close) / 4, as a Series.
 * @example
 * ```js
 * plot(ohlc4, "OHLC average");
 * ```
 */
export const ohlc4 = new Series(ctxBars, (b) => (b.open + b.high + b.low + b.close) / 4);
/**
 * Weighted close of each bar, (high + low + close + close) / 4, as a Series.
 * @example
 * ```js
 * plot(ta.ema(hlcc4, 20), "Weighted close EMA");
 * ```
 */
export const hlcc4 = new Series(ctxBars, (b) => (b.high + b.low + 2 * b.close) / 4);
/**
 * Index of each bar, as a Series: 0 on the oldest bar, then 1, 2... In a bar loop, `c.i` is the same number.
 * @example
 * ```js
 * plotshape(bar_index.mod(10).eq(0), "Every 10 bars", { style: shape.circle });
 * ```
 */
export const bar_index = new Series(ctxBars, (_b, i) => i);
bar_index.fullHistory = true;
/**
 * Index of the last bar of the chart, the same on every bar, as a Series. In a bar loop, `c.n - 1` (a live chart
 * calculates a script that reads it in full; for the last bar, `c.get(barstate.islast) === 1`).
 * @example
 * ```js
 * bgcolor(color.when(bar_index.gte(last_bar_index.sub(9)), color.new(color.blue, 90)), { title: "Last 10 bars" });
 * ```
 */
export const last_bar_index = new Series(ctxBars, (_b, _i, data) => {
  // the same value on every bar, changed by a new bar: not kept by an incremental run (#196), but the same in the
  // intrabar runs of a backtest (the chart's last bar, #206)
  if (!intrabarRun) incremental.nonIncremental('last_bar_index');
  return chartBarCount(data.length) - 1;
});
last_bar_index.fullHistory = true;
// built-in price variables keep the whole history (no 5000-bar limit)
for (const s of [hl2, hlc3, ohlc4, hlcc4]) s.fullHistory = true;

const SOURCES: Record<string, Series> = { open, high, low, close, volume, hl2, hlc3, ohlc4, hlcc4 };

/** The name of a source default: `input.source(close)` as `input.source("close")` (PineScript passes the series). */
function sourceName(defval: string | Series): string {
  if (typeof defval === 'string') return defval;
  const name = Object.keys(SOURCES).find((k) => SOURCES[k] === defval);
  if (!name) {
    throw new Error('input.source(): the default must be a built-in source (open, high, low, close, volume, hl2, hlc3, ohlc4, hlcc4).');
  }
  return name;
}

function sourceSeries(name: string): Series {
  const builtin = SOURCES[name];
  if (builtin) return builtin;
  // Another source (study on study): its values as the host gives them now, aligned with the bars.
  const ext = externalSource(name);
  if (!ext) return close;
  const values = Array.from(ext);
  return new Series(ctxBars, (_bar, i) => values[i] ?? NaN);
}

// ── Bound ta namespace ───────────────────────────────────────────────────────

const bars = (): Bar[] => ctxBars.bars;

/** A Series bound to the context bars whose values come from one pass over all bars
 *  (cumulative indicators), recomputed when the bars version changes. */
function barsSeries(compute: (b: Bar[]) => Series): Series {
  let version = -1;
  let values: number[] = [];
  return new Series(ctxBars, (_bar, i, data) => {
    if (version !== ctxBars.version) {
      values = compute(data).toArray();
      version = ctxBars.version;
    }
    return values[i] ?? NaN;
  });
}

// ── Guards for script mistakes ───────────────────────────────────────────────

/** Edit distance of two names (for the "did you mean" of a namespace). */
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j]!;
      row[j] = Math.min(up + 1, row[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return row[b.length]!;
}

/** Names a tool reads to probe an object (promise, JSON, test matchers, module interop): never an error. */
const PROBED_NAMES = new Set(['then', 'toJSON', 'asymmetricMatch', 'nodeType', 'tagName', 'inspect', 'default']);

/**
 * Compile-time check that a namespace's documented interface lists exactly the members of its implementation: a
 * member added to one but not the other makes the call fail to type-check (the argument becomes `false`).
 */
function sameKeys<A, B>(_same: [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never] ? true : false): void {}

/**
 * A namespace whose unknown members throw instead of being `undefined`: `ta.smaa(close, 5)` fails with
 * "ta.smaa does not exist. Did you mean ta.sma?" rather than "ta.smaa is not a function", and `color.purpel`
 * fails where it is read rather than giving a plot with no colour.
 */
function strictNamespace<T extends object>(name: string, members: T): T {
  return new Proxy(members, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol' || prop in target || PROBED_NAMES.has(prop) || /^[_$@]/.test(prop)) {
        return Reflect.get(target, prop, receiver);
      }
      const keys = Object.keys(target);
      const lower = prop.toLowerCase();
      const ranked = keys
        .map((k) => ({ k, d: editDistance(lower, k.toLowerCase()) }))
        .filter(({ k, d }) => {
          const key = k.toLowerCase();
          return d <= Math.max(1, Math.floor(prop.length / 3)) || key.includes(lower) || (key.length >= 3 && lower.includes(key));
        })
        .sort((x, y) => x.d - y.d)
        .slice(0, 3)
        .map(({ k }) => `${name}.${k}`);
      throw new TypeError(
        `${name}.${prop} does not exist.` + (ranked.length ? ` Did you mean ${ranked.join(', ')}?` : '') +
          ' See docs/inventory.md for the supported functions.'
      );
    },
  });
}

/**
 * The ta.* functions compute a whole Series in one call. Called inside an eachBar() callback, a call runs again on
 * every bar (slow) and returns a Series, not the value of the bar, and it has no per-bar history: the call throws
 * with the fix.
 */
function outsideBarLoops<T extends Record<string, unknown>>(members: T, ns = 'ta'): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(members)) {
    if (typeof value !== 'function') {
      out[key] = value;
      continue;
    }
    const fn = value as (...args: unknown[]) => unknown;
    out[key] = function (this: unknown, ...args: unknown[]) {
      if (currentBar >= 0) {
        throw new Error(
          `${ns}.${key}() was called inside eachBar(): a ${ns}.* call computes the whole Series at once. ` +
            `Compute it before the loop (const x = ${ns}.${key}(...)) and read the bar's value with c.get(x). ` +
            'For a ta.* call that the script you port has inside an if block or a for loop, use the callsite.* call sites.'
        );
      }
      return fn.apply(this, args);
    };
  }
  return out as T;
}

/**
 * A ta.* call of the script that has a {@link taStep} machine (#196). Outside an incremental run, the array function
 * (`full`). In an incremental run, the machine steps every bar of a recorded run, and only the bars from the forming bar
 * of the previous run in a resumed one (the machine holds the state of the last confirmed bar): the same doubles
 * (tests/ta/step.test.ts).
 */
function stepped<R>(
  kind: string,
  make: () => BarStep<never[], unknown>,
  sources: Series[],
  args: (values: number[][], i: number) => unknown[],
  outs: number,
  full: () => R
): R {
  const run = incremental.active;
  if (!run) return full();
  const slot = run.taSlot++;
  const b = sources[0] ? (sources[0].bars as Bar[]) : bars();
  const n = b.length;
  const values = sources.map((s) => s.toArray());
  let mem: incremental.TaMemory;
  let from = 0;
  const prev = run.mode === 'resume' ? run.prev?.ta[slot] : undefined;
  if (run.mode === 'resume') {
    if (!prev || prev.kind !== kind) incremental.nonIncremental(`a new ta.${kind}() call`);
    from = run.from;
    // the arrays of the previous run are the run's own: their first values are kept in place
    mem = { kind, machine: prev!.machine, outs: prev!.outs };
  } else {
    mem = { kind, machine: make() as BarStep<unknown[], unknown>, outs: Array.from({ length: outs }, () => []) };
  }
  for (const o of mem.outs) o.length = n;
  for (let i = from; i < n; i++) {
    const r = mem.machine.step(...args(values, i));
    if (outs === 1) mem.outs[0]![i] = typeof r === 'boolean' ? (r ? 1 : 0) : (r as number);
    else for (let k = 0; k < outs; k++) mem.outs[k]![i] = (r as number[])[k]!;
    // the forming bar is not committed: the next update steps it again from the confirmed bars
    if (i < n - 1) mem.machine.commit();
  }
  run.next.ta[slot] = mem;
  const series = mem.outs.map((o) => Series.fromArray(b, o));
  return (outs === 1 ? series[0] : series) as R;
}

const at = (v: number[][], k: number, i: number): number => v[k]![i]!;
/** A condition is true on a bar when its value is non-zero and not NaN, as in `iff()`. */
const truthAt = (v: number[][], k: number, i: number): boolean => { const x = v[k]![i]!; return x !== 0 && !Number.isNaN(x); };

/** The ta.* calls computed bar by bar in an incremental run (a length given as a Series uses the array function). */
const steppedTa = {
  sma: (source: Series, length: number | Series): Series =>
    typeof length === 'number'
      ? stepped('sma', taStep.sma, [source], (v, i) => [at(v, 0, i), length], 1, () => taSeries.sma(source, length))
      : taSeries.sma(source, length),
  ema: (source: Series, length: number): Series =>
    stepped('ema', () => taStep.ema(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.ema(source, length)),
  rma: (source: Series, length: number): Series =>
    stepped('rma', () => taStep.rma(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.rma(source, length)),
  wma: (source: Series, length: number | Series): Series =>
    typeof length === 'number'
      ? stepped('wma', taStep.wma, [source], (v, i) => [at(v, 0, i), length], 1, () => taSeries.wma(source, length))
      : taSeries.wma(source, length),
  rsi: (source: Series, length: number | Series): Series =>
    typeof length === 'number'
      ? stepped('rsi', () => taStep.rsi(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.rsi(source, length))
      : taSeries.rsi(source, length),
  change: (source: Series, length: number = 1): Series =>
    stepped('change', () => taStep.change(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.change(source, length)),
  mom: (source: Series, length: number): Series =>
    stepped('mom', () => taStep.mom(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.mom(source, length)),
  roc: (source: Series, length: number): Series =>
    stepped('roc', () => taStep.roc(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.roc(source, length)),
  cum: (source: Series): Series =>
    stepped('cum', taStep.cum, [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.cum(source)),
  stdev: (source: Series, length: number | Series, biased: boolean = true): Series =>
    typeof length === 'number'
      ? stepped('stdev', taStep.stdev, [source], (v, i) => [at(v, 0, i), length, biased], 1, () => taSeries.stdev(source, length, biased))
      : taSeries.stdev(source, length, biased),
  variance: (source: Series, length: number | Series, biased: boolean = true): Series =>
    typeof length === 'number'
      ? stepped('variance', taStep.variance, [source], (v, i) => [at(v, 0, i), length, biased], 1, () =>
          taSeries.variance(source, length, biased))
      : taSeries.variance(source, length, biased),
  crossover: (a: Series, b: Series | number): Series =>
    stepped('crossover', taStep.crossover, typeof b === 'number' ? [a] : [a, b],
      (v, i) => [at(v, 0, i), typeof b === 'number' ? b : at(v, 1, i)], 1, () => taSeries.crossover(a, b)),
  crossunder: (a: Series, b: Series | number): Series =>
    stepped('crossunder', taStep.crossunder, typeof b === 'number' ? [a] : [a, b],
      (v, i) => [at(v, 0, i), typeof b === 'number' ? b : at(v, 1, i)], 1, () => taSeries.crossunder(a, b)),
  cross: (a: Series, b: Series | number): Series =>
    stepped('cross', taStep.cross, typeof b === 'number' ? [a] : [a, b],
      (v, i) => [at(v, 0, i), typeof b === 'number' ? b : at(v, 1, i)], 1, () => taSeries.cross(a, b)),
  barssince: (condition: Series): Series =>
    stepped('barssince', taStep.barssince, [condition], (v, i) => [truthAt(v, 0, i)], 1, () => taSeries.barssince(condition)),
  valuewhen: (condition: Series, source: Series, occurrence: number): Series =>
    stepped('valuewhen', () => taStep.valuewhen(occurrence), [condition, source], (v, i) => [truthAt(v, 0, i), at(v, 1, i)], 1,
      () => taSeries.valuewhen(condition, source, occurrence)),
  macd: (source: Series, fastLength: number, slowLength: number, signalLength: number): [Series, Series, Series] =>
    stepped('macd', () => taStep.macd(fastLength, slowLength, signalLength), [source], (v, i) => [at(v, 0, i)], 3, () =>
      taSeries.macd(source, fastLength, slowLength, signalLength)),
  bb: (source: Series, length: number, mult: number): [Series, Series, Series] =>
    stepped('bb', () => taStep.bb(length, mult), [source], (v, i) => [at(v, 0, i)], 3, () => taSeries.bb(source, length, mult)),
  hma: (source: Series, length: number): Series =>
    stepped('hma', () => taStep.hma(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.hma(source, length)),
  dev: (source: Series, length: number): Series =>
    stepped('dev', () => taStep.dev(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.dev(source, length)),
  cci: (source: Series, length: number): Series =>
    stepped('cci', () => taStep.cci(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.cci(source, length)),
  percentrank: (source: Series, length: number): Series =>
    stepped('percentrank', () => taStep.percentrank(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.percentrank(source, length)),
  median: (source: Series, length: number): Series =>
    stepped('median', () => taStep.median(length), [source], (v, i) => [at(v, 0, i)], 1, () => taSeries.median(source, length)),
  linreg: (source: Series, length: number, offset: number = 0): Series =>
    stepped('linreg', () => taStep.linreg(length, offset), [source], (v, i) => [at(v, 0, i)], 1, () =>
      taSeries.linreg(source, length, offset)),
  correlation: (a: Series, b: Series, length: number): Series =>
    stepped('correlation', () => taStep.correlation(length), [a, b], (v, i) => [at(v, 0, i), at(v, 1, i)], 1, () =>
      taSeries.correlation(a, b, length)),
  stoch: (source: Series, highSource: Series, lowSource: Series, length: number): Series =>
    stepped('stoch', () => taStep.stoch(length), [source, highSource, lowSource], (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 1,
      () => taSeries.stoch(source, highSource, lowSource, length)),
};

// The library's own `ta` object (bars-first functions) is not a script member.
const { ta: _libraryTa, ...taFunctions } = taSeries;
void _libraryTa;

/** ta.* with the chart-implicit (bars-first) functions bound to the context,
 *  so scripts call them like `ta.tr(true)`, `ta.atr(14)`. Its members and their documentation: {@link TaNamespace}. */
const taMembers = strictNamespace('ta', outsideBarLoops({
  ...taFunctions,
  ...steppedTa,
  tr: (handleNa: boolean = false): Series =>
    stepped('tr', () => taStep.tr(handleNa), [high, low, close], (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 1, () =>
      taSeries.tr(bars(), handleNa)),
  atr: (length: number): Series =>
    stepped('atr', () => taStep.atr(length), [high, low, close], (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 1, () =>
      taSeries.atr(bars(), length)),
  sar: (start?: number, inc?: number, max?: number): Series => taSeries.sar(bars(), start, inc, max),
  wpr: (length: number = 14): Series =>
    stepped('wpr', () => taStep.wpr(length), [high, low, close], (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 1, () =>
      taSeries.wpr(bars(), length)),
  supertrend: (factor: number, atrLength: number): [Series, Series] =>
    stepped('supertrend', () => taStep.supertrend(factor, atrLength), [high, low, close],
      (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 2, () => taSeries.supertrend(bars(), factor, atrLength)),
  dmi: (diLength: number, adxSmoothing: number): [Series, Series, Series] =>
    stepped('dmi', () => taStep.dmi(diLength, adxSmoothing), [high, low, close],
      (v, i) => [at(v, 0, i), at(v, 1, i), at(v, 2, i)], 3, () => taSeries.dmi(bars(), diLength, adxSmoothing)),
  kc: (source: Series, length: number, mult: number, useTrueRange?: boolean): [Series, Series, Series] =>
    taSeries.kc(bars(), source, length, mult, useTrueRange),
  kcw: (source: Series, length?: number, mult?: number, useTrueRange?: boolean): Series =>
    taSeries.kcw(bars(), source, length, mult, useTrueRange),
  ichimoku: (
    conversionPeriods: number,
    basePeriods: number,
    laggingSpan2Periods: number,
    displacement: number
  ): [Series, Series, Series, Series, Series] => {
    // The library's lagging span is the close of a later bar: a script gets the close, drawn back with a plot offset,
    // so that no value reads a future bar.
    const [conversion, base, leadA, leadB] = taSeries.ichimoku(bars(), conversionPeriods, basePeriods, laggingSpan2Periods, displacement);
    return [conversion, base, leadA, leadB, close];
  },
  /** `ta.highest(source, length)` or `ta.highest(length)` (source = high). */
  highest: (sourceOrLength: Series | number, length?: number | Series): Series => {
    const source = typeof sourceOrLength === 'number' ? high : sourceOrLength;
    const len = typeof sourceOrLength === 'number' ? sourceOrLength : length!;
    return typeof len === 'number'
      ? stepped('highest', taStep.highest, [source], (v, i) => [at(v, 0, i), len], 1, () => taSeries.highest(source, len))
      : taSeries.highest(source, len);
  },
  /** `ta.lowest(source, length)` or `ta.lowest(length)` (source = low). */
  lowest: (sourceOrLength: Series | number, length?: number | Series): Series => {
    const source = typeof sourceOrLength === 'number' ? low : sourceOrLength;
    const len = typeof sourceOrLength === 'number' ? sourceOrLength : length!;
    return typeof len === 'number'
      ? stepped('lowest', taStep.lowest, [source], (v, i) => [at(v, 0, i), len], 1, () => taSeries.lowest(source, len))
      : taSeries.lowest(source, len);
  },
  /** `ta.highestbars(source, length)` or `ta.highestbars(length)` (source = high); offsets are 0 or negative. */
  highestbars: (sourceOrLength: Series | number, length?: number | Series): Series =>
    typeof sourceOrLength === 'number'
      ? taSeries.highestbars(high, sourceOrLength)
      : taSeries.highestbars(sourceOrLength, length!),
  /** `ta.lowestbars(source, length)` or `ta.lowestbars(length)` (source = low); offsets are 0 or negative. */
  lowestbars: (sourceOrLength: Series | number, length?: number | Series): Series =>
    typeof sourceOrLength === 'number'
      ? taSeries.lowestbars(low, sourceOrLength)
      : taSeries.lowestbars(sourceOrLength, length!),
  /** `ta.vwap(source, anchor?, stdev_mult?)` with the chart volume; the default anchor is a new trading day
   *  and the first bar: as in PineScript, the first loaded bars (a day in progress) have a value. On D / W / M
   *  charts every bar is a new day (no time zone or session needed); on intraday charts it needs the chart context
   *  (timeframe, time zone, session). */
  vwap: ((source: Series, anchor?: Series, stdev_mult?: number): Series | [Series, Series, Series] => {
    const a = anchor ?? vwapAnchor();
    return stdev_mult === undefined ? taSeries.vwap(source, volume, a) : taSeries.vwapBands(source, volume, a, stdev_mult);
  }) as {
    (source: Series, anchor?: Series): Series;
    (source: Series, anchor: Series | undefined, stdev_mult: number): [Series, Series, Series];
  },
  /** `ta.vwma(source, length)` with the chart volume, as PineScript; a third argument gives another volume. */
  vwma: (source: Series, length: number, vol?: Series): Series =>
    stepped('vwma', () => taStep.vwma(length), [source, vol ?? volume], (v, i) => [at(v, 0, i), at(v, 1, i)], 1, () =>
      taSeries.vwma(source, length, vol ?? volume)),
  /** `ta.mfi(source, length)` with the chart volume (PineScript takes 2 arguments). */
  mfi: (source: Series, length: number): Series =>
    stepped('mfi', () => taStep.mfi(length), [source, volume], (v, i) => [at(v, 0, i), at(v, 1, i)], 1, () =>
      taSeries.mfi(source, length, volume)),
  /** `ta.pivothigh(source, leftbars, rightbars)` or `ta.pivothigh(leftbars, rightbars)` (source = high).
   *  The value appears `rightbars` bars after the pivot bar, as in PineScript. */
  pivothigh: (sourceOrLeft: Series | number, leftOrRight: number | Series, rightbars?: number | Series): Series =>
    typeof sourceOrLeft === 'number'
      ? taSeries.pivothigh(high, sourceOrLeft, leftOrRight)
      : taSeries.pivothigh(sourceOrLeft, leftOrRight, rightbars!),
  /** `ta.pivotlow(source, leftbars, rightbars)` or `ta.pivotlow(leftbars, rightbars)` (source = low). */
  pivotlow: (sourceOrLeft: Series | number, leftOrRight: number | Series, rightbars?: number | Series): Series =>
    typeof sourceOrLeft === 'number'
      ? taSeries.pivotlow(low, sourceOrLeft, leftOrRight)
      : taSeries.pivotlow(sourceOrLeft, leftOrRight, rightbars!),
  // PineScript variables of the chart bars: `ta.obv`, not `ta.obv()`.
  obv: barsSeries(taSeries.obv),
  pvt: barsSeries(taSeries.pvt),
  accdist: barsSeries(taSeries.accdist),
  nvi: barsSeries(taSeries.nvi),
  pvi: barsSeries(taSeries.pvi),
  iii: barsSeries(taSeries.iii),
  wad: barsSeries(taSeries.wad),
  wvad: barsSeries(taSeries.wvad),
  zigzag: (deviation?: number, depth?: number, backstep?: number): [Series, Series, Series] =>
    taSeries.zigzag(bars(), deviation, depth, backstep),
}));
/**
 * Technical analysis: moving averages, oscillators, bands, crosses, pivots and volume indicators. Each function
 * computes a whole Series in one call: call it before any `eachBar()` loop and read a bar's value with `c.get(x)`.
 * @example
 * ```js
 * const fast = ta.ema(close, 12), slow = ta.ema(close, 26);
 * plot(fast, "Fast"); plot(slow, "Slow");
 * ```
 */
export const ta: TaNamespace = taMembers;
sameKeys<typeof taMembers, TaNamespace>(true);

/**
 * Fills the gaps of a Series: each na value (NaN) becomes the last value that was not na. Values before the first
 * non-na value stay na; +/-Infinity is kept.
 * @param source - The Series to fill.
 * @returns A Series without gaps after its first value.
 * @example
 * ```js
 * const pivot = fixnan(ta.pivothigh(5, 5));
 * plot(pivot, "Last pivot high", { style: plot.style_stepline });
 * ```
 */
export function fixnan(source: Series): Series;
/**
 * Fills the gaps of a per-bar colour array: each na entry (`undefined`) becomes the last colour that was not na.
 * @param source - One colour per bar, as made by `color.when()`.
 * @returns A colour array without gaps after its first colour.
 * @example
 * ```js
 * const trendColor = fixnan(color.when(ta.crossover(close, ta.sma(close, 20)), color.green));
 * barcolor(trendColor);
 * ```
 */
export function fixnan(source: Array<string | undefined>): Array<string | undefined>;
export function fixnan(source: Series | Array<string | undefined>): Series | Array<string | undefined> {
  if (source instanceof Series) return Series.fromArray(ctxBars, fixnanValues(source.toArray()));
  // the colours are the same set: the palette stays
  return withPalette(fixnanValues(source), colorPalettes.get(source));
}

/**
 * Tells, bar by bar, whether a Series is na (NaN or +/-Infinity): a Series of 1 where it is, 0 elsewhere.
 * @param x - The Series to test.
 * @returns A Series of 1 / 0.
 * @example
 * ```js
 * const ma = ta.sma(close, 50);
 * bgcolor(color.when(na(ma), color.new(color.gray, 90)), { title: "Warming up" });
 * ```
 */
export function na(x: Series): Series;
/**
 * Tells whether one value is na: NaN, +/-Infinity, `undefined` or `null` (a colour or a drawing), a deleted drawing,
 * or an empty text. Use it on the numbers of a bar loop.
 * @param x - The value to test.
 * @returns true when the value is na.
 * @example
 * ```js
 * const ma = ta.sma(close, 50);
 * eachBar((c) => { if (!na(c.get(ma)) && c.close > c.get(ma)) label.new(c.i, c.high, "Above"); });
 * ```
 */
export function na(x: unknown): boolean;
export function na(x: unknown): Series | boolean {
  if (x instanceof Series) return Series.fromArray(ctxBars, x.toArray().map((v) => (isNA(v) ? 1 : 0)));
  return x === '' || isNA(x);
}

/**
 * Replaces the na values of a Series (NaN or +/-Infinity) with a replacement, bar by bar, e.g. to start a sum at 0.
 * @param source - The Series to clean.
 * @param replacement - The value for the na bars: a number, or a Series (its value on the same bar). Default: 0.
 * @returns A Series without na values (unless the replacement is na).
 * @example
 * ```js
 * const change = nz(close.sub(close.offset(1)));
 * plot(change, "Change", { style: plot.style_columns });
 * ```
 */
export function nz(source: Series, replacement?: number | Series): Series;
/**
 * Returns a value, or a replacement when it is na (NaN, +/-Infinity, `undefined`, `null`). Use it on the numbers of
 * a bar loop.
 * @param source - The value to check.
 * @param replacement - The value returned when `source` is na. Default: 0.
 * @returns `source`, or `replacement` when `source` is na.
 * @example
 * ```js
 * const total = eachBar((c) => nz(c.prev()) + c.volume);
 * plot(total, "Cumulative volume");
 * ```
 */
export function nz<T>(source: T, replacement?: T): T;
export function nz(source: unknown, replacement: unknown = 0): unknown {
  if (source instanceof Series) {
    const values = source.toArray();
    const rep = replacement instanceof Series ? replacement.toArray() : undefined;
    const r = rep ? 0 : Number(replacement);
    return Series.fromArray(ctxBars, values.map((v, i) => (isNA(v) ? (rep ? rep[i]! : r) : v)));
  }
  return nzValue(source, replacement);
}

// ── Color helpers ────────────────────────────────────────────────────────────

/**
 * The palette of a per-bar colour array: the constant colours it chooses from (PineScript compiles the colours of a
 * conditional colour expression into a palette, in their order in the expression). An array without one (colours
 * computed per bar) has none: its colours cannot be changed one by one.
 */
const colorPalettes = new WeakMap<object, string[]>();

function withPalette<T extends object>(colors: T, palette: string[] | undefined): T {
  if (palette?.length) colorPalettes.set(colors, palette);
  return colors;
}

/** The palette of a colour argument given as a per-bar array, if it has one. */
function paletteOfColors(col: unknown): string[] | undefined {
  return typeof col === 'object' && col !== null ? colorPalettes.get(col) : undefined;
}

/** Per-bar color selection: truthy → colorTrue, else colorFalse.
 *  colorFalse may be omitted (PineScript `na`): those bars get no color,
 *  which bgcolor()/barcolor() skip. */
function colorWhen(cond: Series, colorTrue: string, colorFalse: string): string[];
function colorWhen(cond: Series, colorTrue: string, colorFalse?: string): Array<string | undefined>;
function colorWhen(cond: Series, colorTrue: string, colorFalse?: string): Array<string | undefined> {
  const colors = cond.toArray().map((v) => (!isNA(v) && v !== 0 ? colorTrue : colorFalse));
  const palette = [colorTrue, ...(colorFalse !== undefined && colorFalse !== colorTrue ? [colorFalse] : [])];
  return withPalette(colors, palette);
}

type GradientColor = string | null | undefined;

/** PineScript `color.from_gradient(value, bottom_value, top_value, bottom_color, top_color)`. With numbers and
 *  colours: one colour. When an argument is a Series (or a colour is a per-bar array, as from `color.when`): the
 *  colour of each bar, the rule of the number form applied to the values of that bar (#187), for
 *  plot()/fill()/bgcolor()/barcolor(). */
function fromGradient(
  value: number,
  bottom_value: number,
  top_value: number,
  bottom_color: GradientColor,
  top_color: GradientColor
): string;
function fromGradient(
  value: number | Series,
  bottom_value: number | Series,
  top_value: number | Series,
  bottom_color: GradientColor | readonly GradientColor[],
  top_color: GradientColor | readonly GradientColor[]
): string | string[];
function fromGradient(
  value: number | Series,
  bottom_value: number | Series,
  top_value: number | Series,
  bottom_color: GradientColor | readonly GradientColor[],
  top_color: GradientColor | readonly GradientColor[]
): string | string[] {
  const args = [value, bottom_value, top_value];
  if (!args.some((a) => a instanceof Series) && !Array.isArray(bottom_color) && !Array.isArray(top_color)) {
    return colorCore.from_gradient(value as number, bottom_value as number, top_value as number, bottom_color as string, top_color as string);
  }
  const [v, lo, hi] = args.map((a) => (a instanceof Series ? a.toArray() : undefined));
  const at = (arr: number[] | undefined, num: number | Series, i: number) => (arr ? arr[i]! : (num as number));
  const colorAt = (c: GradientColor | readonly GradientColor[], i: number) => (Array.isArray(c) ? c[i] : (c as GradientColor));
  return Array.from({ length: ctxBars.length }, (_, i) =>
    colorCore.from_gradient(at(v, value, i), at(lo, bottom_value, i), at(hi, top_value, i), colorAt(bottom_color, i) as string, colorAt(top_color, i) as string)
  );
}

const colorMembers = strictNamespace('color', {
  ...colorCore,
  new: colorCore.new_color,
  from_gradient: fromGradient,
  when: colorWhen,
  /**
   * Not in PineScript: the colour faded by `amount`, from 0 (unchanged) to 1 (invisible): `color.fade(color.red, 0.8)`
   * is `color.new(color.red, 80)`.
   */
  fade: (c: string, amount: number): string => {
    if (typeof amount !== 'number' || !(amount >= 0 && amount <= 1)) {
      throw new ScriptError(`color.fade(): the amount is from 0 (unchanged) to 1 (invisible), got ${shown(amount)}.`);
    }
    return colorCore.new_color(c, amount * 100);
  },
});
/**
 * Colours: named colours (`color.red`, `color.teal`...), `color.new` for transparency, `color.rgb`, gradients, and
 * `color.when` to pick a colour per bar for `plot()`, `fill()`, `bgcolor()` and `barcolor()`.
 * @example
 * ```js
 * const up = close.gt(open);
 * plot(close, "Close", { color: color.when(up, color.green, color.red) });
 * bgcolor(color.new(color.blue, 90));
 * ```
 */
export const color: ColorNamespace = colorMembers;
sameKeys<typeof colorMembers, ColorNamespace>(true);

// ── Drawing declarations ─────────────────────────────────────────────────────

/** Options of {@link plot}. */
export interface ScriptPlotOptions {
  /** Shift in bars: the value of bar i is drawn on bar i + offset (negative: to the left). Default: 0. */
  offset?: number;
  /** One colour, or one colour per bar (`color.when()`, `undefined` = not drawn). Default: blue `#2962FF`. */
  color?: string | string[];
  /** Line width in pixels. Default: 1. */
  linewidth?: number;
  /** How the values are drawn: `plot.style_line`, `plot.style_histogram`, `plot.style_columns`... Default: `plot.style_line`. */
  style?: PlotConfig['style'];
  /** Dash pattern of the line: `plot.linestyle_solid`, `plot.linestyle_dashed` or `plot.linestyle_dotted` (one for all bars). Default: solid. */
  linestyle?: PlotConfig['linestyle'];
  /** Where the plot shows: `display.all`, `display.none` (hidden, still listed), `display.pane`, `display.status_line`, `display.data_window`. Default: `display.all`. */
  display?: PlotConfig['display'];
  /** Base level the histogram bars start from (`plot.style_histogram`). Default: 0. */
  histbase?: number;
  /** true: draw on the price pane even when the script has its own pane. Default: false. */
  force_overlay?: boolean;
  /** false: not listed in the style settings of the script. Default: true. */
  editable?: boolean;
}

/**
 * The titles an output gets when the script gives none (`plot` is "Plot", `hline` is "Level"...): the style settings
 * and the alert lists show them.
 */
export const DEFAULT_OUTPUT_TITLES = {
  /** Title of a `plot()` without one. */
  plot: 'Plot',
  /** Title of an `hline()` without one. */
  hline: 'Level',
  /** Title of a `fill()` between two plots without one. */
  plotFill: 'Plots Background',
  /** Title of a `fill()` between two hlines without one. */
  hlineFill: 'Hlines Background',
  /** Title of a `plotshape()` without one. */
  shape: 'Shapes',
  /** Title of a `plotchar()` without one. */
  char: 'Chars',
  /** Title of a `plotarrow()` without one. */
  arrow: 'Arrows',
  /** Title of a `bgcolor()` without one. */
  bgcolor: 'Background Color',
  /** Title of a `barcolor()` without one. */
  barcolor: 'Bar Color',
  /** Title of a `plotcandle()` without one. */
  candle: 'PlotCandle',
  /** Title of a `plotbar()` without one. */
  bar: 'PlotBar',
} as const;

const PLOT_OPTION_KEYS = ['offset', 'color', 'linewidth', 'style', 'linestyle', 'display', 'histbase', 'force_overlay', 'editable'] as const;

/**
 * Draws a Series on the chart (a line by default, or a histogram, columns, area, circles...) and lists it in the
 * legend and the settings. Bars whose value is na (NaN or +/-Infinity) are not drawn.
 * @param source - The values to draw: a Series, or a number for the same value on every bar.
 * @param title - Name of the plot in the legend, the settings and the alerts. Default: "Plot".
 * @param options - Colour, width, style, line style, offset, display... Default: `{}` (a blue line).
 * @returns A handle to pass to `fill()`.
 * @example
 * ```js
 * const fast = plot(ta.ema(close, 12), "Fast", { color: color.teal, linewidth: 2 });
 * const slow = plot(ta.ema(close, 26), "Slow", { color: color.orange });
 * fill(fast, slow, color.new(color.gray, 85));
 * ```
 */
function plotImpl(source: Series | number, title: string = DEFAULT_OUTPUT_TITLES.plot, options: ScriptPlotOptions = {}): PlotHandle {
  if (intrabarRun) return { id: '', kind: 'plot' }; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  if (c.strict && typeof title !== 'string') throw new ScriptError(`plot(): the title is a text, e.g. plot(rsi, "RSI"), got ${shown(title)}.`);
  checkOptions('plot', options, PLOT_OPTION_KEYS);
  const series = typeof source === 'number' ? new Series(ctxBars, () => source) : source;
  if (!(series instanceof Series)) {
    throw new TypeError(`plot(): the value to plot is a series (close, ta.sma(close, 14)...) or a number, got ${shown(source)}.`);
  }
  const id = scriptOptions.plotIds === 'title' ? slugId(title, `plot${c.plotConfig.length}`, (c.plotIdsTaken ??= new Set())) : `plot${c.plotConfig.length}`;
  const perBar = Array.isArray(options.color) ? options.color : undefined;
  const palette = scriptOptions.palette === true ? DEFAULT_PALETTE : Array.isArray(scriptOptions.palette) && scriptOptions.palette.length ? scriptOptions.palette : null;
  let fallback = '#2962FF';
  if (palette && options.color === undefined) {
    const k = c.paletteUsed ?? 0;
    c.paletteUsed = k + 1;
    fallback = palette[k % palette.length]!;
  }
  const staticColor = typeof options.color === 'string' ? options.color : (perBar?.[perBar.length - 1] ?? fallback);
  c.plotConfig.push({
    id,
    title,
    color: staticColor,
    lineWidth: options.linewidth,
    style: options.style,
    linestyle: options.linestyle,
    display: options.display,
    histbase: options.histbase,
    forceOverlay: options.force_overlay,
    ...(options.editable === false ? { editable: false } : {}),
    ...(paletteOfColors(perBar) ? { palette: paletteOfColors(perBar) } : {}),
  });
  c.outputs.push({ kind: 'plot', id, title });
  const values = series.toArray();
  const b = bars();
  let data: TimeValue[] = [];
  // offset (PineScript plot(offset = k)): the value and colour of bar i are drawn on bar i + k; bars past the
  // chart's first or last bar are dropped
  const off = Math.trunc(options.offset ?? 0);
  let j0 = Math.max(0, off);
  // An incremental run (#196) keeps the points of the bars whose values did not change; pos[j]: points before bar j
  const run = incremental.active;
  const slot = run ? run.plotSlot++ : -1;
  let pos: number[] = [];
  const prev = run?.mode === 'resume' ? run.prev?.plots[slot] : undefined;
  const sig = `${off}|${perBar ? 'colors' : ''}`;
  if (prev && prev.sig === sig) {
    const from = Math.max(j0, run!.from + Math.min(0, off));
    if (from < prev.pos.length) {
      // the points are given to the host: a copy of the kept ones (the positions are the run's own), or with
      // `reusePlots` the array of the previous update, cut at the first bar calculated
      if (run!.reusePlots) {
        data = prev.data;
        data.length = prev.pos[from]!;
      } else {
        data = prev.data.slice(0, prev.pos[from]);
      }
      pos = prev.pos;
      pos.length = from;
      j0 = from;
    }
  }
  // the positions kept from the previous update are all set
  for (let j = pos.length; j < j0; j++) pos[j] ??= 0;
  let j = j0;
  for (; j < b.length && j - off < b.length; j++) {
    pos[j] = data.length;
    const i = j - off;
    const value = values[i];
    if (value === undefined || !Number.isFinite(value)) continue; // PineScript plots +/-Infinity as na
    data.push(perBar ? { time: b[j]!.time, value, color: perBar[i] } : { time: b[j]!.time, value });
  }
  for (; j <= b.length; j++) pos[j] = data.length;
  if (run) run.next.plots[slot] = { data, pos, sig };
  c.plots[id] = data;
  return { id, kind: 'plot' };
}

/** The `plot()` function with its `plot.style_*` and `plot.linestyle_*` constants. */
export interface PlotFunction {
  /**
   * Draws a Series on the chart (a line by default, or a histogram, columns, area, circles...) and lists it in the
   * legend and the settings. Bars whose value is na (NaN or +/-Infinity) are not drawn.
   * @param source - The values to draw: a Series, or a number for the same value on every bar.
   * @param title - Name of the plot in the legend, the settings and the alerts. Default: "Plot".
   * @param options - Colour, width, style, line style, offset, display... Default: `{}` (a blue line).
   * @returns A handle to pass to `fill()`.
   */
  (source: Series | number, title?: string, options?: ScriptPlotOptions): PlotHandle;
  /** Style: a line through every value; na values are bridged. */
  readonly style_line: 'line';
  /** Style: a line with a gap where the value is na. */
  readonly style_linebr: 'linebr';
  /** Style: steps (horizontal then vertical moves); na values are bridged. */
  readonly style_stepline: 'stepline';
  /** Style: steps with a gap where the value is na. */
  readonly style_steplinebr: 'steplinebr';
  /** Style: steps with a diamond on each change. */
  readonly style_stepline_diamond: 'stepline_diamond';
  /** Style: a thin bar from the base line (`histbase`, default 0) to each value. */
  readonly style_histogram: 'histogram';
  /** Style: a wide column from the base line to each value. */
  readonly style_columns: 'columns';
  /** Style: a line with the area down to the base line filled. */
  readonly style_area: 'area';
  /** Style: a filled area with a gap where the value is na. */
  readonly style_areabr: 'areabr';
  /** Style: a dot on each value. */
  readonly style_circles: 'circles';
  /** Style: a cross on each value. */
  readonly style_cross: 'cross';
  /** Line style: solid. */
  readonly linestyle_solid: 'solid';
  /** Line style: dotted. */
  readonly linestyle_dotted: 'dotted';
  /** Line style: dashed. */
  readonly linestyle_dashed: 'dashed';
}

/**
 * Draws a Series on the chart and lists it in the legend and the settings; `plot.style_*` and `plot.linestyle_*`
 * pick how it is drawn.
 * @example
 * ```js
 * const fast = plot(ta.ema(close, 12), "Fast", { color: color.teal, linewidth: 2 });
 * plot(ta.rsi(close, 14), "RSI", { style: plot.style_histogram });
 * ```
 */
export const plot: PlotFunction = Object.assign(plotImpl, {
  style_line: 'line',
  style_linebr: 'linebr',
  style_stepline: 'stepline',
  style_steplinebr: 'steplinebr',
  style_stepline_diamond: 'stepline_diamond',
  style_histogram: 'histogram',
  style_columns: 'columns',
  style_area: 'area',
  style_areabr: 'areabr',
  style_circles: 'circles',
  style_cross: 'cross',
  linestyle_solid: 'solid',
  linestyle_dotted: 'dotted',
  linestyle_dashed: 'dashed',
} as const);

export interface ScriptHLineOptions {
  /** Colour of the line. Default: the host's (grey). */
  color?: string;
  /** Line style: `hline.style_solid`, `hline.style_dotted` or `hline.style_dashed`. Default: dashed. */
  linestyle?: HLineConfig['linestyle'];
  /** Width of the line in pixels. Default: 1. */
  linewidth?: number;
  /** false: not listed in the style settings of the script. Default: true. */
  editable?: boolean;
}

/**
 * Draws a horizontal line at a fixed price (a level such as 70 / 30 on an oscillator).
 * @param price - Price of the line.
 * @param title - Name of the line in the settings. Default: "Level".
 * @param options - Colour, line style and width. Default: `{}` (a dashed line).
 * @returns A handle to pass to `fill()`.
 */
function hlineImpl(price: number, title: string = DEFAULT_OUTPUT_TITLES.hline, options: ScriptHLineOptions = {}): PlotHandle {
  const c = collector();
  checkOptions('hline', options, ['color', 'linestyle', 'linewidth', 'editable']);
  const id = `hline${c.hlineConfig.length}`;
  c.hlineConfig.push({
    id,
    price,
    title,
    color: options.color,
    linestyle: options.linestyle ?? 'dashed',
    linewidth: options.linewidth,
    ...(options.editable === false ? { editable: false } : {}),
  });
  return { id, kind: 'hline' };
}

/** The `hline()` function with its `hline.style_*` constants. */
export interface HlineFunction {
  /**
   * Draws a horizontal line at a fixed price (a level such as 70 / 30 on an oscillator).
   * @param price - Price of the line.
   * @param title - Name of the line in the settings. Default: "Level".
   * @param options - Colour, line style and width. Default: `{}` (a dashed line).
   * @returns A handle to pass to `fill()`.
   */
  (price: number, title?: string, options?: ScriptHLineOptions): PlotHandle;
  /** Line style: solid. */
  readonly style_solid: 'solid';
  /** Line style: dotted. */
  readonly style_dotted: 'dotted';
  /** Line style: dashed (the default). */
  readonly style_dashed: 'dashed';
}

/**
 * Draws a horizontal line at a fixed price; `hline.style_*` picks its line style.
 * @example
 * ```js
 * const top = hline(70, "Overbought", { color: color.red });
 * const bottom = hline(30, "Oversold", { linestyle: hline.style_dotted });
 * fill(top, bottom, color.new(color.purple, 90));
 * ```
 */
export const hline: HlineFunction = Object.assign(hlineImpl, {
  style_solid: 'solid',
  style_dotted: 'dotted',
  style_dashed: 'dashed',
} as const);

export interface ScriptFillOptions {
  /** Fill colour: one colour, or one per bar from `color.when()`. */
  color?: string | string[];
  /** Name of the fill in the settings. Default: "Plots Background" / "Hlines Background". */
  title?: string;
  /** false: not listed in the style settings of the script. Default: true. */
  editable?: boolean;
}

/** A fill colour argument: a colour, na (null / undefined), or a per-bar array from color.when(). */
export type ScriptFillColor = string | null | undefined | Array<string | null | undefined>;

/** A gradient value argument: a number or a Series. */
export type ScriptFillValue = number | Series;

function perBarValues(v: ScriptFillValue, n: number): number[] {
  return v instanceof Series ? v.toArray().slice(0, n) : new Array<number>(n).fill(v);
}

function perBarColors(c: ScriptFillColor, n: number): Array<string | null> {
  if (Array.isArray(c)) return Array.from({ length: n }, (_, i) => c[i] ?? null);
  return new Array<string | null>(n).fill(c ?? null);
}

/** The colour of every bar when it is the same on all of them (and not na). */
function sameColor(colors: Array<string | null>): string | undefined {
  const first = colors[0];
  return first && colors.every((x) => x === first) ? first : undefined;
}

/**
 * Colours the space between two plots or two hlines, with an options object.
 * @param a - First plot or hline (the handle `plot()` / `hline()` returned).
 * @param b - Second plot or hline, of the same kind as `a`.
 * @param options - Colour (one, or one per bar from `color.when()`), title, editable. Default: `{}`.
 * @example
 * ```js
 * const upper = plot(ta.sma(high, 20), "Upper");
 * const lower = plot(ta.sma(low, 20), "Lower");
 * fill(upper, lower, { color: color.new(color.blue, 85), title: "Channel" });
 * ```
 */
export function fill(a: PlotHandle, b: PlotHandle, options?: ScriptFillOptions): void;
/**
 * Colours the space between two plots or two hlines with one colour (or one per bar).
 * @param a - First plot or hline (the handle `plot()` / `hline()` returned).
 * @param b - Second plot or hline, of the same kind as `a`.
 * @param color - Fill colour, or one per bar from `color.when()`; na (null) leaves a bar unfilled.
 * @param title - Name of the fill in the settings. Default: "Plots Background" / "Hlines Background".
 * @param rest - `editable` (false keeps it out of the settings); `show_last`, `fillgaps` and `display` are accepted
 *   and not used.
 * @example
 * ```js
 * const top = hline(70), bottom = hline(30);
 * fill(top, bottom, color.new(color.purple, 90), "Zone");
 * ```
 */
export function fill(a: PlotHandle, b: PlotHandle, color: ScriptFillColor, title?: string, ...rest: unknown[]): void;
/**
 * Colours the space between two plots with a gradient: `top_color` at `top_value`, `bottom_color` at
 * `bottom_value`; the values and colours may change from bar to bar.
 * @param a - First plot (the handle `plot()` returned).
 * @param b - Second plot.
 * @param top_value - Price of the top colour: a number or a Series.
 * @param bottom_value - Price of the bottom colour: a number or a Series.
 * @param top_color - Colour at the top, or one per bar.
 * @param bottom_color - Colour at the bottom, or one per bar.
 * @param title - Name of the fill in the settings. Default: "Plots Background".
 * @param rest - `editable` (false keeps it out of the settings); other arguments are accepted and not used.
 * @example
 * ```js
 * const basis = ta.sma(close, 20);
 * const p = plot(close), q = plot(basis);
 * fill(p, q, high, basis, color.green, color.new(color.green, 100));
 * ```
 */
export function fill(
  a: PlotHandle,
  b: PlotHandle,
  top_value: ScriptFillValue,
  bottom_value: ScriptFillValue,
  top_color: ScriptFillColor,
  bottom_color: ScriptFillColor,
  title?: string,
  ...rest: unknown[]
): void;
export function fill(a: PlotHandle, b: PlotHandle, ...args: unknown[]): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const third = args[0];
  let perBar: string[] | undefined;
  let staticColor: string | undefined;
  let title: string | undefined;
  let gradient: FillGradient | undefined;
  let editable: unknown;
  /** The per-bar colour argument as given (its palette) */
  let perBarArg: unknown;
  if (typeof third === 'number' || third instanceof Series) {
    const n = ctxBars.bars.length;
    gradient = {
      topValue: perBarValues(third, n),
      bottomValue: perBarValues(args[1] as ScriptFillValue, n),
      topColor: perBarColors(args[2] as ScriptFillColor, n),
      bottomColor: perBarColors(args[3] as ScriptFillColor, n),
    };
    title = args[4] as string | undefined;
    editable = args[5];
  } else if (third !== null && typeof third === 'object' && !Array.isArray(third)) {
    const options = third as ScriptFillOptions;
    perBar = Array.isArray(options.color) ? options.color : undefined;
    perBarArg = perBar;
    staticColor = typeof options.color === 'string' ? options.color : undefined;
    title = options.title;
    editable = options.editable;
  } else {
    const color = third as ScriptFillColor;
    perBar = Array.isArray(color) ? color.map((x) => x ?? '') : undefined;
    perBarArg = Array.isArray(color) ? color : undefined;
    staticColor = typeof color === 'string' ? color : undefined;
    title = args[1] as string | undefined;
    editable = args[2];
  }
  const id = `fill${c.fillConfig.length}`;
  title ??= a.kind === 'hline' && b.kind === 'hline' ? DEFAULT_OUTPUT_TITLES.hlineFill : DEFAULT_OUTPUT_TITLES.plotFill;
  const topColor = gradient && sameColor(gradient.topColor);
  const bottomColor = gradient && sameColor(gradient.bottomColor);
  const hlines = a.kind === 'hline' && b.kind === 'hline';
  c.fillConfig.push({
    id,
    plot1: a.id,
    plot2: b.id,
    color: staticColor,
    // the per-bar data of a fill between plots is in the result
    ...(hlines ? { colors: perBar, gradient } : {}),
    title,
    ...(topColor ? { topColor } : {}),
    ...(bottomColor ? { bottomColor } : {}),
    ...(editable === false ? { editable: false } : {}),
    ...(paletteOfColors(perBarArg) ? { palette: paletteOfColors(perBarArg) } : {}),
  });
  if (hlines) return;
  c.fills.push({
    id,
    plot1: a.id,
    plot2: b.id,
    options: { color: staticColor, title },
    colors: perBar,
    gradient,
  });
}

export interface PlotShapeOptions {
  style?: ShapeStyle;
  location?: MarkerLocation;
  color?: string;
  text?: string;
  textcolor?: string;
  size?: MarkerSize;
  /** Display offset in bars (marker shown at bar i + offset). */
  offset?: number;
  /** Text shown when the mouse is over the marker. */
  tooltip?: string;
  /** Draw on the main chart pane even when the script is not an overlay; default false. */
  force_overlay?: boolean;
  /** False: not listed in the Style settings of the study; default true. */
  editable?: boolean;
}

export interface PlotCharOptions extends Omit<PlotShapeOptions, 'style'> {
  char?: string;
}

/** PineScript shape.* style -> marker shape. */
const MARKER_SHAPES: Record<ShapeStyle, MarkerShape> = {
  xcross: 'xcross',
  cross: 'cross',
  triangleup: 'triangleUp',
  triangledown: 'triangleDown',
  flag: 'flag',
  circle: 'circle',
  arrowup: 'arrowUp',
  arrowdown: 'arrowDown',
  labelup: 'labelUp',
  labeldown: 'labelDown',
  square: 'square',
  diamond: 'diamond',
};

/**
 * Marker position of a PineScript location. With location.absolute the shape sits on the price: a label pointing
 * down above it, a label pointing up below it, the other shapes (and the characters) centred on it.
 */
function markerPosition(location: MarkerLocation, shape: ShapeStyle | undefined): MarkerPosition {
  switch (location) {
    case 'abovebar':
      return 'aboveBar';
    case 'belowbar':
      return 'belowBar';
    case 'top':
      return 'top';
    case 'bottom':
      return 'bottom';
    case 'absolute':
      return shape === 'labeldown' ? 'atPriceTop' : shape === 'labelup' ? 'atPriceBottom' : 'atPriceMiddle';
  }
}

/** Default colour of plotshape / plotchar markers. */
const MARKER_COLOR = '#2962FF';

/** The value of an output's series on each bar where it is not na (a condition: 1 or 0), at the bar it was computed
 *  on: what PineScript gives for the output in an alert message. */
function outputSeries(values: ArrayLike<unknown>, b: readonly Bar[]): TimeValue[] {
  const series: TimeValue[] = [];
  for (let i = 0; i < b.length; i++) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v)) series.push({ time: b[i]!.time, value: v });
    else if (typeof v === 'boolean') series.push({ time: b[i]!.time, value: v ? 1 : 0 });
  }
  return series;
}

/** Shared emitter for plotshape()/plotchar(). Emits one marker per bar where
 *  the condition is truthy (not na, not 0). A plotchar marker has the shape 'circle' and its character in `char`. */
function emitMarkers(
  kind: 'shape' | 'char',
  condition: Series,
  title: string | undefined,
  options: PlotShapeOptions & PlotCharOptions
): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const id = `${kind}${c.shapeConfig.filter((s) => s.kind === kind).length}`;
  title ??= DEFAULT_OUTPUT_TITLES[kind];
  const style: ShapeStyle | 'char' = kind === 'shape' ? (options.style ?? 'xcross') : 'char';
  const char = kind === 'char' ? (options.char ?? '*') : undefined;
  const location = options.location ?? 'abovebar';
  c.shapeConfig.push({
    id,
    kind,
    title,
    style: kind === 'shape' ? (style as ShapeStyle) : undefined,
    char,
    location,
    color: options.color,
    text: options.text,
    textcolor: options.textcolor,
    size: options.size,
    offset: options.offset,
    forceOverlay: options.force_overlay,
    ...(options.editable === false ? { editable: false } : {}),
  });
  c.outputs.push({ kind, id, title });
  const shapeStyle = kind === 'shape' ? (style as ShapeStyle) : undefined;
  const template: Omit<MarkerData, 'time'> = {
    position: markerPosition(location, shapeStyle),
    shape: shapeStyle ? MARKER_SHAPES[shapeStyle] : 'circle',
    color: options.color ?? MARKER_COLOR,
    id,
  };
  if (char !== undefined) template.char = char;
  if (options.text !== undefined) template.text = options.text;
  if (options.textcolor !== undefined) template.textColor = options.textcolor;
  if (options.size !== undefined) template.size = options.size;
  if (options.tooltip !== undefined) template.tooltip = options.tooltip;
  if (options.force_overlay) template.forceOverlay = true;
  const values = condition.toArray();
  const b = bars();
  const off = options.offset ?? 0;
  c.outputValues[id] = outputSeries(values, b);
  for (let i = 0; i < b.length; i++) {
    const v = values[i];
    if (v === undefined || Number.isNaN(v) || v === 0) continue;
    const j = i + off;
    if (j < 0 || j >= b.length) continue;
    const time = b[j]!.time;
    c.markers.push(location === 'absolute' ? { time, ...template, price: v } : { time, ...template });
  }
}

const SHAPE_OPTION_KEYS = ['style', 'location', 'color', 'text', 'textcolor', 'size', 'offset', 'tooltip', 'force_overlay', 'editable'] as const;

/**
 * Draws a shape (triangle, arrow, circle, label...) on each bar where the condition is true: buy and sell signals.
 * @param condition - Series that is true (non-zero) on the bars that get a shape. With `location.absolute`, its
 *   value is the price of the shape.
 * @param title - Name of the shapes in the settings and the alerts. Default: "Shapes".
 * @param options - Shape (`shape.*`), place (`location.*`), colour, text, size (`size.*`), offset... Default: `{}`
 *   (a cross above the bar).
 * @example
 * ```js
 * const up = ta.crossover(ta.ema(close, 9), ta.ema(close, 21));
 * plotshape(up, "Buy", { style: shape.triangleup, location: location.belowbar, color: color.green });
 * ```
 */
export function plotshape(condition: Series, title?: string, options: PlotShapeOptions = {}): void {
  checkOptions('plotshape', options, SHAPE_OPTION_KEYS, ['color', 'textcolor']);
  emitMarkers('shape', condition, title, options);
}

/**
 * Draws a character (a letter, an emoji...) on each bar where the condition is true.
 * @param condition - Series that is true (non-zero) on the bars that get the character. With `location.absolute`,
 *   its value is the price of the character.
 * @param title - Name of the characters in the settings and the alerts. Default: "Chars".
 * @param options - Character (`char`), place (`location.*`), colour, text, size (`size.*`), offset... Default: `{}`
 *   (a star above the bar).
 * @example
 * ```js
 * const gapUp = open.gt(high.offset(1));
 * plotchar(gapUp, "Gap up", { char: "▲", location: location.abovebar, color: color.teal });
 * ```
 */
export function plotchar(condition: Series, title?: string, options: PlotCharOptions = {}): void {
  checkOptions('plotchar', options, [...SHAPE_OPTION_KEYS.filter((k) => k !== 'style'), 'char'], ['color', 'textcolor']);
  emitMarkers('char', condition, title, options);
}

export interface PlotArrowOptions {
  /** Colour of the up arrows: one colour or one per bar. Default: #00FF00. */
  colorup?: string | Array<string | undefined>;
  /** Colour of the down arrows: one colour or one per bar. Default: #FF0000. */
  colordown?: string | Array<string | undefined>;
  /** Moves the arrows by this many bars (the arrow of bar i is drawn on bar i + offset). Default: 0. */
  offset?: number;
  /** Height of the smallest arrow, in pixels. Default: 5. */
  minheight?: number;
  /** Height of the largest arrow, in pixels. Default: 100. */
  maxheight?: number;
  /** Where the arrows are shown: `display.all`, `display.none`... Default: everywhere. */
  display?: ArrowConfig['display'];
  /** Draw on the main chart pane even when the script is not an overlay; default false. */
  force_overlay?: boolean;
  /** False: not listed in the Style settings of the study; default true. */
  editable?: boolean;
}

/**
 * Draws an up arrow below the bar where the value is positive and a down arrow above it where it is negative;
 * nothing for 0 or na. The larger the value, the longer the arrow (between `minheight` and `maxheight`).
 * @param series - Series whose sign gives the arrow's direction and whose size gives its length.
 * @param title - Name of the arrows in the settings and the alerts. Default: "Arrows".
 * @param options - Colours, heights, offset, display. Default: `{}` (green up, red down).
 * @example
 * ```js
 * const change = close.sub(close.offset(1));
 * plotarrow(change, "Change", { colorup: color.teal, colordown: color.orange });
 * ```
 */
export function plotarrow(series: Series, title?: string, options: PlotArrowOptions = {}): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const id = `arrow${c.arrowConfig.length}`;
  title ??= DEFAULT_OUTPUT_TITLES.arrow;
  const pick = (col: string | Array<string | undefined> | undefined, fallback: string, i: number): string | undefined =>
    col === undefined ? fallback : typeof col === 'string' ? col : col[i];
  const colorup = typeof options.colorup === 'string' ? options.colorup : '#00FF00';
  const colordown = typeof options.colordown === 'string' ? options.colordown : '#FF0000';
  c.arrowConfig.push({
    id,
    title,
    colorup,
    colordown,
    minheight: options.minheight ?? 5,
    maxheight: options.maxheight ?? 100,
    offset: options.offset,
    display: options.display,
    forceOverlay: options.force_overlay,
    ...(options.editable === false ? { editable: false } : {}),
  });
  c.outputs.push({ kind: 'arrow', id, title });
  const values = series.toArray();
  const b = bars();
  const off = options.offset ?? 0;
  c.outputValues[id] = outputSeries(values, b);
  for (let i = 0; i < b.length; i++) {
    const v = values[i];
    if (v === undefined || Number.isNaN(v) || v === 0) continue;
    const j = i + off;
    if (j < 0 || j >= b.length) continue;
    const color = v > 0 ? pick(options.colorup, '#00FF00', i) : pick(options.colordown, '#FF0000', i);
    if (color === undefined) continue; // na color: no arrow
    c.arrows.push({ time: b[j]!.time, id, value: v, color });
  }
}

/** Shared emitter for bgcolor()/barcolor(). A static color applies to every
 *  bar; a per-bar array (from color.when) skips undefined entries. The offset
 *  is baked in: the color computed at bar i lands on bar i + offset. */
function emitBarColors(
  kind: 'bgcolor' | 'barcolor',
  colors: string | Array<string | undefined>,
  options: { offset?: number; title?: string; force_overlay?: boolean; editable?: boolean }
): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const id = `${kind}${c.barColorConfig.filter((x) => x.kind === kind).length}`;
  c.barColorConfig.push({
    id,
    kind,
    title: options.title ?? DEFAULT_OUTPUT_TITLES[kind],
    offset: options.offset,
    forceOverlay: options.force_overlay,
    // a constant colour is a palette of one colour (PineScript); per-bar colours from constants keep theirs
    ...(typeof colors === 'string' ? { palette: [colors] } : paletteOfColors(colors) ? { palette: paletteOfColors(colors) } : {}),
    ...(options.editable === false ? { editable: false } : {}),
    outputIndex: c.outputs.length,
  });
  const b = bars();
  const off = options.offset ?? 0;
  const target: BgColorData[] = kind === 'bgcolor' ? c.bgColors : c.barColors;
  const forceOverlay = kind === 'bgcolor' && options.force_overlay === true;
  for (let i = 0; i < b.length; i++) {
    const col = typeof colors === 'string' ? colors : colors[i];
    if (!col) continue;
    const j = i + off;
    if (j < 0 || j >= b.length) continue;
    target.push(forceOverlay ? { time: b[j]!.time, color: col, id, forceOverlay } : { time: b[j]!.time, color: col, id });
  }
}

/**
 * Colours the background of the script's pane behind each bar.
 * @param colors - One colour for every bar, or one per bar from `color.when()` (no colour on an na entry).
 * @param options - `offset` (bars to move the colours by), `title` (default "Background Color"), `force_overlay`
 *   (true: colour the price chart's pane), `editable`. Default: `{}`.
 * @example
 * ```js
 * const rsi = ta.rsi(close, 14);
 * bgcolor(color.when(rsi.gt(70), color.new(color.red, 85)));
 * ```
 */
export function bgcolor(
  colors: string | Array<string | undefined>,
  options: { offset?: number; title?: string; force_overlay?: boolean; editable?: boolean } = {}
): void {
  if (ctx?.strict) checkColor('bgcolor(): the colour', colors);
  checkOptions('bgcolor', options, ['offset', 'title', 'force_overlay', 'editable']);
  emitBarColors('bgcolor', colors, options);
}

/**
 * Colours the chart's candles or bars, replacing their usual colours.
 * @param colors - One colour for every bar, or one per bar from `color.when()` (usual colour on an na entry).
 * @param options - `title` (default "Bar Color") and `editable`. Default: `{}`.
 * @example
 * ```js
 * const trendUp = close.gt(ta.sma(close, 50));
 * barcolor(color.when(trendUp, color.green, color.red));
 * ```
 */
export function barcolor(
  colors: string | Array<string | undefined>,
  options: { title?: string; editable?: boolean } = {}
): void {
  if (ctx?.strict) checkColor('barcolor(): the colour', colors);
  checkOptions('barcolor', options, ['title', 'editable']);
  emitBarColors('barcolor', colors, options);
}

/** A colour argument of plotcandle() / plotbar(): a colour, or per-bar colours (null / undefined entries are na). */
export type ScriptCandleColor = string | Array<string | null | undefined>;

export interface PlotCandleOptions {
  /** Body colour: one colour or one per bar (`color.when()`); an na entry gives a see-through body. Default: #2962FF. */
  color?: ScriptCandleColor;
  /** Wick colour: one colour or one per bar. Default: #737375. */
  wickcolor?: ScriptCandleColor;
  /** Border colour: one colour or one per bar. Default: #000000. */
  bordercolor?: ScriptCandleColor;
  /** Where the candles are shown: `display.all`, `display.none`... Default: everywhere. */
  display?: CandleConfig['display'];
  /** Draw on the main chart pane even when the script is not an overlay; default false. */
  force_overlay?: boolean;
  /** False: not listed in the Style settings of the study; default true. */
  editable?: boolean;
}

export interface PlotBarOptions {
  /** Bar colour: one colour or one per bar (`color.when()`); an na entry gives a see-through bar. Default: #2962FF. */
  color?: ScriptCandleColor;
  /** Where the bars are shown: `display.all`, `display.none`... Default: everywhere. */
  display?: CandleConfig['display'];
  /** Draw on the main chart pane even when the script is not an overlay; default false. */
  force_overlay?: boolean;
  /** False: not listed in the Style settings of the study; default true. */
  editable?: boolean;
}

/** Colour of bar i: undefined when the argument is not given, 'transparent' for an na entry. */
function candleColor(col: ScriptCandleColor | undefined, i: number): string | undefined {
  if (col === undefined) return undefined;
  if (typeof col === 'string') return col;
  return col[i] ?? 'transparent';
}

interface OhlcRow {
  i: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

/** The bars where open, high, low and close are all not na (PineScript draws no candle / bar otherwise). */
function ohlcRows(o: Series, h: Series, l: Series, cl: Series): OhlcRow[] {
  const [ov, hv, lv, cv] = [o.toArray(), h.toArray(), l.toArray(), cl.toArray()];
  const rows: OhlcRow[] = [];
  for (let i = 0; i < bars().length; i++) {
    const [open, high, low, close] = [ov[i]!, hv[i]!, lv[i]!, cv[i]!];
    if (Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low) && Number.isFinite(close)) {
      rows.push({ i, open, high, low, close });
    }
  }
  return rows;
}

const staticColor = (col: ScriptCandleColor | undefined): string | undefined => (typeof col === 'string' ? col : undefined);

/**
 * Colours of a plotcandle / plotbar argument left out, as scripts declare them and the chart draws
 * them (reference: body / bar #2962FF, wick #737375, border #000000; the wick and border do not follow the body).
 */
export const DEFAULT_CANDLE_COLORS = {
  /** Body colour (and the colour of `plotbar()` bars). */
  color: '#2962FF',
  /** Wick colour. */
  wickColor: '#737375',
  /** Border colour. */
  borderColor: '#000000',
} as const;

/** The palettes of the per-bar colour arguments of a plotcandle / plotbar that have one. */
function candlePalettes(cols: { color?: ScriptCandleColor; wickColor?: ScriptCandleColor; borderColor?: ScriptCandleColor }): { palettes?: CandleConfig['palettes'] } {
  const palettes: NonNullable<CandleConfig['palettes']> = {};
  for (const k of ['color', 'wickColor', 'borderColor'] as const) {
    const pal = paletteOfColors(cols[k]);
    if (pal) palettes[k] = pal;
  }
  return Object.keys(palettes).length ? { palettes } : {};
}

/** A colour argument, or the default when it is left out. */
const orDefault = (col: ScriptCandleColor | undefined, fallback: string): ScriptCandleColor => (col === undefined ? fallback : col);

/**
 * Draws candles from four Series (for example the candles of another symbol, or smoothed prices). A bar where one of
 * the four values is na has no candle.
 * @param open - Open of each candle.
 * @param high - High of each candle.
 * @param low - Low of each candle.
 * @param close - Close of each candle.
 * @param title - Name of the candles in the settings. Default: "PlotCandle".
 * @param options - Body, wick and border colours, display, force_overlay, editable. Default: `{}`.
 * @example
 * ```js
 * const o = ta.ema(open, 5), h = ta.ema(high, 5), l = ta.ema(low, 5), c = ta.ema(close, 5);
 * plotcandle(o, h, l, c, "Smoothed", { color: color.when(c.gt(o), color.teal, color.red) });
 * ```
 */
export function plotcandle(
  open: Series,
  high: Series,
  low: Series,
  close: Series,
  title?: string,
  options: PlotCandleOptions = {}
): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const color = orDefault(options.color, DEFAULT_CANDLE_COLORS.color);
  const wickcolor = orDefault(options.wickcolor, DEFAULT_CANDLE_COLORS.wickColor);
  const bordercolor = orDefault(options.bordercolor, DEFAULT_CANDLE_COLORS.borderColor);
  const id = `plotcandle${c.candleConfig.filter((x) => x.kind === 'candle').length}`;
  title ??= DEFAULT_OUTPUT_TITLES.candle;
  c.candleConfig.push({
    id,
    kind: 'candle',
    title,
    color: staticColor(color),
    wickColor: staticColor(wickcolor),
    borderColor: staticColor(bordercolor),
    ...candlePalettes({ color, wickColor: wickcolor, borderColor: bordercolor }),
    display: options.display,
    forceOverlay: options.force_overlay,
    ...(options.editable === false ? { editable: false } : {}),
  });
  c.outputs.push({ kind: 'candle', id, title });
  const b = bars();
  c.plotCandles[id] = ohlcRows(open, high, low, close).map(({ i, ...ohlc }) => {
    const candle: PlotCandleData = { time: b[i]!.time, ...ohlc };
    const body = candleColor(color, i);
    const wickColor = candleColor(wickcolor, i);
    const borderColor = candleColor(bordercolor, i);
    if (body !== undefined) candle.color = body;
    if (wickColor !== undefined) candle.wickColor = wickColor;
    if (borderColor !== undefined) candle.borderColor = borderColor;
    if (options.force_overlay) candle.forceOverlay = true;
    return candle;
  });
}

/**
 * Draws open-high-low-close bars from four Series. A bar where one of the four values is na is not drawn.
 * @param open - Open of each bar.
 * @param high - High of each bar.
 * @param low - Low of each bar.
 * @param close - Close of each bar.
 * @param title - Name of the bars in the settings. Default: "PlotBar".
 * @param options - Colour, display, force_overlay, editable. Default: `{}`.
 * @example
 * ```js
 * plotbar(open, high, low, close, "Bars", { color: color.when(close.gt(open), color.green, color.red) });
 * ```
 */
export function plotbar(
  open: Series,
  high: Series,
  low: Series,
  close: Series,
  title?: string,
  options: PlotBarOptions = {}
): void {
  if (intrabarRun) return; // dropped: an intrabar run's outputs aren't read
  const c = collector();
  const barColor = orDefault(options.color, DEFAULT_CANDLE_COLORS.color);
  const id = `plotbar${c.candleConfig.filter((x) => x.kind === 'bar').length}`;
  title ??= DEFAULT_OUTPUT_TITLES.bar;
  c.candleConfig.push({
    id,
    kind: 'bar',
    title,
    color: staticColor(barColor),
    ...candlePalettes({ color: barColor }),
    display: options.display,
    forceOverlay: options.force_overlay,
    ...(options.editable === false ? { editable: false } : {}),
  });
  c.outputs.push({ kind: 'bar', id, title });
  const b = bars();
  c.plotBars[id] = ohlcRows(open, high, low, close).map(({ i, ...ohlc }) => {
    const bar: PlotBarData = { time: b[i]!.time, ...ohlc };
    const color = candleColor(barColor, i);
    if (color !== undefined) bar.color = color;
    if (options.force_overlay) bar.forceOverlay = true;
    return bar;
  });
}

// ── Per-bar execution (eachBar) ──────────────────────────────────────────────

/**
 * The scalar view of one bar handed to an {@link eachBar} callback.
 * All fields are plain numbers, so native JS operators work.
 */
export interface BarContext {
  /** Bar index (PineScript bar_index). */
  readonly i: number;
  /** Total number of bars. */
  readonly n: number;
  /** Time of the current bar, in the unit of the bars (UNIX seconds on a chart); `c.get(time)` is in ms. */
  readonly time: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
  /** Value of any Series at the current bar minus `offset` (PineScript src[offset]). */
  get(src: Series, offset?: number): number;
  /** This block's own previous output (PineScript self-reference, offset >= 1). */
  prev(offset?: number): number;
}

/**
 * Runs the callback once per bar, in order, and collects the returned values
 * into a Series. This is the escape hatch for PineScript logic the vectorized
 * model cannot express:
 *
 * - `var x = 0` / `x := ...` → a plain `let` variable captured by the closure
 * - per-bar `if` / `for` / `while` → native JS statements
 * - `src[k]` → `c.get(src, k)`; self-reference → `c.prev()`
 *
 * Returning a boolean collects 1/0; returning nothing collects na (NaN).
 *
 * ```typescript
 * let dir = 0;                          // var dir = 0
 * const trend = eachBar((c) => {
 *   if (c.close > c.get(close, 1)) dir = 1;   // dir := 1
 *   else if (c.close < c.get(close, 1)) dir = -1;
 *   return dir;
 * });
 * ```
 */
/** Initial history buffer of a script series and its growth factor (measured, issue #149). */
const HISTORY_START = 242;
const HISTORY_GROWTH = 1.618034;

/**
 * History buffer of one script series in eachBar(), as PineScript grows it (measured on PineScript, issue #149):
 * the buffer starts with 242 bars; when the largest reference of a bar goes past it, a jump (the reference grew by
 * more than 1 since the previous bar) sets the buffer to the reference, and a step of 1 grows it to
 * round(size * 1.618034); a buffer above 5000 stops the script on the next bar (RE10008), with that size as
 * "bars back". A reference above 5000 stops it at once.
 */
interface HistoryBuffer {
  size: number;
  previous: number;
  barMax: number;
}

/** The outer variables an eachBar() callback changes, by callback source (the same callback on every run). */
const outerWritesCache = new Map<string, string[]>();
function outerWritesOf(fn: (...args: never[]) => unknown): string[] {
  const src = fn.toString();
  let found = outerWritesCache.get(src);
  if (!found) {
    found = outerWrites(src);
    if (outerWritesCache.size > 500) outerWritesCache.clear();
    outerWritesCache.set(src, found);
  }
  return found;
}

/**
 * Runs a function on every bar, oldest first, for logic that needs the bar's values one at a time (state, ifs,
 * loops). The function reads the bar through `c` (`c.close`, `c.get(series)`, `c.get(series, 1)` for one bar back)
 * and returns the bar's value of the Series that `eachBar` gives back (na when it returns nothing).
 * @param fn - Called once per bar with the bar's context; returns a number (or true / false) for that bar.
 * @returns Series of the values the function returned.
 * @example
 * ```js
 * const fast = ta.sma(close, 10);
 * let count = 0;
 * const streak = eachBar((c) => (count = c.get(close) > c.get(fast) ? count + 1 : 0));
 * plot(streak, "Bars above");
 * ```
 */
export function eachBar(fn: (c: BarContext) => number | boolean | void): Series {
  return runBlock(fn);
}

/** State an eachBar() block keeps in its incremental checkpoint besides the script's (the strategy engine). */
interface BlockExtra {
  save(): unknown;
  restore(state: unknown): void;
}

function runBlock(
  fn: (c: BarContext) => number | boolean | void,
  extra?: BlockExtra,
  /** The script's own callback, when fn wraps it (strategy.eachBar) */
  own: (c: BarContext) => number | boolean | void = fn
): Series {
  collector(); // same lifecycle guard (and error message) as the declaration calls
  const b = bars();
  // An intrabar run ends on its bar: the chart's last bar stays the main run's.
  const lastIndex = intrabarRun ? intrabarRun.lastBarIndex : b.length - 1;
  let out: number[] = [];
  const cache = new Map<Series, number[]>();
  // history buffers by source: the slot of a Series made by the script (matched across incremental runs), or the Series
  const buffers = new Map<unknown, HistoryBuffer>();
  const bufferKey = (src: Series): unknown => incremental.slotOf(src) ?? src;
  let pendingError: { bar: number; barsBack: number } | null = null;
  let idx = 0;

  // An incremental run (#196): the block is matched by its order with the previous run; a resumed block starts on the
  // forming bar of the previous run, from its state at the end of the last confirmed bar.
  const run = incremental.active;
  const slot = run ? (run.block < 0 ? run.blockSlot++ : -1) : -1;
  if (run && slot < 0) incremental.nonIncremental('eachBar() inside eachBar()');
  if (run?.mode === 'record') {
    // a variable outside the callback that it changes is not put back by a resumed run: use persist()
    const written = outerWritesOf(own);
    if (written.length) incremental.nonIncremental(`eachBar() callback changes ${written.join(', ')} outside it (use persist())`);
  }
  let start = 0;
  let checkpoint: incremental.BlockCheckpoint | null = null;
  if (run?.mode !== 'resume') out = new Array(b.length).fill(NaN);
  else {
    const prev = run.prev?.blocks[slot];
    if (!prev) incremental.nonIncremental('a new eachBar() block');
    start = run.from;
    // the block's own array of the previous run: its first values are kept in place
    out = prev!.out;
    out.length = b.length;
    for (let i = start; i < b.length; i++) out[i] = NaN;
    checkpoint = prev!.checkpoint;
    // the block that draws puts the registry back to the last confirmed bar
    if (run.prev!.drawingBlock === slot && checkpoint.drawings) restoreDrawingCheckpoint(checkpoint.drawings);
    if (extra) extra.restore(checkpoint.extra);
    for (const [key, state] of checkpoint.buffers) buffers.set(key, { ...state });
    pendingError = checkpoint.pendingError ? { ...checkpoint.pendingError } : null;
    for (const [box, value] of checkpoint.boxes) {
      const ref = run.boxes[box];
      if (!ref) incremental.nonIncremental('a persist() box of the previous run is missing');
      ref!.set(incremental.copyValue(value));
    }
  }
  /** State at the end of the bar just run: the boxes this block owns, the history buffers */
  const takeCheckpoint = (): incremental.BlockCheckpoint => {
    const boxes = new Map<number, unknown>();
    run!.boxes.forEach((ref, box) => {
      if (run!.next.boxOwner[box] === slot) boxes.set(box, incremental.copyValue(ref.get()));
    });
    const kept = new Map<unknown, HistoryBuffer>();
    for (const [key, state] of buffers) kept.set(key, { ...state });
    return {
      boxes,
      buffers: kept,
      pendingError: pendingError ? { ...pendingError } : null,
      drawings: saveDrawingCheckpoint(),
      extra: extra?.save(),
    };
  };
  // the last confirmed bar is before the first bar run (a new run of one bar): its state is the initial one
  if (run && b.length - 2 < start && !checkpoint) checkpoint = takeCheckpoint();

  const ctx: BarContext = {
    get i() {
      return idx;
    },
    get n() {
      // the bar count changes with each new bar: a value read from it is not kept by an incremental run (the chart's
      // last bar of the intrabar runs of a backtest does not change)
      if (run && !intrabarRun) incremental.nonIncremental('BarContext.n');
      return lastIndex + 1;
    },
    get time() {
      return b[idx]!.time as number;
    },
    get open() {
      return b[idx]!.open;
    },
    get high() {
      return b[idx]!.high;
    },
    get low() {
      return b[idx]!.low;
    },
    get close() {
      return b[idx]!.close;
    },
    get volume() {
      return b[idx]!.volume ?? NaN;
    },
    get(src: Series, offset: number = 0): number {
      if (offset < 0) throw new RangeError(`c.get(): the offset cannot be negative (${offset} would read a future bar).`);
      if (!src.fullHistory && offset > 0) {
        const k = Math.floor(offset);
        if (k > MAX_BARS_BACK) throw new Error(historyError(idx, k));
        let buffer = buffers.get(bufferKey(src));
        if (!buffer) buffers.set(bufferKey(src), (buffer = { size: HISTORY_START, previous: 0, barMax: 0 }));
        if (k > buffer.barMax) buffer.barMax = k;
      }
      let vals = cache.get(src);
      if (!vals) {
        vals = src.toArray();
        cache.set(src, vals);
      }
      const j = idx - offset;
      return j >= 0 && j < vals.length ? (vals[j] ?? NaN) : NaN;
    },
    prev(offset: number = 1): number {
      const j = idx - Math.max(1, offset);
      return j >= 0 ? out[j]! : NaN;
    },
  };
  const outerBlock = run ? run.block : -1;
  if (run) run.block = slot;
  try {
    for (idx = start; idx < b.length; idx++) {
      if (pendingError && pendingError.bar === idx) throw new Error(historyError(idx, pendingError.barsBack));
      currentBar = idx;
      setDrawingBar(idx, idx === lastIndex, lastIndex);
      const r = fn(ctx);
      out[idx] = typeof r === 'number' ? r : typeof r === 'boolean' ? (r ? 1 : 0) : NaN;
      // grow the history buffers from the largest reference of this bar
      for (const buffer of buffers.values()) {
        const k = buffer.barMax;
        if (k > buffer.size) {
          const next = k - buffer.previous > 1 ? k : Math.round(buffer.size * HISTORY_GROWTH);
          if (next > MAX_BARS_BACK && !pendingError) pendingError = { bar: idx + 1, barsBack: next };
          buffer.size = next;
        }
        buffer.previous = k;
        buffer.barMax = 0;
      }
      // the last confirmed bar (the forming bar is the last one): its state is where the next update starts
      if (run && idx === b.length - 2) checkpoint = takeCheckpoint();
    }
  } finally {
    currentBar = -1;
    setDrawingBar(null);
    if (run) run.block = outerBlock;
  }
  if (run) run.next.blocks[slot] = { out, checkpoint: checkpoint! };
  return Series.fromArray(ctxBars, out);
}

/** Bar index of the running eachBar() callback, -1 outside eachBar(). */
let currentBar = -1;

// ── Strategy (declaration and strategy.* API; the host supplies the order engine) ──

/** The strategy of the current run; throws when the script did not declare strategy(). */
function strategyRun(caller: string): StrategyRun {
  const run = collector().strategy;
  if (!run) throw new Error(`${caller}: declare the script with strategy() first.`);
  return run;
}

function strategyEngine(caller: string): StrategyEngine {
  const run = strategyRun(caller);
  if (!run.engine) {
    throw new Error(
      `${caller}: no strategy engine; pass it as executeScript(body, bars, inputs, chart, { strategyEngine }).`
    );
  }
  return run.engine;
}

/** The engine for an order call: order calls run inside strategy.eachBar(), at a bar close. */
function orderEngine(caller: string): StrategyEngine {
  const engine = strategyEngine(caller);
  if (!strategyRun(caller).inLoop) throw new Error(`${caller} must be called inside strategy.eachBar().`);
  return engine;
}

/** Options without na (NaN) numbers and undefined values: in PineScript an na argument means "not given". */
function given<T extends object>(options: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined || (typeof value === 'number' && Number.isNaN(value))) continue;
    out[key] = value;
  }
  return out as T;
}

/** The engine for a `strategy.*` read: the values are per bar, so they are read inside strategy.eachBar(). */
function readEngine(caller: string): StrategyEngine {
  const engine = strategyEngine(caller);
  if (!strategyRun(caller).inLoop) throw new Error(`${caller} must be read inside strategy.eachBar().`);
  return engine;
}

/** `strategy.*` variables that do not change from bar to bar, readable anywhere in the script. */
const STRATEGY_CONSTANT_VARIABLES: ReadonlySet<StrategyVariable> = new Set(['initial_capital', 'account_currency']);

function strategyVariable(name: StrategyVariable): number | string {
  const caller = `strategy.${name}`;
  const engine = STRATEGY_CONSTANT_VARIABLES.has(name) ? strategyEngine(caller) : readEngine(caller);
  const value = engine.get(name);
  if (value === undefined) throw new Error(`strategy.${name} is not provided by the strategy engine.`);
  return value;
}

function riskRule(rule: StrategyRiskRule): void {
  if (intrabarRun) return; // declared by the main run
  const engine = strategyEngine(`strategy.risk.${rule.rule}()`);
  if (!engine.risk) throw new Error(`strategy.risk.${rule.rule}() is not provided by the strategy engine.`);
  engine.risk(rule);
}

/** PineScript `strategy()` declaration: script metadata and strategy properties. */
function declareStrategy(title: string, options: StrategyOptions = {}): void {
  const c = collector();
  declare(c, 'strategy');
  c.title = title;
  c.shortTitle = options.shorttitle;
  c.overlay = options.overlay ?? false;
  c.precision = options.precision;
  c.format = options.format;
  c.scale = options.scale === 'right' || options.scale === 'left' || options.scale === 'none' ? options.scale : undefined;
  c.scaleMargins = declaredMargins('strategy()', options.scale_margins);
  setDrawingLimits({
    line: options.max_lines_count,
    label: options.max_labels_count,
    box: options.max_boxes_count,
    polyline: options.max_polylines_count,
  });
  const properties: StrategyProperties = { ...STRATEGY_DEFAULTS };
  const target = properties as unknown as Record<string, unknown>;
  for (const key of [...Object.keys(STRATEGY_DEFAULTS), 'currency']) {
    const value = (options as Record<string, unknown>)[key];
    if (value !== undefined) target[key] = value;
  }
  const factory = scriptOptions.strategyEngine;
  c.strategy = {
    properties,
    engine: factory?.({ properties, bars: ctxBars.bars, chart: chartCtx }),
    looped: false,
    inLoop: false,
  };
}

/**
 * Runs the strategy logic once per bar, in order, like {@link eachBar}. On each bar the engine first
 * fills the pending orders (`processBar`), then the callback runs at the bar close (order calls,
 * `strategy.*` variables), then `processClose` runs. A script has one strategy.eachBar() per run.
 * The callback's return values are collected into a Series, as with eachBar().
 */
function strategyEachBar(fn: (c: BarContext) => number | boolean | void): Series {
  const run = strategyRun('strategy.eachBar()');
  const engine = strategyEngine('strategy.eachBar()');
  if (run.looped) throw new Error('strategy.eachBar() runs once per script run.');
  run.looped = true;
  const intrabar = intrabarRun;
  if (intrabar) {
    // Intrabar run: the bars before replay the main run's answers, the bar itself calls the engine (whose
    // orders the host is filling: no processBar / processClose).
    const varipState = varipRun;
    const replayLog: { answers: readonly unknown[]; next: number } = { answers: [], next: 0 };
    const replayed = replayEngine(replayLog);
    return runBlock((c) => {
      const replay = c.i < intrabar.bar;
      if (replay) {
        replayLog.answers = intrabar.recorder.answers[c.i] ?? [];
        replayLog.next = 0;
      }
      run.engine = replay ? replayed : intrabar.engine;
      varipState.mode = replay ? 'replay' : 'live';
      const starts = replay ? intrabar.recorder.varipStarts[c.i] ?? intrabar.recorder.varip : null;
      varipState.scratch = starts ? (starts.length ? [...starts] : NO_VARIP) : null;
      run.inLoop = true;
      try {
        return fn(c);
      } finally {
        run.inLoop = false;
        run.engine = intrabar.engine;
        varipState.mode = 'live';
        varipState.scratch = null;
      }
    }, undefined, fn);
  }
  const recorder = scriptOptions.recorder;
  // an incremental run keeps the engine state at the last confirmed bar: the engine has to save and restore it
  if (incremental.active) {
    if (recorder) incremental.nonIncremental('a strategy with intrabar runs (recorder)');
    if (!engine.save || !engine.restore) incremental.nonIncremental('a strategy engine without save() / restore()');
  }
  const extra: BlockExtra | undefined =
    engine.save && engine.restore ? { save: () => engine.save!(), restore: (s) => engine.restore!(s) } : undefined;
  return runBlock((c) => {
    engine.processBar(c.i);
    if (recorder) {
      recorder.varipStarts[c.i] = [...recorder.varip];
      run.engine = recordingEngine(engine, (recorder.answers[c.i] = []));
    }
    run.inLoop = true;
    try {
      return fn(c);
    } finally {
      run.inLoop = false;
      run.engine = engine;
      engine.processClose(c.i);
    }
  }, extra, fn);
}

/** The engine of a main run that records its answers (see {@link StrategyRecorder}). */
function recordingEngine(engine: StrategyEngine, log: unknown[]): StrategyEngine {
  const keep = <T>(v: T): T => {
    log.push(v);
    return v;
  };
  return {
    ...forward(engine),
    get: (name) => keep(engine.get(name)),
    openTrade: (index) => keep(engine.openTrade(index)),
    closedTrade: (index) => keep(engine.closedTrade(index)),
    defaultEntryQty: engine.defaultEntryQty ? (price) => keep(engine.defaultEntryQty!(price)) : undefined,
  };
}

/** An engine that gives back recorded answers in order and drops the order calls (a replayed bar). */
function replayEngine(log: { answers: readonly unknown[]; next: number }): StrategyEngine {
  const next = <T>(): T => log.answers[log.next++] as T;
  const none = (): void => {};
  return {
    processBar: none,
    processClose: none,
    entry: none,
    order: none,
    exit: none,
    close: none,
    close_all: none,
    cancel: none,
    cancel_all: none,
    risk: none,
    get: () => next(),
    openTrade: () => next(),
    closedTrade: () => next(),
    defaultEntryQty: () => next(),
  };
}

/** The calls of `engine`, bound to it. */
function forward(engine: StrategyEngine): StrategyEngine {
  return {
    processBar: (bar) => engine.processBar(bar),
    processClose: (bar) => engine.processClose(bar),
    entry: (id, direction, options) => engine.entry(id, direction, options),
    order: (id, direction, options) => engine.order(id, direction, options),
    exit: (id, options) => engine.exit(id, options),
    close: (id, options) => engine.close(id, options),
    close_all: (options) => engine.close_all(options),
    cancel: (id) => engine.cancel(id),
    cancel_all: () => engine.cancel_all(),
    risk: engine.risk ? (rule) => engine.risk!(rule) : undefined,
    get: (name) => engine.get(name),
    openTrade: (index) => engine.openTrade(index),
    closedTrade: (index) => engine.closedTrade(index),
    defaultEntryQty: engine.defaultEntryQty ? (price) => engine.defaultEntryQty!(price) : undefined,
  };
}

/** Numeric `strategy.*` variables, read from the engine (current bar inside strategy.eachBar()). */
export type StrategyNumberVariables = { readonly [K in StrategyNumberVariable]: number };
/** Text `strategy.*` variables, read from the engine. */
export type StrategyTextVariables = { readonly [K in StrategyTextVariable]: string };

/** PineScript `strategy`: the `strategy()` declaration and the `strategy.*` namespace. */
export type StrategyApi = ((title: string, options?: StrategyOptions) => void) &
  typeof STRATEGY_CONSTANTS &
  StrategyNumberVariables &
  StrategyTextVariables & {
    eachBar: typeof strategyEachBar;
    entry(id: string, direction: StrategyDirection, options?: StrategyEntryOptions): void;
    order(id: string, direction: StrategyDirection, options?: StrategyEntryOptions): void;
    exit(id: string, options?: StrategyExitOptions): void;
    close(id: string, options?: StrategyCloseOptions): void;
    close_all(options?: StrategyCloseAllOptions): void;
    cancel(id: string): void;
    cancel_all(): void;
    /** PineScript `strategy.opentrades.*(index)`: open trade `index` (0 = oldest), undefined when it does not exist. */
    opentrade(index: number): StrategyTrade | undefined;
    /** PineScript `strategy.closedtrades.*(index)`: closed trade `index` (0 = oldest), undefined when it does not exist. */
    closedtrade(index: number): StrategyTrade | undefined;
    default_entry_qty(fill_price: number): number;
    risk: {
      allow_entry_in(direction: StrategyRiskDirection): void;
      max_cons_loss_days(count: number, alert_message?: string): void;
      max_drawdown(value: number, type: StrategyRiskValueType, alert_message?: string): void;
      max_intraday_filled_orders(count: number, alert_message?: string): void;
      max_intraday_loss(value: number, type: StrategyRiskValueType, alert_message?: string): void;
      max_position_size(contracts: number): void;
    };
  };

const strategyMembers = {
  ...STRATEGY_CONSTANTS,
  eachBar: strategyEachBar,
  entry(id: string, direction: StrategyDirection, options: StrategyEntryOptions = {}): void {
    orderEngine('strategy.entry()').entry(id, direction, given(options));
  },
  order(id: string, direction: StrategyDirection, options: StrategyEntryOptions = {}): void {
    orderEngine('strategy.order()').order(id, direction, given(options));
  },
  exit(id: string, options: StrategyExitOptions = {}): void {
    orderEngine('strategy.exit()').exit(id, given(options));
  },
  close(id: string, options: StrategyCloseOptions = {}): void {
    orderEngine('strategy.close()').close(id, given(options));
  },
  close_all(options: StrategyCloseAllOptions = {}): void {
    orderEngine('strategy.close_all()').close_all(given(options));
  },
  cancel(id: string): void {
    orderEngine('strategy.cancel()').cancel(id);
  },
  cancel_all(): void {
    orderEngine('strategy.cancel_all()').cancel_all();
  },
  opentrade(index: number): StrategyTrade | undefined {
    return readEngine('strategy.opentrade()').openTrade(index);
  },
  closedtrade(index: number): StrategyTrade | undefined {
    return readEngine('strategy.closedtrade()').closedTrade(index);
  },
  default_entry_qty(fill_price: number): number {
    const engine = readEngine('strategy.default_entry_qty()');
    if (!engine.defaultEntryQty) throw new Error('strategy.default_entry_qty() is not provided by the strategy engine.');
    return engine.defaultEntryQty(fill_price);
  },
  risk: {
    allow_entry_in: (direction: StrategyRiskDirection) => riskRule({ rule: 'allow_entry_in', direction }),
    max_cons_loss_days: (count: number, alert_message?: string) =>
      riskRule(given({ rule: 'max_cons_loss_days' as const, count, alert_message })),
    max_drawdown: (value: number, type: StrategyRiskValueType, alert_message?: string) =>
      riskRule(given({ rule: 'max_drawdown' as const, value, type, alert_message })),
    max_intraday_filled_orders: (count: number, alert_message?: string) =>
      riskRule(given({ rule: 'max_intraday_filled_orders' as const, count, alert_message })),
    max_intraday_loss: (value: number, type: StrategyRiskValueType, alert_message?: string) =>
      riskRule(given({ rule: 'max_intraday_loss' as const, value, type, alert_message })),
    max_position_size: (contracts: number) => riskRule({ rule: 'max_position_size', contracts }),
  },
};

const variableGetters: PropertyDescriptorMap = {};
for (const name of [...STRATEGY_NUMBER_VARIABLES, ...STRATEGY_TEXT_VARIABLES]) {
  variableGetters[name] = { get: () => strategyVariable(name), enumerable: true };
}

/**
 * PineScript `strategy`: call it to declare a strategy, and use its members as the `strategy.*` namespace.
 * OakScriptJS does not fill orders: the host passes an engine in `executeScript(..., { strategyEngine })`,
 * and the order calls and `strategy.*` variables are forwarded to it.
 *
 * ```typescript
 * strategy('MA Cross', { initial_capital: 10000, default_qty_type: strategy.percent_of_equity, default_qty_value: 100 });
 * const up = ta.crossover(ta.sma(close, 9), ta.sma(close, 21));
 * strategy.eachBar((c) => {
 *   if (c.get(up) && strategy.position_size === 0) {
 *     strategy.entry('L', strategy.long);
 *     strategy.exit('X', { from_entry: 'L', stop: c.close * 0.95, limit: c.close * 1.15 });
 *   }
 * });
 * ```
 */
export const strategy: StrategyNamespace = Object.defineProperties(
  Object.assign((title: string, options?: StrategyOptions) => declareStrategy(title, options), strategyMembers),
  variableGetters
) as StrategyApi;
sameKeys<StrategyApi, StrategyNamespace>(true);
sameKeys<StrategyApi['risk'], StrategyNamespace['risk']>(true);

/** Types of chart PineScript tells apart (`chart.is_*`); every other type is 'standard'. */
export type ChartType = 'standard' | 'heikinashi' | 'renko' | 'kagi' | 'linebreak' | 'pnf' | 'range';

// ── Chart context (issue #100) ───────────────────────────────────────────────

/**
 * What the caller knows about the loaded bars. PineScript reads these values from the chart and
 * the symbol; nothing is fetched here. A script that needs a value the caller did not give throws.
 */
export interface ChartContext {
  /** Chart timeframe: "5", "60", "1D", "1W"... (PineScript `timeframe.period`) */
  timeframe?: string;
  /** Exchange time zone: "America/New_York", "Etc/UTC"... (PineScript `syminfo.timezone`) */
  timezone?: string;
  /** Session type of the bars (PineScript `syminfo.session`); default "regular" */
  sessionType?: 'regular' | 'extended';
  /**
   * Session of the loaded bars in the symbol session format: hours ("0930-1600", "1700-1600", "24x7"),
   * corrections (early closes, days off) and holidays. Needed by `time(tf)`, `time_close`,
   * `timeframe.change`, `time_tradingday`, `session.*` and the default anchor of `ta.vwap`.
   */
  session?: SessionSpec | string;
  /** Regular trading hours when the bars include extended hours (default: `session`); holidays default to `session`'s */
  regularSession?: SessionSpec | string;
  /** Chart symbol as PineScript `syminfo.tickerid` (e.g. "NASDAQ:AAPL"); needed by `request.security(syminfo.tickerid, ...)` */
  tickerid?: string;
  /** Unit of `Bar.time`: 's' (default, as lightweight-charts) or 'ms'. PineScript times are in ms. */
  timeUnit?: 's' | 'ms';
  /**
   * Minimum price move of the symbol (PineScript `syminfo.mintick`), e.g. 0.01; used by `math.round_to_mintick` and
   * `format.mintick`. Default: `minmove / pricescale` when both are given
   */
  mintick?: number;
  /**
   * PineScript `syminfo.minmove` and `syminfo.pricescale` (mintick = minmove / pricescale). Default: from `mintick`,
   * with pricescale 10^(its decimals) (0.25 is 25 / 100). Pass them for a symbol priced in fractions (1 / 32):
   * `format.mintick` shows floor(log10(pricescale)) decimals
   */
  minmove?: number;
  pricescale?: number;
  /** Currency value of one point of price move for one contract (PineScript `syminfo.pointvalue`); 1 for stocks */
  pointvalue?: number;
  /** Smallest tradable quantity (PineScript `syminfo.mincontract`); 1 for whole shares */
  mincontract?: number;
  /** Symbol type (PineScript `syminfo.type`): "stock", "crypto", "forex", "futures", "index", "fund"... */
  symbolType?: string;
  /** Currency of the symbol (PineScript `syminfo.currency`), e.g. "USD" */
  currency?: string;
  /**
   * Base currency of the symbol (PineScript `syminfo.basecurrency`): "BTC" for BITSTAMP:BTCUSD, BINANCE:BTCUSDT.P and
   * CME:BTC1!, "EUR" for FX:EURUSD, "" for a stock, an index or CME_MINI:ES1! (#180).
   *
   * The symbol fields below, like this one: a value; null when the symbol has none (PineScript gives na: "" for a
   * text, which `na()` takes as na, NaN for a number); left out when the host does not know it (reading it throws).
   */
  basecurrency?: string | null;
  /**
   * Root of the symbol (PineScript `syminfo.root`): "BTC" for CME:BTC1!, "ES" for CME_MINI:ES1!, "AAPL" for
   * NASDAQ:AAPL (#180). Default: the ticker, without the "1!" of a continuous future or the month code and year of a
   * contract ("ESZ2026" of a `symbolType` "futures").
   */
  root?: string | null;
  /** Description of the symbol (PineScript `syminfo.description`): "Apple Inc." for NASDAQ:AAPL, "Bitcoin / U.S. dollar" for BITSTAMP:BTCUSD (#184) */
  description?: string | null;
  /** Prefix of the ticker id (PineScript `syminfo.prefix`), default: the part of `tickerid` before ":" */
  prefix?: string | null;
  /** Ticker without its prefix (PineScript `syminfo.ticker`), default: the part of `tickerid` after ":" */
  ticker?: string;
  /** The chart's own symbol (PineScript `syminfo.main_tickerid`, the same inside `request.security`); default `tickerid` */
  mainTickerid?: string;
  /** The chart's own timeframe (`timeframe.main_period`, the same inside `request.security`); default `timeframe` */
  mainTimeframe?: string;
  /** Two-letter code of the country the symbol trades in (PineScript `syminfo.country`): "US", "IN" */
  country?: string | null;
  /** Contract a continuous future stands for (PineScript `syminfo.current_contract`): "ESZ2026" for CME_MINI:ES1! */
  currentContract?: string | null;
  /** Last trading day of a future's contract, in ms (PineScript `syminfo.expiration_date`) */
  expirationDate?: number | null;
  /** PineScript `syminfo.sector` and `syminfo.industry` of a company */
  sector?: string | null;
  industry?: string | null;
  /** PineScript `syminfo.isin`: "US0378331005" for NASDAQ:AAPL */
  isin?: string | null;
  /** Unit of the volume (PineScript `syminfo.volumetype`): "base" (crypto: in the base currency), "quote", "tick", "n/a" */
  volumetype?: string | null;
  /** PineScript `syminfo.employees`, `syminfo.shareholders`, `syminfo.shares_outstanding_total` / `_float` */
  employees?: number | null;
  shareholders?: number | null;
  sharesOutstandingTotal?: number | null;
  sharesOutstandingFloat?: number | null;
  /** Analysts' ratings (PineScript `syminfo.recommendations_*`; `date` in ms) */
  recommendations?: SymbolRecommendations | null;
  /** Analysts' price targets (PineScript `syminfo.target_price_*`; `date` in ms) */
  targetPrice?: SymbolTargetPrice | null;
  /**
   * Dividends, splits and earnings of a symbol (PineScript `request.dividends`, `request.splits`, `request.earnings`,
   * `dividends.future_*`, `earnings.future_*`). Return undefined when they are not loaded: the run then ends with a
   * {@link MissingSymbolDataError} whose request has `events: true`. Return {} for a symbol without any.
   */
  events?: (symbol: string) => SymbolEvents | undefined;
  /** Chart foreground colour (PineScript `chart.fg_color`), e.g. "#DBDBDB" on a dark chart */
  foregroundColor?: string;
  /** Chart background colour (PineScript `chart.bg_color`), e.g. "#0F0F0F" on a dark chart */
  backgroundColor?: string;
  /**
   * Times (ms) of the first and the last bar in view (PineScript `chart.left_visible_bar_time` and
   * `chart.right_visible_bar_time`); default: the first and the last bar. A script that reads them
   * ({@link ScriptRunResult.usesVisibleRange}) has to be calculated again when they change.
   */
  leftVisibleBarTime?: number;
  rightVisibleBarTime?: number;
  /** Type of the chart (PineScript `chart.is_standard`, `chart.is_heikinashi`...); default 'standard' */
  chartType?: ChartType;
  /** Current time in ms (PineScript `timenow`); default: the clock of the computer at the start of the run */
  now?: number;
  /**
   * The last bar is closed (`barstate.isconfirmed` on the last bar). Default false: PineScript treats the last bar
   * of the data as not confirmed until the data feed closes it.
   */
  lastBarConfirmed?: boolean;
  /** The last bar receives live updates (`barstate.isrealtime`); default false (a calculation on history). */
  realtime?: boolean;
  /** On a realtime last bar: this run is the first update of the bar (`barstate.isnew`); default true. */
  lastBarNew?: boolean;
  /**
   * Bars of another symbol for `request.security(symbol, timeframe, ...)` (#179): the bars of `symbol` (the ticker id
   * as written in the script, e.g. "NASDAQ:MSFT") on `timeframe` (the chart timeframe for ""), oldest first, times in
   * `timeUnit`. Return undefined when they are not loaded: the run then ends with a {@link MissingSymbolDataError}
   * that lists every request, so the host can load them and run again. Return [] for a symbol that does not exist.
   */
  bars?: (symbol: string, timeframe: string) => Bar[] | undefined;
  /**
   * Calendar and properties of another symbol: its time zone and session give the close times and trading days that
   * `request.security` merges on (#179), and the other fields its `syminfo.*` inside the expression.
   */
  symbolInfo?: (symbol: string) => SymbolInfo | undefined;
  /**
   * Ticker of a seed data series for `request.seed(source, symbol, ...)` (#205), whose bars then come from
   * {@link bars} like any other symbol. Default: `"<SOURCE>:<SYMBOL>"` upper-cased.
   */
  seedSymbol?: (source: string, symbol: string) => string;
}

/** Calendar and properties of a symbol, as in {@link ChartContext}. */
export type SymbolInfo = Pick<
  ChartContext,
  | 'timezone'
  | 'session'
  | 'regularSession'
  | 'mintick'
  | 'minmove'
  | 'pricescale'
  | 'pointvalue'
  | 'mincontract'
  | 'symbolType'
  | 'currency'
  | 'basecurrency'
  | 'root'
  | 'description'
  | 'prefix'
  | 'ticker'
  | 'country'
  | 'currentContract'
  | 'expirationDate'
  | 'sector'
  | 'industry'
  | 'isin'
  | 'volumetype'
  | 'employees'
  | 'shareholders'
  | 'sharesOutstandingTotal'
  | 'sharesOutstandingFloat'
  | 'recommendations'
  | 'targetPrice'
>;

/** The symbol fields a {@link SymbolInfo} gives to `syminfo.*` inside `request.security`. */
const SYMBOL_INFO_KEYS = [
  'timezone', 'session', 'regularSession', 'mintick', 'minmove', 'pricescale', 'pointvalue', 'mincontract', 'symbolType',
  'currency', 'basecurrency', 'root', 'description', 'prefix', 'ticker', 'country', 'currentContract', 'expirationDate',
  'sector', 'industry', 'isin', 'volumetype', 'employees', 'shareholders', 'sharesOutstandingTotal',
  'sharesOutstandingFloat', 'recommendations', 'targetPrice',
] as const satisfies readonly (keyof SymbolInfo)[];

/** Analysts' ratings of a symbol: counts of each rating, and the date of the count (ms). */
export interface SymbolRecommendations {
  buy: number;
  buy_strong: number;
  hold: number;
  sell: number;
  sell_strong: number;
  total: number;
  date: number;
}

/** Analysts' price targets of a symbol, their number and the date of the figures (ms). */
export interface SymbolTargetPrice {
  average: number;
  high: number;
  low: number;
  median: number;
  estimates: number;
  date: number;
}

/**
 * A dividend: `time` the ex-date (ms; 00:00 UTC of the day, as PineScript's dividends are stamped), the amount per
 * share as declared (not adjusted for later splits), net and gross of withholding tax (gross defaults to net).
 */
export interface DividendEvent {
  time: number;
  net: number;
  gross?: number;
  /** Payment date (ms) */
  payDate?: number | null;
}

/** A split from `denominator` shares to `numerator` (4 and 1 for a 4-for-1 split); `time` its date (ms, 00:00 UTC). */
export interface SplitEvent {
  time: number;
  numerator: number;
  denominator: number;
}

/**
 * An earnings release: `time` when it was published (ms; a release after the close is after the session's close). The
 * values per share are adjusted for later splits, as PineScript gives them. A value the host does not have is left
 * out; a script that asks for it then stops with an error.
 */
export interface EarningsEvent {
  time: number;
  /** Reported earnings per share (`earnings.actual`), the analysts' estimate (`earnings.estimate`), standardized
   *  earnings per share (`earnings.standardized`) */
  actual?: number | null;
  estimate?: number | null;
  standardized?: number | null;
  /** Estimated revenue (`earnings.future_revenue`) and the end of the fiscal period (ms) */
  revenueEstimate?: number | null;
  periodEnd?: number | null;
}

/** Events of a symbol, oldest first. */
export interface SymbolEvents {
  dividends?: DividendEvent[];
  splits?: SplitEvent[];
  earnings?: EarningsEvent[];
  /**
   * The lists hold the announced events still to come (`dividends.future_*`, `earnings.future_*` read them): without
   * it the future values are not known and reading them throws.
   */
  future?: { dividends?: boolean; earnings?: boolean };
}

/**
 * A request of `request.security` for another symbol whose bars the host has not given, or (`events`) of
 * `request.dividends` / `request.splits` / `request.earnings` for a symbol whose events it has not given.
 */
export interface SymbolDataRequest {
  symbol: string;
  timeframe: string;
  events?: boolean;
}

/**
 * Thrown by `executeScript` when `request.security` asked for bars of another symbol that `ChartContext.bars` did not
 * give (#179). `requests` lists them all, once each: load them, then run the script again.
 */
export class MissingSymbolDataError extends Error {
  constructor(readonly requests: SymbolDataRequest[]) {
    const bars = requests.filter((r) => !r.events);
    const events = requests.filter((r) => r.events);
    super(
      [
        bars.length ? `request.security needs the bars of ${bars.map((r) => `${r.symbol} (${r.timeframe})`).join(', ')}: pass them with ChartContext.bars.` : '',
        events.length ? `The script needs the events of ${events.map((r) => r.symbol).join(', ')}: pass them with ChartContext.events.` : '',
      ].filter(Boolean).join(' ')
    );
    this.name = 'MissingSymbolDataError';
  }
}

/** Requests of other symbols without bars in the current run. */
let missingSymbols: SymbolDataRequest[] = [];

let chartCtx: ChartContext = {};

function chartTimeframe(): timeframeCore.TimeframeInfo {
  collector();
  if (!chartCtx.timeframe) {
    throw new Error('The chart timeframe is not known: pass it as executeScript(body, bars, inputs, { timeframe }).');
  }
  return timeframeCore.info(chartCtx.timeframe);
}

function exchangeTimezone(): string {
  collector();
  if (!chartCtx.timezone) {
    throw new Error('The exchange time zone is not known: pass it as executeScript(body, bars, inputs, { timezone }).');
  }
  return chartCtx.timezone;
}

/**
 * The chart timeframe: its period and kind (`timeframe.period`, `timeframe.isintraday`...), from the chart context,
 * and `in_seconds(timeframe?)`, `from_seconds(seconds)`, `info(timeframe)` to work with timeframe strings.
 */
export const timeframe: TimeframeNamespace = {
  ...timeframeCore,
  get period(): string {
    return chartTimeframe().period;
  },
  get main_period(): string {
    const main = chartCtx.mainTimeframe;
    return main ? timeframeCore.info(main).period : chartTimeframe().period;
  },
  get multiplier(): number {
    return chartTimeframe().multiplier;
  },
  get isintraday(): boolean {
    return chartTimeframe().isintraday;
  },
  get isdaily(): boolean {
    return chartTimeframe().isdaily;
  },
  get isweekly(): boolean {
    return chartTimeframe().isweekly;
  },
  get ismonthly(): boolean {
    return chartTimeframe().ismonthly;
  },
  get isminutes(): boolean {
    return chartTimeframe().isminutes;
  },
  get isseconds(): boolean {
    return chartTimeframe().isseconds;
  },
  get isticks(): boolean {
    return chartTimeframe().isticks;
  },
  get isdwm(): boolean {
    return chartTimeframe().isdwm;
  },
  /** PineScript `timeframe.change(tf)`: 1 on bars that open a new `tf` period (0 on the first bar). */
  change(tf: string): Series {
    return changeOf(tf || chartTimeframe().period);
  },
  /** Seconds in `timeframe`; without it (or with "") the chart timeframe, as in PineScript. */
  in_seconds(tf?: string): number {
    return timeframeCore.in_seconds(tf === undefined || tf === '' ? chartTimeframe().period : tf);
  },
};

/** A symbol property that the host passes in the chart context. */
function symbolProperty(key: 'mintick' | 'pointvalue' | 'mincontract'): number {
  collector();
  const value = chartCtx[key];
  if (value === undefined) {
    if (key === 'mintick' && chartCtx.minmove !== undefined && chartCtx.pricescale !== undefined) {
      return chartCtx.minmove / chartCtx.pricescale;
    }
    throw new Error(`syminfo.${key} is not known: pass it as executeScript(body, bars, inputs, { ${key} }).`);
  }
  return value;
}

/** A text value of the chart or the symbol that the host passes in the chart context; null (none) is "". */
function chartText(
  key:
    | 'symbolType'
    | 'currency'
    | 'basecurrency'
    | 'root'
    | 'description'
    | 'foregroundColor'
    | 'backgroundColor'
    | 'prefix'
    | 'country'
    | 'currentContract'
    | 'sector'
    | 'industry'
    | 'isin'
    | 'volumetype',
  name: string
): string {
  collector();
  const value = chartCtx[key];
  if (value === undefined) {
    throw new Error(`${name} is not known: pass it as executeScript(body, bars, inputs, { ${key} }).`);
  }
  // PineScript's na text is "" (`na("")` is true)
  return value ?? '';
}

/** A number of the symbol that the host passes in the chart context; null (none) is na. */
function symbolNumber(
  key: 'expirationDate' | 'employees' | 'shareholders' | 'sharesOutstandingTotal' | 'sharesOutstandingFloat',
  name: string
): number {
  collector();
  const value = chartCtx[key];
  if (value === undefined) {
    throw new Error(`${name} is not known: pass it as executeScript(body, bars, inputs, { ${key} }).`);
  }
  return value ?? NaN;
}

/** A value of the analysts' figures of the symbol (`recommendations`, `targetPrice`); null (none) is na. */
function analystNumber<K extends 'recommendations' | 'targetPrice'>(
  key: K,
  field: keyof NonNullable<ChartContext[K]>,
  name: string
): number {
  collector();
  const group = chartCtx[key];
  if (group === undefined) {
    throw new Error(`${name} is not known: pass it as executeScript(body, bars, inputs, { ${key} }).`);
  }
  return group === null ? NaN : ((group as unknown as Record<string, number>)[field as string] ?? NaN);
}

/** The ticker id of the chart (or of the symbol of `request.security`); throws when not known. */
function chartTickerid(): string {
  collector();
  if (!chartCtx.tickerid) {
    throw new Error('The chart symbol is not known: pass it as executeScript(body, bars, inputs, { tickerid }).');
  }
  return chartCtx.tickerid;
}

/** A ticker id cut at its prefix: ["NASDAQ", "AAPL"], ["", "AAPL"] without one. */
function splitTickerid(tickerid: string): [string, string] {
  const at = tickerid.indexOf(':');
  return at < 0 ? ['', tickerid] : [tickerid.slice(0, at), tickerid.slice(at + 1)];
}

/** Month codes of futures contracts (F = January ... Z = December). */
const CONTRACT_SUFFIX = /^(.+?)[FGHJKMNQUVXZ](\d{4}|\d{2})$/;

/** Root of a ticker: without the "1!" of a continuous future, or the month code and year of a future's contract. */
function tickerRoot(ticker: string, symbolType: string | undefined): string {
  const continuous = /^(.+?)\d+!$/.exec(ticker);
  if (continuous) return continuous[1]!;
  const contract = symbolType === 'futures' ? CONTRACT_SUFFIX.exec(ticker) : null;
  return contract ? contract[1]! : ticker;
}

/** A visible range value: the chart context's, else the time of bar `index` (NaN without bars). */
function visibleBarTime(value: number | undefined, index: number): number {
  collector().usesVisibleRange = true;
  if (value !== undefined) return value;
  const bar = ctxBars.bars[index];
  return bar ? barTime(bar) : NaN;
}

function chartTypeIs(type: ChartType): boolean {
  collector();
  return (chartCtx.chartType ?? 'standard') === type;
}

/** `[minmove, pricescale]` of the chart symbol: from the chart context, else from its mintick. */
function symbolScale(): [number, number] {
  collector();
  const { minmove, pricescale } = chartCtx;
  if (minmove !== undefined && pricescale !== undefined) return [minmove, pricescale];
  const [move, scale] = tickScale(symbolProperty('mintick'), pricescale);
  return [minmove ?? move, scale];
}

/**
 * The chart symbol: ticker, exchange, currency, tick size, session, fundamentals..., from the chart context (inside
 * `request.security`, the requested symbol's). A field the
 * symbol has none of is na ("" for a text); a field the host did not give throws.
 */
export const syminfo: SyminfoNamespace = {
  get mintick(): number {
    return symbolProperty('mintick');
  },
  get minmove(): number {
    return symbolScale()[0];
  },
  get pricescale(): number {
    return symbolScale()[1];
  },
  get pointvalue(): number {
    return symbolProperty('pointvalue');
  },
  get mincontract(): number {
    return symbolProperty('mincontract');
  },
  get timezone(): string {
    return exchangeTimezone();
  },
  get tickerid(): string {
    return chartTickerid();
  },
  get main_tickerid(): string {
    const id = chartTickerid();
    return chartCtx.mainTickerid ?? id;
  },
  get ticker(): string {
    const id = chartTickerid();
    return chartCtx.ticker ?? splitTickerid(id)[1];
  },
  get prefix(): string {
    const id = chartTickerid();
    return chartCtx.prefix === undefined ? splitTickerid(id)[0] : (chartCtx.prefix ?? '');
  },
  get session(): string {
    collector();
    return chartCtx.sessionType ?? 'regular';
  },
  get type(): string {
    return chartText('symbolType', 'syminfo.type');
  },
  get currency(): string {
    return chartText('currency', 'syminfo.currency');
  },
  get basecurrency(): string {
    return chartText('basecurrency', 'syminfo.basecurrency');
  },
  get root(): string {
    if (chartCtx.root !== undefined) return chartText('root', 'syminfo.root');
    return tickerRoot(syminfo.ticker, chartCtx.symbolType);
  },
  get description(): string {
    return chartText('description', 'syminfo.description');
  },
  get country(): string {
    return chartText('country', 'syminfo.country');
  },
  get current_contract(): string {
    return chartText('currentContract', 'syminfo.current_contract');
  },
  get expiration_date(): number {
    return symbolNumber('expirationDate', 'syminfo.expiration_date');
  },
  get sector(): string {
    return chartText('sector', 'syminfo.sector');
  },
  get industry(): string {
    return chartText('industry', 'syminfo.industry');
  },
  get isin(): string {
    return chartText('isin', 'syminfo.isin');
  },
  get volumetype(): string {
    return chartText('volumetype', 'syminfo.volumetype');
  },
  get employees(): number {
    return symbolNumber('employees', 'syminfo.employees');
  },
  get shareholders(): number {
    return symbolNumber('shareholders', 'syminfo.shareholders');
  },
  get shares_outstanding_total(): number {
    return symbolNumber('sharesOutstandingTotal', 'syminfo.shares_outstanding_total');
  },
  get shares_outstanding_float(): number {
    return symbolNumber('sharesOutstandingFloat', 'syminfo.shares_outstanding_float');
  },
  get recommendations_buy(): number {
    return analystNumber('recommendations', 'buy', 'syminfo.recommendations_buy');
  },
  get recommendations_buy_strong(): number {
    return analystNumber('recommendations', 'buy_strong', 'syminfo.recommendations_buy_strong');
  },
  get recommendations_hold(): number {
    return analystNumber('recommendations', 'hold', 'syminfo.recommendations_hold');
  },
  get recommendations_sell(): number {
    return analystNumber('recommendations', 'sell', 'syminfo.recommendations_sell');
  },
  get recommendations_sell_strong(): number {
    return analystNumber('recommendations', 'sell_strong', 'syminfo.recommendations_sell_strong');
  },
  get recommendations_total(): number {
    return analystNumber('recommendations', 'total', 'syminfo.recommendations_total');
  },
  get recommendations_date(): number {
    return analystNumber('recommendations', 'date', 'syminfo.recommendations_date');
  },
  get target_price_average(): number {
    return analystNumber('targetPrice', 'average', 'syminfo.target_price_average');
  },
  get target_price_high(): number {
    return analystNumber('targetPrice', 'high', 'syminfo.target_price_high');
  },
  get target_price_low(): number {
    return analystNumber('targetPrice', 'low', 'syminfo.target_price_low');
  },
  get target_price_median(): number {
    return analystNumber('targetPrice', 'median', 'syminfo.target_price_median');
  },
  get target_price_estimates(): number {
    return analystNumber('targetPrice', 'estimates', 'syminfo.target_price_estimates');
  },
  get target_price_date(): number {
    return analystNumber('targetPrice', 'date', 'syminfo.target_price_date');
  },
};

/** A calendar function: `(time, timezone?)` on a UNIX time or on a Series of times. */
interface CalendarFunction {
  /**
   * The calendar field (year, month, day, hour...) of a time.
   * @param time - A time in UNIX milliseconds.
   * @param timezone - Time zone to read the time in: "America/New_York", "UTC+2"... Default: the exchange's.
   * @returns The calendar field of that time.
   */
  (time: number, timezone?: string): number;
  /**
   * The calendar field (year, month, day, hour...) of each time of a Series, e.g. `year(time)`.
   * @param time - A Series of times in UNIX milliseconds, e.g. `time`.
   * @param timezone - Time zone to read the times in: "America/New_York", "UTC+2"... Default: the exchange's.
   * @returns Series of the calendar field of each time.
   */
  (time: Series, timezone?: string): Series;
}

function calendar(fn: (time: number, timezone: string) => number): CalendarFunction {
  return ((time: number | Series, timezone?: string) => {
    const tz = timezone ?? exchangeTimezone();
    return time instanceof Series ? Series.fromArray(ctxBars, time.toArray().map((t) => fn(t, tz))) : fn(time, tz);
  }) as CalendarFunction;
}

/**
 * The year of a time (2025...). Works on one time or on a Series of times (`year(time)` gives the value of each bar).
 * @example
 * ```js
 * const newYear = year(time).neq(year(time).offset(1));
 * bgcolor(color.when(newYear, color.new(color.blue, 80)));
 * ```
 */
export const year: CalendarFunction = calendar(timeCore.year);
/**
 * The month of a time, 1 (January) to 12. Works on one time or on a Series of times (`month(time)` gives the value of each bar).
 * @example
 * ```js
 * const january = month(time).eq(1);
 * bgcolor(color.when(january, color.new(color.teal, 85)));
 * ```
 */
export const month: CalendarFunction = calendar(timeCore.month);
/**
 * The week of the year of a time, 1 to 53. Works on one time or on a Series of times (`weekofyear(time)` gives the value of each bar).
 * @example
 * ```js
 * plot(weekofyear(time), "Week");
 * ```
 */
export const weekofyear: CalendarFunction = calendar(timeCore.weekofyear);
/**
 * The day of the month of a time, 1 to 31. Works on one time or on a Series of times (`dayofmonth(time)` gives the value of each bar).
 * @example
 * ```js
 * plot(dayofmonth(time, "UTC"), "Day of month");
 * ```
 */
export const dayofmonth: CalendarFunction = calendar(timeCore.dayofmonth);
/**
 * The day of the week of a time, 1 (Sunday) to 7 (Saturday), on one time or a Series of times; compare it with the
 * `dayofweek.monday`... constants.
 * @example
 * ```js
 * const monday = dayofweek(time).eq(dayofweek.monday);
 * bgcolor(color.when(monday, color.new(color.gray, 90)));
 * ```
 */
export const dayofweek: CalendarFunction & typeof scriptConstants.daysOfWeek = Object.assign(calendar(timeCore.dayofweek), scriptConstants.daysOfWeek);
/**
 * The hour of a time, 0 to 23. Works on one time or on a Series of times (`hour(time)` gives the value of each bar).
 * @example
 * ```js
 * const morning = hour(time).lt(12);
 * bgcolor(color.when(morning, color.new(color.orange, 90)));
 * ```
 */
export const hour: CalendarFunction = calendar(timeCore.hour);
/**
 * The minute of a time, 0 to 59. Works on one time or on a Series of times (`minute(time)` gives the value of each bar).
 * @example
 * ```js
 * plot(minute(time), "Minute");
 * ```
 */
export const minute: CalendarFunction = calendar(timeCore.minute);
/**
 * The second of a time, 0 to 59. Works on one time or on a Series of times (`second(time)` gives the value of each bar).
 * @example
 * ```js
 * plot(second(time), "Second");
 * ```
 */
export const second: CalendarFunction = calendar(timeCore.second);

/**
 * The UNIX time (milliseconds) of a date written as text.
 * @param dateString - A date such as "2024-03-15", "2024-03-15T09:30" or "15 Mar 2024 09:30 GMT+1"; without a time
 *   zone it is UTC.
 * @returns The time in UNIX milliseconds.
 * @example
 * ```js
 * const start = timestamp("2024-01-01");
 * bgcolor(color.when(time.gte(start), color.new(color.green, 92)));
 * ```
 */
export function timestamp(dateString: string): number;
/**
 * The UNIX time (milliseconds) of a date and time in a time zone.
 * @param timezone - Time zone: "America/New_York", "UTC+2"...
 * @param year - Year, e.g. 2024.
 * @param month - Month, 1 to 12.
 * @param day - Day of the month, 1 to 31.
 * @param hour - Hour, 0 to 23. Default: 0.
 * @param minute - Minute. Default: 0.
 * @param second - Second. Default: 0.
 * @returns The time in UNIX milliseconds.
 * @example
 * ```js
 * const open = timestamp("America/New_York", 2024, 3, 15, 9, 30);
 * ```
 */
export function timestamp(
  timezone: string,
  year: number,
  month: number,
  day: number,
  hour?: number,
  minute?: number,
  second?: number
): number;
/**
 * The UNIX time (milliseconds) of a date and time in the exchange's time zone.
 * @param year - Year, e.g. 2024.
 * @param month - Month, 1 to 12.
 * @param day - Day of the month, 1 to 31.
 * @param hour - Hour, 0 to 23. Default: 0.
 * @param minute - Minute. Default: 0.
 * @param second - Second. Default: 0.
 * @returns The time in UNIX milliseconds.
 * @example
 * ```js
 * const from = timestamp(2024, 1, 1);
 * plotshape(time.eq(from), "Start");
 * ```
 */
export function timestamp(year: number, month: number, day: number, hour?: number, minute?: number, second?: number): number;
export function timestamp(first: string | number, ...rest: Array<number | undefined>): number {
  if (typeof first === 'number') {
    const [m, d, h, mi, s] = rest as [number, number, number?, number?, number?];
    return timeCore.timestamp(exchangeTimezone(), first, m, d, h, mi, s);
  }
  if (rest.length === 0) return timeCore.timestamp(first);
  const [y, m, d, h, mi, s] = rest as [number, number, number, number?, number?, number?];
  return timeCore.timestamp(first, y, m, d, h, mi, s);
}

/**
 * Whether a time is inside a session (trading hours).
 * @param time - A time in UNIX milliseconds, e.g. `c.get(time)` in `eachBar()` (`c.time` is in the unit of the bars).
 * @param session - Session hours and days: "0930-1600", "0930-1600:23456" (Monday to Friday), "1800-0500" (overnight).
 * @param timezone - Time zone of the session hours. Default: the exchange's.
 * @returns true when the time is in the session.
 * @example
 * ```js
 * const regular = eachBar((c) => inSession(c.get(time), "0930-1600"));
 * bgcolor(color.when(regular, color.new(color.blue, 92)));
 * ```
 */
export function inSession(time: number, session: string, timezone?: string): boolean {
  return timeCore.inSession(time, session, timezone ?? exchangeTimezone());
}

/**
 * Text functions: `str.tostring` (a number as text), `str.format` (a pattern with values), `str.format_time` (a date),
 * search, replace, split, case... `str.format_time` and the dates of `str.format` use the exchange's time zone by
 * default.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.get(barstate.islast) === 1) log.info(str.format("Close {0} at {1}", c.get(close), str.format_time(c.get(time), "HH:mm")));
 * });
 * ```
 */
export const str: typeof strCore = strictNamespace('str', {
  ...strCore,
  // format.mintick uses the chart symbol's tick and price scale (syminfo.mintick, syminfo.pricescale)
  tostring: ((value: unknown, format?: string, mintick?: number, pricescale?: number) =>
    format === 'mintick' && mintick === undefined
      ? strCore.tostring(value as never, format, syminfo.mintick, pricescale ?? syminfo.pricescale)
      : strCore.tostring(value as never, format, mintick, pricescale)) as typeof strCore.tostring,
  // the exchange time zone by default; the documentation is the library function's
  format_time: ((time: number, format: string = "yyyy-MM-dd'T'HH:mm:ssZ", timezone?: string): string =>
    strCore.format_time(time, format, timezone ?? exchangeTimezone())) as typeof strCore.format_time,
  format: ((pattern: string, ...args: unknown[]): string => formatMessage(pattern, args, exchangeTimezone)) as typeof strCore.format,
});

// ── Session values (issue #100) ──────────────────────────────────────────────

/** Bar time in ms (PineScript `time`). */
function barTime(bar: Bar): number {
  return (bar.time as number) * (chartCtx.timeUnit === 'ms' ? 1 : 1000);
}

const toSpec = (s: SessionSpec | string): SessionSpec => (typeof s === 'string' ? { session: s } : s);

let sessionCache: { ctx: ChartContext; bars: SessionBars; regular: SessionBars } | null = null;

/** Session calendars of the run (loaded bars and regular hours), built from the chart context. */
function sessionBars(): { bars: SessionBars; regular: SessionBars } {
  const tz = exchangeTimezone();
  const tf = chartTimeframe().period;
  if (!chartCtx.session) {
    throw new Error('The session is not known: pass it as executeScript(body, bars, inputs, { session }).');
  }
  if (sessionCache?.ctx !== chartCtx) {
    const loaded = toSpec(chartCtx.session);
    const regular = chartCtx.regularSession ? toSpec(chartCtx.regularSession) : loaded;
    sessionCache = {
      ctx: chartCtx,
      bars: new SessionBars(new TradingCalendar(tz, loaded), tf),
      regular: new SessionBars(new TradingCalendar(tz, { holidays: loaded.holidays, ...regular }), tf),
    };
  }
  return sessionCache;
}

function perBar(fn: (t: number, i: number, times: number[]) => number): Series {
  const times = ctxBars.bars.map(barTime);
  return Series.fromArray(ctxBars, times.map((t, i) => fn(t, i, times)));
}

/** A Series that can also be called, like PineScript's `time` (variable) and `time(...)` (function). */
function callableSeries<F extends (...args: never[]) => Series>(series: Series, fn: F): Series & F {
  Object.setPrototypeOf(fn, Series.prototype);
  Object.assign(fn, series);
  return fn as Series & F;
}

/** `time(tf, session, timezone)` / `time_close(...)` periods of the run's chart (see session/context `sessionPeriods`). */
function chartSessionPeriods(timeframeString: string, session?: string, timezone?: string): SessionPeriods {
  const { bars } = sessionBars();
  return sessionPeriods(bars, { ...chartCtx, timezone: exchangeTimezone() }, timeframeString, session, timezone);
}

/**
 * The open time of the period of `tf` that holds each bar, in UNIX milliseconds; na on bars outside `session`.
 * @param tf - Timeframe of the periods: "D", "W", "60"... Default: the chart's.
 * @param session - Session hours, e.g. "0930-1600"; bars outside it give na. Default: the symbol's.
 * @param timezone - Time zone of the session hours. Default: the exchange's.
 * @returns Series of period open times.
 */
function timeFunction(tf?: string, session?: string, timezone?: string): Series {
  collector();
  const { open } = chartSessionPeriods(tf || chartTimeframe().period, session, timezone);
  return perBar((t) => open(t));
}

/**
 * The close time of the period of `tf` that holds each bar, in UNIX milliseconds; na on bars outside `session`.
 * @param tf - Timeframe of the periods: "D", "W", "60"... Default: the chart's.
 * @param session - Session hours, e.g. "0930-1600"; bars outside it give na. Default: the symbol's.
 * @param timezone - Time zone of the session hours. Default: the exchange's.
 * @returns Series of period close times.
 */
function timeCloseFunction(tf?: string, session?: string, timezone?: string): Series {
  collector();
  const { close } = chartSessionPeriods(tf || chartTimeframe().period, session, timezone);
  return perBar((t) => close(t));
}

/** Current time of the run in ms, see `ChartContext.now`. */
let runNow = NaN;

/** The current time in ms, the same on every bar of a run (`ChartContext.now`). */
export const timenow = new Series(ctxBars, () => {
  incremental.nonIncremental('timenow');
  return runNow;
});

/**
 * The open time of each bar, in UNIX milliseconds (a Series). Called as `time(tf?, session?, timezone?)`: the open
 * time of the `tf` period that holds the bar, na outside `session`.
 * @example
 * ```js
 * const newDay = time("D").neq(time("D").offset(1));
 * bgcolor(color.when(newDay, color.new(color.gray, 85)));
 * ```
 */
export const time = callableSeries(new Series(ctxBars, (b) => barTime(b)), timeFunction);

/**
 * The close time of each bar, in UNIX milliseconds (a Series). Called as `time_close(tf?, session?, timezone?)`: the
 * close time of the `tf` period that holds the bar, na outside `session`.
 * @example
 * ```js
 * plot(time_close.sub(time).div(60000), "Bar minutes");
 * ```
 */
export const time_close = callableSeries(
  new Series(ctxBars, (_b, i) => sessionBars().bars.closeOf(barTime(ctxBars.bars[i]!), chartTimeframe().period)),
  timeCloseFunction
);

/** 00:00 UTC of the trading day of each bar, in ms. */
export const time_tradingday = new Series(ctxBars, (b) => sessionBars().bars.tradingDayTime(barTime(b)));

function changeOf(tf: string, firstBar = false): Series {
  const { bars } = sessionBars();
  // a bar without a period (after an early close) is no change, and neither is the bar after it
  const changed = (a: number, b: number): boolean => !Number.isNaN(a) && !Number.isNaN(b) && a !== b;
  return perBar((t, i, times) => ((i > 0 ? changed(bars.timeOf(t, tf), bars.timeOf(times[i - 1]!, tf)) : firstBar) ? 1 : 0));
}

/**
 * Default anchor of `ta.vwap` (#173, #178): the first bar and each bar whose trading day differs from the last bar
 * that has one. Bars after an early close have no day: the first of them continues the day before it, each further
 * one starts a new sum, and the next day starts on its first bar (where `timeframe.change("D")` is false). On
 * D / W / M charts every bar.
 */
function vwapAnchor(): Series {
  if (chartTimeframe().isdwm) return barFlag(() => true);
  const { bars } = sessionBars();
  let last = NaN;
  let previous = NaN;
  return perBar((t, i) => {
    const day = bars.timeOf(t, '1D');
    const isNew = i === 0 || (Number.isNaN(day) ? Number.isNaN(previous) : day !== last);
    if (!Number.isNaN(day)) last = day;
    previous = day;
    return isNew ? 1 : 0;
  });
}

function flag(key: keyof SessionFlags): Series {
  return keptFlag(`session.${key}`, () => {
    const { bars, regular } = sessionBars();
    const values = sessionFlags(ctxBars.bars.map(barTime), bars, regular)[key];
    return Series.fromArray(ctxBars, values.map((v) => (v ? 1 : 0)));
  });
}

/**
 * The flag series made on the bars of the run, by name: a script reads `barstate.islast` or `session.ismarket` on
 * every bar of its loop (`c.get(barstate.islast)`), and making the series again on each read made the run's time grow
 * with the square of its bars (a year of 1-minute bars did not finish). A series is made again when the bars or what
 * the flags read from the chart change.
 */
const keptFlags = new Map<string, { stamp: string; series: Series }>();
function keptFlag(name: string, make: () => Series): Series {
  const stamp = [
    ctxBars.version,
    ctxBars.bars.length,
    chartCtx.realtime,
    chartCtx.lastBarConfirmed,
    chartCtx.lastBarNew,
    intrabarRun ? intrabarRun.lastBarIndex : '',
  ].join('|');
  const kept = keptFlags.get(name);
  if (kept && kept.stamp === stamp) return kept.series;
  const series = make();
  keptFlags.set(name, { stamp, series });
  return series;
}

/** A 1 / 0 Series from a per-bar test on the bar index and the number of bars. */
function barFlag(test: (i: number, n: number) => boolean): Series {
  const n = ctxBars.bars.length;
  return Series.fromArray(ctxBars, Array.from({ length: n }, (_, i) => (test(i, n) ? 1 : 0)));
}

/**
 * An intrabar run reads the flag on the same bars as the run before, with at most one bar more, and the flags only
 * differ on their last bars: the values are kept between runs (the series only reads them).
 */
const FLAG_TAIL = 3;
const flagValues = new Map<string, number[]>();
function namedFlag(name: string, test: (i: number, n: number) => boolean): Series {
  return keptFlag(`barstate.${name}`, () => flagSeries(name, test));
}
function flagSeries(name: string, test: (i: number, n: number) => boolean): Series {
  if (!intrabarRun) return barFlag(test);
  const n = ctxBars.bars.length;
  let values = flagValues.get(name);
  if (!values || values.length > n) {
    values = Array.from({ length: n }, (_, i) => (test(i, n) ? 1 : 0));
    flagValues.set(name, values);
  } else {
    const from = Math.max(0, Math.min(values.length, n) - FLAG_TAIL);
    values.length = n;
    for (let i = from; i < n; i++) values[i] = test(i, n) ? 1 : 0;
  }
  return Series.fromArray(ctxBars, values);
}

/** Number of bars of the chart: an intrabar run ends before the chart's last bar. */
const chartBarCount = (n: number): number => (intrabarRun ? intrabarRun.lastBarIndex + 1 : n);

const lastRealtime = (i: number, n: number): boolean => i === n - 1 && chartCtx.realtime === true;

/**
 * The state of each bar (1 / 0 per bar): first, last, confirmed, realtime... All bars but the last are confirmed history bars. The last bar is
 * confirmed only when the host says so (`ChartContext.lastBarConfirmed`, e.g. the closing update of a realtime
 * bar), and is a realtime bar only when it receives live updates (`ChartContext.realtime`); without live updates
 * it is a history bar.
 * `islastconfirmedhistory` is the last bar when it is confirmed and not realtime, else the bar before it.
 */
export const barstate: BarstateNamespace = {
  get isfirst(): Series { return namedFlag('isfirst', (i) => i === 0); },
  get islast(): Series { return namedFlag('islast', (i, n) => i === chartBarCount(n) - 1); },
  get isconfirmed(): Series { return namedFlag('isconfirmed', (i, n) => i < n - 1 || chartCtx.lastBarConfirmed === true); },
  get isrealtime(): Series { return namedFlag('isrealtime', lastRealtime); },
  get ishistory(): Series { return namedFlag('ishistory', (i, n) => !lastRealtime(i, n)); },
  get isnew(): Series { return namedFlag('isnew', (i, n) => !lastRealtime(i, n) || chartCtx.lastBarNew !== false); },
  get islastconfirmedhistory(): Series {
    return namedFlag('islastconfirmedhistory', (i, n) => {
      // moves to the next bar with each new bar: not kept by an incremental run (#196), but the same in the intrabar
      // runs of a backtest (#206)
      if (!intrabarRun) incremental.nonIncremental('barstate.islastconfirmedhistory');
      const lastConfirmed = chartCtx.lastBarConfirmed === true && chartCtx.realtime !== true;
      const count = chartBarCount(n);
      return i === (lastConfirmed ? count - 1 : count - 2);
    });
  },
};

/**
 * Trading session flags of each bar (1 / 0 per bar): first and last bar of the session, market, pre-market and
 * post-market hours; and the session types `session.regular` / `session.extended`.
 * First and last bars are per session period; market / pre / post market use the regular hours.
 */
export const session: SessionNamespace = {
  regular: 'regular',
  extended: 'extended',
  get isfirstbar(): Series { return flag('isfirstbar'); },
  get islastbar(): Series { return flag('islastbar'); },
  get ismarket(): Series { return flag('ismarket'); },
  get ispremarket(): Series { return flag('ispremarket'); },
  get ispostmarket(): Series { return flag('ispostmarket'); },
  get isfirstbar_regular(): Series { return flag('isfirstbar_regular'); },
  get islastbar_regular(): Series { return flag('islastbar_regular'); },
};

// ── request.security (issue #101) ─────────────────────────────────────────────

/** Options of `request.security`: gaps (`barmerge.gaps_on` / `gaps_off`) and lookahead (`barmerge.lookahead_on` / `lookahead_off`). */
export const barmerge: BarmergeNamespace = {
  gaps_on: 'gaps_on',
  gaps_off: 'gaps_off',
  lookahead_on: 'lookahead_on',
  lookahead_off: 'lookahead_off',
} as const;

const HEIKIN_ASHI = 'heikinashi:';

/** Symbol ids for `request.security`: `ticker.heikinashi(symbol)` asks for Heikin Ashi bars, `ticker.standard(symbol)` for the standard ones. */
export const ticker: TickerNamespace = {
  heikinashi(symbol: string): string {
    return HEIKIN_ASHI + symbol;
  },
  standard(symbol: string): string {
    return symbol.startsWith(HEIKIN_ASHI) ? symbol.slice(HEIKIN_ASHI.length) : symbol;
  },
};

/** What an expression of `request.security` may return. */
export type SecurityValue = Series | number | boolean | Array<Series | number | boolean>;

function valuesOf(value: Series | number | boolean, length: number): number[] {
  if (!(value instanceof Series)) return new Array<number>(length).fill(Number(value));
  if (value.bars !== ctxBars.bars) {
    throw new Error(
      'request.security(): the expression returned a series computed on the chart bars. ' +
        'Compute the series inside the expression, e.g. () => ta.ema(close, 10).'
    );
  }
  return value.toArray().slice();
}

/**
 * PineScript `request.security` on a timeframe equal to or higher than the chart's. For the chart symbol
 * (`syminfo.tickerid`, `""`, `ticker.heikinashi(...)`, `ticker.standard(...)`) the higher-timeframe bars are built by
 * grouping the chart bars; another symbol's bars come from `ChartContext.bars` (#179) and are merged on the chart bars
 * by close time (lookahead off) or by open time / trading day (lookahead on), see `securityOther`. `expression` runs
 * on those bars (its `ta.*` calls, tuples, `timeframe.*` and `syminfo.*` see them). A lower timeframe throws.
 *
 * A symbol that does not exist (bars []) stops the script with "Invalid symbol: X", or gives na with
 * `ignore_invalid_symbol`.
 *
 * PineScript rules: lookahead off shows a period's value from the
 * bar that completes it; lookahead on from its first bar; gaps on keeps only the bar where the value appears.
 * Built bars can differ from the exchange's bars (official open / close, volume).
 */
function security<T extends SecurityValue>(
  symbol: string,
  timeframe: string,
  expression: () => T,
  gaps: string = barmerge.gaps_off,
  lookahead: string = barmerge.lookahead_off,
  ignore_invalid_symbol: boolean = false
): T extends unknown[] ? Series[] : Series {
  collector();
  // other bars merged on the chart bars: not resumed by an incremental run (#196)
  incremental.nonIncremental('request.security');
  const heikin = symbol.startsWith(HEIKIN_ASHI);
  const base = heikin ? symbol.slice(HEIKIN_ASHI.length) : symbol;
  const chart = chartTimeframe();
  const tf = timeframeCore.info(timeframe || chart.period).period;
  if (base !== '' && base !== chartCtx.tickerid) {
    return externalSecurity(base, heikin, tf, expression, gaps, lookahead, ignore_invalid_symbol, false);
  }
  const ticks = timeframeCore.info(tf).isticks && tf !== chart.period;
  if (ticks || timeframeCore.in_seconds(tf) < timeframeCore.in_seconds(chart.period)) {
    // a lower timeframe of the chart symbol, or its ticks: its bars come from ChartContext.bars (#181, #214)
    return externalSecurity(chartCtx.tickerid ?? '', heikin, tf, expression, gaps, lookahead, ignore_invalid_symbol, true);
  }

  const chartBars = ctxBars.bars;
  const times = chartBars.map(barTime);
  let htf: Bar[];
  let group: number[];
  let latest: number[];
  if (tf === chart.period) {
    htf = chartBars;
    group = chartBars.map((_, i) => i);
    latest = group;
  } else {
    const { bars: loaded, regular } = sessionBars();
    // D / W / M periods follow the regular hours; intraday periods the loaded session
    const calendar = timeframeCore.info(tf).isdwm ? regular : loaded;
    const starts = times.map((t) => calendar.timeOf(t, tf));
    const dayPeriods = times.map((t, i) => {
      const at = loaded.locateBar(t);
      const periods = at ? calendar.calendar.periods(at.date) : [];
      return periods.length ? calendar.timeOf(periods[0]![0], tf) : starts[i]!;
    });
    const tfInfo = timeframeCore.info(tf);
    strayPeriods(starts, dayPeriods, times, loaded, tfInfo.isdwm ? null : timeframeCore.in_seconds(tf) * 1000);
    const reaches = times.map((t) => loaded.closeOf(t, chart.period) >= calendar.periodEnd(t, tf));
    ({ group, latest } = periodsOf(starts, dayPeriods, reaches));
    const unit = chartCtx.timeUnit === 'ms' ? 1 : 1000;
    // a higher-timeframe bar ends at the bar that completes it (no value from after the completion)
    const after = afterCompletion(group, latest);
    const kept = (_: unknown, i: number): boolean => !after[i];
    htf = resample(chartBars.filter(kept), starts.map((s) => s / unit).filter(kept)).bars;
  }
  if (heikin) htf = heikinAshi(htf);

  const savedCtx = chartCtx;
  let result: T;
  let values: number[][];
  ctxBars.setAll(htf);
  chartCtx = { ...chartCtx, timeframe: tf, mainTimeframe: chartCtx.mainTimeframe ?? chartCtx.timeframe };
  try {
    result = expression();
    const parts = Array.isArray(result) ? result : [result];
    values = parts.map((p) => valuesOf(p, htf.length));
  } finally {
    ctxBars.setAll(chartBars);
    chartCtx = savedCtx;
  }
  const mapped = values.map((v) =>
    Series.fromArray(ctxBars, mapToChart(v, group, latest, lookahead === barmerge.lookahead_on, gaps === barmerge.gaps_on))
  );
  return (Array.isArray(result) ? mapped : mapped[0]) as T extends unknown[] ? Series[] : Series;
}

/** Bars of a symbol on a timeframe from `ChartContext.bars`, with its calendar and the values of `expression` on them. */
interface ExternalRun<T> {
  bars: Bar[];
  info: SymbolInfo;
  result: T;
  values: number[][];
}

/**
 * Runs `expression` on the bars of `symbol` / `tf` given by `ChartContext.bars` (#179, #181). Bars not given: the
 * request is recorded for the {@link MissingSymbolDataError} and the expression runs on no bar. `own`: the chart
 * symbol, whose calendar defaults to the chart's.
 */
function runExternal<T extends SecurityValue>(
  symbol: string,
  heikin: boolean,
  tf: string,
  expression: () => T,
  ignoreInvalid: boolean,
  own: boolean
): ExternalRun<T> {
  let bars = chartCtx.bars?.(symbol, tf);
  if (bars === undefined && !missingSymbols.some((r) => r.symbol === symbol && r.timeframe === tf)) {
    missingSymbols.push({ symbol, timeframe: tf });
  }
  if (bars !== undefined && bars.length === 0 && !ignoreInvalid) throw new Error(`Invalid symbol: ${symbol}`);
  bars ??= [];
  if (heikin) bars = heikinAshi(bars);
  const given = chartCtx.symbolInfo?.(symbol);
  const info: SymbolInfo = own ? { ...chartCtx, ...given } : (given ?? {});
  const chartBars = ctxBars.bars;
  const savedCtx = chartCtx;
  let result: T;
  let values: number[][];
  ctxBars.setAll(bars);
  // the expression sees that symbol: its ticker, timeframe, calendar and properties (the chart's own symbol stays the
  // main one)
  const seen: ChartContext = {
    ...chartCtx,
    tickerid: symbol,
    timeframe: tf,
    mainTickerid: chartCtx.mainTickerid ?? chartCtx.tickerid,
    mainTimeframe: chartCtx.mainTimeframe ?? chartCtx.timeframe,
  };
  for (const key of SYMBOL_INFO_KEYS) (seen as Record<string, unknown>)[key] = info[key];
  chartCtx = seen;
  try {
    result = expression();
    const parts = Array.isArray(result) ? result : [result];
    values = parts.map((p) => valuesOf(p, bars!.length));
  } finally {
    ctxBars.setAll(chartBars);
    chartCtx = savedCtx;
  }
  return { bars, info, result, values };
}

/** The chart for the merge functions of `security/other`. */
function mergeChart(): OtherSymbolChart {
  return {
    timeframe: chartTimeframe().period,
    timezone: chartCtx.timezone,
    session: chartCtx.session,
    timeUnit: chartCtx.timeUnit,
    // the realtime rule applies to a last bar that receives live updates
    lastBarConfirmed: chartCtx.realtime !== true,
  };
}

/**
 * `request.security` of another symbol (#179), or of the chart symbol on a lower timeframe (#181): its bars from
 * `ChartContext.bars`, merged by `securityOther`.
 */
function externalSecurity<T extends SecurityValue>(
  symbol: string,
  heikin: boolean,
  tf: string,
  expression: () => T,
  gaps: string,
  lookahead: string,
  ignoreInvalid: boolean,
  own: boolean
): T extends unknown[] ? Series[] : Series {
  const { bars, info, result, values } = runExternal(symbol, heikin, tf, expression, ignoreInvalid, own);
  const index = securityOther(ctxBars.bars, bars, tf, mergeChart(), {
    gaps: gaps === barmerge.gaps_on,
    lookahead: lookahead === barmerge.lookahead_on,
    other: info,
  });
  const mapped = values.map((v) => Series.fromArray(ctxBars, index.map((j) => (j < 0 ? NaN : (v[j] ?? NaN)))));
  return (Array.isArray(result) ? mapped : mapped[0]) as T extends unknown[] ? Series[] : Series;
}

/**
 * PineScript `request.security_lower_tf(symbol, timeframe, expression, ignore_invalid_symbol)` (#181): for each
 * chart bar, the array of the values of `expression` on the bars of the lower timeframe that the chart bar contains
 * (those whose close is after the open of the chart bar and at or before its close; empty when there are none).
 * The bars come from `ChartContext.bars`, for the chart symbol (`""`, `syminfo.tickerid`) as for another symbol.
 * Returns one array per chart bar (oldest first), or one such list per tuple part.
 * @throws Error when `timeframe` is higher than the chart timeframe
 */
function security_lower_tf<T extends SecurityValue>(
  symbol: string,
  timeframe: string,
  expression: () => T,
  ignore_invalid_symbol: boolean = false
): T extends unknown[] ? number[][][] : number[][] {
  collector();
  incremental.nonIncremental('request.security_lower_tf');
  const heikin = symbol.startsWith(HEIKIN_ASHI);
  const base = heikin ? symbol.slice(HEIKIN_ASHI.length) : symbol;
  const chart = chartTimeframe();
  const tf = timeframeCore.info(timeframe || chart.period).period;
  if (timeframeCore.in_seconds(tf) > timeframeCore.in_seconds(chart.period)) {
    throw new Error(`request.security_lower_tf: timeframe "${tf}" is higher than the chart timeframe "${chart.period}".`);
  }
  const own = base === '' || base === chartCtx.tickerid;
  const ticker = own ? (chartCtx.tickerid ?? '') : base;
  const { bars, info, result, values } = runExternal(ticker, heikin, tf, expression, ignore_invalid_symbol, own);
  const ranges = securityLowerTf(ctxBars.bars, bars, tf, mergeChart(), { other: info });
  const mapped = values.map((v) => ranges.map(([from, to]) => v.slice(from, to)));
  return (Array.isArray(result) ? mapped : mapped[0]) as T extends unknown[] ? number[][][] : number[][];
}

/**
 * PineScript `request.seed(source, symbol, expression, ignore_invalid_symbol)` (#205): `expression` on a seed data
 * series, on the chart timeframe. The series is the symbol `ChartContext.seedSymbol(source, symbol)` (default
 * `"<SOURCE>:<SYMBOL>"` upper-cased), read as `request.security(<that symbol>, "", expression)`.
 */
function seed<T extends SecurityValue>(
  source: string,
  symbol: string,
  expression: () => T,
  ignore_invalid_symbol: boolean = false
): T extends unknown[] ? Series[] : Series {
  const ticker = chartCtx.seedSymbol?.(source, symbol) ?? `${source.toUpperCase()}:${symbol.toUpperCase()}`;
  return security(ticker, '', expression, barmerge.gaps_off, barmerge.lookahead_off, ignore_invalid_symbol);
}

/** PineScript `request.*`: `security` (issue #101, other symbols #179, lower timeframes #181), `security_lower_tf` and `seed` (#205). */
/** PineScript parameters of `request.security` / `request.security_lower_tf`, in their positional order. */
const SECURITY_PARAMETERS = ['symbol', 'timeframe', 'expression', 'gaps', 'lookahead', 'ignore_invalid_symbol', 'currency', 'calc_bars_count'] as const;
const SECURITY_LOWER_TF_PARAMETERS = ['symbol', 'timeframe', 'expression', 'ignore_invalid_symbol', 'currency', 'ignore_invalid_timeframe', 'calc_bars_count'] as const;
const SEED_PARAMETERS = ['source', 'symbol', 'expression', 'ignore_invalid_symbol', 'calc_bars_count'] as const;

/** Named arguments of `request.security` (PineScript names). */
export interface SecurityArgs<T extends SecurityValue = SecurityValue> {
  symbol?: string;
  timeframe?: string;
  expression?: () => T;
  gaps?: string;
  lookahead?: string;
  ignore_invalid_symbol?: boolean;
  currency?: string;
  calc_bars_count?: number;
}

/** Named arguments of `request.security_lower_tf` (PineScript names). */
export interface SecurityLowerTfArgs<T extends SecurityValue = SecurityValue> {
  symbol?: string;
  timeframe?: string;
  expression?: () => T;
  ignore_invalid_symbol?: boolean;
  currency?: string;
  ignore_invalid_timeframe?: boolean;
  calc_bars_count?: number;
}

/** `currency` and `calc_bars_count` change the values in PineScript: they throw instead of being ignored. */
function unsupportedSecurityArgs(name: string, currency: unknown, calcBarsCount: unknown): void {
  if (currency !== undefined && currency !== '' && currency !== 'NONE') {
    throw new Error(`${name}(): the currency argument (conversion of the values) is not supported.`);
  }
  if (calcBarsCount !== undefined) throw new Error(`${name}(): the calc_bars_count argument is not supported.`);
}

/** `request.security` with PineScript's named arguments: `request.security(sym, "D", () => close, { lookahead: barmerge.lookahead_on })`. */
function securityCall<T extends SecurityValue>(
  ...args:
    | [symbol: string, timeframe: string, expression: () => T, gaps?: string, lookahead?: string, ignore_invalid_symbol?: boolean]
    | [symbol: string, timeframe: string, expression: () => T, args: SecurityArgs<T>]
    | [args: SecurityArgs<T> & { symbol: string; timeframe: string; expression: () => T }]
): T extends unknown[] ? Series[] : Series {
  const a = namedArguments('request.security', SECURITY_PARAMETERS, args);
  unsupportedSecurityArgs('request.security', a[6], a[7]);
  return security(a[0] as string, a[1] as string, a[2] as () => T, a[3] as string | undefined, a[4] as string | undefined, a[5] as boolean | undefined);
}

/** `request.security_lower_tf` with PineScript's named arguments. */
function securityLowerTfCall<T extends SecurityValue>(
  ...args:
    | [symbol: string, timeframe: string, expression: () => T, ignore_invalid_symbol?: boolean]
    | [symbol: string, timeframe: string, expression: () => T, args: SecurityLowerTfArgs<T>]
    | [args: SecurityLowerTfArgs<T> & { symbol: string; timeframe: string; expression: () => T }]
): T extends unknown[] ? number[][][] : number[][] {
  const a = namedArguments('request.security_lower_tf', SECURITY_LOWER_TF_PARAMETERS, args);
  unsupportedSecurityArgs('request.security_lower_tf', a[4], a[6]);
  if (a[5] !== undefined && a[5] !== false) throw new Error('request.security_lower_tf(): the ignore_invalid_timeframe argument is not supported.');
  return security_lower_tf(a[0] as string, a[1] as string, a[2] as () => T, a[3] as boolean | undefined);
}

/** Named arguments of `request.seed` (PineScript names). */
export interface SeedArgs<T extends SecurityValue = SecurityValue> {
  source?: string;
  symbol?: string;
  expression?: () => T;
  ignore_invalid_symbol?: boolean;
  calc_bars_count?: number;
}

/** `request.seed` with PineScript's named arguments. */
function seedCall<T extends SecurityValue>(
  ...args:
    | [source: string, symbol: string, expression: () => T, ignore_invalid_symbol?: boolean]
    | [source: string, symbol: string, expression: () => T, args: SeedArgs<T>]
    | [args: SeedArgs<T> & { source: string; symbol: string; expression: () => T }]
): T extends unknown[] ? Series[] : Series {
  const a = namedArguments('request.seed', SEED_PARAMETERS, args);
  unsupportedSecurityArgs('request.seed', undefined, a[4]);
  return seed(a[0] as string, a[1] as string, a[2] as () => T, a[3] as boolean | undefined);
}

// ── request.dividends / request.splits / request.earnings (#211) ─────────────

/** The events of `ticker` ("" or the chart's: the chart symbol); {} while the host has not given them (the run ends with
 *  a MissingSymbolDataError). */
function symbolEvents(ticker: string): SymbolEvents {
  collector();
  const symbol = ticker === '' ? chartTickerid() : ticker;
  const events = chartCtx.events?.(symbol);
  if (events === undefined) {
    if (!missingSymbols.some((r) => r.events && r.symbol === symbol)) missingSymbols.push({ symbol, timeframe: '', events: true });
    return {};
  }
  return events;
}

/** One value of each event; throws when no event has it (the host does not have it), na where one has none. */
function eventField<E extends object>(list: E[], field: keyof E, name: string, ticker: string): number[] {
  if (list.length && list.every((e) => e[field] === undefined)) {
    throw new Error(`${name}: the ${String(field)} values of ${ticker || 'the chart symbol'} are not known.`);
  }
  return list.map((e) => {
    const v = e[field] as unknown;
    return typeof v === 'number' ? v : NaN;
  });
}

/** A Series of event values on the chart bars, placed by PineScript's rules (see `security/events`). */
function eventSeries(times: number[], values: number[], gaps: string | undefined, lookahead: string | undefined): Series {
  incremental.nonIncremental('request.dividends / splits / earnings');
  const opens = ctxBars.bars.map(barTime);
  const tf = chartTimeframe().period;
  const span = timeframeCore.info(tf).isticks ? 0 : timeframeCore.in_seconds(tf) * 1000;
  const { bars } = sessionBars();
  // a bar without a session period closes where the next one opens
  const closes = opens.map((t, i) => {
    const c = bars.closeOf(t, tf);
    return Number.isFinite(c) ? c : (opens[i + 1] ?? t + span);
  });
  const order = times.map((_, i) => i).sort((a, b) => times[a]! - times[b]!);
  const events = order.map((i) => ({ time: times[i]!, value: values[i]! }));
  return Series.fromArray(
    ctxBars,
    eventsOnBars(opens, closes, tf, events, { gaps: gaps === barmerge.gaps_on, lookahead: lookahead === barmerge.lookahead_on })
  );
}

/** Dividends: the fields of `request.dividends` (`dividends.gross`, `dividends.net`) and the next announced dividend of the chart symbol. */
export const dividends: DividendsNamespace = {
  net: 'net',
  gross: 'gross',
  /** Amount of the next dividend (net), na when none is announced */
  get future_amount(): number {
    return nextDividend()?.net ?? NaN;
  },
  /** Ex-date of the next dividend (ms) */
  get future_ex_date(): number {
    return nextDividend()?.time ?? NaN;
  },
  /** Payment date of the next dividend (ms) */
  get future_pay_date(): number {
    return nextDividend()?.payDate ?? NaN;
  },
} as const;

/** Stock splits: the fields of `request.splits` (`splits.numerator`, `splits.denominator`). */
export const splits: SplitsNamespace = { numerator: 'numerator', denominator: 'denominator' } as const;

/** Earnings: the fields of `request.earnings` (`earnings.actual`, `earnings.estimate`...) and the next earnings release of the chart symbol. */
export const earnings: EarningsNamespace = {
  actual: 'actual',
  estimate: 'estimate',
  standardized: 'standardized',
  /** Estimated earnings per share of the next release */
  get future_eps(): number {
    return nextEarnings()?.estimate ?? NaN;
  },
  /** Estimated revenue of the next release */
  get future_revenue(): number {
    return nextEarnings()?.revenueEstimate ?? NaN;
  },
  /** Time of the next release (ms) */
  get future_time(): number {
    return nextEarnings()?.time ?? NaN;
  },
  /** End of the fiscal period of the next release (ms) */
  get future_period_end_time(): number {
    return nextEarnings()?.periodEnd ?? NaN;
  },
} as const;

/** The first event after the current time of the run in the chart symbol's list, when the host gives the announced ones. */
function nextEvent<K extends 'dividends' | 'earnings'>(kind: K): NonNullable<SymbolEvents[K]>[number] | undefined {
  const events = symbolEvents('');
  if (!Object.keys(events).length) return undefined;
  if (!events.future?.[kind]) throw new Error(`${kind}.future_*: the announced ${kind} of ${chartTickerid()} are not known.`);
  return (events[kind] as Array<{ time: number }> | undefined)?.find((e) => e.time > runNow) as NonNullable<SymbolEvents[K]>[number] | undefined;
}
const nextDividend = (): DividendEvent | undefined => nextEvent('dividends');
const nextEarnings = (): EarningsEvent | undefined => nextEvent('earnings');

const DIVIDENDS_PARAMETERS = ['ticker', 'field', 'gaps', 'lookahead', 'ignore_invalid_symbol', 'currency'] as const;
const SPLITS_PARAMETERS = ['ticker', 'field', 'gaps', 'lookahead', 'ignore_invalid_symbol'] as const;

/** Named arguments of `request.dividends` / `request.earnings` (`request.splits` has no `currency`). */
export interface EventRequestArgs {
  ticker?: string;
  field?: string;
  gaps?: string;
  lookahead?: string;
  ignore_invalid_symbol?: boolean;
  currency?: string;
}

type EventRequestCall =
  | [ticker: string, field?: string, gaps?: string, lookahead?: string, ignore_invalid_symbol?: boolean, currency?: string]
  | [ticker: string, field: string, args: EventRequestArgs]
  | [ticker: string, args: EventRequestArgs]
  | [args: EventRequestArgs & { ticker: string }];

/**
 * PineScript `request.dividends(ticker, field, gaps, lookahead, ignore_invalid_symbol, currency)`: the dividend per
 * share (`dividends.net`, default, or `dividends.gross`) as declared, from the bar after its ex-date's day (see
 * `security/events`). na before the first dividend. The events come from `ChartContext.events`.
 */
function dividendsCall(...args: EventRequestCall): Series {
  const a = namedArguments('request.dividends', DIVIDENDS_PARAMETERS, args);
  unsupportedSecurityArgs('request.dividends', a[5], undefined);
  const ticker = (a[0] as string | undefined) ?? '';
  const field = (a[1] as string | undefined) ?? dividends.net;
  if (field !== dividends.net && field !== dividends.gross) throw new Error(`request.dividends(): unknown field "${field}": dividends.net or dividends.gross.`);
  const list = symbolEvents(ticker).dividends ?? [];
  const values = field === dividends.gross ? list.map((d) => d.gross ?? d.net) : eventField(list, 'net', 'request.dividends', ticker);
  return eventSeries(list.map((d) => d.time), values, a[2] as string | undefined, a[3] as string | undefined);
}

/**
 * PineScript `request.splits(ticker, field, gaps, lookahead, ignore_invalid_symbol)`: the numerator
 * (`splits.numerator`) or the denominator (`splits.denominator`) of the last split, from the bar after its day.
 */
function splitsCall(...args: EventRequestCall): Series {
  const a = namedArguments('request.splits', SPLITS_PARAMETERS, args);
  const ticker = (a[0] as string | undefined) ?? '';
  const field = a[1] as string | undefined;
  if (field !== splits.numerator && field !== splits.denominator) {
    throw new Error('request.splits(): the field is splits.numerator or splits.denominator.');
  }
  const list = symbolEvents(ticker).splits ?? [];
  return eventSeries(list.map((s) => s.time), eventField(list, field, 'request.splits', ticker), a[2] as string | undefined, a[3] as string | undefined);
}

/**
 * PineScript `request.earnings(ticker, field, gaps, lookahead, ignore_invalid_symbol, currency)`: earnings per share of
 * the last release (`earnings.actual`, default, `earnings.estimate` or `earnings.standardized`), from the bar after the
 * period of the chart timeframe it was published in (the next day on a daily chart).
 */
function earningsCall(...args: EventRequestCall): Series {
  const a = namedArguments('request.earnings', DIVIDENDS_PARAMETERS, args);
  unsupportedSecurityArgs('request.earnings', a[5], undefined);
  const ticker = (a[0] as string | undefined) ?? '';
  const field = (a[1] as string | undefined) ?? earnings.actual;
  if (field !== earnings.actual && field !== earnings.estimate && field !== earnings.standardized) {
    throw new Error(`request.earnings(): unknown field "${field}": earnings.actual, earnings.estimate or earnings.standardized.`);
  }
  // announced releases still to come have no values yet
  const list = (symbolEvents(ticker).earnings ?? []).filter((e) => e.time <= runNow);
  return eventSeries(list.map((e) => e.time), eventField(list, field, 'request.earnings', ticker), a[2] as string | undefined, a[3] as string | undefined);
}

const requestMembers = strictNamespace('request', {
  security: securityCall,
  security_lower_tf: securityLowerTfCall,
  seed: seedCall,
  dividends: dividendsCall,
  splits: splitsCall,
  earnings: earningsCall,
});
/**
 * Data from other symbols, timeframes and sources: `request.security` (another symbol or timeframe),
 * `request.security_lower_tf` (the lower-timeframe bars inside each bar), `request.seed` (a separately published data series),
 * dividends, splits and earnings. Call it before any `eachBar()` loop.
 * @example
 * ```js
 * const dailyClose = request.security("", "D", () => close);
 * plot(dailyClose, "Daily close");
 * ```
 */
export const request: RequestNamespace = requestMembers;
sameKeys<typeof requestMembers, RequestNamespace>(true);

// ── Drawing objects ──────────────────────────────────────────────────────────
// The drawing namespaces come from this bundle so that they share the registry that
// executeScript() resets. `line.all` etc. are read like PineScript variables.

/** PineScript `line.*`; `line.all` lists the live lines in creation order. */
// ── Drawing namespaces (named arguments, Series arguments in bar loops) ──────

type Numeric = number | Series;
/** A function whose number parameters also take a Series (read on the current bar inside a bar loop). */
type WithSeries<F> = F extends (...args: infer A) => infer R
  ? (...args: { [K in keyof A]: number extends A[K] ? A[K] | Series : A[K] }) => R
  : never;
type ScriptDrawing<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? T[K] & WithSeries<T[K]> : T[K] };
type Colour = string | undefined;

/** Named arguments of `label.new` (PineScript parameter names). */
export interface LabelNewArgs {
  x?: Numeric;
  y?: Numeric;
  point?: ChartPoint;
  text?: string;
  xloc?: 'bar_index' | 'bar_time' | 'pane';
  yloc?: 'price' | 'abovebar' | 'belowbar' | 'pane';
  color?: Colour;
  style?: NonNullable<Label['style']>;
  textcolor?: Colour;
  size?: string | number;
  textalign?: 'left' | 'center' | 'right';
  tooltip?: string;
  text_font_family?: 'default' | 'monospace';
  force_overlay?: boolean;
  text_formatting?: number;
}

/** Named arguments of `line.new`. */
export interface LineNewArgs {
  x1?: Numeric;
  y1?: Numeric;
  x2?: Numeric;
  y2?: Numeric;
  first_point?: ChartPoint;
  second_point?: ChartPoint;
  xloc?: 'bar_index' | 'bar_time' | 'pane';
  extend?: 'none' | 'left' | 'right' | 'both';
  color?: Colour;
  style?: 'solid' | 'dotted' | 'dashed' | 'arrow_left' | 'arrow_right' | 'arrow_both';
  width?: Numeric;
  force_overlay?: boolean;
  yloc?: 'price' | 'pane';
}

/** Named arguments of `box.new`. */
export interface BoxNewArgs {
  left?: Numeric;
  top?: Numeric;
  right?: Numeric;
  bottom?: Numeric;
  top_left?: ChartPoint;
  bottom_right?: ChartPoint;
  border_color?: Colour;
  border_width?: Numeric;
  border_style?: 'solid' | 'dotted' | 'dashed';
  extend?: 'none' | 'left' | 'right' | 'both';
  xloc?: 'bar_index' | 'bar_time' | 'pane';
  bgcolor?: Colour;
  text?: string;
  text_size?: string | number;
  text_color?: Colour;
  text_halign?: 'left' | 'center' | 'right';
  text_valign?: 'top' | 'center' | 'bottom';
  text_wrap?: 'none' | 'auto';
  text_font_family?: 'default' | 'monospace';
  force_overlay?: boolean;
  text_formatting?: number;
  yloc?: 'price' | 'pane';
}

/** Named arguments of `table.new`. */
export interface TableNewArgs {
  position?: string;
  columns?: number;
  rows?: number;
  bgcolor?: Colour;
  frame_color?: Colour;
  frame_width?: number;
  border_color?: Colour;
  border_width?: number;
  force_overlay?: boolean;
}

/** Named arguments of `table.cell`. */
export interface TableCellArgs {
  table_id?: Table;
  column?: number;
  row?: number;
  text?: string;
  width?: number;
  height?: number;
  text_color?: Colour;
  text_halign?: 'left' | 'center' | 'right';
  text_valign?: 'top' | 'center' | 'bottom';
  text_size?: string | number;
  bgcolor?: Colour;
  tooltip?: string;
  text_font_family?: 'default' | 'monospace';
  text_formatting?: number;
}

/** Named arguments of `polyline.new`. */
export interface PolylineNewArgs {
  points?: ChartPoint[];
  curved?: boolean;
  closed?: boolean;
  xloc?: 'bar_index' | 'bar_time' | 'pane';
  line_color?: Colour;
  fill_color?: Colour | null;
  line_style?: 'solid' | 'dotted' | 'dashed';
  line_width?: number;
  force_overlay?: boolean;
  yloc?: 'price' | 'pane';
}

/** Named arguments of `linefill.new`. */
export interface LinefillNewArgs {
  line1?: Line;
  line2?: Line;
  color?: Colour;
}

const loopBar = (): number => currentBar;

/** Wraps a drawing namespace and keeps its `all` getter (the live drawings in creation order). */
/** A drawing namespace of scripts: the members of `T`, and `all`. */
type DrawingNamespace<T, D> = Omit<ScriptDrawing<T>, 'all'> & {
  /** The live drawings of this kind, oldest first (a new array on each read). */
  readonly all: D[];
};

function drawings<T extends Record<string, unknown>, D>(name: string, members: T, all: () => D[]): DrawingNamespace<T, D> {
  const out = drawingNamespace(name, members, loopBar) as ScriptDrawing<T>;
  return Object.defineProperty(out, 'all', { get: all, enumerable: true }) as DrawingNamespace<T, D>;
}

// The members are typed by their modules, so that the editor shows each function's documentation.
const lineNs: DrawingNamespace<typeof lineCore & typeof scriptConstants.lineStyles, Line> = drawings(
  'line',
  { ...lineCore, ...scriptConstants.lineStyles },
  () => lineCore.all()
);
/**
 * Lines between two chart points: `line.new()` draws one, `line.set_*` / `line.get_*` move and read it, `line.style_*`
 * are its styles, `line.all` lists the live lines.
 */
export const line = lineNs as typeof lineNs & {
  new: ((args: LineNewArgs) => Line) &
    ((x1: Numeric, y1: Numeric, x2: Numeric, y2: Numeric, args: LineNewArgs) => Line) &
    ((first_point: ChartPoint, second_point: ChartPoint, args: LineNewArgs) => Line);
};

const labelNs: DrawingNamespace<typeof labelCore & typeof scriptConstants.labelStyles, Label> = drawings(
  'label',
  { ...labelCore, ...scriptConstants.labelStyles },
  () => labelCore.all()
);
/**
 * Text boxes and shapes at a chart point: `label.new()` draws one, `label.set_*` / `label.get_*` change and read it,
 * `label.style_*` are its styles, `label.all` lists the live labels.
 */
export const label = labelNs as typeof labelNs & {
  new: ((args: LabelNewArgs) => Label) &
    ((x: Numeric, y: Numeric, args: LabelNewArgs) => Label) &
    ((x: Numeric, y: Numeric, text: string, args: LabelNewArgs) => Label) &
    ((point: ChartPoint, args: LabelNewArgs) => Label) &
    ((point: ChartPoint, text: string, args: LabelNewArgs) => Label);
};

const boxNs: DrawingNamespace<typeof boxCore, Box> = drawings('box', { ...boxCore }, () => boxCore.all());
/**
 * Rectangles between two x coordinates and two prices, with optional text: `box.new()` draws one, `box.set_*` /
 * `box.get_*` change and read it, `box.all` lists the live boxes.
 */
export const box = boxNs as typeof boxNs & {
  new: ((args: BoxNewArgs) => Box) &
    ((left: Numeric, top: Numeric, right: Numeric, bottom: Numeric, args: BoxNewArgs) => Box) &
    ((top_left: ChartPoint, bottom_right: ChartPoint, args: BoxNewArgs) => Box);
};

const linefillNs: DrawingNamespace<typeof linefillCore, Linefill> = drawings('linefill', { ...linefillCore }, () => linefillCore.all());
/**
 * Colour fills between two lines that follow the lines when they move: `linefill.new()`, `linefill.set_color()`,
 * `linefill.all`.
 */
export const linefill = linefillNs as typeof linefillNs & {
  new: ((args: LinefillNewArgs) => Linefill) & ((line1: Line, line2: Line, args: LinefillNewArgs) => Linefill);
};

// clear_all / reset_id_counter reset the module between tests: not for scripts
const { clear_all: _clearAll, reset_id_counter: _resetIds, ...polylineMembers } = polylineCore;
void _clearAll;
void _resetIds;
const polylineNs: DrawingNamespace<Omit<typeof polylineCore, 'clear_all' | 'reset_id_counter'>, Polyline> = drawings('polyline', polylineMembers, () => polylineCore.all());
/**
 * Shapes through many chart points, straight or curved, open or closed and filled: `polyline.new()`,
 * `polyline.delete()`, `polyline.all`.
 */
export const polyline = polylineNs as typeof polylineNs & {
  new: ((args: PolylineNewArgs) => Polyline) & ((points: ChartPoint[], args: PolylineNewArgs) => Polyline);
};

const tableNs: DrawingNamespace<typeof tableCore, Table> = drawings('table', { ...tableCore }, () => tableCore.all());
/**
 * Tables fixed at a place of the pane, for values and dashboards: `table.new()` creates one, `table.cell()` fills it,
 * `table.all` lists the live tables. The live tables go to `result.tables`.
 */
export const table: TableNamespace = tableNs as typeof tableNs & {
  new: ((args: TableNewArgs) => Table) & ((position: string, columns: number, rows: number, args: TableNewArgs) => Table);
  cell: ((args: TableCellArgs) => void) &
    ((table_id: Table, column: number, row: number, args: TableCellArgs) => void) &
    ((table_id: Table, column: number, row: number, text: string, args: TableCellArgs) => void);
};
sameKeys<typeof tableNs, TableNamespace>(true);

/** PineScript `position.*` constants (table positions). */
export { position };

/** Text constants: `text.format_*` (bold, italic), `text.align_*` (alignment) and `text.wrap_*` (wrapping). */
export const text: typeof textCore = { ...textCore };

// The constant namespaces (`shape.triangleup`, `size.small`, `xloc.bar_time`...), each documented in constants.ts.
export { shape, location, size, xloc, yloc, extend, display, format, font, scale, order, currency, adjustment } from './constants.js';

/**
 * The chart the script runs on (its colours, visible bars and chart type) and `chart.point.*`, which makes the points
 * of drawings. `chart.point.now(price?)` is the point of the current bar
 * (index, time, and `price`, default the close), so it runs inside eachBar().
 */
export const chart: ChartNamespace = {
  /** Chart foreground colour (PineScript `chart.fg_color`), from the chart context. */
  get fg_color(): string {
    return chartText('foregroundColor', 'chart.fg_color');
  },
  /** Chart background colour (PineScript `chart.bg_color`), from the chart context. */
  get bg_color(): string {
    return chartText('backgroundColor', 'chart.bg_color');
  },
  /** Time (ms) of the first bar in view (PineScript `chart.left_visible_bar_time`), from the chart context; without it,
   *  of the first bar. */
  get left_visible_bar_time(): number {
    return visibleBarTime(chartCtx.leftVisibleBarTime, 0);
  },
  /** Time (ms) of the last bar in view (PineScript `chart.right_visible_bar_time`), from the chart context; without it,
   *  of the last bar. */
  get right_visible_bar_time(): number {
    return visibleBarTime(chartCtx.rightVisibleBarTime, ctxBars.bars.length - 1);
  },
  /** The chart is not one of the types below (PineScript `chart.is_standard`). */
  get is_standard(): boolean {
    return chartTypeIs('standard');
  },
  get is_heikinashi(): boolean {
    return chartTypeIs('heikinashi');
  },
  get is_renko(): boolean {
    return chartTypeIs('renko');
  },
  get is_kagi(): boolean {
    return chartTypeIs('kagi');
  },
  get is_linebreak(): boolean {
    return chartTypeIs('linebreak');
  },
  get is_pnf(): boolean {
    return chartTypeIs('pnf');
  },
  get is_range(): boolean {
    return chartTypeIs('range');
  },
  point: {
    ...chartPointCore,
    now(price?: number): ChartPoint {
      collector();
      if (currentBar < 0) {
        throw new Error('chart.point.now() needs a current bar: call it inside eachBar().');
      }
      const bar = ctxBars.bars[currentBar]!;
      return chartPointCore.new_point(barTime(bar), currentBar, price ?? bar.close);
    },
  },
};

/**
 * Makes a Series from an array of numbers, one per bar (oldest first), e.g. values collected inside `eachBar()`.
 * @param values - One value per bar; NaN is na.
 * @returns Series of the values.
 * @example
 * ```js
 * const ranges = [];
 * eachBar((c) => { ranges.push(c.high - c.low); });
 * plot(seriesOf(ranges), "Range");
 * ```
 */
export function seriesOf(values: number[]): Series {
  collector();
  return Series.fromArray(ctxBars, values);
}

/**
 * Declares a condition users can create an alert on (in the app's alert dialog). It does not send an alert itself.
 * @param condition - Series that is true (non-zero) on the bars where the alert fires.
 * @param title - Name of the condition in the alert dialog.
 * @param message - Default text of the alert. Default: the title.
 * @example
 * ```js
 * const cross = ta.crossover(close, ta.sma(close, 50));
 * alertcondition(cross, "Price above SMA 50", "Close crossed above its 50-bar average");
 * ```
 */
export function alertcondition(condition: Series, title: string, message?: string): void {
  const c = collector();
  const id = `alert${c.alertConfig.length}`;
  c.alertConfig.push({ id, title, message });
  const values = condition.toArray();
  const b = ctxBars.bars;
  const times: number[] = [];
  for (let i = 0; i < values.length && i < b.length; i++) {
    const v = values[i]!;
    if (!isNA(v) && v !== 0) times.push(b[i]!.time as number);
  }
  const last = values.length ? values[values.length - 1]! : NaN;
  c.alerts.push({ id, title, message, triggered: !isNA(last) && last !== 0, times });
}

const ALERT_FREQUENCIES: readonly AlertFrequency[] = ['all', 'once_per_bar', 'once_per_bar_close'];

/**
 * PineScript `alert(message, freq)`, with the `alert.freq_*` constants: the calls are collected per bar with their
 * message and frequency (`result.alertCalls`) for the host's alert engine, which fires the ones made on the realtime
 * bar. Called inside eachBar() / strategy.eachBar() it is a call on the current bar; at the top level of the script
 * (which PineScript runs on every bar) it is a call on every bar, `message` then being a text or one text per bar
 * (a bar whose text is na makes no call). Default frequency: `alert.freq_once_per_bar`.
 */
function alertImpl(message: string | ReadonlyArray<string | undefined>, freq: AlertFrequency = 'once_per_bar'): void {
  const c = collector();
  if (!ALERT_FREQUENCIES.includes(freq)) {
    throw new Error(`alert(): freq must be alert.freq_all, alert.freq_once_per_bar or alert.freq_once_per_bar_close, not ${String(freq)}.`);
  }
  c.hasAlertFunction = true;
  const b = ctxBars.bars;
  const textAt = (i: number): string | undefined => (typeof message === 'string' ? message : message[i]);
  const call = (i: number): void => {
    const text = textAt(i);
    if (text === undefined || text === null) return;
    c.alertCalls.push({ time: b[i]!.time as number, message: String(text), freq });
  };
  if (currentBar >= 0) call(currentBar);
  else for (let i = 0; i < b.length; i++) call(i);
}

const alertMembers = Object.assign(alertImpl, {
  freq_all: 'all',
  freq_once_per_bar: 'once_per_bar',
  freq_once_per_bar_close: 'once_per_bar_close',
} as const);
/**
 * Sends an alert message while the script runs (to the alerts set on the script), with the `alert.freq_*`
 * constants for how often it may fire.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.get(close) > c.get(high, 1)) alert("New high", alert.freq_once_per_bar_close);
 * });
 * ```
 */
export const alert: AlertApi = alertMembers;
sameKeys<typeof alertMembers, AlertApi>(true);

// ── Logs (log.info / log.warning / log.error) ────────────────────────────────

/** The level of a log message. */
export type LogLevel = 'info' | 'warning' | 'error';

/** One log.*() message: the bar it was made on (index, and time as given in the input bars), its level and text, and
 *  the line of the script that made it when the host resolves it ({@link setLogLineResolver}). */
export interface LogEntry {
  bar: number;
  time: number;
  level: LogLevel;
  message: string;
  line?: number;
}

/** The most messages a run keeps: the newest ones. */
export const MAX_LOG_ENTRIES = 10_000;

let logLineResolver: ((stack: string) => number | undefined) | null = null;

/**
 * Host-side: how the host finds the line of the script that called log.*(). Scripts never call it.
 * @param resolver - Gets the stack of the call (an Error's `stack`) and gives the line in the script's own source;
 *   null (the default): messages have no line.
 */
export function setLogLineResolver(resolver: ((stack: string) => number | undefined) | null): void {
  logLineResolver = resolver;
}

function logImpl(level: LogLevel, message: string | ReadonlyArray<string | undefined>, args: unknown[]): void {
  const c = collector();
  const b = ctxBars.bars;
  const line = logLineResolver ? logLineResolver(new Error().stack ?? '') : undefined;
  const add = (i: number): void => {
    const text = typeof message === 'string' ? message : message[i];
    if (text === undefined || text === null) return;
    // A Series argument gives its value on the bar.
    const values = args.map((a) => (a instanceof Series ? a.get(i) : a));
    const entry: LogEntry = {
      bar: i,
      time: b[i]!.time as number,
      level,
      message: args.length ? formatMessage(String(text), values, exchangeTimezone) : String(text),
    };
    if (line !== undefined) entry.line = line;
    c.logs.push(entry);
  };
  if (currentBar >= 0) add(currentBar);
  else for (let i = 0; i < b.length; i++) add(i);
  if (c.logs.length > MAX_LOG_ENTRIES * 2) c.logs.splice(0, c.logs.length - MAX_LOG_ENTRIES);
}

const logMembers = strictNamespace('log', {
  info(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void {
    logImpl('info', message, args);
  },
  warning(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void {
    logImpl('warning', message, args);
  },
  error(message: string | ReadonlyArray<string | undefined>, ...args: unknown[]): void {
    logImpl('error', message, args);
  },
});
/**
 * Messages for the logs panel: `log.info`, `log.warning` and `log.error`. Inside `eachBar()` a call makes a message on
 * the current bar; at the top level, one message per bar. With arguments the message is a `str.format()` pattern.
 * @example
 * ```js
 * eachBar((c) => {
 *   if (c.get(volume) > 2 * c.get(ta.sma(volume, 20))) log.info("Volume spike: {0}", c.get(volume));
 * });
 * ```
 */
export const log: LogNamespace = logMembers;
sameKeys<typeof logMembers, LogNamespace>(true);

/** The messages of a resumed run calculated from bar `from`: those of the run before on the bars before `from`, then the
 *  new ones on the bars from `from` (the top-level log calls of a resumed run make them again on every bar). */
function resumedLogs(before: LogEntry[] | undefined, now: LogEntry[] | undefined, from: number): LogEntry[] | undefined {
  const kept = (before ?? []).filter((e) => e.bar < from);
  const logs = kept.concat((now ?? []).filter((e) => e.bar >= from));
  return logs.length ? logs.slice(-MAX_LOG_ENTRIES) : undefined;
}

// ── Convenience re-exports ───────────────────────────────────────────────────

export { Series, BarData };
export { STRATEGY_DEFAULTS } from '../strategy/index.js';
export type {
  StrategyCloseAllOptions,
  StrategyCloseOptions,
  StrategyCommissionType,
  StrategyDirection,
  StrategyEngine,
  StrategyEntryOptions,
  StrategyExitOptions,
  StrategyNumberVariable,
  StrategyOcaType,
  StrategyOptions,
  StrategyProperties,
  StrategyQtyType,
  StrategyRiskDirection,
  StrategyRiskRule,
  StrategyRiskValueType,
  StrategyTextVariable,
  StrategyTrade,
  StrategyVariable,
} from '../strategy/index.js';

// the run manages the random generators: a script that reset them would restart every seeded sequence mid-run
const { saveRandom: _saveRandom, restoreRandom: _restoreRandom, resetRandom: _resetRandom, ...mathScript } = mathCore;
void _saveRandom;
void _restoreRandom;
void _resetRandom;
/**
 * Math functions and constants for numbers and Series: rounding, min and max, powers and logarithms, trigonometry,
 * random numbers, `math.pi`... A Series argument gives a Series, numbers give a number. `math.round_to_mintick`
 * uses the symbol's tick size.
 * @example
 * ```js
 * const range = math.abs(close.sub(open));
 * plot(math.round(ta.sma(range, 10), 2), "Body");
 * ```
 */
export const math: Omit<typeof mathCore, 'saveRandom' | 'restoreRandom' | 'resetRandom'> = strictNamespace('math', {
  ...mathScript,
  // the generators start again on each run: a resumed run would draw other numbers (#206)
  random: ((min?: number, max?: number, seed?: number) => {
    incremental.nonIncremental('math.random');
    return mathCore.random(min, max, seed);
  }) as typeof mathCore.random,
  round_to_mintick: ((number: number | Series, mintick?: number) => {
    const tick = mintick ?? syminfo.mintick;
    return number instanceof Series ? mathCore.round_to_mintick(number, tick) : mathCore.round_to_mintick(number, tick);
  }) as typeof mathCore.round_to_mintick,
});
// ── calc: plain-English names ────────────────────────────────────────────────

/** A number as a Series of the bars of the run. */
const asSeries = (v: Series | number): Series => (typeof v === 'number' ? Series.constant(ctxBars, v) : v);

/** The kinds of `calc.average()`. */
const AVERAGE_KINDS: Record<string, (s: Series, n: number) => Series> = {
  simple: (s, n) => taSeries.sma(s, n),
  exponential: (s, n) => taSeries.ema(s, n),
  weighted: (s, n) => taSeries.wma(s, n),
  smoothed: (s, n) => taSeries.rma(s, n),
  hull: (s, n) => taSeries.hma(s, n),
  'volume-weighted': (s, n) => ta.vwma(s, n),
};

function checkLength(fn: string, length: unknown): number {
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 1) {
    throw new ScriptError(`calc.${fn}(): the length is a whole number of bars, 1 or more, got ${shown(length)}.`);
  }
  return length;
}

/** The conditions of `calc.all()` / `calc.any()` as Series; at least one is needed. */
function conditionsOf(name: string, conditions: Array<Series | number>): Series[] {
  if (!conditions.length) throw new ScriptError(`${name}(): give at least one condition, e.g. ${name}(close.gt(open), volume.gt(0)).`);
  return conditions.map(asSeries);
}

const calcMembers = strictNamespace('calc', outsideBarLoops({
  /** Moving average of the last `length` values: kind 'simple' (default), 'exponential', 'weighted', 'smoothed', 'hull' or 'volume-weighted'. */
  average(source: Series | number, length: number, kind: string = 'simple'): Series {
    const fn = AVERAGE_KINDS[kind];
    if (!fn) throw new ScriptError(`calc.average(): the kind is one of ${Object.keys(AVERAGE_KINDS).map((k) => `'${k}'`).join(', ')}, got ${shown(kind)}.`);
    return fn(asSeries(source), checkLength('average', length));
  },
  /** 1 on the bar where `a` crosses above `b`. */
  crossesAbove: (a: Series | number, b: Series | number): Series => ta.crossover(asSeries(a), b),
  /** 1 on the bar where `a` crosses below `b`. */
  crossesBelow: (a: Series | number, b: Series | number): Series => ta.crossunder(asSeries(a), b),
  /** 1 on the bar where `a` and `b` cross, either way. */
  crosses: (a: Series | number, b: Series | number): Series => ta.cross(asSeries(a), asSeries(b)),
  /** 1 where `a` is above `b`. */
  above: (a: Series | number, b: Series | number): Series => asSeries(a).gt(b),
  /** 1 where `a` is below `b`. */
  below: (a: Series | number, b: Series | number): Series => asSeries(a).lt(b),
  /** 1 where `value` is between `low` and `high` (both included). */
  between: (value: Series | number, lowLimit: Series | number, highLimit: Series | number): Series =>
    asSeries(value).gte(lowLimit).and(asSeries(value).lte(highLimit)),
  /** The value `bars` bars before (1: the previous bar). */
  previous: (source: Series | number, bars: number = 1): Series => asSeries(source).offset(checkLength('previous', bars)),
  /** The difference with the value `bars` bars before. */
  change: (source: Series | number, bars: number = 1): Series => taSeries.change(asSeries(source), checkLength('change', bars)),
  /** The change in percent since `bars` bars before; NaN when the earlier value is 0. */
  percentChange: (source: Series | number, bars: number = 1): Series => {
    const s = asSeries(source);
    const before = s.offset(checkLength('percentChange', bars));
    return before.eq(0).iff(NaN, s.sub(before).div(before).mul(100));
  },
  /** The highest value of the last `length` bars. */
  highest: (source: Series | number, length: number): Series => ta.highest(asSeries(source), checkLength('highest', length)),
  /** The lowest value of the last `length` bars. */
  lowest: (source: Series | number, length: number): Series => ta.lowest(asSeries(source), checkLength('lowest', length)),
  /** 1 when the value rose on each of the last `bars` bars. */
  isRising: (source: Series | number, bars: number = 1): Series => taSeries.rising(asSeries(source), checkLength('isRising', bars)),
  /** 1 when the value fell on each of the last `bars` bars. */
  isFalling: (source: Series | number, bars: number = 1): Series => taSeries.falling(asSeries(source), checkLength('isFalling', bars)),
  /** Standard deviation of the last `length` values. */
  standardDeviation: (source: Series | number, length: number): Series => taSeries.stdev(asSeries(source), checkLength('standardDeviation', length)),
  /** `whenTrue` where the condition holds, else `whenFalse`. */
  ifElse: (condition: Series | number, whenTrue: Series | number, whenFalse: Series | number): Series => asSeries(condition).iff(whenTrue, whenFalse),
  /** 1 where every condition holds. */
  all: (...conditions: Array<Series | number>): Series => conditionsOf('calc.all', conditions).reduce((x, y) => x.and(y)),
  /** 1 where one of the conditions holds. */
  any: (...conditions: Array<Series | number>): Series => conditionsOf('calc.any', conditions).reduce((x, y) => x.or(y)),
}, 'calc'));
/**
 * Plain-English names for the most used calculations (`calc.average`, `calc.crossesAbove`...), beside the `ta.*` ones.
 * They take Series or numbers and give a Series; a condition gives 1 where true and 0 where false.
 */
export const calc: CalcNamespace = calcMembers;
sameKeys<typeof calcMembers, CalcNamespace>(true);

/**
 * Comparisons of two numbers with a tolerance of 1e-10 (`compare.eq(0.1 + 0.2, 0.3)` is true), for the plain numbers
 * of a bar loop.
 */
export const compare = compareCore;
export { isInputActive } from '../runtime/input-active.js';
export type {
  Bar,
  IndicatorResult,
  TimeValue,
  InputConfig,
  InputCondition,
  PlotConfig,
  HLineConfig,
  FillConfig,
  ShapeConfig,
  ArrowConfig,
  BarColorConfig,
  CandleConfig,
  MarkerData,
  MarkerPosition,
  MarkerShape,
  ArrowData,
  BarColorData,
  BgColorData,
  PlotCandleData,
  PlotBarData,
  LabelData,
  LabelStyle,
  LineDrawingData,
  BoxData,
  LinefillData,
  PolylineData,
  TableData,
  TableCellData,
  TableMergeData,
  TablePosition,
  MarkerLocation,
  MarkerSize,
  ScriptSize,
  ShapeStyle,
};

// ── defineIndicator ─────────────────────────────────────────────────────────

export {
  defineIndicator,
  type DefineIndicatorOptions,
  type IndicatorCalculation,
  type IndicatorDefinition,
  type IndicatorLiveRun,
} from './define.js';
export { formula, evaluateFormula, FORMULA_FUNCTIONS, type FormulaVariables } from './formula.js';
export {
  defineIndicatorFromJson,
  indicatorBodyFromJson,
  checkIndicatorJson,
  type IndicatorJson,
  type JsonInput,
  type JsonPlot,
  type JsonLevel,
  type JsonFill,
  type JsonSignal,
  type JsonColorRule,
} from './json.js';
