/**
 * na() of a number or a text is not a use of the drawings (#221): a script that calls color.when(), na() or nz() at
 * the top level after an eachBar() block, or in two blocks, is resumed by a live chart; drawings in two blocks are
 * still a full-run reason.
 */
import { incrementalReason, syntheticBars } from '../../src/check/harness';

const BARS = syntheticBars(300);
const reason = (body: string): string | null => incrementalReason(`indicator("T", { overlay: true });\n${body}`, BARS);

describe('incremental runs: na() is not a drawing use (#221)', () => {
  it('color.when() after an eachBar() block', () => {
    expect(reason('const s = eachBar((c) => c.close);\nplot(s, "S", { color: color.when(close.gt(s), color.teal, color.red) });')).toBeNull();
  });

  it('na() and nz() on numbers in two blocks', () => {
    expect(
      reason('const a = eachBar((c) => (na(c.get(close, 1)) ? 0 : c.close));\nplot(eachBar((c) => nz(c.get(a, 1), 1)), "B");\nplot(a, "A");')
    ).toBeNull();
  });

  it('drawings in two blocks are still a full-run reason', () => {
    expect(
      reason('plot(close, "C");\neachBar((c) => { if (c.i % 50 === 0) label.new(c.i, c.high, "x"); });\neachBar((c) => { if (c.i % 70 === 0) line.new(c.i, c.low, c.i + 1, c.low); });')
    ).toBe('drawings in two eachBar() blocks');
  });

  it('a varDrawing() deleted while na, on a live chart', () => {
    expect(
      reason('plot(close, "C");\nconst keep = varDrawing();\neachBar((c) => { if (c.get(barstate.islast) === 1) { line.delete(keep.value); keep.value = line.new(c.i - 5, c.low, c.i, c.low); } });')
    ).toBeNull();
  });
});
