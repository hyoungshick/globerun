// node --test tools/qa/unit/feel.cjs
// feel tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');

test('each ride has one weakness of its own, and the pick screen says so', () => {
  const d=setup();
  d.run("app.phase='chase'; app.mode='driving'; app.superDashTimer=0");
  const gain=id=>d.run(`Object.assign(app,{mountId:'${id}',boostGauge:0}); MountSkills.gain(20); app.boostGauge`);
  assert.ok(gain('dino')<gain('car'),'the dino is soon out of breath');
  assert.deepEqual([gain('car'),gain('bike'),gain('hippo')],[20,20,20]);
  const M=d.run('MOUNTS');
  for (const id of ['car','hippo','dino']) assert.ok(M.bike.maxHearts<=M[id].maxHearts-2,'the bike goes down after a few hits');
  for (const id of ['car','bike','dino']) assert.ok(M.hippo.accel<M[id].accel*0.9 && M.hippo.turnRate<M[id].turnRate*0.95,'the hippo is slow off the mark and turns wide');
  assert.ok(M.car.offroadMult<Math.min(M.bike.offroadMult,M.hippo.offroadMult,M.dino.offroadMult),'the car suffers most on the grass');
  const weak=d.run('Object.values(MOUNT_SKILLS).map(s=>[s.weakKo,s.weakEn])');
  assert.equal(new Set(weak.map(String)).size,4);
  assert.match(d.run('MountPick._sync.toString()'),/weakKo/);
});

test('opening freeze skip cannot launch a city while backgrounded',()=>{
  const d=setup();
  d.run(`Chapter._build=silent;Chapter.shell={};Chapter.cover=0;FreezeCine._flakes=FreezeCine._sound=silent;app.continues=0;FreezeCine.play(()=>app.continues++);document.hidden=true`);
  const skip=d.get('freezeCineSkip');
  skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,0);
  assert.equal(d.run('FreezeCine.active'),true);
  d.run('document.hidden=false');skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,1);
});

