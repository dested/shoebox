import { useCurrentFrame } from "remotion";
import type { Media, Pic, SceneOf, Scene } from "../../core/schema";
import { timing, type Timing } from "../timing";
import { useScene, type Box, type SceneContext } from "../kit";

/** The part of the screen that's safe for words and whole pictures: clear of a TV's edges and a phone's buttons. */
export const areaOf = (W: number, H: number): Box => (W > H ? { x: 100, y: 84, w: W - 200, h: H - 168 } : { x: 76, y: 190, w: W - 152, h: H - 430 });

export type At<T extends Scene["type"]> = SceneContext & {
  s: SceneOf<T>;
  f: number;
  area: Box;
  time: Timing;
  /** Scene frame each picture lands on. */
  at: number[];
  /** For the second voice on screen: an accent where the look has one that reads small, otherwise the ink. */
  soft: string;
  /** Pictures the film can find, in order. */
  found: { pic: Pic; m: Media }[];
};
export const useAt = <T extends Scene["type"]>(s: SceneOf<T>, pics: readonly Pic[]): At<T> => {
  const c = useScene();
  const f = useCurrentFrame();
  const time = timing(s);
  return { ...c, soft: c.look.id === "party" ? c.tone.ink : c.tone.a, s, f, area: areaOf(c.W, c.H), time, at: time.pics.map((b) => c.beat(b)), found: pics.flatMap((pic) => { const m = c.media(pic); return m ? [{ pic, m }] : []; }) };
};

/** Cut a box in two: `first` is the share the first part takes. */
export const split = (b: Box, way: "across" | "down", first: number, gap = 60): [Box, Box] =>
  way === "across"
    ? [{ ...b, w: b.w * first - gap / 2 }, { ...b, x: b.x + b.w * first + gap / 2, w: b.w * (1 - first) - gap / 2 }]
    : [{ ...b, h: b.h * first - gap / 2 }, { ...b, y: b.y + b.h * first + gap / 2, h: b.h * (1 - first) - gap / 2 }];
