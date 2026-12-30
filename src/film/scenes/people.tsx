import React from "react";
import { AbsoluteFill } from "remotion";
import type { SceneOf } from "../../core/schema";
import { fit } from "../fit";
import { Backdrop, clamp, contain, EASE, mix, pop, Prints, prog, spread, type Box } from "../kit";
import { split, useAt } from "./shared";

export const PersonCard: React.FC<{ s: SceneOf<"person"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pics);
  const [picBox, side] = s.tall ? split({ ...s.area, y: s.area.y + 230, h: s.area.h - 230 }, "down", scene.facts.length ? 0.66 : 1, scene.facts.length ? 50 : 0) : split({ ...s.area, x: 80, w: s.W - 170 }, "across", 0.56, 90);
  const name: Box = s.tall ? { ...s.area, h: 210 } : { ...side, h: side.h * (scene.facts.length ? 0.4 : 1) };
  const facts: Box = s.tall ? side : { ...side, y: side.y + side.h * 0.46, h: side.h * 0.54 };
  const row = facts.h / Math.max(1, scene.facts.length);
  const from = s.beat(s.time.words ?? 2);
  const size = Math.min(...scene.facts.map((x) => fit(x.value, s.look.say, { w: facts.w, h: row * 0.56 }, 74, 1).size), 74);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Prints tiles={spread(s.found.map((p) => p.m), picBox, 30, s.look.border)} pics={scene.pics} at={s.at} />
      <s.look.Words text={scene.name} box={name} at={0} max={300} align={s.tall ? "center" : "left"} valign={s.tall || !scene.facts.length ? "middle" : "bottom"} />
      {scene.facts.map((x, i) => {
        const at = from + i * Math.max(6, s.beat(1) - s.beat(0));
        const y = facts.y + i * row;
        return (
          <React.Fragment key={x.label}>
            <s.look.Words text={x.label} box={{ x: facts.x, y, w: facts.w, h: row * 0.32 }} at={at} as="say" max={46} align={s.tall ? "center" : "left"} valign="bottom" color={s.soft} stagger={1} />
            <s.look.Words text={x.value} box={{ x: facts.x, y: y + row * 0.34, w: facts.w, h: row * 0.56 }} at={at + 3} as="say" max={size} align={s.tall ? "center" : "left"} valign="top" stagger={2} />
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

export const Award: React.FC<{ s: SceneOf<"award"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.nominees.map((n) => n.pic));
  const win = s.beat(s.time.hit ?? 2);
  const winner = scene.nominees.findIndex((n) => n.name === scene.winner);
  const title: Box = s.tall ? { ...s.area, h: 330 } : { ...s.area, h: 230, y: 64 };
  const row: Box = s.tall ? { ...s.area, y: s.area.y + 400, h: s.area.h - 440 } : { ...s.area, y: 340, h: s.H - 340 - 190 };
  const many = scene.nominees.length;
  const tiles = s.tall && many > 2 ? spread(s.found.map((p) => p.m), row, 120, s.look.border) : level(s.found.map((p) => p.m), row, 54, s.look.border);
  const [bigPic, bigName] = s.tall ? split({ ...s.area, y: s.area.y + 360, h: s.area.h - 360 }, "down", 0.74, 60) : split({ ...s.area, y: 330, h: s.H - 400 }, "across", 0.55, 100);
  const k = prog(s.f, win, 16, EASE.out);
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Confetti at={win} seed={s.seed} tone={s.tone} />
      <s.look.Words text={scene.award} box={title} at={0} max={s.tall ? 130 : 128} />
      {tiles.map((t, i) => {
        const n = scene.nominees[i];
        const f = s.found[i];
        if (!n || !f) return null;
        const won = i === winner;
        if (!won && s.f >= win + 10) return null;
        const to = contain(t.v, bigPic, s.look.border + 6);
        const at = many === 1 ? win : s.at[i] ?? 0;
        const tile = won && many > 1 ? { v: t.v, x: mix(t.x, to.x, k), y: mix(t.y, to.y, k), w: mix(t.w, to.w, k), h: mix(t.h, to.h, k) } : many === 1 ? to : t;
        return (
          <div key={n.name} style={{ opacity: won ? 1 : 1 - prog(s.f, win, 8), transform: won ? undefined : `translateY(${prog(s.f, win, 10, EASE.in) * 300}px)` }}>
            <s.look.Print tile={tile} at={at} index={i} pic={f.pic} dim={won ? 0 : clamp((s.f - win) / 8) * 0.6} />
            {many > 1 && s.f < win ? <s.look.Words text={n.name} box={{ x: t.x - 40, y: t.y + t.h + s.look.border + 18, w: t.w + 80, h: 78 }} at={at + 3} as="say" max={56} /> : null}
          </div>
        );
      })}
      {s.f >= win ? <s.look.Words text={scene.winner} box={bigName} at={win + 4} max={260} align={s.tall ? "center" : "left"} color={s.look.id === "gala" ? undefined : s.tone.a} /> : null}
    </AbsoluteFill>
  );
};
/** One row, one height: nominees must look equal. */
const level = <T extends { width: number; height: number }>(items: readonly T[], box: Box, gap: number, border: number) => {
  const sum = items.reduce((a, v) => a + v.width / v.height, 0);
  const g = gap + border * 2;
  const h = Math.min(box.h - border * 2, (box.w - g * (items.length - 1) - border * 2) / Math.max(0.1, sum));
  let x = box.x + (box.w - sum * h - g * (items.length - 1)) / 2;
  return items.map((v) => {
    const w = (h * v.width) / v.height;
    const t = { v, x, y: box.y + (box.h - h) / 2, w, h };
    x += w + g;
    return t;
  });
};

export const Top: React.FC<{ s: SceneOf<"top"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.items.flatMap((i) => (i.pic ? [i.pic] : [])));
  const n = scene.items.length;
  const pictured = s.found.length > 0;
  const title: Box = { ...s.area, h: s.tall ? 230 : 160, y: s.tall ? s.area.y : 64 };
  const rest: Box = { ...s.area, y: title.y + title.h + 40, h: s.area.y + s.area.h - title.y - title.h - 40 };
  const [list, side] = pictured ? split(rest, s.tall ? "down" : "across", s.tall ? 0.56 : 0.56, 90) : [{ ...rest, x: rest.x + (s.tall ? 0 : rest.w * 0.1), w: s.tall ? rest.w : rest.w * 0.8 }, rest];
  const step = Math.max(1, (timingStep(scene) ?? 2));
  const atOf = (i: number): number => s.beat((s.time.hit ?? 1) - i * step);
  const row = list.h / n;
  const rank = row * 1.05;
  const size = Math.min(...scene.items.map((it) => fit(it.text, s.look.say, { w: list.w - rank - 30, h: row * (it.detail ? 0.58 : 0.8) }, 92, 1).size));
  let k = 0;
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Confetti at={atOf(0)} seed={s.seed} tone={s.tone} />
      <s.look.Words text={scene.title} box={title} at={0} max={120} />
      {scene.items.map((it, i) => {
        const at = atOf(i);
        const first = i === 0;
        const y = list.y + i * row;
        const j = it.pic ? k++ : -1;
        const m = it.pic ? s.media(it.pic) : undefined;
        const next = i > 0 ? scene.items.slice(0, i).map((x, q) => (x.pic ? atOf(q) : Infinity)).filter((a) => a < Infinity).reduce((a, b) => Math.min(a, b), Infinity) : Infinity;
        return (
          <React.Fragment key={it.text}>
            {s.f >= at ? (
              <div style={{ position: "absolute", inset: 0, transform: `scale(${first ? 1 + 0.05 * (1 - pop(s.f, at, 9)) : 1})`, transformOrigin: `${list.x}px ${y + row / 2}px` }}>
                <s.look.Words text={String(i + 1)} box={{ x: list.x, y, w: rank * 0.8, h: row * 0.9 }} at={at} max={row * 0.82} color={first && s.look.id !== "gala" ? s.tone.a : undefined} />
                <s.look.Words text={it.text} box={{ x: list.x + rank, y, w: list.w - rank, h: row * (it.detail ? 0.6 : 0.92) }} at={at + 2} as="say" max={size} align="left" valign={it.detail ? "bottom" : "middle"} stagger={2} />
                {it.detail ? <s.look.Words text={it.detail} box={{ x: list.x + rank, y: y + row * 0.62, w: list.w - rank, h: row * 0.34 }} at={at + 5} as="say" max={46} align="left" valign="top" color={s.soft} stagger={1} /> : null}
              </div>
            ) : null}
            {m && it.pic && s.f < next + 8 ? <s.look.Print tile={contain(m, side, s.look.border + 6)} at={at} index={j} pic={it.pic} /> : null}
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
const timingStep = (scene: SceneOf<"top">): number | undefined => Math.max(1, Math.floor((scene.beats - 2) / scene.items.length));

export const Bars: React.FC<{ s: SceneOf<"bars"> }> = ({ s: scene }) => {
  const s = useAt(scene, []);
  const rows = [...scene.rows].sort((a, b) => b.value - a.value);
  const most = Math.max(1, ...rows.map((r) => r.value));
  const title: Box = { ...s.area, h: s.tall ? 260 : 180, y: s.tall ? s.area.y : 70 };
  const box: Box = { ...s.area, y: title.y + title.h + 60, h: s.area.y + s.area.h - title.y - title.h - 60 };
  const row = Math.min(box.h / rows.length, s.tall ? 250 : 190);
  const top = box.y + (box.h - row * rows.length) / 2;
  const label = s.tall ? box.w : 360;
  const land = s.beat(s.time.hit ?? 2);
  const from = s.beat(1);
  const width = (s.tall ? box.w : box.w - label - 40) - 230;
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Confetti at={land} seed={s.seed} tone={s.tone} />
      <s.look.Words text={scene.title} box={title} at={0} max={130} />
      {rows.map((r, i) => {
        // the others stop first; the winner keeps going
        const stop = i === 0 ? land : mix(land, from, 0.18 + (i / rows.length) * 0.2);
        const p = prog(s.f, from, stop - from, EASE.inOut);
        const y = top + i * row;
        const h = row * (s.tall ? 0.42 : 0.6);
        const bx = s.tall ? box.x : box.x + label + 40;
        const by = s.tall ? y + row * 0.44 : y + (row - h) / 2;
        const w = Math.max(6, (r.value / most) * width * p);
        return (
          <React.Fragment key={r.name}>
            <s.look.Words text={r.name} box={s.tall ? { x: box.x, y, w: box.w, h: row * 0.4 } : { x: box.x, y, w: label, h: row }} at={i * 3} as="say" max={76} align="left" />
            <div style={{ position: "absolute", left: bx, top: by, width: w, height: h, background: i === 0 ? s.tone.a : s.tone.b, boxShadow: "0 6px 0 rgba(0,0,0,.22)" }} />
            <s.look.Words text={`${Math.round(r.value * p).toLocaleString("en-US")}${scene.unit ? ` ${scene.unit}` : ""}`} box={{ x: bx + w + 24, y: by, w: 210, h }} at={-60} as="say" max={72} align="left" />
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
