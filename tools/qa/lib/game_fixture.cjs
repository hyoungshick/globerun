// Shared fixture for the game tests (moved from tools/qa/gameplay_input.cjs).
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
// Load the built game with its real input, physics and menu logic. Supply a small
// event/DOM adapter in place of a browser. No GPU, audio device or Firebase needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(QA, '../..');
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

function setup(store = new Map(), session = new Map()) {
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
    window, document, navigator:{}, performance:{now:()=>1000}, location:{search:'', reload(){ window.reloaded = true; }},
    sessionStorage:{getItem:k=>session.get(k) ?? null, setItem:(k,v)=>session.set(k,v), removeItem:k=>session.delete(k)}, console,
    THREE: require(path.join(root, 'vendor/three.min.js')), CANNON: require(path.join(root, 'vendor/cannon.min.js')),
    localStorage:{get length(){return store.size;}, key:i=>[...store.keys()][i]??null, getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k)},
    setTimeout(){}, clearTimeout(){}, requestAnimationFrame(){}, cancelAnimationFrame(){}, URLSearchParams, atob
  });
  const run = code => vm.runInContext(code,context);
  game.runInContext(context);
  run(`
    const silent = () => {};
    for (const k of Object.keys(SoundStudio)) if (typeof SoundStudio[k] === 'function') SoundStudio[k] = silent;
    FXPool.addFloatingText = FXPool.spawnGroundKick = FeelFX.boostStart = silent;
    CoachTutorial.notify = silent;
    ${section("window.addEventListener('blur', () => DrivingInput.reset()", 'function bindTouch')}
    ${section("const jumpBtn = document.getElementById('mJumpBtn');", "window.addEventListener('resize'")}
    ${section('(function initNativeShell()', 'TitleIntro.begin();')}
  `);
  const {app, physics} = run('({app, physics:PhysicsArena})');
  const jump = (type,id=1) => get('mJumpBtn').fire('pointer'+type,{pointerId:id});
  const back = () => shell.fire('backButton');
  const esc = () => window.fire('keydown',{code:'Escape',key:'Escape'});
  return {app,physics,run,window,get,jump,back,esc,shell};
}

// A collision itself may finish a chase; no subsequent collision, collectible
// or suspension update from that same physical frame may mutate the result.
function collisionFrame(kind, lethal, bossHp=1000, extra='') {
  const d=terminalFrame();
  d.run(`
    app.hearts=${lethal ? (kind==='ram recoil' || kind==='wall' ? .25 : .5) : 3};
    app.timeLeft=40; app.speed=40; app.heading=Math.PI/2; app.py=0;
    app.invulnTimer=app.superDashTimer=app.hyperWarpTimer=app.boostTimer=0;
    app.damageSlowTimer=0; app.boostGauge=20; app.hitCombo=0;
    PhysicsArena.vx=40; PhysicsArena.vz=0; PhysicsArena.impVx=PhysicsArena.impVz=0;
    PhysicsArena.grounded=true; PhysicsArena.grind=null;
    PhysicsArena.hurdles=[]; PhysicsArena.props=[]; PhysicsArena.buildings=[]; PhysicsArena.buildingGrid={};
    PhysicsArena.collisionCooldown=PhysicsArena.bossHitCooldown=0;
    world.boss=null; world.aiCars=[]; world.trams=[]; world.narrowGates=[]; world.bossProjectiles=[];
    world.items=[{active:true,x:0,z:0,mesh:{visible:true,userData:{core:{rotation:{y:0},position:{y:0}}}}}];
    ItemRoulette.spin=()=>{app.boxSpins=(app.boxSpins||0)+1;};
    PhysicsArena.addImpactFeedback=syncMascotExpressionAndHeartDamage=renderTopRightHearts=silent;
    FeelFX.hurt=FeelFX.scrape=FeelFX.bossHit=FeelFX.damageNumber=ImpactFeel.ram=ComicHit.show=ComicHit.word=silent;
    MountSkills.ghosting=MountSkills.bulldozing=MountSkills.dodging=()=>false;
    BossLife.onHit=MountSkills.onBossRam=MountSkills.gain=silent;
    BossLife.isAirborne=MonsterKit.charging=()=>false;
    MountSkills.damageMult=BossLife.damageMult=PaceDirector.damageMult=()=>1;
    if ('${kind}'==='hurdle') PhysicsArena.hurdles=[{x:0,z:0,halfW:2,yaw:0,hitCooldown:0,mesh:{rotation:{x:0}}}];
    if ('${kind}'==='traffic' || '${kind}'==='bus') world.aiCars=[{isBus:'${kind}'==='bus',speed:15,hitCooldown:0,nearMissCooldown:0,_box:'${kind}'==='bus'?{hw:1.9,hl:5}:{hw:1.2,hl:2.2},mesh:{position:{x:1,y:0,z:0},rotation:{y:-Math.PI/2}}}];
    if ('${kind}'==='tram') world.trams=[{_box:{hw:1.25,hl:6.4},mesh:{position:{x:1,y:0,z:0},rotation:{y:0}},hitCooldown:0,bellCooldown:0}];
    if ('${kind}'==='projectile') {
      world.items=[]; world.bossProjectiles=[{active:true,x:0,z:0},{active:true,x:0,z:0}];
    }
    if ('${kind}'==='wall') {
      world.items=[]; PhysicsArena.buildings=[{h:10},{h:10}]; PhysicsArena.buildingGrid={'0,0':[0,1]};
      PhysicsArena.bldOverlap=()=>{app.wallChecks=(app.wallChecks||0)+1;return {nx:-1,nz:0,pen:1};};
    }
    if ('${kind}'.startsWith('ram')) {
      world.boss={x:2,z:0,y:0,yaw:'${kind}'==='ram head-on'?-Math.PI/2:Math.PI/2,curSpd:20,hp:${bossHp},maxHp:1000,spec:app.activeCity.boss,mesh:null};
      RamCombo.onHit=()=>1; RamCombo.count=0;
    }
    function collisionBoundary() {
      const dt=.05,mount=MOUNTS[app.mountId],pRad=mount.radius,px=app.px,pz=app.pz,isDashingAny=false;
      ${section('if (world.boss && !world.boss.defeated && this.bossHitCooldown > 0', 'const longAccel = (app.speed - this.prevSpeed)')}
      app.collisionTail=true;
    }
    // Normal damage and terminal outcomes are real, only rendering/audio is stubbed.
    ${extra}
    collisionBoundary.call(PhysicsArena);
  `);
  return d;
}

