# Shoebox

`CLAUDE.md` is the map: what this is, how a film is made, where the code lives. Read it first.

- Studio: `./box studio`, http://localhost:7337 (tries 7338, 7339, 7437, 7537 and 7637 if it's taken).
- Remotion's own editor, for working on scenes: `bun run remotion`, port 7340.
- Check: `bun run typecheck`, `bun test`, `./box sheet` on the example film.
- On a Mac, drawing frames needs a session on its screen. Over SSH the browser never ticks and `sheet` and `render` say so; `status`, `add`, `mix` and `check` are fine there.
