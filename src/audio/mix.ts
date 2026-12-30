/**
 * The whole soundtrack as one finished file: music, landings, voices and the clips' own sound, levelled for a living
 * room. The studio plays this file and the render carries it, so what they hear in the preview is the film.
 */
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { filmFrames, gridBeats, place, totalBeats, type Placed } from "../core/clock";
import { FPS, picsOf, type Film, type Media, type Music } from "../core/schema";
import { inFilm, load, read, save, writeJson } from "../core/store";
import { timing } from "../film/timing";
import { pcm } from "../intake/ff";
import { addInto, db, limit, lufs, peak, SR, stamp, stereo, type Stereo } from "./dsp";
import { score } from "./score";
import { fanfare, sfx } from "./sfx";
import { conform } from "./song";

const LUFS = -14, CEILING = -1.5;

export const wav = (x: Stereo): Uint8Array => {
  const n = x.l.length;
  const b = new DataView(new ArrayBuffer(44 + n * 4));
  const put = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
  put(0, "RIFF"); b.setUint32(4, 36 + n * 4, true); put(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, SR, true); b.setUint32(28, SR * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); put(36, "data"); b.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    b.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, x.l[i] ?? 0)) * 32767), true);
    b.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, x.r[i] ?? 0)) * 32767), true);
  }
  return new Uint8Array(b.buffer);
};

/** The beat grid: known in full before any sound is made, so pictures never wait for music. */
export const beatsFor = async (slug: string, film: Film): Promise<{ music: Music; song?: Awaited<ReturnType<typeof conform>> }> => {
  const need = totalBeats(film);
  if (film.music.kind === "score") return { music: { version: 1, source: "score", key: "", bpm: film.music.bpm, beats: gridBeats(film.music.bpm, need) } };
  const s = await conform(slug, film.music.file, need, film.music.startBar);
  const first = s.beats[0] ?? 0;
  const bpm = (60 * (s.beats.length - 1)) / Math.max(1, (s.beats[s.beats.length - 1] ?? 1) - first);
  return { music: { version: 1, source: "song", key: "", bpm: Math.round(bpm * 10) / 10, beats: s.beats, energy: s.energy, edit: s.edit }, song: s };
};

/** What the sound is made from. When none of it has moved, the mix on disk is already right. */
const keyOf = (film: Film, media: readonly Media[], voice: unknown): string => Bun.hash(JSON.stringify([8, film.look, film.music, film.scenes.map(({ why: _, ...s }) => s), media.filter((m) => m.kind === "clip").map((m) => [m.id, m.moments?.[0]?.at]), voice])).toString(36);

