/**
 * The beginner layer: formula(), calc.*, color.fade, indicator pane 'auto', the plot palette and title ids, input ids,
 * and indicators in JSON (defineIndicatorFromJson).
 */
import {
  executeScript,
  defineIndicator,
  defineIndicatorFromJson,
  checkIndicatorJson,
  formula,
  evaluateFormula,
  calc,
  ScriptError,
  DEFAULT_PALETTE,
  indicator,
  input,
  plot,
  ta,
  close,
  open,
  high,
  color,
  eachBar,
} from '../../src/script';
import type { Bar } from '../../src/types';

const BARS: Bar[] = Array.from({ length: 150 }, (_, i) => ({
  time: 86400 * (i + 1),
  open: 100 + Math.sin((i - 1) / 7) * 5,
  high: 106 + Math.sin(i / 7) * 5,
  low: 94 + Math.sin(i / 7) * 5,
  close: 100 + Math.sin(i / 7) * 5 + Math.sin(i / 2),
  volume: 1000 + 10 * i,
}));

/** The plot values of one run of `body`. */
const plots = (body: () => void, inputs: Record<string, unknown> = {}) => executeScript(body, BARS, inputs).result.plots;
const message = (f: () => unknown): string => {
  try {
    f();
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error('no error');
};

describe('formula', () => {
  it('gives the same values as the script functions', () => {
    const p = plots(() => {
      indicator('f');
      const length = input.int(14, 'Length');
      plot(formula('ema(close, 5) - ema(close, 35)'), 'a');
      plot(ta.ema(close, 5).sub(ta.ema(close, 35)), 'b');
      plot(formula('rsi(close, length) > 50 and close > close[1]', { length }), 'c');
      plot(ta.rsi(close, length).gt(50).and(close.gt(close.offset(1))), 'd');
      plot(formula('close > open ? high : -low + 2 * 3 ^ 2'), 'e');
      plot(close.gt(open).iff(high, ta.lowest(1).neg().add(18)), 'f');
      plot(formula('max(close, open, hl2) - min(close, open)'), 'g');
      plot(formula('nz(close[200], 7) + iff(crossover(close, sma(close, 10)), 1, 0)'), 'h');
    });
    expect(p.plot0).toEqual(p.plot1);
    expect(p.plot2).toEqual(p.plot3);
    expect(p.plot4).toEqual(p.plot5);
    expect(p.plot6!.every((x) => x.value >= 0)).toBe(true);
    expect(new Set(p.plot7!.map((x) => x.value))).toEqual(new Set([7, 8]));
  });

  it('accepts words, = for == and any case', () => {
    expect(evaluateFormula('2 = 2 AND NOT 1 > 2 or false')).toBe(1);
    expect(evaluateFormula('length * 2', { length: 7 })).toBe(14);
    expect(evaluateFormula('Length * 2', { length: 7 })).toBe(14);
    expect(evaluateFormula('-(2 + 3) * 2 ^ 2 <> 0')).toBe(1);
  });

  it('shows where the mistake is', () => {
    const run = (text: string) => () => executeScript(() => {
      indicator('x');
      plot(formula(text), 'p');
    }, BARS);
    expect(message(run('emaa(close, 5)'))).toBe('formula "emaa(close, 5)": there is no function "emaa". Did you mean ema?\n  emaa(close, 5)\n  ^');
    expect(message(run('clse * 2'))).toBe('formula "clse * 2": there is no value "clse". Did you mean close?\n  clse * 2\n  ^');
    expect(message(run('ema(close 5)'))).toBe('formula "ema(close 5)": a "," between the arguments of ema( or its closing ")" is missing.\n  ema(close 5)\n            ^');
    expect(message(run('ema(close)'))).toMatch(/: write ema\(source, length\)\./);
    expect(message(run('rsi(close, close)'))).toMatch(/argument 2 is a fixed whole number above 0/);
    expect(message(run('close >'))).toMatch(/the formula ends too early/);
    expect(message(run('close[-1]'))).toMatch(/the number of bars back in \[ \] is a whole number/);
    expect(message(run('close close'))).toMatch(/unexpected "close": an operator such as \+ or \* may be missing/);
    expect(message(run('ema'))).toMatch(/ema is a function: write ema\(source, length\)/);
    expect(() => run('close $ 2')()).toThrow(ScriptError);
  });
});

describe('calc', () => {
  it('gives the ta.* values under plain names', () => {
    const p = plots(() => {
      indicator('c');
      plot(calc.average(close, 10), 'a');
      plot(ta.sma(close, 10), 'b');
      plot(calc.average(close, 10, 'exponential'), 'c');
      plot(ta.ema(close, 10), 'd');
      plot(calc.crossesAbove(close, calc.average(close, 10)), 'e');
      plot(ta.crossover(close, ta.sma(close, 10)), 'f');
      plot(calc.percentChange(close, 2), 'g');
      plot(close.sub(close.offset(2)).div(close.offset(2)).mul(100), 'h');
      plot(calc.all(calc.above(close, open), calc.isRising(close), calc.between(close, 95, 105)), 'i');
      plot(close.gt(open).and(ta.rising(close, 1)).and(close.gte(95)).and(close.lte(105)), 'j');
    });
    for (let k = 0; k < 10; k += 2) expect(p[`plot${k}`]).toEqual(p[`plot${k + 1}`]);
  });

  it('explains its mistakes', () => {
    expect(message(() => executeScript(() => plot(calc.average(close, 10, 'expo'), 'a'), BARS))).toBe(
      "calc.average(): the kind is one of 'simple', 'exponential', 'weighted', 'smoothed', 'hull', 'volume-weighted', got \"expo\"."
    );
    expect(message(() => executeScript(() => plot(calc.highest(high, 0), 'a'), BARS))).toBe('calc.highest(): the length is a whole number of bars, 1 or more, got 0.');
    expect(message(() => (calc as unknown as Record<string, unknown>).averag)).toMatch(/calc\.averag does not exist\. Did you mean calc\.average\?/);
    expect(message(() => executeScript(() => eachBar(() => calc.average(close, 5)), BARS))).toMatch(/^calc\.average\(\) was called inside eachBar\(\)/);
    expect(message(() => executeScript(() => plot(calc.all(), 'a'), BARS))).toBe(
      'calc.all(): give at least one condition, e.g. calc.all(close.gt(open), volume.gt(0)).'
    );
  });

  it('color.fade', () => {
    expect(color.fade(color.red, 0.8)).toBe(color.new(color.red, 80));
    expect(color.fade('#ff0000', 0)).toBe(color.new('#ff0000', 0));
    expect(message(() => color.fade(color.red, 80))).toBe('color.fade(): the amount is from 0 (unchanged) to 1 (invisible), got 80.');
  });
});

describe('pane, palette, ids', () => {
  it("pane 'auto' puts prices on the price chart and oscillators in their own pane", () => {
    const average = defineIndicator(() => {
      indicator('A', { pane: 'auto' });
      plot(ta.sma(close, 20), 'SMA');
    });
    const rsi = defineIndicator(() => {
      indicator('R', { pane: 'auto' });
      plot(ta.rsi(close, 14), 'RSI');
    });
    expect([average.metadata.overlay, average.metadata.pane]).toEqual([true, 'auto']);
    expect(rsi.metadata.overlay).toBe(false);
    // the run on bars priced near 100 keeps the pane of the sample bars
    expect(rsi.run(BARS).metadata.overlay).toBe(false);
    expect(executeScript(() => indicator('P', { pane: 'price' }), BARS).metadata.overlay).toBe(true);
    expect(message(() => executeScript(() => indicator('P', { pane: 'up' as never }), BARS))).toBe("indicator(): pane is 'price', 'separate' or 'auto', got \"up\".");
    expect(message(() => executeScript(() => indicator('P', { pane: 'price', overlay: true }), BARS))).toBe('indicator(): give overlay or pane, not both.');
  });

  it('gives palette colours and title ids on request', () => {
    const body = () => {
      indicator('P');
      plot(close, 'Fast MA');
      plot(open, 'Slow MA', { color: color.red });
      plot(high, 'Top');
    };
    expect(executeScript(body, BARS).plotConfig.map((p) => [p.id, p.color])).toEqual([
      ['plot0', '#2962FF'], ['plot1', color.red], ['plot2', '#2962FF'],
    ]);
    const run = executeScript(body, BARS, {}, {}, { palette: true, plotIds: 'title' });
    expect(run.plotConfig.map((p) => [p.id, p.color])).toEqual([
      ['fast_ma', DEFAULT_PALETTE[0]], ['slow_ma', color.red], ['top', DEFAULT_PALETTE[1]],
    ]);
    expect(Object.keys(run.result.plots)).toEqual(['fast_ma', 'slow_ma', 'top']);
    expect(executeScript(body, BARS, {}, {}, { palette: ['#111111'] }).plotConfig.map((p) => p.color)).toEqual(['#111111', color.red, '#111111']);
    expect(defineIndicator(body).plotConfig.map((p) => p.color)).toEqual([DEFAULT_PALETTE[0], color.red, DEFAULT_PALETTE[1]]);
  });

  it('takes an input id', () => {
    const def = defineIndicator(() => {
      indicator('I');
      const n = input.int(10, 'Length of the average', { id: 'length', minval: 1 });
      plot(ta.sma(close, n), 'SMA');
    }, { onWarning: null });
    expect(def.defaultInputs).toEqual({ length: 10 });
    expect(def.calculate(BARS, { length: 20 }).plots.plot0).toHaveLength(BARS.length - 19);
    expect(message(() => executeScript(() => input.int(1, 'a', { id: '1x' }), BARS))).toMatch(/^input id "1x": letters, digits and _ only/);
    expect(message(() => executeScript(() => {
      input.int(1, 'a', { id: 'x' });
      input.int(1, 'b', { id: 'x' });
    }, BARS))).toBe('Two inputs have the id "x": give each its own.');
  });
});

describe('indicators in JSON', () => {
  const spec = {
    title: 'Average cross',
    inputs: { fast: 9, slow: { default: 21, title: 'Slow length', min: 2 }, kind: { default: 'EMA', options: ['EMA', 'SMA'] }, showBg: true },
    values: { fastLine: 'kind == "EMA" ? ema(close, fast) : sma(close, fast)', slowLine: 'ema(close, slow)' },
    plots: [
      { title: 'Fast', value: 'fastLine', color: 'teal', width: 2 },
      { title: 'Slow', value: 'slowLine', colorWhen: { when: 'slowLine > slowLine[1]', color: 'green', else: 'red' } },
    ],
    levels: [{ title: 'Hundred', value: 100, style: 'dotted' }],
    fills: [{ between: ['Fast', 'Slow'], color: 'blue', opacity: 0.1 }],
    signals: [{ title: 'Buy', when: 'crossover(fastLine, slowLine)', position: 'below', color: 'green', text: 'B', alert: 'Fast crossed above slow' }],
    background: [{ when: 'showBg and close > fast', color: 'red', opacity: 0.2 }],
    barColors: [{ when: 'close > slow', color: '#00ff00' }],
  } as const;

  it('makes the script the JSON describes', () => {
    const def = defineIndicatorFromJson(spec as never, { onWarning: null });
    expect(def.metadata).toMatchObject({ title: 'Average cross', overlay: true, pane: 'auto' });
    expect(def.inputConfig.map((i) => [i.id, i.type, i.title])).toEqual([
      ['fast', 'int', 'fast'], ['slow', 'int', 'Slow length'], ['kind', 'string', 'kind'], ['showBg', 'bool', 'showBg'],
    ]);
    expect(def.alertConditions).toEqual([expect.objectContaining({ title: 'Buy', message: 'Fast crossed above slow' })]);
    const r = def.calculate(BARS, { fast: 5, kind: 'SMA' });
    const own = executeScript(() => {
      plot(ta.sma(close, 5), 'Fast');
    }, BARS).result.plots.plot0;
    expect(r.plots.plot0).toEqual(own);
    expect(r.plots.plot1![30]!.color).toMatch(/^#|rgb/);
    expect(r.markers!.length).toBeGreaterThan(0);
    expect(r.markers![0]).toMatchObject({ text: 'B', position: 'belowBar' });
    expect(r.fills).toHaveLength(1);
    expect(r.barColors!.length).toBeGreaterThan(0);
    expect(def.hlineConfig).toEqual([expect.objectContaining({ price: 100, linestyle: 'dotted' })]);
  });

  it('reads JSON text', () => {
    const def = defineIndicatorFromJson('{"title":"RSI","inputs":{"length":14},"plots":[{"title":"RSI","value":"rsi(close, length)"}],"levels":[{"value":70},{"value":30}],"fills":[{"between":["70","30"],"color":"purple"}]}');
    expect([def.metadata.overlay, def.hlineConfig.length, def.fillConfig.length]).toEqual([false, 2, 1]);
  });

  it('lists the mistakes', () => {
    expect(checkIndicatorJson({ title: 'x', plot: [], inputs: { length: { default: 14, minimum: 1 } } })).toEqual([
      'indicator: there is no field "plot". Did you mean "plots"? The fields are: $schema, title, shortTitle, pane, inputs, values, plots, levels, fills, signals, background, barColors.',
      'inputs.length: there is no field "minimum". Did you mean "min"? The fields are: default, title, type, min, max, step, options, tooltip, group.',
    ]);
    expect(checkIndicatorJson({ title: 'x', signals: [{ title: 's', when: 'close > open', color: 'reddish', shape: 'star' }] })).toEqual([
      'signals[0]: "shape" is one of "triangleup", "triangledown", "arrowup", "arrowdown", "circle", "square", "diamond", "cross", "xcross", "flag", "labelup", "labeldown", got "star".',
      'signals[0]: "color" "reddish" is not a colour: write a name (aqua, black, blue, fuchsia, gray, green, lime, maroon, navy, olive, orange, purple, red, silver, teal, white, yellow), "#ff0000" or "rgba(255, 0, 0, 0.5)".',
    ]);
    expect(checkIndicatorJson([])).toEqual(['the indicator is a JSON object: { "title": "...", "plots": [...] }.']);
    expect(message(() => defineIndicatorFromJson({ title: 'x', plots: [{ titel: 'a', value: 'close' }] } as never))).toBe(
      'The indicator "x" has 2 mistakes:\n- plots[0]: there is no field "titel". Did you mean "title"? The fields are: title, value, color, colorWhen, width, style.\n- plots[0]: "title" is missing.'
    );
    expect(message(() => defineIndicatorFromJson({ title: 'x', plots: [{ title: 'a', value: 'clse' }] }).metadata)).toMatch(/^plots\[0\]: formula "clse": there is no value "clse"\. Did you mean close\?/);
    expect(message(() => defineIndicatorFromJson({ title: 'x', fills: [{ between: ['A', 'B'], color: 'red' }] }).metadata)).toBe('fills[0]: there is no plot or level titled "A". The titles are: .');
    expect(message(() => defineIndicatorFromJson('{"title": "x", "plots": [ {"title": "a" "value": "close"} ]}'))).toMatch(/^The indicator is not valid JSON \(line 1, column 41\)/);
  });
});
