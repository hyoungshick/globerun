# Sound effect credits

All files in this folder except `impact_*` are derived straight from Kenney (www.kenney.nl) audio packs. They were trimmed, peak-normalised to -1 dBFS and encoded as mono 44.1 kHz MP3 by `scripts/prepare-sfx.py`. Loops (`*_loop.mp3`) were crossfaded into seamless bodies with 0.1 s wrap-around padding.

| Files | Source pack | License |
| --- | --- | --- |
| `metal_heavy_*`, `metal_med_*`, `plate_heavy_*`, `punch_heavy_*`, `glass_heavy_*` | Kenney Impact Sounds (via github.com/Boyquotes/kenney-impact-sounds-for-godot) | CC0 1.0 |
| `crunch_*`, `lowboom_*`, `laser_*`, `forcefield_0`, `thrust_loop` | Kenney Sci-Fi Sounds (via github.com/Boyquotes/kenney-sci-fi-sounds-for-godot) | CC0 1.0 |
| `ui_click`, `ui_select`, `ui_confirm`, `ui_back`, `ui_open` | Kenney Interface Sounds (via github.com/Calinou/kenney-interface-sounds) | CC0 1.0 |
| `engine_loop`, `skid_loop`, `car_impact_0` | Kenney Starter Kit Racing (github.com/KenneyNL/Starter-Kit-Racing) | MIT, Copyright (c) 2023 Kenney |
| `impact_big_*`, `impact_mid_*`, `impact_light_*` | Cut together by `tools/music/make_impacts.py` from recordings only: the files in `tools/music/recordings` and the `metal_*`, `plate_*` and `punch_*` files of this folder (stereo, 44.1 kHz) | CC0 1.0 |
| `break_0`, `coin_0` | Kenney Starter Kit 3D Platformer (github.com/KenneyNL/Starter-Kit-3D-Platformer) | MIT, Copyright (c) Kenney |

The recordings in `tools/music/recordings` come from the npm package `game-sound-effects` 0.2.5, which publishes its sounds under CC0 1.0: `impact*` and `metalPot*` are from Kenney's Impact Sounds and RPG Audio; `car_crash-*`, `ground_slam-*` and `hammer-*` are from authors on OpenGameArt. They are not shipped with the game.

CC0 assets need no attribution; Kenney is credited anyway. The MIT-licensed files require the copyright notice above to be kept with them.

Vendored runtime files in `vendor/` keep their own licenses: three.js r128 and its examples (MIT), cannon.js 0.6.2 (MIT), Tailwind CSS 3.4.17 (MIT), and the Black Han Sans, Russo One, Inter and Cinzel fonts from Fontsource (SIL Open Font License 1.1).
