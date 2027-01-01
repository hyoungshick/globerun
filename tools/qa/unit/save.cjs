// node --test tools/qa/unit/save.cjs
// save tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


test('late recorder data and stop belong only to their original city, not the next recording', async () => {
  const d=clipFixture(), a=d.run('recStart(0)'); d.run('WinClips.stop()');
  const b=d.run('recStart(1)'); a.data('first'); a.end(); b.data('second'); d.run('WinClips.stop()'); b.end();
  await clipsSettled();
  assert.equal(d.app.clipDB.get(clipCity(d,0))?.blob.parts,'first');
  assert.equal(d.app.clipDB.get(clipCity(d,1))?.blob.parts,'second');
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

test('clip lookup rejects an explicitly tagged older tour even before cleanup completes', async () => {
  const store=new Map([['globerun_newgame_at','123']]), d=clipFixture(store);
  d.app.clipDB.set(clipCity(d,0),{blob:{size:25000},tour:0});
  assert.equal(await d.run('WinClips.get(GLOBE_CITIES[0].id)'),null);
});

test('legacy current-tour clips remain playable', async () => {
  const d=clipFixture(); d.app.clipDB.set(clipCity(d,0),{blob:{size:25000},left:2});
  assert.ok(await d.run('WinClips.get(GLOBE_CITIES[0].id)'));
});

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

test('the difficulty picker still starts the selected mode once', () => {
  const d = setup();
  d.run('app.starts = 0; GameMode.ask(() => app.starts++)');
  d.window.fire('keydown',{code:'ArrowRight',key:'ArrowRight'});
  d.window.fire('keydown',{code:'Enter',key:'Enter'});
  d.window.fire('keydown',{code:'Enter',key:'Enter'});
  assert.equal(d.run('GameMode.state.id'),'hard');
  assert.equal(d.app.starts,1);
});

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

test('a same-tour sync leaves an active difficulty choice usable', async () => {
  const d = openingLobby();
  await d.run('TrainingRun.launchFromLobby()');
  d.window.fire('keydown', {code:'ArrowRight', key:'ArrowRight'});
  d.run('CloudSave._merge({newGameAt:currentTourId(), story:{opening:1}})');
  d.window.fire('keydown', {code:'Enter', key:'Enter'});
  assert.equal(d.run('GameMode.state.id'), 'hard');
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

test('starting over also re-arms the mission card and the chase tips', () => {
  const d = setup(new Map([['globerun_chase_brief_v1', '1'], ['globerun_hints', '{"ram":1}']]));
  d.run("app.activeCity = GLOBE_CITIES[0]; FirstGuide.again(); FirstGuide.begin()");
  assert.equal(d.run('ChaseBrief.due()'), true);
  assert.equal(d.run("localStorage.getItem('globerun_hints')"), null);
});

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
  a.run("Parts.state.body.car = 2; Parts.save(); SpecialStages.grant('hearts',1);");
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
  ['parts', "Parts.state.engine.car = 1; Parts.save()", 'globerun_parts_v1'],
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
      FeelFX.pickup=syncMascotExpressionAndHeartDamage=renderTopRightHearts=silent;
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
test('garage preview keeps a replaced kit alive until its final borrower closes or switches',()=>{
  const d=partsResourceHarness();
  d.run('StarShop._buildPreview()');
  const first=d.mountMeshes.car.userData.partsKit, old=d.watch(first), preview=d.run('StarShop._obj');
  assert.ok(preview.userData.partsKit);
  assert.ok(preview.userData.partsKit.children.some(c=>first.children.some(f=>c.geometry&&c.geometry===f.geometry)));
  // Same as a cloud merge / new-tour re-fit while the preview is still displayed.
  d.run('Parts.state.ram.car = 2; Parts.applyMount()');
  assert.notEqual(d.mountMeshes.car.userData.partsKit,first);
  d.expect(old,false);
  d.run('StarShop.mountId="bike"; StarShop._buildPreview()');
  d.expect(old,true); assert.equal(preview.parent,null);
  const bike=d.mountMeshes.bike.userData.partsKit, bikeOld=d.watch(bike);
  d.run('Parts.state.ram.bike=1; Parts.applyMount()'); d.expect(bikeOld,false);
  d.run('StarShop.close()'); d.expect(bikeOld,true); d.expect(old,true);
  assert.equal(d.run('StarShop._obj'),null);
  d.run('StarShop.close()'); d.expect(bikeOld,true);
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

// ---- Save sections: one schema, one join per JSON key, the same laws for all ----------------------
{
  const srcDir = path.join(root, 'src');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js') && f !== '01b_gemini_audio_assets.js');
  const source = files.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');

  test('every storage key says how a failed write is tried again', () => {
    const g = setup(new Map());
    const bad = g.run(`(() => {
      const out = [], own = { Journey: () => typeof Journey.flushPending, TourStory: () => typeof TourStory.flushPending,
        SaveStore: () => typeof SaveStore.beginTour, TabLock: () => typeof TabLock.start,
        SaveVault: () => typeof SaveVault.touch };
      for (const [key, d] of Object.entries(SaveStore.SCHEMA)) {
        const rules = ['retryEarned', 'retryLatest', 'retryLocal', 'retryText', 'retryOwn'].filter(r => d[r]);
        if (rules.length !== 1) out.push(key + ': ' + (rules.join('+') || 'no retry rule'));
        else if (d.retryOwn) { if (!own[d.retryOwn] || own[d.retryOwn]() !== 'function') out.push(key + ': unknown owner ' + d.retryOwn); }
        else if (!SaveStore._retry(key)) out.push(key + ': rule without a join');
        if (d.kind === 'json' && d.retryText) out.push(key + ': text rule on a json key');
      }
      return JSON.stringify(out);
    })()`);
    assert.deepEqual(JSON.parse(bad), []);
  });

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
                          { done: { [SpecialStages.BONUSES[1].city.id]: true }, finalBeaten: true, finalClear: { difficulty: 'hard', count: 2 }, perks: { hearts: 0, power: 0.2 } }],
    globerun_parts_v1: [{ engine: { car: 2, bike: 0, hippo: 0, dino: 0 }, body: { car: 1, bike: 0, hippo: 0, dino: 0 }, ram: { car: 0, bike: 0, hippo: 0, dino: 0 }, core: { car: 1, bike: 0, hippo: 0, dino: 0 } }, { engine: { car: 1, bike: 1, hippo: 0, dino: 0 }, body: { car: 0, bike: 3, hippo: 0, dino: 0 }, ram: { car: 0, bike: 0, hippo: 0, dino: 1 }, core: { car: 0, bike: 2, hippo: 0, dino: 0 } }],
    globerun_story_v1: [{ opening: 1, rings: 1 }, { final: 1 }],
    globerun_journey_v1: [{ order: ['seoul-gwanghwamun', 'busan-haeundae'], mounts: { car: 2 }, ride: { car: 30 }, losses: { 'busan-haeundae': 1 }, rides: { 'seoul-gwanghwamun': 'car' }, clutch: { id: 'seoul-gwanghwamun', left: 2.5 }, rams: 10, sec: 100 },
                          { order: ['tokyo-shibuya'], mounts: { bike: 1 }, ride: { bike: 12 }, losses: {}, rides: { 'tokyo-shibuya': 'bike' }, clutch: { id: 'tokyo-shibuya', left: 1.5 }, rams: 4, sec: 40 }],
    globerun_tourstory_v1: [Object.keys(TourStory.LINES).slice(0, 2).map(Number), Object.keys(TourStory.LINES).slice(2, 3).map(Number)],
    globerun_mode_v1: [{ id: 'hard', picked: true, tourMin: 'normal', lastClear: 'easy', cleared: { easy: 1, normal: 2, hard: 0 } },
                       { id: 'easy', picked: true, tourMin: 'easy', lastClear: null, cleared: { easy: 0, normal: 3, hard: 1 } }],
    globerun_trophy_witness_v1: [{perfect:1700000000000},{perfect:1690000000000}],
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
    ['globerun_parts_v1','{"engine":{"car":2}}'],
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

// Rule 10/12: a new tour cannot publish its ID over a partially reset local
// cache, including owner-reset maps and the mixed-scope difficulty record.
const partialResetSeed = () => new Map([
  ['globerun_newgame_at','100'],
  ['globerun_cleared_v7','{"seoul-gwanghwamun":true}'],
  ['globerun_stars_v1','{"seoul-gwanghwamun":3}'],
  ['globerun_special_v1','{"done":{"bonus-escape":true},"finalBeaten":true,"endingSeen":true}'],
  ['globerun_parts_v1','{"engine":{"car":2}}'],
  ['globerun_story_v1','{"opening":1}'],
  ['globerun_journey_v1','{"rams":8}'],
  ['globerun_tourstory_v1','[5]'],
  ['globerun_mode_v1','{"id":"hard","picked":true,"cleared":{"hard":2}}'],
  ['globerun_locked_next_v8','tokyo-minato'],
  ['globerun_garage_hint','1'],
  ['globerun_boss_records_v7','{"seoul-gwanghwamun__car":10}'],
]);
// The owner's rule (2026-12): a tour whose ending was seen is over. The globe starts the next one, and only
// the records of what was achieved go with the player.
const finishedLobby = (store) => { const d = garageLobby(store); d.run('syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent'); return d; };
test('after the ending the globe starts a new tour: records and trophies stay, everything else starts over',()=>{
  const store=partialResetSeed(), d=finishedLobby(store);
  d.run('AfterEnding.update()');
  for(const g of [d,setup(store)]){
    assert.equal(g.run('currentTourId()'),101);
    assert.equal(g.run('countClearedWorldRegions()'),0);
    assert.deepEqual({...g.app.cityStars},{});
    assert.equal(g.run('Parts.snapshot().engine.car'),0);
    assert.equal(g.run('Parts.balance()'),0);
    assert.equal(g.run('SpecialStages.snapshot().finalBeaten'),false);
    assert.equal(g.run('GameMode.snapshot().picked'),false,'START asks the difficulty again');
    assert.equal(g.run('Story.seen("opening")'),false,'and plays the opening');
    assert.equal(g.app.records['seoul-gwanghwamun__car'],10,'best times stay');
    assert.equal(g.run('GameMode.snapshot().cleared.hard'),2,'the difficulties cleared stay');
    assert.equal(g.run("Trophies.has('tour') && Trophies.has('first')"),true,'what the tour earned is awarded before it goes');
    assert.equal(g.run('GameMode.everCleared()'),true,'the ending can still be watched again');
  }
  assert.equal(store.get('globerun_clears'),'1');
  d.run('AfterEnding.update(); AfterEnding.update()');
  assert.equal(d.run('currentTourId()'),101,'once');
});
for(const [name,change] of [
  ['an ending cut short','SpecialStages.state.endingSeen=false; SpecialStages.save=silent; '],
  ['a final not won yet','SpecialStages.state.finalBeaten=false; '],
  ['the ending still on the screen','Ending.active=true; '],
  ['a run in a city','app.mode="driving"; '],
  ['a tab that lost the save','Gate.write=()=>false; '],
]) test('no new tour starts with '+name,()=>{
  const store=partialResetSeed(), d=finishedLobby(store);
  d.run(change+'AfterEnding.update()');
  assert.equal(d.run('currentTourId()'),100);
  assert.equal(d.run('Parts.snapshot().engine.car'),2);
  assert.equal(d.app.cityStars['seoul-gwanghwamun'],3);
});
test('a finished tour that arrives from the cloud is followed by a new one on the globe',()=>{
  const d=finishedLobby(new Map([['globerun_newgame_at','100']]));
  d.run("CloudSave._merge({newGameAt:100,cleared:{'tokyo-minato':true},stars:{'tokyo-minato':2},special:{finalBeaten:true,endingSeen:true}}); AfterEnding.update()");
  assert.equal(d.run('currentTourId()'),101);
  assert.equal(d.run('countClearedWorldRegions()'),0);
});
test('the globe asks AfterEnding every frame, and New Tour+ is gone',()=>{
  assert.ok(script.includes('EndingResume.update();\n        AfterEnding.update();'));
  assert.doesNotMatch(html,/optTourPlusBtn|TourPlus/);
});
for (const via of ['new game','after the ending','cloud adoption']) {
  for (const [op,key] of [
    ['skip-remove','globerun_stars_v1'], ['skip-set','globerun_mode_v1'], ['skip-set','globerun_newgame_at'],
    ['remove','globerun_cleared_v7'], ['remove','globerun_stars_v1'],
    ['remove','globerun_special_v1'], ['remove','globerun_parts_v1'],
    ['remove','globerun_story_v1'], ['remove','globerun_locked_next_v8'],
    ['remove','globerun_garage_hint'], ['set','globerun_journey_v1'],
    ['set','globerun_tourstory_v1'], ['set','globerun_mode_v1'],
    ['none',''],
  ]) {
    test('tour stamp commits a fully reset cache: '+via+'/'+op+'/'+key,()=>{
      const store=partialResetSeed();
      const d=radioFixture(garageLobby(store,'driving'));
      d.run(`
        app.mode='driving';
        syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
        CloudSave.fb={fsM:{serverTimestamp:()=>0}};
        Story.seen('opening');Journey.load();TourStory._load();
      `);
      const before=new Map(partialResetSeed());
      d.run(`
        const savedSet=localStorage.setItem,savedRemove=localStorage.removeItem;
        localStorage.setItem=function(k,v){if('${op}'==='set'&&k==='${key}')throw Error('write failed');if('${op}'==='skip-set'&&k==='${key}')return;return savedSet.call(this,k,v)};
        localStorage.removeItem=function(k){if('${op}'==='remove'&&k==='${key}')throw Error('delete failed');if('${op}'==='skip-remove'&&k==='${key}')return;return savedRemove.call(this,k)};
        ${via==='after the ending'?'AfterEnding.begin()':via==='cloud adoption'?"CloudSave._merge({newGameAt:101, cleared:{'tokyo-minato':true},stars:{'tokyo-minato':2}})":"resetProgressForNewGame(101)"};
      `);
      assert.ok(d.run('currentTourId()')>100);
      const payload=JSON.parse(d.run('JSON.stringify(CloudSave._payload())'));
      assert.equal(payload.cleared['seoul-gwanghwamun'],undefined,'old city never migrates');
      assert.equal(payload.stars['seoul-gwanghwamun'],undefined,'old city stars never migrate');
      assert.equal(payload.parts.engine.car,0,'a new tour starts with no parts');
      assert.equal(payload.special.finalBeaten,false);
      assert.equal(payload.story.opening,undefined);
      assert.equal(payload.journey.rams,0);
      assert.equal(payload.mode.picked,false);
      assert.equal(payload.mode.cleared.hard,2);
      assert.equal(payload.records['seoul-gwanghwamun__car'],10);
      assert.equal(payload.stars['carry-tour'],undefined);
      if(via==='cloud adoption')assert.equal(payload.cleared['tokyo-minato'],true);
      if(op!=='none'){
        for(const [k,v] of before)assert.equal(store.get(k),v,k+' original value on failed reset');
        const fresh=setup(store);
        assert.equal(fresh.run('currentTourId()'),100);
        assert.equal(fresh.run('Story.seen("opening")'),true);
        assert.equal(fresh.run('Journey.snapshot().rams'),8);
      }else{
        const fresh=setup(store);
        assert.equal(fresh.run('currentTourId()'),d.run('currentTourId()'));
        assert.equal(fresh.run('Story.seen("opening")'),false);
        assert.equal(fresh.run('Journey.snapshot().rams'),0);
      }
    });
  }
}

// Rules 10/12: the tour stamp commits a complete local reset; an interrupted precommit reset restores the
// previous tour on the next boot, not a partially deleted campaign.
for (const via of ['new game','after the ending','cloud adoption']) {
  for (const boundary of ['globerun_cleared_v7','globerun_parts_v1','globerun_story_v1','globerun_locked_next_v8','globerun_garage_hint']) {
    test('interrupted tour reset reloads the complete old tour: '+via+'/'+boundary,()=>{
      const store=partialResetSeed(), d=radioFixture(garageLobby(store,'driving'));
      const snapshots=[];
      d.run(`
        const removeBeforeCrash=localStorage.removeItem;
        localStorage.removeItem=function(k){const result=removeBeforeCrash.call(this,k);if(k==='${boundary}')app.captureCrash();return result;};
        syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
      `);
      d.app.captureCrash=()=>snapshots.push(new Map(store));
      d.run(via==='new game'?'resetProgressForNewGame(101)':via==='after the ending'?'AfterEnding.begin()':"CloudSave._merge({newGameAt:101,cleared:{'tokyo-minato':true}})");
      assert.ok(snapshots.length,'the real cache mutation was reached');
      const interrupted=snapshots[0];
      assert.equal(interrupted.get('globerun_newgame_at'),'100');
      const fresh=setup(interrupted);
      assert.equal(fresh.run('currentTourId()'),100);
      assert.equal(fresh.app.clearedRegions['seoul-gwanghwamun'],true);
      assert.equal(fresh.app.cityStars['seoul-gwanghwamun'],3);
      assert.equal(fresh.run('Parts.snapshot().engine.car'),2);
      assert.equal(fresh.run('Story.seen("opening")'),true);
      assert.equal(fresh.run('Journey.snapshot().rams'),8);
      assert.equal(fresh.run('GameMode.snapshot().picked'),true);
      assert.equal(fresh.app.records['seoul-gwanghwamun__car'],10);
      assert.equal(interrupted.get('globerun_locked_next_v8'),'tokyo-minato');
      assert.equal(interrupted.get('globerun_garage_hint'),'1');
    });
  }
}
for (const oldStamp of [null, 'legacy-bad-stamp']) {
  test('interrupted tour reset also recovers a legacy tour: '+oldStamp,()=>{
    const store=partialResetSeed();
    if(oldStamp===null)store.delete('globerun_newgame_at');else store.set('globerun_newgame_at',oldStamp);
    const d=radioFixture(garageLobby(store,'driving')), snapshots=[];
    d.app.captureCrash=()=>snapshots.push(new Map(store));
    d.run(`
      const removeBeforeCrash=localStorage.removeItem;
      localStorage.removeItem=function(k){const result=removeBeforeCrash.call(this,k);if(k==='globerun_parts_v1')app.captureCrash();return result;};
      resetProgressForNewGame();
    `);
    assert.ok(snapshots.length);
    const fresh=setup(snapshots[0]);
    assert.equal(fresh.run('Parts.snapshot().engine.car'),2);
    assert.equal(fresh.app.cityStars['seoul-gwanghwamun'],3);
    assert.equal(fresh.app.clearedRegions['seoul-gwanghwamun'],true);
  });
}
for (const via of ['new game','after the ending','cloud adoption']) {
  test('reset commit retains lifetime difficulty marks not yet written: '+via,()=>{
    const store=partialResetSeed(), d=radioFixture(garageLobby(store,'driving')), snapshots=[];
    d.app.captureCommit=()=>snapshots.push(new Map(store));
    d.run(`
      const setBeforeFault=localStorage.setItem;
      localStorage.setItem=function(k,v){if(k==='globerun_mode_v1')throw Error('temporary write failure');return setBeforeFault.call(this,k,v)};
      GameMode.onTourCleared();
      localStorage.setItem=function(k,v){const result=setBeforeFault.call(this,k,v);if(k==='globerun_newgame_at'&&v!=='100')app.captureCommit();return result;};
      syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
    `);
    assert.equal(d.run('GameMode.snapshot().cleared.hard'),3);
    d.run(via==='new game'?'resetProgressForNewGame(101)':via==='after the ending'?'AfterEnding.begin()':"CloudSave._merge({newGameAt:101})");
    assert.equal(snapshots.length,1);
    const fresh=setup(snapshots[0]);
    assert.equal(fresh.run('GameMode.snapshot().cleared.hard'),3);
    assert.equal(fresh.run('GameMode.snapshot().picked'),false);
  });
}

// Rules 3/10: a failed claim is not ownership. In particular quota errors
// can reject the claim but allow overwrites of existing game keys.
for (const fault of ['throw', 'ignore']) {
  test('failed TabLock claim cannot boot or save over the active owner: '+fault, async () => {
    const local = new Map(), a = setup(local);
    a.run("TabLock.start(); localStorage.setItem('globerun_stars_v1','{\"seoul\":3}')");
    const b = setup(local);
    b.run(`
      TabLock._raw.set = () => { if ('${fault}' === 'throw') throw Error('quota'); };
      initWasmKernel = async () => { app.booted = true; throw Error('stop after WASM entry'); };
    `);
    await b.run('bootstrap().catch(()=>{})');
    assert.equal(b.app.booted, undefined, 'unclaimed page did not boot');
    assert.equal(b.run('Gate.frame()'), false);
    assert.equal(b.run('Gate.interact()'), false);
    assert.equal(b.run('Gate.callback()'), false);
    assert.equal(b.run('Gate.write()'), false);
    b.run("localStorage.setItem('globerun_stars_v1','{}'); localStorage.removeItem('globerun_stars_v1')");
    assert.equal(local.get('globerun_stars_v1'), '{"seoul":3}');
    b.run("CloudSave.user={uid:'p'}; CloudSave.ready=true; CloudSave.pending=true; CloudSave._commit=async()=>{app.committed=true;return 1}");
    assert.equal(await b.run('CloudSave._write()'), false);
    assert.equal(b.app.committed, undefined);
    assert.equal(a.run('TabLock.owns()'), true);
    const fresh = setup(local); fresh.run('TabLock.start()');
    assert.equal(fresh.run('Gate.write()'), true, 'a later successful takeover recovers ownership');
    assert.equal(a.run('Gate.write()'), false, 'the original owner yields only to the successful takeover');
  });
}
test('a failed claim without another owner cannot write and yields to a later owner', () => {
  const local = new Map(), a = setup(local);
  a.run("TabLock._raw.set=()=>{throw Error('quota')}; TabLock.start()");
  assert.equal(a.run('Gate.write()'), false);
  a.run("localStorage.setItem('globerun_stars_v1','{}')");
  assert.equal(local.has('globerun_stars_v1'), false);
  const b = setup(local); b.run('TabLock.start()');
  assert.equal(a.run('Gate.frame()'), false);
  assert.equal(b.run('Gate.write()'), true);
});
test('unavailable storage allows unsaved play with a warning, then checks a recovered claim', async () => {
  const local = new Map(), a = setup(local);
  a.run(`
    const actualRead = TabLock._raw.get;
    TabLock._raw.get = () => { throw Error('storage inaccessible'); };
    TabLock._raw.set = () => { throw Error('storage inaccessible'); };
    CloudSave._toast = msg => { app.claimNotice = msg; };
    initWasmKernel = async () => { app.booted = true; throw Error('stop after WASM entry'); };
  `);
  await a.run('bootstrap().catch(()=>{})');
  assert.equal(a.app.booted, true, 'storage failure without a readable claim does not block play');
  assert.ok(a.app.claimNotice, 'unsaved play is disclosed');
  assert.equal(a.run('Gate.write()'), false);
  assert.equal(a.run('Gate.frame()'), true);
  const b = setup(local); b.run('TabLock.start()');
  a.run('TabLock._raw.get = actualRead');
  assert.equal(a.run('Gate.callback()'), false, 'a recovered competing claim is checked even without a storage event');
  assert.equal(b.run('Gate.write()'), true);
});

// Rules 3/10: the old page may reload automatically only if the one-shot
// standby request is durable. Reading/consuming that request at boot must
// not turn an old page back into an owner when sessionStorage malfunctions.
const STANDBY = 'globerun_tab_standby';
class StandbyStorage extends Map {
  set(k, v) {
    if (k === STANDBY && this.setFault === 'throw') throw Error('session quota');
    if (k === STANDBY && this.setFault === 'ignore') return this;
    return super.set(k, v);
  }
  get(k) {
    if (k === STANDBY && this.readFault) throw Error('session read failed');
    return super.get(k);
  }
  delete(k) {
    if (k === STANDBY && this.deleteFault === 'throw') throw Error('session removal blocked');
    if (k === STANDBY && this.deleteFault === 'ignore') return false;
    return super.delete(k);
  }
}
for (const fault of ['throw', 'ignore', 'readback']) {
  for (const trigger of ['storage', 'focus', 'write']) {
    test('standby handover refuses an unverified automatic reload: '+fault+' / '+trigger, () => {
      const local = new Map(), session = new StandbyStorage();
      const a = setup(local, session); a.run('TabLock.start()');
      const b = setup(local); b.run("TabLock.start(); localStorage.setItem('globerun_stars_v1','{\"seoul\":3}')");
      const owner = local.get('globerun_tab_owner');
      if (fault === 'readback') session.readFault = true;
      else session.setFault = fault;
      if (trigger === 'write') a.run("localStorage.setItem('globerun_stars_v1','{}')");
      else a.window.fire(trigger, {key:'globerun_tab_owner'});
      assert.equal(a.run('TabLock.inactive'), true);
      assert.ok(a.get('tabLockNotice'));
      assert.equal(a.window.reloaded, undefined, 'no automatic reload without a confirmed standby marker');
      assert.equal(a.run('Gate.frame()'), false);
      assert.equal(a.run('Gate.write()'), false);
      assert.equal(local.get('globerun_stars_v1'), '{"seoul":3}');
      assert.equal(local.get('globerun_tab_owner'), owner);
      assert.equal(b.run('TabLock.owns()'), true);
      // Once the adapter works, an intentional takeover is still possible.
      session.setFault = null; session.readFault = false;
      a.get('tabLockNotice').querySelector('#tabLockTakeOver').fire('click');
      assert.equal(a.window.reloaded, true);
      const fresh=setup(local,session); fresh.run('TabLock.start()');
      assert.equal(fresh.run('TabLock.inactive'),false);
      assert.equal(fresh.run('TabLock.owns()'),true);
      assert.equal(local.get('globerun_stars_v1'), '{"seoul":3}');
    });
  }
}
for (const fault of ['throw','ignore']) {
  test('standby boot keeps the other owner even when marker consumption '+fault+'s', async () => {
    const local=new Map(), session=new StandbyStorage([[STANDBY,'1']]);
    const b=setup(local); b.run("TabLock.start(); localStorage.setItem('globerun_stars_v1','{\"seoul\":3}')");
    const owner=local.get('globerun_tab_owner');
    session.deleteFault=fault;
    const s=setup(local,session);
    s.run("initWasmKernel=async()=>{app.booted=true; throw Error('unexpected boot')}");
    await s.run('bootstrap().catch(()=>{})');
    assert.equal(s.run('TabLock.inactive'),true,'a read standby request wins even when its removal fails');
    assert.equal(s.app.booted,undefined);
    assert.equal(local.get('globerun_tab_owner'),owner);
    assert.equal(b.run('TabLock.owns()'),true);
    s.run("localStorage.setItem('globerun_stars_v1','{}')");
    assert.equal(local.get('globerun_stars_v1'),'{"seoul":3}');
    assert.equal(session.get(STANDBY),'1');
    s.get('tabLockNotice').querySelector('#tabLockTakeOver').fire('click');
    assert.equal(s.window.reloaded,undefined,'do not reload into another standby page with a stuck flag');
    session.deleteFault=null;
    s.get('tabLockNotice').querySelector('#tabLockTakeOver').fire('click');
    assert.equal(s.window.reloaded,true);
    assert.equal(session.has(STANDBY),false);
    const fresh=setup(local,session); fresh.run('TabLock.start()');
    assert.equal(fresh.run('TabLock.owns()'),true);
    assert.equal(fresh.run('TabLock.inactive'),false);
  });
}

// Rule 12: a checked write is not a durable save until storage accepts it.
// Reconciliation on flush must preserve earned union values and same-tour
// siblings without reviving an old tour. Run the actual save owner for each key.
const earnedRetryCases = [
  ['best time', 'globerun_boss_records_v7',
    "app.records['seoul-gwanghwamun']=50; savePbRecords()",
    {'tokyo-shibuya':45}, {'seoul-gwanghwamun':50}],
  ['city wins', 'globerun_cleared_v7',
    "app.clearedRegions['seoul-gwanghwamun']=true; savePbRecords()",
    {'tokyo-shibuya':true}, {'seoul-gwanghwamun':true}],
  ['stars', 'globerun_stars_v1',
    "app.cityStars['seoul-gwanghwamun']=3; savePbRecords()",
    {'tokyo-shibuya':2}, {'seoul-gwanghwamun':3}],
  ['confirmed parts', 'globerun_parts_v1',
    'Parts.merge({engine:{car:1}})',
    {body:{bike:1}}, {engine:{car:1}}],
  ['special rewards', 'globerun_special_v1',
    "SpecialStages.grant('hearts',1)",
    {perks:{power:0.2}}, {perks:{hearts:1}}],
  ['story completion', 'globerun_story_v1',
    "Story._mark('rings')",
    {final:1}, {rings:1}],
  ['flawless win witness', 'globerun_trophy_witness_v1',
    "const realNow=Date.now; Date.now=()=>100; Trophies._quiet=true; app.activeCity=GLOBE_CITIES[0]; Trophies.onWin({stars:3,timeLeft:9,replayGain:0}); Date.now=realNow",
    {perfect:200}, {perfect:100}],
  ['lifetime trophy', 'globerun_trophies_v1',
    "Trophies._quiet=true; Trophies.award('clutch')",
    {gp:100}, {clutch:true}]
];
function rejectEarnedWrite(d,key,kind) {
  d.run(`const oldEarnedSet=localStorage.setItem;
    app.rejectEarned=true;
    localStorage.setItem=function(k,v){
      if(k===${JSON.stringify(key)} && app.rejectEarned) {
        if(${JSON.stringify(kind)}==='throw') throw Error('temporary storage fault');
        return;
      } return oldEarnedSet.call(this,k,v);
    }`);
}
for (const [label,key,earn,sibling,expected] of earnedRetryCases) {
  for (const failure of ['throw','ignore']) {
    test('guest earned durability: '+label+' / '+failure, async ()=>{
      const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
      rejectEarnedWrite(d,key,failure);
      d.run(earn);
      // Another admitted same-tour save reaches disk while our write is unavailable.
      disk.set(key,JSON.stringify(sibling));
      const before=JSON.stringify(d.run(`SaveStore.join(${JSON.stringify(key)},${JSON.stringify(sibling)},${JSON.stringify(expected)})`));
      assert.equal(await d.run('CloudSave.flush()'),false,'failed storage must not be reported as saved');
      d.app.rejectEarned=false;
      assert.equal(await d.run('CloudSave.flush()'),true);
      const fresh=setup(disk);
      const saved=fresh.run(`SaveStore.peek(${JSON.stringify(key)})`);
      // Trophy timestamps are earned once, not replaced by a retry timestamp.
      if (label==='lifetime trophy') {
        assert.equal(saved.clutch,d.run('Trophies.got.clutch'));
        assert.equal(saved.gp,100);
      } else {
        assert.deepEqual(JSON.parse(JSON.stringify(fresh.run(`SaveStore.join(${JSON.stringify(key)},SaveStore.peek(${JSON.stringify(key)}))`))),JSON.parse(before));
      }
      const durable=disk.get(key);
      assert.equal(await d.run('CloudSave.flush()'),true);
      assert.equal(disk.get(key),durable,'repeated flush must be idempotent');
    });
  }
  test('guest earned durability: '+label+' / new tour before retry', async ()=>{
    const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
    if (key==='globerun_boss_records_v7' || key==='globerun_trophies_v1' || key==='globerun_trophy_witness_v1') {
      rejectEarnedWrite(d,key,'ignore');
      d.run(earn);
      d.run('resetProgressForNewGame(200)');
      d.app.rejectEarned=false;
      assert.equal(await d.run('CloudSave.flush()'),true);
      const saved=setup(disk).run(`SaveStore.peek(${JSON.stringify(key)})`);
      if (label==='lifetime trophy') assert.equal(saved.clutch,d.run('Trophies.got.clutch'));
      else if (label==='flawless win witness') assert.equal(saved.perfect,d.run('Trophies.got.perfect'));
      else assert.equal(saved['seoul-gwanghwamun'],50);
    } else {
      rejectEarnedWrite(d,key,'ignore'); d.run(earn);
      d.app.rejectEarned=false;
      d.run('resetProgressForNewGame(200)');
      assert.equal(await d.run('CloudSave.flush()'),true);
      assert.equal(disk.get('globerun_newgame_at'),'200');
      const fresh=setup(disk);
      const baseline=setup(new Map([['globerun_newgame_at','200']]));
      assert.equal(JSON.stringify(fresh.run(`SaveStore.read(${JSON.stringify(key)})`)),
        JSON.stringify(baseline.run(`SaveStore.read(${JSON.stringify(key)})`)));
    }
  });
}

test('earned retry schema guard: only tested monotone cloud-backed progress opts in', () => {
  const d=setup();
  const retryKeys=d.run('Object.keys(SaveStore.SCHEMA).filter(k=>SaveStore.SCHEMA[k].retryEarned)');
  assert.deepEqual([...retryKeys].sort(),earnedRetryCases.map(c=>c[1]).sort());
  assert.equal(d.run('Object.values(SaveStore.SCHEMA).every(s=>!s.retryEarned||(s.kind==="json"&&s.merge==="union"))'),true);
});

test('guest earned durability: unreadable retry sibling is not replaced', async ()=>{
  const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
  rejectEarnedWrite(d,'globerun_stars_v1','ignore');
  d.run("app.cityStars['seoul-gwanghwamun']=3; savePbRecords()");
  disk.set('globerun_stars_v1','{"tokyo-shibuya":2}');
  d.app.rejectEarned=false;
  d.run(`const oldGetEarned=localStorage.getItem; app.unreadable=true;
    localStorage.getItem=function(k){if(app.unreadable&&k==='globerun_stars_v1')throw Error('read fault');return oldGetEarned.call(this,k)}`);
  assert.equal(await d.run('CloudSave.flush()'),false);
  assert.equal(disk.get('globerun_stars_v1'),'{"tokyo-shibuya":2}');
  d.app.unreadable=false;
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.deepEqual(JSON.parse(disk.get('globerun_stars_v1')),{'seoul-gwanghwamun':3,'tokyo-shibuya':2});
});

test('guest earned durability: newest same-tour win joins a pending failed write',async()=>{
  const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
  rejectEarnedWrite(d,'globerun_stars_v1','throw');
  d.run("app.cityStars['seoul-gwanghwamun']=2; savePbRecords()");
  d.run("app.cityStars['seoul-gwanghwamun']=3; savePbRecords()");
  disk.set('globerun_stars_v1','{"tokyo-shibuya":2}');
  d.app.rejectEarned=false;
  d.run("app.cityStars['busan-haeundae']=1; savePbRecords()");
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.deepEqual(JSON.parse(disk.get('globerun_stars_v1')),
    {'seoul-gwanghwamun':3,'tokyo-shibuya':2,'busan-haeundae':1});
});

test('guest earned durability: takeover denies retries by the previous owner',async()=>{
  const disk=new Map([['globerun_newgame_at','100']]), a=setup(disk);
  a.run('TabLock.start()');
  rejectEarnedWrite(a,'globerun_stars_v1','ignore');
  a.run("app.cityStars['seoul-gwanghwamun']=3; savePbRecords()");
  const b=setup(disk);b.run('TabLock.start()');
  b.run("app.cityStars['tokyo-shibuya']=2; savePbRecords()");
  a.app.rejectEarned=false;
  assert.equal(await a.run('CloudSave.flush()'),false);
  assert.deepEqual(JSON.parse(disk.get('globerun_stars_v1')),{'tokyo-shibuya':2});
  assert.equal(await b.run('CloudSave.flush()'),true);
});

test('guest earned durability: explicit story reset cancels a failed write',async()=>{
  const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
  rejectEarnedWrite(d,'globerun_story_v1','ignore');
  d.run("Story._mark('rings')");
  d.app.rejectEarned=false;
  d.run('Story.reset()');
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.equal(setup(disk).run("Story.seen('rings')"),false);
});

// Storage can reject reads while permitting writes. A read error is not an
// empty save: never overwrite a sibling which has not yet been read.
for (const [label,key,earn,sibling,expected] of earnedRetryCases) {
  test('guest earned durability: '+label+' / unreadable before first write',async()=>{
    const disk=new Map([['globerun_newgame_at','100']]), d=setup(disk);
    disk.set(key,JSON.stringify(sibling));
    d.run(`const oldEarnedGet=localStorage.getItem;app.rejectEarnedRead=true;
      localStorage.getItem=function(k){
        if(k===${JSON.stringify(key)}&&app.rejectEarnedRead)throw Error('unreadable storage');
        return oldEarnedGet.call(this,k);
      }`);
    d.run(earn);
    assert.deepEqual(JSON.parse(disk.get(key)),sibling,'do not clobber the unreadable saved sibling');
    assert.equal(await d.run('CloudSave.flush()'),false);
    d.app.rejectEarnedRead=false;
    assert.equal(await d.run('CloudSave.flush()'),true);
    const saved=JSON.parse(disk.get(key));
    if(label==='lifetime trophy') {
      assert.equal(saved.clutch,d.run('Trophies.got.clutch'));
      assert.equal(saved.gp,100);
    } else {
      const joined=d.run(`SaveStore.join(${JSON.stringify(key)},${JSON.stringify(sibling)},${JSON.stringify(expected)})`);
      assert.deepEqual(saved,JSON.parse(JSON.stringify(joined)));
    }
  });
}

// Rules 10/12: the actual final win is a single tour completion, even if
// exactly one of its independently persisted records cannot be written and
// the process is killed before pending writes can be retried.
for (const failed of ['mode', 'special', 'cleared']) {
  for (const difficulty of ['hard', 'easy']) {
    test('final completion survives interrupted '+failed+' write / '+difficulty, () => {
      const local = new Map(), d = setup(local);
      d.run(`
        app.activeCity=FINAL_CITY; app.mode='driving'; app.runTour=currentTourId();
        app.timeLeft=9; app.elapsedSec=21; app.hearts=app.maxHearts=3;
        app.damageTaken=0; app.speed=10;
        Trophies._quiet=true; WinClips.start=silent;
        syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=silent;
        GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true);
        SpecialStages.state.done[BONUS_CITY.id]=true; SpecialStages.save();
        savePbRecords(); GameMode.set('hard'); GameMode.noteWin();
        GameMode.state.cleared.hard=2; GameMode.save(); GameMode.set('${difficulty}');
        const failedKey={mode:GameMode.KEY,special:SpecialStages.KEY,cleared:ProgressMaps.KEYS.cleared}['${failed}'];
        const set=localStorage.setItem;
        localStorage.setItem=function(k,v){if(k!==failedKey)return set.call(this,k,v)};
        onBossBustedVictory();
        onBossBustedVictory();
      `);
      assert.equal(d.run('GameMode.lastClear'), difficulty);
      assert.equal(d.run('GameMode.state.cleared.'+difficulty),difficulty==='hard'?3:1);
      const fresh=setup(local);
      fresh.run('refreshStoredTourProgress()');
      fresh.run('refreshStoredTourProgress()');
      assert.equal(fresh.run('SpecialStages.state.finalBeaten'),true,'ending must be resumable, not replayed');
      assert.equal(fresh.run('SpecialStages.state.endingSeen'),false);
      assert.equal(fresh.run('GameMode.lastClear'),difficulty,'the final difficulty must be preserved');
      assert.equal(fresh.run('GameMode.state.cleared.hard'),difficulty==='hard'?3:2);
      assert.equal(fresh.run('GameMode.state.cleared.easy'),difficulty==='easy'?1:0);
      assert.equal(fresh.run('app.clearedRegions[FINAL_CITY.id]'),true);
      const again=setup(local);
      again.run('refreshStoredTourProgress()');
      assert.equal(again.run('GameMode.state.cleared.hard'),difficulty==='hard'?3:2);
      assert.equal(again.run('GameMode.state.cleared.easy'),difficulty==='easy'?1:0);
      assert.equal(again.run('SpecialStages.state.finalBeaten'),true);
    });
  }
}

test('final receipt union is deterministic across competing same-tour copies and retry order',()=>{
  const d=setup();
  const data=d.run(`(() => {
    const a={finalBeaten:true,finalClear:{difficulty:'hard',count:4},perks:{hearts:1}};
    const b={finalBeaten:true,finalClear:{difficulty:'easy',count:2},endingSeen:true};
    const c={finalBeaten:true,finalClear:{difficulty:'easy',count:3},perks:{power:.2}};
    const merge=(...sources)=>SpecialStages._merged(...sources);
    return JSON.stringify([merge(a,b,c),merge(c,b,a),merge(merge(b,a),c), merge(c,a,b,c)]);
  })()`);
  const values=JSON.parse(data);
  for (const value of values) assert.deepEqual(value,values[0]);
  assert.deepEqual(values[0].finalClear,{difficulty:'easy',count:3});
  assert.deepEqual(values[0].perks,{hearts:1,power:.2});
  assert.equal(values[0].endingSeen,true);
});

// Rule 12: an explicit checked removal supersedes the old union, but is
// not durable until readback succeeds. Exercise both SaveStore.drop callers.
for (const [label,key,forget,mark,oldFlag,newFlag] of [
  ['hint','globerun_hints','FirstRun.forgetHints()', "FirstRun._mark('dash')",'ram','dash'],
  ['story','globerun_story_v1','Story.reset()', "Story._mark('final')",'rings','final']
]) {
  function rejectForget(d,fault,alsoWrite=false) {
    d.run(`const oldRemove=localStorage.removeItem, oldSet=localStorage.setItem;
      app.rejectForget=true;
      localStorage.removeItem=function(k){
        if(k===${JSON.stringify(key)}&&app.rejectForget){if('${fault}'==='throw')throw Error('remove fault');return;}
        return oldRemove.call(this,k);
      };
      localStorage.setItem=function(k,v){
        if(${alsoWrite}&&k===${JSON.stringify(key)}&&app.rejectForget){if('${fault}'==='throw')throw Error('set fault');return;}
        return oldSet.call(this,k,v);
      };`);
  }
  const initial=()=>new Map([['globerun_newgame_at','100'],[key,JSON.stringify({[oldFlag]:1})]]);
  for(const fault of ['throw','ignore']) {
    test('checked explicit forget retry: '+label+' / '+fault,async()=>{
      const disk=initial(),d=setup(disk);
      rejectForget(d,fault);
      d.run(forget);
      assert.equal(await d.run('CloudSave.flush()'),false,'failed deletion must not report success');
      d.app.rejectForget=false;
      assert.equal(await d.run('CloudSave.flush()'),true);
      assert.equal(disk.has(key),false);
      assert.equal(await d.run('CloudSave.flush()'),true);
    });
    test('checked explicit forget retry: '+label+' relearn / '+fault,async()=>{
      const disk=initial(),d=setup(disk);
      rejectForget(d,fault,true);
      d.run(forget+'; '+mark);
      assert.equal(await d.run('CloudSave.flush()'),false);
      d.app.rejectForget=false;
      assert.equal(await d.run('CloudSave.flush()'),true);
      assert.deepEqual(JSON.parse(disk.get(key)),{[newFlag]:1});
      assert.deepEqual(JSON.parse(JSON.stringify(setup(disk).run(`SaveStore.read(${JSON.stringify(key)})`))),{[newFlag]:1});
    });
  }
  test('checked explicit forget retry: '+label+' new write succeeds before removal',async()=>{
    const disk=initial(),d=setup(disk);
    rejectForget(d,'ignore');
    d.run(forget+'; '+mark);
    assert.equal(await d.run('CloudSave.flush()'),true);
    assert.deepEqual(JSON.parse(disk.get(key)),{[newFlag]:1});
  });
  test('checked explicit forget retry: '+label+' takeover fences old retry',async()=>{
    const disk=initial(),a=setup(disk);a.run('TabLock.start()');
    rejectForget(a,'ignore');
    a.run(forget);
    const b=setup(disk);b.run('TabLock.start(); '+forget+'; '+mark);
    a.app.rejectForget=false;
    assert.equal(await a.run('CloudSave.flush()'),false);
    assert.equal(await b.run('CloudSave.flush()'),true);
    assert.deepEqual(JSON.parse(disk.get(key)),{[newFlag]:1});
  });
}
test('checked explicit forget retry: old story reset cannot affect newer tour',async()=>{
  const key='globerun_story_v1',disk=new Map([['globerun_newgame_at','100'],[key,'{"rings":1}']]),d=setup(disk);
  d.run(`const oldRemove=localStorage.removeItem; app.rejectForget=true;
    localStorage.removeItem=function(k){if(k==='globerun_story_v1'&&app.rejectForget)return;return oldRemove.call(this,k)};
    Story.reset();`);
  assert.equal(await d.run('CloudSave.flush()'),false);
  d.app.rejectForget=false;
  d.run("resetProgressForNewGame(200); Story._mark('final')");
  assert.equal(await d.run('CloudSave.flush()'),true);
  assert.equal(disk.get('globerun_newgame_at'),'200');
  assert.deepEqual(JSON.parse(disk.get(key)),{final:1});
});

for (const [fault, previous, elapsed, expected] of [
  ['read', '18.00', 24, '18.00'], ['ignore', '31.00', 24, '24.00'], ['throw', '31.00', 24, '24.00']
]) {
  test('training durability: best survives ' + fault + ' and slower retry', async () => {
    const key = 'globerun_training_best', disk = new Map([[key, previous]]);
    const d = trainingFixture(disk);
    d.run(`
      const getBest = localStorage.getItem, setBest = localStorage.setItem;
      localStorage.getItem = k => {
        if (k === '${key}' && '${fault}' === 'read') throw Error('read');
        return getBest(k);
      };
      localStorage.setItem = (k,v) => {
        if (k === '${key}' && '${fault}' !== 'read') {
          if ('${fault}' === 'throw') throw Error('write');
          return;
        }
        setBest(k,v);
      };
      TrainingRun.elapsed = ${elapsed}; TrainingRun.finish();
    `);
    assert.equal(disk.get(key), previous);
    assert.equal(await d.run('CloudSave.flush()'), false);
    d.run('localStorage.getItem = getBest; localStorage.setItem = setBest; TrainingRun.begin(); TrainingRun.elapsed = 27; TrainingRun.finish()');
    assert.equal(await d.run('CloudSave.flush()'), true);
    assert.equal(disk.get(key), expected);
  });
}

for (const action of ['finish', 'coach', 'again', 'brief']) {
  test('training durability: ' + action + ' during storage outage', async () => {
    const disk = new Map(), d = trainingFixture(disk);
    if (action === 'again') {
      disk.set('globerun_coach_v1', '1');
      disk.set('globerun_first_guide_v1', '1');
    }
    d.run(`
      const put = localStorage.setItem, del = localStorage.removeItem;
      localStorage.setItem = localStorage.removeItem = () => {};
      app.activeCity = GLOBE_CITIES[0]; app.paused = false;
    `);
    const [operation, check] = {
      finish: ['TrainingRun.elapsed = 20; TrainingRun.finish()', 'TrainingRun.done() && !CoachTutorial.shouldRun()'],
      coach: ['CoachTutorial.finish()', '!CoachTutorial.shouldRun() && !TrainingRun.done()'],
      again: ['FirstGuide.again()', 'FirstGuide.due() && CoachTutorial.shouldRun()'],
      brief: ['FirstGuide.begin()', 'ChaseBrief.due() && !FirstGuide.due()']
    }[action];
    d.run(operation);
    assert.equal(d.run(check), true, 'live state');
    assert.equal(await d.run('CloudSave.flush()'), false);
    d.run('localStorage.setItem = put; localStorage.removeItem = del');
    assert.equal(await d.run('CloudSave.flush()'), true);
    const reload = setup(disk);
    reload.run('app.activeCity = GLOBE_CITIES[0]');
    assert.equal(reload.run(check), true, 'after reload');
  });
}

test('training durability: lesson state and training records use the checked save boundary', () => {
  const d = setup();
  const keys = d.run('Object.entries(SaveStore.SCHEMA).filter(([,s]) => s.retryText).map(([k]) => k)');
  assert.deepEqual([...keys].sort(), ['globerun_autofly', 'globerun_autogas', 'globerun_chase_brief_v1', 'globerun_coach_v1',
    'globerun_comfort_v1', 'globerun_first_guide_v1', 'globerun_garage_hint', 'globerun_gfx_tier', 'globerun_lang_v6',
    'globerun_locked_next_v8', 'globerun_training_best', 'globerun_training_v1']);
  for (const name of ['TrainingRun', 'CoachTutorial', 'FirstGuide', 'ChaseBrief', 'CloudSave']) {
    const methods = d.run(`Object.values(${name}).filter(v => typeof v === 'function').join('\\n')`);
    assert.doesNotMatch(methods, /localStorage\.(?:get|set|remove)Item\(\s*(?:this\.KEY|CoachTutorial\.KEY|TrainingRun\.KEY|['"]globerun_(?:training|coach|first_guide|chase_brief))/, name);
  }
});

test('training durability: obsolete coach and brief writes cannot outlive later choices', async () => {
  const disk = new Map(), d = setup(disk);
  d.run(`
    app.activeCity = GLOBE_CITIES[0]; app.paused = false;
    const put = localStorage.setItem, del = localStorage.removeItem;
    localStorage.setItem = localStorage.removeItem = () => {};
    CoachTutorial.finish(); FirstGuide.again(); FirstGuide.begin();
    ChaseBrief.open = true; ChaseBrief.go();
  `);
  assert.equal(d.run('ChaseBrief.due()'), false);
  assert.equal(d.run('CoachTutorial.shouldRun()'), true);
  d.run('localStorage.setItem = put; localStorage.removeItem = del');
  assert.equal(await d.run('CloudSave.flush()'), true);
  assert.equal(disk.get('globerun_first_guide_v1'), '1');
  assert.equal(disk.get('globerun_chase_brief_v1'), '1');
  assert.equal(disk.has('globerun_coach_v1'), false);
});

test('training durability: standby cannot replay a buffered lesson over the new owner', async () => {
  const disk = new Map(), a = setup(disk);
  a.run('TabLock.start(); const put = localStorage.setItem; localStorage.setItem = () => {}; CoachTutorial.finish(); localStorage.setItem = put');
  const b = setup(disk);
  b.run('TabLock.start(); FirstGuide.again()');
  assert.equal(await a.run('CloudSave.flush()'), false);
  assert.equal(disk.has('globerun_coach_v1'), false);
  assert.equal(b.run('CoachTutorial.shouldRun()'), true);
});

test('a retry joins the chase at once; a monster not met yet still makes its entrance', () => {
  const d = setup();
  const out = JSON.parse(d.run(`(() => {
    const log = [], id = GLOBE_CITIES[0].id;
    const c = document.getElementById('cruiseBanner');
    app.activeCity = GLOBE_CITIES[0]; app.mountId = 'car'; app.mode = 'driving';
    StageFlow.boss = { mesh: { visible: false } }; StageFlow.placed = true; StageFlow.met = {};
    enterBossIntroCutscene = (quiet) => { log.push(quiet ? 'straight in' : 'entrance'); };
    finishBossIntroAndStartChase = () => { log.push('go'); };
    StageFlow.rejoinChase(); StageFlow.rejoinChase();
    const seen = StageFlow.boss.mesh.visible, held = world.boss === StageFlow.boss;
    TourScope.newTour();
    return JSON.stringify({ log, seen, held, met: StageFlow.met[id] || false });
  })()`));
  assert.deepEqual(out.log, ['entrance', 'straight in', 'go']);
  assert.ok(out.seen && out.held);
  assert.equal(out.met, false, 'a new tour introduces the monsters again');
});

test('a lost try is measured against the best of the tries before it, in this tour only', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => { const id = GLOBE_CITIES[0].id; RetryCushion.best = {};
    const a = [RetryCushion.reach(id, 60), RetryCushion.reach(id, 35), RetryCushion.reach(id, 50), RetryCushion.reach(id, 20)];
    RetryCushion.won(id); a.push(RetryCushion.reach(id, 70)); TourScope.newTour(); a.push(RetryCushion.reach(id, 10)); return JSON.stringify(a); })()`));
  assert.deepEqual(r, [null, 60, 35, 35, null, null]);
});

// The options are the player's choices too: a write the browser refused or ignored is kept and
// tried again, like every other saved value, instead of quietly coming back undone next time.
for (const [name, key, set, value] of [
  ['language', 'globerun_lang_v6', "setLanguage('en')", 'en'],
  ['graphics', 'globerun_gfx_tier', "RenderFX.applyTier=()=>{}; RenderFX.setUserTier('low')", 'low'],
  ['comfort', 'globerun_comfort_v1', 'Comfort.set(true)', '1'],
]) for (const fault of ['ignore', 'throw']) {
  test('settings durability: ' + name + ' / ' + fault, async () => {
    const disk = new Map(), d = setup(disk);
    d.run(`applyLanguageUI = () => {}; app.activeCity = null; SoundStudio.playUiTick = () => {};
      const put = localStorage.setItem;
      localStorage.setItem = (k, v) => { if (k !== '${key}') return put(k, v); if ('${fault}' === 'throw') throw Error('write'); };
      ${set};`);
    assert.equal(disk.has(key), false);
    d.run('localStorage.setItem = put');
    await d.run('CloudSave.flush()');
    assert.equal(disk.get(key), value);
  });
}

test('settings durability: the last choice wins when storage recovers', async () => {
  const disk = new Map([['globerun_comfort_v1', '0']]), d = setup(disk);
  d.run('const put = localStorage.setItem; localStorage.setItem = () => {}; Comfort.set(true); Comfort.set(false); Comfort.set(true); localStorage.setItem = put');
  await d.run('CloudSave.flush()');
  assert.equal(disk.get('globerun_comfort_v1'), '1');
});

test('every stored value is written through SaveStore, never straight to localStorage', () => {
  const dir = path.join(root, 'src'), direct = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js') || f === '05h_cloud_save.js' || f.startsWith('01b_')) continue;
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
      if (/localStorage\s*\.\s*(?:setItem|removeItem|clear)\s*\(/.test(line)) direct.push(f + ':' + (i + 1));
    });
  }
  assert.deepEqual(direct, []);
});

test('tour text durability: a visited garage does not show NEW again during a write outage', async () => {
  const local = new Map(), d = garageLobby(local);
  d.run(`app.cityStars = {seoul:3}; savePbRecords();
    const putGarage = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_garage_hint') putGarage(k,v); };
    StarShop.maybeGuide();`);
  assert.equal(d.get('garageBtn').classList.contains('garage-new'), true);
  d.run('StarShop.open(); StarShop.maybeGuide()');
  assert.equal(d.get('garageBtn').classList.contains('garage-new'), false);
  d.run('localStorage.setItem = putGarage');
  assert.equal(await d.run('CloudSave.flush()'), true);
  const reload = garageLobby(local);
  reload.run('StarShop.maybeGuide()');
  assert.equal(reload.get('garageBtn').classList.contains('garage-new'), false);
});

test('tour text durability: recovered random destination is the one announced before reload', async () => {
  const local = new Map(), d = setup(local);
  d.run(`app.activeCity = GLOBE_CITIES[0];
    const putNextCity = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_locked_next_v8') putNextCity(k,v); };
    Math.random = () => .8;
    ensureLockedRandomRegion();`);
  const drawn = d.app.lockedNextCityId;
  assert.notEqual(drawn, d.run('GLOBE_CITIES[0].id'));
  d.run('localStorage.setItem = putNextCity');
  assert.equal(await d.run('CloudSave.flush()'), true);
  assert.equal(setup(local).run('firstOpenCity().id'), drawn);
});

// ---------------------------------------------------------------------------------------------------
// SaveVault. localStorage answers from memory: the browser may still lose what was written and read back
// when the process is killed, and says nothing when the disk is full. The record in the Cache storage is the copy
// that is known to be on the disk.
// Its files. mode: 'ok', 'full' (every write fails), 'shut' (cannot be read either) or 'silent' (never answers).
// record: the text of the newer file; setting it makes it the only one.
const disk = () => ({ mode: 'ok', files: new Map(), puts: 0,
  get record() { const seq = (t) => { try { return JSON.parse(t).seq || 0; } catch (e) { return 0; } };
    return [...this.files.values()].sort((a, b) => seq(b) - seq(a))[0] ?? null; },
  set record(t) { this.files.clear(); if (t !== null) this.files.set('/__globerun-save/0', t); } });
function vaulted(local, d) {
  const g = setup(local);
  g.app.fakeDisk = d;
  g.run(`globalThis.Response = class { constructor(t) { this.t = t; } async text() { return this.t; } };
    { const D = app.fakeDisk, answer = (fail, fn) => D.mode === 'silent' ? new Promise(() => {}) : fail.includes(D.mode) ? Promise.reject(Error('disk')) : Promise.resolve(fn());
      globalThis.caches = { open: () => answer(['shut'], () => ({
        match: (k) => answer(['shut'], () => D.files.has(k) ? new Response(D.files.get(k)) : undefined),
        put: (k, r) => { D.puts++; return answer(['shut', 'full'], () => { D.files.set(k, r.t); }); } })) }; }
    globalThis.queueMicrotask ||= (fn) => Promise.resolve().then(fn);
    SaveVault.state = 'wait'; TabLock.start();`);
  return g;
}
const settle = () => new Promise((r) => setImmediate(r));
const winCity = "app.clearedRegions['city-0'] = true; app.cityStars['city-0'] = 3; savePbRecords()";

test('a win the browser had not written to the disk is back after the process was killed', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  assert.equal(await a.run('SaveVault.recover()'), false);
  await settle();
  const onDisk = new Map(local);                    // all that localStorage ever got to the disk
  const puts = d.puts;
  a.run(winCity); await settle();
  assert.equal(d.puts, puts + 1, 'one record for all the writes of one moment');
  const b = vaulted(onDisk, d);
  assert.equal(b.run("!!app.clearedRegions['city-0']"), false);
  assert.equal(await b.run('SaveVault.recover()'), true, 'the newer copy is put back and the page starts over');
  const c = vaulted(onDisk, d);
  assert.equal(c.run("app.clearedRegions['city-0'] === true && app.cityStars['city-0'] === 3"), true);
  assert.equal(await c.run('SaveVault.recover()'), false, 'and only once');
});
test('an older or damaged record never replaces the save', async () => {
  for (const record of [null, '5', '{}', '{"seq":1}', '{"seq":"9e15","data":{}}', '{"seq":9007199254740991,"data":{}}', '{"seq":1,"data":{"globerun_cleared_v7":"{}"}}']) {
    const local = new Map(), d = disk(), a = vaulted(local, d);
    await a.run('SaveVault.recover()'); a.run(winCity); await settle();
    d.record = record;
    const b = vaulted(local, d);
    assert.equal(await b.run('SaveVault.recover()'), false, String(record));
    await settle();
    assert.equal(b.run("app.clearedRegions['city-0']"), true);
    assert.equal(JSON.parse(JSON.parse(d.record).data.globerun_cleared_v7)['city-0'], true, 'the record is made good');
  }
});
test('a full disk is told although localStorage reports success, and told again when saving is back', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  a.run("globalThis.said = []; CloudSave._toast = (m) => said.push(m); let clock = 0; performance = { now: () => clock };");
  const tick = async () => { a.run('clock += 2100; CloudSave.update()'); await settle(); };
  await a.run('SaveVault.recover()'); await settle(); await tick();
  d.mode = 'full';
  a.run(winCity); await settle();
  assert.equal(JSON.parse(local.get('globerun_cleared_v7'))['city-0'], true, 'localStorage says it is saved');
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(a.run('said.length'), 1); assert.match(a.run('said[0]'), /저장하지 못하고/);
  d.mode = 'ok';
  for (let i = 0; i < 3; i++) await tick();
  assert.equal(a.run('said.length'), 2); assert.match(a.run('said[1]'), /다시 저장/);
  assert.equal(JSON.parse(JSON.parse(d.record).data.globerun_cleared_v7)['city-0'], true);
});
test('a database that never answers does not hold the start, and its old record does not beat newer progress later', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); await settle();
  d.mode = 'silent';
  const b = vaulted(local, d);
  b.run('globalThis.deadline = null; setTimeout = (fn) => { deadline = fn; return 1; };');
  const booting = b.run('SaveVault.recover()');
  b.run('deadline()');
  assert.equal(await booting, false);
  assert.equal(b.run('SaveVault.state'), 'off');
  b.run(winCity); await settle();
  assert.equal(b.run('SaveVault.settled()'), true, 'no false alarm where the copy cannot be used');
  d.mode = 'ok';
  const c = vaulted(local, d);
  assert.equal(await c.run('SaveVault.recover()'), false);
  assert.equal(c.run("app.clearedRegions['city-0']"), true);
});
test('a newer copy that can only be put back in part is kept, and nothing is saved over it', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); await settle();
  const onDisk = new Map(local);
  a.run(winCity); await settle();
  const good = d.record, b = vaulted(onDisk, d);
  b.run("{ const put = localStorage.setItem; localStorage.setItem = (k, v) => { if (k === 'globerun_stars_v1') throw Error('full'); return put(k, v); }; }");
  assert.equal(await b.run('SaveVault.recover()'), false);
  assert.equal(b.run('SaveStore.readOnly && !TabLock.canWrite()'), true);
  b.run(winCity); await settle();
  assert.equal(d.record, good);
  const c = vaulted(onDisk, d);
  assert.equal(await c.run('SaveVault.recover()'), true, 'the next start puts it back');
  assert.equal(JSON.parse(onDisk.get('globerun_stars_v1'))['city-0'], 3);
});
test('a tab that lost the save writes no copy, and a game that has stopped still does', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); await settle();
  a.run(`${winCity}; FrameGuard.stuck = true;`); await settle();
  assert.equal(JSON.parse(JSON.parse(d.record).data.globerun_cleared_v7)['city-0'], true);
  const before = d.record;
  a.run("FrameGuard.stuck = false; SaveVault._dirty = true");
  local.set('globerun_tab_owner', JSON.stringify({ id: 'another', at: 1 }));
  a.run('SaveVault._put()'); await settle();
  assert.equal(d.record, before);
});
test('a start that cannot read the newer copy says so, and the next one has both: the copy and what was played since', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); await settle();
  const onDisk = new Map(local);
  a.run(winCity); await settle();
  d.mode = 'shut';                                  // the phone is still full at the next start
  const b = vaulted(onDisk, d);
  b.run("globalThis.said = []; CloudSave._toast = (m) => said.push(m); let clock = 0; performance = { now: () => clock };");
  assert.equal(await b.run('SaveVault.recover()'), false);
  b.run("app.clearedRegions['city-1'] = true; app.cityStars['city-1'] = 2; savePbRecords()");
  for (let i = 0; i < 3; i++) { b.run('clock += 2100; CloudSave.update()'); await settle(); }
  assert.equal(b.run('said.length'), 1); assert.match(b.run('said[0]'), /저장하지 못하고/);
  d.mode = 'ok';
  b.run('clock += 2100; CloudSave.update()'); await settle();
  assert.equal(b.run('SaveVault.state'), 'off', 'a page that is behind never writes over the newer copy');
  const c = vaulted(onDisk, d);
  assert.equal(await c.run('SaveVault.recover()'), true);
  const e = vaulted(onDisk, d);
  assert.equal(e.run("JSON.stringify([app.clearedRegions['city-0'], app.clearedRegions['city-1'], app.cityStars['city-0'], app.cityStars['city-1']])"), '[true,true,3,2]');
});
test('a copy from an older tour does not come back into a newer one', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); a.run(winCity); await settle();
  const old = JSON.parse(d.record);
  d.mode = 'shut';
  const b = vaulted(local, d);
  await b.run('SaveVault.recover()');
  b.run('resetProgressForNewGame()');
  d.mode = 'ok'; d.record = JSON.stringify({ seq: old.seq + 1e9, data: old.data });
  const c = vaulted(local, d);
  assert.equal(await c.run('SaveVault.recover()'), false);
  assert.equal(c.run("!!app.clearedRegions['city-0']"), false);
});
test('the last good copy is never the one being written, and a cut-off file is no copy', async () => {
  const local = new Map(), d = disk(), a = vaulted(local, d);
  await a.run('SaveVault.recover()'); await settle();
  const onDisk = new Map(local);
  a.run(winCity); await settle();
  assert.equal(d.files.size, 2);
  const good = d.record, seq = JSON.parse(good).seq;
  a.run("app.clearedRegions['city-1'] = true; savePbRecords()"); await settle();
  const newest = [...d.files].find(([, t]) => JSON.parse(t).seq > seq);
  assert.ok([...d.files.values()].includes(good), 'the copy before it is still there');
  d.files.set(newest[0], newest[1].slice(0, -20));           // killed in the middle of writing it
  const b = vaulted(onDisk, d);
  assert.equal(await b.run('SaveVault.recover()'), true);
  assert.equal(JSON.parse(onDisk.get('globerun_cleared_v7'))['city-0'], true);
});
test('the service worker does not delete the copy of the save when it clears old caches', () => {
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), box = setup(new Map()).run('SaveVault.BOX');
  const old = worker.match(/caches\.keys\(\)\)\.filter\(\(k\) => k\.startsWith\('([^']+)'\)/);
  assert.ok(old, 'the worker clears caches by the start of their name');
  assert.equal(box.startsWith(old[1]), false);
});
