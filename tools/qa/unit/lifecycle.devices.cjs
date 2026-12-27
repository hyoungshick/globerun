// node --test tools/qa/unit/lifecycle.devices.cjs
// lifecycle tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, saveStoreDevice } = require('../lib/save_fixture.cjs');


for (const [error, change, redirects] of [
  ['auth/popup-blocked', false, 1],
  ['auth/operation-not-supported-in-this-environment', false, 1],
  ['auth/cancelled-popup-request', false, 0],
  ['auth/popup-closed-by-user', false, 0],
  ['auth/popup-blocked', true, 0]
]) {
  test('sign-in redirect fallback only belongs to a current blocked popup: '+error+' / session changed='+change, async () => {
    const {c,auth,calls} = authFixture();
    let reject;
    auth.signInWithPopup = () => { calls.popup++; return new Promise((_,r) => { reject=r; }); };
    const first = c.signIn();
    if(change) await c._onUser({uid:'other'});
    reject({code:error}); await first;
    assert.equal(calls.redirect,redirects);
  });
}

for (const fallback of [false,true]) {
  test('old auth error is not displayed for the new session: redirect='+fallback, async () => {
    const {c,auth,toast} = authFixture(); let reject;
    const wait = () => new Promise((_,r) => { reject=r; });
    auth.signInWithPopup = fallback ? async () => { throw {code:'auth/popup-blocked'}; } : wait;
    auth.signInWithRedirect = wait;
    const previous = c.signIn(); await new Promise(resolve => setImmediate(resolve));
    await c._onUser({uid:'other'}); const notices = toast.length;
    reject({code:'auth/network-request-failed'}); await previous;
    assert.equal(toast.length,notices); assert.equal(c.lastErr,'');
  });
}

test('training cannot replace a city while START loads its map', async () => {
  const d = transitionDevice();
  const load = d.run('launchDiveIntoCity()'), practice = d.run('TrainingRun.start()');
  d.app.ready(); await Promise.all([load, practice]);
  assert.equal(d.app.activeCity.id, 'city-0');
  assert.equal(d.app.builds, 1);
  assert.equal(d.app.mode, 'diving');
  assert.equal(d.run('nodes.lobbyTrainingBtn.disabled'), false);
});

test('failed map build returns to the lobby and another START works', async () => {
  const d = transitionDevice(); d.app.mode = 'stageClear';
  const load = d.run('launchDiveIntoCity()');
  d.app.fail(Error('map unavailable')); await load;
  assert.equal(d.app.mode, 'globe'); assert.equal(d.app.cityLoading, false);
  assert.equal(d.run('nodes.launchOpenWorldBtn.disabled'), false);
  const again = d.run('launchDiveIntoCity()');
  d.app.ready(); await again;
  assert.equal(d.app.mode, 'diving'); assert.equal(d.app.builds, 2);
});

