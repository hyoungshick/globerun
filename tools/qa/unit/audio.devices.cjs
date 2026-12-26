// node --test tools/qa/unit/audio.devices.cjs
// audio tests (save fixture)
// Paths in this file are relative to tools/qa (QA), as when it lived there.
const QA = require('node:path').join(__dirname, '..');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { vm, fs, path, src, boot, section, device, authFixture, ringPass, transitionDevice, syncedLobby, startSelectedCity, progressLobby, saveConquests, backDevice, pendingReset, endingDevice, pendingLoss, skipTraining, finishGrandPrix, stageButton, garageTabs, driveJourney, nextBuildDevice, beginBuild, clickBlockers, wallPhysics, square, duelMoves, saveStoreDevice } = require('../lib/save_fixture.cjs');

for (const [label,bad] of [
  ['string','false'],['object',{}],['array',[1]],['negative',-1],['over-limit',9],['fraction',1.5],['boolean',true],['null',null]
]) {
  test('special schema: malformed '+label+' perk cannot erase earned rewards or change gameplay', () => {
    const local = new Map([['globerun_special_v1',JSON.stringify({
      done:{'bonus-rings':true},perks:{hearts:'1',power:bad},finalBeaten:false
    })]]);
    const d=device({},local);
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0});
    const before=JSON.stringify(d.special.state);
    local.set('globerun_special_v1',JSON.stringify({done:{'bonus-grandprix':true,'escape-city':'false'},perks:{hearts:bad,power:0.2},finalBeaten:'false',endingSeen:'false'}));
    const next=d.special.snapshot({done:{'bonus-rings':false,'retired':true},perks:{hearts:bad,power:bad},finalBeaten:'false'});
    assert.deepEqual({...next.perks},{hearts:1,power:0.2});
    assert.deepEqual({...next.done},{'bonus-rings':true,'bonus-grandprix':true});
    assert.equal(next.finalBeaten,false);
    assert.equal(next.endingSeen,undefined);
    assert.equal(JSON.stringify(d.special.state),before);
    d.cloud._merge({special:next});
    assert.deepEqual({...d.special.perks()},{hearts:1,power:0.2});
    assert.equal(d.special.state.done['escape-city'],undefined);
  });
}

// Training drills: state that belongs to one drill is a fresh object per drill.
test('a training drill starts with no state carried from the previous drill', () => {
  const s = src('05g_flow_voice_tension');
  const body = s.slice(s.indexOf('const TrainingRun = {'), s.indexOf('\n    };', s.indexOf('const TrainingRun = {')));
  assert.match(body, /_enterStep\(i, round\) \{[\s\S]{0,200}this\.drill = this\._newDrill\(\)/);
  for (const f of ['_dashSeenT', '_hintT', 'this.seenL', 'this.seenR', 'this.relockT'])
    assert.ok(!body.includes(f), `TrainingRun.${f.replace('this.', '')} must live in this.drill so a new drill resets it`);
});

test('City Drive plays its own travel tune in every city, and the city track comes back after', () => {
  const code = src('02_wasm_and_audio');
  const a = code.indexOf('      setCityBgmProfile(city) {'), b = code.indexOf('\n      },\n', a);
  const ctx = {
    app: { cityDrive: true, lang: 'ko' },
    CITY_BGM_PROFILES: { 'seoul-gwanghwamun': { asset: 'lyria_bgm_asia_neon', ko: '', en: '' }, 'paris-eiffel': { asset: 'lyria_bgm_euro_grand', ko: '', en: '' } },
    document: { getElementById: () => null }
  };
  const SS = vm.runInNewContext(`({ _cityMusic: null, activeBgmAssetKey: null, ready: false, bgmOn: true, muted: false, bgmMode: 'combat',
    audioEl: { paused: true, sets: 0, set src(v) { this._s = v; this.sets++; }, get src() { return this._s; }, play() { return Promise.resolve(); } },
    _musicFile(n) { return n; }, _ensureBgmPlaying() {},
    ${code.slice(a, b + '\n      },'.length)} })`, ctx);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(QA, '../../assets/music/manifest.json'), 'utf8'));
  assert.ok(manifest.city_drive && fs.existsSync(path.resolve(QA, '../../assets/music', manifest.city_drive.file)));
  assert.ok(fs.existsSync(path.resolve(QA, '../../assets/music', manifest.city_drive.file.replace(/\.mp3$/, '.ogg'))), 'the app plays the Opus copy');
  SS._cityMusic = manifest;
  SS.setCityBgmProfile({ id: 'seoul-gwanghwamun' });
  assert.match(SS.audioEl.src, /city_drive\.mp3$/);
  SS.setCityBgmProfile({ id: 'paris-eiffel' });
  assert.equal(SS.audioEl.sets, 1, 'the same tune carries on from city to city');
  ctx.app.cityDrive = false;
  SS.setCityBgmProfile({ id: 'seoul-gwanghwamun' });
  assert.match(SS.audioEl.src, /seoul-gwanghwamun\.mp3$/);
  // the drive switches the tune when it starts and when it ends
  const flow = src('05g_flow_voice_tension');
  assert.match(section(flow, '      beginDrive() {', '      endDrive() {'), /SoundStudio\.setCityBgmProfile\(app\.activeCity\)/);
  assert.match(section(flow, '      endDrive() {', '      _driveSpots() {'), /app\.cityDrive = false;\s*SoundStudio\.setCityBgmProfile\(app\.activeCity\)/);
});

