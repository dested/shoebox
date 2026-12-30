#!/usr/bin/env bun
/** The one command. Claude drives a film with it; `./box` alone says where things stand and what to do next. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mix } from "../audio/mix";
import { analysisOf } from "../audio/song";
import { totalBeats } from "../core/clock";
import { FPS, LOOKS, type Film, type Media, type Story } from "../core/schema";
import { BadFile, exists, films, folder, inFilm, LIBRARY, load, read, ROOT, save, update, writeJson } from "../core/store";
import { newId, slugify } from "../core/util";
import { getModels, groupPeople, haveModels } from "../intake/faces";
import { add } from "../intake/intake";
import { contactSheets, strip } from "../intake/sheets";
import { stats } from "../intake/stats";
import { filmSheet, prepare, quiet, render, stills, tellStudio, verify } from "../render/render";
import { check } from "./check";

const HELP = `./box <command>       (add --film <slug> to work on a film that isn't the current one)

  status                      where the film stands and the next thing to do (also: no command)
  setup                       one-time: the browser that draws the film, the face models; safe to repeat
  new "<family>" <year>       start a film            films | use <slug>   list them, switch

Looking
  add <file|folder...>        photos, videos and songs in (originals are only read)
  album "<name>"              the same, from an album in Apple Photos (Mac)
  look [--all] [ids...]       contact sheets of everything not yet described; read the pictures it lists
  tag [file|-]                one line a picture: id | wow 0-3 | what's happening
  strip <clip id>             a clip as twelve timed frames, to pick its start
  people [name <id> <name> | ignore <id>]
  story                       everything the family wrote, starred and captioned
  story add "<title>" "<their words>" [--pics id,id]     something they told you in chat, word for word
  story who "<name>" "<about them>"   |   story for "<who will watch, and where>"
  stats [--json]              what the photos say about the year: counts, busiest day, trips, who's in most
  song [<name>]               the songs dropped in; with a name: tempo, bars and energy

Making
  check                       what a careful editor would catch; exit 1 on errors
  mix [--force]               score or cut the music, place every sound, master it
  sheet [scene...]            the film as stills on a page or two; with scene ids, close up
  still <seconds...>          full-size frames
  render [--4k] [--phone] [--fresh]   draw what changed, join the sound, measure the result
  verify <file.mp4>           measure any finished film
  scene new <Name>            a blank custom scene, wired in

With the family
  studio [--no-open]          the drag-and-drop page (stays running; run it in the background)
  wait                        blocks until they press "Hand it to Claude", then prints what's new
  say "<text>"                a message on their page
  ask "<question>" ["option"...]     a question on their page; the answer comes back through wait
  progress "<label>" <done> <total>  | progress off
  notes [--all]               their notes on the film       note done <id> "<what you did>"
  line add <who> "<text>" [--direction "<how>"]   ask someone to record a line; lines lists them
`;

class Stop extends Error { constructor(message: string, readonly code = 1) { super(message); } }
const argv = process.argv.slice(2);
const flags = new Map<string, string>();
const args: string[] = [];
const VALUED = new Set(["film", "direction", "name", "pics"]);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i] ?? "";
  if (!a.startsWith("--")) { args.push(a); continue; }
  const [k = "", v] = a.slice(2).split("=");
  if (v !== undefined) flags.set(k, v); else if (VALUED.has(k)) flags.set(k, argv[++i] ?? ""); else flags.set(k, "1");
}
const [cmd = "status", ...rest] = args;
const say = (s = ""): void => { process.stdout.write(`${s}\n`); };

const currentFile = join(LIBRARY, "current.json");
const current = (): string => {
  const asked = flags.get("film");
  if (asked) { if (!exists(asked)) throw new Stop(`No film called ${asked}. There are: ${films().join(", ") || "none yet"}`); return asked; }
  if (existsSync(currentFile)) { const c: unknown = JSON.parse(readFileSync(currentFile, "utf8")); if (c && typeof c === "object" && "slug" in c && typeof c.slug === "string" && exists(c.slug)) return c.slug; }
  const only = films().filter((f) => f !== "the-ganders-2026")[0] ?? films()[0];
  if (!only) throw new Stop(`No film yet. Start one: ./box new "The Parkers" 2026`);
  return only;
};
const theFilm = (slug: string): Film => { const f = read(slug, "film"); if (!f) throw new Stop(`${inFilm(slug, "film.json")} isn't written yet. Look at the pictures (./box look), read the story (./box story), then write it.`); return f; };
const bar = (done: number, total: number): string => { const k = Math.round((done / Math.max(1, total)) * 24); return `[${"#".repeat(k)}${".".repeat(24 - k)}] ${done}/${total}`; };
const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
/** One line that updates in a terminal, a few lines in a log. */
const ticker = (): ((label: string, done: number, total: number) => void) => {
  let last = -1;
  return (label, done, total) => {
    if (process.stdout.isTTY) { process.stdout.write(`\r\x1b[2K${bar(done, total)} ${label}`); if (done >= total) process.stdout.write("\n"); return; }
    const p = Math.floor((done / Math.max(1, total)) * 10);
    if (p !== last) { last = p; say(`${bar(done, total)} ${label}`); }
  };
};

