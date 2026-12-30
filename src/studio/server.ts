/**
 * The studio: one page on this laptop where the family drops photos, names faces, tells stories, records lines and
 * watches the film. It keeps no state of its own. Everything is the film's own files, so Claude and the page always
 * see the same thing.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync, utimesSync, watch } from "node:fs";
import { basename, dirname, join, normalize, sep } from "node:path";
import { z } from "zod";
import { saveTake } from "../audio/voice";
import { LOOKS, type Film } from "../core/schema";
import { exists, films, folder, inFilm, LIBRARY, load, read, ROOT, save, update, writeJson } from "../core/store";
import { newId, slugify } from "../core/util";
import { haveModels } from "../intake/faces";
import { add } from "../intake/intake";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import type { BunPlugin } from "bun";

/** The first of these that's free. Where it ended up is in library/studio.json. */
const PORTS = process.env.SHOEBOX_PORT ? [Number(process.env.SHOEBOX_PORT)] : [7337, 7338, 7339, 7437, 7537, 7637];
const portFile = join(LIBRARY, "studio.json");
let HOSTS = new Set<string>();
/** The studio already running for this copy of Shoebox, if there is one. */
export const running = async (): Promise<string | undefined> => {
  if (!existsSync(portFile)) return undefined;
  const p: unknown = JSON.parse(readFileSync(portFile, "utf8"));
  const port = p && typeof p === "object" && "port" in p && typeof p.port === "number" ? p.port : 0;
  const url = `http://localhost:${port}`;
  const said = await fetch(`${url}/api/ping`, { signal: AbortSignal.timeout(800) }).then((r) => r.text(), () => "");
  return said === `shoebox ${ROOT}` ? url : undefined;
};

const currentFile = join(LIBRARY, "current.json");
const slugNow = (): string | undefined => {
  const c: unknown = existsSync(currentFile) ? JSON.parse(readFileSync(currentFile, "utf8")) : undefined;
  return c && typeof c === "object" && "slug" in c && typeof c.slug === "string" && exists(c.slug) ? c.slug : films()[0];
};
const now = (): string => new Date().toISOString();

// ---------------------------------------------------------------- telling the page something changed
const listeners = new Set<ReadableStreamDefaultController<string>>();
let timer: ReturnType<typeof setTimeout> | undefined;
const changed = (): void => {
  clearTimeout(timer);
  timer = setTimeout(() => { for (const l of listeners) try { l.enqueue("data: changed\n\n"); } catch { listeners.delete(l); } }, 80);
};

/** Keep the soundtrack in step with the film: a change is heard a few seconds after it's saved. */
let mixing: ReturnType<typeof Bun.spawn> | undefined;
/** The page gets one plain sentence; Claude gets the rest, through status and wait. */
const trouble = new Map<string, string>();
const report = (slug: string, sentence: string, detail = sentence): void => {
  if (sentence) { trouble.set(slug, sentence); writeFileSync(inFilm(slug, "work", "trouble.txt"), detail.trim().slice(0, 1500)); }
  else { trouble.delete(slug); rmSync(inFilm(slug, "work", "trouble.txt"), { force: true }); }
};
let mixAgain = false;
let mixTimer: ReturnType<typeof setTimeout> | undefined;
const box = (args: string[]): ReturnType<typeof Bun.spawn> => Bun.spawn([process.execPath, join(ROOT, "src/cli/box.ts"), ...args], { cwd: ROOT, stdout: "ignore", stderr: "pipe" });
const remix = (slug: string): void => {
  clearTimeout(mixTimer);
  mixTimer = setTimeout(async () => {
    if (mixing) { mixAgain = true; return; }
    if (!existsSync(inFilm(slug, "film.json"))) return;
    mixing = box(["mix", "--film", slug]);
    changed();
    const err = mixing.stderr instanceof ReadableStream ? await new Response(mixing.stderr).text() : "";
    report(slug, (await mixing.exited) === 0 ? "" : "The newest change didn't work, so this is the version before it. Press the button and Claude will fix it.", err);
    mixing = undefined;
    changed();
    if (mixAgain) { mixAgain = false; remix(slug); }
  }, 350);
};
const watching = new Set<string>();
const follow = (slug: string): void => {
  if (watching.has(slug)) return;
  watching.add(slug);
  watch(folder(slug), (_, name) => {
    if (!name?.endsWith(".json")) return;
    changed();
    if (name === "film.json" || name === "voice.json") remix(slug);
  });
  if (existsSync(inFilm(slug, "cuts"))) watch(inFilm(slug, "cuts"), changed);
};

