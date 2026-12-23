# Sound effect credits

The files in this first table are derived from Kenney (www.kenney.nl) audio packs. They were trimmed, peak-normalised to -1 dBFS and encoded as mono 44.1 kHz MP3 by `scripts/prepare-sfx.py`. Loops (`*_loop.mp3`) were crossfaded into seamless bodies with 0.1 s wrap-around padding.

| Files | Source pack | License |
| --- | --- | --- |
| `metal_heavy_*`, `metal_med_*`, `plate_heavy_*`, `punch_heavy_*`, `glass_heavy_*` | Kenney Impact Sounds (via github.com/Boyquotes/kenney-impact-sounds-for-godot) | CC0 1.0 |
| `crunch_*`, `lowboom_*`, `laser_*`, `forcefield_0`, `thrust_loop` | Kenney Sci-Fi Sounds (via github.com/Boyquotes/kenney-sci-fi-sounds-for-godot) | CC0 1.0 |
| `ui_click`, `ui_select`, `ui_confirm`, `ui_back`, `ui_open` | Kenney Interface Sounds (via github.com/Calinou/kenney-interface-sounds) | CC0 1.0 |
| `engine_loop`, `skid_loop`, `car_impact_0` | Kenney Starter Kit Racing (github.com/KenneyNL/Starter-Kit-Racing) | MIT, Copyright (c) 2023 Kenney |
| `break_0`, `coin_0` | Kenney Starter Kit 3D Platformer (github.com/KenneyNL/Starter-Kit-3D-Platformer) | MIT, Copyright (c) Kenney |

CC0 assets need no attribution; Kenney is credited anyway. The MIT-licensed files require the copyright notice above to be kept with them.

## Field recordings

Cut, mixed and pitched by `scripts/prepare-recorded-sfx.py`. Checked on 2026-12-24 against the per-file licence lists of the packages they came in (Debian/Ubuntu `copyright` files of supertuxkart-data, cdogs-sdl-data, sonic-pi-samples, minetest-data and hyperrogue-music; `Third Party Notices.md` of the npm package com.mavrodiev.asset-library 1.4.0). FS is freesound.org.

| Files | Source recording | Author | License |
| --- | --- | --- | --- |
| `fw_burst_*`, `fw_launch`, `fw_finale` | Fireworks show, FS 132273 | sl130594 | CC0 1.0 |
| `fw_crackle` and the crackle in `fw_burst_*`, `fw_finale` | Campfire, FS 508110 | ahriik | CC0 1.0 |
| the low thump in `fw_burst_*`, `fw_finale`, `blast_*` | Distant boom, FS 149966 | NenadSimic | CC0 1.0 |
| `blast_0`, `blast_1` | Explosion, FS 186951 | ReadeOnly | CC0 1.0 |
| `blast_2` | tnt_explode, Minetest Game | Minetest contributors | CC0 1.0 |
| `cineboom` | misc_cineboom (Sonic Pi samples), FS 177242 | Northern_Monkey | CC0 1.0 |
| `rubble_0` | Debris, FS 703247 | xkeril | CC0 1.0 |
| `metal_real_*` | Metal hit, FS 406562 | Anthousai | CC0 1.0 |
| `metal_slam` | Metal door, FS 48980 | Lunardrive | CC0 1.0 |
| `glass_real_*` | Bottle, FS 212698 | dasebr | CC0 1.0 |
| `wood_*` | Wood crack, FS 183450 | utsuru | CC0 1.0 |
| `boost_burst`, `life_jet`, `life_burner`, the turbine in `life_heli_loop` | Gas burst, FS 166542 | Nic3_one | CC0 1.0 |
| `roar_0` | Roar, FS 85568 | JoelAudio | CC0 1.0 |
| `roar_1` | FS 158687 | Kirat | CC0 1.0 |
| `thunder_0` | FS 840628 | loganzsound | CC0 1.0 |
| `thunder_1` | FS 534023 | Fission9 | CC0 1.0 |
| `thunder_2` | FS 473864 | Kragnour | CC0 1.0 |
| `rain_loop` | FS 157487 | loopbasedmusic | CC0 1.0 |
| `gust` | FS 352421 | joseph.larralde | CC0 1.0 |
| `amb_night_loop` | Crickets, FS 175020 | sengjinn | CC0 1.0 |
| `amb_birds_loop` | Forest birds, FS 570492 | Nox_Sound | CC0 1.0 |
| `swell` | Cymbal, FS 219836 | rubberduckie | CC0 1.0 |
| `life_crow_*`, `life_gull_*` | misc_crow (Sonic Pi samples), FS 54973. The gulls are this crow, pitched up along a gull's call | davidworksonline | CC0 1.0 |
| `life_chirp_*`, `life_falcon_0` | Exotic birds, FS 182501 (the falcon is slowed) | swiftoid | CC0 1.0 |
| `life_parrot_*` | Exotic birds, FS 115758 | mpfeiffer | CC0 1.0 |
| `life_flutter`, the blades in `life_heli_loop` | Stick through air, FS 352719; perc_swash (Sonic Pi samples), FS 60009 | Dalesome; qubodup | CC0 1.0 |
| the thud in `life_heli_loop` | FS 504626 | leonelmail | CC0 1.0 |
| `life_whale` | ambi_glass_rub, FS 198403, about two octaves down | ani_music | CC0 1.0 |
| `life_horn` | Locomotive horn, FS 278176, at half speed | kangaroovindaloo | CC0 1.0 |
| `life_bell` | Singing bowl, FS 421829; metal hit, FS 406562 | dersinnsspace; Anthousai | CC0 1.0 |
| `crowd_cheer` | FS 148153, trimmed | jordiroquer | CC BY 3.0 |
| `applause` | soundbible.com/989, trimmed | Mike Koenig | CC BY 3.0 |
| `car_horn` | soundbible.com/1048, trimmed | Mike Koenig (edit: Marianne Gagnon) | CC BY 3.0 |
| `splash_big` | FS 226381, trimmed | eddybennet | CC BY 3.0 |
| `splash_small` | FS 61015, trimmed | Kayyy | CC BY 3.0 |
| `life_drop` | a chime made for the game | HERSOFT | own work |

The CC BY recordings are named in the ending credits too. Do not add share-alike (CC BY-SA), non-commercial or GPL sounds to this folder; `tools/qa/unit/audio.cjs` checks that every file has a source here.

Vendored runtime files in `vendor/` keep their own licenses: three.js r128 and its examples (MIT), cannon.js 0.6.2 (MIT), Tailwind CSS 3.4.17 (MIT), and the Black Han Sans, Russo One, Inter and Cinzel fonts from Fontsource (SIL Open Font License 1.1).
