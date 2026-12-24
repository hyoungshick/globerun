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
        // sound: on top of the crash (SoundStudio.playHeavyMetalCrash) the punch deepens and a ding climbs with each link
        if (typeof SfxBank !== 'undefined') {
          SfxBank.play('punch_heavy_' + (c % 3), { gain: 0.55 + 0.06 * c, rate: 1.05 - 0.05 * c, rateVar: 0.04 });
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
        this.shake = { b, t: 0, dur: 0.34 + 0.2 * k, amp: 0.2 + 0.24 * k, ux: -ux, uz: -uz };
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
        const s = this.shake;
        if (s && (!s.b.mesh || (s.t += dt) >= s.dur)) this.shake = null;
        else if (s) {
          // The recoil comes first; the rattle across it slows and fades (metal ringing down).
          const u = s.t / s.dur, k = (1 - u) * (1 - u), f = s.t * (92 - 38 * u);
          const rec = s.amp * 1.5 * Math.sin(Math.min(1, u * 2.2) * Math.PI) * (1 - u), r = Math.sin(f) * s.amp * k * 0.55, q = Math.sin(f * 0.77 + 1) * k * s.amp;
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
        for (const [o, x, y, z, a, b, c] of this._on) { o.position.set(x, y, z); o.rotation.set(a, b, c); }
        this._on.length = 0;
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