for (const delta of [-1,0,1]) {
  test('garage schema: malformed cloud levels cannot mix tours (remote delta '+delta+')', async () => {
    const local = new Map([['globerun_newgame_at','100'],['globerun_parts_v1','{"engine":{"car":2},"core":{"car":1}}']]);
    const store = {data:{newGameAt:100+delta,revision:1,v:2,parts:{engine:{car:9},body:{car:1},core:{car:"bad",bike:1}}}};
    const d = device(store,local);
    await d.login();
    assert.ok(d.cloud.synced());
    const car = (n) => ({car:n,bike:0,hippo:0,dino:0});
    const expected = delta < 0 ? {engine:car(2),body:car(0),ram:car(0),core:car(1)} :
      {engine:car(delta===0?2:0),body:car(1),ram:car(0),core:{car:delta===0?1:0,bike:1,hippo:0,dino:0}};
    assert.deepEqual(store.data.parts,expected);
    assert.deepEqual(JSON.parse(d.run('JSON.stringify(Parts.state)')),expected);
    const fresh=device(store,local); await fresh.login();
    assert.deepEqual(JSON.parse(fresh.run('JSON.stringify(Parts.state)')),expected);
    assert.ok(Number.isFinite(fresh.run('Parts.spent()')));
  });
}

test('SoundStudio routes the podium theme through the mixer, pauses it when BGM is turned off, and gates its ended callback', () => {
  const audioSrc = src('02_wasm_and_audio');
  const ssCode = audioSrc.slice(audioSrc.indexOf('const SoundStudio = {'));
  const cloudSrc = src('05h_cloud_save');
  const scopeCode = section(cloudSrc, 'const TourScope = {', '\n    const Gate');

  class FakeAudio {
    constructor() {
      this.src = '';
      this.preload = '';
      this.paused = true;
      this.ended = false;
      this.currentTime = 0;
      this._vol = 1;
      this._listeners = {};
    }
    get volume() { return this._vol; }
    set volume(v) { this._vol = v; }
    addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
    dispatch(ev) { (this._listeners[ev] || []).forEach((fn) => fn()); }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    canPlayType() { return ''; }
  }

  const routed = [];
  const musicBus = { id: 'musicBus' };
  const fakeCtx = {
    currentTime: 0,
    createMediaElementSource(el) {
      return { connect(node) { routed.push({ el, node }); return node; } };
    },
    createGain() {
      return {
        gain: { value: 1, setTargetAtTime(v) { this.value = v; } },
        connect(dest) { this.dest = dest; return dest; }
      };
    }
  };

  let gateOk = true;
  const ctx = {
    Audio: FakeAudio,
    HTMLMediaElement: { prototype: FakeAudio.prototype },
    Gate: { callback: () => gateOk },
    document: { getElementById: () => null },
    performance: { now: () => 1000 },
    setTimeout, clearTimeout, setInterval, clearInterval,
    Object, Array, Math, Number, String, Promise, Map, Set
  };

  const SS = vm.runInNewContext(scopeCode + '\n' + ssCode + '\nSoundStudio;', ctx);
  SS.ctx = fakeCtx;
  SS.musicBus = musicBus;
  SS.voiceBus = { id: 'voiceBus' };
  SS.masterGain = fakeCtx.createGain();
  SS.audioEl = new FakeAudio();
  SS.endingAudioEl = new FakeAudio();
  SS.ready = true;
  SS.bgmOn = true;
  SS.muted = false;

  // 1. Playing the podium theme routes _podiumEl through the WebAudio musicBus.
  SS.playPodiumTheme(true);
  const pod = SS._podiumEl;
  assert.ok(pod, '_podiumEl created');
  assert.equal(pod.__mixRouted, true, '_podiumEl must be routed through the WebAudio mixer');
  assert.equal(pod.__mixGain.dest, musicBus, '_podiumEl must connect to musicBus');
  assert.equal(pod.paused, false, 'podium theme starts playing');

  // 2. Turning BGM off pauses the podium theme immediately instead of letting it play on.
  SS.setBgmOn(false);
  assert.equal(pod.paused, true, 'setBgmOn(false) must pause _podiumEl');
  SS.setBgmOn(true);
  assert.equal(pod.paused, false, 'setBgmOn(true) resumes _podiumEl while podium mode is active');

  // 3. Muting also pauses/silences _podiumEl, and unmuting resumes it.
  SS.setMuted(true);
  assert.equal(pod.paused, true, 'setMuted(true) pauses _podiumEl');
  SS.setMuted(false);
  assert.equal(pod.paused, false, 'setMuted(false) resumes _podiumEl');

  // 4. ended callback respects Gate.callback() so a standby tab cannot restart combat BGM.
  gateOk = false;
  pod.ended = true;
  pod.dispatch('ended');
  assert.equal(SS.bgmMode, 'podium', 'ended callback must not switch BGM mode in a gated/standby tab');
  assert.equal(SS.audioEl.paused, true, 'combat BGM must stay paused in a gated/standby tab');

  gateOk = true;
  pod.dispatch('ended');
  assert.equal(SS.bgmMode, 'combat', 'ended callback restores combat BGM when admitted by Gate');
  assert.equal(SS.audioEl.paused, false, 'combat BGM resumes when podium ends in an active tab');
});

