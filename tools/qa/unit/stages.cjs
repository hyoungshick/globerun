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

// Owner rule (2026-12): the monster is somewhere in the city, not put in front of the car, and it never
// jumps from one place to another. It is placed once, when the stage opens, on a main road picked at
// random; the rampage cut plays where it stands; the countdown does not move it; after GO the player
// drives to it, and the clock and the monster wait until the player is close. (Before this the monster
// was put 85 m ahead of the car at WARNING and moved again, hidden by the cut, to 45 m ahead at the
// countdown; the tests of that move were replaced by these.)
const cityBlocks = `
  world.nodes=[]; world.edges=[];
  const road=(a,b)=>{const p=world.nodes[a],q=world.nodes[b],dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);
    world.edges.push({a,b,ax:p.x,az:p.z,dx,dz,len,lenSq:len*len,nx:dz/len,nz:-dx/len,halfW:8}); p.adj.push(world.edges.length-1); q.adj.push(world.edges.length-1);};
  for(let j=0;j<7;j++)for(let i=0;i<7;i++)world.nodes.push({x:i*70-210,z:j*70-210,adj:[]});
  for(let j=0;j<7;j++)for(let i=0;i<7;i++){if(i<6)road(j*7+i,j*7+i+1);if(j<6)road(j*7+i,j*7+i+7);}
  BossNav.comp=null; app.activeCity=GLOBE_CITIES[0]; StageFlow.boss=world.boss=attackBoss;
  spawnVillainRampageDemoActors=silent;   // the people and cars in its way have their own test (stage GPU ownership)
  var facing=()=>{const vx=world.boss.x-app.px,vz=world.boss.z-app.pz,d=Math.hypot(vx,vz);return {d,ahead:(vx*Math.sin(app.heading)+vz*Math.cos(app.heading))/d};};
`;
const spot = `(()=>{const b=attackBoss,e=world.edges[b.edgeIdx],at=t=>Math.hypot(e.ax+e.dx*t-app.px,e.az+e.dz*t-app.pz);
  return {k:b.edgeIdx,t:b.t,x:b.x,z:b.z,d:at(b.t),end:at(Math.min(.9,b.t+StageFlow.RAMPAGE_RUN/e.len)),off:Math.hypot(b.x-e.ax-e.dx*b.t,b.z-e.az-e.dz*b.t),main:BossNav.inMain(e),
    mesh:b.mesh.position.x===b.x&&b.mesh.position.z===b.z&&b.mesh.visible,ahead:facing().ahead}})()`;
const at = d => [d.run('attackBoss.x'), d.run('attackBoss.z')];
const hunt = (px, pz, heading, extra = '') => {
  const d=attackResources();
  d.run(cityBlocks);
  d.run(`Object.assign(app,{px:${px},pz:${pz},heading:${heading}}); BossLife.animate=SoundStudio.playBossNitroSurge=FXPool.addFloatingText=silent;
    app.stomps=0; Impact.hit=()=>{app.stomps++}; attackBoss.mesh.userData.wheels=[];
    function frames(sec){for(let i=0;i<sec*20;i++)StageFlow.update(.05)}
    Math.random=()=>.5; StageFlow.active=true; StageFlow._placeMonster(1); ${extra}`);
  return d;
};

for (const [label, px, pz, heading] of [['from the middle of the city',0,0,0.1],['from a corner',208,-205,Math.PI],['from the edge',-150,3,Math.PI/2+0.1]]) {
  test('the stage opens with the monster on a main road somewhere in the city: '+label, () => {
    const d=attackResources();
    d.run(cityBlocks);
    d.run(`Object.assign(app,{px:${px},pz:${pz},heading:${heading}})`);
    const roads=new Set(), sides=new Set();
    for (const r of [0.02,0.21,0.4,0.6,0.79,0.98]) {
      d.run(`Math.random=()=>${r}; StageFlow.placed=false; StageFlow._placeMonster(1)`);
      const s=d.run(spot);
      assert.ok(s.d>=StageFlowClear && s.d<=StageFlowFar, 'somewhere in the city, not beside the car: '+JSON.stringify(s));
      assert.ok(s.end>=StageFlowClear, 'its rampage run does not end beside the car: '+JSON.stringify(s));
      if (label==='from the middle of the city') {
        // open ground all round in this fixture: the drive is the straight line, to within the grid
        assert.ok(s.d>=StageFlowNear-13 && s.d<=StageFlowFar+1, 'a drive of '+s.d+' m');
      }
      assert.ok(s.off<1e-6 && s.main && s.mesh, JSON.stringify(s));
      assert.equal(d.run('StageFlow.placed'),true);
      roads.add(s.k); sides.add(s.ahead>0);
    }
    assert.ok(roads.size>=4, 'picked at random: '+[...roads]);
    if (label==='from the middle of the city') assert.equal(sides.size,2,'it can be behind the car as well as in front of it');
  });
}
const StageFlowNear=150, StageFlowFar=320, StageFlowClear=110;

test('a retry opens with the monster nearer', () => {
  const d=attackResources();
  d.run(cityBlocks);
  d.run('Object.assign(app,{px:0,pz:0,heading:0})');
  assert.deepEqual([d.run('StageFlow.PLACE_NEAR'),d.run('StageFlow.PLACE_FAR'),d.run('StageFlow.PLACE_CLEAR')],[StageFlowNear,StageFlowFar,StageFlowClear]);
  for (const r of [0.1,0.5,0.9]) {
    d.run(`Math.random=()=>${r}; StageFlow._placeMonster(StageFlow.RETRY_SCALE)`);
    const s=d.run(spot), k=d.run('StageFlow.RETRY_SCALE');
    assert.ok(k<1 && s.d>=StageFlowClear*k && s.d<=StageFlowFar*k && s.end>=StageFlowClear*k, JSON.stringify(s));
  }
});

