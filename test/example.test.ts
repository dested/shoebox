import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { check } from "../src/cli/check";
import { inFilm, read, ROOT } from "../src/core/store";
import { Scene } from "../src/core/schema";

test("the example film is one a family could open today", () => {
  const film = read("the-ganders-2026", "film");
  if (!film) throw new Error("the example has no film.json");
  expect(check("the-ganders-2026", film).findings.filter((f) => f.level === "error")).toEqual([]);
  for (const m of read("the-ganders-2026", "media")?.items ?? []) expect(existsSync(inFilm("the-ganders-2026", m.src))).toBe(true);
});

test("the film guide covers every kind of scene", () => {
  const guide = readFileSync(`${ROOT}/.claude/skills/make-the-film/SKILL.md`, "utf8");
  for (const o of Scene.options) expect(guide).toContain(`\`${o.shape.type.value}\``);
});

test("nothing but the example is ever committed from library/", () => {
  const kept = Bun.spawnSync(["git", "ls-files", "library"], { cwd: ROOT }).stdout.toString().split("\n").filter(Boolean);
  expect(kept.filter((f) => !f.startsWith("library/films/the-ganders-2026/"))).toEqual([]);
  expect(readdirSync(`${ROOT}/library`).length).toBeGreaterThan(0);
});
