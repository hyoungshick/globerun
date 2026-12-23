// Shared fixture for the two-device save tests (moved from tools/qa/save_and_controls.cjs).
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
// Isolated game instances share a simulated Firestore document. No credentials or network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = file => fs.readFileSync(path.resolve(QA, '../../src', file + '.js'), 'utf8');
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

// The local journey buffer contains activity not yet reflected in the cloud.
// Explicit save boundaries persist it, including guests and already-synced users.
function driveJourney(d, n = 1) {
  d.run(`app.mode = 'driving'; app.paused = false; app.runTour = currentTourId();
    for (let i=0; i<${n}; i++) { Journey.tick(1); Journey.ram(); }`);
}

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

// The Gate rule applies equally to DOM click presses, even before the queued
// visibility/storage/context-loss notice arrives. A paused menu is interactive.
const clickBlockers = [
  ['visible', ''],
  ['hidden', 'document.hidden = true'],
  ['native background', 'Gate.nativeActive = false'],
  ['graphics lost', 'GfxTrouble.lost = true'],
  ['ownership lost', "window.addEventListener ||= () => {}; document.addEventListener ||= () => {}; TabLock.start(); localStorage.setItem(TabLock.KEY, 'other')"]
];

// Buildings: the collider is the outline you see, a frame's move is checked along its path, and a hit
// follows restitution and friction (no gliding). The pieces of PhysicsArena that do this, on their own.
function wallPhysics() {
  const code = fs.readFileSync(path.resolve(QA, '../../src/04_physics_and_fx.js'), 'utf8');
  const body = section(code, '      // A building collider.', '      spawnSinglePropAt(');
  return vm.runInNewContext('({ buildings: [], buildingGrid: {},\n' + body + '})', {});
}
const square = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z0, x1, z1, x1, z1, x0, z1, x0, z1, x0, z0];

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
    FXPool: { spawnShockwave() {} }, FeelFX: { rollTrauma: 0, tiers: [], feedback(t) { this.tiers.push(t); } }, PhysicsArena: { camTrauma: 0, halted: () => false },
    TourScope: { later() { return 0; } },
    SfxBank: { play() {} }, HQVoice: { say() {} }, SoundStudio: { ready: false },
    document: { getElementById: () => null }, window: { removeEventListener() {} },
    Set, Array, Math, Object, performance: { now: () => 1000 }
  };
  const followK = src('02_wasm_and_audio').match(/function followK\([\s\S]*?\n    \}/)[0];
  const travel = section(src('04_physics_and_fx'), '      travelSign() {', '      grounded:');
  const FD = vm.runInNewContext(followK + '\n' + retireCode + '\nObject.assign(PhysicsArena, {\n' + travel + '\n});\n' + src('05q_final_duel') + '\nFinalDuel;', ctx);
  FD.cx = 0; FD.cz = 0; FD.R = 200; FD.form = 1; FD.car = null; FD.state = 'stalk';
  FD._tip = () => {}; FD._shardBurst = () => {}; FD._shard = () => {}; FD._atmosphere = () => {}; FD.rolled = 0; FD._ringWave = () => { FD.rolled++; };
  FD._hurt = (h, x, z, k, cause) => { hurts.push(cause); return true; };
  const b = { x: 0, z: 0, yaw: 0, life: { squashV: 0 } };
  // One frame of the leap as update() runs it: the state timer counts down, then the leap moves.
  const frame = (dt) => { FD.st -= dt; FD._updateLeap(b, dt, 0); };
  return { FD, b, app: ctx.app, hurts, frame, group: ctx.cityWorldGroup };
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


module.exports = { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice };
