# GlobeRun city kit (Task E)

This is a follow-up to `docs/astra/README.md`. Every rule in that brief still applies: file format, axes and units, the upload rules, the working loop with `[ASTRA-TODO]` comments, the content rules and the style. Read the brief first if you have not.

Tasks A to D are finished. This task makes the streets look like a polished kart racer. In practice that means bright, clean, rounded shapes, soft light baked into the colours (lighter on top, darker underneath), and plenty of dressing along the road. The road network and the buildings come from real map data, so we place your models along the streets and wrap your facade textures around the building footprints in code.

Current state in game: `docs/astra/refs/scene_seoul.jpg`, `scene_paris.jpg`, `scene_chase.jpg`, `scene_circuit.jpg`. The trees are code-built balls and cones, the buildings are extruded boxes with flat generated textures, and the roadside is nearly empty.

Put everything under `art/astra/citykit/`:

```
art/astra/citykit/trees/      E1
art/astra/citykit/props/      E2
art/astra/citykit/facades/    E3
art/astra/citykit/roof/       E4
art/astra/citykit/previews/   one PNG per model or texture, plus one contact sheet per folder
```

List every file in `art/astra/MANIFEST.json`, under a new `"citykit"` key, with the triangle count, texture sizes, file size and bounding box. Do the tasks in the order E1, E2, E3, E4.

## Shared rules for the kit

- **Shapes.** Soft and rounded, with chunky readable silhouettes at 20 to 80 m. No thin detail that shimmers on a phone screen. Not photoreal, not flat low-poly with hard facets.
- **Baked light.** Bake a gentle top-to-bottom gradient and ambient occlusion into the base colour, so models read well under any time of day.
- **Material.** One material per model. Opaque only: no alpha cards, no `MASK`, no `BLEND`. Leaves are rounded clumps, not cards.
- **Shared atlas.** Every model in a folder uses one shared 1024 x 1024 base-colour atlas, embedded in each `.glb`. This lets us batch the models into a few draw calls.
- **Placement.** Origin at the ground, at the centre of the base (trunk base, pole base). Front +Z where it matters (benches, bus shelter, traffic light faces +Z).
- **No text.** No text, logos, ads or brand marks anywhere.

## E1 Trees and plants (`trees/`)

We place up to 700 trees per city as instanced meshes, so triangle counts matter more here than anywhere else.

| File | What | Height | Triangles (max) |
|---|---|---|---|
| `tree_round_a.glb`, `tree_round_b.glb` | broadleaf street trees, round puffy crowns of 4 to 7 lobes | 6 to 7 m | 600 |
| `tree_tall.glb` | narrow column tree (poplar-like) | 9 m | 500 |
| `tree_pine_a.glb`, `tree_pine_b.glb` | rounded tiered conifers, not sharp cones | 7 to 9 m | 500 |
| `tree_palm_coconut.glb` | curved trunk, 6 to 8 thick fronds | 8 m | 700 |
| `tree_palm_date.glb` | straight ringed trunk, round frond crown | 7 m | 700 |
| `tree_blossom.glb` | cherry blossom, pink round crown | 6 m | 600 |
| `bush_round.glb`, `bush_flower.glb` | roadside bushes, one with small flowers | 1.2 m | 300 |
| `flowerbed_4m.glb` | low planted bed, 4 m x 1 m, tiles along a kerb | 0.5 m | 400 |

The crowns are rounded and slightly lumpy, with light baked on top and a darker underside. Use clean greens, not olive or grey. Trunks are simple tapered cylinders with 6 to 8 sides.

Add two separate meshes in each tree file, named `trunk` and `crown`, so we can sway the crown in the wind.

## E2 Street and track props (`props/`)

