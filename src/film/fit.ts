/** Sets words as large as their box allows, on the line breaks that let them be largest. */
export type Type = { family: string; weight: number; tracking: number; leading: number; stretch?: string; upper?: boolean };
export type Fitted = { size: number; lines: string[]; width: number; height: number };

let ctx: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
/** Width in em. */
export const measure = (text: string, t: Type): number => {
  const s = t.upper ? text.toUpperCase() : text;
  const key = `${t.family}|${t.weight}|${t.stretch ?? ""}|${t.tracking}|${s}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("no canvas to measure type with");
  ctx.font = `${t.weight} 100px "${t.family}"`;
  // canvas has no variable width axis in its shorthand; fontStretch takes keywords only
  if (t.stretch && "fontStretch" in ctx) ctx.fontStretch = t.stretch as CanvasFontStretch;
  const w = ctx.measureText(s).width / 100 + t.tracking * s.length;
  if (t.stretch && "fontStretch" in ctx) ctx.fontStretch = "normal";
  widths.set(key, w);
  return w;
};

/** Words into exactly n lines with the widest line as short as it can be. */
const balance = (words: readonly string[], n: number, t: Type): string[] => {
  // shortest widest line first; between near-ties, the one whose lines are most alike (no word left on its own)
  let best: { lines: string[]; w: number; cost: number } | undefined;
  const walk = (from: number, left: number, acc: string[], w: number): void => {
    if (best && w >= best.cost) return;
    if (left === 1) {
      const line = words.slice(from).join(" ");
      const m = Math.max(w, measure(line, t));
      const lines = [...acc, line];
      const cost = m + 0.22 * (m - Math.min(...lines.map((l) => measure(l, t))));
      if (!best || cost < best.cost) best = { lines, w: m, cost };
      return;
    }
    for (let i = from + 1; i <= words.length - left + 1; i++) {
      const line = words.slice(from, i).join(" ");
      walk(i, left - 1, [...acc, line], Math.max(w, measure(line, t)));
    }
  };
  walk(0, n, [], 0);
  return best?.lines ?? [words.join(" ")];
};

export const fit = (text: string, t: Type, box: { w: number; h: number }, max = 400, mostLines = 6): Fitted => {
  const words = text.trim().split(/\s+/);
  let best: Fitted = { size: 0, lines: [text], width: 0, height: 0 };
  for (let n = 1; n <= Math.min(mostLines, words.length); n++) {
    const lines = balance(words, n, t);
    const w = Math.max(...lines.map((l) => measure(l, t)));
    const size = Math.min(max, box.w / w, box.h / (n * t.leading));
    if (size > best.size * 1.02) best = { size, lines, width: w * size, height: n * t.leading * size };
  }
  return best;
};
