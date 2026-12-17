// node --test tools/qa/*.cjs
// Load the built game with its real input, physics and menu logic. Supply a small
// event/DOM adapter in place of a browser. No GPU, audio device or Firebase needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const game = new vm.Script(script, {filename: 'globerun.js'});
function section(start, end) {
  const a = script.indexOf(start), b = script.indexOf(end, a);
  assert.ok(a !== -1 && b > a, start);
  return script.slice(a,b);
}

function element() {
  const events = new Map(), children = new Map(), classes = new Set();
  return {
    classList: {
      add(...keys) { keys.forEach(k => classes.add(k)); },
      remove(...keys) { keys.forEach(k => classes.delete(k)); },
      contains(k) { return classes.has(k); },
      toggle(k, on) { if (on ?? !classes.has(k)) classes.add(k); else classes.delete(k); }
    },
    style: {setProperty() {}}, dataset: {},
    querySelector(key) {
      if (!children.has(key)) children.set(key, element());
      return children.get(key);
    },
    querySelectorAll() { return []; },
    addEventListener(type, cb) {
      if (!events.has(type)) events.set(type, new Set());
      events.get(type).add(cb);
    },
    removeEventListener(type, cb) { events.get(type)?.delete(cb); },
    fire(type, ev = {}) {
      events.get(type)?.forEach(fn => fn({type,target:this, preventDefault(){}, ...ev}));
    },
    click() { this.fire('click'); this.onclick?.({target:this}); },
    setPointerCapture() {}
  };
}

function setup(store = new Map()) {
  const nodes = new Map(), shell = element();
  for (const [tag, id] of html.split('<script>')[0].matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = element(); el.id = id;
    el.classList.add(...(tag.match(/class="([^"]*)"/)?.[1] || '').split(/\s+/));
    nodes.set(id, el);
  }
  const get = id => nodes.get(id) || null;
  const document = Object.assign(element(), {getElementById:get, body:element(), createElement:element});
  document.body.appendChild = el => nodes.set(el.id,el);
  const window = element();
  window.Capacitor = {isNativePlatform:()=>true, Plugins:{App:{addListener:shell.addEventListener}}};
  const context = vm.createContext({
    window, document, navigator:{}, performance:{now:()=>1000}, location:{search:'',reload(){ window.reloaded = true; }}, console,
    THREE: require(path.join(root, 'vendor/three.min.js')), CANNON: require(path.join(root, 'vendor/cannon.min.js')),
    localStorage:{getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k)},
    setTimeout(){}, clearTimeout(){}, requestAnimationFrame(){}, cancelAnimationFrame(){}, URLSearchParams, atob
  });
  const run = code => vm.runInContext(code,context);
  game.runInContext(context);
  if (script.includes('const refreshTour =')) {
    run(section('const refreshTour =', "window.addEventListener('blur', () => DrivingInput.reset()"));
  }
  run(`
    const silent = () => {};
    for (const k of Object.keys(SoundStudio)) if (typeof SoundStudio[k] === 'function') SoundStudio[k] = silent;
    FXPool.addFloatingText = FXPool.spawnShockwave = FeelFX.boostStart = silent;
    CoachTutorial.notify = silent;
    ${section("window.addEventListener('blur', () => DrivingInput.reset()", 'function bindTouch')}
    ${section("const jumpBtn = document.getElementById('mJumpBtn');", "window.addEventListener('resize'")}
    ${section('(function initNativeShell()', 'TitleIntro.begin();')}
  `);
  const {app, physics} = run('({app, physics:PhysicsArena})');
  const jump = (type,id=1) => get('mJumpBtn').fire('pointer'+type,{pointerId:id});
  const back = () => shell.fire('backButton');
  const esc = () => window.fire('keydown',{code:'Escape',key:'Escape'});
  return {app,physics,run,window,get,jump,back,esc};
}

test('touch cancellation does not spend boost on an uncompleted second tap', () => {
  const {app,physics,jump} = setup();
  app.mode = 'driving'; app.boostGauge = 60; physics.grounded = true;
  jump('down'); jump('up'); jump('down'); jump('cancel');
  assert.equal(app.boostGauge,60);
  assert.equal(app.telemetry.boostsUsed,0);
});

