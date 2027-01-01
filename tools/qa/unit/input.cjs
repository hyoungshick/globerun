// node --test tools/qa/unit/input.cjs
// input tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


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
for (const bonus of ['escape','grandprix']) test(bonus+' terminal hurdle cannot start a mystery box roulette',()=>{
  const d=collisionFrame('hurdle',true,1000,bonus==='escape'
    ?'BonusRunner.active=BonusEscape;'
    :'BonusRunner.active=GrandPrix; GrandPrix.ceremonyDone=false; GrandPrix.ceremony=silent;');
  assert.equal(d.app.mode,'timeUp');
  assert.equal(d.app.boxSpins||0,0);
  assert.ok(!d.app.collisionTail);
});

for (const mode of ['stageClear','diving','timeUp','respawning','gpPodium','duelStandoff','endingTour','endingRecap']) {
  test('Android Back never opens a live driving menu during ' + mode, () => {
    const {app,back,get} = setup();
    app.mode = mode;
    back();
    assert.ok(get('optionsModal').classList.contains('hidden'));
  });
}

test('difficulty arrow keys do not steer or prime a side dash', () => {
  const d = setup();
  d.run('GameMode.ask(() => {})');
  d.window.fire('keydown',{code:'ArrowLeft',key:'ArrowLeft'});
  assert.equal(d.app.keys.left,false);
  assert.equal(d.run('DrivingInput.held.size'),0);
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

test('the pause menu start-over re-arms the guide', () => {
  const s = section("ng.addEventListener('click'", "{ const qb = document.getElementById('optQuitBtn')");
  assert.match(s, /resetProgressForNewGame\(\);\s*\/\/[^\n]*\n\s*if \(typeof FirstGuide !== 'undefined'\) FirstGuide\.again\(\);/);
});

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
    assert.equal(d.app.mode,'timeUp');
    assert.equal(d.run('postSteps'),0);
  });
}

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

