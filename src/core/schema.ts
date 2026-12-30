/**
 * Every file Shoebox reads or writes has its shape here. The CLI, the studio and the film all parse with these, so a
 * film.json that passes `box check` is a film that renders.
 *
 *   library/films/<slug>/
 *     film.json      the edit: scenes in order, timed in beats (Claude writes it)
 *     media.json     every photo and clip, with what's in it (intake writes it; `box tag` adds the eyes)
 *     people.json    faces grouped into people, with the names the family gave them
 *     story.json     what the family typed in the studio
 *     desk.json      the conversation: Claude's messages and questions, notes on the film, the hand-off
 *     voice.json     lines for the family to record
 *     music.json     the beat grid the film runs on
 */
import { z } from "zod";

export const SCHEMA_VERSION = 1;

// ---------------------------------------------------------------- media
export const Face = z.object({
  /** Fractions of the picture, 0..1. */
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  score: z.number(),
  person: z.string().optional(),
});
export type Face = z.infer<typeof Face>;

export const Media = z.object({
  id: z.string(),
  kind: z.enum(["photo", "clip"]),
  /** The file as it arrived. */
  name: z.string(),
  /** Paths inside the film's folder. */
  src: z.string(),
  thumb: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  takenAt: z.string().optional(),
  /** Where the date came from: a guess from the file's own timestamp is weaker than the camera's. */
  dateFrom: z.enum(["camera", "filename", "file"]).optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  /** Clips. */
  seconds: z.number().optional(),
  hasSound: z.boolean().optional(),
  /** Seconds into the clip worth starting at, best first (sharp, moving, loud). */
  moments: z.array(z.object({ at: z.number(), score: z.number(), loud: z.number() })).optional(),
  /** Laplacian variance at a fixed size; under 60 is soft. */
  sharp: z.number(),
  faces: z.array(Face),
  /** Perceptual hash (hex), and the best picture of the burst this one belongs to. */
  hash: z.string(),
  burstOf: z.string().optional(),
  screenshot: z.boolean().optional(),
  /** From the family, in the studio. */
  star: z.boolean().optional(),
  out: z.boolean().optional(),
  caption: z.string().optional(),
  /** From Claude, by eye (`box tag`). */
  wow: z.number().int().min(0).max(3).optional(),
  what: z.string().optional(),
  addedAt: z.string(),
});
export type Media = z.infer<typeof Media>;
export const MediaFile = z.object({ version: z.literal(1), items: z.array(Media) });
export type MediaFile = z.infer<typeof MediaFile>;

export const Person = z.object({
  id: z.string(),
  name: z.string().optional(),
  /** Seen in the background, not in the family. */
  ignore: z.boolean().optional(),
  count: z.number().int(),
  cover: z.string(),
  centroid: z.array(z.number()),
});
export type Person = z.infer<typeof Person>;
export const PeopleFile = z.object({ version: z.literal(1), people: z.array(Person) });
export type PeopleFile = z.infer<typeof PeopleFile>;

// ---------------------------------------------------------------- what the family says
export const StoryCard = z.object({
  id: z.string(),
  prompt: z.string(),
  text: z.string(),
  media: z.array(z.string()).default([]),
  at: z.string(),
});
export type StoryCard = z.infer<typeof StoryCard>;
export const Story = z.object({
  version: z.literal(1),
  /** "The Ganders". */
  family: z.string(),
  year: z.number().int(),
  /** Who will watch it, and where. */
  audience: z.string().default(""),
  /** The song they picked, from songs/. Empty: write one for the film. */
  song: z.string().default(""),
  members: z.array(z.object({ id: z.string(), name: z.string(), about: z.string().default("") })).default([]),
  cards: z.array(StoryCard).default([]),
});
export type Story = z.infer<typeof Story>;

