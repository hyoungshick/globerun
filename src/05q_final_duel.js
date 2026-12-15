    // =====================================================================================
    // FINAL DUEL: one-on-one with the Cryo Titan in a blizzard.
    //  - Standoff first: the two face each other across the ice, cut like a western duel.
    //  - No music, only the wind.
    //  - The Titan is huge. A ram anywhere on its body counts.
    //  - Form 1 wears glacier armour: slabs of it come off as it is hit, and when the form's
    //    health is gone the whole body shatters, falls, and rises again as the dark second form.
    //  - It fights, it does not flee: it turns to face you, circles, charges (and slides past,
    //    wide open, when it misses), raises ice spikes and stamps out freezing rings. The second
    //    form adds a sweeping frost beam, falling icicles and chained charges.
    //  - The arena is sheet ice: everything on it slides, the Titan included.
    // =====================================================================================
    const FinalDuel = {
      b: null, form: 1, R: 112, cx: 0, cz: 0, pool: 0,
      FORMS: [
        { hp: 450, move: 0.6, turn: 1.0, gap: [1.5, 2.2] },
        { hp: 315, move: 0.72, turn: 1.25, gap: [1.0, 1.5] }   // the core car
      ],
      // The last fight is meant to be the hardest in the game. After each loss in a row it eases a
      // little (up to three times): less HP and longer breaths between attacks.
      _ease() { const c = app.activeCity, n = (typeof RetryCushion !== 'undefined' && c) ? (RetryCushion.streak[c.id] || 0) : 0; return Math.min(3, n) * GameMode.cur().cushion; },
      _hp(i) { return Math.round(this.FORMS[i].hp * GameMode.cur().finalHp * (1 - 0.08 * this._ease())); },
      // The boss paces itself by what you ride, but only up to a point: fully matching the fast
      // car made it the hardest ride here (the same arena, with everything quicker).
      _ref() { const own = MOUNTS[app.mountId].maxKmh; return Math.min(own, own * 0.5 + 83) * KMH_TO_MPS; },

      // ---------------------------------------------------------------- standoff
      // quick: a retry skips the cut and goes straight to the count.
      beginStandoff(done, quick) {
        const b = world.boss;
        if (!b || !b.mesh) return false;
        this._dim0 = null;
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
        app.camYaw = app.heading;
        this._setup(b);   // the armour is on from the first shot
        if (typeof MonsterModelVault !== 'undefined') { MonsterModelVault.ensure('titan_core', 30000); MonsterModelVault.ensure('player_car', 30000); }
        if (quick) { if (done) done(); return true; }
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
        if (so.kind === 'break') { this._updateBreak(rawDt); return; }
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
        // The head of the sculpted Titan sits near the top of the body, just forward of centre.
        const eye = new THREE.Vector3(b.x + Math.sin(b.yaw) * size.hl * 0.6, this._dims(b).h * 0.84, b.z + Math.cos(b.yaw) * size.hl * 0.6);
        const shot = t < 2.4 ? 0 : (t < 3.8 ? 1 : (t < 5.2 ? 2 : (t < 6.6 ? 3 : 4)));
        if (shot !== so.shot) {
          so.shot = shot;
          if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: shot === 4 ? 0.55 : 0.18, rate: shot === 4 ? 0.5 : 0.8 });
          const cap = document.getElementById('duelCaption');
          if (cap) {
            if (shot === 2) { cap.className = 'dc-line'; cap.textContent = en ? '"So you came. Then freeze."' : '"왔구나. 그렇다면 얼어붙어라."'; HQVoice.say('story_fn2', { prio: 2, cd: 0, maxDelay: 1500, noSub: true }); }
            else if (shot === 4) { HQVoice.say('duel_start', { prio: 2, cd: 0, maxDelay: 1500, noSub: true }); cap.className = 'dc-title'; cap.innerHTML = `<b>${en ? 'DUEL' : '결투'}</b><small>${en ? 'Ram it. Break its armour.' : '들이받아 얼음 갑옷을 부숴라'}</small>`; }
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
          this.fog = { d: 0.004, hex: 0xdbe7f3 };
          sc.fog = new THREE.FogExp2(this.fog.hex, this.fog.d);
          if (!fx) { fx = document.createElement('div'); fx.id = 'duelBlizzard'; document.body.appendChild(fx); }
          fx.classList.remove('hidden');
          SoundStudio.silenceBgm = true; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          this._wind(true);
        } else {
          this.fog = null;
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

      // ---------------------------------------------------------------- size and contact
      // Half-width, half-depth and height of the visible body, measured from the model itself.
      _dims(b) {
        if (this.car && b.mesh === this.car && this._carDim) return this._carDim;
        const k = (b.mesh.scale.x || 1) / (b._duelScale0 || b.mesh.scale.x || 1);
        if (!this._dim0 || this._dimFor !== b) {
          const ud = b.mesh.userData, ch = ud.chassis, S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
          const box = new THREE.Box3(), tb = new THREE.Box3(), inv = new THREE.Matrix4(), m = new THREE.Matrix4();
          b.mesh.updateMatrixWorld(true);
          if (ch && ud.deformMeshes && ud.deformMeshes.length) {
            if (inv.invert) inv.copy(ch.matrixWorld).invert(); else inv.getInverse(ch.matrixWorld);
            ud.deformMeshes.forEach((o) => {
              if (!o.geometry) return;
              if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
              m.multiplyMatrices(inv, o.matrixWorld);
              tb.copy(o.geometry.boundingBox).applyMatrix4(m); box.union(tb);
            });
          }
          const r = (b._duelR0 || 8.7);
          this._dimFor = b;
          this._dim0 = box.isEmpty()
            ? { hw: r * 1.1, hd: r * 0.6, h: r * 2.2 }
            : { hw: (box.max.x - box.min.x) / 2 * S0, hd: (box.max.z - box.min.z) / 2 * S0, h: box.max.y * S0 };
        }
        const d = this._dim0;
        return { hw: d.hw * k, hd: d.hd * k, h: d.h * k, k };
      },
      // Kept for the standoff shots.
      _size(b) { const d = this._dims(b); return { r: d.hw, h: d.h * 0.66, hw: d.hw, hl: d.hd }; },

      // The body is wide and shallow, so the contact outline is an ellipse, not a circle:
      // you touch it where you see it, from the front as well as from the side.
      _contactR(b, wx, wz) {
        const d = this._dims(b), a = d.hw * 0.82, c = Math.max(d.hd * 1.05, a * 0.5);
        const dx = wx - b.x, dz = wz - b.z, n = Math.hypot(dx, dz) || 1;
        const lx = (dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) / n, lz = (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / n;
        return (a * c) / Math.sqrt(c * c * lx * lx + a * a * lz * lz);
      },

      // How far the chase camera should tip up: full when the Titan is close and ahead.
      camLift() {
        const b = this.b;
        if (!b || app.mode !== 'driving' || (this.car && b.mesh === this.car)) return 0;
        const dx = b.x - app.px, dz = b.z - app.pz, d = Math.hypot(dx, dz) || 1;
        const ahead = (dx * Math.sin(app.heading) + dz * Math.cos(app.heading)) / d;
        return Math.max(0, Math.min(1, (100 - d) / 60)) * Math.max(0, Math.min(1, (ahead - 0.15) / 0.5));
      },

      // Nothing is armoured: a ram anywhere on the body counts.
      armored() { return false; },

      // ---------------------------------------------------------------- ice shards
      _shardInit() {
        if (!this.sh) {
          const N = 170;
          const geo = new THREE.OctahedronGeometry(1, 0); geo.scale(0.55, 1.25, 0.4);
          const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x38bdf8, emissiveIntensity: 0.22, roughness: 0.12, metalness: 0.05, flatShading: true }), N);
          im.frustumCulled = false; im.visible = false;
          const o = new THREE.Object3D(), col = new THREE.Color(0xdbeafe);
          o.scale.setScalar(0); o.updateMatrix();
          const parts = [];
          for (let i = 0; i < N; i++) { im.setMatrixAt(i, o.matrix); im.setColorAt(i, col); parts.push({ life: 0 }); }
          this.sh = { im, parts, cur: 0, o, col, N, live: 0 };
        }
        if (!this.sh.im.parent) cityWorldGroup.add(this.sh.im);
      },
      _shard(x, y, z, vx, vy, vz, size, hex, life) {
        this._shardInit();
        const s = this.sh, i = s.cur, p = s.parts[i];
        s.cur = (s.cur + 1) % s.N;
        p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = size;
        p.rx = Math.random() * 6; p.ry = Math.random() * 6; p.wx = (Math.random() - 0.5) * 14; p.wy = (Math.random() - 0.5) * 14;
        s.im.setColorAt(i, s.col.setHex(hex));
        if (s.im.instanceColor) s.im.instanceColor.needsUpdate = true;
        s.im.visible = true;
      },
      // A spray of ice from a point, thrown mostly along (ux, uz).
      _shardBurst(x, y, z, n, power, size, ux, uz, dark) {
        const pal = dark ? [0x4338ca, 0x6d5bd0, 0xa5b4fc, 0xe0e7ff] : [0xffffff, 0xdbeafe, 0xbae6fd, 0x7dd3fc];
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, r = power * (0.35 + Math.random() * 0.65);
          this._shard(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, z + (Math.random() - 0.5) * 2,
            Math.cos(a) * r + (ux || 0) * power * 0.7, power * (0.3 + Math.random() * 0.75), Math.sin(a) * r + (uz || 0) * power * 0.7,
            size * 0.5 * (0.45 + Math.random() * 0.9), pal[Math.floor(Math.random() * pal.length)], 1.5 + Math.random() * 1.6);
        }
      },
      _shardTick(dt) {
        const s = this.sh;
        if (!s || !s.im.visible) return;
        let live = 0;
        const pull = this.pull;
        for (let i = 0; i < s.N; i++) {
          const p = s.parts[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          if (pull) {
            // Drawn back into the body (the re-forming Titan).
            const dx = pull.x - p.x, dy = pull.y - p.y, dz = pull.z - p.z, dd = Math.hypot(dx, dy, dz) || 1;
            p.vx += (dx / dd * 70 - p.vx) * Math.min(1, dt * 3); p.vy += (dy / dd * 70 - p.vy) * Math.min(1, dt * 3); p.vz += (dz / dd * 70 - p.vz) * Math.min(1, dt * 3);
            if (dd < 3) p.life = 0;
          } else {
            p.vy -= 28 * dt;
          }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          const fl = p.s * 0.35;
          if (!pull && p.y < fl) {
            // Ice on ice: a small bounce, then a long slide.
            p.y = fl; p.vy = p.vy < -4 ? -p.vy * 0.32 : 0;
            const f = Math.exp(-0.9 * dt); p.vx *= f; p.vz *= f; p.wx *= 0.9; p.wy *= 0.9;
          }
          p.rx += p.wx * dt; p.ry += p.wy * dt;
          s.o.position.set(p.x, p.y, p.z); s.o.rotation.set(p.rx, p.ry, 0);
          s.o.scale.setScalar(p.life <= 0 ? 0 : p.s * Math.min(1, p.life / 0.4));
          s.o.updateMatrix(); s.im.setMatrixAt(i, s.o.matrix);
          if (p.life > 0) live++;
        }
        s.im.instanceMatrix.needsUpdate = true;
        if (!live) s.im.visible = false;
      },

      // ---------------------------------------------------------------- the two forms
      // Form 1 wears slabs of glacier ice that are knocked off in stages; form 2 is the dark
      // glacier itself with a crown of crystal.
      _buildArmour(b) {
        const ud = b.mesh.userData, ch = ud.chassis;
        if (!ch) return;
        const d = this._dims(b), S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
        const hw = d.hw / d.k / S0, hd = d.hd / d.k / S0, h = d.h / d.k / S0;
        const mat = new THREE.MeshStandardMaterial({ color: 0xd6f1ff, emissive: 0x38bdf8, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, flatShading: true });
        const geo = new THREE.CylinderGeometry(0.72, 1, 0.5, 6);
        // [angle round the body, height, size]: chest, shoulders, back, hips.
        const spots = [[0, 0.62, 0.3], [0.7, 0.78, 0.26], [-0.7, 0.78, 0.26], [Math.PI, 0.66, 0.32], [2.3, 0.74, 0.25], [-2.3, 0.74, 0.25], [1.5, 0.4, 0.24], [-1.5, 0.4, 0.24], [0, 0.36, 0.24]];
        this.armour = spots.map(([a, hy, sz], i) => {
          const m = new THREE.Mesh(geo, mat);
          const px = Math.sin(a) * hw * 0.86, pz = Math.cos(a) * hd * 1.02;
          m.position.set(px, h * hy, pz);
          m.lookAt(px * 3, h * hy, pz * 3 + (Math.abs(pz) < 0.01 ? 0.001 : 0));
          m.rotateX(Math.PI / 2);
          m.scale.set(hw * sz * 0.95, 1, hw * sz * 0.95);
          ch.add(m);
          return { m, a, gone: false, order: i };
        });
        this._armourMat = mat;
      },
      // Knocks off the n slabs nearest the side that was hit.
      _dropArmour(n, wx, wz) {
        const b = this.b;
        if (!this.armour || !b) return;
        const dx = wx - b.x, dz = wz - b.z;
        const ha = Math.atan2(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw), dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw));
        const left = this.armour.filter((p) => !p.gone).sort((p, q) => Math.abs(Math.atan2(Math.sin(p.a - ha), Math.cos(p.a - ha))) - Math.abs(Math.atan2(Math.sin(q.a - ha), Math.cos(q.a - ha))));
        const v = new THREE.Vector3();
        left.slice(0, n).forEach((p) => {
          p.gone = true;
          p.m.getWorldPosition(v);
          if (p.m.parent) p.m.parent.remove(p.m);
          const ox = v.x - b.x, oz = v.z - b.z, on = Math.hypot(ox, oz) || 1;
          this._shardBurst(v.x, v.y, v.z, 12, 20, 1.5, ox / on, oz / on);
          FXPool.spawnShockwave(v.x, Math.max(0.4, v.y * 0.4), v.z, 0xbae6fd, 9);
        });
      },

      _saveLook(b) {
        this._orig = [];
        (b.mesh.userData.deformMeshes || []).forEach((o) => {
          const m = o.material;
          if (m && m.color) this._orig.push({ m, color: m.color.clone(), emissive: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity, emap: m.emissiveMap || null, rough: m.roughness });
        });
      },
      // k: 0 = form 1 as built, 1 = fully the dark glacier. dead > 0 greys it out (the broken beat).
      _tint(k, dead, glow) {
        (this._orig || []).forEach((r) => {
          const m = r.m;
          m.color.copy(r.color).lerp(this._c1 || (this._c1 = new THREE.Color(0x2b2a78)), k);
          if (dead) m.color.lerp(this._c2 || (this._c2 = new THREE.Color(0x4b5563)), dead);
          if (m.emissive) {
            if (k > 0 && m.map && m.emissiveMap !== m.map) { m.emissiveMap = m.map; m.needsUpdate = true; }
            m.emissive.setHex(0x7c3aed);
            m.emissiveIntensity = (glow != null ? glow : k * 0.3);
          }
        });
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;  // hit flash re-reads the new base
      },
      _restoreLook() {
        (this._orig || []).forEach((r) => {
          r.m.color.copy(r.color);
          if (r.emissive) r.m.emissive.copy(r.emissive);
          r.m.emissiveIntensity = r.ei;
          if (r.m.emissiveMap !== r.emap) { r.m.emissiveMap = r.emap; r.m.needsUpdate = true; }
        });
        this._orig = null;
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;
      },
      // The crown and the ring of ice that circles the second form.
      _buildCrown(b) {
        const ud = b.mesh.userData, ch = ud.chassis;
        if (!ch || this.crown) return;
        const d = this._dims(b), S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
        const hw = d.hw / d.k / S0, hd = d.hd / d.k / S0, h = d.h / d.k / S0;
        const g = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, toneMapped: false });
        const mat2 = new THREE.MeshStandardMaterial({ color: 0x312e81, emissive: 0x818cf8, emissiveIntensity: 0.9, roughness: 0.1, flatShading: true });
        for (let i = 0; i < 9; i++) {
          const t = (i - 4) / 4, len = hw * (0.75 - Math.abs(t) * 0.3);
          const m = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.09, len, 5), i % 2 ? mat2 : mat);
          m.position.set(t * hw * 0.8, h * (0.92 - Math.abs(t) * 0.16) + len * 0.3, -hd * 0.35);
          m.rotation.z = -t * 0.75; m.rotation.x = -0.3;
          g.add(m);
        }
        const halo = new THREE.Group(); halo.position.y = h * 0.5;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const m = new THREE.Mesh(new THREE.OctahedronGeometry(hw * (0.05 + (i % 3) * 0.02), 0), i % 2 ? mat : mat2);
          m.position.set(Math.sin(a) * hw * 1.25, Math.sin(a * 3) * h * 0.08, Math.cos(a) * hw * 1.25);
          halo.add(m);
        }
        // The heart of the glacier, bared in the chest and the back.
        [1, -1].forEach((sgn) => {
          const core = new THREE.Mesh(new THREE.OctahedronGeometry(hw * 0.13, 0), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, toneMapped: false, fog: false }));
          const glowM = new THREE.Mesh(new THREE.SphereGeometry(hw * 0.24, 14, 10), new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          core.position.set(0, h * 0.6, sgn * hd * 0.95); glowM.position.copy(core.position);
          g.add(core, glowM);
        });
        g.add(halo); g.userData.halo = halo;
        g.scale.setScalar(0.001);
        ch.add(g); this.crown = g;
      },

      _hud() {
        let el = document.getElementById('duelForm');
        if (!el) { el = document.createElement('div'); el.id = 'duelForm'; document.body.appendChild(el); }
        const en = app.lang === 'en';
        const key = this.form + (this.enraged ? 'e' : '') + app.lang;
        if (this._hudKey !== key) {
          this._hudKey = key;
          el.className = 'df-' + this.form + (this.enraged ? ' df-rage' : '');
          el.innerHTML = this.form === 1
            ? `<i></i><i class="off"></i><span>${en ? 'GLACIER ARMOUR' : '빙하 갑옷'}</span>`
            : `<i></i><i></i><span>${this.enraged ? (en ? 'ABSOLUTE ZERO' : '절대영도') : (en ? 'HEART OF THE GLACIER' : '빙하의 심장')}</span>`;
        }
        el.classList.toggle('hidden', app.mode !== 'driving' || !this.b);
      },

      // ---------------------------------------------------------------- damage
      _onDamage(dmg) {
        const b = this.b;
        if (!b || this.breaking) return;
        const F = this.FORMS[this.form - 1];
        const dx = app.px - b.x, dz = app.pz - b.z, dn = Math.hypot(dx, dz) || 1, ux = dx / dn, uz = dz / dn;
        const hx = app.px - ux * 2.2, hz = app.pz - uz * 2.2;
        const open = this.state === 'recover' && this.openBonus;
        if (open) {
          dmg *= 1.5;
          FXPool.addFloatingText(app.lang === 'en' ? '💥 OPENING HIT! x1.5' : '💥 빈틈 공격! 피해 1.5배', '#fde047');
          HQVoice.say('duel_bonus', { prio: 1, cd: 9000, maxDelay: 800 });
        }
        const before = this.pool / F.hp;
        this.pool = Math.max(0, this.pool - dmg);
        const after = this.pool / F.hp;
        const big = Math.min(1, dmg / 60);
        // Every hit: ice flies and glass cracks.
        this._shardBurst(hx, 2.4, hz, Math.round(8 + big * 14), 13 + big * 9, 0.7 + big * 0.5, ux, uz, this.form === 2);
        // No freeze frame: the whole game pausing on every ram reads as a stutter. The monster
        // shudders (ImpactFeel) and the camera kicks instead.
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.45 + big * 0.35);
        if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_' + Math.floor(Math.random() * 3), { gain: 0.5 + big * 0.3, rate: 0.85 + Math.random() * 0.3 });
        const stage = (f) => (f <= 0 ? 4 : (f <= 0.25 ? 3 : (f <= 0.5 ? 2 : (f <= 0.75 ? 1 : 0))));
        if (stage(after) > stage(before) && after > 0) {
          // A stage of damage: slabs come off (form 1) or the body cracks open further (form 2).
          const en = app.lang === 'en';
          if (this.form === 1) {
            this._dropArmour(3, app.px, app.pz);
            FXPool.addFloatingText(en ? '🧊 ARMOUR BREAKING!' : '🧊 얼음 갑옷이 떨어져 나간다!', '#bae6fd');
            HQVoice.say('duel_crack', { prio: 1, cd: 4000, maxDelay: 1000 });
          } else {
            this._shardBurst(b.x, this._dims(b).h * 0.5, b.z, 26, 24, 1.6, ux, uz, true);
            FXPool.addFloatingText(en ? '💥 IT IS CRACKING!' : '💥 몸이 갈라진다!', '#c4b5fd');
            HQVoice.say('duel_split', { prio: 1, cd: 4000, maxDelay: 1000 });
            this._cracks = stage(after);
          }
          if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, false);
          if (typeof SfxBank !== 'undefined') SfxBank.play('break_0', { gain: 0.8, rate: 0.8 });
          FeelFX.flash = Math.max(FeelFX.flash, 0.3); FeelFX.flashColor.setHex(0xe0f2fe);
          FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.6);
          FeelFX.vibrate([0, 60, 30, 90]);
          b.stunTimer = Math.max(b.stunTimer || 0, 0.9);
          this._cancelAttack();
        }
        if (this.form === 2 && !this.enraged && after <= 0.4 && after > 0) this._enrage();
        if (this.pool <= 0 && this.form === 1) {
          // The armour is gone: it shatters and comes back as its second form. The pool is
          // refilled now so the ram that broke it does not also end the fight.
          this.form = 2;
          this.pool = this._hp(1); b.maxHp = this.pool;
          this.breaking = true; this.breakHit = { ux, uz };
          this._cancelAttack();
        }
      },

      _enrage() {
        const b = this.b, en = app.lang === 'en';
        this.enraged = true;
        this._cancelAttack();
        b.stunTimer = Math.max(b.stunTimer || 0, 1.1);
        FXPool.spawnShockwave(b.x, 0.4, b.z, 0xc4b5fd, 30);
        FXPool.spawnShockwave(b.x, 4, b.z, 0xffffff, 20);
        FeelFX.flash = Math.max(FeelFX.flash, 0.4); FeelFX.flashColor.setHex(0xc4b5fd);
        FeelFX.rollTrauma = 1;
        SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX();
        HQVoice.say('duel_phase3', { prio: 2, cd: 0, maxDelay: 2500 });
        this._banner(en ? 'THE TITAN RAGES' : '타이탄이 폭주한다', en ? 'ABSOLUTE ZERO' : '절대영도', 3);
        const sc = RenderFX.composer.passes[0].scene;
        if (this.fog) this.fog.d = 0.0058;
        if (sc.fog && sc.fog.density != null) sc.fog.density = 0.0058;
      },

      _banner(top, main, cls) {
        let el = document.getElementById('phaseBanner');
        if (!el) { el = document.createElement('div'); el.id = 'phaseBanner'; document.body.appendChild(el); }
        el.innerHTML = `<div class="pb-top">${top}</div><div class="pb-main">${main}</div>`;
        el.className = 'pb-' + cls;
        void el.offsetWidth; el.classList.add('pb-show');
        clearTimeout(this._bannerT);
        this._bannerT = setTimeout(() => el.classList.remove('pb-show'), 2400);
      },

      // ---------------------------------------------------------------- break and transform
      // A short cut: the armour bursts, the Titan drops, the ice on the floor streams back into
      // it, and it rises as the second form. The stage clock is held while this plays.
      _beginBreak() {
        const b = this.b;
        this.breaking = false;
        this._clearHazards();
        this.so = { kind: 'break', t: 0, t0: performance.now(), step: -1, ux: this.breakHit.ux, uz: this.breakHit.uz, side: Math.random() < 0.5 ? 1 : -1 };
        app.mode = 'duelStandoff';
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0; PhysicsArena.vLat = 0; PhysicsArena.impVx = PhysicsArena.impVz = 0;
        app.keys.up = app.keys.down = false;
        document.getElementById('drivingHud').classList.add('hidden');
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        this._skip = () => { if (this.so && this.so.kind === 'break' && this.so.t > 1.0 && this.so.t < 3.4) this.so.t0 = performance.now() - 3400; };
        window.addEventListener('pointerdown', this._skip);
        window.addEventListener('keydown', this._skip);
        this._hud();
      },

      _updateBreak(rawDt) {
        const so = this.so, b = this.b;
        so.t = Math.max(so.t, (performance.now() - so.t0) / 1000);
        const t = so.t, en = app.lang === 'en', d = this._dims(b), H = d.h;
        const now = performance.now() * 0.001;
        const step = t < 0.6 ? 0 : (t < 2.3 ? 1 : (t < 3.5 ? 2 : (t < 5.4 ? 3 : 4)));
        const cap = document.getElementById('duelCaption');
        const k = (a, c) => Math.min(1, Math.max(0, (t - a) / (c - a)));
        if (step !== so.step) {
          so.step = step;
          if (step === 0) {
            FeelFX.flash = Math.max(FeelFX.flash, 0.55); FeelFX.flashColor.setHex(0xffffff);
            if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_0', { gain: 0.8, rate: 0.7 });
            HQVoice.say('duel_allbroken', { prio: 2, cd: 0, maxDelay: 800 });
          } else if (step === 1) {
            // The armour bursts.
            (this.armour || []).forEach((p) => { if (!p.gone && p.m.parent) p.m.parent.remove(p.m); p.gone = true; });
            for (let i = 0; i < 6; i++) this._shardBurst(b.x + (Math.random() - 0.5) * d.hw, H * (0.2 + Math.random() * 0.7), b.z + (Math.random() - 0.5) * d.hw, 22, 34, 2.2, 0, 0);
            if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, true);
            FXPool.spawnShockwave(b.x, 0.4, b.z, 0xe0f2fe, 34); FXPool.spawnShockwave(b.x, H * 0.5, b.z, 0xffffff, 24);
            FXPool.spawnMetalDebris(b.x, H * 0.5, b.z, b.spec.primaryHex, 0xffffff, 60);
            FeelFX.flash = Math.max(FeelFX.flash, 0.85); FeelFX.flashColor.setHex(0xe0f2fe);
            FeelFX.rollTrauma = 1; FeelFX.vibrate([0, 120, 40, 160]);
            SoundStudio.playHeavyMetalCrash(1.8, false);
            if (typeof SfxBank !== 'undefined') { SfxBank.play('break_0', { gain: 1, rate: 0.6 }); SfxBank.play('lowboom_1', { gain: 0.8, rate: 0.5 }); }
            if (cap) { cap.className = 'dc-title'; cap.innerHTML = `<b style="font-size:46px;letter-spacing:0.12em;color:#e0f2fe">${en ? 'ARMOUR SHATTERED' : '빙하 갑옷 파괴'}</b>`; }
          } else if (step === 2) {
            // It is not over: the ice streams back in.
            this.pull = { x: b.x, y: H * 0.45, z: b.z };
            if (this.sh) this.sh.parts.forEach((p) => { if (p.life > 0) p.life = Math.max(p.life, 1.3); });
            HQVoice.say('duel_phase2', { prio: 2, cd: 0, maxDelay: 800, noSub: true });
            if (cap) { cap.className = 'dc-line'; cap.textContent = en ? '"You crack my ice... Then I will become the glacier itself!"' : '"내 얼음을 깨뜨렸구나... 그렇다면 빙하 그 자체가 되어 주마!"'; }
            if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.6, rate: 0.5 });
          } else if (step === 3) {
            // The shell bursts apart and its heart comes out as a small, fast ice car.
            this.pull = null;
            for (let i = 0; i < 7; i++) this._shardBurst(b.x + (Math.random() - 0.5) * d.hw, H * (0.15 + i * 0.12), b.z + (Math.random() - 0.5) * d.hw, 20, 40, 2.4, 0, 0, true);
            FXPool.spawnShockwave(b.x, 0.4, b.z, 0x818cf8, 44); FXPool.spawnShockwave(b.x, 0.6, b.z, 0xffffff, 30); FXPool.spawnShockwave(b.x, H * 0.4, b.z, 0xc4b5fd, 26);
            FXPool.spawnMetalDebris(b.x, H * 0.4, b.z, 0x1e3a8a, 0xbae6fd, 70);
            FeelFX.flash = Math.max(FeelFX.flash, 0.9); FeelFX.flashColor.setHex(0xc4b5fd);
            FeelFX.rollTrauma = 1; FeelFX.vibrate([0, 200]);
            SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX();
            if (typeof SfxBank !== 'undefined') { SfxBank.play('lowboom_1', { gain: 1, rate: 0.45 }); SfxBank.play('glass_heavy_1', { gain: 0.9, rate: 0.6 }); }
            if (cap) { cap.className = ''; cap.textContent = ''; }
            this._banner(en ? 'FINAL FORM' : '최종 변신', en ? 'HEART OF THE GLACIER' : '빙하의 심장', 2);
            this._swapToCar(b);
            // The silence ends here: the battle music comes in with the second form.
            SoundStudio.silenceBgm = false; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          }
        }
        // Body: shudder, drop, lie dark, then rise.
        const base = b._duelScale0 || 1;
        let sc = base, sink = 0, lean = 0, tint = 0, dead = 0, glow = 0, jit = 0;
        if (step === 0) { jit = 0.5 * k(0, 0.6); glow = 0.9 * Math.abs(Math.sin(t * 40)); }
        else if (step === 1) { const p = k(0.6, 1.1); sink = p * H * 0.16; lean = p * 0.34; dead = p; jit = 0.15 * (1 - p); }
        else if (step === 2) { const p = k(2.3, 3.5); sink = H * 0.16; lean = 0.34; dead = 1 - p * 0.5; tint = p; glow = p * p * 1.6 * (0.7 + 0.3 * Math.sin(t * 30)); jit = 0.25 * p; }
        else {
          const p = k(3.5, 3.95), e = 1 - Math.pow(1 - p, 3);
          sc = base * (1 + 0.24 * (e + Math.sin(p * Math.PI) * 0.18));
          sink = H * 0.16 * (1 - e); lean = 0.34 * (1 - e) - 0.12 * Math.sin(p * Math.PI); tint = 1; glow = 0.3 + (1 - p) * 1.6;
          if (this.crown) this.crown.scale.setScalar(Math.max(0.001, e * (1 + Math.sin(p * Math.PI) * 0.35)));
        }
        if (this.car && b.mesh === this.car) {
          // The core car revs where the Titan stood: it pops up, settles, and spins its wheels.
          const p = k(3.5, 4.1), pop = 1 + Math.sin(Math.min(1, p) * Math.PI) * 0.25;
          this.car.scale.setScalar(Math.max(0.05, Math.min(1, p * 2.2)) * pop);
          this.car.position.set(b.x + (Math.random() - 0.5) * 0.15, 0.04 + Math.max(0, Math.sin(p * Math.PI)) * 2.2, b.z);
          this.car.rotation.set(0, b.yaw + Math.sin(t * 30) * 0.05, 0);
          if (Math.random() < 0.6) FXPool.spawnDriftPuff(b.x - Math.sin(b.yaw) * 3, 0.3, b.z - Math.cos(b.yaw) * 3, 0xe0f2fe);
        } else {
          this._tint(tint, dead, glow);
          b.mesh.scale.setScalar(sc);
          if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, rawDt, now);
          b.mesh.position.set(b.x + (Math.random() - 0.5) * jit, 0.04 - sink, b.z + (Math.random() - 0.5) * jit);
          b.mesh.rotation.set(lean, b.yaw, 0);
        }
        if (this.crown && this.crown.userData.halo) this.crown.userData.halo.rotation.y += rawDt * 1.4;
        if (step === 2 && Math.random() < 0.7) {
          // Ice lifts off the arena floor towards it.
          const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 40;
          this._shard(b.x + Math.cos(a) * r, 0.4, b.z + Math.sin(a) * r, 0, 6, 0, 0.8 + Math.random() * 1.2, Math.random() < 0.5 ? 0xbae6fd : 0x818cf8, 1.3);
        }
        this._shardTick(rawDt);
        playerRoot.position.set(app.px, 0.04, app.pz);
        // Camera: from beside the racer, then close on the fallen Titan, then low under the risen one.
        const ux = so.ux, uz = so.uz, sx = -uz * so.side, sz = ux * so.side;
        const shake = (step === 1 ? 0.6 * (1 - k(0.6, 1.4)) : (step === 2 ? 0.25 * k(2.3, 3.5) : (step === 3 ? 0.8 * (1 - k(3.5, 4.4)) : 0)));
        const jx = (Math.random() - 0.5) * shake, jy = (Math.random() - 0.5) * shake;
        if (step <= 1) {
          const p = k(0, 2.3), dist = d.hw + 30 + p * 6;
          camera.fov = 48; camera.position.set(b.x + ux * dist + sx * 16 + jx, 5 + p * 2 + jy, b.z + uz * dist + sz * 16);
          camera.lookAt(b.x, H * 0.36, b.z);
        } else if (step === 2) {
          const p = k(2.3, 3.5), dist = d.hw + 22 - p * 4;
          camera.fov = 40; camera.position.set(b.x + ux * dist - sx * 12 + jx, 3.2 + jy, b.z + uz * dist - sz * 12);
          camera.lookAt(b.x, H * 0.32, b.z);
        } else {
          // Low and close on the car that came out of the Titan.
          const p = k(3.5, 5.4), dist = 11 + p * 5;
          camera.fov = 50; camera.position.set(b.x + Math.sin(b.yaw) * dist + Math.cos(b.yaw) * 4 + jx, 1.6 + p * 1.2 + jy, b.z + Math.cos(b.yaw) * dist - Math.sin(b.yaw) * 4);
          camera.lookAt(b.x, 1.2, b.z);
        }
        // Keep the camera inside the ring of ice peaks so nothing stands in front of the lens.
        const cd = Math.hypot(camera.position.x - this.cx, camera.position.z - this.cz), cl = this.R - 12;
        if (cd > cl) {
          camera.position.x = this.cx + (camera.position.x - this.cx) / cd * cl; camera.position.z = this.cz + (camera.position.z - this.cz) / cd * cl;
          camera.lookAt(b.x, step === 3 ? 1.2 : H * 0.34, b.z);
        }
        camera.updateProjectionMatrix();
        if (step === 4) this._endBreak();
      },

      _endBreak() {
        const so = this.so, b = this.b; this.so = null;
        window.removeEventListener('pointerdown', this._skip);
        window.removeEventListener('keydown', this._skip);
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        if (!this.car || b.mesh !== this.car) this._swapToCar(b);
        this.car.scale.setScalar(1); this.car.rotation.set(0, b.yaw, 0); this.car.position.set(b.x, 0.04, b.z);
        this.pull = null;
        this.cv = 0; this.cvx = 0; this.cvz = 0; this.mineCd = 2.2; this.turnCd = 4.5; this.wp = null; this.state = 'flee';
        this._tip('🚗 빙하의 심장을 쫓아가 들이받아요!', '🚗 Chase the Heart and ram it!', 2.6);
        HQVoice.say('duel_core', { prio: 2, cd: 0, maxDelay: 1500 });
        b.finalPhase = 3; b.isTransformed = true;
        // Thrown clear by the blast, facing it, a moment of safety, and straight back in.
        const d = this._dims(b), out = 30;
        let px = b.x + so.ux * out, pz = b.z + so.uz * out;
        const pd = Math.hypot(px - this.cx, pz - this.cz);
        if (pd > this.R - 8) { px = this.cx + (px - this.cx) / pd * (this.R - 8); pz = this.cz + (pz - this.cz) / pd * (this.R - 8); }
        app.px = px; app.pz = pz; app.heading = Math.atan2(b.x - px, b.z - pz); app.camYaw = app.heading;
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0; PhysicsArena.vLat = 0;
        app.invulnTimer = Math.max(app.invulnTimer || 0, 2.0);
        PhysicsArena.bossHitCooldown = Math.max(PhysicsArena.bossHitCooldown || 0, 0.6);
        if (PhysicsArena.grind) PhysicsArena.grind = null;
        this.gap = 1.6; this.lastAtk = '';
        app.mode = 'driving';
        document.getElementById('drivingHud').classList.remove('hidden');
        this._hud();
      },

      // ---------------------------------------------------------------- the fight
      _setup(b) {
        this.cleanup(true);
        this._ramSaid = false;
        this.b = b; this.form = 1; this.state = 'stalk'; this.st = 0; this.enraged = false; this.breaking = false; this._cracks = 0;
        b._duelScale0 = b._duelScale0 || b.mesh.scale.x || 1; b._duelR0 = b._duelR0 || b.hitR || 8.7;
        b.finalPhase = 1; b.phaseSpeedMult = 1; b.phaseWeaponMult = 1; b.breaks = {};
        this.zones = []; this.rings = []; this.mines = []; this.vx = 0; this.vz = 0;
        if (typeof MonsterModelVault !== 'undefined') MonsterModelVault.ensure('titan_core', 30000);
        this.gap = 2.4; this.lastAtk = ''; this.chain = 0;
        this._dim0 = null;
        this._ensureArena();
        this._atmosphere(true);
        this._hideMarkers(b);
        this._saveLook(b);
        this._buildArmour(b);
        this.pool = this._hp(0); b.maxHp = this.pool;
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
        this._hud();
      },

      _safe() { return app.py > 0.7 || app.superDashTimer > 0 || app.hyperWarpTimer > 0 || app.invulnTimer > 0; },
      // cause: what hit you, said in plain words so the player learns each attack.
      _hurt(hearts, x, z, knock, cause) {
        if (MountSkills.dodging()) { MountSkills.onDodged('duel'); return false; }
        if (this._safe()) return false;
        PhysicsArena.losePlayerHearts(hearts, x, z, 0.5, true);
        this.hurtLog = this.hurtLog || {}; this.hurtLog[cause || '?'] = (this.hurtLog[cause || '?'] || 0) + 1;
        if (cause) {
          const C = this.CAUSE[cause];
          if (C) { FXPool.addFloatingText(app.lang === 'en' ? C[1] : C[0], '#f87171'); this._tip(C[2], C[3], 1.6, 'hit'); }
        }
        if (knock) {
          const dx = app.px - x, dz = app.pz - z, n = Math.hypot(dx, dz) || 1;
          PhysicsArena.impVx += dx / n * knock; PhysicsArena.impVz += dz / n * knock;
        }
        ComicHit.show(app.px, 2.4, app.pz, hearts >= 0.75 ? 'big' : 'small');
        return true;
      },

      _say(ko, en, color) { FXPool.addFloatingText(app.lang === 'en' ? en : ko, color || '#f87171'); },

      // [ko hit text, en hit text, ko tip, en tip]: what hit you and how to avoid it next time.
      CAUSE: {
        charge: ['💥 돌진에 맞았다!', '💥 Hit by the charge!', '빨간 선이 보이면 옆으로 비켜요', 'Red line: steer off it'],
        spikes: ['💥 얼음 가시에 맞았다!', '💥 Hit by ice spikes!', '빨간 원이 차기 전에 빠져나가요', 'Leave a red circle before it fills'],
        ring: ['🥶 충격파에 얼었다!', '🥶 Caught by the shockwave!', '퍼지는 고리는 점프나 구르기로 넘어요', 'Jump or roll over the ring'],
        beam: ['💥 냉기 광선에 맞았다!', '💥 Hit by the frost beam!', '광선이 도는 방향 반대로 달려요', 'Drive against the sweep'],
        mine: ['💥 얼음 지뢰를 밟았다!', '💥 You hit an ice mine!', '깜빡이는 지뢰는 피해서 달려요', 'Steer round the blinking mines'],
        ram: ['💥 정면으로 들이받혔다!', '💥 Rammed head-on!', '돌진하는 차 정면에 서지 마요', 'Get out of its way when it turns']
      },
      // A big instruction in the middle of the screen while an attack is coming (kind: warn or hit).
      _tip(ko, en, sec, kind) {
        let el = document.getElementById('duelTip');
        if (!el) { el = document.createElement('div'); el.id = 'duelTip'; document.body.appendChild(el); }
        el.textContent = app.lang === 'en' ? en : ko;
        el.className = 'dt-' + (kind || 'warn');
        void el.offsetWidth; el.classList.add('dt-on');
        clearTimeout(this._tipT);
        this._tipT = setTimeout(() => el.classList.remove('dt-on'), (sec || 1.4) * 1000);
      },

      // Picks the next attack: never the same one twice running, the second form has more.
      _pickAttack(d, hr) {
        const opts = [['charge', 3], ['spikes', 2], ['slam', d < hr + 48 ? 2.2 : 0.6]];
        if (this.pool < this._hp(0) * 0.7) opts.push(['beam', d < hr + 70 ? 2.6 : 0.8], ['rain', 2.6]);
        const pool = opts.filter((o) => o[0] !== this.lastAtk);
        let r = Math.random() * pool.reduce((s, o) => s + o[1], 0);
        for (const o of pool) { r -= o[1]; if (r <= 0) return o[0]; }
        return pool[0][0];
      },

      _startAttack(kind, b, d) {
        this.lastAtk = kind;
        const f2 = this.pool < this._hp(0) * 0.7;   // the second half of the Titan fight is fiercer
        if (b.life) b.life.anger = 1;
        if (kind === 'charge') {
          this.chain = f2 ? (this.enraged ? 3 : 2) : 1;
          this._startLunge(b, 0.95);
        } else if (kind === 'spikes') {
          this._castPath(f2 ? 6 : 4);
          this.state = 'cast'; this.st = 0.7;
          if (b.life) b.life.squashV += 5;
          this._say('🧊 얼음 가시!', '🧊 ICE SPIKES!', '#bae6fd'); this._tip('🔴 빨간 원 밖으로!', '🔴 Out of the red circles!', 1.6);
          HQVoice.say('esc_spikes', { prio: 1, cd: 14000, maxDelay: 1200 });
        } else if (kind === 'slam') {
          this.state = 'slamUp'; this.st = 0.85; this.slamLeft = f2 ? (this.enraged ? 3 : 2) : 1;
          if (b.life) { b.life.liftV = 12.5; b.life.lift = Math.max(b.life.lift, 0.05); }
          this._tip('⤴ 고리가 오면 점프 또는 구르기!', '⤴ Jump or roll over the ring!', 2.0);
          HQVoice.say('esc_roar', { prio: 1, cd: 14000, maxDelay: 1200 });
        } else if (kind === 'beam') {
          this.state = 'beamAim'; this.st = 1.0;
          this.beamYaw = Math.atan2(app.px - b.x, app.pz - b.z);
          this._beamShow(true);
          this._tip('⚡ 광선 반대 방향으로 달려요!', '⚡ Drive against the beam!', 2.2);
          HQVoice.say('duel_beam', { prio: 2, cd: 12000, maxDelay: 1000 });
          if (typeof SfxBank !== 'undefined') SfxBank.play('laser_1', { gain: 0.5, rate: 0.5 });
        } else if (kind === 'rain') {
          this._castRain(this.enraged ? 13 : 10);
          this.state = 'cast'; this.st = 0.9;
          if (b.life) b.life.squashV += 6;
          this._tip('☄️ 빨간 원을 피해 계속 달려요!', '☄️ Keep moving, avoid the red circles!', 2.0);
          HQVoice.say('duel_rain', { prio: 2, cd: 12000, maxDelay: 1000 });
          if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.4, rate: 0.6 });
        }
      },

      _cancelAttack() {
        this._hideAim(); this._beamShow(false, true);
        if (this.state !== 'recover') { this.state = 'recover'; this.st = 0.8; this.openBonus = false; }
      },

      // Warning circles on the ice; `fall` ones come down from the sky as icicles.
      _zone(x, z, r, t, fall) {
        const lim = this.R - 4, pd = Math.hypot(x - this.cx, z - this.cz);
        if (pd > lim) { x = this.cx + (x - this.cx) / pd * lim; z = this.cz + (z - this.cz) / pd * lim; }
        const ring = new THREE.Mesh(this._ringGeo || (this._ringGeo = new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
        const fill = new THREE.Mesh(this._discGeo || (this._discGeo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
        ring.position.set(x, 0.12, z); ring.scale.setScalar(r); fill.scale.setScalar(0.01); ring.add(fill);
        cityWorldGroup.add(ring);
        this.zones.push({ x, z, r, t, t0: t, ring, fill, ice: null, life: 0, fall: !!fall });
      },
      // Along where the racer will be.
      _castPath(count) {
        const v = Math.max(10, Math.abs(app.speed)), h = app.heading;
        for (let i = 0; i < count; i++) {
          const t = 0.85 + i * 0.5, side = (Math.random() - 0.5) * 7;
          this._zone(app.px + Math.sin(h) * v * t + Math.cos(h) * side, app.pz + Math.cos(h) * v * t - Math.sin(h) * side, 4.4, 1.0 + i * 0.2, false);
        }
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.3, rate: 0.7 });
      },
      // On the racer, round the racer and ahead: standing still is not safe, nor is a straight line.
      _castRain(count) {
        const v = Math.max(8, Math.abs(app.speed)), h = app.heading;
        for (let i = 0; i < count; i++) {
          let x, z;
          if (i === 0) { x = app.px; z = app.pz; }
          else if (i < 5) { const a = h + (i / 4) * Math.PI * 2 + 0.6, r = 13 + Math.random() * 6; x = app.px + Math.sin(a) * r; z = app.pz + Math.cos(a) * r; }
          else { const t = 0.7 + (i - 4) * 0.45, side = (Math.random() - 0.5) * 16; x = app.px + Math.sin(h) * v * t + Math.cos(h) * side; z = app.pz + Math.cos(h) * v * t - Math.sin(h) * side; }
          this._zone(x, z, 5.2, 1.15 + i * 0.16, true);
        }
      },
      _updateZones(dt) {
        for (let i = this.zones.length - 1; i >= 0; i--) {
          const k = this.zones[i];
          if (!k.ice) {
            k.t -= dt;
            const p = Math.max(0, Math.min(1, 1 - k.t / k.t0));
            k.ring.material.opacity = 0.5 + 0.4 * Math.abs(Math.sin(performance.now() * 0.02));
            k.fill.scale.setScalar(Math.max(0.01, p));   // fills up: full means it lands
            if (k.t <= 0) {
              const h = k.fall ? 13 : 7;
              k.ice = new THREE.Mesh(new THREE.ConeGeometry(k.r * 0.42, h, 6), new THREE.MeshStandardMaterial({ color: k.fall ? 0xc7d2fe : 0xbae6fd, emissive: k.fall ? 0x818cf8 : 0x38bdf8, emissiveIntensity: 0.45, transparent: true, opacity: 0.92, roughness: 0.1, flatShading: true }));
              k.h = h;
              if (k.fall) k.ice.rotation.x = Math.PI;
              k.ice.position.set(k.x, k.fall ? h / 2 : -h / 2, k.z); cityWorldGroup.add(k.ice);
              k.ring.visible = false;
              this._shardBurst(k.x, 1.2, k.z, k.fall ? 9 : 6, 15, 0.8, 0, 0, this.form === 2);
              FXPool.spawnShockwave(k.x, 0.2, k.z, k.fall ? 0x818cf8 : 0x7dd3fc, k.r * 1.3);
              if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_' + (i % 3), { gain: 0.35, rate: 1.1 });
              if (!MountSkills.ghosting() && Math.hypot(app.px - k.x, app.pz - k.z) < k.r + 0.5 && this._hurt(0.5, k.x, k.z, 12, 'spikes')) {
                app.speed *= 0.5; MonsterKit.slowT = Math.max(MonsterKit.slowT, 0.7);
              }
              if (Math.hypot(app.px - k.x, app.pz - k.z) < 40) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.3);
            }
          } else {
            k.life += dt;
            const up = Math.min(1, k.life * 9), gone = Math.max(0, k.life - 0.9);
            k.ice.position.y = k.fall ? (k.h / 2 - gone * 14) : (-k.h / 2 + up * k.h * 0.75 - gone * 10);
            k.ice.material.opacity = Math.max(0, 0.92 - gone * 2);
            if (k.life > 1.4) { cityWorldGroup.remove(k.ice); cityWorldGroup.remove(k.ring); k.ice.geometry.dispose(); k.ice.material.dispose(); k.ring.material.dispose(); k.fill.material.dispose(); this.zones.splice(i, 1); }
          }
        }
      },

      _ringWave(b, delay) {
        // A band on the ice plus a low wall of frost, in a colour that shows against the snow.
        const hex = this.form === 2 ? 0x7c3aed : 0x2563eb;
        const mesh = new THREE.Mesh(this._waveGeo || (this._waveGeo = new THREE.RingGeometry(0.88, 1, 72).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        const wall = new THREE.Mesh(this._wallGeo || (this._wallGeo = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true)), new THREE.MeshBasicMaterial({ color: this.form === 2 ? 0xc4b5fd : 0x93c5fd, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        wall.position.y = 1.1; wall.scale.y = 2.6; mesh.add(wall); mesh.userData.wall = wall;
        mesh.position.set(b.x, 0.2, b.z); mesh.visible = false; cityWorldGroup.add(mesh);
        this.rings.push({ x: b.x, z: b.z, r: this._contactR(b, app.px, app.pz) * 0.6, hit: false, mesh, delay: delay || 0 });
      },
      _updateRings(dt) {
        for (let i = this.rings.length - 1; i >= 0; i--) {
          const r = this.rings[i];
          if (r.delay > 0) { r.delay -= dt; if (r.delay > 0) continue; FXPool.spawnShockwave(r.x, 0.4, r.z, 0xbae6fd, 12); if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.5, rate: 0.8 }); }
          r.mesh.visible = true;
          r.r += dt * 27;
          r.mesh.scale.set(r.r, 1, r.r); r.mesh.material.opacity = Math.max(0, 0.85 - r.r / 85); r.mesh.userData.wall.material.opacity = Math.max(0, 0.38 - r.r / 190);
          const pd = Math.hypot(app.px - r.x, app.pz - r.z);
          if (!r.hit && Math.abs(pd - r.r) < 2.2) {
            r.hit = true;
            if (MountSkills.dodging()) MountSkills.onDodged('roar');
            else if (!this._safe()) {
              MonsterKit.slowT = Math.max(MonsterKit.slowT, 1.5);
              if (this.form === 2) PhysicsArena.losePlayerHearts(0.25, r.x, r.z, 0.3, true);
              this._say('🥶 충격파에 얼었다!', '🥶 FROZEN by the shockwave!', '#93c5fd'); this._tip(this.CAUSE.ring[2], this.CAUSE.ring[3], 1.6, 'hit');
            }
          }
          if (r.r > 70) { cityWorldGroup.remove(r.mesh); r.mesh.material.dispose(); r.mesh.userData.wall.material.dispose(); this.rings.splice(i, 1); }
        }
      },

      // The frost beam: a thin red line while it aims, then the real thing sweeping round.
      _beamShow(on, off) {
        if (!this.beam) {
          if (!on) return;
          const L = 90, g = new THREE.Group();
          const tele = new THREE.Mesh(new THREE.PlaneGeometry(1.4, L).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
          const core = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, L, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, toneMapped: false, fog: false }));
          const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, L, 10, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, fog: false }));
          const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.5, L).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.3, depthWrite: false, fog: false }));
          tele.position.set(0, -2.2, L / 2); floor.position.set(0, -2.2, L / 2); core.position.z = L / 2; glow.position.z = L / 2;
          g.add(tele, core, glow, floor); g.userData = { tele, core, glow, floor, L };
          this.beam = g;
        }
        const g = this.beam, u = g.userData;
        if (off) { if (g.parent) g.parent.remove(g); return; }
        if (!g.parent) cityWorldGroup.add(g);
        u.tele.visible = on; u.core.visible = u.glow.visible = u.floor.visible = !on;
      },
      _beamPose(b) {
        const g = this.beam, r0 = this._dims(b).hd * 0.8;
        g.position.set(b.x + Math.sin(this.beamYaw) * r0, 2.4, b.z + Math.cos(this.beamYaw) * r0);
        g.rotation.y = this.beamYaw;
      },

      update(b, dt) {
        if (this.b !== b) this._setup(b);
        if (this.breaking && app.mode === 'driving') { this._beginBreak(); return; }
        if (this.car && b.mesh === this.car) { this._updateCar(b, dt); return; }
        this._hideMarkers(b);
        this._hud();
        const now = performance.now() * 0.001;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, now);
        b.hitR = this._contactR(b, app.px, app.pz);
        const F = this.FORMS[this.form - 1], f2 = this.form === 2, rage = this.enraged ? 1.25 : 1;
        const fighting = app.phase === 'chase';
        // First moment of the fight: the one rule, in Echo's voice.
        if (fighting && !this._ramSaid) { this._ramSaid = true; HQVoice.say('duel_ram', { prio: 2, cd: 0, maxDelay: 1500 }); }
        const ref = this._ref();
        const dxp = app.px - b.x, dzp = app.pz - b.z, d = Math.hypot(dxp, dzp) || 1;
        const hr = b.hitR;
        const toYaw = Math.atan2(dxp, dzp);
        let dy = toYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        let tvx = 0, tvz = 0, grip = 1.7;
        if (b.stunTimer > 0) b.stunTimer -= dt;
        const stunned = (b.stunTimer || 0) > 0;
        if (fighting && !stunned) {
          this.st -= dt;
          const turn = (rate) => { b.yaw += Math.max(-rate * dt, Math.min(rate * dt, dy)); };
          if (this.state === 'stalk') {
            turn(F.turn * rage);
            // Holds 14-34 m off, circling; closes in when the racer runs.
            const fwd = d > hr + 34 ? 1 : (d < hr + 14 ? -0.6 : 0);
            const side = Math.sin(now * 0.35) > 0 ? 1 : -1;
            const spd = ref * F.move * rage;
            tvx = Math.sin(b.yaw) * fwd * spd + Math.cos(b.yaw) * side * spd * 0.45;
            tvz = Math.cos(b.yaw) * fwd * spd - Math.sin(b.yaw) * side * spd * 0.45;
            this.gap -= dt;
            if (this.gap <= 0) {
              const kind = this._pickAttack(d, hr);
              if (kind !== 'charge' || (d < hr + 70 && Math.abs(dy) < 0.6)) this._startAttack(kind, b, d);
            }
          } else if (this.state === 'cast') {
            turn(F.turn * 0.6);
            if (this.st <= 0) this._toStalk(F);
          } else if (this.state === 'aim') {
            turn(F.turn * 1.6);
            if (this.aimLine) {
              this.aimLine.position.set(b.x + Math.sin(b.yaw) * 45, 0.15, b.z + Math.cos(b.yaw) * 45);
              this.aimLine.rotation.y = b.yaw;
              this.aimLine.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(now * 18));
            }
            if (this.st <= 0) { this.state = 'lunge'; this.st = 1.1; this.lungeYaw = b.yaw; this._hideAim(); if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.6, rate: 0.7 }); }
          } else if (this.state === 'lunge') {
            const spd = ref * (1.2 + (f2 ? 0.14 : 0));
            tvx = Math.sin(this.lungeYaw) * spd; tvz = Math.cos(this.lungeYaw) * spd; grip = 9;
            if (Math.random() < 0.7) this._shard(b.x + (Math.random() - 0.5) * hr, 0.5, b.z + (Math.random() - 0.5) * hr, -tvx * 0.2 + (Math.random() - 0.5) * 8, 5 + Math.random() * 6, -tvz * 0.2 + (Math.random() - 0.5) * 8, 0.5 + Math.random() * 0.6, 0xe0f2fe, 0.9);
            if (!this.lungeHit && d < hr + 2.4) {
              this.lungeHit = true;
              this._hurt(0.75, b.x, b.z, 30, 'charge');
            }
            if (this.st <= 0) {
              this.chain--;
              if (this.chain > 0 && !this.lungeHit) this._startLunge(b, 0.6);
              else {
                // A miss leaves it sliding on the ice with its guard down.
                this.state = 'recover'; this.st = this.lungeHit ? 0.9 : 2.0; this.openBonus = !this.lungeHit;
                if (!this.lungeHit) { this._say('💫 빗나갔어요! 빈틈이에요, 지금!', '💫 MISSED! It is open, strike now!', '#fde047'); HQVoice.say('duel_open', { prio: 2, cd: 6000 }); }
              }
            }
          } else if (this.state === 'slamUp') {
            if (this.st <= 0) {
              // Lands: rings roll out across the ice.
              for (let i = 0; i < this.slamLeft; i++) this._ringWave(b, i * 0.6);
              this._shardBurst(b.x, 1, b.z, 22, 22, 1.2, 0, 0, f2);
              FXPool.spawnShockwave(b.x, 0.4, b.z, 0xbae6fd, 16);
              FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + (d < 60 ? 0.6 : 0.25));
              if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.8, rate: 0.6 });
              if (b.life) b.life.squashV += 9;
              this.state = 'recover'; this.st = 0.7 + this.slamLeft * 0.45; this.openBonus = true;
            }
          } else if (this.state === 'beamAim') {
            // Tracks the racer, then locks a little before it fires.
            if (this.st > 0.3) { turn(F.turn * 1.4); this.beamYaw = b.yaw; }
            this._beamPose(b);
            this.beam.userData.tele.material.opacity = 0.3 + 0.5 * Math.abs(Math.sin(now * 20));
            if (this.st <= 0) {
              this.state = 'beam'; this.st = this.beamDur = this.enraged ? 2.9 : 2.4;
              // Sweeps towards the side the racer is on, so standing still gets hit.
              let off = toYaw - this.beamYaw; while (off > Math.PI) off -= Math.PI * 2; while (off < -Math.PI) off += Math.PI * 2;
              this.beamDir = off !== 0 ? Math.sign(off) : (Math.random() < 0.5 ? 1 : -1);
              this.beamYaw -= this.beamDir * 0.35; this.beamHit = false;
              this._beamShow(false);
              if (typeof SfxBank !== 'undefined') SfxBank.play('laser_1', { gain: 0.8, rate: 0.35 });
            }
          } else if (this.state === 'beam') {
            this.beamYaw += this.beamDir * (this.enraged ? 1.05 : 0.9) * dt;
            b.yaw = this.beamYaw;
            this._beamPose(b);
            const u = this.beam.userData;
            u.glow.scale.set(1 + 0.25 * Math.sin(now * 40), 1 + 0.25 * Math.cos(now * 33), 1);
            let off = toYaw - this.beamYaw; while (off > Math.PI) off -= Math.PI * 2; while (off < -Math.PI) off += Math.PI * 2;
            if (!this.beamHit && d > hr * 0.5 && d < u.L && Math.abs(off) < Math.atan2(3.4, d) && app.py < 3) {
              if (this._hurt(0.75, b.x, b.z, 26, 'beam')) this.beamHit = true;
            }
            if (Math.random() < 0.8) { const r = 12 + Math.random() * 70; this._shard(b.x + Math.sin(this.beamYaw) * r, 0.5, b.z + Math.cos(this.beamYaw) * r, (Math.random() - 0.5) * 10, 6 + Math.random() * 8, (Math.random() - 0.5) * 10, 0.5 + Math.random() * 0.5, 0xc4b5fd, 0.8); }
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.18);
            if (this.st <= 0) {
              // Spent: it has to gather itself.
              this._beamShow(false, true);
              this.state = 'recover'; this.st = 1.6; this.openBonus = true;
              this._say('💫 숨을 고르고 있어요! 지금 들이받아요', '💫 It is spent! Ram it now', '#fde047');
              HQVoice.say('duel_spent', { prio: 2, cd: 6000, maxDelay: 800 });
            }
          } else if (this.state === 'recover') {
            if (this.st <= 0) this._toStalk(F);
          }
        }
        this._updateZones(dt); this._updateRings(dt);
        this._shardTick(dt);
        if (this.crown && this.crown.userData.halo) this.crown.userData.halo.rotation.y += dt * (this.enraged ? 2.6 : 1.2);
        if (f2 && this._orig) {
          // The second form breathes light; when enraged it flickers.
          const g = 0.3 + 0.06 * Math.sin(now * 3) + (this.enraged ? 0.3 * Math.abs(Math.sin(now * 11)) : 0) + (this.state === 'recover' && this.openBonus ? 0.35 : 0);
          this._orig.forEach((r) => { if (r.m.emissive && !(FeelFX.bossFlashT > 0)) r.m.emissiveIntensity = g; });
          if (this.enraged && Math.random() < 0.25) this._shard(b.x + (Math.random() - 0.5) * hr * 2, 0.4, b.z + (Math.random() - 0.5) * hr * 2, 0, 9 + Math.random() * 8, 0, 0.5, 0xc4b5fd, 0.9);
        }
        // It slides too: its feet do not bite the ice at once, least of all after a charge.
        const kk = Math.min(1, dt * grip);
        this.vx += (tvx - this.vx) * kk; this.vz += (tvz - this.vz) * kk;
        b.knockVx = (b.knockVx || 0) * Math.exp(-3 * dt); b.knockVz = (b.knockVz || 0) * Math.exp(-3 * dt);
        b.x += (this.vx + b.knockVx * 0.3) * dt; b.z += (this.vz + b.knockVz * 0.3) * dt;
        // The arena wall uses a fixed radius (the body's largest half-size). The contact radius
        // changes as the Titan turns, and using it here pushed the body up to 4.6 m in one frame.
        const dm = this._dims(b), wallR = Math.max(dm.hw * 0.82, dm.hd * 1.05);
        const bd = Math.hypot(b.x - this.cx, b.z - this.cz), lim = this.R - wallR - 4;
        if (bd > lim) {
          b.x = this.cx + (b.x - this.cx) / bd * lim; b.z = this.cz + (b.z - this.cz) / bd * lim;
          if (Math.hypot(this.vx, this.vz) > 25) { this._shardBurst(b.x, 3, b.z, 14, 18, 1.2, 0, 0); FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.4); SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.0, false); }
          this.vx *= 0.2; this.vz *= 0.2;
        }
        b.curSpd = Math.hypot(this.vx, this.vz);
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        this._fence();
        if (d < 40) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.12 * (1 - d / 40) * (b.curSpd > 5 ? 1 : 0.4));
      },

      // ---------------------------------------------------------------- second form: the core car
      _buildCar() {
        const root = new THREE.Group(), ch = new THREE.Group();
        root.add(ch);
        let sc = MonsterModelVault.get('titan_core'), meshes = [];
        let len = 4.6;
        if (sc) { ch.add(sc.mesh); meshes = sc.meshes; len = sc.cfg.len; }
        else {
          // Fallback until the model is in: the racer's own car body, frozen dark blue.
          sc = MonsterModelVault.get('player_car');
          if (sc) {
            ch.add(sc.mesh); meshes = sc.meshes; len = sc.cfg.len;
            meshes.forEach((m) => { m.material.color.setHex(0x1e3a8a); if (m.material.emissive) { m.material.emissive.setHex(0x6d28d9); m.material.emissiveIntensity = 0.35; } });
          } else {
            const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 4.2), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x4c1d95, emissiveIntensity: 0.4, roughness: 0.2 }));
            body.position.y = 0.8; ch.add(body); meshes = [body]; len = 4.2;
          }
        }
        const S = 7.2 / len;   // about twice the length of the racer's car
        ch.scale.setScalar(S);
        // its heart glows through the ice
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: MonsterFace._textures().glow, color: 0xa78bfa, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        glow.scale.setScalar(4); ch.add(glow);
        root.updateMatrixWorld(true);
        const box = new THREE.Box3(); meshes.forEach((m) => box.expandByObject(m));
        glow.position.set(0, (box.max.y / S) * 0.75, 0);
        // exhaust: violet flames that follow its speed
        const fl = [];
        [-0.45, 0.45].forEach((x) => { const f = ExhaustFX.make(0.24, 2.0, 'violet', () => Math.min(1, (this.cv || 0) / 40)); f.position.set(x * 2 / S * 1.2, 0.5 / S * 1.4, box.min.z / S + 0.05); ch.add(f); fl.push(f); });
        root.userData = { chassis: ch, deformMeshes: meshes, wheels: [], legs: [], spinRotors: [], flapWings: [], detachablePanels: [], primaryHex: 0x1e3a8a, accentHex: 0xa78bfa, sculpted: false, coreGlow: glow };
        root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        this._carDim = { hw: (box.max.x - box.min.x) / 2, hd: (box.max.z - box.min.z) / 2, h: box.max.y, k: 1 };
        return root;
      },
      _swapToCar(b) {
        if (this.car && b.mesh === this.car) return;
        if (!this.car) this.car = this._buildCar();
        this.titanMesh = b.mesh;
        this.titanMesh.visible = false;
        (this.armour || []).forEach((p) => { if (p.m.parent) p.m.parent.remove(p.m); p.gone = true; });
        this.car.position.set(b.x, 0.04, b.z); this.car.rotation.set(0, b.yaw, 0);
        cityWorldGroup.add(this.car);
        b.mesh = this.car;
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;
      },

      _mine(x, z) {
        const g = new THREE.Group();
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x93c5fd, emissive: 0x6d28d9, emissiveIntensity: 0.6, roughness: 0.1, flatShading: true }));
        crystal.position.y = 0.9; crystal.scale.y = 1.4;
        const ring = new THREE.Mesh(this._ringGeo || (this._ringGeo = new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
        ring.position.y = 0.12; ring.scale.setScalar(2.6);
        g.add(crystal, ring); g.position.set(x, 0, z);
        cityWorldGroup.add(g);
        this.mines.push({ x, z, t: 0, g, crystal, ring });
        if (this.mines.length > 9) this._popMine(0, false);
      },
      _popMine(i, boom) {
        const m = this.mines[i];
        if (boom) { this._shardBurst(m.x, 1, m.z, 14, 16, 0.9, 0, 0, true); FXPool.spawnShockwave(m.x, 0.3, m.z, 0xa78bfa, 7); if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_2', { gain: 0.6, rate: 1 }); }
        if (m.g.parent) m.g.parent.remove(m.g);
        m.crystal.geometry.dispose(); m.crystal.material.dispose(); m.ring.material.dispose();
        this.mines.splice(i, 1);
      },
      _updateMines(dt) {
        const pR = MOUNTS[app.mountId].radius || 1.25;
        for (let i = this.mines.length - 1; i >= 0; i--) {
          const m = this.mines[i];
          m.t += dt;
          const armed = m.t > 0.6;
          m.crystal.rotation.y += dt * 2;
          m.ring.material.opacity = armed ? 0.45 + 0.45 * Math.abs(Math.sin(m.t * 9)) : 0.25;
          if (m.t > 11) { this._popMine(i, true); continue; }
          // The bike's Ghost Weave slips through mines and ground spikes, as it does through traffic.
          if (armed && !MountSkills.ghosting() && app.py < 1.5 && Math.hypot(app.px - m.x, app.pz - m.z) < 2.2 + pR) {
            if (this._hurt(0.4, m.x, m.z, 10, 'mine')) { app.speed *= 0.45; MonsterKit.slowT = Math.max(MonsterKit.slowT, 0.9); }
            this._popMine(i, true);
          }
        }
      },

      // The core car: runs from you across the ice, drops blinking mines behind it, and every few
      // seconds spins round and charges along a red line. A charge that misses leaves it open.
      _updateCar(b, dt) {
        this._hud();
        const now = performance.now() * 0.001, en = app.lang === 'en';
        const ref = this._ref(), cruise = ref * CRUISE_SPEED_MULT;
        const fighting = app.phase === 'chase';
        const dxp = app.px - b.x, dzp = app.pz - b.z, d = Math.hypot(dxp, dzp) || 1;
        b.hitR = this._contactR(b, app.px, app.pz);
        if (b.stunTimer > 0) b.stunTimer -= dt;
        const stunned = (b.stunTimer || 0) > 0;
        let wantSpd = 0, wantYaw = b.yaw, turnRate = 2.1;
        if (fighting && !stunned) {
          this.st -= dt;
          if (this.state === 'flee' || this.state === 'recover') {
            if (this.state === 'recover' && this.st <= 0) { this.state = 'flee'; this.openBonus = false; }
            // a waypoint on the far side of the arena from you
            if (!this.wp || Math.hypot(this.wp.x - b.x, this.wp.z - b.z) < 14 || (this.wpT = (this.wpT || 0) - dt) <= 0) {
              let best = null, bd = -Infinity;
              for (let k = 0; k < 7; k++) {
                const a = Math.random() * Math.PI * 2, r = this.R * (0.35 + Math.random() * 0.4);
                const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r;
                // keeps a teasing distance: out of easy reach, never across the whole arena
                const score = -Math.abs(Math.hypot(x - app.px, z - app.pz) - 50) - 0.3 * Math.hypot(x - b.x, z - b.z);
                if (score > bd) { bd = score; best = { x, z }; }
              }
              this.wp = best; this.wpT = 3.5;
            }
            wantYaw = Math.atan2(this.wp.x - b.x, this.wp.z - b.z);
            wantSpd = this.state === 'recover' ? cruise * 0.3 : cruise * (this.enraged ? 0.82 : 0.75);
            // mines behind it
            this.mineCd -= dt;
            if (this.mineCd <= 0 && this.state === 'flee') {
              this.mineCd = (this.enraged ? 1.7 : 2.4) + Math.random() * 0.7;
              this._mine(b.x - Math.sin(b.yaw) * (this._carDim.hd + 2.5), b.z - Math.cos(b.yaw) * (this._carDim.hd + 2.5));
              HQVoice.say('duel_mine', { prio: 1, cd: 15000, maxDelay: 1000 });
            }
            this.turnCd -= dt;
            if (this.turnCd <= 0 && this.state === 'flee' && d > 14 && d < 95) {
              this.state = 'spin'; this.st = 0.85; this.lungeHit = false;
              if (!this.aimLine) this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
              this.aimLine.scale.x = this._carDim.hw * 2.4; cityWorldGroup.add(this.aimLine); this.aimLine.visible = true;
              this._tip('⬅ 돌아서 돌진해요! 빨간 선에서 비켜요 ➡', '⬅ It turns to charge! Off the red line ➡', 1.4);
              HQVoice.say('duel_turn', { prio: 1, cd: 9000 });
              if (typeof SfxBank !== 'undefined') SfxBank.play('laser_0', { gain: 0.4, rate: 0.6 });
            }
          } else if (this.state === 'spin') {
            // brakes into a skid and turns to face you
            wantYaw = Math.atan2(dxp, dzp); turnRate = 5.5; wantSpd = 0;
            if (Math.random() < 0.8) this._shard(b.x + (Math.random() - 0.5) * 3, 0.4, b.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8, 4 + Math.random() * 4, (Math.random() - 0.5) * 8, 0.5, 0xe0f2fe, 0.8);
            this.aimLine.position.set(b.x + Math.sin(b.yaw) * 45, 0.15, b.z + Math.cos(b.yaw) * 45);
            this.aimLine.rotation.y = b.yaw;
            this.aimLine.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(now * 18));
            if (this.st <= 0) {
              this.state = 'dash'; this.st = 1.15; this.dashYaw = b.yaw; this.aimLine.visible = false;
              if (this.enraged) this._ringWave(b, 0);
              if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.6, rate: 0.9 });
            }
          } else if (this.state === 'dash') {
            wantYaw = this.dashYaw; turnRate = 0.4; wantSpd = cruise * (this.enraged ? 1.55 : 1.45);
            if (!this.lungeHit && d < b.hitR + (MOUNTS[app.mountId].radius || 1.25) + 0.6) { this.lungeHit = true; this._hurt(0.75, b.x, b.z, 28, 'ram'); }
            if (this.st <= 0) {
              this.turnCd = (this.enraged ? 3.0 : 3.9) + Math.random() * 1.3;
              if (!this.lungeHit) {
                this.state = 'recover'; this.st = 1.7; this.openBonus = true;
                this._say('💫 빗나갔어요! 빈틈이에요, 지금!', '💫 MISSED! It is open, strike now!', '#fde047');
                HQVoice.say('duel_open', { prio: 2, cd: 6000 });
              } else this.state = 'flee';
            }
          }
        }
        // drive: turn, speed, and a slide on the ice (the heading leads, the motion follows)
        let dy = wantYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        const yawStep = Math.max(-turnRate * dt, Math.min(turnRate * dt, dy));
        b.yaw += yawStep;
        this.cv += Math.max(-40 * dt, Math.min(22 * dt, wantSpd - this.cv));
        const tvx = Math.sin(b.yaw) * this.cv, tvz = Math.cos(b.yaw) * this.cv, grip = this.state === 'dash' ? 6 : 2.2;
        this.cvx += (tvx - this.cvx) * Math.min(1, dt * grip); this.cvz += (tvz - this.cvz) * Math.min(1, dt * grip);
        b.knockVx = (b.knockVx || 0) * Math.exp(-3 * dt); b.knockVz = (b.knockVz || 0) * Math.exp(-3 * dt);
        b.x += (this.cvx + b.knockVx * 0.3) * dt; b.z += (this.cvz + b.knockVz * 0.3) * dt;
        const bd = Math.hypot(b.x - this.cx, b.z - this.cz), lim = this.R - 7;
        if (bd > lim) {
          b.x = this.cx + (b.x - this.cx) / bd * lim; b.z = this.cz + (b.z - this.cz) / bd * lim;
          this.cvx *= 0.3; this.cvz *= 0.3; this.wp = null;
          if (this.state === 'dash') this.st = 0;
        }
        b.curSpd = Math.hypot(this.cvx, this.cvz);
        // body: lean into turns, squat under acceleration, bob on the ice
        const ch = b.mesh.userData.chassis;
        ch.rotation.z += ((-yawStep / Math.max(dt, 1e-3)) * 0.06 - ch.rotation.z) * Math.min(1, dt * 6);
        ch.rotation.x += (((wantSpd - this.cv) > 5 ? -0.05 : 0.02) - ch.rotation.x) * Math.min(1, dt * 5);
        b.mesh.position.set(b.x, 0.04 + Math.abs(Math.sin(now * 13)) * 0.04 * Math.min(1, b.curSpd / 20), b.z);
        b.mesh.rotation.set(0, b.yaw, 0);
        const g = b.mesh.userData.coreGlow;
        if (g) g.material.opacity = 0.6 + 0.4 * Math.sin(now * (this.enraged ? 12 : 5)) + (this.state === 'recover' && this.openBonus ? 0.4 : 0);
        // ice spray when it slides
        const slip = Math.abs(this.cvx * Math.cos(b.yaw) - this.cvz * Math.sin(b.yaw));
        if (slip > 4 && Math.random() < 0.7) this._shard(b.x - Math.sin(b.yaw) * 3, 0.3, b.z - Math.cos(b.yaw) * 3, -this.cvx * 0.2 + (Math.random() - 0.5) * 6, 3 + Math.random() * 3, -this.cvz * 0.2 + (Math.random() - 0.5) * 6, 0.45, 0xe0f2fe, 0.8);
        this._updateMines(dt); this._updateRings(dt); this._updateZones(dt);
        this._shardTick(dt);
        this._fence();
      },

      _toStalk(F) {
        this.state = 'stalk'; this.openBonus = false;
        this.gap = (F.gap[0] + Math.random() * (F.gap[1] - F.gap[0])) * (this.enraged ? 0.7 : 1) * (1 + 0.1 * this._ease()) * GameMode.cur().finalGap;
      },

      _startLunge(b, aimSec) {
        this.state = 'aim'; this.st = aimSec; this.lungeHit = false;
        if (!this.aimLine) {
          this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
        }
        this.aimLine.scale.x = this._dims(b).hw * 1.5;
        cityWorldGroup.add(this.aimLine); this.aimLine.visible = true;
        this._tip('⬅ 빨간 선에서 옆으로 비켜요 ➡', '⬅ Steer off the red line ➡', 1.4);
        HQVoice.say('duel_charge', { prio: 1, cd: 10000 });
        if (b.life) b.life.squashV += 7;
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
            this._shardBurst(app.px + ux * 2, 1.5, app.pz + uz * 2, 8, 12, 0.7, -ux, -uz);
            SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.7, false);
          }
        }
      },

      _clearHazards() {
        (this.zones || []).forEach((k) => { if (k.ring.parent) k.ring.parent.remove(k.ring); if (k.ice && k.ice.parent) k.ice.parent.remove(k.ice); });
        (this.rings || []).forEach((r) => { if (r.mesh.parent) r.mesh.parent.remove(r.mesh); });
        this.zones = []; this.rings = [];
        this._hideAim(); this._beamShow(false, true);
      },

      cleanup(keepMood) {
        const b = this.b;
        (this.mines || []).slice().forEach(() => this._popMine(0, false));
        if (this.car) { if (this.car.parent) this.car.parent.remove(this.car); if (b && b.mesh === this.car && this.titanMesh) b.mesh = this.titanMesh; this.car = null; }
        if (this.titanMesh) { this.titanMesh.visible = true; this.titanMesh = null; }
        if (b) {
          const v = this.pool;
          delete b.hp; b.hp = (b._hpRaw != null ? v : 0);
          this._restoreLook();
          (this.armour || []).forEach((p) => { if (p.m.parent) p.m.parent.remove(p.m); });
          if (this.crown && this.crown.parent) this.crown.parent.remove(this.crown);
          if (b.mesh && b._duelScale0) { b.mesh.scale.setScalar(b._duelScale0); b.mesh.rotation.x = 0; }
          if (b._duelR0) b.hitR = b._duelR0;
        }
        this.armour = null; this.crown = null; this._dim0 = null; this.pull = null;
        this._clearHazards();
        if (this.sh) { this.sh.parts.forEach((p) => { p.life = 0; }); this.sh.im.visible = false; if (this.sh.im.parent) this.sh.im.parent.remove(this.sh.im); }
        this.b = null; this.breaking = false; this.enraged = false; this.form = 1;
        const hud = document.getElementById('duelForm'); if (hud) hud.classList.add('hidden');
        this._hudKey = '';
        if (!keepMood) {
          if (this.arena && this.arena.parent) this.arena.parent.remove(this.arena);
          this.arena = null;
          this._atmosphere(false);
          if (this.so) { window.removeEventListener('pointerdown', this._skip); window.removeEventListener('keydown', this._skip); this.so = null; }
          const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        }
      }
    };
