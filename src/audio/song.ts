/**
 * The family's own song: finds its beat, its bars and its big moments, then cuts it to the film's exact length on bar
 * lines, keeping the song's real ending.
 */
import { existsSync } from "node:fs";
import { pcm } from "../intake/ff";
import { inFilm, songFile, writeJson } from "../core/store";
import { fft, SR, stereo, type Stereo } from "./dsp";

export type Analysis = { bpm: number; seconds: number; beats: number[]; downbeat: number; /** 0..1 a bar */ energy: number[]; /** 12 notes a bar */ chroma: number[][]; steady: number };

const HOP = 512, WIN = 2048, RATE = 22050;
/** Beats are heard to the nearest 23 ms. Each one moves onto the line its neighbours make, which still follows a band that speeds up. */
const settle = (heard: readonly number[]): number[] => heard.map((own, i) => {
  let near = heard.map((t, k) => ({ k: k - i, t })).slice(Math.max(0, i - 8), i + 9);
  let at = own;
  for (let pass = 0; pass < 2 && near.length > 4; pass++) {
    const n = near.length, mk = near.reduce((a, p) => a + p.k, 0) / n, mt = near.reduce((a, p) => a + p.t, 0) / n;
    const slope = near.reduce((a, p) => a + (p.k - mk) * (p.t - mt), 0) / near.reduce((a, p) => a + (p.k - mk) ** 2, 0);
    at = mt - slope * mk;
    const line = at;
    near = near.filter((p) => Math.abs(p.t - (line + slope * p.k)) < 0.03);
  }
  return at;
});