test('hits are sized by one feedback tier table, in proportion, with short capped freezes', () => {
  const d = setup();
  d.run(`
    FeelFX.vibrate = silent; var seen = {};
    for (const t of ['light', 'medium', 'heavy', 'finisher']) {
      PhysicsArena.camTrauma = 0; PhysicsArena.hitStopTimer = 0; FeelFX.rollTrauma = 0;
      FeelFX.feedback(t);
      seen[t] = { trauma: PhysicsArena.camTrauma, roll: FeelFX.rollTrauma, stop: PhysicsArena.hitStopTimer };
    }
    PhysicsArena.hitStopTimer = 0; PhysicsArena.freeze(0.3); var capped = PhysicsArena.hitStopTimer;
    PhysicsArena.freeze(0.05); var kept = PhysicsArena.hitStopTimer;
  `);
  const seen = d.run('seen'), order = ['light', 'medium', 'heavy', 'finisher'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(seen[order[i]].trauma > seen[order[i - 1]].trauma, 'shake grows with the tier');
    assert.ok(seen[order[i]].stop >= seen[order[i - 1]].stop, 'and so does the freeze');
  }
  assert.equal(seen.light.stop, 0, 'a light bump never freezes play');
  assert.ok(seen.finisher.stop <= 0.15);
  assert.equal(d.run('capped'), 0.15, 'a freeze is capped at 0.15 s');
  assert.equal(d.run('kept'), 0.15, 'a shorter one does not cut a running freeze short');
  // the game's hit events go through it
  const fx = fs.readFileSync(path.resolve(QA, '../../src/05b_render_fx_and_feel.js'), 'utf8');
  for (const ev of ['impact(x, y, z, mag, colorStr) {', 'bossHit(b, x, y, z, isSuper, isFinal) {', 'hurt(amount) {'])
    assert.match(fx.slice(fx.indexOf(ev), fx.indexOf(ev) + 300), /this\.feedback\(/, ev);
});

test('a freeze is set only through PhysicsArena.freeze', () => {
  const files = fs.readdirSync(path.resolve(QA, '../../src')).filter((f) => f.endsWith('.js') && !f.startsWith('01b'));
  const writes = [];
  for (const f of files) {
    const text = fs.readFileSync(path.resolve(QA, '../../src', f), 'utf8');
    for (const m of text.matchAll(/[^\n]*hitStopTimer\s*(=|\+=)(?!=)[^\n]*/g)) writes.push(f + ': ' + m[0].trim());
  }
  // freeze() itself, and the resets at a stage start and a run boundary
  assert.deepEqual(writes.filter((w) => !/freeze\(sec\)|hitStopTimer = 0;/.test(w)), [], writes.join('\n'));
});

test('mobile fit: small controls get a 44 px hit area without changing how they look', () => {
  const html = fs.readFileSync(path.resolve(QA, '../../src/01_head_and_ui.html'), 'utf8');
  const block = html.slice(html.indexOf('/* ---- Mobile fit:'), html.indexOf('</style>', html.indexOf('/* ---- Mobile fit:')));
  assert.match(block, /width: max\(100%, var\(--tap-w, var\(--tap, 44px\)\)\); height: max\(100%, var\(--tap-h, var\(--tap, 44px\)\)\);/);
  for (const id of ['#hudPauseBtn', '#introSkipBtn', '#skipReplayBtn', '#trainingSkipBtn', '#cruiseSkipBtn', '#mpGo', '#shopCloseBtn', '#modalGlobeBtn', '#posterGarageBtn', '#optionsModal button'])
    assert.ok(block.includes(id), id + ' has the wider hit area');
});

test('a hit flash fades by the frame time of the canvas that draws it, so it cannot stay on the globe', () => {
  const phys = fs.readFileSync(path.resolve(QA, '../../src/04_physics_and_fx.js'), 'utf8');
  const code = phys.slice(phys.indexOf('    const ScreenFlash = {'), phys.indexOf('    const PhysicsArena = {'));
  let reduced = false;
  const SF = vm.runInNewContext(code + '; ScreenFlash', { Comfort: { flash: () => (reduced ? 0.2 : 1) } });
  const fills = [];
  const ctx = { save() {}, restore() {}, fillRect() { fills.push(this.globalAlpha); }, globalAlpha: 1, fillStyle: '' };
  SF.set(0.18, '#fde047');   // the winning ram's gold flash, set on the last frame of the run
  for (let i = 0; i < 10; i++) SF.draw(ctx, 844, 390, 1 / 60);   // globe frames: no physics update runs
  assert.equal(SF.alpha, 0, 'gone within a sixth of a second');
  assert.ok(fills.length >= 1 && fills.length < 10, 'drawn only while it lasts');
  SF.set(0.3, '#ef4444'); SF.set(0.1, '#fff');
  assert.equal(SF.hex, '#ef4444', 'a weaker flash does not replace a stronger one');
  SF.clear(); assert.equal(SF.alpha, 0);
  reduced = true; fills.length = 0; SF.set(0.3, '#fff'); SF.draw(ctx, 1, 1, 0);
  assert.ok(Math.abs(fills[0] - 0.06) < 1e-9, 'the reduce-flash option scales it');
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const overlay = boot.slice(boot.indexOf('function renderSpeedStreaksAndPopups('), boot.indexOf('if (FXPool.impactBursts2D.length > 0'));
  assert.match(overlay, /ScreenFlash\.draw\(ctx, cw\.width, cw\.height, _lensDt\);/);
  assert.doesNotMatch(phys + boot, /screenFlashAlpha|screenFlashHex/, 'no second copy of the flash state');
  assert.match(boot.slice(boot.indexOf('const RUN_RELEASES = ['), boot.indexOf('];', boot.indexOf('const RUN_RELEASES = ['))), /\['ScreenFlash', \(\) => ScreenFlash\.clear\(\)\]/);
});

test('the monster gauge drains by time, not by frames', () => {
  const at = fps => {
    const d=setup(), out=[];
    d.run('stepBossGauge(1,1/60); stepBossGauge(0.6,1/60)');
    for (const sec of [0.3,0.5,0.8]) { d.run(`for(let i=0;i<${Math.round(sec*fps)};i++) stepBossGauge(0.6,1/${fps})`); out.push(d.app.bossCanvasGhost); }
    return out;
  };
  const a=at(60);
  assert.equal(a[0],1,'the red chunk holds first');
  assert.ok(a[1]<0.95 && a[2]<a[1] && a[2]>0.6);
  for (const fps of [30,120]) at(fps).forEach((v,i)=>assert.ok(Math.abs(v-a[i])<0.03,`${fps} fps: ${v} against ${a[i]}`));
  assert.doesNotMatch(section('function renderSpeedStreaksAndPopups','function renderOpenWorldMinimap'),/- 0\.016\)|, 1 \/ 60\)/,'no fixed frame time in the overlay');
});

test('the off-screen monster badge keeps clear of the car and the road', () => {
  const d=setup();
  for (const [w,h] of [[844,390],[1280,720],[740,360]]) for (let a=-180;a<=180;a+=5) {
    const [x,y]=d.run(`radarSpot(${a}*Math.PI/180,${w},${h})`);
    assert.ok(Math.abs(x-w/2)>w*0.3,`${w}x${h} at ${a}: x ${x}`);
    assert.ok(y>h*0.4&&y<h*0.6);
  }
  assert.ok(d.run('radarSpot(1.5,800,400)')[0]<400,'to the left');
  assert.ok(d.run('radarSpot(-1.5,800,400)')[0]>400,'to the right');
  const side=d.run('radarSpot(3.1,800,400)[0]');
  assert.equal(d.run('radarSpot(-3.1,800,400)[0]'),side,'straight behind it does not jump from edge to edge');
});

// ---- people, monsters and hits move and give like things with weight

