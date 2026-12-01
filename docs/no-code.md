# Indicators without code

An indicator can be described in a JSON file instead of a script: its settings, its calculations written as formulas
(as in a spreadsheet), what it draws and when it signals. No JavaScript is needed. See it on a chart while you write
it with [`oakscript preview`](#see-it-on-a-chart).

```json
{
  "title": "Average cross",
  "inputs": {
    "fast": { "default": 9, "title": "Fast length", "min": 1 },
    "slow": { "default": 21, "title": "Slow length", "min": 2 }
  },
  "values": {
    "fastLine": "ema(close, fast)",
    "slowLine": "ema(close, slow)"
  },
  "plots": [
    { "title": "Fast", "value": "fastLine", "color": "teal", "width": 2 },
    { "title": "Slow", "value": "slowLine", "color": "orange", "width": 2 }
  ],
  "fills": [{ "between": ["Fast", "Slow"], "color": "blue", "opacity": 0.1 }],
  "signals": [
    { "title": "Buy", "when": "crossover(fastLine, slowLine)", "position": "below", "color": "green", "alert": "Fast crossed above slow" },
    { "title": "Sell", "when": "crossunder(fastLine, slowLine)", "position": "above", "color": "red", "alert": true }
  ]
}
```

In JavaScript, `defineIndicatorFromJson` makes it a ready-to-use indicator, like `defineIndicator` (see
[Your first indicator](first-indicator.md)):

```javascript
import { defineIndicatorFromJson } from 'oakscriptjs/script';
import { readFileSync } from 'node:fs';

const cross = defineIndicatorFromJson(readFileSync('average-cross.json', 'utf8'));
cross.calculate(bars, { fast: 5 });   // the settings are named as in "inputs"
```

## The fields

| Field | What it is |
|---|---|
| `title` | The name of the indicator (required) |
| `shortTitle` | A shorter name for the legend |
| `pane` | `"price"` (on the price chart), `"separate"` (its own pane) or `"auto"` (default: chosen from the values) |
| `inputs` | The settings, by name: `"length": 14`, or `"length": { "default": 14, "title": "Length", "min": 1, "max": 200 }` |
| `values` | Named calculations, in order: `"fastLine": "ema(close, fast)"`; each one can use the settings and the values before it |
| `plots` | The lines: `{ "title", "value", "color", "width", "style", "colorWhen" }` |
| `levels` | Fixed horizontal lines: `{ "title", "value", "color", "style" }` |
| `fills` | A colour between two plots or two levels: `{ "between": ["Upper", "Lower"], "color", "opacity" }` |
| `signals` | Shapes where a condition is true: `{ "title", "when", "shape", "position", "color", "text", "size", "alert" }` |
| `background` | The background colour where a condition is true: `{ "when", "color", "opacity", "title" }` |
| `barColors` | The colour of the candles where a condition is true: `{ "when", "color", "opacity", "title" }` |

Details:

- **Settings.** The type comes from the default: a whole number, a decimal number, `true`/`false`, a text. Add
  `"options": ["EMA", "SMA"]` for a list to choose from, `"step"`, `"tooltip"`, `"group"`. `"type": "source"` makes a
  price to choose (`"default": "close"`; also open, high, low, hl2, hlc3, ohlc4), `"type": "color"` a colour.
  A text setting is compared in a formula: `kind == "EMA" ? ema(close, fast) : sma(close, fast)`.
- **Colours.** A name (aqua, black, blue, fuchsia, gray, green, lime, maroon, navy, olive, orange, purple, red,
  silver, teal, white, yellow), `"#ff0000"` or `"rgba(255, 0, 0, 0.5)"`. `opacity` goes from 0 (invisible) to 1
  (solid). A plot coloured by a condition: `"colorWhen": { "when": "slowLine > slowLine[1]", "color": "green", "else": "red" }`.
- **Plot styles.** `line` (default), `histogram`, `columns`, `area`, `circles`, `cross`, `stepline`; `width` 1 to 4.
  Plots without a colour take different colours.
- **Signals.** `position`: `above` or `below` the bar, `top` or `bottom` of the pane. `shape`: triangleup,
  triangledown, arrowup, arrowdown, circle, square, diamond, cross, xcross, flag, labelup, labeldown (default: a
  triangle pointing away from the bar). `alert`: `true` or a message; an app lists it in its alert dialog.
- **A plot's title is a name too**: a signal can use `"when": "close > fast"` for a plot titled "Fast" (lowercase,
  spaces become `_`).

## Formulas

A formula is a calculation written as text. It works on whole lines of values (one per bar), so `close - open` is the
body of every candle.

| Write | Means |
|---|---|
| `close`, `open`, `high`, `low`, `volume`, `hl2`, `hlc3`, `ohlc4`, `hlcc4`, `bar_index` | the prices of each bar, the bar number |
| `+ - * / % ^` | arithmetic (`^`: power) |
| `> < >= <= == !=` (`=` and `<>` also work) | comparisons: 1 where true, 0 where false |
| `and`, `or`, `not` (`&&`, `\|\|`, `!` also work) | combine conditions |
| `condition ? a : b` | `a` where the condition is true, else `b` |
| `close[1]` | the value one bar before (`close[5]`: five bars before) |
| `length`, `fastLine`... | a setting, a value of `values`, or a plot's title |

The functions (any case: `EMA(close, 9)` works too):

