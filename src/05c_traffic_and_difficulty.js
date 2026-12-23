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
      // players found it too easy, wins came with 15-25 s to spare. Raised again on 2026-12-24 (the monster's
      // health by 4%), after the supply crate and the flocks had made chases easier.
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
          bossHpMult: 1.04 + 0.26 * ease,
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

      // Someone riding: hands forward, knees bent, a helmet. n picks who; pedals: the legs go round.
      _rider(hex, n = 0, pedals) {
        const p = PedFactory.build(n * 5 + 3, { top: hex, helmet: 0xf8fafc }), r = p.rig, g = new THREE.Group();
        r.hips.position.y = 1.12; r.torso.rotation.x = pedals ? 0.5 : 0.12; r.head.rotation.x = pedals ? -0.38 : -0.06;
        [r.armL, r.armR].forEach((a, i) => { a.rotation.set(pedals ? -1.25 : -0.95, 0, i ? 0.1 : -0.1); }); r.foreL.rotation.x = r.foreR.rotation.x = pedals ? -0.25 : -0.55;
        [[r.legL, r.shinL, r.footL], [r.legR, r.shinR, r.footR]].forEach(([l, k, f]) => { l.rotation.x = -1.3; k.rotation.x = 1.35; f.rotation.x = 0; });
        p.mesh.scale.setScalar(1); g.add(p.mesh); g.userData.rig = r;
        return g;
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
            const r = this._rider(kind === 'vespa' ? 0x1e293b : 0x0ea5e9, i); r.position.z = -0.2; r.position.y = -0.08; g.add(r);
            hitR = 0.85; hitH = 1.9; speed = 17; label = kind === 'scooter' ? '🛵' : '🛵';
            break;
          }
          case 'cyclist': {
            const frame = this._mat([0x22c55e, 0xe11d48, 0x0ea5e9][i % 3], { metalness: 0.5, roughness: 0.3 });
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), frame); bar.position.y = 0.75; g.add(bar);
            addWheels([[0, 0.55], [0, -0.55]], 0.36, 0.06);
            const r = this._rider([0xfacc15, 0x7c3aed, 0xf97316][i % 3], i, true); r.position.set(0, 0.02, -0.18); g.add(r); legs = [{ pivot: r, pedals: r.userData.rig }];
            hitR = 0.75; hitH = 1.8; speed = 8.5; label = '🚲';
            break;
          }
          case 'rickshaw': {
            box(1.2, 0.9, 1.1, 0x991b1b, 1.0, -0.4);
            box(1.3, 0.1, 1.2, 0x111827, 1.75, -0.4);
            addWheels([[-0.7, -0.4], [0.7, -0.4]], 0.6, 0.08);
            const p = PedFactory.build(i * 3 + 1, { top: 0x1e3a8a, man: true }); p.mesh.position.set(0, 0, 1.05); g.add(p.mesh);   // the runner between the shafts
            legs = [{ pivot: p.mesh, runner: { rig: p.rig, speed: 6, size: 1 } }];
            [-0.42, 0.42].forEach((x) => { const sh = box(0.06, 0.06, 1.7, 0x3b2413, 0.92, 0.75); sh.position.x = x; });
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
            const r = this._rider(0xfbbf24, i); r.position.set(0, -0.3, -0.25); g.add(r);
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
            const q = Creatures.build('horse', i); q.g.position.z = 1.75; g.add(q.g); legs = q.legs;
            [-0.42, 0.42].forEach((x) => { const sh = box(0.07, 0.07, 2.3, 0x5b3417, 0.98, 1.1); sh.position.x = x; });   // the shafts
            box(1.5, 0.6, 2.0, 0x92400e, 1.0, -0.8);
            addWheels([[-0.85, -0.8], [0.85, -0.8]], 0.6, 0.1);
            hitR = 1.5; hitH = 2.2; speed = 7; label = '🐎';
            break;
          }
          case 'cow': case 'camel': case 'kangaroo': {
            const q = Creatures.build(kind, i);
            g.add(q.g); legs = q.legs;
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
          if (l.creature) { Creatures.animate(l.creature, ac.speed || 4, dt); return; }
          if (l.runner) { People.animate(l.runner, dt); l.runner.rig.armL.rotation.x = l.runner.rig.armR.rotation.x = 0.35; l.runner.rig.foreL.rotation.x = l.runner.rig.foreR.rotation.x = -0.5; return; }   // hands back on the shafts
          if (l.pedals) {
            const a = ac.gait * 0.75;
            [[l.pedals.legL, l.pedals.shinL, 0], [l.pedals.legR, l.pedals.shinR, Math.PI]].forEach(([t, k, o]) => { t.rotation.x = -1.12 + 0.34 * Math.sin(a + o); k.rotation.x = 1.25 - 0.42 * Math.sin(a + o + 0.7); });
            l.pedals.hips.rotation.z = Math.sin(a) * 0.05; return;
          }
          l.pivot.rotation.x = Math.sin(ac.gait + l.phase) * 0.55;
        });
      }
    };

    // -------------------------------------------------------------------------
    // Pedestrians: shared geometry, varied outfits, a real walk/run cycle and a
    // contact shadow so they read clearly against the street.
    // Agents: { mesh, rig: { hips, legL, legR, armL, armR, torso, head }, gait }
    // -------------------------------------------------------------------------
    const PedFactory = {
      _g: null, _shadowMat: null, _outlineMat: null,
      SKIN: [0xf0be98, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21],
      HAIR: [0x1f1300, 0x3b2314, 0x6b4423, 0xd6b370, 0x9ca3af, 0x111827, 0xb45309],
      TOP: [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0x8b5cf6, 0xec4899, 0xf8fafc, 0x14b8a6],
      PANTS: [0x1e3a8a, 0x334155, 0x111827, 0x78350f, 0x57534e, 0x0f766e, 0x7f1d1d],

      _geo() {
        if (this._g) return this._g;
        this._g = Object.assign(People.shapes(), {
          shadow: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
        });
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const x = c.getContext && c.getContext('2d');
        if (x) {
          const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
          gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        }
        this._shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
        this._outlineMat = new THREE.MeshBasicMaterial({ color: 0x0b1020, side: THREE.BackSide });
        return this._g;
      },

      _mat(hex, rough) {
        const c = new THREE.Color(hex); c.setRGB(Math.pow(c.r, 1.7), Math.pow(c.g, 1.7), Math.pow(c.b, 1.7));   // full colours, not pastels
        return new THREE.MeshStandardMaterial({ color: c, roughness: rough == null ? 0.6 : rough, emissive: c, emissiveIntensity: 0.16 });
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

      // Person number i: man or woman, or a child; clothes, hair and what they carry follow from the number.
      // o: { top, helmet, man, adult }
      build(i, o = {}) {
        const g = this._geo(), L = People.LEG, grp = new THREE.Group(), pick = (A, k) => A[((k % A.length) + A.length) % A.length];
        const man = o.man || i % 2 === 0, child = !o.helmet && !o.man && !o.adult && i % 9 === 4, skirt = !man && !o.helmet && i % 3 === 1, shorts = !skirt && i % 4 === 3;
        const skin = this._mat(pick(this.SKIN, i * 7 + 3), 0.55), top = this._mat(o.top || pick(this.TOP, i * 3), 0.7), pants = this._mat(skirt ? pick(this.TOP, i * 3 + 5) : pick(this.PANTS, i * 5 + 1), 0.8);
        const hairM = this._mat(pick(this.HAIR, child ? i % 4 : i * 11 + 2), 0.85), shoeM = this._mat(pick([0xf8fafc, 0x1f2937, 0xdc2626, 0x7c4a21], i), 0.6), soleM = this._mat(0xf1f5f9, 0.8), bare = i % 3 !== 0;
        const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
        const joint = (parent, x, y, z) => { const q = new THREE.Group(); q.position.set(x, y, z); parent.add(q); return q; };
        const hips = joint(grp, 0, People.HIP, 0), torso = joint(hips, 0, 0.03, 0), neckY = man ? 0.6 : 0.575, head = joint(torso, 0, neckY, 0.005);
        const fine = [add(hips, g.pelvis, pants)]; if (skirt) add(hips, g.skirt, pants);
        add(torso, man ? g.torsoM : g.torsoF, top);
        add(head, g.head, skin);
        if (!this._faceMat) this._faceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
        fine.push(add(head, g.face, this._faceMat));
        if (o.helmet) add(head, g.cap, this._mat(o.helmet, 0.25), 0, -0.012, 0).scale.set(1.06, 1.14, 1.06);
        else {
          const hat = i % 7 === 2 || i % 7 === 5, short = man ? g.hairShort : pick([g.hairBob, g.hairTail, g.hairBun], i >> 1);
          add(head, hat ? (man ? g.hatShort : g.hatLong) : short, hairM);
          if (i % 7 === 2) add(head, g.cap, this._mat(pick(this.TOP, i + 4), 0.7), 0, 0.012, 0);
          else if (i % 7 === 5) add(head, g.sunhat, this._mat(0xf3e3c3, 0.9), 0, 0.012, 0);
        }
        if (!o.helmet && i % 3 === 2) add(torso, g.pack, this._mat(pick([0x7c2d12, 0x1e293b, 0x4d7c0f, 0xb45309], i), 0.8));
        const rig = { hips, torso, head };
        [['L', 1], ['R', -1]].forEach(([n, s]) => {                       // left is +x: the person looks along +z
          const w = man ? 0.178 : 0.146, arm = joint(torso, s * w, neckY - 0.155, 0), fore = joint(arm, 0, -0.245, 0);
          add(arm, g.upperArm, top); add(fore, g.foreArm, skin); if (!bare) { add(fore, g.cuff, top); }
          const leg = joint(hips, s * 0.078, -0.035, 0), shin = joint(leg, 0, -L.up, 0), foot = joint(shin, 0, -L.lo, 0);
          add(leg, g.thigh, skirt ? skin : pants); add(shin, g.shin, skirt || shorts ? skin : pants); add(foot, g.shoe, shoeM); fine.push(add(foot, g.sole, soleM));
          rig['arm' + n] = arm; rig['fore' + n] = fore; rig['leg' + n] = leg; rig['shin' + n] = shin; rig['foot' + n] = foot;
        });
        if (!man && !child && !o.helmet && i % 5 === 3) add(rig.foreL, g.tote, this._mat(pick(this.TOP, i + 2), 0.8), 0, 0, 0);
        if (!o.helmet && !child && i % 4 === 1) { rig.phone = add(rig.foreR, g.phone, this._faceMat); rig.phone.visible = false; }
        if (!o.helmet) grp.add(this.shadow(0.85, 0.85));
        const size = child ? 0.66 : (man ? 1.0 : 0.95) + ((i * 13) % 7 - 3) * 0.013;
        if (child) head.scale.setScalar(1.28);
        grp.scale.setScalar(size);
        grp.traverse((m) => { if (m.isMesh && m.material !== this._shadowMat) m.castShadow = !fine.includes(m) && m !== rig.phone; });
        const ped = { mesh: grp, rig, phase: ((i * 0.27) % 1), size, fine, has: { phone: !!rig.phone } };
        People._stand(rig, i, null);
        return ped;
      },

      animate(ag, dt, look) { if (ag.rig) People.animate(ag, dt, look); },

      // A face, a sole and the hips under a shirt are a pixel or less from 45 m on: they are drawn only near.
      detail(ap, d) { const v = d < 45; if (ap.fine && ap.fine[0].visible !== v) ap.fine.forEach((m) => { m.visible = v; }); },

      // Now and then a person stops: to look at the phone, to talk, to wave. When the ride goes by close and
      // fast, the ones standing cheer. Returns true while this one stands.
      resting(ap, dt, near) {
        if (ap.speed > 2.4) return (ap.still = false);
        ap.rest = (ap.rest === undefined ? -(3 + ((ap.phase || 0) * 97) % 17) : ap.rest) + dt;   // below zero: seconds until the next stop
        if (ap.rest >= 0 && !ap.still) { ap.still = true; ap.stay = 3 + Math.random() * 5; ap.act = ap.rig && ap.rig.phone ? 'phone' : ['talk', 'wave', null][(Math.random() * 3) | 0]; }
        if (ap.still && near && Math.abs(app.speed || 0) > 14 && ap.act !== 'cheer') { ap.act = 'cheer'; ap.stay = Math.max(ap.stay, ap.rest + 2.2); }
        if (ap.still && ap.rest > ap.stay) { ap.still = false; ap.act = null; ap.rest = -(9 + Math.random() * 16); }
        return ap.still;
      },

      // Where a walker is drawn: it rounds a corner and turns over a few steps instead of jumping to the next
      // street and facing it at once. Far off (a new street, a first frame) it goes straight there.
      glide(ag, x, z, yaw, dt, rate = 5) {
        if (ag.gx === undefined || Math.hypot(x - ag.gx, z - ag.gz) > 14) { ag.gx = x; ag.gz = z; ag.yaw = yaw; }
        const k = followK(rate, dt), dx = (x - ag.gx) * k, dz = (z - ag.gz) * k, far = Math.hypot(x - ag.gx, z - ag.gz) > 1.6;
        ag.gx += dx; ag.gz += dz;
        const to = far && dt > 0 ? Math.atan2(dx, dz) : yaw, e = Math.atan2(Math.sin(to - ag.yaw), Math.cos(to - ag.yaw));
        ag.yaw += e * followK(6, dt);
        return ag;
      },

      // Flat out in a dive: arms thrown ahead, legs trailing. k from 0 to 1.
      sprawl(r, k) {
        r.armL.rotation.set(-2.7 * k, 0, 0.25 * k); r.armR.rotation.set(-2.5 * k, 0, -0.3 * k); r.foreL.rotation.x = -0.35; r.foreR.rotation.x = -0.6;
        r.legL.rotation.x = 0.35 * k; r.legR.rotation.x = -0.35 * k; r.shinL.rotation.x = 0.5 * k; r.shinR.rotation.x = 0.95 * k; r.torso.rotation.set(-0.15 * k, 0, 0); r.head.rotation.x = -0.45 * k;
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
      _key(x, z) { return Math.floor(x / this.CELL) + ',' + Math.floor(z / this.CELL); },
      clear() { this.list = []; this.grid = new Map(); this.shaking = []; },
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
      },
      // A tree the ride ran into (its solid prop) trembles and drops leaves.
      shake(rec, speed) {
        if (speed < 4 || this.shaking.some((s) => s.flora === rec.flora && s.t < 0.25)) return;
        this.shaking = this.shaking.filter((s) => s.flora !== rec.flora);
        const amp = Math.min(0.09, 0.02 + speed * 0.0022);
        this.shaking.push({ flora: rec.flora, t: 0, amp });
        FXPool.spawnBurst(rec.cx, Math.min(3.4, rec.h * 0.8), rec.cz, rec.leaf, Math.round(6 + Math.min(16, speed * 0.4)));
        if (typeof SfxBank !== 'undefined') { SfxBank.play(SfxBank.pick('wood', 2), { gain: Math.min(0.7, 0.2 + speed * 0.014), rate: 0.72, rateVar: 0.1 }); SfxBank.play('life_flutter', { gain: 0.2, rate: 1.3, delay: 0.05 }); }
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
          SfxBank.play(SfxBank.pick('wood', 2), { gain: 0.8, rateVar: 0.12 });
          if (p.glass) SfxBank.play(SfxBank.pick('glass_real', 2), { gain: 0.6, delay: 0.03 });
          else SfxBank.play('break_0', { gain: 0.3, delay: 0.05, rateVar: 0.12 });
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
        const c = Math.cos(yaw), s = Math.sin(yaw);
        PhysicsArena.registerSolidProp({ cx: flora.wx + (f.cx * c + f.cz * s) * scale, cz: flora.wz + (f.cz * c - f.cx * s) * scale,
          r, h: f.top * scale, flora, leaf });
      }
    };

    // People on the sidewalk are never run over: one the ride is about to reach leaps aside, lands
    // on the ground, and gets back up. Purely a sight; it costs the ride nothing.
    const PedDodge = {
      T: { see: 9, lane: 2.4, minSpeed: 5, leap: 0.32, lie: 0.75, rise: 0.4, dist: 2.8 },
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
        // back on its feet: it walks back to the sidewalk from where it landed (settle)
        if (t >= end) { ap.dodge = null; ap.mesh.rotation.x = ap.mesh.rotation.z = 0; ap.dodgeX = (ap.dodgeX || 0) + D.ox * T.dist; ap.dodgeZ = (ap.dodgeZ || 0) + D.oz * T.dist; return false; }
        const k = Math.min(1, t / T.leap);
        const off = T.dist * (1 - (1 - k) * (1 - k));
        const lift = t < T.leap ? Math.sin(k * Math.PI) * 0.7 : 0;
        const lean = t < T.leap ? k * 1.35 : (t < T.leap + T.lie ? 1.35 : 1.35 * (1 - (t - T.leap - T.lie) / T.rise));
        ap.mesh.position.x += D.ox * off; ap.mesh.position.z += D.oz * off; ap.mesh.position.y += lift;
        // tip over sideways, away from the road
        const yaw = Math.atan2(D.ox, D.oz);
        ap.mesh.rotation.set(0, yaw, 0); ap.mesh.rotateX(lean);
        if (ap.rig) PedFactory.sprawl(ap.rig, Math.min(1, lean));
        return true;
      },
      settle(ap, dt) {
        if (!ap.dodgeX && !ap.dodgeZ) return;
        const k = followK(1.1, dt);
        ap.dodgeX -= ap.dodgeX * k; ap.dodgeZ -= ap.dodgeZ * k;
        if (Math.abs(ap.dodgeX) + Math.abs(ap.dodgeZ) < 0.02) ap.dodgeX = ap.dodgeZ = 0;
      },
      reset() { (world.aiPeds || []).forEach((ap) => { ap.dodge = null; ap.dodgeX = ap.dodgeZ = 0; if (ap.mesh) ap.mesh.rotation.x = ap.mesh.rotation.z = 0; }); }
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
