# Task: redraw the story panels for the new monster models

The game's monsters, the Cryo Titan and the hero's car were rebuilt as sculpted 3D models. Eleven story panels
and the Titan character sheet still show the old boxy designs, so they no longer match what players see in the
game. Redraw only those, with the new designs. Everything else in `GEMINI_STORY_TASK.md` (story, Echo, hero,
style rules, panel lines) still applies; no voice work is needed.

## What to deliver

| Item | File |
| --- | --- |
| New Titan character sheet (do this first) | `tools/story/art/sheet_titan.png` |
| Redrawn panels | `tools/story/art/op3.png`, `gp1.png`, `gp2.png`, `gp3.png`, `es1.png`, `es2.png`, `es3.png`, `es4.png`, `fn2.png`, `ed1.png`, `ed2.png` |

1920 x 1080 PNG each. Commit on a new branch and open a pull request; do not edit any other file.
Leave the other nine panels (`op1`, `op2`, `op4`, `rg1`, `rg2`, `rg3`, `fn1`, `ed3`, `ed4`) as they are.

## References (new models, rendered from the game)

All in `tools/story/ref/v2/`. Each monster has a three-quarter view and a side view.

| Reference | Monster | Look in one line |
| --- | --- | --- |
| `boss_00_*` | Seoul | white tiger with black stripes carrying a red-and-gold Joseon pavilion and a rocket-arrow rack |
| `boss_01_*` | Busan | teal shark car with a huge toothy jaw, pink tentacle trim, jet nozzles |
| `boss_02_*` | Tokyo | small hot-pink neon sports mech with a big rear wing |
| `boss_03_*` | Shanghai | long red-and-gold dragon-dance racer with a white lion-dance head |
| `boss_04_*` | Paris | navy-and-brass clockwork dome with Eiffel lattice, gears and two yellow porthole eyes, on mech legs |
| `boss_05_*` | London | red riveted double-decker bus with an angry toothy grille, Big Ben clock tower and a cannon on the roof |
| `boss_06_*` | New York | yellow taxi with bull horns and a black bull nose grille |
| `boss_07_*` | Rome | bronze gladiator-helmet chariot with a red crest and scythe wheels |
| `boss_08_*` | San Francisco | red crab with big claws and a little Golden Gate bridge on its back, on mech legs |
| `boss_09_*` | Singapore | pale-blue limousine with a golden-maned lion head and a fish-scale tail |
| `boss_10_*` | Dubai | gold-and-white falcon supercar with a beak nose and twin jet turbines |
| `boss_11_*` | Cairo | lapis-and-gold scarab shell with a pharaoh face mask, on mech legs |
| `boss_12_*` | Cape Town | black armored truck with a big ivory rhino horn and a roof rack |
| `boss_13_*` | Rio | carnival float truck with a green dragon head, rainbow feathered wings and feather plumes |
| `boss_14_*` | Sydney | rusty orange outback truck with kangaroo ears and a bull bar, on mech legs |
| `titan_*` | Cryo Titan | giant crystal ice golem: jagged pale-blue crystal body, deep-blue face with fierce white eyes, crown of ice spikes |
| `hero_car_*` | Hero's car | red open roadster with white stripes, chrome roll bar, round yellow headlights; the light-blue fox hero with brass goggles drives it |

The thin grey legs in the renders are placeholders from the game engine: in the panels, give the legged monsters
sturdy legs in their own colours. Otherwise keep each body's shape, colours and face as in the reference, so a
player recognises the monster at a glance. Keep the toy-like glossy 3D style of the existing panels.

## Cryo Titan, new look (sheet_titan.png)

The Titan is now a **giant crystal ice golem**, not a six-legged mech. Front, side and a face close-up:
massive shoulders and arms made of jagged pale-blue ice crystal, a deep-blue face with fierce glowing white eyes,
a crown of ice spikes, frost mist around its feet. It is many times taller than the hero's car. Keep the glowing
ice-blue **Cryo Core** as a separate thing it guards (as in the story), not part of its body.

## Panels to redraw

Same picture, line and rules as in `GEMINI_STORY_TASK.md`, with these monsters:

| id | change |
| --- | --- |
| `op3` | Seoul: tiger pavilion wagon (`boss_00`) near Gwanghwamun. Paris: clockwork dome (`boss_04`) climbing off the Eiffel Tower. London: double-decker bus (`boss_05`) past Big Ben. Each carries a small glowing ice-blue shard. |
| `gp1` | The freed monsters at the stadium entrance: `boss_00`, `boss_01`, `boss_02`, `boss_04`, `boss_05`, `boss_06`, with friendly cheeky faces, no shards. |
| `gp2` | Starting grid: hero's car on pole, tiger wagon (`boss_00`) and shark car (`boss_01`) beside it, more monsters behind (`boss_02`, `boss_06`). |
| `gp3` | Green lights: the same field launching off the line. |
| `es1` | The new Titan (golem) crashing down onto the desert highway ahead of the hero's car, ice spikes erupting. |
| `es2` | Echo's big screen shows the new Titan. |
| `es3` | The new Titan's shadow and ice spikes chasing the hero's car. |
| `es4` | The new Titan standing in the snowstorm, watching the tail lights, turning south. |
| `fn2` | Hero's car facing the new Titan on the icy plain, the Cryo Core glowing behind it. |
| `ed1` | The new Titan breaking apart into harmless sparkling crystals; the Core's light turns warm gold. |
| `ed2` | Seoul, Paris and London restored; small friendly versions of the new monsters waving with citizens. |

## Acceptance

- 1 sheet and 11 panels, 1920 x 1080 PNG, no text or letters anywhere in the images.
- Every monster recognisable from its reference; the Titan matches the new sheet in every panel.
- Bottom 22% of each panel free of faces and important action (subtitles go there).
- Hero, Echo and the hero's car look the same as in the panels that are not being redrawn.
