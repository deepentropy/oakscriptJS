# Recipes

Eleven indicators to copy and adapt. Each recipe is a script: put it inside `defineIndicator(() => { ... })` (see
[Your first indicator](first-indicator.md)), or paste it as it is in an app that runs oakscriptjs scripts (the names
`indicator`, `input`, `plot`, `ta`, `close`... are given by the app). Every recipe here is run by the library's tests.

| # | Recipe | You learn |
|---|---|---|
| 1 | [Average that changes colour with the trend](#1-average-that-changes-colour-with-the-trend) | a colour per bar |
| 2 | [Two averages crossing, with arrows and alerts](#2-two-averages-crossing-with-arrows-and-alerts) | signals, alerts |
| 3 | [RSI with overbought and oversold levels](#3-rsi-with-overbought-and-oversold-levels) | own pane, levels, fill |
| 4 | [Bands around an average](#4-bands-around-an-average) | math on lines, fill between lines |
| 5 | [Breakout of the highest high](#5-breakout-of-the-highest-high) | previous bar's value |
| 6 | [Candles coloured by the trend](#6-candles-coloured-by-the-trend) | bar colours |
| 7 | [Background in overbought zones](#7-background-in-overbought-zones) | background colours |
| 8 | [Volume spikes](#8-volume-spikes) | markers with text |
| 9 | [Trailing stop](#9-trailing-stop) | a value carried from bar to bar |
| 10 | [Labels on swing highs and lows](#10-labels-on-swing-highs-and-lows) | drawings |
| 11 | [Bullish RSI divergence](#11-bullish-rsi-divergence) | comparing two swings |

## 1. Average that changes colour with the trend

```js
indicator("Trend average", { overlay: true });
const length = input.int(50, "Length", { minval: 1 });
const average = ta.ema(close, length);
const rising = average.gt(average.offset(1)); // higher than on the previous bar
plot(average, "Average", { color: color.when(rising, color.green, color.red), linewidth: 2 });
```

## 2. Two averages crossing, with arrows and alerts

```js
indicator("Average cross", { overlay: true });
const fastLength = input.int(9, "Fast length", { minval: 1 });
const slowLength = input.int(21, "Slow length", { minval: 1 });
const fast = ta.ema(close, fastLength);
const slow = ta.ema(close, slowLength);
plot(fast, "Fast", { color: color.teal });
plot(slow, "Slow", { color: color.orange });

const crossUp = ta.crossover(fast, slow);
const crossDown = ta.crossunder(fast, slow);
plotshape(crossUp, "Buy", { style: shape.triangleup, location: location.belowbar, color: color.green, size: size.small });
plotshape(crossDown, "Sell", { style: shape.triangledown, location: location.abovebar, color: color.red, size: size.small });

// An app lists these in its alert dialog.
alertcondition(crossUp, "Buy", "The fast average crossed above the slow one");
alertcondition(crossDown, "Sell", "The fast average crossed below the slow one");
```

## 3. RSI with overbought and oversold levels

Without `overlay: true`, the indicator has its own pane.

```js
indicator("My RSI");
const length = input.int(14, "Length", { minval: 1 });
const upper = input.int(70, "Overbought", { minval: 50, maxval: 100 });
const lower = input.int(30, "Oversold", { minval: 0, maxval: 50 });
plot(ta.rsi(close, length), "RSI", { color: color.purple });
const top = hline(upper, "Overbought", { color: color.red });
const bottom = hline(lower, "Oversold", { color: color.green });
fill(top, bottom, { color: color.new(color.purple, 90), title: "Zone" });
```

## 4. Bands around an average

```js
indicator("Average bands", { overlay: true });
const length = input.int(20, "Length", { minval: 1 });
const width = input.float(2, "Width (standard deviations)", { minval: 0.1, step: 0.1 });
const middle = ta.sma(close, length);
const distance = ta.stdev(close, length).mul(width);
plot(middle, "Middle", { color: color.blue });
const up = plot(middle.add(distance), "Upper", { color: color.gray });
const down = plot(middle.sub(distance), "Lower", { color: color.gray });
fill(up, down, { color: color.new(color.blue, 92), title: "Band" });
```

## 5. Breakout of the highest high

`.offset(1)` is the value on the previous bar: a breakout is a close above the highest high of the bars *before*.

```js
indicator("Breakout", { overlay: true });
const length = input.int(20, "Length", { minval: 1 });
const highest = ta.highest(high, length).offset(1);
const lowest = ta.lowest(low, length).offset(1);
plot(highest, "Highest high", { color: color.green });
plot(lowest, "Lowest low", { color: color.red });
plotshape(close.gt(highest), "Breakout up", { style: shape.arrowup, location: location.belowbar, color: color.green });
plotshape(close.lt(lowest), "Breakout down", { style: shape.arrowdown, location: location.abovebar, color: color.red });
```

## 6. Candles coloured by the trend

```js
indicator("Trend candles", { overlay: true });
const length = input.int(50, "Length", { minval: 1 });
const average = ta.sma(close, length);
plot(average, "Average", { color: color.gray });
barcolor(color.when(close.gt(average), color.green, color.red));
```

## 7. Background in overbought zones

`color.when(condition, colour)` gives no colour where the condition is false.

```js
indicator("RSI zones");
const rsi = ta.rsi(close, input.int(14, "Length", { minval: 1 }));
plot(rsi, "RSI", { color: color.purple });
bgcolor(color.when(rsi.gt(70), color.new(color.red, 85)), { title: "Overbought" });
bgcolor(color.when(rsi.lt(30), color.new(color.green, 85)), { title: "Oversold" });
```

## 8. Volume spikes

```js
indicator("Volume spikes", { overlay: true });
const length = input.int(20, "Average length", { minval: 1 });
const factor = input.float(2, "Spike factor", { minval: 1, step: 0.5 });
const spike = volume.gt(ta.sma(volume, length).mul(factor));
plot(ta.sma(close, length), "Average", { color: color.gray });
plotshape(spike, "Spike", { style: shape.labelup, location: location.belowbar, text: "Vol", color: color.blue, textcolor: color.white });
```

## 9. Trailing stop

A stop that only moves in the trade's direction depends on its own previous value: compute it bar by bar with
`eachBar`. Inside, values are plain numbers; what the callback returns becomes a line of values.

```js
indicator("ATR trailing stop", { overlay: true });
const length = input.int(14, "ATR length", { minval: 1 });
const factor = input.float(3, "ATR factor", { minval: 0.5, step: 0.5 });
const atr = ta.atr(length);

let stop = NaN;     // the stop of the previous bar
let long = true;    // long or short
const trail = eachBar((c) => {
  const distance = c.get(atr) * factor;
  if (Number.isNaN(distance)) return NaN;
  if (Number.isNaN(stop)) stop = c.close - distance;
  if (long) {
    if (c.close < stop) { long = false; stop = c.close + distance; }
    else stop = Math.max(stop, c.close - distance);
  } else {
    if (c.close > stop) { long = true; stop = c.close - distance; }
    else stop = Math.min(stop, c.close + distance);
  }
  return stop;
});
plot(trail, "Stop", { color: color.orange, style: plot.style_linebr });
```

## 10. Labels on swing highs and lows

A swing high is a high with `strength` lower highs on each side, so it is known `strength` bars later: the label goes
back to its bar (`c.i - strength`). An indicator keeps 50 labels unless `max_labels_count` says more.

```js
indicator("Swing labels", { overlay: true, max_labels_count: 500 });
const strength = input.int(5, "Swing strength", { minval: 1 });
const swingHigh = ta.pivothigh(high, strength, strength);
const swingLow = ta.pivotlow(low, strength, strength);
plot(ta.sma(close, 20), "Average", { color: color.gray });
eachBar((c) => {
  const h = c.get(swingHigh);
  const l = c.get(swingLow);
  if (!Number.isNaN(h)) label.new(c.i - strength, h, "H", { style: label.style_label_down, color: color.red, textcolor: color.white });
  if (!Number.isNaN(l)) label.new(c.i - strength, l, "L", { style: label.style_label_up, color: color.green, textcolor: color.white });
});
```

## 11. Bullish RSI divergence

The price makes a lower low while the RSI makes a higher low: selling slows down. Each swing low of the RSI is
compared with the previous one.

```js
indicator("RSI divergence");
const rsi = ta.rsi(close, input.int(14, "RSI length", { minval: 1 }));
const strength = input.int(5, "Swing strength", { minval: 1 });
const swingLow = ta.pivotlow(rsi, strength, strength);
plot(rsi, "RSI", { color: color.purple });

let previousRsi = NaN;
let previousPrice = NaN;
const divergence = eachBar((c) => {
  if (Number.isNaN(c.get(swingLow))) return 0;
  const rsiLow = c.get(rsi, strength);   // the swing is `strength` bars back
  const priceLow = c.get(low, strength);
  const found = rsiLow > previousRsi && priceLow < previousPrice ? 1 : 0;
  previousRsi = rsiLow;
  previousPrice = priceLow;
  return found;
});
plotshape(divergence, "Bullish divergence", { style: shape.labelup, location: location.bottom, text: "Div", color: color.green, textcolor: color.white, offset: -strength });
alertcondition(divergence, "Bullish divergence", "Bullish RSI divergence");
```
