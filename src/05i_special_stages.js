
    // =========================================================================
    // 8I. SPECIAL STAGES
    //     SpecialStages     : which special city comes next after a win (two bonus
    //                         stages mid-tour, the Antarctic final after the last city).
    //     BonusRunner       : shared setup, countdown, HUD and result for bonus stages.
    //     RingRush          : sunny coastal bonus, fly through golden rings on the clock.
    //     BonusEscape       : the Titan chases YOU through a walled road grid; survive the clock.
    //                         Not a bonus: the tour does not go on until you escape.
    //     FinalBossDirector : the giant final boss breaks apart and transforms twice.
    //     WaterSplashFX     : droplet spray, entry bursts and foam rings on water.
    // =========================================================================

    const RING_CITY = {
        id: 'bonus-rings', isBonus: true, bonusKind: 'rings', noOsm: true, circuit: 'rings', forceWeather: 'clear', stageSec: 45,
        flag: '🌺', name: '보너스: 하와이 링 러시', nameEn: 'Bonus: Hawaii Ring Rush', lat: 21.276, lon: -157.827, utcOffsetH: -10,
        heroKind: 'countryside', regionType: 'countryside', waterSide: 'south', waterKind: 'ocean', floraKind: 'palm_tree',
        groundHex: 0x84cc16, taxiHex: 0xf472b6, busHex: 0x22d3ee,
        boss: { kind: 'shark_buggy', cityTheme: 'busan_shark', locomotion: 'wheels', canTransform: false, weaponKind: 'mine', emoji: '🦈', name: '서핑 상어', nameEn: 'Surf Shark', primaryHex: 0x0ea5e9, accentHex: 0xfde047, baseMps: 28, spdPct: 80, armPct: 70 },
        attractions: [
          { kind: 'hansando_lighthouse', icon: '🌺', name: '와이키키 등대', nameEn: 'Waikiki Lighthouse', x: 150, z: -90 }
        ]
      };
    BONUS_CITY.bonusKind = 'escape';

    // Monster Grand Prix: a closed racing circuit (barriers, curbs, start gantry), 3 laps against
    // the monsters already beaten. No traffic, no pedestrians, no damage.
    const GP_CITY = {
        id: 'bonus-grandprix', isBonus: true, bonusKind: 'grandprix', noOsm: true, circuit: 'gp', noTraffic: true, forceWeather: 'clear', stageSec: 170,
        flag: '🏁', name: '보너스: 몬스터 그랑프리', nameEn: 'Bonus: Monster Grand Prix', lat: 50.437, lon: 5.971, utcOffsetH: 1,
        heroKind: 'countryside', regionType: 'countryside', waterSide: 'north', waterKind: 'river', floraKind: 'pine_tree',
        groundHex: 0x4d9a2a, taxiHex: 0xef4444, busHex: 0xfacc15,
        boss: Object.assign({}, GLOBE_CITIES[0].boss),
        attractions: [
          { kind: 'hansando_lighthouse', icon: '🏁', name: '그랑프리 관제탑', nameEn: 'Race Control', x: -120, z: -235 }
        ]
      };

    const SpecialStages = {
      KEY: 'globerun_special_v1',
      state: { done: {}, finalBeaten: false, perks: { hearts: 0, power: 0 } },
      // Bonus stages are flown to once, after this many regular cities are cleared.
      // Three bonus stages spread over the tour: Ring Rush, Monster Grand Prix, Titan escape.
      BONUSES: [{ city: RING_CITY, after: 3 }, { city: GP_CITY, after: 7 }, { city: BONUS_CITY, after: 11 }],
      // SpecialStages is the owner of the tour's completed stages and
      // permanent rewards. Only real stage IDs, explicit completion flags
      // and the issued perk values may participate in the union/max merge.
      _merged(...sources) {
        const out = { done: {}, finalBeaten: false, perks: { hearts: 0, power: 0 } };
        const won = v => v === true || v === 1;
        for (const sp of sources) {
          if (!sp || typeof sp !== 'object' || Array.isArray(sp)) continue;
          for (const { city } of this.BONUSES) if (won(sp.done?.[city.id])) out.done[city.id] = true;
          if (won(sp.finalBeaten)) out.finalBeaten = true;
          if (sp.endingSeen === true) out.endingSeen = true;
          else if (sp.endingSeen === false && out.endingSeen === undefined) out.endingSeen = false;
          // Legacy numeric strings are recoverable; unrelated or malformed
          // values cannot turn a reward into NaN, a concatenation, or extra power.
          const pk = sp.perks;
          if (pk?.hearts === 1 || pk?.hearts === '1') out.perks.hearts = 1;
          if (pk?.power === 0.2 || pk?.power === '0.2') out.perks.power = 0.2;
        }
        return out;
      },
      load() {
        try { this.state = this._merged(JSON.parse(localStorage.getItem(this.KEY) || 'null')); } catch (e) {}
      },
      // All of these rewards last for the tour. Include wins from another tab
      // without mutating live state when Firestore retries a transaction.
      snapshot(remote) {
        let local;
        if (CloudSave.newGameAt === CloudSave._localNewGame()) {
          try { local = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) {}
        }
        return this._merged(this.state, local, remote);
      },
      save() {
        this.state = this.snapshot();
        CloudSave.storeTour(this.KEY, this.state);
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      isSpecial(c) { return !!(c && (c.isBonus || c.isFinal)); },
      // Permanent upgrades won in bonus stages: extra max heart (Ring Rush), ram power (Escape).
      perks() { return this.state.perks || { hearts: 0, power: 0 }; },
      grant(kind, amount) { const p = this.perks(); p[kind] = Math.max(p[kind] || 0, amount); this.state.perks = p; this.save(); },
      // The Titan escape must be cleared before the tour goes on (once 11 cities are cleared).
      mandatory() {
        const n = countClearedWorldRegions();
        // from 11 cities on, and still with all 15 (two devices' cities merged can jump past 14)
        if (n >= 11 && !this.state.done[BONUS_CITY.id] && !this.state.finalBeaten) return BONUS_CITY;
        return null;
      },
      // Called after a regular win: returns the special city to fly to, or null.
      pickNext() {
        const n = countClearedWorldRegions();
        if (n >= GLOBE_CITIES.length && !this.state.finalBeaten && !this.mandatory()) return FINAL_CITY;
        for (const b of this.BONUSES) if (n >= b.after && !this.state.done[b.city.id]) return b.city;
        return null;
      }
    };
    SpecialStages.load();

    // ---------------------------------------------------------------------------------------
    // ---------------------------------------------------------------------------------------
    // CELEBRATION: a bonus stage's goal is reached. Party poppers fire confetti up from both
    // bottom corners (twice), a shower of paper falls from the top, and the result's own words
    // pop in as a big gold banner; the result card then comes up under the falling confetti
    // (opt.then, called on the show's own clock so the banner is gone first even on a slow phone).
    // One 2D canvas over the game, stepped by the game loop (no timers, no loop of its own); a
    // show is one fresh object made at its start, and it ends with the run (RUN_RELEASES).
    const Celebration = {
      show: null,
      COLORS: ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f1c', '#ffffff', '#facc15', '#f472b6'],

      start(opt = {}) {
        let cv = document.getElementById('celebrateCanvas');
        if (!cv) { cv = document.createElement('canvas'); cv.id = 'celebrateCanvas'; document.body.appendChild(cv); }
        const dpr = Math.min(2, window.devicePixelRatio || 1), W = window.innerWidth || 800, H = window.innerHeight || 600;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        cv.classList.add('on');
        let bn = document.getElementById('celebrateBanner');
        if (!bn) { bn = document.createElement('div'); bn.id = 'celebrateBanner'; document.body.appendChild(bn); }
        bn.className = '';
        if (opt.title) { bn.textContent = '🎉 ' + opt.title + ' 🎉'; void bn.offsetWidth; bn.className = 'on'; }
        const big = !!opt.big;
        this.show = {
          t: 0, W, H, dpr, ctx: cv.getContext('2d'), cv, bn, parts: [],
          volleys: big ? [0, 0.55, 1.2] : [0, 0.6], fired: 0,
          rain: big ? 3.2 : 2.4, rainAcc: 0, bannerOff: opt.title ? 1.55 : -1, cap: big ? 560 : 420,
          then: opt.then || null, thenAt: 1.75
        };
        SoundStudio.playConfettiPop && SoundStudio.playConfettiPop();
      },

      _piece(S, x, y, vx, vy) {
        const kind = Math.random();
        return {
          x, y, vx, vy,
          w: (kind < 0.18 ? 4 : 7 + Math.random() * 6) * (S.W < 700 ? 0.85 : 1),
          h: kind < 0.18 ? 16 + Math.random() * 10 : 4 + Math.random() * 6,   // a few long streamers
          round: kind > 0.9, color: this.COLORS[(Math.random() * this.COLORS.length) | 0],
          rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12,
          flip: Math.random() * 6.28, vf: 6 + Math.random() * 8, sway: Math.random() * 6.28
        };
      },

      _volley(S) {
        const n = Math.min(90, Math.max(0, S.cap - S.parts.length) >> 1), sp = Math.max(S.H, 500);
        [0, 1].forEach((side) => {
          for (let i = 0; i < n; i++) {
            const a = (side ? -1 : 1) * (0.18 + Math.random() * 0.42), v = sp * (1.05 + Math.random() * 0.75);
            S.parts.push(this._piece(S, side ? S.W + 10 : -10, S.H + 10, Math.sin(a) * v, -Math.cos(a) * v));
          }
        });
        if (S.fired > 0) SoundStudio.playConfettiPop && SoundStudio.playConfettiPop();
      },

      update(dt) {
        const S = this.show;
        if (!S || !(dt > 0)) return;
        S.t += dt;
        while (S.fired < S.volleys.length && S.t >= S.volleys[S.fired]) { this._volley(S); S.fired++; }
        if (S.t < S.rain && S.parts.length < S.cap) {
          S.rainAcc += dt * 90;
          for (; S.rainAcc >= 1; S.rainAcc--) S.parts.push(this._piece(S, Math.random() * S.W, -20 - Math.random() * 40, (Math.random() - 0.5) * 60, 60 + Math.random() * 120));
        }
        if (S.bannerOff >= 0 && S.t >= S.bannerOff) { S.bannerOff = -1; S.bn.className = 'off'; }
        if (S.then && S.t >= S.thenAt) { const f = S.then; S.then = null; f(); if (this.show !== S) return; }
        const g = 620, c = S.ctx;
        c.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
        c.clearRect(0, 0, S.W, S.H);
        const fade = Math.max(0, Math.min(1, (6.5 - S.t) / 1.5));
        c.globalAlpha = fade;
        for (let i = S.parts.length - 1; i >= 0; i--) {
          const q = S.parts[i];
          // Paper: falls slowly once the pop's push is spent, swaying and flipping as it goes.
          q.vy += g * dt; q.vx *= Math.pow(0.35, dt); q.vy *= Math.pow(q.vy > 0 ? 0.12 : 0.6, dt);
          q.sway += dt * 3.2; q.x += (q.vx + Math.sin(q.sway) * 38) * dt; q.y += q.vy * dt;
          q.rot += q.vr * dt; q.flip += q.vf * dt;
          if (q.y > S.H + 40 && q.vy > 0) { S.parts.splice(i, 1); continue; }
          c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.scale(1, Math.cos(q.flip));
          c.fillStyle = q.color;
          if (q.round) { c.beginPath(); c.arc(0, 0, q.w * 0.45, 0, 6.283); c.fill(); }
          else c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h);
          c.restore();
        }
        c.globalAlpha = 1;
        if (S.t > 6.5 || (S.t > S.rain && S.fired >= S.volleys.length && !S.parts.length)) this.stop();
      },

      stop() {
        const S = this.show;
        this.show = null;
        const cv = document.getElementById('celebrateCanvas');
        if (cv) { cv.classList.remove('on'); const c = S && S.ctx; if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); } }
        const bn = document.getElementById('celebrateBanner');
        if (bn) bn.className = '';
      }
    };

    const BonusRunner = {
      active: null, phase: 'off', t: 0, countStep: -1, hits: 0,

      // Common entry: the city is built; hide the regular monster and run the intro.
      start(stage) {
        this.active = stage; this.phase = 'intro'; this.t = 0; this.countStep = -1; this.hits = 0;
        StageFlow.active = false;
        this.boss = world.boss; world.boss = null;
        if (this.boss && this.boss.mesh) this.boss.mesh.visible = false;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        StageFlow._showCityWorld();
        MountSkills.reset(); PlayerCondition.reset(); TensionFX.reset(); ItemRoulette.reset(); WaterAlert.reset();
        app.mode = 'driving'; app.paused = false;
        app.phase = 'bonusintro';
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = PhysicsArena.vLat = 0;
        app.timeLeft = app.stageMaxSec;
        app.damageTaken = 0;
        document.getElementById('drivingHud').classList.remove('hidden');
        document.body.classList.add('phase-bonus');
        stage.setup(this);
        if (stage.flyby && stage.flyby(() => { if (this.active === stage) { this.t = 0; this._banner(stage); } })) return;
        this._banner(stage);
      },

      _banner(stage) {
        const w = document.getElementById('warningOverlay');
        const word = w && w.querySelector('.warn-word'), sub = document.getElementById('warningSub');
        if (w) {
          this._word = word ? word.textContent : 'WARNING';
          if (word) word.textContent = stage === BonusEscape ? 'ESCAPE' : 'BONUS';
          if (sub) sub.textContent = stage.subtitle();
          w.classList.add('bonus-look');
          w.classList.remove('hidden'); w.classList.remove('warning-run'); void w.offsetWidth; w.classList.add('warning-run');
        }
        stage.introSound();
        this._hud(true);
      },

      _restoreWarning() {
        const w = document.getElementById('warningOverlay');
        if (!w) return;
        w.classList.add('hidden'); w.classList.remove('bonus-look');
        const word = w.querySelector('.warn-word'); if (word) word.textContent = 'WARNING';
        const sub = document.getElementById('warningSub'); if (sub) sub.textContent = 'MONSTER DETECTED';
      },

      _hud(on) {
        let el = document.getElementById('bonusHud');
        if (!el) { el = document.createElement('div'); el.id = 'bonusHud'; document.body.appendChild(el); }
        el.classList.toggle('hidden', !on);
      },
      setHud(html, warn) {
        // Create the element on first use: a stage may write its counter before the HUD is shown.
        let el = document.getElementById('bonusHud');
        if (!el) { el = document.createElement('div'); el.id = 'bonusHud'; el.className = 'hidden'; document.body.appendChild(el); }
        if (el) { el.innerHTML = html; el.classList.toggle('bh-warn', !!warn); }
      },

      update(rawDt) {
        const st = this.active;
        if (!st || app.mode !== 'driving' || app.paused) return;
        this.t += rawDt;
        if (this.phase !== 'run') { app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0; }
        if (this.phase === 'intro') {
          if (this.t > 1.4) { this._restoreWarning(); this.phase = 'count'; this.t = 0; StageFlow.showCountdown(); }
        } else if (this.phase === 'count') {
          const step = Math.floor(this.t / 0.65);
          if (step !== this.countStep) {
            this.countStep = step;
            if (step <= 2) StageFlow.countBeat(step);
            else {
              StageFlow.countBeat(3);
              StageFlow.finishCountdown();
              this.phase = 'run'; app.phase = 'bonus';
              app.timeLeft = app.stageMaxSec;
              st.go && st.go();
            }
          }
        }
        st.update(rawDt, this.phase === 'run');
      },

      // Ends the stage (time up or hearts gone), shows the result and flies on to the next city.
      finish(success) {
        const st = this.active;
        if (!st) return;
        if (staleRun()) { abandonStaleRun(); return; }
        // One outcome per run (RunEnd): the K.O. or the podium that already decided it may carry on.
        const kind = success ? 'win' : 'loss';
        if (typeof RunEnd !== 'undefined' && !RunEnd.is(kind) && !RunEnd.settle(kind)) return;
        // A stage with a ceremony (the Grand Prix podium) plays it first, then comes back here.
        if (st.ceremony && !st.ceremonyDone) { app.mode = 'gpPodium'; st.ceremony(() => { if (this.active !== st) return; app.mode = 'driving'; this.finish(success); }); return; }
        this.active = null; this.phase = 'off';
        app.mode = 'stageClear'; app.lastRunWon = !!success; app.speed = 0;
        document.body.classList.remove('phase-bonus');
        this._hud(false);
        const r = st.result(success);
        // Bonus stars count toward the star shop like city stars.
        if (!app.cityStars) app.cityStars = {};
        app.cityStars[app.activeCity.id] = Math.max(app.cityStars[app.activeCity.id] || 0, r.stars || 0);
        savePbRecords();
        app.bonusReward = null;
        if (st.cleanup) st.cleanup();
        const mustRetry = st === BonusEscape && !success;
        // A bonus stage counts as done once it has been played to its end (leaving half-way keeps
        // it for next time); the escape only once you get away.
        if (st !== BonusEscape || success) { SpecialStages.state.done[app.activeCity.id] = true; SpecialStages.save(); }
        if (success) Journey.won(app.activeCity, true); else Journey.lost(app.activeCity.id);
        // The escape must be passed and follows the difficulty, so it counts toward the tour's mark.
        if (success && st === BonusEscape && typeof GameMode !== 'undefined') GameMode.noteWin();
        if (typeof Trophies !== 'undefined') Trophies.checkState();
        if (mustRetry) {
          // Caught: like losing a city, the only way on is to try again (retry or START from the globe).
          if (typeof RetryCushion !== 'undefined') RetryCushion.lost(app.activeCity.id);
          app.pendingWinPoster = null;
          showResultPoster(0, r.stamp, `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`, r.value, r.note, false);
          return;
        }
        // This stage's own result (the poster and the flight card read it), not the last city's.
        // the same stop the NEXT button and the auto flight go to
        const nextC = app.lastRunWon ? nextStopAfterWin() : (pendingSpecialCity() || ensureLockedRandomRegion());
        {
          const d = I18N[app.lang] || I18N.ko;
          app.pendingWinPoster = { stars: r.stars ?? 1, stamp: r.stamp, title: `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`, curVal: r.value, deltaMsg: r.note,
            nextRandText: nextC ? `${d.nextRandomLabel} ${nextC.flag} ${getCityDisplayName(nextC)}` : '', first: false, replay: false, starsGained: 0 };
        }
        const showPoster = () => {
          showResultPoster(r.stars, r.stamp, `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`, r.value, r.note, true);
          // A bonus stage scores rings or hits, not a lap time: label it as the result and drop the time BEST row.
          const curLbl = document.getElementById('resCurLabel');
          if (curLbl) curLbl.textContent = app.lang === 'en' ? '🏁 RESULT' : '🏁 결과';
          const bestRow = document.getElementById('resBestRow');
          if (bestRow) bestRow.classList.add('hidden');
          const rules = document.getElementById('resStarRules');
          if (rules) { rules.innerHTML = r.rules.map((t, i) => `<div class="sr-row ${i < r.stars ? '' : 'off'}"><span class="sr-mark">${i < r.stars ? '✔' : '·'}</span><span>${'★'.repeat(i + 1)} ${t}</span></div>`).join(''); rules.classList.remove('hidden'); }
          // A reached goal already has its fanfare; the short trill is for a run that ends below it.
          if (success && !goal) { SoundStudio.playMissionCompleteTrill && SoundStudio.playMissionCompleteTrill(); }
          if (nextC && app.autoFly !== false) AutoAdvance.start(nextC, 6.5);
        };
        // Goal reached (a star or more): confetti, the result's words in gold and the fanfare at the
        // stage's end, then the result card. The grand prix celebrates on its own podium.
        const goal = success && (r.stars || 0) >= 1 && !st.ceremony;
        const end = goal ? () => {
          document.getElementById('drivingHud').classList.add('hidden');   // the stage is over: clear the view for the show
          Celebration.start({ title: r.stamp, big: r.stars >= 3, then: showPoster });
          SoundStudio.playPodiumTheme && SoundStudio.playPodiumTheme(true);
        } : showPoster;
        // After the Titan escape the Titan has one more line before the result.
        if (st === BonusEscape) Story.playOnce('escape_after', end); else end();
      },

      abort() {
        if (!this.active) return;
        if (this.active.cleanup) this.active.cleanup();
        this.active = null; this.phase = 'off';
        document.body.classList.remove('phase-bonus');
        this._restoreWarning();
        this._hud(false);
      }
    };

    // ---------------------------------------------------------------------------------------
    // RING RUSH: golden rings in slalom lines along the coast road, a few high ones over the
    // jump ramps. Each ring rings a little higher while the combo lasts.
    const RingRush = {
      rings: [], got: 0, combo: 0, comboT: 0,
      subtitle() { return app.lang === 'en' ? 'RING RUSH · fly through the golden rings!' : '링 러시 · 황금 링을 통과하세요!'; },
      introSound() { this._chime(0, 0.12); TourScope.later(() => this._chime(4, 0.12), 140, 'run'); TourScope.later(() => this._chime(7, 0.14), 280, 'run'); },

      setup() {
        this.cleanup();
        this.got = 0; this.combo = 0; this.comboT = 0;
        // Big, thick, polished gold rings: a gold matcap (bright streaks like a studio-lit metal
        // toy, the same in any light and cheap on phones) plus a star glint that runs around each ring.
        const R = this.RING_R, TUBE = this.RING_TUBE;
        const mat = new THREE.MeshMatcapMaterial({ matcap: this._goldMatcap(), fog: false, toneMapped: false });
        const geo = new THREE.TorusGeometry(R, TUBE, 18, 48);
        const glintMat = new THREE.SpriteMaterial({ map: this._glintTex(), color: 0xfffbe6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const place = (x, z, y, yaw) => {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z); m.rotation.y = yaw;
          const g = new THREE.Sprite(glintMat.clone());
          g.scale.setScalar(1.6); m.add(g);
          cityWorldGroup.add(m);
          this.rings.push({ mesh: m, glint: g, x, y, z, got: false, spin: Math.random() * 6, nx: Math.sin(yaw), nz: Math.cos(yaw), side: null, gotT: 0 });
        };
        world.edges.forEach((e, k) => {
          if (e.len < 40 || e.name === 'Cross Straight') return;
          const n = Math.min(3, Math.floor(e.len / 18));
          const yaw = Math.atan2(e.dx, e.dz);
          for (let i = 0; i < n; i++) {
            const t = 0.18 + (i / Math.max(1, n - 1)) * 0.64;
            const lat = Math.sin(i * 0.9 + k) * Math.min(3.2, e.halfW * 0.35);
            place(e.ax + e.dx * t + e.nx * lat, e.az + e.dz * t + e.nz * lat, R + TUBE + 0.15, yaw);
          }
        });
        // High rings right after each jump ramp.
        (OpeningActionGuide.pads || []).forEach((p) => {
          if (p.kind !== 'jump') return;
          const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
          place(p.x + fx * 12, p.z + fz * 12, 6.4, p.yaw);
          place(p.x + fx * 20, p.z + fz * 20, 5.4, p.yaw);
        });
        this.total = this.rings.length;
        this.goal = Math.min(30, this.total);   // a fixed, clear target: 30 rings
        this.reached = false;
        BonusRunner.setHud(this._hudHtml());
      },
      RING_R: 2.6, RING_TUBE: 0.5,
      // Gold matcap: dark amber rim, warm gold body, a hot white highlight top-left and a second
      // softer one low right, with a few bright bands like a reflected studio light.
      _goldMatcap() {
        if (this._mc) return this._mc;
        const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d');
        const base = g.createRadialGradient(S * 0.42, S * 0.38, S * 0.05, S * 0.5, S * 0.5, S * 0.5);
        base.addColorStop(0, '#fff3b0'); base.addColorStop(0.28, '#f2c53d'); base.addColorStop(0.62, '#c8901a');
        base.addColorStop(0.86, '#7a4d08'); base.addColorStop(1, '#3d2402');
        g.fillStyle = base; g.fillRect(0, 0, S, S);
        const spot = (x, y, r, a) => { const h = g.createRadialGradient(x, y, 0, x, y, r); h.addColorStop(0, `rgba(255,255,245,${a})`); h.addColorStop(1, 'rgba(255,250,220,0)'); g.fillStyle = h; g.fillRect(0, 0, S, S); };
        spot(S * 0.33, S * 0.27, S * 0.2, 1); spot(S * 0.68, S * 0.74, S * 0.16, 0.55);
        g.globalCompositeOperation = 'lighter';
        [[0.18, 0.1], [0.46, 0.06], [0.6, 0.05]].forEach(([y, a]) => { g.fillStyle = `rgba(255,240,180,${a})`; g.beginPath(); g.ellipse(S * 0.5, S * y, S * 0.42, S * 0.035, -0.35, 0, Math.PI * 2); g.fill(); });
        g.globalCompositeOperation = 'destination-in';
        g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
        return (this._mc = new THREE.CanvasTexture(c));
      },
      // Four-point star glint.
      _glintTex() {
        if (this._gt) return this._gt;
        const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d'), m = S / 2;
        const core = g.createRadialGradient(m, m, 0, m, m, m * 0.45); core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(0.3, 'rgba(255,245,200,0.6)'); core.addColorStop(1, 'rgba(255,230,150,0)');
        g.fillStyle = core; g.fillRect(0, 0, S, S);
        g.fillStyle = 'rgba(255,255,240,0.95)';
        [[m * 0.96, 3], [m * 0.6, 2]].forEach(([len, w], k) => {
          g.save(); g.translate(m, m); g.rotate(k ? Math.PI / 4 : 0);
          for (let i = 0; i < 2; i++) { g.rotate(Math.PI / 2 * i); g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -w, len, 0); g.quadraticCurveTo(0, w, -len, 0); g.fill(); }
          g.restore();
        });
        return (this._gt = new THREE.CanvasTexture(c));
      },

      // Big counter: rings collected over the GOAL (reaching it wins a permanent extra heart).
      _hudHtml() {
        const en = app.lang === 'en';
        return `<span class="bh-title">🌺 ${en ? 'GOAL' : '목표'}</span><span class="bh-big ${this.reached ? 'ok' : ''}"><b>${this.got}</b><i>/</i>${this.goal}</span>` +
          `<span class="bh-note">${this.reached ? (en ? '❤️ +1 earned!' : '❤️ +1 획득!') : (en ? 'reach it: ❤️ +1' : '달성 시 ❤️ +1')}</span>${this.combo > 1 ? `<span class="bh-combo">x${this.combo}</span>` : ''}`;
      },

      // Bright pentatonic blip, one step higher for every ring in a combo.
      _chime(step, gain) {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const scale = [0, 2, 4, 7, 9];
        const semis = scale[step % 5] + 12 * Math.floor(step / 5);
        const f = 880 * Math.pow(2, semis / 12);
        const t = ss.ctx.currentTime;
        [[f, 'triangle', gain || 0.1], [f * 2, 'sine', (gain || 0.1) * 0.4]].forEach(([fr, type, g]) => {
          const o = ss.ctx.createOscillator(), a = ss.ctx.createGain();
          o.type = type; o.frequency.value = fr;
          a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.005); a.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
          o.connect(a).connect(ss.sfxGain); o.start(t); o.stop(t + 0.37);
        });
      },

      // A short rush of air through the ring: band-passed noise sweeping up.
      _whoosh(c) {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const ctx = ss.ctx, t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.3);
        if (!this._noise || this._noise.length !== len) { this._noise = ctx.createBuffer(1, len, ctx.sampleRate); const d = this._noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
        const src = ctx.createBufferSource(); src.buffer = this._noise;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
        bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(5200 + Math.min(4, c) * 300, t + 0.22);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.28, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
        src.connect(bp).connect(g).connect(ss.sfxGain); src.start(t); src.stop(t + 0.3);
      },

      // One ring, the moment the car goes through it: a beat of hit-stop, a punch of zoom and blur,
      // a rush of air, a chime that climbs with the combo, the ring flashing white and shrinking into
      // the car, gold sparks and shockwave, a gold flash on the screen edges, a speed kick, the counter
      // jumping and a tap of haptics.
      _pickupFx(r) {
        const c = this.combo;
        this._chime(c - 1, 0.22);
        this._whoosh(c);
        PhysicsArena.hitStopTimer = Math.max(PhysicsArena.hitStopTimer || 0, c % 5 === 0 ? 0.05 : 0.025);
        FeelFX.zoomKick = Math.min(1.2, (FeelFX.zoomKick || 0) + (c % 5 === 0 ? 0.6 : 0.38));
        FeelFX.flash = Math.max(FeelFX.flash || 0, 0.12); FeelFX.flashColor.setHex(0xfde047);
        if (typeof SfxBank !== 'undefined') SfxBank.play('coin_0', { gain: 0.55, rate: 1 + Math.min(0.6, (c - 1) * 0.05) });
        if (c % 5 === 0 && typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.4, rate: 1.4 });
        FXPool.spawnBurst(r.x, r.y, r.z, 0xfde047, 36);
        FXPool.spawnBurst(r.x, r.y, r.z, 0xffffff, 18);
        FXPool.spawnShockwave(r.x, r.y, r.z, 0xfacc15, 5 + Math.min(4, c * 0.3));
        if (r.mesh && r.mesh.material) {
          const old = r.mesh.material;
          r.mesh.material = old.clone(); r.mesh.material.color.setRGB(1.8, 1.7, 1.3);
          // The base material is shared by the uncollected rings. Once its last
          // user clones it, no scene traversal can find it to dispose it later.
          if (!this.rings.some((other) => other.mesh.material === old)) old.dispose();
        }
        if (r.glint) { r.glint.material.opacity = 1; r.glint.scale.setScalar(4.5); }
        app.boostTimer = Math.max(app.boostTimer || 0, 0.35);
        app.speed = Math.min(app.speed + 1.5, (app.maxSpeed || 40) * 1.08);
        TourScope.later(() => { if (this.rings.length) FXPool.spawnBurst(app.px, (app.py || 0) + 1.2, app.pz, 0xfde047, 14); }, 220, 'run');
        FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + 0.06);
        let fl = document.getElementById('ringFlash');
        if (!fl) { fl = document.createElement('div'); fl.id = 'ringFlash'; document.body.appendChild(fl); }
        fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
        let cc = document.getElementById('ringCombo');
        if (!cc) { cc = document.createElement('div'); cc.id = 'ringCombo'; document.body.appendChild(cc); }
        cc.textContent = c > 1 ? `💍 +1  ×${c}` : '💍 +1';
        cc.classList.remove('go'); void cc.offsetWidth; cc.classList.add('go');
        if (navigator.vibrate) { try { navigator.vibrate(c % 5 === 0 ? [25, 30, 40] : 22); } catch (e) {} }
        // the counter jumps
        TourScope.later(() => { const big = document.querySelector('#bonusHud .bh-big'); if (big) { big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); } }, 0, 'run');
      },

      update(dt, running) {
        const now = performance.now() * 0.001;
        if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0 && this.combo) { this.combo = 0; BonusRunner.setHud(this._hudHtml()); } }
        for (const r of this.rings) {
          if (r.got) {
            // a white-hot pop, then the ring spins shut into the car
            if (!r.mesh.visible) continue;
            r.gotT += dt;
            const k = r.gotT;
            if (k < 0.07) r.mesh.scale.setScalar(1 + k / 0.07 * 0.3);
            else {
              const u = Math.min(1, (k - 0.07) / 0.24);
              r.mesh.scale.setScalar(1.3 * (1 - u) * (1 - u));
              r.mesh.rotation.y += dt * 22;
              r.mesh.position.x += (app.px - r.mesh.position.x) * Math.min(1, dt * 14);
              r.mesh.position.y += ((app.py || 0) + 1.2 - r.mesh.position.y) * Math.min(1, dt * 14);
              r.mesh.position.z += (app.pz - r.mesh.position.z) * Math.min(1, dt * 14);
              if (u >= 1) r.mesh.visible = false;
            }
            if (r.glint) r.glint.material.opacity = Math.max(0, 1 - k * 4);
            continue;
          }
          r.mesh.rotation.z = Math.sin(now * 2 + r.spin) * 0.15;
          r.mesh.position.y = r.y + Math.sin(now * 2.4 + r.spin) * 0.18;
          if (r.glint) {
            // The glint slides around the upper rim and flares now and then.
            const a = 0.9 + Math.sin(now * 0.7 + r.spin) * 1.1, rr = this.RING_R + this.RING_TUBE * 0.6;
            r.glint.position.set(Math.cos(a) * rr, Math.sin(a) * rr, this.RING_TUBE * 0.9);
            const f = Math.pow(Math.max(0, Math.sin(now * 2.6 + r.spin * 3)), 6);
            r.glint.material.opacity = 0.25 + 0.75 * f;
            r.glint.material.rotation = now * 0.8 + r.spin;
            r.glint.scale.setScalar(1.1 + 1.6 * f);
          }
          if (!running) continue;
          // Taken at the moment the car passes the ring, not when it first comes near: as it crosses
          // the ring's plane, or at its closest point. The reach is as forgiving as before (3.7 m).
          const dx = app.px - r.x, dz = app.pz - r.z, d2 = dx * dx + dz * dz;
          if (d2 > 64) { r.side = null; r.prevD2 = null; continue; }
          const along = dx * r.nx + dz * r.nz;
          const side = along >= 0 ? 1 : -1, prevSide = r.side, prevD2 = r.prevD2;
          const dy = (app.py || 0) + 1.2 - r.y;
          const x0 = r.prevX, z0 = r.prevZ, y0 = r.prevY;
          r.side = side; r.prevD2 = d2;
          r.prevX = dx; r.prevZ = dz; r.prevY = dy;
          const crossed = prevSide !== null && prevSide !== side;
          const leaving = prevD2 != null && d2 > prevD2 + 1e-4;
          if (!crossed && !leaving) continue;
          if (d2 >= 14 || Math.abs(dy) > this.RING_R + 0.2) {
            // At low frame rates the first sample past the ring may already be
            // outside it. Check the crossing or closest point with the same limits.
            const vx = dx - x0, vz = dz - z0, len2 = vx * vx + vz * vz;
            if (!(len2 > 0 && len2 <= 64)) continue;
            const before = x0 * r.nx + z0 * r.nz;
            const t = crossed ? before / (before - along)
              : Math.max(0, Math.min(1, -(x0 * vx + z0 * vz) / len2));
            const x = x0 + vx * t, z = z0 + vz * t;
            if (x * x + z * z >= 14 || Math.abs(y0 + (dy - y0) * t) > this.RING_R + 0.2) continue;
          }
          r.got = true; this.got++;
          this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 1.6;
          this._pickupFx(r);
          app.boostGauge = Math.min(100, app.boostGauge + 3);
          if (this.combo === 5 || this.combo === 10 || this.combo === 15) FXPool.addFloatingText(app.lang === 'en' ? `✨ ${this.combo} RING COMBO!` : `✨ ${this.combo}연속 링!`, '#fde047');
          if (!this.reached && this.got >= this.goal) {
            this.reached = true;
            FXPool.addFloatingText(app.lang === 'en' ? '🎉 GOAL! Max hearts +1' : '🎉 목표 달성! 최대 하트 +1', '#fb7185');
            [0, 2, 4, 7].forEach((k, i) => TourScope.later(() => this._chime(k + 5, 0.13), i * 90, 'run'));
          }
          BonusRunner.setHud(this._hudHtml());
          if (this.got >= this.total) { app.timeLeft = Math.min(app.timeLeft, 0.01); }
        }
      },

      result(success) {
        const en = app.lang === 'en', g = this.goal, g2 = Math.min(this.total, g + 8), g3 = Math.min(this.total, g + 16);
        const stars = this.got >= g3 ? 3 : (this.got >= g2 ? 2 : (this.got >= g ? 1 : 0));
        if (this.got >= g) SpecialStages.grant('hearts', 1);
        return {
          stars, stamp: stars ? (en ? 'GOAL CLEAR!' : '목표 달성!') : (en ? 'SO CLOSE!' : '아쉬워요!'),
          value: `💍 ${this.got} / ${g}`,
          note: stars ? (en ? '❤️ Max hearts +1 for the rest of the tour!' : '❤️ 남은 여정 동안 최대 하트 +1!') : (en ? `Goal was ${g} rings` : `목표는 링 ${g}개였어요`),
          rules: en ? [`${g} rings (goal)`, `${g2} rings`, `${g3} rings`] : [`링 ${g}개 (목표)`, `링 ${g2}개`, `링 ${g3}개`],
          reward: null
        };
      },

      cleanup() {
        // Retire all rings as a batch: they share a torus and the uncollected
        // rings share one material. The page-cached textures survive the run.
        retireCityObjects(this.rings.map((r) => r.mesh), [this._mc, this._gt]);
        this.rings = [];
      }
    };

    // ---------------------------------------------------------------------------------------
    // ESCAPE: the monster starts behind and follows the exact path the player drove (a trail of
    // breadcrumbs), so it always stays on the road and every shortcut the player finds counts.
    const BonusEscape = {
      // The Titan runs you down head-on (no trail to hide behind) and keeps attacking:
      //  - ice spikes: red circles land on your predicted path, then erupt (jump or roll out),
      //  - frost roar: an expanding ring that slows you if it catches you on the ground,
      //  - a body slam if it reaches you (1 heart).
      // It turns slower than you, so a sharp swerve buys a little room; a wall hit lets it close in.
      // It runs at its own pace (just under your cruising speed, rising to it) and walks straight
      // over the walls, so the gap depends on how you drive; far behind it may leap.
      // A rear-view camera, frost at the screen edges and its footsteps show how close it is.
      stun: 0, hitCd: 0, spd: 0, spikes: [], roars: [], spikeCd: 0, roarCd: 0, leap: null, leapCd: 0, stepT: 0, walls: null, wallCd: 0,
      subtitle() { return app.lang === 'en' ? 'THE CRYO TITAN IS HUNTING YOU · survive the clock!' : '크라이오 타이탄이 쫓아온다 · 시간 끝까지 도망쳐라!'; },
      introSound() { StageFlow._siren(); },

      setup(runner) {
        const b = runner.boss;
        this.b = b; this.stun = 0; this.hitCd = 0; this.spd = 0;
        this._clearFx();
        this.spikeCd = 3.2; this.roarCd = 6.5; this.leap = null; this.leapCd = 6; this.stepT = 0; this.cutCd = 9;
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        if (b && b.mesh) {
          b.mesh.visible = true;
          b.x = app.px - fx * 38; b.z = app.pz - fz * 38; b.yaw = app.heading;
          b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        }
        BonusRunner.setHud(this._hudHtml(38));
        RearMirror.show();
        this._buildWalls();
      },

      // Ice walls along both sides of every road, with rings of blocks closing the corners at
      // junctions. Only you are held in by them (afterPhysics); the Titan strides over.
      _nodes() {
        if (this._nodeCache && this._nodeCache.edges === world.edges) return this._nodeCache.list;
        const m = new Map();
        const key = (x, z) => Math.round(x) + ',' + Math.round(z);
        world.edges.forEach((e) => {
          [[e.ax, e.az, e.dx, e.dz], [e.bx, e.bz, -e.dx, -e.dz]].forEach(([x, z, dx, dz]) => {
            const k = key(x, z); let n = m.get(k);
            if (!n) { n = { x, z, dirs: [], hw: 0 }; m.set(k, n); }
            const l = Math.hypot(dx, dz) || 1; n.dirs.push(Math.atan2(dx / l, dz / l)); n.hw = Math.max(n.hw, e.halfW);
          });
        });
        const list = [...m.values()];
        this._nodeCache = { edges: world.edges, list };
        return list;
      },
      _buildWalls() {
        if (!world.edges || !world.edges.length || (this.walls && this.walls.parent === cityWorldGroup)) return;
        const pieces = [], step = 5.5;
        world.edges.forEach((e) => {
          const L = Math.hypot(e.dx, e.dz), ux = e.dx / L, uz = e.dz / L, off = e.halfW + 2.3, gap = e.halfW * 1.45 + 2;
          for (let t = gap; t < L - gap; t += step) {
            const len = Math.min(step, L - gap - t), cx = e.ax + ux * (t + len / 2), cz = e.az + uz * (t + len / 2);
            pieces.push([cx + uz * off, cz - ux * off, Math.atan2(ux, uz), len]);
            pieces.push([cx - uz * off, cz + ux * off, Math.atan2(ux, uz), len]);
          }
        });
        this._nodes().forEach((n) => {
          const R = n.hw * 1.45 + 2.3, arcStep = step / R;
          for (let a = 0; a < Math.PI * 2; a += arcStep) {
            const blocked = n.dirs.some((d) => { let q = a - d; while (q > Math.PI) q -= Math.PI * 2; while (q < -Math.PI) q += Math.PI * 2; return Math.abs(q) < Math.asin(Math.min(1, (n.hw + 2.6) / R)); });
            if (blocked) continue;
            pieces.push([n.x + Math.sin(a) * R, n.z + Math.cos(a) * R, a + Math.PI / 2, step]);
          }
        });
        const geo = new THREE.BoxGeometry(1, 3.4, 1.6);
        const mat = new THREE.MeshStandardMaterial({ color: 0xd6ecff, roughness: 0.35, metalness: 0.0, emissive: 0x0c2a4a, emissiveIntensity: 0.25 });
        const im = new THREE.InstancedMesh(geo, mat, pieces.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const tint = new THREE.Color();
        pieces.forEach((pc, i) => {
          q.setFromAxisAngle(up, pc[2]); p.set(pc[0], 1.6, pc[1]); sc.set(1, 0.85 + ((i * 37) % 10) * 0.035, pc[3] + 0.2);
          m4.compose(p, q, sc); im.setMatrixAt(i, m4);
          im.setColorAt(i, tint.setHSL(0.56, 0.45, 0.82 + ((i * 53) % 7) * 0.02));
        });
        im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        cityWorldGroup.add(im);
        this.walls = im;
      },

      // Keeps you on the road network (inside the union of the roads and the junction circles).
      afterPhysics(dt) {
        if (BonusRunner.active !== this || !world.edges || !world.edges.length) return;
        if (this.wallCd > 0) this.wallCd -= dt;
        let best = null, bestOver = Infinity;
        for (const e of world.edges) {
          const t = Math.max(0, Math.min(1, ((app.px - e.ax) * e.dx + (app.pz - e.az) * e.dz) / e.lenSq));
          const qx = e.ax + e.dx * t, qz = e.az + e.dz * t, d = Math.hypot(app.px - qx, app.pz - qz);
          const over = d - (e.halfW + 1.4);
          if (over <= 0) return;
          if (over < bestOver) { bestOver = over; best = { qx, qz, d }; }
        }
        for (const n of this._nodes()) {
          const d = Math.hypot(app.px - n.x, app.pz - n.z), over = d - (n.hw * 1.45 + 1.2);
          if (over <= 0) return;
          if (over < bestOver) { bestOver = over; best = { qx: n.x, qz: n.z, d }; }
        }
        if (!best || best.d < 0.01) return;
        const nx = (app.px - best.qx) / best.d, nz = (app.pz - best.qz) / best.d;
        app.px -= nx * bestOver; app.pz -= nz * bestOver;
        const vn = PhysicsArena.vx * nx + PhysicsArena.vz * nz;
        if (vn > 0) { PhysicsArena.vx -= nx * vn * 1.3; PhysicsArena.vz -= nz * vn * 1.3; }
        if ((this.wallCd || 0) <= 0 && Math.abs(app.speed) > 12) {
          this.wallCd = 0.5;
          app.speed *= 0.65;
          FXPool.spawnBurst(app.px + nx * 1.5, 1.2, app.pz + nz * 1.5, 0xe0f2fe, 10);
          SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.45, false);
          FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + 0.25);
        }
      },
      _hudHtml(gap) {
        const en = app.lang === 'en';
        return `<span class="bh-title">❄️ ${en ? 'ESCAPE!' : '탈출!'}</span><span class="bh-val">${en ? 'Titan' : '타이탄과 거리'} ${Math.max(0, Math.round(gap))}m</span>`;
      },
      go() { SoundStudio.playBossNitroSurge && SoundStudio.playBossNitroSurge(); },

      _clearFx() {
        retireCityObjects((this.spikes || []).flatMap((k) => [k.ring, k.ice]).concat((this.roars || []).map((r) => r.mesh)));
        this.spikes = []; this.roars = [];
      },

      _safe() { return app.py > 0.7 || app.superDashTimer > 0 || app.hyperWarpTimer > 0 || app.invulnTimer > 0; },

      // Three warning circles along where you will be in 0.9 s, 1.5 s and 2.1 s.
      _castSpikes(late) {
        const v = Math.max(8, Math.abs(app.speed)), h = app.heading;
        const count = late ? 4 : 3;
        for (let i = 0; i < count; i++) {
          const t = 0.9 + i * 0.6, side = (Math.random() - 0.5) * 6;
          const x = app.px + Math.sin(h) * v * t + Math.cos(h) * side, z = app.pz + Math.cos(h) * v * t - Math.sin(h) * side;
          const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.6, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
          ring.position.set(x, 0.12, z); cityWorldGroup.add(ring);
          this.spikes.push({ x, z, r: 4.2, t: 1.05 + i * 0.18, ring, ice: null, life: 0 });
        }
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.3, rate: 0.7 });
        HQVoice.say('esc_spikes', { prio: 1, cd: 12000, maxDelay: 1200 });
      },

      _castRoar() {
        const b = this.b;
        const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        mesh.position.set(b.x, 0.5, b.z); cityWorldGroup.add(mesh);
        this.roars.push({ x: b.x, z: b.z, r: 2, hit: false, mesh });
        FXPool.spawnShockwave(b.x, 3, b.z, 0xbae6fd, 10);
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.5, rate: 0.75 });
        FXPool.addFloatingText(app.lang === 'en' ? '❄️ FROST ROAR!' : '❄️ 냉기 포효!', '#bae6fd');
        HQVoice.say('esc_roar', { prio: 1, cd: 12000, maxDelay: 1200 });
      },

      _updateAttacks(dt, d, elapsed) {
        const late = elapsed > app.stageMaxSec * 0.5;
        // Ice spikes
        this.spikeCd -= dt;
        if (this.spikeCd <= 0 && elapsed > 2.5) { this._castSpikes(late); this.spikeCd = (late ? 2.6 : 3.6) + Math.random() * 1.0; }
        for (let i = this.spikes.length - 1; i >= 0; i--) {
          const k = this.spikes[i];
          if (!k.ice) {
            k.t -= dt;
            k.ring.material.opacity = 0.45 + 0.4 * Math.abs(Math.sin(performance.now() * 0.02));
            const sc = 0.7 + 0.3 * Math.max(0, 1 - k.t); k.ring.scale.setScalar(sc);
            if (k.t <= 0) {
              // Erupt
              k.ring.visible = false;
              k.ice = new THREE.Mesh(new THREE.ConeGeometry(1.6, 6, 6), new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.35, transparent: true, opacity: 0.9, roughness: 0.1 }));
              k.ice.position.set(k.x, 0, k.z); cityWorldGroup.add(k.ice);
              FXPool.spawnBurst(k.x, 1.5, k.z, 0xe0f2fe, 16);
              FXPool.spawnShockwave(k.x, 0.2, k.z, 0x7dd3fc, 5);
              if (Math.hypot(app.px - k.x, app.pz - k.z) < k.r + 0.6) {
                if (MountSkills.dodging()) MountSkills.onDodged('spike');
                else if (!this._safe()) {
                  BonusRunner.hits++;
                  PhysicsArena.losePlayerHearts(0.5, k.x, k.z, 0.5, true);
                  app.speed *= 0.45;
                  MonsterKit.slowT = Math.max(MonsterKit.slowT, 0.8);
                  ComicHit.show(app.px, 2.4, app.pz, 'small');
                }
              }
            }
          } else {
            k.life += dt;
            k.ice.position.y = Math.min(2.6, k.life * 14) - Math.max(0, k.life - 0.8) * 6;
            k.ice.material.opacity = Math.max(0, 0.9 - Math.max(0, k.life - 0.6) * 1.5);
            if (k.life > 1.3) { retireCityObjects([k.ice, k.ring]); this.spikes.splice(i, 1); }
          }
        }
        // Frost roar when it is close
        this.roarCd -= dt;
        if (this.roarCd <= 0 && d < 45 && elapsed > 4) { this._castRoar(); this.roarCd = (late ? 5.5 : 7.5) + Math.random() * 2; }
        for (let i = this.roars.length - 1; i >= 0; i--) {
          const r = this.roars[i];
          r.r += dt * 26;
          r.mesh.scale.setScalar(r.r); r.mesh.material.opacity = Math.max(0, 0.75 - r.r / 70);
          const pd = Math.hypot(app.px - r.x, app.pz - r.z);
          if (!r.hit && Math.abs(pd - r.r) < 2.2) {
            r.hit = true;
            if (MountSkills.dodging()) MountSkills.onDodged('roar');
            else if (!this._safe()) {
              MonsterKit.slowT = Math.max(MonsterKit.slowT, 1.6);
              FXPool.addFloatingText(app.lang === 'en' ? '🥶 FROZEN!' : '🥶 얼어붙었다!', '#93c5fd');
            }
          }
          if (r.r > 55) { retireCityObjects([r.mesh]); this.roars.splice(i, 1); }
        }
      },

      update(dt, running) {
        const b = this.b;
        if (!b || !b.mesh) return;
        const now = performance.now() * 0.001;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, now);
        if (!running) return;
        MonsterKit.update(dt);
        const d = Math.hypot(app.px - b.x, app.pz - b.z);
        const ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;
        const elapsed = app.stageMaxSec - app.timeLeft;
        const pv = Math.abs(app.speed);
        if (this.leapCd > 0) this.leapCd -= dt;
        if (this.leap) {
          // Mid-leap: a high arc back onto your trail, then a ground-shaking landing.
          const L = this.leap;
          L.t += dt;
          const k = Math.min(1, L.t / L.dur);
          b.x = L.x0 + (L.x1 - L.x0) * k; b.z = L.z0 + (L.z1 - L.z0) * k;
          b.yaw = Math.atan2(L.x1 - L.x0, L.z1 - L.z0);
          b.mesh.position.set(b.x, 0.04 + Math.sin(k * Math.PI) * (L.ahead ? 10 : 16), b.z); b.mesh.rotation.y = b.yaw;
          if (L.mark) { L.mark.material.opacity = 0.45 + 0.4 * Math.abs(Math.sin(L.t * 14)); L.mark.scale.setScalar(9 * (0.6 + 0.4 * k)); }
          if (k >= 1) {
            const ahead = L.ahead;
            retireCityObjects([L.mark]);
            this.leap = null; this.leapCd = ahead ? 5 : 9; this.spd = ahead ? 0 : ref * 0.6;
            if (ahead) { this.stun = 0.9; b.yaw = Math.atan2(app.px - b.x, app.pz - b.z); b.mesh.rotation.y = b.yaw; }
            b.mesh.position.y = 0.04;
            FXPool.spawnShockwave(b.x, 0.3, b.z, 0xbae6fd, 16);
            FXPool.spawnBurst(b.x, 1.5, b.z, 0xe0f2fe, 30);
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.55);
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.9, rate: 0.7 });
            if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {}
          }
          this._updateAttacks(dt, d, elapsed);
          this._pressure(dt, d, this.spd);
          BonusRunner.setHud(this._hudHtml(d), d < 20);
          return;
        }
        // Cut-off: now and then it vaults right over you and lands on the road ahead, facing you.
        // You see it come over your head, and you have to get round it.
        if (this.cutCd == null) this.cutCd = 9;
        this.cutCd -= dt;
        if (this.cutCd <= 0 && d > 22 && d < 85 && elapsed > 6 && app.timeLeft > 5 && pv > 8) {
          this.cutCd = 10 + Math.random() * 4;
          const t = this._roadAhead(55);
          if (t) {
            // a red landing mark on the road shows where it will come down
            const mark = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
            mark.position.set(t.x, 0.15, t.z); mark.scale.setScalar(5); cityWorldGroup.add(mark);
            this.leap = { t: 0, dur: 1.5, x0: b.x, z0: b.z, x1: t.x, z1: t.z, ahead: true, mark };
            FXPool.addFloatingText(app.lang === 'en' ? '⚠️ IT JUMPED OVER YOU! Get round it!' : '⚠️ 머리 위로 넘어왔어요! 피해서 돌아가요!', '#fca5a5');
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.8, rate: 0.55 });
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.35);
            HQVoice.say('esc_roar', { prio: 1, cd: 9000, maxDelay: 800 });
            return;
          }
        }
        if (d > 70 && this.leapCd <= 0 && elapsed > 4) {
          // Far behind it takes huge leaps to close the gap.
          this.leapCd = 3;
          if (Math.random() < 0.65) {
            const k = 0.55 + Math.random() * 0.15, tx = b.x + (app.px - b.x) * k, tz = b.z + (app.pz - b.z) * k;
            this.leap = { t: 0, dur: 1.2, x0: b.x, z0: b.z, x1: tx, z1: tz };
            FXPool.addFloatingText(app.lang === 'en' ? '❄️ THE TITAN LEAPS!' : '❄️ 타이탄이 뛰어오른다!', '#bae6fd');
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.6, rate: 0.6 });
            HQVoice.say('esc_roar', { prio: 1, cd: 12000, maxDelay: 800 });
            return;
          }
        }
        // Its own pace, not yours: a little under your cruising speed at first, as fast as you by
        // the end. Straight lines over the walls are its advantage; dashes and clean driving are
        // yours, so the gap is whatever you make of it.
        const cruise = ref * CRUISE_SPEED_MULT;
        let want = cruise * (0.92 + 0.14 * Math.min(1, elapsed / app.stageMaxSec)) * GameMode.cur().titan;
        // It never lets you get far away (it is always in the mirror), but it does not pile onto you.
        if (d > 90) want *= 1.3; else if (d > 55) want *= 1.16; else if (d < 16) want *= 0.9;
        if (elapsed < 1.0) want = 0;  // head start
        if (this.stun > 0) { this.stun -= dt; want *= 0.25; }
        this.spd = this.spd + Math.max(-30 * dt, Math.min((d > 60 ? 24 : 14) * dt, want - this.spd));
        // Heads straight for you, but turns slower than you do.
        const wantYaw = Math.atan2(app.px - b.x, app.pz - b.z);
        let dy = wantYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        b.yaw += Math.max(-1.7 * dt, Math.min(1.7 * dt, dy));
        const spd = this.spd * (0.75 + 0.25 * Math.cos(Math.min(Math.PI / 2, Math.abs(dy))));
        b.x += Math.sin(b.yaw) * spd * dt; b.z += Math.cos(b.yaw) * spd * dt; b.curSpd = spd;
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        if (b.mesh.userData.wheels) b.mesh.userData.wheels.forEach((w) => { w.rotation.x += spd * dt * 0.8; });
        if (spd > 10 && Math.random() < 0.08) FXPool.spawnDriftPuff(b.x - Math.sin(b.yaw) * 5, 0.2, b.z - Math.cos(b.yaw) * 5, 0xe0f2fe);
        this._pressure(dt, d, spd);
        this._updateAttacks(dt, d, elapsed);
        // Its body is solid: you cannot drive through it.
        // Its outline is the model's own (wide shoulders, shallow front to back), as in the final duel.
        const bodyR = (MOUNTS[app.mountId].radius || 1.2) + Math.max(3.0, (typeof FinalDuel !== 'undefined' ? FinalDuel._contactR(b, app.px, app.pz) : 3.6) - 0.6);
        if (d < bodyR && d > 0.01) { const ux = (app.px - b.x) / d, uz = (app.pz - b.z) / d; app.px = b.x + ux * bodyR; app.pz = b.z + uz * bodyR; }
        // Caught.
        if (this.hitCd > 0) this.hitCd -= dt;
        if (d < bodyR + 0.6 && this.hitCd <= 0 && app.invulnTimer <= 0) {
          if (MountSkills.dodging()) { MountSkills.onDodged('slam'); this.hitCd = 0.8; }
          else {
            // It catches you: you take the hit (it takes none) and are thrown forward; it only pauses
            // a moment, so the chase goes straight on.
            this.hitCd = 1.6; this.stun = 0.8; this.spd *= 0.6;
            b.x -= Math.sin(b.yaw) * 4; b.z -= Math.cos(b.yaw) * 4;
            BonusRunner.hits++;
            PhysicsArena.losePlayerHearts(0.75, b.x, b.z, 0.4, true);
            app.speed = Math.max(app.speed, ref * 0.85);
            FXPool.spawnShockwave(app.px, 0.3, app.pz, 0xf97316, 9);
            ComicHit.show(app.px, 2.4, app.pz, 'big');
            SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.1, false);
          }
        }
        BonusRunner.setHud(this._hudHtml(d), d < 20);
      },

      // A point on the road about `dist` metres ahead of the player (where it lands a cut-off leap).
      _roadAhead(dist) {
        const tx = app.px + Math.sin(app.heading) * dist, tz = app.pz + Math.cos(app.heading) * dist;
        let best = null, bd = 1e9;
        (world.edges || []).forEach((e) => {
          const t = Math.max(0, Math.min(1, ((tx - e.ax) * e.dx + (tz - e.az) * e.dz) / (e.lenSq || (e.dx * e.dx + e.dz * e.dz))));
          const x = e.ax + e.dx * t, z = e.az + e.dz * t, dd = Math.hypot(x - tx, z - tz);
          if (dd < bd) { bd = dd; best = { x, z }; }
        });
        if (!best || bd > 30) return null;
        const ahead = (best.x - app.px) * Math.sin(app.heading) + (best.z - app.pz) * Math.cos(app.heading);
        return ahead > 25 ? best : null;
      },

      // How close it is, felt: footsteps (sound, shake, a buzz) that quicken and grow louder,
      // and frost creeping in from the screen edges.
      _pressure(dt, d, spd) {
        const near = Math.max(0, Math.min(1, (50 - d) / 38));
        this.stepT -= dt * Math.max(1.2, spd / 9);
        if (this.stepT <= 0) {
          this.stepT = 1;
          if (near > 0.05) {
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.12 + 0.5 * near, rate: 0.75 });
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.06 + 0.2 * near);
            if (near > 0.6 && navigator.vibrate) try { navigator.vibrate(25); } catch (e) {}
          }
        }
        let el = document.getElementById('escapeFrost');
        if (!el) { el = document.createElement('div'); el.id = 'escapeFrost'; document.body.appendChild(el); }
        el.style.opacity = (0.15 + 0.85 * near).toFixed(2);
        el.classList.toggle('ef-danger', d < 20);
        RearMirror.warn(d < 20);
      },

      result(success) {
        const en = app.lang === 'en', hits = BonusRunner.hits;
        const stars = !success ? 0 : (hits === 0 ? 3 : (app.damageTaken < app.maxHearts / 2 ? 2 : 1));
        if (success) SpecialStages.grant('power', 0.2);
        return {
          stars, stamp: success ? (en ? 'ESCAPED!' : '탈출 성공!') : (en ? 'CAUGHT!' : '잡혔다!'),
          value: en ? `Hits taken: ${hits}` : `맞은 횟수: ${hits}`,
          note: success ? (en ? '💪 POWER UP! Your rams hit harder for the rest of the tour' : '💪 파워 강화! 남은 여정 동안 들이받기가 더 강해져요') : (en ? 'Escape the Titan to go on with the tour' : '타이탄에게서 벗어나야 여정을 이어갈 수 있어요'),
          rules: en ? ['Survive the clock', 'Lose under half your hearts', 'Never get hit'] : ['끝까지 버티기', '하트를 절반보다 적게 잃기', '한 번도 안 맞기'],
          reward: null
        };
      },
      cleanup() {
        this._clearFx(); MonsterKit.reset && MonsterKit.reset(); if (this.b && this.b.mesh) { this.b.mesh.visible = false; this.b.mesh.position.y = 0.04; }
        if (this.leap) retireCityObjects([this.leap.mark]);
        this.b = null; this.leap = null; this.walls = null; this._nodeCache = null;
        RearMirror.hide();
        const el = document.getElementById('escapeFrost'); if (el) el.remove();
      }
    };

    // Rear-view camera for the escape: a small second view of the road behind you, drawn over the
    // top of the screen after the main frame.
    const RearMirror = {
      cam: null, el: null, on: false,
      show() {
        if (!this.cam) this.cam = new THREE.PerspectiveCamera(36, 2.6, 0.5, 700);
        if (!this.el) {
          this.el = document.createElement('div'); this.el.id = 'rearMirror';
          this.el.innerHTML = '<span class="rm-label"></span>';
          document.body.appendChild(this.el);
        }
        this.el.querySelector('.rm-label').textContent = app.lang === 'en' ? 'BEHIND YOU' : '후방';
        this.el.classList.remove('hidden');
        this.on = true;
      },
      hide() { this.on = false; if (this.el) this.el.classList.add('hidden'); },
      warn(on) { if (this.el) this.el.classList.toggle('rm-warn', !!on); },
      render() {
        if (!this.on || !this.el || app.phase !== 'bonus' && app.phase !== 'bonusintro') return;
        const r = RenderFX.renderer, cv = r.domElement;
        const cr = cv.getBoundingClientRect(), mr = this.el.getBoundingClientRect();
        const w = mr.width - 6, h = mr.height - 6;
        if (w < 20 || h < 20) return;
        const x = mr.left + 3 - cr.left, y = cr.bottom - (mr.bottom - 3);
        const hx = Math.sin(app.heading), hz = Math.cos(app.heading);
        const cam = this.cam;
        cam.position.set(app.px - hx * 2.4, app.py + 2.8, app.pz - hz * 2.4);
        cam.lookAt(app.px - hx * 40, app.py + 4.5, app.pz - hz * 40);
        cam.aspect = w / h; cam.updateProjectionMatrix();
        const size = r.getSize(new THREE.Vector2());
        const ac = r.autoClear;
        r.setRenderTarget(null);
        r.autoClear = false;
        r.setScissorTest(true);
        r.setScissor(x, y, w, h); r.setViewport(x, y, w, h);
        r.clear(true, true, false);
        r.render(RenderFX.scene, cam);
        r.setScissorTest(false);
        r.setViewport(0, 0, size.x, size.y);
        r.autoClear = ac;
      }
    };

    // ---------------------------------------------------------------------------------------
    // FINAL BOSS: at 66% and 33% health it stops, cracks open and transforms. Each phase is
    // bigger, faster and fires more often; armour shards fly off at every phase and at 85/50/15%.
    const FinalBossDirector = {
      update(dt) {
        const b = world.boss;
        if (!b || b.defeated || !b.spec || !b.spec.isFinal || app.mode !== 'driving') return;
        if (typeof FinalDuel !== 'undefined' && FinalDuel.b === b) return;  // the duel runs its own phases
        if (!b.finalPhase) { b.finalPhase = 1; b.phaseSpeedMult = 1; b.phaseWeaponMult = 1; b.breaks = {}; }
        const f = b.hp / Math.max(1, b.maxHp);
        [0.85, 0.5, 0.15].forEach((th) => {
          if (f <= th && !b.breaks[th]) {
            b.breaks[th] = true;
            FXPool.spawnMetalDebris(b.x, 3.5, b.z, b.spec.primaryHex, b.spec.accentHex, 40);
            FXPool.spawnBurst(b.x, 3.5, b.z, 0xe0f2fe, 40);
            if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, false);
            FXPool.addFloatingText(app.lang === 'en' ? '🧊 ARMOR SHATTERED!' : '🧊 얼음 장갑 파괴!', '#bae6fd');
          }
        });
        if (b.finalPhase === 1 && f <= 0.66) this._transform(b, 2);
        else if (b.finalPhase === 2 && f <= 0.33) this._transform(b, 3);
        if (b._phaseFx > 0) {
          b._phaseFx -= dt;
          if (Math.random() < 0.8) FXPool.spawnBurst(b.x + (Math.random() - 0.5) * 6, 2 + Math.random() * 5, b.z + (Math.random() - 0.5) * 6, b.finalPhase === 3 ? 0xf43f5e : 0x93c5fd, 4);
        }
      },

      _transform(b, phase) {
        b.finalPhase = phase;
        b.stunTimer = Math.max(b.stunTimer || 0, 1.7);
        b._phaseFx = 1.7;
        b.phaseSpeedMult = phase === 2 ? 1.07 : 1.13;
        b.phaseWeaponMult = phase === 2 ? 0.75 : 0.55;
        if (b.mesh) b.mesh.scale.multiplyScalar(phase === 2 ? 1.1 : 1.12);
        b.hitR = (b.hitR || 4.35) * (phase === 2 ? 1.1 : 1.12);
        if (phase === 3) b.isTransformed = true;
        const glow = new THREE.Color(phase === 2 ? 0x60a5fa : 0xf43f5e);
        if (b.mesh) b.mesh.traverse((o) => {
          const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
          ms.forEach((m) => { if (m && m.emissive && !m.userData_phaseGlow) { m.userData_phaseGlow = true; m.emissive.lerp(glow, 0.5); m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 0.45); } else if (m && m.emissive) { m.emissive.lerp(glow, 0.6); } });
        });
        if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, phase === 3);
        FXPool.spawnMetalDebris(b.x, 4, b.z, b.spec.primaryHex, b.spec.accentHex, 70);
        FXPool.spawnShockwave(b.x, 0.4, b.z, phase === 2 ? 0x60a5fa : 0xf43f5e, 26);
        FXPool.spawnShockwave(b.x, 3.0, b.z, 0xffffff, 18);
        FeelFX.flash = Math.max(FeelFX.flash, 0.5); FeelFX.flashColor.setHex(phase === 2 ? 0x93c5fd : 0xfda4af);
        FeelFX.rollTrauma = 1; PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma, 0.9);
        PhysicsArena.hitStopTimer = Math.max(PhysicsArena.hitStopTimer, 0.3);
        SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX();
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.7, rate: 0.6 });
        this._banner(phase);
      },

      _banner(phase) {
        let el = document.getElementById('phaseBanner');
        if (!el) { el = document.createElement('div'); el.id = 'phaseBanner'; document.body.appendChild(el); }
        const en = app.lang === 'en';
        el.innerHTML = phase === 2
          ? `<div class="pb-top">${en ? 'THE TITAN IS FURIOUS' : '타이탄이 화났다!'}</div><div class="pb-main">${en ? 'GLACIER RAMPAGE' : '빙하 폭주 모드'}</div>`
          : `<div class="pb-top">FINAL FORM</div><div class="pb-main">${en ? 'ABSOLUTE ZERO' : '절대영도 최종 변신'}</div>`;
        el.className = 'pb-' + phase;
        void el.offsetWidth; el.classList.add('pb-show');
        TourScope.runEffect(el, () => el.classList.remove('pb-show'), 2400);
      }
    };

    // ---------------------------------------------------------------------------------------
    // WATER SURFACE on the CPU: the same waves as the water shader (createRealisticWaterShaderMaterial),
    // so the mount and its foam ride the swell that is drawn. Keep the two formulas in step.
    const WaterSurface = {
      // Bilinear sample (0..1) of a grid baked by bakeWaterShores; -1 outside it.
      gridAt(c, x, z) {
        if (!c) return -1;
        const fx = (x - c.x0) / c.w * c.nx - 0.5, fz = (z - c.z0) / c.h * c.nz - 0.5;
        if (fx < -0.5 || fz < -0.5 || fx > c.nx - 0.5 || fz > c.nz - 0.5) return -1;
        const i0 = Math.max(0, Math.min(c.nx - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(c.nz - 1, Math.floor(fz)));
        const i1 = Math.min(c.nx - 1, i0 + 1), j1 = Math.min(c.nz - 1, j0 + 1), tx = Math.max(0, Math.min(1, fx - i0)), tz = Math.max(0, Math.min(1, fz - j0));
        const d = c.data, a = d[j0 * c.nx + i0], b = d[j0 * c.nx + i1], e = d[j1 * c.nx + i0], f = d[j1 * c.nx + i1];
        return ((a + (b - a) * tx) * (1 - tz) + (e + (f - e) * tx) * tz) / 255;
      },
      // World height of the water surface at (x, z) now.
      heightAt(x, z) {
        const wr = world.waterRects && world.waterRects[0], mat = world.waterShaderMats && world.waterShaderMats[0], wm = world.waterMeshes && world.waterMeshes[0];
        if (!wr || !mat || !wm) return -0.04;
        const U = mat.uniforms, t = U.uTime.value, H = wr.hd * 2;
        const lx = x - wm.position.x, lz = z - wm.position.z;
        const uvy = 0.5 - lz / H;
        if (uvy < 0 || uvy > 1 || Math.abs(lx) > wr.hw) return wm.position.y;
        const ss = (a, b, v) => { const q = Math.max(0, Math.min(1, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
        const shoreFade = ss(0, 0.18, uvy) * ss(1, 0.85, uvy);
        const shoreC = U.uShoreSide.value > 0.5 ? (1 - uvy) : uvy;
        const ph = shoreC * U.uDepthM.value * 0.23 + t * 1.8 + Math.sin(lx * 0.021) * 1.6 + Math.sin(lx * 0.007 + 1.3) * 2.2;
        const base = 0.5 + 0.5 * Math.sin(ph), crest = base * base * base;
        const shoal = ss(0, 0.05, shoreC) * (1 + 0.9 * (1 - ss(0, 0.4, shoreC)));
        const swellH = U.uSwell.value * (crest * 1.25 - 0.32) * shoal;
        const w1 = Math.sin(lx * 0.085 + t * 2.1) * Math.cos(lz * 0.065 + t * 1.5);
        const w2 = Math.sin(lx * 0.19 - t * 2.8 + lz * 0.14) * 0.5;
        const w3 = Math.cos(lz * 0.31 + t * 3.4 - lx * 0.11) * 0.28;
        const calm = 1 - ss(0.03, 0.42, Math.max(0, this.gridAt(wr.calm, x, z)));
        return wm.position.y + ((w1 + w2 + w3) * U.uWaveAmp.value * shoreFade + swellH) * calm;
      }
    };

    // ---------------------------------------------------------------------------------------
    // WATER: what makes driving into water read as water.
    //   - a splash crown and a forward sheet of spray on entry, with mist hanging behind it
    //   - rooster tails from both sides and a bow spray while moving
    //   - a V-shaped foam wake that spreads and fades behind the mount, plus churned foam astern
    //   - a soft foam collar hugging the hull and soft ripple rings
    //   - drops on the camera lens, and water dripping off the mount after it climbs out
    const WaterSplashFX = {
      N: 900, M: 280, idx: 0, midx: 0, rings: [], ringT: 0, trail: [], trailT: 0, dripT: 0, lens: [],
      TRAIL_MAX: 46, TRAIL_LIFE: 2.6,
      _tex(draw, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; draw(c.getContext('2d'), c.width, c.height); return new THREE.CanvasTexture(c); },
      _init() {
        if (this.pts) return;
        // droplets
        const g = new THREE.BufferGeometry();
        this.pos = new Float32Array(this.N * 3).fill(-999); this.vel = new Float32Array(this.N * 3); this.life = new Float32Array(this.N);
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        const drop = this._tex((x) => { const gr = x.createRadialGradient(16, 16, 0, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(224,242,254,0.85)'); gr.addColorStop(1, 'rgba(186,230,253,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); }, 32);
        this.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: drop, color: 0xffffff, size: 0.46, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
        this.pts.frustumCulled = false; scene.add(this.pts);
        // mist: big soft puffs that fade (additive, so fading the colour fades the puff)
        const mg = new THREE.BufferGeometry();
        this.mpos = new Float32Array(this.M * 3).fill(-999); this.mvel = new Float32Array(this.M * 3); this.mlife = new Float32Array(this.M); this.mmax = new Float32Array(this.M); this.mcol = new Float32Array(this.M * 3);
        mg.setAttribute('position', new THREE.BufferAttribute(this.mpos, 3)); mg.setAttribute('color', new THREE.BufferAttribute(this.mcol, 3));
        const puff = this._tex((x) => { const gr = x.createRadialGradient(32, 32, 0, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.5, 'rgba(235,248,255,0.22)'); gr.addColorStop(1, 'rgba(235,248,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); }, 64);
        this.mist = new THREE.Points(mg, new THREE.PointsMaterial({ map: puff, size: 2.4, transparent: true, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        this.mist.frustumCulled = false; scene.add(this.mist);
        // soft ripple rings (pooled)
        const ringTex = this._tex((x) => { const gr = x.createRadialGradient(64, 64, 34, 64, 64, 63); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }, 128);
        const ringGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
        for (let i = 0; i < 16; i++) {
          const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
          m.visible = false; m.renderOrder = 2; scene.add(m); this.rings.push({ m, life: 0, max: 1, grow: 1 });
        }
        // foam collar around the hull: a blotchy soft ring, stretched to the mount's shape
        const collarTex = this._tex((x) => {
          x.translate(64, 64);
          for (let i = 0; i < 150; i++) { const a = Math.random() * Math.PI * 2, r = 36 + Math.random() * 20, q = 5 + Math.random() * 9; const gr = x.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, q); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(-64, -64, 128, 128); }
        }, 128);
        this.collar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: collarTex, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
        this.collar.visible = false; this.collar.renderOrder = 3; scene.add(this.collar);
        // spray wings: a sheet of water thrown up and out from each side of the hull at speed
        const wingTex = this._tex((x, w, h) => {
          for (let i = 0; i < 70; i++) {
            const x0 = Math.random() * w, len = 20 + Math.random() * 60, a = 0.3 + Math.random() * 0.45;
            const gr = x.createLinearGradient(0, h, 0, h - len * 1.6); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.strokeStyle = gr; x.lineWidth = 2 + Math.random() * 5; x.beginPath(); x.moveTo(x0, h); x.quadraticCurveTo(x0 + 10, h - len, x0 + 26 + Math.random() * 20, h - len * 1.5); x.stroke();
          }
          const baseG = x.createLinearGradient(0, h, 0, h * 0.35); baseG.addColorStop(0, 'rgba(255,255,255,0.55)'); baseG.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = baseG; x.fillRect(0, 0, w, h);
          const fade = x.createLinearGradient(0, 0, w, 0); fade.addColorStop(0, 'rgba(0,0,0,0.9)'); fade.addColorStop(0.18, 'rgba(0,0,0,0)'); fade.addColorStop(0.7, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
          x.globalCompositeOperation = 'destination-out'; x.fillStyle = fade; x.fillRect(0, 0, w, h);
        }, 128, 64);
        const wingGeo = new THREE.PlaneGeometry(1, 1); wingGeo.translate(0.5, 0.5, 0);   // origin at the front bottom corner
        this.wings = [-1, 1].map((side) => {
          const m = new THREE.Mesh(wingGeo, new THREE.MeshBasicMaterial({ map: wingTex.clone(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
          m.material.map.wrapS = THREE.RepeatWrapping; m.material.map.needsUpdate = true; m.visible = false; m.renderOrder = 4; scene.add(m);
          return { side, m };
        });
        // wake: three ribbons rebuilt every frame from the trail (left arm, right arm, churned centre)
        const foamTex = this._tex((x, w, h) => {
          const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
          x.globalCompositeOperation = 'destination-out';
          for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.4})`; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 2 + Math.random() * 9, 0, 0, Math.PI * 2); x.fill(); }
        }, 32, 128);
        foamTex.wrapT = THREE.RepeatWrapping;
        const V = this.TRAIL_MAX * 2;
        this.wake = [-1, 1, 0].map((side) => {
          const wg = new THREE.BufferGeometry();
          const pos = new Float32Array(V * 3), uv = new Float32Array(V * 2), col = new Float32Array(V * 3), ix = [];
          for (let i = 0; i < this.TRAIL_MAX - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
          wg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); wg.setAttribute('color', new THREE.BufferAttribute(col, 3)); wg.setIndex(ix);
          const m = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ map: foamTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
          m.frustumCulled = false; m.renderOrder = 2; m.visible = false; scene.add(m);
          return { side, m, pos, uv, col };
        });
      },
      _emit(x, y, z, vx, vy, vz, life) {
        const i = this.idx; this.idx = (this.idx + 1) % this.N;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
        this.life[i] = life;
      },
      _puff(x, y, z, vx, vy, vz, life) {
        if (!this.mist) this._init();
        const i = this.midx; this.midx = (this.midx + 1) % this.M;
        this.mpos[i * 3] = x; this.mpos[i * 3 + 1] = y; this.mpos[i * 3 + 2] = z;
        this.mvel[i * 3] = vx; this.mvel[i * 3 + 1] = vy; this.mvel[i * 3 + 2] = vz;
        this.mlife[i] = this.mmax[i] = life;
      },
      _ring(x, z, size, life, grow) {
        let r = this.rings[0];
        for (const q of this.rings) { if (q.life <= 0) { r = q; break; } if (q.life < r.life) r = q; }
        r.m.position.set(x, WaterSurface.heightAt(x, z) + 0.09, z); r.m.scale.setScalar(size); r.m.visible = true;
        r.life = r.max = life; r.grow = grow || size * 2.2;
      },
      // The mount hits the water. power 0..1.6; (fx, fz) is its direction of travel.
      burst(x, z, power, fx, fz) {
        this._init();
        fx = fx || 0; fz = fz || 0;
        const fwd = Math.min(1, power) * 9;
        // crown: a ring of drops thrown up and out
        const n = Math.round(45 + power * 75);
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 5 * power, up = 6 + Math.random() * 9 * power;
          this._emit(x + Math.cos(a) * 0.9, 0.2, z + Math.sin(a) * 0.9, Math.cos(a) * r + fx * fwd * 0.5, up, Math.sin(a) * r + fz * fwd * 0.5, 1.5);
        }
        // forward sheet: the water the nose ploughs up
        const m = Math.round(power * 55);
        for (let k = 0; k < m; k++) {
          const lat = (Math.random() - 0.5) * 2.4, sp = fwd * (0.6 + Math.random() * 0.9);
          this._emit(x + fx * 1.6 - fz * lat, 0.25, z + fz * 1.6 + fx * lat, fx * sp - fz * lat * 2.2, 3.5 + Math.random() * 7 * power, fz * sp + fx * lat * 2.2, 1.3);
        }
        // mist that hangs for a moment
        const pn = Math.round(8 + power * 14);
        for (let k = 0; k < pn; k++) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 2.2;
          this._puff(x + Math.cos(a) * r, 0.5 + Math.random() * 1.2, z + Math.sin(a) * r, Math.cos(a) * (1 + Math.random() * 2) + fx * fwd * 0.25, 1.5 + Math.random() * 3 * power, Math.sin(a) * (1 + Math.random() * 2) + fz * fwd * 0.25, 0.9 + Math.random() * 0.7);
        }
        this._ring(x, z, 1.6 + power * 1.6, 1.3, 7 + power * 5);
        this._ring(x, z, 0.9 + power, 0.9, 4 + power * 3);
        this._ring(x, z, 0.5, 0.6, 3);
        if (power > 0.5) this.wetLens(Math.round(2 + power * 4));
        if (SoundStudio.playSplash) SoundStudio.playSplash(power);
      },
      // Continuous spray, wake and collar while in the water. depthK 0 (ankle deep) .. 1 (hull deep).
      drive(dt, inWater, speed, heading, depthK, hullW, hullL) {
        if (!inWater) { if (this.collar) { this.collar.visible = false; this.wings.forEach((w) => { w.m.visible = false; }); } return; }
        this._init();
        const fx = Math.sin(heading), fz = Math.cos(heading), rx = Math.cos(heading), rz = -Math.sin(heading);
        const v = Math.abs(speed), s = Math.min(1.6, v / 25), dk = 0.45 + 0.55 * (depthK || 0);
        const hw = (hullW || 1.1), hl = (hullL || 1.9);
        const now = performance.now() * 0.001;
        // collar: hugs the hull, breathes, brighter when moving
        this.collar.visible = true;
        this.collar.position.set(app.px + fx * 0.15, WaterSurface.heightAt(app.px, app.pz) + 0.1, app.pz + fz * 0.15);
        this.collar.rotation.y = heading;
        const br = 1 + Math.sin(now * 5.5) * 0.05;
        this.collar.scale.set(hw * 4.4 * br, 1, hl * 3.6 * br);
        this.collar.material.opacity = (0.45 + 0.45 * Math.min(1, s)) * dk;
        // spray wings: grow with speed, flicker, lean out and back
        const wingK = Math.max(0, Math.min(1, (v - 5) / 16)) * dk;
        const surfY = this.collar.position.y - 0.1;
        this.wings.forEach((w) => {
          w.m.visible = wingK > 0.03;
          if (!w.m.visible) return;
          const dir = Math.sign(speed) || 1, back = 0.5 + 0.25 * wingK;      // how far it sweeps back vs out
          w.m.position.set(app.px + rx * w.side * hw * 0.95 + fx * dir * hl * 0.75, surfY, app.pz + rz * w.side * hw * 0.95 + fz * dir * hl * 0.75);
          // local +x runs back and outward; then tip the sheet outward
          const ox = rx * w.side * (1 - back) - fx * dir * back, oz = rz * w.side * (1 - back) - fz * dir * back;
          w.m.rotation.set(0, Math.atan2(-oz, ox), 0);
          w.m.rotateX(w.side * dir * 0.5);
          const fl = 0.85 + 0.15 * Math.sin(now * 31 + w.side);
          w.m.scale.set((2.4 + 3.4 * wingK) * fl, (0.5 + 1.5 * wingK) * fl, 1);
          w.m.material.opacity = 0.85 * wingK;
          w.m.material.map.offset.x = (now * 1.7) % 1;
        });
        if (v < 1.2) { this.ringT -= dt; if (this.ringT <= 0) { this.ringT = 0.7; this._ring(app.px, app.pz, hw * 1.5, 1.6, 2.2); } return; }
        // rooster tails off both sides, thrown out and back
        const n = Math.round(dt * 320 * s * dk + Math.random() * 0.6);
        for (let k = 0; k < n; k++) {
          const side = Math.random() < 0.5 ? 1 : -1, out = (2.5 + Math.random() * 5) * s, along = (Math.random() - 0.35) * hl;
          this._emit(app.px + rx * side * hw + fx * along, 0.2, app.pz + rz * side * hw + fz * along,
            rx * side * out + fx * v * 0.25, (2.2 + Math.random() * 5) * s * dk, rz * side * out + fz * v * 0.25, 1.0);
        }
        // bow spray: water piling up in front at speed
        if (v > 9) {
          const bn = Math.round(dt * 150 * (s - 0.3) * dk);
          for (let k = 0; k < bn; k++) {
            const lat = (Math.random() - 0.5) * hw * 2;
            this._emit(app.px + fx * hl + rx * lat, 0.3, app.pz + fz * hl + rz * lat, fx * v * 0.75 + rx * lat * 2.5, 1.5 + Math.random() * 3.5 * s, fz * v * 0.75 + rz * lat * 2.5, 0.7);
          }
        }
        // mist off the tails
        if (Math.random() < dt * 22 * s * dk) {
          const side = Math.random() < 0.5 ? 1 : -1;
          this._puff(app.px + rx * side * (hw + 0.4) - fx * 0.6, 0.5 + Math.random() * 0.6, app.pz + rz * side * (hw + 0.4) - fz * 0.6, rx * side * 2 + fx * v * 0.3, 1 + Math.random() * 1.5, rz * side * 2 + fz * v * 0.3, 0.7 + Math.random() * 0.5);
        }
        // trail samples for the wake
        this.trailT -= dt;
        if (this.trailT <= 0) {
          this.trailT = 0.05;
          this.trail.unshift({ x: app.px - fx * hl * 0.6, z: app.pz - fz * hl * 0.6, rx, rz, age: 0, s: Math.min(1, s) * dk, hw });
          if (this.trail.length > this.TRAIL_MAX) this.trail.pop();
        }
        this.ringT -= dt;
        if (this.ringT <= 0) { this.ringT = 0.22; this._ring(app.px - fx * (hl + 0.6), app.pz - fz * (hl + 0.6), 0.9 + s * 0.5, 1.1, 2.6); }
        if (s > 0.9 && Math.random() < dt * 0.5) this.wetLens(1);
      },
      // The mount has just left the water: it sheds water for a moment.
      startDrip(sec) { this._init(); this.dripT = Math.max(this.dripT, sec || 1.5); this.dripMax = this.dripT; },
      // Drops on the camera lens (drawn on the 2D overlay): they bead, run down and dry.
      wetLens(n) { for (let i = 0; i < n && this.lens.length < 26; i++) this.lens.push({ x: Math.random(), y: Math.random() * 0.75, r: 5 + Math.random() * 13, vy: 0.02 + Math.random() * 0.1, life: 1.2 + Math.random() * 1.4, max: 2.6, wob: Math.random() * 6 }); },
      drawLens(ctx, w, h, dt) {
        if (!this.lens.length) return;
        const k = Math.min(w, h) / 412;
        for (let i = this.lens.length - 1; i >= 0; i--) {
          const d = this.lens[i];
          d.life -= dt; if (d.life <= 0) { this.lens.splice(i, 1); continue; }
          d.vy += dt * 0.06; d.y += d.vy * dt; d.x += Math.sin(d.wob + d.y * 30) * 0.0006;
          const a = Math.min(1, d.life / 0.6), x = d.x * w, y = d.y * h, r = d.r * k;
          // a faint trail above the drop, then the bead itself: a pale rim and a small highlight
          const sg = ctx.createLinearGradient(x, y - r * 4, x, y); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(1, `rgba(224,242,254,${0.07 * a})`);
          ctx.fillStyle = sg; ctx.fillRect(x - r * 0.3, y - r * 4, r * 0.6, r * 4);
          const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
          g.addColorStop(0, `rgba(224,242,254,${0.05 * a})`); g.addColorStop(0.75, `rgba(186,230,253,${0.13 * a})`); g.addColorStop(0.92, `rgba(255,255,255,${0.22 * a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `rgba(255,255,255,${0.35 * a})`; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.4, r * 0.16, r * 0.24, -0.5, 0, Math.PI * 2); ctx.fill();
        }
      },
      update(dt) {
        if (!this.pts) return;
        for (let i = 0; i < this.N; i++) {
          if (this.life[i] <= 0) continue;
          this.life[i] -= dt;
          const o = i * 3;
          this.vel[o + 1] -= 18 * dt;
          this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
          if (this.pos[o + 1] < -0.5 || this.life[i] <= 0) { this.life[i] = 0; this.pos[o + 1] = -999; }
        }
        this.pts.geometry.attributes.position.needsUpdate = true;
        const dr = Math.pow(0.25, dt);
        for (let i = 0; i < this.M; i++) {
          if (this.mlife[i] <= 0) continue;
          this.mlife[i] -= dt;
          const o = i * 3;
          this.mvel[o] *= dr; this.mvel[o + 2] *= dr; this.mvel[o + 1] = this.mvel[o + 1] * dr - 1.6 * dt;
          this.mpos[o] += this.mvel[o] * dt; this.mpos[o + 1] += this.mvel[o + 1] * dt; this.mpos[o + 2] += this.mvel[o + 2] * dt;
          const p = Math.max(0, this.mlife[i] / this.mmax[i]), c = Math.min(1, (1 - p) * 6) * p * 0.3;
          this.mcol[o] = c; this.mcol[o + 1] = c; this.mcol[o + 2] = c;
          if (this.mlife[i] <= 0) this.mpos[o + 1] = -999;
        }
        this.mist.geometry.attributes.position.needsUpdate = true; this.mist.geometry.attributes.color.needsUpdate = true;
        for (const r of this.rings) {
          if (r.life <= 0) continue;
          r.life -= dt;
          const p = 1 - r.life / r.max;
          r.m.scale.setScalar(r.m.scale.x + r.grow * dt * (1 - p * 0.6));
          r.m.position.y = WaterSurface.heightAt(r.m.position.x, r.m.position.z) + 0.09;
          r.m.material.opacity = 0.5 * (1 - p) * (1 - p);
          if (r.life <= 0) r.m.visible = false;
        }
        // water running off the mount after it climbs out
        if (this.dripT > 0) {
          this.dripT -= dt;
          const k = this.dripT / (this.dripMax || 1.5), n = Math.round(dt * 160 * k + Math.random() * 0.5);
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 0.9;
            this._emit(app.px + Math.cos(a) * r, app.py + 0.5 + Math.random() * 0.8, app.pz + Math.sin(a) * r, Math.cos(a) * 0.8, 0.5, Math.sin(a) * 0.8, 0.6);
          }
        }
        this._wake(dt);
      },
      // Rebuild the wake ribbons: each trail sample drifts outward with age (the V), widens and fades.
      _wake(dt) {
        const T = this.trail, L = this.TRAIL_LIFE;
        for (let i = T.length - 1; i >= 0; i--) { T[i].age += dt; if (T[i].age > L) T.pop(); }
        const n = T.length;
        this.wake.forEach((W) => {
          W.m.visible = n >= 2;
          if (n < 2) return;
          for (let i = 0; i < this.TRAIL_MAX; i++) {
            const t = T[Math.min(i, n - 1)], a = t.age, p = a / L, k = i * 2;
            const fade = i >= n ? 0 : Math.pow(1 - p, 1.6) * Math.min(1, a * 9 + 0.25) * t.s;
            let off, w, c;
            if (W.side) { off = W.side * (t.hw * 0.9 + a * (1.8 + 2.6 * t.s)); w = 0.4 + a * 0.55; c = fade * 0.5; }
            else { off = 0; w = t.hw * 0.8 + a * 0.3; c = Math.pow(1 - Math.min(1, a / 1.0), 1.6) * t.s * (i >= n ? 0 : 0.3); }
            const cx = t.x + t.rx * off, cz = t.z + t.rz * off;
            const ax = cx - t.rx * w, az = cz - t.rz * w, bx = cx + t.rx * w, bz = cz + t.rz * w;
            W.pos[k * 3] = ax; W.pos[k * 3 + 1] = (c > 0.004 ? WaterSurface.heightAt(ax, az) : 0) + 0.08; W.pos[k * 3 + 2] = az;
            W.pos[k * 3 + 3] = bx; W.pos[k * 3 + 4] = (c > 0.004 ? WaterSurface.heightAt(bx, bz) : 0) + 0.08; W.pos[k * 3 + 5] = bz;
            W.uv[k * 2] = 0; W.uv[k * 2 + 1] = i * 0.22; W.uv[k * 2 + 2] = 1; W.uv[k * 2 + 3] = i * 0.22;
            W.col[k * 3] = W.col[k * 3 + 1] = W.col[k * 3 + 2] = W.col[k * 3 + 3] = W.col[k * 3 + 4] = W.col[k * 3 + 5] = c;
          }
          const ga = W.m.geometry.attributes; ga.position.needsUpdate = true; ga.uv.needsUpdate = true; ga.color.needsUpdate = true;
        });
      },
      clear() {
        if (this.life) this.life.fill(0);
        if (this.mlife) { this.mlife.fill(0); this.mpos.fill(-999); }
        this.rings.forEach((r) => { r.life = 0; r.m.visible = false; });
        this.trail = []; this.dripT = 0; this.lens = [];
        if (this.wake) this.wake.forEach((W) => { W.m.visible = false; });
        if (this.collar) this.collar.visible = false;
        if (this.wings) this.wings.forEach((w) => { w.m.visible = false; });
      }
    };
