    // =====================================================================================
    // ROAD FEEL: makes the road, its kerb and the ground beside it feel different.
    //  - Kerb strip (just past the asphalt): a rumble through the suspension, sound and phone.
    //  - Off the road: the mount bucks over the rough ground, tufts of grass and clods of dirt fly up
    //    from under it (a burst on leaving the road and on landing a jump, a fan to the outside of
    //    a hard turn), wheels leave ruts, and wheeled mounts get a green haze at the screen edges
    //    while slowed. Sandy cities throw sand instead of grass.
    //  - Animals keep their speed off the road, so they only get the gentler grass effects.
    // =====================================================================================
    const RoadFeel = {
      N: 150, mesh: null, parts: [], cursor: 0, veil: null, veilOn: 0,
      CN: 64, clods: null, cparts: [], ccursor: 0, _wasOff: false, _wasAir: false,
      odoKerb: 0, odoBump: 0, vibAt: 0, thumpAt: 0, rutClock: 0, tuftClock: 0, offSec: 0,
      _m: null, _col: null,

      _ensure() {
        if (!this.mesh) {
          // A clump of grass clippings: five short blades fanned from one root. The root is darker
          // than the tip (vertex colour); the whole clump is dimmed with the scene light (see _tickDust).
          const v = [], col = [], nrm = [];
          [[-0.55, 0.0], [0.15, 1.1], [0.6, -0.8], [-0.2, 2.2], [0.35, -2.1]].forEach(([lean, turn], k) => {
            const c = Math.cos(turn), sn = Math.sin(turn), w = 0.032, h = 0.24 + (k % 3) * 0.05, tip = lean * 0.12;
            v.push(-w * c, 0, -w * sn, w * c, 0, w * sn, tip * c, h, tip * sn);
            col.push(0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 1.1, 1.12, 1.0);
            nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
          geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
          geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
          const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }), this.N);
          im.frustumCulled = false; im.count = this.N;
          this._m = new THREE.Object3D(); this._col = new THREE.Color();
          this._m.scale.setScalar(0); this._m.updateMatrix();
          for (let i = 0; i < this.N; i++) {
            im.setMatrixAt(i, this._m.matrix); im.setColorAt(i, this._col.setHex(0x3f8a58));
            this.parts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, s: 1, spin: 0 });
          }
          im.visible = false;
          this.mesh = im;
          // Clods: small rounded lumps of earth, sand or snow, lit by the scene.
          const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), this.CN);
          cm.frustumCulled = false; cm.count = this.CN;
          for (let i = 0; i < this.CN; i++) {
            cm.setMatrixAt(i, this._m.matrix); cm.setColorAt(i, this._col.setHex(0x6b4f2a));
            this.cparts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, s: 1, spin: 0 });
          }
          cm.visible = false;
          this.clods = cm;
          this._makeDust();
        }
        if (!this.mesh.parent && FXPool.group) FXPool.group.add(this.mesh);
        if (!this.clods.parent && FXPool.group) FXPool.group.add(this.clods);
        if (!this.dust.parent && FXPool.group) FXPool.group.add(this.dust);
        if (!this.veil) {
          let el = document.getElementById('offroadVeil');
          if (!el) { el = document.createElement('div'); el.id = 'offroadVeil'; document.body.appendChild(el); }
          this.veil = el;
          let pl = document.getElementById('offroadPill');
          if (!pl) { pl = document.createElement('div'); pl.id = 'offroadPill'; pl.innerHTML = '<span class="op-arrow">▲</span><span class="op-text"></span>'; document.body.appendChild(pl); }
          this.pill = pl;
        }
      },

      // Soft dust: round, feathered puffs that swell and thin out (one draw call for all of them).
      // Their colour is dimmed by the scene light, so a night field does not throw glowing clouds.
      DN: 120, dparts: [], dcursor: 0,
      _makeDust() {
        const n = this.DN, geo = new THREE.BufferGeometry();
        this._dPos = new Float32Array(n * 3); this._dSize = new Float32Array(n); this._dAlpha = new Float32Array(n); this._dCol = new Float32Array(n * 3);
        geo.setAttribute('position', new THREE.BufferAttribute(this._dPos, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(this._dSize, 1));
        geo.setAttribute('aAlpha', new THREE.BufferAttribute(this._dAlpha, 1));
        geo.setAttribute('aCol', new THREE.BufferAttribute(this._dCol, 3));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, fog: true,
          uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 400 }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
          vertexShader: `
            attribute float aSize; attribute float aAlpha; attribute vec3 aCol;
            uniform float uScale; varying float vA; varying vec3 vC;
            #include <fog_pars_vertex>
            void main() {
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              float d = -mvPosition.z;
              vA = aAlpha * smoothstep(1.2, 4.0, d);          // thin out right in front of the camera
              vC = aCol;
              gl_PointSize = min(aSize * uScale / max(d, 0.1), 220.0);
              gl_Position = projectionMatrix * mvPosition;
              #include <fog_vertex>
            }`,
          fragmentShader: `
            uniform vec3 uLight; varying float vA; varying vec3 vC;
            #include <fog_pars_fragment>
            void main() {
              vec2 q = gl_PointCoord * 2.0 - 1.0;
              float r2 = dot(q, q);
              if (r2 > 1.0) discard;
              float a = vA * (1.0 - r2) * (0.6 + 0.4 * (1.0 - r2));   // soft edge, no hard rim
              float shade = 0.82 + 0.18 * (1.0 - q.y) * 0.5;  // a touch lighter on top
              gl_FragColor = vec4(vC * uLight * shade, a);
              #include <fog_fragment>
            }`
        });
        const pts = new THREE.Points(geo, mat);
        pts.frustumCulled = false; pts.renderOrder = 3; pts.visible = false;
        for (let i = 0; i < n; i++) this.dparts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 2, a: 0.4 });
        this.dust = pts;
      },
      // One puff: from size s0 to s1 metres over its life, peak opacity a.
      puff(x, y, z, vx, vy, vz, hex, s0, s1, a, life) {
        if (!this.dust) this._ensure();
        const i = this.dcursor, p = this.dparts[i];
        this.dcursor = (i + 1) % this.DN;
        p.max = p.life = life || (0.55 + Math.random() * 0.35);
        p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.a = a;
        this._col.setHex(hex);
        this._dCol[i * 3] = this._col.r; this._dCol[i * 3 + 1] = this._col.g; this._dCol[i * 3 + 2] = this._col.b;
        this.dust.geometry.attributes.aCol.needsUpdate = true;
        this.dust.visible = true;
      },

      _tuft(x, y, z, vx, vy, vz, hex, s, clod) {
        const mesh = clod ? this.clods : this.mesh, i = clod ? this.ccursor : this.cursor;
        const p = (clod ? this.cparts : this.parts)[i];
        if (clod) this.ccursor = (i + 1) % this.CN; else this.cursor = (i + 1) % this.N;
        p.max = p.life = clod ? 0.5 + Math.random() * 0.3 : 0.55 + Math.random() * 0.35;
        p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
        p.rx = Math.random() * 6; p.rz = Math.random() * 6; p.s = s; p.clod = clod;
        // clippings flutter slowly; clods tumble
        p.spin = clod ? 5 + Math.random() * 7 : (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3);
        mesh.setColorAt(i, this._col.setHex(hex));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.visible = true;
      },

      // What the ground here is made of: [is it a clod, colour]. Greens are the turf's own.
      GRASS: [0x6fb874, 0x8cc86a, 0x5aa36a, 0x9fd27a, 0x4d9a63],
      _bit(env) {
        const sandy = env.distToWater < 55 || this._sandy;
        if (sandy) return Math.random() < 0.45 ? [true, Math.random() < 0.6 ? 0xd9c79a : 0xbfa877] : [false, 0xcdbb88];
        return Math.random() < 0.8 ? [false, this.GRASS[(Math.random() * this.GRASS.length) | 0]] : [true, Math.random() < 0.6 ? 0x6b4f2a : 0x5a4326];
      },
      _dustHex(env) {
        const sandy = env.distToWater < 55 || this._sandy;
        return sandy ? 0xe6d6ae : (Math.random() < 0.5 ? 0xd9dcc0 : 0xc6d4a6);
      },
      // A burst thrown outward and up: leaving the road, landing a jump on the grass.
      _burst(env, n, power) {
        const sH = Math.sin(app.heading), cH = Math.cos(app.heading), spd = Math.abs(app.speed);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 0.9, out = (1.8 + Math.random() * 3) * power;
          const b = this._bit(env);
          this._tuft(app.px + Math.cos(a) * r, 0.12, app.pz + Math.sin(a) * r,
            Math.cos(a) * out + sH * spd * 0.4, (2.6 + Math.random() * 3) * power, Math.sin(a) * out + cH * spd * 0.4,
            b[1], 0.8 + Math.random() * 0.5, b[0]);
        }
        for (let i = 0; i < Math.round(n / 3); i++) {
          const a = Math.random() * Math.PI * 2;
          this.puff(app.px + Math.cos(a) * 0.9, 0.35, app.pz + Math.sin(a) * 0.9, Math.cos(a) * 2 + sH * spd * 0.35, 0.8, Math.sin(a) * 2 + cH * spd * 0.35,
            this._dustHex(env), 0.9, 3.0 * power, 0.42, 0.7 + Math.random() * 0.3);
        }
      },

      // Called every driving frame with the ground under the player.
      update(dt, env, inWater, isSuperDash) {
        this._ensure();
        const spd = Math.abs(app.speed), grounded = PhysicsArena.grounded && app.py < 0.6;
        const wheeled = app.mountId === 'car' || app.mountId === 'bike';
        const dry = !inWater && env.waterDepth <= 0.05;
        const ice = PhysicsArena.surfKind === 'ice';
        const off = grounded && dry && !env.onRoad && !ice;
        const onKerb = !ice && grounded && dry && env.onRoad && !env.onBridge && env.roadMargin > 0.05 && env.roadSurface !== 'gravel';
        const sNorm = Math.min(1, spd / 45);
        const now = performance.now();
        const sH = Math.sin(app.heading), cH = Math.cos(app.heading);

        // ---- sheet ice: sliding sideways or braking scores the ice and throws a plume off the skates
        if (ice && grounded && spd > 4) {
          const lat = PhysicsArena.vLat || 0, slip = Math.abs(lat);
          const braking = (app.keys.down || app.touch.down) && spd > 8;
          if (slip > 2.0 || braking) {
            const k = Math.min(1, Math.max(slip / 9, braking ? 0.6 : 0));
            const dir = lat >= 0 ? 1 : -1, rx = cH * dir, rz = -sH * dir;
            this.rutClock -= dt;
            if (this.rutClock <= 0) {
              this.rutClock = 0.04;
              FXPool.spawnSkidMark(app.px, app.pz, Math.atan2(sH * spd + rx * slip, cH * spd + rz * slip), 0x38bdf8, 0.32 + k * 0.3);
            }
            this.tuftClock -= dt;
            if (this.tuftClock <= 0) {
              this.tuftClock = 0.05;
              const cut = braking && slip < 2 ? 0 : 1;
              for (let i = 0; i < 1 + Math.round(k * 2); i++) {
                const side = (Math.random() - 0.5) * 1.6;
                const ox = app.px - sH * 0.9 + cH * side, oz = app.pz - cH * 0.9 - sH * side;
                this.puff(ox, 0.3, oz, rx * (2 + Math.random() * 3) * cut + sH * spd * 0.3, 0.7 + Math.random() * 0.6, rz * (2 + Math.random() * 3) * cut + cH * spd * 0.3,
                  0xeef6fb, 0.7, 2.2 + k * 1.2, 0.45, 0.6 + Math.random() * 0.3);
                if (Math.random() < 0.5) this._tuft(ox, 0.12, oz, rx * (3 + Math.random() * 4) * cut + sH * spd * 0.3, 2 + Math.random() * 2.5 * k,
                  rz * (3 + Math.random() * 4) * cut + cH * spd * 0.3, Math.random() < 0.5 ? 0xf1f7fb : 0xcfe8f7, 0.7 + Math.random() * 0.5, true);
              }
            }
            if (slip > 5 && now - this.vibAt > 140) { this.vibAt = now; FeelFX.vibrate(6); }
            if (slip > 4.5 && !this._iceNote) {
              this._iceNote = 1;
              FXPool.addFloatingText(app.lang === 'en' ? '🧊 SHEET ICE! Turn early, it slides' : '🧊 빙판이에요! 미끄러지니 일찍 꺾어요', '#bae6fd');
              HQVoice.say('duel_ice', { prio: 1, cd: 0, maxDelay: 1200 });
            }
          }
        }

        // ---- kerb rumble: one beat per kerb block
        if (onKerb && spd > 5) {
          this.odoKerb += spd * dt;
          if (this.odoKerb > 1.7) {
            this.odoKerb = 0;
            PhysicsArena.suspVertVel += (wheeled ? 0.55 : 0.28) * (0.5 + sNorm * 0.5);
            PhysicsArena.suspRollVel += (Math.random() - 0.5) * 0.8;
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma, 0.14 + sNorm * 0.08);
            if (now - this.thumpAt > 70) { this.thumpAt = now; SoundStudio.playCurbSuspensionThump(0.2 + sNorm * 0.14); }
            if (now - this.vibAt > 110) { this.vibAt = now; FeelFX.vibrate(9); }
          }
        }

        // ---- off the road
        this.offSec = off ? this.offSec + dt : 0;
        const air = !PhysicsArena.grounded;
        const softGround = dry && !env.onRoad && !ice;
        // the moment the mount leaves the road, or lands a jump on the grass: a burst
        if (off && !this._wasOff && !this._wasAir && spd > 9) this._burst(env, 12 + Math.round(sNorm * 8), 0.8 + sNorm * 0.4);
        if (this._wasAir && !air && softGround) { this._burst(env, 22, 1.15); PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma, 0.2); }
        this._wasOff = off; this._wasAir = air;
        if (off && spd > 4) {
          this.odoBump += spd * dt;
          if (this.odoBump > 2.4) {
            this.odoBump = 0;
            const k = (wheeled ? 1 : 0.42) * (0.45 + sNorm * 0.75);
            PhysicsArena.suspVertVel += (0.7 + Math.random() * 0.9) * k;
            PhysicsArena.suspRollVel += (Math.random() - 0.5) * 2.6 * k;
            PhysicsArena.suspPitchVel += (Math.random() - 0.5) * 0.9 * k;
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma, (wheeled ? 0.34 : 0.14) * (0.5 + sNorm * 0.6));
            if (wheeled && now - this.thumpAt > 150) { this.thumpAt = now; SoundStudio.playCurbSuspensionThump(0.26 + sNorm * 0.22); }
            if (now - this.vibAt > (wheeled ? 130 : 260)) { this.vibAt = now; FeelFX.vibrate(wheeled ? 14 : 8); }
          }
          // Clippings, a few clods and soft dust kicked up behind the rear wheels (or feet). A hard
          // turn throws more to the outside.
          this.tuftClock -= dt;
          if (this.tuftClock <= 0) {
            this.tuftClock = 0.045 - sNorm * 0.015;
            const lat = PhysicsArena.vLat || 0, slip = Math.min(1, Math.abs(lat) / 7), dir = lat >= 0 ? 1 : -1;
            const track = wheeled ? (app.mountId === 'bike' ? 0.12 : 0.8) : 0.45, back = wheeled ? 1.25 : 0.9;
            const carry = 0.62 + 0.2 * sNorm;        // the bits trail the mount instead of flying at the camera
            const per = (wheeled ? 1.3 : 0.6) * (0.7 + sNorm * 1.1 + slip * 0.9);
            [-1, 1].forEach((w) => {
              const wx = app.px + cH * track * w - sH * back, wz = app.pz - sH * track * w - cH * back;
              const outK = (w === dir ? 1 + slip * 2.2 : 1 - slip * 0.6);
              let n = Math.floor(per) + (Math.random() < per % 1 ? 1 : 0);
              for (let i = 0; i < n; i++) {
                const b = this._bit(env), sideV = w * (0.8 + Math.random() * 1.8) * outK;
                this._tuft(wx + (Math.random() - 0.5) * 0.3, 0.1, wz + (Math.random() - 0.5) * 0.3,
                  sH * spd * carry + cH * sideV + (Math.random() - 0.5), 2.2 + Math.random() * 2.4 + sNorm * 1.4, cH * spd * carry - sH * sideV + (Math.random() - 0.5),
                  b[1], b[0] ? 0.9 + Math.random() * 0.6 : 1.3 + Math.random() * 0.7, b[0]);
              }
              if (Math.random() < (wheeled ? 0.75 : 0.4)) {
                this.puff(wx, 0.35, wz, sH * spd * 0.86 + cH * w * 1.2 * outK, 0.7 + Math.random() * 0.6, cH * spd * 0.86 - sH * w * 1.2 * outK,
                  this._dustHex(env), 0.8, 2.6 + sNorm * 1.6 + slip * 1.0, wheeled ? 0.7 : 0.45, 0.6 + Math.random() * 0.3);
              }
            });
          }
          // Wheel ruts in the grass.
          if (wheeled) {
            this.rutClock -= dt;
            if (this.rutClock <= 0) { this.rutClock = 0.045; FXPool.spawnSkidMark(app.px, app.pz, app.heading, 0x3f4a24, 0.5); }
          }
        }

        // ---- screen-edge haze while a wheeled mount is being slowed by the ground
        const want = (off && wheeled && !isSuperDash && this.offSec > 0.12) ? Math.min(1, 0.55 + sNorm * 0.45) : 0;
        this.veilOn += (want - this.veilOn) * Math.min(1, dt * (want > this.veilOn ? 9 : 5));
        const vo = this.veilOn < 0.02 ? 0 : Math.round(this.veilOn * 20) / 20;
        if (vo !== this._veilShown) { this._veilShown = vo; this.veil.style.opacity = vo; }

        // ---- phone-sized notice with an arrow back to the nearest road, and the word for it: an arrow alone in a
        // green circle did not say what it pointed at (owner, 2026-12-25)
        const showPill = off && wheeled && !isSuperDash && this.offSec > 0.3;
        let deg = 0;
        if (showPill && env.nearestEdge) {
          const e = env.nearestEdge;
          const t = Math.max(0, Math.min(1, ((app.px - e.ax) * e.dx + (app.pz - e.az) * e.dz) / e.lenSq));
          let rel = Math.atan2(e.ax + e.dx * t - app.px, e.az + e.dz * t - app.pz) - app.heading;
          rel = Math.atan2(Math.sin(rel), Math.cos(rel));
          deg = Math.round((-rel * 180 / Math.PI) / 15) * 15;   // screen: up is ahead, heading grows to the left
        }
        const key = showPill ? (app.lang + ':' + deg + ':' + (env.nearestEdge ? 1 : 0)) : '';
        if (key !== this._pillKey) {
          this._pillKey = key;
          this.pill.classList.toggle('on', showPill);
          if (showPill) {
            this.pill.firstChild.style.transform = 'rotate(' + deg + 'deg)';
            this.pill.firstChild.style.visibility = env.nearestEdge ? 'visible' : 'hidden';
            this.pill.lastChild.textContent = app.lang === 'en' ? 'ROAD' : '도로';
          }
        }

        this._tick(dt);
      },

      _tick(dt) {
        if (!this.mesh) return;
        const cam = typeof camera !== 'undefined' ? camera : null;
        if (this.mesh.visible) this._tickPool(dt, this.mesh, this.parts, this.N, cam);
        if (this.clods.visible) this._tickPool(dt, this.clods, this.cparts, this.CN, cam);
        if (this.dust.visible || this.mesh.visible) this._tickDust(dt, cam);
      },
      _tickPool(dt, mesh, parts, N, cam) {
        let alive = 0;
        const m = this._m;
        for (let i = 0; i < N; i++) {
          const p = parts[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          // clippings are light: air drag holds them up and slows them quickly; clods drop
          const drag = p.clod ? 1.4 : 3.2;
          p.vy -= (p.clod ? 16 : 9) * dt;
          if (!p.clod && p.vy < -2.2) p.vy = -2.2;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          p.vx *= 1 - drag * dt; p.vz *= 1 - drag * dt;
          p.rx += p.spin * dt; p.rz += p.spin * 0.6 * dt;
          if (p.life <= 0 || p.y < 0.02) { p.life = 0; m.scale.setScalar(0); }
          else {
            alive++;
            const t = p.life / p.max;
            let k = Math.min(1, t * 3.5) * Math.min(1, (1 - t) * 12 + 0.25);
            // shrink away right in front of the camera rather than filling the screen
            if (cam) { const dx = p.x - cam.position.x, dy = p.y - cam.position.y, dz = p.z - cam.position.z; k *= Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy + dz * dz) - 2.2) / 2.5)); }
            m.scale.setScalar(p.s * k);
          }
          m.position.set(p.x, p.y, p.z); m.rotation.set(p.rx, p.rz * 0.5, p.rz); m.updateMatrix();
          mesh.setMatrixAt(i, m.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (!alive) mesh.visible = false;
      },
      _tickDust(dt, cam) {
        let alive = 0;
        const P = this._dPos, S = this._dSize, A = this._dAlpha;
        for (let i = 0; i < this.DN; i++) {
          const p = this.dparts[i];
          if (p.life <= 0) { if (A[i]) A[i] = 0; continue; }
          p.life -= dt;
          if (p.life <= 0) { A[i] = 0; continue; }
          alive++;
          const t = 1 - p.life / p.max;                  // 0 at birth, 1 at the end
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          p.vx *= 1 - 2.4 * dt; p.vz *= 1 - 2.4 * dt; p.vy *= 1 - 1.2 * dt;
          P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
          S[i] = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) * (1 - t));
          A[i] = p.a * Math.min(1, t * 6) * (1 - t * t);
        }
        const g = this.dust.geometry.attributes;
        g.position.needsUpdate = true; g.aSize.needsUpdate = true; g.aAlpha.needsUpdate = true;
        const u = this.dust.material.uniforms;
        if (typeof renderer !== 'undefined' && renderer && cam) {
          u.uScale.value = renderer.getContext().drawingBufferHeight / (2 * Math.tan(cam.fov * Math.PI / 360));
        }
        // the scene light: the sun plus the sky, so dust is bright by day and dim at night
        let L = 1;
        if (typeof dirLight !== 'undefined' && dirLight && typeof hemiLight !== 'undefined' && hemiLight) L = Math.min(1.05, Math.max(0.5, dirLight.intensity * 0.32 + hemiLight.intensity * 0.45));
        u.uLight.value.setRGB(L, L, L);
        this.mesh.material.color.setRGB(Math.min(1, L * 1.05), Math.min(1, L * 1.05), Math.min(1, L * 1.05));
        if (!alive) this.dust.visible = false;
      },

      // Clear everything (stage change, result screens).
      reset(city) {
        this.offSec = 0; this.veilOn = 0; this._veilShown = 0; this._iceNote = 0; this._wasOff = false; this._wasAir = false;
        // desert cities (ground more red than green) throw sand
        const c = city || app.activeCity, gh = (c && c.groundHex) || 0;
        this._sandy = ((gh >> 16) & 255) > ((gh >> 8) & 255) + 8;
        if (this.veil) this.veil.style.opacity = 0;
        if (this.pill) this.pill.classList.remove('on');
        this._pillKey = '';
        if (this.mesh) {
          this._m.scale.setScalar(0); this._m.updateMatrix();
          for (let i = 0; i < this.N; i++) { this.parts[i].life = 0; this.mesh.setMatrixAt(i, this._m.matrix); }
          this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = false;
          for (let i = 0; i < this.CN; i++) { this.cparts[i].life = 0; this.clods.setMatrixAt(i, this._m.matrix); }
          this.clods.instanceMatrix.needsUpdate = true; this.clods.visible = false;
          for (let i = 0; i < this.DN; i++) { this.dparts[i].life = 0; this._dAlpha[i] = 0; }
          this.dust.geometry.attributes.aAlpha.needsUpdate = true; this.dust.visible = false;
        }
      }
    };
