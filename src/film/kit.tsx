/**
 * What every scene is built from. A scene decides what is on screen, where and on which beat; the look (looks/) decides
 * what words, pictures and backgrounds are made of. Custom scenes import from here too.
 */
import React, { createContext, useContext, useMemo } from "react";
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, type EasingFunction } from "remotion";
import type { Box, Tile } from "../core/layout";
import { FPS, type Film, type Media, type Pic, type Scene } from "../core/schema";
import { seedOf } from "../core/util";
import { fit, type Fitted, type Type } from "./fit";

export type { Box, Tile } from "../core/layout";
export { canFill, contain, fills, spread, wall } from "../core/layout";
export { rng, mix, clamp, seedOf } from "../core/util";
export { FPS } from "../core/schema";

// ---------------------------------------------------------------- the look's contract
export type Tone = { bg: string; ink: string; a: string; b: string };
export type WordsProps = {
  text: string;
  box: Box;
  /** Scene frame the words start arriving. */
  at: number;
  /** display = the biggest thing on screen; say = a supporting sentence. */
  as?: "display" | "say";
  align?: "left" | "center";
  valign?: "top" | "middle" | "bottom";
  max?: number;
  color?: string;
  /** Frames between words. */
  stagger?: number;
};
export type PrintProps = { tile: Tile<Media>; at: number; index: number; pic: Pic; still?: boolean; dim?: number };
export type Look = {
  id: Film["look"];
  name: string;
  tones: readonly [Tone, Tone, Tone, Tone, Tone, Tone];
  display: Type;
  say: Type;
  /** Room a picture's border needs. */
  border: number;
  Backdrop: React.FC<{ tone: Tone; seed: number }>;
  Words: React.FC<WordsProps>;
  /** A whole picture in this look's frame, arriving at `at`. */
  Print: React.FC<PrintProps>;
  /** What sits behind words that have to go over a picture. */
  Plate: React.FC<{ box: Box; at: number; tone: Tone }>;
  Confetti: React.FC<{ at: number; seed: number; tone: Tone }>;
  /** Over everything: grain, vignette. */
  Finish: React.FC;
  /** How a scene comes in over the one before: p goes 0 to 1 over `enterFrames`. */
  enterFrames: number;
  enter: (p: number, W: number, H: number, seed: number) => React.CSSProperties;
};

// ---------------------------------------------------------------- the scene's context
export type SceneContext = {
  scene: Scene;
  look: Look;
  tone: Tone;
  W: number;
  H: number;
  tall: boolean;
  /** Frames this scene is on screen before the next one starts to arrive. */
  dur: number;
  /** Scene frame of a beat (halves and quarters too). */
  beat: (b: number) => number;
  seed: number;
  base: string;
  media: (p: Pic) => Media | undefined;
  all: readonly Media[];
};
const Ctx = createContext<SceneContext | null>(null);
export const SceneProvider = Ctx.Provider;
export const useScene = (): SceneContext => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useScene outside a scene");
  return c;
};

export const beatFn = (frames: readonly number[]) => (b: number): number => {
  const lo = Math.max(0, Math.min(frames.length - 1, Math.floor(b)));
  const a = frames[lo] ?? 0;
  const z = frames[lo + 1] ?? a + ((frames[1] ?? 15) - (frames[0] ?? 0));
  return Math.round(a + (z - a) * (b - lo));
};

