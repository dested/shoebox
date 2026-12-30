/** ffmpeg and ffprobe, the copies Remotion ships: nothing for the family to install. */
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { z } from "zod";

const require = createRequire(import.meta.url);
const dir = ((): string => {
  const names = [`@remotion/compositor-${process.platform}-${process.arch}`, `@remotion/compositor-${process.platform}-${process.arch}-gnu`, `@remotion/compositor-${process.platform}-${process.arch}-musl`, `@remotion/compositor-${process.platform}-${process.arch}-msvc`];
  const base = createRequire(require.resolve("@remotion/renderer"));
  for (const n of names) for (const r of [require, base]) try { return dirname(r.resolve(`${n}/package.json`)); } catch { /* try the next */ }
  throw new Error(`Remotion has no ffmpeg for ${process.platform}-${process.arch}. Run: bun install`);
})();
const env = { ...process.env, LD_LIBRARY_PATH: dir, DYLD_LIBRARY_PATH: dir };

const run = async (tool: "ffmpeg" | "ffprobe", args: string[], input?: Uint8Array): Promise<{ out: Uint8Array; log: string }> => {
  const p = Bun.spawn([join(dir, tool), "-hide_banner", ...args], { cwd: process.cwd(), env, stdin: input ?? "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, log, code] = await Promise.all([new Response(p.stdout).bytes(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(`${tool} failed (${code}): ${log.trim().split("\n").slice(-4).join(" | ")}`);
  return { out, log };
};
export const ffmpeg = async (args: string[], input?: Uint8Array): Promise<string> => (await run("ffmpeg", ["-nostdin", "-y", ...args], input)).log;

const Stream = z.object({ codec_type: z.string().optional(), codec_name: z.string().optional(), width: z.number().optional(), height: z.number().optional(), pix_fmt: z.string().optional(), color_transfer: z.string().optional(), color_primaries: z.string().optional(), color_space: z.string().optional(), nb_frames: z.string().optional(), avg_frame_rate: z.string().optional(), duration: z.string().optional(), tags: z.record(z.string(), z.string()).optional(), side_data_list: z.array(z.record(z.string(), z.unknown())).optional() });
const Probe = z.object({ streams: z.array(Stream), format: z.object({ duration: z.string().optional(), tags: z.record(z.string(), z.string()).optional() }) });
export type Probed = { width: number; height: number; seconds: number; frames: number; codec: string; pix: string; transfer?: string | undefined; primaries?: string | undefined; matrix?: string | undefined; sound: boolean; tags: Record<string, string> };
export const probe = async (file: string): Promise<Probed> => {
  const { out } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file]);
  const j = Probe.parse(JSON.parse(new TextDecoder().decode(out)));
  const v = j.streams.find((s) => s.codec_type === "video");
  const turn = Number(v?.side_data_list?.find((d) => "rotation" in d)?.["rotation"] ?? v?.tags?.["rotate"] ?? 0);
  const flip = Math.abs(turn) % 180 === 90;
  return {
    width: (flip ? v?.height : v?.width) ?? 0, height: (flip ? v?.width : v?.height) ?? 0,
    seconds: Number(j.format.duration ?? v?.duration ?? 0), frames: Number(v?.nb_frames ?? 0), codec: v?.codec_name ?? "", pix: v?.pix_fmt ?? "",
    transfer: v?.color_transfer, primaries: v?.color_primaries, matrix: v?.color_space, sound: j.streams.some((s) => s.codec_type === "audio"), tags: { ...j.format.tags, ...v?.tags },
  };
};

/** Decode any sound to numbers between -1 and 1, interleaved. */
export const pcm = async (file: string, rate = 48000, channels = 2, from?: number, length?: number): Promise<Float32Array> => {
  const { out } = await run("ffmpeg", ["-nostdin", "-v", "error", ...(from ? ["-ss", String(from)] : []), ...(length ? ["-t", String(length)] : []), "-i", file, "-vn", "-ac", String(channels), "-ar", String(rate), "-c:a", "pcm_s16le", "-f", "wav", "-"]);
  // Remotion's ffmpeg writes no headerless sound, so step over the WAV header to its data
  const v = new DataView(out.buffer, out.byteOffset, out.byteLength);
  let at = 12;
  while (at + 8 <= out.byteLength && String.fromCharCode(...out.subarray(at, at + 4)) !== "data") at += 8 + v.getUint32(at + 4, true);
  at += 8;
  const x = new Int16Array(out.buffer.slice(out.byteOffset + at, out.byteOffset + at + ((out.byteLength - at) & ~1)));
  return Float32Array.from(x, (n) => n / 32768);
};
/** Small grey frames of a clip, for finding its best moments. */
export const greyFrames = async (file: string, fps: number, w: number, h: number): Promise<Uint8Array> => (await run("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-an", "-r", String(fps), "-vf", `scale=${w}:${h},format=gray`, "-c:v", "rawvideo", "-f", "image2pipe", "-"])).out;

const Loud = z.object({ input_i: z.string(), input_tp: z.string(), input_lra: z.string() });
/** Loudness of a finished sound, measured the way broadcasters do. */
export const loudness = async (file: string): Promise<{ lufs: number; peak: number; range: number }> => {
  const { log } = await run("ffmpeg", ["-nostdin", "-nostats", "-i", file, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const m = Loud.parse(JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1)));
  return { lufs: Number(m.input_i), peak: Number(m.input_tp), range: Number(m.input_lra) };
};
