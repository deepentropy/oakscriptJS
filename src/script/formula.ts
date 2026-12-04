/**
 * `formula()`: a calculation written as text, the way a spreadsheet or a trading platform writes it:
 * `formula("ema(close, 5) - ema(close, 35)")`, `formula("close > sma(close, length)", { length })`. It gives the same
 * Series as the script functions (`ta.ema(close, 5).sub(ta.ema(close, 35))`), without JavaScript: `+ - * / %  ^`,
 * comparisons, `and` / `or` / `not`, `cond ? a : b`, `close[1]` for the previous bar, and the functions of
 * {@link FORMULA_FUNCTIONS}. It is read, not run as code: a text cannot do anything else than calculate.
 */
import { Series } from '../runtime/series.js';
import { ScriptError, ta, math, na as naOf, close, open, high, low, volume, hl2, hlc3, ohlc4, hlcc4, bar_index } from './index.js';

type Value = Series | number;

/** A variable of a formula: a number (a setting) or a Series (another calculation). */
export type FormulaVariables = Record<string, Value | boolean>;

// ── Tokens ───────────────────────────────────────────────────────────────────

type Token =
  | { kind: 'num'; value: number; at: number }
  | { kind: 'name'; value: string; at: number }
  | { kind: 'op'; value: string; at: number }
  | { kind: 'end'; at: number };

const OPS = ['>=', '<=', '==', '!=', '<>', '&&', '||', '+', '-', '*', '/', '%', '^', '>', '<', '=', '!', '(', ')', ',', '[', ']', '?', ':'];

function tokenize(text: string, fail: (msg: string, at: number) => never): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
    if (num) {
      out.push({ kind: 'num', value: Number(num[0]), at: i });
      i += num[0].length;
      continue;
    }
    const name = /^[A-Za-z_][\w.]*/.exec(text.slice(i));
    if (name) {
      out.push({ kind: 'name', value: name[0], at: i });
      i += name[0].length;
      continue;
    }
    const op = OPS.find((o) => text.startsWith(o, i));
    if (!op) fail(`"${ch}" is not part of a formula`, i);
    out.push({ kind: 'op', value: op, at: i });
    i += op.length;
  }
  out.push({ kind: 'end', at: text.length });
  return out;
}

// ── Syntax tree ──────────────────────────────────────────────────────────────

type Node =
  | { t: 'num'; value: number; at: number }
  | { t: 'var'; name: string; at: number }
  | { t: 'call'; name: string; args: Node[]; at: number }
  | { t: 'unary'; op: string; arg: Node; at: number }
  | { t: 'binary'; op: string; left: Node; right: Node; at: number }
  | { t: 'cond'; test: Node; then: Node; else: Node; at: number }
  | { t: 'index'; target: Node; offset: Node; at: number };

const WORD_OPS: Record<string, string> = { and: '&&', or: '||', not: '!' };

