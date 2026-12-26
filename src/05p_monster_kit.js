    // =========================================================================
    // 8P. MONSTER KIT: types, sizes, special attacks, terrain and stage damage
    //   Each monster has a type that changes its numbers, not just its look:
    //     assault   (tough, slower)   turns around and charges the player head-on
    //     speed     (fragile, fast)   often small, hard to catch
    //     armor     (very tough, slowest)
    //     trickster (normal)          fires more special attacks
    //   Special attacks that slow the chase instead of costing hearts:
    //     bubble  a water bubble traps the car for a moment
    //     sonic   an expanding sound ring slows the car
    //     banana  peels on the road spin the car out
    //     oil     a slick on the road takes the grip away
    //   Terrain: coastal cities speed up amphibious monsters near water, river cities slow
    //   monsters on bridges, desert cities raise sandstorms that speed monsters up.
    //   Damage grows with the stage: half a heart early, a full heart late.
    // =========================================================================
    const MONSTER_TYPES = {
      assault: { ko: '돌격형', en: 'ASSAULT', hp: 1.1, spd: 0.97, wcd: 1.0, tipKo: '정면 돌진을 피하면 기절', tipEn: 'dodge its charge to stun it' },
      speed: { ko: '속도형', en: 'SPEED', hp: 0.85, spd: 1.06, wcd: 1.0, tipKo: '작고 빨라요, 대시로 따라잡기', tipEn: 'small and fast, dash to catch up' },
      armor: { ko: '장갑형', en: 'ARMOR', hp: 1.25, spd: 0.93, wcd: 1.1, tipKo: '단단해요, 뒤를 노리기', tipEn: 'tough, hit it from behind' },
      trickster: { ko: '교란형', en: 'TRICKSTER', hp: 1.0, spd: 1.0, wcd: 0.8, tipKo: '함정을 뿌려요, 점프로 피하기', tipEn: 'drops traps, jump over them' }
    };
    const MONSTER_PROFILES = {
      // size tiers: 0.8 small, 1.0 medium, 1.2 large, 1.4 huge
      joseon_hwacha: { type: 'assault', size: 1.2, special: null },
      busan_shark: { type: 'speed', size: 1.0, special: 'bubble', amph: true },
      tokyo_mecha: { type: 'speed', size: 0.8, special: 'sonic' },
      shanghai_dragon: { type: 'speed', size: 1.0, special: null },
      paris_clockwork: { type: 'trickster', size: 1.0, special: null },
      london_siege: { type: 'armor', size: 1.4, special: null },
      nyc_bull: { type: 'assault', size: 1.2, special: null },
      rome_scythe: { type: 'assault', size: 1.0, special: 'banana' },
      sf_crawler: { type: 'trickster', size: 1.2, special: 'oil' },
      sg_merlion: { type: 'trickster', size: 1.0, special: 'bubble', amph: true },
      dubai_falcon: { type: 'speed', size: 0.8, special: 'sonic' },
      cairo_scarab: { type: 'armor', size: 1.2, special: 'sonic' },
      cape_rhino: { type: 'assault', size: 1.4, special: null },
      rio_dragon: { type: 'trickster', size: 1.0, special: 'banana' },
      sydney_roo: { type: 'speed', size: 0.8, special: 'banana' }
    };
    const SPECIAL_NAMES = {
      bubble: { ko: '물방울 감옥', en: 'Bubble Trap' },
      sonic: { ko: '음파 공격', en: 'Sonic Wave' },
      banana: { ko: '바나나 껍질', en: 'Banana Peels' },
      oil: { ko: '기름 뿌리기', en: 'Oil Slick' }
    };
    const DESERT_CITIES = { 'dubai-downtown': 1, 'cairo-giza': 1 };

    const MonsterKit = {
      hazards: [], trapT: 0, slowT: 0, spinT: 0, spinDir: 1, spinYaw: 0, oilT: 0, bubbleMesh: null,
      stormT: 0, stormOn: 0, bridgeSaid: false,

      profile(spec) { return (spec && MONSTER_PROFILES[spec.cityTheme]) || null; },
      type(spec) { const p = this.profile(spec); return p ? MONSTER_TYPES[p.type] : null; },
      terrain(city) {
        if (!city || city.isTutorial || city.isBonus || city.isFinal) return null;
        if (DESERT_CITIES[city.id]) return 'desert';
        return city.waterKind === 'ocean' ? 'coast' : 'river';
      },

      // Size and toughness are fixed per monster; size also scales the model and hit radius.
      decorateSpec(spec) {
        const p = this.profile(spec);
        if (!p || p.size === 1) return spec;
        return Object.assign({}, spec, { scaleMult: (spec.scaleMult || 1) * p.size });
      },
      // Mass for the impact physics: by type, scaled with size (volume goes as size cubed, but the
      // monsters are hollow-ish vehicles, so size^2 reads better).
      mass(spec) {
        const p = this.profile(spec);
        const base = p ? ({ assault: 1.25, speed: 0.85, armor: 1.6, trickster: 1.0 }[p.type] || 1) : 1.1;
        const sz = p ? p.size : 1;
        return base * sz * sz * ((spec && spec.isFinal) ? 3 : 1);
      },

      hpMult(spec) {
        const p = this.profile(spec), t = this.type(spec);
        if (!p || !t) return 1;
        // Bigger bodies take a little more to bring down (they are also bigger targets): small 0.9, medium 1, large 1.05, huge 1.12.
        return t.hp * (p.size < 0.85 ? 0.9 : (p.size >= 1.35 ? 1.12 : (p.size >= 1.15 ? 1.05 : 1)));
      },
      hitRMult(spec) { const p = this.profile(spec); return p ? Math.max(0.7, p.size) : 1; },
      weaponCdMult(spec) { const t = this.type(spec); return (t ? t.wcd : 1) * (this.desperate() ? 0.7 : 1); },

      // Last 10 seconds of a regular chase: the monster runs for its life. Only physical means:
      // a higher top speed (same acceleration and turning) and more traps thrown behind it.
      desperate() {
        const c = app.activeCity;
        return app.phase === 'chase' && app.timeLeft < 10 && c && !c.isFinal && !c.isTutorial && !c.isBonus;
      },

      // Forward speed: type x size x terrain.
      speedMult(b) {
        const p = this.profile(b.spec), t = this.type(b.spec);
        let m = t ? t.spd : 1;
        if (p && p.size < 0.85) m *= 1.04;
        else if (p && p.size >= 1.35) m *= 0.95;
        else if (p && p.size >= 1.15) m *= 0.975;
        if (b.life && b.life.dive && !b.life.dive.done) m *= 1.3;
        if (this.desperate()) {
          m *= 1.1;
          if (!this._despShown) {
            this._despShown = true;
            FXPool.addFloatingText(app.lang === 'en' ? '😱 It is running for its life!' : '😱 몬스터가 필사적으로 도망친다!', '#f87171');
            HQVoice.say('desperate', { prio: 2, cd: 0, maxDelay: 2000 });
          }
        }
        if (b.towT > 0) m *= 0.55;  // hooked by Nitro Tow
        const terr = this.terrain(app.activeCity);
        if (terr === 'coast' && p) {
          const env = queryEnvironmentAt(b.x, b.z);
          if (env.distToWater < 30) {
            if (p.amph) { m *= 1.15; if (Math.random() < 0.3) FXPool.spawnDriftPuff(b.x, 0.3, b.z, 0x7dd3fc); }
            else m *= 0.92;
          }
        } else if (terr === 'river') {
          const e = world.edges[b.edgeIdx];
          if (e && e.isBridge) {
            m *= 0.8;
            if (!this.bridgeSaid && Math.hypot(b.x - app.px, b.z - app.pz) < 60) {
              this.bridgeSaid = true;
              FXPool.addFloatingText(app.lang === 'en' ? '🌉 ON THE BRIDGE! Strike now!' : '🌉 다리 위! 지금이 기회예요', '#fde047');
            }
          }
        } else if (terr === 'desert' && this.stormOn > 0) {
          m *= 1.12;
        }
        return m;
      },

      // Damage grows with the stage: 0.5 heart early, about 1 heart late.
      damageMult() {
        const c = app.activeCity;
        if (!c || c.isTutorial || app.phase !== 'chase') return 1;
        const n = Math.min(14, app.currentStageStep || 0);
        return 1 + n / 40;   // 0.5 heart early, about 0.65 late
      },

      introLine(spec) {
        const en = app.lang === 'en', t = this.type(spec), p = this.profile(spec);
        if (!t) return '';
        const sp = p && p.special ? ` · ${en ? SPECIAL_NAMES[p.special].en : SPECIAL_NAMES[p.special].ko}` : '';
        const terr = this.terrain(app.activeCity);
        const tl = terr === 'coast' ? (p && p.amph ? (en ? ' · fast near water' : ' · 물가에서 빨라짐') : (en ? ' · slow near water' : ' · 물가에서 느려짐'))
          : (terr === 'river' ? (en ? ' · slow on bridges' : ' · 다리 위에서 느려짐') : (terr === 'desert' ? (en ? ' · sandstorms' : ' · 모래폭풍') : ''));
        return `${en ? t.en : t.ko}${p && p.size < 0.85 ? (en ? ' (small)' : ' (소형)') : ''}${sp}${tl}`;
      },

      // The normal chase and Grand Prix share the same hazard owner. Banana peel
      // meshes borrow their cached geometry/materials; their individual warnings do not.
      _retireHazard(h) { retireCityObjects([h.mesh, h.ring], Object.values(this._peel || {})); },
      releaseHazards() {
        this.hazards.forEach((h) => this._retireHazard(h));
        this.hazards = [];
      },

      reset() {
        this.releaseHazards();
        if (typeof MonsterSignature !== 'undefined') MonsterSignature.reset();
        this.trapT = this.slowT = this.spinT = this.oilT = 0; this.spinYaw = 0; this._despShown = false;
        if (this.bubbleMesh) this.bubbleMesh.visible = false;
        this.stormT = 14; this.stormOn = 0; this.bridgeSaid = false;
        this._fog(false);
      },

      // A banana peel you can read at a glance: a bent yellow skin with three floppy flaps, a brown
      // stem and tip. One shared set of geometry; about 1.6 m across so it shows from the car.
      _peelMesh() {
        if (!this._peel) {
          const yel = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5, emissive: 0x7c5a00, emissiveIntensity: 0.35 });
          const inner = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
          const brown = new THREE.MeshStandardMaterial({ color: 0x5b3a1a, roughness: 0.8 });
          this._peel = { yel, inner, brown, flap: new THREE.SphereGeometry(0.5, 10, 8, 0, Math.PI, 0, Math.PI * 0.5), stem: new THREE.CylinderGeometry(0.07, 0.1, 0.35, 6), body: new THREE.SphereGeometry(0.3, 12, 10) };
        }
        const P = this._peel, g = new THREE.Group();
        const body = new THREE.Mesh(P.body, P.yel); body.scale.set(1, 0.8, 1.3); body.position.y = 0.25; g.add(body);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const f = new THREE.Group();
          const out = new THREE.Mesh(P.flap, P.yel), inn = new THREE.Mesh(P.flap, P.inner);
          out.scale.set(0.55, 0.3, 1.6); inn.scale.set(0.5, 0.26, 1.5); inn.position.y = 0.02; inn.rotation.x = Math.PI;
          f.add(out, inn); f.position.set(Math.sin(a) * 0.35, 0.18, Math.cos(a) * 0.35); f.rotation.y = a; f.rotation.x = 0.25;
          g.add(f);
        }
        const st = new THREE.Mesh(P.stem, P.brown); st.position.y = 0.55; st.rotation.z = 0.4; g.add(st);
        g.scale.setScalar(1.15);
        return g;
      },

      SONIC: { v: 32, w: 2.6 },   // speed (m/s) and half-width (m) of the blade of sound

      // ---- special attacks -------------------------------------------------------------------
      // Called instead of every other normal shot for monsters with a special attack.
      // kind forces the attack (the Grand Prix uses banana or oil for every rival).
      fireSpecial(b, kind) {
        const p0 = this.profile(b.spec), p = kind ? { special: kind } : p0;
        if (!p || !p.special) return false;
        const back = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) };
        const right = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) };
        const en = app.lang === 'en';
        if (p.special === 'bubble') {
          const m = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 14), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0ea5e9, emissiveIntensity: 0.35, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.2 }));
          const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz) || 1;
          const sx = b.x + back.x * 4, sz = b.z + back.z * 4;
          m.position.set(sx, 1.4, sz); cityWorldGroup.add(m);
          this.hazards.push({ kind: 'bubble', mesh: m, x: sx, z: sz, vx: dx / d * 17, vz: dz / d * 17, life: 3.5 });
          FXPool.addFloatingText(en ? '🫧 BUBBLE! Jump over it' : '🫧 물방울! 점프로 피해요', '#7dd3fc');
        } else if (p.special === 'sonic') {
          // A crescent blade of sound, flying at the racer: lying flat, its bow leading.
          const m = new THREE.Mesh(new THREE.TorusGeometry(this.SONIC.w, 0.26, 6, 24, 2.2).rotateZ(Math.PI / 2 - 1.1).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.9, depthWrite: false }));
          const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz) || 1, v = this.SONIC.v;
          m.rotation.y = Math.atan2(dx, dz); m.position.set(b.x, 1.0, b.z); cityWorldGroup.add(m);
          this.hazards.push({ kind: 'sonic', mesh: m, x: b.x, z: b.z, vx: dx / d * v, vz: dz / d * v, life: 1.6, hit: false });
          SfxBank.play('laser_1', { gain: 0.3, rate: 0.55 });
          FXPool.addFloatingText(en ? '🔊 SONIC BLADE! Steer aside or jump' : '🔊 음파 칼날! 비키거나 점프해요', '#d8b4fe');
        } else if (p.special === 'banana') {
          // Three peels are lobbed out of the back in a visible arc and land with a red warning
          // circle under each, so the player sees what was thrown and where it lies.
          [-1, 0, 1].forEach((k, i) => {
            const x = b.x + back.x * (8 + Math.abs(k) * 2.5) + right.x * k * 3.6, z = b.z + back.z * (8 + Math.abs(k) * 2.5) + right.z * k * 3.6;
            const g = this._peelMesh();
            g.position.set(b.x, 2.6, b.z); cityWorldGroup.add(g);
            const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.75, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0, depthWrite: false, fog: false }));
            ring.position.set(x, 0.07, z); cityWorldGroup.add(ring);
            this.hazards.push({ kind: 'banana', mesh: g, ring, x, z, sx: b.x, sz: b.z, fly: 0.55 + i * 0.08, flyT: 0, life: 10, owner: b });
          });
          SoundStudio.playSlipstreamWhoosh && SoundStudio.playSlipstreamWhoosh();
          FXPool.addFloatingText(en ? '🍌 BANANA PEELS THROWN! Steer round or jump' : '🍌 바나나 껍질 투척! 피하거나 점프!', '#fde047');
        } else if (p.special === 'oil') {
          const x = b.x + back.x * 6, z = b.z + back.z * 6;
          const m = new THREE.Mesh(new THREE.CircleGeometry(4.2, 28), new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.88 }));
          m.rotation.x = -Math.PI / 2; m.position.set(x, 0.06, z); m.scale.set(0.2, 0.2, 0.2); cityWorldGroup.add(m);
          this.hazards.push({ kind: 'oil', mesh: m, x, z, r: 4.2, life: 8, grow: 0, owner: b });
          FXPool.addFloatingText(en ? '🛢️ OIL SLICK!' : '🛢️ 기름 웅덩이!', '#94a3b8');
        }
        return true;
      },

      // ---- per frame ------------------------------------------------------------------------
      update(dt) {
        if (app.mode !== 'driving') return;
        if (typeof MonsterSignature !== 'undefined') MonsterSignature.update(dt);
        if (PhysicsArena.halted()) return;
        const pr = (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.3;
        const air = app.py > 0.7 || app.superDashTimer > 0 || app.hyperWarpTimer > 0;
        const roll = MountSkills.dodging();
        const en = app.lang === 'en';
        const tb = world.boss;
        if (tb && tb.towT > 0) {
          tb.towT -= dt;
          if (Math.random() < 0.5) FXPool.spawnDriftPuff(tb.x, 1.2, tb.z, 0xfb923c);
        }
        for (let i = this.hazards.length - 1; i >= 0; i--) {
          const h = this.hazards[i];
          h.life -= dt;
          if (h.life <= 0) { this._retireHazard(h); this.hazards.splice(i, 1); continue; }
          if (h.kind === 'bubble') {
            h.x += h.vx * dt; h.z += h.vz * dt; h.mesh.position.set(h.x, 1.4 + Math.sin(h.life * 6) * 0.2, h.z);
            const near = Math.hypot(app.px - h.x, app.pz - h.z) < pr + 1.4;
            if (near && roll) { MountSkills.onDodged('bubble'); h.life = 0; }
            else if (near && !air) {
              this.trapT = 0.9; app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0;
              FXPool.addFloatingText(en ? '🫧 TRAPPED!' : '🫧 갇혔다!', '#7dd3fc');
              SoundStudio.playSplash && SoundStudio.playSplash();
              h.life = 0;
            }
          } else if (h.kind === 'sonic') {
            h.x += h.vx * dt; h.z += h.vz * dt; h.mesh.position.set(h.x, 1.0, h.z);
            h.mesh.material.opacity = Math.min(1, Math.max(0, h.life) * 3) * 0.9;
            const near = Math.hypot(app.px - h.x, app.pz - h.z) < pr + this.SONIC.w;
            if (!h.hit && near && roll) { h.hit = true; MountSkills.onDodged('sonic'); }
            else if (!h.hit && near && !air) {
              h.hit = true; this.slowT = 2.0;
              FeelFX.chroma = Math.min(1.6, (FeelFX.chroma || 0) + 1.0);
              FXPool.addFloatingText(en ? '🔊 SLOWED!' : '🔊 감속!', '#d8b4fe');
            }
          } else if (h.kind === 'banana') {
            if (h.flyT < h.fly) {
              // in the air: an arc from the monster's back to the road, tumbling
              h.flyT += dt; const t = Math.min(1, h.flyT / h.fly);
              h.mesh.position.set(h.sx + (h.x - h.sx) * t, 2.6 * (1 - t) + 4.5 * t * (1 - t) + 0.05, h.sz + (h.z - h.sz) * t);
              h.mesh.rotation.x += dt * 14; h.mesh.rotation.z += dt * 9;
              if (t >= 1) { h.mesh.rotation.set(0, Math.random() * 6, 0); FXPool.spawnBurst(h.x, 0.3, h.z, 0xfde047, 10); if (typeof SfxBank !== 'undefined') SfxBank.play('crunch_1', { gain: 0.25, rate: 1.7 }); }
              continue;
            }
            h.ring.material.opacity = 0.35 + 0.4 * Math.abs(Math.sin(performance.now() * 0.008));
            if (h.life < 1) { h.ring.material.opacity *= h.life; }
            const nearB = !h.kick && Math.hypot(app.px - h.x, app.pz - h.z) < pr + 1.0;
            if (nearB && roll && !h.dodged) { h.dodged = true; MountSkills.onDodged('banana'); }
            else if (nearB && !air && !roll && Math.abs(app.speed) > 6) {
              // Stepped on it: the peel shoots out from under the wheel, the car spins one full
              // turn on the spot while it keeps sliding the way it was going, and veers a little.
              this.spinT = 1.0; this.spinTotal = 1.0; this.spinDir = Math.random() < 0.5 ? -1 : 1; app.speed *= 0.55;
              this.spinDrift = this.spinDir * 0.35;
              h.kick = { vx: Math.sin(app.heading) * 12 + (Math.random() - 0.5) * 6, vy: 9, vz: Math.cos(app.heading) * 12 + (Math.random() - 0.5) * 6 };
              h.ring.visible = false; h.life = 1.2;
              FXPool.addFloatingText(en ? '🍌 STEPPED ON A PEEL! SPIN OUT!' : '🍌 바나나 껍질을 밟았다! 미끄덩!', '#fde047');
              FXPool.spawnBurst(app.px, 0.4, app.pz, 0xfde047, 12);
              SoundStudio.playTireScreechUTurn && SoundStudio.playTireScreechUTurn();
              if (typeof SfxBank !== 'undefined') SfxBank.play('crunch_2', { gain: 0.45, rate: 1.5 });
              FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + 0.5);
              try { if (navigator.vibrate) navigator.vibrate([0, 40, 30, 40]); } catch (e) {}
              if (!this._peelTip) { this._peelTip = true; FXPool.addFloatingText(en ? 'Tip: jump or roll over the yellow circles' : '팁: 노란 원은 점프나 구르기로 넘어요', '#fef08a'); }
            }
            if (h.kick) {
              h.mesh.position.x += h.kick.vx * dt; h.mesh.position.y += h.kick.vy * dt; h.mesh.position.z += h.kick.vz * dt;
              h.kick.vy -= 22 * dt; h.mesh.rotation.x += dt * 16; h.mesh.rotation.y += dt * 11;
            } else h.mesh.rotation.y += dt * 0.6;
          } else if (h.kind === 'oil') {
            h.grow = Math.min(1, h.grow + dt * 3); h.mesh.scale.setScalar(Math.max(0.2, h.grow));
            if (h.life < 1) h.mesh.material.opacity = h.life * 0.88;
            if (Math.hypot(app.px - h.x, app.pz - h.z) < h.r && !air && !roll) {
              if (this.oilT <= 0) FXPool.addFloatingText(en ? '🛢️ NO GRIP!' : '🛢️ 미끄러워!', '#cbd5e1');
              this.oilT = 0.7;
            }
          }
        }
        // Effects on the car.
        if (this.trapT > 0) {
          this.trapT -= dt; app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0;
          if (!this.bubbleMesh) {
            this.bubbleMesh = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 16), new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.4, roughness: 0.05, emissive: 0x0ea5e9, emissiveIntensity: 0.25, depthWrite: false }));
          }
          if (this.bubbleMesh.parent !== cityWorldGroup) cityWorldGroup.add(this.bubbleMesh);
          this.bubbleMesh.visible = true;
          this.bubbleMesh.position.set(app.px, app.py + 1.3, app.pz);
          this.bubbleMesh.scale.setScalar(1 + Math.sin(performance.now() * 0.02) * 0.04);
          if (this.trapT <= 0) { this.bubbleMesh.visible = false; FXPool.spawnBurst(app.px, 1.4, app.pz, 0xbae6fd, 30); }
        }
        if (this.slowT > 0) {
          this.slowT -= dt;
          const cap = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 0.55;
          if (app.speed > cap) app.speed += (cap - app.speed) * followK(4, dt);
          if (Math.random() < 0.3) FXPool.spawnDriftPuff(app.px, 1.2, app.pz, 0xd8b4fe);
        }
        if (this.spinT > 0) {
          // The body pirouettes (visual yaw); the travel direction only veers a little, so the
          // camera does not whirl and the player sees their own car spinning.
          this.spinT -= dt;
          const k = 1 - Math.max(0, this.spinT) / (this.spinTotal || 0.9);
          const ease = 1 - Math.pow(1 - k, 2);
          this.spinYaw = this.spinDir * ease * Math.PI * 2;
          app.heading += (this.spinDrift || 0) * dt / (this.spinTotal || 0.9);
          if (Math.random() < 0.8) FXPool.spawnSkidMark(app.px, app.pz, app.heading + this.spinYaw, 0x111827, 0.5);
          if (Math.random() < 0.15) FXPool.spawnDriftPuff(app.px, 0.3, app.pz, 0x9ca3af);
          if (this.spinT <= 0) this.spinYaw = 0;
        }
        if (this.oilT > 0) {
          this.oilT -= dt;
          if (Math.random() < 0.4) FXPool.spawnDriftPuff(app.px, 0.2, app.pz, 0x1f2937);
        }
        this._storm(dt);
      },

      // Steering while trapped, spinning or on oil.
      steerMult() {
        if (this.trapT > 0 || this.spinT > 0) return 0;
        if (this.oilT > 0) return 0.3;
        return 1;
      },

      // ---- desert sandstorm -----------------------------------------------------------------
      _storm(dt) {
        if (this.terrain(app.activeCity) !== 'desert' || app.phase !== 'chase') { if (this.stormOn > 0) { this.stormOn = 0; this.stormT = 18; this._fog(false); } return; }
        if (this.stormOn > 0) {
          this.stormOn -= dt;
          if (Math.random() < 0.8) FXPool.spawnDriftPuff(app.px + (Math.random() - 0.5) * 30, 1 + Math.random() * 3, app.pz + (Math.random() - 0.5) * 30, 0xd6b47a);
          if (this.stormOn <= 0) { this.stormT = 18; this._fog(false); }
        } else {
          this.stormT -= dt;
          if (this.stormT <= 0) {
            this.stormOn = 6;
            this._fog(true);
            FirstRun.callout(app.lang === 'en' ? 'SANDSTORM!' : '모래폭풍!', app.lang === 'en' ? 'The monster speeds up' : '몬스터가 빨라져요', '#f59e0b');
          }
        }
      },
      _fog(on) {
        const sc = RenderFX.liveScene();
        if (!sc) return;
        if (on) { this._oldFog = sc.fog; sc.fog = new THREE.FogExp2(0xd6b47a, 0.012); sc.fog.owned = true; }
        else if (this._oldFog !== undefined) { sc.fog = this._oldFog; this._oldFog = undefined; }
      },

      // ---- assault charge -----------------------------------------------------------------------
      // The monster brakes, turns to face the player, a red line shows where it will charge, then it
      // rams along that line. A hit costs a heart; a miss leaves it stunned for two seconds.
      charging(b) { return !!(b && b.life && b.life.charge && b.life.charge.phase === 'run'); },
      updateCharge(b, dt, distToPlayer) {
        const t = this.type(b.spec);
        if (!t || t !== MONSTER_TYPES.assault || !b.life || b.practice || app.phase !== 'chase') return false;
        const L = b.life;
        if (!L.charge) {
          L.chargeCd = (L.chargeCd == null ? 9 / StageDifficulty.early(app.currentStageStep || 0) : L.chargeCd) - dt;
          const ok = L.chargeCd <= 0 && b.stunTimer <= 0 && !L.move && !L.tele && distToPlayer > 14 && distToPlayer < 60 && app.mode === 'driving' && !(this.trapT > 0) && !(this.spinT > 0);
          if (!ok) return false;
          const ease = Math.min(1, (app.currentStageStep || 0) / 14);
          L.chargeCd = (13 - ease * 3 + Math.random() * 3) / StageDifficulty.early(app.currentStageStep || 0);
          const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz) || 1;
          L.charge = { phase: 'aim', t: 0.95, ux: dx / d, uz: dz / d, len: Math.min(70, d + 18), done: 0, hit: false };
          const line = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
          line.rotation.x = -Math.PI / 2;
          cityWorldGroup.add(line); L.charge.line = line;
          FXPool.addFloatingText(app.lang === 'en' ? '⚠️ CHARGE! Get out of the line' : '⚠️ 돌진! 빨간 선에서 피해요', '#f87171');
          SfxBank.play('lowboom_1', { gain: 0.45, rate: 0.8 });
        }
        const C = L.charge;
        const yawTo = Math.atan2(C.ux, C.uz);
        if (C.phase === 'aim') {
          C.t -= dt;
          let dy = yawTo - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          b.yaw += dy * followK(7, dt);
          b.curSpd = Math.max(0, (b.curSpd || 0) - 40 * dt);
          const mid = C.len / 2;
          C.line.position.set(b.x + C.ux * mid, 0.09, b.z + C.uz * mid);
          C.line.scale.set(1, C.len, 1);
          C.line.rotation.z = -yawTo;
          C.line.material.opacity = 0.35 + Math.abs(Math.sin(C.t * 14)) * 0.4;
          if (Math.random() < 0.4) FXPool.spawnDriftPuff(b.x, 0.3, b.z, 0xfca5a5);
          if (C.t <= 0) { C.phase = 'run'; C.t = 0; SoundStudio.playBossNitroSurge && SoundStudio.playBossNitroSurge(); }
        } else if (C.phase === 'run') {
          const spd = Math.max(34, MOUNTS[app.mountId].maxKmh * KMH_TO_MPS * 1.25);
          const step = spd * dt;
          b.x += C.ux * step; b.z += C.uz * step; C.done += step; b.yaw = yawTo;
          if (C.line) C.line.material.opacity *= 0.9;
          FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x111827);
          const pr = (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.3;
          const closeC = !C.hit && Math.hypot(app.px - b.x, app.pz - b.z) < pr + (b.hitR || 4.35) * 0.8;
          if (closeC && MountSkills.dodging()) { C.hit = true; MountSkills.onDodged('charge'); }
          else if (closeC && app.py < 2.5 && app.superDashTimer <= 0 && app.hyperWarpTimer <= 0) {
            C.hit = true;
            PhysicsArena.impVx = C.ux * 22; PhysicsArena.impVz = C.uz * 22;
            PhysicsArena.addImpactFeedback(app.px, 1.2, app.pz, 1.0, '#ef4444', 'vehicle', C.ux, 0.9);
            PhysicsArena.losePlayerHearts(0.5, app.px, app.pz, 0.8, true);
            this._endCharge(b, false);
            return true;
          }
          if (C.done >= C.len) { this._endCharge(b, true); }
        }
        b.mesh.position.set(b.x, b.y || 0.04, b.z);
        b.mesh.rotation.y = b.yaw;
        return true;
      },
      _endCharge(b, missed) {
        const L = b.life, C = L.charge;
        if (C) retireCityObjects([C.line]);
        L.charge = null;
        if (PhysicsArena.halted()) return;
        if (missed) {
          b.stunTimer = Math.max(b.stunTimer || 0, 2.0);
          FXPool.spawnGroundKick(b.x, 0.3, b.z, 9);
          FXPool.addFloatingText(app.lang === 'en' ? '💫 MISSED! Stunned, ram it!' : '💫 빗나감! 기절, 지금 들이받아!', '#fde047');
        }
        // Back onto the nearest road of the main network, facing the way it was going. (It used
        // to take the nearest road of any kind, so a charge could leave the monster on an alley
        // or a cut-off stub of map data, where it shuttled up and down.)
        const near = BossNav.nearestMain(b.x, b.z);
        const best = near ? near.k : null, bt = near ? near.t : 0.5;
        if (best != null) {
          const e = world.edges[best];
          b.edgeIdx = best; b.t = bt;
          b.dir = (Math.sin(b.yaw) * e.dx + Math.cos(b.yaw) * e.dz) >= 0 ? 1 : -1;
          const cx = e.ax + e.dx * bt, cz = e.az + e.dz * bt;
          b.laneOffset = Math.max(-e.halfW * 0.8, Math.min(e.halfW * 0.8, (b.x - cx) * e.nx + (b.z - cz) * e.nz));
          b.knockDispX = b.knockDispZ = 0; b.latV = 0; b.curSpd = 6;
        }
      }
    };

    // ------------------------------------------------------------------------
    // The Titan's joints, for every stage it is in (the escape and the final duel).
    const TitanRig = {
      // The Titan is one sculpted mesh with no rig. Its legs are bent in the vertex shader: every
      // vertex below the hip turns round the hip, and below the knee round the knee. A negative hip angle swings the foot
      // forward (+Z); a positive knee angle folds the shin back.
      of(b) {
        if (b._legRig !== undefined) return b._legRig;
        b.mesh.rotation.order = 'YXZ';   // it pitches over its own feet, whichever way it faces
        let best = null;
        b.mesh.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position && (!best || o.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = o; });
        if (!best || best.geometry.attributes.position.count < 3000) return (b._legRig = null);
        best.geometry.computeBoundingBox();
        const bb = best.geometry.boundingBox, H = bb.max.y - bb.min.y;
        const U = {
          uLeg: { value: new THREE.Vector4() },
          uLegP: { value: new THREE.Vector4(bb.min.y + H * 0.29, bb.min.y + H * 0.15, (bb.min.z + bb.max.z) / 2, H) },
          uLegX: { value: (bb.min.x + bb.max.x) / 2 },
          uBody: { value: new THREE.Vector3() }   // x: the trunk curls forward, y: the arms swing (minus is forward and up), z: one arm forward, the other back
        };
        const head = `uniform vec4 uLeg; uniform vec4 uLegP; uniform float uLegX; uniform vec3 uBody;
          vec2 legRot(vec2 p, vec2 c, float a) { p -= c; float cs = cos(a), sn = sin(a); return vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) + c; }
          vec2 legAng(vec3 p) {
            float side = smoothstep(uLegX - 0.03 * uLegP.w, uLegX + 0.03 * uLegP.w, p.x);
            float hipW = smoothstep(uLegP.x + 0.05 * uLegP.w, uLegP.x - 0.04 * uLegP.w, p.y);
            float kneeW = smoothstep(uLegP.y + 0.03 * uLegP.w, uLegP.y - 0.03 * uLegP.w, p.y);
            return vec2(mix(uLeg.x, uLeg.y, side) * hipW, mix(uLeg.z, uLeg.w, side) * kneeW);
          }
          // The trunk bends more the higher up; the arms (outside the trunk, hand to shoulder) turn round the shoulder.
          vec2 bodyAng(vec3 p) {
            float h = (p.y - uLegP.x) / uLegP.w + 0.29;
            float gap = 0.186 - 0.066 * clamp((h - 0.5) / 0.12, 0.0, 1.0);   // the open air between arm and trunk in the sculpt
            float arm = smoothstep(gap - 0.008, gap + 0.008, abs(p.x - uLegX) / uLegP.w) * smoothstep(0.295, 0.315, h) * (1.0 - smoothstep(0.62, 0.78, h));
            return vec2(uBody.x * smoothstep(0.27, 0.62, h), (uBody.y + uBody.z * sign(p.x - uLegX)) * arm);
          }
`;
        const patch = (sh) => {
          Object.assign(sh.uniforms, U);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + head);
          if (sh.vertexShader.indexOf('#include <beginnormal_vertex>') >= 0) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec2 la = legAng(position); objectNormal.yz = legRot(objectNormal.yz, vec2(0.0), la.x + la.y); vec2 ba = bodyAng(position); objectNormal.yz = legRot(objectNormal.yz, vec2(0.0), ba.x + ba.y); }');
          sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec2 la = legAng(position); transformed.yz = legRot(transformed.yz, uLegP.yz, la.y); transformed.yz = legRot(transformed.yz, uLegP.xz, la.x); vec2 ba = bodyAng(position); transformed.yz = legRot(transformed.yz, vec2(uLegP.x + 0.41 * uLegP.w, uLegP.z), ba.y); transformed.yz = legRot(transformed.yz, uLegP.xz, ba.x); }');
        };
        const m = best.material;
        m.onBeforeCompile = patch; m.customProgramCacheKey = () => 'titanLegs'; m.needsUpdate = true;
        const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        dm.onBeforeCompile = patch; dm.customProgramCacheKey = () => 'titanLegsDepth';
        best.customDepthMaterial = dm;
        return (b._legRig = { mesh: best, U, ph: 0, amp: 0, cyc: 0, go: 0, sway: 0, pose: { curl: 0, arm: 0, pitch: 0 }, lift: H * 0.29, lastS: 0 });
      },

      // Thigh and shin, as shares of the leg.
      THIGH: 14 / 29, SHIN: 15 / 29,
      reach(hip, knee) { return this.THIGH * Math.cos(hip) + this.SHIN * Math.cos(hip + knee); },
      _scale(R) { return new THREE.Vector3().setFromMatrixScale(R.mesh.matrixWorld).y; },

      // One leg at phase u of its cycle (0: the foot comes down). While it stands (u < duty) the foot goes back under the
      // body; then the shin folds up, the knee drives forward and high, and the leg reaches out for the next step.
      SWING: { hip: [[0, 0.55], [0.18, 0.68], [0.66, -1.12], [1, -0.55]], knee: [[0, 0.04], [0.34, 1.75], [0.66, 1.35], [1, 0.1]] },
      _key(keys, k) {
        for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) {
          const [x0, y0] = keys[i - 1], [x1, y1] = keys[i], q = (k - x0) / (x1 - x0);
          return y0 + (y1 - y0) * q * q * (3 - 2 * q);
        }
        return keys[keys.length - 1][1];
      },
      legAt(u, duty) {
        if (u < duty) { const k = u / duty; return [-0.55 + 1.1 * k, 0.1 - 0.06 * k + 0.32 * Math.sin(k * Math.PI)]; }
        const k = (u - duty) / (1 - duty);
        return [this._key(this.SWING.hip, k), this._key(this.SWING.knee, k)];
      },

      // Running: left, right, left, both feet off the ground between two steps. The foot stands only as long as the body
      // takes to pass over it at this speed, so it does not slide; the rest of the step is spent in the air. Sets the
      // legs, the arms (against the legs) and the body's height; `hold` rolls and twists it over the foot that carries it, so
      // the strides read from high behind too, where the chase camera is; returns 1 or -1 when that foot comes down.
      RUN: { steps: [1.5, 3.3], at: 60, hop: 0.6, arms: 1.15, roll: 0.12, twist: 0.16 },
      run(b, dt, spd, on) {
        const R = this.of(b), P = this.RUN;
        if (!R) return 0;
        const ws = this._scale(R), leg = R.lift * ws, fast = Math.min(1, spd / P.at);
        R.go += ((on && spd > 1 ? 1 : 0) - R.go) * followK(on ? 9 : 16, dt);
        const steps = P.steps[0] + (P.steps[1] - P.steps[0]) * fast;
        const duty = Math.max(0.17, Math.min(0.6, leg * 1.05 * steps / (2 * Math.max(1, spd))));
        const was = Math.floor(R.cyc * 2);
        if (spd > 1) R.cyc += dt * steps / 2;
        const a = R.go * (0.5 + 0.5 * Math.min(1, spd / 14)), c0 = R.cyc % 1, c1 = (R.cyc + 0.5) % 1;
        const A = this.legAt(c0, duty), B = this.legAt(c1, duty);
        R.U.uLeg.value.set(A[0] * a, B[0] * a, A[1] * a, B[1] * a);
        // The standing leg carries the body; between two steps it flies.
        const v = (R.cyc * 2) % 1, stand = Math.min(1, duty * 2);
        const legLow = (L) => 1 - this.reach(L[0] * a, L[1] * a);
        let low, up = 0;
        if (v < stand) low = Math.min(c0 < duty ? legLow(A) : 9, c1 < duty ? legLow(B) : 9);
        else {
          const k = (v - stand) / (1 - stand), off = 1 - this.reach(0.55 * a, 0.04 * a), on2 = 1 - this.reach(-0.55 * a, 0.1 * a);
          low = off + (on2 - off) * k; up = 4 * k * (1 - k) * P.hop * (1 - stand) * a;
        }
        b.mesh.position.y += leg * (up - low);
        const beat = Math.sin(R.cyc * Math.PI * 2);
        R.sway = beat * a;
        R.U.uBody.value.z = beat * P.arms * a;
        return R.go > 0.4 && Math.floor(R.cyc * 2) !== was ? (Math.floor(R.cyc * 2) % 2 ? 1 : -1) : 0;
      },

      // Knees on top of the run: c, how deep it squats on both legs (0..1); tuck, the legs drawn up in the air (0..1).
      // A squat lowers the body by what the bent legs no longer reach.
      SQUAT: { hip: -0.85, knee: 1.75, drop: 0.36, tuckHip: -1.15, tuckKnee: 2.0 },
      squat(b, c, tuck) {
        const R = this.of(b), C = this.SQUAT;
        if (!R || (!c && !tuck)) return;
        const u = R.U.uLeg.value, hip = C.hip * c + C.tuckHip * tuck, knee = C.knee * c + C.tuckKnee * tuck;
        u.set(u.x * (1 - c) + hip, u.y * (1 - c) + hip, u.z * (1 - c) + knee, u.w * (1 - c) + knee);
        b.mesh.position.y -= R.lift * C.drop * c * this._scale(R);
      },

      // A jump at k of its flight (0 to 1), height and way along the ground: it bursts up, slower and slower, just about
      // hangs at the top, then dives faster and faster from `dive` on.
      pounceAt(k, dive) {
        const up = Math.min(1, k / dive), down = Math.max(0, (k - dive) / (1 - dive));
        return { y: (1 - Math.pow(1 - up, 4)) * (1 - down * down * down), way: k < dive ? 0.6 * Math.sin(k / dive * Math.PI / 2) : 0.6 + 0.4 * down * down };
      },

      // Eases the trunk and arms to a pose (POSE) and leans the whole body.
      hold(b, name, rate, dt) {
        const R = this.of(b), t = this.POSE[name], k = followK(rate, dt);
        if (!R) return;
        const p = R.pose;
        p.curl += (t[0] - p.curl) * k; p.arm += (t[1] - p.arm) * k; p.pitch += (t[2] - p.pitch) * k;
        R.U.uBody.value.x = p.curl; R.U.uBody.value.y = p.arm;
        b.mesh.rotation.x = p.pitch; b.mesh.rotation.z = -R.sway * this.RUN.roll; b.mesh.rotation.y += R.sway * this.RUN.twist;
      },

      // What the whole body does: trunk curl, arm swing, and the pitch of the body in the air.
      POSE: {
        coil: [0.95, 1.0, 0], launch: [-0.25, -2.2, -0.22], hang: [0.1, -2.4, 0.1], dive: [0.5, -1.5, 0.5], land: [0.8, -0.9, 0],
        aim: [0.7, 0.9, 0], run: [0.34, 0.1, 0.12], windup: [0.62, 0.7, 0.05], rush: [0.6, -1.1, 0.12], lunge: [0.55, -1.4, 0.12], beam: [-0.15, 0.7, 0], hop: [0.25, -0.8, 0], rest: [0, 0, 0]
      },
    };