// Audio decoding can complete in any order, including after an old scene
// has been stopped or reopened. Use real playback controllers with a fake
// AudioContext and separately deferred buffers.
function voiceFixture() {
  const d=setup();
  d.run(`
    app.mode='driving'; app.activeCity=GLOBE_CITIES[0]; app.runTour=currentTourId();
    let now=1000; performance.now=()=>now;
    const pendingVoice=[], played=[], stopped=[];
    SoundStudio.muted=false; SoundStudio.sfxOn=true; SoundStudio.voiceBusyUntilMs=0;
    SoundStudio.ctx={currentTime:1,createGain(){return {gain:{value:1},connect(){return this;}};},
      createBufferSource(){return {connect(){return this;},start(){played.push(this.buffer.id);},
        stop(){stopped.push(this.buffer.id);}};}};
    SoundStudio.voiceBus={}; SoundStudio.voicePlayers={}; HQVoice._squelch=silent;
    const makeVoice=(key)=>{HQVoice.manifest[key]=[{dur:1,ko:key,en:key}];};
    HQVoice.manifest={}; ['one','two','three'].forEach(makeVoice);
    Object.values(STORY_SCENES).flat().forEach(p=>makeVoice('story_'+p.id));
    HQVoice._load=file=>new Promise(resolve=>pendingVoice.push({file,resolve}));
    const resolveVoice=(i,id)=>pendingVoice[i].resolve({id,duration:1});
    const say=(key,prio=2)=>HQVoice.say(key,{prio,cd:0,maxDelay:2000,noSub:true});
  `);
  return d;
}
const voiceSettled=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

// TourScope voids delayed work when a run/tour is replaced. The async HQ
// decode (not just the timer that originally scheduled it) must be included.
function voiceBoundary(d) {
  d.run(`
    app.activeCity=GLOBE_CITIES[0]; app.runTour=currentTourId();
    StageFlow.abort=BonusRunner.abort=WaterSplashFX.clear=TrainingRun.abort=AutoAdvance.cancel=FeelFX.resetForStage=silent;
    TourStory.playNext=silent; TourStory.onFlight=()=>true;
    earthSphereMesh=new THREE.Group(); globeGroup=new THREE.Group(); cityWorldGroup=new THREE.Group();
    playerRoot=new THREE.Group(); skyMesh=new THREE.Group(); scene={};
    StageTransit._makePlane=()=>new THREE.Group(); StageTransit.trail=new THREE.Group();
    StageTransit._card=silent; RenderFX.clearEnvironment=silent;
    SfxBank.loop=()=>({set:silent});
    focusGlobeOnCity=(city)=>{app.activeCity=city;};
    buildCityOpenWorld=()=>Promise.resolve();
  `);
}

// MediaRecorder events are delivered asynchronously. Use independent recorder
// instances and a transactional in-memory clip-store adapter to order them.
function clipFixture(store = new Map(), db = new Map()) {
  const d = setup(store);
  d.app.clipDB = db;
  d.run(`
    app.captureStreams = []; app.recorders = [];
    app.activeCity = GLOBE_CITIES[0]; app.runTour = currentTourId();
    globalThis.Blob = class { constructor(chunks, opt) { this.size=chunks.reduce((n,c)=>n+c.size,0); this.parts=chunks.map(c=>c.label).join(','); this.type=opt.type; } };
    globalThis.indexedDB = {};
    globalThis.MediaRecorder = class {
      static isTypeSupported() { return true; }
      constructor(stream) { if (app.failRecorder) throw Error('recorder unavailable'); this.stream=stream; this.state='inactive'; app.recorders.push(this); }
      start() { this.state='recording'; }
      stop() { this.state='inactive'; }
      data(label) { this.ondataavailable({data:{label,size:25000}}); }
      end() { this.onstop(); }
    };
    renderer = {domElement:{captureStream() {
      const stream = {stopped:false, getTracks(){return [{stop:()=>{stream.stopped=true;}}];}};
      app.captureStreams.push(stream); return stream;
    }}};
    EndingTour.picks = () => GLOBE_CITIES.slice(0,2).map(city=>({city}));
    WinClips._tx = async (mode, fn) => {
      if (mode === 'readwrite' && app.blockNextWrite) {
        app.blockNextWrite = false;
        await new Promise(resolve => {app.releaseWrite=resolve;});
      }
      const queue = [], db = app.clipDB;
      const st = {
        get: key => {const rq={result:db.get(key)}; queue.push(()=>rq.onsuccess?.()); return rq;},
        getAllKeys: () => ({result:[...db.keys()]}),
        put: (value,key) => {db.set(key,value); return {result:key};},
        delete: key => {db.delete(key);},
        clear: () => {db.clear();},
        openCursor: () => {
          const rq={}, keys=[...db.keys()]; let i=0;
          const advance=()=>{const key=keys[i++]; rq.result=key===undefined?null:{key,value:db.get(key),delete:()=>db.delete(key),continue:()=>queue.push(advance)}; rq.onsuccess?.();};
          queue.push(advance); return rq;
        }
      };
      const rq=fn(st);
      for (let i=0;i<queue.length;i++) queue[i]();
      return rq?.result;
    };
    const recStart = (i,left=20) => { app.activeCity=GLOBE_CITIES[i]; app.timeLeft=left; WinClips.start(); return app.recorders.at(-1); };
  `);
  return d;
}
const clipsSettled = async () => { for (let i=0;i<20;i++) await Promise.resolve(); };
const clipCity = (d,i) => d.run('GLOBE_CITIES['+i+'].id');

// Radio queue: replay the actual persistence and timer callbacks with independent tabs.
function radioFixture(d) {
  d.run(`
    app.lines = [];
    const radioTimers = new Map();
    let nextRadioTimer = 0;
    setTimeout = fn => { const id = ++nextRadioTimer; radioTimers.set(id, fn); return id; };
    clearTimeout = id => radioTimers.delete(id);
    const flushRadio = () => {
      const ids = [...radioTimers.keys()];
      for (const id of ids) { const fn = radioTimers.get(id); if (fn) { radioTimers.delete(id); fn(); } }
    };
    TourStory.radio = (who, line) => app.lines.push(line);
    HQVoice.say = silent;
    app.mode = 'globe';
    app.lang = 'en';
  `);
  return d;
}
function pendingRadio(d) { return JSON.parse(d.run('JSON.stringify(TourStory.queue)')); }

