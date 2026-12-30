/** Party: loud flat colour, supergraphics that turn a notch on every beat, prints with a hard shadow. */
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Picture, pop, prog, rng, useBeat, usePulse, useScene, type Look, type Tone } from "../kit";
import { Grain, Pieces, SetWords, wobble } from "./shared";

/** A count that moves a notch a beat, with a little overshoot on each. */
const useNotch = (): number => {
  const f = useCurrentFrame();
  const { beat } = useScene();
  const n = useBeat();
  return n - 1 + pop(f, beat(n), 11);
};

const Arcs: React.FC<{ tone: Tone; flip: boolean }> = ({ tone, flip }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const n = useNotch();
  const R = Math.max(W, H) * 0.62;
  const rings = 7;
  return (
    <>
      {[0, 1].map((k) => {
        const cx = (k === 0) !== flip ? 0 : W;
        const cy = k === 0 ? H : 0;
        const size = k === 0 ? R : R * 0.62;
        return (
          <g key={k}>
            {Array.from({ length: rings }, (_, i) => {
              const r = size * (1 - i / rings) * prog(f, i * 1.5, 16);
              const c = [tone.a, tone.b, tone.bg][(i + Math.max(0, Math.round(n))) % 3];
              return <circle key={i} cx={cx} cy={cy} r={Math.max(0, r)} fill={c} />;
            })}
          </g>
        );
      })}
    </>
  );
};
const Daisies: React.FC<{ tone: Tone; seed: number }> = ({ tone, seed }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const n = useNotch();
  const r = rng(seed);
  const m = Math.min(W, H);
  const spots = [[0.02, 0.92, 0.5], [0.98, 0.1, 0.42], [0.93, 1.0, 0.26], [0.05, 0.05, 0.22]] as const;
  return (
    <>
      {spots.map(([x, y, s], i) => {
        const R = m * s * (0.9 + 0.2 * r());
        const k = pop(f, i * 3, 13);
        return (
          <g key={i} transform={`translate(${x * W} ${y * H}) rotate(${(n * 22.5 + i * 20) * (i % 2 ? -1 : 1)}) scale(${k})`}>
            {Array.from({ length: 8 }, (_, p) => <ellipse key={p} cx={0} cy={-R * 0.56} rx={R * 0.25} ry={R * 0.46} fill={i % 2 ? tone.b : tone.a} transform={`rotate(${p * 45})`} />)}
            <circle r={R * 0.27} fill={i % 2 ? tone.a : tone.b} />
          </g>
        );
      })}
    </>
  );
};
const Checks: React.FC<{ tone: Tone }> = ({ tone }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const n = useNotch();
  const s = Math.min(W, H) / 11;
  const cols = Math.ceil(W / s) + 4;
  return (
    <>
      {[0, 1].map((side) => (
        <g key={side} transform={`translate(${((side ? -1 : 1) * n * s) % (2 * s) - 2 * s} 0)`}>
          {Array.from({ length: cols * 2 }, (_, i) => {
            const c = i % cols;
            const row = Math.floor(i / cols);
            if ((c + row) % 2) return null;
            const wave = Math.sin(c / 2.3 + (side ? 2 : 0)) * s * 0.55;
            const h = s * 1.02;
            const y = side ? H - (row + 0.35) * s + wave : (row - 0.65) * s + wave;
            const k = prog(f, c * 0.35, 14);
            return <rect key={i} x={c * s} y={side ? y + (1 - k) * 4 * s : y - (1 - k) * 4 * s} width={h} height={h} fill={side ? tone.b : tone.a} />;
          })}
        </g>
      ))}
    </>
  );
};
const Rays: React.FC<{ tone: Tone; seed: number }> = ({ tone, seed }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const n = useNotch();
  const R = Math.hypot(W, H);
  const count = 18;
  const cx = W * (seed % 2 ? 0.86 : 0.14);
  const cy = H * 1.02;
  const k = prog(f, 0, 18);
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${n * 5})`}>
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2;
        const w = (Math.PI / count) * 0.5 * k;
        return <path key={i} d={`M0 0L${Math.cos(a - w) * R} ${Math.sin(a - w) * R}L${Math.cos(a + w) * R} ${Math.sin(a + w) * R}Z`} fill={tone.a} opacity={0.5} />;
      })}
      <circle r={Math.min(W, H) * 0.3 * k} fill={tone.b} />
      <circle r={Math.min(W, H) * 0.2 * k} fill={tone.a} />
    </g>
  );
};

const display = { family: "SB Dela", weight: 400, tracking: -0.01, leading: 1.04 } as const;
const say = { family: "SB Bricolage", weight: 700, tracking: -0.01, leading: 1.12 } as const;

export const party: Look = {
  id: "party",
  name: "Party",
  tones: [
    { bg: "#2f1fe0", ink: "#fff3b8", a: "#ff4f9a", b: "#16b8ff" },
    { bg: "#ff5a30", ink: "#2b0735", a: "#ffc22e", b: "#ff9fcb" },
    { bg: "#0b7a4b", ink: "#ffe3f0", a: "#f4552c", b: "#0a5c8f" },
    { bg: "#ffc526", ink: "#3a0d6e", a: "#ff6f91", b: "#ff8a1f" },
    { bg: "#ff8dc4", ink: "#6d062b", a: "#ffd23f", b: "#ff6a4d" },
    { bg: "#2a0b46", ink: "#ffd9f4", a: "#e0318c", b: "#5b2bd9" },
  ],
  display,
  say,
  border: 12,
  Backdrop: ({ tone, seed }) => {
    const { W, H } = useScene();
    const kind = seed % 4;
    return (
      <AbsoluteFill style={{ background: tone.bg }}>
        <svg width={W} height={H}>
          {kind === 0 ? <Arcs tone={tone} flip={seed % 8 > 3} /> : kind === 1 ? <Daisies tone={tone} seed={seed} /> : kind === 2 ? <Checks tone={tone} /> : <Rays tone={tone} seed={seed >> 3} />}
        </svg>
      </AbsoluteFill>
    );
  },
  Words: (p) => {
    const f = useCurrentFrame();
    const { tone } = useScene();
    const type = p.as === "say" ? say : display;
    const step = p.stagger ?? 3;
    return (
      <SetWords {...p} type={type}>
        {(w, n) => {
          const k = pop(f, p.at + n * step, 12);
          return (
            <span style={{ display: "inline-block", color: p.color ?? tone.ink, WebkitTextStroke: `0.16em ${tone.bg}`, paintOrder: "stroke fill", transform: `translateY(${(1 - k) * 0.6}em) rotate(${(1 - k) * (n % 2 ? 14 : -14)}deg) scale(${Math.max(0, k)})`, opacity: f < p.at + n * step ? 0 : 1 }}>{w}</span>
          );
        }}
      </SetWords>
    );
  },
  Print: ({ tile, at, index, pic, still, dim = 0 }) => {
    const f = useCurrentFrame();
    const { tone, scene } = useScene();
    const pulse = usePulse();
    const k = pop(f, at, 13);
    if (f < at) return null;
    const seed = scene.id.length + index;
    const turn = wobble(seed, index, 1.8);
    const s = (0.55 + 0.45 * k) * (1 + 0.008 * pulse);
    return (
      <div style={{ position: "absolute", left: tile.x, top: tile.y, width: tile.w, height: tile.h, transform: `rotate(${turn + (1 - k) * (index % 2 ? 9 : -9)}deg) scale(${s})` }}>
        <div style={{ position: "absolute", inset: -12, background: index % 2 ? tone.b : tone.a, transform: `translate(${16 * k}px, ${18 * k}px)` }} />
        <div style={{ position: "absolute", inset: -12, background: "#fff" }} />
        <Picture media={tile.v} pic={pic} w={tile.w} h={tile.h} at={at} still={still} />
        {dim ? <div style={{ position: "absolute", inset: 0, background: tone.bg, opacity: dim }} /> : null}
      </div>
    );
  },
  Plate: ({ box, at, tone }) => {
    const f = useCurrentFrame();
    const k = pop(f, at, 14);
    if (f < at) return null;
    return <div style={{ position: "absolute", left: box.x - 34, top: box.y - 22, width: box.w + 68, height: box.h + 44, background: tone.bg, transform: `rotate(-1.2deg) scaleX(${k})`, transformOrigin: "0 50%" }} />;
  },
  Confetti: ({ at, seed, tone }) => (
    <Pieces at={at} seed={seed} count={150} draw={(i, r) => {
      const c = [tone.a, tone.b, tone.ink, "#ffffff"][i % 4];
      const w = 14 + r() * 18;
      return i % 5 === 0 ? <div style={{ width: w, height: w, borderRadius: "50%", background: c }} /> : <div style={{ width: w, height: w * 0.55, background: c }} />;
    }} />
  ),
  Finish: () => <Grain amount={0.05} />,
  enterFrames: 13,
  enter: (p, W, H, seed) => {
    if (p >= 1) return {};
    const kind = seed % 3;
    if (kind === 0) {
      const x = seed % 2 ? 0 : 100;
      const y = seed % 5 > 2 ? 0 : 100;
      return { clipPath: `circle(${p * Math.hypot(W, H) * 1.02}px at ${x}% ${y}%)` };
    }
    if (kind === 1) {
      const e = p * 150;
      return { clipPath: `polygon(0% 0%, ${e}% 0%, ${e - 50}% 100%, 0% 100%)` };
    }
    const bars = 5;
    const pts: string[] = [];
    for (let i = 0; i < bars; i++) {
      const q = Math.min(1, Math.max(0, p * 1.7 - i * 0.17));
      const y0 = 100 - q * 100;
      pts.push(`${(i / bars) * 100}% ${y0}%`, `${((i + 1) / bars) * 100}% ${y0}%`);
    }
    return { clipPath: `polygon(0% 100%, ${pts.join(", ")}, 100% 100%)` };
  },
};
