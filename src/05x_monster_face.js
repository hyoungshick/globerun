    // ---------------------------------------------------------------------------------------
    // MonsterFace: expressions for the sculpted monsters.
    // Their eyes are painted into the model, so the face is acted with parts laid over the
    // paint: lids that come down (a blink, a squint, a smug half-close, shut tight when hurt),
    // brows that only appear when the mood calls for them, a glow in the eyes, dizzy spirals,
    // and a small cartoon symbol over the head (anger mark, sweat drop, '!', stars, a note).
    // Eye positions were measured on each model from the front, in chassis space; the depth
    // is found by a ray onto the model so the parts sit on the face.
    const MonsterFace = {
      // theme: eye centre x (mirrored), y and radius, chassis units; 'draw' = cartoon eyes drawn on
      // a model that has none. A fifth entry { yaw, z, glow } is for eyes on the side of the head
      // (the rhino truck's red slits): they face outward by yaw, sit at depth z, and always glow a little.
      EYES: {
        joseon_hwacha: [0.38, 1.6, 0.11], busan_shark: [0.58, 1.33, 0.09], tokyo_mecha: [0.36, 0.77, 0.11],
        shanghai_dragon: [0.44, 1.32, 0.15], paris_clockwork: [0.84, 2.29, 0.36], london_siege: [0.85, 1.88, 0.2],
        nyc_bull: [0.69, 1.21, 0.19], rome_scythe: [0.52, 2.41, 0.17], sf_crawler: [0.45, 1.81, 0.2],
        sg_merlion: [0.27, 1.55, 0.11], dubai_falcon: [0.49, 1.03, 0.16], cairo_scarab: [0.42, 2.14, 0.12, 'pale'],
        cape_rhino: [0.8, 1.44, 0.19, 'pale', { yaw: 0.95, z: 2.03, glow: 0.45 }], rio_dragon: [0.34, 1.53, 0.09], sydney_roo: [0.51, 1.63, 0.14],
        tongyeong_turtle: [0.26, 2.95, 0.1]
      },
      tex: {},
      _canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); return t; },
      _textures() {
        if (this.tex.glow) return this.tex;
        const T = this.tex;
        T.glow = this._canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
        T.spiral = this._canvas(64, 64, (g) => {
          g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
          g.strokeStyle = '#111'; g.lineWidth = 4.5; g.beginPath();
          for (let a = 0; a < Math.PI * 6; a += 0.1) { const r = 2 + a * 1.45; const x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r; a ? g.lineTo(x, y) : g.moveTo(x, y); }
          g.stroke();
        });
        const sym = (draw) => this._canvas(128, 128, (g) => { g.lineJoin = 'round'; g.lineCap = 'round'; draw(g); });
        T.anger = sym((g) => {   // cartoon anger mark: four curved veins
          g.strokeStyle = '#7f1d1d'; g.lineWidth = 22;
          const arc = (x, y, a) => { g.beginPath(); g.arc(x, y, 26, a, a + Math.PI * 0.62); g.stroke(); };
          const draw = () => { arc(38, 38, Math.PI * 0.03); arc(90, 38, Math.PI * 0.53); arc(90, 90, Math.PI * 1.03); arc(38, 90, Math.PI * 1.53); };
          draw(); g.strokeStyle = '#ef4444'; g.lineWidth = 13; draw();
        });
        T.sweat = sym((g) => {
          g.beginPath(); g.moveTo(64, 8); g.bezierCurveTo(30, 58, 22, 80, 40, 104); g.bezierCurveTo(56, 124, 86, 120, 96, 98); g.bezierCurveTo(106, 76, 92, 54, 64, 8); g.closePath();
          g.fillStyle = '#7dd3fc'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#0c4a6e'; g.stroke();
          g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(52, 84, 8, 14, -0.4, 0, Math.PI * 2); g.fill();
        });
        T.bang = sym((g) => {
          g.fillStyle = '#facc15'; g.strokeStyle = '#7c2d12'; g.lineWidth = 9;
          g.beginPath(); g.moveTo(48, 8); g.lineTo(80, 8); g.lineTo(72, 82); g.lineTo(56, 82); g.closePath(); g.fill(); g.stroke();
          g.beginPath(); g.arc(64, 106, 13, 0, Math.PI * 2); g.fill(); g.stroke();
        });
        T.star = sym((g) => {
          g.fillStyle = '#fde047'; g.strokeStyle = '#a16207'; g.lineWidth = 7; g.beginPath();
          for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 24 : 56; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
          g.closePath(); g.fill(); g.stroke();
        });
        T.note = sym((g) => {
          g.fillStyle = '#f0abfc'; g.strokeStyle = '#701a75'; g.lineWidth = 7;
          g.beginPath(); g.ellipse(42, 96, 22, 16, -0.4, 0, Math.PI * 2); g.fill(); g.stroke();
          g.fillRect(58, 18, 11, 78); g.strokeRect(58, 18, 11, 78);
          g.beginPath(); g.moveTo(69, 18); g.quadraticCurveTo(110, 30, 100, 66); g.quadraticCurveTo(96, 44, 69, 42); g.closePath(); g.fill(); g.stroke();
        });
        return T;
      },
      _sprite(tex, additive) {
        const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
        const s = new THREE.Sprite(m); s.visible = false; return s;
      },

      attach(b) {
        const ud = b.mesh && b.mesh.userData, ch = ud && ud.chassis;
        const theme = b.spec && b.spec.cityTheme, E = this.EYES[theme];
        if (!ch || !E || !ud.sculpted || !ch.userData.sculptMeshes || b.life.face) return;
        this._textures();
        const [ex, ey, er, opt, side] = E; const draw = opt;
        // Depth of the face at each eye: a ray from in front of the model.
        b.mesh.updateMatrixWorld(true);
        const box = new THREE.Box3(); ch.userData.sculptMeshes.forEach((m) => box.expandByObject(m));
        const inv = new THREE.Matrix4(); if (inv.invert) inv.copy(ch.matrixWorld).invert(); else inv.getInverse(ch.matrixWorld);
        const boxL = box.clone().applyMatrix4(inv);
        const rc = new THREE.Raycaster();
        const face = new THREE.Group(); face.name = 'monsterFace';
        const lidMat = new THREE.MeshBasicMaterial({ color: 0x15100e, side: THREE.DoubleSide, fog: false });
        const browMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0b, fog: false });
        let lum = 0.5;
        const eyes = [-1, 1].map((sd) => {
          const g = new THREE.Group();
          if (side) {
            // Eye on the side of the head: find the surface along its outward normal and face that way.
            const n = new THREE.Vector3(sd * Math.sin(side.yaw), 0, Math.cos(side.yaw));
            const c = new THREE.Vector3(sd * ex, ey, side.z);
            rc.set(c.clone().addScaledVector(n, 3).applyMatrix4(ch.matrixWorld), n.clone().negate().transformDirection(ch.matrixWorld));
            const hit = rc.intersectObjects(ch.userData.sculptMeshes, false)[0];
            const sp = hit ? hit.point.clone().applyMatrix4(inv) : c;
            g.position.copy(sp).addScaledVector(n, er * 0.3); g.rotation.y = sd * side.yaw;
            lum = 0.1;
          } else {
            const o = new THREE.Vector3(sd * ex, ey, boxL.max.z + 3).applyMatrix4(ch.matrixWorld);
            const d = new THREE.Vector3(0, 0, -1).transformDirection(ch.matrixWorld);
            rc.set(o, d);
            const hit = rc.intersectObjects(ch.userData.sculptMeshes, false)[0];
            const z = hit ? hit.point.clone().applyMatrix4(inv).z : boxL.max.z;
            if (hit && sd === -1) lum = this._lum(hit, er);
            g.position.set(sd * ex, ey, z + er * 0.35);
          }
          // lid: the part of the eye disc above a (tilting) line; rebuilt as it moves
          const N = 26, pos = new Float32Array((N + 3) * 3 * 3);
          const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); lg.setDrawRange(0, 0);
          const lid = new THREE.Mesh(lg, lidMat); lid.frustumCulled = false; lid.renderOrder = 4;
          const brow = new THREE.Mesh(new THREE.BoxGeometry(er * 2.5, er * 0.5, er * 0.3), browMat);
          brow.visible = false; brow.renderOrder = 4;
          const glow = this._sprite(this.tex.glow, true); glow.scale.setScalar(er * 3.2);
          const spiral = this._sprite(this.tex.spiral, false); spiral.scale.setScalar(er * 2.3);
          g.add(lid, brow, glow, spiral);
          let pupil = null;
          if (draw === 'draw') {
            const white = new THREE.Mesh(new THREE.CircleGeometry(er, 24), new THREE.MeshBasicMaterial({ color: 0xfff7d6, fog: false, toneMapped: false }));
            pupil = new THREE.Mesh(new THREE.CircleGeometry(er * 0.45, 18), new THREE.MeshBasicMaterial({ color: 0x0b0b0b, fog: false }));
            white.position.z = -0.01; pupil.position.z = 0.0; lid.position.z = 0.01; white.renderOrder = 3; pupil.renderOrder = 3;
            g.add(white, pupil);
          }
          face.add(g);
          return { sd, g, lid, pos, lg, brow, glow, spiral, pupil, cov: 0, ang: 0, bRot: 0, bY: 0, bOn: 0 };
        });
        // Dark faces (the scarab, the rhino truck) get pale brows with a dark edge so they still read.
        if (lum < 0.3 || draw === 'pale' || draw === 'draw') { browMat.color.setHex(0xe8edf5); eyes.forEach((e) => { const edge = new THREE.Mesh(e.brow.geometry, new THREE.MeshBasicMaterial({ color: 0x0b0b0b, fog: false })); edge.scale.set(1.12, 1.5, 0.8); edge.position.z = -0.02; e.brow.add(edge); }); }
        const emote = this._sprite(this.tex.anger, false);
        const top = new THREE.Vector3(0, boxL.max.y + 0.7, (boxL.max.z + boxL.min.z) * 0.5 + (boxL.max.z - boxL.min.z) * 0.15);
        const stars = [0, 1, 2].map(() => { const s = this._sprite(this.tex.star, false); face.add(s); return s; });
        face.add(emote);
        ch.add(face);
        b.life.face = { face, eyes, er, emote, stars, top, baseGlow: (side && side.glow) || 0, mood: '', moodT: 0, emoteT: 0, emoteKind: '', blinkT: 1 + Math.random() * 3, blink: 0, glowCol: new THREE.Color() };
      },

      // Brightness of the painted face around a ray hit (0 dark .. 1 light).
      _lum(hit, er) {
        try {
          const m = hit.object.material, img = m && m.map && m.map.image, uv = hit.uv;
          if (!img || !uv) return 0.5;
          const c = this._lc || (this._lc = document.createElement('canvas')); c.width = 16; c.height = 16;
          const g = c.getContext('2d');
          const W = img.width, H = img.height, u = uv.x * W, v = (m.map.flipY === false ? uv.y : 1 - uv.y) * H;
          g.drawImage(img, Math.max(0, u - 24), Math.max(0, v - 40), 48, 32, 0, 0, 16, 16);   // just above the eye
          const d = g.getImageData(0, 0, 16, 16).data; let L = 0;
          for (let i = 0; i < d.length; i += 4) L += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          return L / 256;
        } catch (e) { return 0.5; }
      },

      // Lid: the eye circle (radius R) cut by a line at height h (from -R to R) tilted by a.
      _lid(e, R, cov, a) {
        const N = 26, p = e.pos;
        if (cov < 0.02) { e.lg.setDrawRange(0, 0); return; }
        const h = R * (1 - 2 * Math.min(1, cov)) - (cov >= 1 ? R * 0.3 : 0);
        const nx = Math.sin(a) * e.sd, ny = Math.cos(a);   // normal of the cut line (inner end tilts by a)
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2;
          const x0 = Math.cos(t0) * R * 1.12, y0 = Math.sin(t0) * R * 1.12, x1 = Math.cos(t1) * R * 1.12, y1 = Math.sin(t1) * R * 1.12;
          const d0 = x0 * nx + y0 * ny - h, d1 = x1 * nx + y1 * ny - h;
          if (d0 >= 0) pts.push([x0, y0]);
          if ((d0 >= 0) !== (d1 >= 0)) { const t = d0 / (d0 - d1); pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); }
          if (i === N - 1) break;
        }
        if (pts.length < 3) { e.lg.setDrawRange(0, 0); return; }
        let cx = 0, cy = 0; pts.forEach((q) => { cx += q[0]; cy += q[1]; }); cx /= pts.length; cy /= pts.length;
        let k = 0;
        for (let i = 0; i < pts.length && k < (N + 3) * 9 - 9; i++) {
          const q0 = pts[i], q1 = pts[(i + 1) % pts.length];
          p[k++] = cx; p[k++] = cy; p[k++] = 0; p[k++] = q0[0]; p[k++] = q0[1]; p[k++] = 0; p[k++] = q1[0]; p[k++] = q1[1]; p[k++] = 0;
        }
        e.lg.attributes.position.needsUpdate = true; e.lg.setDrawRange(0, k / 3);
        e.lg.computeBoundingSphere();
      },

      update(b, dt, now) {
        const L = b.life, F = L && L.face;
        if (!F) return;
        // ---- mood, strongest first
        const hpF = b.maxHp ? b.hp / b.maxHp : 1;
        let mood = 'normal';
        if ((b.stunTimer || 0) > 0 || L.stallT > 0) mood = 'dizzy';
        else if (L.hurtT > 0) mood = 'hurt';
        else if (L.tele > 0 || L.swipeT > 0 || !!L.charge) mood = 'charge';
        else if (L.tauntT > 0) mood = 'smug';
        else if (hpF < 0.3) mood = 'scared';
        else if (L.anger > 0.6) mood = 'angry';
        if (L.hurtT > 0) L.hurtT -= dt;
        if (L.tauntT > 0) L.tauntT -= dt;
        if (mood !== F.mood) {
          F.mood = mood; F.moodT = 0;
          const em = { dizzy: '', hurt: 'sweat', charge: 'bang', smug: 'note', scared: 'sweat', angry: 'anger', normal: '' }[mood];
          if (em) { F.emoteKind = em; F.emote.material.map = this.tex[em]; F.emote.material.needsUpdate = true; F.emoteT = 1.3; }
        }
        F.moodT += dt;
        // ---- targets: lid cover and tilt (+ = angry, inner end down), brow angle, height, glow
        // a: lid tilt; brow r: + = inner end down
        let cov = 0, ang = 0, bOn = 0, bRot = 0, bY = 0, glow = 0, gHex = 0xffffff;
        if (mood === 'angry') { cov = 0.32; ang = 0.42; bOn = 1; bRot = 0.5; bY = -0.1; glow = 0.55; gHex = 0xff3b2f; }
        else if (mood === 'charge') { cov = 0.42; ang = 0.55; bOn = 1; bRot = 0.7; bY = -0.2; glow = 0.9 + 0.3 * Math.sin(now * 22); gHex = 0xff2414; }
        else if (mood === 'hurt') { cov = 1.05; ang = -0.25; bOn = 1; bRot = -0.55; bY = 0.25; }
        else if (mood === 'smug') { cov = 0.5; ang = -0.08; bOn = 1; bRot = 0.15; bY = 0.05; glow = 0.3; gHex = 0xfde047; }
        else if (mood === 'scared') { cov = 0.18; ang = -0.45; bOn = 1; bRot = -0.5; bY = 0.3; }
        // eyes that always smoulder (the rhino truck): a red glow unless they are shut or another mood lights them
        if (F.baseGlow && glow < F.baseGlow && mood !== 'hurt' && mood !== 'dizzy') { glow = F.baseGlow * (0.85 + 0.15 * Math.sin(now * 3)); gHex = 0xff2a1a; }
        // blink (not while hurt or dizzy)
        F.blinkT -= dt;
        if (F.blinkT <= 0) { F.blink = 0.13; F.blinkT = (mood === 'scared' ? 0.9 : 2.4) + Math.random() * 2.8; }
        if (F.blink > 0) { F.blink -= dt; if (mood !== 'hurt' && mood !== 'dizzy') cov = 1.05; }
        const k = Math.min(1, dt * 14), R = F.er;
        F.eyes.forEach((e, i) => {
          e.cov += (cov - e.cov) * (cov > e.cov ? Math.min(1, dt * 28) : k);
          e.ang += (ang - e.ang) * k;
          e.bOn += (bOn - e.bOn) * Math.min(1, dt * 10);
          // the smug look raises one brow
          const rot = mood === 'smug' && i === 1 ? -0.35 : bRot, yOff = mood === 'smug' && i === 1 ? 0.35 : bY;
          e.bRot += (rot - e.bRot) * k; e.bY += (yOff - e.bY) * k;
          this._lid(e, R, mood === 'dizzy' ? 0 : e.cov, e.ang);
          e.brow.visible = e.bOn > 0.05;
          if (e.brow.visible) {
            e.brow.scale.set(Math.max(0.01, e.bOn), 1, 1);
            e.brow.position.set(-e.sd * R * 0.1, R * (1.45 + e.bY), 0.02);
            e.brow.rotation.z = e.sd * e.bRot;
          }
          e.glow.visible = glow > 0.02;
          if (e.glow.visible) { e.glow.material.color.setHex(gHex).multiplyScalar(Math.max(0, glow)); }
          if (e.pupil) {
            // drawn eyes follow the player a little
            const dx = app.px - b.x, dz = app.pz - b.z, lat = Math.max(-1, Math.min(1, (dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) / 25));
            e.pupil.position.x += (-lat * R * 0.35 - e.pupil.position.x) * k;
            e.pupil.visible = mood !== 'dizzy';
          }
          e.spiral.visible = mood === 'dizzy';
          if (e.spiral.visible) e.spiral.material.rotation = now * 9 * e.sd;
        });
        // ---- symbol over the head: pops in, bobs, fades
        F.emoteT -= dt;
        const showEm = F.emoteT > 0 && mood !== 'normal' && mood !== 'dizzy';
        F.emote.visible = showEm;
        if (showEm) {
          const age = 1.3 - F.emoteT, pop = Math.min(1, age / 0.12), s = R * 6 * (pop < 1 ? 0.4 + 0.9 * pop : 1 + 0.08 * Math.sin(now * 14));
          F.emote.scale.setScalar(s);
          F.emote.material.opacity = Math.min(1, F.emoteT / 0.3);
          const drip = F.emoteKind === 'sweat' ? Math.min(1, age / 1.3) * R * 3 : 0;
          F.emote.position.set(F.top.x + R * 4, F.top.y + Math.sin(now * 5) * R * 0.5 - drip, F.top.z);
          // anger and sweat repeat while the mood lasts
          if (F.emoteT < 0.05 && (mood === 'angry' || mood === 'scared' || mood === 'charge')) F.emoteT = 1.3;
        }
        F.stars.forEach((st, j) => {
          st.visible = mood === 'dizzy';
          if (!st.visible) return;
          const a = now * 4 + j * Math.PI * 2 / 3;
          st.position.set(F.top.x + Math.cos(a) * R * 7, F.top.y - R * 2 + Math.sin(a * 2) * R * 0.6, F.top.z + Math.sin(a) * R * 7);
          st.scale.setScalar(R * 3.4);
          st.material.rotation = now * 3;
        });
      }
    };
