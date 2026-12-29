    // =========================================================================
    // 8L. STAR SHOP AND UPGRADE PARTS
    //     Stars earned in cities and special stages buy parts:
    //       - three slots (engine, body, ram), three levels each
    //       - one core (two levels) that changes the mount's skill
    //     Every part belongs to the mount it was bought for: it works and shows on that one only.
    //     Owned parts are fitted automatically and show on the mount in 3D, bolted to its body.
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
        lookKo: '차체에 붙는 카본 장갑, 크롬 덮개, 네온 이음새', lookEn: 'Fitted carbon armor, chrome guards, neon seams'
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
      SLOTS: ['engine', 'body', 'ram'],
      // Levels by slot, then by the mount they were bought for.
      _none() {
        const each = () => ({ car: 0, bike: 0, hippo: 0, dino: 0 });
        return { engine: each(), body: each(), ram: each(), core: each() };
      },
      get state() { return this._state || (this._state = this._none()); },
      set state(v) { this._state = v; },
      _state: null,
      _base: {},

      // The price lists define the only valid levels. Merge valid purchases
      // field by field: a broken save must not erase a paid level, grant an
      // impossible one, or make the star ledger non-finite.
      _mergeLevels(...sources) {
        const out = this._none();
        const merge = (target, values, max) => {
          if (!values || typeof values !== 'object' || Array.isArray(values)) return;
          for (const k of Object.keys(target)) {
            if (!Object.prototype.hasOwnProperty.call(values, k)) continue;
            const raw = values[k];
            const level = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
            if (Number.isInteger(level) && level >= 0 && level <= max(k)) target[k] = Math.max(target[k], level);
          }
        };
        for (const parts of sources) {
          this.SLOTS.forEach((slot) => merge(out[slot], parts?.[slot], () => PART_SLOTS[slot].prices.length));
          merge(out.core, parts?.core, (m) => PART_CORES[m].prices.length);
        }
        return out;
      },
      load() { this.state = SaveStore.read(this.KEY, this.state); },
      // Purchases are permanent within one tour. Read other tabs' upgrades into
      // a copy so a retried cloud transaction cannot change the active mount.
      snapshot(remote) { return SaveStore.read(this.KEY, this.state, remote); },
      save(proposed = this.state) {
        const next = this.snapshot(proposed);
        // A purchase is confirmed only after SaveStore verifies the write.
        // Keep the last known state and do not queue a speculative upgrade.
        if (!SaveStore.write(this.KEY, next, { confirmed: false })) return false;
        this.state = next;
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
        return true;
      },
      merge(o) {
        this.state = this.snapshot(o);
        SaveStore.write(this.KEY, this.state);
      },
      // Two devices can each spend the same stars on different parts. Merging keeps the higher
      // level of each and never takes a bought part back. The balance stays at zero until the
      // stars earned catch up with the stars spent.

      lv(slot, mountId) { return (this.state[slot] || {})[mountId || app.mountId] || 0; },
      core(mountId) { return (this.state.core || {})[mountId || app.mountId] || 0; },

      // ---- stars ---------------------------------------------------------------------------
      earned() { const s = app.cityStars || {}; return Object.keys(s).reduce((a, k) => a + (s[k] || 0), 0); },
      spent() {
        let n = 0;
        Object.keys(PART_CORES).forEach((m) => {
          this.SLOTS.forEach((k) => { for (let i = 0; i < this.lv(k, m); i++) n += PART_SLOTS[k].prices[i]; });
          for (let i = 0; i < this.core(m); i++) n += PART_CORES[m].prices[i];
        });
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
        const changed = Object.keys(PART_CORES).some(m => this.core(m) !== next.core[m] || this.SLOTS.some(k => this.lv(k, m) !== next[k][m]));
        this.state = next;
        if (changed) this.applyMount();
        return true;
      },

      // A slot part is bought for one mount (mountId); a core's id is its mount.
      buy(kind, id, expectedLevel, expectedTour = currentTourId(), mountId = app.mountId) {
        if (expectedTour !== currentTourId() || !refreshStoredTourProgress() || !this.refreshLocal()) return false;
        const isCore = kind === 'core';
        const cur = isCore ? this.core(id) : this.lv(id, mountId);
        const prices = isCore ? PART_CORES[id].prices : PART_SLOTS[id].prices;
        // The displayed price belongs to a specific level. A stale button
        // must not buy the next (possibly more expensive) tier instead.
        if (expectedLevel != null && cur !== expectedLevel) return false;
        if (cur >= prices.length) return false;
        if (this.balance() < prices[cur]) return false;
        const next = this.snapshot();
        if (isCore) next.core[id] = cur + 1; else next[id][mountId] = cur + 1;
        if (!this.save(next)) return false;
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
          const sp = this.lv('engine', id) >= 1 ? 1.04 : 1, ac = this.lv('engine', id) >= 2 ? 1.08 : 1;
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
          guard: Object.assign(std(0xe2e8f0, 0.25, 0.7), { side: THREE.DoubleSide }),
          neonBand: new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide })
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
        // What parts are bolted to: the sculpted body where there is one (never a wheel or a swinging leg).
        const sculpt = solids.filter((o) => (mount.userData.deformMeshes || []).includes(o));
        const out = { torso, all, solids, body: sculpt.length ? sculpt : solids };
        mount.userData._partsBox = out;
        return out;
      },

      // Where the ride's own body is, in the mount's space: a ray from far outside along `dir`
      // (a local direction) through (x, y, z) onto the solid meshes, ignoring the rider and parts.
      // Returns the local hit point, or null. Parts are seated on what this finds, never on the
      // bounding box, which floats above a low hood or deck.
      _surface(mount, B, x, y, z, dir) {
        if (!B.body || !B.body.length) return null;
        mount.updateMatrixWorld(true);
        const big = (B.all.max.y - B.all.min.y) + (B.all.max.z - B.all.min.z) + 4;
        const from = new THREE.Vector3(x, y, z).addScaledVector(dir, -big);
        const o = mount.localToWorld(from.clone()), d = dir.clone().transformDirection(mount.matrixWorld);
        const ray = new THREE.Raycaster(o, d, 0, big * 2.5);
        const hit = ray.intersectObjects(B.body, false)[0];
        return hit ? mount.worldToLocal(hit.point.clone()) : null;
      },
      // Height of the body's top surface at (x, z); the torso top when nothing is there.
      _topAt(mount, B, x, z) {
        const h = this._surface(mount, B, x, 0, z, new THREE.Vector3(0, -1, 0));
        return h ? h.y : B.torso.max.y;
      },

      // Refits the mounts whose levels (or body) changed since their kit was built.
      fitAll() {
        if (typeof mountMeshes === 'undefined') return;
        Object.keys(mountMeshes).forEach((id) => {
          const m = mountMeshes[id], kit = m && m.userData.partsKit;
          if (m && !(kit && kit.userData.levels === this._levels(id) && m.userData._partsBox)) this.fit(m, id);
        });
      },
      _levels(id) { return this.SLOTS.map((k) => this.lv(k, id)).join('') + this.core(id); },

      // A plate shaped by the body under it: a grid of rays dropped onto the body from one side, lifted
      // off it by `lift`, with its rim sunk into the body, so it lies on the ride like a fitted panel and
      // no edge hangs in the air. dir points from outside at the body; u and v are its two other axes:
      // from the side (z, y), from above (x, z), from the front or the back (x, y).
      _panel(mount, B, dir, u, v, lift, nu = 9, nv = 6) {
        const ax = Math.abs(dir.x) > 0.5 ? 0 : (Math.abs(dir.y) > 0.5 ? 1 : 2);
        const at = (a, b) => ax === 0 ? [0, b, a] : (ax === 1 ? [a, 0, b] : [a, b, 0]);
        const out = -[dir.x, dir.y, dir.z][ax], step = (i, n) => i === 0 ? 0 : (i === n - 1 ? 1 : 0.035 + 0.93 * (i - 1) / (n - 3));
        const P = [], D = [];
        let hits = 0;
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
          let a = step(i, nu) * 2 - 1, b = step(j, nv) * 2 - 1;
          const ra = 1 - 0.16 * Math.pow(Math.abs(b), 5), rb = 1 - 0.16 * Math.pow(Math.abs(a), 5);   // rounded corners
          a = u[0] + (a * ra + 1) / 2 * (u[1] - u[0]); b = v[0] + (b * rb + 1) / 2 * (v[1] - v[0]);
          const q = at(a, b), h = this._surface(mount, B, q[0], q[1], q[2], dir);
          P.push(q); D.push(h ? [h.x, h.y, h.z][ax] * out : null); if (h) hits++;
        }
        if (hits < nu * nv * 0.6) return null;
        // where a ray missed, the height of the nearest ray that did not
        const H = D.map((d, k) => {
          if (d !== null) return d;
          let best = null, bd = 1e9;
          D.forEach((e, m) => { if (e === null) return; const dd = Math.hypot(k % nu - m % nu, ((k / nu) | 0) - ((m / nu) | 0)); if (dd < bd) { bd = dd; best = e; } });
          return best;
        });
        const pos = new Float32Array(nu * nv * 3), idx = [];
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
          const k = j * nu + i, rim = i === 0 || j === 0 || i === nu - 1 || j === nv - 1;
          let s = 0, n = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= nu || y >= nv) continue; s += H[y * nu + x]; n++; }
          const q = P[k].slice();
          q[ax] = out * (rim ? H[k] - 0.02 : Math.max(H[k], s / n) + lift);
          pos.set(q, k * 3);
          if (i < nu - 1 && j < nv - 1) idx.push(k, k + 1, k + nu, k + 1, k + nu + 1, k + nu);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const c = (Math.floor(nv / 2) * nu + Math.floor(nu / 2)) * 3 + ax;
        if (g.attributes.normal.array[c] * out < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } g.setIndex(idx); g.computeVertexNormals(); }
        return g;
      },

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

      // Where each mount carries its parts (mount space: x right, y up, z forward). Every part starts on the
      // mount's own body or is carried by a bracket that does; nothing hangs in the air (owner, 2026-12).
      //   plate  armor I, one per side:  { z, y } ranges seen from the side
      //   guard  armor II: panels seen from the side, from above (both sides) or from behind
      //   pod    engine: x from the middle, height, z of the nozzle, size; `on` is where its bracket starts
      //   ram    the bar: height, width, how far ahead of the body, and the brackets' x
      //   core   where on the ride's back the core stands
      MOUNTING: {
        car: {
          plate: { z: [-0.42, 0.46], y: [0.26, 0.68] },
          guard: [{ from: 'top', x: [0.52, 0.9], z: [0.72, 1.3] }, { from: 'top', x: [0.56, 0.92], z: [-1.2, -0.56] }],
          pod: { x: 0.42, y: 0.64, z: -1.72, s: 1.1 },
          ram: { y: 0.42, w: 1.3, ahead: 0.16, arms: [0.22, 0.5] },
          core: { z: -0.86, s: 1.2 }
        },
        hippo: {
          plate: { z: [-0.42, -0.02], y: [0.98, 1.44] },
          guard: [{ from: 'rear', x: [-0.46, 0.46], y: [0.72, 1.42] }],
          pod: { x: 1.07, y: 1.2, z: -0.78, s: 1.25 },
          ram: { y: 0.74, w: 1.5, ahead: 0.5, arms: [0.1, 0.24] },
          core: { z: -0.84, s: 1.2 }
        },
        dino: {
          plate: { z: [-1.2, -0.62], y: [1.84, 2.2] },
          guard: [{ from: 'side', z: [0.06, 0.34], y: [2.42, 2.86] }],
          pod: { x: 0.5, y: 2.42, z: -1.02, s: 1.05, on: { x: 0.2, y: 2.3, z: -0.8 } },
          ram: { y: 2.24, w: 0.9, ahead: 0.42, arms: [0.1, 0.2] },
          core: { z: -0.86, s: 1.1 }
        }
      },

      // Builds the parts kit for one mount from the owned levels (rebuilt after every purchase).
      fit(mount, mountId) {
        if (!mount) return;
        const old = mount.userData.partsKit;
        if (old) { mount.remove(old); this.releaseKit(old); }
        const kit = new THREE.Group(); kit.userData.isPart = true;
        kit.userData.flames = []; kit.userData.cores = []; kit.userData.levels = this._levels(mountId);
        const add = (geo, mat, x, y, z, rx, ry, rz, parent) => {
          const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0);
          m.userData.isPart = true; (parent || kit).add(m); return m;
        };
        // a bracket from one point to another
        const rod = (a, b, r, mat) => {
          const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), len = d.length();
          const m = add(new THREE.CylinderGeometry(r, r, len, 10), mat);
          m.position.copy(p).addScaledVector(d, 0.5);
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / Math.max(1e-6, len)));
          return m;
        };
        const K = { mount, id: mountId, kit, add, rod, M: this.mats(), B: this._box(mount),
          eng: this.lv('engine', mountId), body: this.lv('body', mountId), ram: this.lv('ram', mountId), core: this.core(mountId) };
        if (mountId === 'bike') this._fitBike(K); else this._fitBody(K, this.MOUNTING[mountId]);
        mount.add(kit);
        this.retainKit(kit);
        mount.userData.partsKit = kit;
      },

      // One booster: a nacelle along z with its nozzle at z; fins at II, the blue flame at III.
      _pod(K, x, y, z, s, side) {
        const { M, add, kit, eng } = K, pod = new THREE.Group();
        pod.userData.isPart = true; pod.position.set(x, y, z); kit.add(pod);
        add(new THREE.CylinderGeometry(0.15 * s, 0.19 * s, 0.5 * s, 18), M.gun, 0, 0, 0.27 * s, Math.PI / 2, 0, 0, pod);
        add(new THREE.SphereGeometry(0.15 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.gun, 0, 0, 0.52 * s, Math.PI / 2, 0, 0, pod);
        add(new THREE.CylinderGeometry(0.187 * s, 0.187 * s, 0.09 * s, 18), M.orange, 0, 0, 0.36 * s, Math.PI / 2, 0, 0, pod);
        add(new THREE.TorusGeometry(0.17 * s, 0.032 * s, 8, 20), M.chrome, 0, 0, 0.01, 0, 0, 0, pod);
        add(new THREE.CircleGeometry(0.15 * s, 18), M.neon, 0, 0, 0.005, 0, Math.PI, 0, pod);
        if (eng >= 2) {
          [0.55, -0.55].forEach((a) => {
            const c = Math.cos(a), n = Math.sin(a), fin = add(new THREE.BoxGeometry(0.2 * s, 0.03 * s, 0.3 * s), M.carbon, side * c * 0.25 * s, n * 0.25 * s, 0.16 * s, 0, 0, side * a, pod);
            add(new THREE.BoxGeometry(0.03 * s, 0.034 * s, 0.3 * s), M.neon, side * 0.1 * s, 0, 0, 0, 0, 0, fin);
          });
        }
        if (eng >= 3) {
          kit.userData.flames.push(add(new THREE.ConeGeometry(0.14 * s, 0.9 * s, 14, 1, true), M.flame, 0, 0, -0.45 * s, -Math.PI / 2, 0, 0, pod));
          kit.userData.flames.push(add(new THREE.ConeGeometry(0.07 * s, 0.52 * s, 10, 1, true), M.flameCore, 0, 0, -0.26 * s, -Math.PI / 2, 0, 0, pod));
        }
        return pod;
      },

      // The ram: a chrome bar, spikes at II, red-hot tips at III. The caller carries it with brackets.
      _ramBar(K, y, z, w, s) {
        const { M, add, ram } = K;
        add(new THREE.CylinderGeometry(0.07 * s, 0.07 * s, w, 14), M.chrome, 0, y, z, 0, 0, Math.PI / 2).userData.front = true;
        [-1, 1].forEach((k) => add(new THREE.SphereGeometry(0.085 * s, 12, 8), M.gun, k * w / 2, y, z));
        if (ram >= 2) [-1, 0, 1].forEach((k) => {
          add(new THREE.ConeGeometry(0.085 * s, 0.34 * s, 12), M.chrome, k * w * 0.33, y, z + 0.2 * s, Math.PI / 2);
          if (ram >= 3) add(new THREE.ConeGeometry(0.043 * s, 0.17 * s, 10), M.hot, k * w * 0.33, y, z + 0.3 * s, Math.PI / 2);
        });
      },

      // The core: a crystal held by a chrome cradle on a socket; core II adds a second, glowing hoop.
      _coreAt(K, x, y, z, s) {
        const { M, add, kit } = K, col = PART_CORES[K.id].color, ky = y + 0.23 * s;
        const cMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 });
        add(new THREE.CylinderGeometry(0.13 * s, 0.17 * s, 0.12 * s, 14), M.gun, x, y + 0.02 * s, z).userData.seat = true;
        add(new THREE.TorusGeometry(0.17 * s, 0.024 * s, 8, 24), M.chrome, x, ky, z);
        kit.userData.cores.push(add(new THREE.OctahedronGeometry(0.13 * s, 0), cMat, x, ky, z));
        kit.userData.cores.push(add(new THREE.SphereGeometry(0.16 * s, 14, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), x, ky, z));
        if (K.core >= 2) add(new THREE.TorusGeometry(0.175 * s, 0.02 * s, 6, 28), new THREE.MeshBasicMaterial({ color: col }), x, ky, z, 0, Math.PI / 2, 0);
      },

      // The car and the animals: plates shaped by the body, boosters, a ram on brackets, the core on the back.
      _fitBody(K, C) {
        const { mount, B, M, add, rod } = K, V = (x, y, z) => new THREE.Vector3(x, y, z);
        const panel = (dir, u, v, lift, mat, nu, nv) => { const g = this._panel(mount, B, dir, u, v, lift, nu, nv); if (g) add(g, mat).userData.panel = true; return g; };
        const T = B.torso, SIDES = [-1, 1];

        if (K.eng >= 1) SIDES.forEach((side) => {
          const P = C.pod, on = P.on || { x: P.x, y: P.y, z: P.z + 0.3 * P.s };
          this._pod(K, side * P.x, P.y, P.z, P.s, side);
          // the bracket: from inside the body to the middle of the nacelle
          const h = P.on ? this._surface(mount, B, 0, on.y, on.z, V(-side, 0, 0)) : this._surface(mount, B, side * P.x, P.y, 0, V(0, 0, 1));
          const from = P.on ? [h ? h.x - side * 0.06 : side * on.x, on.y, on.z] : [side * P.x, P.y, (h ? h.z : T.min.z) + 0.1];
          rod(from, [side * P.x, P.y, P.z + 0.34 * P.s], 0.07 * P.s, M.gun);
          if (P.on) rod([from[0], on.y, on.z + 0.2], [side * P.x, P.y, P.z + 0.5 * P.s], 0.045 * P.s, M.chrome);
        });

        if (K.body >= 1) SIDES.forEach((side) => {
          const { z, y } = C.plate, d = V(-side, 0, 0), h = y[1] - y[0], w = z[1] - z[0];
          panel(d, z, y, 0.045, M.carbon);
          panel(d, [z[0] + w * 0.08, z[1] - w * 0.08], [y[0] + h * 0.66, y[0] + h * 0.76], 0.06, M.neon, 9, 4);
          panel(d, [z[1] - w * 0.4, z[1] - w * 0.14], [y[0] + h * 0.24, y[0] + h * 0.46], 0.058, M.orange, 5, 4);
          if (K.body >= 3) panel(d, [z[0] + w * 0.08, z[1] - w * 0.08], [y[0] + h * 0.08, y[0] + h * 0.17], 0.06, M.neon, 9, 4);
        });
        if (K.body >= 2) C.guard.forEach((G) => {
          (G.from === 'rear' ? [1] : SIDES).forEach((side) => {
            const d = G.from === 'top' ? V(0, -1, 0) : (G.from === 'rear' ? V(0, 0, 1) : V(-side, 0, 0));
            const flip = (r) => side > 0 ? r : [-r[1], -r[0]];
            const u = G.from === 'side' ? G.z : flip(G.x), v = G.from === 'top' ? G.z : G.y, h = v[1] - v[0], w = u[1] - u[0];
            panel(d, u, v, 0.05, M.chrome, 8, 8);
            if (K.body >= 3) panel(d, [u[0] + w * 0.1, u[1] - w * 0.1], [v[0] + h * 0.46, v[0] + h * 0.55], 0.066, M.neon, 8, 4);
          });
        });

        if (K.ram >= 1) {
          const R = C.ram, hits = [];
          SIDES.forEach((side) => R.arms.forEach((x) => { const h = this._surface(mount, B, side * x, R.y, 0, V(0, 0, -1)); hits.push([side * x, h ? h.z : T.max.z]); }));
          const z = Math.max(...hits.map((q) => q[1])) + R.ahead;
          hits.forEach(([x, hz]) => rod([x, R.y, hz - 0.08], [x, R.y, z], 0.045, M.gun));
          this._ramBar(K, R.y, z, R.w, 1.1);
        }
        if (K.core >= 1) this._coreAt(K, 0, this._topAt(mount, B, 0, C.core.z), C.core.z, C.core.s);
      },

      // The bike has no body to lie on: its parts are bike parts, held where a bike holds them. A plate in
      // the frame, guards over the wheels on the fork and the stays, boosters on a rear rack, the ram on two
      // arms from the front axle.
      _fitBike(K) {
        const { M, add, rod } = K, F = [0.55, 0.74], Rr = [0.55, -0.79], SIDES = [-1, 1];   // the axles (y, z)
        const rack = K.eng >= 1 || K.core >= 1;
        if (rack) {
          add(new THREE.BoxGeometry(0.2, 0.035, 0.62), M.gun, 0, 1.24, -0.72).userData.seat = true;
          SIDES.forEach((s) => { rod([s * 0.09, 1.24, -0.95], [s * 0.13, Rr[0], Rr[1]], 0.016, M.chrome); rod([s * 0.09, 1.24, -0.5], [s * 0.13, Rr[0], Rr[1]], 0.016, M.chrome); });
          rod([0, 1.24, -0.46], [0, 1.2, -0.28], 0.028, M.gun);
        }
        if (K.eng >= 1) {
          rod([-0.24, 1.05, -0.78], [0.24, 1.05, -0.78], 0.028, M.gun);
          SIDES.forEach((s) => { rod([s * 0.09, 1.24, -0.78], [s * 0.24, 1.05, -0.78], 0.024, M.gun); this._pod(K, s * 0.27, 1.0, -1.02, 0.72, s); });
        }
        if (K.body >= 1) {
          // the plate fills the frame between the down tube and the seat tube
          const sh = new THREE.Shape([[-0.3, 1.2], [0.36, 1.2], [0.2, 0.92], [0.06, 0.78], [-0.12, 0.78]].map(([z, y]) => new THREE.Vector2(z, y)));
          const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
          g.translate(0, 0, -0.05); g.rotateY(-Math.PI / 2);
          add(g, M.carbon).userData.seat = true;
          SIDES.forEach((s) => {
            add(new THREE.BoxGeometry(0.012, 0.03, 0.5), M.neon, s * 0.065, 1.13, 0.03);
            add(new THREE.BoxGeometry(0.012, 0.07, 0.16), M.orange, s * 0.065, 1.02, 0.06);
            if (K.body >= 3) add(new THREE.BoxGeometry(0.012, 0.024, 0.2), M.neon, s * 0.065, 0.87, -0.02);
          });
        }
        if (K.body >= 2) {
          // guards over both wheels, on stays from the axles; angles go from straight ahead (0) up and over to the back
          const guard = (ax, a0, a1) => {
            const arc = (r, w, mat) => { const g = new THREE.CylinderGeometry(r, r, w, 26, 1, true, a0, a1 - a0); g.rotateZ(Math.PI / 2); const m = add(g, mat, 0, ax[0], ax[1]); return m; };
            arc(0.625, 0.15, M.guard);
            if (K.body >= 3) arc(0.632, 0.03, M.neonBand);
            [a0 + 0.12, a1 - 0.12].forEach((a) => SIDES.forEach((s) => rod([s * 0.07, ax[0] + Math.sin(a) * 0.62, ax[1] + Math.cos(a) * 0.62], [s * 0.13, ax[0], ax[1]], 0.012, M.chrome)));
          };
          guard(F, 0.62, 2.5); guard(Rr, 0.8, 2.75);
        }
        if (K.ram >= 1) {
          SIDES.forEach((s) => rod([s * 0.15, F[0], F[1]], [s * 0.15, 0.62, 1.5], 0.03, M.gun));
          this._ramBar(K, 0.62, 1.5, 0.74, 0.85);
        }
        if (K.core >= 1) this._coreAt(K, 0, 1.26, -0.6, 0.85);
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
        const slot = Object.keys(PART_CORES).some((m) => Parts.SLOTS.some((k) => Parts.lv(k, m) < 3 && bal >= PART_SLOTS[k].prices[Parts.lv(k, m)]));
        const core = Object.keys(PART_CORES).some((m) => Parts.core(m) < 2 && bal >= PART_CORES[m].prices[Parts.core(m)]);
        return slot || core;
      },
      // First time parts are affordable: a NEW badge on the garage button (no floating bubble).
      maybeGuide() {
        const seen = SaveStore.local('globerun_garage_hint') === '1';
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
        SaveStore.write('globerun_garage_hint', '1');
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
        document.getElementById('shopSlots').innerHTML = Parts.SLOTS.map((k) => {
          const d = PART_SLOTS[k];
          return item('slot', k, d.icon, en ? d.en : d.ko, d.prices, Parts.lv(k, this.mountId), d.lv, en ? d.lookEn : d.lookKo);
        }).join('');
        const sk = MOUNT_SKILLS[this.mountId], cd = PART_CORES[this.mountId];
        document.getElementById('shopCoreTitle').textContent = en ? `${MOUNTS[this.mountId].emoji} CORE · changes ${sk.en}` : `${MOUNTS[this.mountId].emoji} 전용 코어 · ${sk.ko} 강화`;
        document.getElementById('shopCore').innerHTML = item('core', this.mountId, '💎', en ? `${sk.en} Core` : `${sk.ko} 코어`, cd.prices, Parts.core(this.mountId), cd.lv, '');
        document.querySelectorAll('#shopModal .si-buy').forEach((b) => b.onclick = Gate.onInput(() => this.buy(b.dataset.kind, b.dataset.id, Number(b.dataset.level), tour)));
      },

      buy(kind, id, level, tour) {
        if (!Parts.buy(kind, id, level, tour, this.mountId)) {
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
          const ud = { flames: [], cores: [] };
          const srcKit = src.userData.partsKit;
          srcKit.children.forEach((child, idx) => {
            const cc = kit.children[idx];
            if (srcKit.userData.flames.includes(child)) ud.flames.push(cc);
            if (srcKit.userData.cores.includes(child)) ud.cores.push(cc);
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

