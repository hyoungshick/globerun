    // =========================================================================
    // 2B. SAMPLE BANK (CC0/MIT one-shots, see assets/sfx/CREDITS.md, + seamless loops, assets/sfx/)
    //     imp_* are the parts a collision is played from (SoundStudio.playImpact) and crash_ko_*
    //     the takedown, all mixed from recordings by scripts/prepare-crash.py; the other
    //     one-shots are layers for smaller events. Missing files never break play.
    // =========================================================================
    const SFX_LOOP_BODY_SEC = { engine_loop: 7.750, thrust_loop: 4.750, skid_loop: 3.257 };
    const SFX_LOOP_PAD_SEC = 0.1;
    const SFX_SAMPLE_NAMES = [
      'imp_thud_0', 'imp_thud_1', 'imp_thud_2', 'imp_thud_3',
      'imp_slam_0', 'imp_slam_1', 'imp_slam_2',
      'imp_metal_0', 'imp_metal_1', 'imp_metal_2', 'imp_metal_3', 'imp_metal_4', 'imp_metal_5',
      'imp_body_0', 'imp_body_1', 'imp_body_2', 'imp_body_3',
      'imp_crumple_0', 'imp_crumple_1', 'imp_crumple_2', 'imp_crumple_3', 'imp_crumple_4', 'imp_crumple_5',
      'imp_scrape_0', 'imp_scrape_1', 'imp_scrape_2',
      'imp_debris_0', 'imp_debris_1', 'imp_debris_2',
      'imp_wood_0', 'imp_wood_1', 'imp_wood_2',
      'imp_soft_0', 'imp_soft_1', 'imp_soft_2',
      'crash_ko_0', 'crash_ko_1',
      'firework_0', 'firework_1', 'firework_2', 'firework_3', 'firework_4', 'fwcrackle_0', 'popper_0', 'popper_1',
      'tree_snap_0', 'tree_snap_1', 'tree_snap_2',
      'metal_heavy_0', 'metal_heavy_1', 'metal_heavy_2', 'metal_heavy_3', 'metal_heavy_4',
      'metal_med_0', 'metal_med_1', 'metal_med_2',
      'plate_heavy_0', 'plate_heavy_1', 'plate_heavy_2',
      'punch_heavy_0', 'punch_heavy_1', 'punch_heavy_2',
      'glass_heavy_0', 'glass_heavy_1', 'glass_heavy_2',
      'crunch_0', 'crunch_1', 'crunch_2', 'crunch_3', 'crunch_4',
      'lowboom_0', 'lowboom_1', 'laser_0', 'laser_1', 'laser_2',
      'forcefield_0', 'car_impact_0', 'break_0', 'coin_0',
      'ui_click', 'ui_select', 'ui_confirm', 'ui_back', 'ui_open',
      'engine_loop', 'thrust_loop', 'skid_loop'
    ];

    // The variants of one sound (picked at random, see pick) were peak-normalised, so in loudness they
    // differed by up to 4 to 5 dB: the same hit came out loud one time and soft the next. Each variant is
    // trimmed to its family's median loudness (EBU R128 maximum momentary; tools/music/sfx_levels.py).
    const SFX_VARIANT_TRIM_DB = {
      imp_thud_0: -0.1, imp_thud_1: 0.1, imp_thud_2: 0.2, imp_thud_3: -0.0,
      imp_slam_0: -0.8, imp_slam_1: 0.0, imp_slam_2: 0.0,
      imp_metal_0: 1.6, imp_metal_1: 0.7, imp_metal_2: -0.4, imp_metal_3: -0.6, imp_metal_4: -0.0, imp_metal_5: 0.1,
      imp_body_0: 0.7, imp_body_1: -1.3, imp_body_2: -0.4, imp_body_3: 0.5,
      imp_crumple_0: -0.2, imp_crumple_1: 1.9, imp_crumple_2: 0.2, imp_crumple_3: 0.4, imp_crumple_4: -0.2, imp_crumple_5: -0.5,
      imp_scrape_0: 1.6, imp_scrape_1: -2.3, imp_scrape_2: 0.0,
      imp_debris_0: 0.0, imp_debris_1: -0.2, imp_debris_2: 0.0,
      imp_wood_0: 0.7, imp_wood_1: 0.0, imp_wood_2: 0.0,
      imp_soft_0: -0.7, imp_soft_1: 0.0, imp_soft_2: 0.6,
      crash_ko_0: -0.5, crash_ko_1: 0.5,
      firework_0: 0.0, firework_1: 2.5, firework_2: 0.0, firework_3: 2.7, firework_4: 0.0,
      popper_0: -0.1, popper_1: 0.2,
      tree_snap_0: -3.8, tree_snap_1: 0.0, tree_snap_2: 0.6,
      crunch_0: 0.0, crunch_1: -1.9, crunch_2: -1.1, crunch_3: 0.4, crunch_4: 2.8,
      glass_heavy_0: -0.5, glass_heavy_1: 0.0, glass_heavy_2: 0.4,
      laser_0: 0.6, laser_1: 0.0, laser_2: -0.6,
      lowboom_0: 0.2, lowboom_1: -0.2,
      metal_heavy_0: 0.5, metal_heavy_1: 0.0, metal_heavy_2: -0.3, metal_heavy_3: 0.0, metal_heavy_4: 0.1,
      metal_med_0: -1.2, metal_med_1: 0.0, metal_med_2: 2.8,
      plate_heavy_0: 0.6, plate_heavy_1: -0.2, plate_heavy_2: 0.0,
      punch_heavy_0: 0.2, punch_heavy_1: 0.0, punch_heavy_2: 0.0
    };

    const SfxBank = {
      ctx: null,
      out: null,
      buffers: {},
      loading: false,
      lastPlay: {},
      loops: {},
      _scheduled: new Map(),

      init(ctx, outNode, loopNode) {
        if (this.ctx || !ctx) return;
        this.ctx = ctx;
        this.out = outNode;
        this.loopOut = loopNode || outNode;
        this.loading = true;
        const base = './assets/sfx/';
        SFX_SAMPLE_NAMES.forEach((name) => {
          fetch(base + name + '.mp3')
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
            .then((ab) => new Promise((res, rej) => {
              // Safari < 14.1 only supports the callback form of decodeAudioData.
              const p = ctx.decodeAudioData(ab, res, rej);
              if (p && p.then) p.then(res, rej);
            }))
            .then((buf) => { this.buffers[name] = buf; })
            .catch(() => {});
        });
      },

      has(name) { return !!this.buffers[name]; },

      // Pick one of `prefix_0..n-1`, never the same twice in a row.
      pick(prefix, n) {
        const last = this.lastPlay[prefix];
        let idx = Math.floor(Math.random() * n);
        if (n > 1 && idx === last) idx = (idx + 1) % n;
        this.lastPlay[prefix] = idx;
        return prefix + '_' + idx;
      },

      // The same sound started many times at once (a burst of shards, a ram combo) sums into one
      // loud, phasey hit. At most STACK copies of a sound may start within STACK_WINDOW seconds of
      // each other; the rest are dropped. Sequences spread over time are untouched.
      STACK: 3, STACK_WINDOW: 0.05,
      _stackOk(name, t) {
        const starts = (this._starts || (this._starts = {}))[name] || (this._starts[name] = []);
        let n = 0;
        for (let i = starts.length - 1; i >= 0; i--) {
          if (Math.abs(starts[i] - t) < this.STACK_WINDOW) n++;
          else if (starts[i] < t - 1) starts.splice(i, 1);
        }
        if (n >= this.STACK) return false;
        starts.push(t);
        return true;
      },

      // How something at (x, z) sounds from the ride: quieter with distance, and from its own side.
      hear(x, z) {
        const dx = x - app.px, dz = z - app.pz, d = Math.hypot(dx, dz), far = Math.max(0, d - 16) / 42;
        const right = d > 0.01 ? (dz * Math.sin(app.heading) - dx * Math.cos(app.heading)) / d : 0;
        return { d, gain: 1 / (1 + far * far), pan: right * 0.75 * Math.min(1, d / 10) };
      },

      // opts.at: { x, z }, where in the world the sound comes from.
      play(name, opts) {
        const buf = this.buffers[name];
        if (!buf || !this.ctx) return null;
        let o = opts || {};
        if (o.at) {
          const h = this.hear(o.at.x, o.at.z);
          if (h.gain < 0.03) return null;
          o = Object.assign({}, o, { gain: (o.gain === undefined ? 0.7 : o.gain) * h.gain, pan: h.pan });
        }
        const t = this.ctx.currentTime + (o.delay || 0);
        if (!this._stackOk(name, t)) return null;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const rv = o.rateVar === undefined ? 0.06 : o.rateVar;
        src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * rv);
        let node = src;
        if (o.lowpass) {
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.value = o.lowpass; lp.Q.value = 0.7;
          node.connect(lp); node = lp;
        }
        if (o.highpass) {
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass'; hp.frequency.value = o.highpass; hp.Q.value = 0.7;
          node.connect(hp); node = hp;
        }
        const g = this.ctx.createGain();
        g.gain.value = (o.gain === undefined ? 0.7 : o.gain) * Math.pow(10, (SFX_VARIANT_TRIM_DB[name] || 0) / 20);
        node.connect(g); node = g;
        if (o.pan && this.ctx.createStereoPanner) {
          const p = this.ctx.createStereoPanner();
          p.pan.value = Math.max(-1, Math.min(1, o.pan));
          node.connect(p); node = p;
        }
        node.connect(o.bus || this.out);
        src.start(t);
        if (o.delay > 0) this.track(src, t, o.owner);
        return src;
      },

      // Web Audio schedules work independently of JavaScript timers. Ordinary
      // one-shots may finish once audible; an owned warning can opt into
      // stopping even while audible. onended retires naturally completed work.
      track(src, t, owner, stopActive = false) {
        this._scheduled.set(src, { t, owner, stopActive });
        src.onended = () => this._scheduled.delete(src);
      },

      // RUN_RELEASES calls without an owner to retire all run work. A phase
      // ending within the same run releases only its own future cues/warnings.
      cancel(owner) {
        if (owner === undefined) this.CHASE_LOOPS.forEach((k) => this._dropLoop(k));
        for (const [src, work] of this._scheduled) {
          if (owner !== undefined && work.owner !== owner) continue;
          this._scheduled.delete(src);
          const ctx = src.context || this.ctx;
          if (work.stopActive || (ctx && work.t > ctx.currentTime)) {
            try { src.stop(); } catch (e) {}
          }
        }
      },

      // Continuous loop with smoothed gain/rate control. Created lazily once the buffer exists.
      // key tells apart two loops of the same recording (the ride's engine and the monster's).
      loop(name, key = name) {
        if (this.loops[key]) return this.loops[key];
        const self = this;
        const ch = {
          src: null, gain: null, filter: null, pan: null,
          ensure() {
            if (this.src || !self.buffers[name] || !self.ctx) return !!this.src;
            const c = self.ctx;
            this.src = c.createBufferSource();
            this.src.buffer = self.buffers[name];
            this.src.loop = true;
            this.src.loopStart = SFX_LOOP_PAD_SEC;
            this.src.loopEnd = SFX_LOOP_PAD_SEC + (SFX_LOOP_BODY_SEC[name] || (this.src.buffer.duration - 2 * SFX_LOOP_PAD_SEC));
            this.filter = c.createBiquadFilter();
            this.filter.type = 'lowpass'; this.filter.frequency.value = 18000; this.filter.Q.value = 0.5;
            this.gain = c.createGain();
            this.gain.gain.value = 0;
            this.src.connect(this.filter).connect(this.gain);
            if (c.createStereoPanner) { this.pan = c.createStereoPanner(); this.gain.connect(this.pan).connect(self.loopOut); }
            else this.gain.connect(self.loopOut);
            this.src.start(c.currentTime, SFX_LOOP_PAD_SEC + Math.random() * 1.5);
            return true;
          },
          set(gain, rate, lowpassHz, smoothSec, pan) {
            if (!this.ensure()) return;
            const t = self.ctx.currentTime, k = smoothSec || 0.06;
            this.live = gain > 0;
            this.gain.gain.setTargetAtTime(Math.max(0, gain), t, k);
            if (rate) this.src.playbackRate.setTargetAtTime(Math.max(0.25, Math.min(3.5, rate)), t, k);
            if (pan !== undefined && this.pan) this.pan.pan.setTargetAtTime(pan, t, 0.08);
            if (lowpassHz) this.filter.frequency.setTargetAtTime(lowpassHz, t, k);
          },
          stop() {
            if (this.gain) this.gain.gain.setTargetAtTime(0, self.ctx.currentTime, 0.05);
          }
        };
        this.loops[key] = ch;
        return ch;
      },

      // Loops only a chase has. Silent is not stopped: a source at zero gain still runs, so at the run
      // boundary these end, and the next chase starts them again.
      CHASE_LOOPS: ['monster', 'life_heli_loop', 'beam', 'dive'],
      _dropLoop(key) {
        const ch = this.loops[key];
        if (!ch) return;
        delete this.loops[key];
        ch.stop();
        if (ch.src) { try { ch.src.stop(this.ctx.currentTime + 0.3); } catch (e) {} }
      },

      silenceLoops() {
        Object.keys(this.loops).forEach((k) => this.loops[k].stop());
      },
      // A loop sounds only while something keeps it going: one that no code set during the last
      // frame fades out on its own. So an engine never keeps running into a scene that does not
      // drive it (a podium, a menu, a cinematic), whatever that scene forgot to switch off.
      beginFrame() {
        Object.keys(this.loops).forEach((k) => { const ch = this.loops[k]; if (ch.live) ch.live = false; else ch.stop(); });
      }
    };
