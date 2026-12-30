/** Small, plain signal code: buffers, oscillators, filters, a room. Everything Shoebox plays is made or mixed here. */
import { rng } from "../core/util";

export const SR = 48000;
export type Mono = Float32Array;
export type Stereo = { l: Float32Array; r: Float32Array };

export const seconds = (s: number): number => Math.max(1, Math.round(s * SR));
export const mono = (s: number): Mono => new Float32Array(seconds(s));
export const stereo = (samples: number): Stereo => ({ l: new Float32Array(samples), r: new Float32Array(samples) });
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const db = (v: number): number => 10 ** (v / 20);

/** Fill a new buffer from a function of time and sample number. */
export const make = (s: number, fn: (t: number, i: number) => number): Mono => {
  const o = mono(s);
  for (let i = 0; i < o.length; i++) o[i] = fn(i / SR, i);
  return o;
};
/** Stamp a sound into a mix at a time, placed left to right (-1..1). */
export const stamp = (to: Stereo, x: Mono, at: number, gain = 1, pan = 0): void => {
  const from = Math.round(at * SR);
  const a = ((pan + 1) * Math.PI) / 4;
  const gl = Math.cos(a) * gain * Math.SQRT2;
  const gr = Math.sin(a) * gain * Math.SQRT2;
  const n = Math.min(x.length, to.l.length - from);
  for (let i = Math.max(0, -from); i < n; i++) {
    const v = x[i] ?? 0;
    to.l[from + i] = (to.l[from + i] ?? 0) + v * gl;
    to.r[from + i] = (to.r[from + i] ?? 0) + v * gr;
  }
};
export const addInto = (to: Stereo, x: Stereo, at = 0, gain: number | Float32Array = 1): void => {
  const from = Math.round(at * SR);
  const n = Math.min(x.l.length, to.l.length - from);
  for (let i = Math.max(0, -from); i < n; i++) {
    const g = typeof gain === "number" ? gain : gain[from + i] ?? 1;
    to.l[from + i] = (to.l[from + i] ?? 0) + (x.l[i] ?? 0) * g;
    to.r[from + i] = (to.r[from + i] ?? 0) + (x.r[i] ?? 0) * g;
  }
};

/** Attack, decay to a level, hold, release; all in seconds. */
export const adsr = (t: number, dur: number, a: number, d: number, s: number, r: number): number => {
  if (t < 0) return 0;
  const on = t < a ? t / a : t < a + d ? 1 - ((t - a) / d) * (1 - s) : s;
  if (t <= dur) return on;
  const atEnd = dur < a ? dur / a : dur < a + d ? 1 - ((dur - a) / d) * (1 - s) : s;
  return Math.max(0, atEnd * (1 - (t - dur) / r));
};

/** A saw without the harsh aliasing a plain ramp has. */
export const saw = (freq: number, phase = 0): (() => number) => {
  let p = phase;
  const dt = freq / SR;
  return () => {
    p += dt;
    if (p >= 1) p -= 1;
    let v = 2 * p - 1;
    if (p < dt) { const x = p / dt; v -= x + x - x * x - 1; }
    else if (p > 1 - dt) { const x = (p - 1) / dt; v -= x * x + x + x + 1; }
    return v;
  };
};
/** State-variable filter; ask for low, band or high. Cutoff can move every sample. */
export const svf = (): ((x: number, cutoff: number, q: number, out?: "low" | "band" | "high") => number) => {
  let a = 0;
  let b = 0;
  return (x, cutoff, q, out = "low") => {
    const g = Math.tan(Math.PI * Math.min(0.45, cutoff / SR));
    const k = 1 / q;
    const h = (x - a * (g + k) - b) / (1 + g * (g + k));
    const bp = g * h + a;
    a = g * h + bp;
    const lp = g * bp + b;
    b = g * bp + lp;
    return out === "low" ? lp : out === "band" ? bp : h;
  };
};
export const noise = (seed: number): (() => number) => {
  const r = rng(seed);
  return () => r() * 2 - 1;
};

