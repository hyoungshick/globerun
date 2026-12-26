// node --test tools/qa/unit/touch_input.cjs
const QA = require('node:path').join(__dirname, '..');   // paths below are relative to tools/qa
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(QA, '../..', name), 'utf8');
const boot = read('src/06_live_api_gameloop_bootstrap.js');
const html = read('index.html');
function section(start, end, src = boot) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  const code = src.slice(a, b);
  assert.ok(html.includes(code), 'rebuild index.html for ' + start);
  return code;
}

// The real admission rules (Gate, src/05h_cloud_save.js) decide which presses are taken.
const gateCode = () => section('const Gate = {', '\n    };', read('src/05h_cloud_save.js')) + '\n};';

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
  const gfx = {};
  const arena = { downs: 0, dashes: 0, handleSpaceDown() { this.downs++; }, activateDashSurge() { this.dashes++; } };
  const document = { ...target(), getElementById: id => ({mGasBtn: gas, mJumpBtn: jump})[id] };
  const code = [
    'Object.assign(PhysicsArena, {', section('handleSpaceUp() {', 'onMountLanded(', html), '});',
    gateCode(), section('const DrivingInput =', 'function openOptionsModal'),
    section("window.addEventListener('blur'", 'const tcRetry ='),
    section("const jumpBtn = document.getElementById('mJumpBtn')", "window.addEventListener('resize'")
  ].join('\n');
  const input = vm.runInNewContext(code + "\nDrivingInput", { app, window, document, PhysicsArena: arena, MountSkills: {noteSteerPress: noop}, GfxTrouble: gfx, SoundStudio: {unlock: noop} });
  return { jump, gas, window, app, arena, gfx, input };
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

function steeringInput() {
  const noop = () => {};
  const events = {};
  const row = {style: {}, setPointerCapture: noop, addEventListener(type, fn) { events[type] = fn; }};
  const button = {parentElement: row, classList: {toggle: noop}, getBoundingClientRect: () => ({left: 100, right: 100})};
  const document = {addEventListener: noop, getElementById: id => ['mLeftBtn', 'mRightBtn'].includes(id) ? button : null};
  const app = {mode: 'driving', keys: {}, touch: {}, speed: 20, heading: 0, boostGauge: 50};
  const arena = {impVx: 0, impVz: 0};
  const gfx = {};
  const code = [
    'const MountSkills = {', section('noteSteerPress(side) {', '// A monster attack passed', html), '};',
    gateCode(), section('const DrivingInput =', 'function openOptionsModal'),
    section("window.addEventListener('blur'", 'const tcRetry =')
  ].join('\n');
  vm.runInNewContext(code, {
    app, document, window: row, performance: {now: () => 1000}, PhysicsArena: arena, GfxTrouble: gfx,
    SoundStudio: {unlock: noop, playSlipstreamWhoosh: noop}, FXPool: {spawnDriftPuff: noop}, CoachTutorial: {notify: noop}
  });
  const touch = (type, pointerId = 1, clientX = 20) => events[type]({type, pointerId, clientX, preventDefault: noop});
  const key = (type, code) => events[type]({type, code});
  return {touch, key, app, arena, gfx};
}

test('holding left on the keyboard and touching left is one continuous turn', () => {
  const {touch, key, app, arena} = steeringInput();
  key('keydown', 'KeyA');
  touch('pointerdown');
  key('keyup', 'KeyA');
  assert.equal(app.touch.left, true);
  assert.equal(app.boostGauge, 50);
  assert.equal(arena.impVx, 0);
});

test('holding right on the pad and pressing right cannot spend a dodge', () => {
  const {touch, key, app, arena} = steeringInput();
  touch('pointerdown', 1, 180);
  key('keydown', 'ArrowRight');
  touch('pointerup');
  assert.equal(app.keys.right, true);
  assert.equal(app.boostGauge, 50);
  assert.equal(arena.impVx, 0);
});

for (const end of ['pointercancel', 'lostpointercapture']) {
  test(end + ' cannot prime a side dash for the next touch', () => {
    const {touch, app, arena} = steeringInput();
    touch('pointerdown');
    touch(end);
    touch('pointerdown', 2);
    assert.equal(app.touch.left, true);
    assert.equal(app.boostGauge, 50);
    assert.equal(arena.impVx, 0);
  });
}

test('a normal release followed by capture loss still allows a double tap', () => {
  const {touch, app, arena} = steeringInput();
  touch('pointerdown');
  touch('pointerup');
  touch('lostpointercapture');
  touch('pointerdown', 2);
  assert.equal(app.boostGauge, 40);
  assert.ok(arena.impVx > 0);
});

test('cancelling one of two fingers preserves the other finger’s tap', () => {
  const {touch, app, arena} = steeringInput();
  touch('pointerdown', 1);
  touch('pointerdown', 2);
  touch('pointercancel', 2);
  assert.equal(app.touch.left, true);
  touch('pointerup', 1);
  touch('pointerdown', 3);
  assert.equal(app.boostGauge, 40);
  assert.ok(arena.impVx > 0);
});

