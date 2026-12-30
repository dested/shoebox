/** Gala: awards night. Deep sky, real stars, struck-gold type, gold frames, a flashbulb on every arrival. */
import React, { useId, useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { clamp, Picture, prog, rng, usePulse, useScene, type Look } from "../kit";
import { Grain, Pieces, SetWords, Vignette } from "./shared";

const GOLD = "linear-gradient(180deg, #fff6dc 12%, #f3d084 28%, #e7b256 42%, #d4952f 52%, #8a5011 60%, #b87a26 68%, #e9b552 80%, #fde9b8 92%)";
const MOLDING = "linear-gradient(135deg, #fff1c2 0%, #e9b553 12%, #8f5513 26%, #f3cf7f 40%, #fff4cf 50%, #d79a36 60%, #9a5c16 74%, #f2c972 86%, #b77920 100%)";

/** Lights the edges of whatever it's put on, so gold reads as metal and not as print. */
const Bevel: React.FC<{ id: string; size: number }> = ({ id, size }) => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <filter id={id} x="-5%" y="-20%" width="110%" height="140%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation={Math.max(0.6, size * 0.011)} result="bump" />
      <feSpecularLighting in="bump" surfaceScale={2.2 + size * 0.012} specularConstant={0.95} specularExponent={20} lightingColor="#fff3d4" result="spec">
        <feDistantLight azimuth={225} elevation={38} />
      </feSpecularLighting>
      <feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn" />
      <feDiffuseLighting in="bump" surfaceScale={2.2 + size * 0.012} diffuseConstant={1} lightingColor="#ffffff" result="diff">
        <feDistantLight azimuth={225} elevation={58} />
      </feDiffuseLighting>
      <feComposite in="SourceGraphic" in2="diff" operator="arithmetic" k1={1.18} k2={0} k3={0} k4={0} result="shaded" />
      <feComposite in="shaded" in2="specIn" operator="arithmetic" k1={0} k2={1} k3={0.75} k4={0} />
    </filter>
  </svg>
);

const Sky: React.FC<{ seed: number }> = ({ seed }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const ref = useRef<HTMLCanvasElement>(null);
  const stars = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: Math.round((W * H) / 3200) }, () => {
      const z = Math.pow(r(), 3);
      return { x: r() * W * 1.1, y: r() * H * 1.1, z, size: 0.5 + z * 1.7, warm: r(), tw: r() * 7, sp: 0.03 + r() * 0.09 };
    });
  }, [seed, W, H]);
  useLayoutEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, W, H);
    for (const s of stars) {
      const x = ((s.x - f * (0.06 + s.z * 0.5)) % (W * 1.1) + W * 1.1) % (W * 1.1);
      const y = ((s.y - f * (0.02 + s.z * 0.14)) % (H * 1.1) + H * 1.1) % (H * 1.1);
      const a = (0.25 + s.z * 0.75) * (0.72 + 0.28 * Math.sin(f * s.sp + s.tw));
      const col = s.warm > 0.8 ? "255,224,170" : s.warm < 0.25 ? "180,205,255" : "255,255,255";
      if (s.z > 0.55) {
        const g = c.createRadialGradient(x, y, 0, x, y, s.size * 6);
        g.addColorStop(0, `rgba(${col},${a * 0.55})`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.fillRect(x - s.size * 6, y - s.size * 6, s.size * 12, s.size * 12);
      }
      c.fillStyle = `rgba(${col},${a})`;
      c.beginPath();
      c.arc(x, y, s.size, 0, 7);
      c.fill();
    }
  }, [f, stars, W, H]);
  return <canvas ref={ref} width={W} height={H} style={{ position: "absolute", inset: 0 }} />;
};

const display = { family: "SB Playfair", weight: 700, tracking: 0.05, leading: 1.08, upper: true } as const;
const say = { family: "SB Playfair", weight: 600, tracking: 0.01, leading: 1.24 } as const;

