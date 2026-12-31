// node --test tools/qa/unit/world_camera.cjs
// world camera tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');

test('first-run last stand is a rescue, not a terminal collision',()=>{
  const d=collisionFrame('hurdle',true,1000,
    'FirstRun.standOk=()=>true; FirstRun._lastStandUsed=false; FirstRun.callout=silent; FirstRun.tryLastStand=()=>{app.hearts=1;app.invulnTimer=2.5;return true;};');
  assert.equal(d.app.mode,'driving'); assert.equal(d.app.hearts,1);
  assert.equal(d.app.boxSpins,1); assert.ok(d.app.collisionTail);
});
for (const lethal of [true,false]) {
  test('hippo landing runs collision physics only if the boss survives: '+lethal, () => {
    const d=terminalFrame();
    d.run(`
      app.mountId='hippo'; app.py=.05; PhysicsArena.grounded=false;
      PhysicsArena.vy=-10; PhysicsArena.hippoSlamArmed=true;
      world.boss.hp=${lethal?10:100};
      PhysicsArena.stepPhysics=()=>{app.physicsSteps=(app.physicsSteps||0)+1;};
      landingBoundary();
    `);
    assert.equal(d.app.mode,lethal?'finalTakedownCam':'driving');
    assert.equal(d.app.physicsSteps||0,lethal?0:1);
    assert.equal(d.run('Journey.load().mounts.hippo||0'),lethal?1:0);
  });
}
for (const lethal of [true,false]) {
  test('grind collision path only continues if the boss survives: '+lethal, () => {
    const d=terminalFrame();
    d.run(`
      app.autoGas=true; world.boss.hp=${lethal?1:100};
      PhysicsArena.grind={t:1,ticks:0,next:0};
      SparkFX.burst=FeelFX.damageNumber=ImpactFeel.tick=SfxBank.play=silent;
      function grindBoundary() {
        const dt=.05,pRad=MOUNTS.car.radius;
        ${section('this.updateGrind(dt, pRad);','if (world.boss && !world.boss.defeated && this.bossHitCooldown <= 0')}
        app.grindContinued=true;
      }
      grindBoundary.call(PhysicsArena);
    `);
    assert.equal(d.app.mode,lethal?'finalTakedownCam':'driving');
    assert.equal(!!d.app.grindContinued,!lethal);
  });
}

test('a landmark blocks with the walls it shows and keeps its openings open', () => {
  const THREE = require(path.join(root, 'vendor/three.min.js'));
  const ctx = vm.createContext({THREE});
  vm.runInContext(section('function landmarkWallBoxes(', 'function buildCityLandmarkAttractions('), ctx);
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial();
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); };
  box(3, 10, 6, -6, 5, 0); box(3, 10, 6, 6, 5, 0);   // two pillars with a 9 m opening between them
  box(15, 2, 6, 0, 9, 0);                            // the lintel, high above a car
  box(0.3, 4, 0.3, 0, 2, 12);                        // a lone pole
  g.position.set(100, 0, 50); g.rotation.y = 0.5; g.updateMatrixWorld(true);
  const boxes = ctx.landmarkWallBoxes(g);
  assert.ok(boxes && boxes.length);
  assert.equal(g.rotation.y, 0.5);
  const hit = (lx, lz) => {
    const cs = Math.cos(0.5), sn = Math.sin(0.5), x = 100 + lx * cs + lz * sn, z = 50 - lx * sn + lz * cs;
    return boxes.some((b) => {
      const dx = x - b.cx, dz = z - b.cz, tx = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw), tz = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
      return Math.abs(tx) <= b.lw && Math.abs(tz) <= b.ld;
    });
  };
  assert.ok(hit(-6, 0) && hit(6, 0) && hit(-6, 2.5) && hit(6, -2.5), 'both pillars are solid');
  assert.ok(!hit(0, 0) && !hit(-2.5, 0) && !hit(2.5, 1), 'the opening between them stays open');
  assert.ok(!hit(0, 12), 'a lone pole is not a wall');
});

test('the chase camera stops in front of a building between it and the car', () => {
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const code = boot.slice(boot.indexOf('    const CameraClear = {'), boot.indexOf('    // The top speed the mount runs at right now'));
  // a wall across x = 5..6 (the car at x 0, the camera wanting x 10)
  const C = vm.runInNewContext(code + '; CameraClear', { PhysicsArena: { wallAt: (x) => x >= 5 && x <= 6 } });
  const r = C.reach(0, 1, 0, 10, 3, 0);
  assert.ok(r < 0.5 && r >= C.MIN, 'stops before the wall: ' + r);
  assert.ok(!C.inside(10 * r, 2, 0), 'and the spot it picks is outside');
  assert.equal(C.reach(0, 1, 0, -10, 3, 0), 1, 'a clear line keeps the full distance');
  const chase = boot.slice(boot.indexOf('const clear = CameraClear.reach('), boot.indexOf('// Look at a point well down the road'));
  assert.match(chase, /clear < \(app\._camReach \?\? 1\) \? clear :/, 'pulls in at once');
  assert.match(chase, /if \(CameraClear\.inside\(camera\.position\.x, camera\.position\.y, camera\.position\.z\)\) camera\.position\.set\(tx, ty, tz\)/);
});

// AGENTS rule 11: clearance must take precedence over the preferred framing distance.
for (const [name, wall, distance, limit] of [
  ['wall close behind car', [3.15, 3.7], 10, 0.07],
  ['wall close behind escape camera', [3.15, 3.7], 24, 0.03],
  ['thin wall between far camera samples', [3.75, 0.2], 30, 0.1],
  ['ordinary mid-distance wall', [5.5, 1], 10, 0.49],
]) {
  test('camera clearance matrix: ' + name, () => {
    const d = setup();
    d.run(`PhysicsArena.buildings = []; PhysicsArena.buildingGrid = {};
      PhysicsArena.registerBuildingBox(${wall[0]}, 0, ${wall[1]}, 10, 20, {exact: true});`);
    const r = d.run(`CameraClear.reach(0, 1, 0, ${distance}, 3, 0)`);
    assert.ok(r >= 0 && r < limit, 'camera stays on the car side: ' + r);
    assert.equal(d.run(`CameraClear.inside(${distance * r}, 3, 0)`), false, 'camera lies outside the wall');
    assert.equal(d.run(`CameraClear.reach(0, 1, 0, -${distance}, 3, 0)`), 1, 'clear sibling direction stays unchanged');
  });
}

test('post-follow shake is clipped by camera clearance, and its recorded offset matches the actual move', () => {
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const code = boot.slice(boot.indexOf('    const CameraClear = {'), boot.indexOf('    // The top speed the mount runs at right now'));
  const shake = boot.slice(boot.indexOf('      // the shake goes on last'), boot.indexOf("      setTextIfChanged('hudSpeedNum'", boot.indexOf('      // the shake goes on last')));
  for (const [mode, wall, x, y] of [[0, true, 0.95, 0.4], [0, false, 0.95, 0.4], [1, false, 0.95, 0.4]]) {
    const ctx = vm.createContext({ PhysicsArena: { wallAt: (x, z, r) => wall && x + r >= 1.3 },
      camera: { position: { x: 0, y: 2, z: 0 } }, app: { camMode: mode, heading: 0 }, shakeX: x, shakeY: y, nowSec: 1 });
    vm.runInContext(code + shake, ctx);
    assert.equal(ctx.camera.position.x, ctx.app._camShake.x);
    assert.ok(Math.abs(ctx.camera.position.y - 2 - ctx.app._camShake.y) < 1e-12);
    if (wall) assert.ok(ctx.camera.position.x < 0.7, 'shake cannot re-enter the wall');
    else assert.equal(ctx.camera.position.x, x, 'clear shake is unchanged');
  }
});