export type Mixed = { music: Music; placed: Placed[]; seconds: number; fresh: boolean; lufs?: number; peak?: number };
export const mix = async (slug: string, film: Film, force = false): Promise<Mixed> => {
  mkdirSync(inFilm(slug, "work"), { recursive: true });
  const media = load(slug, "media").items;
  const byId = new Map(media.map((m) => [m.id, m]));
  const lines = new Map(load(slug, "voice").lines.map((l) => [l.id, l]));
  const key = keyOf(film, media, [...lines.values()].map((l) => [l.id, l.file, l.seconds]));
  const old = read(slug, "music");
  if (!force && old?.key === key && old.file && existsSync(inFilm(slug, old.file))) {
    const placed = place(film, old.beats);
    writeBundle(slug, film, media, old);
    return { music: old, placed, seconds: filmFrames(placed) / FPS, fresh: false };
  }
  const { music, song } = await beatsFor(slug, film);
  const placed = place(film, music.beats);
  const seconds = filmFrames(placed) / FPS;
  const n = Math.round(seconds * SR);
  const bed = stereo(n), fx = stereo(n), talk = stereo(n);
  if (song) addInto(bed, song.sound);
  else if (film.music.kind === "score") addInto(bed, score({ placed, look: film.look, bpm: film.music.bpm, key: film.music.key, seed: film.music.seed, seconds }));
  level(bed, -15.5);

  const busy: { from: number; to: number; deep: number }[] = [];
  for (const p of placed) {
    const t0 = p.from / FPS;
    const at = (b: number): number => { const lo = Math.floor(b); const a = p.beatFrames[lo] ?? 0; const z = p.beatFrames[lo + 1] ?? a + 15; return t0 + (a + (z - a) * (b - lo)) / FPS; };
    const s = p.scene;
    const t = timing(s);
    if (p.index > 0) stamp(fx, sfx("cut", film.look), t0 - 0.16, 0.2);
    t.pics.forEach((b, i) => { if (s.type !== "wall" && !(s.type === "award" && s.nominees.length === 1)) stamp(fx, sfx("land", film.look, i), at(b), s.type === "opener" ? 0.3 : 0.36, ((i % 3) - 1) * 0.3); });
    const hit = t.hit === undefined ? undefined : at(t.hit);
    if (hit !== undefined && ["opener", "award", "top", "number", "wall", "end"].includes(s.type)) stamp(fx, sfx("hit", film.look), hit, s.type === "opener" || s.type === "award" ? 0.6 : 0.34);
    if (s.type === "opener" && hit !== undefined) { const len = Math.min(2.4, hit - t0); if (len > 0.5) stamp(fx, sfx("riser", film.look, 0, len), hit - len, 0.4); }
    if (s.type === "number" && hit !== undefined) for (let k = 0, v = 0; k < 34; k++) { v = 1 - (1 - k / 34) ** 0.45; stamp(fx, sfx("tick", film.look), t0 + (hit - t0) * v, 0.1); }
    if (s.type === "number" && hit !== undefined) stamp(fx, sfx("ding", film.look), hit, 0.3);
    if (s.type === "award" && hit !== undefined) { const len = Math.min(2.2, hit - at(Math.max(0, (t.hit ?? 0) - 4))); stamp(fx, sfx("roll", film.look, 0, len), hit - len, 0.34); stamp(fx, fanfare(film.music.kind === "score" ? film.music.key : 0), hit, film.music.kind === "score" ? 0.4 : 0); busy.push({ from: hit - len, to: hit - 0.05, deep: -9 }); }
    if (s.type === "bars" && hit !== undefined) stamp(fx, sfx("ding", film.look), hit, 0.3);
    // the clips' own sound: laughter is worth more than any music
    if (s.sound > 0) for (const [i, pic] of picsOf(s).entries()) {
      const m = byId.get(pic.id);
      if (m?.kind !== "clip" || !m.hasSound) continue;
      const from = at(t.pics[i] ?? 0), to = p.to / FPS;
      const x = await pcm(inFilm(slug, m.src), SR, 2, pic.from ?? m.moments?.[0]?.at ?? 0, to - from);
      const c = stereo(Math.floor(x.length / 2));
      const fade = Math.round(0.05 * SR);
      for (let k = 0; k < c.l.length; k++) { const g = Math.min(1, k / fade, (c.l.length - k) / (fade * 4)); c.l[k] = (x[k * 2] ?? 0) * g; c.r[k] = (x[k * 2 + 1] ?? 0) * g; }
      level(c, -17);
      addInto(talk, c, from, s.sound);
      busy.push({ from, to, deep: -4 - 9 * s.sound });
    }
    for (const v of s.voice) {
      const l = lines.get(v.line);
      if (!l?.file) continue;
      const x = await pcm(inFilm(slug, l.file), SR, 1);
      const from = at(v.beat);
      stamp(talk, x, from, 1);
      busy.push({ from: from - 0.08, to: from + x.length / SR, deep: -11 });
    }
  }
  // the music steps back for a voice and comes up again after
  const g = new Float32Array(n).fill(1);
  for (const b of busy) { const lo = db(b.deep), a = 0.14, r = 0.45; for (let i = Math.max(0, Math.round((b.from - a) * SR)); i < Math.min(n, (b.to + r) * SR); i++) { const s = i / SR; const v = s < b.from ? 1 - (1 - lo) * ((s - b.from + a) / a) : s <= b.to ? lo : lo + (1 - lo) * ((s - b.to) / r); g[i] = Math.min(g[i] ?? 1, v); } }
  const out = stereo(n);
  addInto(out, bed, 0, g);
  addInto(out, fx, 0, 0.9);
  addInto(out, talk);
  const tail = Math.round(1.1 * SR);
  for (let i = n - tail; i < n; i++) { const k = (n - i) / tail; out.l[i] = (out.l[i] ?? 0) * k; out.r[i] = (out.r[i] ?? 0) * k; }

  // master: up to -14 LUFS, never over -1.5 dB, measured rather than guessed
  // a new name each time, so nothing plays yesterday's sound from a cache
  const file = `work/mix-${key}.wav`;
  limit(out, 0.98);
  for (let pass = 0; pass < 4; pass++) {
    const now = lufs(out);
    if (Math.abs(now - LUFS) < 0.15 && pass > 0) break;
    const k = db(LUFS - now);
    for (let i = 0; i < n; i++) { out.l[i] = (out.l[i] ?? 0) * k; out.r[i] = (out.r[i] ?? 0) * k; }
    limit(out, db(CEILING - 0.3));
  }
  await Bun.write(inFilm(slug, file), wav(out));
  for (const f of readdirSync(inFilm(slug, "work"))) if (/^mix.*\.wav$/.test(f) && f !== `mix-${key}.wav`) rmSync(inFilm(slug, "work", f));
  const done: Music = { ...music, key, file };
  save(slug, "music", done);
  writeBundle(slug, film, media, done);
  return { music: done, placed, seconds, fresh: true, lufs: lufs(out), peak: 20 * Math.log10(peak(out)) };
};

/** Bring a sound to a loudness; silence is left alone. */
const level = (x: Stereo, want: number): void => {
  const now = lufs(x);
  if (now < -60) return;
  const k = Math.min(20, db(want - now));
  for (let i = 0; i < x.l.length; i++) { x.l[i] = (x.l[i] ?? 0) * k; x.r[i] = (x.r[i] ?? 0) * k; }
};

/** Everything the film needs to draw itself, in one file Remotion can fetch. */
export const writeBundle = (slug: string, film: Film, media: readonly Media[], music: Music): void => {
  const used = new Set(film.scenes.flatMap((s) => picsOf(s).map((p) => p.id)));
  const wall = film.scenes.some((s) => s.type === "wall" && s.pics.length === 0);
  writeJson(inFilm(slug, "work", "bundle.json"), { film, media: media.filter((m) => used.has(m.id) || (wall && !m.out && !m.screenshot && !m.burstOf)), beats: music.beats, base: `films/${slug}`, mix: music.file });
};