test('a road graph too small for the rule still gets a monster on its best road', () => {
  const d=attackResources();
  d.run(`const e={a:0,b:1,ax:0,az:0,dx:100,dz:0,len:100,lenSq:1e4,nx:0,nz:1,halfW:8};
    world.nodes=[{x:0,z:0,adj:[0]},{x:100,z:0,adj:[0]}]; world.edges=[e]; BossNav.comp=null; app.activeCity=GLOBE_CITIES[0]; spawnVillainRampageDemoActors=silent;
    StageFlow.boss=attackBoss; StageFlow.placed=false; StageFlow._placeMonster(1)`);
  assert.deepEqual([...at(d), d.run('attackBoss.edgeIdx'), d.run('StageFlow.placed')], [22,0,0,true]);
});

// The monster stands in the city during the free ride. Coming close brings WARNING early, touching it
// starts the fight at once; the first ride's lesson holds both, and only bounces the ride back.
const freeRide = (store, lesson) => {
  const d = coachRide(store);
  d.run(`StageFlow.boss={x:200,z:0,yaw:0,hitR:4,mesh:{visible:true}}; StageFlow.placed=true; app.rampages=0;
    StageFlow.startRampage=()=>{app.rampages++; StageFlow.phase=app.phase='qa-after-rampage';};
    BossLife.animate=BossLife.onHit=PhysicsArena.addImpactFeedback=FXPool.addFloatingText=silent;
    Object.assign(app,{px:0,pz:0,heading:Math.PI/2,speed:20,mountId:'car'}); ${lesson ? 'CoachTutorial.begin();' : ''} ride(1)`);
  return d;
};
test('driving close to the monster during the free ride brings WARNING early, and touching it starts the fight', () => {
  const seen = new Map([['globerun_coach_v1', '1']]);
  const d = freeRide(seen);
  assert.deepEqual([d.app.warned, d.app.rampages, d.app.phase], [0, 0, 'cruise'], 'far away: still the free ride');
  d.run('app.px=200-StageFlow.WAKE-1; ride(.1)');
  assert.equal(d.app.warned, 0);
  d.run('app.px=200-StageFlow.WAKE+1; ride(.1)');
  assert.deepEqual([d.app.warned, d.app.rampages], [1, 0]);
  const t = freeRide(seen);
  t.run('app.px=197; ride(.05)');
  assert.deepEqual([t.app.warned, t.app.rampages], [0, 1]);
  assert.ok(t.app.px < 200 - 4 - t.run('MOUNTS.car.radius'), 'bounced back out of it');
});
test('the lesson holds the monster: close to it nothing starts, and touching it only bounces the ride back', () => {
  const d = freeRide(undefined, true);
  assert.equal(d.run('CoachTutorial.holdsCruise()'), true);
  d.run('app.px=200-20; ride(.5)');
  assert.deepEqual([d.app.warned, d.app.rampages, d.app.phase], [0, 0, 'cruise']);
  d.run('app.px=197; app.speed=20; ride(.05)');
  assert.deepEqual([d.app.warned, d.app.rampages, d.app.phase], [0, 0, 'cruise']);
  assert.ok(d.app.px < 200 - 4 - d.run('MOUNTS.car.radius') && d.app.speed <= 6.001);
});

const roadMap = (nodes, roads) => `world.nodes=${JSON.stringify(nodes.map(([x,z])=>({x,z,adj:[]})))}; world.edges=[];
    const road=(a,b)=>{const p=world.nodes[a],q=world.nodes[b],dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);
      world.edges.push({a,b,ax:p.x,az:p.z,dx,dz,len,lenSq:len*len,nx:dz/len,nz:-dx/len,halfW:8}); p.adj.push(world.edges.length-1); q.adj.push(world.edges.length-1);};
    ${JSON.stringify(roads)}.forEach(([a,b])=>road(a,b));
    BossNav.comp=null; app.activeCity=GLOBE_CITIES[0]; StageFlow.boss=world.boss=attackBoss; spawnVillainRampageDemoActors=silent;
    var facing=()=>{const vx=world.boss.x-app.px,vz=world.boss.z-app.pz,d=Math.hypot(vx,vz);return {d,ahead:(vx*Math.sin(app.heading)+vz*Math.cos(app.heading))/d};};`;
const draws = (d, scale='1') => { const out=[]; for (let r=0;r<1;r+=0.04) { d.run(`Math.random=()=>${r}; StageFlow._placeMonster(${scale})`); out.push(d.run(spot)); } return out; };

test('a spot from which the rampage run would bring the monster to the car is not picked', () => {
  const d=attackResources();
  // road 0 runs straight at the car: only its far end leaves the run clear of it
  d.run(roadMap([[200,0],[0,0],[0,150],[200,150]],[[0,1],[1,2],[2,3]])+'Object.assign(app,{px:0,pz:0,heading:0});');
  const all=draws(d);
  assert.ok(all.every(s=>s.end>=StageFlowClear && s.d>=StageFlowClear), JSON.stringify(all.filter(s=>s.end<StageFlowClear)));
  assert.ok(new Set(all.map(s=>s.k)).size===2 && new Set(all.map(s=>s.x+','+s.z)).size>=4, 'spots all along the long roads');
});

