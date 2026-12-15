# Astra asset integration log

- Last integrated astra/3d-assets commit: 3b20d95
- Last PR #56 comment id read: 7747395687 ([DONE #13] to [DONE #16], then [ASTRA-STATUS])
- Date: 2026-12-16

## Integrated
- Task E city kit (2026-12-16, astra b632364, faed94b, 2162a03, 3b20d95; brief docs/astra/CITY_KIT.md on docs/astra-citykit):
  33 GLBs (Khronos 0 errors, 0 warnings, core glTF, one material each, trees 146 to 664 triangles, props 110 to 1,280,
  roof 148 to 592) and 19 facade JPEGs (512 x 1024 colour, greyscale night masks, 512 x 128 ground strips, 512 roof),
  copied to assets/citykit/ (2.6 MB). Loaded by CityKit (src/03m_city_kit.js) with the map; every use falls back to the
  procedural version.
  - Trees: per flora kind a mix of variants, every fifth street tree a bush, instanced per variant per 400 m square.
  - Street lamps (single, double on wide roads; head glows at night), traffic lights at junctions, benches, bins,
    planters, hydrants, bollards and bus shelters on sidewalks (up to 260 a city, kept off roads, water, landmarks, trees).
  - OSM buildings: city-kit facades per city style (towers glass), UV 24 m x 48 m, night window masks, a 6 m ground-floor
    ring 7 cm proud of the wall, roof_flat on roofs, up to 140 roof props on mid-rise flat roofs.
  - Not used yet: cone, barrier_stripe_4m, guardrail_4m, fence_4m, hedge_4m, tyre_stack, flag_pole, balloon_arch,
    flowerbed_4m (circuit and track dressing, next step).
- Task C landmarks: all 75 in assets/landmarks/, loaded per city by LandmarkVault (src/03l_landmark_models.js).
  Animated nodes: wheel, blades (windmill, local Z), hand_hour, hand_min, water, flame, capsule, cabin.
  Models face the nearest road (arches stay along Z).
  - 2026-12-12 (astra 90849aa, 2d38621): ten re-made landmarks from [ASTRA-TODO #1, #2, #4 to #11] added:
    great-sphinx, charging-bull, merlion-park, admiral-yi, arc-de-triomphe, roman-arch, louvre-pyramid,
    red-windmill, sugarloaf-cable, piccadilly. All pass the Khronos validator (0 errors, 0 warnings, core glTF only),
    2,000 to 4,600 triangles, 512 px atlas, 90 to 186 KB, sizes match the brief, arches keep the 9 x 9 m opening clear.
  - Code: windmill blades spin about local Z; a high water jet (Merlion spout) pulses in width instead of height so it
    stays on the mouth; the Sugarloaf cabin rides the sloped cable between the peaks (LandmarkVault.TRACKS).
  - 2026-12-12 (astra 89bdf2a, [ASTRA-TODO #12]): sydney-opera-house re-made with ivory tile on every side and the
    dark glass recessed only in the +Z ends. Validator 0 errors, 0 warnings, core glTF only; 9,760 triangles (P2 limit
    10,000), 512 px atlas, 313 KB (limit 600 KB), 44 x 28 x 35 m, single `shell` node. In game the sails read white
    from the front, 120, 180 and 240 degrees.
- Task D vehicles: all 18 copied to assets/vehicles/ and mixed into city-themed traffic by VehicleVault (about one themed slot in four).

## Not integrated
- Task A hero and Task B mounts: technically valid, but the procedural balloon-style sculpts look worse than the current Meshy models. Kept the current models. Owner decision, 2026-12-12.

## QA (2026-12-12, Sydney Opera House fix)
- full_sweep phone: 32/32, no page errors.
- Draw calls (avg, main -> branch): Seoul 472 -> 475, London 467 -> 467, Rome 513 -> 499, Sydney 437-489 -> 455-487
  (four Sydney runs each; noise). Frame time on software rendering within noise. Heap after 7 stages 70.8 -> 70.9 MB
  (first stage 69 MB; no leak).
- assets/ +0.31 MB (one landmark file).
- sim 10 runs, steps 0,4,8, car casual: branch 10/10, 9/10, 8/10; main (previous run) 10/10, 9/10, 5/10.

## QA (2026-12-12, ten re-made landmarks)
- full_sweep phone: 32/32, no page errors.
- Draw calls (avg, main -> branch): Seoul 437 -> 451, London 522 -> 498, Rome 620 -> 613. Frame time on software
  rendering within noise. Heap after 7 stages back to 57 MB on both (no leak).
- assets/ +1.45 MB (ten landmark files).
- sim 10 runs, steps 0,4,8, car casual: branch 10/10, 7/10, 8/10; main 10/10, 9/10, 5/10 (within noise).

## Open [ASTRA-TODO]
None. #1 to #16 done.
