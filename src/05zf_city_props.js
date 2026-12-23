    // =====================================================================================
    // CITY PROPS: the stalls and signs a city has of its own, on the sidewalk beside the kit's benches and
    // lamps: fruit stands, food carts, a phone box, vending machines, surfboards, a cafe table. They are
    // StreetProps, so a ride goes through them for a little speed and the goods fly. Lamps carry the
    // city's colours (banners, lanterns, flower baskets) and take them along when they fall.
    // =====================================================================================
    const CityProps = {
      MAX: 60, APART: 48,
      CITIES: {
        'seoul-gwanghwamun': { props: ['cart', 'fruit'], awn: [0xdc2626, 0xffffff], lamp: 'lantern', cols: [0xdc2626, 0x2563eb] },
        'busan-haeundae': { props: ['cart', 'surf', 'parasol'], awn: [0x0ea5e9, 0xffffff], lamp: 'banner', cols: [0x0ea5e9, 0xf97316] },
        'tokyo-minato': { props: ['vending', 'cart'], awn: [0x7c3aed, 0xffffff], lamp: 'lantern', cols: [0xef4444, 0xffffff] },
        'shanghai-bund': { props: ['fruit', 'cart'], awn: [0xdc2626, 0xfacc15], lamp: 'lantern', cols: [0xdc2626, 0xdc2626] },
        'paris-eiffel': { props: ['kiosk', 'parasol', 'fruit'], awn: [0x1e3a8a, 0xffffff], lamp: 'flowers', cols: [0xf472b6, 0xffffff] },
        'london-westminster': { props: ['phone', 'fruit'], awn: [0x15803d, 0xffffff], lamp: 'flowers', cols: [0xa855f7, 0xf43f5e] },
        'nyc-manhattan': { props: ['cart', 'phone'], phone: 0x2563eb, awn: [0x2563eb, 0xfacc15], lamp: 'banner', cols: [0x2563eb, 0xf97316] },
        'rome-colosseum': { props: ['parasol', 'fruit'], awn: [0x15803d, 0xffffff], lamp: 'banner', cols: [0x991b1b, 0xfbbf24] },
        'san-francisco-gg': { props: ['surf', 'cart', 'fruit'], awn: [0xea580c, 0xffffff], lamp: 'banner', cols: [0xea580c, 0x0ea5e9] },
        'singapore-marina': { props: ['fruit', 'cart'], awn: [0x10b981, 0xffffff], lamp: 'lantern', cols: [0xf43f5e, 0xfacc15] },
        'dubai-downtown': { props: ['spice', 'parasol'], awn: [0xb45309, 0xfef3c7], lamp: 'banner', cols: [0xb45309, 0xfef3c7] },
        'cairo-giza': { props: ['spice', 'fruit'], awn: [0x0e7490, 0xfde68a], lamp: 'banner', cols: [0x0e7490, 0xfbbf24] },
        'cape-town': { props: ['fruit', 'surf'], awn: [0xf97316, 0x16a34a], lamp: 'banner', cols: [0x16a34a, 0xfacc15] },
        'rio-copacabana': { props: ['surf', 'fruit', 'parasol'], awn: [0x16a34a, 0xfacc15], lamp: 'banner', cols: [0x16a34a, 0xfacc15] },
        'sydney-harbour': { props: ['surf', 'cart'], awn: [0x0284c7, 0xffffff], lamp: 'banner', cols: [0x0284c7, 0xfde68a] },
        'bonus-rings': { lamp: 'flowers', cols: [0xf43f5e, 0xfacc15] }
      },
      GOODS: { fruit: [0xef4444, 0xfb923c, 0xa3e635], cart: [0xfde68a, 0xfb7185], spice: [0xd97706, 0xdc2626, 0xfacc15], vending: [0x60a5fa, 0xf87171, 0xffffff], kiosk: [0xffffff, 0xfca5a5], phone: [0xef4444, 0xe0f2fe], surf: [0x38bdf8, 0xfb7185, 0xfde047], parasol: [0xffffff, 0xfca5a5] },
      kinds: {}, body: null, lit: null,

      // New shapes and materials with every city: they are disposed with it.
      begin(city) {
        this.C = this.CITIES[city.id] || null; this.kinds = {};
        this.body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
        this.lit = new THREE.MeshBasicMaterial({ vertexColors: true });
      },
      _awning(s, [a, b], y, z0, z1, w) { const n = 6; for (let i = 0; i < n; i++) { const x0 = -w / 2 + w * i / n, x1 = x0 + w / n, h = i % 2 ? b : a; s.quad([x0, y, z0], [x1, y, z0], [x1, y - 0.42, z1], [x0, y - 0.42, z1], h); s.quad([x0, y - 0.42, z1], [x1, y - 0.42, z1], [x1, y - 0.62, z1], [x0, y - 0.62, z1], h); } },
      _umbrella(s, [a, b], y, r) { for (let k = 0; k < 8; k++) { const p = (q, R, Y) => [Math.cos(q) * R, Y, Math.sin(q) * R], u = k * Math.PI / 4, v = u + Math.PI / 4, h = k % 2 ? b : a; s.tri(p(u, r, y), p(v, r, y), [0, y + 0.62, 0], h); s.quad(p(u, r, y), p(v, r, y), p(v, r, y - 0.18), p(u, r, y - 0.18), h); } s.add(new THREE.CylinderGeometry(0.035, 0.035, y + 0.6, 5), 0xe2e8f0, 0, (y + 0.6) / 2, 0); },
      _box(s, w, h, d, hex, x, y, z) { s.add(new THREE.BoxGeometry(w, h, d), hex, x, y, z); },
      _shape(kind) {
        if (this.kinds[kind]) return this.kinds[kind];
        const s = new LifeShape(), l = new LifeShape(), awn = this.C.awn || [0xdc2626, 0xffffff];
        if (kind === 'fruit' || kind === 'spice') {
          this._box(s, 1.9, 0.75, 0.9, 0x9a6b3f, 0, 0.38, 0); [-0.88, 0.88].forEach((x) => this._box(s, 0.07, 2.2, 0.07, 0x6b4423, x, 1.1, -0.4));
          this._awning(s, awn, 2.3, -0.5, 0.75, 2.1);
          this.GOODS[kind].forEach((h, i) => { const x = -0.6 + i * 0.6; this._box(s, 0.56, 0.16, 0.8, 0xc49a6c, x, 0.83, 0.05); if (kind === 'spice') s.add(new THREE.ConeGeometry(0.25, 0.42, 9), h, x, 1.1, 0.05); else for (let k = 0; k < 9; k++) s.add(new THREE.SphereGeometry(0.1, 5, 4), h, x - 0.17 + (k % 3) * 0.17, 0.97 + (k === 4 ? 0.12 : 0), -0.18 + ((k / 3) | 0) * 0.22); });
        } else if (kind === 'cart') {
          this._box(s, 1.7, 0.85, 0.9, awn[0], 0, 0.82, 0); this._box(s, 1.76, 0.09, 0.96, 0xf1f5f9, 0, 1.28, 0); this._box(s, 1.5, 0.3, 0.05, 0xffffff, 0, 0.85, 0.47);
          [-0.55, 0.55].forEach((x) => [0.5, -0.5].forEach((z) => s.add(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 12), 0x1f2937, x, 0.3, z, Math.PI / 2)));
          [-0.4, 0, 0.4].forEach((x, i) => s.add(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8), [0xfde68a, 0xfb7185, 0xa3e635][i], x, 1.42, 0)); this._umbrella(s, awn, 2.35, 1.25);
        } else if (kind === 'vending') {
          [[-0.5, 0xf8fafc], [0.5, 0xdc2626]].forEach(([x, h]) => { this._box(s, 0.92, 1.9, 0.75, h, x, 0.95, 0); this._box(l, 0.74, 0.95, 0.02, 0xdbeafe, x, 1.3, 0.385); for (let k = 0; k < 12; k++) this._box(l, 0.1, 0.2, 0.03, [0x3b82f6, 0xef4444, 0x22c55e, 0xf59e0b][(k * 3 + (x > 0 ? 1 : 0)) % 4], x - 0.27 + (k % 4) * 0.18, 1.62 - ((k / 4) | 0) * 0.3, 0.4); this._box(s, 0.6, 0.2, 0.04, 0x1f2937, x, 0.35, 0.38); });
        } else if (kind === 'phone') {
          const h = this.C.phone || 0xd31f26; [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]].forEach(([x, z]) => this._box(s, 0.11, 2.3, 0.11, h, x, 1.15, z));
          this._box(s, 1, 0.14, 1, h, 0, 0.07, 0); this._box(s, 1.02, 0.34, 1.02, h, 0, 2.3, 0); this._box(s, 0.8, 0.12, 0.8, h, 0, 2.52, 0); [0, 1, 2, 3].forEach((k) => { const a = k * Math.PI / 2; for (let j = 0; j < 4; j++) s.add(new THREE.BoxGeometry(0.76, 0.05, 0.05), h, Math.sin(a) * 0.42, 0.55 + j * 0.42, Math.cos(a) * 0.42, 0, a); s.add(new THREE.BoxGeometry(0.72, 1.85, 0.02), 0xbfdbfe, Math.sin(a) * 0.38, 1.15, Math.cos(a) * 0.38, 0, a); l.add(new THREE.BoxGeometry(0.62, 0.16, 0.02), 0xfff7d6, Math.sin(a) * 0.52, 2.31, Math.cos(a) * 0.52, 0, a); });
        } else if (kind === 'kiosk') {
          s.add(new THREE.CylinderGeometry(0.82, 0.86, 2.2, 8), 0x1f5a41, 0, 1.1, 0); s.add(new THREE.CylinderGeometry(1.05, 1.05, 0.16, 8), 0x174432, 0, 2.28, 0); s.add(new THREE.SphereGeometry(0.72, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x1f5a41, 0, 2.34, 0); s.add(new THREE.ConeGeometry(0.1, 0.5, 6), 0xd4af37, 0, 3.2, 0);
          [0, 1, 2, 3].forEach((k) => { const a = k * Math.PI / 2; l.add(new THREE.BoxGeometry(0.52, 1.15, 0.03), [0xfef3c7, 0xfda4af, 0xbae6fd, 0xfde68a][k], Math.sin(a) * 0.82, 1.35, Math.cos(a) * 0.82, 0, a); s.add(new THREE.BoxGeometry(0.36, 0.36, 0.05), [0xdc2626, 0x2563eb, 0x16a34a, 0x7c3aed][k], Math.sin(a) * 0.83, 1.45, Math.cos(a) * 0.83, 0, a); });
        } else if (kind === 'surf') {
          this._box(s, 1.9, 0.09, 0.09, 0x8b5e3c, 0, 0.95, -0.12); [-0.85, 0.85].forEach((x) => this._box(s, 0.09, 1.1, 0.09, 0x8b5e3c, x, 0.55, -0.12));
          [0x38bdf8, 0xfb7185, 0xfde047, 0x4ade80].forEach((h, i) => { s.add(new THREE.SphereGeometry(1, 8, 8), h, -0.66 + i * 0.44, 1.12, 0.02, -0.12, 0, 0, 0.2, 1.12, 0.05); s.add(new THREE.BoxGeometry(0.05, 1.9, 0.02), 0xffffff, -0.66 + i * 0.44, 1.12, 0.07, -0.12); });
        } else {   // a cafe table under a parasol, two chairs
          s.add(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 12), 0xf8fafc, 0, 0.74, 0); this._umbrella(s, awn, 2.25, 1.3);
          [-0.78, 0.78].forEach((x) => { this._box(s, 0.42, 0.06, 0.42, 0xb45309, x, 0.45, 0); this._box(s, 0.05, 0.5, 0.42, 0xb45309, x + Math.sign(x) * 0.2, 0.7, 0); [-0.16, 0.16].forEach((z) => this._box(s, 0.05, 0.45, 0.05, 0x7c2d12, x, 0.22, z)); });
          s.add(new THREE.CylinderGeometry(0.06, 0.05, 0.13, 7), 0xffffff, 0.2, 0.83, 0.1); s.add(new THREE.CylinderGeometry(0.06, 0.05, 0.13, 7), 0xffffff, -0.2, 0.83, -0.08);
        }
        return (this.kinds[kind] = { s: s.geometry(true), l: l.p.length ? l.geometry(true) : null });
      },
      _make(kind) {
        const k = this._shape(kind), m = new THREE.Mesh(k.s, this.body);
        m.castShadow = true;
        if (k.l) { const q = new THREE.Mesh(k.l, this.lit); q.userData.noShadow = true; m.add(q); }
        return m;
      },

      // One stall every fifty metres or more, between a bench and a tree, never on a road, in water or at a landmark.
      place(parent, trees, landmarks) {
        const list = this.C && this.C.props;
        if (!list) return 0;
        let n = 0;
        world.edges.forEach((e, i) => {
          if (e.isBridge || e.isNarrow || e.halfW < 5) return;
          for (let d = 37.6, k = 0; d < e.len - 9 && n < this.MAX; d += 52, k++) {
            const side = (i + k) % 2 ? 1 : -1, off = (e.halfW + 1.9) * side, x = e.ax + e.dx * d / e.len + e.nx * off, z = e.az + e.dz * d / e.len + e.nz * off;
            const env = queryEnvironmentAt(x, z);
            if (env.roadMargin < 1.8 || env.waterDepth > 0.02) continue;
            if (landmarks.some((a) => Math.hypot(x - a.x, z - a.z) < 26) || trees.some((t) => Math.abs(t.x - x) < 2.2 && Math.abs(t.z - z) < 2.2) || PhysicsArena.wallAt(x, z, 1.2, 0)) continue;
            if (StreetProps.list.some((p) => Math.hypot(p.x - x, p.z - z) < (p.goods ? this.APART : 2.3))) continue;
            const kind = list[(i + k) % list.length], m = this._make(kind);
            m.position.set(x, 0, z); m.rotation.y = Math.atan2(-e.nx * side, -e.nz * side);   // its front to the road
            parent.add(m);
            const p = StreetProps.add(m, x, z, 'stall', 0.95); p.goods = this.GOODS[kind]; p.glass = kind === 'phone' || kind === 'vending' || kind === 'kiosk';
            n++;
          }
        });
        return n;
      },

      // What a lamp post carries, high on the pole. `lamp` is the post's own mesh, so it all falls with it.
      dressLamp(lamp) {
        const C = this.C;
        if (!C || !C.lamp) return;
        let k = this.kinds['lamp:' + C.lamp];
        if (!k) {
          const s = new LifeShape(), l = new LifeShape(), [a, b] = C.cols;
          [1, -1].forEach((d) => {
            const h = d > 0 ? a : b, x = d * 0.62;
            this._box(s, 0.62, 0.05, 0.05, 0x334155, d * 0.33, 4.1, 0);
            if (C.lamp === 'banner') { this._box(s, 0.52, 1.35, 0.03, h, x * 0.82, 3.38, 0); this._box(s, 0.52, 0.16, 0.034, d > 0 ? b : a, x * 0.82, 3.86, 0); s.add(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 14), 0xffffff, x * 0.82, 3.36, 0, Math.PI / 2); s.tri([x * 0.82 - 0.26, 2.71, 0], [x * 0.82 + 0.26, 2.71, 0], [x * 0.82, 2.46, 0], h); }
            else if (C.lamp === 'lantern') { l.add(new THREE.SphereGeometry(0.29, 10, 7), h, x, 3.62, 0, 0, 0, 0, 1, 1.12, 1); s.add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8), 0xfbbf24, x, 3.94, 0); s.add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8), 0xfbbf24, x, 3.3, 0); this._box(s, 0.05, 0.42, 0.05, 0xfbbf24, x, 3.06, 0); }
            else { s.add(new THREE.SphereGeometry(0.34, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x6b4423, x, 3.4, 0); for (let i = 0; i < 9; i++) s.add(new THREE.SphereGeometry(0.13, 5, 4), i % 3 ? (i % 2 ? a : b) : 0x4ade80, x + Math.cos(i * 2.4) * 0.24, 3.46 + (i % 3) * 0.07, Math.sin(i * 2.4) * 0.24); this._box(s, 0.02, 0.62, 0.02, 0x334155, x, 3.78, 0); }
          });
          [s, l].forEach((q) => { for (let i = 0; i < q.p.length; i += 3) { q.p[i] *= 1.55; q.p[i + 1] = 4.1 + (q.p[i + 1] - 4.1) * 1.55; q.p[i + 2] *= 1.55; } });
          k = this.kinds['lamp:' + C.lamp] = { s: s.geometry(true), l: l.p.length ? l.geometry(true) : null };
        }
        [[k.s, this.body], [k.l, this.lit]].forEach(([g, m]) => { if (!g) return; const q = new THREE.Mesh(g, m); q.rotation.y = Math.PI / 2; q.userData.noShadow = true; lamp.add(q); });   // across the road, to face who drives along it
      }
    };
