import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { loadFonts } from "../../film/fonts";
import { clock, dropped, picked, post, send, useBox, type Box, type Sending } from "./api";
import { Bar, Icon } from "./bits";
import { FilmTab } from "./film";
import { People } from "./people";
import { Photos } from "./photos";
import { Sound } from "./sound";
import { Stories } from "./stories";

const TABS = ["Photos", "People", "Stories", "Sound", "Film"] as const;
type Tab = (typeof TABS)[number];
const hashTab = (): Tab => TABS.find((t) => t.toLowerCase() === location.hash.slice(1)) ?? "Photos";

const Start: React.FC<{ done?: () => void }> = ({ done }) => {
  const [family, setFamily] = useState("");
  const [year, setYear] = useState(String(new Date().getMonth() < 2 ? new Date().getFullYear() - 1 : new Date().getFullYear()));
  const [bad, setBad] = useState("");
  return (
    <div className="grid min-h-screen place-items-center bg-box p-6">
      <form className="w-full max-w-[640px] bg-white p-8 ring-[3px] ring-ink" onSubmit={(e) => { e.preventDefault(); post("new", { family: family.trim(), year: Number(year) }).then(() => done?.()).catch((x: unknown) => setBad(x instanceof Error ? x.message : String(x))); }}>
        <h1 className="wide text-[46px]">Whose year is it?</h1>
        <div className="mt-7 flex gap-3 max-sm:flex-col">
          <label className="flex-1"><span className="mb-1.5 block font-semibold">Family</span><input autoFocus required className="field !py-3 text-[20px]" placeholder="The Parkers" value={family} onChange={(e) => setFamily(e.target.value)} /></label>
          <label className="sm:w-[130px]"><span className="mb-1.5 block font-semibold">Year</span><input required inputMode="numeric" pattern="\d{4}" className="field !py-3 text-[20px]" value={year} onChange={(e) => setYear(e.target.value)} /></label>
        </div>
        {bad ? <p role="alert" className="mt-4 font-semibold text-lip">{bad}</p> : null}
        <button type="submit" className="btn btn-box mt-7 w-full py-3.5 text-[19px]">Open the box</button>
        {done ? <button type="button" className="btn mt-3 w-full" onClick={done}>Go back</button> : null}
      </form>
    </div>
  );
};

/** Claude's side of the table: what it's doing, what it asks, and the button that hands everything over. */
const Rail: React.FC<{ box: Box; sending: Sending }> = ({ box, sending }) => {
  const { desk } = box;
  const [text, setText] = useState("");
  const [other, setOther] = useState<Record<string, string>>({});
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  const end = useRef<HTMLDivElement>(null);
  const waiting = desk.handoff.count > desk.handoff.read;
  const slow = waiting && desk.handoff.at && Date.now() - Date.parse(desk.handoff.at) > 15000;
  const open = desk.questions.filter((q) => !q.answer);
  const talk = [...desk.messages.map((m) => ({ ...m, q: "" })), ...desk.questions.filter((q) => q.answer).map((q) => ({ id: q.id, from: "family" as const, text: q.answer ?? "", q: q.text, at: q.at }))].sort((a, b) => a.at.localeCompare(b.at));
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [talk.length, open.length]);
  const notes = desk.notes.filter((n) => !n.done).length;
  return (
    <aside className="flex min-h-0 flex-col border-l-2 border-ink bg-white max-lg:border-l-0 max-lg:border-t-2">
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <h2 className="wide text-[22px]">Claude</h2>
        {!talk.length && !open.length ? <p className="mt-3 text-[17px]">Drop your photos in, name the faces and tell me a few stories. Press the button when you want me to start.</p> : null}
        <div className="mt-4 grid gap-3">
          {talk.slice(-30).map((m) => <div key={m.id} className={m.from === "claude" ? "border-l-4 border-box pl-3 text-[17px]" : "ml-8 bg-fold p-3"}>{m.q ? <div className="mb-1 text-[15px] text-ash">{m.q}</div> : null}<div className="whitespace-pre-wrap">{m.text}</div></div>)}
          {open.map((q) => (
            <form key={q.id} className="bg-tissue p-4 ring-2 ring-ink" onSubmit={(e) => { e.preventDefault(); const a = other[q.id]?.trim(); if (a) void post("answer", { id: q.id, answer: a }); }}>
              <div className="text-[17px] font-semibold">{q.text}</div>
              <div className="mt-3 grid gap-2">{q.options.map((o) => <button key={o} type="button" className="btn !justify-start text-left" onClick={() => void post("answer", { id: q.id, answer: o })}>{o}</button>)}
                <div className="flex gap-2"><input aria-label={q.text} className="field" placeholder={q.options.length ? "Something else" : "Your answer"} value={other[q.id] ?? ""} onChange={(e) => setOther({ ...other, [q.id]: e.target.value })} /><button type="submit" className="btn btn-ink" disabled={!other[q.id]?.trim()}>Answer</button></div>
              </div>
            </form>
          ))}
          <div ref={end} />
        </div>
      </div>
      <div className="border-t-2 border-ink p-5">
        {sending ? <div className="mb-4"><Bar label={`Bringing in ${sending.total} files`} done={sending.bytes} total={Math.max(2, sending.all)} /></div> : desk.progress ? <div className="mb-4"><Bar label={desk.progress.label} done={desk.progress.done} total={desk.progress.total} /></div> : null}
        <form onSubmit={(e) => { e.preventDefault(); void post("handoff", { text: text.trim() }); setText(""); }}>
          <textarea aria-label="Tell Claude something" className="field resize-none" rows={2} placeholder="Tell Claude something" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} />
          <button type="submit" className="btn btn-box mt-3 w-full py-3.5 text-[18px]" disabled={Boolean(sending)}>{notes ? `Hand it to Claude with ${notes} note${notes === 1 ? "" : "s"}` : "Hand it to Claude"}</button>
        </form>
        {waiting ? <p className="mt-3 text-[15px] font-medium" role="status">{slow ? "Claude hasn't picked it up. Say “I handed it over” in your Claude chat." : "Handed over"}</p> : desk.handoff.count > 0 ? <p className="mt-3 flex items-center gap-1.5 text-[15px] font-medium text-ok" role="status"><Icon name="check" size={16} />Claude has it</p> : null}
      </div>
    </aside>
  );
};

