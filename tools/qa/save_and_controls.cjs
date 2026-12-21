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

function device(store, local = new Map()) {
  const noop = () => {};
  const context = vm.createContext({
    setTimeout, clearTimeout, performance, console, window: {},
    app: { lang: 'ko', clearedRegions: {}, cityStars: {}, records: {}, mountId: 'car', mode: 'driving',
      keys: {}, touch: {}, heading: 0, px: 0, pz: 0, stageStartMs: 0 },
    localStorage: { getItem: k => local.get(k), setItem: (k, v) => local.set(k, v), removeItem: k => local.delete(k) },
    document: { getElementById: () => null },
    Trophies: {load: noop, merge: noop, got: {}}, TourStory: {reset: noop}, WinClips: {clear: noop},
    syncWorldTourProgressUI: noop, renderCityChips: noop, refreshLobbyBestLabel: noop,
    GLOBE_CITIES: Array.from({length: 15}, (_, i) => ({id: 'city-' + i, boss: {}})), BONUS_CITY: {id: 'escape-city'}, FINAL_CITY: {id: 'final-city', isFinal: true}, MOUNTS: {car: {radius: 1.25}, bike: {radius: 1.0}, hippo: {radius: 1.4}, dino: {radius: 1.5}},   // the game's four rides (the tour log only names real ones)
    BonusRunner: {active:null, abort:noop}, // no live bonus scene in this isolated save/menu device
    RenderFX: {liveScene: () => ({})}, PhysicsArena: {vx: 0, vz: 0}, MountSkills: {}, lastFrameMs: 0,
    openOptionsModal() { context.app.paused = true; },
    returnToEarthGlobe() { context.app.mode = 'globe'; context.app.leftRun = (context.app.leftRun || 0) + 1; },
    countClearedWorldRegions: () => Object.keys(context.app.clearedRegions).length
  });
  context.Trophies.snapshot = () => ({...context.Trophies.got});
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

// CloudSave owns account-session work. A pending auth action or confirmation
// cannot be reused across sessions; a duplicate tap cannot launch a second one.
function authFixture() {
  const d = device({});
  d.run('SoundStudio = {unlock() {}, playUiTick() {}}; performance = {now: () => app.authTime}');
  const c = d.cloud, calls = {popup: 0, redirect: 0, out: 0}, toast = [];
  const auth = c.fb.authM;
  d.app.authTime = 100;
  c._toast = msg => toast.push(msg);
  auth.GoogleAuthProvider = class { setCustomParameters() {} };
  auth.signInWithPopup = async () => { calls.popup++; };
  auth.signInWithRedirect = async () => { calls.redirect++; };
  auth.signOut = async () => { calls.out++; };
  d.tap = time => { d.app.authTime = time; c.onButton(); };
  return {d, c, calls, toast, auth};
}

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

test('an old sign-in completion cannot release a newer session’s pending sign-in', async () => {
  const {c,auth,calls} = authFixture(); const finish=[];
  auth.signInWithPopup = () => { calls.popup++; return new Promise(resolve => finish.push(resolve)); };
  const old = c.signIn(); await c._onUser(null);
  const current = c.signIn(); finish[0](); await old;
  const duplicate = c.signIn();
  assert.equal(calls.popup,2);
  finish[1](); await Promise.all([current,duplicate]);
});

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

test('two confirmations during a slow sign-out send one SDK sign-out', async () => {
  const {d,c,calls} = authFixture(); await d.login();
  let finish;
  const slow = new Promise(resolve => { finish=resolve; });
  c.flush = () => slow;
  d.tap(100); d.tap(101); d.tap(102); d.tap(103);
  finish(true); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.out,1);
});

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

for (const change of ['settings', 'sync', 'final']) {
  test('a lower win in another tab counts toward the ending after ' + change, () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    b.mode.set('hard'); b.mode.noteWin();
    a.mode.set('easy'); a.mode.noteWin();
    if (change === 'settings') b.mode.set('normal');
    if (change === 'sync') b.cloud._merge({mode:{picked:true, id:'hard', tourMin:'hard'}});
    b.mode.noteWin();
    assert.equal(b.mode.state.id, change === 'settings' ? 'normal' : 'hard');
    assert.equal(b.mode.state.tourMin, 'easy');
    assert.equal(b.mode.onTourCleared(), 'easy');
    const fresh = device({}, local);
    assert.equal(fresh.mode.lastClear, 'easy');
    assert.equal(fresh.mode.state.cleared.hard, 0);
  });
}

for (const existing of [false, true]) {
  test((existing ? 'later' : 'first') + ' difficulty upload keeps another tab’s ending without changing live mode', async () => {
    const store = {}, local = new Map(), a = device(store, local), b = device(store, local);
    b.mode.set('hard');
    if (existing) await b.login();
    a.mode.set('normal'); a.mode.onTourCleared();
    if (existing) { b.win('seoul', 2); assert.ok(await b.cloud.flush()); }
    else await b.login();
    assert.equal(store.data.mode.cleared.normal, 1);
    assert.equal(store.data.mode.lastClear, 'normal');
    assert.equal(store.data.mode.tourMin, 'normal');
    assert.equal(b.mode.state.id, 'hard');
    assert.equal(b.mode.state.cleared.normal, 0);
    assert.equal(b.mode.state.tourMin, null);
  });
}

for (const reset of ['new game', 'new tour+', 'cloud']) {
  test(reset + ' keeps another tab’s lifetime difficulty marks but resets the current tour', () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.mode.set('easy'); a.mode.onTourCleared();
    if (reset === 'cloud') b.cloud._merge({newGameAt:123});
    else if (reset === 'new tour+') b.startNewTourPlus();
    else b.run('resetProgressForNewGame()');
    const fresh = device({}, local);
    assert.equal(fresh.mode.state.cleared.easy, 1);
    assert.equal(fresh.mode.lastClear, null);
    assert.equal(fresh.mode.state.tourMin, null);
    assert.equal(fresh.mode.state.picked, false);
    fresh.mode.set('hard');
    assert.equal(fresh.mode.onTourCleared(), 'hard');
  });
}

test('two tabs finishing the same tour do not double its difficulty count', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.mode.set('hard'); b.mode.set('hard');
  a.mode.onTourCleared(); b.mode.onTourCleared();
  assert.equal(device({}, local).mode.state.cleared.hard, 1);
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

// Legacy difficulty migration must recognize the identical city wins as the
// shared core progress merge, not arbitrary keys in damaged storage.
for (const [label, raw, expected] of [
  ['missing',null,false], ['array','["seoul"]',false], ['text','"seoul"',false],
  ['number','42',false], ['false','{"seoul":false}',false],
  ['numeric truthy','{"seoul":1}',false], ['string truthy','{"seoul":"true"}',false],
  ['prototype keys','{"__proto__":true,"constructor":true}',false],
  ['true','{"seoul":true}',true], ['mixed','{"seoul":false,"tokyo":true}',true]
]) {
  test('legacy difficulty migration agrees with core progress: '+label,()=>{
    const local=new Map();
    if(raw!==null) local.set('globerun_cleared_v7',raw);
    const d=device({},local);
    assert.equal(d.run('Object.keys((()=>{const cleared={};mergeProgressMaps({},cleared,{},readStoredProgress());return cleared})()).length>0'),expected);
    assert.equal(d.mode.state.picked,expected);
    assert.equal(d.mode.state.id,'normal');
  });
}
test('explicit difficulty selection overrides legacy city progress',()=>{
  const d=device({},new Map([['globerun_cleared_v7','{"seoul":true}'],
    ['globerun_mode_v1','{"id":"hard","picked":true}']]));
  assert.equal(d.mode.state.id,'hard');
  assert.equal(d.mode.state.picked,true);
});

// GameMode owns the persisted difficulty schema. Invalid identifiers must
// never select an inherited object property, poison tuning or count a clear.
for (const [label, bad] of [
  ['prototype constructor','constructor'], ['prototype object','__proto__'],
  ['inherited method','toString'], ['array',['hard']], ['unknown','retired'], ['null',null]
]) {
  test('difficulty schema: invalid '+label+' cannot select a mode or block the clear mark', () => {
    const local = new Map([['globerun_mode_v1',JSON.stringify({
      id:bad,picked:true,tourMin:bad,lastClear:bad,cleared:{easy:2,hard:1}
    })]]);
    const d = device({},local);
    assert.equal(d.mode.state.id,'normal');
    assert.equal(d.mode.state.picked,false);
    assert.equal(d.mode.state.tourMin,null);
    assert.equal(d.mode.lastClear,null);
    assert.equal(d.mode.seconds(70),70);
    assert.equal(d.mode.hearts(3),3);
    assert.equal(d.mode.onTourCleared(),'normal');
    assert.equal(d.mode.state.cleared.normal,1);
    d.mode.set(bad);
    assert.equal(d.mode.state.id,'normal');
  });
}

for (const [label,bad] of [
  ['text','broken'], ['negative',-2], ['fraction',1.5], ['boolean',true],
  ['object',{}], ['array',[9]], ['null',null], ['unsafe integer',Number.MAX_SAFE_INTEGER+1]
]) {
  test('difficulty schema: '+label+' clear count retains other marks on boot and merge', () => {
    const local=new Map([['globerun_mode_v1',JSON.stringify({
      id:'hard',picked:true,tourMin:'hard',cleared:{easy:bad,normal:'2',hard:3,retired:10}
    })]]);
    const d=device({},local);
    assert.deepEqual({...d.mode.state.cleared},{easy:0,normal:2,hard:3});
    const before=JSON.stringify(d.mode.state);
    local.set('globerun_mode_v1',JSON.stringify({cleared:{normal:bad,easy:1}}));
    const next=d.mode.snapshot({id:'constructor',picked:true,tourMin:'__proto__',lastClear:'toString',cleared:{normal:4,hard:bad}});
    assert.deepEqual({...next.cleared},{easy:1,normal:4,hard:3});
    assert.equal(next.id,'hard'); assert.equal(next.tourMin,'hard');
    assert.equal(next.lastClear,null);
    assert.equal(JSON.stringify(d.mode.state),before,'snapshot must not mutate the live race');
    d.mode.merge(next);
    assert.equal(d.mode.onTourCleared(),'hard');
    assert.equal(d.mode.state.cleared.hard,4);
    assert.equal(d.mode.onTourCleared(),'hard');
    assert.equal(d.mode.state.cleared.hard,4,'resuming the ending is not a second clear');
  });
}

for (const delta of [-1,0,1]) {
  test('difficulty schema: offline and retry respect remote tour delta '+delta, async () => {
    const local = new Map([['globerun_newgame_at','100'],['globerun_mode_v1','{"id":"hard","picked":true,"tourMin":"hard","cleared":{"normal":2,"hard":1}}']]);
    const store={offline:true,data:{newGameAt:100+delta,revision:1,mode:{
      id:'constructor',picked:true,tourMin:'__proto__',lastClear:'toString',cleared:{easy:3,normal:'garbage',hard:-2}
    }}};
    const d=device(store,local);
    await d.login();
    assert.equal(d.cloud.synced(),false);
    store.offline=false;
    assert.equal(await d.cloud.flush(),true);
    assert.deepEqual(store.data.mode.cleared,{easy:3,normal:2,hard:1});
    assert.equal(store.data.mode.tourMin,delta>0?null:'hard');
    assert.equal(store.data.mode.picked,delta<=0);
    assert.equal(store.data.mode.lastClear,null);
    const fresh=device(store,local); await fresh.login();
    assert.equal(fresh.mode.lastClear,null);
    assert.deepEqual({...fresh.mode.state.cleared},{easy:3,normal:2,hard:1});
    assert.ok(Number.isFinite(fresh.mode.seconds(70)));
  });
}
for (const kind of ['new game','new tour+']) {
  test('difficulty schema: '+kind+' recovers valid lifetime counts from two tabs', () => {
    const local=new Map(), a=device({},local), b=device({},local);
    a.mode.set('easy'); a.mode.onTourCleared();
    b.mode.set('hard');
    local.set('globerun_mode_v1','{"id":"easy","picked":true,"tourMin":"easy","lastClear":"easy","cleared":{"easy":1,"normal":"bad","hard":2}}');
    if (kind==='new game') b.run('resetProgressForNewGame()'); else b.startNewTourPlus();
    const fresh=device({},local);
    assert.deepEqual({...fresh.mode.state.cleared},{easy:1,normal:0,hard:2});
    assert.equal(fresh.mode.lastClear,null);
    assert.equal(fresh.mode.state.tourMin,null);
    assert.equal(fresh.mode.state.picked,false);
    fresh.mode.set('normal'); assert.equal(fresh.mode.onTourCleared(),'normal');
    assert.equal(fresh.mode.state.cleared.normal,1);
  });
}

test('difficulty schema: incrementing the largest valid clear count must stay finite across a reload', () => {
  const local=new Map([['globerun_mode_v1',JSON.stringify({id:'hard',picked:true,cleared:{hard:Number.MAX_SAFE_INTEGER}})]]);
  const d=device({},local);
  assert.equal(d.mode.onTourCleared(),'hard');
  assert.equal(device({},local).mode.state.cleared.hard,Number.MAX_SAFE_INTEGER);
  assert.equal(d.mode.onTourCleared(),'hard');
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
  d.run(section(boot, 'const RunClock =', 'function onBossBustedVictory()'));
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

// Sample the same trajectory at different frame rates using the live pickup logic.
function ringPass(points, dt = 0.05) {
  const app = { boostGauge: 0, timeLeft: 15, lang: 'en' };
  const rush = vm.runInNewContext(section(src('05i_special_stages'), 'const RingRush =', 'const BonusEscape =') + '\nRingRush', {
    app, performance, BonusRunner: { setHud() {} }
  });
  rush.goal = 30; rush.total = 40;
  rush.rings = [{ x: 0, z: 0, y: 3.25, nx: 0, nz: 1, side: null, spin: 0,
    mesh: { rotation: {}, position: {}, visible: false } }];
  rush._pickupFx = () => {};
  for (const [x, z, y = 0] of points) {
    Object.assign(app, {px:x, pz:z, py:y});
    rush.update(dt, true);
  }
  return [rush.got, app.boostGauge];
}

test('Ring Rush credits a crossing between frames at the same reach as a slow pass', () => {
  const smooth = ringPass([[3.5,-1.5], [3.5,-0.5], [3.5,0.5], [3.5,1.5]], 1 / 60);
  assert.deepEqual(smooth, [1, 3]);
  assert.deepEqual(ringPass([[3.5,-1.5], [3.5,1.5]]), smooth);
  assert.deepEqual(ringPass([[3.5,1.5], [3.5,-1.5], [3.5,1.5]]), smooth);
});

test('Ring Rush credits a close pass when the first departing frame is out of reach', () => {
  assert.deepEqual(ringPass([[-2,3.5], [-0.5,3.5], [2,3.5]]), [1, 3]);
});

test('Ring Rush keeps the horizontal and vertical limits and ignores approaches', () => {
  assert.deepEqual(ringPass([[3.8,-1.5], [3.8,1.5]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-1], [0,1]], 1 / 30), [1, 3]);
  assert.deepEqual(ringPass([[0,-1,6], [0,1,6]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-4], [0,-1]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-1], [0,10], [0,1]]), [0, 0]);
});

// Defer the real transition's world build to exercise taps, failures and cloud
// resets at the point where the renderer would be waiting for map data.
function transitionDevice(local) {
  const d = device({}, local);
  const flow = src('05g_flow_voice_tension'), transit = src('05f_live_atmosphere_and_transit');
  d.run(`
    const noop = () => {}, el = () => ({style:{}, classList:{add:noop,remove:noop,toggle:noop}});
    const nodes = {}, scene = {}, globeGroup = {}, cityWorldGroup = {}, playerRoot = {}, skyMesh = {};
    document.getElementById = id => nodes[id] ||= el();
    document.body = el();
    const SoundStudio = {playUiConfirmSweep:noop, playUiTick:noop, updateFrame:noop},
      StageFlow = {abort:noop}, WaterSplashFX = {clear:noop}, AutoAdvance = {cancel:noop},
      FeelFX = {resetForStage:noop}, TUTORIAL_CITY = {isTutorial:true},
      I18N = {ko:{}}, latLonToSphereVec3 = () => ({angleTo:()=>0}), earthSphereMesh = {add:noop},
      playerWaterWakeGroup = null, sunOrbMesh = null, sunHaloSprite = null, weatherPointsMesh = null,
      THREE = {Color:class {}}, SfxBank = {loop:()=>({set:noop})};
    RenderFX.clearEnvironment = noop;
    TourStory.onFlight = () => true;
    TourStory.playNext = () => app.lines++;
    app.lines = app.builds = 0;
    app.mode = 'globe'; app.activeCity = GLOBE_CITIES[0]; app.runTour = currentTourId();
    function focusGlobeOnCity(city) { app.activeCity = city; }
    function buildCityOpenWorld(city) {
      app.builds++;
      return new Promise((ok, fail) => { app.ready = ok; app.fail = fail; });
    }
    const TrainingRun = {abort:noop, ${section(flow, 'async start() {', '// Called by StageFlow.startCity')}};
    ${section(src('05i_special_stages'), 'const BonusRunner =', 'const RingRush =')}
    ${section(boot, 'let cityLoadRun = null;', 'function enterBossIntroCutscene')}
    ${transit.slice(transit.indexOf('const StageTransit ='))}
    StageTransit.plane = {}; StageTransit._card = noop;
    function fly() { StageTransit.begin(GLOBE_CITIES[0], GLOBE_CITIES[1]); }
  `);
  return d;
}

function syncedLobby(local) {
  const d = transitionDevice(local);
  d.run(`
    ${section(boot, 'function isCityDone(', 'function focusGlobeOnCity(')}
    Object.assign(TrainingRun, { ${section(src('05g_flow_voice_tension'), 'async launchFromLobby() {', 'async start() {')} });
    nodes.lobbyDriveBtn = el();
    nodes.lobbyDriveBtn.classList.toggle = (name, hidden) => { app.driveHidden = hidden; };
    GameMode.state.picked = true;
    Story.merge({opening: 1});
  `);
  return d;
}

async function startSelectedCity(d) {
  const load = d.run('TrainingRun.launchFromLobby()');
  d.app.ready();
  await load;
  assert.equal(d.app.mode, 'diving');
  return d.app.activeCity.id;
}

test('a cloud tour reset cannot launch the previous tour’s final from the globe', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.done[BONUS_CITY.id] = true; app.activeCity = pendingSpecialCity()');
  assert.equal(d.app.activeCity.id, 'final-city');
  d.cloud._merge({newGameAt: 123, cleared: {'city-0': true}, story: {opening: 1},
    mode: {picked: true, id: 'normal'}});
  assert.equal(await startSelectedCity(d), 'city-1');
});

test('a cloud escape win releases the pending Titan destination', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 11; i++) d.win('city-' + i, 1);
  d.run('app.activeCity = pendingSpecialCity()');
  assert.equal(d.app.activeCity.id, 'escape-city');
  d.cloud._merge({special: {done: {'escape-city': true}}});
  assert.equal(await startSelectedCity(d), 'city-11');
});

test('DRIVE follows cloud unlocks and resets without reselecting a regular city', () => {
  const d = syncedLobby();
  d.run('syncDriveBtn()');
  assert.equal(d.app.driveHidden, true);
  d.cloud._merge({cleared: {'city-0': true}});
  assert.equal(d.app.driveHidden, false);
  d.cloud._merge({newGameAt: 123});
  assert.equal(d.app.driveHidden, true);
});

test('sync preserves an explicit city replay while the final waits', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.done[BONUS_CITY.id] = true; app._replayPick = app.activeCity.id');
  d.cloud._merge({stars: {'city-0': 2}});
  assert.equal(await startSelectedCity(d), 'city-0');
});

test('the mandatory escape still takes precedence over a replay after sync', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 10; i++) d.win('city-' + i, 1);
  d.run('app._replayPick = app.activeCity.id');
  d.cloud._merge({cleared: {'city-10': true}});
  assert.equal(d.app.activeCity.id, 'escape-city');
  assert.equal(await startSelectedCity(d), 'escape-city');
});

test('a completed final stays available for replay after syncing the same tour', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.finalBeaten = true; app.activeCity = FINAL_CITY');
  d.cloud._merge({special: {finalBeaten: true}});
  assert.equal(await startSelectedCity(d), 'final-city');
});

// Local storage and cloud progress use the same routing rules even when a
// player leaves a second lobby open while beating cities or bonus stages.
function progressLobby(local) {
  const d = syncedLobby(local);
  d.run(section(boot, 'function isRandomTourLocked()', 'function syncRandomTourLockUI'));
  const advance = section(src('05g_flow_voice_tension'), 'const AutoAdvance = {', 'const TitleIntro = {');
  d.run('Object.assign(AutoAdvance, ' + advance.slice(advance.indexOf('{'), advance.indexOf('\n    };') + 6) + ');');
  d.run('StageTransit.begin = (_, city) => { app.launched = city.id; };');
  return d;
}

function saveConquests(d, n, stages) {
  for (let i = 0; i < n; i++) d.win('city-' + i, 2);
  d.run('savePbRecords()');
  for (const stage of stages) d.run('SpecialStages.state.done[' + stage + '.id] = true; SpecialStages.save()');
}

for (const [n, done, expected] of [
  [3, [], 'RING_CITY'],
  [3, ['RING_CITY'], 'regular'],
  [7, ['RING_CITY'], 'GP_CITY'],
  [7, ['RING_CITY','GP_CITY'], 'regular'],
  [11, ['RING_CITY','GP_CITY'], 'BONUS_CITY'],
  [15, ['RING_CITY','GP_CITY','BONUS_CITY'], 'FINAL_CITY'],
]) {
  test('result destination refreshes same-tour storage at ' + n + ' clears with ' + done.join(', '), () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(a, n, done);
    const next = b.run('nextStopAfterWin()');
    if (expected === 'regular') assert.ok(next.id.startsWith('city-') && Number(next.id.slice(5)) >= n);
    else assert.equal(next.id, b.run(expected + '.id'));
  });
}

