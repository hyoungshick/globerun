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
