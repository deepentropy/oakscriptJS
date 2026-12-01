/**
 * The beginner pages run: every ```js block of docs/first-indicator.md (a module that imports oakscriptjs/script) and
 * docs/recipes.md (a script, run in strict mode on synthetic bars, with no warning and plots that have values).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import * as api from '../../src/script';
import { executeScript } from '../../src/script';
import { compileScript, syntheticBars, testChart } from '../../src/check/harness';

const DOCS = join(__dirname, '../../docs');
const BARS = syntheticBars(1500);

function blocks(file: string, lang = 'js'): Array<{ line: number; code: string }> {
  const lines = readFileSync(join(DOCS, file), 'utf8').split('\n');
  const out: Array<{ line: number; code: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.trim() !== '```' + lang) continue;
    const start = i + 1;
    while (i + 1 < lines.length && lines[i + 1]!.trim() !== '```') i++;
    out.push({ line: start + 1, code: lines.slice(start, i + 1).join('\n') });
    i++;
  }
  return out;
}

/** Runs a module block: its import of oakscriptjs/script becomes the names of the script API. Returns its console.log lines. */
function runModule(code: string): string[] {
  const names = Object.keys(api).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k));
  const body = code.replace(/^import [^;]+ from 'oakscriptjs\/script';$/gm, '');
  expect(body).not.toMatch(/^import /m);
  const logs: string[] = [];
  const log = (...args: unknown[]) => logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  new Function(...names, 'console', body)(...names.map((k) => (api as Record<string, unknown>)[k]), { log, warn: log });
  return logs;
}

describe('docs/first-indicator.md', () => {
  const list = blocks('first-indicator.md');

  it('has its three programs', () => {
    expect(list).toHaveLength(3);
  });

  it('the first program prints the bar count and the last average', () => {
    const logs = runModule(list[0]!.code);
    expect(logs[0]).toBe('Bars with a value: 41');
    expect(logs[1]).toMatch(/^Last average: \d+\.\d\d$/);
  });

  it('the second program prints the settings and the slower average', () => {
    expect(runModule(list[1]!.code)).toEqual([
      '["length: Length, default 20"]',
      '{"length":20}',
      '31',
    ]);
  });
});

describe('docs/first-indicator.md: easier ways', () => {
  it('prints the pane, the palette and the crosses', () => {
    expect(runModule(blocks('first-indicator.md')[2]!.code)).toEqual([`true ${api.DEFAULT_PALETTE.slice(0, 3).join(' ')}`, 'true']);
  });
});

describe('docs/no-code.md', () => {
  const list = blocks('no-code.md', 'json');
  const text = readFileSync(join(DOCS, 'no-code.md'), 'utf8');

  it('has three indicators', () => {
    expect(list).toHaveLength(3);
  });

  it.each(list.map((b) => [`line ${b.line}`, b] as const))('%s runs in strict mode', (_name, block) => {
    const def = api.defineIndicatorFromJson(block.code, { onWarning: null });
    const run = def.run(BARS);
    expect(run.warnings).toEqual([]);
    for (const [id, data] of Object.entries(run.result.plots)) expect([id, data.length > BARS.length / 2]).toEqual([id, true]);
    const spec = JSON.parse(block.code);
    if (spec.signals) expect(run.result.markers!.length).toBeGreaterThan(0);
    if (spec.fills) expect((run.result.fills?.length ?? 0) + run.fillConfig.length).toBeGreaterThan(0);
    if (spec.barColors) expect(run.result.barColors!.length).toBeGreaterThan(0);
  });

  it('lists every formula function', () => {
    for (const fn of Object.values(api.FORMULA_FUNCTIONS)) expect(text).toContain(`| \`${fn.usage}\` | ${fn.help} |`);
  });
});

describe('docs/recipes.md', () => {
  const list = blocks('recipes.md');

  it('has eleven recipes', () => {
    expect(list).toHaveLength(11);
  });

  it.each(list.map((b) => [`line ${b.line}`, b] as const))('%s runs in strict mode', (_name, block) => {
    const run = executeScript(compileScript(block.code), BARS, {}, testChart(BARS), { strict: true });
    expect(run.metadata.title).not.toBe('Untitled');
    expect(run.warnings).toEqual([]);
    for (const [id, data] of Object.entries(run.result.plots)) expect([id, data.length > BARS.length / 2]).toEqual([id, true]);
    const signals = (run.result.markers?.length ?? 0) + (run.result.labels?.length ?? 0) + (run.result.bgColors?.length ?? 0) + (run.result.barColors?.length ?? 0);
    if (/plotshape|label\.new|bgcolor|barcolor/.test(block.code)) expect(signals).toBeGreaterThan(0);
  });

  it('a recipe works in defineIndicator', () => {
    const body = compileScript(list[1]!.code);
    const cross = api.defineIndicator(body, { onWarning: null });
    expect(cross.inputConfig.map((i) => i.id)).toEqual(['fast_length', 'slow_length']);
    expect(cross.alertConditions.map((a) => a.title)).toEqual(['Buy', 'Sell']);
    expect(cross.calculate(BARS, { fast_length: 5 }).markers!.length).toBeGreaterThan(0);
  });
});
