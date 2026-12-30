import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clock, picked, post, url, type Box, type Pic } from "./api";
import { AutoText, Icon } from "./bits";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type Show = "all" | "star" | "clip" | "out";

/** The sticker on the end of the box: what's in it, at a glance. */
export const EndLabel: React.FC<{ box: Box }> = ({ box }) => {
  const kept = box.media.filter((m) => !m.out);
  const cells: [string, string | number][] = [["Photos", kept.filter((m) => m.kind === "photo").length], ["Clips", kept.filter((m) => m.kind === "clip").length], ["Starred", kept.filter((m) => m.star).length], ["People", new Set(box.people.filter((p) => p.name && !p.ignore).map((p) => p.name)).size], ["Stories", box.story.cards.filter((c) => c.text.trim()).length]];
  let h = 7;
  const bars = [...`${box.slug}${box.slug}`].flatMap((c) => { h = (h * 31 + c.charCodeAt(0)) % 9973; return [1 + (h % 3), 1 + ((h >> 3) % 3)]; }).slice(0, 46);
  return (
    <div className="card flex w-full max-w-[660px] items-stretch divide-x-2 divide-ink text-ink ring-2 ring-ink">
      <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
        <h1 className="wide truncate text-[30px]">{box.story.family}</h1>
        <div className="mt-3 flex gap-5">{cells.map(([k, v]) => <div key={k}><div className="wide text-[21px] tabular-nums">{v.toLocaleString()}</div><div className="slim text-[14px] font-medium">{k}</div></div>)}</div>
      </div>
      <div className="flex w-[132px] shrink-0 flex-col items-center justify-between p-3">
        <div className="wide text-[34px] tabular-nums">{box.story.year}</div>
        <div className="flex h-10 items-stretch" aria-hidden>{bars.map((w, i) => <div key={i} style={{ width: w }} className={i % 2 ? "" : "bg-ink"} />)}</div>
      </div>
    </div>
  );
};

