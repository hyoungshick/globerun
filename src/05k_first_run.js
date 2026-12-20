    // =========================================================================
    // 8K. FIRST RUN
    //     The first city decides whether a new player keeps going, so until the
    //     first city is conquered the game is kinder and the first win is loud:
    //       - softer first chase (monster HP, speed, dodges, weapons, traffic)
    //       - one last stand per run: the first time the hearts run out, the
    //         player gets one heart back with a big "한 번 더!" call
    //       - a full-screen "첫 정복!" celebration over the result card
    // =========================================================================
    const FirstRun = {
      _lastStandUsed: false,

      // True while the player has not conquered any city yet (regular chase only).
      active() {
        const c = app.activeCity;
        if (!c || c.isBonus || c.isFinal) return false;
        if (typeof TrainingRun !== 'undefined' && TrainingRun.active) return false;
        return countClearedWorldRegions() === 0 && !((app.currentStageStep || 0) > 0);
      },

      _regular() {
        const c = app.activeCity;
        if (!c || c.isBonus || c.isFinal) return false;
        return !(typeof TrainingRun !== 'undefined' && TrainingRun.active);
      },
      // Applied on top of StageDifficulty. Full strength in the very first city, then fading over
      // the next two: it used to stop dead after the first win, and the second city was a wall
      // (monster HP +35%, half as much traffic again, and no second chance).
      soften(d) {
        const f = this._regular() ? ([1, 0.7, 0.35][d.step | 0] || 0) : 0;
        if (!f) return d;
        const mix = (v) => 1 + (v - 1) * f;
        return Object.assign({}, d, {
          bossHpMult: d.bossHpMult * mix(0.78),
          bossSpeedMult: d.bossSpeedMult * mix(0.92),
          bossDodgeMult: d.bossDodgeMult * mix(0.75),
          bossMoveCd: d.bossMoveCd * mix(1.25),
          weaponCdMult: d.weaponCdMult * mix(1.3),
          trafficUrban: Math.round(d.trafficUrban * mix(0.7)),
          trafficRural: Math.round(d.trafficRural * mix(0.7)),
          yieldChance: Math.min(0.98, d.yieldChance + 0.05 * f)
        });
      },
      // The one second chance per run also covers the second city.
      standOk() { return this._regular() && countClearedWorldRegions() <= 1 && (app.currentStageStep || 0) <= 1; },

      // Korean object particle: 을 after a final consonant, 를 otherwise.
      _eulReul(word) {
        const ch = String(word || '').trim().slice(-1).charCodeAt(0);
        if (ch >= 0xac00 && ch <= 0xd7a3) return ((ch - 0xac00) % 28) ? '을' : '를';
        return '을(를)';
      },

      reset() {
        this._lastStandUsed = false;
        TourScope.cancel(this._fcT);
        this._fcT = null;
        for (const id of ['firstConquest', 'firstRunCallout']) {
          const el = document.getElementById(id);
          if (el) el.classList.remove('show');
        }
      },

      // Learn by playing: each control is explained once, the first time it is useful in a real chase.
      _hintSeen: null,
      _seen(k) {
        if (!this._hintSeen) { try { this._hintSeen = JSON.parse(localStorage.getItem('globerun_hints') || '{}'); } catch (e) { this._hintSeen = {}; } }
        return !!this._hintSeen[k];
      },
      _mark(k) { this._hintSeen[k] = 1; try { localStorage.setItem('globerun_hints', JSON.stringify(this._hintSeen)); } catch (e) {} },
      hints() {
        const c = app.activeCity;
        if (!c || c.isTutorial || c.isBonus || app.mode !== 'driving' || app.phase !== 'chase') return;
        if (this._hintAt && performance.now() - this._hintAt < 6000) return;
        const en = app.lang === 'en', touch = CoachTutorial.isTouch(), b = world.boss;
        const show = (k, t, s, col) => { this._mark(k); this._hintAt = performance.now(); this.callout(t, s, col); HQVoice.say('hint_' + k, { prio: 2, cd: 0, maxDelay: 2500, noSub: true }); };
        const d = b ? Math.hypot(b.x - app.px, b.z - app.pz) : 999;
        if (!this._seen('ram') && b && d < 60) return show('ram', en ? 'RAM IT!' : '들이받아!', en ? 'Drive straight into the monster' : '몬스터에 그대로 부딪히면 피해를 줘요', '#f97316');
        if (!this._seen('dash') && b && d < 45 && app.boostGauge >= 35) return show('dash', en ? 'DASH!' : '대시!', touch ? (en ? '🔴 tap twice and hold' : '🔴 두 번 누르고 꾹') : (en ? 'SPACE twice and hold' : 'SPACE 두 번 누르고 꾹'), '#38bdf8');
        const threat = (world.bossProjectiles || []).some((q) => q.active && Math.hypot(q.x - app.px, q.z - app.pz) < 20) || MonsterKit.hazards.some((h) => h.kind !== 'oil' && Math.hypot(h.x - app.px, h.z - app.pz) < 18);
        if (!this._seen('dodge') && threat) return show('dodge', en ? 'ROLL!' : '굴러서 피하기!', touch ? (en ? '◀◀ or ▶▶ tap twice' : '◀◀ 또는 ▶▶ 두 번 톡') : (en ? '←← or →→' : '←← 또는 →→'), '#a78bfa');
        if (!this._seen('far') && b && d > 110 && app.elapsedSec > 8) return show('far', en ? 'CATCH UP!' : '따라잡아요!', en ? 'It is getting away. Dash to close in' : '몬스터가 멀어지고 있어요. 대시로 쭉 따라붙어요', '#fb923c');
        if (!this._seen('skill') && app.boostGauge >= 99.5) return show('skill', en ? 'GAUGE MAX!' : '게이지 MAX!', en ? 'Dash now to fire your mount skill' : '지금 대시하면 탈것 기술 발동', '#fde047');
      },

      // Called when the hearts hit zero. Returns true if the run was saved.
      tryLastStand() {
        if (!this.standOk() || this._lastStandUsed || app.phase !== 'chase' || app.mode !== 'driving') return false;
        this._lastStandUsed = true;
        app.hearts = 1;
        app.invulnTimer = Math.max(app.invulnTimer || 0, 2.5);
        if (typeof renderTopRightHearts === 'function') renderTopRightHearts();
        this.callout(app.lang === 'en' ? 'ONE MORE TRY!' : '한 번 더!', app.lang === 'en' ? 'Hang on, finish it!' : '버텨! 끝까지 쫓아가!', '#f97316');
        if (SoundStudio.playMissionCompleteTrill) SoundStudio.playMissionCompleteTrill();
        return true;
      },

      // Big centred text that pops in and fades out by itself.
      callout(title, sub, color) {
        let el = document.getElementById('firstRunCallout');
        if (!el) {
          el = document.createElement('div');
          el.id = 'firstRunCallout';
          el.innerHTML = '<div class="frc-title"></div><div class="frc-sub"></div>';
          document.body.appendChild(el);
        }
        el.querySelector('.frc-title').textContent = title;
        el.querySelector('.frc-sub').textContent = sub || '';
        el.style.setProperty('--frc', color || '#facc15');
        restartAnim(el, 'show');
      },

      // Confetti and a gold banner over the result card for the first conquered city.
      celebrate(city) {
        let el = document.getElementById('firstConquest');
        if (!el) {
          el = document.createElement('div');
          el.id = 'firstConquest';
          document.body.appendChild(el);
        }
        const en = app.lang === 'en';
        const name = (typeof getCityDisplayName === 'function') ? getCityDisplayName(city) : '';
        const cols = ['#facc15', '#f97316', '#22d3ee', '#a3e635', '#f472b6', '#ffffff'];
        let bits = '';
        for (let i = 0; i < 70; i++) {
          const x = Math.random() * 100, d = 1.8 + Math.random() * 1.6, delay = Math.random() * 0.6, r = Math.random() * 720 - 360;
          bits += `<i style="left:${x.toFixed(1)}%;background:${cols[i % cols.length]};animation-duration:${d.toFixed(2)}s;animation-delay:${delay.toFixed(2)}s;--r:${r.toFixed(0)}deg"></i>`;
        }
        el.innerHTML = `<div class="fc-confetti">${bits}</div>
          <div class="fc-banner"><div class="fc-flag">${city.flag || '🏁'}</div>
          <div class="fc-title">${en ? 'FIRST CONQUEST!' : '첫 도시 정복!'}</div>
          <div class="fc-sub">${en ? `${name} is free. The world tour begins!` : `${name}${FirstRun._eulReul(name)} 지켜냈어요. 세계 일주가 시작돼요!`}</div>
          ${(app.cityStars || {})['gift-first'] ? `<div class="fc-gift">${en ? '🎁 First conquest gift: ⭐⭐ · pick a part in the garage' : '🎁 첫 정복 선물: ⭐⭐ · 정비소에서 부품을 골라 보세요'}</div>` : ''}</div>`;
        restartAnim(el, 'show');
        if (SoundStudio.playMissionCompleteTrill) { SoundStudio.playMissionCompleteTrill(); TourScope.later(() => SoundStudio.playMissionCompleteTrill(), 450, 'run'); }
        TourScope.cancel(this._fcT);
        this._fcT = TourScope.later(() => { this._fcT = null; el.classList.remove('show'); }, 3600, 'run');
        el.onclick = Gate.onInput(() => el.classList.remove('show'));
      }
    };

    // =========================================================================
    // First START: a brand-new player (never trained, nothing won) is asked once whether to
    // practise first. Practice goes on into the tour when it is done (TrainingRun.fromStart);
    // starting right away leaves the lesson to the first free ride (CoachTutorial).
    // =========================================================================
    // The player's own "start over" (pause menu) brings the offer and the free-ride lesson back,
    // even for someone who trained before (again()).
    const PracticeOffer = {
      KEY: 'globerun_practice_offer_v1',
      due() {
        if (window.__qaSkipFlow || countClearedWorldRegions() > 0) return false;
        let v = null;
        try { v = localStorage.getItem(this.KEY); } catch (e) { return false; }
        if (v === 'again') return true;
        return v !== '1' && !TrainingRun.done();
      },
      // Start over from the pause menu: guide the new tour like a first one (offer, free-ride lesson,
      // mission card and the chase tips).
      again() {
        try { localStorage.setItem(this.KEY, 'again'); localStorage.removeItem(CoachTutorial.KEY); localStorage.removeItem('globerun_hints'); } catch (e) {}
        ChaseBrief.arm();
      },
      ask() {
        const en = app.lang === 'en';
        GameMode.choose({
          title: en ? 'First time here?' : '처음 오셨나요?',
          note: en ? 'Practice is on the globe screen (🎯) any time.' : '연습은 지구본 화면의 🎯 버튼으로 언제든 할 수 있어요.',
          focus: 'practice',
          go: en ? 'OK' : '확인',
          options: [
            { id: 'practice', icon: '🎯', color: '#4ade80', label: en ? 'Practice first' : '먼저 연습하기',
              sub: en ? 'Try steering, jumping, dashing and rolling one at a time on an empty road. When you are done, the first city starts right away.'
                : '빈 연습 도로에서 방향 바꾸기, 점프, 대시, 구르기를 하나씩 따라 해 봐요. 다 하면 바로 첫 도시로 출발해요.' },
            { id: 'go', icon: '▶', color: '#38bdf8', label: en ? 'Start right away' : '바로 출발하기',
              sub: en ? 'Learn as you go. Before the first monster appears, the controls are shown one at a time.'
                : '달리면서 배워요. 첫 몬스터가 나타나기 전에 조작을 하나씩 알려 드려요.' }
          ]
        }, (id) => {
          try { localStorage.setItem(this.KEY, '1'); } catch (e) {}
          ChaseBrief.arm();   // either way, the first chase starts with the mission card
          if (id === 'practice') { TrainingRun.fromStart = true; TrainingRun.start(); }
          else TrainingRun.launchFromLobby();
        });
      }
    };

    // =========================================================================
    // Controls card in the pause menu: every move on one page, for the device in hand.
    // It is a view inside the options panel, so closing the menu closes it too.
    // =========================================================================
    const ControlsHelp = {
      open: false,
      rows() {
        const en = app.lang === 'en', touch = CoachTutorial.isTouch();
        const r = (keys, ko, enTxt) => ({ keys, text: en ? enTxt : ko });
        const list = [];
        if (touch) {
          if (app.autoGas) list.push(r(['◀', '▶'], '방향 바꾸기 (가속은 자동)', 'Steer (you speed up by yourself)'));
          else list.push(r(['▲'], '누르고 있으면 가속', 'Hold to speed up'), r(['◀', '▶'], '방향 바꾸기', 'Steer'));
          list.push(
            r(['🔴'], '한 번 톡: 점프', 'Tap once: jump'),
            r(['🔴', '🔴'], '빠르게 두 번 톡톡: 대시 (꾹 누르면 더 길게)', 'Tap twice fast: dash (hold for longer)'),
            r(['◀◀', '▶▶'], '한쪽을 빠르게 두 번: 옆으로 구르기 (몬스터 공격 피하기)', 'One side twice fast: roll aside (dodges attacks)'));
        } else {
          list.push(
            r(['↑', 'W'], '누르고 있으면 가속', 'Hold to speed up'),
            r(['↓', 'S'], '브레이크', 'Brake'),
            r(['←', '→'], '방향 바꾸기 (A, D도 돼요)', 'Steer (A and D work too)'),
            r(['SPACE'], '한 번: 점프', 'Once: jump'),
            r(['SPACE', 'SPACE'], '빠르게 두 번: 대시 (꾹 누르면 더 길게)', 'Twice fast: dash (hold for longer)'),
            r(['←←', '→→'], '한쪽을 빠르게 두 번: 옆으로 구르기 (몬스터 공격 피하기)', 'One side twice fast: roll aside (dodges attacks)'));
        }
        list.push(
          r(['💥'], '몬스터에 그대로 부딪히기: 공격 (빠를수록 세게)', 'Crash into the monster: attack (faster hits harder)'),
          r(['⚡'], '게이지가 가득 찼을 때 대시: 탈것 기술', 'Dash on a full gauge: your ride\u2019s skill'));
        if (touch) list.push(r(['||'], '오른쪽 위 버튼: 일시정지', 'Top-right button: pause'));
        else list.push(r(['V'], '카메라 바꾸기', 'Change camera'), r(['Esc'], '일시정지', 'Pause'));
        return list;
      },
      show(on) {
        this.open = !!on;
        const panel = document.getElementById('optionsPanel'), view = document.getElementById('controlsView');
        if (!panel || !view) return;
        panel.classList.toggle('show-controls', this.open);
        const ribbon = document.getElementById('optTitleRibbon');
        const en = app.lang === 'en';
        if (ribbon) ribbon.textContent = this.open ? (en ? 'CONTROLS' : '조작법') : 'OPTIONS';
        if (!this.open) return;
        const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        view.querySelector('[data-ch-rows]').innerHTML = this.rows().map((row) =>
          `<div class="ch-row"><span class="ch-keys">${row.keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span><span class="ch-text">${esc(row.text)}</span></div>`).join('');
        view.querySelector('[data-ch-tip]').textContent = en ? 'Want to practise? Tap 🎯 Skill Training on the globe screen.' : '연습하고 싶으면 지구본 화면의 🎯 기술 트레이닝을 눌러 보세요.';
        view.querySelector('[data-ch-back]').textContent = en ? '◀ BACK' : '◀ 돌아가기';
        view.scrollTop = 0; panel.scrollTop = 0;
      }
    };

    // =========================================================================
    // First chase: when the monster has made its entrance, a card says what to do (chase it, ram it
    // down before time runs out) and how to do it well. The countdown waits on it (StageFlow
    // briefHold). Armed by the first-START practice offer or a start-over, shown once.
    // =========================================================================
    const ChaseBrief = {
      KEY: 'globerun_chase_brief_v1',
      open: false, _go: null, _keys: null,
      arm() { try { localStorage.setItem(this.KEY, 'due'); } catch (e) {} },
      due() {
        const c = app.activeCity;
        if (!c || c.isTutorial || c.isBonus || c.isFinal || app.cityDrive) return false;
        try { return localStorage.getItem(this.KEY) === 'due'; } catch (e) { return false; }
      },
      tips() {
        const en = app.lang === 'en', touch = CoachTutorial.isTouch();
        return [
          ['🚀', en ? 'Dash into it: a dash hit hurts far more.' : '대시로 부딪히면 훨씬 세게 들어가요.'],
          ['🧱', en ? 'Push it into a wall after a hit for extra damage.' : '들이받은 몬스터를 건물 벽 쪽으로 밀어붙이면 크게 다쳐요.'],
          ['⚠️', touch ? (en ? 'Warning sign? Tap ◀◀ or ▶▶ to roll out of its attack.' : '경고 표시가 뜨면 ◀◀ 나 ▶▶ 로 굴러서 공격을 피해요.')
            : (en ? 'Warning sign? Tap ←← or →→ to roll out of its attack.' : '경고 표시가 뜨면 ←← 나 →→ 로 굴러서 공격을 피해요.')],
          ['🌉', en ? 'On a bridge, shove it sideways to knock it off in one go.' : '다리 위에서는 옆으로 세게 밀면 한 번에 떨어뜨릴 수 있어요.']
        ];
      },
      show(onGo) {
        const el = document.getElementById('chaseBrief');
        if (!el) { onGo && onGo(); return; }
        const en = app.lang === 'en';
        const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        el.querySelector('[data-cb-title]').textContent = en ? '🎯 Mission: take the monster down!' : '🎯 임무: 몬스터를 격파하라!';
        el.querySelector('[data-cb-lead]').textContent = en
          ? 'Chase it in your ride and crash straight into it. Empty its health bar before the clock runs out.'
          : '탈것으로 몬스터를 쫓아가 그대로 들이받아요. 시간 안에 몬스터 체력을 모두 깎으면 이겨요.';
        el.querySelector('[data-cb-tips]').innerHTML = this.tips().map(([i, t]) => `<div class="cb-tip"><b>${i}</b><span>${esc(t)}</span></div>`).join('');
        el.querySelector('[data-cb-go]').textContent = en ? 'GO! ▶' : '출발! ▶';
        this.open = true; this._go = onGo;
        DrivingInput.reset();
        el.classList.remove('hidden');
        if (this._keys) window.removeEventListener('keydown', this._keys);
        this._keys = Gate.onInput((e) => { if (Gate.unpaused() && (e.key === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); this.go(); } });
        window.addEventListener('keydown', this._keys);
      },
      // The player is ready: the card is done for good and the countdown runs.
      go() {
        if (!this.open || !Gate.unpaused()) return;
        // A press that synchronously opened the card may have finished after show().
        DrivingInput.reset();
        try { localStorage.setItem(this.KEY, '1'); } catch (e) {}
        const f = this._go;
        this.reset();
        SoundStudio.playUiConfirmSweep();
        if (f) f();
      },
      // Run boundary: the card goes away without counting as read.
      reset() {
        this.open = false; this._go = null;
        if (this._keys) window.removeEventListener('keydown', this._keys);
        this._keys = null;
        const el = document.getElementById('chaseBrief'); if (el) el.classList.add('hidden');
      }
    };
