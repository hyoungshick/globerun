# Task: story art and voice for GlobeRun ("The Cryo Core")

This brief is for Gemini (image and TTS). Everything the game needs is listed here; the game code that plays the
story is written already and shows a plain fallback until the files exist.

## What to deliver

| Item | Count | Where |
| --- | --- | --- |
| Character sheets (do these first) | 3 | `tools/story/art/sheet_hero.png`, `sheet_echo.png`, `sheet_titan.png` |
| Story panels | 20 | `tools/story/art/<id>.png` (ids in the table below) |
| Voice clips | 20 | `assets/voice/story_<id>_0.mp3` plus entries in `assets/voice/manifest.json` |

Commit on a new branch and open a pull request. Do not edit any other file.

## Story in one paragraph

Deep under the Antarctic ice, the **Cryo Core** wakes up and fires cold light at fifteen cities. Each city's
landmark turns into a vehicle-monster carrying a **Core shard**. The **HERO** (a silent racer) and **ECHO**
(HERSOFT mission control on the radio) chase the monsters city by city. On the way: energy rings over Hawaii,
a Grand Prix against the freed monsters, and a first meeting with the **CRYO TITAN**, which the hero can only
escape. With all fifteen shards the hero goes to Antarctica, beats the Titan, and the landmarks come home.

## Art style (every image)