// One person walking: the leg angles give back where each foot is, and in stance it has to stay on its spot.
test('a walking person keeps the standing foot on its spot and bends its knees', () => {
  const d = setup();
  d.run(`{ const prevCreate=document.createElement; document.createElement=name=>name==='canvas'?{getContext:()=>({fillRect:silent,createRadialGradient:()=>({addColorStop:silent})})}:prevCreate(name); }`);
  for (const speed of [1.3, 3.1]) {
    const r = JSON.parse(d.run(`(() => {
      const p = PedFactory.build(4), ag = { rig: p.rig, phase: 0, speed: ${speed}, v: ${speed} }, dt = 1 / 60, v3 = new THREE.Vector3();
      let z = 0; const s = p.mesh.scale.x, prev = [null, null], slides = []; let knee = 0, elbow = 0, low = 9;
      for (let i = 0; i < 300; i++) {
        z += ${speed} * s * dt; p.mesh.position.set(0, 0, z); PedFactory.animate(ag, dt); p.mesh.updateMatrixWorld(true);
        const st = ${speed} > 2.4 ? 0.38 : 0.62;
        [p.rig.footL, p.rig.footR].forEach((f, k) => { const u = (ag.phase + k * 0.5) % 1; f.getWorldPosition(v3); low = Math.min(low, v3.y);
          if (i > 60 && u > 0.12 * st && u < 0.5 * st && prev[k] !== null) slides.push(Math.abs(v3.z - prev[k]) / (${speed} * s * dt)); prev[k] = (u > 0.1 * st && u < 0.5 * st) ? v3.z : null; });
        knee = Math.max(knee, p.rig.shinL.rotation.x); elbow = Math.min(elbow, p.rig.foreL.rotation.x);
      }
      slides.sort((a, b) => a - b);
      return JSON.stringify({ slide: slides[Math.floor(slides.length * 0.9)], n: slides.length, knee, elbow, low });
    })()`));
    assert.ok(r.n > 20 && r.slide < 0.1, speed + ' m/s: a standing foot slides at ' + r.slide + ' of the walking speed');
    assert.ok(r.knee > 0.7, 'the knee bends as the leg swings through: ' + r.knee);
    assert.ok(r.elbow < -0.2, 'the elbow is bent'); assert.ok(r.low > 0, 'no foot goes through the ground');
  }
});

test('people walk round a corner without a jump or a snap, and stop now and then', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    const E = (a, b) => { const A = world.nodes[a], B = world.nodes[b], dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz); return { a, b, ax: A.x, az: A.z, bx: B.x, bz: B.z, dx, dz, len, nx: -dz / len, nz: dx / len, halfW: 6 }; };
    world.nodes = [{ x: 0, z: 0, adj: [0, 1, 2] }, { x: 0, z: 90, adj: [0] }, { x: 90, z: 0, adj: [1] }, { x: -90, z: 0, adj: [2] }];
    world.edges = [E(0, 1), E(0, 2), E(0, 3)];
    app.px = 30; app.pz = 30; app.speed = 0;
    const out = { step: 0, turn: 0, rests: 0, edges: 0 };
    for (let k = 0; k < 6; k++) {
      const ap = { mesh: new THREE.Group(), edgeIdx: 0, dir: -1, side: k % 2 ? 1 : -1, t: 0.5, speed: 1.4 };
      let px, pz, py, was = 0, rested = false;
      for (let i = 0; i < 60 * 70; i++) {
        PedWalk.step(ap, 1 / 60, true);
        if (px !== undefined) { out.step = Math.max(out.step, Math.hypot(ap.x - px, ap.z - pz) * 60); out.turn = Math.max(out.turn, Math.abs(Math.atan2(Math.sin(ap.yaw - py), Math.cos(ap.yaw - py))) * 60); }
        px = ap.x; pz = ap.z; py = ap.yaw;
        if (ap.edgeIdx !== was) { out.edges++; was = ap.edgeIdx; }
        if (ap.rest > 0 && ap.v < 0.05) rested = true;
      }
      if (rested) out.rests++;
    }
    return JSON.stringify(out);
  })()`));
  assert.ok(r.edges >= 6, 'they do go on to the next street: ' + r.edges);
  assert.ok(r.step < 1.6, 'never faster than a walk, so no jump at a junction: ' + r.step);
  assert.ok(r.turn < 3.1, 'they turn at a human rate: ' + r.turn);
  assert.ok(r.rests >= 4, 'and stop to look about');
});

const skinFixture = `
  const g = new THREE.BoxGeometry(2, 1.6, 4, 16, 12, 32); g.userData.origPos = new Float32Array(g.attributes.position.array);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); mesh.userData.deformUnit = 1; mesh.position.y = 1;
  const body = new THREE.Group(); body.add(mesh); body.userData = { deformMeshes: [mesh] };
  BodySkin.fit(body, [mesh]);
  const P = g.attributes.position.array, O = g.userData.origPos, W = g.attributes.aWear.array;
  const moved = () => { let worst = 0, inward = 0, far = 0, worn = 0; for (let i = 0, j = 0; i < W.length; i++, j += 3) { const d = Math.hypot(P[j] - O[j], P[j + 1] - O[j + 1], P[j + 2] - O[j + 2]);
    worst = Math.max(worst, d); if (O[j] > 0.99) inward = Math.max(inward, O[j] - P[j]); if (O[j] < -0.9 || O[j + 2] < -1.4) far = Math.max(far, d, W[i] - 1); worn = Math.max(worn, W[i] - 1); } return { worst, inward, far, worn }; };`;
test('a hit dents a sculpted body where it lands and the way it came, up to a limit, and a repair undoes it', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { ${skinFixture}
    CrumpleEngine.deformVehicle(body, 1.2, 0.6, 1.5, 0.3, { x: -1, z: 0 }); const one = moved();
    for (let i = 0; i < 30; i++) CrumpleEngine.deformVehicle(body, 1.2, 0.6, 2.4, 0.9, { x: -1, z: 0 }); const many = moved();
    CrumpleEngine.repair(body, 0.5); const half = moved(); CrumpleEngine.repair(body, 1); const healed = moved();
    return JSON.stringify({ one, many, half, healed, max: 4 * CrumpleEngine.MAX, count: body.userData.crumpleCount }); })()`));
  assert.ok(r.one.inward > 0.12, 'the struck side is pushed in: ' + r.one.inward); assert.ok(r.one.worn > 0.4, 'its paint is torn');
  assert.equal(r.one.far, 0, 'the far side is untouched');
  assert.ok(r.many.worst <= r.max + 1e-4 && r.many.worst > r.one.worst, 'dents add up to a limit: ' + r.many.worst);
  assert.ok(r.half.worst < r.many.worst * 0.6); assert.ok(r.healed.worst < 1e-5 && r.healed.worn < 1e-5); assert.equal(r.count, 0);
});

