# Promo video (24 s, 1920 x 1080)

1. `python3 tools/store/film_promo.py s1_globe,s2_intro,s3_chase,s3b_dash,s4_skill,s6_ram,s7_gp /tmp/promo`
   (local server on :8080; coach callouts are hidden while filming).
2. Convert `vendor/fonts` Black Han Sans woff2 to TTF in `/tmp/fonts` (fontTools).
3. `python3 tools/store/promo/compose.py /tmp/promo docs/store/promo_video.mp4`

Cut: takedown hook (부숴라!), globe (실제 지도 위 세계 15개 도시), London bus intro (도시마다 다른 몬스터),
chase (쫓고!), super dash (대시!), Rio barrage (피하고!), ram (들이받아!), Grand Prix (레이스까지!), end card
(쌓인 스트레스, 들이받아 날려버려! / 콘솔급 3D 추격 레이싱, 이제 폰으로). Music: assets/music/default.mp3.
Never films Antarctica, the final boss or the Titan escape stage.