test('camera shake is smooth, laid on after the follow, and scaled down by the comfort option', () => {
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const shake = boot.slice(boot.indexOf('const traumaPow = PhysicsArena.camTrauma'), boot.indexOf("if (app.camMode === 1) {"));
  assert.doesNotMatch(shake, /Math\.random/, 'no fresh random jump every frame');
  assert.match(shake, /\* Comfort\.shake\(\)/);
  const follow = boot.slice(boot.indexOf('camera.position.x += (tx - camera.position.x)'), boot.indexOf("setTextIfChanged('hudSpeedNum'"));
  assert.doesNotMatch(follow.split('\n').slice(0, 3).join('\n'), /shakeX|shakeY/, 'the follow does not chase its own shake');
  assert.match(follow, /app\._camShake = \{/);
  const d = setup();
  d.run(`
    var cam = { rz: 0, rotateZ(a) { this.rz += a; }, rotateX() {}, rotateY() {}, translateZ() {}, fov: 60, updateProjectionMatrix() {} };
    FeelFX.rollTrauma = 1; FeelFX.time = 0.37; Comfort.reduced = false; FeelFX.applyCamera(cam, 'driving'); var full = Math.abs(cam.rz);
    cam.rz = 0; Comfort.reduced = true; FeelFX.applyCamera(cam, 'driving'); var less = Math.abs(cam.rz);
    var u = { uTime:{}, uChroma:{}, uZoomBlur:{}, uFlash:{}, uFlashColor:{value:{copy(){}}}, uDamage:{}, uLetterbox:{}, uDesat:{} };
    FeelFX.flash = 0.5; try { FeelFX.writeUniforms(u, 0.016); } catch (e) {} var flashLess = u.uFlash.value;
  `);
  assert.ok(d.run('full') > 0 && d.run('less') <= d.run('full') * 0.26, 'reduced shake');
  assert.ok(d.run('flashLess') <= 0.11, 'reduced flash');
});

test('a city water band covers no street: it moves past roads that reach far out, and leaves a mapped far bank dry', () => {
  const d = setup();
  const out = d.run(`(() => {
    const road = (pts) => { const nodes = pts.map(([x, z], id) => ({ id, x, z })), edges = [];
      for (let i = 1; i < nodes.length; i++) edges.push({ a: i - 1, b: i }); return { nodes, edges }; };
    const join = (...rs) => { const nodes = [], edges = [];
      rs.forEach(r => { const o = nodes.length; r.nodes.forEach(n => nodes.push({ ...n, id: n.id + o })); r.edges.forEach(e => edges.push({ a: e.a + o, b: e.b + o })); });
      return { nodes, edges }; };
    const clear = (w, sign, shore) => w.edges.every(e => {
      const za = w.nodes[e.a].z * sign, zb = w.nodes[e.b].z * sign;
      return Math.max(za, zb) <= shore - 42 || Math.min(za, zb) >= shore + 220 + 22; });
    const seoul = join(road([[0, -300], [0, 0], [40, 480], [50, 690], [47, 880]]), road([[-200, 580], [220, 584]]));
    const sf = join(road([[0, 300], [0, 0], [10, -400]]), road([[-80, -1000], [90, -980]]));
    const far = join(road([[0, 0], [0, 300]]), road([[2000, 700], [2100, 700]]));
    const gg = join(road([[0, 0], [0, -400]]), road([[0, -400], [0, -1100]]));
    gg.edges[gg.edges.length - 1].isBridge = true;
    const s1 = waterShoreDepth(seoul.nodes, seoul.edges, 1, 110);
    const s2 = waterShoreDepth(sf.nodes, sf.edges, -1, 110);
    const s3 = waterShoreDepth(far.nodes, far.edges, 1, 110);
    const s4 = waterShoreDepth(gg.nodes, gg.edges, -1, 110);
    return { s1, c1: clear(seoul, 1, s1), s2, c2: clear(sf, -1, s2), s3, s4 };
  })()`);
  assert.equal(out.c1, true, 'no Seoul street lies under the water');
  assert.ok(out.s1 >= 880 + 42, 'the band sits past the furthest street on the water side');
  assert.equal(out.c2, true);
  assert.equal(out.s2, 442, 'a mapped far bank beyond the band does not push the band out');
  assert.equal(out.s3, 342, 'a road far off to the side, past the band, is not counted');
  assert.equal(out.s4, 442, 'a mapped bridge may cross the water');
});


for (const [sign, side] of [[1, 'south'], [-1, 'north']]) {
  for (const [label, points, width, bridge, expected] of [
    ['a street crossing both edges', [[-1500, 440], [1500, 440]], 8.8, false, 482],
    ['a street crossing both edges in reverse', [[1500, 440], [-1500, 440]], 8.8, false, 482],
    ['a wide street overlapping the side', [[1305, 440], [1305, 470]], 14.5, false, 512],
    ['a wide street clear of the side', [[1320, 440], [1320, 470]], 14.5, false, 332],
    ['a bridge crossing both edges', [[-1500, 440], [1500, 440]], 8.8, true, 332],
    ['a distant far bank', [[-1500, 780], [1500, 780]], 8.8, false, 332]
  ]) {
    test('water band respects road footprint: ' + side + ' ' + label, () => {
      const d = setup();
      const nodes = points.map(([x,z], id) => ({id,x,z:z*sign}));
      const edges = [{a:0,b:1,halfW:width,isBridge:bridge}];
      assert.equal(d.run('waterShoreDepth(' + JSON.stringify(nodes) + ',' + JSON.stringify(edges) + ',' + sign + ',110)'), expected);
    });
  }
}

test('bridge railings stand beside the bridge road only, never across a road that meets it', () => {
  const d = setup();
  for (const [id, side] of [['san-francisco-gg', 'north'], ['seoul-test', 'south']]) {
    const out = d.run(`(() => {
      const sign = ${JSON.stringify(side)} === 'south' ? 1 : -1;
      const nodes = [{ id: 0, x: 0, z: 0 }, { id: 1, x: 18, z: -300 * sign }], edges = [{ a: 0, b: 1, halfW: 9 }];
      world.waterShaderMats = []; world.waterMeshes = []; world.waterRects = []; world.watercraft = [];
      const g = new THREE.Group();
      buildRealisticWaterfrontAndBridge({ id: ${JSON.stringify(id)}, waterKind: 'ocean', waterSide: ${JSON.stringify(side)} }, nodes, edges, g);
      g.updateMatrixWorld(true);
      const rails = [];
      g.traverse((o) => { if (o.isMesh && o.userData.bridgeRail) rails.push(new THREE.Box3().setFromObject(o)); });
      const hits = [];
      edges.forEach((e) => {
        if (e.isBridge) return;
        const A = nodes[e.a], B = nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz;
        rails.forEach((bx, i) => {
          for (let k = 0; k <= 40; k++) {     // sample the railing's centre line
            const x = (bx.min.x + bx.max.x) / 2, z = bx.min.z + (bx.max.z - bx.min.z) * k / 40;
            const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2));
            const dist = Math.hypot(x - (A.x + dx * t), z - (A.z + dz * t));
            if (dist < e.halfW + 0.5) { hits.push(e.name + ' rail ' + i + ' at z ' + z.toFixed(1)); break; }
          }
        });
      });
      return { rails: rails.length, hits: hits.join(' | ') };
    })()`);
    assert.equal(out.rails, 2, id + ': two railings');
    assert.equal(out.hits, '', id + ': a railing stands on a road');
  }
});

test('garage parts sit on the ride where its body is, not on its bounding box', () => {
  const d = partsResourceHarness();
  const out = d.run(`(() => {
    // A body with a low hood in front and a high cabin behind, in one mesh: its bounding box top
    // is the cabin roof, far above the hood the fender domes belong on.
    const car = mountMeshes.car; car.clear();
    const geo = new THREE.BoxGeometry(1.8, 1.2, 3), pos = geo.attributes.position; geo.translate(0, 0.6, 0);
    for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 0 && pos.getY(i) > 0.1) pos.setY(i, 0.6);
    geo.computeBoundingBox(); geo.computeVertexNormals();
    car.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()));
    car.position.set(30, 0, -12); car.rotation.y = 0.8; car.updateMatrixWorld(true);   // anywhere in the world
    car.userData._partsBox = null;
    Parts.state = Parts._mergeLevels({ body: { car: 2 }, ram: { car: 1 }, core: { car: 1 } });
    Parts.fit(car, 'car');
    const kit = car.userData.partsKit, top = (x, z) => 0.6 + (1.5 - z) / 3 * 0.6;   // the body's top at (x, z)
    const seats = [], fronts = [], panels = [];
    kit.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      o.updateMatrix();
      const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrix);   // the kit sits at the mount's origin
      const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      // a seated part is set into the surface by its base: its origin lies on the body
      if (o.userData.seat) seats.push(+(o.position.y - top(o.position.x, o.position.z)).toFixed(3));
      if (o.userData.front) fronts.push(+(bb.min.z - 1.5).toFixed(3));
      if (o.userData.panel) {
        // a plate lies on the body: its rim is sunk into it, its face a few centimetres off it
        const p = o.geometry.attributes.position; let off = 0;
        for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)), side = Math.abs(x - 0.9), over = Math.abs(p.getY(i) - top(p.getX(i), p.getZ(i))); off = Math.max(off, Math.min(side, over)); }
        panels.push(+off.toFixed(3));
      }
    });
    return JSON.stringify({ seats, fronts, panels });
  })()`);
  const { seats, fronts, panels } = JSON.parse(out);
  assert.equal(seats.length, 1, 'the core socket is a seated part');
  seats.forEach((gap) => assert.ok(Math.abs(gap) <= 0.06, 'a seated part rests on the body (gap ' + gap + ' m)'));
  assert.equal(fronts.length, 1, 'the ram bar');
  assert.ok(fronts[0] > 0 && fronts[0] < 0.3, 'the ram bar stands just ahead of the body, on its brackets (' + fronts[0] + ' m)');
  assert.ok(panels.length >= 4, 'plates on both sides: ' + panels);
  panels.forEach((o) => assert.ok(o <= 0.09, 'a plate follows the body (' + o + ' m off it)'));
});

test('a street pole a ride drives into falls over, costs a little speed once, and stands again next run', () => {
  const d = setup();
  const out = JSON.parse(d.run(`(() => {
    app.mode = 'driving'; app.paused = false; RunEnd.begin(); app.mountId = 'car';
    StreetProps.clear();
    const pole = new THREE.Group(); pole.position.set(0.6, 0, 6); StreetProps.add(pole, 0.6, 6);
    app.px = 0; app.pz = 5.2; app.heading = 0; app.speed = 20; PhysicsArena.vx = 0; PhysicsArena.vz = 20;
    StreetProps.update(1 / 60);
    const p = StreetProps.list[0], r = { down: p.down, speed: app.speed };
    for (let i = 0; i < 90; i++) StreetProps.update(1 / 60);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pole.quaternion);
    r.upY = up.y; r.upZ = up.z;
    app.speed = 20; StreetProps.update(1 / 60); r.again = app.speed;      // already down: no second knock
    TourScope.newRun();
    const up2 = new THREE.Vector3(0, 1, 0).applyQuaternion(pole.quaternion);
    r.reset = { down: p.down, upY: up2.y, x: pole.position.x, z: pole.position.z };
    return JSON.stringify(r);
  })()`));
  assert.equal(out.down, true, 'the ride knocks the pole over');
  assert.ok(out.speed < 20 && out.speed >= 18, 'it costs a little speed, not a stop: ' + out.speed);
  assert.ok(out.upY < 0.15 && out.upZ > 0.9, 'it lies on the ground, fallen the way the ride was going');
  assert.equal(out.again, 20, 'a fallen pole is not hit again');
  assert.deepEqual(out.reset, { down: false, upY: 1, x: 0.6, z: 6 }, 'every run starts with the poles standing');
});

test('people on the sidewalk leap out of the ride\'s way and are never in its path', () => {
  const d = setup();
  const out = JSON.parse(d.run(`(() => {
    app.mode = 'driving'; app.paused = false; RunEnd.begin();
    const mesh = new THREE.Group(), ap = { mesh, rig: null };
    app.px = 0; app.pz = 0; app.heading = 0; app.speed = 25;
    PedDodge.start(ap, 0.8, 6);                       // in the ride's path, 6 m ahead
    const started = !!ap.dodge;
    let side = 0;
    for (let i = 0; i < 120 && ap.dodge; i++) { mesh.position.set(0.8, 0, 6); ap.dodge.t += 1 / 60; PedDodge.pose(ap); side = Math.max(side, mesh.position.x); }
    const aside = { mesh: new THREE.Group() }; PedDodge.start(aside, 6, 6);
    const behind = { mesh: new THREE.Group() }; PedDodge.start(behind, 0.5, -8);
    app.mode = 'stageClear'; const idle = { mesh: new THREE.Group() }; PedDodge.start(idle, 0.5, 5);
    return JSON.stringify({ started, side, ended: !ap.dodge, aside: !!aside.dodge, behind: !!behind.dodge, idle: !!idle.dodge });
  })()`));
  assert.equal(out.started, true, 'a person ahead in the ride\'s line leaps');
  assert.ok(out.side >= 3.4, 'away from the ride\'s line, to its own side: ' + out.side);
  assert.equal(out.ended, true, 'and gets back up');
  assert.equal(out.aside, false, 'nobody leaps for a ride that will pass them by');
  assert.equal(out.behind, false, 'nor for one already past');
  assert.equal(out.idle, false, 'nor when nothing is being driven');
});

test('mobile fit: the page reaches into camera cutouts only with their insets, and nothing blurs the live game', () => {
  const root = path.resolve(QA, '../../src');
  const html = fs.readFileSync(path.join(root, '01_head_and_ui.html'), 'utf8');
  const meta = (html.match(/<meta name="viewport" content="([^"]+)"/) || [])[1] || '';
  assert.match(meta, /viewport-fit=cover/, 'without viewport-fit=cover every env(safe-area-inset-*) reads 0 on a notched phone');
  const js = fs.readdirSync(root).filter((f) => f.endsWith('.js') && f !== '01b_gemini_audio_assets.js').map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  assert.doesNotMatch(html + js, /backdrop-blur|backdrop-filter\s*:\s*blur/, 'a backdrop blur over the WebGL canvas is redone every frame');
  for (const sel of ['.hud-topright', '#bossIntroOverlay > div', '#mountPick .mp-mid', '#radioLine', '#shopModal .shop-panel'])
    assert.ok(html.split('\n').some((l) => l.includes(sel) && /safe-area-inset/.test(l)), sel + ' keeps clear of the cutout');
});

// Rule 8: pole contacts follow the physical travel path, not just one
// sampled endpoint; the same StreetProps owner handles each registered pole.
for (const [name, mount, from, to, pole, hit] of [
  ['car dash across a grid edge','car',[23,0],[27.5,0],[25,0],true],
  ['bike dash across negative coordinates','bike',[-26,0],[-21.5,0],[-24,0],true],
  ['hippo diagonal','hippo',[0,0],[3.3,3.3],[1.65,1.65],true],
  ['dino diagonal miss','dino',[0,0],[3.3,3.3],[0,4.5],false],
  ['car near miss','car',[0,0],[0,4.5],[1.6,2.25],false],
  ['reverse into a pole','car',[0,1.5],[0,1.225],[0,0],true],
]) {
  test('street prop contact sweeps actual travel: '+name,()=>{
    const d=setup();
    const out=JSON.parse(d.run(`(()=>{
      app.mode='driving'; app.paused=false; RunEnd.begin(); app.mountId='${mount}';
      app.heading=${name.startsWith('reverse')?0:'Math.atan2('+ (to[0]-from[0])+','+(to[1]-from[1])+')'};
      app.speed=${name.startsWith('reverse')?-5.5:90};
      const speed=app.speed;
      FeelFX.feedback=FXPool.spawnBurst=silent;
      StreetProps.clear();
      const p=StreetProps.add(new THREE.Group(),${pole[0]},${pole[1]});
      app.px=${to[0]};app.pz=${to[1]};
      StreetProps.update(.05,${from[0]},${from[1]});
      const first=app.speed;
      StreetProps.update(.05,${from[0]},${from[1]});
      return JSON.stringify({down:p.down,first,again:app.speed,speed,fx:p.fx,fz:p.fz});
    })()`));
    assert.equal(out.down,hit);
    assert.equal(out.first,out.speed*(hit?.93:1));
    assert.equal(out.again,out.first,'a pole costs speed only once');
    if(hit) assert.ok(out.fx*(to[0]-from[0])+out.fz*(to[1]-from[1])>0,'falls in travel direction');
  });
}

for(const [label,speed,front,back,expectedFront,expectedBack] of [
  ['forward',25,6,-6,true,false],
  ['reverse',-5.5,6,-6,false,true],
  ['stopped',0,6,-6,false,false],
]) {
  test('pedestrian dodge follows travel direction: '+label,()=>{
    const d=setup();
    const got=JSON.parse(d.run(`(()=>{
      app.mode='driving';app.paused=false;RunEnd.begin();app.px=app.pz=0;app.heading=0;app.speed=${speed};
      const a={mesh:new THREE.Group()},b={mesh:new THREE.Group()};
      PedDodge.start(a,.5,${front});PedDodge.start(b,.5,${back});
      return JSON.stringify([!!a.dodge,!!b.dodge]);
    })()`));
    assert.deepEqual(got,[expectedFront,expectedBack]);
  });
}

// The real frame's resolved physics step determines the swept contact.
// A movement stopped by a wall or terminal result must not knock a pole
// lying beyond the actual end of the move.
for (const [label, end, endsRun, hits] of [
  ['open path',4.5,false,true], ['blocked before the pole',.2,false,false],
  ['blocked after the pole',3.8,false,true],
  ['terminal physics',4.5,true,false],
]) {
  test('street props follow the resolved frame: '+label,()=>{
    const d=terminalFrame();
    const out=d.run(`(()=>{
      app.mode='driving';app.paused=false;RunEnd.begin();app.mountId='car';
      app.px=0;app.pz=4.5;app.py=0;app.heading=0;app.speed=90;
      PhysicsArena.grounded=true;PhysicsArena.vx=0;PhysicsArena.vz=90;
      PhysicsArena.impVx=PhysicsArena.impVz=PhysicsArena.vy=0;
      FeelFX.feedback=FXPool.spawnBurst=silent;
      StreetProps.clear();const p=StreetProps.add(new THREE.Group(),0,2.25);
      PhysicsArena.stepPhysics=()=>{app.pz=${end};if(${label.startsWith('blocked')})app.speed=0;if(${endsRun})app.mode='stageClear';};
      landingBoundary();
      return p.down;
    })()`);
    assert.equal(out,hits);
  });
}

// Proposed motion-projection invariant: a hazard that leads the player must
// lead their *travel* rather than their nose. Like the street contact guards
// above, this covers the real reverse speed, forward travel and stopped
// controls; preserve each move's existing lead distance, timing and spread.
for(const [label, speed, heading] of [['reverse',-5.5,0.71],['stopped',0,0.71],['forward',20,0.71]]) {
  const sign=speed<0?-1:1, abs=Math.abs(speed), near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`expected ${b}, got ${a}`);
  const along=p=>p.x*Math.sin(heading)+p.z*Math.cos(heading);
  const init=d=>d.run(`Object.assign(app,{px:0,pz:0,heading:${heading},speed:${speed}}); Math.random=()=>.5;`);
  test('escape leap initial and tracking circle leads actual travel: '+label,()=>{
    const d=escapeFixture();init(d);
    d.run('BonusEscape._startLeap()');
    const lead=sign*Math.max(10,abs);
    near(along(d.run('BonusEscape.leap.mark.position')),lead*(.8+1.4));
    d.run('BonusEscape._aim(10,1)');
    near(along(d.run('BonusEscape.leap.mark.position')),lead);
  });
  test('escape charge locks to actual travel: '+label,()=>{
    const d=escapeFixture();init(d);
    d.run('BonusEscape.b.x=-20; BonusEscape.b.z=-10; BonusEscape.charge={t:0}; BonusEscape._updateCharge(BonusEscape.P.charge.warn)');
    const yaw=Math.atan2(20+Math.sin(heading)*speed*.45,10+Math.cos(heading)*speed*.45);
    near(d.run('BonusEscape.charge.yaw'),yaw);
  });
  test('final duel leap predicts actual travel: '+label,()=>{
    const d=duelResources();init(d);
    d.run('FinalDuel._startLeap(attackBoss)');
    near(along(d.run('FinalDuel.leapMark.position')),speed*d.run('FinalDuel.LEAP.crouch+FinalDuel.LEAP.air'));
  });
  test('final duel path casts lead actual travel: '+label,()=>{
    const d=duelResources();init(d);
    d.run('FinalDuel.zones=[]; FinalDuel._tex=()=>new THREE.Texture(); FinalDuel._castPath(3)');
    const zones=d.run('FinalDuel.zones');
    for(let i=0;i<3;i++)near(along(zones[i]),sign*Math.max(10,abs)*(.85+i*.5));
  });
  test('final duel rain casts lead actual travel without moving surrounding zones: '+label,()=>{
    const d=duelResources();init(d);
    d.run('FinalDuel.zones=[]; FinalDuel._tex=()=>new THREE.Texture(); FinalDuel._castRain(8)');
    const zones=d.run('FinalDuel.zones');
    near(zones[0].x,0);near(zones[0].z,0);
    for(let i=1;i<5;i++)near(Math.hypot(zones[i].x,zones[i].z),16);
    for(let i=5;i<8;i++)near(along(zones[i]),sign*Math.max(8,abs)*(.7+(i-4)*.45));
  });
  for(const city of ['seoul-gwanghwamun','shanghai-bund','rome-colosseum','sydney-harbour']) {
    test('city volley leads actual travel: '+city+'/'+label,()=>{
      const d=attackResources();init(d);
      d.run(`app.activeCity=GLOBE_CITIES.find(c=>c.id==='${city}'); const def=CityEvents.DEFS[app.activeCity.id]; CityEvents._start(def); CityEvents._volley(.7,def)`);
      near(along(d.run('CityEvents.state.circles[0]')),sign*Math.max(10,abs)*1.25);
    });
  }
  for(const kind of ['barrage','throw']){
    test('city signature '+kind+' leads actual travel: '+label,()=>{
      const d=attackResources();init(d);
      d.run(`MonsterSignature.exec(attackBoss,'${kind}',null)`);
      const marks=d.run('MonsterSignature.marks');
      for(let i=0;i<marks.length;i++)near(along(marks[i]),sign*(Math.max(6,Math.min(26,abs*1.1))+(i%3)*5+2));
    });
  }
}