test("the ride is dented by the hits it takes, mended by a heart, and new at the start of a run", () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { ${skinFixture}
    for (const k of Object.keys(mountMeshes)) delete mountMeshes[k];
    mountMeshes.car = body; app.mountId = 'car'; app.px = app.pz = 0; app.py = 0; app.heading = 0; app.hearts = 4; app.maxHearts = 5; app.elapsedSec = 3;
    FXPool.spawnMetalDebris = () => { flakes++; }; var flakes = 0;
    RideDamage.take(0, 2.1, 0, -1, 1.2, true); const hit = moved(); RideDamage.take(0, 2.1, 0, -1, 1.2); const same = moved();
    RideDamage.mend(0.5); const heart = moved(); RideDamage.mend(1); const fresh = moved();
    return JSON.stringify({ hit, same, heart, fresh, flakes, hearts: app.hearts }); })()`));
  assert.ok(r.hit.worst > 0.1 && r.flakes === 1, 'the nose caves in and paint flies'); assert.equal(r.same.worst, r.hit.worst, 'one blow reported twice dents once');
  assert.ok(r.heart.worst < r.hit.worst * 0.6 && r.heart.worst > 0.01); assert.ok(r.fresh.worst < 1e-5); assert.equal(r.hearts, 4, 'hearts are not its business');
  const src = fs.readFileSync(path.resolve(QA, '../../src/04_physics_and_fx.js'), 'utf8');
  assert.match(src, /CrumpleEngine\.deformVehicle\(b\.mesh, hitWorldX[^\n]+\n\s+RideDamage\.take\(hitWorldX/, 'ramming the monster dents the ride too');
});

test('the shake of a hit is on the picture only: every frame takes it off again', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    const mesh = new THREE.Group(); mesh.userData = {}; mesh.position.set(5, 1, 7); mesh.rotation.set(0, 0.4, 0.02);
    const b = { mesh, spec: {} }; app.mode = 'driving'; app.paused = false; app.heading = 0.3; playerRoot = new THREE.Group(); playerRoot.position.set(1, 0, 2); playerRoot.rotation.set(0, 0.3, 0);
    ImpactFeel.bump(b, 5, 7, 1, 0, 1); ImpactFeel.jolt(1, 0, 1);
    let far = 0, ride = 0, turns = 0, last = 0, clean = true, t = 0;
    for (let i = 0; i < 70; i++) { ImpactFeel.update(1 / 60); far = Math.max(far, Math.hypot(mesh.position.x - 5, mesh.position.z - 7)); ride = Math.max(ride, playerRoot.position.distanceTo(new THREE.Vector3(1, 0, 2)));
      const q = Math.sign(mesh.position.z - 7); if (q && q !== last) { turns++; last = q; } if (mesh.position.x !== 5 || playerRoot.position.x !== 1) t = i;
      ImpactFeel.restore(); if (mesh.position.x !== 5 || mesh.position.z !== 7 || mesh.rotation.z !== 0.02 || playerRoot.position.x !== 1 || playerRoot.rotation.x !== 0) clean = false; }
    return JSON.stringify({ far, ride, turns, clean, t }); })()`));
  assert.ok(r.far > 0.2 && r.far < 1.5, 'the monster is knocked: ' + r.far); assert.ok(r.ride > 0.08 && r.ride < 0.5, 'and so is the ride: ' + r.ride);
  assert.ok(r.turns >= 6, 'it rattles, not just moves: ' + r.turns); assert.ok(r.clean, 'nothing is left on after drawing'); assert.ok(r.t < 60, 'and it dies out within a second');
});

