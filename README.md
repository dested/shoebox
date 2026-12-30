<p align="center"><img src="docs/film.webp" alt="Moments from the example film" width="720"></p>

# Shoebox

Tip in a year of family photos. Get a film.

You bring the pictures and the stories. Claude looks at every photo, asks you a few questions, and directs a film about your year, with your people in it, cut to music written for it. You watch it in your browser, leave notes on the parts you'd change, and end up with a movie file for the TV.

**[Watch the example](https://github.com/dested/shoebox/releases/latest)**: a year in the life of the Ganders, who are geese.

<img src="docs/shoebox.jpg" alt="The Shoebox studio with a film playing, notes under it and Claude alongside">

## Start

You need a Mac and [Claude Code](https://claude.com/claude-code), which is the **Code** tab in the Claude desktop app. Start a new session there, choose Opus, and paste this:

```text
I want to make a film about my family's year, and I want you to direct it.

Get Shoebox from https://github.com/dested/shoebox and put it in ~/Movies/shoebox. If git isn't installed, download the main branch as a zip instead of installing developer tools. Read its CLAUDE.md all the way through first, because it tells you how to work with me. Then run ./setup.sh, open the studio, and take me through it one step at a time.

I'm not a developer. Handle anything technical yourself, and ask me about my family instead.
```

Setup takes a few minutes. When it's done, a page opens in your browser and you do the rest from there.

Next time, open the `Movies/shoebox` folder in Claude and say "let's keep going".

## How it goes

<img src="docs/drop.jpg" alt="The empty box, waiting for photos" width="420" align="right">

1. **Drag your photos in**, videos and whole folders included. A few hundred is a good number. Star the ones that have to be in the film.
2. **Name the faces.** Shoebox finds them and groups them for you, except the dog, who has to be added by hand.
3. **Tell a few stories.** The trip, the disaster, the thing the kids kept saying. Write them the way you'd tell a friend. This is the part that makes it yours.
4. **Press the orange button.** Claude looks at everything, might ask you something, and pitches you an idea.
5. **Watch, pause, complain.** Type a note at the exact moment something's wrong. Claude fixes it and answers you.
6. **Make the movie file.** You can have it for a TV or tall for phones. Either way you also get a copy small enough to text.

Three looks: **Party** is loud and funny. **Gala** is an awards night for people who have never won anything. **Letterboard** is the one that makes your mother cry. Switch between them whenever you like.

You can use your own song, or have music written for your film. You can put a record button in front of a kid and have them read a line.

## Getting photos off your phone

The easy way: make an album on your iPhone called *Wrapped*, add pictures to it from the couch, and give iCloud a minute. Then tell Claude "use my Wrapped album".

Or in Photos on your Mac: select the pictures, then File, Export, **Export Unmodified Originals**, and drag that folder onto the page.

## Where your pictures go

They stay on your Mac. The faces are found on your Mac, the music is made on your Mac and the film is drawn on your Mac. The one exception is that Claude has to see pictures to direct a film about them, so the ones it looks at are sent to Claude, like anything else you show it. Your original files are never changed.

It costs nothing beyond your Claude plan. There are no other accounts and no keys.

## It isn't only for a year

Birthdays, weddings, a soccer season, a trip, a retirement, the dog. Tell Claude what the film is for.

## If something's off

- **The page says the studio is closed.** Tell Claude "open the studio".
- **You pressed the button and nothing happened.** Tell Claude "I handed it over".
- **A video won't come in.** It may still be in iCloud. Open it once in Photos so it downloads.
- **Anything else.** Tell Claude what you see and let it do the fixing.

---

<details>
<summary>For developers</summary>

TypeScript, React, [Remotion](https://remotion.dev) and Bun. A film is a `film.json` of scenes measured in beats; `src/core/schema.ts` is the format and `CLAUDE.md` is the map. `./box help` lists the commands.

- The score, the instruments and the sound effects are synthesized in `src/audio/`, so there's nothing to license.
- Face finding is OpenCV's YuNet and SFace through ONNX Runtime, on the CPU.
- Each scene is rendered and cached on its own, so a change redraws only what it touched.
- `bun run typecheck`, `bun test`.

It works on Linux too (that's where some of it was built). Album import needs a Mac.

MIT licensed. Remotion has [its own license](https://remotion.dev/license): free for people and small teams, paid for larger companies. The photos in the example are CC0 from Wikimedia Commons ([credits](library/films/the-ganders-2026/CREDITS.md)).

</details>
