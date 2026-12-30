/** The true part of a Wrapped: what the photos themselves say about the year. */
import type { Media, Person } from "../core/schema";

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const most = <K,>(xs: readonly K[]): [K, number][] => { const m = new Map<K, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const stats = (items: readonly Media[], people: readonly Person[], year: number) => {
  const all = items.filter((m) => !m.screenshot);
  // a file's own timestamp is when it was copied, not when it happened
  const dated = all.filter((m) => m.takenAt?.startsWith(String(year)) && m.dateFrom !== "file");
  const at = (m: Media): string => m.takenAt ?? "";
  const byDay = most(dated.map((m) => at(m).slice(0, 10)));
  const byMonth = MONTHS.map((name, i) => ({ month: name, count: dated.filter((m) => Number(at(m).slice(5, 7)) === i + 1).length }));
  const clock = dated.filter((m) => m.dateFrom === "camera").map((m) => ({ m, h: Number(at(m).slice(11, 13)) + Number(at(m).slice(14, 16)) / 60 }));
  // a day runs from 5 in the morning: 1:40 am is late, not early
  const late = [...clock].sort((a, b) => ((b.h + 19) % 24) - ((a.h + 19) % 24))[0];
  const early = [...clock].sort((a, b) => ((a.h + 19) % 24) - ((b.h + 19) % 24))[0];
  const named = new Map<string, Set<string>>();
  const label = new Map(people.filter((p) => p.name && !p.ignore).map((p) => [p.id, p.name ?? ""]));
  for (const m of all) for (const f of m.faces) { const n = f.person ? label.get(f.person) : undefined; if (n) named.set(n, (named.get(n) ?? new Set()).add(m.id)); }
  const where = dated.flatMap((m) => (m.lat !== undefined && m.lon !== undefined ? [{ id: m.id, lat: m.lat, lon: m.lon, at: at(m) }] : []));
  // home is the half-degree square most days were spent in
  const cell = (p: { lat: number; lon: number }): string => `${Math.round(p.lat * 2) / 2},${Math.round(p.lon * 2) / 2}`;
  const homeCell = most([...new Set(where.map((p) => `${p.at.slice(0, 10)}|${cell(p)}`))].map((x) => x.split("|")[1] ?? ""))[0]?.[0];
  const homes = where.filter((p) => cell(p) === homeCell);
  const home = homes.length ? { lat: homes.reduce((a, p) => a + p.lat, 0) / homes.length, lon: homes.reduce((a, p) => a + p.lon, 0) / homes.length } : undefined;
  const trips: { lat: number; lon: number; from: string; to: string; photos: number; kmFromHome: number; id: string }[] = [];
  if (home) for (const p of where) {
    const d = km(home, p);
    if (d < 60) continue;
    const t = trips[trips.length - 1];
    if (t && km(t, p) < 60 && (Date.parse(p.at) - Date.parse(t.to)) / 864e5 < 4) { t.to = p.at; t.photos++; } else trips.push({ lat: p.lat, lon: p.lon, from: p.at, to: p.at, photos: 1, kmFromHome: Math.round(d), id: p.id });
  }
  let travelled = 0;
  for (let i = 1; i < where.length; i++) { const a = where[i - 1], b = where[i]; if (a && b) { const d = km(a, b); if (d > 5) travelled += d; } }
  const days = new Set(dated.map((m) => at(m).slice(0, 10)));
  const show = (m?: Media): { id: string; at: string } | undefined => (m ? { id: m.id, at: at(m) } : undefined);
  return {
    year,
    photos: all.filter((m) => m.kind === "photo").length, clips: all.filter((m) => m.kind === "clip").length,
    minutesFilmed: Math.round(all.reduce((a, m) => a + (m.seconds ?? 0), 0) / 6) / 10,
    datedThisYear: dated.length, daysWithAPhoto: days.size,
    busiestDay: byDay[0] ? { day: byDay[0][0], count: byDay[0][1] } : undefined, byMonth,
    latest: show(late?.m), earliest: show(early?.m),
    mostPhotographed: [...named].map(([name, s]) => ({ name, photos: s.size })).sort((a, b) => b.photos - a.photos),
    home, trips: trips.sort((a, b) => b.kmFromHome - a.kmFromHome).slice(0, 12).map((t) => ({ ...t, milesFromHome: Math.round(t.kmFromHome * 0.6214) })),
    milesTravelledAtLeast: Math.round(travelled * 0.6214),
    unnamedPeople: people.filter((p) => !p.name && !p.ignore && p.count >= 3).length,
  };
};
