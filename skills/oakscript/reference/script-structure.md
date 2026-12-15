# Script structure

## Execution model

The reference language runs a script once per bar. OakScript runs the script body **once per calculation, over all the bars
at once**:

- Top-level code computes whole Series (one value per bar) with `ta.*` and the Series methods.
- Logic that needs the bars one by one (state, `if` on values, loops) goes in `eachBar((c) => ...)` or, for a
  strategy, `strategy.eachBar((c) => ...)`.
- The host runs the body again when bars arrive or an input changes; every run starts from scratch, so plain
  `let` variables are reset on each run (as the reference language resets `var` on a recalculation).

Order of a script: declaration, inputs, Series math, bar loops, outputs. Outputs can appear anywhere after the
values they plot.

## Declaration

```js
indicator("Average True Range Bands", {
  shorttitle: "ATR Bands", // legend title
  overlay: true,           // true: price pane; false (default): own pane
  precision: 2,            // decimals shown
  max_labels_count: 100,   // also max_lines_count, max_boxes_count, max_polylines_count (default 50)
});
const atr = ta.atr(14);
plot(close.add(atr.mul(2)), "Upper");
plot(close.sub(atr.mul(2)), "Lower");
```

`strategy(title, options)` replaces `indicator()` for a strategy (default `overlay: false`); its properties are in
[strategies.md](strategies.md). A script without a declaration runs with the title "Untitled" in its own pane.

## Inputs

Each `input.*` call declares the input for the host's settings and returns its current value: the host's
override when there is one, else the default.

Every kind takes an options object after the title. `...common` stands for the options of every kind: `group`,
`inline`, `tooltip`, `confirm`, `display`, `active`.

