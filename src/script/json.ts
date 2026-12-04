/**
 * Indicators described in JSON, without code: the settings, the calculations as formulas (see `formula()`), what to
 * draw and when to signal. `defineIndicatorFromJson(spec)` makes a ready-to-use indicator of it (`defineIndicator`).
 * Not a PineScript feature.
 */
import { Series } from '../runtime/series.js';
import { isColorText } from '../color/parse.js';
import {
  ScriptError,
  indicator,
  input,
  plot,
  hline,
  fill,
  plotshape,
  bgcolor,
  barcolor,
  alertcondition,
  color,
  close,
  type PlotHandle,
} from './index.js';
import { evaluateFormula, type FormulaVariables } from './formula.js';
import { defineIndicator, type DefineIndicatorOptions, type IndicatorDefinition } from './define.js';

/** A setting: its default value alone (`14`, `true`, `"EMA"`), or the default with its details. */
export type JsonInput =
  | number
  | boolean
  | string
  | {
      default: number | boolean | string;
      title?: string;
      /** 'int', 'float', 'bool', 'text', 'source' (a price: "close", "hl2"...) or 'color'; default: from the default value. */
      type?: 'int' | 'float' | 'bool' | 'text' | 'source' | 'color';
      min?: number;
      max?: number;
      step?: number;
      /** The values to choose from. */
      options?: Array<string | number>;
      tooltip?: string;
      group?: string;
    };

/** A colour: a name ("red", "teal"...), "#ff0000" or "rgba(255, 0, 0, 0.5)". */
export type JsonColor = string;

export interface JsonPlot {
  title: string;
  /** The formula of the line. */
  value: string;
  color?: JsonColor;
  /** A colour where a formula is true, e.g. { "when": "value > value[1]", "color": "green", "else": "red" }. */
  colorWhen?: { when: string; color: JsonColor; else?: JsonColor };
  width?: number;
  style?: 'line' | 'histogram' | 'columns' | 'area' | 'circles' | 'stepline' | 'cross';
}

export interface JsonLevel {
  title?: string;
  value: number;
  color?: JsonColor;
  style?: 'solid' | 'dashed' | 'dotted';
}

export interface JsonFill {
  /** The titles of two plots, or of two levels. */
  between: [string, string];
  color: JsonColor;
  /** 0 (invisible) to 1 (solid); default 0.15. */
  opacity?: number;
}

export interface JsonSignal {
  title: string;
  /** The formula of the condition. */
  when: string;
  shape?: 'triangleup' | 'triangledown' | 'arrowup' | 'arrowdown' | 'circle' | 'square' | 'diamond' | 'cross' | 'xcross' | 'flag' | 'labelup' | 'labeldown';
  /** Where it is drawn: 'above' or 'below' the bar, at the 'top' or 'bottom' of the pane. */
  position?: 'above' | 'below' | 'top' | 'bottom';
  color?: JsonColor;
  text?: string;
  size?: 'tiny' | 'small' | 'normal' | 'large' | 'huge';
  /** An alert an app can offer: true (the title as message) or the message. */
  alert?: boolean | string;
}

export interface JsonColorRule {
  title?: string;
  when: string;
  color: JsonColor;
  /** 0 (invisible) to 1 (solid); default 1 for bar colours, 0.15 for backgrounds. */
  opacity?: number;
}

/** An indicator in JSON. */
export interface IndicatorJson {
  /** Optional, for editors: the JSON schema. */
  $schema?: string;
  title: string;
  shortTitle?: string;
  /** 'price' (on the price chart), 'separate' (its own pane) or 'auto' (default: chosen from the values). */
  pane?: 'price' | 'separate' | 'auto';
  /** The settings, by id: the names the formulas use and the names of the values given to `calculate`. */
  inputs?: Record<string, JsonInput>;
  /** Named calculations, in order: each formula can use the settings and the values before it. */
  values?: Record<string, string>;
  plots?: JsonPlot[];
  levels?: JsonLevel[];
  fills?: JsonFill[];
  signals?: JsonSignal[];
  background?: JsonColorRule[];
  barColors?: JsonColorRule[];
}

// ── Checks ───────────────────────────────────────────────────────────────────