test('travel projection changes only the longitudinal sign when reverse is selected',()=>{
  const d=setup();
  d.run('Object.assign(app,{px:14,pz:-8,heading:Math.PI/2,speed:12})');
  const forward=d.run('PhysicsArena.travelLead(9,4)');
  d.run('app.speed=-5.5');
  const back=d.run('PhysicsArena.travelLead(9,4)');
  d.run('app.speed=0');
  const stopped=d.run('PhysicsArena.travelLead(9,4)');
  const round=p=>[Math.round(p.x),Math.round(p.z)];
  assert.deepEqual(round(forward),[23,-12]);
  assert.deepEqual(round(back),[5,-12]);
  assert.deepEqual(round(stopped),round(forward));
});

// Trees, shelters, gantry posts and bridge railings are solid (AGENTS.md rule 8).
test('a tree trunk stops a ride at any speed, turns a graze aside, and is cleared by a jump', () => {
  const trunk = { cx: 12, cz: 0, r: 0.3, h: 4 };
  for (const to of [11.2, 13, 13.6, 17]) {
    const app = wallFrame(8, to, 100, 0, 0, trunk);
    assert.ok(app.px <= 12 - 0.3 - 1.25 + 1e-6, 'dash to ' + to + ' stopped at ' + app.px);
    assert.ok(Math.abs(app.speed) < 25, 'head-on it stops: ' + app.speed);
  }
  const graze = wallFrame(8, 13, 100, 1.4, 1.4, trunk);
  assert.ok(Math.hypot(graze.px - 12, graze.pz) >= 1.55 && graze.speed < 100 && graze.speed > 20, 'a side clip only slows it: ' + graze.speed);
  assert.equal(wallFrame(8, 13, 100, 1.7, 1.7, trunk).speed, 100, 'passing beside it is free');
  assert.equal(wallFrame(8, 13, 100, 0, 0, trunk, 4.2).px, 13, 'over it in the air');
});

