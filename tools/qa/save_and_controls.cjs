// node --test tools/qa/save_and_controls.cjs
// Isolated game instances share a simulated Firestore document. No credentials or network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = file => fs.readFileSync(path.resolve(__dirname, '../../src', file + '.js'), 'utf8');
const boot = src('06_live_api_gameloop_bootstrap');
function section(code, start, end) {
  const a = code.indexOf(start), b = code.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return code.slice(a, b);
}

function device(store) {
  const local = new Map(), noop = () => {};
  const context = vm.createContext({
    setTimeout, clearTimeout, performance, console, window: {},
    app: { lang: 'ko', clearedRegions: {}, cityStars: {}, records: {}, mountId: 'car', mode: 'driving',
      keys: {}, touch: {}, heading: 0, px: 0, pz: 0, stageStartMs: 0 },
    localStorage: { getItem: k => local.get(k), setItem: (k, v) => local.set(k, v), removeItem: k => local.delete(k) },
    document: { getElementById: () => null },
    Trophies: {load: noop, merge: noop, got: {}}, TourStory: {reset: noop}, WinClips: {clear: noop},
    syncWorldTourProgressUI: noop, renderCityChips: noop, refreshLobbyBestLabel: noop,
    GLOBE_CITIES: Array.from({length: 15}, (_, i) => ({id: 'city-' + i, boss: {}})), BONUS_CITY: {id: 'escape-city'}, FINAL_CITY: {id: 'final-city', isFinal: true}, MOUNTS: {car: {radius: 1.25}},
    RenderFX: {liveScene: () => ({})}, PhysicsArena: {vx: 0, vz: 0}, MountSkills: {}, lastFrameMs: 0,
    openOptionsModal() { context.app.paused = true; },
    returnToEarthGlobe() { context.app.mode = 'globe'; context.app.leftRun = (context.app.leftRun || 0) + 1; },
    countClearedWorldRegions: () => Object.keys(context.app.clearedRegions).length
  });
  const code = [
    src('05h_cloud_save'), src('05w_game_mode'), src('05n_story_player'), src('05l_parts'),
    src('05q_final_duel'), section(src('05i_special_stages'), 'const RING_CITY', 'const BonusRunner'),
    section(src('05zc_campaign'), 'const Journey =', 'const Chapter'),
    section(boot, 'CloudSave.newGameAt = CloudSave._localNewGame()', 'function stageStepFor'),
    section(boot, 'const DrivingInput =', 'function openOptionsModal'),
    section(boot, 'const GfxTrouble =', 'async function bootstrap'),
    'Parts.applyMount = GameMode.syncUI = CloudSave._ui = CloudSave._toast = GfxTrouble.show = GfxTrouble.hide = () => {};',
    '({cloud:CloudSave, app, mode:GameMode, special:SpecialStages, input:DrivingInput, gfx:GfxTrouble, duel:FinalDuel, physics:PhysicsArena, startNewTourPlus})'
  ].join('\n');
  const d = vm.runInContext(code, context);
  d.run = code => vm.runInContext(code, context);
  const c = d.cloud;
  c.ready = true;
  c.fb = { authM: {signOut: async () => { d.signedOut = true; }}, fsM: {
    doc: () => 0, serverTimestamp: () => 0,
    async runTransaction(_, fn) {
      for (;;) {
        const original = store.data;
        let write;
        const result = await fn({
          get: async () => {
            if (store.offline) throw Error('failed read');
            return { exists: () => !!original, data: () => structuredClone(original) };
          },
          set: (_, data) => { write = structuredClone(data); }
        });
        if (store.beforeCommit) await store.beforeCommit();
        if (store.data !== original) continue; // simulate Firestore retry
        if (write) store.data = write;
        return result;
      }
    }
  }};
  d.login = () => c._onUser({ uid: 'player' });
  d.win = (city, stars) => {
    d.app.clearedRegions[city] = true; d.app.cityStars[city] = stars; c.markDirty();
  };
  return d;
}

test('concurrent saves retain both cities, best times and highest stars', async () => {
  const store = {}, a = device(store), b = device(store);
  await Promise.all([a.login(), b.login()]);
  a.win('seoul', 3); b.win('tokyo', 2); b.app.cityStars.seoul = 1;
  a.app.records.seoul = 50; b.app.records.seoul = 55;
  assert.deepEqual(await Promise.all([a.cloud.flush(), b.cloud.flush()]), [true, true]);
  const fresh = device(store); await fresh.login();
  assert.deepEqual({...fresh.app.cityStars}, {seoul: 3, tokyo: 2});
  assert.equal(fresh.app.records.seoul, 50);
  assert.equal(Object.keys(fresh.app.clearedRegions).length, 2);
});

