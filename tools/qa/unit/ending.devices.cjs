// node --test tools/qa/unit/ending.devices.cjs
// ending tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, pendingTourPlus, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, tourPlusOfferDevice, saveStoreDevice } = require('../lib/save_fixture.cjs');


test('an old sign-in completion cannot release a newer session’s pending sign-in', async () => {
  const {c,auth,calls} = authFixture(); const finish=[];
  auth.signInWithPopup = () => { calls.popup++; return new Promise(resolve => finish.push(resolve)); };
  const old = c.signIn(); await c._onUser(null);
  const current = c.signIn(); finish[0](); await old;
  const duplicate = c.signIn();
  assert.equal(calls.popup,2);
  finish[1](); await Promise.all([current,duplicate]);
});

for (const change of ['settings', 'sync', 'final']) {
  test('a lower win in another tab counts toward the ending after ' + change, () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    b.mode.set('hard'); b.mode.noteWin();
    a.mode.set('easy'); a.mode.noteWin();
    if (change === 'settings') b.mode.set('normal');
    if (change === 'sync') b.cloud._merge({mode:{picked:true, id:'hard', tourMin:'hard'}});
    b.mode.noteWin();
    assert.equal(b.mode.state.id, change === 'settings' ? 'normal' : 'hard');
    assert.equal(b.mode.state.tourMin, 'easy');
    assert.equal(b.mode.onTourCleared(), 'easy');
    const fresh = device({}, local);
    assert.equal(fresh.mode.lastClear, 'easy');
    assert.equal(fresh.mode.state.cleared.hard, 0);
  });
}

for (const existing of [false, true]) {
  test((existing ? 'later' : 'first') + ' difficulty upload keeps another tab’s ending without changing live mode', async () => {
    const store = {}, local = new Map(), a = device(store, local), b = device(store, local);
    b.mode.set('hard');
    if (existing) await b.login();
    a.mode.set('normal'); a.mode.onTourCleared();
    if (existing) { b.win('seoul', 2); assert.ok(await b.cloud.flush()); }
    else await b.login();
    assert.equal(store.data.mode.cleared.normal, 1);
    assert.equal(store.data.mode.lastClear, 'normal');
    assert.equal(store.data.mode.tourMin, 'normal');
    assert.equal(b.mode.state.id, 'hard');
    assert.equal(b.mode.state.cleared.normal, 0);
    assert.equal(b.mode.state.tourMin, null);
  });
}

test('a newer cloud ending replaces the previous local difficulty', async () => {
  const store = {}, a = device(store), b = device(store);
  b.mode.set('easy'); b.mode.onTourCleared();
  a.startNewTourPlus(); a.mode.set('hard'); a.mode.onTourCleared();
  a.special.state.finalBeaten = true; await a.login(); await b.login();
  assert.equal(b.mode.lastClear, 'hard');
  assert.equal(store.data.mode.lastClear, 'hard');
  assert.equal(b.mode.state.cleared.easy, 1);
});

test('Ring Rush credits a crossing between frames at the same reach as a slow pass', () => {
  const smooth = ringPass([[3.5,-1.5], [3.5,-0.5], [3.5,0.5], [3.5,1.5]], 1 / 60);
  assert.deepEqual(smooth, [1, 3]);
  assert.deepEqual(ringPass([[3.5,-1.5], [3.5,1.5]]), smooth);
  assert.deepEqual(ringPass([[3.5,1.5], [3.5,-1.5], [3.5,1.5]]), smooth);
});

test('Ring Rush credits a close pass when the first departing frame is out of reach', () => {
  assert.deepEqual(ringPass([[-2,3.5], [-0.5,3.5], [2,3.5]]), [1, 3]);
});

test('a cloud escape win releases the pending Titan destination', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 11; i++) d.win('city-' + i, 1);
  d.run('app.activeCity = pendingSpecialCity()');
  assert.equal(d.app.activeCity.id, 'escape-city');
  d.cloud._merge({special: {done: {'escape-city': true}}});
  assert.equal(await startSelectedCity(d), 'city-11');
});

for (const via of ['local', 'cloud']) {
  test('a pending automatic flight revalidates the mandatory stage after ' + via + ' sync', () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(b, 10, ['RING_CITY','GP_CITY']);
    b.run('app.mode="stageClear"; app.lastRunWon=true; AutoAdvance.target=GLOBE_CITIES[10]');
    if (via === 'local') saveConquests(a, 11, ['RING_CITY','GP_CITY']);
    else b.cloud._merge({cleared:{'city-10':true}});
    b.run('AutoAdvance.go()');
    assert.equal(b.app.launched, 'escape-city');
  });
}

