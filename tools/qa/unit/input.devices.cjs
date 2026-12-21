// node --test tools/qa/unit/input.devices.cjs
// input tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


for (const [label, initial, second, change, expected] of [
  ['same session', 100, 101, [], 1],
  ['time origin', 0, 1, [], 1],
  ['expired', 100, 3100, [], 0],
  ['new account', 100, 101, [{uid:'other'}], 0],
  ['logout and relogin', 100, 101, [null,{uid:'player'}], 0]
]) {
  test('account confirmation belongs to one auth session: '+label, async () => {
    const {d,c,calls} = authFixture();
    await d.login(); d.tap(initial);
    for (const u of change) await c._onUser(u);
    d.tap(second); await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.out, expected);
    if (!expected) { d.tap(second+1); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.out,1); }
  });
}

test('repeated sign-in clicks share one auth action, and a completed cancellation can be retried', async () => {
  const {c,auth,calls} = authFixture();
  let finish;
  auth.signInWithPopup = () => { calls.popup++; return new Promise(resolve => { finish = resolve; }); };
  const first = c.signIn(), repeat = c.signIn();
  assert.equal(calls.popup,1,'do not open a second popup that cancels the first');
  finish(); await Promise.all([first,repeat]);
  const retry = c.signIn(); assert.equal(calls.popup,2); finish(); await retry;
});

test('two confirmations during a slow sign-out send one SDK sign-out', async () => {
  const {d,c,calls} = authFixture(); await d.login();
  let finish;
  const slow = new Promise(resolve => { finish=resolve; });
  c.flush = () => slow;
  d.tap(100); d.tap(101); d.tap(102); d.tap(103);
  finish(true); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.out,1);
});

test('focus loss clears held keys even without a keyup event', () => {
  const d = device({});
  const handler = section(boot, "window.addEventListener('blur'", 'function bindTouch');
  d.run(section(boot, 'const RunClock =', 'function onBossBustedVictory()'));
  d.run("const handlers = {}, SoundStudio = {unlock() {}}; window.addEventListener = document.addEventListener = (name, fn) => handlers[name] = fn;");
  d.run(handler);
  d.run("handlers.keydown({code:'KeyW'}); handlers.blur()");
  assert.equal(d.app.keys.up, false);
  d.run("handlers.keydown({code:'ArrowUp'}); document.hidden = true; handlers.visibilitychange()");
  assert.equal(d.app.keys.up, false);
});

test('alias keys and graphics loss release controls without firing a dash', () => {
  const {input, app, gfx, physics} = device({});
  input.direction('KeyW', true); input.direction('ArrowUp', true); input.direction('KeyW', false);
  assert.equal(app.keys.up, true);
  physics.secondPressArmed = true; app.touch.action = true; input.pointers.set(1, 'left');
  gfx.onLost({preventDefault() {}});
  assert.ok(gfx.lost); assert.equal(app.keys.up, false); assert.equal(input.pointers.size, 0);
  assert.equal(app.touch.action, false); assert.equal(physics.secondPressArmed, false);
  gfx.onRestored(); assert.ok(!gfx.lost && app.paused);
});

test('15 cities merged from two devices still need the Titan escape before the final', async () => {
  const store = {}, a = device(store), b = device(store);
  for (let i = 0; i < 8; i++) a.win('city-' + i, 1);
  for (let i = 8; i < 15; i++) b.win('city-' + i, 1);
  await a.login(); await b.login();
  const c = device(store); await c.login();
  assert.equal(Object.keys(c.app.clearedRegions).length, 15);
  assert.equal(c.special.mandatory(), c.run('BONUS_CITY'));
  assert.notEqual(c.special.pickNext(), c.run('FINAL_CITY'));
  c.special.BONUSES.forEach(x => { if (x.city !== c.run('BONUS_CITY')) c.special.state.done[x.city.id] = true; });
  assert.equal(c.special.pickNext(), c.run('BONUS_CITY'));
  c.special.state.done[c.run('BONUS_CITY').id] = true;
  assert.equal(c.special.mandatory(), null);
  assert.equal(c.special.pickNext(), c.run('FINAL_CITY'));
});

test('the mandatory escape still takes precedence over a replay after sync', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 10; i++) d.win('city-' + i, 1);
  d.run('app._replayPick = app.activeCity.id');
  d.cloud._merge({cleared: {'city-10': true}});
  assert.equal(d.app.activeCity.id, 'escape-city');
  assert.equal(await startSelectedCity(d), 'escape-city');
});