test('a completed double tap still spends 24 boost exactly once', () => {
  const {app, physics, jump} = setup();
  app.mode = 'driving'; app.boostGauge = 60; physics.grounded = true;
  jump('down'); jump('up'); jump('down'); jump('up');
  assert.equal(app.boostGauge,36);
  assert.equal(app.telemetry.boostsUsed,1);
});

test('two fingers holding jump are not a double tap', () => {
  const {app, physics, jump} = setup();
  app.mode = 'driving'; app.boostGauge = 60; physics.grounded = true;
  jump('down',1); jump('down',2); jump('up',2);
  assert.equal(app.touch.action,true);
  jump('up',1);
  assert.equal(app.boostGauge,60);
});

test('a late lost-capture event cannot release the next touch', () => {
  const {app, physics, jump, get} = setup();
  app.mode = 'driving'; app.boostGauge = 60; physics.grounded = true;
  jump('down',1); jump('up',1); jump('down',2);
  get('mJumpBtn').fire('lostpointercapture',{pointerId:1});
  assert.equal(app.touch.action,true);
  assert.equal(app.boostGauge,60);
});

for (const mode of ['stageClear','diving','timeUp','respawning','gpPodium','duelStandoff','endingTour','endingRecap']) {
  test('Android Back never opens a live driving menu during ' + mode, () => {
    const {app,back,get} = setup();
    app.mode = mode;
    back();
    assert.ok(get('optionsModal').classList.contains('hidden'));
  });
}

for (const key of ['esc','back']) {
  test(key + ' cancels difficulty selection, including its pending keyboard listener', () => {
    const d = setup();
    d.run('GameMode.ask(() => { app.started = true; })');
    d[key]();
    d.window.fire('keydown',{code:'Enter',key:'Enter'});
    assert.ok(d.get('modeModal').classList.contains('hidden'));
    assert.ok(!d.app.started && !d.run('GameMode.state.picked'));
    assert.ok(d.app._backAt == null);
  });
  test(key + ' closes the garage without arming quit', () => {
    const d = setup();
    d.get('shopModal').classList.remove('hidden');
    d[key]();
    assert.ok(d.get('shopModal').classList.contains('hidden'));
    assert.ok(d.app._backAt == null);
  });
}

test('difficulty arrow keys do not steer or prime a side dash', () => {
  const d = setup();
  d.run('GameMode.ask(() => {})');
  d.window.fire('keydown',{code:'ArrowLeft',key:'ArrowLeft'});
  assert.equal(d.app.keys.left,false);
  assert.equal(d.run('DrivingInput.held.size'),0);
});

test('after a new tour in another tab, stale writes cannot bring the old tour back on reload', () => {
  const store = new Map(), a = setup(store), b = setup(store);
  a.run('app.clearedRegions.seoul = true; app.cityStars.seoul = 3; savePbRecords()');
  b.run('resetProgressForNewGame()');
  a.run("savePbRecords(); Story._mark('opening'); Parts.state.body = 2; Parts.save(); SpecialStages.state.finalBeaten = true; SpecialStages.save(); Journey.lost('seoul'); GameMode.set('hard')");
  const fresh = setup(store);
  assert.deepEqual({...fresh.app.clearedRegions},{});
  assert.deepEqual({...fresh.app.cityStars},{});
  assert.equal(fresh.run("Story.seen('opening')"),false);
  assert.equal(fresh.run('Parts.state.body'),0);
  assert.equal(fresh.run('SpecialStages.state.finalBeaten'),false);
  assert.equal(fresh.run('Journey.load().losses.seoul'),undefined);
  assert.equal(fresh.run('GameMode.state.picked'),false);
});

test('new tour advances even if the previous device clock was ahead', () => {
  const stamp = Date.now() + 60000;
  const d = setup(new Map([['globerun_newgame_at', String(stamp)]]));
  d.run('resetProgressForNewGame()');
  assert.ok(d.run('currentTourId()') > stamp);
});

