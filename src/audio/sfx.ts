/** The sound of things landing. One set a look, all made here. */
import type { LookId } from "../core/schema";
import { adsr, hz, make, noise, saw, stamp, stereo, svf, type Mono } from "./dsp";
import { bell, brass, crash, once, tom } from "./instruments";

const TAU = Math.PI * 2;
export type SfxName = "land" | "cut" | "hit" | "tick" | "ding" | "riser" | "roll";

const thud = (f: number, len: number): Mono => make(len, (t) => Math.tanh(Math.sin(TAU * (f * t + (f * 0.9 * (1 - Math.exp(-t * 22))) / 22)) * Math.exp(-t * (4 / len)) * 1.8) * 0.9);

/** A picture arriving: a paper pop, a camera shutter, or plastic and card on felt. */
const land = (look: LookId, i: number): Mono => once(`land-${look}-${i % 4}`, () => {
  const n = noise(40 + (i % 4));
  const f = svf();
  if (look === "party") { const p = 330 * 2 ** ([0, 3, 5, 7][i % 4]! / 12); return make(0.16, (t) => Math.sin(TAU * p * t * (1 + 0.8 * Math.exp(-t * 60))) * Math.exp(-t * 34) * 0.7 + f(n(), 3200, 1, "band") * Math.exp(-t * 90) * 0.35); }
  if (look === "gala") return make(0.5, (t) => {
    const click = (at: number): number => (t >= at ? Math.exp(-(t - at) * 210) : 0);
    return f(n(), 3600, 1.3, "band") * (click(0) + 0.8 * click(0.055)) + Math.sin(TAU * (6200 + 900 * t) * t) * Math.exp(-t * 9) * 0.025;
  });
  return make(0.2, (t) => f(n(), 900 + (i % 4) * 160, 1.4, "band") * Math.exp(-t * 42) * 1.3 + Math.sin(TAU * 130 * t) * Math.exp(-t * 38) * 0.4);
});
const whoosh = (look: LookId): Mono => once(`cut-${look}`, () => {
  const n = noise(50);
  const f = svf();
  const len = look === "letterboard" ? 0.55 : 0.48;
  return make(len, (t) => {
    const x = t / len;
    return f(n(), 500 + 5200 * Math.sin(Math.PI * Math.min(1, x * 1.1)) ** 2, 1.2, "band") * Math.sin(Math.PI * x) ** 2 * 0.8;
  });
});
const hit = (look: LookId): Mono => once(`hit-${look}`, () => {
  const a = thud(look === "gala" ? 40 : 52, look === "gala" ? 1.7 : 0.9);
  const c = crash();
  const o = make(2.4, () => 0);
  a.forEach((v, i) => { if (i < o.length) o[i] = (o[i] ?? 0) + v; });
  c.forEach((v, i) => { if (i < o.length) o[i] = (o[i] ?? 0) + v * (look === "letterboard" ? 0.25 : 0.55); });
  return o;
});
const riser = (len: number): Mono => once(`riser-${len.toFixed(2)}`, () => {
  const n = noise(60);
  const f = svf();
  const s = saw(110);
  return make(len, (t) => {
    const x = t / len;
    return (f(n() + s() * 0.25, 300 + 7000 * x * x, 1.4, "band") * x * x * 0.8) * (t > len - 0.02 ? (len - t) / 0.02 : 1);
  });
});
/** A snare roll that swells, for a winner. */
const roll = (len: number): Mono => once(`roll-${len.toFixed(2)}`, () => {
  const o = make(len, () => 0);
  const box = stereo(o.length);
  const n = noise(61);
  const hp = svf();
  const stroke = make(0.09, (t) => hp(n(), 1700, 0.8, "high") * Math.exp(-t * 55) * 0.6 + Math.sin(TAU * 190 * t) * Math.exp(-t * 60) * 0.4);
  for (let t = 0, i = 0; t < len - 0.05; t += 0.038, i++) stamp(box, stroke, t, (0.16 + 0.84 * (t / len) ** 1.8) * (i % 2 ? 0.8 : 1));
  return box.l;
});

export const sfx = (name: SfxName, look: LookId, i = 0, len = 1): Mono => {
  switch (name) {
    case "land": return land(look, i);
    case "cut": return whoosh(look);
    case "hit": return hit(look);
    case "tick": return once("tick", () => make(0.03, (t) => Math.sin(TAU * 2100 * t) * Math.exp(-t * 190) * 0.5));
    case "ding": return bell(look === "letterboard" ? 84 : 88, 1.2);
    case "riser": return riser(len);
    case "roll": return roll(len);
  }
};
/** Three rising chords' worth of brass for a winner, in the film's key. */
export const fanfare = (key: number): Mono => once(`fanfare-${key}`, () => {
  const box = stereo(Math.round(2.2 * 48000));
  [[0, 0.12, [0, 4, 7]], [0.16, 0.12, [0, 4, 7]], [0.32, 1.4, [0, 4, 7, 12]]].forEach(([at, dur, notes]) => {
    if (typeof at !== "number" || typeof dur !== "number" || !Array.isArray(notes)) return;
    for (const k of notes) stamp(box, brass(60 + key + k, dur), at, 0.28);
  });
  stamp(box, tom(41), 0.32, 0.5);
  return box.l;
});
export { hz, adsr };
