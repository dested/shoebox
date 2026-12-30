import { useEffect, useState } from "react";
import type { Desk, Film, Media, Person, Story, VoiceLine } from "../../core/schema";

export type Pic = Omit<Media, "hash">;
export type Face = Omit<Person, "centroid">;
export type Cut = { name: string; at: number; bytes: number; text: boolean };
export type Box = {
  slug: string; films: { slug: string; family: string; year: number }[]; folder: string; mac: boolean; story: Story; media: Pic[]; people: Face[]; desk: Desk; voice: VoiceLine[];
  songs: string[]; film: Film | null; filmError: string; mixing: boolean; rendering: boolean; cuts: Cut[]; faces: boolean; bundleAt: number;
};
export type State = Box | { slug: null; films: [] };

export const post = async (what: string, body: unknown = {}): Promise<void> => {
  const r = await fetch(`/api/do/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `That didn't work (${r.status})`);
};

/** The box, kept fresh: the server says when a file moved, the page reads it again. */
export const useBox = (): { state: State | undefined; lost: boolean } => {
  const [state, set] = useState<State>();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let live = true;
    let busy = false;
    let again = false;
    const pull = async (): Promise<void> => {
      if (busy) { again = true; return; }
      busy = true;
      try { const r = await fetch("/api/state"); if (r.ok && live) { set((await r.json()) as State); setLost(false); } } catch { if (live) setLost(true); }
      busy = false;
      if (again) { again = false; void pull(); }
    };
    void pull();
    const es = new EventSource("/api/events");
    es.onmessage = () => void pull();
    es.onerror = () => setLost(true);
    return () => { live = false; es.close(); };
  }, []);
  return { state, lost };
};

// ---------------------------------------------------------------- dropping things in
export type Sending = { done: number; total: number; bytes: number; all: number } | null;
type Item = { file: File; path: string };
const OK = /\.(jpe?g|png|heic|heif|webp|avif|tiff?|mov|mp4|m4v|webm|mp3|m4a|wav|aac|flac|aiff?)$/i;

const entryFiles = async (e: FileSystemEntry, at: string): Promise<Item[]> => {
  if (e.name.startsWith(".")) return [];
  if (e.isFile) return [{ file: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), path: at + e.name }];
  const reader = (e as FileSystemDirectoryEntry).createReader();
  const all: FileSystemEntry[] = [];
  // a folder is handed over a hundred files at a time
  for (;;) { const part = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no)); if (!part.length) break; all.push(...part); }
  return (await Promise.all(all.map((x) => entryFiles(x, `${at}${e.name}/`)))).flat();
};
export const dropped = async (dt: DataTransfer): Promise<Item[]> => {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry()).filter((e) => e !== null);
  if (entries.length) return (await Promise.all(entries.map((e) => entryFiles(e, "")))).flat();
  return [...dt.files].map((file) => ({ file, path: file.name }));
};
export const picked = (list: FileList | null): Item[] => [...(list ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));

export const send = async (items: Item[], tell: (s: Sending) => void): Promise<number> => {
  const todo = items.filter((i) => OK.test(i.path));
  if (!todo.length) return 0;
  const batch = Math.random().toString(36).slice(2, 10);
  const all = todo.reduce((a, i) => a + i.file.size, 0);
  let done = 0, bytes = 0;
  const q = [...todo];
  const total = todo.length;
  tell({ done, total, bytes, all });
  const seen = new Map<string, number>();
  const one = async (i: Item): Promise<void> => {
    // two files dropped with the same name must both survive
    const n = seen.get(i.path) ?? 0;
    seen.set(i.path, n + 1);
    const path = n ? i.path.replace(/(\.[^.]+)$/, `-${n}$1`) : i.path;
    const r = await fetch(`/api/upload?batch=${batch}&modified=${i.file.lastModified}&path=${encodeURIComponent(path)}`, { method: "PUT", body: i.file });
    if (!r.ok) throw new Error(`${i.file.name} didn't make it over`);
    done++; bytes += i.file.size;
    tell({ done, total, bytes, all });
  };
  try { await Promise.all(Array.from({ length: 5 }, async () => { for (let i = q.shift(); i; i = q.shift()) await one(i); })); } finally { if (done) await post("unpack", { batch }); tell(null); }
  return total;
};

export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const url = (slug: string, rel: string): string => `/films/${slug}/${rel}`;
