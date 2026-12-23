    // =====================================================================================
    // PEOPLE AND ANIMALS: their bodies and how they move.
    //   BodyShape : smooth skins drawn over a spine, on top of LifeShape's coloured, merged parts
    //   Creatures : kangaroo, camel, horse and cow, each built round its own joints (hip, knee, foot, neck,
    //               tail) and moved by the gait it really has: a hop, a pace, a walk
    //   People    : the shapes PedFactory dresses, and the walk, the run and what people do standing still
    // A stride is as long as the legs reach while a foot is down, and the pace comes from the speed, so feet
    // do not slide. Parts are shared per kind, so the InstanceMirror draws a street of them in a few calls.
    // =====================================================================================
    class BodyShape extends LifeShape {
      // A skin over a spine in the plane of travel: path points [y, z, half width, half depth, x], rounded off
      // at both ends. paint(k along 0..1, angle) gives the colour there; angle 0 is the right side, PI/2 the
      // top of a body that lies along z (the front of one that stands).
      tube(path, paint, seg = 10) {
        const P = path.map(([y, z, rx, rn, x]) => ({ y, z, rx, rn: rn === undefined ? rx : rn, x: x || 0 })), n = P.length, pos = [], idx = [], col = [];
        const color = new THREE.Color(), put = (x, y, z, k, a) => { pos.push(x, y, z); color.setHex(typeof paint === 'function' ? paint(k, a) : paint); col.push(color.r, color.g, color.b); };
        const dir = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b.y - a.y, b.z - a.z) || 1; return [(b.y - a.y) / l, (b.z - a.z) / l]; };
        const rings = [];
        const ring = (q, dy, dz, ty, tz, s, k) => { rings.push(pos.length / 3); for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, u = Math.cos(a) * q.rx * s, v = Math.sin(a) * q.rn * s; put(q.x + u, q.y + dy + tz * v, q.z + dz - ty * v, k, a); } };
        const cap = (i, sign) => { const q = P[i], [ty, tz] = dir(i), r = Math.min(q.rx, q.rn) * 0.75; return [[0.55, 0.84], [0.92, 0.42]].map(([o, s]) => [q, ty * r * o * sign, tz * r * o * sign, ty, tz, s, i ? 1 : 0]); };
        const c0 = cap(0, -1).reverse(), c1 = cap(n - 1, 1);
        c0.forEach((c) => ring(...c)); P.forEach((q, i) => { const [ty, tz] = dir(i); ring(q, 0, 0, ty, tz, 1, i / (n - 1)); }); c1.forEach((c) => ring(...c));
        for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = rings[i] + j, b = rings[i] + (j + 1) % seg, c = rings[i + 1] + j, d = rings[i + 1] + (j + 1) % seg; idx.push(a, c, b, b, c, d); }
        const end = (r, flip) => { const m = pos.length / 3; let y = 0, z = 0, x = 0; for (let j = 0; j < seg; j++) { x += pos[(r + j) * 3] / seg; y += pos[(r + j) * 3 + 1] / seg; z += pos[(r + j) * 3 + 2] / seg; } put(x, y, z, flip ? 1 : 0, 0); for (let j = 0; j < seg; j++) { const a = r + j, b = r + (j + 1) % seg; if (flip) idx.push(a, m, b); else idx.push(a, b, m); } };
        end(rings[0], false); end(rings[rings.length - 1], true);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const nm = g.attributes.normal;
        // outward normals, whichever way the spine runs
        let out = 0; const mid = Math.floor(rings.length / 2), r0 = rings[mid]; for (let j = 0; j < seg; j++) out += nm.getX(r0 + j) * Math.cos(j / seg * Math.PI * 2);
        const s = out < 0 ? -1 : 1;
        for (let i = 0; i < idx.length; i += 3) { const t = s < 0 ? [idx[i], idx[i + 2], idx[i + 1]] : [idx[i], idx[i + 1], idx[i + 2]]; t.forEach((v) => { this.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); this.n.push(nm.getX(v) * s, nm.getY(v) * s, nm.getZ(v) * s); this.c.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2]); this.f.push(0); }); }
        g.dispose();
        return this;
      }
      // Colours are picked as they look on a screen; the light works on them in linear, where they would wash out.
      geometry(uv) { this.c = this.c.map((v) => (v >= 1 ? 1 : Math.pow(v, 2))); return super.geometry(uv); }
      ball(hex, x, y, z, rx, ry = rx, rz = rx, w = 9, h = 7) { return this.add(new THREE.SphereGeometry(1, w, h), hex, x, y, z, 0, 0, 0, rx, ry, rz); }
      eyes(x, y, z, r, lid) { [1, -1].forEach((s) => { this.ball(0x17120f, s * x, y, z, r * 0.7, r, r, 7, 5); this.ball(0xffffff, s * (x + r * 0.42), y + r * 0.42, z + r * 0.5, r * 0.26, r * 0.26, r * 0.26, 4, 3); if (lid) this.ball(lid, s * x, y + r * 0.75, z - r * 0.25, r * 0.85, r * 0.55, r * 1.1, 7, 4); }); return this; }
    }

    const Creatures = {
      _g: {}, _m: null,
      _mat(tint) { return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, color: tint || 0xffffff }); },
      // Shapes are made once and stay: a city's disposal drops only their GPU copies.
      _geo(kind, make) { return this._g[kind] || (this._g[kind] = make()); },
      _part(parent, geo, mat, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); parent.add(g); return g; },

      // { g, rig, legs } : legs keeps the shape CityTraffic.animate looks for.
      build(kind, i = 0) {
        const mat = this._mat({ kangaroo: [0xffffff, 0xffe2cc, 0xe8ecf2], camel: [0xffffff, 0xf3dcc0, 0xfff3df], horse: [0xffffff, 0xd9c6b8, 0xf5e6d8], cow: [0xffffff] }[kind][i % (kind === 'cow' ? 1 : 3)]);
        const g = new THREE.Group(), rig = kind === 'kangaroo' ? this._kangaroo(g, mat) : this._four(kind, g, mat);
        rig.kind = kind; rig.p = (i * 0.37) % 1;
        return { g, rig, legs: [{ pivot: rig.root, creature: rig }] };
      },

      _kangaroo(g, mat) {
        const back = 0xb5713f, side = 0xc98a55, belly = 0xf0d9b8, dark = 0x5b3520, ear = 0xeab7a0;
        const coat = (k, a) => (Math.sin(a) > 0.35 ? back : (Math.sin(a) < -0.45 ? belly : side));
        const G = this._geo('kangaroo', () => ({
          body: new BodyShape().tube([[-0.1, -0.27, 0.12, 0.13], [0.0, -0.18, 0.21, 0.22], [0.13, -0.05, 0.235, 0.235], [0.28, 0.08, 0.2, 0.2], [0.43, 0.18, 0.165, 0.165], [0.57, 0.25, 0.13, 0.125], [0.7, 0.3, 0.09, 0.09], [0.79, 0.33, 0.075, 0.075]], coat, 12).geometry(true),
          head: new BodyShape().tube([[0.03, -0.08, 0.06, 0.065], [0.055, -0.01, 0.088, 0.092], [0.05, 0.06, 0.082, 0.084], [0.02, 0.15, 0.056, 0.058], [0.0, 0.23, 0.044, 0.045], [-0.005, 0.27, 0.034, 0.036]], (k, a) => (Math.sin(a) < -0.3 ? belly : (k > 0.86 ? dark : side)), 10).ball(0x1c1410, 0, 0.012, 0.3, 0.024, 0.018, 0.018)
            .eyes(0.073, 0.075, 0.07, 0.022, back).tube([[0.1, -0.02, 0.03, 0.012, 0.055], [0.2, -0.045, 0.045, 0.014, 0.078], [0.31, -0.06, 0.03, 0.01, 0.092], [0.37, -0.062, 0.009, 0.006, 0.096]], (k, a) => (Math.sin(a) > 0 ? ear : back), 8).tube([[0.1, -0.02, 0.03, 0.012, -0.055], [0.2, -0.045, 0.045, 0.014, -0.078], [0.31, -0.06, 0.03, 0.01, -0.092], [0.37, -0.062, 0.009, 0.006, -0.096]], (k, a) => (Math.sin(a) > 0 ? ear : back), 8).geometry(true),
          tail1: new BodyShape().tube([[0.02, 0.08, 0.115, 0.12], [-0.02, -0.1, 0.1, 0.1], [-0.06, -0.3, 0.076, 0.076], [-0.08, -0.5, 0.06, 0.06]], coat, 9).geometry(true),
          tail2: new BodyShape().tube([[0, 0.02, 0.06, 0.06], [-0.02, -0.18, 0.05, 0.05], [-0.01, -0.38, 0.036, 0.036], [0.02, -0.56, 0.02, 0.02]], (k) => (k > 0.6 ? dark : back), 8).geometry(true),
          thigh: new BodyShape().tube([[0.06, -0.05, 0.075, 0.15], [-0.05, 0.02, 0.098, 0.165], [-0.17, 0.11, 0.075, 0.115], [-0.28, 0.2, 0.05, 0.062]], side, 10).geometry(true),
          shin: new BodyShape().tube([[0.01, 0.0, 0.05, 0.058], [-0.12, -0.08, 0.042, 0.046], [-0.25, -0.17, 0.031, 0.032], [-0.36, -0.25, 0.034, 0.034]], (k) => (k > 0.75 ? dark : side), 8).geometry(true),
          foot: new BodyShape().tube([[0.0, -0.03, 0.036, 0.034], [-0.035, 0.08, 0.042, 0.03], [-0.055, 0.24, 0.046, 0.024], [-0.062, 0.38, 0.034, 0.018], [-0.062, 0.45, 0.014, 0.012]], dark, 8).geometry(true),
          arm: new BodyShape().tube([[0.02, 0, 0.04, 0.045], [-0.1, 0.03, 0.034, 0.036], [-0.18, 0.08, 0.026, 0.027], [-0.23, 0.16, 0.022, 0.022], [-0.24, 0.21, 0.026, 0.018]], (k) => (k > 0.72 ? dark : side), 7).geometry(true)
        }));
        const root = new THREE.Group(); root.position.y = 0.78; g.add(root);
        const P = (par, geo, x, y, z) => this._part(par, geo, mat, x, y, z), body = P(root, G.body, 0, 0, 0), head = P(body, G.head, 0, 0.82, 0.36), tail1 = P(body, G.tail1, 0, -0.06, -0.3), tail2 = P(tail1, G.tail2, 0, -0.08, -0.5);
        const legs = [1, -1].map((s) => { const thigh = P(root, G.thigh, s * 0.17, 0, -0.08), shin = P(thigh, G.shin, s * 0.015, -0.27, 0.19), foot = P(shin, G.foot, 0, -0.36, -0.25); return { thigh, shin, foot }; });
        const arms = [1, -1].map((s) => P(body, G.arm, s * 0.13, 0.5, 0.27));
        return { root, body, head, tail1, tail2, legs, arms };
      },
      // The hop, as what each joint does at moments of one cycle: landing, sinking, pushing off, in the air.
      HOP: { at: [0, 0.16, 0.34, 0.52, 0.8, 1], down: 0.34,
        thigh: [-0.55, -0.1, 0.85, 0.5, -0.45, -0.55], shin: [-0.2, 0.32, -0.95, 0.42, 0.3, -0.2], foot: [0.12, -0.2, 0.75, 0.85, 0.1, 0.12],
        body: [0.3, 0.42, 0.02, 0.14, 0.34, 0.3], tail: [-0.28, -0.4, 0.42, 0.24, -0.1, -0.28], head: [-0.2, -0.32, 0.0, -0.1, -0.22, -0.2], y: [0, -0.17, 0.06, 0.03, 0.02, 0] },
      _key(track, p) { const T = this.HOP.at; let i = 0; while (i < T.length - 2 && p >= T[i + 1]) i++; const u = (p - T[i]) / (T[i + 1] - T[i]), e = u * u * (3 - 2 * u); return track[i] + (track[i + 1] - track[i]) * e; },
      _hop(r, v, dt) {
        const H = this.HOP, was = r.p;
        r.p = (r.p + dt * (1.35 + v * 0.055)) % 1;                       // faster is longer hops, hardly more of them
        const p = r.p, k = Math.min(1.25, 0.45 + v / 14), air = p > H.down ? (p - H.down) / (1 - H.down) : 0, K = (t) => this._key(t, p);
        r.root.position.y = 0.78 + K(H.y) + 4 * air * (1 - air) * 0.62 * k;
        r.body.rotation.x = K(H.body) * k; r.head.rotation.x = K(H.head) * k + 0.05;
        r.tail1.rotation.x = K(H.tail) * k; r.tail2.rotation.x = K(H.tail) * 0.9 * k + 0.12;
        r.legs.forEach((l, i) => { const o = i ? 0.04 : 0; l.thigh.rotation.x = (K(H.thigh) + o) * k; l.shin.rotation.x = K(H.shin) * k; l.foot.rotation.x = K(H.foot) * k - (air ? 0 : (l.thigh.rotation.x + l.shin.rotation.x) * 0.6); });
        r.arms.forEach((a, i) => { a.rotation.x = -0.25 + 0.4 * Math.sin(p * Math.PI * 2 + 0.6) * k; a.rotation.z = (i ? -1 : 1) * 0.12; });
        r.landed = was > p;                                              // this frame it touched down
      },

      // hip height H, how high the shoulder is over it, the lengths of the leg, and where the legs stand
      FOUR: {
        camel: { H: 1.42, up: 0.74, lo: 0.64, z: [0.62, -0.62], x: 0.24, reach: 0.36, duty: 0.62, phase: [0.08, 0.58, 0, 0.5], neck: [0.12, 0.78], nod: 0.09, sway: 0.05 },
        horse: { H: 1.08, up: 0.54, lo: 0.52, z: [0.52, -0.52], x: 0.19, reach: 0.42, duty: 0.6, phase: [0.25, 0.75, 0, 0.5], neck: [0.14, 0.6], nod: 0.08, sway: 0.02 },
        cow: { H: 0.9, up: 0.44, lo: 0.44, z: [0.58, -0.58], x: 0.24, reach: 0.34, duty: 0.66, phase: [0.25, 0.75, 0, 0.5], neck: [0.12, 0.74], nod: 0.06, sway: 0.03 }
      },
      _four(kind, g, mat) {
        const S = this.FOUR[kind], G = this._geo(kind, () => this['_' + kind]()), root = new THREE.Group(); root.position.y = S.H; g.add(root);
        const P = (par, geo, x, y, z) => this._part(par, geo, mat, x, y, z), body = P(root, G.body, 0, 0, 0), neck = P(body, G.neck, 0, S.neck[0], S.neck[1]), tail = P(body, G.tail, 0, 0.12, S.z[1] - 0.32);
        // left fore, right fore, left hind, right hind
        const legs = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([s, h], i) => { const up = P(root, h ? G.hind : G.fore, s * S.x, 0, S.z[h]), lo = P(up, G.shank, 0, -S.up, 0); return { up, lo, hind: !!h, ph: S.phase[i] }; });
        return { root, body, neck, tail, legs, S };
      },
      _legs(up, lo, r, c, hoof, socks) {
        return { fore: new BodyShape().tube([[0.12, 0, r * 1.5, r * 2.1], [-up * 0.35, 0.01, r * 1.25, r * 1.55], [-up * 0.75, 0, r * 0.85, r * 0.95], [-up, 0, r * 0.86, r * 0.9]], c, 9).geometry(true),
          hind: new BodyShape().tube([[0.16, 0.02, r * 1.7, r * 2.9], [-up * 0.3, 0.02, r * 1.5, r * 2.1], [-up * 0.72, -0.01, r * 0.9, r * 1.1], [-up, 0, r * 0.84, r * 0.92]], c, 9).geometry(true),
          shank: new BodyShape().tube([[0.01, 0, r * 0.84, r * 0.9], [-lo * 0.45, 0, r * 0.56, r * 0.6], [-lo * 0.84, 0, r * 0.62, r * 0.68]], socks || c, 8).tube([[-lo * 0.84, 0.01, r * 0.72, r * 0.8], [-lo * 0.97, 0.03, r * 0.95, r * 1.15]], hoof, 8).geometry(true) };
      },
      _camel() {
        const c = 0xd2a26a, d = 0xb98650, l = 0xe7c79a, S = this.FOUR.camel, coat = (k, a) => (Math.sin(a) > 0.55 ? d : (Math.sin(a) < -0.6 ? l : c)), red = 0xb4232f, gold = 0xf2b63c, blue = 0x1f5f8b;
        const body = new BodyShape().tube([[0.0, -0.98, 0.15, 0.2], [0.04, -0.8, 0.27, 0.34], [0.05, -0.42, 0.34, 0.42], [0.04, 0.05, 0.36, 0.43], [0.05, 0.5, 0.3, 0.39], [0.1, 0.8, 0.18, 0.26]], coat, 12)
          .ball(d, 0, 0.46, -0.06, 0.24, 0.36, 0.43, 14, 10);
        // a woven blanket laid over the back and the hump, stripe by stripe, and its tassels
        const top = (z) => Math.max(0.46, 0.46 + 0.36 * Math.sqrt(Math.max(0, 1 - Math.pow((z + 0.06) / 0.43, 2)))) + 0.025, side = (z) => { const t = top(z), w = t > 0.6 ? 0.25 : 0.2; return [[0.405, -0.1], [0.4, 0.16], [0.33, 0.38], [w, 0.4 + (t - 0.4) * 0.55], [w * 0.55, 0.4 + (t - 0.4) * 0.9], [0, t]]; };
        const rows = [red, red, gold, blue, blue, gold, red, red, gold, blue, blue, gold, red, red], z0 = -0.47, dz = 0.83 / rows.length;
        rows.forEach((h, k) => { const A = side(z0 + k * dz), B = side(z0 + (k + 1) * dz); [1, -1].forEach((s) => { for (let q = 0; q < 5; q++) { const a = [s * A[q][0], A[q][1], z0 + k * dz], b = [s * B[q][0], B[q][1], z0 + (k + 1) * dz], c2 = [s * B[q + 1][0], B[q + 1][1], z0 + (k + 1) * dz], e = [s * A[q + 1][0], A[q + 1][1], z0 + k * dz]; if (s > 0) body.quad(a, e, c2, b, q ? h : gold); else body.quad(a, b, c2, e, q ? h : gold); } body.ball(k % 2 ? gold : red, s * 0.405, -0.15, z0 + (k + 0.5) * dz, 0.02, 0.05, 0.02, 5, 4); }); });
        const neck = new BodyShape().tube([[-0.12, -0.1, 0.17, 0.2], [-0.12, 0.12, 0.13, 0.17], [0.0, 0.34, 0.105, 0.13], [0.26, 0.48, 0.088, 0.1], [0.54, 0.53, 0.08, 0.088], [0.74, 0.54, 0.084, 0.09]], coat, 10)
          .tube([[0.78, 0.47, 0.075, 0.085], [0.82, 0.57, 0.105, 0.115], [0.8, 0.7, 0.092, 0.098], [0.74, 0.84, 0.066, 0.068], [0.7, 0.95, 0.06, 0.055], [0.685, 1.0, 0.045, 0.04]], (k, a) => (Math.sin(a) < -0.3 ? l : c), 10).eyes(0.09, 0.86, 0.66, 0.028, d)
          .ball(0x4a2f1c, 0.03, 0.73, 1.0, 0.014, 0.008, 0.01).ball(0x4a2f1c, -0.03, 0.73, 1.0, 0.014, 0.008, 0.01).ball(l, 0, 0.655, 0.95, 0.05, 0.03, 0.05).ball(d, 0.1, 0.93, 0.5, 0.03, 0.05, 0.022).ball(d, -0.1, 0.93, 0.5, 0.03, 0.05, 0.022).ball(d, 0, 0.93, 0.55, 0.07, 0.05, 0.07);
        neck.tube([[0.72, 0.82, 0.074, 0.076], [0.74, 0.84, 0.074, 0.076]], red, 10); neck.ball(gold, 0, 0.42, 0.63, 0.05, 0.07, 0.05);
        const tail = new BodyShape().tube([[0.06, 0.05, 0.05, 0.05], [-0.2, -0.05, 0.03, 0.03], [-0.5, -0.06, 0.024, 0.024], [-0.62, -0.06, 0.045, 0.045], [-0.72, -0.06, 0.012, 0.012]], (k) => (k > 0.7 ? 0x6b4426 : c), 7);
        return Object.assign({ body: body.geometry(true), neck: neck.geometry(true), tail: tail.geometry(true) }, this._legs(S.up, S.lo, 0.092, c, 0x7a5836));
      },
      _horse() {
        const c = 0x8a4f2a, d = 0x6f3c1e, l = 0xa3653a, m = 0x24150d, S = this.FOUR.horse, coat = (k, a) => (Math.sin(a) > 0.5 ? d : (Math.sin(a) < -0.6 ? l : c));
        const body = new BodyShape().tube([[0.05, -0.84, 0.14, 0.17], [0.09, -0.66, 0.24, 0.27], [0.05, -0.28, 0.25, 0.28], [0.02, 0.1, 0.27, 0.3], [0.05, 0.46, 0.24, 0.29], [0.12, 0.68, 0.16, 0.2]], coat, 12).tube([[0.33, 0.24, 0.2, 0.05], [0.34, 0.32, 0.2, 0.05]], 0x2b1a10, 10);
        [1, -1].forEach((s) => body.quad([s * 0.265, 0.12, 0.3], [s * 0.265, 0.04, 0.3], [s * 0.3, 0.0, -0.95], [s * 0.3, 0.06, -0.95], 0x2b1a10));
        const neck = new BodyShape().tube([[-0.06, -0.06, 0.14, 0.2], [0.14, 0.12, 0.105, 0.17], [0.36, 0.26, 0.085, 0.135], [0.54, 0.35, 0.078, 0.11]], coat, 10)
          .tube([[0.6, 0.27, 0.07, 0.08], [0.62, 0.38, 0.09, 0.115], [0.54, 0.52, 0.074, 0.088], [0.43, 0.67, 0.056, 0.062], [0.37, 0.76, 0.055, 0.055]], (k, a) => (k > 0.85 ? 0x3a2114 : (Math.sin(a) > 0.75 && k > 0.2 ? 0xf3ece2 : c)), 10).eyes(0.076, 0.62, 0.47, 0.024, d)
          .tube([[0.68, 0.3, 0.028, 0.014, 0.05], [0.8, 0.31, 0.008, 0.006, 0.06]], c, 6).tube([[0.68, 0.3, 0.028, 0.014, -0.05], [0.8, 0.31, 0.008, 0.006, -0.06]], c, 6);
        for (let k = 0; k < 7; k++) neck.ball(m, (k % 2 ? 1 : -1) * 0.02, 0.1 + k * 0.095, -0.08 + k * 0.058, 0.035, 0.085, 0.055, 7, 5);   // the mane
        neck.ball(m, 0, 0.72, 0.4, 0.03, 0.05, 0.06);
        const tail = new BodyShape().tube([[0.05, 0.04, 0.045, 0.045], [-0.1, -0.1, 0.06, 0.06], [-0.4, -0.16, 0.075, 0.075], [-0.7, -0.14, 0.03, 0.03]], m, 8);
        return Object.assign({ body: body.geometry(true), neck: neck.geometry(true), tail: tail.geometry(true) }, this._legs(S.up, S.lo, 0.075, c, 0x1f140d, 0x3a2114));
      },
      _cow() {
        const w = 0xf6f2ea, b = 0x26211f, S = this.FOUR.cow, patch = (k, a) => (Math.sin(k * 9.3 + 1) * Math.sin(a * 2 + k * 5) > 0.25 ? b : w);
        const body = new BodyShape().tube([[0.1, -0.92, 0.2, 0.22], [0.1, -0.72, 0.31, 0.34], [0.04, -0.25, 0.35, 0.4], [0.04, 0.25, 0.34, 0.39], [0.1, 0.66, 0.27, 0.33], [0.12, 0.84, 0.17, 0.22]], patch, 14).ball(0xf2b8ae, 0, -0.33, -0.42, 0.15, 0.11, 0.17);
        const neck = new BodyShape().tube([[-0.02, -0.08, 0.17, 0.23], [0.08, 0.14, 0.13, 0.18]], patch, 10).tube([[0.17, 0.12, 0.11, 0.12], [0.17, 0.24, 0.125, 0.135], [0.08, 0.4, 0.1, 0.1], [0.0, 0.54, 0.09, 0.08]], (k, a) => (k > 0.8 ? 0xf2b8ae : (Math.sin(a) > 0.7 ? w : b)), 10).eyes(0.115, 0.2, 0.32, 0.026)
          .ball(b, 0.19, 0.2, 0.18, 0.09, 0.035, 0.05).ball(b, -0.19, 0.2, 0.18, 0.09, 0.035, 0.05).tube([[0.27, 0.18, 0.022, 0.022, 0.08], [0.36, 0.2, 0.008, 0.008, 0.13]], 0xe6dcc4, 6).tube([[0.27, 0.18, 0.022, 0.022, -0.08], [0.36, 0.2, 0.008, 0.008, -0.13]], 0xe6dcc4, 6);
        const tail = new BodyShape().tube([[0.08, 0.06, 0.03, 0.03], [-0.3, -0.03, 0.02, 0.02], [-0.55, -0.03, 0.04, 0.04], [-0.66, -0.03, 0.01, 0.01]], (k) => (k > 0.6 ? b : w), 7);
        return Object.assign({ body: body.geometry(true), neck: neck.geometry(true), tail: tail.geometry(true) }, this._legs(S.up, S.lo, 0.09, w, 0x2a211c));
      },

      // One leg at p (0..1) of its stride: on the ground it sweeps back with the body going over it, then it
      // folds and swings forward. Returns [hip angle, knee bend].
      step(p, reach, duty, fold) {
        p = ((p % 1) + 1) % 1;
        if (p < duty) { const u = p / duty; return [-reach + 2 * reach * u, 0.06 * Math.sin(Math.min(1, u * 2.4) * Math.PI)]; }
        const u = (p - duty) / (1 - duty), e = u * u * (3 - 2 * u);
        return [reach - 2 * reach * e, fold * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 1.2)];
      },
      _walk(r, v, dt) {
        const S = r.S, L = S.up + S.lo;
        r.p = (r.p + dt * v * S.duty / (2 * Math.sin(S.reach) * L)) % 1;
        let low = 0;
        r.legs.forEach((l) => { const [a, k] = this.step(r.p + l.ph, S.reach, S.duty, l.hind ? 0.85 : 1.05); l.up.rotation.x = a - (l.hind ? 0 : k * 0.35); l.lo.rotation.x = k; low = Math.max(low, S.up * Math.cos(l.up.rotation.x) + S.lo * Math.cos(l.up.rotation.x + k)); });
        const w = r.p * Math.PI * 2;
        r.root.position.y = S.H - L + low;                              // the lowest foot is on the ground
        r.body.rotation.z = Math.sin(w) * S.sway; r.body.rotation.x = Math.sin(w * 2) * 0.012;
        r.neck.rotation.x = Math.sin(w * 2 + 0.9) * S.nod; r.neck.rotation.y = Math.sin(w * 0.23) * 0.16;
        r.tail.rotation.z = Math.sin(w * 0.8) * 0.28; r.tail.rotation.x = 0.1 + Math.sin(w * 0.5) * 0.08;
      },
      animate(rig, v, dt) { if (rig.kind === 'kangaroo') this._hop(rig, v, dt); else this._walk(rig, v, dt); }
    };

    const People = {
      LEG: { up: 0.42, lo: 0.4, sole: 0.075 }, HIP: 0.895,
      // The shapes, white where the clothes, skin or hair give the colour.
      shapes() {
        const W = 0xffffff, S = () => new BodyShape(), g = (s) => s.geometry(true);
        const face = S().eyes(0.047, 0.115, 0.108, 0.019).ball(0x4a2f22, 0.047, 0.153, 0.112, 0.024, 0.006, 0.008, 5, 3).ball(0x4a2f22, -0.047, 0.153, 0.112, 0.024, 0.006, 0.008, 5, 3).ball(0xb4524a, 0, 0.044, 0.108, 0.026, 0.008, 0.009, 7, 4);
        // An open edge (a hem, a brim, a cuff): cut straight instead of rounded off.
        const cut = (P) => [[P[0][0] - 0.003, P[0][1], 0.012, 0.012], ...P], cutEnd = (P) => { const e = P[P.length - 1]; return [...P, [e[0] - 0.003, e[1], 0.01, 0.01]]; };
        const crown = (s) => s.tube([[0.09, -0.04, 0.13, 0.112], [0.165, -0.018, 0.138, 0.137], [0.225, -0.01, 0.118, 0.122], [0.262, -0.008, 0.068, 0.07]], W, 12);
        return {
          torsoM: g(S().tube(cut([[-0.09, 0, 0.176, 0.152], [0.01, 0, 0.158, 0.12], [0.14, 0.004, 0.148, 0.102], [0.3, 0.01, 0.176, 0.116], [0.41, 0.006, 0.208, 0.112], [0.47, 0, 0.204, 0.088], [0.515, -0.002, 0.152, 0.074], [0.555, 0, 0.066, 0.06]]), W, 12)),
          torsoF: g(S().tube(cut([[-0.08, 0, 0.174, 0.154], [0.01, 0, 0.15, 0.12], [0.12, 0, 0.118, 0.088], [0.27, 0.018, 0.148, 0.118], [0.38, 0.004, 0.172, 0.1], [0.445, 0, 0.17, 0.079], [0.49, -0.002, 0.124, 0.066], [0.53, 0, 0.056, 0.053]]), W, 12)),
          pelvis: g(S().tube([[-0.06, 0, 0.125, 0.098], [-0.02, 0, 0.142, 0.108], [0.05, 0, 0.134, 0.098]], W, 12)),
          skirt: g(S().tube(cut([[-0.4, 0, 0.225, 0.235], [-0.25, 0, 0.197, 0.195], [-0.08, 0, 0.162, 0.13], [0.04, 0, 0.125, 0.095]]), W, 12)),
          head: g(S().tube([[-0.07, -0.012, 0.045, 0.047], [0.0, -0.008, 0.045, 0.048]], W, 8).tube([[0.012, 0.018, 0.058, 0.066], [0.05, 0.012, 0.094, 0.1], [0.11, 0.002, 0.118, 0.12], [0.17, -0.004, 0.116, 0.118], [0.215, -0.006, 0.084, 0.088]], W, 12).ball(W, 0, 0.082, 0.122, 0.015, 0.018, 0.019, 7, 5).ball(W, 0.12, 0.105, -0.005, 0.016, 0.028, 0.02, 6, 5).ball(W, -0.12, 0.105, -0.005, 0.016, 0.028, 0.02, 6, 5)),
          face: g(face),
          hairShort: g(crown(S()).ball(W, 0, 0.2, 0.085, 0.1, 0.03, 0.045)),
          hairBob: g(crown(S()).tube([[-0.03, -0.062, 0.104, 0.056], [0.05, -0.062, 0.138, 0.078], [0.14, -0.045, 0.142, 0.104]], W, 12).ball(W, 0.05, 0.195, 0.092, 0.07, 0.036, 0.035).ball(W, -0.05, 0.2, 0.088, 0.06, 0.036, 0.035)),
          hairTail: g(crown(S()).ball(W, 0, 0.2, 0.085, 0.095, 0.028, 0.042).ball(W, 0, 0.185, -0.15, 0.036, 0.036, 0.036).tube([[0.18, -0.165, 0.032, 0.03], [0.08, -0.205, 0.045, 0.04], [-0.06, -0.19, 0.036, 0.032], [-0.14, -0.17, 0.012, 0.012]], W, 8)),
          hairBun: g(crown(S()).ball(W, 0, 0.27, -0.07, 0.062, 0.056, 0.06).ball(W, 0, 0.2, 0.086, 0.09, 0.026, 0.04)),
          // under a hat: only what shows below it, at the back
          hatShort: g(S().tube([[0.075, -0.062, 0.112, 0.066], [0.17, -0.045, 0.12, 0.085]], W, 10)),
          hatLong: g(S().tube([[-0.04, -0.07, 0.1, 0.05], [0.05, -0.066, 0.13, 0.068], [0.16, -0.045, 0.128, 0.09]], W, 12)),
          cap: g(S().tube(cut([[0.15, -0.005, 0.136, 0.139], [0.19, -0.006, 0.135, 0.137], [0.24, -0.006, 0.1, 0.105]]), W, 12).ball(W, 0, 0.153, 0.16, 0.092, 0.01, 0.085, 12, 4)),
          sunhat: g(S().ball(W, 0, 0.158, -0.004, 0.255, 0.014, 0.25, 14, 4).tube(cut([[0.155, -0.005, 0.137, 0.139], [0.21, -0.005, 0.122, 0.122], [0.24, -0.005, 0.09, 0.09]]), W, 12)),
          upperArm: g(S().tube(cutEnd([[0.0, 0, 0.058, 0.06], [-0.1, 0, 0.049, 0.051], [-0.25, 0, 0.044, 0.045]]), W, 8)),
          cuff: g(S().tube(cutEnd([[0.0, 0, 0.042, 0.043], [-0.12, 0.004, 0.04, 0.041], [-0.21, 0.006, 0.034, 0.035]]), W, 8)),
          foreArm: g(S().tube([[0, 0, 0.037, 0.038], [-0.12, 0.004, 0.034, 0.034], [-0.22, 0.006, 0.026, 0.026]], W, 8).tube([[-0.225, 0.008, 0.024, 0.03], [-0.275, 0.012, 0.027, 0.04], [-0.325, 0.014, 0.017, 0.026]], W, 8).ball(W, 0, -0.262, 0.05, 0.012, 0.028, 0.012, 6, 5)),
          thigh: g(S().tube([[0.02, 0, 0.078, 0.086], [-0.15, 0.002, 0.069, 0.076], [-0.3, 0, 0.056, 0.06], [-0.42, 0, 0.051, 0.055]], W, 8)),
          shin: g(S().tube([[0, 0, 0.05, 0.054], [-0.12, -0.008, 0.052, 0.056], [-0.28, 0, 0.038, 0.04], [-0.39, 0, 0.036, 0.038]], W, 7)),
          shoe: g(S().tube([[-0.02, -0.055, 0.04, 0.036], [-0.03, 0.02, 0.046, 0.036], [-0.042, 0.1, 0.05, 0.026], [-0.045, 0.16, 0.036, 0.02]], W, 8)),
          sole: g(S().tube([[-0.066, -0.075, 0.042, 0.012], [-0.066, 0.05, 0.05, 0.012], [-0.066, 0.165, 0.038, 0.011]], W, 6)),
          pack: g(S().tube([[0.08, -0.16, 0.115, 0.065], [0.22, -0.172, 0.125, 0.078], [0.38, -0.155, 0.1, 0.055]], W, 10).tube([[0.1, -0.225, 0.075, 0.03], [0.2, -0.235, 0.08, 0.035]], W, 8)),
          tote: g(S().tube([[-0.34, 0, 0.03, 0.11], [-0.2, 0, 0.042, 0.13], [-0.1, 0, 0.03, 0.12]], W, 9).tube([[-0.1, -0.08, 0.008, 0.008], [0.08, -0.02, 0.008, 0.008], [0.08, 0.02, 0.008, 0.008], [-0.1, 0.08, 0.008, 0.008]], W, 6)),
          phone: g(S().add(new THREE.BoxGeometry(0.065, 0.13, 0.012), 0x14181f, 0, -0.29, 0.05, -0.5).add(new THREE.BoxGeometry(0.055, 0.11, 0.004), 0x8fd3ff, 0, -0.284, 0.058, -0.5))
        };
      },

      // How a leg goes at p of the stride, for a walk (run 0) or a run (run 1).
      _pose(r, p, run, lift) {
        const G = this.LEG, reach = run ? 0.52 : 0.44, duty = run ? 0.36 : 0.6, fold = run ? 1.95 : 1.05, w = p * Math.PI * 2;
        let low = 0;
        [[r.legL, r.shinL, r.footL, 0], [r.legR, r.shinR, r.footR, 0.5]].forEach(([leg, shin, foot, o]) => {
          const q = (((p + o) % 1) + 1) % 1, [a, k] = Creatures.step(q, reach, duty, fold), hip = a - k * 0.42 + (run ? -0.06 : -0.03);
          leg.rotation.x = hip; shin.rotation.x = k;
          const down = q < duty, push = down ? Math.max(0, (q / duty - 0.68) / 0.32) : Math.max(0, 1 - (q - duty) / 0.16);
          foot.rotation.x = down ? -(hip + k) * (1 - push) + push * 0.35 - Math.max(0, 1 - q / duty / 0.18) * 0.25 : push * 0.5 - 0.12;   // heel first, off the toe
          low = Math.max(low, G.up * Math.cos(hip) + G.lo * Math.cos(hip + k));
        });
        r.hips.position.y = low + G.sole + (run ? Math.abs(Math.sin(w + 0.5)) * 0.055 : 0) + lift;
        const s = Math.cos(w);                                           // +1 as the left leg reaches forward
        r.hips.rotation.y = s * (run ? 0.13 : 0.09); r.hips.rotation.z = Math.sin(w) * (run ? 0.04 : 0.045);
        r.torso.rotation.set(run ? 0.2 : 0.035, -s * (run ? 0.3 : 0.17), -Math.sin(w) * 0.035);
        const arm = run ? 0.85 : 0.42, el = run ? -1.5 : -0.28;
        r.armL.rotation.x = s * arm; r.armR.rotation.x = -s * arm;       // against the leg of its own side
        r.foreL.rotation.x = el - Math.max(0, -s) * (run ? 0.35 : 0.3); r.foreR.rotation.x = el - Math.max(0, s) * (run ? 0.35 : 0.3);
        r.armL.rotation.z = run ? 0.14 : 0.07; r.armR.rotation.z = -r.armL.rotation.z;
        r.head.rotation.x = run ? -0.12 : -0.02;
      },
      stride(run) { return run ? 2 * Math.sin(0.52) * 0.82 / 0.36 : 2 * Math.sin(0.44) * 0.82 / 0.6; },

      // Standing: weight on one leg, breathing, and something to do with the hands.
      _stand(r, t, act) {
        const G = this.LEG, b = Math.sin(t * 1.9), lean = Math.sin(t * 0.55);
        [r.legL, r.legR].forEach((l, i) => { l.rotation.x = i ? -0.05 : 0.03; }); r.shinL.rotation.x = 0.02; r.shinR.rotation.x = 0.1; r.footL.rotation.x = -0.05; r.footR.rotation.x = -0.05;
        r.hips.position.y = G.up + G.lo + G.sole - 0.006; r.hips.rotation.set(0, 0, lean * 0.03);
        r.torso.rotation.set(0.02 + b * 0.012, 0, -lean * 0.035); r.head.rotation.x = 0;
        r.armL.rotation.set(0.04 + b * 0.02, 0, 0.09); r.armR.rotation.set(-0.02 - b * 0.02, 0, -0.09); r.foreL.rotation.x = -0.2; r.foreR.rotation.x = -0.22;
        if (act === 'phone') { r.armR.rotation.x = -0.55; r.foreR.rotation.x = -1.45; r.head.rotation.x = 0.36; }
        else if (act === 'wave') { r.armR.rotation.set(-2.75, 0, -0.32 - Math.sin(t * 9) * 0.22); r.foreR.rotation.x = -0.35 - Math.sin(t * 9 + 0.6) * 0.25; }
        else if (act === 'cheer') { const j = Math.abs(Math.sin(t * 6.4)); r.hips.position.y += j * 0.13; r.armL.rotation.set(-2.6 - j * 0.3, 0, 0.36); r.armR.rotation.set(-2.6 - j * 0.3, 0, -0.36); r.foreL.rotation.x = r.foreR.rotation.x = -0.3 + j * 0.2; const k = j < 0.35 ? 0.35 - j : 0; r.legL.rotation.x = r.legR.rotation.x = -k; r.shinL.rotation.x = r.shinR.rotation.x = k * 2; }
        else if (act === 'talk') { r.armR.rotation.x = -0.5 + Math.sin(t * 3.1) * 0.15; r.foreR.rotation.x = -1.1 + Math.sin(t * 4.3) * 0.3; }
      },

      // ag: { rig, speed, phase, still, act }. look is the angle to what the head turns to (null: ahead).
      animate(ag, dt, look) {
        const r = ag.rig, run = ag.speed > 2.4 ? 1 : 0;
        ag.clock = (ag.clock === undefined ? ag.phase || 0 : ag.clock) + dt;
        if (r.phone) r.phone.visible = !!ag.still && ag.act === 'phone';
        if (ag.still) this._stand(r, ag.clock + (ag.phase || 0), ag.act);
        else { ag.phase = (((ag.phase || 0) + dt * ag.speed / (this.stride(run) * (ag.size || 1))) % 1 + 1) % 1; this._pose(r, ag.phase, run, 0); }
        const want = look === null || look === undefined ? Math.sin(ag.clock * 0.6) * 0.28 : Math.max(-1.15, Math.min(1.15, look));
        ag.gaze = (ag.gaze || 0) + (want - (ag.gaze || 0)) * followK(5, dt);
        r.head.rotation.y = ag.gaze - r.torso.rotation.y - r.hips.rotation.y;
      }
    };
