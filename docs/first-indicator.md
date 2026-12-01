# Your first indicator in 5 minutes

This page is for traders who know what an indicator should show but have little coding experience. You will write
a moving average, run it on price data, change its settings, and learn what the error messages mean.

An indicator script has three parts, always in this order:

1. **Its name and where it is drawn**: `indicator("My average", { overlay: true })`. `overlay: true` draws it on the
   price chart; leave it out to draw it in its own pane below (RSI, MACD...).
2. **Its settings**: `input.int(20, "Length")` declares a setting called "Length" with the default 20 and gives
   back its current value.
3. **What it calculates and draws**: `plot(ta.sma(close, length), "Average")` draws the simple moving average of
   the closing price.

## 1. Set up a folder

You need [Node.js](https://nodejs.org) 18 or newer. In a terminal:

```bash
mkdir my-indicators
cd my-indicators
npm init -y
npm install oakscriptjs
```

## 2. Write the indicator

Create a file `my-average.mjs` with this content:

```js
import { defineIndicator, indicator, input, plot, ta, close, color } from 'oakscriptjs/script';

// 1. The indicator: name, settings, what it draws.
const myAverage = defineIndicator(() => {
  indicator('My average', { overlay: true });
  const length = input.int(20, 'Length', { minval: 1 });
  plot(ta.sma(close, length), 'Average', { color: color.orange, linewidth: 2 });
});

// 2. Price data: one bar per day, oldest first. `time` is in seconds (UNIX time).
//    Here, made-up prices; use your own data instead.
const bars = Array.from({ length: 60 }, (_, i) => {
  const price = 100 + 10 * Math.sin(i / 8);
  return { time: 1704067200 + i * 86400, open: price - 1, high: price + 2, low: price - 2, close: price, volume: 1000 };
});

// 3. Calculate and show the last value.
const result = myAverage.calculate(bars);
const average = result.plots.plot0; // the first plot() of the script
console.log('Bars with a value:', average.length);
console.log('Last average:', average[average.length - 1].value.toFixed(2));
```

## 3. Run it

```bash
node my-average.mjs
```

It prints the number of bars with a value (the first 19 bars have none: a 20-bar average needs 20 bars) and the last
value of the average.

## 4. Change a setting

Each setting has an id made from its title: "Length" becomes `length`, "Fast length" becomes `fast_length`. Give
the values to change to `calculate`; the others keep their default:

```js
import { defineIndicator, indicator, input, plot, ta, close } from 'oakscriptjs/script';

const myAverage = defineIndicator(() => {
  indicator('My average', { overlay: true });
  const length = input.int(20, 'Length', { minval: 1 });
  plot(ta.sma(close, length), 'Average');
});

console.log(myAverage.inputConfig.map((s) => `${s.id}: ${s.title}, default ${s.defval}`)); // [ 'length: Length, default 20' ]
console.log(myAverage.defaultInputs); // { length: 20 }

const bars = Array.from({ length: 80 }, (_, i) => ({ time: 1704067200 + i * 86400, open: 100, high: 101, low: 99, close: 100 + (i % 10), volume: 1000 }));
const slow = myAverage.calculate(bars, { length: 50 });
console.log(slow.plots.plot0.length); // 31: values from the 50th bar on
```

`myAverage` also tells a chart everything it needs: `metadata` (title, `overlay`), `inputConfig` (the settings
dialog), `plotConfig` (the lines, their titles and colours), `hlineConfig` (fixed levels).

## 5. When something is wrong

`defineIndicator` checks what you write and stops with a message that says what to change:

| You wrote | Message |
|---|---|
| `calculate(bars, { lenght: 5 })` | `There is no input "lenght". Did you mean "length"?` |
| `calculate(bars, { length: 500 })` with `maxval: 50` | `Input "Length" (length): 500 is above the maximum, 50.` |
| `plot(x, 'A', { colour: color.red })` | `plot(): there is no option "colour". Did you mean "color"?` |
| `plot(x, 'A', { color: 'red' })` | `plot(): the color "red" is a colour name: write color.red (without quotes).` |
| a script without `indicator(...)` | `start the script with indicator("Its title")` |

It also warns, without stopping, when the script made more labels, lines or boxes than it may keep (the oldest are
deleted), and says which setting raises the limit.

## 6. Five rules to remember

1. **Lines of values use methods, not `+ - * / >`.** `close`, `ta.sma(close, 20)`... hold one value per bar. Write
   `close.sub(open)` for close minus open, `close.gt(average)` for "close above the average"; `.add`, `.sub`,
   `.mul`, `.div`, `.gt`, `.lt`, `.gte`, `.lte`, `.eq`, `.and`, `.or`.
2. **The value of the previous bar** is `.offset(1)`: `close.gt(close.offset(1))` is "the close went up".
3. **Settings are plain values**: `if (mode === 'Fast')`, `length * 2` work on them.
4. **Bar by bar**: when a value depends on the previous bars' decisions (a trailing stop, a counter), use
   `eachBar((c) => { ... })`; inside, `c.close`, `c.get(average)`, `c.get(average, 1)` are plain numbers. See the
   recipes.
5. **Colours**: `color.red`, `color.new(color.red, 80)` (80 % transparent), `"#ff0000"`; a colour that depends on
   the bar: `color.when(close.gt(open), color.green, color.red)`.

## 7. Easier ways to write it

The same indicator can be written in plain words, as a formula, or without code at all:

```js
import { defineIndicator, indicator, input, plot, calc, formula, close } from 'oakscriptjs/script';

const cross = defineIndicator(() => {
  indicator('Average cross', { pane: 'auto' });                    // 'auto': the price chart for prices, its own pane otherwise
  const fast = input.int(9, 'Fast length', { id: 'fast', minval: 1 }); // id: the name of the setting stays "fast"
  const slow = input.int(21, 'Slow length', { id: 'slow', minval: 1 });
  const fastLine = calc.average(close, fast, 'exponential');         // plain-English names: calc.*
  const slowLine = formula('ema(close, slow)', { slow });             // or a formula, as in a spreadsheet
  plot(fastLine, 'Fast');                                             // plots without a colour get different colours
  plot(slowLine, 'Slow');
  plot(calc.crossesAbove(fastLine, slowLine), 'Crossed', { display: 'none' });
});

const bars = Array.from({ length: 120 }, (_, i) => ({ time: 1704067200 + i * 86400, open: 100, high: 102, low: 98, close: 100 + 5 * Math.sin(i / 6), volume: 1000 }));
console.log(cross.metadata.overlay, cross.plotConfig.map((p) => p.color).join(' '));
console.log(cross.calculate(bars, { fast: 5 }).plots.plot2.filter((p) => p.value === 1).length > 0);
```

- `calc.average(source, length, kind)` (kind: 'simple', 'exponential', 'weighted', 'smoothed', 'hull',
  'volume-weighted'), `calc.crossesAbove`, `calc.crossesBelow`, `calc.above`, `calc.below`, `calc.between`,
  `calc.previous`, `calc.change`, `calc.percentChange`, `calc.highest`, `calc.lowest`, `calc.isRising`,
  `calc.isFalling`, `calc.standardDeviation`, `calc.ifElse`, `calc.all`, `calc.any`.
- `color.fade(color.red, 0.8)`: the colour 80 % faded (0 unchanged, 1 invisible).
- **Without code**: the whole indicator in a JSON file, see [Indicators without code](no-code.md).
- **See it while you write it**: `npx oakscript preview my-indicator.js` (or `.json`) opens a chart in the browser that
  is drawn again each time you save the file, with the settings beside it.

## Next

- [Indicators without code](no-code.md): the JSON format and the formulas.
- [Recipes](recipes.md): eleven indicators to copy and adapt (crossover alerts, bands, signals, divergences...).
- [Guide](guide.md): every function, for when you need more.