test('FinalDuel stops both the noise source and LFO oscillator when wind ends at run boundaries', () => {
  const fdSrc = src('05q_final_duel');
  const started = [], stopped = [];
  const makeNode = (kind) => ({
    kind,
    frequency: { value: 0 },
    Q: { value: 0 },
    gain: { value: 0, setTargetAtTime() {} },
    connect(dest) { return dest; },
    start() { started.push(kind); },
    stop(t) { stopped.push({ kind, t }); }
  });
  const fakeCtx = {
    currentTime: 10,
    sampleRate: 1000,
    destination: { id: 'dest' },
    createBuffer: () => ({ getChannelData: () => new Float32Array(4000) }),
    createBufferSource: () => makeNode('src'),
    createBiquadFilter: () => makeNode('bp'),
    createOscillator: () => makeNode('lfo'),
    createGain: () => makeNode('gain')
  };
  const ctx = {
    SoundStudio: { ctx: fakeCtx, sfxGain: { id: 'sfxGain' } },
    Float32Array, Math, Object, Array, Set, performance: { now: () => 1000 }
  };
  const FD = vm.runInNewContext(fdSrc + '\nFinalDuel;', ctx);

  FD._wind(true);
  assert.ok(FD._windNodes && FD._windNodes.src && FD._windNodes.lfo, 'wind creates both src and lfo');
  assert.deepEqual(started, ['src', 'lfo']);

  FD._wind(false);
  assert.equal(FD._windNodes, null, 'wind nodes cleared');
  assert.ok(stopped.some((s) => s.kind === 'src'), 'wind noise source must be stopped');
  assert.ok(stopped.some((s) => s.kind === 'lfo'), 'wind LFO oscillator must be stopped to avoid WebAudio leaks');
});
