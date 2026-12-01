/**
 * `defineIndicator()`: a script body made into a ready-to-use indicator. The body is written once (indicator(),
 * input.*(), plot()...); its settings (inputs and their defaults, plots, levels, alerts, title, pane) are read from it
 * and its calculation runs on any bars. Not a PineScript function: a shortcut over executeScript() / createScriptRun().
 */
import type { Bar } from '../types/index.js';
import type { IndicatorResult } from '../types/metadata.js';
import type {
  ArrowConfig,
  BarColorConfig,
  CandleConfig,
  FillConfig,
  HLineConfig,
  InputConfig,
  PlotConfig,
  ShapeConfig,
} from '../runtime/types.js';
import {
  createScriptRun,
  executeScript,
  ScriptError,
  type AlertConditionConfig,
  type ChartContext,
  type ScriptOutput,
  type ScriptRunResult,
} from './index.js';

export interface DefineIndicatorOptions {
  /**
   * Strict mode (default true): a wrong input value or name, an unknown option of plot()... or a text that is not a
   * colour throws a `ScriptError` that says what to change. false: the PineScript behaviour (mistakes pass silently).
   */
  strict?: boolean;
  /**
   * Called with each warning of a calculation (drawings deleted over their maximum count...). Default: `console.warn`.
   * Give `() => {}` to keep them quiet; `run()` returns them too.
   */
  onWarning?: ((message: string) => void) | null;
}

/** What a calculation returns: the plots by plot id, markers, colours and drawings (`IndicatorResult`). */
export type IndicatorCalculation = ScriptRunResult['result'];

/** A live calculation: each update calculates the bars from the forming bar of the previous one when it can. */
export interface IndicatorLiveRun {
  update(bars: Bar[], chart?: ChartContext): IndicatorCalculation & { from: number };
  /** Why the updates calculate every bar (null: they calculate the newest bars only). */
  readonly fullRunReason: string | null;
}

/** An indicator made by {@link defineIndicator}. */
export interface IndicatorDefinition {
  /** A name made from the title ("My RSI" gives "my-rsi"), e.g. for a registry. */
  readonly id: string;
  /** Title, short title, pane (`overlay`: true on the price chart, false in its own pane), price format. */
  readonly metadata: ScriptRunResult['metadata'] & { shortTitle: string };
  /** The inputs, as the settings dialog lists them. */
  readonly inputConfig: InputConfig[];
  /** The default value of each input, by input id. */
  readonly defaultInputs: Record<string, unknown>;
  readonly plotConfig: PlotConfig[];
  readonly hlineConfig: HLineConfig[];
  readonly fillConfig: FillConfig[];
  readonly shapeConfig: ShapeConfig[];
  readonly arrowConfig: ArrowConfig[];
  readonly barColorConfig: BarColorConfig[];
  readonly candleConfig: CandleConfig[];
  /** The alertcondition() declarations; a calculation gives the bars on which each one is true (`alerts`). */
  readonly alertConditions: AlertConditionConfig[];
  /** The outputs in declaration order. */
  readonly outputs: ScriptOutput[];
  /**
   * The indicator on `bars` (oldest first, time in UNIX seconds). `inputs`: the values to change, by input id (the
   * others keep their default).
   */
  calculate(bars: Bar[], inputs?: Record<string, unknown>, chart?: ChartContext): IndicatorCalculation;
  /** Everything a run produced: the calculation (`result`), the declarations and the warnings. */
  run(bars: Bar[], inputs?: Record<string, unknown>, chart?: ChartContext): ScriptRunResult;
  /** A live calculation for a chart whose last bar changes (see `createScriptRun`). */
  createRun(inputs?: Record<string, unknown>, chart?: ChartContext): IndicatorLiveRun;
}

