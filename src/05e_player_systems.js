    // =========================================================================
    // 8E. PLAYER SYSTEMS: damage condition, mount skills, first-run coach,
    //     mobile control layout.
    //     PlayerCondition : lost hearts turn into readable breakdown (smoke,
    //                       steering pull, power sputter) instead of only a number.
    //     MountSkills     : one active skill per mount, fired by pressing the action button
    //                       again at the top of a jump (perfect timing = stronger, shorter cooldown).
    //                       Double-tapping a direction is a side dash (dodge / side ram).
    //     CoachTutorial   : the first city's free ride teaches steer, jump, dash and roll one at a
    //                       time (each step waits for the move), then never again.
    // =========================================================================

    // MountGait: the legs of the animal mounts (hippo, dino). Driving and every scene that moves
    // the mount on its own (the takedown charge and run-through, the highlight replay, the ending
    // ride) step the legs here from the speed the mount really moves at, so the feet keep pace with
    // the ground instead of the body gliding on frozen legs. At a standstill the legs settle back
    // under the body and the animal breathes. dt is the scene's own step (a slow-motion scene
    // passes its slowed step). Returns the body bob and roll to add to the mount.
    const MountGait = {
      animate(mountId, dt, speed, opt = {}) {
        const out = { bob: 0, roll: 0 };
        const m = typeof mountMeshes !== 'undefined' && mountMeshes[mountId], ud = m && m.userData;
        if (!ud || !ud.legs || !ud.legs.length || !(dt > 0)) return out;
        const v = Math.min(60, Math.abs(speed || 0)), move = Math.min(1.35, v / 9.5), water = !!opt.inWater;
        ud.breath = (ud.breath || 0) + dt;
        if (mountId === 'hippo') {
          if (v > 0.4) {
            ud.phase += (4.5 + v * 0.24) * dt;
            const ph = ud.phase;
            if (!water) out.bob = Math.abs(Math.sin(ph)) * 0.08 * move;
            out.roll = Math.sin(ph) * (water ? 0.07 : 0.05) * move;
            ud.legs.forEach((lg, idx) => { lg.rotation.x = Math.sin(ph + (idx % 2) * Math.PI) * (water ? 0.65 : 0.44) * move; });
          } else {
            const k = followK(8, dt);
            ud.legs.forEach((lg) => { lg.rotation.x -= lg.rotation.x * k; });
            if (!water) out.bob = (Math.sin(ud.breath * 2.1) * 0.5 + 0.5) * 0.025;
          }
        } else if (mountId === 'dino') {
          if (v > 0.35) {
            ud.phase += (2.9 + v * 0.18) * dt;
            const ph = ud.phase;
            if (!water) out.bob = Math.abs(Math.sin(ph)) * 0.17 * move;
            ud.legs.forEach((lg, idx) => {
              const sw = Math.sin(ph + idx * Math.PI) * 0.56 * move;
              lg.hip.rotation.x = sw; lg.knee.rotation.x = Math.max(0, -sw * 0.78);
            });
          } else {
            const k = followK(8, dt);
            ud.legs.forEach((lg) => { lg.hip.rotation.x -= lg.hip.rotation.x * k; lg.knee.rotation.x -= lg.knee.rotation.x * k; });
            if (!water) out.bob = (Math.sin(ud.breath * 1.7) * 0.5 + 0.5) * 0.03;
          }
        } else return out;
        // A footfall on every half stride, for the caller's footstep sound.
        const beat = Math.floor(ud.phase / Math.PI) % 2;
        if (beat !== ud.lastBeat) { ud.lastBeat = beat; if (opt.onStep && v > 0.4) opt.onStep(beat === 0); }
        return out;
      },
    };

    // Item box roulette: the four item cards light up in turn, slow down and stop on the
    // won item, which is then named and explained. The effect applies when it stops.
    const ItemRoulette = {
      ORDER: ['boost', 'time', 'heart', 'warp'],
      INFO: {
        boost: { icon: '⚡', ko: '게이지 충전', en: 'Gauge Charge', dKo: '게이지를 채워 줘요. 원하는 순간 대시로 써요', dEn: 'Fills up your gauge. Dash whenever you choose', color: '#38bdf8' },
        time: { icon: '⏳', ko: '시간 보너스', en: 'Time Bonus', dKo: '남은 시간이 늘어나요', dEn: 'More time on the clock', color: '#fde047' },
        heart: { icon: '❤️', ko: '하트 회복', en: 'Heart', dKo: '하트 하나를 되찾아요', dEn: 'Gets a heart back', color: '#fb7185' },
        warp: { icon: '🌟', ko: '하이퍼 워프', en: 'Hyper Warp', dKo: '잠시 무적이 되어 물 위까지 질주해요!', dEn: 'Invincible for a moment, racing even over water!', color: '#e879f9' }
      },
      _timer: null, _pending: null, _hideT: null,

      _el() {
        let el = document.getElementById('itemRoulette');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'itemRoulette';
        el.className = 'hidden';
        el.innerHTML = '<div class="ir-row">' + this.ORDER.map((k) => `<div class="ir-card" data-k="${k}"><span>${this.INFO[k].icon}</span></div>`).join('') +
          '</div><div class="ir-name"></div><div class="ir-desc"></div>';
        document.body.appendChild(el);
        return el;
      },

      _finishPending() {
        if (this._timer) { TourScope.cancel(this._timer); this._timer = null; }
        const f = this._pending; this._pending = null;
        if (f) f();
      },

      // A short spin (under half a second), then the result for one second. The line that says what
      // the item does shows the first time each item is won (and again after a start over).
      spin(kind, apply) {
        this._finishPending();
        if (this._hideT) { TourScope.cancel(this._hideT); this._hideT = null; }
        const el = this._el();
        const en = app.lang === 'en';
        el.classList.remove('hidden', 'ir-done');
        el.querySelector('.ir-name').textContent = '';  // the spinning cards say enough; the result names the item
        el.querySelector('.ir-desc').textContent = '';
        el.style.removeProperty('--ir-color');
        const cards = Array.from(el.querySelectorAll('.ir-card'));
        cards.forEach((c) => c.classList.remove('on', 'win'));
        const delays = [40, 45, 50, 60, 75, 100, 130];
        const target = this.ORDER.indexOf(kind);
        let idx = ((target - (delays.length - 1)) % 4 + 4) % 4;
        let n = 0;
        this._pending = apply;
        const step = () => {
          cards.forEach((c, i) => c.classList.toggle('on', i === idx));
          if (typeof SfxBank !== 'undefined') SfxBank.play('ui_select', { gain: 0.22, rate: 1.0 + n * 0.05 });
          if (n >= delays.length - 1) { this._land(kind, cards[idx]); return; }
          this._timer = TourScope.later(() => { n++; idx = (idx + 1) % 4; step(); }, delays[n], 'run');
        };
        step();
      },

      _land(kind, card) {
        this._timer = null;
        const el = this._el(), info = this.INFO[kind], en = app.lang === 'en';
        const extra = kind === 'time' && typeof DIFF_TIME_BONUS !== 'undefined' ? `+${DIFF_TIME_BONUS.toFixed(1)}${en ? 's' : '초'}` : '';
        const firstTime = !FirstRun._seen('item_' + kind);
        if (firstTime) FirstRun._mark('item_' + kind);
        card.classList.add('win');
        el.classList.add('ir-done');
        el.style.setProperty('--ir-color', info.color);
        el.querySelector('.ir-name').textContent = `${info.icon} ${en ? info.en : info.ko}${extra ? ' ' + extra : ''}`;
        el.querySelector('.ir-desc').textContent = firstTime ? (en ? info.dEn : info.dKo) : '';
        if (typeof SfxBank !== 'undefined') SfxBank.play('ui_confirm', { gain: 0.45 });
        this._finishPending();
        this._hideT = TourScope.later(() => { el.classList.add('hidden'); this._hideT = null; }, firstTime ? 2200 : 1000, 'run');
      },

      reset() {
        if (this._timer) { TourScope.cancel(this._timer); this._timer = null; }
        if (this._hideT) { TourScope.cancel(this._hideT); this._hideT = null; }
        this._pending = null;
        const el = document.getElementById('itemRoulette');
        if (el) el.classList.add('hidden');
      }
    };

    // The one label at the hit point: a comic word (POW / BAM / KAPOW) with the damage under it,
    // projected where the hit landed. A new hit replaces the last label, so rapid rams never stack
    // words and numbers on top of the monster. A label may be a word, a number, or both.
    const ComicHit = {
      WORDS: { hit: ['HIT!', 'HIT!', 'POW!', 'BAM!', 'WHAM!'], big: ['BIG HIT!!', 'SMASH!!', 'KAPOW!!'], crit: ['CRITICAL HIT!!'] },
      _n: 0,
      // opt.text: the word (null for a number alone; omitted picks one for the kind). opt.dmg: damage dealt.
      show(x, y, z, kind, opt) {
        if (typeof camera === 'undefined' || !camera) return;
        const v = new THREE.Vector3(x, y, z).project(camera);
        if (v.z > 1) return;
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        const list = this.WORDS[kind] || this.WORDS.hit;
        const text = opt && 'text' in opt ? opt.text : list[(this._n++ + Math.floor(Math.random() * list.length)) % list.length];
        const dmg = opt && opt.dmg;
        if (!text && !dmg) return;
        const el = document.createElement('div');
        el.className = 'comic-hit comic-' + (text ? kind : 'num');
        if (text) el.textContent = text;
        if (dmg) { const n = document.createElement('span'); n.className = 'comic-dmg'; n.textContent = '-' + dmg + (kind === 'big' || kind === 'crit' ? '!!' : ''); el.appendChild(n); }
        el.style.left = Math.max(70, Math.min(window.innerWidth - 70, sx)) + 'px';
        el.style.top = Math.max(60, Math.min(window.innerHeight - 90, sy)) + 'px';
        el.style.setProperty('--rot', ((Math.random() - 0.5) * (text ? 24 : 10)).toFixed(1) + 'deg');
        TourScope.releaseRunEffect('comicHit');
        document.body.appendChild(el);
        TourScope.runEffect('comicHit', () => el.remove(), kind === 'crit' ? 1300 : 800);
        if (!text) return;
        // Outline shock ring at the impact point (no fill, so nothing gets covered).
        const ring = document.createElement('div');
        ring.className = 'comic-ring';
        ring.style.left = el.style.left; ring.style.top = el.style.top;
        TourScope.releaseRunEffect('comicRing');
        document.body.appendChild(ring);
        TourScope.runEffect('comicRing', () => ring.remove(), 480);
      },
      word(x, y, z, text, kind, dmg) { this.show(x, y, z, kind || 'combo', { text, dmg }); }
    };

    // Ram combo: every clean ram within 3.5 s of the previous one extends the chain, and each
    // link hits harder (+15% per link, up to +60% from the 5th hit on). Taking damage or letting
    // the window run out ends the chain. A HUD bar shows the time left to land the next ram.
    const RamCombo = {
      count: 0, hits: 0, left: 0, WINDOW: 3.8,
      // A ram (a link): extends the chain and raises the multiplier.
      onHit() {
        if (this.left > 0) { this.count++; } else { this.count = 1; this.hits = 0; }
        this.hits++;
        this.left = this.win();
        this._ui();
        if (typeof Trophies !== 'undefined' && !(typeof TrainingRun !== 'undefined' && TrainingRun.active)) Trophies.onCombo(this.count);
        return this.mult() * Parts.comboLateMult(this.count);
      },
      // A grinding tick while pushing into the monster: adds to the hit counter only.
      win() { return this.WINDOW * Parts.comboWindowMult(); },
      addHit() { if (this.left <= 0) { this.count = 1; this.hits = 0; } this.hits++; this.left = Math.max(this.left, this.win() * 0.8); this._ui(); },
      mult() { return 1 + 0.15 * Math.min(4, Math.max(0, this.count - 1)); },
      reset() { this.count = 0; this.hits = 0; this.left = 0; this._shown = 0; this._ui(); },
      update(dt) {
        if (this.left <= 0) return;
        this.left -= dt;
        if (this.left <= 0) { if (this.count >= 3) FXPool.addFloatingText(app.lang === 'en' ? `${this.count} HIT COMBO END` : `${this.count}연속 콤보 종료`, '#94a3b8'); this.reset(); }
        else this._ui();
      },
      _ui() {
        let el = document.getElementById('comboPrompt');
        if (!el) { el = document.createElement('div'); el.id = 'comboPrompt'; el.className = 'hidden'; document.body.appendChild(el); }
        // Only during the chase: never left over on the takedown, replay or result screens.
        // It steps aside while a callout holds the middle of the screen (CenterStage), so the two never overlap.
        if (this.left <= 0 || this.hits < 1 || app.mode !== 'driving' || !/^(chase|trainchase|bonus)$/.test(app.phase || '') || CenterStage.hold > 0) { el.classList.add('hidden'); return; }
        const en = app.lang === 'en';
        // Big number that pops on every new hit, coloured by how long the chain is.
        const tier = this.count >= 6 ? '#e879f9' : (this.count >= 4 ? '#f43f5e' : (this.count >= 3 ? '#fb923c' : '#fde047'));
        el.style.setProperty('--cp', tier);
        if (this.count !== this._shown) {
          if (this.count > (this._shown || 0)) { restartAnim(el, 'cp-pop'); }
          this._shown = this.count;
        }
        el.innerHTML = `<div class="cp-count">${this.count >= 2 ? `<span class="cp-num">${this.count}</span><span class="cp-lbl">HIT COMBO${this.count >= 2 ? ` <b>×${this.mult().toFixed(2)}</b>` : ''}</span>` : (en ? 'Keep pushing or ram again!' : '계속 밀거나 다시 들이받으면 콤보!')}</div>` +
          `<div class="cp-bar"><i style="width:${Math.min(100, this.left / this.win() * 100).toFixed(0)}%"></i></div>`;
        el.classList.remove('hidden');
      }
    };

    // Water: a "bee-yoo" siren and a flashing banner when deep water is right ahead or the
    // player is wading deeper. Super dash / hyper warp skim over water instead of sinking.
    const WaterAlert = {
      t: 0, probeT: 0, aheadDeep: false, sirenT: 0, shown: false,
      hovering() { return app.superDashTimer > 0 || app.hyperWarpTimer > 0; },
      reset() { this.t = this.probeT = this.sirenT = 0; this.aheadDeep = false; this._show(false); },
      update(env, dt) {
        if (app.mode !== 'driving' || app.mountId === 'hippo' || !env) { this._show(false); return; }
        this.probeT -= dt;
        if (this.probeT <= 0) {
          this.probeT = 0.2;
          const look = Math.max(10, Math.min(26, Math.abs(app.speed) * 0.9));
          const ax = app.px + Math.sin(app.heading) * look, az = app.pz + Math.cos(app.heading) * look;
          const ahead = queryEnvironmentAt(ax, az);
          this.aheadDeep = !ahead.onBridge && ahead.waterDepth >= 1.6;
        }
        const wading = !env.onBridge && env.waterDepth >= 0.9;
        const danger = (this.aheadDeep || wading) && Math.abs(app.speed) > 2 && !this.hovering();
        this._show(danger);
        if (danger) {
          this.sirenT -= dt;
          if (this.sirenT <= 0) { this.sirenT = 1.05; this._siren(); }
        } else {
          this.sirenT = 0;
        }
        if (this.hovering() && !env.onBridge && env.waterDepth > 0.08 && Math.random() < 0.7) {
          FXPool.spawnDriftPuff(app.px - Math.sin(app.heading) * 1.4, 0.25, app.pz - Math.cos(app.heading) * 1.4, 0xe0f2fe);
        }
      },
      _show(on) {
        if (on === this.shown) return;
        this.shown = on;
        let el = document.getElementById('waterAlert');
        if (!el) {
          el = document.createElement('div'); el.id = 'waterAlert'; el.className = 'hidden';
          document.body.appendChild(el);
        }
        if (on) el.textContent = app.lang === 'en' ? '🌊 DEEP WATER! Steer away' : '🌊 깊은 물! 피해요';
        el.classList.toggle('hidden', !on);
      },
      // Two quick high-low "bee-yoo" sweeps.
      _siren() {
        const ss = SoundStudio;
        if (!ss.ready || ss.muted || !ss.sfxOn || !ss.ctx) return;
        const ctx = ss.ctx, t = ctx.currentTime;
        const o = ctx.createOscillator(); o.type = 'square';
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
        const g = ctx.createGain();
        for (let i = 0; i < 2; i++) {
          const t0 = t + i * 0.46;
          o.frequency.setValueAtTime(1180, t0);
          o.frequency.exponentialRampToValueAtTime(700, t0 + 0.4);
        }
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 0.03);
        g.gain.setValueAtTime(0.05, t + 0.86);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.95);
        o.connect(f).connect(g).connect(ss.sfxGain);
        o.start(t); o.stop(t + 0.97);
      }
    };

    const MOUNT_SKILLS = {
      car: {
        icon: '🔥', cd: 12, ko: '니트로 견인', en: 'Nitro Tow',
        descKo: '앞쪽 몬스터를 붙잡아 끌어당겨요. 그때 들이받으면 더 아파요', descEn: 'Hooks the monster ahead and holds it back. Ram it while it is hooked',
        passiveKo: '가장 빠르고, 드리프트로 게이지가 잘 차요', passiveEn: 'The fastest ride; drifting fills the gauge',
        weakKo: '풀밭에 들어가면 크게 느려져요', weakEn: 'Slows right down on the grass',
        statKo: '속도 ★★★★★  체력 ★★★  회피 ★★★', statEn: 'Speed ★★★★★  Armor ★★★  Agility ★★★'
      },
      bike: {
        icon: '👻', cd: 13, ko: '고스트 위브', en: 'Ghost Weave',
        descKo: '잠시 차량과 지뢰를 그대로 통과해요', descEn: 'Phase straight through traffic and mines for a moment',
        passiveKo: '공중 2단 점프, 좁은 골목 지름길 통과', passiveEn: 'Air double-jump, fits through alley shortcuts',
        weakKo: '하트가 적어서 몇 번만 맞아도 쓰러져요', weakEn: 'Few hearts: a few hits and it is down',
        statKo: '속도 ★★★  체력 ★  회피 ★★★★★', statEn: 'Speed ★★★  Armor ★  Agility ★★★★★'
      },
      hippo: {
        icon: '🛡️', cd: 15, ko: '불도저 돌진', en: 'Bulldozer',
        descKo: '무엇에도 멈추지 않고 돌진해 몬스터를 벽으로 밀어붙여요', descEn: 'An unstoppable charge that shoves the monster into walls',
        passiveKo: '가장 튼튼하고, 물에서 가장 빨라요', passiveEn: 'The toughest ride, and the fastest in water',
        weakKo: '무거워서 출발이 느리고 크게 돌아요', weakEn: 'So heavy that it starts slowly and turns wide',
        statKo: '속도 ★★  체력 ★★★★★  회피 ★★', statEn: 'Speed ★★  Armor ★★★★★  Agility ★★'
      },
      dino: {
        icon: '🦖', cd: 16, ko: '공룡 포효', en: 'Dino Roar',
        descKo: '포효로 앞 차량을 날려 버리고 근처 몬스터를 기절시켜요', descEn: 'A roar that blasts traffic aside and stuns a nearby monster',
        passiveKo: '가장 높이 뛰고, 풀밭에서도 느려지지 않아요', passiveEn: 'Jumps highest and keeps its pace on the grass',
        weakKo: '금방 숨이 차서 게이지가 천천히 차요', weakEn: 'Soon out of breath: its gauge fills slowly',
        statKo: '속도 ★★★  체력 ★★★★  회피 ★★★', statEn: 'Speed ★★★  Armor ★★★★  Agility ★★★'
      }
    };

    const MountSkills = {
      cdLeft: 0,
      ramTimer: 0,
      ghostTimer: 0,
      bulldozeTimer: 0,
      _ghostMats: null,

      def() { return MOUNT_SKILLS[app.mountId] || MOUNT_SKILLS.car; },

      reset() {
        RamCombo.reset();
        this.cdLeft = 0; this.ramTimer = 0; this.counterT = 0; this.bulldozeTimer = 0; this.dodgeT = 0; this.dodgeDir = 0; this.dodgeAngle = 0;
        this._dodgePerfect = false; this.perfectT = 0; this.runUp = 0; this._ramRefund = false;
        this._setGhost(false); this.ghostTimer = 0;
        this.syncButton();
      },

      damageMult() {
        let m = this.ramTimer > 0 ? 1.5 : 1;
        // Counter: the first ram within 3 s of rolling through an attack. The same rule as the
        // final battle's opening hits, met in the cities first (the final keeps its own).
        if (this.counterT > 0 && !(app.activeCity && app.activeCity.isFinal)) {
          this.counterT = 0; m *= 1.5;
          FXPool.addFloatingText(app.lang === 'en' ? '💥 COUNTER!' : '💥 반격!', '#fde047');
          if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.35, rate: 1.6 });
          app.telemetry.counters = (app.telemetry.counters || 0) + 1;
        }
        return m;
      },

      _apexCue() {
        const st = this.apexState();
        if (st === this._lastApex) return;
        this._lastApex = st;
        ['mJumpBtn', 'hudSkillBtn', 'mSkillBtn'].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.classList.toggle('apex-window', st === 1);
          el.classList.toggle('apex-perfect', st === 2);
        });
      },
      ghosting() { return this.ghostTimer > 0; },
      // Car core II: a monster hit during Nitro Tow refunds a third of the gauge (once per use).
      onBossRam() {
        if (app.mountId === 'car' && this.ramTimer > 0 && !this._ramRefund && Parts.core('car') >= 2) {
          this._ramRefund = true;
          app.boostGauge = Math.min(100, (app.boostGauge || 0) + 34);
          FXPool.addFloatingText(app.lang === 'en' ? '🔥 NITRO REFUND!' : '🔥 니트로 재충전!', '#fb923c');
        }
      },
      // How fast this ride's gauge fills by itself and from the chase (pickups and pads give their full share).
      gaugeMult() { return (MOUNTS[app.mountId] && MOUNTS[app.mountId].gaugeMult) || 1; },
      // ---- One gauge for everything: chase actions fill it, dodges and dashes spend it ----
      gain(n, x, z) {
        if (app.mode !== 'driving' || n <= 0) return;
        if (app.superDashTimer > 0) return;  // the super dash drains it
        const before = app.boostGauge || 0;
        app.boostGauge = Math.min(100, before + n * this.gaugeMult());
        const el = document.getElementById('mJumpBtn');
        // A pulse for a real gain; the slow trickle near the monster pulses at most twice a second.
        const now = performance.now();
        if (el && (n >= 1 || now - (this._pulseAt || 0) > 500)) { this._pulseAt = now; restartAnim(el, 'gauge-gain'); }
        if (before < 99.5 && app.boostGauge >= 99.5) this._readyCue();
      },
      _readyCue() {
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.3, rate: 2.0 });
        ['mJumpBtn', 'hudSkillBtn'].forEach((id) => { const el = document.getElementById(id); if (el) { restartAnim(el, 'skill-fired'); } });
      },
      bulldozing() { return this.bulldozeTimer > 0; },

      activate(perfect) {
        if (app.mode !== 'driving' || app.paused) return;
        if (app.phase === 'countdown' || app.phase === 'warning') return;
        const d = this.def();
        this._ramRefund = false;
        if (perfect) {
          this.perfectT = 3.0;
          FXPool.addFloatingText(app.lang === 'en' ? '⭐ PERFECT SKILL!' : '⭐ 퍼펙트 기술!', '#fde047');
          FeelFX.flash = Math.max(FeelFX.flash, 0.25); FeelFX.flashColor.setHex(0xfde047);
          if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.35, rate: 1.8 });
        }
        const name = app.lang === 'en' ? d.en : d.ko;
        FXPool.addFloatingText(`${d.icon} ${name}!`, '#fde047');
        SoundStudio.playUiConfirmSweep();
        HQVoice.say('skill', { prio: 0, cd: 9000 });
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        const m = MOUNTS[app.mountId];
        switch (app.mountId) {
          case 'car': {
            // Nitro Tow: hooks a monster in front and drags its speed down.
            this.ramTimer = Parts.core('car') >= 1 ? 3.5 : 2.5;
            const b = world.boss;
            if (b && !b.defeated) {
              const dx = b.x - app.px, dz = b.z - app.pz, d2 = Math.hypot(dx, dz) || 1;
              if (d2 < 60 && (dx * fx + dz * fz) / d2 > 0.3) {
                b.towT = this.ramTimer;
                FXPool.addFloatingText(app.lang === 'en' ? '🔗 HOOKED!' : '🔗 붙잡았다!', '#fb923c');
              }
            }
            SfxBank.play('lowboom_1', { gain: 0.4, rate: 1.3 });
            break;
          }
          case 'bike':
            this.ghostTimer = Parts.core('bike') >= 1 ? 4.5 : 3.0;
            this.weaveId = (this.weaveId || 0) + 1;
            this._setGhost(true);
            SfxBank.play('forcefield_0', { gain: 0.45, rate: 1.5 });
            break;
          case 'hippo':
            this.bulldozeTimer = Parts.core('hippo') >= 1 ? 4.0 : 3.0;
            app.invulnTimer = Math.max(app.invulnTimer, this.bulldozeTimer);
            app.boostTimer = Math.max(app.boostTimer, 1.2);
            FeelFX.boostStart(false);
            SfxBank.play('lowboom_0', { gain: 0.5, rate: 0.8 });
            break;
          case 'dino': {
            PhysicsArena.triggerDinoUltrasonicRoar();
            const b = world.boss;
            if (b && !b.defeated && Math.hypot(b.x - app.px, b.z - app.pz) < (Parts.core('dino') >= 2 ? 45 : 32)) {
              b.stunTimer = Math.max(b.stunTimer, Parts.core('dino') >= 1 ? 2.2 : 1.5);
              if (b.life) { b.life.stallT = Math.max(b.life.stallT, 1.0); b.life.anger = 1; }
              FXPool.addFloatingText(app.lang === 'en' ? '😵 MONSTER STUNNED!' : '😵 몬스터 기절!', '#bef264');
            }
            FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.6);
            break;
          }
        }
        CoachTutorial.notify('skill');
        ['hudSkillBtn', 'mSkillBtn'].forEach((id) => { const el = document.getElementById(id); if (el) { restartAnim(el, 'skill-fired'); } });
        this.syncButton();
      },

      // Inputs (one action button + arrows):
      //  - Tap = jump, tap twice and hold = dash; dashing on a FULL gauge also fires the mount skill.
      //  - Double-tap a steering direction (within 260 ms) = dodge roll that way. It costs 10% of the
      //    gauge and makes you immune to monster attacks for 0.4 s. Rolling just before a hit lands is a
      //    PERFECT dodge: brief slow motion, a gold flash, 25% back and a 1 s opening on the monster.
      // Press times come from the input events themselves, so frame rate never widens the window.
      _lastSide: null, _lastSideAt: -1e9, perfectT: 0, dodgeT: 0, dodgeDir: 0, dodgeAngle: 0, _dodgePerfect: false,
      noteSteerPress(side) {
        if (typeof CoachTutorial !== 'undefined' && CoachTutorial.noteSteer) CoachTutorial.noteSteer(side);
        const now = performance.now();
        const win = this._learning() ? 450 : 260;  // roomier while learning
        if (this._lastSide === side && now - this._lastSideAt <= win) {
          this._lastSideAt = -1e9;
          this.dodge(side === 'left' ? 1 : -1);
          return;
        }
        this._lastSide = side; this._lastSideAt = now;
      },

      // The training ground or the first free ride's lesson: a roomier double tap, and a roll from standstill.
      _learning() { return (typeof TrainingRun !== 'undefined' && TrainingRun.active) || (typeof CoachTutorial !== 'undefined' && CoachTutorial.active); },
      dodging() { return this.dodgeT > 0; },
      // Car: a full barrel roll; animals: a sideways lean while they hop.
      dodgeRoll() {
        if (this.dodgeT <= 0) return 0;
        if (app.mountId === 'car' || app.mountId === 'bike') return this.dodgeAngle;
        return Math.sin((1 - this.dodgeT / 0.4) * Math.PI) * 0.6 * this.dodgeDir;
      },

      dodge(dir) {
        if (app.mode !== 'driving' || app.paused || app.phase === 'countdown' || app.phase === 'warning') return;
        if (this.dodgeT > 0) return;
        const learning = this._learning();
        if ((app.boostGauge || 0) < 10 || (Math.abs(app.speed) < 4 && !learning)) { SoundStudio.playBoostEmptyClick(); return; }
        app.boostGauge = Math.max(0, app.boostGauge - 10);
        this.dodgeT = 0.4; this.dodgeDir = dir; this.dodgeAngle = 0; this._dodgePerfect = false;
        const h = app.heading, lx = Math.cos(h), lz = -Math.sin(h);
        PhysicsArena.impVx += lx * dir * 16; PhysicsArena.impVz += lz * dir * 16;
        if (PhysicsArena.grounded && app.mountId !== 'car') { PhysicsArena.vy = Math.max(PhysicsArena.vy, 4.5); PhysicsArena.grounded = false; }
        for (let i = 0; i < 4; i++) FXPool.spawnDriftPuff(app.px - lx * dir * i * 0.8, 0.5, app.pz - lz * dir * i * 0.8, 0xbae6fd);
        SoundStudio.playSlipstreamWhoosh();
        CoachTutorial.notify('dodge', dir > 0 ? 'left' : 'right');
      },

      // A monster attack passed through the roll.
      onDodged(src) {
        if (this._dodgePerfect) return;
        if (this.dodgeT < 0.05) return;
        this._dodgePerfect = true;
        app.reflexSlowTimer = Math.max(app.reflexSlowTimer || 0, 0.25);
        FeelFX.flash = Math.max(FeelFX.flash, 0.22); FeelFX.flashColor.setHex(0xfde047);
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.4, rate: 2.2 });
        FXPool.spawnShockwave(app.px, Math.max(0.3, app.py), app.pz, 0xfde047, 5);
        this.gain(25);
        const b = world.boss;
        if (b && !b.defeated) { b.stunTimer = Math.max(b.stunTimer || 0, 1.0); if (b.life) b.life.stallT = Math.max(b.life.stallT || 0, 1.0); }
        app.telemetry.perfectDodges = (app.telemetry.perfectDodges || 0) + 1;
        this.counterT = 3.0;
        if (!(app.activeCity && app.activeCity.isFinal)) FXPool.addFloatingText(app.lang === 'en' ? '✨ DODGED! Ram it now' : '✨ 피했어요! 지금 들이받아요', '#fde047');
      },

      chordHeld() { return (app.touch.left && app.touch.right) || (app.keys.left && app.keys.right); },

      // Action button with both arrows held. On cooldown it falls through to a normal jump.
      tryChordSkill() { return false; },

      // UI cue while airborne: 0 = not at apex, 1 = in the skill window, 2 = perfect.
      apexState() {
        if (app.mode !== 'driving' || (app.boostGauge || 0) < 99.5 || PhysicsArena.grounded || app.py < 0.6) return 0;
        const v = Math.abs(PhysicsArena.vy);
        return v <= 1.6 ? 2 : (v <= 3.8 ? 1 : 0);
      },

      update(dt) {
        RamCombo.update(dt);
        if (this.dodgeT > 0) {
          this.dodgeT = Math.max(0, this.dodgeT - dt);
          this.dodgeAngle = (1 - this.dodgeT / 0.4) * Math.PI * 2 * this.dodgeDir;
          if (this.dodgeT <= 0) this.dodgeAngle = 0;
        }
        if (typeof FirstRun !== 'undefined') FirstRun.hints();
        if (typeof CityEvents !== 'undefined') {
          CityEvents.update(dt);
          if (PhysicsArena.halted()) return;
        }
        // Run-up: metres driven fast in a near-straight line (feeds the impact damage).
        {
          let dhd = app.heading - (this._lastH == null ? app.heading : this._lastH);
          while (dhd > Math.PI) dhd -= Math.PI * 2; while (dhd < -Math.PI) dhd += Math.PI * 2;
          this._lastH = app.heading;
          const v = Math.abs(app.speed);
          if (app.mode === 'driving' && v > 15 && Math.abs(dhd) / Math.max(dt, 1e-3) < 0.35) this.runUp = Math.min(120, (this.runUp || 0) + v * dt);
          else this.runUp = (this.runUp || 0) * Math.exp(-4 * dt);
        }
        // Tailing the monster closely charges the gauge.
        const tb = world.boss;
        if (app.mode === 'driving' && app.phase === 'chase' && tb && !tb.defeated && Math.abs(app.speed) > 10 &&
            Math.hypot(tb.x - app.px, tb.z - app.pz) < 15) this.gain(4 * dt);
        if (this.perfectT > 0) this.perfectT = Math.max(0, this.perfectT - dt);
        if (this.counterT > 0) this.counterT = Math.max(0, this.counterT - dt);
        this._apexCue();
        if (this.ramTimer > 0) this.ramTimer -= dt;
        if (this.bulldozeTimer > 0) {
          this.bulldozeTimer -= dt;
          if (Math.random() < 0.6) FXPool.spawnDriftPuff(app.px, 0.4, app.pz, 0xa855f7);
        }
        if (this.ghostTimer > 0) {
          this.ghostTimer -= dt;
          if (this.ghostTimer <= 0) this._setGhost(false);
        }
        this._btnClock = (this._btnClock || 0) - dt;
        if (this._btnClock <= 0) { this._btnClock = 0.1; this.syncButton(); }
      },

      _setGhost(on) {
        if (!on) {
          if (this._ghostMats) {
            this._ghostMats.forEach((r) => { r.m.transparent = r.t; r.m.opacity = r.op; });
            this._ghostMats = null;
          }
          return;
        }
        if (this._ghostMats) return;
        const root = (typeof mountMeshes !== 'undefined') ? mountMeshes[app.mountId] : null;
        if (!root) return;
        const seen = new Set();
        this._ghostMats = [];
        root.traverse((o) => {
          if (!o.isMesh || !o.material || Array.isArray(o.material) || seen.has(o.material)) return;
          seen.add(o.material);
          this._ghostMats.push({ m: o.material, t: o.material.transparent, op: o.material.opacity });
          o.material.transparent = true; o.material.opacity = 0.42;
        });
      },

      syncButton() {
        const d = this.def();
        const g = Math.max(0, Math.min(100, app.boostGauge || 0)), ready = g >= 99.5;
        const pct = g;
        ['hudSkillBtn', 'mSkillBtn'].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          const icon = el.querySelector('[data-skill-icon]');
          if (icon) icon.textContent = d.icon;
          el.style.setProperty('--cd', `${pct.toFixed(1)}%`);
          el.classList.toggle('skill-ready', ready);
          const lab = el.querySelector('[data-skill-cd]');
          if (lab) lab.textContent = ready ? (app.lang === 'en' ? d.en : d.ko) : `${Math.floor(g)}%`;
        });
      }
    };

    const PlayerCondition = {
      tier: 0, sputterT: 0, sputterCd: 4, smokeClock: 0, pullDir: 1, _lastTier: 0,

      reset() { this.tier = 0; this.sputterT = 0; this.sputterCd = 4; this._lastTier = 0; this.pullDir = Math.random() < 0.5 ? -1 : 1; this._badge(); },

      isAnimal() { return app.mountId === 'hippo' || app.mountId === 'dino'; },

      update(dt) {
        const lost = 1 - app.hearts / Math.max(1, app.maxHearts);
        this.tier = lost >= 0.74 ? 3 : (lost >= 0.49 ? 2 : (lost >= 0.24 ? 1 : 0));
        if (this.tier !== this._lastTier) {
          if (this.tier > this._lastTier && this.tier >= 2) {
            const animal = this.isAnimal();
            FXPool.addFloatingText(this.tier === 3
              ? (app.lang === 'en' ? (animal ? '🥵 EXHAUSTED! FIND A ❤️' : '🔥 ENGINE FAILING! FIND A ❤️') : (animal ? '🥵 탈진 직전! ❤️ 아이템을 찾아!' : '🔥 엔진 고장 직전! ❤️ 아이템을 찾아!'))
              : (app.lang === 'en' ? (animal ? '🩹 LIMPING' : '⚠️ CHASSIS DAMAGED') : (animal ? '🩹 다리 부상' : '⚠️ 차체 손상')), '#fb923c');
          }
          this._lastTier = this.tier;
          this._badge();
        }
        if (app.mode !== 'driving') return;
        // Smoke / sweat cues
        this.smokeClock -= dt;
        if (this.tier >= 1 && this.smokeClock <= 0 && Math.abs(app.speed) > 2) {
          this.smokeClock = this.tier === 3 ? 0.05 : (this.tier === 2 ? 0.1 : 0.2);
          const bx = app.px - Math.sin(app.heading) * 1.2, bz = app.pz - Math.cos(app.heading) * 1.2;
          const hex = this.isAnimal() ? 0xe2e8f0 : (this.tier === 3 ? 0x1f2937 : 0x9ca3af);
          FXPool.spawnDamageSmoke(bx, app.py + 1.2, bz, hex);
          if (this.tier === 3 && !this.isAnimal() && Math.random() < 0.3) SparkFX.burst(bx, app.py + 0.9, bz, 0xf97316, 3, 4, { up: 1.5, hot: 3.5 });
        }
        if (this.tier >= 3) {
          if (this.sputterT > 0) this.sputterT -= dt;
          else {
            this.sputterCd -= dt;
            if (this.sputterCd <= 0) {
              this.sputterCd = 3.2 + Math.random() * 2.5;
              this.sputterT = 0.38;
              SfxBank.play(SfxBank.pick('metal_med', 3), { gain: 0.25, rate: 0.7 });
              if (!this.isAnimal()) SparkFX.burst(app.px, app.py + 0.8, app.pz, 0xfbbf24, 8, 5, { up: 1.2 });
            }
          }
        } else this.sputterT = 0;
      },

      throttleCut() { return this.sputterT > 0; },
      speedMult() { return this.tier >= 2 ? (this.tier === 3 ? 0.9 : 0.95) : 1; },
      steerPull() { return this.tier >= 2 ? this.pullDir * (this.tier === 3 ? 0.14 : 0.08) : 0; },

      _badge() {
        const el = document.getElementById('hudConditionBadge');
        if (!el) return;
        const animal = this.isAnimal();
        const t = this.tier;
        if (t === 0) { el.classList.add('hidden'); return; }
        el.classList.remove('hidden');
        const ko = ['', animal ? '😮‍💨 지침' : '💨 연기', animal ? '🩹 부상' : '⚠️ 손상', animal ? '🥵 탈진' : '🔥 고장'];
        const en = ['', animal ? '😮‍💨 Tired' : '💨 Smoking', animal ? '🩹 Hurt' : '⚠️ Damaged', animal ? '🥵 Exhausted' : '🔥 Failing'];
        el.textContent = (app.lang === 'en' ? en : ko)[t];
        el.className = `text-[9px] font-black px-1.5 py-0.5 rounded border ${t === 3 ? 'bg-red-600/80 border-red-300 text-white animate-pulse' : (t === 2 ? 'bg-orange-500/70 border-orange-200 text-white' : 'bg-black/45 border-slate-300/50 text-slate-100')}`;
      }
    };

    // -------------------------------------------------------------------------
    // First-run coach: the first city's free ride (no monster, no damage, clock held) is longer and
    // suggests the moves one at a time in a light bubble: steer, jump, dash, roll left, roll right. Each suggestion
    // moves on when the move is done, or by itself after a few seconds, so the ride keeps flowing;
    // the monster does not come before the last one (StageFlow asks holdsCruise). What to do with the
    // monster is told when it appears (ChaseBrief). Once finished or skipped the lesson does not come
    // back unless the player starts over (FirstGuide.again); the controls card in the pause menu
    // (ControlsHelp) and the lobby training are there for a refresher.
    // -------------------------------------------------------------------------
    const CoachTutorial = {
      KEY: 'globerun_coach_v1',
      // The roll is taught one side at a time, as steering is in the training ground.
      STEPS: ['steer', 'jump', 'dash', 'dodgeL', 'dodgeR', 'ready'],
      // How long a suggestion stays before moving on by itself (s). The last one is a closing line.
      WAIT: { steer: 8, jump: 9, dash: 10, dodgeL: 9, dodgeR: 9, ready: 3.5 },
      active: false, step: -1, t: 0, scale: 1,
      // State of the current step only; a fresh object for every step (see _enter).
      lesson: null,

      isTouch() { return (navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent); },

      shouldRun() {
        try { if (new URLSearchParams(location.search).get('coach') === '1') return true; } catch (e) {}
        try { return localStorage.getItem(this.KEY) !== '1'; } catch (e) { return false; }
      },

      // Called when a city's free ride starts. Only a regular monster city teaches.
      begin() {
        const c = app.activeCity;
        const teach = !!(c && !c.isTutorial && !c.isBonus && !c.isFinal && !app.cityDrive) && this.shouldRun();
        this.active = teach;
        this.step = -1; this.t = 0; this.scale = 1; this.lesson = null;
        if (teach) this._enter(0);
        else this._render();
      },

      finish() {
        this.active = false; this.step = -1; this.scale = 1; this.lesson = null;
        try { localStorage.setItem(this.KEY, '1'); } catch (e) {}
        this._render();
      },

      skip() { SoundStudio.playUiTick(); this.finish(); },

      // Run boundary (retry, flight, globe): the lesson stops without being marked as learned,
      // so the next free ride teaches it from the start.
      reset() {
        this.active = false; this.step = -1; this.scale = 1; this.lesson = null;
        this._render();
      },

      // The free ride waits for the lesson.
      holdsCruise() { return this.active; },
      progress() { return this.active ? Math.max(0, this.step) / this.STEPS.length : 1; },

      timeScale() { return this.active ? this.scale : 1; },

      name() { return this.STEPS[this.step]; },

      // side: 'left' or 'right' for a roll.
      notify(evt, side) {
        TrainingRun.notify(evt, side);
        if (!this.active || !this.lesson || this.lesson.ok) return;
        if (this.matches(evt, side)) this._ok();
      },
      // Does this move complete the current step? A roll counts only on the step's own side.
      matches(evt, side) {
        const n = this.name();
        return evt === n || (evt === 'dodge' && n === (side === 'left' ? 'dodgeL' : 'dodgeR'));
      },

      // A steer press, however short (a quick tap can start and end between two frames).
      noteSteer(side) {
        if (!this.active || this.name() !== 'steer') return;
        const L = this.lesson || (this.lesson = this._newLesson());
        if (side === 'left') L.seenL = true; else L.seenR = true;
      },

      _newLesson() { return { ok: false, praised: false, okT: 0, seenL: false, seenR: false }; },

      _enter(i) {
        this.step = i; this.t = 0; this.scale = 1;
        this.lesson = this._newLesson();
        if (i >= this.STEPS.length) { this.finish(); return; }
        const n = this.name();
        // The dash and the roll spend the gauge; give enough for a few tries.
        if (n === 'dash') app.boostGauge = Math.max(app.boostGauge || 0, 60);
        if (n === 'dodgeL' || n === 'dodgeR') app.boostGauge = Math.max(app.boostGauge || 0, 45);
        const voice = { dash: 'hint_dash', dodgeL: 'tut_dodge' }[n];
        if (voice && i > 0) TourScope.later(() => { if (this.active && this.name() === n) HQVoice.say(voice, { prio: 1, cd: 0, maxDelay: 2500 }); }, 700, 'run');
        this._render();
      },

      // The move was done: praise, a short beat, then the next step.
      _ok() {
        const L = this.lesson;
        L.ok = true; L.praised = true; L.okT = 0; this.scale = 1;
        SoundStudio.playUiConfirmSweep();
        if (this.name() !== 'ready') {
          HQVoice.say('tut_nice', { prio: 1, cd: 0, maxDelay: 1500 });
          FXPool.addFloatingText(app.lang === 'en' ? '👍 NICE!' : '👍 잘했어요!', '#86efac');
        }
        this._render();
      },

      text() {
        const touch = this.isTouch(), en = app.lang === 'en';
        const gas = !app.autoGas;
        switch (this.name()) {
          case 'steer': {
            if (touch) return { badge: gas ? '▲ ◀ ▶' : '◀ ▶', msg: gas
              ? (en ? 'Hold ▲ to go. Press ◀ and ▶ once each to steer.' : '▲ 버튼을 누르고 있으면 달려요. ◀ ▶ 버튼을 한 번씩 눌러 방향을 바꿔 보세요.')
              : (en ? 'Your ride goes by itself. Press ◀ and ▶ once each to steer.' : '가속은 자동이에요. ◀ ▶ 버튼을 한 번씩 눌러 방향을 바꿔 보세요.') };
            return { badge: gas ? '↑ ← →' : '← →', msg: gas
              ? (en ? 'Hold ↑ to go. Press ← and → once each to steer.' : '↑ 키를 누르고 있으면 달려요. ← → 키를 한 번씩 눌러 방향을 바꿔 보세요.')
              : (en ? 'Your ride goes by itself. Press ← and → once each to steer.' : '가속은 자동이에요. ← → 키를 한 번씩 눌러 방향을 바꿔 보세요.') };
          }
          case 'jump': return { badge: touch ? '🔴' : 'SPACE', msg: touch
            ? (en ? 'Tap the big red button once to JUMP.' : '오른쪽 아래 빨간 버튼을 한 번 톡! 점프해요.')
            : (en ? 'Tap SPACE once to JUMP.' : 'SPACE 키를 한 번 톡! 점프해요.') };
          // The dash needs gauge: the ring around the red button is blue when it is ready, orange when
          // not yet (the ring itself is the rule; no numbers).
          case 'dash': return { badge: touch ? '🔴🔴' : 'SPACE ×2', msg: touch
            ? (en ? 'When the ring around the red button is BLUE, tap it twice fast to DASH. Orange means: keep driving, it fills up.' : '빨간 버튼 둘레가 파란색이면 대시할 수 있어요. 빠르게 두 번 톡톡! 주황색이면 달리는 동안 다시 차요.')
            : (en ? 'When the ring around the red button is BLUE, tap SPACE twice fast to DASH. Orange means: keep driving, it fills up.' : '빨간 버튼 둘레가 파란색이면 대시할 수 있어요. SPACE 키를 빠르게 두 번! 주황색이면 달리는 동안 다시 차요.') };
          case 'dodgeL': return { badge: touch ? '◀◀' : '←←', msg: touch
            ? (en ? 'Tap ◀ twice, fast, to ROLL left. Rolls dodge monster attacks.' : '◀ 버튼을 빠르게 두 번 톡톡! 왼쪽으로 굴러요. 몬스터 공격을 피할 때 써요.')
            : (en ? 'Tap ← twice, fast, to ROLL left. Rolls dodge monster attacks.' : '← 키를 빠르게 두 번! 왼쪽으로 굴러요. 몬스터 공격을 피할 때 써요.') };
          case 'dodgeR': return { badge: touch ? '▶▶' : '→→', msg: touch
            ? (en ? 'Now tap ▶ twice, fast, to ROLL right.' : '이번엔 ▶ 버튼을 빠르게 두 번 톡톡! 오른쪽으로 굴러요.')
            : (en ? 'Now tap → twice, fast, to ROLL right.' : '이번엔 → 키를 빠르게 두 번! 오른쪽으로 굴러요.') };
          case 'ready': return { badge: '👍', msg: en
            ? 'Nice! Keep riding for a bit. A monster is about to show up.'
            : '좋아요! 조금 더 달려 보세요. 곧 몬스터가 나타나요.' };
          default: return null;
        }
      },

      update(rawDt) {
        if (!this.active) return;
        if (app.mode !== 'driving' || app.paused) { this.scale = 1; return; }
        const n = this.name();
        const L = this.lesson || (this.lesson = this._newLesson());
        this.t += rawDt;
        if (L.ok) {
          L.okT += rawDt;
          if (L.okT > 1.1) this._enter(this.step + 1);
          return;
        }
        if (n === 'steer') {
          if (app.keys.left || app.touch.left) L.seenL = true;
          if (app.keys.right || app.touch.right) L.seenR = true;
          if (L.seenL && L.seenR && this.t > 1.2) this._ok();
        } else if (n === 'dash') {
          this.scale = this.t > 1.0 ? 0.45 : 1;
          if (app.boostGauge < 30 && app.boostTimer <= 0 && app.superDashTimer <= 0) app.boostGauge = 60;  // missed: try again
        } else if (n === 'dodgeL' || n === 'dodgeR') {
          this.scale = this.t > 1.0 ? 0.5 : 1;
          if (app.boostGauge < 10) app.boostGauge = 45;
        } else if (n === 'ready') {
          this.scale = 1;
        }
        if (this.lesson === L && !L.ok && this.t > this.WAIT[n]) {
          if (n === 'ready') this._enter(this.step + 1);
          else { L.ok = true; L.okT = 0; this.scale = 1; }   // move on quietly; no praise for a time-out
        }
        this._render();
      },

      _render() {
        const el = document.getElementById('coachOverlay');
        const on = this.active && this.step >= 0 && this.step < this.STEPS.length;
        document.body.classList.toggle('coach-on', on);
        const n = on ? this.name() : null;
        const L = this.lesson;
        if (el) {
          el.classList.toggle('hidden', !on);
          if (on) {
            const tx = this.text();
            const praised = !!(L && L.praised && n !== 'ready');
            el.classList.toggle('coach-done', praised);
            el.querySelector('[data-coach-badge]').textContent = praised ? '✔' : tx.badge;
            el.querySelector('[data-coach-msg]').textContent = tx.msg;
            const sk = el.querySelector('#coachSkipBtn');
            if (sk) sk.textContent = app.lang === 'en' ? 'SKIP' : '건너뛰기';
          }
        }
        const waiting = on && L && !L.ok;
        const hi = !waiting ? [] : ({ steer: ['mLeftBtn', 'mRightBtn'], jump: ['mJumpBtn'], dash: ['mJumpBtn'], dodgeL: ['mLeftBtn'], dodgeR: ['mRightBtn'] }[n] || []);
        ['mJumpBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.toggle('coach-pulse', hi.indexOf(id) >= 0); });
        // Steering: the big side arrow points at the side still to try.
        let side = null;
        if (waiting && n === 'steer') side = !L.seenL ? 'left' : (!L.seenR ? 'right' : null);
        else if (waiting && n === 'dodgeL') side = 'left';
        else if (waiting && n === 'dodgeR') side = 'right';
        TrainingRun.sideArrow(side);
      }
    };