// ---------------------------------------------------------------- what the page sees
const state = (): unknown => {
  const slug = slugNow();
  if (!slug) return { slug: null, films: [] };
  follow(slug);
  let film: Film | undefined;
  let filmError = "";
  try { film = read(slug, "film"); } catch { filmError = "Claude is still writing this version."; }
  const bundle = inFilm(slug, "work", "bundle.json");
  const list = (d: string): string[] => (existsSync(inFilm(slug, d)) ? readdirSync(inFilm(slug, d)).filter((f) => !f.startsWith(".")) : []);
  const cuts = list("cuts").filter((f) => f.endsWith(".mp4") && !f.endsWith("-to-text.mp4")).map((f) => ({ name: f, at: statSync(inFilm(slug, "cuts", f)).mtimeMs, bytes: statSync(inFilm(slug, "cuts", f)).size, text: existsSync(inFilm(slug, "cuts", f.replace(".mp4", "-to-text.mp4"))) })).sort((a, b) => b.at - a.at);
  return {
    slug, films: films().map((s) => ({ slug: s, family: read(s, "story")?.family ?? s, year: read(s, "story")?.year ?? 0 })), folder: folder(slug), mac: process.platform === "darwin",
    story: read(slug, "story"), media: load(slug, "media").items.map(({ hash: _, what: _w, wow: _o, ...m }) => m) /* what Claude thinks of a picture stays with Claude */, people: load(slug, "people").people.map(({ centroid: _, ...p }) => p), desk: load(slug, "desk"), voice: load(slug, "voice").lines,
    songs: list("songs"), film: film ?? null, filmError: filmError || (trouble.get(slug) ?? ""), mixing: Boolean(mixing), rendering: Boolean(rendering), cuts, faces: haveModels(),
    bundleAt: film && existsSync(bundle) ? statSync(bundle).mtimeMs : 0,
  };
};

// ---------------------------------------------------------------- photos in
let unpacking: Promise<unknown> = Promise.resolve();
const inbox = (slug: string, batch: string): string => inFilm(slug, "work", "inbox", batch.replace(/[^a-z0-9]/g, ""));
const unpack = (slug: string, batch: string): void => {
  unpacking = unpacking.then(async () => {
    const dir = inbox(slug, batch);
    if (!existsSync(dir)) return;
    let last = 0;
    const r = await add(slug, [dir], (done, total) => { if (Date.now() - last > 250 || done === total) { last = Date.now(); void update(slug, "desk", (d) => { d.progress = { label: "Unpacking your photos", done, total, at: now() }; }); } });
    rmSync(dir, { recursive: true, force: true });
    await update(slug, "desk", (d) => {
      d.progress = null;
      if (r.skipped.length) d.messages.push({ id: newId(), from: "claude", at: now(), text: `${r.skipped.length} file${r.skipped.length === 1 ? "" : "s"} wouldn't open: ${r.skipped.slice(0, 5).map((s) => s.name).join(", ")}` });
    });
    changed();
  }).catch((e: unknown) => { report(slug, "Something stopped while unpacking your photos. Press the button and Claude will sort it out.", `Unpacking stopped: ${e instanceof Error ? e.stack ?? e.message : String(e)}`); changed(); });
};

let rendering: ReturnType<typeof Bun.spawn> | undefined;

