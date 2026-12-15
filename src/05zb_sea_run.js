    // =====================================================================================
    // BAY RUN (Busan): Haeundae bay has no road across it, so a run from one side of the bay to
    // the other goes all the way round by road. A row of buoys marks the short way across, which
    // only the hippo can swim. Early in the chase the shark makes for one side of the bay and then
    // runs round to the other, with a flag where it is heading: the other rides follow it round,
    // the hippo cuts straight across and meets it on the way. The road round is about 1.3 km, so
    // after 35 s the shark gives up on the far side and roams as usual (a full directed run made
    // it too hard to catch for the rides that must follow it). If it is badly hurt with time to
    // spare, it tries once more.
    //   (The shark stays on the roads: an earlier version had it swim across, which only the
    //   hippo could follow, and the other rides lost most of their wins in Busan.)
    // =====================================================================================
    const SeaRun = {
      CITY: 'busan-haeundae',
      S: null, lastArrived: null, loops: 0, cd: 0, lane: [], laneAt: null, flag: null, sides: null, _g: null,

      enabled() {
        const c = app.activeCity;
        return !!(c && c.id === this.CITY && world.bay && !c.isTutorial && !(typeof TrainingRun !== 'undefined' && TrainingRun.active));
      },
      active() { return !!this.S; },
      dmgMult() { return 1; },

      // New chase: buoys across the bay, the first loop soon after the start (the shark starts
      // down the road towards the bay), the second once it is hurt.
      reset() {
        this._clearFlag();
        this.S = null; this.loops = 0; this.cd = 5; this.sides = null;
        if (this.laneAt !== world.bay || !this.lane.length || !this.lane[0].parent) { this._clearLane(); if (this.enabled()) this._buildLane(); }
      },

      // The two bay-side road points: a main-network node near each end of the bay.
      _sides() {
        if (this.sides) return this.sides;
        const B = world.bay, out = [];
        if (!B) return (this.sides = []);
        if (!BossNav.comp) BossNav.build();
        [-1, 1].forEach((sx) => {
          const tx = B.cx + sx * B.rx * 1.02, tz = B.cz - B.sgn * B.rz * 0.32;
          let best = -1, bd = Infinity;
          world.nodes.forEach((n, i) => {
            if (BossNav.comp[i] !== BossNav.mainId || inBay(n.x, n.z)) return;
            const d = Math.hypot(n.x - tx, n.z - tz);
            if (d < bd) { bd = d; best = i; }
          });
          if (best >= 0 && bd < 220) out.push({ sx, node: best });
        });
        this.sides = out.length === 2 ? out : [];
        return this.sides;
      },
      _bayPt(s, th) {
        const B = world.bay;
        return { x: B.cx + s * B.rx * Math.cos(th), z: B.cz - B.sgn * s * B.rz * Math.sin(th) };
      },
      // The lane: from one rim to the other in a gentle arc through the deep middle.
      lanePts() {
        const pts = [], N = 12;
        for (let k = 0; k <= N; k++) {
          const th = Math.PI * (0.94 - 0.88 * k / N), s = (k === 0 || k === N) ? 1.0 : 0.6;
          pts.push(this._bayPt(s, th));
        }
        return pts;
      },

      // Called from the monster AI every frame. It never moves the monster itself: it sets where
      // the monster's road navigation is heading.
      update(b, dt) {
        if (!this.enabled() || b.practice || app.phase !== 'chase' || app.mode !== 'driving') return false;
        const sides = this._sides();
        if (sides.length !== 2) return false;
        const at = (s) => Math.hypot(world.nodes[s.node].x - b.x, world.nodes[s.node].z - b.z);
        if (this.S) {
          this.S.t += dt;
          const T = this.S.to;
          if (at(T) < 55 || this.S.t > 35) { this.lastArrived = at(T) < 55; this._end(); return false; }
          if (BossNav.goal !== T.node) { BossNav.goal = T.node; BossNav.dist = BossNav._field(T.node, true); }
          BossNav.goalT = 60;
          return false;
        }
        this.cd -= dt;
        if (this.loops >= 2 || this.cd > 0 || app.timeLeft < 20) return false;
        if (this.loops === 1 && b.hp / Math.max(1, b.maxHp) > 0.55) return false;
        const near = sides.slice().sort((p, q) => at(p) - at(q))[0];
        if (at(near) > 140) {
          // make for the nearer side first
          if (BossNav.goal !== near.node) { BossNav.goal = near.node; BossNav.dist = BossNav._field(near.node, true); }
          BossNav.goalT = 40;
          return false;
        }
        this._begin(near, sides.find((s) => s !== near));
        return false;
      },

      _begin(from, to) {
        this.S = { from, to, t: 0 };
        BossNav.goal = to.node; BossNav.dist = BossNav._field(to.node, true); BossNav.goalT = 60;
        const n = world.nodes[to.node];
        this._flagAt(n.x, n.z);
        const en = app.lang === 'en', hippo = app.mountId === 'hippo';
        if (typeof FirstRun !== 'undefined') FirstRun.callout(en ? '🦈 ROUND THE BAY!' : '🦈 상어가 만을 돌아가요!',
          hippo ? (en ? 'Swim the buoy line across and cut it off at the 🏁' : '부표 길로 만을 가로질러 🏁에서 앞질러요')
            : (en ? 'Chase it round. A hippo could swim straight across' : '따라서 돌아가요. 하마라면 곧장 헤엄쳐 건널 수 있어요'), '#38bdf8');
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.3, rate: 1.15 });
      },
      _end() { this.S = null; this.loops++; this.cd = 14; this._clearFlag(); BossNav.goalT = 0; },

      // ---- the buoy lane and the flag ----
      _mats() {
        if (this._g) return this._g;
        this._g = {
          buoy: new THREE.CylinderGeometry(0.55, 0.75, 1.6, 10), top: new THREE.SphereGeometry(0.45, 10, 8),
          mO: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, emissive: 0x7c2d12, emissiveIntensity: 0.35 }),
          mW: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
          pole: new THREE.CylinderGeometry(0.14, 0.14, 7, 6), flag: new THREE.PlaneGeometry(2.8, 1.8),
          mF: new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
          ring: new THREE.RingGeometry(6, 7.6, 40).rotateX(-Math.PI / 2),
          mR: new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.6, depthWrite: false })
        };
        return this._g;
      },
      _buildLane() {
        const G = this._mats(), path = this.lanePts();
        let acc = 0;
        for (let i = 0; i < path.length - 1; i++) {
          const A = path[i], Bp = path[i + 1], L = Math.hypot(Bp.x - A.x, Bp.z - A.z);
          for (let d = (24 - acc) % 24; d < L; d += 24) {
            const t = d / L, g = new THREE.Group();
            const c = new THREE.Mesh(G.buoy, (this.lane.length % 2) ? G.mW : G.mO); c.position.y = 0.2; g.add(c);
            const s = new THREE.Mesh(G.top, G.mO); s.position.y = 1.2; g.add(s);
            g.position.set(A.x + (Bp.x - A.x) * t, 0, A.z + (Bp.z - A.z) * t);
            g.userData.ph = Math.random() * 6;
            cityWorldGroup.add(g); this.lane.push(g);
          }
          acc = (acc + L) % 24;
        }
        this.laneAt = world.bay;
      },
      _flagAt(x, z) {
        this._clearFlag();
        const G = this._mats(), f = new THREE.Group();
        const p = new THREE.Mesh(G.pole, G.mW); p.position.y = 3.5; f.add(p);
        const fl = new THREE.Mesh(G.flag, G.mF); fl.position.set(1.45, 6, 0); f.add(fl);
        const r = new THREE.Mesh(G.ring, G.mR); r.position.y = 0.08; f.add(r);
        f.position.set(x, 0, z);
        cityWorldGroup.add(f); this.flag = f;
      },
      _clearFlag() { if (this.flag && this.flag.parent) this.flag.parent.remove(this.flag); this.flag = null; },
      _clearLane() { this.lane.forEach((m) => { if (m.parent) m.parent.remove(m); }); this.lane = []; this.laneAt = null; },
      // Buoys ride the swell; the flag waves.
      tick() {
        if (!this.lane.length || !this.enabled()) return;
        const t = performance.now() / 1000;
        this.lane.forEach((m) => {
          if (Math.abs(m.position.x - app.px) > 400 || Math.abs(m.position.z - app.pz) > 400) return;
          m.position.y = (typeof WaterSurface !== 'undefined' ? WaterSurface.heightAt(m.position.x, m.position.z) : 0) - 0.15 + Math.sin(t * 2 + m.userData.ph) * 0.12;
          m.rotation.z = Math.sin(t * 1.7 + m.userData.ph) * 0.12;
        });
        if (this.flag) this.flag.children[1].rotation.y = Math.sin(t * 3) * 0.35;
      },

      // On the minimap: the lane as a dashed line, and the flag while the shark runs round.
      drawMini(ctx, scale) {
        if (!this.lane.length || !this.enabled()) return;
        const pts = this.lanePts();
        ctx.strokeStyle = this.S ? 'rgba(253,224,71,0.95)' : 'rgba(253,224,71,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
        ctx.beginPath();
        pts.forEach((q, i) => { const x = (q.x - app.px) * scale, z = (q.z - app.pz) * scale; if (i) ctx.lineTo(x, z); else ctx.moveTo(x, z); });
        ctx.stroke(); ctx.setLineDash([]);
        if (this.flag) {
          const lx = (this.flag.position.x - app.px) * scale, lz = (this.flag.position.z - app.pz) * scale;
          ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#0b1235'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(lx, lz, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    };
