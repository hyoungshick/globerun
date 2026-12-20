    // =========================================================================
    // 8W. DIFFICULTY: EASY / NORMAL / HARD
    //     Chosen when a new tour starts (like a console game) and changeable from Options on the
    //     globe. NORMAL is the tuned baseline; the other two scale it:
    //       EASY  softer and slower monsters, lighter traffic, more time, one more heart,
    //             less damage taken and a stronger retry cushion
    //       HARD  tougher and faster monsters, heavier traffic, less time, a weaker retry cushion,
    //             and a longer, denser final duel
    //     The ending records the difficulty the tour was cleared on: the lowest one used for any
    //     win in that tour, so switching to EASY for one city makes it an EASY clear.
    //     Clear marks are kept through "new game" and travel with the cloud save.
    // =========================================================================
    const GameMode = {
      KEY: 'globerun_mode_v1',
      ORDER: ['easy', 'normal', 'hard'],
      MODES: {
        easy: {
          icon: '🌱', ko: '쉬움', en: 'EASY', color: '#4ade80',
          subKo: '처음이거나 편하게 즐기고 싶을 때', subEn: 'For a first tour, or an easygoing one',
          hp: 0.72, speed: 0.89, dodge: 0.75, moveCd: 1.25, weaponCd: 1.3, traffic: 0.75, yieldAdd: 0.05,
          sec: 20, hearts: 1, dmg: 0.7, cushion: 1.5, finalHp: 0.75, finalGap: 1.3, finalSec: 15, rival: 0.96, titan: 0.95
        },
        normal: {
          icon: '⚔️', ko: '보통', en: 'NORMAL', color: '#fde047',
          subKo: '이 게임 본래의 추격전', subEn: 'The chase as it was meant to be played',
          hp: 1, speed: 1, dodge: 1, moveCd: 1, weaponCd: 1, traffic: 1, yieldAdd: 0,
          sec: 0, hearts: 0, dmg: 1, cushion: 1, finalHp: 1, finalGap: 1, finalSec: 0, rival: 1, titan: 1
        },
        hard: {
          icon: '🔥', ko: '어려움', en: 'HARD', color: '#f87171',
          subKo: '실력을 끝까지 시험하고 싶을 때', subEn: 'For a real test of skill',
          hp: 1.18, speed: 1.04, dodge: 1.12, moveCd: 0.85, weaponCd: 0.85, traffic: 1.2, yieldAdd: -0.05,
          sec: -4, hearts: 0, dmg: 1, cushion: 0.5, finalHp: 1.15, finalGap: 0.85, finalSec: -5, rival: 1.03, titan: 1.04
        }
      },
      state: { id: 'normal', picked: false, tourMin: null, cleared: { easy: 0, normal: 0, hard: 0 } },
      _onPick: null,
      // difficulty the last tour was cleared on (saved)
      get lastClear() { return (this.state && this.MODES[this.state.lastClear]) ? this.state.lastClear : null; },
      set lastClear(k) { this.state.lastClear = k; },

      load() {
        let had = false;
        try {
          const v = JSON.parse(localStorage.getItem(this.KEY) || 'null');
          if (v) { had = true; Object.assign(this.state, v); this.state.cleared = Object.assign({ easy: 0, normal: 0, hard: 0 }, v.cleared || {}); }
          // Players already in a tour from before this feature stay on NORMAL without being asked.
          if (!had && localStorage.getItem('globerun_cleared_v7') && Object.keys(JSON.parse(localStorage.getItem('globerun_cleared_v7')) || {}).length) this.state.picked = true;
        } catch (e) {}
        if (!this.MODES[this.state.id]) this.state.id = 'normal';
      },
      // City progress can come from another tab. Keep its difficulty record too,
      // without changing a live race when Firestore retries an upload.
      snapshot(remote) {
        const s = { ...this.state, cleared: { ...this.state.cleared } };
        let local;
        try { local = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) {}
        for (const o of [local, remote]) {
          if (!o) continue;
          for (const k of this.ORDER) s.cleared[k] = Math.max(s.cleared[k] || 0, o.cleared?.[k] || 0);
          // Only the lifetime clear counts span different tours.
          if (o === local && CloudSave.newGameAt !== CloudSave._localNewGame()) continue;
          if (!s.picked && o.picked && this.MODES[o.id]) { s.id = o.id; s.picked = true; }
          if (!s.lastClear && this.MODES[o.lastClear]) s.lastClear = o.lastClear;
          if (this.MODES[o.tourMin] && (s.tourMin === null || this.rank(o.tourMin) < this.rank(s.tourMin))) s.tourMin = o.tourMin;
        }
        return s;
      },
      save() {
        this.state = this.snapshot();
        CloudSave.storeTour(this.KEY, this.state);
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      // Cloud merge: clear marks never go down; a tour picked on another device carries its choice over.
      merge(o) {
        if (!o) return;
        this.state = this.snapshot(o);
        CloudSave.storeTour(this.KEY, this.state);
        this.syncUI();
      },

      cur() { return this.MODES[this.state.id] || this.MODES.normal; },
      rank(id) { return this.ORDER.indexOf(id); },
      set(id) {
        if (!this.MODES[id]) return;
        this.state.id = id; this.state.picked = true;
        this.save(); this.syncUI();
      },

      // ---- what the difficulty changes --------------------------------------------------------
      tune(d) {
        const m = this.cur();
        if (m === this.MODES.normal) return d;
        return Object.assign({}, d, {
          bossHpMult: d.bossHpMult * m.hp,
          bossSpeedMult: d.bossSpeedMult * m.speed,
          bossDodgeMult: d.bossDodgeMult * m.dodge,
          bossMoveCd: d.bossMoveCd * m.moveCd,
          weaponCdMult: d.weaponCdMult * m.weaponCd,
          trafficUrban: Math.round(d.trafficUrban * m.traffic),
          trafficRural: Math.round(d.trafficRural * m.traffic),
          yieldChance: Math.max(0.5, Math.min(0.98, d.yieldChance + m.yieldAdd))
        });
      },
      seconds(s, city) { const m = this.cur(); return Math.max(25, s + ((city && city.isFinal) ? m.finalSec : ((city && (city.isBonus || city.isTutorial)) ? 0 : m.sec))); },
      hearts(n, city) { return (city && city.isTutorial) ? n : n + this.cur().hearts; },

      // ---- clear record -----------------------------------------------------------------------
      // A win on a lower difficulty than before lowers the tour's mark.
      noteWin() {
        // The trophy check reads tourMin even if this tab's difficulty hasn't changed.
        this.state = this.snapshot();
        const s = this.state;
        if (s.tourMin === null || this.rank(s.id) < this.rank(s.tourMin)) { s.tourMin = s.id; this.save(); }
      },
      // The final battle is won: the tour counts as cleared on its lowest difficulty.
      onTourCleared() {
        this.noteWin();
        if (this.lastClear) return this.lastClear;
        const k = this.state.tourMin || this.state.id;
        this.state.cleared[k] = (this.state.cleared[k] || 0) + 1;
        this.state.lastClear = k;   // kept, so a resumed or replayed ending names it too
        this.save();
        return k;
      },
      // A new tour asks again; clear marks stay.
      newGame() {
        this.state.cleared = this.snapshot().cleared;
        this.state.lastClear = null; this.state.picked = false; this.state.tourMin = null;
        CloudSave.storeTour(this.KEY, this.state);
        this.syncUI();
      },
      // Line for the ending card.
      endingLine() {
        const k = this.lastClear, en = app.lang === 'en';
        if (!k) return '';
        const m = this.MODES[k];
        const next = k === 'hard' ? '' : (en ? ` Next: ${this.MODES[this.ORDER[this.rank(k) + 1]].en}?` : ` 다음은 ${this.MODES[this.ORDER[this.rank(k) + 1]].ko}에 도전해 보세요.`);
        return (en ? `${m.icon} Cleared on ${m.en}.` : `${m.icon} ${m.ko} 난이도 클리어!`) + next;
      },

      // ---- UI ---------------------------------------------------------------------------------
      label(id) { const m = this.MODES[id || this.state.id]; return `${m.icon} ${app.lang === 'en' ? m.en : m.ko}`; },
      syncUI() {
        const ob = document.getElementById('optModeBtn');
        if (ob) ob.textContent = this.label();
        const pill = document.getElementById('lobbyModeTag');
        if (pill) { pill.textContent = this.label(); pill.style.color = this.cur().color; pill.classList.toggle('hidden', !this.state.picked); }
      },
      // Options: step to the next difficulty (globe only).
      cycle() {
        const i = this.rank(this.state.id);
        this.set(this.ORDER[(i + 1) % this.ORDER.length]);
        SoundStudio.playUiTick();
      },
      dismissPicker() {
        const m = document.getElementById('modeModal');
        if (m) m.classList.add('hidden');
        if (this._gmKeys) window.removeEventListener('keydown', this._gmKeys);
        this._gmKeys = null;
        this._onPick = null;
      },
      // Start of a tour: ask once, then go on.
      ask(onPick) {
        const en = app.lang === 'en';
        this.choose({
          title: en ? 'Difficulty' : '난이도',
          note: en ? 'You can change it later in Options.' : '옵션에서 언제든 바꿀 수 있어요.',
          focus: this.state.id,
          go: en ? 'START' : '시작',
          options: this.ORDER.map((k, i) => {
            const d = this.MODES[k], n = this.state.cleared[k] || 0;
            return { id: k, color: d.color, pips: i + 1, label: en ? d.en : d.ko, sub: en ? d.subEn : d.subKo, done: n ? (en ? 'CLEARED' : '클리어') : '' };
          })
        }, (k) => { this.set(k); if (onPick) onPick(); });
      },
      // A console-style choice screen (the difficulty, the first-start practice offer): the options
      // as a list on the left, the focused one described on the right, and one button to go.
      // Tapping an option focuses it; tapping it again (or the button, or Enter) picks it.
      // spec: { title, note, go, focus, options: [{ id, label, sub, color, pips?, icon?, done? }] }
      choose(spec, onPick) {
        const m = document.getElementById('modeModal');
        const opts = spec.options;
        if (!m) { onPick && onPick(spec.focus || opts[0].id); return; }
        this._onPick = onPick;
        let focus = opts.some((o) => o.id === spec.focus) ? spec.focus : opts[0].id;
        const at = (id) => opts.findIndex((o) => o.id === id);
        m.querySelector('[data-gm-title]').textContent = spec.title;
        m.querySelector('[data-gm-note]').textContent = spec.note || '';
        m.querySelector('[data-gm-row]').innerHTML = opts.map((o) => {
          const mark = o.icon ? `<span class="gm-icon">${o.icon}</span>`
            : `<span class="gm-pips">${[0, 1, 2].map((j) => `<i class="${j < (o.pips || 0) ? 'on' : ''}"></i>`).join('')}</span>`;
          return `<button type="button" class="gm-card" data-mode="${o.id}" style="--gm:${o.color}">
            ${mark}<b>${o.label}</b><span class="gm-done">${o.done || ''}</span></button>`;
        }).join('');
        const detail = m.querySelector('[data-gm-detail]'), go = m.querySelector('[data-gm-go]');
        const show = (id) => {
          focus = id;
          const o = opts[at(id)];
          m.querySelectorAll('.gm-card').forEach((b) => b.classList.toggle('on', b.dataset.mode === id));
          detail.style.setProperty('--gm', o.color);
          detail.innerHTML = `<div class="gm-dname">${o.label}</div><div class="gm-ddesc">${o.sub}</div>`;
          go.textContent = spec.go;
        };
        const pick = Gate.onInput(() => {
          SoundStudio.unlock(); SoundStudio.playUiConfirmSweep();
          const f = this._onPick, id = focus;
          this.dismissPicker();
          if (f) f(id);
        });
        m.querySelectorAll('.gm-card').forEach((b) => b.addEventListener('click', Gate.onInput(() => {
          if (focus === b.dataset.mode && b.classList.contains('on')) { pick(); return; }
          SoundStudio.unlock(); SoundStudio.playUiTick(); show(b.dataset.mode);
        })));
        go.onclick = Gate.onInput(pick);
        if (this._gmKeys) window.removeEventListener('keydown', this._gmKeys);
        this._gmKeys = Gate.onInput((e) => {
          const i = at(focus);
          if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { show(opts[Math.max(0, i - 1)].id); SoundStudio.playUiTick(); e.preventDefault(); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { show(opts[Math.min(opts.length - 1, i + 1)].id); SoundStudio.playUiTick(); e.preventDefault(); }
          else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) pick(); }
        });
        window.addEventListener('keydown', this._gmKeys);
        show(focus);
        m.classList.remove('hidden');
      }
    };
    GameMode.load();

