// node --test tools/qa/unit/save.devices.cjs
// save tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, saveStoreDevice } = require('../lib/save_fixture.cjs');


test('concurrent saves retain both cities, best times and highest stars', async () => {
  const store = {}, a = device(store), b = device(store);
  await Promise.all([a.login(), b.login()]);
  a.win('seoul', 3); b.win('tokyo', 2); b.app.cityStars.seoul = 1;
  a.app.records.seoul = 50; b.app.records.seoul = 55;
  assert.deepEqual(await Promise.all([a.cloud.flush(), b.cloud.flush()]), [true, true]);
  const fresh = device(store); await fresh.login();
  assert.deepEqual({...fresh.app.cityStars}, {seoul: 3, tokyo: 2});
  assert.equal(fresh.app.records.seoul, 50);
  assert.equal(Object.keys(fresh.app.clearedRegions).length, 2);
});

test('a stale device cannot revive a finished tour or its stars', async () => {
  const store = {}, a = device(store), b = device(store);
  a.win('seoul', 3); await a.login(); await b.login();
  a.finishTour(); await a.cloud.flush();
  b.win('tokyo', 2); await b.cloud.flush();
  assert.ok(store.data.newGameAt > 0);
  assert.deepEqual(store.data.cleared, {});
  assert.deepEqual(store.data.stars, {});
});

test('timeout bounds the wait, then a late edit is saved after the delayed commit', async () => {
  const store = {}, a = device(store); await a.login();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  store.beforeCommit = () => gate;
  a.win('seoul', 2);
  const timeout = a.cloud.flush(25);
  await new Promise(resolve => setImmediate(resolve));
  a.win('tokyo', 3);
  assert.equal(await timeout, false); assert.equal(a.cloud.synced(), false);
  release(); assert.equal(await a.cloud.flush(), true);
  assert.deepEqual(store.data.stars, {seoul: 2, tokyo: 3});
});

for (const reset of ['new game', 'after the ending', 'cloud']) {
  test(reset + ' keeps another tab’s lifetime difficulty marks but resets the current tour', () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.mode.set('easy'); a.mode.onTourCleared();
    if (reset === 'cloud') b.cloud._merge({newGameAt:123});
    else if (reset === 'after the ending') b.finishTour();
    else b.run('resetProgressForNewGame()');
    const fresh = device({}, local);
    assert.equal(fresh.mode.state.cleared.easy, 1);
    assert.equal(fresh.mode.lastClear, null);
    assert.equal(fresh.mode.state.tourMin, null);
    assert.equal(fresh.mode.state.picked, false);
    fresh.mode.set('hard');
    assert.equal(fresh.mode.onTourCleared(), 'hard');
  });
}

test('two tabs finishing the same tour do not double its difficulty count', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.mode.set('hard'); b.mode.set('hard');
  a.mode.onTourCleared(); b.mode.onTourCleared();
  assert.equal(device({}, local).mode.state.cleared.hard, 1);
});

// Legacy difficulty migration must recognize the identical city wins as the
// shared core progress merge, not arbitrary keys in damaged storage.
for (const [label, raw, expected] of [
  ['missing',null,false], ['array','["seoul"]',false], ['text','"seoul"',false],
  ['number','42',false], ['false','{"seoul":false}',false],
  ['numeric truthy','{"seoul":1}',false], ['string truthy','{"seoul":"true"}',false],
  ['prototype keys','{"__proto__":true,"constructor":true}',false],
  ['true','{"seoul":true}',true], ['mixed','{"seoul":false,"tokyo":true}',true]
]) {
  test('legacy difficulty migration agrees with core progress: '+label,()=>{
    const local=new Map();
    if(raw!==null) local.set('globerun_cleared_v7',raw);
    const d=device({},local);
    assert.equal(d.run('Object.keys((()=>{const cleared={};mergeProgressMaps({},cleared,{},readStoredProgress());return cleared})()).length>0'),expected);
    assert.equal(d.mode.state.picked,expected);
    assert.equal(d.mode.state.id,'normal');
  });
}
test('explicit difficulty selection overrides legacy city progress',()=>{
  const d=device({},new Map([['globerun_cleared_v7','{"seoul":true}'],
    ['globerun_mode_v1','{"id":"hard","picked":true}']]));
  assert.equal(d.mode.state.id,'hard');
  assert.equal(d.mode.state.picked,true);
});

// GameMode owns the persisted difficulty schema. Invalid identifiers must
// never select an inherited object property, poison tuning or count a clear.
for (const [label, bad] of [
  ['prototype constructor','constructor'], ['prototype object','__proto__'],
  ['inherited method','toString'], ['array',['hard']], ['unknown','retired'], ['null',null]
]) {
  test('difficulty schema: invalid '+label+' cannot select a mode or block the clear mark', () => {
    const local = new Map([['globerun_mode_v1',JSON.stringify({
      id:bad,picked:true,tourMin:bad,lastClear:bad,cleared:{easy:2,hard:1}
    })]]);
    const d = device({},local);
    assert.equal(d.mode.state.id,'normal');
    assert.equal(d.mode.state.picked,false);
    assert.equal(d.mode.state.tourMin,null);
    assert.equal(d.mode.lastClear,null);
    assert.equal(d.mode.seconds(70),70);
    assert.equal(d.mode.hearts(3),3);
    assert.equal(d.mode.onTourCleared(),'normal');
    assert.equal(d.mode.state.cleared.normal,1);
    d.mode.set(bad);
    assert.equal(d.mode.state.id,'normal');
  });
}

for (const [label,bad] of [
  ['text','broken'], ['negative',-2], ['fraction',1.5], ['boolean',true],
  ['object',{}], ['array',[9]], ['null',null], ['unsafe integer',Number.MAX_SAFE_INTEGER+1]
]) {
  test('difficulty schema: '+label+' clear count retains other marks on boot and merge', () => {
    const local=new Map([['globerun_mode_v1',JSON.stringify({
      id:'hard',picked:true,tourMin:'hard',cleared:{easy:bad,normal:'2',hard:3,retired:10}
    })]]);
    const d=device({},local);
    assert.deepEqual({...d.mode.state.cleared},{easy:0,normal:2,hard:3});
    const before=JSON.stringify(d.mode.state);
    local.set('globerun_mode_v1',JSON.stringify({cleared:{normal:bad,easy:1}}));
    const next=d.mode.snapshot({id:'constructor',picked:true,tourMin:'__proto__',lastClear:'toString',cleared:{normal:4,hard:bad}});
    assert.deepEqual({...next.cleared},{easy:1,normal:4,hard:3});
    assert.equal(next.id,'hard'); assert.equal(next.tourMin,'hard');
    assert.equal(next.lastClear,null);
    assert.equal(JSON.stringify(d.mode.state),before,'snapshot must not mutate the live race');
    d.mode.merge(next);
    assert.equal(d.mode.onTourCleared(),'hard');
    assert.equal(d.mode.state.cleared.hard,4);
    assert.equal(d.mode.onTourCleared(),'hard');
    assert.equal(d.mode.state.cleared.hard,4,'resuming the ending is not a second clear');
  });
}

for (const delta of [-1,0,1]) {
  test('difficulty schema: offline and retry respect remote tour delta '+delta, async () => {
    const local = new Map([['globerun_newgame_at','100'],['globerun_mode_v1','{"id":"hard","picked":true,"tourMin":"hard","cleared":{"normal":2,"hard":1}}']]);
    const store={offline:true,data:{newGameAt:100+delta,revision:1,mode:{
      id:'constructor',picked:true,tourMin:'__proto__',lastClear:'toString',cleared:{easy:3,normal:'garbage',hard:-2}
    }}};
    const d=device(store,local);
    await d.login();
    assert.equal(d.cloud.synced(),false);
    store.offline=false;
    assert.equal(await d.cloud.flush(),true);
    assert.deepEqual(store.data.mode.cleared,{easy:3,normal:2,hard:1});
    assert.equal(store.data.mode.tourMin,delta>0?null:'hard');
    assert.equal(store.data.mode.picked,delta<=0);
    assert.equal(store.data.mode.lastClear,null);
    const fresh=device(store,local); await fresh.login();
    assert.equal(fresh.mode.lastClear,null);
    assert.deepEqual({...fresh.mode.state.cleared},{easy:3,normal:2,hard:1});
    assert.ok(Number.isFinite(fresh.mode.seconds(70)));
  });
}
for (const kind of ['new game','after the ending']) {
  test('difficulty schema: '+kind+' recovers valid lifetime counts from two tabs', () => {
    const local=new Map(), a=device({},local), b=device({},local);
    a.mode.set('easy'); a.mode.onTourCleared();
    b.mode.set('hard');
    local.set('globerun_mode_v1','{"id":"easy","picked":true,"tourMin":"easy","lastClear":"easy","cleared":{"easy":1,"normal":"bad","hard":2}}');
    if (kind==='new game') b.run('resetProgressForNewGame()'); else b.finishTour();
    const fresh=device({},local);
    assert.deepEqual({...fresh.mode.state.cleared},{easy:1,normal:0,hard:2});
    assert.equal(fresh.mode.lastClear,null);
    assert.equal(fresh.mode.state.tourMin,null);
    assert.equal(fresh.mode.state.picked,false);
    fresh.mode.set('normal'); assert.equal(fresh.mode.onTourCleared(),'normal');
    assert.equal(fresh.mode.state.cleared.normal,1);
  });
}

test('difficulty schema: incrementing the largest valid clear count must stay finite across a reload', () => {
  const local=new Map([['globerun_mode_v1',JSON.stringify({id:'hard',picked:true,cleared:{hard:Number.MAX_SAFE_INTEGER}})]]);
  const d=device({},local);
  assert.equal(d.mode.onTourCleared(),'hard');
  assert.equal(device({},local).mode.state.cleared.hard,Number.MAX_SAFE_INTEGER);
  assert.equal(d.mode.onTourCleared(),'hard');
});

test('a run started in an old tour is dropped when another device starts a new tour', async () => {
  const store = {}, a = device(store), b = device(store);
  for (let i = 0; i < 15; i++) a.win('city-' + i, 2);
  await a.login(); await b.login();
  b.app.mode = 'driving'; b.run('app.runTour = currentTourId()');
  assert.equal(b.run('staleRun()'), false);
  a.finishTour(); await a.cloud.flush();
  b.app.cityStars.x = 1; b.cloud.markDirty(); await b.cloud.flush();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(b.run('staleRun()'), true);
  assert.equal(b.app.leftRun, 1); assert.equal(b.app.mode, 'globe');
  assert.equal(Object.keys(b.app.clearedRegions).length, 0);
  assert.equal(b.special.state.finalBeaten, false);
});

test('a cloud tour reset cannot launch the previous tour’s final from the globe', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.done[BONUS_CITY.id] = true; app.activeCity = pendingSpecialCity()');
  assert.equal(d.app.activeCity.id, 'final-city');
  d.cloud._merge({newGameAt: 123, cleared: {'city-0': true}, story: {opening: 1},
    mode: {picked: true, id: 'normal'}});
  assert.equal(await startSelectedCity(d), 'city-1');
});

test('DRIVE follows cloud unlocks and resets without reselecting a regular city', () => {
  const d = syncedLobby();
  d.run('syncDriveBtn()');
  assert.equal(d.app.driveHidden, true);
  d.cloud._merge({cleared: {'city-0': true}});
  assert.equal(d.app.driveHidden, false);
  d.cloud._merge({newGameAt: 123});
  assert.equal(d.app.driveHidden, true);
});

test('a completed final stays available for replay after syncing the same tour', async () => {
  const d = syncedLobby();
  for (let i = 0; i < 15; i++) d.win('city-' + i, 1);
  d.run('SpecialStages.state.finalBeaten = true; app.activeCity = FINAL_CITY');
  d.cloud._merge({special: {finalBeaten: true}});
  assert.equal(await startSelectedCity(d), 'final-city');
});

for (const [n, done, expected] of [
  [3, [], 'RING_CITY'],
  [3, ['RING_CITY'], 'regular'],
  [7, ['RING_CITY'], 'GP_CITY'],
  [7, ['RING_CITY','GP_CITY'], 'regular'],
  [11, ['RING_CITY','GP_CITY'], 'BONUS_CITY'],
  [15, ['RING_CITY','GP_CITY','BONUS_CITY'], 'FINAL_CITY'],
]) {
  test('result destination refreshes same-tour storage at ' + n + ' clears with ' + done.join(', '), () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(a, n, done);
    const next = b.run('nextStopAfterWin()');
    if (expected === 'regular') assert.ok(next.id.startsWith('city-') && Number(next.id.slice(5)) >= n);
    else assert.equal(next.id, b.run(expected + '.id'));
  });
}

for (const [n, completed, expected] of [[3,'RING_CITY','city-3'],[7,'GP_CITY','city-7']]) {
  test('an already completed bonus is not flown to again after another tab wins at ' + n, () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    saveConquests(b, n, n === 7 ? ['RING_CITY'] : []);
    b.run('app.mode="stageClear"; app.lastRunWon=true; app.lockedNextCityId="' + expected + '"; AutoAdvance.target=' + completed);
    a.run('SpecialStages.state.done[' + completed + '.id]=true; SpecialStages.save()');
    b.run('AutoAdvance.go()');
    assert.equal(b.app.launched, expected);
  });
}

test('the new city drive is permitted after another tab frees the selected city', async () => {
  const local = new Map(), a = progressLobby(local), b = progressLobby(local);
  saveConquests(a, 1, []);
  const load = b.run('startCityDrive()');
  assert.equal(b.app.builds, 1);
  b.app.ready(); await load;
  assert.equal(b.app.cityDriveNext, 'city-0');
});

for (const via of ['local','cloud']) {
  test('an automatic flight queued before a ' + via + ' reset leaves the old stage result', () => {
    const local = new Map(), a = progressLobby(local), b = progressLobby(local);
    b.run('app.mode="stageClear"; app.lastRunWon=true; AutoAdvance.target=GLOBE_CITIES[1]');
    if (via === 'local') a.run('resetProgressForNewGame()');
    else b.cloud._merge({newGameAt:123});
    b.run('AutoAdvance.go()');
    assert.ok(!b.app.launched);
    assert.equal(b.app.mode, 'globe');
    assert.equal(b.run('AutoAdvance.target'), null);
  });
}

test('a normal same-tour automatic flight preserves its still-valid locked destination', () => {
  const d = progressLobby(new Map());
  d.run('app.mode="stageClear"; app.lastRunWon=true; app.lockedNextCityId="city-1"; AutoAdvance.target=GLOBE_CITIES[1]; AutoAdvance.go()');
  assert.equal(d.app.launched, 'city-1');
});

test('a second tab cannot start another unsavable run after a different tab resets the tour', async () => {
  const local = new Map(), a = progressLobby(local), b = progressLobby(local);
  a.run('resetProgressForNewGame()');
  const load = b.run('TrainingRun.launchFromLobby()');
  if (b.app.ready) b.app.ready();
  await load;
  assert.equal(b.app.builds, 0);
  assert.equal(b.app.mode, 'globe');
});

test('a new tour during a city build cancels the dive and its story', async () => {
  const d = transitionDevice(), load = d.run('launchDiveIntoCity()');
  d.cloud._merge({newGameAt:123});
  await new Promise(resolve => setTimeout(resolve, 5));
  d.app.ready(); await load;
  assert.equal(d.app.mode, 'globe'); assert.equal(d.app.lines, 0);
  assert.equal(d.app.cityLoading, false); assert.equal(d.app.leftRun, 1);
});

test('a delayed cloud notification leaves a freshly launched run alone', async () => {
  const d = transitionDevice();
  d.cloud._merge({newGameAt:123});
  const load = d.run('launchDiveIntoCity()');
  d.app.ready(); await load;
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(d.app.mode, 'diving');
});