for (const n of [11,15]) {
  test('START sees ' + n + ' newly saved city clears without reloading the second tab', async () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(a, n, ['RING_CITY','GP_CITY',...(n === 15 ? ['BONUS_CITY'] : [])]);
    assert.equal(await startSelectedCity(b), n === 11 ? 'escape-city' : 'final-city');
  });
}

test('START leaves an escape completed in another tab and enters the next regular city', async () => {
  const local = new Map(), a = progressLobby(local), b = progressLobby(local);
  saveConquests(b, 11, ['RING_CITY','GP_CITY']);
  b.run('app.activeCity = BONUS_CITY');
  a.run('SpecialStages.state.done[BONUS_CITY.id] = true; SpecialStages.save()');
  assert.equal(await startSelectedCity(b), 'city-11');
});

test('Android Back requires two presses even immediately after launch', () => {
  const d = backDevice();
  d.run("nodes.optionsModal.classList.add('hidden'); handlers.backButton()");
  assert.equal(d.app.exits, 0);
  d.run('handlers.backButton()');
  assert.equal(d.app.exits, 1);
});

test('Android Back while flying requests a safe return, not the settings screen', () => {
  const d = backDevice();
  d.run("nodes.optionsModal.classList.add('hidden'); const StageTransit = {requestAbort(to) { app.abortTo = to; }}; app.mode = 'flightTransit'; handlers.backButton()");
  assert.equal(d.app.abortTo, 'globe');
  assert.ok(!d.app.paused);
});

for (const source of ['local', 'remote']) {
  test(source + ' story save retains scenes watched in another tab after reload', () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    assert.equal(b.run("Story.seen('rings')"), false);
    a.run("Story._mark('rings')");
    if (source === 'local') b.run("Story._mark('escape')");
    else b.cloud._merge({story: {escape: 1}});
    const fresh = device({}, local);
    assert.equal(fresh.run("Story.seen('escape')"), true);
    assert.equal(fresh.run("Story.seen('rings')"), true);
  });
}

test('a fresh confirmation still accepts an explicit yes', () => {
  const d = backDevice();
  d.run("ask(); handlers.backButton(); ask(); nodes.confirmCard.querySelector('[data-c-yes]').click()");
  assert.ok(d.app.erased);
  assert.equal(d.run("nodes.confirmCard.classList.contains('hidden')"), true);
});

test('a later bonus save in another tab retains Ring Rush and escape rewards together', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.run('SpecialStages.state.done[RING_CITY.id] = true; SpecialStages.grant("hearts", 1)');
  b.run('SpecialStages.state.done[BONUS_CITY.id] = true; SpecialStages.grant("power", 0.2)');
  const fresh = device({}, local);
  for (const tab of [b, fresh]) {
    assert.equal(tab.run('SpecialStages.state.done[RING_CITY.id]'), true);
    assert.equal(tab.run('SpecialStages.state.done[BONUS_CITY.id]'), true);
    assert.deepEqual({...tab.special.perks()}, {hearts:1, power:0.2});
  }
});

for (const id of ['retryStageBtn', 'optRestartBtn', 'nextDestContinueBtn']) {
  test(id + ' cannot start the previous stage flow during a cloud tour reset', async () => {
    const d = stageButton(id);
    d.cloud._merge({newGameAt:123});
    // Click before the deferred abandonStaleRun callback runs.
    const action = d.click();
    if (d.app.ready) d.app.ready();
    await action;
    assert.equal(d.app.builds, 0);
    assert.equal(d.app.mode, 'globe');
    assert.ok(!d.run('StageFlow.quickRetry'));
    assert.equal(d.app.runTour, 0);
  });

  test(id + ' still loads the expected city after a same-tour sync', async () => {
    const d = stageButton(id);
    d.cloud._merge({newGameAt:0});
    const action = d.click();
    assert.equal(d.app.builds, 1);
    d.app.ready();
    await action;
    assert.equal(d.app.mode, 'diving');
    assert.equal(d.app.activeCity.id, id === 'nextDestContinueBtn' ? 'city-1' : 'final-city');
  });
}

// Game work runs in the game loop (tick), which Gate.frame admits and RunClock times. Another
// requestAnimationFrame loop is a second clock with no run boundary and no admission: the ones that
// exist (the loop itself, the garage and passport model previews that stop when their view closes,
// a style flush, the thanks fade) are counted and may go down, never up.
test('no new animation-frame loop outside the game loop', () => {
  const limits = { '04_physics_and_fx': 1, '05l_parts': 2, '05z_passport': 2, '06_live_api_gameloop_bootstrap': 3 };
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), n = (src(file).match(/(?<![.\w])requestAnimationFrame\(/g) || []).length, limit = limits[file] || 0;
    assert.ok(n <= limit, `${file}: ${n} requestAnimationFrame calls (limit ${limit}). Put per-frame game work in the game loop, or a page animation behind TourScope.every.`);
  }
});

