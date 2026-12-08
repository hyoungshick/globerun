
    // =========================================================================
    // 8I. SPECIAL STAGES
    //     SpecialStages     : which special city comes next after a win (two bonus
    //                         stages mid-tour, the Antarctic final after the last city).
    //     BonusRunner       : shared setup, countdown, HUD and result for bonus stages.
    //     RingRush          : sunny coastal bonus, fly through golden rings on the clock.
    //     BonusEscape       : the monster chases YOU along your own trail; survive the clock.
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
      load() {
        try { const v = JSON.parse(localStorage.getItem(this.KEY) || 'null'); if (v) this.state = Object.assign({ done: {}, finalBeaten: false }, v); } catch (e) {}
        this.state.perks = Object.assign({ hearts: 0, power: 0 }, this.state.perks || {});
      },
      save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch (e) {}
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      isSpecial(c) { return !!(c && (c.isBonus || c.isFinal)); },
      // Permanent upgrades won in bonus stages: extra max heart (Ring Rush), ram power (Escape).
      perks() { return this.state.perks || { hearts: 0, power: 0 }; },
      grant(kind, amount) { const p = this.perks(); p[kind] = Math.max(p[kind] || 0, amount); this.state.perks = p; this.save(); },
      // Called after a regular win: returns the special city to fly to, or null.
      pickNext() {
        const n = countClearedWorldRegions();
        if (n >= GLOBE_CITIES.length && !this.state.finalBeaten) return FINAL_CITY;
        for (const b of this.BONUSES) if (n >= b.after && !this.state.done[b.city.id]) return b.city;
        return null;
      }
    };
    SpecialStages.load();

    // ---------------------------------------------------------------------------------------
    const BonusRunner = {
      active: null, phase: 'off', t: 0, countStep: -1, hits: 0,

      // Common entry: the city is built; hide the regular monster and run the intro.
      start(stage) {
        this.active = stage; this.phase = 'intro'; this.t = 0; this.countStep = -1; this.hits = 0;
        SpecialStages.state.done[app.activeCity.id] = true; SpecialStages.save();
        StageFlow.active = false;
        this.boss = world.boss; world.boss = null;
        if (this.boss && this.boss.mesh) this.boss.mesh.visible = false;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        StageFlow._showCityWorld();
        MountSkills.reset(); PlayerCondition.reset(); TensionFX.reset(); ItemRoulette.reset();
        app.mode = 'driving'; app.paused = false;
        app.phase = 'bonusintro';
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = PhysicsArena.vLat = 0;
        app.timeLeft = app.stageMaxSec;
        app.damageTaken = 0;
        document.getElementById('drivingHud').classList.remove('hidden');
        document.body.classList.add('phase-bonus');
        stage.setup(this);
        const w = document.getElementById('warningOverlay');
        const word = w && w.querySelector('.warn-word'), sub = document.getElementById('warningSub');
        if (w) {
          this._word = word ? word.textContent : 'WARNING';
          if (word) word.textContent = 'BONUS';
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
          if (this.t > 2.4) { this._restoreWarning(); this.phase = 'count'; this.t = 0; document.getElementById('countdownOverlay').classList.remove('hidden'); }
        } else if (this.phase === 'count') {
          const step = Math.floor(this.t / 0.8);
          if (step !== this.countStep) {
            this.countStep = step;
            if (step <= 2) { StageFlow._countDigit(String(3 - step), 'cd-' + (3 - step)); SoundStudio.playUiTick && SoundStudio.playUiTick(); }
            else {
              StageFlow._countDigit('GO!', 'cd-go');
              SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
              setTimeout(() => document.getElementById('countdownOverlay').classList.add('hidden'), 650);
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
        const showPoster = () => {
          showResultPoster(r.stars, r.stamp, `${app.activeCity.flag} ${getCityDisplayName(app.activeCity)}`, r.value, r.note, true);
          // A bonus stage scores rings or hits, not a lap time: label it as the result and drop the time BEST row.
          const curLbl = document.getElementById('resCurLabel');
          if (curLbl) curLbl.textContent = app.lang === 'en' ? '🏁 RESULT' : '🏁 결과';
          const bestRow = document.getElementById('resBestRow');
          if (bestRow) bestRow.classList.add('hidden');
          const rules = document.getElementById('resStarRules');
          if (rules) { rules.innerHTML = r.rules.map((t, i) => `<div class="sr-row ${i < r.stars ? '' : 'off'}"><span class="sr-mark">${i < r.stars ? '✔' : '·'}</span><span>${'★'.repeat(i + 1)} ${t}</span></div>`).join(''); rules.classList.remove('hidden'); }
          if (success) { SoundStudio.playMissionCompleteTrill && SoundStudio.playMissionCompleteTrill(); }
          const nextC = ensureLockedRandomRegion();
          if (nextC) AutoAdvance.start(nextC, 6.5);
        };
        // After the Titan escape the Titan has one more line before the result.
        if (st === BonusEscape) Story.playOnce('escape_after', showPoster); else showPoster();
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
      introSound() { this._chime(0, 0.12); setTimeout(() => this._chime(4, 0.12), 140); setTimeout(() => this._chime(7, 0.14), 280); },

      setup() {
        this.cleanup();
        this.got = 0; this.combo = 0; this.comboT = 0;
        const mat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.25 });
        const geo = new THREE.TorusGeometry(1.7, 0.2, 10, 28);
        const place = (x, z, y, yaw) => {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z); m.rotation.y = yaw;
          cityWorldGroup.add(m);
          this.rings.push({ mesh: m, x, y, z, got: false, spin: Math.random() * 6 });
        };
        world.edges.forEach((e, k) => {
          if (e.len < 40 || e.name === 'Cross Straight') return;
          const n = Math.min(3, Math.floor(e.len / 18));
          const yaw = Math.atan2(e.dx, e.dz);
          for (let i = 0; i < n; i++) {
            const t = 0.18 + (i / Math.max(1, n - 1)) * 0.64;
            const lat = Math.sin(i * 0.9 + k) * Math.min(3.2, e.halfW * 0.35);
            place(e.ax + e.dx * t + e.nx * lat, e.az + e.dz * t + e.nz * lat, 1.9, yaw);
          }
        });
        // High rings right after each jump ramp.
        (OpeningActionGuide.pads || []).forEach((p) => {
          if (p.kind !== 'jump') return;
          const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
          place(p.x + fx * 12, p.z + fz * 12, 5.6, p.yaw);
          place(p.x + fx * 20, p.z + fz * 20, 4.6, p.yaw);
        });
        this.total = this.rings.length;
        this.goal = Math.min(30, this.total);   // a fixed, clear target: 30 rings
        this.reached = false;
        BonusRunner.setHud(this._hudHtml());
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

      update(dt, running) {
        const now = performance.now() * 0.001;
        if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0 && this.combo) { this.combo = 0; BonusRunner.setHud(this._hudHtml()); } }
        for (const r of this.rings) {
          if (r.got) {
            r.mesh.scale.multiplyScalar(1 + dt * 5);
            r.mesh.position.y += dt * 4;
            if (r.mesh.scale.x > 2.6) r.mesh.visible = false;
            continue;
          }
          r.mesh.rotation.z = Math.sin(now * 2 + r.spin) * 0.15;
          r.mesh.position.y = r.y + Math.sin(now * 2.4 + r.spin) * 0.18;
          if (!running) continue;
          const dx = app.px - r.x, dz = app.pz - r.z;
          if (dx * dx + dz * dz > 10.5) continue;
          if (Math.abs((app.py + 1.2) - r.y) > 2.3) continue;
          r.got = true; this.got++;
          this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 1.6;
          this._chime(this.combo - 1, 0.11);
          FXPool.spawnBurst(r.x, r.y, r.z, 0xfde047, 22);
          app.boostGauge = Math.min(100, app.boostGauge + 3);
          if (this.combo === 5 || this.combo === 10) FXPool.addFloatingText(app.lang === 'en' ? `✨ ${this.combo} RING COMBO!` : `✨ ${this.combo}연속 링!`, '#fde047');
          if (!this.reached && this.got >= this.goal) {
            this.reached = true;
            FXPool.addFloatingText(app.lang === 'en' ? '🎉 GOAL! Max hearts +1' : '🎉 목표 달성! 최대 하트 +1', '#fb7185');
            [0, 2, 4, 7].forEach((k, i) => setTimeout(() => this._chime(k + 5, 0.13), i * 90));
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
        this.rings.forEach((r) => { if (r.mesh.parent) r.mesh.parent.remove(r.mesh); });
        this.rings = [];
      }
    };

    // ---------------------------------------------------------------------------------------
    // ESCAPE: the monster starts behind and follows the exact path the player drove (a trail of
    // breadcrumbs), so it always stays on the road and every shortcut the player finds counts.
    const BonusEscape = {
      trail: [], pIdx: 0, pFrac: 0, stun: 0, lastDrop: 0,
      subtitle() { return app.lang === 'en' ? 'THE CRYO TITAN IS HUNTING YOU · survive the clock!' : '크라이오 타이탄이 쫓아온다 · 시간 끝까지 도망쳐라!'; },
      introSound() { StageFlow._siren(); },

      setup(runner) {
        const b = runner.boss;
        this.b = b; this.trail = []; this.pIdx = 0; this.pFrac = 0; this.stun = 0; this.hitCd = 0; this.spd = 0;
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        // Trail starts 60 m behind the player along the start straight.
        for (let d = 60; d >= 0; d -= 5) this.trail.push({ x: app.px - fx * d, z: app.pz - fz * d });
        if (b && b.mesh) {
          b.mesh.visible = true;
          b.x = this.trail[0].x; b.z = this.trail[0].z; b.yaw = app.heading;
          b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        }
        BonusRunner.setHud(this._hudHtml(55));
      },
      _hudHtml(gap) {
        const en = app.lang === 'en';
        return `<span class="bh-title">❄️ ${en ? 'ESCAPE!' : '탈출!'}</span><span class="bh-val">${en ? 'Titan' : '타이탄과 거리'} ${Math.max(0, Math.round(gap))}m</span>`;
      },
      go() { SoundStudio.playBossNitroSurge && SoundStudio.playBossNitroSurge(); },

      // Distance along the trail from the monster to the player.
      _gap() {
        let g = 0;
        const tr = this.trail, i = this.pIdx;
        if (i >= tr.length - 1) return 0;
        const a = tr[i], b = tr[i + 1];
        g += Math.hypot(b.x - a.x, b.z - a.z) * (1 - this.pFrac);
        for (let k = i + 1; k < tr.length - 1; k++) g += Math.hypot(tr[k + 1].x - tr[k].x, tr[k + 1].z - tr[k].z);
        const last = tr[tr.length - 1];
        return g + Math.hypot(app.px - last.x, app.pz - last.z);
      },

      update(dt, running) {
        const b = this.b;
        if (!b || !b.mesh) return;
        const now = performance.now() * 0.001;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, now);
        if (!running) return;
        // Breadcrumbs every 4 m of player travel.
        const last = this.trail[this.trail.length - 1];
        if (Math.hypot(app.px - last.x, app.pz - last.z) > 4) this.trail.push({ x: app.px, z: app.pz });
        const gap = this._gap();
        const ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;
        const elapsed = app.stageMaxSec - app.timeLeft;
        const ramp = 1 + Math.min(1, elapsed / app.stageMaxSec) * 0.1;
        let want = ref * (gap > 70 ? 1.06 : (gap > 35 ? 0.94 : 0.87)) * ramp;
        if (elapsed < 1.5) want = 0;  // head start
        if (this.stun > 0) { this.stun -= dt; want *= 0.3; }
        // Accelerates like a heavy truck rather than jumping to speed.
        this.spd = (this.spd || 0) + Math.max(-14 * dt, Math.min(7 * dt, want - (this.spd || 0)));
        const spd = this.spd;
        // Walk the trail.
        let move = spd * dt;
        while (move > 0 && this.pIdx < this.trail.length - 1) {
          const a = this.trail[this.pIdx], c = this.trail[this.pIdx + 1];
          const segL = Math.max(0.01, Math.hypot(c.x - a.x, c.z - a.z));
          const left = segL * (1 - this.pFrac);
          if (move < left) { this.pFrac += move / segL; move = 0; }
          else { move -= left; this.pIdx++; this.pFrac = 0; }
        }
        // Drop crumbs far behind so the array stays small.
        if (this.pIdx > 60) { this.trail.splice(0, this.pIdx - 2); this.pIdx = 2; }
        const a = this.trail[this.pIdx], c = this.trail[Math.min(this.trail.length - 1, this.pIdx + 1)];
        const nx = a.x + (c.x - a.x) * this.pFrac, nz = a.z + (c.z - a.z) * this.pFrac;
        const wantYaw = Math.atan2(c.x - a.x, c.z - a.z);
        let dy = wantYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        b.yaw += Math.max(-3 * dt, Math.min(3 * dt, dy));
        b.x = nx; b.z = nz; b.curSpd = spd;
        b.mesh.position.set(nx, 0.04, nz); b.mesh.rotation.y = b.yaw;
        if (b.mesh.userData.wheels) b.mesh.userData.wheels.forEach((w) => { w.rotation.x += spd * dt * 0.8; });
        if (spd > 10 && Math.random() < 0.06) FXPool.spawnDriftPuff(nx - Math.sin(b.yaw) * 5, 0.2, nz - Math.cos(b.yaw) * 5, 0xd6bfa0);
        // Caught.
        if (this.hitCd > 0) this.hitCd -= dt;
        const d = Math.hypot(app.px - nx, app.pz - nz);
        if (d < (MOUNTS[app.mountId].radius || 1.2) + 3.4 && this.hitCd <= 0 && app.invulnTimer <= 0) {
          this.hitCd = 1.6; this.stun = 1.5;
          BonusRunner.hits++;
          PhysicsArena.losePlayerHearts(1, nx, nz, 0.4);
          app.speed = Math.max(app.speed, ref * 0.85);
          FXPool.spawnShockwave(app.px, 0.3, app.pz, 0xf97316, 9);
          ComicHit.show(app.px, 2.4, app.pz, 'big');
          SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.1, false);
        }
        BonusRunner.setHud(this._hudHtml(gap), gap < 20);
      },

      result(success) {
        const en = app.lang === 'en', hits = BonusRunner.hits;
        const stars = !success ? 0 : (hits === 0 ? 3 : (app.damageTaken < app.maxHearts / 2 ? 2 : 1));
        if (success) SpecialStages.grant('power', 0.2);
        return {
          stars, stamp: success ? (en ? 'ESCAPED!' : '탈출 성공!') : (en ? 'CAUGHT!' : '잡혔다!'),
          value: en ? `Hits taken: ${hits}` : `잡힌 횟수: ${hits}`,
          note: success ? (en ? '💪 POWER UP! Ram damage +20% for the rest of the tour' : '💪 파워 강화! 남은 여정 동안 들이받기 피해 +20%') : (en ? 'No power-up this time' : '이번엔 강화 실패'),
          rules: en ? ['Survive the clock', 'Lose under half your hearts', 'Never get caught'] : ['끝까지 버티기', '하트 절반 넘게 안 잃기', '한 번도 안 잡히기'],
          reward: null
        };
      },
      cleanup() { if (this.b && this.b.mesh) this.b.mesh.visible = false; this.b = null; }
    };

    // ---------------------------------------------------------------------------------------
    // FINAL BOSS: at 66% and 33% health it stops, cracks open and transforms. Each phase is
    // bigger, faster and fires more often; armour shards fly off at every phase and at 85/50/15%.
    const FinalBossDirector = {
      update(dt) {
        const b = world.boss;
        if (!b || b.defeated || !b.spec || !b.spec.isFinal || app.mode !== 'driving') return;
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
          ? `<div class="pb-top">PHASE 2</div><div class="pb-main">${en ? 'GLACIER RAMPAGE' : '빙하 폭주 모드'}</div>`
          : `<div class="pb-top">FINAL FORM</div><div class="pb-main">${en ? 'ABSOLUTE ZERO' : '절대영도 최종 변신'}</div>`;
        el.className = 'pb-' + phase;
        void el.offsetWidth; el.classList.add('pb-show');
        setTimeout(() => el.classList.remove('pb-show'), 2400);
      }
    };

    // ---------------------------------------------------------------------------------------
    // WATER SPLASH: droplets thrown sideways and back while moving through water, a tall burst
    // and a foam ring on entry or landing, and small rings trailing behind.
    const WaterSplashFX = {
      N: 700, pts: null, vel: null, life: null, idx: 0, rings: [], ringT: 0,
      _init() {
        if (this.pts) return;
        const g = new THREE.BufferGeometry();
        this.pos = new Float32Array(this.N * 3).fill(-999);
        this.vel = new Float32Array(this.N * 3);
        this.life = new Float32Array(this.N);
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        const dc = document.createElement('canvas'); dc.width = dc.height = 32;
        const dx = dc.getContext('2d'); const gr = dx.createRadialGradient(16, 16, 0, 16, 16, 15);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(224,242,254,0.85)'); gr.addColorStop(1, 'rgba(186,230,253,0)');
        dx.fillStyle = gr; dx.fillRect(0, 0, 32, 32);
        this.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dc), color: 0xffffff, size: 0.32, transparent: true, opacity: 0.95, depthWrite: false }));
        this.pts.frustumCulled = false;
        scene.add(this.pts);
        this.ringGeo = new THREE.RingGeometry(0.7, 1.0, 32).rotateX(-Math.PI / 2);
      },
      _emit(x, y, z, vx, vy, vz, life) {
        const i = this.idx; this.idx = (this.idx + 1) % this.N;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
        this.life[i] = life;
      },
      _ring(x, z, size, life) {
        const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
        m.position.set(x, 0.08, z); m.scale.setScalar(size);
        scene.add(m);
        this.rings.push({ m, life, max: life, grow: size * 2.4 });
      },
      // Big splash when a mount hits the water (entering at speed or landing from a jump).
      burst(x, z, power) {
        this._init();
        const n = Math.round(40 + power * 70);
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 6 * power;
          this._emit(x, 0.2, z, Math.cos(a) * r, 5 + Math.random() * 9 * power, Math.sin(a) * r, 1.2);
        }
        this._ring(x, z, 1.5 + power * 2, 1.1);
        this._ring(x, z, 0.8 + power, 0.8);
        if (SoundStudio.playSplash) SoundStudio.playSplash();
      },
      // Continuous spray while driving through water.
      drive(dt, inWater, speed, heading) {
        if (!inWater || Math.abs(speed) < 3) return;
        this._init();
        const fx = Math.sin(heading), fz = Math.cos(heading), rx = Math.cos(heading), rz = -Math.sin(heading);
        const s = Math.min(1.6, Math.abs(speed) / 25);
        const n = Math.round(dt * 260 * s);
        for (let k = 0; k < n; k++) {
          const side = k % 2 ? 1 : -1, out = 3 + Math.random() * 5 * s;
          this._emit(app.px + rx * side * 1.1 - fx * 0.8, 0.25, app.pz + rz * side * 1.1 - fz * 0.8,
            rx * side * out - fx * (2 + Math.random() * 3), 2.5 + Math.random() * 4.5 * s, rz * side * out - fz * (2 + Math.random() * 3), 0.9);
        }
        this.ringT -= dt;
        if (this.ringT <= 0) { this.ringT = 0.12; this._ring(app.px - fx * 1.5, app.pz - fz * 1.5, 0.9 + s * 0.6, 0.9); }
      },
      update(dt) {
        if (!this.pts) return;
        for (let i = 0; i < this.N; i++) {
          if (this.life[i] <= 0) continue;
          this.life[i] -= dt;
          const o = i * 3;
          this.vel[o + 1] -= 18 * dt;
          this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
          if (this.pos[o + 1] < 0 || this.life[i] <= 0) { this.life[i] = 0; this.pos[o + 1] = -999; }
        }
        this.pts.geometry.attributes.position.needsUpdate = true;
        for (let k = this.rings.length - 1; k >= 0; k--) {
          const r = this.rings[k];
          r.life -= dt;
          const p = 1 - r.life / r.max;
          r.m.scale.setScalar(r.m.scale.x + r.grow * dt);
          r.m.material.opacity = 0.7 * (1 - p);
          if (r.life <= 0) { scene.remove(r.m); r.m.material.dispose(); this.rings.splice(k, 1); }
        }
      },
      clear() {
        if (this.life) this.life.fill(0);
        this.rings.forEach((r) => scene.remove(r.m)); this.rings = [];
      }
    };