for (const retry of [false, true]) {
  test('a new tour cancels a flight even with retry queued = ' + retry, async () => {
    const d = transitionDevice(); d.run('fly()');
    if (retry) d.run("StageTransit.requestAbort('retry')");
    d.cloud.newGameAt = 123; d.run('abandonStaleRun()');
    d.app.ready(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(d.app.builds, 1); assert.equal(d.app.mode, 'globe');
    assert.equal(d.run('StageTransit.active'), false);
  });
}

test('an old tab cannot grant bonus rewards after a local tour reset', () => {
  const local = new Map(), a = device({}, local), b = transitionDevice(local);
  a.run('resetProgressForNewGame()');
  b.run("app.mode = 'driving'; BonusRunner.active = {result(){throw Error('rewarded an old tab')}}; BonusRunner._hud = () => {}; BonusRunner.finish(true)");
  assert.equal(b.app.mode, 'globe');
  assert.deepEqual({...b.app.cityStars}, {});
});

test('a city load resolving after another tab starts a new tour returns to the globe', async () => {
  const local = new Map(), a = device({}, local), b = transitionDevice(local);
  const load = b.run('launchDiveIntoCity()');
  a.run('resetProgressForNewGame()');
  b.app.ready(); await load;
  assert.equal(b.app.builds, 1);
  assert.equal(b.app.mode, 'globe');
  assert.equal(b.app.leftRun, 1);
});

test('an outdated bonus finish cannot grant stars before cloud cleanup', () => {
  const d = transitionDevice();
  d.cloud.newGameAt = 123;
  d.run("app.mode = 'driving'; BonusRunner.active = {result(){throw Error('rewarded stale run')}}; BonusRunner._hud = () => {}; BonusRunner.finish(true)");
  assert.equal(d.app.mode, 'globe'); assert.deepEqual({...d.app.cityStars}, {});
});

test('an open reset prompt cannot erase a newer tour received from the cloud', () => {
  const d = pendingReset();
  d.run("CloudSave._merge({newGameAt: 200, stars: {tokyo: 3}, cleared: {tokyo: true}}); accept()");
  assert.equal(d.cloud.newGameAt, 200);
  assert.equal(d.app.cityStars.tokyo, 3);
  assert.equal(d.app.clearedRegions.tokyo, true);
  assert.equal(d.run('timers.includes(1200)'), false);
});

test('a current reset prompt still starts one new tour and keeps best times', () => {
  const d = pendingReset();
  d.run('app.records.seoul = 30; app.cityStars.seoul = 2; accept(); accept()');
  assert.ok(d.cloud.newGameAt > 0);
  assert.equal(d.app.cityStars.seoul, undefined);
  assert.equal(d.app.records.seoul, 30);
  assert.equal(d.run('timers.filter(ms => ms === 1200).length'), 1);
});

test('a stale tab cannot read a different tour’s scenes into its upload', () => {
  const local = new Map(), old = device({}, local), fresh = device({}, local);
  fresh.run("resetProgressForNewGame(); Story._mark('opening')");
  assert.equal(old.cloud._payload().story.opening, undefined);
});

test('a same-tour flight retry waits for the destination and reloads the origin once', async () => {
  const d = transitionDevice(); d.run('fly()');
  const retry = d.run("StageTransit.requestAbort('retry')");
  assert.equal(d.app.builds, 1);
  d.app.ready(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(d.app.builds, 2); assert.equal(d.app.activeCity.id, 'city-0');
  d.app.ready(); await retry;
  assert.equal(d.app.mode, 'diving'); assert.equal(d.run('StageFlow.quickRetry'), true);
});

test('skipping training then signing out syncs the skip to another device', async () => {
  const store = {}, a = device(store);
  await a.login();
  assert.equal(store.data.training, false);
  skipTraining(a);
  await a.cloud.signOut();
  assert.ok(a.signedOut);
  const local = new Map();
  await device(store, local).login();
  assert.equal(local.get('globerun_training_v1'), '1');
  assert.equal(local.get('globerun_coach_v1'), '1');
});

test('skipping already synced training does not require a network connection to sign out', async () => {
  const store = {}, a = device(store, new Map([['globerun_training_v1', '1']]));
  await a.login();
  store.offline = true;
  skipTraining(a);
  await a.cloud.signOut();
  assert.ok(a.signedOut);
});

test('a newer local tour keeps training from an older cloud tour without restoring cities', async () => {
  const store = {}, a = device(store), b = device(store);
  a.run("localStorage.setItem('globerun_training_v1', '1')");
  a.win('seoul', 3);
  await a.login();
  b.run('resetProgressForNewGame()');
  await b.login();
  assert.equal(store.data.training, true);
  assert.equal(b.run("localStorage.getItem('globerun_coach_v1')"), '1');
  assert.deepEqual({...store.data.cleared}, {});
});

test('saving in an older tab cannot overwrite the new tour city cache', () => {
  const d = device({});
  d.win('seoul', 3);
  d.run(`
    localStorage.setItem('globerun_newgame_at', '1000');
    localStorage.setItem('globerun_cleared_v7', '{"tokyo":true}');
    localStorage.setItem('globerun_stars_v1', '{"tokyo":2}');
    localStorage.setItem('globerun_locked_next_v8', 'rome');
    app.lockedNextCityId = 'paris';
    savePbRecords();
  `);
  assert.equal(d.run("localStorage.getItem('globerun_cleared_v7')"), '{"tokyo":true}');
  assert.equal(d.run("localStorage.getItem('globerun_stars_v1')"), '{"tokyo":2}');
  assert.equal(d.run("localStorage.getItem('globerun_locked_next_v8')"), 'rome');
});

// Two tabs share localStorage but retain separate in-memory tours.
for (const [name, save] of [
  ['Parts', 'Parts.state.engine.car = 2; Parts.save()'],
  ['GameMode', 'GameMode.state.tourMin = "hard"; GameMode.save()'],
  ['Journey', 'Journey.lost("seoul")'],
  ['SpecialStages', 'SpecialStages.grant("hearts", 1)'],
  ['Story', 'Story._mark("ending")']
]) {
  test('old tab cannot overwrite ' + name + ' after a new tour', () => {
    const local = new Map(), old = device({}, local), fresh = device({}, local);
    fresh.run('resetProgressForNewGame()');
    const key = fresh.run(name + '.KEY');
    fresh.run('Parts.save(); GameMode.save(); Journey.save(); SpecialStages.save(); Story._mark("opening")');
    const saved = local.get(key);
    assert.ok(saved);
    old.run(save);
    assert.equal(local.get(key), saved);
  });
}

// SpecialStages owns the once-per-tour progress and earned perk schema.
for (const [label,done] of [['null',null],['array',[true]],['string','bad'],['number',9]]) {
  test('special schema: '+label+' completion map cannot block the mandatory escape', () => {
    const local=new Map([['globerun_special_v1',JSON.stringify({done,perks:{hearts:1}})]]);
    const d=device({},local);
    for (let i=0;i<11;i++) d.win('city-'+i,2);
    assert.equal(d.run('SpecialStages.mandatory().id'),'escape-city');
    assert.deepEqual({...d.special.state.done},{});
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0});
    d.run('SpecialStages.state.done[BONUS_CITY.id]=true; SpecialStages.grant("power",0.2)');
    const fresh=device({},local);
    assert.equal(fresh.special.state.done['escape-city'],true);
    assert.deepEqual({...fresh.special.perks()},{hearts:1,power:0.2});
  });
}
for (const delta of [-1,0,1]) {
  test('special schema: retry and reload preserve valid bonus state at remote tour delta '+delta, async () => {
    const local=new Map([['globerun_newgame_at','100'],['globerun_special_v1','{"done":{"bonus-rings":true},"perks":{"hearts":1},"finalBeaten":false}']]);
    const store={offline:true,data:{newGameAt:100+delta,revision:1,special:{
      done:{'bonus-grandprix':true,'escape-city':'false'},finalBeaten:'false',endingSeen:'false',perks:{hearts:'bad',power:'0.2'}
    }}};
    const d=device(store,local); await d.login();
    assert.equal(d.cloud.synced(),false);
    store.offline=false; assert.equal(await d.cloud.flush(),true);
    const expected=delta<0?{hearts:1,power:0}:delta===0?{hearts:1,power:0.2}:{hearts:0,power:0.2};
    assert.deepEqual(store.data.special.perks,expected);
    assert.equal(store.data.special.finalBeaten,false);
    assert.equal(store.data.special.endingSeen,undefined);
    assert.equal(store.data.special.done['escape-city'],undefined);
    assert.equal(store.data.special.done['bonus-grandprix'],delta>=0?true:undefined);
    assert.equal(store.data.special.done['bonus-rings'],delta<=0?true:undefined);
    const fresh=device(store,local); await fresh.login();
    assert.deepEqual({...fresh.special.perks()},expected);
  });
}
for (const kind of ['new game','after the ending']) {
  test('special schema: '+kind+' does not import old tab perks, even when a stored flag is malformed', () => {
    const local=new Map(), a=device({},local), b=device({},local);
    a.run('SpecialStages.state.done[RING_CITY.id]=true; SpecialStages.grant("hearts",1)');
    local.set('globerun_special_v1','{"done":{"escape-city":"false"},"finalBeaten":"false","endingSeen":"false","perks":{"hearts":1,"power":"bad"}}');
    if(kind==='new game') b.run('resetProgressForNewGame()'); else b.finishTour();
    a.run('SpecialStages.save()');
    const fresh=device({},local);
    assert.deepEqual({...fresh.special.perks()},{hearts:0,power:0});
    assert.deepEqual({...fresh.special.state.done},{});
    assert.equal(fresh.special.state.finalBeaten,false);
    assert.equal(fresh.special.state.endingSeen,undefined);
  });
}

// All destinations use the same normalized progress, including final entry.
for (const [cities,done,expected] of [
  [3,{'bonus-rings':'false'},'bonus-rings'],
  [7,{'bonus-rings':true,'bonus-grandprix':'false'},'bonus-grandprix'],
  [11,{'bonus-rings':true,'bonus-grandprix':true,'escape-city':'false'},'escape-city'],
  [15,{'bonus-rings':true,'bonus-grandprix':true,'escape-city':true},'final-city']
]) {
  test('special schema: invalid completion flag cannot skip destination at '+cities+' cities', () => {
    const local=new Map([['globerun_special_v1',JSON.stringify({done,finalBeaten:'false'})]]);
    const d=device({},local);
    for(let i=0;i<cities;i++) d.win('city-'+i,2);
    assert.equal(d.special.pickNext().id,expected);
    assert.equal(d.special.state.finalBeaten,false);
    assert.equal(d.special.mandatory()?.id,cities===11?'escape-city':undefined);
  });
}

test('best times survive interleaved writes from two tabs', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.app.records = { seoul: 30, paris: 20 };
  b.app.records = { seoul: 40, tokyo: 35 };
  a.run('savePbRecords()'); b.run('savePbRecords()');
  assert.deepEqual(JSON.parse(local.get('globerun_boss_records_v7')), { seoul: 30, paris: 20, tokyo: 35 });
});

test('adopting a cloud tour still persists its new state for the next tab', async () => {
  const store = {}, local = new Map(), a = device(store), b = device(store, local);
  // a real stage id: the tour log only keeps stages the game has
  a.run('resetProgressForNewGame(); SpecialStages.grant("hearts", 1); Story._mark("opening"); Journey.lost(GLOBE_CITIES[0].id)');
  await a.login();
  await b.login();
  assert.equal(b.cloud.synced(), true);
  assert.equal(b.cloud.newGameAt, a.cloud.newGameAt);
  assert.equal(b.run('JSON.parse(localStorage.getItem(SpecialStages.KEY)).perks.hearts'), 1);
  assert.equal(b.run('JSON.parse(localStorage.getItem(Story.KEY)).opening'), 1);
  assert.equal(b.run('JSON.parse(localStorage.getItem(Journey.KEY)).losses[GLOBE_CITIES[0].id]'), 1);
  const reopened = device(store, local);
  assert.equal(reopened.cloud.newGameAt, a.cloud.newGameAt);
  assert.equal(reopened.run('Story.seen("opening")'), true);
});

test('an old tab cannot upload a previous tour before the new tab signs in', async () => {
  const store = {}, local = new Map(), old = device(store, local), fresh = device(store, local);
  await old.login();
  fresh.run('resetProgressForNewGame()');
  old.win('seoul', 3);
  assert.equal(await old.cloud.flush(), false);
  assert.equal(old.cloud.lastErr, 'stale_tab');
  assert.deepEqual(store.data.stars, {});
  fresh.win('tokyo', 2);
  await fresh.login();
  assert.deepEqual(store.data.stars, {tokyo: 2});
});

for (const sync of [false, true]) {
  test('same-tour tab keeps other city wins and higher stars on ' + (sync ? 'cloud merge' : 'local save'), () => {
    const local = new Map(), a = device({}, local), b = device({}, local);
    a.win('seoul', 3);
    a.win('paris', 2);
    a.run('savePbRecords()');
    b.win('seoul', 1);
    b.win('tokyo', 3);
    b.run(sync ? 'CloudSave._merge({newGameAt:0})' : 'savePbRecords()');
    assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {seoul:true, paris:true, tokyo:true});
    assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {seoul:3, paris:2, tokyo:3});
    assert.equal(b.cloud._payload().stars.seoul, 3);
    assert.equal(b.cloud._payload().cleared.paris, true);
    b.finishTour();
    assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {});
    assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {});
  });
}

test('a failed clear counter write cannot restore old cities during a tour reset', () => {
  const local = new Map(), d = device({}, local);
  d.win('seoul', 3);
  d.run(`
    savePbRecords();
    const writeItem = localStorage.setItem;
    localStorage.setItem = (key, value) => {
      if (key === 'globerun_clears') throw Error('quota');
      writeItem(key, value);
    };
    resetProgressForNewGame();
  `);
  assert.deepEqual(JSON.parse(local.get('globerun_cleared_v7')), {});
  assert.deepEqual(JSON.parse(local.get('globerun_stars_v1')), {});
});

test('a cloud merge keeps parts bought on two devices and counts another tab’s stars', async () => {
  const local = new Map(), store = {}, remote = device(store);
  remote.win('seoul', 2);
  remote.run('Parts.state.body.car = 1; Parts.save()');
  await remote.login();
  const a = device(store, local), b = device(store, local);
  b.win('seoul', 2);
  b.run('Parts.state.engine.car = 1; Parts.save()');
  a.win('tokyo', 2);
  a.run('savePbRecords()');
  await b.login();
  assert.ok(b.cloud.synced());
  assert.equal(b.run('Parts.earned()'), 4);
  assert.equal(b.run('Parts.spent()'), 4);
  assert.equal(store.data.parts.body.car, 1);
  assert.equal(store.data.parts.engine.car, 1);
});

test('parts bought twice with the same stars are kept, never refunded', async () => {
  const store = {}, local = new Map(), remote = device(store), a = device(store, local), b = device(store, local);
  remote.win('seoul', 2);
  remote.run('Parts.state.body.car = 1; Parts.save()');
  await remote.login();
  a.win('seoul', 2);
  a.run('savePbRecords()');
  b.win('seoul', 2);
  b.run('Parts.state.engine.car = 1; Parts.save()');
  await b.login();
  assert.ok(b.cloud.synced());
  assert.equal(b.run('Parts.earned()'), 2);
  assert.equal(b.run('Parts.spent()'), 4);
  assert.equal(b.run('Parts.balance()'), 0);
  assert.equal(store.data.parts.body.car, 1);
  assert.equal(store.data.parts.engine.car, 1);
});

test('an upload snapshot keeps lifetime records but cannot import stars from a different tour', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  a.run('resetProgressForNewGame()');
  a.win('paris', 3);
  a.app.records.paris = 31;
  a.run('savePbRecords()');
  const payload = b.cloud._payload();
  assert.equal(payload.records.paris, 31);
  assert.equal(payload.cleared.paris, undefined);
  assert.equal(payload.stars.paris, undefined);
});

test('a second garage purchase keeps the first tab’s upgrades and their cost after reload', () => {
  const {local, a, b} = garageTabs();
  assert.ok(a.run("Parts.buy('slot', 'engine')"));
  assert.ok(a.run("Parts.buy('core', 'bike')"));
  assert.ok(b.run("Parts.buy('slot', 'ram')"));
  const fresh = device({}, local);
  assert.equal(fresh.run('Parts.spent()'), 6);
  assert.equal(fresh.run('Parts.state.engine.car'), 1);
  assert.equal(fresh.run('Parts.state.core.bike'), 1);
  assert.equal(fresh.run('Parts.state.ram.car'), 1);
});

// A purchase must use the latest same-tour stars and levels, not the
// snapshots held by two independently opened garage screens.
for (const [kind, id] of [
  ['slot', 'engine'], ['slot', 'body'], ['slot', 'ram'],
  ['core', 'car'], ['core', 'bike'], ['core', 'hippo'], ['core', 'dino']
]) {
  test('a stale garage quote for ' + id + ' cannot report a duplicate purchase or buy a pricier tier', () => {
    const {local, a, b} = garageTabs();
    const buy = (tab, level) => tab.run(`Parts.buy('${kind}', '${id}', ${level})`);
    assert.ok(buy(a, 0));
    assert.equal(buy(b, 0), false);
    assert.equal(b.run('Parts.spent()'), 2);
    assert.equal(b.run('Parts.balance()'), 4);
    assert.ok(buy(b, 1));
    const fresh = device({}, local);
    fresh.run('refreshStoredTourProgress()');
    assert.equal(fresh.run(kind === 'slot' ? `Parts.lv('${id}')` : `Parts.core('${id}')`), 2);
    assert.equal(fresh.run('Parts.balance()'), kind === 'slot' ? 1 : 0);
  });
}

test('a second same-browser garage cannot spend stars already spent on other parts', () => {
  const {local, a, b} = garageTabs();
  for (const id of ['engine', 'body', 'ram']) assert.ok(a.run(`Parts.buy('slot', '${id}')`));
  assert.equal(b.run("Parts.buy('core', 'bike')"), false);
  const fresh = device({}, local);
  assert.equal(fresh.run('Parts.spent()'), 6);
  assert.equal(fresh.run('Parts.core("bike")'), 0);
});

test('a purchase can use new stars saved by another tab without a reload', () => {
  const local = new Map(), a = device({}, local), b = device({}, local);
  b.run('Trophies.checkState = () => {}');
  a.win('seoul', 3); a.run('savePbRecords()');
  assert.ok(b.run("Parts.buy('slot', 'body')"));
  assert.equal(b.run('Parts.balance()'), 1);
});

test('a garage from a replaced tour cannot buy or mutate its mount', () => {
  const {local, a, b} = garageTabs();
  a.run('resetProgressForNewGame()');
  assert.equal(b.run("Parts.buy('slot', 'ram')"), false);
  assert.equal(b.run('Parts.lv("ram")'), 0);
  assert.equal(device({}, local).run('Parts.lv("ram")'), 0);
});

for (const mode of ['globe', 'stageClear', 'driving', 'flightTransit']) {
  test('launch from ' + mode + ' fits the same-tour upgrades before starting the next city', async () => {
    const {local, a} = garageTabs(), b = transitionDevice(local);
    b.app.mode = mode;
    b.run('Parts.applyMount = () => { app.fitted = Parts.lv("engine"); }');
    assert.ok(a.run("Parts.buy('slot', 'engine')"));
    // Transaction snapshots may observe the purchase, but not change a live race.
    assert.equal(b.cloud._payload().parts.engine.car, 1);
    assert.equal(b.run('Parts.lv("engine")'), 0);
    const load = b.run('launchDiveIntoCity()');
    assert.equal(b.app.fitted, 1);
    assert.equal(b.run('Parts.lv("engine")'), 1);
    b.app.ready(); await load;
  });
}

test('cloud garage merge keeps the highest shared and core levels from both tabs and the server', async () => {
  const store = {}, remote = device(store);
  remote.run('Parts.state.body.car = 1; Parts.state.core.car = 1; Parts.save()');
  await remote.login();
  const {local, a, b} = garageTabs(store);
  assert.ok(a.run("Parts.buy('core', 'car')"));
  assert.ok(a.run("Parts.buy('core', 'car')"));
  await b.login();
  assert.equal(store.data.parts.core.car, 2);
  assert.equal(store.data.parts.body.car, 1);
  assert.equal(device({}, local).run('Parts.state.core.car'), 2);
});

test('a plain new game drops the old garage and isolates the new one from an old tab', () => {
  const {a, b} = garageTabs();
  assert.ok(a.run("Parts.buy('slot', 'engine')"));
  b.run('resetProgressForNewGame()');
  assert.equal(b.cloud._payload().parts.engine.car, 0);
  b.win('london', 2);
  assert.ok(b.run("Parts.buy('core', 'bike')"));
  assert.equal(a.cloud._payload().parts.core.bike, 0);
});

test('story flags still load if a scene is checked before the tab pins its tour ID', () => {
  const local = new Map(), a = device({}, local);
  a.run("Story._mark('rings')");
  const b = device({}, local);
  b.run('Story.seenMap = null; CloudSave.newGameAt = undefined');
  assert.equal(b.run("Story.seen('rings')"), true);
});