// Pace curves are lifetime personal-best data. Two tabs can finish different
// city/mount/difficulty PBs in either order while their books are already loaded.
const pacePatterns = [
  ['different city', 1, 'car', 'normal'],
  ['different mount', 0, 'bike', 'normal'],
  ['different difficulty', 0, 'car', 'hard'],
];
function paceRun(d, city, mount, mode) {
  d.run(`app.activeCity = GLOBE_CITIES[${city}]; app.mountId = "${mount}";
    GameMode.state.id = "${mode}"; PaceBook.start(); PaceBook.curve = [1000, 800, 600]`);
  return d.run('currentStageKey()');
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

function openingLobby() {
  const d = setup();
  d.run(`
    app.mode = 'globe';
    app.activeCity = GLOBE_CITIES[0];
    app.starts = 0;
    launchDiveIntoCity = flyIntoCity = () => { app.starts++; };
    Chapter._build = FreezeCine._flakes = FreezeCine._sound = silent;
    Chapter.shell = {}; Chapter.cover = 0;
    Story.playOnce = (scene, next) => { Story._mark(scene); next(); };
    document.getElementById('globeLobbyUI').classList.remove('hidden');
  `);
  return d;
}

// First START of a brand-new player: no question; the first tour is guided while playing.
function newPlayerLobby(extra = '') {
  const d = openingLobby();
  d.run(`GameMode.set('normal'); ${extra}`);
  return d;
}

// The first free ride is the controls lesson: the monster waits until the lesson is over.
function coachRide(store) {
  const d = setup(store);
  d.run(`
    HQVoice.say = silent; StageFlow.beginWarning = () => { app.warned = (app.warned || 0) + 1; StageFlow.phase = app.phase = 'qa-after-warning'; };
    app.activeCity = GLOBE_CITIES[0]; app.cityDrive = false; app.mode = 'driving'; app.paused = false;
    app.warned = 0; StageFlow.phase = app.phase = 'cruise'; StageFlow.t = 0; StageFlow.cruiseDur = 10; StageFlow.voiceT = {arrive: 1};
    function ride(sec) { for (let i = 0; i < sec * 20; i++) { CoachTutorial.update(0.05); StageFlow.update(0.05); } }
  `);
  return d;
}

// The first chase: the countdown waits on the mission card, which is armed by the first START
// (or a start-over) and shown once.
function briefCountdown(store) {
  const d = setup(store);
  d.run(`
    HQVoice.say = HQVoice.prefetch = silent; StageFlow.countBeat = silent; StageFlow.startChase = () => { app.started = (app.started || 0) + 1; StageFlow.phase = app.phase = 'chase'; };
    app.activeCity = GLOBE_CITIES[0]; app.cityDrive = false; app.mode = 'driving'; app.paused = false; app.started = 0;
    function count(sec) { for (let i = 0; i < sec * 20; i++) StageFlow.update(0.05); }
  `);
  return d;
}

function bindLocalTourStorage(d) {
  const start = "window.addEventListener('storage', (e) => {\n        if (e.key === 'globerun_newgame_at'";
  // Older versions have no listener for tour progress; the normal storage
  // event still goes to any handlers that are actually present.
  if (script.includes(start)) d.run(section(start, 'TitleIntro.begin();'));
}

function garageLobby(local, mode = 'globe') {
  const d = setup(local);
  d.run(`
    app.mode = "${mode}"; app.activeCity = GLOBE_CITIES[0];
    focusGlobeOnCity = city => { app.activeCity = city; };
    Parts.applyMount = StarShop._startPreview = StarShop._buildPreview = SfxBank.play = silent;
    Trophies._quiet = true;
  `);
  return d;
}

function grandPrixIntro() {
  const d = setup();
  d.run(`
    app.runTour = currentTourId();
    app.activeCity = GP_CITY;
    app.banners = 0;
    BonusRunner.active = GrandPrix;
    GrandPrix.racers = [{s: 1, mesh: {}}];
    GrandPrix.flyby(() => app.banners++);
    GrandPrix._fly.t = GrandPrix._fly.T - 0.01;
    // Keep the real bonus teardown without requiring a rendered globe.
    returnToEarthGlobe = () => { BonusRunner.abort(); app.mode = 'globe'; };
  `);
  assert.equal(d.app.mode, 'gpIntro');
  assert.equal(d.run('GrandPrix._fly.first'), true);
  return d;
}

// Exercise ending playback against deterministic reset and async callback ordering.
function endingFlowFixture(store) {
  const d = radioFixture(setup(store));
  d.run(`
    app.activeCity = GLOBE_CITIES[0]; app.returns = app.continues = 0;
    Ending.active = true; Ending.tour = currentTourId();   // an ending session of this tour
    Journey.order = () => [GLOBE_CITIES[0]];
    JourneyRecap.rows = () => [];
    EndingTour.picks = () => [{city:GLOBE_CITIES[0], cap:'first'}];
    WinClips.get = () => new Promise(() => {});
    returnToEarthGlobe = () => { app.mode = 'globe'; app.returns++; };
    const resumeEnding = () => app.continues++;
    function endFlowReset(source) {
      if (source === 'cloud') resetProgressForNewGame(123);
      else localStorage.setItem('globerun_newgame_at', '123');
      abandonStaleRun();
    }
  `);
  return d;
}

// The fetch timeout must cover headers AND the body. The weather request must
// also belong to the selected city at the moment its body actually arrives.
function cityRequestFixture() {
  const d=setup();
  d.run(`
    const requests=[], deadlines=new Map(); let timerSeq=0;
    globalThis.setTimeout=(f,ms)=>{const id=++timerSeq;deadlines.set(id,{f,ms});return id;};
    globalThis.clearTimeout=id=>deadlines.delete(id);
    globalThis.AbortController=class {
      constructor(){this.signal={aborted:false,handlers:[]};}
      abort(){this.signal.aborted=true; this.signal.handlers.forEach(f=>f());}
    };
    globalThis.fetch=(url,{signal})=>new Promise((resolve,reject)=>{
      const req={url,signal, fail:()=>reject(Error('offline')),
        headers(ok=true){resolve({ok,json:()=>new Promise((res,rej)=>{
          req.body=res;req.badBody=()=>rej(Error('bad JSON'));
          if(signal.aborted) rej(Error('aborted'));
          else signal.handlers.push(()=>rej(Error('aborted')));
        })}); }};
      signal.handlers.push(()=>reject(Error('aborted')));
      requests.push(req);
    });
    const expire=()=>{for(const [id,t] of [...deadlines]) {deadlines.delete(id);t.f();}};
    applyTimeAndWeatherVisuals=()=>{app.appliedWeather=(app.appliedWeather||0)+1;};
    LiveAtmosphere.setLiveWeather=code=>{app.weatherCode=code;};
    const chooseWeather=city=>{app.activeCity=city;return syncLiveCityWeatherAndTime(city,true);};
    const weatherBody=(temp,code,offset)=>({current:{temperature_2m:temp,weather_code:code},utc_offset_seconds:offset});
  `);
  return d;
}
const requestSettled=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

// Stage PB time uses played frames. The in-game mission clock does not run
// during a duel break or rescue, so the PB must not include those cutscenes.
function stageClockFixture(){
  const d=setup();
  d.run(`
    app.mode='driving'; app.phase='chase'; app.activeCity=GLOBE_CITIES[0];
    app.runTour=currentTourId(); app.elapsedSec=0;
    lastFrameMs=1000; let frameClock=1000, wallClock=1000;
    performance.now=()=>wallClock;
    presentFrame=silent; PaceBook.start=silent; CoachTutorial._render=silent;
    world.skyBirds=[];world.watercraft=[];world.boss=null;
    const stageFrame=(gap=50,begin=false)=>{
      if(GfxTrouble.lost) return;
      frameClock+=gap;wallClock=Math.max(wallClock,frameClock);
      const nowMs=frameClock;
      ${section('const rawDt = Math.min(0.05', 'const nowSec = nowMs * 0.001;')}
      app.clockStep=rawDt;
      const nowSec=nowMs*.001, dt=rawDt*CoachTutorial.timeScale();
      ${section('      if (app.paused) {\n        SoundStudio.updateFrame', "      if (app.mode === 'flightTransit')")}
      if(app.mode!=='driving') return;
      if(begin){wallClock=nowMs+5; StageFlow.startChase();}
      CoachTutorial.update(rawDt);
      ${section('if (Array.isArray(world.skyBirds)', 'const trafficDiff = StageDifficulty.current();')}
      ${section('// ACTIVE HIGH-SPEED COMBAT CHASE!', '      if (app.invulnTimer > 0)')}
    };
  `);
  return d;
}

// Exercise the real tick boundaries with deterministic frame timing. The AI
// callbacks are injected at the exact point where wall slams/projectiles or
// the final duel end a chase; the outcome handlers themselves are real.
function terminalFrame() {
  const d = setup();
  d.run(`
    app.activeCity=GLOBE_CITIES[0]; app.mountId='car';
    app.mode='driving'; app.phase='chase'; app.runTour=currentTourId();
    app.timeLeft=.01; app.stageMaxSec=60; app.elapsedSec=21;
    app.hearts=app.maxHearts=3;
    app.damageTaken=0; app.speed=10; app.px=app.pz=0;
    world.boss={x:5,z:0,y:0,hp:1,maxHp:100,spec:app.activeCity.boss,stunTimer:0};
    world.aiCars=[]; world.skyBirds=[]; world.watercraft=[];
    Trophies._quiet=true; WinClips.start=silent;
    syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
    TourStory.onShard=silent; showResultPoster=silent; ResultBrief.show=silent;
    FXPool.spawnBurst=FXPool.spawnMetalDebris=FXPool.addImpactBurst2D=FXPool.spawnDriftPuff=silent;
    CrumpleEngine.deformVehicle=detachBossArmorPanelsForHp=silent;
    FirstRun.tryLastStand=()=>false;
    presentFrame=()=>{app.presented=(app.presented||0)+1;};
    function aiBoundary() {
      const rawDt=.05, dt=.05, nowMs=21050, nowSec=21.05;
      ${section('if (Array.isArray(world.skyBirds)', 'const trafficDiff = StageDifficulty.current();')}
      ${section('      if (app.invulnTimer > 0) app.invulnTimer = Math.max(0, app.invulnTimer - dt);', 'const mount = MOUNTS[app.mountId];')}
      app.clockReached=true;
    }
    function landingBoundary() {
      const rawDt=.05, dt=.05, env={onBridge:false}, mount=MOUNTS[app.mountId], steer=0, inWaterSurface=false;
      ${section('const floorY = env.onBridge ? 0.24 : 0.0;', 'const kmh = Math.max(0, Math.round(Math.abs(app.speed) / KMH_TO_MPS));')}
      app.physicsReached=true;
    }
    function controllerBoundary() {
      const rawDt=.05;
      ${section('CoachTutorial.update(rawDt);', 'if (Array.isArray(world.skyBirds)')}
      app.controllerReached=true;
    }
  `);
  return d;
}

// A save reset can arrive just before a dive completes or a player confirms
// the ride picker, before the deferred stale-run/storage event is delivered.
function entryFixture(local=new Map()) {
  const d=setup(local);
  d.run(`
    app.runTour=currentTourId(); app.mode='diving'; app.activeCity=GLOBE_CITIES[0];
    app.entryCount=0;
    MountPick.open=TrainingRun.begin=BonusRunner.start=StageFlow.beginDrive=()=>{app.entryCount++;};
    Story.playOnce=()=>{app.entryCount++;};
    renderTopRightHearts=renderSegmentedBoostBar=silent;
    returnToEarthGlobe=()=>{MountPick.cancel();app.mode='globe';};
  `);
  return d;
}

// One playing tab per device: the newest tab owns the save. Older tabs stop
// writing anything (local or cloud) and offer to reload as the owner.
function lockedTabs() {
  const local = new Map(), a = setup(local);
  a.run('TabLock.start()');
  const b = setup(local);
  b.run('TabLock.start()');
  return {local, a, b};
}

// A lock handover can happen while an async storage operation is waiting,
// rather than before the operation first enters CloudSave or WinClips.
function ownershipCloud(a) {
  a.run(`
    CloudSave.user={uid:'p'}; CloudSave.ready=true; CloudSave.pending=true;
    CloudSave.seq=1; CloudSave.savedSeq=0; CloudSave.revision=0;
    app.cloudWrites=0; app.transactions=0; app.merges=0;
    CloudSave._payload=()=>({journey:{},records:{seoul:12}});
    CloudSave._merge=()=>{app.merges++;};
    CloudSave.fb={db:{},fsM:{doc:()=>0,runTransaction:async(_,fn)=>{
      app.transactions++;
      const result=await fn({get:async()=>{
        if(app.waitRead) await new Promise(r=>app.releaseRead=r);
        return {exists:()=>!!app.remote,data:()=>app.remote};
      },set:()=>{app.cloudWrites++;}});
      if(app.waitResult) await new Promise(r=>app.releaseResult=r);
      if(app.retryTx) { app.retryTx=false; return CloudSave.fb.fsM.runTransaction(null,fn); }
      return result;
    }}};
  `);
}

// Use WinClips' real _tx rather than the earlier clip-store adapter. An IDB
// connection can finish opening after takeover, and its request callbacks
// can run after takeover even when the transaction was opened as the owner.
function ownershipClips() {
  const local=new Map(), a=setup(local);a.run('TabLock.start(); app.runTour=currentTourId()');
  a.run(`
    globalThis.Blob=class {constructor(){this.size=30000;}};
    app.clipWrites=0;app.clipDeletes=0;app.clipTransactions=0;
    WinClips._open=()=>app.waitOpen?new Promise(r=>app.releaseOpen=r):Promise.resolve(fakeDB);
    const fakeDB={transaction:()=>{
      app.clipTransactions++;
      const tx={objectStore:()=>({
        get:()=>{const rq={result:null};app.clipRequest=()=>{rq.onsuccess();tx.oncomplete();};return rq;},
        put:()=>{app.clipWrites++;},
        openCursor:()=>{const rq={};app.clipRequest=()=>{rq.result={value:{tour:app.cursorTour??-1},key:'old',delete(){app.clipDeletes++;},continue(){}};rq.onsuccess();tx.oncomplete();};return rq;}
      })};return tx;
    }};
    EndingTour.picks=()=>[];
    const clipSave=()=>WinClips._save({id:'test',type:'video/webm',left:1,mount:'car',tour:currentTourId()},[{}]);
  `);
  return {a,local};
}

// Run-owned timers/media must end at the same boundary as decoded HQ voice.
// A fake clock allows the old timer to become due while a city build is pending.
function runClock(d) {
  d.run(`
    let clock=1000, nextTimer=0;
    const timers=new Map();
    performance.now=()=>clock;
    setTimeout=(fn,ms=0)=>{const id=++nextTimer; timers.set(id,{fn,at:clock+ms}); return id;};
    clearTimeout=id=>timers.delete(id);
    const advanceResourceClock=ms=>{
      const until=clock+ms;
      for (;;) {
        const due=[...timers.entries()].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];
        if (!due) break;
        clock=due[1].at; timers.delete(due[0]); due[1].fn();
      }
      clock=until;
    };
  `);
}
// Run-owned transient HUD: exercise the real display methods and deterministic
// time. Old visual state must be gone at a run/tour boundary, not just when
// a later timeout eventually fires.
function transientHudFixture() {
  const d=setup(); runClock(d);
  d.run(`
    app.mode='driving'; app.phase='chase'; app.paused=false;
    app.runTour=currentTourId(); app.stageMaxSec=60; app.speed=0;
    requestAnimationFrame=fn=>{fn(); return 1;};
    StageFlow.beginCruise=()=>{document.getElementById('cruiseBanner').classList.remove('hidden');};
    StageFlow._restoreWarning=silent; StageFlow.countBeat=silent;
    HQVoice.prefetch=HQVoice.say=PaceBook.start=ChaseCallouts.reset=silent;
    BonusRunner.active={update:silent,go:silent}; BonusRunner.phase='intro';
    camera=new THREE.PerspectiveCamera(50,1,0.1,100); camera.position.set(0,0,10); camera.updateMatrixWorld();
    window.innerWidth=600; window.innerHeight=400;
    const comicNodes=[]; const append=document.body.appendChild;
    document.body.appendChild=el=>{if(el.className?.startsWith('comic-')){comicNodes.push(el);el.remove=()=>{el.removed=true;};}else append(el);};
  `);
  return d;
}
const hudCases=[
  ['chase GO','StageFlow.beginCountdown(); StageFlow.startChase()', 'countdownOverlay','hidden',false,650],
  ['bonus GO','BonusRunner.update(1.5); BonusRunner.update(2)', 'countdownOverlay','hidden',false,650],
  ['city drive','StageFlow.beginDrive()', 'cruiseBanner','hidden',false,3500],
  ['titan phase','FinalBossDirector._banner(2)', 'phaseBanner','pb-show',true,2400],
  ['duel phase','FinalDuel._banner("top","main",2)', 'phaseBanner','pb-show',true,2400],
  ['duel attack tip','FinalDuel._tip("ko","en",2)', 'duelTip','dt-on',true,2000]
];

function rouletteFixture() {
  const d=setup(); voiceBoundary(d); runClock(d);
  d.run(`
    app.mode='driving'; SfxBank.play=silent;
    const box=ItemRoulette._el();
    box.style.removeProperty=silent;
    const cards=ItemRoulette.ORDER.map(k=>document.createElement('div'));
    box.querySelectorAll=()=>cards;
    const won=[];
    const spin=kind=>ItemRoulette.spin(kind,()=>{if(app.mode==='driving')won.push(kind);});
  `);
  return d;
}

function legacyVoiceFixture() {
  const d=voiceFixture(); voiceBoundary(d);
  runClock(d);
  d.run(`
    Object.assign(SoundStudio, {${section('      _showCommentarySubtitle(','      // Live Male Motorsport Play-by-Play')}});
    const media=()=>({paused:true,duration:4,currentTime:0,play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;}});
    SoundStudio.voicePlayers={male:media(),female:media(),intro:media()};
    SoundStudio.audioEl={volume:0.2};SoundStudio.bgmOn=true;SoundStudio.bgmMode='combat';
    const legacy=(key,sub=true)=>SoundStudio.playVoiceClip(key,0.98,true,sub?{role:key,text:key}:null);
  `);
  return d;
}

// Training timing is an active-play clock, just like the regular race. Use
// real begin/update/finish with a deterministic clock and lightweight props.
function trainingFixture(store=new Map()) {
  const d=setup(store);
  d.run(`
    app.activeCity=TUTORIAL_CITY; app.runTour=currentTourId(); app.autoGas=true;
    StageFlow._showCityWorld=MountSkills.reset=PlayerCondition.reset=TensionFX.reset=silent;
    TrainingRun._render=TrainingRun._cone=TrainingRun._barrier=HQVoice.prefetch=HQVoice.say=silent;
    const trainingHints=[];
    FXPool.addFloatingText=(message)=>trainingHints.push(message);
    FXPool.spawnBurst=FXPool.spawnMetalDebris=silent;
    let trainingClock=1000; performance.now=()=>trainingClock;
    TrainingRun._placeCrates=function() {
      this.crates=null;
      this.cratePos={x:app.px+40,z:app.pz};
    };
    const trainingFrames=(count,dt=.05)=>{
      for(let i=0;i<count;i++){trainingClock+=dt*1000; TrainingRun.update(dt);}
    };
    const trainingWall=ms=>{trainingClock+=ms;};
    const trainingDash=()=>TrainingRun._enterStep(TrainingRun.STEPS.indexOf('dash'),0);
    const trainingAtCrate=()=>{app.px=TrainingRun.cratePos.x;app.pz=TrainingRun.cratePos.z;};
    TrainingRun.begin();
  `);
  return d;
}

// ---------------------------------------------------------------------------------------------
// Building walls, landmark walls, the podium's sound and the animal mounts' legs.
// ---------------------------------------------------------------------------------------------
function wallFrame(fromX, toX, speed, fromZ = 0, toZ = 0, prop = null, py = 0) {
  const app = {px:toX, pz:toZ, py, speed, heading:Math.PI/2, mode:'driving'};
  const ctx = vm.createContext({app, world:{}, FeelFX:{scrape(){}}, SoundStudio:{playCurbSuspensionThump(){}}, FXPool:{spawnBurst(){}}, Impact:{hit(){}, ride:()=>({m:1.28, mat:'metal'})}});
  vm.runInContext(`const PhysicsArena = {${section('registerBuildingBox(cx, cz, w, d, h, opt) {', 'spawnSinglePropAt(')}
    buildings:[], buildingGrid:{}, solidPropGrid:{}, collisionCooldown:9, vx:${speed}, vz:0, impVx:0, impVz:0, wallX:${fromX}, wallZ:${fromZ},
    halted:()=>false, travelSign:()=>app.speed < 0 ? -1 : 1, losePlayerHearts(){}, addImpactFeedback(){} };
    // A 4 m deep block across the road, from x = 10 to x = 14.
    // Or, with prop, that solid prop alone.
    const prop = ${JSON.stringify(prop)};
    if (prop) PhysicsArena.registerSolidProp(prop);
    else PhysicsArena.registerBuildingBox(12, 0, 4, 40, 20, {poly:[10,-20, 14,-20, 14,20, 10,20]});
    function wallStep() { const dt = 0.05, pRad = 1.25; ${section('// 4. Building Wall Collision', 'const longAccel = (app.speed - this.prevSpeed)')} }
    wallStep.call(PhysicsArena);`, ctx);
  return app;
}

// GPU lifetime: a permanently retired attack owns its geometry and material
// buffers, except for explicitly shared page/cached assets. Three.js removal
// alone never dispatches a dispose event. Count real r128 resource events
// rather than mocking the renderer or the removal methods.
function attackResources() {
  const d = setup();
  d.run(`
    cityWorldGroup = new THREE.Group();
    Object.assign(app,{mode:'driving', paused:false, mountId:'car', px:500, pz:500, py:3, heading:0, speed:20, stageMaxSec:90});
    world.boss=null;
    HQVoice.say=SfxBank.play=FXPool.spawnBurst=FXPool.spawnMetalDebris=FXPool.spawnDriftPuff=silent;
    MonsterKit._storm=MonsterKit._fog=silent;
    var attackBoss={spec:{}, x:0, z:0, yaw:0, mesh:new THREE.Group(), life:{}};
    var watched=new Map(), borrowed=new Set();
    function watchAttack(roots, shared=[]) {
      shared.forEach(x=>borrowed.add(x));
      const watch=r=>{if(r && !watched.has(r)){watched.set(r,0);r.addEventListener('dispose',()=>watched.set(r,watched.get(r)+1));}};
      for(const root of roots.filter(Boolean)) root.traverse(o=>{
        if(!o.isSprite) watch(o.geometry);
        for(const m of (Array.isArray(o.material)?o.material:o.material?[o.material]:[])){
          watch(m);for(const k in m) if(m[k] && m[k].isTexture) watch(m[k]);
        }
      });
    }
    function unreleasedAttack(){return [...watched].filter(([r,n])=>n!==(borrowed.has(r)?0:1)).map(([r,n])=>r.type+':'+n);}
  `);
  return d;
}

// The duel's per-attempt props follow the same GPU ownership rule as hazards:
// retirement frees owned buffers once, while surviving slabs and page/model
// caches remain usable. A city teardown can precede FinalDuel.cleanup().
function duelResources() {
  const d = attackResources();
  d.run(`
    scene=new THREE.Scene(); scene.add(cityWorldGroup);
    attackBoss.mesh.userData.chassis=new THREE.Group();
    attackBoss.mesh.add(attackBoss.mesh.userData.chassis); cityWorldGroup.add(attackBoss.mesh);
    FinalDuel.b=attackBoss; FinalDuel._dims=()=>({hw:8,hd:6,h:12,k:1});
    FinalDuel._atmosphere=FinalDuel._shardBurst=FinalDuel._shardTick=FinalDuel._tint=BossLife.animate=silent;
    FXPool.spawnGroundKick=FeelFX.vibrate=SoundStudio.playHeavyMetalCrash=detachBossArmorPanelsForHp=silent;
    FinalDuel.R=180; FinalDuel.cx=FinalDuel.cz=0;
    playerRoot=new THREE.Group(); camera=new THREE.PerspectiveCamera();
    MonsterFace.tex.glow=new THREE.Texture(); ExhaustFX._tex=function(p){return this.tex[p]||(this.tex[p]=new THREE.Texture())};
  `);
  return d;
}

// GPU resource lifetime: the fitted kit owns its transient geometry/materials,
// and a garage preview borrows them. Replacing a kit or closing its last preview
// must release the resources exactly once, but never the base mount or the
// shared Parts material palette. Use actual r128 objects and disposal events.
function partsResourceHarness() {
  const THREE = require(path.join(root,'vendor/three.min.js'));
  const ids = ['car','bike','hippo','dino'];
  const mountMeshes = Object.fromEntries(ids.map(id => {
    const m = new THREE.Group();
    m.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial()));
    return [id,m];
  }));
  const MOUNTS = Object.fromEntries(ids.map(id=>[id,{maxKmh:180,boostKmh:220,accel:10}]));
  const modal = element();
  const ctx = vm.createContext({THREE, mountMeshes, MOUNTS, app:{},
    localStorage:{getItem:()=>null}, document:{getElementById:()=>modal},
    // nothing stored: the save store hands back the module's own state
    SaveStore:{bind(){}, read:(k,state)=>state, write(){}},
    SoundStudio:{playUiTick(){}}, cancelAnimationFrame(){}});
  vm.runInContext(fs.readFileSync(path.join(root,'src/05l_parts.js'),'utf8'), ctx);
  const run = code => vm.runInContext(code,ctx);
  run(`{const all=n=>({car:n,bike:n,hippo:n,dino:n}); Parts.state={engine:all(3),body:all(3),ram:all(3),core:all(2)};}
    StarShop._scene=new THREE.Scene(); StarShop._cam=new THREE.PerspectiveCamera(); StarShop.syncButton=()=>{};`);
  const shared = new Set(Object.values(run('Parts.mats()')));
  const watch = obj => {
    const geos=new Set(), mats=new Set(), counts=new Map();
    obj.traverse(o=>{if(o.geometry)geos.add(o.geometry);if(o.material)mats.add(o.material);});
    for(const r of [...geos,...mats]){counts.set(r,0);r.addEventListener('dispose',()=>counts.set(r,counts.get(r)+1));}
    return {geos,mats,counts};
  };
  const expect = (w, disposed) => {
    for(const [resource,n] of w.counts) assert.equal(n,shared.has(resource)?0:(disposed?1:0),resource.type);
  };
  return {run,mountMeshes,ids,watch,expect};
}

