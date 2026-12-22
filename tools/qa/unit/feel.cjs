// node --test tools/qa/unit/feel.cjs
// feel tests (game fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fs, path, vm, root, html, script, game, section, element, setup, collisionFrame, voiceFixture, voiceSettled, voiceBoundary, clipFixture, clipsSettled, clipCity, radioFixture, pendingRadio, pacePatterns, paceRun, resultGarage, openingLobby, newPlayerLobby, coachRide, briefCountdown, bindLocalTourStorage, garageLobby, grandPrixIntro, endingFlowFixture, cityRequestFixture, requestSettled, stageClockFixture, terminalFrame, entryFixture, lockedTabs, ownershipCloud, ownershipClips, runClock, transientHudFixture, hudCases, rouletteFixture, legacyVoiceFixture, trainingFixture, wallFrame, attackResources, duelResources, partsResourceHarness, vaultFixture, facadeFixture, previewFault, passportPreviewFixture, escapeFixture, leapTo, radioCueFixture, cityAttackBoundary, phaseAudioFixture, endingMicrotasks, pendingClipEnding } = require('../lib/game_fixture.cjs');

test('each ride has one weakness of its own, and the pick screen says so', () => {
  const d=setup();
  d.run("app.phase='chase'; app.mode='driving'; app.superDashTimer=0");
  const gain=id=>d.run(`Object.assign(app,{mountId:'${id}',boostGauge:0}); MountSkills.gain(20); app.boostGauge`);
  assert.ok(gain('dino')<gain('car'),'the dino is soon out of breath');
  assert.deepEqual([gain('car'),gain('bike'),gain('hippo')],[20,20,20]);
  const M=d.run('MOUNTS');
  for (const id of ['car','hippo','dino']) assert.ok(M.bike.maxHearts<=M[id].maxHearts-2,'the bike goes down after a few hits');
  for (const id of ['car','bike','dino']) assert.ok(M.hippo.accel<M[id].accel*0.9 && M.hippo.turnRate<M[id].turnRate*0.95,'the hippo is slow off the mark and turns wide');
  assert.ok(M.car.offroadMult<Math.min(M.bike.offroadMult,M.hippo.offroadMult,M.dino.offroadMult),'the car suffers most on the grass');
  const weak=d.run('Object.values(MOUNT_SKILLS).map(s=>[s.weakKo,s.weakEn])');
  assert.equal(new Set(weak.map(String)).size,4);
  assert.match(d.run('MountPick._sync.toString()'),/weakKo/);
});

test('opening freeze skip cannot launch a city while backgrounded',()=>{
  const d=setup();
  d.run(`Chapter._build=silent;Chapter.shell={};Chapter.cover=0;FreezeCine._flakes=FreezeCine._sound=silent;app.continues=0;FreezeCine.play(()=>app.continues++);document.hidden=true`);
  const skip=d.get('freezeCineSkip');
  skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,0);
  assert.equal(d.run('FreezeCine.active'),true);
  d.run('document.hidden=false');skip.onpointerdown({preventDefault(){}});
  assert.equal(d.app.continues,1);
});