| Call | Returns |
|---|---|
| `input.int(defval, title, { minval, maxval, step, options: [...], ...common })` | integer (rounded; a choice list with `options`) |
| `input.float(defval, title, { minval, maxval, step, options: [...], ...common })` | number (a choice list with `options`) |
| `input.price(defval, title, { ...common })` | number (a price level; with `confirm`, the host can ask for it on the chart, and `inline` shared with an `input.time` makes one point) |
| `input.bool(defval, title, { ...common })` | boolean |
| `input.string(defval, title, { options: [...], ...common })` | string (a choice list with `options`) |
| `input.text_area(defval, title, { ...common })` | multi-line string |
| `input.color(defval, title, { ...common })` | colour string |
| `input.source("close", title, { ...common })` | Series (`open high low close volume hl2 hlc3 ohlc4 hlcc4`, or another script's output when the host allows it) |
| `input.timeframe("D", title, { options, ...common })` | timeframe string (`""`: the chart timeframe) |
| `input.session("0930-1600", title, { options, ...common })` | session string |
| `input.symbol("NASDAQ:AAPL", title, { options, ...common })` | ticker id for `request.security` |
| `input.time(timestamp("2024-01-01"), title, { ...common })` | UNIX time in ms |
| `input.enum(MaType.sma, title, { options: [...], ...common })` | a field of an enum made with `defineEnum()` (a choice list of its titles; `options`: some of its fields) |

The common options, as in the reference language:

| Option | Effect in the host's settings |
|---|---|
| `group` | a group title; every input with the same `group` is listed under it, at the place of the group's first input |
| `inline` | inputs with the same `inline` id share one row of their group (ungrouped inputs share rows among themselves); any kinds can share a row |
| `tooltip` | a help text shown next to the input |
| `confirm` | the host asks for the value when the script is added |
| `display` | where the value is shown besides the settings: `display.all`, `display.none`, `display.status_line`, `display.data_window` (default `none` for bool, color, time and text_area inputs, `all` for the others) |
| `active` | false greys the input out (it keeps its value) |

Inputs without `group` or `inline` keep a row of their own. The options have the reference language's names (`minval`, not `min`): an
unknown name throws with the closest names. The title can also be in the options object (`input.int(14, { title:
"Length", minval: 1 })`), or every argument named (`input.int({ defval: 14, title: "Length" })`).

```js
indicator("Inputs demo");
const showMa = input.bool(true, "Show MA", { group: "Average", inline: "ma" });
const maLength = input.int(20, "Length", { minval: 1, maxval: 500, group: "Average", inline: "ma", active: showMa });
const maColor = input.color(color.blue, "Colour", { group: "Average" });
const mode = input.string("Close", "Price", { options: ["Close", "HL2"], tooltip: "Price of the average" });
const src = mode === "HL2" ? hl2 : close; // inputs are plain values: JS operators work on them
plot(ta.sma(src, maLength), "MA", { color: maColor, display: showMa ? "all" : "none" });
```

The reference language's `enum` is `defineEnum({ field: "Title", ... })` (an empty title is the field name). Fields compare with
`===`, `String(field)` and `str.tostring(field)` give the title, `field.name` the name:

```js
const MaType = defineEnum({ sma: "Simple", ema: "Exponential" });
const maType = input.enum(MaType.sma, "Average");
const ma = maType === MaType.ema ? ta.ema(close, 20) : ta.sma(close, 20);
```

**Input ids.** The host sets inputs by id: the title in snake case (`"Fast length"` is `fast_length`, a repeated
title gets `_2`, `_3`). Keep titles stable: renaming one resets the user's value.

## Series

`close`, `open`, `high`, `low`, `volume`, `hl2`, `hlc3`, `ohlc4`, `hlcc4`, the `ta.*` results and the inputs from
`input.source` are `Series`: one number per bar, NaN for na.

| Reference language | Series method |
|---|---|
| `a + b`, `a - b`, `a * b`, `a / b`, `a % b`, `-a`, `math.pow(a, n)` | `a.add(b)`, `a.sub(b)`, `a.mul(b)`, `a.div(b)`, `a.mod(b)`, `a.neg()`, `a.pow(n)` |
| `a > b`, `a >= b`, `a < b`, `a <= b`, `a == b`, `a != b` | `a.gt(b)`, `a.gte(b)`, `a.lt(b)`, `a.lte(b)`, `a.eq(b)`, `a.neq(b)` (1 / 0, false with na) |
| `a and b`, `a or b`, `not a` | `a.and(b)`, `a.or(b)`, `a.not()` |
| `cond ? x : y` | `cond.iff(x, y)` (na and 0 are false) |
| `a[n]` | `a.offset(n)` (n >= 0) |

`b` can be a Series or a number. Comparisons follow the reference rules (1e-10 tolerance). `series.toArray()` gives
the values as a `number[]` (oldest first); `seriesOf(numbers)` turns an array with one value per bar back into a
Series.

```js
indicator("Body ratio", { overlay: false });
const body = close.sub(open);
const range = high.sub(low);
const ratio = range.gt(0).iff(body.div(range), 0);           // guard the division
plot(ratio, "Body / range", { style: plot.style_columns, color: color.when(ratio.gt(0), color.teal, color.red) });
hline(0);
```

`ta.*` takes Series and lengths (a plain number; `ta.sma`, `ta.wma`, `ta.stdev`, `ta.variance`, `ta.highest`,
`ta.lowest` also accept a Series of lengths) and returns a Series, or an array of Series for the tuples
(`ta.macd`, `ta.bb`, `ta.kc`, `ta.dmi`, `ta.supertrend`, `ta.ichimoku`, `ta.vwap(src, anchor, mult)`). The chart
functions read the bars themselves: `ta.atr(14)`, `ta.tr(true)`, `ta.sar()`, `ta.supertrend(3, 10)`,
`ta.dmi(14, 14)`, `ta.wpr(14)`, `ta.mfi(hlc3, 14)`, `ta.highest(20)` (high), `ta.pivothigh(5, 5)`. The volume
indicators are variables: `ta.obv`, `ta.accdist`, `ta.pvt`, `ta.nvi`, `ta.pvi`, `ta.iii`, `ta.wad`, `ta.wvad`.

## Bar loops: eachBar

`eachBar(fn)` calls `fn(c)` once per bar, oldest first, and returns a Series of the values it returns
(`true` / `false` become 1 / 0, no return value becomes NaN).

| `c.` | Value |
|---|---|
| `i`, `n` | bar index (the reference language's `bar_index`), number of bars (`c.i === c.n - 1` is the last bar; `c.get(barstate.islast) === 1` too, and live charts resume it) |
| `time` | bar open time, in the unit of the bars (UNIX seconds by default) |
| `open`, `high`, `low`, `close`, `volume` | the bar's prices |
| `get(series, k = 0)` | `series[k]` as a number (NaN before the first bar) |
| `prev(k = 1)` | this loop's own return value k bars back (a series that reads its own past) |

```js
indicator("ATR trailing stop", { overlay: true });
const atr = ta.atr(14);
let stop = NaN; // var float stop = na
let dir = 1;    // var int dir = 1
const dirs = [];
const trail = eachBar((c) => {
  const offset = 3 * c.get(atr);
  if (Number.isNaN(offset)) { dirs.push(NaN); return NaN; }
  if (dir === 1) {
    stop = Number.isNaN(stop) ? c.close - offset : Math.max(stop, c.close - offset);
    if (c.close < stop) { dir = -1; stop = c.close + offset; }
  } else {
    stop = Math.min(stop, c.close + offset);
    if (c.close > stop) { dir = 1; stop = c.close - offset; }
  }
  dirs.push(dir);
  return stop;
});
const up = seriesOf(dirs).eq(1);
plot(trail, "Stop", { style: plot.style_linebr, color: color.when(up, color.teal, color.red) });
plotshape(up.and(up.offset(1).not()), "Flip up", { style: shape.circle, location: location.belowbar, color: color.teal, size: size.tiny });
```

- A `let` before the loop is the reference language's `var`: it keeps its value from bar to bar. A `const` inside the callback is a
  plain per-bar variable.
- `persist(initial)` (declare it at the top level, read and write `.value` in one `eachBar` callback) is the reference language's `var`
  kept by the runtime: a host that runs the script with `createScriptRun` then calculates only the newest bar on each
  live update. A script that changes a `let` or an array declared outside the callback (`dirs.push(...)`), or reads
  a `persist` box outside the callback, is calculated in full on every update (same results, more time). For live
  charts, keep the state in `persist` boxes and give each output its own `eachBar` (it can read the other ones with
  `c.get()`).
- Several outputs from one loop: push into arrays declared before the loop, then `seriesOf(array)` (a full run on
  every live update; for live charts, one `eachBar` per output: see [performance.md](performance.md)).
- Plain `Math.*` is fine on numbers; the reference language's `math.*` is available too (`math.max`, `math.round`...).
- History: `c.get(x, k)` and `x.offset(k)` reach at most 5000 bars back (the built-in prices have no limit).
- `varip(initial)` (declare it at the top level, use `.value`) keeps its value through the intrabar runs of a
  strategy; without them it is a plain variable.
- A `ta.*` call in an `if` block or in the right side of `&&` / `||` sees only some bars in the reference language. To port that
  exactly, use the call sites of `callsite` (`import { callsite } from "oakscriptjs";`), e.g.
  `const since = callsite.barssince();` then `since(cond)` in the loop.

## Builtins

| Name | Value |
|---|---|
| `time`, `time_close`, `time_tradingday`, `timenow` | Series of UNIX ms |
| `time(tf, session?, timezone?)`, `time_close(tf, ...)` | period open / close time, NaN outside the session |
| `year(t)`, `month(t)`, `dayofmonth(t)`, `dayofweek(t)`, `hour(t)`, `minute(t)`, `second(t)`, `weekofyear(t)` | calendar fields of a time (number or Series) in the exchange time zone (or the given one) |
| `timestamp("2024-01-01")`, `timestamp(2024, 1, 1, 9, 30)` | UNIX ms |
| `barstate.isfirst / islast / isconfirmed / isrealtime / isnew / ishistory / islastconfirmedhistory` | Series of 1 / 0 |
| `session.isfirstbar / islastbar / ismarket / ispremarket / ispostmarket` | Series of 1 / 0 |
| `timeframe.period`, `timeframe.isintraday`, `timeframe.isdaily`, `timeframe.multiplier`..., `timeframe.change("W")`, `timeframe.in_seconds()` | chart timeframe values |
| `syminfo.tickerid`, `syminfo.mintick`, `syminfo.timezone`, `syminfo.currency`, `syminfo.type`... | symbol values |
| `str.tostring(x, "#.##")`, `str.format("{0} / {1}", a, b)`, `str.*` | text |
| `math.*`, `color.*`, `compare.*` | as in the reference language; `compare` gives the comparison of two numbers with the 1e-10 tolerance |

The time, session, timeframe and symbol values come from the host's chart context. An app supplies them; in your
own `executeScript` call pass them in the 4th argument, or the script stops with "... is not known: pass it as
executeScript(body, bars, inputs, { ... })".

```js
indicator("Session marks", { overlay: true });
const newDay = timeframe.change("D");
bgcolor(color.when(newDay, color.new(color.blue, 80)), { title: "New day" });
plotchar(barstate.islast, "Last", { char: "L", location: location.abovebar });
plot(close, "Close", { display: "none" });
```

## Drawings

`label.new`, `line.new`, `box.new`, `polyline.new`, `linefill.new` and `table.new` create objects; the host draws
the ones alive after the last bar. Create them in a bar loop with bar indexes (`c.i`) or bar times. Old objects
are deleted above `max_*_count` (default 50). To keep one object and move it, store it in a variable and update
it with the `set_*` functions, or hold it with `varDrawing()` (the reference language's `var line l = na`). See
[plotting.md](plotting.md#drawings).