const App: React.FC = () => {
  const { state, lost } = useBox();
  const [tab, setTab] = useState<Tab>(hashTab);
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState<Sending>(null);
  const [say, setSay] = useState("");
  const [starting, setStarting] = useState(false);
  const depth = useRef(0);
  useEffect(() => { void loadFonts(); const h = (): void => setTab(hashTab()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  const add = useCallback((items: ReturnType<typeof picked>) => {
    setSay("");
    send(items, setSending).then((n) => { if (!n && items.length) setSay("Those aren't photos, videos or songs."); }, (e: unknown) => { setSending(null); setSay(e instanceof Error ? e.message : String(e)); });
  }, []);
  useEffect(() => {
    const files = (e: DragEvent): boolean => Boolean(e.dataTransfer?.types.includes("Files"));
    const enter = (e: DragEvent): void => { if (files(e)) { e.preventDefault(); depth.current++; setOver(true); } };
    const move = (e: DragEvent): void => { if (files(e)) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; } };
    const leave = (): void => { if (--depth.current <= 0) { depth.current = 0; setOver(false); } };
    const drop = (e: DragEvent): void => { depth.current = 0; setOver(false); if (!e.dataTransfer || !files(e)) return; e.preventDefault(); void dropped(e.dataTransfer).then(add); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", move); window.addEventListener("dragleave", leave); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", move); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop); };
  }, [add]);
  const go = (t: Tab): void => { location.hash = t.toLowerCase(); setTab(t); window.scrollTo(0, 0); };
  if (!state) return lost ? <div className="grid min-h-screen place-items-center p-8 text-center text-[20px]">The studio is closed. Ask Claude to open it again.</div> : null;
  if (!state.slug) return <Start />;
  if (starting) return <Start done={() => { setStarting(false); go("Photos"); }} />;
  const badge: Partial<Record<Tab, number>> = { People: state.people.filter((p) => !p.name && !p.ignore && p.count >= 3).length, Sound: state.voice.filter((v) => !v.file).length };
  return (
    <div className="grid h-screen grid-cols-[minmax(0,1fr)_350px] grid-rows-[auto_minmax(0,1fr)] max-lg:h-auto max-lg:grid-cols-1">
      <header className="relative z-10 col-span-full flex items-end gap-8 border-b-[7px] border-lip bg-box px-7 pt-3 max-sm:flex-col max-sm:items-start max-sm:gap-1 max-sm:px-4">
        <div className="wide pb-3 text-[25px]">Shoebox</div>
        <nav className="flex min-w-0 gap-1 [scrollbar-width:none] max-sm:w-full max-sm:overflow-x-auto max-sm:overflow-y-hidden" aria-label="Sections">
          {TABS.map((t) => <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => go(t)} className={`relative -mb-[7px] flex items-center gap-2 px-5 pb-[17px] pt-2.5 text-[18px] font-bold max-sm:px-3 ${tab === t ? "bg-tissue" : "hover:bg-lip/25"}`}>{t}{badge[t] ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-[14px] text-white">{badge[t]}</span> : null}</button>)}
        </nav>
        <select aria-label="Which film" className="mb-3 ml-auto bg-white px-3 py-1.5 font-semibold max-sm:ml-0" value={state.slug} onChange={(e) => { if (e.target.value === "+") setStarting(true); else void post("use", { slug: e.target.value }); }}>{state.films.map((f) => <option key={f.slug} value={f.slug}>{f.family} {f.year}</option>)}<option value="+">Start a new film</option></select>
      </header>
      <main className="tissue min-w-0 overflow-y-auto px-8 py-8 max-sm:px-4" key={tab}>
        {lost ? <p role="alert" className="mb-5 bg-white p-4 font-semibold ring-2 ring-lip">The studio has closed. Ask Claude to open it again.</p> : null}
        {say ? <p role="alert" className="mb-5 bg-white p-4 font-semibold ring-2 ring-lip">{say}</p> : null}
        {tab === "Photos" ? <Photos box={state} add={add} /> : tab === "People" ? <People box={state} /> : tab === "Stories" ? <Stories box={state} /> : tab === "Sound" ? <Sound box={state} add={add} /> : <FilmTab box={state} />}
      </main>
      <Rail box={state} sending={sending} />
      {over ? <div className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-box/95"><div className="wide text-center text-[72px]">Let go anywhere</div></div> : null}
    </div>
  );
};
export { clock };

const el = document.getElementById("root");
if (el) createRoot(el).render(<App />);
