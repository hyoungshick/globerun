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

test('the Titan bounds in on a racer who keeps away, gives ground to a ram, and steps out of a charge it sees coming', () => {
  const h = duelMoves(); h.FD._dims = () => ({ hw: 6, hd: 5, h: 20 });
  const put = (bx, bz, pz) => { h.b.x = bx; h.b.z = bz; h.app.px = 0; h.app.pz = pz; h.FD.hop = null; h.FD.state = 'stalk'; };
  const gap = () => Math.hypot(h.b.x - h.app.px, h.b.z - h.app.pz);
  const fly = () => { let top = 0, n = 0; while (h.FD.hop && n++ < 200) top = Math.max(top, h.FD._updateHop(h.b, 1 / 60, false)); return top; };
  // 90 m off: a high bound toward the racer that stops well short of them
  put(0, 0, 90); h.FD._startHop(h.b, 90, 6, 'in');
  assert.ok(fly() > 3, 'it leaves the ground');
  assert.ok(gap() < 80 && gap() > 45, 'nearer, never onto the racer: ' + gap());
  // rammed from 14 m: a low, quick bound straight back, and it stands there a moment
  put(0, 0, 14); h.FD.recoil = true; h.FD._startHop(h.b, 14, 6, 'back');
  const low = fly();
  assert.ok(low > 0.5 && low <= 2.5, 'low enough to be rammed still: ' + low);
  assert.ok(Math.abs(h.b.x) < 1e-6 && gap() > 14 + 20, 'along the line of the blow: ' + gap());
  assert.equal(h.FD.recoil, false); assert.ok(h.FD.holdT > 0.5);
  // with its back to the wall it goes out to the side instead of into the wall
  h.FD.R = 40; put(0, -15.5, 0); h.FD._startHop(h.b, 15.5, 6, 'back'); fly();
  assert.ok(Math.abs(h.b.x) > 5 && Math.hypot(h.b.x, h.b.z) <= 16 + 1e-6, 'aside, inside the rink: ' + [h.b.x, h.b.z]);
  h.FD.R = 200;
  // a sidestep goes across the racer's line, and it answers with a charge of its own
  put(0, 0, 30); h.FD.counter = false; h.FD.gap = 2; h.FD._startHop(h.b, 30, 6, 'aside'); fly();
  assert.ok(Math.abs(h.b.x) > 12 && Math.abs(h.b.z) < 1e-6, 'across the line: ' + [h.b.x, h.b.z]);
  assert.equal(h.FD.counter, true); assert.ok(h.FD.gap <= 0.3 && h.FD.evadeCd >= h.FD.EVADE.every[0]);
  // what it sees coming: a racer driving straight at it at speed, about a second away, once it has been rammed
  const seen = (vx, vz, speed, more) => { put(0, 0, 40); h.FD.evadeCd = 0; h.FD.rams = 1; h.app.superDashTimer = 0; Object.assign(h.arena, { vx, vz }); h.app.speed = speed; if (more) more(); return h.FD._chargedAt(h.b, 40, 6); };
  assert.equal(seen(0, -30, 30), true);
  assert.equal(seen(0, -8, 8), false, 'too slow to be a charge');
  assert.equal(seen(30, 0, 30), false, 'driving past, not at it');
  assert.equal(seen(0, -30, 30, () => { h.FD.rams = 0; }), false, 'the first ram is never dodged');
  assert.equal(seen(0, -30, 30, () => { h.app.superDashTimer = 0.5; }), false, 'a dash is too quick for it');
  assert.equal(seen(0, -30, 30, () => { h.FD.evadeCd = 3; }), false, 'not twice in a row');
  // the car form does not hop, and an attack or a stun ends a hop in the air
  h.FD.car = {}; h.FD.hop = null; h.FD._startHop(h.b, 40, 6, 'in');
  assert.equal(h.FD.hop, null);
  h.FD.car = null; put(0, 0, 90); h.FD._startHop(h.b, 90, 6, 'in'); h.FD.state = 'beamAim';
  assert.equal(h.FD._updateHop(h.b, 1 / 60, false), 0);
  assert.equal(h.FD.hop, null);
});

