// node --test tools/qa/unit/audio.cjs
// audio tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');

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
for(const [boundary,action] of [
  ['retry/dive','loadAndDiveIntoCity()'],
  ['auto flight','StageTransit.begin(GLOBE_CITIES[0],GLOBE_CITIES[1]); StageTransit.buildPromise'],
  ['local new game','resetProgressForNewGame(123)'],
  ['new tour after the ending','AfterEnding.begin()'],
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
test('playing Grand Prix voice is stopped at the cloud tour reset before flyby cleanup',async()=>{
  const d=voiceFixture();
  d.run('GrandPrix.racers=[{s:1}]; GrandPrix.flyby(silent); GrandPrix._flyVoice(STORY_SCENES.grandprix[0].id); resolveVoice(0,"gp")');
  await voiceSettled();
  d.run('CloudSave._merge({newGameAt:123})');
  assert.deepEqual(Array.from(d.run('stopped')),['gp']);
  assert.equal(d.run('GrandPrix._flySrc'),null);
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
for(const [boundary,action] of [
  ['retry/dive','loadAndDiveIntoCity()'],
  ['auto flight','StageTransit.begin(GLOBE_CITIES[0],GLOBE_CITIES[1]); StageTransit.buildPromise'],
  ['local new game','resetProgressForNewGame(123)'],
  ['new tour after the ending','AfterEnding.begin()'],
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

test('music dips are held together: a short hit dip never lets the music up under a voice line', () => {
  const code = fs.readFileSync(path.resolve(QA, '../../src/02_wasm_and_audio.js'), 'utf8');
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
  const code = fs.readFileSync(path.resolve(QA, '../../src/02b_sfx_bank.js'), 'utf8');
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

// The mix (2026-12): the car's engine used to run 20 dB over the music, and nothing had a place in space.
function mixFixture() {
  const d = setup();
  d.run(`
    const P = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
    const N = () => ({ gain: P(), frequency: P(), Q: P(), pan: P(), playbackRate: P(), connect(n) { return n; }, start() {}, stop() {} });
    const ctx = { currentTime: 1, createBufferSource: N, createBiquadFilter: N, createGain: N, createStereoPanner: N, createOscillator: N };
    Object.assign(SfxBank, { ctx, out: N(), loopOut: N(), loops: {}, buffers: { engine_loop: { duration: 8 }, lowboom_0: { duration: 1 } } });
    Object.assign(app, { mode: 'driving', phase: 'chase', paused: false, px: 0, pz: 0, heading: 0, reflexSlowTimer: 0 });
  `);
  return d;
}
test('a sound in the world comes from its own side and fades with distance', () => {
  const d = mixFixture();
  const r = d.run(`(() => { const at = (x, z, h) => { app.heading = h; return SfxBank.hear(x, z); };
    return { right: at(-20, 0, 0).pan, left: at(20, 0, 0).pan, ahead: at(0, 30, 0).pan, turned: at(0, 20, Math.PI / 2).pan, near: at(0, 8, 0).gain, mid: at(0, 60, 0).gain, far: at(0, 300, 0).gain }; })()`);
  // facing +z with y up, the right hand is -x
  assert.ok(r.right > 0.5 && r.left < -0.5 && Math.abs(r.ahead) < 1e-9);
  assert.ok(r.turned > 0.5, 'facing +x, the right hand is +z');
  assert.ok(r.near === 1 && r.mid < 0.6 && r.mid > 0.2 && r.far < 0.03);
  assert.equal(d.run("SfxBank.play('lowboom_0', { at: { x: 0, z: 900 } })"), null, 'too far to hear');
});
test('the monster has its own engine loop, only while it is being chased', () => {
  const d = mixFixture();
  d.run("const b = { x: -30, z: 0, curSpd: 25, spec: { locomotion: 'wheels' } }; FinalDuel.b = null; BossLife.voice(b);");
  assert.deepEqual(d.run("[SfxBank.loops.monster.gain.gain.value > 0.1, SfxBank.loops.monster.pan.pan.value > 0.5, 'engine_loop' in SfxBank.loops]").join(), 'true,true,false');
  // nothing keeps it going in a frame of another phase: it fades out by itself
  d.run("app.phase = 'countdown'; SfxBank.beginFrame(); BossLife.voice(b); SfxBank.beginFrame()");
  assert.equal(d.run('SfxBank.loops.monster.gain.gain.value'), 0);
});
test('the music is muffled in a pause, held back before the start, and opens with the chase', () => {
  const d = mixFixture();
  d.run(`Object.assign(SoundStudio, { ${section('      TONE: { open', '      // At a run boundary the voices stop')} }, { ctx, musicTone: N(), _tone: null })`);
  const tone = (js) => { d.run(js + '; SoundStudio._toneFrame()'); return d.run('SoundStudio.musicTone.frequency.value'); };
  assert.ok(tone("app.phase = 'countdown'") < 3000);
  assert.equal(tone("app.phase = 'chase'"), 20000);
  assert.ok(tone('app.paused = true') < 1000);
  assert.equal(tone('app.paused = false'), 20000);
  assert.ok(tone('app.reflexSlowTimer = 1') < 2000);
  assert.equal(tone("app.mode = 'globe'"), 20000, 'never left muffled outside a run');
});
test('the engine sits under the music and a city without a shore has no surf', () => {
  const code = fs.readFileSync(path.join(root, 'src/02_wasm_and_audio.js'), 'utf8');
  const eng = Number(code.match(/engGain\.gain\.setTargetAtTime\(isGas \? ([0-9.]+)/)[1]), bus = Number(code.match(/this\.musicBus\.gain\.value = ([0-9.]+)/)[1]);
  // Owner, 2026-12-25: at -26 dB the engine was too weak. The recorded engine carries it now; the synth stays a bed.
  assert.ok(eng <= 0.1 && bus >= 2.2, 'the synth stays a bed and the music keeps up with the louder engine');
  assert.match(code, /const wProx = Math\.max\(0, nearWaterFactor \|\| 0\);/);
  assert.match(fs.readFileSync(path.join(root, 'src/06_live_api_gameloop_bootstrap.js'), 'utf8'), /Math\.max\(0, 1\.08 - env\.distToWater \/ 170\)/);
});

test('the music gains weight for the climax only', () => {
  const d = mixFixture();
  d.run(`Object.assign(SoundStudio, { ${section('      TONE: { open', '      // At a run boundary the voices stop')} }, { ctx, musicTone: N(), musicLow: N(), musicAir: N(), _climax: false, _tone: null }); var risers = 0; SfxBank.play = (n) => { if (n === 'life_riser') risers++; };
    app.cityDrive = null; app.timeLeft = 40; world.boss = { hp: 100, maxHp: 100 };`);
  const low = (js) => { d.run(js + '; SoundStudio._toneFrame()'); return d.run('SoundStudio.musicLow.gain.value'); };
  assert.equal(low(''), 0);
  assert.ok(low('app.timeLeft = 14') > 0); low(''); assert.equal(d.run('risers'), 1, 'one riser, not one a frame');
  assert.equal(low('app.paused = true'), 0); assert.equal(low('app.paused = false; app.timeLeft = 40'), 0);
  assert.ok(low('world.boss.hp = 25') > 0); assert.equal(low("app.mode = 'finalTakedownCam'"), 0);
});

test('every city sound is finite, loud enough to hear, and a loop meets itself', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const ctx = { sampleRate: 22050, createBuffer: (c, n, sr) => { const a = new Float32Array(n); return { length: n, getChannelData: () => a }; } };
    return JSON.stringify(Object.keys(LifeSound.DEFS).map((name) => { const a = LifeSound._render(ctx, name).getChannelData(0), pad = Math.round(SFX_LOOP_PAD_SEC * 22050); let pk = 0, ok = true; for (const v of a) { if (!isFinite(v)) ok = false; pk = Math.max(pk, Math.abs(v)); }
      return { name, ok, pk, seam: /_loop$/.test(name) ? Math.abs(a[pad] - a[a.length - pad]) : 0 }; })); })()`));
  assert.ok(r.length >= 14);
  for (const s of r) { assert.ok(s.ok && s.pk > 0.08 && s.pk <= 1, JSON.stringify(s)); assert.ok(s.seam < 0.01, s.name + ' seam ' + s.seam); }
});

test("a chase's own loops end with the run, the ride's stay", () => {
  const d = mixFixture();
  d.run(`SfxBank.buffers.life_heli_loop = { duration: 2.2 }; var ended = 0; const mk = ctx.createBufferSource; ctx.createBufferSource = () => { const n = mk(); n.stop = () => { ended++; }; return n; };
    SfxBank.loop('engine_loop').set(0.3, 1); SfxBank.loop('engine_loop', 'monster').set(0.3, 1); SfxBank.loop('life_heli_loop').set(0.2, 1);
    SfxBank.cancel('someone'); var kept = Object.keys(SfxBank.loops).length; SfxBank.cancel();`);
  assert.equal(d.run('kept'), 3, 'a phase of the run ending stops no loop');
  assert.equal(d.run('Object.keys(SfxBank.loops).join()'), 'engine_loop'); assert.equal(d.run('ended'), 2);
});

// The music plays from a decoded buffer: a loop wraps sample for sample (an <audio loop> hiccups at
// the end of every loop, and an MP3 adds its padding as silence), a new track fades in over the old
// one, pausing fades, and a track is only fetched when it is played.
function deckFixture() {
  const d = setup();
  d.run(`
    var fetched = [], sources = [], failNext = false, el = { src: '', played: 0, paused: true, volume: 1, loop: false,
      play() { this.played++; this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, canPlayType: () => 'probably' };
    const P = () => ({ value: 0, calls: [], setTargetAtTime(v, t) { this.value = v; this.calls.push(['target', v, t]); },
      setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); },
      setValueCurveAtTime(c, t, dur) { this.value = c[c.length - 1]; this.calls.push(['curve', c[c.length - 1], t, dur]); },
      cancelScheduledValues() {}, cancelAndHoldAtTime() {} });
    // 4 s of music at 48 kHz with 1000 samples of codec padding in front and 500 behind
    const track = (tag) => { const n = 48000 * 4, a = new Float32Array(n).fill(0.2); a.fill(0, 0, 1000); a.fill(0, n - 500);
      return { tag, sampleRate: 48000, length: n, duration: n / 48000, getChannelData: () => a }; };
    var mctx = { currentTime: 10,
      createGain: () => ({ gain: P(), connect(n) { return n; }, disconnect() {} }),
      createBufferSource: () => { const s = { loop: false, loopStart: 0, loopEnd: 0, buffer: null, started: null, stopped: null,
        connect(n) { return n; }, disconnect() {}, start(t, o) { this.started = [t, o]; }, stop(t) { this.stopped = t; } }; sources.push(s); return s; },
      decodeAudioData(bytes, ok, bad) { Promise.resolve().then(() => (failNext ? bad() : ok(track(bytes.tag)))); } };
    fetch = (u) => { fetched.push(u); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ tag: u }) }); };
    Object.assign(SoundStudio, { ${section('      MUSIC_XF: 1.6', '      switchBgmMode(mode) {')} });
    SoundStudio.ctx = mctx; SoundStudio.musicBus = { connect(n) { return n; } };
    var deck = SoundStudio._makeMusicDeck(el);
  `);
  return d;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test('the music player loops a decoded track seamlessly, crossfades to the next one, and fades when paused', async () => {
  const d = deckFixture();
  d.run(`deck.src = './assets/music/a.ogg'`);
  assert.equal(d.run('fetched.length'), 0, 'nothing is fetched before the track plays');
  d.run('deck.play()'); await settle(); await settle();
  assert.equal(d.run('fetched.join()'), './assets/music/a.ogg');
  const a = JSON.parse(d.run('JSON.stringify(sources[0])'));
  assert.equal(a.loop, true, 'the buffer loops itself, sample for sample');
  assert.ok(Math.abs(a.loopStart - 1000 / 48000) < 1e-9 && Math.abs(a.loopEnd - (48000 * 4 - 500) / 48000) < 1e-9, 'codec padding is left out of the loop');
  assert.equal(d.run('deck.paused'), false);
  // a new track while playing: the old one keeps playing until the new one is ready, then they cross
  d.run(`mctx.currentTime = 12; deck.src = './assets/music/b.ogg'`);
  assert.equal(d.run('sources[0].stopped'), null, 'no silence while the next track loads');
  await settle(); await settle();
  assert.equal(d.run('sources.length'), 2);
  assert.ok(d.run('sources[0].stopped') >= 12 + d.run('SoundStudio.MUSIC_XF'), 'the old track fades out over the crossfade');
  assert.equal(d.run('sources[1].started[0]'), 12, 'the new track starts as the old one starts to fade');
  // pause and resume: a fade out, and the track carries on where it was
  d.run('mctx.currentTime = 14.5; deck.pause()');
  assert.equal(d.run('deck.paused'), true);
  const stop = d.run('sources[1].stopped');
  assert.ok(stop > 14.5 && stop <= 14.5 + d.run('SoundStudio.MUSIC_OUT') + 0.1, 'paused with a short fade, never a click');
  const at = d.run('deck.currentTime');
  assert.ok(Math.abs(at - (1000 / 48000 + 2.5)) < 1e-6, 'it remembers where it was: ' + at);
  d.run('mctx.currentTime = 20; deck.play()');
  assert.equal(d.run('sources.length'), 3); assert.ok(Math.abs(d.run('sources[2].started[1]') - at) < 1e-6, 'it resumes there');
  // a track changed while paused lets the old one go and loads only when played
  d.run(`deck.pause(); deck.src = './assets/music/c.ogg'`); await settle();
  assert.equal(d.run('fetched.length'), 2);
  d.run('deck.play()'); await settle(); await settle();
  assert.equal(d.run('fetched.length'), 3); assert.equal(d.run('sources.length'), 4);
});

// Chrome drops the 'ended' event of a source nothing refers to when the page is busy as it finishes: the node is
// collected before the event is dispatched (40 of 40 in a page blocked for 0.6 s; 0 of 40 when the source is held).
// A city loads under the music crossfade, so the old track's end was lost there.
test('a track fading out is held by the music player until it has ended', async () => {
  const d = deckFixture();
  d.run(`deck.src = './assets/music/a.ogg'; deck.play()`); await settle(); await settle();
  assert.equal(d.run('deck.leaving'), 0);
  d.run(`mctx.currentTime = 12; deck.src = './assets/music/b.ogg'`); await settle(); await settle();
  assert.equal(d.run('deck.leaving'), 1, 'the old track is held through the crossfade');
  d.run('mctx.currentTime = 13; deck.pause()');
  assert.equal(d.run('deck.leaving'), 2, 'and the paused one through its fade');
  d.run('var cut = 0; sources[0].disconnect = () => { cut++; }; sources[0].onended()');
  assert.equal(d.run('deck.leaving'), 1); assert.equal(d.run('cut'), 1, 'let go and unplugged when it ends');
  d.run('sources[1].onended(); sources[1].onended()');
  assert.equal(d.run('deck.leaving'), 0);
});

// Anything the game does when a sound ends hangs on a source the game itself holds until then.
test('every source whose end the game waits for is held until it ends', () => {
  const held = [/this\.src = s\b/, /_scheduled\.set\(src\b/, /_cueSources\.add\(source\)/, /leaving\.add\(v\)/];
  let sites = 0;
  for (const f of fs.readdirSync(path.join(root, 'src')).filter((n) => /\.js$/.test(n) && !/audio_assets/.test(n))) {
    const lines = fs.readFileSync(path.join(root, 'src', f), 'utf8').split('\n');
    lines.forEach((l, i) => {
      if (!/\b(s|src|source)\.onended\s*=|addEventListener\('ended'/.test(l) || /el\.addEventListener/.test(l)) return;
      sites++;
      const near = lines.slice(Math.max(0, i - 2), i + 3).join('\n');
      assert.ok(held.some((re) => re.test(near)), f + ':' + (i + 1) + ' waits for a source nothing holds: ' + l.trim().slice(0, 90));
    });
  }
  assert.ok(sites >= 5, 'the scan found the sites: ' + sites);
});

test('a music file that cannot be decoded plays through the <audio> element instead', async () => {
  const d = deckFixture();
  d.run(`failNext = true; deck.volume = 0.2; deck.src = './assets/music/x.mp3'; deck.play()`);
  await settle(); await settle(); await settle();
  assert.equal(d.run('el.src'), './assets/music/x.mp3'); assert.equal(d.run('el.played'), 1); assert.equal(d.run('el.volume'), 0.2);
  d.run('deck.pause()'); assert.equal(d.run('el.paused'), true);
  // the next track that decodes takes over from the element
  d.run(`failNext = false; deck.src = './assets/music/y.ogg'; deck.play()`); await settle(); await settle(); await settle();
  assert.equal(d.run('el.paused'), true); assert.equal(d.run('sources.length'), 1);
});

test('the Antarctic final and the ending play their remastered tracks, and every track ships in both formats', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve(QA, '../../assets/music/manifest.json'), 'utf8'));
  for (const [k, v] of Object.entries(manifest)) {
    assert.ok(fs.existsSync(path.resolve(QA, '../../assets/music', v.file)), k + ' mp3');
    assert.ok(fs.existsSync(path.resolve(QA, '../../assets/music', v.file.replace(/\.mp3$/, '.ogg'))), k + ' ogg');
  }
  assert.ok(manifest['antarctica-final'] && manifest.ending, 'both remasters are registered');
  const d = setup();
  d.run(`var sets = [], fake = (name) => ({ isDeck: true, paused: true, trim: 1, _s: '', get src() { return this._s; }, set src(v) { this._s = v; sets.push(name + ':' + this.trim + ':' + v); }, play() { return Promise.resolve(); }, pause() {}, canPlayType: () => '' });
    Object.assign(SoundStudio, { ${section('      MUSIC_XF: 1.6', '      switchBgmMode(mode) {')} ${section('      _musicFile(name) {', '      nextRadioTrack() {')} });
    SoundStudio._cityMusic = ${JSON.stringify(manifest)}; SoundStudio._opusOk = true;
    SoundStudio.audioEl = fake('race'); SoundStudio.endingAudioEl = fake('ending'); SoundStudio.activeBgmAssetKey = null;
    app.cityDrive = false;
    SoundStudio.setCityBgmProfile({ id: 'antarctica-final' });
    SoundStudio._applyEndingTrack();`);
  const sets = d.run('sets.slice()');
  assert.ok(sets.includes('race:1:./assets/music/antarctica-final.ogg'), sets.join());
  assert.ok(sets.includes('ending:' + manifest.ending.gain + ':./assets/music/ending.ogg'), 'the ending keeps the level it was mixed at: ' + sets.join());
});

test('the variants of a sound effect are trimmed to one loudness', () => {
  const d = mixFixture();
  const code = fs.readFileSync(path.resolve(QA, '../../src/02b_sfx_bank.js'), 'utf8');
  const table = JSON.parse(d.run('JSON.stringify(SFX_VARIANT_TRIM_DB)'));
  const all = fs.readdirSync(path.resolve(QA, '../../src')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.resolve(QA, '../../src', f), 'utf8')).join('\n');
  const fams = [...all.matchAll(/pick\('([a-z_]+)', *(\d+)\)/g)];
  assert.ok(fams.length > 10 && code.includes('SFX_VARIANT_TRIM_DB'));
  for (const [, fam, n] of fams) for (let i = 0; i < +n; i++) {
    const v = table[fam + '_' + i];
    assert.ok(typeof v === 'number' && Math.abs(v) <= 6, fam + '_' + i + ' has a trim');
  }
  const g = d.run(`(() => { let last; const mk = SfxBank.ctx.createGain; SfxBank.ctx.createGain = () => (last = mk()); SfxBank.buffers.crunch_4 = { duration: 2 }; SfxBank.buffers.crunch_1 = { duration: 1.4 };
    SfxBank.play('crunch_4', { gain: 0.5, rateVar: 0 }); const a = last.gain.value; SfxBank.play('crunch_1', { gain: 0.5, rateVar: 0 }); return [a, last.gain.value]; })()`);
  assert.ok(Math.abs(g[0] - 0.5 * Math.pow(10, 2.8 / 20)) < 1e-9 && Math.abs(g[1] - 0.5 * Math.pow(10, -1.9 / 20)) < 1e-9, String(g));
});

// Owner, 2026-12-25: a crackle of folding metal laid over every hit was unpleasant to listen to. The look of a hit
// (dent, shudder, scrap) is silent; its sound is the crash the code that hit plays, as before.
test('the look of a hit adds no sound of its own: a hit is heard as the one deep crash', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const heard = [], play = SfxBank.play; SfxBank.play = (n) => { heard.push(n); return null; };
    SoundStudio.ready = true; SoundStudio.muted = false; SoundStudio.sfxOn = true;
    const mesh = new THREE.Group(); mesh.userData = {}; const b = { mesh, spec: {} };
    ImpactFeel.bump(b, 5, 7, 1, 0, 2); const shook = !!ImpactFeel.shake;
    FXPool.debris.length = 0;
    for (let i = 0; i < 30; i++) { const o = new THREE.Object3D(); o.material = { color: new THREE.Color() }; o.visible = false; FXPool.debris.push({ mesh: o, lump: i % 3 === 2, life: 0, rest: false }); }
    FXPool.spawnMetalDebris(0, 1.5, 0, 0xff0000, 0xffffff, 30, { x: 1, z: 0 });
    for (let i = 0; i < 90; i++) FXPool.update(1 / 60, 0);
    const landed = FXPool.debris.filter((q) => q.rest).length; SfxBank.play = play;
    return JSON.stringify({ heard, shook, landed }); })()`));
  assert.ok(r.shook && r.landed > 5, 'the hit is still seen'); assert.deepEqual(r.heard, []);
});

