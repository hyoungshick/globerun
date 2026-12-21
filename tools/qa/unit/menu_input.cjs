// node --test tools/qa/unit/menu_input.cjs
const QA = require('node:path').join(__dirname, '..');   // paths below are relative to tools/qa
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const boot = fs.readFileSync(path.join(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');

function game(mode = 'driving') {
  const events = {}, elements = new Map();
  const noop = () => {};
  function element(id) {
    if (!elements.has(id)) {
      const names = new Set(['hidden']);
      elements.set(id, {
        classList: { add: k => names.add(k), remove: k => names.delete(k), contains: k => names.has(k), toggle: noop },
        addEventListener(type, fn) { this[type] = fn; },
        focus: noop, isConnected: true,
        querySelector: selector => element(id + selector)
      });
    }
    return elements.get(id);
  }
  const app = { mode, paused: false, keys: {}, touch: {}, camMode: 0 };
  const listen = (key, fn) => { events[key] = fn; };
  const ctx = vm.createContext({
    app, performance: { now: () => 500 }, lastFrameMs: 0,
    window: { addEventListener: listen, Capacitor: { isNativePlatform: () => true, Plugins: { App: { addListener: listen } } } },
    document: { addEventListener: listen, getElementById: element, body: element('body'), activeElement: null },
    SoundStudio: { unlock: noop, playUiTick: noop }, GfxTrouble: {}, PhysicsArena: {}, MountSkills: {},
    GameMode: { syncUI: noop }, syncHudActionPills: noop, CloudSave: { _toast: noop, staleTab: () => false },
    SpecialStages: { snapshot: () => ({endingSeen: false}) },
    exitGame: () => { app.quit = true; }, isNativeApp: () => true
  });
  function run(start, end) {
    const a = boot.indexOf(start), b = boot.indexOf(end, a);
    assert.ok(a >= 0 && b > a);
    vm.runInContext(boot.slice(a, b), ctx);
  }
  const gateSource = fs.readFileSync(path.join(QA, '../../src/05h_cloud_save.js'), 'utf8');
  const ga = gateSource.indexOf('const Gate = {'), gb = gateSource.indexOf('\n    };', ga);
  assert.ok(ga >= 0 && gb > ga);
  vm.runInContext(gateSource.slice(ga, gb + '\n    };'.length), ctx);
  run('function canStartNewTourPlus()', 'function startNewTourPlus()');
  run('const DrivingInput =', 'function showResultPoster');
  run("window.addEventListener('blur'", 'function bindTouch');
  run('(function initNativeShell()', 'TitleIntro.begin();');
  return { app, key: (code, repeat = false) => events.keydown({code, repeat}), back: events.backButton,
    visible: id => !element(id).classList.contains('hidden'),
    confirm() { ctx.openOptionsModal(); ctx.askConfirm({}, () => assert.fail('reset must not run')); } };
}

test('holding Escape pauses once and a new press resumes', () => {
  const g = game();
  g.key('Escape'); g.key('Escape', true);
  assert.equal(g.app.paused, true);
  g.key('Escape');
  assert.equal(g.app.paused, false);
});
test('holding V changes camera once', () => {
  const g = game();
  g.key('KeyV'); g.key('KeyV', true);
  assert.equal(g.app.camMode, 1);
});
for (const input of ['key', 'back']) {
  test(input + ' cancels a reset before closing settings', () => {
    const g = game('globe');
    g.confirm(); g[input]('Escape');
    assert.equal(g.visible('confirmCard'), false);
    assert.equal(g.visible('optionsModal'), true);
    g[input]('Escape');
    assert.equal(g.visible('optionsModal'), false);
  });
  test(input + ' leaves training completion paused', () => {
    const g = game();
    g.app.paused = true;
    g[input]('Escape');
    assert.equal(g.visible('optionsModal'), false);
    assert.equal(g.app.paused, true);
  });
}
test('first Android back within two seconds of startup does not quit', () => {
  const g = game('globe');
  g.back(); assert.ok(!g.app.quit);
  g.back(); assert.ok(g.app.quit);
});

// Exercise the same controls against the built app as well as the isolated handlers.
