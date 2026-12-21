// node --test tools/qa/unit/gpu.devices.cjs
// gpu tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


test('buffered ram and ride totals add across same-tour tabs before quiet saves', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  // Each tab drives for one second and lands a ram from its own cached state.
  for (const d of [a,b]) d.run('Journey.tick(1); Journey.ram()');
  a.run('Journey.save(true)'); b.run('Journey.save(true)');
  const s = device({}, local).run('Journey.load()');
  assert.equal(s.rams, 2); assert.equal(s.sec, 2); assert.equal(s.ride.car, 2);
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


test('restarting an unfinished run persists the previous run’s buffered journey before loading', async () => {
  const local = new Map(), d = transitionDevice(local);
  driveJourney(d, 2);
  const load = d.run('launchDiveIntoCity()');
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
  d.app.ready(); await load;
  assert.equal(d.app.mode, 'diving');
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
