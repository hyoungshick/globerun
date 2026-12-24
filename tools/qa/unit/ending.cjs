// node --test tools/qa/unit/ending.cjs
// ending tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


test('a pending tour story line is dropped when the tour is replaced',async()=>{
  const d=voiceFixture();
  d.run('makeVoice("tour_1"); TourStory.onShard(1); TourStory.radio=silent; TourStory._play(1); resetProgressForNewGame(123)');
  d.run('resolveVoice(0,"obsolete")');await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),[]);
});
test('same-tour cloud merge does not interrupt a pending HQ clip',async()=>{
  const d=voiceFixture();d.run('say("one"); CloudSave._merge({newGameAt:currentTourId()}); resolveVoice(0,"kept")');
  await voiceSettled();
  assert.deepEqual(Array.from(d.run('played')),['kept']);
});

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

// Owner, 2026-12-25: the globe froze over again every time the game was opened (the title showed it without ice and
// the lobby then iced it over once more).
test('a world that has frozen stays frozen: the title shows the ice and the lobby does not freeze it a second time', () => {
  const d = endingFlowFixture();
  const r = JSON.parse(d.run(`(() => {
    const U = {uCover:{value:0},uTime:{value:0},uMelt:{value:0},uC:{value:Chapter._cities().map(()=>({w:-1}))},uFx:{value:0},uRing:{value:-1},uSweep:{value:-9},uB:{value:new Array(20).fill(-1)}};
    Chapter._build = Chapter._shardTick = Chapter._shatter = EndingResume.update = AfterEnding.update = silent;
    Chapter.shell = {material:{uniforms:U}, visible:false}; Chapter.melt = Chapter._cities().map(()=>0); Chapter.burst = Chapter._cities().map(()=>-1);
    ThawCine.active = false; FreezeCine.active = false; app.clearedRegions = {}; app.mode = 'globe';
    var begun = true, healed = false, t = 100; Story.seen = (k) => k === 'opening' && begun;
    const open = (n1, n2) => { SpecialStages.state = { finalBeaten: healed }; TitleIntro.active = true; Chapter._snap = true; Chapter.cover = 0; const title = [], lobby = [];
      for (let i = 0; i < n1; i++) { t += 0.05; Chapter.update(t); title.push(Chapter.cover); } TitleIntro.active = false;
      for (let i = 0; i < n2; i++) { t += 0.05; Chapter.update(t); lobby.push(Chapter.cover); } return { title, lobby, shown: Chapter.shell.visible }; };
    const frozen = open(5, 40); begun = false; const fresh = open(5, 40); begun = true; healed = true; const whole = open(5, 40);
    return JSON.stringify({ frozen, fresh, whole }); })()`));
  assert.ok(r.frozen.title.every((c) => c === 1), 'the title shows the frozen world: ' + r.frozen.title);
  assert.ok(r.frozen.lobby.every((c) => c === 1) && r.frozen.shown, 'and the lobby does not ice it over again: ' + r.frozen.lobby.slice(0, 6));
  assert.ok(r.fresh.title.concat(r.fresh.lobby).every((c) => c === 0) && !r.fresh.shown, 'before the story begins there is no ice (FreezeCine brings it, once)');
  assert.ok(r.whole.title.concat(r.whole.lobby).every((c) => c === 0), 'a healed world has none');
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
      buildDistantHorizonPanorama(){}, CloudField:{build(){}}, document:{getElementById:()=>banner},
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
      getEffectiveBossSpec:()=>({}),buildDistantHorizonPanorama(){}, CloudField:{build(){}},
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

test('a takedown clip is opened while the drive plays and starts from there', async () => {
  const d=endingFlowFixture();
  d.run(`
    var urls=[], revoked=[], waits=[];
    globalThis.URL={createObjectURL:()=>{urls.push('blob:'+urls.length);return urls[urls.length-1];}, revokeObjectURL:u=>revoked.push(u)};
    EndingTour.play(resumeEnding);
    var el=EndingTour._el(), video=el.querySelector('video'); video.loads=0; video.plays=0;
    video.load=()=>{video.loads++;}; video.play=()=>{video.plays++;return Promise.resolve();}; video.pause=silent; video.removeAttribute=()=>{video.src='';};
    camera={fov:0,updateProjectionMatrix:silent,position:{set:silent},lookAt:silent};
    EndingTour.active=true; EndingTour.i=0; EndingTour.path=null; EndingTour.t=0; EndingTour.clip={blob:{}};
    EndingTour._cueClip(el); EndingTour.phase='shot';
  `);
  assert.equal(d.run('video.src'),'blob:0'); assert.equal(d.run('video.loads'),1); assert.equal(d.run('video.plays'),0);
  assert.match(d.run('EndingTour._go.toString()'),/_cueClip/,'opened as the drive starts');
  d.run('for(let k=0;k<6&&EndingTour.phase==="shot";k++)EndingTour.update(EndingTour.SHOT/4)');
  assert.equal(d.run('video.plays'),1);
  assert.equal(d.run('urls.length'),1,'the same opened video, not a second copy');
  assert.ok(d.run('EndingTour.CLIP_START_MS')>=5000,'a slow phone gets time to start it');
  d.run('video.onplaying()');
  assert.equal(d.run('EndingTour.phase'),'clip');
  d.run('EndingTour.finish()');
  assert.deepEqual([...d.run('revoked')],['blob:0']);
});

test('skipping during the drive releases the clip that was opened early', () => {
  const d=endingFlowFixture();
  d.run(`
    var revoked=[]; globalThis.URL={createObjectURL:()=>'blob:cue', revokeObjectURL:u=>revoked.push(u)};
    EndingTour.play(resumeEnding);
    var el=EndingTour._el(), video=el.querySelector('video'); video.load=silent; video.removeAttribute=()=>{video.src='';};
    EndingTour.clip={blob:{}}; EndingTour._cueClip(el); EndingTour.phase='shot'; EndingTour.finish();
  `);
  assert.deepEqual([...d.run('revoked')],['blob:cue']);
  assert.equal(d.run('video.src'),'');
});