/** Two bars are enough to read the declarations of a script. */
const PROBE_BARS: Bar[] = [
  { time: 86400, open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { time: 172800, open: 11, high: 13, low: 10, close: 12, volume: 100 },
];

const slug = (title: string): string =>
  title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'indicator';

/**
 * Makes an indicator of a script body:
 *
 * ```js
 * const ewo = defineIndicator(() => {
 *   indicator('Elliott Wave Oscillator');
 *   const fast = input.int(5, 'Fast length', { minval: 1 });
 *   const slow = input.int(35, 'Slow length', { minval: 1 });
 *   plot(ta.ema(close, fast).sub(ta.ema(close, slow)), 'EWO', { style: plot.style_histogram });
 * });
 * ewo.inputConfig;                        // the two inputs, for a settings dialog
 * ewo.calculate(bars, { fast_length: 8 }).plots.plot0;
 * ```
 *
 * The declarations are read from a first run on two sample bars, the first time they are asked for. Strict mode is on
 * by default (see {@link DefineIndicatorOptions}).
 */
export function defineIndicator(body: () => void, options: DefineIndicatorOptions = {}): IndicatorDefinition {
  if (typeof body !== 'function') {
    throw new TypeError('defineIndicator(): give the script as a function, e.g. defineIndicator(() => { indicator("My indicator"); plot(close); }).');
  }
  const strict = options.strict ?? true;
  const warn = options.onWarning === undefined ? (m: string) => console.warn(m) : options.onWarning;
  let probe: ScriptRunResult | null = null;
  const declared = (): ScriptRunResult => {
    if (probe) return probe;
    let run: ScriptRunResult;
    try {
      run = executeScript(body, PROBE_BARS, {}, {}, { strict });
    } catch (err) {
      if (err instanceof ScriptError) throw err;
      const why = err instanceof Error ? err.message : String(err);
      throw new Error(`defineIndicator(): the script could not run on sample bars, so its settings are unknown: ${why}`, { cause: err });
    }
    if (run.strategyConfig) throw new Error('defineIndicator(): this script declares strategy(); write indicator("...") instead.');
    if (run.metadata.title === 'Untitled' && run.inputConfig.length + run.plotConfig.length > 0) {
      throw new Error('defineIndicator(): start the script with indicator("Its title"), e.g. indicator("My RSI").');
    }
    probe = run;
    return run;
  };
  const report = (run: ScriptRunResult): ScriptRunResult => {
    if (warn) for (const w of run.warnings) warn(`${declared().metadata.title}: ${w}`);
    return run;
  };
  const execute = (bars: Bar[], inputs: Record<string, unknown> = {}, chart: ChartContext = {}): ScriptRunResult => {
    declared();
    return report(executeScript(body, bars, inputs, chart, { strict }));
  };
  return {
    get id() {
      return slug(declared().metadata.title);
    },
    get metadata() {
      const m = declared().metadata;
      return { ...m, shortTitle: m.shortTitle ?? m.title };
    },
    get inputConfig() {
      return declared().inputConfig;
    },
    get defaultInputs() {
      return { ...declared().defaultInputs };
    },
    get plotConfig() {
      return declared().plotConfig;
    },
    get hlineConfig() {
      return declared().hlineConfig;
    },
    get fillConfig() {
      return declared().fillConfig;
    },
    get shapeConfig() {
      return declared().shapeConfig;
    },
    get arrowConfig() {
      return declared().arrowConfig;
    },
    get barColorConfig() {
      return declared().barColorConfig;
    },
    get candleConfig() {
      return declared().candleConfig;
    },
    get alertConditions() {
      return declared().alertConfig;
    },
    get outputs() {
      return declared().outputs;
    },
    calculate: (bars, inputs, chart) => execute(bars, inputs, chart).result,
    run: execute,
    createRun(inputs = {}, chart = {}) {
      declared();
      const live = createScriptRun(body, inputs, chart, { strict });
      return {
        update(bars: Bar[], next?: ChartContext) {
          const u = report(live.update(bars, next)) as ReturnType<typeof live.update>;
          return Object.assign(u.result, { from: u.from });
        },
        get fullRunReason() {
          return live.fullRunReason;
        },
      };
    },
  };
}

export type { IndicatorResult };