const status = (): void => {
  const all = films();
  if (!all.length) { say("No film yet.\nNext: ./box setup, then ./box new \"<family name>\" <year>"); return; }
  const slug = current();
  const story = read(slug, "story"), film = read(slug, "film"), media = load(slug, "media").items, desk = load(slug, "desk"), people = load(slug, "people").people, voice = load(slug, "voice").lines;
  const usable = media.filter((m) => !m.out && !m.screenshot && !m.burstOf);
  const blind = usable.filter((m) => m.what === undefined);
  const notes = desk.notes.filter((n) => !n.done);
  const cuts = existsSync(inFilm(slug, "cuts")) ? readdirSync(inFilm(slug, "cuts")).filter((f) => f.endsWith(".mp4") && !f.endsWith("-to-text.mp4")) : [];
  say(`${story?.family} ${story?.year}   (${slug})`);
  say(`  folder    ${folder(slug)}`);
  say(`  pictures  ${media.filter((m) => m.kind === "photo").length} photos, ${media.filter((m) => m.kind === "clip").length} clips; ${usable.length} usable, ${media.filter((m) => m.star).length} starred, ${blind.length} you haven't looked at`);
  say(`  people    ${people.filter((p) => p.name).map((p) => p.name).join(", ") || "nobody named yet"}${people.some((p) => !p.name && !p.ignore && p.count >= 3) ? ` (+${people.filter((p) => !p.name && !p.ignore && p.count >= 3).length} faces without a name)` : ""}`);
  say(`  story     ${story?.cards.length ?? 0} cards from the family`);
  say(`  film      ${film ? `${film.scenes.length} scenes, ${film.look}, ${film.format}, ${film.music.kind === "song" ? `song: ${film.music.file}` : "original score"}` : "not written yet"}`);
  if (voice.length) say(`  voices    ${voice.filter((v) => v.file).length} of ${voice.length} lines recorded`);
  say(`  cuts      ${cuts.length ? cuts.slice(-3).join(", ") : "none rendered"}`);
  if (notes.length) say(`  notes     ${notes.length} waiting for you`);
  const bad = troubleIn(slug);
  if (bad) say(`  TROUBLE   the studio hit this. Fix it:\n${bad}`);
  const handed = desk.handoff.count > desk.handoff.read;
  const when = (...p: string[]): number => { const f = inFilm(slug, ...p); return existsSync(f) ? statSync(f).mtimeMs : 0; };
  const sheeted = when("work", "look", "film-01.jpg") > when("film.json");
  const stale = when("film.json") > Math.max(0, ...cuts.map((f) => when("cuts", f)));
  const next = !haveModels() ? "./box setup" : handed ? "./box wait   (they pressed Hand it to Claude; this prints what's new)" : notes.length ? "./box notes, fix each, ./box note done <id> \"...\"" : !media.length ? "./box studio, and ask them to drop photos in" : blind.length > usable.length * 0.1 ? "./box look, then ./box tag" : !film ? `./box story, ./box stats, then write ${inFilm(slug, "film.json")}` : !sheeted ? "./box check, ./box mix, ./box sheet, and read every page of the sheet" : !cuts.length ? "./box say it's ready to watch, then ./box wait for notes. ./box render once they love it" : stale ? "the film has changed since its last render: ./box render when they're happy" : "./box wait";
  say(`Next: ${next}`);
};

