// node --test tools/qa/unit/world_camera.devices.cjs
// world camera tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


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
  assert.ok(fs.existsSync(path.join(QA, 'collision_audit.py')));
});
