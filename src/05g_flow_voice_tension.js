
    // =========================================================================
    // 05g. STAGE FLOW, HQ RADIO VOICE, TENSION FX, RESULT DEBRIEF
    // -------------------------------------------------------------------------
    // HQVoice      : English mission-control radio lines (assets/voice/*.mp3, manifest.json).
    //                Korean UI shows Korean subtitles; audio stays English.
    // TensionFX    : heartbeat audio + beat-synced screen pulse driven by the clock,
    //                hearts and the chase state. Writes into the RenderFX grade pass.
    // StageFlow    : city arrival free-drive -> WARNING -> rampage cinematic ->
    //                3-2-1 countdown -> chase. app.phase = cruise|warning|intro|countdown|chase.
    // ResultBrief  : verdict tier, stats and voice line for the result screen.
    // =========================================================================

    const HQVoice = {
      manifest: null, buffers: {}, pending: {}, lastIdx: {}, cool: {}, src: null,
      busyUntil: 0, _request: 0, _scope: 'run', _cueSources: new Set(), base: './assets/voice/',

      init() {
        fetch(this.base + 'manifest.json').then((r) => r.json()).then((m) => {
          this.manifest = m;
          this.prefetch(['warning', 'rampage', 'count3', 'count2', 'count1', 'countgo', 't30', 't15', 't10', 't5', 'hurry', 'close', 'losing', 'hurt', 'last_heart']);
        }).catch(() => {});
      },

      has(key) { return !!(this.manifest && this.manifest[key] && this.manifest[key].length); },

      _file(key, i) { return `${key}_${i}`; },

      _load(file) {
        if (this.buffers[file]) return Promise.resolve(this.buffers[file]);
        if (this.pending[file]) return this.pending[file];
        this.pending[file] = fetch(this.base + file + '.mp3').then((r) => {
          if (!r.ok) throw new Error('voice ' + file);
          return r.arrayBuffer();
        }).then((ab) => new Promise((res, rej) => {
          const ctx = SoundStudio.ctx;
          if (!ctx) { this.pending[file] = null; rej(new Error('no ctx')); return; }
          ctx.decodeAudioData(ab, (buf) => { this.buffers[file] = buf; res(buf); }, rej);
        })).catch(() => { this.pending[file] = null; return null; });
        return this.pending[file];
      },

      prefetch(keys) {
        if (!this.manifest || !SoundStudio.ctx) return;
        keys.forEach((k) => (this.manifest[k] || []).forEach((_, i) => this._load(this._file(k, i))));
      },

      stop() {
        ++this._request; // invalidate audio loads as well as the current source
        if (this.src) { try { this.src.stop(); } catch (e) {} this.src = null; }
        // Both radio clicks (noise + tone) are scheduled when speech starts.
        // A closing click may still be waiting even after the speech ended.
        for (const cue of this._cueSources) { try { cue.stop(); } catch (e) {} }
        this._cueSources.clear();
        if (SoundStudio.voiceBusyUntilMs === this.busyUntil) SoundStudio.voiceBusyUntilMs = 0;
        this.busyUntil = 0;
      },

      // opts: { prio: 0 chatter | 1 normal | 2 must-play, cd: ms cooldown, maxDelay: ms, scope: 'run' | 'tour' }
      say(key, opts) {
        const o = opts || {};
        const prio = o.prio == null ? 1 : o.prio;
        if (!this.has(key)) return false;
        const now = performance.now();
        if (this.cool[key] && now - this.cool[key] < (o.cd == null ? 5000 : o.cd)) return false;
        const voiceBusy = Math.max(this.busyUntil, SoundStudio.voiceBusyUntilMs || 0);
        if (prio < 2 && now < voiceBusy) return false;
        if (SoundStudio.muted || !SoundStudio.sfxOn) { ++this._request; this.cool[key] = now; if (!o.noSub) this._subtitle(key, 0, o.scope); return true; }
        SoundStudio.unlock();
        if (!SoundStudio.ctx) return false;
        const request = ++this._request;
        const scope = this._scope = o.scope === 'tour' ? 'tour' : 'run';
        const list = this.manifest[key];
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && idx === this.lastIdx[key]) idx = (idx + 1) % list.length;
        this.lastIdx[key] = idx;
        this.cool[key] = now;
        const clip = list[idx];
        this.busyUntil = now + (clip.dur || 1.5) * 1000;
        SoundStudio.voiceBusyUntilMs = this.busyUntil;
        const maxDelay = o.maxDelay == null ? 900 : o.maxDelay;
        this._load(this._file(key, idx)).then(TourScope.bind((buf) => {
          if (!buf || request !== this._request || SoundStudio.muted || !SoundStudio.sfxOn || performance.now() - now > maxDelay) return;
          this._play(buf, prio, clip);
        }, scope));
        if (!o.noSub) this._subtitle(key, idx, scope);
        return true;
      },

      _subtitle(key, idx, scope) {
        const c = this.manifest && this.manifest[key] && this.manifest[key][idx];
        if (!c) return;
        SoundStudio._showCommentarySubtitle('hq', app.lang === 'en' ? c.en : c.ko, scope === 'tour' ? 'tour' : 'run');
      },

      _play(buf, prio, clip) {
        const ctx = SoundStudio.ctx;
        if (!ctx) return;
        if (prio >= 2) {
          this.stop();
          Object.values(SoundStudio.voicePlayers || {}).forEach((p) => { if (!p.paused) p.pause(); });
        }
        const t = ctx.currentTime + 0.05;
        const out = SoundStudio.voiceBus || SoundStudio.sfxGain;
        this._squelch(t - 0.04, out, 0.9);
        const s = ctx.createBufferSource(); s.buffer = buf;
        const g = ctx.createGain(); g.gain.value = 1.05;
        s.connect(g).connect(out);
        s.start(t);
        this.src = s;
        s.onended = () => { if (this.src === s) this.src = null; };
        this._squelch(t + buf.duration + 0.01, out, 0.6);
        SoundStudio.duckMusic(0.55, Math.min(3.5, buf.duration + 0.1));
        this.busyUntil = performance.now() + (buf.duration + 0.1) * 1000;
        SoundStudio.voiceBusyUntilMs = this.busyUntil;
      },

      // Keep each scheduled radio cue with the line's existing lifetime.
      // Natural completion releases the reference; stop() retires all remaining cues.
      _trackCue(source) {
        this._cueSources.add(source);
        source.onended = () => this._cueSources.delete(source);
      },

      // Short radio key-up click with a burst of band-limited static.
      _squelch(t, out, amp) {
        const ctx = SoundStudio.ctx;
        if (!ctx || !SoundStudio.whiteBuf) return;
        const n = ctx.createBufferSource(); n.buffer = SoundStudio.whiteBuf;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.09 * amp, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
        n.connect(f).connect(g).connect(out);
        n.start(t, Math.random()); this._trackCue(n); n.stop(t + 0.08);
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1450;
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.018 * amp, t + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0005, t + 0.035);
        o.connect(og).connect(out); o.start(t); this._trackCue(o); o.stop(t + 0.04);
      }
    };

    // Korean subtitles for the existing English caster / co-driver clips.
    const VOICE_SUB_KO = {
      'Throttle down! Build up your momentum and hunt that monster!': '가속해요! 속도를 올려 몬스터를 쫓아요!',
      'Threading right through heavy traffic! What fearless driving!': '차량 사이를 뚫고 나갑니다! 겁 없는 운전이에요!',
      'Clever move! Cutting straight through the narrow shortcut alley!': '영리해요! 좁은 지름길로 파고듭니다!',
      'Drifting sideways across the loose gravel! Pure rally control!': '자갈길 드리프트! 완벽한 랠리 컨트롤!',
      'Crushed into the building wall! Huge bonus damage!': '건물 벽에 처박았어요! 추가 피해!',
      'Over the bridge! He knocked the monster straight off the bridge!': '다리 밖으로 몬스터를 날려 버렸어요!',
      'Lightspeed hyper-warp activated! Unstoppable cosmic power!': '광속 하이퍼 워프! 아무도 못 막아요!',
      'Careful! The villain changes pace and weaves away! Stay locked on!': '조심! 몬스터가 속도를 바꿔 빠져나가요! 놓치지 마요!',
      'Final stretch! Monster armor is critical — one big smash takes it!': '마지막 고비! 몬스터 장갑이 한계예요, 한 방이면 끝!',
      'Amazing takedown! Mission complete!': '멋진 제압! 미션 성공!',
      "All cities saved! You are the world's hero!": '모든 도시를 구했어요! 당신은 세계의 영웅이에요!',
      'Bridge knockout! You are unstoppable!': '다리 넉아웃! 아무도 못 막아요!',
      'Wall slam! That was incredible!': '벽 강타! 대단해요!',
      'Whoa, lightspeed warp! Go, go, go!': '우와, 광속 워프! 가요, 가요!',
      'Smart shortcut! Way to go!': '똑똑한 지름길! 잘했어요!',
      "You're doing great! Keep pushing!": '잘하고 있어요! 계속 밀어붙여요!',
      "Smooth recovery! You've got this!": '깔끔한 회복! 할 수 있어요!',
      'Super boost!': '슈퍼 부스트!', 'Great jump!': '멋진 점프!', 'Fantastic drift!': '환상적인 드리프트!',
      'Nice hit!': '좋은 공격!', 'Awesome smash!': '멋진 충돌!', 'Direct hit!': '정통으로 맞았어요!'
    };

    // ------------------------------------------------------------------------
    const TensionFX = {
      level: 0, pulse: 0, beatClock: 0, bpm: 0, red: 0, desat: 0, vig: 0, chroma: 0, fovKick: 0,
      lastBigSec: -1,
      // 0..1: how hot the hunt is, all through the chase and not only in its last seconds: you are behind the
      // monster, at speed, and closing. In its wake you also run a little faster (draft), so a chase tightens.
      hunt: 0, HUNT: { far: 48, near: 14, draft: 0.03 },
      _hunting() {
        const b = world.boss;
        if (!this.chaseActive() || !b || b.defeated || b.practice || !b.mesh) return 0;
        const dx = b.x - app.px, dz = b.z - app.pz, d = Math.max(0.1, Math.hypot(dx, dz)), H = this.HUNT;
        const ahead = (dx * Math.sin(app.heading) + dz * Math.cos(app.heading)) / d;   // 1: straight ahead of you
        const fast = Math.min(1, Math.max(0, (Math.abs(app.speed) - 12) / 14));
        return Math.max(0, Math.min(1, (H.far - d) / (H.far - H.near))) * Math.max(0, Math.min(1, (ahead - 0.5) / 0.35)) * fast;
      },
      draftMult() { return 1 + this.HUNT.draft * this.hunt; },

      reset() {
        SfxBank.cancel(this);
        this.hunt = 0;
        this.level = 0; this.pulse = 0; this.beatClock = 0; this.red = 0; this.desat = 0; this.vig = 0; this.chroma = 0; this.fovKick = 0;
        this.lastBigSec = -1;
        const big = document.getElementById('tensionBigDigits');
        if (big) big.classList.add('hidden');
      },

      chaseActive() { return app.mode === 'driving' && app.phase === 'chase' && !app.paused; },

      target() {
        if (!this.chaseActive()) return 0;
        const tl = app.timeLeft;
        let lv = 0;
        if (tl <= 30) lv = Math.max(lv, (30 - tl) / 30 * 0.42);
        if (tl <= 20) lv = Math.max(lv, 0.38 + (20 - tl) / 20 * 0.62);
        if (app.hearts <= 1 && app.maxHearts > 1) lv = Math.max(lv, 0.5);
        const b = world.boss;
        if (b && !b.defeated && b.maxHp > 0 && b.hp / b.maxHp < 0.25) {
          const d = Math.hypot(b.x - app.px, b.z - app.pz);
          if (d < 40) lv = Math.max(lv, 0.45);
        }
        return Math.min(1, lv);
      },

      update(rawDt) {
        // The visual tension may fade after the chase, but its audio must not
        // schedule or finish old beats over a pause, result or another phase.
        const audible = this.chaseActive();
        if (!audible) SfxBank.cancel(this);
        const hot = this._hunting();
        this.hunt += (hot - this.hunt) * followK(hot > this.hunt ? 2.2 : 1.4, rawDt);
        if (hot <= 0 && this.hunt < 0.01) this.hunt = 0;
        const tgt = this.target();
        this.level += (tgt - this.level) * Math.min(1, rawDt * (tgt > this.level ? 2.5 : 1.2));
        if (this.level < 0.02) {
          this.pulse *= Math.exp(-rawDt * 6);
          this.red = this.desat = this.vig = this.chroma = this.fovKick = 0;
          this.beatClock = 0;
          this._bigDigits(false);
          return;
        }
        this.bpm = 72 + this.level * 88;
        this.beatClock += rawDt * this.bpm / 60;
        if (this.beatClock >= 1) {
          this.beatClock -= 1;
          this.pulse = 1;
          if (audible) this._heartbeat(this.level);
        }
        this.pulse *= Math.exp(-rawDt * 7.5);
        const lv = this.level, p = this.pulse;
        this.red = lv * 0.24 + p * lv * 0.42;
        this.desat = app.timeLeft <= 10 ? lv * 0.28 : lv * 0.10;
        this.vig = lv * 0.08 + p * lv * 0.10;
        this.chroma = p * lv * 0.55;
        this.fovKick = p * lv * 1.8;
        this._bigDigits(app.phase === 'chase' && app.timeLeft > 0 && app.timeLeft <= 5.0);
      },

      _bigDigits(on) {
        const el = document.getElementById('tensionBigDigits');
        if (!el) return;
        if (!on) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); this.lastBigSec = -1; return; }
        el.classList.remove('hidden');
        const s = Math.ceil(app.timeLeft);
        if (s !== this.lastBigSec) {
          this.lastBigSec = s;
          el.textContent = String(s);
          restartAnim(el, 'tension-slam');
        }
      },

      writeUniforms(u) {
        if (this.level < 0.02) return;
        u.uDamage.value = Math.min(0.9, u.uDamage.value + this.red);
        u.uDesat.value = Math.min(0.6, u.uDesat.value + this.desat);
        u.uVignette.value = Math.min(0.6, u.uVignette.value + this.vig);
        u.uChroma.value = u.uChroma.value + this.chroma;
      },

      // "Lub-dub": two low sine thumps with a soft transient, through the sfx bus.
      _heartbeat(lv) {
        const ss = SoundStudio;
        if (!ss.ready || ss.muted || !ss.sfxOn || !ss.ctx) return;
        const ctx = ss.ctx, t = ctx.currentTime;
        const vol = 0.18 + lv * 0.34;
        [[0, 1.0, 62], [0.17, 0.72, 54]].forEach(([dt0, a, f0]) => {
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(f0, t + dt0);
          o.frequency.exponentialRampToValueAtTime(34, t + dt0 + 0.16);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + dt0);
          g.gain.linearRampToValueAtTime(vol * a, t + dt0 + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0008, t + dt0 + 0.22);
          o.connect(g).connect(ss.sfxGain);
          o.start(t + dt0); SfxBank.track(o, t + dt0, this, true); o.stop(t + dt0 + 0.24);
        });
        if (lv > 0.55) ss.duckMusic(0.18 * lv, 0.08);
      }
    };

    // ------------------------------------------------------------------------
    const StageFlow = {
      phase: 'chase', t: 0, boss: null, cruiseDur: 13, countStep: -1, active: false, perfectWindow: 0, briefHold: false,
      voiceT: {},

      // Entry point after the dive animation. QA / sim and the tutorial skip the free drive.
      startCity() {
        if (staleRun()) { abandonStaleRun(); return; }
        this.active = false;
        this.briefHold = false;
        // City drive (a freed city picked with DRIVE in the lobby): free driving with no monster.
        if (app.cityDriveNext && app.activeCity && app.cityDriveNext === app.activeCity.id) {
          app.cityDriveNext = null;
          if (window.__qaSkipPick) { this.beginDrive(); return; }
          MountPick.open(() => this.beginDrive());
          return;
        }
        app.cityDriveNext = null;
        if (app.activeCity && app.activeCity.isTutorial) { TrainingRun.begin(); return; }
        if (app.activeCity && app.activeCity.isBonus) {
          const kind = app.activeCity.bonusKind;
          const stage = kind === 'rings' ? RingRush : (kind === 'grandprix' ? GrandPrix : BonusEscape);
          // Retrying the Titan escape: same mount, no story, straight to the countdown.
          if (this.quickRetry) { this.quickRetry = false; BonusRunner.start(stage); return; }
          const go = () => { if (window.__qaSkipPick) BonusRunner.start(stage); else MountPick.open(() => BonusRunner.start(stage)); };
          // The grand prix opens on the real racers on the grid (GrandPrix.flyby), its story lines as captions.
          if (kind === 'grandprix') { go(); return; }
          Story.playOnce(kind === 'rings' ? 'rings' : 'escape', go);
          return;
        }
        // Retry: no second free ride, straight to the rampage and the countdown.
        if (this.quickRetry) {
          this.quickRetry = false;
          this.beginCruise(true);
          if (app.activeCity && app.activeCity.isFinal) this.beginFinal(true);
          else this.startRampage();
          return;
        }
        if (app.activeCity && app.activeCity.isFinal && !Story.seen('final') && !this._storyDone) {
          this._storyDone = true;
          Story.playOnce('final', () => this.startCity());
          return;
        }
        this._storyDone = false;
        if (window.__qaSkipFlow) {
          app.phase = 'chase';
          enterBossIntroCutscene();
          return;
        }
        // Mount pick, a free ride with the monster already somewhere in the city, WARNING, its rampage
        // where it stands, the countdown, then the drive to it.
        if (window.__qaSkipPick) { this.beginIntro(); return; }
        MountPick.open(() => this.beginIntro());
      },

      // 10 s of free driving, then WARNING and the monster's rampage where it stands.
      beginIntro() {
        this.cruiseDur = 10;
        this.beginCruise();
        // The final battle has no free ride: straight to the standoff with the Titan.
        if (app.activeCity && app.activeCity.isFinal) this.beginFinal(false);
        // The very first free ride is longer and suggests the controls while riding.
        else {
          CoachTutorial.begin();
          if (CoachTutorial.active) this.cruiseDur = 24;
        }
      },

      // Final battle entry: no cruise, no WARNING, no rampage cut. The duel's own standoff is the
      // introduction (skipped on a retry).
      beginFinal(quick) {
        const cb = document.getElementById('cruiseBanner');
        if (cb) cb.classList.add('hidden');
        document.body.classList.remove('phase-cruise');
        world.boss = this.boss;
        if (this.boss && this.boss.mesh) this.boss.mesh.visible = true;
        this.placed = true; this.savedSpeed = 0; this.finalQuick = false;   // the standoff always plays (a tap skips it)
        this.phase = app.phase = 'intro';
        this.t = 0;
        enterBossIntroCutscene();
        finishBossIntroAndStartChase();
      },

      _showCityWorld() {
        globeGroup.visible = false;
        cityWorldGroup.visible = true;
        playerRoot.visible = true;
        skyMesh.visible = true;
        playerRoot.position.set(app.px, 0.04, app.pz);
        playerRoot.rotation.set(0, app.heading, 0);
        applyTimeAndWeatherVisuals();
      },

      // Takes the city's monster off the street until its entrance and returns it. Several screens do
      // this one after another (the ride pick, then the free ride, a bonus stage or the training), so
      // a monster already held stays held: whoever asks last still gets it. The city build clears it.
      holdBoss() {
        if (world.boss) this.boss = world.boss;
        world.boss = null;
        if (this.boss && this.boss.mesh) this.boss.mesh.visible = false;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        return this.boss;
      },

      beginCruise(retry) {
        this.active = true;
        this.phase = app.phase = 'cruise';
        this.t = 0; this.voiceT = {};
        this.placed = false;  // a retry must place the (rebuilt) monster again
        this.holdBoss();
        this._showCityWorld();
        // It is in the city from the first moment of the stage (not in a city drive; the final, the
        // bonus stages and the training ground place their own).
        if (this._roams()) this._placeMonster(retry ? this.RETRY_SCALE : 1);
        MountSkills.reset();
        PlayerCondition.reset();
        TensionFX.reset();
        app.mode = 'driving';
        app.paused = false;
        app.speed = 0; app.throttleHoldSec = 0;
        PhysicsArena.vx = 0; PhysicsArena.vz = 0; PhysicsArena.vLat = 0;
        app.timeLeft = app.stageMaxSec;
        document.getElementById('drivingHud').classList.remove('hidden');
        document.body.classList.add('phase-cruise');
        const banner = document.getElementById('cruiseBanner');
        if (banner) {
          const c = app.activeCity;
          banner.querySelector('[data-cruise-city]').textContent = `${c.flag} ${getCityDisplayName(c)}`;
          banner.querySelector('[data-cruise-sub]').textContent = app.lang === 'en' ? 'Free ride: a monster is somewhere in the city' : '자유 주행 · 도시 어딘가에 몬스터가 있다';
          banner.classList.remove('hidden');
        }
        SoundStudio.updateTensionTempo(60, false);
        HQVoice.prefetch(['arrive_' + app.activeCity.id, 'cruise']);
      },

      skipCruise() {
        if (app.cityDrive || CoachTutorial.holdsCruise()) return;
        if (this.phase === 'cruise' && this.t > 0.4) this.beginWarning();
      },

      // City drive: the free ride with no end. No monster, no clock, no hearts; the pause menu's
      // EXIT goes back to the globe. Passing a landmark shows its name once.
      beginDrive() {
        this.cruiseDur = Infinity;
        app.cityDrive = true;
        this.beginCruise();
        this.seenSpots = {};
        document.body.classList.add('city-drive');
        SoundStudio.setCityBgmProfile(app.activeCity);   // the drive's own travel tune
        const banner = document.getElementById('cruiseBanner');
        if (banner) {
          banner.querySelector('[data-cruise-sub]').textContent = app.lang === 'en' ? 'City drive' : '시티 드라이브';
          TourScope.runEffect(banner, () => banner.classList.add('hidden'), 3500);
        }
      },

      endDrive() {
        if (!app.cityDrive) return;
        app.cityDrive = false;
        SoundStudio.setCityBgmProfile(app.activeCity);   // back to the city's own track
        TourScope.releaseRunEffect(document.getElementById('cruiseBanner'));
        document.body.classList.remove('city-drive');
        const el = document.getElementById('driveSpot'); if (el) el.className = '';
      },

      _driveSpots() {
        const spots = world.landmarkSpots || [];
        for (let i = 0; i < spots.length; i++) {
          const s = spots[i];
          if (this.seenSpots[i]) continue;
          if (Math.hypot(s.x - app.px, s.z - app.pz) > 75) continue;
          this.seenSpots[i] = 1;
          let el = document.getElementById('driveSpot');
          if (!el) { el = document.createElement('div'); el.id = 'driveSpot'; document.body.appendChild(el); }
          el.textContent = '📍 ' + ((app.lang === 'en' ? s.name : (s.nameKo || s.name)) || '');
          restartAnim(el, 'on');
          if (typeof SfxBank !== 'undefined') SfxBank.play('coin_0', { gain: 0.16, rate: 0.8 });
          break;
        }
      },

      beginWarning() {
        this.phase = app.phase = 'warning';
        this.t = 0;
        if (!this.placed) this._placeMonster(1);
        const banner = document.getElementById('cruiseBanner');
        if (banner) banner.classList.add('hidden');
        const w = document.getElementById('warningOverlay');
        if (w) { w.classList.remove('hidden'); restartAnim(w, 'warning-run'); }
        HQVoice.say('warning', { prio: 2, cd: 0 });
        this._siren();
        FeelFX.flash = Math.max(FeelFX.flash, 0.35);
        FeelFX.flashColor.setHex(0xff2a2a);
        FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.35);
      },

      // Two-tone air-raid style siren, 2 s.
      _siren() {
        SfxBank.cancel(this);
        const ss = SoundStudio;
        if (!ss.ready || ss.muted || !ss.sfxOn || !ss.ctx) return;
        const ctx = ss.ctx, t = ctx.currentTime;
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
        const g = ctx.createGain();
        for (let i = 0; i < 4; i++) {
          o.frequency.setValueAtTime(i % 2 === 0 ? 660 : 880, t + i * 0.5);
        }
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.09, t + 0.08);
        g.gain.setValueAtTime(0.09, t + 1.8);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 2.1);
        o.connect(f).connect(g).connect(ss.sfxGain);
        o.start(t); SfxBank.track(o, t, this, true); o.stop(t + 2.15);
        ss.duckMusic(0.6, 2.0);
      },

      // Owner rule (2026-12): the monster is somewhere in the city, not put in front of the car, and it
      // never jumps from one place to another. It is placed once, when the stage opens, at a spot on a
      // main road picked at random, a drive of PLACE_NEAR to PLACE_FAR metres away, with its rampage victims
      // lined up ahead of it. From there only its own movement takes it anywhere: the rampage run in
      // the cut, then the chase.
      PLACE_NEAR: 150, PLACE_FAR: 320,   // metres for the ride to drive (a straight line can cross a river or a block)
      PLACE_CLEAR: 110,       // and never nearer than this in a straight line, at either end of its rampage run
      RAMPAGE_RUN: 60,        // metres of road it runs down in the cut
      RETRY_SCALE: 0.6,       // a retry opens with it nearer: the drive to it is shorter
      WAKE: 45,               // driving this close to it during the free ride brings WARNING at once
      HUNT_GAP: 90,           // it runs when the player is this close: the chase and its clock start here
      HUNT_MAX: 16,           // ... or after this many seconds, wherever the player is
      STOMP_SEC: 1.3,         // while it waits it jumps on the spot this often
      _roams() { const c = app.activeCity; return !!(c && !c.isFinal && !c.isBonus && !c.isTutorial && !app.cityDrive); },
      _monsterDist() { const b = this.boss; return b ? Math.hypot(b.x - app.px, b.z - app.pz) : Infinity; },
      // How far the ride has to go to reach a spot (edge e, share t along it): over any open ground, roads
      // and squares and grass alike, round buildings and water. The road graph alone cannot say (streets
      // 200 m apart are often joined only far away, and the ride is not bound to roads), so the ground is
      // flooded once from the ride on a DRIVE_GRID-metre grid out to `reach` metres. Infinity where the
      // ride cannot get to within that.
      DRIVE_GRID: 12,
      _driveTo(reach) {
        const G = this.DRIVE_GRID, n = Math.ceil(reach / G), W = 2 * n + 1, ox = app.px - n * G, oz = app.pz - n * G;
        const open = new Int8Array(W * W), dist = new Float64Array(W * W).fill(Infinity);
        const free = (q) => {
          if (!open[q]) { const x = ox + (q % W) * G, z = oz + ((q / W) | 0) * G; open[q] = (PhysicsArena.wallAt(x, z, 2.2, 0) || isWaterAt(x, z)) ? -1 : 1; }
          return open[q] > 0;
        };
        const h = [[0, n * W + n]]; dist[n * W + n] = 0; open[n * W + n] = 1;
        const push = (x) => { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
        const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
        while (h.length) {
          const [d, q] = pop(); if (d > dist[q]) continue;
          const i = q % W, j = (q / W) | 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= W || c >= W) continue;
            const o = c * W + a, nd = d + (di && dj ? G * Math.SQRT2 : G);
            if (nd < dist[o] && nd <= reach && free(o)) { dist[o] = nd; push([nd, o]); }
          }
        }
        return (e, t) => {
          // a spot at the foot of a wall can fall in a closed cell: the nearest open ground beside it counts
          const i = Math.round((e.ax + e.dx * t - ox) / G), j = Math.round((e.az + e.dz * t - oz) / G);
          let best = Infinity;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= W || c >= W) continue;
            best = Math.min(best, dist[c * W + a] + (di || dj ? G : 0));
          }
          return best;
        };
      },
      // The spot it stands on: {k: road, t: share along it}. Its run in the cut goes RAMPAGE_RUN metres
      // on (never past 0.9 of the road), so both ends of the run are kept clear of the car. A small or
      // broken road graph still gets the best spot it has.
      _monsterSpot(scale) {
        const near = this.PLACE_NEAR * scale, far = this.PLACE_FAR * scale, clear = this.PLACE_CLEAR * scale;
        if (!BossNav.comp) BossNav.build();
        const line = (e, t) => Math.hypot(e.ax + e.dx * t - app.px, e.az + e.dz * t - app.pz), drive = this._driveTo(far + 2 * this.DRIVE_GRID);
        const end = (e, t) => Math.max(t, Math.min(0.9, t + this.RAMPAGE_RUN / e.len));
        const spots = (ok) => {
          const c = [];
          world.edges.forEach((e, k) => {
            if (e.isBridge || !(e.len >= 40)) return;
            // a short road has the one starting spot; a long one has a spot every 30 m with room for the run
            const last = 0.9 - 50 / e.len;
            if (last < 0.22) { if (ok(e, 0.22)) c.push({ k, t: 0.22 }); return; }
            for (let t = 0.08; t <= last; t += 30 / e.len) if (ok(e, t)) c.push({ k, t });
          });
          return c;
        };
        let c = spots((e, t) => { if (!BossNav.inMain(e) || line(e, t) < clear || line(e, end(e, t)) < clear) return false; const d = drive(e, t); return d >= near && d <= far; });
        if (!c.length) c = spots((e, t) => line(e, t) >= clear && line(e, t) <= far * 1.5);
        if (c.length) return c[(Math.random() * c.length) | 0];
        let best = null, bs = Infinity;
        world.edges.forEach((e, k) => { const s = Math.abs(line(e, 0.22) - near) + (e.isBridge || !(e.len >= 40) ? 1e6 : 0); if (s < bs) { bs = s; best = { k, t: 0.22 }; } });
        return best;
      },
      _placeMonster(scale) {
        const b = this.boss;
        if (!b) return;
        const at = this._monsterSpot(scale || 1);
        if (at) {
          const e = world.edges[at.k];
          b.edgeIdx = at.k; b.t = at.t; b.dir = 1;
          b.laneOffset = b.targetLaneOffset = b.latV = 0;
          b.knockDispX = b.knockDispZ = b.knockVx = b.knockVz = b.corrX = b.corrZ = 0;
          b.x = e.ax + e.dx * at.t; b.z = e.az + e.dz * at.t; b.y = 0.04;
          b.yaw = Math.atan2(e.dx, e.dz);
          if (b.mesh) { b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw; }
          const prevBoss = world.boss; world.boss = b;
          spawnVillainRampageDemoActors(cityWorldGroup, e);
          world.boss = prevBoss;
        }
        if (b.mesh) b.mesh.visible = true;
        this.placed = true;
      },

      // The rampage run goes down the monster's road. With the player's ride standing on that road ahead
      // of it, the run stops in front of the ride instead of going through it.
      _rampageRoom() {
        const b = this.boss, e = b && world.edges[b.edgeIdx];
        if (!e) return;
        b.rampageMaxT = Math.max(b.t, Math.min(0.9, b.t + this.RAMPAGE_RUN / e.len));
        const along = ((app.px - e.ax) * e.dx + (app.pz - e.az) * e.dz) / e.len, side = Math.abs((app.px - e.ax) * e.nx + (app.pz - e.az) * e.nz);
        if (side < (e.halfW || 6) + 6 && along > b.t * e.len) b.rampageMaxT = Math.max(b.t, Math.min(b.rampageMaxT, (along - 14) / e.len));
      },

      // The monster before the chase. It breathes and looks about where it stands (free ride, WARNING,
      // countdown); while it waits for the player (hunt) it rampages on the spot: it jumps, and the ground
      // shakes where it lands, heard from as far as a hit of that weight carries. It does not travel.
      _monsterIdle(rawDt, rampage) {
        const b = this.boss;
        if (!b || !b.mesh || !b.mesh.visible) return;
        const now = performance.now() * 0.001;
        if (rampage) {
          const u = (this.t % this.STOMP_SEC) / 0.42, air = u < 1;
          if (this._air && !air) Impact.hit({ x: b.x, y: 0.3, z: b.z, vn: 7, m1: MonsterKit.mass(b.spec), a: 'metal', b: 'stone' });
          this._air = air;
          b.yaw = this._huntYaw + Math.sin(this.t * 1.9) * 0.5;
          b.mesh.position.set(b.x, (b.y || 0.04) + (air ? Math.sin(u * Math.PI) * 0.9 : 0), b.z);
          b.mesh.rotation.y = b.yaw;
          (b.mesh.userData.wheels || []).forEach((w) => { w.rotation.x += rawDt * 16; });
          if (b.life) b.life.anger = 1;
        }
        if (typeof BossLife !== 'undefined') BossLife.animate(b, rawDt, now);
      },
      // It is a body before the chase too: drive into it and you bounce off. True on contact.
      _bumpMonster() {
        const b = this.boss;
        if (!b || !b.mesh || !b.mesh.visible || app.mode !== 'driving') return false;
        const pR = MOUNTS[app.mountId].radius || 1.25;
        const r = (typeof BossLife !== 'undefined' ? BossLife.contactR(b, app.px, app.pz) : b.hitR) + pR;
        const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz);
        if (!(d < r && d > 0.01)) return false;
        const ux = dx / d, uz = dz / d;
        app.px = b.x + ux * (r + 0.4); app.pz = b.z + uz * (r + 0.4);
        PhysicsArena.impVx += ux * 14; PhysicsArena.impVz += uz * 14;
        app.speed *= 0.3; PhysicsArena.vx = Math.sin(app.heading) * app.speed; PhysicsArena.vz = Math.cos(app.heading) * app.speed;
        PhysicsArena.addImpactFeedback(b.x + ux * (r - pR), 1.3, b.z + uz * (r - pR), 1.0, '#fde047', 'vehicle', ux, 0.9);
        if (BossLife.onHit) BossLife.onHit(b, -ux, -uz, 20);
        return true;
      },
      _woke() { FXPool.addFloatingText(app.lang === 'en' ? '💢 You woke it up!' : '💢 몬스터를 건드렸다!', '#fca5a5'); },

      startRampage() {
        SfxBank.cancel(this);
        const w = document.getElementById('warningOverlay');
        if (w) w.classList.add('hidden');
        const cb = document.getElementById('cruiseBanner');
        if (cb) cb.classList.add('hidden');
        document.body.classList.remove('phase-cruise');
        if (!this.placed) this._placeMonster(1);
        world.boss = this.boss;
        this._rampageRoom();
        // Keep the player's momentum: after the cutscene the chase resumes at this speed.
        this.savedSpeed = app.speed;
        app.speed = 0; PhysicsArena.vx = 0; PhysicsArena.vz = 0; PhysicsArena.vLat = 0;
        this.phase = app.phase = 'intro';
        this.t = 0;
        enterBossIntroCutscene();
        TourScope.later(() => { if (app.mode === 'bossIntro') HQVoice.say('rampage', { prio: 1, cd: 0 }); }, 1700, 'run');
      },

      // Called from finishBossIntroAndStartChase when the flow is active.
      beginCountdown() {
        this.phase = app.phase = 'countdown';
        this.t = 0; this.countStep = -1;
        app.timeLeft = app.stageMaxSec;
        // The first chase: the countdown waits on the mission card until the player is ready.
        this.briefHold = false;
        if (typeof ChaseBrief !== 'undefined' && ChaseBrief.due()) {
          this.briefHold = true;
          ChaseBrief.show(() => { this.briefHold = false; this.t = 0; this.showCountdown(); });
        } else this.showCountdown();
        HQVoice.prefetch(['go']);
      },

      // GO. With the monster close by the chase starts here. Otherwise the player drives to it first
      // (hunt): the clock and the monster wait until the player is HUNT_GAP away, so the time the drive
      // takes, which depends on where it happened to be placed, is not time played.
      startChase() {
        this.finishCountdown();
        // Rolling start: on the gas and at the countdown speed cap at GO = launch boost.
        const up = app.keys.up || app.touch.up || app.autoGas;
        const cap = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 0.38;
        if (up && app.speed >= cap * 0.8) {
          app.boostTimer = Math.max(app.boostTimer || 0, 0.9);
          app.speed = Math.max(app.speed, 18);
          FXPool.addFloatingText(app.lang === 'en' ? '🚀 PERFECT START!' : '🚀 퍼펙트 스타트!', '#fde047');
        }
        TourScope.later(() => { if (app.mode === 'driving' && (app.phase === 'chase' || app.phase === 'hunt')) SoundStudio.playMaleCommentary('launch', true); }, 1300, 'run');
        const b = this.boss;
        if (this.active && this._roams() && b && b.mesh && world.boss === b && this._monsterDist() > this.HUNT_GAP) {
          this.phase = app.phase = 'hunt';
          this.t = 0; this._air = false; this._huntYaw = b.yaw;
          return;
        }
        this.engage();
      },

      // The chase itself: the clock starts, and the monster is on its own from here.
      engage() {
        const hunted = this.phase === 'hunt', b = this.boss;
        this.phase = app.phase = 'chase';
        this.active = false;
        RunClock.start();
        app.lastUrgentSec = -1;
        PaceBook.start();
        ChaseCallouts.reset();
        if (this._roams() && b && b.mesh && world.boss === b) {
          // It runs from where it stands, away from the player, turning with its own weight.
          const e = world.edges[b.edgeIdx];
          if (e) {
            b.dir = (e.dx * (b.x - app.px) + e.dz * (b.z - app.pz)) >= 0 ? 1 : -1;
            // it starts from the very spot the rampage left it on, off the middle of the road or not
            const lim = (e.halfW || 6) * 0.84;
            b.laneOffset = Math.max(-lim, Math.min(lim, (b.x - e.ax - e.dx * b.t) * e.nx + (b.z - e.az - e.dz * b.t) * e.nz));
            b.targetLaneOffset = b.laneOffset; b.latV = 0;
          }
          b._physYaw = b.yaw; b._yawV = 0; b.curSpd = 0;
          // Facing the wrong way for that, it spins round on the spot as it does in a chase (its handbrake
          // turn), instead of creeping off backwards while its body comes round.
          const away = Math.atan2(e ? e.dx * b.dir : 0, e ? e.dz * b.dir : 1);
          if (e && Math.cos(away - b.yaw) < 0) { b.aiState = 'UTURN'; b.uturnTimer = 0.62; b.uturnStartYaw = b.yaw; b.uturnCooldown = Math.max(b.uturnCooldown || 0, 3); }
          BossNav.goalT = 0;   // plan the escape from here
          if (hunted) {
            SoundStudio.playBossNitroSurge();
            FXPool.addFloatingText(app.lang === 'en' ? '💨 It runs!' : '💨 몬스터가 달아난다!', '#fca5a5');
          }
        }
      },

      // The chase and all bonus stages use the same countdown overlay and
      // the same run-owned dismissal; GO may still be showing when a run ends.
      showCountdown() {
        const el = document.getElementById('countdownOverlay');
        if (!el) return;
        el.classList.remove('hidden');
        TourScope.runEffect(el, () => el.classList.add('hidden'));
      },
      finishCountdown() {
        const el = document.getElementById('countdownOverlay');
        if (el) TourScope.runEffect(el, () => el.classList.add('hidden'), 650);
      },

      // One countdown beat: digit, voice, a deepening heartbeat boom, a red pulse and a small shake.
      // step 0..2 are 3-2-1, step 3 is GO.
      countBeat(step) {
        const go = step >= 3, n = 3 - step;
        this._countDigit(go ? 'GO!' : String(n), go ? 'cd-go' : 'cd-' + n);
        HQVoice.say(go ? 'countgo' : 'count' + n, { prio: 2, cd: 0, maxDelay: 300 });
        const ov = document.getElementById('countdownOverlay');
        if (ov) { ov.classList.remove('cd-beat', 'cd-gofx'); void ov.offsetWidth; ov.classList.add(go ? 'cd-gofx' : 'cd-beat'); }
        if (typeof SfxBank !== 'undefined') SfxBank.play(go ? 'lowboom_1' : 'lowboom_0', { gain: go ? 0.55 : 0.42 + step * 0.06, rate: go ? 1.25 : 0.72 + step * 0.14 });
        if (go) SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        else SoundStudio.playUiTick && SoundStudio.playUiTick();
        if (typeof FeelFX !== 'undefined') FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + (go ? 0.32 : 0.1 + step * 0.05));
        if (navigator.vibrate) { try { navigator.vibrate(go ? 70 : 25); } catch (e) {} }
      },

      _countDigit(txt, cls) {
        const d = document.getElementById('countdownDigit');
        if (!d) return;
        d.textContent = txt;
        d.className = 'countdown-digit ' + (cls || '');
        void d.offsetWidth;
        d.classList.add('countdown-pop');
      },

      update(rawDt) {
        if (app.paused) return;
        if (this.phase === 'cruise') {
          if (app.mode !== 'driving') return;
          this.t += rawDt;
          if (this.t > 1.0 && !this.voiceT.arrive) { this.voiceT.arrive = 1; HQVoice.say('arrive_' + app.activeCity.id, { prio: 1, cd: 0, maxDelay: 2500 }); }
          if (app.cityDrive) { if (this.t > 2.5) this._driveSpots(); return; }
          const coach = CoachTutorial.holdsCruise();
          // The monster is already out there. Touch it and the fight starts at once; come close and the
          // alarm goes off early. The lesson holds both: it only bounces the car back.
          this._monsterIdle(rawDt, false);
          if (this._bumpMonster()) { if (!coach) { this._woke(); this.startRampage(); return; } }
          else if (!coach && this.placed && this._monsterDist() < this.WAKE) { this.beginWarning(); return; }
          if (this.t > 7.0 && !this.voiceT.cruise && !coach) { this.voiceT.cruise = 1; HQVoice.say('cruise', { prio: 0, cd: 0 }); }
          const bar = document.getElementById('cruiseProgress');
          const done = coach ? CoachTutorial.progress() : this.t / this.cruiseDur;
          if (bar) bar.style.width = `${Math.min(100, done * 100).toFixed(1)}%`;
          // The lesson holds the free ride; afterwards the monster comes a few seconds later.
          if (coach) this.t = Math.min(this.t, this.cruiseDur - 3);
          else if (this.t >= this.cruiseDur) this.beginWarning();
        } else if (this.phase === 'warning') {
          this.t += rawDt;
          // The player keeps driving; the monster stays where it is until the cutscene cuts in.
          this._monsterIdle(rawDt, false);
          if (this._bumpMonster()) { this._woke(); this.startRampage(); return; }
          if (this.t >= 2.2) this.startRampage();
        } else if (this.phase === 'countdown') {
          if (app.mode !== 'driving') return;
          // Rolling start: keep moving, but hold back until GO.
          const cap = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 0.38;
          if (app.speed > cap) app.speed += (cap - app.speed) * followK(3, rawDt);
          this._monsterIdle(rawDt, false);
          this._bumpMonster();          // it waits for GO: the car cannot push through it
          if (this.briefHold) return;   // the mission card is up
          this.t += rawDt;
          const step = Math.floor(this.t / 0.72);
          if (step !== this.countStep) {
            this.countStep = step;
            if (step <= 3) this.countBeat(step);
            if (step === 3) this.startChase();
          }
        } else if (this.phase === 'hunt') {
          if (app.mode !== 'driving') return;
          this.t += rawDt;
          this._monsterIdle(rawDt, true);
          // It has seen the player (or waited long enough): it lands, and runs.
          if (!this._air && (this._monsterDist() < this.HUNT_GAP || this.t >= this.HUNT_MAX)) this.engage();
        }
      },

      // True while the timer and the monster are on hold.
      holdsClock() { return app.phase === 'cruise' || app.phase === 'warning' || app.phase === 'countdown' || app.phase === 'hunt' || app.phase === 'intro' || app.phase === 'training' || app.phase === 'trainchase' || app.phase === 'bonusintro' || app.phase === 'pick'; },
      holdsBoss() { return app.phase === 'countdown' || app.phase === 'hunt' || app.phase === 'training'; },
      // True while the monster stands waiting for the chase: it cannot be rammed yet.
      monsterWaits() { return app.phase === 'countdown' || app.phase === 'hunt'; },
      holdsThrottle() { return false; },

      abort() {
        SfxBank.cancel(this);
        this.endDrive();
        this._storyDone = false;
        // Leaving a stage mid-flow (exit / retry): restore the monster reference.
        if (!world.boss && this.boss) world.boss = this.boss;
        this.active = false;
        this.briefHold = false;
        this.phase = app.phase = 'chase';
        document.body.classList.remove('phase-cruise');
        ['cruiseBanner', 'warningOverlay', 'countdownOverlay'].forEach((id) => {
          const el = document.getElementById(id); if (el) { TourScope.releaseRunEffect(el); el.classList.add('hidden'); }
        });
        TensionFX.reset();
      },

      // QA helper: jump straight into the chase.
      skipToChase() {
        if (this.phase === 'cruise' || this.phase === 'warning') {
          world.boss = this.boss;
          if (world.boss && world.boss.mesh) world.boss.mesh.visible = true;
          document.body.classList.remove('phase-cruise');
          this.abort();
          enterBossIntroCutscene();
        }
        if (app.mode === 'bossIntro') finishBossIntroAndStartChase();
        if (this.phase === 'countdown') this.startChase();
        if (this.phase === 'hunt') this.engage();
        app.phase = 'chase';
      }
    };

    // ------------------------------------------------------------------------
    // Live chase callouts from HQ: clock milestones, distance swings, damage.
    const ChaseCallouts = {
      said: {}, lastDist: 0, distT: 0, prevHearts: 0, hurryT: 0,
      reset() {
        this.said = {}; this.lastDist = 0; this.distT = 0; this.hurryT = 0;
        this.prevHearts = app.hearts;
      },
      update(rawDt) {
        if (app.mode !== 'driving' || app.phase !== 'chase' || app.paused) return;
        const tl = app.timeLeft;
        const mark = (k, cond, opts) => { if (cond && !this.said[k]) { if (HQVoice.say(k, opts)) this.said[k] = 1; } };
        // Time milestones re-arm when a bonus pushes the clock back up.
        [['t30', 30], ['t15', 15], ['t10', 10], ['t5', 5]].forEach(([k, s]) => {
          if (tl > s + 1.5) this.said[k] = 0;
          mark(k, tl <= s && tl > s - 1.2, { prio: 2, cd: 0, maxDelay: 500 });
        });
        const b = world.boss;
        if (!b || b.defeated) return;
        const d = Math.hypot(b.x - app.px, b.z - app.pz);
        this.distT += rawDt;
        if (this.distT > 1.0) {
          const closing = this.lastDist - d;
          if (d < 20 && this.lastDist > 26) HQVoice.say('close', { prio: 1, cd: 9000 });
          else if (d > 95 && closing < -6) HQVoice.say('losing', { prio: 1, cd: 11000 });
          this.lastDist = d; this.distT = 0;
        }
        this.hurryT += rawDt;
        if (tl < 24 && tl > 6 && this.hurryT > 6 && d > 45) {
          if (HQVoice.say('hurry', { prio: 0, cd: 9000 })) this.hurryT = 0;
        }
        if (app.hearts < this.prevHearts) {
          if (app.hearts <= 1 && app.maxHearts > 1 && !this.said.last) { this.said.last = 1; HQVoice.say('last_heart', { prio: 2, cd: 0 }); }
          else HQVoice.say('hurt', { prio: 0, cd: 7000 });
        }
        this.prevHearts = app.hearts;
      }
    };

    // ------------------------------------------------------------------------
    const ResultBrief = {
      // What to try next time, picked from this run's own numbers (first match wins).
      tip(kind, hpPct) {
        const en = app.lang === 'en', t = app.telemetry || {}, c = app.activeCity;
        if (!c || c.isBonus || c.isTutorial) return '';
        const touch = (typeof CoachTutorial !== 'undefined' && CoachTutorial.isTouch && CoachTutorial.isTouch());
        const streak = (typeof RetryCushion !== 'undefined') ? (RetryCushion.streak[c.id] || 0) : 0;
        if (streak >= 3 && !c.isFinal && GameMode.state.id !== 'easy') return en ? 'Stuck here? Practise on the training ground, or switch to Easy in the options on the globe.' : '여기서 막혔다면 기술 트레이닝에서 연습하거나, 지구본 화면의 옵션에서 난이도를 쉬움으로 바꿀 수 있어요.';
        if (!(t.boostsUsed > 0)) return touch ? (en ? 'You never dashed. When the gauge fills, tap 🔴 twice and hold.' : '대시를 한 번도 안 썼어요. 게이지가 차면 🔴을 두 번 누르고 꾹 눌러 보세요.') : (en ? 'You never dashed. When the gauge fills, press SPACE twice and hold.' : '대시를 한 번도 안 썼어요. 게이지가 차면 SPACE를 두 번 누르고 꾹 눌러 보세요.');
        if (c.isFinal) {
          // The final battle is fought on ice against attacks with a tell: its own advice.
          if (kind === 'wreck') return en ? 'Its attacks show first as a red line or circle. Move off the mark, or roll through it.' : '공격은 빨간 선이나 원으로 먼저 보여요. 표시 밖으로 비키거나 굴러서 피해 보세요.';
          if (hpPct <= 12) return en ? 'Almost there! Keep a full gauge for the moment it stops to catch its breath.' : '거의 다 잡았어요! 게이지를 가득 모아 두었다가 숨을 고를 때 MAX 대시로 들이받아 보세요.';
          if ((t.cleanHits || 0) <= 3) return en ? 'It slows right after a charge misses. Ram it in that opening.' : '돌진이 빗나간 직후에는 잠시 느려져요. 그 빈틈을 노려 들이받아 보세요.';
          if ((t.avgSpeedRatio || 1) < 0.6) return en ? 'The ice slides. Turn a little early and keep your speed.' : '빙판에서는 미끄러져요. 조금 일찍 방향을 틀어 속도를 지켜 보세요.';
          return en ? 'Short on time? Save the dash for the openings after its attacks.' : '시간이 모자랐다면 대시를 아껴 두었다가 공격 직후의 빈틈에 써 보세요.';
        }
        if (kind === 'wreck') {
          if ((t.trafficHits || 0) > (t.monsterHits || 0)) {
            if (typeof Parts !== 'undefined' && Parts.open() && Parts.lv('body') < 1) return en ? 'Traffic did most of the damage. Armor plating from the garage takes the edge off.' : '차량에 부딪혀 잃은 하트가 많았어요. 정비소의 강화 장갑이 도움이 돼요.';
            if (app.mountId !== 'hippo') return en ? 'Traffic did most of the damage. The hippo has the most hearts and shrugs cars off.' : '차량에 부딪혀 잃은 하트가 많았어요. 하트가 가장 많은 하마를 타 보세요.';
            return en ? 'Traffic did most of the damage. Stay in the gaps and let the dash carry you past.' : '차량에 부딪혀 잃은 하트가 많았어요. 차 사이 빈 곳으로 달리고 대시로 빠져나가 보세요.';
          }
          return touch ? (en ? 'The monster\'s attacks got you. Tap ◀◀ or ▶▶ twice to roll out of the way.' : '몬스터 공격에 당했어요. ◀◀ 또는 ▶▶을 두 번 눌러 굴러서 피해 보세요.') : (en ? 'The monster\'s attacks got you. Tap ← or → twice to roll out of the way.' : '몬스터 공격에 당했어요. ← 또는 →를 두 번 눌러 굴러서 피해 보세요.');
        }
        if (hpPct <= 12) return en ? 'Almost there! Save a full gauge for the end and finish it with a MAX dash.' : '거의 다 잡았어요! 마지막에는 게이지를 가득 모아 MAX 대시로 들이받아 보세요.';
        if ((t.cleanHits || 0) <= 2) return en ? 'Too few hits landed. Aim for its side as it slows to turn.' : '들이받은 횟수가 적었어요. 몬스터가 방향을 바꾸며 느려질 때 옆구리를 노려 보세요.';
        if ((t.avgSpeedRatio || 1) < 0.6) return en ? 'You lost a lot of speed. Stay on the road and off the grass to keep up.' : '속도를 많이 잃었어요. 풀밭보다 도로 위로 달려야 따라잡을 수 있어요.';
        return en ? 'Take a run-up, or hit it in the side.' : '멀리서 달려와 들이받거나 옆구리를 노려 보세요.';
      },
      // Fill the debrief block and say the verdict. kind: 'win' | 'time' | 'wreck'
      show(kind) {
        const en = app.lang === 'en';
        const b = world.boss;
        const hpPct = b && b.maxHp > 0 ? Math.max(0, Math.round(b.hp / b.maxHp * 100)) : 0;
        const tl = Math.max(0, app.timeLeft);
        const hearts = Math.max(0, app.hearts);
        let key, verdict, tone;
        if (kind === 'win') {
          const hFrac = hearts / Math.max(1, app.maxHearts);
          if (tl <= 6) { key = 'win_clutch'; verdict = en ? `CLUTCH! Only ${tl.toFixed(1)}s left` : `아슬아슬! 단 ${tl.toFixed(1)}초 남기고 성공`; tone = 'clutch'; }
          else if (hFrac <= 0.3) { key = 'win_hurt'; verdict = en ? 'Barely holding together, but you won' : '부서지기 직전에 거둔 승리'; tone = 'clutch'; }
          else if (hFrac >= 0.99 && tl >= app.stageMaxSec * 0.45) { key = 'win_perfect'; verdict = en ? 'FLAWLESS chase' : '완벽한 추격'; tone = 'perfect'; }
          else { key = 'win_solid'; verdict = en ? 'Clean takedown' : '깔끔한 제압'; tone = 'solid'; }
        } else if (kind === 'wreck') {
          key = 'lose_wreck'; verdict = (typeof PlayerCondition !== 'undefined' && PlayerCondition.isAnimal()) ? (en ? `Worn out · monster had ${hpPct}% left` : `탈진 · 몬스터 체력 ${hpPct}% 남음`) : (en ? `Wrecked · monster had ${hpPct}% left` : `대파 · 몬스터 체력 ${hpPct}% 남음`); tone = 'bad';
        } else if (hpPct <= 20) {
          key = 'lose_near'; verdict = en ? `SO CLOSE! Only ${hpPct}% monster HP left` : `아까워요! 몬스터 체력 ${hpPct}%만 남았어요`; tone = 'near';
        } else if (hpPct <= 55) {
          key = 'lose_mid'; verdict = en ? `Out of time · monster at ${hpPct}%` : `시간 부족 · 몬스터 체력 ${hpPct}% 남음`; tone = 'bad';
        } else {
          key = 'lose_far'; verdict = en ? `Not even close · monster at ${hpPct}%` : `많이 부족했어요 · 몬스터 체력 ${hpPct}% 남음`; tone = 'bad';
        }
        const box = document.getElementById('resDebrief');
        if (box) {
          box.classList.remove('hidden');
          box.dataset.tone = tone;
          const v = box.querySelector('[data-db-verdict]'); if (v) v.textContent = verdict;
          const tEl = box.querySelector('[data-db-time]'); if (tEl) tEl.textContent = `${tl.toFixed(1)}s`;
          const hEl = box.querySelector('[data-db-hearts]');
          if (hEl) {
            const full = Math.floor(hearts), part = hearts - full;
            let s = '';
            for (let i = 0; i < app.maxHearts; i++) s += i < full ? '❤️' : (i === full && part > 0 ? '💔' : '🖤');
            hEl.textContent = s;
          }
          const bar = box.querySelector('[data-db-bossbar]'); if (bar) bar.style.width = `${hpPct}%`;
          const bt = box.querySelector('[data-db-boss]'); if (bt) bt.textContent = `${hpPct}%`;
          const tLbl = box.querySelector('[data-db-time-label]'); if (tLbl) tLbl.textContent = en ? 'TIME LEFT' : '남은 시간';
          const hLbl = box.querySelector('[data-db-hearts-label]'); if (hLbl) hLbl.textContent = en ? 'HEARTS' : '하트';
          const bLbl = box.querySelector('[data-db-boss-label]'); if (bLbl) bLbl.textContent = en ? 'MONSTER HP' : '몬스터 체력';
          // After a loss: one piece of advice drawn from how this run actually went.
          let tipEl = box.querySelector('[data-db-tip]');
          if (!tipEl) { tipEl = document.createElement('div'); tipEl.setAttribute('data-db-tip', ''); tipEl.className = 'db-tip'; box.appendChild(tipEl); }
          const tip = kind === 'win' ? '' : this.tip(kind, hpPct);
          tipEl.textContent = tip ? '💡 ' + tip : '';
          tipEl.classList.toggle('hidden', !tip);
        }
        const poster = document.getElementById('resultPosterBox');
        if (poster) poster.classList.add('has-debrief');
        fitResultPoster();
        TourScope.later(() => HQVoice.say(key, { prio: 2, cd: 0, maxDelay: 3000 }), 450, 'run');
        return { key, verdict, tone, hpPct };
      }
    };

    // ------------------------------------------------------------------------
    // After a win the debrief card stays up for a few seconds, then the plane
    // flight to the next city starts on its own (tap ▶ to go now).
    const AutoAdvance = {
      target: null, left: 0, total: 0,
      start(nextCity, sec) {
        this.target = nextCity; this.left = this.total = sec; this._last = 0;
        const dup = document.getElementById('resNextRandomBanner'); if (dup) dup.classList.add('hidden');
        const ring = document.getElementById('resAutoNext');
        if (ring) {
          ring.classList.remove('hidden');
          ring.querySelector('[data-auto-label]').textContent = app.lang === 'en'
            ? `Next: ${nextCity.flag} ${getCityDisplayName(nextCity)}`
            : `다음 도시: ${nextCity.flag} ${getCityDisplayName(nextCity)}`;
        }
      },
      cancel() {
        this.target = null;
        const ring = document.getElementById('resAutoNext');
        if (ring) ring.classList.add('hidden');
      },
      go() {
        const target = this.target;
        this.cancel();
        if (!target) return;
        if (staleRun()) { abandonStaleRun(); return; }
        if (!refreshStoredTourProgress()) return;
        // Progress can have changed while the result card's timer ran.
        const c = app.lastRunWon ? nextStopAfterWin() : (pendingSpecialCity() || ensureLockedRandomRegion());
        // Like start(): never fly from a city to itself; NEXT on the card still works.
        if (!c || c === app.activeCity) return;
        document.getElementById('stageFinishModal').classList.add('hidden');
        StageTransit.begin(app.activeCity, c);
      },
      update() {
        if (!this.target || app.mode !== 'stageClear') { this._last = 0; return; }
        const now = performance.now();
        if (this._last) this.left -= Math.min(0.25, (now - this._last) / 1000);
        this._last = now;
        const bar = document.getElementById('resAutoNextBar');
        if (bar) bar.style.width = `${Math.max(0, this.left / this.total * 100).toFixed(1)}%`;
        if (this.left <= 0) this.go();
      }
    };

    // ------------------------------------------------------------------------
    // Title sequence shown before the globe lobby:
    //   1. HERSOFT ident on black (no sound: the browser has no audio permission yet)
    //   2. Title card over a slowly orbiting globe, "TAP TO START" (this tap unlocks audio)
    //   3. Logo blasts away, the camera swoops in and the lobby fades up.
    const TitleIntro = {
      active: false, stage: 0, t: 0, swoop: 0, done: false,

      begin() {
        const el = document.getElementById('titleIntro');
        if (!el) { this.done = true; return; }
        if (new URLSearchParams(location.search).has('notitle') || window.__qaSkipTitle) { el.classList.add('hidden'); this.done = true; return; }
        // Stage 0: sound gate (one tap unlocks audio), 1: HERSOFT ident with its chime,
        // 2: GLOBE RUN title card with its hit, 3: swoop into the lobby.
        this.active = true; this.stage = 0; this.t = 0;
        el.classList.remove('hidden');
        el.classList.add('ti-gate');
        document.getElementById('globeLobbyUI').classList.add('lobby-veiled');
        const go = Gate.onInput((e) => {
          if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
          if (this.stage === 0) { this._startIdent(); return; }
          if (this.stage === 1 && performance.now() - this._t1 > 900) { this._toTitle(); return; }
          if (this.stage === 2 && performance.now() - this._t2 > 350) this.start();
        });
        el.addEventListener('pointerdown', go);
        window.addEventListener('keydown', go);
        this._go = go;
        const yr = new Date().getFullYear();
        const cr = el.querySelector('[data-ti-copy]'); if (cr) cr.textContent = `© ${yr} HERSOFT · Map data © OpenStreetMap contributors`;
      },

      _startIdent() {
        this.stage = 1; this._t1 = performance.now();
        SoundStudio.unlock();
        const el = document.getElementById('titleIntro');
        el.classList.remove('ti-gate');
        TourScope.later(() => this._identChime(), 120, 'page');
        TourScope.later(() => { if (this.stage === 1) this._toTitle(); }, 2700, 'page');
      },

      _toTitle() {
        this.stage = 2; this.t = 0; this._t2 = performance.now();
        const el = document.getElementById('titleIntro');
        el.classList.add('ti-title');
        this._titleHit();
        // While the title waits for a tap, get the next step ready so the swoop into the globe stays smooth.
        try { HQVoice.prefetch(['title']); } catch (e) {}
        try { const sc = RenderFX.liveScene(); renderer.compile(sc, camera); } catch (e) {}
      },

      // Long, soft-decaying impulse for the ident's lingering tail.
      _longVerb(ctx) {
        if (this._verb) return this._verb;
        const len = Math.floor(ctx.sampleRate * 3.4), buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
        }
        const cv = ctx.createConvolver(); cv.buffer = buf;
        const wet = ctx.createGain(); wet.gain.value = 0.55;
        cv.connect(wet).connect(SoundStudio.sfxGain);
        this._verb = cv;
        return cv;
      },

      // HERSOFT ident: a quick rising bell arpeggio that blooms into a shimmering chord and
      // rings out (about 3 s with the reverb tail).
      _identChime() {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const ctx = ss.ctx, t0 = ctx.currentTime + 0.02, verb = this._longVerb(ctx);
        if (ss.duckMusic) ss.duckMusic(0.25, 3.2);
        const out = ctx.createGain(); out.gain.value = 0.9;
        out.connect(ss.sfxGain); out.connect(verb);
        const bell = (f, at, dur, amp) => {
          const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
          car.type = 'sine'; mod.type = 'sine';
          car.frequency.value = f; mod.frequency.value = f * 3.5;
          mg.gain.setValueAtTime(f * 1.6, at); mg.gain.exponentialRampToValueAtTime(f * 0.05, at + dur * 0.6);
          mod.connect(mg).connect(car.frequency);
          g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(amp, at + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
          car.connect(g).connect(out);
          car.start(at); mod.start(at); car.stop(at + dur + 0.05); mod.stop(at + dur + 0.05);
        };
        [659.25, 830.61, 987.77, 1318.51, 1661.22].forEach((f, i) => bell(f, t0 + i * 0.075, 1.6, 0.11 - i * 0.008));
        // Chord bloom (E major add9) with a slow filter opening.
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
        lp.frequency.setValueAtTime(500, t0 + 0.35); lp.frequency.exponentialRampToValueAtTime(3800, t0 + 1.2); lp.frequency.exponentialRampToValueAtTime(1200, t0 + 2.8);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.0001, t0 + 0.32); pg.gain.linearRampToValueAtTime(0.07, t0 + 0.6);
        pg.gain.setValueAtTime(0.07, t0 + 1.5); pg.gain.exponentialRampToValueAtTime(0.0005, t0 + 3.0);
        lp.connect(pg).connect(out);
        [329.63, 493.88, 659.25, 739.99, 830.61].forEach((f) => {
          [-6, 6].forEach((cents) => {
            const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
            o.connect(lp); o.start(t0 + 0.3); o.stop(t0 + 3.05);
          });
        });
        bell(1975.53, t0 + 0.42, 2.2, 0.06);
        bell(2637.02, t0 + 0.5, 2.0, 0.035);
        // Airy sparkle on top.
        const n = ctx.createBufferSource(); n.buffer = ss.noiseBuf || ss.whiteBuf;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
        const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t0 + 0.3); ng.gain.linearRampToValueAtTime(0.03, t0 + 0.55); ng.gain.exponentialRampToValueAtTime(0.0003, t0 + 2.2);
        if (n.buffer) { n.connect(hp).connect(ng).connect(out); n.start(t0 + 0.3); n.stop(t0 + 2.3); }
      },

      // GLOBE RUN title: a rising whoosh that lands on a deep impact, a bright synth stab and a ring.
      _titleHit() {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const ctx = ss.ctx, t0 = ctx.currentTime + 0.02, hit = t0 + 0.36, verb = this._longVerb(ctx);
        const out = ctx.createGain(); out.gain.value = 0.9;
        out.connect(ss.sfxGain); out.connect(verb);
        const nb = ss.noiseBuf || ss.whiteBuf;
        if (nb) {
          const n = ctx.createBufferSource(); n.buffer = nb;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
          bp.frequency.setValueAtTime(350, t0); bp.frequency.exponentialRampToValueAtTime(5200, hit);
          const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.22, hit - 0.02); g.gain.exponentialRampToValueAtTime(0.0005, hit + 0.35);
          n.connect(bp).connect(g).connect(out); n.start(t0); n.stop(hit + 0.4);
        }
        const boom = ctx.createOscillator(), bg = ctx.createGain();
        boom.type = 'sine'; boom.frequency.setValueAtTime(120, hit); boom.frequency.exponentialRampToValueAtTime(38, hit + 0.8);
        bg.gain.setValueAtTime(0.0001, hit); bg.gain.linearRampToValueAtTime(0.55, hit + 0.01); bg.gain.exponentialRampToValueAtTime(0.0005, hit + 1.1);
        boom.connect(bg).connect(ss.sfxGain); boom.start(hit); boom.stop(hit + 1.15);
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.45, rate: 0.9, delay: 0.36 });
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
        lp.frequency.setValueAtTime(5200, hit); lp.frequency.exponentialRampToValueAtTime(700, hit + 0.7);
        const sg = ctx.createGain(); sg.gain.setValueAtTime(0.0001, hit); sg.gain.linearRampToValueAtTime(0.09, hit + 0.01); sg.gain.exponentialRampToValueAtTime(0.0005, hit + 1.2);
        lp.connect(sg).connect(out);
        [220, 277.18, 329.63, 440, 554.37].forEach((f) => {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 14;
          o.connect(lp); o.start(hit); o.stop(hit + 1.25);
        });
        const ring = ctx.createOscillator(), rg = ctx.createGain();
        ring.type = 'triangle'; ring.frequency.value = 1760;
        rg.gain.setValueAtTime(0.0001, hit + 0.05); rg.gain.linearRampToValueAtTime(0.05, hit + 0.07); rg.gain.exponentialRampToValueAtTime(0.0004, hit + 1.6);
        ring.connect(rg).connect(out); ring.start(hit + 0.05); ring.stop(hit + 1.65);
      },

      start() {
        if (this.stage !== 2) return;
        this.stage = 3; this.t = 0; this.swoop = 0;
        SoundStudio.unlock();
        SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.5, rate: 0.8 });
        TourScope.later(() => HQVoice.say('title', { prio: 2, cd: 0, maxDelay: 2500 }), 250, 'page');
        const el = document.getElementById('titleIntro');
        el.classList.add('ti-out');
        window.removeEventListener('keydown', this._go);
        TourScope.later(() => { el.classList.add('hidden'); }, 750, 'page');
        // The lobby panels fade in once the camera has landed, not in the middle of the swoop.
        TourScope.later(() => {
          document.getElementById('globeLobbyUI').classList.remove('lobby-veiled');
          document.getElementById('globeLobbyUI').classList.add('lobby-reveal');
        }, 1450, 'page');
        TourScope.later(() => { this.active = false; this.done = true; }, 1700, 'page');
      },

      update(rawDt) {
        if (!this.active) return;
        this.t += rawDt;
      },

      // Overrides the globe camera while the title is up.
      camera(rawDt) {
        if (!this.active) return;
        if (this.stage === 3) {
          // A slow frame slows the swoop a little instead of making the camera jump.
          this.swoop = Math.min(1, this.swoop + Math.min(rawDt, 1 / 30) / 1.6);
          const e = 1 - Math.pow(1 - this.swoop, 3);
          camera.position.set(-18 * (1 - e), 2 + 14 * (1 - e), 58 + 48 * (1 - e));
          camera.lookAt(5 * e, 0, 0);
          camera.fov = 45 - 8 * (1 - e);
        } else {
          const a = performance.now() * 0.00006;
          camera.position.set(-18 + Math.sin(a) * 4, 16, 106);
          camera.lookAt(0, 3, 0);
          camera.fov = 37;
        }
        camera.updateProjectionMatrix();
      }
    };

    // ------------------------------------------------------------------------
    // Training run on the training ground (TUTORIAL_CITY): five short drills,
    // each completed by actually doing it. No clock, no damage.
    // Pick a mount in the city before every stage: the chosen mount stands on the start road
    // under a slow orbit camera. Each city favours one mount (+1 heart, +40 BP at the start).
    const CITY_MOUNT_AFFINITY = {
      'seoul-gwanghwamun': ['car', '곧게 뻗은 세종대로', 'Wide, straight Sejong-daero'],
      'busan-haeundae': ['hippo', '해변과 바다', 'Beach and open sea'],
      'tokyo-minato': ['bike', '촘촘한 좁은 골목', 'Tight narrow streets'],
      'shanghai-bund': ['car', '강변 대로 와이탄', 'Riverside Bund boulevard'],
      'paris-eiffel': ['bike', '파리 골목과 다리', 'Paris lanes and bridges'],
      'london-westminster': ['bike', '골목과 다리의 도시', 'A city of lanes and bridges'],
      'nyc-manhattan': ['car', '바둑판 애비뉴', 'Grid avenues'],
      'rome-colosseum': ['dino', '콜로세움의 야수', 'Beast of the Colosseum'],
      'san-francisco-gg': ['dino', '언덕과 큰 점프', 'Hills and big jumps'],
      'singapore-marina': ['hippo', '마리나 베이 물길', 'Marina Bay waterways'],
      'dubai-downtown': ['car', '초고속 하이웨이', 'High-speed highways'],
      'cairo-giza': ['dino', '사막과 피라미드', 'Desert and pyramids'],
      'cape-town': ['hippo', '항구와 대서양', 'Harbour and the Atlantic'],
      'rio-copacabana': ['bike', '해변 산책로', 'Beachfront promenade'],
      'sydney-harbour': ['hippo', '시드니 하버', 'Sydney Harbour']
    };
    const MOUNT_NAMES_EN = { car: 'Sports Roadster', bike: 'Road Bike', hippo: 'Amphibious Hippo', dino: 'Velociraptor' };

    const MountPick = {
      active: false, idx: 0, ids: ['car', 'bike', 'hippo', 'dino'], orbit: 0, onDone: null, ring: null,

      affinity() { return CITY_MOUNT_AFFINITY[app.activeCity && app.activeCity.id] || null; },

      open(onDone) {
        this.onDone = onDone;
        this.active = true;
        this.idx = Math.max(0, this.ids.indexOf(app.mountId));
        this.orbit = app.heading + Math.PI * 0.85;
        StageFlow.holdBoss();
        StageFlow._showCityWorld();
        app.mode = 'mountPick'; app.phase = 'pick'; app.speed = 0;
        document.getElementById('drivingHud').classList.add('hidden');
        if (!this.ring) {
          this.ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.75, depthWrite: false }));
        }
        cityWorldGroup.add(this.ring);
        this.ring.position.set(app.px, 0.06, app.pz);
        this._buildRow();
        this._sync(true);
        document.getElementById('mountPick').classList.remove('hidden');
        TourScope.later(() => { if (this.active) HQVoice.say('arrive_' + app.activeCity.id, { prio: 1, cd: 0, maxDelay: 2500 }); }, 700, 'run');
      },

      _buildRow() {
        const row = document.querySelector('#mountPick [data-mp-row]');
        const aff = this.affinity();
        row.innerHTML = this.ids.map((id, i) => `<button type="button" class="mp-chip${aff && aff[0] === id ? ' rec' : ''}" data-i="${i}">${MOUNTS[id].emoji}</button>`).join('') +
          `<button type="button" class="mp-go" id="mpGo">${app.lang === 'en' ? 'GO ▶' : '출격 ▶'}</button>`;
        row.querySelectorAll('.mp-chip').forEach((b) => b.addEventListener('click', Gate.onInput(() => { this.idx = +b.dataset.i; this._sync(); })));
        row.querySelector('#mpGo').addEventListener('click', Gate.onInput(() => this.confirm()));
      },

      step(d) { if (!this.active) return; this.idx = (this.idx + d + this.ids.length) % this.ids.length; this._sync(); },

      _sync(silent) {
        const id = this.ids[this.idx], m = MOUNTS[id], en = app.lang === 'en';
        pickMount(id, !silent);
        const aff = this.affinity(), match = aff && aff[0] === id;
        const city = app.activeCity;
        const root = document.getElementById('mountPick');
        root.querySelector('[data-mp-city]').textContent = `${city.flag || '🌏'} ${getCityDisplayName(city)} · ${en ? 'CHOOSE YOUR RIDE' : '탈것 선택'}`;
        root.querySelector('[data-mp-aff]').textContent = aff ? (en ? `★ City match: ${MOUNTS[aff[0]].emoji} ${MOUNT_NAMES_EN[aff[0]]} (${aff[2]})` : `★ 도시 궁합: ${MOUNTS[aff[0]].emoji} ${MOUNTS[aff[0]].name} (${aff[1]})으로 시작`) : '';
        // What this city throws at you, as a hint for the pick.
        const ev = (typeof Passport !== 'undefined') ? Passport.cityEvent(city) : null;
        const evEl = root.querySelector('[data-mp-ev]');
        const ex = (typeof Passport !== 'undefined') ? Passport.EXTRA[city.id] : null;
        if (evEl) evEl.textContent = [ev ? `${en ? ev.en : ev.ko} ${en ? ev.subEn : ev.subKo}` : '', ex ? `${en ? ex.en : ex.ko}: ${en ? 'the hippo swims across the bay' : '하마는 부표 길로 만을 건너요'}` : ''].filter(Boolean).join(' · ');
        root.querySelector('[data-mp-name]').textContent = `${m.emoji} ${en ? MOUNT_NAMES_EN[id] : m.name}`;
        const badge = root.querySelector('[data-mp-badge]');
        badge.classList.add('hidden');  // no city-match marks on this screen
        badge.textContent = en ? '★ CITY MATCH' : '★ 도시 궁합';
        const pct = (v, lo, hi) => Math.round(18 + 82 * Math.max(0, Math.min(1, (v - lo) / (hi - lo))));
        const perks = SpecialStages.perks();
        const hearts = m.maxHearts + (match ? 1 : 0) + (perks.hearts || 0);
        const rows = [
          [en ? 'SPEED' : '속도', pct(m.maxKmh, 145, 196), `${m.maxKmh} km/h`],
          [en ? 'HEARTS' : '체력', pct(hearts, 2.5, 6), '❤️'.repeat(hearts)],
          [en ? 'HANDLING' : '핸들링', pct(m.turnRate, 2.7, 3.6), ''],
          [en ? 'JUMP' : '점프', pct(m.jumpVel, 9.5, 15), m.maxAirJumps ? (en ? 'double' : '2단') : ''],
          [en ? 'POWER' : '파워', pct(m.massFactor, 0.95, 1.5), ''],
          [en ? 'WATER' : '물', pct(m.shallowWaterMult, 0.6, 1.6), id === 'hippo' ? (en ? 'swims' : '수영') : '']
        ];
        root.querySelector('[data-mp-stats]').innerHTML = rows.map(([k, w]) => `<span>${k}</span><div class="mp-bar"><i style="width:${w}%"></i></div>`).join('');  // bars only, no numbers
        const sk = MOUNT_SKILLS[id];
        const perkTxt = [(perks.hearts ? (en ? `❤️ +${perks.hearts} (bonus)` : `❤️ +${perks.hearts} (보너스)`) : ''), (perks.power ? (en ? `💪 ram +${Math.round(perks.power * 100)}%` : `💪 박치기 +${Math.round(perks.power * 100)}%`) : '')].filter(Boolean).join(' · ');
        root.querySelector('[data-mp-skill]').innerHTML = (sk ? `${sk.icon} ${en ? 'MAX DASH' : 'MAX 대시'}: ${en ? sk.en : sk.ko}<small>${en ? sk.descEn : sk.descKo} · ★ ${en ? sk.passiveEn : sk.passiveKo}</small><span class="mp-weak">⚠️ ${en ? sk.weakEn : sk.weakKo}</span>` : '') + (perkTxt ? `<small class="mp-perk">${perkTxt}</small>` : '') + this._partsLine(id, en);
        root.querySelectorAll('.mp-chip').forEach((b, i) => b.classList.toggle('on', i === this.idx));
      },

      // Fitted parts: shared slots plus this mount's core.
      _partsLine(id, en) {
        if (typeof Parts === 'undefined' || !Parts.open()) return '';
        const dots = (n, max) => '●'.repeat(n) + '○'.repeat(max - n);
        return `<small class="mp-perk">🔧 ${en ? 'Parts' : '부품'} 🔥${dots(Parts.lv('engine'), 3)} 🛡️${dots(Parts.lv('body'), 3)} 🔱${dots(Parts.lv('ram'), 3)} 💠${dots(Parts.core(id), 2)}</small>`;
      },

      onKey(code) {
        if (code === 'ArrowLeft' || code === 'KeyA') this.step(-1);
        else if (code === 'ArrowRight' || code === 'KeyD') this.step(1);
        else if (code === 'Space' || code === 'Enter') this.confirm();
      },

      update(rawDt) {
        this.orbit += rawDt * 0.45;
        const m = MOUNTS[app.mountId];
        const r = 7.4 + m.camHeight * 1.1;
        playerRoot.position.set(app.px, 0.04, app.pz);
        playerRoot.rotation.set(0, app.heading, 0);
        const mm = mountMeshes[app.mountId];
        if (mm && mm.userData.rider) {
          const rUd = mm.userData.rider.userData;
          rUd.bouncePivot.rotation.set(0, 0, 0);
          setRiderLean(rUd, RIDER_LEAN[app.mountId] || 0.12);
          updateRiderLimbs(mm.userData.rider, false);
        }
        camera.fov = 50; camera.updateProjectionMatrix();
        // Aim below the mount so it sits in the upper half of the frame, above the info card.
        camera.position.set(app.px + Math.sin(this.orbit) * r, m.camHeight * 0.8 + 1.6, app.pz + Math.cos(this.orbit) * r);
        if (window.innerHeight < 520) {
          // Landscape phone: the card sits on the right, so frame the mount in the left half.
          const rx = Math.cos(this.orbit), rz = -Math.sin(this.orbit);
          camera.lookAt(app.px + rx * 2.8, m.lookY * 0.55, app.pz + rz * 2.8);
        } else {
          camera.lookAt(app.px, m.lookY * 0.45 - 1.1, app.pz);
        }
        if (this.ring) { this.ring.rotation.y += rawDt; this.ring.material.opacity = 0.55 + 0.25 * Math.sin(performance.now() * 0.004); }
      },

      confirm() {
        if (!this.active) return;
        if (staleRun()) { abandonStaleRun(); return; }
        if (!refreshStoredTourProgress() || !Parts.refreshLocal()) return;
        this.active = false;
        document.getElementById('mountPick').classList.add('hidden');
        if (this.ring && this.ring.parent) this.ring.parent.remove(this.ring);
        const m = MOUNTS[app.mountId], aff = this.affinity(), match = aff && aff[0] === app.mountId;
        app.affinityMatch = !!match;
        app.maxHearts = GameMode.hearts(m.maxHearts + (match ? 1 : 0) + (SpecialStages.perks().hearts || 0) + Parts.extraHearts(), app.activeCity);
        app.hearts = app.maxHearts;
        app.boostGauge = match ? 40 : 16;
        renderTopRightHearts();
        renderSegmentedBoostBar(app.boostGauge, false);
        if (typeof savePbRecords === 'function') savePbRecords();
        SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        if (match) TourScope.later(() => {
          const msg = app.lang === 'en' ? '★ City match! An extra ❤️ and a head start' : '★ 도시 궁합! 하트 하나 더, 게이지도 미리 채워 줘요';
          // During the free ride the card at the top carries it (floating text would sit under the card).
          const sub = document.body.classList.contains('phase-cruise') && document.querySelector('#cruiseBanner [data-cruise-sub]');
          if (sub) sub.textContent = msg; else FXPool.addFloatingText(msg, '#fde047');
        }, 600, 'run');
        const f = this.onDone; this.onDone = null;
        if (f) f();
      },

      cancel() {
        this.active = false; this.onDone = null;
        const el = document.getElementById('mountPick'); if (el) el.classList.add('hidden');
        if (this.ring && this.ring.parent) this.ring.parent.remove(this.ring);
      }
    };


    const TrainingRun = {
      KEY: 'globerun_training_v1',
      active: false, step: 0, t: 0, elapsed: 0, okT: 0, props: [], prevCity: null, dummyHp0: 0,
      // State that belongs to one drill lives in this object, which is created fresh for every
      // drill (_newDrill). Nothing from a previous drill or training can carry over by mistake.
      drill: null,
      _newDrill() { return { dashSeenT: 0, hintT: 0, seenL: 0, seenR: 0, relockT: 0 }; },
      // One skill per step, one try each. Gas is only taught when it is not automatic.
      // Left and right are separate steps so the two sides are never confused. Ramming is taught in
      // the first real chase (FirstRun hint), so there is no monster drill here.
      ALL_STEPS: ['gas', 'left', 'right', 'jump', 'dash', 'dodgeL', 'dodgeR'],
      STEPS: ['left', 'right', 'jump', 'dash', 'dodgeL', 'dodgeR'],
      name() { return this.STEPS[this.step]; },

      done() { try { return localStorage.getItem(this.KEY) === '1'; } catch (e) { return true; } },

      // Lobby START: first-timers go through training first.
      async launchFromLobby() {
        if (app.cityLoading || !refreshLocalLobbyProgress()) return;   // no new run from an outdated tour
        app.cityDriveNext = null;
        // The Titan escape blocks the tour (and the final) until it is cleared.
        const must = SpecialStages.mandatory();
        if (must) { app.activeCity = must; await launchDiveIntoCity(); return; }
        // With every city conquered the final is what START launches, unless the player picked a
        // conquered city to replay first.
        if (countClearedWorldRegions() >= GLOBE_CITIES.length && !SpecialStages.state.finalBeaten && !(app.activeCity && GLOBE_CITIES.indexOf(app.activeCity) >= 0 && app._replayPick === app.activeCity.id)) {
          app.activeCity = FINAL_CITY; await launchDiveIntoCity(); return;
        }
        // First run: the opening story, then straight into the city. Controls are taught in context
        // (FirstRun hints); the training ground is optional practice from the lobby.
        // A new tour starts by choosing the difficulty.
        if (!GameMode.state.picked && !window.__qaSkipFlow) { GameMode.ask(() => this.launchFromLobby()); return; }
        // A brand-new player's first tour is guided while playing (FirstGuide).
        if (typeof FirstGuide !== 'undefined' && FirstGuide.due()) FirstGuide.begin();
        // the opening story, then the world freezes over on the globe, then the first dive
        if (!Story.seen('opening')) { Story.playOnce('opening', () => FreezeCine.play(() => launchDiveIntoCity())); return; }
        await launchDiveIntoCity();
      },

      async start() {
        if (app.cityLoading) return;
        this.prevCity = app.activeCity.isTutorial ? (this.prevCity || GLOBE_CITIES[0]) : app.activeCity;
        app.activeCity = TUTORIAL_CITY;
        await launchDiveIntoCity();
      },

      // Called by StageFlow.startCity for the tutorial city.
      begin() {
        this.STEPS = this.ALL_STEPS.filter((k) => k !== 'gas' || !app.autoGas);
        this.active = true; this.step = 0; this.round = 0; this.t = 0; this.okT = 0; this.drill = this._newDrill();
        this.elapsed = 0;
        app.phase = 'training';
        StageFlow.holdBoss();
        StageFlow._showCityWorld();
        MountSkills.reset(); PlayerCondition.reset(); TensionFX.reset();
        CoachTutorial.active = false;
        app.mode = 'driving'; app.paused = false;
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = PhysicsArena.vLat = 0;
        document.getElementById('drivingHud').classList.remove('hidden');
        document.body.classList.add('phase-training');
        document.getElementById('trainingPanel').classList.remove('hidden');
        this._render();
        HQVoice.prefetch(['tut_welcome', 'tut_gas', 'tut_steer', 'tut_jump', 'tut_dash', 'tut_dash2', 'tut_skill2', 'tut_side', 'tut_solo', 'tut_monster', 'tut_nice', 'tut_done']);
        TourScope.later(() => { if (this.active) HQVoice.say('tut_welcome', { prio: 2, cd: 0, maxDelay: 3000 }); }, 500, 'run');
        TourScope.later(() => { if (this.active && this.step === 0) HQVoice.say(this.name() === 'gas' ? 'tut_gas' : 'tut_steer', { prio: 1, cd: 0, maxDelay: 3000 }); }, 4200, 'run');
        this._enterStep(0, 0);
      },

      _text() {
        const en = app.lang === 'en', touch = CoachTutorial.isTouch(), sk = MountSkills.def();
        const T = {
          gas: { b: touch ? '▲' : '↑', m: en ? 'Hold to speed up' : '꾹 눌러 가속' },
          left: { b: touch ? '◀' : '←', m: en ? 'Hold LEFT: turn left' : '왼쪽 버튼을 꾹: 왼쪽으로' },
          right: { b: touch ? '▶' : '→', m: en ? 'Hold RIGHT: turn right' : '오른쪽 버튼을 꾹: 오른쪽으로' },
          jump: { b: touch ? '🔴' : 'SPACE', m: en ? 'Tap once: jump the bar' : '한 번 톡: 장애물 점프' },
          dash: { b: touch ? '🔴🔴' : 'SPACE ×2', m: en ? 'Tap twice fast: dash into the crates' : '빠르게 두 번 톡: 대시로 상자 부수기' },
          dodgeL: { b: touch ? '◀◀' : '←←', m: en ? 'Tap LEFT twice fast: roll left' : '왼쪽 버튼을 빠르게 두 번: 왼쪽으로 구르기' },
          dodgeR: { b: touch ? '▶▶' : '→→', m: en ? 'Tap RIGHT twice fast: roll right' : '오른쪽 버튼을 빠르게 두 번: 오른쪽으로 구르기' }
        };
        return T[this.name()];
      },

      // Each drill is repeated: the first with the instruction, the rest on your own.
      TWO_ROUNDS: {},
      REPS: { jump: 2, dash: 2 },
      reps() { return this.REPS[this.name()] || 1; },

      _render() {
        const el = document.getElementById('trainingPanel');
        if (!el) return;
        const en = app.lang === 'en';
        const tx = this._text();
        const solo = this.round === 1;
        el.classList.toggle('tp-solo', false);
        el.classList.remove('tp-hide');
        if (tx) {
          el.querySelector('[data-tp-badge]').textContent = tx.b;
          const reps = this.reps(), rr = reps > 1 ? ` (${this.round + 1}/${reps})` : '';
          el.querySelector('[data-tp-msg]').textContent = (this.round > 0 ? (en ? 'Again! ' : '한 번 더! ') : '') + tx.m + rr;
        }
        el.querySelector('[data-tp-dots]').innerHTML = this.STEPS.map((_, i) => `<span class="tp-dot ${i < this.step ? 'done' : (i === this.step ? 'now' : '')}"></span>`).join('') + `<span class="tp-count">${this.step + 1}/${this.STEPS.length}</span>`;
        const hi = ({ left: ['mLeftBtn'], right: ['mRightBtn'], jump: ['mJumpBtn'], dash: ['mJumpBtn'], dodgeL: ['mLeftBtn'], dodgeR: ['mRightBtn'] }[this.name()] || []);
        ['mJumpBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.toggle('coach-pulse', hi.indexOf(id) >= 0); });
        const n = this.name();
        this.sideArrow(n === 'left' || n === 'dodgeL' ? 'left' : n === 'right' || n === 'dodgeR' ? 'right' : null);
      },

      // A big arrow on the side of the screen that matches the button to press.
      sideArrow(side) {
        let a = document.getElementById('tpSideArrow');
        if (!a) { a = document.createElement('div'); a.id = 'tpSideArrow'; document.body.appendChild(a); }
        a.className = side ? 'on ' + side : '';
        const en = app.lang === 'en';
        a.innerHTML = side === 'left' ? `<b>◀</b><span>${en ? 'LEFT' : '왼쪽'}</span>` : side === 'right' ? `<span>${en ? 'RIGHT' : '오른쪽'}</span><b>▶</b>` : '';
      },

      _ahead(dist, lat) {
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        return { x: app.px + fx * dist + fz * (lat || 0), z: app.pz + fz * dist - fx * (lat || 0), yaw: app.heading };
      },

      _clearProps() {
        // Cones and barriers borrow the pedestrian contact shadow.
        if (this.props.length) retireCityObjects(this.props, [PedFactory._g && PedFactory._g.shadow, PedFactory._shadowMat, PedFactory._shadowMat && PedFactory._shadowMat.map]);
        this.props = []; this.crates = null; this.cratePos = null;
      },

      _retireCrates() {
        const g = this.crates;
        retireCityObjects([g]);
        this.props = this.props.filter(m => m !== g);
        this.crates = null; this.cratePos = null;
      },

      _cone(x, z) {
        const g = new THREE.Group();
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 12), new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 0.25 }));
        c.position.y = 0.45;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3 }));
        band.position.y = 0.5;
        g.add(c, band, PedFactory.shadow(0.9, 0.9));
        g.position.set(x, 0.02, z);
        cityWorldGroup.add(g); this.props.push(g);
      },

      _barrier(p) {
        const g = new THREE.Group();
        const bar = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.7, 0.35), new THREE.MeshStandardMaterial({ map: (() => {
          const c = document.createElement('canvas'); c.width = 128; c.height = 16; const x = c.getContext('2d');
          for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#111827' : '#facc15'; x.fillRect(i * 16, 0, 16, 16); }
          return new THREE.CanvasTexture(c); })(), emissive: 0x332200, emissiveIntensity: 0.4 }));
        bar.position.y = 0.55;
        g.add(bar, PedFactory.shadow(6, 1.2));
        g.position.set(p.x, 0.02, p.z); g.rotation.y = p.yaw;
        cityWorldGroup.add(g); this.props.push(g);
      },

      _enterStep(i, round) {
        this.step = i; this.t = 0; this.round = round || 0;
        this.drill = this._newDrill();   // a previous drill's dash grace, hints or steering never count here
        this._clearProps();
        const name = this.name();
        const key = { gas: 'tut_gas', left: 'tut_steer', jump: 'tut_jump', dash: 'tut_dash2', dodgeL: 'tut_dodge' }[name];
        if (i > 0 && key && !this.round) TourScope.later(() => {
          if (!this.active || this.step !== i) return;
          if (!HQVoice.say(key, { prio: 1, cd: 0, maxDelay: 2500 }) && key === 'tut_dash2') HQVoice.say('tut_dash', { prio: 1, cd: 0, maxDelay: 2500 });
        }, 700, 'run');
        if (name === 'left' || name === 'right') {
          // A row of cones on the side to turn toward.
          const lat = name === 'left' ? 3.5 : -3.5;
          [16, 24, 32].forEach((d) => { const p = this._ahead(d, lat); this._cone(p.x, p.z); });
        } else if (name === 'jump') {
          this._barrier(this._ahead(Math.max(30, Math.abs(app.speed) * 1.5), 0));
        } else if (name === 'dash') {
          app.boostGauge = Math.max(app.boostGauge, 80);
          this._placeCrates();
        } else if (name === 'dodgeL' || name === 'dodgeR') {
          app.boostGauge = Math.max(app.boostGauge, 50);
        } else if (name === 'monster') {
          this._startMonster();
        }
        this._render();
      },

      // Dash target: a stack of bullseye crates on the road ahead (not the monster).
      _placeCrates() {
        this._retireCrates();
        const p = this._ahead(Math.max(40, Math.abs(app.speed) * 1.8), 0);
        const g = new THREE.Group();
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const x = c.getContext('2d');
        x.fillStyle = '#b45309'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#78350f'; x.lineWidth = 10; x.strokeRect(5, 5, 118, 118);
        [40, 28, 16].forEach((r, k) => { x.fillStyle = k % 2 ? '#ffffff' : '#ef4444'; x.beginPath(); x.arc(64, 64, r, 0, Math.PI * 2); x.fill(); });
        const mat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), roughness: 0.7 });
        [[-1.1, 0.6], [0, 0.6], [1.1, 0.6], [-0.55, 1.7], [0.55, 1.7], [0, 2.8]].forEach(([cx, cy]) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), mat); m.position.set(cx, cy, 0); g.add(m);
        });
        g.position.set(p.x, 0.02, p.z); g.rotation.y = p.yaw;
        cityWorldGroup.add(g); this.props.push(g);
        this.crates = g; this.cratePos = { x: p.x, z: p.z };
      },

      _smashCrates() {
        const p = this.cratePos;
        FXPool.spawnBurst(p.x, 1.4, p.z, 0xf59e0b, 40);
        FXPool.spawnShockwave(p.x, 0.3, p.z, 0xfde047, 10);
        FXPool.spawnMetalDebris && FXPool.spawnMetalDebris(p.x, 1.2, p.z, 0xb45309, 0xef4444, 10);
        SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.7, false);
        this._retireCrates();
        this._ok();
      },

      // Final drill: a WARNING, then the turtle as an obvious practice dummy (bullseye targets,
      // no weapons, slow) that drives off and has to be chased down and rammed out.
      _startMonster() {
        const b = StageFlow.boss;
        if (world.boss) { world.boss = null; if (b && b.mesh) b.mesh.visible = false; }
        FirstRun.callout(app.lang === 'en' ? 'MONSTER!' : '몬스터 등장!', app.lang === 'en' ? 'Ram it. Full gauge? Dash for your skill' : '들이받기! 게이지 MAX면 대시로 기술', '#f97316');
        app.boostGauge = 100; MountSkills._readyCue();
        if (!HQVoice.say('tut_monster', { prio: 2, cd: 0 })) HQVoice.say('warning', { prio: 2, cd: 0 });
        this.monsterT = 0; this.monsterLive = false;
      },

      _releaseMonster(again) {
        const w = document.getElementById('warningOverlay');
        if (w) w.classList.add('hidden');
        const sub = document.getElementById('warningSub');
        if (sub) sub.textContent = 'MONSTER DETECTED';
        const b = StageFlow.boss;
        if (!b) { this._ok(); return; }
        // Nearest road point about 40 m ahead of the player (sampled along every edge).
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        let best = null, bestT = 0.3, bestScore = Infinity;
        world.edges.forEach((e, k) => {
          if (e.isBridge || e.len < 20) return;
          for (let t = 0.1; t <= 0.9; t += 0.1) {
            const vx = e.ax + e.dx * t - app.px, vz = e.az + e.dz * t - app.pz, d = Math.hypot(vx, vz);
            const ahead = (vx * fx + vz * fz) / Math.max(1, d);
            const score = Math.abs(d - 40) + (ahead < 0.2 ? 200 : 0) - ahead * 20;
            if (score < bestScore) { bestScore = score; best = k; bestT = t; }
          }
        });
        if (best != null) {
          const e = world.edges[best];
          // Drive away from the player along the edge.
          const away = ((e.dx * fx + e.dz * fz) >= 0) ? 1 : -1;
          b.edgeIdx = best; b.t = bestT; b.dir = away;
          b.x = e.ax + e.dx * bestT; b.z = e.az + e.dz * bestT; b.yaw = Math.atan2(e.dx * away, e.dz * away); b.corrX = b.corrZ = 0;
        }
        b.practice = true; b.defeated = false;
        b.hp = b.maxHp = 150;
        b.stunTimer = 0; b.escapeSurgeTimer = 0; b.dashTimer = 0; b.weaponCooldown = 99;
        if (b.mesh) {
          b.mesh.visible = true; b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        }
        world.boss = b;
        app.phase = 'trainchase';
        document.body.classList.add('tut-monster');
        this.monsterLive = true; this.drill.relockT = 0;
      },

      // Bullseye boards and a TRAINING flag so the turtle reads as a practice target.
      _dressDummy(mesh) {
        if (mesh.userData.dummyDressed) return;
        mesh.userData.dummyDressed = true;
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const x = c.getContext('2d');
        [60, 46, 32, 18, 7].forEach((r, k) => { x.fillStyle = k % 2 ? '#ffffff' : '#ef4444'; x.beginPath(); x.arc(64, 64, r, 0, Math.PI * 2); x.fill(); });
        const tex = new THREE.CanvasTexture(c);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
        [[0, 1.9, -2.4, 0], [1.7, 1.6, 0, Math.PI / 2], [-1.7, 1.6, 0, -Math.PI / 2]].forEach(([px, py, pz, ry]) => {
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.8, 28), mat);
          m.position.set(px, py, pz); m.rotation.y = ry + (pz < 0 ? Math.PI : 0);
          mesh.add(m);
        });
        const fc = document.createElement('canvas'); fc.width = 256; fc.height = 64;
        const fx = fc.getContext('2d');
        fx.fillStyle = '#facc15'; fx.fillRect(0, 0, 256, 64);
        fx.fillStyle = '#111827'; fx.font = '900 34px Arial Black, sans-serif'; fx.textAlign = 'center'; fx.textBaseline = 'middle';
        fx.fillText(app.lang === 'en' ? 'PRACTICE' : '연습용', 128, 34);
        const flag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(fc), depthTest: false }));
        flag.scale.set(3.2, 0.8, 1); flag.position.set(0, 4.6, 0);
        mesh.add(flag);
      },

      onDummyDown() {
        const b = world.boss;
        this.monsterLive = false;
        if (b) {
          b.defeated = true;
          if (typeof shatterBossIntoPieces === 'function') shatterBossIntoPieces(b);
          FXPool.spawnBurst(b.x, 1.6, b.z, 0xfde047, 50);
          FXPool.spawnShockwave(b.x, 0.3, b.z, 0x38bdf8, 16);
        }
        SoundStudio.playCatastrophicBossShatter && SoundStudio.playCatastrophicBossShatter();
        FXPool.addFloatingText(app.lang === 'en' ? '🏆 MONSTER DOWN!' : '🏆 몬스터 격파!', '#fde047');
        world.boss = null;
        this._ok();
      },

      // The Tongyeong turtle monster parks on the road ahead as a ram target.
      _placeDummy() {
        const b = StageFlow.boss;
        if (!b) return;
        const p = this._ahead(34, 0);
        b.x = p.x; b.z = p.z; b.yaw = app.heading + Math.PI;
        b.hp = b.maxHp = 9999; this.dummyHp0 = b.hp;
        if (b.mesh) { b.mesh.visible = true; b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw; }
        world.boss = b;
      },

      _ok() {
        this.okT = 1.5;  // a short breather between drills
        HQVoice.say('tut_nice', { prio: 1, cd: 0 });
        SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        FXPool.addFloatingText(app.lang === 'en' ? '✅ NICE!' : '✅ 좋아요!', '#6ee7b7');
        const el = document.getElementById('trainingPanel');
        if (el) { restartAnim(el, 'tp-ok'); }
      },

      // side: 'left' or 'right' for a roll; each roll drill wants its own side.
      notify(evt, side) {
        if (!this.active || this.okT > 0) return;
        const n = this.name();
        if (n === 'jump' && evt === 'jump') this._ok();
        else if (evt === 'dodge' && n === (side === 'left' ? 'dodgeL' : 'dodgeR')) this._ok();
      },

      update(rawDt) {
        if (!this.active || app.mode !== 'driving' || app.paused) return;
        this.t += rawDt;
        this.elapsed += rawDt;  // only frames in which training is played
        app.hearts = app.maxHearts;
        if (this.okT > 0) {
          this.okT -= rawDt;
          if (this.okT <= 0) {
            if (this.round + 1 < this.reps()) this._enterStep(this.step, this.round + 1);
            else if (this.step >= this.STEPS.length - 1) this.finish();
            else this._enterStep(this.step + 1, 0);
          }
          return;
        }
        const left = app.keys.left || app.touch.left, right = app.keys.right || app.touch.right;
        const n = this.name();
        if (n === 'gas') {
          if (Math.abs(app.speed) > 11 && this.t > 1.2) this._ok();
        } else if (n === 'left') {
          if (left && !right) this.drill.seenL += rawDt;
          if (this.drill.seenL > 0.3) this._ok();
        } else if (n === 'right') {
          if (right && !left) this.drill.seenR += rawDt;
          if (this.drill.seenR > 0.3) this._ok();
        } else if (n === 'dodgeL' || n === 'dodgeR') {
          if (app.boostGauge < 20) app.boostGauge = 50;  // keep retrying cheap
        } else if (n === 'dash') {
          if (app.boostGauge < 40 && app.boostTimer <= 0 && app.superDashTimer <= 0) app.boostGauge = 80;
          const p = this.cratePos;
          if (p) {
            const d = Math.hypot(p.x - app.px, p.z - app.pz);
            const dashing = app.superDashTimer > 0 || app.boostTimer > 0 || PhysicsArena.holdDashActive;
            if (dashing) this.drill.dashSeenT = 1.6; else if (this.drill.dashSeenT > 0) this.drill.dashSeenT = Math.max(0, this.drill.dashSeenT - rawDt);
            if (d < 6.5 && (dashing || this.drill.dashSeenT > 0)) this._smashCrates();
            else if (d < 6.5 && !this.drill.hintT) { this.drill.hintT = 2; FXPool.addFloatingText(app.lang === 'en' ? 'Dash into it!' : '대시로 부딪혀요!', '#fde047'); }
            // Missed it or drove past: put the crates in front again.
            const fwd = (p.x - app.px) * Math.sin(app.heading) + (p.z - app.pz) * Math.cos(app.heading);
            if ((fwd < -12 || d > 120) && this.t > 2) { this._placeCrates(); this.t = 2; }
          }
          if (this.drill.hintT > 0) this.drill.hintT = Math.max(0, this.drill.hintT - rawDt);
        } else if (n === 'monster') {
          if (!this.monsterLive) {
            this.monsterT += rawDt;
            if (this.monsterT >= 0.9 && world.boss == null && StageFlow.boss && !StageFlow.boss.defeated) this._releaseMonster();
          } else {
            const b = world.boss;
            if (app.boostGauge < 30 && app.boostTimer <= 0 && app.superDashTimer <= 0) app.boostGauge = 60;
            this.drill.relockT += rawDt;
            if (b && this.drill.relockT > 8 && Math.hypot(b.x - app.px, b.z - app.pz) > 150) {  // lost it: bring it back in front
              this.drill.relockT = 0; this._releaseMonster(true);
            }
          }
          return;  // the practice chase has no time limit
        }
        if (this.t > 25) this._ok();  // never leave anyone stuck
      },

      finish() {
        this.active = false;
        this.sideArrow(null);
        try { localStorage.setItem(this.KEY, '1'); localStorage.setItem(CoachTutorial.KEY, '1'); } catch (e) {}
        this._clearProps();
        HQVoice.say('tut_done', { prio: 2, cd: 0, maxDelay: 3000 });
        document.getElementById('trainingPanel').classList.add('hidden');
        const d = document.getElementById('trainingDone');
        const en = app.lang === 'en';
        // A time to beat: the whole drill set, best kept.
        const sec = this.elapsed;
        let best = 0; try { best = parseFloat(localStorage.getItem('globerun_training_best')) || 0; } catch (e) {}
        const isBest = !best || sec < best;
        if (isBest) { best = sec; try { localStorage.setItem('globerun_training_best', String(sec.toFixed(2))); } catch (e) {} }
        const f = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
        d.querySelector('[data-td-msg]').textContent = en
          ? `Training done in ${f(sec)}${isBest ? ' · NEW BEST!' : ` · best ${f(best)}`}`
          : `기술 트레이닝 완료 ${f(sec)}${isBest ? ' · 최고 기록!' : ` · 최고 ${f(best)}`}`;
        d.querySelector('[data-td-go]').textContent = en ? '🌏 BACK TO THE GLOBE ▶' : '🌏 지구본으로 ▶';
        d.querySelector('[data-td-lobby]').textContent = en ? 'Practice again' : '한 번 더 연습';
        d.classList.remove('hidden');
        app.paused = true;
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },

      abort() {
        this.active = false;
        this._clearProps();
        document.body.classList.remove('phase-training', 'tut-monster');
        this.sideArrow(null);
        if (StageFlow.boss) StageFlow.boss.practice = false;
        ['trainingPanel', 'trainingDone'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
        ['mJumpBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.remove('coach-pulse'); });
        if (app.activeCity && app.activeCity.isTutorial) app.activeCity = this.prevCity || GLOBE_CITIES[0];
      },

      // After training the player picks the first city on the globe (later stages fly automatically).
      goPickCity() {
        app.paused = false;
        const target = this.prevCity || GLOBE_CITIES[0];
        this.abort();
        app.activeCity = target;
        returnToEarthGlobe();
        const en = app.lang === 'en';
        TourScope.later(() => {
          if (typeof CloudSave !== 'undefined' && CloudSave._toast) CloudSave._toast(en ? '🌏 Spin the globe and tap a city!' : '🌏 지구본을 돌려 출격할 도시를 고르세요!');
          const bar = document.getElementById('cityPickerBarWrap');
          if (bar) { restartAnim(bar, 'pick-pulse'); }
        }, 300, 'run');
      },

      async retrain() {
        if (app.cityLoading) return;
        app.paused = false;
        document.getElementById('trainingDone').classList.add('hidden');
        this.abort();
        await this.start();
      },

      skip() {
        let changed = false;
        try {
          if (!this.done()) {
            localStorage.setItem(this.KEY, '1');
            changed = true;
          }
          localStorage.setItem(CoachTutorial.KEY, '1');
        } catch (e) {}
        // The first skip changes the training flag in the cloud payload, even mid-write.
        if (changed && typeof CloudSave !== 'undefined') CloudSave.markDirty();
        this.active = false;
        this.goPickCity();
      }
    };

    // Shrink the result poster to fit short (landscape phone) screens so its buttons stay reachable.
    // Two columns (title on the left, details on the right) so the card fits a landscape phone without shrinking.
    // On taller screens the columns simply stack, so the card looks the same as before.
    function splitResultPoster(box) {
      if (box.dataset.split) return;
      box.dataset.split = '1';
      const left = document.createElement('div'); left.id = 'rpLeft';
      const right = document.createElement('div'); right.id = 'rpRight';
      const kids = Array.from(box.children);
      const cut = kids.findIndex((el) => el.id === 'resTitle');
      kids.forEach((el, i) => (i <= cut ? left : right).appendChild(el));
      box.appendChild(left); box.appendChild(right);
    }

    function fitResultPoster() {
      const box = document.getElementById('resultPosterBox');
      if (box) splitResultPoster(box);
      const modal = document.getElementById('stageFinishModal');
      if (!box || !modal || modal.classList.contains('hidden')) return;
      box.style.transform = 'none';
      const h = box.offsetHeight + 28, avail = window.innerHeight - 12;
      const k = Math.min(1, avail / Math.max(1, h));
      box.style.transform = k < 0.999 ? `scale(${k.toFixed(3)})` : 'none';
    }
    window.addEventListener('resize', () => fitResultPoster());