const KEYS: Record<string, readonly string[]> = {
  indicator: ['$schema', 'title', 'shortTitle', 'pane', 'inputs', 'values', 'plots', 'levels', 'fills', 'signals', 'background', 'barColors'],
  input: ['default', 'title', 'type', 'min', 'max', 'step', 'options', 'tooltip', 'group'],
  plot: ['title', 'value', 'color', 'colorWhen', 'width', 'style'],
  colorWhen: ['when', 'color', 'else'],
  level: ['title', 'value', 'color', 'style'],
  fill: ['between', 'color', 'opacity'],
  signal: ['title', 'when', 'shape', 'position', 'color', 'text', 'size', 'alert'],
  rule: ['title', 'when', 'color', 'opacity'],
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function closest(name: string, names: readonly string[]): string | undefined {
  const n = name.toLowerCase();
  let best: string | undefined;
  let bestD = Infinity;
  for (const k of names) {
    const a = n;
    const b = k.toLowerCase();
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
    if (row[b.length]! < bestD) {
      bestD = row[b.length]!;
      best = k;
    }
  }
  if (bestD <= Math.max(2, Math.floor(name.length / 3))) return best;
  // a longer or shorter form of a field: "minimum" for "min"
  return names.find((k) => k.length >= 3 && (n.startsWith(k.toLowerCase()) || k.toLowerCase().startsWith(n)));
}

class Checker {
  readonly errors: string[] = [];
  error(where: string, msg: string): void {
    this.errors.push(`${where}: ${msg}`);
  }
  keys(where: string, o: Record<string, unknown>, kind: string, required: string[] = []): void {
    for (const k of Object.keys(o)) {
      if (KEYS[kind]!.includes(k)) continue;
      const near = closest(k, KEYS[kind]!);
      this.error(where, `there is no field "${k}".` + (near ? ` Did you mean "${near}"?` : '') + ` The fields are: ${KEYS[kind]!.join(', ')}.`);
    }
    for (const k of required) if (o[k] === undefined) this.error(where, `"${k}" is missing.`);
  }
  text(where: string, v: unknown, name: string): void {
    if (v !== undefined && (typeof v !== 'string' || !v.trim())) this.error(where, `"${name}" is a text.`);
  }
  oneOf(where: string, v: unknown, name: string, list: readonly string[]): void {
    if (v !== undefined && !list.includes(v as string)) this.error(where, `"${name}" is one of ${list.map((x) => `"${x}"`).join(', ')}, got ${JSON.stringify(v)}.`);
  }
  color(where: string, v: unknown, name: string): void {
    if (v !== undefined && colorOf(v) === undefined) {
      this.error(where, `"${name}" ${JSON.stringify(v)} is not a colour: write a name (${COLOR_NAMES.join(', ')}), "#ff0000" or "rgba(255, 0, 0, 0.5)".`);
    }
  }
  opacity(where: string, v: unknown): void {
    if (v !== undefined && !(typeof v === 'number' && v >= 0 && v <= 1)) this.error(where, `"opacity" is from 0 (invisible) to 1 (solid), got ${JSON.stringify(v)}.`);
  }
}

const COLOR_NAMES = ['aqua', 'black', 'blue', 'fuchsia', 'gray', 'green', 'lime', 'maroon', 'navy', 'olive', 'orange', 'purple', 'red', 'silver', 'teal', 'white', 'yellow'];
const SHAPES = ['triangleup', 'triangledown', 'arrowup', 'arrowdown', 'circle', 'square', 'diamond', 'cross', 'xcross', 'flag', 'labelup', 'labeldown'];
const POSITIONS: Record<string, string> = { above: 'abovebar', below: 'belowbar', top: 'top', bottom: 'bottom' };
const STYLES = ['line', 'histogram', 'columns', 'area', 'circles', 'stepline', 'cross'];
const SOURCES = ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4'];

function colorOf(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const name = v.trim().toLowerCase();
  if (COLOR_NAMES.includes(name)) return (color as unknown as Record<string, string>)[name];
  return isColorText(v) ? v.trim() : undefined;
}

/**
 * Host-side: the mistakes of an indicator in JSON, one message each ("plots[1]: "value" is missing."); empty when
 * there are none. The formulas are checked when the indicator runs. A script does not call it.
 * @param spec - The indicator in JSON, as parsed (an object).
 * @returns One message per mistake.
 */
export function checkIndicatorJson(spec: unknown): string[] {
  const c = new Checker();
  if (!isObject(spec)) return ['the indicator is a JSON object: { "title": "...", "plots": [...] }.'];
  c.keys('indicator', spec, 'indicator', ['title']);
  c.text('indicator', spec.title, 'title');
  c.text('indicator', spec.shortTitle, 'shortTitle');
  c.oneOf('indicator', spec.pane, 'pane', ['price', 'separate', 'auto']);
  const names = new Set<string>();
  const name = (where: string, id: string): void => {
    if (!/^[A-Za-z_]\w*$/.test(id)) c.error(where, `the name "${id}" has letters, digits and _ only, and does not start with a digit.`);
    if (names.has(id)) c.error(where, `the name "${id}" is used twice.`);
    names.add(id);
  };
  if (spec.inputs !== undefined) {
    if (!isObject(spec.inputs)) c.error('inputs', 'the settings are an object: { "length": 14 }.');
    else
      for (const [id, v] of Object.entries(spec.inputs)) {
        const where = `inputs.${id}`;
        name(where, id);
        if (isObject(v)) {
          c.keys(where, v, 'input', ['default']);
          c.oneOf(where, v.type, 'type', ['int', 'float', 'bool', 'text', 'source', 'color']);
          if (v.type === 'source' && !SOURCES.includes(v.default as string)) c.error(where, `a source is one of ${SOURCES.join(', ')}.`);
          if (v.type === 'color') c.color(where, v.default, 'default');
          if (v.options !== undefined && (!Array.isArray(v.options) || !v.options.includes(v.default as string))) c.error(where, '"options" is a list that holds the default.');
          for (const k of ['min', 'max', 'step'] as const) if (v[k] !== undefined && typeof v[k] !== 'number') c.error(where, `"${k}" is a number.`);
        } else if (!['number', 'boolean', 'string'].includes(typeof v)) {
          c.error(where, 'a setting is a number, true / false, a text, or { "default": ..., "title": ... }.');
        }
      }
  }
  if (spec.values !== undefined) {
    if (!isObject(spec.values)) c.error('values', 'the values are an object of formulas: { "fast": "ema(close, 9)" }.');
    else
      for (const [id, f] of Object.entries(spec.values)) {
        name(`values.${id}`, id);
        c.text(`values.${id}`, f, 'formula');
      }
  }
  const list = (key: string, check: (where: string, o: Record<string, unknown>) => void): void => {
    const v = spec[key];
    if (v === undefined) return;
    if (!Array.isArray(v)) return c.error(key, 'is a list: [ { ... }, { ... } ].');
    v.forEach((o, k) => (isObject(o) ? check(`${key}[${k}]`, o) : c.error(`${key}[${k}]`, 'is an object { ... }.')));
  };
  list('plots', (w, o) => {
    c.keys(w, o, 'plot', ['title', 'value']);
    c.text(w, o.title, 'title');
    c.text(w, o.value, 'value');
    c.color(w, o.color, 'color');
    c.oneOf(w, o.style, 'style', STYLES);
    if (o.width !== undefined && !(typeof o.width === 'number' && o.width >= 1 && o.width <= 4)) c.error(w, '"width" is 1 to 4.');
    if (o.colorWhen !== undefined) {
      if (!isObject(o.colorWhen)) c.error(w, '"colorWhen" is { "when": "...", "color": "...", "else": "..." }.');
      else {
        c.keys(`${w}.colorWhen`, o.colorWhen, 'colorWhen', ['when', 'color']);
        c.color(`${w}.colorWhen`, o.colorWhen.color, 'color');
        c.color(`${w}.colorWhen`, o.colorWhen.else, 'else');
      }
    }
  });
  list('levels', (w, o) => {
    c.keys(w, o, 'level', ['value']);
    if (o.value !== undefined && typeof o.value !== 'number') c.error(w, '"value" is a number.');
    c.color(w, o.color, 'color');
    c.oneOf(w, o.style, 'style', ['solid', 'dashed', 'dotted']);
  });
  list('fills', (w, o) => {
    c.keys(w, o, 'fill', ['between', 'color']);
    if (o.between !== undefined && !(Array.isArray(o.between) && o.between.length === 2 && o.between.every((x) => typeof x === 'string'))) {
      c.error(w, '"between" is the titles of two plots or two levels: ["Upper", "Lower"].');
    }
    c.color(w, o.color, 'color');
    c.opacity(w, o.opacity);
  });
  list('signals', (w, o) => {
    c.keys(w, o, 'signal', ['title', 'when']);
    c.text(w, o.when, 'when');
    c.oneOf(w, o.shape, 'shape', SHAPES);
    c.oneOf(w, o.position, 'position', Object.keys(POSITIONS));
    c.oneOf(w, o.size, 'size', ['tiny', 'small', 'normal', 'large', 'huge']);
    c.color(w, o.color, 'color');
    if (o.alert !== undefined && typeof o.alert !== 'boolean' && typeof o.alert !== 'string') c.error(w, '"alert" is true or the alert message.');
  });
  for (const key of ['background', 'barColors']) {
    list(key, (w, o) => {
      c.keys(w, o, 'rule', ['when', 'color']);
      c.text(w, o.when, 'when');
      c.color(w, o.color, 'color');
      c.opacity(w, o.opacity);
    });
  }
  return c.errors;
}

// ── The script ───────────────────────────────────────────────────────────────

const faded = (c: string, opacity: number): string => (opacity >= 1 ? c : color.fade(c, 1 - opacity));

function declareInput(id: string, v: JsonInput): number | boolean | string | Series {
  const o = isObject(v) ? (v as Exclude<JsonInput, number | boolean | string>) : { default: v };
  const title = o.title ?? id;
  const common = { id, ...(o.tooltip ? { tooltip: o.tooltip } : {}), ...(o.group ? { group: o.group } : {}) };
  const d = o.default;
  const type = o.type ?? (typeof d === 'boolean' ? 'bool' : typeof d === 'number' ? (Number.isInteger(d) && !(o.step && !Number.isInteger(o.step)) ? 'int' : 'float') : 'text');
  const numeric = { ...common, ...(o.min !== undefined ? { minval: o.min } : {}), ...(o.max !== undefined ? { maxval: o.max } : {}), ...(o.step !== undefined ? { step: o.step } : {}), ...(o.options ? { options: o.options as number[] } : {}) };
  switch (type) {
    case 'int':
      return input.int(d as number, title, numeric);
    case 'float':
      return input.float(d as number, title, numeric);
    case 'bool':
      return input.bool(d as boolean, title, common);
    case 'source':
      return input.source(d as string, title, common);
    case 'color':
      return input.color(colorOf(d)!, title, common);
    default:
      return input.string(String(d), title, { ...common, ...(o.options ? { options: o.options.map(String) } : {}) });
  }
}

/**
 * Host-side: the script body of an indicator in JSON (for `executeScript`, or a host's own runner). A script does not
 * call it.
 * @param spec - The indicator in JSON: an object, or its text.
 * @returns The script body. Throws on a mistake in the JSON.
 */
export function indicatorBodyFromJson(spec: IndicatorJson | string): () => void {
  const parsed = parseSpec(spec);
  const errors = checkIndicatorJson(parsed);
  if (errors.length) throw new ScriptError(`The indicator "${(parsed as { title?: string }).title ?? '?'}" has ${errors.length === 1 ? 'a mistake' : `${errors.length} mistakes`}:\n- ${errors.join('\n- ')}`);
  const s = parsed as IndicatorJson;
  return () => {
    indicator(s.title, { ...(s.shortTitle ? { shorttitle: s.shortTitle } : {}), pane: s.pane ?? 'auto' });
    const vars: FormulaVariables = {};
    const asVar = (v: number | boolean | string | Series): number | boolean | Series | undefined => (typeof v === 'string' ? undefined : v);
    const texts: Record<string, string> = {};
    for (const [id, v] of Object.entries(s.inputs ?? {})) {
      const value = declareInput(id, v);
      const x = asVar(value);
      if (x !== undefined) vars[id] = x;
      else texts[id] = value as string;
    }
    // a text setting is only compared in a formula (mode == "EMA"): the comparison is replaced by 1 or 0
    const calc = (text: string, where: string): Series | number => {
      try {
        return evaluateFormula(withTexts(text, texts), vars);
      } catch (err) {
        if (err instanceof ScriptError) throw new ScriptError(`${where}: ${err.message}`);
        throw err;
      }
    };
    for (const [id, f] of Object.entries(s.values ?? {})) vars[id] = calc(f, `values.${id}`);
    const handles = new Map<string, PlotHandle>();
    (s.plots ?? []).forEach((p, k) => {
      const value = calc(p.value, `plots[${k}]`);
      const fixed = p.color !== undefined ? colorOf(p.color) : undefined;
      const perBar = p.colorWhen ? color.when(asSeriesOf(calc(p.colorWhen.when, `plots[${k}].colorWhen`)), colorOf(p.colorWhen.color)!, p.colorWhen.else !== undefined ? colorOf(p.colorWhen.else) : undefined) : undefined;
      const style = p.style === 'stepline' ? 'stepline' : p.style;
      handles.set(p.title, plot(value, p.title, { ...(perBar ? { color: perBar as string[] } : fixed ? { color: fixed } : {}), ...(p.width ? { linewidth: p.width } : {}), ...(style ? { style } : {}) }));
      vars[slugName(p.title)] ??= value as Series;
    });
    (s.levels ?? []).forEach((l) => {
      const title = l.title ?? String(l.value);
      handles.set(title, hline(l.value, title, { ...(l.color ? { color: colorOf(l.color) } : {}), ...(l.style ? { linestyle: l.style } : {}) }));
    });
    (s.fills ?? []).forEach((f, k) => {
      const [a, b] = f.between.map((t) => {
        const h = handles.get(t);
        if (!h) throw new ScriptError(`fills[${k}]: there is no plot or level titled "${t}". The titles are: ${[...handles.keys()].join(', ')}.`);
        return h;
      });
      if (a!.kind !== b!.kind) throw new ScriptError(`fills[${k}]: a fill is between two plots or between two levels, not a plot and a level.`);
      fill(a!, b!, { color: faded(colorOf(f.color)!, f.opacity ?? 0.15) });
    });
    (s.signals ?? []).forEach((g, k) => {
      const when = asSeriesOf(calc(g.when, `signals[${k}]`));
      const position = POSITIONS[g.position ?? 'below']!;
      const shape = g.shape ?? (position === 'abovebar' || position === 'top' ? 'triangledown' : 'triangleup');
      plotshape(when, g.title, {
        style: shape as never,
        location: position as never,
        ...(g.color ? { color: colorOf(g.color) } : {}),
        ...(g.text ? { text: g.text } : {}),
        ...(g.size ? { size: g.size as never } : {}),
      });
      if (g.alert) alertcondition(when, g.title, typeof g.alert === 'string' ? g.alert : g.title);
    });
    (s.background ?? []).forEach((r, k) => {
      bgcolor(color.when(asSeriesOf(calc(r.when, `background[${k}]`)), faded(colorOf(r.color)!, r.opacity ?? 0.15)), { ...(r.title ? { title: r.title } : {}) });
    });
    (s.barColors ?? []).forEach((r, k) => {
      barcolor(color.when(asSeriesOf(calc(r.when, `barColors[${k}]`)), faded(colorOf(r.color)!, r.opacity ?? 1)), { ...(r.title ? { title: r.title } : {}) });
    });
  };
}

/** A plot title as a formula name: "Fast MA" gives fast_ma. */
const slugName = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, '_$1') || 'plot';