test('hits are sized by one feedback tier table, in proportion, with short capped freezes', () => {
  const d = setup();
  d.run(`
    FeelFX.vibrate = silent; var seen = {};
    for (const t of ['light', 'medium', 'heavy', 'finisher']) {
      PhysicsArena.camTrauma = 0; PhysicsArena.hitStopTimer = 0; FeelFX.rollTrauma = 0;
      FeelFX.feedback(t);
      seen[t] = { trauma: PhysicsArena.camTrauma, roll: FeelFX.rollTrauma, stop: PhysicsArena.hitStopTimer };
    }
    PhysicsArena.hitStopTimer = 0; PhysicsArena.freeze(0.3); var capped = PhysicsArena.hitStopTimer;
    PhysicsArena.freeze(0.05); var kept = PhysicsArena.hitStopTimer;
  `);
  const seen = d.run('seen'), order = ['light', 'medium', 'heavy', 'finisher'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(seen[order[i]].trauma > seen[order[i - 1]].trauma, 'shake grows with the tier');
    assert.ok(seen[order[i]].stop >= seen[order[i - 1]].stop, 'and so does the freeze');
  }
  assert.equal(seen.light.stop, 0, 'a light bump never freezes play');
  assert.ok(seen.finisher.stop <= 0.15);
  assert.equal(d.run('capped'), 0.15, 'a freeze is capped at 0.15 s');
  assert.equal(d.run('kept'), 0.15, 'a shorter one does not cut a running freeze short');
  // the game's hit events go through it
  const fx = fs.readFileSync(path.resolve(QA, '../../src/05b_render_fx_and_feel.js'), 'utf8');
  for (const ev of ['impact(x, y, z, mag, colorStr) {', 'bossHit(b, x, y, z, isSuper, isFinal) {', 'hurt(amount) {'])
    assert.match(fx.slice(fx.indexOf(ev), fx.indexOf(ev) + 300), /this\.feedback\(/, ev);
});

test('a freeze is set only through PhysicsArena.freeze', () => {
  const files = fs.readdirSync(path.resolve(QA, '../../src')).filter((f) => f.endsWith('.js') && !f.startsWith('01b'));
  const writes = [];
  for (const f of files) {
    const text = fs.readFileSync(path.resolve(QA, '../../src', f), 'utf8');
    for (const m of text.matchAll(/[^\n]*hitStopTimer\s*(=|\+=)(?!=)[^\n]*/g)) writes.push(f + ': ' + m[0].trim());
  }
  // freeze() itself, and the resets at a stage start and a run boundary
  assert.deepEqual(writes.filter((w) => !/freeze\(sec\)|hitStopTimer = 0;/.test(w)), [], writes.join('\n'));
});

test('mobile fit: small controls get a 44 px hit area without changing how they look', () => {
  const html = fs.readFileSync(path.resolve(QA, '../../src/01_head_and_ui.html'), 'utf8');
  const block = html.slice(html.indexOf('/* ---- Mobile fit:'), html.indexOf('</style>', html.indexOf('/* ---- Mobile fit:')));
  assert.match(block, /width: max\(100%, var\(--tap-w, var\(--tap, 44px\)\)\); height: max\(100%, var\(--tap-h, var\(--tap, 44px\)\)\);/);
  for (const id of ['#hudPauseBtn', '#introSkipBtn', '#skipReplayBtn', '#trainingSkipBtn', '#cruiseSkipBtn', '#mpGo', '#shopCloseBtn', '#modalGlobeBtn', '#posterGarageBtn', '#optionsModal button'])
    assert.ok(block.includes(id), id + ' has the wider hit area');
});

test('a hit flash fades by the frame time of the canvas that draws it, so it cannot stay on the globe', () => {
  const phys = fs.readFileSync(path.resolve(QA, '../../src/04_physics_and_fx.js'), 'utf8');
  const code = phys.slice(phys.indexOf('    const ScreenFlash = {'), phys.indexOf('    const PhysicsArena = {'));
  let reduced = false;
  const SF = vm.runInNewContext(code + '; ScreenFlash', { Comfort: { flash: () => (reduced ? 0.2 : 1) } });
  const fills = [];
  const ctx = { save() {}, restore() {}, fillRect() { fills.push(this.globalAlpha); }, globalAlpha: 1, fillStyle: '' };
  SF.set(0.18, '#fde047');   // the winning ram's gold flash, set on the last frame of the run
  for (let i = 0; i < 10; i++) SF.draw(ctx, 844, 390, 1 / 60);   // globe frames: no physics update runs
  assert.equal(SF.alpha, 0, 'gone within a sixth of a second');
  assert.ok(fills.length >= 1 && fills.length < 10, 'drawn only while it lasts');
  SF.set(0.3, '#ef4444'); SF.set(0.1, '#fff');
  assert.equal(SF.hex, '#ef4444', 'a weaker flash does not replace a stronger one');
  SF.clear(); assert.equal(SF.alpha, 0);
  reduced = true; fills.length = 0; SF.set(0.3, '#fff'); SF.draw(ctx, 1, 1, 0);
  assert.ok(Math.abs(fills[0] - 0.06) < 1e-9, 'the reduce-flash option scales it');
  const boot = fs.readFileSync(path.resolve(QA, '../../src/06_live_api_gameloop_bootstrap.js'), 'utf8');
  const overlay = boot.slice(boot.indexOf('function renderSpeedStreaksAndPopups('), boot.indexOf('if (FXPool.impactBursts2D.length > 0'));
  assert.match(overlay, /ScreenFlash\.draw\(ctx, cw\.width, cw\.height, _lensDt\);/);
  assert.doesNotMatch(phys + boot, /screenFlashAlpha|screenFlashHex/, 'no second copy of the flash state');
  assert.match(boot.slice(boot.indexOf('const RUN_RELEASES = ['), boot.indexOf('];', boot.indexOf('const RUN_RELEASES = ['))), /\['ScreenFlash', \(\) => ScreenFlash\.clear\(\)\]/);
});

test('the monster gauge drains by time, not by frames', () => {
  const at = fps => {
    const d=setup(), out=[];
    d.run('stepBossGauge(1,1/60); stepBossGauge(0.6,1/60)');
    for (const sec of [0.3,0.5,0.8]) { d.run(`for(let i=0;i<${Math.round(sec*fps)};i++) stepBossGauge(0.6,1/${fps})`); out.push(d.app.bossCanvasGhost); }
    return out;
  };
  const a=at(60);
  assert.equal(a[0],1,'the red chunk holds first');
  assert.ok(a[1]<0.95 && a[2]<a[1] && a[2]>0.6);
  for (const fps of [30,120]) at(fps).forEach((v,i)=>assert.ok(Math.abs(v-a[i])<0.03,`${fps} fps: ${v} against ${a[i]}`));
  assert.doesNotMatch(section('function renderSpeedStreaksAndPopups','function renderOpenWorldMinimap'),/- 0\.016\)|, 1 \/ 60\)/,'no fixed frame time in the overlay');
});

test('the off-screen monster badge keeps clear of the car and the road', () => {
  const d=setup();
  for (const [w,h] of [[844,390],[1280,720],[740,360]]) for (let a=-180;a<=180;a+=5) {
    const [x,y]=d.run(`radarSpot(${a}*Math.PI/180,${w},${h})`);
    assert.ok(Math.abs(x-w/2)>w*0.3,`${w}x${h} at ${a}: x ${x}`);
    assert.ok(y>h*0.4&&y<h*0.6);
  }
  assert.ok(d.run('radarSpot(1.5,800,400)')[0]<400,'to the left');
  assert.ok(d.run('radarSpot(-1.5,800,400)')[0]>400,'to the right');
  const side=d.run('radarSpot(3.1,800,400)[0]');
  assert.equal(d.run('radarSpot(-3.1,800,400)[0]'),side,'straight behind it does not jump from edge to edge');
});
