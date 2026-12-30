import React, { useEffect, useRef, useState } from "react";
import type { VoiceLine } from "../../core/schema";
import { picked, post, url, type Box } from "./api";
import { Icon } from "./bits";

const Recorder: React.FC<{ l: VoiceLine; slug: string }> = ({ l, slug }) => {
  const [on, setOn] = useState(false);
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const go = async (): Promise<void> => {
    if (on) { stop.current?.(); return; }
    setBad("");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } }); } catch { setBad("The browser can't use the microphone. Allow it in the address bar, then try again."); return; }
    const rec = new MediaRecorder(stream);
    const parts: Blob[] = [];
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let raf = 0;
    const meter = (): void => { an.getFloatTimeDomainData(buf); setLevel(Math.min(1, Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length) * 7)); raf = requestAnimationFrame(meter); };
    meter();
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = async () => {
      cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); void ctx.close(); setOn(false); setLevel(0); setBusy(true);
      const r = await fetch(`/api/voice/${l.id}`, { method: "PUT", body: new Blob(parts) }).catch(() => undefined);
      if (!r?.ok) setBad(((await r?.json().catch(() => ({}))) as { error?: string } | undefined)?.error ?? "That take didn't save. Try again.");
      setBusy(false);
    };
    stop.current = () => { if (rec.state !== "inactive") rec.stop(); };
    rec.start();
    setOn(true);
  };
  return (
    <div className="card flex items-center gap-5 p-5">
      <button type="button" onClick={() => void go()} disabled={busy} aria-label={on ? "Stop" : `Record ${l.who}`} className={`relative grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full ${on ? "bg-ink text-white" : "bg-box text-ink hover:bg-[#ff6a2e]"}`}>
        {on ? <span className="absolute inset-0 rounded-full ring-box" style={{ boxShadow: `0 0 0 ${4 + level * 22}px rgb(255 87 20 / 0.35)` }} /> : null}
        <Icon name={on ? "stop" : "mic"} size={28} fill={on} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="wide text-[24px]">“{l.text}”</div>
        <div className="mt-1 text-ash"><b className="text-ink">{l.who}</b>{l.direction ? `, ${l.direction}` : ""}</div>
        {bad ? <div role="alert" className="mt-2 font-semibold text-lip">{bad}</div> : null}
        {busy ? <div className="mt-2 font-semibold">Saving</div> : l.file ? <audio key={l.file} src={url(slug, l.file)} controls className="mt-3 h-9 w-full max-w-[360px]" /> : null}
      </div>
    </div>
  );
};

export const Sound: React.FC<{ box: Box; add: (i: ReturnType<typeof picked>) => void }> = ({ box, add }) => {
  const file = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const song = box.film?.music.kind === "song" ? box.film.music.file : box.story.song;
  const Row: React.FC<{ on: boolean; pick: () => void; title: string; children?: React.ReactNode }> = ({ on, pick, title, children }) => (
    <div className={`card flex items-center gap-4 p-4 ${on ? "ring-[3px] ring-ink" : ""}`}>
      <button type="button" role="radio" aria-checked={on} onClick={pick} className="flex min-w-0 flex-1 items-center gap-4 text-left"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${on ? "bg-ink text-white" : "ring-2 ring-inset ring-[#aab5bc]"}`}>{on ? <Icon name="check" size={16} /> : null}</span><span className="wide min-w-0 truncate text-[19px]">{title}</span></button>
      {children}
    </div>
  );
  return (
    <div>
      <h1 className="wide text-[40px]">Music</h1>
      <div className="mt-6 grid max-w-[820px] gap-3" role="radiogroup" aria-label="Music">
        <Row on={!song} pick={() => void post("story", { song: "" })} title="A score written for your film" />
        {box.songs.map((s) => (
          <Row key={s} on={song === s} pick={() => void post("story", { song: s })} title={s.replace(/\.[^.]+$/, "")}>
            {playing === s ? <audio src={url(box.slug, `songs/${encodeURIComponent(s)}`)} controls autoPlay className="h-9 w-[260px]" /> : <button type="button" className="btn" onClick={() => setPlaying(s)}><Icon name="play" size={15} fill />Play</button>}
          </Row>
        ))}
      </div>
      <button type="button" className="btn mt-4" onClick={() => file.current?.click()}><Icon name="add" size={18} />Add your own song</button>
      <input ref={file} type="file" multiple hidden accept="audio/*,.mp3,.m4a,.wav,.flac" onChange={(e) => { add(picked(e.target.files)); e.target.value = ""; }} />
      <h1 className="wide mt-14 text-[40px]">Voices</h1>
      {box.voice.length ? <div className="mt-6 grid max-w-[820px] gap-4">{box.voice.map((l) => <Recorder key={l.id} l={l} slug={box.slug} />)}</div> : <p className="mt-4 max-w-[60ch] text-[18px] text-ash">When Claude writes a line for somebody to say, it shows up here with a record button. Ask for one if you have an idea.</p>}
    </div>
  );
};
