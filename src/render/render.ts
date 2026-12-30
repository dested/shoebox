/**
 * Film to file. Each scene is drawn on its own and kept: after a note, only the scenes that changed are drawn again.
 * Then one careful encode joins them to the finished soundtrack, and the result is measured before anyone is told it's done.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { join, relative } from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, openBrowser, renderMedia, renderStill, selectComposition, type HeadlessBrowser } from "@remotion/renderer";
import type { VideoConfig } from "remotion/no-react";
import type { Mixed } from "../audio/mix";
import { FPS, picsOf, sizeOf, type Film } from "../core/schema";
import { inFilm, LIBRARY, load, ROOT, update } from "../core/store";
import { ffmpeg, greyFrames, loudness, probe } from "../intake/ff";
import { tile } from "../intake/sheets";
import { timing } from "../film/timing";

const filesUnder = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)])).sort();
/** Changes when anything that draws changes. */
const codeHash = (): string => {
  const h = new Bun.CryptoHasher("sha256");
  for (const f of [...filesUnder(join(ROOT, "src/film")), ...filesUnder(join(ROOT, "src/core")), join(ROOT, "bun.lock")]) { h.update(relative(ROOT, f)); h.update(readFileSync(f)); }
  return h.digest("hex").slice(0, 12);
};

/** The film's code, packed once and kept until it changes. library/ is linked in, not copied. */
const packed = async (): Promise<string> => {
  const hash = codeHash();
  const dir = join(ROOT, "tmp", `bundle-${hash}`);
  if (existsSync(join(dir, "index.html"))) return dir;
  mkdirSync(join(ROOT, "tmp"), { recursive: true });
  for (const d of readdirSync(join(ROOT, "tmp"))) if (d.startsWith("bundle-")) rmSync(join(ROOT, "tmp", d), { recursive: true, force: true });
  await bundle({ entryPoint: join(ROOT, "src/film/index.ts"), outDir: dir, publicDir: LIBRARY, symlinkPublicDir: true, onProgress: () => undefined });
  return dir;
};

const chrome = { gl: process.platform === "darwin" ? ("angle" as const) : ("swangle" as const) };
export const prepare = async (): Promise<void> => { await ensureBrowser({ logLevel: "error" }); };

/** macOS stops handing frames to the browser when the screen sleeps, which would leave a film half drawn. Ends with this process. */
let awake = false;
const stayAwake = (): void => {
  if (awake || process.platform !== "darwin") return;
  awake = true;
  Bun.spawn(["/usr/bin/caffeinate", "-dimsu", "-w", String(process.pid)], { stdio: ["ignore", "ignore", "ignore"] }).unref();
};

type Open = { serveUrl: string; browser: HeadlessBrowser; composition: VideoConfig; inputProps: { slug: string } };
/** The film, open in a browser nobody sees, for as long as `use` takes. */
const withFilm = async <T>(slug: string, use: (o: Open) => Promise<T>): Promise<T> => {
  stayAwake();
  await prepare();
  const serveUrl = await packed();
  const browser = await openBrowser("chrome", { chromiumOptions: chrome, logLevel: "error" });
  try {
    const inputProps = { slug };
    const composition = await selectComposition({ serveUrl, id: "Film", inputProps, puppeteerInstance: browser, chromiumOptions: chrome, logLevel: "error" }).catch((e: unknown) => {
      if (process.platform === "darwin" && e instanceof Error && e.message.includes("Waiting for root component"))
        throw new Error("This Mac isn't drawing frames. Its screen is asleep or locked, or this was started over SSH. Wake the screen, unlock it, run it from an app on the desktop and try again.");
      throw e;
    });
    return await use({ serveUrl, browser, composition, inputProps });
  } finally { await browser.close({ silent: true }); }
};