function parse(text: string, fail: (msg: string, at: number) => never): Node {
  const tokens = tokenize(text, fail);
  let k = 0;
  const peek = (): Token => tokens[k]!;
  const isOp = (...ops: string[]): boolean => {
    const t = peek();
    if (t.kind === 'op') return ops.includes(t.value);
    return t.kind === 'name' && ops.includes(WORD_OPS[t.value.toLowerCase()] ?? '');
  };
  const take = (): Token => tokens[k++]!;
  const opOf = (t: Token): string => (t.kind === 'op' ? t.value : WORD_OPS[(t as { value: string }).value.toLowerCase()]!);
  const expect = (op: string, what: string): void => {
    const t = peek();
    if (t.kind !== 'op' || t.value !== op) fail(`${what} is missing`, t.at);
    k++;
  };

  const expr = (): Node => {
    const test = or();
    if (!isOp('?')) return test;
    const at = take().at;
    const then = expr();
    expect(':', 'the ":" of "condition ? value if true : value if false"');
    return { t: 'cond', test, then, else: expr(), at };
  };
  const binary = (next: () => Node, ops: string[]) => (): Node => {
    let left = next();
    while (isOp(...ops)) {
      const t = take();
      left = { t: 'binary', op: opOf(t), left, right: next(), at: t.at };
    }
    return left;
  };
  const not = (): Node => {
    if (isOp('!')) {
      const t = take();
      return { t: 'unary', op: '!', arg: not(), at: t.at };
    }
    return compare();
  };
  const unary = (): Node => {
    if (isOp('-', '+')) {
      const t = take();
      const arg = unary();
      return t.kind === 'op' && t.value === '+' ? arg : { t: 'unary', op: '-', arg, at: t.at };
    }
    return power();
  };
  const power = (): Node => {
    const base = postfix();
    if (!isOp('^')) return base;
    const t = take();
    return { t: 'binary', op: '^', left: base, right: unary(), at: t.at };
  };
  const postfix = (): Node => {
    let node = primary();
    while (isOp('[')) {
      const t = take();
      const offset = expr();
      expect(']', 'the closing "]"');
      node = { t: 'index', target: node, offset, at: t.at };
    }
    return node;
  };
  const primary = (): Node => {
    const t = take();
    if (t.kind === 'num') return { t: 'num', value: t.value, at: t.at };
    if (t.kind === 'name') {
      const lower = t.value.toLowerCase();
      if (lower === 'true') return { t: 'num', value: 1, at: t.at };
      if (lower === 'false') return { t: 'num', value: 0, at: t.at };
      if (isOp('(')) {
        take();
        const args: Node[] = [];
        if (!isOp(')')) {
          args.push(expr());
          while (isOp(',')) {
            take();
            args.push(expr());
          }
        }
        expect(')', `a "," between the arguments of ${t.value}( or its closing ")"`);
        return { t: 'call', name: t.value, args, at: t.at };
      }
      return { t: 'var', name: t.value, at: t.at };
    }
    if (t.kind === 'op' && t.value === '(') {
      const inner = expr();
      expect(')', 'a closing ")"');
      return inner;
    }
    if (t.kind === 'end') return fail('the formula ends too early: a value is missing', t.at);
    return fail(`a value is expected before "${t.value}"`, t.at);
  };
  const and = binary(not, ['&&']);
  const or = binary(and, ['||']);
  const additive = binary(() => multiplicative(), ['+', '-']);
  const multiplicative = binary(unary, ['*', '/', '%']);
  const compare = (): Node => {
    const left = additive();
    if (!isOp('>', '<', '>=', '<=', '==', '!=', '<>', '=')) return left;
    const t = take();
    const op = t.kind === 'op' && t.value === '=' ? '==' : t.kind === 'op' && t.value === '<>' ? '!=' : opOf(t);
    return { t: 'binary', op, left, right: additive(), at: t.at };
  };

  const tree = expr();
  const rest = peek();
  if (rest.kind !== 'end') fail(`unexpected "${rest.kind === 'op' || rest.kind === 'name' ? rest.value : String(rest.kind === 'num' ? rest.value : '')}": an operator such as + or * may be missing before it`, rest.at);
  return tree;
}

// ── Functions ────────────────────────────────────────────────────────────────

const constant = (n: number): Series => Series.constant(close.barData, n);
const series = (v: Value): Series => (typeof v === 'number' ? constant(v) : v);

interface FormulaFunction {
  /** How it is written, e.g. "sma(source, length)". */
  usage: string;
  /** What it gives, in plain words. */
  help: string;
  /** Number of arguments: [minimum, maximum]. */
  args: [number, number];
  /** Arguments that must be a fixed number (a length), by position. */
  numbers?: number[];
  run: (a: Value[]) => Value;
}

const ma = (fn: (s: Series, n: number) => Series, name: string, help: string): FormulaFunction => ({
  usage: `${name}(source, length)`,
  help,
  args: [2, 2],
  numbers: [1],
  run: (a) => fn(series(a[0]!), a[1] as number),
});

const mathFn = (name: keyof typeof Math & string, help: string): FormulaFunction => ({
  usage: `${name}(x)`,
  help,
  args: [1, 1],
  run: (a) => (typeof a[0] === 'number' ? (Math[name] as (x: number) => number)(a[0]) : (math as unknown as Record<string, (x: Series) => Series>)[name]!(a[0]!)),
});

