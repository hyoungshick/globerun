    // =========================================================================
    // 8C. STAGE DIFFICULTY CURVE + TRAFFIC DIRECTOR + CITY-THEMED TRAFFIC
    //     StageDifficulty : one table that scales traffic, pedestrians, boss HP,
    //                       boss signature-move frequency and weapon cadence with
    //                       the number of cleared regions (stage step).
    //     TrafficDirector : multi-lane traffic that changes lanes, yields to the
    //                       charging player, swerves away when oncoming and only
    //                       respawns out of the player's view cone.
    //     CityTraffic     : per-city vehicle and animal mix (delivery scooters in
    //                       Seoul, black cabs in London, camels in Cairo ...).
    // =========================================================================

    // Seconds added by a mystery-box time bonus (capped at the stage limit).
    const DIFF_TIME_BONUS = 3.5;

    const StageDifficulty = {
      // Values were tuned with tools/qa/sim.py (scripted bot runs per stage). Raised in Dec 2026:
      // players found it too easy, wins came with 15-25 s to spare.
      // Onboarding cushion that fades over the first four cities (it used to stop at once after
      // the second, which made the third city the hardest step of the early game).
      early(step) { return [0.84, 0.88, 0.92, 0.96][Math.max(0, step | 0)] || 1; },
      forStep(step) {
        const s = Math.max(0, step | 0);
        const k = Math.min(1, s / 12);
        const ease = k * k * (3 - 2 * k);
        const a = this.early(s);
        const d = this._cushion(a, {
          step: s,
          k: ease,
          trafficUrban: Math.round(13 + 9 * ease),
          trafficRural: Math.round(8 + 7 * ease),
          trafficSpeedMult: 0.90 + 0.16 * ease,
          yieldChance: 0.92 - 0.12 * ease,
          pedCount: Math.round(18 + 18 * ease),
          itemBoxes: Math.round(80 - 20 * ease),
          bossHpMult: 1.0 + 0.26 * ease,
          bossMoveCd: 9.5 - 4.5 * ease,
          weaponCdMult: 1.25 - 0.2 * ease,
          bossDodgeMult: 0.92 + 0.16 * ease,
          bossSpeedMult: 0.89 + 0.12 * ease
        });
        // EASY / HARD scale the tuned NORMAL values.
        return (typeof GameMode !== 'undefined') ? GameMode.tune(d) : d;
      },
      _cushion(a, d) {
        if (a >= 1) return d;
        return Object.assign(d, {
          early: a,
          bossHpMult: d.bossHpMult * a,
          bossSpeedMult: d.bossSpeedMult * (0.72 + 0.28 * a),
          bossDodgeMult: d.bossDodgeMult * a,
          bossMoveCd: d.bossMoveCd / a,
          weaponCdMult: d.weaponCdMult / a,
          trafficUrban: Math.round(d.trafficUrban * (0.55 + 0.45 * a)),
          trafficRural: Math.round(d.trafficRural * (0.55 + 0.45 * a)),
          yieldChance: Math.min(0.98, d.yieldChance + (1 - a) * 0.2)
        });
      },
      current() {
        const d = this.forStep((typeof app !== 'undefined' && app.currentStageStep) || 0);
        return (typeof FirstRun !== 'undefined') ? FirstRun.soften(d) : d;
      }
    };

    const TrafficDirector = {
      hornCd: 0,

      lanesFor(e) {
        if (!e || e.isNarrow) return 1;
        return e.halfW >= 13 ? 3 : (e.halfW >= 8.5 ? 2 : 1);
      },

      // Lateral offset (signed, along edge normal) for a traffic agent this frame.
      laneOffset(ac, e, dt) {
        const lanes = this.lanesFor(e);
        if (ac.lane === undefined) ac.lane = (ac.seed || 0) % 3;
        if (ac.lane >= lanes) ac.lane = lanes - 1;
        const usable = e.halfW * 0.90;
        const laneW = usable / lanes;
        const base = laneW * (ac.lane + 0.5);
        if (ac.latCur === undefined || ac.lastEdge !== ac.edgeIdx) {
          if (ac.latCur === undefined) ac.latCur = base;
          ac.lastEdge = ac.edgeIdx;
        }
        let target = base;
        if (ac.yieldTimer > 0) {
          ac.yieldTimer -= dt;
          target = ac.yieldTarget;
          if (ac.yieldTimer <= 0) { ac.yieldTimer = 0; ac.speedMul = 1; }
        } else if (ac.laneChangeCd !== undefined) {
          ac.laneChangeCd -= dt;
          if (ac.laneChangeCd <= 0 && lanes > 1) {
            ac.laneChangeCd = 7 + Math.random() * 9;
            ac.lane = (ac.lane + (Math.random() < 0.5 ? 1 : lanes - 1)) % lanes;
          }
        } else {
          ac.laneChangeCd = 4 + Math.random() * 8;
        }
        const rate = ac.yieldTimer > 0 ? 3.4 : 1.4;
        ac.latCur += (Math.max(0.6, Math.min(e.halfW * 0.93, target)) - ac.latCur) * followK(rate, dt);
        return ac.latCur * ac.dir;
      },

      // Called per car near the player while driving: pull aside when the player bears down.
      considerYield(ac, e, x, z, diff) {
        if (app.mode !== 'driving' || ac.stunTimer > 0) return;
        const dx = x - app.px, dz = z - app.pz;
        const d2 = dx * dx + dz * dz;
        if (d2 > 60 * 60) { ac.yieldRolled = false; return; }
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        const along = dx * fx + dz * fz;
        const lat = dx * fz - dz * fx;
        const spd = Math.abs(app.speed);
        if (along < 3 || along > 18 + spd * 1.15 || Math.abs(lat) > 3.6 || spd < 10) return;
        if (ac.yieldTimer > 0) return;
        if (!ac.yieldRolled) {
          ac.yieldRolled = true;
          ac.willYield = Math.random() < diff.yieldChance || app.boostTimer > 0 || app.superDashTimer > 0;
        }
        if (!ac.willYield) return;
        // Where is the player across this road, in the car's lateral frame?
        const pLat = ((app.px - e.ax) * e.nx + (app.pz - e.az) * e.nz) * ac.dir;
        const goOut = pLat < ac.latCur;
        ac.yieldTarget = goOut ? e.halfW * 0.93 : 0.6;
        if (Math.abs(ac.yieldTarget - pLat) < 2.6) ac.yieldTarget = goOut ? 0.6 : e.halfW * 0.93;
        const carFx = Math.sin(ac.mesh.rotation.y), carFz = Math.cos(ac.mesh.rotation.y);
        const oncoming = (carFx * fx + carFz * fz) < -0.3;
        ac.yieldTimer = 2.4;
        ac.speedMul = oncoming ? 0.55 : 0.82;
        if (oncoming && along < 34) this.honk(lat);
      },

      // One vehicle, one frame. Owner rule (2026-12): nothing vanishes and reappears at a collision. A
      // vehicle that was knocked off its road is where the knock left it:
      //   - in flight it moves under its own speed and gravity, and comes off a building instead of
      //     going into it;
      //   - after a short shove (an animal, a scooter, a car the monster brushed) it makes its own way
      //     back to its lane at a pace it could drive;
      //   - after a real crash it is a wreck. It stays where it came to rest, and goes back into traffic
      //     only when it is far behind the ride.
      // Before this, the moment the flight ended the car was put back on the spot of the road where it
      // had been hit, at full speed, in the path of the ride that had just hit it.
      WRECK_M: 9,             // knocked further than this from its lane: a wreck
      BACK_MPS: 7,            // the pace of the way back to the lane
      WRECK_AWAY: 160,        // a wreck goes back into traffic from this far away, behind the ride (any side from 300 m)
      drive(ac, dt, diff) {
        if (ac.baseSpeed) ac.speed = ac.baseSpeed * (ac.speedMul || 1);
        const m = ac.mesh.position;
        if (ac.stunTimer > 0) {
          const floor = (world.edges[ac.edgeIdx] || {}).isBridge ? 0.26 : 0.04;
          ac.stunTimer -= dt; ac.knockVy -= 26 * dt;
          const nx = m.x + ac.knockVx * dt, nz = m.z + ac.knockVz * dt;
          if (PhysicsArena.wallAt(nx, nz, 1.2, m.y)) { ac.knockVx *= -0.3; ac.knockVz *= -0.3; ac.spinVel *= 0.5; }
          else { m.x = nx; m.z = nz; }
          m.y = Math.max(floor, m.y + ac.knockVy * dt);
          ac.mesh.rotation.y += ac.spinVel * dt;
          ac.mesh.rotation.z = Math.sin(ac.stunTimer * 12) * (ac.isBus ? 0.09 : 0.28) * Math.min(1, Math.max(0, ac.stunTimer) / 0.35);   // it settles, it does not snap level (a bus rocks less)
          if (m.y <= floor + 0.01 && ac.knockVy < 0) { ac.knockVy = -ac.knockVy * 0.35; ac.knockVx *= 0.72; ac.knockVz *= 0.72; }
          if (ac.stunTimer <= 0) { ac.mesh.rotation.z = 0; m.y = floor; this._landed(ac); }
          return;
        }
        if (ac.wreck) {
          ac.speed = 0;
          const dx = m.x - app.px, dz = m.z - app.pz, d = Math.hypot(dx, dz);
          const behind = dx * Math.sin(app.heading) + dz * Math.cos(app.heading) < 0;
          if (app.mode !== 'driving' || d < this.WRECK_AWAY || (!behind && d < 300) || world.edges.length <= 4) return;
          if (!this._recycle(ac)) return;
          ac.wreck = false; ac.offX = ac.offZ = 0;
        } else advanceGraphAgent(ac, dt);
        let e = world.edges[ac.edgeIdx];
        if (!e) return;
        let laneOff = this.laneOffset(ac, e, dt);
        let x = e.ax + e.dx * ac.t + e.nx * laneOff, z = e.az + e.dz * ac.t + e.nz * laneOff;
        // Keep traffic dense & lively around player's active neighborhood!
        const distFromP = Math.hypot(x - app.px, z - app.pz);
        if (app.mode === 'driving' && distFromP > 330 && world.edges.length > 4) {
          if (this._recycle(ac)) {
            ac.offX = ac.offZ = 0;
            e = world.edges[ac.edgeIdx]; laneOff = this.laneOffset(ac, e, 0);
            x = e.ax + e.dx * ac.t + e.nx * laneOff; z = e.az + e.dz * ac.t + e.nz * laneOff;
          }
        } else if (app.mode === 'driving' && distFromP < 5.6 && app.speed > 21.0 && Math.random() < 0.03) {
          SoundStudio.playMaleCommentary('traffic');
        }
        this.considerYield(ac, e, x, z, diff);
        let yaw = Math.atan2(e.dx * ac.dir, e.dz * ac.dir) + (ac.yieldTimer > 0 ? 0.12 * Math.sign((ac.yieldTarget || 0) - (ac.latCur || 0)) * -ac.dir : 0);
        if (ac.offX || ac.offZ) {
          // on its way back to the lane: what is left of the way shrinks at BACK_MPS, and it faces where it goes
          const left = Math.hypot(ac.offX, ac.offZ), k = Math.max(0, left - this.BACK_MPS * dt) / (left || 1);
          ac.offX *= k; ac.offZ *= k;
          x += ac.offX; z += ac.offZ;
          if (k > 0 && Math.hypot(x - m.x, z - m.z) > 0.01) yaw = Math.atan2(x - m.x, z - m.z);
        }
        m.set(x, e.isBridge ? 0.26 : 0.04, z);
        ac.mesh.rotation.y = yaw;
        if (ac.legs) CityTraffic.animate(ac, dt);
        if (ac.wheels) ac.wheels.forEach((w) => { w.rotation.x += ac.speed * dt * 2.4; });
      },
      // The flight is over: how far from its lane did it come down?
      _landed(ac) {
        const e = world.edges[ac.edgeIdx];
        if (!e) return;
        const lane = (ac.latCur || 0) * ac.dir, m = ac.mesh.position;
        ac.offX = m.x - (e.ax + e.dx * ac.t + e.nx * lane); ac.offZ = m.z - (e.az + e.dz * ac.t + e.nz * lane);
        ac.wreck = !ac.soft && Math.hypot(ac.offX, ac.offZ) > this.WRECK_M;
      },
      // A new place on a road near the ride where the player is not looking. False when none came up this frame.
      _recycle(ac) {
        for (let tryK = 0; tryK < 4; tryK++) {
          const candIdx = Math.floor(Math.random() * world.edges.length);
          const ce = world.edges[candIdx];
          if (!ce || ce.isNarrow || ce.halfW < 4.5) continue;
          const ct = 0.18 + Math.random() * 0.64;
          const cx = ce.ax + ce.dx * ct, cz = ce.az + ce.dz * ct;
          const cd = Math.hypot(cx - app.px, cz - app.pz);
          if (cd > 68 && cd < 195 && this.respawnOk(cx, cz)) {
            ac.edgeIdx = candIdx;
            ac.t = ct;
            ac.dir = Math.random() > 0.5 ? 1 : -1;
            ac.latCur = undefined; ac.yieldTimer = 0; ac.speedMul = 1; ac.yieldRolled = false;
            return true;
          }
        }
        return false;
      },

      // Only respawn recycled cars where the player is not looking (no pop-in ahead).
      respawnOk(cx, cz) {
        const dx = cx - app.px, dz = cz - app.pz;
        const d = Math.hypot(dx, dz) || 1;
        const facing = (dx * Math.sin(app.heading) + dz * Math.cos(app.heading)) / d;
        return facing < 0.35 || d > 150;
      },

      honk(lat) {
        const S = SoundStudio;
        if (!S.ready || S.muted || !S.sfxOn || this.hornCd > performance.now()) return;
        this.hornCd = performance.now() + 1400;
        const t = S.ctx.currentTime;
        const g = S.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
        g.gain.setValueAtTime(0.09, t + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        const lp = S.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
        let out = g;
        if (S.ctx.createStereoPanner) { const p = S.ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, -lat * 0.25)); g.connect(p); out = p; }
        out.connect(S.sfxGain);
        lp.connect(g);
        [392, 494].forEach((f) => {
          const o = S.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * (0.97 + Math.random() * 0.06);
          o.connect(lp); o.start(t); o.stop(t + 0.36);
        });
      }
    };

    // -------------------------------------------------------------------------
    // City traffic mix. `soft` agents (animals, cyclists, scooters) only get
    // bumped aside: they slow the player but never cost hearts.
    // -------------------------------------------------------------------------
    const CITY_TRAFFIC_MIX = {
      'seoul-gwanghwamun': ['scooter', 'minivan', 'tour_bus', 'cyclist'],
      'busan-haeundae': ['scooter', 'mini_truck', 'mini_truck', 'cyclist'],
      'training-ground': ['tractor', 'scooter'],
      'tokyo-minato': ['kei_truck', 'scooter', 'rickshaw', 'micro_car'],
      'paris-eiffel': ['vespa', 'micro_car', 'cyclist', 'micro_car'],
      'london-westminster': ['black_cab', 'black_cab', 'cyclist'],
      'nyc-manhattan': ['school_bus', 'food_truck', 'cyclist'],
      'rome-colosseum': ['vespa', 'vespa', 'micro_car', 'horse_cart'],
      'san-francisco-gg': ['cyclist', 'pickup', 'micro_car'],
      'singapore-marina': ['supercar', 'scooter', 'micro_car'],
      'dubai-downtown': ['supercar', 'supercar', 'camel'],
      'cairo-giza': ['camel', 'camel', 'tuk_tuk', 'horse_cart'],
      'rio-copacabana': ['beach_buggy', 'scooter', 'tuk_tuk'],
      'sydney-harbour': ['pickup', 'beach_buggy', 'kangaroo', 'cyclist'],
      'shanghai-bund': ['scooter', 'scooter', 'micro_car', 'tour_bus'],
      'cape-town': ['minibus_taxi', 'minibus_taxi', 'pickup', 'cyclist']
    };

    const CityTraffic = {
      SOFT: { scooter: 1, vespa: 1, cyclist: 1, cow: 1, camel: 1, kangaroo: 1, rickshaw: 1 },
      ANIMAL: { cow: 1, camel: 1, kangaroo: 1 },

      pickKind(city, i) {
        const own = typeof VehicleVault !== 'undefined' ? VehicleVault.pick(city, i) : null;
        if (own) return own;
        const mix = CITY_TRAFFIC_MIX[city.id];
        if (!mix || i % 8 === 0) return null;            // keep the regular bus cadence
        if (i % 5 === 1 || i % 5 === 3 || i % 7 === 2) return mix[(i * 7 + 3) % mix.length];
        return null;
      },

      _mat(hex, extra) {
        return new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.5, metalness: 0.08 }, extra || {}));
      },

      _wheel(r, w, mat) {
        // Tyre with a spoked rim on both faces so the rotation is visible.
        if (!this._rimMat) this._rimMat = new THREE.MeshStandardMaterial({ map: Tex.alloyRim, roughness: 0.3, metalness: 0.6 });
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), [mat, this._rimMat, this._rimMat]);
        return m;
      },

      _rider(hex) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.7, 8), this._mat(hex));
        body.position.y = 1.35;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), this._mat(0xfde68a));
        head.position.y = 1.86;
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), this._mat(0xf8fafc, { roughness: 0.2 }));
        helmet.position.y = 1.9;
        g.add(body, head, helmet);
        return g;
      },

      _quadruped(bodyHex, opts) {
        const o = opts || {};
        const g = new THREE.Group();
        const mat = this._mat(bodyHex, { roughness: 0.8 });
        const L = o.len || 2.2, H = o.h || 1.2;
        const body = new THREE.Mesh(new THREE.BoxGeometry(o.w || 0.9, o.bodyH || 0.8, L), mat);
        body.position.y = H + 0.35;
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.34, o.neckH || 0.5, 0.4), mat);
        neck.position.set(0, H + 0.6 + (o.neckH || 0.5) * 0.3, L * 0.5);
        neck.rotation.x = -0.5;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.7), mat);
        head.position.set(0, H + 0.9 + (o.neckH || 0.5) * 0.55, L * 0.5 + 0.38);
        g.add(body, neck, head);
        if (o.hump) {
          const hump = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat);
          hump.scale.set(1, 0.8, 1.2); hump.position.y = H + 0.85; g.add(hump);
        }
        if (o.spots) {
          for (let s = 0; s < 5; s++) {
            const sp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3 + (s % 2) * 0.2, 0.4), this._mat(o.spots, { roughness: 0.8 }));
            sp.position.set((s % 2 ? 0.46 : -0.46), H + 0.38, -L * 0.35 + s * 0.35);
            g.add(sp);
          }
        }
        const legs = [];
        [[-0.3, L * 0.38], [0.3, L * 0.38], [-0.3, -L * 0.38], [0.3, -L * 0.38]].forEach(([lx, lz], k) => {
          const pv = new THREE.Group(); pv.position.set(lx, H, lz);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, H, 0.2), mat);
          leg.position.y = -H * 0.5; pv.add(leg); g.add(pv);
          legs.push({ pivot: pv, phase: (k === 0 || k === 3) ? 0 : Math.PI });
        });
        return { g, legs };
      },

      // Returns { mesh, wheels, legs, hitR, hitH, soft, speed, label }
      build(kind, i) {
        if (typeof kind === 'string' && kind.indexOf('astra:') === 0) {
          const v = typeof VehicleVault !== 'undefined' ? VehicleVault.build(kind.slice(6)) : null;
          if (v) { v.mesh.add(PedFactory.shadow(Math.max(1.2, v.hitR * 1.5), Math.max(1.6, v.hitR * 2.6))); v.mesh.userData = { deformMeshes: [], wheels: v.wheels, crumpleCount: 0 }; }
          return v;
        }
        const g = new THREE.Group();
        const wheels = [];
        let legs = [];
        const tyre = this._mat(0x18181b, { roughness: 0.85 });
        const glass = this._mat(0x38bdf8, { roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.75 });
        const pal = [0xf43f5e, 0x22c55e, 0x3b82f6, 0xf59e0b, 0xa855f7, 0x14b8a6, 0xf8fafc];
        const col = pal[i % pal.length];
        let hitR = 1.6, hitH = 1.9, speed = 15, label = '';
        const addWheels = (pts, r, w) => pts.forEach(([x, z]) => { const wh = this._wheel(r, w, tyre); wh.position.set(x, r, z); g.add(wh); wheels.push(wh); });
        const box = (w, h, l, hex, y, z, extra) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), typeof hex === 'number' ? this._mat(hex, extra) : hex); m.position.set(0, y, z || 0); m.castShadow = true; g.add(m); return m; };

        switch (kind) {
          case 'scooter': case 'vespa': {
            const c = kind === 'vespa' ? [0x7dd3fc, 0xfda4af, 0xbef264][i % 3] : [0xef4444, 0xf97316, 0x22c55e][i % 3];
            box(0.5, 0.55, 1.5, c, 0.6, 0);
            box(0.42, 0.16, 0.7, 0x111827, 0.95, -0.25);
            if (kind === 'scooter') box(0.6, 0.5, 0.55, 0xf8fafc, 1.15, -0.75);     // delivery box
            addWheels([[0, 0.62], [0, -0.62]], 0.3, 0.14);
            const r = this._rider(kind === 'vespa' ? 0x1e293b : 0x0ea5e9); r.position.z = -0.15; r.position.y = -0.2; g.add(r);
            hitR = 0.85; hitH = 1.9; speed = 17; label = kind === 'scooter' ? '🛵' : '🛵';
            break;
          }
          case 'cyclist': {
            const frame = this._mat([0x22c55e, 0xe11d48, 0x0ea5e9][i % 3], { metalness: 0.5, roughness: 0.3 });
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), frame); bar.position.y = 0.75; g.add(bar);
            addWheels([[0, 0.55], [0, -0.55]], 0.36, 0.06);
            const r = this._rider([0xfacc15, 0x7c3aed, 0xf97316][i % 3]); r.position.y = -0.25; g.add(r);
            hitR = 0.75; hitH = 1.8; speed = 8.5; label = '🚲';
            break;
          }
          case 'rickshaw': {
            box(1.2, 0.9, 1.1, 0x991b1b, 1.0, -0.4);
            box(1.3, 0.1, 1.2, 0x111827, 1.75, -0.4);
            addWheels([[-0.7, -0.4], [0.7, -0.4]], 0.6, 0.08);
            const r = this._rider(0x1e293b); r.position.set(0, -0.25, 1.0); g.add(r);
            legs = [{ pivot: r, phase: 0, bob: true }];
            hitR = 1.0; hitH = 2.0; speed = 6.5; label = '🛺';
            break;
          }
          case 'tuk_tuk': {
            box(1.3, 1.0, 2.2, [0x16a34a, 0xfacc15, 0x2563eb][i % 3], 1.0, 0);
            box(1.35, 0.1, 2.3, 0x111827, 1.95, 0);
            box(1.0, 0.6, 0.06, glass, 1.4, 1.1);
            addWheels([[0, 0.95], [-0.62, -0.75], [0.62, -0.75]], 0.32, 0.2);
            hitR = 1.15; hitH = 2.1; speed = 12; label = '🛺';
            break;
          }
          case 'kei_truck': case 'mini_truck': case 'pickup': case 'food_truck': {
            const isFood = kind === 'food_truck';
            const c = kind === 'kei_truck' ? 0xf8fafc : (isFood ? 0xf472b6 : col);
            box(1.7, 0.55, kind === 'pickup' ? 4.4 : 3.6, c, 0.68, 0);
            box(1.6, 0.75, 1.3, c, 1.3, kind === 'pickup' ? 0.9 : 1.05);
            box(1.62, 0.5, 0.06, glass, 1.4, kind === 'pickup' ? 1.56 : 1.71);
            if (isFood) { box(1.72, 1.4, 2.2, 0xfef08a, 1.65, -0.6); box(0.06, 0.6, 1.4, 0x111827, 1.7, -0.6).position.x = 0.87; }
            else if (kind !== 'pickup') box(1.65, 0.5, 2.0, 0x94a3b8, 1.2, -0.75);
            addWheels([[-0.8, 1.1], [0.8, 1.1], [-0.8, -1.1], [0.8, -1.1]], 0.34, 0.22);
            hitR = 1.6; hitH = 2.2; speed = 14; label = isFood ? '🌮' : '🛻';
            break;
          }
          case 'minibus_taxi': {
            // Cape Town's white 16-seater minibus taxi with a roof rack.
            box(1.95, 1.55, 4.9, this._mat(0xf8fafc, { roughness: 0.35 }), 1.18, 0);
            box(1.97, 0.5, 3.6, glass, 1.55, -0.45);
            box(2.0, 0.16, 4.92, this._mat(0x0ea5e9), 0.62, 0);
            box(1.6, 0.12, 2.8, this._mat(0x334155, { metalness: 0.5 }), 2.05, -0.4);
            addWheels([[-0.9, 1.6], [0.9, 1.6], [-0.9, -1.6], [0.9, -1.6]], 0.36, 0.26);
            hitR = 1.75; hitH = 2.3; speed = 17;
            label = '🚐';
            break;
          }
          case 'minivan': case 'micro_car': case 'black_cab': case 'supercar': {
            const c = kind === 'black_cab' ? 0x111827 : (kind === 'supercar' ? [0xfacc15, 0xef4444, 0xf8fafc, 0x16a34a][i % 4] : col);
            const lowH = kind === 'supercar' ? 0.42 : 0.6;
            const len = kind === 'micro_car' ? 2.9 : (kind === 'supercar' ? 4.4 : 4.2);
            box(1.8, lowH, len, this._mat(c, { metalness: kind === 'supercar' ? 0.6 : 0.2, roughness: 0.25 }), 0.4 + lowH * 0.5, 0);
            const cabH = kind === 'minivan' ? 0.95 : (kind === 'black_cab' ? 0.85 : (kind === 'supercar' ? 0.38 : 0.6));
            const cabL = kind === 'minivan' ? 3.4 : (kind === 'micro_car' ? 1.8 : (kind === 'supercar' ? 1.6 : 2.2));
            box(1.62, cabH, cabL, kind === 'black_cab' ? c : glass, 0.4 + lowH + cabH * 0.5, kind === 'supercar' ? -0.3 : -0.1);
            if (kind === 'black_cab') box(0.5, 0.18, 0.25, this._mat(0xfacc15, { emissive: 0xfacc15, emissiveIntensity: 0.6 }), 0.5 + lowH + cabH, 0);
            if (kind === 'supercar') box(1.9, 0.08, 0.4, 0x111827, 1.15, -len * 0.45);
            const wz = len * 0.32;
            addWheels([[-0.85, wz], [0.85, wz], [-0.85, -wz], [0.85, -wz]], 0.34, 0.24);
            hitR = kind === 'micro_car' ? 1.25 : 1.65; hitH = 1.9; speed = kind === 'supercar' ? 22 : 15;
            label = kind === 'supercar' ? '🏎️' : '🚗';
            break;
          }
          case 'school_bus': case 'tour_bus': case 'post_bus': {
            const c = kind === 'school_bus' ? 0xfacc15 : (kind === 'post_bus' ? 0xfbbf24 : 0x7c3aed);
            box(2.4, 2.4, 7.4, c, 1.6, 0);
            box(2.45, 0.7, 6.2, glass, 2.1, 0.1);
            if (kind === 'school_bus') box(2.42, 0.12, 7.42, 0x111827, 1.1, 0);
            addWheels([[-1.1, 2.4], [1.1, 2.4], [-1.1, -2.4], [1.1, -2.4]], 0.48, 0.3);
            hitR = 2.35; hitH = 3.0; speed = 12; label = '🚌';
            break;
          }
          case 'beach_buggy': {
            box(1.7, 0.35, 3.2, [0xf97316, 0x06b6d4, 0x84cc16][i % 3], 0.75, 0);
            const cage = this._mat(0x111827, { metalness: 0.6 });
            [[-0.75, 0.4], [0.75, 0.4], [-0.75, -0.6], [0.75, -0.6]].forEach(([x, z]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), cage); p.position.set(x, 1.4, z); g.add(p); });
            box(1.6, 0.06, 1.2, cage, 1.9, -0.1);
            addWheels([[-0.95, 1.05], [0.95, 1.05], [-0.95, -1.05], [0.95, -1.05]], 0.45, 0.4);
            const r = this._rider(0xfbbf24); r.position.y = -0.45; g.add(r);
            hitR = 1.45; hitH = 2.0; speed = 18; label = '🏖️';
            break;
          }
          case 'tractor': {
            box(1.3, 1.0, 2.4, [0x16a34a, 0xdc2626][i % 2], 1.2, 0.2);
            box(1.1, 1.0, 1.0, glass, 2.1, -0.6);
            const big = this._wheel(0.85, 0.5, tyre); big.position.set(-0.9, 0.85, -0.7); g.add(big); wheels.push(big);
            const big2 = big.clone(); big2.position.x = 0.9; g.add(big2); wheels.push(big2);
            addWheels([[-0.75, 1.3], [0.75, 1.3]], 0.45, 0.3);
            hitR = 1.55; hitH = 2.6; speed = 8; label = '🚜';
            break;
          }
          case 'horse_cart': {
            const q = this._quadruped(0x78350f, { len: 1.8, h: 1.05 }); q.g.position.z = 1.6; g.add(q.g);
            legs = q.legs.map((l) => ({ pivot: l.pivot, phase: l.phase, parent: q.g }));
            box(1.5, 0.6, 2.0, 0x92400e, 1.0, -0.8);
            addWheels([[-0.85, -0.8], [0.85, -0.8]], 0.6, 0.1);
            hitR = 1.5; hitH = 2.2; speed = 7; label = '🐎';
            break;
          }
          case 'cow': case 'camel': case 'kangaroo': {
            let q;
            if (kind === 'cow') q = this._quadruped(0xf8fafc, { spots: 0x111827, len: 2.0, h: 0.85 });
            else if (kind === 'camel') q = this._quadruped(0xd4a373, { len: 2.1, h: 1.4, hump: true, neckH: 1.0 });
            else q = this._quadruped(0xc2410c, { len: 1.1, h: 0.7, w: 0.6, neckH: 0.7 });
            g.add(q.g); legs = q.legs.map((l) => ({ pivot: l.pivot, phase: kind === 'kangaroo' ? 0 : l.phase, hop: kind === 'kangaroo' }));
            hitR = kind === 'kangaroo' ? 0.8 : 1.2; hitH = 2.4; speed = kind === 'kangaroo' ? 9 : 4.2;
            label = kind === 'cow' ? '🐄' : (kind === 'camel' ? '🐪' : '🦘');
            break;
          }
          default:
            return null;
        }
        g.traverse((ch) => { if (ch.isMesh) ch.castShadow = true; });
        g.userData = { deformMeshes: [], wheels, crumpleCount: 0 };
        // Readability: contact shadow plus a dark outline around the biggest body panel.
        let big = null, bigV = 0;
        g.children.forEach((ch) => {
          if (!ch.isMesh || !ch.geometry || !ch.geometry.parameters || wheels.indexOf(ch) >= 0) return;
          const p = ch.geometry.parameters;
          const v = (p.width || 0) * (p.height || 0) * (p.depth || 0);
          if (v > bigV) { bigV = v; big = ch; }
        });
        if (big && bigV > 0.3) PedFactory.outline(big, 1.07);
        g.add(PedFactory.shadow(Math.max(1.2, hitR * 1.5), Math.max(1.6, hitR * 2.6)));
        return { mesh: g, wheels, legs, hitR, hitH, soft: !!this.SOFT[kind], speed, label, kind };
      },

      animate(ac, dt) {
        if (!ac.legs || !ac.legs.length) return;
        ac.gait = (ac.gait || 0) + dt * (ac.speed || 4) * 1.3;
        ac.legs.forEach((l) => {
          if (l.bob) { l.pivot.position.y = -0.25 + Math.abs(Math.sin(ac.gait * 1.4)) * 0.12; return; }
          if (l.hop) { l.pivot.rotation.x = Math.sin(ac.gait) * 0.9; return; }
          l.pivot.rotation.x = Math.sin(ac.gait + l.phase) * 0.55;
        });
        if (ac.legs[0] && ac.legs[0].hop) ac.mesh.position.y += Math.max(0, Math.sin(ac.gait)) * 1.1;
      }
    };

    // -------------------------------------------------------------------------
    // Pedestrians: shared geometry, varied outfits, a real walk/run cycle and a
    // contact shadow so they read clearly against the street.
    // Agents: { mesh, rig: hips, pelvis, torso, head, arms with forearms, legs with shins and feet, style }
    // -------------------------------------------------------------------------
    const PedFactory = {
      _g: null, _shadowMat: null, _outlineMat: null,
      SKIN: [0xffdfc4, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21],
      HAIR: [0x1f1300, 0x3b2314, 0x6b4423, 0xd6b370, 0x9ca3af, 0x111827, 0xb45309],
      TOP: [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0x8b5cf6, 0xec4899, 0xf8fafc, 0x14b8a6],
      PANTS: [0x1e3a8a, 0x334155, 0x111827, 0x78350f, 0x57534e, 0x0f766e, 0x7f1d1d],

      _geo() {
        if (this._g) return this._g;
        this._g = {
          torso: this._limb([[0, 0.12], [0.02, 0.158], [0.16, 0.162], [0.36, 0.198], [0.5, 0.205], [0.58, 0.16], [0.615, 0.07]], 12, true),
          pelvis: new THREE.SphereGeometry(0.165, 12, 8).scale(1, 0.72, 0.86),
          neck: new THREE.CylinderGeometry(0.055, 0.062, 0.12, 8),
          head: new THREE.SphereGeometry(0.15, 14, 12).scale(0.95, 1.08, 1),
          hair: new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.95, 1.08, 1),
          // limbs hang from their joint (the origin) and are rounded at both ends, so a bent knee or
          // elbow shows no gap
          upperArm: this._limb([[0.055, 0], [0.035, 0.045], [0, 0.06], [-0.13, 0.054], [-0.25, 0.046], [-0.29, 0.025], [-0.3, 0]], 8),
          foreArm: this._limb([[0.045, 0], [0.03, 0.035], [0, 0.047], [-0.1, 0.045], [-0.22, 0.034], [-0.235, 0]], 8),
          hand: new THREE.SphereGeometry(0.05, 8, 6).scale(0.75, 1.15, 0.95),
          thigh: this._limb([[0.075, 0], [0.05, 0.06], [0, 0.085], [-0.16, 0.079], [-0.36, 0.06], [-0.41, 0.04], [-0.425, 0]], 9),
          shin: this._limb([[0.055, 0], [0.035, 0.045], [0, 0.061], [-0.12, 0.063], [-0.3, 0.043], [-0.37, 0.047], [-0.385, 0]], 9),
          shoe: this._shoe(),
          phone: new THREE.BoxGeometry(0.075, 0.14, 0.012),
          bag: new THREE.BoxGeometry(0.26, 0.32, 0.12),
          cap: new THREE.CylinderGeometry(0.165, 0.172, 0.07, 12),
          brim: new THREE.BoxGeometry(0.2, 0.02, 0.14),
          shadow: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
        };
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const x = c.getContext('2d');
        const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        this._shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
        this._outlineMat = new THREE.MeshBasicMaterial({ color: 0x0b1020, side: THREE.BackSide });
        return this._g;
      },

      // The shapes and the shadow every person shares: a group of people that is taken away does not own them.
      shared() { return this._g ? [...Object.values(this._g), this._shadowMat, this._shadowMat.map, this._outlineMat] : []; },

      // A limb turned on a lathe from [height, radius] pairs.
      _limb(pts, seg, up) {
        const v = pts.map(([y, r]) => new THREE.Vector2(r, y));
        const g = new THREE.LatheGeometry(up ? v : v.reverse(), seg);
        if (up) g.scale(1, 1, 0.8);     // a chest is wider than it is deep
        return g;
      },
      // A shoe: a rounded toe and a flat sole. The ankle is the origin.
      _shoe() {
        const g = new THREE.SphereGeometry(1, 10, 8), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const z = p.getZ(i), y = p.getY(i);
          p.setXYZ(i, p.getX(i) * (z > 0 ? 0.062 : 0.052), Math.max(-0.075, y * (z > 0.2 ? 0.05 : 0.075) - 0.025), 0.055 + z * 0.135);
        }
        g.computeVertexNormals();
        return g;
      },

      _mat(hex, rough) {
        return new THREE.MeshStandardMaterial({ color: hex, roughness: rough == null ? 0.6 : rough, emissive: hex, emissiveIntensity: 0.1 });
      },

      // Soft contact shadow; w/l in metres.
      shadow(w, l) {
        this._geo();
        const m = new THREE.Mesh(this._g.shadow, this._shadowMat);
        m.scale.set(w, 1, l); m.position.y = 0.035; m.renderOrder = -1;
        return m;
      },

      // Dark back-face shell around a body mesh (shares its geometry, so crumple deformation carries over).
      outline(mesh, grow) {
        this._geo();
        const o = new THREE.Mesh(mesh.geometry, this._outlineMat);
        o.position.copy(mesh.position); o.rotation.copy(mesh.rotation);
        // Constant shell thickness (about 4 cm) on every axis instead of a uniform scale.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const bb = mesh.geometry.boundingBox, th = 0.045 * (grow ? grow / 1.06 : 1);
        const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
        o.scale.set(mesh.scale.x * (sx + th * 2) / Math.max(0.01, sx), mesh.scale.y * (sy + th * 2) / Math.max(0.01, sy), mesh.scale.z * (sz + th * 2) / Math.max(0.01, sz));
        o.castShadow = false; o.receiveShadow = false;
        if (mesh.parent) mesh.parent.add(o);
        return o;
      },

      build(i) {
        const g = this._geo();
        const grp = new THREE.Group();
        const skin = this._mat(this.SKIN[(i * 7 + 3) % this.SKIN.length], 0.55);
        const top = this._mat(this.TOP[(i * 3) % this.TOP.length], 0.5);
        const pants = this._mat(this.PANTS[(i * 5 + 1) % this.PANTS.length], 0.75);
        const hairM = this._mat(this.HAIR[(i * 11 + 2) % this.HAIR.length], 0.8);
        const shoeM = this._mat(i % 4 === 0 ? 0xf8fafc : 0x1f2937, 0.5);
        const hips = new THREE.Group(); hips.position.y = 0.8; grp.add(hips);
        const pelvis = new THREE.Mesh(g.pelvis, pants); pelvis.position.y = 0.03; hips.add(pelvis);
        const torso = new THREE.Group(); torso.position.y = 0.06; hips.add(torso);
        torso.add(new THREE.Mesh(g.torso, top));
        // everything on the head turns with it
        const head = new THREE.Group(); head.position.y = 0.6; torso.add(head);
        const neck = new THREE.Mesh(g.neck, skin); neck.position.y = 0.02; head.add(neck);
        const skull = new THREE.Mesh(g.head, skin); skull.position.set(0, 0.19, 0.012); head.add(skull);
        const hair = new THREE.Mesh(g.hair, hairM); hair.position.set(0, 0.205, 0.004); hair.rotation.x = -0.28; head.add(hair);
        if (i % 5 === 1) {
          const cap = new THREE.Mesh(g.cap, this._mat(this.TOP[(i + 4) % this.TOP.length], 0.5)); cap.position.y = 0.295;
          const brim = new THREE.Mesh(g.brim, cap.material); brim.position.set(0, 0.275, 0.17);
          head.add(cap, brim);
        }
        if (i % 3 === 2) {
          const bag = new THREE.Mesh(g.bag, this._mat([0x7c2d12, 0x1e293b, 0x4d7c0f][i % 3], 0.7));
          bag.position.set(0, 0.33, -0.21); torso.add(bag);
        }
        const mkArm = (sx) => {
          const a = new THREE.Group(); a.position.set(sx * 0.222, 0.5, 0);
          a.add(new THREE.Mesh(g.upperArm, top));
          const f = new THREE.Group(); f.position.y = -0.25; a.add(f);
          f.add(new THREE.Mesh(g.foreArm, i % 4 === 1 ? skin : top));
          const hand = new THREE.Mesh(g.hand, skin); hand.position.y = -0.26; f.add(hand);
          a.rotation.z = sx * 0.1;
          torso.add(a); return [a, f];
        };
        const mkLeg = (sx) => {
          const l = new THREE.Group(); l.position.set(sx * 0.088, 0, 0);
          l.add(new THREE.Mesh(g.thigh, pants));
          const k = new THREE.Group(); k.position.y = -this.L1; l.add(k);
          k.add(new THREE.Mesh(g.shin, pants));
          const f = new THREE.Group(); f.position.y = -this.L2; k.add(f);
          f.add(new THREE.Mesh(g.shoe, shoeM));
          hips.add(l); return [l, k, f];
        };
        const [armL, foreL] = mkArm(-1), [armR, foreR] = mkArm(1), [legL, shinL, footL] = mkLeg(-1), [legR, shinR, footR] = mkLeg(1);
        // Everyone walks a little differently; some look at a phone on the way.
        const h1 = ((i * 37) % 19) / 18, h2 = ((i * 53 + 7) % 23) / 22;
        const style = { arm: 0.75 + h1 * 0.55, step: 0.92 + h2 * 0.16, lean: (h2 - 0.4) * 0.07, sway: 0.7 + h1 * 0.7, out: 0.05 + h2 * 0.1, phone: i % 7 === 3 };
        if (style.phone) { const ph = new THREE.Mesh(g.phone, this._mat(0x111827, 0.3)); ph.position.set(0, -0.3, 0.04); ph.rotation.x = 0.5; foreR.add(ph); }
        grp.add(this.shadow(0.85, 0.85));
        const sc = 0.94 + ((i * 13) % 7) * 0.025;
        grp.scale.setScalar(sc);
        grp.traverse((o) => { if (o.isMesh && o.material !== this._shadowMat) o.castShadow = true; });
        return { mesh: grp, rig: { hips, pelvis, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, footL, footR, style }, phase: (i * 0.27) % 1 };
      },

      L1: 0.37, L2: 0.37,      // thigh and shin
      // Puts the ankle of one leg at (y, z) under the hips (z forward) with the sole pitched by `toe`
      // (+ toes down): the knee and ankle angles follow from the two bone lengths.
      _leg(leg, shin, foot, hipY, y, z, toe, w) {
        const dy = hipY - y, D = Math.min(this.L1 + this.L2 - 0.004, Math.hypot(dy, z)), a = this.L1, c = this.L2;
        const reach = Math.atan2(z, dy) + Math.acos(Math.max(-1, Math.min(1, (a * a + D * D - c * c) / (2 * a * D))));
        const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (a * a + c * c - D * D) / (2 * a * c))));
        leg.rotation.x += (-reach - leg.rotation.x) * w; shin.rotation.x += (bend - shin.rotation.x) * w;
        foot.rotation.x += (toe + reach - bend - foot.rotation.x) * w;
      },
      // Where the ankle is at phase u of a stride (0: the heel lands), relative to the hips. In stance the
      // foot stays on its spot of ground: it moves back under the body exactly as fast as the body goes
      // forward, the heel comes up first and the toes push off; then the leg swings through, knee bent.
      _foot(u, st, F, B, run, out) {
        const e = (x) => x * x * (3 - 2 * x);
        if (u < st) {
          const s = u / st, r = e(Math.max(0, (s - 0.55) / 0.45));
          out.z = F - (F + B) * s + 0.06 * r; out.y = 0.08 + (0.1 + run * 0.05) * r;
          out.toe = (s < 0.16 ? -(run ? 0.12 : 0.36) * (1 - s / 0.16) : 0) + 0.95 * r;
        } else {
          const s = (u - st) / (1 - st), k = e(s);
          out.z = -B + 0.06 + (F + B - 0.06) * k; out.y = 0.18 + run * 0.05 - (0.1 + run * 0.05) * k + Math.sin(Math.PI * s) * (0.05 + run * 0.17);
          out.toe = 0.95 + (-(run ? 0.12 : 0.36) - 0.95) * e(Math.min(1, s * 1.25));
        }
        return out;
      },

      // One frame of a person on foot. ag.v is the speed it really moves at (m/s; ag.speed when nothing eases
      // it): the stride length and the cadence come from it, so feet do not slide. Standing still it
      // breathes, shifts its weight and looks about; a ride passing close turns its head.
      animate(ag, dt) {
        const r = ag.rig;
        if (!r) return;
        const S = r.style, v = (ag.v === undefined ? ag.speed : ag.v) / (ag.mesh ? ag.mesh.scale.x : 1), run = Math.max(0, Math.min(1, (v - 1.9) / 1.0));
        const st = 0.62 - 0.24 * run, span = (0.4 + 0.22 * Math.min(1.6, v)) * S.step, F = span * 0.44, B = span * 0.56;
        ag.clock = (ag.clock || (ag.phase || 0) * 9) + dt;
        ag.phase = ((ag.phase || 0) + dt * v * st / span) % 1;
        const go = Math.max(0, Math.min(1, v / 0.55)), w = followK(18, dt), T = Math.PI * 2, u = ag.phase, t = ag.clock;
        const L = this._foot(u, st, F * go, B * go, run, this._fl || (this._fl = {})), R = this._foot((u + 0.5) % 1, st, F * go, B * go, run, this._fr || (this._fr = {}));
        const rest = (f, z) => { f.y = 0.08 + (f.y - 0.08) * go; f.toe *= go; f.z += z * (1 - go); };
        const shift = Math.sin(t * 0.55);                     // weight from one leg to the other
        rest(L, 0.03 + shift * 0.02); rest(R, -0.02 - shift * 0.02);
        // The hips ride over the standing leg: up at mid-stance, down when both feet are on the ground
        // (a runner floats up between steps instead), never higher than the standing leg reaches.
        let hipY = 0.812 + go * (run ? -0.03 - 0.045 * Math.cos(u * T * 2 - 0.6) * run : 0) - go * (1 - run) * 0.022 * Math.cos(u * T * 2 - 0.3) - 0.004 + Math.sin(t * 1.7) * 0.003;
        [[u, L], [(u + 0.5) % 1, R]].forEach(([q, f]) => { if (q < st * 0.8) hipY = Math.min(hipY, f.y + Math.sqrt(Math.max(0.2, 0.737 * 0.737 - f.z * f.z))); });
        ag.hipY = (ag.hipY === undefined ? hipY : ag.hipY + (hipY - ag.hipY) * followK(26, dt));
        const over = Math.cos((u - st * 0.5) * T), sway = -0.024 * S.sway * over * go * (1 - run * 0.6) + shift * 0.02 * (1 - go);
        r.hips.position.y = ag.hipY; r.hips.position.x = sway;
        const lw = followK(60, dt);
        this._leg(r.legL, r.shinL, r.footL, ag.hipY, L.y, L.z, L.toe, lw); this._leg(r.legR, r.shinR, r.footR, ag.hipY, R.y, R.z, R.toe, lw);
        r.legL.rotation.z = r.legR.rotation.z = -sway / 0.74;
        // the hips turn with the leading leg, the chest against them, the arms swing against the legs
        const c = Math.cos(u * T), late = Math.cos(u * T - 0.35);
        r.pelvis.rotation.y = -0.16 * c * go; r.pelvis.rotation.z = 0.07 * over * go;
        r.torso.rotation.y += (0.13 * late * go * (1 + run * 0.6) - r.torso.rotation.y) * w;
        r.torso.rotation.z += (-0.035 * over * go * S.sway - shift * 0.03 * (1 - go) - r.torso.rotation.z) * w;
        r.torso.rotation.x += (0.03 + S.lean + run * 0.2 + Math.sin(u * T * 2) * 0.015 * go - r.torso.rotation.x) * w;
        const amp = (0.42 + run * 0.35) * S.arm * go, el = 0.22 + run * 1.15;
        const arm = (a, f, k, side) => {
          const x = k * amp - 0.05 - run * 0.1;
          a.rotation.x += (x - a.rotation.x) * w; a.rotation.z += (side * (0.1 + S.out + run * 0.06) - a.rotation.z) * w;
          f.rotation.x += (-(el + Math.max(0, -k) * 0.32 * go + 0.06 * (1 - go)) - f.rotation.x) * w;
        };
        arm(r.armL, r.foreL, late, -1); arm(r.armR, r.foreR, -late, 1);
        let look = Math.sin(t * 0.43 + (ag.phase0 || 0)) * 0.28 + Math.sin(t * 0.171) * 0.22, nod = -(0.03 + run * 0.2) * 0.7;
        if (ag.fist > 0) {                                     // shaking a fist after a ride that nearly hit it
          ag.fist -= dt; r.armR.rotation.x += (-2.5 - r.armR.rotation.x) * w; r.foreR.rotation.x += (-0.9 + Math.sin(t * 17) * 0.5 - r.foreR.rotation.x) * w;
        } else if (S.phone && !run) { r.armR.rotation.x += (-0.62 - r.armR.rotation.x) * w; r.foreR.rotation.x += (-1.5 - r.foreR.rotation.x) * w; nod = 0.42; look *= 0.25; }
        if (ag.lookAt !== undefined && ag.lookAt !== null) { look = ag.lookAt; nod = 0; }
        const hk = followK(5, dt);
        r.head.rotation.y += (look - r.torso.rotation.y - r.head.rotation.y) * hk; r.head.rotation.x += (nod - r.head.rotation.x) * hk;
      },

      // Named poses for a dive (PedDodge): [hip height, thigh L, shin L, thigh R, shin R, upper arm, forearm, head]
      POSES: {
        crouch: [0.62, -0.95, 1.35, -0.45, 1.1, 0.7, -0.6, -0.2], leap: [0.8, 0.35, 0.25, -0.35, 0.9, -2.75, -0.25, -0.5],
        prone: [0.8, 0.12, 0.35, -0.25, 0.75, -2.35, -1.1, -0.45], push: [0.62, -1.1, 1.55, -0.5, 1.5, -1.25, -0.25, -0.5], stand: [0.79, 0, 0.05, 0, 0.05, 0, -0.25, 0]
      },
      pose(r, from, to, k) {
        const a = this.POSES[from], b = this.POSES[to], e = k * k * (3 - 2 * k), m = (i) => a[i] + (b[i] - a[i]) * e;
        r.hips.position.y = m(0); r.hips.position.x = 0;
        r.legL.rotation.set(m(1), 0, 0); r.legR.rotation.set(m(3), 0, 0);
        if (r.shinL) { r.shinL.rotation.x = m(2); r.shinR.rotation.x = m(4); r.footL.rotation.x = r.footR.rotation.x = 0.35 * (1 - (to === 'stand' ? e : 0)); }
        r.armL.rotation.x = m(5); r.armR.rotation.x = m(5) * 0.92;
        if (r.foreL) { r.foreL.rotation.x = m(6); r.foreR.rotation.x = m(6) * 1.15; }
        r.torso.rotation.set(0, 0, 0); r.head.rotation.set(m(7), 0, 0);
      }
    };

    // Walking along the sidewalks. A person used to be a point on the road graph: at every junction it
    // jumped to the next street's sidewalk (often across the road) and snapped round to face it. Now the
    // graph only gives a spot a step or two ahead; the person walks there on its own feet, turning
    // at a human rate, slowing in a turn, going round the corner it is on (or over to a near one), and now
    // and then it stops to look about. People far from the ride just move along the graph.
    const PedWalk = {
      LEAD: 1.5, TURN: 2.9,
      _at(ap, e) { const o = (e.halfW + 1.25) * ap.side; return [e.ax + e.dx * ap.t + e.nx * o, e.az + e.dz * ap.t + e.nz * o]; },
      // the next stretch of sidewalk from a junction: a corner close to where the person stands
      _next(ap, atNode, x, z) {
        const nd = world.nodes[atNode];
        const wide = nd ? nd.adj.filter((ei) => !world.edges[ei].isNarrow) : [], pool = wide.length ? wide : (nd ? nd.adj : []);
        const opts = [];
        pool.forEach((ei) => {
          if (ei === ap.edgeIdx && pool.length > 1) return;
          const e = world.edges[ei], out = e.a === atNode, a = Math.min(0.4, this._clear(e, atNode) / Math.max(1, e.len));
          [-1, 1].forEach((side) => {
            const t = out ? a : 1 - a, o = (e.halfW + 1.25) * side;
            opts.push({ ei, side, t, dir: out ? 1 : -1, d: Math.hypot(e.ax + e.dx * t + e.nx * o - x, e.az + e.dz * t + e.nz * o - z) });
          });
        });
        if (!opts.length || (pool.length === 1 && pool[0] === ap.edgeIdx)) { ap.dir *= -1; return; }
        opts.sort((p, q) => p.d - q.d);
        const o = opts.length > 1 && opts[1].d < 26 && Math.random() < 0.3 ? opts[1] : opts[0];
        ap.edgeIdx = o.ei; ap.side = o.side; ap.t = o.t; ap.dir = o.dir;
      },
      // how far from the junction the corner of the sidewalk is
      _clear(e, atNode) {
        let w = 0;
        world.nodes[atNode].adj.forEach((ei) => { if (world.edges[ei] !== e) w = Math.max(w, world.edges[ei].halfW); });
        return w ? w + 1.25 : 0;
      },
      step(ap, dt, near) {
        let e = world.edges[ap.edgeIdx];
        if (!e) return false;
        if (ap.x === undefined) { [ap.x, ap.z] = this._at(ap, e); ap.yaw = Math.atan2(e.dx * ap.dir, e.dz * ap.dir); ap.v = ap.speed; ap.yawV = 0; ap.restIn = 5 + Math.random() * 16; ap.rest = 0; }
        // a dive ends where the person landed; it walks back from there
        if (ap.dodgeX || ap.dodgeZ) { ap.x += ap.dodgeX; ap.z += ap.dodgeZ; ap.dodgeX = ap.dodgeZ = 0; ap.v = 0; ap.yaw = ap.mesh.rotation.y; ap.rest = 1.5; ap.fist = 1.4; }
        const runner = ap.speed > 2.4;
        if (ap.rest > 0) ap.rest -= dt;
        else if (near && !runner && (ap.restIn -= dt) <= 0) { ap.rest = 1.4 + Math.random() * 3; ap.restIn = 9 + Math.random() * 20; }
        let [cx, cz] = this._at(ap, e), d = Math.hypot(cx - ap.x, cz - ap.z);
        // the spot ahead moves on as long as it is within a stride or two
        const adv = near ? (d < this.LEAD ? ap.speed * 1.7 * dt : 0) : ap.speed * dt;
        if (adv > 0) {
          ap.t += adv * ap.dir / Math.max(8, e.len);
          const node = ap.dir > 0 ? e.b : e.a, a = Math.min(0.4, this._clear(e, node) / Math.max(1, e.len));
          if (ap.dir > 0 ? ap.t > 1 - a : ap.t < a) { this._next(ap, node, ap.x, ap.z); e = world.edges[ap.edgeIdx]; }
          [cx, cz] = this._at(ap, e); d = Math.hypot(cx - ap.x, cz - ap.z);
        }
        if (!near || d > 45) { ap.x = cx; ap.z = cz; ap.yaw = Math.atan2(e.dx * ap.dir, e.dz * ap.dir); ap.v = ap.speed; ap.yawV = 0; return true; }
        let dy = Math.atan2(cx - ap.x, cz - ap.z) - ap.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const want = ap.rest > 0 || d < 0.25 ? 0 : ap.speed * (1 - 0.65 * Math.min(1, Math.abs(dy) / 1.4));
        ap.v += (want - ap.v) * followK(want > ap.v ? 3.2 : 5, dt);
        const rate = ap.rest > 0 ? 0 : Math.max(-this.TURN, Math.min(this.TURN, dy * 3.6));
        ap.yawV += (rate - ap.yawV) * followK(9, dt); ap.yaw += ap.yawV * dt;
        ap.x += Math.sin(ap.yaw) * ap.v * dt; ap.z += Math.cos(ap.yaw) * ap.v * dt;
        // a ride close by turns heads
        const rx = app.px - ap.x, rz = app.pz - ap.z, rd = Math.hypot(rx, rz);
        ap.lookAt = null;
        if (rd < 17 && Math.abs(app.speed || 0) > 6) { const a = Math.atan2(rx, rz) - ap.yaw, q = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(q) < 2.2) ap.lookAt = Math.max(-1.15, Math.min(1.15, q)); }
        return true;
      }
    };

    // -------------------------------------------------------------------------
    // Street things that give way (lamps, traffic lights, benches, bins, bollards, hydrants): they
    // stand on the sidewalk, and a ride that drives into one knocks it over. It falls away from the hit with a clang and sparks, the ride loses a
    // little speed and feels a light knock, and that pole is down for the rest of the run. Every
    // run starts with them all standing (RUN_RELEASES). Built with each city (clear), drawn as
    // instances (InstanceMirror), never merged into the static scenery. A bush gives way too: it is
    // flattened. Trees, shelters and railings do not: they are solid (SolidScenery below).
    // -------------------------------------------------------------------------
    const StreetProps = {
      list: [], grid: new Map(), CELL: 24,
      KNOCK: { r: 0.3, minSpeed: 3, slow: 0.93, fall: 0.6, slide: 0.8 },
      // What each kind does when it is hit (anything not given is as for a pole).
      KINDS: { stall: { slow: 0.95, slide: 2.4 }, bench: { slow: 0.95, slide: 1.6 }, bin: { slow: 0.97, slide: 3 }, bollard: { slow: 0.96, slide: 1.4 }, hydrant: { slow: 0.95, slide: 1.2 }, bush: { slow: 0.97 } },
      shaking: [],
      felled: [],
      FELL: { sec: 1.0, flat: Math.PI / 2 - 0.09 },
      _key(x, z) { return Math.floor(x / this.CELL) + ',' + Math.floor(z / this.CELL); },
      clear() { this.list = []; this.grid = new Map(); this.shaking = []; this.felled = []; },
      // A pole standing at (x, z); its mesh's own origin is its foot.
      // kind is one of KINDS (none: a pole); r is its own half width.
      add(mesh, x, z, kind, r) {
        mesh.userData.streetProp = true;
        return this._put({ mesh, x, z, yaw: mesh.rotation.y, kind, r: r || this.KNOCK.r, down: false, t: 0, fx: 0, fz: 0 });
      },
      // A bush of the instanced greenery: `flora` is its entry there (FloraLOD), pressed flat when hit.
      addBush(flora, r) { return this._put({ flora, x: flora.wx, z: flora.wz, kind: 'bush', r, down: false, t: 0 }); },
      _put(p) {
        this.list.push(p);
        const k = this._key(p.x, p.z);
        (this.grid.get(k) || this.grid.set(k, []).get(k)).push(p);
        return p;
      },
      reset() {
        this.list.forEach((p) => {
          if (!p.down) return;
          p.down = false; p.t = 0;
          if (p.flora) { FloraLOD.pose(p.flora); return; }
          p.mesh.position.set(p.x, 0, p.z); p.mesh.quaternion.setFromAxisAngle(this._up || (this._up = new THREE.Vector3(0, 1, 0)), p.yaw);
        });
        this.shaking.forEach((s) => FloraLOD.pose(s.flora));
        this.shaking = [];
        this.felled.forEach((f) => { f.rec.down = false; FloraLOD.pose(f.rec.flora); });
        this.felled = [];
      },
      // A tree whose trunk the ride broke (PhysicsArena._snapTree): it goes over at the foot, away from the
      // ride, slowly at first and then fast, lands with a thud and a last bounce, and lies there. Its trunk
      // is no longer in the way (rec.down). It stands again next run, with everything else here.
      fell(rec, vx, vz) {
        const l = Math.hypot(vx, vz) || 1;
        rec.down = true;
        this.shaking = this.shaking.filter((s) => s.flora !== rec.flora);
        this.felled.push({ rec, t: 0, fx: vx / l, fz: vz / l, landed: false });
        FXPool.spawnBurst(rec.cx, Math.min(3.4, rec.h * 0.8), rec.cz, rec.leaf, 12);
        if (typeof SfxBank !== 'undefined') SfxBank.play(SfxBank.pick('tree_snap', 3), { gain: 0.75, rateVar: 0.06, at: { x: rec.cx, z: rec.cz } });
      },
      _fellTick(dt) {
        const F = this.FELL;
        this.felled.forEach((f) => {
          if (f.t >= F.sec + 0.6) return;
          f.t += dt;
          const k = Math.min(1, f.t / F.sec), rest = f.t >= F.sec + 0.6;
          const ang = F.flat * k * k * k + (k >= 1 && !rest ? 0.06 * Math.exp(-(f.t - F.sec) * 8) * Math.sin((f.t - F.sec) * 26) : 0);
          FloraLOD.pose(f.rec.flora, 1, 0, { ang, fx: f.fx, fz: f.fz });
          if (k >= 1 && !f.landed) {
            f.landed = true;
            const x = f.rec.cx + f.fx * f.rec.h * 0.6, z = f.rec.cz + f.fz * f.rec.h * 0.6;
            Impact.hit({ x, y: 0.3, z, vn: 7, m1: 0.5, a: 'wood', b: 'stone' });
            FXPool.spawnBurst(x, 0.5, z, f.rec.leaf, 10);
          }
        });
      },
      // A tree the ride ran into (its solid prop) trembles and drops leaves.
      shake(rec, speed) {
        if (speed < 4 || this.shaking.some((s) => s.flora === rec.flora && s.t < 0.25)) return;
        this.shaking = this.shaking.filter((s) => s.flora !== rec.flora);
        const amp = Math.min(0.09, 0.02 + speed * 0.0022);
        this.shaking.push({ flora: rec.flora, t: 0, amp });
        FXPool.spawnBurst(rec.cx, Math.min(3.4, rec.h * 0.8), rec.cz, rec.leaf, Math.round(6 + Math.min(16, speed * 0.4)));
        if (typeof SfxBank !== 'undefined') SfxBank.play(SfxBank.pick('crunch', 5), { gain: Math.min(0.6, 0.2 + speed * 0.012), rate: 0.7, lowpass: 2600, rateVar: 0.1 });
      },
      _shakeTick(dt) {
        if (!this.shaking.length) return;
        this.shaking = this.shaking.filter((s) => {
          s.t += dt;
          if (s.t >= 0.8) { FloraLOD.pose(s.flora); return false; }
          FloraLOD.pose(s.flora, 1, s.amp * Math.exp(-s.t * 5) * Math.sin(s.t * 34));
          return true;
        });
      },
      _pose(p) {
        if (p.flora) { FloraLOD.pose(p.flora, 1 - 0.68 * Math.min(1, p.t / 0.12)); return; }
        const K = this.KNOCK, k = Math.min(1, p.t / K.fall), e = k * k;            // it topples faster as it goes
        // falls flat, then bounces once on the ground
        const ang = (Math.PI / 2 - 0.06) * e + (k >= 1 ? 0.05 * Math.exp(-(p.t - K.fall) * 9) * Math.sin((p.t - K.fall) * 30) : 0);
        const up = this._up || (this._up = new THREE.Vector3(0, 1, 0)), ax = this._ax || (this._ax = new THREE.Vector3());
        const qy = this._qy || (this._qy = new THREE.Quaternion()), qf = this._qf || (this._qf = new THREE.Quaternion());
        ax.set(p.fz, 0, -p.fx);                    // up x fall direction: tipping about it leans the top that way
        qy.setFromAxisAngle(up, p.yaw); qf.setFromAxisAngle(ax, ang);
        p.mesh.quaternion.multiplyQuaternions(qf, qy);
        const sl = ((this.KINDS[p.kind] || K).slide || K.slide) * Math.min(1, p.t / K.fall);
        p.mesh.position.set(p.x + p.fx * sl, 0, p.z + p.fz * sl);
      },
      update(dt, fromX = app.px, fromZ = app.pz, approachSpeed = app.speed) {
        this._shakeTick(dt);
        this._fellTick(dt);
        if (!this.list.length) return;
        this.list.forEach((p) => { if (p.down && p.t < this.KNOCK.fall + 0.5) { p.t += dt; this._pose(p); } });
        if (PhysicsArena.halted() || app.mode !== 'driving') return;
        const spd = Math.abs(approachSpeed || 0);
        if (spd < this.KNOCK.minSpeed) return;
        const ride = ((MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.25) * 0.8, R = ride + this.maxR;
        // At dash speed the ride can cross an entire pole between two frames.
        // Sweep its resolved travel segment, including cells on either side of it.
        const dx = app.px - fromX, dz = app.pz - fromZ, dd = dx * dx + dz * dz;
        const gx0 = Math.floor((Math.min(fromX, app.px) - R) / this.CELL), gx1 = Math.floor((Math.max(fromX, app.px) + R) / this.CELL);
        const gz0 = Math.floor((Math.min(fromZ, app.pz) - R) / this.CELL), gz1 = Math.floor((Math.max(fromZ, app.pz) + R) / this.CELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          const cell = this.grid.get(gx + ',' + gz);
          if (!cell) continue;
          for (const p of cell) {
            if (p.down) continue;
            const t = dd > 0 ? Math.max(0, Math.min(1, ((p.x - fromX) * dx + (p.z - fromZ) * dz) / dd)) : 0;
            const x = fromX + dx * t, z = fromZ + dz * t;
            if (Math.hypot(p.x - x, p.z - z) < ride + p.r) this.knock(p, dx, dz, x, z);
          }
        }
      },
      maxR: 1,   // the widest thing on the list
      knock(p, dx, dz, x, z) {
        const K = this.KNOCK, slow = (this.KINDS[p.kind] || K).slow;
        // Fall in the travel direction, not the nose direction when reversing.
        const len = Math.hypot(dx, dz), sign = PhysicsArena.travelSign();
        let fx = len ? dx / len : Math.sin(app.heading) * sign, fz = len ? dz / len : Math.cos(app.heading) * sign;
        const ox = p.x - x, oz = p.z - z, ol = Math.hypot(ox, oz) || 1;
        fx = fx * 0.7 + ox / ol * 0.3; fz = fz * 0.7 + oz / ol * 0.3;
        const fl = Math.hypot(fx, fz) || 1;
        p.down = true; p.t = 0; p.fx = fx / fl; p.fz = fz / fl;
        app.speed *= slow; PhysicsArena.vx *= slow; PhysicsArena.vz *= slow;
        if (p.kind === 'bush') { FXPool.spawnBurst(p.x, 0.7, p.z, 0x4ade80, 10); return; }   // soft: leaves fly, nothing clangs
        FeelFX.feedback('light');
        if (p.goods) {   // a stall: everything on it goes flying
          p.goods.forEach((h, i) => FXPool.spawnBurst(p.x + (i - 1) * 0.5, 1.2, p.z, h, 11));
          SfxBank.play('break_0', { gain: 0.5, rateVar: 0.12 });
        }
        FXPool.spawnBurst(p.x, p.kind ? 0.6 : 1.2, p.z, p.kind === 'hydrant' ? 0x7dd3fc : 0xfde68a, p.kind === 'hydrant' ? 26 : 14);
        SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.35, false);
      }
    };

    // Solid street scenery: what a ride cannot push aside. A mesh marked `userData.solidProp` (a bus
    // shelter, a planter, a gantry post, a bridge tower or railing) and the trunk of every street tree
    // stop the ride where they are drawn: their size is measured from their geometry at a car's height.
    const SolidScenery = {
      LOW: 0.3, HIGH: 1.6,
      // The part of a geometry between LOW and HIGH above the ground (y0 and scale put it in the world):
      // its box in the model's own frame { cx, cz, lw, ld }, and top, or null when nothing is there.
      footprint(geo, y0 = 0, sy = 1) {
        const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count;
        const lo = (this.LOW - y0) / sy, hi = (this.HIGH - y0) / sy;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
        const put = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
        for (let i = 0; i < n; i += 3) {
          const v = [0, 1, 2].map((k) => { const a = ix ? ix.getX(i + k) : i + k; return [p.getX(a), p.getY(a), p.getZ(a)]; });
          for (let k = 0; k < 3; k++) {
            const a = v[k], b = v[(k + 1) % 3];
            top = Math.max(top, a[1]);
            if (a[1] >= lo && a[1] <= hi) put(a[0], a[2]);
            // where an edge crosses the band's floor or ceiling (a tall box has no corner inside it)
            for (const y of [lo, hi]) if ((a[1] < y) !== (b[1] < y)) { const t = (y - a[1]) / (b[1] - a[1]); put(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t); }
          }
        }
        return x1 < x0 ? null : { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, lw: (x1 - x0) / 2, ld: (z1 - z0) / 2, top: y0 + top * sy };
      },
      // Registers every marked mesh under root (called once the scenery stands).
      scan(root) {
        root.children.forEach((top) => {
          if (top.isInstancedMesh) return;
          let any = false;
          top.traverse((m) => { any = any || !!(m.isMesh && m.userData.solidProp); });
          if (!any) return;
          top.updateMatrixWorld(true);
          top.traverse((m) => {
            if (!m.isMesh || !m.userData.solidProp) return;
            const e = m.matrixWorld.elements, f = this.footprint(m.geometry, e[13], e[5]);
            if (!f) return;
            const s = Math.hypot(e[0], e[2]), t = Math.hypot(e[8], e[10]);
            PhysicsArena.registerSolidProp({ cx: e[12] + e[0] * f.cx + e[8] * f.cz, cz: e[14] + e[2] * f.cx + e[10] * f.cz,
              lw: f.lw * s, ld: f.ld * t, yaw: Math.atan2(e[8], e[10]), h: f.top });
          });
        });
      },
      _kinds: new Map(),
      // A plant of the instanced greenery: a bush gives way as a whole, a tree is solid at its trunk.
      addPlant(name, model, flora, scale, yaw, leaf) {
        const bush = /^bush/.test(name), geo = (!bush && model.parts.trunk) || model.geo;
        let f = this._kinds.get(geo);
        if (f === undefined) this._kinds.set(geo, f = this.footprint(geo));
        if (!f) return;
        const r = (f.lw + f.ld) / 2 * scale;
        if (bush) { StreetProps.addBush(flora, r * 0.8); return; }
        this._trunk(f, flora.wx, flora.wz, scale, scale, yaw, f.top * scale, flora, leaf);
      },
      // Both kit and procedural trees use the same measured solid trunk.
      _trunk(f, x, z, sx, sz, yaw, h, flora, leaf) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        PhysicsArena.registerSolidProp({ cx: x + f.cx * sx * c + f.cz * sz * s, cz: z + f.cz * sz * c - f.cx * sx * s,
          r: (f.lw * sx + f.ld * sz) / 2, h, flora, leaf });
      },
      addProceduralTrunks(geo, y, scale, coords) {
        // Geometry is per build, so measure once without adding it to the persistent kit cache.
        const f = this.footprint(geo, y, scale[1]);
        if (!f) return;
        coords.forEach(pt => this._trunk(f, pt.x, pt.z, scale[0], scale[2], 0, f.top));
      }
    };

    // People on the sidewalk are never run over: one the ride is about to reach leaps aside, lands
    // on the ground, and gets back up. Purely a sight; it costs the ride nothing.
    const PedDodge = {
      T: { see: 9, lane: 2.4, minSpeed: 5, leap: 0.36, lie: 0.62, rise: 0.72, dist: 2.8 },
      // returns the extra offset (x, z) and lean for this frame; starts a dodge when the ride comes
      start(ap, x, z) {
        if (ap.dodge || PhysicsArena.halted() || app.mode !== 'driving') return;
        const T = this.T, spd = Math.abs(app.speed || 0);
        if (spd < T.minSpeed) return;
        const sign = PhysicsArena.travelSign();
        const hx = Math.sin(app.heading) * sign, hz = Math.cos(app.heading) * sign, rx = x - app.px, rz = z - app.pz;
        const ahead = rx * hx + rz * hz, side = rx * hz - rz * hx;
        if (ahead < -1 || ahead > T.see + spd * 0.12 || Math.abs(side) > T.lane) return;
        const s = side >= 0 ? 1 : -1;                 // away from the ride's line
        ap.dodge = { t: 0, ox: hz * s, oz: -hx * s };
      },
      // Moves and poses a dodging person; true while it is dodging (it stops walking meanwhile).
      pose(ap) {
        const D = ap.dodge, T = this.T;
        if (!D) return false;
        const t = D.t, end = T.leap + T.lie + T.rise;
        // back on its feet: it walks back to the sidewalk from where it landed (PedWalk)
        if (t >= end) { ap.dodge = null; ap.mesh.rotation.x = ap.mesh.rotation.z = 0; ap.dodgeX = (ap.dodgeX || 0) + D.ox * T.dist; ap.dodgeZ = (ap.dodgeZ || 0) + D.oz * T.dist; return false; }
        // A quick crouch into the leap, arms out ahead, chest first to the ground with a short slide and a
        // bounce, then up again over hands and knees.
        const k = Math.min(1, t / T.leap), e = (x) => x * x * (3 - 2 * x), LIE = 1.42;
        const off = T.dist * (k < 1 ? 0.86 * k * (1.25 - 0.25 * k) : 0.86 + 0.14 * (1 - Math.exp(-(t - T.leap) * 6)));
        const up = Math.max(0, (t - T.leap - T.lie) / T.rise), down = t - T.leap;
        const lift = k < 1 ? Math.sin(k * Math.PI) * 0.6 + 0.12 * k : 0.12 * (1 - e(Math.min(1, up * 1.6))) + Math.abs(Math.sin(down * 14)) * 0.09 * Math.exp(-down * 9);
        const lean = k < 1 ? LIE * e(k) : (up > 0 ? LIE * (1 - e(Math.min(1, up * 1.25))) : LIE + 0.05 * Math.sin(down * 14) * Math.exp(-down * 7));
        ap.mesh.position.x += D.ox * off; ap.mesh.position.z += D.oz * off; ap.mesh.position.y += lift;
        // face the way it dives (away from the road), tipping forward
        const yaw = Math.atan2(D.ox, D.oz);
        if (D.yaw === undefined) D.yaw = ap.mesh.rotation.y;
        const turn = Math.atan2(Math.sin(yaw - D.yaw), Math.cos(yaw - D.yaw));
        ap.mesh.rotation.set(0, D.yaw + turn * e(Math.min(1, k * 1.6)), 0); ap.mesh.rotateX(lean);
        if (ap.rig) {
          if (k < 0.35) PedFactory.pose(ap.rig, 'stand', 'crouch', k / 0.35);
          else if (k < 1) PedFactory.pose(ap.rig, 'crouch', 'leap', (k - 0.35) / 0.65);
          else if (up <= 0) PedFactory.pose(ap.rig, 'leap', 'prone', Math.min(1, down / 0.16));
          else if (up < 0.5) PedFactory.pose(ap.rig, 'prone', 'push', up / 0.5);
          else PedFactory.pose(ap.rig, 'push', 'stand', (up - 0.5) / 0.5);
        }
        return true;
      },
      reset() { (world.aiPeds || []).forEach((ap) => { ap.dodge = null; ap.dodgeX = ap.dodgeZ = 0; ap.fist = ap.rest = 0; if (ap.mesh) ap.mesh.rotation.x = ap.mesh.rotation.z = 0; }); }
    };

    // -------------------------------------------------------------------------
    // Pace director (dynamic difficulty): keeps chases close to the wire.
    // Compares damage progress with clock progress. A player far ahead deals up to
    // 30% less damage, so the fight lasts; a player far behind in the last 18 s
    // deals up to 30% more, so a comeback stays possible. Never shown to the player.
    // -------------------------------------------------------------------------
    const PaceDirector = {
      damageMult(b) {
        if (!b || !b.maxHp || app.phase !== 'chase' || !(app.stageMaxSec > 0)) return 1;
        const timeProg = 1 - Math.max(0, app.timeLeft) / app.stageMaxSec;
        const hpProg = 1 - Math.max(0, b.hp) / b.maxHp;
        const lead = hpProg - timeProg;
        if (lead > 0.15) return Math.max(0.7, 1 - (lead - 0.15) * 1.2);
        if (lead < -0.25 && app.timeLeft < 18) return Math.min(1.3, 1 + (-lead - 0.25) * 1.5);
        return 1;
      }
    };