test('flight cannot mark a failed destination ready', async () => {
  const d = transitionDevice(); d.run('fly()');
  d.app.fail(Error('map unavailable'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(d.run('StageTransit.built'), false);
  assert.equal(d.run('StageTransit.active'), false);
  assert.equal(d.app.mode, 'globe');
});

for (const action of ["handlers.keydown({code:'Escape'})", 'handlers.backButton()']) {
  test('cancel only the reset confirmation with ' + action, () => {
    const d = backDevice();
    d.run('ask(); ' + action);
    assert.equal(d.run("nodes.confirmCard.classList.contains('hidden')"), true);
    assert.equal(d.run("nodes.optionsModal.classList.contains('hidden')"), false);
    assert.equal(d.app.erased, false);
    d.run(action);
    assert.equal(d.run("nodes.optionsModal.classList.contains('hidden')"), true);
    assert.equal(d.app.exits, 0);
  });
}

test('a reset during a story cancels the old continuation and seen flag', () => {
  const d = device({});
  d.run("Story.active = true; Story.scene = 'opening'; Story.done = () => { app.launched = true; }; CloudSave._merge({newGameAt:123}); Story.end()");
  assert.ok(!d.app.launched);
  assert.equal(d.run("Story.seen('opening')"), false);
});

test('a restarted Grand Prix cannot receive the last race’s finish callback', () => {
  const d = finishGrandPrix();
  d.run(`
    ${src('05p_monster_kit')}
    ${section(src('05_openworld_signs_agents_items'), 'function disposeCityObjects(', '// Map data arrives')}
    GrandPrix._standHide = BonusRunner._restoreWarning = BonusRunner._hud = noop;
    document.getElementById = () => null;
    BonusRunner.abort();
    GrandPrix.active = true; GrandPrix.finished = false;
    BonusRunner.active = GrandPrix; BonusRunner.phase = 'intro';
    advanceWall();
  `);
  assert.equal(d.app.finishes, 0);
  assert.equal(d.app.mode, 'driving');
});

// Every delayed callback declares its lifetime. There is no bare setTimeout or setInterval
// anywhere: delayed work goes through TourScope.later / TourScope.every with 'run', 'tour' or
// 'page' (and TourScope.cancel), so a run, a tour or a lost tab ends it, and Gate admits it. The
// only exceptions are TourScope itself, network-abort deadlines (ctrl.abort) and Promise.race
// timeouts. Promise callbacks keep a per-file ratchet: wrap new ones in TourScope.bind.
test('every delayed callback declares its lifetime (no bare setTimeout / setInterval)', () => {
  const thenLimits = {
    '02_wasm_and_audio': 2, '02b_sfx_bank': 4, '03_textures_globe_mascots': 4, '03m_city_kit': 2,
    '05f_live_atmosphere_and_transit': 1, '05g_flow_voice_tension': 5, '05n_story_player': 1, '05o_grand_prix': 1
  };
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3);
    let code = src(file);
    const ts = code.indexOf('const TourScope = {');
    if (ts >= 0) code = code.slice(0, ts) + code.slice(code.indexOf('\n    };', ts));
    code = code
      .replace(/setTimeout\(\(\) => ctrl\.abort\(\), \d+\)/g, '')            // network-abort deadline
      .replace(/finally \{ clearTimeout\(timer\); \}/g, '')                      // ... and its cleanup
      // a Promise.race timeout (a plain sleep, await new Promise(r => setTimeout(r, ms)), is not one: use task.wait)
      .replace(/(Promise\.race\(\[[^\n]*?)new Promise\(\(?\w*,?\s*\w*\)? => (\{\s*)?\w*\s*=?\s*setTimeout\(/g, '$1')
      .replace(/(Promise\.race\(\[[^\n]*?)new Promise\(\(_, rej\) => setTimeout\(/g, '$1')
      .replace(/const timeout = new Promise\(resolve => \{ timer = setTimeout\(/g, '');   // a race deadline kept for a loop of Promise.race calls
    const m = code.match(/(?<![.\w])(setTimeout|setInterval|clearTimeout|clearInterval)\(/);
    if (m) {
      const i = code.indexOf(m[0]);
      assert.fail(`${file}: bare ${m[1]} near "${code.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, ' ')}". Use TourScope.later / every (fn, ms, 'run' | 'tour' | 'page') and TourScope.cancel.`);
    }
    const p = (src(file).match(/\.then\(/g) || []).length, limit = thenLimits[file] || 0;
    assert.ok(p <= limit, `${file}: ${p} .then calls (limit ${limit}). Wrap the callback in TourScope.bind(fn, 'run' | 'tour').`);
  }
});

// Every module that holds state with reset/stop/cancel/cleanup/abort/clear/hide methods must say
// how it is released: at every run boundary (RUN_RELEASES), at a new tour
// (resetProgressForNewGame), or by itself, with the reason. A new module fails here until it is
// classified, so "forgot to reset X on retry / flight / new tour" cannot be written silently.
test('every stateful module has a declared lifecycle', () => {
  const RUN = ['DrivingInput', 'WallUnstick', 'StageWarm', 'StreetProps', 'PedDodge', 'RideDamage', 'CenterStage', 'HQVoice', 'SoundStudio', 'SfxBank', 'FirstRun', 'CoachTutorial', 'ChaseBrief', 'ItemRoulette', 'GrandPrix', 'BonusRunner', 'TimeUpFX', 'RamCombo', 'MountSkills', 'ChaseCallouts',
    'WaterAlert', 'WaterSplashFX', 'ScreenFlash', 'WaterRescue', 'CityEvents', 'CityLife', 'SkyShow', 'FinalDuel', 'Story', 'ThawCine', 'EndingTour', 'JourneyRecap', 'Ending', 'Celebration'];
  const TOUR = ['Journey', 'TourStory', 'WinClips', 'Story', 'FreezeCine']; // Story's seen map is tour-scoped too.
  const SELF = {
    TourScope: 'the lifecycle mechanism itself',
    GfxTrouble: 'device graphics state, not game state',
    FloraLOD: 'rebuilt with each city by buildCityOpenWorld',
    InstanceMirror: 'rebuilt with each city by buildCityOpenWorld',
    RoadFeel: 'rebuilt with each city by buildCityOpenWorld',
    SparkFX: 'pooled effect particles that expire on their own',
    ReplayDirector: 'reset when a run starts recording',
    MonsterSignature: 'reset with the monster by MonsterKit',
    SeaRun: 'reset with its city',
    PlayerCondition: 'reset when every run starts (StageFlow, BonusRunner, TrainingRun)',
    TensionFX: 'reset when every run starts (StageFlow, BonusRunner, TrainingRun)',
    MonsterKit: 'reset when every run starts',
    StageFlow: 'run controller; aborted by returnToEarthGlobe and loadAndDiveIntoCity',
    TrainingRun: 'run controller; aborted by returnToEarthGlobe and loadAndDiveIntoCity',
    AutoAdvance: 'starts the flight itself; cancelled by returnToEarthGlobe and loadAndDiveIntoCity',
    MountPick: 'cancelled by returnToEarthGlobe',
    RingRush: 'cleaned up by BonusRunner.finish / abort',
    BonusEscape: 'cleaned up by BonusRunner.finish / abort',
    PaceBook: 'stopped with each run by the game loop',
  };
  const files = fs.readdirSync(path.resolve(QA, '../../src')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
  const all = files.map(src).join('\n');
  const found = new Set();
  for (const code of files.map(src)) {
    for (const m of code.matchAll(/\n    const ([A-Z][A-Za-z0-9]+) = \{/g)) {
      const end = code.indexOf('\n    };', m.index + 1);
      if (/\n      (reset|stop|cancel|cleanup|abort|clear|hide|endDrive)\s*\(/.test(code.slice(m.index, end))) found.add(m[1]);
    }
  }
  const releases = section(boot, 'const RUN_RELEASES = [', '];');
  const tourReset = section(boot, 'function resetProgressForNewGame(', 'savePbRecords();');
  for (const name of found) {
    const where = RUN.includes(name) ? 'run' : TOUR.includes(name) ? 'tour' : SELF[name] ? 'self' : null;
    assert.ok(where, `${name} has reset/stop/cancel-style methods but no declared lifecycle. Add it to RUN_RELEASES (released at every run boundary), reset it in resetProgressForNewGame (one tour), or list it here as releasing itself with the reason.`);
  }
  for (const name of RUN) assert.ok(releases.includes(`'${name}'`), `${name} is declared run-scoped but RUN_RELEASES does not release it`);
  for (const name of TOUR) assert.ok(tourReset.includes(`${name}.`), `${name} is declared tour-scoped but resetProgressForNewGame does not reset it`);
  for (const name of Object.keys(SELF).filter(n => n !== 'TourScope')) {
    assert.ok(new RegExp(`${name}\\.(reset|stop|cancel|cleanup|abort|clear|hide)\\(|${name}:|st\\.cleanup`).test(all), `${name} is said to release itself but nothing calls its release`);
  }
});

test('scope cancellation does not consume a real current-run error or leak a late rejection', async () => {
  const d=device({});
  d.run(`
    app.result=[];
    const old=TourScope.task('run');
    const p=old.until(new Promise((_,reject)=>{app.lateReject=reject;}))
      .catch(e=>app.result.push(TourScope.ended(e)?'old-ended':'old-error'));
    TourScope.newRun();
  `);
  await new Promise(r=>setImmediate(r));
  assert.deepEqual([...d.app.result],['old-ended']);
  d.app.lateReject(Error('old network failure'));
  d.run(`
    const fresh=TourScope.task('run');
    const q=fresh.until(Promise.reject(Error('current failure')))
      .catch(e=>app.result.push(e.message));
  `);
  await d.run('Promise.all([p,q])');
  assert.deepEqual([...d.app.result],['old-ended','current failure']);
});

// A city picked on the globe is flown to as well (owner, 2026-12-27).
function flownLobby() {
  const d = syncedLobby();
  d.run("StageTransit.comesFrom = () => GLOBE_CITIES[1]; app.activeCity = GLOBE_CITIES[0]");
  return d;
}

test('START on the globe flies to the picked city, loads it once and dives in on arrival', async () => {
  const d = flownLobby();
  await d.run('TrainingRun.launchFromLobby()');
  assert.deepEqual([d.app.mode, d.app.builds, d.run('StageTransit.to.id'), d.run('StageTransit.from.id'), d.run('StageTransit.picked')],
    ['flightTransit', 1, d.app.activeCity.id, d.run('GLOBE_CITIES[1].id'), true]);
  d.run('TrainingRun.launchFromLobby()');
  assert.equal(d.app.builds, 1, 'a second START does not load again');
  d.app.ready(); await d.run('StageTransit.buildPromise');
  assert.equal(d.run('StageTransit.built'), true);
});

test('a flown START goes back to the globe when its city cannot load, or the tour is reset under it', async () => {
  for (const end of ["app.fail(new Error('offline'))", 'staleRun = () => true; app.ready()']) {
    const d = flownLobby();
    d.run('app.recovered = 0; recoverCityLoad = () => { app.recovered++; }');
    d.run('TrainingRun.launchFromLobby()');
    d.run(end);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    d.run("if (StageTransit.active) StageTransit.requestAbort('globe')");
    for (let i = 0; i < 20; i++) await Promise.resolve();
    assert.equal(d.run('StageTransit.active'), false, end); assert.equal(d.app.recovered, 1, end);
  }
});

test('DRIVE keeps its free ride over the flight, and drops it when the flight is called off', async () => {
  const d = flownLobby();
  d.run("app.clearedRegions[app.activeCity.id] = {}; canCityDrive = () => true; returnToEarthGlobe = () => { app.mode = 'globe'; }");
  d.run('startCityDrive()');
  assert.deepEqual([d.app.mode, d.app.cityDriveNext], ['flightTransit', d.app.activeCity.id]);
  const off = d.run("StageTransit.requestAbort('globe')"); d.app.ready(); await off;
  assert.deepEqual([d.app.mode, d.app.cityDriveNext], ['globe', null]);
});

test('the jet comes from the city last visited, else from the nearest other one, and never for the training ground', () => {
  const V = (lat, lon) => { const r = Math.PI / 180, p = [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)]; return { p, angleTo: (q) => Math.acos(Math.min(1, p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2])) }; };
  const code = src('05f_live_atmosphere_and_transit'), cities = [['seoul', 37.6, 127], ['paris', 48.9, 2.3], ['busan', 35.2, 129], ['rome', 41.9, 12.5]].map(([id, lat, lon]) => ({ id, lat, lon }));
  const S = vm.runInNewContext('({ ' + code.slice(code.indexOf('// Where the jet comes from'), code.indexOf('// picked: chosen on the globe')) + ' })', { GLOBE_CITIES: cities, latLonToSphereVec3: V });
  assert.equal(S.comesFrom(cities[0]).id, 'busan'); assert.equal(S.comesFrom(cities[1]).id, 'rome');
  S.at = cities[1];
  assert.equal(S.comesFrom(cities[0]).id, 'paris'); assert.equal(S.comesFrom(cities[1]).id, 'rome', 'the same city again');
  assert.equal(S.comesFrom({ id: 't', isTutorial: true }), null);
});

// A lobby action owns the transition until arrival or cancellation, even
// when the map is loading behind the flight (not app.cityLoading).
for (const initial of ['START', 'DRIVE']) {
  for (const next of ['START', 'DRIVE', 'TRAINING']) {
    test('one lobby city load across flight: '+initial+' then '+next, async () => {
      const d = flownLobby();
      const action = {START:'TrainingRun.launchFromLobby()',DRIVE:'startCityDrive()',TRAINING:'TrainingRun.start()'};
      d.run('app.clearedRegions[app.activeCity.id] = {}; canCityDrive = () => true;');
      await d.run(action[initial]);
      const city = d.app.activeCity.id, drive = d.app.cityDriveNext;
      const first = d.run('StageTransit.buildPromise'), run = d.run('TourScope.run'), resolveFirst = d.app.ready;
      assert.equal(d.app.mode, 'flightTransit');
      // A queued second lobby click must not replace the destination, steal
      // the active flight's scope or start another map build.
      d.run(action[next]);
      assert.equal(d.app.builds, 1);
      assert.equal(d.app.activeCity.id, city);
      assert.equal(d.app.cityDriveNext, drive);
      assert.equal(d.run('TourScope.run'), run);
      assert.equal(d.run('StageTransit.buildPromise'), first);
      resolveFirst(); await first;
      assert.equal(d.run('StageTransit.built'), true);
      d.run("returnToEarthGlobe = () => { app.mode = 'globe'; }");
      await d.run("StageTransit.requestAbort('globe')");
      assert.equal(d.app.mode, 'globe');
      assert.equal(d.run('StageTransit.active'), false);
      // The guard releases with the flight; a new explicit choice works.
      await d.run(action[initial]);
      assert.equal(d.app.builds, 2);
      d.app.ready(); await d.run('StageTransit.buildPromise');
    });
  }
}

// User selection is also a lobby input: a late city chip click must not
// change the city whose flight/build owns the run.
for (const initial of ['START', 'DRIVE']) {
  test('one lobby city selection across flight: '+initial, async () => {
    const d = flownLobby();
    d.run(`
      focusGlobeOnCity = (() => {
        const latLonToSphereVec3 = () => ({angleTo:()=>0, clone:()=>({normalize:()=>0})});
        return (${section(boot, 'function focusGlobeOnCity(', '// The globe levers show')});
      })();
      SoundStudio.setCityBgmProfile = noop;
      const getCityDisplayName = () => '', getEffectiveBossSpec = () => ({}), getBossDisplayName = () => '',
        updateBossCardStats = noop, Passport = {lobbyTip:noop},
        refreshGlobePins = noop, syncLiveCityWeatherAndTime = noop;
      document.querySelectorAll = () => [];
      globeGroup.userData = {};
      isRandomTourLocked = () => false;
      app.clearedRegions[app.activeCity.id] = {};
      canCityDrive = () => true;
    `);
    await d.run(initial === 'START' ? 'TrainingRun.launchFromLobby()' : 'startCityDrive()');
    const city = d.app.activeCity.id, drive = d.app.cityDriveNext, first = d.run('StageTransit.buildPromise');
    d.run('focusGlobeOnCity(GLOBE_CITIES[1], true)');
    assert.equal(d.app.activeCity.id, city);
    assert.equal(d.app.cityDriveNext, drive);
    assert.equal(d.run('StageTransit.to.id'), city);
    assert.equal(d.run('StageTransit.buildPromise'), first);
    d.app.ready(); await first;
    d.run("returnToEarthGlobe = () => { app.mode = 'globe'; }");
    await d.run("StageTransit.requestAbort('globe')");
    d.run('focusGlobeOnCity(GLOBE_CITIES[1], true)');
    assert.equal(d.app.activeCity.id, d.run('GLOBE_CITIES[1].id'));
  });
}

// The opening flow still reports mode=globe while its own overlays own
// continuation, so stale lobby controls must not interrupt that flow.
for (const owner of ['difficulty', 'story', 'freeze']) {
  for (const action of ['START', 'DRIVE', 'TRAINING']) {
    test('one lobby entry while opening owner is active: '+owner+' / '+action, async () => {
      const d = flownLobby();
      d.run(`
        app.clearedRegions[app.activeCity.id] = {}; canCityDrive = () => true;
        const FreezeCine = {active:false}, STORY_SCENES = {opening:[{}]};
        const continuation = () => {};
        app.openingRestarts = 0;
        GameMode.ask = () => { app.openingRestarts++; };
        Story.play = () => { app.openingRestarts++; };
      `);
      d.run({
        difficulty: 'GameMode.state.picked=false; GameMode._onPick=continuation;',
        story: 'delete Story.seenMap.opening; Story.active=true; Story.done=continuation;',
        freeze: 'FreezeCine.active=true; FreezeCine.done=continuation;'
      }[owner]);
      const city = d.app.activeCity.id, run = d.run('TourScope.run');
      d.run({START:'TrainingRun.launchFromLobby()',DRIVE:'startCityDrive()',TRAINING:'TrainingRun.start()'}[action]);
      assert.equal(d.app.builds, 0);
      assert.equal(d.app.openingRestarts, 0);
      assert.equal(d.app.activeCity.id, city);
      assert.equal(d.run('TourScope.run'), run);
      assert.equal(d.app.mode, 'globe');
      // As soon as the owning overlay ends, an explicit lobby input works.
      d.run('GameMode.state.picked=true; GameMode._onPick=null; Story.active=false; Story.merge({opening:1}); FreezeCine.active=false;');
      d.run('TrainingRun.launchFromLobby()');
      assert.equal(d.app.builds, 1);
      d.app.ready(); await d.run('StageTransit.buildPromise');
    });
  }
}