const Tile: React.FC<{ m: Pic; slug: string; open: () => void; i: number }> = React.memo(({ m, slug, open, i }) => {
  const a = m.width / m.height;
  return (
    <div className="group relative overflow-hidden bg-fold" style={{ flexGrow: a * 100, flexBasis: a * 190, aspectRatio: a, maxWidth: a * 330 }}>
      <button type="button" className="block h-full w-full" onClick={open} aria-label={m.caption ?? m.what ?? m.name}>
        <img src={url(slug, m.thumb)} loading={i < 30 ? "eager" : "lazy"} decoding="async" alt="" className={`h-full w-full object-cover ${m.out ? "opacity-35 grayscale" : ""}`} />
      </button>
      {m.kind === "clip" ? <span className="slim pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1 bg-ink/80 px-1.5 py-0.5 text-[13px] font-semibold text-white"><Icon name="play" size={12} fill />{clock(m.seconds ?? 0)}</span> : null}
      {m.caption ? <span className="pointer-events-none absolute bottom-1.5 right-1.5 bg-white p-1 text-ink"><Icon name="note" size={14} /></span> : null}
      <div className={`absolute right-1.5 top-1.5 flex gap-1 transition-opacity ${m.star ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
        {!m.star ? <button type="button" aria-label={m.out ? "Put back" : "Leave out"} title={m.out ? "Put back" : "Leave out"} onClick={() => void post("media", { ids: [m.id], out: !m.out })} className="grid h-8 w-8 place-items-center bg-white text-ink hover:bg-fold"><Icon name={m.out ? "back" : "out"} size={17} /></button> : null}
        {!m.out ? <button type="button" aria-label={m.star ? "Remove star" : "Must be in the film"} title={m.star ? "Remove star" : "Must be in the film"} aria-pressed={Boolean(m.star)} onClick={() => void post("media", { ids: [m.id], star: !m.star })} className={`grid h-8 w-8 place-items-center ${m.star ? "bg-star text-ink" : "bg-white text-ink hover:bg-star"}`}><Icon name="star" size={18} fill /></button> : null}
      </div>
    </div>
  );
});

const Light: React.FC<{ box: Box; list: Pic[]; at: number; go: (i: number | null) => void }> = ({ box, list, at, go }) => {
  const m = list[at];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLTextAreaElement) { if (e.key === "Escape") e.target.blur(); return; }
      if (e.key === "Escape") go(null);
      if (e.key === "ArrowRight") go(Math.min(list.length - 1, at + 1));
      if (e.key === "ArrowLeft") go(Math.max(0, at - 1));
      if (m && e.key === "s") void post("media", { ids: [m.id], star: !m.star });
      if (m && e.key === "x") void post("media", { ids: [m.id], out: !m.out });
    };
    window.addEventListener("keydown", key);
    ref.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", key);
  }, [at, list.length, m, go]);
  if (!m) return null;
  const names = new Map(box.people.map((p) => [p.id, p.name]));
  const who = [...new Set(m.faces.flatMap((f) => (f.person ? [names.get(f.person)] : [])).filter((n) => n !== undefined))];
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={m.name} className="fixed inset-0 z-50 flex bg-ink outline-none max-lg:flex-col">
      <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center p-6">
        {m.kind === "clip" ? <video key={m.id} src={url(box.slug, m.src)} controls autoPlay className="max-h-full max-w-full" /> : <img key={m.id} src={url(box.slug, m.src)} alt={m.caption ?? ""} className="max-h-full max-w-full object-contain" />}
        {at > 0 ? <button type="button" aria-label="Previous" onClick={() => go(at - 1)} className="absolute left-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center bg-white hover:bg-fold"><Icon name="left" /></button> : null}
        {at < list.length - 1 ? <button type="button" aria-label="Next" onClick={() => go(at + 1)} className="absolute right-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center bg-white hover:bg-fold"><Icon name="right" /></button> : null}
      </div>
      <aside className="tissue flex w-[360px] shrink-0 flex-col gap-5 overflow-y-auto p-6 max-lg:w-full">
        <div className="flex items-start justify-between gap-3">
          <div><div className="wide text-[22px]">{m.takenAt ? new Date(m.takenAt).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : "No date"}</div>{who.length ? <div className="mt-1 text-ash">{who.join(", ")}</div> : null}</div>
          <button type="button" aria-label="Close" onClick={() => go(null)} className="grid h-10 w-10 shrink-0 place-items-center bg-white ring-[1.5px] ring-ink hover:bg-fold"><Icon name="out" size={18} /></button>
        </div>
        <label className="block"><span className="mb-1.5 block font-semibold">What's going on here?</span><AutoText key={m.id} label="What's going on here?" value={m.caption ?? ""} rows={4} save={(caption) => void post("media", { ids: [m.id], caption })} /></label>
        <div className="flex gap-2">
          <button type="button" className={`btn flex-1 ${m.star ? "!bg-star" : ""}`} aria-pressed={Boolean(m.star)} onClick={() => void post("media", { ids: [m.id], star: !m.star })}><Icon name="star" size={18} fill />{m.star ? "Must be in" : "Star it"}</button>
          <button type="button" className="btn flex-1" onClick={() => void post("media", { ids: [m.id], out: !m.out })}><Icon name={m.out ? "back" : "out"} size={17} />{m.out ? "Put back" : "Leave out"}</button>
        </div>
      </aside>
    </div>
  );
};

/** Nothing in it yet: the open box, waiting. */
const Empty: React.FC<{ add: (i: ReturnType<typeof picked>) => void }> = ({ add }) => {
  const files = useRef<HTMLInputElement>(null);
  const dir = useRef<HTMLInputElement>(null);
  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col items-center pt-6">
      <div className="relative h-[330px] w-full max-w-[720px]" aria-hidden>
        <div className="absolute inset-x-[6%] top-[60px] h-[150px] bg-lip" style={{ clipPath: "polygon(7% 0, 93% 0, 100% 100%, 0 100%)" }} />
        <div className="absolute inset-x-[9%] top-[74px] h-[140px]" style={{ clipPath: "polygon(6% 12%, 14% 0, 24% 14%, 37% 2%, 48% 16%, 61% 0, 72% 13%, 86% 1%, 95% 14%, 100% 100%, 0 100%)", backgroundColor: "#fff" }} />
        {[["#2f1fe0", 19, -9, 26, 150, 108], ["#ffc526", 37, 5, 2, 116, 150], ["#0b7a4b", 53, -4, 20, 160, 116], ["#ff8dc4", 71, 10, 8, 112, 144]].map(([c, x, r, y, w, h], i) => (
          <div key={i} className="drop-in absolute bg-white p-2 shadow-lg" style={{ left: `${x}%`, top: Number(y), width: Number(w), height: Number(h), rotate: `${r}deg`, animationDelay: `${200 + i * 110}ms` }}>
            <svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid slice" className="h-full w-full" style={{ background: String(c) }}><circle cx={i % 2 ? 72 : 28} cy="22" r="11" fill="#fff" opacity="0.9" /><path d={i % 2 ? "M0 70L34 34l22 20 18-14 26 30z" : "M0 70c20-34 44-26 58-14s28 2 42-6v20z"} fill="#14181b" opacity="0.28" /></svg>
          </div>
        ))}
        <div className="absolute inset-x-0 top-[178px] h-[152px] bg-box shadow-[0_18px_30px_-16px_rgb(90_30_0/0.6)]"><div className="absolute right-[7%] top-[26px] h-[84px] w-[190px] bg-white ring-2 ring-ink"><div className="flex h-full"><div className="flex-1 border-r-2 border-ink p-2.5"><div className="h-3 w-4/5 bg-ink" /><div className="mt-2.5 h-2 w-1/2 bg-fold" /><div className="mt-1.5 h-2 w-2/3 bg-fold" /></div><div className="wide grid w-[64px] place-items-center text-[22px]">?</div></div></div></div>
      </div>
      <h1 className="wide mt-9 text-center text-[52px]">Tip the whole year in</h1>
      <p className="mt-4 max-w-[52ch] text-center text-[18px] text-ash">Drag photos and videos anywhere onto this page. Folders work. Nothing leaves your Mac except the pictures Claude looks at.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-box px-6 py-3 text-[18px]" onClick={() => files.current?.click()}>Choose photos</button>
        <button type="button" className="btn px-6 py-3 text-[18px]" onClick={() => dir.current?.click()}>Choose a folder</button>
      </div>
      <input ref={files} type="file" multiple hidden accept="image/*,video/*,audio/*,.heic,.heif,.mov" onChange={(e) => add(picked(e.target.files))} />
      <input ref={(el) => { dir.current = el; el?.setAttribute("webkitdirectory", ""); }} type="file" multiple hidden onChange={(e) => add(picked(e.target.files))} />
    </div>
  );
};

export const Photos: React.FC<{ box: Box; add: (i: ReturnType<typeof picked>) => void }> = ({ box, add }) => {
  const [show, setShow] = useState<Show>("all");
  const [open, setOpen] = useState<string | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const list = useMemo(() => box.media.filter((m) => (show === "out" ? m.out : !m.out && (show === "all" || (show === "star" ? m.star : m.kind === "clip")))), [box.media, show]);
  const groups = useMemo(() => {
    const g = new Map<string, Pic[]>();
    for (const m of list) { const y = m.takenAt?.slice(0, 4); const k = m.dateFrom === "file" || !m.takenAt ? "No date" : `${MONTHS[Number(m.takenAt.slice(5, 7)) - 1] ?? ""}${y && Number(y) !== box.story.year ? ` ${y}` : ""}`; g.set(k, [...(g.get(k) ?? []), m]); }
    return [...g];
  }, [list, box.story.year]);
  const at = list.findIndex((m) => m.id === open);
  const go = useCallback((i: number | null) => setOpen(i === null ? null : list[i]?.id ?? null), [list]);
  if (!box.media.length) return <Empty add={add} />;
  const tabs: [Show, string][] = [["all", "Everything"], ["star", "Starred"], ["clip", "Clips"], ["out", "Left out"]];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-5"><EndLabel box={box} /><button type="button" className="btn" onClick={() => files.current?.click()}><Icon name="add" size={18} />Add more</button></div>
      <input ref={files} type="file" multiple hidden accept="image/*,video/*,audio/*,.heic,.heif,.mov" onChange={(e) => { add(picked(e.target.files)); e.target.value = ""; }} />
      <div className="mt-7 flex gap-1" role="tablist" aria-label="Which pictures">{tabs.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)} className={`px-3.5 py-2 font-semibold ${show === k ? "bg-ink text-white" : "hover:bg-fold"}`}>{t}</button>)}</div>
      {!list.length ? <p className="mt-12 text-center text-[18px] text-ash">{show === "star" ? "Star the pictures that have to be in the film." : show === "out" ? "Nothing left out." : "No clips in the box."}</p> : null}
      {groups.map(([name, ms]) => (
        <section key={name} className="mt-8" style={{ contentVisibility: "auto", containIntrinsicSize: "auto 600px" }}>
          <h2 className="wide mb-3 text-[24px]">{name}</h2>
          <div className="flex flex-wrap gap-1.5">{ms.map((m, i) => <Tile key={m.id} m={m} slug={box.slug} i={i} open={() => setOpen(m.id)} />)}<div className="grow-[999]" /></div>
        </section>
      ))}
      {open && at >= 0 ? <Light box={box} list={list} at={at} go={go} /> : null}
    </div>
  );
};
