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
      ORDER: SaveStore.MODE_IDS,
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
      validId(id) { return this.ORDER.includes(id); },
      get lastClear() { return this.validId(this.state?.lastClear) ? this.state.lastClear : null; },
      set lastClear(k) { this.state.lastClear = this.validId(k) ? k : null; },

      // A mode is a member of ORDER, not just a property of MODES (which
      // also has inherited properties). Clear counts must be safe integers.
      // Normalize each source before merging so one bad field cannot erase a
      // valid lifetime mark or poison every difficulty-scaled value.
      _normalized(o) {
        const s = { id: 'normal', picked: false, tourMin: null, lastClear: null, cleared: { easy: 0, normal: 0, hard: 0 } };
        if (!o || typeof o !== 'object' || Array.isArray(o)) return s;
        if (this.validId(o.id)) {
          s.id = o.id;
          s.picked = o.picked === true || o.picked === 1;
        }
        if (this.validId(o.tourMin)) s.tourMin = o.tourMin;
        if (this.validId(o.lastClear)) s.lastClear = o.lastClear;
        for (const k of this.ORDER) {
          const raw = o.cleared?.[k];
          const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
          if (Number.isSafeInteger(n) && n >= 0) s.cleared[k] = n;
        }
        return s;
      },
      // Join for the saved difficulty: the first source that picked a difficulty keeps it, the first
      // last-clear mark stays, the easiest difficulty of the tour wins, clear counts never go down.
      _join(...sources) {
        const s = this._normalized(sources[0]);
        for (const source of sources.slice(1)) {
          if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
          const o = this._normalized(source);
          for (const k of this.ORDER) s.cleared[k] = Math.max(s.cleared[k], o.cleared[k]);
          if (!s.picked && o.picked) { s.id = o.id; s.picked = true; }
          if (!s.lastClear && o.lastClear) s.lastClear = o.lastClear;
          if (o.tourMin !== null && (s.tourMin === null || this.rank(o.tourMin) < this.rank(s.tourMin))) s.tourMin = o.tourMin;
        }
        return s;
      },
      load() {
        let had = false;
        try {
          const v = SaveStore.local(this.KEY);
          if (v && typeof v === 'object' && !Array.isArray(v)) { had = true; this.state = this._normalized(v); }
          // Players already in a tour from before this feature stay on NORMAL without being asked.
          if (!had) {
            const cleared = {};
            // Use the same validated wins the game recognizes at boot and
            // during cloud/local merges, not the number of stored keys.
            mergeProgressMaps({}, cleared, {}, readStoredProgress());
            if (Object.keys(cleared).length) this.state.picked = true;
          }
        } catch (e) {}
      },
      // City progress can come from another tab. Keep its difficulty record too,
      // without changing a live race when Firestore retries an upload.
      snapshot(remote) {
        // The schema owns the scope boundary, including the lifetime
        // clear counts of a foreign or unidentified tour.
        return SaveStore.join(this.KEY, this.state, SaveStore.local(this.KEY), remote);
      },
      save() {
        this.state = this.snapshot();
        SaveStore.write(this.KEY, this.state);
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      // Cloud merge: clear marks never go down; a tour picked on another device carries its choice over.
      merge(o) {
        if (!o) return;
        this.state = this.snapshot(o);
        SaveStore.write(this.KEY, this.state);
        this.syncUI();
      },

      cur() { return this.validId(this.state.id) ? this.MODES[this.state.id] : this.MODES.normal; },
      rank(id) { return this.ORDER.indexOf(id); },
      set(id) {
        if (!this.validId(id)) return;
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
        this.state.cleared[k] = Math.min(Number.MAX_SAFE_INTEGER, (this.state.cleared[k] || 0) + 1);
        this.state.lastClear = k;   // kept, so a resumed or replayed ending names it too
        this.save();
        return k;
      },
      // A redundant receipt represents an absolute count, not another win.
      // Restoring it after an interrupted write must not increment again or
      // infer the finishing difficulty from a subsequently changed setting.
      clearReceipt() {
        const s = this.snapshot(), difficulty = s.lastClear;
        return difficulty && s.cleared[difficulty] > 0 ? { difficulty, count: s.cleared[difficulty] } : null;
      },
      restoreClearReceipt(receipt) {
        this.state = this.snapshot();
        const { difficulty, count } = receipt;
        if (!this.validId(difficulty) || !Number.isSafeInteger(count) || count <= 0) return;
        if (this.lastClear && this.lastClear !== difficulty) return; // keep the existing same-tour mark
        const s = this.state;
        if (this.lastClear && s.cleared[difficulty] >= count) return;
        this.lastClear = difficulty;
        s.cleared[difficulty] = Math.max(s.cleared[difficulty], count);
        if (s.tourMin === null || this.rank(difficulty) < this.rank(s.tourMin)) s.tourMin = difficulty;
        this.save();
      },
      // Has the world tour been finished before, on any difficulty and in any tour?
      everCleared() { return this.ORDER.some((k) => (this.snapshot().cleared[k] || 0) > 0); },
      // A new tour asks again; clear marks stay.
      newGame() {
        this.state.cleared = this.snapshot().cleared;
        this.state.lastClear = null; this.state.picked = false; this.state.tourMin = null;
        SaveStore.write(this.KEY, this.state);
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
      label(id) { const m = this.validId(id) ? this.MODES[id] : this.cur(); return `${m.icon} ${app.lang === 'en' ? m.en : m.ko}`; },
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
      // Start of a tour: ask once, then go on. Laid out like a console difficulty screen: the
      // three levels as a list on the left, the focused one described on the right, and one
      // button to start. Tapping a level focuses it; tapping it again (or START, or Enter) picks it.
      ask(onPick) {
        const m = document.getElementById('modeModal');
        if (!m) { this.state.picked = true; onPick && onPick(); return; }
        this._onPick = onPick;
        const en = app.lang === 'en';
        let focus = this.state.id;
        m.querySelector('[data-gm-title]').textContent = en ? 'Difficulty' : '난이도';
        m.querySelector('[data-gm-note]').textContent = en ? 'You can change it later in Options.' : '옵션에서 언제든 바꿀 수 있어요.';
        m.querySelector('[data-gm-row]').innerHTML = this.ORDER.map((k, i) => {
          const d = this.MODES[k], n = this.state.cleared[k] || 0;
          return `<button type="button" class="gm-card" data-mode="${k}" style="--gm:${d.color}">
            <span class="gm-pips">${[0, 1, 2].map((j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</span>
            <b>${en ? d.en : d.ko}</b><span class="gm-done">${n ? (en ? 'CLEARED' : '클리어') : ''}</span></button>`;
        }).join('');
        const detail = m.querySelector('[data-gm-detail]'), go = m.querySelector('[data-gm-go]');
        const show = (k) => {
          focus = k;
          const d = this.MODES[k];
          m.querySelectorAll('.gm-card').forEach((b) => b.classList.toggle('on', b.dataset.mode === k));
          detail.style.setProperty('--gm', d.color);
          detail.innerHTML = `<div class="gm-dname">${en ? d.en : d.ko}</div><div class="gm-ddesc">${en ? d.subEn : d.subKo}</div>`;
          go.textContent = en ? 'START' : '시작';
        };
        const pick = Gate.onInput(() => {
          SoundStudio.unlock(); SoundStudio.playUiConfirmSweep();
          this.set(focus);
          const f = this._onPick;
          this.dismissPicker();
          if (f) f();
        });
        m.querySelectorAll('.gm-card').forEach((b) => b.addEventListener('click', Gate.onInput(() => {
          if (focus === b.dataset.mode && b.classList.contains('on')) { pick(); return; }
          SoundStudio.unlock(); SoundStudio.playUiTick(); show(b.dataset.mode);
        })));
        go.onclick = Gate.onInput(pick);
        if (this._gmKeys) window.removeEventListener('keydown', this._gmKeys);
        this._gmKeys = Gate.onInput((e) => {
          const i = this.rank(focus);
          if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { show(this.ORDER[Math.max(0, i - 1)]); SoundStudio.playUiTick(); e.preventDefault(); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { show(this.ORDER[Math.min(2, i + 1)]); SoundStudio.playUiTick(); e.preventDefault(); }
          else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) pick(); }
        });
        window.addEventListener('keydown', this._gmKeys);
        show(focus);
        m.classList.remove('hidden');
      }
    };
    SaveStore.bind(GameMode.KEY, (...s) => GameMode._join(...s));
    GameMode.load();

