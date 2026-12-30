/** The band. Each returns one note or hit, dry; the score and the effects place them. */
import { adsr, hz, make, noise, saw, svf, type Mono } from "./dsp";

const TAU = Math.PI * 2;
const cache = new Map<string, Mono>();
/** A note is made once and stamped as often as the score needs it. */
export const once = (key: string, fn: () => Mono): Mono => {
  const c = cache.get(key);
  if (c) return c;
  const v = fn();
  cache.set(key, v);
  return v;
};
const sat = (x: number, k: number): number => Math.tanh(x * k) / Math.tanh(k);

// ---------------------------------------------------------------- drums
export const kick = (kind: "club" | "soft"): Mono => once(`kick-${kind}`, () => {
  let p = 0;
  const n = noise(1);
  const lp = svf();
  return make(kind === "club" ? 0.42 : 0.36, (t) => {
    const f = kind === "club" ? 47 + 150 * Math.exp(-t * 34) + 60 * Math.exp(-t * 9) : 50 + 70 * Math.exp(-t * 26);
    p += f / 48000;
    const body = Math.sin(TAU * p) * Math.exp(-t * (kind === "club" ? 8 : 10));
    const click = lp(n(), kind === "club" ? 5200 : 1600, 0.7) * Math.exp(-t * 260) * (kind === "club" ? 0.55 : 0.25);
    return sat(body * 1.25 + click, 1.6) * Math.min(1, (0.42 - t) * 40);
  });
});
export const clap = (): Mono => once("clap", () => {
  const n = noise(2);
  const bp = svf();
  return make(0.34, (t) => {
    const hits = [0, 0.011, 0.021].reduce((a, h) => a + (t >= h ? Math.exp(-(t - h) * 190) : 0), 0);
    const tail = t >= 0.028 ? Math.exp(-(t - 0.028) * 17) * 0.75 : 0;
    return bp(n(), 1650, 1.1, "band") * (hits * 0.8 + tail) * 1.5;
  });
});
export const snare = (kind: "tight" | "brush"): Mono => once(`snare-${kind}`, () => {
  const n = noise(3);
  const hp = svf();
  return make(0.3, (t) => {
    const tone = (Math.sin(TAU * 186 * t) + 0.6 * Math.sin(TAU * 331 * t)) * Math.exp(-t * 30);
    const wire = hp(n(), kind === "tight" ? 1900 : 2800, 0.8, "high") * Math.exp(-t * (kind === "tight" ? 17 : 24));
    return tone * (kind === "tight" ? 0.55 : 0.25) + wire * (kind === "tight" ? 0.55 : 0.38);
  });
});
export const rim = (): Mono => once("rim", () => {
  const n = noise(4);
  const bp = svf();
  return make(0.09, (t) => bp(n() * Math.exp(-t * 420) + Math.sin(TAU * 1720 * t) * Math.exp(-t * 130) * 0.6, 1800, 2.2, "band"));
});
export const hat = (open: boolean): Mono => once(`hat-${open}`, () => {
  const hp = svf();
  const n = noise(5);
  const f = [3010, 4530, 5870, 7123, 8290, 9410];
  return make(open ? 0.3 : 0.07, (t) => {
    const metal = f.reduce((a, x) => a + Math.sign(Math.sin(TAU * x * t)), 0) / 6;
    return hp(metal * 0.45 + n() * 0.55, 7600, 0.8, "high") * Math.exp(-t * (open ? 13 : 75)) * 0.75;
  });
});
export const shaker = (): Mono => once("shaker", () => {
  const n = noise(6);
  const bp = svf();
  return make(0.1, (t) => bp(n(), 6800, 1.2, "band") * Math.min(1, t * 55) * Math.exp(-t * 48));
});
export const crash = (): Mono => once("crash", () => {
  const n = noise(7);
  const hp = svf();
  const f = [2110, 3170, 4390, 5570, 6830, 8110, 9730];
  return make(2.6, (t) => {
    const metal = f.reduce((a, x, i) => a + Math.sin(TAU * x * t + Math.sin(TAU * (x * 0.71) * t) * 2 + i), 0) / 7;
    return hp(metal * 0.45 + n() * 0.6, 3400, 0.7, "high") * Math.exp(-t * 2.1) * Math.min(1, t * 500) * 0.6;
  });
});
export const tom = (midi: number): Mono => once(`tom-${midi}`, () => {
  let p = 0;
  const n = noise(8);
  const lp = svf();
  return make(1.1, (t) => {
    p += (hz(midi) * (1 + 0.5 * Math.exp(-t * 28))) / 48000;
    return sat((Math.sin(TAU * p) + 0.35 * Math.sin(TAU * p * 1.504) * Math.exp(-t * 7)) * Math.exp(-t * 4.6) + lp(n(), 900, 0.8) * Math.exp(-t * 45) * 0.8, 1.3);
  });
});

