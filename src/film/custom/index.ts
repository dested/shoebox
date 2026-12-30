/**
 * Scenes written for one film. `./box scene new <Name>` adds the file and the line here.
 * Every one takes the scene from film.json and draws it with the kit, so it follows the film's look, format and beat.
 */
import type React from "react";
import type { SceneOf } from "../../core/schema";
// imports

export type CustomScene = React.FC<{ s: SceneOf<"custom"> }>;
export const CUSTOM: Record<string, CustomScene> = {
  // scenes
};