// GATE matrix: each admission condition stops exactly the entries it should.
test('each admission condition stops exactly the entries that need it', () => {
  const entries = ['frame','interact','press','callback','write'];
  const cases = [
    // condition off                       frame interact press callback write
    ['none',        '',                    [true,true,true,true,true]],
    ['paused',      'app.paused = true',   [true,true,false,true,true]],
    ['mission card', 'ChaseBrief.open = true', [true,true,false,true,true]],
    ['graphics',    'GfxTrouble.lost = true', [false,false,false,true,true]],
    ['fatal recovery', 'FrameGuard.stuck = true', [false,false,false,false,true]],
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

// The Titan's joints without its sculpt: what TitanRig writes for the shader can be read back.
const RIG = `attackBoss._legRig = { mesh: { matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1] } }, lift: 2, cyc: 0, go: 0, sway: 0, amp: 0, ph: 0,
      pose: { curl: 0, arm: 0, pitch: 0 }, U: { uLeg: { value: { x: 0, y: 0, z: 0, w: 0, set(x, y, z, w) { Object.assign(this, { x, y, z, w }); } } }, uBody: { value: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } } } } };
    TitanRig._scale = () => 1;`;

test('the escape Titan runs on two legs in turn, with both feet off the ground between the steps', () => {
  const d = escapeFixture();
  const out = JSON.parse(d.run(`(() => { ${RIG}
    const u = attackBoss._legRig.U.uLeg.value, steps = [], hips = [], ys = []; let both = 0;
    for (let i = 0; i < 180; i++) {
      attackBoss.mesh.position.y = 0;
      const s = TitanRig.run(attackBoss, 1 / 60, 40, true);
      if (s) steps.push(s);
      if (i > 40) { hips.push([u.x, u.y]); ys.push(attackBoss.mesh.position.y); if (Math.sign(u.x) === Math.sign(u.y)) both++; }
    }
    return JSON.stringify({ steps, span: Math.max(...hips.map((h) => h[0])) - Math.min(...hips.map((h) => h[0])), both: both / hips.length, up: Math.max(...ys), low: Math.min(...ys) });
  })()`));
  assert.ok(out.steps.length >= 5 && out.steps.length <= 11, 'heavy strides, two or three a second: ' + out.steps.length + ' in 3 s');
  assert.ok(out.steps.every((s, i) => !i || s === -out.steps[i - 1]), 'left, right, left: ' + out.steps);
  assert.ok(out.span > 1.2, 'the thighs swing wide (' + out.span.toFixed(2) + ' rad)');
  assert.ok(out.both < 0.5, 'one leg goes forward while the other goes back');
  assert.ok(out.up > 0.4, 'it flies between two steps (' + out.up.toFixed(2) + ')');
  assert.ok(out.low < 0 && out.low > -0.8, 'and gives at the knee under its weight (' + out.low.toFixed(2) + ')');
});

test('the escape Titan plants both feet and coils before it springs, tucks in the air and lands on bent knees', () => {
  const d = escapeFixture();
  const out = JSON.parse(d.run(`(() => { ${RIG}
    const E = BonusEscape, u = attackBoss._legRig.U.uLeg.value, log = [];
    attackBoss.x = 0; attackBoss.z = -20; attackBoss.yaw = 0; E.stun = 0; E.spd = 30; app.timeLeft = 30; app.speed = 20;
    E.chargeCd = 99; E.leapCd = 0; E._landingSpot = () => ({ x: 0, z: 40 }); E._aim = () => {}; E._hit = () => {};
    for (let i = 0; i < 190; i++) {
      E.update(1 / 60, true); app.pz += 20 / 60; app.hearts = 9;
      if (E.leap || E.landT > 0) log.push({ p: E.leap ? E.leap.phase : 'land', k: E.leap ? E.leap.k || 0 : 0, spd: E.spd, kneeL: u.z, kneeR: u.w, hip: u.x, y: E.leap && E.leap.y || 0 });
      if (E.leap) E.leapCd = 99;
    }
    const last = (p) => log.filter((l) => l.p === p);
    const c = last('crouch').pop(), air = last('air'), at = (k) => air.find((l) => l.k >= k), land = last('land')[0];
    return JSON.stringify({ c, spring: at(0.12), hang: at(0.5), down: at(0.95), land, y1: at(0.17).y, high: Math.max(...air.map((l) => l.y)) });
  })()`));
  assert.ok(out.c.kneeL > 1.5 && Math.abs(out.c.kneeL - out.c.kneeR) < 0.05, 'both knees bend deep, together (' + out.c.kneeL.toFixed(2) + ', ' + out.c.kneeR.toFixed(2) + ')');
  assert.ok(out.c.spd < 1, 'it stands on both feet as it coils (' + out.c.spd.toFixed(1) + ' m/s)');
  assert.ok(out.spring.kneeL < 0.5, 'the legs stretch as it springs (' + out.spring.kneeL.toFixed(2) + ')');
  assert.ok(out.hang.kneeL > 1.6 && out.down.kneeL < 0.6, 'tucked in the air, down again for the landing');
  assert.ok(out.y1 > out.high * 0.5, 'it bursts up: past half its height in the first sixth of the jump');
  assert.ok(out.land.kneeL > 1.4, 'the knees take the landing (' + out.land.kneeL.toFixed(2) + ')');
});

test('the escape Titan, left facing the wrong way after you pass it, wheels round and never walks off the other way', () => {
  const d = escapeFixture();
  const out = JSON.parse(d.run(`(() => {
    // It landed in your way and you drove past: it faces back down the road, 12 m behind you,
    // still striding fast. You drive on at 20 m/s.
    attackBoss.x = 0; attackBoss.z = -12; attackBoss.yaw = Math.PI; BonusEscape.stun = 0; BonusEscape.spd = 40;
    BonusEscape.leapCd = BonusEscape.chargeCd = 99; app.timeLeft = 20; app.speed = 20;
    let back = 0, side = 0, far = 0;
    for (let i = 0; i < 100; i++) {
      app.pz += 20 * 0.02;
      BonusEscape.update(0.02, true);
      back = Math.max(back, -12 - attackBoss.z); side = Math.max(side, Math.abs(attackBoss.x));
      far = Math.max(far, Math.hypot(app.px - attackBoss.x, app.pz - attackBoss.z));
    }
    return JSON.stringify({ back, side, far });
  })()`));
  assert.ok(out.back <= 1, 'it does not stride on down the road away from you (went ' + out.back.toFixed(1) + ' m back)');
  assert.ok(out.side <= 10, 'it does not swing off in a wide circle (' + out.side.toFixed(1) + ' m aside)');
  assert.ok(out.far <= 26, 'it stays in the chase (furthest ' + out.far.toFixed(1) + ' m)');
});

test('the escape leap lands where you were going: under the circle it hits, out from under it you are clear', () => {
  const stay = leapTo(escapeFixture(), false);
  assert.equal(stay.landed, true);
  assert.equal(stay.hits, 1, 'holding your line, the Titan comes down on you');
  assert.equal(stay.by, '{"leap":1}');
  const dodge = leapTo(escapeFixture(), true);
  assert.equal(dodge.hits, 0, 'steering out after the circle locks gets you clear');
});

test('an escape hit costs a share of the ride\'s own hearts and does not end the run', () => {
  for (const [mount, hearts, n] of [['car', 4, 4], ['hippo', 5, 4], ['bike', 2, 3]]) {
    const d = escapeFixture(mount);
    const out = d.run(`(() => { BonusEscape._hit(1, 'body'); return { hearts: app.hearts, mode: app.mode, hits: BonusRunner.hits }; })()`);
    assert.equal(out.hearts, hearts - Math.round(hearts / n * 4) / 4, mount + ': one hit of ' + n + ', in quarter hearts');
    assert.equal(out.mode, 'driving', mount + ': a hit is not the end');
    assert.equal(out.hits, 1);
    // the ride stands until its last hit
    const left = d.run(`(() => { onHeartsZeroFinishRun = () => {}; const seen = [app.hearts]; for (let i = 1; i < ${n}; i++) { app.mode = 'driving'; app.invulnTimer = 0; BonusEscape._hit(1, 'body'); seen.push(app.hearts); } return seen; })()`);
    assert.ok(left.slice(0, -1).every((h) => h > 0) && left[n - 1] === 0, mount + ': ' + [...left]);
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
  const gp = fs.readFileSync(path.resolve(QA, '../../src/05o_grand_prix.js'), 'utf8');
  const build = gp.slice(gp.indexOf('this.lights = [];'), gp.indexOf('g.add(gantry);'));
  const n = Number((build.match(/for \(let i = 0; i < (\d+); i\+\+\)/) || [])[1]);
  assert.equal(n, 3, 'three lamps for 3, 2, 1');
  const expr = (gp.match(/const lit = (BonusRunner\.phase === 'count' \? [^;]+);/) || [])[1];
  assert.ok(expr, 'lit expression');
  const f = new Function('BonusRunner', 'return ' + expr.replace(/this\.lights\.length/g, String(n)));
  assert.deepEqual([-1, 0, 1, 2].map((s) => f({ phase: 'count', countStep: s })), [0, 1, 2, 3], 'beat 3 lights one, beat 1 lights all three');
  assert.equal(f({ phase: 'intro', countStep: 2 }), 0);
});

test('toggling language in an open options modal immediately updates New Game and Quit labels', () => {
  const d = setup();
  d.run('document.documentElement = document.documentElement || {}; app.mode = "globe"; app.lang = "ko"; openOptionsModal();');
  assert.equal(d.get('optNewGameBtn').textContent, '🔄 처음부터 다시');
  assert.equal(d.get('optQuitBtn').textContent, '🚪 게임 종료');
  d.run('setLanguage("en")');
  assert.equal(d.get('optNewGameBtn').textContent, '🔄 NEW GAME');
  assert.equal(d.get('optQuitBtn').textContent, '🚪 QUIT GAME');
  d.run('setLanguage("ko")');
  assert.equal(d.get('optNewGameBtn').textContent, '🔄 처음부터 다시');
  assert.equal(d.get('optQuitBtn').textContent, '🚪 게임 종료');
});
