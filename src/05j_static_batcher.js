
    // ---------------------------------------------------------------------------------------
    // StaticBatcher: after a city is built, the thousands of static meshes (buildings, roofs,
    // windows, road decals, trees, signs) are merged into one mesh per material per 240 m map cell.
    // The picture is identical (same geometry, same material objects, same transforms); only the
    // number of draw calls drops. Frustum culling still works per cell.
    // Left alone: anything another system holds a reference to (world.*), meshes that are hidden,
    // instanced, shader-based or have unusual vertex attributes, and everything spawned after the
    // static city (boss, traffic, items, pads, rings).
    const StaticBatcher = {
      CELL: 480,
      // A material with little to draw in the whole city gets one batch, or a few large ones: a cell of its
      // own for forty vertices costs a draw call and saves nothing. (Shadow casters are drawn twice.)
      WHOLE: 9000, LARGE: 36000,
      last: null,

      _refs() {
        const refs = new Set(), seen = new Set();
        const scan = (v, d) => {
          if (!v || typeof v !== 'object' || seen.has(v) || d > 4) return;
          seen.add(v);
          if (v.isObject3D || v.isMaterial) { refs.add(v); return; }
          if (v instanceof Map) { v.forEach((x) => scan(x, d + 1)); return; }
          if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) scan(v[i], d + 1); return; }
          if (ArrayBuffer.isView(v)) return;
          for (const k in v) { try { scan(v[k], d + 1); } catch (e) {} }
        };
        for (const k in world) scan(world[k], 0);
        return refs;
      },

      _eligible(m, refs) {
        if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || refs.has(m)) return false;
        if (m.morphTargetInfluences || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
        if (m.children && m.children.length) return false;  // keep parents of other objects intact
        const g = m.geometry;
        if (!g || !g.isBufferGeometry) return false;
        const keys = Object.keys(g.attributes).sort().join(',');
        if (keys !== 'normal,position,uv') return false;
        if (g.morphAttributes && Object.keys(g.morphAttributes).length) return false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          if (!mt || mt.isShaderMaterial || mt.isRawShaderMaterial) return false;
          // Transparent pieces are sorted back to front per object; merging would change which one
          // wins where they overlap, so they stay as they are.
          // Flat ground decals drawn in their own layer before everything else (negative renderOrder,
          // no depth writes) are the exception: copies of one material give the same picture in any order.
          if (mt.polygonOffset) return false;
          if (mt.transparent && !(m.renderOrder < 0 && mt.depthWrite === false && mt.blending === THREE.NormalBlending)) return false;
        }
        return true;
      },

      // Splits a mesh into (material, index list) parts; multi-material meshes use their groups.
      _parts(m) {
        const g = m.geometry, n = g.index ? g.index.count : g.attributes.position.count;
        if (!Array.isArray(m.material)) {
          const s = g.drawRange.start, c = Math.min(g.drawRange.count, n - s);
          return [{ mat: m.material, start: s, count: c }];
        }
        return g.groups.map((gr) => ({ mat: m.material[gr.materialIndex], start: gr.start, count: gr.count })).filter((p) => p.mat && p.count > 0);
      },

      // Materials with identical settings are shared, so buildings that each got their own copy of the
      // same facade material can land in one batch. Only plain lit/unlit materials are considered.
      _matKey(mt, refs) {
        // A material another system holds on to (e.g. world.asphaltMaterial, tuned by the weather) keeps its identity.
        if (refs && refs.has(mt)) return mt.uuid;
        // Road layers (asphalt, patches, paint) draw without depth writes; which layer ends on top follows
        // the material's id, so these keep their own material object.
        if (mt.depthWrite === false) return mt.uuid;
        if (!(mt.isMeshStandardMaterial || mt.isMeshBasicMaterial || mt.isMeshLambertMaterial || mt.isMeshPhongMaterial)) return mt.uuid;
        const c = (x) => (x && x.isColor ? x.getHexString() : '');
        const t = (x) => (x ? x.uuid : '');
        return [mt.type, c(mt.color), c(mt.emissive), mt.emissiveIntensity, t(mt.map), t(mt.emissiveMap), t(mt.normalMap), t(mt.roughnessMap), t(mt.alphaMap),
          mt.roughness, mt.metalness, mt.transparent, mt.opacity, mt.side, mt.depthWrite, mt.depthTest, mt.alphaTest, mt.flatShading, mt.fog,
          mt.blending, mt.vertexColors, mt.polygonOffset, mt.polygonOffsetFactor, mt.polygonOffsetUnits, mt.toneMapped, mt.wireframe, mt.envMapIntensity].join('|');
      },

      // Static scenery: direct meshes plus the leaf meshes of unreferenced static groups (lamps, trees, benches).
      _collect(candidates, refs) {
        const out = [];
        candidates.forEach((o) => {
          if (o.isMesh) { out.push(o); return; }
          if (!o.isGroup || refs.has(o) || !o.visible) return;
          let ok = true;
          o.traverse((x) => { if (x !== o && refs.has(x)) ok = false; if (!x.visible) ok = false; });
          if (!ok) return;
          o.traverse((x) => { if (x.isMesh) out.push(x); });
        });
        return out;
      },

      merge(group, candidates) {
        const t0 = performance.now();
        const refs = this._refs();
        candidates = this._collect(candidates, refs);
        const canon = new Map();
        const inv = new THREE.Matrix4();
        const buckets = new Map();
        const geomUse = new Map(), load = new Map(), parts = [];
        let merged = 0;
        group.updateMatrixWorld(true);
        inv.copy(group.matrixWorld).invert();
        const box = new THREE.Box3(), ctr = new THREE.Vector3();
        candidates.forEach((m) => {
          if (!this._eligible(m, refs)) return;
          const g = m.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
          box.copy(g.boundingBox).applyMatrix4(rel);
          box.getCenter(ctr);
          // Thin city-wide layers (kerb strips) are cheap to draw but would add a batch per cell:
          // they ask for one batch for the whole map instead.
          const wide = m.userData && m.userData.batchWide;
          this._parts(m).forEach((p) => {
            const mk = this._matKey(p.mat, refs);
            if (!canon.has(mk)) canon.set(mk, p.mat);
            const mt = canon.get(mk);
            const kind = `${mt.uuid}|${m.renderOrder}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}${m.frustumCulled ? 1 : 0}`;
            load.set(kind, (load.get(kind) || 0) + p.count * (m.castShadow ? 2 : 1));
            parts.push({ kind, wide, x: ctr.x, z: ctr.z, mt, m, rel, start: p.start, count: p.count });
          });
          geomUse.set(g, (geomUse.get(g) || 0) + 1);
          merged++;
        });

        parts.forEach((p) => {
          const n = load.get(p.kind), cell = p.wide || n <= this.WHOLE ? 0 : (n <= this.LARGE ? this.CELL * 2 : this.CELL);
          const key = (cell ? `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}` : 'all') + '|' + p.kind;
          let b = buckets.get(key);
          if (!b) { b = { mat: p.mt, mesh: p.m, items: [] }; buckets.set(key, b); }
          b.items.push({ m: p.m, rel: p.rel, start: p.start, count: p.count });
        });

        const removed = new Set();
        const v = new THREE.Vector3(), nrm = new THREE.Matrix3();
        let made = 0;
        buckets.forEach((b) => {
          // Single-item buckets are rebuilt too (same cost) so every part of a multi-material mesh is covered.
          // Count vertices after compaction.
          const maps = b.items.map((it) => {
            const gi = it.m.geometry.index, idx = gi ? gi.array : null, map = new Map();
            for (let i = it.start; i < it.start + it.count; i++) { const k = idx ? idx[i] : i; if (!map.has(k)) map.set(k, map.size); }
            return map;
          });
          const nv = maps.reduce((s, mp) => s + mp.size, 0);
          const ni = b.items.reduce((s, it) => s + it.count, 0);
          const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
          const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
          let vo = 0, io = 0;
          b.items.forEach((it, n) => {
            const g = it.m.geometry, idx = g.index ? g.index.array : null, map = maps[n];
            const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
            nrm.getNormalMatrix(it.rel);
            map.forEach((dst, src) => {
              v.fromBufferAttribute(P, src).applyMatrix4(it.rel);
              pos[(vo + dst) * 3] = v.x; pos[(vo + dst) * 3 + 1] = v.y; pos[(vo + dst) * 3 + 2] = v.z;
              v.fromBufferAttribute(N, src).applyMatrix3(nrm).normalize();
              nor[(vo + dst) * 3] = v.x; nor[(vo + dst) * 3 + 1] = v.y; nor[(vo + dst) * 3 + 2] = v.z;
              uv[(vo + dst) * 2] = U.getX(src); uv[(vo + dst) * 2 + 1] = U.getY(src);
            });
            // Mirrored transforms flip the winding; swap two corners so faces keep their side.
            const flip = it.rel.determinant() < 0;
            for (let i = it.start; i < it.start + it.count; i += 3) {
              const a = map.get(idx ? idx[i] : i) + vo, c1 = map.get(idx ? idx[i + 1] : i + 1) + vo, c2 = map.get(idx ? idx[i + 2] : i + 2) + vo;
              index[io++] = a; index[io++] = flip ? c2 : c1; index[io++] = flip ? c1 : c2;
            }
            vo += map.size;
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
          geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          geo.setIndex(new THREE.BufferAttribute(index, 1));
          geo.computeBoundingSphere(); geo.computeBoundingBox();
          const mesh = new THREE.Mesh(geo, b.mat);
          const src = b.mesh;
          mesh.renderOrder = src.renderOrder; mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow; mesh.frustumCulled = src.frustumCulled;
          mesh.matrixAutoUpdate = false; mesh.updateMatrix();
          mesh.userData.staticBatch = b.items.length;
          group.add(mesh);
          made++;
          b.items.forEach((it) => removed.add(it.m));
        });

        let gone = 0;
        removed.forEach((m) => {
          if (m.parent) m.parent.remove(m);
          gone++;
          const g = m.geometry, n = (geomUse.get(g) || 1) - 1;
          geomUse.set(g, n);
          if (n <= 0) g.dispose();
        });
        // Groups whose meshes all went into batches are dropped too (fewer objects to walk every frame).
        group.children.slice().forEach((o) => {
          if (!o.isGroup) return;
          let left = 0; o.traverse((x) => { if (x !== o && !x.isGroup) left++; });
          if (!left && !refs.has(o)) group.remove(o);
        });
        this.last = { candidates: candidates.length, materials: canon.size, eligible: merged, batches: made, removed: gone, ms: Math.round(performance.now() - t0) };
        return this.last;
      }
    };
    window.StaticBatcher = StaticBatcher;

    // ShadowCasters: the sun's shadow map spreads 2048 texels over 280 m, about 0.14 m each. A piece
    // smaller than a few texels (a bolt, a lamp lens, a trim strip) or lying flat on the ground (a pad,
    // a decal) throws a shadow nobody can see, yet costs a draw in the shadow pass every frame.
    // trim() stops those casting; everything else keeps its shadow.
    const ShadowCasters = {
      MIN_SIZE: 0.35, FLAT_H: 0.3, FLAT_TOP: 0.6,
      _box: null,
      // Size from the geometry and the world scale, so a part inside a moving model is judged by its
      // own size and not by where it happens to be.
      unseen(m) {
        const g = m.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        if (!this._box) { this._box = new THREE.Box3(); this._s = new THREE.Vector3(); }
        const box = this._box.copy(g.boundingBox).applyMatrix4(m.matrixWorld);
        if (box.isEmpty()) return false;
        const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y, sz = box.max.z - box.min.z;
        if (Math.max(sx, sy, sz) < this.MIN_SIZE) return true;
        return sy < this.FLAT_H && box.max.y < this.FLAT_TOP && !m.userData.moves;
      },
      trim(root) {
        if (!root) return 0;
        let n = 0;
        root.updateMatrixWorld(true);
        root.traverse((m) => {
          if (!m.isMesh || !m.castShadow || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry) return;
          if (this.unseen(m)) { m.castShadow = false; n++; }
        });
        return n;
      }
    };
    window.ShadowCasters = ShadowCasters;