// A per-city model template cache owns requests as well as completed templates.
// A late result from an evicted city must not repopulate the cache, and a failed
// load must remain retryable. Exercise all three GLTF vaults through their public
// entry points, not through an invented implementation of the cache.
function vaultFixture(kind) {
  const d = setup();
  d.run(`
    var requests = [];
    var OriginalGLTFLoader = THREE.GLTFLoader;
    var modelLoader = { load(url, ok, progress, fail) { requests.push({url, ok, fail}); } };
    var V = ${kind === 'monster' ? 'MonsterModelVault' : kind === 'landmark' ? 'LandmarkVault' : 'VehicleVault'};
    THREE.GLTFLoader = function () { return modelLoader; };
    V._loader = modelLoader;
    var cityA = {id:'london-westminster',attractions:[{nameEn:'Big Ben'}]};
    var cityB = {id:'nyc-manhattan',attractions:[{nameEn:'One World'}]};
    var keyA = ${kind === 'monster' ? "'london_siege'" : 'V.keysFor(cityA)[0]'};
    var keyB = ${kind === 'monster' ? "'nyc_bull'" : 'V.keysFor(cityB)[0]'};
    function moveTo(key) {
      if (V === MonsterModelVault) V.keepOnly([key]);
      else V.ensureCity(key === keyA ? cityA : cityB, 8000);
    }
    function model() {
      const root = new THREE.Group(), tex = new THREE.Texture();
      const geo = new THREE.BoxGeometry(1,1,1), mat = new THREE.MeshStandardMaterial({map:tex});
      const counts = {geo:0,mat:0,tex:0};
      for (const [k,item] of [['geo',geo],['mat',mat],['tex',tex]]) item.addEventListener('dispose', () => counts[k]++);
      // Sharing within one template must not make disposal run more than once.
      root.add(new THREE.Mesh(geo, mat), new THREE.Mesh(geo, mat));
      return {scene:root, counts};
    }
  `);
  d.restore = () => d.run('THREE.GLTFLoader = OriginalGLTFLoader');
  return d;
}

