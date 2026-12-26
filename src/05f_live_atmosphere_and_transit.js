    // =========================================================================
    // 8F. LIVE ATMOSPHERE + STAGE TRANSIT
    //     LiveAtmosphere : real local time and weather of the city drive the
    //                      look: lit windows, glowing street lamps with light
    //                      pools, traffic and player headlights at night,
    //                      thunderstorms with lightning, a LIVE weather pill.
    //     StageTransit   : after the takedown + MISSION COMPLETE, the globe
    //                      returns and a plane flies the great-circle route to
    //                      the next city while it loads, then dives straight in.
    // =========================================================================

    // Falling rain streaks in a box that follows the camera (replaces the dot particles for rain),
    // plus lens droplets drawn on the 2D overlay.
    const RainFX = {
      mesh: null, N: 1600, BOX: 46, H: 26, pos: null, vel: 27,
      build() {
        if (this.mesh) return;
        const g = new THREE.BufferGeometry();
        this.pos = new Float32Array(this.N * 6);
        for (let i = 0; i < this.N; i++) this._seed(i, Math.random() * this.H);
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        const m = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.42, depthWrite: false });
        this.mesh = new THREE.LineSegments(g, m);
        this.mesh.frustumCulled = false;
        this.mesh.visible = false;
        scene.add(this.mesh);
      },
      _seed(i, y) {
        const b = this.BOX, o = i * 6;
        const x = (Math.random() - 0.5) * b * 2, z = (Math.random() - 0.5) * b * 2;
        const len = 0.9 + Math.random() * 0.8;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
        this.pos[o + 3] = x + 0.12; this.pos[o + 4] = y + len; this.pos[o + 5] = z + 0.05;
      },
      active() {
        const wx = WEATHER_MODES[app.weatherIdx] ? WEATHER_MODES[app.weatherIdx].id : 'clear';
        return wx === 'rain' && (app.mode === 'driving' || app.mode === 'bossIntro' || app.mode === 'highlightReplay' || app.mode === 'finalTakedownCam');
      },
      update(dt) {
        const on = this.active();
        if (on && !this.mesh) this.build();
        if (!this.mesh) return;
        this.mesh.visible = on;
        if (!on) return;
        if (weatherPointsMesh) weatherPointsMesh.visible = false;
        this.mesh.position.set(camera.position.x, camera.position.y - this.H * 0.45, camera.position.z);
        const dy = this.vel * Math.min(0.05, dt), dx = dy * 0.08;
        for (let i = 0; i < this.N; i++) {
          const o = i * 6;
          this.pos[o + 1] -= dy; this.pos[o + 4] -= dy;
          this.pos[o] += dx; this.pos[o + 3] += dx;
          if (this.pos[o + 1] < 0) this._seed(i, this.H);
        }
        this.mesh.geometry.attributes.position.needsUpdate = true;
      },
      // Drops sliding on the "lens" (2D overlay).
      drops: [],
      drawLens(ctx, w, h, dt) {
        if (!this.active()) { this.drops.length = 0; return; }
        if (this.drops.length < 22 && Math.random() < 0.25) this.drops.push({ x: Math.random() * w, y: Math.random() * h * 0.7, r: 3 + Math.random() * 6, v: 20 + Math.random() * 60, life: 1.6 + Math.random() * 2 });
        ctx.save();
        for (let i = this.drops.length - 1; i >= 0; i--) {
          const d = this.drops[i];
          d.life -= dt; d.y += d.v * dt;
          if (d.life <= 0 || d.y > h) { this.drops.splice(i, 1); continue; }
          const a = Math.min(1, d.life) * 0.35;
          ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(2)})`; ctx.lineWidth = 1.2;
          ctx.fillStyle = `rgba(200,230,255,${(a * 0.4).toFixed(2)})`;
          ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.8, d.r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${(a * 0.4).toFixed(2)})`;
          ctx.beginPath(); ctx.moveTo(d.x, d.y - d.r); ctx.lineTo(d.x, d.y - d.r - d.v * 0.25); ctx.stroke();
        }
        ctx.restore();
      }
    };


    // -------------------------------------------------------------------------
    // Light by the hour. The live time of day used to be one of three fixed looks (noon light from 6:15 to
    // 17:45), so a city played at 17:00 looked like noon. DayLight blends five looks by the height of the
    // sun: night, the last blue light, sunset, the golden hour and noon. The hour is taken in quarter
    // hours, so the environment map is not baked again every frame.
    // -------------------------------------------------------------------------
    const DayLight = {
      // p is the sun's height, sin((hour - 6) / 12 * pi); night and dusk are weights (0 to 1).
      KEYS: [
        { p: -0.30, night: 1, dusk: 0, sunCol: 0xbae6fd, sunInt: 0.82, elev: 36, hSky: 0x7dd3fc, hGnd: 0x1e293b, hInt: 0.68, fog: 0x0f2544, zen: 0x050c22, hor: 0x173257, cloud: 0x4a5d86, shade: 0x141d33 },
        { p: -0.14, night: 0.62, dusk: 0.7, sunCol: 0xff9a86, sunInt: 1.12, elev: 16, hSky: 0xa9b4ee, hGnd: 0x33425a, hInt: 0.78, fog: 0xb99ac0, zen: 0x26336f, hor: 0xe58f86, cloud: 0xe7a7b4, shade: 0x5b4a7d },
        { p: 0.02, night: 0.36, dusk: 1, sunCol: 0xffb070, sunInt: 1.46, elev: 19, hSky: 0xbcd6fb, hGnd: 0x3b5a4c, hInt: 0.86, fog: 0xffd9b8, zen: 0x3b57ae, hor: 0xffb98a, cloud: 0xffdcc2, shade: 0x9a6a86 },
        { p: 0.26, night: 0, dusk: 0.35, sunCol: 0xffe0ae, sunInt: 1.56, elev: 25, hSky: 0xd9ebff, hGnd: 0x3a6a47, hInt: 0.93, fog: 0xf6ead6, zen: 0x2a66cc, hor: 0xf3e2cc, cloud: 0xfff3df, shade: 0xb9b3c6 },
        { p: 0.55, night: 0, dusk: 0, sunCol: 0xfffef4, sunInt: 1.56, elev: 42, hSky: 0xe0f2fe, hGnd: 0x2f6f44, hInt: 0.96, fog: 0xe0f2fe, zen: 0x1d64d8, hor: 0xcde5fb, cloud: 0xffffff, shade: 0xa9bfd8 }
      ],
      hour() { return Math.floor(computeLocalClockFromOffset(app.liveUtcOffsetSec || 0).decimalHour * 4) / 4; },
      // The look at an hour: the two nearest keys blended.
      at(hour) {
        if (this._h === hour) return this._look;
        const p = Math.sin(((hour - 6) / 12) * Math.PI), K = this.KEYS;
        let i = 0;
        while (i < K.length - 2 && p > K[i + 1].p) i++;
        const a = K[i], b = K[i + 1], t = Math.max(0, Math.min(1, (p - a.p) / (b.p - a.p))), out = {};
        Object.keys(a).forEach((k) => {
          const isColor = !['p', 'night', 'dusk', 'sunInt', 'elev', 'hInt'].includes(k);
          out[k] = isColor ? new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t).getHex() : a[k] + (b[k] - a[k]) * t;
        });
        if (p > 0.55) out.elev = 42 + (p - 0.55) / 0.45 * 12;
        // The sun crosses the sky with the hour; at night the light is the moon's.
        out.azim = p < -0.2 ? -45 : (hour / 24) * 360;
        if (p < -0.2) out.elev = 36;
        this._h = hour;
        return (this._look = out);
      }
    };

    // Soft round puffs lit from above: the clouds. All of them are one instanced mesh that drifts slowly.
    // The edge of each puff fades where it curves away from the eye, so a cloud has no hard outline.
    const CloudField = {
      mesh: null, mat: null,
      build(parent) {
        if (!this.mat) {
          this.mat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, fog: false,
            uniforms: { uLit: { value: new THREE.Color(0xffffff) }, uShade: { value: new THREE.Color(0xa9bfd8) }, uAlpha: { value: 0.9 } },
            vertexShader: `varying float vFace, vUp;
              void main() {
                vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
                vec3 n = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
                vUp = n.y * 0.5 + 0.5;
                vFace = abs(dot(normalize(mat3(modelViewMatrix) * n), normalize(-mv.xyz)));
                gl_Position = projectionMatrix * mv;
              }`,
            fragmentShader: `uniform vec3 uLit, uShade; uniform float uAlpha; varying float vFace, vUp;
              void main() { gl_FragColor = vec4(mix(uShade, uLit, smoothstep(0.12, 0.72, vUp)), smoothstep(0.08, 0.85, vFace) * uAlpha); }`
          });
        }
        const puffs = [];
        for (let c = 0; c < 15; c++) {
          const ang = c * 2.399963, rad = 330 + (c % 5) * 170, big = 1.05 + (c * 7 % 5) * 0.2;
          const cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad, y = 150 + (c * 3 % 4) * 26;
          // a flat base of wide puffs, a crown of smaller ones; laid across the line from the middle of the map
          const tx = -Math.sin(ang), tz = Math.cos(ang);
          [[-46, 0, 20], [-22, 3, 27], [4, 5, 31], [30, 2, 25], [52, -1, 17], [-12, 17, 21], [14, 20, 23]].forEach(([a, h, r], k) => {
            const j = ((c * 13 + k * 29) % 17) / 17 - 0.5;
            puffs.push([cx + tx * (a + j * 10) * big, y + h * big, cz + tz * (a + j * 10) * big, r * big * (1 + j * 0.25), ang]);
          });
        }
        const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 11, 7), this.mat, puffs.length), d = new THREE.Object3D();
        puffs.forEach(([x, y, z, r, ang], i) => {
          d.position.set(x, y, z); d.rotation.set(0, -ang, 0); d.scale.set(r, r * 0.66, r * 1.15); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        });
        im.frustumCulled = false; im.renderOrder = -9; im.name = 'clouds';
        parent.add(im);
        this.mesh = im;
      },
      tint(lit, shade, overcast) {
        if (!this.mat) return;
        const u = this.mat.uniforms;
        u.uLit.value.setHex(lit); u.uShade.value.setHex(shade); u.uAlpha.value = overcast ? 0.45 : 0.9;
      },
      update(dt) { if (this.mesh) this.mesh.rotation.y += dt * 0.0022; }
    };

    // Tufts of grass round the ride, off the road. The verge is one flat plane; without something standing
    // on it there is nothing to read speed from. One instanced mesh covers a square round the ride and
    // wraps with it: only the cells that come into range look for their place, a few each frame.
    const GrassField = {
      STEP: 3.4, N: 30, COUNT: { high: 900, medium: 440, low: 0 },
      mesh: null, slots: null, queue: [],
      build(parent, city) {
        this.mesh = null; this.queue = []; this.slots = null;
        const n = this.COUNT[RenderFX.tier] || 0;
        if (!n || city.plainGround || city.isFinal) return;
        const base = new THREE.Color(city.groundHex || 0x2f6f44), dry = base.r > base.g;   // sand: thin dry tufts
        const P = [], C = [], tip = new THREE.Color(dry ? 0xcdb07a : 0x7fc45a), root = new THREE.Color(dry ? 0xa5854f : 0x43934d);
        for (let k = 0; k < (dry ? 4 : 6); k++) {
          const a = k * 2.399963, r = 0.1 + (k % 3) * 0.11, w = 0.085, h = (dry ? 0.3 : 0.36) + (k * 5 % 4) * 0.06, x = Math.cos(a) * r, z = Math.sin(a) * r;
          P.push(x - Math.sin(a) * w, 0, z + Math.cos(a) * w, x + Math.sin(a) * w, 0, z - Math.cos(a) * w, x * 1.7, h, z * 1.7);
          [root, root, tip].forEach((c) => C.push(c.r, c.g, c.b));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));   // lit like the ground it grows from
        const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uTime = this.time;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sway = sin(uTime * 1.9 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23) * position.y; transformed.x += sway * 0.22; transformed.z += sway * 0.12;');
          // both faces of a blade take the light from above
          sh.fragmentShader = sh.fragmentShader.replace(/gl_FrontFacing/g, 'true');
        };
        const im = new THREE.InstancedMesh(g, mat, n);
        im.frustumCulled = false; im.receiveShadow = true; im.name = 'grass';
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        for (let i = 0; i < n; i++) im.setMatrixAt(i, zero);
        parent.add(im);
        this.mesh = im;
        // Each slot stands for one cell of an N x N square of cells, whichever copy of it is nearest.
        this.slots = Array.from({ length: n }, (_, i) => ({ u: (i * 7919) % (this.N * this.N), cx: NaN, cz: NaN }));
      },
      time: { value: 0 },
      // A tuft stands on dry ground past the sidewalk, clear of walls.
      free(x, z) {
        const e = queryEnvironmentAt(x, z);
        return e.roadMargin > 2.6 && e.waterDepth <= 0 && e.distToWater > 6 && !PhysicsArena.wallAt(x, z, 0.4, 0);
      },
      update(dt) {
        const im = this.mesh;
        if (!im || !im.parent || !im.parent.visible) return;
        im.visible = RenderFX.tier !== 'low';   // a slow phone that drops a tier drops the grass too
        if (!im.visible) return;
        this.time.value += dt;
        const S = this.STEP, N = this.N, px = Math.floor(app.px / S), pz = Math.floor(app.pz / S), half = N / 2;
        const near = (c, p) => c + Math.round((p - c) / N) * N;   // the copy of cell c nearest to p
        this.slots.forEach((s, i) => {
          const cx = near(s.u % N, px), cz = near(Math.floor(s.u / N), pz);
          if (cx === s.cx && cz === s.cz) return;
          s.cx = cx; s.cz = cz;
          if (!s.wait) { s.wait = true; this.queue.push(i); }
        });
        if (!this.queue.length) return;
        const d = this._d || (this._d = new THREE.Object3D());
        for (let k = 0; k < 60 && this.queue.length; k++) {
          const i = this.queue.shift(), s = this.slots[i];
          s.wait = false;
          const h = Math.abs(Math.sin(s.cx * 127.1 + s.cz * 311.7) * 43758.5453) % 1, x = (s.cx + h) * S, z = (s.cz + (h * 7.3) % 1) * S;
          const ok = this.free(x, z), sc = ok ? 0.8 + ((h * 13.7) % 1) * 0.8 : 0;
          d.position.set(x, -0.1, z); d.rotation.set(0, h * 6.28, 0); d.scale.set(sc, sc, sc); d.updateMatrix();
          im.setMatrixAt(i, d.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
      }
    };

    const LiveAtmosphere = {
      night: 0, facadeMats: [], nightMasks: null, lampMats: [], lampPools: [], trafficMats: null,
      headlight: null, headBeam: null, lightningCd: 6, storm: false, cloudy: 0,

      _mask(cols, rows, seed) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 512);
        const cw = 256 / cols, rh = 464 / rows;
        let s = seed;
        const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
        const tints = ['#ffd58a', '#ffe7b3', '#fff3d6', '#ffc76b', '#bfe3ff'];
        for (let r = 0; r < rows; r++) {
          for (let col = 0; col < cols; col++) {
            if (rnd() < 0.42) {
              ctx.fillStyle = tints[Math.floor(rnd() * tints.length)];
              ctx.fillRect(col * cw + 4, r * rh + 5, cw - 8, rh - 9);
            }
          }
        }
        ctx.fillStyle = '#ffe9b0';
        for (let k = 8; k < 248; k += 48) ctx.fillRect(k, 476, 34, 30);
        const t = new THREE.CanvasTexture(c);
        t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
        return t;
      },

      _poolTex: null,

      // Called once after a city is built.
      prepareCity() {
        if (!this.nightMasks) {
          this.nightMasks = new Map([
            [Tex.glassTower, this._mask(8, 20, 11)], [Tex.aptBlock, this._mask(6, 14, 23)],
            [Tex.euroStone, this._mask(6, 10, 37)], [Tex.goldTower, this._mask(10, 24, 51)]
          ]);
        }
        // City-kit facades bring their own window masks; those of facades let go since are dropped.
        if (!this._baseMasks) this._baseMasks = new Set(this.nightMasks.keys());
        if (typeof CityKit !== 'undefined') {
          const live = new Set(Object.values(CityKit.facades).map((f) => f.color));
          [...this.nightMasks.keys()].forEach((k) => { if (!this._baseMasks.has(k) && !live.has(k)) this.nightMasks.delete(k); });
          Object.values(CityKit.facades).forEach((f) => { if (f.color && f.night) this.nightMasks.set(f.color, f.night); });
        }
        this.facadeMats = [];
        const seen = new Set();
        cityWorldGroup.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (!m || seen.has(m) || !m.map || !this.nightMasks.has(m.map)) return;
            seen.add(m);
            m.emissiveMap = this.nightMasks.get(m.map);
            m.emissive = new THREE.Color(0, 0, 0);
            m.needsUpdate = true;
            this.facadeMats.push(m);
          });
        });
        if (!this.headlight && typeof playerRoot !== 'undefined' && playerRoot) {
          const sl = new THREE.SpotLight(0xfff1d0, 0, 55, 0.55, 0.65, 1.2);
          sl.position.set(0, 1.4, 1.0);
          sl.target.position.set(0, 0, 20);
          playerRoot.add(sl, sl.target);
          this.headlight = sl;
          if (!this._poolTex) this._poolTex = this._makePoolTex();
          const bm = new THREE.MeshBasicMaterial({ map: this._poolTex, color: 0xfff1c2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
          this.headBeam = new THREE.Mesh(new THREE.PlaneGeometry(10, 36).rotateX(-Math.PI / 2), bm);
          this.headBeam.position.set(0, 0.06, 21);
          this.headBeam.scale.set(1, 1, 1);
          playerRoot.add(this.headBeam);
        }
        this.apply();
      },

      _makePoolTex() {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      },

      registerLamp(bulbMat, x, z, parent) {
        if (this.lampMats.indexOf(bulbMat) < 0) { bulbMat.toneMapped = false; this.lampMats.push(bulbMat); }
        if (!this._poolTex) this._poolTex = this._makePoolTex();
        if (!this._poolMat) this._poolMat = new THREE.MeshBasicMaterial({ map: this._poolTex, color: 0xffd58a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), this._poolMat);
        pool.position.set(x, 0.07, z);
        pool.visible = false;
        pool.renderOrder = -5;
        parent.add(pool);
        this.lampPools.push(pool);
      },

      resetCity() { this.lampMats = []; this.lampPools = []; this.facadeMats = []; this.trafficMats = null; },

      // Derive night amount from the current time-of-day decision and push it everywhere.
      apply() {
        const tm = TIME_MODES[app.timeIdx] || TIME_MODES[0];
        let n = 0;
        if (tm.id === 'night') n = 1;
        else if (tm.id === 'sunset') n = 0.45;
        else if (tm.id === 'live_api') {
          n = DayLight.at(DayLight.hour()).night;
        }
        const wx = WEATHER_MODES[app.weatherIdx] ? WEATHER_MODES[app.weatherIdx].id : 'clear';
        if (wx === 'rain' && n < 0.3) n = 0.3;
        this.night = n;
        const warm = new THREE.Color(0xffd27a);
        this.facadeMats.forEach((m) => { m.emissive.copy(warm).multiplyScalar(n * 1.9); });
        this.lampMats.forEach((m) => { m.color.setRGB(1.0 + n * 3.2, 0.92 + n * 2.6, 0.55 + n * 1.2); });
        if (typeof CityKit !== 'undefined') CityKit.setNight(n);
        if (this._poolMat) this._poolMat.opacity = n * 0.55;
        this.lampPools.forEach((p) => { p.visible = n > 0.05; });
        if (this.trafficMats) {
          this.trafficMats.beam.opacity = 0.18 + n * 0.45;
          this.trafficMats.head.color.setRGB(1 + n * 2.5, 0.98 + n * 2.3, 0.77 + n * 1.5);
          this.trafficMats.head.toneMapped = false;
          this.trafficMats.tail.color.setRGB(1 + n * 1.6, 0.12, 0.26);
          this.trafficMats.tail.toneMapped = false;
        }
        if (this.headlight) this.headlight.intensity = n * 4.0;
        if (this.headBeam) this.headBeam.material.opacity = n * 0.6;
        this.syncPill();
      },

      setLiveWeather(code) {
        this.storm = typeof code === 'number' && code >= 95;
        this.cloudy = (code === 2 || code === 3 || code === 45 || code === 48) ? 1 : 0;
        this.liveCode = code;
      },

      update(dt) {
        RainFX.update(dt);
        CloudField.update(dt);
        GrassField.update(dt);
        CityLife.update(dt);
        if (app.mode !== 'driving' && app.mode !== 'bossIntro') return;
        const wx = WEATHER_MODES[app.weatherIdx] ? WEATHER_MODES[app.weatherIdx].id : 'clear';
        if (this.storm && wx === 'rain') {
          this.lightningCd -= dt;
          if (this.lightningCd <= 0) {
            this.lightningCd = 7 + Math.random() * 9;
            FeelFX.flash = Math.max(FeelFX.flash, 0.55);
            FeelFX.flashColor.set('#dbeafe');
            const delay = 0.3 + Math.random() * 1.2;
            SfxBank.play(SfxBank.pick('lowboom', 2), { gain: 0.5, rate: 0.55, delay, lowpass: 900 });
            TourScope.later(() => { FeelFX.flash = Math.max(FeelFX.flash, 0.3); }, 120, 'run');
          }
        }
      },

      syncPill() {
        return;  // No weather pill during play: the live time and weather already show in the scene itself.
        let el = document.getElementById('hudLiveWeatherPill');
        const hud = document.getElementById('drivingHud');
        if (!el && hud) {
          el = document.createElement('div');
          el.id = 'hudLiveWeatherPill';
          el.className = 'px-2.5 py-0.5 rounded-full bg-black/55 border border-sky-300/50 text-[10px] font-black text-sky-100 pointer-events-none whitespace-nowrap';
          // Lives in the top-right column under the hearts, so it never meets the timer or the hearts at any screen size.
          const col = hud.querySelector('.hud-topright');
          if (col) col.appendChild(el); else { el.classList.add('fixed', 'top-[4.6rem]', 'right-3'); hud.appendChild(el); }
        }
        if (!el) return;
        const tm = TIME_MODES[app.timeIdx] || TIME_MODES[0];
        const isLive = tm.id === 'live_api';
        const wm = WEATHER_MODES[app.weatherIdx] || WEATHER_MODES[0];
        const clk = computeLocalClockFromOffset(app.liveUtcOffsetSec || 0);
        const city = app.activeCity ? getCityDisplayName(app.activeCity) : '';
        const temp = (typeof app.liveTempC === 'number' && app.activeCity && app._liveWeatherCity === app.activeCity.id) ? ` ${Math.round(app.liveTempC)}°` : '';
        const phase = this.night >= 0.9 ? (app.lang === 'en' ? 'Night' : '밤') : (this.night >= 0.4 ? (app.lang === 'en' ? 'Dusk' : '저녁') : (app.lang === 'en' ? 'Day' : '낮'));
        el.textContent = isLive
          ? `📡 LIVE · ${city} ${clk.formatted} ${phase} · ${this.storm ? '⛈️' : wm.icon}${temp}`
          : `${tm.icon} ${phase} · ${wm.icon}`;
      }
    };

    // -------------------------------------------------------------------------
    // Plane transit between cities on the globe.
    // -------------------------------------------------------------------------
    const StageTransit = {
      active: false, t: 0, dur: 3.2, from: null, to: null, plane: null, trail: null, sky: null, trailPts: [], size: 0, hold: 0,
      buildPromise: null, built: false, abortTo: null,

      // The tour jet, nose to +z, 3.9 long on a globe of radius 22. What moves on it is in userData.fx.
      _makePlane() {
        const g = new THREE.Group(), col = (h) => new THREE.Color(h).convertSRGBToLinear();
        const mat = (h, rough, metal) => new THREE.MeshStandardMaterial({ color: col(h), roughness: rough, metalness: metal || 0.1 });
        const white = mat(0xf4f7fb, 0.32), red = mat(0xe11d2e, 0.36), navy = mat(0x14204a, 0.4), steel = mat(0xc3ccd8, 0.24, 0.8), dark = mat(0x0b1020, 0.6);
        const part = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); g.add(o); return o; };
        const lathe = (pts, n) => new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), n || 20).rotateX(Math.PI / 2);
        const L = 1.95, R = 0.27;
        // Along the hull: tail cone, cabin, round nose. The tail sweeps up.
        const hull = lathe([[0.012, -L], [0.07, -1.8], [0.15, -1.45], [0.225, -1.0], [R, -0.5], [R, 0.95], [0.262, 1.25], [0.232, 1.5], [0.178, 1.7], [0.105, 1.85], [0.04, 1.93], [0, L]], 28);
        const hp = hull.attributes.position, uv = hull.attributes.uv;
        for (let i = 0; i < hp.count; i++) {
          const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
          uv.setXY(i, (z + L) / (2 * L), 0.5 + Math.asin(Math.max(-1, Math.min(1, y / (Math.hypot(x, y) || 1)))) / Math.PI);   // along, and belly to back: both sides alike
          if (z < -0.5) hp.setY(i, y + Math.pow((-0.5 - z) / 1.45, 2) * 0.17);
        }
        hull.computeVertexNormals();
        part(hull, new THREE.MeshStandardMaterial({ map: this._livery(), roughness: 0.3, metalness: 0.1 }));
        // A flat, tapered, swept-back surface: span along +x, chord along z, thinner at the tip.
        const wing = (span, root, tip, sweep, thick, m) => {
          const geo = new THREE.BoxGeometry(1, 1, 1, 6, 2, 6), q = geo.attributes.position;
          for (let i = 0; i < q.count; i++) {
            const k = q.getX(i) + 0.5, c = q.getZ(i) * 2, chord = root + (tip - root) * k;
            const body = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(c + 0.25) / 1.25, 2)));    // fullest ahead of the middle, sharp behind
            q.setXYZ(i, k * span, q.getY(i) * thick * (1 - 0.55 * k) * (0.12 + 0.88 * body), c * chord / 2 - sweep * k);
          }
          geo.computeVertexNormals();
          return new THREE.Mesh(geo, m);
        };
        const fans = [], lights = [], glows = [];
        const soft = this._softTex();
        const lamp = (h, x, y, z, size) => {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: h, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
          sp.position.set(x, y, z); sp.scale.setScalar(size); g.add(sp); return sp;
        };
        [1, -1].forEach((s) => {
          const side = new THREE.Group(); side.scale.x = s; g.add(side);
          const main = wing(1.95, 0.98, 0.34, 0.86, 0.1, white); main.position.set(0.14, -0.1, 0.3); main.rotation.z = 0.1; side.add(main);
          const tipFin = wing(0.36, 0.33, 0.14, 0.2, 0.05, red); tipFin.position.set(2.07, 0.09, -0.56); tipFin.rotation.z = 1.25; side.add(tipFin);
          const tail = wing(0.72, 0.46, 0.2, 0.36, 0.05, white); tail.position.set(0.05, 0.13, -1.5); tail.rotation.z = 0.08; side.add(tail);
          const pod = new THREE.Group(); pod.position.set(0.8, -0.22, 0.28); side.add(pod);
          pod.add(new THREE.Mesh(lathe([[0.075, -0.4], [0.115, -0.22], [0.155, 0.06], [0.16, 0.24], [0.15, 0.3]]), red));
          pod.add(new THREE.Mesh(lathe([[0.15, 0.3], [0.143, 0.325], [0.128, 0.31], [0.122, 0.24]]), steel));
          const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.126, 20), dark); mouth.position.z = 0.235; pod.add(mouth);
          const fan = new THREE.Group(); fan.position.z = 0.245; pod.add(fan); fans.push(fan);
          for (let i = 0; i < 9; i++) { const bl = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.115).translate(0, 0.062, 0).rotateY(0.5), steel); bl.rotation.z = i / 9 * Math.PI * 2; fan.add(bl); }
          fan.add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), white));
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.34), white); pylon.position.set(0, 0.17, -0.02); pod.add(pylon);
          glows.push(lamp(0x8fd3ff, 0.8 * s, -0.22, -0.16, 0.3));
          lights.push(lamp(s > 0 ? 0xff3b3b : 0x35ff7a, 2.1 * s, 0.1, -0.42, 0.3));   // port red, starboard green
        });
        const fin = wing(0.72, 0.66, 0.3, 0.52, 0.06, red); fin.position.set(0, 0.26, -1.34); fin.rotation.z = Math.PI / 2; g.add(fin);
        const band = wing(0.12, 0.42, 0.36, 0.08, 0.066, white); band.position.set(0, 0.62, -1.62); band.rotation.z = Math.PI / 2; g.add(band);
        part(new THREE.SphereGeometry(0.2, 14, 10).scale(0.95, 0.5, 2.6), navy, 0, -0.2, 0.2);   // the fairing where the wings meet
        const strobe = lamp(0xffffff, 0, 0.34, -1.98, 0.42);
        g.userData.fx = { fans, lights, glows, strobe };
        return g;
      },

      // The hull's paint: u from tail to nose, v from belly to back.
      _livery() {
        const W = 1024, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d'), X = (z) => (z + 1.95) / 3.9 * W;
        x.fillStyle = '#f4f7fb'; x.fillRect(0, 0, W, H);
        x.fillStyle = '#e11d2e'; x.beginPath(); x.moveTo(0, 0); x.lineTo(X(-1.25), 0); x.bezierCurveTo(X(-0.9), 90, X(-0.7), 158, X(0.2), 166); x.lineTo(X(1.3), 166); x.quadraticCurveTo(X(1.7), 164, W, 128); x.lineTo(W, H); x.lineTo(0, H); x.fill();
        x.strokeStyle = '#14204a'; x.lineWidth = 9; x.beginPath(); x.moveTo(X(-1.25), 0); x.bezierCurveTo(X(-0.9), 90, X(-0.7), 158, X(0.2), 166); x.lineTo(X(1.3), 166); x.quadraticCurveTo(X(1.7), 164, W, 128); x.stroke();
        x.fillStyle = '#16233f';
        for (let z = -0.78; z < 1.2; z += 0.105) { x.beginPath(); x.ellipse(X(z), 112, 7, 12, 0, 0, Math.PI * 2); x.fill(); }
        // the windscreen wraps over the nose, with a glint
        x.fillStyle = '#0d1730'; x.beginPath(); x.moveTo(X(1.36), 108); x.lineTo(X(1.42), 46); x.lineTo(X(1.5), 0); x.lineTo(X(1.68), 0); x.lineTo(X(1.71), 98); x.closePath(); x.fill();
        x.fillStyle = 'rgba(150,205,255,.75)'; x.beginPath(); x.moveTo(X(1.44), 92); x.lineTo(X(1.5), 36); x.lineTo(X(1.55), 36); x.lineTo(X(1.5), 92); x.fill();
        const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
        return t;
      },

      _softTex(even) {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, `rgba(255,255,255,${even || 0.45})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      },

      // Two contrails, one behind each engine: they start thin, spread and fade with their age. The path is only
      // appended to; the shader does the spreading, from how far the jet has come since (uHead).
      _makeTrail() {
        const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uHead: { value: 0 }, uFade: { value: 1 } },
          vertexShader: 'attribute vec3 aSide; attribute vec3 aLane; uniform float uHead; varying float vAge; varying float vEdge; void main(){ vAge = max(0.0, uHead - aLane.z); vEdge = aLane.y; vec3 p = position + aSide * (aLane.x * (0.8 + vAge * 0.5) + aLane.y * (0.05 + vAge * 1.1)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
          fragmentShader: 'uniform float uFade; varying float vAge; varying float vEdge; void main(){ float a = (1.0 - vEdge * vEdge) * smoothstep(0.0, 0.012, vAge) * pow(1.0 - clamp(vAge / 0.6, 0.0, 1.0), 1.5); gl_FragColor = vec4(vec3(0.93, 0.97, 1.0), a * 0.8 * uFade); }' });
        const mesh = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([]), m);
        mesh.frustumCulled = false; mesh.renderOrder = 4;
        return mesh;
      },
      TRAIL_MAX: 150,
      // The path so far, plus where the jet is now.
      _layTrail(pos, side, u, keep) {
        const pts = this.trailPts, geo0 = this.trail.geometry;
        if (keep) pts.push(pos.clone());
        if (pts.length < 3) return;
        let geo = geo0;
        if (!geo.userData.path) {
          geo0.dispose();
          geo = this.trail.geometry = new THREE.BufferGeometry(); geo.userData.path = true;
          const V = this.TRAIL_MAX * 6;                          // two lanes of three points across
          ['position', 'aSide', 'aLane'].forEach((n) => geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(V * 3), 3)));
          const idx = [];
          for (let i = 0; i < this.TRAIL_MAX - 1; i++) for (const a of [0, 1, 3, 4]) { const k = i * 6 + a; idx.push(k, k + 1, k + 6, k + 1, k + 7, k + 6); }
          geo.setIndex(idx);
          pts.forEach((p, i) => this._trailRow(geo, i, p, side, u));
        }
        const n = Math.min(pts.length, this.TRAIL_MAX - 1);
        if (keep) this._trailRow(geo, n - 1, pos, side, u);
        this._trailRow(geo, n, pos, side, u);
        ['position', 'aSide', 'aLane'].forEach((k) => { geo.attributes[k].needsUpdate = true; });
        geo.setDrawRange(0, n * 24);
      },
      _trailRow(geo, i, p, side, u) {
        const A = geo.attributes;
        for (let k = 0; k < 6; k++) {
          const v = i * 6 + k;
          A.position.setXYZ(v, p.x, p.y, p.z); A.aSide.setXYZ(v, side.x, side.y, side.z); A.aLane.setXYZ(v, k < 3 ? -1 : 1, k % 3 - 1, u);
        }
      },

      // What the jet flies past: puffs of cloud beside the route (the speed is read off them) and its shadow.
      _makeSky() {
        const pts = [], n = Math.max(7, Math.round(this.ang * 9)), up = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3();
        const rnd = (k) => { const q = Math.sin(k * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); };
        for (let i = 0; i < n; i++) {
          const e = 0.08 + 0.84 * (i + 0.5) / n;
          this._dir(e, up); this._dir(e + 0.01, fwd); side.crossVectors(up, fwd).normalize(); fwd.sub(up).normalize();
          const off = (i % 2 ? 1 : -1) * (2.6 + rnd(i) * 4.2), h = 22.55 + rnd(i + 50) * 0.5;
          for (let k = 0; k < 9; k++) pts.push(up.clone().multiplyScalar(h + rnd(i * 9 + k) * 0.35).addScaledVector(side, off + (k - 4) * 0.34).addScaledVector(fwd, (rnd(i * 7 + k) - 0.5) * 1.1));
        }
        if (!this._soft) { this._soft = this._softTex(); this._puff = this._softTex(0.85); }
        const puffs = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ map: this._puff, color: 0xffffff, size: 3.2, transparent: true, opacity: 0, depthWrite: false }));
        puffs.frustumCulled = false; puffs.renderOrder = 3;
        const shade = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: this._soft, color: 0x02101f, transparent: true, opacity: 0.4, depthWrite: false }));
        shade.renderOrder = 2;
        const g = this.sky = new THREE.Group(); g.add(puffs, shade); g.userData = { puffs, shade };
        earthSphereMesh.add(g);
        return g;
      },

      // A point of the great circle from the one city to the other (e 0..1), on the unit sphere.
      _dir(e, out) {
        const sinA = Math.sin(this.ang) || 1e-6;
        return out.set(0, 0, 0).addScaledVector(this.va, Math.sin((1 - e) * this.ang) / sinA).addScaledVector(this.vb, Math.sin(e * this.ang) / sinA).normalize();
      },
      _ease(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; },
      // How near the camera is to the jet: 0 the whole globe, 1 beside it.
      _near(u) {
        const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
        return smooth((u - 0.1) / 0.24) * (1 - smooth((u - 0.7) / 0.28));
      },
      // The city levers stand higher than a jet should fly. They go down first (LOWER seconds), the jet takes off over
      // them, and they rise again in GlobeDive once it has landed: it can meet none of them, on any route.
      LEVER: 2.95, LOW: 0.24, LOWER: 0.3,
      _height(u) { return 22 + 1.2 + this.LEVER * this.LOW + 1.1 * Math.max(0, Math.sin(Math.PI * u)); },
      _pins(k) { if (typeof pinMeshes !== 'undefined') pinMeshes.forEach((p) => { p.scale.setScalar(k); }); },
      raiseLevers(k) { if (this.low) this._pins(this.LOW + (1 - this.LOW) * k); },

      // Where the jet comes from when the player picks a city on the globe: the last city visited, or for a first
      // flight (and a second visit to the same city) the nearest other one.
      at: null,
      comesFrom(to) {
        if (!to || to.isTutorial) return null;
        if (this.at && this.at.id !== to.id) return this.at;
        const v = latLonToSphereVec3(to.lat, to.lon, 1);
        return GLOBE_CITIES.filter((c) => c.id !== to.id).map((c) => ({ c, a: v.angleTo(latLonToSphereVec3(c.lat, c.lon, 1)) })).sort((x, y) => x.a - y.a)[0].c;
      },

      // picked: chosen on the globe, not flown to after a run; there is no result to show, and nothing to retry.
      begin(fromCity, toCity, picked) {
        if (staleRun()) { abandonStaleRun(); return; }
        if (!refreshStoredTourProgress() || !Parts.refreshLocal()) return;
        TourScope.newRun();   // the result screen's run is over: its pending lines must not play over the flight
        const d = I18N[app.lang] || I18N.ko;
        this.from = fromCity; this.to = toCity; this.picked = !!picked;
        this.active = true;
        const storyLine = TourStory.onFlight();   // Echo or the Titan over the flight, when a line is waiting
        if (!storyLine && !picked) TourScope.later(() => HQVoice.say('flight', { prio: 1, cd: 0, maxDelay: 2000 }), 600, 'run');
        this.t = 0; this.built = false; this.loadFailed = false; this.abortTo = null;
        const a = latLonToSphereVec3(fromCity.lat, fromCity.lon, 1), b = latLonToSphereVec3(toCity.lat, toCity.lon, 1);
        const ang = a.angleTo(b);
        this.dur = Math.max(storyLine ? 5.2 : 2.8, Math.min(picked ? 3.6 : 4.6, 2.4 + ang * 1.25));
        this.va = a; this.vb = b; this.ang = ang;
        if (!this.plane) { this.plane = this._makePlane(); this.trail = this.trail || this._makeTrail(); }
        this.size = 0; this.hold = 0; this.low = true;
        TourScope.runEffect('cityLevers', () => { this.low = false; this._pins(1); });   // up again wherever the flight ends
        earthSphereMesh.add(this.plane);
        earthSphereMesh.add(this.trail);
        this.trailPts = [];
        // Globe scene back on, city hidden while the next one loads underneath.
        document.getElementById('highlightReplayOverlay').classList.add('hidden');
        document.getElementById('globeLobbyUI').classList.add('hidden');
        document.getElementById('drivingHud').classList.add('hidden');
        document.getElementById('stageFinishModal').classList.add('hidden');
        const mc = document.getElementById('missionCompleteEmblemWrap');
        if (mc) mc.classList.add('hidden');
        globeGroup.visible = true;
        cityWorldGroup.visible = false;
        playerRoot.visible = false;
        if (playerWaterWakeGroup) playerWaterWakeGroup.visible = false;
        skyMesh.visible = false;
        if (sunOrbMesh) sunOrbMesh.visible = false;
        if (sunHaloSprite) sunHaloSprite.visible = false;
        if (weatherPointsMesh) weatherPointsMesh.visible = false;
        scene.fog = null;
        scene.background = new THREE.Color(0x061428);
        RenderFX.clearEnvironment();
        SoundStudio.updateFrame(app.mountId, 0, false, 0, false, false, 0);
        this._card(true);
        app.mode = 'flightTransit';
        // Start loading the next city right away (OSM roads may take a moment online).
        focusGlobeOnCity(toCity, false, true);
        app.globeRotY = -(fromCity.lon + 90) * (Math.PI / 180);
        app.globeRotX = Math.max(-0.8, Math.min(0.85, fromCity.lat * (Math.PI / 180) * 0.65));
        const task = TourScope.task('run', () => this.active && !staleRun());
        const flightBuild = (async () => {
          try {
            await task.until(buildCityOpenWorld(toCity, () => task.valid() && !this.abortTo));
            if (task.valid()) this.built = !this.abortTo;
          } catch (err) {
            if (this.buildPromise !== flightBuild) return;
            if (TourScope.ended(err)) {
              // A cloud reset must release this flight even while the old
              // map request is pending. A queued retry also sees staleRun().
              if (this.active && staleRun() && app.mode === 'flightTransit') this.requestAbort('globe');
              return;
            }
            this.loadFailed = true;
            console.warn('Flight destination failed', err);
            // Do not return requestAbort's promise: it waits for this flow to retire.
            this.requestAbort('globe');
          }
        })();
        this.buildPromise = flightBuild;
        SfxBank.loop('thrust_loop').set(0, 1, 0, 0.1);
        SoundStudio.playUiConfirmSweep();
      },

      _card(show) {
        const el = document.getElementById('transitCard');
        if (!el) return;
        el.classList.toggle('hidden', !show);
        if (!show) return;
        el.classList.toggle('tc-picked', this.picked);
        const p = app.pendingWinPoster || {};
        const d = I18N[app.lang] || I18N.ko;
        el.querySelector('[data-tc-stars]').textContent = '⭐'.repeat(p.stars ?? 1) + '☆'.repeat(3 - (p.stars ?? 1));
        el.querySelector('[data-tc-title]').textContent = p.title || '';
        el.querySelector('[data-tc-time]').textContent = p.curVal || '';
        el.querySelector('[data-tc-delta]').textContent = p.deltaMsg || d.clearTag;
        el.querySelector('[data-tc-next]').textContent = `✈️ ${this.picked ? '' : app.lang === 'en' ? 'Next: ' : '다음 도시: '}${this.to.flag} ${getCityDisplayName(this.to)}`;
        el.querySelector('[data-tc-stage]').textContent = `STAGE ${(countClearedWorldRegions() || 0) + 1}`;
      },

      async requestAbort(target) {
        if (!this.active || this.abortTo) return;
        this.abortTo = target;
        app.cityDriveNext = null;
        SoundStudio.playUiTick();
        // End the outgoing run now. Its scoped city-load waiters settle even if
        // the underlying network request never replies. The next scene starts
        // its own run after this flight has unwound.
        TourScope.newRun();
        const build = this.buildPromise;
        try { await build; } catch (e) {}
        if (!this.active || this.buildPromise !== build) return;
        this._end();
        if (this.loadFailed || staleRun()) { recoverCityLoad(); return; }
        if (target === 'retry') {
          StageFlow.quickRetry = true;
          focusGlobeOnCity(this.from, false, true);
          await launchDiveIntoCity();
        } else {
          returnToEarthGlobe();
        }
      },

      // The whole globe at take-off (the ice of the city just left breaks there) and at landing, where GlobeDive
      // takes over from the same place; in between the camera flies along, behind the jet and to one side.
      _view(u, pos, dir, level, side) {
        const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
        const w = this._near(u);
        const at = new THREE.Vector3(0, 2, 58), look = new THREE.Vector3(5, 0, 0), up = new THREE.Vector3(0, 1, 0);
        if (w > 0) {
          earthSphereMesh.updateWorldMatrix(true, false);
          const M = earthSphereMesh.matrixWorld, turn = (v) => v.clone().transformDirection(M);
          const P = pos.clone().applyMatrix4(M), U = turn(dir), F = turn(level), S = turn(side);
          const round = 0.85 - 0.75 * smooth((u - 0.2) / 0.6);           // from beside it to nearly behind it
          const tall = camera.aspect < 1 ? 1.75 : 1;
          const near = P.clone().addScaledVector(F, -7.6 * tall * Math.cos(round)).addScaledVector(S, 7.6 * tall * Math.sin(round)).addScaledVector(U, 3.1 * tall);
          at.lerp(near, w); look.lerp(P.addScaledVector(F, 1.2).addScaledVector(U, -0.9 * tall), smooth(w * 5)); up.lerp(U, w).normalize();
        }
        camera.fov = 45; camera.updateProjectionMatrix();
        camera.position.copy(at); camera.up.copy(up); camera.lookAt(look);
      },

      _end() {
        this.active = false;
        this._card(false);
        if (this.plane && this.plane.parent) this.plane.parent.remove(this.plane);
        if (this.trail && this.trail.parent) this.trail.parent.remove(this.trail);
        if (this.sky) {
          if (this.sky.parent) this.sky.parent.remove(this.sky);
          this.sky.children.forEach((o) => { o.geometry.dispose(); o.material.dispose(); });
          this.sky = null;
        }
        if (typeof camera !== 'undefined' && camera && camera.up) camera.up.set(0, 1, 0);   // the chase view leans it
        // The reusable plane and trail material belong to the globe; the
        // sampled path and its geometry belong only to this flight.
        this.trailPts = [];
        if (this.trail && this.trail.geometry) {
          this.trail.geometry.dispose();
          this.trail.geometry = new THREE.BufferGeometry().setFromPoints([]);
        }
        SfxBank.loop('thrust_loop').set(0, 1, 0, 0.1);
      },

      update(rawDt, nowSec) {
        if (!this.active) return;
        // Arrival and map readiness are independent. Keep the view and
        // completion check alive while waiting, but sample the path only
        // while the plane is travelling (including its arrival frame).
        const moving = this.t < this.dur && rawDt > 0;
        this.t = Math.min(this.dur, this.t + rawDt);
        const u = Math.min(1, this.t / this.dur);
        const e = this._ease(u), V = () => new THREE.Vector3();
        const dir = this._dir(e, V()), pos = dir.clone().multiplyScalar(this._height(u));
        const u2 = Math.min(1, u + 0.012), u1 = u2 - 0.012;
        const fwd = this._dir(this._ease(u2), V()).multiplyScalar(this._height(u2)).sub(this._dir(this._ease(u1), V()).multiplyScalar(this._height(u1)));
        if (fwd.lengthSq() < 1e-10) fwd.copy(this.vb).sub(this.va);
        const level = fwd.clone().addScaledVector(dir, -fwd.dot(dir)).normalize();
        const side = V().crossVectors(dir, level).normalize();
        // Never steeper than a jet climbs, however short the hop.
        const climb = Math.max(-0.34, Math.min(0.42, Math.atan2(fwd.dot(dir), Math.max(1e-6, fwd.dot(level))) * 0.6));
        fwd.copy(level).multiplyScalar(Math.cos(climb)).addScaledVector(dir, Math.sin(climb));
        let bank = 0.42 * Math.sin(Math.PI * 2 * u) * Math.sin(Math.PI * u) + 0.05 * Math.sin(nowSec * 1.7);
        // The map is still loading: round and round over the city.
        if (u >= 1 && !this.built) {
          this.hold += rawDt;
          const a = this.hold * 1.5, r = 2.1 * Math.min(1, this.hold / 1.2);
          pos.addScaledVector(side, r * (1 - Math.cos(a))).addScaledVector(level, r * Math.sin(a));
          fwd.copy(level).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
          bank -= 0.35 * Math.min(1, this.hold / 1.2);
          pos.addScaledVector(dir, 0.5 * Math.min(1, this.hold / 1.2));   // the low wing clears the levers
        }
        // It grows out of the city it leaves, and goes down into the next one when that is ready.
        const down = Math.min(1, this.t / this.LOWER), off = down >= 1;
        this._pins(1 - (1 - this.LOW) * down * down * (3 - 2 * down));
        this.plane.visible = off;
        if (off) this.size = stepToward(this.size, this.built && u > 0.9 ? 0.25 : 1, this.built && u > 0.9 ? 9 : 4.5, rawDt);
        this.plane.position.copy(pos);
        this.plane.up.copy(dir);
        this.plane.scale.setScalar(Math.max(0.02, this.size));
        this.plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(fwd, V(), dir));
        this.plane.rotateZ(bank);
        const fx = this.plane.userData.fx;
        if (fx) {
          fx.fans.forEach((f) => { f.rotation.z = nowSec * 26; });
          fx.glows.forEach((o) => { o.scale.setScalar(0.28 + 0.16 * Math.sin(Math.PI * u) + 0.03 * Math.sin(nowSec * 40)); });
          const beat = nowSec % 1.1;
          fx.strobe.material.opacity = beat < 0.07 || (beat > 0.16 && beat < 0.23) ? 1 : 0;
          fx.lights.forEach((o) => { o.material.opacity = 0.65 + 0.35 * Math.sin(nowSec * 5); });
        }
        const sky = this.sky || this._makeSky(), shade = sky.userData.shade;
        sky.userData.puffs.material.opacity = 0.34 * Math.min(1, u / 0.15, (1 - u) / 0.12);
        shade.position.copy(pos).setLength(22.12); shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()); shade.scale.setScalar(Math.max(0.02, this.size));
        if (moving && off) {
          const keep = this.trailPts.length === 0 || u - this._trailU >= 1 / 130;
          if (keep) this._trailU = u;
          this._layTrail(pos, side, e * Math.max(0.5, this.ang), keep && this.trailPts.length < this.TRAIL_MAX - 1);
          this.trail.material.uniforms.uHead.value = e * Math.max(0.5, this.ang);
        }
        this.trail.material.uniforms.uFade.value = Math.max(0, Math.min(1, (1 - u) / 0.1));
        // Rotate the globe so the plane stays in view
        const ll = sphereVec3ToLatLon(dir.clone().multiplyScalar(22), 22);
        const tY = -(ll.lon + 90) * (Math.PI / 180);
        const tX = Math.max(-0.8, Math.min(0.85, ll.lat * (Math.PI / 180) * 0.65));
        let dY = tY - app.globeRotY;
        while (dY > Math.PI) dY -= Math.PI * 2;
        while (dY < -Math.PI) dY += Math.PI * 2;
        app.globeRotY += dY * followK(5, rawDt);
        app.globeRotX += (tX - app.globeRotX) * followK(5, rawDt);
        app.targetGlobeRotY = app.globeRotY; app.targetGlobeRotX = app.globeRotX;
        earthSphereMesh.rotation.y = app.globeRotY;
        earthSphereMesh.rotation.x = app.globeRotX;
        if (globeGroup.userData.cloudShell) { globeGroup.userData.cloudShell.rotation.x = app.globeRotX; globeGroup.userData.cloudShell.rotation.y = app.globeRotY + nowSec * 0.012; }
        Chapter.update(nowSec);   // the ice on the globe, and the thaw of the city just set free
        this._view(u, pos, dir, level, side);
        SfxBank.loop('thrust_loop').set(0.12 * Math.sin(Math.PI * u), 0.7 + 0.3 * u, 2200, 0.1);
        const bar = document.querySelector('#transitCard [data-tc-bar]');
        if (bar) bar.style.width = `${(u * 100).toFixed(1)}%`;
        if (u >= 1 && this.built && !this.abortTo) {
          if (staleRun()) { this.requestAbort('globe'); return; }
          this._end();
          this.at = this.to;
          TourScope.runEffect('cityLevers', () => { this.low = false; this._pins(1); }, 2500);   // GlobeDive raises them
          FeelFX.resetForStage();
          document.getElementById('globeLobbyUI').classList.add('hidden');
          app.mode = 'diving';
          app.dive = null; app.diveStarted = false;
        }
      }
    };
