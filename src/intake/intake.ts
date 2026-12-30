/** Photos and clips come in; clean, dated, sized, film-ready copies come out. The originals are never touched. */
import { copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import exifr from "exifr";
import sharp, { type Sharp } from "sharp";
import type { Media } from "../core/schema";
import { folder, inFilm, load, update } from "../core/store";
import { bookPath, facesIn, groupPeople, haveModels, saveBook, type FaceBook } from "./faces";
import { ffmpeg, greyFrames, pcm, probe } from "./ff";

export const PHOTO = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".avif", ".tif", ".tiff"]);
export const CLIP = new Set([".mov", ".mp4", ".m4v", ".webm", ".mkv", ".avi"]);
export const SONG = new Set([".mp3", ".m4a", ".wav", ".aac", ".flac", ".aif", ".aiff"]);
const extOf = (f: string): string => extname(f).toLowerCase();

export type AddResult = { added: string[]; same: number; songs: string[]; skipped: { name: string; why: string }[] };

/** Every file under the paths given; folders are opened, hidden files left alone. */
export const walk = (paths: readonly string[]): string[] => paths.flatMap((p) => (statSync(p).isDirectory() ? walk(readdirSync(p).filter((n) => !n.startsWith(".")).map((n) => join(p, n))) : [p]));