// ---------------------------------------------------------------- the desk
export const Note = z.object({
  id: z.string(),
  /** Seconds into the film and the scene it landed on, both when the note was written. */
  at: z.number(),
  scene: z.string(),
  text: z.string(),
  by: z.string().default("family"),
  created: z.string(),
  done: z.boolean().default(false),
  reply: z.string().optional(),
});
export type Note = z.infer<typeof Note>;
export const Desk = z.object({
  version: z.literal(1),
  messages: z.array(z.object({ id: z.string(), from: z.enum(["claude", "family"]), text: z.string(), at: z.string() })),
  questions: z.array(z.object({ id: z.string(), text: z.string(), options: z.array(z.string()), answer: z.string().optional(), at: z.string() })),
  progress: z.object({ label: z.string(), done: z.number(), total: z.number(), at: z.string() }).nullable(),
  notes: z.array(Note),
  /** Bumped each time the family presses the hand-off button; `box wait` returns when it moves past what Claude has read. */
  handoff: z.object({ count: z.number().int(), read: z.number().int(), at: z.string().optional() }),
});
export type Desk = z.infer<typeof Desk>;

export const VoiceLine = z.object({
  id: z.string(),
  who: z.string(),
  text: z.string(),
  /** How to say it. */
  direction: z.string().default(""),
  /** Mastered recording, inside the film's folder. */
  file: z.string().optional(),
  seconds: z.number().optional(),
});
export type VoiceLine = z.infer<typeof VoiceLine>;
export const VoiceFile = z.object({ version: z.literal(1), lines: z.array(VoiceLine) });
export type VoiceFile = z.infer<typeof VoiceFile>;

// ---------------------------------------------------------------- music
export const Music = z.object({
  version: z.literal(1),
  source: z.enum(["score", "song", "grid"]),
  /** What music.wav was made from: `box music` skips work when this hasn't moved. */
  key: z.string(),
  file: z.string().optional(),
  bpm: z.number(),
  /** Seconds of every beat the film can use; beat 0 is the film's first frame. */
  beats: z.array(z.number()),
  /** The song's own story, for Claude: energy 0..1 a bar. */
  energy: z.array(z.number()).optional(),
  edit: z.string().optional(),
});
export type Music = z.infer<typeof Music>;

// ---------------------------------------------------------------- the film
/** A picture in a scene: its id, or its id with a start point for a clip. */
export const Pic = z.union([
  z.string().transform((id) => ({ id, from: undefined })),
  z.object({ id: z.string(), from: z.number().min(0).optional() }).strict(),
]);
export type Pic = { id: string; from?: number | undefined };

const base = {
  id: z.string().regex(/^[a-z0-9-]+$/, "lower-case letters, numbers and dashes"),
  /** Length in beats. Four beats is a bar; scenes in whole bars feel right. */
  beats: z.number().int().min(1).max(64),
  /** Which of the look's colours this scene wears (0..5). Neighbours should differ. */
  tone: z.number().int().min(0).max(5).default(0),
  /** How hard the score plays here, 0 (hush) to 5 (everything). */
  energy: z.number().int().min(0).max(5).default(3),
  /** Recorded lines to play, by id, each on a beat of this scene. */
  voice: z.array(z.object({ line: z.string(), beat: z.number().min(0).default(1) })).default([]),
  /** How loud a clip's own sound plays (0 = silent). Music ducks under it. */
  sound: z.number().min(0).max(1).default(0),
  /** Why this scene is here. Never on screen. */
  why: z.string().optional(),
};

const pics = (min: number, max: number) => z.array(Pic).min(min).max(max);
const text = (max: number) => z.string().min(1).max(max);

