    // =========================================================================
    // 5. REALISTIC GLSL WATER SHADER, ROAD TEXTURES & DEFORMABLE 3D GEOMETRY
    // =========================================================================
    const Tex = {};

    // Creates a dedicated subdivided BufferGeometry with saved `origPos` for real-time 3D collision crumpling!
    function makeDeformableBoxGeo(w, h, d, segX, segY, segZ) {
      const geo = new THREE.BoxGeometry(w, h, d, segX || 6, segY || 3, segZ || 8);
      geo.userData.origPos = new Float32Array(geo.attributes.position.array);
      return geo;
    }

    // The same kind of body with rounded edges (radius r) and smooth shading, then shaped by shape(p):
    // p is one point, changed in place. It crumples like the plain box.
    function makeRoundedBodyGeo(w, h, d, r, shape) {
      const geo = new THREE.BoxGeometry(2, 2, 2, 8, 6, 14), P = geo.attributes.position, half = [w / 2 - r, h / 2 - r, d / 2 - r], p = new THREE.Vector3(), n = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        const a = [P.getX(i), P.getY(i), P.getZ(i)], bend = a.map((v) => Math.sign(v) * Math.max(0, (Math.abs(v) - 0.6) / 0.4)), flat = a.map((v) => Math.max(-1, Math.min(1, v / 0.6)));
        n.set(...bend.map((t) => Math.tan(t * Math.PI / 4))).normalize();
        p.set(half[0] * flat[0], half[1] * flat[1], half[2] * flat[2]).addScaledVector(n, r);
        if (shape) shape(p);
        P.setXYZ(i, p.x, p.y, p.z);
      }
      // Smooth normals across the seams between the box's six faces: points in the same place share one.
      geo.computeVertexNormals();
      const N = geo.attributes.normal, sum = new Map(), key = (i) => Math.round(P.getX(i) * 1000) + ',' + Math.round(P.getY(i) * 1000) + ',' + Math.round(P.getZ(i) * 1000);
      for (let i = 0; i < P.count; i++) { const k = key(i), v = sum.get(k) || sum.set(k, new THREE.Vector3()).get(k); v.x += N.getX(i); v.y += N.getY(i); v.z += N.getZ(i); }
      for (let i = 0; i < P.count; i++) { const v = sum.get(key(i)); n.copy(v).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
      geo.userData.origPos = new Float32Array(P.array);
      return geo;
    }

    function resetDeformableGroup(grp) {
      if (!grp || !grp.userData) return;
      const ud = grp.userData;
      if (typeof CrumpleEngine !== 'undefined') CrumpleEngine.repair(grp, 1);      // sculpted bodies
      if (Array.isArray(ud.deformMeshes)) {
        ud.deformMeshes.forEach((m) => {
          if (m && m.geometry && m.geometry.attributes.aWear) return;
          if (m && m.geometry && m.geometry.userData && m.geometry.userData.origPos) {
            m.geometry.attributes.position.array.set(m.geometry.userData.origPos);
            m.geometry.attributes.position.needsUpdate = true;
            m.geometry.computeVertexNormals();
          }
          if (m && m.material && m.userData_origRough !== undefined) {
            m.material.roughness = m.userData_origRough;
          }
        });
      }
      if (ud.hoodPivot) ud.hoodPivot.rotation.set(0, 0, 0);
      if (ud.wingMesh) {
        ud.wingMesh.rotation.set(0, 0, 0);
        ud.wingMesh.visible = true;
      }
      if (ud.bumperF) {
        ud.bumperF.rotation.set(0, 0, 0);
        ud.bumperF.visible = true;
      }
      if (Array.isArray(ud.wheels)) {
        ud.wheels.forEach((w) => { w.rotation.z = 0; });
      }
      ud.crumpleCount = 0;
    }

    function createRealisticWaterShaderMaterial(isOcean) {
      const uniforms = {
        uTime: { value: 0.0 },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
        uSunColor: { value: new THREE.Color(0xfffbeb) },
        uSkyColor: { value: new THREE.Color(0xbae6fd) },
        uShallowColor: { value: new THREE.Color(isOcean ? 0x06b6d4 : 0x0d9488) },
        uDeepColor: { value: new THREE.Color(isOcean ? 0x034078 : 0x075985) },
        uWaveAmp: { value: isOcean ? 0.42 : 0.22 },
        // Ocean swell rolling toward the shore (0 for rivers). uShoreSide: 1 = shore at uv.y = 1.
        uSwell: { value: 0.0 },
        uShoreSide: { value: 1.0 },
        uDepthM: { value: 220.0 },
        // Land mask baked by bakeWaterShores (banks of roads that run through the water).
        uLandMask: { value: null }, uHasMask: { value: 0.0 },
        uMaskMin: { value: new THREE.Vector2() }, uMaskSize: { value: new THREE.Vector2(1, 1) }
      };

      const vertexShader = `
        uniform float uTime;
        uniform float uWaveAmp;
        uniform float uSwell;
        uniform float uShoreSide;
        uniform float uDepthM;
        attribute float aLand;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying vec2 vUv;
        varying float vCrest;

        void main() {
          vUv = uv;
          vec3 pos = position;
          // waves die down toward any bank
          float calm = 1.0 - smoothstep(0.03, 0.42, aLand);
          float shoreFade = smoothstep(0.0, 0.18, uv.y) * smoothstep(1.0, 0.85, uv.y);
          // Swell: crests roll in toward the beach, steepen and grow in the shallows, then break.
          float shoreC = uShoreSide > 0.5 ? (1.0 - uv.y) : uv.y;
          float sM = shoreC * uDepthM;
          float ph = sM * 0.23 + uTime * 1.8 + sin(pos.x * 0.021) * 1.6 + sin(pos.x * 0.007 + 1.3) * 2.2;
          float base = 0.5 + 0.5 * sin(ph);
          float crest = base * base * base;
          float shoal = smoothstep(0.0, 0.05, shoreC) * (1.0 + 0.9 * (1.0 - smoothstep(0.0, 0.4, shoreC)));
          float swellH = uSwell * (crest * 1.25 - 0.32) * shoal;
          vCrest = uSwell * crest * (1.0 - smoothstep(0.04, 0.5, shoreC)) * smoothstep(0.0, 0.03, shoreC) * calm;
          float dSwell = uSwell * 1.25 * 3.0 * base * base * 0.5 * cos(ph) * 0.23 * shoal;
          float w1 = sin(pos.x * 0.085 + uTime * 2.1) * cos(pos.z * 0.065 + uTime * 1.5);
          float w2 = sin(pos.x * 0.19 - uTime * 2.8 + pos.z * 0.14) * 0.5;
          float w3 = cos(pos.z * 0.31 + uTime * 3.4 - pos.x * 0.11) * 0.28;
          pos.y += ((w1 + w2 + w3) * uWaveAmp * shoreFade + swellH) * calm;

          float dx = (0.085 * cos(pos.x * 0.085 + uTime * 2.1) * cos(pos.z * 0.065 + uTime * 1.5)
                    + 0.095 * cos(pos.x * 0.19 - uTime * 2.8 + pos.z * 0.14)) * uWaveAmp * shoreFade;
          float dz = (-0.065 * sin(pos.x * 0.085 + uTime * 2.1) * sin(pos.z * 0.065 + uTime * 1.5)
                    - 0.085 * sin(pos.z * 0.31 + uTime * 3.4 - pos.x * 0.11)) * uWaveAmp * shoreFade;
          dz += dSwell * (uShoreSide > 0.5 ? 1.0 : -1.0);
          dx *= calm; dz *= calm;
          vec3 nLocal = normalize(vec3(-dx * 2.8, 1.0, -dz * 2.8));

          vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPosition.xyz;
          vNormalW = normalize(mat3(modelMatrix) * nLocal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `;

      const fragmentShader = `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform sampler2D uLandMask;
        uniform float uHasMask;
        uniform vec2 uMaskMin;
        uniform vec2 uMaskSize;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying vec2 vUv;
        varying float vCrest;

        void main() {
          // metres offshore from the nearest bank (0 = waterline, negative = on the bank)
          float off = 24.0;
          if (uHasMask > 0.5) {
            vec2 muv = (vWorldPos.xz - uMaskMin) / uMaskSize;
            if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) off = (0.5 - texture2D(uLandMask, muv).r) * 48.0;
          }
          float rip1 = sin(vWorldPos.x * 1.35 + uTime * 3.6 + sin(vWorldPos.z * 0.9)) * 0.035;
          float rip2 = cos(vWorldPos.z * 1.75 - uTime * 4.1 + cos(vWorldPos.x * 1.1)) * 0.035;
          vec3 N = normalize(vNormalW + vec3(rip1, 0.0, rip2));
          vec3 V = normalize(cameraPosition - vWorldPos);

          float shoreDist = min(vUv.y, 1.0 - vUv.y) * 2.0;
          // shallow, paler water beside causeway banks as well as at the beach
          float depthMix = smoothstep(0.02, 0.58, shoreDist) * smoothstep(0.0, 16.0, off);
          vec3 waterBase = mix(uShallowColor, uDeepColor, depthMix);

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
          vec3 col = mix(waterBase, uSkyColor, clamp(fresnel * 0.78, 0.0, 0.82));

          vec3 H = normalize(uSunDir + V);
          float specTight = pow(max(dot(N, H), 0.0), 170.0);
          float specBroad = pow(max(dot(N, H), 0.0), 26.0) * 0.22;
          col += uSunColor * (specTight * 1.65 + specBroad);

          float waveSurf = sin(vWorldPos.x * 0.18 + uTime * 2.9) * 0.018 + sin(vWorldPos.x * 0.52 - uTime * 4.2) * 0.010;
          float foamBand1 = 1.0 - smoothstep(0.0, 0.055 + waveSurf, shoreDist);
          float foamBand2 = (1.0 - smoothstep(0.0, 0.018, abs(shoreDist - (0.095 + waveSurf * 1.4)))) * 0.65;
          // foam lapping the banks: a broken line at the waterline and a fainter one further out
          float lap = sin(uTime * 1.6 + vWorldPos.x * 0.21 + vWorldPos.z * 0.17) * 0.45;
          float bankFoam = (1.0 - smoothstep(0.3 + lap, 1.9 + lap, off)) * (0.7 + 0.3 * sin(vWorldPos.x * 1.9 + uTime * 2.1) * sin(vWorldPos.z * 2.3 - uTime * 1.7));
          bankFoam += (1.0 - smoothstep(0.0, 0.45, abs(off - (4.0 + lap * 1.6)))) * 0.32;
          float foam = clamp(foamBand1 + foamBand2 + bankFoam, 0.0, 1.0);
          col = mix(col, vec3(0.96, 0.99, 1.0), foam * 0.88);
          // White water on breaking crests, broken up so it reads as foam, not a stripe.
          float speck = 0.55 + 0.45 * sin(vWorldPos.x * 2.3 + uTime * 1.7) * sin(vWorldPos.z * 3.1 - uTime * 1.3);
          col = mix(col, vec3(0.97, 0.99, 1.0), smoothstep(0.45, 0.85, vCrest) * speck * 0.9);

          float alpha = mix(0.76, 0.95, smoothstep(0.0, 0.16, shoreDist));
          alpha = mix(0.68, alpha, smoothstep(0.5, 7.0, off));
          alpha *= smoothstep(-0.5, 0.3, off);   // no water on the bank itself
          gl_FragColor = vec4(col, alpha);
        }
      `;

      return new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        side: THREE.DoubleSide
      });
    }

    // =========================================================================
    // HERSOFT ORIGINAL AERO-FENNEC FOX RACER FACES: Normal, Cheer (`^▽^`), Hurt (`>﹏<`)!
    // =========================================================================
    function makePinkMascotFaceTexture(mood) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 256;
      const ctx = c.getContext('2d');
      // Sky-azure base coat (#38bdf8) with soft creamy-white lower cheek/muzzle mask (#fffbeb)
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.ellipse(256, 174, 122, 62, 0, 0, Math.PI * 2);
      ctx.fill();
      // Soft coral-peach cheek blushes
      ctx.fillStyle = 'rgba(251, 113, 133, 0.58)';
      ctx.beginPath(); ctx.ellipse(158, 156, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(354, 156, 26, 13, 0, 0, Math.PI * 2); ctx.fill();

      // Glossy dark-navy fennec button nose
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(256, 136, 11, 7.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.ellipse(253, 134, 3.5, 2, 0, 0, Math.PI * 2); ctx.fill();

      if (mood === 'happy') {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.arc(196, 118, 18, Math.PI * 1.12, Math.PI * 1.88, false);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(316, 118, 18, Math.PI * 1.12, Math.PI * 1.88, false);
        ctx.stroke();
        ctx.fillStyle = '#fb7185';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(256, 148, 21, 0, Math.PI, false); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (mood === 'hurt') {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.34)';
        ctx.beginPath(); ctx.ellipse(145, 92, 18, 8, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(368, 166, 20, 9, 0.25, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath(); ctx.ellipse(156, 136, 10, 15, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(356, 136, 10, 15, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(172, 98); ctx.lineTo(212, 118); ctx.lineTo(172, 138);
        ctx.moveTo(340, 98); ctx.lineTo(300, 118); ctx.lineTo(340, 138);
        ctx.stroke();
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(224, 160);
        ctx.quadraticCurveTo(236, 148, 248, 160);
        ctx.quadraticCurveTo(260, 172, 272, 160);
        ctx.quadraticCurveTo(284, 148, 292, 160);
        ctx.stroke();
      } else {
        // Big glossy eyes with a level, determined upper lid and short brows: brave but still round and cute.
        [[194, 1], [318, -1]].forEach(([ex, side]) => {
          const ey = 116;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.ellipse(ex, ey, 25, 27, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath(); ctx.ellipse(ex + side * 2, ey + 2, 19.5, 22, 0, 0, Math.PI * 2); ctx.fill();
          const ig = ctx.createRadialGradient(ex + side * 2, ey + 12, 2, ex + side * 2, ey + 8, 15);
          ig.addColorStop(0, '#38bdf8'); ig.addColorStop(1, 'rgba(30,58,138,0)');
          ctx.fillStyle = ig;
          ctx.beginPath(); ctx.ellipse(ex + side * 2, ey + 6, 15, 15, 0, 0, Math.PI * 2); ctx.fill();
          // upper lid: slightly lowered toward the nose
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(ex - 32, ey - 34); ctx.lineTo(ex + 32, ey - 34);
          ctx.lineTo(ex + 32, ey - 18 + side * 5); ctx.lineTo(ex - 32, ey - 18 - side * 5);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(ex - 25, ey - 18 - side * 4); ctx.lineTo(ex + 25, ey - 18 + side * 4); ctx.stroke();
          // sparkles
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(ex - 6, ey - 4, 7, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(ex + 7, ey + 11, 3.2, 0, Math.PI * 2); ctx.fill();
          // short brave brows
          ctx.lineWidth = 9;
          ctx.beginPath(); ctx.moveTo(ex - 19, ey - 43 - side * 3); ctx.lineTo(ex + 17, ey - 39 + side * 3); ctx.stroke();
        });
        // small confident smile
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 6.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(238, 150);
        ctx.quadraticCurveTo(247, 159, 256, 149);
        ctx.quadraticCurveTo(265, 159, 274, 150);
        ctx.stroke();
      }
      return new THREE.CanvasTexture(c);
    }

    function buildTextures() {
      const skyC = document.createElement('canvas');
      skyC.width = 1024; skyC.height = 512;
      const sCtx = skyC.getContext('2d');
      const g = sCtx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0.00, '#0284c7');
      g.addColorStop(0.24, '#38bdf8');
      g.addColorStop(0.46, '#bae6fd');
      g.addColorStop(0.53, '#f0f9ff');
      g.addColorStop(1.00, '#1e3a2f');
      sCtx.fillStyle = g; sCtx.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 120; i++) {
        sCtx.fillStyle = (i % 4 === 0) ? 'rgba(224, 242, 254, 0.45)' : 'rgba(255, 255, 255, 0.75)';
        sCtx.beginPath();
        sCtx.ellipse((i * 173) % 1024, 48 + ((i * 67) % 172), 40 + (i % 60), 13 + (i % 22), 0, 0, Math.PI * 2);
        sCtx.fill();
      }
      Tex.sky = new THREE.CanvasTexture(skyC);

      const mbC = document.createElement('canvas');
      mbC.width = 256; mbC.height = 256;
      const mCtx = mbC.getContext('2d');
      const mbGrad = mCtx.createLinearGradient(0, 0, 256, 256);
      mbGrad.addColorStop(0.0, '#f59e0b');
      mbGrad.addColorStop(0.45, '#fde047');
      mbGrad.addColorStop(0.75, '#fb923c');
      mbGrad.addColorStop(1.0, '#ec4899');
      mCtx.fillStyle = mbGrad;
      mCtx.fillRect(0, 0, 256, 256);
      mCtx.strokeStyle = '#78350f';
      mCtx.lineWidth = 18;
      mCtx.strokeRect(9, 9, 238, 238);
      mCtx.strokeStyle = '#fef9c3';
      mCtx.lineWidth = 6;
      mCtx.strokeRect(22, 22, 212, 212);
      mCtx.fillStyle = 'rgba(255,255,255,0.25)';
      mCtx.beginPath();
      mCtx.moveTo(28, 28); mCtx.lineTo(135, 28); mCtx.lineTo(28, 135); mCtx.closePath();
      mCtx.fill();
      [[36,36],[220,36],[36,220],[220,220]].forEach(([rx, ry]) => {
        mCtx.fillStyle = '#fffbeb';
        mCtx.beginPath(); mCtx.arc(rx, ry, 8, 0, Math.PI * 2); mCtx.fill();
      });
      mCtx.font = '900 154px "Russo One", sans-serif';
      mCtx.textAlign = 'center';
      mCtx.textBaseline = 'middle';
      mCtx.lineWidth = 16;
      mCtx.strokeStyle = '#451a03';
      mCtx.strokeText('?', 128, 138);
      mCtx.fillStyle = '#ffffff';
      mCtx.fillText('?', 128, 138);
      Tex.mysteryBoxFace = new THREE.CanvasTexture(mbC);

      const aC = document.createElement('canvas');
      aC.width = 256; aC.height = 256;
      const aCtx = aC.getContext('2d');
      // Asphalt: a fine aggregate of light and dark grains on a warm grey, with faint patches.
      aCtx.fillStyle = '#33343a'; aCtx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 14; i++) {
        aCtx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
        aCtx.beginPath(); aCtx.ellipse((i * 89) % 256, (i * 151) % 256, 40 + (i * 13) % 40, 22 + (i * 7) % 20, i, 0, Math.PI * 2); aCtx.fill();
      }
      for (let i = 0; i < 2600; i++) {
        aCtx.fillStyle = (i % 3 === 0) ? 'rgba(255,255,255,0.07)' : 'rgba(10,10,14,0.12)';
        aCtx.fillRect((i * 73 + (i * i) % 17) % 256, (i * 139 + (i * 5) % 23) % 256, 1 + (i % 2), 1 + ((i >> 1) % 2));
      }
      // Racing kerb: red and white blocks along the road edge.
      const kC = document.createElement('canvas');
      kC.width = 32; kC.height = 128;
      const kCtx = kC.getContext('2d');
      kCtx.fillStyle = '#f8fafc'; kCtx.fillRect(0, 0, 32, 128);
      kCtx.fillStyle = '#e11d48'; kCtx.fillRect(0, 0, 32, 64);
      kCtx.fillStyle = 'rgba(15,23,42,0.28)'; kCtx.fillRect(0, 0, 32, 3); kCtx.fillRect(0, 64, 32, 3);
      Tex.kerb = new THREE.CanvasTexture(kC);
      Tex.kerb.wrapS = THREE.RepeatWrapping; Tex.kerb.wrapT = THREE.RepeatWrapping;

      Tex.asphaltFill = new THREE.CanvasTexture(aC);
      Tex.asphaltFill.wrapS = THREE.RepeatWrapping; Tex.asphaltFill.wrapT = THREE.RepeatWrapping;

      // Distinct Crushed-Stone & Golden Earth Gravel Road Texture (`자갈길`)!
      const grvC = document.createElement('canvas');
      grvC.width = 256; grvC.height = 256;
      const grvCtx = grvC.getContext('2d');
      grvCtx.fillStyle = '#a68458'; grvCtx.fillRect(0, 0, 256, 256);
      const pebbleCols = ['#d6bfa0', '#785a37', '#c4a478', '#5c4328', '#e7d5bc'];
      for (let i = 0; i < 1400; i++) {
        grvCtx.fillStyle = pebbleCols[i % pebbleCols.length];
        const px = (i * 67) % 256, py = (i * 131) % 256;
        grvCtx.fillRect(px, py, 2 + (i % 3), 2 + ((i * 7) % 3));
      }
      // Subtle dual wheel-rut tracks along gravel lane
      grvCtx.fillStyle = 'rgba(72, 50, 28, 0.24)';
      grvCtx.fillRect(52, 0, 36, 256);
      grvCtx.fillRect(168, 0, 36, 256);
      Tex.gravelRoad = new THREE.CanvasTexture(grvC);
      Tex.gravelRoad.wrapS = THREE.RepeatWrapping; Tex.gravelRoad.wrapT = THREE.RepeatWrapping;

      const rC = document.createElement('canvas');
      rC.width = 512; rC.height = 512;
      const rCtx = rC.getContext('2d');
      rCtx.clearRect(0, 0, 512, 512);
      rCtx.fillStyle = '#f8fafc';
      rCtx.fillRect(20, 0, 8, 512); rCtx.fillRect(484, 0, 8, 512);
      rCtx.fillStyle = '#facc15';
      rCtx.fillRect(247, 0, 5, 512); rCtx.fillRect(260, 0, 5, 512);
      rCtx.fillStyle = 'rgba(248, 250, 252, 0.90)';
      for (let y = 24; y < 512; y += 128) {
        rCtx.fillRect(134, y, 6, 58); rCtx.fillRect(372, y, 6, 58);
      }
      Tex.road = new THREE.CanvasTexture(rC);
      Tex.road.wrapS = THREE.RepeatWrapping; Tex.road.wrapT = THREE.RepeatWrapping;

      const sbC = document.createElement('canvas');
      sbC.width = 256; sbC.height = 256;
      const sbCtx = sbC.getContext('2d');
      const sbg = sbCtx.createLinearGradient(0, 0, 0, 256);
      sbg.addColorStop(0.0, '#fef3c7');
      sbg.addColorStop(0.55, '#fde68a');
      sbg.addColorStop(1.0, '#99f6e4');
      sbCtx.fillStyle = sbg; sbCtx.fillRect(0, 0, 256, 256);
      Tex.shoreSand = new THREE.CanvasTexture(sbC);
      Tex.shoreSand.wrapS = THREE.RepeatWrapping; Tex.shoreSand.wrapT = THREE.RepeatWrapping;
      Tex.shoreSand.repeat.set(24, 2);

      const hbC = document.createElement('canvas');
      hbC.width = 256; hbC.height = 64;
      const hbCtx = hbC.getContext('2d');
      hbCtx.fillStyle = '#fbbf24'; hbCtx.fillRect(0, 0, 256, 64);
      hbCtx.fillStyle = '#18181b';
      for (let x = -64; x < 320; x += 64) {
        hbCtx.beginPath(); hbCtx.moveTo(x, 64); hbCtx.lineTo(x + 32, 0); hbCtx.lineTo(x + 64, 0); hbCtx.lineTo(x + 32, 64); hbCtx.closePath(); hbCtx.fill();
      }
      Tex.hurdleStripe = new THREE.CanvasTexture(hbC);

      function makeCityFacade(wallHex, glassDark, glassLit, trimHex, cols, rows, awningHex) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = wallHex; ctx.fillRect(0, 0, 256, 512);
        const cw = 256 / cols, rh = 464 / rows;
        for (let r = 0; r < rows; r++) {
          for (let col = 0; col < cols; col++) {
            const lit = ((r * 17 + col * 13) % 4 === 0);
            ctx.fillStyle = lit ? glassLit : glassDark;
            ctx.fillRect(col * cw + 4, r * rh + 5, cw - 8, rh - 9);
          }
          ctx.fillStyle = trimHex; ctx.fillRect(0, r * rh, 256, 3);
        }
        ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 464, 256, 48);
        ctx.fillStyle = awningHex || '#38bdf8'; ctx.fillRect(0, 460, 256, 12);
        ctx.fillStyle = '#fef9c3';
        for (let k = 8; k < 248; k += 48) ctx.fillRect(k, 476, 34, 30);
        const t = new THREE.CanvasTexture(c);
        t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
        return t;
      }
      Tex.glassTower = makeCityFacade('#cbd5e1', '#0284c7', '#e0f2fe', '#94a3b8', 8, 20, '#06b6d4');
      Tex.aptBlock = makeCityFacade('#f8fafc', '#38bdf8', '#fef3c7', '#e2e8f0', 6, 14, '#f472b6');
      Tex.euroStone = makeCityFacade('#fef3c7', '#475569', '#fde68a', '#fde047', 6, 10, '#10b981');
      Tex.goldTower = makeCityFacade('#b45309', '#f59e0b', '#fef08a', '#d97706', 10, 24, '#fbbf24');

      const wC = document.createElement('canvas');
      wC.width = 128; wC.height = 128;
      const wCtx = wC.getContext('2d');
      wCtx.fillStyle = '#18181b'; wCtx.fillRect(0, 0, 128, 128);
      wCtx.beginPath(); wCtx.arc(64, 64, 45, 0, Math.PI * 2);
      wCtx.strokeStyle = '#f8fafc'; wCtx.lineWidth = 8; wCtx.stroke();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        wCtx.beginPath(); wCtx.moveTo(64, 64); wCtx.lineTo(64 + Math.cos(a) * 43, 64 + Math.sin(a) * 43); wCtx.stroke();
      }
      Tex.alloyRim = new THREE.CanvasTexture(wC);

      const gC = document.createElement('canvas');
      gC.width = 256; gC.height = 256;
      const gCtx = gC.getContext('2d');
      // Ground off the road: soft mottling plus short tufts, tiled every 14 m. Up close it reads as
      // rough grass rushing past (clearly not the smooth road); far away it blends to a flat tone.
      // Mowed-lawn bands (one light and one dark band per tile), soft mottling and fine blades:
      // reads as a tended verge up close and as gentle stripes across a field.
      gCtx.fillStyle = '#3a8a4f'; gCtx.fillRect(0, 0, 256, 256);
      gCtx.fillStyle = 'rgba(210,255,170,0.15)'; gCtx.fillRect(0, 0, 128, 256);
      gCtx.fillStyle = 'rgba(0,30,20,0.10)'; gCtx.fillRect(128, 0, 128, 256);
      for (let i = 0; i < 40; i++) {
        gCtx.fillStyle = (i % 2 === 0) ? 'rgba(28,86,48,0.22)' : 'rgba(120,190,110,0.16)';
        const bx = (i * 53) % 256, by = (i * 97) % 256, bs = 30 + (i * 7) % 26;
        [[0, 0], [-256, 0], [0, -256]].forEach(([ox, oy]) => { gCtx.beginPath(); gCtx.ellipse(bx + ox, by + oy, bs, bs * 0.7, i, 0, Math.PI * 2); gCtx.fill(); });
      }
      for (let i = 0; i < 900; i++) {
        const tx = (i * 71 + (i * i) % 13) % 256, ty = (i * 113 + (i * 7) % 29) % 256;
        gCtx.fillStyle = i % 4 === 0 ? 'rgba(150,215,120,0.55)' : (i % 2 === 0 ? 'rgba(30,90,50,0.45)' : 'rgba(90,165,95,0.5)');
        gCtx.fillRect(tx, ty, 1 + (i % 2), 3 + (i % 3));
      }
      Tex.ground = new THREE.CanvasTexture(gC);
      Tex.ground.wrapS = THREE.RepeatWrapping; Tex.ground.wrapT = THREE.RepeatWrapping;
      Tex.ground.repeat.set(500, 500);

      Tex.facePinkbean = makePinkMascotFaceTexture('normal');
      Tex.facePinkbeanHappy = makePinkMascotFaceTexture('happy');
      Tex.facePinkbeanHurt = makePinkMascotFaceTexture('hurt');

      const hC = document.createElement('canvas');
      hC.width = 256; hC.height = 256;
      const hCtx = hC.getContext('2d');
      const hg = hCtx.createRadialGradient(128, 128, 8, 128, 128, 126);
      hg.addColorStop(0.0, 'rgba(255, 255, 240, 0.95)');
      hg.addColorStop(0.28, 'rgba(253, 224, 71, 0.55)');
      hg.addColorStop(0.62, 'rgba(56, 189, 248, 0.22)');
      hg.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
      hCtx.fillStyle = hg; hCtx.fillRect(0, 0, 256, 256);
      Tex.sunCorona = new THREE.CanvasTexture(hC);
    }

    // =========================================================================
    // 5A2. SCULPTED MONSTER BODIES (Meshy-generated GLB, bundled in assets/monsters)
    //      The sculpted shell replaces the primitive body; wheels, legs, gadgets and
    //      every procedural animation stay as they are. Falls back to the primitive
    //      body until (or unless) the file loads.
    // =========================================================================
    // City asset caches own in-flight slots as well as completed assets. A
    // keep-set change retires both: late callbacks cannot resurrect evicted
    // assets or delete a newer request for the same key. Scene consumers still
    // use TourScope; this is the independent lifetime of the shared cache.
    const CityAssetCache = {
      _waiters: new WeakMap(),
      request(cache, key, start, dispose) {
        if (cache.templates[key]) return Promise.resolve();
        let pending = cache.pending[key];
        if (!pending) {
          let resolve;
          pending = new Promise((r) => { resolve = r; });
          // Publish before invoking even a synchronous loader/error callback.
          cache.pending[key] = pending;
          this._waiters.set(pending, resolve);
          const finish = (asset, prepare = (v) => v) => {
            if (cache.pending[key] !== pending) {
              if (asset) dispose(asset);
            } else {
              delete cache.pending[key];
              if (asset) {
                try { cache.templates[key] = prepare(asset); }
                catch (err) { dispose(asset); }
              }
            }
            this._waiters.delete(pending);
            resolve();
          };
          try { start(finish); } catch (err) { finish(null); }
        }
        return pending;
      },
      ensureModel(vault, key, url, prepare, timeoutMs) {
        if (vault.templates[key] || !THREE.GLTFLoader) return Promise.resolve();
        const pending = this.request(vault, key, (finish) => {
          if (!vault._loader) vault._loader = new THREE.GLTFLoader();
          vault._loader.load(url, (gltf) => finish(gltf && gltf.scene, prepare), undefined, () => finish(null));
        }, disposeCityObjects);
        return Promise.race([pending, new Promise((r) => setTimeout(r, timeoutMs || 6000))]);
      },
      keepOnly(cache, keys, dispose, pagePending = []) {
        const keep = new Set(keys || []), page = new Set(pagePending);
        for (const key of Object.keys(cache.pending)) {
          if (keep.has(key) || page.has(key)) continue;
          const pending = cache.pending[key];
          delete cache.pending[key];
          const resolve = this._waiters.get(pending);
          this._waiters.delete(pending);
          if (resolve) resolve();   // release old consumers even if the loader never answers
        }
        for (const key of Object.keys(cache.templates)) {
          if (keep.has(key)) continue;
          dispose(cache.templates[key]);
          delete cache.templates[key];
        }
      }
    };

    const MonsterModelVault = {
      // len: chassis-local length (front +Z). y0: bottom height. wheelZ: wheel-well centres. wheelX: half track.
      // rotY: turn applied so the model's front faces +Z (Meshy usually exports front = -X).
      models: {
        nyc_bull: { file: 'nyc_bull.glb', len: 5.6, y0: 0.18, wheelZ: [1.68, -1.68], wheelX: 1.22, wRad: 0.67 },
        london_siege: { file: 'london_siege.glb', len: 6.6, y0: 0.12, wheelZ: [1.52, -1.81], wheelX: 1.18, wRad: 0.66 },
        busan_shark: { file: 'busan_shark.glb', len: 5.6, y0: 0.05, wheelZ: [1.06, -1.12], wheelX: 1.05, wRad: 0.59 },
        cape_rhino: { file: 'cape_rhino.glb', len: 5.6, y0: 0.08, wheelZ: [1.62, -1.23], wheelX: 1.25, wRad: 0.59 },
        dubai_falcon: { file: 'dubai_falcon.glb', len: 6.2, y0: 0.05, wheelZ: [1.24, -1.33], wheelX: 1.4, wRad: 0.62 },
        joseon_hwacha: { file: 'joseon_hwacha.glb', len: 5.6, y0: 0.02, wheelZ: [0.81, -1.54], wheelX: 1.08, wRad: 0.56 },
        rio_dragon: { file: 'rio_dragon.glb', len: 5.6, y0: 0.05, wheelZ: [1.23, -1.79], wheelX: 1.08, wRad: 0.5 },
        rome_scythe: { file: 'rome_scythe.glb', len: 5.4, y0: 0.02, wheelZ: [1.78, -1.43], wheelX: 1.7, wRad: 0.59 },
        sg_merlion: { file: 'sg_merlion.glb', len: 6.8, y0: 0.05, wheelZ: [2.04, -1.22], wheelX: 0.8, wRad: 0.5 },
        shanghai_dragon: { file: 'shanghai_dragon.glb', len: 5.8, y0: 0.05, wheelZ: [1.51, -1.51], wheelX: 0.97, wRad: 0.5 },
        sydney_roo: { file: 'sydney_roo.glb', len: 5.4, y0: 0.08, wheelZ: [1.73, -0.92], wheelX: 1.06, wRad: 0.54 },
        tokyo_mecha: { file: 'tokyo_mecha.glb', len: 5.2, y0: 0.05, wheelZ: [1.35, -1.56], wheelX: 1.2, wRad: 0.52 },
        sf_crawler: { file: 'sf_crawler.glb', len: 5.4, y0: 0.05, wheelZ: [1.24, -0.81], wheelX: 1.5, wRad: 0.59, rotY: 0 },
        cairo_scarab: { file: 'cairo_scarab.glb', len: 5.6, y0: 0.85, rotY: 0 },
        paris_clockwork: { file: 'paris_clockwork.glb', len: 5.2, y0: 0.9, rotY: 0 },
        tongyeong_turtle: { file: 'tongyeong_turtle.glb', len: 6.0, y0: 0.85, rotY: 0 },
        antarctic_titan: { file: 'antarctic_titan.glb', len: 5.0, height: 6.0, y0: 0.02, rotY: 0 },   // upright biped on its own legs (no walker legs)
        titan_core: { file: 'titan_core.glb', len: 4.6, y0: 0.02 },   // the Titan's heart, the final duel's second form
        player_car: { file: 'player_car.glb', len: 3.8, y0: 0.06 },
        mount_bike: { file: 'mount_bike.glb', len: 1.75, y0: 0.5 },
        mount_hippo: { file: 'mount_hippo.glb', len: 2.8, y0: 0.35, rotY: 0 },
        mount_dino: { file: 'mount_dino.glb', len: 3.7, y0: 1.2, rotY: 0, zOff: -0.55 },
        // One leg each; the gait pivots carry a copy per leg (y0 is the sole, measured from the pivot).
        leg_hippo: { file: 'leg_hippo.glb', height: 0.98, y0: -0.76, rotY: 0 },
        leg_dino: { file: 'leg_dino.glb', height: 2.42, y0: -2.14, rotY: 0, zOff: 0.06 },
        hero: { file: 'hero.glb', height: 1.5, y0: 0, rotY: 0, zOff: -0.04 }
      },
      templates: {},
      pending: {},
      _loader: null,
      init() {},   // models load per city (ensure), so nothing is fetched at boot
      // Loads one theme's model; resolves when it is ready, failed, or after timeoutMs.
      ensure(theme, timeoutMs) {
        const cfg = this.models[theme];
        if (!cfg) return Promise.resolve();
        return CityAssetCache.ensureModel(this, theme, './assets/monsters/' + cfg.file,
          (scene) => this._normalize(scene, cfg), timeoutMs);
      },
      ensureMany(themes, timeoutMs) {
        return Promise.all((themes || []).filter(Boolean).map((t) => this.ensure(t, timeoutMs)));
      },
      // Keeps memory flat on phones: only the models still needed stay cached.
      keepOnly(themes) {
        // The title's rider/mount upgrades can still be loading at the first
        // dive. Their in-flight consumers belong to the page, not that city.
        CityAssetCache.keepOnly(this, themes, disposeCityObjects, ['hero', 'player_car', 'mount_bike', 'mount_hippo', 'mount_dino', 'leg_hippo', 'leg_dino']);
      },
      _normalize(inner, cfg) {
        inner.rotation.y = cfg.rotY != null ? cfg.rotY : Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(inner);
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(holder);
        const sz = new THREE.Vector3(); box.getSize(sz);
        inner.scale.setScalar(cfg.height ? cfg.height / Math.max(0.001, sz.y) : cfg.len / Math.max(0.001, sz.z, sz.x));
        holder.updateMatrixWorld(true);
        box.setFromObject(holder);
        inner.position.set(-(box.min.x + box.max.x) / 2, cfg.y0 - box.min.y, -(box.min.z + box.max.z) / 2 + (cfg.zOff || 0));
        holder.updateMatrixWorld(true);
        box.setFromObject(holder);
        inner.traverse((ch) => {
          if (ch.isMesh) {
            ch.castShadow = true;
            if (ch.material) { ch.material.side = THREE.FrontSide; ch.material.envMapIntensity = 0.9; }
          }
        });
        holder.userData.top = box.max.y;
        holder.userData.width = box.max.x - box.min.x;
        return holder;
      },
      // Each instance gets its own geometry and materials so collision crumpling and wear stay
      // on that monster (and the template stays pristine for the next stage).
      get(theme) {
        const t = this.templates[theme];
        if (!t) return null;
        const mesh = t.clone();
        const meshes = [];
        const unit = t.children[0] ? t.children[0].scale.x : 1;
        mesh.traverse((o) => {
          if (!o.isMesh) return;
          const g = o.geometry.clone();
          // glTF buffers are often interleaved; crumpling needs plain per-attribute arrays.
          Object.keys(g.attributes).forEach((k) => {
            const a = g.attributes[k];
            if (!a.isInterleavedBufferAttribute) return;
            const arr = new Float32Array(a.count * a.itemSize);
            for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent ? a.getComponent(i, c) : [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)][c];
            g.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
          });
          o.geometry = g;
          o.geometry.userData.origPos = new Float32Array(o.geometry.attributes.position.array);
          o.material = o.material.clone();
          o.userData_origRough = o.material.roughness;
          o.userData.deformUnit = unit;
          meshes.push(o);
        });
        return { mesh, meshes, cfg: this.models[theme], top: t.userData.top, width: t.userData.width };
      }
    };

    // =========================================================================
    // 5B. KAYKIT GLTF VAULT + KENNEY 3D KITS + SCENIC BRIDGES, PIERS & BOATS!
    // =========================================================================
    const KayKitAssetVault = {
      buildingTemplates: [],
      vehicleTemplates: [],
      initialized: false,

      async init() {
        if (this.initialized || !THREE.GLTFLoader) return;
        this.initialized = true;
        // KayKit City Builder Bits (CC0, Kay Lousberg), bundled in assets/kaykit so the game never
        // depends on a third-party CDN at runtime.
        try {
          const loader = new THREE.GLTFLoader();
          const bPaths = ['building_A', 'building_B', 'building_C', 'building_D', 'building_E', 'building_F'].map((n) => n + '.gltf');
          const vPaths = ['car_hatchback', 'car_police', 'car_sedan', 'car_stationwagon', 'car_taxi'].map((n) => n + '.gltf');
          const loadModel = (relPath, bucket, targetHeight) => {
            const url = `./assets/kaykit/${relPath}`;
            loader.load(url, (gltf) => {
              if (!gltf || !gltf.scene) return;
              const root = gltf.scene;
              const box = new THREE.Box3().setFromObject(root);
              const sz = new THREE.Vector3(); box.getSize(sz);
              if (sz.y > 0.01) root.scale.setScalar(targetHeight / sz.y);
              root.traverse((ch) => { if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; } });
              bucket.push(root);
            }, undefined, () => {});
          };
          bPaths.forEach((p, idx) => loadModel(p, this.buildingTemplates, 24 + idx * 6));
          vPaths.forEach((p) => loadModel(p, this.vehicleTemplates, 1.85));
        } catch (err) {}
      }
    };

    const KenneyKayKitFactory = {
      makeSuburbanHouse(w, d, seed) {
        const grp = new THREE.Group();
        const wallColors = [0xfef3c7, 0xe0f2fe, 0xfce7f3, 0xdcfce7, 0xf8fafc];
        const roofColors = [0xea580c, 0x0284c7, 0xbe123c, 0x0f766e, 0x475569];
        const wallMat = new THREE.MeshStandardMaterial({ color: wallColors[seed % wallColors.length], roughness: 0.65 });
        const roofMat = new THREE.MeshStandardMaterial({ color: roofColors[seed % roofColors.length], roughness: 0.55 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.4 });
        const stories = (seed % 2) + 1;
        const hBody = stories === 2 ? 7.4 : 4.8;
        const hw = Math.min(13, w * 0.68), hd = Math.min(12, d * 0.68);

        const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hBody, hd), wallMat);
        body.position.y = hBody * 0.5; body.castShadow = true; body.receiveShadow = true;
        grp.add(body);

        const roofH = 3.4;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(hw, hd) * 0.58, roofH, 4), roofMat);
        roof.rotation.y = Math.PI / 4; roof.position.y = hBody + roofH * 0.5 - 0.1; roof.castShadow = true;
        grp.add(roof);

        const chim = new THREE.Mesh(new THREE.BoxGeometry(1.1, roofH + 1.4, 1.1), new THREE.MeshStandardMaterial({ color: 0x9a3412 }));
        chim.position.set(hw * 0.28, hBody + roofH * 0.45, -hd * 0.18);
        const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.48, 0.26, 2.2), roofMat);
        porchRoof.position.set(0, 3.0, hd * 0.5 + 0.9);
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.15), new THREE.MeshStandardMaterial({ color: 0x7c2d12 }));
        door.position.set(0, 1.15, hd * 0.5 + 0.05);
        grp.add(chim, porchRoof, door);

        [-hw * 0.28, hw * 0.28].forEach((wx) => {
          const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 0.16), trimMat);
          winFrame.position.set(wx, stories === 2 ? 5.2 : 2.5, hd * 0.5 + 0.04);
          const winGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.18), glassMat);
          winGlass.position.copy(winFrame.position);
          grp.add(winFrame, winGlass);
        });

        const hedge = new THREE.Mesh(new THREE.BoxGeometry(hw + 2.4, 0.95, 0.85), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.8 }));
        hedge.position.set(0, 0.48, hd * 0.5 + 2.4);
        grp.add(hedge);
        return grp;
      },

      makeCommercialBuilding(w, d, h, seed) {
        if (KayKitAssetVault.buildingTemplates.length > 0 && seed % 3 === 0) {
          const model = KayKitAssetVault.buildingTemplates[seed % KayKitAssetVault.buildingTemplates.length].clone();
          // A template has its own footprint; fit it to the reserved lot without mutating the vault.
          const bounds = new THREE.Box3().setFromObject(model);
          const size = bounds.getSize(new THREE.Vector3());
          if (!bounds.isEmpty() && size.x > 0 && size.z > 0) {
            const center = bounds.getCenter(new THREE.Vector3());
            model.position.x -= center.x;
            model.position.z -= center.z;
            const fitted = new THREE.Group();
            fitted.add(model);
            fitted.scale.setScalar(Math.min(1, w / size.x, d / size.z));
            return fitted;
          }
        }
        const grp = new THREE.Group();
        const facTex = h > 36 ? Tex.glassTower : (seed % 2 === 0 ? Tex.aptBlock : Tex.euroStone);
        const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
        const darkMetal = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.45, roughness: 0.4 });
        const awningCols = [0xef4444, 0x10b981, 0x0284c7, 0xf59e0b, 0xec4899];

        const tier1H = h * 0.78;
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(w, tier1H, d), [
          new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.34 }),
          new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.34 }),
          roofTrimMat, darkMetal,
          new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.34 }),
          new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.34 })
        ]);
        b1.position.y = tier1H * 0.5; b1.castShadow = true; b1.receiveShadow = true;
        grp.add(b1);

        const tier2H = h * 0.22;
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, tier2H, d * 0.76), new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.30, metalness: 0.25 }));
        b2.position.y = tier1H + tier2H * 0.5; b2.castShadow = true;
        grp.add(b2);

        const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.65, d + 0.9), roofTrimMat); cornice.position.y = tier1H;
        const hvac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, 2.2, d * 0.28), darkMetal); hvac.position.set(w * 0.14, h + 1.1, 0);
        grp.add(cornice, hvac);
        if (h > 44) {
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 9.5, 8), darkMetal); spire.position.set(0, h + 4.75, 0);
          grp.add(spire);
        }

        const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.55, 2.1), new THREE.MeshStandardMaterial({ color: awningCols[seed % awningCols.length], roughness: 0.45 }));
        awning.position.set(0, 3.6, d * 0.5 + 0.9); awning.rotation.x = 0.22;
        grp.add(awning);
        return grp;
      },

      makeTrafficLightPole() {
        const grp = new THREE.Group();
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.4, 8), poleMat); post.position.y = 2.7; post.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.14), poleMat); arm.position.set(-1.3, 5.1, 0);
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 0.28), new THREE.MeshStandardMaterial({ color: 0x0f172a })); box.position.set(-2.1, 5.1, 0);
        const cols = [0xef4444, 0xfacc15, 0x22c55e];
        [-0.34, 0, 0.34].forEach((lx, idx) => {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: cols[idx] }));
          lamp.position.set(-2.1 + lx, 5.1, 0.14); grp.add(lamp);
        });
        grp.add(post, arm, box);
        return grp;
      },

      makeJumpableRoadblockHurdle(widthM) {
        const grp = new THREE.Group();
        const w = widthM || 4.4;
        const legMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 0.24), new THREE.MeshStandardMaterial({ map: Tex.hurdleStripe, roughness: 0.35 }));
        rail.position.y = 0.68; rail.castShadow = true;
        [-w * 0.42, w * 0.42].forEach((lx) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 0.56), legMat); leg.position.set(lx, 0.43, 0);
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf97316 })); beacon.position.set(lx, 0.96, 0);
          grp.add(leg, beacon);
        });
        grp.add(rail);
        return grp;
      },

      // trim: how far the railings stop short of each end ({ minZ, maxZ } in metres, local z),
      // so they never stand across the road that meets the bridge there.
      makeCableStayedBridgePylons(bridgeLen, halfW, isGoldenGate, trim) {
        const grp = new THREE.Group();
        const pylonMat = new THREE.MeshStandardMaterial({ color: isGoldenGate ? 0xea580c : 0xf8fafc, roughness: 0.35, metalness: 0.32 });
        const cableMat = new THREE.MeshBasicMaterial({ color: isGoldenGate ? 0xf97316 : 0xe2e8f0 });
        const railMat = new THREE.MeshStandardMaterial({ color: isGoldenGate ? 0xdc2626 : 0x38bdf8, metalness: 0.5, roughness: 0.3 });

        const cutMin = Math.max(0, (trim && trim.minZ) || 0), cutMax = Math.max(0, (trim && trim.maxZ) || 0);
        const railLen = Math.max(1, bridgeLen - cutMin - cutMax), railZ = (cutMin - cutMax) * 0.5;
        [-halfW - 0.8, halfW + 0.8].forEach((rx) => {
          const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, railLen), railMat);
          rBar.position.set(rx, 0.55, railZ);
          rBar.userData.bridgeRail = true; rBar.userData.solidProp = true;
          grp.add(rBar);
        });

        [-bridgeLen * 0.22, bridgeLen * 0.22].forEach((pz) => {
          [-halfW - 1.2, halfW + 1.2].forEach((px) => {
            const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 38, 1.8), pylonMat);
            tower.position.set(px, 19, pz); tower.userData.solidProp = true;
            tower.castShadow = true;
            grp.add(tower);

            [-28, -16, 16, 28].forEach((czOff) => {
              const pTop = new THREE.Vector3(px, 34, pz);
              const pDeck = new THREE.Vector3(px * 0.94, 1.1, pz + czOff);
              const len = pTop.distanceTo(pDeck);
              const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 6), cableMat);
              cable.position.copy(pTop).add(pDeck).multiplyScalar(0.5);
              cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pDeck.clone().sub(pTop).normalize());
              grp.add(cable);
            });
          });
          const crossBeam = new THREE.Mesh(new THREE.BoxGeometry((halfW + 1.5) * 2, 1.8, 1.6), pylonMat);
          crossBeam.position.set(0, 29, pz);
          grp.add(crossBeam);
          if (isGoldenGate) {
            // Iconic Art Deco multi-tier Golden Gate cross-struts!
            [16, 23, 35].forEach((by) => {
              const strut = new THREE.Mesh(new THREE.BoxGeometry((halfW + 1.5) * 2, 1.35, 1.4), pylonMat);
              strut.position.set(0, by, pz);
              grp.add(strut);
            });
          }
        });
        return grp;
      },

      // Authentic European Articulated Tram / San Francisco Cable Car (`유럽 트램 & 샌프란시스코 전차`)!
      makeStreetTram3D(isSfCableCar, seed) {
        const grp = new THREE.Group();
        const bodyPrimary = makeGlossyMat(isSfCableCar ? 0xb91c1c : (seed % 2 === 0 ? 0x047857 : 0x1d4ed8));
        const creamTrim = makeGlossyMat(0xfef3c7);
        const roofDark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.78 });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.82, roughness: 0.2 });

        const lenZ = isSfCableCar ? 9.2 : 12.6;
        const skirt = new THREE.Mesh(makeDeformableBoxGeo(2.52, 1.15, lenZ, 4, 2, 8), bodyPrimary);
        skirt.position.y = 0.88; skirt.castShadow = true;
        const upperCream = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.35, lenZ - 0.3), creamTrim);
        upperCream.position.y = 2.08; upperCream.castShadow = true;
        const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.96, lenZ - 0.9), glassMat);
        winBand.position.y = 2.12;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.28, lenZ - 0.2), roofDark);
        roof.position.y = 2.88;

        // Overhead Diamond Pantograph (`트램 팬터그래프 집전장치`)
        const panto = new THREE.Group();
        panto.position.set(0, 3.02, 0);
        const pBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.4), roofDark);
        const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), steelMat); arm1.position.set(0, 0.55, -0.35); arm1.rotation.x = 0.48;
        const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), steelMat); arm2.position.set(0, 0.55, 0.35); arm2.rotation.x = -0.48;
        const bow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.14), steelMat); bow.position.set(0, 1.18, 0);
        panto.add(pBase, arm1, arm2, bow);

        // Glowing Destination Headboard + Twin Brass Headlights
        [-1, 1].forEach((endSign) => {
          const zEnd = endSign * (lenZ * 0.5 + 0.03);
          const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.10, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
          hl.position.set(0, 1.05, zEnd);
          const destBoard = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.28, 0.08), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
          destBoard.position.set(0, 2.66, zEnd);
          grp.add(hl, destBoard);
        });

        const wheels = [];
        const wGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12).rotateZ(Math.PI / 2);
        [-lenZ * 0.34, -lenZ * 0.16, lenZ * 0.16, lenZ * 0.34].forEach((wz) => {
          [-1.08, 1.08].forEach((wx) => {
            const w = new THREE.Mesh(wGeo, steelMat);
            w.position.set(wx, 0.34, wz);
            grp.add(w);
            wheels.push(w);
          });
        });

        grp.add(skirt, upperCream, winBand, roof, panto);
        grp.userData = { deformMeshes: [skirt], wheels, crumpleCount: 0 };
        return grp;
      },

      // Narrow Shortcut Alley Entrance Bollard Gate (`자전거 전용 작은 길목 게이트`)!
      makeNarrowShortcutGate() {
        const grp = new THREE.Group();
        const postMat = new THREE.MeshStandardMaterial({ map: Tex.hurdleStripe, roughness: 0.35 });
        const archMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, metalness: 0.4, roughness: 0.35 });
        // Outer posts + inner width-limiting bollards (`±1.30m` clear gap -> small mounts pass, wide cars clang!)
        [-2.35, -1.30, 1.30, 2.35].forEach((bx, idx) => {
          const h = (idx === 0 || idx === 3) ? 3.8 : 1.25;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, h, 10), idx === 0 || idx === 3 ? archMat : postMat);
          post.position.set(bx, h * 0.5, 0);
          post.castShadow = true;
          grp.add(post);
          if (idx === 1 || idx === 2) {
            const cap = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 10), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
            cap.position.set(bx, h + 0.1, 0);
            grp.add(cap);
          }
        });
        const beam = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.55, 0.28), archMat);
        beam.position.set(0, 3.85, 0);
        grp.add(beam);
        return grp;
      },

      // 4 Collectible 3D Power-Up Items: `warp` (🌟 무적 광속), `boost` (⚡ 가속), `time` (⏳ 시간), `heart` (❤️ 하트)!
      makePowerupItem3D(kind) {
        const grp = new THREE.Group();
        const baseRing = new THREE.Mesh(
          new THREE.RingGeometry(1.75, 2.75, 28).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false, fog: false })
        );
        baseRing.position.y = 0.08;
        const lightBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.85, 12.0, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false })
        );
        lightBeam.position.y = 6.0;
        grp.add(baseRing, lightBeam);

        const core = new THREE.Group();
        core.position.y = 2.15;
        const crateMat = new THREE.MeshStandardMaterial({
          map: Tex.mysteryBoxFace || null,
          color: 0xffffff,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.42,
          metalness: 0.25,
          roughness: 0.22
        });
        const crate = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.35, 2.35), crateMat);
        crate.rotation.set(0.22, 0.45, 0.18);
        const orbitCyan = new THREE.Mesh(
          new THREE.TorusGeometry(1.92, 0.10, 8, 26),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false })
        );
        orbitCyan.rotation.x = 0.85;
        const orbitPink = new THREE.Mesh(
          new THREE.TorusGeometry(1.92, 0.10, 8, 26),
          new THREE.MeshBasicMaterial({ color: 0xe879f9, fog: false })
        );
        orbitPink.rotation.y = 0.85;
        core.add(crate, orbitCyan, orbitPink);
        grp.add(core);
        grp.userData = { core, baseRing, crate };
        return grp;
      },

      makeWatercraft(isFerry, seed) {
        const grp = new THREE.Group();
        const hullWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
        const stripeCols = [0x0284c7, 0xef4444, 0x10b981, 0xf59e0b];
        const accentMat = new THREE.MeshStandardMaterial({ color: stripeCols[seed % stripeCols.length], roughness: 0.3 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.6 });

        if (isFerry) {
          const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 24.0), hullWhite); hull.position.y = 0.8;
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.55, 24.2), accentMat); stripe.position.y = 1.4;
          const deck1 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.0, 17.5), glassMat); deck1.position.set(0, 2.8, -0.5);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.35, 18.0), hullWhite); roof.position.set(0, 3.9, -0.5);
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.4, 3.6), hullWhite); bridge.position.set(0, 4.7, 5.2);
          grp.add(hull, stripe, deck1, roof, bridge);
        } else {
          const hull = new THREE.Mesh(new THREE.ConeGeometry(2.2, 10.5, 4).rotateX(Math.PI / 2), hullWhite);
          hull.scale.set(1.0, 0.55, 1.0); hull.position.y = 0.5;
          const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 3.8), accentMat); cabin.position.set(0, 1.2, -0.5);
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 13.5, 8), hullWhite); mast.position.set(0, 7.2, 0.5);
          const sailGeo = new THREE.BufferGeometry();
          const verts = new Float32Array([0, 13.4, 0.5,  0, 2.2, 0.5,  0, 2.6, -4.4]);
          sailGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
          sailGeo.computeVertexNormals();
          const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.4 }));
          grp.add(hull, cabin, mast, sail);
        }
        return grp;
      },

      makeMarinaPierAndParasols() {
        const grp = new THREE.Group();
        const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78 });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.38, 28), woodMat);
        deck.position.set(0, 0.45, 0); deck.receiveShadow = true;
        grp.add(deck);
        for (let z = -12; z <= 12; z += 6) {
          [-3.1, 3.1].forEach((x) => {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 2.8, 8), woodMat);
            post.position.set(x, -0.4, z); grp.add(post);
          });
        }
        const pCols = [0xf43f5e, 0x0ea5e9, 0xfacc15];
        [-8, 0, 8].forEach((z, idx) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
          pole.position.set(idx % 2 === 0 ? -2.0 : 2.0, 1.8, z);
          const umb = new THREE.Mesh(new THREE.ConeGeometry(1.85, 0.75, 10), new THREE.MeshStandardMaterial({ color: pCols[idx % 3], roughness: 0.5 }));
          umb.position.set(pole.position.x, 3.1, z);
          grp.add(pole, umb);
        });
        return grp;
      }
    };

    // =========================================================================
    // 6. 3D INTERACTIVE EARTH GLOBE
    // =========================================================================
    let globeGroup, earthSphereMesh, pinMeshes = [];

    function latLonToSphereVec3(lat, lon, radius) {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lon + 180) * (Math.PI / 180);
      return new THREE.Vector3(
        -radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      );
    }

    function sphereVec3ToLatLon(localPt, radius) {
      const clampedY = Math.max(-1, Math.min(1, localPt.y / radius));
      const lat = 90 - Math.acos(clampedY) * (180 / Math.PI);
      let lon = Math.atan2(localPt.z, -localPt.x) * (180 / Math.PI) - 180;
      if (lon < -180) lon += 360;
      if (lon > 180) lon -= 360;
      return { lat, lon };
    }

    function createEarthGlobeScene() {
      globeGroup = new THREE.Group();
      const starPos = new Float32Array(900 * 3);
      for (let i = 0; i < 900; i++) {
        const r = 240 + Math.random() * 260, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        starPos[i * 3 + 1] = r * Math.cos(ph);
        starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
      globeGroup.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe0f2fe, size: 1.15 })));

      const earthCanvas = document.createElement('canvas');
      earthCanvas.width = 1024; earthCanvas.height = 512;
      const eCtx = earthCanvas.getContext('2d');
      function drawEarthBase(skipFallbackContinents) {
        const oceanG = eCtx.createLinearGradient(0, 0, 0, 512);
        oceanG.addColorStop(0, '#075985'); oceanG.addColorStop(0.5, '#0369a1'); oceanG.addColorStop(1, '#075985');
        eCtx.fillStyle = oceanG; eCtx.fillRect(0, 0, 1024, 512);
        eCtx.strokeStyle = 'rgba(186, 230, 253, 0.16)'; eCtx.lineWidth = 1;
        for (let x = 0; x <= 1024; x += 64) { eCtx.beginPath(); eCtx.moveTo(x, 0); eCtx.lineTo(x, 512); eCtx.stroke(); }
        for (let y = 0; y <= 512; y += 64) { eCtx.beginPath(); eCtx.moveTo(0, y); eCtx.lineTo(1024, y); eCtx.stroke(); }
        if (!skipFallbackContinents) {
          // Instant crisp emerald continents visible on Frame 1 before topojson resolves!
          const continents = [
            // Eurasia + Korea/Japan
            [[-10,36],[0,44],[12,55],[30,68],[75,72],[135,66],[168,62],[142,44],[130,35],[126,37],[121,30],[108,18],[98,12],[78,8],[68,24],[48,14],[35,32],[24,38],[12,38]],
            [[130,31],[136,35],[141,41],[140,36],[133,32]],
            // Africa
            [[-17,15],[-6,35],[11,37],[32,31],[50,12],[41,-12],[34,-26],[19,-34],[14,-22],[9,4],[-8,5]],
            // North America
            [[-165,64],[-130,70],[-82,68],[-56,50],[-75,35],[-81,25],[-96,19],[-105,20],[-118,34],[-124,48],[-148,60]],
            // South America
            [[-80,10],[-62,10],[-35,-6],[-42,-23],[-58,-38],[-68,-54],[-74,-46],[-71,-18],[-80,-4]],
            // Australia
            [[114,-22],[132,-12],[152,-26],[146,-38],[130,-33],[115,-34]]
          ];
          eCtx.fillStyle = '#34d399';
          eCtx.strokeStyle = '#a7f3d0';
          eCtx.lineWidth = 2.0;
          continents.forEach((poly) => {
            eCtx.beginPath();
            poly.forEach(([lon, lat], i) => {
              const px = ((lon + 180) / 360) * 1024, py = ((90 - lat) / 180) * 512;
              if (i === 0) eCtx.moveTo(px, py); else eCtx.lineTo(px, py);
            });
            eCtx.closePath(); eCtx.fill(); eCtx.stroke();
          });
        }
      }
      drawEarthBase(false);
      const earthTex = new THREE.CanvasTexture(earthCanvas);

      (async () => {
        try {
          // Bundled copy first (offline / app store builds), CDN as fallback.
          const res = await fetch('./vendor/land-110m.json');
          if (!res.ok) return;
          const topo = await res.json();
          const scale = topo.transform.scale, translate = topo.transform.translate;
          const decodedArcs = topo.arcs.map((arc) => {
            let x = 0, y = 0;
            return arc.map((pt) => { x += pt[0]; y += pt[1]; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; });
          });
          drawEarthBase(true);
          eCtx.fillStyle = '#34d399'; eCtx.strokeStyle = '#a7f3d0'; eCtx.lineWidth = 1.2;
          function drawRing(arcIndices) {
            eCtx.beginPath(); let first = true;
            arcIndices.forEach((idx) => {
              const pts = idx >= 0 ? decodedArcs[idx] : decodedArcs[~idx].slice().reverse();
              pts.forEach(([lon, lat]) => {
                const px = ((lon + 180) / 360) * 1024, py = ((90 - lat) / 180) * 512;
                if (first) { eCtx.moveTo(px, py); first = false; } else eCtx.lineTo(px, py);
              });
            });
            eCtx.closePath(); eCtx.fill(); eCtx.stroke();
          }
          const geoms = topo.objects.land.type === 'GeometryCollection' ? topo.objects.land.geometries : [topo.objects.land];
          geoms.forEach((g) => {
            if (g.type === 'Polygon') g.arcs.forEach(drawRing);
            else if (g.type === 'MultiPolygon') g.arcs.forEach((poly) => poly.forEach(drawRing));
          });
          earthTex.needsUpdate = true;
        } catch (err) {}
      })();

      earthSphereMesh = new THREE.Mesh(new THREE.SphereGeometry(22, 56, 40), new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.52, metalness: 0.08 }));
      globeGroup.add(earthSphereMesh);
      // Fresnel atmosphere: thin bright limb that fades into space, plus a slow cloud shell.
      const atmoMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(0x5ec8ff) }, uSun: { value: new THREE.Vector3(0.6, 0.35, 0.72).normalize() } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(vN, vV)); float rim = pow(smoothstep(0.0, 1.0, 1.0 - f), 3.0); gl_FragColor = vec4(uColor * rim * 1.35, rim); }'
      });
      const atmo = new THREE.Mesh(new THREE.SphereGeometry(24.6, 64, 40), atmoMat);
      globeGroup.userData.atmoMat = atmoMat;
      globeGroup.add(atmo);
      const innerGlow = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(0x7dd3fc) } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - max(dot(vN, vV), 0.0); gl_FragColor = vec4(uColor * pow(f, 2.6) * 0.85, 1.0); }'
      });
      globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(22.06, 64, 40), innerGlow));
      {
        const cc = document.createElement('canvas'); cc.width = 1024; cc.height = 512;
        const cx = cc.getContext('2d');
        cx.clearRect(0, 0, 1024, 512);
        let seed = 7;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 260; i++) {
          const x = rnd() * 1024, y = 60 + rnd() * 392, rw = 18 + rnd() * 70, rh = 6 + rnd() * 16;
          const g = cx.createRadialGradient(x, y, 1, x, y, rw);
          g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          cx.fillStyle = g;
          cx.save(); cx.translate(x, y); cx.scale(1, rh / rw); cx.beginPath(); cx.arc(0, 0, rw, 0, Math.PI * 2); cx.fill(); cx.restore();
        }
        const cloudTex = new THREE.CanvasTexture(cc);
        const clouds = new THREE.Mesh(new THREE.SphereGeometry(22.45, 56, 40), new THREE.MeshStandardMaterial({ map: cloudTex, transparent: true, depthWrite: false, roughness: 1, metalness: 0, opacity: 0.85 }));
        clouds.userData.isGlobeClouds = true;
        globeGroup.add(clouds);
        globeGroup.userData.cloudShell = clouds;
      }

      pinMeshes = [];
      const chromeStemMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.85, roughness: 0.18 });
      const collarMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });

      GLOBE_CITIES.forEach((city, idx) => {
        const pinGrp = new THREE.Group();
        const surfPos = latLonToSphereVec3(city.lat, city.lon, 22.0);
        const normal = surfPos.clone().normalize();

        // 3D Arcade Lever Base Collar + Chrome Shaft + Emissive Lever Knob!
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.24, 16), collarMat);
        collar.position.y = 0.12;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.05, 12), chromeStemMat);
        stem.position.y = 1.08;
        const headMat = new THREE.MeshStandardMaterial({
          color: idx === 0 ? 0xfef08a : 0xf43f5e,
          emissive: idx === 0 ? 0xfacc15 : 0x881337,
          emissiveIntensity: idx === 0 ? 0.95 : 0.25,
          roughness: 0.18,
          metalness: 0.15
        });
        const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 16), headMat);
        headMesh.position.y = 2.22;

        // Shaft and knob hang off a pivot at the collar so a cleared city's lever can be thrown down.
        const leverPivot = new THREE.Group(); leverPivot.position.y = 0.24;
        stem.position.y -= 0.24; headMesh.position.y -= 0.24;
        leverPivot.add(stem, headMesh);
        pinGrp.add(collar, leverPivot);
        pinGrp.position.copy(surfPos);
        pinGrp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        pinGrp.userData = { cityIndex: idx, headMesh, headMat, stem, leverPivot };
        earthSphereMesh.add(pinGrp);
        pinMeshes.push(pinGrp);
      });

      // Selected Lever Light Effect + Translucent Halo Circle (`선택된 레버 광원 + 투명한 원`)!
      const selectorAura = new THREE.Group();
      const transCircle = new THREE.Mesh(
        new THREE.CircleGeometry(2.75, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false })
      );
      transCircle.position.y = 0.09;

      const rimRing = new THREE.Mesh(
        new THREE.RingGeometry(2.55, 2.88, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
      );
      rimRing.position.y = 0.11;

      const pulseRing = new THREE.Mesh(
        new THREE.RingGeometry(1.4, 1.72, 36).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
      );
      pulseRing.position.y = 0.12;

      const leverGlowSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: Tex.sunCorona, color: 0xfef08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      leverGlowSprite.scale.set(4.6, 4.6, 1);
      leverGlowSprite.position.y = 2.25;

      const leverPointLight = new THREE.PointLight(0xfde047, 2.2, 13.5);
      leverPointLight.position.set(0, 2.8, 0);

      selectorAura.add(transCircle, rimRing, pulseRing, leverGlowSprite, leverPointLight);
      selectorAura.userData = { transCircle, rimRing, pulseRing, leverGlowSprite, popPhase: 0 };
      earthSphereMesh.add(selectorAura);
      globeGroup.userData.selectorAura = selectorAura;

      const customPin = new THREE.Group();
      const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.05, 12), chromeStemMat); cStem.position.y = 1.08;
      const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.74, 16, 16), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.9 })); cHead.position.y = 2.22;
      customPin.add(cStem, cHead);
      customPin.visible = false;
      earthSphereMesh.add(customPin);
      globeGroup.userData.customPin = customPin;
    }

    // =========================================================================
    // 7. SINGLE CUTEST PINK MASCOT (`핑크 콩콩이`) WITH HEART-LOSS DAMAGE VISUALS!
    //    (Band-Aids `🩹`, Crooked Ear Horns, `>﹏<` Hurt Face, 3D Dizzy Stars `💫`!)
    // =========================================================================
    const allRiderRoots = [];

    function makeGlossyMat(hex, faceMap) {
      const Cls = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
      const cfg = { color: faceMap ? 0xffffff : hex, map: faceMap || null, roughness: 0.20, metalness: 0.05 };
      if (THREE.MeshPhysicalMaterial) { cfg.clearcoat = 0.90; cfg.clearcoatRoughness = 0.10; }
      return new Cls(cfg);
    }

    function buildSinglePinkMascot() {
      const g = new THREE.Group();
      const creamGloss = makeGlossyMat(0xfffbeb);
      const innerEarMat = makeGlossyMat(0xfed7aa);
      const pinkFaceMat = makeGlossyMat(0xffffff, Tex.facePinkbean);
      const pinkPlainMat = makeGlossyMat(0x38bdf8);
      const goggleFrameMat = makeGlossyMat(0xfacc15);
      const strapMat = makeGlossyMat(0x1e293b);
      const goggleLensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.75, roughness: 0.12 });

      // Chubby pear-shaped torso + large expressive fennec head
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.43, 22, 18), pinkPlainMat);
      torso.scale.set(0.96, 1.08, 0.90); torso.position.set(0, 0.42, 0);
      g.add(torso);

      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.33, 18, 14), creamGloss);
      belly.scale.set(0.86, 0.96, 0.42); belly.position.set(0, 0.40, 0.31);
      g.add(belly);

      const bodyGeo = new THREE.SphereGeometry(0.49, 28, 22); bodyGeo.rotateY(-Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, pinkFaceMat);
      body.scale.set(1.08, 0.98, 0.98); body.position.set(0, 0.88, 0.04);
      g.add(body);

      // Racing goggles: leather strap around the head, chunky brass cups, tinted domed lenses with a glint.
      const goggleGrp = new THREE.Group();
      goggleGrp.position.set(0, 1.12, 0.0);
      goggleGrp.rotation.x = -0.30;
      const leatherMat = makeGlossyMat(0x7c2d12); leatherMat.roughness = 0.55; if (leatherMat.clearcoat !== undefined) leatherMat.clearcoat = 0.3;
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xf2b83a, metalness: 0.85, roughness: 0.28 });
      const cupMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });
      const lensMat = new (THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial)({ color: 0xff9f1c, metalness: 0.2, roughness: 0.05, emissive: 0x7c2d12, emissiveIntensity: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
      const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 8, 40), leatherMat);
      strap.rotation.x = Math.PI / 2; strap.scale.set(1.06, 0.93, 1.25);
      goggleGrp.add(strap);
      const front = new THREE.Group(); front.position.set(0, 0.0, 0.43);
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8), brassMat);
      bridge.rotation.z = Math.PI / 2; bridge.position.z = 0.03;
      front.add(bridge);
      [-0.165, 0.165].forEach((gx) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.12, 20), cupMat);
        cup.rotation.x = Math.PI / 2; cup.position.set(gx, 0, 0.02);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.036, 10, 24), brassMat);
        rim.position.set(gx, 0, 0.085);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), lensMat);
        lens.rotation.x = Math.PI / 2; lens.position.set(gx, 0, 0.03);
        const glint = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), glintMat);
        glint.scale.set(1.6, 0.7, 1); glint.rotation.z = 0.6; glint.position.set(gx - 0.05, 0.05, 0.10);
        [0, 1, 2, 3].forEach((k) => {
          const a = Math.PI / 4 + k * Math.PI / 2;
          const rv = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), brassMat);
          rv.position.set(gx + Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.11);
          front.add(rv);
        });
        front.add(cup, rim, lens, glint);
      });
      goggleGrp.add(front);
      g.add(goggleGrp);

      // Expressive Rounded Aero-Fennec Fox Ears (outer sky-blue, warm apricot-cream inner ear pad; droop when Hearts drop!)
      function makeFennecEar(side) {
        const earG = new THREE.Group();
        const outer = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), pinkPlainMat);
        outer.scale.set(0.72, 1.48, 0.36);
        outer.position.y = 0.18;
        const inner = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), innerEarMat);
        inner.scale.set(0.68, 1.32, 0.28);
        inner.position.set(0, 0.17, 0.045);
        earG.add(outer, inner);
        earG.position.set(side * 0.34, 1.18, 0.02);
        earG.rotation.z = -side * 0.46;
        earG.rotation.y = -side * 0.18;
        return earG;
      }
      const hornL = makeFennecEar(-1);
      const hornR = makeFennecEar(1);
      g.add(hornL, hornR);

      // Fluffy Two-Tone Fennec Fox Tail (sky-blue base + creamy-white tip!)
      const tailPuff = new THREE.Group();
      tailPuff.position.set(0, 0.36, -0.38);
      const tailBase = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), pinkPlainMat);
      tailBase.scale.set(0.82, 0.88, 1.45); tailBase.position.set(0, 0.06, -0.14); tailBase.rotation.x = 0.42;
      const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), creamGloss);
      tailTip.scale.set(0.78, 0.85, 1.10); tailTip.position.set(0, 0.16, -0.28); tailTip.rotation.x = 0.55;
      tailPuff.add(tailBase, tailTip);
      g.add(tailPuff);

      // 3D Crisscross Band-Aids (`🩹` — Shown when Hearts drop!)
      const bandMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.65 });
      const padMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.7 });
      function makeBandAid() {
        const ba = new THREE.Group();
        const strip1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.02), bandMat); strip1.rotation.z = 0.45;
        const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.02), bandMat); strip2.rotation.z = -0.45;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.026), padMat);
        ba.add(strip1, strip2, pad);
        ba.visible = false;
        return ba;
      }
      const bandAid1 = makeBandAid();
      bandAid1.position.set(0.34, 0.66, 0.46); bandAid1.rotation.y = 0.58;
      const bandAid2 = makeBandAid();
      bandAid2.position.set(-0.28, 0.92, 0.44); bandAid2.rotation.y = -0.45;
      g.add(bandAid1, bandAid2);

      // 3D Orbiting Golden Dizzy Stars (`💫` — Spins above head at Low Hearts!)
      const dizzyCrown = new THREE.Group();
      dizzyCrown.position.set(0, 1.52, 0.0);
      const starMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const ringHalo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.7 }));
      dizzyCrown.add(ringHalo);
      for (let s = 0; s < 3; s++) {
        const ang = (s / 3) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), starMat);
        st.position.set(Math.cos(ang) * 0.42, 0, Math.sin(ang) * 0.42);
        dizzyCrown.add(st);
      }
      dizzyCrown.visible = false;
      g.add(dizzyCrown);

      const armL = new THREE.Group(); armL.position.set(-0.52, 0.68, 0.08);
      const mAL = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), pinkPlainMat);
      mAL.scale.set(0.75, 1.45, 0.85); mAL.position.y = -0.10;
      armL.add(mAL); armL.rotation.z = 0.55; armL.rotation.x = -0.55;
      const armR = new THREE.Group(); armR.position.set(0.52, 0.68, 0.08);
      armR.add(mAL.clone()); armR.rotation.z = -0.55; armR.rotation.x = -0.55;

      const footL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), pinkPlainMat);
      footL.scale.set(0.9, 0.65, 1.25); footL.position.set(-0.26, 0.12, 0.14);
      const footR = footL.clone(); footR.position.x = 0.26;
      g.add(armL, armR, footL, footR);

      const scarfPivot = new THREE.Group();
      scarfPivot.position.set(0, 0.56, -0.36);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.055, 10, 20).rotateX(Math.PI / 2), makeGlossyMat(0xf97316)); collar.position.set(0, 0.06, 0.34);
      const sL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.52), makeGlossyMat(0xf97316)); sL.position.set(-0.09, -0.02, -0.22);
      const sR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.44), makeGlossyMat(0xfffbeb)); sR.position.set(0.09, -0.05, -0.18);
      scarfPivot.add(collar);
      scarfPivot.add(sL, sR);
      g.add(scarfPivot);

      g.userData = { faceMat: pinkFaceMat, armL, armR, footL, footR, scarfPivot, hornL, hornR, bandAid1, bandAid2, dizzyCrown, goggleGrp };
      return g;
    }

    // Rider limbs: tube arms and legs that run from the mascot's shoulders and hips to grip and
    // foot anchors on the mount (steering wheel, handlebar, reins, pedals, stirrups), so the
    // rider holds on and pedals instead of sitting on top like a figurine.
    const _limbUp = new THREE.Vector3(0, 1, 0), _limbA = new THREE.Vector3(), _limbB = new THREE.Vector3(), _limbD = new THREE.Vector3();
    function _makeLimb(mat, radius, endMat, endRadius) {
      const geo = new THREE.CylinderGeometry(radius, radius * 0.9, 1, 10); geo.translate(0, 0.5, 0);
      const tube = new THREE.Mesh(geo, mat), tube2 = new THREE.Mesh(geo, mat);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.05, 10, 8), mat);
      const end = new THREE.Mesh(new THREE.SphereGeometry(endRadius, 12, 10), endMat);
      return { tube, tube2, joint, end };
    }
    function _placeTube(t, a, b) {
      _limbD.subVectors(b, a);
      const len = Math.max(0.02, _limbD.length());
      t.position.copy(a);
      t.quaternion.setFromUnitVectors(_limbUp, _limbD.multiplyScalar(1 / len));
      t.scale.set(1, len, 1);
    }
    const _limbK = new THREE.Vector3(), _limbBend = new THREE.Vector3();

    function createRiderCharacter(opts) {
      const o = opts || {};
      const root = new THREE.Group();
      const bouncePivot = new THREE.Group();
      root.add(bouncePivot);
      const pink = buildSinglePinkMascot();
      bouncePivot.add(pink);
      const scaleS = o.mascotScale || 1.0;
      bouncePivot.scale.setScalar(scaleS);
      const skin = makeGlossyMat(0x38bdf8);
      const glove = makeGlossyMat(0xffffff);
      const boot = makeGlossyMat(0x7c2d12);
      const limbs = {
        armL: _makeLimb(skin, 0.075, glove, 0.105), armR: _makeLimb(skin, 0.075, glove, 0.105),
        legL: _makeLimb(skin, 0.085, boot, 0.12), legR: _makeLimb(skin, 0.085, boot, 0.12)
      };
      Object.values(limbs).forEach((l) => { l.tube.visible = l.tube2.visible = l.joint.visible = l.end.visible = false; root.add(l.tube, l.tube2, l.joint, l.end); });
      root.userData = { bouncePivot, pink, baseScale: scaleS, scarfPivot: pink.userData.scarfPivot, limbs, anchors: null };
      if (o.lean) setRiderLean(root.userData, o.lean);
      root.userData.legLevel = !!o.legLevel;
      allRiderRoots.push(root);
      MonsterModelVault.ensure('hero', 15000).then(() => applyHeroSculpt(root));
      return root;
    }

    // Sculpted hero (Meshy, from the story character sheet) in a seated pose with both arms forward:
    // replaces the primitive mascot and its stick limbs. Band-aids and the dizzy stars stay.
    function applyHeroSculpt(root) {
      const ud = root.userData;
      if (ud.sculpted) return;
      const sc = MonsterModelVault.get('hero');
      if (!sc) return;
      const pud = ud.pink.userData;
      const keep = new Set([pud.bandAid1, pud.bandAid2, pud.dizzyCrown]);
      ud.pink.children.forEach((c) => { if (!keep.has(c)) c.visible = false; });
      ud.bouncePivot.add(sc.mesh);
      try { ud.acting = HeroActing.attach(sc.mesh); } catch (err) { ud.acting = null; }
      Object.values(ud.limbs).forEach((l) => { l.tube.visible = l.tube2.visible = l.joint.visible = l.end.visible = false; });
      ud.sculpted = true;
    }

    function setRiderAnchors(rider, anchors) { rider.userData.anchors = anchors; }
    // How far each rider leans forward at rest. With the hands on a grip the lean is what brings
    // the short arms within reach, so the game loop adds only a little more with speed.
    const RIDER_LEAN = { bike: 0.45, car: 0.05, hippo: 0.4, dino: 0.3 };
    // Leans a rider forward about the hips (not the feet, which are the model's origin), so the
    // seat stays under it however far it leans.
    function setRiderLean(ud, lean) {
      const k = ud.baseScale || 1, hy = 0.25 * k, hz = -0.12 * k, c = Math.cos(lean), sn = Math.sin(lean);
      ud.bouncePivot.rotation.x = lean;
      ud.bouncePivot.position.set(0, hy - (hy * c - hz * sn), hz - (hy * sn + hz * c));
      ud.lean = lean;
    }

    // Shoulder / hip points in the mascot's own space (before the bounce pivot scale).
    const RIDER_JOINTS = { armL: [-0.42, 0.74, 0.18], armR: [0.42, 0.74, 0.18], legL: [-0.24, 0.24, 0.08], legR: [0.24, 0.24, 0.08] };
    function updateRiderLimbs(rider, cheer) {
      const ud = rider.userData, an = ud.anchors;
      if (!an || ud.sculpted) return;   // the sculpted hero holds its own pose
      const pud = ud.pink.userData;
      rider.updateMatrixWorld(true);
      Object.keys(ud.limbs).forEach((k) => {
        const l = ud.limbs[k], target = an[k], isArm = k[0] === 'a';
        const on = !!target && !(isArm && cheer);
        l.tube.visible = l.tube2.visible = l.joint.visible = l.end.visible = on;
        if (!on) return;
        const j = RIDER_JOINTS[k];
        ud.bouncePivot.localToWorld(_limbA.set(j[0], j[1], j[2]));
        rider.worldToLocal(_limbA);
        target.getWorldPosition(_limbB);
        rider.worldToLocal(_limbB);
        // Two segments with an elbow / knee: bend out and down for arms, forward and out for legs.
        const natural = (isArm ? 0.82 : 0.95) * (ud.baseScale || 1);
        const d = _limbA.distanceTo(_limbB);
        const bendAmt = d < natural ? Math.sqrt(Math.max(0, natural * natural - d * d)) * 0.5 : 0;
        const side = k[3] === 'L' ? -1 : 1;
        if (isArm) _limbBend.set(side * 0.7, -0.7, 0); else _limbBend.set(side * 0.35, 0, 0.94);
        _limbK.addVectors(_limbA, _limbB).multiplyScalar(0.5).addScaledVector(_limbBend.normalize(), bendAmt);
        _placeTube(l.tube, _limbA, _limbK);
        _placeTube(l.tube2, _limbK, _limbB);
        l.joint.position.copy(_limbK);
        l.end.position.copy(_limbB);
      });
      // The stubby mascot arms only show for the cheer pose; feet hide when legs reach the mount.
      pud.armL.visible = pud.armR.visible = !!cheer || !an.armL;
      pud.footL.visible = pud.footR.visible = !an.legL;
    }

    function _anchor(parent, x, y, z) { const a = new THREE.Object3D(); a.position.set(x, y, z); parent.add(a); return a; }

    // Updates Mascot Face (`Normal` / `Happy` / `Hurt >﹏<`), Band-Aids, Drooping Horns & Dizzy Stars!
    function syncMascotExpressionAndHeartDamage(isCheering, nowSec) {
      const hpRatio = (typeof app !== 'undefined' && app.maxHearts > 0) ? (app.hearts / app.maxHearts) : 1.0;
      const isWincing = (typeof app !== 'undefined' && app.hurtWinceTimer > 0);
      const isBruised = hpRatio < 0.99;
      const isBattered = hpRatio <= 0.55;
      const isCritical = hpRatio <= 0.36 || (typeof app !== 'undefined' && app.hearts <= 1.0);

      let targetTex = Tex.facePinkbean;
      if (isWincing || isBattered) targetTex = Tex.facePinkbeanHurt;
      else if (isCheering) targetTex = Tex.facePinkbeanHappy;

      const winceAmt = (typeof app !== 'undefined') ? Math.min(1, Math.max(0, app.hurtWinceTimer / 1.35)) : 0;
      allRiderRoots.forEach((r) => {
        const rud = r.userData;
        if (rud.acting) {
          // Sculpted hero: hurt face while wincing, happy while cheering; damage droops the ears.
          rud.mood = winceAmt > 0 ? 'hurt' : (isCheering ? 'happy' : 'normal');
          rud.wince = winceAmt;
          rud.dmg = Math.min(1, Math.max(0, 1 - hpRatio));
          rud.lastSync = performance.now() * 0.001;
          HeroActing.tick(r);
        }
        const p = r.userData.pink;
        if (!p || !p.userData) return;
        const ud = p.userData;
        if (ud.faceMat && ud.faceMat.map !== targetTex) {
          ud.faceMat.map = targetTex;
          ud.faceMat.needsUpdate = true;
        }
        ud.bandAid1.visible = isBruised;
        ud.bandAid2.visible = isBattered;
        ud.dizzyCrown.visible = isCritical && app.mode === 'driving';
        if (ud.dizzyCrown.visible) {
          ud.dizzyCrown.rotation.y = (nowSec || 0) * 6.5;
          ud.dizzyCrown.rotation.z = Math.sin((nowSec || 0) * 5.0) * 0.16;
        }
        // Crooked drooping ear horns & tilted goggles as Hearts drop!
        ud.hornL.rotation.z = isBattered ? 0.92 : (isBruised ? 0.68 : 0.46);
        ud.hornR.rotation.z = isBattered ? -1.02 : (isBruised ? -0.52 : -0.46);
        ud.goggleGrp.rotation.z = isBattered ? 0.22 : (isBruised ? 0.09 : 0);
      });
    }

    const mountMeshes = {};

    function buildPlayerMountsGroup() {
      const group = new THREE.Group();
      const darkCarbon = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 });
      const chrome = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.14, metalness: 0.88 });
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.82 });
      const rimMat = new THREE.MeshStandardMaterial({ map: Tex.alloyRim, roughness: 0.24, metalness: 0.68 });
      const leather = new THREE.MeshStandardMaterial({ color: 0x7c3a16, roughness: 0.5 });

      const treadMarkMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      function makeOutboardWheel(r, w) {
        const steer = new THREE.Group(), spin = new THREE.Group();
        const geo = new THREE.CylinderGeometry(r, r, w, 20); geo.rotateZ(Math.PI / 2);
        const mesh = new THREE.Mesh(geo, [tireMat, rimMat, rimMat]);
        const lip1 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.74, 0.026, 8, 20), chrome); lip1.rotation.y = Math.PI / 2; lip1.position.x = w * 0.51;
        const lip2 = lip1.clone(); lip2.position.x = -w * 0.51;
        // Rim lips and tread lugs sit inside the tire's outline, so the tire's shadow already covers theirs.
        lip1.userData.noShadow = lip2.userData.noShadow = true;
        spin.add(mesh, lip1, lip2);
        // 3D Chrome Spokes + High-Contrast Racing Tire Tread Blocks so wheel rotation is super visible from behind!
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          const lug = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, 0.048, 0.085), k % 3 === 0 ? treadMarkMat : chrome);
          lug.position.set(0, Math.cos(ang) * (r * 0.98), Math.sin(ang) * (r * 0.98));
          lug.rotation.x = -ang; lug.userData.noShadow = true;
          spin.add(lug);
        }
        steer.add(spin);
        return { steer, spin };
      }

      // 1. Deformable Sports Roadster Car (`스포츠 오픈카`)
      const car = new THREE.Group();
      const redPaint = makeGlossyMat(0xdc2626);  // racing red, as in the story art
      const whiteStripe = makeGlossyMat(0xffffff);
      const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
      const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 });
      const superFlameMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0 });

      const chassis = new THREE.Mesh(makeDeformableBoxGeo(1.66, 0.46, 3.56, 6, 3, 8), redPaint);
      chassis.position.y = 0.60;
      chassis.userData_origRough = redPaint.roughness;
      const carDeformMeshes = [chassis];

      [[-0.86, 1.18], [0.86, 1.18], [-0.88, -1.16], [0.88, -1.16]].forEach(([fx, fz]) => {
        const fender = new THREE.Mesh(makeDeformableBoxGeo(0.28, 0.26, 0.96, 2, 2, 4), redPaint);
        fender.position.set(fx, 0.62, fz);
        car.add(fender);
        carDeformMeshes.push(fender);
      });
      const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.47, 3.58), whiteStripe); centerStripe.position.y = 0.605;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.22, 3.74), darkCarbon); floor.position.y = 0.33;

      // Hinged Deformable Front Hood (Pops upward & twists when Player loses Hearts!)
      const hoodPivot = new THREE.Group();
      hoodPivot.position.set(0, 0.80, 0.42);
      const hood = new THREE.Mesh(makeDeformableBoxGeo(1.50, 0.16, 1.28, 5, 2, 5), redPaint);
      hood.position.set(0, 0.04, 0.62); hood.rotation.x = 0.08;
      hoodPivot.add(hood);
      carDeformMeshes.push(hood);

      const bumperF = new THREE.Mesh(makeDeformableBoxGeo(1.70, 0.22, 0.28, 5, 2, 2), darkCarbon);
      bumperF.position.set(0, 0.42, 1.82);

      const wShield = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.44, 0.06), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.58 }));
      wShield.position.set(0, 1.05, 0.46); wShield.rotation.x = -0.52;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 0.32), darkCarbon); wing.position.set(0, 1.02, -1.66);
      const wingP1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.18), darkCarbon); wingP1.position.set(-0.52, 0.88, -1.62);
      const wingP2 = wingP1.clone(); wingP2.position.x = 0.52;
      const steerPivot = new THREE.Group(); steerPivot.position.set(0, 0.94, 0.24); steerPivot.rotation.x = 0.42;
      steerPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 8, 16), darkCarbon));
      // Hero Roadster Details: Chrome Roll-Hoops, Aero Splitter, Rear Diffuser & Lit Cockpit Dash!
      const rollHoopL = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.032, 8, 16, Math.PI), chrome); rollHoopL.position.set(-0.34, 0.88, -0.58);
      const rollHoopR = rollHoopL.clone(); rollHoopR.position.x = 0.34;
      const fSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.36), darkCarbon); fSplitter.position.set(0, 0.28, 1.88);
      const rDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 0.24), darkCarbon); rDiffuser.position.set(0, 0.32, -1.84);
      const ledTailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.06), tailMat); ledTailStrip.position.set(0, 0.74, -1.79);
      const dashScreen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.04), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); dashScreen.position.set(0, 0.90, 0.34); dashScreen.rotation.x = -0.35;
      car.add(floor, chassis, centerStripe, hoodPivot, bumperF, wShield, wing, wingP1, wingP2, steerPivot, rollHoopL, rollHoopR, fSplitter, rDiffuser, ledTailStrip, dashScreen);

      [-0.56, 0.56].forEach((tx) => {
        const hl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfef9c3 })); hl.scale.set(1, 0.7, 0.5); hl.position.set(tx, 0.72, 1.78);
        const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12).rotateX(Math.PI / 2), tailMat); tl.position.set(tx, 0.66, -1.78);
        const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.30, 10).rotateX(Math.PI / 2), chrome); ex.position.set(tx * 0.68, 0.35, -1.86);
        // Flames grow out of the tailpipes: blue on a dash, a big gold plume on a super dash.
        const fl = ExhaustFX.make(0.2, 1.9, 'blue', () => flameMat.opacity); fl.position.set(tx * 0.68, 0.35, -2.0);
        const sfl = ExhaustFX.make(0.27, 2.5, 'gold', () => superFlameMat.opacity); sfl.position.set(tx * 0.68, 0.36, -2.02);
        const mir = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), redPaint); mir.scale.set(1.3, 0.8, 0.8); mir.position.set(tx * 1.62, 0.92, 0.38);
        car.add(hl, tl, ex, fl, sfl, mir);
      });

      const frontWheels = [], wheelSpins = [], allCarWheels = [];
      [
        { x: -1.04, y: 0.41, z: 1.18, f: true }, { x: 1.04, y: 0.41, z: 1.18, f: true },
        { x: -1.07, y: 0.43, z: -1.16, f: false }, { x: 1.07, y: 0.43, z: -1.16, f: false }
      ].forEach((wp) => {
        const w = makeOutboardWheel(wp.f ? 0.41 : 0.43, wp.f ? 0.30 : 0.34);
        w.steer.position.set(wp.x, wp.y, wp.z);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 0.14), chrome); arm.position.set(wp.x * 0.68, 0.40, wp.z);
        car.add(w.steer, arm);
        if (wp.f) frontWheels.push(w.steer);
        wheelSpins.push(w.spin);
        allCarWheels.push(w.steer);
      });

      const cRider = createRiderCharacter({ mascotScale: 1.04 }); cRider.position.set(0, 0.68, -0.22);
      car.add(cRider);
      setRiderAnchors(cRider, { armL: _anchor(steerPivot, -0.17, 0, 0), armR: _anchor(steerPivot, 0.17, 0, 0) });
      cRider.userData.gripOn = true;   // both hands follow the steering wheel
      car.userData = {
        frontWheels, wheelSpins, wheels: allCarWheels, steerPivot, rider: cRider,
        tailMat, flameMat, superFlameMat, deformMeshes: carDeformMeshes,
        hoodPivot, wingMesh: wing, bumperF, primaryHex: 0xdc2626, crumpleCount: 0
      };
      group.add(car); mountMeshes.car = car;

      // Sculpted roadster body (Meshy GLB). The primitive body stays until it loads, and is kept
      // as the fallback if it never does; wheels, rider, steering and boost flames are unchanged.
      MonsterModelVault.ensure('player_car', 15000).then(() => {
        const sc = MonsterModelVault.get('player_car');
        if (!sc) return;
        [floor, chassis, centerStripe, hoodPivot, bumperF, wShield, wing, wingP1, wingP2, rollHoopL, rollHoopR, fSplitter, rDiffuser, ledTailStrip, dashScreen]
          .forEach((o) => { o.visible = false; });
        car.children.forEach((o) => {
          // fenders, lamps, mirrors, exhausts and suspension arms belong to the primitive body
          if (o.isMesh && o.material !== flameMat && o.material !== superFlameMat) o.visible = false;
        });
        car.add(sc.mesh);
        const wz = [0.98, 0.98, -0.95, -0.95], wx = [-0.9, 0.9, -0.92, 0.92];
        allCarWheels.forEach((w, i) => { w.position.z = wz[i]; w.position.x = wx[i]; w.position.y = 0.39; w.scale.setScalar(0.94); });
        cRider.position.set(0, 0.62, -0.12);
        steerPivot.position.set(0, 0.92, 0.34);
        car.userData.deformMeshes = sc.meshes;
        BodySkin.fit(car, sc.meshes);
        car.userData.wingMesh = null; car.userData.bumperF = null;
        car.userData.sculpted = true;
        car.userData._partsBox = null;
        try { if (typeof Parts !== 'undefined') Parts.fit(car, 'car'); } catch (err) {}
      });

      // 2. Road Bicycle
      const bike = new THREE.Group();
      const bFrameMat = makeGlossyMat(0x06b6d4);
      function makeSpokedWheel(z) {
        const wg = new THREE.Group(); wg.position.set(0, 0.55, z);
        wg.add(new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.058, 10, 26).rotateY(Math.PI / 2), tireMat), new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.024, 8, 26).rotateY(Math.PI / 2), chrome));
        for (let s = 0; s < 8; s++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.90, 6), chrome); sp.rotation.x = (s / 8) * Math.PI; wg.add(sp); }
        return wg;
      }
      const bfw = makeSpokedWheel(0.95), brw = makeSpokedWheel(-0.92); bike.add(bfw, brw);
      function tube(x1, y1, z1, x2, y2, z2, r) {
        const p1 = new THREE.Vector3(x1, y1, z1), p2 = new THREE.Vector3(x2, y2, z2);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, p1.distanceTo(p2), 10), bFrameMat);
        m.position.copy(p1).add(p2).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
        bike.add(m);
      }
      tube(0, 1.22, -0.34, 0, 1.25, 0.68, 0.036); tube(0, 0.55, -0.18, 0, 1.15, 0.70, 0.040); tube(0, 0.55, -0.18, 0, 1.36, -0.38, 0.036);
      tube(-0.07, 0.55, 0.95, -0.04, 1.12, 0.70, 0.026); tube(0.07, 0.55, 0.95, 0.04, 1.12, 0.70, 0.026);
      tube(-0.08, 0.55, -0.92, -0.03, 1.20, -0.34, 0.022); tube(0.08, 0.55, -0.92, 0.03, 1.20, -0.34, 0.022);
      const crank = new THREE.Group(); crank.position.set(0, 0.55, -0.18); crank.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.38, 0.05), chrome));
      const hBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.72, 10).rotateZ(Math.PI / 2), chrome); hBar.position.set(0, 1.38, 0.66);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), makeGlossyMat(0xfacc15)); bell.position.set(0.22, 1.43, 0.66);
      const bSeat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.36), leather); bSeat.position.set(0, 1.38, -0.36);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.24, 12), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.7 })); basket.position.set(0, 1.24, 0.88);
      const discF = new THREE.Mesh(new THREE.RingGeometry(0.10, 0.20, 16), chrome); discF.rotation.y = Math.PI / 2; discF.position.set(0.05, 0, 0); bfw.add(discF);
      const discR = discF.clone(); brw.add(discR);
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), makeGlossyMat(0x38bdf8)); bottle.position.set(0, 0.88, 0.26); bottle.rotation.x = 0.72;
      const rearLed = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff1e42 })); rearLed.position.set(0, 1.32, -0.52);
      [-0.36, 0.36].forEach((gx) => {
        const dropGrip = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 12, Math.PI), darkCarbon);
        dropGrip.rotation.y = Math.PI / 2; dropGrip.position.set(gx, 1.30, 0.72);
        bike.add(dropGrip);
      });
      bike.add(crank, hBar, bell, bSeat, basket, bottle, rearLed);
      const bRider = createRiderCharacter({ mascotScale: 0.94, lean: RIDER_LEAN.bike }); bRider.position.set(0, 1.38, -0.30);
      bike.add(bRider);
      setRiderAnchors(bRider, {
        armL: _anchor(hBar, -0.3, 0, 0), armR: _anchor(hBar, 0.3, 0, 0),
        legL: _anchor(crank, -0.17, 0.19, 0), legR: _anchor(crank, 0.17, -0.19, 0)
      });
      bike.userData = { wheels: [bfw, brw], crank, hBar, basket, rider: bRider, pedalA: 0, primaryHex: 0x06b6d4 };
      bike.visible = false; group.add(bike); mountMeshes.bike = bike;

      // 4. Hippo
      const hippo = new THREE.Group();
      const hipHide = makeGlossyMat(0x8b7aa8);
      const hipPink = makeGlossyMat(0xf4a9c4);
      const hipBelly = new THREE.Mesh(new THREE.SphereGeometry(1.02, 20, 16), hipHide); hipBelly.scale.set(1.06, 0.90, 1.50); hipBelly.position.set(0, 1.24, -0.05);
      const hipHead = new THREE.Group(); hipHead.position.set(0, 1.42, 1.35);
      const hSkull = new THREE.Mesh(new THREE.SphereGeometry(0.64, 16, 14), hipHide);
      const hSnout = new THREE.Mesh(new THREE.SphereGeometry(0.60, 16, 14), hipPink); hSnout.scale.set(1.22, 0.78, 1.06); hSnout.position.set(0, -0.06, 0.56);
      [-0.26, 0.26].forEach((ex) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), hipPink); ear.position.set(ex, 0.56, -0.08);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), new THREE.MeshBasicMaterial({ color: 0x0f172a })); eye.position.set(ex * 1.15, 0.28, 0.42);
        hipHead.add(ear, eye);
      });
      const spoutMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0 });
      const spoutL = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.15, 10), spoutMat); spoutL.rotation.x = Math.PI; spoutL.position.set(-0.24, 0.72, 0.78);
      const spoutR = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.15, 10), spoutMat); spoutR.rotation.x = Math.PI; spoutR.position.set(0.24, 0.72, 0.78);
      [-0.30, 0.30].forEach((tx) => {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.28, 8), makeGlossyMat(0xfefce8));
        tusk.position.set(tx, -0.18, 1.02); tusk.rotation.x = 0.55;
        const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), hipHide);
        nostril.position.set(tx * 0.8, 0.22, 0.88);
        hipHead.add(tusk, nostril);
      });
      hipHead.add(hSkull, hSnout, spoutL, spoutR);
      hippo.userData.spoutMat = spoutMat; hippo.userData.spoutL = spoutL; hippo.userData.spoutR = spoutR;
      hippo.userData.legs = [];
      [[-0.62, 0.76, 0.72], [0.62, 0.76, 0.72], [-0.62, 0.76, -0.82], [0.62, 0.76, -0.82]].forEach(([x, y, z]) => {
        const lg = new THREE.Group(); lg.position.set(x, y, z);
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.76, 12), hipHide); c.position.y = -0.36;
        lg.add(c); hippo.add(lg); hippo.userData.legs.push(lg);
      });
      const hipSad = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.20, 0.78), makeGlossyMat(0x06b6d4)); hipSad.position.set(0, 2.12, -0.04);
      const hipRider = createRiderCharacter({ mascotScale: 1.04, lean: RIDER_LEAN.hippo, legLevel: true }); hipRider.position.set(0, 2.18, -0.06);
      [-0.96, 0.96].forEach((jx) => {
        const jetPod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.86, 12).rotateX(Math.PI / 2), makeGlossyMat(0xf59e0b));
        jetPod.position.set(jx, 1.48, -0.25);
        const jetRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 6, 14), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
        jetRing.position.set(jx, 1.48, -0.69);
        hippo.add(jetPod, jetRing);
      });
      hippo.add(hipBelly, hipHead, hipSad, hipRider);
      const hipGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8).rotateZ(Math.PI / 2), chrome); hipGrip.position.set(0, 2.36, 0.42);
      const hipPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), chrome); hipPost.position.set(0, 2.24, 0.42);
      hippo.add(hipGrip, hipPost);
      setRiderAnchors(hipRider, {
        armL: _anchor(hippo, -0.24, 2.36, 0.42), armR: _anchor(hippo, 0.24, 2.36, 0.42),
        legL: _anchor(hippo, -0.86, 1.72, 0.06), legR: _anchor(hippo, 0.86, 1.72, 0.06)
      });
      hippo.userData.rider = hipRider; hippo.userData.hipHead = hipHead; hippo.userData.phase = 0; hippo.userData.lastBeat = -1; hippo.userData.primaryHex = 0xa855f7;
      hippo.visible = false; group.add(hippo); mountMeshes.hippo = hippo;

      // 5. Dino
      const dino = new THREE.Group();
      const dGreen = makeGlossyMat(0x16a34a);
      const dBelly = makeGlossyMat(0xbef264);
      const dBody = new THREE.Mesh(new THREE.SphereGeometry(0.90, 18, 16), dGreen); dBody.scale.set(0.90, 1.02, 1.50); dBody.position.set(0, 2.34, 0.06); dBody.rotation.x = -0.16;
      const dNeckP = new THREE.Group(); dNeckP.position.set(0, 2.72, 1.04);
      const dNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.50, 1.12, 14), dGreen); dNeck.position.set(0, 0.46, 0.26); dNeck.rotation.x = 0.36;
      const dSkull = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.50, 1.16), dGreen); dSkull.position.set(0, 1.04, 0.72);
      [-0.31, 0.31].forEach((sx) => {
        const dEye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        dEye.position.set(sx, 1.12, 0.86); dNeckP.add(dEye);
      });
      const dJawPivot = new THREE.Group(); dJawPivot.position.set(0, 0.80, 0.26);
      const dJaw = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.20, 0.94), dBelly); dJaw.position.set(0, -0.08, 0.42);
      dJawPivot.add(dJaw);
      dNeckP.add(dNeck, dSkull, dJawPivot);

      const dTail1 = new THREE.Group(); dTail1.position.set(0, 2.28, -1.14);
      const tm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.54, 1.24, 12).rotateX(-Math.PI / 2.15), dGreen); tm1.position.set(0, -0.05, -0.58);
      const dTail2 = new THREE.Group(); dTail2.position.set(0, -0.10, -1.14);
      const tm2 = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.72, 12).rotateX(-Math.PI / 2.05), dGreen); tm2.position.set(0, -0.06, -0.84);
      dTail2.add(tm2); dTail1.add(tm1, dTail2);
      dino.userData.legs = [];
      [-0.55, 0.55].forEach((sx) => {
        const hip = new THREE.Group(); hip.position.set(sx, 2.14, -0.14);
        const th = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), dGreen); th.scale.set(0.82, 1.45, 1.05); th.position.set(0, -0.45, 0.10);
        const knee = new THREE.Group(); knee.position.set(0, -0.94, 0.24);
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 1.02, 10), dGreen); sh.position.set(0, -0.47, -0.14); sh.rotation.x = 0.28;
        const ft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.56), dGreen); ft.position.set(0, -1.02, 0.04);
        knee.add(sh, ft); hip.add(th, knee); dino.add(hip);
        dino.userData.legs.push({ hip, knee });
      });
      const dSad = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.82), leather); dSad.position.set(0, 3.22, 0.12);
      const dRider = createRiderCharacter({ mascotScale: 1.06, lean: RIDER_LEAN.dino, legLevel: true }); dRider.position.set(0, 3.28, -0.02);
      const spineMat = makeGlossyMat(0xf97316);
      for (let sp = 0; sp < 5; sp++) {
        const plate = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 4), spineMat);
        plate.position.set(0, 3.12 - sp * 0.14, 0.55 - sp * 0.38);
        plate.rotation.x = -0.28;
        dino.add(plate);
      }
      [-0.44, 0.44].forEach((ax) => {
        const fArm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.48, 8), dGreen);
        fArm.position.set(ax, 2.22, 0.72); fArm.rotation.x = 0.78;
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 6), chrome);
        claw.position.set(ax, 2.02, 0.92); claw.rotation.x = 1.35;
        dino.add(fArm, claw);
      });
      dino.add(dBody, dNeckP, dTail1, dSad, dRider);
      const dGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8).rotateZ(Math.PI / 2), chrome); dGrip.position.set(0, 3.46, 0.56);
      const dPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), chrome); dPost.position.set(0, 3.33, 0.56);
      dino.add(dGrip, dPost);
      setRiderAnchors(dRider, {
        armL: _anchor(dino, -0.23, 3.46, 0.56), armR: _anchor(dino, 0.23, 3.46, 0.56),
        legL: _anchor(dino, -0.74, 2.70, 0.10), legR: _anchor(dino, 0.74, 2.70, 0.10)
      });
      dino.userData.rider = dRider; dino.userData.dJawPivot = dJawPivot;
      dino.userData.tail1 = dTail1; dino.userData.tail2 = dTail2;
      dino.userData.phase = 0; dino.userData.tailYaw1 = 0; dino.userData.tailYaw2 = 0; dino.userData.lastBeat = -1; dino.userData.primaryHex = 0x16a34a;
      dino.visible = false; group.add(dino); mountMeshes.dino = dino;

      // Sculpted bodies for the other mounts: the model replaces the primitive torso and head, while
      // the moving parts (wheels and crank, legs) stay procedural. Primitive bodies remain as fallback.
      const sculptMount = (mount, key, hide, after) => {
        MonsterModelVault.ensure(key, 15000).then(() => {
          const sc = MonsterModelVault.get(key);
          if (!sc) return;
          hide.forEach((o) => { if (o) o.visible = false; });
          mount.add(sc.mesh);
          mount.userData.deformMeshes = sc.meshes;
          BodySkin.fit(mount, sc.meshes, key !== 'mount_bike');
          if (after) after(sc);
          // Seat the rider on the sculpt: drop a ray onto the model where the rider sits.
          const rider = mount.userData.rider;
          if (rider) {
            mount.updateMatrixWorld(true);
            const from = mount.localToWorld(new THREE.Vector3(rider.position.x, 12, rider.position.z));
            const down = mount.localToWorld(new THREE.Vector3(rider.position.x, 0, rider.position.z)).sub(from).normalize();
            const hit = new THREE.Raycaster(from, down).intersectObject(sc.mesh, true)[0];
            if (hit) rider.position.y = mount.worldToLocal(hit.point.clone()).y + (mount.userData.seatLift || 0.02);
          }
          mount.userData.sculpted = true;
          mount.userData._partsBox = null;
          try { if (typeof Parts !== 'undefined') Parts.fit(mount, Object.keys(mountMeshes).find((k) => mountMeshes[k] === mount)); } catch (err) {}
        });
      };
      // Moves a rider's hand anchors onto real grips of the sculpt (mount space) and switches the
      // hands to holding them.
      const gripAt = (mount, rider, l, r) => {
        const an = rider.userData.anchors;
        mount.add(an.armL, an.armR);
        an.armL.position.copy(l); an.armR.position.copy(r);
        rider.userData.gripOn = true;
      };
      // The sculpted bike came with its handlebar turned and tilted. Straighten it: find the bar's
      // own line, then turn the bar's vertices about the stem until that line runs straight across.
      // Returns the two grip centres in mount space.
      const straightenBar = (mount, body) => {
        mount.updateMatrixWorld(true);
        const M = new THREE.Matrix4().copy(mount.matrixWorld).invert().multiply(body.matrixWorld), Mi = new THREE.Matrix4().copy(M).invert();
        const N = new THREE.Matrix3().setFromMatrix4(M), Ni = new THREE.Matrix3().setFromMatrix4(Mi);
        const pos = body.geometry.attributes.position, nrm = body.geometry.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3();
        const P = new Float32Array(pos.count * 3);
        const c = new THREE.Vector3(); let cn = 0;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
          if (Math.abs(v.x) > 0.27 && v.y > 1.5) { c.add(v); cn++; }
        }
        if (cn < 20) return null;
        c.multiplyScalar(1 / cn);
        // principal direction of the bar ends (power iteration on their covariance)
        const C = [0, 0, 0, 0, 0, 0];
        for (let i = 0; i < pos.count; i++) {
          const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
          if (!(Math.abs(x) > 0.27 && y > 1.5)) continue;
          const a = x - c.x, b = y - c.y, d = z - c.z;
          C[0] += a * a; C[1] += a * b; C[2] += a * d; C[3] += b * b; C[4] += b * d; C[5] += d * d;
        }
        const dir = new THREE.Vector3(1, 0, 0);
        for (let k = 0; k < 24; k++) dir.set(C[0] * dir.x + C[1] * dir.y + C[2] * dir.z, C[1] * dir.x + C[3] * dir.y + C[4] * dir.z, C[2] * dir.x + C[4] * dir.y + C[5] * dir.z).normalize();
        if (dir.x < 0) dir.negate();
        const p0 = c.clone().addScaledVector(dir, -c.x / dir.x);   // where the bar crosses the middle of the bike
        const q = new THREE.Quaternion().setFromUnitVectors(dir, new THREE.Vector3(1, 0, 0));
        const gl = new THREE.Vector3(), gr = new THREE.Vector3(); let nl = 0, nr = 0;
        const orig = body.geometry.userData.origPos;
        for (let i = 0; i < pos.count; i++) {
          v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
          if (v.y < 1.5) continue;
          const t = v.clone().sub(p0), along = t.dot(dir);
          if (Math.abs(along) > 0.62 || t.addScaledVector(dir, -along).length() > 0.085) continue;
          v.sub(p0).applyQuaternion(q).add(p0); v.x -= p0.x;
          if (v.x < -0.3) { gl.add(v); nl++; } else if (v.x > 0.3) { gr.add(v); nr++; }
          v.applyMatrix4(Mi); pos.setXYZ(i, v.x, v.y, v.z);
          if (orig) { orig[i * 3] = v.x; orig[i * 3 + 1] = v.y; orig[i * 3 + 2] = v.z; }
          if (nrm) { n.fromBufferAttribute(nrm, i).applyMatrix3(N).normalize().applyQuaternion(q).applyMatrix3(Ni).normalize(); nrm.setXYZ(i, n.x, n.y, n.z); }
        }
        pos.needsUpdate = true; if (nrm) nrm.needsUpdate = true;
        body.geometry.computeBoundingBox(); body.geometry.computeBoundingSphere();
        if (!nl || !nr) return null;
        return [gl.multiplyScalar(1 / nl), gr.multiplyScalar(1 / nr)];
      };
      bike.userData.seatLift = -0.11;   // the hero's feet are its origin: the saddle goes under its bottom, legs down either side
      sculptMount(bike, 'mount_bike', bike.children.filter((o) => o.isMesh && o !== crank), (sc) => {
        bfw.position.set(0, 0.55, 0.74); brw.position.set(0, 0.55, -0.79);
        crank.position.set(0, 0.66, 0.02);
        hBar.position.set(0, 1.74, 0.52); hBar.visible = false;
        bRider.position.set(0, 1.5, -0.14);
        let grips = null;
        try { grips = sc.meshes[0] ? straightenBar(bike, sc.meshes[0]) : null; } catch (err) { grips = null; }
        if (grips) { grips[0].x *= 0.9; grips[1].x *= 0.9; gripAt(bike, bRider, grips[0], grips[1]); }
      });
      // A grab hoop in front of the rider, standing on the sculpt: two feet, two posts and a bar
      // across the top for the hands. (Both sculpted saddles only have a handle behind the seat.)
      const gripHoop = (mount, rider, sc, z, halfW, gx, topY, barHex, footHex) => {
        mount.updateMatrixWorld(true);
        const rc = new THREE.Raycaster();
        const footY = (x) => {
          const from = mount.localToWorld(new THREE.Vector3(x, 12, z));
          const down = mount.localToWorld(new THREE.Vector3(x, 0, z)).sub(from).normalize();
          rc.set(from, down);
          const hit = rc.intersectObject(sc.mesh, true)[0];
          return hit ? mount.worldToLocal(hit.point.clone()).y : topY - 0.3;
        };
        const yl = footY(-halfW), yr = footY(halfW), bend = 0.07;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-halfW, yl - 0.05, z), new THREE.Vector3(-halfW, topY - bend, z), new THREE.Vector3(-halfW + bend, topY, z),
          new THREE.Vector3(halfW - bend, topY, z), new THREE.Vector3(halfW, topY - bend, z), new THREE.Vector3(halfW, yr - 0.05, z)
        ], false, 'catmullrom', 0.12);
        const barMat = new THREE.MeshStandardMaterial({ color: barHex, roughness: 0.38, metalness: 0.25 });
        const hoop = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.034, 10, false), barMat);
        hoop.castShadow = true;
        const g = new THREE.Group(); g.add(hoop);
        const footMat = new THREE.MeshStandardMaterial({ color: footHex, roughness: 0.5, metalness: 0.1 });
        [[-halfW, yl], [halfW, yr]].forEach(([x, y]) => {
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), footMat);
          f.scale.set(1, 0.55, 1); f.position.set(x, y + 0.01, z); g.add(f);
        });
        mount.add(g);
        gripAt(mount, rider, new THREE.Vector3(-gx, topY, z), new THREE.Vector3(gx, topY, z));
        return g;
      };
      const thicken = (legs, k) => legs.forEach((lg) => lg.traverse((o) => { if (o.isMesh && !o.userData.sculptLeg) { o.scale.x *= k; o.scale.z *= k; } }));
      // Matte leg paint matched to the sculpt (the glossy body paint reads much lighter than the model).
      const paintLegs = (legs, from, hex) => {
        const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, metalness: 0.05 });
        legs.forEach((lg) => lg.traverse((o) => { if (o.isMesh && o.material === from) o.material = m; }));
      };
      sculptMount(hippo, 'mount_hippo', hippo.children.filter((o) => o !== hipRider && o !== hipHead && !hippo.userData.legs.includes(o)), (sc) => {
        hipHead.children.forEach((o) => { if (o !== spoutL && o !== spoutR) o.visible = false; });
        paintLegs(hippo.userData.legs, hipHide, 0x3b2170);
        try { gripHoop(hippo, hipRider, sc, 0.44, 0.28, 0.2, 2.10, 0xaab4c0, 0x6d28d9); } catch (err) {}
      });
      dino.userData.seatLift = -0.38;   // the ray lands on the saddle's grab handle
      sculptMount(dino, 'mount_dino', [dBody, dNeckP, dTail1, dSad].concat(dino.children.filter((o) => o.isMesh)), (sc) => {
        paintLegs(dino.userData.legs.map((l) => l.hip), dGreen, 0x143d16); thicken(dino.userData.legs.map((l) => l.hip), 1.3);
        try { gripHoop(dino, dRider, sc, 0.57, 0.25, 0.2, 3.74, 0xe2361c, 0xb91c1c); } catch (err) {}
      });

      // Sculpted legs hang on the same pivots the gait already swings, so the stride, the limp and
      // the footstep timing stay as they were. The primitive legs remain as the fallback.
      const sculptLegs = (mount, key, apply) => {
        MonsterModelVault.ensure(key, 15000).then(() => {
          if (!MonsterModelVault.templates[key]) return;
          const added = [];
          try { apply(added); } catch (err) { return; }
          mount.userData._partsBox = null;
          // Wear shading keeps a list of the mount's materials: the new legs join it.
          try {
            const c = typeof MountWear !== 'undefined' && MountWear._cache.get(mount);
            if (c) { added.forEach((o) => o.traverse((ch) => { if (ch.isMesh && ch.material && ch.material.color) c.mats.push([ch.material, ch.material.color.clone()]); })); c.last = -1; }
          } catch (err) {}
        });
      };
      const legTone = (root, r, g, b) => root.traverse((o) => { if (o.isMesh && o.material) { o.userData.sculptLeg = true; o.material.color.setRGB(r, g, b); o.material.roughness = 0.6; } });
      sculptLegs(hippo, 'leg_hippo', (added) => {
        hippo.userData.legs.forEach((lg) => {
          const sc = MonsterModelVault.get('leg_hippo');
          if (!sc) return;
          lg.children.forEach((o) => { o.visible = false; });
          legTone(sc.mesh, 1, 1, 1);
          lg.add(sc.mesh); added.push(sc.mesh);
        });
      });
      // The dino leg bends at the knee: the model is cut there into a thigh (on the hip pivot) and a
      // shin with the foot (on the knee pivot). The two overlap a little and a ball fills the joint.
      sculptLegs(dino, 'leg_dino', (added) => {
        const KNEE_Y = -0.88, LAP = 0.06;
        dino.userData.legs.forEach((lg) => {
          const sc = MonsterModelVault.get('leg_dino');
          if (!sc || !sc.meshes[0]) return;
          const holder = sc.mesh, src = sc.meshes[0];
          holder.updateMatrixWorld(true);
          const g = src.geometry, pos = g.attributes.position;
          const idx = g.index ? g.index.array : null;
          const triN = (idx ? idx.length : pos.count) / 3;
          const v = new THREE.Vector3(), up = [], low = [];
          let kz0 = Infinity, kz1 = -Infinity, kx0 = Infinity, kx1 = -Infinity;
          const ys = new Float32Array(pos.count), zs = new Float32Array(pos.count), xs = new Float32Array(pos.count);
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(src.matrixWorld);
            xs[i] = v.x; ys[i] = v.y; zs[i] = v.z;
            if (Math.abs(v.y - KNEE_Y) < 0.06) { kz0 = Math.min(kz0, v.z); kz1 = Math.max(kz1, v.z); kx0 = Math.min(kx0, v.x); kx1 = Math.max(kx1, v.x); }
          }
          for (let t = 0; t < triN; t++) {
            const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
            const cy = (ys[a] + ys[b] + ys[c]) / 3;
            if (cy > KNEE_Y - LAP) up.push(a, b, c);
            if (cy < KNEE_Y + LAP) low.push(a, b, c);
          }
          const lowerHolder = holder.clone();
          let lowMesh = null;
          lowerHolder.traverse((o) => { if (o.isMesh) lowMesh = o; });
          const gLow = g.clone(); gLow.setIndex(low); lowMesh.geometry = gLow;
          g.setIndex(up);
          const kz = isFinite(kz0) ? (kz0 + kz1) / 2 : 0.1;
          lg.hip.children.forEach((o) => { if (o !== lg.knee) o.visible = false; });
          lg.knee.children.forEach((o) => { o.visible = false; });
          lg.knee.position.set(0, KNEE_Y, kz);
          lowerHolder.position.set(0, -KNEE_Y, -kz);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0x1c4a1b, roughness: 0.62, metalness: 0.02 }));
          const rx = isFinite(kx0) ? (kx1 - kx0) / 2 : 0.3, rz = isFinite(kz0) ? (kz1 - kz0) / 2 : 0.3;
          ball.scale.set(rx * 0.82, Math.min(rx, rz) * 0.82, rz * 0.82); ball.position.set(isFinite(kx0) ? (kx0 + kx1) / 2 : 0, KNEE_Y, kz);
          legTone(holder, 1.2, 1.25, 1.2); legTone(lowerHolder, 1.2, 1.25, 1.2);
          lg.hip.add(holder, ball); lg.knee.add(lowerHolder);
          added.push(holder, lowerHolder, ball);
        });
      });

      return group;
    }

    // =========================================================================
    // 7A. BESPOKE 3D CITY ATTRACTION & ANIMATED RIDE FACTORY (9 WORLD CITIES!)
    // =========================================================================
    const CityAttractionFactory = {
      buildClockFaceTexture() {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#b45309'; ctx.lineWidth = 8; ctx.stroke();
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 24); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(94, 64); ctx.stroke();
        return new THREE.CanvasTexture(c);
      },

      buildBillboardTexture(seed, city) {
        const c = document.createElement('canvas'); c.width = 256; c.height = 128;
        const ctx = c.getContext('2d');
        // Neon signs speak the local language of the street they stand on.
        const BY_CITY = {
          'shanghai-bund': ['南京路', '外滩', '上海', '夜上海'],
          'tokyo-minato': ['渋谷', 'TOKYO', '秋葉原', 'GLOBE RUN'],
          'nyc-manhattan': ['BROADWAY', 'TIMES SQ', 'NYC', 'GLOBE RUN'],
          'seoul-gwanghwamun': ['종로', 'SEOUL', '광화문', 'GLOBE RUN']
        };
        const words = (city && BY_CITY[city.id]) || ['GLOBE RUN', 'CITY LIGHTS', 'NIGHT MARKET', 'SUPER BOOST'];
        const cols = [['#ec4899', '#06b6d4'], ['#facc15', '#7c3aed'], ['#10b981', '#f43f5e'], ['#38bdf8', '#f97316']];
        const palettes = words.map((w, i) => [cols[i % 4][0], cols[i % 4][1], w]);
        const pal = palettes[seed % palettes.length];
        const g = ctx.createLinearGradient(0, 0, 256, 128);
        g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
        ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, 244, 116);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(pal[2], 128, 66);
        return new THREE.CanvasTexture(c);
      },

      buildAttraction(attr, city, index) {
        if (typeof LandmarkVault !== 'undefined') {
          const sculpted = LandmarkVault.build(attr, city);
          if (sculpted) return sculpted;
        }
        const grp = new THREE.Group();
        const kind = attr.kind;
        const anim = { type: 'none', group: grp, parts: [] };

        const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.72, roughness: 0.22 });
        const stoneMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72 });
        const whiteMarble = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
        const redLacquer = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 });
        const darkTile = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
        const aquaGlow = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 });

        const plinth = new THREE.Mesh(
          new THREE.CylinderGeometry(16, 17.5, 0.45, 28),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 })
        );
        plinth.position.y = 0.22; plinth.receiveShadow = true;
        grp.add(plinth);

        if (kind === 'ferris_wheel_ride') {
          const legMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.5, roughness: 0.3 });
          [-6.5, 6.5].forEach((zOff) => {
            const l1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 34, 10), legMat);
            l1.position.set(-7, 16, zOff); l1.rotation.z = -0.22; grp.add(l1);
            const l2 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 34, 10), legMat);
            l2.position.set(7, 16, zOff); l2.rotation.z = 0.22; grp.add(l2);
          });
          const wheelPivot = new THREE.Group();
          wheelPivot.position.set(0, 31, 0);
          const rimCol = city.id === 'tokyo-minato' ? 0xf43f5e : 0xf8fafc;
          const rim1 = new THREE.Mesh(new THREE.TorusGeometry(22, 0.55, 12, 40), new THREE.MeshStandardMaterial({ color: rimCol, emissive: city.id === 'tokyo-minato' ? 0xec4899 : 0x38bdf8, emissiveIntensity: 0.35 }));
          wheelPivot.add(rim1);
          const podCols = [0x38bdf8, 0xf43f5e, 0xfacc15, 0x34d399];
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 44, 6), legMat);
            spoke.rotation.z = ang;
            if (i < 6) wheelPivot.add(spoke);
            const podHolder = new THREE.Group();
            podHolder.position.set(Math.cos(ang) * 22, Math.sin(ang) * 22, 0);
            const pod = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), makeGlossyMat(podCols[i % podCols.length]));
            pod.scale.set(1.25, 0.88, 0.9);
            podHolder.add(pod);
            wheelPivot.add(podHolder);
            anim.parts.push(podHolder);
          }
          grp.add(wheelPivot);
          anim.type = 'ferris_wheel';
          anim.wheel = wheelPivot;
        } else if (kind === 'sky_capsule_rail') {
          const railMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.5, roughness: 0.35 });
          const track = new THREE.Mesh(new THREE.BoxGeometry(72, 0.75, 3.2), railMat);
          track.position.y = 7.8; grp.add(track);
          for (let px = -30; px <= 30; px += 15) {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 7.8, 10), stoneMat);
            col.position.set(px, 3.9, 0); grp.add(col);
          }
          const capColors = [0xef4444, 0xfacc15, 0x10b981, 0x0ea5e9];
          for (let c = 0; c < 4; c++) {
            const cap = new THREE.Group();
            const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.5, 2.2), makeGlossyMat(capColors[c]));
            const win = new THREE.Mesh(new THREE.BoxGeometry(4.26, 1.05, 2.26), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.1 }));
            win.position.y = 0.3;
            cap.add(body, win);
            cap.position.set(-24 + c * 16, 9.5, (c % 2 === 0 ? 0.7 : -0.7));
            grp.add(cap);
            anim.parts.push({ mesh: cap, dir: c % 2 === 0 ? 1 : -1, baseX: -24 + c * 16 });
          }
          anim.type = 'sky_capsule';
        } else if (kind === 'cable_car_ride') {
          const peak = new THREE.Mesh(new THREE.ConeGeometry(24, 46, 16), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85, flatShading: true }));
          peak.position.set(0, 23, -24); grp.add(peak);
          const stLow = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8), whiteMarble); stLow.position.set(0, 3, 14);
          const stHigh = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8), whiteMarble); stHigh.position.set(0, 44, -24);
          grp.add(stLow, stHigh);
          const pA = new THREE.Vector3(0, 6.5, 14), pB = new THREE.Vector3(0, 47, -24);
          const cLen = pA.distanceTo(pB);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, cLen, 6), darkTile);
          cable.position.copy(pA).add(pB).multiplyScalar(0.5);
          cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
          grp.add(cable);
          for (let g = 0; g < 4; g++) {
            const gon = new THREE.Group();
            const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), darkTile); hanger.position.y = -1.1;
            const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.6), makeGlossyMat(g % 2 === 0 ? 0xf43f5e : 0x38bdf8)); cabin.position.y = -2.3;
            gon.add(hanger, cabin);
            grp.add(gon);
            anim.parts.push({ mesh: gon, t: g * 0.25, pA, pB });
          }
          anim.type = 'cable_car';
        } else if (kind === 'rainbow_fountain' || kind === 'trevi_fountain' || kind === 'buckingham_fountain') {
          const pool = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 14.5, 1.4, 28), whiteMarble); pool.position.y = 0.7;
          const waterTop = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 12.6, 0.2, 28), aquaGlow); waterTop.position.y = 1.38;
          grp.add(pool, waterTop);
          if (kind === 'trevi_fountain') {
            const backdrop = new THREE.Mesh(new THREE.BoxGeometry(22, 18, 4), whiteMarble); backdrop.position.set(0, 9, -9);
            const arch = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 4.4, 16).rotateX(Math.PI / 2), goldMat); arch.position.set(0, 10, -8.8);
            grp.add(backdrop, arch);
          } else if (kind === 'buckingham_fountain') {
            const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.8, 9, 16), whiteMarble); ped.position.y = 5;
            const angel = new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 0), goldMat); angel.position.y = 11.2;
            grp.add(ped, angel);
          }
          const rainbowCols = [0xf43f5e, 0xfb923c, 0xfacc15, 0x34d399, 0x38bdf8, 0xa855f7];
          for (let j = 0; j < 12; j++) {
            const ang = (j / 12) * Math.PI * 2;
            const jet = new THREE.Mesh(
              new THREE.ConeGeometry(0.55, 9.5, 8),
              new THREE.MeshBasicMaterial({ color: kind === 'rainbow_fountain' ? rainbowCols[j % rainbowCols.length] : 0x67e8f9, transparent: true, opacity: 0.82 })
            );
            jet.position.set(Math.cos(ang) * 8.2, 5.2, Math.sin(ang) * 8.2);
            jet.rotation.z = -Math.cos(ang) * 0.28;
            jet.rotation.x = Math.sin(ang) * 0.28;
            grp.add(jet);
            anim.parts.push({ mesh: jet, phase: j * 0.55 });
          }
          anim.type = 'fountain';
        } else if (kind === 'gwanghwamun_gate' || kind === 'bukchon_hanok' || kind === 'bosingak_pavilion') {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(24, 7.5, 8), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 }));
          wall.position.y = 3.75; grp.add(wall);
          [-6, 0, 6].forEach((ax) => {
            const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 8.3, 14).rotateX(Math.PI / 2), darkTile);
            arch.position.set(ax, 2.6, 0); grp.add(arch);
          });
          for (let px = -9; px <= 9; px += 4.5) {
            const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 5.5, 10), redLacquer);
            pil.position.set(px, 10.2, 2.8); grp.add(pil);
          }
          const hall1 = new THREE.Mesh(new THREE.BoxGeometry(19, 4.8, 6.5), new THREE.MeshStandardMaterial({ color: 0x15803d })); hall1.position.y = 9.9;
          const roof1 = new THREE.Mesh(new THREE.ConeGeometry(15.5, 4.2, 4), darkTile); roof1.rotation.y = Math.PI / 4; roof1.scale.set(1.25, 1, 0.65); roof1.position.y = 13.8;
          const roof2 = new THREE.Mesh(new THREE.ConeGeometry(12.2, 4.0, 4), darkTile); roof2.rotation.y = Math.PI / 4; roof2.scale.set(1.25, 1, 0.65); roof2.position.y = 18.2;
          grp.add(hall1, roof1, roof2);
          if (kind === 'bosingak_pavilion') {
            const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.9, 3.2, 16), goldMat); bell.position.set(0, 9.8, 0); grp.add(bell);
          }
        } else if (kind === 'yi_sun_sin_plaza') {
          const ped = new THREE.Mesh(new THREE.BoxGeometry(4.6, 9.5, 4.6), stoneMat); ped.position.y = 4.75;
          const statue = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 7.5, 12), new THREE.MeshStandardMaterial({ color: 0x78350f, metalness: 0.65, roughness: 0.3 }));
          statue.position.y = 13.2;
          const helm = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.4, 10), goldMat); helm.position.y = 17.8;
          grp.add(ped, statue, helm);
        } else if (kind === 'cheonggye_spring') {
          for (let s = 0; s < 16; s++) {
            const r = 4.2 * (1 - s / 18);
            const torus = new THREE.Mesh(
              new THREE.TorusGeometry(Math.max(0.6, r), 0.55, 10, 20),
              makeGlossyMat(s % 2 === 0 ? 0xf43f5e : 0x2563eb)
            );
            torus.position.y = 1.2 + s * 1.25;
            torus.rotation.x = Math.PI / 2 + 0.18;
            grp.add(torus);
          }
        } else if (kind === 'national_assembly' || kind === 'pantheon_temple') {
          const base = new THREE.Mesh(new THREE.BoxGeometry(26, 11, 18), stoneMat); base.position.y = 5.5; grp.add(base);
          for (let cx = -11; cx <= 11; cx += 3.6) {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 11.2, 10), whiteMarble);
            col.position.set(cx, 5.6, 9.4); grp.add(col);
          }
          const domeCol = kind === 'national_assembly' ? 0x10b981 : 0xd6d3d1;
          const dome = new THREE.Mesh(new THREE.SphereGeometry(8.5, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: domeCol, roughness: 0.4 }));
          dome.position.y = 11.0; grp.add(dome);
        } else if (kind === 'tower_63') {
          const t63 = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 13.5, 86, 4), new THREE.MeshStandardMaterial({ map: Tex.goldTower, metalness: 0.72, roughness: 0.16 }));
          t63.rotation.y = Math.PI / 4; t63.position.y = 43; grp.add(t63);
        } else if (kind === 'ifc_parc1' || kind === 'lct_triple_towers' || kind === 'one_world_spire') {
          const count = kind === 'lct_triple_towers' ? 3 : (kind === 'ifc_parc1' ? 2 : 1);
          for (let t = 0; t < count; t++) {
            const h = 68 + t * 14;
            const bx = (t - (count - 1) * 0.5) * 12;
            const tow = new THREE.Mesh(new THREE.BoxGeometry(9.5, h, 9.5), new THREE.MeshStandardMaterial({ map: Tex.glassTower, metalness: 0.55, roughness: 0.18 }));
            tow.position.set(bx, h * 0.5, 0);
            if (kind === 'ifc_parc1') {
              const frame = new THREE.Mesh(new THREE.BoxGeometry(10.1, h, 1.2), redLacquer); frame.position.set(bx, h * 0.5, 0); grp.add(frame);
            }
            grp.add(tow);
          }
          if (kind === 'one_world_spire') {
            const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.1, 26, 8), goldMat); sp.position.y = 81; grp.add(sp);
          }
        } else if (kind === 'turtle_ship_harbor') {
          const hull = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.2, 22), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.75 })); hull.position.y = 2.4;
          const shell = new THREE.Mesh(new THREE.SphereGeometry(6.8, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 }));
          shell.scale.set(0.82, 0.65, 1.65); shell.position.y = 4.4;
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.2, 5.2, 10), redLacquer); neck.position.set(0, 6.2, 10.8); neck.rotation.x = 0.55;
          const dragonHead = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 3.2), goldMat); dragonHead.position.set(0, 8.2, 12.6);
          grp.add(hull, shell, neck, dragonHead);
        } else if (kind === 'tokyo_tower_3d' || kind === 'eiffel_grand') {
          const isTokyo = kind === 'tokyo_tower_3d';
          const mainMat = new THREE.MeshStandardMaterial({ color: isTokyo ? 0xef4444 : 0x9ca3af, metalness: 0.52, roughness: 0.35 });
          const whiteBand = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
          const b1 = new THREE.Mesh(new THREE.CylinderGeometry(8, 18, 34, 4), mainMat); b1.rotation.y = Math.PI / 4; b1.position.y = 17;
          const b2 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 8, 34, 4), isTokyo ? whiteBand : mainMat); b2.rotation.y = Math.PI / 4; b2.position.y = 51;
          const b3 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 3.8, 34, 4), mainMat); b3.rotation.y = Math.PI / 4; b3.position.y = 85;
          const obs = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.2, 11.5), isTokyo ? whiteBand : goldMat); obs.position.y = 35;
          grp.add(b1, b2, b3, obs);
        } else if (kind === 'torii_shrine_avenue') {
          for (let k = -2; k <= 2; k++) {
            const zOff = k * 5.2;
            [-4.8, 4.8].forEach((px) => {
              const p = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.55, 9.5, 10), redLacquer); p.position.set(px, 4.75, zOff); grp.add(p);
            });
            const topBeam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.85, 0.95), redLacquer); topBeam.position.set(0, 9.6, zOff);
            const subBeam = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.55, 0.65), darkTile); subBeam.position.set(0, 7.8, zOff);
            grp.add(topBeam, subBeam);
          }
        } else if (kind === 'shibuya_neon_plaza' || kind === 'times_square_neon') {
          const tow = new THREE.Mesh(new THREE.BoxGeometry(14, 46, 14), darkTile); tow.position.y = 23; grp.add(tow);
          for (let lv = 0; lv < 4; lv++) {
            const bTex = this.buildBillboardTexture(lv + index, city);
            const screen = new THREE.Mesh(new THREE.BoxGeometry(14.6, 6.8, 14.6), new THREE.MeshBasicMaterial({ map: bTex }));
            screen.position.y = 9 + lv * 9.5;
            grp.add(screen);
          }
        } else if (kind === 'arc_de_triomphe' || kind === 'roman_triumph_arch') {
          const pL = new THREE.Mesh(new THREE.BoxGeometry(6.5, 22, 9.5), stoneMat); pL.position.set(-7.5, 11, 0);
          const pR = new THREE.Mesh(new THREE.BoxGeometry(6.5, 22, 9.5), stoneMat); pR.position.set(7.5, 11, 0);
          const attic = new THREE.Mesh(new THREE.BoxGeometry(22.5, 7.5, 10.2), stoneMat); attic.position.set(0, 24.5, 0);
          grp.add(pL, pR, attic);
        } else if (kind === 'louvre_pyramid') {
          const glassPyr = new THREE.Mesh(
            new THREE.ConeGeometry(13.5, 14.5, 4),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.1, transparent: true, opacity: 0.82 })
          );
          glassPyr.rotation.y = Math.PI / 4; glassPyr.position.y = 7.25;
          grp.add(glassPyr);
        } else if (kind === 'moulin_windmill') {
          const mill = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.8, 18, 16), redLacquer); mill.position.y = 9;
          const cap = new THREE.Mesh(new THREE.ConeGeometry(4.8, 4.5, 16), darkTile); cap.position.y = 20.2;
          const hub = new THREE.Group(); hub.position.set(0, 15.5, 5.2);
          for (let b = 0; b < 4; b++) {
            const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, 16, 0.25), goldMat);
            blade.rotation.z = (b / 4) * Math.PI * 2;
            hub.add(blade);
          }
          grp.add(mill, cap, hub);
          anim.type = 'windmill'; anim.wheel = hub;
        } else if (kind === 'big_ben_clock') {
          const tow = new THREE.Mesh(new THREE.BoxGeometry(10.5, 62, 10.5), new THREE.MeshStandardMaterial({ map: Tex.euroStone })); tow.position.y = 31;
          const clockBox = new THREE.Mesh(new THREE.BoxGeometry(11.6, 10.5, 11.6), new THREE.MeshBasicMaterial({ map: this.buildClockFaceTexture() })); clockBox.position.y = 52;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(7.6, 20, 4), darkTile); spire.rotation.y = Math.PI / 4; spire.position.y = 67;
          grp.add(tow, clockBox, spire);
        } else if (kind === 'golden_gate_tower_monument') {
          const ggOrange = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.38, roughness: 0.35 });
          [-9.5, 9.5].forEach((tx) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 76, 3.8), ggOrange);
            leg.position.set(tx, 38, 0);
            grp.add(leg);
          });
          [22, 38, 54, 70].forEach((by) => {
            const beam = new THREE.Mesh(new THREE.BoxGeometry(22.5, 2.8, 3.4), ggOrange);
            beam.position.set(0, by, 0);
            grp.add(beam);
          });
        } else if (kind === 'marina_bay_sands') {
          const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.65, roughness: 0.2 });
          const deckMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
          [-16, 0, 16].forEach((tx) => {
            const tow = new THREE.Mesh(new THREE.BoxGeometry(8.5, 56, 11), glassMat);
            tow.position.set(tx, 28, 0);
            grp.add(tow);
          });
          const skyShip = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 54, 16), deckMat);
          skyShip.rotation.z = Math.PI / 2;
          skyShip.scale.set(0.42, 1.0, 1.15);
          skyShip.position.set(3, 57.5, 0);
          grp.add(skyShip);
        } else if (kind === 'burj_khalifa') {
          const silverGlass = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8, emissiveIntensity: 0.18, metalness: 0.82, roughness: 0.15 });
          [[9.5, 34, 17], [6.8, 32, 48], [4.4, 28, 76], [2.2, 24, 100], [0.65, 22, 121]].forEach(([r, h, cy]) => {
            const tier = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, h, 6), silverGlass);
            tier.position.y = cy;
            grp.add(tier);
          });
        } else if (kind === 'giza_pyramid_monument') {
          const sandStone = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 });
          const goldCap = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.55, metalness: 0.75, roughness: 0.2 });
          const body = new THREE.Mesh(new THREE.ConeGeometry(34, 48, 4), sandStone);
          body.rotation.y = Math.PI / 4;
          body.position.y = 24;
          const apex = new THREE.Mesh(new THREE.ConeGeometry(7.2, 10.2, 4), goldCap);
          apex.rotation.y = Math.PI / 4;
          apex.position.y = 43.2;
          grp.add(body, apex);
        } else if (kind === 'rio_redeemer_monument') {
          const graniteMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85 });
          const statueMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.25, roughness: 0.35 });
          const peak = new THREE.Mesh(new THREE.ConeGeometry(24, 46, 10), graniteMat);
          peak.position.y = 23;
          const robe = new THREE.Mesh(new THREE.BoxGeometry(5.2, 22, 3.8), statueMat);
          robe.position.y = 56;
          const arms = new THREE.Mesh(new THREE.BoxGeometry(21, 3.2, 2.8), statueMat);
          arms.position.y = 62.5;
          const head = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 10), statueMat);
          head.position.y = 69.2;
          grp.add(peak, robe, arms, head);
        } else if (kind === 'oriental_pearl_tower') {
          // Shanghai: three-legged pink-pearl TV tower.
          const pinkPearl = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xdb2777, emissiveIntensity: 0.35, metalness: 0.55, roughness: 0.25 });
          const steel = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 });
          for (let l = 0; l < 3; l++) {
            const a = (l / 3) * Math.PI * 2;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.4, 30, 10), steel);
            leg.position.set(Math.cos(a) * 6.5, 14, Math.sin(a) * 6.5);
            leg.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2);
            grp.add(leg);
          }
          const core = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 78, 12), steel); core.position.y = 39;
          const pearlA = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 18), pinkPearl); pearlA.position.y = 30;
          const pearlB = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 14), pinkPearl); pearlB.position.y = 62;
          const pearlC = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), pinkPearl); pearlC.position.y = 80;
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 20, 8), steel); spire.position.y = 92;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(9.4, 0.35, 8, 32), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
          ring.rotation.x = Math.PI / 2; ring.position.y = 30;
          grp.add(core, pearlA, pearlB, pearlC, spire, ring);
          anim.type = 'torch'; anim.wheel = pearlC;
        } else if (kind === 'shanghai_tower_twist') {
          // Shanghai Tower: stacked, twisting glass floors.
          const glass = new THREE.MeshStandardMaterial({ color: 0x93c5fd, emissive: 0x1d4ed8, emissiveIntensity: 0.15, metalness: 0.85, roughness: 0.12 });
          const n = 14;
          for (let f = 0; f < n; f++) {
            const t = f / (n - 1);
            const r = 7.2 - t * 3.6;
            const slab = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r, 8.2, 7), glass);
            slab.scale.set(1, 1, 0.82);
            slab.position.y = 4.1 + f * 8.2;
            slab.rotation.y = t * 2.1;
            grp.add(slab);
          }
          const crown = new THREE.Mesh(new THREE.ConeGeometry(3.4, 9, 7), glass); crown.position.y = n * 8.2 + 4.5; crown.rotation.y = 2.1;
          grp.add(crown);
        } else if (kind === 'bund_heritage_row') {
          // The Bund: granite neoclassical facades with the Custom House clock tower.
          const granite = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 });
          const copperDome = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.45, metalness: 0.3 });
          [-15, -5, 5, 15].forEach((bx, i) => {
            const h = 16 + (i % 2) * 5;
            const b = new THREE.Mesh(new THREE.BoxGeometry(9.2, h, 9), granite); b.position.set(bx, h / 2, 0);
            grp.add(b);
            for (let c = -3; c <= 3; c += 2) {
              const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 7, 8), whiteMarble);
              col.position.set(bx + c, 4.5, 4.7); grp.add(col);
            }
            if (i === 1) {
              const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), copperDome); dome.position.set(bx, h, 0); grp.add(dome);
            }
          });
          const clockT = new THREE.Mesh(new THREE.BoxGeometry(5, 14, 5), granite); clockT.position.set(5, 28, 0);
          const face = new THREE.Mesh(new THREE.BoxGeometry(5.3, 3.6, 5.3), new THREE.MeshBasicMaterial({ map: this.buildClockFaceTexture() })); face.position.set(5, 31, 0);
          const capT = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5, 4), darkTile); capT.rotation.y = Math.PI / 4; capT.position.set(5, 37.5, 0);
          grp.add(clockT, face, capT);
        } else if (kind === 'table_mountain') {
          // Cape Town: the flat-topped mountain with a cable car up its face.
          const rock = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95, flatShading: true });
          const scrub = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.95, flatShading: true });
          const mesa = new THREE.Mesh(new THREE.CylinderGeometry(34, 52, 44, 9, 2), rock);
          mesa.scale.set(1.8, 1, 0.75); mesa.position.y = 22;
          const skirt = new THREE.Mesh(new THREE.CylinderGeometry(52, 64, 12, 9), scrub);
          skirt.scale.set(1.8, 1, 0.75); skirt.position.y = 6;
          const cloud = new THREE.Mesh(new THREE.BoxGeometry(150, 3.2, 50), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 1 }));
          cloud.position.y = 45.5;
          grp.add(mesa, skirt, cloud);
          const pA = new THREE.Vector3(-6, 8, 30), pB = new THREE.Vector3(-14, 44.5, 12);
          const cLen = pA.distanceTo(pB);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, cLen, 6), darkTile);
          cable.position.copy(pA).lerp(pB, 0.5);
          cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
          grp.add(cable);
          const gon = { mesh: new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 12), makeGlossyMat(0xef4444)), pA, pB, t: 0 };
          grp.add(gon.mesh);
          anim.type = 'cable_car'; anim.parts.push(gon);
        } else if (kind === 'bo_kaap_houses') {
          // Cape Town: Bo-Kaap's candy-coloured terrace houses.
          const cols = [0xf472b6, 0x22d3ee, 0xfacc15, 0x4ade80, 0xa78bfa, 0xfb923c, 0x60a5fa];
          for (let h = 0; h < 7; h++) {
            const house = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.5, 7), new THREE.MeshStandardMaterial({ color: cols[h], roughness: 0.6 }));
            house.position.set(-15 + h * 5, 3.25 + (h % 3) * 0.6, 0);
            const parapet = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.6, 7.2), whiteMarble);
            parapet.position.set(house.position.x, house.position.y + 3.5, 0);
            const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 0.2), darkTile);
            door.position.set(house.position.x, 1.2 + (h % 3) * 0.6, 3.55);
            grp.add(house, parapet, door);
          }
        } else if (kind === 'sydney_opera_monument') {
          const podium = new THREE.Mesh(new THREE.BoxGeometry(42, 6, 28), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 }));
          podium.position.y = 3;
          grp.add(podium);
          const sailMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef3c7, emissiveIntensity: 0.16, roughness: 0.22 });
          [[-12, 18, -0.28], [-3, 22, -0.22], [7, 20, 0.24], [15, 15, 0.30]].forEach(([sx, sh, tilt]) => {
            const sail = new THREE.Mesh(new THREE.ConeGeometry(9.5, sh, 5), sailMat);
            sail.scale.set(0.65, 1.0, 1.25);
            sail.rotation.z = tilt;
            sail.position.set(sx, 6 + sh * 0.45, 0);
            grp.add(sail);
          });
        } else if (kind === 'tower_bridge_twins') {
          [-10, 10].forEach((tx) => {
            const t = new THREE.Mesh(new THREE.BoxGeometry(6.5, 36, 6.5), stoneMat); t.position.set(tx, 18, 0);
            const sp = new THREE.Mesh(new THREE.ConeGeometry(5.0, 9, 4), new THREE.MeshStandardMaterial({ color: 0x0284c7 })); sp.rotation.y = Math.PI / 4; sp.position.set(tx, 40.5, 0);
            grp.add(t, sp);
          });
          const walkway = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 3.2), new THREE.MeshStandardMaterial({ color: 0x38bdf8 })); walkway.position.y = 29;
          grp.add(walkway);
        } else if (kind === 'piccadilly_redbooth') {
          [-5, 0, 5].forEach((bx) => {
            const booth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.2, 2.2), redLacquer); booth.position.set(bx, 2.6, 0);
            const domeTop = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8), redLacquer); domeTop.scale.set(1, 0.4, 1); domeTop.position.set(bx, 5.3, 0);
            grp.add(booth, domeTop);
          });
        } else if (kind === 'statue_of_liberty') {
          const ped = new THREE.Mesh(new THREE.BoxGeometry(12, 18, 12), stoneMat); ped.position.y = 9;
          const copperMat = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.45 });
          const robe = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.6, 20, 14), copperMat); robe.position.y = 28;
          const crown = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.5, 7), copperMat); crown.position.y = 39.5;
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 9.5, 8), copperMat); arm.position.set(2.4, 41, 0.8); arm.rotation.z = -0.22;
          const torchFlame = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 12), new THREE.MeshBasicMaterial({ color: 0xfde047 })); torchFlame.position.set(3.4, 46.2, 0.8);
          grp.add(ped, robe, crown, arm, torchFlame);
          anim.type = 'torch'; anim.wheel = torchFlame;
        } else if (kind === 'colosseum_arena' || kind === 'castel_sant_angelo') {
          const outer = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 18, 28, 1, true, 0, Math.PI * 1.45), new THREE.MeshStandardMaterial({ color: 0xfde68a, side: THREE.DoubleSide, roughness: 0.78 }));
          outer.position.y = 9;
          const inner = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 15.5, 14, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xfef3c7, side: THREE.DoubleSide, roughness: 0.82 }));
          inner.position.y = 7;
          grp.add(outer, inner);
        } else {
          const lCol = (index % 2 === 0) ? 0xef4444 : 0x06b6d4;
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.6, 26, 16), makeGlossyMat(lCol)); tower.position.y = 13;
          const lantern = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 14), new THREE.MeshBasicMaterial({ color: 0xfef08a })); lantern.position.y = 27.5;
          grp.add(tower, lantern);
        }

        grp.traverse((ch) => { if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; } });
        return { group: grp, anim };
      },

      buildCityStreetFlora(floraKind, treeCoords, parentGroup) {
        if (!treeCoords.length) return;
        const std = (o) => new THREE.MeshStandardMaterial(o);
        // Crowns are soft, rounded clumps (several overlapping balls) shaded darker underneath and
        // lighter on top through vertex colours, like stylised kart-racer trees. Pines are three
        // stacked rounded tiers. One merged geometry per kind, so it stays one instanced draw.
        const merge = (pieces) => {
          const pos = [], nrm = [], col = [];
          let minY = Infinity, maxY = -Infinity;
          pieces.forEach(({ g }) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); } });
          pieces.forEach(({ g }) => {
            const p = g.attributes.position, n = g.attributes.normal;
            for (let i = 0; i < p.count; i++) {
              const y = p.getY(i), t = (y - minY) / Math.max(0.01, maxY - minY);
              // dark core underneath, bright crown on top, a little brighter where the surface faces up
              const k = 0.62 + 0.42 * t + 0.12 * Math.max(0, n.getY(i));
              pos.push(p.getX(i), y, p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(k, k, k * 0.96);
            }
          });
          const out = new THREE.BufferGeometry();
          out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
          out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          return out;
        };
        const ball = (r, x, y, z) => ({ g: new THREE.IcosahedronGeometry(r, 1).translate(x, y, z) });
        // Four lobes of 80 triangles: 320 a crown, twice a plain ball, for up to 700 trees a city.
        const puffy = (r) => merge([ball(r, 0, 0, 0), ball(r * 0.72, r * 0.62, -r * 0.16, r * 0.22), ball(r * 0.7, -r * 0.6, -r * 0.12, -r * 0.2),
          ball(r * 0.62, r * 0.05, r * 0.5, -r * 0.05)]);
        const tiers = (r, h) => {
          const cone = (rr, hh, y) => { const g = new THREE.ConeGeometry(rr, hh, 9, 1).toNonIndexed(); g.translate(0, y, 0); g.computeVertexNormals(); return { g }; };
          return merge([cone(r, h * 0.5, 0), cone(r * 0.78, h * 0.42, h * 0.26), cone(r * 0.52, h * 0.34, h * 0.5)]);
        };
        const crown = (o) => std(Object.assign({ vertexColors: true, roughness: 0.78 }, o));
        // Each kind: [geometry, material, y, [sx, sy, sz]] for the trunk and for the crown.
        const KINDS = {
          cherry_blossom: [[new THREE.CylinderGeometry(0.16, 0.25, 2.5, 6), std({ color: 0x4a2c2a }), 1.25, [1, 1, 1]],
            [puffy(1.55), crown({ color: 0xf9a8d4, emissive: 0xf472b6, emissiveIntensity: 0.1, roughness: 0.65 }), 3.7, [1.1, 0.95, 1.1]]],
          palm_tree: [[new THREE.CylinderGeometry(0.16, 0.28, 5.4, 7), std({ color: 0x92400e }), 2.7, [1, 1, 1]],
            [new THREE.ConeGeometry(2.55, 1.35, 7), std({ color: 0x16a34a, roughness: 0.6 }), 5.5, [1.15, 0.7, 1.15]]],
          stone_pine: [[new THREE.CylinderGeometry(0.18, 0.28, 5.0, 7), std({ color: 0x5c3d24 }), 2.5, [1, 1, 1]],
            [puffy(1.9), crown({ color: 0x2f9e4f }), 5.3, [1.35, 0.55, 1.35]]],
          pine_tree: [[new THREE.CylinderGeometry(0.16, 0.24, 2.4, 6), std({ color: 0x5c3d24 }), 1.2, [1, 1, 1]],
            [tiers(1.95, 4.6), crown({ color: 0x1f8a63 }), 2.3, [1, 1, 1]]]
        };
        const parts = KINDS[floraKind] || [[new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6), std({ color: 0x5c3d24 }), 1.3, [1, 1, 1]],
          [puffy(1.45), crown({ color: 0x3fbf5a }), 3.7, [1.0, 1.05, 1.0]]];
        // City-kit trees (Astra): sculpted trunks and crowns, a few variants per kind, and a bush in
        // place of every fifth street tree. One instanced mesh per variant per map square.
        const MIX = {
          manicured_avenue: [['tree_round_a', 1, 1], ['tree_round_b', 1, 1], ['tree_tall', 0.35, 1]],
          pine_tree: [['tree_pine_a', 1, 1], ['tree_pine_b', 1, 1]],
          palm_tree: [['tree_palm_coconut', 1, 1], ['tree_palm_date', 1, 1]],
          tropical_palm: [['tree_palm_coconut', 1.3, 1], ['tree_palm_date', 0.7, 1], ['tree_round_b', 0.3, 1]],
          cherry_blossom: [['tree_blossom', 1.6, 1], ['tree_round_a', 0.4, 1]],
          stone_pine: [['tree_round_b', 1, 0.72], ['tree_tall', 0.3, 1]]
        };
        // A partial download may contain only trees for another climate.
        // Select from this city's available variants, otherwise draw its procedural trees.
        const mix = typeof CityKit === 'undefined' ? [] : (MIX[floraKind] || MIX.manicured_avenue).filter((m) => CityKit.has(m[0]));
        if (mix.length) {
          FloraLOD.reset();
          const bushes = ['bush_round', 'bush_flower'].filter((n) => CityKit.has(n));
          const tot = mix.reduce((a, m) => a + m[1], 0);
          const byKind = new Map();
          treeCoords.forEach((tc, i) => {
            const h = ((i * 2654435761) >>> 0) / 4294967296;
            let kind, squash = 1;
            if (bushes.length && i % 5 === 4) kind = bushes[i % 2 === 0 || bushes.length < 2 ? 0 : 1];
            else { let r = h * tot; for (const m of mix) { r -= m[1]; if (r <= 0) { kind = m[0]; squash = m[2]; break; } } kind = kind || mix[0][0]; }
            if (!byKind.has(kind)) byKind.set(kind, []);
            byKind.get(kind).push({ x: tc.x, z: tc.z, s: 0.88 + ((i * 7919) % 100) / 100 * 0.3, yaw: h * Math.PI * 2, squash });
          });
          const CELL = 400, dm = new THREE.Object3D(), LEAF = { cherry_blossom: 0xf9a8d4 };
          byKind.forEach((list, kind) => {
            const model = CityKit.models[kind], cells = new Map();
            list.forEach((t) => { const k = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); });
            cells.forEach((cl) => {
              let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
              cl.forEach((t) => { minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x); minZ = Math.min(minZ, t.z); maxZ = Math.max(maxZ, t.z); });
              const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
              const sphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), Math.hypot(maxX - minX, maxZ - minZ) / 2 + 10);
              const g = new THREE.BufferGeometry();
              Object.keys(model.geo.attributes).forEach((n) => g.setAttribute(n, model.geo.attributes[n]));
              g.boundingSphere = sphere.clone();
              const im = new THREE.InstancedMesh(g, model.mat, cl.length);
              const lod = [];
              cl.forEach((t, idx) => {
                dm.position.set(t.x - cx, 0, t.z - cz); dm.rotation.set(0, t.yaw, 0); dm.scale.set(t.s, t.s * t.squash, t.s);
                dm.updateMatrix(); im.setMatrixAt(idx, dm.matrix);
                const flora = { m: dm.matrix.clone(), wx: t.x, wz: t.z };
                lod.push(flora);
                SolidScenery.addPlant(kind, model, flora, t.s, t.yaw, LEAF[floraKind] || 0x4ade80);
              });
              im.instanceMatrix.needsUpdate = true;
              im.position.set(cx, 0, cz);
              im.castShadow = true; im.receiveShadow = true; im.frustumCulled = true;
              im.userData.floraChunk = true;
              parentGroup.add(im);
              // the light stand-in drawn for the trees of this chunk that are far from the camera
              const pg = FloraLOD.proxyGeo(kind), pgc = new THREE.BufferGeometry();
              Object.keys(pg.attributes).forEach((n) => pgc.setAttribute(n, pg.attributes[n]));
              pgc.boundingSphere = sphere.clone();
              const px = new THREE.InstancedMesh(pgc, FloraLOD._proxyMat, cl.length);
              px.position.set(cx, 0, cz); px.count = 0; px.visible = false; px.receiveShadow = true; px.frustumCulled = true;
              px.userData.floraChunk = true;
              parentGroup.add(px);
              FloraLOD.add(im, px, lod);
            });
          });
          return;
        }
        // Trees are grouped by map square so the renderer can skip the squares that are off screen
        // (and outside the shadow area) instead of drawing every tree in the city each frame.
        const CELL = 400, cells = new Map();
        // Trunks are a few triangles each: one mesh for the whole city costs less than a draw per square.
        {
          const [geo, mat, y, sc] = parts[0], dmT = new THREE.Object3D();
          const trunks = new THREE.InstancedMesh(geo, mat, treeCoords.length);
          treeCoords.forEach((tc, idx) => { dmT.position.set(tc.x, y, tc.z); dmT.scale.set(sc[0], sc[1], sc[2]); dmT.updateMatrix(); trunks.setMatrixAt(idx, dmT.matrix); });
          trunks.instanceMatrix.needsUpdate = true; trunks.castShadow = true; trunks.frustumCulled = false;
          parentGroup.add(trunks);
          SolidScenery.addProceduralTrunks(geo, y, sc, treeCoords);
        }
        treeCoords.forEach((tc) => {
          const k = Math.floor(tc.x / CELL) + ',' + Math.floor(tc.z / CELL);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(tc);
        });
        const dm = new THREE.Object3D();
        cells.forEach((list) => {
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          list.forEach((tc) => { minX = Math.min(minX, tc.x); maxX = Math.max(maxX, tc.x); minZ = Math.min(minZ, tc.z); maxZ = Math.max(maxZ, tc.z); });
          const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
          const sphere = new THREE.Sphere(new THREE.Vector3(0, 3.5, 0), Math.hypot(maxX - minX, maxZ - minZ) / 2 + 7);
          parts.slice(1).forEach(([geo, mat, y, sc]) => {
            // A light copy of the geometry so each square carries its own culling sphere.
            const g = new THREE.BufferGeometry();
            g.setIndex(geo.index);
            Object.keys(geo.attributes).forEach((n) => g.setAttribute(n, geo.attributes[n]));
            g.boundingSphere = sphere.clone();
            const im = new THREE.InstancedMesh(g, mat, list.length);
            list.forEach((tc, idx) => {
              dm.position.set(tc.x - cx, y, tc.z - cz); dm.scale.set(sc[0], sc[1], sc[2]); dm.updateMatrix(); im.setMatrixAt(idx, dm.matrix);
            });
            im.instanceMatrix.needsUpdate = true;
            im.position.set(cx, 0, cz);
            if ('boundingSphere' in im) im.boundingSphere = sphere.clone();
            im.castShadow = true; im.frustumCulled = true;
            im.userData.floraChunk = true;
            parentGroup.add(im);
          });
        });
      }
    };

    // =========================================================================
    // 7A-2. REALISTIC WATERLINE SUBMERSION COLLAR & V-WAKE
    // =========================================================================
    function buildPlayerWaterSubmergeWakeGroup() {
      const grp = new THREE.Group();
      const foamMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
      const cyanRippleMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });

      const innerCollar = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.65, 28).rotateX(-Math.PI / 2), foamMat);
      const outerRipple = new THREE.Mesh(new THREE.RingGeometry(1.85, 2.45, 28).rotateX(-Math.PI / 2), cyanRippleMat);
      outerRipple.position.y = -0.01;

      const wakeWingGeo = new THREE.PlaneGeometry(0.48, 5.2).rotateX(-Math.PI / 2);
      const wakeL = new THREE.Mesh(wakeWingGeo, foamMat);
      wakeL.position.set(-1.35, 0.01, -2.1); wakeL.rotation.y = 0.34;
      const wakeR = new THREE.Mesh(wakeWingGeo, foamMat);
      wakeR.position.set(1.35, 0.01, -2.1); wakeR.rotation.y = -0.34;

      grp.add(innerCollar, outerRipple, wakeL, wakeR);
      grp.visible = false;
      grp.userData = { innerCollar, outerRipple, wakeL, wakeR };
      return grp;
    }

    // =========================================================================
    // 7A-2. MONSTER LIMBS: the wheels and legs under a sculpted monster. Each city has its own wheel and
    //       leg. A wheel is two meshes (rubber, metal with vertex colours) shared by all wheels of that
    //       monster; a leg is one mesh per moving part, on the same hip and shin pivots the gait turns.
    // =========================================================================
    const MonsterLimbs = {
      // spokes, twist (rad from hub to rim), taper (rim width / hub width), hole (inner radius of the tyre),
      // lugs: 0 slick, 1 road, 2 off-road; band: a wagon wheel, an iron tyre instead of rubber
      WHEELS: {
        joseon_hwacha: { n: 10, wide: 0.10, taper: 0.8, hole: 0.80, metal: 0x7a4a26, lip: 0xb98a3a, hub: 0xb98a3a, band: 0x3b3f46, rough: 0.7, shine: 0.1 },
        rome_scythe: { n: 8, wide: 0.13, taper: 0.7, hole: 0.80, metal: 0xa8703a, lip: 0xd9a04e, hub: 0xd9a04e, band: 0x4a3a30, rough: 0.42, shine: 0.6 },
        tokyo_mecha: { n: 10, wide: 0.085, taper: 0.7, hole: 0.76, metal: 0x20242c, lip: 0xff2f8f, hub: 0xff2f8f, lugs: 1 },
        nyc_bull: { n: 5, wide: 0.24, taper: 1.25, hole: 0.62, metal: 0xd6dae0, lip: 0xf5b81c, hub: 0x2a2d33, lugs: 2 },
        london_siege: { n: 8, wide: 0.24, taper: 1.7, hole: 0.66, metal: 0xa31621, lip: 0xd9b45a, hub: 0xd9b45a, lugs: 1 },
        busan_shark: { n: 5, wide: 0.20, taper: 0.6, twist: 0.5, hole: 0.64, metal: 0xc9d6e2, lip: 0x2d6fb0, hub: 0xe23b3b, lugs: 2 },
        sg_merlion: { n: 7, wide: 0.15, taper: 0.7, twist: 0.42, hole: 0.68, metal: 0xe6ebee, lip: 0x3f98a8, hub: 0xf08a2c, lugs: 1 },
        shanghai_dragon: { n: 8, wide: 0.13, taper: 0.9, twist: 0.6, hole: 0.70, metal: 0xe2ab3a, lip: 0xc62a22, hub: 0xc62a22, lugs: 1 },
        rio_dragon: { n: 7, wide: 0.17, taper: 0.7, twist: 0.7, hole: 0.68, metal: 0xe8b63c, lip: 0x1f9d6a, hub: 0x2878d0, lugs: 1 },
        dubai_falcon: { n: 14, wide: 0.075, taper: 1.3, twist: 0.35, hole: 0.72, metal: 0xe3c184, lip: 0xf0a02c, hub: 0x3a3f48, lugs: 1 },
        cape_rhino: { n: 6, wide: 0.22, taper: 1.0, hole: 0.60, metal: 0x4a4f57, lip: 0x9aa1ab, hub: 0xc65a24, lugs: 2, bolts: 12 },
        sydney_roo: { n: 6, wide: 0.2, taper: 1.1, hole: 0.60, metal: 0x8c9097, lip: 0xa83226, hub: 0x2a2d33, lugs: 2, bolts: 12 },
        sf_crawler: { n: 8, wide: 0.15, taper: 0.9, hole: 0.64, metal: 0xd8452a, lip: 0xe9dcc0, hub: 0xe9dcc0, lugs: 2 },
        _: { n: 5, wide: 0.2, taper: 0.8, hole: 0.66, metal: 0xc9ced6, lip: 0xe5e9ee, hub: 0x2a2d33, lugs: 1 }
      },
      // main: the plates; joint: the balls and pins; bone: the shaft under the plates; foot: claw or point
      LEGS: {
        paris_clockwork: { main: 0xb7812f, joint: 0xe6bd63, bone: 0x3d342b, foot: 'claw', gear: 9 },
        cairo_scarab: { main: 0x1c3f9e, joint: 0xe0a63c, bone: 0x14203f, foot: 'point', spur: true },
        tongyeong_turtle: { main: 0x5c6b52, joint: 0xb98a3a, bone: 0x33383a, foot: 'claw' },
        sf_crawler: { main: 0xd3281d, joint: 0xf3dcc0, bone: 0x7c1510, foot: 'point', spur: true, rough: 0.35, shine: 0.05 },
        sydney_roo: { main: 0x9a3226, joint: 0xb9bec6, bone: 0x2c2f35, foot: 'claw' },
        _: { main: 0x64748b, joint: 0xd5dae1, bone: 0x23272f, foot: 'claw' }
      },

      // Joins parts [geometry, colour] into one geometry with vertex colours.
      join(parts) {
        const list = parts.map(([g, c]) => [g.index ? g.toNonIndexed() : g, new THREE.Color(c).convertSRGBToLinear()]);
        const n = list.reduce((a, [g]) => a + g.attributes.position.count, 0);
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
        let o = 0;
        list.forEach(([g, c], k) => {
          pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
          for (let i = 0; i < g.attributes.position.count; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
          o += g.attributes.position.count;
          g.dispose(); parts[k][0].dispose();
        });
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        out.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return out;
      },
      // A solid of revolution round the axle (x). pts: [radius, x]
      _turn(pts, seg) { return new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2); },

      // The wheels of one monster: call it once, then make() for each wheel.
      wheelSet(theme, R, W) {
        const S = this.WHEELS[theme] || this.WHEELS._, h = W / 2, ri = R * S.hole, seg = 28, rubber = [], metal = [];
        const tc = S.band || 0x1b1c1f;
        rubber.push([this._turn(S.band
          ? [[ri, -h * 0.9], [R * 0.985, -h * 0.95], [R, -h * 0.8], [R, h * 0.8], [R * 0.985, h * 0.95], [ri, h * 0.9]]
          : [[ri, -h * 0.84], [ri + (R - ri) * 0.45, -h * 1.02], [R * 0.95, -h * 0.94], [R * 0.995, -h * 0.72], [R, 0], [R * 0.995, h * 0.72], [R * 0.95, h * 0.94], [ri + (R - ri) * 0.45, h * 1.02], [ri, h * 0.84]], seg), tc]);
        const lugs = S.lugs === 2 ? 16 : S.lugs ? 22 : 0;
        for (let k = 0; k < lugs; k++) for (const side of [-1, 1]) {
          const big = S.lugs === 2, g = new THREE.BoxGeometry(W * (big ? 0.46 : 0.36), R * (big ? 0.075 : 0.03), R * (big ? 0.15 : 0.1));
          g.rotateY(side * 0.35); g.translate(side * W * (big ? 0.27 : 0.22), R * (big ? 1.005 : 0.995), 0);
          g.rotateX((k + (side > 0 ? 0.5 : 0)) / lugs * Math.PI * 2);
          rubber.push([g, big ? 0x2a2b2f : 0x232428]);
        }
        // Barrel, lips and a brake disc behind the spokes, so light shows depth through them.
        metal.push([this._turn([[ri * 1.01, -h * 0.86], [ri * 0.93, -h * 0.74], [ri * 0.9, 0], [ri * 0.93, h * 0.74], [ri * 1.01, h * 0.86]].reverse(), seg), 0x34373d]);
        metal.push([new THREE.CylinderGeometry(ri * 0.62, ri * 0.62, W * 0.16, seg).rotateZ(Math.PI / 2), S.band ? 0x3a2818 : 0x6d727a]);
        const twist = S.twist || 0;
        for (const side of [-1, 1]) {
          metal.push([new THREE.TorusGeometry(ri * 0.985, R * 0.032, 6, seg).rotateY(Math.PI / 2).translate(side * h * 0.86, 0, 0), S.lip]);
          for (let k = 0; k < S.n; k++) {
            const g = new THREE.BoxGeometry(W * 0.17, ri * 0.86, 1, 1, 5, 1), a = g.attributes.position;
            for (let i = 0; i < a.count; i++) {
              const t = a.getY(i) / (ri * 0.86) + 0.5, w = R * S.wide * (1 + (S.taper - 1) * t), rad = ri * (0.12 + 0.86 * t);
              // the spokes start at the hub and dish outward to the lip
              const ang = (k / S.n) * Math.PI * 2 + twist * side * t * t + a.getZ(i) * w / Math.max(rad, ri * 0.2);
              a.setXYZ(i, side * h * (0.5 + 0.26 * t * t) + a.getX(i) * (1 - 0.35 * t), Math.cos(ang) * rad, Math.sin(ang) * rad);
            }
            g.computeVertexNormals();
            metal.push([g, S.metal]);
          }
          metal.push([new THREE.CylinderGeometry(ri * 0.17, ri * 0.24, W * 0.22, 14).rotateZ(-side * Math.PI / 2).translate(side * h * 0.72, 0, 0), S.hub]);
          metal.push([new THREE.SphereGeometry(ri * 0.13, 10, 8).scale(0.7, 1, 1).translate(side * h * 0.94, 0, 0), S.lip]);
          for (let k = 0; k < (S.bolts || 0); k++) metal.push([new THREE.BoxGeometry(W * 0.07, R * 0.05, R * 0.05).translate(side * h * 0.94, ri * 0.985, 0).rotateX(k / S.bolts * Math.PI * 2), 0xdfe3e8]);
        }
        const tireMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.band ? 0.55 : 0.86, metalness: S.band ? 0.5 : 0 });
        const rimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.rough || 0.3, metalness: S.shine != null ? S.shine : 0.55 });
        const tireGeo = this.join(rubber), rimGeo = this.join(metal);
        return () => {
          const g = new THREE.Group(), rim = new THREE.Mesh(rimGeo, rimMat);
          rim.userData.noShadow = true;   // inside the tyre's outline
          g.add(new THREE.Mesh(tireGeo, tireMat), rim);
          return g;
        };
      },

      // A bent limb: round sections of radius rad[i] along the points, smoothed.
      _limb(pts, rad, seg) {
        const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = seg || 10, ring = 10;
        const fr = curve.computeFrenetFrames(n, false), pos = [], idx = [], P = new THREE.Vector3(), N = new THREE.Vector3();
        for (let i = 0; i <= n; i++) {
          const t = i / n, f = t * (rad.length - 1), a = Math.min(rad.length - 2, Math.floor(f)), k = f - a, s = k * k * (3 - 2 * k), r = rad[a] + (rad[a + 1] - rad[a]) * s;
          curve.getPointAt(t, P);
          for (let j = 0; j < ring; j++) {
            const g = j / ring * Math.PI * 2;
            N.copy(fr.normals[i]).multiplyScalar(Math.cos(g) * r).addScaledVector(fr.binormals[i], Math.sin(g) * r).add(P);
            pos.push(N.x, N.y, N.z);
            if (i < n) { const q = i * ring + j, e = i * ring + (j + 1) % ring; idx.push(q, e, q + ring, e, e + ring, q + ring); }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
        return g;
      },

      legMaterial(theme) {
        const S = this.LEGS[theme] || this.LEGS._;
        return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.rough || 0.36, metalness: S.shine != null ? S.shine : 0.5 });
      },
      // An insect leg: up and out from the hip, over a raised knee, down to a planted foot.
      // The hip is the origin; the foot stands 1.12 below it.
      leg(theme, s, mat) {
        const S = this.LEGS[theme] || this.LEGS._, thigh = [], shin = [], knee = [s * 0.98, 0.42, 0];
        const ball = (r, x, y, z, c, l) => l.push([new THREE.SphereGeometry(r, 14, 10).translate(x, y, z), c]);
        const pin = (r, w, x, y, c, l) => l.push([new THREE.CylinderGeometry(r, r, w, 14).rotateX(Math.PI / 2).translate(x, y, 0), c]);
        ball(0.24, 0, 0, 0, S.bone, thigh);
        thigh.push([new THREE.TorusGeometry(0.23, 0.045, 6, 16).rotateY(Math.PI / 2).translate(s * 0.1, 0.03, 0), S.joint]);
        thigh.push([this._limb([[0, 0, 0], [s * 0.42, 0.34, 0], [s * 0.8, 0.46, 0], knee], [0.17, 0.15, 0.13, 0.12]), S.bone]);
        // the plate over the thigh and the one down the shin
        thigh.push([this._limb([[s * 0.16, 0.2, 0], [s * 0.42, 0.42, 0], [s * 0.72, 0.53, 0], [s * 0.88, 0.5, 0]], [0.1, 0.235, 0.215, 0.06]), S.main]);
        thigh.push([this._limb([[s * 0.1, -0.12, 0.13], [s * 0.45, 0.1, 0.13], [s * 0.86, 0.3, 0.1]], [0.045, 0.045, 0.045], 6), S.joint]);
        pin(0.165, 0.3, knee[0], knee[1], S.joint, shin); pin(0.1, 0.37, knee[0], knee[1], S.bone, shin); pin(0.045, 0.41, knee[0], knee[1], S.joint, shin);
        for (let k = 0; k < (S.gear || 0); k++) for (const z of [-0.13, 0.13]) shin.push([new THREE.BoxGeometry(0.06, 0.08, 0.06).translate(0, 0.19, z).rotateZ(k / S.gear * Math.PI * 2).translate(knee[0], knee[1], 0), S.joint]);
        const K = (x, y, z) => [knee[0] + s * x, knee[1] + y, z || 0];
        shin.push([this._limb([K(0, 0), K(0.24, -0.4), K(0.32, -0.95), K(0.27, -1.36)], [0.12, 0.1, 0.085, 0.07]), S.bone]);
        shin.push([this._limb([K(0.05, 0.02), K(0.26, -0.3), K(0.36, -0.75), K(0.34, -1.08)], [0.08, 0.2, 0.165, 0.05]), S.main]);
        if (S.spur) for (const [y, l] of [[-0.42, 0.2], [-0.72, 0.16]]) shin.push([new THREE.ConeGeometry(0.06, l, 6).rotateZ(-s * 1.9).translate(...K(0.47, y)), S.joint]);
        if (S.foot === 'point') {
          shin.push([this._limb([K(0.28, -1.12), K(0.25, -1.32), K(0.14, -1.55)], [0.13, 0.1, 0.015], 6), S.joint]);
        } else {
          ball(0.13, ...K(0.27, -1.34), S.joint, shin);
          for (const a of [-0.75, 0, 0.75]) shin.push([this._limb([K(0.27, -1.36), K(0.27 + Math.cos(a) * 0.2, -1.4, Math.sin(a) * 0.2), K(0.27 + Math.cos(a) * 0.38, -1.54, Math.sin(a) * 0.38)], [0.09, 0.08, 0.02], 6), S.joint]);
          shin.push([this._limb([K(0.27, -1.36), K(0.12, -1.44), K(0.04, -1.54)], [0.08, 0.06, 0.02], 5), S.joint]);
        }
        const hipPivot = new THREE.Group(), shinPivot = new THREE.Group();
        shinPivot.position.set(...knee);
        hipPivot.add(new THREE.Mesh(this.join(thigh), mat), shinPivot);
        const sg = this.join(shin); sg.translate(-knee[0], -knee[1], 0);
        shinPivot.add(new THREE.Mesh(sg, mat));
        return { hipPivot, shinPivot, sideSign: s };
      }
    };

    // =========================================================================
    // 7A-3. 9 DEFORMABLE CITY RUNAWAY BOSSES (Real-Time Vertex Crumple + Nitro!)
    // =========================================================================
    const CityBossFactory = {
      buildBoss3D(bossSpec) {
        const grp = new THREE.Group();
        const chassis = new THREE.Group();
        // COLOSSAL 1.92x RAID-BOSS SCALE!
        chassis.scale.setScalar(1.92 * ((bossSpec && bossSpec.scaleMult) || 1));
        grp.add(chassis);

        const kind = (bossSpec && bossSpec.kind) || 'cyber_limo';
        const theme = (bossSpec && bossSpec.cityTheme) || 'seoul_cyber';
        const loco = (bossSpec && bossSpec.locomotion) || 'wheels';
        const pHex = (bossSpec && bossSpec.primaryHex) || 0xfacc15;
        const aHex = (bossSpec && bossSpec.accentHex) || 0xef4444;

        const mainMat = makeGlossyMat(pHex);
        const accentMat = makeGlossyMat(aHex);
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.88, roughness: 0.14 });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.55 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.65 });
        const coreGlowMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, fog: false });
        const flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 });
        const nitroBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0 });

        const wheels = [];
        const legs = [];
        const spinRotors = [];
        const flapWings = [];
        const detachablePanels = [];
        const deformMeshes = [];
        let hoodPivot = new THREE.Group();
        let wingMesh = null;
        let bumperF = null;
        let zRear = -2.6, zFront = 2.6;

        const sculpt = MonsterModelVault.get(theme);
        if (sculpt) {
          zRear = -sculpt.cfg.len / 2; zFront = sculpt.cfg.len / 2;
          chassis.add(sculpt.mesh);
          deformMeshes.push(...sculpt.meshes);
          chassis.userData.sculptMeshes = sculpt.meshes;   // MonsterFace finds the face on these
        } else if (kind === 'cyber_limo') {
          zRear = -3.35; zFront = 3.35;
          const body = new THREE.Mesh(makeDeformableBoxGeo(2.45, 0.92, 6.5, 7, 3, 12), mainMat); body.position.y = 0.86;
          const cab = new THREE.Mesh(makeDeformableBoxGeo(2.08, 0.70, 3.8, 6, 3, 8), glassMat); cab.position.set(0, 1.56, -0.2);
          hoodPivot.position.set(0, 1.28, 1.6);
          const hood = new THREE.Mesh(makeDeformableBoxGeo(2.22, 0.18, 1.55, 5, 2, 5), mainMat); hood.position.set(0, 0.04, 0.80);
          hoodPivot.add(hood);
          const underGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 7.0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: aHex, transparent: true, opacity: 0.58, depthWrite: false })); underGlow.position.y = 0.06; underGlow.userData.noShadow = true;
          wingMesh = new THREE.Mesh(makeDeformableBoxGeo(2.68, 0.15, 0.52, 5, 2, 2), accentMat); wingMesh.position.set(0, 1.65, -3.1);
          chassis.add(body, cab, hoodPivot, underGlow, wingMesh);
          deformMeshes.push(body, cab, hood, wingMesh);
        } else if (kind === 'tiger_chariot') {
          zRear = -2.65; zFront = 2.75;
          const deck = new THREE.Mesh(makeDeformableBoxGeo(2.58, 0.98, 5.2, 7, 3, 10), mainMat); deck.position.y = 0.92;
          const pavilion = new THREE.Mesh(makeDeformableBoxGeo(2.15, 1.28, 2.8, 5, 3, 6), accentMat); pavilion.position.set(0, 2.0, -0.3);
          const paljakRoof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.22, 4), darkMat); paljakRoof.rotation.y = Math.PI / 4; paljakRoof.scale.set(1.18, 1, 1.38); paljakRoof.position.set(0, 3.12, -0.3);
          hoodPivot.position.set(0, 1.30, 2.0);
          const tigerHead = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 12), makeGlossyMat(0xf8fafc)); tigerHead.position.set(0, 0.05, 0.78);
          hoodPivot.add(tigerHead);
          wingMesh = paljakRoof;
          chassis.add(deck, pavilion, paljakRoof, hoodPivot);
          deformMeshes.push(deck, pavilion);
        } else if (kind === 'shark_buggy') {
          zRear = -2.65; zFront = 2.75;
          const hullGeo = new THREE.ConeGeometry(1.55, 5.6, 14, 6).rotateX(Math.PI / 2);
          hullGeo.userData.origPos = new Float32Array(hullGeo.attributes.position.array);
          const hull = new THREE.Mesh(hullGeo, mainMat); hull.scale.set(1.15, 0.78, 1.0); hull.position.set(0, 1.15, 0.2);
          const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.95, 4), accentMat); dorsalFin.position.set(0, 2.45, -0.4); dorsalFin.rotation.x = -0.28;
          const jawLower = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.28, 1.55), chromeMat); jawLower.position.set(0, 0.72, 2.25);
          flapWings.push({ mesh: jawLower, axis: 'x', base: 0.12, amp: 0.28 });
          chassis.add(hull, dorsalFin, jawLower);
          deformMeshes.push(hull);
        } else if (kind === 'turtle_mech') {
          zRear = -2.85; zFront = 2.95;
          const base = new THREE.Mesh(makeDeformableBoxGeo(2.68, 0.92, 5.4, 6, 3, 10), darkMat); base.position.y = 1.05;
          const shellGeo = new THREE.SphereGeometry(1.98, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
          shellGeo.userData.origPos = new Float32Array(shellGeo.attributes.position.array);
          const ironShell = new THREE.Mesh(shellGeo, mainMat);
          ironShell.scale.set(0.96, 0.82, 1.50); ironShell.position.y = 1.42;
          hoodPivot.position.set(0, 1.85, 2.15);
          const headSculpt = new THREE.Mesh(makeDeformableBoxGeo(1.05, 1.05, 1.45, 3, 3, 3), accentMat); headSculpt.position.set(0, 0.55, 0.82);
          hoodPivot.add(headSculpt);
          chassis.add(base, ironShell, hoodPivot);
          deformMeshes.push(base, ironShell, headSculpt);
        } else if (kind === 'bosozoku_gt') {
          zRear = -2.60; zFront = 2.65;
          const low = new THREE.Mesh(makeDeformableBoxGeo(2.52, 0.84, 5.0, 7, 3, 10), mainMat); low.position.y = 0.82;
          const cab = new THREE.Mesh(makeDeformableBoxGeo(2.02, 0.68, 2.45, 5, 3, 6), glassMat); cab.position.set(0, 1.48, -0.15);
          hoodPivot.position.set(0, 1.18, 0.9);
          const hood = new THREE.Mesh(makeDeformableBoxGeo(2.26, 0.16, 1.48, 5, 2, 5), mainMat); hood.position.set(0, 0.02, 0.72);
          hoodPivot.add(hood);
          bumperF = new THREE.Mesh(makeDeformableBoxGeo(2.75, 0.22, 0.92, 5, 2, 2), accentMat); bumperF.position.set(0, 0.44, 2.60);
          wingMesh = new THREE.Mesh(makeDeformableBoxGeo(2.88, 0.16, 0.60, 5, 2, 2), accentMat); wingMesh.position.set(0, 2.02, -2.28);
          [-0.65, 0.65].forEach((px) => {
            const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.8, 10), chromeMat);
            pipe.position.set(px, 1.75, -2.58); pipe.rotation.x = -0.20; chassis.add(pipe);
          });
          chassis.add(low, cab, hoodPivot, bumperF, wingMesh);
          deformMeshes.push(low, cab, hood, bumperF, wingMesh);
        } else if (kind === 'royal_double_decker') {
          zRear = -3.45; zFront = 3.55;
          const b1 = new THREE.Mesh(makeDeformableBoxGeo(2.62, 3.72, 6.8, 6, 5, 12), mainMat); b1.position.y = 2.22;
          const goldBand = new THREE.Mesh(makeDeformableBoxGeo(2.66, 0.34, 6.84, 6, 2, 12), accentMat); goldBand.position.y = 2.22;
          const win1 = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.86, 5.8), glassMat); win1.position.y = 1.50;
          const win2 = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.86, 5.8), glassMat); win2.position.y = 3.22;
          // Rotating Siege Roof Cannon Turret!
          const turretGrp = new THREE.Group(); turretGrp.position.set(0, 4.25, -0.4);
          const tDome = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.55, 12), accentMat);
          const tBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 2.4, 10).rotateX(Math.PI / 2), chromeMat);
          tBarrel.position.set(0, 0.1, -1.2);
          turretGrp.add(tDome, tBarrel);
          spinRotors.push({ mesh: turretGrp, axis: 'y', speed: 1.8 });
          chassis.add(b1, goldBand, win1, win2, turretGrp);
          deformMeshes.push(b1, goldBand);
        } else {
          zRear = -2.60; zFront = 2.60;
          const wheelR = kind === 'monster_cab' ? 0.74 : 0.56;
          const low = new THREE.Mesh(makeDeformableBoxGeo(2.48, 0.92, 5.05, 7, 3, 10), mainMat); low.position.y = wheelR + 0.42;
          const cab = new THREE.Mesh(makeDeformableBoxGeo(1.98, 0.76, 2.42, 5, 3, 6), glassMat); cab.position.set(0, wheelR + 1.18, -0.2);
          hoodPivot.position.set(0, wheelR + 0.88, 0.85);
          const hood = new THREE.Mesh(makeDeformableBoxGeo(2.20, 0.18, 1.48, 5, 2, 5), mainMat); hood.position.set(0, 0.04, 0.70);
          const blower = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 1.12), chromeMat); blower.position.set(0, 0.28, 0.50);
          hoodPivot.add(hood, blower);
          wingMesh = new THREE.Mesh(makeDeformableBoxGeo(2.65, 0.18, 0.55, 5, 2, 2), accentMat); wingMesh.position.set(0, wheelR + 1.32, -2.28);
          chassis.add(low, cab, hoodPivot, wingMesh);
          deformMeshes.push(low, cab, hood, wingMesh);
        }

        // =====================================================================
        // LOCOMOTION: SPOKED MONSTER WHEELS AND/OR ARTICULATED WALKING LEGS!
        // =====================================================================
        const legMat = /legs/.test(loco) ? MonsterLimbs.legMaterial(theme) : null;
        if (loco === 'walker_legs') {
          [-1.85, 0.0, 1.85].forEach((lz, lIdx) => {
            [-1, 1].forEach((sideSign) => {
              const legObj = MonsterLimbs.leg(theme, sideSign, legMat);
              legObj.hipPivot.position.set(sideSign * 1.05, 1.15, lz);
              legObj.phaseOffset = (lIdx * 1.05) + (sideSign > 0 ? Math.PI : 0);
              chassis.add(legObj.hipPivot);
              legs.push(legObj);
            });
          });
        } else {
          const wRad = sculpt ? sculpt.cfg.wRad : (kind === 'monster_cab' ? 0.72 : (kind === 'cyber_limo' ? 0.50 : 0.58));
          const zPositions = sculpt ? sculpt.cfg.wheelZ : (kind === 'cyber_limo' ? [-2.2, 0, 2.2] : [-1.68, 1.68]);
          const wX = sculpt ? sculpt.cfg.wheelX : 1.34, makeWheel = MonsterLimbs.wheelSet(theme, wRad, 0.44);
          zPositions.forEach((wz) => {
            [-wX, wX].forEach((wx) => {
              const wh = makeWheel();
              wh.position.set(wx, wRad, wz);
              chassis.add(wh);
              wheels.push(wh);
              // Roman Colosseum Spinning Wheel Scythes!
              if (theme === 'rome_scythe') {
                const scythe = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1.05, 4, 1).scale(1, 1, 0.4), chromeMat);
                scythe.rotation.z = wx > 0 ? -Math.PI / 2 : Math.PI / 2;
                scythe.position.x = wx > 0 ? 0.52 : -0.52;
                wh.add(scythe);
              }
            });
          });
          if (loco === 'hybrid_legs') {
            [-1.1, 1.1].forEach((lz, lIdx) => {
              [-1, 1].forEach((sideSign) => {
                const legObj = MonsterLimbs.leg(theme, sideSign, legMat);
                legObj.hipPivot.position.set(sideSign * 1.18, 1.18, lz);
                legObj.phaseOffset = lIdx * Math.PI + (sideSign > 0 ? 1.5 : 0);
                chassis.add(legObj.hipPivot);
                legs.push(legObj);
              });
            });
          }
        }

        // =====================================================================
        // CITY-DISTINCTIVE ANIMATED SIGNATURE GADGETS!
        // =====================================================================
        if (sculpt) {
          // The sculpted body already carries its signature parts (horns, cannon).
        } else if (theme === 'tuscany_windmill') {
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.2, 8), darkMat); mast.position.set(0, 2.3, -1.1);
          const rotor = new THREE.Group(); rotor.position.set(0, 3.15, -1.35);
          for (let s = 0; s < 4; s++) {
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.35, 0.08), accentMat);
            blade.rotation.z = (s * Math.PI) / 2;
            rotor.add(blade);
          }
          chassis.add(mast, rotor);
          spinRotors.push({ mesh: rotor, axis: 'z', speed: 4.8 });
        } else if (theme === 'alps_yeti') {
          const drill = new THREE.Mesh(new THREE.ConeGeometry(0.78, 2.15, 8).rotateX(Math.PI / 2), chromeMat);
          drill.position.set(0, 1.15, zFront + 0.95);
          chassis.add(drill);
          spinRotors.push({ mesh: drill, axis: 'z', speed: 11.0 });
        } else if (theme === 'paris_clockwork') {
          [-1.42, 1.42].forEach((gx) => {
            const gear = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.16, 6, 12), accentMat);
            gear.rotation.y = Math.PI / 2;
            gear.position.set(gx, 1.65, 0);
            chassis.add(gear);
            spinRotors.push({ mesh: gear, axis: 'x', speed: 3.6 });
          });
        } else if (theme === 'nyc_bull') {
          [-0.85, 0.85].forEach((hx) => {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.65, 8), chromeMat);
            horn.position.set(hx, 1.35, zFront + 0.45);
            horn.rotation.set(0.85, 0, hx > 0 ? -0.45 : 0.45);
            chassis.add(horn);
          });
        } else if (theme === 'dubai_falcon') {
          [-1.35, 1.35].forEach((tx) => {
            const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.85, 12).rotateX(Math.PI / 2), chromeMat);
            pod.position.set(tx, 1.55, -1.65);
            const fan = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.12), accentMat);
            fan.position.set(tx, 1.55, -0.70);
            chassis.add(pod, fan);
            spinRotors.push({ mesh: fan, axis: 'z', speed: 14.0 });
          });
        } else if (theme === 'rio_dragon') {
          [-1, 1].forEach((ws) => {
            const wFlap = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 1.45), accentMat);
            wFlap.position.set(ws * 1.85, 1.85, -0.3);
            chassis.add(wFlap);
            flapWings.push({ mesh: wFlap, axis: 'z', base: ws * 0.25, amp: ws * 0.42 });
          });
        } else if (theme === 'sydney_roo') {
          const boom = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.16, 6, 12, Math.PI * 1.25), accentMat);
          boom.rotation.x = Math.PI / 2;
          boom.position.set(0, 2.75, -0.4);
          chassis.add(boom);
          spinRotors.push({ mesh: boom, axis: 'y', speed: 8.5 });
        } else if (theme === 'joseon_hwacha') {
          const rack = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.75, 1.15), darkMat);
          rack.position.set(0, 3.55, -0.5);
          chassis.add(rack);
        } else if (theme === 'shanghai_dragon') {
          // Lion-dance dragon head with a fluttering whisker mane.
          const head = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 1.2), accentMat);
          head.position.set(0, 2.05, zFront + 0.35);
          const jaw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 1.0), mainMat);
          jaw.position.set(0, 1.42, zFront + 0.55);
          chassis.add(head, jaw);
          [-0.7, 0.7].forEach((hx) => {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 6), chromeMat);
            horn.position.set(hx, 2.85, zFront + 0.1); horn.rotation.x = -0.5;
            const whisker = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 0.12), accentMat);
            whisker.position.set(hx * 1.6, 1.85, zFront + 0.75);
            chassis.add(horn, whisker);
            flapWings.push({ mesh: whisker, axis: 'z', base: hx > 0 ? -0.15 : 0.15, amp: hx > 0 ? 0.35 : -0.35 });
          });
          flapWings.push({ mesh: jaw, axis: 'x', base: 0.05, amp: 0.22 });
        } else if (theme === 'cape_rhino') {
          // Armoured rhino horn ram and a rolling dust drum.
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.9, 8), chromeMat);
          horn.rotation.x = Math.PI / 2 - 0.35; horn.position.set(0, 1.35, zFront + 0.95);
          const horn2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 8), chromeMat);
          horn2.rotation.x = Math.PI / 2 - 0.5; horn2.position.set(0, 1.85, zFront + 0.35);
          const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.4, 12).rotateZ(Math.PI / 2), darkMat);
          drum.position.set(0, 0.75, zFront + 0.2);
          chassis.add(horn, horn2, drum);
          spinRotors.push({ mesh: drum, axis: 'x', speed: 9.0 });
        } else if (theme === 'cairo_scarab') {
          [-0.68, 0.68].forEach((px) => {
            const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.45, 6).rotateX(Math.PI / 2), accentMat);
            pincer.position.set(px, 1.15, zFront + 0.65);
            chassis.add(pincer);
            flapWings.push({ mesh: pincer, axis: 'y', base: px > 0 ? -0.2 : 0.2, amp: px > 0 ? 0.28 : -0.28 });
          });
        }

        // =====================================================================
        // 3D MECH TRANSFORMATION RIG (Unfolding Gullwing Wings + Plasma Core)!
        // =====================================================================
        const transformLeft = new THREE.Group();
        transformLeft.position.set(-1.15, 1.55, -0.35);
        const tWingL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 2.65), accentMat);
        tWingL.position.set(-0.55, 0.15, 0);
        const tPodL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.55, 8).rotateX(Math.PI / 2), chromeMat);
        tPodL.position.set(-0.95, 0.32, 0.2);
        transformLeft.add(tWingL, tPodL);

        const transformRight = new THREE.Group();
        transformRight.position.set(1.15, 1.55, -0.35);
        const tWingR = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 2.65), accentMat);
        tWingR.position.set(0.55, 0.15, 0);
        const tPodR = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.55, 8).rotateX(Math.PI / 2), chromeMat);
        tPodR.position.set(0.95, 0.32, 0.2);
        transformRight.add(tWingR, tPodR);

        const transformTop = new THREE.Group();
        transformTop.position.set(0, 1.75, -0.55);
        const coreSphere = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), coreGlowMat);
        const dorsalBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.1, 8).rotateX(Math.PI / 2), chromeMat);
        dorsalBarrel.position.set(0, 0.38, -0.85);
        transformTop.add(coreSphere, dorsalBarrel);
        transformTop.scale.setScalar(0.01);
        if (sculpt) {
          transformLeft.scale.setScalar(0.01); transformRight.scale.setScalar(0.01);
          transformLeft.visible = transformRight.visible = false;
        }
        chassis.add(transformLeft, transformRight, transformTop);

        // =====================================================================
        // 4 DETACHABLE 3D ARMOR SHIELDS (Rip off & tumble across the street!)
        // =====================================================================
        if (sculpt) {
          // Sculpted shells shed chunks of their own skin at the same HP steps as the armour panels.
          const hw = (sculpt.width || 2.6) / 2, mid = Math.max(0.9, (sculpt.top || 2.4) * 0.5), mat = sculpt.meshes[0] && sculpt.meshes[0].material;
          [
            { x: -hw, y: mid, z: 0.3, hpThresh: 0.62 }, { x: hw, y: mid, z: 0.3, hpThresh: 0.42 },
            { x: 0, y: mid * 1.2, z: zFront - 0.3, hpThresh: 0.26 }, { x: 0, y: mid * 1.3, z: zRear + 0.4, hpThresh: 0.10 }
          ].forEach((ap) => detachablePanels.push({ virtual: true, local: new THREE.Vector3(ap.x, ap.y, ap.z), mat, hpThresh: ap.hpThresh, detached: false }));
        }
        if (!sculpt) [
          { x: -1.36, y: 1.05, z: 0.4, w: 0.22, h: 0.72, d: 2.1, hpThresh: 0.62 },
          { x: 1.36,  y: 1.05, z: 0.4, w: 0.22, h: 0.72, d: 2.1, hpThresh: 0.42 },
          { x: 0.0,   y: 1.35, z: zFront - 0.35, w: 1.95, h: 0.32, d: 0.85, hpThresh: 0.30 },
          { x: 0.0,   y: 1.65, z: zRear + 0.45,  w: 2.15, h: 0.28, d: 0.95, hpThresh: 0.10 }
        ].forEach((ap) => {
          const pMesh = new THREE.Mesh(new THREE.BoxGeometry(ap.w, ap.h, ap.d), ap.hpThresh > 0.4 ? mainMat : accentMat);
          pMesh.position.set(ap.x, ap.y, ap.z);
          chassis.add(pMesh);
          detachablePanels.push({ mesh: pMesh, hpThresh: ap.hpThresh, detached: false });
        });

        deformMeshes.forEach((dm) => { if (dm && dm.material) dm.userData_origRough = dm.material.roughness; });

        // Boss High-Detail Mechanical Trim: Angry Cyber-Eyes, Side Chrome Exhaust Headers, Roof Beacon & Rear Weapon Muzzle!
        if (!sculpt) [-0.68, 0.68].forEach((exSign, eIdx) => {
          const angryEye = new THREE.Mesh(
            new THREE.BoxGeometry(0.56, 0.16, 0.12),
            new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false })
          );
          angryEye.position.set(exSign, 1.05, zFront + 0.05);
          angryEye.rotation.z = eIdx === 0 ? -0.22 : 0.22;
          chassis.add(angryEye);

          for (let hp = 0; hp < 3; hp++) {
            const hPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.72, 8), chromeMat);
            hPipe.position.set(exSign * 1.92, 0.78, -0.6 + hp * 0.55);
            hPipe.rotation.z = exSign > 0 ? -0.55 : 0.55;
            chassis.add(hPipe);
          }
        });
        const roofStrobe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.28, 0.26, 10),
          new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false })
        );
        roofStrobe.position.set(0, sculpt ? sculpt.top + 0.1 : (kind === 'royal_double_decker' ? 4.65 : 2.38), sculpt ? -0.6 : 0.35);
        if (sculpt) roofStrobe.visible = false;
        const rearWeaponRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.48, 0.08, 8, 20),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false })
        );
        rearWeaponRing.position.set(0, 1.18, zRear - 0.06);
        chassis.add(roofStrobe, rearWeaponRing);
        if (sculpt) rearWeaponRing.visible = false;   // a sculpted monster has its own rear; the ring floated behind it

        const blueNitroFlames = [];
        [-0.68, 0.68].forEach((fx) => {
          // A small orange flame that idles and flickers; the blue nitro plume takes over on a dash.
          const fl = ExhaustFX.make(0.2, 1.1, 'fire', () => flameMat.opacity * 0.4);
          fl.position.set(fx, 0.68, zRear - 0.1);
          const bfl = ExhaustFX.make(0.2, 1.6, 'blue', () => nitroBlueMat.opacity);
          bfl.position.set(fx, 0.68, zRear - 0.12);
          chassis.add(fl, bfl);
          blueNitroFlames.push(bfl);
        });

        // Hyper-Visible 68m Sky Laser Pillar + Colossal Ground Target Ring + Giant Overhead Neon Chevron!
        // Beacon beam: vertical fade (bright at the base, gone at the top) so it reads as a
        // light shaft instead of a solid white column under bloom.
        if (!Tex.beaconFade) {
          const bc = document.createElement('canvas'); bc.width = 4; bc.height = 128;
          const bx = bc.getContext('2d');
          const bg = bx.createLinearGradient(0, 0, 0, 128);
          bg.addColorStop(0, 'rgba(255,255,255,0)'); bg.addColorStop(0.55, 'rgba(255,255,255,0.35)'); bg.addColorStop(0.92, 'rgba(255,255,255,1)'); bg.addColorStop(1, 'rgba(255,255,255,0.6)');
          bx.fillStyle = bg; bx.fillRect(0, 0, 4, 128);
          Tex.beaconFade = new THREE.CanvasTexture(bc);
        }
        const bossSkyPillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 2.35, 68, 16, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xff2a55, map: Tex.beaconFade, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, side: THREE.FrontSide, depthWrite: false, fog: false })
        );
        bossSkyPillar.position.y = 34.0;
        bossSkyPillar.userData.noShadow = true;
        const bossSkyCore = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.75, 68, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xfde047, map: Tex.beaconFade, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
        );
        bossSkyCore.position.y = 34.0;
        bossSkyCore.userData.noShadow = true;
        const bossGroundRing = new THREE.Mesh(
          new THREE.RingGeometry(4.6, 5.9, 36).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xff2424, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, fog: false })
        );
        bossGroundRing.position.y = 0.14;
        bossGroundRing.userData.noShadow = true;
        grp.add(bossSkyPillar, bossSkyCore, bossGroundRing);

        const bossArrow = new THREE.Group();
        const redArrowMat = new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false });
        const goldRimMat = new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false });
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.6, 1.05), redArrowMat); shaft.position.y = 4.2; shaft.userData.noShadow = true;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(3.6, 4.2, 4), redArrowMat); cone.rotation.set(Math.PI, Math.PI / 4, 0); cone.position.y = 0.8; cone.userData.noShadow = true;
        const haloRing = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.25, 8, 24), goldRimMat); haloRing.position.y = 2.6; haloRing.userData.noShadow = true;
        bossArrow.add(shaft, cone, haloRing);
        bossArrow.position.y = 10.6;
        grp.add(bossArrow);

        // Cryo Titan: ice crown of crystals and a glowing blue core in the chest, as in the story art.
        if (theme === 'antarctic_titan' && !sculpt) {
          const k = chassis.scale.x;
          chassis.updateMatrixWorld(true);
          const bb = new THREE.Box3().setFromObject(chassis);
          const top = bb.max.y / k, front = bb.max.z / k, cx = (bb.min.x + bb.max.x) / 2 / k, cz = (bb.min.z + bb.max.z) / 2 / k;
          const w = (bb.max.x - bb.min.x) / k, h = (bb.max.y - bb.min.y) / k;
          const iceMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0ea5e9, emissiveIntensity: 0.9, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.9 });
          const crown = new THREE.Group();
          crown.position.set(cx, top - 0.05, cz + (front - cz) * 0.25);
          const spikes = 9;
          for (let i = 0; i < spikes; i++) {
            const a = (i / spikes) * Math.PI * 2, r = w * 0.2;
            const tall = (i % 2 ? 0.55 : 0.9) * w * 0.32;
            const c = new THREE.Mesh(new THREE.ConeGeometry(w * 0.06, tall, 5), iceMat);
            c.position.set(Math.cos(a) * r, tall / 2, Math.sin(a) * r);
            c.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
            crown.add(c);
          }
          const centre = new THREE.Mesh(new THREE.OctahedronGeometry(w * 0.11, 0), iceMat);
          centre.scale.y = 2.2; centre.position.y = w * 0.24; crown.add(centre);
          chassis.add(crown);
          const coreY = bb.min.y / k + h * 0.55;
          const core = new THREE.Mesh(new THREE.SphereGeometry(w * 0.1, 18, 14), new THREE.MeshBasicMaterial({ color: 0x67e8f9, fog: false }));
          core.position.set(cx, coreY, front + 0.02);
          const frame = new THREE.Mesh(new THREE.TorusGeometry(w * 0.13, w * 0.025, 8, 6), chromeMat);
          frame.position.copy(core.position); frame.position.z += 0.02;
          const halo = new THREE.Mesh(new THREE.SphereGeometry(w * 0.17, 16, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          halo.position.copy(core.position); halo.userData.noShadow = true;
          chassis.add(core, frame, halo);
        }

        // The Titan is a sculpted golem standing on its own legs: no mechanical walker legs under it.
        // Nor exhaust flames, strobes or weapon rings: everything but the sculpt goes into a hidden group
        // (the parts stay alive for the code that animates them).
        if (sculpt && theme === 'antarctic_titan') {
          const stash = new THREE.Group(); stash.visible = false;
          chassis.children.slice().forEach((c) => { if (c !== sculpt.mesh) stash.add(c); });
          chassis.add(stash);
        }
        grp.traverse((ch) => { if (ch.isMesh && !ch.userData.noShadow) ch.castShadow = true; });
        LookShading.lift(grp);
        grp.userData = {
          chassis, wheels, legs, spinRotors, flapWings,
          transformLeft, transformRight, transformTop, detachablePanels,
          bossArrow, bossGroundRing, bossSkyPillar, bossSkyCore,
          zRear: zRear * 1.92 * ((bossSpec && bossSpec.scaleMult) || 1), zFront: zFront * 1.92 * ((bossSpec && bossSpec.scaleMult) || 1),
          flameMat, nitroBlueMat, blueNitroFlames,
          deformMeshes, hoodPivot, wingMesh, bumperF, primaryHex: pHex, accentHex: aHex, crumpleCount: 0, sculpted: !!sculpt, sculptTop: sculpt ? sculpt.top : 0
        };
        return grp;
      }
    };
