# Astra asset integration log

- Last integrated astra/3d-assets commit: 89bdf2a
- Last PR #56 comment id read: 7658306919 ([DONE #12] 7658303865, then [ASTRA-IDLE])
- Date: 2026-12-12

## Integrated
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
None. #1 to #12 done; Astra posted [ASTRA-IDLE] (comment 7658306919).
