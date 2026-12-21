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