// Owner, 2026-12-25: crashes built from filtered noise hissed after every hit, and one crash for every collision is
// not enough: a slow bump thuds, a fast hit rings, metal driven in buckles. The collision is played from recorded
// parts in the amounts its physics gives.
function impactFixture() {
  const d = setup();
  // the fixture silences SoundStudio: put the real hit sounds back, and let nothing be synthesized
  d.run(`Object.assign(SoundStudio, { ${section('      playImpact(p) {', '      playStageVictoryFanfare(')} ${section('      playCollisionImpact(', '      playTrafficWhoosh(')} });
    var played = [], made = 0; SfxBank.play = (n, o) => { played.push([n, Object.assign({}, o)]); return {}; }; SoundStudio.playFemalePraise = SoundStudio.duckMusic = () => {};
    const synth = () => { made++; throw new Error('synthesized'); };
    SoundStudio.ctx = { currentTime: 10, createOscillator: synth, createBufferSource: synth, createWaveShaper: synth };
    SoundStudio.ready = true; SoundStudio.muted = false; SoundStudio.sfxOn = true; SoundStudio._lastCrashT = undefined; app.px = app.pz = 0; app.heading = 0;
    var hit = (h) => { SoundStudio.ctx.currentTime += 1; played = []; Impact.hit(Object.assign({ fx: false }, h));
      const L = {}; for (const [n, o] of played) L[n.replace(/^imp_/, '').replace(/_\\d$/, '')] = o; return JSON.parse(JSON.stringify(L)); };
    var car = { a: 'metal', m1: 1.28 };`);
  return d;
}
test('a collision sounds like what it is: a slow bump thuds, a fast hit rings and is bright, a deep one buckles', () => {
  const d = impactFixture();
  const r = JSON.parse(d.run(`JSON.stringify({ bump: hit({ ...car, b: 'stone', vn: 4 }), mid: hit({ ...car, b: 'stone', vn: 14 }), hard: hit({ ...car, b: 'stone', vn: 30 }), made })`));
  assert.equal(r.made, 0, 'recordings only');
  assert.ok(r.bump.thud && !r.bump.crumple && !r.bump.body && !r.bump.debris, 'a bump is a thud: ' + Object.keys(r.bump));
  assert.ok(r.bump.metal.lowpass < 1500 && r.bump.metal.gain < r.bump.thud.gain * 0.5, 'whatever steel is in it is dull and quiet');
  assert.ok(r.mid.crumple && r.hard.crumple && r.hard.debris && !r.mid.debris, 'metal driven in buckles; harder still, pieces come off');
  assert.ok(r.hard.crumple.gain > r.mid.crumple.gain * 1.5 && r.hard.crumple.rate < r.mid.crumple.rate - 0.1, 'the deeper, the louder, lower and longer');
  assert.ok(r.hard.crumple.delay > 0.02 && r.hard.debris.delay > r.hard.crumple.delay, 'buckling follows the contact, pieces follow the buckling');
  assert.ok((r.hard.metal.lowpass || 2e4) > r.mid.metal.lowpass * 2 && r.mid.metal.lowpass > r.bump.metal.lowpass * 3, 'a quicker contact is brighter');
  assert.ok(r.hard.slam && !r.hard.thud && r.mid.thud, 'the biggest get the long, low slam instead of the thud');
});
test('the weight of a collision is its impulse: a heavier body lands lower and louder, and a hit is louder the harder it is', () => {
  const d = impactFixture();
  const r = JSON.parse(d.run(`JSON.stringify({ carHit: hit({ ...car, b: 'metal', m2: 1.05, vn: 18 }), busHit: hit({ ...car, b: 'metal', m2: 4.6, vn: 18 }),
    loud: [4, 8, 14, 22, 32].map((vn) => { hit({ ...car, b: 'stone', vn }); return played.reduce((s, [, o]) => s + o.gain, 0); }) })`));
  const low = (h) => h.thud || h.slam;
  assert.ok(low(r.busHit).rate < low(r.carHit).rate - 0.1, 'four cars\' worth of weight is lower');
  assert.ok(low(r.busHit).gain > low(r.carHit).gain * 1.3, 'and there is more of it');
  r.loud.forEach((g, i) => assert.ok(!i || g > r.loud[i - 1] * 1.15, 'louder with the energy: ' + r.loud.map((v) => v.toFixed(2))));
  assert.ok(r.loud[4] / r.loud[0] > 8, 'from a nudge to a wreck is a wide range');
});
test('what the two are made of decides what is heard: no panels, no ring and no buckling; a trunk knocks', () => {
  const d = impactFixture();
  const r = JSON.parse(d.run(`JSON.stringify({ hippo: hit({ a: 'soft', m1: 1.45, b: 'stone', vn: 22 }), tree: hit({ ...car, b: 'wood', vn: 22 }), steel: hit({ ...car, b: 'metal', m2: 1.6, vn: 22 }),
    graze: hit({ ...car, b: 'stone', vn: 3, vt: 30 }), nudge: hit({ ...car, b: 'stone', vn: 3, vt: 0 }) })`));
  assert.ok(r.hippo.soft && (r.hippo.thud || r.hippo.slam) && !r.hippo.metal && !r.hippo.crumple && !r.hippo.debris && !r.hippo.body, 'a hippo has no panels: ' + Object.keys(r.hippo));
  assert.ok(r.tree.wood && r.tree.crumple && r.tree.metal.gain < r.steel.metal.gain * 0.5, 'a trunk knocks; the car still buckles, but little rings');
  assert.ok(!r.steel.wood && !r.steel.soft && r.steel.metal.gain > r.steel.thud.gain * 0.4, 'steel on steel rings');
  // Owner, 2026-12-25: with more steel than weight a ram sounded like an empty can. The blow is always the louder part.
  assert.ok(r.steel.metal.gain < r.steel.thud.gain * 0.75 && r.steel.lowboom && r.steel.punch_heavy, 'the weight is louder than the ring, with a blow under it');
  const scrape = d.run(`(() => { hit({ ...car, b: 'stone', vn: 3, vt: 30 }); return played.filter(([n, o]) => /imp_metal/.test(n) && o.highpass > 500).length; })()`);
  assert.equal(scrape, 1, 'sliding along a wall drags steel over it');
  assert.ok(!r.nudge.crumple && Object.keys(r.nudge).length <= 2);
});
test('one collision is one sound, far away it is quieter, duller and late, and it is never the same twice running', () => {
  const d = impactFixture();
  const r = JSON.parse(d.run(`(() => { const near = hit({ ...car, b: 'metal', m2: 1.6, vn: 26, x: 0, z: 5 }), far = hit({ ...car, b: 'metal', m2: 1.6, vn: 26, x: 0, z: 110 }), gone = hit({ ...car, b: 'metal', m2: 1.6, vn: 26, x: 0, z: 900 });
    SoundStudio.ctx.currentTime += 1; played = []; Impact.hit({ ...car, b: 'metal', m2: 1.6, vn: 26, fx: false }); const first = played.length; PhysicsArena.addImpactFeedback && SoundStudio.playCollisionImpact(1.2, 'vehicle'); SoundStudio.playHeavyMetalCrash(1.7, false); const second = played.length - first;
    const run = []; for (let i = 0; i < 12; i++) { hit({ ...car, b: 'metal', m2: 1.6, vn: 26 }); run.push(played.map(([n]) => n).filter((n) => /metal|thud|slam/.test(n)).join('+')); }
    SoundStudio.ctx.currentTime += 1; played = []; SoundStudio.playHeavyMetalCrash(0.5, false); const soft = played.reduce((s, [, o]) => s + o.gain, 0);
    SoundStudio.ctx.currentTime += 1; played = []; SoundStudio.playHeavyMetalCrash(1.7, false); const hard = played.reduce((s, [, o]) => s + o.gain, 0);
    SoundStudio.ctx.currentTime += 1; played = []; SoundStudio.playCatastrophicBossShatter(); SoundStudio.playHeavyMetalCrash(1.7, false); const ko = played.map(([n]) => n);
    return JSON.stringify({ near, far, gone, first, second, run, soft, hard, ko, made, names: SFX_SAMPLE_NAMES, trims: Object.keys(SFX_VARIANT_TRIM_DB) }); })()`));
  assert.equal(r.made, 0);
  assert.ok(r.first >= 3 && r.second === 0, 'the feedback of the same hit adds no second crash');
  assert.ok(r.far.metal.gain < r.near.metal.gain * 0.5 && r.far.metal.delay > 0.25 && r.near.metal.delay < 0.03 && r.far.metal.lowpass < (r.near.metal.lowpass || 2e4) * 0.7, 'far: ' + JSON.stringify(r.far.metal));
  assert.deepEqual(r.gone, {}, 'out of earshot');
  r.run.forEach((n, i) => assert.ok(!i || n !== r.run[i - 1], 'not the same parts again: ' + n));
  assert.ok(r.hard > r.soft * 2, 'a hit given only a severity still scales');
  assert.equal(r.ko.length, 1, 'the last hit is one sound of its own'); assert.match(r.ko[0], /^crash_ko_\d$/);
  for (const [f, k] of [['imp_thud', 4], ['imp_slam', 3], ['imp_metal', 6], ['imp_body', 4], ['imp_crumple', 5], ['imp_debris', 3], ['imp_wood', 3], ['imp_soft', 3], ['crash_ko', 2]])
    for (let i = 0; i < k; i++) { const n = f + '_' + i; assert.ok(r.names.includes(n) && r.trims.includes(n) && fs.existsSync(path.join(root, 'assets/sfx/' + n + '.mp3')), n); }
});

