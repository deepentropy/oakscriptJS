/**
 * defineIndicator() and strict mode: a script body made into an indicator, and the mistakes strict mode reports.
 */
import {
  defineIndicator,
  executeScript,
  createScriptRun,
  ScriptError,
  indicator,
  input,
  plot,
  hline,
  plotshape,
  bgcolor,
  eachBar,
  label,
  ta,
  close,
  color,
} from '../../src/script';
import type { Bar } from '../../src/types';

const BARS: Bar[] = Array.from({ length: 120 }, (_, i) => ({
  time: 86400 * (i + 1),
  open: 100 + Math.sin(i / 5) * 5,
  high: 106 + Math.sin(i / 5) * 5,
  low: 94 + Math.sin(i / 5) * 5,
  close: 101 + Math.sin(i / 7) * 5,
  volume: 1000 + i,
}));

const rsiBody = () => {
  indicator('My RSI', { shorttitle: 'RSI' });
  const length = input.int(14, 'Length', { minval: 1, maxval: 50 });
  const src = input.source(close, 'Source');
  const show = input.bool(true, 'Show levels');
  const mode = input.string('Fast', 'Mode', { options: ['Fast', 'Slow'] });
  plot(ta.rsi(src, mode === 'Fast' ? length : length * 2), 'RSI', { color: color.purple });
  if (show) hline(70, 'Overbought');
  plot(50, 'Middle');
};

describe('defineIndicator', () => {
  const rsi = defineIndicator(rsiBody, { onWarning: null });

  it('reads the settings from the script', () => {
    expect(rsi.id).toBe('my-rsi');
    expect(rsi.metadata).toMatchObject({ title: 'My RSI', shortTitle: 'RSI', overlay: false });
    expect(rsi.defaultInputs).toEqual({ length: 14, source: 'close', show_levels: true, mode: 'Fast' });
    expect(rsi.inputConfig.map((i) => i.id)).toEqual(['length', 'source', 'show_levels', 'mode']);
    expect(rsi.plotConfig.map((p) => [p.id, p.title])).toEqual([['plot0', 'RSI'], ['plot1', 'Middle']]);
    expect(rsi.hlineConfig.map((h) => h.price)).toEqual([70]);
  });

  it('calculates like executeScript', () => {
    const own = executeScript(rsiBody, BARS, { length: 10 });
    expect(rsi.calculate(BARS, { length: 10 })).toEqual(own.result);
    expect(rsi.run(BARS).warnings).toEqual([]);
  });

  it('plots a number as a flat line', () => {
    const middle = rsi.calculate(BARS).plots.plot1!;
    expect(middle).toHaveLength(BARS.length);
    expect(new Set(middle.map((p) => p.value))).toEqual(new Set([50]));
  });

  it('has a live run that resumes from the forming bar', () => {
    const live = rsi.createRun({ length: 10 });
    expect(live.update(BARS.slice(0, 100)).from).toBe(0);
    const next = live.update(BARS.slice(0, 101));
    expect(next.from).toBe(99);
    expect(next.plots).toEqual(rsi.calculate(BARS.slice(0, 101), { length: 10 }).plots);
  });

  it('asks for indicator() and refuses a non-function', () => {
    expect(() => defineIndicator(() => plot(close)).metadata).toThrow('start the script with indicator("Its title")');
    expect(() => defineIndicator('plot(close)' as never)).toThrow('give the script as a function');
  });

  it('reports drawings deleted over their maximum count', () => {
    const seen: string[] = [];
    const labels = defineIndicator(() => {
      indicator('Labels', { overlay: true });
      eachBar((c) => {
        label.new(c.i, c.high, 'x');
      });
    }, { onWarning: (m) => seen.push(m) });
    const run = labels.run(BARS);
    expect(run.warnings).toHaveLength(1);
    expect(run.warnings[0]).toMatch(/^\d+ labels were deleted .* raise max_labels_count in indicator\(\)/);
    expect(seen[0]).toBe(`Labels: ${run.warnings[0]}`);
  });
});

describe('strict mode', () => {
  const rsi = defineIndicator(rsiBody, { onWarning: null });
  const message = (f: () => unknown): string => {
    try {
      f();
    } catch (err) {
      expect(err).toBeInstanceOf(ScriptError);
      return (err as Error).message;
    }
    throw new Error('no error');
  };

  it('checks the input names and values', () => {
    expect(message(() => rsi.calculate(BARS, { lenght: 5 }))).toBe(
      'There is no input "lenght". Did you mean "length"? The inputs are: length, source, show_levels, mode.'
    );
    expect(message(() => rsi.calculate(BARS, { length: 500 }))).toBe('Input "Length" (length): 500 is above the maximum, 50.');
    expect(message(() => rsi.calculate(BARS, { length: 0 }))).toBe('Input "Length" (length): 0 is below the minimum, 1.');
    expect(message(() => rsi.calculate(BARS, { length: 'abc' }))).toBe('Input "Length" (length): "abc" is not a number.');
    expect(message(() => rsi.calculate(BARS, { length: 2.5 }))).toBe('Input "Length" (length): 2.5 is not a whole number.');
    expect(message(() => rsi.calculate(BARS, { show_levels: 'yes' }))).toBe('Input "Show levels" (show_levels): "yes" is not true or false.');
    expect(message(() => rsi.calculate(BARS, { mode: 'Medium' }))).toBe('Input "Mode" (mode): "Medium" is not one of the choices: "Fast", "Slow".');
    expect(message(() => rsi.calculate(BARS, { source: 'closing' }))).toMatch(/^Input "Source" \(source\): "closing" is not a price source\. The sources are: open, high/);
  });

  it('checks the options and colours of the outputs', () => {
    const run = (body: () => void) => () => executeScript(body, BARS, {}, {}, { strict: true });
    expect(message(run(() => plot(close, 'c', { colour: color.red } as never)))).toBe(
      'plot(): there is no option "colour". Did you mean "color"? The options are: offset, color, linewidth, style, linestyle, display, histbase, force_overlay, editable.'
    );
    expect(message(run(() => plot(close, 'c', { color: 'red' })))).toBe('plot(): the color "red" is a colour name: write color.red (without quotes).');
    expect(message(run(() => plot(close, 'c', { color: 'reddd' })))).toBe(
      'plot(): the color "reddd" is not a colour. Write a colour as color.red, "#ff0000" or "rgba(255, 0, 0, 0.5)".'
    );
    expect(message(run(() => hline(1, 'h', { colour: '#ff0000' } as never)))).toMatch(/^hline\(\): there is no option "colour"/);
    expect(message(run(() => plotshape(close.gt(100), 's', { text_color: '#fff' } as never)))).toMatch(/Did you mean "textcolor"\?/);
    expect(message(run(() => bgcolor('blue')))).toBe('bgcolor(): the colour "blue" is a colour name: write color.blue (without quotes).');
    // per-bar colours with na entries pass
    expect(() => run(() => plot(close, 'c', { color: color.when(close.gt(100), color.green) }))()).not.toThrow();
  });

  it('is off by default (PineScript behaviour)', () => {
    expect(() => executeScript(rsiBody, BARS, { lenght: 5, length: 500 })).not.toThrow();
    expect(() => executeScript(() => plot(close, 'c', { colour: 'x' } as never), BARS)).not.toThrow();
    expect(() => defineIndicator(rsiBody, { strict: false, onWarning: null }).calculate(BARS, { lenght: 5 })).not.toThrow();
    const live = createScriptRun(rsiBody, { lenght: 5 });
    expect(() => live.update(BARS)).not.toThrow();
  });
});
