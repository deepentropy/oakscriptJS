/**
 * #217: ichimoku without a future bar, conditions that are any non-zero value, whole-number offsets, the helpers
 * scripts no longer see, named arguments of the new_* aliases, the polyline colour, color.from_hex, calc.percentChange
 * from 0 and the unit-first timeframes of timeframe.info.
 */
import {
  executeScript, ta, close, high, low, bar_index, math, polyline, line, eachBar, calc, color, timeframe, chart,
} from '../../src/script';
import type { Bar } from '../../src/types';

const BARS: Bar[] = Array.from({ length: 80 }, (_, i) => ({
  time: 86400 * (i + 1),
  open: 100 + Math.sin(i / 5) * 5,
  high: 104 + Math.sin(i / 5) * 5,
  low: 96 + Math.sin(i / 5) * 5,
  close: 100 + Math.sin(i / 5) * 5 + (i % 3),
  volume: 1000,
}));

/** The values of a Series computed in a run. */
function run<T>(body: () => T, bars: Bar[] = BARS): T {
  let out: T | undefined;
  executeScript(() => {
    out = body();
  }, bars);
  return out!;
}

describe('#217', () => {
  test('the lagging span of ta.ichimoku is the close: no value reads a later bar', () => {
    const full = run(() => ta.ichimoku(9, 26, 52, 26).map((s) => s.toArray()));
    const cut = run(() => ta.ichimoku(9, 26, 52, 26).map((s) => s.toArray()), BARS.slice(0, 50));
    expect(full[4]).toEqual(BARS.map((b) => b.close));
    // the first 50 bars give the same values with or without the bars after them
    for (let k = 0; k < 5; k++) expect(full[k]!.slice(0, 50)).toEqual(cut[k]);
  });

  test('ta.barssince / ta.valuewhen: any non-zero value that is not NaN is true', () => {
    const [since, when] = run(() => {
      const cond = bar_index.mod(10).eq(0).mul(2); // 2 every 10 bars
      return [ta.barssince(cond).toArray(), ta.valuewhen(cond, bar_index, 0).toArray()];
    });
    expect(since.slice(0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1]);
    expect(when.slice(8, 12)).toEqual([0, 0, 10, 10]);
    const nan = run(() => ta.barssince(close.sub(close).div(0)).toArray()); // 0 / 0 = NaN: never true
    expect(nan.every(Number.isNaN)).toBe(true);
  });

  test('Series.offset takes a whole number of bars', () => {
    expect(() => run(() => close.offset(1.5))).toThrow('whole number');
    expect(() => run(() => close.offset(NaN))).toThrow('whole number');
    expect(run(() => close.offset(2).toArray()[2])).toBe(BARS[0]!.close);
  });

  test('math.resetRandom and the polyline test helpers are not part of the script API', () => {
    expect('resetRandom' in math).toBe(false);
    expect(typeof math.seededRandom).toBe('function');
    expect('clear_all' in polyline).toBe(false);
    expect('reset_id_counter' in polyline).toBe(false);
  });

  test('line.new_line takes the named arguments of line.new; polylines default to color.blue', () => {
    const result = executeScript(() => {
      eachBar((c) => {
        if (c.i !== c.n - 1) return;
        line.new_line(c.i - 5, 100, c.i, 101, { color: color.red, width: 3 });
        polyline.new([chart.point.from_index(c.i - 5, 100), chart.point.from_index(c.i, 101)]);
      });
    }, BARS).result;
    expect(result.lines![0]).toMatchObject({ color: color.red, width: 3 });
    expect(result.polylines![0]!.lineColor).toBe(color.blue);
  });

  test('color.from_hex: 3, 4, 6 and 8 digits; anything else is refused', () => {
    expect(color.from_hex('#FFF')).toBe('rgb(255, 255, 255)');
    expect(color.from_hex('f00')).toBe('rgb(255, 0, 0)');
    expect(color.from_hex('#0000FF80')).toBe('rgba(0, 0, 255, 0.502)');
    expect(color.from_hex('#0000FF80', 0)).toBe('rgb(0, 0, 255)');
    expect(color.from_hex('#00F0', 20)).toBe('rgba(0, 0, 255, 0.8)');
    expect(() => color.from_hex('#GG0000')).toThrow(RangeError);
    expect(() => color.from_hex('#12345')).toThrow(RangeError);
  });

  test('calc.percentChange from an earlier value of 0 is NaN', () => {
    const bars = BARS.slice(0, 3).map((b, i) => ({ ...b, close: [0, 5, 10][i]! }));
    expect(run(() => calc.percentChange(close).toArray(), bars)).toEqual([NaN, NaN, 100]);
  });

  test('timeframe.info reads the unit-first form that timeframe.in_seconds reads', () => {
    expect(timeframe.info('S30')).toMatchObject({ period: '30S', multiplier: 30, isseconds: true });
    expect(timeframe.info('D2')).toMatchObject({ period: '2D', isdaily: true });
    expect(timeframe.in_seconds('S30')).toBe(30);
    expect(() => timeframe.info('1H')).toThrow(RangeError);
    expect(() => timeframe.info('')).toThrow(RangeError);
  });
});

void high;
void low;
