    // ---------------------------------------------------------------------------------------
    // ImpactFeel: the extra punch of a ram, without freezing the game.
    // A clean ram makes the monster shudder and recoil for a moment (only the monster: the
    // world keeps running, so there is no stutter), and every link of a combo hits harder
    // than the last: a deeper punch, a rising "ding", a bigger ring in the combo's colour,
    // a stronger camera kick and a longer buzz. Grind ticks give a small shudder each.
    const ImpactFeel = {
      shake: null, off: null,
      TIER: [0xfde047, 0xfde047, 0xfde047, 0xfb923c, 0xfb923c, 0xf43f5e, 0xe879f9],
      ram(b, x, z, ux, uz, count, isSuper, dmg) {
        if (!b || !b.mesh) return;
        const c = Math.max(1, Math.min(6, count || 1));
        const big = Math.min(1, (dmg || 20) / 60);
        // the monster: a hard shudder and a recoil away from the hit
        this.shake = { b, t: 0, dur: 0.16 + 0.025 * c + (isSuper ? 0.08 : 0), amp: 0.28 + 0.07 * c + big * 0.2 + (isSuper ? 0.25 : 0), ux: -ux, uz: -uz };
        // sound: the punch deepens and a ding climbs with each link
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
        FeelFX.vibrate(c >= 4 ? [0, 60, 25, 50 + c * 10] : [0, 40 + c * 8]);
      },
      tick(b, x, z, ux, uz, n) {
        if (!b || !b.mesh) return;
        if (!this.shake || this.shake.t > this.shake.dur * 0.6) this.shake = { b, t: 0, dur: 0.09, amp: 0.12 + 0.02 * n, ux: -ux, uz: -uz };
      },
      // Called once per frame after everything has moved, before drawing.
      update(dt) {
        const s = this.shake;
        // undo last frame's offset if the monster's own update has not already re-placed it
        if (this.off && this.off.b.mesh) {
          const m = this.off.b.mesh.position;
          if (Math.abs(m.x - this.off.x) < 1e-6 && Math.abs(m.z - this.off.z) < 1e-6) { m.x -= this.off.dx; m.y -= this.off.dy; m.z -= this.off.dz; }
          this.off = null;
        }
        if (!s || !s.b.mesh) return;
        s.t += dt;
        if (s.t >= s.dur) { this.shake = null; return; }
        const k = 1 - s.t / s.dur, a = s.amp * k * k;
        // recoil peaks at the start, plus a fast rattle across it
        const rec = s.amp * 1.6 * Math.sin(Math.min(1, s.t / s.dur * 1.4) * Math.PI) * k;
        const r = Math.sin(s.t * 95) * a, q = Math.cos(s.t * 71) * a;
        const dx = s.ux * rec + (-s.uz) * r, dz = s.uz * rec + s.ux * r, dy = Math.abs(q) * 0.4;
        const m = s.b.mesh.position;
        m.x += dx; m.y += dy; m.z += dz;
        this.off = { b: s.b, dx, dy, dz, x: m.x, z: m.z };
      }
    };
