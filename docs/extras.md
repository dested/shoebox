# Optional extras

Shoebox needs no accounts and no keys. Two things it can't do alone, if the family asks for them. Both cost a little money on their own account, so say so first and let them decide.

A key goes in a file called `.env` in this folder (git ignores it). Ask them to paste it into that file themselves, never into the chat, and never print it.

## A narrator who sounds like a movie trailer

`ELEVENLABS_API_KEY` from elevenlabs.io. Prefer a person: a grandparent reading three lines with the record button beats any voice you can buy. For the trailer joke, though:

- `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_192` with `model_id: "eleven_v4"`. Check their docs for the current model before you write the call.
- Make each line its own file. Generate two takes and check each one says exactly the words: voice models sometimes loop a line or read a direction out loud.
- `./box line add "Narrator" "..."`, then master the file into place the way `src/audio/voice.ts` does with a recording (`saveTake`).

## Pictures of things that never happened

The dog as a superhero. `OPENAI_API_KEY` from platform.openai.com, their current best image model, at top quality.

- **Pets and imaginary scenes, yes. Real people, no.** Don't put a real person's face or body into a picture that isn't real, however sweet the idea.
- Work from two or three of their own photos of the pet. List its markings in the prompt (the white sock, the torn ear) and compare the result with the photo at full size: eye color, markings, number of legs.
- One scene written for that one animal. The same cape and sunset twice reads as a template.
- Show the real photo first, then the picture. Drop it in with `./box add` like any other.
