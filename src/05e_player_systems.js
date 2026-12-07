    // =========================================================================
    // 8E. PLAYER SYSTEMS: damage condition, mount skills, first-run coach,
    //     mobile control layout.
    //     PlayerCondition : lost hearts turn into readable breakdown (smoke,
    //                       steering pull, power sputter) instead of only a number.
    //     MountSkills     : one active skill per mount, fired by pressing both steering
    //                       directions together (◀+▶ seam on touch, ←+→ on keys; E also works).
    //     CoachTutorial   : first stage only, slow-motion prompts for steer,
    //                       jump, dash, skill and ramming, then never again.
    // =========================================================================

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
        this.cdLeft = 3; this.ramTimer = 0; this.bulldozeTimer = 0;
        this._setGhost(false); this.ghostTimer = 0;
        this.syncButton();
      },

      damageMult() { return this.ramTimer > 0 ? 1.5 : 1; },
      ghosting() { return this.ghostTimer > 0; },
      bulldozing() { return this.bulldozeTimer > 0; },

      activate() {
        if (app.mode !== 'driving' || app.paused) return;
        if (app.phase === 'countdown' || app.phase === 'warning') return;
        const d = this.def();
        if (this.cdLeft > 0) {
          SoundStudio.playBoostEmptyClick();
          return;
        }
        this.cdLeft = d.cd;
        const name = app.lang === 'en' ? d.en : d.ko;
        FXPool.addFloatingText(`${d.icon} ${name}!`, '#fde047');
        SoundStudio.playUiConfirmSweep();
        HQVoice.say('skill', { prio: 0, cd: 9000 });
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        const m = MOUNTS[app.mountId];
        switch (app.mountId) {
          case 'car':
            app.boostTimer = Math.max(app.boostTimer, 1.6);
            this.ramTimer = 1.9;
            FeelFX.boostStart(false);
            SfxBank.play('lowboom_1', { gain: 0.4, rate: 1.3 });
            break;
          case 'bike':
            this.ghostTimer = 3.0;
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
            break;
          case 'hippo':
            this.bulldozeTimer = 3.0;
            app.invulnTimer = Math.max(app.invulnTimer, 3.0);
            app.boostTimer = Math.max(app.boostTimer, 1.2);
            FeelFX.boostStart(false);
            SfxBank.play('lowboom_0', { gain: 0.5, rate: 0.8 });
            break;
          case 'dino': {
            PhysicsArena.triggerDinoUltrasonicRoar();
            const b = world.boss;
            if (b && !b.defeated && Math.hypot(b.x - app.px, b.z - app.pz) < 32) {
              b.stunTimer = Math.max(b.stunTimer, 1.5);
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

      // Skill input = both steering directions pressed together (within 250 ms of each other).
      // Press times come from the input events themselves (noteSteerPress), so frame rate,
      // slow motion or hit-stop never widen the window. Holding one direction and later adding
      // the other (a correction) does not fire.
      _lAt: -1e9, _rAt: -1e9, _comboLatch: false,
      noteSteerPress(side) {
        if (side === 'left') this._lAt = performance.now(); else this._rAt = performance.now();
      },
      pollCombo() {
        const l = !!(app.keys.left || app.touch.left), r = !!(app.keys.right || app.touch.right);
        if (l && r) {
          if (!this._comboLatch && Math.abs(this._lAt - this._rAt) <= 250) {
            this._comboLatch = true;
            this.activate();
          }
        } else {
          this._comboLatch = false;
        }
      },

      update(dt) {
        this.pollCombo();
        if (this.cdLeft > 0) this.cdLeft = Math.max(0, this.cdLeft - dt);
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
          case 1: return { badge: touch ? '⬆' : 'SPACE', msg: touch ? (en ? 'Tap ⬆ to JUMP over the ramp!' : '⬆ 버튼을 톡! 경사로에서 점프하세요!') : (en ? 'Tap SPACE to JUMP!' : 'SPACE 를 톡! 점프하세요!') };
          case 2: return { badge: touch ? '⚡' : 'SPACE ×2', msg: touch ? (en ? 'Hold ⚡ to DASH (needs 30 BP).' : '⚡ 버튼을 눌러 대쉬! (BP 30 이상 필요)') : (en ? 'Double-tap & hold SPACE to DASH (needs 30 BP).' : 'SPACE 를 두 번 누르고 유지하면 대쉬! (BP 30 이상)') };
          case 3: return { badge: touch ? '◀ + ▶' : '← + →', msg: (en ? `Skill ${sk.icon} ${sk.en}: ${sk.descEn}` : `스킬 ${sk.icon} ${sk.ko}: ${sk.descKo}`) + (touch ? (en ? ' Press ◀ ▶ together!' : ' ◀ ▶ 를 동시에 누르세요!') : (en ? ' Press ← → together!' : ' ← → 를 동시에 누르세요!')) };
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
        const hi = { 1: ['mJumpBtn'], 2: ['mBoostBtn'], 3: ['mLeftBtn', 'mRightBtn'] }[this.step] || [];
        ['mJumpBtn', 'mBoostBtn', 'mLeftBtn', 'mRightBtn'].forEach((id) => { const b = document.getElementById(id); if (b) b.classList.toggle('coach-pulse', hi.indexOf(id) >= 0); });
      }
    };