test('a railing holds a ride on the bridge even at dash speed and lets it glide along', () => {
  const rail = { cx: 12, cz: 0, lw: 0.14, ld: 60, yaw: 0, h: 1.07 };
  const app = wallFrame(8, 13, 100, 0, 0, rail);
  assert.ok(app.px <= 12 - 0.14 - 1.25 + 1e-6, 'at ' + app.px);
  assert.equal(wallFrame(8, 13, 100, 0, 0, rail, 1.3).px, 13, 'a jump clears it');
});

test('solid scenery is measured from what is drawn at car height, and only the ride asks for it', () => {
  const d = setup();
  const r = d.run(`(() => {
    PhysicsArena.resetCityPhysics();
    const root = new THREE.Group(), grp = new THREE.Group();
    // a bridge tower: a box with no corner between its foot and its top, in a turned group
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 38, 6), new THREE.MeshBasicMaterial()); tower.position.set(10, 19, 0); tower.userData.solidProp = true;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 1), new THREE.MeshBasicMaterial()); beam.position.set(0, 7, 0); beam.userData.solidProp = true;
    grp.add(tower, beam); grp.position.set(100, 0, 50); grp.rotation.y = Math.PI / 2; root.add(grp);
    SolidScenery.scan(root);
    const at = (x, z) => PhysicsArena.propAt(x, z, 0.5, 0);
    return { tower: at(100, 40), along: at(102.9, 40), across: at(100, 42), beam: at(100, 50), building: PhysicsArena.wallAt(100, 40, 0.5, 0), n: PhysicsArena.buildings.length };
  })()`);
  assert.deepEqual({ ...r }, { tower: true, along: true, across: false, beam: false, building: false, n: 0 });
});

test('street furniture gives way once, a bush is flattened, and all of it stands again next run', () => {
  const d = setup();
  const r = d.run(`(() => {
    Object.assign(app, { mode: 'driving', paused: false, px: 0, pz: 0, heading: 0, speed: 20, mountId: 'car' });
    PhysicsArena.halted = () => false; FeelFX.feedback = FXPool.spawnBurst = SoundStudio.playHeavyMetalCrash = silent;
    StreetProps.clear();
    const flora = { m: new THREE.Matrix4().makeTranslation(3, 0, 5), wx: 0, wz: 10 };
    StreetProps.add(new THREE.Group(), 0, 5, 'bench', 0.65); StreetProps.addBush(flora, 0.8);
    app.pz = 12; StreetProps.update(0.05, 0, 0);
    const down = StreetProps.list.map((p) => p.down), speed = app.speed;
    app.pz = 0; for (let i = 0; i < 40; i++) StreetProps.update(0.05, 0, 0);
    const flat = flora.m.elements[5];
    StreetProps.reset();
    return { down, speed, flat, stands: flora.m.elements[5], x: flora.m.elements[12], up: StreetProps.list.every((p) => !p.down) };
  })()`);
  assert.deepEqual([...r.down], [true, true]);
  assert.ok(r.speed < 20 && r.speed > 17, 'a little speed each: ' + r.speed);
  assert.ok(r.flat < 0.4 && r.stands === 1 && r.x === 3 && r.up);
});

test('every plant of the greenery reacts: a tree is solid at its trunk, a bush gives way as a whole', () => {
  const d = setup();
  const r = d.run(`(() => {
    PhysicsArena.resetCityPhysics(); StreetProps.clear();
    const box = (w, h, y) => new THREE.BoxGeometry(w, h, w).translate(0, y, 0);
    // a bush's own trunk ends below a car's bumper: only its leaves are there to be hit
    const tree = { geo: box(3, 6, 3), parts: { trunk: box(0.6, 3, 1.5), crown: box(3, 3, 4.5) } }, bush = { geo: box(1.6, 1, 0.5), parts: { trunk: box(0.2, 0.2, 0.1), crown: box(1.6, 0.8, 0.6) } };
    SolidScenery.addPlant('tree_round_a', tree, { m: new THREE.Matrix4(), wx: 20, wz: 0 }, 1, 0.7, 0);
    SolidScenery.addPlant('bush_round', bush, { m: new THREE.Matrix4(), wx: 40, wz: 0 }, 1, 0, 0);
    return { trunk: PhysicsArena.propAt(20, 0, 0.1, 0), crown: PhysicsArena.propAt(21, 0, 0.1, 0), bush: PhysicsArena.propAt(40, 0, 0.1, 0), soft: StreetProps.list.map((p) => p.kind + p.x).join() };
  })()`);
  assert.deepEqual({ ...r }, { trunk: true, crown: false, bush: false, soft: 'bush40' });
});

test('the dive ends right above the stage\'s city, from wherever the globe was left', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    globeGroup = new THREE.Group(); globeGroup.position.set(-7, 0, 0);
    earthSphereMesh = new THREE.Mesh(new THREE.SphereGeometry(22, 8, 6), new THREE.MeshBasicMaterial()); globeGroup.add(earthSphereMesh);
    camera = new THREE.PerspectiveCamera(45, 2, 0.75, 2800);
    const out = [], cities = GLOBE_CITIES.concat([FINAL_CITY, TUTORIAL_CITY], SpecialStages.BONUSES.map((b) => b.city));
    for (const c of cities) for (const [ry, rx] of [[0, 0], [2.9, -0.9], [-40, 0.8]]) {
      app.activeCity = c; app.globeRotY = ry; app.globeRotX = rx; app.dive = null;
      let near = Infinity, n = 0;
      while (!GlobeDive.update(1 / 30, 0) && n++ < 300) near = Math.min(near, camera.position.distanceTo(globeGroup.position));
      camera.updateMatrixWorld(true);
      const city = earthSphereMesh.localToWorld(latLonToSphereVec3(c.lat, c.lon, 22)), p = city.clone().project(camera);
      out.push({ id: c.id, near, n, d: camera.position.distanceTo(city), x: p.x, y: p.y });
    }
    return JSON.stringify(out);
  })()`));
  for (const s of r) {
    assert.ok(s.near > 28, s.id + ' never dives into the globe: ' + s.near);
    assert.ok(Math.abs(s.x) < 0.01 && Math.abs(s.y) < 0.01, s.id + ' is in the middle of the picture');
    assert.ok(s.d < 12 && s.n < 60, s.id + ' close above it');
  }
});

test('daylight changes smoothly through the day and noon, golden hour, dusk and night differ', () => {
  const d = setup();
  const L = JSON.parse(d.run('JSON.stringify(Array.from({ length: 96 }, (_, i) => Object.assign({ h: i / 4 }, DayLight.at(i / 4))))'));
  for (let i = 1; i < L.length; i++) {
    assert.ok(Math.abs(L[i].night - L[i - 1].night) <= 0.35 && Math.abs(L[i].sunInt - L[i - 1].sunInt) <= 0.25, 'no jump at ' + L[i].h);
    assert.ok(L[i].elev >= 14 && L[i].elev <= 60 && L[i].night >= 0 && L[i].night <= 1);
  }
  const at = (h) => L[h * 4], warm = (c) => (c >> 16) - (c & 255);
  assert.equal(at(13).night, 0); assert.equal(at(1).night, 1); assert.equal(at(13).sunCol, 0xfffef4);
  assert.ok(warm(at(17).sunCol) > warm(at(13).sunCol) + 30, 'the golden hour is warmer than noon');
  assert.ok(at(18.25).dusk > 0.7 && at(18.25).night > 0.3);
  // quarter hours: the environment map is baked again at most four times an hour
  assert.equal(d.run('(DayLight.hour() * 4) % 1'), 0);
});

test('grass stands only on dry open ground, follows the ride, and a low tier has none', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    PhysicsArena.resetCityPhysics(); PhysicsArena.registerBuildingBox(40, 0, 20, 20, 10);
    queryEnvironmentAt = (x, z) => ({ roadMargin: Math.abs(x) - 6, waterDepth: z > 60 ? 1 : 0, distToWater: z > 60 ? 0 : 60 - z });
    const parent = new THREE.Group(), city = { groundHex: 0x3f624d };
    RenderFX.tier = 'low'; GrassField.build(parent, city); const low = !GrassField.mesh;
    RenderFX.tier = 'medium'; GrassField.build(parent, city);
    const m = new THREE.Matrix4(), look = () => { const out = []; for (let i = 0; i < GrassField.mesh.count; i++) { GrassField.mesh.getMatrixAt(i, m); if (m.elements[0] || m.elements[2]) out.push([m.elements[12], m.elements[14]]); } return out; };
    app.px = 0; app.pz = 0; for (let i = 0; i < 20; i++) GrassField.update(0.016);
    const a = look(); app.px = 0; app.pz = -400; for (let i = 0; i < 20; i++) GrassField.update(0.016);
    return JSON.stringify({ low, a, b: look() });
  })()`));
  assert.ok(r.low && r.a.length > 80 && r.b.length > 80);
  for (const [x, z] of r.a) assert.ok(Math.abs(x) > 8.6 && z < 54.1 && !(Math.abs(x - 40) < 10 && Math.abs(z) < 10), 'at ' + x + ',' + z);
  for (const [, z] of r.b) assert.ok(Math.abs(z + 400) < 60, 'round the ride');
});

