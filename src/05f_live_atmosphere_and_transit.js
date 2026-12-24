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

    // Grass round the ride, off the road. The verge is one flat plane; without something standing on it
    // there is nothing to read speed from. One instanced mesh covers a square round the ride and wraps with
    // it: only the cells that come into range look for their place, a few each frame. Everything that moves
    // is worked out on the GPU: gusts that run over the field, tufts that lie down under a wheel or a monster
    // and stand up again behind it, and the edge of the square shrinking to nothing instead of popping.
    // (Growing in clumps and bending at a contact are ideas from WeedsJS, github.com/maxliebscher/WeedsJS;
    // the library itself needs a newer three.js than this game has.)
    const GrassField = {
      STEP: 1.7, N: 56, COUNT: { high: 3136, medium: 1568, low: 0 }, PRESS: 8,
      mesh: null, slots: null, queue: [],
      build(parent, city) {
        this.mesh = null; this.queue = []; this.slots = null;
        const n = this.COUNT[RenderFX.tier] || 0;
        if (!n || city.plainGround || city.isFinal) return;
        const base = new THREE.Color(city.groundHex || 0x2f6f44), dry = base.r > base.g;   // sand: thin dry tufts
        const P = [], C = [], B = [], tip = new THREE.Color(dry ? 0xe2cb96 : 0xa0d86a).convertSRGBToLinear(), root = new THREE.Color(dry ? 0xc2a56e : 0x43a25c).convertSRGBToLinear(), mid = root.clone().lerp(tip, 0.55);
        const v = (x, y, z, c, bloom) => { P.push(x, y, z); C.push(c.r, c.g, c.b); B.push(bloom); };
        const fine = RenderFX.tier === 'high';
        for (let k = 0; k < (dry ? 5 : 9); k++) {
          const a = k * 2.399963, r = 0.05 + (k % 4) * 0.075, w = fine ? 0.036 : 0.05, h = (dry ? 0.3 : 0.36) + (k * 5 % 4) * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r, sx = -Math.sin(a), sz = Math.cos(a);
          const at = (t, side, c) => v(x * (1 + t * t * 1.1) + sx * w * side * (1 - t * 0.35), h * t, z * (1 + t * t * 1.1) + sz * w * side * (1 - t * 0.35), c, 0);
          if (fine) { at(0, 1, root); at(0, -1, root); at(0.55, 1, mid); at(0.55, 1, mid); at(0, -1, root); at(0.55, -1, mid); at(0.55, 1, mid); at(0.55, -1, mid); at(1, 0, tip); }
          else { at(0, 1, root); at(0, -1, root); at(1, 0, tip); }
        }
        if (!dry) [[0.08, 0.6, 0.02], [-0.16, 0.5, 0.12], [0.02, 0.44, -0.18]].forEach(([x, y, z]) => {   // flowers on a stem, shown on a few tufts
          const w = 0.07, c = { r: 1, g: 1, b: 1 };
          v(x * 0.5 - 0.012, 0, z * 0.5, root, 2); v(x * 0.5 + 0.012, 0, z * 0.5, root, 2); v(x, y, z, mid, 2);
          [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([p, q], i, l) => { const [p2, q2] = l[(i + 1) % 4]; v(x, y - 0.02, z, c, 1); v(x + p * w, y + 0.05, z + q * w, c, 1); v(x + p2 * w, y + 0.05, z + q2 * w, c, 1); });
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aHead', new THREE.Float32BufferAttribute(B, 1));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));   // lit like the ground it grows from
        const bloom = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); bloom.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aBloom', bloom);   // flower colour; w: how yellow the blades are, below 0 no flower
        const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        const U = this.uniforms;
        mat.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, U);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
            uniform float uTime; uniform vec2 uAt; uniform vec4 uPress[${this.PRESS}];
            attribute float aHead; attribute vec4 aBloom;`)
            .replace('#include <color_vertex>', `#include <color_vertex>
            vColor.rgb = aHead > 0.5 && aHead < 1.5 ? aBloom.rgb : mix(vColor.rgb, vColor.rgb * vec3(1.16, 1.05, 0.78), abs(aBloom.w));`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec2 rootAt = instanceMatrix[3].xz; float tall = length(instanceMatrix[1].xyz);
            if (aHead > 0.5 && aBloom.w <= 0.0) transformed *= 0.0;
            transformed *= 1.0 - smoothstep(36.0, 46.0, distance(rootAt, uAt));
            // gusts run over the field, small flutter on top; the tip moves most
            float up = transformed.y * transformed.y * 2.4 + transformed.y * 0.25;
            float gust = sin(dot(rootAt, vec2(0.085, 0.055)) - uTime * 1.7) * 0.5 + 0.5; gust *= gust;
            vec2 lean = vec2(0.86, 0.5) * (gust * 0.55 + 0.06 * sin(uTime * 5.3 + rootAt.x * 1.7 + rootAt.y * 2.3)) * up;
            // lies down away from whatever stands on it or has just passed
            float flat_ = 0.0;
            for (int i = 0; i < ${this.PRESS}; i++) {
              vec2 d = rootAt - uPress[i].xy; float l = length(d), k = uPress[i].w * (1.0 - smoothstep(uPress[i].z * 0.35, uPress[i].z, l));
              lean += d / max(l, 0.05) * k * transformed.y * 1.5; flat_ = max(flat_, k);
            }
            transformed.y *= 1.0 - 0.82 * flat_;
            mat3 turn = mat3(instanceMatrix); transformed.xz += (vec2(dot(turn[0].xz, lean), dot(turn[2].xz, lean))) / max(tall, 0.01);`);
          // both faces of a blade take the light from above
          sh.fragmentShader = sh.fragmentShader.replace(/gl_FrontFacing/g, 'true');
        };
        mat.customProgramCacheKey = () => 'grass2';
        const im = new THREE.InstancedMesh(g, mat, n);
        im.frustumCulled = false; im.receiveShadow = true; im.name = 'grass'; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        for (let i = 0; i < n; i++) im.setMatrixAt(i, zero);
        parent.add(im);
        this.mesh = im; this.bloom = bloom; this.dry = dry; this.trail = []; this._at = 0;
        U.uPress.value.forEach((p) => p.set(0, 0, 1, 0));
        // Each slot stands for one cell of an N x N square of cells, whichever copy of it is nearest.
        this.slots = Array.from({ length: n }, (_, i) => ({ u: (i * 7919) % (this.N * this.N), cx: NaN, cz: NaN }));
      },
      uniforms: { uTime: { value: 0 }, uAt: { value: new THREE.Vector2() }, uPress: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)) } },
      FLOWERS: [[1, 0.72, 0.06], [0.95, 0.95, 0.9], [0.9, 0.12, 0.3], [0.36, 0.22, 0.85]],
      // Slow waves over the map: where grass stands thick and tall, and where it is thin.
      clump(x, z) { return 0.5 + 0.25 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + 0.25 * Math.sin(z * 0.13 + Math.sin(x * 0.05) * 2.4); },
      // A tuft stands on dry ground past the sidewalk, clear of walls.
      free(x, z) {
        const e = queryEnvironmentAt(x, z);
        return e.roadMargin > 2.6 && e.waterDepth <= 0 && e.distToWater > 6 && !PhysicsArena.wallAt(x, z, 0.4, 0);
      },
      // The ride and the monster press the grass; the ride also leaves a track that stands up again in 2.5 s.
      press(dt) {
        const T = this.trail, V = this.uniforms.uPress.value, low = (app.py || 0) < 0.8, last = T[T.length - 1];
        T.forEach((t) => { t.k -= dt / 2.5; });
        while (T.length && (T[0].k <= 0 || T.length > this.PRESS - 2)) T.shift();
        if (low && (!last || Math.hypot(app.px - last.x, app.pz - last.z) > 1.6)) T.push({ x: app.px, z: app.pz, k: 0.9 });
        V[0].set(app.px, app.pz, 2.2, low ? 1 : 0);
        const b = world.boss; V[1].set(b ? b.x : 0, b ? b.z : 0, 5.5, b && !b.defeated ? 1 : 0);
        for (let i = 2; i < this.PRESS; i++) { const t = T[i - 2]; if (t) V[i].set(t.x, t.z, 1.9, Math.max(0, t.k)); else V[i].w = 0; }
      },
      update(dt) {
        const im = this.mesh;
        if (!im || !im.parent || !im.parent.visible) return;
        im.visible = RenderFX.tier !== 'low';   // a slow phone that drops a tier drops the grass too
        if (!im.visible) return;
        this.uniforms.uTime.value += dt; this.uniforms.uAt.value.set(app.px, app.pz); this.press(dt);
        const S = this.STEP, N = this.N, px = Math.floor(app.px / S), pz = Math.floor(app.pz / S);
        const near = (c, p) => c + Math.round((p - c) / N) * N;   // the copy of cell c nearest to p
        if (px !== this._cx || pz !== this._cz || this._new !== im) {
          this._cx = px; this._cz = pz; this._new = im;
          this.slots.forEach((s, i) => {
            const cx = near(s.u % N, px), cz = near(Math.floor(s.u / N), pz);
            if (cx === s.cx && cz === s.cz) return;
            s.cx = cx; s.cz = cz;
            if (!s.wait) { s.wait = true; this.queue.push(i); }
          });
        }
        if (this._at >= this.queue.length) { if (this.queue.length) { this.queue.length = 0; this._at = 0; } return; }
        const d = this._d || (this._d = new THREE.Object3D()), F = this.FLOWERS;
        // after a jump to another place the whole square is new: larger helpings until it is caught up
        const most = this.queue.length - this._at > 600 ? 160 : 60;
        for (let k = 0; k < most && this._at < this.queue.length; k++) {
          const i = this.queue[this._at++], s = this.slots[i];
          s.wait = false;
          const h = Math.abs(Math.sin(s.cx * 127.1 + s.cz * 311.7) * 43758.5453) % 1, h2 = (h * 13.7) % 1, x = (s.cx + h) * S, z = (s.cz + (h * 7.3) % 1) * S, thick = this.clump(x, z);
          const sc = h2 < 0.25 + thick * 0.95 && this.free(x, z) ? 0.65 + thick * 0.75 + h2 * 0.35 : 0;
          d.position.set(x, -0.1, z); d.rotation.set(0, h * 6.28, 0); d.scale.set(sc, sc * (0.8 + thick * 0.45), sc); d.updateMatrix();
          im.setMatrixAt(i, d.matrix);
          const f = F[Math.floor(Math.abs(Math.sin(Math.floor(x / 9) * 12.9 + Math.floor(z / 9) * 78.2)) * 43.7) % F.length], shows = !this.dry && thick > 0.55 && (h * 31) % 1 < 0.22;
          this.bloom.setXYZW(i, f[0], f[1], f[2], (0.05 + 0.75 * ((h * 5.1) % 1) * (1 - thick)) * (shows ? 1 : -1));
        }
        im.instanceMatrix.needsUpdate = true; this.bloom.needsUpdate = true;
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
      active: false, t: 0, dur: 3.2, from: null, to: null, plane: null, trail: null, trailPts: [],
      buildPromise: null, built: false, abortTo: null,

      _makePlane() {
        const g = new THREE.Group();
        const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 });
        const red = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 1.5, 10).rotateX(Math.PI / 2), white);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), white); nose.position.z = 0.75;
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 0.34), white); wing.position.z = 0.05;
        const tailW = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.2), white); tailW.position.z = -0.65;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.26), red); fin.position.set(0, 0.18, -0.62);
        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.2, 10).rotateX(Math.PI / 2), red); stripe.position.z = 0.25;
        g.add(body, nose, wing, tailW, fin, stripe);
        g.scale.setScalar(2.5);
        const trailMat = new THREE.LineDashedMaterial({ color: 0xfde047, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.95 });
        const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        this.trail = new THREE.Line(trailGeo, trailMat);
        return g;
      },

      begin(fromCity, toCity) {
        if (staleRun()) { abandonStaleRun(); return; }
        if (!refreshStoredTourProgress() || !Parts.refreshLocal()) return;
        TourScope.newRun();   // the result screen's run is over: its pending lines must not play over the flight
        const d = I18N[app.lang] || I18N.ko;
        this.from = fromCity; this.to = toCity;
        this.active = true;
        const storyLine = TourStory.onFlight();   // Echo or the Titan over the flight, when a line is waiting
        if (!storyLine) TourScope.later(() => HQVoice.say('flight', { prio: 1, cd: 0, maxDelay: 2000 }), 600, 'run');
        this.t = 0; this.built = false; this.loadFailed = false; this.abortTo = null;
        const a = latLonToSphereVec3(fromCity.lat, fromCity.lon, 1), b = latLonToSphereVec3(toCity.lat, toCity.lon, 1);
        const ang = a.angleTo(b);
        this.dur = Math.max(storyLine ? 5.2 : 2.8, Math.min(4.6, 2.4 + ang * 1.25));
        this.va = a; this.vb = b; this.ang = ang;
        if (!this.plane) this.plane = this._makePlane();
        earthSphereMesh.add(this.plane);
        earthSphereMesh.add(this.trail);
        this.trailPts = [];
        // Globe scene back on, city hidden while the next one loads underneath.
        document.getElementById('highlightReplayOverlay').classList.add('hidden');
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
        const p = app.pendingWinPoster || {};
        const d = I18N[app.lang] || I18N.ko;
        el.querySelector('[data-tc-stars]').textContent = '⭐'.repeat(p.stars ?? 1) + '☆'.repeat(3 - (p.stars ?? 1));
        el.querySelector('[data-tc-title]').textContent = p.title || '';
        el.querySelector('[data-tc-time]').textContent = p.curVal || '';
        el.querySelector('[data-tc-delta]').textContent = p.deltaMsg || d.clearTag;
        el.querySelector('[data-tc-next]').textContent = `✈️ ${app.lang === 'en' ? 'Next' : '다음 도시'}: ${this.to.flag} ${getCityDisplayName(this.to)}`;
        el.querySelector('[data-tc-stage]').textContent = `STAGE ${(countClearedWorldRegions() || 0) + 1}`;
      },

      async requestAbort(target) {
        if (!this.active || this.abortTo) return;
        this.abortTo = target;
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

      _end() {
        this.active = false;
        this._card(false);
        if (this.plane && this.plane.parent) this.plane.parent.remove(this.plane);
        if (this.trail && this.trail.parent) this.trail.parent.remove(this.trail);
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
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        // Great-circle position with an altitude arc
        const sinA = Math.sin(this.ang) || 1e-6;
        const w1 = Math.sin((1 - e) * this.ang) / sinA, w2 = Math.sin(e * this.ang) / sinA;
        const dir = new THREE.Vector3().addScaledVector(this.va, w1).addScaledVector(this.vb, w2).normalize();
        const R = 22 * (1.05 + 0.14 * Math.sin(Math.PI * u));
        const pos = dir.clone().multiplyScalar(R);
        const e2 = Math.min(1, e + 0.01);
        const w1b = Math.sin((1 - e2) * this.ang) / sinA, w2b = Math.sin(e2 * this.ang) / sinA;
        const ahead = new THREE.Vector3().addScaledVector(this.va, w1b).addScaledVector(this.vb, w2b).normalize().multiplyScalar(22 * (1.05 + 0.14 * Math.sin(Math.PI * Math.min(1, u + 0.01))));
        this.plane.position.copy(pos);
        this.plane.up.copy(dir);
        this.plane.lookAt(ahead.lengthSq() > 0 && ahead.distanceTo(pos) > 1e-4 ? ahead : pos.clone().add(new THREE.Vector3(0, 0, 1)));
        if (moving) {
          this.trailPts.push(pos.clone());
          if (this.trailPts.length > 2) {
            this.trail.geometry.dispose();
            this.trail.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPts);
            this.trail.computeLineDistances();
          }
        }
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
        camera.fov = 45 - Math.sin(Math.PI * u) * 6;
        camera.updateProjectionMatrix();
        camera.position.set(0, 2, 58 - Math.sin(Math.PI * u) * 8);
        camera.lookAt(5, 0, 0);
        SfxBank.loop('thrust_loop').set(0.12 * Math.sin(Math.PI * u), 0.7 + 0.3 * u, 2200, 0.1);
        const bar = document.querySelector('#transitCard [data-tc-bar]');
        if (bar) bar.style.width = `${(u * 100).toFixed(1)}%`;
        if (u >= 1 && this.built && !this.abortTo) {
          if (staleRun()) { this.requestAbort('globe'); return; }
          this._end();
          FeelFX.resetForStage();
          document.getElementById('globeLobbyUI').classList.add('hidden');
          app.mode = 'diving';
          app.dive = null; app.diveStarted = false;
        }
      }
    };
