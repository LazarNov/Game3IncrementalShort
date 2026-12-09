/**
 * What stands on the ground for the wrecking ball: small sheds at the start, a skyline at the
 * end. Each site is a row of structures placed so that one falling thing can reach the next:
 * dominoes lead to dynamite, dynamite sits in buildings, chimneys fall on their neighbours.
 */
import type { BallSim, Mat } from './sim';

const BRICK_W = 1.0;
const BRICK_H = 0.5;
const SLAB = 0.3;       // thickness of a floor
const STORY = 2.0;      // clear height of a storey
const COL = 0.36;       // width of a column
const BAY = 2.4;        // width of a bay
const CRATE = 0.8;

/** A structure: built with its left edge at x, returns its width. */
type Part = (sim: BallSim, x: number) => number;

const gap = (w: number): Part => () => w;

/** A brick wall in running bond: every other row is shifted by half a brick. */
const wall = (cols: number, rows: number, mat: Mat = 'brick'): Part => (sim, x0) => {
  for (let r = 0; r < rows; r++) {
    const y = BRICK_H / 2 + r * BRICK_H;
    if (r % 2 === 0) {
      for (let c = 0; c < cols; c++) sim.addBlock(x0 + BRICK_W / 2 + c * BRICK_W, y, BRICK_W, BRICK_H, mat, { home: true });
    } else {
      sim.addBlock(x0 + BRICK_W / 4, y, BRICK_W / 2, BRICK_H, mat, { home: true });
      for (let c = 0; c < cols - 1; c++) sim.addBlock(x0 + BRICK_W + c * BRICK_W, y, BRICK_W, BRICK_H, mat, { home: true });
      sim.addBlock(x0 + cols * BRICK_W - BRICK_W / 4, y, BRICK_W / 2, BRICK_H, mat, { home: true });
    }
  }
  return cols * BRICK_W;
};

/** A tall thin stack: one wide block, then two narrow ones, and so on. Falls like a tree. */
const chimney = (rows: number, mat: Mat = 'brick'): Part => (sim, x0) => {
  const w = 1.2, h = 0.6;
  for (let r = 0; r < rows; r++) {
    const y = h / 2 + r * h;
    if (r % 2 === 0) sim.addBlock(x0 + w / 2, y, w, h, mat, { home: true });
    else {
      sim.addBlock(x0 + w / 4, y, w / 2, h, mat, { home: true });
      sim.addBlock(x0 + (3 * w) / 4, y, w / 2, h, mat, { home: true });
    }
  }
  return w;
};

/** Standing slabs close enough to knock each other over. */
const dominoes = (n: number, h: number, mat: Mat = 'stone'): Part => (sim, x0) => {
  const t = 0.42;
  const step = h * 0.55;
  for (let i = 0; i < n; i++) sim.addBlock(x0 + t / 2 + i * step, h / 2, t, h, mat, { home: true });
  return (n - 1) * step + t;
};

const crate: Part = (sim, x0) => {
  sim.addBlock(x0 + CRATE / 2, CRATE / 2, CRATE, CRATE, 'tnt', { home: true });
  return CRATE;
};

/** A small wooden shed: two posts and a roof beam, a second beam on top. */
const shed: Part = (sim, x0) => {
  const w = 2.4, post = 0.3, h = 1.7;
  sim.addBlock(x0 + post / 2, h / 2, post, h, 'wood', { home: true });
  sim.addBlock(x0 + w - post / 2, h / 2, post, h, 'wood', { home: true });
  sim.addBlock(x0 + w / 2, h + 0.15, w + 0.3, 0.3, 'wood', { home: true });
  sim.addBlock(x0 + w / 2, h + 0.45, w * 0.6, 0.3, 'wood', { home: true });
  return w;
};

/**
 * A frame building: columns carry a floor slab, storey on storey. Glass stands in the bays,
 * and dynamite on the floors named in `tnt` (0 is the ground floor).
 */
const frame = (bays: number, stories: number, o: { glass?: boolean; tnt?: number[]; col?: Mat } = {}): Part => (sim, x0) => {
  const width = bays * BAY;
  const col = o.col ?? 'stone';
  for (let s = 0; s < stories; s++) {
    const base = s * (STORY + SLAB);
    for (let i = 0; i <= bays; i++) {
      const cx = x0 + COL / 2 + (i * (width - COL)) / bays;
      sim.addBlock(cx, base + STORY / 2, COL, STORY, col, { home: true });
    }
    sim.addBlock(x0 + width / 2, base + STORY + SLAB / 2, width + 0.24, SLAB, 'stone', { home: true });
    const hasTnt = o.tnt?.includes(s) ?? false;
    for (let i = 0; i < bays; i++) {
      const mid = x0 + BAY / 2 + i * BAY;
      const tntBay = hasTnt && i === (s >> 1) % bays;
      if (tntBay) sim.addBlock(mid, base + CRATE / 2, CRATE, CRATE, 'tnt', { home: true });
      else if (o.glass) sim.addBlock(mid, base + (STORY * 0.92) / 2, 0.14, STORY * 0.92, 'glass', { home: true });
    }
  }
  return width;
};

