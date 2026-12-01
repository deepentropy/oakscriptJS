/**
 * oakscript preview: the server gives the page, the run of the file (with its settings), and an event when the file is
 * saved.
 */
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { startPreview, previewRun, type PreviewServer } from '../../src/check/preview';
import { syntheticBars } from '../../src/check/harness';

const JSON_INDICATOR = { title: 'My RSI', inputs: { length: 14 }, plots: [{ title: 'RSI', value: 'rsi(close, length)' }], levels: [{ value: 70 }, { value: 30 }] };

describe('oakscript preview', () => {
  let dir: string;
  let server: PreviewServer | null = null;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'oak-preview-'));
  });
  afterEach(async () => {
    await server?.close();
    server = null;
    rmSync(dir, { recursive: true, force: true });
  });

  it('runs a script or a JSON indicator, or gives the mistake', () => {
    const bars = syntheticBars(300, 86400);
    const js = join(dir, 'sma.js');
    writeFileSync(js, 'indicator("SMA", { overlay: true });\nplot(ta.sma(close, input.int(20, "Length")), "SMA");\n');
    const run = previewRun(js, bars, { length: 10 }) as { ok: boolean; result: { plots: Record<string, unknown[]> } };
    expect(run.ok).toBe(true);
    expect(run.result.plots.plot0).toHaveLength(291);
    const json = join(dir, 'rsi.json');
    writeFileSync(json, JSON.stringify(JSON_INDICATOR));
    expect(previewRun(json, bars)).toMatchObject({ ok: true, metadata: { title: 'My RSI', overlay: false } });
    expect(previewRun(json, bars, { lenght: 5 })).toEqual({ ok: false, error: 'There is no input "lenght". Did you mean "length"? The inputs are: length.' });
  });

  it('serves the page and the run, and tells the page when the file is saved', async () => {
    const file = join(dir, 'rsi.json');
    writeFileSync(file, JSON.stringify(JSON_INDICATOR));
    server = await startPreview({ file, port: 0, host: '127.0.0.1' });
    const base = `http://127.0.0.1:${server.port}`;
    const html = await (await fetch(`${base}/`)).text();
    expect(html).toContain('<title>rsi.json – preview</title>');
    const run = (await (await fetch(`${base}/run?inputs=${encodeURIComponent('{"length":5}')}`)).json()) as { ok: boolean; bars: unknown[]; inputConfig: unknown[] };
    expect([run.ok, run.bars.length, run.inputConfig.length]).toEqual([true, 500, 1]);
    expect((await fetch(`${base}/nothing`)).status).toBe(404);

    const res = await fetch(`${base}/events`);
    const reader = res.body!.getReader();
    await reader.read(); // ": connected"
    const next = reader.read();
    writeFileSync(file, JSON.stringify({ ...JSON_INDICATOR, title: 'My RSI 2' }));
    const { value } = await next;
    expect(new TextDecoder().decode(value)).toContain('data: changed');
    await reader.cancel();
  });

  it('refuses a missing file', async () => {
    await expect(startPreview({ file: join(dir, 'none.js'), port: 0 })).rejects.toThrow('there is no file');
  });
});
