import React from "react";
import { AbsoluteFill } from "remotion";
import type { SceneOf } from "../../core/schema";
import { Backdrop, canFill, clamp, contain, EASE, fills, mix, Picture, Prints, prog, quietBox, spread, wall, type Box } from "../kit";
import { split, useAt } from "./shared";

/** Fills the screen when the picture has the screen's shape; otherwise the whole picture on the look's own background. */
const Full: React.FC<{ s: ReturnType<typeof useAt>; i: number; box?: Box; index?: number; fill?: boolean }> = ({ s, i, box, index = i, fill }) => {
  const p = s.found[i];
  if (!p) return null;
  const at = s.at[i] ?? 0;
  if (!box && ((fill && canFill(p.m, s.W, s.H)) || fills(p.m, s.W, s.H))) {
    const flash = Math.exp(-(s.f - at) / 2.6);
    return (
      <AbsoluteFill>
        <Picture media={p.m} pic={p.pic} w={s.W} h={s.H} at={at} />
        {i > 0 || s.scene.type !== "hero" ? <AbsoluteFill style={{ background: "#fff", opacity: clamp(flash) * 0.75 }} /> : null}
      </AbsoluteFill>
    );
  }
  const room = box ?? { x: 70, y: 60, w: s.W - 140, h: s.H - 120 };
  return <s.look.Print tile={contain(p.m, room, s.look.border + 8)} at={at} index={index} pic={p.pic} />;
};

export const Opener: React.FC<{ s: SceneOf<"opener"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pics);
  const title = s.beat(s.time.hit ?? 0);
  if (s.f < title) {
    let i = 0;
    s.at.forEach((a, k) => { if (a <= s.f && k < s.found.length) i = k; });
    return (
      <AbsoluteFill>
        <Backdrop seed={s.seed + i} />
        <Full s={s} i={i} />
      </AbsoluteFill>
    );
  }
  const [top, strip] = split(s.area, "down", s.tall ? 0.56 : 0.64, 70);
  const [name, year] = split(top, "down", s.tall ? 0.62 : 0.56, 14);
  const row = spreadRow(s.found.slice(0, s.tall ? 6 : 7).map((x) => x.m), strip, s.look.border, s.tall ? 2 : 1);
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Confetti at={title} seed={s.seed} tone={s.tone} />
      <s.look.Words text={scene.title} box={name} at={title} max={s.tall ? 190 : 210} valign="bottom" />
      <s.look.Words text={scene.year} box={year} at={title + (s.beat(1) - s.beat(0))} max={s.tall ? 300 : 260} color={s.look.id === "gala" ? undefined : s.tone.a} />
      {row.map((t, i) => <s.look.Print key={t.v.id} tile={t} at={title + (s.beat(2) - s.beat(0)) + i * 3} index={i} pic={{ id: t.v.id }} still />)}
    </AbsoluteFill>
  );
};
/** One or two level rows of whole pictures. */
const spreadRow = <T extends { width: number; height: number }>(items: readonly T[], box: Box, border: number, rows: number) => {
  const gap = 26 + border * 2;
  const per = Math.ceil(items.length / rows);
  return Array.from({ length: rows }, (_, r) => {
    const set = items.slice(r * per, (r + 1) * per);
    const h = (box.h - gap * (rows - 1)) / rows - border * 2;
    const sum = set.reduce((a, v) => a + v.width / v.height, 0);
    const hh = Math.min(h, (box.w - gap * (set.length - 1) - border * 2) / Math.max(0.1, sum));
    let x = box.x + (box.w - sum * hh - gap * (set.length - 1)) / 2;
    return set.map((v) => {
      const w = (hh * v.width) / v.height;
      const t = { v, x, y: box.y + border + r * (h + gap) + (h - hh) / 2, w, h: hh };
      x += w + gap;
      return t;
    });
  }).flat();
};

export const Hero: React.FC<{ s: SceneOf<"hero"> }> = ({ s: scene }) => {
  const s = useAt(scene, [scene.pic]);
  const m = s.found[0]?.m;
  if (!m) return <Backdrop />;
  const at = s.beat(s.time.words ?? 1);
  if (!scene.line) return <AbsoluteFill><Backdrop /><Full s={s} i={0} fill={scene.fill} /></AbsoluteFill>;
  if ((scene.fill && canFill(m, s.W, s.H)) || fills(m, s.W, s.H)) {
    const box = quietBox(m, s.W, s.H, s.tall ? s.W - 220 : 720, s.tall ? 230 : 170, s.tall ? 110 : 120);
    if (s.tall) box.y = Math.min(box.y, s.H - 520);
    return (
      <AbsoluteFill>
        <Full s={s} i={0} fill={scene.fill} />
        <s.look.Plate box={box} at={at} tone={s.tone} />
        <s.look.Words text={scene.line} box={box} at={at + 3} as="say" max={s.tall ? 76 : 70} />
      </AbsoluteFill>
    );
  }
  const side = !s.tall && m.width / m.height < 1.2;
  const share = side ? clamp((m.width / m.height) * (s.area.h / s.area.w) + 0.05, 0.3, 0.6) : s.tall ? 0.76 : 0.82;
  const [pic, words] = split(side ? { x: 90, y: 60, w: s.W - 190, h: s.H - 120 } : { ...s.area, y: s.tall ? s.area.y : 54, h: s.tall ? s.area.h : s.H - 120 }, side ? "across" : "down", share, side ? 100 : 40);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Full s={s} i={0} box={pic} />
      <s.look.Words text={scene.line} box={words} at={at} as={side ? "display" : "say"} max={side ? 150 : s.tall ? 92 : 84} align={side ? "left" : "center"} />
    </AbsoluteFill>
  );
};

