/** Letterboard: the felt board in the kitchen. Push-in plastic letters, taped-up prints, one warm lamp. */
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { EASE, Picture, pop, prog, rng, seedOf, useScene, type Look, type Tone } from "../kit";
import { Grain, Pieces, SetWords, Vignette, wobble } from "./shared";

const GROOVE = 20;
const RAIL = 30;

const felt = (tone: Tone): React.CSSProperties => ({
  backgroundColor: tone.bg,
  backgroundImage: `repeating-linear-gradient(180deg, rgba(0,0,0,.42) 0px, rgba(0,0,0,.16) 3px, rgba(255,255,255,.07) 5px, rgba(255,255,255,.035) 11px, rgba(0,0,0,.1) 17px, rgba(0,0,0,.42) ${GROOVE}px)`,
});
/** Oak rails round the board. */
const Rails: React.FC = () => {
  const { W, H } = useScene();
  const oak = (deg: number): string => `repeating-linear-gradient(${deg}deg, rgba(80,45,15,.28) 0px, rgba(80,45,15,0) 3px, rgba(80,45,15,.13) 7px, rgba(255,235,200,.09) 12px, rgba(80,45,15,0) 19px), linear-gradient(${deg}deg, #c79158, #b47c44 45%, #cf9c64)`;
  return (
    <>
      <AbsoluteFill style={{ boxShadow: `inset 0 0 0 ${RAIL}px #b47c44, inset 0 0 40px ${RAIL + 6}px rgba(0,0,0,.5)` }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: RAIL, background: oak(0) }} />
      <div style={{ position: "absolute", left: 0, top: H - RAIL, width: W, height: RAIL, background: oak(0) }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: RAIL, height: H, background: oak(90), clipPath: `polygon(0 0, 100% ${RAIL}px, 100% calc(100% - ${RAIL}px), 0 100%)` }} />
      <div style={{ position: "absolute", left: W - RAIL, top: 0, width: RAIL, height: H, background: oak(90), clipPath: `polygon(100% 0, 0 ${RAIL}px, 0 calc(100% - ${RAIL}px), 100% 100%)` }} />
    </>
  );
};

const display = { family: "SB Archivo", weight: 500, tracking: 0.05, leading: 1.16, stretch: "semi-condensed", upper: true } as const;
const say = { family: "SB Archivo", weight: 500, tracking: 0.05, leading: 1.32, stretch: "semi-condensed", upper: true } as const;

const Letters: React.FC<{ word: string; from: number; at: number; step: number; color: string; seed: number }> = ({ word, from, at, step, color, seed }) => {
  const f = useCurrentFrame();
  const bits = useMemo(() => {
    const r = rng(seed);
    return [...word].map((c) => ({ c, turn: (r() - 0.5) * 2.6, dy: (r() - 0.5) * 0.022, dx: (r() - 0.5) * 0.012 }));
  }, [word, seed]);
  return (
    <span style={{ display: "inline-flex" }}>
      {bits.map((b, i) => {
        const t = at + (from + i) * step;
        const k = prog(f, t, 5);
        return (
          <span key={i} style={{ display: "inline-block", color, opacity: f < t ? 0 : 1, transform: `translate(${b.dx}em, ${b.dy - (1 - k) * 0.07}em) rotate(${b.turn + (1 - k) * 6}deg) scale(${1 + (1 - k) * 0.3})`, textShadow: `0 0.012em 0 #cfc9ba, 0 0.028em 0 rgba(0,0,0,.55), 0 ${0.05 + (1 - k) * 0.2}em ${0.06 + (1 - k) * 0.2}em rgba(0,0,0,.55)` }}>{b.c}</span>
        );
      })}
    </span>
  );
};

