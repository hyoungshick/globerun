# GlobeRun coding rules for agents

Read this before you change anything in `src/`. It applies to every coding agent (Astra, Claude, Gemini,
Codex, Cursor) and to people. `DEVELOPMENT.md` explains how the game works. This file says how to change it
without bringing back the bugs that have already been fixed.

Most bugs fixed in 2026 were not one-off mistakes. They were the same few kinds, again and again:

- A timer or sound from the last run firing in the next one.
- A key held down across a cinematic.
- A cinematic or pause counted as time played.
- Two systems both ending the same run.
- An old tab or an old tour writing over the new one.
- An ending (its scene, credits, voice or reload) carrying on after a newer tour arrived.
- A training drill keeping the last drill's state.

Each kind now has one mechanism that owns it, and a test that fails when code goes around that mechanism.
**Use the mechanism; do not add a local fix beside it.** If a guard test fails, change your code to use the
mechanism. Do not add an exception to the test.

---

## 0. How to work

1. Edit only `src/`. Rebuild with `node scripts/build.js`; it writes `index.html` and `sw.js`. Never hand-edit
   those two. After the build, run `git checkout vendor/tailwind.css`.
2. Do not read `src/01b_gemini_audio_assets.js` or the built `index.html` whole. They are mostly base64 audio.
3. Run `npm test`. It must pass with no test removed, skipped or loosened.
4. Run the browser QA in `tools/qa/` against a local server:
   - Start the server with `python3 -m http.server 8080 --bind 127.0.0.1`.
   - The core suites are `review_fixes3.py`, `state_flow.py`, `sweep_fixes.py`, `campaign.py`, `race_drive.py`
     and `full_sweep.py phone /tmp/fs`.
   - Add `touch_browser.py` for touch changes, `touch_targets.py` for any change to buttons, HUD or screen
     layout, `bonus_sim.py 3 rings` for ring or escape changes (plus `escape_view.py` for the escape: the
     Titan must stay on screen), and `leak_cycles.py` for anything that makes
     meshes, textures or sounds for a run (it plays every stage kind three times and checks nothing piles up).
   - Run `durability.py` for anything that saves, loads a file, starts the game up or changes the game loop. It plays
     the real game while storage, files, a second tab or the game's own code fail, and compares what the player was
     shown with what a fresh start shows (families: `kill torn storage dead boot garbage tabs network crash together`).
     `together` is the one that kills the real browser process on a real, full disk; `kill` only boots the values of an instant.
5. A bug fix comes with a test that fails on `main` and passes with the fix.
6. Fix the bug. Do not change game design, balance or visuals beyond what the fix needs.

Pull requests that do any of the following are not merged automatically. Leave them out of a bug fix:

- touch `.github/`, `package.json` dependencies, `scripts/build.js`, or signing or store files;
- add network endpoints or secrets;
- delete a test or weaken one so it passes.

---

## 1. Delayed work declares its lifetime (`TourScope`)

**Bug it prevents:** a story line, toast, voice, clip or ending step from an old run or tour fires later, on
top of the new one.

- Never call `setTimeout`, `setInterval`, `clearTimeout` or `clearInterval` directly. Use these instead:

  | Instead of | Use |
  |---|---|
  | `setTimeout` | `TourScope.later(fn, ms, scope)` |
  | `setInterval` | `TourScope.every(fn, ms, scope)` |
  | clearing either | `TourScope.cancel(handle)` |

- Pick the scope by asking: when should this stop happening?

  | Scope | Ends at | Use for |
  |---|---|---|
  | `'run'` | dive, retry, flight to the next city, back to the globe (`TourScope.newRun`) | anything about the current race: HUD, callouts, cinematics, story lines, ending shots |
  | `'tour'` | New Game, the new tour after the ending, a newer tour adopted from the cloud (`TourScope.newTour`) | things that may cross a flight but not a new tour: tour story typer, radio lines |
  | `'page'` | never (the page is reloaded) | title screen, generic toasts, reload and reset timers |

  Any other scope throws. When unsure, choose the shorter one.