/** Pictures of the film at given frames, at half size unless asked. */
export const stills = async (slug: string, frames: readonly number[], dir: string, scale = 0.5): Promise<string[]> => {
  mkdirSync(dir, { recursive: true });
  return withFilm(slug, async ({ serveUrl, browser, composition, inputProps }) => {
    const out: string[] = [];
    const todo = [...frames];
    await Promise.all(Array.from({ length: Math.max(3, Math.min(10, Math.floor(availableParallelism() / 2))) }, async () => {
      for (let f = todo.shift(); f !== undefined; f = todo.shift()) {
        const frame = Math.max(0, Math.min(composition.durationInFrames - 1, f));
        const output = join(dir, `frame-${String(frame).padStart(5, "0")}.jpg`);
        await renderStill({ serveUrl, composition, inputProps, frame, output, scale, imageFormat: "jpeg", jpegQuality: 90, puppeteerInstance: browser, chromiumOptions: chrome, logLevel: "error", timeoutInMilliseconds: 60000 });
        out.push(output);
      }
    }));
    return out.sort();
  });
};

const clock = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
/** The film on one page: the moments worth checking in every scene, or in the scenes asked for. */
export const filmSheet = async (slug: string, film: Film, m: Mixed, only: readonly string[]): Promise<string[]> => {
  const picks = m.placed.filter((p) => !only.length || only.includes(p.scene.id)).flatMap((p) => {
    const t = timing(p.scene);
    const at = (b: number): number => p.beatFrames[Math.min(p.scene.beats, Math.round(b))] ?? 0;
    const dur = p.to - p.from;
    const set = new Set<number>();
    if (p.scene.type === "opener") set.add(at(0) + 6);
    const early = t.pics.length > 1 && p.scene.type !== "wall" ? at(t.pics[Math.floor(t.pics.length / 2)] ?? 0) + 8 : undefined;
    if (early !== undefined) set.add(early);
    if (t.hit) set.add(Math.min(dur - 3, at(t.hit) + 40)); // long enough for the words to have finished arriving
    set.add(p.index === m.placed.length - 1 ? Math.round(dur * 0.7) : dur - 3);
    if (only.length) for (let i = 1; i < 8; i++) set.add(Math.round((dur * i) / 8));
    // nobody but its author knows where a custom scene's moments are
    else if (p.scene.type === "custom") for (const q of [0.2, 0.45, 0.7]) set.add(Math.round(dur * q));
    return [...set].filter((f) => f >= 0 && f < dur).sort((a, b) => a - b).map((f) => ({ frame: p.from + f, label: `${p.scene.id}  ${clock((p.from + f) / FPS)}` }));
  });
  const dir = inFilm(slug, "work", "stills");
  rmSync(dir, { recursive: true, force: true });
  await stills(slug, picks.map((p) => p.frame), dir, only.length ? 0.5 : 0.35);
  const wide = film.format === "wide";
  const per = wide ? (only.length ? 6 : 15) : 12;
  const out: string[] = [];
  mkdirSync(inFilm(slug, "work", "look"), { recursive: true });
  for (const f of readdirSync(inFilm(slug, "work", "look"))) if (f.startsWith("film-")) rmSync(inFilm(slug, "work", "look", f));
  for (let i = 0; i * per < picks.length; i++) {
    const part = picks.slice(i * per, (i + 1) * per);
    const cols = wide ? (only.length ? 2 : 3) : 6;
    const w = Math.floor(1560 / cols) - 6;
    out.push(await tile(part.map((p) => ({ file: join(dir, `frame-${String(p.frame).padStart(5, "0")}.jpg`), label: p.label })), inFilm(slug, "work", "look", `film-${String(i + 1).padStart(2, "0")}.jpg`), cols, w, Math.round(wide ? (w * 9) / 16 : (w * 16) / 9)));
  }
  return out;
};