test('a street across a row of buildings is a long way round: the spot is picked by the drive to it, not the straight line', () => {
  const d=attackResources();
  // the street 120 m to the north is behind a wall of buildings that ends 550 m to the east
  d.run(roadMap([[-300,0],[300,0],[300,120],[-300,120]],[[0,1],[1,2],[2,3]])+`Object.assign(app,{px:-250,pz:0,heading:Math.PI/2});
    PhysicsArena.wallAt=(x,z)=>z>40&&z<80&&x<280; app.spotChecks=0; const water=isWaterAt; isWaterAt=(x,z)=>{app.spotChecks++;return water(x,z)};`);
  const all=draws(d);
  assert.ok(all.every(s=>s.k===0 && s.x+250>=StageFlowNear-13 && s.x+250<=StageFlowFar+13), JSON.stringify(all.filter(s=>s.k!==0)));
  assert.ok(new Set(all.map(s=>s.x)).size>=4);
  // with the wall gone the same street is a short drive, and it is picked too
  d.run('PhysicsArena.wallAt=()=>false');
  assert.ok(draws(d).some(s=>s.k===2));
  // the ground is flooded once for a placement, not once for a spot
  d.run('app.spotChecks=0; StageFlow._placeMonster(1)');
  assert.ok(d.app.spotChecks>100 && d.app.spotChecks<=65*65, String(d.app.spotChecks));
});

for (const [label, px, pz, heading, mount] of [['driving north',2,-150,0.1,'car'],['driving south',-3,150,Math.PI-0.1,'hippo'],['driving east',-150,3,Math.PI/2+0.1,'bike'],['at a corner',208,60,0,'dino']]) {
  test('the countdown leaves the monster where it stands: '+label, () => {
    const d=attackResources();
    d.run(cityBlocks);
    d.run(`Object.assign(app,{px:${px},pz:${pz},heading:${heading},mountId:'${mount}'}); attackBoss.x=${px}-Math.sin(${heading})*60; attackBoss.z=${pz}-Math.cos(${heading})*60; StageFlow.active=true;`);
    const before=at(d);
    assert.ok(d.run('facing().ahead')<0,'the car had passed it');
    d.run('StageFlow.beginCountdown()');
    assert.deepEqual(at(d),before);
  });
}

test('the mission card gives way to a countdown, and the monster is still where it stood', () => {
  const d=attackResources();
  d.run(cityBlocks);
  d.run(`Object.assign(app,{px:0,pz:-200,heading:0}); attackBoss.x=70; attackBoss.z=-140; StageFlow.active=true; ChaseBrief.arm(); StageFlow.beginCountdown(); app.pz=150; app.heading=Math.PI;`);
  assert.equal(d.run('StageFlow.briefHold'),true);
  d.run('ChaseBrief.go()');
  assert.equal(d.run('StageFlow.briefHold'),false);
  assert.deepEqual(at(d),[70,-140]);
});

test('after GO the player drives to the monster: it rampages on the spot, and the clock and the chase wait', () => {
  const d=hunt(0,0,0);
  const before=at(d);
  d.run('StageFlow.beginCountdown(); StageFlow.startChase()');
  assert.equal(d.app.phase,'hunt');
  assert.deepEqual([d.run('StageFlow.holdsClock()'),d.run('StageFlow.holdsBoss()'),d.run('StageFlow.monsterWaits()'),d.run('RunClock.running()')],[true,true,true,false]);
  d.run('app.elapsedSec=0; frames(3); RunClock.advance(.05)');
  assert.equal(d.app.phase,'hunt');
  assert.equal(d.app.elapsedSec,0,'the drive to it is not time played');
  assert.deepEqual(at(d),before,'it does not travel while it waits');
  assert.ok(d.app.stomps>=2,'it jumps on the spot and the ground shakes where it lands');
  assert.ok(d.run('attackBoss.mesh.position.x===attackBoss.x && attackBoss.mesh.position.z===attackBoss.z'));
});

test('the monster runs when the player comes close: the chase and its clock start there, from where it stands', () => {
  const d=hunt(0,0,0);
  // the rampage left it 1.2 m off the middle of its road
  d.run('(()=>{const b=attackBoss,e=world.edges[b.edgeIdx];b.x+=e.nx*1.2;b.z+=e.nz*1.2;})(); StageFlow.beginCountdown(); StageFlow.startChase(); frames(2)');
  const before=at(d);
  // drive up to 60 m from it, on its own road, ahead of it
  d.run(`(()=>{const b=attackBoss,e=world.edges[b.edgeIdx];app.px=b.x+e.dx/e.len*60;app.pz=b.z+e.dz/e.len*60;})(); app.elapsedSec=7; app.timeLeft=3; frames(${1.3})`);
  assert.equal(d.app.phase,'chase');
  assert.deepEqual([d.run('StageFlow.holdsClock()'),d.run('StageFlow.holdsBoss()'),d.run('StageFlow.monsterWaits()')],[false,false,false]);
  assert.deepEqual([d.app.elapsedSec,d.app.timeLeft],[0,d.app.stageMaxSec]);
  assert.deepEqual(at(d),before,'no move at the moment the chase starts');
  assert.ok(Math.abs(d.run('attackBoss.laneOffset')-1.2)<1e-9 && d.run('attackBoss.latV')===0,'and its first step is taken from that very spot');
  assert.ok(d.run('(()=>{const b=attackBoss,e=world.edges[b.edgeIdx];return (e.dx*(b.x-app.px)+e.dz*(b.z-app.pz))*b.dir})()')>0,'it runs away from the player, not through the ride');
  assert.equal(d.run('attackBoss._physYaw===attackBoss.yaw && attackBoss._yawV===0 && attackBoss.curSpd===0'),true,'it turns and gets going with its own weight');
  // the ride came from ahead of it, so it has to turn right round: a spin on the spot, not a crawl backwards
  assert.deepEqual([d.run('attackBoss.aiState'),d.run('attackBoss.uturnTimer'),d.run('attackBoss.uturnStartYaw===attackBoss.yaw')],['UTURN',0.62,true]);
});

