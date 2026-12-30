/** Where films live on disk, and the only code that reads or writes their files. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { z } from "zod";
import { Desk, Film, MediaFile, Music, PeopleFile, Story, VoiceFile } from "./schema";

export const ROOT = resolve(import.meta.dir, "../..");
export const LIBRARY = process.env.SHOEBOX_LIBRARY ?? join(ROOT, "library");
const FILMS = join(LIBRARY, "films");
export const folder = (slug: string): string => join(FILMS, slug);
export const inFilm = (slug: string, ...p: string[]): string => join(FILMS, slug, ...p);
export const exists = (slug: string): boolean => existsSync(inFilm(slug, "story.json"));
export const films = (): string[] => (existsSync(FILMS) ? readdirSync(FILMS).filter((d) => existsSync(join(FILMS, d, "story.json"))).sort((a, b) => statSync(join(FILMS, b, "story.json")).mtimeMs - statSync(join(FILMS, a, "story.json")).mtimeMs) : []);

const FILES = { film: Film, media: MediaFile, people: PeopleFile, story: Story, desk: Desk, voice: VoiceFile, music: Music } as const;
type Name = keyof typeof FILES;
export type Data<N extends Name> = z.output<(typeof FILES)[N]>;

const EMPTY: { [N in Exclude<Name, "film" | "story" | "music">]: Data<N> } = {
  media: { version: 1, items: [] },
  people: { version: 1, people: [] },
  desk: { version: 1, messages: [], questions: [], progress: null, notes: [], handoff: { count: 0, read: 0 } },
  voice: { version: 1, lines: [] },
};

export class BadFile extends Error {}
const parse = <N extends Name>(name: N, path: string): Data<N> => {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(path, "utf8")); } catch (e) { throw new BadFile(`${path} isn't valid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  const r = FILES[name].safeParse(raw);
  if (!r.success) throw new BadFile(`${path} has the wrong shape:\n${r.error.issues.slice(0, 12).map((i) => `  ${describe(raw, i.path)}: ${i.message}`).join("\n")}`);
  return r.data as Data<N>;
};
/** "scenes[4] (grandma-quote).text" reads better than "scenes.4.text". */
const describe = (raw: unknown, path: readonly PropertyKey[]): string => {
  let at: unknown = raw;
  let s = "";
  for (const k of path) {
    at = at !== null && typeof at === "object" ? Reflect.get(at, k) : undefined;
    s += typeof k === "number" ? `[${k}]` : `${s ? "." : ""}${String(k)}`;
    if (typeof k === "number" && at !== null && typeof at === "object" && "id" in at) s += ` (${String(at.id)})`;
  }
  return s || "file";
};

/** undefined when it isn't there yet. */
export const read = <N extends Name>(slug: string, name: N): Data<N> | undefined => {
  const p = inFilm(slug, `${name}.json`);
  return existsSync(p) ? parse(name, p) : undefined;
};
export const load = <N extends keyof typeof EMPTY>(slug: string, name: N): Data<N> => read(slug, name) ?? structuredClone(EMPTY[name]) as Data<N>;

export const writeJson = (path: string, data: unknown): void => {
  mkdirSync(join(path, ".."), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 1)}\n`);
  renameSync(tmp, path);
};
export const save = <N extends Name>(slug: string, name: N, data: z.input<(typeof FILES)[N]>): void => writeJson(inFilm(slug, `${name}.json`), FILES[name].parse(data));

/** Read, change, write, with nobody else in between: the studio and the CLI both write these files. */
export const update = async <N extends keyof typeof EMPTY, R>(slug: string, name: N, fn: (d: Data<N>) => R): Promise<R> => {
  const lock = inFilm(slug, `.${name}.lock`);
  mkdirSync(folder(slug), { recursive: true });
  for (let i = 0; ; i++) {
    try { mkdirSync(lock); break; } catch {
      if (i > 200) { try { rmdirSync(lock); } catch { /* someone else cleared it */ } }
      await Bun.sleep(25);
    }
  }
  try {
    const d = load(slug, name);
    const r = fn(d);
    save(slug, name, d as z.input<(typeof FILES)[N]>);
    return r;
  } finally {
    try { rmdirSync(lock); } catch { /* already gone */ }
  }
};

/** A song by its file name, or by enough of it to know which one is meant. */
export const songFile = (slug: string, asked: string): string => {
  const dir = inFilm(slug, "songs");
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith(".")) : [];
  const near = all.filter((f) => f.toLowerCase().includes(asked.toLowerCase()));
  const found = all.find((f) => f === asked) ?? (near.length === 1 ? near[0] : undefined);
  if (!found) throw new BadFile(near.length > 1 ? `"${asked}" could be ${near.join(" or ")}. Use the whole name.` : `No song called "${asked}" in this film. ${all.length ? `There's ${all.join(", ")}.` : "None have been dropped in: ./box add <file>, or the studio's Sound tab."}`);
  return found;
};
