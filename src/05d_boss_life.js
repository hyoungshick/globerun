    // =========================================================================
    // 8D. BOSS LIFE: procedural animation, personality moves and breakdown
    //     - Suspension: pitch on accel/brake, lean in turns, bounce, squash on hits
    //     - Wheels steer and bob independently; legs walk with a real stance/swing
    //       gait (feet plant, lift, footfall dust + thumps), body bobs per step
    //     - Glowing eyes that blink, track the player and turn red when angry
    //     - One signature move per city monster (pounce, zigzag, shell, swipe,
    //       blink, gust), telegraphed so players can read and counter it
    //     - Breakdown: a wheel flies off / a leg breaks at 50% HP (limp, list),
    //       engine stalls at 25% HP (an opening to strike)
    // =========================================================================

    const BOSS_PERSONA = {
      seoul_cyber:      { move: 'blink',     ko: '잔상 급가속',     en: 'Afterimage Surge', traitKo: '변신 후 플라즈마 연사, 잔상을 남기며 급가속', traitEn: 'Transforms, fires plasma, surges ahead' },
      joseon_hwacha:    { move: 'barrage',   ko: '신기전 일제사격',   en: 'Singijeon Volley', traitKo: '불화살 일제사격, 바닥의 빨간 원을 피해요', traitEn: 'Fire-arrow volley: steer out of the red circles' },
      busan_shark:      { move: 'dive',      ko: '땅속 잠수',         en: 'Street Dive',      traitKo: '잠수 중엔 공격 불가, 솟구친 뒤엔 어질어질', traitEn: 'Untouchable while under the road; dazed after it breaches' },
      tongyeong_turtle: { move: 'shell',     ko: '철갑 등껍질',       en: 'Iron Shell',       traitKo: '등껍질을 닫으면 앞은 단단해요, 뒤와 옆을 노려요', traitEn: 'Shell up: front armored, rear and flanks weak' },
      tokyo_mecha:      { move: 'blink',     ko: '네온 급가속',     en: 'Neon Surge',       traitKo: '잔상을 남기며 급가속, 변신 후 빨라짐', traitEn: 'Surges leaving afterimages, faster when transformed' },
      paris_clockwork:  { move: 'web',       ko: '태엽 거미줄',       en: 'Clockwork Web',    traitKo: '거미줄을 뿌려요, 걸리면 느려져요', traitEn: 'Sprays web patches that slow you down' },
      london_siege:     { move: 'barrage',   ko: '대포 포격',         en: 'Cannon Barrage',   traitKo: '큰 포탄이 떨어져요, 다리 위에서 옆으로 밀면 추락', traitEn: 'Big shells rain down; ram it off a bridge' },
      nyc_bull:         { move: 'charge',    ko: '투우 돌진',         en: 'Matador Charge',   traitKo: '빨간 선으로 돌진해요, 피하면 기절', traitEn: 'Charges along a red line; dodge it to stun it' },
      rome_scythe:      { move: 'sideswipe', ko: '회전칼날 베기',     en: 'Scythe Swipe',     traitKo: '바퀴 칼날로 옆을 베어냄, 옆자리 위험', traitEn: 'Wheel scythes slash its flanks' },
      sf_crawler:       { move: 'throw',     ko: '자동차 던지기',     en: 'Car Toss',         traitKo: '집게로 차를 던져요, 떨어지는 원을 피해요', traitEn: 'Hurls cars: avoid the landing circles' },
      tuscany_windmill: { move: 'gust',      ko: '풍차 돌풍',         en: 'Windmill Gust',    traitKo: '뒤따르면 돌풍으로 옆으로 밀어냄', traitEn: 'Blows chasers sideways with a gust' },
      alps_yeti:        { move: 'gust',      ko: '눈보라',            en: 'Blizzard Blast',   traitKo: '눈보라로 밀어내고 빙결 지뢰 투하', traitEn: 'Blizzard pushback and cryo mines' },
      sg_merlion:       { move: 'gust',      ko: '물대포',            en: 'Water Cannon',     traitKo: '물대포로 뒤따르는 차량을 밀어냄', traitEn: 'Water cannon blasts pursuers aside' },
      dubai_falcon:     { move: 'dive',      ko: '매의 급강하',       en: 'Falcon Dive',      traitKo: '하늘로 솟았다가 급강하, 내려온 직후엔 어질어질', traitEn: 'Soars up and dives; dazed right after' },
      cairo_scarab:     { move: 'shell',     ko: '스카라브 껍질',     en: 'Scarab Carapace',  traitKo: '딱지 방어 중엔 정면이 단단함', traitEn: 'Carapace armors the front' },
      rio_dragon:       { move: 'barrage',   ko: '카니발 폭죽',       en: 'Carnival Fireworks', traitKo: '폭죽 원이 많아요, 사이로 빠져나가요', traitEn: 'Many firework circles: weave between them' },
      shanghai_dragon:  { move: 'tailwall',  ko: '용꼬리 벽',         en: 'Dragon Tail Wall', traitKo: '뒤로 꼬리 벽을 세워요, 점프로 넘어요', traitEn: 'Raises tail walls behind it: jump them' },
      cape_rhino:       { move: 'charge',    ko: '코뿔소 돌진',       en: 'Rhino Charge',     traitKo: '거대한 몸으로 돌진해요, 피하면 기절', traitEn: 'A huge charge; dodge it to stun it' },
      sydney_roo:       { move: 'pounce',    ko: '캥거루 점프',       en: 'Roo Hop',          traitKo: '작고 날쌔요, 공중에선 무적이니 착지를 노려요', traitEn: 'Small and quick; untouchable mid-air, hit it as it lands' }
    };

    function getBossPersona(spec) {
      return BOSS_PERSONA[(spec && spec.cityTheme) || ''] || BOSS_PERSONA.seoul_cyber;
    }

    const BossLife = {
      _v: new THREE.Vector3(),

      attach(b) {
        const ud = b.mesh.userData;
        const ch = ud.chassis;
        const persona = getBossPersona(b.spec);
        const L = {
          persona, t: 0, px: b.x, pz: b.z, prevYaw: b.yaw, fwd: 0, prevFwd: 0, acc: 0, yawRate: 0,
          pitch: 0, pitchV: 0, roll: 0, rollV: 0, bounce: 0, bounceV: 0, squash: 0, squashV: 0,
          recoilX: 0, recoilZ: 0, gait: 0, lastStance: [], blinkT: 2 + Math.random() * 3, eyeClose: 0,
          anger: 0, moveCd: 5.5, move: null, moveT: 0, tele: 0, lift: 0, liftV: 0,
          brokeSide: 0, broken: false, stallCd: 6, stallT: 0, sparkClock: 0, shieldT: 0,
          vlat: 0, latAcc: 0, road: 0, bumpIn: 0.6, lean: 0, leanV: 0, surge: 0, surgeV: 0, bend: 0, bendV: 0, jolt: 0, joltV: 0
        };
        b.life = L;
        // A sculpted body flexes, ripples when hit and shows torn metal (the Titan has its own shader).
        if (ch && ch.userData.sculptMeshes && !(b.spec && b.spec.isFinal)) L.skin = BodySkin.fit(ch, ch.userData.sculptMeshes);
        // Front wheels get a steering pivot; every wheel gets its own suspension travel.
        L.wheelRigs = [];
        (ud.wheels || []).forEach((w, i) => {
          const pivot = new THREE.Group();
          pivot.position.copy(w.position);
          ch.add(pivot);
          ch.remove(w);
          w.position.set(0, 0, 0);
          pivot.add(w);
          L.wheelRigs.push({ pivot, wheel: w, restY: pivot.position.y, front: pivot.position.z > 0.3, side: Math.sign(pivot.position.x) || 1, ph: i * 1.7 });
        });
        // Measure the body in chassis space to place eyes on the front face.
        const save = { p: b.mesh.position.clone(), r: b.mesh.rotation.clone() };
        b.mesh.position.set(0, 0, 0); b.mesh.rotation.set(0, 0, 0); b.mesh.updateMatrixWorld(true);
        const box = new THREE.Box3();
        ch.children.forEach((c) => { if (c.isMesh || c.isGroup) box.expandByObject(c); });
        b.mesh.position.copy(save.p); b.mesh.rotation.copy(save.r); b.mesh.updateMatrixWorld(true);
        const s = ch.scale.x || 1;
        // Footprint of the visible body (the sculpt when there is one), for the contact outline.
        if (ch.userData.sculptMeshes) {
          const fb = new THREE.Box3(); const invB = new THREE.Matrix4();
          b.mesh.position.set(0, 0, 0); b.mesh.rotation.set(0, 0, 0); b.mesh.updateMatrixWorld(true);
          ch.userData.sculptMeshes.forEach((m) => fb.expandByObject(m));
          b.mesh.position.copy(save.p); b.mesh.rotation.copy(save.r); b.mesh.updateMatrixWorld(true);
          // world units at the base scale (the body animation squashes around it)
          const k = (1.92 * ((b.spec && b.spec.scaleMult) || 1)) / s;
          L.foot = { hw: Math.max(Math.abs(fb.min.x), fb.max.x) * k, hl: Math.max(Math.abs(fb.min.z), fb.max.z) * k };
        }
        const front = (ud.zFront || box.max.z) / s;
        const topY = (box.max.y || 3) / s;
        const eyeY = Math.max(0.9, Math.min(topY * 0.72, 2.6));
        const eyeX = Math.min(0.62, (box.max.x / s) * 0.42);
        L.eyes = [];
        const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(ud.accentHex || 0xfde047).multiplyScalar(2.2), toneMapped: false, fog: false });
        eyeMat.__fxPromoted = true;
        L.eyeMat = eyeMat;
        L.eyeBase = new THREE.Color(ud.accentHex || 0xfde047).lerp(new THREE.Color(0xfff7c2), 0.4);
        [-1, 1].forEach((sd) => {
          const eg = new THREE.Group();
          eg.position.set(sd * eyeX, eyeY, front + 0.04);
          const white = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), eyeMat);
          white.scale.set(1, 0.8, 0.45);
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0x0b0b12, fog: false }));
          pupil.position.z = 0.11;
          const brow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: 0x111827 }));
          brow.position.set(0, 0.26, 0.06);
          brow.rotation.z = sd * 0.35;
          eg.add(white, pupil, brow);
          if (ud.sculpted) eg.visible = false;   // sculpted bodies have their own painted eyes
          ch.add(eg);
          L.eyes.push({ g: eg, pupil, brow, sd });
        });
        // Translucent shield bubble for the `shell` persona.
        if (persona.move === 'shell') {
          const bm = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
          L.shield = new THREE.Mesh(new THREE.SphereGeometry(6.2, 24, 16), bm);
          L.shield.position.y = 2.6; L.shield.scale.set(1, 0.7, 1.35);
          L.shield.userData.noShadow = true;
          b.mesh.add(L.shield);
        }
        L.moveCd = 4.0 + Math.random() * 2;
      },

      label(b) {
        const p = b.life ? b.life.persona : getBossPersona(b.spec);
        return app.lang === 'en' ? p.en : p.ko;
      },

      trait(spec) {
        const p = getBossPersona(spec);
        return app.lang === 'en' ? p.traitEn : p.traitKo;
      },

      // Damage multiplier for a hit arriving from direction (ux,uz) = boss -> player.
      damageMult(b, ux, uz) {
        const L = b.life;
        if (!L) return 1;
        let m = 1;
        const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
        const frontness = ux * fx + uz * fz;
        if (L.move === 'shell' && L.moveT > 0) {
          if (frontness > 0.35) { m = 0.35; FXPool.addFloatingText(app.lang === 'en' ? '🛡️ ARMORED!' : '🛡️ 정면 방어!', '#7dd3fc'); }
          else { m = 1.6; FXPool.addFloatingText(app.lang === 'en' ? '💥 WEAK SPOT!' : '💥 약점 공격!', '#fde047'); }
        }
        if (L.stallT > 0) { m *= 1.35; }
        return m;
      },

      // Contact radius toward a point: an ellipse fitted to the body, so a ram lands where the
      // body is seen (wide monsters are hit from the side sooner, long ones from behind later).
      contactR(b, px, pz) {
        const F = b.life && b.life.foot;
        if (!F) return b.hitR;
        const a = F.hw * 0.92 + 0.3, c = F.hl * 0.92 + 0.3;
        const dx = px - b.x, dz = pz - b.z, n = Math.hypot(dx, dz) || 1;
        const lx = (dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) / n, lz = (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / n;
        return (a * c) / Math.sqrt(c * c * lx * lx + a * a * lz * lz);
      },
      isUnder(b) { return !!(b.life && b.life.sigUntouchable && b.life.dive && b.life.dive.mode !== 'fly'); },
      isAirborne(b) {
        if (typeof FinalDuel !== 'undefined' && FinalDuel.b === b && FinalDuel.outOfReach()) return true;
        return !!(b.life && (b.life.lift > 1.8 || b.life.sigUntouchable));
      },

      onHit(b, ux, uz, dmg) {
        const L = b.life;
        if (!L) return;
        const k = Math.min(1.6, 0.5 + dmg / 40);
        // Recoil away from the player in chassis space.
        const lx = ux * Math.cos(b.yaw) - uz * Math.sin(b.yaw);
        const lz = ux * Math.sin(b.yaw) + uz * Math.cos(b.yaw);
        L.rollV += -lx * 2.3 * k;
        L.pitchV += lz * 1.9 * k;
        // Metal gives a little and rings; it does not flatten like a ball. The weight shows in the jolt: the
        // struck end is knocked round, the upper body is thrown the other way and swings back.
        L.squashV += (L.skin ? 2.6 : 6.5) * k;
        L.bounceV += 2.4 * k;
        L.joltV += (lx * 1.1 - lz * lx * 1.6) * k;
        L.leanV += lx * 1.5 * k; L.surgeV += lz * 1.3 * k; L.bendV -= lx * 0.9 * k;
        L.anger = 1;
        L.hurtT = 0.6;   // the face winces
      },

      speedMult(b, dt) {
        const L = b.life;
        if (!L) return 1;
        let m = 1;
        if (L.broken) m *= 0.92;
        if (L.stallT > 0) m *= 0.2;
        if (L.tele > 0) m *= (L.move === 'pounce' ? 0.55 : 0.85);
        else if (L.moveT > 0) {
          if (L.move === 'pounce') m *= 1.55;
          else if (L.move === 'zigzag') m *= 1.12;
          else if (L.move === 'shell') m *= 0.82;
          else if (L.move === 'blink') m *= 1.0 + 0.5 * Math.min(1, L.moveT / 1.2);  // surge that fades
        }
        return m;
      },

      _say(text, color) { FXPool.addFloatingText(text, color || '#fca5a5'); },

      _startMove(b, distToPlayer) {
        const L = b.life;
        const mv = L.persona.move;
        const diff = StageDifficulty.current();
        if (mv === 'sideswipe') return;           // sideswipe is reactive, see _sideswipe
        if (mv === 'charge') { L.chargeCd = 0; L.moveCd = diff.bossMoveCd * (L.phase2 ? 0.75 : 1); return; }   // MonsterKit runs the charge
        if (mv === 'gust') {
          const toPx = app.px - b.x, toPz = app.pz - b.z;
          const behind = -(toPx * Math.sin(b.yaw) + toPz * Math.cos(b.yaw));
          if (behind < 4 || distToPlayer > 34) { L.moveCd = 1.2; return; }
        }
        L.move = mv;
        L.tele = MonsterSignature.handles(mv) ? MonsterSignature.teleFor(mv) : (mv === 'pounce' ? 0.75 : (mv === 'shell' ? 0.45 : 0.6));
        L.moveT = 0;
        L.moveCd = diff.bossMoveCd * (0.8 + Math.random() * 0.4) * (L.phase2 ? 0.75 : 1);
        this._say('⚠️ ' + this.label(b) + '!', '#fda4af');
        SfxBank.play('forcefield_0', { gain: distToPlayer < 40 ? 0.35 : 0.15, rate: mv === 'pounce' ? 0.75 : 1.0 });
      },

      _execMove(b, edge) {
        const L = b.life;
        const mv = L.move;
        if (MonsterSignature.handles(mv)) { MonsterSignature.exec(b, mv, edge); return; }
        if (mv === 'pounce') { L.moveT = 1.05; L.liftV = 11.5; SfxBank.play('lowboom_0', { at: b, gain: 0.35, rate: 1.4 }); }
        else if (mv === 'zigzag') { L.moveT = 2.4; L.zigT = 0; }
        else if (mv === 'shell') { L.moveT = 3.2; SfxBank.play('forcefield_0', { at: b, gain: 0.4, rate: 0.6 }); }
        else if (mv === 'gust') { L.moveT = 1.7; L.gustSide = Math.random() < 0.5 ? -1 : 1; }
        else if (mv === 'blink') {
          // A jet burst, not a teleport: it surges forward under its own power (see speedMult).
          L.moveT = 1.2;
          const fromX = b.x - Math.sin(b.yaw) * 3, fromZ = b.z - Math.cos(b.yaw) * 3;
          SparkFX.burst(fromX, 2.2, fromZ, 0xe879f9, 60, 18, { up: 0.6, hot: 4.5 });
          SparkFX.flare(fromX, 2.5, fromZ, 0xe879f9, 14, 3, 0.25);
          FXPool.spawnShockwave(fromX, 0.3, fromZ, 0xe879f9, 8);
          SfxBank.play('laser_1', { at: b, gain: 0.35, rate: 1.4 });
          if (Math.hypot(fromX - app.px, fromZ - app.pz) < 40) FeelFX.chroma = Math.min(1.6, FeelFX.chroma + 0.8);
        }
      },

      // Called from updateRunawayBossAI before the boss position is resolved.
      updateAI(b, dt, edge, distToPlayer) {
        const L = b.life;
        if (!L) return;
        const hpPct = b.hp / Math.max(1, b.maxHp);
        // Breakdown 1: part failure at half health, and the monster enters phase 2.
        if (!L.broken && hpPct <= 0.5) this._breakPart(b);
        if (!L.phase2 && hpPct <= 0.5 && !b.practice && app.phase === 'chase') MonsterSignature.enterPhase2(b);
        MonsterSignature.settle(b, dt);
        // A daze (a breach, a roar, a perfect dodge, a stall) wears off at any health. It used to count down
        // only in the last quarter, so above that one daze left the monster crawling until it was nearly down.
        if (L.stallT > 0 && hpPct > 0.25) L.stallT -= dt;
        // Breakdown 2: engine stalls in the last quarter.
        if (hpPct <= 0.25) {
          if (L.stallT > 0) {
            L.stallT -= dt;
            if (Math.random() < 0.5) FXPool.spawnDamageSmoke(b.x, b.y + 2.4, b.z, 0x111827);
            if (Math.random() < 0.3) SparkFX.burst(b.x, 2.0, b.z, 0xffb347, 6, 8, { up: 0.8 });
          } else {
            L.stallCd -= dt;
            if (L.stallCd <= 0 && !L.move) {
              L.stallCd = 6.5 + Math.random() * 3;
              L.stallT = 1.2;
              this._say(app.lang === 'en' ? '⚙️ ENGINE STALL! RAM IT NOW!' : '⚙️ 몬스터 엔진 정지! 지금 들이받아!', '#fde047');
              SfxBank.play(SfxBank.pick('metal_med', 3), { gain: 0.5, rate: 0.6 });
            }
          }
        }
        // Signature moves.
        if (L.tele > 0) {
          L.tele -= dt;
          L.anger = 1;
          if (L.tele <= 0) this._execMove(b, edge);
        } else if (L.moveT > 0) {
          L.moveT -= dt;
          if (L.move === 'zigzag' && edge) {
            L.zigT -= dt;
            if (L.zigT <= 0) {
              L.zigT = 0.34;
              L.zigSide = -(L.zigSide || 1);
              b.targetLaneOffset = L.zigSide * edge.halfW * 0.82;
              b.evadeTimer = Math.max(b.evadeTimer || 0, 0.3);
              b.evadeTargetLane = b.targetLaneOffset;
              FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x0f172a);
            }
          }
          if (L.move === 'gust') this._gust(b, dt);
          if (MonsterSignature.handles(L.move)) MonsterSignature.tick(b, dt);
          if (L.moveT <= 0) { if (MonsterSignature.handles(L.move)) MonsterSignature.endMove(b); L.move = null; }
        } else if (L.stallT <= 0 && distToPlayer < 48) {
          L.moveCd -= dt;
          // no street dive on a bridge: there is no ground under the deck
          if (L.moveCd <= 0 && !(edge && edge.isBridge && L.persona.move === 'dive')) this._startMove(b, distToPlayer);
        }
        if (L.persona.move === 'sideswipe') this._sideswipe(b, dt, edge);
        if (L.shield) {
          const want = (L.move === 'shell' && L.moveT > 0) ? 0.22 : 0;
          const m = L.shield.material;
          m.opacity += (want - m.opacity) * followK(8, dt);
          L.shield.visible = m.opacity > 0.01;
          L.shield.rotation.y += dt * 1.2;
        }
      },

      _gust(b, dt) {
        const toPx = app.px - b.x, toPz = app.pz - b.z;
        const d = Math.hypot(toPx, toPz);
        if (d > 36 || app.superDashTimer > 0 || app.hyperWarpTimer > 0) return;
        const L = b.life;
        const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
        const push = 12 * (1 - d / 40) * L.gustSide;
        PhysicsArena.impVx = (PhysicsArena.impVx || 0) + rx * push * dt * 3;
        PhysicsArena.impVz = (PhysicsArena.impVz || 0) + rz * push * dt * 3;
        app.speed *= Math.pow(0.86, dt);
        if (Math.random() < 0.7) {
          const theme = b.spec && b.spec.cityTheme;
          const hex = theme === 'sg_merlion' ? 0x67e8f9 : 0xf1f5f9;
          SparkFX.burst(app.px - rx * L.gustSide * 6, 1.5 + Math.random() * 2, app.pz - rz * L.gustSide * 6, hex, 4, 16,
            { up: 0.05, dirX: rx * L.gustSide * 2.2, dirZ: rz * L.gustSide * 2.2, spread: 0.3, hot: 1.6 });
        }
        FeelFX.rollTrauma = Math.min(0.35, FeelFX.rollTrauma + dt * 0.6);
      },

      _sideswipe(b, dt, edge) {
        const L = b.life;
        L.swipeCd = (L.swipeCd || 0) - dt;
        const toPx = app.px - b.x, toPz = app.pz - b.z;
        const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
        const along = toPx * fx + toPz * fz;
        const lat = toPx * fz - toPz * fx;
        if (!L.swipeT && L.swipeCd <= 0 && Math.abs(along) < 6 && Math.abs(lat) > 3 && Math.abs(lat) < 10 && app.mode === 'driving') {
          L.swipeT = 0.95; L.swipeDir = Math.sign(lat); L.anger = 1;
          this._say(app.lang === 'en' ? '⚠️ ' + this.label(b) + '! BACK OFF!' : '⚠️ ' + this.label(b) + '! 옆에서 빠져!', '#fda4af');
          SfxBank.play('forcefield_0', { at: b, gain: 0.3, rate: 1.3 });
        }
        if (L.swipeT > 0) {
          L.swipeT -= dt;
          if (L.swipeT < 0.5 && edge) {
            // Lunge toward the player's side.
            b.evadeTimer = Math.max(b.evadeTimer || 0, 0.2);
            b.evadeTargetLane = -L.swipeDir * b.dir * edge.halfW * 0.9;
            b.targetLaneOffset = b.evadeTargetLane;
            const d = Math.hypot(toPx, toPz);
            const pr = (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.3;
            if (d < pr + 4.0 && !L.swipeHit && app.superDashTimer <= 0 && app.hyperWarpTimer <= 0 && app.py < 2.5) {
              L.swipeHit = true;
              const ux = toPx / Math.max(0.1, d), uz = toPz / Math.max(0.1, d);
              PhysicsArena.impVx = ux * 16; PhysicsArena.impVz = uz * 16;
              PhysicsArena.addImpactFeedback(app.px - ux * pr, 1.2, app.pz - uz * pr, 0.9, '#f87171', 'vehicle', ux, 0.7);
              PhysicsArena.losePlayerHearts(0.5, app.px, app.pz, 0.6, true);
            }
          }
          if (L.swipeT <= 0) { L.swipeT = 0; L.swipeHit = false; L.swipeCd = StageDifficulty.current().bossMoveCd * 0.6; }
        }
      },

      _breakPart(b) {
        const L = b.life;
        L.broken = true;
        b.mesh.updateMatrixWorld(true);
        const rigs = L.wheelRigs;
        const ud = b.mesh.userData;
        let partWorld = null, side = 1;
        if (rigs.length > 0) {
          const rig = rigs.find((r) => !r.front) || rigs[0];
          side = rig.side;
          partWorld = rig.wheel.getWorldPosition(new THREE.Vector3());
          rig.wheel.visible = false;
          const fly = new THREE.Group();
          rig.wheel.children.forEach((c) => fly.add(c.clone()));
          if (rig.wheel.isMesh) fly.add(new THREE.Mesh(rig.wheel.geometry, rig.wheel.material));
          fly.scale.setScalar(1.92);
          fly.position.copy(partWorld);
          cityWorldGroup.add(fly);
          world.flyingArmorParts.push({ mesh: fly, borrowed: cityResourceRefs([fly]), vx: Math.cos(b.yaw) * side * 14, vy: 11, vz: -Math.sin(b.yaw) * side * 14, rx: 9, ry: 3, rz: 12, life: 6 });
          rig.lost = true;
        } else if (ud.legs && ud.legs.length) {
          const lg = ud.legs[ud.legs.length - 1];
          side = lg.sideSign;
          lg.broken = true;
          partWorld = lg.hipPivot.getWorldPosition(new THREE.Vector3());
        }
        L.brokeSide = side;
        if (partWorld) {
          SparkFX.burst(partWorld.x, partWorld.y + 0.5, partWorld.z, 0xffb347, 70, 16, { up: 0.6, hot: 4.2 });
          FXPool.spawnBurst(partWorld.x, partWorld.y, partWorld.z, 0xf97316, 26);
        }
        SoundStudio.playHeavyMetalCrash(1.2, false);
        this._say(app.lang === 'en' ? (rigs.length ? '🛞 WHEEL OFF! IT\'S LIMPING!' : '🦿 LEG BROKEN! IT\'S LIMPING!') : (rigs.length ? '🛞 바퀴 이탈! 몬스터가 휘청인다!' : '🦿 다리 파손! 몬스터가 절뚝인다!'), '#fb923c');
      },

      // Visual animation, called at the end of updateRunawayBossAI and in the intro.
      animate(b, dt, nowSec) {
        const L = b.life;
        if (!L || !b.mesh || dt <= 0) return;
        const ud = b.mesh.userData;
        const ch = ud.chassis;
        L.t += dt;
        if (L.foot && !(typeof FinalDuel !== 'undefined' && FinalDuel.b === b)) b.hitR = this.contactR(b, app.px, app.pz);
        // Velocity in boss space
        const vx = (b.x - L.px) / dt, vz = (b.z - L.pz) / dt;
        L.px = b.x; L.pz = b.z;
        const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
        const fwd = Math.max(-60, Math.min(60, vx * sy + vz * cy));
        let dyaw = b.yaw - L.prevYaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        L.prevYaw = b.yaw;
        L.yawRate += ((dyaw / dt) - L.yawRate) * followK(9, dt);
        const accRaw = (fwd - L.prevFwd) / dt;
        L.prevFwd = fwd;
        L.acc += (Math.max(-40, Math.min(40, accRaw)) - L.acc) * followK(7, dt);
        const spdN = Math.min(1.4, Math.abs(fwd) / 25);
        // Sideways push on the body: the turn itself, and any change of its sideways slide (a dodge, a knock).
        const vl = Math.max(-40, Math.min(40, vx * cy - vz * sy)), dvl = Math.max(-45, Math.min(45, (vl - L.vlat) / dt));
        L.vlat = vl;
        L.latAcc += (Math.max(-34, Math.min(34, L.yawRate * fwd + dvl)) - L.latAcc) * followK(8, dt);

        // Springs, in short steps so a slow phone moves the same way as a fast one.
        const spring = (x, v, target, k, c) => { const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n; for (let i = 0; i < n; i++) { v += (k * (target - x) - c * v) * h; x += v * h; } return [x, v]; };
        const lim = (x, m) => Math.max(-m, Math.min(m, x));
        const crouch = (L.tele > 0 && L.move === 'pounce') ? 1 : 0;
        const dip = (L.tele > 0 && L.move === 'dive' && MonsterSignature.style(b) && MonsterSignature.style(b).mode === 'sink') ? 1 : 0;   // the shark lowers its nose before it dives
        const walker = ud.legs && ud.legs.length > 0 && (!ud.wheels || ud.wheels.length === 0);
        // The road under it: a slow heave and small unevenness that follow the distance covered, not the
        // clock, and now and then a pothole that kicks one corner.
        L.road += Math.abs(fwd) * dt;
        const rd = L.road, onWheels = !!(ud.wheels && ud.wheels.length);
        const heave = onWheels ? (Math.sin(rd * 0.31) * 0.045 + Math.sin(rd * 0.83 + 1.1) * 0.028 + Math.sin(rd * 1.97 + 0.4) * 0.012) * Math.min(1, spdN * 1.4) : 0;
        if (onWheels && spdN > 0.3 && L.lift <= 0) {
          L.bumpIn -= dt * spdN;
          if (L.bumpIn <= 0) { L.bumpIn = 0.45 + Math.random() * 1.1; const j = 0.5 + Math.random() * 0.8, sd = Math.random() < 0.5 ? -1 : 1; L.bounceV += 0.75 * j; L.rollV += sd * 0.34 * j; L.pitchV -= 0.3 * j; L.leanV -= sd * 0.12 * j; }
        }
        const pitchT = lim(-L.acc * 0.0085, 0.15) + crouch * 0.12 + dip * 0.2 + Math.sin(rd * 0.47 + 2) * 0.012 * spdN;
        const rollT = lim(L.latAcc * 0.0085, 0.17) + L.brokeSide * (L.broken ? 0.07 : 0) + Math.sin(rd * 0.37) * 0.014 * spdN;
        [L.pitch, L.pitchV] = spring(L.pitch, L.pitchV, pitchT, 62, 7.4);
        [L.roll, L.rollV] = spring(L.roll, L.rollV, rollT, 48, 6.2);
        [L.squash, L.squashV] = spring(L.squash, L.squashV, crouch * 0.18 + (L.move === 'shell' && L.moveT > 0 ? 0.1 : 0), 160, 12);
        [L.bounce, L.bounceV] = spring(L.bounce, L.bounceV, heave, 105, 8);
        [L.jolt, L.joltV] = spring(L.jolt, L.joltV, 0, 70, 7.5);
        // The upper body trails the wheels: it leans out of a turn, hangs back under power, and swings past the
        // middle before it settles. The nose leads into a bend and the tail follows.
        if (L.skin) {
          [L.lean, L.leanV] = spring(L.lean, L.leanV, lim(-L.latAcc * 0.0036, 0.085), 58, 4.6);
          [L.surge, L.surgeV] = spring(L.surge, L.surgeV, lim(-L.acc * 0.0032, 0.06), 64, 5);
          [L.bend, L.bendV] = spring(L.bend, L.bendV, lim(L.yawRate * 0.05, 0.075), 40, 6);
          L.skin.flex.set(lim(L.lean, 0.14), lim(L.surge, 0.1), lim(L.bend, 0.11), 0);
          BodySkin.update(ch, dt);
          if (L.face) BodySkin.offset(L.skin, L.face.eyes[0].g.position.y, L.skin.box.max.z, L.face.face.position);
        }

        // Pounce arc
        if (L.move === 'pounce' && L.moveT > 0) {
          L.liftV -= 24 * dt;
          L.lift = Math.max(0, L.lift + L.liftV * dt);
          if (L.lift <= 0 && L.liftV < 0) this._land(b);
        } else if (L.lift > 0) {
          L.liftV -= 30 * dt; L.lift = Math.max(0, L.lift + L.liftV * dt);
          if (L.lift <= 0) this._land(b);
        }

        // Legs: stance/swing gait with planted feet
        let stepBob = 0;
        if (ud.legs && ud.legs.length) {
          const stride = 2.6;
          L.gait += (Math.abs(fwd) / stride) * Math.PI * dt + dt * 1.6;
          ud.legs.forEach((lg, i) => {
            const ph = L.gait + (lg.phaseOffset || 0);
            const u = ((ph / (Math.PI * 2)) % 1 + 1) % 1;
            const A = 0.32 + 0.22 * Math.min(1, spdN);
            let swingY, lift;
            if (u < 0.6) { const s = u / 0.6; swingY = A - 2 * A * s; lift = 0; }
            else { const s = (u - 0.6) / 0.4; swingY = -A + 2 * A * (s * s * (3 - 2 * s)); lift = Math.sin(s * Math.PI); }
            if (lg.broken) { swingY *= 0.2; lift = 0.15 + Math.sin(L.t * 3) * 0.05; }
            // swingY = foot forwardness (+front); rotation signs mirror per side.
            lg.hipPivot.rotation.y = -swingY * lg.sideSign;
            lg.hipPivot.rotation.z = lg.sideSign * (lift * 0.5 - 0.04) + (lg.broken ? lg.sideSign * 0.45 : 0);
            lg.shinPivot.rotation.z = -lg.sideSign * lift * 0.6;
            const stance = u < 0.6;
            if (stance && L.lastStance[i] === false && !lg.broken) this._footfall(b, lg, i);
            L.lastStance[i] = stance;
            stepBob += lift;
          });
          stepBob = (stepBob / ud.legs.length) * (walker ? 0.22 : 0.1);
        }

        // Wheels: steering, independent suspension travel
        const steer = Math.max(-0.45, Math.min(0.45, L.yawRate * 0.42 + (b.evadeLatVel || 0) * 0.02));
        L.wheelRigs.forEach((r) => {
          if (r.lost) return;
          if (r.front) r.pivot.rotation.y = steer;
          r.pivot.position.y = r.restY + Math.sin(L.t * (11 + r.ph) + r.ph) * 0.035 * spdN - (r.front ? L.pitch : -L.pitch) * 0.4;
        });

        // Apply to chassis (local space under the AI-driven root)
        ch.rotation.x = L.pitch + (L.sigPitch || 0);
        ch.rotation.y = L.jolt;
        ch.rotation.z = L.roll;
        const breathe = Math.sin(L.t * 2.4) * 0.012;
        const sq = L.squash;
        // Base size follows the spec (size tiers, the Titan), as the hit radius already does.
        const S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1);
        ch.scale.set(S0 * (1 + sq * 0.5), S0 * (1 - sq + breathe), S0 * (1 + sq * 0.5));
        ch.position.y = (L.sigStill ? 0 : L.bounce + stepBob) + L.lift / 1.0 - sq * 0.6 + (L.sigY || 0);

        // Head tracks the player; jaws/heads chomp when angry
        const hasHead = b.spec && (b.spec.kind === 'tiger_chariot' || b.spec.kind === 'turtle_mech');
        if (hasHead && ud.hoodPivot && ud.hoodPivot.children.length) {
          const toPx = app.px - b.x, toPz = app.pz - b.z;
          const lx = toPx * cy - toPz * sy, lz = toPx * sy + toPz * cy;
          const look = Math.max(-0.55, Math.min(0.55, Math.atan2(lx, Math.max(1, Math.abs(lz))) * (lz < 0 ? -0.5 : 1)));
          ud.hoodPivot.rotation.y += (look - ud.hoodPivot.rotation.y) * followK(4, dt);
          ud.hoodPivot.rotation.x = L.anger > 0.3 ? -0.18 * Math.abs(Math.sin(L.t * 14)) : Math.sin(L.t * 1.7) * 0.04;
        }

        // Eyes: blink, look, rage colour
        L.anger = Math.max(0, L.anger - dt * 0.6);
        L.blinkT -= dt;
        if (L.blinkT <= 0) { L.eyeClose = 0.14; L.blinkT = 2.2 + Math.random() * 3.5; }
        if (L.eyeClose > 0) L.eyeClose -= dt;
        const stalled = L.stallT > 0;
        const angry = L.tele > 0 || (L.swipeT > 0) || L.anger > 0.6;
        const eyeCol = this._v;
        if (stalled) eyeCol.set(Math.sin(L.t * 30) > 0 ? 1.2 : 0.1, 0.1, 0.1);
        else if (angry) eyeCol.set(3.2, 0.25, 0.2);
        else eyeCol.set(L.eyeBase.r * 2.0, L.eyeBase.g * 2.0, L.eyeBase.b * 2.0);
        L.eyeMat.color.setRGB(eyeCol.x, eyeCol.y, eyeCol.z);
        const toPx2 = app.px - b.x, toPz2 = app.pz - b.z;
        const latP = Math.max(-1, Math.min(1, (toPx2 * cy - toPz2 * sy) / 20));
        if (ud.sculpted) { if (!L.face) MonsterFace.attach(b); MonsterFace.update(b, dt, nowSec); }
        L.eyes.forEach((e) => {
          e.g.scale.y = L.eyeClose > 0 ? 0.12 : (angry ? 0.8 : 1);
          e.pupil.position.x = latP * 0.08;
          e.brow.rotation.z = e.sd * (angry ? 0.55 : 0.2);
          e.brow.position.y = angry ? 0.2 : 0.26;
        });

        // Broken corner sparks while moving
        if (L.broken && spdN > 0.2) {
          L.sparkClock -= dt;
          if (L.sparkClock <= 0) {
            L.sparkClock = 0.06;
            const rx = Math.cos(b.yaw) * L.brokeSide * 2.4, rz = -Math.sin(b.yaw) * L.brokeSide * 2.4;
            SparkFX.burst(b.x + rx - sy * 2.4, 0.3, b.z + rz - cy * 2.4, 0xffb347, 3, 7, { up: 0.3, dirX: -sy, dirZ: -cy, spread: 0.6, hot: 3.6 });
          }
        }
      },

      _land(b) {
        const L = b.life;
        L.lift = 0; L.liftV = 0;
        L.squashV += 5; L.bounceV -= 2;
        FXPool.spawnShockwave(b.x, 0.25, b.z, 0xfacc15, 13);
        FXPool.spawnBurst(b.x, 0.6, b.z, 0xd6d3d1, 26);
        SfxBank.play(SfxBank.pick('lowboom', 2), { gain: 0.6, rate: 1.1 });
        const d = Math.hypot(app.px - b.x, app.pz - b.z);
        if (d < 30) FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + (1 - d / 30) * 0.8);
        const soft = L.softLand; L.softLand = false;
        if (!soft && d < 8.5 && app.mode === 'driving' && app.py < 1.2 && app.superDashTimer <= 0 && app.hyperWarpTimer <= 0) {
          const ux = (app.px - b.x) / Math.max(0.1, d), uz = (app.pz - b.z) / Math.max(0.1, d);
          PhysicsArena.impVx = ux * 14; PhysicsArena.impVz = uz * 14;
          PhysicsArena.losePlayerHearts(0.5, app.px, app.pz, 0.5, true);
        }
      },

      // The monster's engine, every frame of the chase: you hear which side it is on, how far, and when it
      // speeds up. A monster on legs has a low hum; its steps are its own sound (_footfall). The Titan has
      // its own sounds in the duel.
      voice(b) {
        if (!b || b.defeated || FinalDuel.b || app.phase !== 'chase' || app.paused) return;
        const h = SfxBank.hear(b.x, b.z);
        if (h.gain < 0.02) return;
        const legs = b.spec && b.spec.locomotion === 'walker_legs', rev = Math.min(1.2, Math.abs(b.curSpd || 0) / 40) + (b.escapeSurgeTimer > 0 ? 0.18 : 0);
        SfxBank.loop('engine_loop', 'monster').set((legs ? 0.26 : 0.44) * h.gain * (1 + 0.45 * TensionFX.hunt), legs ? 0.34 + rev * 0.12 : 0.44 + rev * 0.42, (legs ? 500 : 900) + h.gain * (legs ? 500 : 2600), 0.08, h.pan);
      },

      _footfall(b, lg, i) {
        const d = Math.hypot(app.px - b.x, app.pz - b.z);
        if (d > 70) return;
        lg.hipPivot.getWorldPosition(this._v);
        const fx = this._v.x + Math.cos(b.yaw) * lg.sideSign * 1.4, fz = this._v.z - Math.sin(b.yaw) * lg.sideSign * 1.4;
        FXPool.spawnDriftPuff(fx, 0.25, fz, 0xd6d3d1);
        if (i % 2 === 0) {
          SfxBank.play(SfxBank.pick('metal_heavy', 5), { gain: Math.max(0, 0.22 * (1 - d / 70)), rate: 0.45, lowpass: 900, pan: SfxBank.hear(b.x, b.z).pan });
          if (d < 22) FeelFX.rollTrauma = Math.min(0.5, FeelFX.rollTrauma + 0.05);
        }
      }
    };