test('it lands before it runs, and it does not wait for ever', () => {
  const d=hunt(0,0,0);
  d.run('StageFlow.beginCountdown(); StageFlow.startChase(); frames(.2)');
  assert.equal(d.run('StageFlow._air'),true);
  d.run('app.px=attackBoss.x+30; app.pz=attackBoss.z; frames(.05)');
  assert.equal(d.app.phase,'hunt','in the air');
  d.run('frames(.4)');
  assert.equal(d.app.phase,'chase');
  const w=hunt(0,0,0);
  w.run('StageFlow.beginCountdown(); StageFlow.startChase(); frames(StageFlow.HUNT_MAX-1)');
  assert.equal(w.app.phase,'hunt');
  w.run('frames(1+StageFlow.STOMP_SEC)');
  assert.equal(w.app.phase,'chase','a player who never comes still gets a chase');
});

test('GO beside the monster starts the chase at once, and it runs away from the ride', () => {
  const d=hunt(0,0,0,`(()=>{const b=attackBoss,e=world.edges[b.edgeIdx];app.px=b.x+e.dx/e.len*40;app.pz=b.z+e.dz/e.len*40;})();`);
  const before=at(d);
  d.run('StageFlow.beginCountdown(); StageFlow.startChase()');
  assert.equal(d.app.phase,'chase');
  assert.deepEqual(at(d),before);
  assert.equal(d.run('attackBoss.dir'),-1);
  assert.equal(d.run('attackBoss.uturnTimer'),0.62);
  // facing away already: no spin
  const f=hunt(0,0,0,`(()=>{const b=attackBoss,e=world.edges[b.edgeIdx];app.px=b.x-e.dx/e.len*40;app.pz=b.z-e.dz/e.len*40;})();`);
  f.run('StageFlow.beginCountdown(); StageFlow.startChase()');
  assert.deepEqual([f.app.phase,f.run('attackBoss.dir'),f.run('attackBoss.uturnTimer||0')],['chase',1,0]);
});

test('the final duel, bonus stages, the training ground and the city drive keep their own monster and start at once', () => {
  const d=hunt(0,0,0);
  for (const c of ['FINAL_CITY','BONUS_CITY','TUTORIAL_CITY','GLOBE_CITIES[0]']) {
    d.run(`app.activeCity=${c}; app.cityDrive=${c==='GLOBE_CITIES[0]'}; attackBoss.x=211; attackBoss.z=12; attackBoss.dir=1; StageFlow.active=true;`);
    assert.equal(d.run('StageFlow._roams()'),false,c);
    d.run('StageFlow.beginCountdown(); StageFlow.startChase()');
    assert.deepEqual([...at(d),d.run('attackBoss.dir'),d.app.phase],[211,12,1,'chase'],c);
  }
});

test('the monster is a body while it waits: the ride bounces off it and cannot ram it yet', () => {
  const d=hunt(0,0,0);
  d.run(`PhysicsArena.addImpactFeedback=BossLife.onHit=silent; BossLife.contactR=()=>4; attackBoss.hitR=4;
    StageFlow.phase=app.phase='countdown'; StageFlow.briefHold=true; app.px=attackBoss.x+2; app.pz=attackBoss.z; app.speed=20; frames(.05)`);
  assert.ok(d.run('Math.hypot(app.px-attackBoss.x,app.pz-attackBoss.z)')>4+d.run('MOUNTS[app.mountId].radius'),'pushed back out');
  assert.ok(d.app.speed<=6.001);
  for (const phase of ['countdown','hunt','chase']) {
    const c=collisionFrame('ram',false,1000,`app.phase='${phase}'`);
    assert.equal(c.run('world.boss.hp')<1000, phase==='chase', phase);
  }
  for (const phase of ['hunt','chase']) {
    const c=collisionFrame('traffic',false,1000,`app.phase='${phase}'`);
    assert.equal(c.app.hearts<3, phase==='chase', 'no damage on the way to the monster: '+phase);
  }
});

test('the rampage run stops in front of a ride that stands on its road', () => {
  const run = pz => {
    const d=attackResources();
    d.run(`const e={a:0,b:1,ax:0,az:0,dx:200,dz:0,len:200,lenSq:4e4,nx:0,nz:1,halfW:8};
      world.nodes=[{x:0,z:0,adj:[0]},{x:200,z:0,adj:[0]}]; world.edges=[e]; world.rampageVictims=[];
      Object.assign(attackBoss,{edgeIdx:0,t:.22,x:44,z:0}); attackBoss.mesh.userData.wheels=[]; StageFlow.boss=attackBoss;
      Object.assign(app,{px:90,pz:${pz},introAct1Sec:5.4,bossIntroElapsed:1}); StageFlow._rampageRoom();
      for(let i=0;i<108;i++) updateVillainRampageDemoInner(attackBoss,.05,i*.05);`);
    return d.run('attackBoss.t*200');
  };
  assert.ok(Math.abs(run(3)-76)<1e-6, 'it stops 14 m short of the ride: '+run(3));
  assert.ok(run(60)>95, 'with the road clear it runs on: '+run(60));
});

