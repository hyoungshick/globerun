# Sound effect credits

The files below, except the crash mixes, are derived from Kenney (www.kenney.nl) audio packs. They were trimmed, peak-normalised to -1 dBFS and encoded as mono 44.1 kHz MP3 by `scripts/prepare-sfx.py`. Loops (`*_loop.mp3`) were crossfaded into seamless bodies with 0.1 s wrap-around padding.

| Files | Source pack | License |
| --- | --- | --- |
| `metal_heavy_*`, `metal_med_*`, `plate_heavy_*`, `punch_heavy_*`, `glass_heavy_*` | Kenney Impact Sounds (via github.com/Boyquotes/kenney-impact-sounds-for-godot) | CC0 1.0 |
| `crunch_*`, `lowboom_*`, `laser_*`, `forcefield_0`, `thrust_loop` | Kenney Sci-Fi Sounds (via github.com/Boyquotes/kenney-sci-fi-sounds-for-godot) | CC0 1.0 |
| `ui_click`, `ui_select`, `ui_confirm`, `ui_back`, `ui_open` | Kenney Interface Sounds (via github.com/Calinou/kenney-interface-sounds) | CC0 1.0 |
| `engine_loop`, `skid_loop`, `car_impact_0` | Kenney Starter Kit Racing (github.com/KenneyNL/Starter-Kit-Racing) | MIT, Copyright (c) 2023 Kenney |
| `break_0`, `coin_0` | Kenney Starter Kit 3D Platformer (github.com/KenneyNL/Starter-Kit-3D-Platformer) | MIT, Copyright (c) Kenney |

## Crash mixes

`crash_0..3` and `crash_heavy_0..3` are mixed by `scripts/prepare-crash.py` from these recordings, taken from the Ubuntu 24.04 packages named (their `copyright` files state each licence):

| Source | Author | Package | License |
| --- | --- | --- | --- |
| Explosion | ZAQraven | supertuxkart-data, `sfx/explosion.ogg` | CC0 1.0 |
| Explosion | ReadeOnly (freesound.org 186951) | cdogs-sdl-data, `sounds/explosion/0.ogg` | CC0 1.0 |
| Explosions | from public domain sounds on freesound.org | endless-sky-data, `final explosion small.wav`, `final explosion medium.wav` | Public domain |
| Rock break | AlanCat (freesound.org 381645) | endless-sky-data, `asteroid crunch medium.wav` | Public domain |
| Struck object | hullum (freesound.org 415581) | sonic-pi-samples, `perc_impact2.flac` | CC0 1.0 |
| Taiko, bass drums, tom | Frank Wen and contributors, FluidR3 GM | fluid-soundfont-gm | MIT, Copyright (c) 2000-2002, 2008 Frank Wen |
| Steel, punch, car impact | Kenney, the files above | - | CC0 1.0 / MIT |

CC0 assets need no attribution; Kenney is credited anyway. The MIT-licensed files require the copyright notice above to be kept with them.

Vendored runtime files in `vendor/` keep their own licenses: three.js r128 and its examples (MIT), cannon.js 0.6.2 (MIT), Tailwind CSS 3.4.17 (MIT), and the Black Han Sans, Russo One, Inter and Cinzel fonts from Fontsource (SIL Open Font License 1.1).