for (const [n, completed, expected] of [[3,'RING_CITY','city-3'],[7,'GP_CITY','city-7']]) {
  test('an already completed bonus is not flown to again after another tab wins at ' + n, () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(b, n, n === 7 ? ['RING_CITY'] : []);
    b.run('app.mode="stageClear"; app.lastRunWon=true; app.lockedNextCityId="' + expected + '"; AutoAdvance.target=' + completed);
    a.run('SpecialStages.state.done[' + completed + '.id]=true; SpecialStages.save()');
    b.run('AutoAdvance.go()');
    assert.equal(b.app.launched, expected);
  });
}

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

test('the new city drive is permitted after another tab frees the selected city', async () => {
  const local = new Map(), a = progressLobby(local), b = progressLobby(local);
  saveConquests(a, 1, []);
  const load = b.run('startCityDrive()');
  assert.equal(b.app.builds, 1);
  b.app.ready(); await load;
  assert.equal(b.app.cityDriveNext, 'city-0');
});

for (const via of ['local', 'cloud']) {
  test('a pending automatic flight revalidates the mandatory stage after ' + via + ' sync', () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(b, 10, ['RING_CITY','GP_CITY']);
    b.run('app.mode="stageClear"; app.lastRunWon=true; AutoAdvance.target=GLOBE_CITIES[10]');
    if (via === 'local') saveConquests(a, 11, ['RING_CITY','GP_CITY']);
    else b.cloud._merge({cleared:{'city-10':true}});
    b.run('AutoAdvance.go()');
    assert.equal(b.app.launched, 'escape-city');
  });
}

for (const via of ['local','cloud']) {
  test('an automatic flight queued before a ' + via + ' reset leaves the old stage result', () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    b.run('app.mode="stageClear"; app.lastRunWon=true; AutoAdvance.target=GLOBE_CITIES[1]');
    if (via === 'local') a.run('resetProgressForNewGame()');
    else b.cloud._merge({newGameAt:123});
    b.run('AutoAdvance.go()');
    assert.ok(!b.app.launched);
    assert.equal(b.app.mode, 'globe');
    assert.equal(b.run('AutoAdvance.target'), null);
  });
}

test('a normal same-tour automatic flight preserves its still-valid locked destination', () => {
  const d = progressLobby(new Map());
  d.run('app.mode="stageClear"; app.lastRunWon=true; app.lockedNextCityId="city-1"; AutoAdvance.target=GLOBE_CITIES[1]; AutoAdvance.go()');
  assert.equal(d.app.launched, 'city-1');
});

test('a second tab cannot start another unsavable run after a different tab resets the tour', async () => {
  const local = new Map(), a = progressLobby(local), b = progressLobby(local);
  a.run('resetProgressForNewGame()');
  const load = b.run('TrainingRun.launchFromLobby()');
  if (b.app.ready) b.app.ready();
  await load;
  assert.equal(b.app.builds, 0);
  assert.equal(b.app.mode, 'globe');
});

test('training cannot replace a city while START loads its map', async () => {
  const d = transitionDevice();
  const load = d.run('launchDiveIntoCity()'), practice = d.run('TrainingRun.start()');
  d.app.ready(); await Promise.all([load, practice]);
  assert.equal(d.app.activeCity.id, 'city-0');
  assert.equal(d.app.builds, 1);
  assert.equal(d.app.mode, 'diving');
  assert.equal(d.run('nodes.lobbyTrainingBtn.disabled'), false);
});

test('a new tour during a city build cancels the dive and its story', async () => {
  const d = transitionDevice(), load = d.run('launchDiveIntoCity()');
  d.cloud._merge({newGameAt:123});
  await new Promise(resolve => setTimeout(resolve, 5));
  d.app.ready(); await load;
  assert.equal(d.app.mode, 'globe'); assert.equal(d.app.lines, 0);
  assert.equal(d.app.cityLoading, false); assert.equal(d.app.leftRun, 1);
});