- Promise callbacks (a load, a decode, a server reply) are wrapped with `TourScope.bind(fn, scope)`, as in
  `.then(TourScope.bind(fn, 'run'))`.
- An async flow that goes on after an `await` makes a task and awaits through it:
  ```js
  const task = TourScope.task('run', () => this.active);   // scope, plus the flow's own condition
  await task.wait(700);                                    // never: await new Promise(r => setTimeout(r, 700))
  const clip = await task.until(WinClips.get(id));
  ```
  Once the scope or the condition is gone, `task.until` and `task.wait` reject with `TourScope.ENDED`, so no
  step after them runs. You do not write `if (!valid()) return;` after each await. Where a caller must not
  treat the end as a failure, catch it: `catch (e) { if (TourScope.ended(e)) return; throw e; }`. Pass
  `task.valid` on to a load that takes a validity callback, such as `buildCityOpenWorld`.
- Per-frame game work goes in the game loop. Do not start another `requestAnimationFrame` loop; the few that
  exist are model previews that stop when their view closes.
- A visible effect owned by the run (a HUD badge, a highlight) uses
  `TourScope.runEffect(key, release, ms)`. It is released when it expires, when it is replaced, or at the
  run boundary, whichever comes first.
- Something a timeout cannot cancel (playing audio, a recorder, a pending decode) is released in
  `RUN_RELEASES` (rule 2).

Every callback also passes `Gate.callback`, so nothing fires in a tab that lost the save.

Enforced by these tests in `tools/qa/unit/lifecycle.devices.cjs`:
- "every delayed callback declares its lifetime"
- "run, tour and page timers end exactly at their own boundaries"
- "async game flows await through TourScope tasks"
- "a TourScope task ends its flow at the run boundary, and only there"
- "no new animation-frame loop outside the game loop"

The only bare timers allowed are network-abort deadlines and `Promise.race` timeouts. Raw awaits and
animation-frame loops are counted per file; the counts may go down, never up.

## 2. Every stateful module declares its lifecycle (`RUN_RELEASES`)

**Bug it prevents:** a new module keeps state from the last run or tour because nobody resets it, or resets
it on some paths and not others.

If your module object has a `reset`, `stop`, `cancel`, `cleanup`, `abort`, `clear` or `hide` method, it must
be released in exactly one of these places:

- **Run state:** add `['Name', () => Name.reset()]` to `RUN_RELEASES` in
  `src/06_live_api_gameloop_bootstrap.js`, and the name to the `RUN` list of the lifecycle audit test. It
  runs at every run boundary and every new tour.
- **Tour state:** reset it in `resetProgressForNewGame`, and add the name to the audit's `TOUR` list. (Plain
  one-tour values that are not a module can register a reset with `TourScope.onReset(fn)`.)
- **Releases itself:** add it to the `SELF` list of the lifecycle audit test, with the reason, for example
  "rebuilt with each city by buildCityOpenWorld".

Keep state that belongs to one attempt (a drill, a stage, a cinematic) in one fresh object made at its start,
as `TrainingRun.drill` does. Do not reset fields one by one; the field you forget is the next bug.

The city's monster is held off the street in one place, `StageFlow.holdBoss()`, which returns it; the ride pick, the free
ride, the bonus stages and the training all use it. Do not read `world.boss` and set it to null yourself: the next screen
would not find it (the Titan escape once ran with no Titan that way).

Do not add code at a call site that also clears X when returning to the globe. Add X to the table.

Enforced by: "every stateful module has a declared lifecycle", and "a training drill starts with no state
carried from the previous drill".

## 3. Every way into the game asks `Gate`

**Bug it prevents:** a cinematic skipped, a dash fired or a timer run from a background tab, a paused game,
a tab with lost graphics, or a scene from an old tour.

`Gate` is the only place that decides whether work may run:

| Entry | Asked by |
|---|---|
| `Gate.frame` | the game loop, before any game work |
| `Gate.interact` | a user action, including menus that work while paused |
| `Gate.press` | a gameplay input effect (it also requires not paused) |
| `Gate.callback` | every `TourScope` timer and promise callback |
| `Gate.write` | game-data writes (`TabLock` also blocks `localStorage` writes from a non-owner tab) |