// Manual exits must retire the flight's run just like a cloud-tour reset.
for (const target of ['globe', 'retry']) {
  for (const late of ['resolve', 'reject']) {
    test('flight '+target+' releases pending destination before late '+late, async () => {
      const d=transitionDevice(); d.run('fly()');
      const oldResolve=d.app.ready, oldReject=d.app.fail;
      const oldBuild=d.run('StageTransit.buildPromise');
      const abort=d.run("StageTransit.requestAbort('"+target+"')");
      await new Promise(r=>setImmediate(r));
      assert.equal(d.run('StageTransit.active'),false,'flight must not wait for network');
      assert.equal(d.app.builds,target==='retry'?2:1);
      const next=target==='globe'?d.run('launchDiveIntoCity()'):abort;
      const newResolve=d.app.ready;
      assert.notEqual(newResolve,oldResolve);
      if(late==='resolve') oldResolve(); else oldReject(Error('old network failed'));
      await oldBuild;
      await new Promise(r=>setImmediate(r));
      assert.equal(d.app.cityLoading,true,'old completion must not unlock new build');
      assert.equal(d.run('StageTransit.built'),false);
      assert.equal(d.app.lines,0);
      newResolve(); await next; await abort;
      assert.equal(d.app.mode,'diving');
      assert.equal(d.app.builds,2);
      assert.equal(d.app.lines,1);
    });
  }
}

