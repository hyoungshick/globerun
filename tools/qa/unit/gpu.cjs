// node --test tools/qa/unit/gpu.cjs
// gpu tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');


for (const boundary of ['same run', 'newRun', 'newTour']) {
  test('scheduled audio buffer starts respect '+boundary, () => {
    const d=setup();
    d.run(`
      app.sources=[];
      const node=()=>({connect:silent,gain:{value:0},playbackRate:{value:0},
        start(t){this.at=t;},stop(){this.stopped=true; if(this.onended)this.onended();}});
      SfxBank.ctx={currentTime:1,createBufferSource(){const s=node(); app.sources.push(s); return s;},createGain:node};
      SfxBank.out=node(); SfxBank.buffers.test={};
      SfxBank.play('test'); SfxBank.play('test',{delay:.1}); SfxBank.play('test',{delay:1});
      SfxBank.ctx.currentTime=1.2;
    `);
    if (boundary !== 'same run') d.run('TourScope.'+boundary+'()');
    assert.deepEqual([...d.app.sources].map(s=>!!s.stopped),[false,false,boundary!=='same run']);
    assert.deepEqual([...d.app.sources].map(s=>s.at),[1,1.1,2]);
  });
}

test('pieces too small or too flat to show in the shadow map stop casting; the rest keep their shadow', () => {
  const root = path.resolve(QA, '../../src');
  const sb = fs.readFileSync(path.join(root, '05j_static_batcher.js'), 'utf8');
  const code = sb.slice(sb.indexOf('    const ShadowCasters = {'), sb.indexOf('    window.ShadowCasters = ShadowCasters;'));
  const THREE = require(path.resolve(QA, '../../vendor/three.min.js'));
  const SC = vm.runInNewContext(code + '; ShadowCasters', { THREE });
  const mk = (w, h, d, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.position.y = y; m.castShadow = true; return m; };
  const g = new THREE.Group();
  const bolt = mk(0.1, 0.1, 0.2, 1), pad = mk(4, 0.1, 6, 0.05), body = mk(1.6, 0.5, 3.5, 0.6), pole = mk(0.2, 6, 0.2, 3), sign = mk(2, 0.1, 1, 3);
  const big = new THREE.Group(); big.scale.setScalar(4); const scaledBolt = mk(0.1, 0.1, 0.2, 1); big.add(scaledBolt);
  g.add(bolt, pad, body, pole, sign, big);
  assert.equal(SC.trim(g), 2);
  assert.ok(!bolt.castShadow && !pad.castShadow, 'a bolt and a pad on the ground cast none');
  assert.ok(body.castShadow && pole.castShadow && sign.castShadow, 'a car body, a pole and a raised sign keep theirs');
  assert.ok(scaledBolt.castShadow, 'size is judged in the world, after the model scale');
  const boot = fs.readFileSync(path.join(root, '06_live_api_gameloop_bootstrap.js'), 'utf8');
  assert.match(boot, /playerRoot\.traverse\(\(ch\) => \{ if \(ch\.isMesh\) ch\.castShadow = !ch\.userData\.noShadow; \}\);\n\s*try \{ ShadowCasters\.trim\(playerRoot\); \}/);
  assert.match(fs.readFileSync(path.join(root, '05_openworld_signs_agents_items.js'), 'utf8'), /ShadowCasters\.trim\(cityWorldGroup\)[\s\S]{0,200}StaticBatcher\.merge\(/, 'trimmed before the city is batched');
  assert.match(fs.readFileSync(path.join(root, '03_textures_globe_mascots.js'), 'utf8'), /lug\.userData\.noShadow = true/);
});

for (const kind of ['bubble','sonic','banana','oil']) for(const end of ['expire','reset','grandprix cleanup']) {
  test('attack GPU resources: '+kind+' '+end,()=>{
    const d=attackResources();
    d.run(`
      MonsterKit.fireSpecial(attackBoss,'${kind}');
      watchAttack(MonsterKit.hazards.flatMap(h=>[h.mesh,h.ring]), Object.values(MonsterKit._peel||{}));
      if('${end}'==='expire') MonsterKit.update(20);
      else if('${end}'==='reset') MonsterKit.reset();
      else GrandPrix.cleanup();
    `);
    assert.equal(d.run('MonsterKit.hazards.length'),0);
    assert.equal(d.run('cityWorldGroup.children.length'),0,'warning rings must also leave on reset');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}
test('one expired banana retires only its own warning, not another banana or the shared peel',()=>{
  const d=attackResources();
  d.run(`
    MonsterKit.fireSpecial(attackBoss,'banana');
    var first=MonsterKit.hazards[0], second=MonsterKit.hazards[1];
    watchAttack([first.mesh,first.ring],Object.values(MonsterKit._peel));
    first.life=0; MonsterKit.update(.01);
  `);
  assert.equal(d.run('second.mesh.parent===cityWorldGroup&&second.ring.parent===cityWorldGroup'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for(const kind of ['barrage','throw','tailwall','web']) for(const end of ['expire','reset']) {
  test('signature GPU resources: '+kind+' '+end,()=>{
    const d=attackResources();
    d.run(`
      MonsterSignature.exec(attackBoss,'${kind}',null);
      watchAttack(MonsterSignature.marks.concat(MonsterSignature.hazards).flatMap(h=>[h.mesh,h.shell]));
      if('${end}'==='expire') MonsterSignature.update(20); else MonsterSignature.reset();
    `);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['expire','cleanup']) {
  // The escape's attack meshes are the leap's landing circle, shadow and beam (the spikes and frost
  // roar were removed with the 2026-12 rebuild); each is released at landing and at cleanup.
  test('escape leap circle, shadow and beam GPU resources: '+end,()=>{
    const d=attackResources();
    d.run(`
      BonusEscape.b=attackBoss; attackBoss.life=null; app.heading=0; app.px=0; app.pz=0; app.speed=20;
      BonusEscape._landingSpot=()=>({x:0,z:60}); BonusEscape._hit=silent;
      BonusEscape._startLeap();
      watchAttack([BonusEscape.leap.mark,BonusEscape.leap.shadow,BonusEscape.leap.beam]);
      if('${end}'==='expire'){BonusEscape._updateLeap(1);BonusEscape._updateLeap(2);}
      else BonusEscape.cleanup();
    `);
    assert.equal(d.run('BonusEscape.leap'),null);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['expire','clear']) {
  test('duel zone GPU resources: '+end,()=>{
    const d=attackResources();
    d.run(`
      FinalDuel.R=200; FinalDuel.cx=FinalDuel.cz=0; FinalDuel.zones=[];
      FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
      FinalDuel._contactR=()=>4;
      FinalDuel._zone(0,0,5,1,false); FinalDuel._zone(10,10,5,1,true);
      watchAttack(FinalDuel.zones.flatMap(h=>[h.ring,h.w]),
        [FinalDuel._discGeo,FinalDuel._coneGeo,...Object.values(FinalDuel._texs)]);
      if('${end}'==='expire'){FinalDuel._dropZone(1);FinalDuel._dropZone(0);}
      else FinalDuel._clearHazards();
    `);
    assert.equal(d.run('cityWorldGroup.children.length'),0);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

test('charge warning geometry is retired on normal completion',()=>{
  const d=attackResources();
  d.run(`
    app.phase='chase'; app.px=30; app.pz=0;
    MonsterKit.type=()=>MONSTER_TYPES.assault; attackBoss.life.chargeCd=0; attackBoss.stunTimer=0;
    BossNav.nearestMain=()=>null;
    MonsterKit.updateCharge(attackBoss,.01,30);
    watchAttack([attackBoss.life.charge.line]);
    MonsterKit._endCharge(attackBoss,true);
  `);
  assert.equal(d.run('attackBoss.life.charge'),null);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('escape leap landing mark is retired on abort',()=>{
  const d=attackResources();
  d.run(`
    BonusEscape.b=attackBoss;
    var mark=new THREE.Mesh(new THREE.RingGeometry(.75,1,40),new THREE.MeshBasicMaterial());
    cityWorldGroup.add(mark); BonusEscape.leap={mark};
    watchAttack([mark]); BonusEscape.cleanup();
  `);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('city rebuild before attack reset does not dispatch a second disposal',()=>{
  const d=attackResources();
  d.run(`
    MonsterKit.fireSpecial(attackBoss,'bubble'); watchAttack([MonsterKit.hazards[0].mesh]);
    disposeCityObjects(cityWorldGroup); cityWorldGroup.remove(...cityWorldGroup.children);
    MonsterKit.reset();
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for (const end of ['normal','abort']) test('grand prix podium props are retired on '+end,()=>{
  const d=attackResources();
  d.run(`
    var prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillText:silent,fillRect:silent})}:prevCreate(name);
    playerRoot=new THREE.Group();
    Celebration.start=silent;   // screen confetti is a DOM canvas, not a podium prop
    GrandPrix._prep(); GrandPrix.pProg=0; GrandPrix.ceremonyDone=false;
    var finished=0;
    GrandPrix.ceremony(()=>finished++);
    watchAttack([GrandPrix._pod.g,GrandPrix._pod.trophy]);
    if('${end}'==='normal') GrandPrix._endCeremony(); else GrandPrix.cleanup();
  `);
  assert.equal(d.run('finished'),end==='normal'?1:0);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
test('grand prix track decor retires instance buffers, geometry, materials and sign textures',()=>{
  const d=attackResources();
  d.run(`
    var prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillText:silent,fillRect:silent})}:prevCreate(name);
    GrandPrix._prep(); GrandPrix.decor=GrandPrix._buildDecor();cityWorldGroup.add(GrandPrix.decor);
    watchAttack([GrandPrix.decor]); var instanceDisposals=0,instanceCount=0;
    GrandPrix.decor.traverse(o=>{if(o.isInstancedMesh){instanceCount++;o.addEventListener('dispose',()=>instanceDisposals++);}});
    GrandPrix.cleanup();
  `);
  assert.equal(d.run('cityWorldGroup.children.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  assert.equal(d.run('instanceDisposals'),d.run('instanceCount'));
});

test('duel mine cleanup after a city sweep cannot dispose a crystal twice',()=>{
  const d=attackResources();
  d.run(`
    FinalDuel.mines=[];FinalDuel._tex=function(k){this._texs=this._texs||{};return this._texs[k]||(this._texs[k]=new THREE.Texture())};
    FinalDuel._mine(1,2);watchAttack([FinalDuel.mines[0].g]);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    FinalDuel._popMine(0,false);
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
for (const end of ['all hits','break','swap','cleanup','city sweep']) {
  test('duel armour GPU lifetime: '+end,()=>{
    const d=duelResources();
    d.run(`
      FinalDuel._buildArmour(attackBoss);
      watchAttack(FinalDuel.armour.map(p=>p.m));
      FinalDuel._dropArmour(3,1,2);
    `);
    assert.equal(d.run('FinalDuel.armour.filter(p=>!p.gone).length'),6);
    assert.ok(d.run('[...watched.values()].every(n=>n===0)'), 'live slabs still borrow the same geometry and material');
    d.run(`
      if ('${end}'==='all hits') FinalDuel._dropArmour(6,1,2);
      if ('${end}'==='break'){FinalDuel.so={t:1,t0:performance.now(),ux:1,uz:0,side:1};FinalDuel._updateBreak(.05);}
      if ('${end}'==='swap') FinalDuel._swapToCar(attackBoss);
      if ('${end}'==='city sweep'){disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);}
    `);
    if (end !== 'cleanup') assert.deepEqual([...d.run('unreleasedAttack()')],[], 'resources retire at the transition, not at a later cleanup');
    d.run('FinalDuel.cleanup(); FinalDuel.cleanup()');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}
for (const swept of [false,true]) {
  test('duel arena and nested crown retire once, city sweep='+swept,()=>{
    const d=duelResources();
    d.run(`
      FinalDuel._ensureArena(); FinalDuel._buildCrown(attackBoss);
      watchAttack([FinalDuel.arena,FinalDuel.crown]);
      var instanceDisposals=0,instanceCount=0;
      FinalDuel.arena.traverse(o=>{if(o.isInstancedMesh){instanceCount++;o.addEventListener('dispose',()=>instanceDisposals++);}});
      if(${swept}){disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);}
      FinalDuel.cleanup(); FinalDuel.cleanup();
    `);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    assert.equal(d.run('instanceDisposals'),d.run('instanceCount'));
    assert.equal(d.run('attackBoss.mesh.userData.chassis.children.length'),0);
  });
}
for(const model of ['titan_core','player_car','fallback']) {
  test('duel core car releases owned model buffers but not cache: '+model,()=>{
    const d=duelResources();
    d.run(`
      var template=new THREE.Group(), modelTex=new THREE.Texture();
      template.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,4), new THREE.MeshStandardMaterial({map:modelTex})));
      if('${model}'!=='fallback')MonsterModelVault.templates['${model}']=template;
      FinalDuel._swapToCar(attackBoss);
      watchAttack([FinalDuel.car],[modelTex,MonsterFace.tex.glow,ExhaustFX.geo,...Object.values(ExhaustFX.mats),...Object.values(ExhaustFX.tex)]);
      FinalDuel.cleanup(true); FinalDuel.cleanup();
    `);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    assert.equal(d.run('attackBoss.mesh.parent===cityWorldGroup && attackBoss.mesh.visible'),true);
  });
}
test('duel arena is retained for a same-scene setup, then disposed on exit',()=>{
  const d=duelResources();
  d.run(`FinalDuel._ensureArena();watchAttack([FinalDuel.arena]);var originalArena=FinalDuel.arena;FinalDuel.cleanup(true);FinalDuel._ensureArena();`);
  assert.equal(d.run('FinalDuel.arena===originalArena && [...watched.values()].every(n=>n===0)'),true);
  d.run('FinalDuel.cleanup()');
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

test('duel leg rig shadow material is released with the city graph',()=>{
  const d=duelResources();
  d.run(`
    var sculpt=new THREE.Mesh(new THREE.BoxGeometry(4,8,2,24,24,24),new THREE.MeshStandardMaterial());
    attackBoss.mesh.userData.chassis.add(sculpt);
    FinalDuel._legRig(attackBoss);
    var shadowDisposals=0;
    sculpt.customDepthMaterial.addEventListener('dispose',()=>shadowDisposals++);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    FinalDuel.cleanup();
  `);
  assert.equal(d.run('shadowDisposals'),1);
});

test('escape landing mark disposes both resources on completed leap',()=>{
  const d=attackResources();
  d.run(`
    BonusEscape.b=attackBoss;attackBoss.life=null;app.timeLeft=50;
    BonusEscape._updateAttacks=BonusEscape._pressure=silent;BonusRunner.setHud=silent;
    var mark=new THREE.Mesh(new THREE.RingGeometry(.75,1,40),new THREE.MeshBasicMaterial());
    cityWorldGroup.add(mark); BonusEscape.leap={mark,t:.9,dur:1,x0:0,z0:0,x1:20,z1:20,ahead:true};
    watchAttack([mark]);BonusEscape.update(.2,true);
  `);
  assert.equal(d.run('BonusEscape.leap'),null);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
for (const hit of ['dodge skill','jump','super dash','hyper warp','damage']) test('ordinary projectile retirement on collision: '+hit,()=>{
  const d=collisionFrame('projectile',false,1000,`
    world.bossProjectiles=[];cityWorldGroup=new THREE.Group();
    spawnBossWeaponProjectile({x:0,z:4.2,y:0,yaw:0,spec:{}});
    var shot=world.bossProjectiles[0], counts=new Map();
    shot.mesh.traverse(o=>[o.geometry,o.material].filter(Boolean).forEach(r=>{counts.set(r,0);r.addEventListener('dispose',()=>counts.set(r,counts.get(r)+1));}));
    if('${hit}'==='dodge skill'){MountSkills.dodging=()=>true;MountSkills.onDodged=silent;}
    if('${hit}'==='jump')app.py=1;
    if('${hit}'==='super dash')app.superDashTimer=1;
    if('${hit}'==='hyper warp')app.hyperWarpTimer=1;
  `);
  assert.equal(d.run('world.bossProjectiles.length'),0);
  assert.equal(d.run('shot.mesh.parent'),null);
  assert.equal(d.run('[...counts.values()].every(n=>n===1)'),true);
});
test('broken wheel borrows the source meshes and does not dispose them on retirement',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    var wheel=new THREE.Group(), tyre=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());
    wheel.add(tyre);attackBoss.mesh.add(wheel);cityWorldGroup.add(attackBoss.mesh);
    attackBoss.life.wheelRigs=[{wheel,side:1}];SparkFX.burst=BossLife._say=silent;
    BossLife._breakPart(attackBoss);
    watchAttack(world.flyingArmorParts.map(h=>h.mesh),[tyre.geometry,tyre.material]);
    updateBossProjectilesAndFlyingArmor(7);
  `);
  assert.equal(d.run('world.flyingArmorParts.length'),0);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
test('staggered fresh shatter shards retain their shared material until the last borrower expires',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    attackBoss.y=0;cityWorldGroup.add(attackBoss.mesh);
    shatterBossIntoPieces(attackBoss);
    var first=world.flyingArmorParts[0], sibling=world.flyingArmorParts[1];
    var g=first.mesh.geometry, m=first.mesh.material, geoCount=0, matCount=0;
    g.addEventListener('dispose',()=>geoCount++);m.addEventListener('dispose',()=>matCount++);
    first.life=.1;FXPool.spawnDamageSmoke=silent;
    updateBossProjectilesAndFlyingArmor(.2);
  `);
  assert.equal(d.run('sibling.mesh.parent===cityWorldGroup && sibling.mesh.material===m'),true);
  assert.equal(d.run('geoCount'),1);
  assert.equal(d.run('matCount'),0);
  d.run('updateBossProjectilesAndFlyingArmor(9)');
  assert.equal(d.run('geoCount'),1);
  assert.equal(d.run('matCount'),1);
});
test('a city sweep before projectile timeout does not retire its resources twice',()=>{
  const d=attackResources();
  d.run(`
    world.bossProjectiles=[];world.flyingArmorParts=[];world.shatterFireballs=[];
    spawnBossWeaponProjectile(attackBoss);watchAttack([world.bossProjectiles[0].mesh]);
    disposeCityObjects(cityWorldGroup);cityWorldGroup.remove(...cityWorldGroup.children);
    updateBossProjectilesAndFlyingArmor(5);
  `);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});
for (const id of ['car','bike','hippo','dino']) {
  test('a changed '+id+' kit releases replaced GPU buffers, not its shared palette or body',()=>{
    const d=partsResourceHarness(), mount=d.mountMeshes[id], base=d.watch(mount);
    d.run(`Parts.fit(mountMeshes.${id},'${id}')`);
    const original=mount.userData.partsKit, old=d.watch(original);
    assert.ok(old.geos.size>0 && old.mats.size>1);
    d.run(`Parts.state.core.${id}=1; Parts.fit(mountMeshes.${id},'${id}')`);
    assert.notEqual(mount.userData.partsKit,original);
    assert.equal(original.parent,null);
    d.expect(old,true); d.expect(base,false);
    const current=d.watch(mount.userData.partsKit);
    // A new tour has no fitted parts; a late model load also refits via Parts.fit.
    d.run(`Parts.state=Parts._none(); mountMeshes.${id}.userData._partsBox=null; Parts.fit(mountMeshes.${id},'${id}')`);
    d.expect(current,true); d.expect(old,true); d.expect(base,false);
  });
}
for (const target of [false,true]) for (const failure of ['none','empty','clear','render','read','encode']) {
  test('GP portrait restores live racer and renderer: '+failure+' '+(target?'offscreen':'screen'),()=>{
    const d=previewFault(failure,target);
    assert.equal(d.run('GrandPrix._portrait(car)'),failure==='none'?'data:image/png;base64,test':null);
    assert.equal(d.run('sameCar()'),true,'preview must return the racer to its original scene, pose and visibility');
    assert.equal(d.run('sameRender()'),true,'preview must restore the original framebuffer/subresource and clear state');
    assert.equal(d.run('GrandPrix._pt.sc.children.includes(car)'),false);
  });
}
for (const failure of ['none','clear']) {
  test('framebuffer probe restores the caller render target subresource: '+failure,()=>{
    const d=previewFault(failure,true);
    d.run(`renderer.getContext=()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,NO_ERROR:0,checkFramebufferStatus:()=>2,getError:()=>0});RenderFX.renderer=renderer;`);
    assert.equal(d.run('RenderFX._fboOk(new THREE.WebGLRenderTarget(8,8))'),failure==='none');
    assert.equal(d.run('sameRender()'),true);
  });
}
for (const failure of ['none','render']) test('passport preview draw restores borrowed scene object and override: '+failure,()=>{
  const d=previewFault(failure,false);
  d.run(`Passport._r=renderer;Passport._scene=new THREE.Scene();Passport._cam=new THREE.PerspectiveCamera();
    Passport._shadow=new THREE.MeshBasicMaterial();var override=new THREE.MeshBasicMaterial();Passport._scene.overrideMaterial=override;`);
  assert.equal(d.run('Passport._draw(car,160,120,true)'),failure==='none');
  assert.equal(d.run('sameCar() && sameRender()'),true);
  assert.equal(d.run('Passport._scene.overrideMaterial===override && !Passport._scene.children.includes(car)'),true);
});

// Stage-owned GPU lifetime: retire allocated roots at every permanent
// removal, not only at city rebuild. Shared cache resources remain borrowed.
for (const model of ['procedural','sculpted']) for (const end of ['cleanup','replace','abort']) {
  test('stage GPU ownership: GP '+model+' rivals '+end,()=>{
    const d=attackResources();
    d.run(`
      Tex.beaconFade=new THREE.Texture();
      ExhaustFX.tex.fire=new THREE.Texture(); ExhaustFX.tex.blue=new THREE.Texture();
      ['glow','spiral','anger','sweat','bang','star','note'].forEach(k=>MonsterFace.tex[k]=new THREE.Texture());
      const cities=GLOBE_CITIES.filter(c=>c.boss && MonsterModelVault.models[c.boss.cityTheme]).slice(0,5);
      GrandPrix._pickRivals=()=>cities.slice();
      if('${model}'==='sculpted') cities.forEach(c=>{
        const t=new THREE.Group(); t.add(new THREE.Mesh(new THREE.BoxGeometry(2,2,5),new THREE.MeshStandardMaterial({map:new THREE.Texture()})));
        t.userData.top=2;t.userData.width=2;MonsterModelVault.templates[c.boss.cityTheme]=t;
      });
      GrandPrix._buildDecor=()=>new THREE.Group(); GrandPrix._standBuild=silent; BonusRunner.setHud=silent;
      GrandPrix.setup();
      const old=GrandPrix.racers.map(r=>r.mesh);
      GrandPrix.racers.forEach(r=>MonsterFace.attach(r));
      watchAttack(old,[...cityResourceRefs(Object.values(MonsterModelVault.templates)),...Object.values(Tex).filter(t=>t&&t.isTexture),ExhaustFX.geo,...Object.values(ExhaustFX.mats),...Object.values(ExhaustFX.tex),...Object.values(MonsterFace.tex)]);
      if('${end}'==='replace') GrandPrix.setup();
      else if('${end}'==='abort'){ BonusRunner.active=GrandPrix; BonusRunner.abort(); }
      else GrandPrix.cleanup();
    `);
    assert.equal(d.run('old.every(m=>!m.parent)'),true);
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    d.run('GrandPrix.cleanup(); GrandPrix.cleanup()');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  });
}

for(const end of ['impact','timeout','reset','mode exit']) test('stage GPU ownership: city volley '+end,()=>{
  const d=attackResources();
  d.run(`
    app.activeCity=GLOBE_CITIES.find(c=>c.id==='seoul-gwanghwamun');
    app.phase='chase'; app.timeLeft=30;
    const def=CityEvents.DEFS[app.activeCity.id];
    CityEvents._start(def); CityEvents._volley(.7,def);
    const ring=CityEvents.state.circles[0].ring;
    watchAttack([ring]);
    if('${end}'==='impact'){CityEvents.state.next=10;CityEvents._volley(1,def);}
    if('${end}'==='timeout') CityEvents.update(10);
    if('${end}'==='reset') CityEvents.reset();
    if('${end}'==='mode exit'){app.mode='globe';CityEvents.update(.1);}
  `);
  assert.equal(d.run('!ring.parent'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
  d.run('CityEvents.reset()');
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for(const end of ['step change','abort','finish','smash','replacement']) test('stage GPU ownership: training props '+end,()=>{
  const d=attackResources();
  d.run(`
    const prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillRect:silent,strokeRect:silent,beginPath:silent,arc:silent,fill:silent,createRadialGradient:()=>({addColorStop:silent})})}:prevCreate(name);
    TrainingRun._render=TrainingRun._ok=silent;
    TrainingRun._cone(1,2); TrainingRun._barrier({x:1,z:3,yaw:0}); TrainingRun._placeCrates();
    const old=TrainingRun.props.slice(), crates=TrainingRun.crates;
    watchAttack(old,[PedFactory._g.shadow,PedFactory._shadowMat,PedFactory._shadowMat.map]);
    if('${end}'==='step change') TrainingRun._enterStep(0,0);
    if('${end}'==='abort') TrainingRun.abort();
    if('${end}'==='finish') TrainingRun.finish();
    if('${end}'==='smash') TrainingRun._smashCrates();
    if('${end}'==='replacement') TrainingRun._placeCrates();
  `);
  if(end==='smash'||end==='replacement'){
    assert.equal(d.run('!crates.parent'),true);
    assert.equal(d.run('TrainingRun.props.includes(crates)'),false);
    d.run('TrainingRun.abort()');
  }
  assert.equal(d.run('old.every(m=>!m.parent)'),true);
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

for (const mirror of [false,true]) test('stage GPU ownership: replacing rampage actors with mirror='+mirror,()=>{
  const d=attackResources();
  d.run(`
    const prevCreate=document.createElement;
    document.createElement=name=>name==='canvas'?{getContext:()=>({fillRect:silent,createRadialGradient:()=>({addColorStop:silent})})}:prevCreate(name);
    const e={ax:0,az:0,dx:100,dz:0,len:100,nx:0,nz:1};
    world.edges=[e]; world.boss=StageFlow.boss=attackBoss;
    spawnVillainRampageDemoActors(cityWorldGroup,e);
    const old=world.rampageVictims.map(v=>v.mesh);
    if(${mirror}) InstanceMirror.add(old,cityWorldGroup,'victims');
    const oldSets=InstanceMirror.sets.slice(), mirrors=oldSets.map(s=>s.im);
    // the people's shapes are shared with everyone walking in the city: they must outlive this scene
    watchAttack(old.concat(mirrors),PedFactory.shared());
    let disposedInstances=0; mirrors.forEach(m=>m.addEventListener('dispose',()=>disposedInstances++));
    StageFlow._placeMonsterAhead();
  `);
  assert.equal(d.run('old.every(m=>!m.parent)'),true);
  assert.equal(d.run('mirrors.every(m=>!m.parent)'),true);
  assert.equal(d.run('oldSets.every(s=>!InstanceMirror.sets.includes(s))'),true);
  assert.equal(d.run('disposedInstances'),d.run('mirrors.length'));
  assert.deepEqual([...d.run('unreleasedAttack()')],[]);
});

// Bonus stage resources belong to their attempt, not to the next city build.
// Exercise actual stage cleanup both on an explicit abort and on the shared
// lifecycle boundary, before any subsequent city is built.
for (const end of ['abort','run','tour','swept']) {
  test('escape walls retire once at '+end+' boundary', () => {
    const d=escapeFixture();
    d.run(`
      world.edges=[{ax:0,az:0,bx:100,bz:0,dx:100,dz:0,lenSq:10000,halfW:8}];
      BonusRunner.active=BonusEscape; BonusEscape.setup({boss:attackBoss});
      var walls=BonusEscape.walls, inst=0;
      walls.addEventListener('dispose',()=>inst++); watchAttack([walls]);
      if ('${end}'==='swept') {
        disposeCityObjects(cityWorldGroup); cityWorldGroup.remove(...cityWorldGroup.children);
        BonusRunner.abort();
      } else if ('${end}'==='abort') BonusRunner.abort();
      else if ('${end}'==='run') TourScope.newRun();
      else TourScope.newTour();
    `);
    assert.equal(d.run('BonusRunner.active===null'),true);
    assert.equal(d.run('walls.parent===null'),true,'the old stage no longer owns visible walls');
    assert.equal(d.run('inst'),1,'instance buffers disposed exactly once');
    assert.deepEqual([...d.run('unreleasedAttack()')],[]);
    d.run('BonusRunner.abort(); TourScope.newRun()');
    assert.equal(d.run('inst'),1);
  });
}

test('naturally completed city siren is retired without a second stop',()=>{
  const d=phaseAudioFixture();
  d.run('StageFlow._siren(); var siren=phaseSources[0]; siren.onended?.(); StageFlow.abort(); TourScope.newRun()');
  assert.equal(d.run('siren.stops.length'),1);
});

for (const [mobile, top, low] of [[true,'medium','low'],[false,'high','low']]) {
  test('automatic graphics come back after a slow spell: '+(mobile?'phone':'computer'), () => {
    const d=setup();
    d.run(`performance=globalThis.performance={now:()=>app.clock}; app.clock=1e6; Gate.foreground=()=>true;
      RenderFX.isMobile=${mobile}; RenderFX.userTier='auto'; RenderFX.applyTier=t=>{RenderFX.tier=t;}; RenderFX.tier='${top}'; app.paused=false;
      var feed=(mode,ms,sec)=>{app.mode=mode;for(let t=0;t<sec*1000;t+=ms){app.clock+=ms;RenderFX._adapt(ms);}};`);
    const tier=()=>d.run('RenderFX.tier');
    d.run("feed('driving',40,25)");
    assert.equal(tier(),low);
    d.run("feed('driving',16.7,60)");
    assert.equal(tier(),low,'never in the middle of a drive');
    d.run("feed('globe',16.7,1)");
    assert.equal(tier(),'medium');
    if (!mobile) { d.run("feed('driving',16.7,40); feed('globe',16.7,1)"); assert.equal(tier(),'high'); }
    d.run("feed('driving',16.7,120); feed('globe',16.7,5)");
    assert.equal(tier(),top,'never above the tier the device starts with');
  });
}
test('a graphics step up that does not hold waits longer before the next try', () => {
  const d=setup();
  d.run(`performance=globalThis.performance={now:()=>app.clock}; app.clock=1e6; Gate.foreground=()=>true;
    RenderFX.isMobile=true; RenderFX.userTier='auto'; RenderFX.applyTier=t=>{RenderFX.tier=t;if(t==='medium')app.ups=(app.ups||0)+1;}; RenderFX.tier='low'; app.paused=false;
    // this phone is smooth on low and slow on medium
    var play=min=>{for(let r=0;r<min;r++){app.mode='driving';for(let t=0;t<55000;){const ms=RenderFX.tier==='low'?16.7:33;t+=ms;app.clock+=ms;RenderFX._adapt(ms);}app.mode='globe';for(let i=0;i<300;i++){app.clock+=16.7;RenderFX._adapt(16.7);}}};
    play(30);`);
  assert.ok(d.app.ups>=2&&d.app.ups<=6,'tries '+d.app.ups+' in 30 rounds');
  assert.equal(d.run("RenderFX.userTier='low'; RenderFX.tier='low'; app.ups=0; play(5); app.ups"),0,'a tier picked by hand stays');
});

// A flight's trail is geometry owned by StageTransit, not by the map request.
// The plane can arrive long before a slow map finishes, but the completed
// path must stop growing. Its old geometry must not survive retry/exit.
function flightTrailFixture() {
  const d=setup();
  d.run(`
    app.activeCity=GLOBE_CITIES[0]; app.runTour=currentTourId();
    earthSphereMesh=new THREE.Group(); globeGroup=new THREE.Group(); cityWorldGroup=new THREE.Group();
    playerRoot=new THREE.Group(); skyMesh=new THREE.Group(); scene={}; camera=new THREE.PerspectiveCamera();
    TourStory.onFlight=()=>false; StageTransit._card=silent; StageTransit._livery=StageTransit._softTex=()=>new THREE.Texture(); RenderFX.clearEnvironment=silent;
    Chapter.update=silent; SfxBank.loop=()=>({set:silent});
    focusGlobeOnCity=c=>{app.activeCity=c};
    buildCityOpenWorld=()=>new Promise((resolve,reject)=>{app.flightReady=resolve;app.flightFail=reject});
    function flyTrail(a,b){StageTransit.begin(GLOBE_CITIES[a],GLOBE_CITIES[b]);}
    function flyFrames(n,dt){for(let i=0;i<n;i++)StageTransit.update(dt,i*dt);}
    var flightDisposals=0;
    function watchTrail(){StageTransit.trail.geometry.addEventListener('dispose',()=>flightDisposals++);}
  `);
  return d;
}
for(const fps of [30,60,120]) {
  test('a map still loading after arrival does not keep extending the flight trail at '+fps+' fps',()=>{
    const d=flightTrailFixture();
    d.run(`flyTrail(0,1); flyFrames(Math.ceil(StageTransit.dur*${fps})+1,1/${fps}); var arrived=StageTransit.trail.geometry;
      var points=StageTransit.trailPts.length; watchTrail();`);
    d.run(`flyFrames(60*${fps},1/${fps})`);
    assert.equal(d.run('StageTransit.active && !StageTransit.built'),true);
    assert.equal(d.run('StageTransit.trailPts.length===points'),true,'waiting is not flight motion');
    assert.equal(d.run('StageTransit.trail.geometry===arrived'),true,'no per-frame allocation after arrival');
    assert.equal(d.run('flightDisposals'),0);
  });
}
for(const exit of ['normal','globe','retry','new tour','failed load']) {
  test('flight trail is retired before the next flight: '+exit,async()=>{
    const d=flightTrailFixture();
    d.run('flyTrail(0,1); flyFrames(12,.05); returnToEarthGlobe=silent; recoverCityLoad=silent; launchDiveIntoCity=async()=>{}');
    if(exit==='normal') {
      d.run('flyFrames(150,.05); watchTrail(); app.flightReady()');
      await d.run('StageTransit.buildPromise');
      d.run('flyFrames(1,.05)');
    } else if(exit==='failed load') {
      d.run("watchTrail(); app.flightFail(Error('map offline'))");
      await d.run('StageTransit.buildPromise');
      await new Promise(resolve=>setImmediate(resolve));
    } else {
      d.run(`watchTrail(); if ('${exit}'==='new tour') CloudSave.newGameAt=currentTourId()+1;`);
      await d.run(`StageTransit.requestAbort('${exit==='retry'?'retry':'globe'}')`);
    }
    assert.equal(d.run('StageTransit.active'),false);
    assert.equal(d.run('StageTransit.trailPts.length'),0,'no path remains from the old run');
    assert.ok(d.run('flightDisposals')>0,'old geometry disposed');
    d.run('app.runTour=currentTourId(); flyTrail(2,3); flyFrames(1,.05)');
    assert.ok(d.run('StageTransit.trail.geometry.getAttribute("position").count')<=2,'no prior route displayed for the first frames');
  });
}

test('the tour jet stays in the picture on every route, flies level enough, and hands the camera back as it took it',()=>{
  const d=flightTrailFixture();
  const r=JSON.parse(d.run(`(() => {
    const out={routes:0,seen:0,lost:[],steep:0,trail:0,still:[],gap:9}, pins=pinMeshes=GLOBE_CITIES.map(c=>{const g=new THREE.Group(); g.position.copy(latLonToSphereVec3(c.lat,c.lon,22)); earthSphereMesh.add(g); return g;}), pin=pins[0];
    globeGroup.position.set(-7,0,0); globeGroup.add(earthSphereMesh);
    camera=new THREE.PerspectiveCamera(45,844/390,.75,2800);
    const p=new THREE.Vector3(), f=new THREE.Vector3(), n=GLOBE_CITIES.length;
    for(let a=0;a<n;a++) for(const k of [1,4,9]) {
      const b=(a+k)%n; if(b===a) continue; out.routes++;
      flyTrail(a,b);
      for(let i=0;i<1200&&StageTransit.t<StageTransit.dur;i++) {
        StageTransit.update(1/120,i/120);
        // under the hull and both wing tips there is air above every lever within reach
        if(StageTransit.plane.visible) for(const x of [-2.2,0,2.2]) { f.set(x,-.45,0).multiplyScalar(StageTransit.size).applyQuaternion(StageTransit.plane.quaternion).add(StageTransit.plane.position);
          for(const g of pins) if(f.angleTo(g.position)*22<.8*g.scale.x+.6) out.gap=Math.min(out.gap,f.length()-22-2.94*g.scale.x); }
        const u=StageTransit.t/StageTransit.dur; if(u<.2||u>.9) continue;
        out.min=Math.min(out.min||1,pin.scale.x);
        camera.updateMatrixWorld(true); earthSphereMesh.updateWorldMatrix(true,true);
        StageTransit.plane.getWorldPosition(p).project(camera);
        // the low card takes the last quarter of the screen
        if(Math.abs(p.x)<.7&&p.y>-.4&&p.y<.85&&p.z<1) out.seen++; else out.lost.push([a,b,+u.toFixed(2),+p.x.toFixed(2),+p.y.toFixed(2)]);
        const dir=StageTransit.plane.position.clone().normalize(); f.set(0,0,1).applyQuaternion(StageTransit.plane.quaternion);
        out.steep=Math.max(out.steep,Math.abs(Math.asin(f.dot(dir))));
      }
      for(let i=0;i<240;i++) { StageTransit.update(1/60,20+i/60);
        for(const x of [-2.2,0,2.2]) { f.set(x,-.45,0).multiplyScalar(StageTransit.size).applyQuaternion(StageTransit.plane.quaternion).add(StageTransit.plane.position);
          for(const g of pins) if(f.angleTo(g.position)*22<.8*g.scale.x+.6) out.gap=Math.min(out.gap,f.length()-22-2.94*g.scale.x); } }
      out.trail=Math.max(out.trail,StageTransit.trailPts.length);
      const e=camera.position; out.still.push(Math.hypot(e.x,e.y-2,e.z-58)<1e-6&&Math.abs(camera.up.y-1)<1e-6&&camera.fov===45);
      StageTransit._end();
    }
    StageTransit.raiseLevers(.5); out.rising=pin.scale.x; TourScope.newRun();
    out.still=out.still.every(Boolean); out.lost=out.lost.slice(0,5); out.pin=pin.scale.x; out.sky=StageTransit.sky; out.max=StageTransit.TRAIL_MAX;
    return JSON.stringify(out);
  })()`));
  assert.ok(r.routes>30&&r.seen>1000);
  assert.deepEqual(r.lost,[],'in view and clear of the card');
  assert.ok(r.gap>.05&&r.gap<9,'the jet meets no city lever: '+r.gap);
  assert.ok(r.steep<.5,'climbs like a jet: '+r.steep);
  assert.ok(r.trail>20&&r.trail<r.max,'the path is bounded at any frame rate: '+r.trail);
  assert.ok(r.min<.4&&r.rising>.4&&r.rising<1&&r.pin===1,'the city levers make way and come back');
  assert.ok(r.still,'GlobeDive starts from the place the flight ends at');
  assert.equal(r.sky,null);
});

test('a new stage is drawn once off screen before it is driven: every shader first, nothing left changed', () => {
  const d = setup();
  const r = JSON.parse(d.run(`(() => {
    camera = new THREE.PerspectiveCamera(); cityWorldGroup = new THREE.Group(); world.baseGround = {};
    const sc = new THREE.Scene(), geo = new THREE.BoxGeometry(1, 1, 1), mats = [{}, { fog: false }, { alphaTest: 0.5 }, { map: new THREE.Texture() }, { side: THREE.DoubleSide }].map((o) => new THREE.MeshBasicMaterial(o));
    sc.add(cityWorldGroup); const sun = new THREE.DirectionalLight(), off = new THREE.PointLight(); off.visible = false; sc.add(sun, off);
    for (let i = 0; i < 100; i++) { const m = new THREE.Mesh(geo, i % 8 === 4 ? new THREE.MeshBasicMaterial() : mats[i % 4]); m.position.x = i * 10; cityWorldGroup.add(m); }
    const pool = new THREE.Group(); pool.visible = false; pool.add(new THREE.Mesh(geo, mats[4]), new THREE.Mesh(geo, mats[4])); cityWorldGroup.add(pool);
    const boss = new THREE.Group(); boss.visible = false; for (let i = 0; i < 6; i++) boss.add(new THREE.Mesh(geo, mats[0])); cityWorldGroup.add(boss); StageFlow.boss = { mesh: boss };
    const drawn = [], frames = [], lights = [];
    const vis = (o, cam, f) => { if (!o.visible) return; if (o.layers.test(cam.layers)) f(o); o.children.forEach((c) => vis(c, cam, f)); };
    RenderFX.scene = sc; RenderFX.composer = null; RoadFeel._ensure = () => {};
    RenderFX.renderer = { getRenderTarget: () => 'screen', setRenderTarget(t) { this.t = t; }, render(s, cam) { let n = 0; vis(s, cam, (o) => { if (o.isMesh) { n++; drawn.push(o); if (o.frustumCulled) throw new Error('culled'); } else if (o.isLight) lights.push(o === sun); }); frames.push([n, mats.filter((m) => drawn.some((o) => o.material === m)).length]); } };
    const state = () => { const a = []; sc.traverse((o) => { a.push([o.visible, o.frustumCulled, o.layers.mask].join()); }); return a.join('|') + sc.autoUpdate; }, before = state();
    app.px = app.pz = 0; app.mode = 'mountPick';
    const run = () => { StageWarm.begin(); let g = 0; while (StageWarm.queue.length && g++ < 200) StageWarm.step(); };
    run();
    const pick = { frames: frames.length, most: Math.max(...frames.map((f) => f[0])), mats: frames[1][1], all: new Set(drawn).size, twice: drawn.length, same: state() === before, target: RenderFX.renderer.t, lit: lights.every(Boolean) };
    StageWarm.begin(); const again = StageWarm.queue.length;
    // a quick pick: what is near is ready before the first metre, the rest follows a few at a time
    StageWarm.reset(); frames.length = drawn.length = 0; StageWarm.begin(); app.mode = 'driving'; while (StageWarm.queue.length) StageWarm.step();
    return JSON.stringify({ pick, again, first: frames[0], later: Math.max(...frames.slice(1).map((f) => f[0])) });
  })()`));
  assert.deepEqual(r.pick, { frames: r.pick.frames, most: 16, mats: 5, all: 107, twice: 107, same: true, target: 'screen', lit: true });
  assert.equal(r.again, 0, 'a stage is prepared once');
  assert.ok(r.first[1] === 5 && r.first[0] >= 25 && r.first[0] < 60 && r.later <= 8, JSON.stringify(r));
});

test('the city has its fog and sky light from the first picture of it, whatever the screen', () => {
  const at = script.indexOf('const inCity = '), line = script.slice(at, script.indexOf('\n', at));
  assert.match(line, /cityWorldGroup\.visible/); assert.doesNotMatch(line, /app\.mode/);
  const show = section('      _showCityWorld() {', '      holdBoss() {');
  assert.ok(show.indexOf('cityWorldGroup.visible = true') < show.indexOf('applyTimeAndWeatherVisuals()') && show.indexOf('applyTimeAndWeatherVisuals()') < show.indexOf('StageWarm.begin()'));
});

// Rule 11: an offscreen warm pass uses exactly the current view's lights
// and returns every temporary scene change, including the light layers.
for (const failure of [false,true]) {
  test('stage warm lighting ownership: restores scene after draw / failure='+failure, () => {
    const d=setup();
    const state=JSON.parse(d.run(`(() => {
      camera=new THREE.PerspectiveCamera();
      const scene=new THREE.Scene(), group=new THREE.Group(), sun=new THREE.DirectionalLight();
      const spot=new THREE.SpotLight(), foreign=new THREE.PointLight();
      foreign.layers.set(4); group.add(spot);
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()); group.add(mesh);
      scene.add(group,sun,foreign);
      RenderFX.scene=scene; RenderFX.composer=null;
      const drawn=[], state=()=>[sun.layers.mask,spot.layers.mask,foreign.layers.mask,mesh.layers.mask,group.visible,scene.autoUpdate,mesh.frustumCulled];
      RenderFX.renderer={getRenderTarget:()=>null,setRenderTarget(){},render(s,cam){
        const names=[]; s.traverseVisible(o=>{if(o.isLight&&o.layers.test(cam.layers)) names.push(o===sun?'sun':o===spot?'spot':'foreign')});
        drawn.push(names.sort());
        if(${failure}) throw Error('simulated interrupted warm render');
      }};
      const original=state();
      StageWarm._draw([mesh]); const first=state();
      group.visible=false; const secondOriginal=state();
      // Warming a hidden object's material briefly opens its parent.
      // A light from an earlier batch must NOT become visible to this warm pass.
      StageWarm._draw([mesh]); const second=state();
      return JSON.stringify({drawn,original,first,secondOriginal,second});
    })()`));
    assert.deepEqual(state.drawn,[['spot','sun'],['sun']]);
    assert.deepEqual(state.first,state.original);
    assert.deepEqual(state.second,state.secondOriginal);
  });
}
