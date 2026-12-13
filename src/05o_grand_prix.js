    // =========================================================================
    // 8O. MONSTER GRAND PRIX (bonus stage after 7 cities)
    //     A real racing circuit instead of open streets: red-white barriers and curbs, a start
    //     gantry with lights, grandstands, three laps. The rivals are the monsters already beaten;
    //     they follow the racing line, brake for corners, pick lanes and fight back when passed.
    //     Barriers keep everyone on track (no shortcuts), contact pushes but never costs hearts.
    // =========================================================================
    const GP_HALF_W = 16;
    const GP_LAPS = 3;

    // Closed Catmull-Rom spline through hand-placed points: a wide 2 km circuit with long straights
    // joined by a few readable corners (two sweepers, one tighter bend, a gentle S).
    function gpCenterline() {
      if (gpCenterline._c) return gpCenterline._c;
      const P = [[-260, -175], [-60, -175], [140, -175], [280, -160], [350, -90], [360, 10], [345, 100], [285, 160], [180, 170], [60, 150], [-40, 115], [-140, 130], [-250, 170], [-330, 140], [-365, 60], [-365, -40], [-340, -135]];
      const n = P.length, out = [];
      const cr = (a, b, c, d, t, i) => 0.5 * ((2 * b[i]) + (-a[i] + c[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (-a[i] + 3 * b[i] - 3 * c[i] + d[i]) * t * t * t);
      for (let i = 0; i < n; i++) {
        const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n];
        for (let k = 0; k < 8; k++) { const t = k / 8; out.push({ x: cr(a, b, c, d, t, 0), z: -cr(a, b, c, d, t, 1) }); }
      }
      gpCenterline._c = out;
      return out;
    }

    const GrandPrix = {
      RIVAL_TOP: 1.0,
      active: false, line: null, segS: null, L: 0, racers: [], decor: null, lights: [],
      pIdx: 0, pLap: 0, pProg: 0, finished: false, place: 0, finishOrder: [], wrongT: 0, wallCd: 0, lastLapShown: 0,
      // The ace: the fastest monster on the grid starts on pole and on the straights it is a touch
      // quicker than you at full throttle, so you need dashes, slipstream and clean corners to beat it.
      ACE_TOP: 1.02, ACE_SKILL: 1.03,
      ace: null, piles: [], pileCd: 0, dropCd: 3, aceSaid: '',

      subtitle() { return app.lang === 'en' ? 'MONSTER GRAND PRIX · 3 laps, finish first!' : '몬스터 그랑프리 · 3바퀴, 1등으로 들어와라!'; },
      introSound() { if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.35, rate: 0.9 }); },

      // ---- track geometry ------------------------------------------------------------------
      _prep() {
        const line = gpCenterline();
        this.line = line;
        const N = line.length;
        this.segS = new Float32Array(N + 1);
        this.tan = []; this.nrm = []; this.curv = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const a = line[i], b = line[(i + 1) % N];
          const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
          this.segS[i + 1] = this.segS[i] + l;
          this.tan.push({ x: dx / l, z: dz / l });
          this.nrm.push({ x: dz / l, z: -dx / l });   // left-hand normal (heading grows to the left)
        }
        this.L = this.segS[N];
        // Corner speed per node from the local radius, then braking zones backwards.
        const vmax = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const a = line[(i - 1 + N) % N], b = line[i], c = line[(i + 1) % N];
          const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(a.x - c.x, a.z - c.z);
          const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
          const R = area > 1e-3 ? (ab * bc * ca) / (4 * area) : 9999;
          this.curv[i] = 1 / R;
          vmax[i] = Math.min(999, Math.sqrt(70 * R));
        }
        for (let pass = 0; pass < 2; pass++) {
          for (let i = N - 1; i >= 0; i--) {
            const j = (i + 1) % N, ds = this.segS[i + 1] - this.segS[i];
            vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[j] * vmax[j] + 2 * 26 * ds));
          }
        }
        this.vmax = vmax;
        this.corners = this._findCorners();
      },

      // The circuit's corners, found once: runs of nodes that keep turning the same way, merged
      // when only a short straight separates them. Each corner has a start and end distance,
      // a direction and its total turn, so the guide never flickers while you drive.
      _findCorners() {
        const N = this.line.length, raw = [];
        let cur = null;
        for (let i = 0; i < N; i++) {
          const t0 = this.tan[i], t1 = this.tan[(i + 1) % N], n0 = this.nrm[i];
          const turn = Math.atan2(t1.x * n0.x + t1.z * n0.z, t1.x * t0.x + t1.z * t0.z);   // + is left (nrm points left: heading grows to the left)
          const ds = this.segS[i + 1] - this.segS[i];
          const k = turn / Math.max(1, ds);
          const sign = Math.abs(k) > 0.0045 ? Math.sign(k) : 0;
          if (sign && cur && cur.dir === sign) { cur.e = this.segS[i + 1]; cur.turn += turn; cur.kMax = Math.max(cur.kMax, Math.abs(k)); }
          else if (sign) { cur = { s: this.segS[i], e: this.segS[i + 1], dir: sign, turn, kMax: Math.abs(k) }; raw.push(cur); }
          else cur = null;
        }
        const merged = [];
        raw.forEach((c) => {
          const last = merged[merged.length - 1];
          if (last && last.dir === c.dir && c.s - last.e < 30) { last.e = c.e; last.turn += c.turn; last.kMax = Math.max(last.kMax, c.kMax); }
          else merged.push(Object.assign({}, c));
        });
        // The loop's last and first corner can be one corner across the start line.
        if (merged.length > 1) {
          const a = merged[merged.length - 1], b = merged[0];
          if (a.dir === b.dir && b.s + this.L - a.e < 30) { b.s = a.s - this.L; b.turn += a.turn; b.kMax = Math.max(a.kMax, b.kMax); merged.pop(); }
        }
        return merged.filter((c) => Math.abs(c.turn) > 0.45).map((c) => ({ s: c.s, e: c.e, right: c.dir < 0, turn: c.turn, kMax: c.kMax, sharp: Math.abs(c.turn) > 1.5 || c.kMax > 1 / 78 }));
      },

      // Point on the line at distance s (wraps), plus lateral offset.
      _at(s, lat) {
        const L = this.L, N = this.line.length;
        s = ((s % L) + L) % L;
        let lo = 0, hi = N - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.segS[m] <= s) lo = m; else hi = m - 1; }
        const i = lo, f = (s - this.segS[i]) / Math.max(0.01, this.segS[i + 1] - this.segS[i]);
        const a = this.line[i], b = this.line[(i + 1) % N], t = this.tan[i], n = this.nrm[i];
        return { x: a.x + (b.x - a.x) * f + n.x * (lat || 0), z: a.z + (b.z - a.z) * f + n.z * (lat || 0), i, yaw: Math.atan2(t.x, t.z), vmax: this.vmax[i] };
      },

      // Nearest point on the line to (x, z), searching around a hint index. Returns s and lateral offset.
      _project(x, z, hint) {
        const N = this.line.length;
        let best = 1e18, bi = hint, bf = 0;
        for (let k = -12; k <= 12; k++) {
          const i = ((hint + k) % N + N) % N, a = this.line[i], t = this.tan[i];
          const l = this.segS[i + 1] - this.segS[i];
          const f = Math.max(0, Math.min(1, ((x - a.x) * t.x + (z - a.z) * t.z) / l));
          const px = a.x + t.x * l * f, pz = a.z + t.z * l * f, d = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (d < best) { best = d; bi = i; bf = f; }
        }
        const a = this.line[bi], n = this.nrm[bi], t = this.tan[bi], l = this.segS[bi + 1] - this.segS[bi];
        const lat = (x - (a.x + t.x * l * bf)) * n.x + (z - (a.z + t.z * l * bf)) * n.z;
        return { i: bi, s: this.segS[bi] + l * bf, lat };
      },

      // ---- set dressing ------------------------------------------------------------------------
      _buildDecor() {
        const g = new THREE.Group(); g.name = 'gpDecor';
        const N = this.line.length;
        const box = new THREE.BoxGeometry(1, 1, 1);
        // Barriers: low walls on both sides, red and white blocks.
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, vertexColors: false });
        const walls = new THREE.InstancedMesh(box, wallMat, N * 2);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const red = new THREE.Color(0xdc2626), white = new THREE.Color(0xf8fafc), blue = new THREE.Color(0x2563eb);
        let k = 0;
        for (let i = 0; i < N; i++) {
          const a = this.line[i], b = this.line[(i + 1) % N], n = this.nrm[i], l = this.segS[i + 1] - this.segS[i];
          [-1, 1].forEach((side) => {
            const off = (GP_HALF_W + 2.6) * side;
            pos.set((a.x + b.x) / 2 + n.x * off, 0.55, (a.z + b.z) / 2 + n.z * off);
            q.setFromAxisAngle(up, Math.atan2(this.tan[i].x, this.tan[i].z));
            sc.set(0.9, 1.1, l + 0.6);
            m4.compose(pos, q, sc); walls.setMatrixAt(k, m4);
            walls.setColorAt(k, (i % 2) ? red : white);
            k++;
          });
        }
        walls.instanceMatrix.needsUpdate = true; if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
        g.add(walls);
        // Curbs on the inside and outside of every real corner.
        const curbCount = [];
        for (let i = 0; i < N; i++) if (this.curv[i] > 1 / 90) curbCount.push(i);
        const curbs = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), curbCount.length * 2);
        k = 0;
        curbCount.forEach((i) => {
          const a = this.line[i], b = this.line[(i + 1) % N], n = this.nrm[i], l = this.segS[i + 1] - this.segS[i];
          [-1, 1].forEach((side) => {
            const off = (GP_HALF_W - 0.6) * side;
            pos.set((a.x + b.x) / 2 + n.x * off, 0.09, (a.z + b.z) / 2 + n.z * off);
            q.setFromAxisAngle(up, Math.atan2(this.tan[i].x, this.tan[i].z));
            sc.set(1.4, 0.12, l + 0.2);
            m4.compose(pos, q, sc); curbs.setMatrixAt(k, m4); curbs.setColorAt(k, (i % 2) ? red : white); k++;
          });
        });
        curbs.instanceMatrix.needsUpdate = true; if (curbs.instanceColor) curbs.instanceColor.needsUpdate = true;
        g.add(curbs);
        // Start/finish: checkered strip, gantry with five lights, banner.
        const s0 = this._at(0, 0);
        const yaw = s0.yaw;
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 32;
        const cx = cv.getContext('2d');
        for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { cx.fillStyle = (x + y) % 2 ? '#111' : '#fff'; cx.fillRect(x * 16, y * 16, 16, 16); }
        const chk = new THREE.Mesh(new THREE.PlaneGeometry(GP_HALF_W * 2, 3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }));
        chk.rotation.set(-Math.PI / 2, 0, yaw + Math.PI / 2); chk.position.set(s0.x, 0.06, s0.z); g.add(chk);
        const gantry = new THREE.Group(); gantry.position.set(s0.x, 0, s0.z); gantry.rotation.y = yaw;
        const steel = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
        [-1, 1].forEach((side) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 0.8), steel); p.position.set(side * (GP_HALF_W + 2), 4.5, 0); gantry.add(p); });
        const beam = new THREE.Mesh(new THREE.BoxGeometry(GP_HALF_W * 2 + 5, 1.6, 1), steel); beam.position.y = 8.6; gantry.add(beam);
        const bcv = document.createElement('canvas'); bcv.width = 512; bcv.height = 64;
        const bx = bcv.getContext('2d'); bx.fillStyle = '#dc2626'; bx.fillRect(0, 0, 512, 64); bx.fillStyle = '#fff'; bx.font = 'bold 40px "Russo One", sans-serif'; bx.textAlign = 'center'; bx.fillText('MONSTER GRAND PRIX', 256, 46);
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(GP_HALF_W * 2 + 4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bcv) }));
        banner.position.set(0, 10.6, -0.55); banner.rotation.y = Math.PI; gantry.add(banner);  // faces the cars coming to the line
        const banner2 = banner.clone(); banner2.position.z = 0.55; banner2.rotation.y = 0; gantry.add(banner2);
        this.lights = [];
        for (let i = 0; i < 5; i++) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0x1f2937 }));
          m.position.set((i - 2) * 1.4, 8.6, -0.6); gantry.add(m); this.lights.push(m);
        }
        g.add(gantry);
        // Grandstands along the start straight with a colourful crowd.
        const stand = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
        const crowdCols = [0xef4444, 0xfacc15, 0x22d3ee, 0xa3e635, 0xf472b6, 0xffffff, 0x60a5fa];
        const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), new THREE.MeshStandardMaterial({ color: 0xffffff }), 3 * 4 * 40);
        k = 0;
        [-120, -10, 100].forEach((sOff, si) => {
          const p = this._at(sOff, -(GP_HALF_W + 9));
          const st = new THREE.Group(); st.position.set(p.x, 0, p.z); st.rotation.y = p.yaw;
          for (let r = 0; r < 4; r++) {
            const step = new THREE.Mesh(new THREE.BoxGeometry(5, 1.2, 40), stand);
            step.position.set(-r * 2.2, 0.6 + r * 1.2, 0); st.add(step);
          }
          const roof = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 42), new THREE.MeshStandardMaterial({ color: si === 1 ? 0xdc2626 : 0xf8fafc }));
          roof.position.set(-3.4, 7.6, 0); st.add(roof);
          g.add(st);
          st.updateMatrixWorld(true);
          for (let r = 0; r < 4; r++) for (let c = 0; c < 40; c++) {
            const lp = new THREE.Vector3(-r * 2.2, 1.75 + r * 1.2, -19 + c * 0.97).applyMatrix4(st.matrixWorld);
            m4.makeTranslation(lp.x, lp.y, lp.z); crowd.setMatrixAt(k, m4);
            crowd.setColorAt(k, new THREE.Color(crowdCols[(r * 7 + c * 3 + si) % crowdCols.length])); k++;
          }
        });
        crowd.count = k; crowd.instanceMatrix.needsUpdate = true; if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
        g.add(crowd); this.crowd = crowd;
        // Tyre stacks on the outside of the hairpin and the chicane.
        const tyreMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
        let tyres = 0;
        for (let i = 0; i < N && tyres < 60; i++) {
          if (this.curv[i] < 1 / 40) continue;
          // _turnSign < 0 is a left turn; nrm points left, so the outside is -nrm for a left turn.
          const sideOut = -(Math.sign(this._turnSign(i)) || 1);
          for (let h = 0; h < 3; h++) {
            const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.28, 6, 12), tyreMat);
            const p = this._at(this.segS[i], -sideOut * (GP_HALF_W + 4.2));
            t.rotation.x = Math.PI / 2; t.position.set(p.x, 0.3 + h * 0.5, p.z); g.add(t);
          }
          tyres++;
        }
        return g;
      },
      _turnSign(i) {
        const N = this.line.length, a = this.tan[(i - 1 + N) % N], b = this.tan[i];
        return a.x * b.z - a.z * b.x;
      },

      // ---- racers -----------------------------------------------------------------------------
      _pickRivals() {
        const beaten = GLOBE_CITIES.filter((c) => app.clearedRegions[c.id]);
        const pool = (beaten.length >= 2 ? beaten : GLOBE_CITIES).slice(-5);
        while (pool.length < 5) pool.push(GLOBE_CITIES[pool.length]);
        return pool.slice(0, 5);
      },

      setup() {
        this.active = true; this.finished = false; this.finishOrder = []; this.wrongT = 0; this.wallCd = 0; this.lastLapShown = 0;
        this._prep();
        if (this.decor && this.decor.parent) this.decor.parent.remove(this.decor);
        this.decor = this._buildDecor();
        cityWorldGroup.add(this.decor);
        // Grid: two columns, 9 m rows behind the line. The player starts third (row 2, left).
        const slots = [];
        for (let r = 0; r < 3; r++) [-4.6, 4.6].forEach((lat) => slots.push({ s: -10 - r * 11 - (lat > 0 ? 5 : 0), lat }));
        const playerSlot = 2;
        this.racers = [];
        const rivals = this._pickRivals();
        // The ace goes on pole: a speed-type monster if one is on the grid, else the first rival.
        const aceIdx = Math.max(0, rivals.findIndex((c) => { const t = MonsterKit.profile(c.boss); return t && t.type === 'speed'; }));
        rivals.unshift(rivals.splice(aceIdx, 1)[0]);
        this.piles.forEach((pl) => { if (pl.mesh.parent) pl.mesh.parent.remove(pl.mesh); });
        this.piles = []; this.pileCd = 0; this.dropCd = 6; this.aceSaid = ''; this.ceremonyDone = false;
        MonsterKit.hazards.forEach((h) => { if (h.mesh.parent) h.mesh.parent.remove(h.mesh); if (h.ring && h.ring.parent) h.ring.parent.remove(h.ring); });
        MonsterKit.hazards = [];
        let ri = 0;
        slots.forEach((slot, idx) => {
          if (idx === playerSlot) return;
          const city = rivals[ri++];
          const mesh = CityBossFactory.buildBoss3D(city.boss);
          const ud = mesh.userData || {};
          ['bossArrow', 'bossSkyPillar', 'bossSkyCore', 'bossGroundRing'].forEach((k2) => { if (ud[k2]) ud[k2].visible = false; });
          const bb = new THREE.Box3().setFromObject(mesh), sz = bb.getSize(new THREE.Vector3());
          mesh.scale.multiplyScalar(5.2 / Math.max(1, sz.z, sz.x));
          cityWorldGroup.add(mesh);
          const p = this._at(slot.s, slot.lat);
          const isAce = ri === 1;
          const r = { city, mesh, spec: city.boss, s: slot.s, lat: slot.lat, laneT: slot.lat, v: 0, skill: isAce ? this.ACE_SKILL : ([1.03, 1.0, 0.97, 0.94][ri - 2] || 0.96), x: p.x, z: p.z, yaw: p.yaw, done: false, bumpCd: 0, idx: p.i, ace: isAce, dropCd: 8 + ri * 2.5, spinT: 0, spinYaw: 0 };
          mesh.position.set(p.x, 0.04, p.z); mesh.rotation.y = p.yaw;
          if (isAce) { this.ace = r; r.tag = this._aceTag(); mesh.add(r.tag); r.tag.position.set(0, Math.max(4, sz.y * 5.2 / Math.max(1, sz.z, sz.x)) / mesh.scale.y + 2 / mesh.scale.y, 0); r.tag.scale.multiplyScalar(1 / mesh.scale.y); }
          try { BossLife.attach(r); } catch (e) { r.life = null; }
          this.racers.push(r);
        });
        const ps = this._at(slots[playerSlot].s, slots[playerSlot].lat);
        app.px = ps.x; app.pz = ps.z; app.heading = ps.yaw; app.speed = 0;
        PhysicsArena.vx = PhysicsArena.vz = 0;
        const pr0 = this._project(app.px, app.pz, ps.i);
        // Behind the line the projection wraps to the end of the loop: that is lap -1.
        this.pIdx = pr0.i; this.pLap = pr0.s > this.L / 2 ? -1 : 0; this.pProg = this.pLap * this.L + pr0.s; this.pLat = pr0.lat;
        BonusRunner.setHud(this._hudHtml());
      },

      go() {
        this.lights.forEach((l) => l.material.color.setHex(0x22c55e));
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.4, rate: 1.2 });
      },

      // ---- per frame ----------------------------------------------------------------------------
      update(dt, running) {
        if (!this.active) return;
        // Start lights follow the countdown: one more red each beat, all green on GO.
        if (!running) {
          const lit = BonusRunner.phase === 'count' ? Math.min(5, (BonusRunner.countStep + 1) * 2 - 1) : 0;
          this.lights.forEach((l, i) => l.material.color.setHex(i < lit ? 0xef4444 : 0x1f2937));
        }
        const now = performance.now() * 0.001;
        this._trackPlayer(dt, running);
        const ref = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;
        this.racers.forEach((r) => this._driveRacer(r, dt, running, ref, now));
        if (running) { this._ranking(); this._hazards(dt); this._aceTalk(); }
        this._cornerGuide(running);
        if (this.crowd && Math.random() < 0.3) this.crowd.position.y = Math.abs(Math.sin(now * 9)) * 0.12;
        BonusRunner.setHud(this._hudHtml(), this.wrongT > 1.2);
      },

      // Big arrow at the top for the next corner: shown from 150 m before it until its exit,
      // pulsing in the last 50 m. One corner at a time, so it does not flicker.
      _cornerGuide(running) {
        let el = document.getElementById('gpTurn');
        if (!el) { el = document.createElement('div'); el.id = 'gpTurn'; document.body.appendChild(el); }
        if (!running || this.finished || this.wrongT > 1.2 || !this.corners || !this.corners.length) { el.className = ''; el.dataset.k = ''; return; }
        const L = this.L, s = ((this.pProg % L) + L) % L;
        let c = null, dist = 0;
        for (let lap = 0; lap < 2 && !c; lap++) {
          for (const k of this.corners) {
            const cs = k.s + lap * L, ce = k.e + lap * L;
            if (ce - 12 > s) { c = k; dist = cs - s; break; }
          }
        }
        if (!c || dist > 150) { el.className = ''; el.dataset.k = ''; return; }
        const right = c.right, sharp = c.sharp, en = app.lang === 'en';
        const key = (right ? 'R' : 'L') + (sharp ? 2 : 1) + ':' + Math.round(c.s);
        if (el.dataset.k !== key) {
          el.dataset.k = key;
          const nCh = sharp ? 3 : 2, w = 46 * nCh;
          let poly = '';
          for (let i = 0; i < nCh; i++) { const x = i * 46; poly += right ? `<polygon points="${x},0 ${x + 22},0 ${x + 52},40 ${x + 22},80 ${x},80 ${x + 30},40"/>` : `<polygon points="${x + 52},0 ${x + 30},0 ${x},40 ${x + 30},80 ${x + 52},80 ${x + 22},40"/>`; }
          const arrows = `<svg viewBox="-4 -4 ${w + 14} 88" height="1em">${poly}</svg>`;
          const label = sharp ? (en ? (right ? 'SHARP RIGHT' : 'SHARP LEFT') : (right ? '급 오른쪽' : '급 왼쪽')) : (en ? (right ? 'RIGHT' : 'LEFT') : (right ? '오른쪽 커브' : '왼쪽 커브'));
          // Arrows only: the shape, colour and count already say which way and how sharp.
          el.innerHTML = `<span class="t-arr">${arrows}</span>`; el.setAttribute('aria-label', label);
          if (sharp && typeof SoundStudio !== 'undefined' && SoundStudio.playUiTick) SoundStudio.playUiTick();
        }
        el.className = 'on ' + (sharp ? 'sharp' : 'mild') + (dist < 50 ? ' near' : '');
      },

      _trackPlayer(dt, running) {
        const pr = this._project(app.px, app.pz, this.pIdx);
        const N = this.line.length;
        // Lap counting: crossing the line forward adds a lap, backwards takes it away.
        if (this.pIdx > N - 15 && pr.i < 15) this.pLap++;
        else if (this.pIdx < 15 && pr.i > N - 15) this.pLap--;
        this.pIdx = pr.i; this.pLat = pr.lat;
        this.pProg = this.pLap * this.L + pr.s;
        // Wrong-way warning.
        const t = this.tan[pr.i], fwd = Math.sin(app.heading) * t.x + Math.cos(app.heading) * t.z;
        if (running && app.speed > 8 && fwd < -0.3) this.wrongT += dt; else this.wrongT = Math.max(0, this.wrongT - dt * 2);
        if (!running || this.finished) return;
        const lap = Math.floor(this.pProg / this.L) + 1;
        if (lap > this.lastLapShown && lap >= 2 && lap <= GP_LAPS) {
          this.lastLapShown = lap;
          const en = app.lang === 'en';
          // From lap 2 crashed debris lies on the straights; the final lap gets more of it.
          this._spawnPiles(lap === GP_LAPS ? 3 : 3, lap);
          FirstRun.callout(lap === GP_LAPS ? (en ? 'FINAL LAP!' : '마지막 바퀴!') : `LAP ${lap}/${GP_LAPS}`, en ? '⚠ Debris on the track!' : '⚠ 코스에 잔해가 떨어졌다!', lap === GP_LAPS ? '#f97316' : '#facc15');
          SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep();
        }
        if (this.pProg >= GP_LAPS * this.L) {
          this.finished = true;
          this.finishOrder.push('player');
          this.place = this.finishOrder.length;
          setTimeout(() => { if (BonusRunner.active === this) BonusRunner.finish(true); }, 1400);
        }
      },

      // Barriers: the car is pushed back onto the track and loses some speed. Runs after physics.
      afterPhysics(dt) {
        if (!this.active || this.pLat == null) return;
        if (this.wallCd > 0) this.wallCd -= dt;
        const pr = this._project(app.px, app.pz, this.pIdx), lim = GP_HALF_W + 1.4;
        if (Math.abs(pr.lat) > lim) {
          const n = this.nrm[pr.i], over = Math.abs(pr.lat) - lim, sg = Math.sign(pr.lat);
          app.px -= n.x * over * sg; app.pz -= n.z * over * sg;
          const vn = PhysicsArena.vx * n.x + PhysicsArena.vz * n.z;
          if (vn * sg > 0) { PhysicsArena.vx -= n.x * vn * 1.3; PhysicsArena.vz -= n.z * vn * 1.3; }
          if (this.wallCd <= 0 && Math.abs(app.speed) > 12) {
            this.wallCd = 0.5;
            app.speed *= 0.7;
            FXPool.spawnMetalDebris && FXPool.spawnMetalDebris(app.px + n.x * sg, 0.8, app.pz + n.z * sg, 0xdc2626, 0xf8fafc, 4);
            SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.5, false);
            FeelFX.rollTrauma = Math.min(1, (FeelFX.rollTrauma || 0) + 0.25);
          }
        }
        // Debris piles: a hard knock, a big loss of speed and a twitch of the wheel. No hearts.
        if (this.pileCd > 0) this.pileCd -= dt;
        const pRad = (MOUNTS[app.mountId] && MOUNTS[app.mountId].radius) || 1.3;
        this.piles.forEach((pl) => {
          const dx = app.px - pl.x, dz = app.pz - pl.z, d = Math.hypot(dx, dz), R = pl.r + pRad;
          if (d < R && d > 0.01 && app.py < 1.4) {
            const ux = dx / d, uz = dz / d;
            app.px = pl.x + ux * R; app.pz = pl.z + uz * R;
            if (this.pileCd <= 0 && Math.abs(app.speed) > 6) {
              this.pileCd = 0.8;
              app.speed *= 0.45; PhysicsArena.yawSpinVel = (PhysicsArena.yawSpinVel || 0) + (Math.random() < 0.5 ? -1 : 1) * 2.2;
              PhysicsArena.impVx = ux * 7; PhysicsArena.impVz = uz * 7;
              FXPool.spawnMetalDebris && FXPool.spawnMetalDebris(pl.x, 1, pl.z, 0xdc2626, 0xf8fafc, 14);
              SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.9, false);
              PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.6);
              FeelFX.vibrate && FeelFX.vibrate([0, 50, 30, 40]);
              FXPool.addFloatingText(app.lang === 'en' ? '💥 HIT THE DEBRIS!' : '💥 잔해에 부딪혔다!', '#fca5a5');
              pl.hitT = 0.4;
            }
          }
          if (pl.hitT > 0) { pl.hitT -= dt; pl.mesh.rotation.z = Math.sin(pl.hitT * 60) * 0.06 * pl.hitT; }
        });
        // Contact with rivals: shove apart, trade a little speed, no damage.
        this.racers.forEach((r) => {
          const dx = app.px - r.x, dz = app.pz - r.z, d = Math.hypot(dx, dz);
          if (d < 4.4 && d > 0.01) {
            const push = (4.4 - d) / 2, ux = dx / d, uz = dz / d;
            app.px += ux * push; app.pz += uz * push;
            r.lat -= (ux * this.nrm[r.idx].x + uz * this.nrm[r.idx].z) * push;
            if (r.bumpCd <= 0) {
              r.bumpCd = 0.6;
              const ahead = (r.s > this.pProg);
              r.v *= ahead ? 0.92 : 1.0; app.speed *= ahead ? 0.97 : 0.95;
              FXPool.spawnMetalDebris && FXPool.spawnMetalDebris(app.px - ux * 2, 1, app.pz - uz * 2, 0xfacc15, 0xffffff, 3);
              SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.35, false);
            }
          }
        });
      },

      _driveRacer(r, dt, running, ref, now) {
        if (r.bumpCd > 0) r.bumpCd -= dt;
        if (running && !r.done) {
          const here = this._at(r.s, 0);
          const look = this._at(r.s + 25 + r.v * 0.6, 0);
          // Speed: the slower of the corner here and the corner ahead, scaled to the player's mount.
          const scale = ref / 70;
          let want = Math.min(here.vmax, look.vmax) * scale * r.skill;
          // On a straight a rival tops out a little under the player's own cruising speed (the best of
          // them at 97%), so flat out you hold your place or gain; dashes and cleaner corners win races.
          const cruise = ref * CRUISE_SPEED_MULT;
          want = Math.min(want, cruise * (r.ace ? this.ACE_TOP : Math.min(1, r.skill) * this.RIVAL_TOP));
          // spun out on a peel or oil: brakes hard for a moment
          if (r.spinT > 0) { r.spinT -= dt; want *= 0.35; r.spinYaw += dt * 11 * (r.spinDir || 1); if (r.spinT <= 0) r.spinYaw = 0; }
          // Nitro bursts: every rival fires one now and then (flames out the back).
          r.nitroCd = (r.nitroCd == null ? 4 + Math.random() * 6 : r.nitroCd) - dt;
          if (r.nitroCd <= 0) { r.nitroCd = 7 + Math.random() * 6; r.nitroT = 1.6; }
          if (r.mesh.userData.nitroBlueMat) r.mesh.userData.nitroBlueMat.opacity = r.nitroT > 0 ? 1 : 0;
          if (r.nitroT > 0) {
            r.nitroT -= dt; want *= 1.12;
            if (Math.random() < 0.7) FXPool.spawnDriftPuff(r.x - Math.sin(r.yaw) * 3.2, 0.8, r.z - Math.cos(r.yaw) * 3.2, 0xfb923c);
          }
          // Keep the race tight: rivals never let the player get away, and ease off only when far ahead.
          const gap = r.s - this.pProg;
          // The ace is the real rival: it hangs on to a dashing player instead of fading, so the lead
          // keeps changing hands. Behind, it opens up (more the further back it is); well ahead it eases.
          if (r.ace) {
            if (gap < -12) want = Math.max(want, Math.min(here.vmax, look.vmax) * scale) * (gap < -60 ? 1.2 : 1.1);
            else if (gap > 10) want *= gap > 40 ? 0.93 : 0.97;
            if (gap < -12 && r.nitroCd > 2.5 && Math.random() < dt * 0.25) r.nitroCd = 0;
          }
          if (gap > 120) want *= 0.9;
          else if (gap < -150) want *= 1.15;
          else if (gap < -70) want *= 1.07;
          if (this.finished) want *= 0.85;
          const acc = want > r.v ? 10 : 24;
          r.v += Math.max(-acc * dt, Math.min(acc * dt, want - r.v));
          // Side by side with the player: lean into them (a shove, never hearts).
          const pds = this.pProg - r.s, plat = (this.pLat || 0) - r.lat;
          if (pds < -2 && pds > -14 && Math.abs(plat) < 3) MountSkills.gain(4 * dt);  // drafting
          if (Math.abs(pds) < 5 && Math.abs(plat) < 6 && Math.abs(plat) > 1) r.laneT = r.lat + Math.sign(plat) * 3;
          // Lanes: drift to the inside of the next corner, dodge a racer right ahead.
          const turn = this._turnSign(look.i);
          let laneT = Math.abs(this.curv[look.i]) > 1 / 120 ? -Math.sign(turn) * 6 : r.laneT;
          const lapS = Math.floor(r.s / this.L) * this.L;
          const blockers = this.racers.concat([{ s: this.pProg, lat: this.pLat || 0, isP: true }], this.piles.map((pl) => ({ s: lapS + pl.s + (lapS + pl.s < r.s ? this.L : 0), lat: pl.lat })));
          blockers.forEach((o) => {
            if (o === r) return;
            const ds = (o.s - r.s);
            if (ds > 0 && ds < (o.isP || o.city ? 14 : 30) && Math.abs((o.lat || 0) - r.lat) < 4.5) laneT = (o.lat || 0) > 0 ? (o.lat || 0) - 6.5 : (o.lat || 0) + 6.5;
          });
          laneT = Math.max(-GP_HALF_W + 2.5, Math.min(GP_HALF_W - 2.5, laneT));
          r.lat += Math.max(-5 * dt, Math.min(5 * dt, laneT - r.lat));
          r.s += r.v * dt;
          if (r.s >= GP_LAPS * this.L && !r.done) { r.done = true; this.finishOrder.push(r); }
        } else if (r.done) {
          r.v = Math.max(0, r.v - 10 * dt); r.s += r.v * dt;
        }
        const p = this._at(r.s, r.lat);
        r.idx = p.i;
        let dy = p.yaw - r.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        r.yaw += dy * Math.min(1, dt * 8);
        r.x = p.x; r.z = p.z;
        r.mesh.position.set(p.x, 0.04, p.z); r.mesh.rotation.y = r.yaw + (r.spinYaw || 0);
        if (r.life) { try { BossLife.animate(r, dt, now); } catch (e) { r.life = null; } }
        if (r.mesh.userData.wheels) r.mesh.userData.wheels.forEach((w) => { w.rotation.x += r.v * dt * 0.8; });
        if (r.v > 30 && Math.random() < 0.05) FXPool.spawnDriftPuff(p.x - Math.sin(r.yaw) * 3, 0.3, p.z - Math.cos(r.yaw) * 3, 0xe5e7eb);
      },

      // ---- hazards ------------------------------------------------------------------------------
      // Debris piles (barrels and crates) on straights ahead of the player, on alternating sides.
      _spawnPiles(n, lap) {
        const N = this.line.length, s0 = ((this.pProg % this.L) + this.L) % this.L;
        const spots = [];
        for (let k = 0; k < 400 && spots.length < n; k++) {
          const s = (s0 + 140 + Math.random() * (this.L - 260)) % this.L;
          const i = this._at(s, 0).i;
          let straight = true;
          for (let j = -6; j <= 6; j++) if (this.curv[(i + j + N) % N] > 1 / 160) { straight = false; break; }
          if (!straight || spots.some((q) => Math.abs(q - s) < 120) || this.piles.some((q) => Math.abs(q.s - s) < 120) || s < 60 || s > this.L - 60) continue;
          spots.push(s);
        }
        spots.forEach((s, k) => {
          const lat = ((k + lap) % 2 ? 1 : -1) * (4 + Math.random() * 5);
          const p = this._at(s, lat);
          const mesh = this._pileMesh(); mesh.position.set(p.x, 0, p.z); mesh.rotation.y = p.yaw + Math.random() * 0.6;
          cityWorldGroup.add(mesh);
          // falls in from above with a thud
          mesh.position.y = 14; const pl = { s, lat, x: p.x, z: p.z, r: 2.9, mesh, fallT: 0.6, hitT: 0 };
          this.piles.push(pl);
        });
      },
      _pileMesh() {
        if (!this._pileMats) this._pileMats = {
          red: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }), white: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
          crate: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 }), tyre: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 }),
          stripe: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
          barrel: new THREE.CylinderGeometry(0.55, 0.55, 1.3, 12), box: new THREE.BoxGeometry(1.3, 1.3, 1.3), tor: new THREE.TorusGeometry(0.55, 0.28, 6, 12)
        };
        const M = this._pileMats, g = new THREE.Group();
        [[-1.2, 0, 0.4, 'red'], [0, 0, -0.6, 'white'], [1.1, 0, 0.5, 'red'], [-0.3, 1.3, 0.1, 'white']].forEach(([x, y, z, c]) => { const b = new THREE.Mesh(M.barrel, M[c]); b.position.set(x, 0.65 + y, z); g.add(b); });
        const crate = new THREE.Mesh(M.box, M.crate); crate.position.set(0.4, 0.65, 1.4); crate.rotation.y = 0.5; g.add(crate);
        const crate2 = new THREE.Mesh(M.box, M.crate); crate2.position.set(-1.6, 0.65, -1.2); crate2.rotation.y = -0.3; crate2.scale.setScalar(0.8); g.add(crate2);
        [[1.8, -0.9], [-2.1, 0.9]].forEach(([x, z]) => { for (let h = 0; h < 2; h++) { const t = new THREE.Mesh(M.tor, M.tyre); t.rotation.x = Math.PI / 2; t.position.set(x, 0.3 + h * 0.5, z); g.add(t); } });
        g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        return g;
      },
      _hazards(dt) {
        // piles drop in
        this.piles.forEach((pl) => {
          if (pl.fallT > 0) {
            pl.fallT -= dt; pl.mesh.position.y = Math.max(0, pl.fallT / 0.6) ** 2 * 14;
            if (pl.fallT <= 0) { pl.mesh.position.y = 0; FXPool.spawnShockwave && FXPool.spawnShockwave(pl.x, 0.2, pl.z, 0xfde047, 5); if (Math.hypot(pl.x - app.px, pl.z - app.pz) < 160 && SoundStudio.playHeavyMetalCrash) SoundStudio.playHeavyMetalCrash(0.4, false); }
          }
        });
        // rivals ahead throw peels or oil back at you: one at a time, only when you are close behind
        MonsterKit.update(dt);
        if (this.dropCd > 0) this.dropCd -= dt;
        if (!this.finished && this.dropCd <= 0) {
          const r = this.racers.find((q) => { const gap = q.s - this.pProg; return !q.done && gap > 14 && gap < 55 && (q.dropCd -= 0) <= 0; });
          if (r) {
            const kind = (MonsterKit.profile(r.spec) || {}).special === 'banana' || Math.random() < 0.5 ? 'banana' : 'oil';
            MonsterKit.fireSpecial({ x: r.x, z: r.z, yaw: r.yaw, spec: r.spec }, kind);
            this.dropCd = 5 + Math.random() * 4; r.dropCd = 12;
          }
        }
        this.racers.forEach((r) => { if (r.dropCd > 0) r.dropCd -= dt; });
        // rivals hit hazards too (not the one they just dropped)
        MonsterKit.hazards.forEach((h) => {
          if ((h.kind !== 'banana' && h.kind !== 'oil') || (h.flyT != null && h.flyT < h.fly) || h.kick) return;
          this.racers.forEach((r) => {
            if (r.done || r.spinT > 0 || (h.owner && h.owner.spec === r.spec && h.life > 6)) return;
            if (Math.hypot(r.x - h.x, r.z - h.z) < (h.kind === 'oil' ? h.r : 2.4)) {
              r.spinT = 0.9; r.spinDir = Math.random() < 0.5 ? -1 : 1; r.v *= 0.6;
              if (h.kind === 'banana') { h.kick = { vx: Math.sin(r.yaw) * 10, vy: 8, vz: Math.cos(r.yaw) * 10 }; h.life = 1.2; if (h.ring) h.ring.visible = false; }
              if (Math.hypot(r.x - app.px, r.z - app.pz) < 90) { FXPool.addFloatingText(app.lang === 'en' ? `🍌 ${r.city.flag} SPUN OUT!` : `🍌 ${r.city.flag} 미끄덩!`, '#fde047'); SoundStudio.playTireScreechUTurn && SoundStudio.playTireScreechUTurn(); }
            }
          });
        });
        // piles knock rivals too
        this.piles.forEach((pl) => {
          if (pl.fallT > 0) return;
          this.racers.forEach((r) => { if (!r.done && r.spinT <= 0 && Math.hypot(r.x - pl.x, r.z - pl.z) < pl.r + 2) { r.spinT = 0.7; r.spinDir = 1; r.v *= 0.5; } });
        });
      },
      // The ace's name tag (⚡ over its roof) and a word when it passes you or you pass it.
      _aceTag() {
        const c = document.createElement('canvas'); c.width = 256; c.height = 96;
        const g = c.getContext('2d');
        g.fillStyle = 'rgba(15,23,42,0.85)'; g.beginPath(); g.roundRect ? g.roundRect(8, 10, 240, 70, 22) : g.rect(8, 10, 240, 70); g.fill();
        g.lineWidth = 6; g.strokeStyle = '#facc15'; g.stroke();
        g.fillStyle = '#fde047'; g.font = 'bold 44px "Black Han Sans", sans-serif'; g.textAlign = 'center'; g.fillText(app.lang === 'en' ? '⚡ ACE' : '⚡ 에이스', 128, 62);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
        sp.scale.set(4.2, 1.6, 1); sp.renderOrder = 10;
        return sp;
      },
      _aceTalk() {
        const a = this.ace; if (!a || this.finished) return;
        const ahead = a.s > this.pProg, en = app.lang === 'en';
        const st = ahead ? 'a' : 'p';
        if (this.aceSaid && st !== this.aceSaid && Math.abs(a.s - this.pProg) < 20) {
          if (st === 'p') { FXPool.addFloatingText(en ? '⚡ You passed the ACE!' : '⚡ 에이스를 제쳤다!', '#fde047'); MountSkills.gain(15); }
          else FXPool.addFloatingText(en ? '⚡ The ACE is back in front!' : '⚡ 에이스가 다시 앞질렀다!', '#fca5a5');
        }
        this.aceSaid = st;
      },

      // ---- podium -----------------------------------------------------------------------------
      // After the race: the top three on a podium by the start line, confetti and fireworks, the
      // camera circling. Tap to skip. Then the usual result card.
      ceremony(done) {
        if (this.ceremonyDone || !this.line) { done(); return; }
        this.ceremonyDone = true;
        const en = app.lang === 'en';
        // final order: finished first, then by distance
        this._ranking();
        const all = this.racers.map((r) => ({ r, prog: r.done ? GP_LAPS * this.L + 1000 - this.finishOrder.indexOf(r) : r.s }));
        all.push({ r: 'player', prog: this.finished ? GP_LAPS * this.L + 1000 - this.finishOrder.indexOf('player') : this.pProg });
        all.sort((a, b) => b.prog - a.prog);
        const top = all.slice(0, 3).map((x) => x.r), place = all.findIndex((x) => x.r === 'player') + 1;
        // podium beside the start straight
        const p0 = this._at(-30, GP_HALF_W + 24), yaw = p0.yaw - Math.PI / 2;
        const g = new THREE.Group(); g.position.set(p0.x, 0, p0.z); g.rotation.y = yaw;
        const blockMat = [0xfacc15, 0xe5e7eb, 0xd97706].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.35 }));
        const H = [3.2, 2.2, 1.4], X = [0, -6.2, 6.2];
        const numTex = (n) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = 'bold 96px "Black Han Sans", sans-serif'; x.textAlign = 'center'; x.fillText(String(n), 64, 100); return new THREE.CanvasTexture(c); };
        for (let k = 0; k < 3; k++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(5.8, H[k], 5.2), blockMat[k]); b.position.set(X[k], H[k] / 2, 0); g.add(b);
          const nm = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: numTex(k + 1), transparent: true })); nm.position.set(X[k], H[k] * 0.5, 2.62); g.add(nm);
        }
        const back = new THREE.Mesh(new THREE.BoxGeometry(22, 9, 0.6), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.6 })); back.position.set(0, 4.5, -4.2); g.add(back);
        const bc = document.createElement('canvas'); bc.width = 512; bc.height = 96; const bx = bc.getContext('2d');
        bx.fillStyle = '#fde047'; bx.font = 'bold 60px "Black Han Sans", sans-serif'; bx.textAlign = 'center'; bx.fillText('🏆 GRAND PRIX', 256, 72);
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true })); banner.position.set(0, 7.2, -3.85); g.add(banner);
        cityWorldGroup.add(g); g.updateMatrixWorld(true);
        // racers on the blocks (the player's own mount stands in for the player)
        const stands = [];
        top.forEach((who, k) => {
          let m;
          if (who === 'player') { m = playerRoot; }
          else { m = who.mesh; }
          const wp = new THREE.Vector3(X[k], H[k] + 0.05, 0).applyMatrix4(g.matrixWorld);
          stands.push({ m, wp, k, isP: who === 'player', y0: H[k] + 0.05, who });
          if (who !== 'player') { m.position.copy(wp); m.rotation.set(0, yaw, 0); const sc = 3.6 / Math.max(1, new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).x); m.scale.multiplyScalar(Math.min(1, sc)); }
        });
        // rivals not on the podium are hidden; the player is parked on the podium or in front of it
        this.racers.forEach((r) => { if (!top.includes(r)) r.mesh.visible = false; if (r.tag) r.tag.visible = false; });
        const pp = stands.find((x) => x.isP);
        if (pp) { app.px = pp.wp.x; app.pz = pp.wp.z; app.py = pp.y0; app.heading = yaw; }
        else { const fw = new THREE.Vector3(0, 0, 9).applyMatrix4(g.matrixWorld); app.px = fw.x; app.pz = fw.z; app.py = 0; app.heading = yaw + Math.PI; }
        playerRoot.position.set(app.px, app.py, app.pz); playerRoot.rotation.set(0, app.heading, 0);
        // trophy over the winner
        const trophy = new THREE.Group();
        const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2, emissive: 0x7c5a00, emissiveIntensity: 0.4 });
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.35, 1.3, 20, 1, true), gold); cup.position.y = 1.6; trophy.add(cup);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.7, 10), gold); stem.position.y = 0.6; trophy.add(stem);
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 1.1), new THREE.MeshStandardMaterial({ color: 0x1f2937 })); base.position.y = 0.18; trophy.add(base);
        [-1, 1].forEach((sd) => { const h = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.08, 8, 16, Math.PI), gold); h.position.set(sd * 0.95, 1.7, 0); h.rotation.z = -sd * Math.PI / 2; trophy.add(h); });
        const tw = new THREE.Vector3(0, H[0] + 5.6, 0).applyMatrix4(g.matrixWorld); trophy.position.copy(tw); cityWorldGroup.add(trophy);
        // label
        let card = document.getElementById('gpPodium');
        if (!card) { card = document.createElement('div'); card.id = 'gpPodium'; document.body.appendChild(card); }
        const ord = (n) => en ? (['', '1st', '2nd', '3rd'][n] || `${n}th`) : `${n}위`;
        const name = (who) => who === 'player' ? (en ? 'YOU' : '나') : `${who.city.flag} ${String((en && who.city.nameEn) || who.city.name || '').split(/[ ·]/)[0]}`;
        card.innerHTML = `<div class="gpp-place ${place === 1 ? 'win' : ''}">${place === 1 ? (en ? '🏆 CHAMPION!' : '🏆 우승!') : (place <= 3 ? (en ? `🥈 ${ord(place)} PLACE!` : `${place === 2 ? '🥈' : '🥉'} ${ord(place)}!`) : (en ? `${ord(place)} place` : `${ord(place)}`))}</div>` +
          `<div class="gpp-list">${top.map((w, k) => `<div class="${w === 'player' ? 'me' : ''}"><b>${['🥇', '🥈', '🥉'][k]}</b> ${name(w)}</div>`).join('')}</div><div class="gpp-skip">${en ? 'tap to continue' : '탭하면 계속'}</div>`;
        card.className = 'on';
        if (typeof BonusRunner !== 'undefined') BonusRunner._hud(false);
        const tu = document.getElementById('gpTurn'); if (tu) tu.className = '';
        document.getElementById('drivingHud').classList.add('hidden');
        if (place === 1) { SoundStudio.playMissionCompleteTrill && SoundStudio.playMissionCompleteTrill(); SoundStudio.playFemalePraise && SoundStudio.playFemalePraise('takedown'); }
        else if (SoundStudio.playUiConfirmSweep) SoundStudio.playUiConfirmSweep();
        this._pod = { g, trophy, stands, t: 0, done, fw: 0, card, yaw, place };
        app.mode = 'gpPodium';
        const skip = () => { if (this._pod && this._pod.t > 0.6) this._endCeremony(); };
        this._podSkip = skip; window.addEventListener('pointerdown', skip); window.addEventListener('keydown', skip);
      },
      updateCeremony(dt) {
        const P = this._pod; if (!P) return;
        P.t += dt;
        const t = P.t;
        // camera: rises in from the front and circles slowly
        const c = new THREE.Vector3(0, 3.5, 0).applyMatrix4(P.g.matrixWorld);
        const a = P.yaw + Math.sin(t * 0.35) * 0.55, dist = 23 - Math.min(5, t * 2);
        camera.position.set(c.x + Math.sin(a) * dist, 6 + Math.max(0, 4 - t * 2.2), c.z + Math.cos(a) * dist);
        camera.lookAt(c.x, 3.4, c.z);
        if (camera.fov !== 46) { camera.fov = 46; camera.updateProjectionMatrix(); }
        // winners hop, the champion spins once; the trophy turns and glints
        P.stands.forEach((s) => {
          const hop = Math.max(0, Math.sin(t * 5.5 + s.k)) * (s.k === 0 ? 0.6 : 0.3) * Math.min(1, t);
          if (s.isP) { playerRoot.position.y = s.y0 + hop; if (s.k === 0 && t < 1.2) playerRoot.rotation.y = P.yaw + t / 1.2 * Math.PI * 2; }
          else { s.m.position.y = s.wp.y + hop; if (s.k === 0 && t < 1.2) s.m.rotation.y = P.yaw + t / 1.2 * Math.PI * 2; if (s.who.life) { try { BossLife.animate(s.who, dt, performance.now() / 1000); } catch (e) {} } }
        });
        P.trophy.rotation.y += dt * 1.6; P.trophy.position.y += Math.sin(t * 3) * 0.004;
        // confetti and fireworks
        if (Math.random() < 0.7) { const q = new THREE.Vector3((Math.random() - 0.5) * 18, 10 + Math.random() * 3, (Math.random() - 0.5) * 6).applyMatrix4(P.g.matrixWorld); FXPool.spawnBurst(q.x, q.y, q.z, [0xef4444, 0xfacc15, 0x22d3ee, 0xa3e635, 0xf472b6][Math.floor(Math.random() * 5)], 3); }
        P.fw -= dt;
        if (P.fw <= 0) {
          P.fw = 0.55 + Math.random() * 0.5;
          const q = new THREE.Vector3((Math.random() - 0.5) * 30, 16 + Math.random() * 8, -8 - Math.random() * 6).applyMatrix4(P.g.matrixWorld);
          const col = [0xfde047, 0xf472b6, 0x60a5fa, 0x4ade80][Math.floor(Math.random() * 4)];
          FXPool.spawnBurst(q.x, q.y, q.z, col, 26); FXPool.spawnShockwave && FXPool.spawnShockwave(q.x, q.y, q.z, col, 6);
          if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.18, rate: 1.6 + Math.random() * 0.4 });
        }
        if (t > 6.5) this._endCeremony();
      },
      _endCeremony() {
        const P = this._pod; if (!P) return;
        this._pod = null;
        window.removeEventListener('pointerdown', this._podSkip); window.removeEventListener('keydown', this._podSkip);
        P.card.className = '';
        if (P.trophy.parent) P.trophy.parent.remove(P.trophy);
        app.py = 0;
        P.done();
        if (P.g.parent) P.g.parent.remove(P.g);
      },

      _ranking() {
        const all = this.racers.map((r) => ({ prog: r.done ? GP_LAPS * this.L + 1000 - this.finishOrder.indexOf(r) : r.s, p: false }));
        all.push({ prog: this.finished ? GP_LAPS * this.L + 1000 - this.finishOrder.indexOf('player') : this.pProg, p: true });
        all.sort((a, b) => b.prog - a.prog);
        const np = all.findIndex((x) => x.p) + 1;
        if (this.pos && np < this.pos && !this.finished) MountSkills.gain(20);  // overtaking fills the gauge
        this.pos = np;
      },

      _hudHtml() {
        const en = app.lang === 'en';
        const lap = Math.max(1, Math.min(GP_LAPS, Math.floor(Math.max(0, this.pProg) / Math.max(1, this.L)) + 1));
        const pos = this.pos || 3, n = this.racers.length + 1;
        const ord = en ? (['', '1st', '2nd', '3rd'][pos] || `${pos}th`) : `${pos}위`;
        const wrong = this.wrongT > 1.2 ? `<span class="bh-val" style="color:#fecaca">${en ? '⚠ WRONG WAY' : '⚠ 역주행!'}</span>` : '';
        // Gap to the car ahead (or behind, when leading), in metres along the track.
        let gapTxt = '';
        if (this.racers.length && !this.finished) {
          const progs = this.racers.map((r) => r.s).sort((a, b) => a - b);
          const ahead = progs.filter((s) => s > this.pProg), behind = progs.filter((s) => s <= this.pProg);
          if (ahead.length) gapTxt = `<span class="bh-note">${en ? 'ahead' : '앞차'} ${Math.round(ahead[0] - this.pProg)}m</span>`;
          else if (behind.length) gapTxt = `<span class="bh-note" style="color:#fca5a5">${en ? 'behind' : '뒤차'} ${Math.round(this.pProg - behind[behind.length - 1])}m</span>`;
        }
        if (this.ace && !this.finished && !this.ace.done) {
          const g = Math.round(this.ace.s - this.pProg);
          gapTxt += `<span class="bh-note" style="color:${g > 0 ? '#fde047' : '#86efac'}">⚡ ${en ? 'ACE' : '에이스'} ${g > 0 ? (en ? `+${g}m ahead` : `앞 ${g}m`) : (en ? `${-g}m behind` : `뒤 ${-g}m`)}</span>`;
        }
        return `<span class="bh-title">🏁 LAP ${lap}/${GP_LAPS}</span><span class="bh-val" style="color:${pos === 1 ? '#fde047' : '#fff'}">${ord} / ${n}</span>${gapTxt}${wrong}`;
      },

      result(success) {
        const en = app.lang === 'en';
        this._ranking();
        const place = this.finished ? this.place : this.pos || 6;
        const stars = place === 1 ? 3 : (place === 2 ? 2 : (place === 3 ? 1 : 0));
        const ord = en ? (['', '1st', '2nd', '3rd'][place] || `${place}th`) : `${place}위`;
        return {
          stars,
          stamp: place === 1 ? (en ? 'CHAMPION!' : '우승!') : (stars ? (en ? 'PODIUM!' : '시상대!') : (en ? 'NICE RACE' : '좋은 경기!')),
          value: `🏁 ${ord}${this.finished ? '' : (en ? ' (time up)' : ' (시간 종료)')}`,
          note: place === 1 ? (en ? '🏆 Grand Prix champion! Spend the stars in the garage.' : '🏆 그랑프리 챔피언! 별로 정비소에서 파츠를 사세요.') : (en ? 'The podium earns stars for the garage.' : '시상대에 오르면 정비소에서 쓸 별을 받아요.'),
          rules: en ? ['Finish 3rd or better', 'Finish 2nd or better', 'Win the race'] : ['3위 안에 들기', '2위 안에 들기', '1위로 우승'],
          reward: null
        };
      },

      cleanup() {
        { const t = document.getElementById('gpTurn'); if (t) { t.className = ''; t.dataset.k = ''; } }
        this.active = false;
        this.racers.forEach((r) => { if (r.mesh.parent) r.mesh.parent.remove(r.mesh); });
        this.racers = []; this.ace = null;
        this.piles.forEach((pl) => { if (pl.mesh.parent) pl.mesh.parent.remove(pl.mesh); }); this.piles = [];
        MonsterKit.hazards.forEach((h) => { if (h.mesh.parent) h.mesh.parent.remove(h.mesh); if (h.ring && h.ring.parent) h.ring.parent.remove(h.ring); });
        MonsterKit.hazards = []; MonsterKit.spinT = 0; MonsterKit.spinYaw = 0; MonsterKit.oilT = 0;
        if (this._pod) { const P = this._pod; this._pod = null; window.removeEventListener('pointerdown', this._podSkip); window.removeEventListener('keydown', this._podSkip); P.card.className = ''; [P.g, P.trophy].forEach((o) => { if (o.parent) o.parent.remove(o); }); }
        if (this.decor && this.decor.parent) this.decor.parent.remove(this.decor);
        this.decor = null; this.pLat = null;
      }
    };