/** Three sites for each stage; `variant` picks one (any whole number). */
const SITES: Part[][][] = [
  // The start: small, low, wood and brick, and one crate to show what dynamite does.
  [
    [shed, gap(1.6), dominoes(5, 2.4, 'wood'), gap(0.7), crate, gap(0.6), wall(4, 5), gap(2.2), chimney(9), gap(1.8), shed],
    [wall(3, 4), gap(1.8), shed, gap(1.4), chimney(8), gap(1.6), dominoes(6, 2.2, 'wood'), gap(0.7), crate, gap(0.5), wall(4, 6)],
    [chimney(7), gap(1.5), frame(1, 2, { col: 'wood' }), gap(1.6), dominoes(4, 2.4, 'wood'), gap(0.7), crate, gap(0.6), shed, gap(1.6), wall(5, 4)],
  ],
  // The middle: real buildings with glass, dynamite on two floors, dominoes that lead to it.
  [
    [dominoes(6, 3.0), gap(0.7), crate, gap(0.5), frame(2, 4, { glass: true, tnt: [0, 2] }), gap(1.6), chimney(13), gap(1.4), wall(5, 7), gap(0.5), crate, gap(0.6), dominoes(4, 3.0)],
    [wall(4, 8), gap(1.4), chimney(12), gap(1.5), frame(2, 5, { glass: true, tnt: [1, 3] }), gap(0.5), crate, gap(0.7), dominoes(5, 3.0), gap(1.5), frame(1, 3, { glass: true, tnt: [0] })],
    [frame(1, 4, { glass: true, tnt: [0, 2] }), gap(1.2), dominoes(5, 3.0), gap(0.7), crate, gap(0.5), wall(6, 6), gap(1.6), frame(2, 3, { glass: true, tnt: [1] }), gap(1.4), chimney(14)],
  ],
  // The end: a skyline. Dynamite on every other floor, so one hit can run through the whole row.
  [
    [chimney(18), gap(1.2), frame(3, 6, { glass: true, tnt: [0, 2, 4] }), gap(0.5), crate, gap(0.7), dominoes(4, 3.2), gap(0.7), crate, gap(0.5), frame(2, 5, { glass: true, tnt: [0, 2, 4] }), gap(1.0), wall(5, 10), gap(0.5), crate, gap(0.5), frame(2, 4, { glass: true, tnt: [1, 3] })],
    [frame(2, 6, { glass: true, tnt: [0, 2, 4] }), gap(1.2), chimney(20), gap(1.2), wall(5, 9), gap(0.5), crate, gap(0.5), frame(3, 5, { glass: true, tnt: [0, 1, 3] }), gap(0.5), crate, gap(0.7), dominoes(5, 3.2), gap(0.7), crate, gap(0.5), frame(2, 6, { glass: true, tnt: [1, 3, 5] })],
    [wall(4, 11), gap(0.5), crate, gap(0.5), frame(2, 5, { glass: true, tnt: [0, 2, 4] }), gap(1.2), chimney(19), gap(1.2), frame(3, 6, { glass: true, tnt: [0, 2, 4] }), gap(0.5), crate, gap(0.7), dominoes(4, 3.2), gap(0.7), crate, gap(0.5), frame(2, 4, { glass: true, tnt: [0, 2] })],
  ],
];

export const SITE_WIDTH = 38; // sites are kept inside this many metres, centred on x = 0

/** Build site `variant` of stage `power` into the sim. Returns how wide it is. */
export function buildSite(sim: BallSim, power: number, variant: number): number {
  const list = SITES[power];
  const parts = list[((variant % list.length) + list.length) % list.length];
  // Measure first (a dry pass over the widths), then build centred.
  let total = 0;
  const widths: number[] = [];
  const probe = { addBlock: () => undefined } as unknown as BallSim;
  for (const p of parts) {
    const w = p(probe, 0);
    widths.push(w);
    total += w;
  }
  let x = -total / 2;
  parts.forEach((p, i) => {
    p(sim, x);
    x += widths[i];
  });
  return total;
}

export const SITE_VARIANTS = SITES.map((s) => s.length);
