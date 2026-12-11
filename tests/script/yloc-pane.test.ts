/**
 * Drawings placed on the pane's height (yloc.pane, #226): their prices are percents of the pane's height. strategy()
 * keeps its scale as indicator() does; both keep their scale_margins (#228).
 */
import {
  box,
  chart as chartApi,
  eachBar,
  executeScript,
  indicator,
  label,
  line,
  linefill,
  polyline,
  strategy,
  xloc,
  yloc,
} from '../../src/script/index';

const bars = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ time: 1_700_000_000 + i * 300, open: 100, high: 101, low: 99, close: 100, volume: 1 }));

describe('yloc.pane', () => {
  it('keeps the percents of the pane in the prices of the drawings, on bars or on the pane', () => {
    const { result } = executeScript(() => {
      indicator('x', { overlay: true });
      eachBar((c) => {
        if (c.i !== c.n - 1) return;
        box.new(c.i - 2, 12, c.i, 0, { yloc: yloc.pane, bgcolor: '#2962FF' });
        box.new(chartApi.point.from_index(c.i - 1, 8), chartApi.point.from_index(c.i, 0), { yloc: yloc.pane });
        const a = line.new(c.i - 4, 10, c.i, 10, { yloc: yloc.pane });
        const b = line.new({ x1: 0, y1: 5, x2: 100, y2: 5, xloc: xloc.pane, yloc: yloc.pane });
        linefill.new(a, b, '#ff0000');
        label.new(c.i, 50, 'mid', { yloc: yloc.pane });
        label.new(50, 95, 'top', { xloc: xloc.pane, yloc: yloc.pane });
        polyline.new([chartApi.point.from_index(c.i - 3, 0), chartApi.point.from_index(c.i, 20)], { yloc: yloc.pane });
        box.new(c.i - 1, 101, c.i, 99);
      });
    }, bars(5));
    const t = (i: number) => 1_700_000_000 + i * 300;
    expect(result.boxes).toMatchObject([
      { time1: t(2), price1: 12, time2: t(4), price2: 0, yloc: 'pane' },
      { time1: t(3), price1: 8, time2: t(4), price2: 0, yloc: 'pane' },
      { price1: 101 },
    ]);
    expect(result.boxes![2]).not.toHaveProperty('yloc');
    expect(result.lines).toMatchObject([{ time1: t(0), price1: 10, yloc: 'pane' }, { time1: 0, price1: 5, xloc: 'pane', yloc: 'pane' }]);
    expect(result.linefills![0]!.line2).toMatchObject({ xloc: 'pane', yloc: 'pane' });
    expect(result.labels).toMatchObject([{ time: t(4), price: 50, yloc: 'pane' }, { time: 50, price: 95, xloc: 'pane', yloc: 'pane' }]);
    expect(result.polylines).toMatchObject([{ points: [{ time: t(1), price: 0 }, { time: t(4), price: 20 }], yloc: 'pane' }]);
  });

  it('label.set_yloc and the getters', () => {
    const { result } = executeScript(() => {
      indicator('x', { overlay: true });
      eachBar((c) => {
        if (c.i !== c.n - 1) return;
        const l = label.new(c.i, 30, 'x');
        label.set_yloc(l, yloc.pane);
        const bx = box.new(c.i - 1, 20, c.i, 0, { yloc: yloc.pane });
        box.set_top(bx, 25);
        if (box.get_top(bx) !== 25) throw new Error('top');
        const cp = box.copy(bx);
        box.set_bottom(cp, 5);
      });
    }, bars(3));
    expect(result.labels).toMatchObject([{ price: 30, yloc: 'pane' }]);
    expect(result.boxes).toMatchObject([{ price1: 25, price2: 0, yloc: 'pane' }, { price1: 25, price2: 5, yloc: 'pane' }]);
  });

  it('an unknown name lists yloc among the arguments of box.new', () => {
    expect(() =>
      executeScript(() => {
        indicator('x', { overlay: true });
        eachBar((c) => { if (c.i === 0) box.new(0, 1, 1, 0, { ylo: yloc.pane } as never); });
      }, bars(2))
    ).toThrow('Did you mean yloc');
  });
});

describe('declared scale', () => {
  it('strategy() keeps its scale as indicator() does', () => {
    const s = executeScript(() => { strategy('s', { overlay: true, scale: 'left' }); }, bars(2));
    expect(s.metadata.scale).toBe('left');
    const i = executeScript(() => { indicator('i', { overlay: true, scale: 'none' }); }, bars(2));
    expect(i.metadata.scale).toBe('none');
    const d = executeScript(() => { strategy('s', { overlay: true }); }, bars(2));
    expect(d.metadata).not.toHaveProperty('scale');
  });

  it('scale_margins: kept as fractions of the pane, a side not given left out (#228)', () => {
    const i = executeScript(() => { indicator('i', { overlay: true, scale: 'none', scale_margins: { top: 75, bottom: 0 } }); }, bars(2));
    expect(i.metadata.scaleMargins).toEqual({ top: 0.75, bottom: 0 });
    const s = executeScript(() => { strategy('s', { overlay: true, scale: 'none', scale_margins: { bottom: 5 } }); }, bars(2));
    expect(s.metadata.scaleMargins).toEqual({ bottom: 0.05 });
    const d = executeScript(() => { indicator('d', { overlay: true }); }, bars(2));
    expect(d.metadata).not.toHaveProperty('scaleMargins');
  });

  it('scale_margins: a side out of 0..100 or both sides over the pane is an error', () => {
    expect(() => executeScript(() => { indicator('i', { scale_margins: { top: 120 } }); }, bars(2))).toThrow(/scale_margins.top/);
    expect(() => executeScript(() => { indicator('i', { scale_margins: { bottom: -1 } }); }, bars(2))).toThrow(/scale_margins.bottom/);
    expect(() => executeScript(() => { indicator('i', { scale_margins: { top: 60, bottom: 40 } }); }, bars(2))).toThrow(/under 100/);
  });
});
