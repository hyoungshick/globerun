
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
    // the monsters already beaten. No traffic, no pedestrians; barriers, debris and hard contact cost hearts.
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
          if (won(sp.finalBeaten)) {
            out.finalBeaten = true;
            // An optional same-tour receipt survives a failed difficulty
            // write. Older saves have no receipt and still load unchanged.
            const r = sp.finalClear, ids = SaveStore.MODE_IDS;
            if (r && ids.includes(r.difficulty) && Number.isSafeInteger(r.count) && r.count > 0) {
              const prior = out.finalClear;
              if (!prior || ids.indexOf(r.difficulty) < ids.indexOf(prior.difficulty)
                || (r.difficulty === prior.difficulty && r.count > prior.count)) {
                out.finalClear = { difficulty: r.difficulty, count: r.count };
              }
            }
          }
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
      load() { this.state = SaveStore.read(this.KEY); },
      // All of these rewards last for the tour. Include wins from another tab
      // without mutating live state when Firestore retries a transaction.
      snapshot(remote) { return SaveStore.read(this.KEY, this.state, remote); },
      save() {
        this.state = this.snapshot();
        SaveStore.write(this.KEY, this.state);
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      // Final victory has three persisted witnesses (clear map, mode record,
      // special record). The mode mark and the matching special receipt
      // carry an absolute lifetime count so a crash between writes cannot
      // double-count the tour, guess its difficulty, or replay the final.
      completeFinal() {
        GameMode.onTourCleared();
        this.state.finalBeaten = true;
        this.state.endingSeen = false;
        const receipt = GameMode.clearReceipt();
        if (receipt) this.state.finalClear = receipt;
        this.save();
      },
      reconcileFinal(cleared) {
        const id = FINAL_CITY.id;
        if (!this.state.finalBeaten && !cleared[id]) return;
        const modeReceipt = GameMode.clearReceipt();
        // A final city clear plus a mode mark is evidence that the special
        // write was interrupted. Do not invent a clear from an old best time
        // or an isolated legacy flag.
        if (!this.state.finalBeaten) {
          if (!modeReceipt) return;
          this.state.finalBeaten = true;
          if (this.state.endingSeen !== true) this.state.endingSeen = false;
          this.state.finalClear = modeReceipt;
          this.save();
        }
        if (this.state.finalClear) GameMode.restoreClearReceipt(this.state.finalClear);
        if (!cleared[id] && (this.state.finalClear || modeReceipt)) {
          cleared[id] = true;
          SaveStore.write(ProgressMaps.KEYS.cleared, cleared);
        }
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
        // A same-tour merge (or a skipped optional bonus) may leave earlier
        // bonuses outstanding when the escape becomes mandatory. Every route
        // must honor that gate before choosing an optional stop.
        const must = this.mandatory();
        if (must) return must;
        const n = countClearedWorldRegions();
        if (n >= GLOBE_CITIES.length && !this.state.finalBeaten) return FINAL_CITY;
        for (const b of this.BONUSES) if (n >= b.after && !this.state.done[b.city.id]) return b.city;
        return null;
      }
    };
    SaveStore.bind(SpecialStages.KEY, (...s) => SpecialStages._merged(...s));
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
      active: null, phase: 'off', t: 0, countStep: -1, hits: 0, _completion: null,

      // Common entry: the city is built; hide the regular monster and run the intro.
      start(stage) {
        this.active = stage; this.phase = 'intro'; this.t = 0; this.countStep = -1; this.hits = 0; this._completion = null;
        StageFlow.active = false;
        this.boss = StageFlow.holdBoss();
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
        // One outcome per run (RunEnd). Persist the result at settlement,
        // before any podium or other presentation: the player may leave
        // during that show. The completion holds the single committed
        // result until its run-scoped presentation is allowed to finish.
        let completion = this._completion;
        if (!completion) {
          const kind = success ? 'win' : 'loss';
          if (typeof RunEnd !== 'undefined' && !RunEnd.is(kind) && !RunEnd.settle(kind)) return;
          const podium = success && st.ceremony && !st.ceremonyDone;
          app.mode = podium ? 'gpPodium' : 'stageClear';
          completion = this._completion = { success, waiting: true, result: null };
          const r = completion.result = st.result(success);
          if (!app.cityStars) app.cityStars = {};
          app.cityStars[app.activeCity.id] = Math.max(app.cityStars[app.activeCity.id] || 0, r.stars || 0);
          savePbRecords();
          // Leaving before settlement or running out of hearts keeps the
          // bonus for retry. Seeing the result presentation is not required.
          if (success) { SpecialStages.state.done[app.activeCity.id] = true; SpecialStages.save(); }
          if (success) Journey.won(app.activeCity, true); else Journey.lost(app.activeCity.id);
          // The escape must be passed and follows the difficulty.
          if (success && st === BonusEscape && typeof GameMode !== 'undefined') GameMode.noteWin();
          if (typeof Trophies !== 'undefined') Trophies.checkState();
          if (podium) {
            st.ceremony(TourScope.bind(() => {
              if (this._completion !== completion || this.active !== st) return;
              completion.waiting = false;
              app.mode = 'driving';
              this.finish(success);
            }, 'run'));
            return;
          }
          completion.waiting = false;
        }
        if (completion.waiting) return;
        // Presentation/cleanup happens once, after the ceremony if any.
        success = completion.success;
        const r = completion.result;
        this._completion = null; this.active = null; this.phase = 'off';
        app.mode = 'stageClear'; app.lastRunWon = !!success; app.speed = 0;
        document.body.classList.remove('phase-bonus');
        this._hud(false);
        app.bonusReward = null;
        if (st.cleanup) st.cleanup();
        const mustRetry = !success;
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
        this._completion = null;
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
      rings: [], got: 0, combo: 0, comboT: 0, hearts: 0,
      held: 0, spilt: [],
      // Rings of the running chain are only in hand: every tenth ring in a row puts them away with BONUS on top,
      // and so does letting the chain run out. A blow knocks what is in hand over the road (as in the 3D Sonic games).
      BONUS: 2,
      subtitle() { return app.lang === 'en' ? 'RING RUSH · fly through the golden rings!' : '링 러시 · 황금 링을 통과하세요!'; },
      introSound() { this._chime(0, 0.12); TourScope.later(() => this._chime(4, 0.12), 140, 'run'); TourScope.later(() => this._chime(7, 0.14), 280, 'run'); },

      setup() {
        this.cleanup();
        this.got = 0; this.combo = 0; this.comboT = 0; this.held = 0; this.hearts = app.hearts;
        // Big, thick, polished gold rings: a gold matcap (bright streaks like a studio-lit metal
        // toy, the same in any light and cheap on phones) plus a star glint that runs around each ring.
        const R = this.RING_R, TUBE = this.RING_TUBE;
        const mat = new THREE.MeshMatcapMaterial({ matcap: this._goldMatcap(), fog: false, toneMapped: false });
        const geo = new THREE.TorusGeometry(R, TUBE, 12, 36);
        const glintMat = new THREE.SpriteMaterial({ map: this._glintTex(), color: 0xfffbe6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const place = (x, z, y, yaw) => {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z); m.rotation.y = yaw;
          const g = new THREE.Sprite(glintMat.clone());
          g.scale.setScalar(1.6); m.add(g);
          cityWorldGroup.add(m);
          this.rings.push({ mesh: m, glint: g, x, y, z, got: false, spin: Math.random() * 6, nx: Math.sin(yaw), nz: Math.cos(yaw), side: null, gotT: 0 });
        };
        // One line of rings once round the coast loop, starting where the car stands at the head of a long
        // side: no junction to stop for, no turn sharper than the road's own. Rings stand close enough to be
        // taken one after another, winding down the road, with a gap to breathe (and to steer round a car)
        // after every eight.
        const pads = (OpeningActionGuide.pads || []).filter((p) => p.kind === 'jump');
        const loop = this._loop();
        if (loop.length) {
          const e = loop[0];
          app.px = e.ax + e.dx * 0.1; app.pz = e.az + e.dz * 0.1; app.heading = app.camYaw = Math.atan2(e.dx, e.dz);
        }
        let run = 0;
        loop.forEach((e) => {
          const yaw = Math.atan2(e.dx, e.dz), amp = Math.min(3.8, e.halfW * 0.4);
          for (let k = Math.ceil(run / this.STEP); k * this.STEP < run + e.len; k++) {
            if (k < 4 || k % 11 >= 8) continue;   // a run-up before the first
            const d = k * this.STEP, lat = Math.sin(d / 26) * amp, t = (d - run) / e.len;
            const x = e.ax + e.dx * t + e.nx * lat, z = e.az + e.dz * t + e.nz * lat;
            // the high rings after a ramp stand alone
            if (pads.some((p) => { const ux = Math.sin(p.yaw), uz = Math.cos(p.yaw), al = (x - p.x) * ux + (z - p.z) * uz; return al > -4 && al < 27 && Math.abs((x - p.x) * uz - (z - p.z) * ux) < 9; })) continue;
            place(x, z, R + TUBE + 0.15, yaw);
          }
          run += e.len;
        });
        // High rings right after each jump ramp.
        pads.forEach((p) => {
          const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
          place(p.x + fx * 12, p.z + fz * 12, 6.4, p.yaw);
          place(p.x + fx * 20, p.z + fz * 20, 5.4, p.yaw);
        });
        this.total = this.rings.length;
        this.goal = Math.min(this.GOAL, this.total);   // a fixed, clear target
        this.reached = false;
        BonusRunner.setHud(this._hudHtml());
      },
      // The coast loop's roads in driving order, from the head of its longest side.
      _loop() {
        const all = world.edges.filter((e) => e.name === 'Training Loop');   // not the straights inside it, nor the country roads outside
        if (!all.length) return all;
        let s = 0;
        const turn = (i) => { const a = all[(i + all.length - 1) % all.length], b = all[i]; return Math.abs(a.dx * b.dz - a.dz * b.dx) / (a.len * b.len); };
        // the side that runs straight the longest: the head is the road after its last bend
        let best = -1;
        for (let i = 0; i < all.length; i++) {
          let len = all[i].len, j = i + 1;
          while (j < i + all.length && turn(j % all.length) < 0.12) { len += all[j % all.length].len; j++; }
          if (turn(i) >= 0.12 && len > best) { best = len; s = i; }
        }
        return all.slice(s).concat(all.slice(0, s));
      },
      RING_R: 2.6, RING_TUBE: 0.5, STEP: 11, GOAL: 40,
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

      // Bright pentatonic blip, one step higher for every ring in a combo; once at the top it plays on in the
      // top five notes. pan: a chain rings left and right by turns.
      _chime(step, gain, pan) {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const scale = [0, 2, 4, 7, 9], n = step < 15 ? step : 10 + step % 5;
        const semis = scale[n % 5] + 12 * Math.floor(n / 5);
        const f = 880 * Math.pow(2, semis / 12);
        const t = ss.ctx.currentTime;
        let out = ss.sfxGain;
        if (pan && ss.ctx.createStereoPanner) { out = ss.ctx.createStereoPanner(); out.pan.value = pan; out.connect(ss.sfxGain); }
        [[f, 'triangle', gain || 0.1], [f * 2, 'sine', (gain || 0.1) * 0.4]].forEach(([fr, type, g]) => {
          const o = ss.ctx.createOscillator(), a = ss.ctx.createGain();
          o.type = type; o.frequency.value = fr;
          a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.005); a.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
          o.connect(a).connect(out); o.start(t); o.stop(t + 0.37);
        });
      },

      // A short rush of air through the ring: band-passed noise sweeping up.
      _whoosh(c, k = 1) {
        const ss = SoundStudio;
        if (!ss.ctx || ss.muted || !ss.sfxOn) return;
        const ctx = ss.ctx, t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.3);
        if (!this._noise || this._noise.length !== len) { this._noise = ctx.createBuffer(1, len, ctx.sampleRate); const d = this._noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
        const src = ctx.createBufferSource(); src.buffer = this._noise;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
        bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(5200 + Math.min(4, c) * 300, t + 0.22);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.28 * k, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
        src.connect(bp).connect(g).connect(ss.sfxGain); src.start(t); src.stop(t + 0.3);
      },

      // One ring, the moment the car goes through it. Nothing stops or shakes: a chain is one run of speed.
      // The ring turns white-hot and swells where it stands, so the camera flies through it after the car
      // (see update); gold sparks fly off its two sides, the chime climbs from side to side with a rush of
      // air, the car gets its speed kick, the counter jumps, the hand feels a tick. Every tenth ring in a
      // row is a surge: a longer boost, a deeper sound, a gold edge.
      _pickupFx(r) {
        const c = this.combo, surge = c % 10 === 0, pan = (c % 2 ? -1 : 1) * 0.45;
        this._chime(c - 1, c > 1 ? 0.15 : 0.2, pan);
        this._whoosh(c, c > 1 ? 0.6 : 1);
        if (typeof SfxBank !== 'undefined') {
          SfxBank.play('coin_0', { gain: 0.42, rate: 1 + Math.min(0.5, (c - 1) * 0.035), pan });
          if (surge) { SfxBank.play('forcefield_0', { gain: 0.45, rate: 1.3 }); SfxBank.play('lowboom_1', { gain: 0.4, rate: 1.3 }); }
        }
        PhysicsArena.camFovKick = Math.max(PhysicsArena.camFovKick || 0, surge ? 9 : 3.2);
        [-1, 1].forEach((s) => FXPool.spawnBurst(r.x + r.nz * s * this.RING_R, r.y + 0.6, r.z - r.nx * s * this.RING_R, 0xfde047, surge ? 16 : 8));
        FXPool.spawnBurst(app.px, (app.py || 0) + 1.2, app.pz, 0xffffff, surge ? 16 : 6);
        if (surge) FXPool.spawnRingPop(r.x, r.y, r.z, 0xfacc15, 7);
        if (r.mesh && r.mesh.material) {
          const old = r.mesh.material;
          r.mesh.material = old.clone(); r.mesh.material.color.setRGB(2.2, 2.1, 1.7);
          // The base material is shared by the uncollected rings. Once its last
          // user clones it, no scene traversal can find it to dispose it later.
          if (!this.rings.some((other) => other.mesh.material === old)) old.dispose();
        }
        if (r.glint) { r.glint.material.opacity = 1; r.glint.scale.setScalar(5); }
        app.boostTimer = Math.max(app.boostTimer || 0, surge ? 1.5 : 0.4);
        const top = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 1.08;
        if (app.speed < top) app.speed = Math.min(app.speed + 1.5, top);   // a kick, never a brake on a car already faster
        // the gold edge marks the first ring and each surge only: at every ring of a chain it would strobe
        if (c === 1 || surge) {
          let fl = document.getElementById('ringFlash');
          if (!fl) { fl = document.createElement('div'); fl.id = 'ringFlash'; document.body.appendChild(fl); }
          restartAnim(fl, 'go');
        }
        let cc = document.getElementById('ringCombo');
        if (!cc) { cc = document.createElement('div'); cc.id = 'ringCombo'; document.body.appendChild(cc); }
        cc.textContent = surge ? `×${c} 💍+${this.BONUS}` : c > 1 ? `×${c}` : '💍 +1';
        cc.style.fontSize = `calc(var(--play-title) * ${(0.8 + Math.min(20, c) * 0.03).toFixed(2)})`;
        restartAnim(cc, 'go');
        FeelFX.vibrate(surge ? [25, 30, 45] : 14);
        // the counter jumps
        TourScope.later(() => { const big = document.querySelector('#bonusHud .bh-big'); if (big) { big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); } }, 0, 'run');
      },

      // Once a chain is going, the next ring of the line draws the car gently toward its middle, so a run of
      // rings flows. It gives way at once to the player steering the other way, and to a car in the lane.
      _draw(dt) {
        if (!(this.comboT > 0) || !(Math.abs(app.speed) > 12)) return;
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        let best = null, bd = 30;
        for (const r of this.rings) {
          if (r.got || Math.abs(r.y - this.RING_R) > 2) continue;
          const al = (r.x - app.px) * fx + (r.z - app.pz) * fz;
          if (al > 3 && al < bd && Math.abs((r.x - app.px) * fz - (r.z - app.pz) * fx) < 6) { bd = al; best = r; }
        }
        if (!best) return;
        const lat = (best.x - app.px) * fz - (best.z - app.pz) * fx, axis = app.steerAxis || 0;   // steerAxis > 0 turns toward +lat
        if (Math.abs(axis) > 0.3 && Math.sign(axis) !== Math.sign(lat)) return;
        if ((world.aiCars || []).some((ac) => { const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz, al = dx * fx + dz * fz; return al > 0 && al < 24 && Math.abs(dx * fz - dz * fx - lat) < 3; })) return;
        const v = Math.max(-6, Math.min(6, lat * 2.4)) * dt;
        app.px += fz * v; app.pz -= fx * v;
      },

      // The rings in hand fly off the ride and bounce away over the road. The goal, once reached, stays reached.
      _spill() {
        const lost = Math.min(this.held, this.got - (this.reached ? this.goal : 0));
        this.held = 0;
        if (!(lost > 0)) return;
        this.got -= lost;
        this._scatter(lost);
      },
      _scatter(lost) {
        const mat = new THREE.MeshMatcapMaterial({ matcap: this._goldMatcap(), fog: false, toneMapped: false, transparent: true });
        const geo = new THREE.TorusGeometry(0.55, 0.13, 8, 18);
        for (let i = 0; i < lost; i++) {
          const m = new THREE.Mesh(geo, mat), a = app.heading + (i / lost) * Math.PI * 2 + 0.3;
          m.position.set(app.px, (app.py || 0) + 1.4, app.pz);
          cityWorldGroup.add(m);
          const out = 5 + (i % 3) * 2.2, carry = app.speed * 0.5;
          this.spilt.push({ mesh: m, t: 0, vx: Math.sin(a) * out + Math.sin(app.heading) * carry, vz: Math.cos(a) * out + Math.cos(app.heading) * carry, vy: 8 + (i % 4) * 1.4 });
        }
        if (typeof SfxBank !== 'undefined') [0, 70, 150, 240].forEach((ms, i) => TourScope.later(() => SfxBank.play('coin_0', { gain: 0.4 - i * 0.07, rate: 0.8 - i * 0.08 }), ms, 'run'));
      },
      _roll(dt) {
        if (!this.spilt.length) return;
        for (const s of this.spilt) {
          s.t += dt; s.vy -= 26 * dt;
          const p = s.mesh.position;
          p.x += s.vx * dt; p.z += s.vz * dt; p.y += s.vy * dt;
          if (p.y < 0.55 && s.vy < 0) { p.y = 0.55; s.vy *= -0.6; s.vx *= 0.7; s.vz *= 0.7; }
          s.mesh.rotation.y += dt * 9;
          s.mesh.visible = s.t < 1.1 || Math.floor(s.t * 14) % 2 === 0;   // blinks before it is gone
        }
        if (this.spilt.every((s) => s.t > 1.7)) this._sweep();
      },
      _sweep() { if (this.spilt.length) retireCityObjects(this.spilt.map((s) => s.mesh), [this._mc]); this.spilt = []; },

      update(dt, running) {
        const now = performance.now() * 0.001;
        if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0 && this.combo) { this.combo = 0; this.held = 0; BonusRunner.setHud(this._hudHtml()); } }
        // a crash breaks the chain and spills what is in hand
        if (app.hearts < this.hearts && this.combo) { this._spill(); this.combo = 0; this.comboT = 0; BonusRunner.setHud(this._hudHtml()); }
        this._roll(dt);
        this.hearts = app.hearts;
        if (running) this._draw(dt);
        for (const r of this.rings) {
          if (r.got) {
            // white-hot, it swells and spins where it stands while the camera comes through it, then it is gone
            if (r.gone) continue;
            r.gotT += dt;
            const k = r.gotT, behind = typeof camera !== 'undefined' && camera.position ? (camera.position.x - r.x) * r.nx + (camera.position.z - r.z) * r.nz : 0;
            if (r.camSide === undefined) r.camSide = Math.sign(behind);
            const u = Math.min(1, k / 0.12);
            r.mesh.scale.setScalar(1 + 0.3 * u * (2 - u) + k * 0.25);
            r.mesh.rotation.z += dt * 9;
            // back to gold before it fills the screen: white at every ring of a chain would strobe
            if (r.mesh.material && r.mesh.material.color) { const w = Math.max(0, 1 - k / 0.14); r.mesh.material.color.setRGB(1.1 + 1.1 * w, 1.05 + 1.05 * w, 0.95 + 0.75 * w); }
            if (r.glint) r.glint.material.opacity = Math.max(0, 1 - k * 2.5);
            if (k > 0.7 || (k > 0.05 && Math.sign(behind) !== r.camSide)) { r.gone = true; r.mesh.visible = false; }
            continue;
          }
          // far rings are not drawn: a trail is many rings, a handful of them in view
          const far = (app.px - r.x) * (app.px - r.x) + (app.pz - r.z) * (app.pz - r.z) > 32400;
          r.mesh.visible = !far;
          if (far) { r.side = null; r.prevD2 = null; continue; }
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
          if (this.combo === 1) this.held = 0;
          this.held++;
          if (this.combo % 10 === 0) { this.got += this.BONUS; this.held = 0; }
          this._pickupFx(r);
          app.boostGauge = Math.min(100, app.boostGauge + 3);
          if (!this.reached && this.got >= this.goal) {
            this.reached = true;
            FXPool.addFloatingText(app.lang === 'en' ? '🎉 GOAL! Max hearts +1' : '🎉 목표 달성! 최대 하트 +1', '#fb7185');
            [0, 2, 4, 7].forEach((k, i) => TourScope.later(() => this._chime(k + 5, 0.13), i * 90, 'run'));
          }
          BonusRunner.setHud(this._hudHtml());
          if (this.rings.every((o) => o.got)) { app.timeLeft = Math.min(app.timeLeft, 0.01); }
        }
      },

      result(success) {
        const en = app.lang === 'en', g = this.goal, g2 = Math.min(this.total, Math.round(g * 1.3)), g3 = Math.min(this.total, Math.round(g * 1.6));
        const stars = !success ? 0 : (this.got >= g3 ? 3 : (this.got >= g2 ? 2 : (this.got >= g ? 1 : 0)));
        if (stars) SpecialStages.grant('hearts', 1);
        return {
          stars, stamp: stars ? (en ? 'GOAL CLEAR!' : '목표 달성!') : (success ? (en ? 'SO CLOSE!' : '아쉬워요!') : 'K.O.'),
          value: `💍 ${this.got} / ${g}`,
          note: stars ? (en ? '❤️ Max hearts +1 for the rest of the tour!' : '❤️ 남은 여정 동안 최대 하트 +1!') : (success ? (en ? `Goal was ${g} rings` : `목표는 링 ${g}개였어요`) : (en ? 'No hearts left' : '하트를 모두 잃었어요')),
          rules: en ? [`${g} rings (goal)`, `${g2} rings`, `${g3} rings`] : [`링 ${g}개 (목표)`, `링 ${g2}개`, `링 ${g3}개`],
          reward: null
        };
      },

      cleanup() {
        // Retire all rings as a batch: they share a torus and the uncollected
        // rings share one material. The page-cached textures survive the run.
        this._sweep();
        retireCityObjects(this.rings.map((r) => r.mesh), [this._mc, this._gt]);
        this.rings = [];
      }
    };

    // ---------------------------------------------------------------------------------------
    // ESCAPE: the Cryo Titan runs you down through a walled road grid; survive the clock.
    // Not a bonus: the tour does not go on until you get away.
    const BonusEscape = {
      // The Titan is behind you and in view the whole time (the camera rises behind the car, see
      // camView), so you watch it gain. It hunts in three ways:
      //  - the chase: it holds a gap that shrinks over the stage (in view behind you), and if you
      //    slow right in front of it (a wall, a stall) it goes for you;
      //  - a charge: it roars, then rushes in a straight line at where you will be, faster than
      //    you cruise; swerve out of its line or dash ahead;
      //  - the leap: it plants both feet, coils down and bursts up to land on you. A red circle follows
      //    where you will be, then locks; steer out from under it (or brake). Then it stands in
      //    your way, so drive round it.
      // It runs on its own two legs and jumps off both of them (TitanRig, the joints it has in the final duel).
      // A hit costs a share of the ride's hearts (four hits, three on the bike) and throws you forward.
      // Hearts gone, you are caught. Tuned with tools/qa/bonus_sim.py (casual bot, normal tour)
      // so about half the attempts get away: car 10 of 20.
      P: {
        startGap: 14, gap0: 13, gap1: 9,     // the gap it keeps, from the start to the end of the stage
        catchK: 1.6,                          // extra speed per metre it is behind that gap
        vMax: 1.18,                           // its top chase speed, in shares of your top speed (a dash is 1.25)
        vFar: 1.5,                            // its speed when far behind
        leash: 34,                            // m: further behind than this it is off the picture, and matches your pace
        lunge: 0.4,                           // below this share of your top speed (a wall, a stall) it goes for you
        turn: 2.4,                            // rad/s
        charge: { every: [7.0, 9.0], warn: 0.75, dur: 1.25, speed: 1.25 },   // speed: shares of your top speed (a dash is 1.25)
        leap: { every: [9.0, 11.0], crouch: 0.8, plant: 0.4, air: 1.4, dive: 0.66, land: 0.55, lock: 0.8, high: 13, r: 8.5 },   // plant: s of the wind-up it still runs, before it stands on both feet and coils; lock: the circle stops following you this long before it lands
        hitStun: 1.3,
        // Per ride, how hard it presses (attacks come this much more often):
        // the car is the hardest to steer at its speed, so the others get more of the Titan.
        ride: { car: 1, dino: 1.4, bike: 1.6, hippo: 1.9 },
        // Hits that use up the ride's own hearts: four, but three on the bike, which slips past the
        // Titan's attacks far more easily than the others.
        hitsToCatch: { bike: 3 }
      },
      // The chase camera during the stage: this much further back, higher and tipped down (radians),
      // so the car sits in the upper half of the screen with the Titan behind it below.
      // When the Titan falls further behind (a dash, a hit that throws you forward), the camera backs
      // off (and rises `rise` m per metre), far enough that the Titan's body stays above the bottom
      // of the picture: no steeper below the camera than `steep` (the tangent of that angle), with
      // `margin` m to spare. Up to `maxExtra` m.
      CAM: { back: 14.5, up: 8.8, pitch: 0.46, fov: 55, leapTilt: 0.34, steep: 1.7, margin: 3, rise: 0.35, maxExtra: 28 },
      press: 1, b: null, spd: 0, stun: 0, hitCd: 0, leap: null, landT: 0, charge: null, hitsBy: {}, leapCd: 0, chargeCd: 0, clock: 0,
      walls: null, wallCd: 0, _first: null,
      subtitle() { return app.lang === 'en' ? 'THE CRYO TITAN IS HUNTING YOU · survive the clock!' : '크라이오 타이탄이 쫓아온다 · 시간 끝까지 도망쳐라!'; },
      introSound() { StageFlow._siren(); },

      setup(runner) {
        const b = runner.boss, P = this.P;
        this.b = b; this.stun = 0; this.hitCd = 0; this.spd = 0; this.clock = 0;
        this.leap = null; this.landT = 0; this.charge = null; this.hitsBy = {}; this.wallCd = 0;
        this.press = P.ride[app.mountId] || 1;
        this.leapCd = (P.leap.every[0] - 1.5) / this.press; this.chargeCd = (P.charge.every[0] - 1) / this.press;
        this._first = { leap: true, charge: true };
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        if (b && b.mesh) {
          b.mesh.visible = true;
          // No target markers: it is not a monster to hunt here, and the beam would hide the car.
          ['bossArrow', 'bossSkyPillar', 'bossSkyCore', 'bossGroundRing'].forEach((k) => { if (b.mesh.userData[k]) b.mesh.userData[k].visible = false; });
          b.x = app.px - fx * P.startGap; b.z = app.pz - fz * P.startGap; b.yaw = app.heading;
          b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.set(0, b.yaw, 0);
        }
        BonusRunner.setHud(this._hudHtml(P.startGap));
        this._buildWalls();
      },

      // 0..1: how far the chase camera rises behind the car to show the Titan (1 for the stage).
      camView() { return BonusRunner.active === this && this.b && app.mode === 'driving' ? 1 : 0; },
      // 0..1: during a leap the camera looks up the road, to follow the jump and show the red circle.
      camTilt() { return this.leap && this.camView() ? 1 : 0; },
      // How far behind the car the Titan is, along the car's heading (0 when it is level or ahead).
      // The camera stays behind it by this much, so it is always in the picture, even after a dash.
      camBehind() {
        if (!this.camView()) return 0;
        const b = this.b;
        return Math.max(0, -((b.x - app.px) * Math.sin(app.heading) + (b.z - app.pz) * Math.cos(app.heading)));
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

      _say(first, ko, en, color) {
        // The first time each attack comes, a line says what to do; after that only the attack.
        if (!this._first || !this._first[first]) return;
        this._first[first] = false;
        FXPool.addFloatingText(app.lang === 'en' ? en : ko, color);
      },

      // ------------------------------------------------------------------ the leap
      // Where you will be in `t` seconds if you hold your speed and heading: the leap lands on you.
      _landingSpot(t) {
        const v = Math.max(10, Math.abs(app.speed));
        return PhysicsArena.travelLead(v * t);
      },
      _startLeap() {
        const P = this.P.leap, b = this.b;
        const spot = this._landingSpot(P.crouch + P.air);
        if (!spot) return false;
        const mark = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
        mark.position.set(spot.x, 0.16, spot.z); mark.scale.setScalar(P.r); cityWorldGroup.add(mark);
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b1235, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        shadow.position.set(spot.x, 0.14, spot.z); shadow.scale.setScalar(0.1); cityWorldGroup.add(shadow);
        // A faint red column over the circle, so the spot reads from far up the road.
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        beam.scale.set(P.r * 0.9, 26, P.r * 0.9); beam.position.set(spot.x, 13, spot.z); cityWorldGroup.add(beam);
        this.leap = { phase: 'crouch', t: 0, crouch: P.crouch, dur: P.air, x0: b.x, z0: b.z, x1: spot.x, z1: spot.z, mark, shadow, beam, land: 0 };
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.7, rate: 0.5 });
        HQVoice.say('esc_roar', { prio: 1, cd: 9000, maxDelay: 800 });
        this._say('leap', '⚠️ 점프해서 덮쳐요! 빨간 원 밖으로 피해요!', '⚠️ IT LEAPS! Get out of the red circle!', '#fca5a5');
        return true;
      },
      // Runs the leap; true while the Titan is in the air (no chasing then). It crouches as it runs.
      _updateLeap(dt) {
        const L = this.leap, b = this.b, P = this.P.leap;
        if (!L) return false;
        if (L.phase === undefined) L.phase = 'air';
        if (L.phase === 'crouch') {
          L.t += dt;
          // The circle comes up as it runs its last steps; then it digs in with both feet and coils right down.
          if (!L.planted && L.t >= P.plant) {
            L.planted = true;
            FXPool.spawnGroundKick(b.x, 0.3, b.z, 14);
            for (let i = 0; i < 5; i++) FXPool.spawnDriftPuff(b.x + (Math.random() - 0.5) * 6, 0.3, b.z + (Math.random() - 0.5) * 6, 0xe0f2fe);
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.2);
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.6, rate: 0.9 });
          }
          this._aim(dt, L.crouch - L.t + L.dur);
          if (L.mark) { L.mark.material.opacity = 0.5 + 0.4 * Math.abs(Math.sin(L.t * 12)); L.mark.scale.setScalar(P.r * (1.25 - 0.25 * Math.min(1, L.t / L.crouch))); }
          if (L.t >= L.crouch) {
            L.phase = 'air'; L.t = 0; L.x0 = b.x; L.z0 = b.z; this.spd = 0;
            // it bursts off both feet
            FXPool.spawnGroundKick(b.x, 0.3, b.z, 18); FXPool.spawnBurst(b.x, 1, b.z, 0xe0f2fe, 30);
            if (b.life) b.life.squashV -= 10;
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.4);
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.8, rate: 0.7 });
          }
          return false;
        }
        if (L.phase === 'air') {
          L.t += dt;
          const k = Math.min(1, L.t / L.dur);
          if (L.dur - L.t > P.lock) this._aim(dt, L.dur - L.t);
          else if (!L.locked) { L.locked = true; if (L.mark) L.mark.material.color.setHex(0xff2d2d); }
          const at = TitanRig.pounceAt(k, P.dive);
          b.x = L.x0 + (L.x1 - L.x0) * at.way; b.z = L.z0 + (L.z1 - L.z0) * at.way;
          b.yaw = Math.atan2(L.x1 - L.x0, L.z1 - L.z0);
          L.k = k; L.y = at.y * (L.high || P.high);
          if (L.mark) { L.mark.material.opacity = 0.55 + 0.4 * Math.abs(Math.sin(L.t * 16)); L.mark.scale.setScalar(P.r * (0.85 + 0.15 * k)); }
          if (L.shadow) { L.shadow.material.opacity = 0.15 + 0.4 * k; L.shadow.scale.setScalar(P.r * (0.3 + 0.7 * k)); }
          if (k >= 1) { this._land(); return false; }
          return true;
        }
        return false;
      },
      // The circle follows where you will be until it locks (P.leap.lock before landing); from then
      // on it stays put, and you get out from under it by steering aside or braking.
      _aim(dt, tLeft) {
        const L = this.leap, t = this._landingSpot(tLeft), k = followK(7, dt);
        L.x1 += (t.x - L.x1) * k; L.z1 += (t.z - L.z1) * k;
        if (L.mark) L.mark.position.set(L.x1, 0.16, L.z1);
        if (L.shadow) L.shadow.position.set(L.x1, 0.14, L.z1);
        if (L.beam) L.beam.position.set(L.x1, 13, L.z1);
      },
      // Lands: the leap is over (its marks go), the knees take the impact (landT, see _pose) and
      // the chase goes on from where it stands, after a moment to turn round.
      _land() {
        const L = this.leap, b = this.b, P = this.P.leap;
        retireCityObjects([L.mark, L.shadow, L.beam].filter(Boolean));
        this.leap = null; this.landT = P.land;
        if (b.life) b.life.squashV += 12;
        this.leapCd = (P.every[0] + Math.random() * (P.every[1] - P.every[0])) / (this.press || 1);
        b.x = L.x1; b.z = L.z1; this.spd = 0; this.stun = P.land;
        b.yaw = Math.atan2(app.px - b.x, app.pz - b.z);
        FXPool.spawnGroundKick(b.x, 0.3, b.z, 20);
        FXPool.spawnBurst(b.x, 1.5, b.z, 0xe0f2fe, 40);
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.7);
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 1.0, rate: 0.62 });
        if (navigator.vibrate) try { navigator.vibrate(80); } catch (e) {}
        if (Math.hypot(app.px - b.x, app.pz - b.z) < P.r) this._hit(1, 'leap');
        else this._say('round', '돌아서 지나가요!', 'Drive round it!', '#fde047');
      },
      // The body for this frame: the run, the coil before a jump, the jump and the landing. BossLife.animate has already
      // set the springs. Returns 1 or -1 when a foot comes down.
      _pose(dt, spd) {
        const L = this.leap, b = this.b, P = this.P.leap, C = this.charge;
        if (!b || !b.mesh) return 0;
        const coil = L && L.phase === 'crouch' ? Math.max(0, Math.min(1, (L.t - P.plant) / (L.crouch - P.plant) * 1.7)) : 0;
        const k = L && L.phase === 'air' ? L.k || 0 : -1, land = this.landT > 0 ? this.landT / P.land : 0;
        b.mesh.position.y = 0.04 + (k >= 0 ? L.y || 0 : 0);
        const step = TitanRig.run(b, dt, spd || 0, k < 0 && !coil && !land);
        // legs long as it springs, tucked in the hang, down again for the landing
        const tuck = k < 0 ? 0 : k < 0.2 ? 0 : k < P.dive ? Math.min(1, (k - 0.2) * 5) : Math.max(0, 1 - (k - P.dive) / 0.22);
        TitanRig.squat(b, Math.max(coil * coil * (3 - 2 * coil), land), tuck);
        const [name, rate] = k >= 0 ? (k < 0.3 ? ['launch', 22] : k < P.dive ? ['hang', 14] : ['dive', 20])
          : land ? ['land', 24] : coil ? ['coil', 14]
          : C ? (C.t < this.P.charge.warn ? ['windup', 9] : ['rush', 14])
          : spd > 1 ? ['run', 8] : ['rest', 5];
        TitanRig.hold(b, name, rate, dt);
        return step;
      },

      // ------------------------------------------------------------------ the charge
      _updateCharge(dt) {
        const C = this.charge, P = this.P.charge;
        if (!C) return 0;
        C.t += dt;
        if (C.t < P.warn) return 0;                 // the roar first: time to see it and dash or swerve
        if (C.yaw == null) {
          // It locks onto where you will be and rushes straight there: step aside (a lane, a turn)
          // or dash ahead.
          const b = this.b, lead = 0.45, v = Math.abs(app.speed);
          const aim = PhysicsArena.travelLead(v * lead);
          C.yaw = Math.atan2(aim.x - b.x, aim.z - b.z);
        }
        if (C.t > P.warn + P.dur) { this.charge = null; this.chargeCd = (P.every[0] + Math.random() * (P.every[1] - P.every[0])) / (this.press || 1); return 0; }
        if (Math.random() < 0.5) FXPool.spawnDriftPuff(this.b.x - Math.sin(this.b.yaw) * 4, 0.3, this.b.z - Math.cos(this.b.yaw) * 4, 0xe0f2fe);
        return 1;
      },
      _startCharge() {
        this.charge = { t: 0 };
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.6, rate: 0.75 });
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.2);
        HQVoice.say('esc_roar', { prio: 1, cd: 9000, maxDelay: 800 });
        this._say('charge', '❄️ 돌진해 와요! 옆으로 비키거나 대시!', '❄️ IT CHARGES! Swerve aside or dash!', '#bae6fd');
      },

      // ------------------------------------------------------------------ a hit
      // Costs a heart (k of the normal hit) and throws you forward; the Titan stumbles, so the
      // chase goes on with a gap again. Hearts gone, the stage is lost (onHeartsZeroFinishRun).
      _hit(k, why) {
        const b = this.b, ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;
        if (MountSkills.dodging()) { MountSkills.onDodged('slam'); this.hitCd = 0.8; return; }
        if (app.invulnTimer > 0) return;
        this.hitCd = 1.6; this.stun = this.P.hitStun; this.spd *= 0.4; this.charge = null;
        BonusRunner.hits++;
        this.hitsBy[why || 'body'] = (this.hitsBy[why || 'body'] || 0) + 1;
        // A share of the ride's own hearts, so every ride takes the same number of hits whatever its
        // hearts (four; three on the bike); hearts won elsewhere (Ring Rush, parts, an easy tour) are extra.
        const n = this.P.hitsToCatch[app.mountId] || 4;
        PhysicsArena.losePlayerHearts(k * ((MOUNTS[app.mountId] && MOUNTS[app.mountId].maxHearts) || 4) / n, b.x, b.z, 0.4, true);
        if (PhysicsArena.halted()) return;
        app.speed = Math.max(app.speed, ref * 0.85);
        FXPool.spawnGroundKick(app.px, 0.3, app.pz, 9);
        ComicHit.show(app.px, 2.4, app.pz, 'big', { text: app.lang === 'en' ? 'SMASH!!' : '쾅!!' });
        SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.1, false);
      },

      update(dt, running) {
        const b = this.b, P = this.P;
        if (!b || !b.mesh) return;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, performance.now() * 0.001);
        if (!running) { this._pose(dt, 0); return; }
        this.clock += dt;
        MonsterKit.update && MonsterKit.update(dt);
        if (PhysicsArena.halted()) return;
        const ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS, cruise = ref * CRUISE_SPEED_MULT;
        const elapsed = app.stageMaxSec - app.timeLeft, prog = Math.min(1, elapsed / Math.max(1, app.stageMaxSec));
        const mode = (typeof GameMode !== 'undefined' && GameMode.cur) ? GameMode.cur().titan : 1;
        let d = Math.hypot(app.px - b.x, app.pz - b.z);
        if (this.hitCd > 0) this.hitCd -= dt;

        if (this.landT > 0) this.landT = Math.max(0, this.landT - dt);
        const airborne = this._updateLeap(dt);
        // Landing may settle the last heart. The K.O. now owns the scene.
        if (PhysicsArena.halted()) return;
        if (airborne) {
          b.mesh.position.x = b.x; b.mesh.position.z = b.z; b.mesh.rotation.y = b.yaw;
          this._pose(dt, 0);
          this._pressure(dt, d, 0);
          BonusRunner.setHud(this._hudHtml(d), d < 18);
          return;
        }
        // Next attack: a leap when you are clear ahead, a charge otherwise (not in the last seconds).
        this.leapCd -= dt; this.chargeCd -= dt;
        if (!this.charge && !this.leap && this.stun <= 0 && app.timeLeft > 4 && elapsed > 2) {
          if (this.leapCd <= 0 && d < 40) { if (!this._startLeap()) this.leapCd = 1.5; }
          else if (this.chargeCd <= 0) this._startCharge();
        }
        const charging = this._updateCharge(dt);

        // The chase: hold a gap that closes over the stage (closer on harder tours), faster when
        // behind it, never faster than a little over your cruise unless charging.
        const ahead = (b.x - app.px) * Math.sin(app.heading) + (b.z - app.pz) * Math.cos(app.heading);
        const gap = (P.gap0 + (P.gap1 - P.gap0) * prog) / mode;
        // Your speed away from it (not along the road): round a corner and it closes only as far as
        // the gap allows, so a clean turn is safe and the charges, leaps and stalls are what hit.
        const pv = Math.max(0, app.speed), ux0 = (app.px - b.x) / Math.max(0.1, d), uz0 = (app.pz - b.z) / Math.max(0.1, d);
        const away = Math.max(0, Math.sin(app.heading) * app.speed * ux0 + Math.cos(app.heading) * app.speed * uz0);
        // Far behind (after a hit or your dash) it bounds back into view in long strides.
        let want = ahead > 0 ? cruise * 0.45 : Math.min(ref * (d > 30 ? P.vFar : P.vMax) * mode, away + P.catchK * (d - gap));
        // Past the edge of the picture (a long dash) it never loses more ground: it keeps your pace
        // and strides back into view, so the chase is always on screen.
        if (ahead <= 0 && d > P.leash) want = Math.max(want, away + P.catchK * (d - P.leash));
        if (charging) want = ref * P.charge.speed * mode;
        else if (ahead <= 0 && pv < ref * P.lunge && d < 18 && elapsed > 4) want = ref * 1.1 * mode;   // you slowed right in front of it
        if (elapsed < 0.6) want = 0;                       // the head start
        if (this.stun > 0) { this.stun -= dt; want = 0; }
        const planted = !!(this.leap && this.leap.planted);
        want = planted ? 0 : Math.max(0, want);             // both feet dug in for the jump
        this.spd += Math.max((planted ? -170 : -90) * dt, Math.min(60 * dt, want - this.spd));
        // Heads straight for you over the walls, turning a little slower than you can.
        const wantYaw = Math.atan2(app.px - b.x, app.pz - b.z);
        let dy = wantYaw - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        // Facing away (it landed in your way and you drove past), it wheels round on the spot first:
        // a quicker turn, and it only strides as far as it faces you, so it never walks off the
        // other way in a wide circle and out of the chase.
        if (charging && this.charge && this.charge.yaw != null) { b.yaw = this.charge.yaw; dy = 0; }
        else { const tr = P.turn * (Math.abs(dy) > Math.PI / 2 ? 2 : 1); b.yaw += Math.max(-tr * dt, Math.min(tr * dt, dy)); }
        const spd = this.spd * Math.sqrt(Math.max(0, Math.cos(dy)));
        b.x += Math.sin(b.yaw) * spd * dt; b.z += Math.cos(b.yaw) * spd * dt; b.curSpd = spd;
        b.mesh.position.x = b.x; b.mesh.position.z = b.z; b.mesh.rotation.y = b.yaw;
        if (spd > 10 && Math.random() < 0.1) FXPool.spawnDriftPuff(b.x - Math.sin(b.yaw) * 4, 0.2, b.z - Math.cos(b.yaw) * 4, 0xe0f2fe);
        const step = this._pose(dt, spd);
        d = Math.hypot(app.px - b.x, app.pz - b.z);
        this._pressure(dt, d, spd, step);
        // Its body is solid, and touching it is a hit.
        const bodyR = (MOUNTS[app.mountId].radius || 1.2) + Math.max(2.0, (typeof FinalDuel !== 'undefined' && FinalDuel._contactR ? FinalDuel._contactR(b, app.px, app.pz) : 3) - 0.4);
        if (d < bodyR) { const { x: ux, z: uz } = PhysicsArena.bossNormal(app.px - b.x, app.pz - b.z); app.px = b.x + ux * bodyR; app.pz = b.z + uz * bodyR; }
        if (d < bodyR + 0.6 && this.hitCd <= 0) this._hit(1, charging ? 'charge' : (ahead > 0 ? 'ahead' : (pv < ref * P.lunge ? 'lunge' : 'body')));
        if (!PhysicsArena.halted()) BonusRunner.setHud(this._hudHtml(d), d < 18);
      },

      // How close it is, felt: footsteps (sound, shake, a buzz) that quicken and grow louder,
      // and frost creeping in from the screen edges.
      // step: the foot that came down this frame (1, -1, or 0), from its run.
      _pressure(dt, d, spd, step) {
        const near = Math.max(0, Math.min(1, (40 - d) / 30)), b = this.b;
        if (step) {
          const w = 1.6 * step, sx = Math.cos(b.yaw), sz = -Math.sin(b.yaw);
          FXPool.spawnGroundKick(b.x + sx * w, 0.2, b.z + sz * w, 12);
          if (b.life) b.life.squashV += 1.6;
          if (near > 0.05) {
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.15 + 0.5 * near, rate: 0.75 });
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.06 + 0.18 * near);
            if (near > 0.6 && navigator.vibrate) try { navigator.vibrate(25); } catch (e) {}
          }
        }
        let el = document.getElementById('escapeFrost');
        if (!el) { el = document.createElement('div'); el.id = 'escapeFrost'; document.body.appendChild(el); }
        el.style.opacity = (0.1 + 0.8 * near).toFixed(2);
        el.classList.toggle('ef-danger', d < 16);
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
        // The ice wall instance mesh belongs to this attempt, just like the leap markers.
        retireCityObjects([this.walls, ...(this.leap ? [this.leap.mark, this.leap.shadow, this.leap.beam] : [])]);
        MonsterKit.reset && MonsterKit.reset();
        if (this.b && this.b.mesh) { this.b.mesh.visible = false; this.b.mesh.position.y = 0.04; this.b.mesh.rotation.x = this.b.mesh.rotation.z = 0; }
        this.b = null; this.leap = null; this.landT = 0; this.charge = null; this.walls = null; this._nodeCache = null;
        const el = document.getElementById('escapeFrost'); if (el) el.remove();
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
        FXPool.spawnGroundKick(b.x, 0.4, b.z, 26);
        FXPool.spawnGroundKick(b.x, 3.0, b.z, 18);
        FeelFX.flash = Math.max(FeelFX.flash, 0.5); FeelFX.flashColor.setHex(phase === 2 ? 0x93c5fd : 0xfda4af);
        FeelFX.rollTrauma = 1; PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma, 0.9);
        PhysicsArena.freeze(0.3);   // capped at HITSTOP_MAX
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
