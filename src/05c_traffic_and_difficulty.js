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

    const StageDifficulty = {
      // Values were tuned with tools/qa/sim.py (scripted bot runs per stage).
      forStep(step) {
        const s = Math.max(0, step | 0);
        const k = Math.min(1, s / 12);
        const ease = k * k * (3 - 2 * k);
        return {
          step: s,
          k: ease,
          trafficUrban: Math.round(14 + 18 * ease),
          trafficRural: Math.round(8 + 12 * ease),
          trafficSpeedMult: 0.90 + 0.16 * ease,
          yieldChance: 0.94 - 0.28 * ease,
          pedCount: Math.round(18 + 18 * ease),
          itemBoxes: Math.round(62 - 20 * ease),
          bossHpMult: 0.72 + 0.34 * ease,
          bossMoveCd: 11.5 - 5.0 * ease,
          weaponCdMult: 1.55 - 0.45 * ease,
          bossDodgeMult: 0.80 + 0.20 * ease,
          bossSpeedMult: 0.86 + 0.10 * ease
        };
      },
      current() {
        return this.forStep((typeof app !== 'undefined' && app.currentStageStep) || 0);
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
        ac.latCur += (Math.max(0.6, Math.min(e.halfW * 0.93, target)) - ac.latCur) * Math.min(1, dt * rate);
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
      'seoul-yeouido': ['scooter', 'scooter', 'minivan', 'cyclist'],
      'seoul-gwanghwamun': ['scooter', 'minivan', 'tour_bus', 'cyclist'],
      'busan-haeundae': ['scooter', 'mini_truck', 'mini_truck', 'cyclist'],
      'tongyeong-coastal': ['mini_truck', 'tractor', 'scooter'],
      'tokyo-minato': ['kei_truck', 'scooter', 'rickshaw', 'micro_car'],
      'paris-eiffel': ['vespa', 'micro_car', 'cyclist', 'micro_car'],
      'london-westminster': ['black_cab', 'black_cab', 'cyclist'],
      'nyc-manhattan': ['school_bus', 'food_truck', 'cyclist'],
      'rome-colosseum': ['vespa', 'vespa', 'micro_car', 'horse_cart'],
      'san-francisco-gg': ['cyclist', 'pickup', 'micro_car'],
      'tuscany-countryside': ['tractor', 'vespa', 'cow', 'horse_cart'],
      'alps-furka-pass': ['cow', 'cow', 'tractor', 'post_bus'],
      'singapore-marina': ['supercar', 'scooter', 'micro_car'],
      'dubai-downtown': ['supercar', 'supercar', 'camel'],
      'cairo-giza': ['camel', 'camel', 'tuk_tuk', 'horse_cart'],
      'rio-copacabana': ['beach_buggy', 'scooter', 'tuk_tuk'],
      'sydney-harbour': ['pickup', 'beach_buggy', 'kangaroo', 'cyclist']
    };

    const CityTraffic = {
      SOFT: { scooter: 1, vespa: 1, cyclist: 1, cow: 1, camel: 1, kangaroo: 1, rickshaw: 1 },
      ANIMAL: { cow: 1, camel: 1, kangaroo: 1 },

      pickKind(city, i) {
        const mix = CITY_TRAFFIC_MIX[city.id];
        if (!mix || i % 8 === 0) return null;            // keep the regular bus cadence
        if (i % 5 === 1 || i % 5 === 3 || i % 7 === 2) return mix[(i * 7 + 3) % mix.length];
        return null;
      },

      _mat(hex, extra) {
        return new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.5, metalness: 0.08 }, extra || {}));
      },

      _wheel(r, w, mat) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2), mat);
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