test('scrap flies off the panel that was hit, comes to rest on the road, and makes way for the next hit', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { FXPool.debris.length = 0;
    for (let i = 0; i < 30; i++) { const o = new THREE.Object3D(); o.material = { color: new THREE.Color() }; o.visible = false; FXPool.debris.push({ mesh: o, lump: i % 3 === 2, life: 0, rest: false }); }
    FXPool.spawnMetalDebris(0, 1.5, 0, 0xff0000, 0xffffff, 30, { x: 1, z: 0 }); const fwd = FXPool.debris.filter((q) => q.vx > 0).length;
    for (let i = 0; i < 90; i++) FXPool.update(1 / 60, 0);
    const lying = FXPool.debris.filter((q) => q.life > 0 && q.rest), y = Math.max(...lying.map((q) => q.mesh.position.y));
    FXPool.spawnMetalDebris(0, 1.5, 0, 0xff0000, 0xffffff, 6, { x: 1, z: 0 }); const up = FXPool.debris.filter((q) => q.life > 0 && !q.rest).length;
    FXPool.sweepDebris(); return JSON.stringify({ fwd, lying: lying.length, y, up, left: FXPool.debris.filter((q) => q.life > 0).length }); })()`));
  assert.ok(r.fwd >= 24, 'thrown the way the panel faces: ' + r.fwd); assert.ok(r.lying >= 12 && r.y < 0.2, 'most of it lies on the road: ' + r.lying);
  assert.ok(r.up >= 6, 'a new hit always has pieces to throw'); assert.equal(r.left, 0);
});

test('the monster turns with weight: its turning speed builds up instead of switching on', () => {
  const ai = fs.readFileSync(path.resolve(QA, '../../src/05_openworld_signs_agents_items.js'), 'utf8');
  const a = ai.indexOf('        const maxRate = 2.2'), code = ai.slice(a, ai.indexOf('        b.yaw = b._physYaw', a));
  assert.ok(a > 0, 'the damped turn is there');
  for (const fps of [30, 60, 120]) {
    const b = { _physYaw: 0, curSpd: 24 }, dt = 1 / fps, step = new Function('b', 'dt', 'let dy = Math.PI / 2 - b._physYaw;' + code);
    let last = 0, rate = 0, jerk = 0, over = 0, t = 0;
    for (let i = 0; i < fps * 3; i++) { const y = b._physYaw; step(b, dt); const w = (b._physYaw - y) / dt; jerk = Math.max(jerk, Math.abs(w - last) / dt); last = w; rate = Math.max(rate, w); over = Math.max(over, b._physYaw); if (Math.abs(b._physYaw - Math.PI / 2) > 0.05) t = i * dt; }
    assert.ok(jerk < 26, fps + ' fps: angular acceleration ' + jerk); assert.ok(rate <= 3.41 && over < Math.PI / 2 + 0.12 && t < 1.3, fps + ' fps: a right-angle turn is done in ' + t);
  }
});

test('one hit, one buzz: a weaker vibration right behind a stronger one is dropped', () => {
  const d = setup();
  assert.equal(d.run(`(() => { const got = []; navigator.vibrate = (p) => got.push(JSON.stringify(p)); FeelFX.time = 5; FeelFX._vibAt = 0; FeelFX._vibOn = 0;
    FeelFX.vibrate([0, 80, 30, 34]); FeelFX.vibrate(28); FeelFX.time = 5.05; FeelFX.vibrate([0, 35]); FeelFX.time = 5.4; FeelFX.vibrate(15); return got.join(' '); })()`), '[0,80,30,34] 15');
});

// Owner, 2026-12-25: the sound and the effects of a collision follow from its physics.
test('a collision is worked out once from its physics: energy, impulse, and what gives way', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const of = (h) => Impact.of(h), car = { a: 'metal', m1: 1.28 };
    return JSON.stringify({ wall: of({ ...car, b: 'stone', vn: 20 }), pair: of({ ...car, b: 'metal', m2: 1.28, vn: 20 }), slow: of({ ...car, b: 'stone', vn: 6 }), boost: of({ ...car, b: 'stone', vn: 20, boost: 2 }),
      soft: of({ a: 'soft', m1: 1.45, b: 'stone', vn: 20 }), graze: of({ ...car, b: 'stone', vn: 3, vt: 30, tx: 0, tz: 5 }), ks: [2, 5, 10, 20, 40, 80].map((vn) => of({ ...car, b: 'stone', vn }).k), yieldE: Impact.E_YIELD, ride: (app.mountId = 'hippo', Impact.ride()), ride2: (app.mountId = 'car', Impact.ride()) }); })()`));
  assert.ok(Math.abs(r.wall.E - 0.5 * 1.28 * 400) < 1e-6 && Math.abs(r.wall.J - 1.28 * 20) < 1e-6, 'a wall does not move: all of the ride\'s mass is in it');
  assert.ok(Math.abs(r.pair.E - 0.5 * 0.64 * 400) < 1e-6, 'two equal bodies share it: the reduced mass is half');
  assert.ok(Math.abs(r.boost.E - 2 * r.wall.E) < 1e-6);
  r.ks.forEach((k, i) => assert.ok(k >= 0 && k <= 1 && (!i || k >= r.ks[i - 1]), 'k rises with the speed: ' + r.ks)); assert.ok(r.ks[0] < 0.05 && r.ks[5] === 1);
  assert.ok(r.slow.E < r.yieldE && r.slow.crumple === 0 && r.wall.crumple > 0.3 && r.wall.E > r.yieldE, 'nothing buckles under the yield energy');
  assert.ok(r.soft.ring === 0 && r.soft.crumple === 0 && r.soft.contact === 'soft' && r.wall.contact === 'metal' && r.wall.ring > r.slow.ring);
  assert.ok(r.graze.glance > 0.9 && r.graze.scrape > 0.5 && r.wall.scrape === 0 && Math.abs(r.graze.tz - 1) < 1e-9);
  assert.deepEqual(r.ride, { m: 1.45, mat: 'soft' }); assert.equal(r.ride2.mat, 'metal');
});
test('what a collision shows follows from the same numbers: sparks off steel along the surface, dust off stone, scrap where metal gave way', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const sparks = [], smoke = [], scrap = [], rings = []; let snd = 0;
    SparkFX.burst = (x, y, z, hex, n, sp, o) => sparks.push({ n, sp, o }); SparkFX.flare = () => {}; FXPool.spawnDamageSmoke = () => smoke.push(1); FXPool.spawnGroundKick = (x, y, z, c, rad) => rings.push(rad);
    FXPool.spawnMetalDebris = (x, y, z, a, b, n, dir) => scrap.push({ n, dir }); SoundStudio.playImpact = () => { snd++; };
    const car = { a: 'metal', m1: 1.28, x: 3, z: 4, nx: 1, nz: 0 }, take = () => { const o = { sparks: sparks.slice(), smoke: smoke.length, scrap: scrap.slice(), rings: rings.slice() }; sparks.length = smoke.length = scrap.length = rings.length = 0; return o; };
    Impact.hit({ ...car, b: 'stone', vn: 5 }); const bump = take(); Impact.hit({ ...car, b: 'stone', vn: 30 }); const hard = take();
    Impact.hit({ ...car, b: 'stone', vn: 4, vt: 30, tx: 0, tz: 30 }); const graze = take(); Impact.hit({ a: 'soft', m1: 1.45, b: 'wood', vn: 20, x: 1, z: 1, nx: 1, nz: 0 }); const soft = take();
    Impact.hit({ ...car, b: 'stone', vn: 30, fx: false }); const quiet = take();
    FeelFX.time = 50; const k1 = Impact.hit({ ...car, b: 'stone', vn: 9, key: 'wall', gap: 0.25 }); FeelFX.time = 50.1; const k2 = Impact.hit({ ...car, b: 'stone', vn: 9, key: 'wall', gap: 0.25 }); FeelFX.time = 50.4; const k3 = Impact.hit({ ...car, b: 'stone', vn: 9, key: 'wall', gap: 0.25 });
    FeelFX.time = 1; const k4 = Impact.hit({ ...car, b: 'stone', vn: 9, key: 'wall', gap: 0.25 });
    return JSON.stringify({ bump, hard, graze, soft, quiet, keyed: [!!k1, !!k2, !!k3, !!k4], snd }); })()`));
  assert.ok(r.hard.sparks[0].n > r.bump.sparks[0].n * 3 && r.hard.sparks[0].sp > r.bump.sparks[0].sp * 1.8, 'more and faster sparks the harder steel is struck');
  assert.ok(r.hard.scrap.length === 1 && r.hard.scrap[0].n >= 10 && r.hard.scrap[0].dir.x === 1 && r.bump.scrap.length === 0, 'scrap only where metal buckled, thrown off the wall');
  assert.ok(r.hard.smoke > r.bump.smoke && r.hard.rings.length === 1 && r.bump.rings.length === 0, 'dust by the weight that landed');
  assert.ok(r.graze.sparks[0].o.dirZ > r.graze.sparks[0].o.dirX * 1.5, 'a graze throws its sparks along the wall, the way the ride slid');
  assert.ok(r.soft.sparks.length === 0 && r.soft.scrap.length === 0 && r.soft.smoke > 0, 'a hippo on a tree: dust, no sparks, no scrap');
  assert.deepEqual([r.quiet.sparks.length, r.quiet.smoke, r.quiet.scrap.length], [0, 0, 0]);
  assert.deepEqual(r.keyed, [true, false, true, true], 'a keyed collision repeats no faster than its gap, and a clock that starts again does not block it');
});

test('a journey under way shows its ice from the first frame of the title; it spreads on screen only in the freeze cinematic', () => {
  const globe = (seen, cleared, title) => {
    const d = setup();
    d.run(`var U = { uCover: {value: 0}, uTime: {value: 0}, uMelt: {value: 0}, uC: {value: []}, uFx: {value: 0}, uRing: {value: -1}, uSweep: {value: -9}, uB: {value: []}, uThaw: {value: -1}, uThawC: {value: {}}, uGlow: {value: 0} };
      for (let i = 0; i < 20; i++) { U.uC.value.push({w: -1}); U.uB.value.push(-1); }
      EndingResume.update = AfterEnding.update = silent; var shatters = 0;
      Object.assign(Chapter, { _build: silent, _shardTick: silent, _shatter() { shatters++; }, shell: { visible: false, material: { uniforms: U } }, _snap: true, cover: 0, _last: 0,
        melt: new Array(Chapter._cities().length).fill(0), burst: new Array(Chapter._cities().length).fill(-1) });
      app.mode = 'globe'; SpecialStages.state = { finalBeaten: false };
      Story.seenMap = ${JSON.stringify(seen)}; app.clearedRegions = {}; ${cleared} ; TitleIntro.active = ${title};
      Chapter.update(1);`);
    return d;
  };
  const one = 'app.clearedRegions[GLOBE_CITIES[0].id] = true;';
  let d = globe({ opening: 1 }, one, true);
  assert.equal(d.run('Chapter.cover'), 1, 'iced on the title');
  assert.equal(d.run('Chapter.melt[0]'), d.run('Chapter.MELT'), 'the freed city is already thawed');
  d.run('TitleIntro.active = false; Chapter.update(1.05); Chapter.update(1.1)');
  assert.equal(d.run('Chapter.cover'), 1, 'and it does not freeze again in the lobby');
  assert.equal(d.run('shatters'), 0);
  // a new player: no ice until the story, then the cinematic owns the spread
  d = globe({}, '', true);
  assert.equal(d.run('Chapter.cover'), 0);
  d.run('TitleIntro.active = false; Chapter.update(1.05); Story.seenMap = { opening: 1 }; FreezeCine.active = true; FreezeCine.t = 1.5; Chapter.update(1.1)');
  assert.ok(d.run('Chapter.cover') > 0 && d.run('Chapter.cover') < 0.7, 'spreading');
  // progress that arrives from the cloud is shown as it stands, with no city shattering again
  d = globe({}, '', false);
  d.run(`Story.seenMap = { opening: 1 }; ${one} Chapter.update(1.1); Chapter.update(1.15)`);
  assert.deepEqual([d.run('Chapter.cover'), d.run('Chapter.melt[0]') === d.run('Chapter.MELT'), d.run('shatters')], [1, true, 0]);
  // a city won here still shatters its ice
  d.run('app.clearedRegions[GLOBE_CITIES[1].id] = true; Chapter.update(1.2)');
  assert.equal(d.run('shatters'), 1);
});

test('a push that runs its length throws the monster off; one broken off early does not', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { let sounds = 0; Impact.hit = () => { sounds++; return { mag: 1, crumple: 0 }; };
    FeelFX.bossHit = ImpactFeel.bump = PhysicsArena.addImpactFeedback = FXPool.spawnGroundKick = () => {};
    const go = (ticks) => { sounds = 0; const b = { x: 0, z: 10, hitR: 4, spec: app.activeCity.boss, knockVx: 0, knockVz: 0 };
      app.px = 0; app.pz = 5; app.speed = 30; PhysicsArena.impVx = PhysicsArena.impVz = 0; PhysicsArena.grind = { t: 0, ticks, next: 0 }; PhysicsArena._endGrind(b);
      return { knock: b.knockVz, back: PhysicsArena.impVz, sounds, over: PhysicsArena.grind }; };
    return JSON.stringify({ full: go(5), early: go(1) }); })()`));
  assert.ok(r.full.knock > 15 && r.full.back < -12 && r.full.sounds === 1, 'the monster flies on, the ride springs back, with one heavy crash: ' + JSON.stringify(r.full));
  assert.ok(r.early.knock === 0 && r.early.sounds === 0); assert.equal(r.full.over, null);
});