for (const loggedIn of [false,true]) {
  test('journey upload includes another tab’s latest wins and losses, signed in = ' + loggedIn, async () => {
    const local = new Map(), store = {}, a = device(store, local), b = device(store, local);
    a.run('Journey.won(GLOBE_CITIES[1], false)');
    b.run('Journey.load()');
    if (loggedIn) await b.login();
    a.run('Journey.won(GLOBE_CITIES[3], false); Journey.lost("city-3")');
    if (!loggedIn) await b.login();
    else { b.cloud.markDirty(); assert.ok(await b.cloud.flush()); }
    assert.deepEqual(store.data.journey.order, ['city-1','city-3']);
    assert.equal(store.data.journey.mounts.car, 2);
    assert.equal(store.data.journey.losses['city-3'], 1);
  });
}

for (const signedIn of [false, true]) {
  for (const quiet of [false, true]) {
    test('explicit flush keeps journey activity after reload (' + (signedIn ? 'synced' : 'guest') + ', ' + (quiet ? 'quiet stored' : 'buffered') + ')', async () => {
      const local = new Map(), store = {}, a = device(store, local);
      if (signedIn) await a.login();
      driveJourney(a, 2);
      if (quiet) a.run('Journey.save(true)');
      assert.ok(await a.cloud.flush());
      const s = device({}, local).run('Journey.load()');
      assert.equal(s.rams, 2); assert.equal(s.sec, 2); assert.equal(s.ride.car, 2);
      if (signedIn) {
        assert.equal(store.data.journey.rams, 2);
        assert.equal(store.data.journey.sec, 2);
        assert.equal(store.data.journey.ride.car, 2);
      }
      assert.ok(await a.cloud.flush()); // repeated flush must not add a second copy
      assert.equal(device({}, local).run('Journey.load().rams'), 2);
      if (signedIn) assert.equal(store.data.journey.rams, 2);
    });
  }
}

test('offline explicit journey flush keeps local data and uploads on reconnect', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login(); driveJourney(a, 2);
  store.offline = true;
  assert.equal(await a.cloud.flush(), false);
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
  store.offline = false;
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
});

test('a newer cloud tour cannot inherit a late ram or road tick from the abandoned run', () => {
  const local = new Map(), a = device({}, local);
  driveJourney(a, 2);
  a.cloud._merge({newGameAt:123, journey:{rams:4, sec:4, ride:{bike:4}}});
  assert.ok(a.run('staleRun()'));
  // The asynchronous abandon callback has not run yet; the previous physics
  // frame may still deliver a ram or tick before it does.
  a.run('Journey.ram(); Journey.tick(1); Journey.save(true)');
  const s = device({}, local).run('Journey.load()');
  assert.equal(s.rams, 4); assert.equal(s.sec, 4);
  assert.deepEqual({...s.ride}, {bike:4});
});

test('a synced tab explicitly flushes a quiet journey save made in another tab', async () => {
  const store = {}, local = new Map(), a = device(store, local), b = device({}, local);
  await a.login();
  driveJourney(b, 2); b.run('Journey.save(true)');
  assert.ok(a.cloud.synced());
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.journey.rams, 2);
  assert.equal(store.data.journey.sec, 2);
  const rev = store.data.revision;
  assert.ok(await a.cloud.flush());
  assert.equal(store.data.revision, rev, 'unchanged explicit flush needs no extra cloud write');
});
for (const via of ['flight','start','retry']) {
  for (const timing of ['before','during']) {
    test(`${via} spawn observes same-tour purchases and earned perks ${timing} asset loading`, async () => {
      const {local,a}=garageTabs(), b=nextBuildDevice(local);
      b.app.mode=via==='start'?'globe':'stageClear';
      const earn=()=>{
        assert.ok(a.run("Parts.buy('slot','engine')"));
        assert.ok(a.run("Parts.buy('slot','body')"));
        a.run("SpecialStages.grant('hearts',1)");
        a.win('paris',2);a.run('savePbRecords()');
      };
      if(timing==='before') earn();
      const {p}=await beginBuild(b,via);
      assert.equal(b.app.builds,1);
      if(timing==='during') earn();
      b.app.ready();await p;
      assert.equal(b.app.spawned,1);
      assert.equal(b.app.spawnParts,4);
      assert.equal(b.app.spawnPerk,1);
      assert.equal(b.app.spawnConquests,3);
      assert.equal(b.app.fitted,1);
    });
  }
}
for(const via of ['flight','start','retry']) {
  for(const reset of ['tab','cloud']) {
    test(`${via} asset completion after ${reset} reset does not populate the old race`, async()=>{
      const {local,a}=garageTabs(),b=nextBuildDevice(local);
      b.app.mode=via==='start'?'globe':'stageClear';
      const {p}=await beginBuild(b,via);
      if(reset==='tab')a.run('resetProgressForNewGame()');
      else b.cloud._merge({newGameAt:123});
      b.app.ready();await p;
      assert.ok(!b.app.spawned);
    });
  }
}
test('automatic flight with no intervening purchase still builds once',async()=>{
  const d=nextBuildDevice(new Map());
  const {p}=await beginBuild(d,'flight');
  d.app.ready();await p;
  assert.equal(d.app.spawned,1);assert.equal(d.app.spawnParts,0);
});

// ---------------------------------------------------------------------------
// TourScope: late work belongs to the tour and run it was started in.
test('TourScope drops run timers on a new run and everything on a new tour', async () => {
  const d = device({});
  d.run(`
    app.fired = [];
    TourScope.later(() => app.fired.push('run-old'), 5, 'run');
    TourScope.later(() => app.fired.push('tour-kept'), 5);
    TourScope.newRun();
    TourScope.later(() => app.fired.push('run-new'), 5, 'run');
  `);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([...d.app.fired].sort(), ['run-new', 'tour-kept']);
  d.run(`
    app.fired = [];
    TourScope.later(() => app.fired.push('tour-old'), 5);
    resetProgressForNewGame();
    TourScope.later(() => app.fired.push('tour-new'), 5);
  `);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([...d.app.fired], ['tour-new']);
});

test('TourScope.bind ignores a promise callback from an older tour, also one adopted from the cloud', async () => {
  const d = device({});
  d.run(`
    app.got = [];
    var oldCb = TourScope.bind(v => app.got.push(v));
    var runCb = TourScope.bind(v => app.got.push('run:' + v), 'run');
    TourScope.newRun();
  `);
  d.run(`runCb(1); oldCb(1)`);
  d.run(`resetProgressForNewGame(currentTourId() + 1000); oldCb(2)`);
  assert.deepEqual([...d.app.got], [1]);
});

test('one-tour state registered with TourScope.onReset is cleared by every new tour', () => {
  const d = device({});
  d.run(`app.streak = {seoul: 3}; TourScope.onReset(() => { app.streak = {}; })`);
  d.run('resetProgressForNewGame()');
  assert.deepEqual({...d.app.streak}, {});
  d.run(`app.streak = {tokyo: 2}; resetProgressForNewGame(currentTourId() + 5)`);
  assert.deepEqual({...d.app.streak}, {});
});

test('TourScope.cancel stops a timer and forgets it', async () => {
  const d = device({});
  d.run(`app.n = 0; var h = TourScope.later(() => app.n++, 5); TourScope.cancel(h)`);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(d.app.n, 0);
  assert.equal(d.run('TourScope._timers.size'), 0);
});

