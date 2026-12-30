---
name: custom-scene
description: Write a scene made for one family's film - the height chart, the group chat, the dog's-eye view. Use when a film needs its one-of-a-kind scene, or when no built-in scene type fits the idea.
---

# A scene of their own

```bash
./box scene new HeightChart     # makes src/film/custom/HeightChart.tsx and wires it in
```

In film.json: `{ "id": "height-chart", "type": "custom", "component": "HeightChart", "beats": 12, "tone": 2, "energy": 3, "pics": ["p1a2b3c"], "props": { "inches": [41, 44] } }`

Then `./box sheet height-chart` and look at eight frames of it. `./box check` can't see inside a custom scene, so time its words yourself: about a third of a second each, plus one. Repeat until it's the best thing in the film.

## Rules that keep it renderable

- **Everything is a function of the frame.** `useCurrentFrame()` counts from 0 at the scene's start. No CSS transitions or animations, no `useEffect` timers, no `Date`, no `Math.random` (use `rng(seed)`). A frame has to come out the same every time, in any order.
- **Time in beats.** `beat(2)` is the frame of beat 2. Things that land, land on beats. `beat(0.5)` works.
- **Draw with the look.** `look.Words`, `look.Print`, `<Backdrop />`, `tone.bg/ink/a/b`. Then the scene follows when they switch looks. Check it in all three, and tall, if they might want a phone version: read `W`, `H`, `tall`.
- **Whole pictures.** Lay them out with `contain`, `spread` or `wall` from the kit, never `object-fit: cover` in a box of another shape.
- **`props` is parsed** with zod at the top of the file. Put the family's data in film.json and the drawing in the file.
- SVG, HTML and canvas all render. No WebGL, no network, no new packages unless there's no other way.

## The kit (`src/film/kit.tsx`)

| | |
| --- | --- |
| `useScene()` | `W H tall dur beat look tone seed media(pic) all scene` |
| `prog(f, at, len, ease?)` | 0 to 1 over `len` frames from `at` |
| `pop(f, at)` | 0 to 1 with a bounce |
| `usePulse()` | kicks to 1 on every beat, dies away |
| `useBeat()` | how many beats have gone by |
| `<look.Words text box at as="display\|say" align valign max />` | words set as large as the box allows |
| `<look.Print tile pic at index />` | a whole picture in the look's frame, landing at `at` |
| `<look.Confetti at seed tone />` | for when it's earned. Put it before the words so it stays behind them |
| `contain / spread / wall` | boxes for one picture, a few, or a lot |
| `areaOf(W, H)` | the part of the screen that's safe for words |

`src/film/scenes/` has fourteen worked examples. Start from the nearest one.

## Ideas that have worked

- A **height chart** that grows from January's pencil mark to December's.
- The **group chat**, rebuilt big enough to read, bubbles landing on beats. Real messages, word for word.
- A **receipt** printing out: 41 grilled cheeses, 9 lost gloves, 1 kitten.
- A **weather report** of one person's moods, by month.
- **Same place, every season**, one doorway, the people changing.
- A **nature documentary** about the youngest, with a recorded grown-up narrating in a whisper.
- A **security camera**: everything the dog did when nobody was home.
- **Subway map** of the year, each line a person, crossing at the days they were all together.
