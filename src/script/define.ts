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
  /**
   * Colours of the plots that give none (default true: each takes the next colour of `DEFAULT_PALETTE`; false: all blue,
   * as in PineScript; or a list of colours).
   */
  palette?: boolean | readonly string[];
  /** Plot ids: 'index' (default: plot0, plot1...) or 'title' (made from the titles: "Fast MA" gives fast_ma). */
  plotIds?: 'index' | 'title';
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

/**
 * The sample bars on which the declarations are read: 200 days of prices around 5000, far from the 0-100 range of
 * oscillators, so that indicator(..., { pane: 'auto' }) tells a price line from an oscillator.
 */
const PROBE_BARS: Bar[] = Array.from({ length: 200 }, (_, i) => {
  const close = 5000 + 300 * Math.sin(i / 9) + 120 * Math.sin(i / 3.1) + i;
  const open = 5000 + 300 * Math.sin((i - 1) / 9) + 120 * Math.sin((i - 1) / 3.1) + i - 1;
  return { time: 86400 * (i + 1), open, high: Math.max(open, close) + 25, low: Math.min(open, close) - 25, close, volume: 1e6 + 2e5 * Math.sin(i / 5) };
});

const slug = (title: string): string =>
  title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'indicator';

/**
 * Host-side: makes an indicator of a script body, for a program that runs scripts (a script does not call it):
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
 * @param body - The script: a function that runs its statements (`indicator()`, inputs, plots...).
 * @param options - Strict mode and the other run options. Default: `{}`.
 * @returns The indicator: its declarations (title, inputs, outputs) and `calculate` / `run` / `createRun`.
 */
export function defineIndicator(body: () => void, options: DefineIndicatorOptions = {}): IndicatorDefinition {
  if (typeof body !== 'function') {
    throw new TypeError('defineIndicator(): give the script as a function, e.g. defineIndicator(() => { indicator("My indicator"); plot(close); }).');
  }
  const strict = options.strict ?? true;
  const runOptions = { strict, palette: options.palette ?? true, plotIds: options.plotIds ?? 'index' } as const;
  const warn = options.onWarning === undefined ? (m: string) => console.warn(m) : options.onWarning;
  let probe: ScriptRunResult | null = null;
  const declared = (): ScriptRunResult => {
    if (probe) return probe;
    let run: ScriptRunResult;
    try {
      run = executeScript(body, PROBE_BARS, {}, {}, runOptions);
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
  const report = <R extends ScriptRunResult>(run: R): R => {
    const d = declared();
    // pane 'auto': the pane chosen on the sample bars, whatever the bars of the run
    if (d.metadata.pane === 'auto') {
      run.metadata.overlay = d.metadata.overlay;
      if (run.result.metadata) run.result.metadata.overlay = d.metadata.overlay;
    }
    if (warn) for (const w of run.warnings) warn(`${d.metadata.title}: ${w}`);
    return run;
  };
  const execute = (bars: Bar[], inputs: Record<string, unknown> = {}, chart: ChartContext = {}): ScriptRunResult => {
    declared();
    return report(executeScript(body, bars, inputs, chart, runOptions));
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
      const live = createScriptRun(body, inputs, chart, runOptions);
      return {
        update(bars: Bar[], next?: ChartContext) {
          const u = report(live.update(bars, next));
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