test('every sample a sound effect names exists', () => {
  const dir = path.resolve(QA, '../../src');
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('01b')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const files = new Set(fs.readdirSync(path.resolve(QA, '../../assets/sfx')).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));
  const rendered = new Set([...all.matchAll(/^ +(life_[a-z0-9_]+): \[/gm)].map((m) => m[1]));   // LifeSound makes these itself
  const calls = [...all.matchAll(/SfxBank\.(?:play|loop|has)\(([^,)]*)/g)].map((m) => m[1]);
  // a quoted name on its own, or both sides of a ?: ; not the start of a built name ('glass_heavy_' + i)
  const names = calls.filter((c) => !c.includes('.pick(')).flatMap((c) => [...c.matchAll(/'([a-z0-9_]+)'(?!\s*\+)/g)].map((m) => m[1])).filter((n) => n !== 'fly');
  assert.ok(names.length > 40 && rendered.size > 10, names.length + ' ' + rendered.size);
  assert.deepEqual([...new Set(names.filter((n) => !files.has(n) && !rendered.has(n)))], [], 'a name with no sample plays nothing');
});

test('the first touch starts the picked city on its own track, not the embedded stand-in', () => {
  const d = setup();
  d.run(`var played = [], deck = () => ({ isDeck: true, paused: true, trim: 1, src: '', volume: 1, play() { this.paused = false; played.push(this.src); return Promise.resolve(); }, pause() { this.paused = true; }, canPlayType: () => 'probably' });
    Object.keys(GEMINI_AUDIO_ASSETS).forEach((k) => delete GEMINI_AUDIO_ASSETS[k]);
    Object.assign(GEMINI_AUDIO_ASSETS, { lyria_bgm_asia_neon: 'data:embedded', lyria_combat_bgm: 'data:embedded2' });
    Object.assign(SoundStudio, { ${section('      _initGeminiLyriaBgmAndVoices() {', '      // A short commentary clip played')} ${section('      _applyEndingTrack() {', '      switchBgmMode(mode) {')}
      ${section('      _ensureBgmPlaying() {', '      _showCommentarySubtitle(')} ${section('      _musicFile(name) {', '      nextRadioTrack() {')} _makeMusicDeck: deck });
    Object.assign(SoundStudio, { audioEl: null, endingAudioEl: null, _podiumEl: null, voicePlayers: {}, activeBgmAssetKey: 'lyria_bgm_asia_neon', bgmMode: 'combat', bgmOn: true, muted: false, silenceBgm: false, ready: false, _opusOk: null });
    app.cityDrive = false;
    SoundStudio._cityMusic = { 'paris-eiffel': { file: 'paris-eiffel.mp3' } };
    SoundStudio.setCityBgmProfile({ id: 'paris-eiffel' });      // on the globe, before any touch: no player yet
    SoundStudio._initGeminiLyriaBgmAndVoices();                 // the first touch
    SoundStudio._ensureBgmPlaying();`);
  assert.deepEqual(Array.from(d.run('played')), ['./assets/music/paris-eiffel.ogg']);
});

