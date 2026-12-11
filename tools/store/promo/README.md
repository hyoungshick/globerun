# Promo video (28.5 s, 1920 x 1080)

1. `python3 tools/store/film_promo.py s1_globe,s2_intro,s3_chase,s4_skill,s6_ram,s7_gp /tmp/promo` (local server on :8080)
2. Convert `vendor/fonts` Black Han Sans woff2 to TTF in `/tmp/fonts` (fontTools), then `python3 tools/store/promo/make_assets.py`
   for the captions and the end card.
3. Encode each scene (captions faded in on scenes 1, 2, 4 and 6), join with the concat demuxer, add
   `assets/music/default.mp3` with a fade-out and `loudnorm=I=-16`.

Scene order: globe lobby, London bus intro, chase behind the bus, Rio firework barrage, Seoul takedown replay,
Grand Prix, end card. Never films Antarctica, the final boss or the Titan escape stage.
