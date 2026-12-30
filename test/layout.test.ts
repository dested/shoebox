import { expect, test } from "bun:test";
import { contain, MAX_UPSCALE, spread, wall, type Box, type Sized } from "../src/core/layout";

const shapes: Sized[] = [{ width: 4032, height: 3024 }, { width: 3024, height: 4032 }, { width: 1080, height: 1920 }, { width: 6000, height: 2000 }, { width: 480, height: 270 }, { width: 2000, height: 2000 }];
const box: Box = { x: 100, y: 80, w: 1720, h: 920 };
const shape = (t: Box): number => t.w / t.h;
const inside = (t: Box): boolean => t.x >= box.x - 1 && t.y >= box.y - 1 && t.x + t.w <= box.x + box.w + 1 && t.y + t.h <= box.y + box.h + 1;
const overlap = (a: Box, b: Box): boolean => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1 && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1;

test("one picture keeps its shape, stays in its box and is never blown up", () => {
  for (const s of shapes) {
    const t = contain(s, box);
    expect(Math.abs(shape(t) - s.width / s.height)).toBeLessThan(0.02);
    expect(inside(t)).toBe(true);
    expect(t.w).toBeLessThanOrEqual(s.width * MAX_UPSCALE + 1);
  }
});

test("one to six pictures: whole, inside, apart", () => {
  for (let n = 1; n <= 6; n++) for (let start = 0; start < shapes.length; start++) {
    const items = Array.from({ length: n }, (_, i) => shapes[(start + i) % shapes.length]!);
    const tiles = spread(items, box);
    expect(tiles.length).toBe(n);
    tiles.forEach((t, i) => {
      expect(Math.abs(shape(t) - t.v.width / t.v.height)).toBeLessThan(0.02);
      expect(inside(t)).toBe(true);
      tiles.slice(i + 1).forEach((o) => expect(overlap(t, o)).toBe(false));
    });
  }
});

test("a wall shows every picture once, whole, however many there are", () => {
  for (const n of [1, 2, 7, 40, 300]) {
    const items = Array.from({ length: n }, (_, i) => shapes[i % shapes.length]!);
    const tiles = wall(items, box);
    expect(tiles.length).toBe(n);
    for (const t of tiles) { expect(Math.abs(shape(t) / (t.v.width / t.v.height) - 1)).toBeLessThan(0.05); expect(inside(t)).toBe(true); }
  }
});