/** Freeverb: eight combs and four all-passes a side. `size` 0..1, `damp` 0..1. */
export const reverb = (x: Stereo, size: number, damp: number): Stereo => {
  const n = x.l.length;
  const out = stereo(n);
  const scale = SR / 44100;
  const fb = 0.7 + size * 0.28;
  const side = (input: Float32Array, o: Float32Array, off: number): void => {
    for (const len of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
      const buf = new Float32Array(Math.round((len + off) * scale));
      let p = 0;
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const y = buf[p] ?? 0;
        lp = y * (1 - damp) + lp * damp;
        buf[p] = (input[i] ?? 0) * 0.03 + lp * fb;
        if (++p >= buf.length) p = 0;
        o[i] = (o[i] ?? 0) + y;
      }
    }
    for (const len of [556, 441, 341, 225]) {
      const buf = new Float32Array(Math.round((len + off) * scale));
      let p = 0;
      for (let i = 0; i < n; i++) {
        const b = buf[p] ?? 0;
        const v = o[i] ?? 0;
        buf[p] = v + b * 0.5;
        o[i] = b - v;
        if (++p >= buf.length) p = 0;
      }
    }
  };
  side(x.l, out.l, 0);
  side(x.r, out.r, 23);
  return out;
};
/** Ping-pong echo. */
export const echo = (x: Stereo, time: number, feedback: number, tone = 3500): Stereo => {
  const n = x.l.length;
  const out = stereo(n);
  const d = Math.round(time * SR);
  const a = new Float32Array(d);
  const b = new Float32Array(d);
  const fa = svf();
  const fb = svf();
  let p = 0;
  for (let i = 0; i < n; i++) {
    const l = a[p] ?? 0;
    const r = b[p] ?? 0;
    out.l[i] = l;
    out.r[i] = r;
    a[p] = fa(((x.l[i] ?? 0) + (x.r[i] ?? 0)) * 0.5 + r * feedback, tone, 0.7);
    b[p] = fb(l * feedback, tone, 0.7);
    if (++p >= d) p = 0;
  }
  return out;
};

/** Look-ahead limiter: nothing over the ceiling, no crunch. */
export const limit = (x: Stereo, ceiling: number): void => {
  const n = x.l.length;
  const look = Math.round(0.004 * SR);
  const rel = Math.exp(-1 / (0.12 * SR));
  const need = new Float32Array(n + look);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(x.l[i] ?? 0), Math.abs(x.r[i] ?? 0));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // the smallest gain needed over the next few milliseconds
  const q: number[] = [];
  let head = 0;
  let g = 1;
  for (let i = 0; i < n + look; i++) {
    while (q.length > head && (need[q[q.length - 1] ?? 0] ?? 1) >= (need[i] ?? 1)) q.pop();
    q.push(i);
    const o = i - look;
    while ((q[head] ?? 0) < o) head++;
    if (o < 0) continue;
    const target = need[q[head] ?? o] ?? 1;
    g = target < g ? target + (g - target) * 0.9 : 1 - (1 - g) * rel;
    if (g > target) g = Math.min(g, target + (g - target) * 0.97);
    const k = Math.min(g, need[o] ?? 1);
    x.l[o] = (x.l[o] ?? 0) * k;
    x.r[o] = (x.r[o] ?? 0) * k;
  }
};

export const peak = (x: Stereo): number => {
  let p = 0;
  for (let i = 0; i < x.l.length; i++) p = Math.max(p, Math.abs(x.l[i] ?? 0), Math.abs(x.r[i] ?? 0));
  return p;
};

/** Loudness the way broadcasters measure it (ITU-R BS.1770: ear-weighted, silence gated out), in LUFS. */
export const lufs = (x: Stereo): number => {
  const power = [x.l, x.r].map((c) => {
    const o = new Float64Array(Math.ceil(c.length / 4800));
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < c.length; i++) {
      const v = c[i] ?? 0;
      const s = 1.53512485958697 * v - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2;
      a2 = a1; a1 = v; b2 = b1; b1 = s;
      const w = s - 2 * c1 + c2 + 1.99004745483398 * d1 - 0.99007225036621 * d2;
      c2 = c1; c1 = s; d2 = d1; d1 = w;
      const k = (i / 4800) | 0;
      o[k] = (o[k] ?? 0) + w * w;
    }
    return o;
  });
  const blocks: number[] = [];
  const n = power[0]?.length ?? 0;
  for (let i = 0; i + 4 <= n; i++) { let s = 0; for (const p of power) for (let k = 0; k < 4; k++) s += p[i + k] ?? 0; blocks.push(s / 19200); }
  const db10 = (p: number): number => -0.691 + 10 * Math.log10(Math.max(1e-12, p));
  const mean = (b: readonly number[]): number => b.reduce((a, v) => a + v, 0) / Math.max(1, b.length);
  const heard = blocks.filter((p) => db10(p) > -70);
  const gate = db10(mean(heard)) - 10;
  return db10(mean(heard.filter((p) => db10(p) > gate)));
};

/** In-place radix-2 FFT. */
export const fft = (re: Float64Array, im: Float64Array): void => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = re[i] ?? 0; re[i] = re[j] ?? 0; re[j] = a;
      const b = im[i] ?? 0; im[i] = im[j] ?? 0; im[j] = b;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = (re[b] ?? 0) * cr - (im[b] ?? 0) * ci;
        const xi = (re[b] ?? 0) * ci + (im[b] ?? 0) * cr;
        re[b] = (re[a] ?? 0) - xr;
        im[b] = (im[a] ?? 0) - xi;
        re[a] = (re[a] ?? 0) + xr;
        im[a] = (im[a] ?? 0) + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
};
