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
      models: {}, facades: {}, _facadePending: {}, roofTex: null, _roofPending: null, lampMats: [], _loader: null, _pending: null,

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
        const cache = { templates: this.facades, pending: this._facadePending };
        const dispose = (f) => new Set([f.color, f.night, f.ground]).forEach((t) => { if (t) t.dispose(); });
        CityAssetCache.keepOnly(cache, want, dispose);
        const tl = new THREE.TextureLoader();
        const tex = (url, repeatY) => new Promise((res) => {
          try {
            tl.load(url, (t) => { t.wrapS = THREE.RepeatWrapping; t.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 4; res(t); }, undefined, () => res(null));
          } catch (e) { res(null); }
        });
        const loads = [...want].map((s) => CityAssetCache.request(cache, s, (finish) => {
          Promise.all([
            tex('./assets/citykit/facades/' + s + '_color.jpg', true), tex('./assets/citykit/facades/' + s + '_night.jpg', true), tex('./assets/citykit/facades/' + s + '_ground.jpg', false)
          ]).then(([color, night, ground]) => {
            const f = { color, night, ground };
            if (color) finish(f);
            else { dispose(f); finish(null); }
          });
        }, dispose));
        // The roof is page-owned, not a per-city style. Share even its pending load.
        if (!this.roofTex) {
          if (!this._roofPending) this._roofPending = tex('./assets/citykit/facades/roof_flat.jpg', true).then((t) => { this.roofTex = t; this._roofPending = null; });
          loads.push(this._roofPending);
        }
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
        // area > 0: counter-clockwise in x-z, and the right-hand normal (e.z, -e.x) points out
        const s = area > 0 ? 1 : -1, out = [];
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

    // ---------------------------------------------------------------------------------------
    // FloraLOD: the kit trees are about 500 triangles each. Only those near the camera are drawn
    // as the kit model; the rest are drawn as a light stand-in of about 100 triangles (a crown
    // and a trunk in the model's own colours), which reads the same at that distance. Each
    // instanced chunk of trees has a detail mesh and a stand-in mesh; update() re-sorts the trees
    // between the two when the camera has moved on a few metres.
    const FloraLOD = {
      NEAR: 95, chunks: [], _proxy: {}, _last: null, _t: 0,
      reset() { this.chunks = []; this._last = null; },
      // A stand-in for kit model `name`: its crown and trunk as simple shapes, coloured from the
      // model's own texture where the crown and the trunk are mapped.
      proxyGeo(name) {
        if (this._proxy[name]) return this._proxy[name];
        const m = CityKit.models[name];
        const tex = m.mat && m.mat.map, img = tex && tex.image;
        let ctx = null;
        try { if (img && img.width) { const c = document.createElement('canvas'); c.width = c.height = 64; ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 64, 64); } } catch (e) { ctx = null; }
        const data = ctx ? ctx.getImageData(0, 0, 64, 64).data : null;
        const avg = (g, fb) => {
          const col = new THREE.Color(fb);
          if (!data || !g || !g.attributes.uv) return col;
          const uv = g.attributes.uv; let r = 0, gg = 0, b = 0, n = 0;
          for (let i = 0; i < uv.count; i += 3) {
            const u = uv.getX(i) - Math.floor(uv.getX(i)), v = uv.getY(i) - Math.floor(uv.getY(i));
            const px = Math.min(63, Math.floor(u * 64)), py = Math.min(63, Math.floor((tex.flipY === false ? v : 1 - v) * 64)), k = (py * 64 + px) * 4;
            r += data[k]; gg += data[k + 1]; b += data[k + 2]; n++;
          }
          if (!n) return col;
          col.setRGB(r / n / 255, gg / n / 255, b / n / 255);
          if (tex.encoding === THREE.sRGBEncoding) col.convertSRGBToLinear();
          if (m.mat.color) col.multiply(m.mat.color);
          return col;
        };
        const box = (g) => { g.computeBoundingBox(); return g.boundingBox; };
        const trunkG = m.parts.trunk, crownG = m.parts.crown || m.geo;
        const pieces = [];
        const push = (g, col, topK) => {
          g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
          const p = g.attributes.position, nrm = g.attributes.normal, cc = new Float32Array(p.count * 3);
          g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
          for (let i = 0; i < p.count; i++) {
            const t = (p.getY(i) - y0) / Math.max(0.01, y1 - y0), k = topK ? 0.68 + 0.4 * t + 0.1 * Math.max(0, nrm.getY(i)) : 1;
            cc[i * 3] = col.r * k; cc[i * 3 + 1] = col.g * k; cc[i * 3 + 2] = col.b * k;
          }
          g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
          ['uv'].forEach((a) => g.deleteAttribute && g.attributes[a] && g.deleteAttribute(a));
          pieces.push(g);
        };
        if (trunkG) {
          const b = box(trunkG), w = Math.max(0.12, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.5), h = b.max.y - b.min.y;
          push(new THREE.CylinderGeometry(w * 0.7, w, h, 5).translate((b.min.x + b.max.x) / 2, b.min.y + h / 2, (b.min.z + b.max.z) / 2), avg(trunkG, 0x6b4a2f), false);
        }
        {
          const b = box(crownG), sx = (b.max.x - b.min.x) / 2, sy = (b.max.y - b.min.y) / 2, sz = (b.max.z - b.min.z) / 2;
          const pine = /pine/.test(name), g = pine ? new THREE.ConeGeometry(1, 2, 8) : new THREE.IcosahedronGeometry(1, 1);
          g.scale(sx * (pine ? 1 : 0.92), sy * (pine ? 1 : 0.92), sz * (pine ? 1 : 0.92)).translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
          push(g, avg(crownG, 0x3fbf5a), true);
        }
        let n = 0; pieces.forEach((g) => { n += g.attributes.position.count; });
        const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
        let o = 0;
        pieces.forEach((g) => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
        this._proxyMat = this._proxyMat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
        return (this._proxy[name] = out);
      },
      // detail, proxy: the two instanced meshes of one chunk (same position); list: its trees
      // with their local matrices and world positions.
      // Redraws one tree squashed to `sy` of its height and leaning by `lean` (no arguments: as planted).
      pose(t, sy = 1, lean = 0) {
        const m0 = t.m0 || (t.m0 = t.m.clone());
        t.m.copy(m0);
        if (sy !== 1) t.m.scale(new THREE.Vector3(1, sy, 1));
        if (lean) t.m.multiply(new THREE.Matrix4().makeRotationX(lean));
        this._last = null;
      },
      add(detail, proxy, list) { this.chunks.push({ detail, proxy, list }); this._last = null; },
      update(cam) {
        if (!this.chunks.length || !cam) return;
        const x = cam.position.x, z = cam.position.z, e = cam.matrixWorld.elements;
        const last = this._last;
        // again once the view has moved a few metres or turned a few degrees; the margin below covers less than that
        if (last && Math.hypot(x - last.x, z - last.z) < 5 && last.fx * e[8] + last.fy * e[9] + last.fz * e[10] > 0.9986 && last.fov === cam.fov) return;
        this._last = { x, z, fx: e[8], fy: e[9], fz: e[10], fov: cam.fov };
        const R2 = this.NEAR * this.NEAR, fr = this._fr || (this._fr = new THREE.Frustum()), pm = this._pm || (this._pm = new THREE.Matrix4()), sp = this._sp || (this._sp = new THREE.Sphere());
        fr.setFromProjectionMatrix(pm.copy(cam.matrixWorld).invert().premultiply(cam.projectionMatrix));
        this.chunks.forEach((c) => {
          let k = 0, j = 0;
          for (let i = 0; i < c.list.length; i++) {
            const t = c.list[i], dx = t.wx - x, dz = t.wz - z, d2 = dx * dx + dz * dz;
            // out of view: skipped, with room for the crown, for its shadow, and for the turn until the next look
            sp.center.set(t.wx, 4, t.wz); sp.radius = (d2 < R2 ? 26 : 10) + Math.sqrt(d2) * 0.06;
            if (!fr.intersectsSphere(sp)) continue;
            if (d2 < R2) c.detail.setMatrixAt(k++, t.m); else c.proxy.setMatrixAt(j++, t.m);
          }
          if (k !== c.detail.count || k) { c.detail.count = k; c.detail.instanceMatrix.needsUpdate = true; }
          if (j !== c.proxy.count || j) { c.proxy.count = j; c.proxy.instanceMatrix.needsUpdate = true; }
          c.detail.visible = k > 0; c.proxy.visible = j > 0;
        });
      }
    };
