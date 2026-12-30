import React from "react";
import { Composition, staticFile } from "remotion";
import { z } from "zod";
import { filmFrames, place } from "../core/clock";
import { FPS, sizeOf } from "../core/schema";
import { FilmBundle, FilmView } from "./Film";

const Props = z.object({ slug: z.string(), bundle: FilmBundle.optional() });
const Loaded: React.FC<z.infer<typeof Props>> = ({ bundle }) => (bundle ? <FilmView {...bundle} mix={undefined} /> : null);

/** One composition; `box` writes the film it plays to library/films/<slug>/work/bundle.json. */
export const Root: React.FC = () => (
  <Composition
    id="Film"
    component={Loaded}
    schema={Props}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={300}
    defaultProps={{ slug: "the-ganders-2026" }}
    calculateMetadata={async ({ props }) => {
      const r = await fetch(staticFile(`films/${props.slug}/work/bundle.json`));
      if (!r.ok) throw new Error(`No work/bundle.json for ${props.slug}. Run: ./box mix ${props.slug}`);
      const bundle = FilmBundle.parse(await r.json());
      const { W, H } = sizeOf(bundle.film.format);
      return { durationInFrames: filmFrames(place(bundle.film, bundle.beats)), width: W, height: H, props: { ...props, bundle } };
    }}
  />
);
