# Task: refreshing background music (Gemini / Lyria)

The current chase music is heavy (one track is industrial metal). We want bright, refreshing, summery tracks: the feeling of an open-top drive on a clear day. Generate them with Lyria and add them to `assets/music/`.

## Tracks

| Key (file name) | Used for | Direction |
| --- | --- | --- |
| `default.mp3` | every city without its own track | Bright future-funk / city-pop drive. Clean funky guitar, slap bass, sparkling synth plucks, claps, airy pads. 124 BPM, major key. |
| `asia_neon.mp3` | Seoul, Tokyo, Singapore and other Asian cities | Fresh J/K city-pop drive, glassy electric piano, bell synths, crisp drums. 128 BPM. |
| `euro_grand.mp3` | London, Paris, Rome and other European cities | Uplifting nu-disco with light strings and a bouncy bassline. 122 BPM. |
| `coastal_festival.mp3` | Busan, Sydney, Rio, Hawaii ring stage, tutorial | Tropical house: marimba, steel-drum accents, soft plucks, warm sub. 118 BPM. |
| `americas_rush.mp3` | New York, Los Angeles, desert escape stage | Sunny pop-rock drive: bright clean guitars, driving drums, synth lead hooks. 136 BPM. |
| `mideast_oasis.mp3` | Dubai, Cairo and other Middle East cities | Airy electro with oud-like plucks over a bright four-on-the-floor. 124 BPM. |

Keep the Antarctic final on its current intense track (now remastered as `antarctica-final`, see `remaster.py`).

Do these six first. Per-city tracks (the older table below) are optional and come later.

## Requirements for every track

- Instrumental only, no vocals or spoken words.
- Upbeat and light: no distorted guitars, no heavy dubstep bass, no dark minor drones.
- 90 to 120 seconds, built to loop seamlessly: the last bar must flow back into the first (same tempo and key, no fade-out, no long reverb tail).
- Energy stays steady and driving all the way through, with no long breakdown, because the music runs under a 60-second chase.
- Leave room for sound effects and voice: avoid harsh 2 to 5 kHz peaks and keep the lead not too loud.

## Export

1. MP3, 44.1 kHz stereo, 192 kbps.
2. Loudness: -16 LUFS integrated, true peak at or below -1 dBTP, for example:
   `ffmpeg -i in.wav -af loudnorm=I=-16:TP=-1:LRA=9 -ar 44100 -b:a 192k assets/music/<key>.mp3`
3. Trim leading and trailing silence so the loop is gapless.

## Register them

Replace `assets/music/manifest.json` (currently `{}`) with entries like:

```json
{
  "default":          { "file": "default.mp3",          "ko": "청량 드라이브",       "en": "Clear Sky Drive" },
  "asia_neon":        { "file": "asia_neon.mp3",        "ko": "아시아 시티팝 드라이브", "en": "Asia City-Pop Drive" },
  "euro_grand":       { "file": "euro_grand.mp3",       "ko": "유럽 누디스코",       "en": "Euro Nu-Disco" },
  "coastal_festival": { "file": "coastal_festival.mp3", "ko": "해변 트로피컬",       "en": "Coastal Tropical" },
  "americas_rush":    { "file": "americas_rush.mp3",    "ko": "아메리카 선샤인 러시",  "en": "Americas Sunshine Rush" },
  "mideast_oasis":    { "file": "mideast_oasis.mp3",    "ko": "오아시스 일렉트로",    "en": "Oasis Electro" }
}
```

The game looks a city up as: its own city id, then its region key (the names above), then `default`. A city id key (for example `"seoul-gwanghwamun"`) can be added later for a city-specific track.

Then run `npm run build`, commit `assets/music/*`, `index.html` and `sw.js` on a new branch and open a pull request. Music is not precached by the service worker, so the file size does not affect the first load.

## Later (optional): per-city tracks

Same requirements as above (bright and refreshing first, local colour through instruments and scales, never dark or heavy). File `assets/music/<city-id>.mp3`, manifest key = the city id.

| city-id | Local colour (keep it bright) |
|---|---|
| seoul-gwanghwamun | Gugak fusion pop: janggu groove, daegeum lead over clean synths |
| busan-haeundae | Summer beach pop, slap bass, steel drums, sea-breeze pads |
| tokyo-minato | City pop, shamisen accents, glassy keys |
| shanghai-bund | Bright electro, erhu lead, pentatonic plucks |
| paris-eiffel | French house, accordion riff, filtered disco bass |
| london-westminster | Light liquid drum-and-bass, piano hook |
| nyc-manhattan | Funky big-band pop, brass stabs |
| rome-colosseum | Sunny Italo-disco, mandolin tremolo |
| san-francisco-gg | 70s sunshine funk, wah guitar, clavinet |
| singapore-marina | Tropical future bass, gamelan bells |
| dubai-downtown | Airy Arabic electro, oud lead |
| cairo-giza | Bright desert pop, ney flute, doumbek |
| cape-town | Amapiano groove, marimba |
| rio-copacabana | Samba-funk, cavaquinho |
| sydney-harbour | Surf pop, bright guitars |
| training-ground | Light, friendly practice groove |

## Check before committing

1. Each file loops without a click at the seam.
2. `node scripts/build.js` passes.
3. Open the game, fly to a city and confirm the lobby badge shows the new track name.
