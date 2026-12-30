/**
 * The film runs on its music. Scenes are measured in beats; this turns beats into frames. Frames come from the running
 * beat time, never from adding rounded lengths, so a four-minute film is still on the beat at the end.
 */
import { FPS, type Film, type Scene } from "./schema";

export type Placed = {
  scene: Scene;
  index: number;
  firstBeat: number;
  /** Film frames: [from, to). */
  from: number;
  to: number;
  /** Frame of each beat, counted from the scene's start; one extra at the end. */
  beatFrames: number[];
};

export const totalBeats = (film: Pick<Film, "scenes">): number => film.scenes.reduce((a, s) => a + s.beats, 0);

/** An even grid, for before there's any music. */
export const gridBeats = (bpm: number, count: number): number[] => Array.from({ length: count + 1 }, (_, i) => (i * 60) / bpm);

export const place = (film: Pick<Film, "scenes">, beats: readonly number[]): Placed[] => {
  const last = beats[beats.length - 1] ?? 0;
  const step = beats.length > 1 ? last / (beats.length - 1) : 0.5;
  const frameAt = (b: number): number => Math.round((beats[b] ?? last + (b - beats.length + 1) * step) * FPS);
  let at = 0;
  return film.scenes.map((scene, index) => {
    const from = frameAt(at);
    const beatFrames = Array.from({ length: scene.beats + 1 }, (_, i) => frameAt(at + i) - from);
    const placed: Placed = { scene, index, firstBeat: at, from, to: from + (beatFrames[scene.beats] ?? 1), beatFrames };
    at += scene.beats;
    return placed;
  });
};

export const filmFrames = (placed: readonly Placed[]): number => Math.max(1, placed[placed.length - 1]?.to ?? 1);
