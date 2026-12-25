    // ---------------------------------------------------------------------------------------
    // ImpactFeel: the extra punch of a ram, without freezing the game.
    // A clean ram makes the monster shudder and recoil for a moment (only the monster: the
    // world keeps running, so there is no stutter), and every link of a combo hits harder
    // than the last: a deeper punch, a rising "ding", a bigger ring in the combo's colour,
    // a stronger camera kick and a longer buzz. Grind ticks give a small shudder each.
    // The ride shakes too: a hard jolt away from the hit, then a rattle that dies out. Both are laid
    // on for the drawing only (update before it, restore after), so no game code ever sees them.
    const ImpactFeel = {
      shake: null, ride: null, _on: [],
      TIER: [0xfde047, 0xfde047, 0xfde047, 0xfb923c, 0xfb923c, 0xf43f5e, 0xe879f9],
      ram(b, x, z, ux, uz, count, isSuper, dmg) {
        if (!b || !b.mesh) return;
        const c = Math.max(1, Math.min(6, count || 1));
        const big = Math.min(1, (dmg || 20) / 60);
        // the monster: a hard shudder and a recoil away from the hit
        this.bump(b, x, z, ux, uz, 0.8 + 0.12 * c + big * 0.5 + (isSuper ? 0.5 : 0));
        // sound: over the crash (SoundStudio.playHeavyMetalCrash) a ding climbs with each link, and long combos get a low boom
        if (typeof SfxBank !== 'undefined') {
          if (c >= 2) SfxBank.play('coin_0', { gain: 0.22 + 0.03 * c, rate: 0.85 + 0.14 * c });
          if (c >= 4) SfxBank.play('lowboom_1', { gain: 0.35 + 0.05 * c, rate: 0.9 });
        }
        // camera and screen
        FeelFX.zoomKick = Math.min(1.8, FeelFX.zoomKick + 0.12 * c);
        PhysicsArena.camTrauma = Math.min(1, (PhysicsArena.camTrauma || 0) + 0.05 * c);
        if (c >= 3) { FeelFX.flash = Math.max(FeelFX.flash, 0.06 + 0.02 * c); FeelFX.flashColor.setHex(this.TIER[c]); }
        // a ring in the combo's colour, wider every link
        if (c >= 2) FXPool.spawnShockwave(x, 0.5, z, this.TIER[c], 6 + c * 2.2);
        if (c >= 4) SparkFX.burst(x, 2.2, z, this.TIER[c], 40 + c * 10, 26 + c * 2, { up: 0.6, hot: 4.5 });
        // in the hand: the blow, then the metal still trembling
        FeelFX.vibrate([0, 70 + c * 10, 30, 34, 26, 22, 24, 14, 22, 9]);
      },
      // Something hard met the monster at (x, z), from the side (ux, uz) points to; k is about 0.4 to 2.
      // It is seen, not heard: the sound of a hit is SoundStudio.playHeavyMetalCrash, played by whoever hit.
      bump(b, x, z, ux, uz, k) {
        if (!b || !b.mesh) return;
        this.shake = { b, t: 0, dur: 0.4 + 0.22 * k, amp: 0.2 + 0.24 * k, hop: 0.16 * k, ux: -ux, uz: -uz };
        BodySkin.strike(b.mesh.userData.chassis, x, 1.8, z, -ux, -uz, 0.022 + 0.018 * k, 0.65 + 0.35 * k);
      },
      tick(b, x, z, ux, uz, n) {
        if (!b || !b.mesh) return;
        if (!this.shake || this.shake.t > this.shake.dur * 0.6) this.shake = { b, t: 0, dur: 0.14, amp: 0.12 + 0.02 * n, ux: -ux, uz: -uz };
        // the panel under the nose is ground in a little further each time
        CrumpleEngine.deformVehicle(b.mesh, x + ux * 0.4, z + uz * 0.4, 0.35, 1 - b.hp / Math.max(1, b.maxHp), { x: -ux, z: -uz });
        BodySkin.strike(b.mesh.userData.chassis, x, 1.4, z, -ux, -uz, 0.012, 0.5);
        this.jolt(ux, uz, 0.22);
        if (n % 2) FXPool.spawnMetalDebris(x, 1.2, z, b.spec && b.spec.primaryHex, b.spec && b.spec.accentHex, 3, { x: ux, z: uz });
      },
      // The ride is knocked along (nx, nz).
      jolt(nx, nz, k) {
        const s = this.ride, left = s ? s.amp * Math.exp(-s.t * 7) : 0;
        if (left > k * 0.8) return;
        this.ride = { t: 0, amp: Math.min(1.6, k), nx, nz };
      },
      _lay(o, dx, dy, dz, rx, rz, ry) {
        this._on.push([o, o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z]);
        o.position.x += dx; o.position.y += dy; o.position.z += dz; o.rotation.x += rx; o.rotation.y += ry; o.rotation.z += rz;
      },
      // Called once per frame after everything has moved, before drawing.
      update(dt) {
        this.restore();
        MonsterWounds.lay(typeof world !== 'undefined' ? world.boss : null, dt);
        const s = this.shake;
        if (s && (!s.b.mesh || (s.t += dt) >= s.dur)) this.shake = null;
        else if (s) {
          // The recoil comes first; the rattle across it slows and fades (metal ringing down).
          const u = s.t / s.dur, k = (1 - u) * (1 - u), f = s.t * (92 - 38 * u);
          const rec = s.amp * 1.5 * Math.sin(Math.min(1, u * 2.2) * Math.PI) * (1 - u), r = Math.sin(f) * s.amp * k * 0.55, q = Math.sin(f * 0.77 + 1) * k * s.amp;
          // a heavy blow lifts it off its springs and tips it away from the hit, then it drops back on them
          const up = (s.hop || 0) * Math.sin(Math.min(1, u * 1.7) * Math.PI), tip = (s.hop || 0) * 0.42 * Math.sin(Math.min(1, u * 1.5) * Math.PI) * (1 - u), yw = s.b.yaw || 0;
          this._lay(s.b.mesh, 0, up, 0, tip * (s.ux * Math.sin(yw) + s.uz * Math.cos(yw)), -tip * (s.ux * Math.cos(yw) - s.uz * Math.sin(yw)), 0);
          this._lay(s.b.mesh, s.ux * rec - s.uz * r, Math.abs(q) * 0.22, s.uz * rec + s.ux * r, q * 0.03, Math.sin(f * 1.13 + 2) * k * s.amp * 0.045, r * 0.03);
        }
        const driving = typeof app !== 'undefined' && app.mode === 'driving' && !app.paused, root = typeof playerRoot !== 'undefined' ? playerRoot : null;
        let R = this.ride;
        if (R && (R.t += dt) > 0.9) R = this.ride = null;
        if (!driving || !root) return;
        // a ride in a bad state trembles by itself (PlayerCondition)
        const sick = typeof PlayerCondition !== 'undefined' && !PlayerCondition.isAnimal() ? [0, 0.004, 0.011, 0.02][PlayerCondition.tier] || 0 : 0;
        this._run = ((this._run || 0) + dt * (24 + Math.min(40, Math.abs(app.speed || 0)) * 0.5)) % 628.318;
        const cs = 0.35 + 0.65 * Comfort.shake();
        let dx = 0, dy = Math.sin(this._run * 1.7) * sick, dz = 0, rx = 0, rz = Math.sin(this._run) * sick * 0.9, ry = 0;
        if (R) {
          const k = Math.exp(-R.t * 6) * R.amp * cs, f = R.t * (88 - 30 * Math.min(1, R.t)), hit = R.amp * cs * Math.sin(Math.min(1, R.t / 0.13) * Math.PI) * 0.2;
          const sy = Math.sin(app.heading), cy = Math.cos(app.heading), fw = R.nx * sy + R.nz * cy, sd = R.nx * cy - R.nz * sy;
          dx = R.nx * hit - R.nz * Math.sin(f) * k * 0.05; dz = R.nz * hit + R.nx * Math.sin(f) * k * 0.05; dy += Math.abs(Math.sin(f * 0.8)) * k * 0.08;
          // hit on the nose it dips and bucks; hit on the side it is slapped over
          const buck = Math.exp(-R.t * 5) * Math.sin(R.t * 19) * R.amp * cs;
          rx = -fw * buck * 0.13 + Math.sin(f * 1.1) * k * 0.022; rz += -sd * buck * 0.16 + Math.sin(f * 0.9 + 1) * k * 0.03; ry = Math.sin(f * 0.7) * k * 0.014;
        }
        if (dx || dy || dz || rx || rz) this._lay(root, dx, dy, dz, rx, rz, ry);
      },
      // Takes the shake back off, after drawing.
      restore() {
        for (let i = this._on.length - 1; i >= 0; i--) { const [o, x, y, z, a, b, c] = this._on[i]; o.position.set(x, y, z); o.rotation.set(a, b, c); }   // last laid, first off
        this._on.length = 0;
      }
    };

    // MonsterWounds: how a monster looks beaten, step by step, where it was hit. It keeps where on the skin each hard
    // hit landed (in the body's own axes), and everything comes from those places:
    //   lost   under 18%  dents and scratches only
    //          18%        a thin wisp from the worst place, now and then
    //          38%        grey smoke that trails behind it; a torn panel hangs there and swings; soot spreads
    //          62%        dark smoke, a second panel, sparks where they drag, and it sags toward its bad side
    //          80%        black smoke with fire in it, and it limps
    // The state is one object on the monster (b.wounds), so it goes with the monster. The Titan is ice: none of this.
    const MonsterWounds = {
      STEPS: { wisp: 0.18, smoke: 0.38, dark: 0.62, fire: 0.8 },
      lost(b) { return b && b.maxHp > 0 ? 1 - Math.max(0, b.hp) / b.maxHp : 0; },
      _ok(b) { return !!(b && b.mesh && b.mesh.userData && b.mesh.userData.chassis && !b.practice && !(b.spec && b.spec.isFinal)); },
      // A hard hit at a world point; share: the part of its health it cost.
      mark(b, at, share) {
        if (!this._ok(b)) return;
        const W = b.wounds || (b.wounds = { list: [], bits: [], clock: 0, time: 0, sag: 0, step: 0 }), ch = b.mesh.userData.chassis;
        ch.updateMatrixWorld(true);
        const p = new THREE.Vector3(at.x, at.y, at.z); ch.worldToLocal(p);
        const near = W.list.find((w) => w.p.distanceToSquared(p) < 0.8);
        if (near) { near.k += share; near.p.lerp(p, 0.3); }
        else { W.list.push({ p, k: share, skin: at.skin || null }); if (W.list.length > 4) { W.list.sort((a, c) => c.k - a.k); W.list.length = 4; } }
        W.list.sort((a, c) => c.k - a.k);
        const lost = this.lost(b);
        BodySkin.grime(ch, Math.max(0, Math.min(0.9, (lost - 0.3) * 1.2)));
        if (lost >= this.STEPS.smoke && W.bits.length < 1) this._hang(b, W, W.list[0]);
        if (lost >= this.STEPS.dark && W.bits.length < 2) this._hang(b, W, W.list[1] || W.list[0]);
      },
      // A torn panel, still held by one edge.
      _hang(b, W, w) {
        const ud = b.mesh.userData, ch = ud.chassis, out = w.p.x >= 0 ? 1 : -1;
        const g = new THREE.PlaneGeometry(0.62, 0.5, 4, 3), P = g.attributes.position;
        for (let i = 0; i < P.count; i++) {   // hangs down from its hinge, bent, with a ragged lower edge
          const x = P.getX(i), y = P.getY(i) - 0.25, e = (y < -0.45 ? 0.12 * Math.sin(x * 23 + 1) : 0);
          P.setXYZ(i, x * (1 + y * 0.35), y + e, 0.16 * y * y * 4 * 0.35 + 0.05 * Math.sin(x * 9));
        }
        g.computeVertexNormals();
        // it wears the skin it was torn from: a small patch of the body's own picture round the place that was hit
        const map = w.skin && w.skin.map, U = g.attributes.uv;
        if (map) for (let i = 0; i < U.count; i++) U.setXY(i, w.skin.u + (U.getX(i) - 0.5) * 0.05, w.skin.v + (U.getY(i) - 0.5) * 0.05);
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: map || null, color: map ? 0xcfcfcf : ud.primaryHex || 0x64748b, metalness: 0.45, roughness: 0.55, side: THREE.DoubleSide })); m.castShadow = true;
        const piv = new THREE.Group(); piv.position.copy(w.p); piv.position.x += out * 0.05; piv.rotation.y = Math.abs(w.p.x) > 0.5 ? out * Math.PI / 2 : (w.p.z < 0 ? Math.PI : 0);
        piv.add(m); ch.add(piv);
        W.bits.push({ piv, m, a: 0.5, v: 0, w });
        FXPool.spawnMetalDebris(b.x, 1.6, b.z, ud.primaryHex, ud.accentHex, 6);
      },
      update(b, dt) {
        const W = this._ok(b) ? b.wounds : null, S = this.STEPS;
        if (!W || !W.list.length) return;
        const lost = this.lost(b), ch = b.mesh.userData.chassis, v = Math.abs(b.curSpd || 0), v3 = this._v || (this._v = new THREE.Vector3());
        W.time = (W.time + dt) % 1000;
        // the panels swing back with the speed and flap
        for (const q of W.bits) {
          const want = 0.12 + Math.min(1.15, v * 0.03) + Math.sin(W.time * 21 + q.w.p.z * 5) * Math.min(0.16, v * 0.005);
          q.v += ((want - q.a) * 90 - q.v * 7) * dt; q.a += q.v * dt; q.m.rotation.x = -q.a;
        }
        if (lost < S.wisp) return;
        W.clock -= dt;
        if (W.clock > 0) return;
        const far = Math.hypot(b.x - app.px, b.z - app.pz) > 90, step = lost < S.smoke ? 0 : lost < S.dark ? 1 : lost < S.fire ? 2 : 3;
        W.clock = [0.2, 0.1, 0.065, 0.05][step] * (far ? 2.5 : 1);
        W.n = (W.n || 0) + 1;
        const w = W.list[step >= 2 && W.n % 3 === 0 && W.list[1] ? 1 : 0];
        // badly hurt, it smokes from its engine at the back of the roof as well
        const K = ch.userData.skin && ch.userData.skin.box;
        if (step >= 2 && K && W.n % 2) v3.set((K.min.x + K.max.x) / 2 + w.p.x * 0.3, K.min.y + (K.max.y - K.min.y) * 0.78, K.min.z + (K.max.z - K.min.z) * 0.1); else v3.copy(w.p);
        ch.localToWorld(v3);
        const drift = 0.62 * v, vx = Math.sin(b.yaw) * drift, vz = Math.cos(b.yaw) * drift, y = Math.max(1.1, v3.y + 0.3);
        const L = [[0xe2e6ec, 0.55, 0.75, 1.0], [0x9aa1ab, 0.75, 1.15, 1.3], [0x4a5059, 0.9, 1.45, 1.5], [0x1c2025, 0.82, 1.6, 1.6]][step];
        FXPool.spawnDamageSmoke(v3.x, y, v3.z, L[0], false, { alpha: L[1], size: L[2], life: L[3], vx, vz, vy: 4.4, spread: 0.4 });
        if (step === 3) {
          FXPool.spawnDamageSmoke(v3.x, y - 0.1, v3.z, W.n % 2 ? 0xff8a2a : 0xffc04d, false, { alpha: 0.85, size: 0.42, life: 0.26, vx: vx * 2.2, vz: vz * 2.2, vy: 2.8, spread: 0.35 });
          if (W.n % 7 === 0) SparkFX.burst(v3.x, y, v3.z, 0xffb347, 5, 5, { up: 0.9, hot: 3.2 });
        } else if (step === 2 && W.n % 11 === 0 && v > 8) SparkFX.burst(v3.x, Math.max(0.3, y - 0.8), v3.z, 0xffc46b, 7, 7, { up: 0.3, dirX: -Math.sin(b.yaw), dirZ: -Math.cos(b.yaw), spread: 0.6, hot: 3.4 });
      },
      // For the drawing only (ImpactFeel lays it on and takes it off): it sags toward its bad side, and late it limps.
      lay(b, dt) {
        const W = this._ok(b) ? b.wounds : null;
        if (!W || b.defeated || !W.list.length || typeof app === 'undefined' || app.mode !== 'driving') return;
        const lost = this.lost(b), k = Math.max(0, Math.min(1, (lost - 0.5) / 0.4)), side = W.list.reduce((s, w) => s + w.p.x * w.k, 0) >= 0 ? 1 : -1;
        W.sag += (k * side - W.sag) * followK(2, dt);
        if (Math.abs(W.sag) < 0.01) return;
        const v = Math.abs(b.curSpd || 0);
        W.step = (W.step + dt * (3 + v * 0.22)) % 6.2832;
        const limp = lost > this.STEPS.fire ? Math.pow(Math.max(0, Math.sin(W.step)), 3) * Math.min(1, v / 10) : 0;
        ImpactFeel._lay(b.mesh, 0, -0.05 * k + limp * 0.09, 0, 0.022 * k - limp * 0.02, -W.sag * 0.055 - limp * 0.025 * side, 0);
      }
    };

    // RideDamage: the player's own vehicle takes the hit it gives. Every knock (the monster, traffic, a
    // wall, a weapon) dents it where it was struck, throws off flecks of its paint, and shakes it; hearts are a
    // separate matter (PhysicsArena). A car or a bike shows dents and scratched metal that stay for the run and
    // are partly hammered out by a heart; an animal has no panels: the blow ripples through its flesh.
    const RideDamage = {
      _last: -1,
      take(x, z, nx, nz, sev, ram) {
        const m = typeof mountMeshes !== 'undefined' && mountMeshes[app.mountId], ud = m && m.userData;
        if (!ud) return;
        ImpactFeel.jolt(nx, nz, 0.35 + sev * 0.45);
        // one blow can be reported twice in a frame (the ram, then the heart it cost)
        const t = app.elapsedSec || 0;
        if (this._last >= 0 && t >= this._last && t - this._last < 0.06) return;
        this._last = t;
        const metal = app.mountId === 'car' || app.mountId === 'bike';
        BodySkin.strike(m, x, app.py + 0.8, z, nx, nz, metal ? 0.018 * sev : 0.034 * sev, ram ? 0.8 : 0.5);
        if (!metal) return;
        const lost = 1 - app.hearts / Math.max(1, app.maxHearts);
        CrumpleEngine.deformVehicle(m, x, z, sev, lost, { x: nx, z: nz });
        BodySkin.grime(m, Math.min(1, 0.12 * ud.crumpleCount + lost * 0.6));
        FXPool.spawnMetalDebris(app.px - nx * 1.2, app.py + 0.9, app.pz - nz * 1.2, ud.primaryHex || 0xdc2626, 0xdbeafe, Math.round(3 + sev * 4), { x: nx * 0.6 + nz * 0.8, z: nz * 0.6 - nx * 0.8 });
      },
      // k: how much of the damage is put right (1: as new, at the start of a run).
      mend(k) {
        if (typeof mountMeshes === 'undefined') return;
        this._last = -1;
        ['car', 'bike'].forEach((id) => {
          const m = mountMeshes[id];
          if (!m) return;
          if (k >= 1) resetDeformableGroup(m); else { CrumpleEngine.repair(m, k); m.userData.crumpleCount = Math.round((m.userData.crumpleCount || 0) * (1 - k)); }
          BodySkin.grime(m, Math.min(1, 0.12 * (m.userData.crumpleCount || 0)));
        });
        if (k >= 1) ['hippo', 'dino'].forEach((id) => BodySkin.still(mountMeshes[id]));
      },
      update(dt) { const m = typeof mountMeshes !== 'undefined' && mountMeshes[app.mountId]; if (m) BodySkin.update(m, dt); }
    };

    // Impact: what a collision is, worked out once from its physics and used by everything that sounds or shows it.
    //   h = { x, y, z, nx, nz,   where, and the contact normal (from the other body toward the first)
    //         vn, vt,            closing speed along the normal and sliding speed along the surface, m/s
    //         m1, m2,            masses in the game's units (the bike is 1); no m2: a wall, something that does not move
    //         a, b,              what the two are made of: 'metal', 'soft' (no panels), 'stone', 'wood', 'light'
    //         boost,             how much more a charged hit carries (super dash, a critical)
    //         key, gap, fx }     no more than one for this key every gap seconds; fx: false for the sound alone
    // With the reduced mass mu = m1 m2 / (m1 + m2):
    //   energy  E = mu vn^2 / 2   how loud it is and whether anything gives way
    //   impulse J = mu vn         how much weight is in it
    //   vn                        how hard the contact is: a slow one is a dull thud, a fast one rings and is bright
    //   E over E_YIELD            sheet metal buckles: the crumple, deeper and longer with the energy left over
    //   E over E_BREAK            glass and trim come off
    const Impact = {
      E_YIELD: 60, E_BREAK: 240, _last: {},
      ride() { const m = MOUNTS[app.mountId] || {}; return { m: m.massFactor || 1, mat: (app.mountId === 'hippo' || app.mountId === 'dino') ? 'soft' : 'metal' }; },
      of(h) {
        const c01 = (v) => Math.max(0, Math.min(1, v));
        const m1 = Math.max(0.2, h.m1 || 1), wall = !(h.m2 > 0), m2 = wall ? Infinity : h.m2;
        const mu = wall ? m1 : m1 * m2 / (m1 + m2), M = wall ? m1 * 1.6 : Math.max(m1, m2);
        const vn = Math.max(0, h.vn || 0), vt = Math.max(0, h.vt || 0);
        const E = 0.5 * mu * vn * vn * (h.boost || 1), J = mu * vn * Math.sqrt(h.boost || 1);
        const k = c01((Math.log10(E + 1) - 0.8) / 2.4);
        const a = h.a || 'metal', b = h.b || 'metal', metal = a === 'metal' || b === 'metal', light = a === 'light' || b === 'light';
        const hard = (m) => m === 'metal' || m === 'stone' || m === 'light';
        const contact = (hard(a) && hard(b)) ? 'metal' : (a === 'wood' || b === 'wood') ? 'wood' : 'soft';
        // how much steel there is to ring, and it only rings if the contact is quick
        const steel = (a === 'metal' && b === 'metal') ? 1 : (metal && contact === 'metal') ? 0.75 : metal ? 0.3 : 0;
        const ring = steel * (0.3 + 0.7 * Math.pow(c01((vn - 2.5) / 20), 0.75)) * (light ? 0.6 : 1);
        const crumple = metal && !light ? Math.pow(c01((E - this.E_YIELD) / 800), 0.55) : 0;
        const tl = Math.hypot(h.tx || 0, h.tz || 0) || 1;
        return {
          E, J, k, mu, M, vn, vt, a, b, contact, ring, crumple,
          thud: (0.85 + 0.75 * c01(J / 34)) * (light ? 0.35 : 1),
          weight: light ? 0 : c01((J - 6) / 14),   // the blow itself, from a firm knock up
          pitch: Math.max(0.74, Math.min(1.08, Math.pow(M, -0.22))),
          bright: 500 * Math.pow(Math.max(1, vn) / 4, 1.5),
          body: metal && !light ? 0.5 * c01((k - 0.3) / 0.35) : 0,
          debris: metal && !light ? Math.pow(c01((E - this.E_BREAK) / 900), 0.6) : 0,
          slam: J > 18 || E > 200,
          scrape: metal && vt > 8 ? c01((vt - 8) / 30) * c01(vt / (vn * 3 + 1)) : 0,
          glance: vt / (vn + vt + 0.001),
          gain: 0.14 + 0.66 * Math.pow(k, 1.25),
          mag: 0.25 + 1.45 * k,
          x: h.x, y: h.y === undefined ? 1.0 : h.y, z: h.z, nx: h.nx || 0, nz: h.nz || 0, tx: (h.tx || 0) / tl, tz: (h.tz || 0) / tl,
          at: h.x === undefined ? null : { x: h.x, z: h.z }
        };
      },
      hit(h) {
        if (h.key) {
          const now = FeelFX.time, dt = now - (this._last[h.key] === undefined ? -1e9 : this._last[h.key]);
          if (dt >= 0 && dt < (h.gap || 0.2)) return null;
          this._last[h.key] = now;
        }
        const p = this.of(h);
        SoundStudio.playImpact(p);
        if (h.fx !== false && p.at) this.fx(p);
        return p;
      },
      // What is seen follows from the same numbers: sparks where steel met something hard, leaving along the surface
      // the faster the harder it hit; dust where something heavy landed on stone, wood or a body; scrap where metal gave way.
      fx(p) {
        if (p.ring > 0.04) {
          const hot = p.vn > 24, n = Math.round(5 + 70 * p.ring * p.k), sp = 6 + p.vn * 0.5;
          SparkFX.burst(p.x, p.y, p.z, hot ? 0xfff1c2 : 0xffb347, n, sp, { up: 0.3, dirX: p.nx * 0.7 + p.tx * 1.3 * p.glance, dirZ: p.nz * 0.7 + p.tz * 1.3 * p.glance, spread: 0.75, hot: 3 + 2.6 * p.k });
          if (p.k > 0.5) SparkFX.flare(p.x, p.y, p.z, 0xfff1c2, 1 + 2.4 * p.k, 1.2, 0.05 + 0.05 * p.k);
        }
        if (p.contact !== 'metal' || p.b === 'stone') {
          const puffs = Math.min(5, Math.round(p.J / 7));
          for (let i = 0; i < puffs; i++) FXPool.spawnDamageSmoke(p.x - p.nx * 0.4, 0.4 + i * 0.25, p.z - p.nz * 0.4, p.b === 'wood' ? 0x8a7a5c : 0xb8b2a6, p.k < 0.45);
          if (p.k > 0.3) FXPool.spawnShockwave(p.x, 0.15, p.z, 0xe7e0d2, 1.5 + 5 * Math.sqrt(p.k));
        }
        if (p.crumple > 0.12 && p.a === 'metal') {
          const ud = typeof mountMeshes !== 'undefined' && mountMeshes[app.mountId] && mountMeshes[app.mountId].userData;
          FXPool.spawnMetalDebris(p.x, p.y, p.z, (ud && ud.primaryHex) || 0x9ca3af, 0xdbeafe, Math.round(2 + 14 * p.crumple), { x: p.nx, z: p.nz });
        }
      }
    };