- 1920 x 1080 PNG, landscape 16:9.
- Bright, glossy, **toy-like 3D render** that matches the game: chunky rounded shapes, simple low-poly buildings,
  saturated colours, soft daylight unless the panel says otherwise. Look at `tools/story/ref/*.png` and the game
  itself (https://hyoungshick.github.io/globerun/) before starting.
- Family friendly: no blood, no injured people, no real brand logos, **no text or letters anywhere in the image**
  (the game draws subtitles). Real landmarks are fine.
- Keep the **bottom 22%** of every panel free of faces and important action; subtitles go there.
- Same characters in every panel: build the three character sheets first and use them as references for all panels.

## Characters

**HERO** (silent racer). Use `tools/story/ref/hero_front.png`, `hero_three_quarter.png`, `hero_back.png`.
Round, glossy lilac-pink body, white muzzle and belly, two short purple horns, big round eyes, yellow-rimmed racing
goggles on the forehead, little stubby arms. Usually rides the pink-and-white sports car you can see in the game.
Expressive but never talks.

**ECHO** (new character, HERSOFT mission control). Design her for the first time in `sheet_echo.png`:
a cheerful young operator in the same toy-like style (big head, small body), short teal bob hair, orange-and-navy
HERSOFT team jacket, one-ear headset with a mic, a tablet in hand. Front, side and three-quarter views plus three
expressions (smiling, alarmed, overjoyed).

**CRYO TITAN** (final boss). Start from `tools/story/ref/final_boss_cryo_titan.png` (lilac six-legged mech).
For the story make it grander but keep the colours and the six legs: an ice crown of crystal spikes on top, a
glowing ice-blue core in the chest, frost on the legs, two cold blue eyes. Huge next to the hero.
Put front, side and a close-up of the face in `sheet_titan.png`.

**Monsters** (vehicle-monsters from each city). References:

| Reference | Monster |
| --- | --- |
| `boss_00.png` | Seoul: tiger war-wagon tank |
| `boss_01.png` | Busan: shark jet-car |
| `boss_02.png` | Tokyo: neon transform mech |
| `boss_03.png` | Shanghai: dragon-dance racer |
| `boss_04.png` | Paris: clockwork spider-mech |
| `boss_05.png` | London: armored double-decker bus |
| `boss_06.png` | New York: bull monster cab |
| `boss_07.png` | Rome: scythe chariot |
| `boss_08.png` | San Francisco: crawler mech |
| `boss_09.png` | Singapore: merlion hydro mech |
| `boss_10.png` | Dubai: falcon jet-turbine rig |
| `boss_11.png` | Cairo: scarab six-leg mech |
| `boss_12.png` | Cape Town: rhino truck |
| `boss_13.png` | Rio: carnival wing-dragon truck |
| `boss_14.png` | Sydney: boomerang mech truck |

When a panel names a monster, match its reference. When monsters carry a shard, show a small glowing ice-blue
crystal set into them.

## Panels

The spoken line is shown for context; the image must not contain it.

| # | id | scene | speaker | picture | line |
| --- | --- | --- | --- | --- | --- |
| 1 | `op1` | opening | narrator | Night over the Antarctic ice shelf with green aurora. Under the cracked ice glows a huge ice-blue crystal core (the Cryo Core), light pulsing through the cracks. No characters. | Deep under the Antarctic ice, something woke up. |
| 2 | `op2` | opening | narrator | A stylized globe seen from space. Fifteen thin ice-blue beams leave Antarctica and land on cities around the world (Seoul, Tokyo, Paris, London, New York, Cairo, Sydney and others). | The Cryo Core sent its cold light across the world. |
| 3 | `op3` | opening | narrator | Split panel of three cities at once: in Seoul the tiger war-wagon tank (ref boss_00) bursts out near Gwanghwamun, in Paris the clockwork spider-mech (ref boss_04) climbs off the Eiffel Tower, in London the armored double-decker bus (ref boss_05) rolls past Big Ben. Each monster has a small glowing ice-blue shard in it. Tiny cartoon citizens run, nobody is hurt. | Wherever it landed, the city's own landmarks turned into monsters. |
| 4 | `op4` | opening | echo | Two halves. Left: ECHO in the HERSOFT control room with a headset, pointing at a holographic world map with red monster markers. Right: the HERO in the pink sports car (ref hero_*), pulling the yellow goggles down over its eyes, ready to go. | Racer, this is Echo. Every monster carries a shard of the Core. Chase them down and bring the shards home! |
| 5 | `rg1` | rings | echo | Close-up of the sports car dashboard. Three small ice-blue shards float above it, glowing and pointing toward a map of the Pacific Ocean on the screen. | Three shards, and they're humming. Something in the Pacific is calling them. |
| 6 | `rg2` | rings | echo | Sunny Hawaiian coastal road with palm trees and a turquoise sea. A long line of giant floating golden rings of light curves along and above the road, some over jump ramps. | Rings of pure Core energy over Hawaii. Fly through as many as you can! |
| 7 | `rg3` | rings | narrator | The HERO in the sports car flying through a golden ring in mid-air, sparkles bursting, big smile. | Every ring makes the racer a little stronger. |
| 8 | `gp1` | grandprix | narrator | The defeated monsters (refs boss_00 to boss_06), now without shards and with friendly, cheeky faces painted on, gathered at the entrance of a big racing stadium with checkered flags. | Freed from the Core, the defeated monsters were not done yet. |
| 9 | `gp2` | grandprix | echo | Starting grid of a proper race circuit with red and white curbs and barriers. The HERO's sports car on pole position, the tiger tank (boss_00) and the shark jet-car (boss_01) beside it, more monsters behind. Red start lights are on. | They want a real race. Three laps, no shortcuts. Show them who's fastest! |
| 10 | `gp3` | grandprix | narrator | The start lights turn green; everyone launches off the line in a burst of tire smoke and confetti, crowd cheering in the stands. | The Monster Grand Prix begins! |
| 11 | `es1` | escape | titan | Storm clouds and falling snow over a desert highway. The CRYO TITAN (ref final_boss_cryo_titan, with an ice crown and a glowing blue core in its chest) crashes down onto the road ahead of the HERO, ice spikes erupting around its six legs. | Little racer. Those shards belong to me. |
| 12 | `es2` | escape | echo | ECHO in the control room, red alert lights flashing, both hands on the desk, shouting into the headset. The big screen shows the Titan. | That's the Cryo Titan itself! You can't beat it yet. Run! |
| 13 | `es3` | escape | narrator | The HERO's car swerving away at full speed, the Titan's huge shadow and a wave of ice spikes chasing right behind it. | Survive. Keep the shards. Live to fight another day. |
| 14 | `es4` | escape_after | titan | The Titan stands still on the highway in the snowstorm, watching the HERO's tail lights disappear into the distance, then turns back toward the south. | Run, then. I will wait for you at the bottom of the world. |
| 15 | `fn1` | final | echo | Fifteen ice-blue shards spinning together into one glowing key above the HERSOFT cargo jet, which flies over an icy ocean toward Antarctica. | All fifteen shards. This is it. We're going to Antarctica. |
| 16 | `fn2` | final | titan | An icy plain at sunset under aurora. The HERO in the sports car faces the giant CRYO TITAN; the Cryo Core glows behind the Titan. | You came. Then let the cold take you. |
| 17 | `ed1` | ending | narrator | The Titan breaking apart into sparkling harmless ice crystals; the Core's light changes from cold blue to warm gold, melting the snow around it. | The Titan fell, and the Core's light turned warm again. |
| 18 | `ed2` | ending | narrator | Dawn montage: Gwanghwamun, the Eiffel Tower and Big Ben restored and shining. Small, friendly versions of the former monsters wave from the streets with the citizens. | One by one, the landmarks came home. |
| 19 | `ed3` | ending | echo | ECHO in the control room throwing the headset in the air, teammates cheering, confetti, the world map all green. | You did it, racer. The whole world is cheering for you! |
| 20 | `ed4` | ending | narrator | The HERO standing on the sports car under fireworks above a small stylized globe, waving. Leave the top third calm for the HERSOFT logo. | Until the next race. |

## Voice

The lines, speakers and mood notes are in `tools/story/story_lines.py`. Spoken audio is **English only**; the
Korean text there is the subtitle.

| Speaker | Gemini voice | Note |
| --- | --- | --- |
| narrator | Charon | warm storyteller |
| echo | Kore | same voice as the in-game mission control |
| titan | Fenrir | slow, deep, cold |

1. Audition: `python tools/story/story_voice.py --only op1,op4,es1 --out audition` and listen. If a voice does not fit,
   try others with `--voice-narrator`, `--voice-titan` (Echo stays Kore). Write down the final choice.
2. Generate all: `python tools/story/story_voice.py` (writes `gemini_story_out/story_<id>_0.wav`; re-run after rate limits).
3. Listen to every take. The words must match exactly; re-generate any that add, drop or change words.
4. Convert each WAV to `assets/voice/story_<id>_0.mp3` with the chain for its speaker:
   - narrator (clean, no radio):
     `ffmpeg -y -i IN.wav -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,loudnorm=I=-16:TP=-1.5:LRA=7,apad=pad_dur=0.1" -ar 24000 -ac 1 -c:a libmp3lame -b:a 64k OUT.mp3`
   - echo (radio, same as the HQ voice): the chain in `tools/voice/VOICE_TASK.md` step 4.
   - titan (deeper, with a cold hall echo):
     `ffmpeg -y -i IN.wav -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,asetrate=24000*0.86,aresample=24000,atempo=1.08,aecho=0.8:0.6:60|140:0.25|0.15,lowpass=f=6000,loudnorm=I=-16:TP=-1.5:LRA=7,apad=pad_dur=0.15" -ar 24000 -ac 1 -c:a libmp3lame -b:a 64k OUT.mp3`
5. Add one entry per clip to `assets/voice/manifest.json`: key `story_<id>` with
   `[{ "en": <line>, "ko": <subtitle>, "dur": <seconds, two decimals from ffprobe> }]`. Keep all existing keys.

## Acceptance

- 3 sheets and 20 panels, 1920 x 1080 PNG, no text in any image, same-looking hero, Echo and Titan everywhere.
- 20 mp3 clips, words exactly as in `story_lines.py`, each clip starts within 50 ms of speech, no clipping.
- Pull request lists the voices used.