export type RenderOptions = { size: "hd" | "4k"; name?: string | undefined; fresh?: boolean; onStep?: (label: string, done: number, total: number) => void };
export type Cut = { file: string; share: string; seconds: number; drawn: number; kept: number; report: Verdict };
export const render = async (slug: string, film: Film, m: Mixed, o: RenderOptions): Promise<Cut> => {
  const step = o.onStep ?? (() => undefined);
  step("Packing the film", 0, 1);
  const media = new Map(load(slug, "media").items.map((x) => [x.id, x]));
  const scale = o.size === "4k" ? 2 : 1;
  const dir = inFilm(slug, "work", "scenes");
  mkdirSync(dir, { recursive: true });
  const code = codeHash();
  const parts = m.placed.map((p) => {
    const before = m.placed[p.index - 1];
    const uses = [p.scene, ...(before ? [before.scene] : [])].flatMap((s) => (s.type === "wall" && !s.pics.length ? [...media.values()].filter((x) => !x.out && !x.burstOf) : picsOf(s).map((x) => media.get(x.id)))).map((x) => (x ? [x.id, x.src, x.width, x.height, x.faces.length, x.star, x.moments?.[0]?.at] : null));
    const { why: _, voice: _v, energy: _e, sound: _s, ...look } = p.scene;
    const prior = before ? { ...before.scene, why: undefined, voice: undefined, energy: undefined, sound: undefined } : undefined;
    const key = Bun.hash(JSON.stringify([code, film.look, film.confetti, film.format, scale, look, prior, p.beatFrames, before?.beatFrames, p.index === 0 || p.from < 8, p.index === m.placed.length - 1, uses])).toString(36);
    return { p, file: join(dir, `${p.scene.id}-${key}.mp4`), frames: p.to - p.from };
  });
  const todo = parts.filter((x) => o.fresh || !existsSync(x.file));
  const total = todo.reduce((a, x) => a + x.frames, 0);
  // a browser tab a core, up to what memory allows; 4K tabs are four times the size
  const tabs = Math.max(1, Math.min(Math.floor(availableParallelism() * 0.6), Math.floor(totalmem() / 1024 ** 3 / (scale === 2 ? 3 : 1.5)), 10));
  let done = 0;
  if (todo.length) {
    await withFilm(slug, async ({ serveUrl, browser, composition, inputProps }) => {
      for (const x of todo) {
        const part = `${x.file}.part.mp4`;
        const go = (): Promise<unknown> => renderMedia({
          serveUrl, composition, inputProps, puppeteerInstance: browser, chromiumOptions: chrome, codec: "h264", muted: true, crf: 11, x264Preset: "veryfast", pixelFormat: "yuv420p", colorSpace: "bt709", imageFormat: "jpeg", jpegQuality: 96,
          frameRange: [x.p.from, x.p.to - 1], scale, concurrency: tabs, outputLocation: part, overwrite: true, timeoutInMilliseconds: 90000, logLevel: "error", onProgress: (q) => step(`Drawing ${x.p.scene.id}`, done + q.renderedFrames, total),
        });
        // one more try: a tab can lose a race for memory, the same frame drawn again comes out the same
        await go().catch(() => go());
        renameSync(part, x.file);
        done += x.frames;
      }
    });
  }
  // tidy up scenes no version of this film uses any more, a day on
  const live = new Set(parts.map((x) => x.file));
  for (const f of readdirSync(dir)) { const full = join(dir, f); if (!live.has(full) && Date.now() - statSync(full).mtimeMs > 864e5) rmSync(full); }

  step("Joining picture and sound", 0, 1);
  const cuts = inFilm(slug, "cuts");
  mkdirSync(cuts, { recursive: true });
  const base = `${o.name ?? slug}${film.format === "tall" ? "-phone" : ""}${scale === 2 ? "-4k" : ""}`;
  const v = 1 + Math.max(0, ...readdirSync(cuts).map((f) => Number(new RegExp(`^${base}-v(\\d+)\\.mp4$`).exec(f)?.[1] ?? 0)));
  const file = join(cuts, `${base}-v${v}.mp4`);
  const list = join(dir, "list.txt");
  writeFileSync(list, parts.map((x) => `file '${x.file.replaceAll("'", "'\\''")}'\n`).join(""));
  const tags = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0"];
  // capped so a TV on Wi-Fi never stalls on it
  const rate = scale === 2 ? ["-maxrate", "50M", "-bufsize", "80M"] : ["-maxrate", "20M", "-bufsize", "32M"];
  await ffmpeg(["-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", inFilm(slug, m.music.file ?? "work/mix.wav"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "16", ...rate, "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS), ...tags, "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", file]);
  step("Making a copy small enough to text", 0, 1);
  const { W, H } = sizeOf(film.format);
  const seconds = parts.reduce((a, x) => a + x.frames, 0) / FPS;
  // messaging apps start refusing around 100 MB
  const kbps = Math.min(5000, Math.floor((90 * 8000) / seconds) - 160);
  const share = file.replace(/\.mp4$/, "-to-text.mp4");
  await ffmpeg(["-v", "error", "-i", file, "-vf", `scale=${W === 1920 ? "1280:720" : "720:1280"}:flags=lanczos`, "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-maxrate", `${kbps}k`, "-bufsize", `${kbps * 2}k`, "-pix_fmt", "yuv420p", ...tags, "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", share]);
  step("Checking it", 0, 1);
  const report = await verify(file, { frames: Math.round(seconds * FPS), W: W * scale, H: H * scale });
  return { file, share, seconds, drawn: todo.length, kept: parts.length - todo.length, report };
};

export type Verdict = { ok: boolean; lines: string[] };
/** Measure a finished film: the right length, size and colour, sound at the right level, nothing black or stuck. */
export const verify = async (file: string, want?: { frames: number; W: number; H: number }): Promise<Verdict> => {
  const p = await probe(file);
  const lines: string[] = [];
  let ok = true;
  const say = (good: boolean, text: string): void => { ok &&= good; lines.push(`${good ? "ok  " : "BAD "} ${text}`); };
  say(!want || (p.width === want.W && p.height === want.H), `${p.width}x${p.height}`);
  say(!want || p.frames === want.frames, `${p.frames} frames, ${clock(p.seconds)}${want && p.frames !== want.frames ? ` (expected ${want.frames})` : ""}`);
  say(p.codec === "h264" && p.pix === "yuv420p", `${p.codec} ${p.pix}: plays on a Mac, a phone and a TV`);
  say(p.transfer === "bt709" && p.primaries === "bt709" && p.matrix === "bt709", `colour ${p.primaries}/${p.transfer}/${p.matrix}`);
  say(p.sound, p.sound ? "has sound" : "no sound");
  if (p.sound) { const l = await loudness(file); say(Math.abs(l.lufs + 14) < 1.2 && l.peak < -0.4, `loudness ${l.lufs.toFixed(1)} LUFS, peak ${l.peak.toFixed(1)} dB`); }
  const w = 64, h = 36, fps = 4;
  const f = await greyFrames(file, fps, w, h);
  const n = Math.floor(f.length / (w * h));
  let black = 0, stuck = 0, run = 0;
  const bad: string[] = [];
  for (let i = 0; i < n; i++) {
    let s = 0, d = 0;
    for (let k = 0; k < w * h; k++) { const v = f[i * w * h + k] ?? 0; s += v; d += i ? Math.abs(v - (f[(i - 1) * w * h + k] ?? 0)) : 99; }
    const inside = i > 2 && i < n - 6;
    if (inside && s / (w * h) < 18) { black++; if (black === 1) bad.push(`black at ${clock(i / fps)}`); }
    run = d / (w * h) < 0.02 ? run + 1 : 0;
    if (inside && run === 4 * fps) { stuck++; bad.push(`nothing moves from ${clock((i - run) / fps)}`); }
  }
  say(!black && !stuck, bad.length ? bad.slice(0, 5).join("; ") : "no black or stuck stretches");
  return { ok, lines };
};

/** Let the studio watch a long job. */
export const tellStudio = (slug: string): ((label: string, done: number, total: number) => void) => {
  let last = 0;
  return (label, done, total) => {
    if (Date.now() - last < 500) return;
    last = Date.now();
    void update(slug, "desk", (d) => { d.progress = { label, done, total, at: new Date().toISOString() }; });
  };
};
export const quiet = (slug: string): Promise<void> => update(slug, "desk", (d) => { d.progress = null; });