const exifDate = (d: Date): string => { const z = (n: number): string => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
/** IMG_20260704_153012, PXL_20260704_..., 2026-07-04 15.30.12, "Photo Jul 4 2026". */
const dateInName = (name: string): string | undefined => {
  const m = /(20[0-3]\d)[-_.]?(0[1-9]|1[0-2])[-_.]?([0-2]\d|3[01])(?:[-_ T.at]*([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)?)?/.exec(name);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "12"}:${m[5] ?? "00"}:${m[6] ?? "00"}` : undefined;
};

/** iPhone photos (HEIC) become JPEG: macOS does it itself; anywhere else a bundled decoder does. */
const openPhoto = async (file: string, tmp: string): Promise<Sharp> => {
  const ext = extOf(file);
  if (ext !== ".heic" && ext !== ".heif") return sharp(file, { failOn: "none" });
  if (process.platform === "darwin") {
    const out = join(tmp, `${Bun.hash(file).toString(36)}.jpg`);
    const p = Bun.spawn(["/usr/bin/sips", "-s", "format", "jpeg", "-s", "formatOptions", "96", file, "--out", out], { stdout: "ignore", stderr: "pipe" });
    if ((await p.exited) === 0 && existsSync(out)) return sharp(out, { failOn: "none" });
  }
  const { default: decode } = await import("heic-decode");
  const d = await decode({ buffer: await Bun.file(file).bytes() });
  return sharp(Buffer.from(d.data.buffer), { raw: { width: d.width, height: d.height, channels: 4 } }).flatten({ background: "#000" });
};

const grey = async (file: string, w: number, h: number, fit: "fill" | "inside" = "fill"): Promise<{ d: Buffer; w: number; h: number }> => {
  const { data, info } = await sharp(file).greyscale().resize(w, h, { fit }).raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height };
};
/** Variance of the Laplacian: how much fine edge there is. */
const sharpness = (d: Uint8Array, w: number, h: number, off = 0): number => {
  let s = 0, q = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = off + y * w + x;
    const v = 4 * (d[i] ?? 0) - (d[i - 1] ?? 0) - (d[i + 1] ?? 0) - (d[i - w] ?? 0) - (d[i + w] ?? 0);
    s += v; q += v * v; n++;
  }
  return q / n - (s / n) ** 2;
};
const dhash = async (file: string): Promise<string> => {
  const { d } = await grey(file, 9, 8);
  let h = "";
  for (let y = 0; y < 8; y++) { let b = 0; for (let x = 0; x < 8; x++) b = (b << 1) | ((d[y * 9 + x] ?? 0) < (d[y * 9 + x + 1] ?? 0) ? 1 : 0); h += b.toString(16).padStart(2, "0"); }
  return h;
};
const apart = (a: string, b: string): number => { let n = 0; for (let i = 0; i < 16; i += 2) { let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16); while (x) { n += x & 1; x >>= 1; } } return n; };

const LONG = 2560;
const photo = async (slug: string, id: string, file: string, tmp: string): Promise<Media> => {
  const src = `photos/${id}.jpg`, thumb = `thumbs/${id}.jpg`;
  const meta = await exifr.parse(file, { tiff: true, exif: true, gps: true, pick: ["DateTimeOriginal", "CreateDate", "Make", "Model", "GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef", "latitude", "longitude"] }).catch(() => undefined) as { DateTimeOriginal?: unknown; CreateDate?: unknown; Make?: unknown; latitude?: unknown; longitude?: unknown } | undefined;
  const img = await openPhoto(file, tmp);
  const info = await img.rotate().resize(LONG, LONG, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#000" }).toColourspace("srgb").jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(inFilm(slug, src));
  await sharp(inFilm(slug, src)).resize(640, 640, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(inFilm(slug, thumb));
  const g = await grey(inFilm(slug, src), 640, 640, "inside");
  const cam = meta?.DateTimeOriginal instanceof Date ? meta.DateTimeOriginal : meta?.CreateDate instanceof Date ? meta.CreateDate : undefined;
  const named = dateInName(basename(file));
  const r = Math.max(info.width, info.height) / Math.min(info.width, info.height);
  return {
    id, kind: "photo", name: basename(file), src, thumb, width: info.width, height: info.height,
    ...(cam && !Number.isNaN(cam.getTime()) ? { takenAt: exifDate(cam), dateFrom: "camera" as const } : named ? { takenAt: named, dateFrom: "filename" as const } : { takenAt: exifDate(statSync(file).mtime), dateFrom: "file" as const }),
    ...(typeof meta?.latitude === "number" && typeof meta.longitude === "number" && Number.isFinite(meta.latitude) && (meta.latitude !== 0 || meta.longitude !== 0) ? { lat: meta.latitude, lon: meta.longitude } : {}),
    sharp: Math.round(sharpness(g.d, g.w, g.h)), faces: [], hash: await dhash(inFilm(slug, src)),
    ...(/screen ?shot|screen recording/i.test(file) || (extOf(file) === ".png" && !meta?.Make && r > 1.7 && r < 2.3 && info.height > info.width) ? { screenshot: true } : {}),
    addedAt: new Date().toISOString(),
  };
};

const clip = async (slug: string, id: string, file: string): Promise<Media> => {
  const src = `clips/${id}.mp4`, thumb = `thumbs/${id}.jpg`;
  const p = await probe(file);
  if (!p.width || !p.seconds) throw new Error("no picture in it");
  // iPhones film in HDR. HLG shown as it is is the phone's own ordinary picture, so only the matrix changes; tone-mapping
  // it turns faces pink. PQ (other cameras) does need the map. Either way the file must SAY it's ordinary (bt709), or the
  // browser maps it a second time: orange faces, crushed shadows.
  const size = `scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))':flags=lanczos`;
  const vf = p.transfer === "smpte2084"
    ? `zscale=tin=smpte2084:min=2020_ncl:pin=2020:rin=limited:t=linear:npl=100,format=gbrpf32le,zscale=p=709,tonemap=tonemap=hable:desat=2,zscale=t=709:m=709:r=limited,format=yuv420p,${size}`
    : `${size}${p.matrix?.startsWith("bt2020") ? ":in_color_matrix=bt2020:out_color_matrix=bt709" : ""}:out_range=tv,format=yuv420p`;
  await ffmpeg(["-v", "error", "-i", file, "-map", "0:v:0", ...(p.sound ? ["-map", "0:a:0", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"] : []), "-vf", vf, "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-g", "30", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0", "-movflags", "+faststart", inFilm(slug, src)]);
  const o = await probe(inFilm(slug, src));
  const moments = await momentsIn(inFilm(slug, src), o.width, o.height, o.seconds, p.sound);
  const at = Math.min((moments[0]?.at ?? 0) + 0.5, Math.max(0, o.seconds - 0.1));
  await ffmpeg(["-v", "error", "-ss", at.toFixed(2), "-i", inFilm(slug, src), "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", inFilm(slug, thumb)]);
  const g = await grey(inFilm(slug, thumb), 640, 640, "inside");
  const when = p.tags["com.apple.quicktime.creationdate"] ?? p.tags["creation_time"];
  const named = dateInName(basename(file));
  const gps = /^([+-][\d.]+)([+-][\d.]+)/.exec(p.tags["com.apple.quicktime.location.ISO6709"] ?? p.tags["location"] ?? "");
  // Apple's date carries its own time zone: the wall clock where it was filmed is what matters
  const local = when && /[+-]\d\d:?\d\d$/.test(when) ? when.slice(0, 19) : when ? exifDate(new Date(when)) : undefined;
  return {
    id, kind: "clip", name: basename(file), src, thumb, width: o.width, height: o.height, seconds: Math.round(o.seconds * 100) / 100, hasSound: p.sound, moments,
    ...(local ? { takenAt: local, dateFrom: "camera" as const } : named ? { takenAt: named, dateFrom: "filename" as const } : { takenAt: exifDate(statSync(file).mtime), dateFrom: "file" as const }),
    ...(gps ? { lat: Number(gps[1]), lon: Number(gps[2]) } : {}),
    sharp: Math.round(sharpness(g.d, g.w, g.h)), faces: [], hash: await dhash(inFilm(slug, thumb)), addedAt: new Date().toISOString(),
  };
};

/** The three best places to start a clip: sharp, something moving, somebody loud. */
const momentsIn = async (file: string, W: number, H: number, len: number, sound: boolean): Promise<{ at: number; score: number; loud: number }[]> => {
  const w = W > H ? 160 : 90, h = W > H ? 90 : 160, fps = 4;
  const f = await greyFrames(file, fps, w, h);
  const n = Math.floor(f.length / (w * h));
  const crisp = Array.from({ length: n }, (_, i) => sharpness(f, w, h, i * w * h));
  const moves = Array.from({ length: n }, (_, i) => { if (!i) return 0; let d = 0; for (let k = 0; k < w * h; k++) d += Math.abs((f[i * w * h + k] ?? 0) - (f[(i - 1) * w * h + k] ?? 0)); return d / (w * h); });
  const a = sound ? await pcm(file, 8000, 1) : new Float32Array();
  const loud = Array.from({ length: n }, (_, i) => { const from = Math.floor((i / fps) * 8000); let s = 0; const m = Math.min(a.length, from + 2000); for (let k = from; k < m; k++) s += (a[k] ?? 0) ** 2; return Math.sqrt(s / 2000); });
  const top = (x: readonly number[]): number => Math.max(1e-6, ...x);
  const mc = top(crisp), ml = top(loud);
  const span = Math.min(3, len * 0.6);
  const out: { at: number; score: number; loud: number }[] = [];
  const c: typeof out = [];
  for (let i = len > 2 ? 1 : 0; i / fps + span <= len; i++) {
    const k = Math.max(1, Math.round(span * fps));
    let s = 0, l = 0;
    for (let j = i; j < i + k && j < n; j++) { const mv = moves[j] ?? 0; s += 0.55 * ((crisp[j] ?? 0) / mc) + 0.3 * ((loud[j] ?? 0) / ml) + 0.15 * (mv > 1.2 && mv < 14 ? 1 : 0); l += loud[j] ?? 0; }
    c.push({ at: Math.round((i / fps) * 100) / 100, score: Math.round((s / k) * 100) / 100, loud: Math.round((l / k) * 1000) / 1000 });
  }
  for (const m of c.sort((x, y) => y.score - x.score)) if (out.length < 3 && !out.some((o) => Math.abs(o.at - m.at) < span)) out.push(m);
  return out.length ? out : [{ at: 0, score: 0, loud: 0 }];
};

/** Three shots of the same second are one picture: keep the best, tie the others to it. */
export const groupBursts = (items: Media[]): void => {
  const photos = items.filter((m) => m.kind === "photo").sort((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? ""));
  for (const m of photos) delete m.burstOf;
  const good = (m: Media): number => (m.star ? 1e6 : 0) + (m.wow ?? 0) * 1e4 + m.faces.length * 60 + Math.min(900, m.sharp);
  for (let i = 0; i < photos.length; i++) {
    const a = photos[i];
    if (!a || a.burstOf) continue;
    const set = [a];
    for (let j = i + 1; j < photos.length && j < i + 25; j++) {
      const b = photos[j];
      if (!b || b.burstOf) continue;
      const gap = Math.abs(Date.parse(b.takenAt ?? "") - Date.parse(a.takenAt ?? "")) / 1000;
      const d = apart(a.hash, b.hash);
      if ((gap <= 90 && d <= 10) || d <= 2) set.push(b);
    }
    if (set.length < 2) continue;
    const best = set.reduce((x, y) => (good(y) > good(x) ? y : x));
    for (const m of set) if (m !== best && !m.star) m.burstOf = best.id;
  }
};

const pool = async <T,>(items: readonly T[], n: number, fn: (t: T) => Promise<void>): Promise<void> => { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const t = items[i++]; if (t !== undefined) await fn(t); } })); };

