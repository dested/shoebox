import { expect, test } from "bun:test";
import { filmFrames, gridBeats, place, totalBeats } from "../src/core/clock";
import { Film } from "../src/core/schema";

const film = Film.parse({
  version: 1, slug: "t", title: "T", look: "party", format: "wide", music: { kind: "score", bpm: 118, key: 0, seed: 1 },
  scenes: [
    { id: "a", type: "line", beats: 4, tone: 0, energy: 1, text: "Hello" },
    { id: "b", type: "line", beats: 8, tone: 1, energy: 2, text: "Again" },
    { id: "c", type: "end", beats: 8, tone: 2, energy: 3, title: "Bye" },
  ],
});

test("scenes meet with no gap and no overlap, on whole frames", () => {
  const placed = place(film, gridBeats(118, totalBeats(film)));
  expect(placed[0]?.from).toBe(0);
  placed.forEach((p, i) => {
    expect(Number.isInteger(p.from)).toBe(true);
    expect(p.to).toBeGreaterThan(p.from);
    if (i) expect(p.from).toBe(placed[i - 1]?.to ?? -1);
  });
  expect(filmFrames(placed)).toBe(placed.at(-1)?.to ?? 0);
});

test("a cut never drifts more than a frame from its beat, however long the film", () => {
  const long = { scenes: Array.from({ length: 80 }, (_, i) => ({ ...film.scenes[0]!, id: `s${i}` })) };
  place(long, gridBeats(118, totalBeats(long))).forEach((p, i) => expect(Math.abs(p.from - ((i * 4 * 60) / 118) * 30)).toBeLessThanOrEqual(1));
});