test('a pending reset in an old tab cannot erase a newer local tour', () => {
  const d = pendingReset();
  d.run(`
    localStorage.setItem('globerun_newgame_at', '300');
    localStorage.setItem('globerun_stars_v1', '{"seoul":2}');
    accept();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_newgame_at')"), '300');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"seoul":2}');
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('a newer tour in another tab invalidates a pending NEW TOUR+ confirmation', () => {
  const d = pendingTourPlus();
  d.run(`
    localStorage.setItem('globerun_newgame_at', '300');
    localStorage.setItem('globerun_stars_v1', '{"seoul":2}');
    accept();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_newgame_at')"), '300');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"seoul":2}');
  assert.equal(d.run("localStorage.getItem('globerun_tourplus')"), undefined);
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('NEW TOUR+ in the options is offered only on the globe once the ending was seen', () => {
  const owner = section(boot, 'function canStartNewTourPlus()', 'function startNewTourPlus()');
  const open = section(boot, 'function openOptionsModal()', '// Yes/no card');
  const sync = section(boot, 'function syncWorldTourProgressUI()', '// Best times are kept');
  const action = section(boot, "const tp = document.getElementById('optTourPlusBtn');", "{ const qb = document.getElementById('optQuitBtn'); if (qb) qb.addEventListener");
  assert.match(owner, /app\.mode === 'globe' && !CloudSave\.staleTab\(\)/);
  assert.match(owner, /SpecialStages\.snapshot\(\)\.endingSeen === true/);
  assert.match(owner, /classList\.toggle\('hidden', !canStartNewTourPlus\(\)\)/);
  assert.match(open, /syncNewTourPlusOption\(\)/);
  assert.match(sync, /syncNewTourPlusOption\(\)/);
  assert.match(action, /if \(!canStartNewTourPlus\(\)\) return/);
  assert.match(action, /if \(requestedTour !== currentTourId\(\) \|\| !canStartNewTourPlus\(\)\) return/);
});

test('leaving the ending card removes the overlay and cancels its automatic reload', () => {
  const d = endingDevice();
  d.run('openGrandEndingCreditsModal(); showEndingThanks()');
  assert.ok(d.run('Array.from(pending.values()).includes(9500)'));
  d.run("handlers.keydown({code:'Escape'})");
  assert.equal(d.app.mode, 'globe');
  assert.equal(d.run("!!nodes.endingThanks?.classList.contains('on')"), false);
  assert.equal(d.run('Array.from(pending.values()).includes(9500)'), false);
});

test('ending recap cannot mark the next tour as already watched', () => {
  const d = endingDevice();
  d.run('playFullEnding(); app.finishTour(); CloudSave._merge({newGameAt:123}); app.finishRecap()');
  assert.equal(d.app.mode, 'globe');
  assert.ok(!d.special.state.endingSeen);
});

// The ending has one owner (Ending). A newer tour, or any run boundary, at any point of the ending
// ends the whole of it: no old continuation, credits, thank-you card or automatic reload survives,
// and nothing of the old ending can act on the new tour.
for (const at of ['thaw', 'tour', 'recap', 'credits', 'thanks']) {
  for (const by of ['newer tour', 'run boundary']) {
    test(`a ${by} during the ending ${at} ends the whole ending`, () => {
      const d = endingDevice();
      if (at === 'thaw') d.run('app.holdThaw = true');
      d.run("nodes.grandEndingCreditsModal.classList.add('hidden'); playFullEnding()");   // hidden until the credits, as on the page
      if (at === 'thaw') assert.equal(d.app.finishTour, undefined, 'the trip is revisited only after the thaw');
      if (at !== 'tour' && at !== 'thaw') d.run('app.finishTour()');
      if (at === 'credits' || at === 'thanks') d.run('app.finishRecap()');
      if (at === 'thanks') d.run('showEndingThanks()');
      assert.equal(d.run('Ending.current()'), true);
      // (this harness's returnToEarthGlobe is a stub; the real one starts with TourScope.newRun)
      d.run(by === 'newer tour' ? 'CloudSave._merge({newGameAt:123}); abandonStaleRun()' : 'TourScope.newRun(); returnToEarthGlobe()');
      assert.equal(d.app.mode, 'globe');
      assert.equal(d.run('Ending.active'), false);
      // Old continuations and the card do nothing any more.
      d.run('const thaw = app.finishThaw, tour = app.finishTour, recap = app.finishRecap; app.finishThaw = app.finishTour = app.finishRecap = null; thaw && thaw(); tour && tour(); recap && recap(); showEndingThanks()');
      assert.equal(d.app.mode, 'globe');
      assert.ok(d.run("nodes.grandEndingCreditsModal.classList.contains('hidden')"));
      assert.equal(d.run('Array.from(pending.values()).includes(9500)'), false);
      assert.equal(d.run('!!nodes.endingThanks'), false);
      if (at === 'thaw' || at === 'tour' || at === 'recap') assert.ok(!d.special.state.endingSeen);
      if (at === 'thaw') assert.equal(d.app.finishTour, null, 'a stale thaw does not start the tour');
    });
  }
}

// Structure: one session owns the ending, and nothing else decides whether an ending is current.
test('the ending has one owner', () => {
  assert.doesNotMatch(fs.readdirSync(path.resolve(QA, '../../src')).filter(f => f.endsWith('.js')).map(f => src(f.slice(0, -3))).join('\n'), /endingTourId/);
  const stale = section(boot, 'function abandonStaleRun()', 'function returnFromOldTour()');
  assert.match(stale, /Ending\.stale\(\)\) \{ Ending\.abandon\(\); return true; \}/);
  assert.doesNotMatch(stale, /'ending(Story|Tour|Recap|Credits)'/, 'abandonStaleRun has no per-phase ending branches');
  const full = section(boot, 'function playFullEnding()', 'function openGrandEndingCreditsModal()');
  assert.match(full, /const step = Ending\.begin\(\);/);
  for (const phase of ['openGrandEndingCreditsModal()', 'ThawCine.play(', 'EndingTour.play(', 'JourneyRecap.play(']) {
    const i = full.indexOf(phase);
    assert.ok(i > 0 && /step\(\(\) => [^\n]*$/.test(full.slice(full.lastIndexOf('\n', full.lastIndexOf('step(', i)), i).split('\n').pop() + '') || full.slice(full.lastIndexOf('step(', i) - 40, i).includes('step('), `${phase} is entered through the session's step`);
  }
  const credits = section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {');
  assert.doesNotMatch(credits, /currentTourId\(\)/, 'the credits ask Ending.current(), not the tour id');
  // Ending timers are the ending's run: its own return to the title included, the ending schedules no page work.
  assert.equal((credits.match(/, 'page'\)/g) || []).length, 0);
  assert.match(section(boot, 'const RUN_RELEASES = [', '];'), /\['Ending', /);
});

for (const handler of ['onTimeUpFinishRun', 'onHeartsZeroFinishRun']) {
  test(handler + ' cannot charge a new cloud tour for an old loss', () => {
    const d = pendingLoss(handler);
    d.cloud._merge({newGameAt: 123, journey: {losses: {'city-0': 2}}});
    // The animation frame can run before the deferred abandonStaleRun callback.
    d.run('TimeUpFX.done()');
    assert.equal(d.run("Journey.load().losses['city-0']"), 2);
    assert.equal(d.app.retries, 0);
    assert.equal(d.app.posters, 0);
    assert.equal(d.app.mode, 'globe');
  });

  test(handler + ' still counts a loss after a same-tour sync', () => {
    const d = pendingLoss(handler);
    d.cloud._merge({newGameAt: d.app.runTour});
    d.run('TimeUpFX.done()');
    assert.equal(d.run("Journey.load().losses['city-0']"), 1);
    assert.equal(d.app.retries, 1);
    assert.equal(d.app.posters, 1);
    assert.equal(d.app.mode, 'stageClear');
  });
}

test('same-tour credits record the ending and Android Back leaves no reload timer', () => {
  const d = endingDevice();
  d.run('playFullEnding(); app.finishTour(); app.finishRecap()');
  assert.equal(d.app.mode, 'endingCredits'); assert.equal(d.special.state.endingSeen, true);
  d.run('(nodes.creditsRollContainer.onanimationend || nodes.creditsRollContainer.animationend)(); handlers.backButton()');
  assert.equal(d.app.mode, 'globe');
  assert.equal(d.run('Array.from(pending.values()).includes(45000)'), false);
});

test('a skip during a pending city save is not lost when that write completes', async () => {
  const store = {}, a = device(store);
  await a.login();
  a.win('seoul', 2);
  store.beforeCommit = () => {
    delete store.beforeCommit;
    skipTraining(a);
  };
  assert.equal(await a.cloud.flush(), true);
  assert.deepEqual(store.data.stars, {seoul: 2});
  assert.equal(store.data.training, true);
});

test('signing in from a second tab preserves the local final win and watched ending', async () => {
  const local = new Map(), store = {data:{special:{finalBeaten:true, endingSeen:false}}};
  const a = device(store, local), b = device(store, local);
  for (let i = 0; i < 15; i++) b.win('city-' + i, 2);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = true; SpecialStages.save()');
  await b.login();
  const fresh = device({}, local);
  for (const sp of [fresh.special.state, store.data.special]) {
    assert.equal(sp.finalBeaten, true);
    assert.equal(sp.endingSeen, true);
  }
});

test('first upload from another tab includes the pending ending without marking it watched', async () => {
  const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
  for (let i = 0; i < 15; i++) b.win('city-' + i, 2);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = false; SpecialStages.save()');
  assert.equal(b.cloud._payload().special.finalBeaten, true);
  assert.equal(b.special.state.finalBeaten, false, 'taking a transaction snapshot must not change the game');
  await b.login();
  assert.equal(store.data.special.finalBeaten, true);
  assert.equal(store.data.special.endingSeen, false);
});

test('adopting a new cloud tour does not import the previous tour’s bonus perks or ending', () => {
  const local = new Map(), a = device({}, local);
  a.run('SpecialStages.state.finalBeaten = true; SpecialStages.state.endingSeen = true; SpecialStages.grant("hearts", 1)');
  a.cloud._merge({newGameAt:123, special:{perks:{power:0.2}}});
  const fresh = device({}, local);
  assert.equal(fresh.special.state.finalBeaten, false);
  assert.equal(fresh.special.state.endingSeen, undefined);
  assert.deepEqual({...fresh.special.perks()}, {hearts:0, power:0.2});
});

for (const reset of [false, true]) {
  test('final replay can only start the ending of its own tour, reset = ' + reset, () => {
    const d = endingDevice();
    d.run(`
      WinClips.stop = Trophies.checkState = () => {};
      app.runTour = currentTourId();
      app.mode = 'finalTakedownCam';
      app.activeCity = FINAL_CITY;
      app.finalJustWon = true;
      ${section(boot, 'function finishHighlightReplayToPoster()', 'function onBossBustedVictory()')}
    `);
    d.cloud._merge({newGameAt:reset ? 123 : 0});
    d.run('finishHighlightReplayToPoster()');
    if (reset) {
      assert.equal(d.app.mode, 'globe');
      assert.equal(d.app.finishTour, undefined);
      assert.ok(!d.special.state.endingSeen);
    } else {
      d.run('app.finishTour(); app.finishRecap()');
      assert.equal(d.app.mode, 'endingCredits');
      assert.equal(d.special.state.endingSeen, true);
    }
  });
}

// Check the same-tour log rather than just city/stars: it feeds the ending recap.
for (const op of ['win', 'loss', 'quiet save', 'cloud merge']) {
  test('a stale journey cache keeps another tab’s conquests and recap statistics after ' + op, () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.run('app.timeLeft = 8; Journey.won(GLOBE_CITIES[2], false); Journey.lost("city-2")');
    b.run('Journey.load()');
    a.run('app.timeLeft = 2; Journey.won(GLOBE_CITIES[1], false); Journey.lost("city-2"); Journey.ram(); Journey.save(true)');
    if (op === 'win') b.run('app.timeLeft = 5; Journey.won(GLOBE_CITIES[0], false)');
    if (op === 'loss') b.run('Journey.lost("city-2")');
    if (op === 'quiet save') b.run('Journey.ram(); Journey.save(true)');
    if (op === 'cloud merge') b.cloud._merge({journey:{order:['city-3'], mounts:{bike:1}, losses:{'city-3':2}, clutch:{id:'city-3',left:3}}});
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.deepEqual([...s.order], ['city-2', 'city-1', ...(op === 'win' ? ['city-0'] : op === 'cloud merge' ? ['city-3'] : [])]);
    assert.equal(s.mounts.car, op === 'win' ? 3 : 2);
    assert.equal(s.losses['city-2'], op === 'loss' ? 3 : 2);
    assert.equal(s.clutch.id, 'city-1');
    assert.equal(s.clutch.left, 2);
    assert.ok(s.rams >= 1);
    if (op === 'cloud merge') { assert.equal(s.mounts.bike, 1); assert.equal(s.losses['city-3'], 2); }
  });
}

test('a replay keeps the most recent mount for the ending after a cached tab saves', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.run('Journey.won(GLOBE_CITIES[0], false)');
  b.run('Journey.load()');
  a.run('app.mountId = "bike"; Journey.won(GLOBE_CITIES[0], true)');
  b.run('Journey.lost("city-1")');
  assert.equal(device({}, local).run('Journey.load().rides["city-0"]'), 'bike');
  b.run('app.mountId = "hippo"; Journey.won(GLOBE_CITIES[0], true)');
  assert.equal(device({}, local).run('Journey.load().rides["city-0"]'), 'hippo');
});

for (const reset of ['local','remote']) {
  test('journey merges only the current tour and discards the old recap on ' + reset + ' reset', () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.run('Journey.won(GLOBE_CITIES[2], false); Journey.lost("city-1"); Journey.ram()');
    b.run('Journey.load()');
    if (reset === 'remote') b.cloud._merge({newGameAt:123, journey:{order:['city-3'], mounts:{bike:1}}});
    else b.run('resetProgressForNewGame()');
    a.run('Journey.won(GLOBE_CITIES[0], false); Journey.save(true)');
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.deepEqual([...s.order], reset === 'remote' ? ['city-3'] : []);
    assert.equal(s.mounts.car, undefined);
    assert.equal(s.losses['city-1'], undefined);
    assert.equal(s.rams, 0);
  });
}

