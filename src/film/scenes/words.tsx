import React from "react";
import { AbsoluteFill } from "remotion";
import type { SceneOf } from "../../core/schema";
import { Backdrop, contain, EASE, Prints, prog, spread, useFit, type Box } from "../kit";
import { split, useAt } from "./shared";

export const Line: React.FC<{ s: SceneOf<"line"> }> = ({ s: scene }) => {
  const s = useAt(scene, []);
  const words = scene.text.split(/\s+/).length;
  const step = Math.min(6, (s.beat(Math.min(scene.beats * 0.6, 4)) - s.beat(0)) / words);
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Words text={scene.text} box={{ ...s.area, x: s.area.x + 60, w: s.area.w - 120, y: s.area.y + s.area.h * 0.08, h: s.area.h * 0.84 }} at={0} max={s.tall ? 190 : 210} stagger={step} />
    </AbsoluteFill>
  );
};

const show = (v: number, s: SceneOf<"number">): string => `${s.prefix}${v.toLocaleString("en-US", { minimumFractionDigits: s.decimals, maximumFractionDigits: s.decimals })}${s.suffix}`;

export const Numbers: React.FC<{ s: SceneOf<"number"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pics);
  const land = s.beat(s.time.hit ?? 1);
  const v = scene.value * prog(s.f, 0, land, EASE.out);
  const whole: Box = s.found.length ? split(s.area, s.tall ? "down" : "across", s.tall ? 0.46 : 0.5, 70)[0] : { ...s.area, x: s.area.x + s.area.w * 0.06, w: s.area.w * 0.88 };
  const pics = split(s.area, s.tall ? "down" : "across", s.tall ? 0.46 : 0.5, 70)[1];
  const [num, words] = split(whole, "down", 0.6, 24);
  const size = useFit(show(scene.value, scene), s.look.display, num, 420, 1).size;
  const bump = 1 + 0.09 * Math.exp(-Math.max(0, s.f - land) / 5) * (s.f >= land ? 1 : 0);
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", inset: 0, transform: `scale(${bump})`, transformOrigin: `${num.x + num.w / 2}px ${num.y + num.h / 2}px` }}>
        <s.look.Words text={show(scene.decimals ? v : Math.round(v), scene)} box={num} at={-60} max={size} valign="bottom" />
      </div>
      <s.look.Words text={scene.line} box={words} at={s.beat(1)} as="say" max={s.tall ? 86 : 92} valign="top" />
      <Prints tiles={spread(s.found.map((p) => p.m), pics, 30, s.look.border)} pics={scene.pics} at={s.at} />
    </AbsoluteFill>
  );
};

export const Quote: React.FC<{ s: SceneOf<"quote"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pic ? [scene.pic] : []);
  const p = s.found[0];
  const upright = p ? p.m.width / p.m.height < 1.1 : false;
  const [a, b] = split({ ...s.area, x: s.area.x - 10, w: s.area.w + 10 }, s.tall ? "down" : "across", s.tall ? 0.52 : upright ? 0.4 : 0.52, 90);
  const box = p ? b : { ...s.area, x: s.area.x + s.area.w * 0.07, w: s.area.w * 0.86 };
  const [text, who] = split(box, "down", 0.82, 20);
  const count = scene.text.split(/\s+/).length;
  const from = s.beat(p ? 1 : 0);
  const step = Math.min(7, Math.max(2, (s.beat(scene.beats * 0.55) - from) / count));
  return (
    <AbsoluteFill>
      <Backdrop />
      {p ? <s.look.Print tile={contain(p.m, a, s.look.border + 6)} at={0} index={0} pic={p.pic} /> : null}
      <s.look.Words text={`“${scene.text}”`} box={text} at={from} max={s.tall ? 130 : 150} align={p && !s.tall ? "left" : "center"} valign={p && !s.tall ? "bottom" : "middle"} stagger={step} />
      <s.look.Words text={scene.who} box={who} at={Math.round(from + step * count) + 4} as="say" max={64} align={p && !s.tall ? "left" : "center"} valign="top" color={s.soft} />
    </AbsoluteFill>
  );
};

export const End: React.FC<{ s: SceneOf<"end"> }> = ({ s: scene }) => {
  const s = useAt(scene, []);
  const [a, b] = scene.line ? split(s.area, "down", 0.68, 30) : [s.area, s.area];
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Confetti at={0} seed={s.seed} tone={s.tone} />
      <s.look.Words text={scene.title} box={{ ...a, x: a.x + 60, w: a.w - 120 }} at={0} max={230} valign={scene.line ? "bottom" : "middle"} />
      {scene.line ? <s.look.Words text={scene.line} box={b} at={s.beat(2)} as="say" max={76} valign="top" /> : null}
    </AbsoluteFill>
  );
};
