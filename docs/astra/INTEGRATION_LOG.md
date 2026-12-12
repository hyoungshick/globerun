# Astra asset integration log

- Last integrated astra/3d-assets commit: f764211
- Last PR #56 comment id read: 7656218842
- Date: 2026-12-12

## Integrated
- Task C landmarks: 64 of 75 copied to assets/landmarks/ and loaded per city by LandmarkVault (src/03l_landmark_models.js).
  Animated nodes: wheel, hand_hour, hand_min, water, flame, capsule, cabin. Models face the nearest road (arches stay along Z).
- Task D vehicles: all 18 copied to assets/vehicles/ and mixed into city-themed traffic by VehicleVault (about one themed slot in four).

## Not integrated
- Task A hero and Task B mounts: technically valid, but the procedural balloon-style sculpts look worse than the current Meshy models. Kept the current models. Owner decision, 2026-12-12.
- 11 landmarks below quality, kept on the old builds and re-requested as [ASTRA-TODO #1] to #11:
  cairo-giza__great-sphinx, nyc-manhattan__charging-bull, sydney-harbour__sydney-opera-house, singapore-marina__merlion-park,
  seoul-gwanghwamun__admiral-yi, paris-eiffel__arc-de-triomphe, rome-colosseum__roman-arch, paris-eiffel__louvre-pyramid,
  paris-eiffel__red-windmill, rio-copacabana__sugarloaf-cable, london-westminster__piccadilly.
  When a fix arrives, copy it to assets/landmarks/ and add its key to LandmarkVault.available.

## Open [ASTRA-TODO]
#1 to #11