// The city-kit facade cache has the same keep-set lifetime, but loads three
// textures per entry; the roof is a page-lifetime texture.
function facadeFixture() {
  const d = setup();
  d.run(`
    var oldTextureLoader = THREE.TextureLoader, oldFacadeGLTFLoader = THREE.GLTFLoader, textureRequests = [];
    THREE.GLTFLoader = function () {};
    THREE.TextureLoader = function () {
      this.load = (url, ok, progress, fail) => textureRequests.push({url, ok, fail});
    };
    CityKit._pending = Promise.resolve(); // page-owned GLTFs already loaded
    function texResult(r, failColor=false) {
      if (failColor && r.url.endsWith('_color.jpg')) { r.fail(); return; }
      r.tex = new THREE.Texture(); r.disposed = 0;
      r.tex.addEventListener('dispose', () => r.disposed++);
      r.ok(r.tex);
    }
    var aCity = {id:'seoul-gwanghwamun'}, bCity = {id:'london-westminster'};
    var aStyle = 'apartment_east_asia', sharedStyle = 'glass_tower';
    function styleRequests(s) { return textureRequests.filter(r => r.url.includes('/'+s+'_')); }
  `);
  d.restore = () => d.run('THREE.TextureLoader = oldTextureLoader; THREE.GLTFLoader = oldFacadeGLTFLoader');
  return d;
}