// The Busan shark's street dive (owner, 2026-12: it was not clear whether the body under the road was a move
// or a bug). It goes in nose first, only its fin shows while it is under, the fin goes down and the ground
// swells before it comes up, and it breaches nose up. Nothing about it happens in one frame.
const sharkDive = (extra = '') => {
  const d = attackResources();
  d.run(`world.nodes=[{x:0,z:0,adj:[0]},{x:0,z:2000,adj:[0]}]; world.edges=[{a:0,b:1,ax:0,az:0,dx:0,dz:2000,len:2000,nx:1,nz:0,halfW:9}];
    Object.assign(app,{px:0,pz:40,py:0,hearts:3,mode:'driving'}); app.activeCity=GLOBE_CITIES[0];
    Object.assign(attackBoss,{x:0,z:100,yaw:0,edgeIdx:0,spec:{cityTheme:'busan_shark'},life:{lift:0,liftV:0,stallT:0}});
    var seen={hits:[],puffs:[],rings:0,marks:0,loop:0,chunks:0,hurt:0}, log=[];
    Impact.hit=(h)=>seen.hits.push(h); FXPool.spawnDriftPuff=(x,y,z)=>seen.puffs.push(x-attackBoss.x); FXPool.spawnShockwave=()=>seen.rings++;
    FXPool.spawnSkidMark=()=>seen.marks++; FXPool.spawnMetalDebris=(x,y,z,a,b,n)=>{seen.chunks+=n}; FXPool.addFloatingText=silent;
    SfxBank.loop=()=>({set:(g)=>{if(g>0)seen.loop++}}); MonsterSignature._hitPlayer=()=>seen.hurt++;
    var frames=(sec)=>{for(let i=0;i<Math.round(sec*60);i++){attackBoss.z+=.5;MonsterSignature.tick(attackBoss,1/60);const L=attackBoss.life;log.push({t:L.dive?L.dive.t:-1,y:L.sigY||0,p:L.sigPitch||0,u:!!L.sigUntouchable});}};
    ${extra} MonsterSignature.exec(attackBoss,'dive',null);`);
  return d;
};
test('the shark dives nose first, shows only its fin under the road, and can be rammed until it is under', () => {
  const d = sharkDive('app.pz=85;'), S = d.run('MonsterSignature.SINK'), L = () => d.run('attackBoss.life');
  assert.deepEqual([L().sigUntouchable, d.run('BossLife.isUnder(attackBoss)')], [false, false], 'still on the road when the move starts');
  d.run('frames(.3)');
  assert.ok(L().sigPitch > 0.35, 'nose down as it goes in: ' + L().sigPitch);
  assert.ok(L().sigY < -1 && L().sigY > S.fin, 'on its way down');
  assert.equal(L().sigUntouchable, false, 'half in: still a body');
  assert.equal(d.run('seen.hits.length'), 1, 'one hit of the road where it goes in');
  assert.deepEqual([d.run('seen.hits[0].b'), d.run('seen.hits[0].a')], ['stone', 'soft']);
  d.run('frames(.9)');
  assert.deepEqual([L().sigUntouchable, d.run('BossLife.isUnder(attackBoss)'), L().sigStill], [true, true, 1]);
  assert.ok(Math.abs(L().sigY - S.fin) < 0.05 && Math.abs(L().sigPitch) < 0.03, 'level, with the fin out: ' + L().sigY);
  const puffs = [...d.run('seen.puffs')];
  assert.ok(puffs.some(x => x > 1) && puffs.some(x => x < -1) && puffs.every(x => Math.abs(x) > 1), 'a wake thrown out to both sides of the fin');
  assert.ok(d.run('seen.marks') > 5 && d.run('seen.loop') > 30, 'a crack behind it and a rumble while it is under');
  assert.equal(d.run('seen.rings'), 0, 'no warning rings yet');
});
test('the fin goes under and the ground swells before the shark breaches nose up; the breach is one hit', () => {
  const d = sharkDive('app.pz=96;'), S = d.run('MonsterSignature.SINK'), L = () => d.run('attackBoss.life');
  d.run('frames(2.4-.2)');
  assert.ok(L().sigY < S.fin - 1, 'the fin is gone: ' + L().sigY);
  assert.ok(L().sigPitch < -0.2, 'nose up, under the road');
  assert.ok(d.run('seen.rings') >= 2 && L().sigUntouchable);
  assert.equal(d.run('seen.hurt'), 0);
  d.run('app.pz=attackBoss.z+2; frames(.25)');
  assert.deepEqual([L().sigUntouchable, L().softLand, L().liftV, L().stallT, d.run('seen.hurt'), d.run('seen.hits.length')], [false, true, 10, 1.8, 1, 2]);
  assert.ok(d.run('seen.hits[1].vn') > d.run('seen.hits[0].vn'), 'it comes out harder than it went in');
  assert.ok(d.run('seen.chunks') <= 16, 'a little rubble, not a cloud of it: ' + d.run('seen.chunks'));
  d.run('frames(.35); MonsterSignature.endMove(attackBoss); for(let i=0;i<90;i++){MonsterSignature.settle(attackBoss,1/60);log.push({y:attackBoss.life.sigY,p:attackBoss.life.sigPitch,t:-1})}');
  assert.deepEqual([L().sigY, L().sigPitch, L().sigStill], [0, 0, 0]);
  const log = [...d.run('log')];
  const dy = Math.max(...log.slice(1).map((r, i) => Math.abs(r.y - log[i].y))), dp = Math.max(...log.slice(1).map((r, i) => Math.abs(r.p - log[i].p)));
  assert.ok(dy < 0.75 && dp < 0.12, 'no frame moves the body more than a body moves: ' + dy + ' m, ' + dp + ' rad');
});
test('no street dive under a bridge: the shark comes up before the deck, and does not start one on it', () => {
  const d = sharkDive();
  d.run('frames(1); world.edges[0].isBridge=true; frames(.02)');
  assert.ok(d.run('attackBoss.life.dive.t') >= 2.4 - d.run('MonsterSignature.SINK.gather'));
  d.run('frames(.6)');
  assert.equal(d.run('attackBoss.life.dive.done'), true);
  const src = fs.readFileSync(path.resolve(QA, '../../src/05d_boss_life.js'), 'utf8');
  assert.match(src, /if \(L\.moveCd <= 0 && !\(edge && edge\.isBridge && L\.persona\.move === 'dive'\)\) this\._startMove/);
});
test('under the road nothing reaches the shark, not even a jumping ride; the falcon in the sky is out of reach from the ground only', () => {
  const ram = extra => collisionFrame('ram', false, 1000, `BossLife.isAirborne=b=>!!(b.life&&b.life.sigUntouchable); ${extra}`).run('world.boss.hp');
  assert.ok(ram('') < 1000);
  assert.equal(ram("world.boss.life={sigUntouchable:true,dive:{mode:'sink'}}; app.py=2;"), 1000, 'a jump does not reach under the road');
  assert.equal(ram("world.boss.life={sigUntouchable:true,dive:{mode:'sink'}};"), 1000);
  assert.equal(ram("world.boss.life={sigUntouchable:true,dive:{mode:'fly'}};"), 1000);
  assert.ok(ram("world.boss.life={sigUntouchable:true,dive:{mode:'fly'}}; app.py=2;") < 1000, 'the falcon rule is unchanged');
});
test('a daze wears off at any health: one breach, roar or perfect dodge does not leave the monster crawling', () => {
  const d = attackResources();
  d.run(`Object.assign(attackBoss,{hp:900,maxHp:1000,x:0,z:0,spec:{}}); BossLife._breakPart=MonsterSignature.settle=MonsterSignature.enterPhase2=silent;
    attackBoss.life={persona:{move:'none'},stallT:1.8,stallCd:6,moveCd:99,tele:0,moveT:0}; for(let i=0;i<60;i++) BossLife.updateAI(attackBoss,.05,null,200);`);
  assert.ok(d.run('attackBoss.life.stallT') <= 0, String(d.run('attackBoss.life.stallT')));
  assert.equal(d.run('BossLife.speedMult(attackBoss,.05)') > 0.5, true);
  // in the last quarter the engine stall still runs its own course, once per frame
  d.run('attackBoss.hp=200; attackBoss.life.stallT=1.2; FXPool.spawnDamageSmoke=SparkFX.burst=silent; for(let i=0;i<12;i++) BossLife.updateAI(attackBoss,.05,null,200);');
  assert.ok(Math.abs(d.run('attackBoss.life.stallT') - 0.6) < 1e-9);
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
  d.run(`FeelFX.hurt=ScreenFlash.set=FXPool.spawnMetalDebris=syncMascotExpressionAndHeartDamage=renderTopRightHearts=ComicHit.show=FinalDuel._tip=silent; onHeartsZeroFinishRun=silent;
    app.activeCity=FINAL_CITY; app.phase='chase'; app.mode='driving'; app.currentStageStep=14; app.py=0; RetryCushion.streak={};
    FinalDuel._safe=()=>false; MountSkills.dodging=()=>false; Parts.state={engine:0,body:0,ram:0,core:{}};`);
  const bite=(cause,hearts)=>d.run(`Object.assign(app,{hearts:${hearts},maxHearts:${hearts},invulnTimer:0}); FinalDuel._hurt(FinalDuel.HIT.${cause},0,0,0,null); ${hearts}-app.hearts`);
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

// Owner, 2026-12: no ring attack; attacks that come at you (a stomp, a pounce, a charge); a pounce that is
// seen to come down feet first on the racer; a beam that is seen and heard to fire and sweep.
test('the Titan has no ring attack: it stomps instead, and a stomp bites harder than the ring did', () => {
  const d=duelResources();
  const seen=d.run(`(()=>{const F=FinalDuel,out={};F.pool=F._hp(0)*.5;F._startLeap=F._startLunge=F._startStomp=F._castPath=F._castRain=F._beamShow=F._chargeUp=F._tip=silent;HQVoice.say=silent;
    for(let i=0;i<400;i++){F.sincePounce=0;F.lastAtk='';const k=F._pickAttack(30,8);out[k]=(out[k]||0)+1;} return JSON.stringify(out);})()`);
  const kinds=Object.keys(JSON.parse(seen)).sort();
  assert.deepEqual(kinds,['beam','charge','leap','rain','spikes','stomp']);
  assert.deepEqual([d.run('FinalDuel.HIT.ring'),d.run('FinalDuel.CAUSE.ring'),d.run('typeof FinalDuel._ringWave'),d.run('typeof FinalDuel._updateRings')],[undefined,undefined,'undefined','undefined']);
  assert.ok(d.run('FinalDuel.HIT.stomp')>=1.25 && d.run('FinalDuel.HIT.stomp')<d.run('FinalDuel.HIT.leap'));
  assert.match(d.run('FinalDuel.CAUSE.stomp[2]'),/발/);
  const src=fs.readFileSync(path.resolve(QA,'../../src/05q_final_duel.js'),'utf8');
  assert.doesNotMatch(src,/_ringWave|slamUp|'rings'/);
});

test('a pounce is shown in more frames and comes down feet first; a stomp raises one leg and drives it down', () => {
  const d=duelResources();
  d.run('FinalDuel.state="leapAir"; FinalDuel.landT=0;');
  const pose=k=>d.run(`(()=>{FinalDuel.leap={k:${k},side:1};return FinalDuel._poseNow()[0]})()`);
  assert.deepEqual([0.1,0.4,0.6,0.7,0.9].map(pose),['launch','hang','rear','rear','drive']);
  const P=d.run('FinalDuel.POSE');
  assert.ok(P.rear[2]<-0.2 && P.rear[1]<P.hang[1], 'it rears back over the racer, arms thrown up: '+P.rear);
  assert.ok(P.drive[2]<=0 && P.dive===undefined, 'and comes down feet first, not head first');
  // the legs: one foot cocked high while it rears, then both driven down, the leading one straight
  const legs=(k,side)=>d.run(`(()=>{const U={uLeg:{value:new THREE.Vector4()},uBody:{value:new THREE.Vector2()}};
    FinalDuel._legRig=()=>({U,lift:3,mesh:{matrixWorld:new THREE.Matrix4()}}); FinalDuel.stomp=null; FinalDuel.hop=null; FinalDuel.landT=0;
    FinalDuel.state='leapAir'; FinalDuel.leap={k:${k},side:${side}}; attackBoss.mesh.position.y=0; FinalDuel._crouchPose(attackBoss,1/60);
    return [U.uLeg.value.x,U.uLeg.value.y,U.uLeg.value.z,U.uLeg.value.w]})()`);
  const cocked=[...legs(0.78,1)], down=[...legs(1,1)], other=[...legs(0.78,-1)];
  assert.ok(cocked[0]<-1.4 && cocked[2]>1.5, 'the leading foot is drawn up high: '+cocked);
  assert.ok(Math.abs(cocked[0]-cocked[1])>0.3, 'the two legs are not doing the same thing');
  assert.ok(Math.abs(other[1]-cocked[0])<1e-9 && Math.abs(other[0]-cocked[1])<1e-9, 'the next pounce leads with the other foot');
  assert.ok(down[2]<0.15 && down[0]>-0.7 && down[0]<-0.3, 'the leading leg is straight down under it as it lands: '+down);
  const st=(up,downK)=>d.run(`(()=>{const U={uLeg:{value:new THREE.Vector4()},uBody:{value:new THREE.Vector2()}};
    FinalDuel._legRig=()=>({U,lift:3,mesh:{matrixWorld:new THREE.Matrix4()}}); FinalDuel.leap=null; FinalDuel.landT=0;
    FinalDuel.state=${downK}>0?'stompDown':'stompUp'; FinalDuel.st=FinalDuel.STOMP.down*(1-${downK}); FinalDuel.stomp={side:1,up:${up}}; FinalDuel._crouchPose(attackBoss,1/60);
    return [U.uLeg.value.x,U.uLeg.value.y,U.uLeg.value.z,U.uLeg.value.w,FinalDuel._poseNow()[0]]})()`);
  const raised=[...st(1,0)], driven=[...st(1,1)];
  assert.ok(raised[0]<-1.4 && raised[2]>1.6 && Math.abs(raised[1])<0.3 && raised[4]==='stompUp', 'one leg high, the other holding the weight: '+raised);
  assert.ok(driven[2]<0.1 && driven[0]>-0.7 && driven[4]==='stompDown', 'then straight down: '+driven);
  // the body pitches about its own side axis, whichever way it faces
  d.run(`FinalDuel.cleanup=silent; FinalDuel._lastClear=silent; try{FinalDuel._setup(attackBoss)}catch(e){app.setupErr=String(e)}`);
  assert.equal(d.run('attackBoss.mesh.rotation.order'),'YXZ', String(d.app.setupErr||''));
});

test('the chase camera looks up while a foot or the whole Titan comes down, and a stepped-on ride is flat and springs back', () => {
  const d=duelResources();
  const cam=(state,landT)=>d.run(`(()=>{app.mode='driving';FinalDuel.b=attackBoss;FinalDuel.state='${state}';FinalDuel.landT=${landT};return FinalDuel.camPounce()})()`);
  assert.deepEqual([cam('stalk',0),cam('leapAir',0)],[0,1]);
  assert.ok(cam('stompUp',0)>0.5 && cam('stompDown',0)>0.5 && cam('recover',0.5)>0.9 && cam('recover',0.1)>0 && cam('recover',0.1)<0.5);
  assert.ok(d.run('FinalDuel.CAM.up')>=0.28 && d.run('FinalDuel.CAM.back')>=10, 'up at the Titan, from far enough back to keep the ride and its red circle in view');
  const ys=[...d.run(`(()=>{MonsterKit.slowT=0;app.speed=40;PhysicsArena.vx=40;PhysicsArena.vz=0;FinalDuel._flatten();const out=[app.speed,MonsterKit.slowT];
    for(let i=0;i<70;i++)out.push(FinalDuel.flat(1/60));return out})()`)];
  assert.deepEqual([ys[0],ys[1]>0.5],[10,true],'pinned for a moment: most of its speed is gone');
  const f=ys.slice(2);
  assert.ok(f[0]<0.35 && f[10]<0.35, 'flat at once, and held: '+f[0]);
  assert.ok(Math.max(...f)>1.02 && Math.max(...f)<1.35, 'it springs back up past its own height: '+Math.max(...f));
  assert.equal(f[f.length-1],1,'and ends at exactly its own height');
  assert.equal(d.run('FinalDuel.flat(1/60)'),1);
  const boot=fs.readFileSync(path.resolve(QA,'../../src/06_live_api_gameloop_bootstrap.js'),'utf8');
  assert.match(boot,/FinalDuel\.flatT > 0\) \? FinalDuel\.flat\(dt\) : 1; playerRoot\.scale\.set\(1 \+ \(1 - flat\) \* 0\.3, flat, 1 \+ \(1 - flat\) \* 0\.3\)/);
});

test('the beam is fired, not switched on: it runs out and back, pulses with a buzz that rises as it sweeps, and leaves the ice burnt', () => {
  const d=duelResources();
  const r=JSON.parse(d.run(`(()=>{
    Object.assign(app,{activeCity:FINAL_CITY,runTour:currentTourId(),phase:'chase',mode:'driving',px:60,pz:-30,py:5,hearts:4,maxHearts:4,invulnTimer:0,superDashTimer:0,hyperWarpTimer:0,speed:0});
    RunEnd.begin();
    Object.assign(FinalDuel,{form:2,vx:0,vz:0,zones:[],mines:[],beamYaw:0,beamDir:-1,beamHit:false});
    FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
    FinalDuel._tip=FinalDuel._say=ComicHit.show=FinalDuel._shard=FinalDuel._hideMarkers=FinalDuel._hud=FinalDuel._legTick=FinalDuel._crouchPose=FinalDuel._bodyPose=FinalDuel._fence=HQVoice.say=silent;
    FinalDuel._contactR=()=>4; FinalDuel.b=attackBoss; attackBoss.life=null; attackBoss.x=attackBoss.z=attackBoss.yaw=0;
    const played=[], loops=[], lens=[], marks=[]; let sparks=0;
    SfxBank.play=(n,o)=>played.push([n,o&&o.rate,o&&o.pan]); SfxBank.loop=(n,k)=>({set:(g,rate)=>loops.push([n,k,rate])}); SfxBank.hear=(x,z)=>({pan:Math.max(-1,Math.min(1,x/60)),gain:1});
    FXPool.skidMarks=[1]; FXPool.spawnSkidMark=(x,z,yaw,hex)=>marks.push(hex); SparkFX.burst=()=>{sparks++};
    FinalDuel._beamShow(true); FinalDuel._beamShow(false);
    FinalDuel.state='beam'; FinalDuel.st=FinalDuel.beamDur=FinalDuel.BEAM.dur; FinalDuel.beam.scale.z=0.02; FinalDuel.beamBuzz=0.1;
    let n=0; while(FinalDuel.state==='beam'&&n++<200){FinalDuel.update(attackBoss,1/60);lens.push(FinalDuel.beam.scale.z);}
    return JSON.stringify({played,loops:loops.length,loopKey:loops[0],lens,marks,sparks,n,state:FinalDuel.state,vis:FinalDuel.beam.visible,pose:FinalDuel.POSE.beamFire});})()`));
  const buzz=r.played.filter(p=>p[0]==='laser_0');
  assert.ok(buzz.length>=18 && buzz.length<=24, 'a pulse about every 85 ms for as long as it fires: '+buzz.length);
  assert.ok(buzz[buzz.length-1][1]>buzz[1][1]+0.3, 'higher as the sweep goes on: '+buzz[1][1]+' to '+buzz[buzz.length-1][1]);
  assert.ok(new Set(buzz.map(p=>p[2])).size>3, 'heard from where the beam is, which moves');
  assert.equal(r.played[r.played.length-1][0],'laser_2','a last falling note as it dies');
  assert.ok(r.loops>=100 && r.loopKey[0]==='thrust_loop' && r.loopKey[1]==='beam', 'a roar held under it every frame');
  assert.ok(r.lens[0]<0.2 && r.lens[4]<0.6, 'it runs out from the chest: '+r.lens.slice(0,6));
  assert.equal(Math.max(...r.lens),1);
  assert.ok(r.lens[r.lens.length-2]<0.2, 'and runs back in at the end: '+r.lens.slice(-4));
  assert.ok(r.marks.length>=40 && r.marks.every(h=>h===0x2e1065) && r.sparks>=15, 'burnt lines behind the sweep and sparks at its front: '+r.marks.length+', '+r.sparks);
  assert.deepEqual([r.state,r.vis],['recover',false]);
  assert.ok(r.pose[1]>1, 'arms thrust forward while it fires');
  assert.ok(d.run('SfxBank.CHASE_LOOPS').includes('beam'), 'the roar is dropped at the run boundary');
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
