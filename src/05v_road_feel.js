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
          if (!pl) { pl = document.createElement('div'); pl.id = 'offroadPill'; pl.innerHTML = '<span class="op-arrow">▲</span>'; document.body.appendChild(pl); }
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

        // ---- phone-sized notice with an arrow back to the nearest road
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

    // ---------------------------------------------------------------------------------------
    // RoadPaving: the surface of the whole street network, laid as continuous strips and drawn with
    // one call per material. Each map segment used to be its own rectangle with round caps between
    // them: the lines and kerbs stopped short of every bend (half to two thirds of the road length of
    // the real cities had no lane lines), narrow roads grew a disc at every map point, and corners
    // were bare notches.
    //  - A street is followed through its bends, so sidewalk, kerb, asphalt and lines run on.
    //  - Where streets meet, each corner between two arms is rounded off (the idea is from citygen,
    //    MIT, github.com/hxtnv/citygen), and the kerb and the sidewalk go round it.
    //  - A corner is only rounded as far as a ride still counts as on the road there (1.4 m past the
    //    asphalt, see queryEnvironmentAt), so what looks like road is road.
    // Bridges keep their own raised deck; they only count as arms of the crossing they end at.
    // ---------------------------------------------------------------------------------------
    const RoadPaving = {
      WALK: 1.85, SLACK: 1.3,

      _strip() {
        const P = [], U = [], I = [];
        const v = (x, y, z, a, b) => { P.push(x, y, z); U.push(a, b); return P.length / 3 - 1; };
        const tri = (a, b, c) => {   // always facing up
          const ux = P[b * 3] - P[a * 3], uz = P[b * 3 + 2] - P[a * 3 + 2], wx = P[c * 3] - P[a * 3], wz = P[c * 3 + 2] - P[a * 3 + 2];
          if (uz * wx - ux * wz >= 0) I.push(a, b, c); else I.push(a, c, b);
        };
        return { P, U, I, v, tri, quad(a, b, c, d) { tri(a, b, c); tri(b, d, c); } };
      },
      _mesh(s, mat, order, parent) {
        if (!s.I.length) return null;
        const g = new THREE.BufferGeometry(), n = s.P.length / 3, N = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) N[i * 3 + 1] = 1;
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(s.U, 2)); g.setIndex(s.I);
        const m = new THREE.Mesh(g, mat);
        m.renderOrder = order; m.receiveShadow = true; m.userData.batchWide = true; m.userData.paving = true;
        parent.add(m);
        return m;
      },

      // Where the arms of a node meet: for each corner between neighbouring arms (counter-clockwise), its
      // outline at `k` metres past the asphalt edge, and how far along each arm it reaches.
      corners(n) {
        const arms = n.adj.map((ei) => {
          const e = world.edges[ei], out = e.a === n.id ? 1 : -1, ux = e.dx / e.len * out, uz = e.dz / e.len * out;
          return { ei, e, ux, uz, h: e.halfW, ang: Math.atan2(uz, ux), left: 0, right: 0 };
        }).sort((p, q) => p.ang - q.ang);
        const list = arms.map((p, i) => {
          const q = arms[(i + 1) % arms.length];
          let th = q.ang - p.ang; if (th <= 1e-6) th += Math.PI * 2;
          const at = (a, s, side, k) => [n.x + a.ux * s - a.uz * side * (a.h + k), n.z + a.uz * s + a.ux * side * (a.h + k)];
          if (th > Math.PI * 1.02) {   // the outer side of a bend, or a dead end: round
            const a0 = p.ang + Math.PI / 2, span = th - Math.PI, seg = Math.max(2, Math.ceil(span / 0.35));
            return { p, q, round: true, line: (k) => Array.from({ length: seg + 1 }, (_, j) => { const f = j / seg, a = a0 + span * f, r = p.h + (q.h - p.h) * f + k; return [n.x + Math.cos(a) * r, n.z + Math.sin(a) * r]; }), hub: [n.x, n.z] };
          }
          const sin = Math.sin(th), cos = Math.cos(th);
          if (th > Math.PI * 0.94) return { p, q, line: (k) => [at(p, 0, 1, k), at(q, 0, -1, k)], hub: [n.x, n.z] };
          const sp = (q.h + p.h * cos) / sin, sq = (p.h + q.h * cos) / sin;
          const r = Math.min(9, this.SLACK / (1 - Math.sin(th / 2)));
          let t = r / Math.tan(th / 2);
          t = Math.min(t, p.e.len * 0.9 - sp, q.e.len * 0.9 - sq);
          p.left = Math.max(0, Math.min(p.e.len, sp + Math.max(0, t))); q.right = Math.max(0, Math.min(q.e.len, sq + Math.max(0, t)));
          if (t < 0.3) return { p, q, sharp: true };   // two roads running side by side: nothing to round
          return { p, q, hub: at(p, sp, 1, 0), line: (k) => {
            const A = at(p, sp + t, 1, k), B = at(q, sq + t, -1, k), kp = (k + k * cos) / sin, C = at(p, sp + kp, 1, k);
            return Array.from({ length: 7 }, (_, j) => { const f = j / 6, g = 1 - f; return [g * g * A[0] + 2 * g * f * C[0] + f * f * B[0], g * g * A[1] + 2 * g * f * C[1] + f * f * B[1]]; });
          } };
        });
        return { arms, list };
      },

      // Streets: runs of land segments followed through their bends.
      streets() {
        const E = world.edges, N = world.nodes, used = new Set(), out = [];
        const through = (ni) => {
          const a = N[ni].adj; if (a.length !== 2) return false;
          const p = E[a[0]], q = E[a[1]];
          if (p.isBridge || q.isBridge || p.isNarrow !== q.isNarrow) return false;
          const s = (p.a === ni ? 1 : -1) * (q.a === ni ? 1 : -1);
          return (p.dx * q.dx + p.dz * q.dz) / (p.len * q.len) * s < 0.25;   // turns by less than about 75 degrees
        };
        const walk = (ei, from) => {
          const run = [{ e: E[ei], n: from }]; used.add(ei); let ni = E[ei].a === from ? E[ei].b : E[ei].a;
          while (through(ni)) { const k = N[ni].adj.find((i) => !used.has(i)); if (k === undefined) break; run.push({ e: E[k], n: ni }); used.add(k); ni = E[k].a === ni ? E[k].b : E[k].a; }
          out.push({ run, end: ni, loop: ni === from && through(ni) });
        };
        E.forEach((e, i) => { if (used.has(i) || e.isBridge) return; if (!through(e.a)) walk(i, e.a); else if (!through(e.b)) walk(i, e.b); });
        E.forEach((e, i) => { if (!used.has(i) && !e.isBridge) walk(i, e.a); });   // closed loops
        return out;
      },

      // The centre line of a street: points with the distance along it, the half width there and the
      // direction to the side (longer on the outside of a bend, so strips keep their width).
      centre(st) {
        const pts = [], N = world.nodes;
        let s = 0;
        st.run.forEach((r, i) => {
          const e = r.e, A = N[r.n], B = N[e.a === r.n ? e.b : e.a], ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len;
          const prev = i ? st.run[i - 1].e.halfW : e.halfW, next = i < st.run.length - 1 ? st.run[i + 1].e.halfW : e.halfW;
          if (!i) pts.push({ x: A.x, z: A.z, s, h: e.halfW });
          // a street that gets wider or narrower does so over a few metres, on the narrow side
          const tp = (o) => Math.min(e.len * 0.45, Math.max(6, (o - e.halfW) * 4));
          if (prev > e.halfW + 0.05) pts.push({ x: A.x + ux * tp(prev), z: A.z + uz * tp(prev), s: s + tp(prev), h: e.halfW });
          if (next > e.halfW + 0.05) pts.push({ x: B.x - ux * tp(next), z: B.z - uz * tp(next), s: s + e.len - tp(next), h: e.halfW });
          s += e.len;
          pts.push({ x: B.x, z: B.z, s, h: Math.max(e.halfW, next), node: i < st.run.length - 1 });
        });
        // A bend is a curve, not a corner: it leaves the map's line by at most SLACK metres, on the inside.
        for (let i = pts.length - 2; i > 0; i--) {
          const p = pts[i], a = pts[i - 1], b = pts[i + 1]; if (!p.node) continue;
          const la = p.s - a.s, lb = b.s - p.s, ax = (p.x - a.x) / la, az = (p.z - a.z) / la, bx = (b.x - p.x) / lb, bz = (b.z - p.z) / lb;
          const half = Math.sqrt(Math.max(0, (1 - ax * bx - az * bz) / 2)), t = Math.min(la * 0.48, lb * 0.48, half > 1e-3 ? this.SLACK * 2 / half : 0);
          if (half < 0.03 || t < 0.6) continue;
          const n = half > 0.2 ? 6 : 3, arc = [];
          for (let k = 0; k <= n; k++) {
            const f = k / n, g = 1 - f, w = f < 0.5 ? a.h + (p.h - a.h) * (1 - t / la * (1 - 2 * f)) : p.h + (b.h - p.h) * (t / lb * (2 * f - 1));
            arc.push({ x: g * g * (p.x - ax * t) + 2 * g * f * p.x + f * f * (p.x + bx * t), z: g * g * (p.z - az * t) + 2 * g * f * p.z + f * f * (p.z + bz * t), s: p.s - t + 2 * t * f, h: w });
          }
          pts.splice(i, 1, ...arc);
        }
        for (let i = 0; i < pts.length; i++) {
          let a = pts[i - 1], b = pts[i + 1]; const p = pts[i];
          if (st.loop && !a) a = pts[pts.length - 2]; if (st.loop && !b) b = pts[1];
          const d = (o, q) => { const x = q.x - o.x, z = q.z - o.z, l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
          const d0 = a ? d(a, p) : d(p, b), d1 = b ? d(p, b) : d0;
          let mx = -(d0[1] + d1[1]), mz = d0[0] + d1[0]; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
          const k = 1 / Math.max(0.6, -mx * d1[1] + mz * d1[0]);
          p.nx = mx * k; p.nz = mz * k;
        }
        pts.length_ = s;
        return pts;
      },
      // The part of a centre line between two distances.
      cut(pts, s0, s1) {
        const at = (s) => {
          let i = 1; while (i < pts.length - 1 && pts[i].s < s) i++;
          const a = pts[i - 1], b = pts[i], f = Math.max(0, Math.min(1, (s - a.s) / Math.max(1e-6, b.s - a.s))), m = (k) => a[k] + (b[k] - a[k]) * f;
          return { x: m('x'), z: m('z'), s, h: m('h'), nx: m('nx'), nz: m('nz') };
        };
        return s1 - s0 < 0.05 ? [] : [at(s0)].concat(pts.filter((p) => p.s > s0 + 0.05 && p.s < s1 - 0.05), [at(s1)]);
      },
      // A strip along points, between two offsets to the side.
      lay(b, pts, o0, o1, y, uv) {
        let a0 = -1, a1 = -1;
        pts.forEach((p) => {
          const l = o0(p), r = o1(p), x0 = p.x + p.nx * l, z0 = p.z + p.nz * l, x1 = p.x + p.nx * r, z1 = p.z + p.nz * r;
          const u0 = uv(p, 0, x0, z0), u1 = uv(p, 1, x1, z1), b0 = b.v(x0, y, z0, u0[0], u0[1]), b1 = b.v(x1, y, z1, u1[0], u1[1]);
          if (a0 >= 0) b.quad(a0, a1, b0, b1);
          a0 = b0; a1 = b1;
        });
      },
      _fan(b, hub, line, y, uv) {
        const c = b.v(hub[0], y, hub[1], ...uv(hub[0], hub[1])); let p = -1;
        line.forEach(([x, z]) => { const q = b.v(x, y, z, ...uv(x, z)); if (p >= 0) b.tri(c, p, q); p = q; });
      },

      // Lane lines for two, four and six lanes side by side in one picture, so every street shares a material.
      LANES: [2, 4, 6],
      laneFor(h) { return h < 6.8 ? 0 : (h < 13 ? 1 : 2); },
      _paint() {
        const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
        const x = c.getContext('2d'), W = 2048 / 3; x.clearRect(0, 0, 2048, 256);
        this.LANES.forEach((n, i) => {
          const x0 = i * W, m = [11, 18, 29][i] / W, px = (w) => Math.max(3, w / m), line = (at, w) => x.fillRect(x0 + at * W - px(w) / 2, 0, px(w), 256);
          x.fillStyle = '#f8fafc'; line(0.022, 0.2); line(0.978, 0.2);
          x.fillStyle = '#facc15'; const g = px(0.17) / W; line(0.5 - g, 0.17); line(0.5 + g, 0.17);
          x.fillStyle = '#f1f5f9';
          for (let k = 1; k < n; k++) if (k * 2 !== n) x.fillRect(x0 + (0.022 + 0.956 * k / n) * W - px(0.17) / 2, 40, px(0.17), 90);
        });
        const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
        const z = document.createElement('canvas'); z.width = 32; z.height = 4;
        const y = z.getContext('2d'); y.clearRect(0, 0, 32, 4); y.fillStyle = '#f8fafc'; y.fillRect(0, 0, 17, 4);
        const s = new THREE.CanvasTexture(z); s.wrapS = THREE.RepeatWrapping; s.anisotropy = 4;
        return { lines: t, zebra: s };
      },

      build(parent, mats) {
        const E = world.edges, N = world.nodes, W = this.WALK, S = () => this._strip();
        const walk = S(), kerb = S(), tar = S(), gravel = S(), paint = S(), zebra = S(), turf = S(), rim = S();
        const flat = (x, z) => [x / 11, z / 11], none = () => [0, 0], kUv = (v0) => (p, side) => [side, (p.s + v0) / 3.4];
        const land = (n) => n.adj.some((i) => !E[i].isBridge), ends = new Map();
        const stat = { km: 0, lined: 0, streets: 0, corners: 0 };
        // crossings, dead ends, and the ends of streets that change into something else
        N.forEach((n) => {
          if (!n.adj.length || !land(n)) return;
          ends.set(n.id, null);
        });
        const streets = this.streets(), inner = new Set();
        streets.forEach((st) => st.run.forEach((r, i) => { if (i) inner.add(r.n); }));
        streets.forEach((st) => { if (st.loop) inner.add(st.end); });
        ends.forEach((_, id) => {
          if (inner.has(id)) return;
          const n = N[id], c = this.corners(n); ends.set(id, c);
          this._fan(tar, [n.x, n.z], Array.from({ length: 13 }, (_, j) => { const r = Math.min(...c.arms.map((a) => a.h)), a = j / 12 * Math.PI * 2; return [n.x + Math.cos(a) * r, n.z + Math.sin(a) * r]; }), 0.02, flat);
          c.list.forEach((k) => {
            if (k.sharp) return;
            stat.corners++;
            this._fan(tar, k.hub, k.line(0), 0.02, flat);
            if (k.p.e.isBridge || k.q.e.isBridge) return;   // the deck of a bridge has railings, not a sidewalk
            this._fan(walk, k.hub, k.line(W), 0.015, none);
            const a = k.line(-0.18), b = k.line(Math.min(k.p.e.isNarrow || k.q.e.isNarrow ? 0.32 : 0.67, W)); let s = 0, l = -1, r = -1;
            a.forEach((q, j) => { if (j) s += Math.hypot(b[j][0] - b[j - 1][0], b[j][1] - b[j - 1][1]); const u = kerb.v(q[0], 0.018, q[1], 0, s / 3.4), w = kerb.v(b[j][0], 0.018, b[j][1], 1, s / 3.4); if (l >= 0) kerb.quad(l, r, u, w); l = u; r = w; });
          });
        });
        // Map data often lays two streets over each other (the two sides of an avenue, slip roads). Only one of
        // them is painted there: the wider street goes first, then the longer, and what comes later keeps off it.
        const owner = new Map(), done = new Map(), CELL = 24;
        streets.forEach((st) => { st.len = st.run.reduce((q, r) => q + r.e.len, 0); st.wide = Math.max(...st.run.map((r) => r.e.halfW)); st.run.forEach((r) => owner.set(r.e, st)); });
        streets.sort((p, q) => q.wide - p.wide || q.len - p.len);
        const mark = (a, b, st) => {
          const o = { ax: a.x, az: a.z, dx: b.x - a.x, dz: b.z - a.z, h: Math.max(a.h, b.h), st }, k = Math.floor((a.x + b.x) / 2 / CELL) + ',' + Math.floor((a.z + b.z) / 2 / CELL);
          if (!done.has(k)) done.set(k, []); done.get(k).push(o);
        };
        const inside = (x, z, o, h) => { const l = o.dx * o.dx + o.dz * o.dz || 1, t = Math.max(0, Math.min(1, ((x - o.ax) * o.dx + (z - o.az) * o.dz) / l)); return Math.hypot(x - o.ax - o.dx * t, z - o.az - o.dz * t) < h; };
        const side = (p, fn) => [-0.85, 0, 0.85].some((f) => fn(p.x + p.nx * p.h * f, p.z + p.nz * p.h * f));
        const painted = (p, st) => side(p, (x, z) => {
          const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
          for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) if ((done.get((cx + i) + ',' + (cz + k)) || []).some((o) => o.st !== st && inside(x, z, o, o.h - 0.8))) return true;
          return false;
        });
        // a street that crosses here (one running alongside does not count)
        const crossed = (p, st) => side(p, (x, z) => (world.spatialGrid[`${Math.floor(x / GRID_CELL)},${Math.floor(z / GRID_CELL)}`] || []).some((i) => {
          const e = E[i]; return owner.get(e) !== st && Math.abs((-e.dz * p.nx + e.dx * p.nz) / e.len) < 0.9 * Math.hypot(p.nx, p.nz) && inside(x, z, e, e.halfW - 0.8);
        }));
        const zebras = [];
        streets.forEach((st) => {
          const pts = this.centre(st), L = pts.length_, first = st.run[0], last = st.run[st.run.length - 1], narrow = first.e.isNarrow;
          stat.km += L / 1000; stat.streets++;
          const arm = (id, e) => { const c = st.loop ? null : ends.get(id); return (c && c.arms.find((a) => a.e === e)) || { left: 0, right: 0 }; };
          const a = arm(first.n, first.e), b = arm(st.end, last.e);   // left and right of an arm are seen from its crossing
          this.lay(walk, pts, (p) => -(p.h + W), (p) => p.h + W, 0.015, none);
          this.lay(tar, pts, (p) => -p.h, (p) => p.h, 0.02, (p, i, x, z) => flat(x, z));
          const kw = narrow ? 0.32 : 0.67;
          [[1, a.left, b.right], [-1, a.right, b.left]].forEach(([side, t0, t1]) => {
            this.lay(kerb, this.cut(pts, t0, L - t1), (p) => side * (p.h - 0.18), (p) => side * (p.h + kw), 0.018, kUv(0));
          });
          // crossings: a zebra and a stop line on every arm of a real crossing
          const major = (id) => !st.loop && N[id].adj.length >= 3 && Math.max(...N[id].adj.map((i) => E[i].halfW)) >= 8;
          const reach = (t) => Math.max(t.left, t.right);
          let s0 = reach(a) + (N[first.n].adj.length > 1 ? 1.4 : 0), s1 = L - reach(b) - (N[st.end].adj.length > 1 ? 1.4 : 0);
          if (!narrow && L > 30 && !mats.circuit) {
            [[first.n, s0, 1], [st.end, s1, -1]].forEach(([id, s, dir], i) => {
              if (!major(id) || (i ? s - s0 : s1 - s) < 18) return;
              const band = (from, to, u) => { const q = this.cut(pts, Math.min(from, to), Math.max(from, to)); this.lay(zebra, q, (p) => -(p.h - 0.7), (p) => p.h - 0.7, 0.026, (p, k) => [u ? k * Math.round((p.h - 0.7) * 2 / 1.2) : 0.25, 0.5]); };
              const m = this.cut(pts, Math.min(s, s + dir * 5), Math.max(s, s + dir * 5)), A = m[0], B = m[m.length - 1];
              if (A.nx * B.nx + A.nz * B.nz < 0.97 * Math.hypot(A.nx, A.nz) * Math.hypot(B.nx, B.nz) || m.some((p) => Math.hypot(p.nx, p.nz) > 1.02 || painted(p, st) || crossed(p, st))) return;   // only on a straight, clear stretch
              if (zebras.some((o) => { const g = Math.hypot(o.x - A.x, o.z - A.z); return g < (o.id === id ? (o.h + A.h) * 0.6 : 30); })) return;
              zebras.push({ x: A.x, z: A.z, h: A.h, id });
              mark(A, B, st); band(s, s + dir * 3, true); band(s + dir * 4.1, s + dir * 4.6, false);
              if (i) s1 = s - 5.4; else s0 = s + 5.4;
            });
          }
          // lane lines, broken only by gravel
          let run = 0; const spans = [];
          st.run.forEach((r) => {
            const e = r.e, g = e.surface === 'gravel', from = Math.max(run, s0), to = Math.min(run + e.len, s1);
            if (g) {
              const q = this.cut(pts, Math.max(run, reach(a)), Math.min(run + e.len, L - reach(b)));
              this.lay(gravel, q, (p) => -p.h, (p) => p.h, 0.021, (p, i) => [i * 2, p.s / 14]);
            } else if (to > from) {
              const w = this.laneFor(e.halfW), lst = spans[spans.length - 1];
              if (lst && lst.w === w && Math.abs(lst.to - from) < 0.01 && lst.tram === e.hasTramRail) lst.to = to; else spans.push({ from, to, w, tram: e.hasTramRail });
            }
            run += e.len;
          });
          const clear = [];
          spans.forEach((sp) => {
            const q = this.cut(pts, sp.from, sp.to), n = Math.max(1, Math.round((sp.to - sp.from) / 4)); let open = null, k = 1;
            for (let i = 0; i <= n; i++) {
              const at = sp.from + (sp.to - sp.from) * i / n; while (k < q.length - 1 && q[k].s < at) k++;
              const a = q[k - 1], b = q[k]; if (!b) return;
              const f = (at - a.s) / Math.max(1e-6, b.s - a.s), c = {}; ['x', 'z', 'h', 'nx', 'nz'].forEach((key) => { c[key] = a[key] + (b[key] - a[key]) * f; });
              const ok = !painted(c, st);
              if (ok && !open) clear.push(open = { ...sp, from: at, to: at }); else if (ok) open.to = at; else open = null;
            }
          });
          clear.forEach((sp) => {
            if (sp.to - sp.from < 9) return;
            { const n = Math.ceil((sp.to - sp.from) / 8); let o = null; for (let i = 0; i <= n; i++) { const c = this.cut(pts, Math.max(0, sp.from + (sp.to - sp.from) * i / n - 0.1), sp.from + (sp.to - sp.from) * i / n + 0.1)[0]; if (o && c) mark(o, c, st); o = c; } }
            stat.lined += (sp.to - sp.from) / 1000;
            const q = this.cut(pts, sp.from, sp.to);
            this.lay(paint, q, (p) => -(p.h - 0.35), (p) => p.h - 0.35, 0.025, (p, i) => [(sp.w + 0.004 + i * 0.992) / 3, p.s / 12]);
            // Planted median on the long straights of grand avenues (visual only, drivable) so wide roads read as
            // boulevards. Not through bends or on a race track, where rides use the middle of the road.
            let at = 0;
            if (sp.w === 2 && !sp.tram && !mats.circuit) st.run.forEach(({ e }) => {
              const from = Math.max(sp.from + 2, at + e.halfW + 3.4), to = Math.min(sp.to - 2, at + e.len - e.halfW - 3.4); at += e.len;
              if (to - from < 8) return;
              const m = this.cut(pts, from, to);
              this.lay(turf, m, () => -0.75, () => 0.75, 0.14, none);
              this.lay(rim, m, () => -0.89, () => -0.75, 0.12, none); this.lay(rim, m, () => 0.75, () => 0.89, 0.12, none);
            });
          });
        });
        if (!Tex.roadLanes) { const t = this._paint(); Tex.roadLanes = t.lines; Tex.zebra = t.zebra; }
        const lines = new THREE.MeshStandardMaterial({ map: Tex.roadLanes, roughness: 0.72, transparent: true, depthWrite: false });
        const cross = new THREE.MeshBasicMaterial({ map: Tex.zebra, transparent: true, opacity: 0.8, depthWrite: false });
        this._mesh(walk, mats.walk, -8, parent); this._mesh(kerb, mats.kerb, -7.5, parent); this._mesh(tar, mats.asphalt, -7, parent); this._mesh(gravel, mats.gravel, -6.9, parent);
        this._mesh(paint, lines, -6, parent); this._mesh(zebra, cross, -5, parent);
        this._mesh(turf, new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 }), 0, parent); this._mesh(rim, new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }), 0, parent);
        this.last = stat;
        return stat;
      }
    };
    window.RoadPaving = RoadPaving;
