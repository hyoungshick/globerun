// node --test tools/qa/unit/offline_recovery.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {device, driveJourney, garageTabs} = require('../lib/save_fixture.cjs');
const {setup, radioFixture} = require('../lib/game_fixture.cjs');

// Drive admitted frames without pagehide, explicit save, another win or sign-out.
function fault(d, keys, kind) {
  d.app.keysBlocked = keys;
  d.app.fault = kind;
  d.app.at = 0;
  d.run(`
    performance = {now: () => app.at};
    let attempts = 0;
    const readDisk = localStorage.getItem, writeDisk = localStorage.setItem;
    localStorage.getItem = function(k) {
      if (app.fault === 'read' && app.keysBlocked.includes(k)) throw Error('read failed');
      return readDisk.call(this,k);
    };
    localStorage.setItem = function(k,v) {
      if (app.keysBlocked.includes(k)) {
        attempts++;
        if (app.fault === 'throw') throw Error('quota');
        if (app.fault === 'ignore') return;
      }
      return writeDisk.call(this,k,v);
    };
  `);
  return at => { d.app.at = at; d.run('CloudSave.update()'); };
}
const stars = 'globerun_stars_v1', parts = 'globerun_parts_v1', log = 'globerun_journey_v1';
for (const kind of ['throw','ignore','read']) {
  for (const session of ['guest','offline','uploading','synced']) {
    test('recover confirmed saves during play / '+kind+' / '+session, async () => {
      const store = {}, disk = new Map(), d = device(store,disk);
      if (session !== 'guest') await d.login();
      const frame = fault(d,[stars,parts,log],kind);
      let release;
      if (session === 'offline') store.offline = true;
      if (session === 'uploading') {
        const held = new Promise(resolve => { release = resolve; });
        store.beforeCommit = () => held;
        d.cloud.markDirty();
        frame(2000);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(d.cloud.writing,true);
      }
      try {
        d.win('seoul',3);
        d.run('savePbRecords(); Parts.merge({body:{car:1}})');
        driveJourney(d,2);
        d.run('Journey.save(true)');
        frame(5000);
        if (session === 'offline' || session === 'synced') {
          await d.cloud._inflight;
          if (session === 'offline') assert.equal(d.cloud.synced(),false);
        }
        const n = d.run('attempts');
        for (let i=1; i<=120; i++) frame(5000+i);
        assert.equal(d.run('attempts'),n,'persistent failure must not write every frame');
        disk.set(stars,'{"tokyo":2}');
        disk.set(parts,'{"engine":{"bike":1}}');
        d.app.fault = null;
        frame(30000);
        // Simulate sudden exit: a fresh guest has access to disk only.
        const fresh = device({},disk);
        assert.deepEqual(JSON.parse(disk.get(stars)),{seoul:3,tokyo:2});
        assert.equal(fresh.run('Parts.snapshot().body.car'),1);
        assert.equal(fresh.run('Parts.snapshot().engine.bike'),1);
        assert.equal(fresh.run('Journey.load().rams'),2);
        const stable = d.run('attempts');
        frame(60000);
        assert.equal(d.run('attempts'),stable,'clean cache must stay quiet');
      } finally {
        if (release) release();
        await d.cloud._inflight;
      }
      if (session === 'offline') {
        store.offline = false;
        frame(90000);
        await d.cloud._inflight;
        assert.equal(d.cloud.synced(),true);
        assert.deepEqual(store.data.stars,{seoul:3,tokyo:2});
        assert.equal(store.data.journey.rams,2);
      }
    });
  }
  test('recovery cannot turn a rejected purchase into a confirmed upgrade / '+kind, () => {
    const {local,a,b} = garageTabs();
    assert.ok(a.run("Parts.buy('slot','engine',0,currentTourId(),'bike')"));
    const frame = fault(b,[parts],kind);
    b.run('Parts.merge({ram:{car:1}})');
    assert.equal(b.run("Parts.buy('slot','body',0,currentTourId(),'car')"),false);
    b.app.fault = null;
    frame(30000);
    const saved = JSON.parse(local.get(parts));
    assert.deepEqual([saved.engine.bike,saved.ram.car,saved.body.car],[1,1,0]);
  });
  test('device-only hint and ordered radio recover without a page event / '+kind, () => {
    const disk = new Map(), d = radioFixture(setup(disk));
    const radio = 'globerun_tourstory_v1', hints = 'globerun_hints';
    const frame = fault(d,[radio,hints],kind);
    d.run("TourStory.onShard(1); SaveStore.write('globerun_hints',{jump:true})");
    disk.set(radio,'[2]');
    d.app.fault = null;
    frame(30000);
    assert.deepEqual(JSON.parse(disk.get(radio)),[1,2]);
    assert.ok(JSON.parse(disk.get(hints)).jump);
  });
}

