import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filmFrames, place } from "../../core/clock";
import { FPS, sizeOf } from "../../core/schema";
import { FilmBundle, FilmView } from "../../film/Film";
import { LOOK } from "../../film/looks";
import { clock, post, url, type Box } from "./api";
import { Bar, Icon } from "./bits";

const useBundle = (slug: string, at: number): FilmBundle | undefined => {
  const [b, set] = useState<FilmBundle>();
  useEffect(() => { if (!at) return; let live = true; void fetch(`/films/${slug}/work/bundle.json?${at}`).then((r) => r.json()).then((j) => { const p = FilmBundle.safeParse(j); if (live && p.success) set(p.data); }, () => undefined); return () => { live = false; }; }, [slug, at]);
  return b;
};

/** A scene that breaks shows its own name and reason instead of a blank page. */
class Guard extends React.Component<{ children: React.ReactNode; again: unknown }, { bad: string }> {
  override state = { bad: "" };
  static getDerivedStateFromError(e: unknown): { bad: string } { return { bad: e instanceof Error ? e.message : String(e) }; }
  override componentDidUpdate(p: { again: unknown }): void { if (p.again !== this.props.again && this.state.bad) this.setState({ bad: "" }); }
  override render(): React.ReactNode { return this.state.bad ? <div className="grid aspect-video place-items-center bg-ink p-10 text-center text-white"><div><div className="wide text-[24px]">This version won't play</div><div className="mt-3 max-w-[60ch]">{this.state.bad}</div></div></div> : this.props.children; }
}

const Waiting: React.FC<{ box: Box }> = ({ box }) => {
  const steps: [string, boolean][] = [["Photos in the box", box.media.length > 0], ["Faces named", box.people.some((p) => p.name)], ["A story or two told", box.story.cards.some((c) => c.text.trim())], ["Handed to Claude", box.desk.handoff.count > 0]];
  return (
    <div className="max-w-[760px]">
      <h1 className="wide text-[40px]">Your film plays here</h1>
      <ul className="mt-7 grid gap-3">{steps.map(([t, ok]) => <li key={t} className="card flex items-center gap-4 p-4"><span className={`grid h-9 w-9 place-items-center rounded-full ${ok ? "bg-ok text-white" : "ring-2 ring-inset ring-[#aab5bc]"}`}>{ok ? <Icon name="check" size={20} /> : null}</span><span className="wide text-[20px]">{t}</span></li>)}</ul>
      {box.filmError ? <p role="alert" className="mt-6 bg-white p-4 font-semibold ring-2 ring-lip">{box.filmError}</p> : null}
    </div>
  );
};

export const FilmTab: React.FC<{ box: Box }> = ({ box }) => {
  const bundle = useBundle(box.slug, box.bundleAt);
  const player = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(0);
  const [text, setText] = useState("");
  const [bad, setBad] = useState("");
  const keep = useRef(0);
  const placed = useMemo(() => (bundle ? place(bundle.film, bundle.beats) : []), [bundle]);
  const ready = Boolean(bundle);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const on = (e: { detail: { frame: number } }): void => { keep.current = e.detail.frame; setFrame(e.detail.frame); };
    p.addEventListener("frameupdate", on);
    p.addEventListener("seeked", on);
    return () => { p.removeEventListener("frameupdate", on); p.removeEventListener("seeked", on); };
  }, [ready, bundle]);
  const seek = useCallback((f: number) => { player.current?.pause(); player.current?.seekTo(f); }, []);
  const run = (what: string, body: unknown): void => { setBad(""); post(what, body).catch((e: unknown) => setBad(e instanceof Error ? e.message : String(e))); };
  if (!box.film || !bundle) return <Waiting box={box} />;
  const { W, H } = sizeOf(bundle.film.format);
  const end = filmFrames(placed);
  const here = placed.findLast((p) => p.from <= frame) ?? placed[0];
  const look = LOOK[bundle.film.look];
  const notes = [...box.desk.notes].sort((a, b) => Number(a.done) - Number(b.done) || a.at - b.at);
  const tall = H > W;
  // the first thing they see of their film is its title, not a picture halfway through landing
  const cover = <Thumbnail component={FilmView} inputProps={bundle} durationInFrames={end} fps={FPS} compositionWidth={W} compositionHeight={H} frameToDisplay={Math.max(0, (placed[0]?.to ?? 1) - 12)} style={{ width: "100%", height: "100%" }} />;
  return (
    <div>
      <div className={`${tall ? "mx-auto max-w-[min(430px,44vh)]" : ""} bg-ink`}>
        <Guard again={bundle}><Player ref={player} component={FilmView} inputProps={bundle} durationInFrames={end} fps={FPS} compositionWidth={W} compositionHeight={H} initialFrame={Math.min(keep.current, end - 1)} renderPoster={() => cover} showPosterWhenUnplayed={frame === 0} controls clickToPlay spaceKeyToPlayOrPause numberOfSharedAudioTags={3} acknowledgeRemotionLicense style={{ width: "100%", display: "block" }} /></Guard>
      </div>
      <div className="mt-2 flex h-11 gap-[2px]" aria-label="Scenes">
        {placed.map((p) => { const t = look.tones[p.scene.tone] ?? look.tones[0]; const on = p === here; return <button key={p.scene.id} type="button" title={p.scene.id} onClick={() => seek(p.from + Math.min(20, Math.round((p.to - p.from) / 3)))} className="relative min-w-0 overflow-hidden px-1.5 text-left" style={{ flexGrow: p.to - p.from, flexBasis: 0, background: t.bg, color: t.ink, boxShadow: on ? "inset 0 -7px 0 #ff5714" : undefined }}><span className="slim block truncate text-[13px] font-semibold">{p.scene.id.replaceAll("-", " ")}</span>{box.desk.notes.filter((n) => !n.done && n.at * FPS >= p.from && n.at * FPS < p.to).map((n) => <span key={n.id} className="absolute bottom-1 h-3 w-3 rounded-full bg-white ring-2 ring-ink" style={{ left: `${((n.at * FPS - p.from) / (p.to - p.from)) * 90}%` }} />)}</button>; })}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!text.trim() || !here) return; run("note", { at: frame / FPS, scene: here.scene.id, text }); setText(""); }}>
        <span className="wide grid w-[84px] shrink-0 place-items-center bg-ink text-[19px] tabular-nums text-white">{clock(frame / FPS)}</span>
        <input aria-label={`A note at ${clock(frame / FPS)}`} className="field !py-3 text-[17px]" placeholder="What should change here?" value={text} onFocus={() => player.current?.pause()} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-ink shrink-0" disabled={!text.trim()}>Leave note</button>
      </form>
      {box.mixing ? <p className="mt-3 font-semibold" role="status">Claude changed the film. The new sound is on its way.</p> : null}
      {box.filmError || bad ? <p role="alert" className="mt-4 bg-white p-4 font-semibold ring-2 ring-lip">{bad || box.filmError}</p> : null}
      <div className="mt-9 grid gap-10 xl:grid-cols-2">
        <section>
          <h2 className="wide text-[26px]">Notes</h2>
          {!notes.length ? <p className="mt-3 text-ash">Pause anywhere and say what you'd change. Claude gets the exact moment.</p> : null}
          <ul className="mt-4 grid gap-3">{notes.map((n) => <li key={n.id} className="card p-4"><div className="flex items-start gap-3"><button type="button" onClick={() => seek(Math.round(n.at * FPS))} className="wide shrink-0 bg-fold px-2 py-1 text-[15px] tabular-nums hover:bg-box">{clock(n.at)}</button><p className={`min-w-0 flex-1 ${n.done ? "text-ash" : "font-medium"}`}>{n.text}</p>{n.done ? <Icon name="check" className="shrink-0 text-ok" /> : <button type="button" aria-label="Delete note" onClick={() => run("unnote", { id: n.id })} className="shrink-0 hover:bg-fold"><Icon name="out" size={16} /></button>}</div>{n.reply ? <p className="mt-2 border-l-4 border-box pl-3">{n.reply}</p> : null}</li>)}</ul>
        </section>
        <section>
          <h2 className="wide text-[26px]">Look</h2>
          <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Look">{Object.values(LOOK).map((l) => { const on = l.id === bundle.film.look; const t = l.tones[l.id === "letterboard" ? 1 : 0]; return <button key={l.id} type="button" role="radio" aria-checked={on} onClick={() => run("film", { look: l.id })} className={`relative aspect-[4/3] overflow-hidden ${on ? "ring-4 ring-ink ring-offset-2 ring-offset-tissue" : "hover:opacity-85"}`} style={{ background: t.bg }}><span className="absolute inset-0 grid place-items-center text-[21px]" style={l.id === "party" ? { fontFamily: "SB Dela", color: t.ink } : l.id === "gala" ? { fontFamily: "SB Playfair", fontWeight: 700, color: "#e9b552", letterSpacing: "0.08em", textTransform: "uppercase" } : { color: "#f8f5ec", letterSpacing: "0.06em", textTransform: "uppercase", fontWeight: 500, fontStretch: "87%", fontSize: 16 }}>{l.name}</span></button>; })}</div>
          <h2 className="wide mt-9 text-[26px]">Make the movie file</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn btn-box" disabled={box.rendering} onClick={() => run("render", { size: "hd", phone: false })}>For the TV</button>
            <button type="button" className="btn" disabled={box.rendering} onClick={() => run("render", { size: "4k", phone: false })}>For a 4K TV</button>
            <button type="button" className="btn" disabled={box.rendering} onClick={() => run("render", { size: "hd", phone: true })}>For phones</button>
          </div>
          {box.rendering ? <div className="mt-5"><Bar label={box.desk.progress?.label ?? "Starting"} done={box.desk.progress?.done ?? 0} total={box.desk.progress?.total ?? 1} /></div> : null}
          <ul className="mt-5 grid gap-3">{box.cuts.slice(0, 6).map((c) => <li key={c.name} className="card flex items-center gap-3 p-3"><div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.name}</div><div className="text-[15px] text-ash">{Math.round(c.bytes / 1e6)} MB, {new Date(c.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div></div><a className="btn" href={url(box.slug, `cuts/${c.name}`)} target="_blank" rel="noreferrer">Watch</a><button type="button" className="btn" onClick={() => run("reveal", { name: c.name })}>{box.mac ? "Show in Finder" : "Show file"}</button></li>)}</ul>
        </section>
      </div>
    </div>
  );
};
