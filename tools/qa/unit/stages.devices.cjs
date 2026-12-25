// node --test tools/qa/unit/stages.devices.cjs
// stages tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, saveStoreDevice } = require('../lib/save_fixture.cjs');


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

test('Ring Rush keeps the horizontal and vertical limits and ignores approaches', () => {
  assert.deepEqual(ringPass([[3.8,-1.5], [3.8,1.5]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-1], [0,1]], 1 / 30), [1, 3]);
  assert.deepEqual(ringPass([[0,-1,6], [0,1,6]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-4], [0,-1]]), [0, 0]);
  assert.deepEqual(ringPass([[0,-1], [0,10], [0,1]]), [0, 0]);
});

// AGENTS.md tells every coding agent which mechanism owns which kind of bug. A rule that names a
// mechanism, method, file or test the code no longer has sends the next agent the wrong way, so the
// document is checked like code: rename a mechanism and this fails until AGENTS.md is updated too.
test('AGENTS.md names only mechanisms the code still has', () => {
  const root = path.resolve(QA, '../..');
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
    // Files, as in `tools/qa/unit/save.cjs` or `src/06_live_api_gameloop_bootstrap.js`
    if (/^(src|tools\/qa|scripts)\/[\w./-]+$/.test(c) && !fs.existsSync(path.join(root, c))) missing.push(c);
    if (/^\w+\.py\b/.test(c) && !fs.existsSync(path.join(QA, c.split(' ')[0]))) missing.push(c);
  }
  // Tests quoted by name ("Enforced by: ...") must exist in the QA harnesses.
  const harness = ['unit', 'lib'].flatMap(d => fs.readdirSync(path.join(QA, d)).filter(f => f.endsWith('.cjs')).map(f => fs.readFileSync(path.join(QA, d, f), 'utf8'))).join('\n');
  for (const m of doc.matchAll(/"([a-z][^"\n]{12,})"/g)) if (!harness.includes(m[1])) missing.push(`test "${m[1]}"`);
  assert.deepEqual([...new Set(missing)], []);
});

test('the Titan leaps onto where the racer is going and hurts only under its circle', () => {
  // standing still: the circle settles on the racer and the landing hits
  let h = duelMoves();
  h.FD._startLeap(h.b);
  assert.equal(h.FD.state, 'leapAim');
  let top = 0;
  for (let i = 0; i < 200 && h.FD.leap; i++) { h.frame(1 / 60); top = Math.max(top, h.FD.leap ? h.FD.leap.y : 0); }
  assert.ok(top >= h.FD.HOP.high * 1.5, 'a big jump, not a hop: ' + top);
  assert.deepEqual(h.hurts, ['leap']);
  assert.ok(Math.hypot(h.b.x - 0, h.b.z - 40) < 1, 'it came down where the racer stood');
  assert.equal(h.FD.leapMark.visible, false);
  assert.equal(h.FD.state, 'recover');
  assert.equal(h.FD.openBonus, true, 'a missed or landed leap leaves it open');
  assert.ok(h.FD.landT > 0, 'it lands on bent knees');
  assert.deepEqual(h.FD.scars.map((s) => s.r), [h.FD.LEAP.r], 'and the ice stays broken over exactly the ground it hurt');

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

test('the Titan springs up fast, hangs short of the racer, and dives faster than it rose', () => {
  const F = duelMoves().FD, at = (k) => F._pounceAt(k);
  assert.deepEqual([at(0).y, at(0).way, at(1).way], [0, 0, 1]);
  assert.ok(Math.abs(at(1).y) < 1e-9);
  assert.ok(at(0.15).y > 0.6, 'off the ice in a burst');
  assert.ok(at(0.4).y > 0.95 && at(0.58).y > 0.95, 'it hangs for a beat');
  assert.ok(at(0.58).way < 0.65, 'still in front of the racer while it hangs');
  assert.ok(at(1).way - at(0.8).way > at(0.78).way - at(0.58).way - 1e-9 && at(0.8).y - at(1).y > 0.5, 'the dive speeds up');
  let last = 0;
  for (let k = 0; k <= 1.0001; k += 0.05) { assert.ok(at(Math.min(1, k)).way >= last - 1e-9, 'never backwards'); last = at(Math.min(1, k)).way; }
});

test('in the second half a pounce that misses is followed at once by another, a hit ends it', () => {
  const run = (hits, n) => {
    const h = duelMoves(); let coils = 0;
    const start = h.FD._startLeap; h.FD._startLeap = function (...a) { coils++; return start.apply(this, a); };
    h.FD._hurt = () => hits; h.FD.pounces = n; h.FD._startLeap(h.b);
    for (let i = 0; i < 600 && h.FD.state !== 'recover'; i++) h.frame(1 / 60);
    return [coils, h.FD.state, h.FD.openBonus];
  };
  assert.deepEqual(run(false, 3), [3, 'recover', true]);
  assert.deepEqual(run(true, 3), [1, 'recover', true]);
  assert.deepEqual(run(false, 1), [1, 'recover', true]);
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
