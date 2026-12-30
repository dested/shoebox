/**
 * Who's in each picture, worked out on this machine: OpenCV's YuNet finds the faces, SFace turns each into numbers, and
 * faces with close numbers are the same person. Nothing leaves the laptop.
 */
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { LIBRARY, inFilm, load, update, writeJson } from "../core/store";
import type { Face } from "../core/schema";
import { newId } from "../core/util";

const MODELS = {
  find: { file: "face_detection_yunet_2023mar.onnx", dir: "face_detection_yunet", sha: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4" },
  know: { file: "face_recognition_sface_2021dec.onnx", dir: "face_recognition_sface", sha: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79" },
} as const;
const modelPath = (k: keyof typeof MODELS): string => join(LIBRARY, "models", MODELS[k].file);

export const haveModels = (): boolean => existsSync(modelPath("find")) && existsSync(modelPath("know"));
export const getModels = async (): Promise<void> => {
  mkdirSync(join(LIBRARY, "models"), { recursive: true });
  await Promise.all((["find", "know"] as const).map(async (k) => {
    if (existsSync(modelPath(k))) return;
    const m = MODELS[k];
    const r = await fetch(`https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/${m.dir}/${m.file}`);
    if (!r.ok) throw new Error(`Couldn't download the face model (${r.status}). Everything but People works without it; try again later with: ./box setup`);
    const bytes = await r.bytes();
    const sha = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    if (sha !== m.sha) throw new Error(`The face model that arrived isn't the one Shoebox knows (${m.file}). Not using it.`);
    await Bun.write(`${modelPath(k)}.part`, bytes);
    renameSync(`${modelPath(k)}.part`, modelPath(k));
  }));
};

type Ort = typeof import("onnxruntime-node");
type Session = Awaited<ReturnType<Ort["InferenceSession"]["create"]>>;
let ready: Promise<{ ort: Ort; find: Session; know: Session }> | undefined;
const sessions = (): Promise<{ ort: Ort; find: Session; know: Session }> => {
  ready ??= (async () => {
    const ort = await import("onnxruntime-node");
    const opts = { logSeverityLevel: 3 as const, intraOpNumThreads: 2 };
    return { ort, find: await ort.InferenceSession.create(modelPath("find"), opts), know: await ort.InferenceSession.create(modelPath("know"), opts) };
  })();
  return ready;
};

type Hit = { x: number; y: number; w: number; h: number; score: number; pts: number[] };
const N = 640;
const overlap = (a: Hit, b: Hit): number => {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = x * y;
  return i / Math.min(a.w * a.h, b.w * b.h);
};

/** One 640 square, cut from (left, top) at `scale` of the picture. */
const detect = async (rgb: Uint8Array, W: number, H: number, scale: number, left: number, top: number): Promise<Hit[]> => {
  const { ort, find } = await sessions();
  const x = new Float32Array(3 * N * N);
  for (let r = 0; r < N; r++) {
    const sy = Math.floor(top + r / scale);
    if (sy >= H) break;
    for (let c = 0; c < N; c++) {
      const sx = Math.floor(left + c / scale);
      if (sx >= W) break;
      const i = (sy * W + sx) * 3;
      const o = r * N + c;
      x[o] = rgb[i + 2] ?? 0; // the model wants blue first
      x[o + N * N] = rgb[i + 1] ?? 0;
      x[o + 2 * N * N] = rgb[i] ?? 0;
    }
  }
  const out = await find.run({ [find.inputNames[0] ?? "input"]: new ort.Tensor("float32", x, [1, 3, N, N]) });
  const get = (k: string): Float32Array => { const d = out[k]?.data; if (!(d instanceof Float32Array)) throw new Error(`face model: no ${k}`); return d; };
  const hits: Hit[] = [];
  for (const s of [8, 16, 32]) {
    const cls = get(`cls_${s}`), obj = get(`obj_${s}`), box = get(`bbox_${s}`), kps = get(`kps_${s}`);
    const cols = N / s;
    for (let i = 0; i < cols * cols; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i] ?? 0)) * Math.min(1, Math.max(0, obj[i] ?? 0)));
      if (score < 0.75) continue;
      const c = i % cols;
      const r = Math.floor(i / cols);
      const cx = (c + (box[i * 4] ?? 0)) * s, cy = (r + (box[i * 4 + 1] ?? 0)) * s;
      const w = Math.exp(box[i * 4 + 2] ?? 0) * s, h = Math.exp(box[i * 4 + 3] ?? 0) * s;
      const pts = Array.from({ length: 10 }, (_, k) => ((kps[i * 10 + k] ?? 0) + (k % 2 ? r : c)) * s / scale + (k % 2 ? top : left));
      hits.push({ x: (cx - w / 2) / scale + left, y: (cy - h / 2) / scale + top, w: w / scale, h: h / scale, score, pts });
    }
  }
  return hits;
};

