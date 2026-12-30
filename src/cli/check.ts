/** What a careful editor would catch before anyone watches: `box check`. Errors stop a render, warnings are for judgement. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { place, gridBeats, totalBeats } from "../core/clock";
import { FPS, picsOf, sizeOf, type Film, type Scene } from "../core/schema";
import { canFill, fills, MAX_UPSCALE } from "../core/layout";
import { load, read, ROOT, songFile } from "../core/store";
import { timing } from "../film/timing";

export type Finding = { level: "error" | "warn"; scene?: string; text: string };
export type Report = { findings: Finding[]; seconds: number; people: { name: string; scenes: number; pictures: number }[]; months: string };

const wordsIn = (s: Scene): string[] => {
  switch (s.type) {
    case "opener": return [s.title];
    case "line": return [s.text];
    case "hero": case "spread": case "number": case "wall": return s.line ? [s.line] : [];
    case "chapter": case "person": return [s.name];
    case "top": case "bars": case "map": return [s.title];
    case "quote": return [s.text];
    case "award": return [s.award];
    case "end": return [s.title, ...(s.line ? [s.line] : [])];
    case "custom": return [];
  }
};

export const check = (slug: string, film: Film): Report => {
  const out: Finding[] = [];
  const err = (scene: string | undefined, text: string): void => { out.push({ level: "error", ...(scene ? { scene } : {}), text }); };
  const warn = (scene: string | undefined, text: string): void => { out.push({ level: "warn", ...(scene ? { scene } : {}), text }); };
  const items = load(slug, "media").items;
  const media = new Map(items.map((m) => [m.id, m]));
  const people = load(slug, "people").people;
  const voice = new Map(load(slug, "voice").lines.map((l) => [l.id, l]));
  if (film.music.kind === "song") try { songFile(slug, film.music.file); } catch (e) { err(undefined, e instanceof Error ? e.message : String(e)); }
  const saved = read(slug, "music");
  const bpm = film.music.kind === "score" ? film.music.bpm : saved?.bpm ?? 115;
  const beats = saved && saved.beats.length > totalBeats(film) ? saved.beats : gridBeats(bpm, totalBeats(film));
  const placed = place(film, beats);
  const { W, H } = sizeOf(film.format);
  const usedIn = new Map<string, string[]>();
  const ids = new Set<string>();

  placed.forEach((p, i) => {
    const s = p.scene;
    const secs = (p.to - p.from) / FPS;
    if (ids.has(s.id)) err(s.id, "two scenes share this id");
    ids.add(s.id);
    const t = timing(s);
    const at = (b: number): number => (p.beatFrames[Math.floor(b)] ?? 0) / FPS + (b % 1) * (60 / bpm);
    picsOf(s).forEach((pic, k) => {
      const m = media.get(pic.id);
      if (!m) return err(s.id, `no picture called ${pic.id}`);
      if (m.out) err(s.id, `${pic.id} was taken out by the family; use another`);
      if (s.type === "opener") { const up = ((t.hit ?? s.beats) * 60) / bpm / Math.max(1, s.pics.length); if (k === 0 && up < 0.35) warn(s.id, `${s.pics.length} pictures go by at ${up.toFixed(2)} s each: too fast to find a face. More beats or fewer pictures`); }
      if (s.type !== "opener" && s.type !== "wall") {
        usedIn.set(pic.id, [...(usedIn.get(pic.id) ?? []), s.id]);
        const shown = secs - at(t.pics[k] ?? 0);
        const next = s.type === "top" || s.type === "map" ? 99 : shown;
        if (next < 1.3) warn(s.id, `${pic.id} is only up for ${shown.toFixed(1)} s: give the scene more beats or fewer pictures`);
        if (m.kind === "clip" && m.seconds !== undefined) { const from = pic.from ?? m.moments?.[0]?.at ?? 0; if (from + shown > m.seconds + 0.05) warn(s.id, `clip ${pic.id} runs out: it has ${(m.seconds - from).toFixed(1)} s after its start and is up for ${shown.toFixed(1)} s. Start it earlier (from) or shorten the scene`); }
      }
      if (s.type === "hero") {
        if (s.fill && !canFill(m, W, H)) warn(s.id, `${pic.id} is the wrong way round to fill the screen, so it's shown whole`);
        if (s.fill && canFill(m, W, H) && m.faces.length) { const cut = Math.max(0, 1 - (m.width / m.height) / (W / H)) / 2; const side = Math.max(0, 1 - (W / H) / (m.width / m.height)) / 2; if (m.faces.some((k) => k.y < cut + 0.02 || k.y + k.h > 0.98 - cut || k.x < side + 0.01 || k.x + k.w > 0.99 - side)) err(s.id, `filling the screen with ${pic.id} cuts into a face: take fill off`); }
        if (m.sharp < (m.kind === "clip" ? 20 : 45)) warn(s.id, `${pic.id} is soft (${m.sharp}); it fills the screen here`);
        const up = fills(m, W, H) ? W / m.width : Math.min(W / m.width, H / m.height);
        if (up > MAX_UPSCALE) warn(s.id, `${pic.id} is small (${m.width}x${m.height}) for a scene of its own`);
      }
      if (m.burstOf) warn(s.id, `${pic.id} is a near-copy of ${m.burstOf}, the sharper of the two`);
    });
    if (s.type === "award" && !s.nominees.some((n) => n.name === s.winner)) err(s.id, `the winner "${s.winner}" isn't one of the nominees`);
    if (s.type === "map") for (const x of s.stops) if (Math.abs(x.lat) > 85 || Math.abs(x.lon) > 180) err(s.id, `${x.name} isn't on the map (lat ${x.lat}, lon ${x.lon})`);
    if (s.type === "custom" && !existsSync(join(ROOT, "src/film/custom", `${s.component}.tsx`))) err(s.id, `no src/film/custom/${s.component}.tsx. Make it: ./box scene new ${s.component}`);
    for (const v of s.voice) { const l = voice.get(v.line); if (!l) err(s.id, `no voice line called ${v.line}`); else if (!l.file) warn(s.id, `${l.who} hasn't recorded "${l.text}" yet`); else if (l.seconds && at(v.beat) + l.seconds > secs + 0.3) warn(s.id, `${l.who}'s line runs ${(at(v.beat) + l.seconds - secs).toFixed(1)} s past the scene`); }
    for (const w of wordsIn(s)) {
      const n = w.trim().split(/\s+/).length;
      const need = 0.9 + n * 0.32;
      const got = secs - at(t.words ?? (["opener", "wall"].includes(s.type) ? t.hit ?? 0 : 0));
      if (got < need) warn(s.id, `"${w}" needs about ${need.toFixed(1)} s to read and gets ${got.toFixed(1)}`);
      if (/[^.]\.$/.test(w.trim()) && s.type !== "quote") warn(s.id, `drop the full stop at the end of "${w}"`);
    }
    if (p.firstBeat % 4 !== 0) warn(s.id, `starts on beat ${(p.firstBeat % 4) + 1} of a bar: lengths in whole bars (4, 8, 12) keep the cuts on the downbeat`);
    const prev = placed[i - 1]?.scene;
    if (prev && prev.tone === s.tone) warn(s.id, `same tone as ${prev.id} just before it`);
    if (prev && prev.type === s.type && placed[i - 2]?.scene.type === s.type) warn(s.id, `third ${s.type} in a row`);
  });
  for (const [id, scenes] of usedIn) if (scenes.length > 1) warn(scenes[1], `${id} was already in ${scenes[0]}`);
  const first = film.scenes[0], last = film.scenes[film.scenes.length - 1];
  if (first && !["opener", "line", "hero", "custom"].includes(first.type)) warn(first.id, "a film wants a way in: open on an opener, a line or one great picture");
  if (last && !["end", "wall", "hero", "custom"].includes(last.type)) warn(last.id, "the film stops instead of ending: finish on a wall and an end card");
  if (film.scenes.length > 6 && new Set(film.scenes.map((s) => s.energy)).size < 3) warn(undefined, "the energy barely moves: give it a quiet scene before the biggest one");
  const seconds = (placed[placed.length - 1]?.to ?? 0) / FPS;
  if (seconds > 300) warn(undefined, `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")} is long for a living room; under four minutes holds everyone`);
  for (const m of items) if (m.star && !m.out && !usedIn.has(m.id)) warn(undefined, `${m.id} is starred by the family but has no scene${m.caption ? ` ("${m.caption}")` : ""}`);

  // who's in it: every named person, by scene
  const label = new Map(people.filter((q) => q.name && !q.ignore).map((q) => [q.id, q.name ?? ""]));
  const seen = new Map<string, { scenes: Set<string>; pictures: number }>([...new Set(label.values())].map((n) => [n, { scenes: new Set(), pictures: 0 }]));
  for (const [id, scenes] of usedIn) for (const n of new Set((media.get(id)?.faces ?? []).flatMap((f) => (f.person ? [label.get(f.person)] : [])))) { const e = n ? seen.get(n) : undefined; if (e) { e.pictures++; scenes.forEach((x) => e.scenes.add(x)); } }
  for (const s of film.scenes) if (s.type === "person") seen.get(s.name)?.scenes.add(s.id);
  const list = [...seen].map(([name, e]) => ({ name, scenes: e.scenes.size, pictures: e.pictures })).sort((a, b) => b.pictures - a.pictures);
  const top = list[0]?.pictures ?? 0;
  for (const q of list) if (q.pictures * 3 < top) warn(undefined, `${q.name} is in ${q.pictures} picture${q.pictures === 1 ? "" : "s"}; ${list[0]?.name} is in ${top}. Somebody will count`);
  const months = "JFMAMJJASOND".split("").map((c, i) => { const n = [...usedIn.keys()].filter((id) => Number(media.get(id)?.takenAt?.slice(5, 7)) === i + 1).length; return `${c}${n}`; }).join(" ");
  return { findings: out.sort((a, b) => a.level.localeCompare(b.level)), seconds, people: list, months };
};
