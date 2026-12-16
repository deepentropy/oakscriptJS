# OakScriptJS Complete Guide

**The ultimate resource for using OakScriptJS - a script runtime and technical analysis library**

## Table of Contents

1. [Introduction](#introduction)
2. [For End Users: Using OakScriptJS](#for-end-users)
3. [Script API: indicators as scripts](#script-api)
4. [API Reference](#api-reference)
5. [Examples](#examples)
6. [Troubleshooting](#troubleshooting)

---

## Introduction

OakScriptJS is a simplified JavaScript/TypeScript library that provides a script runtime and the computational core of a charting script API. It focuses on **calculations and data transformations**. For pre-built indicators, see the [`lightweight-charts-indicators`](https://www.npmjs.com/package/lightweight-charts-indicators) package, built on OakScriptJS.

### Which API to use

| Need | API | Import |
|------|-----|--------|
| Write an indicator or a strategy as a script (declarations, inputs, plots, `strategy.*`) | Script API | `oakscriptjs/script` |
| Compute an indicator on plain number arrays, no chart | Array API (`taCore`, `math`, `array`...) | `oakscriptjs` |
| Chain calculations on bar data in your own code | Series API (`Series`, `ta`) | `oakscriptjs` |

The package works with `import` and `require`, in Node.js 18+, browsers and web workers.

### Bars

All APIs that take bars use this shape:

```typescript
import type { Bar } from 'oakscriptjs';

const bars: Bar[] = [
  { time: 1704067200, open: 100, high: 105, low: 99, close: 103, volume: 1200 },
  { time: 1704153600, open: 103, high: 107, low: 102, close: 106, volume: 1500 },
];
```

`time` is a UNIX time in seconds (the lightweight-charts unit). The script API also accepts milliseconds with
`executeScript(body, bars, inputs, { timeUnit: 'ms' })`. Bars are in time order, oldest first.

### Core Capabilities

**Level 1: Core Functions (Array-based)**
Pure calculation functions with the signatures of the reference language.

```typescript
import {taCore} from 'oakscriptjs';

const prices = [10, 12, 11, 13, 15];
const sma = taCore.sma(prices, 3);
```

**Level 2: Series Class**
Lazy evaluation with operator chaining.

```typescript
import { Series } from 'oakscriptjs';

const data = [/* bar data */];
const close = new Series(data, (bar) => bar.close);
const open = new Series(data, (bar) => bar.open);

// Series method calls for arithmetic
const change = close.sub(open);
```

**Level 3: TA-Series Functions**
Series-based wrappers for technical analysis.

```typescript
import {ta, Series} from 'oakscriptjs';

const close = new Series(data, (bar) => bar.close);
const rsi = ta.rsi(close, 14);  // Returns a Series
```

---

## For End Users

### Installation

```bash
# npm
npm install oakscriptjs

# pnpm
pnpm add oakscriptjs
```

### Quick Start: Basic Calculations

```typescript
import {taCore, math} from 'oakscriptjs';

// Price data
const closes = [100, 102, 101, 103, 105, 104, 106];

// Calculate indicators
const sma = taCore.sma(closes, 5);
const ema = taCore.ema(closes, 5);
const rsi = taCore.rsi(closes, 14);

// Math operations
const avg = math.avg(...closes);
const max = math.max(...closes);
```

### Series Class

The Series class enables lazy evaluation and operator chaining:

```typescript
import {Series, ta} from 'oakscriptjs';

const bars = [
  { time: 1704067200, open: 100, high: 105, low: 99, close: 103 },
  { time: 1704153600, open: 103, high: 107, low: 102, close: 106 },
  // ... more bars
];

// Create Series
const close = new Series(bars, (bar) => bar.close);
const high = new Series(bars, (bar) => bar.high);
const low = new Series(bars, (bar) => bar.low);

// Calculate with Series
const range = high.sub(low);
const rsi = ta.rsi(close, 14);

// Extract values
const rsiValues = rsi.toArray();
const lastRSI = rsi.last();
```

### BarData for Automatic Cache Invalidation

The `BarData` class wraps bar arrays and tracks version changes for automatic cache invalidation:

```typescript
import {BarData, Series, ta} from 'oakscriptjs';

// Create BarData wrapper
const barData = new BarData(bars);
const close = Series.fromBars(barData, 'close');
const range = close.sub(Series.fromBars(barData, 'open'));
const values1 = range.toArray();  // computed and cached

// Add new bar - version increments automatically
barData.push({ time: 1704240000, open: 106, high: 108, low: 105, close: 107 });

// Lazy Series (fromBars, arithmetic, offset) detect the version change and recompute
const values2 = range.toArray();  // one more value

// ta.* results are computed when ta.* is called: call it again after the bars change
const sma = ta.sma(close, 20).toArray();
```

- Lazy Series recompute when the bars change; there is no manual cache management.
- A `ta.*` result keeps the values of the bars it was computed on.
- `Series` still accepts `Bar[]` directly.

### Breaking Closure Chains with materialize()

Complex Series expressions create closure chains that keep intermediate Series in memory. Use `materialize()` to break these chains:

```typescript
import {Series} from 'oakscriptjs';

const close = Series.fromBars(bars, 'close');
const open = Series.fromBars(bars, 'open');
const high = Series.fromBars(bars, 'high');
const low = Series.fromBars(bars, 'low');
const volume = Series.fromBars(bars, 'volume');

// Without materialize: keeps all intermediate Series in memory
const complex = close.sub(open).mul(high).div(low).add(volume);

// With materialize: breaks chain after first operations
const materialized = close.sub(open).mul(high).materialize();
const result = materialized.div(low).add(volume);
// Now close, open, high can be garbage collected
```

**When to use materialize():**
- Complex expressions with many chained operations
- Long-running applications where memory is a concern
- After expensive computations to free intermediate results
- When you need a "snapshot" of computed values

### Available Namespaces

#### Technical Analysis (`ta` and `taCore`)

```typescript
import {ta, taCore} from 'oakscriptjs';

// Core (array-based)
taCore.sma(priceArray, length)
taCore.ema(priceArray, length)
taCore.rsi(priceArray, length)

// Series (Series-based)
ta.sma(closeSeries, length)
ta.ema(closeSeries, length)
ta.rsi(closeSeries, length)

// Moving averages
ta.sma(), ta.ema(), ta.wma(), ta.vwma()

// Oscillators
ta.rsi(), ta.macd(), ta.cci(), ta.stoch()

// Volatility
ta.bb(), ta.atr(), ta.stdev()

// Crossovers
ta.crossover(), ta.crossunder(), ta.cross()
```

#### Mathematics (`math`)

```typescript
import {math} from 'oakscriptjs';

math.abs(x)
math.max(...values)
math.min(...values)
math.avg(...values)
math.sum(source, length)   // sliding sum over `length` bars (`math.sum` of the reference language)
math.sqrt(x)
math.pow(x, y)
math.sin(x), math.cos(x), math.tan(x)
math.constant(1 / 255)     // value of a constant expression in the reference language (an addition)
```

Known difference: `math.log10`, `math.exp`, `math.log`, `math.pow`, `math.sin`, `math.cos` and `math.tan` use
JavaScript's `Math`. The reference language uses other algorithms: the results differ by 1 or 2 units in the last place on part
of the inputs (`log10` about 4 %, `exp` about 9 %, `sin` / `cos` / `tan` about 3 %, `log` 0.4 %, `pow` 0.05 %).
This matters only when a script amplifies these tiny differences, for example a comparison `ma > ma[1]` on values
that grow to 1e195.

Constant expressions: the reference language computes an expression of literals and constants (`1 / 255`, `0.1 * 3`,
`math.sqrt(0.1)`) before the script runs, and rounds the result to 16 decimals when it is 0.001 or more
(`1 / 255` is 0.003921568627451, not 0.00392156862745098). JavaScript cannot tell a constant from a series value:
wrap the constant expressions with `math.constant()`. Math functions of constants use JavaScript's `Math` there, so
`math.constant(math.sqrt(0.1))` is the value of the reference language; for `math.log10(c)` use
`math.constant(math.log(c) / math.log(10))`. Do not wrap an expression with a series operand (`close / 255`).
This matters when a script truncates such a value: an RGB round trip with `1 / 255` gave the channel 202 in
the reference language and 201 with the JavaScript value.

#### Arrays (`array`)

```typescript
import {array} from 'oakscriptjs';

const arr = array.new_float(10, 0);
array.push(arr, 5);
array.get(arr, 0);
array.size(arr);
array.sum(arr);
array.avg(arr);
array.sort(arr);
```

---

## Script API

The `oakscriptjs/script` entry lets an indicator be written as a flat
A script: one statement per fact, no calculate() function and
no separate config objects.

```typescript
import { executeScript, indicator, input, plot, hline, ta, color, volume } from 'oakscriptjs/script';

function ksiScript() {
  indicator('Kinetic Slippage Index (KSI)', { shorttitle: 'KSI', overlay: false, precision: 6 });

  const volEmaLength = input.int(20, 'Volume EMA Period', { minval: 1 });
  const sigLength    = input.int(9,  'Signal Line Period', { minval: 1 });
  const sigSpike     = input.float(0, 'Spike Signal Level', { minval: 0 });

  const trueRange = ta.tr(true);
  const emaVolume = ta.ema(volume, volEmaLength);
  const ksi       = emaVolume.gt(0).iff(trueRange.pow(2).div(volume.mul(emaVolume)), 0).mul(1_000_000);
  const signal    = ta.ema(ksi, sigLength);

  const histColor = color.when(ksi.gt(signal), color.new(color.green, 30), color.new(color.red, 30));

  plot(ksi, 'KSI Histogram', { color: histColor, style: 'histogram', linewidth: 2 });
  plot(signal, 'Signal Line', { color: color.orange, linewidth: 1 });
  hline(0, 'Zero Line', { color: color.gray, linestyle: 'dashed' });
  hline(sigSpike, 'Spike Line', { color: color.orange, linestyle: 'dashed' });
}

const run = executeScript(ksiScript, bars);
```

Key points:

- The script body is a function: `executeScript()` runs it on the bars. The script API calls (`indicator`,
  `input.*`, `plot`, `ta.*` on the builtins, `eachBar`...) work only while the body runs.

- `indicator(title, opts)` declares metadata once.
- `input.*(defval, title, opts)` declares the input AND returns its current
  value (the host-supplied override on recalculations, else the default).
  `input.source()` returns a Series.
  `opts.active` is the reference language's `active`: false greys the input out in the settings (it keeps its value). Pass
  the boolean as in the reference language (`{ active: showMa }`) or a condition on input ids (`{ active: 'show_ma' }`,
  `{ active: { input: 'ma_type', ne: 'None' } }`, `{ not }`, `{ any: [] }`, `{ all: [] }`); a host reads it with
  `isInputActive(config, inputs, configs)`.
- OHLCV builtins (`open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`,
  `ohlc4`, `hlcc4`) are context-bound Series.
- `ta.*` is the Series API with the chart-implicit functions bound to the
  context bars: `ta.tr(true)`, `ta.atr(14)`, `ta.sar()`, `ta.supertrend()`, ...
- `plot(series, title, opts)` declares the plot and supplies its data in one
  call; `opts.color` accepts a static color or a per-bar array from
  `color.when(cond, a, b)` (conditional colors).
- `fill(a, b, opts)` takes the handles returned by plot()/hline().
- `alertcondition(cond, title, message)` is collected for the host's alert
  engine.
- JavaScript has no operator overloading, so Series math is method-chained:
  `ksi.gt(signal).iff(a, b)` instead of `ksi > signal ? a : b`. A JavaScript operator on a Series
  (`close - open`, `rsi > 50`, `` `${rsi}` ``) throws a TypeError that names the method to use.
- A member that does not exist in `ta`, `math`, `str`, `color`, `input` or `request` throws with the closest
  names: `ta.smaa` gives "ta.smaa does not exist. Did you mean ta.sma?".

#### Type-checking a script

`oakscriptjs/script/globals` declares the script globals with their types, so the TypeScript checker reports the
mistakes of a script (plain JavaScript) before it runs, with their line: operators on a Series, a misspelt
function or option, a wrong number of arguments, a bad shape or style string, TypeScript syntax. A `tsconfig.json`
next to the scripts, then `npx tsc -p .`:

```json
{
  "compilerOptions": {
    "allowJs": true, "checkJs": true, "noEmit": true, "strict": true, "noImplicitAny": false,
    "target": "ES2022", "module": "ESNext", "moduleResolution": "bundler", "moduleDetection": "force",
    "lib": ["ES2022"], "types": ["oakscriptjs/script/globals"]
  },
  "include": ["*.js"]
}
```

`lib` leaves out `DOM` (its `open`, `close` and `alert` are other globals); `moduleDetection: "force"` gives each
script its own top-level names.

#### Constants and named arguments

The constant namespaces of the reference language are exported with the same names: `shape.*`, `location.*`, `size.*`,
`xloc.*`, `yloc.*`, `extend.*`, `display.*`, `format.*`, `font.*`, `scale.*`, `order.*`, `currency.*`,
`adjustment.*`, `label.style_*`, `line.style_*`, `dayofweek.*`; their values are the strings the functions take
(`shape.triangleup === 'triangleup'`). The drawing constructors (`label.new`, `line.new`, `box.new`, `table.new`,
`table.cell`, `polyline.new`, `linefill.new`) take the reference language's named arguments as an object after the positional ones
(`label.new(c.i, c.high, 'A', { style: label.style_label_down })`), or every argument by name; an unknown name throws
with the closest names. Inside `eachBar()`, a Series argument of a drawing function is its value on the current bar,
so `label.new(bar_index, high, 'A')` works as in the reference language (`bar_index` and `last_bar_index` are Series).

#### Checking a script (`oakscript check`)

`npx oakscript check script.js [--spec spec.json] [--bars bars.csv] [--reference expected.csv] [--json]` runs the
type check above, the declaration run and a run on bars (1,500 synthetic hourly bars by default, a small order engine
for strategies), and prints the inputs, the outputs (values, first bar, range, signal counts), the trades, the errors
with their line, warnings (`empty-plot`, `signal-everywhere`, `unused-input`...), the failed items of a spec (expected
title, pane, inputs, outputs, signals; an unknown spec key is an error, JSON Schema in
`skills/oakscript/spec.schema.json`), behaviour checks (`--checks checks.js`: `t.plot`, `t.signal`, `t.expect`,
`t.everyBar`), runs on edge-case bars (`--scenarios`: short history, daily, 1-minute, flat prices, no volume, a gap)
and the bars that differ from a reference (`--reference`, or `--export` for a chart export with the bars and the
expected values). Exit code 0 clean, 2 warnings only, 1 errors or failed checks. `checkScript(source, options)` of
`oakscriptjs/check` gives the same report from code (without the file lines, the time limit and the type check), and
`assertCheck(report)` throws it in a test. Formats: `skills/oakscript/reference/check.md`. A condition used as a JavaScript boolean (`if (ta.crossover(a, b))`) is not an
error for the checker nor at run time: an object is always true.

Host side: call `executeScript(body, bars, inputs)` to run the script and
collect `{ metadata, inputConfig, plotConfig, hlineConfig, fillConfig,
shapeConfig, barColorConfig, defaultInputs, result }`. Re-run it whenever bars
or inputs change — that is the reference language's recalculation model. Executions must be
serialized (one script at a time); a Web Worker does this naturally.

### defineIndicator and strict mode

New to coding? Start with [Your first indicator in 5 minutes](first-indicator.md) and the [recipes](recipes.md).

`defineIndicator(body, options?)` makes a script body into a ready-to-use indicator: its declarations
(`metadata`, `inputConfig`, `defaultInputs`, `plotConfig`, `hlineConfig`, `fillConfig`, `shapeConfig`,
`alertConditions`, `outputs`...) are read from a first run on two sample bars, the first time one is asked for;
`calculate(bars, inputs?, chart?)` returns the result of a run, `run()` everything a run produced (with its
`warnings`), `createRun(inputs?, chart?)` a live run (see [Incremental runs](#incremental-runs-createscriptrun)). `id`
is a name made from the title ("My RSI" gives "my-rsi"). An addition to the reference language.

Strict mode is on in `defineIndicator` (`{ strict: false }` turns it off) and off in `executeScript` /
`createScriptRun` unless `{ strict: true }` is given. In strict mode, these mistakes throw a `ScriptError` whose
message says what to change; without it, they pass silently as in the reference language:

- an input value given by the host that the script does not declare (`{ lenght: 5 }`), of the wrong type, out of
  `minval` / `maxval`, not a whole number for `input.int`, not one of the `options`, not a colour or a source;
- an unknown option of `plot`, `hline`, `plotshape`, `plotchar`, `bgcolor`, `barcolor` (`colour`, `text_color`);
- a text that is not a colour (`"reddd"`, or a colour name such as `"red"`: write `color.red`).

Every run lists in `warnings` what a script usually does not mean (drawings deleted because there were more than
the maximum count); `defineIndicator` passes them to `console.warn` (option `onWarning`). `plot()` of a number draws
a flat line, in every mode.

```typescript
import { defineIndicator, indicator, input, plot, ta, close } from 'oakscriptjs/script';

const ewo = defineIndicator(() => {
  indicator('Elliott Wave Oscillator');
  const fast = input.int(5, 'Fast length', { minval: 1 });
  const slow = input.int(35, 'Slow length', { minval: 1 });
  plot(ta.ema(close, fast).sub(ta.ema(close, slow)), 'EWO', { style: plot.style_histogram });
  plot(0, 'Zero');
});
ewo.defaultInputs;                                  // { fast_length: 5, slow_length: 35 }
ewo.calculate(bars, { fast_length: 8 }).plots.plot0;
```

### Plain words, formulas, JSON and preview

Additions for people who are new to coding (see [Indicators without code](no-code.md) for the details):

- `calc.*`: plain-English names beside `ta.*`: `calc.average(source, length, kind)` ('simple', 'exponential',
  'weighted', 'smoothed', 'hull', 'volume-weighted'), `calc.crossesAbove`, `calc.crossesBelow`, `calc.crosses`,
  `calc.above`, `calc.below`, `calc.between`, `calc.previous`, `calc.change`, `calc.percentChange`, `calc.highest`,
  `calc.lowest`, `calc.isRising`, `calc.isFalling`, `calc.standardDeviation`, `calc.ifElse`, `calc.all`, `calc.any`.
  They take Series or numbers and check their lengths.
- `color.fade(color, amount)`: `amount` from 0 (unchanged) to 1 (invisible); `color.fade(c, 0.8)` is `color.new(c, 80)`.
- `formula(text, variables?)`: a calculation as text, `formula("rsi(close, length) > 70", { length })`, read by a small
  parser (never run as code). `evaluateFormula` gives a number when the formula uses no Series; `FORMULA_FUNCTIONS`
  lists its functions. A mistake throws a `ScriptError` with a caret under it.
- `indicator(title, { pane: 'price' | 'separate' | 'auto' })` instead of `overlay`; 'auto' chooses at the end of the run:
  the price chart when nine values in ten of the shown plots are within the price range of the bars (widened by a
  quarter). `defineIndicator` decides on its sample bars (prices near 5000), so an RSI never lands on a chart of a
  stock at 100.
- `input.*(..., { id })`: the id of the input instead of the one made from the title.
- `ScriptOptions.palette` (true, or a list of colours): plots without a colour take the next colour of
  `DEFAULT_PALETTE`; `ScriptOptions.plotIds: 'title'`: plot ids made from the titles (`plots.fast_ma`). In
  `defineIndicator`, `palette` is on by default and `plotIds` stays 'index'.
- `defineIndicatorFromJson(spec)`, `indicatorBodyFromJson(spec)`, `checkIndicatorJson(spec)`: an indicator described in
  JSON (settings, named formulas, plots, levels, fills, signals with alerts, background and bar colours).
- `oakscript preview <file.js | file.json>`: a chart in the browser with the settings beside it, drawn again on each
  save (`--bars prices.csv`, `--port`).

### Visual outputs (plotshape, plotchar, bgcolor, barcolor)

Beyond `plot`, the script API emits per-bar markers and colors. Each is a pure
function of an already-computed Series.

```typescript
import { plotshape, plotchar, bgcolor, barcolor, color, close, ta, shape, location } from 'oakscriptjs/script';

// Marker on each bar where the condition holds
plotshape(ta.crossover(fast, slow), 'Cross', {
  style: shape.triangleup,    // shape.* (the string 'triangleup' works too)
  location: location.belowbar, // location.abovebar | belowbar | top | bottom | absolute
  color: color.green,
  text: 'B',
  tooltip: 'Bullish cross',   // an addition, for label-style ports
});

// A character marker
plotchar(close.gt(100), 'Above 100', { char: '↑', location: 'abovebar' });

// Per-bar background / candle color: static color or a per-bar array
bgcolor(color.when(fast.gt(slow), color.new(color.green, 90)));   // uncolored where false
barcolor(color.when(close.gt(close.offset(1)), color.green, color.red));
```

`color.when(cond, colorTrue, colorFalse?)` builds the per-bar array; omit
`colorFalse` to leave those bars uncolored (the reference language's `na`).
`color.from_gradient(value, bottom, top, bottomColor, topColor)` with a Series argument (or a per-bar colour array)
gives the gradient colour of each bar: `plot(r, 'RSI', { color: color.from_gradient(r, 30, 70, color.red, color.green) })`.

`na(x)` and `nz(x, replacement)` take a Series as in the reference language: `na(x)` is a Series of 1 / 0 (1 where x is NaN or
±Infinity), `nz(x, open)` replaces those values with the replacement of the same bar (a number, default 0, or a
Series). On numbers (in `eachBar`) they return a boolean and a number.

The run result carries the data: `result.markers` (`MarkerData[]`),
`result.bgColors` (`BgColorData[]`) and `result.barColors` (`BarColorData[]`).
`plotshape`/`plotchar` are also declared in `shapeConfig`, and `bgcolor`/`barcolor`
in `barColorConfig`, for the host UI.

A marker uses the lightweight-charts vocabulary: `position` (`aboveBar`,
`belowBar`, `top`, `bottom`, and for `location.absolute` `atPriceTop` /
`atPriceBottom` / `atPriceMiddle` with `price`), `shape` (`triangleUp`,
`labelDown`, ...), `color` (default `#2962FF`), `textColor`, `size`. A `plotchar`
marker has its character in `char` (and the shape `circle`).

### Candles, bars, drawings and tables

```typescript
import { plotcandle, plotbar, label, line, box, table, position, text, eachBar, extend, barstate } from 'oakscriptjs/script';

// plotcandle / plotbar: one candle / bar per bar where open, high, low and close are not na
plotcandle(haOpen, haHigh, haLow, haClose, 'Heikin Ashi', { color: color.when(haClose.gt(haOpen), '#26A69A', '#EF5350') });
plotbar(open, high, low, close, 'OHLC', { color: '#787B86' });

// drawings: the objects alive after the last bar are returned
eachBar((c) => {
  if (c.get(barstate.islast) === 1) {
    label.new(c.i, c.high, 'Last', { color: '#2962FF', style: label.style_label_down, textcolor: '#FFFFFF' });
    line.new(c.i - 20, c.get(low, 20), c.i + 10, c.low, { extend: extend.right });
  }
});

// tables
const t = table.new(position.top_right, 2, 2, '#131722');
table.cell(t, 0, 0, 'RSI', 0, 0, '#FFFFFF');
table.cell(t, 1, 0, '54.2', 0, 0, '#FFFFFF', text.align_right);
table.merge_cells(t, 0, 1, 1, 1);
```

The run result has `plotCandles` and `plotBars` (keyed by the ids of
`candleConfig`), and `labels`, `lines`, `boxes`, `linefills`, `polylines`,
`tables`: the drawings alive after the last bar (deleted ones and the ones over
`max_*_count` are gone). In the drawings:

- x coordinates are bar times: a `bar_index` x is the time of that bar, or of a
  future bar after the last bar (`barTime(bars, index)`: last bar time + k times
  the most frequent bar gap); a `bar_time` x (UNIX ms) is converted to the unit of
  the bar times
- an object with an `na` coordinate is not drawn
- a property the script did not set is omitted (the renderer uses the reference language's
  default); a colour set to `na` is `'transparent'`

`drawingOutputs(bars)` (from `oakscriptjs`) gives the same fields for drawings
made outside a script run.

In the reference language, an object that a `var` variable of the drawing type refers to is
never deleted by `max_*_count`, and it still counts. JavaScript has no `var`
declaration to observe, so the script says it with `varDrawing()`:

```typescript
// reference:  var line level = na
//        level := line.new(bar_index, close, bar_index + 1, close)
const level = varDrawing<Line>();
eachBar((c) => {
  level.value = line.new(c.i, c.close, c.i + 1, c.close); // holds the new line, releases the one before
});
```

On the bar where the variable gets the object (or lets it go), the object is
deleted only when the objects that can go are not enough (#193); from the next
bar on, never (a released object, from the next bar on, like any other).

Only the variable protects: an object kept in an array or in a field is deleted
like any other. `holdDrawing(obj)` / `releaseDrawing(obj)` do the same without a
variable object.

On the last bar `max_*_count` has rules of its own: a cut deletes the objects
of the bars before first, at most those, and the count of `line.delete` /
`label.delete` / `box.delete` calls of the bars before moves the limit.
`eachBar` handles it. A port with its own bar loop says which bar is the last
one:

```typescript
for (let i = 0; i < bars.length; i++) {
  setDrawingBar(i, i === bars.length - 1);
  // ... drawings of the bar
}
setDrawingBar(null);
```

A live update of such a port calculates the forming bar again from the drawings at
the end of the last confirmed bar: `saveDrawingCheckpoint()` there, and
`restoreDrawingCheckpoint(checkpoint)` before the forming bar (on each new price)
or the new bars are calculated. The drawings are then those of a full run on the
same bars: what the forming bar created, changed or deleted is undone, the objects
of the bars before are the same objects in the same order, and the maximum counts,
`var` holds (`varDrawing()` variables too), linefills and last-bar rules go on as
in a full run. The checkpoint holds the whole registry of the study, so other
studies may use the registry between two updates: put it back where a full run
calls `resetDrawings()`. The port keeps its own variables (the objects it refers
to, its arrays of objects) with the checkpoint (#203).

### Per-bar stateful execution (eachBar)

The Series API is vectorized. For logic the reference language writes with persistent state
(`var`, `:=`) or imperative loops, `eachBar(fn)` runs a callback once per bar and
collects the returns into a Series. Inside the callback values are plain numbers,
so native JS operators, `if`/`for`/`while` and closure `let` variables work.
`eachBar()` is called inside the script body, like the other script API calls.

```typescript
import { eachBar, seriesOf, close, high } from 'oakscriptjs/script';

let dir = 0;                                 // var dir = 0
const trend = eachBar((c) => {
  if (c.close > c.get(close, 1)) dir = 1;    // dir := 1 ; c.get(src, k) is src[k]
  else if (c.close < c.get(close, 1)) dir = -1;
  return dir;                                // collected into a Series (bool → 1/0, void → na)
});
```

The bar context `c` exposes `c.open/high/low/close/volume`, `c.i` (bar_index),
`c.n`, `c.time`, `c.get(series, offset)` for history on any Series, and
`c.prev(offset)` for this block's own previous output. Accumulate a side array in
the closure and wrap it with `seriesOf(values)` for a second output.

- Compute the `ta.*` Series before `eachBar()` and read them with `c.get()`. A `ta.*` function called inside the
  callback throws (it would compute the whole Series on every bar, with no per-bar history); see callsite below for
  the stateful versions. The `ta.*` variables (`ta.obv`, `ta.accdist`...) are Series: read them with `c.get()`.
- `c.get(src, k)` needs `k >= 0`: a negative offset would read a future bar, so it throws.
- History limit, as in the reference language (runtime error RE10008): a script series keeps at most 5000 bars of history.
  `c.get(x, k)` or `x.offset(k)` with `k > 5000` throws. The history buffer of a script series grows as in the reference language
  grows it (242 bars at the start, then x 1.618 when the largest reference of a bar goes past it; a jump sets it to
  the reference); a buffer above 5000 stops the script on the next bar, so `c.get(x, c.i)` stops on bar 4348. The
  built-in `open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4`, `hlcc4` keep the whole history.
- JS comparison operators do not follow the reference rules: the reference language compares with a 1e-10 tolerance, and a
  comparison with `na` is false. Use `compare.eq/ne/lt/le/gt/ge(a, b)` from `oakscriptjs` for the reference
  result (e.g. `compare.gt(c.close, c.get(ma))`).
- `persist(initial)` is a `var` kept by the runtime: declared in the script body, read and written with `.value` in
  one `eachBar()` callback. In a plain run it is a plain variable; in an incremental run (below) the runtime puts it
  back to its value at the last confirmed bar before the forming bar is calculated again.

```typescript
const dir = persist(0);                      // var dir = 0
const trend = eachBar((c) => {
  if (c.close > c.get(close, 1)) dir.value = 1;
  else if (c.close < c.get(close, 1)) dir.value = -1;
  return dir.value;
});
```

### Incremental runs (createScriptRun)

On a live chart the forming bar changes on every update. `createScriptRun(body, inputs, chart, options)` (host side,
like `executeScript`) calculates the newest bars only (#196):

```typescript
import { createScriptRun } from 'oakscriptjs/script';

const run = createScriptRun(body, inputs, chart);
let result = run.update(bars);        // full run on the history
// later: the same bars with a new price of the forming bar, or new bars after it
result = run.update(nextBars);        // result.incremental, result.from (first bar calculated)
```

The first update is a full run. It keeps what the script created (its Series, `ta.*` calls, `eachBar()` blocks,
`persist()` boxes and plots, matched by creation order) with their state at the end of the last confirmed bar. An
update whose bars equal the previous ones up to its forming bar runs the body again from that bar only: the Series
keep their earlier values, the `ta.*` calls with a `taStep` machine step the newest bars, the `eachBar()` callbacks run
from that bar with their `persist()` boxes and history buffers put back. The result equals a full run on the same
bars, bit for bit. Any other change (history loaded or adjusted, other chart fields) runs the script in full.

Drawings are resumed when one `eachBar()` block uses them: its checkpoint holds the registry and the state of each
object (fields, deletion, `var` holds), put back on the same objects, so a `persist()` box or a `varDrawing()` that
holds a drawing stays valid. The drawings the script body creates before the blocks (a dashboard `table.new`) are the
same objects on each run. A strategy is resumed when its order engine implements `save()` / `restore()`
(`StrategyEngine`): the next run's engine gets the state of the last confirmed bar.

Calculated in full (same results, more time): a script whose `eachBar()` callback changes a variable declared outside
it (read from the callback's source: `x = ...`, `x++`, `x.push(...)`, `array.push(x, ...)`; a `persist` box's
`.value` is allowed), reads a `persist` box outside a callback or from two callbacks, uses drawings in two blocks or in
the body after a block, uses `request.security`, a strategy engine without `save()` / `restore()`, `varip`,
`timenow`, `last_bar_index`, `c.n` or `barstate.islastconfirmedhistory` (these four depend on the bar count or the
clock). `run.fullRunReason` names the first one met; `oakscript check` prints it (`liveUpdates` of the report). A
change made by a function the callback calls is not read from the source: the first resumed updates (`verify`,
default 2) are also calculated in full and compared, and a difference makes the next updates full runs.

The `ta.*` calls with a `taStep` machine step only the newest bars; the others (`pivothigh`, `highestbars`, `sar`,
`vwap`...) are correct in a resumed update but calculated on the whole history.

On 10,000 daily bars, a script with 13 plots (`sma`, `ema`, `rsi`, `macd`, `bb`, `atr`, `stoch`, an `eachBar` with
`persist`): a full run 7.4 ms, a resumed update 0.4 ms.

A resumed update still reads the whole history twice: it compares every bar before the forming bar with the bars of the
previous update, and it gives the host a copy of the points each plot keeps. Both grow with the number of bars. A host
that knows what changed can drop them:

```typescript
const run = createScriptRun(body, inputs, chart, { reusePlots: true });
let result = run.update(bars);
// a new price of the forming bar: the bars before it are not compared
result = run.update(bars, undefined, { changedFrom: bars.length - 1 });
```

- `changedFrom` (third argument of `update`): the index of the first bar that differs from the bars of the previous
  update. The bars before it are not compared; the host answers for it, a change before this index is not seen. An
  index before the forming bar of the previous update gives a full run.
- `reusePlots` (option of `createScriptRun`): the points of a plot stay in one array from one update to the next. A
  resumed update changes the `plots[id]` arrays of the previous result in place, so the host reads them before the
  next update and does not keep them.

`math.random` is not resumed either (its generators start again on each run).

### Intrabar runs of a strategy (executeIntrabar)

A strategy calculated on the ticks of history bars or after order fills runs again inside a bar:
`executeIntrabar(body, bars, inputs, chart, { bar, lastBarIndex, engine, recorder })`, called by the host's order engine
from `processBar` of the main run (`bars`: the main run's bars up to `bar`, the last one as it stands at the tick). The
script's variables come back to their state at the start of the bar, `varip` ones are kept.

The intrabar runs of a backtest (same `recorder`, script, inputs, chart and engine) are resumed as in
`createScriptRun` (#206): each one calculates its bar, and the bars since the previous intrabar run, from the state the
previous one kept, instead of all the bars before it. The order calls and `strategy.*` reads are those of the full
replay; a resumed run gives its order calls to the engine once it has ended. The same scripts are calculated in full
(state outside `persist()` boxes, `request.security`, `timenow`, `math.random`...), and also a `varip` read outside
`strategy.eachBar()`; `c.n`, `last_bar_index` and `barstate.islastconfirmedhistory` are resumed (the chart's last bar
does not change during a backtest). The first resumed runs are also calculated in full and compared (`verify`, default
2; the order calls, the reads and the `varip` values): a difference makes the next runs full ones. The result
(`IntrabarUpdate`: `from`, `incremental`, `fullRunReason`) and `recorder.intrabarFullRunReason` give the reason;
`resume: false` calculates every run in full.

On 2,400 daily bars with 4 ticks per bar, a strategy with `highest`, `lowest`, `atr`, `ema`, `sma` and a `persist`
stop: 4.7 s with full replays, 0.15 s resumed (11,500 bars: 1.6 s).

### Higher timeframes (request.security)

`request.security(symbol, timeframe, expression, gaps?, lookahead?)` runs `expression` on higher-timeframe bars
built from the chart bars (chart symbol only: `''`, `syminfo.tickerid`, `ticker.heikinashi(...)`).

```typescript
import { request, ta, close } from 'oakscriptjs/script';

const dailyEma = request.security('', 'D', () => ta.ema(close, 20));
```

- With the default `barmerge.lookahead_off`, a period's value appears on the chart bar that completes it.
- Compute the series **inside** the expression. A series computed outside runs on the chart bars, not on the
  higher-timeframe bars, so `request.security('', 'D', () => myEma)` throws.

#### Other symbols

The library does not fetch data. For another symbol the host gives the bars through the chart context; the
expression runs on them and the values are merged on the chart bars as the reference language does.

```typescript
import { executeScript, request, close, MissingSymbolDataError } from 'oakscriptjs/script';

const chart = {
  tickerid: 'NASDAQ:AAPL', timeframe: '1D', timezone: 'America/New_York', session: '0930-1600',
  bars: (symbol, timeframe) => cache.get(`${symbol}|${timeframe}`),        // undefined: not loaded yet; []: no such symbol
  symbolInfo: (symbol) => ({ timezone: 'Etc/UTC', session: '24x7' }),      // calendar of the other symbol
};
try {
  executeScript(() => { plot(request.security('BITSTAMP:BTCUSD', 'D', () => close)); }, bars, {}, chart);
} catch (e) {
  if (e instanceof MissingSymbolDataError) { /* load e.requests ({ symbol, timeframe }), then run again */ }
}
```

- Lookahead off shows the last bar of the other symbol whose close time is at or before the close of the chart bar
  (a stock chart shows the crypto bar of the day before, a crypto chart the stock bar of the same day). Lookahead on:
  by open time on intraday charts, by trading day (D), week start (W) or month start (M) on D / W / M charts.
- Close times and trading days need the calendar of both symbols (`timezone` + `session`, and `symbolInfo` for the
  other). Without them a fallback is used that is exact for symbols on the same calendar and for 24x7 symbols only.
- `timeframe` is passed normalised ("1D", "1W", "60"); a lower timeframe than the chart's throws.
- A port without the script API can use `securityOther(chartBars, otherBars, timeframe, chart, { lookahead, gaps,
  other })`: the index of the other bar shown on each chart bar (-1 for na).

#### Lower timeframes

`request.security` on a timeframe lower than the chart's (the chart symbol or another one) and
`request.security_lower_tf` read the lower-timeframe bars from `ChartContext.bars` as well (for the chart symbol:
`bars(tickerid, timeframe)`). Lookahead off shows the last lower bar that closes by the close of the chart bar,
lookahead on the last one that opened by its open. `request.security_lower_tf(symbol, timeframe, expression)` returns
one array per chart bar: the values on the lower bars that close inside the chart bar (after its open, at or before
its close). Ports use `securityLowerTf(chartBars, lowerBars, timeframe, chart, { other })`, which gives the
`[from, to)` range of lower bars of each chart bar. As in the reference language, only the last 100,000 lower bars are given out
(`MAX_INTRABARS`; `{ maxIntrabars }` changes it): older chart bars get an empty array.

#### Seed data

`request.seed(source, symbol, expression, ignore_invalid_symbol?)` (#205) is `request.security(<ticker>, "",
expression)` on a seed data series: the ticker is `ChartContext.seedSymbol(source, symbol)`, by default
`"<SOURCE>:<SYMBOL>"` upper-cased (`request.seed("seed_crypto_santiment", "BTC_DEV_ACTIVITY", () => close)` reads
`SEED_CRYPTO_SANTIMENT:BTC_DEV_ACTIVITY`), and its bars come from `ChartContext.bars` on the chart timeframe.
`calc_bars_count` throws, as in `request.security`.

#### Dividends, splits and earnings

`request.dividends(ticker, field?, gaps?, lookahead?)` (`dividends.net`, default, or `dividends.gross`),
`request.splits(ticker, field, gaps?, lookahead?)` (`splits.numerator` or `splits.denominator`) and
`request.earnings(ticker, field?, gaps?, lookahead?)` (`earnings.actual`, default, `earnings.estimate` or
`earnings.standardized`) read the events the host gives with `ChartContext.events(symbol)` (#211): `{ dividends,
splits, earnings }`, each a list of `{ time, ... }` (ms). `undefined` means not loaded yet (the run ends with a
`MissingSymbolDataError` whose request has `events: true`), `{}` a symbol without events.

They are placed as the reference language places them: an event belongs to the period of the chart timeframe that contains its
time, in UTC (its UTC day on a daily chart, its UTC week from Monday on a weekly one). Lookahead off shows it from the
first chart bar that closes at or after the end of that period: a dividend whose ex-date is a Monday shows on
Tuesday's daily bar and on Monday's first hourly bar; earnings published after Thursday's close on Friday's bars.
Lookahead on shows it from the first chart bar that closes after the period's start (Monday's daily bar). Gaps off keeps
the last value; gaps on shows it on that bar only. Dividends are given as declared (not adjusted for later splits),
earnings per share adjusted for later splits, as the reference language gives them. A field no event has (an estimate the host
does not have) throws. Deliberate difference: the reference language gave na with gaps on for the dividends of every symbol
measured after 2013, and split-adjusted dividends with lookahead on; here both follow the rules above.

`dividends.future_amount`, `dividends.future_ex_date`, `dividends.future_pay_date`, `earnings.future_eps`,
`earnings.future_revenue`, `earnings.future_time` and `earnings.future_period_end_time` read the first event after the
current time of the run, when the host says that its lists hold the announced ones (`future: { dividends: true,
earnings: true }`); otherwise they throw.

### Symbol information (syminfo)

Every `syminfo.*` field of the reference language reads the chart context (inside `request.security`, the requested symbol's
`SymbolInfo`). A field the host gives as `null` is na, as the reference language gives it for a symbol without one (`""` for a
text, which `na()` takes as na: `syminfo.basecurrency` of a stock); a field the host does not give throws.
`syminfo.ticker`, `syminfo.prefix` and `syminfo.main_tickerid` default to the parts of the ticker id (the chart's
own symbol for `main_tickerid`, also inside `request.security`), `syminfo.root` to the ticker without the `1!` of a
continuous future or the month code and year of a contract (`ESZ2026` with `symbolType: 'futures'` gives `ES`).
`syminfo.recommendations_*` and `syminfo.target_price_*` come from `recommendations` and `targetPrice`.

### The session of a chart context without a script

Code that has its own bar loop can read the same session values from a chart context (timeframe, time zone,
session with its corrections and holidays). Bar times are in the unit of the context (seconds by default);
Time values come back in ms, as in the reference language.

```typescript
import { periodTime, tradingDayTime, chartSessionFlags, resampleSession, mapToChart, barTimeAfter, barsUntil } from 'oakscriptjs';

const chart = { timeframe: '60', timezone: 'America/New_York', session: { session: '0930-1600', holidays: '20260907' } };

periodTime(bar.time, 'D', chart);        // time("D")
periodTime(bar.time, '240', chart, '0930-1200,1300-1600', 'Europe/Paris'); // time("240", session, timezone)
tradingDayTime(bar.time, chart);         // time_tradingday
chartSessionFlags(times, chart);         // session.isfirstbar, islastbar, ismarket ...

// request.security on a higher timeframe, following the session and the holidays
const daily = resampleSession(bars, 'D', chart);
const dailyClose = mapToChart(daily.bars.map((b) => b.close), daily.group, daily.latest, false, false);

// a drawing that ends 10 bars after the last bar, or at a later time: weekends and holidays are skipped
barTimeAfter(lastBar.time, 10, chart);                    // open time of that future bar
barsUntil(lastBar.time, lastBar.time + 3 * 86400, chart); // bars to the bar of that time
```

`time(timeframe, session, timezone)` in a script tests the session as the reference language does: an intraday timeframe is na
outside the session (the rules of `time.inSession`, its periods aligned on the start of the run), `"D"` is na outside
the day's session period, and a timeframe of more than one day (`"2D"`, `"W"`, `"M"`) is never na: it keeps the
period's time between the runs. On a day when the clocks change, `"D"` places the wall times of the session string
as the JVM does (a skipped time moves past the gap, a repeated time is its first pass, the end is the minute before
it plus one), which is not always the placement of `time.inSession`. A bar that opens after an early close has no
`"D"` and no intraday period (`time("D")`, `time("240")` are na on it), but `request.security` puts it in the D bar
of the day and in an intraday bar of its own.

### ta.* calls in conditional code (callsite)

In the reference language every `ta.*` call keeps its own history, fed only on the bars where the call runs. This matters in
an `if` block and, since v6, in the right operand of `and` / `or`, which run only when the left operand does not
decide the result (`a or b`: bars where `a` is false; `a and b`: bars where `a` is true). A vectorized Series call
sees every bar, so such calls need a call site from the `callsite` namespace:
`callsite.whenCalled(called, fn, ...sources)` when the bars are known in advance, or the stateful
`callsite.crossover()`, `crossunder()`, `cross()`, `barssince()`, `lowestByBar()`, `highestByBar()`,
`lowestbars()`, `highestbars()`, `pivothigh()`, `pivotlow()`, `lowest()`, `highest()`, `linreg()`, `sum()`, `sma()`,
`stdev()` in a bar loop.
`callsite.crossoverByBar()` / `crossunderByBar()` (`site(bar_index, close, level)`) are `ta.crossover` /
`ta.crossunder` called several times on one bar (a `for` loop over zones): every call compares with the last call of
the previous bar, as in the reference language; `callsite.crossover()` compares with the previous call, also on the same bar.
`callsite.linreg()` takes the bar index: the reference language's `ta.linreg` keeps its window by bar, so in an `if` block the
bars before the first call count as 0 (`site(bar_index, close, 10, 0)` on the bars where the block runs).
`callsite.lowestByBar()` / `highestByBar()` / `lowestbars()` / `highestbars()` (`site(bar_index, low, 6)`) and
`pivothigh()` / `pivotlow()` (`site(bar_index, high, 5, 5)`) keep the non-na values of their calls: the result is the
extreme of the last `length` calls (of the calls so far when there are fewer), `na` before bar `length - 1`. The
bar index gives that warm-up, the offsets of `highestbars` and the bar of a pivot; in a loop, the calls of one bar
share one kept value. The length can change from one call to the next.
`callsite.lowest()` / `highest()` are the same sites called with `(value, length)` on every bar, for `ta.lowest` /
`ta.highest` with a series length (a different length on each bar):

```typescript
// reference: lowPrice = ta.lowest(close[1], lookback)   // lookback changes per bar
const lowPrice = callsite.lowest();
const lows = closes.map((_, i) => lowPrice(i > 0 ? closes[i - 1]! : NaN, lookback[i]!));
```

`ta.sma`, `ta.stdev`, `ta.variance` and `math.sum` take a series length directly, with no call site: pass one length
per bar (an array or a Series), as a series int length of the reference language. Each bar sums its last `length` values (the
correctly rounded window sum, bit for bit as in the reference language):

```typescript
// reference: avg = ta.sma(close, lookback)   // lookback changes per bar
const avg = taCore.sma(closes, lookback);
```

A `ta.*` call inside a `for` / `while` loop is one call site too: it keeps one history value per bar, the value of
its last call on that bar, and every call on the bar starts from the earlier bars. `callsite.sum()` / `sma()` /
`stdev()` (`math.sum` / `ta.sma` / `ta.stdev`) take the bar index to tell the bars apart. The length can change from
one call to the next (for example a loop over several lengths): each call moves the kept sum to its own length, as a
series length does:

```typescript
// reference: for i = 0 to 2
//           avg = ta.sma(close * (1 + 0.01 * i), 10)
const avgSite = callsite.sma();
for (let b = 0; b < closes.length; b++) {
  for (let i = 0; i <= 2; i++) {
    const avg = avgSite(b, closes[b]! * (1 + 0.01 * i), 10);
  }
}
```

```typescript
import { callsite } from 'oakscriptjs';

// reference: longCond = longUp or (src > sigLine and ta.barssince(longUp) <= lookback)
const since = callsite.barssince();
const longCond = eachBar((c) => {
  const up = c.get(longUp) === 1;
  // the right operand runs only when longUp is false, so barssince() never sees true here
  return up || (c.get(src) > c.get(sigLine) && since(up) <= lookback);
});
```

### ta.* one bar at a time (taStep)

`taStep` gives one state machine per `ta.*` call, for code that calculates bar by bar and receives live updates of
the forming bar (#196). `step(...)` gives the result of the current bar from the kept state of the earlier bars and can
be called again on the same bar (each tick of the forming bar starts again from the same state); `commit()` ends the
bar and keeps its last step. A bar without a step is not in the history of the call, as a `ta.*` call in an `if`
block. Driven once per bar over an array, each machine gives the doubles of the `taCore` function, bit for bit.

```typescript
import { taStep } from 'oakscriptjs';

const rsi = taStep.rsi(14);
const bands = taStep.bb(20, 2);
// history: one step and one commit per bar
for (const bar of history) {
  rsi.step(bar.close);
  bands.step(bar.close);
  rsi.commit();
  bands.commit();
}
// forming bar: a step per tick, a commit when the bar closes
onTick((price) => {
  const value = rsi.step(price);
  const [basis, upper, lower] = bands.step(price);
});
onBarClose(() => {
  rsi.commit();
  bands.commit();
});
```

Available: `sum`, `sma`, `variance`, `stdev`, `wma`, `highest`, `lowest` (step with `(value, length)`, a series
length allowed), `ema`, `rma`, `change`, `mom`, `roc`, `rsi`, `cum`, `barssince`, `valuewhen`, `crossover`, `crossunder`,
`cross`, `tr`, `atr`, `obv`, `macd`, `bb`, `vwma`, `stoch`, `hma`, `dev`, `cci`, `mfi`, `dmi`, `linreg` (called on every
bar), `percentrank`, `median`, `correlation`, `wpr`, `supertrend`.

### Strategies (strategy declaration and strategy.* API)

OakScriptJS does not fill orders. `strategy()` declares the strategy and its properties, and the
`strategy.*` calls and variables are forwarded to an order engine that the host supplies. The strategy
logic runs in `strategy.eachBar(fn)`: on each bar the engine fills the pending orders
(`processBar(i)`), the callback runs at the bar close, then the engine gets `processClose(i)`.

```typescript
import { strategy, ta, close } from 'oakscriptjs/script';

strategy('MA Cross', {
  initial_capital: 10000,
  default_qty_type: strategy.percent_of_equity,
  default_qty_value: 100,
});
const up = ta.crossover(ta.sma(close, 9), ta.sma(close, 21));
strategy.eachBar((c) => {
  if (c.get(up) && strategy.position_size === 0) {
    strategy.entry('L', strategy.long);
    strategy.exit('X', { from_entry: 'L', stop: c.close * 0.95, limit: c.close * 1.15 });
  }
});
```

The host passes the engine to `executeScript(body, bars, inputs, chart, { strategyEngine })`. The
factory receives the resolved properties (declared values, else the defaults of the reference language), the bars and
the chart context, and returns an object that implements `StrategyEngine`. The run result has the
properties in `strategyConfig`.

- Order options use the argument names of the reference language (`from_entry`, `qty_percent`, `trail_points`...). An
  `na` (NaN) option is removed before the call; the deprecated `when` argument does not exist.
- Order calls must be inside `strategy.eachBar()`, and so must the reads of per-bar values
  (`strategy.position_size`, `strategy.equity`, `strategy.opentrade(i)`, `strategy.default_entry_qty()`...):
  outside the loop they throw, because the engine's final state would be a future value for the earlier
  bars. `strategy.initial_capital` and `strategy.account_currency` do not change and can be read anywhere.
- `strategy.opentrades.entry_price(i)` is written `strategy.opentrade(i)?.entry_price`, and
  `strategy.closedtrades.profit(i)` is written `strategy.closedtrade(i)?.profit`.
- A variable, `strategy.risk.*` rule or `strategy.default_entry_qty()` that the engine does not provide
  throws an error.

---

## API Reference

### Core Namespaces

#### taCore (Technical Analysis - Array-based)

```typescript
import {taCore} from 'oakscriptjs';

// Moving Averages
taCore.sma(source: number[], length: number): number[]
taCore.ema(source: number[], length: number): number[]
taCore.wma(source: number[], length: number): number[]

// Oscillators
taCore.rsi(source: number[], length: number): number[]
taCore.cci(source: number[], length: number): number[]

// MACD (returns tuple)
taCore.macd(
  source: number[],
  fastLength: number,
  slowLength: number,
  signalLength: number
): [number[], number[], number[]]

// Bollinger Bands (returns tuple)
taCore.bb(
  source: number[],
  length: number,
  mult: number
): [number[], number[], number[]]  // [upper, basis, lower]
```

#### ta (Technical Analysis - Series-based)

```typescript
import {ta} from 'oakscriptjs';

// All functions accept Series and return Series
ta.sma(source: Series, length: number): Series
ta.ema(source: Series, length: number): Series
ta.rsi(source: Series, length: number): Series
ta.macd(source: Series, fast: number, slow: number, signal: number): [Series, Series, Series]
ta.bb(source: Series, length: number, mult: number): [Series, Series, Series]
```

#### Series Class

```typescript
class Series {
  constructor(data: Bar[] | BarData, extractor: SeriesExtractor)

  // Access underlying data
  get bars(): Bar[]
  get barData(): BarData

  // Arithmetic
  add(other: Series | number): Series
  sub(other: Series | number): Series
  mul(other: Series | number): Series
  div(other: Series | number): Series
  mod(other: Series | number): Series
  neg(): Series

  // Comparison (returns 1/0 series)
  gt(other: Series | number): Series
  lt(other: Series | number): Series
  gte(other: Series | number): Series
  lte(other: Series | number): Series
  eq(other: Series | number): Series
  neq(other: Series | number): Series

  // Logical
  and(other: Series | number): Series
  or(other: Series | number): Series
  not(): Series

  // Access
  get(index: number): number
  last(): number
  toArray(): number[]

  // History
  offset(n: number): Series  // Like close[1] in the reference language

  // Memory management
  materialize(): Series  // Break closure chains for memory efficiency
}
```

#### BarData Class

```typescript
class BarData {
  constructor(bars: Bar[])

  // Properties
  get version(): number      // Current version number
  get bars(): Bar[]          // Underlying bar array
  get length(): number       // Number of bars

  // Mutation methods (increment version)
  push(bar: Bar): void
  pop(): Bar | undefined
  set(index: number, bar: Bar): void
  updateLast(bar: Bar): void
  setAll(bars: Bar[]): void
  invalidate(): void         // Manual version increment

  // Access
  at(index: number): Bar | undefined

  // Factory
  static from(bars: Bar[]): BarData
}
```

#### LightweightChartsAdapter

`ChartAdapter` for lightweight-charts v5, used by the global-context runtime (`setContext`, `plot`, `hline`).
OakScriptJS does not import lightweight-charts: pass the library's series definitions.

```typescript
import { createChart, CandlestickSeries, LineSeries, HistogramSeries } from 'lightweight-charts';
import { LightweightChartsAdapter } from 'oakscriptjs';

const chart = createChart(container);
const candles = chart.addSeries(CandlestickSeries);
const adapter = new LightweightChartsAdapter(chart, { LineSeries, HistogramSeries }, candles);
adapter.addSeries('histogram', { color: '#26a69a', pane: 1 });  // pane: lightweight-charts pane index
```

`LineSeries` is required; `HistogramSeries`, `AreaSeries`, `BaselineSeries` and `BarSeries` are needed only for
those series types.

#### Metadata Types

```typescript
import type {
  IndicatorResult,
  IndicatorMetadata,
  PlotData,
  PlotOptions,
  HLineData,
  HLineOptions,
  FillData,
  InputMetadata
} from 'oakscriptjs';

interface IndicatorResult {
  metadata: IndicatorMetadata;
  plots: Record<string, TimeValue[]>;   // keyed by plot id
  hlines?: HLineData[];
  fills?: FillData[];
  markers?: MarkerData[];               // from plotshape() / plotchar()
  arrows?: ArrowData[];                 // from plotarrow()
  bgColors?: BgColorData[];             // from bgcolor()
  barColors?: BarColorData[];           // from barcolor()
  plotCandles?: Record<string, PlotCandleData[]>;  // from plotcandle()
  plotBars?: Record<string, PlotBarData[]>;        // from plotbar()
  labels?: LabelData[];                 // live drawings after the last bar
  lines?: LineDrawingData[];
  boxes?: BoxData[];
  linefills?: LinefillData[];
  polylines?: PolylineData[];
  tables?: TableData[];
}
```

---

## Examples

### Example 1: Simple Moving Average (script API)

```typescript
import { executeScript, indicator, input, plot, ta, color, close } from 'oakscriptjs/script';

function smaIndicator() {
  indicator('SMA 20', { overlay: true });
  const length = input.int(20, 'Length', { minval: 1 });
  plot(ta.sma(close, length), 'SMA', { color: color.blue, linewidth: 2 });
}

const run = executeScript(smaIndicator, bars);
// run.result.plots['plot0'] → [{ time, value }, ...] (warm-up NaNs filtered out)
```

### Example 2: Balance of Power (script API)

```typescript
import { executeScript, indicator, plot, hline, color, open, high, low, close } from 'oakscriptjs/script';

function bopIndicator() {
  indicator('Balance of Power', { overlay: false });
  const bop = close.sub(open).div(high.sub(low));   // (close - open) / (high - low)
  plot(bop, 'BOP', { color: color.red, linewidth: 2 });
  hline(0, 'Zero', { color: color.gray });
}

const run = executeScript(bopIndicator, bars);
```

### Example 3: Low-level array API (no chart)

```typescript
import { taCore } from 'oakscriptjs';

const closes = bars.map((b) => b.close);
const sma = taCore.sma(closes, 20);   // number[]
const rsi = taCore.rsi(closes, 14);   // number[]
```