test('a cloud write persists pending journey activity exactly once even on transaction retry', async () => {
  const store = {}, local = new Map(), a = device(store,local), b = device(store,local);
  await a.login();
  a.run('Journey.tick(1); Journey.ram()');
  // Force a retry by replacing the Firestore snapshot after the transaction callback.
  store.beforeCommit = async () => { store.beforeCommit = null; store.data = {...store.data}; };
  a.cloud.markDirty(); assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 1);
  assert.equal(store.data.journey.sec, 1);
  assert.equal(b.run('Journey.load().rams'), 1, 'upload activity is already persisted locally');
  b.run('Journey.ram(); Journey.save(true)');
  a.run('Journey.save(true)');
  assert.equal(a.run('Journey.load().rams'), 2);
  a.cloud.markDirty(); assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
});

test('explicit flush during a pending transaction uploads newly buffered journey exactly once', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  let release, reached;
  const gate = new Promise(resolve => { release = resolve; });
  const ready = new Promise(resolve => { reached = resolve; });
  store.beforeCommit = async () => { store.beforeCommit = null; reached(); await gate; };
  a.win('seoul', 3);
  const first = a.cloud.flush();
  await ready; driveJourney(a, 2);
  const second = a.cloud.flush();
  release();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(store.data.journey.rams, 2);
  assert.equal(store.data.journey.sec, 2);
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
});