// ---------------------------------------------------------------- motion
export const EASE = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  linear: Easing.linear,
} as const;
/** 0 to 1 over `len` frames from `at`, clamped. */
export const prog = (frame: number, at: number, len: number, easing: EasingFunction = EASE.out): number =>
  interpolate(frame, [at, at + Math.max(1, len)], [0, 1], { easing, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
/** 0 to 1 with overshoot. */
export const pop = (frame: number, at: number, bounce = 12): number => (frame < at ? 0 : spring({ frame: frame - at, fps: FPS, config: { damping: bounce, stiffness: 170, mass: 0.8 } }));
/** A kick on every beat that dies away before the next: 1 on the beat, near 0 just before it. */
export const usePulse = (every = 1): number => {
  const f = useCurrentFrame();
  const { beat, scene } = useScene();
  let last = 0;
  for (let b = 0; b <= scene.beats; b += every) if (beat(b) <= f) last = beat(b);
  return Math.exp(-(f - last) / 5);
};
/** How many beats have gone by. */
export const useBeat = (): number => {
  const f = useCurrentFrame();
  const { beat, scene } = useScene();
  let n = 0;
  for (let b = 1; b <= scene.beats + 4; b++) if (beat(b) <= f) n = b;
  return n;
};

// ---------------------------------------------------------------- pictures
export const useMediaUrl = (): ((rel: string) => string) => {
  const { base } = useScene();
  return (rel) => staticFile(`${base}/${rel}`);
};
/** Where a clip starts when the film doesn't say: its best moment. */
export const clipFrom = (m: Media, p: Pic): number => p.from ?? m.moments?.[0]?.at ?? 0;

/** The picture itself, filling the box it's given (which has its own shape, so nothing is lost), with a slow push. */
export const Picture: React.FC<{ media: Media; pic: Pic; w: number; h: number; at?: number; push?: number; still?: boolean; style?: React.CSSProperties }> = ({ media: m, pic, w, h, at = 0, push = 0.035, still, style }) => {
  const f = useCurrentFrame();
  const { dur } = useScene();
  const url = useMediaUrl();
  const s = still ? 1 : 1 + push * interpolate(f, [at, Math.max(at + 1, dur + 20)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // push toward the faces
  const fx = m.faces.length ? m.faces.reduce((a, k) => a + k.x + k.w / 2, 0) / m.faces.length : 0.5;
  const fy = m.faces.length ? m.faces.reduce((a, k) => a + k.y + k.h / 2, 0) / m.faces.length : 0.45;
  const inner: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", transform: `scale(${s})`, transformOrigin: `${fx * 100}% ${fy * 100}%`, willChange: "transform" };
  return (
    <div style={{ position: "relative", width: w, height: h, overflow: "hidden", ...style }}>
      {m.kind === "clip" && !still ? (
        <ClipAt at={at}>
          <OffthreadVideo src={url(m.src)} muted trimBefore={Math.round(clipFrom(m, pic) * FPS)} style={inner} pauseWhenBuffering />
        </ClipAt>
      ) : (
        <Img src={url(m.kind === "clip" ? m.thumb : m.src)} style={inner} />
      )}
    </div>
  );
};
/** A clip starts playing when its frame arrives, not when the scene does. */
const ClipAt: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (at > 0 ? <SequenceFrom from={at}>{children}</SequenceFrom> : <>{children}</>);
const SequenceFrom: React.FC<{ from: number; children: React.ReactNode }> = ({ from, children }) => (
  <Sequence from={from} layout="none">
    {children}
  </Sequence>
);

/** Several pictures in the look's frames, each on its beat. */
export const Prints: React.FC<{ tiles: readonly Tile<Media>[]; pics: readonly Pic[]; at: readonly number[] }> = ({ tiles, pics, at }) => {
  const { look } = useScene();
  return (
    <>
      {tiles.map((t) => {
        const i = pics.findIndex((p) => p.id === t.v.id);
        return <look.Print key={`${t.v.id}-${i}`} tile={t} pic={pics[i] ?? { id: t.v.id }} at={at[i] ?? 0} index={i} />;
      })}
    </>
  );
};

// ---------------------------------------------------------------- words
export const useFit = (text: string, type: Type, box: Box, max?: number, lines?: number): Fitted =>
  useMemo(() => fit(text, type, box, max, lines), [text, type, box.w, box.h, max, lines]); // eslint-disable-line react-hooks/exhaustive-deps

/** The corner or edge of a full-screen picture with the fewest faces under it. */
export const quietBox = (m: Media, W: number, H: number, w: number, h: number, pad: number): Box => {
  const spots: Box[] = [
    { x: pad, y: H - h - pad, w, h }, { x: W - w - pad, y: H - h - pad, w, h }, { x: (W - w) / 2, y: H - h - pad, w, h },
    { x: pad, y: pad, w, h }, { x: W - w - pad, y: pad, w, h },
  ];
  const cost = (b: Box): number => m.faces.reduce((a, k) => {
    const x = Math.max(0, Math.min(b.x + b.w, (k.x + k.w * 1.2) * W) - Math.max(b.x, (k.x - k.w * 0.2) * W));
    const y = Math.max(0, Math.min(b.y + b.h, (k.y + k.h * 1.2) * H) - Math.max(b.y, (k.y - k.h * 0.4) * H));
    return a + x * y;
  }, 0);
  return spots.reduce((best, s) => (cost(s) < cost(best) ? s : best), spots[0] ?? { x: pad, y: pad, w, h });
};

export const Backdrop: React.FC<{ seed?: number }> = ({ seed }) => {
  const { look, tone, scene } = useScene();
  return (
    <AbsoluteFill>
      <look.Backdrop tone={tone} seed={seed ?? seedOf(scene.id)} />
    </AbsoluteFill>
  );
};