// An async flow that goes on after an await must go through a TourScope task, which ends the flow
// once its run, tour or page scope (or its own condition) is gone. A raw await with work after it
// needs a hand-written "if (!valid()) return;" after every step, and the step without one is the
// next stale-scene bug. The raw awaits that exist today are counted: storage and cloud I/O with
// their own session checks (05h, WinClips), boot-time loaders, network reads inside loaders, and
// awaits that end their function (await launchDiveIntoCity(); return). Counts may go down, never up.
test('async game flows await through TourScope tasks', () => {
  const limits = {
    '02_wasm_and_audio': 1, '03_textures_globe_mascots': 2, '05_openworld_signs_agents_items': 2,
    '05f_live_atmosphere_and_transit': 2, '05g_flow_voice_tension': 5, '05h_cloud_save': 12,
    '05zc_campaign': 6, '06_live_api_gameloop_bootstrap': 8
  };
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const file = name.slice(0, -3), code = src(file);
    const raw = (code.match(/\bawait (?!task\.(until|wait)\()(?=[\w(\[])/g) || []).length, limit = limits[file] || 0;
    assert.ok(raw <= limit, `${file}: ${raw} raw awaits (limit ${limit}). In a game flow, make a task, const task = TourScope.task('run' | 'tour' | 'page', () => stillWanted), and await task.until(promise) / task.wait(ms).`);
  }
});

// A flow's task ends it at its own boundary: nothing after the await runs once the run is left.
test('a TourScope task ends its flow at the run boundary, and only there', async () => {
  const d = device({});
  d.run(`
    app.steps = []; app.still = true;
    app.gate = new Promise((r) => { app.open = r; });
    app.flow = async (tag, scope, still) => {
      const task = TourScope.task(scope, still);
      try { await task.until(Promise.resolve()); app.steps.push(tag + ':1'); await task.until(app.gate); app.steps.push(tag + ':2'); }
      catch (e) { app.steps.push(tag + (TourScope.ended(e) ? ':ended' : ':error')); }
    };
    app.flows = Promise.all([app.flow('run', 'run'), app.flow('tour', 'tour'), app.flow('cond', 'tour', () => app.still)]);
  `);
  await new Promise(r => setImmediate(r));
  d.run('TourScope.newRun(); app.still = false; app.open()');
  await d.app.flows;
  assert.deepEqual([...d.app.steps].sort(), ['cond:1', 'cond:ended', 'run:1', 'run:ended', 'tour:1', 'tour:2']);
  assert.throws(() => d.run("TourScope.task('forever')"), /scope must be run, tour or page/);
});

// Lifetimes behave as declared.
test('run, tour and page timers end exactly at their own boundaries', async () => {
  const d = device({});
  d.run(`app.fired = [];
    for (const scope of ['run', 'tour', 'page']) TourScope.later(() => app.fired.push('A-' + scope), 5, scope);
    TourScope.newRun();
    for (const scope of ['run', 'tour', 'page']) TourScope.later(() => app.fired.push('B-' + scope), 5, scope);
    resetProgressForNewGame();`);
  await new Promise(r => setTimeout(r, 30));
  // The new run ended A-run; the new tour ended A-tour, B-run and B-tour. Page timers stay.
  assert.deepEqual([...d.app.fired].sort(), ['A-page', 'B-page']);
  d.run(`app.ticks = 0; app.iv = TourScope.every(() => { app.ticks++; }, 2, 'run');`);
  await new Promise(r => setTimeout(r, 15));
  d.run('TourScope.newRun(); app.after = app.ticks;');
  await new Promise(r => setTimeout(r, 15));
  assert.ok(d.app.ticks > 0 && d.app.ticks === d.app.after, 'an interval stops at its boundary');
  d.run(`app.fired = []; TourScope.later(() => app.fired.push('C-tour'), 5, 'tour'); TourScope.newRun();`);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual([...d.app.fired], ['C-tour'], 'a tour timer outlives a run boundary');
  assert.throws(() => d.run("TourScope.later(() => {}, 1, 'forever')"), /scope must be run, tour or page/);
});

// Tab ownership is asked, not cached: code outside TabLock must call TabLock.check() (or canWrite),
// which reads the current owner, instead of the TabLock.inactive flag, which lags behind a takeover
// until the storage event arrives.
test('code outside TabLock asks TabLock.check() instead of reading a cached flag', () => {
  const dir = path.resolve(QA, '../../src');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    let code = src(name.slice(0, -3));
    const a = code.indexOf('const TabLock = {');
    if (a >= 0) code = code.slice(0, a) + code.slice(code.indexOf('\n    };', a));
    assert.ok(!/TabLock\.inactive/.test(code), `${name}: read TabLock.check() (current owner) instead of TabLock.inactive`);
  }
});
for (const retry of [false,true]) {
  test('cloud new tour unlocks flight before old network reply, retry='+retry,async()=>{
    const d=transitionDevice();
    d.run('fly()');
    const oldResolve=d.app.ready;
    if(retry) d.run("StageTransit.requestAbort('retry')");
    d.cloud._merge({newGameAt:123});
    await new Promise(r=>setImmediate(r));
    assert.equal(d.run('StageTransit.active'),false);
    assert.equal(d.app.mode,'globe');
    const next=d.run('launchDiveIntoCity()');
    const newResolve=d.app.ready;
    assert.notEqual(newResolve,oldResolve);
    oldResolve(); await new Promise(r=>setImmediate(r));
    assert.equal(d.app.cityLoading,true);
    assert.equal(d.app.lines,0);
    assert.equal(d.run('StageTransit.built'),false);
    newResolve(); await next;
    assert.equal(d.app.mode,'diving');
    assert.equal(d.app.runTour,123);
    assert.equal(d.app.builds,2);
  });
}

// An incomplete or malformed recap must never abort settlement or poison
// the other device's valid statistics. Journey.snapshot owns all three sources.
for (const source of ['disk', 'memory', 'cloud']) {
  for (const [name, damaged] of [
    ['non-array order', {order: {'0':'city-2'}, mounts:{car:2}, rams:3}],
    ['invalid mixed entries', {order:['city-2',null,17,{},'city-2'], mounts:{car:2,bike:'bad'}, ride:{car:5,bike:-1}, losses:{'city-2':1,'city-3':'bad'}, rides:{'city-2':'bike','city-3':{}}, clutch:{id:'city-2',left:'bad'}, rams:3, sec:'bad'}],
    ['non-map counters', {order:['city-2'], mounts:'bad', ride:[7], losses:42, rides:[], clutch:3, rams:3, sec:-1}],
  ]) test('journey schema recovery: ' + source + ' / ' + name, () => {
    const local = new Map(), d = device({}, local);
    // A valid saved record from the current tour is merged with the damaged one.
    d.run('app.timeLeft=8; Journey.won(GLOBE_CITIES[1], false); Journey.lost("city-1")');
    if (source === 'disk') {
      local.set('globerun_journey_v1', JSON.stringify(damaged));
    } else if (source === 'memory') {
      d.run('Journey.s=' + JSON.stringify(damaged));
    } else {
      d.cloud._merge({journey:damaged});
    }
    d.run('Journey.tick(1); Journey.ram(); app.timeLeft=2; Journey.won(GLOBE_CITIES[0], false); Journey.lost("city-0"); Journey.flushPending()');
    const fresh = device({}, local), s = fresh.run('Journey.load()');
    assert.ok(s.order.includes('city-0'));
    assert.equal(s.order.includes('city-2'), name !== 'non-array order');
    assert.ok(s.order.every(id => typeof id === 'string'));
    assert.equal(new Set(s.order).size,s.order.length);
    assert.ok(s.mounts.car >= 2);
    assert.equal(s.rams,4);
    assert.ok(Number.isFinite(s.sec) && s.sec >= 1);
    assert.equal(s.clutch.id,'city-0');
    assert.equal(s.clutch.left,2);
    assert.equal(s.losses['city-0'],1);
    assert.equal(s.losses['city-1'],1);
    for (const k of ['mounts','ride','losses']) {
      assert.ok(Object.values(s[k]).every(v => Number.isFinite(v) && v >= 0));
      assert.ok(!Object.hasOwn(s[k],'0'));
    }
    assert.ok(Object.values(s.rides).every(v => typeof v === 'string'));
  });
}

for (const [label, remoteTour] of [['older', 100], ['equal', 200], ['newer', 300]]) {
  test('journey schema recovery: ' + label + ' cloud tour with offline and reload', async () => {
    const store = {}, local = new Map(), a = device(store, local);
    a.run('resetProgressForNewGame(200); app.timeLeft=8; Journey.won(GLOBE_CITIES[1],false)');
    await a.login();
    store.offline = true;
    driveJourney(a, 2);
    assert.equal(await a.cloud.flush(),false);
    store.offline = false;
    // Another device uploads a partial legacy document alongside intact statistics.
    store.data = {...store.data, revision:store.data.revision+1, newGameAt:remoteTour,
      journey:{order:'city-3', mounts:{bike:4}, ride:{bike:6}, losses:{'city-3':2}, clutch:{id:'city-3',left:'bad'}, rams:5, sec:6}};
    a.cloud.markDirty();
    assert.ok(await a.cloud.flush());
    const s = device({}, local).run('Journey.load()');
    assert.equal(s.order.includes('city-1'), label !== 'newer');
    assert.equal(s.mounts.bike, label === 'older' ? undefined : 4);
    assert.equal(s.rams,label === 'older' ? 2 : 5);
    assert.equal(s.clutch?.left,label === 'newer' ? undefined : 8);
    assert.equal(store.data.journey.rams,s.rams);
    assert.ok(await a.cloud.flush());
    assert.equal(device({},local).run('Journey.load().rams'),s.rams);
  });
}

const onCar = (n) => ({ car: n, bike: 0, hippo: 0, dino: 0 });
// Parts owns the persisted level schema. A corrupt entry must not poison the
// price ledger or erase valid upgrades, regardless of which device supplied it.
for (const [label, invalid] of [
  ['non-numeric', 'bad'], ['out-of-range', 9], ['fractional', 1.5],
  ['negative', -1], ['boolean', true], ['object', {}], ['array', [3]], ['null', null]
]) {
  test('garage schema: boot ignores '+label+' levels but retains valid siblings', () => {
    const local = new Map([['globerun_parts_v1', JSON.stringify({
      engine: {car: invalid}, body: {car: 2, retired: 1}, ram: {car: 1}, retired: 3,
      core: {car: invalid, bike: 2, retired: 2}
    })]]);
    const d = device({}, local);
    assert.deepEqual(JSON.parse(d.run('JSON.stringify(Parts.state)')), {
      engine:onCar(0), body:onCar(2), ram:onCar(1), core:{car:0,bike:2,hippo:0,dino:0}
    });
    d.win('seoul', 20);
    assert.equal(d.run('Parts.spent()'), 13);
    assert.equal(d.run('Parts.balance()'), 7);
  });
  test('garage schema: same-tour snapshot ignores '+label+' remote and tab levels', () => {
    const local = new Map(), d = device({}, local);
    d.run('Parts.state.engine.car = 2; Parts.state.core.car=1; Parts.state.core.bike=1');
    local.set('globerun_parts_v1', JSON.stringify({engine:{car:invalid}, ram:{car:1}, core:{car:invalid,bike:2}}));
    const remote = {engine:invalid,body:{car:1},core:{car:invalid,hippo:1}};
    const next = JSON.parse(d.run('JSON.stringify(Parts.snapshot('+JSON.stringify(remote)+'))'));
    assert.deepEqual(next, {engine:onCar(2),body:onCar(1),ram:onCar(1),core:{car:1,bike:2,hippo:1,dino:0}});
    assert.equal(d.run('Parts.state.body.car'), 0, 'snapshot does not alter a live mount');
    d.run('Parts.merge('+JSON.stringify(remote)+')');
    assert.deepEqual(JSON.parse(local.get('globerun_parts_v1')), next);
    assert.equal(d.run('Parts.spent()'),19);
  });
}

test('garage schema: legacy numeric levels are normalized, not concatenated on purchase', () => {
  const local = new Map([['globerun_save_v', '1'], ['globerun_parts_v1', '{"engine":"2","core":{"bike":"1"}}']]);
  const d = device({}, local);
  d.app.mountId = 'bike';   // where the levels of an older save went: the one ride with a core
  assert.equal(d.run('Parts.lv("engine")'), 2);
  assert.equal(d.run('Parts.core("bike")'), 1);
  assert.equal(d.run('Parts.spent()'), 7);
  d.win('seoul',20); d.run('Trophies.checkState=()=>{}; savePbRecords()');
  assert.ok(d.run("Parts.buy('slot','engine',2)"));
  assert.equal(d.run('Parts.lv("engine")'), 3);
  assert.equal(d.run('Parts.spent()'), 11);
});

// Tour identity crosses a string-valued localStorage boundary and the
// Firestore document. Only a valid, canonical ID can label scoped progress.
for (const id of [90,100,200,'90','100','200',undefined]) {
  test('tour identity round trip on login, same-tour second tab and reload: '+JSON.stringify(id), async()=>{
    const expected=Math.max(100,Number(id)||0);
    const store={data:{revision:3,newGameAt:id,cleared:{remote:true},stars:{remote:3},records:{best:24}}};
    const local=new Map([['globerun_newgame_at','100']]);
    const a=device(store,local);
    a.win('local',2);a.app.records.best=30;a.run('savePbRecords()');
    await a.login();
    assert.equal(a.cloud.synced(),true);
    assert.equal(a.cloud.newGameAt,expected,'pinned tour must be numeric on every device');
    assert.equal(a.app.records.best,24,'lifetime best survives every tour comparison');
    assert.equal(!!a.app.clearedRegions.local,expected===100);
    assert.equal(!!a.app.clearedRegions.remote,Number(id)>=100);
    const b=device(store,local);
    assert.equal(b.cloud.newGameAt,expected);
    b.win('second',1);b.run('savePbRecords()');
    a.win('third',2);
    assert.equal(await a.cloud.flush(),true);
    assert.equal(store.data.newGameAt,expected);
    assert.equal(store.data.stars.second,1,'the same-tour second tab is included in the next upload');
    const reopened=device(store,local);await reopened.login();
    assert.equal(reopened.cloud.newGameAt,expected);
    assert.equal(reopened.app.cityStars.third,2);
    assert.equal(reopened.app.cityStars.second,1);
    assert.equal(reopened.app.records.best,24);
  });
}

for (const bad of [true,[],[200], 'invalid','1e3',1.5,Infinity,Number.MAX_SAFE_INTEGER+1]) {
  test('unidentifiable cloud tour never overwrites either save: '+String(bad)+' / '+typeof bad, async()=>{
    const remote={revision:2,newGameAt:bad,cleared:{remote:true},stars:{remote:3},records:{best:24}};
    const store={data:structuredClone(remote),offline:true};
    const local=new Map([['globerun_newgame_at','100']]);
    const a=device(store,local);
    a.win('local',2);a.app.records.best=30;a.run('savePbRecords()');
    await a.login();assert.equal(a.cloud.synced(),false);
    store.offline=false;
    assert.equal(await a.cloud.flush(),false,'an ambiguous tour cannot be admitted on reconnect');
    assert.deepEqual(store.data,remote,'do not overwrite unknown remote progress');
    assert.equal(a.cloud.newGameAt,100);
    assert.deepEqual({...a.app.cityStars},{local:2});
    assert.equal(JSON.parse(local.get('globerun_stars_v1')).local,2);
    assert.equal(a.app.records.best,30,'reject before applying even a partial snapshot');
    // A repaired remote ID can resume normal sync without losing either record.
    store.data={...remote,newGameAt:100,revision:3};
    assert.equal(await a.cloud.flush(),true);
    assert.deepEqual(store.data.stars,{local:2,remote:3});
    assert.equal(store.data.records.best,24);
    assert.equal(device(store,local).cloud.newGameAt,100);
  });
}
// A revision is monotonically increasing only for the lifetime of a document.
// A deleted/restored player document can reach the same revision again while
// another device is offline. Its actual snapshot must still participate in merging.
for (const [label,remoteId] of [['older',99],['equal',100],['newer',101]]) {
  for (const offline of [false,true]) {
    test('recreated cloud document with reused revision: '+label+' / offline='+offline, async () => {
      const store={}, a=device(store,new Map([['globerun_newgame_at','100']]));
      await a.login(); a.win('local',2); a.app.records.localBest=32; assert.equal(await a.cloud.flush(),true);
      const originalRevision=store.data.revision;
      // Recreate the document from a second device and let the normal write
      // path advance to the revision the first device last acknowledged.
      delete store.data;
      const b=device(store,new Map([['globerun_newgame_at',String(remoteId)]]));
      await b.login(); b.win('remote',3); b.app.records.remoteBest=25;
      assert.equal(await b.cloud.flush(),true); assert.equal(store.data.revision,originalRevision);
      a.win('late',1);
      if(offline) {store.offline=true; assert.equal(await a.cloud.flush(),false); store.offline=false;}
      assert.equal(await a.cloud.flush(),true);
      assert.equal(store.data.newGameAt,Math.max(100,remoteId));
      assert.deepEqual(store.data.stars,remoteId===101?{remote:3}:remoteId===100?{local:2,late:1,remote:3}:{local:2,late:1});
      assert.deepEqual(store.data.records,{localBest:32,remoteBest:25});
      const reopen=device(store); await reopen.login();
      assert.deepEqual({...reopen.app.cityStars},store.data.stars);
      assert.deepEqual({...reopen.app.records},store.data.records);
    });
  }
}

test('known cloud snapshot is still safe after a local new tour and reordered Firestore fields',async()=>{
  const store={}, a=device(store,new Map([['globerun_newgame_at','100']]));
  await a.login(); a.win('city-0',3); assert.equal(await a.cloud.flush(),true);
  const original=store.data.revision;
  let merges=0; const merge=a.cloud._merge.bind(a.cloud); a.cloud._merge=d=>{merges++;return merge(d);};
  // Firestore read-back may reorder map keys and returns updatedAt as a timestamp.
  store.data=Object.fromEntries(Object.entries(store.data).reverse()); store.data.updatedAt={seconds:123,nanoseconds:456};
  a.finishTour(); assert.equal(await a.cloud.flush(),true);
  assert.equal(merges,0); assert.equal(store.data.revision,original+1);
  assert.ok(store.data.newGameAt>100); assert.deepEqual(store.data.stars,{});
});

test('a known cloud revision still needs a valid owning tour ID',async()=>{
  const local=new Map([['globerun_newgame_at','100']]),store={};
  const a=device(store,local);await a.login();assert.equal(a.cloud.synced(),true);
  const remote={...store.data,newGameAt:'invalid',cleared:{remote:true},stars:{remote:3}};
  store.data=structuredClone(remote); // malformed document, revision unchanged
  a.win('local',2);
  assert.equal(await a.cloud.flush(),false);
  assert.deepEqual(store.data,remote);
  assert.equal(a.cloud.newGameAt,100);
});

for(const [raw,expected] of [['0',0],['123',123],['123junk',0],['1e3',0],['-1',0],['9007199254740992',0]]) {
  test('local tour identity parser is shared before and after pinning: '+raw,()=>{
    const local=new Map([['globerun_newgame_at',raw]]),d=device({},local);
    assert.equal(d.cloud.newGameAt,expected);
    d.cloud.newGameAt=undefined;
    assert.equal(d.run('currentTourId()'),expected);
  });
}

for (const tour of ['older','equal','newer']) {
  for (const recovery of ['online','offline then retry']) {
    test('core progress validates each incoming field during '+tour+' tour / '+recovery, async () => {
      const store={}, local=new Map([['globerun_newgame_at','100']]), a=device(store,local);
      a.win('seoul',3); a.app.records.seoul__car=30;
      a.run('savePbRecords()');
      store.data={revision:1,newGameAt:{older:99,equal:100,newer:101}[tour],
        cleared:{tokyo:true,paris:'false',rome:[]},
        stars:{tokyo:2,seoul:'not a number',paris:999,rome:1.5},
        records:{tokyo__car:20,seoul__car:true,paris__car:[1],rome__car:'2'}};
      store.offline=recovery!=='online';
      await a.login();
      if (store.offline) {
        assert.equal(a.cloud.synced(),false); assert.equal(a.app.cityStars.seoul,3);
        store.offline=false; assert.equal(await a.cloud.flush(),true);
      }
      const expectedCleared=tour==='older'?{seoul:true}:tour==='equal'?{seoul:true,tokyo:true}:{tokyo:true};
      const expectedStars=tour==='older'?{seoul:3}:tour==='equal'?{seoul:3,tokyo:2}:{tokyo:2};
      assert.deepEqual(store.data.cleared,expectedCleared);
      assert.deepEqual(store.data.stars,expectedStars);
      assert.deepEqual(store.data.records,{seoul__car:30,tokyo__car:20});
      const fresh=device(store); await fresh.login();
      assert.deepEqual({...fresh.app.records},{seoul__car:30,tokyo__car:20});
      assert.deepEqual({...fresh.app.cityStars},expectedStars);
      assert.equal(fresh.run('Parts.earned()'),Object.values(expectedStars).reduce((a,b)=>a+b,0));
    });
  }
}

for(const shape of ['array','scalar','valid']) {
  test('core progress refresh and cloud payload share map validation: '+shape,async()=>{
    const local=new Map([['globerun_newgame_at','100']]), store={}, a=device(store,local), b=device(store,local);
    a.win('seoul',3); a.app.records.seoul__car=30; a.run('savePbRecords()');
    const other=shape==='array' ? ['[1]','[true]','[3]'] : shape==='scalar' ? ['"7"','true','"3"'] : ['{"tokyo__car":20}','{"tokyo":true}','{"tokyo":2}'];
    ['globerun_boss_records_v7','globerun_cleared_v7','globerun_stars_v1'].forEach((key,i)=>local.set(key,other[i]));
    // B's acquisition of local progress and A's outgoing payload must agree,
    // even if the stored fields changed since they were opened.
    b.run('refreshStoredTourProgress()');
    const valid=shape==='valid';
    assert.deepEqual({...b.app.records},valid?{tokyo__car:20}:{});
    assert.deepEqual({...b.app.clearedRegions},valid?{tokyo:true}:{});
    assert.deepEqual({...b.app.cityStars},valid?{tokyo:2}:{});
    await a.login();
    assert.deepEqual(store.data.records,valid?{seoul__car:30,tokyo__car:20}:{seoul__car:30});
    assert.deepEqual(store.data.cleared,valid?{seoul:true,tokyo:true}:{seoul:true});
    assert.deepEqual(store.data.stars,valid?{seoul:3,tokyo:2}:{seoul:3});
  });
}

test('a save made before versioning is stamped as version 1 and kept as the backup', () => {
  const d = saveStoreDevice([['globerun_cleared_v7', '{"a":1}'], ['globerun_lang_v6', 'en'], ['globerun_tab_owner', '{"id":"x"}']]);
  assert.equal(d.SaveStore.stored, 1);
  assert.equal(d.m.get('globerun_save_v'), String(d.SaveStore.VERSION));
  const b = JSON.parse(d.m.get('globerun_save_backup'));
  assert.deepEqual(Object.keys(b.data), ['globerun_cleared_v7', 'globerun_lang_v6'], 'game data only: not the tab claim, the stamp or the backup');
  assert.equal(b.data.globerun_cleared_v7, '{"a":1}');
});

test('a value cut off mid-write is put back from the same tour\'s backup, and only then', () => {
  const backup = (tour) => JSON.stringify({ v: 1, at: 1, data: Object.assign({ globerun_cleared_v7: '{"a":1}', globerun_parts_v1: '{"p":2}' }, tour ? { globerun_newgame_at: tour } : {}) });
  let d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_newgame_at', '5'], ['globerun_cleared_v7', '{"a":1,"b'], ['globerun_save_backup', backup('5')]]);
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1}', 'restored');
  assert.ok(!d.m.has('globerun_parts_v1'), 'a value that is missing (New Game removed it) is not filled in');
  assert.deepEqual([...d.SaveStore.repaired], ['globerun_cleared_v7']);
  d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_newgame_at', '9'], ['globerun_cleared_v7', '[1,2'], ['globerun_save_backup', backup('5')]]);
  assert.ok(!d.m.has('globerun_cleared_v7'), 'a backup from another tour is not used: the broken value is dropped');
  d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_cleared_v7', '{bad'], ['globerun_lang_v6', 'en']]);
  assert.ok(!d.m.has('globerun_cleared_v7') && d.m.get('globerun_lang_v6') === 'en', 'no backup: only the broken value goes');
});

// SaveStore's same-tour backup is the only recovery owner on boot.
for (const [name, key, current, previous, tour, expected, repair] of [
  ['empty progress map', 'globerun_cleared_v7', '', '{"seoul":true}', '5', '{"seoul":true}', true],
  ['whitespace-only records', 'globerun_boss_records_v7', '   ', '{"seoul":12}', '5', '{"seoul":12}', true],
  ['invalid prefix in star map', 'globerun_stars_v1', 'broken', '{"seoul":3}', '5', '{"seoul":3}', true],
  ['invalid prefix in story queue', 'globerun_tourstory_v1', 'tr', '[{"city":"seoul"}]', '5', '[{"city":"seoul"}]', true],
  ['other tour cannot resurrect a map', 'globerun_cleared_v7', '', '{"seoul":true}', '6', undefined, true],
  ['intentionally removed map', 'globerun_cleared_v7', null, '{"seoul":true}', '5', undefined, false],
  ['valid newer local map', 'globerun_cleared_v7', '{"tokyo":true}', '{"seoul":true}', '5', '{"tokyo":true}', false],
  ['plain language setting', 'globerun_lang_v6', 'en', 'ko', '5', 'en', false],
  ['plain number setting', 'globerun_clears', '3', '2', '5', '3', false],
  // The save schema declares cleared_v7 as JSON, so an empty value is damage even when the backup is
  // unusable too: it goes, as a broken value with no backup does (it reads as no cities either way).
  ['declared JSON key with an unusable backup', 'globerun_cleared_v7', '', '{bad', '5', undefined, true],
]) {
  test('SaveStore structured backup recovery: ' + name, () => {
    const entries = [['globerun_save_v','1'], ['globerun_newgame_at',tour],
      ['globerun_save_backup', JSON.stringify({ v:1, data:{ globerun_newgame_at:'5', [key]:previous } })]];
    if (current !== null) entries.push([key,current]);
    const d = saveStoreDevice(entries);
    assert.equal(d.m.get(key), expected);
    assert.equal(JSON.parse(d.m.get('globerun_save_backup')).data[key], expected, 'next backup must preserve the repaired value too');
    assert.equal(d.SaveStore.repaired.includes(key), repair);
  });
}

test('a save from a newer version of the game is never changed, and nothing is saved over it', () => {
  const d = saveStoreDevice([['globerun_save_v', '99'], ['globerun_cleared_v7', '{"a":1']]);
  assert.equal(d.SaveStore.readOnly, true);
  assert.equal(d.m.get('globerun_save_v'), '99');
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1', 'not repaired either');
  assert.ok(!d.m.has('globerun_save_backup'));
  assert.equal(d.TabLock.canWrite(), false);
  d.ls.setItem('globerun_cleared_v7', '{}');
  assert.equal(d.m.get('globerun_cleared_v7'), '{"a":1', 'game-data writes are refused');
  assert.equal(d.SaveStore.cloudDoc({ v: 100, cleared: {} }), null, 'nor is a newer cloud copy merged');
  assert.equal(d.SaveStore.newerCloud({ v: 100 }), true);
});

test('an older save is upgraded one step at a time, in order, then stamped', () => {
  const steps = [];
  const d = saveStoreDevice([['globerun_save_v', '1'], ['globerun_x_v1', '{"n":1}']],
    "SaveStore.VERSION = 3; SaveStore.MIGRATIONS = { 2: (s) => { steps.push(2); s.set('globerun_x_v1', '{\"n\":2}'); }, 3: (s) => { steps.push(3); s.set('globerun_y', s.get('globerun_x_v1')); } }; const steps = []; SaveStore._steps = steps;");
  assert.deepEqual([...d.SaveStore._steps], [2, 3]);
  assert.equal(d.m.get('globerun_save_v'), '3');
  assert.equal(d.m.get('globerun_y'), '{"n":2}');
  d.SaveStore.CLOUD_MIGRATIONS = { 3: (doc) => Object.assign({}, doc, { up: true }) };
  assert.equal(d.SaveStore.cloudDoc({ v: 2 }).up, true, 'an older cloud copy is upgraded before it is merged');
  assert.equal(d.SaveStore.cloudDoc({ v: 3 }).up, undefined);
});

test('the cloud copy carries the save version; a newer one is not merged and not written over', () => {
  const cs = src('05h_cloud_save');
  assert.match(section(cs, '      _payload() {', 'updatedAt:'), /v: SaveStore\.VERSION,/);
  assert.match(section(cs, '      _merge(d) {', 'if (!d) return;'), /d = SaveStore\.cloudDoc\(d\);/);
  assert.match(section(cs, '      async _commit(session) {', 'tx.set(ref'), /if \(SaveStore\.newerCloud\(remote\)\) throw new Error\('newer_save'\);/);
  assert.match(cs, /else \{ SaveStore\.open\(\); TabLock\.captureBootSnapshot\(\); \}/, 'settled before any module reads, and before the boot snapshot');
});

// Rule 12: the declared container shape and scope control backup recovery,
// even if the broken value still happens to be syntactically valid JSON.
for (const [name, key, current, previous, tour, expected, repaired] of [
  ['cleared array', 'globerun_cleared_v7', '[]', '{"seoul-gwanghwamun":true}', '5', '{"seoul-gwanghwamun":true}', true],
  ['star scalar', 'globerun_stars_v1', '42', '{"seoul-gwanghwamun":3}', '5', '{"seoul-gwanghwamun":3}', true],
  ['parts null', 'globerun_parts_v1', 'null', '{"engine":{"car":2}}', '5', '{"engine":{"car":2}}', true],
  ['special boolean', 'globerun_special_v1', 'false', '{"done":{"bonus-escape":true}}', '5', '{"done":{"bonus-escape":true}}', true],
  ['story string', 'globerun_story_v1', '"opening"', '{"opening":1}', '5', '{"opening":1}', true],
  ['journey array', 'globerun_journey_v1', '[]', '{"rams":3}', '5', '{"rams":3}', true],
  ['mode scalar', 'globerun_mode_v1', '0', '{"id":"hard","picked":true}', '5', '{"id":"hard","picked":true}', true],
  ['radio queue object', 'globerun_tourstory_v1', '{}', '[3,7]', '5', '[3,7]', true],
  ['lifetime records after new tour', 'globerun_boss_records_v7', '{bad', '{"seoul-gwanghwamun__car":42}', '6', '{"seoul-gwanghwamun__car":42}', true],
  ['lifetime trophies after new tour', 'globerun_trophies_v1', 'null', '{"first":123}', '6', '{"first":123}', true],
  ['lifetime pace after new tour', 'globerun_pace_v1', '[]', '{"seoul-gwanghwamun__car":{"hp":[1000,500,0]}}', '6', '{"seoul-gwanghwamun__car":{"hp":[1000,500,0]}}', true],
  ['lifetime hints after new tour', 'globerun_hints', 'broken', '{"dash":1}', '6', '{"dash":1}', true],
  ['mode carries only lifetime marks from another tour', 'globerun_mode_v1', 'null', '{"id":"hard","picked":true,"tourMin":"hard","lastClear":"hard","cleared":{"hard":2}}', '6', '{"cleared":{"hard":2}}', true],
  ['other tour mode without lifetime marks', 'globerun_mode_v1', 'null', '{"id":"hard","picked":true}', '6', undefined, true],
  ['other tour progress never restored', 'globerun_cleared_v7', 'null', '{"seoul-gwanghwamun":true}', '6', undefined, true],
  ['wrong-shaped backup is not restored', 'globerun_parts_v1', '{bad', '[]', '5', undefined, true],
  ['missing lifetime key stays missing', 'globerun_hints', null, '{"dash":1}', '6', undefined, false],
  ['intentionally emptied radio queue', 'globerun_tourstory_v1', '[]', '[3,7]', '5', '[]', false],
  ['intentionally emptied map', 'globerun_cleared_v7', '{}', '{"seoul-gwanghwamun":true}', '5', '{}', false],
  ['device language unchanged', 'globerun_lang_v6', 'en', 'ko', '6', 'en', false],
]) {
  test('SaveStore backup schema and scope: ' + name, () => {
    const entries = [['globerun_save_v','1'], ['globerun_newgame_at',tour],
      ['globerun_save_backup', JSON.stringify({ v:1, data:{ globerun_newgame_at:'5', [key]:previous } })]];
    if (current !== null) entries.push([key,current]);
    const d = saveStoreDevice(entries);
    assert.equal(d.m.get(key), expected);
    assert.equal(JSON.parse(d.m.get('globerun_save_backup')).data[key], expected);
    assert.equal(d.SaveStore.repaired.includes(key), repaired);
    // Reload after the boot backup is replaced, not just the first recovered read.
    const again = saveStoreDevice([...d.m]);
    assert.equal(again.m.get(key), expected);
  });
}



// Rule 12: read, replace and remove a tour value only for the stored tour.
// A lower local ID can happen when a reset/adoption's ID write fails.
for (const [label, storedTour] of [['older', 99], ['equal', 100], ['newer', 101]]) {
  test('SaveStore tour mutation ownership: ' + label, () => {
    const local = new Map([['globerun_newgame_at','100']]);
    const d = device({}, local);
    local.set('globerun_newgame_at', String(storedTour));
    const keys = Array.from(d.run("Object.keys(SaveStore.SCHEMA).filter(k=>SaveStore.SCHEMA[k].scope==='tour')"));
    for (const key of keys) {
      local.set(key, 'original');
      const written = d.run('SaveStore.write(' + JSON.stringify(key) + ', "replacement")');
      assert.equal(written, storedTour === 100, key + ' write admission');
      if (storedTour !== 100) assert.equal(local.get(key), 'original', key + ' foreign value untouched');
      local.set(key, 'original');
      d.run('SaveStore.drop(' + JSON.stringify(key) + ')');
      assert.equal(local.has(key), storedTour !== 100, key + ' drop admission');
    }
    assert.equal(d.run('SaveStore.write(ProgressMaps.KEYS.records, {"seoul__car": 10})'), true);
    assert.equal(local.get('globerun_boss_records_v7'), '{"seoul__car":10}', 'lifetime records still save');
  });
}

// Rule 12: Story's join is the typed boundary for every scene flag. Only
// canonical completed flags (1/true) may suppress the first viewing.
for (const [source, remoteTour] of [['local', 100], ['cloud', 99], ['cloud', 100], ['cloud', 101]]) {
  for (const [label, invalid] of [['string false', 'false'], ['string true', 'true'], ['number 2', 2], ['negative', -1], ['object', {}], ['array', []]]) {
    test('story flags reject malformed completion: ' + source + '/' + remoteTour + '/' + label, () => {
      const local = new Map([['globerun_newgame_at', '100']]);
      const names = ['opening','rings','grandprix','escape','escape_after','final','ending'];
      for (let i=0; i<names.length; i++) {
        const valid = names[(i+1)%names.length], target = names[i];
        local.delete('globerun_story_v1');
        const story = {[target]:invalid,[valid]:i%2 ? true : 1};
        if (source === 'local') local.set('globerun_story_v1', JSON.stringify(story));
        const d = device({}, local);
        if (source === 'cloud') {
          // Distinct devices with old/current/new save IDs.
          d.cloud._merge({newGameAt: remoteTour, story});
        }
        assert.equal(d.run('Story.seen('+JSON.stringify(target)+')'), false, target+' must not be falsely completed');
        assert.equal(d.run('Story.seen('+JSON.stringify(valid)+')'), remoteTour >= 100, valid+' sibling ownership');
        const storyPayload = d.cloud._payload().story;
        assert.deepEqual({...storyPayload}, remoteTour >= 100 ? {[valid]:1} : {});
        const fresh = device({},local);
        assert.equal(fresh.run('Story.seen('+JSON.stringify(target)+')'), false, 'reload remains unwatched');
        // Reset the ID for the next case after a newer cloud adoption.
        local.set('globerun_newgame_at','100');
      }
    });
  }
}


// SaveStore's recovery record must not authorize changes to a half-restored
// cache, nor restore an older tour after the stamp has already committed.
function interruptedTourEntries(from, to, current) {
  const old = Object.fromEntries(Object.entries(saveStoreDevice([]).SaveStore.SCHEMA)
    .filter(([, d]) => d.scope === 'tour').map(([k]) => [k, null]));
  old.globerun_cleared_v7 = '{"seoul":true}';
  old.globerun_stars_v1 = '{"seoul":3}';
  return [
    ['globerun_save_v', '1'],
    ['globerun_newgame_at', current],
    ['globerun_stars_v1', '{"tokyo":2}'],
    ['globerun_tour_reset_v1', JSON.stringify({v:1,from,to,old})]
  ];
}
test('a recovery write failure prevents all other save writes until a fresh boot succeeds',()=>{
  const entries=interruptedTourEntries('100','101','100');
  const d=saveStoreDevice(entries, `
    const priorSet=localStorage.setItem;
    localStorage.setItem=function(k,v){if(k==='globerun_cleared_v7')throw Error('storage unavailable');return priorSet.call(this,k,v)};
  `);
  assert.equal(d.SaveStore.readOnly,true);
  assert.equal(d.TabLock.canWrite(),false);
  assert.ok(d.m.has('globerun_tour_reset_v1'));
  d.ls.setItem('globerun_stars_v1','{}');
  assert.equal(d.m.get('globerun_stars_v1'),'{"tokyo":2}');
  const fresh=saveStoreDevice(d.m);
  assert.equal(fresh.SaveStore.readOnly,false);
  assert.equal(fresh.m.get('globerun_cleared_v7'),'{"seoul":true}');
  assert.equal(fresh.m.get('globerun_stars_v1'),'{"seoul":3}');
  assert.ok(!fresh.m.has('globerun_tour_reset_v1'));
});
for(const current of ['101','102']){
  test('committed or newer tour never restores an old reset journal: '+current,()=>{
    const d=saveStoreDevice(interruptedTourEntries('100','101',current));
    assert.equal(d.m.get('globerun_newgame_at'),current);
    assert.equal(d.m.get('globerun_stars_v1'),'{"tokyo":2}');
    assert.ok(!d.m.has('globerun_cleared_v7'));
    assert.ok(!d.m.has('globerun_tour_reset_v1'));
    const again=saveStoreDevice(d.m);
    assert.equal(again.m.get('globerun_stars_v1'),'{"tokyo":2}');
  });
}

// Rules 11/12: boot recovery must be verified before admitting normal writes.
// A partial repair must not make the only good backup replaceable by the
// malformed/empty state that the game would otherwise read during boot.
for (const fault of ['throw', 'ignored write']) {
  for (const [key, previous, currentTour] of [
    ['globerun_cleared_v7', '{"seoul":true}', '100'],
    ['globerun_stars_v1', '{"seoul":3}', '100'],
    ['globerun_boss_records_v7', '{"seoul__car":42}', '101'],
    ['globerun_mode_v1', '{"cleared":{"hard":2},"id":"hard","picked":true}', '101'],
    ['globerun_tourstory_v1', '[3,7]', '100']
  ]) {
    test('failed boot backup repair is non-destructive: '+fault+' / '+key, () => {
      const backup = JSON.stringify({v:1,data:{globerun_newgame_at:'100',[key]:previous}});
      const entries = [['globerun_save_v','1'], ['globerun_newgame_at',currentTour],
        [key,'{bad'], ['globerun_save_backup',backup]];
      const d = saveStoreDevice(entries, `
        const set=localStorage.setItem;
        localStorage.setItem=function(k,v){
          if(k===${JSON.stringify(key)}) { if(${fault==='throw'}) throw Error('quota'); return; }
          return set.call(this,k,v);
        };
      `);
      assert.equal(d.SaveStore.readOnly,true,'incomplete boot recovery must refuse further writes');
      assert.equal(d.TabLock.canWrite(),false,'local and cloud save admission');
      assert.equal(d.SaveStore.repaired.includes(key),false,'not repaired unless read back');
      assert.equal(d.SaveStore.backup(),false,'do not replace the last good backup');
      d.ls.setItem('globerun_save_backup','{}');
      d.ls.setItem('globerun_stars_v1','{}');
      assert.equal(d.m.get('globerun_save_backup'),backup);
      const fresh=saveStoreDevice(d.m);
      assert.equal(fresh.SaveStore.readOnly,false);
      const expected=key==='globerun_mode_v1'?'{"cleared":{"hard":2}}':previous;
      assert.equal(fresh.m.get(key),expected,'successful reboot recovers the valid record');
      assert.equal(JSON.parse(fresh.m.get('globerun_save_backup')).data[key],expected);
    });
  }
  test('failed boot removal cannot bless invalid old-tour data: '+fault, () => {
    const key='globerun_cleared_v7';
    const backup=JSON.stringify({v:1,data:{globerun_newgame_at:'100',[key]:'{"seoul":true}'}});
    const d=saveStoreDevice([['globerun_save_v','1'],['globerun_newgame_at','101'],
      [key,'{bad'],['globerun_save_backup',backup]], `
      const remove=localStorage.removeItem;
      localStorage.removeItem=function(k){
        if(k===${JSON.stringify(key)}) { if(${fault==='throw'}) throw Error('quota'); return; }
        return remove.call(this,k);
      };
    `);
    assert.equal(d.SaveStore.readOnly,true);
    assert.equal(d.TabLock.canWrite(),false);
    assert.equal(d.m.get('globerun_save_backup'),backup);
    const fresh=saveStoreDevice(d.m);
    assert.equal(fresh.SaveStore.readOnly,false);
    assert.ok(!fresh.m.has(key),'no old-tour progress restored');
  });
  test('failed boot version stamp cannot admit writes: '+fault, () => {
    const d=saveStoreDevice([['globerun_cleared_v7','{"seoul":true}']], `
      const set=localStorage.setItem;
      localStorage.setItem=function(k,v){
        if(k===SaveStore.KEY) { if(${fault==='throw'}) throw Error('quota'); return; }
        return set.call(this,k,v);
      };
    `);
    assert.equal(d.SaveStore.readOnly,true);
    assert.equal(d.TabLock.canWrite(),false);
    assert.equal(d.m.get('globerun_cleared_v7'),'{"seoul":true}');
    const fresh=saveStoreDevice(d.m);
    assert.equal(fresh.SaveStore.readOnly,false);
    assert.equal(fresh.m.get('globerun_save_v'),String(fresh.SaveStore.VERSION));
  });
}

// An inaccessible backup is not an absent or malformed backup. Never erase
// the only recoverable record merely because its read failed during boot.
for (const [key, recovered, currentTour] of [
  ['globerun_cleared_v7','{"seoul":true}','100'],
  ['globerun_parts_v1','{"engine":{"car":2}}','100'],
  ['globerun_special_v1','{"done":{"bonus-escape":true}}','100'],
  ['globerun_story_v1','{"opening":1}','100'],
  ['globerun_journey_v1','{"rams":8}','100'],
  ['globerun_trophies_v1','{"first":123}','101'],
  ['globerun_pace_v1','{"seoul__car":{"hp":[1000,0]}}','101'],
  ['globerun_hints','{"dash":1}','101']
]) {
  test('failed boot backup read preserves recoverable data: '+key, () => {
    const backup=JSON.stringify({v:1,data:{globerun_newgame_at:'100',[key]:recovered}});
    const d=saveStoreDevice([['globerun_save_v','1'],['globerun_newgame_at',currentTour],
      [key,'{bad'],['globerun_save_backup',backup]], `
      const get=localStorage.getItem;
      localStorage.getItem=function(k){
        if(k===SaveStore.BACKUP) throw Error('temporary read failure');
        return get.call(this,k);
      };
    `);
    assert.equal(d.SaveStore.readOnly,true);
    assert.equal(d.TabLock.canWrite(),false);
    assert.equal(d.m.get(key),'{bad','do not erase the candidate for repair');
    assert.equal(d.m.get('globerun_save_backup'),backup,'do not overwrite unreadable backup');
    const fresh=saveStoreDevice(d.m);
    assert.equal(fresh.SaveStore.readOnly,false);
    assert.equal(fresh.m.get(key),recovered);
  });
}

// A second tab may skip the threshold of an optional bonus while this tab
// still shows an older result card. The same destination owner must be
// re-evaluated on continue, even when the old target was rings or GP.
for(const n of [11,15]){
  for(const [done,oldTarget] of [[[],'RING_CITY'],[['RING_CITY'],'GP_CITY'],[['GP_CITY'],'RING_CITY']]){
    test('mandatory escape after same-tour local progress jump: '+n+' / '+oldTarget+' / '+done.join('+'),async()=>{
      const local=new Map([['globerun_newgame_at','100']]);
      const a=progressLobby(local), b=progressLobby(local);
      saveConquests(b,10,done);
      b.run(`app.mode='stageClear';app.lastRunWon=true;AutoAdvance.target=${oldTarget}`);
      assert.equal(b.run('nextStopAfterWin().id'),b.run(oldTarget+'.id'));
      saveConquests(a,n,done);
      const announced=b.run('nextStopAfterWin().id');
      b.run('AutoAdvance.go()');
      b.run('app.mode="globe"');
      const start=await startSelectedCity(b);
      assert.deepEqual([announced,b.app.launched,start],['escape-city','escape-city','escape-city']);
    });
  }
}

// Two actual independent save fixtures join non-overlapping cities in an
// initially offline session. Test re-upload + fresh reload of that tour.
for(const n of [11,15]){
  for(const done of [[],['bonus-rings'],['bonus-grandprix'],['bonus-rings','bonus-grandprix']]){
    test('mandatory escape after offline cloud union and reload: '+n+' / '+done.join('+'),async()=>{
      const store={}, a=device(store), b=device(store);
      for(let i=0;i<6;i++) a.win('city-'+i,2);
      for(let i=6;i<n;i++) b.win('city-'+i,2);
      for(const id of done)a.special.state.done[id]=true;
      await a.login();
      store.offline=true; await b.login();
      assert.equal(b.cloud.synced(),false);
      store.offline=false; assert.equal(await b.cloud.flush(),true);
      assert.equal(Object.keys(b.app.clearedRegions).length,n);
      const c=device(store); await c.login();
      assert.equal(Object.keys(c.app.clearedRegions).length,n);
      assert.deepEqual([b.special.pickNext().id,c.special.pickNext().id],['escape-city','escape-city']);
    });
  }
}

// Rule 12: the legacy-local stamp may be absent or malformed, but a
// failed read cannot identify the cache as tour 0. Keep its recovery data.
for (const withBackup of [false,true]) {
  test('unreadable stored tour ID blocks boot: backup='+withBackup, () => {
    const backup=JSON.stringify({v:1,data:{globerun_newgame_at:'100',globerun_cleared_v7:'{"seoul":true}'}});
    const entries=[['globerun_save_v','1'],['globerun_cleared_v7','{"seoul":true}']];
    if(withBackup) entries.push(['globerun_save_backup',backup]);
    const d=saveStoreDevice(entries,`
      const get=localStorage.getItem;
      localStorage.getItem=function(k) {
        if(k===SaveStore.TOUR) throw Error('temporary read failure');
        return get.call(this,k);
      };
    `);
    assert.equal(d.SaveStore.readOnly,true);
    assert.equal(d.TabLock.canWrite(),false);
    assert.equal(d.m.get('globerun_save_backup'),withBackup?backup:undefined);
    assert.equal(d.m.get('globerun_cleared_v7'),'{"seoul":true}');
    d.ls.setItem('globerun_cleared_v7','{}');
    assert.equal(d.m.get('globerun_cleared_v7'),'{"seoul":true}');
  });
}
for (const stamp of [null,'0','100','00100','legacy-bad-stamp']) {
  test('readable stored tour ID preserves legacy and numeric ownership: '+JSON.stringify(stamp), async () => {
    const local=new Map([['globerun_cleared_v7','{"seoul":true}']]);
    if(stamp!==null) local.set('globerun_newgame_at',stamp);
    const store={}, d=device(store,local);
    await d.login();
    assert.equal(d.cloud.synced(),true);
    assert.equal(store.data.newGameAt,stamp==='legacy-bad-stamp'?0:Number(stamp));
    assert.equal(store.data.cleared.seoul,true);
  });
}
for (const pinned of [0,100]) {
  for (const when of ['before flush','inside transaction','during payload']) {
    test('unreadable stored tour ID during cloud transaction cannot publish: '+pinned+'/'+when, async () => {
      const local=new Map([['globerun_newgame_at',String(pinned)]]), store={}, d=device(store,local);
      await d.login();
      const prior=structuredClone(store.data);
      d.win('seoul',3);
      const failRead=()=>d.run(`
        const getTour=localStorage.getItem;
        localStorage.getItem=function(k) {
          if(k===SaveStore.TOUR) throw Error('temporary read failure');
          return getTour.call(this,k);
        };
      `);
      if(when==='before flush') failRead();
      else if(when==='during payload') {
        const payload=d.cloud._payload.bind(d.cloud);
        d.cloud._payload=()=>{failRead();return payload()};
      } else {
        const original=d.cloud.fb.fsM.runTransaction;
        d.cloud.fb.fsM.runTransaction=async (...args)=>original(args[0],async tx=>{
          const get=tx.get;
          tx.get=async (...a)=>{const result=await get(...a);failRead();return result;};
          return args[1](tx);
        });
      }
      assert.equal(await d.cloud.flush(),false,'do not commit with unknown local ownership');
      assert.deepEqual(store.data,prior);
      assert.equal(d.cloud.synced(),false);
    });
  }
  test('unreadable stored tour ID cannot import or mutate a foreign cache: '+pinned, () => {
    const key='globerun_stars_v1';
    const local=new Map([['globerun_newgame_at',String(pinned)],['globerun_cleared_v7','{"seoul":true}']]);
    const d=device({},local), notices=[];
    d.cloud._toast=msg=>notices.push(msg);
    d.run('refreshStoredTourProgress()');
    assert.equal(d.app.clearedRegions.seoul,true);
    local.set('globerun_cleared_v7','{"tokyo":true}'); local.set(key,'{"tokyo":3}');
    d.run(`
      const getStamp=localStorage.getItem;
      localStorage.getItem=function(k) {
        if(k===SaveStore.TOUR) throw Error('temporary read failure');
        return getStamp.call(this,k);
      };
    `);
    assert.equal(d.run('SaveStore.local(ProgressMaps.KEYS.stars)'),undefined);
    d.run('refreshStoredTourProgress()');
    assert.equal(d.app.clearedRegions.seoul,true,'keep in-memory progress');
    assert.equal(d.app.clearedRegions.tokyo,undefined);
    assert.equal(d.app.cityStars.tokyo,undefined);
    assert.equal(d.run('SaveStore.write(ProgressMaps.KEYS.stars,{seoul:2})'),false);
    assert.equal(d.run('SaveStore.drop(ProgressMaps.KEYS.stars)'),false);
    assert.equal(local.get(key),'{"tokyo":3}');
    assert.equal(notices.length,1,'runtime write refusal warns once with the existing recovery notice');
    // A successful fresh boot after storage becomes accessible still sees the cache.
    const fresh=device({},local);
    fresh.run('refreshStoredTourProgress()');
    assert.equal(fresh.app.cityStars.tokyo,3);
  });
}
test('unreadable stored tour ID cannot replace the legacy backup after boot', () => {
  const d=saveStoreDevice([['globerun_cleared_v7','{"seoul":true}']]);
  const backup=d.m.get('globerun_save_backup'), get=d.ls.getItem;
  d.ls.getItem=k=>{if(k===d.SaveStore.TOUR)throw Error('temporary read failure');return get(k)};
  assert.equal(d.SaveStore.backup(),false);
  assert.equal(d.m.get('globerun_save_backup'),backup);
});

// Owner, 2026-12: a part belongs to the ride it was bought for. It works and shows on that one only.
test('a part bought for one ride does nothing for another, and each is paid for on its own', () => {
  const local = new Map(), d = device({}, local);
  d.run('Trophies.checkState = () => {}'); d.win('seoul', 12); d.run('savePbRecords()');
  assert.ok(d.run("Parts.buy('slot', 'body', 0, currentTourId(), 'hippo')"));
  assert.ok(d.run("Parts.buy('slot', 'body', 1, currentTourId(), 'hippo')"));
  assert.deepEqual([...d.run("['car', 'bike', 'hippo', 'dino'].map((m) => Parts.lv('body', m))")], [0, 0, 2, 0]);
  d.app.mountId = 'hippo'; assert.equal(d.run('Parts.extraHearts()'), 1); assert.ok(d.run('Parts.damageTakenMult()') < 1);
  d.app.mountId = 'car'; assert.equal(d.run('Parts.extraHearts()'), 0); assert.equal(d.run('Parts.damageTakenMult()'), 1);
  assert.equal(d.run('Parts.spent()'), 5);
  assert.ok(d.run("Parts.buy('slot', 'body', 0)"), 'the car starts from its own first level');
  assert.equal(d.run('Parts.spent()'), 7);
  assert.equal(device({}, local).run("Parts.lv('body', 'hippo')"), 2);
});

test('parts of an older save go to one ride, nothing lost and nothing paid twice', async () => {
  const old = { engine: 2, body: 1, ram: 3, core: { car: 1, bike: 2, hippo: 0, dino: 0 } };
  const local = new Map([['globerun_save_v', '1'], ['globerun_parts_v1', JSON.stringify(old)]]), store = { data: { v: 1, newGameAt: 0, revision: 1, parts: old } };
  const d = device(store, local), before = 2 + 3 + 2 + 2 + 3 + 4 + 2 + 2 + 4;
  assert.deepEqual([...d.run("['engine', 'body', 'ram'].map((k) => Parts.lv(k, 'bike'))")], [2, 1, 3], 'the ride whose core was built up the most');
  assert.deepEqual([...d.run("['engine', 'body', 'ram'].map((k) => Parts.lv(k, 'car'))")], [0, 0, 0]);
  assert.equal(d.run('Parts.spent()'), before);
  await d.login();
  assert.equal(d.run('Parts.spent()'), before, 'the cloud copy of the same tour lands on the same ride');
  assert.equal(d.SaveStore ? d.SaveStore.VERSION : d.run('SaveStore.VERSION'), 2);
  const none = device({}, new Map([['globerun_save_v', '1'], ['globerun_parts_v1', '{"engine":1}']]));
  assert.equal(none.run("Parts.lv('engine', 'car')"), 1, 'the car when no core was built');
});


// Rule 10/12: explicit sync/sign-out is a durability boundary, not just a
// check of the sequence of non-quiet writes. A journey update after tx.set
// must be uploaded before reporting success, just like a late city win.
for (const action of ['flush', 'sign-out']) {
  for (const late of ['buffered', 'quiet saved', 'shared cache']) {
    test('explicit ' + action + ' includes quiet journey activity arriving during commit (' + late + ')', async () => {
      const store = {}, local = new Map(), a = device(store, local);
      await a.login();
      driveJourney(a, 2);
      let entered, release;
      const committing = new Promise(resolve => { entered = resolve; });
      const held = new Promise(resolve => { release = resolve; });
      store.beforeCommit = async () => {
        delete store.beforeCommit;
        entered();
        await held;
      };
      const saving = action === 'flush' ? a.cloud.flush() : a.cloud.signOut();
      await committing;
      // The first transaction's payload is already captured. None of these
      // activity paths calls CloudSave.markDirty before the transaction returns.
      const seq = a.cloud.seq;
      if (late === 'shared cache') {
        const peer = device({}, local);
        driveJourney(peer, 3);
        peer.run('Journey.save(true)');
      } else {
        driveJourney(a, 3);
        if (late === 'quiet saved') a.run('Journey.save(true)');
      }
      assert.equal(a.cloud.seq, seq);
      release();
      const result = await saving;
      if (action === 'flush') assert.equal(result, true);
      else assert.equal(a.signedOut, true);
      const recap = store.data.journey;
      assert.deepEqual([recap.rams, recap.sec, recap.ride.car], [5, 5, 5]);
      assert.equal(device({}, local).run('Journey.load().rams'), 5, 'reloading retains the same total');
      const fresh = device(store);
      await fresh.login();
      assert.equal(fresh.run('Journey.load().rams'), 5, 'a second device gets all completed activity');
      if (action === 'flush') {
        // Another device's login updates the revision. Sync that revision once,
        // then an unchanged repeat must not make a duplicate cloud write.
        assert.equal(await a.cloud.flush(), true);
        const rev = store.data.revision;
        assert.equal(await a.cloud.flush(), true);
        assert.equal(store.data.revision, rev);
      }
    });
  }
}

test('explicit flush joins an already running save, including subsequent quiet activity', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  a.win('city-0', 2);
  let entered, release;
  const committing = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  store.beforeCommit = async () => { delete store.beforeCommit; entered(); await held; };
  const background = a.cloud._write();
  await committing;
  const flush = a.cloud.flush();
  driveJourney(a, 3);
  release();
  assert.equal(await background, true);
  assert.equal(await flush, true);
  assert.equal(store.data.journey.rams, 3);
  assert.equal(store.data.cleared['city-0'], true);
});

test('a quiet follow-up flush failure does not sign out or discard the local recap', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  driveJourney(a, 2);
  let entered, release;
  const committing = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  store.beforeCommit = async () => { delete store.beforeCommit; entered(); await held; };
  const signingOut = a.cloud.signOut();
  await committing;
  driveJourney(a, 3);
  store.offline = true;
  release();
  await signingOut;
  assert.equal(a.signedOut, undefined, 'a failed follow-up must leave the account connected');
  assert.equal(device({}, local).run('Journey.load().rams'), 5);
  assert.equal(a.cloud.synced(), false);
  store.offline = false;
  assert.equal(await a.cloud.flush(), true);
  assert.equal(store.data.journey.rams, 5);
});

test('a new tour during an explicit flush does not restore the prior tour quiet activity', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  driveJourney(a, 2);
  let entered, release;
  const committing = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  store.beforeCommit = async () => { delete store.beforeCommit; entered(); await held; };
  const flush = a.cloud.flush();
  await committing;
  driveJourney(a, 3);
  a.run('resetProgressForNewGame(200)');
  driveJourney(a, 1);
  release();
  assert.equal(await flush, true);
  assert.equal(store.data.newGameAt, 200);
  assert.equal(store.data.journey.rams, 1);
  assert.equal(device({}, local).run('Journey.load().rams'), 1);
});

