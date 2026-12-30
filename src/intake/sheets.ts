/** Contact sheets: how Claude looks at the box. Whole pictures, numbered, small enough to read a year in a few glances. */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import type { Media, Person } from "../core/schema";
import { inFilm } from "../core/store";
import { ffmpeg } from "./ff";

const esc = (s: string): string => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const label = (w: number, a: string, b: string): Buffer => Buffer.from(`<svg width="${w}" height="44" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="44" fill="#111"/><text x="6" y="18" font-family="Helvetica, Arial, sans-serif" font-size="17" font-weight="bold" fill="#fff">${esc(a)}</text><text x="6" y="37" font-family="Helvetica, Arial, sans-serif" font-size="14" fill="#ffc95c">${esc(b)}</text></svg>`);
const day = (t?: string): string => (t ? new Date(`${t.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "no date");

/** 5 across, 4 down: 20 pictures a sheet. Returns the files made. */
export const contactSheets = async (slug: string, items: readonly Media[], people: readonly Person[], name = "sheet"): Promise<string[]> => {
  const dir = inFilm(slug, "work", "look");
  mkdirSync(dir, { recursive: true });
  const names = new Map(people.map((p) => [p.id, p.name]));
  const CW = 308, CH = 262, cols = 5, rows = 4;
  const out: string[] = [];
  for (let s = 0; s * cols * rows < items.length; s++) {
    const part = items.slice(s * cols * rows, (s + 1) * cols * rows);
    const cells = await Promise.all(part.map(async (m, i) => {
      const left = (i % cols) * (CW + 4), top = Math.floor(i / cols) * (CH + 48);
      const pic = await sharp(inFilm(slug, m.thumb)).resize(CW, CH, { fit: "contain", background: "#2a2a2a" }).toBuffer();
      const who = [...new Set(m.faces.map((f) => (f.person ? names.get(f.person) : undefined)).filter((x) => x !== undefined))].join(", ");
      const marks = [m.star ? "STAR" : "", m.kind === "clip" ? `CLIP ${m.seconds?.toFixed(0)}s${m.hasSound ? " sound" : ""}` : "", m.sharp < (m.kind === "clip" ? 25 : 60) ? "soft" : ""].filter(Boolean).join(" ");
      return [{ input: pic, left, top }, { input: label(CW, `${m.id}  ${day(m.takenAt)}  ${marks}`, who || (m.faces.length ? `${m.faces.length} face${m.faces.length === 1 ? "" : "s"}` : "")), left, top: top + CH }];
    }));
    const file = `${dir}/${name}-${String(s + 1).padStart(2, "0")}.jpg`;
    await sharp({ create: { width: cols * (CW + 4) - 4, height: Math.ceil(part.length / cols) * (CH + 48), channels: 3, background: "#000" } }).composite(cells.flat()).jpeg({ quality: 84 }).toFile(file);
    out.push(file);
  }
  return out;
};

/** Tiles pictures already on disk (film stills, clip frames) with a label each. */
export const tile = async (files: readonly { file: string; label: string }[], out: string, cols: number, cw: number, ch: number): Promise<string> => {
  const cells = await Promise.all(files.map(async (f, i) => {
    const left = (i % cols) * (cw + 6), top = Math.floor(i / cols) * (ch + 50);
    return [{ input: await sharp(f.file).resize(cw, ch, { fit: "contain", background: "#111" }).toBuffer(), left, top }, { input: label(cw, f.label, ""), left, top: top + ch }];
  }));
  await sharp({ create: { width: cols * (cw + 6) - 6, height: Math.ceil(files.length / cols) * (ch + 50), channels: 3, background: "#000" } }).composite(cells.flat()).jpeg({ quality: 86 }).toFile(out);
  return out;
};

/** A clip as twelve frames with their times, so a start point can be chosen by eye. */
export const strip = async (slug: string, m: Media): Promise<string> => {
  const dir = inFilm(slug, "work", "look");
  mkdirSync(dir, { recursive: true });
  const n = 12;
  const files = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const t = ((m.seconds ?? 1) * i) / n;
    const file = `${dir}/.${m.id}-${i}.jpg`;
    await ffmpeg(["-v", "error", "-ss", t.toFixed(2), "-i", inFilm(slug, m.src), "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", file]);
    return { file, label: `${t.toFixed(1)}s` };
  }));
  const out = await tile(files, `${dir}/${m.id}.jpg`, 4, 384, m.width > m.height ? 216 : 420);
  await Promise.all(files.map((f) => Bun.file(f.file).delete()));
  return out;
};