// Scope termination must settle pending waits, not merely reject whenever
// a slow network request or timer eventually returns. The obsolete flow
// must release its loading lock so the current tour can start another city.
for (const [scope, boundary, cancels] of [
  ['run','newRun',true], ['run','newTour',true],
  ['tour','newRun',false], ['tour','newTour',true],
  ['page','newRun',false], ['page','newTour',false]
]) {
  for (const wait of ['promise','timer']) {
    test('pending task '+wait+' releases at '+scope+' / '+boundary, async () => {
      const d=device({});
      d.run(`
        const queue = new Map(); let next=0;
        setTimeout=(fn,ms)=>{const id=++next; queue.set(id,fn); return id;};
        clearTimeout=id=>queue.delete(id);
        app.outcome='pending';
        const task=TourScope.task('${scope}');
        const source=new Promise((res,rej)=>{app.resolve=res; app.reject=rej;});
        const awaited='${wait}'==='timer'?task.wait(700):task.until(source);
        const result=awaited.then(v=>{app.outcome='ok';},e=>{app.outcome=TourScope.ended(e)?'ended':'error';});
        TourScope.${boundary}();
      `);
      await new Promise(r=>setImmediate(r));
      assert.equal(d.app.outcome,cancels?'ended':'pending');
      if(wait==='timer') assert.equal(d.run('queue.size'),cancels?0:1);
      // Late completion cannot revive the stale continuation. The surviving
      // task still completes normally, including a tour task at a run boundary.
      if(wait==='promise') d.app.resolve(1);
      else d.run('for(const [id,fn] of queue){queue.delete(id);fn();}');
      await d.run('result');
      assert.equal(d.app.outcome,cancels?'ended':'ok');
    });
  }
}
for (const kind of ['start','training','retry','drive']) {
  test('cloud new tour unlocks a pending '+kind+' city build before its old network reply', async () => {
    const d=transitionDevice();
    d.run("app.clearedRegions['city-0']=true");
    if(kind==='retry') d.app.mode='stageClear';
    const load=d.run(kind==='training'?'TrainingRun.start()':kind==='drive'?'startCityDrive()':'launchDiveIntoCity()');
    const oldResolve=d.app.ready;
    d.cloud._merge({newGameAt:123, records:{'city-0':28}, stars:{'city-1':2}});
    await new Promise(r=>setImmediate(r));
    assert.equal(d.app.cityLoading,false);
    assert.equal(d.app.mode,'globe');
    assert.equal(d.run('nodes.launchOpenWorldBtn.disabled'),false);
    assert.equal(d.app.lines,0);
    assert.equal(d.app.records['city-0'],28);
    assert.equal(d.app.cityStars['city-1'],2);
    const next=d.run('launchDiveIntoCity()');
    const newResolve=d.app.ready;
    assert.notEqual(newResolve,oldResolve);
    oldResolve();
    await load;
    assert.equal(d.app.cityLoading,true);
    assert.equal(d.app.lines,0);
    newResolve(); await next;
    assert.equal(d.app.mode,'diving');
    assert.equal(d.app.builds,2);
    assert.equal(d.app.lines,1);
    assert.equal(d.app.runTour,123);
  });
}