/** What went wrong behind the studio's page, if anything. The family only saw a sentence. */
const troubleIn = (slug: string): string => { const f = inFilm(slug, "work", "trouble.txt"); return existsSync(f) ? readFileSync(f, "utf8") : ""; };

const editStory = async (slug: string, fn: (d: Story) => void): Promise<void> => {
  const d = read(slug, "story");
  if (!d) throw new Stop("No film yet: ./box new \"<family>\" <year>");
  fn(d);
  save(slug, "story", d);
};

const digest = (slug: string): void => {
  const desk = load(slug, "desk"), media = load(slug, "media").items, story = read(slug, "story");
  say(`They handed it to you. ${story?.family} ${story?.year}: ${media.length} pictures, ${media.filter((m) => m.star).length} starred, ${story?.cards.length ?? 0} story cards.`);
  const bad = troubleIn(slug);
  if (bad) say(`TROUBLE, fix this first (they saw one plain sentence about it):\n${bad}\n`);
  const blind = media.filter((m) => m.what === undefined && !m.out && !m.screenshot && !m.burstOf).length;
  if (blind) say(`${blind} pictures you haven't looked at: ./box look`);
  const words = desk.messages.filter((m) => m.from === "family").slice(-4);
  if (words.length) { say("\nThey said:"); for (const m of words) say(`  ${m.text}`); }
  const told = desk.questions.filter((q) => q.answer);
  if (told.length) { say("\nAnswers:"); for (const q of told) say(`  ${q.text}  ->  ${q.answer}`); }
  const open = desk.notes.filter((n) => !n.done);
  if (open.length) { say("\nNotes on the film:"); for (const n of open) say(`  ${n.id}  ${time(n.at)} in ${n.scene}: ${n.text}`); say("Fix each, then: ./box note done <id> \"what you did\""); }
  say("\nTheir words in full: ./box story");
};