test('every stage has a skyline of known shapes and a cast of known birds', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    // a drawing surface that only counts: a stage whose skyline names an unknown shape throws here
    let n = 0, bad = 0;
    const g = { beginPath() {}, closePath() {}, fill() { n++; }, moveTo(x, y) { if (!isFinite(x) || !isFinite(y)) bad++; }, lineTo(x, y) { if (!isFinite(x) || !isFinite(y)) bad++; } };
    const all = GLOBE_CITIES.map((c) => c.id), out = {};
    all.concat([FINAL_CITY.id, BONUS_CITY.id, RING_CITY.id, GP_CITY.id, TUTORIAL_CITY.id]).forEach((id) => { n = 0; HorizonView._paint(g, HorizonView.CITIES[id]); out[id] = n; });
    const cast = all.map((id) => { const C = CityLife.CITIES[id]; return !!(C && CityLife.BIRDS[C.sky[0]] && CityLife.BIRDS[C.pass[0]] && CityLife.BIRDS[C.road] && C.heli); });
    const stalls = all.every((id) => CityProps.CITIES[id].props.every((k) => CityProps.GOODS[k]));
    return JSON.stringify({ out, bad, cast, stalls });
  })()`));
  for (const [id, n] of Object.entries(r.out)) assert.ok(n > 20, id + ' draws ' + n);
  assert.equal(r.bad, 0); assert.ok(r.cast.every(Boolean)); assert.ok(r.stalls);
});

test('a skyline outline that goes all the way round meets itself', () => {
  const d = setup();
  const gap = d.run(`(() => {
    let pts = [], worst = 0; const M = HorizonView.R * Math.PI * 2;
    const g = { beginPath() { pts = []; }, closePath() {}, moveTo(x, y) { pts.push([x, y]); }, lineTo(x, y) { pts.push([x, y]); }, fill() { if (pts[0][0] >= 0 && pts.length > 400) worst = Math.max(worst, Math.abs(pts[1][1] - pts[pts.length - 2][1])); } };
    HorizonView._paint(g, [['ridge', -180, 180, 200, 0.2], ['dunes', -180, 180, 200, 0.2], ['ice', -180, 180, 200, 0.2]]);
    return worst;
  })()`);
  assert.ok(gap < 8, 'a step of ' + gap + ' m at the seam');
});

function lifeOnTheRoad(d) {
  d.run(`
    app.mode = 'driving'; app.phase = 'chase'; app.paused = false; RunEnd.begin(); app.mountId = 'car'; app.stageMaxSec = 60; app.timeLeft = 60;
    app.px = 0; app.pz = 0; app.py = 0; app.heading = 0; app.speed = 20; app.superDashTimer = 0; app.boostTimer = 0;
    queryEnvironmentAt = () => ({ onRoad: true, nearestEdge: null }); isWaterAt = () => false; SfxBank.play = () => null; FeelFX.pickup = () => {}; FXPool.spawnBurst = FXPool.spawnGroundKick = FXPool.addFloatingText = () => {};
    world.gpsPathPoints = [{ x: 0, z: 0 }, { x: 0, z: 900 }]; world.boss = { x: 0, z: 900, hp: 1, maxHp: 1 };
    CityLife.root = new THREE.Group(); CityLife.helis = [{ x: 0, y: 30, z: 0, yaw: 0, tilt: 0, roll: 0, on: false }]; CityLife._flyHeli = (h, x, y, z) => { h.x = x; h.z = z; };
    CityLife._roadFlock('gull'); CityLife.play = null;
    var step = (n) => { for (let i = 0; i < n; i++) CityLife.update(0.05); };
  `);
}

test('a flock on the road bursts up before the ride and pays gauge once, and only for a ride through it', () => {
  const d = setup(); lifeOnTheRoad(d);
  const r = JSON.parse(d.run(`(() => {
    step(90); const F = CityLife.play.flock, o = { s: F.s, ahead: F.z };
    app.boostGauge = 20; app.pz = F.z - 10; app.px = 9; step(3); o.beside = [F.s, app.boostGauge];      // passes beside them: they fly, nothing is paid
    CityLife.reset(); app.pz = 0; app.px = 0; step(90); const G = CityLife.play.flock;
    app.pz = G.z - 3; step(2); o.through = [G.s, app.boostGauge]; step(10); o.after = app.boostGauge; return JSON.stringify(o);
  })()`));
  assert.equal(r.s, 'sit'); assert.ok(r.ahead >= 80 && r.ahead <= 155);
  assert.deepEqual(r.beside, ['up', 20]);
  assert.equal(r.through[0], 'up'); assert.ok(r.through[1] > 20 && r.through[1] <= 26); assert.equal(r.after, r.through[1]);
});

test('the supply crate comes once a chase, pays once, and a run boundary takes it all away', () => {
  const d = setup(); lifeOnTheRoad(d);
  const r = JSON.parse(d.run(`(() => {
    step(160); const early = CityLife.play.crate.s; step(200); const K = CityLife.play.crate, o = { early, s: K.s, heli: CityLife.helis[0].on };
    app.boostGauge = 0; app.px = K.x; app.pz = K.z; step(1); o.paid = app.boostGauge; o.done = K.s; app.boostGauge = 0; step(400); o.again = [K.s, app.boostGauge, CityLife.crate.visible];
    TourScope.newRun(); o.play = CityLife.play; o.flock = CityLife.flockMesh.visible; o.on = CityLife.helis[0].on;
    app.paused = true; step(5); o.paused = CityLife.play; return JSON.stringify(o);
  })()`));
  assert.equal(r.early, 'wait', 'not in the first seconds');
  assert.equal(r.s, 'fall'); assert.equal(r.done, 'done'); assert.ok(r.paid >= 20 && r.paid <= 35);
  assert.equal(r.again[0], 'done'); assert.ok(r.again[1] <= 12, 'only flocks may still pay'); assert.equal(r.again[2], false);
  assert.equal(r.play, null); assert.equal(r.flock, false); assert.equal(r.on, false); assert.equal(r.paused, null, 'nothing starts while paused');
});

// Geometry ownership applies to the procedural fallback too. A slow/failed
// city-kit load must neither abort the city build nor make rendered trees intangible.
for (const kind of ['manicured_avenue','cherry_blossom','palm_tree','stone_pine','pine_tree','tropical_palm']) {
  for (const load of ['no models','only tree_round_a']) {
    // The two kinds whose mix actually includes round_a have a valid kit
    // branch in the partial-load case; use the same collision assertions.
    test('street greenery retains solid trunks with '+load+': '+kind, () => {
      const d=setup();
      const r=d.run(`(() => {
        PhysicsArena.resetCityPhysics(); StreetProps.clear();
        CityKit.models={};
        if ('${load}'==='only tree_round_a') {
          const trunk=new THREE.CylinderGeometry(.2,.2,3,8).translate(0,1.5,0);
          CityKit.models.tree_round_a={geo:trunk,parts:{trunk},mat:new THREE.MeshBasicMaterial()};
        }
        const root=new THREE.Group();
        CityAttractionFactory.buildCityStreetFlora('${kind}', [{x:-30,z:5},{x:30,z:5}],root);
        const checks=[-30,30].map(x=>({
          trunk:PhysicsArena.propAt(x,5,.1,.5),
          beside:PhysicsArena.propAt(x+1.5,5,.1,.5),
          above:PhysicsArena.propAt(x,5,.1,10),
          camera:PhysicsArena.wallAt(x,5,.1,.5)
        }));
        return JSON.stringify({drawn:root.children.length>0,checks});
      })()`);
      assert.deepEqual(JSON.parse(r),{drawn:true,checks:[{trunk:true,beside:false,above:false,camera:false},{trunk:true,beside:false,above:false,camera:false}]});
    });
  }
}
test('a partial greenery download can use the available local tree variant without round_a', () => {
  const d=setup();
  const r=d.run(`(() => {
    PhysicsArena.resetCityPhysics(); StreetProps.clear();
    const trunk=new THREE.CylinderGeometry(.2,.2,3,8).translate(0,1.5,0);
    const mat=new THREE.MeshBasicMaterial();
    CityKit.models={tree_pine_a:{geo:trunk,parts:{trunk},mat}};
    const root=new THREE.Group();
    CityAttractionFactory.buildCityStreetFlora('pine_tree',[{x:40,z:5}],root);
    return root.children.some(m=>m.material===mat) && PhysicsArena.propAt(40,5,.1,.5);
  })()`);
  assert.equal(r,true);
});
test('a partial greenery download with bushes but no matching trees falls back without a build failure', () => {
  const d=setup();
  const r=d.run(`(() => {
    PhysicsArena.resetCityPhysics(); StreetProps.clear();
    const trunk=new THREE.CylinderGeometry(.2,.2,3,8).translate(0,1.5,0);
    const model={geo:trunk,parts:{trunk},mat:new THREE.MeshBasicMaterial()};
    CityKit.models={tree_round_a:model,bush_round:model};
    const root=new THREE.Group(), points=Array.from({length:6},(_,i)=>({x:i*10,z:10}));
    CityAttractionFactory.buildCityStreetFlora('pine_tree',points,root);
    return points.every(p=>PhysicsArena.propAt(p.x,p.z,.1,.5));
  })()`);
  assert.equal(r,true);
});

// Rule 8: a fallback map reserves lots, but the lot itself is not a wall.
// Exercise the real map-building loop with every building source, not a mock collider.
const fallbackLotCases = [
  ['oversized off-centre kit', 20, 18, false, 0, [[40,24,30,7,0]], true, [[0,0,true],[9,0,true],[12,0,false]]],
  ['kit with an open passage', 30, 24, false, 0, [[4,18,12,-8,0],[4,18,12,8,0]], false, [[-8,0,true],[8,0,true],[0,0,false],[0,9,false]]],
  ['procedural commercial', 26, 24, false, 1, [], false, [[0,0,true],[12.8,0,true],[14.5,0,false]]],
  ['suburban empty yard', 26, 24, true, 1, [], false, [[0,0,true],[6,0,true],[11,-9,false],[0,-9,false]]],
];
for (const [name,w,depth,suburban,seed,meshes,fit,probes] of fallbackLotCases) {
  test('fallback lot geometry: '+name, () => {
    const d=setup();
    const r=JSON.parse(d.run(`(() => {
      PhysicsArena.resetCityPhysics();
      const template=new THREE.Group(), mat=new THREE.MeshBasicMaterial();
      for (const [w,h,d,x,z] of ${JSON.stringify(meshes)}) {
        const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
        m.position.set(x,h/2,z);template.add(m);
      }
      KayKitAssetVault.buildingTemplates=template.children.length?[template]:[];
      const before=new THREE.Box3().setFromObject(template);
      const cityWorldGroup=new THREE.Group(), rawNodes=[], rawEdges=[];
      const bp={buildings:[{cx:100,cz:50,w:${w},d:${depth},h:40,suburban:${suburban},seed:${seed}}]};
      ${section('bp.buildings.forEach((b) => {','\n      }\n\n      // Real road networks')}
      const bb=new THREE.Box3().setFromObject(cityWorldGroup);
      const after=new THREE.Box3().setFromObject(template);
      return JSON.stringify({drawn:cityWorldGroup.children.length, bounds:[bb.min.x-100,bb.max.x-100,bb.min.z-50,bb.max.z-50], unchanged:before.equals(after), hits:${JSON.stringify(probes)}.map(([x,z])=>PhysicsArena.wallAt(100+x,50+z,.1,1))});
    })()`));
    assert.equal(r.drawn,1);
    assert.ok(r.unchanged,'the shared asset template must not be resized');
    if(fit) {
      assert.ok(r.bounds[0]>=-w/2-.001 && r.bounds[1]<=w/2+.001 && r.bounds[2]>=-depth/2-.001 && r.bounds[3]<=depth/2+.001,'kit fits inside its reserved lot: '+r.bounds);
    }
    assert.deepEqual(r.hits,probes.map(p=>p[2]),'collider agrees with the floor-level model, not the reserved lot');
  });
}

// Owner's report, 2026-12-25: things a ride simply goes through. A tram is 13 m long but was a disc in its middle,
// and after a hit every moving body was open to drive through until its cooldown ended.
test('traffic and trams are as long as they look, and a hit cooldown never opens a body', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    const A = PhysicsArena, at = (box, x, z, yaw) => ({ _box: box, mesh: { position: { x: 0, y: 0, z: 0 }, rotation: { y: yaw || 0 } } });
    const tram = { hw: 1.25, hl: 6.4 }, touch = (v, x, z) => { const t = A.vehicleTouch(v, x, z, 1); return t && { nx: +t.nx.toFixed(2), nz: +t.nz.toFixed(2), pen: +t.pen.toFixed(2) }; };
    app.px = 0; app.pz = -4; app.heading = 0; app.speed = 30; A.vx = 0; A.vz = 30; A.impVx = A.impVz = 0;
    A.holdOut(0, -1, 0.5, 1 / 60);
    return JSON.stringify({ end: touch(at(tram), 0, 6.8), past: touch(at(tram), 0, 8), side: touch(at(tram), 1.9, 5), beside: touch(at(tram), 2.6, 0), turned: touch(at(tram, 0, 0, Math.PI / 2), 6.8, 0),
      held: { pz: app.pz, vz: A.vz, speed: app.speed } }); })()`));
  assert.ok(r.end && r.end.nz === 1, 'the end of a tram, 6.8 m from its middle, is solid'); assert.equal(r.past, null);
  assert.ok(r.side && r.side.nx === 1, 'and so is its flank by the end'); assert.equal(r.beside, null, 'but it is no wider than it looks');
  assert.ok(r.turned && r.turned.nx === 1, 'it turns with the vehicle');
  assert.equal(r.held.pz, -4.5); assert.equal(r.held.vz, 0, 'nothing moves into it'); assert.ok(r.held.speed < 30 && r.held.speed > 20, 'the ride is slowed, not stopped dead');
  const src = section('        // PURE KINETIC VEHICULAR COMBAT CLASH', '        // 3C. Narrow Shortcut');
  assert.equal((src.match(/this\.holdOut\(/g) || []).length, 3, 'the monster, a vehicle and a tram each hold the ride out during their cooldown');
});

