    // ---------------------------------------------------------------------------------------
    // InstanceMirror: draws many copies of the same small part (pedestrian limbs, item crates,
    // tram wheels, cloud puffs) in one call each.
    // The original meshes stay where they are, so every system keeps moving, hiding and
    // animating them as before; they are only taken out of the drawing (moved to layer 31,
    // which neither the camera nor the shadow camera renders). Each frame their world
    // matrices and visibility are copied into one InstancedMesh per (geometry, material) kind.
    // Parts that differ only in colour share a set and keep their colour per instance; a
    // material whose glow equals its colour (pedestrians) glows per instance too.
    // Copies of a part with several materials (a wheel: tyre and hub) share a set when they use the
    // same material objects.
    // Left alone: crumpling shells (userData.deformMeshes), skinned or morphing meshes, and kinds
    // with a single copy.
    // ---------------------------------------------------------------------------------------
    const InstanceMirror = {
      HIDDEN_LAYER: 31,
      sets: [],
      _geoKey: new WeakMap(),
      _inv: null, _m: null,

      reset() { this.sets = []; },

      // A whole mirrored batch is being replaced. Retire sources and
      // mirrors together because instance meshes borrow source geometry.
      // borrowed: resources other objects still use (the shapes all people share).
      retire(label, roots, borrowed = []) {
        const sets = this.sets.filter(s => s.im.userData.mirror === label);
        retireCityObjects(roots.concat(sets.map(s => s.im)), borrowed);
        this.sets = this.sets.filter(s => !sets.includes(s));
      },

      // Content hash, so parts built from identical but separate geometries share a set.
      _gkey(g) {
        let k = this._geoKey.get(g);
        if (k) return k;
        let h = 2166136261 >>> 0;
        const mix = (arr) => {
          if (!arr) return;
          const u = new Uint32Array(arr.buffer, arr.byteOffset, (arr.byteLength / 4) | 0);
          h = Math.imul(h ^ u.length, 16777619) >>> 0;
          for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
        };
        const a = g.attributes;
        mix(a.position && a.position.array); mix(a.normal && a.normal.array); mix(a.uv && a.uv.array);
        if (g.index) { const ia = g.index.array; mix(ia.BYTES_PER_ELEMENT === 4 ? ia : new Uint32Array(ia)); }
        k = Object.keys(a).sort().join(',') + '#' + h.toString(36) + '#' + (a.position ? a.position.count : 0);
        this._geoKey.set(g, k);
        return k;
      },

      // Material settings except the colour (and a glow that just follows the colour).
      _mkey(mt) {
        const c = (x) => (x && x.isColor ? x.getHexString() : '');
        const t = (x) => (x ? x.uuid : '');
        const glowFollows = !!(mt.emissive && mt.color && mt.emissive.equals(mt.color));
        return [mt.type, glowFollows ? 'glow=' + mt.emissiveIntensity : c(mt.emissive) + '*' + mt.emissiveIntensity,
          t(mt.map), t(mt.emissiveMap), t(mt.normalMap), t(mt.roughnessMap), t(mt.alphaMap),
          mt.roughness, mt.metalness, mt.transparent, mt.opacity, mt.side, mt.depthWrite, mt.depthTest, mt.alphaTest,
          mt.flatShading, mt.fog, mt.blending, mt.vertexColors, mt.polygonOffset, mt.toneMapped, mt.wireframe].join('|');
      },

      _eligible(m, skip) {
        if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || skip.has(m)) return false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (!mats.length || mats.some((t) => !t || t.isShaderMaterial || t.isRawShaderMaterial || t.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile)) return false;
        if (m.morphTargetInfluences || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
        const g = m.geometry;
        return !!(g && g.isBufferGeometry && g.attributes.position && !(g.morphAttributes && Object.keys(g.morphAttributes).length));
      },

      // roots: objects whose meshes should be mirrored; parent: where the instanced meshes live.
      add(roots, parent, label) {
        const skip = new Set();
        const sources = [];
        roots.forEach((r) => {
          if (!r) return;
          const ud = r.userData || {};
          (ud.deformMeshes || []).forEach((m) => skip.add(m));
          r.traverse((o) => { if (this._eligible(o, skip)) sources.push(o); });
        });
        const buckets = new Map();
        sources.forEach((m) => {
          const key = this._gkey(m.geometry) + '|' + (Array.isArray(m.material) ? m.material.map((t) => t.uuid).join() : this._mkey(m.material)) + '|' + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0) + '|' + m.renderOrder;
          let b = buckets.get(key);
          if (!b) { b = []; buckets.set(key, b); }
          b.push(m);
        });
        let made = 0, mirrored = 0;
        buckets.forEach((list) => {
          if (list.length < 2) return;
          const src = list[0], sm = src.material;
          const shared = Array.isArray(sm) || list.every((m) => m.material === sm);
          const glowFollows = !shared && !!(sm.emissive && sm.color && sm.emissive.equals(sm.color));
          const colours = !shared && list.some((m) => !m.material.color || !m.material.color.equals(sm.color));
          // One material object for all copies: draw with it directly, so anything that changes it at
          // run time (night lights, pulsing opacity) still shows.
          const mat = shared ? sm : sm.clone();
          if (colours || glowFollows) {
            mat.color = new THREE.Color(0xffffff);
            if (glowFollows) {
              const ei = sm.emissiveIntensity;
              mat.emissive = new THREE.Color(0x000000);
              mat.onBeforeCompile = (sh) => {
                sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
                  '#include <emissivemap_fragment>\n#if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )\ntotalEmissiveRadiance += vColor.rgb * ' + ei.toFixed(4) + ';\n#endif');
              };
              mat.customProgramCacheKey = () => 'mirrorGlow' + ei.toFixed(4);
            }
          }
          const im = new THREE.InstancedMesh(src.geometry, mat, list.length);
          im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          if (colours || glowFollows) {
            list.forEach((m, i) => im.setColorAt(i, m.material.color || new THREE.Color(0xffffff)));
            im.instanceColor.needsUpdate = true;
          }
          im.castShadow = src.castShadow; im.receiveShadow = src.receiveShadow; im.renderOrder = src.renderOrder;
          im.frustumCulled = false;
          im.matrixAutoUpdate = false;
          im.userData.mirror = label || true;
          parent.add(im);
          list.forEach((m) => m.layers.set(this.HIDDEN_LAYER));
          this.sets.push({ im, list, parent, roots, colours: (colours || glowFollows) ? list.map((m) => (m.material.color || new THREE.Color(0xffffff)).clone()) : null });
          made++; mirrored += list.length;
        });
        return { sources: sources.length, sets: made, mirrored };
      },

      // Visible only if every ancestor up to the set's parent is visible (and still attached).
      _visible(o, stop) {
        while (o) { if (o === stop) return true; if (!o.visible) return false; o = o.parent; }
        return false;
      },

      // Call right before rendering, after the camera is placed. Copies that are out of view are
      // skipped (as the original meshes' own frustum culling would have done).
      update(cam) {
        if (!this.sets.length) return;
        if (!this._inv) { this._inv = new THREE.Matrix4(); this._m = new THREE.Matrix4(); this._fr = new THREE.Frustum(); this._pm = new THREE.Matrix4(); this._sp = new THREE.Sphere(); }
        let fr = null;
        if (cam) {
          cam.updateMatrixWorld();
          this._pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
          fr = this._fr.setFromProjectionMatrix(this._pm);
        }
        const touched = new Set();
        let lastParent = null;
        for (let s = 0; s < this.sets.length; s++) {
          const set = this.sets[s];
          if (!set.parent.parent) continue;
          if (!touched.has(set.roots)) { set.roots.forEach((r) => { if (r && r.parent) r.updateMatrixWorld(true); }); touched.add(set.roots); }
          // The parent (the city group) does not move; its world matrix is current from the last frame.
          if (lastParent !== set.parent) { this._inv.copy(set.parent.matrixWorld).invert(); lastParent = set.parent; }
          const list = set.list, im = set.im, col = set.colours;
          // Visible copies are packed to the front and only those are drawn.
          let n = 0;
          for (let i = 0; i < list.length; i++) {
            const m = list[i];
            if (!m.parent || !this._visible(m, set.parent)) continue;
            if (fr && m.frustumCulled) {
              const g = m.geometry;
              if (!g.boundingSphere) g.computeBoundingSphere();
              this._sp.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
              this._sp.radius *= 1.2;
              if (!fr.intersectsSphere(this._sp)) continue;
            }
            this._m.multiplyMatrices(this._inv, m.matrixWorld);
            im.setMatrixAt(n, this._m);
            if (col) im.setColorAt(n, col[i]);
            n++;
          }
          im.count = n;
          im.visible = n > 0;
          if (col) im.instanceColor.needsUpdate = true;
          im.instanceMatrix.needsUpdate = true;
        }
      }
    };
    window.InstanceMirror = InstanceMirror;
