/**
 * Deleting na (`var line l = na` then `line.delete(l)`) deletes nothing and does not stop the script (#222, #223).
 * Expected values: PineScript, the first bars of the swap and delete scripts below (the count of live objects per bar)
 * for lines, labels, boxes and polylines; linefills and tables follow the same rule.
 */
import { runScript, syntheticBars } from '../skills/harness';

const BARS = syntheticBars(40);

const make: Record<string, string> = {
  line: 'line.new(c.i, c.high, c.i + 1, c.high)',
  label: 'label.new(c.i, c.high, "x")',
  box: 'box.new(c.i, c.high, c.i + 1, c.low)',
  polyline: 'polyline.new([chart.point.from_index(c.i - 1, c.low), chart.point.from_index(c.i, c.high)])',
};
const max: Record<string, string> = {
  line: 'max_lines_count',
  label: 'max_labels_count',
  box: 'max_boxes_count',
  polyline: 'max_polylines_count',
};

/** var x = na; on every bar (or every 2nd bar) x.delete(cur), cur := new; plus one more object every 3rd bar (swap). */
function counts(kind: string, swap: boolean): number[] {
  const src = `indicator("x", { overlay: true, ${max[kind]}: 10 });
const cur = varDrawing();
plot(eachBar((c) => {
  ${swap ? '' : 'if (c.i % 2 === 0) '}${kind}.delete(cur.value);
  cur.value = ${make[kind]};
  ${swap ? `if (c.i % 3 === 0) ${make[kind]};` : ''}
  return ${kind}.all.length;
}), "n");`;
  return runScript(src, BARS).run.result.plots.plot0!.slice(0, 16).map((p) => p.value);
}

describe('*.delete(na) (#222)', () => {
  it.each(['line', 'label', 'box', 'polyline'])('%s: delete of na on bar 0, then swap', (kind) => {
    expect(counts(kind, true)).toEqual([2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7]);
  });

  it.each(['line', 'label', 'box', 'polyline'])('%s: delete of na on bar 0, then every 2nd bar', (kind) => {
    expect(counts(kind, false)).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9]);
  });

  // linefill and table: the rule of the four kinds above (#223)
  it('linefill: delete of na on bar 0, then the previous linefill on each bar', () => {
    const src = `indicator("x", { overlay: true });
const cur = varDrawing();
plot(eachBar((c) => {
  linefill.delete(cur.value);
  const a = line.new(c.i, c.high, c.i + 1, c.high);
  const b = line.new(c.i, c.low, c.i + 1, c.low);
  cur.value = linefill.new(a, b, color.blue);
  return linefill.all.length;
}), "n");`;
    expect(runScript(src, BARS).run.result.plots.plot0!.map((p) => p.value)).toEqual(BARS.map(() => 1));
  });

  it('table: delete of na on bar 0, then the previous table on each bar', () => {
    const src = `indicator("x", { overlay: true });
const cur = varDrawing();
plot(eachBar(() => {
  table.delete(cur.value);
  cur.value = table.new(position.top_right, 1, 1);
  return table.all.length;
}), "n");`;
    expect(runScript(src, BARS).run.result.plots.plot0!.map((p) => p.value)).toEqual(BARS.map(() => 1));
  });

  it('a deleted object and na are both na after delete', () => {
    const src = `indicator("x", { overlay: true });
plot(eachBar((c) => {
  line.delete(undefined);
  const l = line.new(c.i, c.high, c.i + 1, c.high);
  line.delete(l);
  return na(l) ? 1 : 0;
}), "n");`;
    expect(runScript(src, BARS).run.result.plots.plot0!.every((p) => p.value === 1)).toBe(true);
  });
});