// Every frame passes one admission (Gate.frame: owner tab, graphics up, in front, current-tour
// scene) before the run outcome, the clock or any other game work.
test('tick admits frames through Gate.frame before any game work', () => {
  const tick = section(boot, 'function tick(nowMs)', 'PerfHUD.beginTick(nowMs)');
  assert.ok(tick.includes("if (typeof Gate !== 'undefined' && !Gate.frame()) return;"));
  assert.ok(tick.indexOf('Gate.frame()') < tick.indexOf('RunEnd.tick()'));
});

// Held input has one owner. Only DrivingInput writes app.keys / app.touch: event handlers translate
// events into DrivingInput.keyDown / gasDown / steerSet / actionDown (and their releases), which
// apply the one admission rule; other code asks DrivingInput to release. So no handler can skip the
// pause/graphics/tab rule and no partial release can leave held keys, pointers or the dash behind.
test('only DrivingInput writes held input', () => {
  const dir = path.resolve(QA, '../../src');
  const cut = (code, start, end) => {
    const a = code.indexOf(start); if (a < 0) return code;
    const b = code.indexOf(end, a); return code.slice(0, a) + code.slice(b < 0 ? code.length : b);
  };
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    code = cut(code, 'const DrivingInput = {', '\n    };');
    const m = code.match(/app\.(keys|touch)(\.[a-z]+|\[[a-z]+\])\s*=[^=]/);
    assert.ok(!m, `${name}: '${m && m[0]}' writes held input directly. Route the event through DrivingInput (keyDown, gasDown, steerSet, actionDown and their releases) or ask it to release (reset / releaseThrottle).`);
    assert.doesNotMatch(code, /PhysicsArena\.handleSpace(?:Up|Down)\(/, name + ': route action effects through DrivingInput');
  }
});

