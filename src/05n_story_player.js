    // =========================================================================
    // 8N. STORY PLAYER ("The Cryo Core")
    //     Comic-panel cutscenes between stages: one image, one spoken line and a subtitle per
    //     panel, a slow pan on the image, tap to go on, SKIP to leave. Each scene plays once per
    //     save (replays later stay skippable). Art lives in assets/story/<id>.webp and voice in
    //     assets/voice/story_<id>_0.mp3; until they exist the panel falls back to a painted card.
    // =========================================================================
    const Story = {
      KEY: 'globerun_story_v1',
      seenMap: null, active: false, scene: null, idx: 0, done: null, _timer: 0, _src: null, _voiceRequest: 0,
      SCENE_LOOK: {
        opening: { bg: 'linear-gradient(160deg,#0b1f3a,#123e6b 55%,#67e8f9)', icon: '🧊' },
        rings: { bg: 'linear-gradient(160deg,#0e7490,#22d3ee 55%,#fde68a)', icon: '💍' },
        grandprix: { bg: 'linear-gradient(160deg,#7c2d12,#ea580c 55%,#fde047)', icon: '🏁' },
        escape: { bg: 'linear-gradient(160deg,#1e1b4b,#4338ca 55%,#bae6fd)', icon: '❄️' },
        escape_after: { bg: 'linear-gradient(160deg,#1e1b4b,#312e81 60%,#93c5fd)', icon: '❄️' },
        final: { bg: 'linear-gradient(160deg,#0f172a,#1e3a8a 50%,#f0abfc)', icon: '🇦🇶' },
        ending: { bg: 'linear-gradient(160deg,#7c2d12,#f59e0b 55%,#fef3c7)', icon: '🎆' }
      },
      // The narrator has no name tag: an unnamed line reads as narration. Characters are named.
      SPEAKER: { narrator: { ko: '', en: '', c: '#fde68a' }, echo: { ko: '에코', en: 'ECHO', c: '#67e8f9' }, titan: { ko: '크라이오 타이탄', en: 'CRYO TITAN', c: '#c4b5fd' } },

      // A tab can finish a scene before its storage event reaches the other tabs.
      // Combine seen flags at save time, without mutating live state on a cloud retry.
      // Join for the watched scenes: a scene watched anywhere stays watched. Only real scenes count.
      _join(...maps) {
        const seen = {};
        for (const map of maps) {
          if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
          for (const [scene, watched] of Object.entries(map)) {
            if ((watched === true || watched === 1) && Object.prototype.hasOwnProperty.call(this.SCENE_LOOK, scene)) seen[scene] = 1;
          }
        }
        return seen;
      },
      snapshot(remote) { return SaveStore.read(this.KEY, this.seenMap, remote); },
      _load() { if (!this.seenMap) this.seenMap = this.snapshot(); },
      seen(scene) { this._load(); return !!this.seenMap[scene]; },
      // New game: forget the scenes in memory too, or the next cloud save would send them back.
      cancel() {
        if (!this.active) return;
        this.active = false; this.done = null;
        TourScope.cancel(this._timer); this._stopVoice();
        const el = document.getElementById('storyPlayer');
        if (el) el.classList.add('hidden');
      },
      reset() {
        // Do not launch the old stage or mark the scene seen.
        this.cancel();
        this.seenMap = {};
        SaveStore.drop(this.KEY);
      },
      _mark(scene) { this.merge({ [scene]: 1 }); CloudSave.markDirty(); },
      merge(o) {
        this.seenMap = this.snapshot(o);
        SaveStore.write(this.KEY, this.seenMap);
      },

      // Plays a scene the first time only, then calls next(). Test and QA runs skip it.
      playOnce(scene, next) {
        if (this.seen(scene) || window.__qaSkipFlow || window.__qaSkipPick || !STORY_SCENES[scene]) { next && next(); return; }
        this.play(scene, next);
      },

      play(scene, next) {
        this.plays = (this.plays || 0) + 1;
        this.scene = scene; this.idx = 0; this.done = next || null; this.active = true;
        let el = document.getElementById('storyPlayer');
        if (!el) {
          el = document.createElement('div'); el.id = 'storyPlayer';
          el.innerHTML = '<div class="sp-art"><img alt=""><div class="sp-card"><div class="sp-icon"></div></div></div>' +
            '<div class="sp-sub"><div class="sp-who"></div><div class="sp-line"></div><div class="sp-dots"></div></div>' +
            '<button type="button" class="sp-skip gold-btn"></button>';
          document.body.appendChild(el);
          el.addEventListener('click', Gate.onInput((e) => { if (e.target.closest('.sp-skip')) return; this.next(); }));
          el.querySelector('.sp-skip').addEventListener('click', Gate.onInput((e) => { e.stopPropagation(); this.end(); }));
        }
        el.querySelector('.sp-skip').textContent = app.lang === 'en' ? 'SKIP ▶▶' : '건너뛰기 ▶▶';
        el.classList.remove('hidden');
        SoundStudio.duckMusic && SoundStudio.duckMusic(0.45, 2);
        this._show();
      },

      _show() {
        const list = STORY_SCENES[this.scene], p = list[this.idx];
        const el = document.getElementById('storyPlayer'), en = app.lang === 'en';
        const look = this.SCENE_LOOK[this.scene] || this.SCENE_LOOK.opening;
        const art = el.querySelector('.sp-art'), img = art.querySelector('img'), card = art.querySelector('.sp-card');
        card.style.background = look.bg; card.querySelector('.sp-icon').textContent = look.icon;
        art.classList.remove('has-img');
        img.onload = () => art.classList.add('has-img');
        img.onerror = () => art.classList.remove('has-img');
        img.src = `./assets/story/${p.art || p.id}.webp`;   // `art`: a line spoken over another line's picture
        art.classList.remove('pan'); void art.offsetWidth; art.classList.add('pan');
        art.style.setProperty('--pan-x', (this.idx % 2 ? -1 : 1) * 2 + '%');
        const sp = this.SPEAKER[p.sp] || this.SPEAKER.narrator;
        const who = el.querySelector('.sp-who'), name = en ? sp.en : sp.ko;
        who.textContent = name; who.hidden = !name; who.style.color = sp.c;
        el.querySelector('.sp-line').textContent = en ? p.en : p.ko;
        el.querySelector('.sp-dots').innerHTML = list.map((_, i) => `<i class="${i === this.idx ? 'on' : ''}"></i>`).join('');
        el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade');
        this._voice(p);
      },

      // Voice if the clip exists; the panel moves on by itself when the line is over.
      _voice(p) {
        TourScope.cancel(this._timer);
        this._stopVoice();
        const request = this._voiceRequest;
        const key = `story_${p.id}`;
        const clip = HQVoice.manifest && HQVoice.manifest[key] && HQVoice.manifest[key][0];
        const readMs = Math.max(3200, (app.lang === 'en' ? p.en : p.ko).length * 110);
        const wait = clip ? (clip.dur * 1000 + 1300) : readMs;
        this._timer = TourScope.later(() => this.next(), wait, 'run');
        if (!clip || SoundStudio.muted || !SoundStudio.sfxOn) return;
        SoundStudio.unlock();
        HQVoice._load(`${key}_0`).then(TourScope.bind((buf) => {
          if (!buf || request !== this._voiceRequest || !this.active || STORY_SCENES[this.scene][this.idx] !== p || SoundStudio.muted || !SoundStudio.sfxOn || !SoundStudio.ctx) return;
          const ctx = SoundStudio.ctx, s = ctx.createBufferSource(); s.buffer = buf;
          const g = ctx.createGain(); g.gain.value = 1.1;
          s.connect(g).connect(SoundStudio.voiceBus || SoundStudio.sfxGain);
          s.start(ctx.currentTime + 0.05);
          this._src = s;
          SoundStudio.duckMusic && SoundStudio.duckMusic(0.4, buf.duration + 0.3);
        }, 'run'));
      },
      _stopVoice() { ++this._voiceRequest; if (this._src) { try { this._src.stop(); } catch (e) {} this._src = null; } },

      next() {
        if (!this.active) return;
        SoundStudio.playUiTick && SoundStudio.playUiTick();
        if (this.idx < STORY_SCENES[this.scene].length - 1) { this.idx++; this._show(); return; }
        this.end();
      },

      end() {
        if (!this.active) return;
        if (CloudSave.staleTab()) { this.cancel(); return; }
        this.active = false;
        this._mark(this.scene);   // seen once it ends or is skipped; closing the game half-way shows it again
        TourScope.cancel(this._timer); this._stopVoice();
        const el = document.getElementById('storyPlayer');
        if (el) el.classList.add('hidden');
        const cb = this.done; this.done = null;
        if (cb) cb();
      }
    };
    SaveStore.bind(Story.KEY, (...m) => Story._join(...m));

    // Chapter checks the opening every frame. Refresh the cache on changes only.
    if (window.addEventListener) window.addEventListener('storage', (e) => {
      if (e.key === Story.KEY) Story.seenMap = Story.snapshot();
    });