/** Where SFace expects the eyes, nose and mouth in a 112 square. */
const FACE = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];
const describe = async (rgb: Uint8Array, W: number, H: number, pts: readonly number[]): Promise<number[]> => {
  // least-squares turn, scale and shift from the picture's points to the model's
  let mx = 0, my = 0, ux = 0, uy = 0;
  for (let i = 0; i < 5; i++) { mx += (pts[i * 2] ?? 0) / 5; my += (pts[i * 2 + 1] ?? 0) / 5; ux += (FACE[i * 2] ?? 0) / 5; uy += (FACE[i * 2 + 1] ?? 0) / 5; }
  let a = 0, b = 0, d = 0;
  for (let i = 0; i < 5; i++) {
    const px = (pts[i * 2] ?? 0) - mx, py = (pts[i * 2 + 1] ?? 0) - my, qx = (FACE[i * 2] ?? 0) - ux, qy = (FACE[i * 2 + 1] ?? 0) - uy;
    a += px * qx + py * qy; b += px * qy - py * qx; d += px * px + py * py;
  }
  a /= d; b /= d;
  const k = a * a + b * b;
  const S = 112;
  const x = new Float32Array(3 * S * S);
  for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) {
    const dx = c - ux, dy = r - uy;
    const sx = (a * dx + b * dy) / k + mx, sy = (-b * dx + a * dy) / k + my;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    for (let ch = 0; ch < 3; ch++) {
      const at = (yy: number, xx: number): number => (xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : rgb[(yy * W + xx) * 3 + ch] ?? 0);
      x[ch * S * S + r * S + c] = (at(y0, x0) * (1 - fx) + at(y0, x0 + 1) * fx) * (1 - fy) + (at(y0 + 1, x0) * (1 - fx) + at(y0 + 1, x0 + 1) * fx) * fy;
    }
  }
  const { ort, know } = await sessions();
  const out = await know.run({ [know.inputNames[0] ?? "data"]: new ort.Tensor("float32", x, [1, 3, S, S]) });
  const v = out[know.outputNames[0] ?? "fc1"]?.data;
  if (!(v instanceof Float32Array)) throw new Error("face model: no description");
  const len = Math.hypot(...v);
  return Array.from(v, (n) => n / len);
};

export type Found = Face & { v?: number[] };
/** Faces in a picture file, as fractions of it, each with its description when it's big enough to recognise. */
export const facesIn = async (file: string): Promise<Found[]> => {
  const { data, info } = await sharp(file).resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const long = Math.max(W, H);
  const hits = await detect(data, W, H, N / long, 0, 0);
  // a second, closer look in overlapping squares, for the small faces in group photos
  const side = Math.min(W, H);
  const steps = Math.max(1, Math.ceil((long - side) / (side * 0.7)) + 1);
  if (side > 700) for (let i = 0; i < steps; i++) { const o = steps === 1 ? 0 : ((long - side) * i) / (steps - 1); hits.push(...(await detect(data, W, H, N / side, W > H ? o : 0, W > H ? 0 : o))); }
  const kept: Hit[] = [];
  for (const h of hits.sort((a, b) => b.score - a.score)) if (!kept.some((k) => overlap(k, h) > 0.4)) kept.push(h);
  const out: Found[] = [];
  for (const h of kept.slice(0, 40)) {
    const f: Found = { x: h.x / W, y: h.y / H, w: h.w / W, h: h.h / H, score: Math.round(h.score * 100) / 100 };
    if (Math.min(h.w, h.h) >= 34) f.v = await describe(data, W, H, h.pts);
    out.push(f);
  }
  return out;
};

// ---------------------------------------------------------------- people
export type FaceBook = Record<string, { box: Face; v: number[] }[]>;
const dot = (a: readonly number[], b: readonly number[]): number => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0); return s; };
const unit = (v: readonly number[]): number[] => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const SAME = 0.42;

