import { afterAll, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { limit, lufs, make, peak, SR, stereo } from "../src/audio/dsp";
import { wav } from "../src/audio/mix";
import { conform } from "../src/audio/song";
import { folder, inFilm, songFile } from "../src/core/store";

// a film with a song and nothing else: no story.json, so the studio never lists it
const slug = `zz-test-${process.pid}`;
afterAll(() => rmSync(folder(slug), { recursive: true, force: true }));

test("the loudness meter reads the EBU reference tone right", () => {
  // EBU Tech 3341: a stereo 1 kHz sine at -23 dBFS is -23 LUFS
  const tone = make(6, (t) => 10 ** (-23 / 20) * Math.sin(2 * Math.PI * 1000 * t));
  expect(Math.abs(lufs({ l: tone, r: tone }) + 23)).toBeLessThan(0.1);
});

test("the limiter holds its ceiling", () => {
  const x = stereo(SR);
  for (let i = 0; i < SR; i++) x.l[i] = x.r[i] = 2.5 * Math.sin(i / 20) * (i % 9000 < 400 ? 1 : 0.2);
  limit(x, 0.8);
  expect(peak(x)).toBeLessThanOrEqual(0.801);
});

test("their song is found on its beat, cut to length on the bar, and keeps its ending", async () => {
  const bpm = 104, beats = 128, beat = 60 / bpm;
  const x = stereo(Math.round((beats * beat + 1) * SR));
  for (let b = 0; b < beats; b++) {
    const at = Math.round(b * beat * SR);
    const chord = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]][Math.floor(b / 4) % 4] ?? [0];
    for (let i = 0; i < beat * SR && at + i < x.l.length; i++) {
      const t = i / SR;
      const kick = Math.sin(2 * Math.PI * (55 * t + 6 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 14) * (b % 4 === 0 ? 0.8 : 0.45);
      const keys = chord.reduce((a, n) => a + Math.sin(2 * Math.PI * 262 * 2 ** (n / 12) * t), 0) * 0.06 * Math.exp(-t * 3);
      x.l[at + i] = x.r[at + i] = kick + keys;
    }
  }
  mkdirSync(inFilm(slug, "songs"), { recursive: true });
  writeFileSync(inFilm(slug, "songs", "Our Song.wav"), wav(x));
  expect(songFile(slug, "our song")).toBe("Our Song.wav");
  expect(() => songFile(slug, "other")).toThrow("Our Song.wav");
  const cut = await conform(slug, "Our Song", 64, 0);
  expect(cut.beats.length).toBe(65);
  const gaps = cut.beats.slice(1).map((b, i) => b - (cut.beats[i] ?? 0));
  for (const g of gaps) expect(Math.abs(g - beat)).toBeLessThan(0.017); // half a frame
  expect(cut.sound.l.length / SR).toBeGreaterThan(64 * beat - 0.2);
}, 30000);
