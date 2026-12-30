/**
 * When things happen inside a scene, in beats. The picture and the soundtrack both read this, so a print that lands on
 * beat 3 clicks on beat 3.
 */
import type { Scene } from "../core/schema";

export type Timing = {
  /** The beat each picture arrives on, in the order of picsOf(scene). */
  pics: number[];
  /** The scene's one big moment: the title, the number landing, the winner. */
  hit?: number;
  /** The beat the words start on. */
  words?: number;
};

/** A steady step that fits n arrivals into the room there is: every two beats, one, a half or a quarter. */
const stepFor = (n: number, room: number): number => [2, 1, 0.5, 0.25].find((s) => (n - 1) * s <= room) ?? room / Math.max(1, n - 1);
const run = (n: number, from: number, room: number): number[] => {
  const s = stepFor(n, room);
  return Array.from({ length: n }, (_, i) => from + i * s);
};

export const timing = (s: Scene): Timing => {
  const B = s.beats;
  switch (s.type) {
    case "opener": {
      const title = Math.max(2, B - (B >= 12 ? 6 : 4));
      const n = s.pics.length;
      // one a beat to start, then doubling up into the title
      const even = title / n;
      if (even >= 1) return { pics: s.pics.map((_, i) => Math.floor(i * even)), hit: title };
      const fast = Math.max(0, (n - title) * 2);
      const slow = Math.max(0, title - fast / 2);
      if (slow > 0) return { pics: s.pics.map((_, i) => (i < slow ? i : slow + (i - slow) / 2)), hit: title };
      return { pics: s.pics.map((_, i) => i * even), hit: title };
    }
    case "line": return { pics: [], words: 0 };
    case "hero": return { pics: [0], words: 1 };
    case "spread": return { pics: run(s.pics.length, 0, B * 0.55), words: s.line ? 0 : undefined };
    case "chapter": {
      const from = B >= 8 ? 2 : 1;
      return { pics: run(s.pics.length, from, (B - from) * 0.6), hit: 0 };
    }
    case "number": return { pics: run(s.pics.length, 0, B * 0.4), hit: Math.max(1, Math.round(B * 0.5)), words: 0 };
    case "top": {
      const step = Math.max(1, Math.floor((B - 2) / s.items.length));
      const first = Math.max(1, B - 2 - step * (s.items.length - 1) - (B - 2 - step * (s.items.length - 1) > 2 ? 1 : 0));
      // counted down: the last item is shown first, number one last
      const at = s.items.map((_, i) => first + (s.items.length - 1 - i) * step);
      return { pics: s.items.flatMap((it, i) => (it.pic ? [at[i] ?? 0] : [])), hit: at[0], words: 0 };
    }
    case "person": return { pics: run(s.pics.length, 1, B * 0.45), hit: 0, words: Math.max(2, Math.round(B * 0.4)) };
    case "quote": return { pics: s.pic ? [0] : [], words: 1 };
    case "award": {
      const win = Math.max(2, Math.round((B * 0.625) / 2) * 2);
      return { pics: run(s.nominees.length, Math.min(2, win - 1), Math.max(0, win - 4)), hit: win, words: 0 };
    }
    case "bars": return { pics: [], hit: Math.max(2, Math.round(B * 0.65)), words: 0 };
    case "map": {
      const step = Math.max(0.5, Math.floor(((B - 3) / s.stops.length) * 2) / 2);
      return { pics: s.stops.flatMap((st, i) => (st.pic ? [1 + i * step] : [])), words: 0 };
    }
    case "wall": return { pics: s.pics.map(() => 0), hit: s.line ? Math.max(2, Math.round(B * 0.67)) : undefined };
    case "end": return { pics: [], hit: 0, words: 1 };
    case "custom": return { pics: run(s.pics.length, 0, B * 0.6), hit: 0 };
  }
};

/** Map stops arrive on their own clock (most have no picture). */
export const stopBeats = (beats: number, stops: number): number[] => {
  const step = Math.max(0.5, Math.floor(((beats - 3) / stops) * 2) / 2);
  return Array.from({ length: stops }, (_, i) => 1 + i * step);
};