test('the hunt heats up behind the monster at speed, tightens the chase, and ends with the run', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { app.mode = 'driving'; app.phase = 'chase'; app.paused = false; app.px = app.pz = 0; app.heading = 0; app.speed = 40; app.timeLeft = 50; app.hearts = 3;
    const at = (x, z) => { world.boss = { x, z, mesh: {}, hp: 90, maxHp: 100 }; return TensionFX._hunting(); };
    const o = { near: at(0, 16), mid: at(0, 32), far: at(0, 60), behind: at(0, -16) }; app.speed = 5; o.slow = at(0, 16); app.speed = 40;
    at(0, 16); for (let i = 0; i < 120; i++) TensionFX.update(1 / 60); o.lvl = TensionFX.hunt; o.draft = TensionFX.draftMult(); TensionFX.reset(); o.after = TensionFX.draftMult(); return JSON.stringify(o); })()`));
  assert.ok(r.near > 0.9 && r.mid > 0.3 && r.mid < r.near && r.far === 0 && r.behind === 0 && r.slow === 0, JSON.stringify(r));
  assert.ok(r.lvl > 0.85 && r.draft > 1.02 && r.draft <= 1.03, 'the wake is a few per cent, no more'); assert.equal(r.after, 1);
});

// Owner, 2026-12-25: a monster caved in like a can on the first ram. A dent goes only as deep as the damage so far allows.
test('sound steel takes a shallow knock, a beaten body gives way', () => {
  const d = setup();
  const r = JSON.parse(d.run(`JSON.stringify([0, 0.1, 0.5, 1, 2].map((v) => CrumpleEngine.give(v)))`));
  assert.ok(r[0] <= 0.25 && r[1] < 0.35 && r[2] > r[1] && r[3] === 1 && r[4] === 1, r.join(' '));
  assert.ok(d.run('CrumpleEngine.MAX') <= 0.1);
});

test('a monster shows its damage in steps, at the places it was hit, and the Titan shows none of it', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const puffs = []; FXPool.spawnDamageSmoke = (x, y, z, c, l, o) => puffs.push({ x, z, c, o }); FXPool.spawnMetalDebris = SparkFX.burst = () => {};
    app.mode = 'driving'; app.px = app.pz = 0;
    const make = (isFinal) => { const mesh = new THREE.Group(), chassis = new THREE.Group(); mesh.add(chassis); mesh.userData = { chassis, deformMeshes: [] }; return { mesh, x: 0, z: 0, yaw: 0, hp: 100, maxHp: 100, curSpd: 20, spec: { isFinal } }; };
    const run = (b, hp) => { b.hp = hp; MonsterWounds.mark(b, { x: 1.5, y: 1.4, z: -2 }, 0.1); puffs.length = 0; for (let i = 0; i < 60; i++) MonsterWounds.update(b, 1 / 60); return { n: puffs.length, bits: b.wounds ? b.wounds.bits.length : 0, places: b.wounds ? b.wounds.list.length : 0, at: puffs[0] || null }; };
    const b = make(false), out = { fresh: run(b, 90), wisp: run(b, 75), smoke: run(b, 55), dark: run(b, 30), fire: run(b, 12), titan: run(make(true), 12) };
    const z0 = b.mesh.position.y; for (let i = 0; i < 90; i++) MonsterWounds.lay(b, 1 / 60); const laid = ImpactFeel._on.length; ImpactFeel.restore(); out.laid = laid; out.back = b.mesh.position.y === z0 && b.mesh.rotation.z === 0;
    return JSON.stringify(out); })()`));
  assert.ok(r.fresh.n === 0 && r.fresh.bits === 0, 'the first tenth: dents and scratches only');
  assert.ok(r.wisp.n > 0 && r.wisp.n < r.smoke.n && r.smoke.n < r.dark.n && r.dark.n <= r.fire.n, 'more smoke step by step: ' + [r.wisp.n, r.smoke.n, r.dark.n, r.fire.n]);
  assert.ok(Math.abs(r.wisp.at.x - 1.5) < 0.01 && Math.abs(r.wisp.at.z + 2) < 0.01, 'it comes from where it was hit');
  assert.deepEqual([r.wisp.bits, r.smoke.bits, r.fire.bits], [0, 1, 2]); assert.equal(r.fire.places, 1, 'the same place hit again is one wound');
  assert.ok(r.titan.n === 0 && r.titan.bits === 0);
  assert.ok(r.laid > 0 && r.back, 'the sag is only laid on for the drawing');
});