// The ending is a run-owned scene, not a page-owned title-screen action.
// A newer cloud tour invalidates it before the deferred stale-world cleanup
// or next RAF. Even timers/events already queued must not affect the new tour.
for (const boundary of ['newRun', 'newTour', 'olderCloud', 'equalCloud', 'newerCloud']) {
  for (const phase of ['roll', 'thanks']) {
    test('ending ' + phase + ' lifetime on ' + boundary, () => {
      const d = endingDevice();
      d.run(`
        CloudSave._merge({newGameAt:100});
        pending.clear();
        let voiceCalls=0;
        HQVoice.say=()=>voiceCalls++;
        SoundStudio.endingAudioEl={volume:1};
        openGrandEndingCreditsModal();
        if ('${phase}' === 'thanks') showEndingThanks();
        const oldRoll = nodes.creditsRollContainer.onanimationend;
        const queued = [...pending.entries()];
        const oldCard = nodes.endingThanks;
      `);
      if (boundary==='newRun'||boundary==='newTour') d.run('TourScope.'+boundary+'()');
      else d.run('CloudSave._merge({newGameAt:'+({olderCloud:99,equalCloud:100,newerCloud:200}[boundary])+'})');
      const stale = ['newRun','newTour','newerCloud'].includes(boundary);
      if (stale) {
        assert.ok(d.run("nodes.grandEndingCreditsModal.classList.contains('hidden')"), 'old credits are released at boundary, before deferred cleanup');
        assert.equal(d.run('!!nodes.endingThanks'), false);
      }
      d.run(`
        // Deliver the old queued callbacks before the deferred abandon callback.
        if (oldRoll) oldRoll();
        for (const [fn,ms] of queued) { if(ms!==36000) fn(); }
      `);
      if (stale) {
        assert.equal(d.app.reloaded, undefined);
        assert.equal(d.run('voiceCalls'), 0);
        assert.equal(d.run('SoundStudio.endingAudioEl.volume'), 1);
        assert.equal(d.run('!!nodes.endingThanks'), false);
      } else if (phase==='thanks') {
        assert.equal(d.app.reloaded, true, 'the same tour still performs its normal automatic return');
        assert.equal(d.run('voiceCalls'), 1);
      } else {
        assert.equal(d.run('!!nodes.endingThanks'), true, 'the normal credits animation still opens thanks');
      }
    });
  }
}

