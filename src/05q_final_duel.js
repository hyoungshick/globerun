    // =====================================================================================
    // FINAL DUEL: one-on-one with the Cryo Titan in a blizzard.
    //  - Standoff first: the two face each other across the ice, cut like a western duel.
    //  - No music, only the wind.
    //  - The Titan is huge and armoured: only the glowing red weak points take damage, and a weak
    //    point that is hit but not broken jumps to another spot on the body.
    //  - Break every weak point and parts fall off as it transforms; three forms in all.
    //  - It fights, it does not flee: it turns to face you, strafes, lunges (and is left open
    //    when it misses), raises ice spikes on your path and roars out a freezing ring.
    // =====================================================================================
    const FinalDuel = {
      b: null, phase: 1, wps: [], anchors: [], R: 112, cx: 0, cz: 0,
      PHASES: [
        { n: 2, hp: 60, move: 0.5, turn: 0.85, lungeCd: 8.0, spikeCd: 6.5, roarCd: 11 },
        { n: 3, hp: 72, move: 0.6, turn: 1.0, lungeCd: 6.0, spikeCd: 4.8, roarCd: 8 },
        { n: 3, hp: 85, move: 0.7, turn: 1.25, lungeCd: 4.6, spikeCd: 3.8, roarCd: 6.5 }
      ],

      // ---------------------------------------------------------------- standoff
      beginStandoff(done) {
        const b = world.boss;
        if (!b || !b.mesh) return false;
        this._ensureArena();
        this._atmosphere(true);
        // Both on the centre line, facing each other.
        app.px = this.cx - 32; app.pz = this.cz; app.heading = Math.PI / 2; app.speed = 0;
        PhysicsArena.vx = PhysicsArena.vz = 0;
        b.x = this.cx + 42; b.z = this.cz; b.yaw = -Math.PI / 2; b.curSpd = 0;
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        this._hideMarkers(b);
        b._duelR0 = b._duelR0 || b.hitR || 4.35; b._duelScale0 = b._duelScale0 || b.mesh.scale.x || 1;
        playerRoot.visible = true;
        if (mountMeshes[app.mountId]) mountMeshes[app.mountId].visible = true;
        this.so = { t: 0, t0: performance.now(), done, shot: -1 };
        app.mode = 'duelStandoff';
        document.getElementById('drivingHud').classList.add('hidden');
        let cap = document.getElementById('duelCaption');
        if (!cap) { cap = document.createElement('div'); cap.id = 'duelCaption'; document.body.appendChild(cap); }
        cap.className = ''; cap.innerHTML = '';
        this._skip = () => { if (this.so && this.so.t > 1.2) this.so.t0 = Math.min(this.so.t0, performance.now() - 7000); };
        window.addEventListener('pointerdown', this._skip);
        window.addEventListener('keydown', this._skip);
        return true;
      },

      updateStandoff(rawDt) {
        const so = this.so, b = world.boss;
        if (!so || !b) return;
        // Wall-clock timing so the cut lands the same on slow devices.
        so.t = Math.max(so.t, (performance.now() - so.t0) / 1000);
        const t = so.t, en = app.lang === 'en';
        // Player and Titan idle in place.
        playerRoot.position.set(app.px, 0.04, app.pz);
        playerRoot.rotation.set(0, app.heading, 0);
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, rawDt, performance.now() * 0.001);
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        const size = this._size(b), H = size.h;
        // The eyes, if the face rig has them; otherwise the upper front of the body.
        const eye = (b.life && b.life.eyes && b.life.eyes[0]) ? b.life.eyes[0].g.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(b.x + Math.sin(b.yaw) * size.hl, H * 0.55, b.z + Math.cos(b.yaw) * size.hl);
        const shot = t < 2.4 ? 0 : (t < 3.8 ? 1 : (t < 5.2 ? 2 : (t < 6.6 ? 3 : 4)));
        if (shot !== so.shot) {
          so.shot = shot;
          if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: shot === 4 ? 0.55 : 0.18, rate: shot === 4 ? 0.5 : 0.8 });
          const cap = document.getElementById('duelCaption');
          if (cap) {
            if (shot === 2) { cap.className = 'dc-line'; cap.textContent = en ? '"So you came. Then freeze."' : '"왔구나. 그렇다면 얼어붙어라."'; HQVoice.say('story_fn2', { prio: 2, cd: 0, maxDelay: 1500, noSub: true }); }
            else if (shot === 4) { HQVoice.say('duel_start', { prio: 2, cd: 0, maxDelay: 1500, noSub: true }); cap.className = 'dc-title'; cap.innerHTML = `<b>${en ? 'DUEL' : '결투'}</b><small>${en ? 'Ram only the red weak points' : '빨간 약점만 들이받아라'}</small>`; }
            else { cap.className = ''; cap.textContent = ''; }
          }
        }
        const k = (a, b2) => Math.min(1, Math.max(0, (t - a) / (b2 - a)));
        const mx = (app.px + b.x) / 2;
        if (shot === 0) {
          // Low wide side shot, both in frame, slow push.
          const p = k(0, 2.4);
          camera.fov = 40; camera.position.set(mx, 3.2, this.cz + 78 - p * 12);
          camera.lookAt(mx + 10, H * 0.3, this.cz);
        } else if (shot === 1) {
          // The racer, from the front.
          const p = k(2.4, 3.8);
          camera.fov = 30; camera.position.set(app.px + 9 - p * 2, 2.1, app.pz + 1.2);
          camera.lookAt(app.px, 1.6, app.pz);
        } else if (shot === 2) {
          // The Titan's eyes.
          const p = k(3.8, 5.2);
          const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
          camera.fov = 26; camera.position.set(eye.x + fx * (16 - p * 4), eye.y + 0.5, eye.z + fz * (16 - p * 4) + 1.5);
          camera.lookAt(eye.x, eye.y, eye.z + 1.5);
        } else if (shot === 3) {
          // Over the racer's shoulder: the Titan fills the sky.
          camera.fov = 52; camera.position.set(app.px - 7, 1.8, app.pz - 2.5);
          camera.lookAt(b.x, H * 0.6, b.z);
        } else {
          const p = k(6.6, 8.2);
          camera.fov = 44; camera.position.set(app.px - 14 - p * 4, 4.5 + p * 2, app.pz);
          camera.lookAt(b.x, H * 0.4, b.z);
        }
        camera.updateProjectionMatrix();
        if (t > 8.2) this._endStandoff();
      },

      _endStandoff() {
        const so = this.so; this.so = null;
        window.removeEventListener('pointerdown', this._skip);
        window.removeEventListener('keydown', this._skip);
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        app.mode = 'driving';
        document.getElementById('drivingHud').classList.remove('hidden');
        if (so && so.done) so.done();
      },

      // No target arrow or sky beam over the Titan: you cannot miss it.
      _hideMarkers(b) {
        const ud = (b.mesh && b.mesh.userData) || {};
        ['bossArrow', 'bossSkyPillar', 'bossSkyCore', 'bossGroundRing'].forEach((k) => { if (ud[k]) ud[k].visible = false; });
      },

      // ---------------------------------------------------------------- arena and mood
      _ensureArena() {
        if (this.arena && this.arena.parent) return;
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, emissive: 0x38bdf8, emissiveIntensity: 0.18, roughness: 0.15, transparent: true, opacity: 0.92 });
        for (let i = 0; i < 56; i++) {
          const a = (i / 56) * Math.PI * 2, h = 7 + ((i * 37) % 11);
          const m = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 3), h, 6), mat);
          m.position.set(this.cx + Math.cos(a) * (this.R + 5), h / 2 - 0.5, this.cz + Math.sin(a) * (this.R + 5));
          m.rotation.z = Math.sin(i * 1.7) * 0.18;
          g.add(m);
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(this.R - 1.2, this.R, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35, depthWrite: false }));
        ring.position.set(this.cx, 0.08, this.cz); g.add(ring);
        cityWorldGroup.add(g); this.arena = g;
      },

      _atmosphere(on) {
        const sc = RenderFX.composer.passes[0].scene;
        let fx = document.getElementById('duelBlizzard');
        if (on) {
          if (!this._fogSaved) { this._fogSaved = true; this._oldFog = sc.fog; }
          sc.fog = new THREE.FogExp2(0xdbe7f3, 0.0045);
          if (!fx) { fx = document.createElement('div'); fx.id = 'duelBlizzard'; document.body.appendChild(fx); }
          fx.classList.remove('hidden');
          SoundStudio.silenceBgm = true; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          this._wind(true);
        } else {
          if (this._fogSaved) { sc.fog = this._oldFog; this._fogSaved = false; }
          if (fx) fx.classList.add('hidden');
          SoundStudio.silenceBgm = false; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          this._wind(false);
        }
      },

      // Howling wind: looped noise through a wandering band-pass filter.
      _wind(on) {
        const ctx = SoundStudio.ctx;
        if (!on) {
          if (this._windNodes) {
            const { src, gain } = this._windNodes;
            try { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4); src.stop(ctx.currentTime + 1.5); } catch (e) {}
            this._windNodes = null;
          }
          return;
        }
        if (!ctx || this._windNodes) return;
        const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
        const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
        lfo.connect(lfoGain).connect(bp.frequency);
        const gain = ctx.createGain(); gain.gain.value = 0;
        gain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.2);
        src.connect(bp).connect(gain).connect(SoundStudio.sfxGain || ctx.destination);
        src.start(); lfo.start();
        this._windNodes = { src, gain, lfo };
      },

      // ---------------------------------------------------------------- weak points
      // Body proportions of the Titan model relative to its spec hit radius (measured from the
      // reference renders): about 1.15 r half-width, 1.6 r half-length, 1.5 r to the shoulders.
      _size(b) {
        const r0 = b._duelR0 || (b.hitR || 4.35);
        const k = (b.mesh.scale.x || 1) / (b._duelScale0 || b.mesh.scale.x || 1);
        const r = r0 * k;
        return { r, h: r * 1.5, hw: r * 1.15, hl: r * 1.6 };
      },

      // Eight spots round the body at chest height, in the mesh's own (unscaled) space.
      _buildAnchors(b) {
        const s = b.mesh.scale.x || 1, size = this._size(b);
        this.anchors = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          // On the body's outline (an ellipse), a little in from the very nose and tail.
          const hh = size.h * (i % 2 ? 0.3 : 0.42);
          this.anchors.push(new THREE.Vector3(Math.sin(a) * size.hw * 0.95 / s, hh / s, Math.cos(a) * size.hl * 0.8 / s));
        }
      },

      _makeWpMesh() {
        const g = new THREE.Group();
        const core = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 14), new THREE.MeshBasicMaterial({ color: 0xff2d2d, toneMapped: false, fog: false }));
        const halo = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.28, 10, 32), new THREE.MeshBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.85, toneMapped: false, fog: false }));
        g.add(core); g.add(halo); g.userData.halo = halo; g.userData.core = core;
        return g;
      },

      _placeWp(wp, avoidIdx) {
        const used = new Set(this.wps.filter((w) => w !== wp && w.hp > 0).map((w) => w.anchor));
        const free = [];
        for (let i = 0; i < this.anchors.length; i++) if (!used.has(i) && i !== avoidIdx) free.push(i);
        wp.anchor = free.length ? free[Math.floor(Math.random() * free.length)] : wp.anchor;
        const a = this.anchors[wp.anchor];
        const s = this.b.mesh.scale.x || 1;
        wp.mesh.position.copy(a);
        wp.mesh.scale.setScalar(1 / s);
        // Face outwards.
        wp.mesh.lookAt(a.x * 3, a.y, a.z * 3);
      },

      _spawnPhase(phase) {
        const b = this.b, P = this.PHASES[phase - 1];
        this.wps.forEach((w) => { if (w.mesh.parent) w.mesh.parent.remove(w.mesh); });
        this.wps = [];
        this._buildAnchors(b);
        for (let i = 0; i < P.n; i++) {
          const wp = { hp: P.hp, max: P.hp, anchor: -1, mesh: this._makeWpMesh() };
          b.mesh.add(wp.mesh);
          this.wps.push(wp);
          this._placeWp(wp, -1);
        }
        this.pool = this.wps.reduce((s, w) => s + w.hp, 0);
        b.maxHp = this.pool;
      },

      _wpWorld(wp) { return wp.mesh.getWorldPosition(this._v || (this._v = new THREE.Vector3())); },

      // The live weak point the racer is touching, if any.
      _contactWp() {
        let best = null, bd = Infinity;
        this.wps.forEach((w) => {
          if (w.hp <= 0) return;
          const p = this._wpWorld(w);
          const d = Math.hypot(app.px - p.x, app.pz - p.z);
          if (d < bd) { bd = d; best = w; }
        });
        return bd < 8.5 ? best : null;
      },

      armored(b) {
        if (!this.b || b !== this.b) return false;
        if (this._contactWp()) return false;
        const now = performance.now();
        if (!this._armorMsgAt || now - this._armorMsgAt > 2200) {
          this._armorMsgAt = now;
          FXPool.addFloatingText(app.lang === 'en' ? '🛡️ ARMOURED! Hit the RED spots' : '🛡️ 단단하다! 빨간 약점을 노려라', '#fca5a5');
          HQVoice.say('duel_armor', { prio: 1, cd: 9000 });
        }
        return true;
      },

      _onDamage(dmg) {
        const wp = this._contactWp();
        if (!wp) return;
        wp.hp -= dmg;
        const p = this._wpWorld(wp).clone();
        FXPool.spawnBurst(p.x, p.y, p.z, 0xff4d4d, 22);
        if (wp.hp <= 0) {
          wp.hp = 0;
          if (wp.mesh.parent) wp.mesh.parent.remove(wp.mesh);
          FXPool.spawnMetalDebris(p.x, p.y, p.z, this.b.spec.primaryHex, this.b.spec.accentHex, 46);
          FXPool.spawnShockwave(p.x, Math.max(0.4, p.y * 0.5), p.z, 0xff4d4d, 14);
          FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.6);
          if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(this.b, false);
          const left = this.wps.filter((w) => w.hp > 0).length;
          FXPool.addFloatingText(app.lang === 'en' ? `💥 WEAK POINT DOWN! ${left} left` : `💥 약점 파괴! 남은 약점 ${left}`, '#fca5a5');
          HQVoice.say(left ? 'duel_break' : 'duel_allbroken', { prio: 2, cd: 0 });
        } else {
          // Still standing: the weak point slides to another spot, away from where you hit.
          const from = wp.anchor;
          const opposite = (from + 4) % 8;
          this._placeWp(wp, from);
          if (Math.random() < 0.5 && !this.wps.some((w) => w !== wp && w.anchor === opposite)) { wp.anchor = opposite; this._placeWp(wp, -1); }
          const q = this._wpWorld(wp);
          FXPool.spawnBurst(q.x, q.y, q.z, 0xfca5a5, 14);
          FXPool.addFloatingText(app.lang === 'en' ? '↪ The weak point moved!' : '↪ 약점이 옮겨갔다!', '#fecaca');
          HQVoice.say('duel_moved', { prio: 1, cd: 8000 });
        }
        this.pool = Math.max(0, this.wps.reduce((s, w) => s + Math.max(0, w.hp), 0));
        if (this.pool <= 0) {
          if (this.phase < 3) {
            this.phase++;
            FinalBossDirector._transform(this.b, this.phase);
            setTimeout(() => HQVoice.say('duel_phase' + this.phase, { prio: 2, cd: 0, maxDelay: 2500 }), 900);
            this._spawnPhase(this.phase);
            this.state = 'recover'; this.st = 2.0;
          }
        }
      },

      // ---------------------------------------------------------------- the fight
      _setup(b) {
        this.cleanup(true);
        this.b = b; this.phase = 1; this.state = 'stalk'; this.st = 0;
        b._duelScale0 = b._duelScale0 || b.mesh.scale.x || 1; b._duelR0 = b._duelR0 || b.hitR || 4.35;
        b.finalPhase = 1; b.phaseSpeedMult = 1; b.phaseWeaponMult = 1; b.breaks = {};
        this.spikes = []; this.roars = [];
        const P = this.PHASES[0];
        this.lungeCd = 4; this.spikeCd = P.spikeCd * 0.6; this.roarCd = P.roarCd;
        this._ensureArena();
        this._atmosphere(true);
        this._hideMarkers(b);
        // Body-sized hit circle so you collide with what you see.
        const sz = this._size(b);
        b.hitR = Math.max(b.hitR || 4.35, (sz.hw + sz.hl * 0.8) / 2);
        this._spawnPhase(1);
        const self = this;
        b._hpRaw = b.hp;
        Object.defineProperty(b, 'hp', {
          configurable: true,
          get() { return self.b === b ? self.pool : b._hpRaw; },
          set(v) {
            if (self.b !== b) { b._hpRaw = v; return; }
            const dmg = self.pool - v;
            if (dmg > 0) self._onDamage(dmg);
          }
        });
      },

      update(b, dt) {
        if (this.b !== b) this._setup(b);
        this._hideMarkers(b);
        const now = performance.now() * 0.001;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, now);
        // Weak points pulse; brighter while the Titan is open after a missed lunge.
        const open = this.state === 'recover';
        this.wps.forEach((w, i) => {
          if (w.hp <= 0) return;
          const pulse = 1 + Math.sin(now * 7 + i) * 0.18 + (open ? 0.35 : 0);
          w.mesh.userData.halo.scale.setScalar(pulse);
          w.mesh.userData.halo.rotation.z += dt * 2;
        });
        const P = this.PHASES[this.phase - 1];
        const fighting = app.phase === 'chase';
        const ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;
        const dxp = app.px - b.x, dzp = app.pz - b.z, d = Math.hypot(dxp, dzp) || 1;
        const toYaw = Math.atan2(dxp, dzp);
        let dy = toYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        let vx = 0, vz = 0, spd = 0;
        if (b.stunTimer > 0) b.stunTimer -= dt;
        const stunned = (b.stunTimer || 0) > 0;
        if (fighting && !stunned) {
          this.st -= dt;
          if (this.state === 'stalk') {
            b.yaw += Math.max(-P.turn * dt, Math.min(P.turn * dt, dy));
            // Hold 12-32 m off its body and circle; close in when you run.
            const hr = b.hitR || 4.35;
            const fwd = d > hr + 32 ? 1 : (d < hr + 12 ? -0.6 : 0);
            const side = Math.sin(now * 0.35) > 0 ? 1 : -1;
            spd = ref * P.move;
            vx = Math.sin(b.yaw) * fwd * spd + Math.cos(b.yaw) * side * spd * 0.45;
            vz = Math.cos(b.yaw) * fwd * spd - Math.sin(b.yaw) * side * spd * 0.45;
            this.lungeCd -= dt;
            if (this.lungeCd <= 0 && d < (b.hitR || 4.35) + 60 && Math.abs(dy) < 0.5) this._startLunge(b);
          } else if (this.state === 'aim') {
            b.yaw += Math.max(-P.turn * 1.6 * dt, Math.min(P.turn * 1.6 * dt, dy));
            if (this.aimLine) {
              this.aimLine.position.set(b.x + Math.sin(b.yaw) * 40, 0.15, b.z + Math.cos(b.yaw) * 40);
              this.aimLine.rotation.y = b.yaw;
              this.aimLine.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(now * 18));
            }
            if (this.st <= 0) { this.state = 'lunge'; this.st = 1.15; this.lungeYaw = b.yaw; this._hideAim(); if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.6, rate: 0.7 }); }
          } else if (this.state === 'lunge') {
            spd = ref * (1.2 + this.phase * 0.08);
            vx = Math.sin(this.lungeYaw) * spd; vz = Math.cos(this.lungeYaw) * spd;
            if (Math.random() < 0.6) FXPool.spawnDriftPuff(b.x, 0.4, b.z, 0xe0f2fe);
            if (!this.lungeHit && d < (b.hitR || 4.35) + 2.2) {
              this.lungeHit = true;
              if (MountSkills.dodging()) MountSkills.onDodged('lunge');
              else if (app.py < 1.5 && app.invulnTimer <= 0) {
                PhysicsArena.losePlayerHearts(0.75, b.x, b.z, 0.6, true);
                PhysicsArena.impVx += (dxp / d) * 30; PhysicsArena.impVz += (dzp / d) * 30;
                ComicHit.show(app.px, 2.4, app.pz, 'big');
              }
            }
            if (this.st <= 0) {
              this.state = 'recover'; this.st = this.lungeHit ? 0.9 : 1.9;
              if (!this.lungeHit) { FXPool.addFloatingText(app.lang === 'en' ? '💫 MISSED! It is open, strike now!' : '💫 빗나감! 빈틈이다, 지금!', '#fde047'); HQVoice.say('duel_open', { prio: 2, cd: 6000 }); }
            }
          } else if (this.state === 'recover') {
            if (this.st <= 0) { this.state = 'stalk'; this.lungeCd = P.lungeCd * (0.8 + Math.random() * 0.4); }
          }
          this._attacks(dt, d, P);
        }
        // Knockback from your hits, then the arena edge.
        b.knockVx = (b.knockVx || 0) * Math.exp(-3 * dt); b.knockVz = (b.knockVz || 0) * Math.exp(-3 * dt);
        b.x += (vx + b.knockVx * 0.35) * dt; b.z += (vz + b.knockVz * 0.35) * dt;
        const bd = Math.hypot(b.x - this.cx, b.z - this.cz), lim = this.R - (b.hitR || 4.35) - 2;
        if (bd > lim) { b.x = this.cx + (b.x - this.cx) / bd * lim; b.z = this.cz + (b.z - this.cz) / bd * lim; }
        b.curSpd = Math.hypot(vx, vz);
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        this._fence();
        if (d < 30) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.12 * (1 - d / 30) * (b.curSpd > 5 ? 1 : 0.4));
      },

      _startLunge(b) {
        this.state = 'aim'; this.st = 0.95; this.lungeHit = false;
        if (!this.aimLine) {
          this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(7, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
        }
        cityWorldGroup.add(this.aimLine); this.aimLine.visible = true;
        FXPool.addFloatingText(app.lang === 'en' ? '⚠️ CHARGE!' : '⚠️ 돌진 준비!', '#f87171');
        HQVoice.say('duel_charge', { prio: 1, cd: 10000 });
      },
      _hideAim() { if (this.aimLine) this.aimLine.visible = false; },

      // The racer cannot leave the arena: the ice wall bounces you back in.
      _fence() {
        const pd = Math.hypot(app.px - this.cx, app.pz - this.cz);
        if (pd > this.R - 2) {
          const ux = (app.px - this.cx) / pd, uz = (app.pz - this.cz) / pd;
          app.px = this.cx + ux * (this.R - 2.2); app.pz = this.cz + uz * (this.R - 2.2);
          PhysicsArena.impVx -= ux * 14; PhysicsArena.impVz -= uz * 14;
          app.speed *= 0.6;
          const now = performance.now();
          if (!this._wallAt || now - this._wallAt > 600) {
            this._wallAt = now;
            FXPool.spawnBurst(app.px + ux * 2, 1.5, app.pz + uz * 2, 0xe0f2fe, 14);
            SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.7, false);
          }
        }
      },

      // Ice spikes on your path and the freezing roar (same tells as the escape stage).
      _attacks(dt, d, P) {
        // Shares the escape stage's ice attacks through a private context (own spike and roar lists).
        const ctx = this._ctx || (this._ctx = Object.create(BonusEscape));
        ctx.spikes = this.spikes; ctx.roars = this.roars; ctx.b = this.b; ctx.spikeCd = ctx.roarCd = 1e9;
        this.spikeCd -= dt;
        if (this.spikeCd <= 0 && this.state === 'stalk') { ctx._castSpikes(this.phase >= 2); this.spikeCd = P.spikeCd * (0.85 + Math.random() * 0.3); }
        this.roarCd -= dt;
        if (this.roarCd <= 0 && d < (this.b.hitR || 4.35) + 40 && this.state === 'stalk') { ctx._castRoar(); this.roarCd = P.roarCd * (0.85 + Math.random() * 0.3); }
        ctx._updateAttacks(dt, d, 0);
      },

      cleanup(keepMood) {
        const b = this.b;
        if (b) {
          const v = this.pool;
          delete b.hp; b.hp = (b._hpRaw != null ? v : 0);
          this.wps.forEach((w) => { if (w.mesh.parent) w.mesh.parent.remove(w.mesh); });
        }
        (this.spikes || []).forEach((k) => { if (k.ring && k.ring.parent) k.ring.parent.remove(k.ring); if (k.ice && k.ice.parent) k.ice.parent.remove(k.ice); });
        (this.roars || []).forEach((r) => { if (r.mesh && r.mesh.parent) r.mesh.parent.remove(r.mesh); });
        this.spikes = []; this.roars = []; this.wps = [];
        this._hideAim();
        this.b = null;
        if (!keepMood) {
          if (this.arena && this.arena.parent) this.arena.parent.remove(this.arena);
          this.arena = null;
          this._atmosphere(false);
          if (this.so) { window.removeEventListener('pointerdown', this._skip); window.removeEventListener('keydown', this._skip); this.so = null; }
          const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        }
      }
    };
