import React, { useState } from "react";
import { post, url, type Box, type Face } from "./api";
import { AutoText, Icon } from "./bits";

const Name: React.FC<{ p: Face; names: string[] }> = ({ p, names }) => {
  const [v, set] = useState(p.name ?? "");
  const save = (): void => { if (v.trim() !== (p.name ?? "")) void post("person", { id: p.id, name: v }); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); const all = [...document.querySelectorAll<HTMLInputElement>("[data-name]")]; all[all.findIndex((x) => x.dataset.name === p.id) + 1]?.focus(); }}>
      <input data-name={p.id} list="names" aria-label="Who is this?" placeholder="Who is this?" value={v} onChange={(e) => set(e.target.value)} onBlur={save} className="field !px-2.5 !py-1.5 font-semibold" />
      <datalist id="names">{names.map((n) => <option key={n} value={n} />)}</datalist>
    </form>
  );
};

export const People: React.FC<{ box: Box }> = ({ box }) => {
  const [all, setAll] = useState(false);
  const [extra, setExtra] = useState("");
  const names = [...new Set(box.people.filter((p) => p.name && !p.ignore).map((p) => p.name ?? ""))];
  const faces = box.people.filter((p) => !p.ignore);
  const shown = faces.filter((p, i) => p.name || (all ? true : p.count > 1 && i < 24));
  const cast = [...names, ...box.story.members.map((m) => m.name).filter((n) => !names.includes(n))];
  const about = (name: string, text: string): void => { const rest = box.story.members.filter((m) => m.name !== name); void post("story", { members: [...rest, { id: name.toLowerCase(), name, about: text }] }); };
  return (
    <div>
      <h1 className="wide text-[40px]">Who's who</h1>
      {!shown.length ? <p className="mt-5 max-w-[60ch] text-[18px] text-ash">{box.media.length ? (box.faces ? "No faces found more than once yet. Pets and shy people can be added below." : "Claude still has to fetch the face finder. Ask for: ./box setup") : "Drop photos in first. The faces in them show up here."}</p> : null}
      <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-6">
        {shown.map((p) => (
          <div key={p.id} className="group relative">
            <img src={url(box.slug, `faces/${p.id}.jpg`)} alt={p.name ?? "A face to name"} className="aspect-square w-full bg-fold object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
            <button type="button" onClick={() => void post("person", { id: p.id, ignore: true })} className="absolute right-1.5 top-1.5 bg-white px-2 py-1 text-[14px] font-semibold opacity-0 hover:bg-fold focus:opacity-100 group-hover:opacity-100">Not family</button>
            <div className="mt-2"><Name key={p.name ?? ""} p={p} names={names} /></div>
            <div className="mt-1 text-[15px] text-ash">{p.count} {p.count === 1 ? "picture" : "pictures"}</div>
          </div>
        ))}
      </div>
      {!all && faces.length > shown.length ? <button type="button" className="btn mt-7" onClick={() => setAll(true)}>Show {faces.length - shown.length} more {faces.length - shown.length === 1 ? "face" : "faces"}</button> : null}
      <h2 className="wide mt-14 text-[28px]">What Claude should know about them</h2>
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        {cast.map((n) => { const f = faces.find((p) => p.name === n); return (
          <div key={n} className="card flex gap-4 p-4">
            {f ? <img src={url(box.slug, `faces/${f.id}.jpg`)} alt="" className="h-16 w-16 shrink-0 object-cover" /> : <div className="wide grid h-16 w-16 shrink-0 place-items-center bg-fold text-[26px]">{n[0]}</div>}
            <label className="min-w-0 flex-1"><span className="wide mb-1.5 block text-[19px]">{n}</span><AutoText label={`About ${n}`} rows={2} value={box.story.members.find((m) => m.name === n)?.about ?? ""} placeholder="7. Collects snails. Says “technically” a lot" save={(t) => about(n, t)} /></label>
          </div>
        ); })}
        <form className="flex items-center gap-2 p-4 ring-2 ring-inset ring-fold" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) about(extra.trim(), ""); setExtra(""); }}>
          <input aria-label="Add a pet or a person" className="field" placeholder="A pet, or anyone missing" value={extra} onChange={(e) => setExtra(e.target.value)} />
          <button type="submit" className="btn shrink-0" disabled={!extra.trim()}><Icon name="add" size={18} />Add</button>
        </form>
      </div>
    </div>
  );
};
