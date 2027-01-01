
    // =========================================================================
    // 05h. CLOUD SAVE (Firebase Google sign-in + Firestore)
    // -------------------------------------------------------------------------
    // Progress always lives in localStorage first. When firebase-config.js holds a
    // real config, a "Sign in" pill appears; after Google sign-in the local and cloud
    // copies are merged (cleared cities: union, best times: lower wins) and every
    // later change is written back (debounced). Doc: players/{uid}.
    // Setup steps: docs/FIREBASE_SETUP.md
    // =========================================================================

    // -------------------------------------------------------------------------
    // One playing tab per device. The tab opened last owns the save. An older
    // tab does not keep running the game in the background: it reloads itself
    // as a standby page that never boots the game, so no timer, sound,
    // recorder, item or save of the old tab can outlive the hand-over. The
    // standby request is a one-shot flag in this tab's sessionStorage (same
    // URL, so it also works offline from the service worker cache); it is
    // consumed at once, so a later reload or a restored tab plays normally.
    // The standby page shows a notice; "Play here" reloads it as the owner.
    // Started from bootstrap(); before that (and in tests) the tab counts as owner.
    // -------------------------------------------------------------------------
    const TabLock = {
      KEY: 'globerun_tab_owner', STANDBY_FLAG: 'globerun_tab_standby',
      id: null, inactive: false, _claimFailed: false, _raw: null, _claim: null, _bootSnapshot: null, _awaitActivation: false, _standbyPending: false,

      // Read and consume the one-shot standby request left by deactivate().
      // A known standby request remains authoritative even if its removal fails:
      // booting normally here would take the save straight back from the owner.
      standby() {
        try {
          if (typeof sessionStorage === 'undefined' || sessionStorage.getItem(this.STANDBY_FLAG) !== '1') return false;
        } catch (e) { return false; }
        this._standbyPending = true;
        this._clearStandbyRequest();
        return true;
      },
      _clearStandbyRequest() {
        if (!this._standbyPending) return true;
        try {
          sessionStorage.removeItem(this.STANDBY_FLAG);
          this._standbyPending = sessionStorage.getItem(this.STANDBY_FLAG) === '1';
          return !this._standbyPending;
        } catch (e) { return false; }
      },
      // The standby page: every game-data write is refused, nothing else starts.
      enterStandby() {
        this.inactive = true;
        try { this._install(localStorage); } catch (e) {}
        const show = () => { try { this._notice(); } catch (e) {} };
        if (typeof document !== 'undefined' && document.body) show();
        else if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('DOMContentLoaded', show, { once: true });
      },
      // The standby page runs before the game's state exists, so read the language directly.
      _en() {
        try { return app.lang === 'en'; } catch (e) {}
        try { return localStorage.getItem('globerun_lang_v6') === 'en'; } catch (e) { return false; }   // same default as the game (Korean)
      },

      _read() {
        try {
          const v = this._raw ? this._raw.get(this.KEY) : localStorage.getItem(this.KEY);
          return v ? JSON.parse(v).id : null;
        } catch (e) { return null; }
      },
      // Asked on every frame, timer callback, input press and write, so it compares the stored
      // claim as a string instead of parsing it.
      owns() {
        if (!this.id) {
          if (!this._claimFailed) return true; // before the first claim
          // With unavailable storage we can still play without saving, but
          // a readable claim (including one made later) belongs to another tab.
          try { return !(this._raw ? this._raw.get(this.KEY) : localStorage.getItem(this.KEY)); }
          catch (e) { return true; }
        }
        try { return (this._raw ? this._raw.get(this.KEY) : localStorage.getItem(this.KEY)) === this._claim; } catch (e) { return false; }
      },

      // Every write of game data passes here first.
      blocks(key) {
        if (key === this.KEY || typeof key !== 'string' || !key.startsWith('globerun_')) return false;
        return !this.canWrite();
      },
      canWrite() { return this.check() && !this._claimFailed && !(typeof SaveStore !== 'undefined' && SaveStore.readOnly); },

      // Writes are gated where they happen, so no module can write from a tab
      // that is no longer the owner, however the write was scheduled.
      _install(storage) {
        if (!storage || this._raw) return;
        const self = this;
        const proto = (typeof Storage !== 'undefined' && storage instanceof Storage) ? Storage.prototype : null;
        const host = proto || storage;
        const set = host.setItem, rem = host.removeItem;
        this._raw = { get: (k) => storage.getItem(k), set: (k, v) => set.call(storage, k, v) };
        host.setItem = function (k, v) { if (this === storage && self.blocks(k)) return; return set.call(this, k, v); };
        host.removeItem = function (k) { if (this === storage && self.blocks(k)) return; return rem.call(this, k); };
      },

      start() {
        if (this.id || this._claimFailed) return;
        // A page the browser preloads in the background (typing the address, hovering a link)
        // must not take the save from the tab being played; it claims it once it is shown.
        if (typeof document !== 'undefined' && document.prerendering) {
          document.addEventListener('prerenderingchange', () => this.start(), { once: true });
          return;
        }
        try {
          this._install(localStorage);
          this.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
          this._claim = JSON.stringify({ id: this.id, at: Date.now() });
          this._raw.set(this.KEY, this._claim);
          if (this._raw.get(this.KEY) !== this._claim) throw new Error('tab claim not stored');
          this._claimFailed = false;
        } catch (e) {
          // A quota/security failure can leave the other tab's claim intact
          // while writes to existing keys still work. Never treat a failed
          // claim as the pre-boot, unrestricted state.
          this.id = null; this._claimFailed = true;
        }
        window.addEventListener('storage', (e) => { if (!e || e.key === this.KEY || e.key == null) this.check(); });
        // A tab back from the background or the back/forward cache checks at once.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') this.check(); });
        window.addEventListener('pageshow', () => this.check());
        window.addEventListener('focus', () => this.check());
      },
      // Capture the actual stored game data before any later module reads it.
      // Do not include the ownership claim itself; claiming is not progress.
      _snapshot() {
        try {
          const entries = [];
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('globerun_') && key !== this.KEY) entries.push([key, localStorage.getItem(key)]);
          }
          return JSON.stringify(entries.sort((a, b) => a[0].localeCompare(b[0])));
        } catch (e) { return null; }
      },
      captureBootSnapshot() {
        try { this._install(localStorage); } catch (e) {}
        this._bootSnapshot = this._snapshot();
      },

      // Boot is also an ownership boundary. A preloaded page has already read
      // game data, but the live tab might have changed it before activation.
      // Reload on activation to take a fresh snapshot, without claiming or
      // allowing game-data writes while the page is only being preloaded.
      prepareBoot() {
        if (this.inactive) return false;
        if (typeof document !== 'undefined' && document.prerendering) {
          this._awaitActivation = true;
          document.addEventListener('prerenderingchange', () => this.takeOver(), { once: true });
          return false;
        }
        if (!this.check()) return false;
        this.start();
        if (!this.check()) return false;
        // Script evaluation pins the tour before the load event; the previous
        // owner can replace that tour in the meantime. Reload rather than label
        // the stale in-memory modules and records with the new tour's ID.
        const changed = this._bootSnapshot !== null && this._bootSnapshot !== this._snapshot();
        if (changed || (typeof CloudSave !== 'undefined' && CloudSave.newGameAt != null && CloudSave.newGameAt !== CloudSave._localNewGame())) {
          this._awaitActivation = true;
          this.takeOver();
          return false;
        }
        this._bootSnapshot = null;
        if (this._claimFailed && typeof CloudSave !== 'undefined') CloudSave._toast(app.lang === 'en'
          ? 'Cannot claim the save. Play without saving, or reload when storage is available.'
          : '저장 권한을 얻지 못했어요. 저장 없이 플레이하거나 저장 공간을 확인하고 다시 실행하세요.');
        return true;
      },
      // The storage event is asynchronous. Check actual ownership before any
      // frame, scoped callback or write, even if the notification is still queued.
      check() {
        if (this._awaitActivation || (typeof document !== 'undefined' && document.prerendering)) return false;
        if (!this.inactive && !this.owns()) this.deactivate();
        return !this.inactive;
      },

      deactivate() {
        if (this.inactive) return;
        this.inactive = true;
        const quiet = (fn) => { try { fn(); } catch (e) {} };
        quiet(() => DrivingInput.reset());
        quiet(() => { if (SoundStudio.ctx) SoundStudio.ctx.suspend().catch(() => {}); });
        quiet(() => HQVoice.stop());
        quiet(() => SoundStudio.stopRunVoice(true));
        quiet(() => ItemRoulette.reset());
        quiet(() => WinClips.stop());
        quiet(() => this._notice());
        // Leave the game entirely: whatever the old page still had scheduled dies with it.
        // Without a verified standby marker the reload could boot and take the
        // save back. Keep this inactive page if a write throws or is ignored.
        quiet(() => {
          sessionStorage.setItem(this.STANDBY_FLAG, '1');
          this._standbyPending = true;
          if (sessionStorage.getItem(this.STANDBY_FLAG) !== '1') { this._standbyPending = false; return; }
          location.reload();
        });
      },
      // An explicit takeover must also finish consuming any outstanding
      // marker, or the reload would only open another standby page.
      takeOver() {
        if (!this._clearStandbyRequest()) return;
        try { location.reload(); } catch (e) {}
      },

      _notice() {
        if (typeof document === 'undefined' || !document.createElement || !document.body) return;
        if (document.getElementById && document.getElementById('tabLockNotice')) return;
        const en = this._en();
        const el = document.createElement('div');
        el.id = 'tabLockNotice';
        el.setAttribute && el.setAttribute('role', 'alertdialog');
        if (el.style) el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,10,24,0.94);color:#f8fafc;text-align:center;touch-action:none;';
        el.innerHTML = `<div style="max-width:360px">
          <div style="font-size:40px;line-height:1">🌍</div>
          <div style="margin-top:12px;font-size:18px;font-weight:800">${en ? 'GlobeRun is open in another tab' : '다른 탭에서 GlobeRun을 하고 있어요'}</div>
          <div style="margin-top:8px;font-size:14px;opacity:0.8">${en ? 'Only one tab can play and save at a time. Progress made in the other tab is kept.' : '한 번에 한 탭에서만 플레이하고 저장할 수 있어요. 다른 탭에서 한 진행은 그대로 남아요.'}</div>
          <button type="button" id="tabLockTakeOver" style="margin-top:18px;padding:12px 22px;border:0;border-radius:999px;background:#facc15;color:#111827;font-size:16px;font-weight:800;cursor:pointer">${en ? 'Play here' : '여기서 계속하기'}</button>
        </div>`;
        document.body.appendChild(el);
        const btn = el.querySelector && el.querySelector('#tabLockTakeOver');
        if (btn) btn.addEventListener('click', Gate.ungated('the standby page has no save to own until it takes over', () => this.takeOver()));
        else el.onclick = Gate.ungated('the standby page has no save to own until it takes over', () => this.takeOver());
      }
    };

    // -------------------------------------------------------------------------
    // Work that finishes later (a timer, a load, a decoded sound, a server reply)
    // belongs to the tour and the run it was started in. TourScope hands out a
    // ticket when the work starts. A new run voids the run tickets and cancels
    // the run timers; a new tour voids everything and also runs the resets that
    // modules registered for state that lives for one tour only (onReset).
    // ALL delayed work goes through TourScope and declares how long it may live:
    //   'run'   ends with the run (dive, retry, flight on, back to the globe)
    //   'tour'  ends with the tour (New Game, the new tour after the ending, a newer tour from the cloud)
    //   'page'  lives as long as the page (title screen, toasts, reload timers)
    // later() replaces setTimeout, every() replaces setInterval, bind() wraps a
    // promise callback, cancel() clears any of them. Every callback also passes
    // Gate.callback(). A test allows no bare setTimeout/setInterval anywhere
    // else (only network-abort deadlines and Promise.race timeouts).
    // -------------------------------------------------------------------------
    const TourScope = {
      tour: 0, run: 0, _timers: new Map(), _awaits: new Map(), _resets: [], _runResets: [], _runEffects: new Map(),
      _tourId() { return typeof currentTourId === 'function' ? currentTourId() : 0; },
      ticket(scope = 'tour') {
        this._scope(scope);
        if (scope === 'page') return { page: true };
        return { tour: this.tour, run: scope === 'run' ? this.run : null, id: this._tourId() };
      },
      valid(t) {
        if (!t) return false;
        if (t.page) return Gate.callback();
        return t.tour === this.tour && (t.run == null || t.run === this.run) && t.id === this._tourId()
          && Gate.callback();
      },
      _scope(scope) {
        if (scope !== 'run' && scope !== 'tour' && scope !== 'page') throw new Error('TourScope: scope must be run, tour or page');
        return scope;
      },
      later(fn, ms, scope = 'tour') {
        const t = this.ticket(scope);
        const h = setTimeout(() => { if (this._timers.delete(h) && this.valid(t)) fn(); }, ms);
        this._timers.set(h, scope);
        return h;
      },
      // A repeating timer with a lifetime (in place of setInterval). It stops itself once its
      // scope has ended, or when cancelled, also from inside its own callback.
      every(fn, ms, scope = 'tour') {
        const t = this.ticket(scope);
        const handle = { id: null, dead: false };
        const step = () => {
          this._timers.delete(handle);
          if (handle.dead || !this.valid(t)) return;
          fn();
          // The callback itself may advance the run or tour.
          if (handle.dead || !this.valid(t)) return;
          handle.id = setTimeout(step, ms); this._timers.set(handle, scope);
        };
        handle.id = setTimeout(step, ms); this._timers.set(handle, scope);
        return handle;
      },
      cancel(h) {
        if (h == null) return;
        if (typeof h === 'object' && 'dead' in h) { h.dead = true; clearTimeout(h.id); } else clearTimeout(h);
        this._timers.delete(h);
      },
      bind(fn, scope = 'tour') { const t = this.ticket(scope); return (...args) => (this.valid(t) ? fn(...args) : undefined); },
      // An async flow that goes on after a wait (a pause, a load, a clip) goes on only while the
      // scope it started in is current and its own condition still holds. Every await of the flow
      // goes through its task, so no step can be left without the check:
      //   const task = TourScope.task('run', () => this.active);
      //   await task.wait(700); const clip = await task.until(WinClips.get(id));
      // Once the flow is stale, until() and wait() reject with TourScope.ENDED: nothing after them
      // runs. A flow whose caller must not treat that as a failure catches it with TourScope.ended(e).
      ENDED: Object.freeze({ ended: true, message: 'TourScope: this flow outlived its scope' }),
      ended(e) { return e === this.ENDED; },
      task(scope = 'run', still = () => true) {
        const t = this.ticket(scope);
        const valid = () => this.valid(t) && !!still();
        // A boundary must settle pending awaits now, even if the old asset
        // request never returns. Settle the waiter rather than abort the underlying I/O:
        // other consumers may share its promise, and late rejection is handled.
        // Optional deadline shares the task lifetime too. Supply a fallback
        // for optional data; otherwise a timed-out operation fails normally.
        const until = (p, release = () => {}, deadline = null) => new Promise((resolve, reject) => {
          let settled = false, timer;
          const finish = (ok, value) => {
            if (settled) return;
            settled = true;
            this._awaits.delete(end);
            if (timer != null) clearTimeout(timer);
            try { release(); }
            catch (e) {
              // Preserve the original rejection and let the other owners drain.
              if (ok) { reject(e); return; }
              console.warn('[TourScope] cleanup failed', e);
            }
            if (ok) resolve(value); else reject(value);
          };
          const end = () => finish(false, this.ENDED);
          this._awaits.set(end, scope);
          if (deadline) timer = setTimeout(() => {
            if (!valid()) end();
            else if ('fallback' in deadline) finish(true, deadline.fallback);
            else finish(false, new Error('slow'));
          }, deadline.ms);
          // Observe the original promise even when already ended, so a
          // late network rejection cannot become an unhandled rejection.
          (async () => {
            try { const v = await p; if (!settled) { if (valid()) finish(true, v); else end(); } }
            catch (e) { if (!settled) finish(false, valid() ? e : this.ENDED); }
          })();
          if (!valid()) end();
        });
        const wait = (ms) => {
          let timer;
          return until(new Promise((res) => { timer = setTimeout(res, ms); }), () => clearTimeout(timer));
        };
        return { valid, until, wait };
      },
      // A visible run-owned effect has both an expiry and an immediate release.
      // Key by the actual element/resource, so refreshing or sharing a HUD
      // replaces its old expiry even within the same run. A null duration
      // keeps it until an explicit release or the run boundary.
      runEffect(key, release, ms = null) {
        const old = this._runEffects.get(key);
        if (old) this.cancel(old.timer);
        const effect = { release, timer: null };
        this._runEffects.set(key, effect);
        if (ms != null) effect.timer = this.later(() => {
          if (this._runEffects.get(key) === effect) this.releaseRunEffect(key);
        }, ms, 'run');
      },
      releaseRunEffect(key) {
        const effect = this._runEffects.get(key);
        if (!effect) return;
        this._runEffects.delete(key);
        this.cancel(effect.timer);
        effect.release();
      },
      onReset(fn) { this._resets.push(fn); },
      // Resources that cannot be cancelled by clearing a timeout (playing
      // audio, pending decodes, etc.) are released with the same run boundary.
      onRunReset(fn) { this._runResets.push(fn); },
      // Detach the old effects before invoking any user cleanup. A release
      // may immediately register a new waiter or reuse the very same HUD key.
      _advance(all) {
        if (all) this.tour++;
        this.run++;
        const ends = scope => scope === 'run' || (all && scope === 'tour');
        const effects = this._runEffects;
        this._runEffects = new Map();
        for (const [h, scope] of this._timers) if (ends(scope)) this.cancel(h);
        for (const [end, scope] of [...this._awaits]) if (ends(scope)) end();
        for (const effect of effects.values()) {
          try { effect.release(); } catch (e) { console.warn('[TourScope] effect release failed', e); }
        }
        this._runResets.forEach(fn => { try { fn(all); } catch (e) { console.warn('[TourScope] run reset failed', e); } });
      },
      newRun() { this._advance(false); },
      newTour() {
        this._advance(true);
        this._resets.forEach((fn) => { try { fn(); } catch (e) { console.warn('[TourScope] reset failed', e); } });
      }
    };

    // -------------------------------------------------------------------------
    // GATE. Every way work enters the game asks here, and only here, whether it
    // may run:
    //   frame()     a game-loop frame (simulation, clocks, transitions, auto-advance)
    //   interact()  a user action, including menus that must work while paused
    //   press()     a gameplay input effect (including a dash on release)
    //   callback()  a TourScope timer or promise callback (after its ticket matched)
    //   write()     a write of game data (localStorage, cloud, clips)
    // Each is built from the same named conditions. A new condition is added once,
    // here, and every entry that needs it gets it; the matrix test in
    // tools/qa/gameplay_input.cjs checks that each condition stops exactly the
    // entries it should, and a guard test keeps the conditions from being
    // re-checked piecemeal elsewhere.
    // -------------------------------------------------------------------------
    const Gate = {
      nativeActive: true,   // the Android app is in front (Capacitor appStateChange)
      // ---- conditions ----
      owner() { return typeof TabLock === 'undefined' || TabLock.check(); },
      healthy() { return !(typeof FrameGuard !== 'undefined' && FrameGuard.stuck); },
      graphics() { return !(typeof GfxTrouble !== 'undefined' && GfxTrouble.lost); },
      foreground() { return !(typeof document !== 'undefined' && document.hidden) && this.nativeActive; },
      unpaused() { return !app.paused; },
      // The first-chase card owns confirmation input, not driving input.
      playInput() { return !(typeof ChaseBrief !== 'undefined' && ChaseBrief.open); },
      // The scene on screen still belongs to the current tour. An old one is sent back (or
      // left to unwind its load) by abandonStaleRun, which reports whether it was old.
      currentScene() { return typeof abandonStaleRun !== 'function' || !abandonStaleRun(); },
      // ---- entries ----
      frame() { return this.healthy() && this.owner() && this.graphics() && this.foreground() && this.currentScene(); },
      interact() { return this.frame(); },   // same scene/foreground ownership; menus may be paused
      press() { return this.interact() && this.unpaused() && this.playInput(); },
      // All gameplay and menu click/press listeners use the same admission as
      // the main key handler, including while paused. Only the TabLock takeover
      // and GfxTrouble recovery controls bypass this gate. Keep the wrapped
      // identity for removal.
      onInput(fn) { return (...args) => { if (this.interact()) return fn(...args); }; },
      // The few press handlers that must work while the game itself is not admitted: taking
      // over the save on a standby page, reloading after the graphics were lost. The reason is
      // required and kept in the code; a test allows no other unadmitted press listener.
      ungated(reason, fn) {
        if (typeof reason !== 'string' || reason.length < 12) throw new Error('Gate.ungated: give the reason');
        return fn;
      },
      callback() { return this.healthy() && this.owner(); },
      write() { return typeof TabLock === 'undefined' || TabLock.canWrite(); }
    };

    // The copy of the save that is known to be on the disk.
    //
    // localStorage answers from memory. The browser writes it to the disk later (Chromium: seconds, up to a
    // minute when writes are frequent) and tells the page nothing when that fails, a full disk included. A value
    // that was written and read back is therefore not yet safe: a game killed right after a win started again
    // without the win. So every change of the save is followed by one record here that holds all of it, and a start
    // that finds a newer record here than in localStorage puts it back first.
    //
    // The record is a file of the Cache storage, chosen by trial on a real full disk (2027-01; durability.py
    // together): it reports a write that fails, a finished write survives the kill, and a failed one harms nothing
    // else. IndexedDB does not pass: once a write has failed for lack of room, later ones report success and the
    // next start of the browser drops them and the older records with them. Two files are written in turn, so the
    // last good one is never the one being written.
    //
    // The order of two copies is the stamp SEQ, kept in localStorage beside the data and in the record. It grows
    // with every batch of changes, by the clock but never backwards. SaveStore stays the only one who reads and
    // writes values; this module knows nothing of what is in them.
    const SaveVault = {
      // Not globerun-...: the service worker deletes every cache of that name but its own.
      BOX: 'hersoft-globerun-save', SEQ: 'globerun_vault_seq', DEADLINE: 4000,
      // wait: start-up has not compared the copies yet, nothing may be written over the record.
      // on: each change is copied.
      // blind: the record could not be read (the disk is full): asked again until it can be.
      // off: no answer, or a newer record found too late for this page.
      // Without having seen the record nothing is stamped: this page may itself be the older copy, and a fresh
      // stamp would make it win over the good record at the next start. That start joins the two instead.
      state: typeof caches === 'undefined' || typeof Response === 'undefined' ? 'none' : 'wait',
      _box: null, _turn: 0, _seq: 0, _dirty: false, _busy: false, _failed: 0, _slow: 0,

      _file(n) { return '/__globerun-save/' + n; },
      // The newer of the two records that are whole, or null. Throws if the storage cannot be read.
      async _read() {
        const task = TourScope.task('page');
        this._box = this._box || await task.until(caches.open(this.BOX));
        let best = null;
        for (const n of [0, 1]) {
          const file = await task.until(this._box.match(this._file(n)));
          const text = file ? await task.until(file.text()) : '';
          let found = null;
          try { found = JSON.parse(text); } catch (e) {}
          if (this._seqOf(found) > this._seqOf(best)) { best = found; this._turn = 1 - n; }
        }
        return best;
      },
      // True once the record is a file on the disk. Nothing is awaited before the write itself starts: a game
      // that has just stopped gets this far and no further.
      async _write(record) {
        const task = TourScope.task('page');
        try {
          await task.until(this._box.put(this._file(this._turn), new Response(JSON.stringify(record))));
          this._turn = 1 - this._turn;
          return true;
        } catch (e) { return false; }
      },

      _stored() {
        let n = 0;
        try { n = Number(localStorage.getItem(this.SEQ)); } catch (e) {}
        return this._usable(n) ? n : 0;
      },
      // A damaged stamp at the end of the number range could never be followed by a newer one.
      _usable(n) { return Number.isSafeInteger(n) && n > 0 && n < Number.MAX_SAFE_INTEGER / 2; },
      _stamp() {
        try {
          this._seq = Math.max(Date.now(), this._stored() + 1, this._seq + 1);
          localStorage.setItem(this.SEQ, String(this._seq));
        } catch (e) {}   // the record still carries the new stamp
      },
      // The whole save as it stands. The tab claim is no progress, and the backup is made again at every start.
      _collect() {
        const data = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('globerun_') && !this._skips(k)) data[k] = localStorage.getItem(k);
        }
        return data;
      },
      _skips(key) { return key === this.SEQ || key === TabLock.KEY || key === SaveStore.BACKUP; },

      // SaveStore changed a stored value. All changes of one moment (a win writes some twenty) go into one record.
      touch(key) {
        if (this.state === 'none' || this._skips(key) || this._dirty) return;
        this._dirty = true;
        if (this.state === 'on') this._queue();
      },
      _queue() {
        this._stamp();
        // Not a TourScope callback on purpose: this is not game work, and the last save of a game that has
        // just stopped (FrameGuard) must still reach the disk. Ownership is asked in _put.
        queueMicrotask(() => this._put());
      },
      async _put() {
        const task = TourScope.task('page');
        while (this.state === 'on' && this._dirty && !this._busy && TabLock.canWrite()) {
          let record;
          try { record = { seq: this._seq, data: this._collect() }; } catch (e) { return; }
          this._dirty = false; this._busy = true;
          let ok = false;
          try { ok = await task.until(this._write(record)); } catch (e) {}   // the page is over: another tab has the save
          this._busy = false; this._slow = 0;
          this._failed = ok ? 0 : this._failed + 1;
          if (!ok) { this._dirty = true; return; }   // tried again by settled()
        }                                            // and once more if the save changed meanwhile
      },
      // Whether what was saved is on the disk, asked every two seconds (CloudSave.update), which also tries a
      // failed copy again. One failure may pass; two in a row, or a copy that hangs, is a save that does not work.
      settled() {
        if (this.state === 'blind') this._look();
        else if (this.state !== 'on') return true;
        else if (this._busy) this._slow++;
        else this._put();
        return this._failed < 2 && this._slow < 5;
      },

      // At start-up, once this tab owns the save: true if a newer copy was put back and the page must start over
      // (the modules have already read the old values).
      pending() { return this.state === 'wait'; },
      async recover() {
        const task = TourScope.task('page');
        let found = null;
        try { found = await task.until(this._read(), () => {}, { ms: this.DEADLINE, fallback: this }); }
        catch (e) { if (TourScope.ended(e)) throw e; this._failed = 1; this.state = 'blind'; return false; }
        if (found === this) { this.state = 'off'; return false; }   // no answer in time
        this.state = 'on';
        return this._compare(found);
      },
      _seqOf(found) { return found && this._usable(found.seq) && found.data && typeof found.data === 'object' ? found.seq : 0; },
      async _look() {
        if (this._busy) return;
        const task = TourScope.task('page');
        this._busy = true;
        try {
          const found = await task.until(this._read());
          this._failed = 0;
          if (this._seqOf(found) > this._stored()) this.state = 'off';
          else { this.state = 'on'; this._busy = false; this._follow(found); }
        } catch (e) { this._failed++; }
        this._busy = false;
      },
      // The record is not newer than this page: from now on it follows the page.
      _follow(found) {
        this._seq = this._stored();
        let same = false;
        try { same = this._seqOf(found) === this._seq && JSON.stringify(found.data) === JSON.stringify(this._collect()); } catch (e) {}
        if (same) { this._dirty = false; return; }
        this._dirty = true;
        this._queue();
      },
      _compare(found) {
        if (!TabLock.canWrite()) { this.state = 'off'; return false; }
        if (this._seqOf(found) <= this._stored() || this._tour(found.data) < this._tour(this._collect())) { this._follow(found); return false; }
        if (this._restore(found)) return true;
        // Half put back: nothing may be built on it or written over the good record. The next start tries again.
        this.state = 'off';
        SaveStore.recoveryFailed();
        return false;
      },
      _tour(data) { try { return SaveStore.tourId(data[SaveStore.TOUR] ?? null); } catch (e) { return 0; } },
      _restore(found) {
        try {
          const io = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), remove: (k) => localStorage.removeItem(k) };
          const here = this._collect(), same = this._tour(here) === this._tour(found.data);
          for (const k of Object.keys(here)) if (!(k in found.data) && !(same && SaveStore.unites(k))) SaveStore._replace(io, k, null);
          for (const [k, v] of Object.entries(found.data)) {
            if (!k.startsWith('globerun_') || this._skips(k) || typeof v !== 'string') continue;
            SaveStore._replace(io, k, same && SaveStore.unites(k) ? SaveStore.united(k, v, here[k]) : v);
          }
          SaveStore._replace(io, this.SEQ, String(found.seq));   // last: until then the record stays the newer one
          return true;
        } catch (e) { return false; }
      }
    };

    // -------------------------------------------------------------------------
    // SaveStore: the version of the saved game and its safety net, settled once at load,
    // before any module reads its data.
    // - Version: the save carries the version of the format it was written in
    //   (globerun_save_v). Saves made before the stamp are version 1. An older save is
    //   brought up to date by MIGRATIONS, one step at a time, in order. A save written by
    //   a newer version of the game (an old cached copy opened after an update) is never
    //   changed here: the game runs but writes nothing (TabLock.canWrite is false) and says so.
    // - Backup: the save the game opened with is kept (globerun_save_backup). A value that
    //   no longer parses or holds the declared container is put back from it. Tour data
    //   is restored only from the same tour; lifetime data may survive a tour change.
    //   A missing value is never filled in: New Game removes values on purpose.
    // - Cloud: the cloud copy carries the same version. A newer one is not merged; an older
    //   one is upgraded by CLOUD_MIGRATIONS before it is merged.
    // To change the format of saved data, raise VERSION and add the step to both tables.
    // -------------------------------------------------------------------------
    const SaveStore = {
      VERSION: 2, KEY: 'globerun_save_v', BACKUP: 'globerun_save_backup', TOUR: 'globerun_newgame_at',
      RESET: 'globerun_tour_reset_v1', MAX_BACKUP: 1500000,
      // n: (store) => void — upgrades a save from version n - 1 to n. store has get, set and remove.
      MIGRATIONS: {
        2: (io) => {
          const raw = io.get('globerun_parts_v1');
          if (raw == null) return;
          const next = JSON.stringify(SaveStore.partsByMount(JSON.parse(raw)));
          if (next !== raw) io.set('globerun_parts_v1', next);
        }
      },
      // Version 2: engine, armor and ram levels belong to one mount (a number each until then, worn by all).
      // What was bought goes to the mount whose core was built up the most, the car if none was: the local
      // and the cloud copy of one tour come to the same mount, so nothing is paid for twice.
      partsByMount(old) {
        if (!old || typeof old !== 'object' || Array.isArray(old)) return old;
        const core = old.core && typeof old.core === 'object' ? old.core : {}, ids = ['car', 'bike', 'hippo', 'dino'];
        const to = ids.reduce((a, b) => ((Number(core[b]) || 0) > (Number(core[a]) || 0) ? b : a));
        const out = Object.assign({}, old);
        ['engine', 'body', 'ram'].forEach((k) => { if (old[k] !== undefined && (typeof old[k] !== 'object' || old[k] === null)) out[k] = { [to]: old[k] }; });
        return out;
      },
      // n: (doc) => doc — the same for a cloud copy.
      CLOUD_MIGRATIONS: { 2: (doc) => (doc.parts ? Object.assign({}, doc, { parts: SaveStore.partsByMount(doc.parts) }) : doc) },
      readOnly: false, stored: null, repaired: [], _told: false, _recoveryPending: false,

      // Every key the game stores, declared once. Nothing else in the game names a storage key that
      // is not here (a guard test checks it).
      //   scope  tour: belongs to one tour; read only while this tab's tour is current and written
      //                only by a tab that is not stale. life: kept across tours. device: settings and
      //                one-time flags of this device.
      //   kind   json: an object (or shape: 'array') read and written through SaveStore with the owner's join.
      //          text: a plain string or number the owner reads and writes itself.
      //   carry  fields of a tour value that are lifetime records, not the tour's own state.
      //   newTour remove: resetProgressForNewGame removes it; otherwise its owner resets it (or it stays).
      //   merge  union: its join keeps everything valid from every source, in any order (a win, a
      //          purchase, a trophy is never lost to another tab or device). Other json keys keep
      //          an order or a first choice (the tour log's city order, the difficulty picked first).
      //   retryEarned: a monotone, cloud-backed earned value may be buffered in memory on a
      //                failed checked write. Never queue a purchase or an ordered/prunable log.
      //   retryLatest: the current mixed-scope mode snapshot has a first-choice join.
      //                Prefer the latest snapshot, retaining monotone marks from earlier
      //                attempts and the cache. Never replay an old choice across tours.
      //   retryLocal: a local-only lifetime union uses the same checked join/retry.
      //               Its owner may project the joined result to the existing storage cap.
      //   retryText: checked text writes, with the fastest time, completion or latest choice winning.
      //   cloudText: the text value is also carried by the cloud payload. An acknowledged
      //              cloud write may satisfy an explicit save even if its local cache failed.
      // Every key also says how a write that fails is tried again: one of the retry rules below, or
      // retryOwn naming the module that keeps and repeats it itself (Journey and TourStory queue their
      // own, SaveStore journals a tour reset and its own records, TabLock claims again,
      // SaveVault stamps every batch anew).
      SCHEMA: {
        globerun_cleared_v7:       { scope: 'tour', kind: 'json', newTour: 'remove', owner: 'progress', merge: 'union', retryEarned: true },
        globerun_stars_v1:         { scope: 'tour', kind: 'json', newTour: 'remove', owner: 'progress', merge: 'union', retryEarned: true },
        globerun_special_v1:       { scope: 'tour', kind: 'json', newTour: 'remove', owner: 'SpecialStages', merge: 'union', retryEarned: true },
        globerun_parts_v1:         { scope: 'tour', kind: 'json', newTour: 'remove', owner: 'Parts', merge: 'union', retryEarned: true },
        globerun_story_v1:         { scope: 'tour', kind: 'json', newTour: 'remove', owner: 'Story', merge: 'union', retryEarned: true },
        globerun_journey_v1:       { scope: 'tour', kind: 'json', owner: 'Journey', retryOwn: 'Journey' },
        globerun_tourstory_v1:     { scope: 'tour', kind: 'json', shape: 'array', owner: 'TourStory', retryOwn: 'TourStory' },
        // The difficulty of the tour; its lifetime clear counts are carried across tours by GameMode.
        globerun_mode_v1:          { scope: 'tour', kind: 'json', carry: ['cleared'], owner: 'GameMode', retryLatest: true },
        globerun_locked_next_v8:   { scope: 'tour', kind: 'text', newTour: 'remove', retryText: 'latest', cloudText: true },
        globerun_garage_hint:      { scope: 'tour', kind: 'text', newTour: 'remove', retryText: 'completed' },
        globerun_boss_records_v7:  { scope: 'life', kind: 'json', owner: 'progress', merge: 'union', retryEarned: true },
        globerun_trophy_witness_v1: { scope: 'life', kind: 'json', owner: 'Trophies', merge: 'union', retryEarned: true },
        globerun_trophies_v1:      { scope: 'life', kind: 'json', owner: 'Trophies', merge: 'union', retryEarned: true },
        globerun_pace_v1:          { scope: 'life', kind: 'json', owner: 'PaceBook', merge: 'union', retryLocal: true },
        globerun_hints:            { scope: 'life', kind: 'json', owner: 'FirstRun', merge: 'union', retryLocal: true },
        globerun_newgame_at:       { scope: 'life', kind: 'text', retryOwn: 'SaveStore' },
        globerun_clears:           { scope: 'life', kind: 'text', retryOwn: 'SaveStore' },
        globerun_training_best:    { scope: 'life', kind: 'text', retryText: 'best' },
        globerun_training_v1:      { scope: 'life', kind: 'text', retryText: 'completed', cloudText: true },
        globerun_coach_v1:         { scope: 'life', kind: 'text', retryText: 'latest' },
        globerun_first_guide_v1:   { scope: 'life', kind: 'text', retryText: 'latest' },
        globerun_chase_brief_v1:   { scope: 'life', kind: 'text', retryText: 'latest' },
        globerun_lang_v6:          { scope: 'device', kind: 'text', retryText: 'latest' },
        globerun_gfx_tier:         { scope: 'device', kind: 'text', retryText: 'latest' },
        globerun_comfort_v1:       { scope: 'device', kind: 'text', retryText: 'latest' },
        globerun_autofly:          { scope: 'device', kind: 'text', retryText: 'latest' },
        globerun_autogas:          { scope: 'device', kind: 'text', retryText: 'latest' },
        // SaveStore's and TabLock's own records
        globerun_save_v:           { scope: 'device', kind: 'text', retryOwn: 'SaveStore' },
        globerun_save_backup:      { scope: 'device', kind: 'text', retryOwn: 'SaveStore' },
        globerun_tour_reset_v1:    { scope: 'device', kind: 'text', retryOwn: 'SaveStore' },
        globerun_tab_owner:        { scope: 'device', kind: 'text', retryOwn: 'TabLock' },
        globerun_vault_seq:        { scope: 'device', kind: 'text', retryOwn: 'SaveVault' }
      },
      // Shared persisted difficulty vocabulary for the mode record and final receipt.
      MODE_IDS: ['easy', 'normal', 'hard'],
      _joins: {}, _writeProjections: {}, _pendingWrites: new Map(),
      // The owner of a json key gives its join: it takes any number of sources (its live state, the
      // stored copy, a cloud copy), any of which may be missing or malformed, and returns one valid
      // value. It never throws, drops what it cannot use without losing valid siblings, and joining
      // its own result again changes nothing. Laws checked for every key by save_and_controls.cjs.
      bind(key, join, projectWrite) {
        const d = this.SCHEMA[key];
        if (!d || d.kind !== 'json') throw new Error('SaveStore.bind: ' + key + ' is not a declared json key');
        this._joins[key] = join;
        // Keep the union itself lossless and subject to its join laws. A
        // bounded local owner's retention policy runs only at persistence.
        if (projectWrite) {
          if (!d.retryLocal) throw new Error('SaveStore.bind: projection requires retryLocal');
          this._writeProjections[key] = projectWrite;
        }
        return join;
      },
      join(key, ...sources) {
        const policy = this.SCHEMA[key].retryText;
        if (!policy) return this._joins[key](...sources);
        if (policy === 'completed') return sources.includes('1') ? '1' : null;
        if (policy === 'latest') return sources.find(v => v != null);
        // Keep the original stored string (including precision) on a tie.
        const times = sources.filter(v => Number.isFinite(Number(v)) && Number(v) > 0);
        return times.reduce((best, v) => best == null || Number(v) <= Number(best) ? v : best, null);
      },
      _retry(key) {
        const d = this.SCHEMA[key];
        return d.retryText || ((d.retryEarned || d.retryLatest || d.retryLocal) && this._joins[key]);
      },
      // A completed or skipped lesson is a lifetime fact, even after the
      // checked write succeeds and leaves the retry queue. A later read can
      // still fail between that write and the actual transaction snapshot.
      _trained: false,
      trainingComplete() {
        return this._trained || this.local('globerun_training_v1') === '1';
      },
      completeTraining() {
        const changed = !this.trainingComplete();
        this._trained = true;
        if (changed) this.write('globerun_training_v1', '1');
        this.write('globerun_coach_v1', '1');
        return changed;
      },
      // Training done on another device (the cloud copy). It is a lifetime fact, but the
      // free-ride lesson is this device's own: it is skipped only where this device's guide
      // has not started. A device that asked for the guide again (FirstGuide.again) or is in
      // its guided tour keeps its lesson, at every later merge or reload.
      adoptTraining() {
        const trained = this.local('globerun_training_v1'), guide = this.local('globerun_first_guide_v1');
        this._trained = true;
        if (trained === '1') return false;
        this.write('globerun_training_v1', '1');
        if (trained === null && guide === null) this.write('globerun_coach_v1', '1');
        return true;
      },
      // Both local and cloud copies use this numeric boundary. The existing
      // legacy-local migration allows malformed stored IDs as tour 0, but an
      // inaccessible key is not an absent or legacy value.
      tourId(value) {
        if (value == null) return 0;
        const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
        if (!Number.isSafeInteger(id) || id < 0 || id >= Number.MAX_SAFE_INTEGER) throw new Error('invalid_tour_id');
        return id;
      },
      localTourId() {
        let raw;
        try { raw = localStorage.getItem(this.TOUR); }
        catch (e) {
          // As with an incomplete boot repair, keep the cache and backup intact
          // until storage is available and a fresh boot can establish ownership.
          this._recoveryPending = this.readOnly = true;
          // Boot already shows this notice after the modules exist. If the
          // stamp became unreadable mid-game, warn instead of silently losing saves.
          try { if (CloudSave.newGameAt != null) this.notice(); } catch (err) {}
          throw e;
        }
        try { return this.tourId(raw); } catch (e) { return 0; } // legacy local stamp
      },
      // This tab's tour is still the stored one (before the tour is pinned, it is by definition).
      _onTour() {
        try {
          const local = this.localTourId();
          return typeof CloudSave === 'undefined' || (CloudSave.newGameAt ?? local) === local;
        } catch (e) { return false; }
      },
      // The stored value (parsed for JSON keys), whatever tour it belongs to:
      // null if missing or malformed, undefined if storage could not be read.
      peek(key) {
        let raw;
        try { raw = localStorage.getItem(key); } catch (e) { return undefined; }
        if (this.SCHEMA[key]?.kind === 'text') return raw ?? null;
        try { return raw == null ? null : JSON.parse(raw); } catch (e) { return null; }
      },
      // A different tour's key is unavailable, not an intentionally emptied
      // current-tour value. Non-union owners may retain current in-memory state.
      local(key) {
        const d = this.SCHEMA[key];
        if (d && d.scope === 'tour' && !this._onTour()) {
          // Mixed-scope records may retain only their declared lifetime
          // fields, even when the local tour ID cannot be established.
          return d.carry ? this.acrossTours(key, this.peek(key)) : undefined;
        }
        // A failed explicit forget starts a new union locally. Until the
        // checked removal/replacement succeeds, the old disk value must not
        // re-enter the owner's snapshot via a read.
        let pending = this._pendingWrites.get(key);
        if (pending && pending.tour !== null) {
          try {
            if (pending.tour !== this.localTourId()) pending = null;
          } catch (e) { return undefined; }
        }
        if (pending?.forget) return pending.value ?? null;
        if (pending && d.retryText) return this.join(key, pending.value, this.peek(key));
        return this.peek(key);
      },
      // Join the stored value with the given sources: the owner's state, a cloud copy.
      read(key, ...sources) { return this.join(key, ...sources, this.local(key)); },
      // Replacing and deleting have the same ownership boundary. When a
      // reset's tour-stamp write failed the stored ID can also be older, so
      // only equality (not merely "not stale") permits a tour mutation.
      _canMutate(d) {
        if (!Gate.write()) return false;
        return d && (d.scope !== 'tour' || (typeof CloudSave === 'undefined' || (!CloudSave.staleTab() && this._onTour())));
      },
      // Only confirmed progress may be retried. A speculative purchase
      // still joins the same durable and pending siblings, but a rejection
      // must leave any previously confirmed retry untouched.
      write(key, value, { confirmed = true } = {}) {
        const d = this.SCHEMA[key];
        if (!d) throw new Error('SaveStore.write: undeclared key ' + key);
        if (!this._canMutate(d)) return false;
        // A gated or unavailable storage adapter may ignore a write without
        // throwing. Use the same checked mutation as reset/boot recovery;
        // owners (notably Journey) may discard retry state on true.
        const retry = this._retry(key);
        let tour = null, pending, forget = false;
        if (retry) {
          try { if (d.scope === 'tour') tour = this.localTourId(); } catch (e) { return false; }
          pending = this._pendingWrites.get(key);
          if (pending && pending.tour !== tour) {
            this._pendingWrites.delete(key);
            pending = null;
          }
          forget = !!pending?.forget;
          // A mode snapshot includes an explicit, replaceable choice. The
          // latest choice takes precedence; union keys are order independent.
          value = d.retryLatest || d.retryText ? this.join(key, value, pending?.value) : this.join(key, pending?.value, value);
          // Re-read at the actual write boundary, not only on retry. A
          // failed earlier read in an owner may have omitted a valid sibling.
          // Never overwrite a value until it can be read and joined.
          const stored = this.peek(key);
          const project = this._writeProjections[key];
          if (stored === undefined) {
            if (project) value = project(value);
            if (confirmed) this._pendingWrites.set(key, { tour, value, forget });
            return false;
          }
          if (!forget) value = this.join(key, value, stored);
          if (project) value = project(value);
        }
        try {
          this._replace(this._io(), key, d.kind === 'json' ? JSON.stringify(value) : String(value), false);
          if (retry) this._pendingWrites.delete(key);
          return true;
        } catch (e) {
          if (retry && confirmed) this._pendingWrites.set(key, { tour, value: this.join(key, value), forget });
          return false;
        }
      },
      // Flush on recovery or at an explicit save boundary. A
      // late retry must not replace a record from another tab or tour.
      flushPending(deviceOnly = false) {
        let saved = true;
        for (const [key, pending] of this._pendingWrites) {
          const d = this.SCHEMA[key];
          // An option of this device (scope 'device') is retried, but never holds up signing out.
          if (deviceOnly && !d.retryLocal && (!d.retryText || d.cloudText || d.scope === 'device')) continue;
          if (pending.tour !== null) {
            let tour;
            try { tour = this.localTourId(); } catch (e) { saved = false; continue; }
            if (pending.tour !== tour) { this._pendingWrites.delete(key); continue; }
          }
          const ok = pending.forget && pending.value === undefined
            ? this.drop(key) : this.write(key, pending.value);
          if (!ok) saved = false;
        }
        return saved;
      },
      drop(key) {
        const d = this.SCHEMA[key];
        if (!this._canMutate(d)) return false;
        // The explicit forget supersedes any old buffered union, including
        // when storage silently ignores the removal. Retain the intent at
        // the same ownership boundary until a checked mutation succeeds.
        const retry = this._retry(key);
        let tour = null;
        try { if (retry && d.scope === 'tour') tour = this.localTourId(); } catch (e) { return false; }
        try {
          this._replace(this._io(), key, null, false);
          this._pendingWrites.delete(key);
          return true;
        } catch (e) {
          // Assignment to the existing entry also keeps flushPending's Map
          // iteration finite when a retry fails again.
          if (retry) this._pendingWrites.set(key, { tour, forget: true });
          return false;
        }
      },
      // The keys New Game removes.
      newTourKeys() { return Object.keys(this.SCHEMA).filter((k) => this.SCHEMA[k].newTour === 'remove'); },

      // A tour change is a multi-key operation. Its small write-ahead record
      // holds the *previous* cache until the new ID is the commit point.
      // Recovery and the exception path share the same rollback mechanism.
      _tourEntries() { return Object.entries(this.SCHEMA).filter(([, d]) => d.scope === 'tour'); },
      _replace(io, key, next, compareFirst = true) {
        // A regular owner may still write a temporarily unreadable key
        // (e.g. consuming an in-memory radio line); recovery must read
        // first. Both require readback before reporting durable success.
        if (compareFirst && (io.get(key) ?? null) === next) return;
        if (next === null) io.remove(key); else io.set(key, next);
        if ((io.get(key) ?? null) !== next) throw new Error('save write failed');
      },
      // Version changes are a durability boundary just like repair and reset.
      // Do not certify a new format until every migration write was read back.
      _migrate(io, from, to = this.VERSION) {
        const checked = {
          get: key => io.get(key),
          set: (key, value) => this._replace(io, key, String(value)),
          remove: key => this._replace(io, key, null)
        };
        for (let n = from + 1; n <= to; n++) if (this.MIGRATIONS[n]) this.MIGRATIONS[n](checked);
      },
      _recoverTourReset(io) {
        try {
          const raw = io.get(this.RESET);
          if (raw == null) return true;
          let journal;
          try { journal = JSON.parse(raw); } catch (e) {}
          const keys = this._tourEntries().map(([k]) => k);
          const stamp = v => v === null || (typeof v === 'string' && /^\d+$/.test(v) && Number.isSafeInteger(Number(v)));
          const valid = journal?.v === 1 && (journal.from === null || typeof journal.from === 'string')
            && stamp(journal.to) && journal.to !== null && journal.to !== journal.from
            && (!stamp(journal.from) || Number(journal.to) > Number(journal.from))
            && journal.old && Object.keys(journal.old).length === keys.length
            && keys.every(k => Object.prototype.hasOwnProperty.call(journal.old, k)
              && (journal.old[k] === null || typeof journal.old[k] === 'string'));
          // Only the uncommitted original tour may restore the saved values.
          // A committed (or subsequently replaced) tour never imports them.
          if (valid && (io.get(this.TOUR) ?? null) === journal.from) {
            for (const k of keys) this._replace(io, k, journal.old[k]);
          }
          this._replace(io, this.RESET, null);
          return true;
        } catch (e) { return false; }
      },
      beginTour(id, initial = {}) {
        if (!Gate.write()) return false;
        let io;
        try {
          io = this._io();
          this.localTourId();
          if (!this._recoverTourReset(io)) { this._recoveryPending = this.readOnly = true; return false; }
          const from = io.get(this.TOUR) ?? null, to = String(id);
          if (!Number.isSafeInteger(Number(to)) || Number(to) <= 0 || from === to) return false;
          const remove = new Set(this.newTourKeys()), entries = this._tourEntries();
          const old = Object.fromEntries(entries.map(([key]) => [key, io.get(key) ?? null]));
          const journal = JSON.stringify({ v: 1, from, to, old });
          // If there is no room for the rollback record, do not delete progress.
          if (journal.length > this.MAX_BACKUP) return false;
          this._replace(io, this.RESET, journal);
          for (const [key, d] of entries) {
            let next = null;
            if (!remove.has(key)) {
              if (d.carry) {
                let value = null;
                try { value = JSON.parse(old[key]); } catch (e) {}
                const kept = this.join(key, this.acrossTours(key, value), this.acrossTours(key, initial[key]));
                next = JSON.stringify(this.acrossTours(key, kept) || {});
              } else next = d.shape === 'array' ? '[]' : '{}';
            }
            this._replace(io, key, next);
          }
          this._replace(io, this.TOUR, to);
          // A cleanup failure cannot uncommit a fully written new tour.
          try { this._replace(io, this.RESET, null); } catch (e) {}
          return true;
        } catch (e) {
          // If storage remains unavailable, leave the rollback record for boot.
          if (io && !this._recoverTourReset(io)) this._recoveryPending = this.readOnly = true;
          return false;
        }
      },

      _io() {
        const ls = localStorage;
        // Every change of the stored save goes through here, so this is where the copy on the disk learns of it.
        return { get: (k) => ls.getItem(k), set: (k, v) => { ls.setItem(k, v); SaveVault.touch(k); }, remove: (k) => { ls.removeItem(k); SaveVault.touch(k); } };
      },
      // Two copies of one tour: a key with a union join loses nothing of either.
      unites(key) { return this.SCHEMA[key]?.merge === 'union'; },
      united(key, newer, older) {
        const read = (v) => { try { return JSON.parse(v); } catch (e) { return null; } };
        return older == null || older === newer ? newer : JSON.stringify(this.join(key, read(newer), read(older)));
      },
      // The copy on the disk was newer and could not be put back in full.
      recoveryFailed() { this._recoveryPending = this.readOnly = true; },
      // Game data: every globerun_ key except the tab claim, the backup and the version stamp.
      _keys() {
        const out = [], skip = [TabLock.KEY, this.BACKUP, this.RESET, this.KEY, SaveVault.SEQ];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('globerun_') && !skip.includes(k)) out.push(k);
        }
        return out.sort();
      },
      broken(v, previous, key) {
        if (typeof v !== 'string') return false;
        const t = v.trim();
        // A declared json key must hold JSON, whatever is left of it.
        const schema = key && this.SCHEMA[key];
        const declared = schema && schema.kind === 'json';
        if (!declared && t[0] !== '{' && t[0] !== '[') {
          // A damaged structured value may have lost even its opening brace.
          // A valid structured backup establishes the expected format, unlike
          // plain string preferences. It does not authorize cross-tour recovery.
          if (typeof previous !== 'string') return false;
          const p = previous.trim();
          if ((p[0] !== '{' && p[0] !== '[') || this.broken(previous)) return false;
        }
        try {
          const parsed = JSON.parse(t);
          if (!declared) return false;
          return schema.shape === 'array' ? !Array.isArray(parsed)
            : !parsed || typeof parsed !== 'object' || Array.isArray(parsed);
        } catch (e) { return true; }
      },
      // Only lifetime data may travel across a tour boundary (difficulty clear
      // counts are the mixed-scope exception). The owner's join validates fields.
      acrossTours(key, value) {
        const d = this.SCHEMA[key];
        if (d && d.scope === 'life') return value;
        if (!d?.carry || !value || typeof value !== 'object' || Array.isArray(value)) return null;
        const kept = Object.fromEntries(d.carry.filter(k => Object.prototype.hasOwnProperty.call(value, k)).map(k => [k, value[k]]));
        return Object.keys(kept).length ? kept : null;
      },
      _recover(key, previous, sameTour) {
        if (typeof previous !== 'string' || this.broken(previous, undefined, key)) return null;
        if (sameTour || this.SCHEMA[key]?.scope === 'life') return previous;
        const d = this.SCHEMA[key];
        if (!d?.carry) return null;
        const kept = this.acrossTours(key, JSON.parse(previous));
        return kept === null ? null : JSON.stringify(kept);
      },
      _backup() {
        // A failed storage read must abort recovery, not be confused with a
        // missing or malformed backup which cannot supply a repair.
        const raw = this._io().get(this.BACKUP);
        try {
          const b = JSON.parse(raw);
          return b && typeof b === 'object' && b.data && typeof b.data === 'object' && !(b.v > this.VERSION) ? b : null;
        } catch (e) { return null; }
      },

      // A backup can be older than the current cache, e.g. when the
      // post-migration backup write ran out of space. Upgrade an in-memory
      // copy to the cache's version before restoring any of its values.
      // Never publish the backup itself until the whole boot has settled.
      _backupForVersion(b, version) {
        if (!b) return null;
        const from = Number(b.v) > 0 ? Number(b.v) : 1;
        if (from >= version) return b;
        const data = Object.assign({}, b.data);
        const io = {
          get: key => typeof data[key] === 'string' && !this.broken(data[key], undefined, key) ? data[key] : null,
          set: (key, value) => { data[key] = value; },
          remove: key => { delete data[key]; }
        };
        this._migrate(io, from, version);
        return Object.assign({}, b, { v: version, data });
      },

      open() {
        this.readOnly = false; this._recoveryPending = false; this.repaired = [];
        try {
          const io = this._io();
          const raw = parseInt(io.get(this.KEY), 10);
          this.stored = Number.isFinite(raw) && raw > 0 ? raw : (this._keys().length ? 1 : this.VERSION);
          if (this.stored > this.VERSION) { this.readOnly = true; return this; }
          if (!TabLock.canWrite()) return this;   // a page being preloaded only reads
          // Establish the cache's ownership before removing damaged values or
          // replacing the only good backup; a failed read is not legacy 0.
          this.localTourId();
          // Claim before recovering an interrupted transaction: any older
          // live tab must stop writing before we restore its previous cache.
          if (io.get(this.RESET) != null && typeof window !== 'undefined' && window.addEventListener) TabLock.start();
          if (!TabLock.canWrite()) return this;
          if (!this._recoverTourReset(io)) { this._recoveryPending = this.readOnly = true; return this; }
          const keys = this._keys();
          const b = this._backup(), sameTour = !!b && b.data[this.TOUR] === (io.get(this.TOUR) ?? undefined);
          let upgraded;
          keys.forEach((k) => {
            const previous = b && b.data[k];
            if (!this.broken(io.get(k), previous, k)) return;
            if (upgraded === undefined) upgraded = this._backupForVersion(b, this.stored);
            const good = this._recover(k, upgraded && upgraded.data[k], sameTour);
            this._replace(io, k, good);
            this.repaired.push(k);
          });
          this._migrate(io, this.stored);
          this._replace(io, this.KEY, String(this.VERSION));
          this.backup();
        } catch (e) {
          // An incomplete repair or version stamp is not a settled save.
          // Preserve the existing backup and refuse both local and cloud
          // writes until a fresh boot can finish recovery.
          this._recoveryPending = this.readOnly = true;
        }
        return this;
      },
      // Keep the save as it stands as the backup (skipped if it would crowd the storage).
      backup() {
        if (this.readOnly) return false;
        try {
          this.localTourId();
          const io = this._io(), data = {};
          this._keys().forEach((k) => { data[k] = io.get(k); });
          const text = JSON.stringify({ v: this.VERSION, at: Date.now(), data });
          if (text.length > this.MAX_BACKUP) return false;
          this._replace(io, this.BACKUP, text);
          return true;
        } catch (e) { return false; }
      },
      // A cloud copy ready to merge, or null if it was written by a newer version of the game.
      newerCloud(d) { return !!d && typeof d === 'object' && Number(d.v) > this.VERSION; },
      cloudDoc(d) {
        if (!d || typeof d !== 'object' || this.newerCloud(d)) return null;
        const v = Number(d.v) > 0 ? Number(d.v) : 1;
        for (let n = v + 1; n <= this.VERSION; n++) if (this.CLOUD_MIGRATIONS[n]) d = this.CLOUD_MIGRATIONS[n](d) || d;
        return d;
      },
      // Whether what the player earns is reaching this device. The periodic flush reports here
      // (CloudSave.update), and the player is told in this one place: once when saving stops, once
      // when it is back. Progress that exists only in memory is lost if the game is closed, so
      // this is said even in the middle of a run. A page that could never save (a standby page, a
      // newer save, a start that could not finish) said so at the start (notice).
      unsaved: false,
      health(saved) {
        if (!TabLock.canWrite() || !saved === this.unsaved) return;
        this.unsaved = !saved;
        const en = app.lang === 'en';
        try {
          CloudSave._toast(this.unsaved
            ? (en ? 'Progress is not being saved right now. Check the storage space of this device.' : '지금은 진행 상황을 저장하지 못하고 있어요. 기기 저장 공간을 확인해 주세요.')
            : (en ? 'Progress is saved again.' : '진행 상황을 다시 저장했어요.'));
        } catch (e) {}
      },
      // Said once, when the lobby first shows.
      notice() {
        if (!this.readOnly || this._told) return;
        this._told = true;
        try {
          CloudSave._toast(this._recoveryPending
            ? (app.lang === 'en' ? 'Save recovery could not finish. Reload when storage is available.' : '저장 복구를 완료하지 못했어요. 저장 공간을 확인하고 다시 실행하세요.')
            : (app.lang === 'en' ? 'This save is from a newer version of the game. Update to keep saving.'
              : '더 새로운 버전에서 만든 저장이에요. 계속 저장하려면 게임을 업데이트하세요.'));
        } catch (e) {}
      }
    };

    // Core progress (best times, cities won, stars): each map folds valid entries of a source into a target: the fastest time, a win, the most stars.
    const ProgressMaps = {
      KEYS: { records: 'globerun_boss_records_v7', cleared: 'globerun_cleared_v7', stars: 'globerun_stars_v1' },
      _entries(map) {
        return map && typeof map === 'object' && !Array.isArray(map)
          ? Object.entries(map).filter(([key]) => key && !Object.prototype.hasOwnProperty.call(Object.prototype, key))
          : [];
      },
      records(target, src) {
        for (const [key, time] of this._entries(src)) {
          const mine = target[key];
          if (Number.isFinite(time) && time > 0 && (!(mine > 0) || time < mine)) target[key] = time;
        }
      },
      cleared(target, src) {
        for (const [id, won] of this._entries(src)) if (won === true) target[id] = true;
      },
      stars(target, src) {
        // A city awards at most three stars; the old New Tour+ carried the full ledger.
        for (const [id, n] of this._entries(src)) {
          if (Number.isSafeInteger(n) && n >= 0 && (id === 'carry-tour' || n <= 3) && (!Object.prototype.hasOwnProperty.call(target, id) || n > target[id])) target[id] = n;
        }
      }
    };
    for (const [field, key] of Object.entries(ProgressMaps.KEYS)) {
      SaveStore.bind(key, (...maps) => { const out = {}; maps.forEach((m) => ProgressMaps[field](out, m)); return out; });
    }

    // A tab opened as a standby page shuts every write before any module runs.
    if (TabLock.standby()) TabLock.enterStandby();
    else { SaveStore.open(); TabLock.captureBootSnapshot(); }

    const CloudSave = {
      SDK: 'https://www.gstatic.com/firebasejs/10.12.2/',
      fb: null, user: null, ready: false, state: 'off', seq: 0, savedSeq: 0, pending: false, dueT: 0, writing: false, lastErr: '',

      session: 0, revision: null, _revisionSnapshot: null, _lastJourney: null,

      configured() {
        const c = window.GLOBERUN_FIREBASE;
        return !!(c && c.apiKey && c.projectId && c.authDomain);
      },

      async init() {
        if (this._listening) return;
        this._listening = true;
        this._ui();
        // Local journey buffers must survive leaving the page even without
        // Firebase config, sign-in, or a successful SDK load.
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
        window.addEventListener('pagehide', () => this.flush());
        if (!this.configured()) return;
        // Keep page lifecycle listeners separate from retryable SDK setup.
        // A reconnect can arrive just before a previous import rejects.
        window.addEventListener('online', () => {
          if (!Gate.callback() || this.ready) return;
          if (this.state === 'loading') this._reconnect = true;
          else this._connect();
        });
        return this._connect();
      },

      async _connect() {
        if (this.ready || this.state === 'loading' || !this.configured() || !Gate.callback()) return;
        this._reconnect = false;
        this.state = 'loading'; this._ui();
        try {
          const [appM, authM, fsM] = await Promise.all([
            import(this.SDK + 'firebase-app.js'),
            import(this.SDK + 'firebase-auth.js'),
            import(this.SDK + 'firebase-firestore.js')
          ]);
          if (!Gate.callback()) return;
          const fbApp = appM.initializeApp(window.GLOBERUN_FIREBASE);
          const auth = authM.getAuth(fbApp);
          const db = fsM.getFirestore(fbApp);
          authM.getRedirectResult(auth).catch(() => {});
          authM.onAuthStateChanged(auth, (u) => { if (Gate.callback()) return this._onUser(u); });
          this.fb = { appM, authM, fsM, auth, db };
          this.ready = true;
          this.lastErr = ''; this.state = 'out';
        } catch (e) {
          if (!Gate.callback()) return;
          this.state = 'error'; this.lastErr = String(e && e.message || e);
          if (this._reconnect) return this._connect();
          console.warn('[CloudSave] init failed', e);
        }
        this._ui();
      },

      _authAction: null, _outArmed: null,
      // Authentication is session-owned, just like its save transactions.
      // Serialize actions within one session, and never let an old action's
      // result or cleanup affect a newer session.
      async _authOnce(fn) {
        if (this._authAction?.session === this.session) return;
        const action = { session: this.session };
        this._authAction = action;
        const task = TourScope.task('page', () => this.session === action.session && this._authAction === action);
        try { if (task.valid()) return await task.until(fn(task.valid)); }
        catch (e) { if (!TourScope.ended(e)) throw e; }
        finally { if (this._authAction === action) this._authAction = null; }
      },

      async signIn() {
        if (!this.ready) {
          if (!this.configured()) this._toast(app.lang === 'en' ? 'Cloud save is not set up yet.' : '클라우드 저장이 아직 설정되지 않았어요.');
          // A CDN failure may not produce a browser online event. Reconnect
          // on demand, leaving a popup to a fresh gesture after auth restores.
          else if (this.state === 'error') return this._connect();
          return;
        }
        return this._authOnce(async current => {
          const { authM, auth } = this.fb;
          const provider = new authM.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          try {
            await authM.signInWithPopup(auth, provider);
          } catch (e) {
            if (!current()) return;
            const code = (e && e.code) || '';
            if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
              try { await authM.signInWithRedirect(auth, provider); } catch (e2) { if (current()) this._fail(e2); }
            } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') this._fail(e);
          }
        });
      },

      async signOut() {
        if (!this.ready) return;
        return this._authOnce(async current => {
          const saved = await this.flush();
          if (!current()) return;
          if (!saved || !this.synced()) {
            this._toast(app.lang === 'en' ? 'Not signed out. Save incomplete. Check storage and connection, then retry.' : '저장이 완료되지 않아 로그아웃하지 않았어요. 저장 공간과 연결을 확인하고 다시 시도해 주세요.');
            return;
          }
          try { await this.fb.authM.signOut(this.fb.auth); } catch (e) { if (current()) this._fail(e); }
        });
      },

      _fail(e) {
        this.lastErr = String((e && (e.code || e.message)) || e);
        console.warn('[CloudSave]', e);
        this._toast((app.lang === 'en' ? 'Sign-in failed: ' : '로그인 실패: ') + this.lastErr);
      },

      async _onUser(u) {
        const session = ++this.session;
        this.user = u || null;
        this._outArmed = null;
        this.revision = null;
        this._lastJourney = null; this._revisionSnapshot = null; this._partialSeq = null;
        this.seq = this.savedSeq = 0;
        this.writing = false; this._inflight = null;
        this.pending = !!u; this.dueT = 0; this.lastErr = '';
        this.state = u ? 'syncing' : 'out';
        this._ui();
        if (!u) return;
        // The initial read and every retry go through the same transaction.
        if (await this._saveLatest(8000) && session === this.session && this.synced()) {
          this._toast(app.lang === 'en' ? `☁️ Progress synced (${countClearedWorldRegions()} cities)` : `☁️ 진행 상황 동기화 완료 (${countClearedWorldRegions()}개 도시)`);
        }
      },

      // Local and cloud progress meet in the middle: nothing a player earned on either device is lost.
      // Tour ownership must compare the same numeric ID on both sides of
      // storage. Older documents without an ID belong to the initial tour (0).
      // Reject non-decimal or unsafe IDs rather than coercing them into a tour
      // and potentially clearing or merging unrelated progress.
      _tourId(value) { return SaveStore.tourId(value); },
      // The fallback keeps read-only gameplay usable; localTourId has already
      // refused writes and must be used directly at transaction admission.
      _localNewGame() { try { return SaveStore.localTourId(); } catch (e) { return this.newGameAt ?? 0; } },

      // A second tab can start a new tour while this one is driving or awaiting Firestore.
      staleTab() {
        const stale = this.newGameAt != null && this._localNewGame() > this.newGameAt;
        if (stale && !this._warnedTab) {
          this._warnedTab = true;
          this._toast(app.lang === 'en' ? 'New tour in another tab. Reload to continue saving.' : '다른 탭에서 새 일주를 시작했어요. 저장을 계속하려면 새로고침하세요.');
        }
        if (!stale) this._warnedTab = false;
        return stale;
      },

      storeTour(key, value) { return SaveStore.write(key, value); },

      _merge(d) {
        d = SaveStore.cloudDoc(d);   // a copy from a newer version of the game is left alone
        if (!d) return;
        // A newer "new game" on either side wins: older tour progress is not merged back in.
        const cRun = this._tourId(d.newGameAt), lRun = this.newGameAt ?? this._localNewGame();
        // Trophies are for good: a new tour on either side does not take them away.
        if (typeof Trophies !== 'undefined') { Trophies.merge(d.trophies); Trophies.catchUp(d); }
        if (cRun < lRun) d = { training: d.training, records: d.records, mode: SaveStore.acrossTours('globerun_mode_v1', d.mode) };
        else if (cRun > lRun && typeof resetProgressForNewGame === 'function') {
          resetProgressForNewGame(cRun);
          // a run started in the old tour ends here, uncounted
          if (typeof abandonStaleRun === 'function') TourScope.later(() => abandonStaleRun(), 0, 'page');
        }
        if (!app.cityStars) app.cityStars = {};
        mergeProgressMaps(app.records, app.clearedRegions, app.cityStars, d);
        if (typeof SpecialStages !== 'undefined') {
          SpecialStages.state = SpecialStages.snapshot(d.special);
          this.storeTour(SpecialStages.KEY, SpecialStages.state);
        }
        if (typeof GameMode !== 'undefined') GameMode.merge(d.mode);
        if (typeof SpecialStages !== 'undefined' && typeof GameMode !== 'undefined') SpecialStages.reconcileFinal(app.clearedRegions);
        if (typeof Journey !== 'undefined') Journey.merge(d.journey);
        if (typeof Story !== 'undefined' && d.story) Story.merge(d.story);
        if (typeof Parts !== 'undefined') { Parts.merge(d.parts); Parts.applyMount(); }
        if (!app.lockedNextCityId && d.lockedNext) app.lockedNextCityId = d.lockedNext;
        if (d.training) SaveStore.adoptTraining();
        savePbRecords(true);
        if (typeof Trophies !== 'undefined') Trophies.catchUp();
        syncWorldTourProgressUI();
        if (app.mode === 'globe' && !app.cityLoading && typeof pendingSpecialCity === 'function') {
          const pending = pendingSpecialCity(), selected = app.activeCity;
          // START allows an explicit replay before the final, but never before the escape.
          const replay = pending === FINAL_CITY && cRun <= lRun && GLOBE_CITIES.includes(selected)
            && app._replayPick === selected.id;
          if (pending && !replay) focusGlobeOnCity(pending, false, true);
          else if (selected === BONUS_CITY || (selected === FINAL_CITY && countClearedWorldRegions() < GLOBE_CITIES.length)) {
            // A remote escape win or a new tour can invalidate the old destination.
            focusGlobeOnCity(firstOpenCity(), false, true);
          } else syncDriveBtn();
        }
        renderCityChips();
        refreshLobbyBestLabel();
      },

      _payload() {
        const records = { ...app.records }, cleared = { ...app.clearedRegions }, stars = { ...app.cityStars };
        mergeStoredProgress(records, cleared, stars);
        const training = SaveStore.trainingComplete();
        return {
          v: SaveStore.VERSION,
          cleared, stars,
          special: (typeof SpecialStages !== 'undefined') ? SpecialStages.snapshot() : {},
          parts: (typeof Parts !== 'undefined') ? Parts.snapshot() : {},
          mode: (typeof GameMode !== 'undefined') ? GameMode.snapshot() : {},
          records,
          trophies: (typeof Trophies !== 'undefined') ? Trophies.snapshot() : {},
          trophyWitness: (typeof Trophies !== 'undefined') ? Trophies.witness() : {},
          journey: (typeof Journey !== 'undefined') ? Journey.snapshot(undefined, false) : null,
          story: (typeof Story !== 'undefined') ? Story.snapshot() : {},
          lockedNext: app.lockedNextCityId || null,
          training,
          newGameAt: this.newGameAt ?? this._localNewGame(),
          lang: app.lang,
          mount: app.mountId,
          name: (this.user && this.user.displayName) || '',
          updatedAt: this.fb.fsM.serverTimestamp()
        };
      },

      // Every change bumps seq; savedSeq is the newest change the cloud is known to hold. Synced
      // means savedSeq has caught up with seq, so a change made during a write is never reported
      // as saved. One write at a time; a failed write is tried again after a pause.
      synced() { return !this.writing && !this.pending && this.savedSeq >= this.seq; },

      // A revision can be reused if a player document is recreated or
      // restored, or a legacy writer leaves its revision untouched. Compare
      // actual snapshot content as well. Map order and Firestore's resolved
      // server timestamp do not change the identity of the saved progress.
      _snapshotKey(data) {
        const { updatedAt, ...snapshot } = data;
        return JSON.stringify(snapshot, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
      },

      // Never modify the live game in a transaction callback: Firestore may replay it.
      // Return an unfamiliar snapshot without writing, merge it once locally, then
      // recheck it before committing. Legacy documents start at revision 0.
      async _commit(session) {
        if (!TabLock.canWrite()) throw new Error('inactive_tab');
        if (this.staleTab()) throw new Error('stale_tab');
        const { fsM, db } = this.fb;
        const ref = fsM.doc(db, 'players', this.user.uid);
        for (let attempt = 0; attempt < 5; attempt++) {
          // Include locally buffered activity before each transaction, not
          // inside callbacks that Firestore can replay.
          if (typeof Journey !== 'undefined') Journey.flushPending();
          const result = await fsM.runTransaction(db, async (tx) => {
            // Firestore may retry after this tab has handed the save over.
            if (!TabLock.canWrite()) throw new Error('inactive_tab');
            const snap = await tx.get(ref);
            if (!TabLock.canWrite()) throw new Error('inactive_tab');
            if (session !== this.session) throw new Error('session_changed');
            if (SaveStore.localTourId() > this.newGameAt) throw new Error('stale_tab');
            const remote = snap.exists() ? snap.data() : null;
            // Never write over a copy made by a newer version of the game.
            if (SaveStore.newerCloud(remote)) throw new Error('newer_save');
            // Even a known revision must have an identifiable owning tour.
            // Leave both copies intact if the remote ID is invalid.
            if (remote) this._tourId(remote.newGameAt);
            const revision = remote ? (remote.revision || 0) : 0;
            const snapshotKey = remote ? this._snapshotKey(remote) : null;
            if (remote && (revision !== this.revision || snapshotKey !== this._revisionSnapshot)) return { remote, revision, snapshotKey };
            // tx.set takes a snapshot now. Changes during commit still bump seq.
            const payload = { ...this._payload(), revision: revision + 1 };
            // Known revisions skip _merge. Include their lifetime evidence too.
            if (remote?.training === true) payload.training = true;
            // Reading the stored progress while composing the snapshot can
            // itself discover a failed stamp read. Never publish that snapshot.
            if (!TabLock.canWrite()) throw new Error('inactive_tab');
            // Save independent progress even if the recap cannot be rebased.
            // Preserve only a same-tour remote recap. Don't keep publishing
            // the identical partial save while waiting for storage recovery.
            const partial = typeof Journey !== 'undefined' && Journey.waitingForRead;
            if (partial) {
              if (this._partialSeq === this.seq && snapshotKey === this._revisionSnapshot) throw new Error('recap_unavailable');
              payload.journey = remote && this._tourId(remote.newGameAt) === payload.newGameAt ? remote.journey ?? null : null;
            }
            tx.set(ref, payload);
            return { seq: this.seq, partial, revision: payload.revision, snapshotKey: this._snapshotKey(payload), journey: JSON.stringify(payload.journey) };
          });
          if (!TabLock.canWrite()) throw new Error('inactive_tab');
          if (session !== this.session) throw new Error('session_changed');
          if (this.staleTab()) throw new Error('stale_tab');
          if (!TabLock.canWrite()) throw new Error('inactive_tab');
          if (result.remote) this._merge(result.remote);
          this.revision = result.revision; this._revisionSnapshot = result.snapshotKey;
          if (!result.remote) {
            this._partialSeq = result.partial ? result.seq : null;
            if (result.partial) throw new Error('recap_unavailable');
            this._lastJourney = result.journey;
            return result.seq;
          }
        }
        throw new Error('save_conflict');
      },

      _write() {
        if (!this.user || !this.ready || !TabLock.canWrite()) return Promise.resolve(false);
        if (this.writing) return this._inflight;
        const session = this.session;
        this.writing = true; this.pending = false; this.state = 'syncing';
        this._ui();
        this._inflight = (async () => {
          try {
            const seq = await this._commit(session);
            if (!TabLock.canWrite() || session !== this.session) return false;
            this.savedSeq = seq; this.lastErr = '';
            this.pending = this.seq > seq; this.dueT = performance.now();
            this.state = this.pending ? 'syncing' : 'synced';
            return true;
          } catch (e) {
            if (session !== this.session) return false;
            this.lastErr = String(e && (e.code || e.message) || e);
            const stop = this.lastErr === 'stale_tab' || this.lastErr === 'newer_save';
            this.pending = true; this.dueT = stop ? Infinity : performance.now() + 8000; this.state = 'error';
            if (this.lastErr === 'newer_save') this._toast(app.lang === 'en' ? 'Your cloud save is from a newer version of the game. Update to keep syncing.' : '클라우드 저장이 더 새로운 버전에서 만들어졌어요. 계속 동기화하려면 게임을 업데이트하세요.');
            return false;
          } finally {
            if (session === this.session) { this.writing = false; this._ui(); }
          }
        })();
        return this._inflight;
      },

      // Bound the caller's wait, including time spent in an existing request.
      // A slow transaction can still commit. Keep it single-flight until it settles.
      async _saveLatest(ms, explicitFlush = false) {
        const session = this.session;
        let timer;
        const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), ms); });
        try {
          while (session === this.session && this.user && this.ready) {
            if (explicitFlush && typeof Journey !== 'undefined') {
              Journey.flushPending();
              if (Journey.waitingForRead && this.synced()) {
                // An explicit save promotes even quiet activity to work the
                // cloud must retry, including changes during a prior write.
                this.markDirty();
              }
              // Quiet activity does not increment seq. At an explicit save
              // boundary compare it with the last committed snapshot after
              // EACH write, including one already in flight, before declaring
              // success. Otherwise a late road tick could be lost on sign-out.
              // If a write is pending or in flight, let it settle first.
              if (this.synced()) {
                const recap = JSON.stringify(Journey.snapshot(undefined, false));
                // Reading the tour stamp can itself revoke write admission.
                if (!TabLock.canWrite()) return false;
                if (recap !== this._lastJourney) this.markDirty();
              }
            }
            if (this.synced()) {
              // Only an explicit flush promises durability beyond the remote
              // payload. Recheck device-only work even if it arrived while
              // uploading. A cloud-backed cache miss still has a durable copy.
              if (!explicitFlush) return true;
              const local = SaveStore.flushPending(true);
              const radio = this._flushRadio();
              return local && radio && TabLock.canWrite();
            }
            if (!(await Promise.race([this._write(), timeout]))) return false;
          }
          return false;
        } finally { clearTimeout(timer); }
      },

      markDirty() {
        if (!this.user || !TabLock.canWrite()) return;
        this.seq++; this.pending = true;
        if (this.state === 'synced') { this.state = 'syncing'; this._ui(); }
        this.dueT = performance.now() + 1500;   // changes close together go up as one write
      },

      // Local durability is independent of auth, network and in-flight
      // transactions. Use admitted frames, never a timer that outlives a tab.
      _localDue: 0,
      update() {
        const now = performance.now();
        if (now >= this._localDue) {
          this._localDue = now + 2000;
          const saved = this._flushLocal(true);
          SaveStore.health(SaveVault.settled() && saved);
        }
        if (this.pending && !this.writing && this.user && now >= this.dueT) this._write();
      },

      _flushLocal(retryOnly = false) {
        if (!TabLock.canWrite()) return false;
        // Try every owner even if an earlier key is still unavailable.
        const saved = SaveStore.flushPending();
        const recap = typeof Journey === 'undefined' || Journey.flushPending(retryOnly);
        const radio = this._flushRadio();
        return saved && recap && radio && TabLock.canWrite();
      },

      _flushRadio() {
        return typeof TourStory === 'undefined' || !TourStory.flushPending || TourStory.flushPending();
      },

      // Before the app closes: send what is still waiting, and whatever changes meanwhile, for a few seconds.
      async flush(ms) {
        if (!TabLock.canWrite()) return false;
        // Guests must persist buffered activity too. Signed-in callers
        // additionally check quiet changes throughout the bounded save loop.
        const saved = this._flushLocal();
        if (!TabLock.canWrite()) return false;
        if (!this.user) return saved;
        return this._saveLatest(ms || 4000, true);
      },

      _toast(msg) {
        const el = document.getElementById('cloudToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden', 'cloud-toast-run'); void el.offsetWidth; el.classList.add('cloud-toast-run');
        TourScope.cancel(this._tt); this._tt = TourScope.later(() => el.classList.add('hidden'), 3600, 'page');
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
        if (this._authAction?.session === this.session) return;
        if (this.user) {
          const en = app.lang === 'en';
          // Second tap within 3 s signs out (no blocking browser dialog).
          if (this._outArmed != null && performance.now() - this._outArmed < 3000) { this._outArmed = null; this.signOut(); return; }
          this._outArmed = performance.now();
          this._toast(en ? 'Tap again to sign out. Progress stays on this device.' : '한 번 더 누르면 로그아웃해요. 이 기기의 기록은 그대로 남아요.');
        } else this.signIn();
      }
    };