function globeInput() {
  const events = {};
  const app = { mode: 'globe', draggingGlobe: false, keys: {}, touch: {} };
  const moves = [], selected = [];
  const target = { addEventListener(type, fn) { events[type] = fn; } };
  const document = {...target, hidden:false, getElementById:()=>null};
  const container = { ...target, getBoundingClientRect: () => ({left: 0, top: 0, width: 400, height: 400}) };
  const GlobeSpin = {
    travel: 0, grab() { this.travel = 0; }, release() {},
    drag(dx) { moves.push(dx); this.travel += Math.abs(dx); }
  };
  const THREE = {
    Vector2: class {},
    Raycaster: class {
      setFromCamera() {}
      intersectObjects() { return [{object: {userData: {cityIndex: 0}}}]; }
    }
  };
  vm.runInNewContext([gateCode(), section('const DrivingInput =', 'function openOptionsModal'),
    section('const RunClock =', 'function onBossBustedVictory()'),
    section('const raycaster = new THREE.Raycaster();', "document.getElementById('garageBtn')"),
    section("window.addEventListener('blur'", 'function bindTouch')].join('\n'), {
    window: target, document, container, app, THREE, GlobeSpin, performance, lastFrameMs:0, SoundStudio: {unlock() {}, setAway() {}},
    MountSkills: {}, PhysicsArena: {}, GfxTrouble: {},
    camera: {}, pinMeshes: [], isRandomTourLocked: () => false,
    GLOBE_CITIES: ['Seoul'], focusGlobeOnCity: city => selected.push(city)
  });
  function emit(type, pointerId, clientX = 10) {
    events[type]?.({type, pointerId, clientX, clientY: 10, timeStamp: 100});
  }
  return {app, moves, selected, emit, hidden(v){document.hidden=v;}, hide(){document.hidden=true; events.visibilitychange?.(); document.hidden=false;}};
}

test('a second finger cannot shift the globe drag origin or rotate it', () => {
  const {emit, moves} = globeInput();
  emit('pointerdown', 1, 10);
  emit('pointerdown', 2, 300);
  emit('pointermove', 2, 310);
  emit('pointermove', 1, 15);
  assert.deepEqual(moves, [5]);
});

for (const end of ['pointerup', 'pointercancel']) {
  test(end + ' from another pointer cannot end a globe tap or select a city', () => {
    const {emit, app, selected} = globeInput();
    emit('pointerdown', 1);
    emit(end, 2);
    assert.deepEqual(selected, []);
    assert.equal(app.draggingGlobe, true);
    emit('pointerup', 1);
    assert.deepEqual(selected, ['Seoul']);
  });
}

test('losing focus cancels a globe tap and allows a fresh gesture', () => {
  const {emit, app, selected} = globeInput();
  emit('pointerdown', 1);
  emit('blur');
  assert.equal(app.draggingGlobe, false);
  emit('pointerup', 1);
  assert.deepEqual(selected, []);
  emit('pointerdown', 2);
  emit('pointerup', 2);
  assert.deepEqual(selected, ['Seoul']);
});

test('a hidden page cancels a globe tap without selecting the stale pointer', () => {
  const {emit,app,selected,hide}=globeInput();
  emit('pointerdown',1);
  hide();
  assert.equal(app.draggingGlobe,false);
  emit('pointerup',1);
  assert.deepEqual(selected,[]);
  emit('pointerdown',2);emit('pointerup',2);
  assert.deepEqual(selected,['Seoul']);
});

// The shared input owner must release both devices, and late releases from
// the pre-cinematic fingers must not clear a new throttle press.
for (const source of ['keyboard', 'touch', 'mixed']) {
  test('cinematic throttle release clears '+source+' without dropping steering/action', () => {
    const {jump, gas, window, app, input} = setup();
    window.emit('keydown', 1, 'KeyA'); jump.emit('pointerdown', 8);
    if (source !== 'touch') { window.emit('keydown', 1, 'KeyW'); window.emit('keydown', 1, 'ArrowUp'); }
    if (source !== 'keyboard') { gas.emit('pointerdown', 1); gas.emit('pointerdown', 2); }
    input.releaseThrottle();
    assert.equal(!!app.keys.up, false);
    assert.equal(!!app.touch.up, false);
    assert.equal(input.gas.size, 0);
    assert.equal(app.keys.left, true);
    assert.equal(app.touch.action, true);
    gas.emit('pointerdown', 3); gas.emit('pointerup', 1); gas.emit('pointercancel', 2);
    assert.equal(app.touch.up, true);
    gas.emit('pointerup', 3); assert.equal(app.touch.up, false);
  });
}
for (const barrier of ['paused', 'graphics lost']) {
  test('new gas/jump inputs are ignored while '+barrier, () => {
    const {gas, jump, window, app, gfx, input, arena} = setup();
    if (barrier === 'paused') app.paused = true; else gfx.lost = true;
    gas.emit('pointerdown', 1); jump.emit('pointerdown', 2); window.emit('keydown', 1, 'KeyW');
    assert.equal(!!app.touch.up, false);
    assert.equal(!!app.touch.action, false);
    assert.equal(!!app.keys.up, false);
    assert.equal(input.gas.size, 0);
    assert.equal(arena.downs, 0);
    app.paused = false; gfx.lost = false;
    gas.emit('pointerdown', 3); assert.equal(app.touch.up, true);
  });
}

