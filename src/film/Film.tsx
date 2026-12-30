import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useDelayRender } from "remotion";
import { z } from "zod";
import { filmFrames, place, type Placed } from "../core/clock";
import { Film as FilmSchema, Media, sizeOf, type Pic, type Scene } from "../core/schema";
import { seedOf } from "../core/util";
import { CUSTOM } from "./custom";
import { loadFonts } from "./fonts";
import { beatFn, EASE, prog, SceneProvider, type SceneContext } from "./kit";
import { LOOK } from "./looks";
import { Places } from "./scenes/map";
import { Award, Bars, PersonCard, Top } from "./scenes/people";
import { Chapter, Hero, Opener, Spread, Wall } from "./scenes/pictures";
import { End, Line, Numbers, Quote } from "./scenes/words";

/** Everything a film needs to draw itself: what `box` and the studio both hand over. */
export const FilmBundle = z.object({
  film: FilmSchema,
  media: z.array(Media),
  beats: z.array(z.number()),
  /** Folder under library/, for staticFile. */
  base: z.string(),
  /** The finished soundtrack, played in the studio. Renders are silent; the sound is joined on after. */
  mix: z.string().optional(),
});
export type FilmBundle = z.infer<typeof FilmBundle>;

const Body: React.FC<{ s: Scene }> = ({ s }) => {
  switch (s.type) {
    case "opener": return <Opener s={s} />;
    case "line": return <Line s={s} />;
    case "hero": return <Hero s={s} />;
    case "spread": return <Spread s={s} />;
    case "chapter": return <Chapter s={s} />;
    case "number": return <Numbers s={s} />;
    case "top": return <Top s={s} />;
    case "person": return <PersonCard s={s} />;
    case "quote": return <Quote s={s} />;
    case "award": return <Award s={s} />;
    case "bars": return <Bars s={s} />;
    case "map": return <Places s={s} />;
    case "wall": return <Wall s={s} />;
    case "end": return <End s={s} />;
    case "custom": {
      const C = CUSTOM[s.component];
      if (!C) throw new Error(`No custom scene called ${s.component}. Add it with: ./box scene new ${s.component}`);
      return <C s={s} />;
    }
  }
};

const OneScene: React.FC<{ p: Placed; ctx: Omit<SceneContext, "scene" | "tone" | "dur" | "beat" | "seed"> }> = ({ p, ctx }) => {
  const f = useCurrentFrame();
  const { look, W, H } = ctx;
  const seed = seedOf(p.scene.id) % 9973;
  const value = useMemo<SceneContext>(() => ({ ...ctx, scene: p.scene, tone: look.tones[p.scene.tone] ?? look.tones[0], dur: p.to - p.from, beat: beatFn(p.beatFrames), seed }), [ctx, p, look, seed]);
  const k = p.index === 0 ? 1 : prog(f, 0, look.enterFrames, look.id === "party" ? EASE.inOut : EASE.out);
  return (
    <SceneProvider value={value}>
      <AbsoluteFill style={{ overflow: "hidden", ...look.enter(k, W, H, seed) }}>
        <Body s={p.scene} />
      </AbsoluteFill>
    </SceneProvider>
  );
};

const useFonts = (): boolean => {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Loading the film's typefaces"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadFonts().then(() => { setReady(true); continueRender(handle); }, (e: unknown) => cancelRender(e));
  }, [handle, continueRender, cancelRender]);
  return ready;
};

export const FilmView: React.FC<FilmBundle> = ({ film, media, beats, base, mix }) => {
  const ready = useFonts();
  const f = useCurrentFrame();
  const { W, H } = sizeOf(film.format);
  const look = useMemo(() => (film.confetti ? LOOK[film.look] : { ...LOOK[film.look], Confetti: () => null }), [film.look, film.confetti]);
  const placed = useMemo(() => place(film, beats), [film, beats]);
  const ctx = useMemo(() => {
    const byId = new Map(media.map((m) => [m.id, m]));
    return { look, W, H, tall: H > W, base, media: (p: Pic) => byId.get(p.id), all: media.filter((m) => !m.out && !m.screenshot && !m.burstOf) };
  }, [look, W, H, base, media]);
  if (!ready) return <AbsoluteFill style={{ background: "#000" }} />;
  const end = filmFrames(placed);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {placed.map((p) => (
        <Sequence key={p.scene.id} name={p.scene.id} from={p.from} durationInFrames={p.to - p.from + (p.index === placed.length - 1 ? 0 : look.enterFrames)} premountFor={30}>
          <OneScene p={p} ctx={ctx} />
        </Sequence>
      ))}
      <look.Finish />
      <AbsoluteFill style={{ background: "#000", opacity: prog(f, end - 24, 22, EASE.linear), pointerEvents: "none" }} />
      {mix ? <Audio src={staticFile(`${base}/${mix}`)} /> : null}
    </AbsoluteFill>
  );
};
