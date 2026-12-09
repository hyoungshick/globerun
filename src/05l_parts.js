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
          { ko: '최고 속도 +4%', en: 'Top speed +4%' },
          { ko: '가속 +8%', en: 'Acceleration +8%' },
          { ko: '부스트 게이지 충전 +15%', en: 'Boost gauge charge +15%' }
        ],
        lookKo: '뒤쪽 쌍발 부스터, 터보 핀, 푸른 화염', lookEn: 'Twin rear boosters, turbo fins, blue flames'
      },
      body: {
        icon: '🛡️', ko: '강화 장갑', en: 'Armor Plating', prices: [2, 3, 4],
        lv: [
          { ko: '받는 피해 -15%', en: 'Damage taken -15%' },
          { ko: '최대 하트 +1', en: 'Max hearts +1' },
          { ko: '맞은 뒤 무적 +0.5초', en: '+0.5s invulnerability after a hit' }
        ],
        lookKo: '카본 측면 장갑, 네온 이음새, 보호막 링', lookEn: 'Carbon side armor, neon seams, shield ring'
      },
      ram: {
        icon: '🔱', ko: '돌격 램', en: 'Battle Ram', prices: [2, 3, 4],
        lv: [
          { ko: '몬스터 타격 +10%', en: 'Monster damage +10%' },
          { ko: '콤보 유지 시간 +30%', en: 'Combo window +30%' },
          { ko: '콤보 3타부터 피해 +25%', en: '+25% damage from the 3rd combo hit' }
        ],
        lookKo: '크롬 램 바, 쐐기 스파이크, 달아오른 날', lookEn: 'Chrome ram bar, wedge spikes, glowing edge'
      }
    };

    const PART_CORES = {
      car: { color: 0xff5a36, prices: [2, 4],
        lv: [{ ko: '니트로 견인 지속 +1초', en: 'Nitro Tow lasts 1s longer' },
             { ko: '견인 중 몬스터 타격 시 게이지 1/3 회복', en: 'Hitting the monster while towing refills a third of the gauge' }] },
      bike: { color: 0x22d3ee, prices: [2, 4],
        lv: [{ ko: '고스트 위브 3초 → 4.5초', en: 'Ghost Weave 3s → 4.5s' },
             { ko: '통과한 차량마다 부스트 게이지 충전', en: 'Every car you phase through charges boost' }] },
      horse: { color: 0xfacc15, prices: [2, 4],
        lv: [{ ko: '천마 낙하 기절 1.1초 → 1.6초', en: 'Sky Strike stun 1.1s → 1.6s' },
             { ko: '착지 충격파 범위 확대', en: 'Wider landing shockwave' }] },
      hippo: { color: 0xa855f7, prices: [2, 4],
        lv: [{ ko: '불도저 돌진 3초 → 4초', en: 'Bulldozer 3s → 4s' },
             { ko: '벽에 몰아붙인 피해 2배', en: 'Wall-slam damage x2' }] },
      dino: { color: 0x84cc16, prices: [2, 4],
        lv: [{ ko: '포효 기절 1.5초 → 2.2초', en: 'Roar stun 1.5s → 2.2s' },
             { ko: '포효 범위 확대, 기절한 몬스터 받는 피해 +25%', en: 'Wider roar; stunned monsters take +25% damage' }] }
    };

    const Parts = {
      KEY: 'globerun_parts_v1',
      state: { engine: 0, body: 0, ram: 0, core: { car: 0, bike: 0, horse: 0, hippo: 0, dino: 0 } },
      _base: {},

      load() {
        try {
          const v = JSON.parse(localStorage.getItem(this.KEY) || 'null');
          if (v) { Object.assign(this.state, v); this.state.core = Object.assign({ car: 0, bike: 0, horse: 0, hippo: 0, dino: 0 }, v.core || {}); }
        } catch (e) {}
      },
      save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch (e) {}
        if (typeof CloudSave !== 'undefined') CloudSave.markDirty();
      },
      merge(o) {
        if (!o) return;
        ['engine', 'body', 'ram'].forEach((k) => { this.state[k] = Math.max(this.state[k] || 0, o[k] || 0); });
        Object.keys(this.state.core).forEach((k) => { this.state.core[k] = Math.max(this.state.core[k] || 0, (o.core || {})[k] || 0); });
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); } catch (e) {}
      },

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

      buy(kind, id) {
        const isCore = kind === 'core';
        const cur = isCore ? this.core(id) : this.lv(id);
        const prices = isCore ? PART_CORES[id].prices : PART_SLOTS[id].prices;
        if (cur >= prices.length) return false;
        if (this.balance() < prices[cur]) return false;
        if (isCore) this.state.core[id] = cur + 1; else this.state[id] = cur + 1;
        this.save();
        this.applyMount();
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

      // Torso box in the mount's own space: the largest solid mesh (car body, horse barrel, hippo belly,
      // dino chest). Parts hang on the torso so they sit right on every mount shape.
      _box(mount) {
        if (mount.userData._partsBox) return mount.userData._partsBox;
        mount.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(mount.matrixWorld).invert();
        const rider = mount.userData.rider;
        const all = new THREE.Box3(), tmp = new THREE.Box3();
        let best = null, bestVol = 0;
        mount.traverse((o) => {
          if (!o.isMesh || o.userData.isPart || o.material.type === 'MeshBasicMaterial' || o.material.transparent) return;  // skip flames and glows
          let p = o; while (p && p !== mount) { if (p === rider) return; p = p.parent; }
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
          all.union(tmp);
          const sz = tmp.getSize(new THREE.Vector3()), vol = sz.x * sz.y * sz.z;
          if (vol > bestVol) { bestVol = vol; best = tmp.clone(); }
        });
        const id = Object.keys(mountMeshes).find((k) => mountMeshes[k] === mount);
        // The bike has no big body: use its whole frame.
        const torso = (id === 'bike' || !best) ? all.clone() : best;
        if (id === 'bike') { torso.min.y = all.min.y + (all.max.y - all.min.y) * 0.3; torso.max.y = all.min.y + (all.max.y - all.min.y) * 0.75; torso.min.x = -0.34; torso.max.x = 0.34; }
        if (id === 'horse') { torso.min.z = -1.2; torso.max.z = 1.22; }  // the barrel mesh is shorter than the horse body
        const out = { torso, all };
        mount.userData._partsBox = out;
        return out;
      },

      fitAll() { if (typeof mountMeshes !== 'undefined') Object.keys(mountMeshes).forEach((id) => this.fit(mountMeshes[id], id)); },

      // Builds the parts kit for one mount from the owned levels (rebuilt after every purchase).
      fit(mount, mountId) {
        if (!mount) return;
        const old = mount.userData.partsKit;
        if (old) { mount.remove(old); }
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
            add(new THREE.SphereGeometry(0.2 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.chrome, T.max.x * side * 0.85, T.max.y - 0.02, T.max.z - len * 0.22, 0, 0, side * -0.5);
          });
        }
        if (body >= 3) {
          const ring = add(new THREE.TorusGeometry(Math.max(w, len) * 0.62, 0.03 * s, 8, 48), M.shield, cx, B.all.min.y + 0.08, cz, Math.PI / 2);
          ring.userData.spin = 'z'; kit.userData.rings.push(ring);
        }

        // Ram: chrome ram bar on the torso front -> wedge spikes -> red-hot spike tips.
        const ram = this.lv('ram');
        if (ram >= 1) {
          const ry = cy - h * 0.12, rz = T.max.z + 0.08 * s;
          add(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, w * 0.92, 12), M.chrome, cx, ry, rz, 0, 0, Math.PI / 2);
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
          const ky = T.max.y + 0.2 * s, kz = T.min.z + len * 0.2;
          add(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 0.1 * s, 12), M.gun, cx, ky - 0.17 * s, kz);
          add(new THREE.TorusGeometry(0.2 * s, 0.03 * s, 8, 20), M.chrome, cx, ky, kz);
          kit.userData.cores.push(add(new THREE.OctahedronGeometry(0.15 * s, 0), cMat, cx, ky, kz));
          kit.userData.cores.push(add(new THREE.SphereGeometry(0.25 * s, 14, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), cx, ky, kz));
          if (cl >= 2) {
            const orbit = add(new THREE.TorusGeometry(0.31 * s, 0.018 * s, 6, 32), new THREE.MeshBasicMaterial({ color: col }), cx, ky, kz, 1.1, 0, 0.4);
            orbit.userData.spin = 'y'; kit.userData.rings.push(orbit);
          }
        }

        mount.add(kit);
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
      },
      // True when at least one part is affordable right now.
      canBuyAny() {
        const bal = Parts.balance();
        const slot = ['engine', 'body', 'ram'].some((k) => Parts.lv(k) < 3 && bal >= PART_SLOTS[k].prices[Parts.lv(k)]);
        const core = Object.keys(PART_CORES).some((m) => Parts.core(m) < 2 && bal >= PART_CORES[m].prices[Parts.core(m)]);
        return slot || core;
      },
      // One-time pointer to the garage the first time it opens up on the globe.
      maybeGuide() {
        let seen = false; try { seen = localStorage.getItem('globerun_garage_hint') === '1'; } catch (e) {}
        const b = document.getElementById('garageBtn');
        const old = document.getElementById('garageHint');
        // Only on the plain globe lobby: never over the title screen, a story scene or any open card.
        const ti = document.getElementById('titleIntro'), lobby = document.getElementById('globeLobbyUI');
        const shown = (id) => { const el = document.getElementById(id); return !!el && !el.classList.contains('hidden') && el.offsetParent !== null; };
        const covered = (ti && !ti.classList.contains('hidden')) || (lobby && lobby.classList.contains('lobby-veiled')) ||
          ['storyPlayer', 'shopModal', 'conquestModal', 'optionsModal', 'stageFinishModal', 'grandEndingCreditsModal', 'coachOverlay'].some(shown);
        if (seen || !b || app.mode !== 'globe' || covered || !Parts.open() || !this.canBuyAny() || b.offsetParent === null) { if (old) old.remove(); return; }
        const r = b.getBoundingClientRect();
        if (!r.width) return;
        const h = old || document.createElement('div');
        h.id = 'garageHint';
        h.textContent = app.lang === 'en' ? 'The garage is open! Spend your stars on parts' : '정비소가 열렸어요! 별로 파츠를 사세요';
        if (!old) document.body.appendChild(h);
        h.style.left = Math.max(8, r.left + r.width / 2 - h.offsetWidth / 2) + 'px';
        h.style.top = (r.top - h.offsetHeight - 14) + 'px';
      },

      open() {
        SoundStudio.unlock(); SoundStudio.playUiTick();
        if (!Parts.open()) {
          FirstRun.callout(app.lang === 'en' ? 'LOCKED' : '잠겨 있어요', app.lang === 'en' ? 'Conquer your first city to open the garage.' : '첫 도시를 정복하면 정비소가 열려요.', '#facc15');
          return;
        }
        this.mountId = app.mountId || 'car';
        try { localStorage.setItem('globerun_garage_hint', '1'); } catch (e) {}
        const hint = document.getElementById('garageHint'); if (hint) hint.remove();
        document.getElementById('shopModal').classList.remove('hidden');
        this.render();
        this._startPreview();
      },
      close() {
        SoundStudio.playUiTick();
        document.getElementById('shopModal').classList.add('hidden');
        cancelAnimationFrame(this._raf); this._raf = 0;
        this.syncButton();
      },

      render() {
        const en = app.lang === 'en';
        document.getElementById('shopBalance').textContent = String(Parts.balance());
        const row = document.getElementById('shopMountRow');
        row.innerHTML = Object.keys(PART_CORES).map((id) => `<button type="button" data-m="${id}" class="${id === this.mountId ? 'on' : ''}">${MOUNTS[id].emoji}${Parts.core(id) ? `<i>${'◆'.repeat(Parts.core(id))}</i>` : ''}</button>`).join('');
        row.querySelectorAll('button').forEach((b) => b.onclick = () => { SoundStudio.playUiTick(); this.mountId = b.dataset.m; this.render(); this._buildPreview(); });

        const item = (kind, id, icon, name, prices, level, effects, look) => {
          const max = level >= prices.length, price = max ? 0 : prices[level];
          const can = !max && Parts.balance() >= price;
          const next = max ? (en ? 'MAX: all upgrades fitted' : '최대 단계: 모두 장착') : (en ? `Next: ${effects[level].en}` : `다음: ${effects[level].ko}`);
          return `<div class="shop-item wood-subslot ${max ? 'maxed' : ''}">
            <div class="si-icon">${icon}</div>
            <div class="si-main"><div class="si-name">${name}<span class="si-pips">${prices.map((_, i) => `<b class="${i < level ? 'on' : ''}"></b>`).join('')}</span></div>
              <div class="si-next">${next}</div>${look ? `<div class="si-look">${look}</div>` : ''}</div>
            <button type="button" class="si-buy ${max ? '' : 'gold-btn'}" data-kind="${kind}" data-id="${id}" ${can ? '' : 'disabled'}>${max ? 'MAX' : `⭐ ${price}`}</button></div>`;
        };
        document.getElementById('shopSlots').innerHTML = ['engine', 'body', 'ram'].map((k) => {
          const d = PART_SLOTS[k];
          return item('slot', k, d.icon, en ? d.en : d.ko, d.prices, Parts.lv(k), d.lv, en ? d.lookEn : d.lookKo);
        }).join('');
        const sk = MOUNT_SKILLS[this.mountId], cd = PART_CORES[this.mountId];
        document.getElementById('shopCoreTitle').textContent = en ? `${MOUNTS[this.mountId].emoji} CORE · changes ${sk.en}` : `${MOUNTS[this.mountId].emoji} 전용 코어 · ${sk.ko} 강화`;
        document.getElementById('shopCore').innerHTML = item('core', this.mountId, '💎', en ? `${sk.en} Core` : `${sk.ko} 코어`, cd.prices, Parts.core(this.mountId), cd.lv, '');
        document.querySelectorAll('#shopModal .si-buy').forEach((b) => b.onclick = () => this.buy(b.dataset.kind, b.dataset.id));
      },

      buy(kind, id) {
        if (!Parts.buy(kind, id)) { SoundStudio.playBoostEmptyClick(); return; }
        SoundStudio.playUiConfirmSweep();
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.35, rate: 1.4 });
        const f = document.getElementById('shopFitFlash');
        f.textContent = app.lang === 'en' ? 'FITTED!' : '장착 완료!';
        f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
        this._pop = 1;
        this.render(); this._buildPreview(); this.syncButton();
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
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.18, 40), new THREE.MeshStandardMaterial({ color: 0x2a1407, roughness: 0.6, metalness: 0.2 }));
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

      _buildPreview() {
        if (!this._scene) return;
        if (this._obj) this._scene.remove(this._obj);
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
    setInterval(() => { try { if (typeof app !== 'undefined' && app.mode === 'globe') StarShop.maybeGuide(); } catch (e) {} }, 800);