export const bookPath = (slug: string): string => inFilm(slug, "work", "faces.json");
/** Group every face into people. Names and "not family" marks survive: a new group takes over the old one it matches. */
export const groupPeople = async (slug: string): Promise<number> => {
  const p = bookPath(slug);
  if (!existsSync(p)) return 0;
  const book = (await Bun.file(p).json()) as FaceBook;
  const all = Object.entries(book).flatMap(([media, fs]) => fs.map((f, i) => ({ media, i, v: f.v, q: f.box.score * Math.min(1, f.box.w * 8) }))).sort((a, b) => b.q - a.q);
  type G = { sum: number[]; faces: typeof all };
  let groups: G[] = [];
  for (const f of all) {
    let best: G | undefined;
    let s = SAME;
    for (const g of groups) { const d = dot(unit(g.sum), f.v); if (d > s) { s = d; best = g; } }
    if (best) { best.faces.push(f); best.sum = best.sum.map((x, i) => x + (f.v[i] ?? 0)); } else groups.push({ sum: [...f.v], faces: [f] });
  }
  for (let again = true; again; ) {
    again = false;
    outer: for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j];
      if (a && b && dot(unit(a.sum), unit(b.sum)) > 0.55) { a.faces.push(...b.faces); a.sum = a.sum.map((x, k) => x + (b.sum[k] ?? 0)); groups.splice(j, 1); again = true; break outer; }
    }
  }
  groups = groups.sort((a, b) => b.faces.length - a.faces.length);
  const old = load(slug, "people").people;
  const used = new Set<string>();
  const people = groups.map((g) => {
    const c = unit(g.sum);
    const was = old.filter((o) => !used.has(o.id)).map((o) => ({ o, d: dot(o.centroid, c) })).sort((a, b) => b.d - a.d)[0];
    const keep = was && was.d > 0.5 ? was.o : undefined;
    if (keep) used.add(keep.id);
    const cover = g.faces[0];
    return { id: keep?.id ?? newId(), ...(keep?.name ? { name: keep.name } : {}), ...(keep?.ignore ? { ignore: true } : {}), count: new Set(g.faces.map((f) => f.media)).size, cover: `${cover?.media ?? ""}:${cover?.i ?? 0}`, centroid: c.map((x) => Math.round(x * 1e4) / 1e4), faces: g.faces };
  });
  const who = new Map(people.flatMap((q) => q.faces.map((f) => [`${f.media}:${f.i}`, q.id] as const)));
  await update(slug, "people", (d) => { d.people = people.map(({ faces: _, ...q }) => q); });
  await update(slug, "media", (d) => {
    for (const m of d.items) {
      const known = book[m.id];
      if (!known) continue;
      for (const f of m.faces) { const i = known.findIndex((k) => k.box.x === f.x && k.box.y === f.y); const id = i >= 0 ? who.get(`${m.id}:${i}`) : undefined; if (id) f.person = id; }
    }
  });
  // a small square of each person, for the studio
  mkdirSync(inFilm(slug, "faces"), { recursive: true });
  const media = new Map(load(slug, "media").items.map((m) => [m.id, m]));
  await Promise.all(people.slice(0, 80).map(async (q) => {
    const [id, i] = q.cover.split(":");
    const m = media.get(id ?? "");
    const f = book[id ?? ""]?.[Number(i)]?.box;
    if (!m || !f) return;
    const src = inFilm(slug, m.kind === "clip" ? m.thumb : m.src);
    const { width = 1, height = 1 } = await sharp(src).metadata();
    const side = Math.min(width, height, Math.max(f.w * width, f.h * height) * 1.7);
    const left = Math.round(Math.max(0, Math.min(width - side, (f.x + f.w / 2) * width - side / 2)));
    const top = Math.round(Math.max(0, Math.min(height - side, (f.y + f.h / 2) * height - side / 2)));
    await sharp(src).extract({ left, top, width: Math.floor(side), height: Math.floor(side) }).resize(240, 240).jpeg({ quality: 84 }).toFile(inFilm(slug, "faces", `${q.id}.jpg`));
  }));
  return people.length;
};
export const saveBook = (slug: string, book: FaceBook): void => writeJson(bookPath(slug), book);