// A preview borrows the live scene object and, for GP, the game's renderer.
// A failed/empty portrait must leave the race exactly as it was before it.
// Exercise real r128 scene reparenting, with deterministic WebGL fault injection.
function previewFault(failure, target) {
  const d = setup();
  d.run(`
    var failAt = '${failure}', mainTarget = ${target ? 'new THREE.WebGLCubeRenderTarget(64)' : 'null'};
    var face = ${target ? 3 : 0}, mip = ${target ? 2 : 0}, rt = mainTarget;
    var clearColor = new THREE.Color(0x123456), alpha = .7;
    function fail(k){if(failAt===k) throw new Error(k);}
    renderer = {
      getRenderTarget:()=>rt, getActiveCubeFace:()=>face, getActiveMipmapLevel:()=>mip,
      getClearColor(c){return c.copy(clearColor)}, getClearAlpha:()=>alpha,
      setRenderTarget(t,f=0,m=0){rt=t;face=f;mip=m},
      setClearColor(c,a){clearColor.set(c);alpha=a},
      clear(){fail('clear')},render(){fail('render')},readRenderTargetPixels(){fail('read')},
      setSize(){},domElement:{}
    };
    var parent = new THREE.Group(), before = new THREE.Group(), car = new THREE.Group(), after = new THREE.Group();
    parent.add(before,car,after); parent.position.set(20,3,40); parent.updateMatrixWorld(true);
    car.position.set(3,4,5); car.rotation.set(.2,.8,.1); car.scale.set(1,2,1); car.visible=false;
    if(failAt!=='empty')car.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,2),new THREE.MeshBasicMaterial()));
    car.updateMatrixWorld(true);
    var state={pos:car.position.clone(),rot:car.quaternion.clone(),scale:car.scale.clone(),world:car.matrixWorld.clone()};
    var cv={getContext:()=>({createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},clearRect(){},putImageData(){}}),toDataURL(){fail('encode');return 'data:image/png;base64,test'}};
    var oldCreate=document.createElement;document.createElement=(name)=>name==='canvas'?cv:oldCreate(name);
    function sameCar(){return car.parent===parent && parent.children[1]===car && car.position.equals(state.pos) &&
      car.quaternion.equals(state.rot) && car.scale.equals(state.scale) && car.matrixWorld.equals(state.world) && car.visible===false;}
    function sameRender(){return rt===mainTarget && face===${target ? 3 : 0} && mip===${target ? 2 : 0} && clearColor.getHex()===0x123456 && alpha===.7;}
  `);
  return d;
}

