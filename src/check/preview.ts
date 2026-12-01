/**
 * `oakscript preview <file>`: a chart of a script (`.js`, the format of `oakscript check`) or of an indicator in JSON
 * (`.json`, see `defineIndicatorFromJson`) in the browser, drawn again each time the file is saved. The settings of the
 * indicator are a form beside the chart; a mistake shows as a message above it. Node.js only, no dependency: the page
 * loads lightweight-charts from the project's node_modules when it is installed, else from a CDN.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Bar } from '../types/index.js';
import { executeScript, indicatorBodyFromJson } from '../script/index.js';
import { compileScript, syntheticBars, testChart } from './harness.js';
import { readBars } from './node.js';

export interface PreviewOptions {
  /** The script (.js) or the indicator in JSON (.json). */
  file: string;
  /** Bars to draw (CSV or JSON file); default: 500 synthetic daily bars. */
  barsFile?: string;
  /** Port (default 4173; 0: any free port). */
  port?: number;
  /** Host to listen on (default 0.0.0.0: the page opens from another computer of the network too). */
  host?: string;
}

export interface PreviewServer {
  url: string;
  port: number;
  server: Server;
  close(): Promise<void>;
}

const CDN = 'https://unpkg.com/lightweight-charts@5/dist/lightweight-charts.standalone.production.js';

/** The standalone build of lightweight-charts in the project of `from`, when it is installed. */
function localChartLibrary(from: string): string | null {
  try {
    const require = createRequire(path.resolve(from, 'package.json'));
    const pkg = require.resolve('lightweight-charts/package.json');
    const file = path.join(path.dirname(pkg), 'dist', 'lightweight-charts.standalone.production.js');
    return existsSync(file) ? file : null;
  } catch {
    return null;
  }
}

/** One run of the file on the bars: what the page draws, or the error. */
export function previewRun(file: string, bars: Bar[], inputs: Record<string, unknown> = {}): Record<string, unknown> {
  try {
    const source = readFileSync(file, 'utf8');
    const body = file.toLowerCase().endsWith('.json') ? indicatorBodyFromJson(source) : compileScript(source);
    const run = executeScript(body, bars, inputs, testChart(bars), { strict: true, palette: true });
    return {
      ok: true,
      metadata: run.metadata,
      inputConfig: run.inputConfig,
      plotConfig: run.plotConfig,
      hlineConfig: run.hlineConfig,
      result: run.result,
      warnings: run.warnings,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Starts the preview server; `close()` stops it and the file watch. */
export function startPreview(options: PreviewOptions): Promise<PreviewServer> {
  const file = path.resolve(options.file);
  if (!existsSync(file)) return Promise.reject(new Error(`oakscript preview: there is no file ${file}`));
  const bars = options.barsFile ? readBars(path.resolve(options.barsFile)) : syntheticBars(500, 86400);
  const lib = localChartLibrary(path.dirname(file)) ?? localChartLibrary(process.cwd());
  const clients = new Set<ServerResponse>();
  let watcher: FSWatcher | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(page(path.basename(file), lib ? '/lightweight-charts.js' : CDN));
    } else if (url.pathname === '/lightweight-charts.js' && lib) {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(readFileSync(lib));
    } else if (url.pathname === '/run') {
      let inputs: Record<string, unknown>;
      try {
        inputs = JSON.parse(url.searchParams.get('inputs') ?? '{}') as Record<string, unknown>;
      } catch {
        inputs = {};
      }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ...previewRun(file, bars, inputs), bars }));
    } else if (url.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
    } else {
      res.writeHead(404);
      res.end();
    }
  };

  const server = createServer(handle);
  watcher = watch(file, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      for (const c of clients) c.write('data: changed\n\n');
    }, 100);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 4173, options.host ?? '0.0.0.0', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : options.port ?? 4173;
      resolve({
        url: `http://localhost:${port}/`,
        port,
        server,
        close: () =>
          new Promise<void>((done) => {
            watcher?.close();
            if (timer) clearTimeout(timer);
            for (const c of clients) c.end();
            clients.clear();
            server.close(() => done());
          }),
      });
    });
  });
}

const PREVIEW_USAGE = `Usage: oakscript preview <script.js | indicator.json> [options]

Draws the indicator on a chart in the browser and draws it again each time the file is saved. Its settings are a
form beside the chart; a mistake shows above it.

Options:
  --bars <file.csv|json>   bars to draw (time, open, high, low, close, volume); default: 500 synthetic daily bars
  --port <n>               port (default 4173)
  --host <address>         address to listen on (default 0.0.0.0)`;