/** The functions a formula can call (lowercase names; a formula may write them in any case). */
export const FORMULA_FUNCTIONS: Record<string, FormulaFunction> = {
  sma: ma((s, n) => ta.sma(s, n), 'sma', 'simple moving average'),
  average: ma((s, n) => ta.sma(s, n), 'average', 'simple moving average (same as sma)'),
  ema: ma((s, n) => ta.ema(s, n), 'ema', 'exponential moving average'),
  wma: ma((s, n) => ta.wma(s, n), 'wma', 'weighted moving average'),
  rma: ma((s, n) => ta.rma(s, n), 'rma', "Wilder's moving average (the RSI's smoothing)"),
  hma: ma((s, n) => ta.hma(s, n), 'hma', 'Hull moving average'),
  vwma: ma((s, n) => ta.vwma(s, n), 'vwma', 'volume-weighted moving average'),
  rsi: ma((s, n) => ta.rsi(s, n), 'rsi', 'relative strength index (0 to 100)'),
  stdev: ma((s, n) => ta.stdev(s, n), 'stdev', 'standard deviation'),
  cci: ma((s, n) => ta.cci(s, n), 'cci', 'commodity channel index'),
  mfi: ma((s, n) => ta.mfi(s, n), 'mfi', 'money flow index (uses the volume)'),
  linreg: { usage: 'linreg(source, length)', help: 'linear regression value on the last bar', args: [2, 2], numbers: [1], run: (a) => ta.linreg(series(a[0]!), a[1] as number, 0) },
  sum: ma((s, n) => math.sum(s, n) as Series, 'sum', 'sum of the last `length` values'),
  highest: { usage: 'highest(source, length)', help: 'highest value of the last `length` bars', args: [2, 2], numbers: [1], run: (a) => ta.highest(series(a[0]!), a[1] as number) },
  lowest: { usage: 'lowest(source, length)', help: 'lowest value of the last `length` bars', args: [2, 2], numbers: [1], run: (a) => ta.lowest(series(a[0]!), a[1] as number) },
  atr: { usage: 'atr(length)', help: 'average true range', args: [1, 1], numbers: [0], run: (a) => ta.atr(a[0] as number) },
  tr: { usage: 'tr()', help: 'true range', args: [0, 0], run: () => ta.tr(true) },
  change: { usage: 'change(source, bars = 1)', help: 'difference with the value `bars` bars before', args: [1, 2], numbers: [1], run: (a) => ta.change(series(a[0]!), (a[1] as number) ?? 1) },
  roc: { usage: 'roc(source, bars)', help: 'rate of change in percent', args: [2, 2], numbers: [1], run: (a) => ta.roc(series(a[0]!), a[1] as number) },
  previous: { usage: 'previous(source, bars = 1)', help: 'the value `bars` bars before (same as source[bars])', args: [1, 2], numbers: [1], run: (a) => offset(a[0]!, (a[1] as number) ?? 1) },
  crossover: { usage: 'crossover(a, b)', help: '1 on the bar where a crosses above b', args: [2, 2], run: (a) => ta.crossover(series(a[0]!), a[1]!) },
  crossunder: { usage: 'crossunder(a, b)', help: '1 on the bar where a crosses below b', args: [2, 2], run: (a) => ta.crossunder(series(a[0]!), a[1]!) },
  crossesabove: { usage: 'crossesAbove(a, b)', help: 'same as crossover', args: [2, 2], run: (a) => ta.crossover(series(a[0]!), a[1]!) },
  crossesbelow: { usage: 'crossesBelow(a, b)', help: 'same as crossunder', args: [2, 2], run: (a) => ta.crossunder(series(a[0]!), a[1]!) },
  cross: { usage: 'cross(a, b)', help: '1 on the bar where a and b cross either way', args: [2, 2], run: (a) => ta.cross(series(a[0]!), series(a[1]!)) },
  rising: { usage: 'rising(source, bars)', help: '1 when the value rose on each of the last `bars` bars', args: [2, 2], numbers: [1], run: (a) => ta.rising(series(a[0]!), a[1] as number) },
  falling: { usage: 'falling(source, bars)', help: '1 when the value fell on each of the last `bars` bars', args: [2, 2], numbers: [1], run: (a) => ta.falling(series(a[0]!), a[1] as number) },
  abs: mathFn('abs', 'value without its sign'),
  sqrt: mathFn('sqrt', 'square root'),
  log: mathFn('log', 'natural logarithm'),
  exp: mathFn('exp', 'e to the power x'),
  round: mathFn('round', 'nearest whole number'),
  floor: mathFn('floor', 'whole number below'),
  ceil: mathFn('ceil', 'whole number above'),
  sign: mathFn('sign', '1, 0 or -1'),
  pow: { usage: 'pow(x, y)', help: 'x to the power y (also x ^ y)', args: [2, 2], run: (a) => arith('^', a[0]!, a[1]!) },
  max: { usage: 'max(a, b, ...)', help: 'the largest value', args: [2, 10], run: (a) => a.reduce((x, y) => (typeof x === 'number' && typeof y === 'number' ? Math.max(x, y) : (math.max(x as Series, y as Series) as Series))) },
  min: { usage: 'min(a, b, ...)', help: 'the smallest value', args: [2, 10], run: (a) => a.reduce((x, y) => (typeof x === 'number' && typeof y === 'number' ? Math.min(x, y) : (math.min(x as Series, y as Series) as Series))) },
  nz: { usage: 'nz(x, replacement = 0)', help: 'x, or the replacement where x has no value', args: [1, 2], run: (a) => (typeof a[0] === 'number' ? (Number.isNaN(a[0]) ? ((a[1] as number) ?? 0) : a[0]) : (naOf(a[0]!) as Series).iff(a[1] ?? 0, a[0]!)) },
  na: { usage: 'na(x)', help: '1 where x has no value', args: [1, 1], run: (a) => (typeof a[0] === 'number' ? Number(Number.isNaN(a[0])) : (naOf(a[0]!) as Series)) },
  iff: { usage: 'iff(condition, a, b)', help: 'a where the condition is true, else b', args: [3, 3], run: (a) => cond(a[0]!, a[1]!, a[2]!) },
};