function passportPreviewFixture(failure) {
  const d=previewFault(failure,false);
  d.run(`
    Passport._r=renderer;Passport._scene=new THREE.Scene();Passport._cam=new THREE.PerspectiveCamera();
    Passport._shadow=new THREE.MeshBasicMaterial();Passport._renderer=()=>renderer;
    renderer.domElement.toDataURL=()=> 'data:image/png;base64,test';
    var templateParent=new THREE.Group(), template = new THREE.Group();
    templateParent.add(template);template.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,3),new THREE.MeshBasicMaterial()));
    MonsterModelVault.templates.testPreview=template;MonsterModelVault.ensure=()=>Promise.resolve();
    Passport._theme=()=> 'testPreview';Passport._ok=()=>true;Passport.cities=()=>[{id:'test'}];
    document.body.contains=()=>true;
    var slot={style:{},classList:{add(){}}}, body={querySelector:()=>slot};
    var frames=[], nextId=0;
    requestAnimationFrame=fn=>{frames.push(fn);return ++nextId};
    cancelAnimationFrame=()=>{frames=[]};
    var cv={clientWidth:160,clientHeight:120,getContext:()=>({clearRect(){},drawImage(){}}),addEventListener(){}};
  `);
  return d;
}

// ---- Titan escape (2026-12 rebuild): the leap lands on you unless you get out from under it,
// a hit costs a share of the ride's own hearts without ending the run, the camera rises behind
// the car to show the Titan, and a charge rushes along one locked line.
function escapeFixture(mount) {
  const d = attackResources();
  d.run(`
    Object.assign(app, { mountId: '${mount || 'car'}', phase: 'bonus', px: 0, pz: 0, py: 0, heading: 0, speed: 20, invulnTimer: 0, superDashTimer: 0, hyperWarpTimer: 0, timeLeft: 30, stageMaxSec: 34 });
    app.maxHearts = MOUNTS[app.mountId].maxHearts; app.hearts = app.maxHearts;
    FXPool.spawnGroundKick = FXPool.addFloatingText = ComicHit.show = silent;
    PhysicsArena.camTrauma = 0;
    BonusEscape.b = attackBoss; attackBoss.life = null; attackBoss.x = 0; attackBoss.z = -12;
    BonusEscape.hitsBy = {}; BonusEscape.hitCd = 0; BonusEscape.press = 1; BonusEscape._first = {};
    BonusRunner.hits = 0;
  `);
  return d;
}
const leapTo = (d, sidestep) => d.run(`(() => {
  BonusEscape._startLeap();
  const L = BonusEscape.leap;
  for (let i = 0; i < 400 && BonusEscape.leap; i++) {
    // drive on at 20 a second; sidestep (if asked) once the circle has locked
    app.pz += 20 * 0.01;
    if (${sidestep} && BonusEscape.leap && BonusEscape.leap.locked) app.px = Math.min(app.px + 0.4, 14);
    BonusEscape._updateLeap(0.01);
  }
  return { hits: BonusRunner.hits, hearts: app.hearts, by: JSON.stringify(BonusEscape.hitsBy), landed: !BonusEscape.leap, land: [attackBoss.x, attackBoss.z].map(Math.round) };
})()`);