test('leaving the page stops all sound, and nothing but coming back starts it again', () => {
  const d = setup();
  d.run(`Object.assign(SoundStudio, { ${section('      _away: false,', '      _makeStudioImpulseReverb() {')} });
    var log = []; SoundStudio.ctx = { state: 'running', suspend() { this.state = 'suspended'; log.push('off'); return Promise.resolve(); }, resume() { this.state = 'running'; log.push('on'); return Promise.resolve(); } };
    SoundStudio.setAway(true); SoundStudio._resume();`);
  assert.deepEqual(Array.from(d.run('log')), ['off'], 'a late voice or timer does not wake the sound');
  d.run('SoundStudio.setAway(false)');
  assert.deepEqual(Array.from(d.run('log')), ['off', 'on']);
  d.run(`SoundStudio.ctx.state = 'interrupted'; SoundStudio._resume()`);
  assert.equal(d.run('SoundStudio.ctx.state'), 'running', 'an iOS interruption is recovered');
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  assert.match(boot, /visibilitychange'[\s\S]{0,200}SoundStudio\.setAway\(document\.hidden\)/);
  assert.match(boot, /appStateChange'[\s\S]{0,500}SoundStudio\.setAway\(!st\.isActive\)/);
});

// Rules 10/12: the TourStory owner keeps ordered pending radio mutations,
// not an old queue snapshot. A failed checked write must neither lose an
// earned line nor let an already-displayed line replay after storage recovers.
for (const fault of ['throw','ignore','readback']) {
  for (const kind of ['append','consume']) {
    test('radio checked write recovery: '+fault+'/'+kind, async()=>{
      const store=new Map([['globerun_newgame_at','100']]);
      const d=radioFixture(setup(store));
      d.run(`TourStory.onShard(1);
        const radioSet=localStorage.setItem, radioGet=localStorage.getItem;
        let radioFault=true, radioWritten=false;
        localStorage.setItem=function(k,v){if(radioFault&&k===TourStory.KEY){
          if('${fault}'==='throw')throw Error('quota'); if('${fault}'==='ignore')return; radioWritten=true;
        }return radioSet.call(this,k,v)};
        localStorage.getItem=function(k){if(radioFault&&radioWritten&&k===TourStory.KEY&&'${fault}'==='readback')throw Error('readback');return radioGet.call(this,k)};
      `);
      if(kind==='append')d.run('TourStory.onShard(2);TourStory._next()');
      else d.run('TourStory.onGlobe();flushRadio();TourStory._next()');
      assert.deepEqual(pendingRadio(d),kind==='append'?[1,2]:[]);
      // A subsequent read must join a sibling addition without resurrecting
      // a line that was already consumed in this owner.
      d.run('radioFault=false');
      const sibling=JSON.parse(store.get('globerun_tourstory_v1')||'[]');
      store.set('globerun_tourstory_v1',JSON.stringify([...sibling,4]));
      d.run('TourStory._next()');
      const expected=kind==='append'?[1,2,4]:[4];
      assert.deepEqual(pendingRadio(d),expected);
      const fresh=radioFixture(setup(store));
      fresh.run('TourStory._next()'); assert.deepEqual(pendingRadio(fresh),expected);
      for(let i=0;i<3;i++)fresh.run('TourStory.onGlobe();flushRadio()');
      assert.equal(fresh.app.lines.length,expected.length);
      assert.deepEqual(pendingRadio(fresh),[]);
    });
  }
}

for (const via of ['new game','cloud adoption','another tab']) {
  test('radio pending mutations are scoped to the tour: '+via,()=>{
    const store=new Map([['globerun_newgame_at','100']]), d=radioFixture(setup(store));
    d.run(`TourStory.onShard(1);const oldSet=localStorage.setItem;let fault=true;
      localStorage.setItem=function(k,v){if(fault&&k===TourStory.KEY)return;return oldSet.call(this,k,v)};
      TourStory.onGlobe();flushRadio();TourStory.onShard(2);TourStory.playNext();`);
    d.run('fault=false');
    if(via==='another tab'){
      const b=radioFixture(setup(store));b.run('resetProgressForNewGame(101);TourStory.onShard(1)');
    }else{
      d.run(via==='new game'?'resetProgressForNewGame(101);TourStory.onShard(1)':"CloudSave._merge({newGameAt:101});TourStory.onShard(1)");
    }
    d.run('flushRadio()');
    const fresh=radioFixture(setup(store));fresh.run('TourStory._next()');
    assert.deepEqual(pendingRadio(fresh),[1]);
  });
}

test('radio mutation replay after read failure preserves unobserved siblings and guest flush repairs cache',async()=>{
  const store=new Map([['globerun_newgame_at','100']]),d=radioFixture(setup(store));
  d.run(`TourStory.onShard(1); const oldGet=localStorage.getItem;let blocked=true;
    localStorage.getItem=function(k){if(blocked&&k===TourStory.KEY)throw Error('read failure');return oldGet.call(this,k)};
    TourStory.onGlobe();flushRadio();TourStory.onShard(2);`);
  store.set('globerun_tourstory_v1','[1,4]');
  assert.equal(await d.run('CloudSave.flush()'),false);
  d.run('blocked=false');
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.equal(store.get('globerun_tourstory_v1'),'[2,4]');
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.equal(store.get('globerun_tourstory_v1'),'[2,4]');
});

// Rules 10/12: local lifetime metadata is still a checked, joined save.
// A transient read/write fault cannot discard a valid sibling or silently
// claim a guest save succeeded; retry respects the same owner and lifetime.
const localMetadataCases = [
  {label:'pace', key:'globerun_pace_v1', earn:d=>{const k=paceRun(d,0,'car','normal');d.run('PaceBook.onWin(true)');return k;},
    sibling:{other:{hp:[1000,500,0],at:1}}, check:(saved,k)=>assert.deepEqual(saved[k].hp,[1000,800,600,0])},
  {label:'hints', key:'globerun_hints', earn:d=>{d.run("FirstRun._mark('ram')");return 'ram';},
    sibling:{dash:1}, check:(saved,k)=>assert.equal(saved[k],1)}
];
for(const {label,key,earn,sibling,check} of localMetadataCases) {
  for(const fault of ['throw','ignore','read']) {
    test('local lifetime durability: '+label+' / '+fault+' then retry + reload',async()=>{
      const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
      // Cache an earlier empty snapshot, then another session adds a sibling.
      d.run(label==='pace'?'PaceBook._load()':"FirstRun._seen('ram')");
      disk.set(key,JSON.stringify(sibling));
      d.run(`const metaGet=localStorage.getItem, metaSet=localStorage.setItem;
        app.metaFault=true;
        localStorage.getItem=function(k){if(app.metaFault&&k===${JSON.stringify(key)}&&'${fault}'==='read')throw Error('read fault');return metaGet.call(this,k)};
        localStorage.setItem=function(k,v){if(app.metaFault&&k===${JSON.stringify(key)}) {
          if('${fault}'==='throw')throw Error('write fault');if('${fault}'==='ignore')return;
        }return metaSet.call(this,k,v)}`);
      const k=earn(d);
      assert.deepEqual(JSON.parse(disk.get(key)),sibling,'do not overwrite a sibling on fault');
      assert.equal(await d.run('CloudSave.flush()'),false,'failed local save is not success');
      d.app.metaFault=false;
      assert.equal(await d.run('CloudSave.flush()'),true);
      const saved=JSON.parse(disk.get(key));check(saved,k);
      for(const [s,v] of Object.entries(sibling))assert.deepEqual(saved[s],v);
      assert.equal(JSON.stringify(setup(disk).run(`SaveStore.peek(${JSON.stringify(key)})`)),JSON.stringify(saved));
      const durable=disk.get(key);
      assert.equal(await d.run('CloudSave.flush()'),true);
      assert.equal(disk.get(key),durable,'second flush is idempotent');
    });
  }
  test('local lifetime durability: '+label+' / new tour survives retry',async()=>{
    const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
    d.run(`const metaSet=localStorage.setItem;app.metaFault=true;
      localStorage.setItem=function(k,v){if(app.metaFault&&k===${JSON.stringify(key)})return;return metaSet.call(this,k,v)}`);
    const k=earn(d);
    d.run('resetProgressForNewGame(200)');
    assert.equal(disk.get('globerun_newgame_at'),'200');
    d.app.metaFault=false;
    assert.equal(await d.run('CloudSave.flush()'),true);
    check(JSON.parse(disk.get(key)||'{}'),k);
  });
  test('local lifetime durability: '+label+' / takeover forbids previous owner replay',async()=>{
    const disk=new Map([['globerun_newgame_at','100']]), a=setup(disk);
    a.run('TabLock.start()');
    a.run(`const metaSet=localStorage.setItem;app.metaFault=true;
      localStorage.setItem=function(k,v){if(app.metaFault&&k===${JSON.stringify(key)})return;return metaSet.call(this,k,v)}`);
    earn(a);
    assert.equal(await a.run('CloudSave.flush()'),false);
    const b=setup(disk);b.run('TabLock.start()');disk.set(key,JSON.stringify(sibling));
    a.app.metaFault=false;
    assert.equal(await a.run('CloudSave.flush()'),false);
    assert.deepEqual(JSON.parse(disk.get(key)),sibling);
    assert.equal(await b.run('CloudSave.flush()'),true);
  });
}
test('local lifetime durability: hint cache joins a newer sibling at the immediate write',()=>{
  const disk=new Map(),d=setup(disk);
  d.run("FirstRun._seen('ram')");
  disk.set('globerun_hints','{"dash":1}');
  d.run("FirstRun._mark('ram')");
  assert.deepEqual(JSON.parse(disk.get('globerun_hints')),{ram:1,dash:1});
});
test('local lifetime durability: explicit forget cancels queued hint retry',async()=>{
  const disk=new Map(), d=setup(disk);
  d.run(`const metaSet=localStorage.setItem;app.metaFault=true;
    localStorage.setItem=function(k,v){if(app.metaFault&&k===FirstRun.HINTS)return;return metaSet.call(this,k,v)};
    FirstRun._mark('ram')`);
  assert.equal(await d.run('CloudSave.flush()'),false);
  d.app.metaFault=false;
  d.run('FirstRun.forgetHints()');
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.equal(disk.has('globerun_hints'),false);
  assert.equal(setup(disk).run("FirstRun._seen('ram')"),false);
});
test('local lifetime durability: bounded pace merge after retry retains newest siblings',async()=>{
  const key='globerun_pace_v1', fresh=Object.fromEntries(Array.from({length:140},(_,i)=>['legacy-'+i,{hp:[1000,500,0],at:i+1}]));
  const disk=new Map([[key,JSON.stringify(fresh)]]),d=setup(disk);
  d.run(`const metaSet=localStorage.setItem;app.metaFault=true;
    localStorage.setItem=function(k,v){if(app.metaFault&&k===PaceBook.KEY)return;return metaSet.call(this,k,v)}`);
  const stage=paceRun(d,0,'car','normal');d.run('PaceBook.onWin(true)');
  assert.equal(await d.run('CloudSave.flush()'),false);
  // Another owner sets a newer same-stage PB and a different high-priority sibling.
  fresh[stage]={hp:[1000,400,0],at:d.run('Date.now()')+1000};
  fresh.newer={hp:[900,100,0],at:fresh[stage].at+1};disk.set(key,JSON.stringify(fresh));
  d.app.metaFault=false;
  assert.equal(await d.run('CloudSave.flush()'),true);
  const saved=JSON.parse(disk.get(key));
  assert.equal(Object.keys(saved).length,140);
  assert.deepEqual(saved[stage],fresh[stage]);assert.deepEqual(saved.newer,fresh.newer);
  assert.equal(saved['legacy-0'],undefined);assert.equal(saved['legacy-1'],undefined);
});
test('local lifetime durability: schema guard opts in only local lifetime union owners',()=>{
  const d=setup();
  assert.deepEqual([...d.run('Object.keys(SaveStore.SCHEMA).filter(k=>SaveStore.SCHEMA[k].retryLocal)')].sort(),
    localMetadataCases.map(c=>c.key).sort());
  assert.equal(d.run('Object.values(SaveStore.SCHEMA).every(s=>!s.retryLocal||(s.scope==="life"&&s.kind==="json"&&s.merge==="union"&&!s.retryEarned&&!s.retryLatest))'),true);
});

// Rules 10/12: a remote commit cannot acknowledge a device-only mutation.
// Keep this matrix tied to the schema guard above and the consumable FIFO.
for (const {label,key,earn,check} of [...localMetadataCases,
  {label:'radio',key:'globerun_tourstory_v1',earn:d=>d.run('TourStory.onShard(1)'),check:v=>assert.deepEqual(v,[1])}
]) {
  for (const timing of ['before','in flight']) {
    for (const fault of ['throw','ignore']) {
      test('device-only flush: '+label+' / '+timing+' / '+fault,async()=>{
        const disk=new Map(),d=setup(disk);
        d.run(`
          CloudSave.user={uid:'a'}; CloudSave.ready=true; CloudSave.pending=true;
          app.commits=0; app.blocked=true;
          const write=localStorage.setItem;
          localStorage.setItem=function(k,v){
            if(app.blocked && k===${JSON.stringify(key)}) {
              if('${fault}'==='throw')throw Error('storage');
              return;
            }
            return write.call(this,k,v);
          };
          let releaseCloud;
          const gate=new Promise(resolve=>releaseCloud=resolve);
          CloudSave.fb={db:{},fsM:{serverTimestamp:()=>0,doc:()=>0,runTransaction:async(_,fn)=>{
            const result=await fn({get:async()=>({exists:()=>false}),set:(_,v)=>app.remote=v});
            await gate; app.commits++; return result;
          }}};
        `);
        let k;
        if(timing==='before')k=earn(d);
        const result=d.run('CloudSave.flush()');
        if(timing==='in flight')k=earn(d);
        d.run('releaseCloud()');
        const saved=await result;
        assert.equal(d.app.commits,1,'do not block the cloud copy');
        assert.equal(d.run('CloudSave.synced()'),true);
        assert.equal(disk.has(key),false);
        assert.equal(saved,false,'no durable copy for '+label);
        d.app.blocked=false;
        assert.equal(await d.run('CloudSave.flush()'),true);
        assert.equal(await d.run('CloudSave.flush()'),true);
        const fresh=setup(disk);
        check(JSON.parse(fresh.run('JSON.stringify(SaveStore.read('+JSON.stringify(key)+'))')),k);
        assert.equal(d.app.commits,1,'local repair should not upload again');
      });
    }
  }
}

for(const op of ['forget hint','consume radio']) {
  test('device-only flush: sign-out waits for '+op+' and retries without replay',async()=>{
    const hint=op==='forget hint', key=hint?'globerun_hints':'globerun_tourstory_v1';
    const disk=new Map([[key,hint?'{"ram":1}':'[1,2]']]), d=radioFixture(setup(disk));
    d.run(`
      app.signouts=0; app.blocked=true;
      CloudSave.user={uid:'a'}; CloudSave.ready=true; CloudSave.pending=false;
      CloudSave._lastJourney=JSON.stringify(Journey.snapshot(undefined,false));
      CloudSave.fb={authM:{signOut:async()=>{app.signouts++}}};
      const method='${hint?'removeItem':'setItem'}', original=localStorage[method];
      localStorage[method]=function(k,...args){
        if(app.blocked&&k===${JSON.stringify(key)})return;
        return original.call(this,k,...args);
      };
      ${hint?'FirstRun.forgetHints()':'TourStory.onGlobe();flushRadio()'}
    `);
    await d.run('CloudSave.signOut()');
    assert.equal(d.app.signouts,0);
    d.app.blocked=false;
    await d.run('CloudSave.signOut()');
    assert.equal(d.app.signouts,1);
    if(hint)assert.equal(disk.has(key),false);
    else assert.deepEqual(JSON.parse(disk.get(key)),[2]);
  });
}

// A sound file that is not sound (an error page served in its place, a cut-off download) fails to decode.
// Newer browsers report that twice: through the error callback and through a promise of their own, and
// a promise nobody handles is an error of the page. One function decodes, and it takes both.
test('a sound that does not decode is skipped: no decode result is left without a handler', () => {
  const d = setup(new Map());
  d.run(`globalThis.handled = []; globalThis.__decode = (kind) => {
    const own = { catch(bad) { handled.push(typeof bad === 'function'); bad(new Error('cannot decode')); return own; } };
    const ctx = { decodeAudioData(bytes, ok, bad) {
      if (kind === 'throws') throw new Error('unsupported');
      if (kind === 'old safari') { bad(new Error('cannot decode')); return undefined; }
      if (kind === 'decodes') { ok('buffer'); return own; }
      if (kind === 'promise only') return own;
      bad(new Error('cannot decode')); return own;
    } };
    const said = [];
    decodeAudio(ctx, new ArrayBuffer(8), (buf) => said.push('ok ' + buf), () => said.push('failed'));
    return said.join(',');
  };`);
  for (const kind of ['rubbish', 'old safari', 'throws', 'promise only']) {
    assert.equal(d.run(`__decode('${kind}')`), 'failed', kind + ': the caller is told once');
  }
  assert.equal(d.run("__decode('decodes')"), 'ok buffer', 'a later rejection does not undo a decoded sound');
  assert.deepEqual(JSON.parse(d.run('JSON.stringify(handled)')), [true, true, true], "the browser's own promise always has a rejection handler");
});
test('sound is decoded in one place', () => {
  const sites = [];
  for (const f of fs.readdirSync(path.join(root, 'src')).filter((n) => /\.js$/.test(n) && !/audio_assets/.test(n))) {
    fs.readFileSync(path.join(root, 'src', f), 'utf8').split('\n').forEach((l, i) => {
      if (/\.decodeAudioData\(/.test(l.replace(/\/\/.*$/, ''))) sites.push(f + ':' + (i + 1));
    });
  }
  assert.equal(sites.length, 1, 'decodeAudioData is called by decodeAudio only: ' + sites.join(', '));
  assert.match(sites[0], /^02_wasm_and_audio\.js:/);
});
