    // =========================================================================
    // 8L. STAR SHOP AND UPGRADE PARTS
    //     Stars earned in cities and special stages buy parts:
    //       - three shared slots (engine, body, ram), three levels each, used by every mount
    //       - one core per mount (two levels) that changes that mount's skill
    //     Owned parts are fitted automatically and show on the mount in 3D.
    //     Spent stars are worked out from the owned levels, so cloud merges only keep the higher levels.
    // =========================================================================
    const PART_SLOTS = {
      engine: {
        icon: '🔥', ko: '부스터 엔진', en: 'Booster Engine', prices: [2, 3, 4],
        lv: [
          { ko: '최고 속도가 올라가요', en: 'Higher top speed' },
          { ko: '출발과 가속이 빨라져요', en: 'Quicker acceleration' },
          { ko: '게이지가 더 빨리 차요', en: 'The gauge fills faster' }
        ],
        lookKo: '뒤쪽 쌍발 부스터, 터보 핀, 푸른 화염', lookEn: 'Twin rear boosters, turbo fins, blue flames'
      },
      body: {
        icon: '🛡️', ko: '강화 장갑', en: 'Armor Plating', prices: [2, 3, 4],
        lv: [
          { ko: '부딪혀도 덜 다쳐요', en: 'Hits hurt less' },
          { ko: '하트가 하나 늘어요', en: 'One more heart' },
          { ko: '맞은 뒤 보호 시간이 길어져요', en: 'Longer protection after a hit' }
        ],
        lookKo: '카본 측면 장갑, 네온 이음새, 보호막 링', lookEn: 'Carbon side armor, neon seams, shield ring'
      },
      ram: {
        icon: '🔱', ko: '돌격 램', en: 'Battle Ram', prices: [2, 3, 4],
        lv: [
          { ko: '들이받기가 강해져요', en: 'Harder rams' },
          { ko: '콤보가 더 오래 이어져요', en: 'Combos last longer' },
          { ko: '콤보가 이어질수록 더 강해져요', en: 'Long combos hit harder' }
        ],
        lookKo: '크롬 램 바, 쐐기 스파이크, 달아오른 날', lookEn: 'Chrome ram bar, wedge spikes, glowing edge'
      }
    };

    const PART_CORES = {
      car: { color: 0xff5a36, prices: [2, 4],
        lv: [{ ko: '니트로 견인이 더 오래가요', en: 'Nitro Tow lasts longer' },
             { ko: '견인 중에 들이받으면 게이지가 차요', en: 'Ramming while towing fills the gauge' }] },
      bike: { color: 0x22d3ee, prices: [2, 4],
        lv: [{ ko: '고스트 위브가 더 오래가요', en: 'Ghost Weave lasts longer' },
             { ko: '통과한 차량마다 게이지 충전', en: 'Every car you phase through charges boost' }] },
      hippo: { color: 0xa855f7, prices: [2, 4],
        lv: [{ ko: '불도저 돌진이 더 오래가요', en: 'Bulldozer lasts longer' },
             { ko: '벽에 몰아붙이면 훨씬 아파요', en: 'Wall slams hit much harder' }] },
      dino: { color: 0x84cc16, prices: [2, 4],
        lv: [{ ko: '포효의 기절이 더 오래가요', en: 'The roar stuns for longer' },
             { ko: '포효가 더 멀리 닿고, 기절한 몬스터가 더 아파해요', en: 'A wider roar; stunned monsters take harder hits' }] }
    };

    const Parts = {
      KEY: 'globerun_parts_v1',
      state: { engine: 0, body: 0, ram: 0, core: { car: 0, bike: 0, hippo: 0, dino: 0 } },
      _base: {},

      // The price lists define the only valid levels. Merge valid purchases
      // field by field: a broken save must not erase a paid level, grant an
      // impossible one, or make the star ledger non-finite.
      _mergeLevels(...sources) {
        const out = { engine: 0, body: 0, ram: 0, core: { car: 0, bike: 0, hippo: 0, dino: 0 } };
        const merge = (target, values, catalog) => {
          if (!values || typeof values !== 'object' || Array.isArray(values)) return;
          for (const k of Object.keys(catalog)) {
            if (!Object.prototype.hasOwnProperty.call(values, k)) continue;
            const raw = values[k];
            const level = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
            if (Number.isInteger(level) && level >= 0 && level <= catalog[k].prices.length) {
              target[k] = Math.max(target[k], level);
            }
          }
        };
        for (const parts of sources) {
          merge(out, parts, PART_SLOTS);
          merge(out.core, parts?.core, PART_CORES);
        }
        return out;
      },
      load() { this.state = SaveStore.read(this.KEY, this.state); },
      // Purchases are permanent within one tour. Read other tabs' upgrades into
      // a copy so a retried cloud transaction cannot change the active mount.
      snapshot(remote) { return SaveStore.read(this.KEY, this.state, remote); },
      save() {
        this.state = this.snapshot();
        SaveStore.write(this.KEY, this.state);
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      merge(o) {
        this.state = this.snapshot(o);
        SaveStore.write(this.KEY, this.state);
      },
      // Two devices can each spend the same stars on different parts. Merging keeps the higher
      // level of each and never takes a bought part back. The balance stays at zero until the
      // stars earned catch up with the stars spent.

      lv(slot) { return this.state[slot] || 0; },
      core(mountId) { return (this.state.core || {})[mountId || app.mountId] || 0; },

      // ---- stars ---------------------------------------------------------------------------
      earned() { const s = app.cityStars || {}; return Object.keys(s).reduce((a, k) => a + (s[k] || 0), 0); },
      spent() {
        let n = 0;
        ['engine', 'body', 'ram'].forEach((k) => { for (let i = 0; i < this.lv(k); i++) n += PART_SLOTS[k].prices[i]; });
        Object.keys(PART_CORES).forEach((m) => { for (let i = 0; i < this.core(m); i++) n += PART_CORES[m].prices[i]; });
        return n;
      },
      balance() { return Math.max(0, this.earned() - this.spent()); },
      open() { return countClearedWorldRegions() >= 1 || this.earned() > 0; },

      // Read upgrades purchased in another tab before displaying the garage,
      // spending stars, or fitting the next run. Do not change an active run
      // just because a storage event or a cloud payload snapshot arrived.
      refreshLocal() {
        if (CloudSave.staleTab()) return false;
        const next = this.snapshot();
        const changed = Object.keys(PART_SLOTS).some(k => this.lv(k) !== next[k])
          || Object.keys(PART_CORES).some(k => this.core(k) !== next.core[k]);
        this.state = next;
        if (changed) this.applyMount();
        return true;
      },

      buy(kind, id, expectedLevel, expectedTour = currentTourId()) {
        if (expectedTour !== currentTourId() || !refreshStoredTourProgress() || !this.refreshLocal()) return false;
        const isCore = kind === 'core';
        const cur = isCore ? this.core(id) : this.lv(id);
        const prices = isCore ? PART_CORES[id].prices : PART_SLOTS[id].prices;
        // The displayed price belongs to a specific level. A stale button
        // must not buy the next (possibly more expensive) tier instead.
        if (expectedLevel != null && cur !== expectedLevel) return false;
        if (cur >= prices.length) return false;
        if (this.balance() < prices[cur]) return false;
        if (isCore) this.state.core[id] = cur + 1; else this.state[id] = cur + 1;
        this.save();
        this.applyMount();
        if (typeof Trophies !== 'undefined') Trophies.checkState();
        return true;
      },

      // ---- gameplay effects ----------------------------------------------------------------
      // Speed and acceleration are written into MOUNTS from the untouched base values.
      applyMount() {
        Object.keys(MOUNTS).forEach((id) => {
          const m = MOUNTS[id];
          if (!this._base[id]) this._base[id] = { maxKmh: m.maxKmh, boostKmh: m.boostKmh, accel: m.accel };
          const b = this._base[id];
          const sp = this.lv('engine') >= 1 ? 1.04 : 1, ac = this.lv('engine') >= 2 ? 1.08 : 1;
          m.maxKmh = Math.round(b.maxKmh * sp); m.boostKmh = Math.round(b.boostKmh * sp); m.accel = b.accel * ac;
        });
        this.fitAll();
      },
      extraHearts() { return this.lv('body') >= 2 ? 1 : 0; },
      damageTakenMult() { return this.lv('body') >= 1 ? 0.85 : 1; },
      extraInvuln() { return this.lv('body') >= 3 ? 0.5 : 0; },
      bpMult() { return this.lv('engine') >= 3 ? 1.15 : 1; },
      ramMult() {
        let m = this.lv('ram') >= 1 ? 1.10 : 1;
        // Dino core II: a stunned monster takes more damage.
        const b = world.boss;
        if (app.mountId === 'dino' && this.core('dino') >= 2 && b && b.stunTimer > 0) m *= 1.25;
        return m;
      },
      comboWindowMult() { return this.lv('ram') >= 2 ? 1.3 : 1; },
      comboLateMult(count) { return (this.lv('ram') >= 3 && count >= 3) ? 1.25 : 1; },

      // Boost gauge charge: every increase is scaled once, wherever it comes from.
      hookBoostGauge() {
        if (this._bgHooked) return;
        this._bgHooked = true;
        let v = app.boostGauge || 0;
        Object.defineProperty(app, 'boostGauge', {
          configurable: true, enumerable: true,
          get() { return v; },
          set(n) {
            const mult = Parts.bpMult();
            if (mult !== 1 && n > v && app.mode === 'driving') n = Math.min(100, v + (n - v) * mult);
            v = n;
          }
        });
      },

      // ---- 3D parts on the mounts ----------------------------------------------------------
      _mats: null,
      mats() {
        if (this._mats) return this._mats;
        const std = (c, r, m, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e || 0x000000 });
        const glow = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
        this._mats = {
          chrome: std(0xf1f5f9, 0.22, 0.7),
          gun: std(0x334155, 0.3, 0.8),
          carbon: std(0x111827, 0.45, 0.5),
          orange: std(0xf97316, 0.35, 0.4, 0x7c2d12),
          neon: new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
          hot: new THREE.MeshBasicMaterial({ color: 0xff7a1a }),
          flame: glow(0x3b82f6, 0.5),
          flameCore: glow(0x67e8f9, 0.55),
          shield: glow(0x22d3ee, 0.22)
        };
        return this._mats;
      },

      // Torso box in the mount's own space: the largest solid mesh (car body, hippo belly,
      // dino chest). Parts hang on the torso so they sit right on every mount shape.
      _box(mount) {
        if (mount.userData._partsBox) return mount.userData._partsBox;
        mount.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(mount.matrixWorld).invert();
        const rider = mount.userData.rider;
        const all = new THREE.Box3(), tmp = new THREE.Box3(), rel = new THREE.Matrix4();
        let best = null, bestVol = 0;
        const solids = [];
        mount.traverse((o) => {
          if (!o.isMesh || o.userData.isPart || o.material.type === 'MeshBasicMaterial' || o.material.transparent) return;  // skip flames and glows
          for (let v = o; v && v !== mount; v = v.parent) if (!v.visible) return;          // skip hidden fallback bodies
          let p = o; while (p && p !== mount) { if (p === rider) return; p = p.parent; }
          solids.push(o);
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          // straight into the mount's space (not through a world box, which a turned ride would inflate)
          tmp.copy(o.geometry.boundingBox).applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
          all.union(tmp);
          const sz = tmp.getSize(new THREE.Vector3()), vol = sz.x * sz.y * sz.z;
          if (vol > bestVol) { bestVol = vol; best = tmp.clone(); }
        });
        const id = Object.keys(mountMeshes).find((k) => mountMeshes[k] === mount);
        // The bike has no big body: use its whole frame.
        const torso = (id === 'bike' || !best) ? all.clone() : best;
        if (id === 'bike') { torso.min.y = all.min.y + (all.max.y - all.min.y) * 0.3; torso.max.y = all.min.y + (all.max.y - all.min.y) * 0.75; torso.min.x = -0.34; torso.max.x = 0.34; }
        const out = { torso, all, solids };
        mount.userData._partsBox = out;
        return out;
      },

      // Where the ride's own body is, in the mount's space: a ray from far outside along `dir`
      // (a local direction) through (x, y, z) onto the solid meshes, ignoring the rider and parts.
      // Returns the local hit point, or null. Parts are seated on what this finds, never on the
      // bounding box, which floats above a low hood or deck.
      _surface(mount, B, x, y, z, dir) {
        if (!B.solids || !B.solids.length) return null;
        mount.updateMatrixWorld(true);
        const big = (B.all.max.y - B.all.min.y) + (B.all.max.z - B.all.min.z) + 4;
        const from = new THREE.Vector3(x, y, z).addScaledVector(dir, -big);
        const o = mount.localToWorld(from.clone()), d = dir.clone().transformDirection(mount.matrixWorld);
        const ray = new THREE.Raycaster(o, d, 0, big * 2.5);
        const hit = ray.intersectObjects(B.solids, false)[0];
        return hit ? mount.worldToLocal(hit.point.clone()) : null;
      },
      // Height of the body's top surface at (x, z); the torso top when nothing is there.
      _topAt(mount, B, x, z) {
        const h = this._surface(mount, B, x, 0, z, new THREE.Vector3(0, -1, 0));
        return h ? h.y : B.torso.max.y;
      },

      fitAll() { if (typeof mountMeshes !== 'undefined') Object.keys(mountMeshes).forEach((id) => this.fit(mountMeshes[id], id)); },

      // Each fitted kit owns its geometries and its non-palette materials.
      // The mount owns one reference; a garage clone borrows another. A kit
      // can be replaced by a purchase, a cloud merge, a tour reset or a late
      // sculpt load while that clone is still visible. Dispose only after the
      // final owner releases it, never dispose the shared palette or base ride.
      _kitRefs: new WeakMap(),
      retainKit(kit) {
        this._kitRefs.set(kit, (this._kitRefs.get(kit) || 0) + 1);
      },
      releaseKit(kit) {
        const n = this._kitRefs.get(kit);
        if (!n) return;
        if (n > 1) { this._kitRefs.set(kit, n - 1); return; }
        this._kitRefs.delete(kit);
        const shared = new Set(Object.values(this._mats || {})), geos = new Set(), mats = new Set();
        kit.traverse(o => {
          if (o.geometry) geos.add(o.geometry);
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(m => { if (m && !shared.has(m)) mats.add(m); });
        });
        geos.forEach(g => g.dispose());
        mats.forEach(m => m.dispose());
      },

      // Builds the parts kit for one mount from the owned levels (rebuilt after every purchase).
      fit(mount, mountId) {
        if (!mount) return;
        const old = mount.userData.partsKit;
        if (old) { mount.remove(old); this.releaseKit(old); }
        const kit = new THREE.Group(); kit.userData.isPart = true;
        const M = this.mats(), B = this._box(mount), T = B.torso;
        const w = T.max.x - T.min.x, h = T.max.y - T.min.y, len = T.max.z - T.min.z;
        const cx = (T.max.x + T.min.x) / 2, cy = (T.max.y + T.min.y) / 2, cz = (T.max.z + T.min.z) / 2;
        const s = Math.max(0.7, Math.min(1.5, (w + h) / 2.4));    // part scale from torso size
        const add = (geo, mat, x, y, z, rx, ry, rz, parent) => {
          const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0);
          m.userData.isPart = true; (parent || kit).add(m); return m;
        };
        kit.userData.flames = []; kit.userData.cores = []; kit.userData.rings = [];

        // Engine: twin rear boosters -> turbo fins on the boosters -> blue flame plumes.
        const eng = this.lv('engine');
        if (eng >= 1) {
          [-1, 1].forEach((side) => {
            const pod = new THREE.Group(); pod.userData.isPart = true;
            pod.position.set(cx + side * w * 0.32, cy + h * 0.08, T.min.z + 0.12 * s); kit.add(pod);
            add(new THREE.CylinderGeometry(0.16 * s, 0.2 * s, 0.6 * s, 16), M.gun, 0, 0, 0.12 * s, Math.PI / 2, 0, 0, pod);
            add(new THREE.CylinderGeometry(0.205 * s, 0.205 * s, 0.1 * s, 16), M.orange, 0, 0, 0.3 * s, Math.PI / 2, 0, 0, pod);
            add(new THREE.TorusGeometry(0.18 * s, 0.035 * s, 8, 18), M.chrome, 0, 0, -0.18 * s, 0, 0, 0, pod);
            add(new THREE.CircleGeometry(0.15 * s, 16), M.neon, 0, 0, -0.19 * s, 0, Math.PI, 0, pod);
            if (eng >= 2) {
              const fin = add(new THREE.BoxGeometry(0.04 * s, 0.32 * s, 0.42 * s), M.carbon, side * 0.05 * s, 0.26 * s, 0.08 * s, 0.25, 0, side * 0.25, pod);
              add(new THREE.BoxGeometry(0.045 * s, 0.035 * s, 0.43 * s), M.neon, 0, 0.16 * s, 0, 0, 0, 0, fin);
            }
            if (eng >= 3) {
              kit.userData.flames.push(add(new THREE.ConeGeometry(0.15 * s, 0.95 * s, 14, 1, true), M.flame, 0, 0, -0.66 * s, -Math.PI / 2, 0, 0, pod));
              kit.userData.flames.push(add(new THREE.ConeGeometry(0.07 * s, 0.55 * s, 10, 1, true), M.flameCore, 0, 0, -0.45 * s, -Math.PI / 2, 0, 0, pod));
            }
          });
        }

        // Body: carbon side armor with a neon seam -> chrome shoulder guards -> shield ring.
        const body = this.lv('body');
        if (body >= 1) {
          [-1, 1].forEach((side) => {
            const plate = add(new THREE.BoxGeometry(0.07 * s, h * 0.34, len * 0.5), M.carbon, T.max.x * side + side * 0.03 * s, cy, cz, 0, 0, side * 0.12);
            add(new THREE.BoxGeometry(0.075 * s, 0.035 * s, len * 0.48), M.neon, side * 0.005, h * 0.07, 0, 0, 0, 0, plate);
            add(new THREE.BoxGeometry(0.075 * s, h * 0.08, len * 0.12), M.orange, side * 0.005, -h * 0.06, len * 0.15, 0, 0, 0, plate);
          });
        }
        if (body >= 2) {
          [-1, 1].forEach((side) => {
            // A dome on each front fender, set into the body where it actually is.
            const gx = T.max.x * side * 0.85, gz = T.max.z - len * 0.22;
            const g = add(new THREE.SphereGeometry(0.2 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.chrome, gx, this._topAt(mount, B, gx, gz) - 0.03 * s, gz, 0, 0, side * -0.5);
            g.userData.seat = true;
          });
        }
        if (body >= 3) {
          const ring = add(new THREE.TorusGeometry(Math.max(w, len) * 0.62, 0.03 * s, 8, 48), M.shield, cx, B.all.min.y + 0.08, cz, Math.PI / 2);
          ring.userData.spin = 'z'; kit.userData.rings.push(ring);
        }

        // Ram: chrome ram bar on the torso front -> wedge spikes -> red-hot spike tips.
        const ram = this.lv('ram');
        if (ram >= 1) {
          // The bar touches the front of the body at its height (the most forward point across it).
          const ry = cy - h * 0.12;
          let front = -Infinity;
          [-0.3, 0, 0.3].forEach((k) => { const f = this._surface(mount, B, cx + k * w, ry, 0, new THREE.Vector3(0, 0, -1)); if (f) front = Math.max(front, f.z); });
          const rz = (front > -Infinity ? front : T.max.z) + 0.05 * s;
          add(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, w * 0.92, 12), M.chrome, cx, ry, rz, 0, 0, Math.PI / 2).userData.front = true;
          [-1, 1].forEach((side) => add(new THREE.BoxGeometry(0.08 * s, 0.08 * s, 0.22 * s), M.gun, cx + side * w * 0.3, ry, rz - 0.1 * s));
          if (ram >= 2) {
            [-1, 0, 1].forEach((k) => {
              add(new THREE.ConeGeometry(0.09 * s, 0.4 * s, 10), M.chrome, cx + k * w * 0.27, ry, rz + 0.2 * s, Math.PI / 2);
              if (ram >= 3) add(new THREE.ConeGeometry(0.045 * s, 0.16 * s, 8), M.hot, cx + k * w * 0.27, ry, rz + 0.36 * s, Math.PI / 2);
            });
          }
        }

        // Core: a crystal in the mount's colour, pulsing; core II adds an orbiting ring.
        const cl = this.core(mountId);
        if (cl >= 1) {
          const col = PART_CORES[mountId].color;
          const cMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 });
          // The crystal stands on a socket bolted to the rear deck, where the deck actually is.
          const kz = T.min.z + len * 0.2, deck = this._topAt(mount, B, cx, kz), ky = deck + 0.2 * s;
          add(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 0.1 * s, 12), M.gun, cx, deck + 0.03 * s, kz).userData.seat = true;
          add(new THREE.TorusGeometry(0.2 * s, 0.03 * s, 8, 20), M.chrome, cx, ky, kz);
          kit.userData.cores.push(add(new THREE.OctahedronGeometry(0.15 * s, 0), cMat, cx, ky, kz));
          kit.userData.cores.push(add(new THREE.SphereGeometry(0.25 * s, 14, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), cx, ky, kz));
          if (cl >= 2) {
            const orbit = add(new THREE.TorusGeometry(0.31 * s, 0.018 * s, 6, 32), new THREE.MeshBasicMaterial({ color: col }), cx, ky, kz, 1.1, 0, 0.4);
            orbit.userData.spin = 'y'; kit.userData.rings.push(orbit);
          }
        }

        mount.add(kit);
        this.retainKit(kit);
        mount.userData.partsKit = kit;
      },

      // Pulse cores, spin rings, size the flames with speed and boost.
      update(dt) {
        if (typeof mountMeshes === 'undefined') return;
        const t = performance.now() * 0.001;
        const boost = (app.boostTimer > 0 || app.superDashTimer > 0) ? 1 : 0;
        const spd = Math.min(1, Math.abs(app.speed || 0) / 50);
        Object.keys(mountMeshes).forEach((id) => {
          const kit = mountMeshes[id] && mountMeshes[id].userData.partsKit;
          if (!kit || !mountMeshes[id].visible) return;
          kit.userData.cores.forEach((c, i) => {
            c.rotation.y += dt * 1.8;
            const k = 1 + Math.sin(t * 4 + i) * 0.08;
            c.scale.setScalar(i % 2 ? k * 1.05 : k);
          });
          kit.userData.rings.forEach((r) => { if (r.userData.spin === 'z') r.rotation.z += dt * 0.6; else r.rotation.y += dt * 2.4; });
          const f = 0.35 + spd * 0.5 + boost * 0.9 + Math.sin(t * 30) * 0.06;
          kit.userData.flames.forEach((fl) => { fl.scale.set(1, Math.max(0.2, f), 1); });
        });
      }
    };
    SaveStore.bind(Parts.KEY, (...s) => Parts._mergeLevels(...s));
    Parts.load();

    // ---------------------------------------------------------------------------------------
    // Star garage: shop screen with a turntable preview of the chosen mount wearing its parts.
    const StarShop = {
      mountId: 'car', _r: null, _scene: null, _cam: null, _obj: null, _raf: 0, _spin: 0, _pop: 0,

      syncButton() {
        const t = document.getElementById('shopStarText');
        if (t) t.textContent = String(Parts.balance());
        const b = document.getElementById('garageBtn');
        if (b) { b.classList.toggle('locked', !Parts.open()); b.classList.toggle('can-buy', Parts.open() && this.canBuyAny()); }
        this.maybeGuide();
        if (typeof syncMountSkillInfo === 'function') syncMountSkillInfo();
        const modal = document.getElementById('shopModal');
        if (modal && !modal.classList.contains('hidden')) {
          this.render(); this._buildPreview();
        }
      },
      // True when at least one part is affordable right now.
      canBuyAny() {
        const bal = Parts.balance();
        const slot = ['engine', 'body', 'ram'].some((k) => Parts.lv(k) < 3 && bal >= PART_SLOTS[k].prices[Parts.lv(k)]);
        const core = Object.keys(PART_CORES).some((m) => Parts.core(m) < 2 && bal >= PART_CORES[m].prices[Parts.core(m)]);
        return slot || core;
      },
      // First time parts are affordable: a NEW badge on the garage button (no floating bubble).
      maybeGuide() {
        let seen = false; try { seen = localStorage.getItem('globerun_garage_hint') === '1'; } catch (e) {}
        const b = document.getElementById('garageBtn');
        if (b) b.classList.toggle('garage-new', !seen && Parts.open() && this.canBuyAny());
      },

      open() {
        if (app.mode !== 'globe' || app.cityLoading || !refreshStoredTourProgress() || !Parts.refreshLocal()) return;
        SoundStudio.unlock(); SoundStudio.playUiTick();
        if (!Parts.open()) {
          FirstRun.callout(app.lang === 'en' ? 'LOCKED' : '잠겨 있어요', app.lang === 'en' ? 'Conquer your first city to open the garage.' : '첫 도시를 정복하면 정비소가 열려요.', '#facc15');
          return;
        }
        this.mountId = app.mountId || 'car';
        try { localStorage.setItem('globerun_garage_hint', '1'); } catch (e) {}
        const gb = document.getElementById('garageBtn'); if (gb) gb.classList.remove('garage-new');
        document.getElementById('shopModal').classList.remove('hidden');
        this.render();
        this._startPreview();
      },
      close() {
        SoundStudio.playUiTick();
        document.getElementById('shopModal').classList.add('hidden');
        cancelAnimationFrame(this._raf); this._raf = 0;
        this._releasePreview();
        this.syncButton();
      },

      render() {
        const en = app.lang === 'en', tour = currentTourId();
        document.getElementById('shopBalance').textContent = String(Parts.balance());
        const row = document.getElementById('shopMountRow');
        row.innerHTML = Object.keys(PART_CORES).map((id) => `<button type="button" data-m="${id}" class="${id === this.mountId ? 'on' : ''}">${MOUNTS[id].emoji}${Parts.core(id) ? `<i>${'◆'.repeat(Parts.core(id))}</i>` : ''}</button>`).join('');
        row.querySelectorAll('button').forEach((b) => b.onclick = Gate.onInput(() => { SoundStudio.playUiTick(); this.mountId = b.dataset.m; this.render(); this._buildPreview(); }));

        const item = (kind, id, icon, name, prices, level, effects, look) => {
          const max = level >= prices.length, price = max ? 0 : prices[level];
          const can = !max && Parts.balance() >= price;
          const next = max ? (en ? 'MAX: all upgrades fitted' : '최대 단계: 모두 장착') : (en ? `Next: ${effects[level].en}` : `다음: ${effects[level].ko}`);
          return `<div class="shop-item wood-subslot ${max ? 'maxed' : ''}">
            <div class="si-icon">${icon}</div>
            <div class="si-main"><div class="si-name">${name}<span class="si-pips">${prices.map((_, i) => `<b class="${i < level ? 'on' : ''}"></b>`).join('')}</span></div>
              <div class="si-next">${next}</div>${look ? `<div class="si-look">${look}</div>` : ''}</div>
            <button type="button" class="si-buy ${max ? '' : 'gold-btn'}" data-kind="${kind}" data-id="${id}" data-level="${level}" ${can ? '' : 'disabled'}>${max ? 'MAX' : `⭐ ${price}`}</button></div>`;
        };
        document.getElementById('shopSlots').innerHTML = ['engine', 'body', 'ram'].map((k) => {
          const d = PART_SLOTS[k];
          return item('slot', k, d.icon, en ? d.en : d.ko, d.prices, Parts.lv(k), d.lv, en ? d.lookEn : d.lookKo);
        }).join('');
        const sk = MOUNT_SKILLS[this.mountId], cd = PART_CORES[this.mountId];
        document.getElementById('shopCoreTitle').textContent = en ? `${MOUNTS[this.mountId].emoji} CORE · changes ${sk.en}` : `${MOUNTS[this.mountId].emoji} 전용 코어 · ${sk.ko} 강화`;
        document.getElementById('shopCore').innerHTML = item('core', this.mountId, '💎', en ? `${sk.en} Core` : `${sk.ko} 코어`, cd.prices, Parts.core(this.mountId), cd.lv, '');
        document.querySelectorAll('#shopModal .si-buy').forEach((b) => b.onclick = Gate.onInput(() => this.buy(b.dataset.kind, b.dataset.id, Number(b.dataset.level), tour)));
      },

      buy(kind, id, level, tour) {
        if (!Parts.buy(kind, id, level, tour)) {
          SoundStudio.playBoostEmptyClick();
          this.syncButton();
          return;
        }
        SoundStudio.playUiConfirmSweep();
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.35, rate: 1.4 });
        const f = document.getElementById('shopFitFlash');
        f.textContent = app.lang === 'en' ? 'FITTED!' : '장착 완료!';
        restartAnim(f, 'show');
        this._pop = 1;
        this.syncButton();
      },

      _startPreview() {
        const cv = document.getElementById('shopPreview');
        if (!this._r) {
          try { this._r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { return; }
          this._r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
          this._r.outputEncoding = THREE.sRGBEncoding;
          this._scene = new THREE.Scene();
          this._scene.add(new THREE.HemisphereLight(0xfff7e6, 0x3b1704, 1.0));
          const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(3, 5, 4); this._scene.add(key);
          const rim = new THREE.DirectionalLight(0x67e8f9, 0.8); rim.position.set(-4, 3, -5); this._scene.add(rim);
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.18, 40), new THREE.MeshStandardMaterial({ color: 0x1a2766, roughness: 0.55, metalness: 0.25 }));
          disc.position.y = -0.09; this._scene.add(disc);
          const glowRing = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.04, 8, 64), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
          glowRing.rotation.x = Math.PI / 2; glowRing.position.y = 0.01; this._scene.add(glowRing);
          this._cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
        }
        this._buildPreview();
        const loop = () => {
          if (document.getElementById('shopModal').classList.contains('hidden')) return;
          const w = cv.clientWidth, h = cv.clientHeight;
          if (w && h && (cv.width !== Math.round(w * this._r.getPixelRatio()) || cv.height !== Math.round(h * this._r.getPixelRatio()))) { this._r.setSize(w, h, false); this._cam.aspect = w / h; this._cam.updateProjectionMatrix(); }
          this._spin += 0.012;
          if (this._obj) {
            this._obj.rotation.y = this._spin;
            this._pop = Math.max(0, this._pop - 0.05);
            this._obj.scale.setScalar(this._baseScale * (1 + Math.sin(this._pop * Math.PI) * 0.12));
          }
          Parts.update(1 / 60);
          if (this._obj && this._obj.userData.partsKit) this._animateKit(this._obj.userData.partsKit);
          this._r.render(this._scene, this._cam);
          this._raf = requestAnimationFrame(loop);
        };
        cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(loop);
      },

      _animateKit(kit) {
        const t = performance.now() * 0.001;
        kit.userData.cores.forEach((c, i) => { c.rotation.y += 0.03; c.scale.setScalar(1 + Math.sin(t * 4 + i) * 0.08); });
        kit.userData.rings.forEach((r) => { if (r.userData.spin === 'z') r.rotation.z += 0.01; else r.rotation.y += 0.04; });
        kit.userData.flames.forEach((fl) => fl.scale.set(1, 0.9 + Math.sin(t * 30) * 0.08, 1));
      },

      _releasePreview() {
        if (this._obj && this._scene) this._scene.remove(this._obj);
        this._obj = null;
        if (this._previewKit) Parts.releaseKit(this._previewKit);
        this._previewKit = null;
      },

      _buildPreview() {
        if (!this._scene) return;
        this._releasePreview();
        const src = mountMeshes[this.mountId];
        if (!src) return;
        Parts.fit(src, this.mountId);
        const o = src.clone(true);
        o.visible = true; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
        // The clone shares the kit's userData lists; point them at the cloned meshes.
        const kit = o.children.find((c) => c.userData && c.userData.isPart && c.type === 'Group');
        if (kit) {
          const ud = { flames: [], cores: [], rings: [] };
          const srcKit = src.userData.partsKit;
          srcKit.children.forEach((child, idx) => {
            const cc = kit.children[idx];
            if (srcKit.userData.flames.includes(child)) ud.flames.push(cc);
            if (srcKit.userData.cores.includes(child)) ud.cores.push(cc);
            if (srcKit.userData.rings.includes(child)) ud.rings.push(cc);
          });
          kit.userData = Object.assign({ isPart: true }, ud);
          o.userData = Object.assign({}, o.userData, { partsKit: kit });
          this._previewKit = srcKit;
          Parts.retainKit(srcKit);
        }
        const box = new THREE.Box3().setFromObject(o), size = box.getSize(new THREE.Vector3());
        this._baseScale = 3.4 / Math.max(size.x, size.z, size.y);
        o.scale.setScalar(this._baseScale);
        const b2 = new THREE.Box3().setFromObject(o);
        o.position.y = -b2.min.y;
        this._obj = o; this._scene.add(o);
        const hgt = b2.max.y - b2.min.y;
        this._cam.position.set(0, hgt * 0.55 + 1.1, 5.4);
        this._cam.lookAt(0, hgt * 0.45, 0);
      }
    };