- Every `keydown`, `pointerdown`, `click`, `touchstart` or `mousedown` listener, on `window`, `document` or
  any element (a menu button, a skip button, a picker, a modal backdrop), and every `onclick`-style
  property, is created with `Gate.onInput(fn)`, as in `el.addEventListener('click', Gate.onInput(go))`.
  - Do not re-check a stale scene inside the handler; `Gate.interact` already sends an old scene back.
  - A handler that must work while the game is not admitted is made with `Gate.ungated(reason, fn)`. Only
    two exist: taking over on a standby page, and reloading after the graphics were lost. A new one needs
    the owner's review.
- Release events (`keyup`, `pointerup`, `pointercancel`) are not gated. They must always run so held input
  is cleared.
- Do not check `document.hidden`, `document.visibilityState`, `TabLock.check()` or `GfxTrouble.lost`
  yourself. A new condition (for example a new overlay that freezes play) is added once, inside `Gate`, and
  the matrix test in `tools/qa/unit/input.cjs` is extended with it.

Enforced by: "admission conditions are checked only in Gate", "every press listener, on any element, is
admitted by Gate", and "tick admits frames through Gate.frame before any game work".

## 4. Held input belongs to `DrivingInput`

**Bug it prevents:** a key or touch stuck down after a cinematic, a pause, a tab switch or a new run; a dash
fired on release after the game was paused.

- Only `DrivingInput` and the input event handlers next to it write `app.keys` or `app.touch`.
- To release input, call `DrivingInput.reset()` or `DrivingInput.releaseThrottle()`. Never assign the fields.
- A new input (button, gesture, key) gets a down and an up method in `DrivingInput`. The down method starts
  with `if (!this.acceptsPress()) return false;`.

Enforced by: "only DrivingInput writes held input".

## 5. Time played comes from `RunClock`

**Bug it prevents:** pauses, flights, rescues, cinematics or a backgrounded phone counted as race time, a
personal best or a cooldown.

- Only `RunClock.advance` moves `app.timeLeft` and `app.elapsedSec`. Pickups and stage rules may add time or
  cap it, but they never count it down.
- Anything measured in time played (records, cooldowns, grace periods, pace) reads `app.elapsedSec` or
  accumulates the frame time (`rawDt`) passed to an update that only runs while playing.
- `performance.now()` is for animation, audio scheduling and UI waits only. Each file has a fixed budget of
  reads, which may go down but never up.

Enforced by: "only RunClock advances the mission countdown and the time played", and "no source file adds a
wall-clock read".

## 6. One outcome per run (`RunEnd`)

**Bug it prevents:** a win and a time-up both finishing the same run, double rewards, or a result screen over
a game over.