test('a bus or a tram turns a ride aside, round its nearer corner, and never pins it', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const A = PhysicsArena, bus = { _box: { hw: 1.8, hl: 5 }, mesh: { position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 } } }; FeelFX.scrape = () => {};
    const go = (x, heading) => { app.px = x; app.pz = -6; app.heading = heading; app.speed = 38; A.impVx = A.impVz = 0; const into = A.glanceOff(bus, 0, -1); return { into, side: A.impVx, spin: A.yawSpinVel, speed: app.speed }; };
    const right = go(0.8, 0), left = go(-0.8, 0), graze = go(0, 1.4);
    app.px = 0.3; app.pz = -6; app.heading = 0; app.speed = 20; A.vx = A.impVx = A.impVz = 0; A.vz = 20;
    for (let i = 0; i < 40; i++) A.holdOut(0, -1, 0, 1 / 60, bus);
    const slid = app.px; const mx = app.px; app.speed = 20; for (let i = 0; i < 40; i++) A.holdOut(0, -1, 0, 1 / 60);
    return JSON.stringify({ right, left, graze, slid, monster: app.px - mx }); })()`));
  assert.ok(r.right.side > 5 && r.left.side < -5 && r.right.spin * r.left.spin < 0, 'toward the nearer corner: ' + JSON.stringify(r));
  assert.ok(r.right.speed > 38 * 0.5 && r.graze.speed > 38 * 0.97, 'square on it keeps over half its speed, along the flank nearly all');
  assert.ok(r.slid > 2.5, 'held against it, it slides on past'); assert.equal(r.monster, 0, 'a monster is there to be rammed: no slipping round it');
});

// Rule 8: cooldown never opens a solid body; a centre overlap has a finite
// contact radius and a unit separation normal, just like an ordinary ram.
// The Titan can pounce onto the exact position of a stationary rider.
for (const kind of ['city monster', 'Titan armour', 'Titan core car']) {
  for (const gap of [0, 0.01, 2]) {
    for (const cooldown of [false, true]) {
      test('boss centre contact: '+kind+' gap='+gap+' cooldown='+cooldown, () => {
        const d = collisionFrame('ram recoil', false, 1000, `
          world.items=[]; const b=world.boss; b.x=${gap}; b.z=0;
          b.curSpd=20; app.speed=0; PhysicsArena.vx=PhysicsArena.vz=0;
          app.invulnTimer=10; PhysicsArena.bossHitCooldown=${cooldown?1:0};
          b.hitR=4;
          if (${JSON.stringify(kind)}!=='city monster') {
            FinalDuel.b=b; FinalDuel.form=${kind==='Titan armour'?1:2};
            FinalDuel._dims=()=>({hw:${kind==='Titan armour'?8:2},hd:${kind==='Titan armour'?6:4},h:10});
            b.hitR=FinalDuel._contactR(b,app.px,app.pz);
          }
          app.expectedContact=b.hitR+MOUNTS[app.mountId].radius;
        `);
        const result=d.run(`({x:app.px,z:app.pz,r:world.boss.hitR,contact:app.expectedContact,
          distance:Math.hypot(app.px-world.boss.x,app.pz-world.boss.z),
          vx:PhysicsArena.impVx,vz:PhysicsArena.impVz,hp:world.boss.hp,hearts:app.hearts})`);
        assert.ok([result.x,result.z,result.r,result.vx,result.vz].every(Number.isFinite), 'contact must be finite: '+JSON.stringify(result));
        assert.ok(result.distance>=result.contact-1e-6, 'solid body must separate the rider: '+JSON.stringify(result));
        if(cooldown) assert.equal(result.hp,1000,'cooldown never counts another blow');
        assert.equal(result.hearts,3,'no loss on an invulnerable parked rider');
      });
    }
  }
}

for(const gap of [0, 0.01, 2]) {
  test('boss centre contact: grind and release gap='+gap, () => {
    const d=setup();
    const r=d.run(`(()=>{
      app.mode='driving';app.mountId='car';app.px=0;app.pz=0;app.heading=Math.PI/2;app.keys.up=true;
      const A=PhysicsArena,b={x:${gap},z:0,hitR:4,hp:1000,curSpd:8};
      world.boss=b;A.grind={t:1,ticks:1,next:1};A.impVx=A.impVz=0;
      A.updateGrind(.05,MOUNTS.car.radius);
      const moved=Math.hypot(app.px-b.x,app.pz-b.z);
      // Exercise release at the same singularity independently.
      app.px=0;app.pz=0;A._endGrind(b);
      return {moved,expected:${gap}+(4+MOUNTS.car.radius+.5-${gap})*followK(9,.05),imp:Math.hypot(A.impVx,A.impVz),active:!!A.grind};
    })()`);
    assert.ok(Math.abs(r.moved-r.expected)<1e-6, 'latch separates along a unit normal: '+JSON.stringify(r));
    assert.ok(Math.abs(r.imp-8)<1e-6, 'release applies its normal impulse: '+JSON.stringify(r));
    assert.equal(r.active,false);
  });
}

for(const gap of [0, 0.01, 2]) {
  test('boss centre contact: form-break throws the rider clear gap='+gap, () => {
    const d=duelResources();
    const r=d.run(`(()=>{
      const F=FinalDuel,b=attackBoss; F.form=1;F.pool=10;F.state='stalk';F.breaking=false;
      F.last=null; b.maxHp=F._hp(0); b.x=${gap};b.z=0;
      app.px=0;app.pz=0;app.heading=Math.PI/2;PhysicsArena.vx=20;PhysicsArena.vz=0;
      F._cancelAttack=silent;F._onDamage(10);
      return {form:F.form,breaking:F.breaking,dx:F.breakHit.ux,dz:F.breakHit.uz};
    })()`);
    assert.equal(r.form,2);assert.equal(r.breaking,true);
    assert.ok(Math.abs(r.dx+1)<1e-9 && Math.abs(r.dz)<1e-9, 'form change must throw the rider clear, not keep it in the core: '+JSON.stringify(r));
  });
}

// The same invariant applies before the city chase and in its parallel escape
// stage, not only in the main physical contact block and the final duel.
for (const gap of [0, .005, 2]) {
  test('boss centre contact: city ellipse and warning gap='+gap, () => {
    const d=setup();
    const r=d.run(`(()=>{
      const b={x:${gap},z:0,yaw:0,hitR:4,life:{foot:{hw:4,hl:7}},mesh:{visible:true}};
      Object.assign(app,{mode:'driving',phase:'warning',paused:false,mountId:'car',px:0,pz:0,heading:Math.PI/2,speed:20});
      PhysicsArena.vx=20;PhysicsArena.vz=PhysicsArena.impVx=PhysicsArena.impVz=0;
      StageFlow.boss=b;StageFlow.phase='warning';StageFlow.t=0;let starts=0;
      StageFlow.startRampage=()=>{starts++;};BossLife.animate=BossLife.onHit=PhysicsArena.addImpactFeedback=silent;
      const radius=BossLife.contactR(b, app.px, app.pz), expected=radius+MOUNTS.car.radius+.4;
      StageFlow.update(.05);
      return {radius,expected,starts,dist:Math.hypot(app.px-b.x,app.pz-b.z)};
    })()`);
    assert.ok(Number.isFinite(r.radius),'ordinary body ellipse must be finite');
    assert.equal(r.starts,1,'touch triggers the warning-to-rampage transition once');
    assert.ok(Math.abs(r.dist-r.expected)<1e-6,'warning contact separates the rider: '+JSON.stringify(r));
  });
  test('boss centre contact: escape solid while hit cooldown runs gap='+gap, () => {
    const d=escapeFixture();
    const r=d.run(`(()=>{
      const E=BonusEscape,b=E.b; Object.assign(b,{x:${gap},z:0,yaw:0});
      Object.assign(app,{px:0,pz:0,heading:Math.PI/2,speed:0,invulnTimer:10});
      PhysicsArena.vx=PhysicsArena.vz=0; E.spd=0;E.stun=10;E.hitCd=1;
      E.leapCd=E.chargeCd=99;E.leap=E.charge=null;E.clock=0;
      MonsterKit.update=silent;FinalDuel._dims=()=>({hw:8,hd:6,h:12});
      E.update(.05,true);
      const expected=MOUNTS.car.radius+Math.max(2,FinalDuel._contactR(b,app.px,app.pz)-.4);
      return {expected,dist:Math.hypot(app.px-b.x,app.pz-b.z),hits:BonusRunner.hits};
    })()`);
    assert.ok(Number.isFinite(r.expected),'escape ellipse must be finite');
    assert.ok(Math.abs(r.dist-r.expected)<1e-6,'escape body separates even during hit cooldown: '+JSON.stringify(r));
    assert.equal(r.hits,0,'no cooldown damage');
  });
}
// Rule 8: measured vehicle contacts are in world metres, including the root
// scale applied to regular traffic by spawnCityTrafficAndStreetLife. The
// existing moving-body guard uses precomputed unit boxes; exercise the
// actual geometry-to-box path before the same vehicleTouch consumer.
for (const [label, width, length, scale, yaw] of [
  ['car',1.92,4.32,1.24,0], ['turned car',1.92,4.32,1.24,Math.PI/2],
  ['bus',2.48,7.8,1.12,0.73], ['tram',2.52,12.6,1,Math.PI/2],
  ['scaled-down model',2.48,7.8,.75,-.5],
]) {
  test('moving contact uses displayed vehicle scale: '+label,()=>{
    const d=setup();
    const r=d.run(`(()=>{
      const m=new THREE.Group();m.scale.setScalar(${scale});m.rotation.y=${yaw};m.position.set(35,0,-22);
      const body=new THREE.Mesh(new THREE.BoxGeometry(${width},1.8,${length}),new THREE.MeshBasicMaterial());body.position.y=1;m.add(body);
      const beam=new THREE.Mesh(new THREE.BoxGeometry(6,.01,30),new THREE.MeshBasicMaterial({transparent:true,opacity:.2}));m.add(beam);
      const v={mesh:m},A=PhysicsArena, radius=.92;
      const box=A.vehicleBox(v), at=(x,z)=>{const c=Math.cos(m.rotation.y),s=Math.sin(m.rotation.y);return !!A.vehicleTouch(v,m.position.x+x*c+z*s,m.position.z-x*s+z*c,radius);};
      const w=${width}*${scale}/2*.94, l=${length}*${scale}/2*.96;
      return {hw:box.hw,hl:box.hl,hits:[at(w+radius-.05,0),at(0,l+radius-.05),at(w+radius+.05,0),at(0,l+radius+.05)]};
    })()`);
    assert.ok(Math.abs(r.hw-width*scale/2*.94)<1e-5, 'measured half-width in world units: '+r.hw);
    assert.ok(Math.abs(r.hl-length*scale/2*.96)<1e-5, 'measured half-length in world units: '+r.hl);
    assert.deepEqual(Array.from(r.hits),[true,true,false,false]);
  });
}

// Ghost Weave's established traffic exception must also cover the new box
// contact at the end of a long vehicle, not merely its old centre circle.
// Run the actual traffic collision branch, including cooldown and the
// once-per-car-per-weave core-II reward.
for(const [label,bus,end,cooldown,ghost,core,expectPass] of [
  ['car nose',false,2.95,0,true,2,true],
  ['bus end',true,5.6,0,true,2,true],
  ['bus end cooldown',true,5.6,.4,true,2,true],
  ['bus end basic weave',true,5.6,0,true,0,true],
  ['bus centre existing',true,2,0,true,2,true],
  ['bus end ordinary collision',true,5.6,0,false,2,false],
  ['bus end ordinary cooldown',true,5.6,.4,false,2,false],
]){
  test('moving contact preserves traffic weave ownership: '+label,()=>{
    const d=collisionFrame(bus?'bus':'traffic',false,1000,`
      world.items=[]; app.mountId='bike'; app.heading=0;app.speed=24;app.px=0;app.pz=-${end};
      app.boostGauge=20;app.py=0; app.hearts=3;
      PhysicsArena.vx=0;PhysicsArena.vz=24;PhysicsArena.impVx=PhysicsArena.impVz=0;
      const car=world.aiCars[0];car.mesh.position.x=car.mesh.position.z=0;car.mesh.rotation.y=Math.PI;
      car._box={hw:${bus?1.8:1.2},hl:${bus?5:2.2}};car.hitCooldown=${cooldown};
      MountSkills.ghosting=()=>${ghost};MountSkills.weaveId=7;Parts.core=()=>${core};RideDamage.take=Impact.hit=()=>({mag:.5});
      app.beforeZ=app.pz;
    `);
    const r=d.run('({z:app.pz,speed:app.speed,gauge:app.boostGauge,hearts:app.hearts,hit:world.aiCars[0].hitCooldown,weave:world.aiCars[0]._ghostBpAt})');
    if(expectPass){
      assert.equal(r.z,-end);assert.equal(r.speed,24);assert.equal(r.hearts,3);
      assert.equal(r.gauge,core===2?28:20);
      assert.equal(r.weave,core===2?7:undefined);
      d.run('collisionBoundary.call(PhysicsArena)');
      assert.equal(d.app.boostGauge,core===2?28:20,'same car is rewarded once in one weave');
    }else{
      assert.ok(r.z < -end || r.speed < 24,'ordinary contact still resolves');
      assert.equal(r.weave,undefined);
    }
  });
}

// Rule 8's "turn aside and round the nearer corner" applies to backing up,
// too. Use the reachable reverse speed (20 km/h) and the same world velocity
// with the nose turned 180 degrees; contact dynamics must agree.
for (const [label, hw, hl] of [['car',1.2,2.2],['bus',1.8,5],['tram',1.25,6.4]]) {
  test('moving contact follows actual travel direction: '+label,()=>{
    const d=setup();
    const r=d.run(`(()=>{
      const A=PhysicsArena,v={_box:{hw:${hw},hl:${hl}},mesh:{position:{x:0,y:0,z:0},rotation:{y:0}}};
      const go=(sign, angle=0, vehicle=v)=>{
        app.heading=angle+(sign<0?Math.PI:0);app.speed=sign*20/3.6;
        app.px=.8;app.pz=-${hl}-.8;
        A.vx=Math.sin(app.heading)*app.speed;A.vz=Math.cos(app.heading)*app.speed;A.impVx=A.impVz=0;
        FeelFX.scrape=()=>{};
        A.holdOut(0,-1,.1,1/60,vehicle);
        const held={x:app.px,vz:A.vz,speed:Math.abs(app.speed)};
        app.speed=sign*20/3.6;
        const square=A.glanceOff(v,0,-1);
        return {held,square,speed:Math.abs(app.speed),side:A.impVx};
      };
      return {forward:go(1),reverse:go(-1),alongF:go(1,.9),alongR:go(-1,.9),monsterF:go(1,0,null),monsterR:go(-1,0,null)};
    })()`);
    for(const [f,b] of [[r.forward,r.reverse],[r.alongF,r.alongR],[r.monsterF,r.monsterR]]){
      for(const key of ['x','vz','speed']) assert.ok(Math.abs(f.held[key]-b.held[key])<1e-8,'matching holdOut '+key);
      for(const key of ['square','speed','side']) assert.ok(Math.abs(f[key]-b[key])<1e-8,'matching glanceOff '+key);
    }
    assert.ok(r.reverse.held.x>.8,'backing ride slips round the vehicle');
    assert.equal(r.monsterR.held.x,.8,'monster has no side slip');
  });
}

test('moving contact follows actual travel direction: deep overlap traces entry side',()=>{
  const d=setup();
  const r=d.run(`(()=>{
    const A=PhysicsArena,v={_box:{hw:1.2,hl:2.2},mesh:{position:{x:0,y:0,z:0},rotation:{y:0}}};
    const touch=(heading,speed)=>{app.heading=heading;app.speed=speed;
      const t=A.vehicleTouch(v,.65,-1.55,.92);return {nx:t.nx,nz:t.nz,pen:t.pen};};
    return {f:touch(0,20/3.6),b:touch(Math.PI,-20/3.6)};
  })()`);
  assert.ok(r.f.nz<-.99,'entry side, not nearest flank');
  for(const k of ['nx','nz','pen']) assert.ok(Math.abs(r.f[k]-r.b[k])<1e-8,'same entry side in reverse: '+k);
});

test('the key light never comes in flat, and never along the starting street', () => {
  const d = setup();
  const r = JSON.parse(d.run(`JSON.stringify((() => {
    const out = [], v = new THREE.Vector3();
    for (const axis of [0, 0.7, 2.4, -1.1]) for (let az = -180; az < 180; az += 15) for (const el of [6, 19, 42, 70]) {
      SunRig.axis = axis;
      const a = az * Math.PI / 180, e = el * Math.PI / 180;
      SunRig.direction(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a), v);
      const off = Math.abs(((Math.atan2(v.x, v.z) - axis) % Math.PI + Math.PI) % Math.PI);
      out.push([Math.asin(v.y) * 180 / Math.PI, Math.min(off, Math.PI - off) * 180 / Math.PI, v.length(), el]);
    }
    SunRig.axis = null;
    return out;
  })())`));
  for (const [elev, across, len, el] of r) {
    assert.ok(Math.abs(len - 1) < 1e-9);
    assert.ok(elev >= 39.9 && (el < 40 || Math.abs(elev - el) < 1e-6), 'a low sun is lifted, a high one is kept: ' + elev);
    assert.ok(across >= 57.9, 'light from the side of the street: ' + across);
  }
});

test('shadows stay still while the ride moves: the shadow map moves in whole texels', () => {
  const d = setup();
  const r = JSON.parse(d.run(`JSON.stringify((() => {
    const light = new THREE.DirectionalLight(); light.shadow.mapSize.set(1536, 1536);
    Object.assign(light.shadow.camera, { left: -76, right: 76, top: 76, bottom: -76 });
    const texel = 152 / 1536, bad = [];
    let reach = 1e9;
    for (let i = 0; i < 40; i++) {
      const px = i * 0.37, pz = -i * 0.91, dir = SunRig.place(light, 60, 120, -90, px, pz, 0.4, true).clone();
      const x = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), y = new THREE.Vector3().crossVectors(dir, x), t = light.target.position;
      for (const a of [t.dot(x) / texel, t.dot(y) / texel]) if (Math.abs(a - Math.round(a)) > 1e-6) bad.push(a);
      reach = Math.min(reach, (t.x - px) * Math.sin(0.4) + (t.z - pz) * Math.cos(0.4));
    }
    return { bad, reach };
  })())`));
  assert.deepEqual(r.bad, []);
  assert.ok(r.reach > 25, 'most of the map lies ahead of the ride: ' + r.reach);
});

test('every sculpted monster stands on wheels or legs of its own that reach the street', () => {
  const d = setup();
  const r = JSON.parse(d.run(`JSON.stringify((() => {
    const out = {}, box = new THREE.Box3();
    for (const c of GLOBE_CITIES.concat([TUTORIAL_CITY]).filter((c) => c && c.boss)) {
      const t = c.boss.cityTheme, l = c.boss.locomotion, q = out[t] = { l };
      if (l !== 'walker_legs') {
        q.wheel = !!MonsterLimbs.WHEELS[t];
        const w = MonsterLimbs.wheelSet(t, 0.6, 0.44)(), w2 = box.setFromObject(w);
        q.size = [w2.max.y, -w2.min.y, w2.max.x, -w2.min.x]; q.meshes = w.children.length;
      }
      if (/legs/.test(l)) {
        q.leg = !!MonsterLimbs.LEGS[t];
        q.foot = [-1, 1].map((s) => { const g = MonsterLimbs.leg(t, s, MonsterLimbs.legMaterial(t)); g.hipPivot.updateMatrixWorld(true); box.setFromObject(g.hipPivot); return [box.min.y, s > 0 ? box.max.x : -box.min.x]; });
      }
    }
    return out;
  })())`));
  assert.ok(Object.keys(r).length >= 15);
  for (const [t, q] of Object.entries(r)) {
    if (q.l !== 'walker_legs') {
      assert.ok(q.wheel, t + ' has its own wheel');
      assert.ok(q.size.every((v, i) => Math.abs(v - (i < 2 ? 0.6 : 0.22)) < 0.06), t + ' wheel keeps the size the body was fitted to: ' + q.size);
      assert.ok(q.meshes <= 2, t + ' wheel is two draw calls at most');
    }
    if (q.foot) {
      assert.ok(q.leg, t + ' has its own leg');
      for (const [y, x] of q.foot) { assert.ok(Math.abs(y + 1.13) < 0.08, t + ' foot stands on the street: ' + y); assert.ok(x > 1.2, 'the leg reaches out to its own side'); }
      assert.ok(Math.abs(q.foot[0][1] - q.foot[1][1]) < 1e-3, 'left and right mirror');
    }
  }
});

test('a tree turns a ride aside, takes less speed than a wall and never a heart', () => {
  const at = { cx: 12, cz: 0, r: 0.3, h: 4 }, tree = Object.assign({ tree: true }, at);
  const wall = wallFrame(8, 13, 30, 1.2, 1.2, at), bark = wallFrame(8, 13, 30, 1.2, 1.2, tree);
  assert.ok(bark.speed > wall.speed + 1, 'an off-centre hit keeps more speed: ' + bark.speed + ' against ' + wall.speed);
  const d = setup();
  const r = d.run(`(() => {
    const out = {};
    for (const tree of [null, { cx: 0, cz: 2, r: 0.3 }]) {
      let hearts = 0;
      const lose = PhysicsArena.losePlayerHearts, take = RideDamage.take, hit = Impact.hit, fb = PhysicsArena.addImpactFeedback, burst = FXPool.spawnBurst, scrape = FeelFX.scrape;
      PhysicsArena.losePlayerHearts = (h) => { hearts += h; }; RideDamage.take = Impact.hit = PhysicsArena.addImpactFeedback = FXPool.spawnBurst = FeelFX.scrape = () => null;
      Object.assign(app, { mode: 'driving', mountId: 'car', px: 0.1, pz: 0, heading: 0, speed: 40 }); PhysicsArena.impVx = PhysicsArena.impVz = 0; PhysicsArena.collisionCooldown = 0;
      PhysicsArena._hitWall({ nx: 0, nz: -1, pen: 0.1 }, 1.25, 'wood', tree);
      out[tree ? 'tree' : 'wall'] = { hearts, side: Math.abs(PhysicsArena.impVx) };
      PhysicsArena.losePlayerHearts = lose; RideDamage.take = take; Impact.hit = hit; PhysicsArena.addImpactFeedback = fb; FXPool.spawnBurst = burst; FeelFX.scrape = scrape;
    }
    return JSON.stringify(out);
  })()`), o = JSON.parse(r);
  assert.ok(o.wall.hearts > 0 && o.tree.hearts === 0, r);
  assert.ok(o.tree.side > 4 && o.wall.side < 0.5, 'square on, it slides round the trunk: ' + r);
});

for (const [label, yaw, speed, gain] of [['going the same way', 0, 15, 4.2], ['coming the other way', Math.PI, 15, 12.6], ['parked facing the ride', Math.PI, 0, 4.2]]) {
  test('brushing past a car ' + label + ' pays ' + (gain > 5 ? 'three times as much' : 'the ordinary share'), () => {
    const d = collisionFrame('traffic', false, 1000, `
      world.items = []; app.mountId = 'car'; app.heading = 0; app.speed = 24; app.px = 0; app.pz = 0; app.py = 0; app.boostGauge = 20; app.hearts = 3;
      PhysicsArena.vx = 0; PhysicsArena.vz = 24; PhysicsArena.impVx = PhysicsArena.impVz = 0; PhysicsArena.holdDashActive = false;
      const car = world.aiCars[0]; car.speed = ${speed}; car.mesh.position.x = 4.6; car.mesh.position.z = 0; car.mesh.rotation.y = ${yaw}; car._box = { hw: 1.2, hl: 2.2 };
      FXPool.addFloatingText = SoundStudio.playSlipstreamWhoosh = SoundStudio.playMaleCommentary = FeelFX.vibrate = silent;
    `);
    const r = d.run('({ gauge: app.boostGauge, hearts: app.hearts })');
    assert.equal(r.hearts, 3);
    assert.ok(Math.abs(r.gauge - 20 - gain) < 1e-6, 'gauge +' + (r.gauge - 20));
  });
}
