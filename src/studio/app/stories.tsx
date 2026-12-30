import React, { useState } from "react";
import { post, url, type Box } from "./api";
import { AutoText, Icon } from "./bits";

const PROMPTS = ["Something a kid actually said", "The day it all went wrong", "A first", "A last", "The trip", "The running joke", "What we ate too much of", "The thing that broke", "Who won the year, and why", "A number nobody would believe", "What we were scared of", "The song that was always on", "Something small worth keeping", "Who we missed", "An award somebody deserves"];

const Attach: React.FC<{ box: Box; has: string[]; pick: (ids: string[]) => void; close: () => void }> = ({ box, has, pick, close }) => (
  <div className="fixed inset-0 z-50 flex flex-col bg-tissue" role="dialog" aria-modal="true" aria-label="Pick pictures">
    <div className="flex items-center justify-between bg-box px-6 py-3.5"><h2 className="wide text-[24px]">Which pictures go with this?</h2><button type="button" className="btn btn-ink" onClick={close}>Done</button></div>
    <div className="flex flex-1 flex-wrap content-start gap-1.5 overflow-y-auto p-5">
      {box.media.filter((m) => !m.out).map((m) => { const on = has.includes(m.id); return <button key={m.id} type="button" aria-pressed={on} onClick={() => pick(on ? has.filter((x) => x !== m.id) : [...has, m.id])} className="relative" style={{ height: 150, width: (150 * m.width) / m.height }}><img src={url(box.slug, m.thumb)} loading="lazy" alt="" className="h-full w-full object-cover" />{on ? <span className="absolute inset-0 grid place-items-center ring-[6px] ring-inset ring-box"><span className="grid h-10 w-10 place-items-center bg-box"><Icon name="check" /></span></span> : null}</button>; })}
    </div>
  </div>
);

export const Stories: React.FC<{ box: Box }> = ({ box }) => {
  const { cards } = box.story;
  const [picking, setPicking] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const put = (next: typeof cards): void => { void post("story", { cards: next }); };
  const start = (prompt: string): void => { const id = Math.random().toString(36).slice(2, 8); setFresh(id); put([{ id, prompt, text: "", media: [], at: new Date().toISOString() }, ...cards]); };
  const media = new Map(box.media.map((m) => [m.id, m]));
  const card = cards.find((c) => c.id === picking);
  const left = PROMPTS.filter((p) => !cards.some((c) => c.prompt === p));
  return (
    <div>
      <h1 className="wide text-[40px]">Tell it like you'd tell a friend</h1>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn btn-box" onClick={() => start("Another one")}><Icon name="add" size={18} />Write anything</button>
        {left.map((p) => <button key={p} type="button" className="btn !font-medium" onClick={() => start(p)}>{p}</button>)}
      </div>
      <div className="mt-8 grid gap-5 xl:grid-cols-2">
        {cards.map((c) => (
          <article key={c.id} className="card flex flex-col p-5" style={{ backgroundImage: "linear-gradient(transparent 57px, #ff5714 57px, #ff5714 59px, transparent 59px)" }}>
            <div className="flex h-[38px] items-start justify-between gap-3"><h2 className="wide truncate text-[20px]">{c.prompt}</h2><button type="button" aria-label="Throw this card away" title="Throw this card away" onClick={() => { if (!c.text.trim() || confirm("Throw this card away?")) put(cards.filter((x) => x.id !== c.id)); }} className="grid h-8 w-8 shrink-0 place-items-center hover:bg-fold"><Icon name="out" size={16} /></button></div>
            <AutoText label={c.prompt} autoFocus={fresh === c.id} rows={4} value={c.text} className="mt-3 w-full bg-transparent text-[18px] leading-[1.5] outline-none" save={(text) => put(cards.map((x) => (x.id === c.id ? { ...x, text } : x)))} />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {c.media.map((id) => { const m = media.get(id); return m ? <img key={id} src={url(box.slug, m.thumb)} alt="" className="h-14" /> : null; })}
              {box.media.length ? <button type="button" className="px-1.5 py-1 font-semibold underline decoration-2 underline-offset-4 hover:bg-fold" onClick={() => setPicking(c.id)}>{c.media.length ? "Change pictures" : "Add pictures"}</button> : null}
            </div>
          </article>
        ))}
      </div>
      <label className="mt-10 block max-w-[640px]"><span className="wide mb-2 block text-[20px]">Who's going to watch it, and where?</span><AutoText label="Who's going to watch it, and where?" value={box.story.audience} rows={2} placeholder="All of us, on the couch, New Year's Eve. My mom will cry" save={(audience) => void post("story", { audience })} /></label>
      {card ? <Attach box={box} has={card.media} pick={(m) => put(cards.map((x) => (x.id === card.id ? { ...x, media: m } : x)))} close={() => setPicking(null)} /> : null}
    </div>
  );
};