// ---------------------------------------------------------------- pitched
/** Round, plucky bass that sits under everything. */
export const bass = (midi: number, dur: number, kind: "pop" | "upright" | "low"): Mono => once(`bass-${kind}-${midi}-${dur.toFixed(3)}`, () => {
  const f = hz(midi);
  const s1 = saw(f);
  const s2 = saw(f * 1.004, 0.4);
  const lp = svf();
  return make(dur + 0.12, (t) => {
    const e = adsr(t, dur, 0.004, kind === "low" ? 0.6 : 0.22, kind === "low" ? 0.8 : 0.55, 0.1);
    const sub = Math.sin(TAU * f * t);
    if (kind === "upright") return sat((sub + 0.45 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 6) + 0.2 * Math.sin(TAU * 3 * f * t) * Math.exp(-t * 11)) * Math.exp(-t * 2.4) * e, 1.2);
    const cut = kind === "pop" ? 240 + 1500 * Math.exp(-t * 15) : 260;
    return sat(sub * 0.75 + lp((s1() + s2()) * 0.5, cut, 1.1) * 0.8, 1.4) * e;
  });
});
/** Electric piano: soft bell on the front, warm tail. */
export const keys = (midi: number, dur: number, hard = 0.6): Mono => once(`keys-${midi}-${dur.toFixed(3)}-${hard}`, () => {
  const f = hz(midi);
  return make(dur + 0.5, (t) => {
    const e = Math.exp(-t * (1.1 + midi / 90)) * adsr(t, dur, 0.003, 0.1, 0.92, 0.45);
    const bell = Math.sin(TAU * f * 14 * t) * Math.exp(-t * 26) * 0.28 * hard;
    const mod = Math.sin(TAU * f * t) * (0.35 + 1.35 * hard) * Math.exp(-t * 3.4);
    const trem = 1 + 0.07 * Math.sin(TAU * 4.6 * t);
    return (Math.sin(TAU * f * t + mod + bell) + 0.25 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 5)) * e * trem * 0.6;
  });
});
/** Bright chord stab for dance music. */
export const stab = (midi: number, dur: number): Mono => once(`stab-${midi}-${dur.toFixed(3)}`, () => {
  const f = hz(midi);
  const o = [saw(f * 0.996, 0.1), saw(f, 0.5), saw(f * 1.0045, 0.8), saw(f * 2.001, 0.3)];
  const lp = svf();
  return make(dur + 0.2, (t) => lp(o.reduce((a, s, i) => a + s() * (i === 3 ? 0.35 : 1), 0) / 3.2, 900 + 5200 * Math.exp(-t * 13), 1) * adsr(t, dur, 0.003, 0.18, 0.4, 0.18));
});
/** Wide, slow strings or a soft synth bed. */
export const pad = (midi: number, dur: number, bright: number, attack = 0.35): Mono => once(`pad-${midi}-${dur.toFixed(2)}-${bright}-${attack}`, () => {
  const f = hz(midi);
  const o = [-0.007, -0.003, 0.0025, 0.0065].map((d, i) => saw(f * (1 + d), i * 0.27));
  const lp = svf();
  return make(dur + 0.9, (t) => lp(o.reduce((a, s) => a + s(), 0) / 4, bright * (1 + 0.12 * Math.sin(TAU * 0.23 * t + midi)), 0.7) * adsr(t, dur, attack, 0.4, 0.85, 0.85));
});
/** Short bowed notes: the engine under a gala. */
export const spicc = (midi: number, hard: number): Mono => once(`spicc-${midi}-${hard}`, () => {
  const f = hz(midi);
  const o = [saw(f * 0.997), saw(f * 1.002, 0.4), saw(f * 1.005, 0.7)];
  const n = noise(midi);
  const lp = svf();
  return make(0.34, (t) => lp(o.reduce((a, s) => a + s(), 0) / 3 + n() * 0.12 * Math.exp(-t * 80), 1100 + 2400 * hard * Math.exp(-t * 12), 0.9) * Math.min(1, t * 160) * Math.exp(-t * 11));
});
export const brass = (midi: number, dur: number): Mono => once(`brass-${midi}-${dur.toFixed(2)}`, () => {
  const f = hz(midi);
  const o = [saw(f * 0.998), saw(f * 1.0015, 0.5), saw(f * 1.004, 0.25)];
  const lp = svf();
  return make(dur + 0.4, (t) => {
    const e = adsr(t, dur, 0.045, 0.25, 0.8, 0.35);
    return sat(lp(o.reduce((a, s) => a + s(), 0) / 3, 350 + 2900 * e * (0.8 + 0.2 * Math.exp(-t * 3)), 0.8) * e, 1.5);
  });
});
/** Struck bar: vibraphone, music box or glockenspiel by register. */
export const bell = (midi: number, long = 1): Mono => once(`bell-${midi}-${long}`, () => {
  const f = hz(midi);
  return make(1.6 * long, (t) => (Math.sin(TAU * f * t) * Math.exp(-t * (3.2 / long)) + 0.42 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t * (9 / long)) + 0.2 * Math.sin(TAU * f * 5.404 * t) * Math.exp(-t * 18)) * Math.min(1, t * 900) * 0.6);
});
/** Plucked lead with a little bite. */
export const pluck = (midi: number, dur: number): Mono => once(`pluck-${midi}-${dur.toFixed(3)}`, () => {
  const f = hz(midi);
  const a = saw(f);
  const b = saw(f * 1.006, 0.5);
  const lp = svf();
  return make(dur + 0.25, (t) => (lp((a() + b()) * 0.5, 700 + 4600 * Math.exp(-t * 10), 1.5) + 0.3 * Math.sin(TAU * f * t)) * adsr(t, dur, 0.002, 0.25, 0.35, 0.22));
});
