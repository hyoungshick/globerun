
    // =========================================================================
    // 05h. CLOUD SAVE (Firebase Google sign-in + Firestore)
    // -------------------------------------------------------------------------
    // Progress always lives in localStorage first. When firebase-config.js holds a
    // real config, a "Sign in" pill appears; after Google sign-in the local and cloud
    // copies are merged (cleared cities: union, best times: lower wins) and every
    // later change is written back (debounced). Doc: players/{uid}.
    // Setup steps: docs/FIREBASE_SETUP.md
    // =========================================================================
    const CloudSave = {
      SDK: 'https://www.gstatic.com/firebasejs/10.12.2/',
      fb: null, user: null, ready: false, state: 'off', seq: 0, savedSeq: 0, pending: false, dueT: 0, writing: false, lastErr: '',

      configured() {
        const c = window.GLOBERUN_FIREBASE;
        return !!(c && c.apiKey && c.projectId && c.authDomain);
      },

      async init() {
        this._ui();
        if (!this.configured()) return;
        this.state = 'loading'; this._ui();
        try {
          const [appM, authM, fsM] = await Promise.all([
            import(this.SDK + 'firebase-app.js'),
            import(this.SDK + 'firebase-auth.js'),
            import(this.SDK + 'firebase-firestore.js')
          ]);
          const fbApp = appM.initializeApp(window.GLOBERUN_FIREBASE);
          const auth = authM.getAuth(fbApp);
          const db = fsM.getFirestore(fbApp);
          this.fb = { appM, authM, fsM, auth, db };
          this.ready = true;
          this.state = 'out';
          authM.getRedirectResult(auth).catch(() => {});
          authM.onAuthStateChanged(auth, (u) => this._onUser(u));
          // Mobile players leave by switching apps: save right away when the page is hidden.
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
          window.addEventListener('pagehide', () => this.flush());
        } catch (e) {
          this.state = 'error'; this.lastErr = String(e && e.message || e);
          console.warn('[CloudSave] init failed', e);
        }
        this._ui();
      },

      async signIn() {
        if (!this.ready) { if (!this.configured()) this._toast(app.lang === 'en' ? 'Cloud save is not set up yet.' : '클라우드 저장이 아직 설정되지 않았어요.'); return; }
        const { authM, auth } = this.fb;
        const provider = new authM.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
          await authM.signInWithPopup(auth, provider);
        } catch (e) {
          const code = (e && e.code) || '';
          if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/cancelled-popup-request') {
            try { await authM.signInWithRedirect(auth, provider); } catch (e2) { this._fail(e2); }
          } else if (code !== 'auth/popup-closed-by-user') this._fail(e);
        }
      },

      async signOut() {
        if (!this.ready) return;
        await this.flush();
        try { await this.fb.authM.signOut(this.fb.auth); } catch (e) {}
      },

      _fail(e) {
        this.lastErr = String((e && (e.code || e.message)) || e);
        console.warn('[CloudSave]', e);
        this._toast((app.lang === 'en' ? 'Sign-in failed: ' : '로그인 실패: ') + this.lastErr);
      },

      async _onUser(u) {
        this.user = u || null;
        this.state = u ? 'syncing' : 'out';
        this._ui();
        if (!u) return;
        try {
          const { fsM, db } = this.fb;
          const ref = fsM.doc(db, 'players', u.uid);
          const snap = await fsM.getDoc(ref);
          if (snap.exists()) this._merge(snap.data());
          // the badge and the toast say synced only once the cloud holds the latest change
          this.pending = true;
          if (!(await this._saveLatest(8000))) { this._ui(); return; }
          this.state = 'synced';
          this._toast(app.lang === 'en' ? `☁️ Progress synced (${countClearedWorldRegions()} cities)` : `☁️ 진행 상황 동기화 완료 (${countClearedWorldRegions()}개 도시)`);
        } catch (e) {
          this.state = 'error'; this.lastErr = String(e && (e.code || e.message) || e);
          console.warn('[CloudSave] sync failed', e);
        }
        this._ui();
      },

      // Local and cloud progress meet in the middle: nothing a player earned on either device is lost.
      _localNewGame() { try { return parseInt(localStorage.getItem('globerun_newgame_at') || '0', 10) || 0; } catch (e) { return 0; } },

      _merge(d) {
        if (!d) return;
        // A newer "new game" on either side wins: older tour progress is not merged back in.
        const cRun = d.newGameAt || 0, lRun = this._localNewGame();
        // Trophies are for good: a new tour on either side does not take them away.
        if (typeof Trophies !== 'undefined') Trophies.merge(d.trophies);
        if (cRun < lRun) d = { records: d.records, mode: d.mode && { cleared: d.mode.cleared } };
        else if (cRun > lRun && typeof resetProgressForNewGame === 'function') {
          resetProgressForNewGame();
          try { localStorage.setItem('globerun_newgame_at', String(cRun)); } catch (e) {}
          this.newGameAt = cRun;
        }
        const cl = d.cleared || {};
        Object.keys(cl).forEach((k) => { if (cl[k]) app.clearedRegions[k] = true; });
        const sp = d.special || {};
        if (typeof SpecialStages !== 'undefined') {
          Object.keys(sp.done || {}).forEach((k) => { if (sp.done[k]) SpecialStages.state.done[k] = true; });
          if (sp.finalBeaten) SpecialStages.state.finalBeaten = true;
          // the ending counts as seen once any device has seen it through
          if (sp.endingSeen === true) SpecialStages.state.endingSeen = true;
          else if (sp.endingSeen === false && SpecialStages.state.endingSeen === undefined) SpecialStages.state.endingSeen = false;
          const pk = sp.perks || {}, mine = SpecialStages.perks();
          SpecialStages.state.perks = { hearts: Math.max(mine.hearts || 0, pk.hearts || 0), power: Math.max(mine.power || 0, pk.power || 0) };
          try { localStorage.setItem(SpecialStages.KEY, JSON.stringify(SpecialStages.state)); } catch (e) {}
        }
        if (typeof GameMode !== 'undefined') GameMode.merge(d.mode);
        if (typeof Journey !== 'undefined') Journey.merge(d.journey);
        if (typeof Story !== 'undefined' && d.story) Story.merge(d.story);
        if (typeof Parts !== 'undefined') { Parts.merge(d.parts); Parts.applyMount(); }
        const stx = d.stars || {};
        if (!app.cityStars) app.cityStars = {};
        Object.keys(stx).forEach((k) => { app.cityStars[k] = Math.max(app.cityStars[k] || 0, stx[k] || 0); });
        if (typeof Parts !== 'undefined') {
          const back = Parts.reconcile();
          if (back) {
            Parts.applyMount(); this.markDirty();
            this._toast(app.lang === 'en' ? 'Parts bought on two devices cost more stars than you have. Some were refunded as stars.' : '두 기기에서 산 부품이 가진 별보다 많아, 일부를 별로 돌려드렸어요.');
          }
        }
        const rec = d.records || {};
        Object.keys(rec).forEach((k) => {
          const v = rec[k], mine = app.records[k];
          if (isFinite(v) && v > 0 && (!isFinite(mine) || mine <= 0 || v < mine)) app.records[k] = v;
        });
        if (!app.lockedNextCityId && d.lockedNext) app.lockedNextCityId = d.lockedNext;
        try {
          if (d.training) localStorage.setItem('globerun_training_v1', '1');
          if (d.training) localStorage.setItem('globerun_coach_v1', '1');
        } catch (e) {}
        savePbRecords(true);
        syncWorldTourProgressUI();
        if (app.mode === 'globe' && typeof pendingSpecialCity === 'function' && pendingSpecialCity()) focusGlobeOnCity(pendingSpecialCity(), false, true);
        renderCityChips();
        refreshLobbyBestLabel();
      },

      _payload() {
        let training = false;
        try { training = localStorage.getItem('globerun_training_v1') === '1'; } catch (e) {}
        return {
          v: 1,
          cleared: app.clearedRegions,
          stars: app.cityStars || {},
          special: (typeof SpecialStages !== 'undefined') ? SpecialStages.state : {},
          parts: (typeof Parts !== 'undefined') ? Parts.state : {},
          mode: (typeof GameMode !== 'undefined') ? GameMode.state : {},
          records: app.records,
          trophies: (typeof Trophies !== 'undefined') ? (Trophies.load(), Trophies.got) : {},
          journey: (typeof Journey !== 'undefined') ? Journey.load() : null,
          story: (typeof Story !== 'undefined') ? (Story._load(), Story.seenMap) : {},
          lockedNext: app.lockedNextCityId || null,
          training,
          newGameAt: this.newGameAt || this._localNewGame(),
          lang: app.lang,
          mount: app.mountId,
          name: (this.user && this.user.displayName) || '',
          updatedAt: this.fb.fsM.serverTimestamp()
        };
      },

      // Every change bumps seq; savedSeq is the newest change the cloud is known to hold. Synced
      // means savedSeq has caught up with seq, so a change made during a write is never reported
      // as saved. One write at a time; a failed write is tried again after a pause.
      synced() { return this.savedSeq >= this.seq && !this.pending; },

      // The whole save goes up each time (no merge), so a new tour's empty maps replace the old
      // tour's stars and cities in the cloud instead of leaving them behind.
      async _write() {
        if (!this.user || !this.ready) return false;
        if (this.writing) { this.pending = true; return this._inflight; }
        this.writing = true; this.pending = false;
        const seq = this.seq;
        this._inflight = (async () => {
          let ok = false;
          try {
            const { fsM, db } = this.fb;
            await fsM.setDoc(fsM.doc(db, 'players', this.user.uid), this._payload());
            ok = true;
          } catch (e) {
            this.lastErr = String(e && (e.code || e.message) || e);
          }
          this.writing = false;
          if (ok) this.savedSeq = Math.max(this.savedSeq, seq);
          if (!ok) { this.pending = true; this.dueT = performance.now() + 8000; this.state = 'error'; }
          else if (this.savedSeq < this.seq || this.pending) { this.pending = true; this.dueT = performance.now(); this.state = 'syncing'; }
          else this.state = 'synced';
          this._ui();
          return ok;
        })();
        return this._inflight;
      },

      // Writes until the cloud holds the latest change, a write fails, or time runs out.
      async _saveLatest(ms) {
        const end = performance.now() + (ms || 6000);
        while (performance.now() < end) {
          if (this.writing) { await this._inflight; continue; }
          if (this.synced()) return true;
          if (!(await this._write())) return false;
        }
        return this.synced();
      },

      markDirty() {
        if (!this.user) return;
        this.seq++; this.pending = true;
        this.dueT = performance.now() + 1500;   // changes close together go up as one write
      },

      update() {
        if (this.pending && !this.writing && this.user && performance.now() >= this.dueT) this._write();
      },

      // Before the app closes: send what is still waiting, and whatever changes meanwhile, for a few seconds.
      async flush(ms) {
        if (!this.user) return true;
        return this._saveLatest(ms || 4000);
      },

      _toast(msg) {
        const el = document.getElementById('cloudToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden', 'cloud-toast-run'); void el.offsetWidth; el.classList.add('cloud-toast-run');
        clearTimeout(this._tt); this._tt = setTimeout(() => el.classList.add('hidden'), 3600);
      },

      _ui() {
        const btn = document.getElementById('cloudLoginBtn');
        if (!btn) return;
        const en = app.lang === 'en';
        btn.classList.toggle('hidden', !this.configured());
        const lab = document.getElementById('cloudLoginLabel');
        const icon = { off: '☁️', loading: '⏳', out: '☁️', syncing: '🔄', synced: '✅', error: '⚠️' }[this.state] || '☁️';
        let txt = en ? 'Sign in' : '로그인';
        if (this.user) txt = (this.user.displayName || (en ? 'Player' : '플레이어')).split(' ')[0];
        if (this.state === 'loading') txt = en ? 'Cloud…' : '연결 중';
        if (lab) lab.textContent = `${icon} ${txt}`;
        btn.title = this.user ? (en ? 'Signed in. Click to sign out.' : '로그인됨. 누르면 로그아웃해요.') : (en ? 'Sign in with Google to keep your progress on every device.' : '구글로 로그인하면 어느 기기에서든 이어서 플레이할 수 있어요.');
      },

      onButton() {
        SoundStudio.unlock(); SoundStudio.playUiTick();
        if (this.user) {
          const en = app.lang === 'en';
          // Second tap within 3 s signs out (no blocking browser dialog).
          if (this._outArmed && performance.now() - this._outArmed < 3000) { this._outArmed = 0; this.signOut(); return; }
          this._outArmed = performance.now();
          this._toast(en ? 'Tap again to sign out. Progress stays on this device.' : '한 번 더 누르면 로그아웃해요. 이 기기의 기록은 그대로 남아요.');
        } else this.signIn();
      }
    };