// ── Evaluation ───────────────────────────────────────────────────────────────

const BUILTINS: Record<string, () => Series> = {
  open: () => open,
  high: () => high,
  low: () => low,
  close: () => close,
  volume: () => volume,
  hl2: () => hl2,
  hlc3: () => hlc3,
  ohlc4: () => ohlc4,
  hlcc4: () => hlcc4,
  bar_index: () => bar_index,
};

function offset(v: Value, n: number): Value {
  if (typeof v === 'number') return v;
  return v.offset(n);
}

function truth(v: Value): Value {
  return typeof v === 'number' ? Number(v !== 0 && !Number.isNaN(v)) : v.neq(0).and((naOf(v) as Series).not());
}

function cond(test: Value, a: Value, b: Value): Value {
  if (typeof test === 'number') return test !== 0 && !Number.isNaN(test) ? a : b;
  return test.iff(a, b);
}

function arith(op: string, a: Value, b: Value): Value {
  if (typeof a === 'number' && typeof b === 'number') {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return a / b;
      case '%': return a % b;
      case '^': return a ** b;
      case '>': return Number(a > b);
      case '<': return Number(a < b);
      case '>=': return Number(a >= b);
      case '<=': return Number(a <= b);
      case '==': return Number(a === b);
      case '!=': return Number(a !== b);
      case '&&': return Number(Boolean(truth(a)) && Boolean(truth(b)));
      case '||': return Number(Boolean(truth(a)) || Boolean(truth(b)));
    }
  }
  const s = series(a);
  switch (op) {
    case '+': return s.add(b);
    case '-': return s.sub(b);
    case '*': return s.mul(b);
    case '/': return s.div(b);
    case '%': return s.mod(b);
    case '^': return s.pow(b);
    case '>': return s.gt(b);
    case '<': return s.lt(b);
    case '>=': return s.gte(b);
    case '<=': return s.lte(b);
    case '==': return s.eq(b);
    case '!=': return s.neq(b);
    case '&&': return series(truth(a)).and(truth(b));
    case '||': return series(truth(a)).or(truth(b));
  }
  throw new Error(`formula: operator ${op}`);
}

/** Closest names (spelling mistakes). */
function near(name: string, names: string[]): string[] {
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
  return names.map((k) => ({ k, d: dist(n, k.toLowerCase()) })).filter(({ d }) => d <= Math.max(1, Math.floor(n.length / 3))).sort((a, b) => a.d - b.d).slice(0, 3).map(({ k }) => k);
}

