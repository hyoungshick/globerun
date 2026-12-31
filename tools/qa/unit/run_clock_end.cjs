// node --test tools/qa/unit/run_clock_end.cjs
// run clock end tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');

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

// Retry assistance is scoped to a tour. A cloud adoption runs in-place,
// whereas a new page has no old loss streak.
for (const [label, reset, clears] of [
  ['New Game','resetProgressForNewGame()',true],
  ['new tour after the ending','AfterEnding.begin()',true],
  ['newer cloud tour','CloudSave._merge({newGameAt:200})',true],
  ['equal cloud tour','CloudSave._merge({newGameAt:100})',false],
  ['older cloud tour','CloudSave._merge({newGameAt:99})',false]
]) test(label+' keeps only the current tour retry assistance',()=>{
  const store=new Map([['globerun_newgame_at','100']]);
  const d=setup(store);
  d.run(`
    app.activeCity=GLOBE_CITIES[0]; app.mode='driving';
    GameMode.set('normal'); Parts.applyMount=focusGlobeOnCity=silent;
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
test('a comic hit word leaves on its own time and draws no ring',()=>{
  const d=transientHudFixture();d.run('ComicHit.show(0,0,0,"crit"); advanceResourceClock(1290)');
  assert.equal(d.run('comicNodes.length'),1);
  assert.equal(d.run('!!comicNodes[0].removed'),false);
  d.run('advanceResourceClock(20)');
  assert.equal(d.run('comicNodes[0].removed'),true);
});

for(const [label,show,id,cls,on,ms] of hudCases.filter(c=>['titan phase','duel phase','duel attack tip','city drive'].includes(c[0]))) test(label+' refresh replaces its previous expiry in the same run',()=>{
  const d=transientHudFixture();d.run(show);
  d.run('advanceResourceClock(200)');d.run(show);
  d.run('advanceResourceClock('+ (ms-200) +')');
  assert.equal(d.get(id).classList.contains(cls),on);
  d.run('advanceResourceClock(200)');
  assert.equal(d.get(id).classList.contains(cls),!on);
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
        prevX:-1,prevY:0,prevZ:0,spin:0,mesh:{position:{},rotation:{},scale:{setScalar(){}}}}];
      RingRush.goal=1; RingRush.total=2; RingRush.got=0; RingRush.combo=0; RingRush.comboT=0; RingRush.reached=false;
      RingRush.introSound(); RingRush.update(.05,true);
    `);
    assert.deepEqual([...d.app.notes],[0,0]);
    assert.equal(d.app.bursts.length,3,'off both sides of the ring and round the car');
    assert.equal(d.run('RingRush.reached'),true);
    if (!stays) d.run('TourScope.'+boundary+'(); app.px=99');
    d.run('advanceResourceClock(500)');
    assert.deepEqual([...d.app.notes],stays?[0,0,5,7,4,9,12,7]:[0,0]);
    assert.equal(d.app.bursts.length,3,'nothing of a pickup is left for later');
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
for(const [boundary,action] of [
  ['new dive while loading','buildCityOpenWorld=()=>new Promise(()=>{}); loadAndDiveIntoCity()'],
  ['new game','resetProgressForNewGame(123)'],
  ['new tour after the ending','AfterEnding.begin()'],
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
test('retraining resets the active clock and retains a better saved time',()=>{
  const store=new Map([['globerun_training_best','3.00']]);
  const d=trainingFixture(store);
  d.run('trainingFrames(40); TrainingRun.abort(); trainingWall(30000); app.activeCity=TUTORIAL_CITY; TrainingRun.begin()');
  d.run('trainingFrames(20); TrainingRun._enterStep(TrainingRun.STEPS.length-1,1); TrainingRun._ok(); trainingFrames(30)');
  assert.equal(store.get('globerun_training_best'),'2.50');
  d.run('TrainingRun.abort(); app.activeCity=TUTORIAL_CITY; TrainingRun.begin(); trainingFrames(40); TrainingRun._enterStep(TrainingRun.STEPS.length-1,1); TrainingRun._ok(); trainingFrames(30)');
  assert.equal(store.get('globerun_training_best'),'2.50','a slower retry cannot overwrite a personal best');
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

// Owner, 2026-12: hearts count in the free ride before the warning and in every bonus stage.
test('a crash costs hearts in the free ride and the bonus stages, not where there is nothing to lose', () => {
  const d = setup();
  const lost = (phase, before = '') => d.run(`(() => { app.mode = 'driving'; app.paused = false; app.cityDrive = false; CoachTutorial.active = false; RunEnd.begin();
    app.maxHearts = app.hearts = 4; app.invulnTimer = 0; app.phase = '${phase}'; ${before} PhysicsArena.losePlayerHearts(1, 1, 1, 0); return 4 - app.hearts; })()`);
  for (const phase of ['cruise', 'warning', 'chase', 'bonus']) assert.ok(lost(phase) > 0, phase);
  for (const phase of ['training', 'trainchase', 'countdown', 'bonusintro']) assert.equal(lost(phase), 0, phase);
  assert.equal(lost('cruise', 'app.cityDrive = true;'), 0, 'the city drive has no hearts');
  assert.equal(lost('cruise', 'CoachTutorial.active = true;'), 0, 'nor the first ride while it teaches');
});

for (const stage of ['RingRush', 'GrandPrix', 'BonusEscape']) test('out of hearts fails the bonus stage: ' + stage, () => {
  const d = setup();
  d.run(`
    app.mode = 'driving'; app.phase = 'bonus'; app.activeCity = { RingRush: RING_CITY, GrandPrix: GP_CITY, BonusEscape: BONUS_CITY }.${stage};
    RunEnd.begin(); BonusRunner.active = ${stage}; ${stage}.cleanup = silent; ${stage}.setup = silent;
    app.posters = []; app.podiums = 0; showResultPoster = (...a) => app.posters.push(a);
    if (GrandPrix.ceremony) GrandPrix.ceremony = () => { app.podiums++; };
    GrandPrix._ranking = silent; GrandPrix.finished = true; GrandPrix.place = 1;
    RingRush.got = 60; RingRush.goal = 50; RingRush.total = 100;
    TimeUpFX.start = (done, kind) => { app.ko = kind; done(); };
    SpecialStages.state = SpecialStages._merged();
    app.hearts = 0; onHeartsZeroFinishRun();
  `);
  assert.equal(d.app.ko, 'ko', 'the same slow-motion wreck as in a city');
  assert.equal(d.app.podiums, 0, 'no podium');
  assert.equal(d.app.posters.length, 1);
  assert.equal(d.app.posters[0][0], 0, 'no stars, whatever was collected');
  assert.equal(d.app.posters[0][5], false, 'the poster offers the retry');
  assert.equal(d.run('SpecialStages.state.done[app.activeCity.id]'), undefined, 'it is still to be done');
  assert.equal(d.run('SpecialStages.perks().hearts'), 0, 'no reward');
});

test('a ring is a kick of speed, never a stop: no freeze, no shake, no brake on a car already faster', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    SfxBank.play = silent; RingRush._chime = RingRush._whoosh = silent; FXPool.spawnBurst = FXPool.spawnRingPop = silent;
    let froze = 0; PhysicsArena.freeze = () => { froze++; }; FeelFX.rollTrauma = 0; PhysicsArena.camTrauma = 0;
    RingRush.rings = []; const ring = { x: 0, y: 3, z: 0, nx: 0, nz: 1 }, top = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 1.08, out = [];
    [10, top - 0.5, top + 12].forEach((v, i) => { app.speed = v; RingRush.combo = i === 1 ? 10 : 3; RingRush._pickupFx(ring); out.push(app.speed - v); });
    return JSON.stringify({ froze, shake: FeelFX.rollTrauma + PhysicsArena.camTrauma, out });
  })()`));
  assert.equal(r.froze, 0); assert.equal(r.shake, 0);
  assert.ok(Math.abs(r.out[0] - 1.5) < 1e-9); assert.ok(r.out[1] > 0 && r.out[1] <= 0.5 + 1e-9); assert.equal(r.out[2], 0);
});

test('a chain of rings draws the car to the middle of the next, and lets go when it steers away', () => {
  const d = setup();
  const drift = (axis, comboT, car) => d.run(`(() => { app.heading = 0; app.px = 2.5; app.pz = 0; app.speed = 35; app.steerAxis = ${axis}; RingRush.comboT = ${comboT};
    RingRush.rings = [{ got: false, x: 0, y: 3.25, z: 14, nx: 0, nz: 1 }]; world.aiCars = ${car ? '[{ mesh: { position: { x: 0, z: 12 } } }]' : '[]'};
    for (let i = 0; i < 12; i++) RingRush._draw(1 / 60); return 2.5 - app.px; })()`);
  assert.ok(drift(0, 1) > 0.5, 'toward the ring: ' + drift(0, 1));
  assert.ok(drift(-1, 1) > 0.5, 'steering its way keeps it');
  assert.equal(drift(1, 1), 0, 'the other way lets go');
  assert.equal(drift(0, 0), 0, 'no chain, no pull');
  assert.equal(drift(0, 1, true), 0, 'never into a car');
});

// Rule 12: catch-up must reconstruct every achievement with exact durable
// evidence. Exercise the real completion handlers before a process exit
// that interrupts only the trophy-key write.
for (const [kind, expected] of [['city-perfect','perfect'],['gp-winner','gp'],['final-hard','hard']]) {
  test('durable achievement after interrupted trophy write: '+kind,()=>{
    const local=new Map(), d=setup(local);
    d.run(`
      app.mode='driving'; app.runTour=currentTourId(); app.timeLeft=9;
      app.elapsedSec=21; app.hearts=app.maxHearts=3; app.damageTaken=0; app.speed=10;
      Trophies._quiet=true; WinClips.start=silent;
      syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
      showResultPoster=AutoAdvance.start=silent; TourStory.onShard=silent;
      const set=localStorage.setItem;
      localStorage.setItem=function(k,v){if(k!==Trophies.KEY)return set.call(this,k,v)};
      if ('${kind}'==='gp-winner') {
        app.activeCity=GP_CITY; app.phase='bonus'; RunEnd.begin();
        BonusRunner.active=GrandPrix; GrandPrix.cleanup=GrandPrix._ranking=silent;
        GrandPrix.ceremonyDone=GrandPrix.finished=true; GrandPrix.place=1;
        BonusRunner.finish(true);
      } else {
        app.activeCity='${kind}'==='final-hard'?FINAL_CITY:GLOBE_CITIES[0];
        if(app.activeCity.isFinal) {GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true); GameMode.set('hard');}
        RunEnd.begin(); onBossBustedVictory();
      }
    `);
    assert.equal(d.run("Trophies.has('"+expected+"')"),true,'real win earned the achievement');
    assert.equal(JSON.parse(local.get('globerun_trophies_v1')||'{}')[expected],undefined,'disk did not record the trophy');
    const fresh=setup(local);
    fresh.run('Trophies.catchUp(); Trophies.catchUp()');
    assert.equal(fresh.run("Trophies.has('"+expected+"')"),true,'restores earned trophy from its durable witness');
    const persisted=JSON.parse(local.get('globerun_trophies_v1'))[expected];
    assert.ok(persisted);
    if (kind==='city-perfect') assert.equal(persisted,JSON.parse(local.get('globerun_trophy_witness_v1')).perfect);
    const again=setup(local); again.run('Trophies.catchUp()');
    assert.equal(JSON.parse(local.get('globerun_trophies_v1'))[expected],persisted,'original recovered time is retained');
  });
}
test('lifetime clear marks recover tour and hard trophies after a New Game',()=>{
  const local=new Map(), d=setup(local);
  d.run("GameMode.set('hard');GameMode.onTourCleared();resetProgressForNewGame();");
  const fresh=setup(local);
  fresh.run('Trophies.catchUp()');
  assert.equal(fresh.run("Trophies.has('tour')"),true);
  assert.equal(fresh.run("Trophies.has('hard')"),true);
});
test('trophy catch-up does not infer victory from difficulty selection, partial stars or best times',()=>{
  const d=setup();
  d.run(`GameMode.set('hard'); GameMode.noteWin();
    app.cityStars[GP_CITY.id]=2; app.cityStars[RING_CITY.id]=3; app.cityStars[GLOBE_CITIES[0].id]=2;
    app.records[FINAL_CITY.id+'__car__hard']=30; savePbRecords();
    Trophies.catchUp();`);
  for(const id of ['hard','tour','perfect','gp'])assert.equal(d.run("Trophies.has('"+id+"')"),false,id);
  assert.equal(d.run("Trophies.has('rings')"),true);
});

// Lifetime achievements may be proved by a remote older tour without
// importing any of that tour's stars, cities or upgrades into the live one.
for (const [relation,id] of [['older',99],['equal',100],['newer',101]]) {
  test('durable achievement from '+relation+' cloud evidence without its trophy map',()=>{
    const d=setup(new Map([['globerun_newgame_at','100']]));
    d.run(`CloudSave._merge({newGameAt:${id},cleared:{[GLOBE_CITIES[0].id]:true},
      stars:{[GLOBE_CITIES[0].id]:3,[GP_CITY.id]:3},
      special:{finalBeaten:true},mode:{lastClear:'hard',tourMin:'hard',cleared:{hard:1}},trophyWitness:{perfect:123}})`);
    for(const trophy of ['first','perfect','gp','tour','hard'])
      assert.equal(d.run("Trophies.has('"+trophy+"')"),true,trophy);
    assert.equal(d.run('Trophies.got.perfect'),123);
    assert.equal(d.run('app.cityStars[GP_CITY.id]'),relation==='older'?undefined:3);
    assert.equal(d.run('SpecialStages.state.finalBeaten'),relation!=='older');
    assert.equal(d.run('GameMode.state.cleared.hard'),1);
  });
}
test('untrusted cloud evidence cannot award completion trophies through coercion',()=>{
  const d=setup(new Map([['globerun_newgame_at','100']]));
  d.run(`CloudSave._merge({newGameAt:99,cleared:{[GLOBE_CITIES[0].id]:1},
    stars:{[GLOBE_CITIES[0].id]:'3',[GP_CITY.id]:4,[FINAL_CITY.id]:3.5},
    special:{finalBeaten:'true'},mode:{lastClear:'hard',tourMin:'hard',cleared:{hard:-1}},
    records:{[FINAL_CITY.id+'__car__hard']:29}})`);
  for(const trophy of ['first','perfect','gp','tour','hard'])
    assert.equal(d.run("Trophies.has('"+trophy+"')"),false,trophy);
});
test('same-tour cloud join rechecks trophies whose evidence is spread over two devices',()=>{
  const d=setup(new Map([['globerun_newgame_at','100']]));
  d.run(`GLOBE_CITIES.slice(0,4).forEach(c=>app.clearedRegions[c.id]=true); savePbRecords();
    CloudSave._merge({newGameAt:100,cleared:Object.fromEntries(GLOBE_CITIES.slice(4,8).map(c=>[c.id,true]))})`);
  assert.equal(d.run("Trophies.has('half')"),true);
});

// Passport spec: stored legacy stars are not an event receipt.
for (const relation of ['local','older','equal','newer']) {
  test('perfect is event-only with unwitnessed legacy stars: '+relation,()=>{
    const store=new Map([['globerun_newgame_at','100']]);
    if(relation==='local') {
      store.set('globerun_cleared_v7','{"seoul-gwanghwamun":true}');
      store.set('globerun_stars_v1','{"seoul-gwanghwamun":3,"antarctica-final":3}');
    }
    const d=setup(store);
    if(relation!=='local')d.run(`CloudSave._merge({newGameAt:${{older:99,equal:100,newer:101}[relation]},cleared:{[GLOBE_CITIES[0].id]:true},stars:{[GLOBE_CITIES[0].id]:3,[FINAL_CITY.id]:3}})`);
    d.run('Trophies.catchUp()');
    assert.equal(d.run("Trophies.has('first')"),true);
    assert.equal(d.run("Trophies.has('perfect')"),false,'legacy stars cannot invent the moment-only award');
  });
}

for (const [kind,city,stars,eligible] of [
  ['city','GLOBE_CITIES[0]',3,true],['final','FINAL_CITY',3,true],
  ['damaged replay','GLOBE_CITIES[0]',2,false],['bonus','GP_CITY',3,false]
]) {
  test('flawless win witness only comes from eligible win: '+kind,()=>{
    const disk=new Map(),d=setup(disk);
    d.run(`Trophies._quiet=true; app.activeCity=${city}; app.cityStars[app.activeCity.id]=3;
      Trophies.onWin({stars:${stars},timeLeft:9,replayGain:0});`);
    assert.equal(d.run("Trophies.has('perfect')"),eligible);
    const receipt=JSON.parse(JSON.stringify(d.run('Trophies.witness()')));
    assert.equal(Boolean(receipt.perfect),eligible);
    assert.deepEqual(JSON.parse(JSON.stringify(d.run('CloudSave.fb={fsM:{serverTimestamp:()=>0}}; CloudSave._payload().trophyWitness'))),receipt);
    d.run('resetProgressForNewGame()');
    const fresh=setup(disk);fresh.run('Trophies.catchUp()');
    assert.equal(fresh.run("Trophies.has('perfect')"),eligible);
    assert.deepEqual(JSON.parse(JSON.stringify(fresh.run('Trophies.witness()'))),receipt);
  });
}
test('flawless win witness rejects malformed cloud timestamps',()=>{
  for(const value of [true,"123",0,-1,null,{},[],[123]]) {
    const d=setup();
    d.run(`CloudSave._merge({newGameAt:0,trophyWitness:{perfect:${JSON.stringify(value)}}})`);
    assert.equal(d.run("Trophies.has('perfect')"),false);
  }
});

// Rule 6 / 12: settlement commits a bonus result before its presentation.
// The same RunEnd decision must survive reload during the podium, and a
// presentation callback must not grant or present the settled result twice.
function bonusSettlement(store, kind, place = 1, path = 'time') {
  const d = setup(store);
  d.run(`
    app.mode='driving'; app.phase='bonus'; app.runTour=currentTourId();
    app.paused=false; app.mountId='car'; app.damageTaken=0; app.maxHearts=3; app.autoFly=false;
    app.posters=[]; app.podiums=0; app.cleanups=0; app.shows=0;
    Trophies._quiet=true;
    showResultPoster=(...a)=>app.posters.push(a);
    AutoAdvance.start=silent;
    Story.playOnce=(id,done)=>{app.shows++; app.show=done};
    Celebration.start=opt=>{app.shows++; app.show=opt.then};
    RunEnd.begin();
    app.activeCity={gp:GP_CITY,rings:RING_CITY,escape:BONUS_CITY}['${kind}'];
    BonusRunner.active={gp:GrandPrix,rings:RingRush,escape:BonusEscape}['${kind}'];
    BonusRunner.phase='run'; BonusRunner.hits=0;
    BonusRunner.active.cleanup=()=>app.cleanups++;
    GrandPrix._ranking=silent;
    GrandPrix.active=true; GrandPrix.ceremonyDone=false;
    GrandPrix.finished='${path}'==='finish delay'; GrandPrix.finishDelay=.01;
    GrandPrix.place=GrandPrix.pos=${place};
    GrandPrix.ceremony=done=>{GrandPrix.ceremonyDone=true;app.podiums++;app.podiumDone=done;};
    RingRush.got=80; RingRush.goal=50; RingRush.total=100;
    if ('${path}'==='finish delay') GrandPrix.update(.02,true);
    else onTimeUpFinishRun();
  `);
  return d;
}

for (const path of ['finish delay','time']) {
  for (const [place, stars] of [[1,3],[2,2],[4,0]]) {
    test('bonus settlement survives podium interruption: '+path+'/'+place,()=>{
      const store=new Map(), d=bonusSettlement(store,'gp',place,path);
      assert.equal(d.app.mode,'gpPodium');
      assert.equal(d.run('RunEnd.is("win")'),true);
      assert.equal(d.app.podiums,1);
      assert.equal(d.app.cleanups,0,'podium owns the live racer meshes until presentation ends');
      assert.equal(d.app.posters.length,0,'podium still precedes the result card');
      const fresh=setup(store);
      assert.equal(fresh.run('!!SpecialStages.snapshot().done[GP_CITY.id]'),true,'reload during the podium must not require the race again');
      assert.equal(fresh.run('app.cityStars[GP_CITY.id]||0'),stars);
      assert.equal(fresh.run('Journey.snapshot().mounts.car'),1);
      assert.equal(fresh.run('Trophies.has("gp")'),place===1);
      d.run('BonusRunner.finish(true)');
      assert.equal(d.app.mode,'gpPodium','a duplicate signal must not cut the podium short');
      assert.equal(d.app.cleanups,0);
      d.run('app.podiumDone(); app.podiumDone(); BonusRunner.finish(true)');
      assert.equal(d.app.mode,'stageClear');
      assert.equal(d.app.posters.length,1);
      assert.equal(d.app.cleanups,1);
      assert.equal(d.run('Journey.snapshot().mounts.car'),1);
    });
  }
}
for (const [kind,city,perk,amount] of [['rings','RING_CITY','hearts',1],['escape','BONUS_CITY','power',.2]]) {
  test('bonus settlement sibling commits before its presentation: '+kind,()=>{
    const store=new Map(), d=bonusSettlement(store,kind);
    const fresh=setup(store);
    assert.equal(fresh.run('!!SpecialStages.snapshot().done['+city+'.id]'),true);
    assert.equal(fresh.run('app.cityStars['+city+'.id]'),3);
    assert.equal(fresh.run('SpecialStages.perks().'+perk),amount);
    assert.equal(fresh.run('Journey.snapshot().mounts.car'),1);
    d.run('BonusRunner.finish(true); BonusRunner.finish(true)');
    assert.equal(d.run('Journey.snapshot().mounts.car'),1);
    assert.equal(d.run('SpecialStages.perks().'+perk),amount);
  });
}
test('bonus settlement: an old podium callback cannot settle a reused stage object',()=>{
  const store=new Map(), d=bonusSettlement(store,'gp',1);
  d.run(`
    const oldPodium=app.podiumDone;
    TourScope.newRun(); RunEnd.begin();
    app.mode='driving'; app.phase='bonus'; app.runTour=currentTourId();
    BonusRunner.active=GrandPrix; BonusRunner.phase='run';
    GrandPrix.ceremonyDone=false;
    oldPodium();
  `);
  assert.equal(d.app.mode,'driving');
  assert.equal(d.run('RunEnd.over()'),false);
  assert.equal(d.app.podiums,1);
  assert.equal(d.app.posters.length,0);
});
test('bonus settlement: a repeated time-up cannot bypass the active podium',()=>{
  const d=bonusSettlement(new Map(),'gp',1);
  d.run('onTimeUpFinishRun(); BonusRunner.finish(false)');
  assert.equal(d.app.mode,'gpPodium');
  assert.equal(d.app.posters.length,0);
  assert.equal(d.app.cleanups,0);
  assert.equal(d.app.podiums,1);
  d.run('app.podiumDone()');
  assert.equal(d.app.posters.length,1);
  assert.equal(d.run('Journey.snapshot().mounts.car'),1);
});
for(const [relation,id] of [['older',99],['equal',100],['newer',101]]) {
  test('bonus settlement: podium plus '+relation+' remote tour',()=>{
    const store=new Map([['globerun_newgame_at','100']]),d=bonusSettlement(store,'gp',1);
    d.run(`
      syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
      CloudSave.fb={fsM:{serverTimestamp:()=>0}};
      const done=app.podiumDone;
      CloudSave._merge({newGameAt:${id},cleared:{[GLOBE_CITIES[0].id]:true}});
      done();
    `);
    const fresh=setup(store);
    assert.equal(fresh.run('!!SpecialStages.snapshot().done[GP_CITY.id]'),relation!=='newer');
    assert.equal(fresh.run('app.cityStars[GP_CITY.id]||0'),relation==='newer'?0:3);
    assert.equal(fresh.run('Journey.snapshot().mounts.car||0'),relation==='newer'?0:1);
    assert.equal(fresh.run('Trophies.has("gp")'),true,'lifetime win survives even a newer tour');
    assert.equal(d.app.posters.length,relation==='newer'?0:1);
  });
}
test('bonus settlement: the trophy toast waits until the podium is over',()=>{
  const d=setup(); runClock(d);
  d.run('app.mode="gpPodium"; Trophies.award("gp")');
  assert.equal(d.run('Trophies.has("gp")'),true);
  assert.equal(d.get('trophyToast')?.classList.contains('on')||false,false);
  d.run('app.mode="stageClear"; advanceResourceClock(600)');
  assert.equal(d.get('trophyToast').classList.contains('on'),true);
});
test('bonus settlement: a second tab can take ownership during the podium',()=>{
  const store=new Map(), a=bonusSettlement(store,'gp',1);
  a.run('TabLock.start()');
  const b=setup(store); b.run('TabLock.start()');
  assert.equal(b.run('!!SpecialStages.snapshot().done[GP_CITY.id]'),true);
  assert.equal(b.run('Journey.snapshot().mounts.car'),1);
  a.run('app.podiumDone()');
  assert.equal(a.app.posters.length,0,'standby cannot present a stale result');
  assert.equal(b.run('Journey.snapshot().mounts.car'),1);
  assert.equal(b.run('app.cityStars[GP_CITY.id]'),3);
});
for(const relation of ['older','equal','newer']) {
  test('bonus settlement: offline podium, reconnect and second device/'+relation,async()=>{
    const local=new Map([['globerun_newgame_at','100']]), a=bonusSettlement(local,'gp',1);
    a.run(`
      syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
      let online=false, cloudDoc={newGameAt:${relation==='older'?99:relation==='newer'?101:100},revision:1,
        records:{[GLOBE_CITIES[0].id+'__bike']:42}};
      CloudSave.user={uid:'p'}; CloudSave.ready=true; CloudSave.pending=true;
      CloudSave.fb={db:{},fsM:{serverTimestamp:()=>0, doc:()=>0,runTransaction:async(_,fn)=>{
        if(!online)throw Error('offline');
        return fn({get:async()=>({exists:()=>true,data:()=>cloudDoc}),set:(_,data)=>{cloudDoc=data}});
      }}};
    `);
    assert.equal(await a.run('CloudSave.flush()'),false);
    a.run('online=true');
    assert.equal(await a.run('CloudSave.flush()'),true);
    const remote=JSON.parse(a.run('JSON.stringify(cloudDoc)'));
    const id=a.run('GP_CITY.id');
    assert.equal(!!remote.special.done[id],relation!=='newer');
    assert.equal(remote.stars[id]||0,relation==='newer'?0:3);
    assert.equal(remote.journey.mounts.car||0,relation==='newer'?0:1);
    assert.ok(remote.trophies.gp,'lifetime champion is retained through reconnect');
    const second=setup(new Map([['globerun_newgame_at','100']]));
    second.run('syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent; app.mode="driving"');
    second.run('CloudSave._merge('+JSON.stringify(remote)+')');
    assert.equal(second.run('!!SpecialStages.snapshot().done[GP_CITY.id]'),relation!=='newer');
    assert.equal(second.run('Trophies.has("gp")'),true);
    assert.equal(second.run('app.records[GLOBE_CITIES[0].id+"__bike"]'),42);
  });
}

test('Ring Rush: ten in a row are put away with a bonus, a blow spills only what is in hand, a reached goal stays', () => {
  const d = setup();
  const out = JSON.parse(d.run(`(() => {
    RingRush._pickupFx = RingRush._chime = RingRush._whoosh = RingRush._draw = silent; BonusRunner.setHud = silent; FXPool.addFloatingText = silent;
    let spilt = 0; RingRush._scatter = (n) => { spilt += n; };
    const ring = () => ({ got: false, x: 0, y: 1.2, z: 0, nx: 1, nz: 0, side: -1, prevD2: 1, prevX: -1, prevY: 0, prevZ: 0, spin: 0, mesh: { position: {}, rotation: {}, scale: { setScalar() {} } } });
    const take = (n) => { for (let i = 0; i < n; i++) { RingRush.rings = [ring(), Object.assign(ring(), { x: 9999 })]; RingRush.update(.01, true); } };
    Object.assign(app, { px: 0, py: 0, pz: 0, speed: 20, heading: 0, hearts: 4, timeLeft: 40 });
    Object.assign(RingRush, { got: 0, combo: 0, comboT: 0, held: 0, reached: false, goal: 20, total: 100, hearts: 4, spilt: [] });
    RingRush._roll = silent;
    const log = [];
    take(9); log.push([RingRush.got, RingRush.held]);
    take(1); log.push([RingRush.got, RingRush.held]);
    take(4); app.hearts = 3; RingRush.rings = []; RingRush.update(.01, true); log.push([RingRush.got, RingRush.held, spilt]);
    take(3); RingRush.rings = []; RingRush.update(2, true); app.hearts = 2; RingRush.update(.01, true); log.push([RingRush.got, RingRush.held]);
    take(5); log.push([RingRush.got, RingRush.reached]); take(3); app.hearts = 1; RingRush.rings = []; RingRush.update(.01, true); log.push([RingRush.got]);
    return JSON.stringify(log);
  })()`));
  assert.deepEqual(out[0], [9, 9]);
  assert.deepEqual(out[1], [12, 0], 'the tenth puts them away, two on top');
  assert.deepEqual(out[2], [12, 0, 4], 'the four in hand fly off, the banked twelve stay');
  assert.deepEqual(out[3], [15, 0], 'a chain that ran out is safe from the next blow');
  assert.deepEqual(out[4], [20, true]);
  assert.deepEqual(out[5], [20], 'never below a goal already reached');
});