export const gala: Look = {
  id: "gala",
  name: "Gala",
  tones: [
    { bg: "#07102a", ink: "#fbf1de", a: "#e6b450", b: "#c98a5a" },
    { bg: "#0b0f33", ink: "#fbf1de", a: "#e6b450", b: "#5a63d6" },
    { bg: "#160a2b", ink: "#fbf1de", a: "#e6b450", b: "#a04a8f" },
    { bg: "#041a24", ink: "#fbf1de", a: "#e6b450", b: "#2a8a96" },
    { bg: "#1d0a18", ink: "#fbf1de", a: "#e6b450", b: "#b34a4f" },
    { bg: "#071d1a", ink: "#fbf1de", a: "#e6b450", b: "#3b8f63" },
  ],
  display,
  say,
  border: 15,
  Backdrop: ({ tone, seed }) => {
    const { W, H } = useScene();
    const f = useCurrentFrame();
    const x = 18 + (seed % 60) + f * 0.01;
    return (
      <AbsoluteFill style={{ background: `radial-gradient(${W * 0.75}px ${H * 0.8}px at ${x}% 96%, ${tone.b}88 0%, ${tone.b}2e 40%, transparent 72%), linear-gradient(180deg, #03050f 0%, ${tone.bg} 60%, ${tone.bg} 100%)` }}>
        <Sky seed={seed} />
      </AbsoluteFill>
    );
  },
  Words: (p) => {
    const f = useCurrentFrame();
    const { tone } = useScene();
    const id = `b${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const big = p.as !== "say";
    const step = p.stagger ?? 3;
    return (
      <>
        {big ? <Bevel id={id} size={Math.min(p.max ?? 200, p.box.h * 0.5)} /> : null}
        <SetWords {...p} type={big ? display : say}>
          {(w, n, count) => {
            const at = p.at + n * step;
            const k = prog(f, at, 16);
            const sweep = prog(f, p.at + count * step + 8, 34);
            if (!big) return <span style={{ display: "inline-block", color: p.color ?? tone.ink, opacity: k, transform: `translateY(${(1 - k) * 0.35}em)`, textShadow: "0 0.04em 0.3em rgba(0,0,0,.6)" }}>{w}</span>;
            return (
              <span style={{ display: "inline-block", opacity: clamp(k * 1.6), transform: `scale(${1 + (1 - k) * 0.5})`, filter: `url(#${id}) drop-shadow(0 0 0.14em rgba(230,160,60,${0.35 + 0.5 * (1 - k)}))` }}>
                <span style={{ display: "inline-block", padding: "0.06em 0.04em", margin: "-0.06em -0.04em", backgroundImage: `linear-gradient(105deg, transparent ${sweep * 160 - 45}%, rgba(255,255,248,${0.95 * (1 - Math.abs(sweep - 0.5) * 1.6)}) ${sweep * 160 - 30}%, transparent ${sweep * 160 - 15}%), ${GOLD}`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{w}</span>
              </span>
            );
          }}
        </SetWords>
      </>
    );
  },
  Print: ({ tile, at, pic, still, dim = 0 }) => {
    const f = useCurrentFrame();
    const pulse = usePulse(2);
    if (f < at) return null;
    const t = f - at;
    const k = prog(f, at, 14);
    const flash = at > 0 || t > 0 ? Math.exp(-t / 3.4) : 1;
    return (
      <div style={{ position: "absolute", left: tile.x, top: tile.y, width: tile.w, height: tile.h, transform: `scale(${1.08 - 0.08 * k + 0.004 * pulse})` }}>
        <div style={{ position: "absolute", inset: -260, background: "radial-gradient(closest-side, rgba(255,250,235,1), rgba(255,226,170,.25) 55%, transparent)", opacity: flash * 0.9 }} />
        <div style={{ position: "absolute", inset: -15, background: MOLDING, boxShadow: "0 26px 60px rgba(0,0,0,.65), 0 0 44px rgba(230,180,80,.22)" }} />
        <div style={{ position: "absolute", inset: -4, background: "#3b220a" }} />
        <Picture media={tile.v} pic={pic} w={tile.w} h={tile.h} at={at} still={still} />
        <div style={{ position: "absolute", inset: 0, background: "#fffdf5", opacity: Math.max(0, flash - dim) }} />
        {dim ? <div style={{ position: "absolute", inset: 0, background: "#03050f", opacity: dim }} /> : null}
      </div>
    );
  },
  Plate: ({ box, at }) => {
    const f = useCurrentFrame();
    return <div style={{ position: "absolute", left: box.x - 240, top: box.y - 130, width: box.w + 480, height: box.h + 260, background: "radial-gradient(closest-side, rgba(3,5,15,.88), rgba(3,5,15,.62) 55%, transparent)", opacity: prog(f, at - 4, 14) }} />;
  },
  Confetti: ({ at, seed }) => (
    <Pieces at={at} seed={seed} count={170} draw={(i, r) => {
      const w = 8 + r() * 15;
      return <div style={{ width: w, height: i % 3 ? w * 0.4 : w, background: ["#fff1c2", "#e6b450", "#b77920", "#f7d78f"][i % 4], boxShadow: "0 0 10px rgba(255,220,140,.4)" }} />;
    }} />
  ),
  Finish: () => (
    <>
      <Vignette amount={0.42} />
      <Grain amount={0.11} />
    </>
  ),
  enterFrames: 10,
  enter: (p) => ({ opacity: p, filter: p < 1 ? `brightness(${1 + (1 - p) * 2.4})` : undefined }),
};