test('normal Android pause and resume preserve the current run', () => {
  const {app,back,get} = setup();
  app.mode = 'driving';
  back();
  assert.ok(app.paused && !get('optionsModal').classList.contains('hidden'));
  back();
  assert.equal(app.mode,'driving');
  assert.ok(!app.paused && get('optionsModal').classList.contains('hidden'));
});

test('cancelling the first touch does not prime a dash for the next tap', () => {
  const {app,physics,jump} = setup();
  app.mode = 'driving'; app.boostGauge = 60; physics.grounded = true;
  jump('down'); jump('cancel'); jump('down'); jump('up');
  assert.equal(app.telemetry.boostsUsed,0);
  assert.equal(app.boostGauge,60);
});

test('the difficulty picker still starts the selected mode once', () => {
  const d = setup();
  d.run('app.starts = 0; GameMode.ask(() => app.starts++)');
  d.window.fire('keydown',{code:'ArrowRight',key:'ArrowRight'});
  d.window.fire('keydown',{code:'Enter',key:'Enter'});
  d.window.fire('keydown',{code:'Enter',key:'Enter'});
  assert.equal(d.run('GameMode.state.id'),'hard');
  assert.equal(d.app.starts,1);
});

for (const event of ['storage','pageshow']) {
  test(event + ' refreshes only tabs holding an older tour', () => {
    const store = new Map(), first = setup(store), second = setup(store);
    second.run('resetProgressForNewGame()');
    for (const tab of [first,second]) tab.window.fire(event,{key:'globerun_newgame_at'});
    assert.equal(first.window.reloaded,true);
    assert.ok(!second.window.reloaded);
  });
}

test('an old NEW TOUR+ action cannot overwrite progress since the reset', () => {
  const store = new Map(), a = setup(store), b = setup(store);
  a.run('app.cityStars.tokyo = 3; savePbRecords()');
  b.run('resetProgressForNewGame(); app.cityStars.seoul = 1; savePbRecords()');
  a.run('startNewTourPlus()');
  assert.deepEqual({...setup(store).app.cityStars},{seoul:1});
});

test('the built page includes the current game scripts', () => {
  for (const file of fs.readdirSync(path.join(root,'src')).filter(f => f.endsWith('.js'))) {
    // build.js appends the service worker registration after the load listener.
    const code = fs.readFileSync(path.join(root,'src',file),'utf8').split("window.addEventListener('load', bootstrap);")[0];
    assert.ok(script.includes(code), 'Run npm run build to include ' + file);
  }
});

for (const input of ['esc', 'back']) {
  test(input + ' closes the passport without arming quit', () => {
    const d = setup();
    d.run('Passport.render = Trophies.checkState = () => {}; Passport.open()');
    d[input]();
    assert.ok(d.get('passportModal').classList.contains('hidden'));
    assert.ok(d.app._backAt == null);
  });
}

function resultGarage() {
  const d = setup();
  d.run(`
    app.mode = 'stageClear';
    app.cityStars = {seoul:3};
    StarShop.render = StarShop._startPreview = () => {};
    document.getElementById('modalGlobeBtn').onclick = () => { app.mode = 'globe'; };
    ${section("document.getElementById('posterGarageBtn').addEventListener", "document.getElementById('shopCloseBtn').addEventListener")}
  `);
  return d;
}

test('result garage opens as soon as the globe is restored', () => {
  const d = resultGarage();
  d.get('posterGarageBtn').click();
  assert.equal(d.app.mode, 'globe');
  assert.ok(!d.get('shopModal').classList.contains('hidden'));
});

test('garage cannot interrupt a city load, even via the result card', () => {
  const d = resultGarage();
  d.app.cityLoading = true;
  d.get('posterGarageBtn').click();
  assert.equal(d.app.mode, 'stageClear');
  d.app.mode = 'globe';
  d.run('StarShop.open()');
  assert.ok(d.get('shopModal').classList.contains('hidden'));
});
