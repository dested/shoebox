import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { rng } from "../../core/util";
import { useFit, useScene, type Box, type Tone, type WordsProps } from "../kit";
import type { Type } from "../fit";

let tile: string | undefined;
/** One tile of noise, made once; the grain moves it a different way each frame. */
const noise = (): string => {
  if (tile) return tile;
  const c = document.createElement("canvas");
  c.width = c.height = 384;
  const x = c.getContext("2d");
  if (!x) return "";
  const d = x.createImageData(384, 384);
  const r = rng(77);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.round(128 + (r() + r() + r() - 1.5) * 110);
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  tile = c.toDataURL("image/png");
  return tile;
};
export const Grain: React.FC<{ amount: number; size?: number }> = ({ amount, size = 384 }) => {
  const f = useCurrentFrame();
  const r = rng(f * 31 + 5);
  return <AbsoluteFill style={{ backgroundImage: `url(${noise()})`, backgroundSize: `${size}px`, backgroundPosition: `${Math.floor(r() * 384)}px ${Math.floor(r() * 384)}px`, opacity: amount, mixBlendMode: "overlay", pointerEvents: "none" }} />;
};
export const Vignette: React.FC<{ amount: number }> = ({ amount }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,${amount}) 100%)`, pointerEvents: "none" }} />
);

/** Lays lines of words out in a box and hands each word to the look to draw. `n` counts words from the start. */
export const SetWords: React.FC<WordsProps & { type: Type; children: (word: string, n: number, count: number) => React.ReactNode }> = ({ text, box, align = "center", valign = "middle", max, type, children }) => {
  const { lines, size } = useFit(text, type, box, max);
  const rows = useMemo(() => lines.map((l) => l.split(" ")), [lines]);
  const count = rows.reduce((a, r) => a + r.length, 0);
  let n = 0;
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, display: "flex", flexDirection: "column", justifyContent: valign === "middle" ? "center" : valign === "top" ? "flex-start" : "flex-end", alignItems: align === "center" ? "center" : "flex-start", fontFamily: `"${type.family}"`, fontWeight: type.weight, fontStretch: type.stretch, fontSize: size, lineHeight: type.leading, letterSpacing: `${type.tracking}em`, textTransform: type.upper ? "uppercase" : "none", whiteSpace: "pre", fontVariantNumeric: "lining-nums" }}>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "flex", gap: `${0.26 + type.tracking}em`, marginRight: `-${type.tracking}em` }}>
          {r.map((w, j) => (
            <React.Fragment key={j}>{children(w, n++, count)}</React.Fragment>
          ))}
        </div>
      ))}
    </div>
  );
};

/** Paper, foil or letters thrown up and drifting down. The look says what a piece is. */
export const Pieces: React.FC<{ at: number; seed: number; count: number; draw: (i: number, r: () => number) => React.ReactNode; spread?: number }> = ({ at, seed, count, draw, spread = 1 }) => {
  const f = useCurrentFrame();
  const { W, H } = useScene();
  const t = f - at;
  if (t < 0 || t > 200) return null;
  const r = rng(seed * 13 + 7);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: count }, (_, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        const x0 = W / 2 + side * W * (0.3 + 0.25 * r());
        const vx = -side * (6 + 26 * r()) * spread * (W / 1920);
        const vy = -(26 + 34 * r()) * (H / 1080);
        const g = 0.9 * (H / 1080);
        const drag = Math.exp(-t / (26 + 22 * r()));
        const life = 34;
        const x = x0 + vx * life * (1 - drag) + Math.sin(t / (9 + 9 * r()) + i) * 22;
        const y = H + 30 + vy * life * 0.92 * (1 - Math.exp(-t / 22)) + (g * t * t) / (26 + 20 * r());
        const spin = r() * 360 + t * (r() - 0.5) * 24;
        const flip = Math.cos(t / (4 + 6 * r()) + i);
        const piece = draw(i, r);
        if (y > H + 60) return null;
        return <div key={i} style={{ position: "absolute", left: x, top: y, transform: `rotate(${spin}deg) scaleY(${0.25 + 0.75 * Math.abs(flip)})` }}>{piece}</div>;
      })}
    </AbsoluteFill>
  );
};

export const wobble = (seed: number, i: number, most: number): number => (rng(seed * 101 + i * 17 + 3)() - 0.5) * 2 * most;
export const inset = (b: Box, by: number): Box => ({ x: b.x + by, y: b.y + by, w: b.w - 2 * by, h: b.h - 2 * by });
export type { Tone };
