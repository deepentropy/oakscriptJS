/**
 * The live-chart page of the agent guide (skills/oakscript/reference/performance.md, #220): its example scripts are
 * resumed by a live chart (no full-run reason), and the full-run reasons its table names are the ones the runtime
 * gives.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { incrementalReason } from '../../src/check/harness';
import { syntheticBars } from './harness';

const SKILL = join(__dirname, '../../skills/oakscript');
const PAGE = readFileSync(join(SKILL, 'reference/performance.md'), 'utf8');
const BARS = syntheticBars(600);

const scripts = PAGE.split('```js\n')
  .slice(1)
  .map((block) => block.split('```')[0]!)
  .filter((code) => /^(indicator|strategy)\(/m.test(code));

describe('skills/oakscript/reference/performance.md', () => {
  it('is linked from SKILL.md', () => {
    expect(readFileSync(join(SKILL, 'SKILL.md'), 'utf8')).toContain('reference/performance.md');
  });

  it('has example scripts', () => {
    expect(scripts.length).toBeGreaterThan(0);
  });

  it.each(scripts.map((code, k) => [k, code] as const))('example %i is resumed', (_k, code) => {
    expect(incrementalReason(code, BARS)).toBeNull();
  });

  // each pattern of the page's table, with the reason it gives
  it.each([
    ['let n = 0; plot(eachBar((c) => (n = c.close > c.open ? n + 1 : 0)), "N");', 'eachBar() callback changes n outside it (use persist())'],
    ['const d = []; plot(eachBar((c) => { d.push(c.close); return c.close; }), "N"); plot(seriesOf(d), "D");', 'eachBar() callback changes d outside it (use persist())'],
    ['const b = persist(0); plot(eachBar(() => (b.value += 1)), "N"); const x = b.value;', 'persist() used outside eachBar()'],
    ['const b = persist(0); plot(eachBar(() => (b.value += 1)), "N"); plot(eachBar(() => b.value), "M");', 'persist() used by two eachBar() blocks'],
    ['plot(eachBar((c) => (c.i === c.n - 1 ? 1 : 0)), "L");', 'BarContext.n'],
    ['plot(close, "C"); eachBar((c) => { if (c.i % 50 === 0) label.new(c.i, c.high, "x"); }); eachBar((c) => { if (c.i % 70 === 0) line.new(c.i, c.low, c.i + 1, c.low); });', 'drawings in two eachBar() blocks'],
    ['plot(request.security("", "D", () => ta.ema(close, 20)), "E");', 'request.security'],
  ])('%s', (body, reason) => {
    expect(incrementalReason(`indicator("T");\n${body}`, BARS)).toBe(reason);
  });

  it('the resumed forms of the table', () => {
    const resumed = [
      'const b = persist(0); const n = eachBar(() => (b.value += 1)); plot(eachBar((c) => c.get(n) * 2), "M");',
      'plot(eachBar((c) => c.get(barstate.islast)), "L");',
      'plot(close, "C"); const t = table.new(position.top_right, 1, 1); eachBar((c) => { if (c.get(barstate.islast) === 1) table.cell(t, 0, 0, "x"); });',
    ];
    for (const body of resumed) expect([body, incrementalReason(`indicator("T");\n${body}`, BARS)]).toEqual([body, null]);
  });
});
