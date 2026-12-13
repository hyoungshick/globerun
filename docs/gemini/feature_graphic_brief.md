# Google Play feature graphic brief (for Gemini)

Update (Dec 2026): the monsters and the hero's car were rebuilt as sculpted 3D models. Redraw the feature
graphic so they match the game (references in `docs/gemini/refs/`). Everything else below is unchanged.

Size: 1024 x 500 px, PNG/JPEG, no transparency. Keep the logo and key characters inside the central 900 x 420 area.

## Message
One look should say: real world cities, rebuilt from real maps, running on their live local time and weather, where a hero chases landmark monsters.

## Composition
- Split the wide frame into 2 or 3 city slices that blend into each other with diagonal light seams, left to right:
  1. Seoul at night: Gwanghwamun gate, neon street, light rain on the asphalt.
  2. Paris at golden hour: Eiffel Tower, warm sunset sky.
  3. London in a downpour or Tokyo at noon: Big Ben or Tokyo Tower, clear contrast with slice 1.
- Each slice shows a city block seen from slightly above, like a 3D map: real street grid, toy-like low-poly buildings, landmark in the back.
- A small local-time chip in the corner of each slice (e.g. "SEOUL 21:40 🌧", "PARIS 18:10 ☀", "LONDON 13:05 🌧"). Small, not dominant.
- Center: the hero (pale sky-blue fennec fox with gold goggles and an orange striped scarf, sheet 17b) in the in-game modern red sports roadster (sheet 17, not a classic Cobra) drifting toward the right with speed lines and sparks.
- Around: 3 or 4 landmark monsters fleeing and smashing debris, drawn to match the new in-game models in `docs/gemini/refs/`
  (one per slice if possible): the white-tiger pavilion wagon (`monster_seoul.png`) in Seoul, the navy-and-brass
  clockwork dome with yellow porthole eyes (`monster_paris.png`) in Paris, the red double-decker bus with Big Ben on
  its roof (`monster_london.png`) in London, or the hot-pink neon mech (`monster_tokyo.png`) in Tokyo.
  Give legged monsters sturdy legs in their own colours (the grey legs in the renders are placeholders).
- The hero's car must match `docs/gemini/refs/hero_car.png`: red open roadster, white stripes, chrome roll bar,
  round yellow headlights.
- Logo: "GLOBE RUN" in heavy rounded block letters, gold gradient (cream to yellow to orange) with a dark brown outline and warm glow, placed top-center or left-center. Same style as the in-game title.
- Optional small red ribbon under the logo: "몬스터 추격 레이싱" (or "MONSTER CHASE" for English).

## Style
- Bright, saturated, glossy stylized 3D like top mobile racing games. Not photo-real, not flat clip art.
- Avoid pure black or white backgrounds. Night slice uses deep blue and violet with neon, not black.
- No other text. No "#1", "Best", "Free", store badges or prices (Google Play policy).
- Do not show Antarctica, ice caves or the final boss (story twist).

## Deliverables
- docs/store/feature_graphic.png (with logo, KO ribbon)
- docs/store/feature_graphic_en.png (same, EN ribbon)
- docs/store/feature_graphic_bg.png (no text, for later edits)