// A failed local write is not a durable flush. Retain a retry marker for the
// owner's already-folded totals without folding the same pending delta twice.
for (const source of ['buffered activity', 'quiet checkpoint', 'stage result']) {
  test('a guest retries the journey cache after temporary storage failure (' + source + ')', async () => {
    const local = new Map(), a = device({}, local);
    a.run(`let blockJourney = true;
      const originalSet = localStorage.setItem;
      localStorage.setItem = function(k,v) {
        if (blockJourney && k === Journey.KEY) throw new Error('temporary quota');
        return originalSet.call(this,k,v);
      };`);
    driveJourney(a, 2);
    if (source === 'quiet checkpoint') a.run('Journey.save(true)');
    if (source === 'stage result') a.run('app.timeLeft=7; Journey.won(GLOBE_CITIES[0],false)');
    assert.equal(await a.cloud.flush(), false, 'a guest cannot report an unsuccessful durable save');
    assert.equal(a.run('Journey.load().rams'), 2, 'in-memory activity survives');
    assert.equal(local.has('globerun_journey_v1'), false);
    a.run('blockJourney=false');
    assert.equal(await a.cloud.flush(), true, 'retry without new activity persists the in-memory totals');
    assert.equal(device({}, local).run('Journey.load().rams'), 2);
    driveJourney(a, 3);
    assert.equal(await a.cloud.flush(), true);
    const saved = device({}, local).run('Journey.load()');
    assert.deepEqual([saved.rams, saved.sec, saved.ride.car], [5, 5, 5]);
    if (source === 'stage result') assert.equal(saved.mounts.car, 1);
    assert.equal(await a.cloud.flush(), true);
    assert.equal(device({}, local).run('Journey.load().rams'), 5);
  });
}

