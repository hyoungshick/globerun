// node --test tools/qa/unit/run_clock_end.devices.cjs
// run clock end tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


test('failed first read protects the server and local changes until retry', async () => {
  const store = {}, a = device(store), b = device(store);
  a.win('seoul', 3); await a.login();
  store.offline = true; await b.login(); b.win('tokyo', 2);
  assert.equal(await b.cloud.flush(), false);
  await b.cloud.signOut(); assert.ok(!b.signedOut);
  assert.deepEqual(store.data.stars, {seoul: 3});
  store.offline = false; assert.equal(await b.cloud.flush(), true);
  assert.deepEqual(store.data.stars, {seoul: 3, tokyo: 2});
});

test('graphics loss skips the game tick and preserves an existing pause', () => {
  const d = device({});
  d.app.paused = true;
  d.gfx.onLost({preventDefault() {}});
  const tick = section(boot, 'function tick(nowMs)', 'PerfHUD.beginTick(nowMs)');
  d.run('const requestAnimationFrame = () => {}; ' + tick + 'throw Error("advanced during context loss"); } tick(1000)');
  d.gfx.onRestored();
  assert.equal(d.app.paused, true);
});

test('sync preserves an explicit city replay while the final waits', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.done[BONUS_CITY.id] = true; app._replayPick = app.activeCity.id');
  d.cloud._merge({stars: {'city-0': 2}});
  assert.equal(await startSelectedCity(d), 'city-0');
});

for (const loggedIn of [false, true]) {
  test((loggedIn ? 'later upload' : 'first upload') + ' includes other tabs’ scenes without changing the active story', async () => {
    const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
    b.run("Story._mark('opening')");
    if (loggedIn) await b.login();
    a.run("Story._mark('rings')");
    if (loggedIn) { b.win('seoul', 2); assert.ok(await b.cloud.flush()); }
    else await b.login();
    assert.deepEqual(store.data.story, {opening: 1, rings: 1});
    assert.equal(b.run('Story.seenMap.rings'), undefined);
  });
}

test('a cloud reset also exits time-up and respawn transitions', () => {
  for (const mode of ['timeUp', 'respawning']) {
    const d = transitionDevice(); d.app.mode = mode;
    d.cloud.newGameAt = 123; d.run('abandonStaleRun()');
    assert.equal(d.app.mode, 'globe');
  }
});

for (const clock of [900, 1000]) {
  test('new tour survives another device syncing when the clock reads ' + clock, async () => {
    const store = {}, a = device(store), b = device(store);
    a.run('Date.now = () => 1000; resetProgressForNewGame()');
    a.win('seoul', 3);
    await a.login();
    await b.login();
    b.run('Date.now = () => ' + clock + '; resetProgressForNewGame()');
    b.win('tokyo', 2);
    await b.cloud.flush();
    a.win('paris', 1);
    await a.cloud.flush();
    const fresh = device(store);
    await fresh.login();
    assert.deepEqual({...fresh.app.cityStars}, {tokyo: 2});
    assert.ok(store.data.newGameAt > 1000);
    assert.equal(Number(b.run("localStorage.getItem('globerun_newgame_at')")), store.data.newGameAt);
  });
}

test('late cloud read cannot reset a newer local tour or discard its unsynced win', async () => {
  const local = new Map(), store = {}, old = device(store, local), fresh = device(store, local);
  const remote = device(store);
  remote.run('Date.now = () => 100; resetProgressForNewGame()');
  await remote.login();
  let delayed = true;
  store.beforeCommit = () => {
    if (!delayed) return;
    delayed = false;
    fresh.run('Date.now = () => 200; resetProgressForNewGame()');
    fresh.win('tokyo', 3);
    fresh.run('savePbRecords()');
  };
  await old.login();
  assert.equal(local.get('globerun_newgame_at'), '200');
  assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), { tokyo: 3 });
  assert.equal(old.cloud.synced(), false);
  await fresh.login();
  assert.deepEqual(store.data.stars, { tokyo: 3 });
});

for (const existing of [false, true]) {
  test((existing ? 'known-revision write' : 'first upload') + ' includes city progress saved by another tab', async () => {
    const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
    if (existing) await b.login();
    a.win('seoul', 3);
    a.win('paris', 2);
    a.app.records = {seoul:30, paris:40};
    a.run('savePbRecords()');
    b.win('seoul', 1);
    b.win('tokyo', 2);
    b.app.records = {seoul:35, tokyo:25};
    if (existing) assert.equal(await b.cloud.flush(), true);
    else await b.login();
    assert.ok(b.cloud.synced());
    assert.deepEqual(store.data.cleared, {seoul:true, paris:true, tokyo:true});
    assert.deepEqual(store.data.stars, {seoul:3, paris:2, tokyo:2});
    assert.deepEqual(store.data.records, {seoul:30, paris:40, tokyo:25});
    // Firestore may retry. Taking a snapshot must leave the live race alone.
    assert.equal(b.app.clearedRegions.paris, undefined);
    assert.equal(b.app.cityStars.seoul, 1);
    assert.equal(b.app.records.seoul, 35);
    const fresh = device(store);
    await fresh.login();
    assert.equal(fresh.app.cityStars.paris, 2);
    assert.equal(fresh.app.records.seoul, 30);
  });
}