test('the rider has weight: into the bend, tucked in a dash, thrown by a blow, and the same at any frame rate', () => {
  const d = setup();
  const r = JSON.parse(d.run(`JSON.stringify((() => {
    const base = { mount: 'hippo', steer: 0, speed: 20, dash: false, grounded: true, vy: 0, heading: 0, ix: 0, iz: 0 };
    const go = (fps, sec, over, first) => { const ud = {}; if (first) RiderBody.step(ud, 1 / fps, Object.assign({}, base, first)); else RiderBody.step(ud, 1 / fps, base);
      ud.trunk.speed = 20; let s; for (let i = 0; i < Math.round(sec * fps); i++) s = RiderBody.step(ud, 1 / fps, Object.assign({}, base, over)); return { roll: s.roll, pitch: s.pitch, rise: s.rise, twist: s.twist }; };
    return { left: go(60, 1.2, { steer: 1 }), right: go(60, 1.2, { steer: -1 }), slow: go(20, 1.2, { steer: 1 }), dash: go(60, 1.2, { dash: true }),
      air: go(60, 0.5, { grounded: false, vy: 4 }), blow: go(60, 0.12, { ix: 12 }), settled: go(60, 4, { ix: 12 }), land: go(60, 0.08, {}, { grounded: false, vy: -8 }) };
  })())`));
  assert.ok(r.left.roll < -0.2 && r.right.roll > 0.2, 'leans into the bend');
  assert.ok(Math.abs(r.left.roll - r.slow.roll) < 0.03 && Math.abs(r.left.twist - r.slow.twist) < 0.03, 'the same on a slow phone');
  assert.ok(r.dash.pitch > 0.12, 'tucks in for a dash');
  assert.ok(r.air.rise > 0.05, 'off the seat in the air');
  assert.ok(r.land.rise < 0, 'sinks into a landing');
  assert.ok(Math.abs(r.blow.roll) > 0.08, 'a blow from the side throws it');
  assert.ok(Math.abs(r.settled.roll) < 0.01 && Math.abs(r.settled.pitch) < 0.01, 'and it sits up again');
});

test('the MAX dash is a gear of its own that can still be steered: above the dash, 10% under the old top', () => {
  const d = setup(), M = d.run('MOUNTS');
  const old = { car: 342, bike: 312, hippo: 316, dino: 328 };
  for (const id of Object.keys(old)) {
    assert.ok(Math.abs(M[id].superBoostKmh / old[id] - 0.9) < 0.005, id + ' runs its MAX dash 10% slower than before (owner, 2026-12)');
    // full engine parts lift the plain dash; the MAX dash must stay the faster one
    d.run(`app.mountId='${id}'; Parts.SLOTS.forEach(k=>{Parts.state[k]['${id}']=3}); Parts.applyMount()`);
    assert.ok(d.run(`MOUNTS['${id}'].superBoostKmh > MOUNTS['${id}'].boostKmh * 1.1`), id + ': the MAX dash stays above the dash, with every part fitted');
    assert.ok(M[id].warpKmh > M[id].superBoostKmh);
  }
});