export const letterboard: Look = {
  id: "letterboard",
  name: "Letterboard",
  tones: [
    { bg: "#262a2f", ink: "#f8f5ec", a: "#ffcf4d", b: "#e8604c" },
    { bg: "#1f4636", ink: "#f8f5ec", a: "#ffcf4d", b: "#f08a78" },
    { bg: "#6b1f2c", ink: "#f8f5ec", a: "#ffcf4d", b: "#f5a99a" },
    { bg: "#1f3558", ink: "#f8f5ec", a: "#ffcf4d", b: "#ff8f6b" },
    { bg: "#8a4b1e", ink: "#f8f5ec", a: "#ffe08a", b: "#ffd2b0" },
    { bg: "#3d2c4f", ink: "#f8f5ec", a: "#ffcf4d", b: "#f29ab0" },
  ],
  display,
  say,
  border: 18,
  Backdrop: ({ tone }) => (
    <AbsoluteFill style={felt(tone)}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 70% 75% at 34% 22%, rgba(255,214,150,.30), rgba(255,200,130,.08) 55%, rgba(0,0,0,.30) 100%)" }} />
      <Rails />
    </AbsoluteFill>
  ),
  Words: (p) => {
    const { tone, beat, seed } = useScene();
    const letters = p.text.replace(/\s/g, "").length;
    // the whole line is up within two beats, however long it is
    const step = p.stagger !== undefined ? p.stagger / 4 : Math.min(1.6, (beat(2) - beat(0)) / letters);
    const starts = useMemo(() => {
      let n = 0;
      return p.text.trim().split(/\s+/).map((w) => { const s = n; n += w.length; return s; });
    }, [p.text]);
    return (
      <SetWords {...p} type={p.as === "say" ? say : display}>
        {(w, n) => <Letters word={w} from={starts[n] ?? 0} at={p.at} step={step} color={p.color ?? tone.ink} seed={seed + n * 7} />}
      </SetWords>
    );
  },
  Print: ({ tile, at, index, pic, still, dim = 0 }) => {
    const f = useCurrentFrame();
    const { scene } = useScene();
    if (f < at) return null;
    const k = pop(f, at, 18);
    const seed = seedOf(scene.id) % 97;
    const turn = wobble(seed, index, 2.1);
    const tape = Math.min(170, tile.w * 0.34);
    return (
      <div style={{ position: "absolute", left: tile.x, top: tile.y, width: tile.w, height: tile.h, transform: `translateY(${(1 - k) * -46}px) rotate(${turn + (1 - k) * (index % 2 ? 7 : -7)}deg) scale(${1.14 - 0.14 * k})` }}>
        <div style={{ position: "absolute", inset: -18, background: "linear-gradient(160deg, #fffefa, #f3efe4)", boxShadow: `0 ${6 + (1 - k) * 40}px ${16 + (1 - k) * 50}px rgba(0,0,0,.5), 0 1px 2px rgba(0,0,0,.4)` }} />
        <Picture media={tile.v} pic={pic} w={tile.w} h={tile.h} at={at} still={still} />
        <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)" }} />
        {dim ? <div style={{ position: "absolute", inset: -18, background: "#000", opacity: dim }} /> : null}
        <div style={{ position: "absolute", left: tile.w / 2 - tape / 2, top: -38, width: tape, height: 40, background: "linear-gradient(90deg, rgba(238,222,176,.86), rgba(247,235,198,.9) 40%, rgba(233,215,165,.86))", transform: `rotate(${wobble(seed, index + 40, 5)}deg) scaleX(${prog(f, at + 4, 5, EASE.out)})`, boxShadow: "0 2px 4px rgba(0,0,0,.25)", clipPath: "polygon(0 0, 2% 20%, 0 40%, 2% 60%, 0 80%, 2% 100%, 98% 100%, 100% 80%, 98% 60%, 100% 40%, 98% 20%, 100% 0)" }} />
      </div>
    );
  },
  Plate: ({ box, at, tone }) => {
    const f = useCurrentFrame();
    const k = pop(f, at, 18);
    if (f < at) return null;
    return <div style={{ position: "absolute", left: box.x - 40, top: box.y - 26, width: box.w + 80, height: box.h + 52, ...felt(tone), outline: "9px solid #b47c44", boxShadow: "0 18px 44px rgba(0,0,0,.55)", transform: `translateY(${(1 - k) * 80}px) rotate(${-0.8 + (1 - k) * 4}deg)`, opacity: Math.min(1, k * 3) }} />;
  },
  Confetti: ({ at, seed, tone }) => (
    <Pieces at={at} seed={seed} count={80} draw={(i, r) => { const d = 14 + r() * 16; return <div style={{ width: d, height: i % 4 === 0 ? d * 0.5 : d, borderRadius: i % 4 === 0 ? `${d}px ${d}px 0 0` : "50%", background: [tone.ink, tone.a, tone.b][i % 3], boxShadow: "0 3px 5px rgba(0,0,0,.35)" }} />; }} />
  ),
  Finish: () => (
    <>
      <Vignette amount={0.38} />
      <Grain amount={0.09} />
    </>
  ),
  enterFrames: 14,
  enter: (p, W, H, seed) => {
    if (p >= 1) return {};
    const across = seed % 2 === 0;
    return { transform: across ? `translateX(${(1 - p) * W}px)` : `translateY(${(1 - p) * H}px)`, boxShadow: "0 0 90px 20px rgba(0,0,0,.6)" };
  },
};