export const analyse = async (file: string): Promise<Analysis> => {
  const x = await pcm(file, RATE, 1);
  const frames = Math.max(1, Math.floor((x.length - WIN) / HOP));
  const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
  const flux = new Float64Array(frames), low = new Float64Array(frames), rms = new Float64Array(frames);
  const chroma: Float64Array[] = [];
  let prev = new Float64Array(WIN / 2);
  const note = Array.from({ length: WIN / 2 }, (_, k) => { const f = (k * RATE) / WIN; return f < 80 || f > 2200 ? -1 : ((Math.round(12 * Math.log2(f / 440)) + 69) % 12 + 12) % 12; });
  for (let i = 0; i < frames; i++) {
    const re = new Float64Array(WIN), im = new Float64Array(WIN);
    let e = 0;
    for (let k = 0; k < WIN; k++) { const v = x[i * HOP + k] ?? 0; re[k] = v * (hann[k] ?? 0); e += v * v; }
    fft(re, im);
    const mag = new Float64Array(WIN / 2);
    const c = new Float64Array(12);
    let s = 0, l = 0;
    for (let k = 1; k < WIN / 2; k++) {
      const m = Math.log1p(20 * Math.hypot(re[k] ?? 0, im[k] ?? 0));
      mag[k] = m;
      const d = m - (prev[k] ?? 0);
      if (d > 0) { s += d; if (k < 15) l += d; }
      const n = note[k] ?? -1;
      if (n >= 0) c[n] = (c[n] ?? 0) + m;
    }
    prev = mag;
    flux[i] = s; low[i] = l; rms[i] = Math.sqrt(e / WIN); chroma.push(c);
  }
  // onsets stand out from their neighbourhood
  const on = flux.map((v, i) => { let m = 0, n = 0; for (let k = Math.max(0, i - 16); k < Math.min(frames, i + 17); k++) { m += flux[k] ?? 0; n++; } return Math.max(0, v - m / n); });
  const dev = Math.sqrt(on.reduce((a, v) => a + v * v, 0) / frames) || 1;
  const o = on.map((v) => v / dev);
  // tempo: how well the song lines up with itself, leaning toward 115 a minute
  const fps = RATE / HOP;
  let bestLag = 0, best = -1;
  const ac = (lag: number): number => { let s = 0; for (let i = lag; i < frames; i++) s += (o[i] ?? 0) * (o[i - lag] ?? 0); return s / (frames - lag); };
  for (let lag = Math.floor((60 / 190) * fps); lag <= Math.ceil((60 / 60) * fps); lag++) {
    const bpm = (60 * fps) / lag;
    const v = (ac(lag) + 0.5 * ac(lag * 2) + 0.25 * ac(lag * 4)) * Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.5) ** 2);
    if (v > best) { best = v; bestLag = lag; }
  }
  // beats: the path of onsets that stays closest to that tempo
  const score = new Float64Array(frames), back = new Int32Array(frames).fill(-1);
  for (let i = 0; i < frames; i++) {
    let b = 0, p = -1;
    for (let k = i - 2 * bestLag; k <= i - Math.floor(bestLag / 2); k++) { if (k < 0) continue; const v = (score[k] ?? 0) - 100 * Math.log((i - k) / bestLag) ** 2; if (v > b || p < 0) { b = v; p = k; } }
    score[i] = (o[i] ?? 0) + Math.max(0, b);
    back[i] = p;
  }
  let at = frames - 1;
  for (let i = Math.max(0, frames - 2 * bestLag); i < frames; i++) if ((score[i] ?? 0) > (score[at] ?? 0)) at = i;
  const idx: number[] = [];
  for (let i = at; i >= 0; i = back[i] ?? -1) { idx.push(i); if ((back[i] ?? -1) < 0) break; }
  idx.reverse();
  // an onset shows up in the window that has just reached it (measured against click tracks of known tempo)
  const heard = idx.map((i) => (i * HOP + WIN / 2) / RATE + 0.018);
  const beats = settle(heard);
  // bar line: the beat of four with the most bass arriving and the most change of chord
  const phase = [0, 1, 2, 3].map((ph) => {
    let s = 0;
    for (let b = ph; b + 1 < idx.length; b += 4) {
      const i = idx[b] ?? 0;
      s += Math.max(low[i] ?? 0, low[i + 1] ?? 0, low[i - 1] ?? 0) / dev;
      const a = sum(chroma, idx[b - 1] ?? i - bestLag, i), z = sum(chroma, i, idx[b + 1] ?? i + bestLag);
      s += 1.6 * (1 - cos(a, z));
    }
    return s / Math.max(1, Math.floor((idx.length - ph) / 4));
  });
  const downbeat = phase.indexOf(Math.max(...phase));
  const bars = Math.max(1, Math.floor((idx.length - 1 - downbeat) / 4));
  const span = (b: number): [number, number] => [idx[downbeat + b * 4] ?? 0, idx[downbeat + (b + 1) * 4] ?? frames];
  const raw = Array.from({ length: bars }, (_, b) => { const [f, t] = span(b); let s = 0; for (let i = f; i < t; i++) s += rms[i] ?? 0; return s / Math.max(1, t - f); });
  const hi = Math.max(...raw), lo = Math.min(...raw);
  const gaps = heard.slice(1).map((b, i) => b - (heard[i] ?? 0));
  const mid = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0.5;
  return {
    bpm: Math.round(((beats.length - 1) * 600) / Math.max(0.1, (beats.at(-1) ?? 0) - (beats[0] ?? 0))) / 10, seconds: x.length / RATE, beats, downbeat,
    energy: raw.map((v) => Math.round(((v - lo) / Math.max(1e-6, hi - lo)) * 100) / 100),
    chroma: Array.from({ length: bars }, (_, b) => Array.from(sum(chroma, ...span(b)))),
    steady: Math.round((gaps.filter((g) => Math.abs(g - mid) < 0.06 * mid).length / Math.max(1, gaps.length)) * 100) / 100,
  };
};
const sum = (c: readonly Float64Array[], from: number, to: number): Float64Array => { const o = new Float64Array(12); for (let i = Math.max(0, from); i < to; i++) c[i]?.forEach((v, k) => { o[k] = (o[k] ?? 0) + v; }); return o; };
const cos = (a: ArrayLike<number>, b: ArrayLike<number>): number => { let d = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { d += (a[i] ?? 0) * (b[i] ?? 0); x += (a[i] ?? 0) ** 2; y += (b[i] ?? 0) ** 2; } return x && y ? d / Math.sqrt(x * y) : 0; };

