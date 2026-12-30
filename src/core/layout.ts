/**
 * Layouts for whole pictures. The frame is cut to the picture, never the picture to the frame: nobody's head is ever
 * lost to an edge.
 */
import { rng } from "./util";

export type Sized = { width: number; height: number };
export type Box = { x: number; y: number; w: number; h: number };
/** x, y, w, h are the picture's own box; a border goes round it. */
export type Tile<T extends Sized> = Box & { v: T };
/** A small file is never blown up past this. */
export const MAX_UPSCALE = 1.8;

const aspect = (v: Sized): number => v.width / v.height;

/** The biggest the whole picture gets inside a box, centred. */
export const contain = <T extends Sized>(v: T, box: Box, border = 0): Tile<T> => {
  const s = Math.min((box.w - 2 * border) / v.width, (box.h - 2 * border) / v.height, MAX_UPSCALE);
  const w = v.width * s;
  const h = v.height * s;
  return { v, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
};

/** A view asked to fill the screen does, unless the screen stands the other way (a phone copy of a TV film): then it's shown whole. */
export const canFill = (v: Sized, W: number, H: number): boolean => (v.width >= v.height) === (W >= H);

/** Is this picture close enough to the screen's shape to fill it? (At most 4% is lost, off the long edges.) */
export const fills = (v: Sized, W: number, H: number): boolean => {
  const r = aspect(v) / (W / H);
  return r > 0.96 && r < 1.042 && v.width * MAX_UPSCALE >= W;
};

/** Columns of whole pictures, all one height, as big as the box takes. A column is one picture, or a stack. */
const columns = <T extends Sized>(cols: readonly (readonly T[])[], box: Box, gap: number, border: number): Tile<T>[] => {
  const c = cols.map((vs) => ({ vs, inv: vs.reduce((a, v) => a + 1 / aspect(v), 0), fixed: 2 * border * vs.length + gap * (vs.length - 1) }));
  const slope = c.reduce((a, k) => a + 1 / k.inv, 0);
  const fixedW = 2 * border * c.length + gap * (c.length - 1) - c.reduce((a, k) => a + k.fixed / k.inv, 0);
  const cap = Math.min(...c.map((k) => Math.min(...k.vs.map((v) => v.width * MAX_UPSCALE)) * k.inv + k.fixed));
  const colH = Math.min(box.h, (box.w - fixedW) / slope, cap);
  const total = slope * colH + fixedW;
  const out: Tile<T>[] = [];
  let x = box.x + (box.w - total) / 2;
  for (const k of c) {
    const w = (colH - k.fixed) / k.inv;
    let y = box.y + (box.h - colH) / 2;
    for (const v of k.vs) {
      const h = w / aspect(v);
      out.push({ v, x: x + border, y: y + border, w, h });
      y += h + 2 * border + gap;
    }
    x += w + 2 * border + gap;
  }
  return out;
};

const partitions = <T,>(items: readonly T[], most: number): T[][][] => {
  if (items.length === 0) return [[]];
  const out: T[][][] = [];
  for (let n = 1; n <= Math.min(most, items.length); n++) for (const rest of partitions(items.slice(n), most)) out.push([[...items.slice(0, n)], ...rest]);
  return out;
};

/** One to a dozen whole pictures, in the arrangement that shows them biggest. Order is kept. */
export const spread = <T extends Sized>(items: readonly T[], box: Box, gap = 28, border = 0): Tile<T>[] => {
  if (items.length === 0) return [];
  if (items.length > 10) return wall(items, box, gap, border);
  let best: { tiles: Tile<T>[]; score: number } | undefined;
  for (const p of partitions(items, items.length > 4 || box.h > box.w ? 5 : 2)) {
    const tiles = columns(p, box, gap, border);
    if (tiles.some((t) => t.w <= 0 || t.h <= 0)) continue;
    // big, and as even as they can be: nobody gets the postage stamp
    const sides = tiles.map((t) => Math.sqrt(t.w * t.h));
    const score = sides.reduce((a, b) => a + b, 0) + Math.min(...sides) * items.length * 0.8;
    if (!best || score > best.score) best = { tiles, score };
  }
  return best?.tiles ?? [];
};

/** Many whole pictures in rows of one width, like a photo library: least empty space, evenest rows. Seeded. */
export const wall = <T extends Sized>(items: readonly T[], box: Box, gap = 10, border = 0, tries = 40): Tile<T>[] => {
  const g = gap + 2 * border;
  const { w, h } = box;
  const sum = (row: readonly T[]): number => row.reduce((a, v) => a + aspect(v), 0);
  const total = sum(items);
  let best: { rows: T[][]; width: number; score: number } | undefined;
  const ideal = Math.sqrt((total * h) / w);
  const lo = Math.max(1, Math.floor(ideal * 0.7));
  const hi = Math.min(items.length, Math.ceil(ideal * 1.4) + 1);
  for (let count = lo; count <= hi; count++) {
    const next = rng(count * 7919);
    for (let t = 0; t < tries; t++) {
      const order = t === 0 ? items.map((v) => ({ v })) : items.map((v) => ({ v, k: next() })).sort((a, b) => a.k - b.k);
      const rows: T[][] = [[]];
      let done = 0;
      for (const { v } of order) {
        const row = rows[rows.length - 1];
        if (row && row.length > 0 && rows.length < count && done + aspect(v) / 2 > (total * rows.length) / count) rows.push([v]);
        else row?.push(v);
        done += aspect(v);
      }
      if (rows.length !== count) continue;
      const slope = rows.reduce((a, r) => a + 1 / sum(r), 0);
      const fixed = g * (count - 1) - rows.reduce((a, r) => a + (g * (r.length - 1)) / sum(r), 0);
      const width = Math.min(w, (h - fixed) / slope);
      if (width <= 0) continue;
      const heights = rows.map((r) => (width - g * (r.length - 1)) / sum(r));
      const mean = heights.reduce((a, b) => a + b, 0) / count;
      const uneven = heights.reduce((a, b) => a + Math.abs(b - mean), 0) / count / mean;
      const score = (1 - (width * (slope * width + fixed)) / (w * h)) * 2 + uneven;
      if (!best || score < best.score) best = { rows, width, score };
    }
  }
  if (!best) return [];
  const { rows, width } = best;
  const rowH = rows.map((r) => (width - g * (r.length - 1)) / sum(r));
  let y = box.y + (h - rowH.reduce((a, b) => a + b, g * (rows.length - 1))) / 2;
  const out: Tile<T>[] = [];
  rows.forEach((row, i) => {
    const rh = rowH[i] ?? 0;
    let x = box.x + (w - width) / 2;
    for (const v of row) {
      const tw = rh * aspect(v);
      out.push({ v, x, y, w: tw, h: rh });
      x += tw + g;
    }
    y += rh + g;
  });
  return out;
};