/**
 * The Series a formula written as text gives, e.g. a formula a user typed in a setting. A condition gives 1 where it
 * is true and 0 where it is false. A mistake throws an error that shows where it is.
 * @param text - The formula: prices (open, high, low, close, volume, hl2, hlc3, ohlc4, hlcc4, bar_index), numbers,
 *   operators and functions such as `sma(close, 20)` or `rsi(close, length) > 70`.
 * @param variables - Other names the formula can use: numbers (settings) or Series (other calculations).
 *   Default: `{}`.
 * @returns Series of the formula's values.
 * @example
 * ```js
 * const length = input.int(14, "Length");
 * plot(formula("rsi(close, length) - 50", { length }), "Centered RSI");
 * ```
 */
export function formula(text: string, variables: FormulaVariables = {}): Series {
  const v = evaluateFormula(text, variables);
  return typeof v === 'number' ? constant(v) : v;
}

/**
 * Like {@link formula}, but gives a number when the formula uses no Series (`"length * 2"`).
 * @param text - The formula.
 * @param variables - Other names the formula can use: numbers or Series. Default: `{}`.
 * @returns A Series, or a number for a formula without Series.
 * @example
 * ```js
 * const length = input.int(10, "Length");
 * const slow = evaluateFormula("length * 2", { length });
 * ```
 */
export function evaluateFormula(text: string, variables: FormulaVariables = {}): Series | number {
  if (typeof text !== 'string' || !text.trim()) throw new ScriptError('formula(): write the calculation as a text, e.g. formula("ema(close, 5) - ema(close, 35)").');
  const fail = (msg: string, at: number): never => {
    throw new ScriptError(`formula "${text}": ${msg}${/[.?]$/.test(msg) ? '' : '.'}\n  ${text}\n  ${' '.repeat(at)}^`);
  };
  const vars = new Map<string, Value>();
  for (const [name, value] of Object.entries(variables)) {
    if (typeof value === 'boolean') vars.set(name, Number(value));
    else if (typeof value === 'number' || value instanceof Series) vars.set(name, value);
    else fail(`the variable "${name}" is a ${typeof value}; a formula variable is a number or a Series`, 0);
  }
  const lookup = (name: string, at: number): Value => {
    if (vars.has(name)) return vars.get(name)!;
    const lower = name.toLowerCase();
    for (const [k, v] of vars) if (k.toLowerCase() === lower) return v;
    const builtin = BUILTINS[lower];
    if (builtin) return builtin();
    if (FORMULA_FUNCTIONS[lower]) return fail(`${name} is a function: write ${FORMULA_FUNCTIONS[lower]!.usage}`, at);
    const known = [...vars.keys(), ...Object.keys(BUILTINS)];
    const similar = near(name, known);
    return fail(`there is no value "${name}"` + (similar.length ? `. Did you mean ${similar.join(', ')}?` : `. The values are: ${known.join(', ')}`), at);
  };
  const run = (node: Node): Value => {
    switch (node.t) {
      case 'num':
        return node.value;
      case 'var':
        return lookup(node.name, node.at);
      case 'unary': {
        const x = run(node.arg);
        if (node.op === '-') return typeof x === 'number' ? -x : x.neg();
        const t = truth(x);
        return typeof t === 'number' ? Number(!t) : t.not();
      }
      case 'binary':
        return arith(node.op, run(node.left), run(node.right));
      case 'cond':
        return cond(run(node.test), run(node.then), run(node.else));
      case 'index': {
        const n = run(node.offset);
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) fail('the number of bars back in [ ] is a whole number, 0 or more, e.g. close[1]', node.at);
        return offset(run(node.target), n as number);
      }
      case 'call': {
        const fn = FORMULA_FUNCTIONS[node.name.toLowerCase()];
        if (!fn) {
          const similar = near(node.name, Object.keys(FORMULA_FUNCTIONS));
          return fail(`there is no function "${node.name}"` + (similar.length ? `. Did you mean ${similar.join(', ')}?` : ''), node.at);
        }
        const [min, max] = fn.args;
        if (node.args.length < min || node.args.length > max) fail(`write ${fn.usage}`, node.at);
        const args = node.args.map(run);
        for (const k of fn.numbers ?? []) {
          const x = args[k];
          if (x !== undefined && (typeof x !== 'number' || !Number.isFinite(x) || x <= 0 || !Number.isInteger(x))) {
            fail(`in ${fn.usage}, argument ${k + 1} is a fixed whole number above 0 (a setting or a number), not a calculation`, node.args[k]!.at);
          }
        }
        return fn.run(args);
      }
    }
  };
  return run(parse(text, fail));
}
