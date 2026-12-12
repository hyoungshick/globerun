# Astra asset integration log

- Last integrated astra/3d-assets commit: 2d38621
- Last PR #56 comment id read: 7656928222 (own [ASTRA-TODO #12] posted as 7657761198)
- Date: 2026-12-12

## Integrated
- Task C landmarks: 74 of 75 in assets/landmarks/, loaded per city by LandmarkVault (src/03l_landmark_models.js).
  Animated nodes: wheel, blades (windmill, local Z), hand_hour, hand_min, water, flame, capsule, cabin.
  Models face the nearest road (arches stay along Z).
  - 2026-12-12 (astra 90849aa, 2d38621): ten re-made landmarks from [ASTRA-TODO #1, #2, #4 to #11] added:
    great-sphinx, charging-bull, merlion-park, admiral-yi, arc-de-triomphe, roman-arch, louvre-pyramid,
    red-windmill, sugarloaf-cable, piccadilly. All pass the Khronos validator (0 errors, 0 warnings, core glTF only),
    2,000 to 4,600 triangles, 512 px atlas, 90 to 186 KB, sizes match the brief, arches keep the 9 x 9 m opening clear.
  - Code: windmill blades spin about local Z; a high water jet (Merlion spout) pulses in width instead of height so it
    stays on the mouth; the Sugarloaf cabin rides the sloped cable between the peaks (LandmarkVault.TRACKS).
- Task D vehicles: all 18 copied to assets/vehicles/ and mixed into city-themed traffic by VehicleVault (about one themed slot in four).

## Not integrated
- Task A hero and Task B mounts: technically valid, but the procedural balloon-style sculpts look worse than the current Meshy models. Kept the current models. Owner decision, 2026-12-12.
- sydney-harbour__sydney-opera-house (astra 90849aa): valid, but the shells read as solid black from the side and back
  in game. Kept the old build; re-requested as [ASTRA-TODO #12].
  When a fix arrives, copy it to assets/landmarks/ and add its key to LandmarkVault.available.

## QA (2026-12-12, this integration)
- full_sweep phone: 32/32, no page errors.
- Draw calls (avg, main -> branch): Seoul 437 -> 451, London 522 -> 498, Rome 620 -> 613. Frame time on software
  rendering within noise. Heap after 7 stages back to 57 MB on both (no leak).
- assets/ +1.45 MB (ten landmark files).
- sim 10 runs, steps 0,4,8, car casual: branch 10/10, 7/10, 8/10; main 10/10, 9/10, 5/10 (within noise).

## Open [ASTRA-TODO]
#12 (Sydney Opera House shells). #1 to #11 done.