Every way a run can end (monster down, hearts gone, clock out, a bonus stage's own end) calls
`RunEnd.settle(kind)` first and stops if it returns `false` (another outcome already stands). It returns
`'superseded'` when a same-frame win replaces a loss; carry on with the win and cancel the loss effect that
had started. New end conditions do the same; never switch to an end mode without settling first.

Settling leaves driving at once (a K.O. or time-up slow motion, the takedown camera, a podium or the result), so
nothing of the run may act after it. Gameplay that can still be on its way when the run ends (a loop over
hazards, projectiles or attackers, a monster signature, a city event) asks `PhysicsArena.halted()` after every
step that can end the run, such as a heart loss, and stops; `halted()` is true once the run is settled, paused or
no longer driving. Do not test the boss's state or the mode yourself for this.

Enforced by "terminal city volley stops the remaining circles and physics", "terminal Titan escape attack boundary",
"terminal final duel hazard boundary", "terminal city signature boundary" and "a win stands: a later clock or K.O.
in the same run is ignored".

## 7. The ending is one session (`Ending`)

**Bug it prevents:** an old ending's scene, credits, thank-you card, voice or automatic reload carrying on
over a newer tour; one phase of the ending checking the tour while another does not.

- The ending is started only by `playFullEnding` (or the credits alone, by `openGrandEndingCreditsModal`).
  Both start a session with `Ending.begin()`. That is a run of its own, so everything the ending schedules
  is `'run'`-scoped and ends with it.
- Every phase is entered through the session's `step` (`const step = Ending.begin()`), and anything on the
  ending's cards asks `Ending.current()`. Do not compare tour ids yourself and do not add a per-phase
  branch to `abandonStaleRun`: it asks `Ending.stale()`, and `Ending.abandon()` ends the ending's run, which
  releases every phase at once.
- A new phase is a module released in `RUN_RELEASES` (rule 2), entered through `step`.
- The ending schedules no page work. Its thank-you card offers no choices and goes back to the title
  with a `'run'`-scoped reload, so a newer tour or a run boundary cancels it. The next tour starts on the globe, outside the
  ending (`AfterEnding`, rule 10).

Enforced by: "the ending has one owner", and a behavior matrix in `tools/qa/unit/ending.devices.cjs` that
interrupts every phase (tour, recap, credits, thank-you card) with a newer tour and with a run boundary.

## 8. What you see is what you hit (buildings and walls)

**Bug it prevents:** driving through a landmark, a building or a mountain foot; tunnelling through a wall at
dash speed; gliding along walls at full speed.

- A solid you draw collides with what you draw.
  - OSM buildings register their real footprint (`poly`).
  - Landmark models register what they show at a car's height, as boxes (`landmarkWallBoxes`).
  - A new solid piece of scenery registers a collider from its geometry with
    `PhysicsArena.registerBuildingBox(..., { segs })`, not a guessed box.
- Light street things (lamps, traffic lights, benches, bins, bollards, hydrants, planters, bushes) are not walls: they are
  `StreetProps`, which a ride knocks over for a little speed, and which stand again every run. A new one is added
  with `StreetProps.add`.
- Heavy ones (tree trunks, shelters, gantry posts, bridge towers and railings) are solid but are not
  buildings: mark the mesh `userData.solidProp`, and `SolidScenery.scan` measures and registers it
  (`PhysicsArena.registerSolidProp`). Only the ride asks for them; the camera and the monster do not.
  A tree turns the ride aside (`_hitWall` with the tree) and never costs hearts, and trees stand `TREE_ROW` back from the road with a
  ride's room to run wide at corners (owner, 2026-12: too many of them were hit). This holds in every city alike: `collision_audit.py`
  measures the roadside of each one.
  People on the sidewalk are never hit; they dive aside (`PedDodge`).
- Moving bodies (traffic, trams, the monster) are solid at all times. A vehicle is a box as long and wide as its model
  (`PhysicsArena.vehicleTouch`), not a disc in its middle. A hit cooldown stops a second blow, never the contact:
  while it runs, `PhysicsArena.holdOut` keeps the ride out. Do not skip the contact because a cooldown is running.
- A vehicle never pins the ride: `PhysicsArena.glanceOff` (the blow) and `holdOut` with the vehicle given turn it aside and
  round the nearer corner. The monster gets no such slip; it is there to be rammed.
- Horizon scenery is placed by its real foot and kept clear of roads (`clearHorizonFromRoads`).
- The wall step walks a frame's move from the last resolved spot (`PhysicsArena.wallAt`), so a dash cannot
  tunnel. A wall hit goes through `PhysicsArena.wallBounce`: restitution and friction, no added speed,
  no heading snap along the wall.
- After a change to scenery or landmarks, run `python3 tools/qa/collision_audit.py`. It loads every city,
  samples every visible solid at body height in the race area, and must report no holes and nothing open beside a road.

Enforced by:
- "a street pole a ride drives into falls over, costs a little speed once, and stands again next run"
- "bridge railings stand beside the bridge road only, never across a road that meets it"
- "landmarks collide with what they show and horizon scenery keeps clear of the roads"
- "a building outline collides inside its walls and leaves an arch passage open"
- "a wall hit stops a head-on ride, lets a graze keep its speed, and never adds speed"
- "a tree trunk stops a ride at any speed, turns a graze aside, and is cleared by a jump"
- "a tree turns a ride aside, takes less speed than a wall and never a heart"
- "solid scenery is measured from what is drawn at car height, and only the ride asks for it"
- "traffic and trams are as long as they look, and a hit cooldown never opens a body"
- "every plant of the greenery reacts: a tree is solid at its trunk, a bush gives way as a whole"

## 9. A looping sound lives only while something keeps it going

**Bug it prevents:** the engine or boost roar running on into a podium, a menu or a cinematic.

- Engine, thrust and skid loops (`SfxBank.loop`) and the driving synth are set every frame by the code that
  wants them. `SoundStudio.beginFrame()`, first in every frame, silences whatever no one set in the last
  frame. Do not add a mode that switches the engine off; just do not drive it.
- Only `SoundStudio.setAway` suspends or resumes the sound of a live page (hidden tab, app in the background).
- A sample is named in full (`'coin_0'`, not `'coin'`): an unknown name plays nothing and says nothing.
- Sound is decoded by `decodeAudio(ctx, bytes, ok, bad)` alone. A file that is not sound (an error page in its place)
  fails twice in a newer browser, through the callback and through a promise of its own; the function takes both.
- Whatever must happen when a sound ends hangs on a source the game holds until then (`SfxBank.track`, `HQVoice.src`, the
  music player's `leaving`). A source nothing refers to may end without its `ended` event: the browser collects it first
  when the page is busy as it finishes, such as a city loading under a music crossfade.

Enforced by: "every source whose end the game waits for is held until it ends", "a track fading out is held by the
music player until it has ended", "sound is decoded in one place" and
"a sound that does not decode is skipped: no decode result is left without a handler".

## 10. One tab owns the save; a run belongs to its tour

**Bug it prevents:** an old tab or another device overwriting progress, or a run from an old tour being
counted after New Game.

- The tab opened last owns the save (`TabLock`). An older tab becomes a standby page. Do not add another
  ownership check; ask `Gate`.
- Wrap every `localStorage` access in `try/catch`.
- A run remembers its tour (`app.runTour`). Results of a run for which `staleRun()` is true are not counted.
- Tour state is reset only by `resetProgressForNewGame`, never piece by piece elsewhere.
- A tour whose ending was seen is over: back on the globe `AfterEnding` starts the next one (rule of the owner,
  2026-12). Best times, trophies and the difficulties cleared stay; cities, stars, parts, story and the trip log
  start again. It is the only code that does this, and it takes the next tour number, not the clock, so two devices
  that finished the same tour go on in the same new one.
- Owner rule: a garage part belongs to the ride it was bought for; it works and shows on no other (`Parts.lv(slot, ride)`).
- Owner rule: within a tour, parts bought in the star garage are never refunded or taken back, by any merge. Only a
  new tour (New Game, or the one after the ending) starts the garage over.

## 11. Feel, camera, shadows and the save format

**Bug it prevents:** a camera or a steer that feels stiffer on a slow phone, shakes that buzz or outlast the hit,
the camera inside a building, and a save that a crash or an older copy of the game leaves broken.

- Easing toward a target each frame uses `followK(rate, dt)` or `stepToward(cur, target, rate, dt)`, never
  `dt * rate` clamped to 1; it moves the same share per second at any frame rate.
- A hit's camera kick, freeze and vibration come from one tier in `FeelFX.feedback(tier)`. A freeze goes
  through `PhysicsArena.freeze`, which caps it. Shake and flashes are scaled by `Comfort.shake` and `Comfort.flash`
  (the reduce-motion option).
- A collision sounds and looks like its physics (owner rule, 2026-12). Where two things meet, call `Impact.hit` with
  the closing speed, the masses and what the two are made of; it works the collision out once (`Impact.of`) and the
  sound (`SoundStudio.playImpact`), sparks, dust and scrap all follow from that. Do not pick a crash sample or a
  fixed strength at the call site, and do not synthesize a hit from noise or oscillators.
- In a hit the weight (`imp_thud`, `imp_slam`, the blow under it) is always louder than the ring (`imp_metal`): more steel
  than weight sounds like an empty can (owner, 2026-12).
- The final boss and the racer meet along the line between them (owner, 2026-12): it comes in, stands, gives ground to a ram, steps
  aside or charges through. Do not give it a move that keeps it at a distance round the racer (strafing, a spot to one side, a
  flight that follows the racer's position): that is what made the two circle each other.
- No ring spreading over the ground or the screen marks a blow, a landing or an attack (owner, 2026-12). What a blow throws up is
  `FXPool.spawnGroundKick`; the one hoop left is the pickup in Ring Rush (`FXPool.spawnRingPop`).
- When the final boss hits, the ride shows which attack it was: every cause has a row in `FinalDuel.CAUSE` (its name) and one in
  `FinalDuel.BLOW` (what it does to the ride). A freeze or a flash means the racer was hit; the boss's own moves use `FinalDuel._rumble`.
- The final boss's blows are sharp and heavy, and hitting the boss is not made harder (owner, 2026-12). Weight where the boss or its ice comes
  down is `FinalDuel._slam` (it heaves a racer beside it, never hurts); a charge that misses passes with `FinalDuel._windPast`. Do not
  shorten a warning to sharpen an attack, and add no dodge out of the racer's ram: the Titan's one step aside (`FinalDuel.EVADE`), which it
  answers with a charge, is the only one, and the core car has none.
- A blow to the racer writes no number and no damage notice (owner, 2026-12): the hearts, the ride's own damage and its smoke show it.
  Only a named blow of the final boss is written out (`FinalDuel.CAUSE`).
- Whether a collision costs hearts is decided in `PhysicsArena.costsHearts` alone: the free ride and every bonus stage count (owner, 2026-12).
  Out of hearts fails a bonus stage like a city (`BonusRunner.finish(false)`): no stars, no reward, try again.
- Garage parts are bolted to the ride (owner, 2026-12): a plate follows the body (`Parts._panel`), anything else stands on a bracket that
  starts in it. After a change to a kit or a ride's model run `python3 tools/qa/parts_fit.py`; it must find nothing loose.
- A ring in Ring Rush is a kick of speed: no hit stop, no shake, no brake (owner, 2026-12).
- Damage is shown in steps (owner, 2026-12): how deep a dent may go follows the health lost (`CrumpleEngine.give`), and smoke,
  torn panels, fire and the sag come from the places that were hit (`MonsterWounds`). Do not add damage smoke elsewhere on a monster.
- The chase camera is kept out of solids by `CameraClear.reach`; a new camera mode that follows the car uses it too.
- Touch and screen fit: a small control gets its hit area from the Mobile fit block in `src/01_head_and_ui.html`
  (an invisible pseudo-element up to 44 px), not by growing its drawing. Anything placed at a screen edge
  uses `max(<gap>, env(safe-area-inset-*))`. No backdrop blur over the game canvas.
- Light has one owner each: `SunRig` places the key light (never lower than 40 degrees, never along the starting street, shadow map
  ahead of the ride in whole texels), `LookShading` holds the shading every solid shares (foot of walls, outline light, sun haze) inside
  three's shader chunks, `GroundContact` draws the dark patch under whatever meets the street. Do not set `dirLight.position` for a city
  or add a shadow blob beside them; a new figure calls `LookShading.lift`.
- A monster's wheels and legs come from `MonsterLimbs`: a new monster gets a row in `WHEELS` or `LEGS`, never a plain cylinder or box.
- The Titan's legs, arms and trunk move only through `TitanRig` (the escape and the final duel share it): `run` for strides, `squat` for a coil, a tuck or a landing,
  `hold` for the pose. It is one sculpted mesh, so turning the hidden walker legs in `userData.legs` moves nothing you can see: that is how it once slid along like a wax figure.
- The rider's trunk moves only through `RiderBody.step` (springs on game time). A new move sets its targets; do not write the pivot's rotation.
- A stage is made ready on the GPU by `StageWarm` while the ride is picked, not when things first come into view. A pool or effect that is
  built on its first use is built in `StageWarm.begin`. Do not change the scene's fog, sky light or visible lights at a mode change: every
  shader of the city would be made again. They go with `cityWorldGroup.visible`.
- Shadows: `ShadowCasters.trim` drops casters too small or too flat to show in the shadow map. A part inside
  another part's outline (a wheel lug inside the tire) sets `userData.noShadow`.
- Saved data: to change the format of anything stored, raise `SaveStore.VERSION` and add the upgrade step to
  `SaveStore.MIGRATIONS` (and `SaveStore.CLOUD_MIGRATIONS` for the cloud copy). Do not read an old format inside a
  module. A save from a newer version is never written over.

Enforced by: "smoothing moves the same share per second at any frame rate", "no per-frame smoothing is written as
Math.min(1, dt * rate) any more", "a freeze is set only through PhysicsArena.freeze", "the chase camera stops in
front of a building between it and the car", and the SaveStore tests in `tools/qa/unit/save.devices.cjs`, "the key light never comes in flat, and never along the starting street",
"a new stage is drawn once off screen before it is driven: every shader first, nothing left changed",
"every sculpted monster stands on wheels or legs of its own that reach the street" and "the rider has weight", "the escape Titan runs on two legs in turn, with both feet off the ground between the steps" and
"the escape Titan plants both feet and coils before it springs, tucks in the air and lands on bent knees".

## 12. Saved data has one schema and one join per key (`SaveStore`)

**Bug it prevents:** a damaged or half-written value erasing a valid win, purchase or trophy; another tab or the
cloud copy losing progress in a merge; an old tour's value read into a new tour. About 40% of the bugs fixed in
2026 were of this kind, each patched in its own module.

- Every storage key is declared once in `SaveStore.SCHEMA` with its scope (`tour`, `life`, `device`), its kind
  (`json` or `text`), whether New Game removes it, and whether it merges as a union. A key used anywhere else in
  `src/` must be declared there.
- A `json` key is read and written only through SaveStore: `SaveStore.read(key, ...sources)` joins the owner's
  state and a cloud copy with the stored value of this tab's tour, `SaveStore.write(key, value)` writes it (a tab
  left on an old tour never writes a tour key), `SaveStore.peek(key)` reads the raw stored value.
- A `text` key is written only through `SaveStore.write` too, options included. A refused or ignored write is kept and
  tried again for a key with a `retryText` rule; do not call `localStorage.setItem` in a module.
- Its owner gives the join with `SaveStore.bind(key, join)`. A join takes any number of sources, any of them missing
  or malformed, and returns one valid value. It checks every field on its own (a bad field costs nothing else), only
  keeps names that exist (stages, rides, scenes, trophies, parts), and joining its result again changes nothing.
  A `union` key gives the same result in any order and never loses a valid entry from any side.
- New Game removes the keys marked `newTour: 'remove'` (`SaveStore.newTourKeys`); do not list keys by hand.
- Every key says in the schema how a write that fails is tried again: a retry rule (`retryEarned`, `retryLatest`,
  `retryLocal`, `retryText`) or `retryOwn` naming the module that repeats it itself. A key with neither is the bug
  where what the player was shown is gone after a restart.
- `localStorage` answers from memory: a value written and read back can still be gone when the process is killed, and a
  full disk is not reported. What is on the disk is known by `SaveVault` alone: every change made through SaveStore is
  followed by one record of the whole save in two alternating Cache storage files (not IndexedDB, which loses them after
  a full disk), and a start that finds that record newer puts it back before
  the game is built. Do not take a read-back for saved, write stored values past `SaveStore._io`, or add a second copy.
- Playing never waits for storage. What the player earns is held in memory and written again until it is on the
  device; whether that works (SaveStore's writes and `SaveVault.settled`) is known in one place, `SaveStore.health`, which tells the player once when saving
  stops and once when it is back. Do not show a notice of your own for a failed write.

Enforced by: "every storage key the game uses is declared once in the save schema", "structured saves are read and
written only through SaveStore", "every stored value is written through SaveStore, never straight to localStorage",
"every JSON key in the schema has a join", and the join laws "save joins: total,
stable, and a damaged copy never costs a valid sibling" and "union saves: the same result in any order",
"every storage key says how a failed write is tried again",
"a win the browser had not written to the disk is back after the process was killed", "an older or damaged record never
replaces the save", "a full disk is told although localStorage reports success, and told again when saving is back" and
"the player is told once when saving stops and once when it is back". To add a
saved value, declare it, bind its join, and add two valid fixtures to the law test.

## 13. A failure ends on a way back, never on a frozen picture (`FrameGuard`)

**Bug it prevents:** one module throwing in every frame (a monster that is not there, a value that is not a
number) leaves the last picture on screen for good, and on a phone there is no reload button.

- The work of a frame is `frameWork`, which `tick` runs through `FrameGuard.run`. One bad frame is skipped; frames
  that keep failing (`FrameGuard.LIMIT` in a row) stop the game on the recovery card (`GfxTrouble.show('stuck')`),
  which starts it again. A start-up that throws ends on the same card.
- All of a frame is inside the guard, its admission (`Gate.frame`) and first steps too: `tick` holds the request for
  the next frame and the call to the guard, nothing else. A frame that was not admitted returns `false` and does
  not count as a good one.
- A game that has stopped stays stopped: `Gate.healthy` admits no frame, input or callback, graphics that come back
  do not take the card away, and a failed last save does not either. Only the card's button works.
- Do not catch an error inside frame work to keep going with half a frame, and do not reschedule the loop anywhere
  but the first line of `tick`.
- A file that does not load (map, model, picture, sound, voice) is never fatal: the city falls back to its built-in
  layout, a sound is skipped, and a load the player waits for has a deadline and a message with a way to try again.

Enforced by: "frames that keep failing end on the recovery card; a few bad frames pass", "every frame runs through
FrameGuard, and a failed start-up ends on the same card", "denied frames neither run the prelude nor erase preceding
failures", "ordinary graphics restoration still dismisses the recoverable card", "fatal recovery survives a rejected
emergency save", and the `crash` and `network` families of `durability.py`.

## 14. Tests are the specification

- The node tests live in `tools/qa/unit/`, one file per mechanism: `lifecycle`, `input`, `run_clock_end`,
  `ending`, `save`, `world_camera`, `feel`, `gpu`, `audio`, `stages`, `offline` (the service worker). Files ending in `.devices.cjs` use the
  two-device save fixture (`tools/qa/lib/save_fixture.cjs`, isolated game instances sharing a fake cloud); the
  others load the built game (`tools/qa/lib/game_fixture.cjs`). Add a test to the file of the mechanism it checks.

- A guard test that fails is telling you which mechanism to use. Use it. Adding an exception needs a comment
  that says why, and the owner's review.
- Never delete, skip or loosen a test to make a change pass.
- Browser QA scripts may only set `app` fields the game still has ("QA scripts only write app fields the game
  still has"). A script that sets a removed field passes its setup and then checks nothing.
- This file is checked too: "AGENTS.md names only mechanisms the code still has". If you rename a mechanism,
  update this file in the same change.

---

## Checklist for a new feature, overlay or cinematic

- [ ] Every delay uses `TourScope.later` or `TourScope.every` with the right scope; promise callbacks use
      `TourScope.bind`; an async flow awaits through `TourScope.task`.
- [ ] The module is in `RUN_RELEASES`, reset in `resetProgressForNewGame`, or listed as releasing itself.
- [ ] Every press listener, button and skip is made with `Gate.onInput`.
- [ ] It does not write `app.keys` or `app.touch`; it calls `DrivingInput.reset()` if it takes input away.
- [ ] It does not count time; it reads `app.elapsedSec`, or the run clock holds while it plays.
- [ ] If it can end a run, it calls `RunEnd.settle` first.
- [ ] A part of the ending is entered through the ending session's `step` and asks `Ending.current()`.
- [ ] It has been tried across a run boundary: start it, then retry, fly on, go back to the globe, start a
      New Game, pause, and hide the tab. Nothing from it survives where it should not.
- [ ] `npm test` and the browser QA pass; a new test fails on `main` without the change.

The older guardrails in `DEVELOPMENT.md` section 6 still apply: canvas radii, `presentFrame`, no `alert()`,
audio unlock and routing.
