# Performance on live charts

A chart app runs a script on the whole history, then again on every price update of the forming bar. A host that runs
it with `createScriptRun` can **resume** it: it calculates only the newest bars, from the state of the last confirmed
bar, with the same results as a full run (on 10,000 daily bars, a 13-plot script: 7.4 ms in full, 0.4 ms resumed).
A script that keeps its state where the runtime cannot put it back is calculated in full on every update instead:
same values, more CPU, and a shorter way to the host's time limit. Make `resumed` the goal of every script.

## 1. Check first

```sh
npx oakscript check script.js
```

Read the `live updates:` line. `resumed` means only the newest bars are calculated on an update. `full runs` gives the
first reason met (table below): fix that reason before any other optimisation, then check again (the next reason, if
any, shows up then).

## 2. The script format

Write the script format of [SKILL.md](../SKILL.md#the-script-format): `indicator()` or `strategy()`, inputs, Series,
`eachBar()`. `createScriptRun` resumes this format. A source that exports `calculate(bars, inputs, chart)` runs its
own bar loop, which the runtime cannot resume.

## 3. State in persist() boxes

- The reference language's `var` is `const x = persist(initial)` at the top level, read and written as `x.value` inside **one**
  `eachBar()` callback. The runtime puts the box back to its value at the last confirmed bar before an update.
- Keep box values small (numbers, short plain objects): a box is copied at each update. Functions and class instances
  cannot be copied (a full-run reason); drawing objects can (`varDrawing()` or a box).
- One output per `eachBar()`. A block reads the outputs of the blocks before it with `c.get(series)`, and its own
  earlier values with `c.prev(k)`.
- Several outputs from the same state: one block per output, each with its own box, calling the same function
  (example below). Do not push into arrays declared before the loop: that is a full run.
- Per-bar colours from a bar loop: return a number from the block and map it to colours at the top level
  (`code.toArray().map(...)`), instead of pushing colours into an array inside the callback.

The reasons `live updates:` and `fullRunReason` give, and what to write instead:

| Reason | Instead |
|---|---|
| `eachBar() callback changes x outside it (use persist())`: `x = ...`, `x++`, `x.push(...)`, `x[c.i] = ...` on a `let` or an array declared outside the callback | a `persist()` box; for an extra output, another `eachBar()` |
| `persist() used outside eachBar()` (the box read at the top level) | read the block's output Series instead |
| `persist() used by two eachBar() blocks` | one box per block; the other block reads the output with `c.get()` |
| `a function in persist()`, `a class instance in persist()` | plain data in the box |
| `eachBar() inside eachBar()` | one level of blocks; a plain `for` loop inside the callback |
| `drawings in two eachBar() blocks`, `drawings in the script body after an eachBar() block` | all drawings of the script in one block (see 8) |
| `BarContext.n`, `last_bar_index` | `c.get(barstate.islast) === 1` for the last bar |
| `request.security`, `request.security_lower_tf`, `request.dividends / splits / earnings` | not resumed yet: use them only when the script needs them (see 7) |
| `timenow`, `math.random`, `varip` (in an indicator), `barstate.islastconfirmedhistory` | not resumed: use them only when the script needs them |
| `a resumed update differs from a full run (state kept outside persist()?)` | state the source check does not see, e.g. a function the callback calls changes a variable outside it: move it into a box |

A strategy is resumed when the host's order engine can save and restore its state: keep its state in boxes as above.

## 4. Series before the loop

Compute with `ta.*` and the Series methods (`.add`, `.gt`, `.iff`, `.offset`...) at the top level, then read numbers
in the callback with `c.get(series)` / `c.get(series, k)`. A `ta.*` call inside a callback throws. The `ta.*` Series
keep their state between updates: most of them step only the newest bars.

## 5. Series methods, not JS operators

`close.sub(open)`, `a.gt(b)`, `cond.iff(x, y)`, `x.offset(1)`. JS operators on a Series throw, and a Series used as a JS
boolean (`if (cond)`, `cond ? a : b`) is always true, with no error (rule 1 of [SKILL.md](../SKILL.md#rules)).

## 6. Bounded work per bar

- History reaches at most 5000 bars back (`c.get(x, k)`, `x.offset(k)`).
- No nested loop over all bars, no scan of the whole history in a callback: a `for` loop of `length` bars with
  `c.get(x, k)`, or a `ta.*` Series computed before the loop (`ta.highest`, `ta.sum`...).
- No new object, array or string per bar when a number or a box does the job; text (`str.tostring`, `str.format`) only
  on the bars that show it.

## 7. Other timeframes and symbols

`request.security` is calculated in full on every update for now: a script that uses it is never resumed. Use it only
when the script needs another timeframe or symbol, request only the timeframes and symbols it uses, and compute the
series inside the expression: `request.security("", "D", () => ta.ema(close, 20))`, never `() => myEma`.

## 8. Drawings

- Create all the drawings of the script in **one** `eachBar()` block, only on the bars that need them (a pivot, a
  signal, the last bar).
- Objects created at the top level **before the first** `eachBar()` block (a `table.new` dashboard) are the same
  objects on each update: fill them in the block. A drawing call at the top level after a block is a full run.
- For the last bar, test `c.get(barstate.islast) === 1`, not `c.i === c.n - 1`. To move one object, hold it with
  `varDrawing()` and use the `set_*` functions instead of creating one per update.

## 9. After a change

Run `npx oakscript check script.js` again: exit code 0 (or 2 with warnings you have read) and
`live updates: resumed`. For a port, add `--export chart-export.csv` to confirm the values did not change.

## Example

An ATR trailing stop with two outputs (the stop and its direction), coloured per bar, a label on each flip and a
table, resumed on live updates:

```js
indicator("ATR trailing stop (live)", { overlay: true, max_labels_count: 20 });
const mult = input.float(3, "Multiplier", { minval: 0.1 });
const atr = ta.atr(14);
// Objects of the script body come before the first eachBar() block.
const info = table.new(position.top_right, 1, 1, color.new(color.black, 20));

// One bar of the trailing stop, on the state object it is given (`var stop`, `var dir` in the reference language).
function trail(s, c) {
  const offset = mult * c.get(atr);
  if (Number.isNaN(offset)) return;
  if (s.dir === 1) {
    s.stop = Number.isNaN(s.stop) ? c.close - offset : Math.max(s.stop, c.close - offset);
    if (c.close < s.stop) { s.dir = -1; s.stop = c.close + offset; }
  } else {
    s.stop = Math.min(s.stop, c.close + offset);
    if (c.close > s.stop) { s.dir = 1; s.stop = c.close - offset; }
  }
}

// One box per block: the same state, one output each.
const stopState = persist({ stop: NaN, dir: 1 });
const dirState = persist({ stop: NaN, dir: 1 });
const stop = eachBar((c) => { trail(stopState.value, c); return stopState.value.stop; });
const dir = eachBar((c) => { trail(dirState.value, c); return dirState.value.dir; });

// Per-bar colours mapped from the output, at the top level.
const colors = dir.toArray().map((d) => (d === 1 ? color.teal : color.red));
plot(stop, "Stop", { style: plot.style_linebr, color: colors });

// All drawings in one block.
const flip = dir.neq(dir.offset(1)).and(bar_index.gt(0));
eachBar((c) => {
  if (c.get(flip) === 1) {
    const up = c.get(dir) === 1;
    label.new(c.i, up ? c.low : c.high, up ? "Up" : "Down", {
      style: up ? label.style_label_up : label.style_label_down,
      color: up ? color.teal : color.red,
      textcolor: color.white,
    });
  }
  if (c.get(barstate.islast) === 1) {
    table.cell(info, 0, 0, "Stop " + str.tostring(c.get(stop), "#.##"), { text_color: color.white });
  }
});
```
