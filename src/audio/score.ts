/**
 * Writes the music for one film. It knows where every scene starts, how hard each should hit and where the title and
 * the winners land, so the band builds, drops and lands with the picture. Same film, same seed, same music.
 */
import type { Placed } from "../core/clock";
import type { LookId } from "../core/schema";
import { clamp, rng } from "../core/util";
import { timing } from "../film/timing";
import { addInto, echo, reverb, SR, stamp, stereo, type Mono, type Stereo } from "./dsp";
import { bass, bell, brass, clap, crash, hat, keys, kick, pad, pluck, rim, shaker, snare, spicc, stab, tom } from "./instruments";

/** Degrees above the key, then the chord's own notes. */
type Chord = readonly [number, readonly number[]];
const MAJ = [0, 4, 7], MIN = [0, 3, 7], MAJ7 = [0, 4, 7, 11], MIN7 = [0, 3, 7, 10], DOM = [0, 4, 7, 10], ADD9 = [0, 4, 7, 14];
const SONGS: Record<LookId, { a: Chord[]; b: Chord[] }[]> = {
  party: [
    { a: [[0, ADD9], [7, MAJ], [9, MIN7], [5, MAJ7]], b: [[5, MAJ7], [7, MAJ], [4, MIN7], [9, MIN7]] },
    { a: [[9, MIN7], [5, MAJ7], [0, ADD9], [7, MAJ]], b: [[2, MIN7], [9, MIN7], [5, MAJ7], [7, DOM]] },
    { a: [[0, MAJ7], [9, MIN7], [2, MIN7], [7, DOM]], b: [[5, MAJ7], [4, MIN7], [2, MIN7], [7, DOM]] },
  ],
  gala: [
    { a: [[0, MAJ], [7, MAJ], [9, MIN], [5, MAJ]], b: [[5, MAJ], [0, MAJ], [2, MIN], [7, MAJ]] },
    { a: [[0, MAJ], [4, MIN], [5, MAJ], [7, MAJ]], b: [[9, MIN], [5, MAJ], [0, MAJ], [7, MAJ]] },
  ],
  letterboard: [
    { a: [[0, MAJ7], [9, MIN7], [2, MIN7], [7, DOM]], b: [[5, MAJ7], [4, MIN7], [2, MIN7], [0, MAJ7]] },
    { a: [[5, MAJ7], [7, DOM], [4, MIN7], [9, MIN7]], b: [[2, MIN7], [7, DOM], [0, MAJ7], [9, MIN7]] },
  ],
};
const PENTA = [0, 2, 4, 7, 9];