for (const action of ['checkpoint','win','loss','merge']) {
  test('unreadable recap retains prior totals and adds pending activity once / '+action, async () => {
    const disk = new Map(), a = device({},disk), b = device({},disk);
    driveJourney(a,5);
    a.run('Journey.won(GLOBE_CITIES[1],false); Journey.lost("city-1")');
    const before = disk.get(log);
    const frame = fault(b,[log],'read');
    driveJourney(b,2);
    b.run({checkpoint:'Journey.save(true)',win:'Journey.won(GLOBE_CITIES[0],false)',
      loss:'Journey.lost("city-1")',merge:'Journey.merge({order:["city-3"]})'}[action]);
    assert.equal(disk.get(log),before,'unreadable is not empty');
    assert.equal(await b.cloud.flush(),false);
    b.app.fault = null;
    frame(30000);
    for (let i=0;i<2;i++) {
      const s = device({},disk).run('Journey.load()');
      assert.deepEqual([s.rams,s.sec,s.ride.car],[7,7,7]);
      assert.equal(s.mounts.car,action==='win'?2:1);
      assert.equal(s.losses['city-1'],action==='loss'?2:1);
      assert.deepEqual([...s.order],['city-1',...(action==='win'?['city-0']:action==='merge'?['city-3']:[])]);
      assert.ok(await b.cloud.flush());
    }
  });
}

for (const transition of ['handoff','new game','New Tour+','newer cloud']) {
  test('local retry honours ownership / '+transition, () => {
    const disk = new Map(), d = device({},disk);
    const frame = fault(d,[stars,parts,log],'throw');
    d.run('FinalDuel.cleanup = () => {}'); // no scene in the device fixture
    d.win('seoul',3);
    d.run('savePbRecords(); Parts.merge({engine:{car:1}}); Journey.ram(); Journey.save(true)');
    d.app.fault = null;
    if (transition === 'handoff') d.run('TabLock.canWrite=()=>false');
    if (transition === 'new game') d.run('resetProgressForNewGame(123)');
    if (transition === 'New Tour+') d.finishTour();
    if (transition === 'newer cloud') d.cloud._merge({newGameAt:123,stars:{tokyo:2}});
    const before = [...disk];
    frame(30000);
    assert.deepEqual([...disk],before);
    assert.ok(!JSON.parse(disk.get(stars)||'{}').seoul);
    assert.ok(!JSON.parse(disk.get(log)||'{}').rams);
  });
}

test('a missing recap baseline cannot be acknowledged or published as a complete save', async () => {
  const disk = new Map(), store = {}, d = device(store,disk);
  await d.login();
  disk.set(log,'{"rams":9}');
  const frame = fault(d,[log],'read');
  driveJourney(d,2);
  d.cloud.markDirty();
  assert.equal(await d.cloud.flush(),false);
  d.app.fault = null;
  frame(30000);
  await d.cloud._inflight;
  assert.equal(store.data.journey.rams,11);
  assert.equal(JSON.parse(disk.get(log)).rams,11);
  assert.equal(await d.cloud.flush(),true);
  assert.equal(store.data.journey.rams,11);
});

test('healthy quiet activity does not trigger recovery saves on each frame', () => {
  const d = device({});
  const frame = fault(d,[log],null);
  driveJourney(d,1);
  frame(30000);
  frame(60000);
  assert.equal(d.run('attempts'),0);
  assert.equal(d.run('Journey.load().rams'),1);
});

for (const faultAt of ['before flush','in flight']) {
  test('an interrupted explicit flush still retries quiet activity / '+faultAt,async()=>{
    const disk = new Map(), store = {}, d = device(store,disk);
    await d.login();
    const frame = fault(d,[log],'read');
    const interrupt = () => driveJourney(d,2);
    if (faultAt === 'before flush') interrupt();
    else {
      d.cloud.markDirty();
      store.beforeCommit = () => { delete store.beforeCommit; interrupt(); };
    }
    assert.equal(await d.cloud.flush(),false);
    d.app.fault = null;
    frame(30000);
    await d.cloud._inflight;
    assert.equal(JSON.parse(disk.get(log)).rams,2);
    assert.equal(store.data.journey.rams,2);
    assert.equal(d.cloud.synced(),true);
  });
}

test('a blocked recap does not strand other earned progress or churn revisions',async()=>{
  const disk = new Map(), store = {data:{newGameAt:0, journey:{rams:5}}}, d = device(store,disk);
  await d.login();
  const frame = fault(d,[log,stars],'read');
  d.win('seoul',3);
  d.run('savePbRecords()');
  driveJourney(d,2);
  assert.equal(await d.cloud.flush(),false);
  assert.equal(store.data.stars.seoul,3);
  assert.equal(store.data.journey.rams,5);
  const revision = store.data.revision;
  frame(30000);
  await d.cloud._inflight;
  assert.equal(store.data.revision,revision);
  d.app.fault=null;
  frame(60000);
  await d.cloud._inflight;
  assert.equal(store.data.journey.rams,7);
  assert.equal(d.cloud.synced(),true);
});
