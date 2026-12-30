---
name: make-the-film
description: How to turn a box of photos and stories into a film - finding the idea, the running order, writing film.json, pacing, words, music. Read before writing or restructuring any film.
---

# Make the film

## Find the idea first

A list of nice moments in date order is a slideshow. A film has an idea that makes you see the year differently. Look for:

- **The thing that kept happening.** Four flat tires. A dog in the back of every shot. Dad asleep in eleven countries.
- **The gap between the plan and the day.** The perfect picnic, then the rain picture.
- **A small person's point of view.** The year according to a five-year-old, with their facts.
- **A change you can see.** January's baby teeth, December's gap. Same doorway, twelve months.

Say the idea to yourself in one sentence. Every scene either serves it, sets it up or gets a laugh. Cut the rest, including good pictures.

## The shape that works

About two and a half to three and a half minutes for a year. Fifteen to twenty-five scenes. In a room, it goes:

1. **Everybody, fast** (opener). Every face within eight seconds. People look for themselves first; give them that and they relax.
2. **A joke** by second twelve, so they know what kind of film it is. A `number` does this well.
3. **The year, in chapters.** Seasons or trips, not twelve months: twelve of anything is a list. Vary what's between them: a quote, a hero, a person.
4. **People.** A card each if the family is six or fewer. Same length for each, same number of facts. Kids check.
5. **The silly peak**: an award, a top five, a race of bars. Loudest music, most color.
6. **The turn.** One quiet line, energy 0 or 1. Then the one picture that's the whole reason for the film, full screen, no words, held longer than feels comfortable.
7. **Everyone** (wall), then a short, warm end card. Out before they reach for a phone.

Alternate: big then small, words then pictures, fast then held. Never three of the same scene type in a row. Never two neighbors with the same `tone`.

## film.json

Beats, not seconds. Four beats is a bar; use whole bars (4, 8, 12, 16) so scenes change on the downbeat. At 118 bpm a bar is 2 seconds, at 100 it's 2.4, at 90 it's 2.7.

```json
{
  "version": 1, "slug": "the-parkers-2026", "title": "The Parkers 2026",
  "look": "party", "format": "wide", "confetti": true,
  "music": { "kind": "score", "bpm": 118, "key": 2, "seed": 3 },
  "scenes": [
    { "id": "open", "type": "opener", "beats": 16, "tone": 0, "energy": 4, "title": "The Parkers", "year": "2026", "pics": ["p1a2b3c", "..."] }
  ]
}
```

Every scene has `id` (they read it under the player, so name it the way they would: `grandpa`, `the-move`, never `hush` or `scene-4`), `type`, `beats`, `tone` 0-5, `energy` 0-5, and may have `why`, `voice`, `sound`. A picture is `"p1a2b3c"`, or `{ "id": "v4d5e6f", "from": 6.5 }` to start a clip at 6.5 seconds.

| type | for | needs | good length |
| --- | --- | --- | --- |
| `opener` | everybody, then the title | `title`, `year`, `pics` 3-24 | 16 with 10-14 pictures |
| `line` | words alone | `text` | 4-8 |
| `hero` | one picture, as big as it goes | `pic`, optional `line`, `fill` for a view | 6-8, or 12 for the big one |
| `spread` | 1-6 pictures landing on beats | `pics`, optional `line` | 8 |
| `chapter` | a season, a trip | `name`, `pics` 1-10 | 8-16 |
| `number` | a count that lands | `value`, `line`, optional `prefix` `suffix` `decimals` `pics` | 8 |
| `top` | three to five, counted down | `title`, `items` (number one first) with `text`, `detail`, `pic` | 12-20 |
| `person` | somebody's card | `name`, `pics` 1-5, `facts` up to 3 | 8-12 |
| `quote` | what they really said | `text`, `who`, optional `pic` | 8 |
| `award` | nominees, a drumroll, a winner | `award`, `nominees` 1-5, `winner` | 16 |
| `bars` | a race | `title`, `rows` 2-6, `unit` | 12 |
| `map` | where they went | `title`, `stops` with `name`, `lat`, `lon`, optional `pic` | 12-20 |
| `wall` | every picture, pulling back from one | nothing (empty `pics` means all), optional `line` | 12-16 |
| `end` | goodbye | `title`, optional `line` | 8 |
| `custom` | a scene nobody has seen before | `component` | see the custom-scene skill |

`./box check` knows the limits and says what's wrong in words. Trust it over this table.

## One thing nobody expects

Every film gets at least one scene made for this family alone, a `custom` one. The height chart on the kitchen door, growing. The dog's year from two feet off the ground. The group chat, rebuilt. It's the scene they'll tell people about. The custom-scene skill shows how; it takes one file.

## Clips and voices

A second of a real laugh is worth more than any music. Look through every clip with sound (`./box strip <id>` to choose the start) and give at least two of them `"sound": 0.8` or more; the music steps back by itself. Clips play inside any scene that takes pictures.

Better still, put a voice in it. `./box line add "Theo" "Technically it was my idea" --direction "very serious"` puts a record button on their page. Then `"voice": [{ "line": "theo-ab12cd", "beat": 1 }]` on a scene. A kid reading the title, a grandparent reading the last line. Short lines; write how they talk. The film works before the line is recorded and picks it up when it is.

## Looks

- **party**: loud color, supergraphics that turn on the beat, big soft type. Funny years, small kids, Wrapped energy. 112-124 bpm.
- **gala**: night sky, struck gold, a flashbulb on every picture. An awards night for people who've never won one. Funny because it's so serious. 96-104 bpm.
- **letterboard**: felt board, push-in letters, taped-up prints. Warm, homemade. The one that makes them cry. 84-94 bpm.

They can switch looks on their page at any time and the film redraws. Re-read your lines after a switch: gala and letterboard set titles in capitals.

## Music

`score` writes a piece for this film: it follows each scene's `energy`, drops out before a big moment, hits it, and lands on the last card. `key` (0-11) and `seed` change the tune. If they say "I don't love the music", try three seeds before anything else.

`song` uses one they dropped in. `./box song "<name>"` shows its tempo, bars and energy. The film cuts it to length on a bar line and always ends on the song's real ending. `startBar` skips a long intro. Line your energy up with the song's: put the big scene where the song is big.

Energy is the film's heartbeat. Write the row of numbers out before you write scenes: `4 3 3 2 4 3 4 3 4 5 1 4 5 4`. If it's flat, so is the film.

## Before they see it

`./box check`, `./box mix`, `./box sheet`. Read every page of the sheet at full size and ask, of each frame: would I pause here? Can a kid read that in time? Is somebody's face behind a word? Are there two frames that feel the same? Then `./box sheet <scene>` on anything you doubt. Fix it, look again. The first version you're happy with is the second-best one.