export const Spread: React.FC<{ s: SceneOf<"spread"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pics);
  const whole = { x: 76, y: s.tall ? 170 : 66, w: s.W - 152, h: s.tall ? s.H - 400 : s.H - 132 };
  const [box, words] = scene.line ? split(whole, "down", s.tall ? 0.82 : 0.84, 34) : [whole, whole];
  return (
    <AbsoluteFill>
      <Backdrop />
      <Prints tiles={spread(s.found.map((p) => p.m), box, 34, s.look.border)} pics={scene.pics} at={s.at} />
      {scene.line ? <s.look.Words text={scene.line} box={words} at={s.beat(1)} as="say" max={s.tall ? 84 : 78} /> : null}
    </AbsoluteFill>
  );
};

export const Chapter: React.FC<{ s: SceneOf<"chapter"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.pics);
  const first = s.at[0] ?? 0;
  const k = prog(s.f, first - 5, 12, EASE.inOut);
  // the name owns the screen, then makes room
  const big: Box = { ...s.area, y: s.area.y + s.area.h * 0.12, h: s.area.h * 0.76 };
  const small: Box = s.tall ? { ...s.area, h: 190 } : { x: 100, y: 54, w: s.W - 200, h: 150 };
  const pics: Box = s.tall ? { x: 76, y: 430, w: s.W - 152, h: s.H - 660 } : { x: 90, y: 236, w: s.W - 180, h: s.H - 300 };
  const box: Box = { x: mix(big.x, small.x, k), y: mix(big.y, small.y, k), w: mix(big.w, small.w, k), h: mix(big.h, small.h, k) };
  return (
    <AbsoluteFill>
      <Backdrop />
      <s.look.Words text={scene.name} box={box} at={0} max={460} />
      <Prints tiles={spread(s.found.map((p) => p.m), pics, 30, s.look.border)} pics={scene.pics} at={s.at} />
    </AbsoluteFill>
  );
};

export const Wall: React.FC<{ s: SceneOf<"wall"> }> = ({ s: scene }) => {
  const c = useAt(scene, scene.pics);
  const items = scene.pics.length ? c.found.map((x) => x.m) : c.all;
  const border = items.length > 60 ? 3 : 6;
  const tiles = React.useMemo(() => wall(items, { x: 36, y: 36, w: c.W - 72, h: c.H - 72 }, 8, border), [items, c.W, c.H, border]);
  // start on the picture nearest the middle, then pull back until everyone's in
  const star = tiles.reduce<(typeof tiles)[number] | undefined>((a, t) => {
    const d = (k: typeof t): number => Math.hypot(k.x + k.w / 2 - c.W / 2, k.y + k.h / 2 - c.H / 2) * (k.v.star ? 0.6 : 1);
    return !a || d(t) < d(a) ? t : a;
  }, undefined);
  const end = c.beat(c.time.hit ?? Math.max(1, scene.beats * 0.75));
  // everyone gets a good look at the whole wall before any words go over it
  const open = c.beat(Math.max(2, scene.beats * 0.42));
  const p = prog(c.f, c.beat(0.5), Math.max(10, open - c.beat(0.5)), EASE.inOut);
  const z0 = star ? Math.min((c.W * 0.86) / star.w, (c.H * 0.86) / star.h) : 1;
  const z = Math.exp(mix(Math.log(z0), 0, p));
  const cx = star ? mix(star.x + star.w / 2, c.W / 2, 1 - (z - 1) / Math.max(0.001, z0 - 1)) : c.W / 2;
  const cy = star ? mix(star.y + star.h / 2, c.H / 2, 1 - (z - 1) / Math.max(0.001, z0 - 1)) : c.H / 2;
  const dim = scene.line ? prog(c.f, end - 6, 16) * 0.62 : 0;
  const box: Box = { ...c.area, y: c.H * 0.3, h: c.H * 0.4 };
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ transform: `translate(${c.W / 2 - cx * z}px, ${c.H / 2 - cy * z}px) scale(${z})`, transformOrigin: "0 0" }}>
        {tiles.map((t) => {
          const near = t === star || items.length <= 40;
          return (
            <div key={t.v.id} style={{ position: "absolute", left: t.x, top: t.y, outline: `${border}px solid ${c.look.id === "gala" ? "#d7a548" : "#fff"}` }}>
              <Picture media={near ? t.v : { ...t.v, kind: "photo", src: t.v.thumb }} pic={{ id: t.v.id }} w={t.w} h={t.h} still />
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: c.tone.bg, opacity: dim }} />
      {scene.line ? <c.look.Words text={scene.line} box={box} at={end} max={200} /> : null}
    </AbsoluteFill>
  );
};
