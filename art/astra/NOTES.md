# GlobeRun • Astra

Original procedural toy sculpts, metre units, +Z forward. MANIFEST lists GLBs. JPEG colour atlases and geometric highlights, no normal maps. PNG sheets are orthographic studio previews. Validated with Khronos gltf-validator. Game integration and device profiling remain with the project team.

## A
Seated origin. Facial targets live on the skinned face mesh. Use rotation-only turn and tuck poses with the mixer. The specified crank lies far below chibi leg reach, so pedal extends the legs via joint translations and stretches the connecting surfaces. Check this stylization and joint clearance in game. The scarf uses two articulated tabs.

## B
Use the seat node in world space, including its local Z offset. The animals have rounded articulated segments with rigid weights. Enable the selected dmgN_wrap by setting its matching dmgN_wrap_pivot bone scale to (1,1,1), reset to zero to hide. Skinned mesh visibility alone cannot be authored in core glTF. For bike damage change the dmgN_basket node scale directly. Set visible=true as needed. Swap the matching JPEG with flipY=false and sRGB colour space.

Bike prioritizes exact axle, radius and crank coordinates. They imply a 2.25 m tyre envelope and 0.19 m ground gap, incompatible with 1.75 m and tyre contact at y=0. Apply a ground offset in game. Steer fork around normalized (0,0.77,-0.21) in frame space. Pedals inherit crank rotation, counter-rotate them to keep level. No authored bike clips.

## C
Landmarks follow table envelopes. Turn wheel nodes around their local X (pre-oriented to face +Z). Water, cable cars and clock parts are separate where specified. These are stylized interpretations for distance viewing.

Sydney Opera House (#12) retains the stepped podium and single shell node. White tiled sails surround recessed +Z glazing. A 128 px emissive mask keeps tiles legible in low light. Tested in standalone Three.js at 0°, 120° and 240° under day and night lighting. Sydney map review remains with the integrator.

## D
18 traffic variants for the 15 listed cities. Related cabs share a chassis. For centerline wheels (scooters and tuk-tuk front), the left node carries the wheel, the right node is an empty pivot at the same axle.

## Review
The 98 GLBs passed Khronos validation. Checked dimensional budgets, animation sampling, loop endpoints and the six arch corridors offline. Render sheets use a custom orthographic renderer. The artwork is an original stylization, not a scan. In-game appearance, additive blending, extreme joint bends, foot planting and rider fit still need visual review. Some landmarks share architectural motifs.

## E · City kit (#13–16)

The manifest root is now an object. Read the unchanged 98 A–D records from `assets` and the new 52 runtime files and 56 studio PNGs from `citykit`. Each runtime entry links to its preview. A flat texture's bounding box denotes its repeat dimensions in metres. Previews have no physical bounds.

- E1 uses a single embedded 1024² foliage JPEG. Each plant has separate `trunk` and `crown` parts in ground coordinates. For wind, bend the crown gently about its lower extent.
- E2 and E4 share the same embedded 1024² enamel JPEG. Atlas hashes identify duplicates for batching. Each GLB uses one opaque material. A separate 128² UV0 emission map confines glow to the lamp heads and signal lenses on Three.js r128. All three signal lenses are lit in the source. To switch them independently, clone the shared material per controlled lens and adjust emission. The flag starts at the pole and extends along +X.
- Place 4 m modules at 4 m centres along +X. For bends, use matching end sections on a common angle bisector. A rigid rotation alone can open a wedge at the outside edge. Shift each end's X by ±Z × tan(half turn) with opposite signs for the adjoining sections. Checked coincident section vertices for 0°, 5°, 10°, 20° and 30° turns after this adjustment. The balloon arch leaves 14 m clear between the feet and stands 7 m high. Allow 16.702 m overall width including balloons and bases.
- E3 uses sRGB walls at 24 × 48 m per tile. Sample the aligned grayscale mask as linear data and tint it at night. Each mask lights 29 of 72 bays. Repeat shopfronts horizontally at 24 × 6 m. The roof repeats at 24 × 24 m. Opposing repeat edges match exactly after JPEG decoding.
- E4 uses the props atlas, including the 6 × 6 m garden. Align the Y=0 base to the roof plane.

### Checks

33 GLBs, 12,576 triangles total, 1,079,352 bytes including embedded maps. 19 facade and roof JPEGs total 1,417,026 bytes. All 33 passed Khronos glTF Validator 2.0.0-dev.3.10 with zero errors and warnings. Loaded each using the project's Three.js r128 and GLTFLoader in Node with a CPU image decoder. Built 700 instance transforms per mesh. Studio views are offline renders. In-game checks in Seoul, Paris, Rome and the training circuit, including day/night chase views, draw calls and mobile frame time, remain with integration.
