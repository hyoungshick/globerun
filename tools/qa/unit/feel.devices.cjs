// node --test tools/qa/unit/feel.devices.cjs
// feel tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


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
  const files = fs.readdirSync(path.resolve(QA, '../../src')).filter((f) => f.endsWith('.js') && !f.startsWith('01b'));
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
