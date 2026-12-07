# Per-city music task (for a Gemini / Lyria agent)

GlobeRun plays one looping track per city during driving. The game already loads
`assets/music/manifest.json` on start. If a city has an entry there, that file replaces
the shared regional loop. Cities without an entry keep the current loop, so tracks can be
added one by one.

## What to produce

For each city below, one instrumental track:

- 90 to 120 seconds, seamless loop (the end flows back into the start, no fade out)
- Upbeat chase energy, 128 to 150 BPM, driving drums and bass
- The local character comes from instruments and scales, not from slowing down
- No vocals, no lyrics, no copyrighted melodies
- MP3, 44.1 kHz stereo, 160 to 192 kbps, loudness about -14 LUFS, peaks below -1 dBTP
- File name: `assets/music/{city-id}.mp3`

## Cities and direction

| city-id | Direction |
|---|---|
| seoul-yeouido | K-pop synth drive, bright arps, gayageum plucks layered on top |
| seoul-gwanghwamun | Gugak fusion: janggu and buk drums with a rock beat, daegeum lead |
| busan-haeundae | Summer beach pop, slap bass, steel drums, sea-breeze synth pads |
| tokyo-minato | J-rock / city pop chase, fast guitar riffs, shamisen stabs |
| shanghai-bund | Neon dragon electro, erhu lead over four-on-the-floor, Chinese pentatonic |
| paris-eiffel | French electro house, accordion riff, filtered disco bass |
| london-westminster | Britpop and drum-and-bass hybrid, rainy-day piano hook, big breakbeat |
| nyc-manhattan | Funk-hop big band, brass stabs, boom-bap drums, street energy |
| rome-colosseum | Epic gladiator rock, orchestral strings, mandolin tremolo |
| san-francisco-gg | 70s car chase funk, wah guitar, clavinet, cowbell |
| tuscany-countryside | Italian folk dance (tarantella feel) on a driving beat, mandolin and fisarmonica |
| singapore-marina | Tropical future bass, gamelan bells, bright plucks |
| dubai-downtown | Arabic EDM, oud lead, darbuka groove, Hijaz scale |
| cairo-giza | Desert rock, ney flute, doumbek, Phrygian dominant scale |
| cape-town | Amapiano and kwaito groove, log drum bass, marimba |
| rio-copacabana | Samba-funk, surdo and tamborim batucada, cavaquinho |
| sydney-harbour | Aussie surf rock, didgeridoo drone under bright guitars |
| training-ground | Light, friendly practice groove, marching snare and whistle synth |

## Manifest

After adding files, write `assets/music/manifest.json`. Only list files that exist.
`ko` and `en` are the track names shown in the lobby.

```json
{
  "seoul-yeouido": { "file": "seoul-yeouido.mp3", "ko": "한강 나이트 드라이브", "en": "Han River Night Drive" },
  "cairo-giza": { "file": "cairo-giza.mp3", "ko": "사막의 질주", "en": "Desert Run" }
}
```

## Check before committing

1. Each file plays and loops without a click at the seam.
2. `node scripts/build.js` passes. Music files are not precached by the service worker,
   so they do not slow the first load.
3. Open the game, fly to a city with a new track and confirm the lobby badge shows its name.