const Body = {
  new: z.object({ family: z.string().trim().min(1).max(60), year: z.number().int().min(1900).max(2200) }),
  use: z.object({ slug: z.string() }),
  media: z.object({ ids: z.array(z.string()).min(1), star: z.boolean().optional(), out: z.boolean().optional(), caption: z.string().max(600).optional() }),
  person: z.object({ id: z.string(), name: z.string().max(40).optional(), ignore: z.boolean().optional() }),
  story: z.object({ family: z.string().trim().min(1).max(60), year: z.number().int(), audience: z.string().max(400), song: z.string(), members: z.array(z.object({ id: z.string(), name: z.string().max(40), about: z.string().max(2000) })), cards: z.array(z.object({ id: z.string(), prompt: z.string().max(120), text: z.string().max(8000), media: z.array(z.string()), at: z.string() })) }).partial(),
  note: z.object({ at: z.number(), scene: z.string(), text: z.string().trim().min(1).max(2000) }),
  id: z.object({ id: z.string() }),
  answer: z.object({ id: z.string(), answer: z.string().trim().min(1).max(2000) }),
  message: z.object({ text: z.string().trim().max(4000) }),
  film: z.object({ look: z.enum(LOOKS), format: z.enum(["wide", "tall"]) }).partial(),
  render: z.object({ size: z.enum(["hd", "4k"]), phone: z.boolean() }),
  file: z.object({ name: z.string() }),
  batch: z.object({ batch: z.string() }),
};
class Refused extends Error {}
const must = (): string => { const s = slugNow(); if (!s) throw new Refused("Start a film first."); return s; };

/** One POST endpoint per thing the family can do. */
const actions: Record<string, (body: unknown) => Promise<unknown> | unknown> = {
  new: (b) => {
    const { family, year } = Body.new.parse(b);
    const slug = slugify(`${family}-${year}`);
    if (!slug) throw new Refused("That name has no letters in it.");
    if (!exists(slug)) { for (const d of ["photos", "clips", "thumbs", "songs", "voice", "work", "cuts"]) mkdirSync(inFilm(slug, d), { recursive: true }); save(slug, "story", { version: 1, family, year }); }
    writeJson(currentFile, { slug });
  },
  use: (b) => { const { slug } = Body.use.parse(b); if (!exists(slug)) throw new Refused("That film isn't here."); writeJson(currentFile, { slug }); },
  unpack: (b) => { unpack(must(), Body.batch.parse(b).batch); },
  media: async (b) => { const p = Body.media.parse(b); const ids = new Set(p.ids); await update(must(), "media", (d) => { for (const m of d.items) if (ids.has(m.id)) { if (p.star !== undefined) { if (p.star) { m.star = true; delete m.out; } else delete m.star; } if (p.out !== undefined) { if (p.out) { m.out = true; delete m.star; } else delete m.out; } if (p.caption !== undefined) { if (p.caption.trim()) m.caption = p.caption.trim(); else delete m.caption; } } }); },
  person: async (b) => { const p = Body.person.parse(b); await update(must(), "people", (d) => { const q = d.people.find((x) => x.id === p.id); if (!q) return; if (p.name !== undefined) { if (p.name.trim()) q.name = p.name.trim(); else delete q.name; } if (p.ignore !== undefined) { if (p.ignore) q.ignore = true; else delete q.ignore; } }); },
  story: (b) => { const slug = must(); const was = read(slug, "story"); if (!was) return; const p = Body.story.parse(b); save(slug, "story", { ...was, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) }); if (p.song !== undefined) { const f = read(slug, "film"); if (f) save(slug, "film", { ...f, music: p.song ? { kind: "song", file: p.song, startBar: 0 } : { kind: "score", bpm: f.look === "gala" ? 100 : f.look === "letterboard" ? 90 : 118, key: 2, seed: 1 } }); } },
  note: async (b) => { const n = Body.note.parse(b); await update(must(), "desk", (d) => { d.notes.push({ id: newId(), ...n, by: "family", created: now(), done: false }); }); },
  unnote: async (b) => { const { id } = Body.id.parse(b); await update(must(), "desk", (d) => { d.notes = d.notes.filter((n) => n.id !== id); }); },
  answer: async (b) => { const a = Body.answer.parse(b); await update(must(), "desk", (d) => { const q = d.questions.find((x) => x.id === a.id); if (q) q.answer = a.answer; }); },
  handoff: async (b) => { const { text } = Body.message.parse(b); await update(must(), "desk", (d) => { if (text) d.messages.push({ id: newId(), from: "family", text, at: now() }); d.handoff.count++; d.handoff.at = now(); }); },
  film: (b) => { const slug = must(); const f = read(slug, "film"); if (!f) throw new Refused("Claude hasn't written the film yet."); const p = Body.film.parse(b); save(slug, "film", { ...f, ...(p.look ? { look: p.look } : {}), ...(p.format ? { format: p.format } : {}) }); },
  render: (b) => {
    const slug = must();
    if (rendering) throw new Refused("It's already rendering.");
    const o = Body.render.parse(b);
    const p = (rendering = box(["render", "--film", slug, ...(o.size === "4k" ? ["--4k"] : []), ...(o.phone ? ["--phone"] : [])]));
    changed();
    void (async () => { const err = p.stderr instanceof ReadableStream ? await new Response(p.stderr).text() : ""; const code = await p.exited; rendering = undefined; report(slug, code === 0 ? "" : "The movie file didn't finish. Press the button and Claude will find out why.", err); changed(); })();
  },
  reveal: (b) => { const slug = must(); const f = inFilm(slug, "cuts", basename(Body.file.parse(b).name)); if (!existsSync(f)) throw new Refused("That file has moved."); Bun.spawn(process.platform === "darwin" ? ["open", "-R", f] : ["xdg-open", dirname(f)], { stdout: "ignore", stderr: "ignore" }); },
};

