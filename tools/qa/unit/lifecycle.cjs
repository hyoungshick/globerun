// node --test tools/qa/unit/lifecycle.cjs
// lifecycle tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


test('an old recording error releases only its own tracks and cannot clear the next recorder', () => {
  const d=clipFixture(), a=d.run('recStart(0)'); d.run('WinClips.stop()');
  const b=d.run('recStart(1)'); a.onerror();
  assert.equal(d.run('WinClips.rec'),b);
  assert.equal(d.app.captureStreams[0].stopped,true);
  assert.equal(d.app.captureStreams[1].stopped,false);
});

test('a run boundary stops the lesson without marking it learned', () => {
  const d = coachRide();
  d.run('CoachTutorial.begin(); ride(2); TourScope.newRun()');
  assert.equal(d.run('CoachTutorial.active'), false);
  assert.equal(d.run("localStorage.getItem('globerun_coach_v1')"), null);
  assert.ok(d.get('coachOverlay').classList.contains('hidden'));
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
test('the winning AI frame is included in the persisted stage record',()=>{
  const d=terminalFrame();
  d.run('updateRunawayBossAI=()=>onBossBustedVictory(); aiBoundary()');
  assert.equal(d.run('app.records[currentStageKey()]'),21.05);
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
test('same-run consecutive roulette boxes each land once and reset cancels the result hide',()=>{
  const d=rouletteFixture();
  d.run('spin("boost"); advanceResourceClock(60); spin("time"); advanceResourceClock(1200)');
  assert.deepEqual(Array.from(d.run('won')),['boost','time']);
  d.run('ItemRoulette.reset()');
  assert.equal(d.run('ItemRoulette._hideT'),null);
  assert.equal(d.run('box.classList.contains("hidden")'),true);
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

for (const collects of ['none','some','all']) test('ring rush releases shared and picked-up ring resources: '+collects,()=>{
  const d=attackResources();
  d.run(`
    OpeningActionGuide.pads=[]; BonusRunner.setHud=silent;
    RingRush._goldMatcap=function(){return this._mc||(this._mc=new THREE.Texture())};
    RingRush._glintTex=function(){return this._gt||(this._gt=new THREE.Texture())};
    RingRush._chime=RingRush._whoosh=silent; FeelFX.flashColor=new THREE.Color();
    world.edges=[{len:90,name:'Training Loop',dx:90,dz:0,ax:0,az:0,nx:0,nz:1,halfW:8}];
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
for (const attack of ['zone','mine']) for (const lethal of [true,false]) {
  test('terminal final duel hazard boundary: '+attack+' lethal='+lethal,()=>{
    const d=duelResources();
    d.run(`
      Object.assign(app,{activeCity:FINAL_CITY,runTour:currentTourId(),phase:'chase',mode:'driving',px:0,pz:0,py:0,hearts:${lethal?.25:4},maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,damageTaken:0,speed:20});
      RunEnd.begin(); FirstRun.tryLastStand=()=>false; FinalDuel.form=2; FinalDuel.zones=[]; FinalDuel.mines=[];
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._tip=ComicHit.show=FinalDuel._shard=silent;
      let pending, before, after;
      if('${attack}'==='zone'){
        FinalDuel._zone(40,40,5,1,false);pending=FinalDuel.zones[0];before=pending.t;
        FinalDuel._zone(0,0,5,.01,false);
        FinalDuel._updateZones(.05);after=pending.t;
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
for (const attack of ['lunge','beam','dash','zone-to-zone','mine-to-zone']) for (const lethal of [true,false]) {
  test('terminal final duel controller boundary: '+attack+' lethal='+lethal,()=>{
    const d=duelResources();
    d.run(`
      Object.assign(app,{activeCity:FINAL_CITY,runTour:currentTourId(),phase:'chase',mode:'driving',px:0,pz:1,py:0,hearts:${lethal?.25:4},maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,damageTaken:0,speed:20});
      RunEnd.begin(); FirstRun.tryLastStand=()=>false;
      Object.assign(FinalDuel,{form:2,st:1,state:'cast',vx:0,vz:0,cv:0,cvx:0,cvz:0,lungeHit:false,lungeYaw:0,dashYaw:0,beamYaw:0,beamDir:1,beamHit:false,zones:[],mines:[],_carDim:{hd:6,hw:8}});
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._tip=ComicHit.show=FinalDuel._shard=FinalDuel._hideMarkers=FinalDuel._hud=FinalDuel._legTick=silent;
      FinalDuel._contactR=()=>4;
      attackBoss.life=null; attackBoss.x=attackBoss.z=attackBoss.yaw=0;
      FinalDuel._zone(40,40,5,1,false);
      var later=FinalDuel.zones[0], beforeT=later.t;
      if('${attack}'==='lunge')FinalDuel.state='lunge';
      if('${attack}'==='beam'){FinalDuel.state='beam';app.pz=20;FinalDuel._beamShow(true);FinalDuel._beamShow(false);}
      if('${attack}'==='dash'||'${attack}'==='mine-to-zone'){FinalDuel.car=attackBoss.mesh;FinalDuel.state='${attack}'==='dash'?'dash':'recover';}
      if('${attack}'==='zone-to-zone')FinalDuel._zone(app.px,app.pz,5,.01,false);
      if('${attack}'==='mine-to-zone'){FinalDuel._mine(app.px,app.pz);FinalDuel.mines[0].t=1;}
      FinalDuel.update(attackBoss,.02);
    `);
    assert.equal(d.run('RunEnd.is("loss")'),lethal);
    assert.equal(d.app.mode,lethal?'timeUp':'driving');
    assert.equal(d.run('later.t===beforeT'),lethal,'the controller cannot advance another hazard after loss');
  });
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

for (const scope of ['run','tour','page']) {
  test(scope+' callbacks reject queued delivery after cancellation or completion',()=>{
    const d=setup(); runClock(d);
    d.run(`
      let calls=0;
      const id=TourScope.later(()=>calls++,1,'${scope}');
      const queued=timers.get(id).fn;
      TourScope.cancel(id); queued();
      const next=TourScope.later(()=>calls++,1,'${scope}');
      const once=timers.get(next).fn;
      advanceResourceClock(1); once();
    `);
    assert.equal(d.run('calls'),1);
  });
  for(const boundary of ['newRun','newTour']) test(scope+' interval crossing '+boundary+' inside its own tick',()=>{
    const d=setup(); runClock(d);
    d.run(`let calls=0; const handle=TourScope.every(()=>{if(++calls===1) TourScope.${boundary}()},10,'${scope}');
           advanceResourceClock(10)`);
    const alive=scope==='page'||(scope==='tour'&&boundary==='newRun');
    assert.equal(d.run('TourScope._timers.has(handle)'),alive);
    assert.equal(d.run('timers.has(handle.id)'),alive);
    d.run('advanceResourceClock(10);TourScope.cancel(handle)');
    assert.equal(d.run('calls'),alive?2:1);
  });
}

test('boundary cleanup cannot cancel a replacement task and effect in the next run',async()=>{
  const d=setup(); runClock(d);
  d.run(`
    let finishNext, nextResult, releases=0;
    const never=new Promise(()=>{});
    const old=TourScope.task().until(never,()=>{
      nextResult=TourScope.task().until(new Promise(r=>finishNext=r)).catch(()=>-1);
    }).catch(e=>TourScope.ended(e));
    TourScope.runEffect('hud',()=>TourScope.runEffect('hud',()=>releases++));
    TourScope.newRun(); finishNext(42);
  `);
  assert.equal(await d.run('old'),true);
  assert.equal(await d.run('nextResult'),42);
  assert.equal(d.run('releases'),0);
  assert.equal(d.run('TourScope.newRun(); releases'),1);
});

test('cleanup failure cannot strand the rest of the reset',async()=>{
  const d=setup();runClock(d);
  d.run(`
    let resets=0;
    TourScope.onRunReset(()=>resets++);
    const pending=new Promise(()=>{});
    const broken=TourScope.task().until(pending,()=>{throw Error('cleanup')}).catch(e=>TourScope.ended(e));
    const other=TourScope.task().until(pending).catch(e=>TourScope.ended(e));
    TourScope.newRun();
  `);
  assert.equal(await d.run('broken'),true);
  assert.equal(await d.run('other'),true);
  assert.equal(d.run('resets'),1);
  assert.equal(d.run('TourScope._awaits.size'),0);
});

test('every delayed entry rejects unknown lifetimes',()=>{
  const d=setup();
  for(const expr of ["ticket('runs')","bind(()=>{},'runs')","later(()=>{},1,'runs')","every(()=>{},1,'runs')","task('runs')"])
    assert.throws(()=>d.run('TourScope.'+expr),/scope/);
});

test('repeated retries drain all run resources while longer lifetimes survive',async()=>{
  const d=setup(); runClock(d);
  const result=await d.run(`(async()=>{
    const ended=[], releases=[], fired=[];
    const never=new Promise(()=>{});
    TourScope.later(()=>fired.push('page'),1000,'page');
    for(let tour=0;tour<10;tour++){
      TourScope.later(()=>fired.push('tour'),1000,'tour');
      for(let race=0;race<10;race++){
        const id=tour*10+race;
        TourScope.later(()=>fired.push(id),100,'run');
        TourScope.every(()=>fired.push(id),100,'run');
        TourScope.runEffect('card',()=>releases.push(id),500);
        ended.push(TourScope.task().until(never,()=>{},{ms:400}).catch(e=>TourScope.ended(e)));
        TourScope.newRun();
        if(timers.size!==2 || TourScope._timers.size!==2 || TourScope._awaits.size ||
           TourScope._runEffects.size) throw Error('resource leak at '+id);
      }
      TourScope.newTour();
    }
    advanceResourceClock(1000);
    return [fired.join(','),releases.length,new Set(releases).size,(await Promise.all(ended)).every(Boolean),timers.size];
  })()`);
  assert.deepEqual(Array.from(result),['page',100,100,true,0]);
});

// A frame that throws must never leave a frozen picture: one bad frame is skipped, and frames that
// keep failing end on the recovery card with input released (FrameGuard).
test('frames that keep failing end on the recovery card; a few bad frames pass', () => {
  const d = setup();
  const out = JSON.parse(d.run(`(() => {
    console.error = silent;
    let ran = 0; const bad = () => { throw new Error('a bug in some module'); }, good = () => { ran++; };
    app.mode = 'driving'; app.keys.up = true;
    for (let i = 0; i < FrameGuard.LIMIT - 1; i++) FrameGuard.run(bad, 0);
    const almost = { stuck: FrameGuard.stuck, bad: FrameGuard.bad };
    FrameGuard.run(good, 0);                                   // a good frame: the count starts over
    const healed = FrameGuard.bad;
    for (let i = 0; i < FrameGuard.LIMIT; i++) FrameGuard.run(bad, 0);
    const before = ran; FrameGuard.run(good, 0);               // stopped: no frame runs behind the card
    return JSON.stringify({ almost, healed, stuck: FrameGuard.stuck, ranAfter: ran - before, up: !!app.keys.up });
  })()`));
  assert.deepEqual(out.almost, { stuck: false, bad: 44 }, 'short of the limit the game goes on');
  assert.equal(out.healed, 0);
  assert.equal(out.stuck, true);
  assert.equal(out.ranAfter, 0);
  assert.equal(out.up, false, 'held input is released');
  const card = d.get('gfxTrouble');
  assert.ok(card?.classList.contains('on'), 'the recovery card is up');
  assert.match(card.innerHTML, /게임이 멈췄어요/);
  assert.match(card.innerHTML, /다시 시작/);
  card.querySelector('.gt-btn').click();
  assert.equal(d.window.reloaded, true, 'its button starts the game again');
});

test('every frame runs through FrameGuard, and a failed start-up ends on the same card', () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const tick = code.slice(code.indexOf('function tick(nowMs)'), code.indexOf('const FrameGuard = {'));
  assert.match(tick, /^function tick\(nowMs\) \{\s*requestAnimationFrame\(tick\);\s*FrameGuard\.run\(frameWork, nowMs\);\s*\}\s*(\/\/[^\n]*\s*)*$/, 'tick schedules and guards all work, without an unguarded prelude');
  const frame = code.slice(code.indexOf('function frameWork(nowMs)'), code.indexOf('const GfxTrouble = {'));
  assert.match(frame, /^function frameWork\(nowMs\) \{\s*(?:\/\/[^\n]*\s*)*if \(typeof Gate !== 'undefined' && !Gate\.frame\(\)\) return false;/, 'admission itself is the first guarded operation');
  assert.ok(!/requestAnimationFrame\(tick\)/.test(frame), 'the work itself never reschedules: a throw cannot stop the loop');
  assert.match(code, /addEventListener\('load', \(\) => \{\s*bootstrap\(\)\.catch\(\(e\) => \{[^}]*FrameGuard\.fail\(e\);/);
});

// Rule 13: every operation of a frame (including admission and prelude) is guarded.
// Rule 3: fatal recovery is terminal for gameplay; the recovery control remains usable.
for (const prefix of ['Gate.frame', 'RunEnd.tick', 'SoundStudio.beginFrame', 'PerfHUD.beginTick']) {
  test('a persistent fault in '+prefix+' stops on the recovery card', () => {
    const d = setup();
    d.run(`console = {...console, error:silent}; app.mode='globe';
      let calls=0; ${prefix}=()=>{calls++; throw Error('frame prelude fault')};
      for(let i=0;i<FrameGuard.LIMIT;i++) tick(1000+i);`);
    assert.equal(d.run('FrameGuard.stuck'), true);
    assert.equal(d.run('calls'), d.run('FrameGuard.LIMIT'));
    d.run('tick(2000); tick(2001)');
    assert.equal(d.run('calls'), d.run('FrameGuard.LIMIT'), 'terminal frame must not execute even its prelude');
    assert.ok(d.get('gfxTrouble').classList.contains('on'));
    d.get('gfxTrouble').querySelector('.gt-btn').click();
    assert.equal(d.window.reloaded, true);
  });
}

for (const order of ['fatal before graphics loss', 'graphics loss before fatal']) {
  test('fatal recovery survives context restoration: '+order, () => {
    const d=setup();
    d.run("console = {...console,error:silent}; app.mode='globe'");
    if(order==='fatal before graphics loss') d.run("FrameGuard.fail(Error('fatal')); GfxTrouble.onLost({preventDefault:silent})");
    else d.run("GfxTrouble.onLost({preventDefault:silent}); FrameGuard.fail(Error('fatal'))");
    const card=d.get('gfxTrouble');
    assert.match(card.innerHTML,/게임이 멈췄어요/);
    d.run('GfxTrouble.onRestored()');
    assert.equal(d.run('GfxTrouble.lost'),false);
    assert.ok(card.classList.contains('on'));
    assert.match(card.innerHTML,/게임이 멈췄어요/);
    card.querySelector('.gt-btn').click();
    assert.equal(d.window.reloaded,true);
  });
}

test('ordinary graphics restoration still dismisses the recoverable card', () => {
  const d=setup();
  d.run("app.mode='globe'; GfxTrouble.onLost({preventDefault:silent}); GfxTrouble.onRestored()");
  assert.equal(d.run('GfxTrouble.lost'),false);
  assert.equal(d.get('gfxTrouble').classList.contains('on'),false);
});

test('fatal recovery survives a rejected emergency save', async () => {
  const d=setup();
  d.run("console = {...console,error:silent}; let attempts=0; CloudSave._flushLocal=()=>{attempts++; throw Error('save fault')}; FrameGuard.fail(Error('fatal'))");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(d.run('attempts'),1);
  assert.ok(d.get('gfxTrouble').classList.contains('on'));
  d.get('gfxTrouble').querySelector('.gt-btn').click();
  assert.equal(d.window.reloaded,true);
});

test('denied frames neither run the prelude nor erase preceding failures', () => {
  const d=setup();
  d.run(`console = {...console,error:silent}; let prelude=0;
    FrameGuard.run(()=>{throw Error('first fault')},1000);
    Gate.frame=()=>false; RunEnd.tick=()=>prelude++; tick(1001); tick(1002);`);
  assert.equal(d.run('prelude'),0);
  assert.equal(d.run('FrameGuard.bad'),1);
  assert.equal(d.run('FrameGuard.stuck'),false);
  d.run('FrameGuard.run(silent,1003)');
  assert.equal(d.run('FrameGuard.bad'),0);
});