export const analysisOf = async (slug: string, asked: string): Promise<Analysis> => {
  const name = songFile(slug, asked);
  const file = inFilm(slug, "songs", name);
  const cache = inFilm(slug, "work", `song-${Bun.hash(`${name}${Bun.file(file).size}`).toString(36)}.json`);
  if (existsSync(cache)) return (await Bun.file(cache).json()) as Analysis;
  const a = await analyse(file);
  writeJson(cache, a);
  return a;
};

/** Cut the song to `need` beats: play from startBar, jump once where the chords match, end on the song's own ending. */
export const conform = async (slug: string, asked: string, need: number, startBar: number): Promise<{ sound: Stereo; beats: number[]; energy: number[]; edit: string }> => {
  const a = await analysisOf(slug, asked);
  const bars = a.energy.length;
  const start = Math.min(startBar, bars - 1);
  const want = Math.ceil(need / 4);
  const have = bars - start;
  const t = (bar: number, beat = 0): number => a.beats[a.downbeat + bar * 4 + beat] ?? a.seconds;
  // plan: a list of [from bar, to bar) taken in order
  let plan: [number, number][] = [];
  if (have <= want) {
    // too short: go round again from the best-matching bar until it's long enough
    plan = [[start, bars]];
    let got = have;
    while (got < want) { const from = Math.max(start, bars - Math.min(have, want - got)); plan.unshift([start, Math.min(bars, start + want - got)]); got += Math.min(have, want - got); if (from < 0) break; }
  } else {
    const drop = have - want;
    let best: { out: number; v: number } | undefined;
    for (let out = start + Math.max(2, Math.floor(want * 0.35)); out <= start + want - 2; out++) {
      const back = out + drop; // the bar we land on
      const same = cos(a.chroma[out] ?? [], a.chroma[back] ?? []) + 0.6 * cos(a.chroma[out - 1] ?? [], a.chroma[back - 1] ?? []);
      const v = same - 0.7 * Math.abs((a.energy[out] ?? 0) - (a.energy[back] ?? 0)) + ((out - start) % 4 === 0 ? 0.12 : 0);
      if (!best || v > best.v) best = { out, v };
    }
    const out = best?.out ?? start + want;
    plan = [[start, out], [out + drop, bars]];
  }
  const raw = await pcm(inFilm(slug, "songs", songFile(slug, asked)), SR, 2);
  const beats: number[] = [];
  let clock = 0;
  const pieces: { from: number; to: number; at: number }[] = [];
  plan.forEach(([f, z], i) => {
    const from = t(f), to = i === plan.length - 1 ? Math.min(a.seconds, t(z) + 2.5) : t(z);
    pieces.push({ from, to, at: clock });
    for (let b = f; b < z; b++) for (let q = 0; q < 4; q++) beats.push(clock + t(b, q) - from);
    clock += t(z) - from;
  });
  beats.push(clock);
  const out = stereo(Math.round((clock + 3) * SR));
  const fade = Math.round(0.012 * SR);
  pieces.forEach((p, i) => {
    const s0 = Math.round(p.from * SR) - fade, n = Math.round((p.to - p.from) * SR) + 2 * fade, d0 = Math.round(p.at * SR) - fade;
    for (let k = 0; k < n; k++) {
      const d = d0 + k;
      if (d < 0 || d >= out.l.length) continue;
      const g = (i === 0 ? 1 : Math.min(1, k / (2 * fade))) * (i === pieces.length - 1 ? 1 : Math.min(1, (n - k) / (2 * fade)));
      out.l[d] = (out.l[d] ?? 0) + (raw[(s0 + k) * 2] ?? 0) * g;
      out.r[d] = (out.r[d] ?? 0) + (raw[(s0 + k) * 2 + 1] ?? 0) * g;
    }
  });
  return { sound: out, beats, energy: plan.flatMap(([f, z]) => a.energy.slice(f, z)), edit: plan.map(([f, z]) => `bars ${f + 1}-${z}`).join(", then ") };
};
