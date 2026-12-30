import React, { useEffect, useRef, useState } from "react";

const paths = {
  star: "M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z",
  out: "M5 5l14 14M19 5L5 19",
  back: "M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-3",
  play: "M7 4.5v15l12-7.5z",
  mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5.5 11.5a6.5 6.5 0 0013 0M12 18v3.5",
  stop: "M6 6h12v12H6z",
  add: "M12 5v14M5 12h14",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  check: "M4.5 12.5l5 5 10-11",
  note: "M4 4h16v12H9l-5 4.5z",
} as const;
export const Icon: React.FC<{ name: keyof typeof paths; size?: number; fill?: boolean; className?: string }> = ({ name, size = 20, fill, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fill ? 0 : 2.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={paths[name]} /></svg>
);

/** Text that saves itself: a moment after the last key, and on the way out. */
export const AutoText: React.FC<{ value: string; save: (v: string) => void; label: string; rows?: number; placeholder?: string; className?: string; autoFocus?: boolean }> = ({ value, save, label, rows = 1, placeholder, className = "field", autoFocus }) => {
  const [v, set] = useState(value);
  const sent = useRef(value);
  const box = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(v);
  latest.current = v;
  const push = useRef(save);
  push.current = save;
  useEffect(() => { if (value !== sent.current && document.activeElement !== box.current) { set(value); sent.current = value; } }, [value]);
  useEffect(() => { const el = box.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } if (v === sent.current) return; const t = setTimeout(() => { sent.current = v; push.current(v); }, 700); return () => clearTimeout(t); }, [v]);
  useEffect(() => () => { if (latest.current !== sent.current) push.current(latest.current); }, []);
  return <textarea ref={box} aria-label={label} value={v} rows={rows} autoFocus={autoFocus} placeholder={placeholder} onChange={(e) => set(e.target.value)} onBlur={() => { if (v !== sent.current) { sent.current = v; push.current(v); } }} className={`${className} resize-none overflow-hidden`} />;
};

export const Bar: React.FC<{ done: number; total: number; label: string }> = ({ done, total, label }) => (
  <div role="progressbar" aria-valuenow={done} aria-valuemax={total} aria-label={label}>
    <div className="flex justify-between gap-3 text-[15px] font-semibold"><span>{label}</span><span className="tabular-nums">{total > 1 ? `${Math.round((done / Math.max(1, total)) * 100)}%` : ""}</span></div>
    <div className="mt-1.5 h-2.5 overflow-hidden bg-fold"><div className={`h-full bg-box transition-[width] duration-300 ${total <= 1 ? "w-1/3 animate-pulse" : ""}`} style={total > 1 ? { width: `${(done / Math.max(1, total)) * 100}%` } : undefined} /></div>
  </div>
);
