# GlobeRun regression plan

## Run from the repository root

Use Node with the built-in test runner, Python 3, Playwright and Chromium. Start with a clean checkout. Record the commit, platform, browser version and any local changes with the results.

```sh
node scripts/build.js
npm test
python3 tools/qa/test_regression.py
python3 tools/qa/regression.py --suite touch_browser --suite sweep_fixes
python3 tools/qa/regression.py
```

The last command serves the checkout on loopback, runs the seven suites serially and prints a fresh output directory. Each suite has a log. The JSON summary retains pending suites if interrupted. A single-suite rerun diagnoses a failure. It cannot clear failures in other suites. The default limit is 900 seconds per suite. Use --timeout for slower machines. A test's own time limit still applies.

## Risk matrix

| Priority | Trigger and fault injection | Required observation | Coverage |
|---|---|---|---|
| P0 save integrity | Two tabs or devices, old tour after reset, delayed write, storage error, migration | Progress survives a merge, stale writers cannot revive a tour, failed migration keeps recoverable data | save.cjs, save.devices.cjs, state_flow.py |
| P0 session ownership | Retry, flight, new tour, timer firing during reset, throwing cleanup, late network completion | Each old owner releases once, new owners stay live, no queued old effect or timer survives its boundary | lifecycle.cjs, lifecycle.devices.cjs, ending.cjs, review_fixes3.py |
| P0 outcome and time | Last hit and deadline in one frame, pause, hidden tab, long frame, ending reload | One outcome and reward, no time charged while suspended, ending resumable | run_clock_end.cjs, ending.devices.cjs, state_flow.py |
| P1 controls | Keyboard aliases, multi-touch, mixed devices, slides, pointer loss, blur and pause | A chord or slide never primes a roll. Two distinct presses from neutral spend ten boost once. No sticky holds | input.cjs, touch_input.cjs, touch_browser.py |
| P1 offline | Interrupted install, stale server response, missing asset, offline restart | After surviving workers drain, only the missing asset is retried. Cached stages remain playable | offline.cjs |
| P1 campaign and drive | Tutorial, chapter thaw, city drive, bonus, Grand Prix, final and replay | Each named check true, expected transition and controls present, no uncaught error | campaign.py, race_drive.py, full_sweep.py, sweep_fixes.py |
| P1 resources | Repeat entry and exit, switch mount and stage type | No retained run-owned timers, textures, meshes or audio after teardown | lifecycle.cjs, gpu.cjs, audio.cjs, leak_cycles.py |

## Acceptance and triage

- For each reported bug, reproduce on the parent commit. Keep the shortest failing sequence, its mirror or alternate device path, and a positive control. Change the owner of the state. Extend the matrix when a new input, stage or scope appears.
- For scheduling bugs, advance the fixture clock or await an observable event. Exercise both orders of cancellation and completion. The lifecycle stress test repeats 100 runs across ten tours and checks live resources at every boundary.
- Run the Node suite on every change and repeat three times for timing or storage work. Require zero failures, skips and cancellations. Check the generated diff against the source changes.
- Run browser smoke checks during development and the full suite before release. A false check, page error, process error, timeout, missing report or pending suite blocks an all-clear. Review full_sweep screenshots for overlap and clipping separately. Check for conditional skips such as missing MediaRecorder in the log.
- For layout changes also run touch_targets.py and full_sweep.py on tablet and pc. For ring or escape changes run bonus_sim.py 3 rings and escape_view.py as applicable. For resource changes run leak_cycles.py. These extra scripts use a separate local server on port 8080.
- Before shipping mobile builds repeat keyboard-to-touch transitions, interrupted gestures, background/resume, offline relaunch and an entire campaign on physical devices. Keep device and renderer details. Software rendering timeouts need a rerun on a GPU before drawing gameplay conclusions.
- On failure keep the first failing check, event sequence, logs and screen. Compare parent and candidate on the same renderer, then rerun the affected matrix and full suite. Never loosen an assertion or count a timeout as a pass.
