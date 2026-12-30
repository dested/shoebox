import type { LookId } from "../../core/schema";
import type { Look } from "../kit";
import { gala } from "./gala";
import { letterboard } from "./letterboard";
import { party } from "./party";

export const LOOK: Record<LookId, Look> = { party, gala, letterboard };