test('a synced explicit flush rejects an unreadable local tour stamp', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  const revision = store.data.revision;
  a.run(`const originalGet = localStorage.getItem;
    localStorage.getItem = function(k) {
      if (k === SaveStore.TOUR) throw new Error('stamp unavailable');
      return originalGet.call(this,k);
    };`);
  assert.equal(await a.cloud.flush(), false);
  assert.equal(store.data.revision, revision);
  assert.equal(a.run('SaveStore.readOnly'), true);
});

test('failed guest cache retries cannot carry the previous tour into a fresh one', async () => {
  const local = new Map(), a = device({}, local);
  a.run(`let blockJourney = true;
    const originalSet = localStorage.setItem;
    localStorage.setItem = function(k,v) {
      if (blockJourney && k === Journey.KEY) throw new Error('temporary quota');
      return originalSet.call(this,k,v);
    };`);
  driveJourney(a, 3);
  await a.cloud.flush();
  a.run('blockJourney=false; resetProgressForNewGame(200)');
  driveJourney(a, 1);
  assert.equal(await a.cloud.flush(), true);
  assert.equal(device({}, local).run('Journey.load().rams'), 1);
});

test('signed-in recap can recover the cache even when a cloud save already preserved it', async () => {
  const store = {}, local = new Map(), a = device(store, local);
  await a.login();
  a.run(`let blockJourney = true;
    const originalSet = localStorage.setItem;
    localStorage.setItem = function(k,v) {
      if (blockJourney && k === Journey.KEY) throw new Error('temporary quota');
      return originalSet.call(this,k,v);
    };`);
  driveJourney(a, 2);
  assert.equal(await a.cloud.flush(), true, 'the cloud is a durable copy while the local cache is unavailable');
  assert.equal(store.data.journey.rams, 2);
  a.run('blockJourney=false');
  assert.equal(await a.cloud.flush(), true);
  assert.equal(device({}, local).run('Journey.load().rams'), 2);
});


// Rules 10/12: GameMode has mixed tour/lifetime data. A stored mode can
// contribute lifetime clear counts even when its owning tour cannot be
// established, but must not suppress this tour's picker or clear mark.
for (const pinned of [0, 100]) {
  for (const relation of ['older', 'equal', 'newer', 'unreadable']) {
    if (pinned === 0 && relation === 'older') continue;
    for (const path of ['snapshot', 'payload', 'load', 'save', 'merge', 'final clear']) {
      test('mixed-scope mode ownership: '+pinned+'/'+relation+'/'+path, () => {
        const key='globerun_mode_v1';
        const local=new Map([['globerun_newgame_at',String(pinned)]]);
        const d=device({},local);
        d.run('GameMode.state = GameMode._normalized({cleared:{normal:2}})');
        const stored={id:'easy', picked:true, tourMin:'easy', lastClear:'easy', cleared:{easy:3,hard:4}};
        local.set(key,JSON.stringify(stored));
        if(relation==='older') local.set('globerun_newgame_at',String(pinned-1));
        if(relation==='newer') local.set('globerun_newgame_at',String(pinned+1));
        if(relation==='unreadable') d.run(`
          const getTour=localStorage.getItem;
          localStorage.getItem=function(k) {
            if(k===SaveStore.TOUR) throw Error('temporary read failure');
            return getTour.call(this,k);
          };
        `);
        if(path==='load') d.run('GameMode.load()');
        if(path==='save') d.mode.save();
        if(path==='merge') d.mode.merge({cleared:{normal:5}});
        if(path==='final clear') d.mode.onTourCleared();
        const state=path==='snapshot'?d.mode.snapshot():path==='payload'?d.cloud._payload().mode:d.mode.state;
        const same=relation==='equal';
        assert.equal(state.picked,same,'foreign or unknown picker flag');
        assert.equal(state.id,same?'easy':'normal');
        assert.equal(state.tourMin,same?'easy':path==='final clear'?'normal':null);
        assert.equal(state.lastClear,same?'easy':path==='final clear'?'normal':null);
        assert.equal(state.cleared.easy,3,'lifetime easy marks are retained');
        assert.equal(state.cleared.hard,4,'lifetime hard marks are retained');
        if(path==='final clear') assert.equal(state.cleared.normal,same?2:3,'current tour clear counts exactly once');
        if(path==='merge') assert.equal(state.cleared.normal,5);
        if(relation==='unreadable') assert.equal(d.run('SaveStore.readOnly'),true);
        if(!same) {
          assert.equal(local.get(key),JSON.stringify(stored),'cannot mutate another tour or an unidentified cache');
          const fresh=device({},local);
          assert.equal(fresh.mode.state.picked,true,'a fresh boot with working storage reads its own mode');
          assert.equal(fresh.mode.state.lastClear,'easy');
          assert.equal(fresh.mode.state.cleared.hard,4);
        }
      });
    }
  }
}

test('mixed-scope mode ownership: boot before a tour can be pinned', () => {
  const d=device({},new Map([['globerun_mode_v1','{"id":"hard","picked":true,"lastClear":"hard","tourMin":"hard","cleared":{"hard":2}}']]));
  d.run(`
    CloudSave.newGameAt=null;
    GameMode.state=GameMode._normalized(null);
    const getTour=localStorage.getItem;
    localStorage.getItem=function(k) {
      if(k===SaveStore.TOUR) throw Error('temporary read failure');
      return getTour.call(this,k);
    };
    GameMode.load();
  `);
  assert.equal(d.mode.state.id,'normal');
  assert.equal(d.mode.state.picked,false);
  assert.equal(d.mode.lastClear,null);
  assert.equal(d.mode.state.tourMin,null);
  assert.equal(d.mode.state.cleared.hard,2);
  assert.equal(d.run('SaveStore.readOnly'),true);
});

// SaveStore is the one durable-write boundary (rules 10 and 12). Its
// result must describe the cache, not just whether setItem threw.
for (const fault of ['throw', 'ignored']) {
  for (const [key, value, raw] of [
    ['globerun_stars_v1', {'city-0': 2}, '{"city-0":2}'],
    ['globerun_locked_next_v8', 'city-0', 'city-0'],
    ['globerun_garage_hint', '1', '1']
  ]) {
    test('durable save mutation: '+fault+' / '+key, () => {
      const local = new Map(), d = device({}, local);
      d.run(`let block=true; const key=${JSON.stringify(key)}, value=${JSON.stringify(value)};
        const set=localStorage.setItem, remove=localStorage.removeItem;
        localStorage.setItem=function(k,v) {
          if (block && k===key) { if ('${fault}'==='throw') throw Error('storage'); return; }
          return set.call(this,k,v);
        };
        localStorage.removeItem=function(k) {
          if (block && k===key) { if ('${fault}'==='throw') throw Error('storage'); return; }
          return remove.call(this,k);
        };`);
      assert.equal(d.run('SaveStore.write(key,value)'),false,'must not report unsaved value');
      assert.equal(local.has(key),false);
      assert.equal(d.run('block=false; SaveStore.write(key,value)'),true);
      assert.equal(local.get(key),raw);
      assert.equal(d.run('block=true; SaveStore.drop(key)'),false,'must not report undeleted value');
      assert.equal(local.get(key),raw);
      assert.equal(d.run('block=false; SaveStore.drop(key)'),true);
      assert.equal(local.has(key),false);
    });
  }
}