export const score = (o: { placed: readonly Placed[]; look: LookId; bpm: number; key: number; seed: number; seconds: number }): Stereo => {
  const { placed, look, bpm, key, seed } = o;
  const spb = 60 / bpm;
  const total = placed.reduce((a, p) => a + p.scene.beats, 0);
  const n = Math.round((o.seconds + 0.5) * SR);
  const r = rng(seed * 7919 + 11);
  const song = SONGS[look][seed % SONGS[look].length] ?? SONGS[look][0]!;

  // ---- the shape of the film
  const energy: number[] = [];
  const starts = new Set<number>();
  const hits = new Set<number>();
  for (const p of placed) {
    starts.add(p.firstBeat);
    for (let b = 0; b < p.scene.beats; b++) energy.push(p.scene.energy);
    const t = timing(p.scene);
    if (t.hit !== undefined && ["opener", "number", "award", "wall", "top"].includes(p.scene.type)) hits.add(p.firstBeat + Math.round(t.hit));
  }
  const last = placed[placed.length - 1];
  const finale = total - Math.min(6, Math.max(2, Math.floor((last?.scene.beats ?? 4) / 2)));
  const e = (b: number): number => energy[Math.min(energy.length - 1, Math.floor(b))] ?? 3;
  /** The bar before a lift opens up; the beat before a big moment drops out. */
  const lifts = (b: number): boolean => e(b + 1) > e(b);
  const hush = (b: number): boolean => hits.has(Math.floor(b) + 1) && e(b + 1) >= 4;

  const swing = look === "letterboard" ? 0.15 : look === "party" ? 0.03 : 0;
  const at = (b: number): number => { const f = b % 1; return (b + (Math.abs(f - 0.5) < 0.01 ? swing : Math.abs(f - 0.25) < 0.01 || Math.abs(f - 0.75) < 0.01 ? swing / 2 : 0)) * spb; };
  const human = (): number => (r() - 0.5) * (look === "letterboard" ? 0.014 : 0.004);

  const drums = stereo(n), low = stereo(n), harm = stereo(n), lead = stereo(n), room = stereo(n);
  const put = (bus: Stereo, x: Mono, b: number, g: number, pan = 0, wet = 0): void => {
    const t = at(b) + human();
    stamp(bus, x, t, g, pan);
    if (wet) stamp(room, x, t, g * wet, pan);
  };
  const chordAt = (bar: number): Chord => { const part = Math.floor(bar / 4) % 4 === 2 ? song.b : song.a; return part[bar % 4] ?? part[0]!; };
  const root = (c: Chord, lo: number): number => { let m = 24 + key + c[0]; while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; };
  /** The chord near the middle of the keyboard, so it moves as little as it can. */
  const voice = (c: Chord, centre: number): number[] => c[1].map((k) => { let m = key + c[0] + k; while (m < centre - 6) m += 12; while (m > centre + 6) m -= 12; return m; }).sort((x, y) => x - y);

  // ---- a tune: a two-bar idea, answered, then varied
  const motif = (() => {
    const slots = look === "gala" ? [0, 1, 1.5, 2, 3, 4, 5, 6] : [0, 0.75, 1.5, 2, 2.5, 3.5, 4, 4.75, 5.5, 6, 7];
    let d = 2 + Math.floor(r() * 3);
    return slots.filter((_, i) => i === 0 || r() > 0.32).map((b) => { d = clamp(d + [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)]!, 0, 8); return { b, d }; });
  })();
  const tune = (d: number, c: Chord, strong: boolean): number => {
    let m = 72 + key + (PENTA[((d % 5) + 5) % 5] ?? 0) + 12 * Math.floor(d / 5);
    if (m > 86) m -= 12;
    if (!strong) return m;
    // land on a note of the chord on the strong beats
    const tones = c[1].map((k) => (key + c[0] + k) % 12);
    for (const s of [0, -1, 1, -2, 2]) if (tones.includes((((m + s) % 12) + 12) % 12)) return m + s;
    return m;
  };

  for (let b = 0; b < finale; b++) {
    const bar = Math.floor(b / 4);
    const q = b % 4;
    const c = chordAt(bar);
    const E = e(b);
    const quiet = hush(b);
    const fill = !quiet && q === 3 && (lifts(b) || (bar % 8 === 7 && E >= 3));
    const rt = root(c, 33);

    if (look === "party") {
      if (E >= 2 && !quiet) put(drums, kick("club"), b, E >= 3 ? 0.95 : 0.7);
      if (E >= 2 && (q === 1 || q === 3) && !quiet) put(drums, E >= 3 ? clap() : rim(), b, E >= 3 ? 0.52 : 0.4, 0, 0.35);
      if (E >= 3 && !quiet) put(drums, hat(true), b + 0.5, 0.26, 0.12);
      if (E >= 3) for (const s of [0, 0.25, 0.5, 0.75]) put(drums, E >= 4 ? shaker() : hat(false), b + s, s === 0 ? 0.13 : s === 0.5 ? 0.2 : 0.1, s % 0.5 ? -0.35 : 0.3);
      if (fill) for (const s of [0, 0.25, 0.5, 0.75]) put(drums, snare("tight"), b + s, 0.18 + s * 0.35, 0, 0.2);
      if (E >= 2 && !quiet) {
        const line = [[0, 0, 0.4], [0.75, 12, 0.18], [1.5, 0, 0.35], [2.5, 12, 0.2], [3, 7, 0.3], [3.5, 0, 0.3]] as const;
        for (const [s, k, d] of line) if (Math.floor(s) === q) put(low, bass(rt + k, d * spb * 1.4, "pop"), b + (s % 1), 0.62);
      } else if (E === 1 && q === 0) put(low, bass(rt, 3.4 * spb, "low"), b, 0.4);
      const v = voice(c, 64);
      if (E >= 3 && !quiet) { for (const [s, g] of [[0, 1], [0.75, 0.7], [1.5, 0.85], [2.5, 0.8], [3.25, 0.6]] as const) if (Math.floor(s) === q) v.forEach((m, i) => put(harm, stab(m, 0.16), b + (s % 1), 0.15 * g, (i - 1.5) * 0.3, 0.5)); }
      if (E <= 3 && q === 0) v.forEach((m, i) => put(harm, keys(m, 3.6 * spb, 0.45), b, 0.2, (i - 1.5) * 0.25, 0.6));
      if (q === 0 && E >= 1) v.forEach((m, i) => put(harm, pad(m, 4 * spb, E >= 4 ? 2600 : 1300), b, E >= 4 ? 0.1 : 0.12, (i - 1.5) * 0.5, 0.5));
    } else if (look === "gala") {
      const v = voice(c, 62);
      if (q === 0) {
        v.forEach((m, i) => put(harm, pad(m, 4 * spb, 900 + E * 380, 0.25), b, 0.14 + E * 0.016, (i - 1) * 0.55, 0.9));
        if (E >= 1) put(low, bass(rt, 3.8 * spb, "low"), b, 0.42);
        if (E >= 4) [rt + 12, rt + 19, rt + 24].forEach((m, i) => put(harm, brass(m, 3.3 * spb), b, 0.17, (i - 1) * 0.3, 0.8));
      }
      if (E >= 2 && !quiet) {
        const run = [0, 1, 2, 1, 3, 2, 1, 2];
        for (const s of [0, 0.5]) { const k = run[(q * 2 + s * 2) % 8] ?? 0; const m = (v[k % v.length] ?? 60) + (k >= v.length ? 12 : 0) + 12; put(lead, spicc(m, E / 5), b + s, 0.2 + E * 0.02, s ? 0.35 : -0.35, 0.7); }
        if (E >= 4) for (const s of [0.25, 0.75]) put(lead, spicc((v[0] ?? 60) + 12, 0.5), b + s, 0.12, 0, 0.6);
      }
      if (E >= 3 && !quiet) { if (q === 0) put(drums, tom(36), b, 0.75, 0, 0.7); if (q === 2) put(drums, tom(38), b, 0.42, 0.1, 0.6); if (E >= 4 && q === 3) { put(drums, tom(43), b, 0.4, -0.2, 0.5); put(drums, tom(41), b + 0.5, 0.45, 0.2, 0.5); } }
      if (E >= 4 && (q === 1 || q === 3) && !quiet) put(drums, snare("tight"), b, 0.34, 0, 0.8);
      if (fill) for (let i = 0; i < 8; i++) put(drums, tom(38 + (i % 3)), b + i / 8, 0.12 + i * 0.05, 0, 0.6);
    } else {
      const v = voice(c, 60);
      if (q === 0) v.forEach((m, i) => put(harm, keys(m, 2.3 * spb, 0.5), b + i * 0.018, 0.25, (i - 1.5) * 0.28, 0.5));
      if (q === 2 && E >= 2) v.slice(1).forEach((m, i) => put(harm, keys(m, 1.1 * spb, 0.4), b + 0.5 + i * 0.015, 0.17, (i - 1) * 0.28, 0.5));
      if (E >= 1) { if (q === 0) put(low, bass(rt + 12, 1.7 * spb, "upright"), b, 0.62); if (q === 2 && E >= 2) put(low, bass(rt + 19 > 57 ? rt + 7 : rt + 19, 0.9 * spb, "upright"), b, 0.5); if (q === 3 && E >= 3) put(low, bass(rt + 11, 0.4 * spb, "upright"), b + 0.5, 0.4); }
      if (E >= 2 && !quiet) {
        if (q === 0 || q === 2) put(drums, kick("soft"), b, 0.72);
        if (q === 2 && E >= 3) put(drums, kick("soft"), b + 0.75, 0.4);
        if (q === 1 || q === 3) put(drums, E >= 3 ? snare("brush") : rim(), b, E >= 3 ? 0.6 : 0.42, 0.06, 0.25);
        for (const s of E >= 3 ? [0, 0.5, ...(q % 2 ? [0.75] : [])] : [0.5]) put(drums, hat(false), b + s, 0.14 + (s === 0.5 ? 0.06 : 0), 0.25);
      }
      if (fill) for (const s of [0.5, 0.75]) put(drums, snare("brush"), b + s, 0.36, 0.05, 0.25);
      if (E >= 4) put(drums, shaker(), b + 0.5, 0.16, -0.4);
    }

    // ---- the tune, on the louder scenes; a bell keeps a hush company
    const phrase = Math.floor(b / 8);
    for (const m of motif) {
      if (Math.floor(m.b) !== b % 8) continue;
      if (E >= 3 && !quiet && phrase % 4 !== 3) {
        const answer = phrase % 2 === 1 && m.b >= 4 ? 1 : 0;
        const note = tune(m.d + answer, c, m.b % 1 === 0);
        const g = E >= 4 ? 1 : 0.72;
        if (look === "party") put(lead, pluck(note, 0.24), b + (m.b % 1), 0.2 * g, 0.12, 0.5);
        if (look === "gala") { put(lead, bell(note, 1), b + (m.b % 1), 0.14 * g, 0.2, 0.9); if (E >= 5) put(lead, brass(note - 12, 0.4), b + (m.b % 1), 0.15, -0.1, 0.8); }
        if (look === "letterboard") put(lead, bell(note, 0.8), b + (m.b % 1), 0.17 * g, 0.2, 0.6);
      } else if (E <= 1 && m.b % 2 === 0) put(lead, bell(tune(m.d, c, true), 1.3), b, 0.12, 0.15, 0.9);
    }
    // ---- landings
    if (starts.has(b) && b > 0 && E >= 4 && e(b - 1) < E) put(drums, crash(), b, 0.36, -0.15, 0.4);
    if (hits.has(b) && E >= 3) put(drums, crash(), b, 0.42, 0.1, 0.4);
  }

  // ---- the last chord, home, left to ring
  const home: Chord = [0, look === "gala" ? MAJ : look === "party" ? ADD9 : MAJ7];
  const ring = (total - finale) * spb + 1;
  const rt = root(home, 33);
  put(low, bass(look === "letterboard" ? rt + 12 : rt, ring * 0.8, look === "letterboard" ? "upright" : "low"), finale, 0.6);
  voice(home, 62).concat(74 + key > 84 ? 60 + key + 12 : 72 + key).forEach((m, i) => {
    if (look === "gala") { put(harm, brass(m - 12, ring * 0.5), finale, 0.2, (i - 1.5) * 0.3, 0.9); put(harm, pad(m, ring * 0.7, 2200, 0.05), finale, 0.18, (i - 1.5) * 0.4, 0.9); }
    else { put(harm, keys(m, ring, 0.7), finale + i * 0.02, 0.27, (i - 1.5) * 0.28, 0.6); if (look === "party") put(harm, stab(m, 0.5), finale, 0.16, (i - 1.5) * 0.3, 0.8); }
  });
  put(drums, look === "letterboard" ? kick("soft") : look === "gala" ? tom(36) : kick("club"), finale, 0.95, 0, 0.5);
  if (look !== "letterboard") put(drums, crash(), finale, 0.5, 0, 0.5);

  // ---- the desk
  if (look === "party") duck(harm, low, bpm, energy, finale);
  const out = stereo(n);
  addInto(out, drums, 0, 0.92);
  addInto(out, low, 0, 0.85);
  addInto(out, harm, 0, 1);
  addInto(out, lead, 0, 1);
  addInto(out, echo(lead, spb * 0.75, 0.38), 0, look === "gala" ? 0.18 : 0.26);
  addInto(out, reverb(room, look === "gala" ? 0.82 : look === "party" ? 0.45 : 0.55, look === "letterboard" ? 0.55 : 0.32), 0, look === "gala" ? 0.95 : 0.55);
  if (look === "letterboard") crackle(out, seed);
  for (let i = 0; i < n; i++) { out.l[i] = Math.tanh((out.l[i] ?? 0) * 0.9); out.r[i] = Math.tanh((out.r[i] ?? 0) * 0.9); }
  return out;
};