// Every press, from any device, passes one admission rule.
test('no new press is accepted while paused, with lost graphics or in a tab that lost the game', () => {
  const code = src('06_live_api_gameloop_bootstrap');
  const di = code.slice(code.indexOf('const DrivingInput = {'), code.indexOf('\n    };', code.indexOf('const DrivingInput = {')));
  for (const fn of ['keyDown', 'gasDown', 'steerSet', 'actionDown'])
    assert.match(di, new RegExp(fn + '\\([^)]*\\) \\{\\s*if \\(!this\\.acceptsPress\\(\\)\\) return false;'), fn + ' must check acceptsPress first');
  assert.match(di, /_finishAction\(intentional\) \{\s*if \(intentional && this\.acceptsPress\(\)\) PhysicsArena\.handleSpaceUp\(\);/);
  assert.match(di, /acceptsPress\(\) \{ return typeof Gate === 'undefined' \|\| Gate\.press\(\); \}/);
});

// Boot has one admission point: it must check the saved snapshot only after
// claiming ownership, and no code may start a game by calling start directly.
test('bootstrap delegates initial ownership and snapshot admission to TabLock', () => {
  const code = section(boot, 'async function bootstrap()', 'PhysicsArena.init();');
  assert.match(code, /if \(!TabLock\.prepareBoot\(\)\) return/);
  assert.match(code, /await initWasmKernel\(\);[\s\S]*if \(!Gate\.owner\(\)\) return/);
  assert.doesNotMatch(code, /TabLock\.start\(/);
});

// The admission conditions live in Gate. Code elsewhere must ask Gate (frame / press / callback /
// write, or a single condition such as Gate.foreground()) instead of re-checking them piecemeal,
// which is how one entry ended up missing a condition the others had (#159, #160, #164).
test('admission conditions are checked only in Gate', () => {
  const dir = path.resolve(QA, '../../src');
  const strip = (code, start) => {
    const a = code.indexOf(start); if (a < 0) return code;
    return code.slice(0, a) + code.slice(code.indexOf('\n    };', a));
  };
  const allowed = [
    "document.addEventListener('visibilitychange', () => {",   // reacts to the change itself
  ];
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    for (const owner of ['const Gate = {', 'const TabLock = {', 'const GfxTrouble = {']) code = strip(code, owner);
    for (const a of allowed) { const i = code.indexOf(a); if (i >= 0) code = code.slice(0, i) + code.slice(code.indexOf('});', i)); }
    const m = code.match(/GfxTrouble\.lost|TabLock\.check\(\)|document\.hidden|document\.visibilityState/);
    assert.ok(!m, `${name}: '${m && m[0]}' re-checks an admission condition. Ask Gate (Gate.frame/press/callback/write or one of its conditions).`);
  }
});

// Every PRESS listener (keydown, pointerdown, click, touchstart, mousedown), on the window, the
// document or ANY element, and every on<press> property, is admitted by Gate: the central key
// handler (whose first line asks Gate.interact()), a function made by Gate.onInput, or one of the
// few handlers that must work while the game is not admitted, made by Gate.ungated(reason, fn).
// Releases (keyup, pointerup, pointercancel) are not listed: they must always run so held state is
// cleared. #166 and #169 were skip and continue buttons that a background, stale-scene or non-owner
// tab could still press; a button added anywhere now fails here until it is admitted.
test('every press listener, on any element, is admitted by Gate', () => {
  const dir = path.resolve(QA, '../../src');
  const press = /\.addEventListener\('(keydown|pointerdown|click|touchstart|mousedown)',\s*([^;\n]+)|\.on(keydown|pointerdown|click|touchstart|mousedown)\s*=\s*([^;\n]+)/g;
  let seen = 0;
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const code = src(name.slice(0, -3));
    for (const match of code.matchAll(press)) {
      seen++;
      const type = match[1] || match[3], listener = match[2] || match[4];
      if (/^(Gate\.onInput|Gate\.ungated)\(/.test(listener) || /^null\b/.test(listener)) continue;
      if (/^\((e|ev|event)?\) => \{/.test(listener)) {
        // An inline handler must ask Gate before anything else.
        const body = code.slice(match.index, match.index + 400);
        assert.match(body, /=> \{\s*if \(typeof Gate !== 'undefined' && !Gate\.interact\(\)\) return;/, `${name}: inline ${type} listener must be wrapped in Gate.onInput (or start with the Gate.interact() check)`);
        continue;
      }
      const id = listener.match(/^((?:this\.)?[A-Za-z_$][\w$]*)\)?/)?.[1];
      assert.ok(id, `${name}: wrap the ${type} listener in Gate.onInput`);
      const escaped = id.replace('.', '\\.');
      const definitions = [...code.slice(0, match.index).matchAll(new RegExp('^\\s*(?:this\\._?\\w+ = )?' + (id.startsWith('this.') ? '' : '(?:const\\s+)?') + escaped + '\\s*=\\s*([^;\\n]+)', 'gm'))]
        .filter(m => !/^null\b/.test(m[1]));
      assert.ok(definitions.length, `${name}: the ${type} listener ${id} must be created with Gate.onInput (or passed as Gate.onInput(${id}))`);
      assert.match(definitions.at(-1)[1], /^Gate\.(onInput|ungated)\(/, `${name}: the ${type} listener ${id} must be created with Gate.onInput`);
    }
  }
  assert.ok(seen > 80, 'the scan found the press listeners');
  // Ungated handlers are few and each states why.
  const ungated = fs.readdirSync(dir).filter(f => f.endsWith('.js')).flatMap(f => [...src(f.slice(0, -3)).matchAll(/Gate\.ungated\('([^']+)'/g)].map(m => m[1]));
  assert.deepEqual([...new Set(ungated)].sort(), ['the graphics-lost screen must still reload the page', 'the standby page has no save to own until it takes over']);
});

// The narrative UI may persist its seen flags for the tour, but its delayed
// presentation and continuation are scene resources. Keep all entrances using
// the shared admission and cancellation mechanisms.
test('narrative callback and skip doors use TourScope and Gate', () => {
  const story = src('05n_story_player'), campaign = src('05zc_campaign');
  const voice = section(story, '      _voice(p)', '      _stopVoice()');
  const recap = section(campaign, 'const JourneyRecap =', 'const EndingTour =');
  const ending = section(campaign, 'const EndingTour =', 'const WinClips =');
  const freeze = section(campaign, 'const FreezeCine =', 'const JourneyRecap =');
  assert.match(voice, /TourScope\.later\(\(\) => this\.next\(\), wait, 'run'\)/);
  assert.match(voice, /\.then\(TourScope\.bind\(/);
  assert.doesNotMatch(recap, /\bsetTimeout\(/);
  assert.match(recap, /addEventListener\('click', Gate\.onInput\(go\)\)/);
  assert.match(ending, /TourScope\.valid\(ticket\)/);
  assert.match(ending, /addEventListener\('click', Gate\.onInput\(/);
  assert.match(freeze, /skip\.onpointerdown = Gate\.onInput\(/);
});
for (const [name, block] of clickBlockers) {
  test('reset confirmation click respects Gate: ' + name, () => {
    const d = pendingReset();
    d.run('app.records.seoul=30; app.cityStars.seoul=2; ' + block + '; accept()');
    assert.equal(d.cloud.newGameAt > 0, !block);
    assert.equal(d.app.cityStars.seoul, block ? 2 : undefined);
    assert.equal(d.app.records.seoul, 30);
    assert.equal(d.run('timers.includes(1200)'), !block);
  });
  for (const id of ['retryStageBtn', 'optRestartBtn', 'nextDestContinueBtn']) {
    test(id + ' click respects Gate: ' + name, async () => {
      const d = stageButton(id);
      const mode = d.app.mode;
      d.run(block);
      const action = d.click();
      if (d.app.ready) d.app.ready();
      await action;
      assert.equal(d.app.builds, block ? 0 : 1);
      if (block && name !== 'ownership lost') assert.equal(d.app.mode, mode);
    });
  }
  test('NEW TOUR+ confirmation respects Gate: ' + name, () => {
    const d = pendingTourPlus();
    d.run('app.cityStars.seoul=2; ' + block + '; accept()');
    assert.equal(d.cloud.newGameAt > 0, !block);
    if (block) assert.equal(d.app.cityStars.seoul, 2);
  });
}

// The window-level guard above is not sufficient: ordinary buttons and
// dynamically generated modal items are also entry points (including onclick).
// Only the recovery controls must bypass the admission condition they repair.
test('all DOM click entry points use Gate.onInput except ownership/graphics recovery', () => {
  const dir = path.resolve(QA, '../../src');
  const exceptions = new Map([
    ['05h_cloud_save.js', ["btn.addEventListener('click', Gate.ungated('the standby page has no save to own until it takes over', () => this.takeOver()))", "el.onclick = Gate.ungated('the standby page has no save to own until it takes over', () => this.takeOver())"]],
    ['06_live_api_gameloop_bootstrap.js', ["el.querySelector('.gt-btn').addEventListener('click', Gate.ungated('the graphics-lost screen must still reload the page', () => location.reload()))"]]
  ]);
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0,-3));
    for (const recovery of exceptions.get(name) || []) {
      assert.ok(code.includes(recovery), name + ': recovery control must remain available');
      code = code.replace(recovery, '');
    }
    // No inline HTML onclick handlers either: they would skip the central gate.
    assert.doesNotMatch(code, /\bonclick\s*=\s*["']/i, name);
    for (const match of code.matchAll(/(?:\.addEventListener\(\s*['"]click['"]\s*,|\.onclick\s*=)\s*([^;\n]+)/g)) {
      const listener = match[1];
      if (/^Gate\.onInput\(/.test(listener) || /^null\b/.test(listener)) continue;
      const id = listener.match(/^([\w$]+)\s*(?:\)|$)/)?.[1];
      assert.ok(id && new RegExp('(?:const|let)\\s+' + id.replace(/[$]/g, '\\$&') + '\\s*=\\s*Gate\\.onInput\\(').test(code.slice(0, match.index)),
        name + ': bind DOM click through Gate.onInput: ' + listener);
    }
  }
});

// City Drive: an easy pace, its own travel tune and an open-air breeze.
test('City Drive tops out at a gentle pace, dashes included', () => {
  const audio = src('02_wasm_and_audio');
  const mult = Number((audio.match(/const DRIVE_SPEED_MULT = ([\d.]+);/) || [])[1]);
  assert.ok(mult > 0.4 && mult <= 0.65, 'about 105 km/h for the car: ' + mult);
  const speed = section(boot, 'let maxKmh = topKmh(mount);', 'const isGravelRoad');
  assert.match(speed, /if \(app\.cityDrive\) \{ maxKmh \*= DRIVE_SPEED_MULT; app\.speed = Math\.min\(app\.speed, maxKmh \* KMH_TO_MPS\); \}/,
    'a dash or boost pad that sets the speed outright is held to the drive pace too');
  // a boost pad sets the speed inside the physics step: held again after it, before the HUD reads it
  const after = section(boot, 'PhysicsArena.stepPhysics(dt, mount, steer, env);', 'const kmh = Math.max(0, Math.round(');
  assert.match(after, /if \(app\.cityDrive\) app\.speed = Math\.min\(app\.speed, topKmh\(mount\) \* DRIVE_SPEED_MULT \* KMH_TO_MPS\);/);
});
