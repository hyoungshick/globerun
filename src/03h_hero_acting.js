    // =========================================================================
    // 3H. HERO ACTING
    //     The sculpted hero is one static mesh, so it gets a small procedural rig instead of
    //     bones: every vertex belongs to one body part (head, arms, legs, tail, ears) with a soft
    //     weight, and the vertex shader turns it about that part's pivot by weight x angle, so
    //     joints bend smoothly instead of collapsing. Ears ride on the head. The shadow pass
    //     uses the same rig. Expressions (closed eyes for blinking, happy ^ ^, hurt > <, an open
    //     mouth) are painted into copies of the body texture through the face UVs, so they keep
    //     the fur's normal map and lighting.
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
          return [left ? ARM_L : ARM_R, ss(0.0, 0.10, z) * ss(0.12, 0.155, ax) * ss(0.36, 0.42, y) * ss(0.68, 0.62, y), HEAD, 0];
        }
        if (y < 0.40 && z > -0.04 && ax > 0.02) return [left ? LEG_L : LEG_R, ss(0.40, 0.29, y) * ss(-0.04, 0.10, z), HEAD, 0];
        return [HEAD, 0, HEAD, 0];
      }

      const RIG_GLSL = [
        'attribute vec4 rigA;',
        'uniform vec3 uPiv[' + PARTS + '];',
        'uniform vec3 uRot[' + PARTS + '];',
        'mat3 rigMat(int i, float w) {',
        '  vec3 e = uRot[i] * w;',
        '  float cx = cos(e.x), sx = sin(e.x), cy = cos(e.y), sy = sin(e.y), cz = cos(e.z), sz = sin(e.z);',
        '  mat3 X = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);',
        '  mat3 Y = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);',
        '  mat3 Z = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);',
        '  return (i == 1 || i == 2) ? Z * X * Y : Y * X * Z;',
        '}',
        'vec3 rigPos(vec3 p) {',
        '  int a = int(rigA.x + 0.5), b = int(rigA.z + 0.5);',
        '  p = uPiv[a] + rigMat(a, rigA.y) * (p - uPiv[a]);',
        '  return uPiv[b] + rigMat(b, rigA.w) * (p - uPiv[b]);',
        '}',
        'vec3 rigNrm(vec3 n) {',
        '  int a = int(rigA.x + 0.5), b = int(rigA.z + 0.5);',
        '  return rigMat(b, rigA.w) * (rigMat(a, rigA.y) * n);',
        '}'].join('\n');
      function injectRig(mat, rig) {
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uPiv = rig.uPiv;
          shader.uniforms.uRot = rig.uRot;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\n' + RIG_GLSL)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rigNrm(vec3( normal ));\n#ifdef USE_TANGENT\nvec3 objectTangent = rigNrm(vec3( tangent.xyz ));\n#endif')
            .replace('#include <begin_vertex>', 'vec3 transformed = rigPos(vec3( position ));');
        };
        mat.customProgramCacheKey = () => 'heroRig2';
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
          // Average the fur beside and above the eyes (clear of the brows, muzzle and blush).
          [[-0.27, 0.95], [-0.25, 1.0], [-0.21, 1.02], [0.27, 0.95], [0.25, 1.0], [0.21, 1.02]].forEach((q) => {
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
          if (n) skinHex = "rgb(" + Math.round(sum[0] / n) + "," + Math.round(sum[1] / n) + "," + Math.round(sum[2] / n) + ")";
        } catch (err) {}
      }
      function makeTex(draw, w, h) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        return c;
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
        const W = 256, H = 256;
        texCache = {
          blink: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 18; g.beginPath(); g.moveTo(w * 0.2, h * 0.5); g.quadraticCurveTo(w * 0.5, h * 0.66, w * 0.8, h * 0.5); g.stroke(); }, W, H),
          happy: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 24; g.beginPath(); g.moveTo(w * 0.2, h * 0.6); g.quadraticCurveTo(w * 0.5, h * 0.22, w * 0.8, h * 0.6); g.stroke(); }, W, H),
          hurtL: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 22; g.beginPath(); g.moveTo(w * 0.26, h * 0.3); g.lineTo(w * 0.72, h * 0.5); g.lineTo(w * 0.26, h * 0.7); g.stroke(); }, W, H),
          hurtR: makeTex((g, w, h) => { lid(g, w, h); g.lineWidth = 22; g.beginPath(); g.moveTo(w * 0.74, h * 0.3); g.lineTo(w * 0.28, h * 0.5); g.lineTo(w * 0.74, h * 0.7); g.stroke(); }, W, H),
          mouthOpen: makeTex((g, w, h) => {
            g.fillStyle = '#3b0d1c'; g.beginPath(); g.moveTo(w * 0.24, h * 0.3); g.quadraticCurveTo(w * 0.5, h * 0.36, w * 0.76, h * 0.3);
            g.quadraticCurveTo(w * 0.72, h * 0.92, w * 0.5, h * 0.92); g.quadraticCurveTo(w * 0.28, h * 0.92, w * 0.24, h * 0.3); g.fill();
            g.fillStyle = '#f472b6'; g.beginPath(); g.ellipse(w * 0.5, h * 0.78, w * 0.15, h * 0.13, 0, 0, Math.PI * 2); g.fill();
          }, 256, 192),
          mouthHurt: makeTex((g, w, h) => {
            g.fillStyle = '#3b0d1c'; g.beginPath(); g.ellipse(w * 0.5, h * 0.55, w * 0.2, h * 0.24, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#ffffff'; g.fillRect(w * 0.36, h * 0.35, w * 0.28, h * 0.1);
          }, 256, 192)
        };
        return texCache;
      }

      // Face triangles under a rectangle (model space) with their texture UVs, for painting.
      function faceTris(mesh, rel, nrmRel, box) {
        const geo = mesh.geometry, pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv;
        const idx = geo.index ? geo.index.array : null;
        const triCount = idx ? idx.length / 3 : pos.count / 3;
        const out = [], c = new THREE.Vector3(), n = new THREE.Vector3();
        const hp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], vi = [0, 0, 0];
        for (let t = 0; t < triCount; t++) {
          for (let k = 0; k < 3; k++) { vi[k] = idx ? idx[t * 3 + k] : t * 3 + k; hp[k].fromBufferAttribute(pos, vi[k]).applyMatrix4(rel); }
          c.copy(hp[0]).add(hp[1]).add(hp[2]).multiplyScalar(1 / 3);
          if (Math.abs(c.x - box.x) > box.w * 0.62 || Math.abs(c.y - box.y) > box.h * 0.62 || c.z < 0.15) continue;
          if (nrm) { n.fromBufferAttribute(nrm, vi[0]).applyMatrix3(nrmRel).normalize(); if (n.z < 0.25) continue; }
          // design coords (0..1, y down) and texture coords (0..1, glTF v down)
          out.push(vi.map((v, k) => [(hp[k].x - box.x) / box.w + 0.5, 0.5 - (hp[k].y - box.y) / box.h, uv.getX(v), uv.getY(v)]));
        }
        return out;
      }
      // Paints a design canvas onto the texture canvas through each triangle's affine map.
      function paint(g, TW, TH, tris, design) {
        const DW = design.width, DH = design.height;
        tris.forEach((tr) => {
          const d = tr.map((q) => [q[0] * DW, q[1] * DH]), t = tr.map((q) => [q[2] * TW, q[3] * TH]);
          const dx1 = d[1][0] - d[0][0], dy1 = d[1][1] - d[0][1], dx2 = d[2][0] - d[0][0], dy2 = d[2][1] - d[0][1];
          const det = dx1 * dy2 - dx2 * dy1;
          if (Math.abs(det) < 1e-6) return;
          const tx1 = t[1][0] - t[0][0], ty1 = t[1][1] - t[0][1], tx2 = t[2][0] - t[0][0], ty2 = t[2][1] - t[0][1];
          const A = (tx1 * dy2 - tx2 * dy1) / det, C = (tx2 * dx1 - tx1 * dx2) / det;
          const B = (ty1 * dy2 - ty2 * dy1) / det, D = (ty2 * dx1 - ty1 * dx2) / det;
          const E = t[0][0] - A * d[0][0] - C * d[0][1], F = t[0][1] - B * d[0][0] - D * d[0][1];
          // clip to the triangle, grown by a pixel so neighbours meet without hairline gaps
          const cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
          g.save(); g.beginPath();
          t.forEach((p, k) => { const vx = p[0] - cx, vy = p[1] - cy, l = Math.hypot(vx, vy) || 1, gx = p[0] + vx / l * 1.2, gy = p[1] + vy / l * 1.2; if (k) g.lineTo(gx, gy); else g.moveTo(gx, gy); });
          g.closePath(); g.clip();
          g.setTransform(A, B, C, D, E, F);
          g.drawImage(design, 0, 0);
          g.restore();
        });
      }
      // One body texture per face, shared by every rider (all riders clone the same model).
      let faceMaps = null;
      function bakeFaces(body, rel, nrmRel) {
        if (faceMaps) return faceMaps;
        const base = body.material.map, img = base && base.image;
        if (!img || !body.geometry.attributes.uv) return null;
        const T = textures();
        const eyeTris = EYES.map((e) => faceTris(body, rel, nrmRel, e));
        const mouthTris = faceTris(body, rel, nrmRel, MOUTH);
        const TW = img.width, TH = img.height;
        const make = (eyes, mouth) => {
          const c = document.createElement('canvas'); c.width = TW; c.height = TH;
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0);
          eyes.forEach((d, k) => paint(g, TW, TH, eyeTris[k], d));
          if (mouth) paint(g, TW, TH, mouthTris, mouth);
          const tex = new THREE.CanvasTexture(c);
          tex.flipY = base.flipY; tex.encoding = base.encoding; tex.wrapS = base.wrapS; tex.wrapT = base.wrapT;
          tex.anisotropy = base.anisotropy; tex.minFilter = base.minFilter; tex.magFilter = base.magFilter;
          return tex;
        };
        faceMaps = {
          '': base,
          blink: make([T.blink, T.blink]),
          happy: make([T.happy, T.happy], T.mouthOpen),
          hurt: make([T.hurtL, T.hurtR], T.mouthHurt)
        };
        return faceMaps;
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
        // Hand centres (mesh space): the far end of each arm, which is what reaches for a grip.
        const hand = [ARM_L, ARM_R].map((part) => {
          const pts = []; let far = 0;
          for (let i = 0; i < pos.count; i++) {
            if (rig[i * 4] !== part || rig[i * 4 + 1] < 0.98) continue;
            v.fromBufferAttribute(pos, i).applyMatrix4(rel);
            const d = Math.hypot(v.x - PIVOT[part][0], v.y - PIVOT[part][1], v.z - PIVOT[part][2]);
            pts.push([d, i]); if (d > far) far = d;
          }
          const c = new THREE.Vector3(); let n = 0;
          pts.forEach(([d, i]) => { if (d > far * 0.8) { c.add(v.fromBufferAttribute(pos, i)); n++; } });
          return n ? c.multiplyScalar(1 / n) : null;
        });
        const rigU = { uPiv: { value: [] }, uRot: { value: [] } };
        const pv = new THREE.Vector3();
        for (let i = 0; i < PARTS; i++) {
          rigU.uPiv.value.push(pv.set(PIVOT[i][0], PIVOT[i][1], PIVOT[i][2]).applyMatrix4(relInv).clone());
          rigU.uRot.value.push(new THREE.Vector3());
        }
        injectRig(body.material, rigU);
        // The shadow follows the pose too.
        body.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        injectRig(body.customDepthMaterial, rigU);
        if (!texCache) sampleSkin(body, rel);
        let maps = null;
        try { maps = bakeFaces(body, rel, nrmRel); } catch (err) { maps = null; }
        return {
          rigU, body, maps, hand: (hand[0] && hand[1]) ? hand : null,
          ang: new Float32Array(PARTS * 3), // current x, y, z rotation of each part
          tgt: new Float32Array(PARTS * 3),
          last: 0, blinkAt: 2 + Math.random() * 2, blinkEnd: 0, face: ''
        };
      }

      function setPart(st, i) {
        const a = st.ang;
        st.rigU.uRot.value[i].set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
      }
      function showFace(st, mode) {
        if (st.face === mode || !st.maps) return;
        st.face = mode;
        st.body.material.map = st.maps[mode] || st.maps[''];
      }

      // Where a hand is right now (world space), with the arm's current pose applied.
      const _e = new THREE.Euler(0, 0, 0, 'ZXY'), _q = new THREE.Vector3(), _d0 = new THREE.Vector3(), _d1 = new THREE.Vector3();
      function handWorld(rider, k) {
        const st = rider.userData.acting, part = k ? ARM_R : ARM_L;
        if (!st || !st.hand) return null;
        const piv = st.rigU.uPiv.value[part], a = st.ang;
        _e.set(a[part * 3], a[part * 3 + 1], a[part * 3 + 2], 'ZXY');
        return st.body.localToWorld(new THREE.Vector3().copy(st.hand[k]).sub(piv).applyEuler(_e).add(piv));
      }
      // Turns an arm so its hand points at a grip (an Object3D on the mount). The arm is one stiff
      // piece, so this sets its direction: yaw first, then pitch, as the rig applies them.
      function reach(st, k, grip, T) {
        const part = k ? ARM_R : ARM_L, piv = st.rigU.uPiv.value[part];
        grip.getWorldPosition(_q); st.body.worldToLocal(_q);
        _d0.copy(st.hand[k]).sub(piv).normalize(); _d1.copy(_q).sub(piv).normalize();
        const r = Math.hypot(_d0.x, _d0.z) || 1e-6, phi = Math.atan2(_d0.x, _d0.z);
        const yaw = Math.asin(Math.max(-1, Math.min(1, _d1.x / r))) - phi;
        const zp = r * Math.cos(phi + yaw);
        const pitch = Math.atan2(_d1.z, _d1.y) - Math.atan2(zp, _d0.y);
        T[part * 3] = Math.atan2(Math.sin(pitch), Math.cos(pitch)); T[part * 3 + 1] = yaw; T[part * 3 + 2] = 0;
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
        T[HEAD * 3] -= (ud.lean || 0) * 0.6;   // leaning forward, the head still looks up the road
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
        } else if (st.hand && ud.anchors && ud.anchors.armL && ud.anchors.armR && ud.gripOn) {
          // Both hands stay on the mount's grips. The trunk has moved since the last draw: aim from where it is now.
          st.body.updateWorldMatrix(true, false);
          reach(st, 0, ud.anchors.armL, T); reach(st, 1, ud.anchors.armR, T);
        } else {
          const turn = a.mount === 'bike' ? 0.12 : 0.26;
          T[ARM_L * 3] = -steer * turn; T[ARM_R * 3] = steer * turn; // left turn: right hand rises over the top
          if (happy) { T[ARM_L * 3] -= 0.35 + Math.sin(now * 12) * 0.15; T[ARM_R * 3] -= 0.35 - Math.sin(now * 12) * 0.15; }
        }
        // Legs: pedal on the bike, squeeze the saddle on animals, dangle in the air, kick for joy.
        // On an animal the legs stay level along its back while the body leans forward.
        const level = ud.legLevel ? -(ud.lean || 0) : 0;
        T[LEG_L * 3] = T[LEG_R * 3] = level;
        if (a.air) { T[LEG_L * 3] = T[LEG_R * 3] = level - 0.35 + Math.sin(now * 10) * 0.1; }
        else if (a.mount === 'bike') { const s = Math.sin(a.pedal || 0) * 0.4; T[LEG_L * 3] = s; T[LEG_R * 3] = -s; }
        else if (a.mount === 'hippo' || a.mount === 'dino') { const s = Math.abs(Math.sin(now * 7.5)) * 0.16 * move; T[LEG_L * 3] = T[LEG_R * 3] = level - s; }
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

      // Outside the chase (lobby, garage, results) riders keep breathing: blinks, glances, a wag.
      function idleAll(riders) {
        const now = performance.now() * 0.001;
        riders.forEach((r) => {
          const ud = r.userData;
          if (!ud.acting || now - (ud.lastSync || 0) < 0.3) return;
          ud.mood = 'normal'; ud.wince = 0; ud.dmg = 0; ud.act = null;
          tick(r);
        });
      }

      return { attach, tick, idleAll, handWorld };
    })();

    // The rider's trunk has weight. It leans into a bend and swings past the middle on the way out, is
    // pressed back under power and thrown forward by the brakes, tucks in for a dash, rises off the seat
    // in the air, sinks into the landing, and is knocked aside by a blow. Every value is a spring driven by
    // what the ride really does, stepped with the game's own time.
    const RiderBody = {
      // lean: how far the trunk goes into a bend (the bike already leans as a whole)
      LEAN: { car: 0.24, bike: 0.13, hippo: 0.32, dino: 0.3 },
      TUCK: { car: 0.13, bike: 0.2, hippo: 0.2, dino: 0.2 },
      _spring(s, k, target, stiff, damp, dt) {
        const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n;
        for (let i = 0; i < n; i++) { s[k + 'V'] += (stiff * (target - s[k]) - damp * s[k + 'V']) * h; s[k] += s[k + 'V'] * h; }
        return s[k];
      },
      _new() { return { roll: 0, rollV: 0, pitch: 0, pitchV: 0, rise: 0, riseV: 0, twist: 0, twistV: 0, speed: 0, ix: 0, iz: 0, air: false, vy: 0 }; },
      // q: { mount, steer, speed (m/s), dash, grounded, vy, heading, ix, iz (the push a blow gave the ride) }
      step(ud, dt, q) {
        const s = ud.trunk || (ud.trunk = this._new()), lim = (v, m) => Math.max(-m, Math.min(m, v));
        if (!(dt > 0)) return s;
        const go = Math.min(1, Math.abs(q.speed) / 14), acc = lim((q.speed - s.speed) / dt, 40);
        s.speed = q.speed;
        // a blow: the ride is shoved, the rider stays behind for a moment
        const jx = q.ix - s.ix, jz = q.iz - s.iz; s.ix = q.ix; s.iz = q.iz;
        if (Math.hypot(jx, jz) > 2.5) {
          const fx = Math.sin(q.heading), fz = Math.cos(q.heading);
          s.rollV += lim((jx * fz - jz * fx) * 0.32, 4.2); s.pitchV -= lim((jx * fx + jz * fz) * 0.26, 3.4);
        }
        if (s.air && q.grounded) { s.riseV -= Math.min(1.1, 0.4 + Math.abs(s.vy) * 0.06); s.pitchV += 1.5; }   // the landing goes through it
        s.air = !q.grounded; s.vy = q.vy || 0;
        this._spring(s, 'roll', -q.steer * (this.LEAN[q.mount] || 0.2) * (0.3 + 0.7 * go), 88, 9.5, dt);
        this._spring(s, 'twist', q.steer * 0.2 * go, 70, 11, dt);
        this._spring(s, 'pitch', lim(-acc * 0.0075, 0.14) + (q.dash ? this.TUCK[q.mount] || 0.16 : 0) - (q.grounded ? 0 : 0.07), 96, 11, dt);
        this._spring(s, 'rise', q.grounded ? (q.dash ? -0.03 : 0) : lim(0.09 + (q.vy || 0) * 0.008, 0.15), 130, 12, dt);
        s.roll = lim(s.roll, 0.5); s.pitch = Math.max(-0.16, Math.min(0.32, s.pitch)); s.rise = Math.max(-0.06, Math.min(0.2, s.rise));
        return s;
      }
    };