// The radio line includes a short noise burst and a tone at both ends. Web
// Audio schedules the closing pair in advance, even if the speech is stopped.
// They have the same scope as speech, including a line whose audio has ended.
function radioCueFixture() {
  const d=voiceFixture();
  d.run(`
    const envelopes={setValueAtTime:silent,linearRampToValueAtTime:silent,exponentialRampToValueAtTime:silent};
    const cueNodes=[];
    SoundStudio.whiteBuf={id:'static'};
    function audioNode(kind) {
      return {kind, stops:[], connect(){return this;},
        start(at){this.at=at; if(this.buffer?.id!=='static'&&kind==='buffer') played.push(this.buffer.id);},
        stop(at=0){this.stops.push(at);}};
    }
    SoundStudio.ctx.createGain=()=>({gain:{...envelopes},connect(){return this;}});
    SoundStudio.ctx.createBiquadFilter=()=>({frequency:{},Q:{},connect(){return this;}});
    SoundStudio.ctx.createBufferSource=()=>{const n=audioNode('buffer'); cueNodes.push(n); return n;};
    SoundStudio.ctx.createOscillator=()=>{const n=audioNode('tone');n.frequency={};cueNodes.push(n);return n;};
    Object.assign(HQVoice,{ ${section('      _squelch(t, out, amp) {','\n    };')} });
    const cues=()=>cueNodes.filter(n=>n.kind==='tone'||n.buffer?.id==='static');
    const cancelled=nodes=>nodes.filter(n=>n.stops.at(-1)===0).length;
  `);
  return d;
}

// Same RunEnd/PhysicsArena.halted invariant applies to ordinary-city attacks.
function cityAttackBoundary(lethal){
  const d=attackResources();
  d.run(`
    Object.assign(app,{activeCity:GLOBE_CITIES.find(c=>c.id==='seoul-gwanghwamun'),runTour:currentTourId(),phase:'chase',mode:'driving',px:0,pz:0,py:0,hearts:${lethal?.25:4},maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,damageTaken:0,speed:20,timeLeft:30,stageMaxSec:60});
    RunEnd.begin(); FirstRun.tryLastStand=()=>false; FirstRun.hints=silent;
    PhysicsArena.addImpactFeedback=silent; MountSkills._apexCue=MountSkills.syncButton=silent;
    attackBoss.x=attackBoss.z=0; attackBoss.spec=app.activeCity.boss;
    world.boss=attackBoss; MonsterKit.hazards=[]; MonsterSignature.marks=[]; MonsterSignature.hazards=[];
  `);
  return d;
}

// Phase-owned warning sounds must follow their phase even when the next phase
// shares a run. Exercise the real SfxBank scheduler and synthesized beam warning.
function phaseAudioFixture() {
  const d=setup();
  d.run(`
    var phaseSources=[];
    const phaseParam=()=>({value:0,setValueAtTime:silent,linearRampToValueAtTime:silent,
      exponentialRampToValueAtTime:silent,cancelScheduledValues:silent,setTargetAtTime:silent});
    const phaseNode=()=>({gain:phaseParam(),frequency:phaseParam(),detune:phaseParam(),Q:phaseParam(),
      playbackRate:phaseParam(),pan:phaseParam(),context:SfxBank.ctx,connect(o){return o;}});
    function phaseSource(kind) {
      const s=Object.assign(phaseNode(),{kind,stops:[],start(t){this.at=t;},stop(t){this.stops.push(t??SfxBank.ctx.currentTime);}});
      phaseSources.push(s); return s;
    }
    SfxBank.ctx={currentTime:10,sampleRate:8,createBuffer:()=>({getChannelData:()=>new Float32Array(16)}),
      createBufferSource:()=>phaseSource('sample'),createOscillator:()=>phaseSource('osc'),
      createGain:phaseNode,createBiquadFilter:phaseNode,createStereoPanner:phaseNode};
    SfxBank.out=phaseNode(); SfxBank.buffers={test:{},lowboom_0:{},glass_heavy_0:{},glass_heavy_1:{},glass_heavy_2:{}};
    Object.assign(SoundStudio,{ready:true,muted:false,sfxOn:true,ctx:SfxBank.ctx,sfxGain:phaseNode()});
    var continuation=0;
    const futureSample=s=>s.kind==='sample' && s.at>SfxBank.ctx.currentTime;
  `);
  return d;
}

// Optional recorded takedowns must not keep the ending on a black loading
// card. Use the same deterministic clock as the run-owned timer tests.
async function endingMicrotasks() { for(let i=0;i<30;i++) await Promise.resolve(); }
function pendingClipEnding() {
  const d=endingFlowFixture(); runClock(d);
  d.run(`
    app.builds=0;
    WinClips.get=()=>new Promise((resolve,reject)=>{app.clipRead=resolve;app.clipReadError=reject;});
    buildCityOpenWorld=(city,allowed)=>{app.builds++;app.buildAllowed=allowed;return new Promise(()=>{});};
    FinalDuel.cleanup=CityEvents.reset=StageFlow.abort=BonusRunner.abort=syncLiveCityWeatherAndTime=pickMount=silent;
    EndingTour.play(resumeEnding);
    advanceResourceClock(700);
  `);
  return d;
}


module.exports = { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding };
