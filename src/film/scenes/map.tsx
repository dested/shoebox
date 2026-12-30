import React, { useMemo } from "react";
import { geoGraticule10, geoMercator, geoPath } from "d3-geo";
import { AbsoluteFill } from "remotion";
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-50m.json";
import type { SceneOf } from "../../core/schema";
import { Backdrop, contain, pop, prog, type Box } from "../kit";
import { stopBeats } from "../timing";
import { useAt } from "./shared";

const countries = feature(atlas, atlas.objects.countries);

export const Places: React.FC<{ s: SceneOf<"map"> }> = ({ s: scene }) => {
  const s = useAt(scene, scene.stops.flatMap((x) => (x.pic ? [x.pic] : [])));
  const pictured = s.found.length > 0;
  const title: Box = s.tall ? { ...s.area, h: 220 } : { x: 100, y: 64, w: s.W - 200, h: 140 };
  const map: Box = s.tall ? { x: 110, y: 460, w: s.W - 220, h: pictured ? 700 : 1100 } : { x: 160, y: 270, w: pictured ? s.W * 0.52 : s.W - 320, h: s.H - 380 };
  const side: Box = s.tall ? { x: 110, y: 1220, w: s.W - 220, h: 420 } : { x: s.W * 0.66, y: 250, w: s.W * 0.29, h: s.H - 340 };
  const { land, lines, spots } = useMemo(() => {
    // never closer than about 12 degrees: a single town still shows where in the world it is
    const lats = scene.stops.map((x) => x.lat);
    const lons = scene.stops.map((x) => x.lon);
    const mid = [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2] as const;
    const half = Math.max(6, (Math.max(...lons) - Math.min(...lons)) / 2, (Math.max(...lats) - Math.min(...lats)) / 2);
    const corners = { type: "MultiPoint" as const, coordinates: [...scene.stops.map((x) => [x.lon, x.lat]), [mid[0] - half, mid[1]], [mid[0] + half, mid[1]], [mid[0], Math.max(-80, mid[1] - half * 0.7)], [mid[0], Math.min(80, mid[1] + half * 0.7)]] };
    const proj = geoMercator().fitExtent([[map.x, map.y], [map.x + map.w, map.y + map.h]], corners).clipExtent([[-20, -20], [s.W + 20, s.H + 20]]);
    const path = geoPath(proj);
    return { land: path(countries) ?? "", lines: path(geoGraticule10()) ?? "", spots: scene.stops.map((x) => { const p = proj([x.lon, x.lat]); return { x: p?.[0] ?? 0, y: p?.[1] ?? 0 }; }) };
  }, [scene.stops, map.x, map.y, map.w, map.h, s.W, s.H]);
  const at = stopBeats(scene.beats, scene.stops.length).map((b) => s.beat(b));
  let last = 0;
  at.forEach((a, i) => { if (a <= s.f) last = i; });
  let shown = -1;
  scene.stops.forEach((x, i) => { if (x.pic && i <= last && (at[i] ?? 0) <= s.f) shown = i; });
  const picture = scene.stops[shown];
  const m = picture?.pic ? s.media(picture.pic) : undefined;
  return (
    <AbsoluteFill>
      <Backdrop />
      <svg width={s.W} height={s.H} style={{ position: "absolute", inset: 0, clipPath: s.look.id === "letterboard" ? "inset(30px)" : undefined }}>
        <rect width={s.W} height={s.H} fill={s.tone.bg} opacity={0.8} />
        <path d={lines} fill="none" stroke={s.tone.ink} strokeOpacity={0.07} strokeWidth={2} />
        <path d={land} fill={s.look.id === "party" ? s.tone.ink : s.tone.a} fillOpacity={s.look.id === "party" ? 0.3 : 0.24} stroke={s.tone.bg} strokeWidth={2.5} strokeLinejoin="round" opacity={prog(s.f, 0, 14)} />
        {spots.slice(1).map((p, i) => {
          const a = spots[i];
          if (!a) return null;
          const d = Math.hypot(p.x - a.x, p.y - a.y);
          const cx = (a.x + p.x) / 2 + (p.y - a.y) * 0.16;
          const cy = (a.y + p.y) / 2 - Math.abs(p.x - a.x) * 0.2 - 10;
          const start = at[i] ?? 0;
          const k = prog(s.f, start + 5, Math.max(4, (at[i + 1] ?? 0) - start - 4));
          return k > 0 ? <path key={i} d={`M${a.x} ${a.y}Q${cx} ${cy} ${p.x} ${p.y}`} fill="none" stroke={s.tone.a} strokeWidth={8} strokeLinecap="round" pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - k} opacity={d < 3 ? 0 : 1} /> : null;
        })}
        {spots.map((p, i) => {
          const k = pop(s.f, at[i] ?? 0, 10);
          return k > 0 ? <g key={i} transform={`translate(${p.x} ${p.y}) scale(${k})`}><circle r={23} fill={s.tone.bg} /><circle r={17} fill={s.tone.a} /><circle r={6} fill={s.tone.bg} /></g> : null;
        })}
      </svg>
      <s.look.Words text={scene.title} box={title} at={0} max={120} />
      {scene.stops.map((x, i) => {
        const p = spots[i];
        if (!p || s.f < (at[i] ?? 0)) return null;
        const left = p.x > map.x + map.w * 0.62;
        const crowd = spots.slice(0, i).filter((q) => Math.abs(q.y - p.y) < 44 && Math.abs(q.x - p.x) < 260).length;
        const w = 420;
        return <s.look.Words key={x.name + i} text={x.name} box={{ x: left ? p.x - w - 30 : p.x + 30, y: p.y - 34 + crowd * 50, w, h: 68 }} at={at[i] ?? 0} as="say" max={56} align={left ? "center" : "left"} stagger={2} />;
      })}
      {m && picture?.pic ? <s.look.Print key={shown} tile={contain(m, side, s.look.border + 6)} at={at[shown] ?? 0} index={shown} pic={picture.pic} /> : null}
    </AbsoluteFill>
  );
};