/** A condition that gives a number (no Series used) as a Series. */
function asSeriesOf(v: Series | number): Series {
  return typeof v === 'number' ? Series.constant(close.barData, v) : v;
}

/** A text setting compared in a formula (`mode == "EMA"`): the comparison becomes 1 or 0. */
function withTexts(text: string, texts: Record<string, string>): string {
  return text.replace(/\b([A-Za-z_]\w*)\s*(==|!=|=)\s*"([^"]*)"/g, (all, id: string, op: string, value: string) => {
    if (!(id in texts)) return all;
    const same = texts[id] === value;
    return op === '!=' ? (same ? '0' : '1') : same ? '1' : '0';
  });
}

function parseSpec(spec: IndicatorJson | string): unknown {
  if (typeof spec !== 'string') return spec;
  try {
    return JSON.parse(spec);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const pos = /position (\d+)/.exec(msg);
    let where = '';
    if (pos) {
      const before = spec.slice(0, Number(pos[1]));
      where = ` (line ${before.split('\n').length}, column ${before.length - before.lastIndexOf('\n')})`;
    }
    throw new ScriptError(`The indicator is not valid JSON${where}: ${msg}. Check the commas between fields and the double quotes around names and texts.`);
  }
}

/**
 * Host-side: an indicator described in JSON (an object or its text), ready to use: the same as `defineIndicator` of
 * its script. A script does not call it.
 *
 * ```js
 * const cross = defineIndicatorFromJson({
 *   title: 'Average cross',
 *   inputs: { fast: 9, slow: 21 },
 *   values: { fastLine: 'ema(close, fast)', slowLine: 'ema(close, slow)' },
 *   plots: [{ title: 'Fast', value: 'fastLine', color: 'teal' }, { title: 'Slow', value: 'slowLine', color: 'orange' }],
 *   signals: [{ title: 'Buy', when: 'crossover(fastLine, slowLine)', position: 'below', color: 'green', alert: true }],
 * });
 * cross.calculate(bars, { fast: 5 });
 * ```
 * @param spec - The indicator in JSON: an object, or its text.
 * @param options - Strict mode and the other run options. Default: `{}`.
 * @returns The indicator, as `defineIndicator` gives it. Throws on a mistake in the JSON.
 */
export function defineIndicatorFromJson(spec: IndicatorJson | string, options: DefineIndicatorOptions = {}): IndicatorDefinition {
  return defineIndicator(indicatorBodyFromJson(spec), options);
}
