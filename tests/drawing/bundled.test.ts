/**
 * The drawing objects in a bundled app (#224). The registry and linefills add private fields to existing objects with
 * `new X(obj)`; a bundler's tree-shaking dropped those statements (their constructors only write to `this`), so a
 * bundled `linefill.new()` threw "Cannot write to private field" and deleted objects were never marked deleted.
 * This test bundles the built package (`npm run build` first, as CI does) with Rollup and runs it.
 */
import { existsSync } from 'fs';
import { resolve } from 'path';
import { rollup } from 'rollup';

const DIST = resolve(__dirname, '../../dist/esm/index.js');

const ENTRY = `import { line, linefill } from ${JSON.stringify(DIST)};
const a = line.new(0, 1, 1, 1, 'bar_index', 'none', '#00ff00');
const b = line.new(0, 2, 1, 2);
const first = linefill.new(a, b, '#ffffff26');
const again = linefill.new(a, b, '#00000026');
line.delete(a);
line.set_color(a, '#ff0000');
result.sameFill = first === again;
result.fillColor = again.color;
result.deletedLineColor = a.color;`;

async function runBundled(): Promise<Record<string, unknown>> {
  const bundle = await rollup({
    input: 'entry',
    external: ['lightweight-charts'],
    onwarn: () => {},
    plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? ENTRY : null) }],
  });
  const { output } = await bundle.generate({ format: 'cjs' });
  const result: Record<string, unknown> = {};
  new Function('require', 'module', 'exports', 'result', output[0].code)(() => ({}), { exports: {} }, {}, result);
  return result;
}

describe('bundled package (#224)', () => {
  it('keeps the private-field stamps through tree-shaking', async () => {
    expect(existsSync(DIST)).toBe(true);
    const result = await runBundled();
    expect(result.sameFill).toBe(true);
    expect(result.fillColor).toBe('#00000026');
    // a deleted line takes no new colour
    expect(result.deletedLineColor).toBe('#00ff00');
  });
});
