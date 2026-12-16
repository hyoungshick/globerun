// node --test tools/qa/touch_input.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8');
const boot = read('src/06_live_api_gameloop_bootstrap.js');
const html = read('index.html');
function section(start, end, src = boot) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  const code = src.slice(a, b);
  assert.ok(html.includes(code), 'rebuild index.html for ' + start);
  return code;
}

function setup() {
  const noop = () => {};
  function target() {
    const events = {};
    return {
      addEventListener(type, fn) { events[type] = fn; },
      emit(type, pointerId = 1, code = 'Space', repeat = false) {
        events[type]?.({type, pointerId, code, repeat, preventDefault: noop});
      },
      classList: { add: noop, remove: noop }, setPointerCapture: noop
    };
  }
  const jump = target(), gas = target(), window = target();
  const app = { mode: 'driving', keys: {}, touch: {} };
  const arena = { downs: 0, dashes: 0, handleSpaceDown() { this.downs++; }, activateDashSurge() { this.dashes++; } };
  const document = { ...target(), getElementById: id => ({mGasBtn: gas, mJumpBtn: jump})[id] };
  const code = [
    'Object.assign(PhysicsArena, {', section('handleSpaceUp() {', 'onMountLanded(', html), '});',
    section('const DrivingInput =', 'function openOptionsModal'),
    section("window.addEventListener('blur'", 'const tcRetry ='),
    section("const jumpBtn = document.getElementById('mJumpBtn')", "window.addEventListener('resize'")
  ].join('\n');
  vm.runInNewContext(code, { app, window, document, PhysicsArena: arena, MountSkills: {}, GfxTrouble: {}, SoundStudio: {unlock: noop} });
  return { jump, gas, window, app, arena };
}

for (const type of ['pointercancel', 'lostpointercapture']) {
  test(type + ' cannot spend an armed dash', () => {
    const {jump, arena, app} = setup();
    jump.emit('pointerdown');
    arena.secondPressArmed = true;
    jump.emit(type);
    assert.equal(arena.dashes, 0);
    assert.equal(arena.secondPressArmed, false);
    assert.equal(app.touch.action, false);
  });
}
test('normal release dashes once even with subsequent capture loss', () => {
  const {jump, arena} = setup();
  jump.emit('pointerdown'); arena.secondPressArmed = true;
  jump.emit('pointerup'); jump.emit('lostpointercapture');
  assert.equal(arena.dashes, 1);
});
test('two fingers hold one action until the last release', () => {
  const {jump, arena, app} = setup();
  jump.emit('pointerdown', 1); jump.emit('pointerdown', 2);
  assert.equal(arena.downs, 1);
  jump.emit('pointerup', 1); assert.equal(app.touch.action, true);
  jump.emit('pointerup', 2); assert.equal(app.touch.action, false);
});
test('stale release after blur does not interrupt a new touch', () => {
  const {jump, window, app} = setup();
  jump.emit('pointerdown', 1); window.emit('blur');
  jump.emit('pointerdown', 2); jump.emit('lostpointercapture', 1);
  assert.equal(app.touch.action, true);
  jump.emit('pointerup', 2); assert.equal(app.touch.action, false);
});
test('gas remains down while another finger holds it', () => {
  const {gas, app} = setup();
  gas.emit('pointerdown', 1); gas.emit('pointerdown', 2);
  gas.emit('pointercancel', 1); assert.equal(app.touch.up, true);
  gas.emit('pointerup', 2); assert.equal(app.touch.up, false);
});
test('touch and keyboard share a single action', () => {
  const {jump, arena, window} = setup();
  jump.emit('pointerdown'); window.emit('keydown');
  arena.secondPressArmed = true;
  window.emit('keyup'); assert.equal(arena.dashes, 0);
  jump.emit('pointerup'); assert.equal(arena.dashes, 1);
  assert.equal(arena.downs, 1);
});
test('key repeats after blur cannot restart steering or action', () => {
  const {window, app} = setup();
  window.emit('keydown', 1, 'KeyW'); window.emit('keydown'); window.emit('blur');
  window.emit('keydown', 1, 'KeyW', true); window.emit('keydown', 1, 'Space', true);
  assert.equal(app.keys.up, false); assert.equal(app.keys.space, false);
});