export const add = async (slug: string, paths: readonly string[], onStep: (done: number, total: number, name: string) => void = () => undefined): Promise<AddResult> => {
  for (const d of ["photos", "clips", "thumbs", "songs", "work"]) mkdirSync(inFilm(slug, d), { recursive: true });
  const files = walk(paths);
  const res: AddResult = { added: [], same: 0, songs: [], skipped: [] };
  // a Live Photo is a picture and a short film of the same moment: the picture is the one they meant
  const stills = new Set(files.filter((f) => PHOTO.has(extOf(f))).map((f) => f.slice(0, -extOf(f).length).toLowerCase()));
  const known = new Set(load(slug, "media").items.map((m) => m.id));
  const tmp = mkdtempSync(join(tmpdir(), "shoebox-"));
  let done = 0;
  const one = async (file: string): Promise<void> => {
    const name = basename(file);
    const ext = extOf(file);
    try {
      if (SONG.has(ext)) { copyFileSync(file, inFilm(slug, "songs", name)); res.songs.push(name); return; }
      if (!PHOTO.has(ext) && !CLIP.has(ext)) { if (ext !== ".aae") res.skipped.push({ name, why: "not a photo, a video or a song" }); return; }
      if (ext === ".mov" && stills.has(file.slice(0, -4).toLowerCase())) { if ((await probe(file)).seconds < 4) return; }
      const h = new Bun.CryptoHasher("sha256");
      for await (const c of createReadStream(file)) h.update(c as Buffer);
      const id = (CLIP.has(ext) ? "v" : "p") + h.digest("hex").slice(0, 7);
      if (known.has(id)) { res.same++; return; }
      known.add(id);
      const m = CLIP.has(ext) ? await clip(slug, id, file) : await photo(slug, id, file, tmp);
      if (haveModels()) {
        const faces = await facesIn(inFilm(slug, m.kind === "clip" ? m.thumb : m.src)).catch(() => []);
        m.faces = faces.map(({ v: _, ...f }) => f);
        const seen = faces.flatMap((f) => { const { v, ...box } = f; return v ? [{ box, v }] : []; });
        if (seen.length) book[m.id] = seen;
      }
      await update(slug, "media", (d) => { d.items.push(m); });
      res.added.push(id);
    } catch (e) {
      res.skipped.push({ name, why: e instanceof Error ? e.message.slice(0, 160) : String(e) });
    } finally { onStep(++done, files.length, name); }
  };
  const book: FaceBook = existsSync(bookPath(slug)) ? ((await Bun.file(bookPath(slug)).json()) as FaceBook) : {};
  const cores = Math.max(2, Math.min(8, cpus().length - 2));
  await pool(files.filter((f) => !CLIP.has(extOf(f))), cores, one);
  await pool(files.filter((f) => CLIP.has(extOf(f))), 2, one);
  rmSync(tmp, { recursive: true, force: true });
  if (res.added.length) {
    saveBook(slug, book);
    await update(slug, "media", (d) => { d.items.sort((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? "") || a.id.localeCompare(b.id)); groupBursts(d.items); });
    await groupPeople(slug);
  }
  return res;
};
export { folder };
