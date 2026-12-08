    // =========================================================================
    // 8E. PLAYER SYSTEMS: damage condition, mount skills, first-run coach,
    //     mobile control layout.
    //     PlayerCondition : lost hearts turn into readable breakdown (smoke,
    //                       steering pull, power sputter) instead of only a number.
    //     MountSkills     : one active skill per mount, fired by pressing the action button
    //                       again at the top of a jump (perfect timing = stronger, shorter cooldown).
    //                       Double-tapping a direction is a side dash (dodge / side ram).
    //     CoachTutorial   : first stage only, slow-motion prompts for steer,
    //                       jump, dash, skill and ramming, then never again.
    // =========================================================================

    // Item box roulette: the four item cards light up in turn, slow down and stop on the
    // won item, which is then named and explained. The effect applies when it stops.
    const ItemRoulette = {
      ORDER: ['boost', 'time', 'heart', 'warp'],
      INFO: {
        boost: { icon: '⚡', ko: '부스트 충전', en: 'Boost Charge', dKo: 'BP +26. 원하는 순간 대시로 쓰세요', dEn: '+26 BP. Dash whenever you choose', color: '#38bdf8' },
        time: { icon: '⏳', ko: '시간 보너스', en: 'Time Bonus', dKo: '남은 시간 +' + DIFF_TIME_BONUS.toFixed(1) + '초', dEn: '+' + DIFF_TIME_BONUS.toFixed(1) + 's on the clock', color: '#fde047' },
        heart: { icon: '❤️', ko: '하트 회복', en: 'Heart', dKo: '하트 1칸 회복', dEn: 'Restores one heart', color: '#fb7185' },
        warp: { icon: '🌟', ko: '하이퍼 워프', en: 'Hyper Warp', dKo: '4.6초 무적 초고속, 물 위도 질주!', dEn: '4.6 s invincible top speed, even over water!', color: '#e879f9' }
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
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        const f = this._pending; this._pending = null;
        if (f) f();
      },

      spin(kind, apply) {
        this._finishPending();
        if (this._hideT) { clearTimeout(this._hideT); this._hideT = null; }
        const el = this._el();
        const en = app.lang === 'en';
        el.classList.remove('hidden', 'ir-done');
        el.querySelector('.ir-name').textContent = '';  // the spinning cards say enough; the result names the item
        el.querySelector('.ir-desc').textContent = '';
        el.style.removeProperty('--ir-color');
        const cards = Array.from(el.querySelectorAll('.ir-card'));
        cards.forEach((c) => c.classList.remove('on', 'win'));
        const delays = [55, 55, 60, 65, 75, 85, 100, 120, 145, 180, 225];
        const target = this.ORDER.indexOf(kind);
        let idx = ((target - (delays.length - 1)) % 4 + 4) % 4;
        let n = 0;
        this._pending = apply;
        const step = () => {
          cards.forEach((c, i) => c.classList.toggle('on', i === idx));
          if (typeof SfxBank !== 'undefined') SfxBank.play('ui_select', { gain: 0.22, rate: 1.0 + n * 0.05 });
          if (n >= delays.length - 1) { this._land(kind, cards[idx]); return; }
          this._timer = setTimeout(() => { n++; idx = (idx + 1) % 4; step(); }, delays[n]);
        };
        step();
      },

      _land(kind, card) {
        this._timer = null;
        const el = this._el(), info = this.INFO[kind], en = app.lang === 'en';
        card.classList.add('win');
        el.classList.add('ir-done');
        el.style.setProperty('--ir-color', info.color);
        el.querySelector('.ir-name').textContent = `${info.icon} ${en ? info.en : info.ko}`;
        el.querySelector('.ir-desc').textContent = en ? info.dEn : info.dKo;
        if (typeof SfxBank !== 'undefined') SfxBank.play('ui_confirm', { gain: 0.45 });
        this._finishPending();
        this._hideT = setTimeout(() => { el.classList.add('hidden'); this._hideT = null; }, 1700);
      },

      reset() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._pending = null;
        const el = document.getElementById('itemRoulette');
        if (el) el.classList.add('hidden');
      }
    };

    // Comic-book impact words on monster hits (POW / BAM / KAPOW), projected at the hit point.
    const ComicHit = {
      WORDS: { hit: ['HIT!', 'HIT!', 'POW!', 'BAM!', 'WHAM!'], big: ['BIG HIT!!', 'SMASH!!', 'KAPOW!!'], crit: ['CRITICAL HIT!!'] },
      _n: 0,
      show(x, y, z, kind) {
        if (typeof camera === 'undefined' || !camera) return;
        const v = new THREE.Vector3(x, y, z).project(camera);
        if (v.z > 1) return;
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        const list = this.WORDS[kind] || this.WORDS.hit;
        const el = document.createElement('div');
        el.className = 'comic-hit comic-' + kind;
        el.textContent = list[(this._n++ + Math.floor(Math.random() * list.length)) % list.length];
        el.style.left = Math.max(70, Math.min(window.innerWidth - 70, sx)) + 'px';
        el.style.top = Math.max(60, Math.min(window.innerHeight - 90, sy)) + 'px';
        el.style.setProperty('--rot', ((Math.random() - 0.5) * 24).toFixed(1) + 'deg');
        document.body.appendChild(el);
        setTimeout(() => el.remove(), kind === 'crit' ? 1300 : 800);
        // Outline shock ring at the impact point (no fill, so nothing gets covered).
        const ring = document.createElement('div');
        ring.className = 'comic-ring';
        ring.style.left = el.style.left; ring.style.top = el.style.top;
        document.body.appendChild(ring);
        setTimeout(() => ring.remove(), 480);
      },
      word(x, y, z, text, kind) {
        const n = this._n; this.show(x, y, z, kind || 'combo');
        const els = document.querySelectorAll('.comic-hit');
        const last = els[els.length - 1];
        if (last && this._n === n + 1) last.textContent = text;
      }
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
        return this.mult() * Parts.comboLateMult(this.count);
      },
      // A grinding tick while pushing into the monster: adds to the hit counter only.
      win() { return this.WINDOW * Parts.comboWindowMult(); },
      addHit() { if (this.left <= 0) { this.count = 1; this.hits = 0; } this.hits++; this.left = Math.max(this.left, this.win() * 0.8); this._ui(); },
      mult() { return 1 + 0.15 * Math.min(4, Math.max(0, this.count - 1)); },
      reset() { this.count = 0; this.hits = 0; this.left = 0; this._ui(); },
      update(dt) {
        if (this.left <= 0) return;
        this.left -= dt;
        if (this.left <= 0) { if (this.hits >= 3) FXPool.addFloatingText(app.lang === 'en' ? `${this.hits} HIT COMBO END` : `${this.hits}연속 콤보 종료`, '#94a3b8'); this.reset(); }
        else this._ui();
      },
      _ui() {
        let el = document.getElementById('comboPrompt');
        if (!el) { el = document.createElement('div'); el.id = 'comboPrompt'; el.className = 'hidden'; document.body.appendChild(el); }
        // Only during the chase: never left over on the takedown, replay or result screens.
        if (this.left <= 0 || this.hits < 1 || app.mode !== 'driving' || !/^(chase|trainchase|bonus)$/.test(app.phase || '')) { el.classList.add('hidden'); return; }
        const en = app.lang === 'en';
        el.innerHTML = `<div class="cp-count">${this.hits >= 2 ? `${this.hits} HIT COMBO${this.count >= 2 ? ` <b>×${this.mult().toFixed(2)}</b>` : ''}` : (en ? 'Keep pushing or ram again!' : '계속 밀거나 다시 들이받으면 콤보!')}</div>` +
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
        if (on) el.textContent = app.lang === 'en' ? '🚨 DEEP WATER AHEAD! Turn away (dash to skim across)' : '🚨 깊은 물 주의! 방향을 트세요 (대시 중엔 물 위 질주)';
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
        icon: '🔥', cd: 12, ko: '니트로 램', en: 'Nitro Ram',
        descKo: 'BP 없이 즉시 니트로, 그동안 몬스터 타격 1.5배', descEn: 'Free nitro burst; boss hits deal 1.5x meanwhile',
        passiveKo: '최고 속도 1위, 드리프트로 BP 빠르게 충전', passiveEn: 'Top speed king, drifting charges BP fast',
        statKo: '속도 ★★★★★  체력 ★★★  회피 ★★★', statEn: 'Speed ★★★★★  Armor ★★★  Agility ★★★'
      },
      bike: {
        icon: '👻', cd: 13, ko: '고스트 위브', en: 'Ghost Weave',
        descKo: '3초간 차량을 통과하고 스침 BP 2배', descEn: 'Phase through traffic for 3s, double slipstream BP',
        passiveKo: '공중 2단 점프, 좁은 골목 지름길 통과', passiveEn: 'Air double-jump, fits through alley shortcuts',
        statKo: '속도 ★★★  체력 ★★  회피 ★★★★★', statEn: 'Speed ★★★  Armor ★★  Agility ★★★★★'
      },
      horse: {
        icon: '🌠', cd: 9, ko: '천마 도약', en: 'Sky Leap',
        descKo: '차량을 뛰어넘는 대도약, 착지하며 가속', descEn: 'Huge leap over traffic, lands with a burst',
        passiveKo: '도로 밖 감속 없음, 점프가 가장 멀리 감', passiveEn: 'No off-road slowdown, longest jumps',
        statKo: '속도 ★★★★  체력 ★★★  회피 ★★★★', statEn: 'Speed ★★★★  Armor ★★★  Agility ★★★★'
      },
      hippo: {
        icon: '🛡️', cd: 15, ko: '불도저 돌진', en: 'Bulldozer',
        descKo: '3초 무적 돌진, 차량을 튕겨내고 몬스터를 벽으로 밀침', descEn: '3s invulnerable charge, bulldozes traffic, sets up wall slams',
        passiveKo: '하트 5개, 피격 감속 없음, 물에서 가장 빠름', passiveEn: '5 hearts, no hit slowdown, fastest in water',
        statKo: '속도 ★★  체력 ★★★★★  회피 ★★', statEn: 'Speed ★★  Armor ★★★★★  Agility ★★'
      },
      dino: {
        icon: '🦖', cd: 16, ko: '공룡 포효', en: 'Dino Roar',
        descKo: '포효로 앞 차량을 날리고 근처 몬스터를 1.5초 기절', descEn: 'Roar blasts traffic ahead and stuns a nearby boss for 1.5s',
        passiveKo: '하트 5개, 높은 점프, 묵직한 박치기', passiveEn: '5 hearts, high jumps, heavy rams',
        statKo: '속도 ★★★  체력 ★★★★★  회피 ★★★', statEn: 'Speed ★★★  Armor ★★★★★  Agility ★★★'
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
        this.cdLeft = 3; this.ramTimer = 0; this.bulldozeTimer = 0;
        this._setGhost(false); this.ghostTimer = 0;
        this.syncButton();
      },

      damageMult() {
        let m = this.ramTimer > 0 ? 1.5 : 1;
        if (this.perfectT > 0) m *= 1.25;
        if (this.sideRamT > 0) {
          m *= 1.6; this.sideRamT = 0;
          FXPool.addFloatingText(app.lang === 'en' ? '💥 SIDE RAM!' : '💥 측면 박치기!', '#f97316');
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
      // Car core II: a monster hit during Nitro Ram refunds half the cooldown (once per use).
      onBossRam() {
        if (app.mountId === 'car' && this.ramTimer > 0 && !this._ramRefund && Parts.core('car') >= 2) {
          this._ramRefund = true;
          this.cdLeft *= 0.5;
          FXPool.addFloatingText(app.lang === 'en' ? '🔥 NITRO REFUND!' : '🔥 니트로 재충전!', '#fb923c');
        }
      },
      bulldozing() { return this.bulldozeTimer > 0; },

      activate(perfect) {
        if (app.mode !== 'driving' || app.paused) return;
        if (app.phase === 'countdown' || app.phase === 'warning') return;
        const d = this.def();
        if (this.cdLeft > 0) {
          SoundStudio.playBoostEmptyClick();
          return;
        }
        const cdBase = (app.mountId === 'horse' && Parts.core('horse') >= 1) ? 7 : d.cd;
        this.cdLeft = perfect ? cdBase * 0.65 : cdBase;
        this._ramRefund = false;
        if (perfect) {
          this.perfectT = 3.0;
          FXPool.addFloatingText(app.lang === 'en' ? '⭐ PERFECT SKILL!' : '⭐ 퍼펙트 스킬!', '#fde047');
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
          case 'car':
            app.boostTimer = Math.max(app.boostTimer, Parts.core('car') >= 1 ? 2.6 : 1.6);
            this.ramTimer = Parts.core('car') >= 1 ? 2.9 : 1.9;
            FeelFX.boostStart(false);
            SfxBank.play('lowboom_1', { gain: 0.4, rate: 1.3 });
            break;
          case 'bike':
            this.ghostTimer = Parts.core('bike') >= 1 ? 4.5 : 3.0;
            this.weaveId = (this.weaveId || 0) + 1;
            this._setGhost(true);
            SfxBank.play('forcefield_0', { gain: 0.45, rate: 1.5 });
            break;
          case 'horse':
            PhysicsArena.vy = (m.jumpVel || 14) * 1.15;
            PhysicsArena.grounded = false;
            app.speed = Math.min(m.boostKmh * KMH_TO_MPS, Math.abs(app.speed) + 9);
            PhysicsArena.vx = fx * app.speed; PhysicsArena.vz = fz * app.speed;
            app.boostTimer = Math.max(app.boostTimer, 0.9);
            FXPool.spawnShockwave(app.px, 0.2, app.pz, 0xfde68a, 6);
            SoundStudio.playJumpSpring();
            this.leapArmed = Parts.core('horse') >= 2 ? 1 : 0;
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
        ['hudSkillBtn', 'mSkillBtn'].forEach((id) => { const el = document.getElementById(id); if (el) { el.classList.remove('skill-fired'); void el.offsetWidth; el.classList.add('skill-fired'); } });
        this.syncButton();
      },

      // Inputs (one action button + arrows):
      //  - Skill: hold ◀ and ▶ together and press the action button (keyboard: ← → + SPACE).
      //    Holding both arrows cancels steering, so jumping while turning never fires the skill by accident.
      //    Done at the top of a jump (|vy| < 1.6) it is a PERFECT: stronger and 35% of the cooldown refunded.
      //  - Side dash: double-tap a steering direction (within 260 ms). Dodges sideways with a short
      //    i-frame and makes the next side contact with the monster a SIDE RAM (x1.6 damage).
      // Press times come from the input events themselves, so frame rate never widens the window.
      _lastSide: null, _lastSideAt: -1e9, sideCd: 0, sideRamT: 0, perfectT: 0,
      noteSteerPress(side) {
        const now = performance.now();
        if (this._lastSide === side && now - this._lastSideAt <= 260) {
          this._lastSideAt = -1e9;
          this.sideDash(side === 'left' ? 1 : -1);
          return;
        }
        this._lastSide = side; this._lastSideAt = now;
      },

      sideDash(dir) {
        if (app.mode !== 'driving' || app.paused || app.phase === 'countdown' || app.phase === 'warning') return;
        // Not ready (cooldown) or too slow: a short dry click so the double tap is never silently ignored.
        if (this.sideCd > 0 || Math.abs(app.speed) < 6) { SoundStudio.playBoostEmptyClick(); return; }
        this.sideCd = 1.1; this.sideRamT = 0.55;
        const h = app.heading, lx = Math.cos(h), lz = -Math.sin(h);
        PhysicsArena.impVx += lx * dir * 17; PhysicsArena.impVz += lz * dir * 17;
        app.invulnTimer = Math.max(app.invulnTimer, 0.35);
        for (let i = 0; i < 4; i++) FXPool.spawnDriftPuff(app.px - lx * dir * i * 0.8, 0.5, app.pz - lz * dir * i * 0.8, 0xbae6fd);
        SoundStudio.playSlipstreamWhoosh();
        FXPool.addFloatingText(dir > 0 ? (app.lang === 'en' ? '⇠ SIDE DASH' : '⇠ 측면 대시') : (app.lang === 'en' ? 'SIDE DASH ⇢' : '측면 대시 ⇢'), '#67e8f9');
        CoachTutorial.notify('side');
      },

      chordHeld() { return (app.touch.left && app.touch.right) || (app.keys.left && app.keys.right); },

      // Action button with both arrows held. On cooldown it falls through to a normal jump.
      tryChordSkill(vy, airborne) {
        if (app.mode !== 'driving' || this.cdLeft > 0) return false;
        this.activate(airborne && Math.abs(vy) <= 1.6);
        return this.cdLeft > 0;
      },

      // UI cue while airborne: 0 = not at apex, 1 = in the skill window, 2 = perfect.
      apexState() {
        if (app.mode !== 'driving' || this.cdLeft > 0 || PhysicsArena.grounded || app.py < 0.6) return 0;
        const v = Math.abs(PhysicsArena.vy);
        return v <= 1.6 ? 2 : (v <= 3.8 ? 1 : 0);
      },

      update(dt) {
        RamCombo.update(dt);
        if (this.sideCd > 0) this.sideCd = Math.max(0, this.sideCd - dt);
        if (this.sideRamT > 0) this.sideRamT = Math.max(0, this.sideRamT - dt);
        if (this.perfectT > 0) this.perfectT = Math.max(0, this.perfectT - dt);
        this._apexCue();
        if (this.cdLeft > 0) this.cdLeft = Math.max(0, this.cdLeft - dt);
        if (this.ramTimer > 0) this.ramTimer -= dt;
        // Horse core II: the leap lands with a shockwave that slows a nearby monster.
        if (this.leapArmed === 1 && !PhysicsArena.grounded) this.leapArmed = 2;
        else if (this.leapArmed === 2 && PhysicsArena.grounded) {
          this.leapArmed = 0;
          FXPool.spawnShockwave(app.px, 0.2, app.pz, 0xfacc15, 14);
          const b = world.boss;
          if (b && !b.defeated && Math.hypot(b.x - app.px, b.z - app.pz) < 28) {
            b.stunTimer = Math.max(b.stunTimer || 0, 0.7);
            FXPool.addFloatingText(app.lang === 'en' ? '🌠 SHOCKWAVE!' : '🌠 착지 충격파!', '#fde047');
          }
        }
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
        const root = (typeof mountMeshes !== 'undefined') ? mountMeshes[app.mountId] : null;
        if (!root) return;
        if (on) {
          this._ghostMats = [];
          root.traverse((o) => {
            if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
            this._ghostMats.push({ m: o.material, t: o.material.transparent, op: o.material.opacity });
            o.material.transparent = true; o.material.opacity = 0.42;
          });
        } else if (this._ghostMats) {
          this._ghostMats.forEach((r) => { r.m.transparent = r.t; r.m.opacity = r.op; });
          this._ghostMats = null;
        }
      },

      syncButton() {
        const d = this.def();
        const pct = this.cdLeft > 0 ? (1 - this.cdLeft / d.cd) * 100 : 100;
        ['hudSkillBtn', 'mSkillBtn'].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          const icon = el.querySelector('[data-skill-icon]');
          if (icon) icon.textContent = d.icon;
          el.style.setProperty('--cd', `${pct.toFixed(1)}%`);
          el.classList.toggle('skill-ready', this.cdLeft <= 0);
          const lab = el.querySelector('[data-skill-cd]');
          if (lab) lab.textContent = this.cdLeft > 0 ? Math.ceil(this.cdLeft) : (app.lang === 'en' ? d.en : d.ko);
        });
      }
    };

    const PlayerCondition = {
      tier: 0, sputterT: 0, sputterCd: 4, smokeClock: 0, pullDir: 1, _lastTier: 0,

      reset() { this.tier = 0; this.sputterT = 0; this.sputterCd = 4; this._lastTier = 0; this.pullDir = Math.random() < 0.5 ? -1 : 1; this._badge(); },

      isAnimal() { return app.mountId === 'horse' || app.mountId === 'hippo' || app.mountId === 'dino'; },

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
    // First-run coach: prompts with slow motion, each step completes on action.
    // -------------------------------------------------------------------------
    const CoachTutorial = {
      KEY: 'globerun_coach_v1',
      active: false, step: -1, t: 0, scale: 1,

      isTouch() { return (navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent); },

      shouldRun() {
        try { if (new URLSearchParams(location.search).get('coach') === '1') return true; } catch (e) {}
        try { return localStorage.getItem(this.KEY) !== '1'; } catch (e) { return false; }
      },

      begin() {
        this.active = this.shouldRun();
        this.step = this.active ? 0 : -1;
        this.t = 0; this.scale = 1;
        this._render();
      },

      finish() {
        this.active = false; this.step = -1; this.scale = 1;
        try { localStorage.setItem(this.KEY, '1'); } catch (e) {}
        this._render();
      },

      skip() { this.finish(); },

      timeScale() { return this.active ? this.scale : 1; },

      notify(evt) {
        TrainingRun.notify(evt);
        if (!this.active) return;
        if (this.step === 1 && evt === 'jump') this._next();
        else if (this.step === 2 && evt === 'dash') this._next();
        else if (this.step === 3 && evt === 'skill') this._next();
      },

      _next() {
        this.step++; this.t = 0; this.scale = 1;
        SoundStudio.playUiConfirmSweep();
        if (this.step === 2) app.boostGauge = Math.max(app.boostGauge, 45);
        if (this.step === 3) MountSkills.cdLeft = 0;
        if (this.step > 4) { this.finish(); return; }
        this._render();
      },

      text() {
        const touch = this.isTouch();
        const en = app.lang === 'en';
        const sk = MountSkills.def();
        switch (this.step) {
          case 0: return { badge: touch ? '◀ ▶' : '← →', msg: touch ? (en ? 'Steer with ◀ ▶. You accelerate automatically.' : '◀ ▶ 버튼으로 방향만 조절하세요. 가속은 자동입니다.') : (en ? 'Hold ↑ to accelerate, ← → to steer.' : '↑ 를 누르고 있으면 가속, ← → 로 방향을 바꿉니다.') };
          case 1: return { badge: touch ? '🔴' : 'SPACE', msg: touch ? (en ? 'Tap the red button to JUMP!' : '빨간 버튼을 톡! 점프하세요!') : (en ? 'Tap SPACE to JUMP!' : 'SPACE 를 톡! 점프하세요!') };
          case 2: return { badge: touch ? '🔴🔴 ⏸' : 'SPACE ×2', msg: touch ? (en ? 'Double-tap 🔴 and hold to DASH (needs 30 BP, the ring).' : '🔴 두 번 누르고 유지하면 대시! (버튼 테두리가 30 BP 이상일 때)') : (en ? 'Double-tap & hold SPACE to DASH (needs 30 BP).' : 'SPACE 를 두 번 누르고 유지하면 대쉬! (BP 30 이상)') };
          case 3: return { badge: touch ? '◀▶ + 🔴' : '←→ + SPACE', msg: touch ? (en ? `Skill ${sk.icon} ${sk.en}: hold ◀▶ together and tap 🔴!` : `스킬 ${sk.icon} ${sk.ko}: ◀▶를 함께 누른 채 🔴!`) : (en ? `Skill ${sk.icon} ${sk.en}: hold ← → together and tap SPACE!` : `스킬 ${sk.icon} ${sk.ko}: ← → 를 함께 누른 채 SPACE!`) };
          case 4: return { badge: '💥', msg: en ? 'Ram the monster! Faster hits hurt more. Watch its warning moves.' : '몬스터를 들이받으세요! 빠를수록 강하고, 경고(⚠️) 기술은 피하세요.' };
          default: return null;
        }
      },

      update(rawDt) {
        if (!this.active || app.mode !== 'driving') { if (this.active && app.mode !== 'driving') this.scale = 1; return; }
        this.t += rawDt;
        const g = OpeningActionGuide;
        if (this.step === 0) {
          if (this.t > 3.6 || (this.t > 1.5 && (app.keys.left || app.keys.right || app.touch.left || app.touch.right))) this._next();
        } else if (this.step === 1) {
          const pad = g.jumpPad;
          const d = pad ? Math.hypot(pad.x - app.px, pad.z - app.pz) : 0;
          this.scale = (pad && d < 26) ? 0.4 : 1;
          if (!pad || this.t > 12 || (pad && d < 26 && !PhysicsArena.grounded && app.py > 0.6)) this._next();
        } else if (this.step === 2) {
          this.scale = this.t > 1.0 ? 0.45 : 1;
          if (app.boostTimer > 0 || app.superDashTimer > 0) this._next();
          else if (this.t > 14) this._next();
        } else if (this.step === 3) {
          this.scale = this.t > 1.0 ? 0.5 : 1;
          if (this.t > 12) this._next();
        } else if (this.step === 4) {
          this.scale = 1;
          if (this.t > 5.5) this._next();
        }
        if (this.scale < 1) app.stageStartMs += rawDt * 1000 * (1 - this.scale);
        this._render();
      },

      _render() {
        const el = document.getElementById('coachOverlay');
        if (!el) return;
        const tx = this.active ? this.text() : null;
        el.classList.toggle('hidden', !tx);
        if (!tx) return;
        el.querySelector('[data-coach-badge]').textContent = tx.badge;
        el.querySelector('[data-coach-msg]').textContent = tx.msg;
        el.querySelector('[data-coach-step]').textContent = `${Math.min(5, this.step + 1)} / 5`;
        const hi = { 1: ['mJumpBtn'], 2: ['mJumpBtn'], 3: ['mLeftBtn', 'mRightBtn', 'mJumpBtn'] }[this.step] || [];
        ['mJumpBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.toggle('coach-pulse', hi.indexOf(id) >= 0); });
      }
    };
