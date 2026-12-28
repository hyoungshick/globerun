// node --test tools/qa/unit/stages.cjs
// stages tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


test('a MediaRecorder constructor failure does not leave the capture stream running', () => {
  const d=clipFixture(); d.app.failRecorder=true; d.run('recStart(0)');
  assert.equal(d.app.captureStreams[0].stopped,true);
  assert.equal(d.run('WinClips.rec'),null);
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
  vm.runInContext(fs.readFileSync(path.resolve(QA, '../../src/02_wasm_and_audio.js'), 'utf8').match(/function followK\([\s\S]*?\n    \}/)[0], ctx);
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

// The player drives on through WARNING and used to pass the monster, so the chase began with it
// behind the car. Whatever happened before the cut, the countdown opens with it down the road.
const cityBlocks = `
  world.nodes=[]; world.edges=[];
  const road=(a,b)=>{const p=world.nodes[a],q=world.nodes[b],dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);
    world.edges.push({a,b,ax:p.x,az:p.z,dx,dz,len,lenSq:len*len,nx:dz/len,nz:-dx/len,halfW:8}); p.adj.push(world.edges.length-1); q.adj.push(world.edges.length-1);};
  for(let j=0;j<7;j++)for(let i=0;i<7;i++)world.nodes.push({x:i*70-210,z:j*70-210,adj:[]});
  for(let j=0;j<7;j++)for(let i=0;i<7;i++){if(i<6)road(j*7+i,j*7+i+1);if(j<6)road(j*7+i,j*7+i+7);}
  BossNav.comp=null; app.activeCity=GLOBE_CITIES[0]; StageFlow.boss=world.boss=attackBoss;
  var facing=()=>{const vx=world.boss.x-app.px,vz=world.boss.z-app.pz,d=Math.hypot(vx,vz);return {d,ahead:(vx*Math.sin(app.heading)+vz*Math.cos(app.heading))/d};};
`;
for (const [label, px, pz, heading, mount] of [['driving north',2,-150,0.1,'car'],['driving south',-3,150,Math.PI-0.1,'hippo'],['driving east',-150,3,Math.PI/2+0.1,'bike'],['at a corner',208,60,0,'dino']]) {
  test('the countdown opens with the monster down the road: '+label, () => {
    const d=attackResources();
    d.run(cityBlocks);
    d.run(`Object.assign(app,{px:${px},pz:${pz},heading:${heading},mountId:'${mount}'}); attackBoss.x=${px}-Math.sin(${heading})*60; attackBoss.z=${pz}-Math.cos(${heading})*60;`);
    assert.ok(d.run('facing().ahead')<0,'the car had passed it');
    d.run('StageFlow.beginCountdown()');
    const f=d.run('facing()');
    assert.ok(f.ahead>0.35 && f.d>50 && f.d<170, JSON.stringify(f));
    assert.equal(d.run('attackBoss.mesh.position.x===attackBoss.x && attackBoss.mesh.position.z===attackBoss.z'),true);
    // it stands on its road and drives away from the car
    assert.ok(d.run('(()=>{const e=world.edges[attackBoss.edgeIdx];return Math.hypot(attackBoss.x-e.ax-e.dx*attackBoss.t,attackBoss.z-e.az-e.dz*attackBoss.t)})()')<1e-6);
    assert.ok(d.run('Math.sin(attackBoss.yaw)*(attackBoss.x-app.px)+Math.cos(attackBoss.yaw)*(attackBoss.z-app.pz)')>-1e-6);
  });
}

test('the mission card gives way to a countdown that still opens with the monster ahead', () => {
  const d=attackResources();
  d.run(cityBlocks);
  d.run(`Object.assign(app,{px:0,pz:-200,heading:0}); ChaseBrief.arm(); StageFlow.beginCountdown(); app.pz=150; app.heading=Math.PI;`);
  assert.equal(d.run('StageFlow.briefHold'),true);
  d.run('ChaseBrief.go()');
  assert.equal(d.run('StageFlow.briefHold'),false);
  assert.ok(d.run('facing().ahead')>0.35);
});

test('the final duel and bonus stages keep their own monster positions', () => {
  const d=attackResources();
  d.run(cityBlocks);
  for (const c of ['FINAL_CITY','BONUS_CITY']) {
    d.run(`app.activeCity=${c}; attackBoss.x=11; attackBoss.z=12; StageFlow._monsterDownTheRoad()`);
    assert.deepEqual([d.run('attackBoss.x'),d.run('attackBoss.z')],[11,12]);
  }
});

test('the globe opens on the stop the result card announced', () => {
  const lobby = extra => {
    const d=setup();
    d.run(`globeGroup=cityWorldGroup=playerRoot=skyMesh=new THREE.Group(); scene=new THREE.Scene();
      app.picked=null; focusGlobeOnCity=c=>{app.picked=c.id;}; FinalDuel.cleanup=CityEvents.reset=silent;
      syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=syncDriveBtn=silent;
      SpecialStages.state.done={}; app.runTour=currentTourId(); ${extra}; savePbRecords(); app.want=nextStopAfterWin().id; returnToEarthGlobe();`);
    return [d.app.picked,d.app.want];
  };
  const won=n=>`GLOBE_CITIES.slice(0,${n}).forEach(c=>{app.clearedRegions[c.id]=true;}); app.activeCity=GLOBE_CITIES[0]; app.mode='stageClear'; app.lastRunWon=true; app.lockedNextCityId=GLOBE_CITIES[9].id`;
  let [picked,want]=lobby(won(1));
  assert.equal(want,picked);
  assert.equal(picked,setup().run('GLOBE_CITIES[9].id'),'the drawn city, not the first one on the list');
  [picked,want]=lobby(won(3));   // a bonus stage is due
  assert.equal(picked,want);
  assert.match(picked,/bonus/);
});

test('a blow of the Titan takes a big bite, but never the whole ride at once', () => {
  const d=duelResources();
  d.run(`FeelFX.hurt=ScreenFlash.set=FXPool.spawnMetalDebris=syncMascotExpressionAndHeartDamage=renderTopRightHearts=ComicHit.show=FinalDuel._tip=FinalDuel._struck=silent; onHeartsZeroFinishRun=silent;
    app.activeCity=FINAL_CITY; app.phase='chase'; app.mode='driving'; app.currentStageStep=14; app.py=0; RetryCushion.streak={};
    FinalDuel._safe=()=>false; MountSkills.dodging=()=>false; Parts.state=Parts._none();`);
  const bite=(cause,hearts)=>d.run(`Object.assign(app,{hearts:${hearts},maxHearts:${hearts},invulnTimer:0}); FinalDuel._hurt(FinalDuel.HIT.${cause},0,0,'${cause}'); ${hearts}-app.hearts`);
  assert.ok(bite('leap',4)>=2, 'the pounce: '+bite('leap',4));
  assert.ok(bite('charge',5)>=1.5 && bite('beam',5)>=1.5);
  assert.ok(bite('spikes',5)>=1);
  for (const hearts of [2,3,4,5,7]) for (const c of ['leap','charge','beam','ram']) assert.ok(bite(c,hearts)<=hearts*0.5+0.13 && bite(c,hearts)<hearts, c+' on '+hearts+' hearts: '+bite(c,hearts));
  const full=bite('leap',7); d.run('RetryCushion.streak={[FINAL_CITY.id]:3}');
  assert.ok(bite('leap',7)<full, 'it eases after losses in a row');
});

test('the pounce opens the duel and comes back at least every third attack', () => {
  const d=duelResources();
  const seen=d.run(`(()=>{const F=FinalDuel,out=[];F.pool=F._hp(0);F.lastAtk='';F.sincePounce=2;F._startLeap=F._startLunge=F._castPath=F._castRain=F._beamShow=F._chargeUp=F._tip=silent;HQVoice.say=silent;
    for(let i=0;i<60;i++){const k=F._pickAttack(40,8);F._startAttack(k,attackBoss,40);out.push(k);} return out;})()`);
  assert.equal(seen[0],'leap');
  for (let i=0;i+3<=seen.length;i++) assert.ok(seen.slice(i,i+3).includes('leap'), seen.slice(i,i+3).join());
});

test('the Titan cannot be rammed in the air or while its charge runs you down', () => {
  const d=duelResources();
  const out=(state,y=0,dash=0)=>d.run(`FinalDuel.state='${state}'; FinalDuel.jumpY=${y}; app.superDashTimer=${dash}; BossLife.isAirborne(attackBoss)`);
  assert.equal(out('leapAir',1),true); assert.equal(out('stalk',4),true); assert.equal(out('lunge'),true);
  assert.equal(out('lunge',0,1),false,'a full dash into the charge still counts');
  assert.equal(out('stalk'),false); assert.equal(out('recover'),false);
});

test('no line in the final standoff talks about the missing music', () => {
  const lines=JSON.parse(fs.readFileSync(path.join(root,'assets/voice/manifest.json'),'utf8'));
  assert.doesNotMatch(JSON.stringify(lines),/no music|음악도/i);
  assert.doesNotMatch(game.source||script,/duel_start/);
});

// DEVELOPMENT.md: the Titan escape is mandatory from city 11 onward.
// SpecialStages owns the choice; the result's announced destination, the
// continue/auto flight and the globe must not disagree even if rings or
// GP have not yet been played (e.g. after a same-tour cloud union).
for (const n of [11,12,13,14,15]) {
  for (const done of [[],['RING_CITY'],['GP_CITY'],['RING_CITY','GP_CITY']]) {
    test('mandatory escape agrees with result, flight and globe: '+n+' / '+(done.join('+')||'no optional bonuses'), () => {
      const d=setup();
      d.run(`
        globeGroup=cityWorldGroup=playerRoot=skyMesh=new THREE.Group(); scene=new THREE.Scene();
        focusGlobeOnCity=c=>{app.picked=c.id;app.activeCity=c;};
        FinalDuel.cleanup=CityEvents.reset=silent;
        syncWorldTourProgressUI=renderCityChips=refreshLobbyBestLabel=syncDriveBtn=silent;
        StageTransit.begin=(_,c)=>{app.flown=c.id;};
        GLOBE_CITIES.slice(0,${n}).forEach(c=>{app.clearedRegions[c.id]=true;});
        SpecialStages.state.done={}; [${done.join(',')}].forEach(c=>{SpecialStages.state.done[c.id]=true;});
        app.runTour=currentTourId(); app.activeCity=GLOBE_CITIES[0];
        app.mode='stageClear'; app.lastRunWon=true; savePbRecords(); SpecialStages.save();
        app.announced=nextStopAfterWin().id; AutoAdvance.target=nextStopAfterWin();
        AutoAdvance.go(); returnToEarthGlobe();
      `);
      const escape=d.run('BONUS_CITY.id');
      assert.deepEqual([d.app.announced,d.app.flown,d.app.picked],[escape,escape,escape]);
    });
  }
}

// Owner's report, 2026-12-25: the Titan escape ran with no Titan and "14 m" standing still. The ride
// pick held the city's monster back, and the stage then looked for it where it no longer was.
for (const picked of [true, false]) test('a bonus stage gets the city monster ' + (picked ? 'after the ride pick' : 'without the ride pick (a retry)'), () => {
  const d = setup();
  d.run(`
    var titan = { spec: {}, mesh: { visible: true, userData: {}, position: { set() {} }, rotation: { set() {} } } }, got = 'none';
    StageFlow._showCityWorld = StageFlow._siren = StageFlow.showCountdown = () => {};
    BonusRunner._banner = BonusRunner._hud = () => {}; TourScope.later = () => 0;
    MountPick._buildRow = MountPick._sync = () => {}; MountPick.ring = { position: { set() {} } }; cityWorldGroup = { add() {} };
    BonusEscape.setup = (runner) => { got = runner.boss; }; BonusEscape.flyby = null;
    app.activeCity = BONUS_CITY; world.boss = titan; world.rampageVictims = []; StageFlow.boss = { spec: {}, mesh: null };
    refreshStoredTourProgress = () => true; Parts.refreshLocal = () => true;
    ${picked ? 'MountPick.open(() => BonusRunner.start(BonusEscape)); MountPick.active = false; MountPick.onDone();' : 'BonusRunner.start(BonusEscape);'}
  `);
  assert.ok(d.run('got === titan'), 'the stage has its Titan');
  assert.equal(d.run('world.boss'), null, 'and nothing else drives it');
});

test('one place holds the city monster back, and a new city starts with none held', () => {
  const src = section('const StageFlow = {', 'const TrainingRun = {') + section('const BonusRunner = {', 'const RingRush = {');
  assert.equal((src.match(/boss = world\.boss/g) || []).length, 1, 'only StageFlow.holdBoss takes it');
  assert.match(section('async function buildCityOpenWorld', 'world.trams = []'), /StageFlow\.boss = null/);
});

test('every attack of the final boss has a name and its own effect on the ride, and each is felt differently', () => {
  const d=duelResources();
  const r=JSON.parse(d.run(`(()=>{const F=FinalDuel,P=PhysicsArena,out={},snd=[];
    Impact.hit=(h)=>{snd.push(h);return {};}; F._shardBurst=silent; F._frostTick=silent; P.halted=()=>false; F.form=1;
    for(const c of Object.keys(F.CAUSE)){ Object.assign(app,{px:0,pz:10,heading:0,speed:40}); P.impVx=P.impVz=P.vy=P.squash=0; P.grounded=true; P.bossHitCooldown=0; MonsterKit.spinT=0; F.frostT=0;
      F._struck(c,0,0,c==='beam'?{x:-1,z:0}:c==='charge'?F._driven(Math.PI/2,{x:-5,z:0}):null);
      out[c]={x:P.impVx,z:P.impVz,vy:P.vy,squash:P.squash,spin:MonsterKit.spinT,frost:F.frostT,speed:app.speed,cd:P.bossHitCooldown}; }
    return JSON.stringify({out,causes:Object.keys(F.CAUSE).sort(),blows:Object.keys(F.BLOW).sort(),n:snd.length});})()`));
  assert.deepEqual(r.causes,r.blows); assert.equal(r.n,r.causes.length,'each is one collision');
  const o=r.out;
  assert.ok(o.leap.squash>0.3 && o.leap.z>20 && o.leap.spin>0,'the pounce flattens it and throws it out from under');
  assert.ok(o.charge.x>30 && o.charge.spin>0,'a charge carries it along with it: '+JSON.stringify(o.charge));
  assert.ok(o.beam.x<-15 && o.beam.frost>1 && o.beam.vy===0,'the beam sweeps it aside and freezes it');
  assert.ok(o.spikes.vy>8 && o.spikes.squash===0,'spikes toss it up');
  assert.ok(o.icicle.vy===0 && o.icicle.squash>0.3,'an icicle hammers it down');
  for (const c of r.causes) assert.ok(o[c].speed<40 && o[c].cd>=0.9, c+' costs speed, and being thrown at the boss is no ram');
});

test('a freeze or a flash in the duel means the racer was hit: a pounce that misses only shakes the ground', () => {
  for (const [px,want] of [[0,true],[60,false]]) {
    const d=duelResources();
    const r=JSON.parse(d.run(`(()=>{const F=FinalDuel,P=PhysicsArena; let freeze=0,flash=0; const fb=FeelFX.feedback; P.freeze=()=>freeze++; ScreenFlash.set=()=>flash++; P.halted=()=>false;
      F._shard=F._shardBurst=F._tip=F._scarAt=silent; Impact.hit=silent; ComicHit.show=FXPool.spawnMetalDebris=syncMascotExpressionAndHeartDamage=renderTopRightHearts=silent; RideDamage.take=silent; F._safe=()=>false; MountSkills.dodging=()=>false;
      Object.assign(app,{mode:'driving',phase:'chase',activeCity:FINAL_CITY,hearts:4,maxHearts:4,invulnTimer:0,px:${px},pz:0}); F.b=attackBoss; F.R=200; F.cx=F.cz=0; F.form=1; F.pounces=1; F.pool=F._hp(0);
      F.leapMark={visible:true,material:{color:{setHex:silent}}}; F.leapShadow={visible:true,scale:{setScalar:silent},material:{}};
      F.leap={t:9,k:0,x0:0,z0:20,x1:0,z1:0,y:0,locked:true}; F.state='leapAir'; F._updateLeap(attackBoss,.02,0);
      return JSON.stringify({freeze,flash,hearts:app.hearts,trauma:P.camTrauma});})()`));
    assert.equal(r.hearts<4,want); assert.equal(r.freeze>0,want,'freeze'); assert.equal(r.flash>0,want,'flash'); assert.ok(r.trauma>0.3,'the ground shakes either way');
  }
});

test('nothing marks a blow with a ring that spreads: only the pickup in Ring Rush does', () => {
  const files=fs.readdirSync(path.join(root,'src')).filter((f)=>f.endsWith('.js')&&!f.startsWith('01b'));
  const all=files.map((f)=>[f,fs.readFileSync(path.join(root,'src',f),'utf8')]);
  assert.deepEqual(all.filter(([,s])=>/spawnShockwave|_ringWave|comic-ring|machCone/.test(s)).map(([f])=>f),[]);
  assert.deepEqual(all.filter(([,s])=>/FXPool\.spawnRingPop\(/.test(s)).map(([f])=>f),['05i_special_stages.js']);
});

test('the blade of sound flies at the racer and is over once it has passed', () => {
  const d=duelResources();
  const run=(x)=>JSON.parse(d.run(`(()=>{const K=MonsterKit; K.hazards=[]; K.slowT=0; attackBoss.x=attackBoss.z=attackBoss.yaw=0; SfxBank.play=silent; MonsterSignature.update=silent; PhysicsArena.halted=()=>false; MountSkills.dodging=()=>false; world.boss=null;
    Object.assign(app,{mode:'driving',px:0,pz:20,py:0,superDashTimer:0,hyperWarpTimer:0,mountId:'car',speed:20}); K.fireSpecial(attackBoss,'sonic'); app.px=${x};
    for(let i=0;i<100&&!K.slowT;i++) K.update(1/60); return JSON.stringify({slow:K.slowT>0,left:K.hazards.length});})()`));
  assert.equal(run(0).slow,true); assert.deepEqual(run(9),{slow:false,left:0},'9 m to the side it goes by');
});

test('every mark on the ice is drawn over the sheet ice: circle, shadows, cracks, mines and the beam fan', () => {
  const d=duelResources();
  const r=JSON.parse(d.run(`(()=>{const F=FinalDuel; F.R=200;F.cx=F.cz=0;F.zones=[];F.mines=[];F.form=1;F._tip=SfxBank.play=silent; F._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
    const ice=F._iceMat(false).polygonOffsetFactor; F._startLeap(attackBoss); F._zone(0,0,5,1,false); F._zone(0,0,5,1,true); F._mine(1,1); F._scarAt(0,0,12); F._fanPose(attackBoss,0,-1.5,1,0); F._beamShow(true);
    return JSON.stringify({ice,marks:[F.leapMark,F.leapShadow,F.zones[0].ring,F.zones[1].ring,F.mines[0].ring,F.scar,F.beamFan,F.beam.userData.floor].map(m=>m.material.polygonOffset?m.material.polygonOffsetFactor:0)});})()`));
  assert.equal(r.marks.length,8); for (const f of r.marks) assert.ok(f<r.ice, 'a mark at '+f+' lies under the ice at '+r.ice);
});

test('a dash into the charge breaks it: the blow counts for more and leaves the boss reeling with its guard down', () => {
  for (const car of [false, true]) {
    const d=duelResources();
    const r=JSON.parse(d.run(`(()=>{const F=FinalDuel; F.form=${car?2:1}; F.car=${car}?attackBoss.mesh:null; F.state='${car?'dash':'lunge'}'; F.pool=F._hp(${car?1:0}); attackBoss.maxHp=F.pool; F.last=null; F.breaking=false; F.enraged=true;
      SfxBank.play=HQVoice.say=FXPool.addFloatingText=F._hideAim=F._rumble=F._enrage=silent; Object.assign(app,{px:0,pz:20}); attackBoss.x=attackBoss.z=0;
      const full=F.pool; F._onDamage(20);
      return JSON.stringify({lost:full-F.pool,state:F.state,open:F.openBonus,st:F.st,away:${car}?F.cvz:F.vz,recoil:F.recoil});})()`));
    assert.equal(r.lost, 20 * 1.5, 'the clash itself counts for more, once');
    assert.equal(r.state, 'recover'); assert.equal(r.open, true); assert.ok(r.st >= 2);
    assert.ok(r.away < 0, 'thrown back from the racer');
  }
});

test('the last blow holds the clock and puts it away; nothing pushes the countdown back up', () => {
  const d=setup();
  d.run("app.mode='driving'; app.phase='chase'; app.paused=false; app.stageMaxSec=60; CoachTutorial.timeScale=()=>1; RunClock.start(); RunClock.advance(1)");
  assert.equal(d.app.timeLeft, 59);
  d.run('FinalDuel.last={}; RunClock.advance(1)');
  assert.equal(d.app.timeLeft, 59, 'held');
  d.run('FinalDuel.last=null; RunClock.advance(1)');
  assert.equal(d.app.timeLeft, 58);
  const duel=fs.readFileSync(path.join(root,'src','05q_final_duel.js'),'utf8');
  assert.doesNotMatch(duel, /app\.timeLeft\s*=/, 'the duel never writes the countdown');
  assert.match(html, /#topCountdownWrap\.duel-held \{ visibility: hidden; \}/);
  assert.match(duel, /_lastStart\(\) \{[\s\S]{0,400}this\._clock\(false\)/);
});

test('the rink is laid when the final city is first shown, so the ride is never picked on the road under it', () => {
  const flow=fs.readFileSync(path.join(root,'src','05g_flow_voice_tension.js'),'utf8');
  assert.match(flow, /_showCityWorld\(\) \{\n[^\n]*isFinal\) FinalDuel\.stage\(\);[^\n]*\n\s*globeGroup\.visible = false;/);
  const d=duelResources();
  const r=JSON.parse(d.run(`(()=>{const F=FinalDuel; let laid=0, mood=0; F._ensureArena=()=>laid++; F._atmosphere=()=>{mood++; F.fog={};}; F.fog=null; F.stage(); F.stage();
    return JSON.stringify({laid,mood,px:app.px,pz:app.pz});})()`));
  assert.deepEqual(r, {laid:2, mood:1, px:-32, pz:0});
});

test('the takedown replay draws no rings, and its blast is a flash the racer rides out of', () => {
  const loop=fs.readFileSync(path.join(root,'src','06_live_api_gameloop_bootstrap.js'),'utf8');
  assert.doesNotMatch(loop, /matrixRings/);
  const world=fs.readFileSync(path.join(root,'src','05_openworld_signs_agents_items.js'),'utf8');
  const m=world.match(/shatterFireballs\.push\(\{ mesh: fbMesh, mat: fbMat, age: 0, maxAge: ([\d.]+) \}\)/);
  assert.ok(m && +m[1] <= 0.6, 'over within the first part of the last act');
  const grow=world.match(/const sc = 1\.0 \+ \(1 - \(1 - p\) \* \(1 - p\)\) \* ([\d.]+);/);
  assert.ok(grow && 2.2 * (1 + +grow[1]) < 9, 'never a dome over the ride');
});

test('a blow to the racer writes no number and no damage notice: only a named blow of the final boss is written', () => {
  const phys=fs.readFileSync(path.join(root,'src','04_physics_and_fx.js'),'utf8');
  const lose=section(phys,'      losePlayerHearts(','      // ');
  assert.doesNotMatch(phys, /`💔 -\$\{loss\}`/);
  const cond=fs.readFileSync(path.join(root,'src','05e_player_systems.js'),'utf8');
  assert.doesNotMatch(cond, /CHASSIS DAMAGED|차체 손상|LIMPING/);
});

test('the ride pick says what the MAX dash does and which ride suits the city, on a phone too', () => {
  assert.doesNotMatch(html, /#mountPick \.mp-skill small \{ display: none/, 'a phone held sideways used to hide the explanation');
  assert.doesNotMatch(html, /\.mp-chip\.rec::after \{ display: none/, 'the matching ride carries its star');
  const src = fs.readFileSync(path.join(root, 'src/05g_flow_voice_tension.js'), 'utf8');
  const sync = src.slice(src.indexOf('_sync(silent) {'), src.indexOf('// Fitted parts: this mount'));
  assert.match(sync, /badge\.classList\.toggle\('hidden', !match\)/);
  assert.match(sync, /<small>\$\{en \? sk\.descEn : sk\.descKo\}<\/small>/);
});

test('the shard counter in the lobby is named as the way into the passport, in both languages', () => {
  const at = html.indexOf('id="worldTourProgressBtn"'), btn = html.slice(at, html.indexOf('</button>', at));
  assert.match(btn, /id="lobbyPassportLabel">여권</);
  assert.match(btn, /id="worldTourCountText"/);
  const src = fs.readFileSync(path.join(root, 'src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  assert.match(src, /getElementById\('lobbyPassportLabel'\);\s+if \(pl\) pl\.textContent = app\.lang === 'en' \? 'PASSPORT' : '여권'/);
});

test('the opening says why all fifteen shards are needed, and every story line has a picture', () => {
  const d = setup(), scenes = d.run('STORY_SCENES'), last = scenes.opening[scenes.opening.length - 1];
  assert.match(last.ko, /열다섯/); assert.match(last.en, /all fifteen/);
  assert.doesNotMatch(JSON.stringify(scenes.opening), /남극|Antarctic/, 'where the Core sleeps stays a surprise');
  for (const [scene, lines] of Object.entries(scenes)) for (const p of lines)
    assert.ok(fs.existsSync(path.join(root, 'assets/story', `${p.art || p.id}.webp`)), `${scene}/${p.id} has a picture`);
  assert.match(d.run('Story._show.toString()'), /p\.art \|\| p\.id/);
});