for (const existing of [false, true]) {
  test((existing ? 'known revision' : 'first upload') + ' includes another garage tab without changing live parts', async () => {
    const store = {}, {a, b} = garageTabs(store);
    if (existing) await b.login();
    assert.ok(a.run("Parts.buy('core', 'car')"));
    assert.ok(a.run("Parts.buy('slot', 'body')"));
    if (existing) { b.win('paris', 1); assert.ok(await b.cloud.flush()); }
    else await b.login();
    assert.equal(store.data.parts.core.car, 1);
    assert.equal(store.data.parts.body, 1);
    assert.equal(b.run('Parts.spent()'), 0);
  });
}

// Time played (records, totals, cooldowns, grace periods) must come from the game loop's frame
// time (rawDt), which only advances while the game is actually played. performance.now() keeps
// running through pauses, flights, the globe, a backgrounded app and graphics recovery, which is
// how the training record and the journey road time went wrong (#153, #154). Wall-clock reads that
// exist today (animation, audio scheduling, UI waits, input timing) are counted here; the counts may
// go down, never up, and a file not listed may have none.
test('no source file adds a wall-clock read (time played comes from frame time)', () => {
  const limits = {
    '02_wasm_and_audio': 4, '02c_exhaust_fx': 1, '03_textures_globe_mascots': 1, '03h_hero_acting': 3, '03m_city_kit': 1,
    '04_physics_and_fx': 5, '05b_render_fx_and_feel': 1, '05c_traffic_and_difficulty': 2, '05e_player_systems': 2,
    '05g_flow_voice_tension': 12, '05h_cloud_save': 6, '05i_special_stages': 4, '05j_static_batcher': 2, '05k_first_run': 2,
    '05l_parts': 2, '05o_grand_prix': 3, '05p_monster_kit': 2, '05q_final_duel': 14, '05s_city_events': 1, '05v_road_feel': 1,
    '05z_passport': 1, '05zb_sea_run': 1, '05zc_campaign': 3, '06_live_api_gameloop_bootstrap': 30
  };
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), n = (src(file).match(/performance\.now\(\)/g) || []).length, limit = limits[file] || 0;
    assert.ok(n <= limit, `${file}: ${n} performance.now() reads (limit ${limit}). For time played, accumulate the frame time the game loop passes (rawDt) in an update that only runs while playing; keep wall-clock reads for animation, audio and UI waits.`);
  }
});

// Only RunClock advances a run's time: no other code counts down the mission clock or adds to the
// time played, so the two can never disagree or count a cinematic, rescue or pause.
test('only RunClock advances the mission countdown and the time played', () => {
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    const a = code.indexOf('const RunClock = {');
    if (a >= 0) code = code.slice(0, a) + code.slice(code.indexOf('\n    };', a));
    assert.ok(!/app\.elapsedSec\s*(\+=|-=)|app\.elapsedSec\s*=\s*(?!0\s*;)[^=\s]|app\.timeLeft\s*-=|app\.timeLeft\s*=\s*Math\.max\(0,\s*app\.timeLeft\s*-/.test(code),
      `${name}: advance a run's time only through RunClock.advance (start it with RunClock.start)`);
  }
});

// A browser QA script that sets a game field the game no longer has still
// passes its own setup step and then checks nothing (passport.py kept setting
// app.stageStartMs after RunClock replaced it, and its pace checks quietly
// went red). Every app field a QA script writes must exist in the game.
test('QA scripts only write app fields the game still has', () => {
  const game = fs.readdirSync(path.resolve(QA, '../../src')).filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(path.resolve(QA, '../../src', f), 'utf8')).join('\n');
  const known = name => new RegExp('\\bapp\\.' + name + '\\b').test(game)
    || new RegExp('(^|[\\s{,])' + name + '\\s*:', 'm').test(game);
  const stale = [];
  for (const f of fs.readdirSync(QA).filter(f => f.endsWith('.py'))) {
    const text = fs.readFileSync(path.join(QA, f), 'utf8');
    for (const m of text.matchAll(/\bapp\.(\w+)\s*=(?!=)/g)) if (!known(m[1])) stale.push(f + ': app.' + m[1]);
  }
  assert.deepEqual([...new Set(stale)], []);
});

test('City Drive has a breeze you hear even at an easy pace', () => {
  const code = src('02_wasm_and_audio');
  const frame = section(code, '      updateFrame(mountId, kmh,', 'const wProx');
  const ctx = { app: { cityDrive: true, superDashTimer: 0, boostTimer: 0 }, SfxBank: { silenceLoops() {} } };
  const param = () => ({ v: 0, setTargetAtTime(v) { this.v = v; } });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), pan: param() });
  const SS = vm.runInNewContext(`({ ready: true, muted: false, sfxOn: true, ctx: { currentTime: 10 },
    breezeFilter: (${node})(), breezeGain: (${node})(), breezePan: (${node})(), windFilter: (${node})(), windGain: (${node})(),
    _updateRecordedLoops() {}, ${frame}
      } })`, Object.assign(ctx, { param }));
  SS.updateFrame('car', 40, true, 0, false, true, 0.4, 0, 'road', true);
  const driveGain = SS.breezeGain.gain.v, driveF = SS.breezeFilter.frequency.v;
  ctx.app.cityDrive = false;
  SS.updateFrame('car', 40, true, 0, false, true, 0.4, 0, 'road', true);
  assert.ok(driveGain > SS.breezeGain.gain.v, `a fuller breeze at 40 km/h on the drive: ${driveGain} vs ${SS.breezeGain.gain.v}`);
  assert.ok(driveF > SS.breezeFilter.frequency.v, 'brighter, not a rumble');
});