for (const source of ['buffered activity', 'quiet checkpoint', 'stage result']) {
  for (const signedIn of [false,true]) {
    test('durable save mutation: ignored recap / '+source+' / signedIn='+signedIn, async () => {
      const store={}, local=new Map(), d=device(store, local);
      if (signedIn) await d.login();
      d.run(`let block=true; const set=localStorage.setItem;
        localStorage.setItem=function(k,v) {
          if (block && k===Journey.KEY) return;
          return set.call(this,k,v);
        };`);
      driveJourney(d,2);
      if (source==='quiet checkpoint') d.run('Journey.save(true)');
      if (source==='stage result') d.run('app.timeLeft=7; Journey.won(GLOBE_CITIES[0],false)');
      assert.equal(await d.cloud.flush(),signedIn,'cloud may be durable, but a guest must retry');
      assert.equal(d.run('Journey._dirty'),1,'unpersisted cache keeps its retry marker');
      assert.equal(d.run('Journey.load().rams'),2);
      if (signedIn) assert.equal(store.data.journey.rams,2);
      d.run('block=false');
      assert.equal(await d.cloud.flush(),true);
      const reloaded=device({},local);
      assert.equal(reloaded.run('Journey.load().rams'),2);
      driveJourney(d,3);
      assert.equal(await d.cloud.flush(),true);
      const saved=device({},local).run('Journey.load()');
      assert.deepEqual([saved.rams,saved.sec,saved.ride.car],[5,5,5]);
      if(source==='stage result') assert.equal(saved.mounts.car,1);
    });
  }
}

for (const key of ['globerun_story_v1','globerun_locked_next_v8','globerun_garage_hint']) {
  test('durable save mutation: ignored removal / '+key, () => {
    const local=new Map(), d=device({},local);
    // A removal can be ignored independently of writes.
    local.set(key,'original');
    d.run(`let block=true; const key=${JSON.stringify(key)}, remove=localStorage.removeItem;
      localStorage.removeItem=function(k) { if (block && k===key) return; return remove.call(this,k); };`);
    assert.equal(d.run('SaveStore.drop(key)'),false);
    assert.equal(local.get(key),'original');
    assert.equal(d.run('block=false; SaveStore.drop(key)'),true);
    assert.equal(local.has(key),false);
  });
}
test('durable save mutation: ignored backup cannot report a new durable snapshot', () => {
  const d=saveStoreDevice([['globerun_save_v','2'],['globerun_newgame_at','100']]);
  const key='globerun_save_backup', previous=d.m.get(key), set=d.ls.setItem;
  d.m.set('globerun_stars_v1','{"seoul":3}');
  d.ls.setItem=(k,v)=>{if(k!==key)set(k,v);};
  assert.equal(d.SaveStore.backup(),false);
  assert.equal(d.m.get(key),previous);
  d.ls.setItem=set;
  assert.equal(d.SaveStore.backup(),true);
  assert.equal(JSON.parse(d.m.get(key)).data.globerun_stars_v1,'{"seoul":3}');
});

// Rules 10–12: a v2 stamp certifies that paid parts are in the per-mount
// format, including a value restored from an older backup. Migration writes
// must have the same read-back admission as ordinary boot recovery.
for (const fault of ['throw', 'ignore']) {
  test('part migration does not certify an incomplete write: ' + fault, () => {
    const key = 'globerun_parts_v1', old = {engine:2,body:1,ram:3,core:{bike:2}};
    const raw = JSON.stringify(old);
    const backup = JSON.stringify({v:1,data:{globerun_newgame_at:'100',[key]:raw}});
    const d = saveStoreDevice([['globerun_save_v','1'],['globerun_newgame_at','100'],[key,raw],['globerun_save_backup',backup]], `
      const set = localStorage.setItem;
      localStorage.setItem = function(k,v) {
        if (k === '${key}') { if (${fault === 'throw'}) throw Error('quota'); return; }
        return set.call(this,k,v);
      };
    `);
    assert.equal(d.SaveStore.readOnly,true,'incomplete migration cannot admit save writes');
    assert.equal(d.TabLock.canWrite(),false);
    assert.equal(d.m.get('globerun_save_v'),'1');
    assert.equal(d.m.get(key),raw);
    assert.equal(d.m.get('globerun_save_backup'),backup);
    const fresh = device({}, d.m);
    assert.deepEqual([...fresh.run("['engine','body','ram'].map(k=>Parts.lv(k,'bike'))")],[2,1,3]);
    assert.equal(d.m.get('globerun_save_v'),'2');
  });
}

for (const [version, tour, damaged, expected] of [
  ['1','100','{bad',[2,1,3]],
  ['2','100','{bad',[2,1,3]],
  ['2','100','null',[2,1,3]],
  ['2','101','{bad',[0,0,0]],
  ['2','101','null',[0,0,0]]
]) {
  test('legacy part backup is migrated without importing another tour: ' + [version,tour,damaged].join('/'), async () => {
    const key = 'globerun_parts_v1', old = {engine:2,body:1,ram:3,core:{bike:2}};
    const backup = JSON.stringify({v:1,data:{globerun_newgame_at:'100',[key]:JSON.stringify(old)}});
    const local = new Map([['globerun_save_v',version],['globerun_newgame_at',tour],[key,damaged],['globerun_save_backup',backup]]);
    const d = saveStoreDevice(local);
    assert.equal(d.SaveStore.readOnly,false);
    assert.equal(d.m.get('globerun_save_v'),'2');
    if (tour==='100') {
      const saved = JSON.parse(d.m.get(key));
      assert.deepEqual(saved.engine,{bike:2});
      assert.equal(JSON.parse(d.m.get('globerun_save_backup')).data[key],d.m.get(key));
    } else assert.equal(d.m.has(key),false);
    const store = {data:{v:1,newGameAt:100,revision:1,parts:old}};
    const fresh = device(store, d.m);
    assert.deepEqual([...fresh.run("['engine','body','ram'].map(k=>Parts.lv(k,'bike'))")],expected);
    assert.deepEqual([...fresh.run("['engine','body','ram'].map(k=>Parts.lv(k,'car'))")],[0,0,0]);
    assert.equal(fresh.run('Parts.spent()'),tour==='100'?22:0);
    await fresh.login();
    assert.equal(fresh.run('Parts.spent()'),tour==='100'?22:0,'cloud merge neither refunds nor duplicates old purchases');
  });
}

test('a damaged legacy parts backup does not obstruct other valid recovery', () => {
  const backup = JSON.stringify({v:1,data:{globerun_newgame_at:'100',globerun_parts_v1:'{bad',globerun_stars_v1:'{"seoul":3}'}});
  const d = saveStoreDevice([['globerun_save_v','2'],['globerun_newgame_at','100'],
    ['globerun_stars_v1','{bad'],['globerun_save_backup',backup]]);
  assert.equal(d.SaveStore.readOnly,false);
  assert.equal(d.m.get('globerun_stars_v1'),'{"seoul":3}');
  assert.equal(d.m.has('globerun_parts_v1'),false,'missing data is intentionally absent');
});

// Rules 10/12: a confirmed garage purchase is a durable within-tour level.
// The existing SaveStore checked write must gate the shared purchase commit,
// not just the stored value. Exercise each sibling quote and retry.
for (const fault of ['throw', 'ignore', 'readback']) {
  for (const [kind, id, mount] of [
    ['slot','engine','car'], ['slot','body','hippo'], ['slot','ram','dino'],
    ['core','car','car'], ['core','bike','bike'], ['core','hippo','hippo'], ['core','dino','dino']
  ]) {
    test('garage purchase requires durable write: ' + [fault,kind,id,mount].join('/'), () => {
      const {local, a, b} = garageTabs();
      assert.ok(a.run("Parts.buy('slot','engine',0,currentTourId(),'bike')"));
      b.run(`const partsKey='globerun_parts_v1';
        let blocked=true, written=false, fitted=0, trophies=0, dirty=0;
        Parts.applyMount=()=>{fitted++}; Trophies.checkState=()=>{trophies++};
        CloudSave.markDirty=()=>{dirty++};
        const writeParts=localStorage.setItem, readParts=localStorage.getItem;
        localStorage.setItem=function(k,v) {
          if(blocked && k===partsKey) {
            if('${fault}'==='throw') throw Error('quota');
            if('${fault}'==='ignore') return;
            written=true;
          }
          return writeParts.call(this,k,v);
        };
        localStorage.getItem=function(k) {
          if(blocked && written && k===partsKey && '${fault}'==='readback') throw Error('readback');
          return readParts.call(this,k);
        };`);
      const buy = `Parts.buy('${kind}','${id}',0,currentTourId(),'${mount}')`;
      const level=kind==='slot' ? `Parts.lv('${id}','${mount}')` : `Parts.core('${id}')`;
      assert.equal(b.run(buy),false,'unverified purchase cannot report fitted');
      assert.equal(b.run(level),0,'no unverified new level in memory');
      assert.equal(b.run('Parts.spent()'),2,'existing purchase preserved');
      assert.equal(b.run('Parts.balance()'),4);
      assert.equal(b.run('trophies'),0);
      assert.equal(b.run('dirty'),0);
      assert.equal(b.run('fitted'),1,'refresh can fit the prior confirmed purchase only');
      b.run('blocked=false');
      if(fault==='readback') {
        // The write reached disk; a later verified refresh must not buy twice.
        assert.equal(b.run(buy),false);
      } else assert.equal(b.run(buy),true);
      const fresh=device({},local);
      assert.equal(fresh.run(level),1);
      assert.equal(fresh.run('Parts.lv("engine","bike")'),1);
      assert.equal(fresh.run('Parts.spent()'),4);
    });
  }
}

// Exercise the shared earned retry boundary with actual transaction retries,
// older/equal/newer cloud tours and a local storage failure. The cloud and
// local cache must contain lifetime records; only current tour progress joins.
for (const [name,remoteTour] of [['older',100],['equal',200],['newer',300]]) {
  test('earned durability: '+name+' cloud tour / offline and local write fault',async()=>{
    const local=new Map([['globerun_newgame_at','200']]), store={}, d=device(store,local);
    await d.login();
    d.run(`const earnedSet=localStorage.setItem; app.diskFault=true;
      localStorage.setItem=function(k,v){
        if(app.diskFault&&[ProgressMaps.KEYS.records,ProgressMaps.KEYS.cleared,ProgressMaps.KEYS.stars,SpecialStages.KEY,Story.KEY].includes(k))return;
        return earnedSet.call(this,k,v);
      }`);
    store.offline=true;
    d.win('seoul',3); d.app.records.seoul=50;
    d.run("savePbRecords(); SpecialStages.grant('hearts',1); Story._mark('rings')");
    assert.equal(await d.cloud.flush(),false);
    store.offline=false;d.app.diskFault=false;
    store.data={...store.data,newGameAt:remoteTour,revision:store.data.revision+1,
      records:{tokyo:45},cleared:{tokyo:true},stars:{tokyo:2},special:{perks:{power:0.2}},story:{final:1}};
    assert.equal(await d.cloud.flush(),true);
    assert.equal(await d.cloud.flush(),true);
    const fresh=device({},local);
    fresh.run('mergeStoredProgress(app.records,app.clearedRegions,app.cityStars)');
    assert.equal(fresh.app.records.seoul,50);
    assert.equal(fresh.app.records.tokyo,45);
    assert.equal(store.data.records.seoul,50);
    assert.equal(fresh.app.cityStars.seoul,name==='newer'?undefined:3);
    assert.equal(fresh.app.cityStars.tokyo,name==='older'?undefined:2);
    assert.equal(fresh.special.state.perks.hearts,name==='newer'?0:1);
    assert.equal(fresh.special.state.perks.power,name==='older'?0:0.2);
    assert.equal(fresh.run("Story.seen('rings')"),name!=='newer');
    assert.equal(fresh.run("Story.seen('final')"),name!=='older');
  });
}

// Rule 12 (SaveStore): a difficulty change/clear is a saved record too.
// A transient cache failure must not turn a confirmed ending into a
// different difficulty or forget the choice on a guest reload. Unlike a
// union, the latest deliberate choice must precede the older retry value.
for (const fault of ['throw', 'ignore', 'unreadable']) {
  for (const action of ['choice', 'win', 'clear', 'merge']) {
    test('difficulty durability: '+fault+'/'+action, async()=>{
      const key='globerun_mode_v1', local=new Map([['globerun_newgame_at','100'],
        [key,JSON.stringify({id:'hard',picked:true,cleared:{normal:2,hard:1}})]]);
      const d=device({},local);
      d.run(`const modeKey='globerun_mode_v1', oldSet=localStorage.setItem, oldGet=localStorage.getItem; let modeFault=true;
        localStorage.setItem=function(k,v){if(modeFault&&k===modeKey){if('${fault}'==='throw')throw Error('quota');if('${fault}'==='ignore')return}return oldSet.call(this,k,v)};
        localStorage.getItem=function(k){if(modeFault&&k===modeKey&&'${fault}'==='unreadable')throw Error('read');return oldGet.call(this,k)};`);
      if(action==='choice'){d.mode.set('normal');d.mode.set('easy');}
      if(action==='win')d.mode.noteWin();
      if(action==='clear'){d.mode.onTourCleared();d.mode.onTourCleared();}
      if(action==='merge')d.mode.merge({cleared:{easy:3},tourMin:'easy'});
      const expected=JSON.stringify(d.mode.state);
      assert.equal(await d.cloud.flush(),false,'a guest must not certify an unverified difficulty save');
      assert.equal(JSON.parse(local.get(key)).cleared.hard,1,'failed write must not clobber saved sibling');
      d.run('modeFault=false');
      assert.equal(await d.cloud.flush(),true);
      assert.equal(await d.cloud.flush(),true,'retry is idempotent');
      const fresh=device({},local);
      assert.equal(JSON.stringify(fresh.mode.state),expected);
      if(action==='clear')assert.equal(fresh.mode.onTourCleared(),'hard');
      if(action==='clear')assert.equal(fresh.mode.state.cleared.hard,2,'ending cannot count twice');
    });
  }
}

for(const relation of ['older','equal','newer']) {
  test('difficulty durability: offline/reconnect '+relation,async()=>{
    const key='globerun_mode_v1', local=new Map([['globerun_newgame_at','100']]),store={},d=device(store,local);
    await d.login(); store.offline=true;
    d.run(`const set=localStorage.setItem; let fault=true;
      localStorage.setItem=function(k,v){if(fault&&k==='globerun_mode_v1')return;return set.call(this,k,v)};`);
    d.mode.set('hard');d.mode.onTourCleared();
    assert.equal(await d.cloud.flush(),false);
    d.run('fault=false');store.offline=false;
    store.data={...store.data,revision:store.data.revision+1,newGameAt:relation==='older'?99:relation==='equal'?100:101,
      mode:{id:'easy',picked:true,tourMin:'easy',cleared:{easy:2}}};
    assert.equal(await d.cloud.flush(),true);
    const fresh=device({},local);
    assert.equal(fresh.mode.state.cleared.hard,1);
    assert.equal(fresh.mode.state.cleared.easy,2);
    assert.equal(fresh.mode.state.id,relation==='newer'?'easy':'hard');
    assert.equal(fresh.mode.state.lastClear,relation==='newer'?null:'hard');
    assert.equal(store.data.mode.cleared.hard,1);
  });
}

test('difficulty durability: new tour discards stale pending choice but keeps lifetime clear',async()=>{
  const key='globerun_mode_v1',local=new Map([['globerun_newgame_at','100']]),d=device({},local);
  d.run(`const set=localStorage.setItem;let fault=true;
    localStorage.setItem=function(k,v){if(fault&&k==='globerun_mode_v1')return;return set.call(this,k,v)};`);
  d.mode.set('hard'); d.mode.onTourCleared();
  assert.equal(await d.cloud.flush(),false);
  d.run('fault=false;resetProgressForNewGame(200)');
  assert.equal(await d.cloud.flush(),true);
  const fresh=device({},local);
  assert.equal(fresh.mode.state.picked,false);
  assert.equal(fresh.mode.state.lastClear,null);
  assert.equal(fresh.mode.state.tourMin,null);
  assert.equal(fresh.mode.state.cleared.hard,1);
});

test('difficulty retry schema guard: only the tested mixed-scope snapshot opts in',()=>{
  const d=device({});
  const keys=d.run('Object.keys(SaveStore.SCHEMA).filter(k=>SaveStore.SCHEMA[k].retryLatest)');
  assert.deepEqual([...keys],['globerun_mode_v1']);
  assert.equal(d.run('SaveStore.SCHEMA.globerun_mode_v1.scope'), 'tour');
  assert.deepEqual([...d.run('SaveStore.SCHEMA.globerun_mode_v1.carry')],['cleared']);
  assert.equal(d.run('SaveStore.SCHEMA.globerun_mode_v1.retryEarned'),undefined);
});

test('difficulty durability: retry joins a new lifetime sibling but preserves latest choice',async()=>{
  const key='globerun_mode_v1',local=new Map([['globerun_newgame_at','100']]),d=device({},local);
  d.run(`const set=localStorage.setItem;let fault=true;
    localStorage.setItem=function(k,v){if(fault&&k==='globerun_mode_v1')return;return set.call(this,k,v)};`);
  d.mode.set('hard'); d.mode.set('easy'); d.mode.noteWin();
  local.set(key,JSON.stringify({id:'normal',picked:true,cleared:{normal:2,hard:3}}));
  d.run('fault=false');
  assert.equal(await d.cloud.flush(),true);
  const fresh=device({},local);
  assert.equal(fresh.mode.state.id,'easy');
  assert.equal(fresh.mode.state.tourMin,'easy');
  assert.equal(fresh.mode.state.cleared.normal,2);
  assert.equal(fresh.mode.state.cleared.hard,3);
});