for (const barrier of ['paused', 'graphics lost']) {
  test('new steer presses are ignored while '+barrier, () => {
    const {touch, key, app, gfx} = steeringInput();
    if (barrier === 'paused') app.paused = true; else gfx.lost = true;
    touch('pointerdown', 1, 20); touch('pointermove', 1, 180); key('keydown', 'KeyA');
    assert.equal(!!app.touch.left, false); assert.equal(!!app.touch.right, false); assert.equal(!!app.keys.left, false);
    app.paused = false; gfx.lost = false;
    touch('pointerdown', 2, 20); assert.equal(app.touch.left, true);
  });
}

test('a globe press cannot start dragging after the page becomes hidden', ()=>{
  const g=globeInput(); g.hidden(true); g.emit('pointerdown',1); g.emit('pointermove',1,80);
  assert.equal(g.app.draggingGlobe,false); assert.equal(g.moves.length,0);
  g.hidden(false);g.emit('pointerdown',2);g.emit('pointerup',2);
  assert.deepEqual(g.selected,['Seoul']);
});

test('a globe release clears ownership but cannot select a pin after the page becomes hidden', ()=>{
  const g=globeInput();g.emit('pointerdown',1);g.hidden(true);g.emit('pointerup',1);
  assert.equal(g.app.draggingGlobe,false);assert.equal(g.selected.length,0);
  g.hidden(false);g.emit('pointerdown',2);g.emit('pointerup',2);
  assert.deepEqual(g.selected,['Seoul']);
});

test('a queued globe move cannot drag after visibility has been lost',()=>{
  const g=globeInput();g.emit('pointerdown',1,10);g.hidden(true);g.emit('pointermove',1,80);
  assert.equal(g.moves.length,0);assert.equal(g.app.draggingGlobe,false);
});

for (const [first, second] of [[20, 100], [100, 180]]) {
  test('the skill chord is not a side tap: ' + first + ' then ' + second, () => {
    const {touch, app, arena} = steeringInput();
    touch('pointerdown', 1, first);
    touch('pointerup', 1, first);
    touch('pointerdown', 2, second);
    assert.equal(app.touch.left, second === 100);
    assert.equal(app.touch.right, true);
    assert.equal(app.boostGauge, 50);
    assert.equal(arena.impVx, 0);
  });
}

// Every source must obey one logical steering state, including overlapping devices.
const steeringSources = ['KeyA','ArrowLeft','touchL','KeyD','ArrowRight','touchR'];
function sendSteer(d, source, down) {
  if(source.startsWith('touch')) d.touch(down?'pointerdown':'pointerup',source==='touchL'?1:2,source==='touchL'?20:180);
  else d.key(down?'keydown':'keyup',source);
}
for (const first of steeringSources) {
  const left=steeringSources.indexOf(first)<3;
  for(const opposite of steeringSources.slice(left?3:0,left?6:3)) {
    test('overlap cannot prime a roll: '+first+' + '+opposite,()=>{
      const d=steeringInput();
      sendSteer(d,first,true); sendSteer(d,opposite,true);
      assert.ok((d.app.keys.left||d.app.touch.left)&&(d.app.keys.right||d.app.touch.right));
      sendSteer(d,first,false); sendSteer(d,opposite,false);
      sendSteer(d,opposite,true);
      assert.equal(d.app.boostGauge,50);
      assert.equal(d.arena.impVx,0);
    });
  }
  for(const next of steeringSources.slice(left?0:3,left?3:6)) {
    test('two separate presses roll exactly once: '+first+' then '+next,()=>{
      const d=steeringInput();
      sendSteer(d,first,true); sendSteer(d,first,false); sendSteer(d,next,true);
      assert.equal(d.app.boostGauge,40);
      assert.ok(left?d.arena.impVx>0:d.arena.impVx<0);
    });
  }
}
for(const x of [20,180]) test('a slide changes steering without priming a roll '+x,()=>{
  const d=steeringInput();
  d.touch('pointerdown',1,200-x); d.touch('pointermove',1,x);
  assert.equal(d.app.touch.left,x===20);
  d.touch('pointerup',1,x); d.touch('pointerdown',2,x);
  assert.equal(d.app.boostGauge,50);
});

test('steering taps have one owner in the built game',()=>{
  const calls = html.match(/\bMountSkills\s*\.\s*noteSteerPress\s*\(/g) || [];
  assert.equal(calls.length,1,'all controls must use the same transition');
  assert.match(section('_steerTransition(before, press, cancelled) {','_syncSteer(press, cancelled) {'),/MountSkills\.noteSteerPress/);
});