test('the core car jousts: it runs out in a straight line, never into the wall, and a pass carries it well beyond the racer', () => {
  const h = duelMoves(); h.FD.R = 112;
  const out = (bx, bz, px, pz) => { h.b.x = bx; h.b.z = bz; h.app.px = px; h.app.pz = pz; return h.FD._runOut(h.b); };
  // straight away from the racer, far enough to turn and come back
  let w = out(0, 10, 0, 0);
  assert.ok(Math.abs(w.x) < 1e-6 && w.z > 60, JSON.stringify(w));
  // inside the rink
  w = out(60, 60, 40, 40);
  assert.ok(Math.hypot(w.x, w.z) <= 112 - 16 + 1e-6);
  // cornered against the wall: across the middle, not along the wall
  w = out(0, 92, 0, 70);
  assert.ok(w.z < 0, 'across the rink: ' + JSON.stringify(w));
  const J = h.FD.JOUST;
  assert.ok(J.past >= 45 && J.open >= 2.5 && J.from <= 100, 'a miss ends far enough off to be run at, and stays open long enough to get there');
  const car = section(src('05q_final_duel'), "          } else if (this.state === 'dash') {", '        // drive: turn, speed, and a slide on the ice');
  assert.match(car, /> this\.JOUST\.past/);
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

test('the boss blows are sharp: the charge sets and goes at once, the pounce hangs and then drops', () => {
  const h = duelMoves(), L = h.FD.LUNGE, P = h.FD.LEAP;
  // the charge: no more turning for the last beat, then fastest off the mark and never slower than the racer's pace
  assert.ok(L.set >= 0.15 && L.set <= 0.3, 'a beat to step out of its line once it is set');
  assert.ok(L.burst >= 1.8 && L.end >= 1 && L.burst > L.end);
  const ground = (L.burst + L.end) / 2 * L.sec;
  assert.ok(ground > 1.2 && ground < 1.4 && L.sec < 1, 'the ground of the old charge (1.32) in less time: ' + ground);
  const upd = src('05q_final_duel');
  const aim = section(upd, "} else if (this.state === 'aim') {", "} else if (this.state === 'lunge') {");
  assert.match(aim, /if \(this\.st > this\.LUNGE\.set\) turn\(/);
  assert.match(aim, /this\.vx = Math\.sin\(b\.yaw\) \* ref \* this\.LUNGE\.burst/, 'at full speed from the first frame');
  // the pounce: it hangs longer and comes down in the last third, faster and faster, never before the circle has locked
  const at = (k) => h.FD._pounceAt(k);
  assert.ok(P.dive >= 0.62 && P.air * (1 - P.dive) < P.lock, 'the dive starts after the circle is locked');
  assert.ok(at(P.dive).y > 0.95 && at(P.dive).way <= 0.6 + 1e-9, 'still up, short of the target');
  const a = at(P.dive + (1 - P.dive) * 0.5), e = at(1);
  assert.ok(a.y > 0.8 && e.y === 0 && Math.abs(e.way - 1) < 1e-9, 'half way through the dive it has barely dropped: ' + a.y);
  let prev = at(0); for (let k = 0.02; k <= 1.0001; k += 0.02) { const q = at(k); assert.ok(q.way >= prev.way - 1e-9, 'never back along its way'); prev = q; }
});

test('the boss blows are heavy: where one lands the ice takes a collision and a racer just outside is heaved, unhurt', () => {
  const h = duelMoves();
  const slam = (px, py) => { Object.assign(h.arena, { impVx: 0, impVz: 0, camTrauma: 0 }); h.app.px = px; h.app.pz = 0; h.app.py = py || 0; h.app.speed = 30; h.impact.hits.length = 0; h.hurts.length = 0; h.FD._slam(0, 0, 12, 1); return { vx: h.arena.impVx, shake: h.arena.camTrauma, hits: h.impact.hits.length, speed: h.app.speed }; };
  const near = slam(16), far = slam(60), air = slam(16, 2), under = slam(6);
  assert.equal(near.hits, 1, 'one collision, sounded by Impact');
  assert.ok(near.vx > 3 && near.speed < 30, 'heaved away from it: ' + JSON.stringify(near));
  assert.ok(near.shake > far.shake && far.shake > 0, 'the ground shakes less with distance');
  assert.equal(far.vx, 0); assert.equal(air.vx, 0, 'not in the air');
  assert.equal(under.vx, 0, 'under it is the blow itself, not the heave');
  assert.equal(h.hurts.length, 0, 'the weight alone never costs a heart');
  // a charge that misses goes by with a gust and a shove to the side, once
  h.FD.windDone = false; Object.assign(h.arena, { impVx: 0, impVz: 0 }); h.b.x = 0; h.b.z = 0; h.app.px = 9; h.app.pz = 1; h.app.py = 0;
  h.FD._windPast(h.b, 15, 0); const first = h.arena.impVx; h.FD._windPast(h.b, 15, 0);
  assert.ok(first > 1 && h.arena.impVx === first, 'pushed away from its side, once: ' + first);
  h.FD.windDone = false; h.arena.impVx = 0; h.app.px = 30; h.FD._windPast(h.b, 15, 0);
  assert.equal(h.arena.impVx, 0, 'nothing far from its line');
  const upd = src('05q_final_duel');
  assert.doesNotMatch(section(upd, '      _slam(x, z, r, w) {', '      // The boss\'s own weight shakes the ground'), /PhysicsArena\.freeze|ScreenFlash\.|FeelFX\.feedback\(|FeelFX\.flash/, 'no freeze and no flash: those mean the racer was hit');
});

test('hitting the final boss is not made harder: the core car has no dodge out of a ram', () => {
  const upd = src('05q_final_duel');
  assert.doesNotMatch(upd, /'swerve'|_tailed\(/, 'no jink aside from a racer on its tail');
  const h = duelMoves();
  assert.ok(h.FD.JOUST.burst > 1 && h.FD.JOUST.burst <= 1.4, 'the core car leaves at once, a little over its pace');
  assert.match(section(upd, "} else if (this.state === 'spin') {", "} else if (this.state === 'dash') {"), /this\.cv = cruise \* this\.JOUST\.burst;[^\n]*\n\s*this\.cvx = Math\.sin\(b\.yaw\) \* this\.cv/, 'at speed from the first frame');
});