test('a delayed cloud notification leaves a freshly launched run alone', async () => {
  const d = transitionDevice();
  d.cloud._merge({newGameAt:123});
  const load = d.run('launchDiveIntoCity()');
  d.app.ready(); await load;
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(d.app.mode, 'diving');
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

for (const retry of [false, true]) {
  test('a new tour cancels a flight even with retry queued = ' + retry, async () => {
    const d = transitionDevice(); d.run('fly()');
    if (retry) d.run("StageTransit.requestAbort('retry')");
    d.cloud.newGameAt = 123; d.run('abandonStaleRun()');
    d.app.ready(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(d.app.builds, 1); assert.equal(d.app.mode, 'globe');
    assert.equal(d.run('StageTransit.active'), false);
  });
}

// Manual exits must retire the flight's run just like a cloud-tour reset.
for (const target of ['globe', 'retry']) {
  for (const late of ['resolve', 'reject']) {
    test('flight '+target+' releases pending destination before late '+late, async () => {
      const d=transitionDevice(); d.run('fly()');
      const oldResolve=d.app.ready, oldReject=d.app.fail;
      const oldBuild=d.run('StageTransit.buildPromise');
      const abort=d.run("StageTransit.requestAbort('"+target+"')");
      await new Promise(r=>setImmediate(r));
      assert.equal(d.run('StageTransit.active'),false,'flight must not wait for network');
      assert.equal(d.app.builds,target==='retry'?2:1);
      const next=target==='globe'?d.run('launchDiveIntoCity()'):abort;
      const newResolve=d.app.ready;
      assert.notEqual(newResolve,oldResolve);
      if(late==='resolve') oldResolve(); else oldReject(Error('old network failed'));
      await oldBuild;
      await new Promise(r=>setImmediate(r));
      assert.equal(d.app.cityLoading,true,'old completion must not unlock new build');
      assert.equal(d.run('StageTransit.built'),false);
      assert.equal(d.app.lines,0);
      newResolve(); await next; await abort;
      assert.equal(d.app.mode,'diving');
      assert.equal(d.app.builds,2);
      assert.equal(d.app.lines,1);
    });
  }
}

test('an old tab cannot grant bonus rewards after a local tour reset', () => {
  const local = new Map(), a = device({}, local), b = transitionDevice(local);
  a.run('resetProgressForNewGame()');
  b.run("app.mode = 'driving'; BonusRunner.active = {result(){throw Error('rewarded an old tab')}}; BonusRunner._hud = () => {}; BonusRunner.finish(true)");
  assert.equal(b.app.mode, 'globe');
  assert.deepEqual({...b.app.cityStars}, {});
});

test('a city load resolving after another tab starts a new tour returns to the globe', async () => {
  const local = new Map(), a = device({}, local), b = transitionDevice(local);
  const load = b.run('launchDiveIntoCity()');
  a.run('resetProgressForNewGame()');
  b.app.ready(); await load;
  assert.equal(b.app.builds, 1);
  assert.equal(b.app.mode, 'globe');
  assert.equal(b.app.leftRun, 1);
});

test('an outdated bonus finish cannot grant stars before cloud cleanup', () => {
  const d = transitionDevice();
  d.cloud.newGameAt = 123;
  d.run("app.mode = 'driving'; BonusRunner.active = {result(){throw Error('rewarded stale run')}}; BonusRunner._hud = () => {}; BonusRunner.finish(true)");
  assert.equal(d.app.mode, 'globe'); assert.deepEqual({...d.app.cityStars}, {});
});

function backDevice() {
  const d = device({});
  d.run(`
    const handlers = {}, SoundStudio = {unlock(){}, playUiTick(){}};
    const App = {addListener(name, fn) { handlers[name] = fn; }};
    window.addEventListener = document.addEventListener = (name, fn) => handlers[name] = fn;
    const nodes = {};
    document.getElementById = id => nodes[id];
    document.createElement = () => {
      const classes = new Set(), children = {};
      return {
        classList: {contains:k => classes.has(k), add:k => classes.add(k), remove:k => classes.delete(k)},
        querySelector(sel) { return children[sel] ||= document.createElement(); },
        addEventListener(name, fn) { this[name] = fn; },
        remove() { delete nodes[this.id]; },
        focus() { document.activeElement = this; }
      };
    };
    document.body = {appendChild(el) { nodes[el.id] = el; }};
    nodes.optionsModal = document.createElement();
    app.mode = 'globe'; app.erased = false; app.exits = 0;
    performance = {now: () => 800};
    function exitGame() { app.exits++; }
    ${section(boot, '// Yes/no card', 'function showResultPoster')}
    ${section(boot, "window.addEventListener('blur'", 'function bindTouch')}
    ${section(boot, "App.addListener('backButton'", "App.addListener('appStateChange'")}
    function ask() { askConfirm({}, () => { app.erased = true; }); }
  `);
  return d;
}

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

function pendingReset() {
  const d = backDevice();
  d.run(`
    const timers = [];
    setTimeout = (fn, ms) => timers.push(ms);
    nodes.optNewGameBtn = document.createElement();
    { ${section(boot, "const ng = document.getElementById('optNewGameBtn');", "{ const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener")}
    nodes.optNewGameBtn.click();
    const accept = nodes.confirmCard.querySelector('[data-c-yes]').click;
  `);
  return d;
}

test('an open reset prompt cannot erase a newer tour received from the cloud', () => {
  const d = pendingReset();
  d.run("CloudSave._merge({newGameAt: 200, stars: {tokyo: 3}, cleared: {tokyo: true}}); accept()");
  assert.equal(d.cloud.newGameAt, 200);
  assert.equal(d.app.cityStars.tokyo, 3);
  assert.equal(d.app.clearedRegions.tokyo, true);
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('a pending reset in an old tab cannot erase a newer local tour', () => {
  const d = pendingReset();
  d.run(`
    localStorage.setItem('globerun_newgame_at', '300');
    localStorage.setItem('globerun_stars_v1', '{"seoul":2}');
    accept();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_newgame_at')"), '300');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"seoul":2}');
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('a current reset prompt still starts one new tour and keeps best times', () => {
  const d = pendingReset();
  d.run('app.records.seoul = 30; app.cityStars.seoul = 2; accept(); accept()');
  assert.ok(d.cloud.newGameAt > 0);
  assert.equal(d.app.cityStars.seoul, undefined);
  assert.equal(d.app.records.seoul, 30);
  assert.equal(d.run('timers.filter(ms => ms === 1200).length'), 1);
});

// NEW TOUR+ lives in the options (the ending card has no choices): the same yes card as NEW GAME.
function pendingTourPlus() {
  const d = backDevice();
  d.run(`
    const timers = [];
    setTimeout = (fn, ms) => timers.push(ms);
    nodes.optNewGameBtn = document.createElement(); nodes.optTourPlusBtn = document.createElement();
    { ${section(boot, "const ng = document.getElementById('optNewGameBtn');", "{ const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener")}
    SpecialStages.state.endingSeen = true;
    nodes.optTourPlusBtn.click();
    const accept = nodes.confirmCard.querySelector('[data-c-yes]').click;
  `);
  return d;
}

test('a newer tour in another tab invalidates a pending NEW TOUR+ confirmation', () => {
  const d = pendingTourPlus();
  d.run(`
    localStorage.setItem('globerun_newgame_at', '300');
    localStorage.setItem('globerun_stars_v1', '{"seoul":2}');
    accept();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_newgame_at')"), '300');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"seoul":2}');
  assert.equal(d.run("localStorage.getItem('globerun_tourplus')"), undefined);
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('NEW TOUR+ in the options is offered only on the globe once the ending was seen', () => {
  const owner = section(boot, 'function canStartNewTourPlus()', 'function startNewTourPlus()');
  const open = section(boot, 'function openOptionsModal()', '// Yes/no card');
  const sync = section(boot, 'function syncWorldTourProgressUI()', '// Best times are kept');
  const action = section(boot, "const tp = document.getElementById('optTourPlusBtn');", "{ const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener");
  assert.match(owner, /app\.mode === 'globe' && !CloudSave\.staleTab\(\)/);
  assert.match(owner, /SpecialStages\.snapshot\(\)\.endingSeen === true/);
  assert.match(owner, /classList\.toggle\('hidden', !canStartNewTourPlus\(\)\)/);
  assert.match(open, /syncNewTourPlusOption\(\)/);
  assert.match(sync, /syncNewTourPlusOption\(\)/);
  assert.match(action, /if \(!canStartNewTourPlus\(\)\) return/);
  assert.match(action, /if \(requestedTour !== currentTourId\(\) \|\| !canStartNewTourPlus\(\)\) return/);
});

function endingDevice() {
  const d = backDevice();
  d.run(`
    // The thaw goes straight on unless a test holds it (app.holdThaw) to interrupt it there.
    const AutoAdvance = {cancel(){}}, ThawCine = {play(fn){ app.finishThaw = fn; if (!app.holdThaw) fn(); }}, EndingTour = {play(fn){ app.finishTour = fn; }},
      JourneyRecap = {play(fn){ app.finishRecap = fn; }}, HQVoice = {say(){}};
    const pending = new Map(), location = {reload() { app.reloaded = true; }};
    setTimeout = (fn, ms) => { pending.set(fn, ms); return fn; };
    clearTimeout = fn => pending.delete(fn);
    const requestAnimationFrame = fn => fn(), cancelAnimationFrame = () => {}, clearInterval = () => {};
    SoundStudio.switchBgmMode = SoundStudio.playMissionCompleteTrill = SoundStudio.playFemalePraise = () => {};
    for (const id of ['grandEndingCreditsModal','highlightReplayOverlay','stageFinishModal','drivingHud','globeLobbyUI','creditsRollContainer']) {
      nodes[id] = document.createElement();
      nodes[id].removeEventListener = name => { delete nodes[id][name]; };
    }
    window.__qaSkipPick = true;
    SpecialStages.state.finalBeaten = true;
    GameMode.endingLine = () => '';
    ${section(boot, 'function playFullEnding()', '// Bridge knockout')}
  `);
  return d;
}

test('leaving the ending card removes the overlay and cancels its automatic reload', () => {
  const d = endingDevice();
  d.run('openGrandEndingCreditsModal(); showEndingThanks()');
  assert.ok(d.run('Array.from(pending.values()).includes(9500)'));
  d.run("handlers.keydown({code:'Escape'})");
  assert.equal(d.app.mode, 'globe');
  assert.equal(d.run("!!nodes.endingThanks?.classList.contains('on')"), false);
  assert.equal(d.run('Array.from(pending.values()).includes(9500)'), false);
});

test('ending recap cannot mark the next tour as already watched', () => {
  const d = endingDevice();
  d.run('playFullEnding(); app.finishTour(); CloudSave._merge({newGameAt:123}); app.finishRecap()');
  assert.equal(d.app.mode, 'globe');
  assert.ok(!d.special.state.endingSeen);
});

// The ending has one owner (Ending). A newer tour, or any run boundary, at any point of the ending
// ends the whole of it: no old continuation, credits, thank-you card or automatic reload survives,
// and nothing of the old ending can act on the new tour.
for (const at of ['thaw', 'tour', 'recap', 'credits', 'thanks']) {
  for (const by of ['newer tour', 'run boundary']) {
    test(`a ${by} during the ending ${at} ends the whole ending`, () => {
      const d = endingDevice();
      if (at === 'thaw') d.run('app.holdThaw = true');
      d.run("nodes.grandEndingCreditsModal.classList.add('hidden'); playFullEnding()");   // hidden until the credits, as on the page
      if (at === 'thaw') assert.equal(d.app.finishTour, undefined, 'the trip is revisited only after the thaw');
      if (at !== 'tour' && at !== 'thaw') d.run('app.finishTour()');
      if (at === 'credits' || at === 'thanks') d.run('app.finishRecap()');
      if (at === 'thanks') d.run('showEndingThanks()');
      assert.equal(d.run('Ending.current()'), true);
      // (this harness's returnToEarthGlobe is a stub; the real one starts with TourScope.newRun)
      d.run(by === 'newer tour' ? 'CloudSave._merge({newGameAt:123}); abandonStaleRun()' : 'TourScope.newRun(); returnToEarthGlobe()');
      assert.equal(d.app.mode, 'globe');
      assert.equal(d.run('Ending.active'), false);
      // Old continuations and the card do nothing any more.
      d.run('const thaw = app.finishThaw, tour = app.finishTour, recap = app.finishRecap; app.finishThaw = app.finishTour = app.finishRecap = null; thaw && thaw(); tour && tour(); recap && recap(); showEndingThanks()');
      assert.equal(d.app.mode, 'globe');
      assert.ok(d.run("nodes.grandEndingCreditsModal.classList.contains('hidden')"));
      assert.equal(d.run('Array.from(pending.values()).includes(9500)'), false);
      assert.equal(d.run('!!nodes.endingThanks'), false);
      if (at === 'thaw' || at === 'tour' || at === 'recap') assert.ok(!d.special.state.endingSeen);
      if (at === 'thaw') assert.equal(d.app.finishTour, null, 'a stale thaw does not start the tour');
    });
  }
}

// Structure: one session owns the ending, and nothing else decides whether an ending is current.
test('the ending has one owner', () => {
  assert.doesNotMatch(fs.readdirSync(path.resolve(__dirname, '../../src')).filter(f => f.endsWith('.js')).map(f => src(f.slice(0, -3))).join('\n'), /endingTourId/);
  const stale = section(boot, 'function abandonStaleRun()', 'function returnFromOldTour()');
  assert.match(stale, /Ending\.stale\(\)\) \{ Ending\.abandon\(\); return true; \}/);
  assert.doesNotMatch(stale, /'ending(Story|Tour|Recap|Credits)'/, 'abandonStaleRun has no per-phase ending branches');
  const full = section(boot, 'function playFullEnding()', 'function openGrandEndingCreditsModal()');
  assert.match(full, /const step = Ending\.begin\(\);/);
  for (const phase of ['openGrandEndingCreditsModal()', 'ThawCine.play(', 'EndingTour.play(', 'JourneyRecap.play(']) {
    const i = full.indexOf(phase);
    assert.ok(i > 0 && /step\(\(\) => [^\n]*$/.test(full.slice(full.lastIndexOf('\n', full.lastIndexOf('step(', i)), i).split('\n').pop() + '') || full.slice(full.lastIndexOf('step(', i) - 40, i).includes('step('), `${phase} is entered through the session's step`);
  }
  const credits = section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {');
  assert.doesNotMatch(credits, /currentTourId\(\)/, 'the credits ask Ending.current(), not the tour id');
  // Ending timers are the ending's run: its own return to the title included, the ending schedules no page work.
  assert.equal((credits.match(/, 'page'\)/g) || []).length, 0);
  assert.match(section(boot, 'const RUN_RELEASES = [', '];'), /\['Ending', /);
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

test('a stale tab cannot read a different tour’s scenes into its upload', () => {
  const local = new Map(), old = device({}, local), fresh = device({}, local);
  fresh.run("resetProgressForNewGame(); Story._mark('opening')");
  assert.equal(old.cloud._payload().story.opening, undefined);
});

test('a reset during a story cancels the old continuation and seen flag', () => {
  const d = device({});
  d.run("Story.active = true; Story.scene = 'opening'; Story.done = () => { app.launched = true; }; CloudSave._merge({newGameAt:123}); Story.end()");
  assert.ok(!d.app.launched);
  assert.equal(d.run("Story.seen('opening')"), false);
});

test('a same-tour flight retry waits for the destination and reloads the origin once', async () => {
  const d = transitionDevice(); d.run('fly()');
  const retry = d.run("StageTransit.requestAbort('retry')");
  assert.equal(d.app.builds, 1);
  d.app.ready(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(d.app.builds, 2); assert.equal(d.app.activeCity.id, 'city-0');
  d.app.ready(); await retry;
  assert.equal(d.app.mode, 'diving'); assert.equal(d.run('StageFlow.quickRetry'), true);
});

test('a cloud reset also exits time-up and respawn transitions', () => {
  for (const mode of ['timeUp', 'respawning']) {
    const d = transitionDevice(); d.app.mode = mode;
    d.cloud.newGameAt = 123; d.run('abandonStaleRun()');
    assert.equal(d.app.mode, 'globe');
  }
});

function pendingLoss(handler) {
  const d = transitionDevice();
  d.run(`
    const BonusEscape = {}, ResultBrief = {show: noop}, getCityDisplayName = () => 'City';
    const RetryCushion = {lost() { app.retries++; }};
    function showResultPoster() { app.posters++; }
    const TimeUpFX = {start(done) { app.mode = 'timeUp'; this.done = done; }};
    ${section(boot, 'function onHeartsZeroFinishRun()', '// Damage that builds up')}
    ${section(boot, 'function onTimeUpFinishRun()', 'function placePlayerOnStartingStreet()')}
    app.mode = 'driving'; app.retries = app.posters = 0;
    ${handler}();
  `);
  assert.equal(d.app.mode, 'timeUp');
  return d;
}

for (const handler of ['onTimeUpFinishRun', 'onHeartsZeroFinishRun']) {
  test(handler + ' cannot charge a new cloud tour for an old loss', () => {
    const d = pendingLoss(handler);
    d.cloud._merge({newGameAt: 123, journey: {losses: {'city-0': 2}}});
    // The animation frame can run before the deferred abandonStaleRun callback.
    d.run('TimeUpFX.done()');
    assert.equal(d.run("Journey.load().losses['city-0']"), 2);
    assert.equal(d.app.retries, 0);
    assert.equal(d.app.posters, 0);
    assert.equal(d.app.mode, 'globe');
  });

  test(handler + ' still counts a loss after a same-tour sync', () => {
    const d = pendingLoss(handler);
    d.cloud._merge({newGameAt: d.app.runTour});
    d.run('TimeUpFX.done()');
    assert.equal(d.run("Journey.load().losses['city-0']"), 1);
    assert.equal(d.app.retries, 1);
    assert.equal(d.app.posters, 1);
    assert.equal(d.app.mode, 'stageClear');
  });
}

test('a fresh confirmation still accepts an explicit yes', () => {
  const d = backDevice();
  d.run("ask(); handlers.backButton(); ask(); nodes.confirmCard.querySelector('[data-c-yes]').click()");
  assert.ok(d.app.erased);
  assert.equal(d.run("nodes.confirmCard.classList.contains('hidden')"), true);
});

test('same-tour credits record the ending and Android Back leaves no reload timer', () => {
  const d = endingDevice();
  d.run('playFullEnding(); app.finishTour(); app.finishRecap()');
  assert.equal(d.app.mode, 'endingCredits'); assert.equal(d.special.state.endingSeen, true);
  d.run('(nodes.creditsRollContainer.onanimationend || nodes.creditsRollContainer.animationend)(); handlers.backButton()');
  assert.equal(d.app.mode, 'globe');
  assert.equal(d.run('Array.from(pending.values()).includes(45000)'), false);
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

function skipTraining(d) {
  d.run(`
    const StageFlow = {}, CoachTutorial = {KEY: 'globerun_coach_v1'};
    document.body = {classList: {remove() {}}};
    document.getElementById = id => id === 'tpSideArrow' ? {} : null;
    ${section(src('05g_flow_voice_tension'), 'const TrainingRun =', '// Shrink the result poster')}
    app.activeCity = {isTutorial: true};
    TrainingRun.active = true;
    TrainingRun.skip();
  `);
  assert.equal(d.app.mode, 'globe');
  assert.equal(d.run('TrainingRun.done()'), true);
}

test('skipping training then signing out syncs the skip to another device', async () => {
  const store = {}, a = device(store);
  await a.login();
  assert.equal(store.data.training, false);
  skipTraining(a);
  await a.cloud.signOut();
  assert.ok(a.signedOut);
  const local = new Map();
  await device(store, local).login();
  assert.equal(local.get('globerun_training_v1'), '1');
  assert.equal(local.get('globerun_coach_v1'), '1');
});

test('a skip during a pending city save is not lost when that write completes', async () => {
  const store = {}, a = device(store);
  await a.login();
  a.win('seoul', 2);
  store.beforeCommit = () => {
    delete store.beforeCommit;
    skipTraining(a);
  };
  assert.equal(await a.cloud.flush(), true);
  assert.deepEqual(store.data.stars, {seoul: 2});
  assert.equal(store.data.training, true);
});

test('skipping already synced training does not require a network connection to sign out', async () => {
  const store = {}, a = device(store, new Map([['globerun_training_v1', '1']]));
  await a.login();
  store.offline = true;
  skipTraining(a);
  await a.cloud.signOut();
  assert.ok(a.signedOut);
});

test('a newer local tour keeps training from an older cloud tour without restoring cities', async () => {
  const store = {}, a = device(store), b = device(store);
  a.run("localStorage.setItem('globerun_training_v1', '1')");
  a.win('seoul', 3);
  await a.login();
  b.run('resetProgressForNewGame()');
  await b.login();
  assert.equal(store.data.training, true);
  assert.equal(b.run("localStorage.getItem('globerun_coach_v1')"), '1');
  assert.deepEqual({...store.data.cleared}, {});
});

test('saving in an older tab cannot overwrite the new tour city cache', () => {
  const d = device({});
  d.win('seoul', 3);
  d.run(`
    localStorage.setItem('globerun_newgame_at', '1000');
    localStorage.setItem('globerun_cleared_v7', '{"tokyo":true}');
    localStorage.setItem('globerun_stars_v1', '{"tokyo":2}');
    localStorage.setItem('globerun_locked_next_v8', 'rome');
    app.lockedNextCityId = 'paris';
    savePbRecords();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_cleared_v7')"), '{"tokyo":true}');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"tokyo":2}');
  assert.equal(d.run("localStorage.getItem('globerun_locked_next_v8')"), 'rome');
});

// Two tabs share localStorage but retain separate in-memory tours.
for (const [name, save] of [
  ['Parts', 'Parts.state.engine = 2; Parts.save()'],
  ['GameMode', 'GameMode.state.tourMin = "hard"; GameMode.save()'],
  ['Journey', 'Journey.lost("seoul")'],
  ['SpecialStages', 'SpecialStages.grant("hearts", 1)'],
  ['Story', 'Story._mark("ending")']
]) {
  test('old tab cannot overwrite ' + name + ' after a new tour', () => {
    const local = new Map(), old = device({}, local), fresh = device({}, local);
    fresh.run('resetProgressForNewGame()');
    const key = fresh.run(name + '.KEY');
    fresh.run('Parts.save(); GameMode.save(); Journey.save(); SpecialStages.save(); Story._mark("opening")');
    const saved = local.get(key);
    assert.ok(saved);
    old.run(save);
    assert.equal(local.get(key), saved);
  });
}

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

test('signing in from a second tab preserves the local final win and watched ending', async () => {
  const local = new Map(), store = {data:{special:{finalBeaten:true, endingSeen:false}}};
  const a = device(store, local), b = device(store, local);
  for (let i = 0; i < 15; i++) b.win('city-' + i, 2);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = true; SpecialStages.save()');
  await b.login();
  const fresh = device({}, local);
  for (const sp of [fresh.special.state, store.data.special]) {
    assert.equal(sp.finalBeaten, true);
    assert.equal(sp.endingSeen, true);
  }
});

test('first upload from another tab includes the pending ending without marking it watched', async () => {
  const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
  for (let i = 0; i < 15; i++) b.win('city-' + i, 2);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = false; SpecialStages.save()');
  assert.equal(b.cloud._payload().special.finalBeaten, true);
  assert.equal(b.special.state.finalBeaten, false, 'taking a transaction snapshot must not change the game');
  await b.login();
  assert.equal(store.data.special.finalBeaten, true);
  assert.equal(store.data.special.endingSeen, false);
});

test('adopting a new cloud tour does not import the previous tour’s bonus perks or ending', () => {
  const local = new Map(), a = device({}, local);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = true; SpecialStages.grant("hearts", 1)');
  a.cloud._merge({newGameAt:123, special:{perks:{power:0.2}}});
  const fresh = device({}, local);
  assert.equal(fresh.special.state.finalBeaten, false);
  assert.equal(fresh.special.state.endingSeen, undefined);
  assert.deepEqual({...fresh.special.perks()}, {hearts:0, power:0.2});
});

// SpecialStages owns the once-per-tour progress and earned perk schema.
for (const [label,done] of [['null',null],['array',[true]],['string','bad'],['number',9]]) {
  test('special schema: '+label+' completion map cannot block the mandatory escape', () => {
    const local=new Map([['globerun_special_v1',JSON.stringify({done,perks:{hearts:1}})]]);
    const d=device({},local);
    for (let i=0;i<11;i++) d.win('city-'+i,2);
    assert.equal(d.run('SpecialStages.mandatory().id'),'escape-city');
    assert.deepEqual({...d.special.state.done},{});
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0});
    d.run('SpecialStages.state.done[BONUS_CITY.id]=true; SpecialStages.grant("power",0.2)');
    const fresh=device({},local);
    assert.equal(fresh.special.state.done['escape-city'],true);
    assert.deepEqual({...fresh.special.perks()},{hearts:1,power:0.2});
  });
}
for (const [label,bad] of [
  ['string','false'],['object',{}],['array',[1]],['negative',-1],['over-limit',9],['fraction',1.5],['boolean',true],['null',null]
]) {
  test('special schema: malformed '+label+' perk cannot erase earned rewards or change gameplay', () => {
    const local = new Map([['globerun_special_v1',JSON.stringify({
      done:{'bonus-rings':true},perks:{hearts:'1',power:bad},finalBeaten:false
    })]]);
    const d=device({},local);
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0});
    const before=JSON.stringify(d.special.state);
    local.set('globerun_special_v1',JSON.stringify({done:{'bonus-grandprix':true,'escape-city':'false'},perks:{hearts:bad,power:0.2},finalBeaten:'false',endingSeen:'false'}));
    const next=d.special.snapshot({done:{'bonus-rings':false,'retired':true},perks:{hearts:bad,power:bad},finalBeaten:'false'});
    assert.deepEqual({...next.perks},{hearts:1,power:0.2});
    assert.deepEqual({...next.done},{'bonus-rings':true,'bonus-grandprix':true});
    assert.equal(next.finalBeaten,false);
    assert.equal(next.endingSeen,undefined);
    assert.equal(JSON.stringify(d.special.state),before);
    d.cloud._merge({special:next});
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0.2});
    assert.equal(d.special.state.done['escape-city'],undefined);
  });
}
for (const delta of [-1,0,1]) {
  test('special schema: retry and reload preserve valid bonus state at remote tour delta '+delta, async () => {
    const local=new Map([['globerun_newgame_at','100'],['globerun_special_v1','{"done":{"bonus-rings":true},"perks":{"hearts":1},"finalBeaten":false}']]);
    const store={offline:true,data:{newGameAt:100+delta,revision:1,special:{
      done:{'bonus-grandprix':true,'escape-city':'false'},finalBeaten:'false',endingSeen:'false',perks:{hearts:'bad',power:'0.2'}
    }}};
    const d=device(store,local); await d.login();
    assert.equal(d.cloud.synced(),false);
    store.offline=false; assert.equal(await d.cloud.flush(),true);
    const expected=delta<0?{hearts:1,power:0}:delta===0?{hearts:1,power:0.2}:{hearts:0,power:0.2};
    assert.deepEqual(store.data.special.perks,expected);
    assert.equal(store.data.special.finalBeaten,false);
    assert.equal(store.data.special.endingSeen,undefined);
    assert.equal(store.data.special.done['escape-city'],undefined);
    assert.equal(store.data.special.done['bonus-grandprix'],delta>=0?true:undefined);
    assert.equal(store.data.special.done['bonus-rings'],delta<=0?true:undefined);
    const fresh=device(store,local); await fresh.login();
    assert.deepEqual({...fresh.special.perks()},expected);
  });
}
for (const kind of ['new game','new tour+']) {
  test('special schema: '+kind+' does not import old tab perks, even when a stored flag is malformed', () => {
    const local=new Map(), a=device({},local), b=device({},local);
    a.run('SpecialStages.state.done[RING_CITY.id]=true; SpecialStages.grant("hearts",1)');
    local.set('globerun_special_v1','{"done":{"escape-city":"false"},"finalBeaten":"false","endingSeen":"false","perks":{"hearts":1,"power":"bad"}}');
    if(kind==='new game') b.run('resetProgressForNewGame()'); else b.startNewTourPlus();
    a.run('SpecialStages.save()');
    const fresh=device({},local);
    assert.deepEqual({...fresh.special.perks()},{hearts:0,power:0});
    assert.deepEqual({...fresh.special.state.done},{});
    assert.equal(fresh.special.state.finalBeaten,false);
    assert.equal(fresh.special.state.endingSeen,undefined);
  });
}

// All destinations use the same normalized progress, including final entry.
for (const [cities,done,expected] of [
  [3,{'bonus-rings':'false'},'bonus-rings'],
  [7,{'bonus-rings':true,'bonus-grandprix':'false'},'bonus-grandprix'],
  [11,{'bonus-rings':true,'bonus-grandprix':true,'escape-city':'false'},'escape-city'],
  [15,{'bonus-rings':true,'bonus-grandprix':true,'escape-city':true},'final-city']
]) {
  test('special schema: invalid completion flag cannot skip destination at '+cities+' cities', () => {
    const local=new Map([['globerun_special_v1',JSON.stringify({done,finalBeaten:'false'})]]);
    const d=device({},local);
    for(let i=0;i<cities;i++) d.win('city-'+i,2);
    assert.equal(d.special.pickNext().id,expected);
    assert.equal(d.special.state.finalBeaten,false);
    assert.equal(d.special.mandatory()?.id,cities===11?'escape-city':undefined);
  });
}

test('best times survive interleaved writes from two tabs', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.app.records = { seoul: 30, paris: 20 };
  b.app.records = { seoul: 40, tokyo: 35 };
  a.run('savePbRecords()'); b.run('savePbRecords()');
  assert.deepEqual(JSON.parse(local.get('globerun_boss_records_v7')), { seoul: 30, paris: 20, tokyo: 35 });
});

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

test('adopting a cloud tour still persists its new state for the next tab', async () => {
  const store = {}, local = new Map(), a = device(store), b = device(store, local);
  // a real stage id: the tour log only keeps stages the game has
  a.run('resetProgressForNewGame(); SpecialStages.grant("hearts", 1); Story._mark("opening"); Journey.lost(GLOBE_CITIES[0].id)');
  await a.login();
  await b.login();
  assert.equal(b.cloud.synced(), true);
  assert.equal(b.cloud.newGameAt, a.cloud.newGameAt);
  assert.equal(b.run('JSON.parse(localStorage.getItem(SpecialStages.KEY)).perks.hearts'), 1);
  assert.equal(b.run('JSON.parse(localStorage.getItem(Story.KEY)).opening'), 1);
  assert.equal(b.run('JSON.parse(localStorage.getItem(Journey.KEY)).losses[GLOBE_CITIES[0].id]'), 1);
  const reopened = device(store, local);
  assert.equal(reopened.cloud.newGameAt, a.cloud.newGameAt);
  assert.equal(reopened.run('Story.seen("opening")'), true);
});

test('an old tab cannot upload a previous tour before the new tab signs in', async () => {
  const store = {}, local = new Map(), old = device(store, local), fresh = device(store, local);
  await old.login();
  fresh.run('resetProgressForNewGame()');
  old.win('seoul', 3);
  assert.equal(await old.cloud.flush(), false);
  assert.equal(old.cloud.lastErr, 'stale_tab');
  assert.deepEqual(store.data.stars, {});
  fresh.win('tokyo', 2);
  await fresh.login();
  assert.deepEqual(store.data.stars, {tokyo: 2});
});

// Drive the real lap counter across the line. Wall time and active frames advance
// independently so a pause, app suspension or late timeout is deterministic.
function finishGrandPrix() {
  const d = transitionDevice();
  d.run(`
    ${src('05o_grand_prix')}
    const KMH_TO_MPS = 1 / 2.65, timers = [];
    setTimeout = fn => timers.push(fn);
    function advanceWall() { for (const fn of timers.splice(0)) fn(); }
    function frames(n) { for (let i = 0; i < n; i++) BonusRunner.update(0.05); }
    Object.assign(app, {mode:'driving', activeCity:GP_CITY, speed:20, paused:false, podiums:0, finishes:0});
    Object.assign(GrandPrix, {
      active:true, line:gpCenterline(), L:2000, tan:[{x:0,z:1}],
      pLap:GP_LAPS-1, lastLapShown:GP_LAPS, _project:()=>({i:0,s:0,lat:0}),
      _hazards:noop, _standUpdate:noop, _cornerGuide:noop, _hudHtml:noop,
      ceremony(done) { app.podiums++; this.ceremonyDone = true; app.done = done; }
    });
    GrandPrix.pIdx = GrandPrix.line.length - 1;
    Object.assign(BonusRunner, {active:GrandPrix, phase:'run', setHud:noop});
    const finish = BonusRunner.finish;
    BonusRunner.finish = function(success) {
      app.finishes++;
      if (!GrandPrix.ceremonyDone) finish.call(this, success);
    };
    frames(1);
  `);
  assert.equal(d.run('GrandPrix.finished'), true);
  return d;
}

test('Grand Prix waits for 1.4 seconds of active driving before the podium', () => {
  const d = finishGrandPrix();
  d.run('app.paused = true; frames(60); advanceWall()');
  assert.equal(d.app.mode, 'driving');
  assert.equal(d.app.finishes, 0);
  d.run('app.paused = false; frames(27)');
  assert.equal(d.app.finishes, 0);
  d.run('frames(2); advanceWall()');
  assert.equal(d.app.mode, 'gpPodium');
  assert.equal(d.app.podiums, 1);
  assert.equal(d.app.finishes, 1);
});

test('Grand Prix time limit during the finish delay does not bypass the podium', () => {
  const d = finishGrandPrix();
  d.run('BonusRunner.finish(true); frames(40); advanceWall()');
  assert.equal(d.app.mode, 'gpPodium');
  assert.equal(d.app.finishes, 1);
  d.run('app.done()');
  assert.equal(d.app.finishes, 2);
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

for (const sync of [false, true]) {
  test('same-tour tab keeps other city wins and higher stars on ' + (sync ? 'cloud merge' : 'local save'), () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.win('seoul', 3);
    a.win('paris', 2);
    a.run('savePbRecords()');
    b.win('seoul', 1);
    b.win('tokyo', 3);
    b.run(sync ? 'CloudSave._merge({newGameAt:0})' : 'savePbRecords()');
    assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {seoul:true, paris:true, tokyo:true});
    assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {seoul:3, paris:2, tokyo:3});
    assert.equal(b.cloud._payload().stars.seoul, 3);
    assert.equal(b.cloud._payload().cleared.paris, true);
    b.startNewTourPlus();
    assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {});
    assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {'carry-tour':8});
  });
}

test('a failed clear counter write cannot restore old cities during a tour reset', () => {
  const local = new Map(), d = device({}, local);
  d.win('seoul', 3);
  d.run(`
    savePbRecords();
    const writeItem = localStorage.setItem;
    localStorage.setItem = (key, value) => {
      if (key === 'globerun_clears') throw Error('quota');
      writeItem(key, value);
    };
    resetProgressForNewGame();
  `);
  assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {});
  assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {});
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

test('a cloud merge keeps parts bought on two devices and counts another tab’s stars', async () => {
  const local = new Map(), store = {}, remote = device(store);
  remote.win('seoul', 2);
  remote.run('Parts.state.body = 1; Parts.save()');
  await remote.login();
  const a = device(store, local), b = device(store, local);
  b.win('seoul', 2);
  b.run('Parts.state.engine = 1; Parts.save()');
  a.win('tokyo', 2);
  a.run('savePbRecords()');
  await b.login();
  assert.ok(b.cloud.synced());
  assert.equal(b.run('Parts.earned()'), 4);
  assert.equal(b.run('Parts.spent()'), 4);
  assert.equal(store.data.parts.body, 1);
  assert.equal(store.data.parts.engine, 1);
});

test('parts bought twice with the same stars are kept, never refunded', async () => {
  const store = {}, local = new Map(), remote = device(store), a = device(store, local), b = device(store, local);
  remote.win('seoul', 2);
  remote.run('Parts.state.body = 1; Parts.save()');
  await remote.login();
  a.win('seoul', 2);
  a.run('savePbRecords()');
  b.win('seoul', 2);
  b.run('Parts.state.engine = 1; Parts.save()');
  await b.login();
  assert.ok(b.cloud.synced());
  assert.equal(b.run('Parts.earned()'), 2);
  assert.equal(b.run('Parts.spent()'), 4);
  assert.equal(b.run('Parts.balance()'), 0);
  assert.equal(store.data.parts.body, 1);
  assert.equal(store.data.parts.engine, 1);
});

test('an upload snapshot keeps lifetime records but cannot import stars from a different tour', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.run('resetProgressForNewGame()');
  a.win('paris', 3);
  a.app.records.paris = 31;
  a.run('savePbRecords()');
  const payload = b.cloud._payload();
  assert.equal(payload.records.paris, 31);
  assert.equal(payload.cleared.paris, undefined);
  assert.equal(payload.stars.paris, undefined);
});

function stageButton(id) {
  const d = transitionDevice();
  d.run(`
    const clicks = {}, HQVoice = {init:noop};
    const closeOptionsModal = () => { app.paused = false; };
    for (const key of ['optRestartBtn', 'retryStageBtn', 'nextDestContinueBtn', 'cruiseSkipBtn']) {
      nodes[key] = {...el(), addEventListener: (type, fn) => { clicks[key] = fn; }};
    }
    ${section(boot, "document.getElementById('optRestartBtn').addEventListener", "document.getElementById('optExitBtn').addEventListener")}
    ${section(boot, "document.getElementById('nextDestContinueBtn').addEventListener", "document.getElementById('modalGlobeBtn').addEventListener")}
    app.activeCity = FINAL_CITY;
    app.autoFly = false;
    app.lastRunWon = false;
    let nextStopAfterWin = () => GLOBE_CITIES[1];
  `);
  d.app.paused = id === 'optRestartBtn';
  d.app.mode = d.app.paused ? 'driving' : 'stageClear';
  if (id === 'nextDestContinueBtn') {
    d.app.lastRunWon = true;
    d.run('app.activeCity = GLOBE_CITIES[0]');
  }
  d.click = () => d.run("clicks['" + id + "']()");
  return d;
}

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

for (const reset of [false, true]) {
  test('final replay can only start the ending of its own tour, reset = ' + reset, () => {
    const d = endingDevice();
    d.run(`
      WinClips.stop = Trophies.checkState = () => {};
      app.runTour = currentTourId();
      app.mode = 'finalTakedownCam';
      app.activeCity = FINAL_CITY;
      app.finalJustWon = true;
      ${section(boot, 'function finishHighlightReplayToPoster()', 'function onBossBustedVictory()')}
    `);
    d.cloud._merge({newGameAt:reset ? 123 : 0});
    d.run('finishHighlightReplayToPoster()');
    if (reset) {
      assert.equal(d.app.mode, 'globe');
      assert.equal(d.app.finishTour, undefined);
      assert.ok(!d.special.state.endingSeen);
    } else {
      d.run('app.finishTour(); app.finishRecap()');
      assert.equal(d.app.mode, 'endingCredits');
      assert.equal(d.special.state.endingSeen, true);
    }
  });
}

// Two already-open garages share storage but each starts with its own parts list.
function garageTabs(store = {}) {
  const local = new Map(), a = device(store, local), b = device(store, local);
  for (const tab of [a, b]) {
    tab.run('Trophies.checkState = () => {}');
    tab.win('seoul', 3);
    tab.win('tokyo', 3);
    tab.run('savePbRecords()');
  }
  return {local, a, b};
}

test('a second garage purchase keeps the first tab’s upgrades and their cost after reload', () => {
  const {local, a, b} = garageTabs();
  assert.ok(a.run("Parts.buy('slot', 'engine')"));
  assert.ok(a.run("Parts.buy('core', 'bike')"));
  assert.ok(b.run("Parts.buy('slot', 'ram')"));
  const fresh = device({}, local);
  assert.equal(fresh.run('Parts.spent()'), 6);
  assert.equal(fresh.run('Parts.state.engine'), 1);
  assert.equal(fresh.run('Parts.state.core.bike'), 1);
  assert.equal(fresh.run('Parts.state.ram'), 1);
});

// A purchase must use the latest same-tour stars and levels, not the
// snapshots held by two independently opened garage screens.
for (const [kind, id] of [
  ['slot', 'engine'], ['slot', 'body'], ['slot', 'ram'],
  ['core', 'car'], ['core', 'bike'], ['core', 'hippo'], ['core', 'dino']
]) {
  test('a stale garage quote for ' + id + ' cannot report a duplicate purchase or buy a pricier tier', () => {
    const {local, a, b} = garageTabs();
    const buy = (tab, level) => tab.run(`Parts.buy('${kind}', '${id}', ${level})`);
    assert.ok(buy(a, 0));
    assert.equal(buy(b, 0), false);
    assert.equal(b.run('Parts.spent()'), 2);
    assert.equal(b.run('Parts.balance()'), 4);
    assert.ok(buy(b, 1));
    const fresh = device({}, local);
    fresh.run('refreshStoredTourProgress()');
    assert.equal(fresh.run(kind === 'slot' ? `Parts.lv('${id}')` : `Parts.core('${id}')`), 2);
    assert.equal(fresh.run('Parts.balance()'), kind === 'slot' ? 1 : 0);
  });
}

test('a second same-browser garage cannot spend stars already spent on other parts', () => {
  const {local, a, b} = garageTabs();
  for (const id of ['engine', 'body', 'ram']) assert.ok(a.run(`Parts.buy('slot', '${id}')`));
  assert.equal(b.run("Parts.buy('core', 'bike')"), false);
  const fresh = device({}, local);
  assert.equal(fresh.run('Parts.spent()'), 6);
  assert.equal(fresh.run('Parts.core("bike")'), 0);
});

test('a purchase can use new stars saved by another tab without a reload', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  b.run('Trophies.checkState = () => {}');
  a.win('seoul', 3); a.run('savePbRecords()');
  assert.ok(b.run("Parts.buy('slot', 'body')"));
  assert.equal(b.run('Parts.balance()'), 1);
});

test('a garage from a replaced tour cannot buy or mutate its mount', () => {
  const {local, a, b} = garageTabs();
  a.run('resetProgressForNewGame()');
  assert.equal(b.run("Parts.buy('slot', 'ram')"), false);
  assert.equal(b.run('Parts.lv("ram")'), 0);
  assert.equal(device({}, local).run('Parts.lv("ram")'), 0);
});

for (const mode of ['globe', 'stageClear', 'driving', 'flightTransit']) {
  test('launch from ' + mode + ' fits the same-tour upgrades before starting the next city', async () => {
    const {local, a} = garageTabs(), b = transitionDevice(local);
    b.app.mode = mode;
    b.run('Parts.applyMount = () => { app.fitted = Parts.lv("engine"); }');
    assert.ok(a.run("Parts.buy('slot', 'engine')"));
    // Transaction snapshots may observe the purchase, but not change a live race.
    assert.equal(b.cloud._payload().parts.engine, 1);
    assert.equal(b.run('Parts.lv("engine")'), 0);
    const load = b.run('launchDiveIntoCity()');
    assert.equal(b.app.fitted, 1);
    assert.equal(b.run('Parts.lv("engine")'), 1);
    b.app.ready(); await load;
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

test('cloud garage merge keeps the highest shared and core levels from both tabs and the server', async () => {
  const store = {}, remote = device(store);
  remote.run('Parts.state.body = 1; Parts.state.core.car = 1; Parts.save()');
  await remote.login();
  const {local, a, b} = garageTabs(store);
  assert.ok(a.run("Parts.buy('core', 'car')"));
  assert.ok(a.run("Parts.buy('core', 'car')"));
  await b.login();
  assert.equal(store.data.parts.core.car, 2);
  assert.equal(store.data.parts.body, 1);
  assert.equal(device({}, local).run('Parts.state.core.car'), 2);
});

test('NEW TOUR+ carries the other tab’s purchases and the stars that paid for them', () => {
  const {local, a, b} = garageTabs();
  a.win('paris', 3);
  a.run('savePbRecords()');
  assert.ok(a.run("Parts.buy('slot', 'body')"));
  b.startNewTourPlus();
  const fresh = device({}, local);
  assert.equal(fresh.run('Parts.state.body'), 1);
  assert.deepEqual({...b.app.cityStars}, {'carry-tour':9});
  assert.equal(b.run('Parts.balance()'), 7);
});

test('a plain new game drops the old garage and isolates the new one from an old tab', () => {
  const {a, b} = garageTabs();
  assert.ok(a.run("Parts.buy('slot', 'engine')"));
  b.run('resetProgressForNewGame()');
  assert.equal(b.cloud._payload().parts.engine, 0);
  b.win('london', 2);
  assert.ok(b.run("Parts.buy('core', 'bike')"));
  assert.equal(a.cloud._payload().parts.core.bike, 0);
});

test('NEW TOUR+ counts each city’s best stars once across tabs', () => {
  const {a, b} = garageTabs();
  b.win('seoul', 1);
  a.win('london', 2);
  a.run('savePbRecords()');
  b.startNewTourPlus();
  assert.deepEqual({...b.app.cityStars}, {'carry-tour':8});
});

test('story flags still load if a scene is checked before the tab pins its tour ID', () => {
  const local = new Map(), a = device({}, local);
  a.run("Story._mark('rings')");
  const b = device({}, local);
  b.run('Story.seenMap = null; CloudSave.newGameAt = undefined');
  assert.equal(b.run("Story.seen('rings')"), true);
});

// Check the same-tour log rather than just city/stars: it feeds the ending recap.
for (const op of ['win', 'loss', 'quiet save', 'cloud merge']) {
  test('a stale journey cache keeps another tab’s conquests and recap statistics after ' + op, () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.run('app.timeLeft = 8; Journey.won(GLOBE_CITIES[2], false); Journey.lost("city-2")');
    b.run('Journey.load()');
    a.run('app.timeLeft = 2; Journey.won(GLOBE_CITIES[1], false); Journey.lost("city-2"); Journey.ram(); Journey.save(true)');
    if (op === 'win') b.run('app.timeLeft = 5; Journey.won(GLOBE_CITIES[0], false)');
    if (op === 'loss') b.run('Journey.lost("city-2")');
    if (op === 'quiet save') b.run('Journey.ram(); Journey.save(true)');
    if (op === 'cloud merge') b.cloud._merge({journey:{order:['city-3'], mounts:{bike:1}, losses:{'city-3':2}, clutch:{id:'city-3',left:3}}});
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.deepEqual([...s.order], ['city-2', 'city-1', ...(op === 'win' ? ['city-0'] : op === 'cloud merge' ? ['city-3'] : [])]);
    assert.equal(s.mounts.car, op === 'win' ? 3 : 2);
    assert.equal(s.losses['city-2'], op === 'loss' ? 3 : 2);
    assert.equal(s.clutch.id, 'city-1');
    assert.equal(s.clutch.left, 2);
    assert.ok(s.rams >= 1);
    if (op === 'cloud merge') { assert.equal(s.mounts.bike, 1); assert.equal(s.losses['city-3'], 2); }
  });
}

for (const loggedIn of [false,true]) {
  test('journey upload includes another tab’s latest wins and losses, signed in = ' + loggedIn, async () => {
    const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
    a.run('Journey.won(GLOBE_CITIES[1], false)');
    b.run('Journey.load()');
    if (loggedIn) await b.login();
    a.run('Journey.won(GLOBE_CITIES[3], false); Journey.lost("city-3")');
    if (!loggedIn) await b.login();
    else { b.cloud.markDirty(); assert.ok(await b.cloud.flush()); }
    assert.deepEqual(store.data.journey.order, ['city-1','city-3']);
    assert.equal(store.data.journey.mounts.car, 2);
    assert.equal(store.data.journey.losses['city-3'], 1);
  });
}

test('a replay keeps the most recent mount for the ending after a cached tab saves', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.run('Journey.won(GLOBE_CITIES[0], false)');
  b.run('Journey.load()');
  a.run('app.mountId = "bike"; Journey.won(GLOBE_CITIES[0], true)');
  b.run('Journey.lost("city-1")');
  assert.equal(device({}, local).run('Journey.load().rides["city-0"]'), 'bike');
  b.run('app.mountId = "hippo"; Journey.won(GLOBE_CITIES[0], true)');
  assert.equal(device({}, local).run('Journey.load().rides["city-0"]'), 'hippo');
});

for (const reset of ['local','remote']) {
  test('journey merges only the current tour and discards the old recap on ' + reset + ' reset', () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.run('Journey.won(GLOBE_CITIES[2], false); Journey.lost("city-1"); Journey.ram()');
    b.run('Journey.load()');
    if (reset === 'remote') b.cloud._merge({newGameAt:123, journey:{order:['city-3'], mounts:{bike:1}}});
    else b.run('resetProgressForNewGame()');
    a.run('Journey.won(GLOBE_CITIES[0], false); Journey.save(true)');
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.deepEqual([...s.order], reset === 'remote' ? ['city-3'] : []);
    assert.equal(s.mounts.car, undefined);
    assert.equal(s.losses['city-1'], undefined);
    assert.equal(s.rams, 0);
  });
}

test('buffered ram and ride totals add across same-tour tabs before quiet saves', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  // Each tab drives for one second and lands a ram from its own cached state.
  for (const d of [a,b]) d.run('Journey.tick(1); Journey.ram()');
  a.run('Journey.save(true)'); b.run('Journey.save(true)');
  const s = device({}, local).run('Journey.load()');
  assert.equal(s.rams, 2); assert.equal(s.sec, 2); assert.equal(s.ride.car, 2);
});

test('a cloud write persists pending journey activity exactly once even on transaction retry', async () => {
  const store = {}, local = new Map(), a = device(store,local), b = device(store,local);
  await a.login();
  a.run('Journey.tick(1); Journey.ram()');
  // Force a retry by replacing the Firestore snapshot after the transaction callback.
  store.beforeCommit = async () => { store.beforeCommit = null; store.data = {...store.data}; };
  a.cloud.markDirty(); assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 1);
  assert.equal(store.data.journey.sec, 1);
  assert.equal(b.run('Journey.load().rams'), 1, 'upload activity is already persisted locally');
  b.run('Journey.ram(); Journey.save(true)');
  a.run('Journey.save(true)');
  assert.equal(a.run('Journey.load().rams'), 2);
  a.cloud.markDirty(); assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
});

// The local journey buffer contains activity not yet reflected in the cloud.
// Explicit save boundaries persist it, including guests and already-synced users.
function driveJourney(d, n = 1) {
  d.run(`app.mode = 'driving'; app.paused = false; app.runTour = currentTourId();
    for (let i=0; i<${n}; i++) { Journey.tick(1); Journey.ram(); }`);
}

for (const signedIn of [false, true]) {
  for (const quiet of [false, true]) {
    test('explicit flush keeps journey activity after reload (' + (signedIn ? 'synced' : 'guest') + ', ' + (quiet ? 'quiet stored' : 'buffered') + ')', async () => {
      const local = new Map(), store = {}, a = device(store, local);
      if (signedIn) await a.login();
      driveJourney(a, 2);
      if (quiet) a.run('Journey.save(true)');
      assert.ok(await a.cloud.flush());
      const s = device({}, local).run('Journey.load()');
      assert.equal(s.rams, 2); assert.equal(s.sec, 2); assert.equal(s.ride.car, 2);
      if (signedIn) {
        assert.equal(store.data.journey.rams, 2);
        assert.equal(store.data.journey.sec, 2);
        assert.equal(store.data.journey.ride.car, 2);
      }
      assert.ok(await a.cloud.flush()); // repeated flush must not add a second copy
      assert.equal(device({}, local).run('Journey.load().rams'), 2);
      if (signedIn) assert.equal(store.data.journey.rams, 2);
    });
  }
}

test('offline explicit journey flush keeps local data and uploads on reconnect', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login(); driveJourney(a, 2);
  store.offline = true;
  assert.equal(await a.cloud.flush(), false);
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
  store.offline = false;
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
});

for (const remoteCount of [0, 5]) {
  test('locally buffered activity during a remote-revision check survives merge exactly once (remote ' + remoteCount + ')', async () => {
    const store = {}, local = new Map(), a = device(store, local), b = device(store);
    await a.login(); await b.login();
    // Change the server revision on a different device.
    driveJourney(b, remoteCount); b.cloud.markDirty(); assert.ok(await b.cloud.flush());
    // Activity after the transaction starts must not disappear under remote max().
    store.beforeCommit = async () => { store.beforeCommit = null; driveJourney(a, 2); };
    a.cloud.markDirty(); assert.ok(await a.cloud.flush());
    const expect = remoteCount + 2, s = device({}, local).run('Journey.load()');
    assert.equal(s.rams, expect); assert.equal(s.sec, expect); assert.equal(s.ride.car, expect);
    assert.equal(store.data.journey.rams, expect);
    assert.equal(store.data.journey.sec, expect);
    assert.equal(store.data.journey.ride.car, expect);
    // A subsequent quiet save/upload cannot count that buffer again.
    a.run('Journey.save(true)'); a.cloud.markDirty(); assert.ok(await a.cloud.flush());
    assert.equal(store.data.journey.rams, expect);
  });
}

test('a newer cloud tour cannot inherit a late ram or road tick from the abandoned run', () => {
  const local = new Map(), a = device({}, local);
  driveJourney(a, 2);
  a.cloud._merge({newGameAt:123, journey:{rams:4, sec:4, ride:{bike:4}}});
  assert.ok(a.run('staleRun()'));
  // The asynchronous abandon callback has not run yet; the previous physics
  // frame may still deliver a ram or tick before it does.
  a.run('Journey.ram(); Journey.tick(1); Journey.save(true)');
  const s = device({}, local).run('Journey.load()');
  assert.equal(s.rams, 4); assert.equal(s.sec, 4);
  assert.deepEqual({...s.ride}, {bike:4});
});


test('restarting an unfinished run persists the previous run’s buffered journey before loading', async () => {
  const local = new Map(), d = transitionDevice(local);
  driveJourney(d, 2);
  const load = d.run('launchDiveIntoCity()');
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
  d.app.ready(); await load;
  assert.equal(d.app.mode, 'diving');
});

test('a synced tab explicitly flushes a quiet journey save made in another tab', async () => {
  const store = {}, local = new Map(), a = device(store, local), b = device({}, local);
  await a.login();
  driveJourney(b, 2); b.run('Journey.save(true)');
  assert.ok(a.cloud.synced());
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
  assert.equal(store.data.journey.sec, 2);
  const rev = store.data.revision;
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.revision, rev, 'unchanged explicit flush needs no extra cloud write');
});

test('explicit flush during a pending transaction uploads newly buffered journey exactly once', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  let release, reached;
  const gate = new Promise(resolve => { release = resolve; });
  const ready = new Promise(resolve => { reached = resolve; });
  store.beforeCommit = async () => { store.beforeCommit = null; reached(); await gate; };
  a.win('seoul', 3);
  const first = a.cloud.flush();
  await ready; driveJourney(a, 2);
  const second = a.cloud.flush();
  release();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(store.data.journey.rams, 2);
  assert.equal(store.data.journey.sec, 2);
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
});

// Automatic flight does not use launchDiveIntoCity. Test the actual start
// methods and the shared world's late spawn boundary with a deferred map load.
function nextBuildDevice(local) {
  const d = transitionDevice(local);
  d.run(`
    cityWorldGroup.children=[];
    const StaticBatcher={}, world={};
    Parts.applyMount=()=>{app.fitted=Parts.lv('engine');};
    function placePlayerOnStartingStreet() {
      app.spawned=(app.spawned||0)+1;
      app.spawnParts=Parts.spent();
      app.spawnPerk=SpecialStages.perks().hearts;
      app.spawnConquests=Object.keys(app.clearedRegions).length;
    }
    buildCityOpenWorld=function(city, valid=()=>true) {
      app.builds++;
      app.earlyParts=Parts.spent();
      return new Promise((ok, fail)=>{app.ready=ok;app.fail=fail;}).then(()=>{
        if (!valid()) return;
        ${section(src('05_openworld_signs_agents_items'), 'const staticCityParts = cityWorldGroup.children.slice();', 'spawnRunawayCityBoss(cityWorldGroup, city, world.startEdgeRef);')}
      });
    };
  `);
  return d;
}
async function beginBuild(d, via) {
  const p=via==='flight' ? (d.run('fly()'),d.run('StageTransit.buildPromise')) : d.run('launchDiveIntoCity()');
  return {p};
}
for (const via of ['flight','start','retry']) {
  for (const timing of ['before','during']) {
    test(`${via} spawn observes same-tour purchases and earned perks ${timing} asset loading`, async () => {
      const {local,a}=garageTabs(), b=nextBuildDevice(local);
      b.app.mode=via==='start'?'globe':'stageClear';
      const earn=()=>{
        assert.ok(a.run("Parts.buy('slot','engine')"));
        assert.ok(a.run("Parts.buy('slot','body')"));
        a.run("SpecialStages.grant('hearts',1)");
        a.win('paris',2);a.run('savePbRecords()');
      };
      if(timing==='before') earn();
      const {p}=await beginBuild(b,via);
      assert.equal(b.app.builds,1);
      if(timing==='during') earn();
      b.app.ready();await p;
      assert.equal(b.app.spawned,1);
      assert.equal(b.app.spawnParts,4);
      assert.equal(b.app.spawnPerk,1);
      assert.equal(b.app.spawnConquests,3);
      assert.equal(b.app.fitted,1);
    });
  }
}
for(const via of ['flight','start','retry']) {
  for(const reset of ['tab','cloud']) {
    test(`${via} asset completion after ${reset} reset does not populate the old race`, async()=>{
      const {local,a}=garageTabs(),b=nextBuildDevice(local);
      b.app.mode=via==='start'?'globe':'stageClear';
      const {p}=await beginBuild(b,via);
      if(reset==='tab')a.run('resetProgressForNewGame()');
      else b.cloud._merge({newGameAt:123});
      b.app.ready();await p;
      assert.ok(!b.app.spawned);
    });
  }
}
test('automatic flight with no intervening purchase still builds once',async()=>{
  const d=nextBuildDevice(new Map());
  const {p}=await beginBuild(d,'flight');
  d.app.ready();await p;
  assert.equal(d.app.spawned,1);assert.equal(d.app.spawnParts,0);
});

// ---------------------------------------------------------------------------
// TourScope: late work belongs to the tour and run it was started in.
test('TourScope drops run timers on a new run and everything on a new tour', async () => {
  const d = device({});
  d.run(`
    app.fired = [];
    TourScope.later(() => app.fired.push('run-old'), 5, 'run');
    TourScope.later(() => app.fired.push('tour-kept'), 5);
    TourScope.newRun();
    TourScope.later(() => app.fired.push('run-new'), 5, 'run');
  `);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([...d.app.fired].sort(), ['run-new', 'tour-kept']);
  d.run(`
    app.fired = [];
    TourScope.later(() => app.fired.push('tour-old'), 5);
    resetProgressForNewGame();
    TourScope.later(() => app.fired.push('tour-new'), 5);
  `);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([...d.app.fired], ['tour-new']);
});

test('TourScope.bind ignores a promise callback from an older tour, also one adopted from the cloud', async () => {
  const d = device({});
  d.run(`
    app.got = [];
    var oldCb = TourScope.bind(v => app.got.push(v));
    var runCb = TourScope.bind(v => app.got.push('run:' + v), 'run');
    TourScope.newRun();
  `);
  d.run(`runCb(1); oldCb(1)`);
  d.run(`resetProgressForNewGame(currentTourId() + 1000); oldCb(2)`);
  assert.deepEqual([...d.app.got], [1]);
});

test('one-tour state registered with TourScope.onReset is cleared by every new tour', () => {
  const d = device({});
  d.run(`app.streak = {seoul: 3}; TourScope.onReset(() => { app.streak = {}; })`);
  d.run('resetProgressForNewGame()');
  assert.deepEqual({...d.app.streak}, {});
  d.run(`app.streak = {tokyo: 2}; resetProgressForNewGame(currentTourId() + 5)`);
  assert.deepEqual({...d.app.streak}, {});
});

test('TourScope.cancel stops a timer and forgets it', async () => {
  const d = device({});
  d.run(`app.n = 0; var h = TourScope.later(() => app.n++, 5); TourScope.cancel(h)`);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(d.app.n, 0);
  assert.equal(d.run('TourScope._timers.size'), 0);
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
  const dir = path.resolve(__dirname, '../../src');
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

// An async flow that goes on after an await must go through a TourScope task, which ends the flow
// once its run, tour or page scope (or its own condition) is gone. A raw await with work after it
// needs a hand-written "if (!valid()) return;" after every step, and the step without one is the
// next stale-scene bug. The raw awaits that exist today are counted: storage and cloud I/O with
// their own session checks (05h, WinClips), boot-time loaders, network reads inside loaders, and
// awaits that end their function (await launchDiveIntoCity(); return). Counts may go down, never up.
test('async game flows await through TourScope tasks', () => {
  const limits = {
    '02_wasm_and_audio': 1, '03_textures_globe_mascots': 2, '05_openworld_signs_agents_items': 2,
    '05f_live_atmosphere_and_transit': 2, '05g_flow_voice_tension': 5, '05h_cloud_save': 12,
    '05zc_campaign': 6, '06_live_api_gameloop_bootstrap': 8
  };
  const dir = path.resolve(__dirname, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), code = src(file);
    const raw = (code.match(/\bawait (?!task\.(until|wait)\()(?=[\w(\[])/g) || []).length, limit = limits[file] || 0;
    assert.ok(raw <= limit, `${file}: ${raw} raw awaits (limit ${limit}). In a game flow, make a task, const task = TourScope.task('run' | 'tour' | 'page', () => stillWanted), and await task.until(promise) / task.wait(ms).`);
  }
});

// Game work runs in the game loop (tick), which Gate.frame admits and RunClock times. Another
// requestAnimationFrame loop is a second clock with no run boundary and no admission: the ones that
// exist (the loop itself, the garage and passport model previews that stop when their view closes,
// a style flush, the thanks fade) are counted and may go down, never up.
test('no new animation-frame loop outside the game loop', () => {
  const limits = { '04_physics_and_fx': 1, '05l_parts': 2, '05z_passport': 2, '06_live_api_gameloop_bootstrap': 3 };
  const dir = path.resolve(__dirname, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), n = (src(file).match(/(?<![.\w])requestAnimationFrame\(/g) || []).length, limit = limits[file] || 0;
    assert.ok(n <= limit, `${file}: ${n} requestAnimationFrame calls (limit ${limit}). Put per-frame game work in the game loop, or a page animation behind TourScope.every.`);
  }
});

// A flow's task ends it at its own boundary: nothing after the await runs once the run is left.
test('a TourScope task ends its flow at the run boundary, and only there', async () => {
  const d = device({});
  d.run(`
    app.steps = []; app.still = true;
    app.gate = new Promise((r) => { app.open = r; });
    app.flow = async (tag, scope, still) => {
      const task = TourScope.task(scope, still);
      try { await task.until(Promise.resolve()); app.steps.push(tag + ':1'); await task.until(app.gate); app.steps.push(tag + ':2'); }
      catch (e) { app.steps.push(tag + (TourScope.ended(e) ? ':ended' : ':error')); }
    };
    app.flows = Promise.all([app.flow('run', 'run'), app.flow('tour', 'tour'), app.flow('cond', 'tour', () => app.still)]);
  `);
  await new Promise(r => setImmediate(r));
  d.run('TourScope.newRun(); app.still = false; app.open()');
  await d.app.flows;
  assert.deepEqual([...d.app.steps].sort(), ['cond:1', 'cond:ended', 'run:1', 'run:ended', 'tour:1', 'tour:2']);
  assert.throws(() => d.run("TourScope.task('forever')"), /scope must be run, tour or page/);
});

// Lifetimes behave as declared.
test('run, tour and page timers end exactly at their own boundaries', async () => {
  const d = device({});
  d.run(`app.fired = [];
    for (const scope of ['run', 'tour', 'page']) TourScope.later(() => app.fired.push('A-' + scope), 5, scope);
    TourScope.newRun();
    for (const scope of ['run', 'tour', 'page']) TourScope.later(() => app.fired.push('B-' + scope), 5, scope);
    resetProgressForNewGame();`);
  await new Promise(r => setTimeout(r, 30));
  // The new run ended A-run; the new tour ended A-tour, B-run and B-tour. Page timers stay.
  assert.deepEqual([...d.app.fired].sort(), ['A-page', 'B-page']);
  d.run(`app.ticks = 0; app.iv = TourScope.every(() => { app.ticks++; }, 2, 'run');`);
  await new Promise(r => setTimeout(r, 15));
  d.run('TourScope.newRun(); app.after = app.ticks;');
  await new Promise(r => setTimeout(r, 15));
  assert.ok(d.app.ticks > 0 && d.app.ticks === d.app.after, 'an interval stops at its boundary');
  d.run(`app.fired = []; TourScope.later(() => app.fired.push('C-tour'), 5, 'tour'); TourScope.newRun();`);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual([...d.app.fired], ['C-tour'], 'a tour timer outlives a run boundary');
  assert.throws(() => d.run("TourScope.later(() => {}, 1, 'forever')"), /scope must be run, tour or page/);
});

// Every module that holds state with reset/stop/cancel/cleanup/abort/clear/hide methods must say
// how it is released: at every run boundary (RUN_RELEASES), at a new tour
// (resetProgressForNewGame), or by itself, with the reason. A new module fails here until it is
// classified, so "forgot to reset X on retry / flight / new tour" cannot be written silently.
test('every stateful module has a declared lifecycle', () => {
  const RUN = ['DrivingInput', 'WallUnstick', 'CenterStage', 'HQVoice', 'SoundStudio', 'SfxBank', 'FirstRun', 'CoachTutorial', 'ChaseBrief', 'ItemRoulette', 'GrandPrix', 'BonusRunner', 'TimeUpFX', 'RamCombo', 'MountSkills', 'ChaseCallouts',
    'WaterAlert', 'WaterSplashFX', 'ScreenFlash', 'WaterRescue', 'CityEvents', 'FinalDuel', 'Story', 'ThawCine', 'EndingTour', 'JourneyRecap', 'Ending', 'Celebration'];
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
  const files = fs.readdirSync(path.resolve(__dirname, '../../src')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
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
  const dir = path.resolve(__dirname, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), n = (src(file).match(/performance\.now\(\)/g) || []).length, limit = limits[file] || 0;
    assert.ok(n <= limit, `${file}: ${n} performance.now() reads (limit ${limit}). For time played, accumulate the frame time the game loop passes (rawDt) in an update that only runs while playing; keep wall-clock reads for animation, audio and UI waits.`);
  }
});

// Training drills: state that belongs to one drill is a fresh object per drill.
test('a training drill starts with no state carried from the previous drill', () => {
  const s = src('05g_flow_voice_tension');
  const body = s.slice(s.indexOf('const TrainingRun = {'), s.indexOf('\n    };', s.indexOf('const TrainingRun = {')));
  assert.match(body, /_enterStep\(i, round\) \{[\s\S]{0,200}this\.drill = this\._newDrill\(\)/);
  for (const f of ['_dashSeenT', '_hintT', 'this.seenL', 'this.seenR', 'this.relockT'])
    assert.ok(!body.includes(f), `TrainingRun.${f.replace('this.', '')} must live in this.drill so a new drill resets it`);
});

// Only RunClock advances a run's time: no other code counts down the mission clock or adds to the
// time played, so the two can never disagree or count a cinematic, rescue or pause.
test('only RunClock advances the mission countdown and the time played', () => {
  const dir = path.resolve(__dirname, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    const a = code.indexOf('const RunClock = {');
    if (a >= 0) code = code.slice(0, a) + code.slice(code.indexOf('\n    };', a));
    assert.ok(!/app\.elapsedSec\s*(\+=|-=)|app\.elapsedSec\s*=\s*(?!0\s*;)[^=\s]|app\.timeLeft\s*-=|app\.timeLeft\s*=\s*Math\.max\(0,\s*app\.timeLeft\s*-/.test(code),
      `${name}: advance a run's time only through RunClock.advance (start it with RunClock.start)`);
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
  const dir = path.resolve(__dirname, '../../src');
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

// Tab ownership is asked, not cached: code outside TabLock must call TabLock.check() (or canWrite),
// which reads the current owner, instead of the TabLock.inactive flag, which lags behind a takeover
// until the storage event arrives.
test('code outside TabLock asks TabLock.check() instead of reading a cached flag', () => {
  const dir = path.resolve(__dirname, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    const a = code.indexOf('const TabLock = {');
    if (a >= 0) code = code.slice(0, a) + code.slice(code.indexOf('\n    };', a));
    assert.ok(!/TabLock\.inactive/.test(code), `${name}: read TabLock.check() (current owner) instead of TabLock.inactive`);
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
  const dir = path.resolve(__dirname, '../../src');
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
  const dir = path.resolve(__dirname, '../../src');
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

// A browser QA script that sets a game field the game no longer has still
// passes its own setup step and then checks nothing (passport.py kept setting
// app.stageStartMs after RunClock replaced it, and its pace checks quietly
// went red). Every app field a QA script writes must exist in the game.
test('QA scripts only write app fields the game still has', () => {
  const game = fs.readdirSync(path.resolve(__dirname, '../../src')).filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(path.resolve(__dirname, '../../src', f), 'utf8')).join('\n');
  const known = name => new RegExp('\\bapp\\.' + name + '\\b').test(game)
    || new RegExp('(^|[\\s{,])' + name + '\\s*:', 'm').test(game);
  const stale = [];
  for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.py'))) {
    const text = fs.readFileSync(path.join(__dirname, f), 'utf8');
    for (const m of text.matchAll(/\bapp\.(\w+)\s*=(?!=)/g)) if (!known(m[1])) stale.push(f + ': app.' + m[1]);
  }
  assert.deepEqual([...new Set(stale)], []);
});

// AGENTS.md tells every coding agent which mechanism owns which kind of bug. A rule that names a
// mechanism, method, file or test the code no longer has sends the next agent the wrong way, so the
// document is checked like code: rename a mechanism and this fails until AGENTS.md is updated too.
test('AGENTS.md names only mechanisms the code still has', () => {
  const root = path.resolve(__dirname, '../..');
  const doc = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  const srcDir = path.join(root, 'src');
  const game = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
  const body = name => {
    const a = game.indexOf(`const ${name} = {`);
    return a < 0 ? null : game.slice(a, game.indexOf('\n    };', a));
  };
  const missing = [];
  const code = [...doc.matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
  for (const c of code) {
    // Module.member, as in `TourScope.later(fn, ms, scope)` or `Gate.onInput(go)`
    for (const m of c.matchAll(/\b([A-Z][A-Za-z]+)\.([a-zA-Z_]\w*)/g)) {
      const [, mod, member] = m;
      if (['Promise', 'Storage', 'Name'].includes(mod) || fs.existsSync(path.join(root, `${mod}.${member}`))) continue;   // Name: the doc's placeholder
      const b = body(mod);
      if (!b) missing.push(`${mod} (no "const ${mod} = {" in src)`);
      else if (!new RegExp(`\\n      ${member}\\s*[(:]|[{,\\s]${member}\\s*:`).test(b)) missing.push(`${mod}.${member}`);
    }
    // Named functions and tables, as in `resetProgressForNewGame` or `RUN_RELEASES`
    if (/^(RUN_RELEASES|resetProgressForNewGame|staleRun\(\)|buildCityOpenWorld)$/.test(c) && !game.includes(c.replace('()', ''))) missing.push(c);
    // Files, as in `tools/qa/gameplay_input.cjs` or `src/06_live_api_gameloop_bootstrap.js`
    if (/^(src|tools\/qa|scripts)\/[\w./-]+$/.test(c) && !fs.existsSync(path.join(root, c))) missing.push(c);
    if (/^\w+\.py\b/.test(c) && !fs.existsSync(path.join(__dirname, c.split(' ')[0]))) missing.push(c);
  }
  // Tests quoted by name ("Enforced by: ...") must exist in the QA harnesses.
  const harness = fs.readdirSync(__dirname).filter(f => f.endsWith('.cjs')).map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
  for (const m of doc.matchAll(/"([a-z][^"\n]{12,})"/g)) if (!harness.includes(m[1])) missing.push(`test "${m[1]}"`);
  assert.deepEqual([...new Set(missing)], []);
});

// The Gate rule applies equally to DOM click presses, even before the queued
// visibility/storage/context-loss notice arrives. A paused menu is interactive.
const clickBlockers = [
  ['visible', ''],
  ['hidden', 'document.hidden = true'],
  ['native background', 'Gate.nativeActive = false'],
  ['graphics lost', 'GfxTrouble.lost = true'],
  ['ownership lost', "window.addEventListener ||= () => {}; document.addEventListener ||= () => {}; TabLock.start(); localStorage.setItem(TabLock.KEY, 'other')"]
];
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
  const dir = path.resolve(__dirname, '../../src');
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

// Scope termination must settle pending waits, not merely reject whenever
// a slow network request or timer eventually returns. The obsolete flow
// must release its loading lock so the current tour can start another city.
for (const [scope, boundary, cancels] of [
  ['run','newRun',true], ['run','newTour',true],
  ['tour','newRun',false], ['tour','newTour',true],
  ['page','newRun',false], ['page','newTour',false]
]) {
  for (const wait of ['promise','timer']) {
    test('pending task '+wait+' releases at '+scope+' / '+boundary, async () => {
      const d=device({});
      d.run(`
        const queue = new Map(); let next=0;
        setTimeout=(fn,ms)=>{const id=++next; queue.set(id,fn); return id;};
        clearTimeout=id=>queue.delete(id);
        app.outcome='pending';
        const task=TourScope.task('${scope}');
        const source=new Promise((res,rej)=>{app.resolve=res; app.reject=rej;});
        const awaited='${wait}'==='timer'?task.wait(700):task.until(source);
        const result=awaited.then(v=>{app.outcome='ok';},e=>{app.outcome=TourScope.ended(e)?'ended':'error';});
        TourScope.${boundary}();
      `);
      await new Promise(r=>setImmediate(r));
      assert.equal(d.app.outcome,cancels?'ended':'pending');
      if(wait==='timer') assert.equal(d.run('queue.size'),cancels?0:1);
      // Late completion cannot revive the stale continuation. The surviving
      // task still completes normally, including a tour task at a run boundary.
      if(wait==='promise') d.app.resolve(1);
      else d.run('for(const [id,fn] of queue){queue.delete(id);fn();}');
      await d.run('result');
      assert.equal(d.app.outcome,cancels?'ended':'ok');
    });
  }
}
for (const kind of ['start','training','retry','drive']) {
  test('cloud new tour unlocks a pending '+kind+' city build before its old network reply', async () => {
    const d=transitionDevice();
    d.run("app.clearedRegions['city-0']=true");
    if(kind==='retry') d.app.mode='stageClear';
    const load=d.run(kind==='training'?'TrainingRun.start()':kind==='drive'?'startCityDrive()':'launchDiveIntoCity()');
    const oldResolve=d.app.ready;
    d.cloud._merge({newGameAt:123, records:{'city-0':28}, stars:{'city-1':2}});
    await new Promise(r=>setImmediate(r));
    assert.equal(d.app.cityLoading,false);
    assert.equal(d.app.mode,'globe');
    assert.equal(d.run('nodes.launchOpenWorldBtn.disabled'),false);
    assert.equal(d.app.lines,0);
    assert.equal(d.app.records['city-0'],28);
    assert.equal(d.app.cityStars['city-1'],2);
    const next=d.run('launchDiveIntoCity()');
    const newResolve=d.app.ready;
    assert.notEqual(newResolve,oldResolve);
    oldResolve();
    await load;
    assert.equal(d.app.cityLoading,true);
    assert.equal(d.app.lines,0);
    newResolve(); await next;
    assert.equal(d.app.mode,'diving');
    assert.equal(d.app.builds,2);
    assert.equal(d.app.lines,1);
    assert.equal(d.app.runTour,123);
  });
}
for (const retry of [false,true]) {
  test('cloud new tour unlocks flight before old network reply, retry='+retry,async()=>{
    const d=transitionDevice();
    d.run('fly()');
    const oldResolve=d.app.ready;
    if(retry) d.run("StageTransit.requestAbort('retry')");
    d.cloud._merge({newGameAt:123});
    await new Promise(r=>setImmediate(r));
    assert.equal(d.run('StageTransit.active'),false);
    assert.equal(d.app.mode,'globe');
    const next=d.run('launchDiveIntoCity()');
    const newResolve=d.app.ready;
    assert.notEqual(newResolve,oldResolve);
    oldResolve(); await new Promise(r=>setImmediate(r));
    assert.equal(d.app.cityLoading,true);
    assert.equal(d.app.lines,0);
    assert.equal(d.run('StageTransit.built'),false);
    newResolve(); await next;
    assert.equal(d.app.mode,'diving');
    assert.equal(d.app.runTour,123);
    assert.equal(d.app.builds,2);
  });
}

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

// The ending is a run-owned scene, not a page-owned title-screen action.
// A newer cloud tour invalidates it before the deferred stale-world cleanup
// or next RAF. Even timers/events already queued must not affect the new tour.
for (const boundary of ['newRun', 'newTour', 'olderCloud', 'equalCloud', 'newerCloud']) {
  for (const phase of ['roll', 'thanks']) {
    test('ending ' + phase + ' lifetime on ' + boundary, () => {
      const d = endingDevice();
      d.run(`
        CloudSave._merge({newGameAt:100});
        pending.clear();
        let voiceCalls=0;
        HQVoice.say=()=>voiceCalls++;
        SoundStudio.endingAudioEl={volume:1};
        openGrandEndingCreditsModal();
        if ('${phase}' === 'thanks') showEndingThanks();
        const oldRoll = nodes.creditsRollContainer.onanimationend;
        const queued = [...pending.entries()];
        const oldCard = nodes.endingThanks;
      `);
      if (boundary==='newRun'||boundary==='newTour') d.run('TourScope.'+boundary+'()');
      else d.run('CloudSave._merge({newGameAt:'+({olderCloud:99,equalCloud:100,newerCloud:200}[boundary])+'})');
      const stale = ['newRun','newTour','newerCloud'].includes(boundary);
      if (stale) {
        assert.ok(d.run("nodes.grandEndingCreditsModal.classList.contains('hidden')"), 'old credits are released at boundary, before deferred cleanup');
        assert.equal(d.run('!!nodes.endingThanks'), false);
      }
      d.run(`
        // Deliver the old queued callbacks before the deferred abandon callback.
        if (oldRoll) oldRoll();
        for (const [fn,ms] of queued) { if(ms!==36000) fn(); }
      `);
      if (stale) {
        assert.equal(d.app.reloaded, undefined);
        assert.equal(d.run('voiceCalls'), 0);
        assert.equal(d.run('SoundStudio.endingAudioEl.volume'), 1);
        assert.equal(d.run('!!nodes.endingThanks'), false);
      } else if (phase==='thanks') {
        assert.equal(d.app.reloaded, true, 'the same tour still performs its normal automatic return');
        assert.equal(d.run('voiceCalls'), 1);
      } else {
        assert.equal(d.run('!!nodes.endingThanks'), true, 'the normal credits animation still opens thanks');
      }
    });
  }
}

for (const ms of [1200, 1500, 9500]) {
  test('queued ending thanks callback ' + ms + ' cannot act after a cloud reset', () => {
    const d = endingDevice();
    d.run(`
      CloudSave._merge({newGameAt:100}); pending.clear();
      let calls=0; HQVoice.say=()=>calls++;
      openGrandEndingCreditsModal(); showEndingThanks();
      const card=nodes.endingThanks;
      const old=[...pending].find(([fn,delay])=>delay===${ms})[0];
      CloudSave._merge({newGameAt:200});
      old();
    `);
    assert.equal(d.app.reloaded,undefined);
    assert.equal(d.run('calls'),0);
    assert.equal(d.run('!!nodes.endingThanks'),false);
  });
}

test('a confirmed NEW TOUR+ from the options keeps parts and stars and reloads the page', () => {
  const d = pendingTourPlus();
  d.run('app.cityStars.seoul=3; savePbRecords(); accept()');
  assert.ok(d.cloud.newGameAt>0);
  assert.equal(d.app.cityStars['carry-tour'],3);
  assert.equal(d.run('timers.filter(ms=>ms===1200).length'),1);
});

test('the ending thank-you card offers no choices and goes back to the title by itself', () => {
  const d = endingDevice();
  d.run('openGrandEndingCreditsModal(); showEndingThanks()');
  assert.doesNotMatch(d.run('nodes.endingThanks.innerHTML'), /<button/);
  assert.equal(d.run('Array.from(pending.values()).filter(ms=>ms===9500).length'), 1);
  d.run('for (const [fn,ms] of [...pending]) if(ms===9500) fn()');
  assert.equal(d.app.reloaded, true, 'the reload opens on the HERSOFT ident and the title');
  // the credits' button skips to this card; it no longer leaves for the world map
  const skip = section(boot, "document.getElementById('closeEndingCreditsBtn')", '}));');
  assert.match(skip, /showEndingThanks\(\)/);
  assert.doesNotMatch(skip, /closeGrandEndingCreditsModal|returnToEarthGlobe/);
});

test('the ending calls the player the world\'s hero, not a champion', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../src/01_head_and_ui.html'), 'utf8');
  const credits = html.slice(html.indexOf('id="grandEndingCreditsModal"'), html.indexOf('id="creditsRollContainer"'));
  assert.match(credits, /WORLD HERO/);
  assert.doesNotMatch(credits, /CHAMPION/i);
  assert.doesNotMatch(section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {'), /world_champ/);
  // the co-driver's re-recorded line opens the credits, with its Korean subtitle
  assert.match(section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {'), /SoundStudio\.playFemalePraise\('world_hero'\)/);
  const audio = src('02_wasm_and_audio');
  assert.match(audio, /world_hero:\s*\['fe_world_hero',\s*"All cities saved! You are the world's hero!"\]/);
  assert.match(src('01b_gemini_audio_assets'), /\n      fe_world_hero: "data:audio\/mpeg;base64,[A-Za-z0-9+\/=]{20000,}",/);
  assert.match(src('05g_flow_voice_tension'), /"All cities saved! You are the world's hero!": '모든 도시를 구했어요! 당신은 세계의 영웅이에요!'/);
});

// Buildings: the collider is the outline you see, a frame's move is checked along its path, and a hit
// follows restitution and friction (no gliding). The pieces of PhysicsArena that do this, on their own.
function wallPhysics() {
  const code = fs.readFileSync(path.resolve(__dirname, '../../src/04_physics_and_fx.js'), 'utf8');
  const body = section(code, '      // A building collider.', '      spawnSinglePropAt(');
  return vm.runInNewContext('({ buildings: [], buildingGrid: {},\n' + body + '})', {});
}
const square = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z0, x1, z1, x1, z1, x0, z1, x0, z1, x0, z0];

test('a building outline collides inside its walls and leaves an arch passage open', () => {
  const P = wallPhysics();
  // an arch: two legs 4 m wide with a 6 m passage between them
  P.registerBuildingBox(0, 0, 14, 4, 20, { segs: new Float32Array([...square(-7, -2, -3, 2), ...square(3, -2, 7, 2)]) });
  const b = P.buildings[0];
  assert.ok(P.bldOverlap(b, -5, 0, 1), 'inside a leg');
  assert.ok(P.bldOverlap(b, 5, 0, 1), 'inside the other leg');
  assert.equal(P.bldOverlap(b, 0, 0, 1), null, 'the passage is open');
  assert.ok(P.bldOverlap(b, -2.5, 0, 1), 'touching a leg from the passage');
  const o = P.bldOverlap(b, -3.4, 0, 1);
  assert.ok(o.nx > 0.9 && o.pen > 1, 'pushed out of the leg toward the passage');
});

test('a wall hit stops a head-on ride, lets a graze keep its speed, and never adds speed', () => {
  const P = wallPhysics();
  const [hx, hz] = P.wallBounce(0, -30, 0, 1);                      // head-on at 30 m/s
  assert.ok(Math.abs(hx) < 1e-9 && hz > 0 && hz < 6.5, 'a small bounce back: ' + hz);
  const a = 10 * Math.PI / 180, [gx, gz] = P.wallBounce(30 * Math.cos(a), -30 * Math.sin(a), 0, 1);   // 10 degree graze
  assert.ok(Math.hypot(gx, gz) > 0.85 * 30 && gx > 0, 'a graze keeps most of its speed');
  for (let d = 5; d <= 90; d += 5) {
    const r = d * Math.PI / 180, [x, z] = P.wallBounce(20 * Math.cos(r), -20 * Math.sin(r), 0, 1);
    assert.ok(Math.hypot(x, z) <= 20 + 1e-9 && z >= 0, 'no speed gained, no push into the wall at ' + d);
  }
  assert.deepEqual([...P.wallBounce(5, 3, 0, 1)], [5, 3], 'moving away from the wall: untouched');
});

// Every landmark model collides with what it shows at a car's height (landmarkWallBoxes), and no
// horizon scenery stands where a ride can drive; the collision audit (tools/qa/collision_audit.py)
// checks both for every stage in a browser.
test('landmarks collide with what they show and horizon scenery keeps clear of the roads', () => {
  const w = src('05_openworld_signs_agents_items');
  assert.match(w, /let walls = landmarkWallBoxes\(built\.group\);/);
  assert.match(w, /clearHorizonFromRoads\(ROAD_REACH_MARGIN\);\n      const staticCityParts/);
  assert.ok(fs.existsSync(path.join(__dirname, 'collision_audit.py')));
});

test('WaterRescue retires its landing ring at run boundaries and never reuses a disposed ring', () => {
  const openworld = src('05_openworld_signs_agents_items');
  const retireCode = section(openworld, 'function disposeCityObjects(', 'function knitRoadNetwork(');
  const wrCode = section(boot, '    const WaterRescue = {', '    function presentFrame(');
  const releasesCode = section(boot, 'const RUN_RELEASES = [', '];');
  assert.ok(releasesCode.includes("'WaterRescue'"), 'WaterRescue must be registered in RUN_RELEASES');

  const disposed = [];
  class FakeGeo { constructor() { this.isBufferGeometry = true; this.disposed = 0; } dispose() { this.disposed++; disposed.push(this); } }
  class FakeMat { constructor() { this.disposed = 0; } dispose() { this.disposed++; disposed.push(this); } }
  class FakeObj {
    constructor() { this.children = []; this.parent = null; this.visible = true; this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; this.scale = { setScalar() {} }; }
    add(c) { if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c.parent === this) c.parent = null; }
    traverse(fn) { fn(this); this.children.forEach(c => c.traverse(fn)); }
  }
  class FakeMesh extends FakeObj { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } }
  const cityWorldGroup = new FakeObj();
  const app = { mode: 'driving', px: 10, pz: 20, py: 0, heading: 0, speed: 15, lang: 'en' };
  const ctx = {
    THREE: { RingGeometry: FakeGeo, MeshBasicMaterial: FakeMat, Mesh: FakeMesh, DoubleSide: 2 },
    cityWorldGroup, app,
    world: { edges: [{ ax: 0, az: 0, dx: 0, dz: 50, lenSq: 2500, isBridge: false }] },
    PhysicsArena: { vx: 0, vz: 0, vLat: 0, vy: 0, grounded: true },
    WaterSplashFX: { burst() {}, drive() {}, update() {}, _ring() {}, _emit() {} },
    FXPool: { addFloatingText() {}, spawnDriftPuff() {}, spawnShockwave() {} },
    SoundStudio: { playJumpSpring() {} },
    playerRoot: { position: { set() {} }, rotation: { y: 0 } },
    Set, Array, Math, Object
  };
  const WR = vm.runInNewContext(retireCode + '\n' + wrCode + '\nWaterRescue;', ctx);

  // 1. Start a water rescue; ring is created and attached to cityWorldGroup.
  WR.start({ waterDepth: 3.0 });
  const ring1 = WR.ring;
  assert.ok(ring1 && ring1.parent === cityWorldGroup && ring1.visible, 'ring attached and visible during rescue');

  // 2. Run boundary resets WaterRescue: ring is retired (disposed + detached) and state cleared.
  assert.equal(typeof WR.reset, 'function', 'WaterRescue must expose reset()');
  WR.reset();
  assert.equal(WR.ring, null, 'ring reference cleared on reset');
  assert.equal(WR.t, 0, 'timer cleared on reset');
  assert.equal(WR.from, null, 'from cleared on reset');
  assert.equal(WR.to, null, 'to cleared on reset');
  assert.equal(ring1.parent, null, 'ring detached from cityWorldGroup');
  assert.equal(ring1.geometry.disposed, 1, 'ring geometry disposed once');
  assert.equal(ring1.material.disposed, 1, 'ring material disposed once');

  // 3. After a city sweep disposes cityWorldGroup children, a subsequent start creates a fresh ring
  //    and calling reset() after an already-swept graph does not double-dispose.
  WR.start({ waterDepth: 3.0 });
  const ring2 = WR.ring;
  assert.notEqual(ring2, ring1, 'fresh ring created after reset');
  // Simulate buildCityOpenWorld sweeping and disposing cityWorldGroup directly.
  ring2.geometry.dispose(); ring2.material.dispose(); cityWorldGroup.remove(ring2);
  WR.reset();
  assert.equal(ring2.geometry.disposed, 1, 'no double-dispose after city sweep');
  assert.equal(ring2.material.disposed, 1, 'no double-dispose of material after city sweep');
  WR.start({ waterDepth: 3.0 });
  assert.notEqual(WR.ring, ring2, 'start never re-attaches a disposed ring');
  assert.equal(WR.ring.geometry.disposed, 0, 'new ring has live geometry');
});

test('MountSkills restores bike materials across stacked Ghost Weave and run boundaries', () => {
  const ps = src('05e_player_systems');
  const msCode = section(ps, '    const MountSkills = {', '    const PlayerCondition = {');
  const releasesCode = section(boot, 'const RUN_RELEASES = [', '];');
  assert.ok(releasesCode.includes("'MountSkills'"), 'MountSkills must be registered in RUN_RELEASES');

  const matA = { transparent: false, opacity: 1 };
  const matB = { transparent: true, opacity: 0.85 };
  const makeMount = (mats) => ({
    traverse(fn) { mats.forEach((m) => fn({ isMesh: true, material: m })); }
  });
  const app = { mode: 'driving', paused: false, phase: 'chase', mountId: 'bike', lang: 'en', boostGauge: 100, invulnTimer: 0, boostTimer: 0, telemetry: {} };
  const ctx = {
    app,
    MOUNT_SKILLS: { bike: { icon: '👻', ko: '유령 주행', en: 'GHOST WEAVE' }, car: { icon: '🔥', ko: '니트로 견인', en: 'NITRO TOW' } },
    MOUNTS: { bike: {}, car: {} },
    mountMeshes: { bike: makeMount([matA, matA, matB]), car: makeMount([]) },
    Parts: { core: () => 1 },
    RamCombo: { reset() {}, update() {} }, PhysicsArena: { grounded: true, vy: 0 },
    FXPool: { addFloatingText() {} },
    FeelFX: { flash: 0, flashColor: { setHex() {} }, boostStart() {}, rollTrauma: 0 },
    SoundStudio: { playUiConfirmSweep() {} },
    HQVoice: { say() {} },
    SfxBank: { play() {} },
    CoachTutorial: { notify() {} },
    document: { getElementById: () => null },
    restartAnim() {},
    world: { boss: null },
    Set, Math, Array, Object, performance: { now: () => 1000 }
  };
  const MS = vm.runInNewContext(msCode + '\nMountSkills;', ctx);

  // 1. Stacked Ghost Weave activation while already ghosting must keep original opacity/transparency.
  MS.activate(false);
  assert.equal(matA.transparent, true);
  assert.equal(matA.opacity, 0.42);
  MS.activate(false); // re-activated while ghostTimer > 0
  MS.update(10);      // ghostTimer expires
  assert.equal(matA.transparent, false, 'opaque bike material must return to transparent=false');
  assert.equal(matA.opacity, 1, 'opaque bike material must return to opacity=1');
  assert.equal(matB.transparent, true, 'originally transparent material keeps transparent=true');
  assert.equal(matB.opacity, 0.85, 'originally transparent material keeps original opacity');

  // 2. Run boundary reset restores bike materials even if app.mountId already changed, and clears timers.
  MS.activate(true);
  assert.equal(matA.opacity, 0.42);
  app.mountId = 'car';
  MS.reset();
  assert.equal(MS.ghostTimer, 0);
  assert.equal(MS.perfectT, 0);
  assert.equal(matA.transparent, false, 'reset restores bike material even after mount switch');
  assert.equal(matA.opacity, 1, 'reset restores bike opacity even after mount switch');
});

test('FinalDuel retires cached shard, heart and beam meshes at run boundaries and never reuses disposed ones', () => {
  const openworld = src('05_openworld_signs_agents_items');
  const retireCode = section(openworld, 'function disposeCityObjects(', 'function knitRoadNetwork(');
  const fdSrc = src('05q_final_duel');
  const fdCode = fdSrc;
  const releasesCode = section(boot, 'const RUN_RELEASES = [', '];');
  assert.ok(releasesCode.includes("'FinalDuel'"), 'FinalDuel must be registered in RUN_RELEASES');

  class FakeGeo { constructor() { this.isBufferGeometry = true; this.disposed = 0; } scale() { return this; } rotateX() { return this; } dispose() { this.disposed++; } }
  class FakeMat { constructor() { this.disposed = 0; this.opacity = 1; } dispose() { this.disposed++; } }
  class FakeObj {
    constructor() { this.children = []; this.parent = null; this.visible = true; this.userData = {}; this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; this.scale = { setScalar() {} }; this.matrix = {}; }
    add(...cs) { cs.forEach((c) => { if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); }); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c.parent === this) c.parent = null; }
    traverse(fn) { fn(this); this.children.forEach((c) => c.traverse(fn)); }
    updateMatrix() {}
  }
  class FakeMesh extends FakeObj { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } }
  class FakeInstancedMesh extends FakeMesh { constructor(g, m, n) { super(g, m); this.count = n; } setMatrixAt() {} setColorAt() {} }
  const cityWorldGroup = new FakeObj();
  const ctx = {
    THREE: {
      Group: FakeObj, Object3D: FakeObj, Mesh: FakeMesh, InstancedMesh: FakeInstancedMesh,
      OctahedronGeometry: FakeGeo, SphereGeometry: FakeGeo, TorusGeometry: FakeGeo, CylinderGeometry: FakeGeo, PlaneGeometry: FakeGeo,
      MeshStandardMaterial: FakeMat, MeshBasicMaterial: FakeMat,
      Color: class { setHex() {} }, AdditiveBlending: 2, DoubleSide: 2
    },
    cityWorldGroup,
    app: { mode: 'driving', px: 0, pz: 0, heading: 0, lang: 'en' },
    document: { getElementById: () => null },
    window: { removeEventListener() {} },
    Set, Array, Math, Object, performance: { now: () => 1000 }
  };
  const FD = vm.runInNewContext(retireCode + '\n' + fdCode + '\nFinalDuel;', ctx);
  FD._dims = () => ({ hd: 4, hw: 4, h: 10, k: 1 });
  FD._atmosphere = () => {};

  // 1. Allocate shard InstancedMesh, heart Group and beam Group in cityWorldGroup.
  FD._shardInit();
  FD._heartMake({ x: 0, z: 0, yaw: 0 }, 10);
  FD._beamShow(true, false);
  FD._beamShow(false, true); // hide beam mid-duel
  const sh1 = FD.sh, heart1 = FD.heart, beam1 = FD.beam;
  assert.ok(sh1 && sh1.im.parent === cityWorldGroup, 'shard mesh attached');
  assert.ok(heart1 && heart1.parent === cityWorldGroup, 'heart group attached');
  assert.ok(beam1 && beam1.parent === cityWorldGroup && beam1.visible === false, 'beam stays in cityWorldGroup hidden until cleanup');

  // 2. Run-boundary cleanup retires all three (disposed once + detached) and clears caches.
  FD.cleanup();
  assert.equal(FD.sh, null, 'sh cleared on cleanup');
  assert.equal(FD.heart, null, 'heart cleared on cleanup');
  assert.equal(FD.beam, null, 'beam cleared on cleanup');
  assert.equal(sh1.im.parent, null);
  assert.equal(sh1.im.geometry.disposed, 1, 'shard geometry disposed once');
  assert.equal(sh1.im.material.disposed, 1, 'shard material disposed once');
  assert.equal(heart1.parent, null);
  assert.equal(heart1.children[0].geometry.disposed, 1, 'heart geometry disposed once');
  assert.equal(beam1.parent, null);
  assert.equal(beam1.children[0].geometry.disposed, 1, 'beam geometry disposed once');

  // 3. Re-initializing after cleanup creates fresh live meshes (never reuses disposed ones).
  FD._shardInit();
  FD._heartMake({ x: 0, z: 0, yaw: 0 }, 10);
  FD._beamShow(true, false);
  assert.notEqual(FD.sh, sh1);
  assert.equal(FD.sh.im.geometry.disposed, 0);
  assert.notEqual(FD.heart, heart1);
  assert.notEqual(FD.beam, beam1);
});

test('smoothing moves the same share per second at any frame rate, and matches the 60 fps tuning', () => {
  const followK = vm.runInNewContext(src('02_wasm_and_audio').match(/function followK\([\s\S]*?\n    \}/)[0] + '; followK');
  for (const rate of [1.5, 6, 14, 30]) {
    assert.ok(Math.abs(followK(rate, 1 / 60) - rate / 60) < 1e-12, 'unchanged at 60 fps');
    // one second of following, at 20, 30, 60 and 144 fps, ends at the same place
    const after = (fps) => { let x = 0; for (let i = 0; i < fps; i++) x += (1 - x) * followK(rate, 1 / fps); return x; };
    const ref = after(60);
    for (const fps of [20, 30, 144]) assert.ok(Math.abs(after(fps) - ref) < 1e-9, `rate ${rate} at ${fps} fps`);
  }
  assert.equal(followK(90, 1 / 60), 1);
  assert.equal(followK(6, 0), 0);
});

test('no per-frame smoothing is written as Math.min(1, dt * rate) any more', () => {
  const files = fs.readdirSync(path.resolve(__dirname, '../../src')).filter((f) => f.endsWith('.js') && !f.startsWith('01b'));
  const left = [];
  for (const f of files) {
    const text = src(f.replace(/\.js$/, ''));
    for (const m of text.matchAll(/[^\n]*Math\.min\(1(?:\.0)?, *(?:dt|rawDt) \* [\w.]+\)[^\n]*/g)) left.push(f + ': ' + m[0].trim());
    for (const m of text.matchAll(/[^\n]*Math\.min\(1(?:\.0)?, *[\w.]+ \* (?:dt|rawDt)\)[^\n]*/g)) left.push(f + ': ' + m[0].trim());
  }
  // the only one left sets a starting value, not a smoothing step
  assert.deepEqual(left.filter((l) => !/sa = rawSteer \* Math\.min\(1, dt \* 5\.5\)/.test(l) && !/stepSpeed: \(cur, target, accel, dt\)/.test(l)), [],
    'use followK(rate, dt):\n' + left.join('\n'));
  assert.doesNotMatch(src('02_wasm_and_audio'), /wasmMath\.stepSpeed\(/, 'the car speed step uses stepToward');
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

test('City Drive plays its own travel tune in every city, and the city track comes back after', () => {
  const code = src('02_wasm_and_audio');
  const a = code.indexOf('      setCityBgmProfile(city) {'), b = code.indexOf('\n      },\n', a);
  const ctx = {
    app: { cityDrive: true, lang: 'ko' },
    CITY_BGM_PROFILES: { 'seoul-gwanghwamun': { asset: 'lyria_bgm_asia_neon', ko: '', en: '' }, 'paris-eiffel': { asset: 'lyria_bgm_euro_grand', ko: '', en: '' } },
    document: { getElementById: () => null }
  };
  const SS = vm.runInNewContext(`({ _cityMusic: null, activeBgmAssetKey: null, ready: false, bgmOn: true, muted: false, bgmMode: 'combat',
    audioEl: { paused: true, sets: 0, set src(v) { this._s = v; this.sets++; }, get src() { return this._s; }, play() { return Promise.resolve(); } },
    _musicFile(n) { return n; }, _ensureBgmPlaying() {},
    ${code.slice(a, b + '\n      },'.length)} })`, ctx);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assets/music/manifest.json'), 'utf8'));
  assert.ok(manifest.city_drive && fs.existsSync(path.resolve(__dirname, '../../assets/music', manifest.city_drive.file)));
  assert.ok(fs.existsSync(path.resolve(__dirname, '../../assets/music', manifest.city_drive.file.replace(/\.mp3$/, '.ogg'))), 'the app plays the Opus copy');
  SS._cityMusic = manifest;
  SS.setCityBgmProfile({ id: 'seoul-gwanghwamun' });
  assert.match(SS.audioEl.src, /city_drive\.mp3$/);
  SS.setCityBgmProfile({ id: 'paris-eiffel' });
  assert.equal(SS.audioEl.sets, 1, 'the same tune carries on from city to city');
  ctx.app.cityDrive = false;
  SS.setCityBgmProfile({ id: 'seoul-gwanghwamun' });
  assert.match(SS.audioEl.src, /seoul-gwanghwamun\.mp3$/);
  // the drive switches the tune when it starts and when it ends
  const flow = src('05g_flow_voice_tension');
  assert.match(section(flow, '      beginDrive() {', '      endDrive() {'), /SoundStudio\.setCityBgmProfile\(app\.activeCity\)/);
  assert.match(section(flow, '      endDrive() {', '      _driveSpots() {'), /app\.cityDrive = false;\s*SoundStudio\.setCityBgmProfile\(app\.activeCity\)/);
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

// The Titan's moves before it changes: a harness that runs FinalDuel's helpers on fake meshes.
function duelMoves() {
  const openworld = src('05_openworld_signs_agents_items');
  const retireCode = section(openworld, 'function disposeCityObjects(', 'function knitRoadNetwork(');
  class FakeGeo { constructor() { this.isBufferGeometry = true; this.disposed = 0; } scale() { return this; } rotateX() { return this; } dispose() { this.disposed++; } }
  class FakeMat { constructor() { this.disposed = 0; this.opacity = 1; this.color = { setHex() {} }; } dispose() { this.disposed++; } }
  class FakeObj {
    constructor() { this.children = []; this.parent = null; this.visible = true; this.userData = {}; this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.scale = { setScalar(v) { this.v = v; } }; }
    add(...cs) { cs.forEach((c) => { if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); }); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c.parent === this) c.parent = null; }
    traverse(fn) { fn(this); this.children.forEach((c) => c.traverse(fn)); }
  }
  class FakeMesh extends FakeObj { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } }
  const hurts = [];
  const ctx = {
    THREE: { Group: FakeObj, Object3D: FakeObj, Mesh: FakeMesh, RingGeometry: FakeGeo, CircleGeometry: FakeGeo, MeshBasicMaterial: FakeMat, DoubleSide: 2 },
    cityWorldGroup: new FakeObj(),
    app: { mode: 'driving', px: 0, pz: 40, py: 0, heading: 0, speed: 0, lang: 'en', mountId: 'car' },
    MOUNTS: { car: { radius: 1.2 } },
    FXPool: { spawnShockwave() {} }, FeelFX: { rollTrauma: 0 }, PhysicsArena: { camTrauma: 0 },
    SfxBank: { play() {} }, HQVoice: { say() {} }, SoundStudio: { ready: false },
    document: { getElementById: () => null }, window: { removeEventListener() {} },
    Set, Array, Math, Object, performance: { now: () => 1000 }
  };
  const followK = src('02_wasm_and_audio').match(/function followK\([\s\S]*?\n    \}/)[0];
  const FD = vm.runInNewContext(followK + '\n' + retireCode + '\n' + src('05q_final_duel') + '\nFinalDuel;', ctx);
  FD.cx = 0; FD.cz = 0; FD.R = 200; FD.form = 1; FD.car = null; FD.state = 'stalk';
  FD._tip = () => {}; FD._shardBurst = () => {}; FD._atmosphere = () => {};
  FD._hurt = (h, x, z, k, cause) => { hurts.push(cause); return true; };
  const b = { x: 0, z: 0, yaw: 0, life: { squashV: 0 } };
  // One frame of the leap as update() runs it: the state timer counts down, then the leap moves.
  const frame = (dt) => { FD.st -= dt; FD._updateLeap(b, dt, 0); };
  return { FD, b, app: ctx.app, hurts, frame, group: ctx.cityWorldGroup };
}

test('the Titan leaps onto where the racer is going and hurts only under its circle', () => {
  // standing still: the circle settles on the racer and the landing hits
  let h = duelMoves();
  h.FD._startLeap(h.b);
  assert.equal(h.FD.state, 'leapAim');
  let top = 0;
  for (let i = 0; i < 200 && h.FD.leap; i++) { h.frame(1 / 60); top = Math.max(top, h.FD.leap ? h.FD.leap.y : 0); }
  assert.ok(top > 15, 'a big jump, not a hop: ' + top);
  assert.deepEqual(h.hurts, ['leap']);
  assert.ok(Math.hypot(h.b.x - 0, h.b.z - 40) < 1, 'it came down where the racer stood');
  assert.equal(h.FD.leapMark.visible, false);
  assert.equal(h.FD.state, 'recover');
  assert.equal(h.FD.openBonus, true, 'a missed or landed leap leaves it open');

  // driving out of the circle once it has locked: no hit
  h = duelMoves();
  h.FD._startLeap(h.b);
  for (let i = 0; i < 200 && h.FD.leap; i++) {
    if (h.FD.leap.locked) h.app.px += 0.6;   // about 36 m/s sideways
    h.frame(1 / 60);
  }
  assert.deepEqual(h.hurts, [], 'out of the circle is out of reach');

  // driving straight on: the circle leads the racer, so speed alone is no escape
  h = duelMoves();
  h.app.speed = 20; h.app.heading = 0;
  h.FD._startLeap(h.b);
  for (let i = 0; i < 200 && h.FD.leap; i++) { if (!h.FD.leap.locked) h.app.pz += 20 / 60; h.frame(1 / 60); }
  assert.ok(Math.hypot(h.b.x - h.app.px, h.b.z - h.app.pz) < 12, 'it landed on the racer\'s path');
});

test('the Titan hops between attacks, both feet off the ground, and lands near the racer', () => {
  const h = duelMoves();
  h.FD._startHop(h.b, 40, 6);
  assert.ok(h.FD.hop, 'the walker hops');
  let top = 0, n = 0;
  while (h.FD.hop && n++ < 200) top = Math.max(top, h.FD._updateHop(h.b, 1 / 60, false));
  assert.ok(top > 3, 'it leaves the ground: ' + top);
  const d = Math.hypot(h.b.x - h.app.px, h.b.z - h.app.pz);
  assert.ok(d > 20 && d < 45, 'it lands round the racer: ' + d);
  // the car form does not hop, and an attack or a stun ends a hop in the air
  h.FD.car = {}; h.FD.hop = null; h.FD._startHop(h.b, 40, 6);
  assert.equal(h.FD.hop, null);
  h.FD.car = null; h.FD._startHop(h.b, 40, 6); h.FD.state = 'beamAim';
  assert.equal(h.FD._updateHop(h.b, 1 / 60, false), 0);
  assert.equal(h.FD.hop, null);
});

test('the Titan beam warns with a red fan over the arc, then sweeps it to the racer\'s left', () => {
  const h = duelMoves();
  const B = h.FD.BEAM;
  assert.ok(B.warn >= 1.2, 'time to see and hear the warning');
  assert.equal(B.dir, -1, 'facing the Titan, the racer sees the beam turn to their left');
  assert.ok(B.sweep > 1.2 && B.sweep < 1.8, 'a fixed arc of about 80 degrees');
  // the fan covers exactly [start, start + dir * sweep]
  h.FD._fanPose(h.b, 1, B.dir * B.sweep, 1, 0);
  assert.ok(h.FD.beamFan.visible && h.FD.beamFan.parent === h.group);
  assert.ok(Math.abs(h.FD.beamFan.rotation.y - (1 - B.sweep)) < 1e-9);
  h.FD._fanPose(null);
  assert.equal(h.FD.beamFan.visible, false);
  // fired from the update loop: starts on the racer's right, turns left at a fixed rate
  const upd = src('05q_final_duel');
  const fire = section(upd, "} else if (this.state === 'beamAim') {", "} else if (this.state === 'beam') {");
  assert.match(fire, /this\.beamYaw -= this\.beamDir \* this\.BEAM\.lead/);
  assert.match(fire, /_fanPose\(b, this\.beamYaw - this\.BEAM\.dir \* this\.BEAM\.lead, this\.BEAM\.dir \* this\.BEAM\.sweep/);
  assert.match(upd, /this\.beamYaw \+= this\.beamDir \* \(this\.BEAM\.sweep \/ \(this\.beamDur \|\| this\.BEAM\.dur\)\) \* dt/);
  assert.match(section(upd, "kind === 'beam') {", '} else if'), /this\._chargeUp\(this\.BEAM\.warn\)/);
});

test('the Titan leap circle, its shadow and the beam fan are released with the duel', () => {
  const h = duelMoves();
  h.FD._startLeap(h.b); h.FD._fanPose(h.b, 0, -1.5, 1, 0);
  const objs = [h.FD.leapMark, h.FD.leapShadow, h.FD.beamFan];
  h.FD._cancelAttack && h.FD._cancelAttack();
  assert.equal(h.FD.leap, null);
  assert.ok(objs.every((o) => !o.visible), 'an interrupted attack hides them');
  h.FD.cleanup();
  assert.ok(objs.every((o) => o.parent === null && o.geometry.disposed === 1 && o.material.disposed === 1));
  assert.equal(h.FD.leapMark, null); assert.equal(h.FD.beamFan, null);
});

// An incomplete or malformed recap must never abort settlement or poison
// the other device's valid statistics. Journey.snapshot owns all three sources.
for (const source of ['disk', 'memory', 'cloud']) {
  for (const [name, damaged] of [
    ['non-array order', {order: {'0':'city-2'}, mounts:{car:2}, rams:3}],
    ['invalid mixed entries', {order:['city-2',null,17,{},'city-2'], mounts:{car:2,bike:'bad'}, ride:{car:5,bike:-1}, losses:{'city-2':1,'city-3':'bad'}, rides:{'city-2':'bike','city-3':{}}, clutch:{id:'city-2',left:'bad'}, rams:3, sec:'bad'}],
    ['non-map counters', {order:['city-2'], mounts:'bad', ride:[7], losses:42, rides:[], clutch:3, rams:3, sec:-1}],
  ]) test('journey schema recovery: ' + source + ' / ' + name, () => {
    const local = new Map(), d = device({}, local);
    // A valid saved record from the current tour is merged with the damaged one.
    d.run('app.timeLeft=8; Journey.won(GLOBE_CITIES[1], false); Journey.lost("city-1")');
    if (source === 'disk') {
      local.set('globerun_journey_v1', JSON.stringify(damaged));
    } else if (source === 'memory') {
      d.run('Journey.s=' + JSON.stringify(damaged));
    } else {
      d.cloud._merge({journey:damaged});
    }
    d.run('Journey.tick(1); Journey.ram(); app.timeLeft=2; Journey.won(GLOBE_CITIES[0], false); Journey.lost("city-0"); Journey.flushPending()');
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.ok(s.order.includes('city-0'));
    assert.equal(s.order.includes('city-2'), name !== 'non-array order');
    assert.ok(s.order.every(id => typeof id === 'string'));
    assert.equal(new Set(s.order).size,s.order.length);
    assert.ok(s.mounts.car >= 2);
    assert.equal(s.rams,4);
    assert.ok(Number.isFinite(s.sec) && s.sec >= 1);
    assert.equal(s.clutch.id,'city-0');
    assert.equal(s.clutch.left,2);
    assert.equal(s.losses['city-0'],1);
    assert.equal(s.losses['city-1'],1);
    for (const k of ['mounts','ride','losses']) {
      assert.ok(Object.values(s[k]).every(v => Number.isFinite(v) && v >= 0));
      assert.ok(!Object.hasOwn(s[k],'0'));
    }
    assert.ok(Object.values(s.rides).every(v => typeof v === 'string'));
  });
}

for (const [label, remoteTour] of [['older', 100], ['equal', 200], ['newer', 300]]) {
  test('journey schema recovery: ' + label + ' cloud tour with offline and reload', async () => {
    const store = {}, local = new Map(), a = device(store, local);
    a.run('resetProgressForNewGame(200); app.timeLeft=8; Journey.won(GLOBE_CITIES[1],false)');
    await a.login();
    store.offline = true;
    driveJourney(a, 2);
    assert.equal(await a.cloud.flush(),false);
    store.offline = false;
    // Another device uploads a partial legacy document alongside intact statistics.
    store.data = {...store.data, revision:store.data.revision+1, newGameAt:remoteTour,
      journey:{order:'city-3', mounts:{bike:4}, ride:{bike:6}, losses:{'city-3':2}, clutch:{id:'city-3',left:'bad'}, rams:5, sec:6}};
    a.cloud.markDirty();
    assert.ok(await a.cloud.flush());
    const s = device({}, local).run('Journey.load()');
    assert.equal(s.order.includes('city-1'), label !== 'newer');
    assert.equal(s.mounts.bike, label === 'older' ? undefined : 4);
    assert.equal(s.rams,label === 'older' ? 2 : 5);
    assert.equal(s.clutch?.left,label === 'newer' ? undefined : 8);
    assert.equal(store.data.journey.rams,s.rams);
    assert.ok(await a.cloud.flush());
    assert.equal(device({},local).run('Journey.load().rams'),s.rams);
  });
}

// Parts owns the persisted level schema. A corrupt entry must not poison the
// price ledger or erase valid upgrades, regardless of which device supplied it.
for (const [label, invalid] of [
  ['non-numeric', 'bad'], ['out-of-range', 9], ['fractional', 1.5],
  ['negative', -1], ['boolean', true], ['object', {}], ['array', [3]], ['null', null]
]) {
  test('garage schema: boot ignores '+label+' levels but retains valid siblings', () => {
    const local = new Map([['globerun_parts_v1', JSON.stringify({
      engine: invalid, body: 2, ram: 1, retired: 3,
      core: {car: invalid, bike: 2, retired: 2}
    })]]);
    const d = device({}, local);
    assert.deepEqual(JSON.parse(d.run('JSON.stringify(Parts.state)')), {
      engine:0, body:2, ram:1, core:{car:0,bike:2,hippo:0,dino:0}
    });
    d.win('seoul', 20);
    assert.equal(d.run('Parts.spent()'), 13);
    assert.equal(d.run('Parts.balance()'), 7);
  });
  test('garage schema: same-tour snapshot ignores '+label+' remote and tab levels', () => {
    const local = new Map(), d = device({}, local);
    d.run('Parts.state.engine=2; Parts.state.core.car=1; Parts.state.core.bike=1');
    local.set('globerun_parts_v1', JSON.stringify({engine:invalid, ram:1, core:{car:invalid,bike:2}}));
    const remote = {engine:invalid,body:1,core:{car:invalid,hippo:1}};
    const next = JSON.parse(d.run('JSON.stringify(Parts.snapshot('+JSON.stringify(remote)+'))'));
    assert.deepEqual(next, {engine:2,body:1,ram:1,core:{car:1,bike:2,hippo:1,dino:0}});
    assert.equal(d.run('Parts.state.body'), 0, 'snapshot does not alter a live mount');
    d.run('Parts.merge('+JSON.stringify(remote)+')');
    assert.deepEqual(JSON.parse(local.get('globerun_parts_v1')), next);
    assert.equal(d.run('Parts.spent()'),19);
  });
}

test('garage schema: legacy numeric levels are normalized, not concatenated on purchase', () => {
  const local = new Map([['globerun_parts_v1', '{"engine":"2","core":{"bike":"1"}}']]);
  const d = device({}, local);
  assert.equal(d.run('Parts.lv("engine")'), 2);
  assert.equal(d.run('Parts.core("bike")'), 1);
  assert.equal(d.run('Parts.spent()'), 7);
  d.win('seoul',20); d.run('Trophies.checkState=()=>{}; savePbRecords()');
  assert.ok(d.run("Parts.buy('slot','engine',2)"));
  assert.equal(d.run('Parts.lv("engine")'), 3);
  assert.equal(d.run('Parts.spent()'), 11);
});

for (const delta of [-1,0,1]) {
  test('garage schema: malformed cloud levels cannot mix tours (remote delta '+delta+')', async () => {
    const local = new Map([['globerun_newgame_at','100'],['globerun_parts_v1','{"engine":2,"core":{"car":1}}']]);
    const store = {data:{newGameAt:100+delta,revision:1,parts:{engine:9,body:1,core:{car:"bad",bike:1}}}};
    const d = device(store,local);
    await d.login();
    assert.ok(d.cloud.synced());
    const expected = delta < 0 ? {engine:2,body:0,ram:0,core:{car:1,bike:0,hippo:0,dino:0}} :
      {engine:delta===0?2:0,body:1,ram:0,core:{car:delta===0?1:0,bike:1,hippo:0,dino:0}};
    assert.deepEqual(store.data.parts,expected);
    assert.deepEqual(JSON.parse(d.run('JSON.stringify(Parts.state)')),expected);
    const fresh=device(store,local); await fresh.login();
    assert.deepEqual(JSON.parse(fresh.run('JSON.stringify(Parts.state)')),expected);
    assert.ok(Number.isFinite(fresh.run('Parts.spent()')));
  });
}

test('garage schema: New Tour+ carries only valid paid parts and stars', () => {
  const local = new Map(), d = device({},local);
  d.win('seoul',20); d.run('Parts.state.engine=2; Parts.state.core.car=1; Parts.save(); savePbRecords()');
  local.set('globerun_parts_v1','{"engine":"bad","body":1,"core":{"car":5,"bike":1}}');
  d.startNewTourPlus();
  assert.deepEqual(JSON.parse(d.run('JSON.stringify(Parts.state)')), {
    engine:2,body:1,ram:0,core:{car:1,bike:1,hippo:0,dino:0}
  });
  assert.equal(d.run('Parts.earned()'),20);
  assert.equal(d.run('Parts.balance()'),9);
});

// Tour identity crosses a string-valued localStorage boundary and the
// Firestore document. Only a valid, canonical ID can label scoped progress.
for (const id of [90,100,200,'90','100','200',undefined]) {
  test('tour identity round trip on login, same-tour second tab and reload: '+JSON.stringify(id), async()=>{
    const expected=Math.max(100,Number(id)||0);
    const store={data:{revision:3,newGameAt:id,cleared:{remote:true},stars:{remote:3},records:{best:24}}};
    const local=new Map([['globerun_newgame_at','100']]);
    const a=device(store,local);
    a.win('local',2);a.app.records.best=30;a.run('savePbRecords()');
    await a.login();
    assert.equal(a.cloud.synced(),true);
    assert.equal(a.cloud.newGameAt,expected,'pinned tour must be numeric on every device');
    assert.equal(a.app.records.best,24,'lifetime best survives every tour comparison');
    assert.equal(!!a.app.clearedRegions.local,expected===100);
    assert.equal(!!a.app.clearedRegions.remote,Number(id)>=100);
    const b=device(store,local);
    assert.equal(b.cloud.newGameAt,expected);
    b.win('second',1);b.run('savePbRecords()');
    a.win('third',2);
    assert.equal(await a.cloud.flush(),true);
    assert.equal(store.data.newGameAt,expected);
    assert.equal(store.data.stars.second,1,'the same-tour second tab is included in the next upload');
    const reopened=device(store,local);await reopened.login();
    assert.equal(reopened.cloud.newGameAt,expected);
    assert.equal(reopened.app.cityStars.third,2);
    assert.equal(reopened.app.cityStars.second,1);
    assert.equal(reopened.app.records.best,24);
  });
}

for (const bad of [true,[],[200], 'invalid','1e3',1.5,Infinity,Number.MAX_SAFE_INTEGER+1]) {
  test('unidentifiable cloud tour never overwrites either save: '+String(bad)+' / '+typeof bad, async()=>{
    const remote={revision:2,newGameAt:bad,cleared:{remote:true},stars:{remote:3},records:{best:24}};
    const store={data:structuredClone(remote),offline:true};
    const local=new Map([['globerun_newgame_at','100']]);
    const a=device(store,local);
    a.win('local',2);a.app.records.best=30;a.run('savePbRecords()');
    await a.login();assert.equal(a.cloud.synced(),false);
    store.offline=false;
    assert.equal(await a.cloud.flush(),false,'an ambiguous tour cannot be admitted on reconnect');
    assert.deepEqual(store.data,remote,'do not overwrite unknown remote progress');
    assert.equal(a.cloud.newGameAt,100);
    assert.deepEqual({...a.app.cityStars},{local:2});
    assert.equal(JSON.parse(local.get('globerun_stars_v1')).local,2);
    assert.equal(a.app.records.best,30,'reject before applying even a partial snapshot');
    // A repaired remote ID can resume normal sync without losing either record.
    store.data={...remote,newGameAt:100,revision:3};
    assert.equal(await a.cloud.flush(),true);
    assert.deepEqual(store.data.stars,{local:2,remote:3});
    assert.equal(store.data.records.best,24);
    assert.equal(device(store,local).cloud.newGameAt,100);
  });
}
// A revision is monotonically increasing only for the lifetime of a document.
// A deleted/restored player document can reach the same revision again while
// another device is offline. Its actual snapshot must still participate in merging.
for (const [label,remoteId] of [['older',99],['equal',100],['newer',101]]) {
  for (const offline of [false,true]) {
    test('recreated cloud document with reused revision: '+label+' / offline='+offline, async () => {
      const store={}, a=device(store,new Map([['globerun_newgame_at','100']]));
      await a.login(); a.win('local',2); a.app.records.localBest=32; assert.equal(await a.cloud.flush(),true);
      const originalRevision=store.data.revision;
      // Recreate the document from a second device and let the normal write
      // path advance to the revision the first device last acknowledged.
      delete store.data;
      const b=device(store,new Map([['globerun_newgame_at',String(remoteId)]]));
      await b.login(); b.win('remote',3); b.app.records.remoteBest=25;
      assert.equal(await b.cloud.flush(),true); assert.equal(store.data.revision,originalRevision);
      a.win('late',1);
      if(offline) {store.offline=true; assert.equal(await a.cloud.flush(),false); store.offline=false;}
      assert.equal(await a.cloud.flush(),true);
      assert.equal(store.data.newGameAt,Math.max(100,remoteId));
      assert.deepEqual(store.data.stars,remoteId===101?{remote:3}:remoteId===100?{local:2,late:1,remote:3}:{local:2,late:1});
      assert.deepEqual(store.data.records,{localBest:32,remoteBest:25});
      const reopen=device(store); await reopen.login();
      assert.deepEqual({...reopen.app.cityStars},store.data.stars);
      assert.deepEqual({...reopen.app.records},store.data.records);
    });
  }
}

test('known cloud snapshot is still safe after a local New Tour+ and reordered Firestore fields',async()=>{
  const store={}, a=device(store,new Map([['globerun_newgame_at','100']]));
  await a.login(); a.win('city-0',3); assert.equal(await a.cloud.flush(),true);
  const original=store.data.revision;
  let merges=0; const merge=a.cloud._merge.bind(a.cloud); a.cloud._merge=d=>{merges++;return merge(d);};
  // Firestore read-back may reorder map keys and returns updatedAt as a timestamp.
  store.data=Object.fromEntries(Object.entries(store.data).reverse()); store.data.updatedAt={seconds:123,nanoseconds:456};
  a.startNewTourPlus(); assert.equal(await a.cloud.flush(),true);
  assert.equal(merges,0); assert.equal(store.data.revision,original+1);
  assert.ok(store.data.newGameAt>100); assert.deepEqual(store.data.stars,{'carry-tour':3});
});

test('a known cloud revision still needs a valid owning tour ID',async()=>{
  const local=new Map([['globerun_newgame_at','100']]),store={};
  const a=device(store,local);await a.login();assert.equal(a.cloud.synced(),true);
  const remote={...store.data,newGameAt:'invalid',cleared:{remote:true},stars:{remote:3}};
  store.data=structuredClone(remote); // malformed document, revision unchanged
  a.win('local',2);
  assert.equal(await a.cloud.flush(),false);
  assert.deepEqual(store.data,remote);
  assert.equal(a.cloud.newGameAt,100);
});

for(const [raw,expected] of [['0',0],['123',123],['123junk',0],['1e3',0],['-1',0],['9007199254740992',0]]) {
  test('local tour identity parser is shared before and after pinning: '+raw,()=>{
    const local=new Map([['globerun_newgame_at',raw]]),d=device({},local);
    assert.equal(d.cloud.newGameAt,expected);
    d.cloud.newGameAt=undefined;
    assert.equal(d.run('currentTourId()'),expected);
  });
}

test('SoundStudio routes the podium theme through the mixer, pauses it when BGM is turned off, and gates its ended callback', () => {
  const audioSrc = src('02_wasm_and_audio');
  const ssCode = audioSrc.slice(audioSrc.indexOf('const SoundStudio = {'));
  const cloudSrc = src('05h_cloud_save');
  const scopeCode = section(cloudSrc, 'const TourScope = {', '\n    const Gate');

  class FakeAudio {
    constructor() {
      this.src = '';
      this.preload = '';
      this.paused = true;
      this.ended = false;
      this.currentTime = 0;
      this._vol = 1;
      this._listeners = {};
    }
    get volume() { return this._vol; }
    set volume(v) { this._vol = v; }
    addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
    dispatch(ev) { (this._listeners[ev] || []).forEach((fn) => fn()); }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    canPlayType() { return ''; }
  }

  const routed = [];
  const musicBus = { id: 'musicBus' };
  const fakeCtx = {
    currentTime: 0,
    createMediaElementSource(el) {
      return { connect(node) { routed.push({ el, node }); return node; } };
    },
    createGain() {
      return {
        gain: { value: 1, setTargetAtTime(v) { this.value = v; } },
        connect(dest) { this.dest = dest; return dest; }
      };
    }
  };

  let gateOk = true;
  const ctx = {
    Audio: FakeAudio,
    HTMLMediaElement: { prototype: FakeAudio.prototype },
    Gate: { callback: () => gateOk },
    document: { getElementById: () => null },
    performance: { now: () => 1000 },
    setTimeout, clearTimeout, setInterval, clearInterval,
    Object, Array, Math, Number, String, Promise, Map, Set
  };

  const SS = vm.runInNewContext(scopeCode + '\n' + ssCode + '\nSoundStudio;', ctx);
  SS.ctx = fakeCtx;
  SS.musicBus = musicBus;
  SS.voiceBus = { id: 'voiceBus' };
  SS.masterGain = fakeCtx.createGain();
  SS.audioEl = new FakeAudio();
  SS.endingAudioEl = new FakeAudio();
  SS.ready = true;
  SS.bgmOn = true;
  SS.muted = false;

  // 1. Playing the podium theme routes _podiumEl through the WebAudio musicBus.
  SS.playPodiumTheme(true);
  const pod = SS._podiumEl;
  assert.ok(pod, '_podiumEl created');
  assert.equal(pod.__mixRouted, true, '_podiumEl must be routed through the WebAudio mixer');
  assert.equal(pod.__mixGain.dest, musicBus, '_podiumEl must connect to musicBus');
  assert.equal(pod.paused, false, 'podium theme starts playing');

  // 2. Turning BGM off pauses the podium theme immediately instead of letting it play on.
  SS.setBgmOn(false);
  assert.equal(pod.paused, true, 'setBgmOn(false) must pause _podiumEl');
  SS.setBgmOn(true);
  assert.equal(pod.paused, false, 'setBgmOn(true) resumes _podiumEl while podium mode is active');

  // 3. Muting also pauses/silences _podiumEl, and unmuting resumes it.
  SS.setMuted(true);
  assert.equal(pod.paused, true, 'setMuted(true) pauses _podiumEl');
  SS.setMuted(false);
  assert.equal(pod.paused, false, 'setMuted(false) resumes _podiumEl');

  // 4. ended callback respects Gate.callback() so a standby tab cannot restart combat BGM.
  gateOk = false;
  pod.ended = true;
  pod.dispatch('ended');
  assert.equal(SS.bgmMode, 'podium', 'ended callback must not switch BGM mode in a gated/standby tab');
  assert.equal(SS.audioEl.paused, true, 'combat BGM must stay paused in a gated/standby tab');

  gateOk = true;
  pod.dispatch('ended');
  assert.equal(SS.bgmMode, 'combat', 'ended callback restores combat BGM when admitted by Gate');
  assert.equal(SS.audioEl.paused, false, 'combat BGM resumes when podium ends in an active tab');
});

test('FinalDuel stops both the noise source and LFO oscillator when wind ends at run boundaries', () => {
  const fdSrc = src('05q_final_duel');
  const started = [], stopped = [];
  const makeNode = (kind) => ({
    kind,
    frequency: { value: 0 },
    Q: { value: 0 },
    gain: { value: 0, setTargetAtTime() {} },
    connect(dest) { return dest; },
    start() { started.push(kind); },
    stop(t) { stopped.push({ kind, t }); }
  });
  const fakeCtx = {
    currentTime: 10,
    sampleRate: 1000,
    destination: { id: 'dest' },
    createBuffer: () => ({ getChannelData: () => new Float32Array(4000) }),
    createBufferSource: () => makeNode('src'),
    createBiquadFilter: () => makeNode('bp'),
    createOscillator: () => makeNode('lfo'),
    createGain: () => makeNode('gain')
  };
  const ctx = {
    SoundStudio: { ctx: fakeCtx, sfxGain: { id: 'sfxGain' } },
    Float32Array, Math, Object, Array, Set, performance: { now: () => 1000 }
  };
  const FD = vm.runInNewContext(fdSrc + '\nFinalDuel;', ctx);

  FD._wind(true);
  assert.ok(FD._windNodes && FD._windNodes.src && FD._windNodes.lfo, 'wind creates both src and lfo');
  assert.deepEqual(started, ['src', 'lfo']);

  FD._wind(false);
  assert.equal(FD._windNodes, null, 'wind nodes cleared');
  assert.ok(stopped.some((s) => s.kind === 'src'), 'wind noise source must be stopped');
  assert.ok(stopped.some((s) => s.kind === 'lfo'), 'wind LFO oscillator must be stopped to avoid WebAudio leaks');
});

for (const tour of ['older','equal','newer']) {
  for (const recovery of ['online','offline then retry']) {
    test('core progress validates each incoming field during '+tour+' tour / '+recovery, async () => {
      const store={}, local=new Map([['globerun_newgame_at','100']]), a=device(store,local);
      a.win('seoul',3); a.app.records.seoul__car=30;
      a.run('savePbRecords()');
      store.data={revision:1,newGameAt:{older:99,equal:100,newer:101}[tour],
        cleared:{tokyo:true,paris:'false',rome:[]},
        stars:{tokyo:2,seoul:'not a number',paris:999,rome:1.5},
        records:{tokyo__car:20,seoul__car:true,paris__car:[1],rome__car:'2'}};
      store.offline=recovery!=='online';
      await a.login();
      if (store.offline) {
        assert.equal(a.cloud.synced(),false); assert.equal(a.app.cityStars.seoul,3);
        store.offline=false; assert.equal(await a.cloud.flush(),true);
      }
      const expectedCleared=tour==='older'?{seoul:true}:tour==='equal'?{seoul:true,tokyo:true}:{tokyo:true};
      const expectedStars=tour==='older'?{seoul:3}:tour==='equal'?{seoul:3,tokyo:2}:{tokyo:2};
      assert.deepEqual(store.data.cleared,expectedCleared);
      assert.deepEqual(store.data.stars,expectedStars);
      assert.deepEqual(store.data.records,{seoul__car:30,tokyo__car:20});
      const fresh=device(store); await fresh.login();
      assert.deepEqual({...fresh.app.records},{seoul__car:30,tokyo__car:20});
      assert.deepEqual({...fresh.app.cityStars},expectedStars);
      assert.equal(fresh.run('Parts.earned()'),Object.values(expectedStars).reduce((a,b)=>a+b,0));
    });
  }
}

for(const shape of ['array','scalar','valid']) {
  test('core progress refresh and cloud payload share map validation: '+shape,async()=>{
    const local=new Map([['globerun_newgame_at','100']]), store={}, a=device(store,local), b=device(store,local);
    a.win('seoul',3); a.app.records.seoul__car=30; a.run('savePbRecords()');
    const other=shape==='array' ? ['[1]','[true]','[3]'] : shape==='scalar' ? ['"7"','true','"3"'] : ['{"tokyo__car":20}','{"tokyo":true}','{"tokyo":2}'];
    ['globerun_boss_records_v7','globerun_cleared_v7','globerun_stars_v1'].forEach((key,i)=>local.set(key,other[i]));
    // B's acquisition of local progress and A's outgoing payload must agree,
    // even if the stored fields changed since they were opened.
    b.run('refreshStoredTourProgress()');
    const valid=shape==='valid';
    assert.deepEqual({...b.app.records},valid?{tokyo__car:20}:{});
    assert.deepEqual({...b.app.clearedRegions},valid?{tokyo:true}:{});
    assert.deepEqual({...b.app.cityStars},valid?{tokyo:2}:{});
    await a.login();
    assert.deepEqual(store.data.records,valid?{seoul__car:30,tokyo__car:20}:{seoul__car:30});
    assert.deepEqual(store.data.cleared,valid?{seoul:true,tokyo:true}:{seoul:true});
    assert.deepEqual(store.data.stars,valid?{seoul:3,tokyo:2}:{seoul:3});
  });
}

function tourPlusOfferDevice(finished) {
  const d=backDevice();
  d.run(`
    const timers=[]; setTimeout=(fn,ms)=>timers.push(ms);
    for(const id of ['optNewGameBtn','optTourPlusBtn','optBgmToggleBtn','optSfxToggleBtn','optRestartBtn','optExitBtn']) {
      nodes[id]=document.createElement();
      nodes[id].classList.toggle=function(k,on){if(on)this.add(k);else this.remove(k);};
    }
    function syncRandomTourLockUI(){}
    ${section(boot, 'function syncWorldTourProgressUI()', '// Best times are kept')}
    ${section(boot, 'function openOptionsModal()', '// Yes/no card')}
    { ${section(boot, "const ng = document.getElementById('optNewGameBtn');", "{ const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener")}
    CloudSave._merge({newGameAt:100, special:{finalBeaten:${finished},endingSeen:${finished}}});
    openOptionsModal();
  `);
  return d;
}

for(const incoming of ['older','equal','newer unfinished','newer finished']) {
  test('NEW TOUR+ eligibility refreshes in open options on '+incoming,()=>{
    const d=tourPlusOfferDevice(incoming!=='equal');
    const finished=incoming!=='newer unfinished';
    const id={older:99,equal:100,'newer unfinished':101,'newer finished':101}[incoming];
    d.cloud._merge({newGameAt:id,special:{finalBeaten:finished,endingSeen:finished}});
    assert.equal(d.run("nodes.optTourPlusBtn.classList.contains('hidden')"),!finished);
  });
}

test('NEW TOUR+ stale button cannot reset a newer unfinished tour',()=>{
  const d=tourPlusOfferDevice(true);
  d.cloud._merge({newGameAt:101,cleared:{tokyo:true},stars:{tokyo:3}});
  // A queued click from the previously visible offer must not act on the new tour.
  d.run("nodes.optTourPlusBtn.click(); if(nodes.confirmCard) nodes.confirmCard.querySelector('[data-c-yes]').click()");
  assert.equal(d.cloud.newGameAt,101);
  assert.equal(d.app.clearedRegions.tokyo,true);
  assert.equal(d.app.cityStars.tokyo,3);
  assert.equal(d.run("localStorage.getItem('globerun_tourplus')"),undefined);
  assert.equal(d.run('timers.includes(1200)'),false);
});

test('NEW TOUR+ confirmation on a finished current tour carries stars exactly once',()=>{
  const d=tourPlusOfferDevice(true);
  d.win('tokyo',3);
  d.run("nodes.optTourPlusBtn.click(); const yes=nodes.confirmCard.querySelector('[data-c-yes]').click; yes(); yes()");
  assert.ok(d.cloud.newGameAt>100);
  assert.deepEqual({...d.app.clearedRegions},{});
  assert.deepEqual({...d.app.cityStars},{'carry-tour':3});
  assert.equal(d.run("localStorage.getItem('globerun_tourplus')"),'1');
  assert.equal(d.run('timers.filter(ms=>ms===1200).length'),1);
});

test('NEW TOUR+ open confirmation cannot reset a newer completed tour',()=>{
  const d=tourPlusOfferDevice(true);
  d.run("nodes.optTourPlusBtn.click(); const yes=nodes.confirmCard.querySelector('[data-c-yes]').click");
  d.cloud._merge({newGameAt:101,cleared:{tokyo:true},special:{finalBeaten:true,endingSeen:true}});
  d.run('yes()');
  assert.equal(d.cloud.newGameAt,101);
  assert.equal(d.app.clearedRegions.tokyo,true);
  assert.equal(d.run('timers.includes(1200)'),false);
});

// SaveStore: version stamp, repair from the backup, newer-version guard (src/05h_cloud_save.js).
function saveStoreDevice(entries, before) {
  const m = new Map(entries);
  const ls = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k),
    key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
  const ctx = vm.createContext({ localStorage: ls, console, performance, setTimeout, clearTimeout, app: { lang: 'en' }, document: { getElementById: () => null } });
  const code = section(src('05h_cloud_save'), 'const TabLock = {', '    const CloudSave = {');
  const pre = before ? code.replace('    // A tab opened as a standby page', before + '\n    // A tab opened as a standby page') : code;
  const out = vm.runInContext(pre + '\n({ SaveStore, TabLock })', ctx);
  return Object.assign(out, { m, ls });
}

test('a save made before versioning is stamped as version 1 and kept as the backup', () => {
  const d = saveStoreDevice([['globerun_cleared_v7', '{"a":1}'], ['globerun_lang_v6', 'en'], ['globerun_tab_owner', '{"id":"x"}']]);
  assert.equal(d.SaveStore.stored, 1);
  assert.equal(d.m.get('globerun_save_v'), String(d.SaveStore.VERSION));
  const b = JSON.parse(d.m.get('globerun_save_backup'));
  assert.deepEqual(Object.keys(b.data), ['globerun_cleared_v7', 'globerun_lang_v6'], 'game data only: not the tab claim, the stamp or the backup');
  assert.equal(b.data.globerun_cleared_v7, '{"a":1}');
});

test('a value cut off mid-write is put back from the same tour\'s backup, and only then', () => {
  const backup = (tour) => JSON.stringify({ v: 1, at: 1, data: Object.assign({ globerun_cleared_v7: '{"a":1}', globerun_parts_v1: '{"p":2}' }, tour ? { globerun_newgame_at: tour } : {}) });
  let d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_newgame_at', '5'], ['globerun_cleared_v7', '{"a":1,"b'], ['globerun_save_backup', backup('5')]]);
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1}', 'restored');
  assert.ok(!d.m.has('globerun_parts_v1'), 'a value that is missing (New Game removed it) is not filled in');
  assert.deepEqual([...d.SaveStore.repaired], ['globerun_cleared_v7']);
  d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_newgame_at', '9'], ['globerun_cleared_v7', '[1,2'], ['globerun_save_backup', backup('5')]]);
  assert.ok(!d.m.has('globerun_cleared_v7'), 'a backup from another tour is not used: the broken value is dropped');
  d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_cleared_v7', '{bad'], ['globerun_lang_v6', 'en']]);
  assert.ok(!d.m.has('globerun_cleared_v7') && d.m.get('globerun_lang_v6') === 'en', 'no backup: only the broken value goes');
});

// SaveStore's same-tour backup is the only recovery owner on boot.
for (const [name, key, current, previous, tour, expected, repair] of [
  ['empty progress map', 'globerun_cleared_v7', '', '{"seoul":true}', '5', '{"seoul":true}', true],
  ['whitespace-only records', 'globerun_boss_records_v7', '   ', '{"seoul":12}', '5', '{"seoul":12}', true],
  ['invalid prefix in star map', 'globerun_stars_v1', 'broken', '{"seoul":3}', '5', '{"seoul":3}', true],
  ['invalid prefix in story queue', 'globerun_tourstory_v1', 'tr', '[{"city":"seoul"}]', '5', '[{"city":"seoul"}]', true],
  ['other tour cannot resurrect a map', 'globerun_cleared_v7', '', '{"seoul":true}', '6', undefined, true],
  ['intentionally removed map', 'globerun_cleared_v7', null, '{"seoul":true}', '5', undefined, false],
  ['valid newer local map', 'globerun_cleared_v7', '{"tokyo":true}', '{"seoul":true}', '5', '{"tokyo":true}', false],
  ['plain language setting', 'globerun_lang_v6', 'en', 'ko', '5', 'en', false],
  ['plain number setting', 'globerun_tourplus', '3', '2', '5', '3', false],
  // The save schema declares cleared_v7 as JSON, so an empty value is damage even when the backup is
  // unusable too: it goes, as a broken value with no backup does (it reads as no cities either way).
  ['declared JSON key with an unusable backup', 'globerun_cleared_v7', '', '{bad', '5', undefined, true],
]) {
  test('SaveStore structured backup recovery: ' + name, () => {
    const entries = [['globerun_save_v','1'], ['globerun_newgame_at',tour],
      ['globerun_save_backup', JSON.stringify({ v:1, data:{ globerun_newgame_at:'5', [key]:previous } })]];
    if (current !== null) entries.push([key,current]);
    const d = saveStoreDevice(entries);
    assert.equal(d.m.get(key), expected);
    assert.equal(JSON.parse(d.m.get('globerun_save_backup')).data[key], expected, 'next backup must preserve the repaired value too');
    assert.equal(d.SaveStore.repaired.includes(key), repair);
  });
}

// Rule 12: the declared container shape and scope control backup recovery,
// even if the broken value still happens to be syntactically valid JSON.
for (const [name, key, current, previous, tour, expected, repaired] of [
  ['cleared array', 'globerun_cleared_v7', '[]', '{"seoul-gwanghwamun":true}', '5', '{"seoul-gwanghwamun":true}', true],
  ['star scalar', 'globerun_stars_v1', '42', '{"seoul-gwanghwamun":3}', '5', '{"seoul-gwanghwamun":3}', true],
  ['parts null', 'globerun_parts_v1', 'null', '{"engine":2}', '5', '{"engine":2}', true],
  ['special boolean', 'globerun_special_v1', 'false', '{"done":{"bonus-escape":true}}', '5', '{"done":{"bonus-escape":true}}', true],
  ['story string', 'globerun_story_v1', '"opening"', '{"opening":1}', '5', '{"opening":1}', true],
  ['journey array', 'globerun_journey_v1', '[]', '{"rams":3}', '5', '{"rams":3}', true],
  ['mode scalar', 'globerun_mode_v1', '0', '{"id":"hard","picked":true}', '5', '{"id":"hard","picked":true}', true],
  ['radio queue object', 'globerun_tourstory_v1', '{}', '[3,7]', '5', '[3,7]', true],
  ['lifetime records after new tour', 'globerun_boss_records_v7', '{bad', '{"seoul-gwanghwamun__car":42}', '6', '{"seoul-gwanghwamun__car":42}', true],
  ['lifetime trophies after new tour', 'globerun_trophies_v1', 'null', '{"first":123}', '6', '{"first":123}', true],
  ['lifetime pace after new tour', 'globerun_pace_v1', '[]', '{"seoul-gwanghwamun__car":{"hp":[1000,500,0]}}', '6', '{"seoul-gwanghwamun__car":{"hp":[1000,500,0]}}', true],
  ['lifetime hints after new tour', 'globerun_hints', 'broken', '{"dash":1}', '6', '{"dash":1}', true],
  ['mode carries only lifetime marks from another tour', 'globerun_mode_v1', 'null', '{"id":"hard","picked":true,"tourMin":"hard","lastClear":"hard","cleared":{"hard":2}}', '6', '{"cleared":{"hard":2}}', true],
  ['other tour mode without lifetime marks', 'globerun_mode_v1', 'null', '{"id":"hard","picked":true}', '6', undefined, true],
  ['other tour progress never restored', 'globerun_cleared_v7', 'null', '{"seoul-gwanghwamun":true}', '6', undefined, true],
  ['wrong-shaped backup is not restored', 'globerun_parts_v1', '{bad', '[]', '5', undefined, true],
  ['missing lifetime key stays missing', 'globerun_hints', null, '{"dash":1}', '6', undefined, false],
  ['intentionally emptied radio queue', 'globerun_tourstory_v1', '[]', '[3,7]', '5', '[]', false],
  ['intentionally emptied map', 'globerun_cleared_v7', '{}', '{"seoul-gwanghwamun":true}', '5', '{}', false],
  ['device language unchanged', 'globerun_lang_v6', 'en', 'ko', '6', 'en', false],
]) {
  test('SaveStore backup schema and scope: ' + name, () => {
    const entries = [['globerun_save_v','1'], ['globerun_newgame_at',tour],
      ['globerun_save_backup', JSON.stringify({ v:1, data:{ globerun_newgame_at:'5', [key]:previous } })]];
    if (current !== null) entries.push([key,current]);
    const d = saveStoreDevice(entries);
    assert.equal(d.m.get(key), expected);
    assert.equal(JSON.parse(d.m.get('globerun_save_backup')).data[key], expected);
    assert.equal(d.SaveStore.repaired.includes(key), repaired);
    // Reload after the boot backup is replaced, not just the first recovered read.
    const again = saveStoreDevice([...d.m]);
    assert.equal(again.m.get(key), expected);
  });
}

test('a save from a newer version of the game is never changed, and nothing is saved over it', () => {
  const d = saveStoreDevice([['globerun_save_v', '99'], ['globerun_cleared_v7', '{"a":1']]);
  assert.equal(d.SaveStore.readOnly, true);
  assert.equal(d.m.get('globerun_save_v'), '99');
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1', 'not repaired either');
  assert.ok(!d.m.has('globerun_save_backup'));
  assert.equal(d.TabLock.canWrite(), false);
  d.ls.setItem('globerun_cleared_v7', '{}');
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1', 'game-data writes are refused');
  assert.equal(d.SaveStore.cloudDoc({ v: 100, cleared: {} }), null, 'nor is a newer cloud copy merged');
  assert.equal(d.SaveStore.newerCloud({ v: 100 }), true);
});

test('an older save is upgraded one step at a time, in order, then stamped', () => {
  const steps = [];
  const d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_x_v1', '{"n":1}']],
    "SaveStore.VERSION = 3; SaveStore.MIGRATIONS = { 2: (s) => { steps.push(2); s.set('globerun_x_v1', '{\"n\":2}'); }, 3: (s) => { steps.push(3); s.set('globerun_y', s.get('globerun_x_v1')); } }; const steps = []; SaveStore._steps = steps;");
  assert.deepEqual([...d.SaveStore._steps], [2, 3]);
  assert.equal(d.m.get('globerun_save_v'), '3');
  assert.equal(d.m.get('globerun_y'), '{"n":2}');
  d.SaveStore.CLOUD_MIGRATIONS = { 3: (doc) => Object.assign({}, doc, { up: true }) };
  assert.equal(d.SaveStore.cloudDoc({ v: 2 }).up, true, 'an older cloud copy is upgraded before it is merged');
  assert.equal(d.SaveStore.cloudDoc({ v: 3 }).up, undefined);
});

test('the cloud copy carries the save version; a newer one is not merged and not written over', () => {
  const cs = src('05h_cloud_save');
  assert.match(section(cs, '      _payload() {', 'updatedAt:'), /v: SaveStore\.VERSION,/);
  assert.match(section(cs, '      _merge(d) {', 'if (!d) return;'), /d = SaveStore\.cloudDoc\(d\);/);
  assert.match(section(cs, '      async _commit(session) {', 'tx.set(ref'), /if \(SaveStore\.newerCloud\(remote\)\) throw new Error\('newer_save'\);/);
  assert.match(cs, /else \{ SaveStore\.open\(\); TabLock\.captureBootSnapshot\(\); \}/, 'settled before any module reads, and before the boot snapshot');
});
