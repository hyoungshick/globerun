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
  return {app,physics,run,window,get,jump,back,esc,shell};
}

// A recovery screen must work when storage is unavailable, including startup
// before WebGL exists and runtime context loss with driving input held.
for (const kind of ['start','lost']) {
  for (const language of ['ko-KR','en-US']) {
    for (const storage of ['denied','empty','saved-ko']) {
      test('graphics recovery '+kind+' / '+language+' / '+storage,()=>{
        const d=setup();
        d.run(`
          app.lang='ko'; navigator.language='${language}';
          const readStorage=localStorage.getItem;
          localStorage.getItem=k=>k==='globerun_lang_v6'
            ? ${storage==='denied'?"(()=>{throw new Error('storage unavailable')})()":storage==='saved-ko'?"'ko'":"null"}
            : readStorage(k);
          app.mode='driving'; app.keys.up=true;
          ${kind==='lost'?"GfxTrouble.onLost({preventDefault:silent})":"GfxTrouble.show('start')"};
        `);
        const overlay=d.get('gfxTrouble');
        assert.ok(overlay?.classList.contains('on'));
        assert.match(overlay.innerHTML,language==='en-US'&&storage!=='saved-ko'?/Try again/:/다시 시도/);
        if(kind==='lost') {
          assert.equal(d.run('GfxTrouble.lost'),true);
          assert.equal(d.app.keys.up,false);
        } else assert.equal(d.get('titleIntro').classList.contains('hidden'),true);
        overlay.querySelector('.gt-btn').click();
        assert.equal(d.window.reloaded,true);
      });
    }
  }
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
    if ('${kind}'==='traffic' || '${kind}'==='bus') world.aiCars=[{isBus:'${kind}'==='bus',speed:15,hitCooldown:0,nearMissCooldown:0,mesh:{position:{x:1,z:0},rotation:{y:-Math.PI/2}}}];
    if ('${kind}'==='tram') world.trams=[{mesh:{position:{x:1,z:0}},hitCooldown:0,bellCooldown:0}];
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
      ${section('if (world.boss && !world.boss.defeated && this.bossHitCooldown <= 0', 'const longAccel = (app.speed - this.prevSpeed)')}
      app.collisionTail=true;
    }
    // Normal damage and terminal outcomes are real, only rendering/audio is stubbed.
    ${extra}
    collisionBoundary.call(PhysicsArena);
  `);
  return d;
}
for (const kind of ['hurdle','traffic','bus','tram','projectile','wall','ram head-on','ram recoil']) {
  for (const lethal of [true,false]) test(kind+' collision: only surviving runs continue same-frame physics ('+lethal+')',()=>{
    const d=collisionFrame(kind,lethal);
    assert.equal(d.app.mode,lethal?'timeUp':'driving');
    assert.equal(!!d.app.collisionTail,!lethal);
    if (kind==='projectile') assert.equal(d.run('world.bossProjectiles.length'),lethal?1:0);
    else if(kind==='wall') assert.equal(d.app.wallChecks,lethal?1:2);
    else assert.equal(d.app.boxSpins||0,lethal?0:1);
  });
}
for(const kind of ['ram head-on','ram recoil']) {
  test('simultaneously lethal '+kind+' preserves the existing victory without a KO overlay',()=>{
    const d=collisionFrame(kind,true,1);
    assert.equal(d.app.mode,'finalTakedownCam');
    assert.equal(d.app.lastRunWon,true);
    assert.equal(d.run('TimeUpFX.active'),false);
    assert.equal(d.run('TimeUpFX.done'),null);
    assert.equal(d.run('Journey.load().mounts.car'),1);
  });
}
for (const bonus of ['escape','grandprix']) test(bonus+' terminal hurdle cannot start a mystery box roulette',()=>{
  const d=collisionFrame('hurdle',true,1000,bonus==='escape'
    ?'BonusRunner.active=BonusEscape;'
    :'BonusRunner.active=GrandPrix; GrandPrix.ceremonyDone=false; GrandPrix.ceremony=silent;');
  assert.equal(d.app.mode,bonus==='escape'?'timeUp':'gpPodium');
  assert.equal(d.app.boxSpins||0,0);
  assert.ok(!d.app.collisionTail);
});
test('first-run last stand is a rescue, not a terminal collision',()=>{
  const d=collisionFrame('hurdle',true,1000,
    'FirstRun.standOk=()=>true; FirstRun._lastStandUsed=false; FirstRun.callout=silent; FirstRun.tryLastStand=()=>{app.hearts=1;app.invulnTimer=2.5;return true;};');
  assert.equal(d.app.mode,'driving'); assert.equal(d.app.hearts,1);
  assert.equal(d.app.boxSpins,1); assert.ok(d.app.collisionTail);
});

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
for(const mode of ['stop pending','newer priority first','newer priority pending','muted','sfx disabled']) {
  test('HQ decoded voice is not allowed to play when '+mode, async()=>{
    const d=voiceFixture();
    assert.equal(d.run('say("one")'),true);
    let expected=[];
    if(mode==='stop pending') d.run('HQVoice.stop()');
    else if(mode==='muted') d.run('SoundStudio.muted=true');
    else if(mode==='sfx disabled') d.run('SoundStudio.sfxOn=false');
    else {d.run('say("two")');expected=['new'];}
    if(mode==='newer priority first') {d.run('resolveVoice(1,"new")');await voiceSettled();}
    d.run('resolveVoice(0,"old")');await voiceSettled();
    if(mode==='newer priority pending') {d.run('resolveVoice(1,"new")');await voiceSettled();}
    assert.deepEqual(Array.from(d.run('played')),expected);
    if(expected.length) assert.equal(d.run('HQVoice.src.buffer.id'),'new');
  });
}
test('stopping the HQ reservation immediately permits normal radio but not while another voice is busy',async()=>{
  const d=voiceFixture();
  d.run('say("one"); HQVoice.stop()');
  assert.equal(d.run('SoundStudio.voiceBusyUntilMs'),0);
  assert.equal(d.run('say("two",1)'),true);
  d.run('resolveVoice(1,"next")');await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['next']);
  d.run('SoundStudio.voiceBusyUntilMs=9999; HQVoice.stop()');
  assert.equal(d.run('SoundStudio.voiceBusyUntilMs'),9999);
  assert.equal(d.run('say("three",1)'),false);
});
test('HQ accepts a fresh normal line after the previous one expires',async()=>{
  const d=voiceFixture();
  d.run('say("one",1); resolveVoice(0,"first")');await voiceSettled();
  d.run('now=3000; say("two",1); resolveVoice(1,"second")');await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['first','second']);
});
for(const controller of ['story','grandprix']) {
  for(const transition of ['reopen same scene','next line','cancel then decode','mute then decode','sfx disabled then decode','ordinary playback']) {
    test(controller+' voice is bound to the active line: '+transition,async()=>{
      const d=voiceFixture();
      if(controller==='story') d.run('Story.play("opening",silent)');
      else d.run('GrandPrix.racers=[{s:1}]; GrandPrix.flyby(silent); GrandPrix._flyVoice(STORY_SCENES.grandprix[0].id)');
      if(transition==='reopen same scene') {
        if(controller==='story') d.run('Story.cancel(); Story.play("opening",silent)');
        else d.run('GrandPrix._endFlyby(); GrandPrix.flyby(silent); GrandPrix._flyVoice(STORY_SCENES.grandprix[0].id)');
      } else if(transition==='next line') {
        if(controller==='story') d.run('Story.next()');
        else d.run('GrandPrix._flyVoice(STORY_SCENES.grandprix[1].id)');
      } else if(transition==='cancel then decode') {
        d.run(controller==='story'?'Story.cancel()':'GrandPrix._endFlyby()');
      } else if(transition==='mute then decode') d.run('SoundStudio.muted=true');
      else if(transition==='sfx disabled then decode') d.run('SoundStudio.sfxOn=false');
      const hasNew=transition==='reopen same scene'||transition==='next line';
      if(hasNew){d.run('resolveVoice(1,"new")');await voiceSettled();}
      d.run('resolveVoice(0,"old")');await voiceSettled();
      assert.deepEqual(Array.from(d.run('played')),hasNew?['new']:transition==='ordinary playback'?['old']:[]);
      if(hasNew) assert.equal(d.run(controller==='story'?'Story._src.buffer.id':'GrandPrix._flySrc.buffer.id'),'new');
    });
  }
}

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
for(const [boundary,action] of [
  ['retry/dive','loadAndDiveIntoCity()'],
  ['auto flight','StageTransit.begin(GLOBE_CITIES[0],GLOBE_CITIES[1]); StageTransit.buildPromise'],
  ['local new game','resetProgressForNewGame(123)'],
  ['new tour plus','startNewTourPlus()'],
  ['newer cloud tour','CloudSave._merge({newGameAt:123})']
]) {
  for(const state of ['pending','playing']) test('scoped HQ audio leaves no old '+state+' clip on '+boundary,async()=>{
    const d=voiceFixture();voiceBoundary(d);
    d.run('say("one")');
    if(state==='playing'){d.run('resolveVoice(0,"old")');await voiceSettled();}
    await d.run(action);
    if(state==='pending'){d.run('resolveVoice(0,"old")');await voiceSettled();}
    assert.deepEqual(Array.from(d.run('played')),state==='playing'?['old']:[]);
    if(state==='playing')assert.deepEqual(Array.from(d.run('stopped')),['old']);
    assert.equal(d.run('HQVoice.src'),null);
    assert.equal(d.run('HQVoice.busyUntil'),0);
    assert.equal(d.run('SoundStudio.voiceBusyUntilMs'),0);
    assert.equal(d.run('say("two",1)'),true);
    d.run('resolveVoice(1,"new")');await voiceSettled();
    assert.equal(d.run('HQVoice.src.buffer.id'),'new');
  });
}
test('the narrative radio line belongs to the tour and can cross a flight boundary',async()=>{
  const d=voiceFixture();voiceBoundary(d);
  d.run('makeVoice("tour_1"); TourStory.onShard(1); TourStory.radio=silent; TourStory._play(1)');
  await d.run('StageTransit.begin(GLOBE_CITIES[0],GLOBE_CITIES[1]); StageTransit.buildPromise');
  d.run('resolveVoice(0,"story")');await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['story']);
  d.run('resetProgressForNewGame(123)');
  assert.deepEqual(Array.from(d.run('stopped')),['story']);
});
for(const controller of ['grandprix','story']) {
  test(controller+' decode does not survive adoption of a new cloud tour',async()=>{
    const d=voiceFixture();
    if(controller==='grandprix')d.run('GrandPrix.racers=[{s:1}]; GrandPrix.flyby(silent); GrandPrix._flyVoice(STORY_SCENES.grandprix[0].id)');
    else d.run('Story.play("opening",silent)');
    d.run('CloudSave._merge({newGameAt:123})');
    // Cloud cleanup of gpIntro is intentionally deferred to the game loop.
    d.run('resolveVoice(0,"obsolete")');await voiceSettled();
    assert.deepEqual(Array.from(d.run('played')),[]);
  });
}

test('a pending tour story line is dropped when the tour is replaced',async()=>{
  const d=voiceFixture();
  d.run('makeVoice("tour_1"); TourStory.onShard(1); TourStory.radio=silent; TourStory._play(1); resetProgressForNewGame(123)');
  d.run('resolveVoice(0,"obsolete")');await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),[]);
});
test('playing Grand Prix voice is stopped at the cloud tour reset before flyby cleanup',async()=>{
  const d=voiceFixture();
  d.run('GrandPrix.racers=[{s:1}]; GrandPrix.flyby(silent); GrandPrix._flyVoice(STORY_SCENES.grandprix[0].id); resolveVoice(0,"gp")');
  await voiceSettled();
  d.run('CloudSave._merge({newGameAt:123})');
  assert.deepEqual(Array.from(d.run('stopped')),['gp']);
  assert.equal(d.run('GrandPrix._flySrc'),null);
});
test('same-tour cloud merge does not interrupt a pending HQ clip',async()=>{
  const d=voiceFixture();d.run('say("one"); CloudSave._merge({newGameAt:currentTourId()}); resolveVoice(0,"kept")');
  await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['kept']);
});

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

test('late recorder data and stop belong only to their original city, not the next recording', async () => {
  const d=clipFixture(), a=d.run('recStart(0)'); d.run('WinClips.stop()');
  const b=d.run('recStart(1)'); a.data('first'); a.end(); b.data('second'); d.run('WinClips.stop()'); b.end();
  await clipsSettled();
  assert.equal(d.app.clipDB.get(clipCity(d,0))?.blob.parts,'first');
  assert.equal(d.app.clipDB.get(clipCity(d,1))?.blob.parts,'second');
});

test('an old recording error releases only its own tracks and cannot clear the next recorder', () => {
  const d=clipFixture(), a=d.run('recStart(0)'); d.run('WinClips.stop()');
  const b=d.run('recStart(1)'); a.onerror();
  assert.equal(d.run('WinClips.rec'),b);
  assert.equal(d.app.captureStreams[0].stopped,true);
  assert.equal(d.app.captureStreams[1].stopped,false);
});

test('a MediaRecorder constructor failure does not leave the capture stream running', () => {
  const d=clipFixture(); d.app.failRecorder=true; d.run('recStart(0)');
  assert.equal(d.app.captureStreams[0].stopped,true);
  assert.equal(d.run('WinClips.rec'),null);
});

for (const source of ['local','other tab']) {
  test(source+' reset prevents a late recorder stop from restoring clips to the new tour', async () => {
    const store=new Map(), d=clipFixture(store), a=d.run('recStart(0)');
    a.data('old');
    if(source==='local') d.run('resetProgressForNewGame(123)');
    else store.set('globerun_newgame_at','123');
    await clipsSettled();
    d.run('WinClips.stop()'); a.end(); await clipsSettled();
    assert.equal(d.app.clipDB.size,0);
  });
}

test('reset stops an active recorder immediately', () => {
  const d=clipFixture(), a=d.run('recStart(0)');
  d.run('resetProgressForNewGame(123)');
  assert.equal(a.state,'inactive');
  assert.equal(d.run('WinClips.rec'),null);
});

test('a delayed old-tour clip transaction cannot write after the reset', async () => {
  const d=clipFixture(), a=d.run('recStart(0)'); a.data('old');
  d.app.blockNextWrite=true; d.run('WinClips.stop()'); a.end(); await clipsSettled();
  assert.equal(typeof d.app.releaseWrite,'function');
  d.run('resetProgressForNewGame(123)'); await clipsSettled();
  d.app.releaseWrite(); await clipsSettled();
  assert.equal(d.app.clipDB.size,0);
});

test('late reset cleanup preserves a new tour clip written while the cleanup waits', async () => {
  const d=clipFixture(); d.app.blockNextWrite=true; d.run('resetProgressForNewGame(123)'); await clipsSettled();
  const a=d.run('app.runTour=currentTourId(); recStart(0)'); a.data('fresh'); d.run('WinClips.stop()'); a.end();
  await clipsSettled(); d.app.releaseWrite(); await clipsSettled();
  assert.equal(d.app.clipDB.get(clipCity(d,0))?.blob.parts,'fresh');
});

for (const reverse of [false,true]) {
  test('concurrent same-city clip writes keep the closer win (reverse='+reverse+')', async () => {
    const store=new Map(), db=new Map(), a=clipFixture(store,db), b=clipFixture(store,db);
    const close=a.run('recStart(0,1)'), easy=b.run('recStart(0,20)');
    close.data('close'); easy.data('easy');
    a.run('WinClips.stop()'); b.run('WinClips.stop()');
    for (const rec of reverse?[easy,close]:[close,easy]) rec.end();
    await clipsSettled();
    assert.equal(db.get(clipCity(a,0))?.blob.parts,'close');
  });
}

test('clip lookup rejects an explicitly tagged older tour even before cleanup completes', async () => {
  const store=new Map([['globerun_newgame_at','123']]), d=clipFixture(store);
  d.app.clipDB.set(clipCity(d,0),{blob:{size:25000},tour:0});
  assert.equal(await d.run('WinClips.get(GLOBE_CITIES[0].id)'),null);
});

test('legacy current-tour clips remain playable', async () => {
  const d=clipFixture(); d.app.clipDB.set(clipCity(d,0),{blob:{size:25000},left:2});
  assert.ok(await d.run('WinClips.get(GLOBE_CITIES[0].id)'));
});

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

test('two tabs append independent shard lines without replacing the waiting queue', () => {
  const store = new Map(), a = radioFixture(setup(store)), b = radioFixture(setup(store));
  a.run('TourStory._next()'); b.run('TourStory._next()');
  a.run('TourStory.onShard(1)'); b.run('TourStory.onShard(2)');
  const reopened = radioFixture(setup(store));
  reopened.run('TourStory._next()');
  assert.deepEqual(pendingRadio(reopened), [1, 2]);
});

test('two tabs consuming the same queue do not replay a consumed line or restore it on reload', () => {
  const store = new Map(), a = radioFixture(setup(store)), b = radioFixture(setup(store));
  a.run('TourStory.onShard(1); TourStory.onShard(2)');
  b.run('TourStory._next()');
  a.run('TourStory.onGlobe(); flushRadio()');
  b.run('TourStory.onGlobe(); flushRadio()');
  assert.equal(a.app.lines.length, 1);
  assert.equal(b.app.lines.length, 1);
  assert.notEqual(a.app.lines[0], b.app.lines[0]);
  const reopened = radioFixture(setup(store));
  assert.equal(reopened.run('TourStory._next()'), 0);
});

for (const source of ['onGlobe', 'onFlight', 'playNext', 'onShard']) {
  test('old tab cannot consume or add radio lines after another tab resets: ' + source, () => {
    const store = new Map(), a = radioFixture(setup(store)), b = radioFixture(setup(store));
    a.run('TourStory.onShard(5)');
    b.run('TourStory._next()');
    if (source !== 'onShard') b.run('TourStory.' + source + '()');
    a.run('resetProgressForNewGame(123); TourStory.onShard(1)');
    if (source === 'onShard') b.run('TourStory.onShard(6)');
    b.run('flushRadio()');
    assert.equal(b.app.lines.length, 0);
    const reopened = radioFixture(setup(store));
    reopened.run('TourStory._next()');
    assert.deepEqual(pendingRadio(reopened), [1]);
  });
}

for (const source of ['onGlobe', 'onFlight', 'playNext']) {
  test('pending ' + source + ' callback from previous tour cannot consume fresh tour lines', () => {
    const d = radioFixture(setup());
    d.run('TourStory.onShard(5); TourStory.' + source + '(); resetProgressForNewGame(123); TourStory.onShard(1); flushRadio()');
    assert.equal(d.app.lines.length, 0);
    d.run('TourStory._next()');
    assert.deepEqual(pendingRadio(d), [1]);
    d.run('TourStory.onGlobe(); flushRadio()');
    assert.equal(d.app.lines.length, 1);
  });
}

test('overlapping globe and flight triggers consume only one waiting radio line', () => {
  const d = radioFixture(setup());
  d.run('TourStory.onShard(1); TourStory.onShard(2); TourStory.onGlobe(); TourStory.onFlight(); flushRadio()');
  assert.equal(d.app.lines.length, 1);
  assert.deepEqual(pendingRadio(d), [2]);
  d.run('TourStory.playNext(); flushRadio()');
  assert.equal(d.app.lines.length, 2);
  assert.deepEqual(pendingRadio(d), []);
});

test('radio line waits for a story scene to finish, including on the globe', () => {
  const d = radioFixture(setup());
  d.run('TourStory.onShard(1); TourStory.onGlobe(); Story.active = true; flushRadio()');
  assert.equal(d.app.lines.length, 0);
  assert.deepEqual(pendingRadio(d), [1]);
  d.run('Story.active = false; TourStory.onGlobe(); flushRadio()');
  assert.equal(d.app.lines.length, 1);
});

// A persisted narrative queue must contain only distinct line IDs belonging to
// the current tour. A malformed entry must not starve or replay valid lines.
for (const [label, saved] of [
  ['null head', [null, 1, 2]],
  ['zero/false/empty heads', [0, false, '', 1, 2]],
  ['unknown IDs and objects', [99, {}, 1, 2]],
  ['inherited property names', ['constructor', '__proto__', 1, 2]],
  ['numeric-string ID and duplicates', ['1', 1, 2, 2]],
  ['valid uncorrupted FIFO', [1, 2]]
]) {
  test('radio queue preserves valid lines across tabs and reload: ' + label, () => {
    const store = new Map([['globerun_tourstory_v1', JSON.stringify(saved)]]);
    const a = radioFixture(setup(store)), b = radioFixture(setup(store));
    const first = a.run('TourStory.LINES[1][1]'), second = a.run('TourStory.LINES[2][1]');
    a.run('TourStory.onGlobe(); flushRadio()');
    b.run('TourStory.onFlight(); flushRadio()');
    assert.deepEqual([...a.app.lines], [first]);
    assert.deepEqual([...b.app.lines], [second]);
    const reopened = radioFixture(setup(store));
    reopened.run('TourStory.playNext(); flushRadio()');
    assert.deepEqual([...reopened.app.lines], []);
    assert.equal(reopened.run('TourStory._next()'), 0);
  });
}

test('malformed persisted radio JSON after a successful read does not replay stale cached lines', () => {
  const store = new Map(), a = radioFixture(setup(store)), b = radioFixture(setup(store));
  a.run('TourStory.onShard(1); TourStory._next()');
  b.run('TourStory.onGlobe(); flushRadio()');
  assert.equal(b.app.lines.length, 1);
  store.set('globerun_tourstory_v1', '[broken');
  a.run('TourStory.onGlobe(); flushRadio()');
  assert.equal(a.app.lines.length, 0);
  a.run('TourStory.onShard(2); TourStory.onGlobe(); flushRadio()');
  assert.deepEqual([...a.app.lines], [a.run('TourStory.LINES[2][1]')]);
});

test('a temporarily unreadable radio queue keeps its valid in-memory lines', () => {
  const d = radioFixture(setup());
  d.run(`
    TourStory.onShard(1);
    const originalGet = localStorage.getItem;
    localStorage.getItem = k => {
      if (k === TourStory.KEY) throw new Error('storage unavailable');
      return originalGet(k);
    };
    TourStory.onGlobe(); flushRadio();
    localStorage.getItem = originalGet;
  `);
  assert.deepEqual([...d.app.lines], [d.run('TourStory.LINES[1][1]')]);
  assert.equal(d.run('TourStory._next()'), 0);
});


test('return-to-globe timer from previous tour does not schedule a new-tour radio delivery', () => {
  const d = radioFixture(setup());
  d.run(`
    FinalDuel.cleanup = CityEvents.reset = StageFlow.abort = TrainingRun.abort = TimeUpFX.cancel =
      ItemRoulette.reset = MountPick.cancel = BonusRunner.abort = WaterSplashFX.clear =
      WaterAlert.reset = AutoAdvance.cancel = HQVoice.stop = renderCityChips =
      syncRandomTourLockUI = refreshLobbyBestLabel = silent;
    globeGroup = {}; cityWorldGroup = {}; playerRoot = {}; skyMesh = {}; scene = {};
    app.activeCity = GLOBE_CITIES[0];
    TourStory.onShard(5);
    returnToEarthGlobe();
    resetProgressForNewGame(123); TourStory.onShard(1);
    flushRadio(); flushRadio();
  `);
  assert.equal(d.app.lines.length, 0);
  d.run('TourStory._next()');
  assert.deepEqual(pendingRadio(d), [1]);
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

test('normal Android pause and resume preserve the current run', () => {
  const {app,back,get} = setup();
  app.mode = 'driving';
  back();
  assert.ok(app.paused && !get('optionsModal').classList.contains('hidden'));
  back();
  assert.equal(app.mode,'driving');
  assert.ok(!app.paused && get('optionsModal').classList.contains('hidden'));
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


for (const input of ['esc', 'back']) {
  test(input + ' closes the passport without arming quit', () => {
    const d = setup();
    d.run('Passport.render = Trophies.checkState = () => {}; Passport.open()');
    d[input]();
    assert.ok(d.get('passportModal').classList.contains('hidden'));
    assert.ok(d.app._backAt == null);
  });
}

test('a storage event stops a second tab from replaying a scene already watched this tour', () => {
  const local = new Map(), a = setup(local), b = setup(local);
  assert.equal(b.run("Story.seen('rings')"), false);
  a.run("Story._mark('rings')");
  const key = a.run('Story.KEY');
  b.window.fire('storage', {key, newValue:local.get(key)});
  b.run("Story.play = () => { app.replayed = true; }; Story.playOnce('rings', () => { app.continued = true; })");
  assert.equal(b.app.continued, true);
  assert.ok(!b.app.replayed);
});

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
for (const [label, city, mount, mode] of pacePatterns) {
  for (const reverse of [false, true]) {
    test('two tabs preserve both PB curves for ' + label + (reverse ? ' (reverse completion)' : ''), () => {
      const store = new Map(), a = setup(store), b = setup(store);
      const ka = paceRun(a, 0, 'car', 'normal'), kb = paceRun(b, city, mount, mode);
      assert.notEqual(ka, kb);
      b.run('PaceBook.curve = [1000, 500, 200]');
      for (const tab of reverse ? [b, a] : [a, b]) tab.run('PaceBook.onWin(true)');
      const reopened = setup(store);
      paceRun(reopened, 0, 'car', 'normal');
      assert.deepEqual(JSON.parse(reopened.run('JSON.stringify(PaceBook.ref)')), [1000, 800, 600, 0]);
      paceRun(reopened, city, mount, mode);
      assert.deepEqual(JSON.parse(reopened.run('JSON.stringify(PaceBook.ref)')), [1000, 500, 200, 0]);
    });
  }
}

test('a new chase uses a PB curve saved by another tab after this tab first read the book', () => {
  const store = new Map(), a = setup(store), b = setup(store);
  paceRun(a, 0, 'car', 'normal'); paceRun(b, 0, 'car', 'normal');
  assert.equal(b.run('PaceBook.ref'), null);
  a.run('PaceBook.onWin(true)');
  b.run('PaceBook.stop(); PaceBook.start()');
  assert.deepEqual(JSON.parse(b.run('JSON.stringify(PaceBook.ref)')), [1000, 800, 600, 0]);
});

test('New Game keeps PB curves, including curves added by another tab during the previous tour', () => {
  const store = new Map(), a = setup(store), b = setup(store);
  paceRun(a, 0, 'car', 'normal'); paceRun(b, 1, 'bike', 'hard');
  a.run('PaceBook.onWin(true)');
  b.run('resetProgressForNewGame(123); PaceBook.start(); PaceBook.curve = [1000, 400, 100]; PaceBook.onWin(true)');
  const reopened = setup(store);
  paceRun(reopened, 0, 'car', 'normal');
  assert.deepEqual(JSON.parse(reopened.run('JSON.stringify(PaceBook.ref)')), [1000, 800, 600, 0]);
  paceRun(reopened, 1, 'bike', 'hard');
  assert.deepEqual(JSON.parse(reopened.run('JSON.stringify(PaceBook.ref)')), [1000, 400, 100, 0]);
});

// These local metadata caches are optional. A valid JSON value of the wrong
// type must not throw in the active chase or silently lose the next write.
for (const [label, raw] of [
  ['null','null'], ['number','17'], ['boolean','true'], ['string','"old"'], ['array','[]'], ['invalid JSON','{'],
]) {
  test('local metadata recovery: hint map from ' + label, () => {
    const store = new Map([['globerun_hints',raw]]), d = setup(store);
    d.run('app.mode="driving"; app.phase="chase"; app.superDashTimer=0; app.boostGauge=12; HQVoice.say=silent; world.boss={x:app.px,z:app.pz}; FirstRun.hints(); PhysicsArena.activateDashSurge()');
    const hints = JSON.parse(store.get('globerun_hints'));
    assert.equal(hints.ram,1);
    assert.equal(hints.lowgauge,1);
    assert.ok(!Array.isArray(hints));
    const reopened=setup(store);
    assert.ok(reopened.run("FirstRun._seen('ram') && FirstRun._seen('lowgauge')"));
    reopened.run("FirstRun.callout=()=>{app.hintCalls=(app.hintCalls||0)+1}; app.mode='driving'; FirstRun.dashTooLow()");
    assert.equal(reopened.app.hintCalls||0,0);
  });
  test('local metadata recovery: pace book from ' + label, () => {
    const store = new Map([['globerun_pace_v1',raw]]), d = setup(store);
    const key=paceRun(d,0,'car','normal');
    d.run('PaceBook.onWin(true)');
    const saved=JSON.parse(store.get('globerun_pace_v1'));
    assert.deepEqual(saved[key].hp,[1000,800,600,0]);
    assert.ok(!Array.isArray(saved));
    const reopened=setup(store);
    paceRun(reopened,0,'car','normal');
    assert.deepEqual(JSON.parse(reopened.run('JSON.stringify(PaceBook.ref)')),[1000,800,600,0]);
  });
}
test('local metadata recovery: malformed individual pace curves do not poison the HUD or valid siblings', () => {
  const store=new Map(), d=setup(store);
  const bad=paceRun(d,0,'car','normal'), good=paceRun(d,1,'bike','hard');
  const raw = {[bad]:{hp:[1000,'bad',0],at:2},[good]:{hp:[1000,800,0],at:3}, broken:null};
  store.set('globerun_pace_v1',JSON.stringify(raw));
  paceRun(d,0,'car','normal');
  assert.equal(d.run('PaceBook.ref'),null);
  d.run('PaceBook.onWin(true)');
  const saved=JSON.parse(store.get('globerun_pace_v1'));
  assert.deepEqual(saved[good],raw[good]);
  assert.deepEqual(saved[bad].hp,[1000,800,600,0]);
  assert.equal(saved.broken,undefined);
});
test('local metadata recovery: pruning a full pace book skips malformed entries', () => {
  const store=new Map(), d=setup(store);
  const key=paceRun(d,0,'car','normal');
  const raw=Object.fromEntries(Array.from({length:141},(_,i)=>['legacy-'+i,{hp:[1000,500,0],at:i}]));
  raw.bad=null;
  store.set('globerun_pace_v1',JSON.stringify(raw));
  d.run('PaceBook.onWin(true)');
  const saved=JSON.parse(store.get('globerun_pace_v1'));
  assert.equal(Object.keys(saved).length,140);
  assert.deepEqual(saved[key].hp,[1000,800,600,0]);
  assert.equal(saved.bad,undefined);
});
test('local metadata recovery: a corrupt reload preserves a previously loaded valid pace book', () => {
  const store=new Map(), d=setup(store);
  const a=paceRun(d,0,'car','normal');
  d.run('PaceBook.onWin(true)');
  const b=paceRun(d,1,'bike','hard');
  store.set('globerun_pace_v1','[]');
  d.run('PaceBook.onWin(true)');
  const saved=JSON.parse(store.get('globerun_pace_v1'));
  assert.deepEqual(saved[a].hp,[1000,800,600,0]);
  assert.deepEqual(saved[b].hp,[1000,800,600,0]);
});
test('local metadata recovery: an invalid hint flag cannot suppress a future hint or discard a valid one', () => {
  const store=new Map([['globerun_hints','{"ram":1,"lowgauge":"bad"}']]), d=setup(store);
  d.run('app.mode="driving"; FirstRun.callout=()=>{app.hintCalls=(app.hintCalls||0)+1}; FirstRun.dashTooLow()');
  assert.equal(d.app.hintCalls,1);
  assert.deepEqual(JSON.parse(store.get('globerun_hints')),{ram:1,lowgauge:1});
});
test('local metadata recovery: starting over forgets cached hint flags without requiring reload', () => {
  const store=new Map([['globerun_hints','{"ram":1,"lowgauge":1}']]), d=setup(store);
  assert.ok(d.run("FirstRun._seen('ram')"));
  d.run('FirstGuide.again()');
  assert.equal(d.run("FirstRun._seen('ram')"),false);
  d.run('app.mode="driving"; FirstRun.dashTooLow()');
  assert.deepEqual(JSON.parse(store.get('globerun_hints')),{lowgauge:1});
});
test('local metadata recovery: a bad individual replacement preserves the cached valid pace entry', () => {
  const store=new Map(), d=setup(store);
  const a=paceRun(d,0,'car','normal');
  d.run('PaceBook.onWin(true)');
  const b=paceRun(d,1,'bike','hard');
  store.set('globerun_pace_v1',JSON.stringify({[a]:{hp:[1000,null,0],at:4}}));
  d.run('PaceBook.onWin(true)');
  const saved=JSON.parse(store.get('globerun_pace_v1'));
  assert.deepEqual(saved[a].hp,[1000,800,600,0]);
  assert.deepEqual(saved[b].hp,[1000,800,600,0]);
});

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

for (const mode of ['diving', 'respawning', 'gpIntro', 'duelStandoff']) {
  test('a key pressed during ' + mode + ' is still held when driving resumes', () => {
    const d = setup();
    d.app.mode = mode;
    d.window.fire('keydown',{code:'ArrowUp',key:'ArrowUp'});
    d.app.mode = 'driving';
    d.window.fire('keydown',{code:'ArrowUp',key:'ArrowUp',repeat:true});
    assert.equal(d.app.keys.up,true);
    d.window.fire('keyup',{code:'ArrowUp',key:'ArrowUp'});
    assert.equal(d.app.keys.up,false);
  });
}

for (const previous of ['easy', 'hard']) {
  test('hard trophy at the final respects another tab’s win on ' + previous, () => {
    const local = new Map(), a = setup(local), b = setup(local);
    b.run("GameMode.set('hard'); GameMode.noteWin()");
    a.run("GameMode.set('" + previous + "'); GameMode.noteWin()");
    b.run(`
      app.activeCity = FINAL_CITY;
      Trophies._quiet = true;
      GameMode.noteWin();
      Trophies.onWin({stars:1, timeLeft:10});
      GameMode.onTourCleared();
    `);
    assert.equal(!!b.run("Trophies.has('hard')"), previous === 'hard');
    assert.equal(b.run('GameMode.lastClear'), previous);
  });
}

function openingLobby() {
  const d = setup();
  d.run(`
    app.mode = 'globe';
    app.activeCity = GLOBE_CITIES[0];
    app.starts = 0;
    launchDiveIntoCity = () => { app.starts++; };
    Chapter._build = FreezeCine._flakes = FreezeCine._sound = silent;
    Chapter.shell = {}; Chapter.cover = 0;
    Story.playOnce = (scene, next) => { Story._mark(scene); next(); };
    document.getElementById('globeLobbyUI').classList.remove('hidden');
  `);
  return d;
}

// Retry assistance is scoped to a tour. A cloud adoption runs in-place,
// whereas a new page has no old loss streak.
for (const [label, reset, clears] of [
  ['New Game','resetProgressForNewGame()',true],
  ['New Tour+','startNewTourPlus()',true],
  ['newer cloud tour','CloudSave._merge({newGameAt:200})',true],
  ['equal cloud tour','CloudSave._merge({newGameAt:100})',false],
  ['older cloud tour','CloudSave._merge({newGameAt:99})',false]
]) test(label+' keeps only the current tour retry assistance',()=>{
  const store=new Map([['globerun_newgame_at','100']]);
  const d=setup(store);
  d.run(`
    app.activeCity=GLOBE_CITIES[0]; app.mode='driving';
    GameMode.set('normal'); Parts.applyMount=silent;
    const normalCity=app.activeCity.id, finalCity=FINAL_CITY.id;
    RetryCushion.lost(normalCity); RetryCushion.lost(normalCity);
    RetryCushion.lost(finalCity); RetryCushion.lost(finalCity); RetryCushion.lost(finalCity);
    const before = {bossHpMult:RetryCushion.apply({bossHpMult:1,bossMoveCd:1,bossSpeedMult:1,weaponCdMult:1}).bossHpMult};
    app.activeCity=FINAL_CITY;
    const beforeEase=FinalDuel._ease();
    ${reset};
    // User starts again after reset: compare with a clean page in the same mode.
    GameMode.set('normal');
  `);
  const fresh=setup(store); fresh.run("GameMode.set('normal'); app.activeCity=FINAL_CITY");
  assert.ok(d.run('before.bossHpMult<1 && beforeEase>0'));
  assert.equal(d.run('RetryCushion.streak[normalCity]||0'),clears?0:2);
  assert.equal(d.run('RetryCushion.streak[finalCity]||0'),clears?0:3);
  if(clears) assert.equal(d.run('FinalDuel._hp(0)'),fresh.run('FinalDuel._hp(0)'));
  d.run('app.activeCity=GLOBE_CITIES[0]');
  assert.equal(d.run('RetryCushion.apply({bossHpMult:1,bossMoveCd:1,bossSpeedMult:1,weaponCdMult:1}).bossHpMult'),clears?1:d.run('before.bossHpMult'));
});

test('retry assistance restarts at one after adoption and survives duplicate or older cloud saves',()=>{
  const d=setup(new Map([['globerun_newgame_at','100']]));
  d.run(`
    app.mode='driving'; const id=GLOBE_CITIES[0].id, other=FINAL_CITY.id;
    RetryCushion.lost(id); RetryCushion.lost(id);
    CloudSave._merge({newGameAt:200});
    RetryCushion.lost(id); RetryCushion.lost(other);
    CloudSave._merge({newGameAt:200}); CloudSave._merge({newGameAt:100});
  `);
  assert.equal(d.run('RetryCushion.streak[id]'),1);
  assert.equal(d.run('RetryCushion.streak[other]'),1);
  d.run('RetryCushion.won(id)');
  assert.equal(d.run('RetryCushion.streak[id]||0'),0);
  assert.equal(d.run('RetryCushion.streak[other]'),1);
  d.run('CloudSave._merge({newGameAt:300})');
  assert.equal(d.run('RetryCushion.streak[other]||0'),0);
});

test('a cloud reset cancels an old difficulty choice before Enter can start the new tour', async () => {
  const d = openingLobby();
  await d.run('TrainingRun.launchFromLobby()');
  assert.ok(!d.get('modeModal').classList.contains('hidden'));
  d.window.fire('keydown', {code:'ArrowRight', key:'ArrowRight'});
  d.run("CloudSave._merge({newGameAt:123, mode:{id:'easy', picked:true}, story:{opening:1}})");
  d.window.fire('keydown', {code:'Enter', key:'Enter'});
  assert.equal(d.run('GameMode.state.id'), 'easy');
  assert.equal(d.app.starts, 0);
  assert.ok(d.get('modeModal').classList.contains('hidden'));
  assert.equal(d.run('GameMode._onPick'), null);
});

test('a same-tour sync leaves an active difficulty choice usable', async () => {
  const d = openingLobby();
  await d.run('TrainingRun.launchFromLobby()');
  d.window.fire('keydown', {code:'ArrowRight', key:'ArrowRight'});
  d.run('CloudSave._merge({newGameAt:currentTourId(), story:{opening:1}})');
  d.window.fire('keydown', {code:'Enter', key:'Enter'});
  assert.equal(d.run('GameMode.state.id'), 'hard');
  assert.equal(d.app.starts, 1);
});

test('Android Back cannot arm quit during the opening freeze', async () => {
  const d = openingLobby();
  await d.run("GameMode.set('normal'); TrainingRun.launchFromLobby()");
  assert.equal(d.run('FreezeCine.active'), true);
  d.back();
  assert.ok(d.app._backAt == null);
  d.back();
  assert.ok(d.app._backAt == null);
  d.run('FreezeCine.finish()');
  assert.equal(d.app.starts, 1);
});

test('cloud reset during the opening freeze returns to the lobby without starting a city', async () => {
  const d = openingLobby();
  await d.run("GameMode.set('normal'); TrainingRun.launchFromLobby()");
  assert.equal(d.run('FreezeCine.active'), true);
  d.run('CloudSave._merge({newGameAt:123})');
  assert.equal(d.run('FreezeCine.active'), false);
  assert.equal(d.run('FreezeCine.done'), null);
  d.run('FreezeCine.finish()');
  assert.equal(d.app.starts, 0);
  assert.ok(!d.get('globeLobbyUI').classList.contains('hidden'));
  assert.ok(d.get('freezeCineSkip').classList.contains('hidden'));
  await d.run('TrainingRun.launchFromLobby()');
  assert.ok(!d.get('modeModal').classList.contains('hidden'));
});

test('same-tour sync lets the opening freeze finish exactly once', async () => {
  const d = openingLobby();
  await d.run("GameMode.set('normal'); TrainingRun.launchFromLobby()");
  d.run('CloudSave._merge({newGameAt:currentTourId()}); FreezeCine.finish(); FreezeCine.finish()');
  assert.equal(d.app.starts, 1);
});

// First START of a brand-new player: no question; the first tour is guided while playing.
function newPlayerLobby(extra = '') {
  const d = openingLobby();
  d.run(`GameMode.set('normal'); ${extra}`);
  return d;
}

test('a brand-new player goes straight to the opening, and the first chase is armed with the mission card', async () => {
  const d = newPlayerLobby();
  assert.equal(d.run('FirstGuide.due()'), true);
  await d.run('TrainingRun.launchFromLobby()');
  assert.ok(d.get('modeModal').classList.contains('hidden'), 'nothing is asked');
  assert.equal(d.run('FreezeCine.active'), true);
  d.run('FreezeCine.finish()');
  assert.equal(d.app.starts, 1);
  assert.equal(d.run("localStorage.getItem('globerun_chase_brief_v1')"), 'due');
  assert.equal(d.run('FirstGuide.due()'), false, 'once');
});

for (const [label, extra] of [['trained', "localStorage.setItem('globerun_training_v1','1')"], ['has won a city', "app.clearedRegions[GLOBE_CITIES[0].id] = 1"]]) {
  test('a player who ' + label + ' gets no first-tour guide', async () => {
    const d = newPlayerLobby(extra);
    await d.run('TrainingRun.launchFromLobby()');
    assert.equal(d.run('FreezeCine.active'), true);
    assert.equal(d.run("localStorage.getItem('globerun_chase_brief_v1')"), null);
  });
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

test('the first free ride holds the monster until the controls lesson is over', () => {
  const d = coachRide();
  d.run('CoachTutorial.begin()');
  assert.equal(d.run('CoachTutorial.active'), true);
  assert.ok(!d.get('coachOverlay').classList.contains('hidden'));
  d.run('ride(30)');
  assert.equal(d.app.warned, 0, 'no monster while the lesson runs');
  assert.ok(d.run('CoachTutorial.step') > 0, 'a step that is not done moves on by itself');
  d.run('ride(90)');
  assert.equal(d.run('CoachTutorial.active'), false);
  assert.equal(d.app.warned, 1);
  assert.equal(d.run("localStorage.getItem('globerun_coach_v1')"), '1');
  assert.ok(d.get('coachOverlay').classList.contains('hidden'));
});

test('steering both ways passes the first step, and SKIP ends the lesson for good', () => {
  const d = coachRide();
  d.run("CoachTutorial.begin(); DrivingInput.keyDown('ArrowLeft'); ride(0.5); DrivingInput.keyUp('ArrowLeft'); DrivingInput.keyDown('ArrowRight'); ride(1); DrivingInput.keyUp('ArrowRight'); ride(1.5)");
  assert.equal(d.run('CoachTutorial.name()'), 'jump');
  d.run('CoachTutorial.skip(); ride(8)');
  assert.equal(d.run('CoachTutorial.active'), false);
  assert.equal(d.app.warned, 1);
  assert.equal(d.run("localStorage.getItem('globerun_coach_v1')"), '1');
});

test('a run boundary stops the lesson without marking it learned', () => {
  const d = coachRide();
  d.run('CoachTutorial.begin(); ride(2); TourScope.newRun()');
  assert.equal(d.run('CoachTutorial.active'), false);
  assert.equal(d.run("localStorage.getItem('globerun_coach_v1')"), null);
  assert.ok(d.get('coachOverlay').classList.contains('hidden'));
});

for (const [label, city] of [['the training ground', 'TUTORIAL_CITY'], ['the final', 'FINAL_CITY']]) {
  test('no lesson in ' + label, () => {
    const d = coachRide();
    d.run(`app.activeCity = ${city}; CoachTutorial.begin()`);
    assert.equal(d.run('CoachTutorial.active'), false);
  });
}

test('the lesson comes only once', () => {
  const d = coachRide(new Map([['globerun_coach_v1', '1']]));
  d.run('CoachTutorial.begin(); ride(11)');
  assert.equal(d.run('CoachTutorial.active'), false);
  assert.equal(d.app.warned, 1);
});

test('starting over from the pause menu guides the next tour again, even after training', async () => {
  const d = newPlayerLobby("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); localStorage.setItem('globerun_first_guide_v1','1')");
  assert.equal(d.run('FirstGuide.due()'), false);
  d.run('FirstGuide.again()');
  assert.equal(d.run('FirstGuide.due()'), true);
  assert.equal(d.run('CoachTutorial.shouldRun()'), true);
  await d.run('TrainingRun.launchFromLobby()');
  assert.ok(d.get('modeModal').classList.contains('hidden'));
  assert.equal(d.run("localStorage.getItem('globerun_chase_brief_v1')"), 'due');
  assert.equal(d.run('FirstGuide.due()'), false, 'once per start-over');
});

test('the pause menu start-over re-arms the guide', () => {
  const s = section("ng.addEventListener('click'", "{ const qb = document.getElementById('optQuitBtn')");
  assert.match(s, /resetProgressForNewGame\(\);\s*\/\/[^\n]*\n\s*if \(typeof FirstGuide !== 'undefined'\) FirstGuide\.again\(\);/);
});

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

test('the first START arms the mission card, and the countdown waits on it', () => {
  const d = briefCountdown();
  assert.equal(d.run('ChaseBrief.due()'), false, 'not armed until a first START');
  d.run('ChaseBrief.arm(); StageFlow.beginCountdown(); count(5)');
  assert.ok(!d.get('chaseBrief').classList.contains('hidden'));
  assert.equal(d.app.started, 0, 'no countdown while the card is up');
  assert.equal(d.run('StageFlow.holdsClock()'), true);
  d.window.fire('keydown', {code:'Enter', key:'Enter'});
  assert.ok(d.get('chaseBrief').classList.contains('hidden'));
  d.run('count(3)');
  assert.equal(d.app.started, 1);
  assert.equal(d.run('ChaseBrief.due()'), false, 'shown once');
});

test('a run boundary takes the mission card away without counting it as read', () => {
  const d = briefCountdown();
  d.run('ChaseBrief.arm(); StageFlow.beginCountdown(); TourScope.newRun(); StageFlow.abort()');
  assert.ok(d.get('chaseBrief').classList.contains('hidden'));
  assert.equal(d.run('ChaseBrief.open'), false);
  d.window.fire('keydown', {code:'Enter', key:'Enter'});
  assert.equal(d.app.started, 0, 'a stale card cannot start a countdown');
  assert.equal(d.run('ChaseBrief.due()'), true, 'the next first chase shows it');
  assert.equal(d.run('StageFlow.briefHold'), false);
});

for (const [label, city] of [['bonus stages', 'BONUS_CITY'], ['the final', 'FINAL_CITY'], ['the training ground', 'TUTORIAL_CITY']])
  test('no mission card in ' + label, () => {
    const d = briefCountdown();
    d.run(`ChaseBrief.arm(); app.activeCity = ${city}; StageFlow.beginCountdown(); count(3)`);
    assert.ok(d.get('chaseBrief').classList.contains('hidden'));
    assert.equal(d.app.started, 1);
  });

test('the first free ride with the lesson is longer, and the monster comes a few seconds after it', () => {
  const d = coachRide();
  d.run('StageFlow.beginCruise = silent; StageFlow.beginIntro()');
  assert.equal(d.run('CoachTutorial.active'), true);
  assert.equal(d.run('StageFlow.cruiseDur'), 24);
  d.run('CoachTutorial.skip(); StageFlow.t = 0; ride(20)');
  assert.equal(d.app.warned, 0, 'still the free ride');
  d.run('ride(5)');
  assert.equal(d.app.warned, 1);
});

test('starting over also re-arms the mission card and the chase tips', () => {
  const d = setup(new Map([['globerun_chase_brief_v1', '1'], ['globerun_hints', '{"ram":1}']]));
  d.run("app.activeCity = GLOBE_CITIES[0]; FirstGuide.again(); FirstGuide.begin()");
  assert.equal(d.run('ChaseBrief.due()'), true);
  assert.equal(d.run("localStorage.getItem('globerun_hints')"), null);
});

test('the first dash without enough gauge says what the ring around the button means, once', () => {
  const d = setup();
  d.run("app.mode = 'driving'; app.paused = false; app.superDashTimer = 0; app.boostGauge = 12; PhysicsArena.activateDashSurge()");
  assert.equal(d.run("FirstRun._seen('lowgauge')"), true);
  const sub = d.run("document.getElementById('firstRunCallout').querySelector('.frc-sub').textContent");
  assert.match(sub, /파란색|blue/);
  d.run("document.getElementById('firstRunCallout').querySelector('.frc-sub').textContent = ''; PhysicsArena.activateDashSurge()");
  assert.equal(d.run("document.getElementById('firstRunCallout').querySelector('.frc-sub').textContent"), '', 'only the first time');
});

test('the dash lesson and the controls card tell the ring rule', () => {
  const d = setup();
  d.run("CoachTutorial.active = true; CoachTutorial.step = CoachTutorial.STEPS.indexOf('dash')");
  assert.match(d.run('CoachTutorial.text().msg'), /파란색|BLUE/);
  assert.ok(d.run("ControlsHelp.rows().some(r => /파란색|blue/.test(r.text))"));
});

test('the roll is taught one side at a time, and the other side does not count', () => {
  const d = coachRide();
  d.run("CoachTutorial.begin(); CoachTutorial._enter(CoachTutorial.STEPS.indexOf('dodgeL'))");
  assert.equal(d.run("CoachTutorial.matches('dodge', 'right')"), false);
  assert.equal(d.run("CoachTutorial.matches('dodge', 'left')"), true);
  assert.equal(d.run("document.getElementById('tpSideArrow').className"), 'on left');
  assert.equal(d.get('mLeftBtn').classList.contains('coach-pulse'), true);
  assert.equal(d.get('mRightBtn').classList.contains('coach-pulse'), false);
  d.run("CoachTutorial._ok(); ride(1.5)");
  assert.equal(d.run('CoachTutorial.name()'), 'dodgeR');
  assert.equal(d.run("CoachTutorial.matches('dodge', 'left')"), false);
  assert.equal(d.run("CoachTutorial.matches('dodge', 'right')"), true);
  assert.equal(d.run("document.getElementById('tpSideArrow').className"), 'on right');
});

test('the training ground drills the left roll and then the right roll', () => {
  const d = setup();
  d.run(`HQVoice.say = silent; TrainingRun._render = silent; TrainingRun._ok = function () { this.okT = 1.5; app.okCount = (app.okCount || 0) + 1; };
    TrainingRun.active = true; TrainingRun.okT = 0; TrainingRun.STEPS = TrainingRun.ALL_STEPS.filter(k => k !== 'gas');
    TrainingRun.step = TrainingRun.STEPS.indexOf('dodgeL'); app.okCount = 0`);
  d.run("TrainingRun.notify('dodge', 'right')");
  assert.equal(d.app.okCount, 0, 'the right roll does not pass the left drill');
  d.run("TrainingRun.notify('dodge', 'left')");
  assert.equal(d.app.okCount, 1);
  d.run("TrainingRun.okT = 0; TrainingRun.step = TrainingRun.STEPS.indexOf('dodgeR'); TrainingRun.notify('dodge', 'left')");
  assert.equal(d.app.okCount, 1, 'the left roll does not pass the right drill');
  d.run("TrainingRun.notify('dodge', 'right')");
  assert.equal(d.app.okCount, 2);
  assert.equal(d.run("TrainingRun.STEPS.slice(-2).join(',')"), 'dodgeL,dodgeR');
});

test('the controls card opens inside the pause menu, and Back returns to the menu first', () => {
  const d = setup();
  d.run("app.mode = 'driving'; app.paused = false");
  d.back();
  assert.ok(!d.get('optionsModal').classList.contains('hidden'));
  d.run('ControlsHelp.show(true)');   // the 🎮 button
  assert.ok(d.get('optionsPanel').classList.contains('show-controls'));
  assert.ok(d.run('ControlsHelp.rows().length') >= 7);
  d.back();
  assert.ok(!d.get('optionsPanel').classList.contains('show-controls'));
  assert.ok(!d.get('optionsModal').classList.contains('hidden'));
  d.run('ControlsHelp.show(true)');
  d.back(); d.back();
  assert.ok(d.get('optionsModal').classList.contains('hidden'));
  assert.equal(d.app.paused, false);
  d.back();
  assert.ok(!d.get('optionsPanel').classList.contains('show-controls'), 'the menu always opens on its options');
});

for (const [code, key] of [['Enter', 'Enter'], ['Space', ' ']]) {
  test('holding ' + code + ' cannot confirm a newly opened difficulty picker', async () => {
    const d = openingLobby();
    await d.run('TrainingRun.launchFromLobby()');
    let prevented = false;
    d.window.fire('keydown', {code, key, repeat:true, preventDefault() { prevented = true; }});
    assert.equal(d.run('GameMode.state.picked'), false);
    assert.ok(prevented);
    assert.ok(!d.get('modeModal').classList.contains('hidden'));
    d.window.fire('keydown', {code, key, repeat:false});
    assert.equal(d.run('GameMode.state.picked'), true);
    assert.equal(d.run('FreezeCine.active'), true);
  });
}

for (const final of [false,true]) {
  test('winning a replay after the other tab won does not start a duplicate first-clear flow, final = ' + final, () => {
    const local = new Map(), a = setup(local), b = setup(local);
    a.run(final
      ? 'GLOBE_CITIES.forEach(c => app.clearedRegions[c.id]=true); app.clearedRegions[FINAL_CITY.id]=true; SpecialStages.state.finalBeaten=true; SpecialStages.save(); savePbRecords()'
      : 'app.clearedRegions[GLOBE_CITIES[0].id]=true; app.cityStars[GLOBE_CITIES[0].id]=3; savePbRecords()');
    b.run(`
      app.activeCity = ${final ? 'FINAL_CITY' : 'GLOBE_CITIES[0]'};
      app.mode = 'driving'; app.runTour = currentTourId();
      app.timeLeft = 9; app.elapsedSec = 21; app.hearts = app.maxHearts = 3;
      app.damageTaken = 0; app.speed = 10;
      Trophies._quiet = true; WinClips.start = silent;
      syncWorldTourProgressUI = renderCityChips = refreshLobbyBestLabel = silent;
      TourStory.onShard = () => { app.newShard = true; };
      onBossBustedVictory();
    `);
    assert.equal(b.app.pendingWinPoster.replay, true);
    assert.equal(b.app.pendingWinPoster.first, false);
    assert.ok(!b.app.newShard);
    assert.ok(!b.app.finalJustWon);
  });
}

test('an old story continuation cannot run after a second tab starts a new tour', () => {
  const local = new Map(), a = setup(local), b = setup(local);
  b.run("app.mode='globe'; Story.active=true; Story.scene='opening'; Story.done=()=>{app.oldStoryStarted=true;}");
  a.run('resetProgressForNewGame()');
  b.run('Story.end()');
  assert.equal(b.run('Story.active'), false);
  assert.ok(!b.app.oldStoryStarted);
  assert.equal(b.run('Story.done'), null);
});

function bindLocalTourStorage(d) {
  const start = "window.addEventListener('storage', (e) => {\n        if (e.key === 'globerun_newgame_at'";
  // Older versions have no listener for tour progress; the normal storage
  // event still goes to any handlers that are actually present.
  if (script.includes(start)) d.run(section(start, 'TitleIntro.begin();'));
}

// Execute the exact browser storage handler with the event adapter. Keep a
// driving tab on its race, while a lobby reflects another tab's conquest.
for (const mode of ['globe','driving']) {
  test('storage updates refresh a resting lobby without redirecting a race in ' + mode, () => {
    const local = new Map(), a = setup(local), b = setup(local);
    b.run(`
      app.activeCity = GLOBE_CITIES[0]; app.mode = "${mode}";
      focusGlobeOnCity = city => { app.activeCity = city; };
      syncWorldTourProgressUI = renderCityChips = refreshLobbyBestLabel = silent;
    `);
    bindLocalTourStorage(b);
    a.run('GLOBE_CITIES.slice(0,11).forEach(c => app.clearedRegions[c.id]=true); savePbRecords()');
    b.window.fire('storage',{key:'globerun_cleared_v7'});
    assert.equal(b.run('app.activeCity.id'), b.run(mode === 'globe' ? 'BONUS_CITY.id' : 'GLOBE_CITIES[0].id'));
    assert.equal(b.app.mode, mode);
  });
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

test('opening a garage in a second tab shows the newly earned stars and fitted upgrades', () => {
  const local = new Map(), a = garageLobby(local), b = garageLobby(local);
  a.run('app.cityStars = {seoul:3}; savePbRecords(); Parts.buy("slot","engine")');
  b.run('StarShop.open()');
  assert.ok(!b.get('shopModal').classList.contains('hidden'));
  assert.equal(b.get('shopBalance').textContent, '1');
  assert.equal(b.run('Parts.lv("engine")'), 1);
});

for (const mode of ['globe', 'driving']) {
  test('part storage events refresh the garage only outside a run (' + mode + ')', () => {
    const local = new Map(), a = garageLobby(local), b = garageLobby(local, mode);
    for (const tab of [a,b]) tab.run('app.cityStars = {seoul:3}; savePbRecords()');
    if (mode === 'globe') b.run('StarShop.open()');
    a.run('Parts.buy("slot","ram")');
    b.window.fire('storage', {key:b.run('Parts.KEY')});
    assert.equal(b.run('Parts.lv("ram")'), mode === 'globe' ? 1 : 0);
    if (mode === 'globe') assert.equal(b.get('shopBalance').textContent, '1');
  });
}

test('a stale rendered buy button does not spend at a changed level before storage events arrive', () => {
  const local = new Map(), a = garageLobby(local), b = garageLobby(local);
  for (const tab of [a,b]) tab.run('app.cityStars = {seoul:3, tokyo:3}; savePbRecords()');
  // The DOM adapter supplies the same dataset as the generated buy buttons.
  b.run(`
    const quote = {dataset:{kind:'slot', id:'body', level:'0'}};
    document.querySelectorAll = selector => selector === '#shopModal .si-buy' ? [quote] : [];
    StarShop.open();
    const oldBuy = quote.onclick;
  `);
  a.run('Parts.buy("slot","body")');
  b.run('oldBuy()');
  assert.equal(b.run('Parts.lv("body")'), 1);
  assert.equal(b.get('shopBalance').textContent, '4');
  assert.equal(b.get('shopFitFlash').textContent, undefined);
  assert.match(b.get('shopSlots').innerHTML, /data-id="body" data-level="1"/);
});

test('local new-tour storage notification closes the old story before its pending continuation', () => {
  const local = new Map(), a = setup(local), b = setup(local);
  b.run("app.mode='globe'; Story.active=true; Story.scene='opening'; Story.done=()=>{app.oldStoryStarted=true;}");
  bindLocalTourStorage(b);
  a.run('resetProgressForNewGame()');
  b.window.fire('storage',{key:'globerun_newgame_at'});
  assert.equal(b.run('Story.active'), false);
  assert.ok(!b.app.oldStoryStarted);
  assert.equal(b.run('Story.done'), null);
});

for (const source of ['award', 'cloud merge']) {
  test('a later ' + source + ' in another tab preserves locally earned trophies', () => {
    const store = new Map(), a = setup(store), b = setup(store);
    for (const tab of [a, b]) tab.run('Trophies._quiet = true; Trophies.load()');
    a.run('Trophies.onCombo(5)');
    const stamp = a.run('Trophies.got.combo5');
    assert.ok(stamp);
    if (source === 'award') b.run("Trophies.award('clutch')");
    else b.run('CloudSave._merge({trophies:{clutch:123}})');
    const reopened = setup(store);
    assert.ok(reopened.run("Trophies.has('clutch')"));
    assert.equal(reopened.run('Trophies.got.combo5'), stamp);
    assert.equal(b.run('Trophies.got.combo5'), stamp);
  });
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

for (const event of ['cleanup', 'skip', 'timeout']) {
  test('cloud reset during Grand Prix intro never credits the new tour on ' + event, () => {
    const d = grandPrixIntro();
    d.run('CloudSave._merge({newGameAt:123, story:{opening:1}})');
    // A tap or frame can precede the deferred stale-run cleanup.
    if (event === 'skip') d.window.fire('pointerdown');
    if (event === 'timeout') d.run('GrandPrix.updateFlyby(0.02)');
    d.run('abandonStaleRun()');
    assert.equal(d.app.mode, 'globe');
    assert.equal(d.run('GrandPrix._fly'), null);
    assert.equal(d.run("Story.seen('grandprix')"), false);
    assert.equal(d.run("Story.seen('opening')"), true);
    assert.equal(d.app.banners, 0);
  });
}

for (const event of ['skip', 'timeout']) {
  test('same-tour Grand Prix intro records one completion on ' + event, () => {
    const d = grandPrixIntro();
    d.run('CloudSave._merge({newGameAt:currentTourId()})');
    if (event === 'skip') d.window.fire('pointerdown');
    else d.run('GrandPrix.updateFlyby(0.02)');
    d.window.fire('pointerdown');
    assert.equal(d.app.mode, 'driving');
    assert.equal(d.run("Story.seen('grandprix')"), true);
    assert.equal(d.app.banners, 1);
  });
}

for (const operation of ['upload','read','award']) {
  test('permanent trophy earned in another tab stays visible and cannot be lost by ' + operation, () => {
    const store = new Map(), a = setup(store), b = setup(store);
    for (const tab of [a,b]) tab.run('Trophies._quiet = true; Trophies.load()');
    a.run("Trophies.award('clutch')");
    const stamp = a.run("Trophies.got.clutch");
    if (operation === 'upload') {
      b.run('CloudSave.fb = { fsM:{ serverTimestamp:() => 0 } }');
      assert.equal(b.run('CloudSave._payload().trophies.clutch'), stamp);
    } else if (operation === 'read') {
      assert.equal(b.run("Trophies.has('clutch')"), true);
      assert.equal(b.run('Trophies.count()'), 1);
    } else {
      assert.equal(b.run("Trophies.award('clutch')"), false);
      assert.equal(setup(store).run('Trophies.load(); Trophies.got.clutch'), stamp);
    }
  });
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
for (const [mode, controller, overlay] of [
  ['endingTour', 'EndingTour', 'endingTour'],
  ['endingRecap', 'JourneyRecap', 'journeyRecap']
]) {
  for (const source of ['cloud', 'tab']) {
    test(source + ' reset immediately cancels ' + mode + ' without running its continuation', () => {
      const d = endingFlowFixture();
      d.run(controller + '.play(resumeEnding)');
      assert.equal(d.app.mode, mode);
      assert.ok(!d.get(overlay).classList.contains('hidden'));
      d.run('endFlowReset("' + source + '"); flushRadio(); flushRadio()');
      assert.equal(d.app.mode, 'globe');
      assert.ok(d.get(overlay).classList.contains('hidden'));
      assert.equal(d.app.continues, 0);
      assert.equal(d.app.returns, 1);
    });
  }
  test('same-tour sync does not dismiss ' + mode, () => {
    const d = endingFlowFixture();
    d.run(controller + '.play(resumeEnding); abandonStaleRun()');
    assert.equal(d.app.mode, mode);
    assert.ok(!d.get(overlay).classList.contains('hidden'));
  });
}

test('an earlier ending fade cannot hide a restarted ending or call its old continuation', () => {
  const d = endingFlowFixture();
  d.run('EndingTour.play(resumeEnding); EndingTour.finish(); EndingTour.play(resumeEnding); flushRadio()');
  assert.equal(d.app.mode, 'endingTour');
  assert.ok(!d.get('endingTour').classList.contains('hidden'));
  assert.equal(d.app.continues, 0);
});

test('old clip lookup cannot start a city build after another ending begins at the same index', async () => {
  const d = endingFlowFixture();
  d.run(`
    app.builds = 0;
    WinClips.get = () => new Promise(resolve => { app.readyClip = resolve; });
    buildCityOpenWorld = () => { app.builds++; return new Promise(() => {}); };
    FinalDuel.cleanup = CityEvents.reset = StageFlow.abort = BonusRunner.abort =
      syncLiveCityWeatherAndTime = pickMount = silent;
    EndingTour.play(resumeEnding); flushRadio();
  `);
  // Let every pending continuation run (each await of the flow is a few microtasks).
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  await settle();
  const old = d.app.readyClip;
  assert.equal(typeof old, 'function');
  d.run('EndingTour.finish(); EndingTour.play(resumeEnding)');
  old(null);
  await settle();
  assert.equal(d.app.builds, 0);
});

test('a pending ending build loses permission to change the world after skip', async () => {
  const d = endingFlowFixture();
  d.run(`
    WinClips.get = async () => null;
    buildCityOpenWorld = (city, alive) => { app.buildAllowed = alive || (() => true); return new Promise(() => {}); };
    FinalDuel.cleanup = CityEvents.reset = StageFlow.abort = BonusRunner.abort =
      syncLiveCityWeatherAndTime = pickMount = silent;
    EndingTour.play(resumeEnding); flushRadio();
  `);
  for (let i=0; i<5; i++) await Promise.resolve();
  assert.equal(typeof d.app.buildAllowed, 'function');
  assert.equal(d.app.buildAllowed(), true);
  d.run('EndingTour.finish()');
  assert.equal(d.app.buildAllowed(), false);
});

test('skipping a playing ending clip releases its video and URL before the recap', () => {
  const d = endingFlowFixture();
  d.run(`
    globalThis.URL = {createObjectURL: () => 'blob:old', revokeObjectURL: () => {app.revoked = true;}};
    EndingTour.play(resumeEnding);
    const el = EndingTour._el(), video = el.querySelector('video');
    video.play = () => Promise.resolve(); video.pause = silent;
    video.removeAttribute = () => { video.src = ''; }; video.load = silent;
    EndingTour._playClip({blob:{}}, el, EndingTour.i);
    video.onplaying();
    flushRadio();
    EndingTour.finish();
  `);
  assert.equal(d.app.revoked, true);
  assert.equal(d.run('video.src'), '');
});

test('the ending tour runs each city\'s streets first, then its takedown clip under the same title', () => {
  const d = endingFlowFixture();
  d.run(`
    globalThis.URL = {createObjectURL: () => 'blob:clip', revokeObjectURL: silent};
    EndingTour.play(resumeEnding);
    var el = EndingTour._el(), video = el.querySelector('video');
    if (!video) { video = document.createElement('video'); el.insertBefore(video, el.firstChild); }
    video.play = () => Promise.resolve(); video.pause = silent; video.removeAttribute = () => { video.src = ''; }; video.load = silent;
    camera = {fov: 0, updateProjectionMatrix: silent, position: {set: silent}, lookAt: silent};
    // the city is built and the drive is on screen, with a clip of this city waiting
    EndingTour.active = true; EndingTour.i = 0; EndingTour.phase = 'shot'; EndingTour.path = null; EndingTour.t = 0;
    EndingTour.clip = {blob:{}};
    el.classList.remove('dark'); el.classList.add('shot');
    for (let k = 0; k < 6 && EndingTour.phase === 'shot'; k++) EndingTour.update(EndingTour.SHOT / 4);
  `);
  assert.equal(d.run('EndingTour.phase'), 'clipWait', 'the drive plays through first');
  assert.equal(d.run("el.classList.contains('dark')"), false, 'no black card between the drive and the clip');
  assert.equal(d.run("el.classList.contains('shot')"), true, 'the city tag stays up: no second title');
  assert.equal(d.run('EndingTour.update(0.016)'), true, 'the street keeps moving until the video starts');
  d.run('video.onplaying()');
  assert.equal(d.run('EndingTour.phase'), 'clip');
  assert.equal(d.run("video.classList.contains('on')"), true);
  assert.equal(d.run("el.classList.contains('dark')"), false);
  d.run('video.onended()');
  assert.equal(d.run('EndingTour.phase'), 'out', 'after the clip, black for the next city');
  assert.equal(d.run("el.classList.contains('dark')"), true);
  // no clip: the drive ends on the black card for the next city
  d.run(`
    EndingTour.phase = 'shot'; EndingTour.t = 0; EndingTour.clip = null; el.classList.remove('dark'); el.classList.add('shot');
    for (let k = 0; k < 6 && EndingTour.phase === 'shot'; k++) EndingTour.update(EndingTour.SHOT / 4);
  `);
  assert.equal(d.run('EndingTour.phase'), 'out');
  assert.equal(d.run("el.classList.contains('dark')"), true);
  // the clip is never played before the city is built and driven
  assert.doesNotMatch(d.run('EndingTour._go.toString()'), /_playClip/);
});

test('the ending drive is a fast run with a different camera in each city', () => {
  const d = endingFlowFixture();
  assert.ok(d.run('EndingTour.VMAX') >= 30, 'about 110 km/h or more at the top of the run');
  d.run(`
    EndingTour.path = {pts:[{x:0,z:0},{x:0,z:600}], cum:[0,600], len:600}; EndingTour.s = 100;
    app.px = 0; app.pz = 100; app.heading = 0; app.py = 0;
    var cams = [0,1,2].map(i => { EndingTour.i = i; const c = EndingTour._camAt(0.5); return [Math.round(c.x), Math.round(c.z - app.pz)]; });
  `);
  const cams = d.run('cams');
  assert.equal(new Set(cams.map(String)).size, 3, 'three different shots: ' + JSON.stringify(cams));
});

test('the ending thaw melts all of the globe ice: the Antarctic first, then each city in the order won', () => {
  const d = endingFlowFixture();
  d.run(`
    const U = {uCover:{value:0},uTime:{value:0},uMelt:{value:0},uC:{value:Chapter._cities().map(()=>({w:-1}))},uFx:{value:0},uRing:{value:-1},uSweep:{value:-9},uB:{value:new Array(20).fill(-1)}};
    Chapter._build = silent; Chapter.shell = {material:{uniforms:U}, visible:false}; Chapter.melt = Chapter._cities().map(()=>0); Chapter.burst = Chapter._cities().map(()=>-1);
    ThawCine._motes = ThawCine._sound = silent;
    globeGroup = globeGroup || {visible:false}; skyMesh = skyMesh || {visible:true}; playerRoot = playerRoot || {visible:true}; cityWorldGroup = cityWorldGroup || {visible:true}; scene = scene || {};
    const cs = Chapter._cities(), fin = cs.findIndex(c=>c.isFinal);
    Journey.order = () => [GLOBE_CITIES[3], GLOBE_CITIES[0]];
    window.__qaSkipFlow = false;
    ThawCine.play(resumeEnding);
    var seen = [];
    for (let i = 0; i < 1000 && ThawCine.active; i++) {
      ThawCine.update(0.02); Chapter._thaw(i * 0.02, 0.02);
      if (i % 25 === 0) seen.push({t: ThawCine.t, cover: U.uCover.value, fin: U.uC.value[fin].w, c3: U.uC.value[3].w, c0: U.uC.value[0].w, c1: U.uC.value[1].w});
    }
  `);
  assert.equal(d.app.mode, 'endingThaw');
  const seen = d.run('seen');
  const at = (t) => seen.find((x) => x.t >= t);
  assert.ok(at(0.5).fin > 0, 'the Antarctic thaws first');
  assert.ok(at(1.0).c3 > at(1.0).c0, 'the first city won opens before the second');
  assert.ok(at(1.0).c0 >= at(1.0).c1, 'cities not yet won in this journey come last');
  const last = seen[seen.length - 1];
  assert.ok(last.c1 > 1.9 && last.fin > 1.9, 'every circle runs out until they meet');
  assert.ok(at(4.0).cover > 0.99 && last.cover < 0.05, 'the sheet itself fades only at the end');
  assert.equal(d.run('ThawCine.active'), false);
  assert.equal(d.app.continues, 1, 'then the ending goes on, once');
  assert.equal(d.run('Chapter.cover'), 0, 'and the healed globe has no ice');
  // a tap skips it; a cancel (run boundary) releases it without going on
  d.run('ThawCine.play(resumeEnding); document.getElementById("thawCine").dispatchEvent?.(new Event("pointerdown"))');
  d.run('ThawCine.active && ThawCine.finish()');
  assert.equal(d.app.continues, 2);
  d.run('ThawCine.play(resumeEnding); TourScope.newRun()');
  assert.equal(d.run('ThawCine.active'), false);
  assert.equal(d.app.continues, 2);
});

test('cancelled recap button cannot advance a new ending', () => {
  const d = endingFlowFixture();
  d.run('JourneyRecap.play(resumeEnding); endFlowReset("tab")');
  d.get('journeyRecap').querySelector('.jr-go').click();
  assert.equal(d.app.continues, 0);
});

// Execute the real world-construction prefix through the async map and model
// loads. Stop at the geometry-population boundary to avoid rendering a city.
for (const cancelled of ['before', 'during']) {
  test('ending world build cancelled ' + cancelled + ' loading never populates the shared world', async () => {
    let alive = cancelled === 'during', ready;
    const app = {starts:0}, banner = element();
    const ctx = vm.createContext({
      THREE: require(path.join(root, 'vendor/three.min.js')),
      Tex:{}, cityWorldGroup:new (require(path.join(root, 'vendor/three.min.js')).Group)(),
      app, world:{}, mapRotRad:0, InstanceMirror:{reset(){app.starts++;}},
      PhysicsArena:{resetCityPhysics(){}}, LiveAtmosphere:{resetCity(){}},
      disposeCityObjects(){}, getEffectiveCityAttractions:()=>[], getEffectiveBossSpec:()=>({}),
      buildDistantHorizonPanorama(){}, document:{getElementById:()=>banner},
      MonsterModelVault:{keepOnly(){}, ensureMany:async()=>{}},
      fetchRealOsmOpenWorld:()=>new Promise(resolve=>{ready=resolve;}),
      valid:()=>alive
    });
    vm.runInContext(section('const TourScope = {', '// A tab opened as a standby page') + '\nglobalThis.TourScope = TourScope; globalThis.Gate = Gate;', ctx);
    const fn = section('async function buildCityOpenWorld(', 'let rawNodes =');
    const result = vm.runInContext(fn + 'app.populated = true; }\n buildCityOpenWorld({id:"test"}, valid)', ctx);
    if (cancelled === 'during') {
      assert.equal(app.starts, 1);
      alive = false;
      ready(null);
    } else if (ready) ready(null);
    await result;
    assert.equal(app.starts, cancelled === 'before' ? 0 : 1);
    assert.ok(!app.populated);
  });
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
for(const kind of ['map','weather']) {
  for(const failure of ['headers timeout','body timeout','offline','bad JSON','HTTP error','success']) {
    test(kind+' request releases its deadline and handles '+failure,async()=>{
      const d=cityRequestFixture();
      const p=d.run(kind==='map'?'fetchRealOsmOpenWorld(0,0,"map-test")':'chooseWeather(GLOBE_CITIES[0])');
      if(failure==='headers timeout') {d.run('expire()');}
      else if(failure==='offline') {d.run('requests[0].fail()');}
      else {
        d.run('requests[0].headers('+String(failure!=='HTTP error')+')');
        await requestSettled();
        if(failure==='body timeout') {
          d.run('expire()');
          assert.equal(d.run('requests[0].signal.aborted'),true,'deadline must survive headers');
        } else if(failure==='bad JSON') d.run('requests[0].badBody()');
        else if(failure==='success') d.run('requests[0].body('+ (kind==='map'?'{elements:[{id:1}]}':'weatherBody(15,61,3600)') +')');
      }
      const result=await p;
      assert.equal(d.run('deadlines.size'),0);
      if(kind==='map') assert.equal(result?.[0]?.id||null,failure==='success'?1:null);
      else if(failure==='success') {
        assert.equal(d.app.weatherCode,61);assert.equal(d.app.liveTempC,15);
      } else assert.equal(d.get('liveWeatherDetailText').textContent,'🌤️19°');
    });
  }
}
for(const transition of ['another city','same city refreshed','final duel','escape','rings','grandprix','ending city','training without request']) {
  for(const late of ['success','offline']) test('late weather '+late+' cannot overwrite '+transition,async()=>{
    const d=cityRequestFixture();
    const old=d.run('chooseWeather(GLOBE_CITIES[0])');
    if(late==='success') {d.run('requests[0].headers()');await requestSettled();}
    const target={
      'another city':'GLOBE_CITIES[1]','same city refreshed':'GLOBE_CITIES[0]',
      'final duel':'FINAL_CITY','escape':'BONUS_CITY','rings':'RING_CITY','grandprix':'GP_CITY',
      'ending city':'({...GLOBE_CITIES[0],forceWeather:"clear"})','training without request':'TUTORIAL_CITY'
    }[transition];
    if(transition==='training without request') {
      d.run('app.activeCity=TUTORIAL_CITY; app.weatherIdx=0; app.timeIdx=3; app.weatherCode=null;');
    } else {
      const newer=d.run('chooseWeather('+target+')');
      if(d.run('requests.length')===2){
        d.run('requests[1].headers()');await requestSettled();d.run('requests[1].body(weatherBody(25,0,7200))');
      }
      await newer;
    }
    const state=()=>({
      city:d.app._liveWeatherCity,weatherIdx:d.app.weatherIdx,timeIdx:d.app.timeIdx,
      offset:d.app.liveUtcOffsetSec,code:d.app.weatherCode,temp:d.app.liveTempC,
      applied:d.app.appliedWeather,detail:d.get('liveWeatherDetailText').textContent,clock:d.get('liveLocalClockText').textContent
    });
    const expected=state();
    if(late==='success') d.run('requests[0].body(weatherBody(-2,71,-18000))');
    else d.run('requests[0].fail()');
    await old;
    assert.deepEqual(state(),expected);
  });
}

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

for(const mode of ['duelStandoff','respawning'])test('stage PB excludes non-played '+mode+' frames',()=>{
  const d=stageClockFixture();
  d.run(`
    stageFrame();stageFrame();
    app.mode='${mode}'; for(let i=0;i<80;i++)stageFrame();
    app.mode='driving';stageFrame();
  `);
  assert.ok(Math.abs(d.app.elapsedSec-.15)<1e-9,'only 3 active frames, not the intervening cinematic');
});
test('starting the chase inside a RAF cannot produce a negative elapsed clock',()=>{
  const d=stageClockFixture();
  // performance.now() inside the callback can be later than the RAF timestamp.
  d.run('stageFrame(50,true)');
  assert.ok(d.app.elapsedSec>=0,'elapsed time is never negative');
  d.run('stageFrame()');
  assert.ok(Math.abs(d.app.elapsedSec-.10)<1e-9,'the active GO frame and its successor count');
});
test('a frame timestamp earlier than the resume clock never reverses played time',()=>{
  const d=stageClockFixture();
  d.run('stageFrame();lastFrameMs=frameClock+5;stageFrame(1)');
  assert.ok(d.app.clockStep>=0);
  assert.ok(Math.abs(d.app.elapsedSec-.05)<1e-9);
});
test('stage PB still excludes pause frames and caps a background gap',()=>{
  const d=stageClockFixture();
  d.run('stageFrame();app.paused=true;stageFrame();app.paused=false;stageFrame(30000);stageFrame()');
  assert.ok(Math.abs(d.app.elapsedSec-.15)<1e-9);
});
test('stage PB applies coach slow motion to the same active frames as the mission clock',()=>{
  const d=stageClockFixture();
  d.run('CoachTutorial.active=true; CoachTutorial.step=2; CoachTutorial.t=2; stageFrame();stageFrame()');
  assert.ok(Math.abs(d.app.elapsedSec-.045)<1e-9);
});
test('the winning AI frame is included in the persisted stage record',()=>{
  const d=terminalFrame();
  d.run('updateRunawayBossAI=()=>onBossBustedVictory(); aiBoundary()');
  assert.equal(d.run('app.records[currentStageKey()]'),21.05);
});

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
for (const [name, transition, mode, won] of [
  ['wall-slam win', 'onBossBustedVictory()', 'finalTakedownCam', true],
  ['final duel attack KO', 'onHeartsZeroFinishRun()', 'timeUp', false],
  ['final duel last ram', 'FinalDuel.last={hit:true}; world.boss.hp=0; FinalDuel._lastUpdate(world.boss,.05)', 'finalTakedownCam', true],
  ['final duel armour break', 'FinalDuel.b=world.boss; FinalDuel.breakHit={ux:1,uz:0}; FinalDuel._clearHazards=FinalDuel._legRest=silent; FinalDuel._beginBreak()', 'duelStandoff', undefined]
]) {
  test('boss AI terminal frame preserves '+name+' even when the clock would expire', () => {
    const d=terminalFrame();
    d.run('updateRunawayBossAI=()=>{'+transition+'}; aiBoundary()');
    assert.equal(d.app.mode,mode);
    // The run clock counts this frame once (RunClock.advance, before the AI); the expired clock
    // must not turn the AI's outcome into a time-up.
    assert.equal(d.app.timeLeft,0);
    assert.notEqual(d.run('RunEnd.outcome'),'time');
    assert.ok(!(d.run('TimeUpFX.active') && d.run('TimeUpFX.kind')==='time'));
    if (won !== undefined) assert.equal(d.app.lastRunWon,won);
    assert.equal(d.run('Journey.load().losses[app.activeCity.id]||0'),0);
    if(won) assert.equal(d.run('Journey.load().mounts.car'),1);
    if(mode==='timeUp') assert.equal(d.run('TimeUpFX.kind'),'ko');
  });
}
test('ordinary boss AI frame still advances the active race clock', () => {
  const d=terminalFrame();
  d.run('app.timeLeft=5; updateRunawayBossAI=silent; aiBoundary()');
  assert.equal(d.app.timeLeft,4.95); assert.ok(d.app.clockReached);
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
for (const bonus of ['grandprix','escape']) {
  test('a '+bonus+' terminal collision does not advance bonus post-physics', () => {
    const d=terminalFrame();
    d.run(`
      let postSteps=0;
      GrandPrix.active=${bonus==='grandprix'};
      GrandPrix.afterPhysics=BonusEscape.afterPhysics=()=>{postSteps++;};
      ${bonus==='escape'?'BonusRunner.active=BonusEscape;':'BonusRunner.active=GrandPrix; GrandPrix.ceremonyDone=false; GrandPrix.ceremony=silent;'}
      PhysicsArena.stepPhysics=()=>{onHeartsZeroFinishRun();};
      landingBoundary();
    `);
    assert.equal(d.app.mode,bonus==='escape'?'timeUp':'gpPodium');
    assert.equal(d.run('postSteps'),0);
  });
}
test('training completion does not continue the driving frame behind its paused panel', () => {
  const d=terminalFrame();
  d.run(`
    CoachTutorial.update=LiveAtmosphere.update=StageFlow.update=BonusRunner.update=FinalBossDirector.update=ChaseCallouts.update=silent;
    TrainingRun._clearProps=TrainingRun._sideArrow=HQVoice.say=silent;
    TrainingRun.update=()=>TrainingRun.finish();
    controllerBoundary();
  `);
  assert.ok(d.app.paused); assert.ok(!d.app.controllerReached);
  assert.ok(!d.get('trainingDone').classList.contains('hidden'));
});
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
test('the final duel break stage uses its own clock and a stale win never reaches the old clock', () => {
  const d=terminalFrame();
  d.run(`
    localStorage.setItem('globerun_newgame_at','12345');
    returnToEarthGlobe=()=>{app.mode='globe';};
    updateRunawayBossAI=()=>onBossBustedVictory();
    aiBoundary();
  `);
  assert.equal(d.app.mode,'globe');
  assert.notEqual(d.run('RunEnd.outcome'),'time', 'the expired clock of the old tour never ends it as a time-up');
  assert.equal(d.run('Journey.load().mounts.car||0'),0);
});

// The real page/native lifecycle handlers must persist local play, even when
// no Firebase configuration or account is available.
for (const boundary of ['pagehide', 'visibilitychange', 'native background', 'globe', 'exit']) {
  test('guest journey activity survives ' + boundary + ' and reload', async () => {
    const local = new Map(), d = setup(local);
    d.run(`
      app.activeCity = GLOBE_CITIES[0]; app.mode = 'driving';
      app.runTour = currentTourId(); app.paused = false;
      Journey.tick(1); Journey.ram();
    `);
    await d.run('CloudSave.init()');
    if (boundary === 'pagehide') d.window.fire('pagehide');
    if (boundary === 'visibilitychange') d.run("document.hidden = true; document.visibilityState = 'hidden'; document.fire('visibilitychange')");
    if (boundary === 'native background') d.shell.fire('appStateChange', {isActive:false});
    if (boundary === 'globe') {
      d.run(`
        FinalDuel.cleanup = CityEvents.reset = StageFlow.abort = TrainingRun.abort = TimeUpFX.cancel =
          ItemRoulette.reset = MountPick.cancel = BonusRunner.abort = WaterSplashFX.clear =
          WaterAlert.reset = AutoAdvance.cancel = HQVoice.stop = renderCityChips =
          syncRandomTourLockUI = refreshLobbyBestLabel = silent;
        globeGroup = {}; cityWorldGroup = {}; playerRoot = {}; skyMesh = {}; scene = {};
        returnToEarthGlobe();
      `);
    }
    if (boundary === 'exit') await d.run('exitGame()');
    const reopened = setup(local);
    assert.equal(reopened.run('Journey.load().rams'), 1);
    assert.equal(reopened.run('Journey.load().sec'), 1);
    assert.equal(reopened.run('Journey.load().ride.car'), 1);
  });
}

// The recap must count only actual driving frames. The game does not call
// the HUD's Journey.tick during pause, flight, globe, or graphics loss.
for(const interruption of ['pause','flight','globe','respawn','graphics loss']) test('journey ride time excludes '+interruption+' and keeps the first resumed frame',async()=>{
  const local=new Map(),d=setup(local);
  d.run(`
    app.mode='driving'; app.runTour=currentTourId(); app.mountId='car';
    let roadClock=1000; performance.now=()=>roadClock;
    PaceBook.tick=silent;
    const roadFrame=()=>{
      const rawDt=.05;
      roadClock+=50;
      ${section('      PaceBook.tick();','      SeaRun.tick();')}
    };
    roadFrame(); roadFrame();
    app.mode='${{pause:'driving',flight:'flightTransit',globe:'globe',respawn:'respawning','graphics loss':'driving'}[interruption]}';
    app.paused=${interruption==='pause'};
    GfxTrouble.lost=${interruption==='graphics loss'};
    roadClock+=30000;
    // Resume with a different mount after a flight or globe visit.
    app.mode='driving'; app.paused=false; GfxTrouble.lost=false;
    app.mountId='${['globe','flight'].includes(interruption)?'bike':'car'}'; roadFrame();
    Journey.flushPending();
  `);
  const s=setup(local).run('Journey.load()');
  assert.ok(Math.abs(s.sec-.15)<1e-9,'only three fifty-ms driving frames');
  const changed=['globe','flight'].includes(interruption);
  assert.ok(Math.abs(s.ride.car-(changed ? .1 : .15))<1e-9);
  assert.ok(Math.abs((s.ride.bike||0)-(changed ? .05 : 0))<1e-9);
});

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
for(const [kind,city,extra] of [
  ['regular','GLOBE_CITIES[0]',''],
  ['drive','GLOBE_CITIES[0]','app.cityDriveNext=app.activeCity.id;'],
  ['rings','RING_CITY',''],['GP','GP_CITY',''],['escape','BONUS_CITY',''],
  ['final','FINAL_CITY',''],['training','TUTORIAL_CITY','']
]) {
  for(const reset of ['tab','cloud','same']) {
    test(`dive entry for ${kind} handles ${reset} tour before starting another controller`,()=>{
      const local=new Map(),a=setup(local),b=entryFixture(local);
      b.run(`app.activeCity=${city};${extra}`);
      if(reset==='tab')a.run('resetProgressForNewGame()');
      else b.run(`CloudSave._merge({newGameAt:${reset==='same'?'currentTourId()':'123'}})`);
      b.run('StageFlow.startCity()');
      assert.equal(b.app.entryCount,reset==='same'?1:0);
      if(reset!=='same')assert.equal(b.app.mode,'globe');
    });
  }
}
for(const reset of ['tab','cloud','same']) {
  test(`mount picker confirm after ${reset} sync only continues a current race once`,()=>{
    const local=new Map(),a=setup(local),b=entryFixture(local);
    b.run("app.mode='mountPick'; MountPick.active=true; MountPick.onDone=()=>app.entryCount++;");
    if(reset==='tab')a.run('resetProgressForNewGame()');
    else b.run(`CloudSave._merge({newGameAt:${reset==='same'?'currentTourId()':'123'}})`);
    b.run('MountPick.confirm(); MountPick.confirm()');
    assert.equal(b.app.entryCount,reset==='same'?1:0);
    if(reset!=='same')assert.equal(b.app.mode,'globe');
    assert.equal(b.run('MountPick.onDone'),null);
  });
}
test('mount confirmation sees upgrade and perk gained while choosing the next ride',()=>{
  const local=new Map(),a=setup(local),b=entryFixture(local);
  b.run("app.mode='mountPick'; MountPick.active=true; MountPick.onDone=()=>app.entryCount++;");
  a.run("Parts.state.body=2; Parts.save(); SpecialStages.grant('hearts',1);");
  b.run("MountPick.confirm()");
  assert.equal(b.run('Parts.lv("body")'),2);
  assert.equal(b.run('SpecialStages.perks().hearts'),1);
  assert.equal(b.app.entryCount,1);
  assert.equal(b.app.maxHearts,b.run('GameMode.hearts(MOUNTS[app.mountId].maxHearts+1+1+(app.affinityMatch?1:0),app.activeCity)'));
});
test('cancelled final story does not skip the final story of a new tour',()=>{
  const d=entryFixture();
  d.run(`
    app.activeCity=FINAL_CITY;
    Story.playOnce=(name)=>{app.entryCount++; Story.active=true; Story.scene=name;};
    StageFlow.startCity();
    CloudSave._merge({newGameAt:123});
    StageFlow.abort();
    app.runTour=currentTourId(); app.mode='diving';
    StageFlow.startCity();
  `);
  assert.equal(d.app.entryCount,2);
  assert.equal(d.run('Story.active'),true);
});

// One playing tab per device: the newest tab owns the save. Older tabs stop
// writing anything (local or cloud) and offer to reload as the owner.
function lockedTabs() {
  const local = new Map(), a = setup(local);
  a.run('TabLock.start()');
  const b = setup(local);
  b.run('TabLock.start()');
  return {local, a, b};
}

test('opening a second tab hands the save to it and stops the first', () => {
  const {a, b} = lockedTabs();
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  assert.equal(a.run('TabLock.inactive'), true);
  assert.equal(b.run('TabLock.inactive'), false);
  assert.ok(a.get('tabLockNotice'), 'the old tab shows the notice');
  assert.equal(b.get('tabLockNotice'), null);
});

test('a tab that missed the storage event still cannot write game data', () => {
  const {local, a, b} = lockedTabs();
  b.run("localStorage.setItem('globerun_stars_v1', JSON.stringify({seoul: 3}))");
  // No storage event reached tab A (frozen tab, missed event): its own write is the check.
  a.run("localStorage.setItem('globerun_stars_v1', JSON.stringify({seoul: 1, tokyo: 2}))");
  a.run("localStorage.removeItem('globerun_stars_v1')");
  assert.equal(local.get('globerun_stars_v1'), JSON.stringify({seoul: 3}));
  assert.equal(a.run('TabLock.inactive'), true);
  // Keys that are not game data are not gated.
  a.run("localStorage.setItem('other_site_key', '1')");
  assert.equal(local.get('other_site_key'), '1');
});

for (const write of [
  ['journey', "app.runTour = currentTourId(); Journey.ram(); Journey.save(false)", 'globerun_journey_v1'],
  ['records', "app.cityStars = {seoul: 3}; app.clearedRegions = {seoul: true}; savePbRecords()", 'globerun_stars_v1'],
  ['parts', "Parts.state.engine = 1; Parts.save()", 'globerun_parts_v1'],
]) {
  test('an older tab cannot save ' + write[0], () => {
    const {local, a} = lockedTabs();
    const before = local.get(write[2]);
    a.window.fire('storage', {key: 'globerun_tab_owner'});
    a.run(write[1]);
    assert.equal(local.get(write[2]), before);
  });
}

test('the owner tab and a tab without the lock keep saving normally', () => {
  const {local, b} = lockedTabs();
  b.run("app.cityStars = {seoul: 3}; app.clearedRegions = {seoul: true}; savePbRecords()");
  assert.match(local.get('globerun_stars_v1'), /seoul/);
  const solo = setup();
  solo.run("localStorage.setItem('globerun_hints', '1')");
  assert.equal(solo.run("localStorage.getItem('globerun_hints')"), '1');
});

test('an older tab sends nothing to the cloud', async () => {
  const {a} = lockedTabs();
  a.run("CloudSave.user = {uid: 'p'}; CloudSave.ready = true; CloudSave.pending = false; CloudSave._commit = async () => { app.committed = true; return 1; }");
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  a.run('CloudSave.markDirty()');
  assert.equal(a.run('CloudSave.pending'), false);
  // A change made before the hand-over is not sent from the old tab either.
  a.run('CloudSave.pending = true; CloudSave.seq = 1');
  assert.equal(await a.run('CloudSave._write()'), false);
  assert.equal(await a.run('CloudSave.flush(50)'), false);
  assert.equal(a.app.committed, undefined);
});

test('"Play here" reloads the older tab, which then owns the save again', () => {
  const {local, a, b} = lockedTabs();
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  a.get('tabLockNotice').querySelector('#tabLockTakeOver').fire('click');
  assert.equal(a.window.reloaded, true);
  const reloaded = setup(local);
  reloaded.run('TabLock.start()');
  b.window.fire('storage', {key: 'globerun_tab_owner'});
  assert.equal(b.run('TabLock.inactive'), true);
  assert.equal(reloaded.run('TabLock.inactive'), false);
});

test('a tab restored or refocused after losing the save notices without an event', () => {
  const {a} = lockedTabs();
  a.window.fire('focus');
  assert.equal(a.run('TabLock.inactive'), true);
});

// RunEnd: one outcome per run, whichever system reports it.
test('a loss stands: a stray clock or a later-frame win cannot end the same run again', () => {
  const d = terminalFrame();
  d.run('RunEnd.begin(); onHeartsZeroFinishRun()');
  assert.equal(d.app.mode, 'timeUp');
  d.run('RunEnd.tick(); app.mode = "driving"; onTimeUpFinishRun(); world.boss.hp = 0; onBossBustedVictory()');
  assert.equal(d.run('RunEnd.outcome'), 'loss');
  assert.equal(d.run('TimeUpFX.kind'), 'ko');
  assert.equal(d.app.mode, 'driving', 'neither late ending took over the screen');
});

test('a win stands: a later clock or K.O. in the same run is ignored', () => {
  const d = terminalFrame();
  d.run('RunEnd.begin(); world.boss.hp = 0; onBossBustedVictory()');
  assert.equal(d.app.mode, 'finalTakedownCam');
  d.run('RunEnd.tick(); onTimeUpFinishRun(); onHeartsZeroFinishRun()');
  assert.equal(d.run('RunEnd.outcome'), 'win');
  assert.equal(d.run('TimeUpFX.active'), false);
  assert.equal(d.app.mode, 'finalTakedownCam');
});

test('a takedown in the same frame as the clock running out is still a win', () => {
  const d = terminalFrame();
  d.run('RunEnd.begin(); app.mode = "driving"; onTimeUpFinishRun()');
  assert.equal(d.run('TimeUpFX.active'), true);
  d.run('world.boss.hp = 0; onBossBustedVictory()');
  assert.equal(d.run('RunEnd.outcome'), 'win');
  assert.equal(d.run('TimeUpFX.active'), false);
  assert.equal(d.app.mode, 'finalTakedownCam');
});

test('the K.O. callback of a run that turned into a win shows no wreck poster', () => {
  const d = terminalFrame();
  d.run('RunEnd.begin(); RunEnd.settle("win"); app.mode = "timeUp"; app.posters = 0; showResultPoster = () => app.posters++; showWreckResult()');
  assert.equal(d.app.posters, 0);
});

test('every new run opens a fresh outcome, and physics stops once one is decided', () => {
  const d = terminalFrame();
  d.run('RunEnd.begin(); onHeartsZeroFinishRun()');
  d.run('RunEnd.begin(); app.mode = "driving"; app.paused = false');
  assert.equal(d.run('PhysicsArena.halted()'), false);
  d.run('world.boss.hp = 0; onBossBustedVictory()');
  assert.equal(d.run('RunEnd.outcome'), 'win');
  d.run('RunEnd.begin(); app.mode = "driving"; RunEnd.settle("loss")');
  assert.equal(d.run('PhysicsArena.halted()'), true, 'a decided run is halted even before its screen changes');
  assert.match(script, /function placePlayerOnStartingStreet\(\)[\s\S]{0,4000}RunEnd\.begin\(\)/, 'runs begin where every run is placed');
});

test('a page preloaded in the background takes the save only once it is shown', () => {
  const local = new Map(), a = setup(local);
  a.run('TabLock.start()');
  const pre = setup(local);
  pre.run('document.prerendering = true; TabLock.start()');
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  assert.equal(a.run('TabLock.inactive'), false, 'the played tab keeps the save while the other page is only preloaded');
  pre.run('document.prerendering = false');
  pre.run("document.fire('prerenderingchange')");
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  assert.equal(a.run('TabLock.inactive'), true);
  assert.equal(pre.run('TabLock.inactive'), false);
});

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
for(const handover of ['before start','during read','during read without event','retry after initial attempt','remote merge response']) {
  test('cloud owner is rechecked '+handover, async()=>{
    const local=new Map(), a=setup(local); a.run('TabLock.start()'); ownershipCloud(a);
    if(handover.startsWith('during read')) a.app.waitRead=true;
    if(handover==='retry after initial attempt') {a.app.waitResult=true;a.app.retryTx=true;}
    if(handover==='remote merge response') {a.app.waitResult=true;a.app.remote={revision:1,newGameAt:123};}
    let task;
    if(handover!=='before start') {task=a.run('CloudSave._write()');await voiceSettled();}
    const b=setup(local); b.run('TabLock.start()');
    if(handover!=='before start' && handover!=='during read without event') a.window.fire('storage',{key:'globerun_tab_owner'});
    if(handover==='before start') task=a.run('CloudSave._write()');
    if(a.app.releaseRead) a.app.releaseRead();
    if(a.app.releaseResult) {a.app.waitResult=false;a.app.releaseResult();}
    assert.equal(await task,false);
    assert.equal(a.app.cloudWrites,handover==='retry after initial attempt'?1:0);
    assert.equal(a.app.merges,0);
    assert.equal(a.run('TabLock.inactive'),true);
  });
}
test('current cloud owner still uploads normally',async()=>{
  const a=setup();a.run('TabLock.start()');ownershipCloud(a);
  assert.equal(await a.run('CloudSave._write()'),true);
  assert.equal(a.app.cloudWrites,1);
});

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
for(const phase of ['open','get','cursor']) {
  test('an inactive tab cannot mutate clips after delayed '+phase,async()=>{
    const {a,local}=ownershipClips();
    if(phase==='open')a.app.waitOpen=true;
    const task=a.run(phase==='cursor'?'WinClips.clear()':'clipSave()');
    await voiceSettled();
    const b=setup(local);b.run('TabLock.start()');
    // Deliberately miss the storage event for open; other cases receive it.
    if(phase!=='open')a.window.fire('storage',{key:'globerun_tab_owner'});
    if(phase==='open')a.run('app.waitOpen=false; app.releaseOpen(fakeDB)');
    await voiceSettled();
    if(a.app.clipRequest) a.app.clipRequest();
    await voiceSettled();
    // On the buggy opening path a put can schedule a subsequent pruning cursor.
    if(a.app.clipTransactions>1 && a.app.clipRequest) a.app.clipRequest();
    await task;
    assert.equal(a.app.clipWrites,0);
    assert.equal(a.app.clipDeletes,0);
    if(phase==='open')assert.equal(a.app.clipTransactions,0);
  });
}

for(const handover of [false,true]) {
  test('clip pruning only writes while its owner is current: '+handover,async()=>{
    const {a,local}=ownershipClips();
    a.app.cursorTour=a.run('currentTourId()');
    const task=a.run('clipSave()');await voiceSettled();
    a.app.clipRequest();await voiceSettled();
    assert.equal(a.app.clipWrites,1);
    assert.equal(a.app.clipTransactions,2);
    if(handover){const b=setup(local);b.run('TabLock.start()');}
    a.app.clipRequest();await task;
    assert.equal(a.app.clipDeletes,handover?0:1);
  });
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
for(const [label,show,id,cls,on,ms] of hudCases) {
  for(const boundary of ['newRun','newTour']) test(label+' releases its HUD at '+boundary,()=>{
    const d=transientHudFixture();d.run(show);
    assert.equal(d.get(id).classList.contains(cls),on);
    d.run('TourScope.'+boundary+'()');
    assert.equal(d.get(id).classList.contains(cls),!on);
  });
  test(label+' keeps its normal duration',()=>{
    const d=transientHudFixture();d.run(show);
    d.run('advanceResourceClock('+ (ms-1) +')');
    assert.equal(d.get(id).classList.contains(cls),on);
    d.run('advanceResourceClock(1)');
    assert.equal(d.get(id).classList.contains(cls),!on);
  });
}
for(const [label,show,id,cls,on,ms] of hudCases) test(label+' cannot hide its successor early after a run boundary',()=>{
  const d=transientHudFixture();d.run(show);
  d.run('advanceResourceClock(200); TourScope.newRun()');
  if(label==='bonus GO')d.run("BonusRunner.active={update:silent,go:silent};BonusRunner.phase='intro';BonusRunner.t=0;BonusRunner.countStep=-1");
  d.run(show);
  d.run('advanceResourceClock('+ (ms-200) +')');
  assert.equal(d.get(id).classList.contains(cls),on);
  d.run('advanceResourceClock(200)');
  assert.equal(d.get(id).classList.contains(cls),!on);
});
test('titan and duel share a phase banner without an older timeout hiding it',()=>{
  const d=transientHudFixture();
  d.run('FinalBossDirector._banner(2); advanceResourceClock(1000); FinalDuel._banner("top","main",3); advanceResourceClock(1400)');
  assert.equal(d.get('phaseBanner').classList.contains('pb-show'),true);
  d.run('advanceResourceClock(1000)');
  assert.equal(d.get('phaseBanner').classList.contains('pb-show'),false);
});
for(const boundary of ['newRun','newTour']) {
  test('pending countdown is released at '+boundary,()=>{
    for(const start of ['StageFlow.beginCountdown()', 'BonusRunner.update(1.5)']) {
      const d=transientHudFixture();d.run(start);
      assert.equal(d.get('countdownOverlay').classList.contains('hidden'),false);
      d.run('TourScope.'+boundary+'()');
      assert.equal(d.get('countdownOverlay').classList.contains('hidden'),true);
    }
  });
  test('combat impact overlays are released at '+boundary,()=>{
    const d=transientHudFixture();d.run('ComicHit.show(0,0,0,"crit")');
    assert.equal(d.run('comicNodes.length'),2);
    d.run('TourScope.'+boundary+'()');
    assert.equal(d.run('comicNodes.every(el=>el.removed)'),true);
  });
}
test('comic impact and ring retain their independent expiry',()=>{
  const d=transientHudFixture();d.run('ComicHit.show(0,0,0,"crit"); advanceResourceClock(480)');
  assert.equal(d.run('comicNodes[1].removed'),true); assert.equal(d.run('!!comicNodes[0].removed'),false);
  d.run('advanceResourceClock(820)');
  assert.equal(d.run('comicNodes.every(el=>el.removed)'),true);
});

for(const [label,show,id,cls,on,ms] of hudCases.filter(c=>['titan phase','duel phase','duel attack tip','city drive'].includes(c[0]))) test(label+' refresh replaces its previous expiry in the same run',()=>{
  const d=transientHudFixture();d.run(show);
  d.run('advanceResourceClock(200)');d.run(show);
  d.run('advanceResourceClock('+ (ms-200) +')');
  assert.equal(d.get(id).classList.contains(cls),on);
  d.run('advanceResourceClock(200)');
  assert.equal(d.get(id).classList.contains(cls),!on);
});
test('run effect owner expires/replaces/releases each resource once, even if a cancelled callback is delivered',()=>{
  const d=setup(); runClock(d);
  d.run(`
    let released=[];
    const resource={};
    TourScope.runEffect(resource,()=>released.push('old'),500);
    const queued=[...timers.values()][0].fn;
    TourScope.runEffect(resource,()=>released.push('replacement'),1000);
    queued(); // a queued callback from the old lease cannot dismiss the new one
  `);
  assert.deepEqual(Array.from(d.run('released')),[]);
  d.run('TourScope.releaseRunEffect(resource); TourScope.newRun(); advanceResourceClock(2000)');
  assert.deepEqual(Array.from(d.run('released')),['replacement']);
  assert.equal(d.run('TourScope._runEffects.size'),0);
  d.run("TourScope.runEffect(resource,()=>released.push('normal'),500); advanceResourceClock(500); TourScope.newTour()");
  assert.deepEqual(Array.from(d.run('released')),['replacement','normal']);
  assert.equal(d.run('TourScope._runEffects.size'),0);
});
for(const boundary of ['none','newRun','newTour']) test('training exit city-picker reminder belongs to the new lobby visit: '+boundary,()=>{
  const d=setup(); runClock(d);
  d.run(`
    app.reminders=0; CloudSave._toast=()=>app.reminders++;
    TrainingRun.abort=silent; TrainingRun.prevCity=GLOBE_CITIES[0];
    returnToEarthGlobe=()=>{TourScope.newRun();app.mode='globe';};
    TrainingRun.goPickCity();
  `);
  if(boundary!=='none')d.run('TourScope.'+boundary+'()');
  d.run('advanceResourceClock(300)');
  assert.equal(d.app.reminders,boundary==='none'?1:0);
});

// Run-scoped presentation work must never act in a successor run/tour, even
// if the successor has already created the same HUD or ring objects.
for (const boundary of ['same run', 'newRun', 'newTour']) {
  const stays = boundary === 'same run';
  test('ring intro, collected-ring effects and goal notes respect '+boundary, () => {
    const d=setup(); runClock(d);
    d.run(`
      app.notes=[]; app.bursts=[]; app.speed=10; app.px=0; app.py=0; app.pz=0;
      SfxBank.play=silent;
      RingRush._chime=k=>app.notes.push(k); RingRush._whoosh=silent;
      FXPool.spawnBurst=(...args)=>app.bursts.push(args[0]);
      const hudCounter=document.createElement('div');
      document.querySelector=()=>hudCounter;
      BonusRunner.setHud=silent;
      RingRush.rings=[{got:false,x:0,y:1.2,z:0,nx:1,nz:0,side:-1,prevD2:1,
        prevX:-1,prevY:0,prevZ:0,spin:0,mesh:{position:{},rotation:{}}}];
      RingRush.goal=1; RingRush.total=2; RingRush.got=0; RingRush.combo=0; RingRush.comboT=0; RingRush.reached=false;
      RingRush.introSound(); RingRush.update(.05,true);
    `);
    assert.deepEqual([...d.app.notes],[0,0]);
    assert.equal(d.app.bursts.length,2);
    assert.equal(d.run('RingRush.reached'),true);
    if (!stays) d.run('TourScope.'+boundary+'(); app.px=99');
    d.run('advanceResourceClock(500)');
    assert.deepEqual([...d.app.notes],stays?[0,0,5,7,4,9,12,7]:[0,0]);
    assert.equal(d.app.bursts.length,stays?3:2);
    assert.equal(d.run("hudCounter.classList.contains('pop')"),stays);
  });
  test('first conquest overlay and reprise respect '+boundary, () => {
    const d=setup(); runClock(d);
    d.run(`
      app.trills=0; SoundStudio.playMissionCompleteTrill=()=>app.trills++;
      requestAnimationFrame=fn=>setTimeout(fn,16); cancelAnimationFrame=clearTimeout;
      FirstRun.callout('old run','old hint','#fff');
      FirstRun.celebrate(GLOBE_CITIES[0]); advanceResourceClock(16);
    `);
    assert.equal(d.get('firstConquest').classList.contains('show'),true);
    assert.equal(d.get('firstRunCallout').classList.contains('show'),true);
    if (!stays) d.run('TourScope.'+boundary+'()');
    assert.equal(d.get('firstConquest').classList.contains('show'),stays);
    assert.equal(d.get('firstRunCallout').classList.contains('show'),stays);
    d.run('advanceResourceClock(450)');
    assert.equal(d.app.trills,stays?2:1);
    d.run('advanceResourceClock(3150)');
    assert.equal(d.get('firstConquest').classList.contains('show'),false);
  });
  test('storm after-flash respects '+boundary, () => {
    const d=setup(); runClock(d);
    d.run(`
      app.mode='driving'; app.weatherIdx=WEATHER_MODES.findIndex(w=>w.id==='rain');
      RainFX.update=SfxBank.play=silent;
      LiveAtmosphere.storm=true; LiveAtmosphere.lightningCd=0; FeelFX.flash=0;
      LiveAtmosphere.update(.05);
    `);
    assert.equal(d.run('FeelFX.flash'),.55);
    if (!stays) d.run('TourScope.'+boundary+'()');
    d.run('FeelFX.flash=0; advanceResourceClock(120)');
    assert.equal(d.run('FeelFX.flash'),stays?.3:0);
  });
}

for (const boundary of ['newRun', 'newTour']) {
  test('pending CSS animation frame cannot reopen first-conquest after '+boundary, () => {
    const d=setup(); runClock(d);
    d.run(`
      requestAnimationFrame=fn=>setTimeout(fn,16); cancelAnimationFrame=clearTimeout;
      FirstRun.celebrate(GLOBE_CITIES[0]);
      FirstRun.callout('old','old','#fff');
      TourScope.${boundary}();
      advanceResourceClock(16);
    `);
    assert.equal(d.get('firstConquest').classList.contains('show'),false);
    assert.equal(d.get('firstRunCallout').classList.contains('show'),false);
  });
}

for (const boundary of ['same run', 'newRun', 'newTour']) {
  test('scheduled audio buffer starts respect '+boundary, () => {
    const d=setup();
    d.run(`
      app.sources=[];
      const node=()=>({connect:silent,gain:{value:0},playbackRate:{value:0},
        start(t){this.at=t;},stop(){this.stopped=true; if(this.onended)this.onended();}});
      SfxBank.ctx={currentTime:1,createBufferSource(){const s=node(); app.sources.push(s); return s;},createGain:node};
      SfxBank.out=node(); SfxBank.buffers.test={};
      SfxBank.play('test'); SfxBank.play('test',{delay:.1}); SfxBank.play('test',{delay:1});
      SfxBank.ctx.currentTime=1.2;
    `);
    if (boundary !== 'same run') d.run('TourScope.'+boundary+'()');
    assert.deepEqual([...d.app.sources].map(s=>!!s.stopped),[false,false,boundary!=='same run']);
    assert.deepEqual([...d.app.sources].map(s=>s.at),[1,1.1,2]);
  });
}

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
for(const [boundary,action] of [
  ['new dive while loading','buildCityOpenWorld=()=>new Promise(()=>{}); loadAndDiveIntoCity()'],
  ['new game','resetProgressForNewGame(123)'],
  ['New Tour+','startNewTourPlus()'],
  ['newer cloud tour','abandonStaleRun=silent; CloudSave._merge({newGameAt:123})']
]) for(const phase of ['spinning','landed']) test('roulette '+phase+' is cleared on '+boundary,()=>{
  const d=rouletteFixture();
  d.run('spin("heart")');
  if(phase==='landed')d.run('advanceResourceClock(1200)');
  assert.equal(d.run('box.classList.contains("hidden")'),false);
  d.run(action);
  assert.equal(d.run('box.classList.contains("hidden")'),true);
  assert.equal(d.run('ItemRoulette._pending'),null);
  assert.equal(d.run('ItemRoulette._timer'),null);
  assert.equal(d.run('ItemRoulette._hideT'),null);
  d.run('advanceResourceClock(3000)');
  assert.deepEqual(Array.from(d.run('won')),phase==='landed'?['heart']:[]);
  d.run('app.mode="driving"; spin("time"); advanceResourceClock(1200)');
  assert.deepEqual(Array.from(d.run('won')),phase==='landed'?['heart','time']:['time']);
});
test('same-run consecutive roulette boxes each land once and reset cancels the result hide',()=>{
  const d=rouletteFixture();
  d.run('spin("boost"); advanceResourceClock(60); spin("time"); advanceResourceClock(1200)');
  assert.deepEqual(Array.from(d.run('won')),['boost','time']);
  d.run('ItemRoulette.reset()');
  assert.equal(d.run('ItemRoulette._hideT'),null);
  assert.equal(d.run('box.classList.contains("hidden")'),true);
});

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
for(const [boundary,action] of [
  ['retry/dive','loadAndDiveIntoCity()'],
  ['auto flight','StageTransit.begin(GLOBE_CITIES[0],GLOBE_CITIES[1]); StageTransit.buildPromise'],
  ['local new game','resetProgressForNewGame(123)'],
  ['new tour plus','startNewTourPlus()'],
  ['newer cloud tour','abandonStaleRun=silent; CloudSave._merge({newGameAt:123})']
]) for(const key of ['male','female','intro']) test('legacy '+key+' voice releases ownership on '+boundary,async()=>{
  const d=legacyVoiceFixture();
  assert.equal(d.run(`legacy("${key}",${key!=='intro'})`),true);
  assert.equal(d.run(`SoundStudio.voicePlayers.${key}.paused`),false);
  await d.run(action);
  assert.equal(d.run(`SoundStudio.voicePlayers.${key}.paused`),true);
  assert.equal(d.run('SoundStudio.voiceBusyUntilMs'),0);
  if(key!=='intro')assert.equal(d.get('liveCommentaryBar').classList.contains('hidden'),true);
  assert.equal(d.run('SoundStudio.audioEl.volume'),0.2);
  assert.equal(d.run('say("two",1)'),true);
});
test('an interrupted legacy line cannot unduck a newer legacy line early',()=>{
  const d=legacyVoiceFixture();
  d.run('legacy("male"); advanceResourceClock(1000); legacy("female"); advanceResourceClock(2200)');
  assert.equal(d.run('SoundStudio.audioEl.volume'),0.085);
  d.run('advanceResourceClock(1000)');
  assert.equal(d.run('SoundStudio.audioEl.volume'),0.2);
});
test('legacy run cleanup preserves the reservation of a newer tour-owned HQ line',async()=>{
  const d=legacyVoiceFixture();
  d.run('legacy("male"); HQVoice.say("one",{prio:2,scope:"tour",noSub:true,cd:0})');
  const busy=d.run('SoundStudio.voiceBusyUntilMs');
  d.run('TourScope.newRun(); resolveVoice(0,"narrative")');
  assert.equal(d.run('SoundStudio.voiceBusyUntilMs'),busy);
  await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['narrative']);
});

// Use the actual collision reward callback for every item variant, not a
// stand-in effect. A newer cloud tour invalidates it before deferred teardown.
for(const kind of ['boost','time','heart','warp']) test('cloud tour replacement drops the queued '+kind+' reward, but same-tour merge keeps it',()=>{
  for(const newer of [false,true]) {
    const d=rouletteFixture();
    d.run(`
      FeelFX.pickup=FXPool.spawnSonicMachCone=syncMascotExpressionAndHeartDamage=renderTopRightHearts=silent;
      app.boostGauge=20; app.stageMaxSec=60; app.timeLeft=10; app.hearts=1; app.maxHearts=3;
      app.hyperWarpTimer=app.superDashTimer=app.boostTimer=app.invulnTimer=0;
      const itemState=()=>[app.boostGauge,app.timeLeft,app.hearts,app.hyperWarpTimer];
      const rolledKind='${kind}';
      ${section('              const applyItem = () => {','              ItemRoulette.spin(rolledKind, applyItem);')}
      ItemRoulette.spin(rolledKind,applyItem);
      // The old item timer can be queued before the cloud reset's deferred teardown.
      abandonStaleRun=silent;
      CloudSave._merge({newGameAt:${newer?'123':'currentTourId()'}});
    `);
    const before=Array.from(d.run('itemState()'));
    d.run('advanceResourceClock(1200)');
    const after=Array.from(d.run('itemState()'));
    if(newer)assert.deepEqual(after,before);
    else {
      const index=['boost','time','heart','warp'].indexOf(kind);
      assert.ok(after[index]>before[index],kind+' should have applied normally');
    }
  }
});
test('deactivated tab drops legacy audio and its pending roulette',()=>{
  const voice=legacyVoiceFixture();
  voice.run('legacy("male"); TabLock.deactivate()');
  assert.equal(voice.run('SoundStudio.voicePlayers.male.paused'),true);
  assert.equal(voice.get('liveCommentaryBar').classList.contains('hidden'),true);
  const box=rouletteFixture();
  box.run('spin("boost"); TabLock.deactivate(); advanceResourceClock(1200)');
  assert.deepEqual(Array.from(box.run('won')),[]);
  assert.equal(box.run('box.classList.contains("hidden")'),true);
});
for(const scope of ['run','tour']) test('HQ '+scope+' caption has the same lifetime as its audio, including muted playback',()=>{
  for(const muted of [false,true]) {
    const d=legacyVoiceFixture();
    d.run(`SoundStudio.muted=${muted}; HQVoice.say("one",{prio:2,scope:"${scope}",cd:0})`);
    assert.equal(d.get('liveCommentaryBar').classList.contains('hidden'),false);
    d.run('TourScope.newRun()');
    assert.equal(d.get('liveCommentaryBar').classList.contains('hidden'),scope==='run');
    d.run('TourScope.newTour()');
    assert.equal(d.get('liveCommentaryBar').classList.contains('hidden'),true);
  }
});
test('legacy commentary cannot restore combat music during the final duel blizzard',()=>{
  for(const lineBeforeBlizzard of [false,true]) {
    const d=legacyVoiceFixture();
    d.run(`
      Object.assign(SoundStudio,{${section('      _ensureBgmPlaying() {','      _showCommentarySubtitle(')}});
      SoundStudio.audioEl.paused=false;
      RenderFX.liveScene=()=>scene; FinalDuel._wind=silent;
    `);
    if(lineBeforeBlizzard)d.run('legacy("male")');
    d.run('FinalDuel._atmosphere(true)');
    if(!lineBeforeBlizzard)d.run('legacy("female")');
    assert.equal(d.run('SoundStudio.audioEl.volume'),0);
    d.run('advanceResourceClock(3500)');
    assert.equal(d.run('SoundStudio.audioEl.volume'),0);
    d.run('FinalDuel._atmosphere(false)');
    assert.equal(d.run('SoundStudio.audioEl.volume'),0.2);
  }
});

// An older tab does not keep the game running: it becomes a standby page that never boots
// the game, so nothing it had scheduled (sound, items, recorders, saves) can outlive the hand-over.
test('a tab that loses the save reloads as a standby page', () => {
  const local = new Map(), session = new Map(), a = setup(local, session);
  a.run('TabLock.start()');
  setup(local).run('TabLock.start()');
  a.window.fire('storage', {key: 'globerun_tab_owner'});
  assert.equal(a.window.reloaded, true);
  assert.equal(session.get('globerun_tab_standby'), '1');
});

test('the standby page boots nothing, writes nothing, and a later reload plays normally', async () => {
  const local = new Map([['globerun_stars_v1', '{"seoul":3}']]), session = new Map([['globerun_tab_standby', '1']]);
  const s = setup(local, session);
  assert.equal(s.run('TabLock.inactive'), true);
  assert.equal(session.has('globerun_tab_standby'), false, 'the request is used once');
  assert.ok(s.get('tabLockNotice'), 'the notice is shown at once');
  s.run("localStorage.setItem('globerun_stars_v1', '{}'); localStorage.removeItem('globerun_stars_v1')");
  assert.equal(local.get('globerun_stars_v1'), '{"seoul":3}');
  s.run('initWasmKernel = async () => { app.booted = true; }');
  await s.run('bootstrap()');
  assert.equal(s.app.booted, undefined, 'the game is never started on the standby page');
  assert.equal(local.get('globerun_tab_owner'), undefined, 'the standby page does not claim the save');
  s.get('tabLockNotice').querySelector('#tabLockTakeOver').fire('click');
  assert.equal(s.window.reloaded, true);
  const again = setup(local, session);
  assert.equal(again.run('TabLock.inactive'), false, 'a reload (or a restored tab) is a normal game');
});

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

for(const gap of ['pause','no frames','graphics lost']) test('training best excludes '+gap+' between active frames',()=>{
  const store=new Map([['globerun_training_best','6.00']]);
  const d=trainingFixture(store);
  d.run('trainingFrames(20)');
  if(gap==='pause'){
    d.run('app.paused=true; trainingFrames(200); app.paused=false');
  }else if(gap==='graphics lost'){
    // A context loss stops the entire game tick; no training update is delivered.
    d.run('GfxTrouble.lost=true; trainingWall(10000); GfxTrouble.lost=false');
  }else d.run('trainingWall(10000)');
  d.run('TrainingRun._enterStep(TrainingRun.STEPS.length-1,1); TrainingRun._ok(); trainingFrames(30)');
  assert.equal(d.run('TrainingRun.active'),false);
  assert.equal(d.app.paused,true);
  assert.equal(store.get('globerun_training_best'),'2.50');
});

for(const boundary of ['next drill','abandon/retrain']) test('training dash requires a fresh action after '+boundary,()=>{
  const d=trainingFixture();
  d.run('trainingDash(); trainingAtCrate(); app.boostTimer=1; trainingFrames(1)');
  assert.ok(d.run('TrainingRun.okT')>0);
  d.run('app.boostTimer=app.superDashTimer=0; PhysicsArena.holdDashActive=false');
  if(boundary==='next drill')d.run('trainingFrames(30)');
  else d.run('TrainingRun.abort(); app.activeCity=TUTORIAL_CITY; TrainingRun.begin(); trainingDash()');
  assert.equal(d.run('TrainingRun.name()'),'dash');
  assert.equal(d.run('TrainingRun.round'),boundary==='next drill'?1:0);
  d.run('trainingAtCrate(); trainingFrames(1)');
  assert.ok(d.run('TrainingRun.okT')<=0,'an old dash cannot pass the new crate drill');
  d.run('app.boostTimer=1; trainingFrames(1)');
  assert.ok(d.run('TrainingRun.okT')>0,'a new dash still passes normally');
});

test('training dash hint can repeat after its cooldown expires',()=>{
  const d=trainingFixture();
  d.run('trainingDash(); trainingAtCrate(); trainingFrames(1)');
  assert.equal(d.run('trainingHints.length'),1);
  d.run('trainingFrames(45)');
  assert.equal(d.run('TrainingRun.okT'),0);
  assert.ok(d.run('trainingHints.length')>=2);
});
test('retraining resets the active clock and retains a better saved time',()=>{
  const store=new Map([['globerun_training_best','3.00']]);
  const d=trainingFixture(store);
  d.run('trainingFrames(40); TrainingRun.abort(); trainingWall(30000); app.activeCity=TUTORIAL_CITY; TrainingRun.begin()');
  d.run('trainingFrames(20); TrainingRun._enterStep(TrainingRun.STEPS.length-1,1); TrainingRun._ok(); trainingFrames(30)');
  assert.equal(store.get('globerun_training_best'),'2.50');
  d.run('TrainingRun.abort(); app.activeCity=TUTORIAL_CITY; TrainingRun.begin(); trainingFrames(40); TrainingRun._enterStep(TrainingRun.STEPS.length-1,1); TrainingRun._ok(); trainingFrames(30)');
  assert.equal(store.get('globerun_training_best'),'2.50','a slower retry cannot overwrite a personal best');
});

// A run boundary must release input just like blur/pause; a finger or key
// held in the ended run cannot drive or spend an action in the next one.
for (const boundary of ['newRun', 'newTour']) test('run-owned input releases at '+boundary, () => {
  const d=setup();
  d.run(`
    app.mode='driving'; app.runTour=currentTourId(); app.speed=0;
    const left=document.getElementById('mLeftBtn'), right=document.getElementById('mRightBtn');
    const steeringRow=document.createElement('div');
    left.parentElement=right.parentElement=steeringRow;
    left.getBoundingClientRect=right.getBoundingClientRect=()=>({left:100,right:100});
    ${section('function bindTouch(id, prop)', 'const tcRetry =')}
    window.fire('keydown',{code:'KeyW'});
    window.fire('keydown',{code:'KeyA'});
    document.getElementById('mGasBtn').fire('pointerdown',{pointerId:2});
    steeringRow.fire('pointerdown',{pointerId:3,clientX:180});
    document.getElementById('mJumpBtn').fire('pointerdown',{pointerId:4});
    PhysicsArena.secondPressArmed=true; PhysicsArena.secondPressHoldSec=.04;
  `);
  assert.ok(d.app.keys.up && d.app.keys.left && d.app.touch.up && d.app.touch.right && d.app.touch.action);
  d.run('TourScope.'+boundary+'()');
  assert.deepEqual(Object.values(d.app.keys),[false,false,false,false,false]);
  assert.ok(Object.values(d.app.touch).every(v=>!v));
  assert.equal(d.run('DrivingInput.held.size+DrivingInput.gas.size+DrivingInput.pointers.size+DrivingInput.jump.size'),0);
  assert.equal(d.run('PhysicsArena.secondPressArmed'),false);
  assert.equal(d.run('MountSkills._lastSide'),null);
  assert.equal(d.get('mRightBtn').classList.contains('pressed'),false);
  d.run(`
    document.getElementById('mGasBtn').fire('pointerdown',{pointerId:5});
    document.getElementById('mGasBtn').fire('pointerup',{pointerId:2});
    steeringRow.fire('pointerdown',{pointerId:6,clientX:20});
    steeringRow.fire('lostpointercapture',{pointerId:3});
    window.fire('keydown',{code:'KeyW'});
  `);
  assert.ok(d.app.touch.up && d.app.touch.left && d.app.keys.up);
  assert.equal(d.app.touch.right,false);
});

for(const boundary of ['native background','graphics loss']) test('globe input releases at '+boundary,()=>{
  const d=setup();
  d.run(`
    app.mode='globe'; app.draggingGlobe=true;
    GlobeSpin.release=()=>{app.globeReleased=(app.globeReleased||0)+1;};
    GfxTrouble.show=silent;
  `);
  if(boundary==='native background')d.shell.fire('appStateChange',{isActive:false});
  else d.run('GfxTrouble.onLost({preventDefault:silent})');
  assert.equal(d.app.draggingGlobe,false);
  assert.equal(d.app.globeReleased,1);
});

// THE RUN CLOCK: the countdown and the time played move together, and only while the run is played.
test('the mission countdown and the time played advance together, only on played frames', () => {
  const d = setup();
  d.run(`app.mode='driving'; app.phase='chase'; app.paused=false; app.stageMaxSec=60; RunClock.start();
    CoachTutorial.timeScale = () => 1;`);
  const step = (setupCode) => d.run(setupCode + '; RunClock.advance(0.05)');
  step('');                                                         // played
  step("app.paused = true");                                       // pause
  step("app.paused = false; app.mode = 'duelStandoff'");           // cinematic
  step("app.mode = 'respawning'");                                  // rescue
  step("app.mode = 'driving'; app.phase = 'countdown'");           // clock held by the stage flow
  step("app.phase = 'chase'; CoachTutorial.timeScale = () => 0.5"); // coach slow-down: half
  assert.equal(+d.app.elapsedSec.toFixed(4), 0.075);
  assert.equal(+(60 - d.app.timeLeft).toFixed(4), 0.075);
  d.run("CoachTutorial.timeScale = () => 1; RunClock.advance(-1); RunClock.advance(NaN)");
  assert.equal(+d.app.elapsedSec.toFixed(4), 0.075, 'no negative or invalid frame time');
});

// A storage notification can be queued behind timers, promises or a frame.
// Ownership must be verified at each shared execution boundary.
for (const callback of ['run timer', 'tour timer', 'run promise', 'tour promise', 'frame']) {
  test('a tab that lost ownership before its storage event cannot execute '+callback, () => {
    const local = new Map(), a = setup(local);
    a.run('TabLock.start()'); runClock(a);
    a.run('app.work = 0; var beforeFrame=RunEnd.frame;');
    if (callback.endsWith('timer')) a.run("TourScope.later(()=>app.work++, 1, '"+callback.split(' ')[0]+"')");
    if (callback.endsWith('promise')) a.run("var late=TourScope.bind(()=>app.work++, '"+callback.split(' ')[0]+"')");
    // The owner changes while the old tab has not yet received the event.
    const b = setup(local); b.run('TabLock.start()');
    assert.equal(a.run('TabLock.inactive'), false);
    if (callback.endsWith('timer')) a.run('advanceResourceClock(1)');
    if (callback.endsWith('promise')) a.run('late()');
    if (callback === 'frame') {
      // Stop exactly at the first ordinary frame update if the shared gate fails.
      a.run('PerfHUD.beginTick=()=>{app.work++; throw Error("unowned frame")};');
      try { a.run('tick(1001)'); } catch(e) { if (!String(e).includes('unowned frame')) throw e; }
      assert.equal(a.run('RunEnd.frame'), a.run('beforeFrame'));
    }
    assert.equal(a.app.work, 0);
    assert.equal(a.run('TabLock.inactive'), true);
    assert.equal(b.run('TabLock.inactive'), false);
  });
}

test('a tab overtaken during async bootstrap does not initialize game systems', async () => {
  const local = new Map(), a = setup(local);
  a.run(`initWasmKernel = () => new Promise(r=>app.finishWasm=r);
    PhysicsArena.init=()=>{app.didInit=true; throw Error('old tab booted');};`);
  const booting = a.run('bootstrap()');
  assert.equal(a.run('TabLock.owns()'), true);
  const b = setup(local); b.run('TabLock.start()');
  a.app.finishWasm();
  await booting;
  assert.equal(a.app.didInit, undefined);
  assert.equal(a.run('TabLock.inactive'), true);
});

// Script evaluation pins a tour before the window load event. A competing
// owner can reset progress in that gap. Never boot a stale snapshot.
test('ownership at boot cannot activate a snapshot of an older local tour', async () => {
  const local = new Map(), a = setup(local);
  a.run('TabLock.start()');
  a.run("localStorage.setItem('globerun_stars_v1',JSON.stringify({seoul:3}))");
  const b = setup(local);
  assert.equal(b.app.cityStars.seoul, 3);
  a.run("resetProgressForNewGame(123)");
  assert.equal(b.run('currentTourId()'), 0);
  b.run("initWasmKernel = async () => { app.booted=true; throw Error('reached initialization'); };");
  await b.run('bootstrap().catch(()=>{})');
  assert.equal(b.app.booted, undefined);
  assert.equal(b.window.reloaded, true);
  const fresh = setup(local);
  assert.equal(fresh.run('currentTourId()'), 123);
  assert.deepEqual({...fresh.app.cityStars}, {});
});

test('prerendered game does not initialize or claim the save before activation', async () => {
  const local = new Map(), a = setup(local);
  a.run('TabLock.start()');
  const pre = setup(local);
  pre.run("document.prerendering=true; initWasmKernel=async()=>{app.booted=true; throw Error('preloaded game booted');};");
  await pre.run('bootstrap().catch(()=>{})');
  assert.equal(pre.app.booted, undefined);
  assert.equal(a.run('TabLock.owns()'), true);
  // The activated page must re-read progress, not run the preloaded data.
  a.run('resetProgressForNewGame(123)');
  pre.run("document.prerendering=false; document.fire('prerenderingchange')");
  assert.equal(pre.window.reloaded, true);
  assert.equal(a.run('TabLock.owns()'), true);
  assert.equal(setup(local).run('currentTourId()'), 123);
});

test('prerendered startup cannot write or remove game progress while waiting', async () => {
  const local = new Map(), a = setup(local);
  a.run("TabLock.start(); localStorage.setItem('globerun_stars_v1',JSON.stringify({seoul:3}))");
  const pre = setup(local);
  pre.run("document.prerendering=true; initWasmKernel=async()=>{throw Error('preloaded game booted')};");
  await pre.run('bootstrap().catch(()=>{})');
  pre.run("localStorage.removeItem('globerun_stars_v1'); localStorage.setItem('globerun_stars_v1','{}')");
  assert.equal(local.get('globerun_stars_v1'), '{"seoul":3}');
  assert.equal(a.run('TabLock.owns()'), true);
});

test('normal startup claims a current tour and proceeds without reloading', async () => {
  const local = new Map([['globerun_newgame_at','123']]), d = setup(local);
  d.run("initWasmKernel=async()=>{app.booted=true; throw Error('stop after WASM entry');};");
  await d.run('bootstrap().catch(()=>{})');
  assert.equal(d.app.booted, true);
  assert.equal(d.run('TabLock.owns()'), true);
  assert.equal(d.window.reloaded, undefined);
});

// Same-tour updates are also part of the startup snapshot. The stale page
// must not boot with a previous unlock, a missing record, or a removed key.
for (const [key, before, after] of [
  ['globerun_stars_v1','{"seoul":1}','{"seoul":3}'],
  ['globerun_locked_next_v8','seoul','tokyo'],
  ['globerun_boss_records_v7',null,'{"seoul":12}'],
  ['globerun_locked_next_v8','seoul',null]
]) {
  test('boot refreshes same-tour storage change '+key+' '+before+' -> '+after, async () => {
    const local=new Map([['globerun_newgame_at','123']]);
    if(before!==null) local.set(key,before);
    const a=setup(local); a.run('TabLock.start()');
    const b=setup(local);
    if(after===null) a.run(`localStorage.removeItem(${JSON.stringify(key)})`);
    else a.run(`localStorage.setItem(${JSON.stringify(key)},${JSON.stringify(after)})`);
    assert.equal(b.run('currentTourId()'),123);
    b.run("initWasmKernel=async()=>{app.booted=true;throw Error('stale boot');};");
    await b.run('bootstrap().catch(()=>{})');
    assert.equal(b.app.booted,undefined);
    assert.equal(b.window.reloaded,true);
  });
}
// RunClock owns foreground played time; even a delivered RAF must not advance
// a hidden browser tab or backgrounded native shell. Test the real tick entry
// for every game phase, not just a direct call to the countdown.
for (const mode of ['globe','driving','mountPick','flightTransit','diving','bossIntro','gpIntro','gpPodium',
  'duelStandoff','finalTakedownCam','highlightReplay','bridgeFallCam','timeUp','respawning',
  'stageClear','endingStory','endingTour','endingRecap','endingCredits']) {
  for (const background of ['browser','native']) {
    test('no frame work in background: '+background+' / '+mode, () => {
      const d=setup();
      d.run(`
        app.mode='${mode}'; app.runTour=currentTourId(); ${mode.startsWith('ending') ? 'Ending.active=true; Ending.tour=currentTourId();' : ''} app.phase='chase';
        app.paused=false; app.stageMaxSec=60; RunClock.start();
        CloudSave.flush=CloudSave.update=silent; openOptionsModal=()=>{app.paused=true;};
        let frames=0, rawFrames=[], time=1000; performance.now=()=>time;
        lastFrameMs=1000;
        PerfHUD.beginTick=()=>{frames++;};
        AutoAdvance.update=dt=>{rawFrames.push(dt); throw Error('frame boundary');};
        function frame(ms){time=ms;try{tick(ms)}catch(e){if(e.message!=='frame boundary')throw e;}}
      `);
      // A real browser or WebView can still deliver throttled/queued frames.
      if(background==='browser') d.run("document.hidden=true; document.visibilityState='hidden'; document.fire('visibilitychange')");
      else d.shell.fire('appStateChange',{isActive:false});
      d.run('frame(1030); frame(2000); frame(30000)');
      assert.equal(d.run('frames'),0,'no game/transition frame work while backgrounded');
      // Resume event happens before the first RAF; its gap is not played time.
      d.run('time=40000');
      if(background==='browser') d.run("document.hidden=false; document.visibilityState='visible'; document.fire('visibilitychange')");
      else d.shell.fire('appStateChange',{isActive:true});
      d.run('frame(40010)');
      assert.deepEqual(Array.from(d.run('rawFrames')),[.01]);
    });
  }
}

test('RunClock rejects hidden driving frames and resumes both clocks together', () => {
  const d=setup();
  d.run(`
    app.mode='driving'; app.phase='chase'; app.paused=false;
    app.stageMaxSec=60; RunClock.start(); CoachTutorial.timeScale=()=>1;
    RunClock.advance(.02);
    document.hidden=true; document.visibilityState='hidden';
    RunClock.advance(.05);
    document.hidden=false; document.visibilityState='visible';
    RunClock.advance(.03);
  `);
  assert.equal(+d.app.elapsedSec.toFixed(5),.05);
  assert.equal(+(60-d.app.timeLeft).toFixed(5),.05);
});

// A cloud merge replaces the tour synchronously but its existing cleanup
// timer can be queued behind a RAF. All old run/ending controllers must be
// removed before that frame has a chance to touch the new tour.
for (const mode of ['driving','mountPick','diving','bossIntro','gpIntro','gpPodium',
  'duelStandoff','finalTakedownCam','highlightReplay','bridgeFallCam','timeUp',
  'respawning','stageClear','endingStory','endingTour','endingRecap','endingCredits',
  'flightTransit']) {
  for (const incoming of [99,100,200]) {
    test('frame admission after cloud tour '+incoming+' / '+mode, () => {
      const d=setup(new Map([['globerun_newgame_at','100']]));
      runClock(d);
      d.run(`
        app.mode='${mode}'; app.runTour=currentTourId(); ${mode.startsWith('ending') ? 'Ending.active=true; Ending.tour=currentTourId();' : ''}
        app.phase='chase'; app.activeCity=GLOBE_CITIES[0]; app.paused=false;
        let frames=0, abandons=0, flightAborts=0;
        returnToEarthGlobe=()=>{abandons++;app.mode='globe';};
        closeGrandEndingCreditsModal=returnToEarthGlobe;
        EndingTour.cancel=JourneyRecap.cancel=silent;
        StageTransit.requestAbort=()=>{flightAborts++;};
        PerfHUD.beginTick=()=>{frames++;throw Error('frame boundary');};
        function frame(){try{tick(1010)}catch(e){if(e.message!=='frame boundary')throw e;}}
        CloudSave._merge({newGameAt:${incoming},story:{opening:1}});
        // No timers delivered yet.
        frame();
      `);
      const stale=incoming>100, flight=mode==='flightTransit';
      assert.equal(d.run('frames'),stale?0:1);
      assert.equal(d.run('abandons'),stale&&!flight?1:0);
      assert.equal(d.run('flightAborts'),stale&&flight?1:0);
      if (stale&&!flight) {
        assert.equal(d.app.mode,'globe');
        // The old run's remembered ID must not prevent the new lobby from ticking.
        d.run('frame()');
        assert.equal(d.run('frames'),1);
      }
    });
  }
}

test('stale pending city build cannot tick old world, but fresh lobby may tick', () => {
  const d=setup(new Map([['globerun_newgame_at','100']]));
  runClock(d);
  d.run(`
    app.mode='driving'; app.runTour=currentTourId(); app.cityLoading=true;
    let frames=0; PerfHUD.beginTick=()=>{frames++;throw Error('frame boundary');};
    function frame(){try{tick(1010)}catch(e){if(e.message!=='frame boundary')throw e;}}
    CloudSave._merge({newGameAt:200}); frame();
  `);
  assert.equal(d.run('frames'),0);
  d.run("app.mode='globe'; frame()");
  assert.equal(d.run('frames'),1);
});

// GATE matrix: each admission condition stops exactly the entries it should.
test('each admission condition stops exactly the entries that need it', () => {
  const entries = ['frame','interact','press','callback','write'];
  const cases = [
    // condition off                       frame interact press callback write
    ['none',        '',                    [true,true,true,true,true]],
    ['paused',      'app.paused = true',   [true,true,false,true,true]],
    ['mission card', 'ChaseBrief.open = true', [true,true,false,true,true]],
    ['graphics',    'GfxTrouble.lost = true', [false,false,false,true,true]],
    ['hidden',      'document.hidden = true', [false,false,false,true,true]],
    ['app behind',  'Gate.nativeActive = false', [false,false,false,true,true]],
    ['not owner',   "TabLock.start(); localStorage.setItem('globerun_tab_owner', 'other')", [false,false,false,false,false]],
    ['old scene',   "app.mode='driving';app.runTour=currentTourId();returnFromOldTour=()=>{app.sentBack=true;app.mode='globe';};CloudSave.newGameAt=currentTourId()+1000", [false,false,false,true,true]]
  ];
  for(const [name,off,expected] of cases) {
    // Admission of a stale frame/press cleans up the scene. Use a fresh device
    // for each entry so the first check cannot hide a missing gate in another.
    const got=entries.map(entry=>{
      const g=setup();
      g.run("app.mode='globe';app.paused=false;"+off);
      const result=g.run('Gate.'+entry+'()');
      if(name==='old scene' && ['frame','interact','press'].includes(entry)) assert.equal(g.app.sentBack,true,entry);
      return result;
    });
    assert.deepEqual(got,expected,name);
  }
});

// Intentional action releases can spend a dash. A release must still clear
// ownership even if the frame/press gate closed before its notification.
for (const source of ['keyboard','touch','mixed']) {
  for (const blocker of ['none','hidden','native','graphics','takeover']) {
    test('action release respects admission: '+source+' / '+blocker, () => {
      const local=new Map(), d=setup(local);
      d.run(`
        TabLock.start(); app.mode='driving'; app.runTour=currentTourId();
        app.paused=false; app.spawnedDashes=0;
        PhysicsArena.handleSpaceDown=silent;
        PhysicsArena.activateDashSurge=()=>{app.spawnedDashes++;};
      `);
      if(source!=='touch') d.window.fire('keydown',{code:'Space'});
      if(source!=='keyboard') d.jump('down',7);
      d.run('PhysicsArena.secondPressArmed=true');
      // No focus/storage/context-loss notification has been delivered yet.
      if(blocker==='hidden') d.run('document.hidden=true');
      if(blocker==='native') d.run('Gate.nativeActive=false');
      if(blocker==='graphics') d.run('GfxTrouble.lost=true');
      if(blocker==='takeover') { const b=setup(local); b.run('TabLock.start()'); }
      if(source!=='touch') d.window.fire('keyup',{code:'Space'});
      if(source!=='keyboard') d.jump('up',7);
      assert.equal(d.app.spawnedDashes,blocker==='none'?1:0);
      assert.equal(!!d.app.keys.space,false);
      assert.equal(!!d.app.touch.action,false);
      assert.equal(d.run('PhysicsArena.secondPressArmed'),false);
      assert.equal(d.run('DrivingInput.jump.size'),0);
    });
  }
}

// Presses can immediately jump, dash or skip a cutscene before the next RAF.
// The cloud reset's cleanup timer is still queued in this fixture.
for(const incoming of [99,100,200]) {
  for(const source of ['key','touch','gas','steer']) {
    test('gameplay press belongs to current scene: '+source+' / '+incoming, () => {
      const d=setup(new Map([['globerun_newgame_at','100']]));
      runClock(d);
      d.run(`
        app.mode='driving'; app.phase='chase'; app.runTour=currentTourId();
        app.activeCity=GLOBE_CITIES[0]; app.paused=false;
        app.actionCount=0; PhysicsArena.handleSpaceDown=()=>app.actionCount++;
        returnToEarthGlobe=()=>{DrivingInput.reset();app.mode='globe';};
        CloudSave._merge({newGameAt:${incoming}});
      `);
      if(source==='key') d.window.fire('keydown',{code:'Space'});
      if(source==='touch') d.jump('down',8);
      if(source==='gas') d.run('DrivingInput.gasDown(8)');
      if(source==='steer') d.run("DrivingInput.steerSet(8,'left',true)");
      const accepted=source==='gas'?d.app.touch.up:source==='steer'?d.app.touch.left:d.app.actionCount===1;
      assert.equal(!!accepted,incoming<=100);
      if(incoming>100) assert.equal(d.app.mode,'globe');
    });
  }
}

for(const source of ['esc','back']) {
  for(const blocker of ['none','hidden','native','graphics','takeover']) {
    test('menu resume requires foreground ownership: '+source+' / '+blocker, () => {
      const local=new Map(), d=setup(local);
      d.run("TabLock.start();app.mode='driving';app.runTour=currentTourId();openOptionsModal()");
      if(blocker==='hidden') d.run('document.hidden=true');
      if(blocker==='native') d.run('Gate.nativeActive=false');
      if(blocker==='graphics') d.run('GfxTrouble.lost=true');
      if(blocker==='takeover') { const b=setup(local); b.run('TabLock.start()'); }
      d[source]();
      assert.equal(d.app.paused,blocker!=='none');
      assert.equal(d.get('optionsModal').classList.contains('hidden'),blocker==='none');
    });
  }
}

for(const blocker of ['none','hidden','native','graphics','takeover']) {
  test('difficulty key cannot begin a game outside admission: '+blocker, () => {
    const local=new Map(), d=setup(local);
    d.run("TabLock.start();app.mode='globe';app.starts=0;GameMode.ask(()=>app.starts++)");
    if(blocker==='hidden') d.run('document.hidden=true');
    if(blocker==='native') d.run('Gate.nativeActive=false');
    if(blocker==='graphics') d.run('GfxTrouble.lost=true');
    if(blocker==='takeover') { const b=setup(local); b.run('TabLock.start()'); }
    d.window.fire('keydown',{code:'Enter',key:'Enter'});
    assert.equal(d.app.starts,blocker==='none'?1:0);
  });
}
for(const event of ['keydown','pointerdown']) {
  test('Grand Prix intro cannot be skipped by an input from a hidden page: '+event, () => {
    const d=grandPrixIntro();
    d.run('document.hidden=true');
    d.window.fire(event,{code:'Space',key:' '});
    assert.equal(d.app.banners,0);
    assert.equal(d.app.mode,'gpIntro');
    d.run('document.hidden=false');
    d.window.fire(event,{code:'Space',key:' '});
    assert.equal(d.app.banners,1);
  });
  test('final duel break cannot be skipped by an input from a hidden page: '+event, () => {
    const d=terminalFrame();
    d.run(`
      FinalDuel.b=world.boss; FinalDuel.breakHit={ux:1,uz:0};
      FinalDuel._clearHazards=FinalDuel._legRest=FinalDuel._hud=silent;
      FinalDuel._beginBreak(); FinalDuel.so.t=2; document.hidden=true;
      var originalBreakStart=FinalDuel.so.t0;
    `);
    d.window.fire(event,{code:'Space',key:' '});
    assert.equal(d.run('FinalDuel.so.t0'),d.run('originalBreakStart'));
    d.run('document.hidden=false');
    d.window.fire(event,{code:'Space',key:' '});
    assert.notEqual(d.run('FinalDuel.so.t0'),d.run('originalBreakStart'));
  });
  test('title cannot be started by an input from a hidden page: '+event, () => {
    const d=setup();
    d.run("app.mode='globe';TitleIntro.begin();document.hidden=true");
    if(event==='pointerdown')d.get('titleIntro').fire(event);
    else d.window.fire(event,{code:'Enter',key:'Enter'});
    assert.equal(d.run('TitleIntro.stage'),0);
    d.run('document.hidden=false');
    if(event==='pointerdown')d.get('titleIntro').fire(event);
    else d.window.fire(event,{code:'Enter',key:'Enter'});
    assert.equal(d.run('TitleIntro.stage'),1);
  });
}

test('story skip cannot mark progress or continue a stage from a hidden page', () => {
  const d=setup();
  d.run("app.mode='globe';app.storyStarts=0; Story.play('opening',()=>app.storyStarts++);document.hidden=true");
  d.get('storyPlayer').querySelector('.sp-skip').fire('click',{stopPropagation(){}});
  assert.equal(d.app.storyStarts,0);
  assert.equal(d.run("Story.seen('opening')"),false);
  d.run('document.hidden=false');
  d.get('storyPlayer').querySelector('.sp-skip').fire('click',{stopPropagation(){}});
  assert.equal(d.app.storyStarts,1);
  assert.equal(d.run("Story.seen('opening')"),true);
});

// Exercise the actual listener registration from the two 3D ceremonies,
// isolating only their scene construction (canvas/GL resources).
for(const event of ['keydown','pointerdown']) {
  test('Grand Prix podium skip uses shared admission: '+event,()=>{
    const d=setup();
    d.run(`
      app.runTour=currentTourId(); app.podiumEnds=0;
      GrandPrix._pod={t:1}; GrandPrix._endCeremony=()=>app.podiumEnds++;
      (function(){
        ${section("app.mode = 'gpPodium';\n        const skip", '\n      },')}
      }).call(GrandPrix);
      document.hidden=true;
    `);
    d.window.fire(event,{code:'Space',key:' '}); assert.equal(d.app.podiumEnds,0);
    d.run('document.hidden=false');
    d.window.fire(event,{code:'Space',key:' '}); assert.equal(d.app.podiumEnds,1);
  });
  test('final duel standoff skip uses shared admission: '+event,()=>{
    const d=setup();
    d.run(`
      app.mode='duelStandoff';app.runTour=currentTourId();
      FinalDuel.so={t:2,t0:performance.now()};
      (function(){
        const cap=document.createElement('div');
        ${section("cap.className = ''; cap.innerHTML = '';", '        return true;')}
      }).call(FinalDuel);
      var standoffStart=FinalDuel.so.t0;document.hidden=true;
    `);
    d.window.fire(event,{code:'Space',key:' '});assert.equal(d.run('FinalDuel.so.t0'),d.run('standoffStart'));
    d.run('document.hidden=false');
    d.window.fire(event,{code:'Space',key:' '});assert.notEqual(d.run('FinalDuel.so.t0'),d.run('standoffStart'));
  });
}
test('difficulty START click cannot start a game from a hidden page',()=>{
  const d=setup();
  d.run("app.mode='globe';app.starts=0;GameMode.ask(()=>app.starts++);document.hidden=true");
  d.get('modeModal').querySelector('[data-gm-go]').click();
  assert.equal(d.app.starts,0);
  d.run('document.hidden=false');
  d.get('modeModal').querySelector('[data-gm-go]').click();
  assert.equal(d.app.starts,1);
});
test('story tap cannot advance a hidden story but a visible tap can',()=>{
  const d=setup();
  d.run("app.mode='globe';Story.play('opening',silent);document.hidden=true");
  d.get('storyPlayer').fire('click',{target:{closest:()=>null}});
  assert.equal(d.run('Story.idx'),0);
  d.run('document.hidden=false');
  d.get('storyPlayer').fire('click',{target:{closest:()=>null}});
  assert.equal(d.run('Story.idx'),1);
});

// Narrative overlays are scene-owned, while their seen flags are tour-owned.
// Exercise all scenes, not just the opening and the final-duel introduction.
for (const scene of ['opening','rings','escape','escape_after','final','ending']) {
  for (const boundary of ['newRun','newTour','same scope']) {
    test('story '+scene+' timer/overlay on '+boundary, () => {
      const d=setup(); runClock(d);
      d.run('app.continues=0; SoundStudio.muted=true; Story.play("'+scene+'",()=>app.continues++)');
      if(boundary!=='same scope') {
        d.run('TourScope.'+boundary+'()');
        assert.equal(d.run('Story.active'),false);
        assert.ok(d.get('storyPlayer').classList.contains('hidden'));
      }
      d.run('advanceResourceClock(120000)');
      assert.equal(d.app.continues,boundary==='same scope'?1:0);
      assert.equal(d.run('Story.seen("'+scene+'")'),boundary==='same scope');
    });
  }
}
for (const boundary of ['newRun','newTour','takeover','same scope']) {
  for (const state of ['pending','playing']) {
    test('story voice '+state+' on '+boundary,async()=>{
      const d=voiceFixture(); runClock(d);
      if(boundary==='takeover') d.run('TabLock.start()');
      d.run('Story.play("rings",silent)');
      if(state==='playing'){d.run('resolveVoice(0,"old")');await voiceSettled();}
      if(boundary==='takeover') {
        // Simulate a newer claim without delivering the storage event first.
        d.run('TabLock._raw.set(TabLock.KEY,JSON.stringify({id:"new-owner"}))');
      } else if(boundary!=='same scope') d.run('TourScope.'+boundary+'()');
      if(state==='pending'){d.run('resolveVoice(0,"old")');await voiceSettled();}
      if(boundary==='takeover' && state==='playing') {
        d.run('advanceResourceClock(2300)');
        assert.equal(d.run('TabLock.inactive'),true);
        assert.equal(d.run('Story.idx'),0);
      }
      if(state==='pending') assert.deepEqual(Array.from(d.run('played')),boundary==='same scope'?['old']:[]);
      else if(boundary!=='same scope' && boundary!=='takeover') assert.deepEqual(Array.from(d.run('stopped')),['old']);
    });
  }
}
for (const scene of ['opening','rings','escape','escape_after','final','ending']) {
  test('story '+scene+' cannot advance after an undelivered takeover',()=>{
    const local=new Map(), a=setup(local); runClock(a);
    a.run('TabLock.start(); SoundStudio.muted=true; app.continues=0; Story.play("'+scene+'",()=>app.continues++)');
    const b=setup(local); b.run('TabLock.start()');
    a.run('advanceResourceClock(120000)');
    assert.equal(a.app.continues,0);
    assert.equal(a.run('Story.seen("'+scene+'")'),false);
    assert.equal(a.run('Story.idx'),0);
    assert.equal(a.run('TabLock.inactive'),true);
  });
}
for (const controller of ['JourneyRecap','EndingTour']) {
  for(const boundary of ['newRun','newTour','takeover','same scope']) {
    test(controller+' pending continuation on '+boundary,()=>{
      const local=new Map(), d=endingFlowFixture(local); runClock(d);
      if(boundary==='takeover')d.run('TabLock.start()');
      d.run(controller+'.play(resumeEnding)');
      if(controller==='EndingTour')d.run('EndingTour.finish()');
      if(boundary==='takeover'){const b=setup(local);b.run('TabLock.start()');}
      else if(boundary!=='same scope')d.run('TourScope.'+boundary+'()');
      d.run('advanceResourceClock(30000)');
      assert.equal(d.app.continues,boundary==='same scope'?1:0);
      if(boundary==='newRun'||boundary==='newTour')assert.ok(d.get(controller==='EndingTour'?'endingTour':'journeyRecap').classList.contains('hidden'));
    });
  }
}
for(const controller of ['JourneyRecap','EndingTour']) {
  test(controller+' hidden page cannot skip the ending',()=>{
    const d=endingFlowFixture(); runClock(d);
    d.run(controller+'.play(resumeEnding); document.hidden=true');
    const button=d.get(controller==='EndingTour'?'endingTour':'journeyRecap').querySelector(controller==='EndingTour'?'.et-skip':'.jr-go');
    button.click();
    assert.equal(d.app.continues,0);
    if(controller==='EndingTour')assert.equal(d.run('EndingTour.active'),true);
    d.run('document.hidden=false');button.click();d.run('advanceResourceClock(1000)');
    assert.equal(d.app.continues,1);
  });
}
test('ending city build permission is revoked before old tab receives its storage event',async()=>{
  const local=new Map(), d=endingFlowFixture(local);
  d.run(`TabLock.start(); WinClips.get=async()=>null;
    buildCityOpenWorld=(city,alive)=>{app.allowed=alive;return new Promise(()=>{});};
    FinalDuel.cleanup=CityEvents.reset=StageFlow.abort=BonusRunner.abort=syncLiveCityWeatherAndTime=pickMount=silent;
    EndingTour.play(resumeEnding);flushRadio();`);
  await voiceSettled();
  assert.equal(d.app.allowed(),true);
  const b=setup(local);b.run('TabLock.start()');
  assert.equal(d.app.allowed(),false);
});
test('opening freeze skip cannot launch a city while backgrounded',()=>{
  const d=setup();
  d.run(`Chapter._build=silent;Chapter.shell={};Chapter.cover=0;FreezeCine._flakes=FreezeCine._sound=silent;app.continues=0;FreezeCine.play(()=>app.continues++);document.hidden=true`);
  const skip=d.get('freezeCineSkip');
  skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,0);
  assert.equal(d.run('FreezeCine.active'),true);
  d.run('document.hidden=false');skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,1);
});

// Exercise actual registered (including dynamically rendered) DOM handlers.
for (const blocker of ['none','hidden','native','graphics','takeover']) {
  const block = d => {
    if (blocker === 'hidden') d.run('document.hidden=true');
    if (blocker === 'native') d.run('Gate.nativeActive=false');
    if (blocker === 'graphics') d.run('GfxTrouble.lost=true');
    if (blocker === 'takeover') d.run("TabLock.start(); localStorage.setItem(TabLock.KEY,'other')");
  };
  for (const id of ['optResumeBtn','launchOpenWorldBtn','lobbyTrainingBtn','lobbyDriveBtn','trainingSkipBtn','trainingGoBtn','trainingLobbyBtn','skipReplayBtn','transitRetryBtn','transitGlobeBtn','coachSkipBtn','mpPrev','mpNext']) {
    test('menu action click respects Gate: '+id+' / '+blocker, () => {
      const d=setup();
      d.run(`
        app.mode='globe'; app.paused=true;
        let actions=0; const acted=()=>actions++;
        openOptionsModal=closeOptionsModal=acted;
        TrainingRun.launchFromLobby=TrainingRun.start=TrainingRun.skip=TrainingRun.goPickCity=TrainingRun.retrain=acted;
        startCityDrive=finishHighlightReplayToPoster=StageTransit.requestAbort=CoachTutorial.skip=MountPick.step=acted;
        ${section("document.getElementById('lobbyOptionsBtn').addEventListener", 'const introSkip')}
        ${section("document.getElementById('launchOpenWorldBtn').addEventListener", 'const optCam')}
        ${section("const tcRetry = document", '// Touch devices drive')}
        ${section("document.getElementById('mpPrev').addEventListener", "    SoundStudio.loadCityMusicManifest")}
      `);
      block(d);
      d.get(id).fire('click',{stopPropagation(){}});
      assert.equal(d.run('actions'),blocker==='none'?1:0);
    });
  }
  test('rendered garage buy click respects Gate: '+blocker, () => {
    const d=garageLobby(new Map());
    d.run(`
      app.cityStars={seoul:3,tokyo:3}; savePbRecords();
      const quote={dataset:{kind:'slot',id:'body',level:'0'}};
      document.querySelectorAll=selector=>selector==='#shopModal .si-buy'?[quote]:[];
      StarShop.open();
    `);
    block(d);
    d.run('quote.onclick()');
    assert.equal(d.run('Parts.lv("body")'),blocker==='none'?1:0);
  });
  test('rendered mount confirm click respects Gate: '+blocker, () => {
    const d=setup();
    d.run(`
      app.mode='mountPick'; app.runTour=currentTourId();
      const row=document.getElementById('mountPick').querySelector('[data-mp-row]');
      document.querySelector=()=>row;
      MountPick.affinity=()=>null; MountPick.ids=['car']; let confirms=0;
      MountPick.confirm=()=>confirms++;
      MountPick._buildRow();
    `);
    block(d);
    d.run("row.querySelector('#mpGo').click()");
    assert.equal(d.run('confirms'),blocker==='none'?1:0);
  });
}

// The real city builder is run-owned, not page-owned. A new run must
// terminate each asynchronous loading phase before the old I/O completes.
for (const phase of ['map','monster','landmark']) {
  test('city builder releases a pending '+phase+' phase on a run boundary',async()=>{
    const app={starts:0}, banner=element(), THREE=require(path.join(root,'vendor/three.min.js'));
    let resolveOld;
    const pending=new Promise(resolve=>{resolveOld=resolve;});
    const ctx=vm.createContext({
      THREE,Tex:{},cityWorldGroup:new THREE.Group(),app,world:{},mapRotRad:0,
      InstanceMirror:{reset(){app.starts++;}},PhysicsArena:{resetCityPhysics(){}},
      LiveAtmosphere:{resetCity(){}},disposeCityObjects(){},getEffectiveCityAttractions:()=>[],
      getEffectiveBossSpec:()=>({}),buildDistantHorizonPanorama(){},
      document:{getElementById:()=>banner},
      MonsterModelVault:{keepOnly(){},ensureMany:()=>phase==='monster'?pending:Promise.resolve()},
      fetchRealOsmOpenWorld:()=>phase==='map'?pending:Promise.resolve(null),
      LandmarkVault:{ensureCity:()=>phase==='landmark'?pending:Promise.resolve()},
      VehicleVault:{ensureCity:()=>Promise.resolve()},CityKit:{ensureCity:()=>Promise.resolve()}
    });
    vm.runInContext(section('const TourScope = {','// A tab opened as a standby page'),ctx);
    const fn=section('async function buildCityOpenWorld(','let rawNodes =');
    const result=vm.runInContext(fn+'app.populated=true; }\n buildCityOpenWorld({id:"test"})',ctx);
    let settled=false; result.then(()=>{settled=true;});
    await new Promise(r=>setImmediate(r));
    assert.equal(app.starts,1);
    assert.equal(settled,false);
    assert.equal(banner.classList.contains('hidden'),false);
    vm.runInContext('TourScope.newRun()',ctx);
    await new Promise(r=>setImmediate(r));
    assert.equal(settled,true);
    assert.equal(banner.classList.contains('hidden'),true,'old run owns loading banner');
    // A fresh run may show its own banner before old I/O completes.
    banner.classList.remove('hidden');
    assert.ok(!app.populated);
    resolveOld(null); await result;
    assert.equal(banner.classList.contains('hidden'),false,'late old completion must not hide new banner');
    assert.ok(!app.populated);
  });
}

// ---------------------------------------------------------------------------------------------
// Building walls, landmark walls, the podium's sound and the animal mounts' legs.
// ---------------------------------------------------------------------------------------------
function wallFrame(fromX, toX, speed, fromZ = 0, toZ = 0) {
  const app = {px:toX, pz:toZ, py:0, speed, heading:Math.PI/2, mode:'driving'};
  const ctx = vm.createContext({app, world:{}, FeelFX:{scrape(){}}, SoundStudio:{playCurbSuspensionThump(){}}, FXPool:{spawnBurst(){}}});
  vm.runInContext(`const PhysicsArena = {${section('registerBuildingBox(cx, cz, w, d, h, opt) {', 'spawnSinglePropAt(')}
    buildings:[], buildingGrid:{}, collisionCooldown:9, vx:${speed}, vz:0, impVx:0, impVz:0, wallX:${fromX}, wallZ:${fromZ},
    halted:()=>false, losePlayerHearts(){}, addImpactFeedback(){} };
    // A 4 m deep block across the road, from x = 10 to x = 14.
    PhysicsArena.registerBuildingBox(12, 0, 4, 40, 20, {poly:[10,-20, 14,-20, 14,20, 10,20]});
    function wallStep() { const dt = 0.05, pRad = 1.25; ${section('// 4. Building Wall Collision', 'const longAccel = (app.speed - this.prevSpeed)')} }
    wallStep.call(PhysicsArena);`, ctx);
  return app;
}
test('a dash cannot carry the mount through a building in one frame', () => {
  // 100 m/s at 20 fps moves 5 m a frame: from in front of the wall to past it.
  for (const to of [12.5, 16]) {
    const app = wallFrame(8, to, 100);
    assert.ok(app.px <= 10 - 1.25 + 0.2, 'stopped on the near side, not at ' + app.px);
  }
  // Driving away from a wall, or a teleport (a respawn) far beyond the velocity, is not swept.
  assert.equal(wallFrame(30, 33, 60).px, 33);
  assert.equal(wallFrame(8, 40, 0).px, 40);
  // Gliding along the wall face keeps the whole run along it.
  const glide = wallFrame(10 - 1.33, 10 - 1.1, 60, 0, 2.9);
  assert.ok(Math.abs(glide.pz - 2.9) < 1e-9 && glide.px <= 10 - 1.25, 'slides on: ' + glide.px + ',' + glide.pz);
});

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

test('pieces too small or too flat to show in the shadow map stop casting; the rest keep their shadow', () => {
  const root = path.resolve(__dirname, '../../src');
  const sb = fs.readFileSync(path.join(root, '05j_static_batcher.js'), 'utf8');
  const code = sb.slice(sb.indexOf('    const ShadowCasters = {'), sb.indexOf('    window.ShadowCasters = ShadowCasters;'));
  const THREE = require(path.resolve(__dirname, '../../vendor/three.min.js'));
  const SC = vm.runInNewContext(code + '; ShadowCasters', { THREE });
  const mk = (w, h, d, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.position.y = y; m.castShadow = true; return m; };
  const g = new THREE.Group();
  const bolt = mk(0.1, 0.1, 0.2, 1), pad = mk(4, 0.1, 6, 0.05), body = mk(1.6, 0.5, 3.5, 0.6), pole = mk(0.2, 6, 0.2, 3), sign = mk(2, 0.1, 1, 3);
  const big = new THREE.Group(); big.scale.setScalar(4); const scaledBolt = mk(0.1, 0.1, 0.2, 1); big.add(scaledBolt);
  g.add(bolt, pad, body, pole, sign, big);
  assert.equal(SC.trim(g), 2);
  assert.ok(!bolt.castShadow && !pad.castShadow, 'a bolt and a pad on the ground cast none');
  assert.ok(body.castShadow && pole.castShadow && sign.castShadow, 'a car body, a pole and a raised sign keep theirs');
  assert.ok(scaledBolt.castShadow, 'size is judged in the world, after the model scale');
  const boot = fs.readFileSync(path.join(root, '06_live_api_gameloop_bootstrap.js'), 'utf8');
  assert.match(boot, /playerRoot\.traverse\(\(ch\) => \{ if \(ch\.isMesh\) ch\.castShadow = !ch\.userData\.noShadow; \}\);\n\s*try \{ ShadowCasters\.trim\(playerRoot\); \}/);
  assert.match(fs.readFileSync(path.join(root, '05_openworld_signs_agents_items.js'), 'utf8'), /ShadowCasters\.trim\(cityWorldGroup\)[\s\S]{0,200}StaticBatcher\.merge\(/, 'trimmed before the city is batched');
  assert.match(fs.readFileSync(path.join(root, '03_textures_globe_mascots.js'), 'utf8'), /lug\.userData\.noShadow = true/);
});

test('the chase camera stops in front of a building between it and the car', () => {
  const boot = fs.readFileSync(path.resolve(__dirname, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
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
  const boot = fs.readFileSync(path.resolve(__dirname, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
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

test('hits are sized by one feedback tier table, in proportion, with short capped freezes', () => {
  const d = setup();
  d.run(`
    FeelFX.vibrate = silent; var seen = {};
    for (const t of ['light', 'medium', 'heavy', 'finisher']) {
      PhysicsArena.camTrauma = 0; PhysicsArena.hitStopTimer = 0; FeelFX.rollTrauma = 0;
      FeelFX.feedback(t);
      seen[t] = { trauma: PhysicsArena.camTrauma, roll: FeelFX.rollTrauma, stop: PhysicsArena.hitStopTimer };
    }
    PhysicsArena.hitStopTimer = 0; PhysicsArena.freeze(0.3); var capped = PhysicsArena.hitStopTimer;
    PhysicsArena.freeze(0.05); var kept = PhysicsArena.hitStopTimer;
  `);
  const seen = d.run('seen'), order = ['light', 'medium', 'heavy', 'finisher'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(seen[order[i]].trauma > seen[order[i - 1]].trauma, 'shake grows with the tier');
    assert.ok(seen[order[i]].stop >= seen[order[i - 1]].stop, 'and so does the freeze');
  }
  assert.equal(seen.light.stop, 0, 'a light bump never freezes play');
  assert.ok(seen.finisher.stop <= 0.15);
  assert.equal(d.run('capped'), 0.15, 'a freeze is capped at 0.15 s');
  assert.equal(d.run('kept'), 0.15, 'a shorter one does not cut a running freeze short');
  // the game's hit events go through it
  const fx = fs.readFileSync(path.resolve(__dirname, '../../src/05b_render_fx_and_feel.js'), 'utf8');
  for (const ev of ['impact(x, y, z, mag, colorStr) {', 'bossHit(b, x, y, z, isSuper, isFinal) {', 'hurt(amount) {'])
    assert.match(fx.slice(fx.indexOf(ev), fx.indexOf(ev) + 300), /this\.feedback\(/, ev);
});

test('a freeze is set only through PhysicsArena.freeze', () => {
  const files = fs.readdirSync(path.resolve(__dirname, '../../src')).filter((f) => f.endsWith('.js') && !f.startsWith('01b'));
  const writes = [];
  for (const f of files) {
    const text = fs.readFileSync(path.resolve(__dirname, '../../src', f), 'utf8');
    for (const m of text.matchAll(/[^\n]*hitStopTimer\s*(=|\+=)(?!=)[^\n]*/g)) writes.push(f + ': ' + m[0].trim());
  }
  // freeze() itself, and the resets at a stage start and a run boundary
  assert.deepEqual(writes.filter((w) => !/freeze\(sec\)|hitStopTimer = 0;/.test(w)), [], writes.join('\n'));
});

test('camera shake is smooth, laid on after the follow, and scaled down by the comfort option', () => {
  const boot = fs.readFileSync(path.resolve(__dirname, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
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

test('music dips are held together: a short hit dip never lets the music up under a voice line', () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../../src/02_wasm_and_audio.js'), 'utf8');
  const a = code.indexOf('      duckMusic(depth, holdSec) {'), b = code.indexOf('      _makeNoiseBuffers() {');
  // a gain param that records its schedule and can be read back at any time
  const param = { ev: [], cancelAndHoldAtTime(t) { this.ev = this.ev.filter((e) => e.t < t); }, setTargetAtTime(v, t) { this.ev.push({ v, t }); },
    at(t) { let v = 1; for (const e of this.ev) if (e.t <= t + 1e-9) v = e.v; return v; } };
  const S = vm.runInNewContext(`({ ctx: { currentTime: 0 }, musicDuck: { gain: null }, ${code.slice(a, b)} })`, {});
  S.musicDuck.gain = param;
  S.duckMusic(0.55, 3);            // a voice line, 3 s
  S.ctx.currentTime = 1; S.duckMusic(0.3, 0.2);   // a hit 1 s in, 0.2 s
  assert.ok(Math.abs(param.at(1.1) - 0.45) < 1e-9, 'the hit does not lift the voice dip');
  assert.ok(Math.abs(param.at(2) - 0.45) < 1e-9, 'still under the voice after the hit dip ends');
  assert.equal(param.at(3.1), 1, 'full volume after the voice line');
  S.ctx.currentTime = 4; S.duckMusic(0.2, 1); S.ctx.currentTime = 4.2; S.duckMusic(0.7, 0.3);
  assert.ok(Math.abs(param.at(4.3) - 0.3) < 1e-9, 'a deeper short dip goes deeper');
  assert.ok(Math.abs(param.at(4.6) - 0.8) < 1e-9, 'then back to the longer, lighter dip');
  S._releaseDucks();
  assert.equal(param.at(5), 1, 'a run boundary ends every dip');
});

test('the same sound started many times at once is capped; spread over time it is not', () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../../src/02b_sfx_bank.js'), 'utf8');
  const a = code.indexOf('      STACK: 3,'), b = code.indexOf('      play(name, opts) {');
  const B = vm.runInNewContext(`({ ${code.slice(a, b)} })`, {});
  const burst = [0, 0.001, 0.002, 0.003, 0.004].map((t) => B._stackOk('hit', t));
  assert.deepEqual(burst, [true, true, true, false, false]);
  assert.equal(B._stackOk('other', 0.004), true, 'per sound');
  const seq = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map((t) => B._stackOk('hit', t));
  assert.ok(seq.every(Boolean), 'a sequence plays in full');
  assert.match(code, /if \(!this\._stackOk\(name, t\)\) return null;/);
});

test('the podium silences the race and plays its own music, then the city track comes back', () => {
  const played = [];
  const media = (name) => ({ name, paused: true, ended: false, volume: 0, src: '', listeners: {},
    play() { this.paused = false; played.push(this.name + ':' + this.src); return Promise.resolve(); },
    pause() { this.paused = true; }, addEventListener(t, f) { this.listeners[t] = f; } });
  const ctx = vm.createContext({ Audio: function () { return media('podium'); }, TourScope: {cancel(){}}, document: {getElementById: () => null} });
  vm.runInContext(`globalThis.S = { bgmMode:'combat', muted:false, bgmOn:true, silenceBgm:false, voicePlayers:{}, _musicFile:(n)=>n,
    _releaseLegacyDuck(){}, _releaseDucks(){}, ${section('switchBgmMode(mode) {', '_showCommentarySubtitle(')}
    ${section('stopRunVoice(all = false) {', '_releaseLegacyDuck() {')} };`, ctx);
  const S = ctx.S; S.audioEl = media('city'); S.endingAudioEl = media('ending'); S.audioEl.paused = false;
  S.playPodiumTheme(true);
  assert.equal(S.audioEl.paused, true, 'the race track pauses');
  assert.equal(S._podiumEl.paused, false);
  assert.match(S._podiumEl.src, /podium_win\.mp3$/);
  S._podiumEl.ended = true; S._podiumEl.paused = true; S._podiumEl.listeners.ended();
  assert.equal(S.bgmMode, 'combat'); assert.equal(S.audioEl.paused, false, 'the city track resumes');
  S.playPodiumTheme(false);
  assert.match(S._podiumEl.src, /podium\.mp3$/);
  S.stopRunVoice(false);   // a run boundary (retry, next flight) ends it
  assert.equal(S.bgmMode, 'combat'); assert.equal(S._podiumEl.paused, true);
  // The ceremony starts the music, and the podium frame turns the engine and road loops off.
  assert.match(section('ceremony(done) {', 'updateCeremony(dt) {'), /SoundStudio\.playPodiumTheme\(place === 1\)/);
  const calls = [];
  const fctx = vm.createContext({ app: {mode:'gpPodium', mountId:'car'}, rawDt: 0.05,
    SoundStudio: {updateFrame: (...a) => calls.push(a)}, GrandPrix: {updateCeremony(){}}, FXPool: {update(){}},
    renderSpeedStreaksAndPopups(){}, presentFrame(){} });
  vm.runInContext(`(function () { ${section("if (app.mode === 'gpPodium') {", "if (app.mode === 'bridgeFallCam') {")} })()`, fctx);
  assert.equal(calls.length, 1); assert.equal(calls[0][5], false, 'driving audio is off under the ceremony');
});

test('an animal mount strides through the takedown instead of gliding on still legs', () => {
  const legs = [0, 1, 2, 3].map(() => ({rotation:{x:0}}));
  const node = () => ({ position:{x:0, y:0, z:0, set(x, y, z) { this.x = x; this.y = y; this.z = z; }}, rotation:{x:0, y:0, z:0, set(x, y, z) { this.x = x; this.y = y; this.z = z; }} });
  const app = { mode:'finalTakedownCam', mountId:'hippo', px:0, pz:0, heading:0, takedownYaw:0, takedownCamElapsed:0.1, takedownCamDuration:5.65,
    takedownImpactX:0, takedownImpactZ:22, takedownPlayerStartX:0, takedownPlayerStartZ:0, takedownBossStartX:0, takedownBossStartZ:30, matrixRings:[], lang:'ko' };
  const ctx = vm.createContext({ app, world:{boss:null}, playerRoot:node(), mountMeshes:{hippo:{userData:{legs, phase:0}}},
    PhysicsArena:{wallAt:()=>false}, MOUNTS:{hippo:{radius:1.5}},
    camera:{fov:52, position:node().position, lookAt(){}, updateProjectionMatrix(){}}, document:{getElementById:()=>null},
    SoundStudio:{updateFrame(){}}, FXPool:{update(){}, spawnDriftPuff(){}}, updateBossProjectilesAndFlyingArmor(){},
    renderSpeedStreaksAndPopups(){}, presentFrame(){}, finishHighlightReplayToPoster(){}, Math });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../src/02_wasm_and_audio.js'), 'utf8').match(/function followK\([\s\S]*?\n    \}/)[0], ctx);
  vm.runInContext(`${section('const MountGait = {', '// Item box roulette')}
    function frame(rawDt) { ${section("if (app.mode === 'finalTakedownCam') {", "if (app.mode === 'highlightReplay') {")} }`, ctx);
  const seen = new Set();
  for (let i = 0; i < 12; i++) { vm.runInContext('frame(0.05)', ctx); seen.add(legs[0].rotation.x.toFixed(3)); }
  assert.ok(app.pz > 1, 'the charge moves the mount');
  assert.ok(seen.size > 6 && Math.max(...[...seen].map(Number).map(Math.abs)) > 0.1, 'the legs swing with the charge');
  assert.notEqual(Math.sign(legs[0].rotation.x), Math.sign(legs[1].rotation.x) || 2, 'left and right legs alternate');
  // Standing still, the legs settle back under the body.
  for (let i = 0; i < 40; i++) vm.runInContext("MountGait.animate('hippo', 0.05, 0)", ctx);
  assert.ok(Math.abs(legs[0].rotation.x) < 0.01);
});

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

for (const kind of ['bubble','sonic','banana','oil']) for(const end of ['expire','reset','grandprix cleanup']) {
  test('attack GPU resources: '+kind+' '+end,()=>{
    const d=attackResources();
    d.run(`
      MonsterKit.fireSpecial(attackBoss,'${kind}');
      watchAttack(MonsterKit.hazards.flatMap(h=>[h.mesh,h.ring]), Object.values(MonsterKit._peel||{}));
      if('${end}'==='expire') MonsterKit.update(20);
      else if('${end}'==='reset') MonsterKit.reset();
      else GrandPrix.cleanup();
    `);
    assert.equal(d.run('MonsterKit.hazards.length'),0);
    assert.equal(d.run('cityWorldGroup.children.length'),0,'warning rings must also leave on reset');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}
test('one expired banana retires only its own warning, not another banana or the shared peel',()=>{
  const d=attackResources();
  d.run(`
    MonsterKit.fireSpecial(attackBoss,'banana');
    var first=MonsterKit.hazards[0], second=MonsterKit.hazards[1];
    watchAttack([first.mesh,first.ring],Object.values(MonsterKit._peel));
    first.life=0; MonsterKit.update(.01);
  `);
  assert.equal(d.run('second.mesh.parent===cityWorldGroup&&second.ring.parent===cityWorldGroup'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for(const kind of ['barrage','throw','tailwall','web']) for(const end of ['expire','reset']) {
  test('signature GPU resources: '+kind+' '+end,()=>{
    const d=attackResources();
    d.run(`
      MonsterSignature.exec(attackBoss,'${kind}',null);
      watchAttack(MonsterSignature.marks.concat(MonsterSignature.hazards).flatMap(h=>[h.mesh,h.shell]));
      if('${end}'==='expire') MonsterSignature.update(20); else MonsterSignature.reset();
    `);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['expire','cleanup']) {
  // The escape's attack meshes are the leap's landing circle, shadow and beam (the spikes and frost
  // roar were removed with the 2026-12 rebuild); each is released at landing and at cleanup.
  test('escape leap circle, shadow and beam GPU resources: '+end,()=>{
    const d=attackResources();
    d.run(`
      BonusEscape.b=attackBoss; attackBoss.life=null; app.heading=0; app.px=0; app.pz=0; app.speed=20;
      BonusEscape._landingSpot=()=>({x:0,z:60}); BonusEscape._hit=silent;
      BonusEscape._startLeap();
      watchAttack([BonusEscape.leap.mark,BonusEscape.leap.shadow,BonusEscape.leap.beam]);
      if('${end}'==='expire'){BonusEscape._updateLeap(1);BonusEscape._updateLeap(2);}
      else BonusEscape.cleanup();
    `);
    assert.equal(d.run('BonusEscape.leap'),null);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['expire','clear']) {
  test('duel zone and shockwave GPU resources: '+end,()=>{
    const d=attackResources();
    d.run(`
      FinalDuel.R=200; FinalDuel.cx=FinalDuel.cz=0; FinalDuel.zones=[]; FinalDuel.rings=[];
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._contactR=()=>4;
      FinalDuel._zone(0,0,5,1,false); FinalDuel._zone(10,10,5,1,true); FinalDuel._ringWave(attackBoss,0);
      watchAttack(FinalDuel.zones.flatMap(h=>[h.ring,h.w]).concat(FinalDuel.rings.map(h=>h.mesh)),
        [FinalDuel._discGeo,FinalDuel._coneGeo,FinalDuel._waveGeo,FinalDuel._wallGeo,...Object.values(FinalDuel._texs)]);
      if('${end}'==='expire'){FinalDuel._dropZone(1);FinalDuel._dropZone(0);FinalDuel._updateRings(5);}
      else FinalDuel._clearHazards();
    `);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

test('charge warning geometry is retired on normal completion',()=>{
  const d=attackResources();
  d.run(`
    app.phase='chase'; app.px=30; app.pz=0;
    MonsterKit.type=()=>MONSTER_TYPES.assault; attackBoss.life.chargeCd=0; attackBoss.stunTimer=0;
    BossNav.nearestMain=()=>null;
    MonsterKit.updateCharge(attackBoss,.01,30);
    watchAttack([attackBoss.life.charge.line]);
    MonsterKit._endCharge(attackBoss,true);
  `);
  assert.equal(d.run('attackBoss.life.charge'),null);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('escape leap landing mark is retired on abort',()=>{
  const d=attackResources();
  d.run(`
    BonusEscape.b=attackBoss;
    var mark=new THREE.Mesh(new THREE.RingGeometry(.75,1,40),new THREE.MeshBasicMaterial());
    cityWorldGroup.add(mark); BonusEscape.leap={mark};
    watchAttack([mark]); BonusEscape.cleanup();
  `);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('city rebuild before attack reset does not dispatch a second disposal',()=>{
  const d=attackResources();
  d.run(`
    MonsterKit.fireSpecial(attackBoss,'bubble'); watchAttack([MonsterKit.hazards[0].mesh]);
    disposeCityObjects(cityWorldGroup); cityWorldGroup.remove(...cityWorldGroup.children);
    MonsterKit.reset();
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for (const collects of ['none','some','all']) test('ring rush releases shared and picked-up ring resources: '+collects,()=>{
  const d=attackResources();
  d.run(`
    OpeningActionGuide.pads=[]; BonusRunner.setHud=silent;
    RingRush._goldMatcap=function(){return this._mc||(this._mc=new THREE.Texture())};
    RingRush._glintTex=function(){return this._gt||(this._gt=new THREE.Texture())};
    RingRush._chime=RingRush._whoosh=silent; FeelFX.flashColor=new THREE.Color();
    world.edges=[{len:90,name:'Road',dx:90,dz:0,ax:0,az:0,nx:0,nz:1,halfW:8}];
    RingRush.setup();
    watchAttack(RingRush.rings.map(r=>r.mesh),[RingRush._mc,RingRush._gt]);
    var n='${collects}'==='none'?0:'${collects}'==='some'?1:RingRush.rings.length;
    for(let i=0;i<n;i++){const r=RingRush.rings[i];r.got=true;RingRush.got++;RingRush.combo=1;RingRush._pickupFx(r);}
    watchAttack(RingRush.rings.map(r=>r.mesh),[RingRush._mc,RingRush._gt]);
    RingRush.cleanup();
  `);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for (const end of ['normal','abort']) test('grand prix podium props are retired on '+end,()=>{
  const d=attackResources();
  d.run(`
    var prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillText:silent,fillRect:silent})}:prevCreate(name);
    playerRoot=new THREE.Group();
    Celebration.start=silent;   // screen confetti is a DOM canvas, not a podium prop
    GrandPrix._prep(); GrandPrix.pProg=0; GrandPrix.ceremonyDone=false;
    var finished=0;
    GrandPrix.ceremony(()=>finished++);
    watchAttack([GrandPrix._pod.g,GrandPrix._pod.trophy]);
    if('${end}'==='normal') GrandPrix._endCeremony(); else GrandPrix.cleanup();
  `);
  assert.equal(d.run('finished'),end==='normal'?1:0);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
test('grand prix track decor retires instance buffers, geometry, materials and sign textures',()=>{
  const d=attackResources();
  d.run(`
    var prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillText:silent,fillRect:silent})}:prevCreate(name);
    GrandPrix._prep(); GrandPrix.decor=GrandPrix._buildDecor();cityWorldGroup.add(GrandPrix.decor);
    watchAttack([GrandPrix.decor]); var instanceDisposals=0,instanceCount=0;
    GrandPrix.decor.traverse(o=>{if(o.isInstancedMesh){instanceCount++;o.addEventListener('dispose',()=>instanceDisposals++);}});
    GrandPrix.cleanup();
  `);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  assert.equal(d.run('instanceDisposals'),d.run('instanceCount'));
});

test('duel mine cleanup after a city sweep cannot dispose a crystal twice',()=>{
  const d=attackResources();
  d.run(`
    FinalDuel.mines=[];FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
    FinalDuel._mine(1,2);watchAttack([FinalDuel.mines[0].g]);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    FinalDuel._popMine(0,false);
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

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
    FXPool.spawnShockwave=FeelFX.vibrate=SoundStudio.playHeavyMetalCrash=detachBossArmorPanelsForHp=silent;
    FinalDuel.R=180; FinalDuel.cx=FinalDuel.cz=0;
    playerRoot=new THREE.Group(); camera=new THREE.PerspectiveCamera();
    MonsterFace.tex.glow=new THREE.Texture(); ExhaustFX._tex=function(p){return this.tex[p]||(this.tex[p]=new THREE.Texture())};
  `);
  return d;
}
for (const end of ['all hits','break','swap','cleanup','city sweep']) {
  test('duel armour GPU lifetime: '+end,()=>{
    const d=duelResources();
    d.run(`
      FinalDuel._buildArmour(attackBoss);
      watchAttack(FinalDuel.armour.map(p=>p.m));
      FinalDuel._dropArmour(3,1,2);
    `);
    assert.equal(d.run('FinalDuel.armour.filter(p=>!p.gone).length'),6);
    assert.ok(d.run('[...watched.values()].every(n=>n===0)'), 'live slabs still borrow the same geometry and material');
    d.run(`
      if ('${end}'==='all hits') FinalDuel._dropArmour(6,1,2);
      if ('${end}'==='break'){FinalDuel.so={t:1,t0:performance.now(),ux:1,uz:0,side:1};FinalDuel._updateBreak(.05);}
      if ('${end}'==='swap') FinalDuel._swapToCar(attackBoss);
      if ('${end}'==='city sweep'){disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);}
    `);
    if (end !== 'cleanup') assert.deepEqual([...d.run('unreleasedAttack()')],[], 'resources retire at the transition, not at a later cleanup');
    d.run('FinalDuel.cleanup(); FinalDuel.cleanup()');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}
for (const swept of [false,true]) {
  test('duel arena and nested crown retire once, city sweep='+swept,()=>{
    const d=duelResources();
    d.run(`
      FinalDuel._ensureArena(); FinalDuel._buildCrown(attackBoss);
      watchAttack([FinalDuel.arena,FinalDuel.crown]);
      var instanceDisposals=0,instanceCount=0;
      FinalDuel.arena.traverse(o=>{if(o.isInstancedMesh){instanceCount++;o.addEventListener('dispose',()=>instanceDisposals++);}});
      if(${swept}){disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);}
      FinalDuel.cleanup(); FinalDuel.cleanup();
    `);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    assert.equal(d.run('instanceDisposals'),d.run('instanceCount'));
    assert.equal(d.run('attackBoss.mesh.userData.chassis.children.length'),0);
  });
}
for(const model of ['titan_core','player_car','fallback']) {
  test('duel core car releases owned model buffers but not cache: '+model,()=>{
    const d=duelResources();
    d.run(`
      var template=new THREE.Group(), modelTex=new THREE.Texture();
      template.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,4), new THREE.MeshStandardMaterial({map:modelTex})));
      if('${model}'!=='fallback')MonsterModelVault.templates['${model}']=template;
      FinalDuel._swapToCar(attackBoss);
      watchAttack([FinalDuel.car],[modelTex,MonsterFace.tex.glow,ExhaustFX.geo,...Object.values(ExhaustFX.mats),...Object.values(ExhaustFX.tex)]);
      FinalDuel.cleanup(true); FinalDuel.cleanup();
    `);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    assert.equal(d.run('attackBoss.mesh.parent===cityWorldGroup && attackBoss.mesh.visible'),true);
  });
}
test('duel arena is retained for a same-scene setup, then disposed on exit',()=>{
  const d=duelResources();
  d.run(`FinalDuel._ensureArena();watchAttack([FinalDuel.arena]);var originalArena=FinalDuel.arena;FinalDuel.cleanup(true);FinalDuel._ensureArena();`);
  assert.equal(d.run('FinalDuel.arena===originalArena && [...watched.values()].every(n=>n===0)'),true);
  d.run('FinalDuel.cleanup()');
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('duel leg rig shadow material is released with the city graph',()=>{
  const d=duelResources();
  d.run(`
    var sculpt=new THREE.Mesh(new THREE.BoxGeometry(4,8,2,24,24,24),new THREE.MeshStandardMaterial());
    attackBoss.mesh.userData.chassis.add(sculpt);
    FinalDuel._legRig(attackBoss);
    var shadowDisposals=0;
    sculpt.customDepthMaterial.addEventListener('dispose',()=>shadowDisposals++);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    FinalDuel.cleanup();
  `);
  assert.equal(d.run('shadowDisposals'),1);
});

test('escape landing mark disposes both resources on completed leap',()=>{
  const d=attackResources();
  d.run(`
    BonusEscape.b=attackBoss;attackBoss.life=null;app.timeLeft=50;
    BonusEscape._updateAttacks=BonusEscape._pressure=silent;BonusRunner.setHud=silent;
    var mark=new THREE.Mesh(new THREE.RingGeometry(.75,1,40),new THREE.MeshBasicMaterial());
    cityWorldGroup.add(mark); BonusEscape.leap={mark,t:.9,dur:1,x0:0,z0:0,x1:20,z1:20,ahead:true};
    watchAttack([mark]);BonusEscape.update(.2,true);
  `);
  assert.equal(d.run('BonusEscape.leap'),null);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

// The retirement invariant from the transient-attack fix applies to ordinary
// boss projectiles and armor as well. Real r128 resources must be released at
// every permanent removal path; meshes borrowed from the boss must stay owned
// by the boss until the city is retired.
for (const end of ['timeout','inactive']) test('ordinary boss projectile releases resources on '+end,()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    spawnBossWeaponProjectile(attackBoss);watchAttack([world.bossProjectiles[0].mesh]);
    if('${end}'==='inactive')world.bossProjectiles[0].active=false;
    updateBossProjectilesAndFlyingArmor('${end}'==='timeout'?5:.01);
  `);
  assert.equal(d.run('world.bossProjectiles.length'),0);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
for (const hit of ['dodge skill','jump','super dash','hyper warp','damage']) test('ordinary projectile retirement on collision: '+hit,()=>{
  const d=collisionFrame('projectile',false,1000,`
    world.bossProjectiles=[];cityWorldGroup=new THREE.Group();
    spawnBossWeaponProjectile({x:0,z:4.2,y:0,yaw:0,spec:{}});
    var shot=world.bossProjectiles[0], counts=new Map();
    shot.mesh.traverse(o=>[o.geometry,o.material].filter(Boolean).forEach(r=>{counts.set(r,0);r.addEventListener('dispose',()=>counts.set(r,counts.get(r)+1));}));
    if('${hit}'==='dodge skill'){MountSkills.dodging=()=>true;MountSkills.onDodged=silent;}
    if('${hit}'==='jump')app.py=1;
    if('${hit}'==='super dash')app.superDashTimer=1;
    if('${hit}'==='hyper warp')app.hyperWarpTimer=1;
  `);
  assert.equal(d.run('world.bossProjectiles.length'),0);
  assert.equal(d.run('shot.mesh.parent'),null);
  assert.equal(d.run('[...counts.values()].every(n=>n===1)'),true);
});
test('boss shatter releases the fireball and fresh shards but leaves borrowed chassis resources alive',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    var bodyGeo=new THREE.BoxGeometry(2,2,2), bodyMat=new THREE.MeshStandardMaterial();
    var body=new THREE.Mesh(bodyGeo,bodyMat);attackBoss.mesh.add(body);cityWorldGroup.add(attackBoss.mesh);attackBoss.y=0;
    shatterBossIntoPieces(attackBoss);
    watchAttack(world.flyingArmorParts.map(h=>h.mesh).concat(world.shatterFireballs.map(h=>h.mesh)),[bodyGeo,bodyMat]);
    updateBossProjectilesAndFlyingArmor(9);
  `);
  assert.equal(d.run('world.flyingArmorParts.length+world.shatterFireballs.length'),0);
  assert.equal(d.run('cityWorldGroup.children.length'),1);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
for (const kind of ['solid','virtual shared','virtual fallback']) test('detached boss armor releases only the fragment-owned resources: '+kind,()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    var ch=new THREE.Group(), original=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());
    ch.add(original);attackBoss.mesh.add(ch);cityWorldGroup.add(attackBoss.mesh);
    attackBoss.mesh.userData.chassis=ch;attackBoss.hp=10;attackBoss.maxHp=100;
    attackBoss.mesh.userData.detachablePanels=[ '${kind}'==='solid'?{mesh:original,hpThresh:1}:{virtual:true,local:new THREE.Vector3(),mat:'${kind}'==='virtual shared'?original.material:null,hpThresh:1} ];
    detachBossArmorPanelsForHp(attackBoss,true);
    watchAttack(world.flyingArmorParts.map(h=>h.mesh),[original.material,original.geometry]);
    updateBossProjectilesAndFlyingArmor(7);
  `);
  assert.equal(d.run('world.flyingArmorParts.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
test('broken wheel borrows the source meshes and does not dispose them on retirement',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    var wheel=new THREE.Group(), tyre=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());
    wheel.add(tyre);attackBoss.mesh.add(wheel);cityWorldGroup.add(attackBoss.mesh);
    attackBoss.life.wheelRigs=[{wheel,side:1}];SparkFX.burst=BossLife._say=silent;
    BossLife._breakPart(attackBoss);
    watchAttack(world.flyingArmorParts.map(h=>h.mesh),[tyre.geometry,tyre.material]);
    updateBossProjectilesAndFlyingArmor(7);
  `);
  assert.equal(d.run('world.flyingArmorParts.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
test('staggered fresh shatter shards retain their shared material until the last borrower expires',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    attackBoss.y=0;cityWorldGroup.add(attackBoss.mesh);
    shatterBossIntoPieces(attackBoss);
    var first=world.flyingArmorParts[0], sibling=world.flyingArmorParts[1];
    var g=first.mesh.geometry, m=first.mesh.material, geoCount=0, matCount=0;
    g.addEventListener('dispose',()=>geoCount++);m.addEventListener('dispose',()=>matCount++);
    first.life=.1;FXPool.spawnDamageSmoke=silent;
    updateBossProjectilesAndFlyingArmor(.2);
  `);
  assert.equal(d.run('sibling.mesh.parent===cityWorldGroup && sibling.mesh.material===m'),true);
  assert.equal(d.run('geoCount'),1);
  assert.equal(d.run('matCount'),0);
  d.run('updateBossProjectilesAndFlyingArmor(9)');
  assert.equal(d.run('geoCount'),1);
  assert.equal(d.run('matCount'),1);
});
test('a city sweep before projectile timeout does not retire its resources twice',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    spawnBossWeaponProjectile(attackBoss);watchAttack([world.bossProjectiles[0].mesh]);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    updateBossProjectilesAndFlyingArmor(5);
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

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
  run(`Parts.state={engine:3,body:3,ram:3,core:{car:2,bike:2,hippo:2,dino:2}};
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
for (const id of ['car','bike','hippo','dino']) {
  test('a changed '+id+' kit releases replaced GPU buffers, not its shared palette or body',()=>{
    const d=partsResourceHarness(), mount=d.mountMeshes[id], base=d.watch(mount);
    d.run(`Parts.fit(mountMeshes.${id},'${id}')`);
    const original=mount.userData.partsKit, old=d.watch(original);
    assert.ok(old.geos.size>0 && old.mats.size>1);
    d.run(`Parts.state.core.${id}=1; Parts.fit(mountMeshes.${id},'${id}')`);
    assert.notEqual(mount.userData.partsKit,original);
    assert.equal(original.parent,null);
    d.expect(old,true); d.expect(base,false);
    const current=d.watch(mount.userData.partsKit);
    // A new tour has no fitted parts; a late model load also refits via Parts.fit.
    d.run(`Parts.state={engine:0,body:0,ram:0,core:{}}; mountMeshes.${id}.userData._partsBox=null; Parts.fit(mountMeshes.${id},'${id}')`);
    d.expect(current,true); d.expect(old,true); d.expect(base,false);
  });
}
test('garage preview keeps a replaced kit alive until its final borrower closes or switches',()=>{
  const d=partsResourceHarness();
  d.run('StarShop._buildPreview()');
  const first=d.mountMeshes.car.userData.partsKit, old=d.watch(first), preview=d.run('StarShop._obj');
  assert.ok(preview.userData.partsKit);
  assert.ok(preview.userData.partsKit.children.some(c=>first.children.some(f=>c.geometry&&c.geometry===f.geometry)));
  // Same as a cloud merge / new-tour re-fit while the preview is still displayed.
  d.run('Parts.state.ram=2; Parts.applyMount()');
  assert.notEqual(d.mountMeshes.car.userData.partsKit,first);
  d.expect(old,false);
  d.run('StarShop.mountId="bike"; StarShop._buildPreview()');
  d.expect(old,true); assert.equal(preview.parent,null);
  const bike=d.mountMeshes.bike.userData.partsKit, bikeOld=d.watch(bike);
  d.run('Parts.state.ram=1; Parts.applyMount()'); d.expect(bikeOld,false);
  d.run('StarShop.close()'); d.expect(bikeOld,true); d.expect(old,true);
  assert.equal(d.run('StarShop._obj'),null);
  d.run('StarShop.close()'); d.expect(bikeOld,true);
});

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

for (const kind of ['monster', 'landmark', 'vehicle']) {
  test(kind + ' template vault: late result after a city switch is released and cannot replace the current cache', async () => {
    const d = vaultFixture(kind);
    try {
      d.run('var oldWait = V.ensure(keyA); moveTo(keyB); var newWait = V.ensure(keyB); var old = model(), current = model();');
      // The city switch invalidates A while its network read is still in progress.
      d.run('requests.find(r => r.url.includes(keyA)).ok(old); requests.find(r => r.url.includes(keyB)).ok(current);');
      await d.run('Promise.all([oldWait,newWait])');
      assert.equal(d.run('!!V.templates[keyA]'), false, 'evicted city may not be cached again');
      assert.equal(d.run('!!V.templates[keyB]'), true);
      assert.deepEqual({...d.run('old.counts')}, {geo:1,mat:1,tex:1});
      assert.deepEqual({...d.run('current.counts')}, {geo:0,mat:0,tex:0});
    } finally { d.restore(); }
  });

  for (const order of ['old succeeds last', 'old fails first']) {
    test(kind + ' template vault: leave and revisit in-flight city (' + order + ')', async () => {
      const d = vaultFixture(kind);
      try {
        d.run('var first = V.ensure(keyA); moveTo(keyB); moveTo(keyA); var second = V.ensure(keyA);');
        assert.equal(d.run('requests.filter(r => r.url.includes(keyA)).length'), 2, 'an evicted request must not be reused on revisit');
        d.run('var arrivals = requests.filter(r => r.url.includes(keyA)); var newer = model(), older = model();');
        if (order === 'old fails first') {
          d.run('arrivals[0].fail(); V.ensure(keyA)');
          assert.equal(d.run('requests.filter(r => r.url.includes(keyA)).length'), 2, 'late failure cannot clear a newer pending request');
          d.run('arrivals[1].ok(newer)');
        } else d.run('arrivals[1].ok(newer); arrivals[0].ok(older)');
        await d.run('Promise.all([first,second])');
        assert.equal(d.run('V.templates[keyA].getObjectById(newer.scene.id) === newer.scene'), true);
        assert.deepEqual({...d.run('newer.counts')}, {geo:0,mat:0,tex:0});
        if (order === 'old succeeds last') assert.deepEqual({...d.run('older.counts')}, {geo:1,mat:1,tex:1});
      } finally { d.restore(); }
    });
  }

  for (const failure of ['network', 'synchronous throw', 'empty GLTF']) {
    test(kind + ' template vault: ' + failure + ' can be retried', async () => {
      const d = vaultFixture(kind);
      try {
        if (failure === 'synchronous throw') d.run('V._loader = {load(){throw Error("loader failed")}}');
        const first = d.run('V.ensure(keyA)');
        if (failure === 'network') d.run('requests[0].fail()');
        if (failure === 'empty GLTF') d.run('requests[0].ok({})');
        await first;
        assert.equal(d.run('!!V.pending[keyA]'), false, 'failed request must relinquish the cache slot');
        d.run('V._loader = modelLoader; var next = V.ensure(keyA); V.ensure(keyA); var good = model();');
        assert.equal(d.run('requests.length'), failure === 'synchronous throw' ? 1 : 2, 'concurrent demand for the same model shares one request');
        d.run('requests[requests.length-1].ok(good)');
        await d.run('next');
        assert.equal(d.run('!!V.templates[keyA]'), true);
      } finally { d.restore(); }
    });
  }
}

test('monster template vault: page-owned mount and rider loads survive the first city switch', async () => {
  const d = vaultFixture('monster');
  try {
    d.run(`var pageKeys = ['hero','player_car','mount_bike','mount_hippo','mount_dino','leg_hippo','leg_dino'];
      var pageLoads = pageKeys.map(k=>V.ensure(k)); moveTo(keyA);
      requests.forEach(r => r.ok(model()));`);
    await d.run('Promise.all(pageLoads)');
    assert.equal(d.run('pageKeys.every(k => !!V.templates[k])'), true);
  } finally { d.restore(); }
});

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
test('facade cache: overlapping cities share pending common textures and release the old city', async () => {
  const d=facadeFixture();
  try {
    d.run('var oldCity = CityKit.ensureCity(aCity); var newCity = CityKit.ensureCity(bCity); textureRequests.forEach(r=>texResult(r));');
    await d.run('Promise.all([oldCity,newCity])');
    assert.equal(d.run('styleRequests(sharedStyle).length'),3, 'one shared color/night/ground request set');
    assert.equal(d.run('textureRequests.filter(r=>r.url.endsWith("roof_flat.jpg")).length'),1);
    assert.equal(d.run('!!CityKit.facades[aStyle]'),false);
    assert.equal(d.run('styleRequests(aStyle).every(r=>r.disposed===1)'),true);
    assert.equal(d.run('styleRequests(sharedStyle).every(r=>r.disposed===0)'),true);
  } finally { d.restore(); }
});
test('facade cache: a cancelled style cannot overwrite a newer style after a revisit', async () => {
  const d=facadeFixture();
  try {
    d.run('var a=CityKit.ensureCity(aCity); var b=CityKit.ensureCity(bCity); var c=CityKit.ensureCity(aCity); var reqs=styleRequests(aStyle);');
    assert.equal(d.run('reqs.length'),6);
    d.run('textureRequests.filter(r=>!reqs.includes(r)).forEach(r=>texResult(r)); reqs.slice(3).forEach(r=>texResult(r)); reqs.slice(0,3).forEach(r=>texResult(r));');
    await d.run('Promise.all([a,b,c])');
    assert.equal(d.run('CityKit.facades[aStyle].color===reqs[3].tex'),true);
    assert.equal(d.run('reqs.slice(0,3).every(r=>r.disposed===1)'),true);
    assert.equal(d.run('reqs.slice(3).every(r=>r.disposed===0)'),true);
  } finally { d.restore(); }
});
test('facade cache: partial color failure releases the other textures and permits retry', async () => {
  const d=facadeFixture();
  try {
    d.run('var load1=CityKit.ensureCity(aCity); var first=styleRequests(aStyle); textureRequests.forEach(r=>texResult(r,first.includes(r)));');
    await d.run('load1');
    assert.equal(d.run('!!CityKit.facades[aStyle]'),false);
    assert.equal(d.run('first.filter(r=>r.tex).every(r=>r.disposed===1)'),true);
    d.run('var load2=CityKit.ensureCity(aCity); var next=styleRequests(aStyle).slice(3); next.forEach(r=>texResult(r));');
    await d.run('load2');
    assert.equal(d.run('CityKit.facades[aStyle].color===next[0].tex'),true);
  } finally { d.restore(); }
});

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
for (const target of [false,true]) for (const failure of ['none','empty','clear','render','read','encode']) {
  test('GP portrait restores live racer and renderer: '+failure+' '+(target?'offscreen':'screen'),()=>{
    const d=previewFault(failure,target);
    assert.equal(d.run('GrandPrix._portrait(car)'),failure==='none'?'data:image/png;base64,test':null);
    assert.equal(d.run('sameCar()'),true,'preview must return the racer to its original scene, pose and visibility');
    assert.equal(d.run('sameRender()'),true,'preview must restore the original framebuffer/subresource and clear state');
    assert.equal(d.run('GrandPrix._pt.sc.children.includes(car)'),false);
  });
}
for (const failure of ['none','clear']) {
  test('framebuffer probe restores the caller render target subresource: '+failure,()=>{
    const d=previewFault(failure,true);
    d.run(`renderer.getContext=()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,NO_ERROR:0,checkFramebufferStatus:()=>2,getError:()=>0});RenderFX.renderer=renderer;`);
    assert.equal(d.run('RenderFX._fboOk(new THREE.WebGLRenderTarget(8,8))'),failure==='none');
    assert.equal(d.run('sameRender()'),true);
  });
}
for (const failure of ['none','render']) test('passport preview draw restores borrowed scene object and override: '+failure,()=>{
  const d=previewFault(failure,false);
  d.run(`Passport._r=renderer;Passport._scene=new THREE.Scene();Passport._cam=new THREE.PerspectiveCamera();
    Passport._shadow=new THREE.MeshBasicMaterial();var override=new THREE.MeshBasicMaterial();Passport._scene.overrideMaterial=override;`);
  assert.equal(d.run('Passport._draw(car,160,120,true)'),failure==='none');
  assert.equal(d.run('sameCar() && sameRender()'),true);
  assert.equal(d.run('Passport._scene.overrideMaterial===override && !Passport._scene.children.includes(car)'),true);
});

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
test('passport thumbnail read can retry after failed render without stealing a cached template',async()=>{
  const d=passportPreviewFixture('render');
  await d.run('Passport._fillThumbs(body)');
  assert.equal(d.run('template.parent===templateParent && !Passport._thumbs.test'),true);
  d.run("failAt='none'");
  await d.run('Passport._fillThumbs(body)');
  assert.equal(d.run('template.parent===templateParent && !!Passport._thumbs.test'),true);
});
test('passport detail borrows a cached template only while drawing, including cancellation',async()=>{
  const d=passportPreviewFixture('none');
  await d.run("Passport._spin(cv,{id:'test'},true)");
  assert.equal(d.run('template.parent===templateParent'),true);
  d.run('frames.shift()(1100)');
  assert.equal(d.run('template.parent===templateParent'),true);
  d.run("failAt='render';frames.shift()(1200)");
  assert.equal(d.run('template.parent===templateParent'),true);
  d.run('Passport._stopSpin()');
  assert.equal(d.run('frames.length===0 && template.parent===templateParent'),true);
});

// Stage-owned GPU lifetime: retire allocated roots at every permanent
// removal, not only at city rebuild. Shared cache resources remain borrowed.
for (const model of ['procedural','sculpted']) for (const end of ['cleanup','replace','abort']) {
  test('stage GPU ownership: GP '+model+' rivals '+end,()=>{
    const d=attackResources();
    d.run(`
      Tex.beaconFade=new THREE.Texture();
      ExhaustFX.tex.fire=new THREE.Texture(); ExhaustFX.tex.blue=new THREE.Texture();
      ['glow','spiral','anger','sweat','bang','star','note'].forEach(k=>MonsterFace.tex[k]=new THREE.Texture());
      const cities=GLOBE_CITIES.filter(c=>c.boss && MonsterModelVault.models[c.boss.cityTheme]).slice(0,5);
      GrandPrix._pickRivals=()=>cities.slice();
      if('${model}'==='sculpted') cities.forEach(c=>{
        const t=new THREE.Group(); t.add(new THREE.Mesh(new THREE.BoxGeometry(2,2,5),new THREE.MeshStandardMaterial({map:new THREE.Texture()})));
        t.userData.top=2;t.userData.width=2;MonsterModelVault.templates[c.boss.cityTheme]=t;
      });
      GrandPrix._buildDecor=()=>new THREE.Group(); GrandPrix._standBuild=silent; BonusRunner.setHud=silent;
      GrandPrix.setup();
      const old=GrandPrix.racers.map(r=>r.mesh);
      GrandPrix.racers.forEach(r=>MonsterFace.attach(r));
      watchAttack(old,[...cityResourceRefs(Object.values(MonsterModelVault.templates)),...Object.values(Tex).filter(t=>t&&t.isTexture),ExhaustFX.geo,...Object.values(ExhaustFX.mats),...Object.values(ExhaustFX.tex),...Object.values(MonsterFace.tex)]);
      if('${end}'==='replace') GrandPrix.setup();
      else if('${end}'==='abort'){ BonusRunner.active=GrandPrix; BonusRunner.abort(); }
      else GrandPrix.cleanup();
    `);
    assert.equal(d.run('old.every(m=>!m.parent)'),true);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    d.run('GrandPrix.cleanup(); GrandPrix.cleanup()');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['impact','timeout','reset','mode exit']) test('stage GPU ownership: city volley '+end,()=>{
  const d=attackResources();
  d.run(`
    app.activeCity=GLOBE_CITIES.find(c=>c.id==='seoul-gwanghwamun');
    app.phase='chase'; app.timeLeft=30;
    const def=CityEvents.DEFS[app.activeCity.id];
    CityEvents._start(def); CityEvents._volley(.7,def);
    const ring=CityEvents.state.circles[0].ring;
    watchAttack([ring]);
    if('${end}'==='impact'){CityEvents.state.next=10;CityEvents._volley(1,def);}
    if('${end}'==='timeout') CityEvents.update(10);
    if('${end}'==='reset') CityEvents.reset();
    if('${end}'==='mode exit'){app.mode='globe';CityEvents.update(.1);}
  `);
  assert.equal(d.run('!ring.parent'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  d.run('CityEvents.reset()');
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for(const end of ['step change','abort','finish','smash','replacement']) test('stage GPU ownership: training props '+end,()=>{
  const d=attackResources();
  d.run(`
    const prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillRect:silent,strokeRect:silent,beginPath:silent,arc:silent,fill:silent,createRadialGradient:()=>({addColorStop:silent})})}:prevCreate(name);
    TrainingRun._render=TrainingRun._ok=silent;
    TrainingRun._cone(1,2); TrainingRun._barrier({x:1,z:3,yaw:0}); TrainingRun._placeCrates();
    const old=TrainingRun.props.slice(), crates=TrainingRun.crates;
    watchAttack(old,[PedFactory._g.shadow,PedFactory._shadowMat,PedFactory._shadowMat.map]);
    if('${end}'==='step change') TrainingRun._enterStep(0,0);
    if('${end}'==='abort') TrainingRun.abort();
    if('${end}'==='finish') TrainingRun.finish();
    if('${end}'==='smash') TrainingRun._smashCrates();
    if('${end}'==='replacement') TrainingRun._placeCrates();
  `);
  if(end==='smash'||end==='replacement'){
    assert.equal(d.run('!crates.parent'),true);
    assert.equal(d.run('TrainingRun.props.includes(crates)'),false);
    d.run('TrainingRun.abort()');
  }
  assert.equal(d.run('old.every(m=>!m.parent)'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for (const mirror of [false,true]) test('stage GPU ownership: replacing rampage actors with mirror='+mirror,()=>{
  const d=attackResources();
  d.run(`
    const e={ax:0,az:0,dx:100,dz:0,len:100,nx:0,nz:1};
    world.edges=[e]; world.boss=StageFlow.boss=attackBoss;
    spawnVillainRampageDemoActors(cityWorldGroup,e);
    const old=world.rampageVictims.map(v=>v.mesh);
    if(${mirror}) InstanceMirror.add(old,cityWorldGroup,'victims');
    const oldSets=InstanceMirror.sets.slice(), mirrors=oldSets.map(s=>s.im);
    watchAttack(old.concat(mirrors));
    let disposedInstances=0; mirrors.forEach(m=>m.addEventListener('dispose',()=>disposedInstances++));
    StageFlow._placeMonsterAhead();
  `);
  assert.equal(d.run('old.every(m=>!m.parent)'),true);
  assert.equal(d.run('mirrors.every(m=>!m.parent)'),true);
  assert.equal(d.run('oldSets.every(s=>!InstanceMirror.sets.includes(s))'),true);
  assert.equal(d.run('disposedInstances'),d.run('mirrors.length'));
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

// Reaching a bonus stage's goal ends it with confetti, the result's words and the fanfare, then
// the result card; a run below the goal goes straight to the card. The show ends with the run.
for (const reached of [true, false]) test('bonus goal '+(reached?'reached celebrates before the result':'missed goes straight to the result'),()=>{
  const d=setup();
  const out=d.run(`
    const shown=[], music=[];
    var started=null;
    Celebration.start=(o)=>{ started=o; };
    SoundStudio.playPodiumTheme=(w)=>music.push(w);
    showResultPoster=(...a)=>shown.push(a[1]);
    AutoAdvance.start=silent; Story.playOnce=(k,fn)=>fn();
    app.mode='driving'; app.activeCity=SpecialStages.BONUSES[0].city; app.runTour=currentTourId();
    RunEnd.settle=()=>true; RunEnd.is=()=>false;
    BonusRunner.active=RingRush; BonusRunner.phase='run'; RingRush.cleanup=silent;
    RingRush.total=40; RingRush.goal=12; RingRush.got=${reached?14:5};
    BonusRunner.finish(true);
    const before=shown.length;
    if (started && started.then) started.then();
    ({before, after: shown.length, stamp: shown[0], title: started && started.title, music})
  `);
  if (reached) {
    assert.equal(out.before,0,'the result card waits for the celebration');
    assert.equal(out.after,1);
    assert.equal(out.title,out.stamp,'the banner shows the result words');
    assert.deepEqual([...out.music],[true]);
  } else {
    assert.equal(out.before,1); assert.equal(out.title,null); assert.deepEqual([...out.music],[]);
  }
});
test('the confetti show runs in game frames and ends at its run boundary', ()=>{
  const d=setup();
  const out=d.run(`
    const ctx2d={setTransform:silent,clearRect:silent,save:silent,restore:silent,translate:silent,rotate:silent,scale:silent,fillRect:silent,beginPath:silent,arc:silent,fill:silent};
    const prev=document.createElement;
    document.createElement=(n)=>{ const e=prev(n); if(n==='canvas') e.getContext=()=>ctx2d; return e; };
    var thenAt=-1, t=0;
    Celebration.start({title:'GOAL CLEAR!', big:true, then:()=>{ thenAt=t; }});
    for (let i=0;i<20;i++) { t+=0.05; Celebration.update(0.05); }
    const mid={on:!!Celebration.show, parts:Celebration.show.parts.length, canvas:document.getElementById('celebrateCanvas').classList.contains('on'),
      banner:document.getElementById('celebrateBanner').className};
    for (let i=0;i<20;i++) { t+=0.05; Celebration.update(0.05); }
    TourScope.newRun();
    const afterRun={on:!!Celebration.show, canvas:document.getElementById('celebrateCanvas').classList.contains('on'), banner:document.getElementById('celebrateBanner').className};
    Celebration.start({});
    for (let i=0;i<200;i++) Celebration.update(0.05);
    ({mid, afterRun, ended:!Celebration.show, thenAt})
  `);
  assert.ok(out.thenAt>=1.7 && out.thenAt<1.85, 'the result card comes on the show clock, after the banner: '+out.thenAt);
  assert.ok(out.mid.on && out.mid.parts>100 && out.mid.canvas && out.mid.banner==='on');
  assert.deepEqual({...out.afterRun},{on:false,canvas:false,banner:''});
  assert.equal(out.ended,true,'a show ends on its own');
});

// The globe levers: held cities stand red, conquered ones are thrown with a grey knob under their
// stars, the selected one glows yellow; and progress from another device or a new tour shows at once.
test('globe levers show held, conquered and selected cities, and follow progress from elsewhere', () => {
  const d = setup();
  const out = d.run(`
    const color = () => { let h = 0; return { setHex(v) { h = v; }, get hex() { return h; } }; };
    const vec = () => ({ x:0, y:0, z:0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
    makeStarBadgeSprite = (n) => ({ n, visible: true, position: { y: 0 } });
    pinMeshes = GLOBE_CITIES.map(() => ({
      userData: { headMat: { color: color(), emissive: color(), emissiveIntensity: 0 }, leverPivot: { rotation: vec(), position: { y: 0.24 }, scale: vec() } },
      scale: { setScalar(v) { this.v = v; } }, add() {}, remove() {}
    }));
    const look = () => pinMeshes.map((p, i) => ({ id: GLOBE_CITIES[i].id, knob: p.userData.headMat.color.hex, thrown: p.userData.leverPivot.rotation.z > 1,
      stars: !!(p.userData.starMark && p.userData.starMark.visible) }));
    app.activeCity = GLOBE_CITIES[3];
    app.clearedRegions[GLOBE_CITIES[1].id] = true; app.cityStars[GLOBE_CITIES[1].id] = 2;
    app.clearedRegions[GLOBE_CITIES[3].id] = true;
    syncWorldTourProgressUI();
    const a = look();
    app.clearedRegions[GLOBE_CITIES[6].id] = true;   // another device conquered a city; the selection stays
    syncWorldTourProgressUI();
    const b = look();
    app.clearedRegions = {}; app.cityStars = {};       // a new tour
    syncWorldTourProgressUI();
    ({ a, b, c: look() })
  `);
  const RED = 0xf43f5e, GREY = 0x64748b, YELLOW = 0xfef08a;
  assert.deepEqual({...out.a[0]}, { id: out.a[0].id, knob: RED, thrown: false, stars: false });
  assert.deepEqual({...out.a[1]}, { id: out.a[1].id, knob: GREY, thrown: true, stars: true });
  assert.equal(out.a[3].knob, YELLOW); assert.equal(out.a[3].thrown, true, 'a selected conquered city keeps its thrown lever');
  assert.equal(out.b[6].knob, GREY); assert.equal(out.b[6].thrown, true);
  assert.ok(out.c.every((p, i) => p.knob === (i === 3 ? YELLOW : RED) && !p.thrown && !p.stars), 'a new tour stands every lever up again');
});

test('Escape and hardware Back leave the mount-pick screen and return cleanly to the globe', () => {
  for (const keyboard of [false, true]) {
    const d = setup();
    const out = d.run(`
      app.mode = 'mountPick';
      app.phase = 'pick';
      app.runTour = currentTourId();
      MountPick.active = true;
      MountPick.onDone = () => {};
      const mp = document.getElementById('mountPick');
      if (mp) mp.classList.remove('hidden');
      let returned = 0;
      returnToEarthGlobe = () => {
        returned++;
        MountPick.cancel();
        TourScope.newRun();
        app.mode = 'globe';
      };
      const consumed = handleGameBack(${keyboard});
      ({
        consumed,
        returned,
        mode: app.mode,
        active: MountPick.active,
        hidden: !!(mp && mp.classList.contains('hidden')),
      })
    `);
    assert.equal(out.consumed, true, 'Back/Escape is consumed on mountPick (keyboard=' + keyboard + ')');
    assert.equal(out.returned, 1, 'Back/Escape returns to the globe from mountPick (keyboard=' + keyboard + ')');
    assert.equal(out.mode, 'globe');
    assert.equal(out.active, false, 'MountPick.cancel() releases active state on return to globe');
    assert.equal(out.hidden, true, 'mountPick overlay is hidden');
  }
});

test('story subtitles name a speaking character but give narration no name tag', () => {
  const d = setup();
  const out = d.run(`(() => {
    HQVoice.manifest = {};
    const scene = Object.keys(STORY_SCENES).find(k => STORY_SCENES[k].some(p => p.sp === 'narrator') && STORY_SCENES[k].some(p => p.sp === 'echo'));
    const list = STORY_SCENES[scene], el = document.createElement('div'), byId = document.getElementById;
    document.getElementById = id => id === 'storyPlayer' ? el : byId(id);
    const who = el.querySelector('.sp-who');
    Story.play(scene, () => {});
    const look = sp => { Story.idx = list.findIndex(p => p.sp === sp); Story._show(); return { text: who.textContent, hidden: !!who.hidden }; };
    app.lang = 'ko'; const koNarr = look('narrator'), koEcho = look('echo');
    app.lang = 'en'; const enNarr = look('narrator'), enEcho = look('echo');
    TourScope.newRun();
    return { koNarr, koEcho, enNarr, enEcho };
  })()`);
  assert.deepEqual({...out.koNarr}, { text: '', hidden: true });
  assert.deepEqual({...out.enNarr}, { text: '', hidden: true });
  assert.deepEqual({...out.koEcho}, { text: '에코', hidden: false });
  assert.deepEqual({...out.enEcho}, { text: 'ECHO', hidden: false });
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

test('the middle of the screen shows one line at a time, a callout holds it, and stale lines give way', () => {
  const d = setup(); runClock(d);
  const out = d.run(`(() => {
    const seen = [];
    const step = (s) => { for (let t = 0; t < s; t += 0.05) { advanceResourceClock(50); CenterStage.update(0.05); const c = CenterStage.current(); seen.push(c ? c.text : null); } };
    CenterStage.reset();
    CenterStage.line('A'); CenterStage.line('B'); CenterStage.line('A');
    const queued = CenterStage.lines.length;
    step(0.5); const first = CenterStage.current().text;
    step(0.6); const second = CenterStage.current() && CenterStage.current().text;
    step(1.2); const empty = CenterStage.current();
    CenterStage.line('C');
    FirstRun.callout('T', 'sub');
    const duringCallout = CenterStage.current();
    CenterStage.line('D');
    step(2.0); const stillHeld = CenterStage.current();
    step(1.6); const afterCallout = CenterStage.current();
    CenterStage.line('E'); CenterStage.line('F'); CenterStage.line('G'); CenterStage.line('H');
    const capped = CenterStage.lines.map(l => l.text).join('');
    TourScope.newRun();
    return { queued, first, second, empty, duringCallout, stillHeld, afterCallout, capped, afterRun: CenterStage.lines.length, hold: CenterStage.hold, maxShown: Math.max(...seen.map(x => x ? 1 : 0)) };
  })()`);
  assert.equal(out.queued, 2, 'the same line is not queued twice');
  assert.equal(out.first, 'A');
  assert.equal(out.second, 'B', 'the next line shows after the first, not beside it');
  assert.equal(out.empty, null);
  assert.equal(out.duringCallout, null, 'a callout clears the middle and holds it');
  assert.equal(out.stillHeld, null);
  assert.equal(out.afterCallout, null, 'a line that waited behind a callout for too long is dropped');
  assert.equal(out.capped, 'EGH', 'at most three lines wait; the oldest waiting one gives way');
  assert.equal(out.afterRun, 0); assert.equal(out.hold, 0, 'a run boundary clears the middle');
});

test('the middle has one owner: no other code keeps a list of floating lines', () => {
  assert.equal(/floatingTexts/.test(script), false);
  assert.ok(/addFloatingText\(text, color\) \{ CenterStage\.line\(text, color\); \}/.test(script), 'every floating line goes through CenterStage');
  assert.ok(/CenterStage\.current\(\)/.test(section('// One line in the middle at a time', 'ctx.drawImage(ft._img')));
});

test('a hit shows one label at the monster: the word with the damage under it, replacing the last label', () => {
  const d = transientHudFixture();
  const out = d.run(`(() => {
    const mk = document.createElement;
    document.createElement = () => { const e = mk(), kids = []; e.appendChild = c => kids.push(c); e.querySelector = sel => kids.find(k => '.' + k.className === sel) || null; return e; };
    ComicHit.show(0, 0, 0, 'big', { dmg: 141 });
    ComicHit.word(0, 0, 0, null, 'combo', 7);
    const labels = comicNodes.filter(n => n.className.startsWith('comic-hit'));
    return { firstGone: !!labels[0].removed, secondKept: !labels[1].removed, secondClass: labels[1].className, count: labels.length,
      firstText: labels[0].textContent, firstDmg: labels[0].querySelector('.comic-dmg').textContent, secondDmg: labels[1].querySelector('.comic-dmg').textContent };
  })()`);
  assert.equal(out.count, 2);
  assert.equal(out.firstGone, true, 'the new hit replaces the label still on screen');
  assert.equal(out.secondKept, true);
  assert.equal(out.secondClass, 'comic-hit comic-num', 'a grind tick without a word shows the number alone');
  assert.equal(out.firstDmg, '-141!!', 'the damage rides in the same label as the word');
  assert.equal(out.secondDmg, '-7');
});

test('the item roulette spins briefly, names the item for a second, and explains it only the first time', () => {
  const d = rouletteFixture();
  const out = d.run(`(() => {
    FirstRun._hintSeen = {};
    const box = ItemRoulette._el(), desc = box.querySelector('.ir-desc'), name = box.querySelector('.ir-name');
    spin('time');
    advanceResourceClock(600);
    const landed = won.length === 1, firstDesc = desc.textContent, firstName = name.textContent;
    advanceResourceClock(1700);
    const shownLong = !box.classList.contains('hidden');
    advanceResourceClock(600);
    const hiddenAfterFirst = box.classList.contains('hidden');
    spin('time');
    advanceResourceClock(600);
    const secondDesc = desc.textContent;
    advanceResourceClock(1100);
    const hiddenAfterSecond = box.classList.contains('hidden');
    return { landed, firstDesc, firstName, shownLong, hiddenAfterFirst, secondDesc, hiddenAfterSecond };
  })()`);
  assert.equal(out.landed, true, 'the item applies within 0.6 s');
  assert.ok(out.firstDesc.length > 0, 'the first time, the line says what the item does');
  assert.ok(/\+/.test(out.firstName), 'the time bonus names the seconds added');
  assert.equal(out.shownLong, true); assert.equal(out.hiddenAfterFirst, true);
  assert.equal(out.secondDesc, '', 'later wins only name the item');
  assert.equal(out.hiddenAfterSecond, true, 'a later win is shown for about a second');
});

test('text over the running game takes its size from the in-play scale, sized by the short side of the screen', () => {
  const css = html.split('<script>')[0];
  const tokens = ['hero', 'title', 'word', 'line', 'small'].map(k => (css.match(new RegExp('--play-' + k + ':\\s*([^;]+);')) || [])[1]);
  tokens.forEach((t, i) => assert.ok(t && /^clamp\([^,]+,\s*[\d.]+vmin,/.test(t), 'token ' + i + ' is clamped and sized in vmin: ' + t));
  const inPlay = ['#tensionBigDigits', '.countdown-digit', '#timeUpOverlay .tu-word', '#timeUpOverlay .tu-sub', '#warningOverlay .warn-word',
    '#warningOverlay .warn-sub', '#tpSideArrow b', '#tpSideArrow span', '#gpTurn .t-arr', '#gpTurn .t-lab', '#celebrateBanner',
    '#phaseBanner .pb-main', '#phaseBanner .pb-top', '#comboPrompt .cp-num', '#comboPrompt .cp-count', '.comic-hit', '.comic-big',
    '.comic-crit', '#ringCombo', '#bonusHud .bh-big', '#waterAlert', '#gpStand .gps-num', '#firstRunCallout .frc-title',
    '#firstRunCallout .frc-sub', '#topGiantRedNum', '#itemRoulette .ir-name', '#itemRoulette .ir-desc'];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&');
  for (const sel of inPlay) {
    const rules = [...css.matchAll(new RegExp('(?:^|\\n)\\s*' + esc(sel) + '\\s*\\{([^}]*)\\}', 'g'))].map(m => m[1]).filter(b => /font-size|font:/.test(b));
    assert.ok(rules.length >= 1, sel + ' has a font size');
    for (const body of rules) {
      const fs = (body.match(/font-size:\s*([^;]+)/) || [])[1];
      assert.ok(fs && /var\(--play-/.test(fs), sel + ' uses the in-play scale, not ' + fs);
    }
  }
});

// ---- Titan escape (2026-12 rebuild): the leap lands on you unless you get out from under it,
// a hit costs a share of the ride's own hearts without ending the run, the camera rises behind
// the car to show the Titan, and a charge rushes along one locked line.
function escapeFixture(mount) {
  const d = attackResources();
  d.run(`
    Object.assign(app, { mountId: '${mount || 'car'}', phase: 'bonus', px: 0, pz: 0, py: 0, heading: 0, speed: 20, invulnTimer: 0, superDashTimer: 0, hyperWarpTimer: 0, timeLeft: 30, stageMaxSec: 34 });
    app.maxHearts = MOUNTS[app.mountId].maxHearts; app.hearts = app.maxHearts;
    FXPool.spawnShockwave = FXPool.addFloatingText = ComicHit.show = silent;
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

test('the escape leap lands where you were going: under the circle it hits, out from under it you are clear', () => {
  const stay = leapTo(escapeFixture(), false);
  assert.equal(stay.landed, true);
  assert.equal(stay.hits, 1, 'holding your line, the Titan comes down on you');
  assert.equal(stay.by, '{"leap":1}');
  const dodge = leapTo(escapeFixture(), true);
  assert.equal(dodge.hits, 0, 'steering out after the circle locks gets you clear');
});

test('an escape hit costs a share of the ride\'s own hearts and does not end the run', () => {
  for (const [mount, hearts, n] of [['car', 4, 4], ['hippo', 5, 4], ['bike', 3, 3]]) {
    const d = escapeFixture(mount);
    const out = d.run(`(() => { BonusEscape._hit(1, 'body'); return { hearts: app.hearts, mode: app.mode, hits: BonusRunner.hits }; })()`);
    assert.equal(out.hearts, hearts - hearts / n, mount + ': one hit of ' + n);
    assert.equal(out.mode, 'driving', mount + ': a hit is not the end');
    assert.equal(out.hits, 1);
  }
});

test('the escape camera rises behind the car for the stage and looks up the road during a leap', () => {
  const d = escapeFixture();
  const out = d.run(`(() => {
    const off = BonusEscape.camView();
    BonusRunner.active = BonusEscape;
    const on = BonusEscape.camView(), tilt0 = BonusEscape.camTilt();
    BonusEscape._startLeap(); const tilt1 = BonusEscape.camTilt();
    BonusEscape.cleanup(); const after = BonusEscape.camView();
    BonusRunner.active = null;
    return { off, on, tilt0, tilt1, after };
  })()`);
  assert.deepEqual({ ...out }, { off: 0, on: 1, tilt0: 0, tilt1: 1, after: 0 });
  assert.ok(/escView \* BonusEscape\.CAM\.back/.test(script) && /escView \* BonusEscape\.CAM\.up/.test(script), 'the chase camera reads the escape view');
});

test('an escape charge rushes along the line it locked, so stepping aside works', () => {
  const d = escapeFixture();
  const out = d.run(`(() => {
    BonusEscape._startCharge();
    const P = BonusEscape.P.charge;
    BonusEscape._updateCharge(P.warn + 0.01);
    const yaw = BonusEscape.charge.yaw;
    app.px = 12;   // you swerve: it does not follow
    return { locked: yaw != null, yaw, still: BonusEscape.charge.yaw === yaw };
  })()`);
  assert.equal(out.locked, true);
  assert.equal(out.still, true);
  assert.ok(/if \(charging && this\.charge && this\.charge\.yaw != null\) \{ b\.yaw = this\.charge\.yaw/.test(script), 'the chase step holds the charge line');
});

// A modal mission card owns confirmation keys; the gameplay input gate must
// not let those presses through, and input held before the card must be
// released rather than carried into the countdown.
for (const source of ['keyboard', 'touch', 'mixed']) {
  test('mission card releases held driving input: ' + source, () => {
    const d = briefCountdown();
    d.run('app.phase="cruise"; PhysicsArena.handleSpaceDown=silent; PhysicsArena.activateDashSurge=()=>{app.dashes=(app.dashes||0)+1}');
    if (source !== 'touch') {
      d.run('DrivingInput.keyDown("ArrowUp"); DrivingInput.keyDown("ArrowLeft"); DrivingInput.keyDown("Space")');
    }
    if (source !== 'keyboard') {
      d.run('DrivingInput.gasDown(11); DrivingInput.steerSet(12,"right",true)');
      d.jump('down',13);
    }
    d.run('PhysicsArena.secondPressArmed=true; ChaseBrief.arm(); StageFlow.beginCountdown()');
    assert.ok(d.run('ChaseBrief.open'));
    assert.equal(d.run('DrivingInput.held.size+DrivingInput.gas.size+DrivingInput.pointers.size+DrivingInput.jump.size'),0);
    assert.equal(d.run('Object.values(app.keys).some(Boolean)||Object.values(app.touch).some(Boolean)'),false);
    assert.equal(d.run('PhysicsArena.secondPressArmed'),false);
    d.run('ChaseBrief.go()');
    d.window.fire('keyup',{code:'Space'});
    d.jump('up',13);
    assert.equal(d.app.dashes||0,0);
    assert.equal(d.run('DrivingInput.keyDown("ArrowUp")'),true,'ordinary countdown input works again');
  });
}
for (const [source, press] of [
  ['keyboard gas','DrivingInput.keyDown("ArrowUp")'],
  ['keyboard steer','DrivingInput.keyDown("ArrowLeft")'],
  ['touch gas','DrivingInput.gasDown(5)'],
  ['touch steer','DrivingInput.steerSet(6,"right",true)'],
  ['touch action','DrivingInput.actionDown(7)']
]) {
  test('mission card rejects newly pressed ' + source, () => {
    const d = briefCountdown();
    d.run('ChaseBrief.arm(); StageFlow.beginCountdown(); PhysicsArena.handleSpaceDown=silent');
    assert.equal(d.run(press),false);
    assert.equal(d.run('Object.values(app.keys).some(Boolean)||Object.values(app.touch).some(Boolean)'),false);
  });
}
test('Space accepts the mission card without jumping or arming a dash', () => {
  const d = briefCountdown();
  d.run('ChaseBrief.arm(); StageFlow.beginCountdown(); PhysicsArena.handleSpaceDown=()=>{app.actionPresses=(app.actionPresses||0)+1}; PhysicsArena.handleSpaceUp=()=>{app.actionReleases=(app.actionReleases||0)+1}');
  d.window.fire('keydown',{code:'Space',key:' '});
  d.window.fire('keyup',{code:'Space',key:' '});
  assert.equal(d.run('ChaseBrief.open'),false);
  assert.equal(d.app.actionPresses||0,0);
  assert.equal(d.app.actionReleases||0,0);
  d.run('count(3)');
  assert.equal(d.app.started,1,'one countdown');
  d.window.fire('keydown',{code:'Space',key:' '});
  assert.equal(d.app.actionPresses,1,'a fresh Space press works normally');
});
test('a queued mission-card confirmation cannot consume the card during pause', () => {
  const d=briefCountdown();
  d.run('ChaseBrief.arm(); StageFlow.beginCountdown(); app.paused=true; Gate.onInput(()=>ChaseBrief.go())()');
  assert.equal(d.run('ChaseBrief.open'),true);
  assert.equal(d.run('ChaseBrief.due()'),true);
  d.run('app.paused=false; Gate.onInput(()=>ChaseBrief.go())(); count(3)');
  assert.equal(d.app.started,1);
});
test('an action which opens the mission card cannot leak into its confirmation', () => {
  const d = briefCountdown();
  d.run('ChaseBrief.arm(); PhysicsArena.handleSpaceDown=()=>StageFlow.beginCountdown(); PhysicsArena.handleSpaceUp=()=>{app.actionReleases=(app.actionReleases||0)+1}; DrivingInput.keyDown("Space")');
  assert.equal(d.run('ChaseBrief.open'),true);
  d.run('ChaseBrief.go(); DrivingInput.keyUp("Space")');
  assert.equal(d.app.actionReleases||0,0);
  assert.equal(d.run('app.keys.space'),false);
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

for (const held of [false,true]) {
  test('center queue evicts oldest waiting line whether a callout owns it ('+held+')', () => {
    const d=setup(); runClock(d);
    const out=d.run(`(() => {
      CenterStage.reset();
      if (${held}) FirstRun.callout('title','subtitle');
      for (const text of ['A','B','C','D']) CenterStage.line(text);
      return CenterStage.lines.map(l=>l.text).join('');
    })()`);
    assert.equal(out,held?'BCD':'ACD');
  });
}
for (const [label, frameDt] of [['paused',0],['slow motion',.01],['normal',.05]]) {
  test('center callout releases at the end of its CSS animation ('+label+')', () => {
    const d=setup(); runClock(d);
    d.run("FirstRun.callout('title','subtitle'); CenterStage.line('old')");
    for (let i=0;i<60;i++) d.run('advanceResourceClock(50); CenterStage.update('+frameDt+')');
    d.run("CenterStage.line('fresh'); advanceResourceClock(390); CenterStage.update("+frameDt+")");
    assert.equal(d.run('CenterStage.current()'),null,'the callout is still visible');
    d.run('advanceResourceClock(20); CenterStage.update('+frameDt+')');
    assert.equal(d.run('CenterStage.hold'),0);
    assert.equal(d.run('CenterStage.current().text'),'fresh','stale waiting lines never reappear');
  });
}
test('a replacement center callout owns its full animation and a run reset releases it', () => {
  const d=setup(); runClock(d);
  d.run("FirstRun.callout('one',''); advanceResourceClock(3000); FirstRun.callout('two',''); advanceResourceClock(500); CenterStage.line('next')");
  assert.equal(d.run('CenterStage.current()'),null);
  d.run("advanceResourceClock(2890); CenterStage.line('fresh'); advanceResourceClock(20); CenterStage.update(.02)");
  assert.equal(d.run('CenterStage.hold'),0);
  assert.equal(d.run('CenterStage.current().text'),'fresh');
  d.run("FirstRun.callout('three',''); TourScope.newRun(); CenterStage.line('new run')");
  assert.equal(d.run('CenterStage.current().text'),'new run');
});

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
for(const boundary of ['newRun','newTour','cloud','takeover','stop','priority']) {
  for(const progress of ['during speech','after speech']) {
    test('HQ radio cue ownership: '+boundary+' / '+progress,async()=>{
      const d=radioCueFixture();
      d.run('say("one"); resolveVoice(0,"old")'); await voiceSettled();
      d.run('var oldCues=cues(); var oldSpeech=HQVoice.src');
      assert.equal(d.run('oldCues.length'),4);
      // The two starting cues have already ended. The tail remains scheduled.
      d.run('oldCues.slice(0,2).forEach(n=>{if(n.onended)n.onended()})');
      if(progress==='after speech') d.run('oldSpeech.onended()');
      if(boundary==='newRun'||boundary==='newTour') d.run('TourScope.'+boundary+'()');
      else if(boundary==='cloud') d.run('CloudSave._merge({newGameAt:123})');
      else if(boundary==='takeover') d.run('TabLock.deactivate()');
      else if(boundary==='stop') d.run('HQVoice.stop()');
      else {d.run('say("two");resolveVoice(1,"new")'); await voiceSettled();}
      assert.equal(d.run('cancelled(oldCues.slice(2))'),2,'both scheduled tail sounds must be cancelled');
      assert.equal(d.run('cancelled(oldCues.slice(0,2))'),0,'already ended cues are not stopped twice');
      if(boundary==='priority') {
        assert.equal(d.run('cancelled(cues().slice(4))'),0,'do not cancel the new line');
      }
    });
  }
}
test('tour radio cues cross a run boundary, but not a tour boundary',async()=>{
  const d=radioCueFixture();
  d.run('HQVoice.say("one",{prio:2,scope:"tour",cd:0,noSub:true}); resolveVoice(0,"radio")');
  await voiceSettled();
  d.run('var radio=cues();TourScope.newRun()');
  assert.equal(d.run('cancelled(radio)'),0);
  d.run('TourScope.newTour()');
  assert.equal(d.run('cancelled(radio)'),4);
});

// Rule 6 / PhysicsArena.halted: the slow-motion K.O. owns the scene once
// damage settles the last heart. Controllers and their remaining hazards
// cannot move the player, start a new attack or write active-play HUD then.
for (const attack of ['leap','body','charge']) for (const lethal of [true,false]) {
  test('terminal Titan escape attack boundary: '+attack+' lethal='+lethal,()=>{
    const d=escapeFixture();
    d.run(`
      app.activeCity=BONUS_CITY; app.runTour=currentTourId();
      BonusRunner.active=BonusEscape; BonusRunner.phase='run';
      app.hearts=${lethal?0.25:4}; app.damageTaken=0; RunEnd.begin();
      FirstRun.tryLastStand=()=>false;
      var hudWrites=0, pressureAfterKO=0;
      BonusRunner.setHud=()=>{if(RunEnd.over())hudWrites++;};
      var pressure=BonusEscape._pressure;
      BonusEscape._pressure=function(...args){if(RunEnd.over())pressureAfterKO++;return pressure.apply(this,args)};
      BonusEscape.leapCd=BonusEscape.chargeCd=100;
      BonusEscape.spd=0; BonusEscape.stun=0;
      attackBoss.x=0; attackBoss.z=-1; attackBoss.yaw=0;
      if('${attack}'==='leap'){
        BonusEscape._startLeap();
        Object.assign(BonusEscape.leap,{phase:'air',t:1.39,dur:1.4,x0:0,z0:-12,x1:0,z1:-1,locked:true});
      }else if('${attack}'==='charge')BonusEscape.charge={t:1,yaw:0};
      BonusEscape.update(.02,true);
    `);
    assert.equal(d.run('BonusRunner.hits'),1);
    assert.equal(d.run('RunEnd.is("loss")'),lethal);
    assert.equal(d.app.mode,lethal?'timeUp':'driving');
    assert.equal(d.run('hudWrites'),0,'KO must keep the active HUD retired');
    assert.equal(d.run('pressureAfterKO'),0,'KO stops the chase before pressure updates');
    if (lethal && attack==='leap') assert.equal(d.app.pz,0,'landing hit may not push the wreck a second time');
  });
}
for (const attack of ['zone','ring','mine']) for (const lethal of [true,false]) {
  test('terminal final duel hazard boundary: '+attack+' lethal='+lethal,()=>{
    const d=duelResources();
    d.run(`
      Object.assign(app,{activeCity:FINAL_CITY,runTour:currentTourId(),phase:'chase',mode:'driving',px:0,pz:0,py:0,hearts:${lethal?.25:4},maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,damageTaken:0,speed:20});
      RunEnd.begin(); FirstRun.tryLastStand=()=>false; FinalDuel.form=2; FinalDuel.zones=[]; FinalDuel.rings=[]; FinalDuel.mines=[];
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._tip=ComicHit.show=FinalDuel._shard=silent;
      let pending, before, after;
      if('${attack}'==='zone'){
        FinalDuel._zone(40,40,5,1,false);pending=FinalDuel.zones[0];before=pending.t;
        FinalDuel._zone(0,0,5,.01,false);
        FinalDuel._updateZones(.05);after=pending.t;
      }else if('${attack}'==='ring'){
        FinalDuel._ringWave({x:40,z:40,spec:{}},1);pending=FinalDuel.rings[0];before=pending.delay;
        FinalDuel._ringWave({x:0,z:0,spec:{}},0);FinalDuel.rings[1].r=0;
        FinalDuel._updateRings(.05);after=pending.delay;
      }else{
        FinalDuel._mine(40,40);pending=FinalDuel.mines[0];before=pending.t;
        FinalDuel._mine(0,0);FinalDuel.mines[1].t=1;
        FinalDuel._updateMines(.05);after=pending.t;
      }
    `);
    assert.equal(d.run('RunEnd.is("loss")'),lethal);
    assert.equal(d.app.mode,lethal?'timeUp':'driving');
    assert.equal(d.run('after===before'),lethal,'the remaining hazard must freeze only after a terminal hit');
  });
}
for (const attack of ['lunge','beam','dash','zone-to-ring','mine-to-ring']) for (const lethal of [true,false]) {
  test('terminal final duel controller boundary: '+attack+' lethal='+lethal,()=>{
    const d=duelResources();
    d.run(`
      Object.assign(app,{activeCity:FINAL_CITY,runTour:currentTourId(),phase:'chase',mode:'driving',px:0,pz:1,py:0,hearts:${lethal?.25:4},maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,damageTaken:0,speed:20});
      RunEnd.begin(); FirstRun.tryLastStand=()=>false;
      Object.assign(FinalDuel,{form:2,st:1,state:'cast',vx:0,vz:0,cv:0,cvx:0,cvz:0,lungeHit:false,lungeYaw:0,dashYaw:0,beamYaw:0,beamDir:1,beamHit:false,zones:[],rings:[],mines:[],_carDim:{hd:6,hw:8}});
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._tip=ComicHit.show=FinalDuel._shard=FinalDuel._hideMarkers=FinalDuel._hud=FinalDuel._legTick=silent;
      FinalDuel._contactR=()=>4;
      attackBoss.life=null; attackBoss.x=attackBoss.z=attackBoss.yaw=0;
      FinalDuel._ringWave({x:40,z:40,spec:{}},1);
      var later=FinalDuel.rings[0], beforeDelay=later.delay;
      if('${attack}'==='lunge')FinalDuel.state='lunge';
      if('${attack}'==='beam'){FinalDuel.state='beam';app.pz=20;FinalDuel._beamShow(true);FinalDuel._beamShow(false);}
      if('${attack}'==='dash'||'${attack}'==='mine-to-ring'){FinalDuel.car=attackBoss.mesh;FinalDuel.state='${attack}'==='dash'?'dash':'recover';}
      if('${attack}'==='zone-to-ring')FinalDuel._zone(app.px,app.pz,5,.01,false);
      if('${attack}'==='mine-to-ring'){FinalDuel._mine(app.px,app.pz);FinalDuel.mines[0].t=1;}
      FinalDuel.update(attackBoss,.02);
    `);
    assert.equal(d.run('RunEnd.is("loss")'),lethal);
    assert.equal(d.app.mode,lethal?'timeUp':'driving');
    assert.equal(d.run('later.delay===beforeDelay'),lethal,'the controller cannot advance another hazard after loss');
  });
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
for(const attack of ['barrage','throw','tailwall'])for(const lethal of [true,false]){
  test('terminal city signature boundary: '+attack+' lethal='+lethal,()=>{
    const d=cityAttackBoundary(lethal);
    d.run(`
      MonsterSignature.exec(attackBoss,'${attack}',null);
      let pending, before, after;
      if('${attack}'==='tailwall'){
        MonsterSignature.exec(attackBoss,'tailwall',null);
        pending=MonsterSignature.hazards[0];pending.x=100;pending.z=100;before=pending.life;
        const k=MonsterSignature.hazards.at(-1);k.x=0;k.z=0;
      }else{
        pending=MonsterSignature.marks[0];pending.x=100;pending.z=100;before=pending.t;
        const k=MonsterSignature.marks.at(-1);k.x=0;k.z=0;k.t=k.delay;
      }
      MonsterKit.fireSpecial(attackBoss,'bubble');
      let bubble=MonsterKit.hazards[0], bubbleBefore=bubble.life;
      MonsterKit.update(.05);
      after='${attack}'==='tailwall'?pending.life:pending.t;
    `);
    assert.equal(d.run('RunEnd.is("loss")'),lethal);
    assert.equal(d.run('after===before'),lethal,'remaining signature attack stops after KO');
    assert.equal(d.run('bubble.life===bubbleBefore'),lethal,'normal special cannot advance after signature KO');
  });
}
for(const lethal of [true,false])test('terminal city volley stops the remaining circles and physics: '+lethal,()=>{
  const d=cityAttackBoundary(lethal);
  d.run(`
    const def=CityEvents.DEFS[app.activeCity.id];
    CityEvents._start(def);
    function mkCircle(x,z,t){const ring=new THREE.Mesh(new THREE.RingGeometry(2,3,12),new THREE.MeshBasicMaterial());cityWorldGroup.add(ring);return {x,z,t,ring,r:3,col:0xffffff};}
    const pending=mkCircle(100,100,1), before=pending.t;
    CityEvents.state.circles=[pending,mkCircle(0,0,.01)];CityEvents.state.next=100;
    let conditionUpdates=0, physicsContinuation=0;
    PlayerCondition.update=()=>conditionUpdates++;
    presentFrame=silent;
    function citySkillsBoundary(){
      const dt=.05, rawDt=dt;
      ${section('const mount = MOUNTS[app.mountId];\n      MountSkills.update(dt);','const heldDown = app.keys.down')}
      physicsContinuation++;
    }
    citySkillsBoundary();
  `);
  assert.equal(d.run('RunEnd.is("loss")'),lethal);
  assert.equal(d.run('pending.t===before'),lethal);
  assert.equal(d.run('conditionUpdates'),lethal?0:1);
  assert.equal(d.run('physicsContinuation'),lethal?0:1);
});
for(const lethal of [true,false])test('terminal signature damage cannot continue ordinary boss navigation: '+lethal,()=>{
  const d=cityAttackBoundary(lethal);
  d.run(`
    MonsterSignature.exec(attackBoss,'barrage',null);
    const hit=MonsterSignature.marks.at(-1);hit.x=hit.z=0;hit.t=hit.delay;
    let roadReads=0;attackBoss.edgeIdx=0;
    world.edges=[];Object.defineProperty(world.edges,'0',{get(){roadReads++;return undefined;}});
    world.bossProjectiles=[];world.flyingArmor=[];
    updateRunawayBossAI(.05,1);
  `);
  assert.equal(d.run('RunEnd.is("loss")'),lethal);
  assert.equal(d.run('roadReads'),lethal?0:1);
});
for(const lethal of [true,false])test('terminal assault charge cannot steer back onto the road: '+lethal,()=>{
  const d=cityAttackBoundary(lethal);
  d.run(`
    MonsterKit.type=()=>MONSTER_TYPES.assault;
    attackBoss.x=0;attackBoss.z=-2;attackBoss.stunTimer=0;
    attackBoss.life.charge={phase:'run',ux:0,uz:1,done:0,len:50,hit:false,line:null};
    let roadReads=0; BossNav.nearestMain=()=>{roadReads++;return null;};
    FXPool.spawnSkidMark=silent;
    MonsterKit.updateCharge(attackBoss,.02,2);
  `);
  assert.equal(d.run('RunEnd.is("loss")'),lethal);
  assert.equal(d.run('roadReads'),lethal?0:1);
  assert.equal(d.run('attackBoss.life.charge'),null);
});

// Bonus stage resources belong to their attempt, not to the next city build.
// Exercise actual stage cleanup both on an explicit abort and on the shared
// lifecycle boundary, before any subsequent city is built.
for (const end of ['abort','run','tour','swept']) {
  test('escape walls retire once at '+end+' boundary', () => {
    const d=escapeFixture();
    d.run(`
      world.edges=[{ax:0,az:0,bx:100,bz:0,dx:100,dz:0,lenSq:10000,halfW:8}];
      BonusRunner.active=BonusEscape; BonusEscape.setup({boss:attackBoss});
      var walls=BonusEscape.walls, inst=0;
      walls.addEventListener('dispose',()=>inst++); watchAttack([walls]);
      if ('${end}'==='swept') {
        disposeCityObjects(cityWorldGroup); cityWorldGroup.remove(...cityWorldGroup.children);
        BonusRunner.abort();
      } else if ('${end}'==='abort') BonusRunner.abort();
      else if ('${end}'==='run') TourScope.newRun();
      else TourScope.newTour();
    `);
    assert.equal(d.run('BonusRunner.active===null'),true);
    assert.equal(d.run('walls.parent===null'),true,'the old stage no longer owns visible walls');
    assert.equal(d.run('inst'),1,'instance buffers disposed exactly once');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    d.run('BonusRunner.abort(); TourScope.newRun()');
    assert.equal(d.run('inst'),1);
  });
}
test('a retry starts with no previous escape wall-impact cooldown', () => {
  const d=escapeFixture();
  d.run(`
    world.edges=[{ax:0,az:0,bx:100,bz:0,dx:100,dz:0,lenSq:10000,halfW:8}];
    BonusRunner.active=BonusEscape; BonusEscape.setup({boss:attackBoss});
    app.px=50;app.pz=20;app.speed=20; BonusEscape.afterPhysics(.01);
  `);
  assert.equal(d.run('BonusEscape.wallCd'),.5);
  d.run(`
    BonusRunner.abort();BonusRunner.active=BonusEscape;BonusEscape.setup({boss:attackBoss});
    var atStart=BonusEscape.wallCd;
    app.px=50;app.pz=20;app.speed=20;BonusEscape.afterPhysics(.01);
  `);
  assert.equal(d.run('atStart'),0);
  assert.equal(d.run('app.speed'),13,'the first wall hit of the new attempt is not suppressed');
});

for (const boundary of ['run','tour']) for(const stage of ['ring','grandprix']) {
  test('bonus '+stage+' resources leave on a '+boundary+' boundary without a rebuild',()=>{
    const d=attackResources();
    d.run(`
      if ('${stage}'==='ring'){
        OpeningActionGuide.pads=[]; BonusRunner.setHud=silent;
        RingRush._goldMatcap=function(){return this._mc||(this._mc=new THREE.Texture())};
        RingRush._glintTex=function(){return this._gt||(this._gt=new THREE.Texture())};
        world.edges=[{len:90,name:'Road',dx:90,dz:0,ax:0,az:0,nx:0,nz:1,halfW:8}];
        RingRush.setup();BonusRunner.active=RingRush;
        watchAttack(RingRush.rings.map(r=>r.mesh),[RingRush._mc,RingRush._gt]);
      }else{
        var prevCreate=document.createElement;
        document.createElement=name=>name==='canvas'?{getContext:()=>({fillText:silent,fillRect:silent})}:prevCreate(name);
        GrandPrix._prep();GrandPrix.decor=GrandPrix._buildDecor();cityWorldGroup.add(GrandPrix.decor);
        watchAttack([GrandPrix.decor]);BonusRunner.active=GrandPrix;
      }
      BonusRunner.phase='count';StageFlow.showCountdown(); BonusRunner._hud(true);
      if('${boundary}'==='run')TourScope.newRun();else TourScope.newTour();
    `);
    assert.equal(d.run('BonusRunner.active===null'),true);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    assert.equal(d.get('countdownOverlay').classList.contains('hidden'),true);
    assert.equal(d.get('bonusHud').classList.contains('hidden'),true);
  });
}

for (const end of ['abort','run','tour','complete']) test('grand prix flyby completion is not credited by '+end,()=>{
  const d=grandPrixIntro();
  if(end==='abort')d.run('BonusRunner.abort()');
  else if(end==='run')d.run('TourScope.newRun()');
  else if(end==='tour')d.run('TourScope.newTour()');
  else d.run('GrandPrix._endFlyby()');
  assert.equal(d.run('GrandPrix._fly===null'),true);
  assert.equal(d.run("Story.seen('grandprix')"),end==='complete');
  assert.equal(d.app.banners,end==='complete'?1:0);
  assert.equal(d.get('gpFly').className,'');
  assert.equal(d.run("document.body.classList.contains('gp-flyby')"),false);
});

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

for (const controller of ['FreezeCine','ThawCine']) for (const end of ['finish','cancel']) {
  test('cinematic scheduled sounds stop with '+controller+' '+end+' without stopping other work',()=>{
    const d=phaseAudioFixture();
    d.run(`
      var cine=${controller}; cine.active=true; cine.done=()=>continuation++;
      cine._sound();
      var pending=phaseSources.filter(futureSample);
      var other=SfxBank.play('test',{delay:9});
      SfxBank.ctx.currentTime=10.1;
      cine.${end}();
      cine.${end}();
    `);
    assert.ok(d.run('pending.length>0'));
    assert.equal(d.run('pending.every(s=>s.stops.length===1 && s.stops[0]<=SfxBank.ctx.currentTime)'),true);
    assert.equal(d.run('other.stops.length'),0,'unrelated scheduled audio keeps its lifetime');
    assert.equal(d.run('continuation'),end==='finish'?1:0);
    d.run('TourScope.newRun()');
    assert.equal(d.run('other.stops.length'),1);
    assert.equal(d.run('pending.every(s=>s.stops.length===1)'),true,'the later run boundary cannot release the same source twice');
  });
}
for(const [label,action] of [
  ['interrupted attack','FinalDuel._cancelAttack()'],
  ['hazards cleared','FinalDuel._clearHazards()'],
  ['cleanup','FinalDuel.cleanup()'],
  ['retry/new run','TourScope.newRun()'],
  ['new tour','TourScope.newTour()'],
  ['replacement warning','FinalDuel._chargeUp(FinalDuel.BEAM.warn)']
]) test('beam warning belongs to the active attack: '+label,()=>{
  const d=phaseAudioFixture();
  d.run(`
    FinalDuel._chargeUp(FinalDuel.BEAM.warn);
    var warning=phaseSources.filter(s=>s.kind==='osc');
    var other=SfxBank.play('test',{delay:9});
    SfxBank.ctx.currentTime=10.2;
    ${action};
  `);
  assert.equal(d.run('warning.length'),2);
  assert.equal(d.run('warning.every(s=>s.stops.length===2 && s.stops[1]<=SfxBank.ctx.currentTime)'),true,
    'the canceled warning must not whine after its attack has gone');
  const global=label==='retry/new run'||label==='new tour';
  assert.equal(d.run('other.stops.length'),global?1:0);
  if(label==='replacement warning') {
    assert.equal(d.run('phaseSources.filter(s=>s.kind==="osc"&&!warning.includes(s)).length'),2);
    assert.equal(d.run('phaseSources.filter(s=>s.kind==="osc"&&!warning.includes(s)).every(s=>s.stops.length===1)'),true);
  }
  d.run('FinalDuel._cancelAttack(); TourScope.newRun()');
  assert.equal(d.run('warning.every(s=>s.stops.length===2)'),true);
});

test('a naturally ended beam warning is not stopped again by run cleanup',()=>{
  const d=phaseAudioFixture();
  d.run(`FinalDuel._chargeUp(FinalDuel.BEAM.warn); var warning=phaseSources.slice();
    warning.forEach(s=>s.onended?.()); SfxBank.ctx.currentTime=12; TourScope.newRun();`);
  assert.equal(d.run('warning.every(s=>s.stops.length===1)'),true);
});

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
for (const outcome of ['blocked lookup','successful lookup','late rejection','run boundary','tour boundary','skip/restart']) {
  test('ending clip lookup deadline and scope: '+outcome,async()=>{
    const d=pendingClipEnding(); await endingMicrotasks();
    assert.equal(typeof d.app.clipRead,'function');
    assert.equal(d.app.builds,0);
    const old=d.app.clipRead;
    if(outcome==='successful lookup') {
      old({blob:{size:50000}}); await endingMicrotasks();
      assert.equal(d.app.builds,1);
      assert.equal(d.run('EndingTour.clip.blob.size'),50000);
      d.run('advanceResourceClock(4000)');
      assert.equal(d.app.builds,1);
      return;
    }
    if(outcome==='run boundary'||outcome==='tour boundary'||outcome==='skip/restart') {
      if(outcome==='skip/restart')d.run('EndingTour.finish(); EndingTour.play(resumeEnding)');
      else d.run('TourScope.'+(outcome==='run boundary'?'newRun':'newTour')+'()');
      old({blob:{size:50000}}); await endingMicrotasks();
      assert.equal(d.app.builds,0);
      return;
    }
    d.run('advanceResourceClock(2999)'); await endingMicrotasks(); assert.equal(d.app.builds,0);
    d.run('advanceResourceClock(1)'); await endingMicrotasks();
    assert.equal(d.app.builds,1,'without a clip, the city drive must still start');
    assert.equal(d.run('EndingTour.clip'),null);
    if(outcome==='late rejection')d.app.clipReadError(Error('late indexedDB error'));
    else old({blob:{size:50000}});
    await endingMicrotasks();
    assert.equal(d.app.builds,1);
    assert.equal(d.run('EndingTour.clip'),null,'late media cannot replace the current shot');
  });
}

for(const failure of ['synchronous play error','ended before playing','asynchronous play rejection']) {
  test('ending clip fallback releases media on '+failure,async()=>{
    const d=endingFlowFixture(); runClock(d);
    d.run(`
      var revoked=0;
      globalThis.URL={createObjectURL:()=> 'blob:failed',revokeObjectURL:()=>revoked++};
      EndingTour.active=true; EndingTour.i=0; EndingTour.phase='shot';
      var el=EndingTour._el(), video=el.querySelector('video');
      video.pause=silent; video.removeAttribute=()=>{video.src='';}; video.load=silent;
      video.play=()=>${failure==='synchronous play error'?'(()=>{throw new Error("play unavailable")})()':failure==='asynchronous play rejection'?'Promise.reject(new Error("play refused"))':'Promise.resolve()'};
      EndingTour.clip={blob:{}};
      var finished=false, failureError=null;
      EndingTour._endShot().then(()=>finished=true,e=>{failureError=e;finished=true;});
      if('${failure}'==='ended before playing')video.onended();
    `);
    await endingMicrotasks();
    assert.equal(d.run('finished && !failureError'),true,'the optional clip must settle the wait');
    assert.equal(d.run('EndingTour.phase'),'out');
    assert.equal(d.run('revoked'),1);
    assert.equal(d.run('video.src'),'');
    assert.equal(d.run('EndingTour._cancelClip'),null);
  });
}

for(const result of ['data','fallback','timeout error','run boundary','tour boundary','condition ended']) {
  test('TourScope deadline releases its waiter and timer exactly once: '+result,async()=>{
    const d=setup(); runClock(d);
    d.run(`
      var deadlineResult='pending', releaseCount=0, wanted=true;
      var source=new Promise((resolve,reject)=>{app.readDone=resolve;app.readFail=reject;});
      var task=TourScope.task('run',()=>wanted);
      task.until(source,()=>releaseCount++,${result==='timeout error'?'{ms:30}':'{ms:30,fallback:null}'})
        .then(v=>deadlineResult=v,e=>deadlineResult=TourScope.ended(e)?'ended':e.message);
    `);
    if(result==='data')d.app.readDone('data');
    else if(result==='run boundary')d.run('TourScope.newRun()');
    else if(result==='tour boundary')d.run('TourScope.newTour()');
    else {
      if(result==='condition ended')d.run('wanted=false');
      d.run('advanceResourceClock(30)');
    }
    await endingMicrotasks();
    const expected={data:'data',fallback:null,'timeout error':'slow','run boundary':'ended','tour boundary':'ended','condition ended':'ended'}[result];
    assert.equal(d.run('deadlineResult'),expected);
    assert.equal(d.run('releaseCount'),1);
    assert.equal(d.run('TourScope._awaits.size'),0);
    // The backup deadline must be canceled on success or cancellation, and
    // a stale I/O result/rejection must not reopen its settled waiter.
    assert.equal(d.run('[...timers.values()].filter(t=>t.at===1030).length'),0);
    d.app.readFail(Error('late failure')); d.run('advanceResourceClock(100)');
    await endingMicrotasks();
    assert.equal(d.run('deadlineResult'),expected);
    assert.equal(d.run('releaseCount'),1);
  });
}

// Core progress maps are persisted independently. The same typed merge rules
// must apply to the boot snapshot and later local/cloud reconciliation.
for (const [label, brokenKey, raw] of [
  ['bad PB JSON', 'globerun_boss_records_v7', '{'],
  ['bad clears JSON', 'globerun_cleared_v7', '{'],
  ['bad stars JSON', 'globerun_stars_v1', '{'],
  ['scalar PB map', 'globerun_boss_records_v7', '"old"'],
  ['array clears map', 'globerun_cleared_v7', '[true]'],
  ['array stars map', 'globerun_stars_v1', '[3]'],
]) {
  test('core progress boot recovers independent fields: '+label, () => {
    const local = new Map([
      ['globerun_boss_records_v7', '{"seoul__car":30}'],
      ['globerun_cleared_v7', '{"seoul":true}'],
      ['globerun_stars_v1', '{"seoul":3}'],
      ['globerun_locked_next_v8','tokyo'], ['globerun_lang_v6','en']
    ]);
    local.set(brokenKey, raw);
    const d = setup(local);
    assert.deepEqual({...d.app.records}, brokenKey.includes('records') ? {} : {seoul__car:30});
    assert.deepEqual({...d.app.clearedRegions}, brokenKey.includes('cleared') ? {} : {seoul:true});
    assert.deepEqual({...d.app.cityStars}, brokenKey.includes('stars') ? {} : {seoul:3});
    assert.equal(d.app.lockedNextCityId,'tokyo');
    assert.equal(d.app.lang,'en');
    // A subsequent real save must persist a new win, even after a damaged map.
    d.run("app.records.tokyo__car=25; app.clearedRegions.tokyo=true; app.cityStars.tokyo=2; savePbRecords()");
    const again = setup(local);
    assert.equal(again.app.records.tokyo__car,25);
    assert.equal(again.app.clearedRegions.tokyo,true);
    assert.equal(again.app.cityStars.tokyo,2);
  });
}

test('core progress boot does not admit invalid entries, and retains healthy siblings', () => {
  const local = new Map([
    ['globerun_boss_records_v7','{"seoul__car":30,"tokyo__car":true,"bad__car":[2],"paris__car":-20,"constructor":1}'],
    ['globerun_cleared_v7','{"seoul":true,"tokyo":"false","paris":false,"__proto__":true}'],
    ['globerun_stars_v1','{"seoul":3,"tokyo":"2","paris":999,"rome":1.5,"bad":-2,"carry-tour":42,"gift-first":2,"constructor":2}']
  ]);
  const d = setup(local);
  assert.deepEqual({...d.app.records},{seoul__car:30});
  assert.deepEqual({...d.app.clearedRegions},{seoul:true});
  assert.deepEqual({...d.app.cityStars},{seoul:3,'carry-tour':42,'gift-first':2});
  assert.equal(d.run('Parts.earned()'),47);
});

test('core progress retains valid legacy keys and zero scores across boot/reload', () => {
  const local = new Map([
    ['globerun_boss_records_v7','{"seoul__car":30.25,"seoul__bike__hard":19.5}'],
    ['globerun_cleared_v7','{"seoul":true}'],
    ['globerun_stars_v1','{"seoul":3,"rings":0,"carry-tour":42,"gift-first":2}']
  ]);
  const d=setup(local); d.run('savePbRecords()');
  const fresh=setup(local);
  assert.deepEqual({...fresh.app.records},{seoul__car:30.25,seoul__bike__hard:19.5});
  assert.deepEqual({...fresh.app.cityStars},{seoul:3,rings:0,'carry-tour':42,'gift-first':2});
});

test('grand prix start lights: one lamp per count beat, all green on GO', () => {
  const gp = fs.readFileSync(path.resolve(__dirname, '../../src/05o_grand_prix.js'), 'utf8');
  const build = gp.slice(gp.indexOf('this.lights = [];'), gp.indexOf('g.add(gantry);'));
  const n = Number((build.match(/for \(let i = 0; i < (\d+); i\+\+\)/) || [])[1]);
  assert.equal(n, 3, 'three lamps for 3, 2, 1');
  const expr = (gp.match(/const lit = (BonusRunner\.phase === 'count' \? [^;]+);/) || [])[1];
  assert.ok(expr, 'lit expression');
  const f = new Function('BonusRunner', 'return ' + expr.replace(/this\.lights\.length/g, String(n)));
  assert.deepEqual([-1, 0, 1, 2].map((s) => f({ phase: 'count', countStep: s })), [0, 1, 2, 3], 'beat 3 lights one, beat 1 lights all three');
  assert.equal(f({ phase: 'intro', countStep: 2 }), 0);
});

// Run-owned warnings must not survive the warning/chase phase. SfxBank's
// existing owner-aware scheduler is the central release mechanism, including
// synthesized audio (which is independent of TourScope's JS timers).
for (const [label, action] of [
  ['early rampage','StageFlow.startRampage()'],
  ['aborted flow','StageFlow.abort()'],
  ['new run','TourScope.newRun()'],
  ['new tour','TourScope.newTour()'],
  ['replacement','StageFlow._siren()']
]) test('city siren follows its warning phase: '+label,()=>{
  const d=phaseAudioFixture();
  d.run(`
    StageFlow.boss=null; StageFlow.placed=true;
    enterBossIntroCutscene=silent;
    StageFlow._siren();
    var siren=phaseSources[0], other=SfxBank.play('test',{delay:9});
    SfxBank.ctx.currentTime=10.2;
    ${action};
  `);
  assert.equal(d.run('siren.stops.length'),2);
  assert.equal(d.run('siren.stops[1]<=SfxBank.ctx.currentTime'),true);
  const global=label==='new run'||label==='new tour';
  assert.equal(d.run('other.stops.length'),global?1:0);
  if(label==='replacement') assert.equal(d.run('phaseSources.at(-1).stops.length'),1);
  d.run('StageFlow.abort(); TourScope.newRun()');
  assert.equal(d.run('siren.stops.length'),2);
});

test('naturally completed city siren is retired without a second stop',()=>{
  const d=phaseAudioFixture();
  d.run('StageFlow._siren(); var siren=phaseSources[0]; siren.onended?.(); StageFlow.abort(); TourScope.newRun()');
  assert.equal(d.run('siren.stops.length'),1);
});

for(const [label, change] of [
  ['pause','app.paused=true'],
  ['result','app.mode="stageClear"'],
  ['retry','app.mode="diving"'],
  ['globe','app.mode="globe"'],
  ['city drive','app.cityDrive=true; app.phase="cruise"'],
  ['countdown','app.phase="countdown"']
]) test('chase heartbeat does not play or schedule new beats during '+label,()=>{
  const d=phaseAudioFixture();
  d.run(`
    app.mode='driving'; app.phase='chase'; app.paused=false; app.timeLeft=2;
    TensionFX.level=1; TensionFX.beatClock=.99;
    TensionFX.update(.016);
    var beat=phaseSources.slice();
    SfxBank.ctx.currentTime=10.05;
    var other=SfxBank.play('test',{delay:9});
    TensionFX.beatClock=.99;
    ${change};
    TensionFX.update(.016);
  `);
  assert.equal(d.run('beat.length'),2,'active chase still generates both pulses');
  assert.equal(d.run('beat.every(s=>s.stops.length===2 && s.stops[1]<=SfxBank.ctx.currentTime)'),true);
  assert.equal(d.run('phaseSources.length'),3,'no new heartbeat during visual decay');
  assert.equal(d.run('other.stops.length'),0);
});

for(const [label,action] of [['reset','TensionFX.reset()'],['run','TourScope.newRun()'],['tour','TourScope.newTour()']])
test('chase heartbeat releases its scheduled pulses on '+label,()=>{
  const d=phaseAudioFixture();
  d.run(`TensionFX._heartbeat(.9); var beat=phaseSources.slice(); SfxBank.ctx.currentTime=10.05; ${action}`);
  assert.equal(d.run('beat.length'),2);
  assert.equal(d.run('beat.every(s=>s.stops.length===2 && s.stops[1]<=SfxBank.ctx.currentTime)'),true);
});

test('mobile fit: the page reaches into camera cutouts only with their insets, and nothing blurs the live game', () => {
  const root = path.resolve(__dirname, '../../src');
  const html = fs.readFileSync(path.join(root, '01_head_and_ui.html'), 'utf8');
  const meta = (html.match(/<meta name="viewport" content="([^"]+)"/) || [])[1] || '';
  assert.match(meta, /viewport-fit=cover/, 'without viewport-fit=cover every env(safe-area-inset-*) reads 0 on a notched phone');
  const js = fs.readdirSync(root).filter((f) => f.endsWith('.js') && f !== '01b_gemini_audio_assets.js').map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  assert.doesNotMatch(html + js, /backdrop-blur|backdrop-filter\s*:\s*blur/, 'a backdrop blur over the WebGL canvas is redone every frame');
  for (const sel of ['.hud-topright', '#bossIntroOverlay > div', '#mountPick .mp-mid', '#radioLine', '#shopModal .shop-panel'])
    assert.ok(html.split('\n').some((l) => l.includes(sel) && /safe-area-inset/.test(l)), sel + ' keeps clear of the cutout');
});

test('mobile fit: small controls get a 44 px hit area without changing how they look', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../src/01_head_and_ui.html'), 'utf8');
  const block = html.slice(html.indexOf('/* ---- Mobile fit:'), html.indexOf('</style>', html.indexOf('/* ---- Mobile fit:')));
  assert.match(block, /width: max\(100%, var\(--tap-w, var\(--tap, 44px\)\)\); height: max\(100%, var\(--tap-h, var\(--tap, 44px\)\)\);/);
  for (const id of ['#hudPauseBtn', '#introSkipBtn', '#skipReplayBtn', '#trainingSkipBtn', '#cruiseSkipBtn', '#mpGo', '#shopCloseBtn', '#modalGlobeBtn', '#posterGarageBtn', '#optionsModal button'])
    assert.ok(block.includes(id), id + ' has the wider hit area');
});

test('a hit flash fades by the frame time of the canvas that draws it, so it cannot stay on the globe', () => {
  const phys = fs.readFileSync(path.resolve(__dirname, '../../src/04_physics_and_fx.js'), 'utf8');
  const code = phys.slice(phys.indexOf('    const ScreenFlash = {'), phys.indexOf('    const PhysicsArena = {'));
  let reduced = false;
  const SF = vm.runInNewContext(code + '; ScreenFlash', { Comfort: { flash: () => (reduced ? 0.2 : 1) } });
  const fills = [];
  const ctx = { save() {}, restore() {}, fillRect() { fills.push(this.globalAlpha); }, globalAlpha: 1, fillStyle: '' };
  SF.set(0.18, '#fde047');   // the winning ram's gold flash, set on the last frame of the run
  for (let i = 0; i < 10; i++) SF.draw(ctx, 844, 390, 1 / 60);   // globe frames: no physics update runs
  assert.equal(SF.alpha, 0, 'gone within a sixth of a second');
  assert.ok(fills.length >= 1 && fills.length < 10, 'drawn only while it lasts');
  SF.set(0.3, '#ef4444'); SF.set(0.1, '#fff');
  assert.equal(SF.hex, '#ef4444', 'a weaker flash does not replace a stronger one');
  SF.clear(); assert.equal(SF.alpha, 0);
  reduced = true; fills.length = 0; SF.set(0.3, '#fff'); SF.draw(ctx, 1, 1, 0);
  assert.ok(Math.abs(fills[0] - 0.06) < 1e-9, 'the reduce-flash option scales it');
  const boot = fs.readFileSync(path.resolve(__dirname, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const overlay = boot.slice(boot.indexOf('function renderSpeedStreaksAndPopups('), boot.indexOf('if (FXPool.impactBursts2D.length > 0'));
  assert.match(overlay, /ScreenFlash\.draw\(ctx, cw\.width, cw\.height, _lensDt\);/);
  assert.doesNotMatch(phys + boot, /screenFlashAlpha|screenFlashHex/, 'no second copy of the flash state');
  assert.match(boot.slice(boot.indexOf('const RUN_RELEASES = ['), boot.indexOf('];', boot.indexOf('const RUN_RELEASES = ['))), /\['ScreenFlash', \(\) => ScreenFlash\.clear\(\)\]/);
});

// ---- Save sections: one schema, one join per JSON key, the same laws for all ----------------------
{
  const srcDir = path.join(root, 'src');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js') && f !== '01b_gemini_audio_assets.js');
  const source = files.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');

  test('every storage key the game uses is declared once in the save schema', () => {
    const d = setup();
    const schema = d.run('SaveStore.SCHEMA');
    const notStorage = new Set(['globerun_', 'globerun_tab_standby', 'globerun_clips_v1']);   // a prefix, sessionStorage, an IndexedDB name
    const used = new Set([...source.matchAll(/'(globerun_[a-z0-9_]+)'/g)].map((m) => m[1]).filter((k) => !notStorage.has(k)));
    const missing = [...used].filter((k) => !schema[k]);
    assert.deepEqual(missing, [], 'declare these in SaveStore.SCHEMA');
    const unused = Object.keys(schema).filter((k) => !used.has(k));
    assert.deepEqual(unused, [], 'schema entries nothing uses');
  });

  test('structured saves are read and written only through SaveStore', () => {
    const save = fs.readFileSync(path.join(srcDir, '05h_cloud_save.js'), 'utf8');
    const store = save.slice(save.indexOf('    const SaveStore = {'), save.indexOf('\n    };', save.indexOf('    const SaveStore = {')));
    const outside = source.replace(store, '');
    assert.doesNotMatch(outside, /JSON\.parse\(\s*(localStorage|this\._raw|raw)\b[^)]*getItem/, 'parse stored JSON with SaveStore.peek/local/read');
    assert.doesNotMatch(outside, /localStorage\.setItem\([^;]*JSON\.stringify/, 'write structured values with SaveStore.write');
    assert.doesNotMatch(outside, /readLocalMetadataMap\(/, 'the old per-module map reader is gone');
  });

  test('every JSON key in the schema has a join, and New Game removes exactly the keys marked for it', () => {
    const d = setup();
    const r = JSON.parse(d.run(`JSON.stringify({ json: Object.keys(SaveStore.SCHEMA).filter((k) => SaveStore.SCHEMA[k].kind === 'json'), bound: Object.keys(SaveStore._joins), drop: SaveStore.newTourKeys() })`));
    assert.deepEqual(r.bound.sort(), r.json.sort());
    assert.deepEqual(r.drop.sort(), ['globerun_cleared_v7', 'globerun_garage_hint', 'globerun_locked_next_v8', 'globerun_parts_v1', 'globerun_special_v1', 'globerun_stars_v1', 'globerun_story_v1'].sort());
  });

  // Two different valid saves per key (a, b), as the game writes them.
  const FIXTURES = `({
    globerun_cleared_v7: [{ 'seoul-gwanghwamun': true, 'busan-haeundae': true }, { 'tokyo-shibuya': true }],
    globerun_stars_v1: [{ 'seoul-gwanghwamun': 3, 'busan-haeundae': 1, 'carry-tour': 12 }, { 'seoul-gwanghwamun': 2, 'tokyo-shibuya': 3 }],
    globerun_boss_records_v7: [{ 'seoul-gwanghwamun': 52.3, 'busan-haeundae': 40 }, { 'seoul-gwanghwamun': 50 }],
    globerun_special_v1: [{ done: { [SpecialStages.BONUSES[0].city.id]: true }, finalBeaten: false, perks: { hearts: 1, power: 0 } },
                          { done: { [SpecialStages.BONUSES[1].city.id]: true }, finalBeaten: true, perks: { hearts: 0, power: 0.2 } }],
    globerun_parts_v1: [{ engine: 2, body: 1, ram: 0, core: { car: 1, bike: 0, hippo: 0, dino: 0 } }, { engine: 1, body: 3, ram: 1, core: { car: 0, bike: 2, hippo: 0, dino: 0 } }],
    globerun_story_v1: [{ opening: 1, rings: 1 }, { final: 1 }],
    globerun_journey_v1: [{ order: ['seoul-gwanghwamun', 'busan-haeundae'], mounts: { car: 2 }, ride: { car: 30 }, losses: { 'busan-haeundae': 1 }, rides: { 'seoul-gwanghwamun': 'car' }, clutch: { id: 'seoul-gwanghwamun', left: 2.5 }, rams: 10, sec: 100 },
                          { order: ['tokyo-shibuya'], mounts: { bike: 1 }, ride: { bike: 12 }, losses: {}, rides: { 'tokyo-shibuya': 'bike' }, clutch: { id: 'tokyo-shibuya', left: 1.5 }, rams: 4, sec: 40 }],
    globerun_tourstory_v1: [Object.keys(TourStory.LINES).slice(0, 2).map(Number), Object.keys(TourStory.LINES).slice(2, 3).map(Number)],
    globerun_mode_v1: [{ id: 'hard', picked: true, tourMin: 'normal', lastClear: 'easy', cleared: { easy: 1, normal: 2, hard: 0 } },
                       { id: 'easy', picked: true, tourMin: 'easy', lastClear: null, cleared: { easy: 0, normal: 3, hard: 1 } }],
    globerun_trophies_v1: [{ first: 1700000000000, gp: 1700000001000 }, { first: 1690000000000, tour: 1700000002000 }],
    globerun_pace_v1: [{ 'seoul-gwanghwamun': { hp: [1000, 800, 0], at: 10 } }, { 'seoul-gwanghwamun': { hp: [1000, 500, 0], at: 20 }, 'tokyo-shibuya': { hp: [1000, 1, 0], at: 5 } }],
    globerun_hints: [{ dash: 1, item_boost: 1 }, { ram: 1 }]
  })`;
  // Values no field of any section accepts.
  const BAD = [null, -7, 'abc', '', [], {}, { x: 1 }, [null, 'x'], 1e300, -0.5];
  // (Maps keyed by free-form ids, such as best times, cannot tell a stray key from a real one, so the
  // garbage here is wrong in type, not in name.)
  const GARBAGE = [undefined, null, 0, 1, -1, 'x', '', true, false, [], ['a', null, {}], {}, { constructor: 1 }, { __proto__: 1, toString: 'x' },
    { a: { b: { c: [] } } }, JSON.parse('{"__proto__":{"polluted":1}}'), [[[]]], { done: 'x', perks: 'five', core: [], order: 'abc', cleared: 'x' }];
  // Every way to corrupt one field of a valid save (an object field, an array entry), plus prototype-named extras.
  function mutations(v) {
    const out = [];
    const walk = (node, setters) => {
      if (Array.isArray(node)) node.forEach((x, i) => { setters.forEach(() => {}); BAD.forEach((b) => out.push(setAt(v, [...setters, i], b))); if (x && typeof x === 'object') walk(x, [...setters, i]); });
      else if (node && typeof node === 'object') Object.keys(node).forEach((k) => { BAD.forEach((b) => out.push(setAt(v, [...setters, k], b))); if (node[k] && typeof node[k] === 'object') walk(node[k], [...setters, k]); });
    };
    walk(v, []);
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const k of ['constructor', 'toString', 'hasOwnProperty']) out.push(Object.assign(JSON.parse(JSON.stringify(v)), { [k]: 1 }));
    return out;
  }
  function setAt(v, pathKeys, value) {
    const c = JSON.parse(JSON.stringify(v));
    let n = c; for (let i = 0; i < pathKeys.length - 1; i++) n = n[pathKeys[i]];
    n[pathKeys[pathKeys.length - 1]] = value;
    return c;
  }
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  // Compare as data: arrays keep their order, object keys do not have one.
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((kk) => [kk, v[kk]])) : v));

  test('save joins: total, stable, and a damaged copy never costs a valid sibling', () => {
    const d = setup();
    const fx = d.run(FIXTURES);
    const schema = d.run('SaveStore.SCHEMA');
    const join = (key, ...s) => clone(d.run('SaveStore.join').call(d.run('SaveStore'), key, ...s.map(clone)));
    const problems = [];
    for (const key of Object.keys(schema).filter((k) => schema[k].kind === 'json')) {
      assert.ok(fx[key], 'fixture for ' + key);
      const [a, b] = fx[key];
      for (const g of GARBAGE) {
        let out;
        try { out = join(key, g); } catch (e) { problems.push(`${key}: throws on ${JSON.stringify(g)}: ${e.message}`); continue; }
        if (canon(join(key, out)) !== canon(out)) problems.push(`${key}: unstable on ${JSON.stringify(g)}`);
      }
      for (const v of [a, b]) {
        const base = join(key, v);
        if (canon(join(key, base)) !== canon(base)) problems.push(`${key}: join of a valid save is not stable`);
        if (canon(base) === canon(join(key))) problems.push(`${key}: the fixture holds nothing valid`);
        for (const m of mutations(v)) {
          let got;
          try { got = join(key, v, m); } catch (e) { problems.push(`${key}: throws on ${JSON.stringify(m)}`); continue; }
          if (canon(got) !== canon(base)) problems.push(`${key}: ${JSON.stringify(m).slice(0, 120)} changed a valid save to ${JSON.stringify(got).slice(0, 120)}`);
          for (const g of GARBAGE) if (canon(join(key, v, g)) !== canon(base)) { problems.push(`${key}: garbage ${JSON.stringify(g)} changed a valid save`); break; }
        }
      }
    }
    assert.deepEqual(problems.slice(0, 20), []);
  });

  test('union saves: the same result in any order, and nothing valid from either side is lost', () => {
    const d = setup();
    const fx = d.run(FIXTURES);
    const schema = d.run('SaveStore.SCHEMA');
    const join = (key, ...s) => clone(d.run('SaveStore.join').call(d.run('SaveStore'), key, ...s.map(clone)));
    const problems = [];
    for (const key of Object.keys(schema).filter((k) => schema[k].merge === 'union')) {
      const [a, b] = fx[key];
      const ab = join(key, a, b), ba = join(key, b, a);
      if (canon(ab) !== canon(ba)) problems.push(`${key}: order matters: ${JSON.stringify(ab)} vs ${JSON.stringify(ba)}`);
      for (const side of [a, b]) if (canon(join(key, ab, side)) !== canon(ab)) problems.push(`${key}: joining a source again changes the union`);
      for (const m of mutations(a)) if (canon(join(key, m, b, a)) !== canon(ab)) { problems.push(`${key}: a damaged third copy changed the union`); break; }
    }
    assert.deepEqual(problems, []);
  });
}

// A failed local tour-ID write does not make the old tour's cache belong to the new run.
test('a reset with a failed tour stamp preserves the previous tour and isolates its radio queue', () => {
  const stored = new Map([
    ['globerun_newgame_at','100'],
    ['globerun_cleared_v7','{"seoul-gwanghwamun":true}'],
    ['globerun_stars_v1','{"seoul-gwanghwamun":3}'],
    ['globerun_special_v1','{"done":{"bonus-escape":true}}'],
    ['globerun_parts_v1','{"engine":2}'],
    ['globerun_story_v1','{"opening":1}'],
    ['globerun_journey_v1','{"rams":8}'],
    ['globerun_tourstory_v1','[5]'],
    ['globerun_mode_v1','{"id":"hard","picked":true,"cleared":{"hard":2}}'],
  ]);
  const d = radioFixture(setup(stored));
  const keys = [...stored.keys()].filter(k=>k!=='globerun_save_backup');
  const before = new Map(keys.map(k=>[k,stored.get(k)]));
  d.run(`
    const originalSet = localStorage.setItem;
    localStorage.setItem = function(k,v) {
      if (k === 'globerun_newgame_at') throw new Error('tour stamp failed');
      return originalSet.call(this,k,v);
    };
    resetProgressForNewGame(101);
    TourStory.onShard(1);
  `);
  assert.equal(d.run('currentTourId()'),101);
  assert.equal(d.run('TourStory._next()'),1, 'never read the old tour radio queue');
  assert.deepEqual(pendingRadio(d),[1]);
  d.run("Story._mark('rings'); SpecialStages.save(); Parts.save(); Journey.ram(); Journey.flushPending()");
  for (const [key,value] of before) assert.equal(stored.get(key),value,key+' is still owned by the older tour');
  assert.equal(d.run('Story.seen("opening")'),false);
  assert.equal(d.run('Story.seen("rings")'),true);
  assert.equal(d.run('GameMode.state.cleared.hard'),2);
  assert.equal(d.run('GameMode.state.picked'),false);
  const fresh = setup(stored);
  assert.equal(fresh.run('currentTourId()'),100);
  assert.equal(fresh.run('Story.seen("opening")'),true);
  assert.equal(fresh.run('Journey.snapshot().rams'),8);
});

test('garage visit cannot mark another tour as guided after its ID write failed', () => {
  const stored = new Map([['globerun_newgame_at','100'], ['globerun_garage_hint','0']]);
  const d = garageLobby(stored);
  d.run(`
    const originalSet = localStorage.setItem;
    localStorage.setItem = function(k,v) {
      if (k === 'globerun_newgame_at') throw new Error('tour stamp failed');
      return originalSet.call(this,k,v);
    };
    resetProgressForNewGame(101);
    app.cityStars = {seoul:3};
    StarShop.maybeGuide();
    StarShop.open();
  `);
  assert.ok(!d.get('shopModal').classList.contains('hidden'), 'new tour can still visit its garage');
  assert.equal(stored.get('globerun_garage_hint'),'0', 'older tour guide flag is unchanged');
});
