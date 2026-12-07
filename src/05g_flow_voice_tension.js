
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
      busyUntil: 0, base: './assets/voice/',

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
        if (this.src) { try { this.src.stop(); } catch (e) {} this.src = null; }
        this.busyUntil = 0;
      },

      // opts: { prio: 0 chatter | 1 normal | 2 must-play, cd: ms cooldown per key, maxDelay: ms }
      say(key, opts) {
        const o = opts || {};
        const prio = o.prio == null ? 1 : o.prio;
        if (!this.has(key)) return false;
        const now = performance.now();
        if (this.cool[key] && now - this.cool[key] < (o.cd == null ? 5000 : o.cd)) return false;
        const voiceBusy = Math.max(this.busyUntil, SoundStudio.voiceBusyUntilMs || 0);
        if (prio < 2 && now < voiceBusy) return false;
        if (SoundStudio.muted || !SoundStudio.sfxOn) { this.cool[key] = now; this._subtitle(key, 0); return true; }
        SoundStudio.unlock();
        if (!SoundStudio.ctx) return false;
        const list = this.manifest[key];
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && idx === this.lastIdx[key]) idx = (idx + 1) % list.length;
        this.lastIdx[key] = idx;
        this.cool[key] = now;
        const clip = list[idx];
        this.busyUntil = now + (clip.dur || 1.5) * 1000;
        SoundStudio.voiceBusyUntilMs = this.busyUntil;
        const maxDelay = o.maxDelay == null ? 900 : o.maxDelay;
        this._load(this._file(key, idx)).then((buf) => {
          if (!buf || performance.now() - now > maxDelay) return;
          this._play(buf, prio, clip);
        });
        this._subtitle(key, idx);
        return true;
      },

      _subtitle(key, idx) {
        const c = this.manifest && this.manifest[key] && this.manifest[key][idx];
        if (!c) return;
        SoundStudio._showCommentarySubtitle('hq', app.lang === 'en' ? c.en : c.ko);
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
        n.start(t, Math.random()); n.stop(t + 0.08);
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1450;
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.018 * amp, t + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0005, t + 0.035);
        o.connect(og).connect(out); o.start(t); o.stop(t + 0.04);
      }
    };

    // Korean subtitles for the existing English caster / co-driver clips.
    const VOICE_SUB_KO = {
      'Throttle down! Build up your momentum and hunt that monster!': '가속하세요! 속도를 올려 괴물을 쫓아요!',
      'Threading right through heavy traffic! What fearless driving!': '차량 사이를 뚫고 나갑니다! 겁 없는 운전이에요!',
      'Clever move! Cutting straight through the narrow shortcut alley!': '영리해요! 좁은 지름길로 파고듭니다!',
      'Drifting sideways across the loose gravel! Pure rally control!': '자갈길 드리프트! 완벽한 랠리 컨트롤!',
      'Crushed into the building wall! Huge bonus damage!': '건물 벽에 처박았어요! 추가 피해!',
      'Over the bridge! He knocked the monster straight off the bridge!': '다리 밖으로 괴물을 날려 버렸어요!',
      'Lightspeed hyper-warp activated! Unstoppable cosmic power!': '광속 하이퍼 워프! 아무도 못 막아요!',
      'Careful! The villain changes pace and weaves away! Stay locked on!': '조심! 괴물이 속도를 바꿔 빠져나가요! 놓치지 마요!',
      'Final stretch! Monster armor is critical — one big smash takes it!': '마지막 고비! 괴물 장갑이 한계예요, 한 방이면 끝!',
      'Amazing takedown! Mission complete!': '멋진 제압! 미션 성공!',
      'All stages cleared! You are the world champion!': '모든 스테이지 클리어! 당신이 세계 챔피언!',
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

      reset() {
        this.level = 0; this.pulse = 0; this.beatClock = 0; this.red = 0; this.desat = 0; this.vig = 0; this.chroma = 0; this.fovKick = 0;
        this.lastBigSec = -1;
        const big = document.getElementById('tensionBigDigits');
        if (big) big.classList.add('hidden');
      },

      target() {
        if (app.mode !== 'driving' || app.phase !== 'chase' || app.paused) return 0;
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
          this._heartbeat(this.level);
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
          el.classList.remove('tension-slam'); void el.offsetWidth; el.classList.add('tension-slam');
        }
      },

      writeUniforms(u) {
        if (this.level < 0.02) return;
        u.uDamage.value = Math.min(0.9, u.uDamage.value + this.red);
        u.uDesat.value = Math.min(0.6, u.uDesat.value + this.desat);
        u.uVignette.value = Math.min(0.75, u.uVignette.value + this.vig);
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
          o.start(t + dt0); o.stop(t + dt0 + 0.24);
        });
        if (lv > 0.55) ss.duckMusic(0.18 * lv, 0.08);
      }
    };

    // ------------------------------------------------------------------------
    const StageFlow = {
      phase: 'chase', t: 0, boss: null, cruiseDur: 13, countStep: -1, active: false, perfectWindow: 0,
      voiceT: {},

      // Entry point after the dive animation. QA / sim and the tutorial skip the free drive.
      startCity() {
        this.active = false;
        if (app.activeCity && app.activeCity.isTutorial) { TrainingRun.begin(); return; }
        // Retry: no second free ride, straight to the rampage and the countdown.
        if (this.quickRetry) {
          this.quickRetry = false;
          this.beginCruise();
          this.startRampage();
          return;
        }
        if (window.__qaSkipFlow) {
          app.phase = 'chase';
          enterBossIntroCutscene();
          return;
        }
        this.beginCruise();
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

      beginCruise() {
        this.active = true;
        this.phase = app.phase = 'cruise';
        this.t = 0; this.voiceT = {};
        this.boss = world.boss;
        world.boss = null;
        if (this.boss && this.boss.mesh) this.boss.mesh.visible = false;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        this._showCityWorld();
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
          banner.querySelector('[data-cruise-sub]').textContent = app.lang === 'en' ? 'FREE RIDE · enjoy the city' : '자유 주행 · 도시를 즐기세요';
          banner.classList.remove('hidden');
        }
        SoundStudio.updateTensionTempo(60, false);
        HQVoice.prefetch(['arrive_' + app.activeCity.id, 'cruise']);
      },

      skipCruise() {
        if (this.phase === 'cruise' && this.t > 0.4) this.beginWarning();
      },

      beginWarning() {
        this.phase = app.phase = 'warning';
        this.t = 0;
        const banner = document.getElementById('cruiseBanner');
        if (banner) banner.classList.add('hidden');
        const w = document.getElementById('warningOverlay');
        if (w) { w.classList.remove('hidden'); w.classList.remove('warning-run'); void w.offsetWidth; w.classList.add('warning-run'); }
        HQVoice.say('warning', { prio: 2, cd: 0 });
        this._siren();
        FeelFX.flash = Math.max(FeelFX.flash, 0.35);
        FeelFX.flashColor.setHex(0xff2a2a);
        FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.35);
      },

      // Two-tone air-raid style siren, 2 s.
      _siren() {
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
        o.start(t); o.stop(t + 2.15);
        ss.duckMusic(0.6, 2.0);
      },

      // Put the monster on a street 60..120 m ahead of the player, then run the rampage cinematic.
      startRampage() {
        const w = document.getElementById('warningOverlay');
        if (w) w.classList.add('hidden');
        const cb = document.getElementById('cruiseBanner');
        if (cb) cb.classList.add('hidden');
        document.body.classList.remove('phase-cruise');
        world.boss = this.boss;
        const b = world.boss;
        if (b) {
          const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
          let best = null, bestScore = Infinity;
          world.edges.forEach((e, i) => {
            if (e.isBridge || e.len < 40) return;
            const mx = e.ax + e.dx * 0.3, mz = e.az + e.dz * 0.3;
            const vx = mx - app.px, vz = mz - app.pz;
            const d = Math.hypot(vx, vz);
            const ahead = (vx * fx + vz * fz) / Math.max(1, d);
            const score = Math.abs(d - 85) + (ahead < 0.2 ? 400 : 0) - ahead * 30;
            if (score < bestScore) { bestScore = score; best = i; }
          });
          if (best != null) {
            const e = world.edges[best];
            b.edgeIdx = best; b.t = 0.22; b.dir = 1;
            b.x = e.ax + e.dx * 0.22; b.z = e.az + e.dz * 0.22;
            b.yaw = Math.atan2(e.dx, e.dz);
            if (b.mesh) { b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw; }
            (world.rampageVictims || []).forEach((v) => { if (v.mesh && v.mesh.parent) v.mesh.parent.remove(v.mesh); });
            spawnVillainRampageDemoActors(cityWorldGroup, e);
          }
          if (b.mesh) b.mesh.visible = true;
        }
        app.speed = 0; PhysicsArena.vx = 0; PhysicsArena.vz = 0; PhysicsArena.vLat = 0;
        this.phase = app.phase = 'intro';
        this.t = 0;
        enterBossIntroCutscene();
        setTimeout(() => { if (app.mode === 'bossIntro') HQVoice.say('rampage', { prio: 1, cd: 0 }); }, 1700);
      },

      // Called from finishBossIntroAndStartChase when the flow is active.
      beginCountdown() {
        this.phase = app.phase = 'countdown';
        this.t = 0; this.countStep = -1;
        app.timeLeft = app.stageMaxSec;
        const el = document.getElementById('countdownOverlay');
        if (el) el.classList.remove('hidden');
        HQVoice.prefetch(['go']);
      },

      startChase() {
        this.phase = app.phase = 'chase';
        this.active = false;
        app.timeLeft = app.stageMaxSec;
        app.lastUrgentSec = -1;
        app.stageStartMs = performance.now();
        const el = document.getElementById('countdownOverlay');
        if (el) setTimeout(() => el.classList.add('hidden'), 650);
        // Perfect start: throttle held right at GO.
        const up = app.keys.up || app.touch.up || app.autoGas;
        if (up && app.throttleHoldSec < 0.9) {
          app.boostTimer = Math.max(app.boostTimer || 0, 0.9);
          app.speed = Math.max(app.speed, 18);
          FXPool.addFloatingText(app.lang === 'en' ? '🚀 PERFECT START!' : '🚀 퍼펙트 스타트!', '#fde047');
        }
        setTimeout(() => { if (app.mode === 'driving' && app.phase === 'chase') SoundStudio.playMaleCommentary('launch', true); }, 1300);
        ChaseCallouts.reset();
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
          if (this.t > 7.0 && !this.voiceT.cruise) { this.voiceT.cruise = 1; HQVoice.say('cruise', { prio: 0, cd: 0 }); }
          const bar = document.getElementById('cruiseProgress');
          if (bar) bar.style.width = `${Math.min(100, this.t / this.cruiseDur * 100).toFixed(1)}%`;
          if (this.t >= this.cruiseDur) this.beginWarning();
        } else if (this.phase === 'warning') {
          this.t += rawDt;
          app.speed *= Math.exp(-rawDt * 2.2);
          if (this.t >= 2.6) this.startRampage();
        } else if (this.phase === 'countdown') {
          if (app.mode !== 'driving') return;
          this.t += rawDt;
          const step = Math.floor(this.t / 0.9);
          if (step !== this.countStep) {
            this.countStep = step;
            if (step <= 2) {
              this._countDigit(String(3 - step), 'cd-' + (3 - step));
              HQVoice.say('count' + (3 - step), { prio: 2, cd: 0, maxDelay: 300 });
              SoundStudio.playUiTick && SoundStudio.playUiTick();
            } else if (step === 3) {
              this._countDigit('GO!', 'cd-go');
              HQVoice.say('countgo', { prio: 2, cd: 0, maxDelay: 300 });
              SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
              this.startChase();
            }
          }
        }
      },

      // True while the timer and the monster are on hold.
      holdsClock() { return app.phase === 'cruise' || app.phase === 'warning' || app.phase === 'countdown' || app.phase === 'intro' || app.phase === 'training'; },
      holdsBoss() { return app.phase === 'countdown' || app.phase === 'training'; },
      holdsThrottle() { return app.phase === 'countdown' || app.phase === 'warning'; },

      abort() {
        // Leaving a stage mid-flow (exit / retry): restore the monster reference.
        if (!world.boss && this.boss) world.boss = this.boss;
        this.active = false;
        this.phase = app.phase = 'chase';
        document.body.classList.remove('phase-cruise');
        ['cruiseBanner', 'warningOverlay', 'countdownOverlay'].forEach((id) => {
          const el = document.getElementById(id); if (el) el.classList.add('hidden');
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
          key = 'lose_wreck'; verdict = en ? `Wrecked · monster had ${hpPct}% left` : `차량 대파 · 괴물 체력 ${hpPct}% 남음`; tone = 'bad';
        } else if (hpPct <= 20) {
          key = 'lose_near'; verdict = en ? `SO CLOSE! Only ${hpPct}% monster HP left` : `아까워요! 괴물 체력 ${hpPct}%만 남았어요`; tone = 'near';
        } else if (hpPct <= 55) {
          key = 'lose_mid'; verdict = en ? `Out of time · monster at ${hpPct}%` : `시간 부족 · 괴물 체력 ${hpPct}% 남음`; tone = 'bad';
        } else {
          key = 'lose_far'; verdict = en ? `Not even close · monster at ${hpPct}%` : `많이 부족했어요 · 괴물 체력 ${hpPct}% 남음`; tone = 'bad';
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
          const bLbl = box.querySelector('[data-db-boss-label]'); if (bLbl) bLbl.textContent = en ? 'MONSTER HP' : '괴물 체력';
        }
        const poster = document.getElementById('resultPosterBox');
        if (poster) poster.classList.add('has-debrief');
        fitResultPoster();
        setTimeout(() => HQVoice.say(key, { prio: 2, cd: 0, maxDelay: 3000 }), 450);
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
        const c = this.target;
        this.cancel();
        if (!c) return;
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
        this.active = true; this.stage = 1; this.t = 0;
        el.classList.remove('hidden');
        // The ident has been on screen since page load; give it at least 2.6 s in total.
        setTimeout(() => { if (this.stage === 1) this._toTitle(); }, Math.max(0, 2600 - performance.now()));
        document.getElementById('globeLobbyUI').classList.add('lobby-veiled');
        const go = (e) => {
          if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
          if (this.stage === 1) { this._toTitle(); return; }
          if (this.stage === 2 && performance.now() - this._t2 > 350) this.start();
        };
        el.addEventListener('pointerdown', go);
        window.addEventListener('keydown', go);
        this._go = go;
        const yr = new Date().getFullYear();
        const cr = el.querySelector('[data-ti-copy]'); if (cr) cr.textContent = `© ${yr} HERSOFT · Map data © OpenStreetMap contributors`;
      },

      _toTitle() {
        this.stage = 2; this.t = 0; this._t2 = performance.now();
        const el = document.getElementById('titleIntro');
        el.classList.add('ti-title');
      },

      start() {
        if (this.stage !== 2) return;
        this.stage = 3; this.t = 0; this.swoop = 0;
        SoundStudio.unlock();
        SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.5, rate: 0.8 });
        setTimeout(() => HQVoice.say('title', { prio: 2, cd: 0, maxDelay: 2500 }), 250);
        const el = document.getElementById('titleIntro');
        el.classList.add('ti-out');
        window.removeEventListener('keydown', this._go);
        setTimeout(() => {
          el.classList.add('hidden');
          document.getElementById('globeLobbyUI').classList.remove('lobby-veiled');
          document.getElementById('globeLobbyUI').classList.add('lobby-reveal');
        }, 900);
        setTimeout(() => { this.active = false; this.done = true; }, 1700);
      },

      update(rawDt) {
        if (!this.active) return;
        this.t += rawDt;
      },

      // Overrides the globe camera while the title is up.
      camera(rawDt) {
        if (!this.active) return;
        if (this.stage === 3) {
          this.swoop = Math.min(1, this.swoop + rawDt / 1.6);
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
    const TrainingRun = {
      KEY: 'globerun_training_v1',
      active: false, step: 0, t: 0, okT: 0, props: [], prevCity: null, seenL: 0, seenR: 0, dummyHp0: 0,
      STEPS: ['gas', 'steer', 'jump', 'dash', 'skill'],

      done() { try { return localStorage.getItem(this.KEY) === '1'; } catch (e) { return true; } },

      // Lobby START: first-timers go through training first.
      async launchFromLobby() {
        if (!this.done() && !app.activeCity.isTutorial) { await this.start(); return; }
        await launchDiveIntoCity();
      },

      async start() {
        this.prevCity = app.activeCity.isTutorial ? (this.prevCity || GLOBE_CITIES[0]) : app.activeCity;
        app.activeCity = TUTORIAL_CITY;
        await launchDiveIntoCity();
      },

      // Called by StageFlow.startCity for the tutorial city.
      begin() {
        this.active = true; this.step = 0; this.t = 0; this.okT = 0; this.seenL = this.seenR = 0;
        app.phase = 'training';
        StageFlow.boss = world.boss;
        world.boss = null;
        if (StageFlow.boss && StageFlow.boss.mesh) StageFlow.boss.mesh.visible = false;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        StageFlow._showCityWorld();
        MountSkills.reset(); PlayerCondition.reset(); TensionFX.reset();
        CoachTutorial.active = false;
        app.mode = 'driving'; app.paused = false;
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = PhysicsArena.vLat = 0;
        document.getElementById('drivingHud').classList.remove('hidden');
        document.body.classList.add('phase-training');
        document.getElementById('trainingPanel').classList.remove('hidden');
        this._render();
        HQVoice.prefetch(['tut_welcome', 'tut_gas', 'tut_steer', 'tut_jump', 'tut_dash', 'tut_skill', 'tut_nice', 'tut_done']);
        setTimeout(() => { if (this.active) HQVoice.say('tut_welcome', { prio: 2, cd: 0, maxDelay: 3000 }); }, 500);
        setTimeout(() => { if (this.active && this.step === 0) HQVoice.say('tut_gas', { prio: 1, cd: 0, maxDelay: 3000 }); }, 4200);
      },

      _text() {
        const en = app.lang === 'en', touch = CoachTutorial.isTouch(), sk = MountSkills.def();
        const auto = app.autoGas;
        return [
          { b: touch ? (auto ? 'AUTO' : '▲') : '↑', m: touch ? (auto ? (en ? 'You accelerate automatically. Get up to speed!' : '가속은 자동입니다. 속도를 올려 보세요!') : (en ? 'Hold ▲ to accelerate.' : '▲를 눌러 가속하세요.')) : (en ? 'Hold ↑ to accelerate.' : '↑를 누르고 있으면 가속합니다.') },
          { b: touch ? '◀ ▶' : '← →', m: en ? 'Steer left, then right.' : '왼쪽, 오른쪽으로 방향을 틀어 보세요.' },
          { b: touch ? '⬆' : 'SPACE', m: en ? 'Jump over the barrier!' : '앞의 장애물을 점프로 넘으세요!' },
          { b: touch ? '⚡' : 'SPACE ×2', m: touch ? (en ? 'Hold ⚡ to DASH into the target!' : '⚡를 눌러 대시! 표적을 들이받으세요!') : (en ? 'Double-tap & hold SPACE to DASH into the target!' : '스페이스를 두 번 눌러 대시! 표적을 들이받으세요!') },
          { b: touch ? '◀+▶' : '←+→', m: en ? `Press both together: skill ${sk.icon} ${sk.en}` : `양쪽을 동시에! 스킬 ${sk.icon} ${sk.ko}` }
        ][this.step];
      },

      _render() {
        const el = document.getElementById('trainingPanel');
        if (!el) return;
        const en = app.lang === 'en';
        el.querySelector('[data-tp-title]').textContent = en ? `TRAINING ${this.step + 1}/5` : `훈련 ${this.step + 1}/5`;
        const tx = this._text();
        if (tx) { el.querySelector('[data-tp-badge]').textContent = tx.b; el.querySelector('[data-tp-msg]').textContent = tx.m; }
        el.querySelector('[data-tp-dots]').innerHTML = this.STEPS.map((_, i) => `<span class="tp-dot ${i < this.step ? 'done' : (i === this.step ? 'now' : '')}"></span>`).join('');
        const hi = { 1: ['mLeftBtn', 'mRightBtn'], 2: ['mJumpBtn'], 3: ['mBoostBtn'], 4: ['mLeftBtn', 'mRightBtn'] }[this.step] || [];
        ['mJumpBtn', 'mBoostBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.toggle('coach-pulse', hi.indexOf(id) >= 0); });
      },

      _ahead(dist, lat) {
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        return { x: app.px + fx * dist + fz * (lat || 0), z: app.pz + fz * dist - fx * (lat || 0), yaw: app.heading };
      },

      _clearProps() { this.props.forEach((m) => { if (m.parent) m.parent.remove(m); }); this.props = []; },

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

      _enterStep(i) {
        this.step = i; this.t = 0;
        this._clearProps();
        const key = ['tut_gas', 'tut_steer', 'tut_jump', 'tut_dash', 'tut_skill'][i];
        if (i > 0) setTimeout(() => { if (this.active && this.step === i) HQVoice.say(key, { prio: 1, cd: 0, maxDelay: 2500 }); }, 900);
        if (i === 1) {
          this.seenL = this.seenR = 0;
          [16, 28, 40].forEach((d, k) => { const p = this._ahead(d, k % 2 ? 2.2 : -2.2); this._cone(p.x, p.z); });
        } else if (i === 2) {
          this._barrier(this._ahead(Math.max(26, Math.abs(app.speed) * 1.4), 0));
        } else if (i === 3) {
          app.boostGauge = Math.max(app.boostGauge, 70);
          this._placeDummy();
        } else if (i === 4) {
          MountSkills.cdLeft = 0;
        }
        this._render();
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
        this.okT = 1.1;
        HQVoice.say('tut_nice', { prio: 1, cd: 0 });
        SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        FXPool.addFloatingText(app.lang === 'en' ? '✅ NICE!' : '✅ 좋아요!', '#6ee7b7');
        const el = document.getElementById('trainingPanel');
        if (el) { el.classList.remove('tp-ok'); void el.offsetWidth; el.classList.add('tp-ok'); }
      },

      notify(evt) {
        if (!this.active || this.okT > 0) return;
        if (this.step === 2 && evt === 'jump') this._ok();
        else if (this.step === 4 && evt === 'skill') this._ok();
      },

      update(rawDt) {
        if (!this.active || app.mode !== 'driving' || app.paused) return;
        this.t += rawDt;
        app.hearts = app.maxHearts;
        if (this.okT > 0) {
          this.okT -= rawDt;
          if (this.okT <= 0) { if (this.step >= 4) this.finish(); else this._enterStep(this.step + 1); }
          return;
        }
        const left = app.keys.left || app.touch.left, right = app.keys.right || app.touch.right;
        if (this.step === 0) {
          if (Math.abs(app.speed) > 11 && this.t > 1.2) this._ok();
        } else if (this.step === 1) {
          if (left && !right) this.seenL += rawDt;
          if (right && !left) this.seenR += rawDt;
          if (this.seenL > 0.25 && this.seenR > 0.25) this._ok();
        } else if (this.step === 3) {
          const b = world.boss;
          if (b && b.hp < this.dummyHp0) { this._ok(); }
          else if (b && Math.hypot(b.x - app.px, b.z - app.pz) > 70 && this.t > 3) this._placeDummy();
          if (app.boostGauge < 35 && app.boostTimer <= 0 && app.superDashTimer <= 0) app.boostGauge = 70;
        }
        if (this.t > 25 && this.step !== 4) this._ok();  // never leave anyone stuck
      },

      finish() {
        this.active = false;
        try { localStorage.setItem(this.KEY, '1'); localStorage.setItem(CoachTutorial.KEY, '1'); } catch (e) {}
        this._clearProps();
        HQVoice.say('tut_done', { prio: 2, cd: 0, maxDelay: 3000 });
        document.getElementById('trainingPanel').classList.add('hidden');
        const d = document.getElementById('trainingDone');
        const en = app.lang === 'en';
        d.querySelector('[data-td-msg]').textContent = en ? 'You know the basics. Time for a real monster.' : '기본 조작 완료! 이제 진짜 괴물을 잡으러 갑시다.';
        d.querySelector('[data-td-go]').textContent = en ? 'FIRST MISSION ▶' : '첫 임무 출격 ▶';
        d.querySelector('[data-td-lobby]').textContent = en ? 'Back to globe' : '지구본으로';
        d.classList.remove('hidden');
        app.paused = true;
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },

      abort() {
        this.active = false;
        this._clearProps();
        document.body.classList.remove('phase-training');
        ['trainingPanel', 'trainingDone'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
        ['mJumpBtn', 'mBoostBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.remove('coach-pulse'); });
        if (app.activeCity && app.activeCity.isTutorial) app.activeCity = this.prevCity || GLOBE_CITIES[0];
      },

      async goFirstMission() {
        app.paused = false;
        const target = this.prevCity || GLOBE_CITIES[0];
        this.abort();
        app.activeCity = target;
        focusGlobeOnCity(target, false, true);
        await launchDiveIntoCity();
      },

      skip() {
        try { localStorage.setItem(this.KEY, '1'); localStorage.setItem(CoachTutorial.KEY, '1'); } catch (e) {}
        this.active = false;
        this.goFirstMission();
      }
    };

    // Shrink the result poster to fit short (landscape phone) screens so its buttons stay reachable.
    function fitResultPoster() {
      const box = document.getElementById('resultPosterBox');
      const modal = document.getElementById('stageFinishModal');
      if (!box || !modal || modal.classList.contains('hidden')) return;
      box.style.transform = 'none';
      const h = box.offsetHeight + 28, avail = window.innerHeight - 12;
      const k = Math.min(1, avail / Math.max(1, h));
      box.style.transform = k < 0.999 ? `scale(${k.toFixed(3)})` : 'none';
    }
    window.addEventListener('resize', () => fitResultPoster());