/** The kick pushes the chords and the bass down and lets them breathe back up. */
const duck = (a: Stereo, b: Stereo, bpm: number, energy: readonly number[], until: number): void => {
  const spb = (60 / bpm) * SR;
  const end = Math.min(a.l.length, until * spb);
  for (let i = 0; i < end; i++) {
    const beat = i / spb;
    if ((energy[Math.floor(beat)] ?? 0) < 3) continue;
    const x = beat % 1;
    const g = 1 - 0.62 * Math.exp(-x * 6.5) * Math.min(1, x * 60);
    const k = 1 - (1 - g) * 0.5;
    a.l[i] = (a.l[i] ?? 0) * g;
    a.r[i] = (a.r[i] ?? 0) * g;
    b.l[i] = (b.l[i] ?? 0) * k;
    b.r[i] = (b.r[i] ?? 0) * k;
  }
};
/** A little dust in the groove. */
const crackle = (x: Stereo, seed: number): void => {
  const r = rng(seed + 99);
  let v = 0;
  let hiss = 0;
  for (let i = 0; i < x.l.length; i++) {
    if (r() < 0.00011) v = (r() - 0.5) * 0.12;
    v *= 0.86;
    hiss = hiss * 0.7 + (r() - 0.5) * 0.0024;
    x.l[i] = (x.l[i] ?? 0) + v + hiss;
    x.r[i] = (x.r[i] ?? 0) + v * 0.7 + hiss;
  }
};
