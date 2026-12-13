    // ---------------------------------------------------------------------------------------
    // ExhaustFX: exhaust flames for the player's car and the monsters.
    // A flame is two open cones that start at the nozzle and point backwards: a soft outer
    // plume and a hot inner core, both additive with a gradient that is white-hot at the
    // nozzle, coloured in the middle and fades out at the tip. Each flame follows a "target"
    // (0 = off, 1 = full boost) read every frame from the material its owner already drives,
    // so the old code that sets those opacities keeps working. The flame grows out of the
    // nozzle and dies back into it instead of popping on and off, and its length flickers.
    const ExhaustFX = {
      list: new Set(), tex: {}, mats: {},
      PAL: {
        // [hot core, plume, tip] colours
        fire: ['#fff7d6', '#ffb347', '#ff4d1a'],
        blue: ['#f0fbff', '#7dd3fc', '#2563eb'],
        gold: ['#fffbe6', '#fde047', '#f97316'],
        violet: ['#faf5ff', '#c4b5fd', '#7c3aed']
      },
      _tex(pal) {
        if (this.tex[pal]) return this.tex[pal];
        const c = document.createElement('canvas'); c.width = 8; c.height = 128;
        const g = c.getContext('2d'), P = this.PAL[pal];
        // v = 0 at the nozzle, 1 at the tip
        const gr = g.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0, P[0]); gr.addColorStop(0.18, P[0]); gr.addColorStop(0.42, P[1]); gr.addColorStop(0.78, P[2]); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
        // alpha: full at the nozzle, gone at the tip
        const id = g.getImageData(0, 0, 8, 128);
        for (let y = 0; y < 128; y++) { const a = Math.pow(1 - y / 127, 1.4); for (let x = 0; x < 8; x++) id.data[(y * 8 + x) * 4 + 3] = Math.round(id.data[(y * 8 + x) * 4 + 3] * a); }
        g.putImageData(id, 0, 0);
        const t = new THREE.CanvasTexture(c);
        return (this.tex[pal] = t);
      },
      _mat(pal, core) {
        const k = pal + (core ? 'c' : '');
        if (this.mats[k]) return this.mats[k];
        return (this.mats[k] = new THREE.MeshBasicMaterial({ map: this._tex(pal), transparent: true, opacity: core ? 0.85 : 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      },
      // Cone with its base at the origin and the tip at z = -1, uv.v 0 at the base and 1 at the tip.
      _geo() {
        if (this.geo) return this.geo;
        const g = new THREE.CylinderGeometry(0, 1, 1, 14, 4, true);   // tip at +y, base at -y
        const pos = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < pos.count; i++) uv.setY(i, 0.5 - pos.getY(i));
        uv.needsUpdate = true;
        g.rotateX(-Math.PI / 2);   // +y (tip) -> -z
        g.translate(0, 0, -0.5);   // base at z = 0
        g.computeBoundingSphere();
        return (this.geo = g);
      },
      // r, len: size at full strength; target(): 0..1 each frame.
      make(r, len, pal, target) {
        const grp = new THREE.Group();
        const outer = new THREE.Mesh(this._geo(), this._mat(pal, false));
        const core = new THREE.Mesh(this._geo(), this._mat(pal, true));
        outer.scale.set(r, r, len); core.scale.set(r * 0.5, r * 0.5, len * 0.55);
        outer.renderOrder = core.renderOrder = 3;
        outer.frustumCulled = core.frustumCulled = false;
        grp.add(outer, core);
        grp.visible = false;
        grp.userData.fx = { r, len, target, cur: 0, seed: Math.random() * 100, off: 0, outer, core };
        this.list.add(grp);
        return grp;
      },
      _inScene(o) { while (o.parent) o = o.parent; return o.isScene; },
      tick(dt) {
        const now = performance.now() * 0.001;
        this.list.forEach((g) => {
          const f = g.userData.fx;
          if (!this._inScene(g)) { if ((f.off += dt) > 20) this.list.delete(g); return; }
          f.off = 0;
          let t = 0; try { t = Math.max(0, Math.min(1.2, f.target() || 0)); } catch (e) { t = 0; }
          // Lights fast, dies back a little slower.
          f.cur += (t - f.cur) * Math.min(1, dt * (t > f.cur ? 16 : 7));
          if (f.cur < 0.03) { g.visible = false; return; }
          g.visible = true;
          const s = f.seed;
          const n = 0.5 + 0.28 * Math.sin(now * 43 + s) + 0.16 * Math.sin(now * 71 + s * 1.7) + 0.06 * (Math.random() - 0.5) * 2;
          const k = f.cur, L = f.len * k * (0.7 + 0.45 * n), R = f.r * (0.55 + 0.45 * k) * (0.92 + 0.12 * n);
          f.outer.scale.set(R, R, Math.max(0.01, L));
          f.core.scale.set(R * 0.48, R * 0.48, Math.max(0.01, L * (0.45 + 0.15 * n)));
          f.outer.rotation.z = now * 9 + s;   // the plume's facets turn, so it never reads as a solid cone
        });
      }
    };