| Function | Gives |
|---|---|
| `sma(source, length)` | simple moving average |
| `average(source, length)` | simple moving average (same as sma) |
| `ema(source, length)` | exponential moving average |
| `wma(source, length)` | weighted moving average |
| `rma(source, length)` | Wilder's moving average (the RSI's smoothing) |
| `hma(source, length)` | Hull moving average |
| `vwma(source, length)` | volume-weighted moving average |
| `rsi(source, length)` | relative strength index (0 to 100) |
| `stdev(source, length)` | standard deviation |
| `cci(source, length)` | commodity channel index |
| `mfi(source, length)` | money flow index (uses the volume) |
| `linreg(source, length)` | linear regression value on the last bar |
| `sum(source, length)` | sum of the last `length` values |
| `highest(source, length)` | highest value of the last `length` bars |
| `lowest(source, length)` | lowest value of the last `length` bars |
| `atr(length)` | average true range |
| `tr()` | true range |
| `change(source, bars = 1)` | difference with the value `bars` bars before |
| `roc(source, bars)` | rate of change in percent |
| `previous(source, bars = 1)` | the value `bars` bars before (same as source[bars]) |
| `crossover(a, b)` | 1 on the bar where a crosses above b |
| `crossunder(a, b)` | 1 on the bar where a crosses below b |
| `crossesAbove(a, b)` | same as crossover |
| `crossesBelow(a, b)` | same as crossunder |
| `cross(a, b)` | 1 on the bar where a and b cross either way |
| `rising(source, bars)` | 1 when the value rose on each of the last `bars` bars |
| `falling(source, bars)` | 1 when the value fell on each of the last `bars` bars |
| `abs(x)` | value without its sign |
| `sqrt(x)` | square root |
| `log(x)` | natural logarithm |
| `exp(x)` | e to the power x |
| `round(x)` | nearest whole number |
| `floor(x)` | whole number below |
| `ceil(x)` | whole number above |
| `sign(x)` | 1, 0 or -1 |
| `pow(x, y)` | x to the power y (also x ^ y) |
| `max(a, b, ...)` | the largest value |
| `min(a, b, ...)` | the smallest value |
| `nz(x, replacement = 0)` | x, or the replacement where x has no value |
| `na(x)` | 1 where x has no value |
| `iff(condition, a, b)` | a where the condition is true, else b |

A length (the second argument of `sma`, `rsi`...) is a fixed whole number: a number or a setting, not a calculation.
A mistake shows where it is:

```text
values.fastLine: formula "ema(close, fst)": there is no value "fst". Did you mean fast?
  ema(close, fst)
             ^
```

Formulas also work in a script: `plot(formula("ema(close, 5) - ema(close, 35)"), "EWO")`, with the script's own
values as `formula("rsi(close, length) > 70", { length })`.

## More examples

An RSI in its own pane with its levels and a zone:

```json
{
  "title": "My RSI",
  "inputs": { "length": { "default": 14, "title": "Length", "min": 1 } },
  "values": { "rsi": "rsi(close, length)" },
  "plots": [{ "title": "RSI", "value": "rsi", "color": "purple" }],
  "levels": [
    { "title": "Overbought", "value": 70, "color": "red" },
    { "title": "Oversold", "value": 30, "color": "green" }
  ],
  "fills": [{ "between": ["Overbought", "Oversold"], "color": "purple", "opacity": 0.08 }],
  "background": [{ "when": "rsi > 70", "color": "red" }, { "when": "rsi < 30", "color": "green" }]
}
```

Bands around an average, candles coloured by the trend, and breakouts:

```json
{
  "title": "Average bands",
  "pane": "price",
  "inputs": {
    "length": { "default": 20, "title": "Length", "min": 1 },
    "width": { "default": 2.0, "title": "Width", "min": 0.5, "step": 0.5 },
    "kind": { "default": "SMA", "title": "Average", "options": ["SMA", "EMA"] }
  },
  "values": {
    "middle": "kind == \"EMA\" ? ema(close, length) : sma(close, length)",
    "upper": "middle + width * stdev(close, length)",
    "lower": "middle - width * stdev(close, length)"
  },
  "plots": [
    { "title": "Middle", "value": "middle", "colorWhen": { "when": "middle > middle[1]", "color": "green", "else": "red" } },
    { "title": "Upper", "value": "upper", "color": "gray" },
    { "title": "Lower", "value": "lower", "color": "gray" }
  ],
  "fills": [{ "between": ["Upper", "Lower"], "color": "blue", "opacity": 0.08 }],
  "signals": [
    { "title": "Above the band", "when": "crossover(close, upper)", "shape": "arrowup", "position": "below", "color": "green", "alert": true },
    { "title": "Below the band", "when": "crossunder(close, lower)", "shape": "arrowdown", "position": "above", "color": "red", "alert": true }
  ],
  "barColors": [{ "when": "close > middle", "color": "teal" }, { "when": "close < middle", "color": "maroon" }]
}
```

## See it on a chart

```bash
npx oakscript preview average-cross.json
```

It prints an address to open in a browser: the indicator on a chart of sample prices (or yours: `--bars prices.csv`
with the columns time, open, high, low, close, volume), its settings in a form beside the chart, and a message above it
when something is wrong. Each time the file is saved, the chart is drawn again. It works with scripts too
(`oakscript preview my-indicator.js`, the format of the [recipes](recipes.md)). The chart comes from the
`lightweight-charts` package when it is installed in the project, else from the internet. Fills between lines are not
drawn in the preview; levels, plots, signals, backgrounds and bar colours are.