/** `oakscript preview` of the command line: starts the server and prints its address. */
export async function previewMain(argv: string[], print: (text: string) => void = (t) => process.stdout.write(t + '\n')): Promise<number> {
  const args = argv[0] === 'preview' ? argv.slice(1) : [...argv];
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    print(PREVIEW_USAGE);
    return args.length ? 0 : 1;
  }
  const o: PreviewOptions = { file: '' };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    const next = (): string => {
      const v = args[++k];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--bars') o.barsFile = next();
    else if (a === '--port') o.port = Number(next());
    else if (a === '--host') o.host = next();
    else if (a.startsWith('--')) {
      print(`Unknown option ${a}\n\n${PREVIEW_USAGE}`);
      return 1;
    } else o.file = a;
  }
  try {
    const p = await startPreview(o);
    print(`Preview of ${o.file}: ${p.url} (open it in a browser; it updates when the file is saved, Ctrl+C stops)`);
    return 0;
  } catch (err) {
    print(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

/** The page: the chart, the settings form, the messages; it asks /run again on each change of the file. */
function page(name: string, library: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(name)} – preview</title>
<style>
  body { margin: 0; font: 14px system-ui, sans-serif; background: #131722; color: #d1d4dc; display: flex; height: 100vh; }
  #main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  #head { padding: 8px 12px; border-bottom: 1px solid #2a2e39; }
  #title { font-weight: 600; }
  #msg { white-space: pre-wrap; font-family: ui-monospace, monospace; padding: 8px 12px; display: none; }
  #msg.error { display: block; background: #4a1c1f; color: #ffb4b4; }
  #msg.warn { display: block; background: #4a3b12; color: #ffe08a; }
  #chart { flex: 1; min-height: 0; }
  #side { width: 260px; border-left: 1px solid #2a2e39; padding: 12px; overflow: auto; }
  #side h3 { margin: 0 0 8px; font-size: 13px; text-transform: uppercase; color: #868993; }
  label { display: block; margin: 0 0 10px; }
  label span { display: block; margin-bottom: 3px; color: #b2b5be; }
  input, select { width: 100%; box-sizing: border-box; background: #1e222d; color: #d1d4dc; border: 1px solid #363a45; border-radius: 4px; padding: 5px; }
  input[type=checkbox] { width: auto; }
  button { background: #2962ff; color: white; border: 0; border-radius: 4px; padding: 6px 10px; cursor: pointer; }
</style>
<script src="${library}"></script>
</head>
<body>
<div id="main">
  <div id="head"><span id="title">${escapeHtml(name)}</span> <span id="status"></span></div>
  <div id="msg"></div>
  <div id="chart"></div>
</div>
<div id="side"><h3>Settings</h3><form id="form"></form><button id="reset" type="button">Default settings</button></div>
<script>
const LWC = window.LightweightCharts;
const values = {};
let chart = null;
const $ = (id) => document.getElementById(id);
function show(kind, text) { const m = $('msg'); m.className = text ? kind : ''; m.textContent = text || ''; }
const POS = { aboveBar: 'aboveBar', belowBar: 'belowBar', top: 'aboveBar', bottom: 'belowBar', absolute: 'inBar' };
const SHAPE = { triangleUp: 'arrowUp', arrowUp: 'arrowUp', labelUp: 'arrowUp', triangleDown: 'arrowDown', arrowDown: 'arrowDown', labelDown: 'arrowDown', square: 'square' };
function draw(data) {
  if (!LWC) { show('error', 'lightweight-charts could not be loaded: install it (npm install lightweight-charts) or check the network.'); return; }
  if (chart) chart.remove();
  chart = LWC.createChart($('chart'), { autoSize: true, layout: { background: { color: '#131722' }, textColor: '#d1d4dc', panes: { separatorColor: '#2a2e39' } }, grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } }, timeScale: { timeVisible: false } });
  const barColors = new Map(((data.result && data.result.barColors) || []).map((b) => [b.time, b.color]));
  const candles = chart.addSeries(LWC.CandlestickSeries, { upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350' }, 0);
  candles.setData(data.bars.map((b) => { const c = barColors.get(b.time); return c ? { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, color: c, wickColor: c } : { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }; }));
  if (!data.ok) return;
  const pane = data.metadata.overlay ? 0 : 1;
  let first = null;
  for (const p of data.plotConfig) {
    const points = (data.result.plots[p.id] || []);
    const style = p.style || 'line';
    const Kind = style === 'histogram' || style === 'columns' ? LWC.HistogramSeries : style === 'area' ? LWC.AreaSeries : LWC.LineSeries;
    const opts = { color: p.color, lineWidth: p.lineWidth || 1, title: p.title, priceLineVisible: false, lastValueVisible: true };
    // the levels (price lines) count in the scale of the pane
    const levels = (data.hlineConfig || []).map((h) => h.price).filter((x) => Number.isFinite(x));
    if (pane === 1 && levels.length) opts.autoscaleInfoProvider = (original) => {
      const r = original();
      if (!r || !r.priceRange) return r;
      return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, ...levels), maxValue: Math.max(r.priceRange.maxValue, ...levels) } };
    };
    if (style === 'circles' || style === 'cross') Object.assign(opts, { lineVisible: false, pointMarkersVisible: true });
    if (style === 'stepline') opts.lineType = 1;
    if (Kind === LWC.AreaSeries) Object.assign(opts, { lineColor: p.color, topColor: p.color + '55', bottomColor: p.color + '05' });
    const s = chart.addSeries(Kind, opts, pane);
    s.setData(points.map((x) => (x.color ? { time: x.time, value: x.value, color: x.color } : { time: x.time, value: x.value })));
    first = first || s;
  }
  const host = pane === 0 ? candles : first;
  if (host) for (const h of data.hlineConfig || []) host.createPriceLine({ price: h.price, color: h.color || '#787b86', lineStyle: h.linestyle === 'solid' ? 0 : h.linestyle === 'dotted' ? 1 : 2, lineWidth: h.linewidth || 1, title: h.title || '' });
  const markers = (data.result.markers || []).map((m) => ({ time: m.time, position: POS[m.position] || 'aboveBar', shape: SHAPE[m.shape] || 'circle', color: m.color || '#2962ff', text: m.text || '' }));
  for (const l of data.result.labels || []) if (l.time !== undefined) markers.push({ time: l.time, position: 'aboveBar', shape: 'circle', color: l.color || '#2962ff', text: l.text || '' });
  if (markers.length && LWC.createSeriesMarkers) LWC.createSeriesMarkers(pane === 0 || !first ? candles : first, markers.sort((a, b) => a.time - b.time));
  const bg = data.result.bgColors || [];
  if (bg.length) {
    const s = chart.addSeries(LWC.HistogramSeries, { priceScaleId: 'bg', priceLineVisible: false, lastValueVisible: false }, pane);
    s.priceScale().applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
    s.setData(bg.map((b) => ({ time: b.time, value: 1, color: b.color })));
  }
  if (pane === 1 && chart.panes().length > 1) chart.panes()[1].setHeight(Math.round($('chart').clientHeight * 0.3));
}
function form(config) {
  const f = $('form');
  f.innerHTML = '';
  for (const c of config || []) {
    const l = document.createElement('label');
    const t = document.createElement('span');
    t.textContent = c.title || c.id;
    l.appendChild(t);
    let el;
    const value = c.id in values ? values[c.id] : c.defval;
    if (c.options) { el = document.createElement('select'); for (const o of c.options) { const op = document.createElement('option'); op.value = String(o); op.textContent = (c.optionsTitles && c.optionsTitles[o]) || String(o); el.appendChild(op); } el.value = String(value); }
    else if (c.type === 'bool') { el = document.createElement('input'); el.type = 'checkbox'; el.checked = Boolean(value); }
    else if (c.type === 'color') { el = document.createElement('input'); el.type = 'color'; el.value = String(value).slice(0, 7); }
    else { el = document.createElement('input'); el.type = ['int', 'float', 'price'].includes(c.type) ? 'number' : 'text'; if (c.min !== undefined) el.min = c.min; if (c.max !== undefined) el.max = c.max; if (c.step !== undefined) el.step = c.step; el.value = String(value); }
    el.onchange = () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (['int', 'float', 'price'].includes(c.type)) v = Number(v);
      if (c.options && typeof c.defval === 'number') v = Number(v);
      values[c.id] = v;
      load();
    };
    l.appendChild(el);
    f.appendChild(l);
  }
}
async function load() {
  $('status').textContent = '…';
  const r = await fetch('/run?inputs=' + encodeURIComponent(JSON.stringify(values)));
  const data = await r.json();
  $('status').textContent = data.ok ? '' : '(error)';
  if (data.ok) { $('title').textContent = data.metadata.title; form(data.inputConfig); show(data.warnings.length ? 'warn' : '', data.warnings.join('\\n')); }
  else show('error', data.error);
  draw(data);
}
$('reset').onclick = () => { for (const k of Object.keys(values)) delete values[k]; load(); };
new EventSource('/events').onmessage = () => load();
load();
</script>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