export const Scene = z.discriminatedUnion("type", [
  /** Pictures on every beat, then the title. */
  z.object({ ...base, type: z.literal("opener"), title: text(40), year: z.string().max(12), pics: pics(3, 24) }).strict(),
  /** One line of words, on their own. */
  z.object({ ...base, type: z.literal("line"), text: text(110), pics: pics(0, 0).default([]) }).strict(),
  /** One picture, as big as it goes. */
  z.object({ ...base, type: z.literal("hero"), pic: Pic, line: text(80).optional(), /** Crop a wide picture to fill the screen. Only for views, never for faces near an edge. */ fill: z.boolean().default(false) }).strict(),
  /** One to six whole pictures together, landing on the beat. */
  z.object({ ...base, type: z.literal("spread"), pics: pics(1, 6), line: text(70).optional() }).strict(),
  /** A month or a chapter: its name, then its pictures. */
  z.object({ ...base, type: z.literal("chapter"), name: text(22), pics: pics(1, 10) }).strict(),
  /** A number that counts up. */
  z.object({ ...base, type: z.literal("number"), value: z.number(), prefix: z.string().max(3).default(""), suffix: z.string().max(4).default(""), decimals: z.number().int().min(0).max(2).default(0), line: text(80), pics: pics(0, 6).default([]) }).strict(),
  /** A ranked list, counted down to number one. */
  z.object({ ...base, type: z.literal("top"), title: text(44), items: z.array(z.object({ text: text(38), detail: text(26).optional(), pic: Pic.optional() }).strict()).min(3).max(5) }).strict(),
  /** One person's card. */
  z.object({ ...base, type: z.literal("person"), name: text(18), pics: pics(1, 5), facts: z.array(z.object({ label: text(26), value: text(34) }).strict()).max(3).default([]) }).strict(),
  /** Something somebody said. */
  z.object({ ...base, type: z.literal("quote"), text: text(130), who: text(30), pic: Pic.optional() }).strict(),
  /** A made-up award: who it's for, then who won it. */
  z.object({ ...base, type: z.literal("award"), award: text(48), nominees: z.array(z.object({ name: text(18), pic: Pic }).strict()).min(1).max(5), winner: text(18) }).strict(),
  /** Bars that race. */
  z.object({ ...base, type: z.literal("bars"), title: text(48), unit: z.string().max(12).default(""), rows: z.array(z.object({ name: text(18), value: z.number().min(0) }).strict()).min(2).max(6) }).strict(),
  /** Everywhere you went, drawn from the photos' own places or from a list. */
  z.object({ ...base, type: z.literal("map"), title: text(44), stops: z.array(z.object({ name: text(24), lat: z.number(), lon: z.number(), pic: Pic.optional() }).strict()).min(1).max(12) }).strict(),
  /** Every picture at once: the finale. Empty pics means everything that isn't out. */
  z.object({ ...base, type: z.literal("wall"), pics: z.array(Pic).max(160).default([]), line: text(60).optional() }).strict(),
  /** The last card. */
  z.object({ ...base, type: z.literal("end"), title: text(48), line: text(60).optional() }).strict(),
  /** A scene written for this film: src/film/custom/<component>.tsx. */
  z.object({ ...base, type: z.literal("custom"), component: z.string().regex(/^[A-Z][A-Za-z0-9]*$/), pics: z.array(Pic).max(40).default([]), props: z.record(z.string(), z.unknown()).default({}) }).strict(),
]);
export type Scene = z.infer<typeof Scene>;
export type SceneOf<T extends Scene["type"]> = Extract<Scene, { type: T }>;

export const LOOKS = ["party", "gala", "letterboard"] as const;
export type LookId = (typeof LOOKS)[number];

export const Film = z.object({
  version: z.literal(1),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  look: z.enum(LOOKS),
  /** wide = 1920x1080 for the TV; tall = 1080x1920 for phones. */
  format: z.enum(["wide", "tall"]).default("wide"),
  music: z.discriminatedUnion("kind", [
    /** Written for this film, to its cuts, on this machine. */
    z.object({ kind: z.literal("score"), bpm: z.number().min(70).max(150), key: z.number().int().min(0).max(11).default(0), seed: z.number().int().default(1) }).strict(),
    /** The family's own song. startBar skips an intro; the end always lands on the song's own ending. */
    z.object({ kind: z.literal("song"), file: z.string(), startBar: z.number().int().min(0).default(0) }).strict(),
  ]),
  /** Off for a quiet film. */
  confetti: z.boolean().default(true),
  scenes: z.array(Scene).min(1),
}).strict();
export type Film = z.infer<typeof Film>;
/** film.json before defaults are filled in, which is how it is written by hand. */
export type FilmInput = z.input<typeof Film>;

export const FPS = 30;
export const sizeOf = (format: Film["format"]): { W: number; H: number } => (format === "wide" ? { W: 1920, H: 1080 } : { W: 1080, H: 1920 });

/** Every picture a scene shows, in order. */
export const picsOf = (s: Scene): Pic[] => {
  switch (s.type) {
    case "hero": return [s.pic];
    case "quote": return s.pic ? [s.pic] : [];
    case "top": return s.items.flatMap((i) => (i.pic ? [i.pic] : []));
    case "award": return s.nominees.map((n) => n.pic);
    case "map": return s.stops.flatMap((i) => (i.pic ? [i.pic] : []));
    case "bars":
    case "end": return [];
    default: return s.pics;
  }
};
