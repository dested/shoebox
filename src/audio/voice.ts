/** A line recorded in a kitchen, made to sit in a film: rumble out, silence trimmed, brought to one level. */
import { mkdirSync } from "node:fs";
import { inFilm, update } from "../core/store";
import { pcm } from "../intake/ff";
import { db, limit, lufs, SR, svf, type Stereo } from "./dsp";
import { wav } from "./mix";

export const saveTake = async (slug: string, id: string, raw: string): Promise<number> => {
  const x = await pcm(raw, SR, 1);
  if (x.length < SR * 0.2) throw new Error("That recording is empty. Check the microphone and try again.");
  const hp = svf();
  for (let i = 0; i < x.length; i++) x[i] = hp(x[i] ?? 0, 85, 0.75, "high");
  // keep from just before the first word to just after the last
  const hop = SR / 50;
  const level = Array.from({ length: Math.floor(x.length / hop) }, (_, k) => { let s = 0; for (let i = 0; i < hop; i++) s += (x[k * hop + i] ?? 0) ** 2; return Math.sqrt(s / hop); });
  const top = Math.max(...level);
  if (top < 0.002) throw new Error("There's no voice on that recording. Check the microphone and try again.");
  const floor = [...level].sort((a, b) => a - b)[Math.floor(level.length * 0.1)] ?? 0;
  const gate = Math.max(top * 0.06, floor * 2.2);
  const a = Math.max(0, level.findIndex((v) => v > gate) - 5), b = Math.min(level.length, level.findLastIndex((v) => v > gate) + 12);
  const y = x.slice(a * hop, Math.max(a + 10, b) * hop);
  const fade = SR * 0.02;
  for (let i = 0; i < fade; i++) { y[i] = (y[i] ?? 0) * (i / fade); const j = y.length - 1 - i; y[j] = (y[j] ?? 0) * (i / fade); }
  const s: Stereo = { l: y, r: y.slice() };
  const k = Math.min(30, db(-15 - lufs(s)));
  for (let i = 0; i < y.length; i++) { s.l[i] = (s.l[i] ?? 0) * k; s.r[i] = (s.r[i] ?? 0) * k; }
  limit(s, db(-2));
  mkdirSync(inFilm(slug, "voice"), { recursive: true });
  const file = `voice/${id}-${Date.now().toString(36)}.wav`;
  await Bun.write(inFilm(slug, file), wav(s));
  const seconds = Math.round((y.length / SR) * 100) / 100;
  await update(slug, "voice", (d) => { const l = d.lines.find((v) => v.id === id); if (!l) throw new Error("That line isn't in the film any more."); l.file = file; l.seconds = seconds; });
  return seconds;
};