| File | What | Size | Triangles (max) |
|---|---|---|---|
| `lamp_single.glb` | street lamp, curved arm. The head mesh is named `lamp_glow` and is emissive. | 6 m tall | 500 |
| `lamp_double.glb` | lamp with two arms, `lamp_glow` heads | 7 m tall | 700 |
| `traffic_light.glb` | pole with one 3-lamp head facing +Z. The lamps are separate meshes `light_red`, `light_amber`, `light_green`, all emissive. | 5 m tall | 600 |
| `bench.glb` | park bench facing +Z | 1.8 m long | 400 |
| `bus_shelter.glb` | open shelter facing +Z, blank panels | 4 m x 1.6 m x 2.6 m | 800 |
| `planter_box.glb` | box planter with a rounded shrub | 1.6 m x 0.8 m | 400 |
| `bollard.glb` | short rounded post | 0.9 m | 120 |
| `hydrant.glb` | fire hydrant | 0.8 m | 250 |
| `bin.glb` | street bin | 1 m | 200 |
| `cone.glb` | traffic cone, orange with white bands | 0.7 m | 150 |
| `barrier_stripe_4m.glb` | red and white road barrier, 4 m, tiles end to end | 1 m tall | 250 |
| `guardrail_4m.glb` | metal crash barrier, 4 m, tiles end to end | 0.8 m tall | 250 |
| `fence_4m.glb` | low painted fence, 4 m, tiles end to end | 1.1 m tall | 250 |
| `hedge_4m.glb` | trimmed hedge, 4 m, tiles end to end | 1.2 m tall | 300 |
| `tyre_stack.glb` | stack of 4 coloured tyres for corners on circuits | 1.1 m | 400 |
| `flag_pole.glb` | pole with a plain coloured flag mesh named `flag` (we wave it in code) | 6 m | 300 |
| `balloon_arch.glb` | balloon arch over a 14 m wide road, for start lines | 14 m x 7 m | 1,500 |

Pieces marked "tiles end to end" must meet seamlessly when placed every 4 m along +X.

## E3 Building facades (`facades/`)

These are textures, not models. We wrap them around building footprints taken from the map.

- **One tile.** A tile covers **24 m wide x 48 m tall**: 6 bays of 4 m and 12 floors of 4 m.
- **Seamless.** It must repeat seamlessly left to right and top to bottom.
- **Files per style.** Each style is three files:
  - `<style>_color.jpg`, 512 x 1024, the base colour with baked shading. The windows are dark, not lit.
  - `<style>_night.jpg`, 512 x 1024, greyscale. White where windows glow at night, black elsewhere. Vary it so about 40% of the windows are lit.
  - `<style>_ground.jpg`, 512 x 128, the ground floor (24 m x 6 m) in the same style: entrances and shop fronts with blank signs, no text. This strip repeats along the street.

| Style | For | Look |
|---|---|---|
| `glass_tower` | downtowns everywhere | blue-teal glass curtain wall, light mullions, a few coloured spandrel panels |
| `apartment_east_asia` | Seoul, Tokyo, Shanghai, Busan, Singapore | white and pastel slab with balconies, window frames and AC units |
| `stone_europe` | Paris, London, Rome | cream stone, tall windows with shutters or iron balconies, cornice lines |
| `stucco_warm` | Rome, Rio, Dubai, Cairo, Cape Town | warm plaster (terracotta, ochre, sand), deep windows, small balconies |
| `brick_city` | New York, London, San Francisco | red-brown brick, white window frames, fire-escape hints |
| `shophouse_tropical` | Singapore, Sydney, Rio | colourful two- and three-storey fronts with shutters, repeated across the tile |

Keep each colour JPEG at or under 180 KB and each night or ground JPEG at or under 60 KB.

Also deliver one roof texture, `roof_flat.jpg` (512 x 512, 24 m x 24 m, seamless): light grey roofing with panel seams and a few stains.

## E4 Roof props (`roof/`)

| File | What | Triangles (max) |
|---|---|---|
| `roof_ac_unit.glb` | boxy AC unit, 2 m | 150 |
| `roof_water_tank.glb` | round tank on legs, 3 m tall | 300 |
| `roof_stair_hut.glb` | small stair housing with a door, 3 x 3 x 3 m | 200 |
| `roof_antenna.glb` | mast with dishes, 5 m | 250 |
| `roof_garden.glb` | 6 x 6 m planted patch with a bench | 600 |

## Budgets for the whole kit

- Up to 4 MB for E1, E2 and E4 together.
- Up to 3 MB for E3.
- Each `.glb` must pass the Khronos glTF Validator with 0 errors. Core glTF only.

## How we check

For each model or texture, we will:

1. validate it and check its budget;
2. place it in three cities (Seoul, Paris, Rome) and the training circuit;
3. look at it from the chase camera at 10 to 60 m, by day and at night;
4. measure the draw calls and frame time before and after.

Anything that looks noisy, too dark, off-style or too heavy comes back to you as an `[ASTRA-TODO]` comment.