test('a stale device cannot revive a finished tour or double carried stars', async () => {
  const store = {}, a = device(store), b = device(store);
  a.win('seoul', 3); await a.login(); await b.login();
  a.startNewTourPlus(); await a.cloud.flush();
  b.win('tokyo', 2); await b.cloud.flush();
  assert.ok(store.data.newGameAt > 0);
  assert.deepEqual(store.data.cleared, {});
  assert.deepEqual(store.data.stars, {'carry-tour': 3});
});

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

test('timeout bounds the wait, then a late edit is saved after the delayed commit', async () => {
  const store = {}, a = device(store); await a.login();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  store.beforeCommit = () => gate;
  a.win('seoul', 2);
  const timeout = a.cloud.flush(25);
  await new Promise(resolve => setImmediate(resolve));
  a.win('tokyo', 3);
  assert.equal(await timeout, false); assert.equal(a.cloud.synced(), false);
  release(); assert.equal(await a.cloud.flush(), true);
  assert.deepEqual(store.data.stars, {seoul: 2, tokyo: 3});
});

test('a newer cloud ending replaces the previous local difficulty', async () => {
  const store = {}, a = device(store), b = device(store);
  b.mode.set('easy'); b.mode.onTourCleared();
  a.startNewTourPlus(); a.mode.set('hard'); a.mode.onTourCleared();
  a.special.state.finalBeaten = true; await a.login(); await b.login();
  assert.equal(b.mode.lastClear, 'hard');
  assert.equal(store.data.mode.lastClear, 'hard');
  assert.equal(b.mode.state.cleared.easy, 1);
});

test('final assist rejects reverse, retreat and side slip in its first eight seconds', () => {
  const d = device({}), f = d.duel;
  const b = { x: 0, z: 6, yaw: 0, hitR: 3, hp: 20 };
  f.last = { t: 7, armed: true, shards: [], nudged: true };
  for (const [heading, speed, vz] of [[0,-4,-4],[Math.PI,12,-12],[0,10,0],[0,0,0]]) {
    Object.assign(d.app, {heading, speed}); d.physics.vz = vz;
    f._lastUpdate(b, 0); assert.equal(b.hp, 20);
  }
  d.app.speed = d.physics.vz = 12; f._lastUpdate(b, 0); assert.equal(b.hp, 0);
});

test('later in the last blow a forward run lands, but parked or reversing never does', () => {
  const d = device({}), f = d.duel;
  for (const t of [9, 17]) {
    const b = { x: 0, z: 6, yaw: 0, hitR: 3, hp: 20 };
    f.last = { t, armed: true, shards: [], nudged: true };
    for (const [heading, speed, vz] of [[0,-4,-4],[0,0,0],[Math.PI,-6,6]]) {
      Object.assign(d.app, {heading, speed}); d.physics.vz = vz;
      f._lastUpdate(b, 0); assert.equal(b.hp, 20);
    }
    Object.assign(d.app, {heading: t > 16 ? Math.PI / 2 : 0, speed: 10}); d.physics.vz = 0;
    f._lastUpdate(b, 0); assert.equal(b.hp, 0, 't=' + t);
  }
});

test('focus loss clears held keys even without a keyup event', () => {
  const d = device({});
  const handler = section(boot, "window.addEventListener('blur'", 'function bindTouch');
  d.run("const handlers = {}, SoundStudio = {unlock() {}}; window.addEventListener = document.addEventListener = (name, fn) => handlers[name] = fn;");
  d.run(handler);
  d.run("handlers.keydown({code:'KeyW'}); handlers.blur()");
  assert.equal(d.app.keys.up, false);
  d.run("handlers.keydown({code:'ArrowUp'}); document.hidden = true; handlers.visibilitychange()");
  assert.equal(d.app.keys.up, false);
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

test('a run started in an old tour is dropped when another device starts a new tour', async () => {
  const store = {}, a = device(store), b = device(store);
  for (let i = 0; i < 15; i++) a.win('city-' + i, 2);
  await a.login(); await b.login();
  b.app.mode = 'driving'; b.run('app.runTour = currentTourId()');
  assert.equal(b.run('staleRun()'), false);
  a.startNewTourPlus(); await a.cloud.flush();
  b.app.cityStars.x = 1; b.cloud.markDirty(); await b.cloud.flush();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(b.run('staleRun()'), true);
  assert.equal(b.app.leftRun, 1); assert.equal(b.app.mode, 'globe');
  assert.equal(Object.keys(b.app.clearedRegions).length, 0);
  assert.equal(b.special.state.finalBeaten, false);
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
