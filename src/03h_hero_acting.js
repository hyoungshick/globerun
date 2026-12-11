    // =========================================================================
    // 3H. HERO ACTING
    //     The sculpted hero is one static mesh, so it gets a small procedural rig instead of
    //     bones: every vertex belongs to one body part (head, arms, legs, tail, ears) with a soft
    //     weight, and the vertex shader moves it with that part's matrix. Ears ride on the head.
    //     Expressions are thin patches cut from the face surface: closed eyes for blinking,
    //     happy ^ ^ eyes, hurt > < eyes and an open mouth.
    //     All shapes are in the model's normalized space (height 1.5, facing +Z, feet at y 0).
    // =========================================================================
    const HeroActing = (() => {
      const HEAD = 0, ARM_L = 1, ARM_R = 2, LEG_L = 3, LEG_R = 4, TAIL = 5, EAR_L = 6, EAR_R = 7, PARTS = 8;
      const PIVOT = [[0, 0.74, 0.0], [-0.24, 0.62, 0.02], [0.24, 0.62, 0.02], [-0.17, 0.33, 0.05], [0.17, 0.33, 0.05], [0, 0.32, -0.26], [-0.27, 1.24, -0.1], [0.27, 1.24, -0.1]];
      const EYES = [{ x: -0.158, y: 0.922, w: 0.2, h: 0.2 }, { x: 0.161, y: 0.922, w: 0.2, h: 0.2 }];
      const MOUTH = { x: 0, y: 0.805, w: 0.13, h: 0.085 };

      function ss(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
      // Returns [part1, weight1, part2, weight2]; part1 is applied first (an ear), then part2.
      function classify(x, y, z) {
        const ax = Math.abs(x), left = x < 0;
        if (y > 1.15 && ax > 0.17) {
          const w = ss(1.17, 1.30, y) * ss(0.17, 0.26, ax);
          if (w > 0) return [left ? EAR_L : EAR_R, w, HEAD, 1];
        }
        if (y > 0.70) return [HEAD, ss(0.70, 0.80, y), HEAD, 0];
        if (z < -0.22) return [TAIL, ss(-0.22, -0.34, z), HEAD, 0];
        if (ax > 0.12 && y > 0.36 && y < 0.68 && z > 0.02) {
          return [left ? ARM_L : ARM_R, ss(0.06, 0.16, z) * ss(0.13, 0.19, ax) * ss(0.36, 0.42, y) * ss(0.68, 0.62, y), HEAD, 0];
        }
        if (y < 0.40 && z > -0.04 && ax > 0.02) return [left ? LEG_L : LEG_R, ss(0.40, 0.29, y) * ss(-0.04, 0.10, z), HEAD, 0];
        return [HEAD, 0, HEAD, 0];
      }

      function injectRig(mat, uRig) {
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uRig = uRig;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 rigA;\nuniform mat4 uRig[' + PARTS + '];')
            .replace('#include <beginnormal_vertex>', [
              'vec3 objectNormal = vec3( normal );',
              '{ mat4 ra = uRig[int(rigA.x + 0.5)]; mat4 rb = uRig[int(rigA.z + 0.5)];',
              '  objectNormal = normalize(mix(objectNormal, mat3(ra) * objectNormal, rigA.y));',
              '  objectNormal = normalize(mix(objectNormal, mat3(rb) * objectNormal, rigA.w)); }',
              '#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif'].join('\n'))
            .replace('#include <begin_vertex>', [
              'vec3 transformed = vec3( position );',
              '{ mat4 ra = uRig[int(rigA.x + 0.5)]; mat4 rb = uRig[int(rigA.z + 0.5)];',
              '  transformed = mix(transformed, (ra * vec4(transformed, 1.0)).xyz, rigA.y);',
              '  transformed = mix(transformed, (rb * vec4(transformed, 1.0)).xyz, rigA.w); }'].join('\n'));
        };
        mat.customProgramCacheKey = () => 'heroRig';
        mat.needsUpdate = true;
      }

      // Expression textures, drawn once and shared by every rider.
      let skinHex = 'rgb(56,169,220)', texCache = null;
      function sampleSkin(mesh, rel) {
        try {
          const img = mesh.material.map && mesh.material.map.image;
          const pos = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
          if (!img || !uv) return;
          const v = new THREE.Vector3(), c = document.createElement('canvas');
          c.width = c.height = 1;
          const g = c.getContext('2d'), W = img.width, H = img.height, sum = [0, 0, 0];
          let n = 0;
          // Average the fur around the eye: outer side, above and inner side.
          [[-0.255, 0.93], [-0.16, 1.005], [-0.06, 0.97], [0.255, 0.93], [0.16, 1.005]].forEach((q) => {
            let best = -1, bestZ = -1e9;
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos, i).applyMatrix4(rel);
              if (Math.abs(v.x - q[0]) < 0.02 && Math.abs(v.y - q[1]) < 0.02 && v.z > bestZ) { bestZ = v.z; best = i; }
            }
            if (best < 0) return;
            g.clearRect(0, 0, 1, 1);
            g.drawImage(img, Math.floor(uv.getX(best) * W), Math.floor(uv.getY(best) * H), 3, 3, 0, 0, 1, 1);
            const d = g.getImageData(0, 0, 1, 1).data;
            sum[0] += d[0]; sum[1] += d[1]; sum[2] += d[2]; n++;
          });
          if (n) skinHex = 'rgb(' + Math.round(sum[0] / n) + ',' + Math.round(sum[1] / n) + ',' + Math.round(sum[2] / n) + ')';
        } catch (err) {}
      }
      function makeTex(draw, w, h) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        const t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
        return t;
      }
      function lid(g, w, h) {
        // Fur-coloured lid with a soft rim, kept clear of the canvas edge so clamped UVs stay empty.
        const R = w * 0.46;
        const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, R);
        grd.addColorStop(0, skinHex); grd.addColorStop(0.84, skinHex); grd.addColorStop(1, skinHex.replace('rgb(', 'rgba(').replace(')', ',0)'));
        g.save(); g.translate(w / 2, h / 2); g.scale(1, h / w); g.translate(-w / 2, -w / 2);
        g.fillStyle = grd; g.beginPath(); g.arc(w / 2, w / 2, R, 0, Math.PI * 2); g.fill(); g.restore();
        g.strokeStyle = '#13183a'; g.lineCap = 'round'; g.lineJoin = 'round';
      }
      function textures() {
        if (texCache) return texCache;
        const W = 128, H = 144;
        texCache = {
          blink: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 9; g.beginPath(); g.moveTo(w * 0.2, h * 0.5); g.quadraticCurveTo(w * 0.5, h * 0.66, w * 0.8, h * 0.5); g.stroke(); }, W, H),
          happy: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 12; g.beginPath(); g.moveTo(w * 0.2, h * 0.6); g.quadraticCurveTo(w * 0.5, h * 0.22, w * 0.8, h * 0.6); g.stroke(); }, W, H),
          hurtL: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 11; g.beginPath(); g.moveTo(w * 0.26, h * 0.3); g.lineTo(w * 0.72, h * 0.5); g.lineTo(w * 0.26, h * 0.7); g.stroke(); }, W, H),
          hurtR: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 11; g.beginPath(); g.moveTo(w * 0.74, h * 0.3); g.lineTo(w * 0.28, h * 0.5); g.lineTo(w * 0.74, h * 0.7); g.stroke(); }, W, H),
          mouthOpen: makeTex((g, w, h) => {
            g.fillStyle = '#3b0d1c'; g.beginPath(); g.moveTo(w * 0.24, h * 0.3); g.quadraticCurveTo(w * 0.5, h * 0.36, w * 0.76, h * 0.3);
            g.quadraticCurveTo(w * 0.72, h * 0.92, w * 0.5, h * 0.92); g.quadraticCurveTo(w * 0.28, h * 0.92, w * 0.24, h * 0.3); g.fill();
            g.fillStyle = '#f472b6'; g.beginPath(); g.ellipse(w * 0.5, h * 0.78, w * 0.15, h * 0.13, 0, 0, Math.PI * 2); g.fill();
          }, 128, 96),
          mouthHurt: makeTex((g, w, h) => {
            g.fillStyle = '#3b0d1c'; g.beginPath(); g.ellipse(w * 0.5, h * 0.55, w * 0.2, h * 0.24, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#ffffff'; g.fillRect(w * 0.36, h * 0.35, w * 0.28, h * 0.1);
          }, 128, 96)
        };
        return texCache;
      }

      // A patch of the face surface under a rectangle (in model space), lifted a little along the
      // normal, with planar UVs, so a drawing on it follows the curve of the face.
      function cutPatch(mesh, rel, relInv, nrmRel, box, lift) {
        const geo = mesh.geometry, pos = geo.attributes.position, nrm = geo.attributes.normal;
        const idx = geo.index ? geo.index.array : null;
        const triCount = idx ? idx.length / 3 : pos.count / 3;
        const P = [], N = [], UV = [], R = [];
        const a = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3();
        const vi = [0, 0, 0], hp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        for (let t = 0; t < triCount; t++) {
          for (let k = 0; k < 3; k++) { vi[k] = idx ? idx[t * 3 + k] : t * 3 + k; hp[k].fromBufferAttribute(pos, vi[k]).applyMatrix4(rel); }
          c.copy(hp[0]).add(hp[1]).add(hp[2]).multiplyScalar(1 / 3);
          if (Math.abs(c.x - box.x) > box.w * 0.62 || Math.abs(c.y - box.y) > box.h * 0.62 || c.z < 0.15) continue;
          if (nrm) { n.fromBufferAttribute(nrm, vi[0]).applyMatrix3(nrmRel).normalize(); if (n.z < 0.25) continue; }
          for (let k = 0; k < 3; k++) {
            n.set(0, 0, 1);
            if (nrm) n.fromBufferAttribute(nrm, vi[k]).applyMatrix3(nrmRel).normalize();
            a.copy(hp[k]).addScaledVector(n, lift);
            const r = classify(hp[k].x, hp[k].y, hp[k].z);
            UV.push((hp[k].x - box.x) / box.w + 0.5, (hp[k].y - box.y) / box.h + 0.5);
            R.push(r[0], r[1], r[2], r[3]);
            a.applyMatrix4(relInv);
            P.push(a.x, a.y, a.z);
            if (nrm) { n.fromBufferAttribute(nrm, vi[k]); N.push(n.x, n.y, n.z); }
          }
        }
        if (!P.length) return null;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        if (N.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); else g.computeVertexNormals();
        g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
        g.setAttribute('rigA', new THREE.Float32BufferAttribute(R, 4));
        return g;
      }
      function patchMesh(geo, uRig) {
        const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
        injectRig(m, uRig);
        const mesh = new THREE.Mesh(geo, m);
        mesh.visible = false; mesh.renderOrder = 2; mesh.frustumCulled = false;
        return mesh;
      }

      function attach(holder) {
        let body = null;
        holder.traverse((o) => { if (!body && o.isMesh) body = o; });
        if (!body) return null;
        holder.updateMatrixWorld(true);
        const rel = new THREE.Matrix4().copy(holder.matrixWorld).invert().multiply(body.matrixWorld);
        const relInv = new THREE.Matrix4().copy(rel).invert();
        const nrmRel = new THREE.Matrix3().getNormalMatrix(rel);
        const pos = body.geometry.attributes.position, v = new THREE.Vector3();
        const rig = new Float32Array(pos.count * 4);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(rel);
          const r = classify(v.x, v.y, v.z);
          rig[i * 4] = r[0]; rig[i * 4 + 1] = r[1]; rig[i * 4 + 2] = r[2]; rig[i * 4 + 3] = r[3];
        }
        body.geometry.setAttribute('rigA', new THREE.BufferAttribute(rig, 4));
        const uRig = { value: [] };
        for (let i = 0; i < PARTS; i++) uRig.value.push(new THREE.Matrix4());
        injectRig(body.material, uRig);
        if (!texCache) sampleSkin(body, rel);
        const tex = textures();
        const eyes = EYES.map((e) => { const g = cutPatch(body, rel, relInv, nrmRel, e, 0.004); const m = g && patchMesh(g, uRig); if (m) body.add(m); return m; });
        const mg = cutPatch(body, rel, relInv, nrmRel, MOUTH, 0.004);
        const mouth = mg && patchMesh(mg, uRig);
        if (mouth) body.add(mouth);
        return {
          uRig, rel, relInv, eyes, mouth, tex,
          ang: new Float32Array(PARTS * 3), // current x, y, z rotation of each part
          tgt: new Float32Array(PARTS * 3),
          last: 0, blinkAt: 2 + Math.random() * 2, blinkEnd: 0, face: ''
        };
      }

      const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), _e = new THREE.Euler();
      function setPart(st, i) {
        const p = PIVOT[i], a = st.ang;
        // Arms raise first and then swing out to the side; everything else turns, then nods.
        _e.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], (i === ARM_L || i === ARM_R) ? 'ZXY' : 'YXZ');
        _r.makeRotationFromEuler(_e);
        _m.makeTranslation(p[0], p[1], p[2]).multiply(_r).multiply(_t.makeTranslation(-p[0], -p[1], -p[2]));
        st.uRig.value[i].copy(st.relInv).multiply(_m).multiply(st.rel);
      }
      function showFace(st, mode) {
        if (st.face === mode) return;
        st.face = mode;
        const T = st.tex;
        const eyeMap = mode === 'blink' ? [T.blink, T.blink] : mode === 'happy' ? [T.happy, T.happy] : mode === 'hurt' ? [T.hurtL, T.hurtR] : null;
        st.eyes.forEach((m, k) => { if (!m) return; m.visible = !!eyeMap; if (eyeMap) { m.material.map = eyeMap[k]; m.material.needsUpdate = true; } });
        if (st.mouth) {
          const mm = mode === 'happy' ? T.mouthOpen : mode === 'hurt' ? T.mouthHurt : null;
          st.mouth.visible = !!mm;
          if (mm) { st.mouth.material.map = mm; st.mouth.material.needsUpdate = true; }
        }
      }

      // a: { steer, kmh, mount, pedal, air, dash, move }, set by the game loop each frame;
      // mood: 'normal' | 'happy' | 'hurt', dmg 0..1 from the hearts, wince 0..1.
      function tick(rider) {
        const ud = rider.userData, st = ud.acting;
        if (!st) return;
        const now = performance.now() * 0.001;
        const dt = Math.min(0.1, now - (st.last || now));
        if (st.last && dt < 0.004) return;
        st.last = now;
        const a = ud.act || {}, mood = ud.mood || 'normal', dmg = ud.dmg || 0, wince = ud.wince || 0;
        const steer = a.steer || 0, sp = Math.min(1, (a.kmh || 0) / 160), move = a.move != null ? a.move : 0;
        const happy = mood === 'happy', hurt = mood === 'hurt';
        const T = st.tgt;
        T.fill(0);
        // Head: looks into the turn, glances around when slow, shakes when hit, bobs when happy.
        T[HEAD * 3 + 1] = steer * 0.42 + (1 - sp) * Math.sin(now * 0.6) * 0.14;
        T[HEAD * 3] = sp * 0.12 - (happy ? 0.12 : 0) + (dmg > 0.6 ? 0.1 : 0);
        T[HEAD * 3 + 2] = -steer * 0.1 + (happy ? Math.sin(now * 9) * 0.2 : 0) + (dmg > 0.6 ? Math.sin(now * 4.5) * 0.12 : 0);
        if (wince > 0) { T[HEAD * 3 + 1] += Math.sin(now * 42) * 0.3 * wince; T[HEAD * 3] -= 0.28 * wince; }
        // Ears: perk up when happy, droop as hearts run out, sweep back and flutter with speed.
        const droop = 0.12 + dmg * 0.75 - (happy ? 0.25 : 0);
        const flutter = Math.sin(now * 26) * 0.06 * sp + (happy ? Math.sin(now * 14) * 0.1 : 0);
        T[EAR_L * 3 + 2] = droop + flutter; T[EAR_R * 3 + 2] = -droop - flutter;
        T[EAR_L * 3] = T[EAR_R * 3] = -0.45 * sp;
        // Arms: work the controls with the steering, throw both arms up to cheer, flail when hit.
        const stale = !a.stamp || performance.now() - a.stamp > 400; // not driving: intro, celebrations
        if (happy && (a.air || a.dash || stale)) {
          T[ARM_L * 3] = -1.45 + Math.sin(now * 14) * 0.2; T[ARM_L * 3 + 2] = 0.75;
          T[ARM_R * 3] = -1.45 - Math.sin(now * 14) * 0.2; T[ARM_R * 3 + 2] = -0.75;
        } else if (wince > 0.2) {
          T[ARM_L * 3] = -0.45 + Math.sin(now * 30) * 0.4; T[ARM_R * 3] = -0.45 - Math.sin(now * 30) * 0.4;
          T[ARM_L * 3 + 2] = 0.45; T[ARM_R * 3 + 2] = -0.45;
        } else {
          const turn = a.mount === 'bike' ? 0.12 : 0.26;
          T[ARM_L * 3] = -steer * turn; T[ARM_R * 3] = steer * turn; // left turn: right hand rises over the top
          if (happy) { T[ARM_L * 3] -= 0.35 + Math.sin(now * 12) * 0.15; T[ARM_R * 3] -= 0.35 - Math.sin(now * 12) * 0.15; }
        }
        // Legs: pedal on the bike, squeeze the saddle on animals, dangle in the air, kick for joy.
        if (a.air) { T[LEG_L * 3] = T[LEG_R * 3] = -0.35 + Math.sin(now * 10) * 0.1; }
        else if (a.mount === 'bike') { const s = Math.sin(a.pedal || 0) * 0.4; T[LEG_L * 3] = s; T[LEG_R * 3] = -s; }
        else if (a.mount === 'horse' || a.mount === 'hippo' || a.mount === 'dino') { const s = Math.abs(Math.sin(now * 7.5)) * 0.16 * move; T[LEG_L * 3] = T[LEG_R * 3] = -s; }
        if (happy && !a.air && a.mount !== 'bike') { T[LEG_L * 3] += Math.sin(now * 16) * 0.3; T[LEG_R * 3] -= Math.sin(now * 16) * 0.3; }
        // Tail: wags all the time, faster when happy; streams out behind at speed, sags when hurt.
        T[TAIL * 3 + 1] = Math.sin(now * (happy ? 15 : 5.5)) * (happy ? 0.55 : 0.28) * (1 - sp * 0.5) - steer * 0.35;
        T[TAIL * 3] = -0.3 * sp + dmg * 0.25;

        const k = Math.min(1, dt * (wince > 0 ? 22 : 12));
        for (let i = 0; i < PARTS * 3; i++) st.ang[i] += (T[i] - st.ang[i]) * k;
        for (let i = 0; i < PARTS; i++) setPart(st, i);

        // Face: blink every few seconds; happy and hurt faces take over.
        let face = '';
        if (hurt || wince > 0) face = 'hurt';
        else if (happy) face = 'happy';
        else {
          if (now > st.blinkAt) { st.blinkEnd = now + 0.12; st.blinkAt = now + (Math.random() < 0.2 ? 0.28 : 2.2 + Math.random() * 3); }
          if (now < st.blinkEnd || dmg > 0.85 && Math.sin(now * 3) > 0.6) face = 'blink';
        }
        showFace(st, face);
      }

      return { attach, tick };
    })();