// The final-clear receipt belongs only to the tour that earned it. Remote
// adoption, repeated merge, offline upload and reload use the identical
// repair boundary; no later setting can change the difficulty it records.
for (const relation of ['older','equal','newer']) {
  for (const missing of ['mode','special','cleared']) {
    test('final completion cloud reconciliation '+relation+'/'+missing, async () => {
      const key='globerun_mode_v1', local=new Map([['globerun_newgame_at','100'],
        [key,JSON.stringify({id:'hard',picked:true,tourMin:'hard',cleared:{normal:2}})]]), store={}, d=device(store,local);
      const tour=relation==='older'?99:relation==='equal'?100:101;
      const mode={id:'easy',picked:true,tourMin:'easy',lastClear:'easy',cleared:{easy:3,normal:2}};
      const special={finalBeaten:true,endingSeen:false,finalClear:{difficulty:'easy',count:3}};
      const remote={newGameAt:tour,revision:1,records:{'seoul__car':35},
        mode:missing==='mode'?{id:'hard',picked:true,tourMin:'hard',cleared:{normal:2}}:mode,
        special:missing==='special'?{}:special,
        cleared:missing==='cleared'?{}:{'final-city':true}};
      store.data=remote; store.offline=true; await d.login();
      assert.equal(await d.cloud.flush(),false);
      store.offline=false;
      assert.equal(await d.cloud.flush(),true);
      assert.equal(await d.cloud.flush(),true);
      const fresh=device({},local);
      fresh.run('refreshStoredTourProgress()');
      const expected=relation!=='older';
      assert.equal(fresh.special.state.finalBeaten,expected);
      assert.equal(fresh.mode.lastClear,expected?'easy':null);
      assert.equal(fresh.mode.state.cleared.easy,expected?3:missing==='mode'?0:3);
      assert.equal(fresh.mode.state.cleared.normal,2);
      assert.equal(fresh.app.clearedRegions['final-city'],expected?true:undefined);
      assert.equal(store.data.special.finalBeaten,expected);
      assert.equal(store.data.mode.lastClear,expected?'easy':null);
      assert.equal(store.data.records['seoul__car'],35,'lifetime best survives all tour relations');
      if(expected) {
        fresh.run('resetProgressForNewGame(200); refreshStoredTourProgress()');
        assert.equal(fresh.special.state.finalBeaten,false);
        assert.equal(fresh.special.state.finalClear,undefined);
        assert.equal(fresh.mode.lastClear,null);
        assert.equal(fresh.mode.state.cleared.easy,3);
        assert.equal(fresh.app.clearedRegions['final-city'],undefined);
      }
    });
  }
}
test('legacy final completion without a receipt does not invent a difficulty or a count',()=>{
  const d=device({},new Map([['globerun_newgame_at','100']]));
  d.cloud._merge({newGameAt:100,special:{finalBeaten:true,endingSeen:true},cleared:{'final-city':true},
    mode:{id:'hard',picked:true,tourMin:'hard',cleared:{normal:2}}});
  d.run('refreshStoredTourProgress()');
  assert.equal(d.mode.lastClear,null);
  assert.equal(d.mode.state.cleared.hard,0);
  assert.equal(d.special.state.endingSeen,true);
});
for (const receipt of [{difficulty:'constructor',count:2},{difficulty:'hard',count:-1},
  {difficulty:'easy',count:1.5},{difficulty:'hard',count:'3'}, {difficulty:'hard',count:0}]) {
  test('invalid final receipt does not earn a mark: '+JSON.stringify(receipt),()=>{
    const d=device({},new Map([['globerun_newgame_at','100']]));
    d.cloud._merge({newGameAt:100,special:{finalBeaten:true,finalClear:receipt}});
    assert.equal(d.special.state.finalClear,undefined);
    assert.equal(d.mode.lastClear,null);
    assert.equal(d.mode.state.cleared.hard,0);
  });
}
test('final receipt is ignored without its final flag, and preserves other special rewards',()=>{
  const d=device({},new Map([['globerun_newgame_at','100']]));
  d.cloud._merge({newGameAt:100,special:{finalBeaten:false,finalClear:{difficulty:'hard',count:1},perks:{hearts:1}}});
  assert.equal(d.special.state.finalClear,undefined);
  assert.equal(d.mode.lastClear,null);
  assert.equal(d.special.state.perks.hearts,1);
});
test('repeated receipt merge uses an absolute count and keeps the previously seen ending',()=>{
  const d=device({},new Map([['globerun_newgame_at','100']]));
  const special={finalBeaten:true,endingSeen:true,finalClear:{difficulty:'normal',count:4}};
  d.cloud._merge({newGameAt:100,special});
  d.cloud._merge({newGameAt:100,special:{...special,endingSeen:false,finalClear:{difficulty:'normal',count:2}}});
  assert.equal(d.mode.lastClear,'normal');
  assert.equal(d.mode.state.cleared.normal,4);
  assert.equal(d.special.state.endingSeen,true);
  assert.equal(d.special.state.finalClear.count,4);
});

// Training is a lifetime fact. Losing access to a local cache must never
// clear it on a different device, including a retry of the same revision.
for (const [remote, local] of [[10, 11], [10, 10], [11, 10]]) {
  for (const fault of ['ignore', 'throw', 'read']) {
    test('training durability: remote ' + remote + ' / local ' + local + ' / ' + fault, async () => {
      const store = {data: {newGameAt: remote, training: true, cleared: {seoul: true}}};
      const disk = new Map([['globerun_newgame_at', String(local)]]);
      const d = device(store, disk);
      d.run(`
        const getTraining = localStorage.getItem, setTraining = localStorage.setItem;
        let blocked = true;
        localStorage.getItem = k => {
          if (blocked && k === 'globerun_training_v1' && '${fault}' === 'read') throw Error('read');
          return getTraining(k);
        };
        localStorage.setItem = (k, v) => {
          if (blocked && k === 'globerun_training_v1' && '${fault}' !== 'read') {
            if ('${fault}' === 'throw') throw Error('write');
            return;
          }
          setTraining(k, v);
        };
      `);
      await d.login();
      assert.equal(store.data.training, true, 'the merge must not revoke training');
      assert.equal(store.data.newGameAt, Math.max(remote, local));
      assert.equal(!!store.data.cleared.seoul, remote >= local);
      d.run('blocked = false');
      assert.equal(await d.cloud.flush(), true);
      assert.equal(disk.get('globerun_training_v1'), '1');
      const other = new Map();
      await device(store, other).login();
      assert.equal(other.get('globerun_training_v1'), '1');
    });
  }
}

for (const fault of ['read', 'ignore', 'throw']) {
  test('training durability: skip during commit / ' + fault, async () => {
    const store = {}, disk = new Map(), d = device(store, disk);
    await d.login();
    d.win('seoul', 3);
    store.beforeCommit = () => {
      store.beforeCommit = null;
      d.run(`
        const get = localStorage.getItem, set = localStorage.setItem;
        localStorage.getItem = k => {
          if (k === 'globerun_training_v1' && '${fault}' === 'read') throw Error('read');
          return get(k);
        };
        localStorage.setItem = (k,v) => {
          if (k === 'globerun_training_v1') {
            if ('${fault}' === 'throw') throw Error('write');
            return;
          }
          set(k,v);
        };
      `);
      skipTraining(d);
    };
    await d.cloud.signOut();
    assert.equal(store.data.training, true);
    assert.equal(store.data.stars.seoul, 3);
    assert.ok(d.signedOut, 'cloud copy is durable');
    d.run('localStorage.getItem = get; localStorage.setItem = set');
    assert.equal(await d.cloud.flush(), true);
    assert.equal(disk.get('globerun_training_v1'), '1');
  });
}

test('training durability: unreadable cache must not clear a known cloud revision', async () => {
  const store = {data: {training: true}}, d = device(store);
  await d.login();
  d.run(`const get = localStorage.getItem;
    localStorage.getItem = k => {
      if (k === 'globerun_training_v1') throw Error('read');
      return get(k);
    };`);
  d.win('seoul', 2);
  assert.equal(await d.cloud.flush(), true);
  assert.equal(store.data.training, true);
  assert.equal(store.data.stars.seoul, 2);
});

test('training durability: signed-in retry waits for device-only coaching but not a synced training cache', async () => {
  const store = {}, disk = new Map(), d = device(store, disk);
  await d.login();
  d.run(`const put = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_coach_v1') put(k,v); };`);
  skipTraining(d);
  await d.cloud.signOut();
  assert.equal(store.data.training, true);
  assert.ok(!d.signedOut);
  d.run('localStorage.setItem = put');
  store.offline = true;
  await d.cloud.signOut();
  assert.ok(d.signedOut);
  assert.equal(disk.get('globerun_coach_v1'), '1');
});

test('training durability: a read failure only at upload cannot acknowledge an omitted skip', async () => {
  const store = {}, d = device(store);
  await d.login();
  skipTraining(d);
  d.run(`const originalRead = localStorage.getItem;
    localStorage.getItem = k => {
      if (k === 'globerun_training_v1') throw Error('read');
      return originalRead(k);
    };`);
  await d.cloud.signOut();
  assert.ok(!d.signedOut || store.data.training, 'do not sign out with the cloud flag still false');
  d.run('localStorage.getItem = originalRead');
  if (!d.signedOut) await d.cloud.signOut();
  assert.ok(d.signedOut);
  assert.equal(store.data.training, true);
});

// "Start over" promises that the controls guide comes back. The page reloads right after it, and
// a signed-in player who trained earlier gets the cloud's training fact at every login and merge:
// that fact must not mark this device's free-ride lesson as learned again.
const guideAgain = d => d.run(`
  const FirstRun = {forgetHints() {}}, CoachTutorial = {KEY: 'globerun_coach_v1'}, TrainingRun = {done: () => true};
  ${section(src('05k_first_run'), 'const FirstGuide =', 'const ControlsHelp')}
  FirstGuide.again();
`);
for (const [label, remoteTour] of [['the cloud still on the old tour', 5], ['the new tour already uploaded', 9]]) {
  test('starting over keeps the controls lesson through the reload and later merges / ' + label, async () => {
    const store = {data: {newGameAt: remoteTour, training: true}};
    const disk = new Map([['globerun_newgame_at', '9'], ['globerun_training_v1', '1'], ['globerun_coach_v1', '1']]);
    guideAgain(device(store, disk));
    assert.equal(disk.has('globerun_coach_v1'), false);
    const reloaded = device(store, disk);
    await reloaded.login();
    reloaded.cloud._merge({...store.data, training: true});
    assert.equal(disk.has('globerun_coach_v1'), false, 'the lesson is still due');
    assert.equal(disk.get('globerun_first_guide_v1'), 'again');
    assert.equal(disk.get('globerun_training_v1'), '1');
  });
}

test('a device whose guided tour has begun keeps its lesson when training arrives from another device', async () => {
  const store = {data: {training: true}};
  const disk = new Map([['globerun_first_guide_v1', '1']]);
  await device(store, disk).login();
  assert.equal(disk.get('globerun_training_v1'), '1');
  assert.equal(disk.has('globerun_coach_v1'), false);
});

test('a new device of a trained player skips the lesson, and only training adopted there does', async () => {
  const store = {data: {training: true}}, disk = new Map();
  const d = device(store, disk);
  await d.login();
  assert.equal(disk.get('globerun_coach_v1'), '1');
  disk.delete('globerun_coach_v1'); disk.set('globerun_first_guide_v1', 'again');
  d.cloud._merge({...store.data});
  assert.equal(disk.has('globerun_coach_v1'), false);
});

test('an option this device could not store never holds up signing out', async () => {
  const store = {}, disk = new Map(), d = device(store, disk);
  await d.login();
  d.run(`const put = localStorage.setItem; localStorage.setItem = (k, v) => { if (k !== 'globerun_autogas') put(k, v); };
    SaveStore.write('globerun_autogas', '1');`);
  await d.cloud.signOut();
  assert.ok(d.signedOut);
  d.run('localStorage.setItem = put');
  await d.cloud.flush();
  assert.equal(disk.get('globerun_autogas'), '1');
});

// Rules 10/12: checked text writes belong to the tour that admitted them.
// Exercise both remaining tour text keys, across faults and recovery paths.
for (const [key, value] of [['globerun_locked_next_v8', 'city-2'], ['globerun_garage_hint', '1']]) {
  for (const fault of ['throw', 'ignore', 'read']) {
    test('tour text durability: ' + key + ' / ' + fault + ' / guest recovery', async () => {
      const local = new Map([['globerun_newgame_at', '100']]), d = device({}, local);
      d.run(`const textKey = ${JSON.stringify(key)}, textValue = ${JSON.stringify(value)};
        let fault = true; const putText = localStorage.setItem, getText = localStorage.getItem;
        localStorage.setItem = (k,v) => {
          if (fault && k === textKey && '${fault}' !== 'read') {
            if ('${fault}' === 'throw') throw Error('write');
            return;
          }
          putText(k,v);
        };
        localStorage.getItem = k => {
          if (fault && k === textKey && '${fault}' === 'read') throw Error('read');
          return getText(k);
        };`);
      assert.equal(d.run('SaveStore.write(textKey,textValue)'), false);
      assert.equal(d.run('SaveStore.local(textKey)'), value, 'live pending value');
      assert.equal(await d.cloud.flush(), false, 'do not promise durability during outage');
      d.run('fault = false');
      assert.equal(await d.cloud.flush(), true);
      assert.equal(local.get(key), value);
      assert.equal(device({}, local).run(`SaveStore.local(${JSON.stringify(key)})`), value);
    });
  }
  for (const reset of ['local', 'cloud']) {
    test('tour text durability: ' + key + ' / ' + reset + ' reset rejects pending old tour', () => {
      const local = new Map([['globerun_newgame_at', '100']]), d = device({}, local);
      d.run(`const textKey = ${JSON.stringify(key)}, textValue = ${JSON.stringify(value)};
        const putText = localStorage.setItem;
        localStorage.setItem = (k,v) => { if (k !== textKey) putText(k,v); };
        SaveStore.write(textKey,textValue); localStorage.setItem = putText;`);
      assert.equal(d.run('SaveStore.local(textKey)'), value);
      // Read immediately after advancing the stamp, before periodic retry.
      d.run(reset === 'local' ? 'resetProgressForNewGame(101)' : 'CloudSave._merge({newGameAt:101})');
      assert.equal(d.run('SaveStore.local(textKey)'), null);
      assert.equal(d.run('SaveStore.flushPending()'), true);
      assert.equal(local.has(key), false);
    });
  }
}
test('tour text durability: signed-in cloud acknowledgement cannot hide a failed local-only garage flag', async () => {
  const local = new Map(), store = {}, d = device(store, local); await d.login();
  d.run(`const putHint = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_garage_hint') putHint(k,v); };
    SaveStore.write('globerun_garage_hint','1');`);
  assert.equal(await d.cloud.flush(), false);
  d.run('localStorage.setItem = putHint');
  assert.equal(await d.cloud.flush(), true);
  assert.equal(local.get('globerun_garage_hint'), '1');
});
test('tour text durability: latest destination wins across offline changes and reconnect', async () => {
  const local = new Map(), store = {}, d = device(store, local); await d.login();
  store.offline = true;
  d.run(`const putNext = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_locked_next_v8') putNext(k,v); };
    app.lockedNextCityId = 'city-1'; savePbRecords();
    app.lockedNextCityId = 'city-2'; savePbRecords();`);
  assert.equal(await d.cloud.flush(), false);
  assert.equal(d.run("SaveStore.local('globerun_locked_next_v8')"), 'city-2');
  store.offline = false;
  d.run('localStorage.setItem = putNext');
  assert.equal(await d.cloud.flush(), true);
  assert.equal(local.get('globerun_locked_next_v8'), 'city-2');
  assert.equal(store.data.lockedNext, 'city-2');
  const other = device(store); await other.login();
  assert.equal(other.app.lockedNextCityId, 'city-2');
});

test('tour text durability: cloud-backed destination may be durable despite failed cache', async () => {
  const local = new Map(), store = {}, d = device(store, local); await d.login();
  d.run(`const putNext = localStorage.setItem;
    localStorage.setItem = (k,v) => { if (k !== 'globerun_locked_next_v8') putNext(k,v); };
    app.lockedNextCityId = 'city-2'; savePbRecords();`);
  assert.equal(await d.cloud.flush(), true);
  assert.equal(store.data.lockedNext, 'city-2');
  assert.equal(local.has('globerun_locked_next_v8'), false);
  d.run('localStorage.setItem = putNext');
  assert.equal(await d.cloud.flush(), true);
  assert.equal(local.get('globerun_locked_next_v8'), 'city-2');
});

// Progress that is only in memory is lost when the game is closed, so a player whose device
// stopped taking saves is told: once when it starts, once when it is over, never for every
// failed write, and not at all on a page that said at its start that it cannot save.
for (const fault of ['throw', 'ignore']) {
  test('the player is told once when saving stops and once when it is back: writes ' + fault, () => {
    const local = new Map(), d = device({}, local), said = [];
    d.cloud._toast = msg => said.push(msg);
    d.run(`let broken = false; const putSave = localStorage.setItem;
      localStorage.setItem = (k, v) => { if (broken && k.startsWith('globerun_')) { if ('${fault}' === 'throw') throw Error('quota'); return; } putSave(k, v); };
      let clock = 0; performance = { now: () => clock };`);
    const tick = () => d.run('clock += 2100; CloudSave.update()');
    tick(); tick();
    assert.deepEqual(said, [], 'nothing is said while saving works');
    d.run("broken = true; app.clearedRegions['city-0'] = true; app.cityStars['city-0'] = 3; savePbRecords()");
    tick();
    assert.equal(said.length, 1, 'said when the first retry fails too');
    assert.match(said[0], /저장하지 못하고/);
    d.run("app.clearedRegions['city-1'] = true; savePbRecords()");
    for (let i = 0; i < 5; i++) tick();
    assert.equal(said.length, 1, 'said once for the whole outage');
    d.run('broken = false');
    tick();
    assert.equal(said.length, 2, 'said when the progress is on the device again');
    assert.match(said[1], /다시 저장/);
    assert.equal(JSON.parse(local.get('globerun_cleared_v7'))['city-1'], true);
    for (let i = 0; i < 3; i++) tick();
    assert.equal(said.length, 2);
  });
}
test('a page that cannot save at all does not repeat itself through the save-health notice', () => {
  const d = device({}), said = [];
  d.cloud._toast = msg => said.push(msg);
  d.run(`let clock = 0; performance = { now: () => clock }; SaveStore.readOnly = true;
    app.clearedRegions['city-0'] = true; savePbRecords();
    for (let i = 0; i < 4; i++) { clock += 2100; CloudSave.update(); }`);
  assert.deepEqual(said, []);
  assert.equal(d.run('SaveStore.unsaved'), false);
});
