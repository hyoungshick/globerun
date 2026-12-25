# Sound effect credits

The files below, except the crash mixes, are derived from Kenney (www.kenney.nl) audio packs. They were trimmed, peak-normalised to -1 dBFS and encoded as mono 44.1 kHz MP3 by `scripts/prepare-sfx.py`. Loops (`*_loop.mp3`) were crossfaded into seamless bodies with 0.1 s wrap-around padding.

| Files | Source pack | License |
| --- | --- | --- |
| `metal_heavy_*`, `metal_med_*`, `plate_heavy_*`, `punch_heavy_*`, `glass_heavy_*` | Kenney Impact Sounds (via github.com/Boyquotes/kenney-impact-sounds-for-godot) | CC0 1.0 |
| `crunch_*`, `lowboom_*`, `laser_*`, `forcefield_0`, `thrust_loop` | Kenney Sci-Fi Sounds (via github.com/Boyquotes/kenney-sci-fi-sounds-for-godot) | CC0 1.0 |
| `ui_click`, `ui_select`, `ui_confirm`, `ui_back`, `ui_open` | Kenney Interface Sounds (via github.com/Calinou/kenney-interface-sounds) | CC0 1.0 |
| `engine_loop`, `skid_loop`, `car_impact_0` | Kenney Starter Kit Racing (github.com/KenneyNL/Starter-Kit-Racing) | MIT, Copyright (c) 2023 Kenney |
| `break_0`, `coin_0` | Kenney Starter Kit 3D Platformer (github.com/KenneyNL/Starter-Kit-3D-Platformer) | MIT, Copyright (c) Kenney |

## Collision parts

`imp_*` (the parts a collision is played from) and `crash_ko_0..1` (the takedown) are mixed by `scripts/prepare-crash.py` from the recordings below. The Pixabay originals are not in this repository: the [Pixabay Content License](https://pixabay.com/service/license-summary/) allows commercial use and adaptation without attribution, but not passing the files on as they are.

| Source | Author | License |
| --- | --- | --- |
| [Car Crash Sound Effect](https://pixabay.com/sound-effects/film-special-effects-car-crash-sound-effect-376874/) | DRAGON-STUDIO | Pixabay Content License |
| [Car Crash Sound](https://pixabay.com/sound-effects/film-special-effects-car-crash-sound-376882/) | DRAGON-STUDIO | Pixabay Content License |
| [Hard Heavy Impact](https://pixabay.com/sound-effects/film-special-effects-hard-heavy-impact-515256/) | DRAGON-STUDIO | Pixabay Content License |
| [Boom Crash](https://pixabay.com/sound-effects/horror-boom-crash-487664/) | DRAGON-STUDIO | Pixabay Content License |
| [Clank Car Crash Collision](https://pixabay.com/sound-effects/film-special-effects-clank-car-crash-collision-6206/) | qubodup (freesound_community) | Pixabay Content License |
| [Broken Glass Impact](https://pixabay.com/sound-effects/broken-glass-impact-454859/) | Universfield | Pixabay Content License |
| Crushed Can (Pixabay 89783), Crushing Beer Cans (26055), Wire in Grass 1 (101343), Demolition Lift and Load (32974) | freesound_community | Pixabay Content License |
| Impact sounds: metal, plate, wood, soft, punch, mining | Kenney, Impact Sounds | CC0 1.0 |
| `car_crash-1/2`, `clang-1..3`, `ground_slam-1/4`, `wood_chop-1/3/5` | OpenGameArt authors, as packaged in the npm package game-sound-effects 0.2.5, which states CC0 for every file | CC0 1.0 |
| Bass drums, tom and taiko, FluidR3 GM (Ubuntu package fluid-soundfont-gm) | Frank Wen and contributors | MIT, Copyright (c) 2000-2002, 2008 Frank Wen |

CC0 assets need no attribution; Kenney is credited anyway. The MIT-licensed files require the copyright notice above to be kept with them.

Vendored runtime files in `vendor/` keep their own licenses: three.js r128 and its examples (MIT), cannon.js 0.6.2 (MIT), Tailwind CSS 3.4.17 (MIT), and the Black Han Sans, Russo One, Inter and Cinzel fonts from Fontsource (SIL Open Font License 1.1).

## Fireworks, party popper, breaking tree

Built by `scripts/prepare-fireworks.py` from recordings only.

| Files | Source | Licence |
|---|---|---|
| `firework_0` to `firework_4` | "fireworks show" by sl130594, freesound.org/people/sl130594/sounds/132273/ (as shipped in SuperTuxKart's data, `sfx/fireworks_show.ogg`): single shells cut from the show | CC0 |
| `fwcrackle_0`, `popper_0`, `popper_1` | SFX Kit by Wyzowl (npm `@fastmotion/sfx` 0.7.0): `celebration-fireworks`, `celebration-popper`, `celebration-confetti` | CC0 |
| `tree_snap_0` to `tree_snap_2` | OpenGameArt authors via npm `game-sound-effects` 0.2.5: `twig_snap-1`, `twig_snap-2`, `wood_chop-1/3/5`, pitched down; low knock from the FluidR3 drums used for the collision parts | CC0 (drums MIT) |