for (const ms of [1200, 1500, 9500]) {
  test('queued ending thanks callback ' + ms + ' cannot act after a cloud reset', () => {
    const d = endingDevice();
    d.run(`
      CloudSave._merge({newGameAt:100}); pending.clear();
      let calls=0; HQVoice.say=()=>calls++;
      openGrandEndingCreditsModal(); showEndingThanks();
      const card=nodes.endingThanks;
      const old=[...pending].find(([fn,delay])=>delay===${ms})[0];
      CloudSave._merge({newGameAt:200});
      old();
    `);
    assert.equal(d.app.reloaded,undefined);
    assert.equal(d.run('calls'),0);
    assert.equal(d.run('!!nodes.endingThanks'),false);
  });
}

test('the ending thank-you card offers no choices and goes back to the title by itself', () => {
  const d = endingDevice();
  d.run('openGrandEndingCreditsModal(); showEndingThanks()');
  assert.doesNotMatch(d.run('nodes.endingThanks.innerHTML'), /<button/);
  assert.equal(d.run('Array.from(pending.values()).filter(ms=>ms===9500).length'), 1);
  d.run('for (const [fn,ms] of [...pending]) if(ms===9500) fn()');
  assert.equal(d.app.reloaded, true, 'the reload opens on the HERSOFT ident and the title');
  // the credits' button skips to this card; it no longer leaves for the world map
  const skip = section(boot, "document.getElementById('closeEndingCreditsBtn')", '}));');
  assert.match(skip, /showEndingThanks\(\)/);
  assert.doesNotMatch(skip, /closeGrandEndingCreditsModal|returnToEarthGlobe/);
});

test('the ending calls the player the world\'s hero, not a champion', () => {
  const html = fs.readFileSync(path.resolve(QA, '../../src/01_head_and_ui.html'), 'utf8');
  const credits = html.slice(html.indexOf('id="grandEndingCreditsModal"'), html.indexOf('id="creditsRollContainer"'));
  assert.match(credits, /WORLD HERO/);
  assert.doesNotMatch(credits, /CHAMPION/i);
  assert.doesNotMatch(section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {'), /world_champ/);
  // the co-driver's re-recorded line opens the credits, with its Korean subtitle
  assert.match(section(boot, 'function openGrandEndingCreditsModal()', 'const Ending = {'), /SoundStudio\.playFemalePraise\('world_hero'\)/);
  const audio = src('02_wasm_and_audio');
  assert.match(audio, /world_hero:\s*\['fe_world_hero',\s*"All cities saved! You are the world's hero!"\]/);
  assert.match(src('01b_gemini_audio_assets'), /\n      fe_world_hero: "data:audio\/mpeg;base64,[A-Za-z0-9+\/=]{20000,}",/);
  assert.match(src('05g_flow_voice_tension'), /"All cities saved! You are the world's hero!": '모든 도시를 구했어요! 당신은 세계의 영웅이에요!'/);
});
