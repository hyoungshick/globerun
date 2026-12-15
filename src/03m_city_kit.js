    // =========================================================================
    // 3M. CITY KIT (Astra task E)
    //     Trees, street props, roof props (assets/citykit/*/*.glb) and building facade textures
    //     (assets/citykit/facades/*.jpg). Loaded with the map; every user falls back to the old
    //     procedural version when a file is missing or late.
    //     - A model becomes one merged geometry (position, normal, uv) and its one material, so
    //       props batch with the static batcher and trees draw as instances.
    //     - Facades: one tile is 24 m x 48 m (6 bays x 12 floors of 4 m), a night window mask, a
    //       6 m ground-floor strip and a flat roof tile.
    // =========================================================================
    const CityKit = {
      TREES: ['tree_round_a', 'tree_round_b', 'tree_tall', 'tree_pine_a', 'tree_pine_b', 'tree_palm_coconut', 'tree_palm_date',
        'tree_blossom', 'bush_round', 'bush_flower', 'flowerbed_4m'],
      PROPS: ['lamp_single', 'lamp_double', 'traffic_light', 'bench', 'bus_shelter', 'planter_box', 'bollard', 'hydrant', 'bin', 'cone',
        'barrier_stripe_4m', 'guardrail_4m', 'fence_4m', 'hedge_4m', 'tyre_stack', 'flag_pole', 'balloon_arch'],
      ROOF: ['roof_ac_unit', 'roof_water_tank', 'roof_stair_hut', 'roof_antenna', 'roof_garden'],
      // Facade styles per city: the first is the usual street block, the second mixes in; towers use glass.
      STYLE: {
        'seoul-gwanghwamun': ['apartment_east_asia', 'glass_tower'], 'busan-haeundae': ['apartment_east_asia', 'shophouse_tropical'],
        'tokyo-minato': ['apartment_east_asia', 'brick_city'], 'shanghai-bund': ['apartment_east_asia', 'stone_europe'],
        'paris-eiffel': ['stone_europe', 'stone_europe'], 'london-westminster': ['brick_city', 'stone_europe'],
        'nyc-manhattan': ['brick_city', 'stone_europe'], 'rome-colosseum': ['stucco_warm', 'stone_europe'],
        'san-francisco-gg': ['stucco_warm', 'brick_city'], 'singapore-marina': ['shophouse_tropical', 'apartment_east_asia'],
        'dubai-downtown': ['stucco_warm', 'glass_tower'], 'cairo-giza': ['stucco_warm', 'stucco_warm'],
        'cape-town': ['stucco_warm', 'shophouse_tropical'], 'rio-copacabana': ['stucco_warm', 'shophouse_tropical'],
        'sydney-harbour': ['brick_city', 'shophouse_tropical']
      },
      models: {}, facades: {}, roofTex: null, lampMats: [], _loader: null, _pending: null,

      // Everything is small (about 1 MB of models), so the models load once and stay; facade
      // textures load per city and the unused styles are released.
      ensureCity(city, timeoutMs) {
        if (!THREE.GLTFLoader) return Promise.resolve();
        if (!this._pending) {
          this._loader = new THREE.GLTFLoader();
          const all = [].concat(this.TREES.map((n) => ['trees', n]), this.PROPS.map((n) => ['props', n]), this.ROOF.map((n) => ['roof', n]));
          this._pending = Promise.all(all.map(([dir, n]) => new Promise((res) => {
            try {
              this._loader.load('./assets/citykit/' + dir + '/' + n + '.glb', (g) => { try { this.models[n] = this._digest(g.scene); } catch (e) {} res(); }, undefined, () => res());
            } catch (e) { res(); }
          })));
        }
        const want = new Set(this.stylesFor(city));
        Object.keys(this.facades).forEach((s) => {
          if (want.has(s)) return;
          const f = this.facades[s]; ['color', 'night', 'ground'].forEach((k) => { if (f[k]) f[k].dispose(); });
          delete this.facades[s];
        });
        const tl = new THREE.TextureLoader();
        const tex = (url, repeatY) => new Promise((res) => {
          tl.load(url, (t) => { t.wrapS = THREE.RepeatWrapping; t.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 4; res(t); }, undefined, () => res(null));
        });
        const loads = [...want].filter((s) => !this.facades[s]).map((s) => Promise.all([
          tex('./assets/citykit/facades/' + s + '_color.jpg', true), tex('./assets/citykit/facades/' + s + '_night.jpg', true), tex('./assets/citykit/facades/' + s + '_ground.jpg', false)
        ]).then(([color, night, ground]) => { if (color) this.facades[s] = { color, night, ground }; }));
        if (!this.roofTex) loads.push(tex('./assets/citykit/facades/roof_flat.jpg', true).then((t) => { this.roofTex = t; }));
        const all = Promise.all([this._pending].concat(loads));
        return Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs || 8000))]);
      },
      stylesFor(city) { return city ? (this.STYLE[city.id] || ['apartment_east_asia', 'glass_tower']).concat(['glass_tower']) : []; },
      has(n) { return !!this.models[n]; },

      // One merged geometry (position, normal, uv) per model plus one per named part.
      _digest(root) {
        root.updateMatrixWorld(true);
        const parts = {}, all = [];
        let mat = null;
        root.traverse((o) => {
          if (!o.isMesh) return;
          mat = mat || o.material;
          let g = o.geometry.clone();
          g.applyMatrix4(o.matrixWorld);
          if (g.index) g = g.toNonIndexed();
          ['color', 'tangent', 'uv2'].forEach((a) => g.deleteAttribute(a));
          if (!g.attributes.normal) g.computeVertexNormals();
          parts[o.name] = g; all.push(g);
        });
        const geo = this._merge(all);
        geo.computeBoundingBox(); geo.computeBoundingSphere();
        if (mat) { mat.envMapIntensity = 0.8; if (mat.map) mat.map.anisotropy = 4; }
        if (mat && mat.emissiveMap) { mat.emissiveIntensity = 0.35; this.lampMats.push(mat); }
        return { geo, mat, parts, box: geo.boundingBox };
      },
      _merge(list) {
        const n = list.reduce((s, g) => s + g.attributes.position.count, 0);
        const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
        let o = 0;
        list.forEach((g) => {
          const c = g.attributes.position.count;
          P.set(g.attributes.position.array.subarray(0, c * 3), o * 3);
          N.set(g.attributes.normal.array.subarray(0, c * 3), o * 3);
          if (g.attributes.uv) U.set(g.attributes.uv.array.subarray(0, c * 2), o * 2);
          o += c;
        });
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(P, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
        return out;
      },

      // A plain mesh of a model (shares geometry and material, so the static batcher merges them).
      mesh(n) {
        const m = this.models[n];
        if (!m) return null;
        const mesh = new THREE.Mesh(m.geo, m.mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        return mesh;
      },
      // Turn a model so that the horizontal direction (lx, lz) in its own space points at (wx, wz) in the world.
      yawFor(localX, localZ, worldX, worldZ) { return Math.atan2(worldX, worldZ) - Math.atan2(localX, localZ); },
      // Where a named part sits in model space (centre of its box), e.g. where a lamp arm reaches.
      partCentre(n, part) {
        const m = this.models[n];
        if (!m || !m.parts[part]) return null;
        const g = m.parts[part]; g.computeBoundingBox();
        const c = new THREE.Vector3(); g.boundingBox.getCenter(c); return c;
      },

      // Night: lamp heads and signal lights glow; by day they are a soft tint.
      setNight(n) { this.lampMats.forEach((m) => { m.emissiveIntensity = 0.35 + n * 2.4; m.toneMapped = n < 0.05; }); },

      // ---- facades ----------------------------------------------------------------------------
      // The style for one building: towers are glass, the rest the city's mix.
      facadeFor(city, bh, idx) {
        const s = this.STYLE[city && city.id] || ['apartment_east_asia', 'glass_tower'];
        const pick = bh > 34 ? 'glass_tower' : ((idx % 4 === 3) ? s[1] : s[0]);
        return this.facades[pick] || this.facades[s[0]] || null;
      },
      // An outward copy of a footprint (by d metres) for the ground-floor strip, so it sits just
      // proud of the wall instead of fighting it.
      inflate(pts, d) {
        let area = 0;
        for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a.x * b.z - b.x * a.z; }
        const s = area > 0 ? -1 : 1, out = [];
        for (let i = 0; i < pts.length; i++) {
          const p = pts[(i - 1 + pts.length) % pts.length], c = pts[i], nx = pts[(i + 1) % pts.length];
          const e1x = c.x - p.x, e1z = c.z - p.z, e2x = nx.x - c.x, e2z = nx.z - c.z;
          const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
          let mx = (e1z / l1 + e2z / l2) * s, mz = (-e1x / l1 - e2x / l2) * s;
          const ml = Math.hypot(mx, mz) || 1;
          out.push({ x: c.x + (mx / ml) * d, z: c.z + (mz / ml) * d });
        }
        return out;
      },
      inside(pts, x, z) {
        let inn = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const a = pts[i], b = pts[j];
          if (((a.z > z) !== (b.z > z)) && (x < (b.x - a.x) * (z - a.z) / ((b.z - a.z) || 1e-9) + a.x)) inn = !inn;
        }
        return inn;
      }
    };