const serveFile = async (req: Request, path: string): Promise<Response> => {
  const full = normalize(join(LIBRARY, decodeURIComponent(path)));
  if (!full.startsWith(join(LIBRARY, "films") + sep)) return new Response("no", { status: 403 });
  const file = Bun.file(full);
  if (!(await file.exists())) return new Response("not here", { status: 404 });
  const cache = /\/(photos|clips|thumbs|voice)\//.test(path) || /mix-/.test(path) ? "max-age=31536000, immutable" : "no-cache";
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  const size = file.size;
  if (!r) return new Response(file, { headers: { "accept-ranges": "bytes", "cache-control": cache } });
  const from = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
  const to = r[1] && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
  if (from > to || from >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(file.slice(from, to + 1), { status: 206, headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${size}`, "content-length": String(to - from + 1), "content-type": file.type, "cache-control": cache } });
};

/** Only this page may talk to this server: another website open in the same browser can't. */
const allowed = (req: Request): boolean => { const o = req.headers.get("origin"); return HOSTS.has(req.headers.get("host") ?? "") && (!o || HOSTS.has(o.replace(/^https?:\/\//, ""))); };
const guarded = (fn: (req: Request) => Promise<Response> | Response) => async (req: Request): Promise<Response> => {
  if (!allowed(req)) return new Response("This studio only answers its own page.", { status: 403 });
  try { return await fn(req); } catch (e) {
    const text = e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : e instanceof Error ? e.message : String(e);
    return Response.json({ error: text }, { status: e instanceof Refused || e instanceof z.ZodError ? 400 : 500 });
  }
};

/** Build the page into tmp/ and hand it out uncached: after an update, a refresh is always the new one. */
const PAGE = join(ROOT, "tmp", "studio");
const styles: BunPlugin = {
  name: "tailwind",
  setup: (b) => {
    b.onLoad({ filter: /ui\.css$/ }, async ({ path }) => {
      const base = dirname(path);
      const css = await compile(await Bun.file(path).text(), { base, onDependency: () => undefined });
      return { contents: css.build(new Scanner({ sources: [{ base, pattern: "**/*.tsx", negated: false }] }).scan()), loader: "css" };
    });
  },
};
const build = async (): Promise<void> => {
  rmSync(PAGE, { recursive: true, force: true });
  const r = await Bun.build({ entrypoints: [join(ROOT, "src/studio/index.html")], outdir: PAGE, plugins: [styles], minify: true, publicPath: "/page/", define: { "process.env.NODE_ENV": '"production"' } });
  if (!r.success) throw new AggregateError(r.logs, "The studio page didn't build");
};
const servePage = async (name: string): Promise<Response> => {
  const full = normalize(join(PAGE, name));
  const file = Bun.file(full);
  return full.startsWith(PAGE + sep) && (await file.exists()) ? new Response(file, { headers: { "cache-control": "no-store" } }) : new Response("not here", { status: 404 });
};

const listen = (port: number): void => {
  Bun.serve({
    port, hostname: "localhost", idleTimeout: 0, maxRequestBodySize: 64 * 1024 ** 3,
    routes: {
      "/": guarded(() => servePage("index.html")),
      "/page/*": guarded((req) => servePage(decodeURIComponent(new URL(req.url).pathname.slice(6)))),
      "/api/ping": guarded(() => new Response(`shoebox ${ROOT}`)),
      "/api/state": guarded(() => Response.json(state())),
      "/api/events": guarded(() => { let me: ReadableStreamDefaultController<string>; return new Response(new ReadableStream<string>({ start: (c) => { me = c; listeners.add(c); c.enqueue("data: hello\n\n"); }, cancel: () => { listeners.delete(me); } }), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } }); }),
      "/api/upload": { PUT: guarded(async (req) => {
        const u = new URL(req.url);
        const rel = normalize(u.searchParams.get("path") ?? "").replace(/^([/\\]|\.\.[/\\])+/, "");
        const dir = inbox(must(), u.searchParams.get("batch") ?? "x");
        const to = normalize(join(dir, rel));
        if (!rel || !to.startsWith(dir + sep)) throw new Refused("bad file name");
        mkdirSync(dirname(to), { recursive: true });
        await Bun.write(to, req);
        const t = Number(u.searchParams.get("modified")) / 1000;
        if (t > 0) utimesSync(to, t, t);
        return Response.json({ ok: true });
      }) },
      "/api/voice/:id": { PUT: guarded(async (req) => {
        const slug = must();
        const id = new URL(req.url).pathname.split("/").pop() ?? "";
        const raw = inFilm(slug, "work", `take-${newId()}`);
        await Bun.write(raw, req);
        try { return Response.json({ seconds: await saveTake(slug, id, raw) }); } finally { rmSync(raw, { force: true }); }
      }) },
      "/api/do/:what": { POST: guarded(async (req) => {
        const what = new URL(req.url).pathname.split("/").pop() ?? "";
        const fn = Object.hasOwn(actions, what) ? actions[what] : undefined;
        if (!fn) return Response.json({ error: `no ${what}` }, { status: 404 });
        await fn(await req.json());
        changed();
        return Response.json({ ok: true });
      }) },
      "/films/*": guarded((req) => serveFile(req, new URL(req.url).pathname)),
    },
  });
};
export const serve = async (): Promise<string> => {
  await build();
  let port: number | undefined;
  for (const p of PORTS) try { listen(p); port = p; break; } catch (e) { if (!/in use|EADDRINUSE/i.test(String(e))) throw e; }
  if (!port) throw new Error(`Ports ${PORTS.join(", ")} are all busy. Pick one: SHOEBOX_PORT=7900 ./box studio`);
  HOSTS = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  writeJson(portFile, { port, pid: process.pid });
  // Claude started or switched films in the terminal: the page goes with it
  watch(LIBRARY, (_, name) => { if (name === "current.json") changed(); });
  setInterval(() => { for (const l of listeners) try { l.enqueue(": still here\n\n"); } catch { listeners.delete(l); } }, 20000);
  const s = slugNow();
  if (s) { follow(s); remix(s); }
  return `http://localhost:${port}`;
};