/** Export an album from Apple Photos, originals and all, then take it in like any folder. */
const album = async (slug: string, name: string): Promise<void> => {
  if (process.platform !== "darwin") throw new Stop("Apple Photos is only on a Mac. Export the album to a folder, then: ./box add <folder>");
  const dir = mkdtempSync(join(tmpdir(), "shoebox-album-"));
  say(`Asking Photos for "${name}". macOS may ask to let this app control Photos: allow it.`);
  const script = `on run argv
  set dest to POSIX file (item 2 of argv) as alias
  with timeout of 3600 seconds
    tell application "Photos"
      set found to (every album whose name is (item 1 of argv))
      if (count of found) is 0 then error "no album with that name"
      export (get media items of item 1 of found) to dest with using originals
    end tell
  end timeout
end run`;
  const p = Bun.spawn(["osascript", "-", name, dir], { stdin: new TextEncoder().encode(script), stdout: "pipe", stderr: "pipe" });
  const [bad, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
  if (code !== 0) { rmSync(dir, { recursive: true, force: true }); throw new Stop(`Photos said no: ${bad.trim()}\nInstead: in Photos, select the pictures, File > Export > Export Unmodified Originals, and drop that folder on the studio.`); }
  await take(slug, [dir]);
  rmSync(dir, { recursive: true, force: true });
};
const take = async (slug: string, paths: string[]): Promise<void> => {
  for (const p of paths) if (!existsSync(p)) throw new Stop(`Nothing at ${p}`);
  const t = ticker(), s = tellStudio(slug);
  const r = await add(slug, paths, (d, n, name) => { t(name, d, n); s("Unpacking", d, n); });
  await quiet(slug);
  say(`${r.added.length} in${r.same ? `, ${r.same} already here` : ""}${r.songs.length ? `, songs: ${r.songs.join(", ")}` : ""}`);
  for (const x of r.skipped) say(`  left out ${x.name}: ${x.why}`);
};

const openUrl = (url: string): void => { Bun.spawn(process.platform === "darwin" ? ["open", url] : ["xdg-open", url], { stdout: "ignore", stderr: "ignore" }).unref(); };
const needMix = async (slug: string, film: Film, force = false) => { const m = await mix(slug, film, force); if (m.fresh) say(`Sound: ${film.music.kind === "song" ? `${film.music.file}, ${m.music.edit}` : `a new score at ${m.music.bpm} bpm`}, ${time(m.seconds)}, ${m.lufs?.toFixed(1)} LUFS, peak ${m.peak?.toFixed(1)} dB (measured, not heard)`); return m; };

const run = async (): Promise<void> => {
  if (flags.has("help") && cmd !== "help") {
    const mine = HELP.split("\n").filter((l) => new RegExp(`^  ${cmd}( |$)|\\| +${cmd} `).test(l));
    say(mine.length ? mine.join("\n") : HELP); return;
  }
  switch (cmd) {
    case "help": say(HELP); return;
    case "status": status(); return;
    case "setup": {
      say("Browser for drawing the film"); await prepare();
      say("Face models (they stay on this machine)"); await getModels();
      mkdirSync(join(LIBRARY, "films"), { recursive: true });
      say("Ready. Next: ./box studio"); return;
    }
    case "films": for (const f of films()) say(f); return;
    case "use": { const s = rest[0] ?? ""; if (!exists(s)) throw new Stop(`No film called ${s}`); writeJson(currentFile, { slug: s }); status(); return; }
    case "new": {
      const [family, y] = rest;
      const year = Number(y);
      if (!family || !Number.isInteger(year)) throw new Stop(`Usage: ./box new "The Parkers" 2026`, 2);
      const slug = slugify(`${family}-${year}`);
      if (exists(slug)) throw new Stop(`${slug} already exists: ./box use ${slug}`);
      for (const d of ["photos", "clips", "thumbs", "songs", "voice", "work", "cuts"]) mkdirSync(inFilm(slug, d), { recursive: true });
      save(slug, "story", { version: 1, family, year });
      writeJson(currentFile, { slug });
      say(`Started ${slug}: ${folder(slug)}`); return;
    }
    case "add": if (!rest.length) throw new Stop("Usage: ./box add <file or folder...>", 2); await take(current(), rest.map((p) => resolve(p.replace(/^~/, process.env.HOME ?? "~")))); return;
    case "album": if (!rest[0]) throw new Stop('Usage: ./box album "Wrapped 2026"', 2); await album(current(), rest[0]); return;
    case "look": {
      const slug = current();
      const items = load(slug, "media").items;
      const want = rest.length ? items.filter((m) => rest.includes(m.id)) : items.filter((m) => !m.out && !m.screenshot && (flags.has("all") || (!m.burstOf && m.what === undefined)));
      if (!want.length) { say(items.length ? "You've looked at everything. --all shows it all again." : "The box is empty."); return; }
      const files = await contactSheets(slug, want, load(slug, "people").people);
      say(`${want.length} pictures on ${files.length} sheet${files.length === 1 ? "" : "s"}. Read each one:`);
      for (const f of files) say(`  ${f}`);
      say(`\nThen describe every picture, one line each (wow: 0 skip, 1 fine, 2 good, 3 the film needs it):\n  ./box tag <<'EOF'\n  ${want[0]?.id} | 3 | June mid-cannonball, Sam cheering on the dock\n  EOF`); return;
    }
    case "tag": {
      const slug = current();
      const text = rest[0] && rest[0] !== "-" ? readFileSync(rest[0], "utf8") : await Bun.stdin.text();
      const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
      const bad: string[] = [];
      const n = await update(slug, "media", (d) => {
        const by = new Map<string, Media>(d.items.map((m) => [m.id, m]));
        let ok = 0;
        for (const l of lines) { const [id = "", w = "", ...what] = l.split("|").map((x) => x.trim()); const m = by.get(id); const wow = Number(w); if (!m || ![0, 1, 2, 3].includes(wow) || !what.join("")) { bad.push(l); continue; } m.wow = wow; m.what = what.join(" | "); ok++; }
        return ok;
      });
      say(`${n} described; ${load(slug, "media").items.filter((m) => m.what === undefined && !m.out && !m.screenshot && !m.burstOf).length} to go`);
      if (bad.length) throw new Stop(`Couldn't read ${bad.length}:\n${bad.slice(0, 8).map((b) => `  ${b}`).join("\n")}\nShape: id | 0-3 | what's happening`); return;
    }
    case "strip": { const slug = current(); const m = load(slug, "media").items.find((x) => x.id === rest[0]); if (!m || m.kind !== "clip") throw new Stop(`No clip called ${rest[0]}`); say(await strip(slug, m)); say(`Best starts by sharpness, movement and sound: ${m.moments?.map((x) => `${x.at}s`).join(", ")}`); return; }
    case "people": {
      const slug = current();
      if (rest[0] === "name" && rest[1] && rest[2]) { await update(slug, "people", (d) => { const p = d.people.find((x) => x.id === rest[1]); if (!p) throw new Stop(`No person ${rest[1]}`); p.name = rest[2]; }); return; }
      if (rest[0] === "ignore" && rest[1]) { await update(slug, "people", (d) => { const p = d.people.find((x) => x.id === rest[1]); if (!p) throw new Stop(`No person ${rest[1]}`); p.ignore = true; }); return; }
      if (rest[0] === "group") { say(`${await groupPeople(slug)} people`); return; }
      for (const p of load(slug, "people").people.filter((x) => !x.ignore && (x.name || x.count > 1))) say(`${p.id}  ${(p.name ?? "?").padEnd(16)} ${String(p.count).padStart(4)} pictures  ${inFilm(slug, "faces", `${p.id}.jpg`)}`);
      const once = load(slug, "people").people.filter((x) => !x.ignore && !x.name && x.count <= 1).length;
      if (once) say(`and ${once} seen only once`);
      return;
    }
    case "story": {
      const slug = current();
      const [what, name, text] = rest;
      if (what === "add") {
        if (!name || !text) throw new Stop('Usage: ./box story add "The trip" "Their words, as they said them" [--pics p1a2b3c,p4d5e6f]', 2);
        const pics = (flags.get("pics") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
        const known = new Set(load(slug, "media").items.map((m) => m.id));
        const lost = pics.filter((x) => !known.has(x));
        if (lost.length) throw new Stop(`No picture called ${lost.join(", ")}`);
        await editStory(slug, (d) => { d.cards.push({ id: newId(), prompt: name, text, media: pics, at: new Date().toISOString() }); });
        say("On their Stories tab, where they can change it"); return;
      }
      if (what === "who") {
        if (!name || !text) throw new Stop('Usage: ./box story who "Theo" "8. Lost four teeth and one hamster"', 2);
        await editStory(slug, (d) => { const m = d.members.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (m) m.about = text; else d.members.push({ id: newId(), name, about: text }); }); return;
      }
      if (what === "for") { if (!name) throw new Stop('Usage: ./box story for "All of us, on the couch, New Year\'s Eve"', 2); await editStory(slug, (d) => { d.audience = name; }); return; }
      if (what) throw new Stop("./box story, or: story add, story who, story for", 2);
      const s = read(slug, "story");
      if (!s) return;
      say(`# ${s.family} ${s.year}`);
      if (s.audience) say(`Watching: ${s.audience}`);
      if (s.song) say(`Their song: ${s.song}`);
      for (const m of s.members) say(`- ${m.name}: ${m.about || "(nothing yet)"}`);
      for (const c of s.cards) say(`\n## ${c.prompt}\n${c.text}${c.media.length ? `\n(pictures: ${c.media.join(", ")})` : ""}`);
      const marked = load(slug, "media").items.filter((m) => !m.out && (m.star || m.caption));
      if (marked.length) { say("\n## Starred or captioned"); for (const m of marked) say(`- ${m.id} ${m.star ? "STAR " : ""}${m.takenAt?.slice(0, 10) ?? ""} ${m.caption ? `"${m.caption}"` : ""}${m.what ? `  [${m.what}]` : ""}`); }
      const out = load(slug, "media").items.filter((m) => m.out).length;
      if (out) say(`\n${out} pictures they took out. Leave them out.`);
      return;
    }
    case "stats": {
      const slug = current();
      const r = stats(load(slug, "media").items, load(slug, "people").people, read(slug, "story")?.year ?? new Date().getFullYear());
      if (flags.has("json")) { say(JSON.stringify(r, null, 1)); return; }
      say(`${r.photos} photos, ${r.clips} clips (${r.minutesFilmed} min), ${r.datedThisYear} with a real ${r.year} date, on ${r.daysWithAPhoto} days`);
      if (r.busiestDay) say(`Busiest day   ${r.busiestDay.day}: ${r.busiestDay.count}`);
      say(`By month      ${r.byMonth.map((m) => `${m.month.slice(0, 3)} ${m.count}`).join("  ")}`);
      if (r.latest) say(`Latest at night     ${r.latest.at.slice(0, 16).replace("T", " ")}  ${r.latest.id}`);
      if (r.earliest) say(`Earliest up         ${r.earliest.at.slice(0, 16).replace("T", " ")}  ${r.earliest.id}`);
      if (r.mostPhotographed.length) say(`In the most         ${r.mostPhotographed.map((p) => `${p.name} ${p.photos}`).join(", ")}`);
      if (r.home) say(`Home is about       ${r.home.lat.toFixed(2)}, ${r.home.lon.toFixed(2)}`);
      for (const t of r.trips) say(`Trip  ${t.from.slice(0, 10)}  ${t.milesFromHome} miles away  (${t.lat.toFixed(2)}, ${t.lon.toFixed(2)})  ${t.photos} pictures, e.g. ${t.id}`);
      if (r.milesTravelledAtLeast) say(`At least ${r.milesTravelledAtLeast.toLocaleString("en-US")} miles between photos`);
      say("These count only what's in the box. Say \"photos in the box\", not \"photos you took\", unless they dropped everything in.");
      return;
    }
    case "song": {
      const slug = current();
      const dir = inFilm(slug, "songs");
      const all = existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith(".")) : [];
      if (!rest[0]) { say(all.length ? all.join("\n") : "No songs dropped in. The film can have a score written for it instead."); return; }
      const a = await analysisOf(slug, rest[0]);
      say(`${rest[0]}: ${time(a.seconds)}, ${a.bpm} bpm, ${a.energy.length} bars, beat ${a.steady >= 0.85 ? "steady" : `loose (${Math.round(a.steady * 100)}% even): check a few cuts by eye`}`);
      say(`Energy by bar (0-9): ${a.energy.map((e, i) => `${i % 8 === 0 ? ` ${i + 1}:` : ""}${Math.min(9, Math.floor(e * 10))}`).join("")}`); return;
    }
    case "check": {
      const slug = current();
      const film = theFilm(slug);
      const r = check(slug, film);
      say(`${film.scenes.length} scenes, ${totalBeats(film)} beats, ${time(r.seconds)}`);
      if (r.people.length) say(`On screen: ${r.people.map((p) => `${p.name} ${p.pictures}`).join(", ")}`);
      say(`Pictures by month (opener and wall aside): ${r.months}`);
      for (const f of r.findings) say(`${f.level === "error" ? "ERROR" : "warn "} ${f.scene ? `${f.scene}: ` : ""}${f.text}`);
      const errors = r.findings.filter((f) => f.level === "error").length;
      say(errors ? `${errors} to fix before it can render` : r.findings.length ? "Nothing stops it rendering. Read the warnings." : "Clean");
      if (errors) process.exitCode = 1; return;
    }
    case "mix": { const slug = current(); const m = await needMix(slug, theFilm(slug), flags.has("force")); say(m.fresh ? inFilm(slug, m.music.file ?? "") : "The sound is already up to date (the studio mixes whenever the film is saved)"); return; }
    case "sheet": { const slug = current(); const film = theFilm(slug); const m = await needMix(slug, film); for (const id of rest) if (!film.scenes.some((s) => s.id === id)) throw new Stop(`No scene called ${id}. There are: ${film.scenes.map((s) => s.id).join(", ")}`); for (const f of await filmSheet(slug, film, m, rest)) say(f); say("Read each. Look for: a face under words, words that wrap badly, a picture that doesn't earn its place, two scenes that feel the same."); return; }
    case "still": { const slug = current(); await needMix(slug, theFilm(slug)); for (const f of await stills(slug, rest.map((s) => Math.round(Number(s) * FPS)), inFilm(slug, "work", "frames"), 1)) say(f); return; }
    case "render": {
      const slug = current();
      const written = theFilm(slug);
      const film: Film = flags.has("phone") ? { ...written, format: "tall" } : written;
      const errors = check(slug, film).findings.filter((f) => f.level === "error");
      if (errors.length) throw new Stop(`Fix these first:\n${errors.map((f) => `  ${f.scene ?? ""}: ${f.text}`).join("\n")}`);
      const lock = inFilm(slug, "work", ".render.lock");
      if (existsSync(lock) && alive(Number(readFileSync(lock, "utf8")))) throw new Stop("This film is already rendering. Two at once fight over the machine: wait for it.");
      mkdirSync(inFilm(slug, "work"), { recursive: true });
      writeFileSync(lock, String(process.pid));
      try {
        const m = await needMix(slug, film);
        const t = ticker(), s = tellStudio(slug);
        const started = Date.now();
        const c = await render(slug, film, m, { size: flags.has("4k") ? "4k" : "hd", fresh: flags.has("fresh"), onStep: (l, d, n) => { t(l, d, n); s(l, d, n); } });
        say(`\n${c.drawn} scenes drawn, ${c.kept} kept from before, in ${time((Date.now() - started) / 1000)}`);
        for (const l of c.report.lines) say(`  ${l}`);
        say(`Film     ${c.file}\nTo text  ${c.share}`);
        if (!c.report.ok) throw new Stop("It rendered, but the check found something above. Don't hand it over yet.");
      } finally {
        rmSync(lock, { force: true });
        await quiet(slug);
        // a phone render borrows the bundle: put the film's own shape back for the studio
        if (flags.has("phone")) await mix(slug, written);
      }
      return;
    }
    case "verify": { if (!rest[0]) throw new Stop("Usage: ./box verify <file.mp4>", 2); const r = await verify(rest[0]); for (const l of r.lines) say(l); if (!r.ok) process.exitCode = 1; return; }
    case "scene": {
      const name = rest[1] ?? "";
      if (rest[0] !== "new" || !/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new Stop("Usage: ./box scene new TreasureHunt   (a name like a component)", 2);
      const file = join(ROOT, "src/film/custom", `${name}.tsx`), index = join(ROOT, "src/film/custom/index.ts");
      if (existsSync(file)) throw new Stop(`${file} already exists`);
      writeFileSync(file, readFileSync(join(ROOT, "src/film/custom/template.txt"), "utf8").replaceAll("NAME", name));
      writeFileSync(index, readFileSync(index, "utf8").replace("// imports\n", `import { ${name} } from "./${name}";\n// imports\n`).replace("  // scenes\n", `  ${name},\n  // scenes\n`));
      say(`${file}\nUse it in film.json: { "id": "...", "type": "custom", "component": "${name}", "beats": 8, "pics": [], "props": {} }`); return;
    }
    case "studio": {
      const { serve, running } = await import("../studio/server");
      const up = await running();
      if (up) { say(`The studio is already open: ${up}`); if (!flags.has("no-open")) openUrl(up); return; }
      const url = await serve();
      say(`The studio is open: ${url}\n(leave this running; Ctrl+C closes it)`);
      if (!flags.has("no-open")) openUrl(url);
      await new Promise(() => undefined); return;
    }
    case "wait": {
      const slug = current();
      for (;;) {
        const d = load(slug, "desk");
        if (d.handoff.count > d.handoff.read) { await update(slug, "desk", (x) => { x.handoff.read = x.handoff.count; }); digest(slug); return; }
        await Bun.sleep(700);
      }
    }
    case "say": { if (!rest[0]) throw new Stop('Usage: ./box say "<text>"', 2); const text = rest[0]; await update(current(), "desk", (d) => { d.messages.push({ id: newId(), from: "claude", text, at: new Date().toISOString() }); }); return; }
    case "ask": { const [text, ...options] = rest; if (!text) throw new Stop('Usage: ./box ask "<question>" "option" "option"', 2); await update(current(), "desk", (d) => { d.questions.push({ id: newId(), text, options, at: new Date().toISOString() }); }); say("Asked. The answer comes back through: ./box wait"); return; }
    case "progress": { const [label, d = "0", n = "1"] = rest; if (!label || label === "off") { await quiet(current()); return; } await update(current(), "desk", (x) => { x.progress = { label, done: Number(d), total: Number(n), at: new Date().toISOString() }; }); return; }
    case "notes": { const all = load(current(), "desk").notes.filter((n) => flags.has("all") || !n.done); if (!all.length) say("No notes waiting"); for (const n of all) say(`${n.id}  ${time(n.at)}  ${n.scene}: ${n.text}${n.done ? `\n        done: ${n.reply ?? ""}` : ""}`); return; }
    case "note": { const [what, id, reply] = rest; if (what !== "done" || !id || !reply) throw new Stop('Usage: ./box note done <id> "<what you did>"', 2); await update(current(), "desk", (d) => { const n = d.notes.find((x) => x.id === id); if (!n) throw new Stop(`No note ${id}`); n.done = true; n.reply = reply; }); return; }
    case "lines": for (const l of load(current(), "voice").lines) say(`${l.id}  ${l.file ? `recorded ${l.seconds?.toFixed(1)}s` : "waiting     "}  ${l.who}: "${l.text}"${l.direction ? ` (${l.direction})` : ""}`); return;
    case "line": { const [what, who, text] = rest; if (what !== "add" || !who || !text) throw new Stop('Usage: ./box line add "Theo" "We ate WHAT?" [--direction "disgusted"]', 2); const id = `${slugify(who)}-${newId()}`; await update(current(), "voice", (d) => { d.lines.push({ id, who, text, direction: flags.get("direction") ?? "" }); }); say(id); return; }
    default: throw new Stop(`No command called ${cmd}.\n\n${HELP}`, 2);
  }
};
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
export { LOOKS };

run().then(() => { process.exit(); }, (e: unknown) => {
  if (e instanceof Stop) { process.stderr.write(`${e.message}\n`); process.exit(e.code); }
  if (e instanceof BadFile) { process.stderr.write(`${e.message}\n`); process.exit(1); }
  process.stderr.write(`${e instanceof Error ? e.stack ?? e.message : String(e)}\n`);
  process.exit(1);
});
