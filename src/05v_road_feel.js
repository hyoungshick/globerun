    // =====================================================================================
    // ROAD FEEL: makes the road, its kerb and the ground beside it feel different.
    //  - Kerb strip (just past the asphalt): a rumble through the suspension, sound and phone.
    //  - Off the road: the mount bucks over the rough ground, grass and dirt fly up from under it,
    //    wheels leave ruts, and wheeled mounts get a green haze at the screen edges while slowed.
    //  - Animals keep their speed off the road, so they only get the gentler grass effects.
    // =====================================================================================
    const RoadFeel = {
      N: 44, mesh: null, parts: [], cursor: 0, veil: null, veilOn: 0,
      odoKerb: 0, odoBump: 0, vibAt: 0, thumpAt: 0, rutClock: 0, tuftClock: 0, offSec: 0,
      _m: null, _col: null,

      _ensure() {
        if (!this.mesh) {
          const geo = new THREE.BoxGeometry(0.2, 0.62, 0.06);
          const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), this.N);
          im.frustumCulled = false; im.count = this.N;
          this._m = new THREE.Object3D(); this._col = new THREE.Color();
          this._m.scale.setScalar(0); this._m.updateMatrix();
          for (let i = 0; i < this.N; i++) {
            im.setMatrixAt(i, this._m.matrix); im.setColorAt(i, this._col.setHex(0x4ade80));
            this.parts.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, s: 1, spin: 0 });
          }
          im.visible = false;
          this.mesh = im;
        }
        if (!this.mesh.parent && FXPool.group) FXPool.group.add(this.mesh);
        if (!this.veil) {
          let el = document.getElementById('offroadVeil');
          if (!el) { el = document.createElement('div'); el.id = 'offroadVeil'; document.body.appendChild(el); }
          this.veil = el;
          let pl = document.getElementById('offroadPill');
          if (!pl) { pl = document.createElement('div'); pl.id = 'offroadPill'; pl.innerHTML = '<span class="op-arrow">▲</span><span class="op-text"></span>'; document.body.appendChild(pl); }
          this.pill = pl;
        }
      },

      _tuft(x, y, z, vx, vy, vz, hex, s) {
        const p = this.parts[this.cursor]; const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.N;
        p.life = 0.55 + Math.random() * 0.35; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
        p.rx = Math.random() * 6; p.rz = Math.random() * 6; p.spin = 6 + Math.random() * 10; p.s = s;
        this.mesh.setColorAt(i, this._col.setHex(hex));
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        this.mesh.visible = true;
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
              for (let i = 0; i < 2 + Math.round(k * 2); i++) {
                const side = (Math.random() - 0.5) * 1.6;
                this._tuft(app.px - sH * 0.9 + cH * side, 0.15, app.pz - cH * 0.9 - sH * side,
                  rx * (3 + Math.random() * 6) * (braking && slip < 2 ? 0 : 1) + sH * spd * 0.25 + (Math.random() - 0.5) * 3, 2.5 + Math.random() * 3.5 * k,
                  rz * (3 + Math.random() * 6) * (braking && slip < 2 ? 0 : 1) + cH * spd * 0.25 + (Math.random() - 0.5) * 3,
                  Math.random() < 0.5 ? 0xffffff : 0xbae6fd, 0.7 + Math.random() * 0.7);
              }
            }
            if (slip > 5 && now - this.vibAt > 140) { this.vibAt = now; FeelFX.vibrate(6); }
            if (slip > 4.5 && !this._iceNote) {
              this._iceNote = 1;
              FXPool.addFloatingText(app.lang === 'en' ? '🧊 SHEET ICE! Turn early, it slides' : '🧊 빙판이다! 미끄러지니 일찍 꺾어라', '#bae6fd');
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
          // Grass and dirt thrown up from under the mount.
          this.tuftClock -= dt;
          if (this.tuftClock <= 0) {
            this.tuftClock = 0.05 - sNorm * 0.022;
            const n = spd > 22 ? 4 : 2;
            for (let i = 0; i < n; i++) {
              const side = (i % 2 ? 1 : -1) * (0.55 + Math.random() * 0.5);
              const back = 0.6 + Math.random() * 1.2;
              // sand on the beach, grass and dirt elsewhere
              const hex = env.distToWater < 55 ? (Math.random() < 0.6 ? 0xe7d7a8 : 0xcbb681) : (Math.random() < 0.72 ? (Math.random() < 0.5 ? 0x4ade80 : 0x16a34a) : 0x8b6b3d);
              this._tuft(app.px + cH * side - sH * back, 0.15, app.pz - sH * side - cH * back,
                sH * spd * 0.25 + cH * side * (1.5 + Math.random() * 3), 3.2 + Math.random() * 3.6 + sNorm * 2.2, cH * spd * 0.25 - sH * side * (1.5 + Math.random() * 3),
                hex, 0.8 + Math.random() * 0.9);
            }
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
            this.pill.lastChild.textContent = app.lang === 'en' ? 'OFF ROAD · slowed' : '도로 밖 · 감속 중';
            this.pill.firstChild.style.transform = 'rotate(' + deg + 'deg)';
            this.pill.firstChild.style.visibility = env.nearestEdge ? 'visible' : 'hidden';
          }
        }

        this._tick(dt);
      },

      _tick(dt) {
        if (!this.mesh || !this.mesh.visible) return;
        let alive = 0;
        const m = this._m;
        for (let i = 0; i < this.N; i++) {
          const p = this.parts[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          p.vy -= 17 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          p.vx *= 1 - 1.6 * dt; p.vz *= 1 - 1.6 * dt;
          p.rx += p.spin * dt; p.rz += p.spin * 0.7 * dt;
          if (p.life <= 0 || p.y < 0.02) { p.life = 0; m.scale.setScalar(0); }
          else { alive++; m.scale.setScalar(p.s * Math.min(1, p.life * 4)); }
          m.position.set(p.x, p.y, p.z); m.rotation.set(p.rx, 0, p.rz); m.updateMatrix();
          this.mesh.setMatrixAt(i, m.matrix);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        if (!alive) this.mesh.visible = false;
      },

      // Clear everything (stage change, result screens).
      reset() {
        this.offSec = 0; this.veilOn = 0; this._veilShown = 0; this._iceNote = 0;
        if (this.veil) this.veil.style.opacity = 0;
        if (this.pill) this.pill.classList.remove('on');
        this._pillKey = '';
        if (this.mesh) {
          this._m.scale.setScalar(0); this._m.updateMatrix();
          for (let i = 0; i < this.N; i++) { this.parts[i].life = 0; this.mesh.setMatrixAt(i, this._m.matrix); }
          this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = false;
        }
      }
    };
