    // =====================================================================================
    // CAMPAIGN: what ties the fifteen cities into one trip.
    //  - Journey: a log of this tour (order of conquests, wins per ride, losses per city, rams,
    //    time on the road). The ending reads it back to the player.
    //  - Chapter: the globe on the title is the world as it was. Once the opening story has run
    //    (the monsters have come) a thin sheet of ice spreads over it from the cities they hold, and
    //    each city set free thaws a circle round it; the last of the ice melts when the final is won.
    //  - EndingTour: before that card the ending goes back to three or four cities of this tour
    //    (where it began, the hardest, the closest win, the last) for a joyride down each one's streets.
    //  - WinClips: the slow-motion takedown of a city win is recorded from the canvas (3 to 6 s,
    //    after the win is settled, so the chase itself is untouched) and kept for the cities the
    //    ending will go back to. The tour plays the clip where there is one and stages the ride
    //    where there is none (no recorder on the device, an older save, a failed recording).
    //  - JourneyRecap: the card between the ending scene and the credits.
    // =====================================================================================
    const Journey = {
      KEY: 'globerun_journey_v1', s: null, _dirty: 0,
      _pending: { rams: 0, sec: 0, ride: {}, mounts: {}, losses: {}, order: [], rides: {} },
      _retry: false, waitingForRead: false,
      _blank() { return { order: [], mounts: {}, ride: {}, losses: {}, rides: {}, clutch: null, rams: 0, sec: 0 }; },
      MAX_COUNT: 1e7,   // rams, wins or seconds: far beyond any tour, far below a corrupted value
      _stageIds() {
        const ids = new Set((typeof GLOBE_CITIES !== 'undefined' ? GLOBE_CITIES : []).map(c => c.id));
        for (const c of [typeof TUTORIAL_CITY !== 'undefined' && TUTORIAL_CITY, typeof RING_CITY !== 'undefined' && RING_CITY,
          typeof GP_CITY !== 'undefined' && GP_CITY, typeof BONUS_CITY !== 'undefined' && BONUS_CITY,
          typeof FINAL_CITY !== 'undefined' && FINAL_CITY]) if (c && c.id) ids.add(c.id);
        return ids;
      },
      // Use the persisted order and last-used mounts first. Keep the existing
      // max-count / closest-win merge policy for independent devices.
      snapshot(remote, includePending = true) {
        // Tour logs are scoped to the pinned tour, unlike lifetime trophies.
        return this._compose(SaveStore.local(this.KEY), remote, includePending);
      },
      _compose(local, remote, includePending) {
        const s = SaveStore.join(this.KEY, local, this.s, remote);
        if (includePending) {
          // Add unpersisted local activity after merging all saved totals,
          // so a larger remote snapshot cannot swallow the pending delta.
          const p = this._pending;
          s.rams += p.rams; s.sec += p.sec;
          for (const k of ['ride', 'mounts', 'losses']) {
            for (const [id, n] of Object.entries(p[k])) s[k][id] = (s[k][id] || 0) + n;
          }
          for (const id of p.order) if (!s.order.includes(id)) s.order.push(id);
          Object.assign(s.rides, p.rides);
          if (p.clutch && (!s.clutch || p.clutch.left < s.clutch.left)) s.clutch = { ...p.clutch };
        }
        return s;
      },
      // Join for the tour log: first-seen order, the larger count, a city's first recorded ride and
      // the closest win. Each field is checked on its own, so a bad one cannot erase a valid sibling.
      _join(...sources) {
        const s = this._blank();
        // A saved/remote recap can be partial or contain fields from an incompatible
        // schema. Validate each field at the shared merge boundary, not at each win,
        // ending or cloud caller. Invalid entries must not erase valid siblings.
        const map = o => o && typeof o === 'object' && !Array.isArray(o);
        // Only real stages and rides can be named, and counts stay within what a tour can reach.
        const stages = this._stageIds();
        const own = (o, id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(o, id);
        const cityOk = id => typeof id === 'string' && stages.has(id);
        const mountOk = id => typeof MOUNTS !== 'undefined' && own(MOUNTS, id);
        const countOk = n => Number.isFinite(n) && n >= 0 && n <= this.MAX_COUNT;
        const include = o => {
          if (!map(o)) return;
          if (Array.isArray(o.order)) o.order.forEach(id => {
            if (cityOk(id) && !s.order.includes(id)) s.order.push(id);
          });
          for (const [k, idOk] of [['mounts', mountOk], ['ride', mountOk], ['losses', cityOk]]) {
            if (!map(o[k])) continue;
            for (const [id, n] of Object.entries(o[k])) {
              if (idOk(id) && countOk(n)) s[k][id] = Math.max(s[k][id] || 0, n);
            }
          }
          if (map(o.rides)) for (const [id, ride] of Object.entries(o.rides)) {
            if (cityOk(id) && mountOk(ride) && !s.rides[id]) s.rides[id] = ride;
          }
          if (map(o.clutch) && cityOk(o.clutch.id) && countOk(o.clutch.left) &&
              (!s.clutch || o.clutch.left < s.clutch.left)) s.clutch = { id: o.clutch.id, left: o.clutch.left };
          if (countOk(o.rams)) s.rams = Math.max(s.rams, o.rams);
          if (countOk(o.sec)) s.sec = Math.max(s.sec, o.sec);
        };
        sources.forEach(include);
        return s;
      },
      // The recap and cloud upload read an independent copy. Avoid storage
      // reads on the per-frame clock and ram paths.
      load() { return this.snapshot(); },
      save(quiet, remote) {
        // Never replace a log whose baseline we couldn't read. Keep the
        // bounded, additive changes separate until we can rebase them once.
        const local = SaveStore.local(this.KEY);
        this.waitingForRead = local === undefined && SaveStore._onTour();
        this.s = this._compose(local, remote, !this.waitingForRead);
        if (!this.waitingForRead) this._pending = this._blank();
        // A failed write may already have reached disk (readback error).
        // Retry its absolute totals, never the same delta a second time.
        this._retry = this.waitingForRead || !SaveStore.write(this.KEY, this.s);
        this._dirty = this._retry ? 1 : 0;
        if (!quiet) CloudSave.markDirty();
        return !this._retry;
      },
      flushPending(retryOnly = false) {
        return !(retryOnly ? this._retry : this._dirty) || this.save(true);
      },
      merge(o) {
        if (o && typeof o === 'object') this.save(true, o);
      },
      reset() {
        this.s = null;
        this._pending = this._blank();
        this.save(false);
      },
      won(city, already) {
        if (!city || city.isTutorial) return;
        const s = this._pending;
        s.mounts[app.mountId] = (s.mounts[app.mountId] || 0) + 1;
        if (!already && !city.isBonus && !city.isFinal && !s.order.includes(city.id)) s.order.push(city.id);
        if (!city.isBonus && !city.isFinal) {
          s.rides[city.id] = app.mountId;
          const left = Math.max(0, app.timeLeft || 0);
          if (!s.clutch || left < s.clutch.left) s.clutch = { id: city.id, left: Math.round(left * 10) / 10 };
        }
        this.save(false);
      },
      lost(id) {
        if (!id) return;
        const s = this._pending;
        s.losses[id] = (s.losses[id] || 0) + 1;
        this.save(false);
      },
      // A newer cloud tour resets the recap synchronously, but the old
      // run's world is abandoned on a later tick. It cannot add to the reset
      // log. Comparing pinned IDs avoids per-frame localStorage reads.
      _oldRun() { return app.runTour != null && app.runTour !== currentTourId(); },
      ram() { if (!this._oldRun()) { this._pending.rams++; this._dirty++; } },
      // Time on the road, counted while a stage is being driven.
      tick(dt) {
        // The driving loop supplies its active frame duration. Wall-clock gaps
        // include pauses, flights, background suspension and graphics recovery.
        if (app.mode !== 'driving' || app.paused || this._oldRun() || !Number.isFinite(dt) || dt <= 0) return;
        const s = this._pending; s.sec += dt;
        s.ride = s.ride || {}; s.ride[app.mountId] = (s.ride[app.mountId] || 0) + dt;   // time on each ride
        if (++this._dirty > 600) this.save(true);   // the clock alone does not wake a cloud write
      },
      // Conquest order; saves from before the log fall back to the globe's own order.
      order() {
        const s = this.load(), seen = {}, out = [];
        s.order.forEach((id) => { const c = GLOBE_CITIES.find((x) => x.id === id); if (c && app.clearedRegions[id] && !seen[id]) { seen[id] = 1; out.push(c); } });
        GLOBE_CITIES.forEach((c) => { if (app.clearedRegions[c.id] && !seen[c.id]) out.push(c); });
        return out;
      },
      favMount() {
        // The ride driven longest (time on the road); older logs only had wins per ride.
        const r = this.load().ride || {};
        const m = Object.keys(r).length ? r : this.load().mounts; let best = null;
        Object.keys(m).forEach((k) => { if (MOUNTS[k] && (!best || m[k] > m[best])) best = k; });
        return best || app.mountId;
      },
      hardest() {
        const l = this.load().losses; let best = null;
        Object.keys(l).forEach((k) => { if (!best || l[k] > l[best]) best = k; });
        if (!best) return null;
        return GLOBE_CITIES.find((c) => c.id === best) || (typeof FINAL_CITY !== 'undefined' && FINAL_CITY.id === best ? FINAL_CITY : null) || (typeof BONUS_CITY !== 'undefined' && BONUS_CITY.id === best ? BONUS_CITY : null);
      }
    };
    SaveStore.bind(Journey.KEY, (...m) => Journey._join(...m));

    const Chapter = {
      shell: null, _f: 0, cover: 0, melt: null, _snap: true,
      MELT: 0.26,   // radius (radians on the globe) that thaws round a city set free
      _cities() { return GLOBE_CITIES.concat([FINAL_CITY]); },
      _build() {
        if (this.shell || typeof earthSphereMesh === 'undefined' || !earthSphereMesh) return;
        const N = this._cities().length;
        const cs = this._cities().map((c) => { const v = latLonToSphereVec3(c.lat, c.lon, 1).normalize(); return new THREE.Vector4(v.x, v.y, v.z, -1); });
        while (cs.length < 20) cs.push(new THREE.Vector4(0, 1, 0, -2));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false,
          uniforms: { uCover: { value: 0 }, uTime: { value: 0 }, uMelt: { value: this.MELT }, uC: { value: cs },
            uFx: { value: 0 }, uRing: { value: -1 }, uSweep: { value: -9 }, uB: { value: new Array(20).fill(-1) },
            uThaw: { value: -1 }, uThawC: { value: new THREE.Vector3(0, -1, 0) }, uGlow: { value: 0 } },
          vertexShader: 'varying vec3 vP; varying vec3 vW; varying vec3 vN; void main(){ vP = normalize(position); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: [
            'uniform float uCover; uniform float uTime; uniform float uMelt; uniform vec4 uC[20]; varying vec3 vP;',
            // freeze cinematic: uFx its strength, uRing the cold shock rings, uSweep the closing sheen
            'uniform float uFx; uniform float uRing; uniform float uSweep; varying vec3 vW; varying vec3 vN;',
            // a city just set free: its ice shatters (flash, breaking ring, cracks shooting out), 0..1, -1 off
            'uniform float uB[20];',
            // the ending's thaw: everything within uThaw radians of uThawC has melted (-1 off), the ice breaking
            // along a ragged front and its cracks lit gold ahead of it; uGlow lights the cracks everywhere
            'uniform float uThaw; uniform vec3 uThawC; uniform float uGlow;',
            // A thin sheet of ice that spreads over the world from the cities the monsters hold, and
            // thaws back round each city as it is set free (a wet rim where it is melting).
            'vec3 h3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }',
            'float vn(vec3 x){ vec3 p = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); float n = 0.0;',
            '  for(int k=0;k<=1;k++) for(int j=0;j<=1;j++) for(int i=0;i<=1;i++){ vec3 g = vec3(float(i),float(j),float(k)); vec3 w = mix(1.0-f, f, g); n += h3(p+g).x * w.x*w.y*w.z; }',
            '  return n; }',
            'float fbm(vec3 x){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a * vn(x); x = x * 2.03 + 7.1; a *= 0.5; } return s; }',
            // nearest and second-nearest cell points: their difference draws the cracks of thin ice
            'vec2 wor(vec3 x){ vec3 p = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;',
            '  for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec3 g = vec3(float(i),float(j),float(k)); vec3 r = g + h3(p+g) - f; float d = dot(r,r); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }',
            '  return vec2(sqrt(d1), sqrt(d2)); }',
            'void main(){',
            '  if (uCover <= 0.001 && uRing < 0.0) discard;',
            '  float n = fbm(vP * 3.0 + 5.0);',
            '  float seed = 9.0, hole = 0.0, wet = 0.0, rim = 0.0, ring = 0.0, burst = 0.0, band = 0.0;',
            '  for (int i = 0; i < 20; i++) {',
            '    vec4 c = uC[i]; if (c.w < -1.5) continue;',
            '    float ang = acos(clamp(dot(vP, c.xyz), -1.0, 1.0));',
            // each monster city starts freezing a little after the last, and sends out a cold ring
            '    if (c.w < 0.0) { seed = min(seed, ang + h3(c.xyz * 13.0).x * 0.45);',
            '      if (uRing >= 0.0) ring = max(ring, exp(-pow((ang - uRing) / 0.018, 2.0)) * (1.0 - uRing / 0.75));',
            '      continue; }',
            '    float d = ang + (n - 0.5) * 0.12;',
            '    hole = max(hole, 1.0 - smoothstep(c.w * 0.82, c.w, d));',
            '    float r = exp(-pow((d - c.w) / 0.025, 2.0)) * step(0.01, c.w);',
            '    wet = max(wet, r * (1.0 - smoothstep(uMelt * 0.8, uMelt, c.w)));',   // only while it is thawing
            '    rim = max(rim, r);',
            '    float bp = uB[i];',
            '    if (bp >= 0.0) {',
            '      float fade = 1.0 - bp;',
            '      float reach = c.w + 0.03 + 0.26 * sqrt(bp);',
            '      burst = max(burst, exp(-pow(ang / (0.05 + 0.1 * bp), 2.0)) * fade * fade * 2.0',   // the flash at the city
            '        + exp(-pow((ang - c.w - 0.015) / 0.014, 2.0)) * fade);',                         // the breaking edge
            // the ice's own cracks light up in a band running out from the city
            '      band = max(band, step(c.w, ang) * (1.0 - smoothstep(reach - 0.08, reach, ang)) * fade * (1.0 - smoothstep(0.0, reach, ang - c.w) * 0.6));',
            '    }',
            '  }',
            '  if (seed > 8.0) seed = 0.0;',
            '  float front = pow(uCover, 1.6) * 3.4;',
            '  float df = seed + (n - 0.5) * 0.5;',
            '  float cov = 1.0 - smoothstep(front - 0.1, front, df);',
            '  float edge = exp(-pow((df - front + 0.05) / 0.05, 2.0)) * step(uCover, 0.98);',
            '  float tw = 0.0, tEdge = 0.0, tBand = 0.0;',
            '  if (uThaw >= 0.0) {',
            '    float ta = acos(clamp(dot(vP, uThawC), -1.0, 1.0)) + (n - 0.5) * 0.55 + (fbm(vP * 11.0 + 2.0) - 0.5) * 0.16;',
            '    tw = 1.0 - smoothstep(uThaw - 0.04, uThaw, ta);',
            '    tEdge = exp(-pow((ta - uThaw) / 0.03, 2.0));',
            '    tBand = step(uThaw, ta) * (1.0 - smoothstep(uThaw, uThaw + 0.75, ta));',
            '  }',
            '  float ice = cov * (1.0 - hole) * (1.0 - tw);',
            '  tEdge *= cov * (1.0 - hole);',
            // frost veins grow just ahead of the sheet, like crystals reaching out
            '  float ahead = (1.0 - cov) * smoothstep(front + 0.17, front - 0.02, df) * step(uCover, 0.98);',
            '  float fres = pow(1.0 - max(dot(normalize(vN), normalize(cameraPosition - vW)), 0.0), 3.0);',
            '  burst *= max(cov, 0.35); band *= cov;',
            '  if (ice + edge + wet + ahead + ring + burst + band + tEdge <= 0.003) discard;',
            '  float grain = fbm(vP * 16.0 + 3.0);',
            '  vec3 g = floor(vP * 160.0); float spark = step(0.992, h3(g).x) * (0.5 + 0.5 * sin(uTime * 2.5 + h3(g).y * 40.0));',
            '  float patchy = smoothstep(0.42, 0.62, fbm(vP * 2.6 + 9.0));',   // cracks only here and there
            // gold in every crack just ahead of the front; further off only in the long cracks the sheet already shows
            '  float lit = clamp(tBand + uGlow * patchy, 0.0, 1.0) * ice;',
            '  float crack = 0.0, hair = 0.0, vein = 0.0, gold = 0.0;',
            '  if (ice * patchy + ahead + band + lit > 0.01) {',   // the cell pattern is only worked out where it can show
            '    vec3 q = vP * (1.0 + (fbm(vP * 5.0 + 11.0) - 0.5) * 0.12);',
            '    vec2 w1 = wor(q * 9.0); vec2 w2 = wor(q * 24.0 + 4.0);',
            '    float c1 = 1.0 - smoothstep(0.0, 0.032, w1.y - w1.x), c2 = 1.0 - smoothstep(0.0, 0.05, w2.y - w2.x);',
            '    crack = c1 * patchy; hair = c2 * patchy;',
            '    gold = lit * max(c1, c2 * 0.75) * (0.75 + 0.25 * sin(uTime * 9.0 + n * 40.0));',   // the long cracks of thin ice, and fine hairlines between them
            '    vein = ahead * max(1.0 - smoothstep(0.0, 0.045, w1.y - w1.x), (1.0 - smoothstep(0.0, 0.06, w2.y - w2.x)) * 0.7);',
            '    burst += band * max(1.0 - smoothstep(0.0, 0.05, w1.y - w1.x), (1.0 - smoothstep(0.0, 0.07, w2.y - w2.x)) * 0.8) * 1.6;',
            '  }',
            // a band of light crossing the face of the globe from left to right (world space, so it shows from the camera)
            '  float sheen = exp(-pow((dot(normalize(vN), normalize(vec3(1.0, 0.35, 0.0))) - uSweep) / 0.1, 2.0)) * ice;',
            '  float a = ice * (0.24 + 0.24 * grain + spark * 0.8 + crack * 0.2 + hair * 0.06 + fres * 0.22) + edge * (0.6 + 0.4 * uFx) * cov + wet * 0.4 * cov + rim * 0.18 * cov',
            '          + vein * (0.35 + 0.45 * uFx) + ring * 0.8 * uFx + sheen * 0.45 + burst * 0.85 + gold * 0.95 + tEdge * 0.95;',
            '  vec3 col = mix(vec3(0.74, 0.90, 1.0), vec3(1.0), clamp(0.3 + grain * 0.6 + spark + edge + crack * 0.5 + sheen, 0.0, 1.0));',
            '  col = mix(col, vec3(0.62, 0.88, 1.0), clamp(vein + ring, 0.0, 1.0) * 0.6);',
            '  col = mix(col, vec3(1.0), clamp(burst, 0.0, 1.0) * 0.7);',
            '  col = mix(col, vec3(0.45, 0.74, 0.96), clamp(wet * cov * 0.8, 0.0, 1.0));',   // melting: wet and blue
            '  col = mix(col, vec3(1.0, 0.84, 0.42), clamp(gold, 0.0, 1.0));',
            '  col = mix(col, vec3(1.0, 0.97, 0.82), clamp(tEdge, 0.0, 1.0));',
            '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.8 + 0.12 * max(uFx, clamp(burst, 0.0, 1.0)) + 0.2 * clamp(gold + tEdge, 0.0, 1.0)));',
            '}'].join('\n')
        });
        this.shell = new THREE.Mesh(new THREE.SphereGeometry(22.14, 64, 44), mat);
        this.shell.renderOrder = 2; this.shell.visible = false;
        earthSphereMesh.add(this.shell);
        this.melt = new Array(N).fill(0);
        this.burst = new Array(N).fill(-1);
      },
      BURST: 1.5,   // seconds the ice round a freed city takes to shatter and melt back
      // Ice shards thrown up from a freed city, falling back as they fade (one burst at a time).
      _shatter(city) {
        const dir = latLonToSphereVec3(city.lat, city.lon, 1).normalize();
        if (!this.shards) {
          const n = 90, geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
          const cv = document.createElement('canvas'); cv.width = cv.height = 32;
          const cx = cv.getContext('2d'), gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
          gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(200,236,255,0.9)'); gr.addColorStop(1, 'rgba(160,215,255,0)');
          cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
          this.shards = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.95, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, sizeAttenuation: true }));
          this.shards.renderOrder = 3; this.shards.userData.v = new Float32Array(n * 3);
          earthSphereMesh.add(this.shards);
        }
        const P = this.shards.geometry.attributes.position, V = this.shards.userData.v;
        const t1 = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0.001)).normalize(), t2 = new THREE.Vector3().crossVectors(dir, t1);
        for (let i = 0; i < P.count; i++) {
          const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5, up = 2 + Math.random() * 4;
          V[i * 3] = t1.x * Math.cos(a) * sp + t2.x * Math.sin(a) * sp + dir.x * up;
          V[i * 3 + 1] = t1.y * Math.cos(a) * sp + t2.y * Math.sin(a) * sp + dir.y * up;
          V[i * 3 + 2] = t1.z * Math.cos(a) * sp + t2.z * Math.sin(a) * sp + dir.z * up;
        }
        this.shards.userData.origin = dir.clone().multiplyScalar(22.3); this.shards.userData.t = 0;
        this.shards.visible = true;
        const S = typeof SfxBank !== 'undefined' ? SfxBank : null;
        if (S && S.ctx) {
          S.play('glass_heavy_' + Math.floor(Math.random() * 3), { rate: 1.05, gain: 0.5 });
          S.play('glass_heavy_1', { rate: 2.6, highpass: 2600, gain: 0.22, delay: 0.1 });
          S.play('glass_heavy_2', { rate: 3.6, highpass: 4200, gain: 0.16, delay: 0.32 });
        }
        if (navigator.vibrate) { try { navigator.vibrate([18, 40, 12]); } catch (e) {} }
      },
      _shardTick(dt) {
        const sh = this.shards;
        if (!sh || !sh.visible) return;
        const u = sh.userData; u.t += dt;
        const P = sh.geometry.attributes.position, V = u.v, o = u.origin, k = u.t, g = 6.5;
        const n = o.clone().normalize();
        for (let i = 0; i < P.count; i++) {
          // thrown out along the surface and up, pulled back down toward the globe
          P.setXYZ(i, o.x + V[i * 3] * k - n.x * g * k * k * 0.5, o.y + V[i * 3 + 1] * k - n.y * g * k * k * 0.5, o.z + V[i * 3 + 2] * k - n.z * g * k * k * 0.5);
        }
        P.needsUpdate = true;
        sh.material.opacity = Math.max(0, 1 - k / 1.1);
        if (k > 1.15) sh.visible = false;
      },
      // The ending's thaw (ThawCine) sets the ice frame by frame: one front running over the globe from the Antarctic.
      _thaw(nowSec, dt) {
        const U = this.shell.material.uniforms;
        this.cover = ThawCine.cover();
        this._cities().forEach((c, i) => {
          const free = !c.isFinal && !!app.clearedRegions[c.id];
          this.melt[i] = free ? this.MELT : 0; this.burst[i] = -1;
          U.uC.value[i].w = free ? this.MELT : -1; U.uB.value[i] = -1;
        });
        U.uMelt.value = this.MELT;
        U.uCover.value = this.cover; U.uTime.value = nowSec;
        U.uFx.value = 0; U.uRing.value = -1; U.uSweep.value = -9;
        U.uThaw.value = ThawCine.front(); U.uGlow.value = ThawCine.glow();
        if (U.uThawC.value.copy) U.uThawC.value.copy(ThawCine.origin());
        this._shardTick(dt);
        this.shell.visible = this.cover > 0.001;
      },
      // Called every frame on the globe.
      update(nowSec) {
        EndingResume.update();
        AfterEnding.update();
        this._build();
        if (!this.shell) return;
        const dt = Math.min(0.1, this._last ? nowSec - this._last : 0); this._last = nowSec;
        const title = typeof TitleIntro !== 'undefined' && TitleIntro.active;
        const healed = !!(SpecialStages.state && SpecialStages.state.finalBeaten);
        const begun = (typeof Story !== 'undefined' && Story.seen('opening')) || countClearedWorldRegions() > 0;
        // The ice is part of the save. The world freezes over on screen once, in FreezeCine after the opening
        // story; whoever comes back to a journey under way finds it iced already, from the title on.
        const want = (begun && !healed) ? 1 : 0;
        const cs = this._cities(), U = this.shell.material.uniforms;
        if (ThawCine.active) { this._thaw(nowSec, dt); return; }
        U.uMelt.value = this.MELT; U.uThaw.value = -1; U.uGlow.value = 0;
        if (FreezeCine.active) this.cover = FreezeCine.cover();
        else {
          // Ice that is there without the cinematic was there before (a save opened, progress from the cloud):
          // it is simply shown, with the cities already free thawed. Only a thaw takes its time.
          if (want > this.cover) this._snap = true;
          this.cover = this._snap ? want : Math.max(want, this.cover - dt / 4.5);
        }
        // A city set free shatters its ice the first time the frozen globe is on screen after it: just
        // after take-off on the flight that leaves it, or on the globe. The final's thaw stays slow.
        const inFlight = app.mode === 'flightTransit';
        const burstNow = !inFlight || StageTransit.t > 0.3;   // on a flight, once the camera has left the ground
        cs.forEach((c, i) => {
          const free = !!app.clearedRegions[c.id] || (c.isFinal && healed);
          const tg = free ? this.MELT : 0;
          if (this._snap) { this.melt[i] = tg; this.burst[i] = -1; }
          else if (this.burst[i] >= 0) {
            this.burst[i] += dt;
            const p = Math.min(1, this.burst[i] / this.BURST);
            this.melt[i] = this.MELT * (1 - Math.pow(1 - p, 3));   // fast at first, settling
            if (p >= 1) { this.melt[i] = tg; this.burst[i] = -1; }
          } else if (tg > this.melt[i] && this.melt[i] < 0.001 && this.cover > 0.7 && !healed && !c.isFinal) {
            // its ice is still whole: it shatters when its moment comes (on a flight only the city
            // being left; others wait for the globe)
            if (burstNow && (!inFlight || StageTransit.from === c)) { this.burst[i] = 0; this._shatter(c); }
          }
          // otherwise (the final's thaw, a refreeze, a thaw cut short) the old steady pace
          else if (this.cover > 0.7 || tg < this.melt[i]) this.melt[i] += Math.sign(tg - this.melt[i]) * Math.min(Math.abs(tg - this.melt[i]), dt * this.MELT / 2.6);
          U.uC.value[i].w = free || this.melt[i] > 0.001 ? this.melt[i] : -1;
          U.uB.value[i] = this.burst[i] >= 0 ? Math.min(1, this.burst[i] / this.BURST) : -1;
        });
        this._shardTick(dt);
        if (!title) this._snap = false;
        U.uCover.value = this.cover; U.uTime.value = nowSec;
        U.uFx.value = FreezeCine.active ? FreezeCine.fx() : 0;
        U.uRing.value = FreezeCine.active ? FreezeCine.ring() : -1;
        U.uSweep.value = FreezeCine.active ? FreezeCine.sweep() : -9;
        this.shell.visible = this.cover > 0.001 || U.uRing.value >= 0;
      }
    };

    // After the opening story: the world freezes over on the globe before the first dive. Cold rings
    // go out from the cities the monsters hold, frost veins race ahead of a sheet of thin ice, the
    // camera pushes in as the globe turns, and a sheen crosses the ice at the end. Tap to skip.
    const FreezeCine = {
      active: false, t: 0, done: null, DUR: 6.6, flakes: null, _wind: null,
      _ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); },
      // uCover drives the shader's front as 3.4 * cover^1.6; pick cover so the front itself moves
      // steadily (to about 1 rad from each city) from 0.6 s to 4.8 s, then the last gaps close.
      cover() {
        const u = Math.max(0, Math.min(1, (this.t - 0.6) / 4.2)), f = 1.05 * Math.pow(u, 0.85);
        const c = Math.pow(f / 3.4, 1 / 1.6);
        return this.t < 4.8 ? c : c + (1 - c) * this._ease((this.t - 4.8) / 0.6);
      },
      ring() { return this.t < 0.15 || this.t > 1.75 ? -1 : 0.75 * (1 - Math.pow(1 - (this.t - 0.15) / 1.6, 2)); },
      sweep() { return this.t < 4.9 ? -9 : -1.1 + 2.2 * this._ease((this.t - 4.9) / 1.2); },
      fx() { return 1 - this._ease((this.t - 5.4) / 1.2); },
      play(done) {
        Chapter._build();
        if (this.active || !Chapter.shell || window.__qaSkipFlow || Chapter.cover > 0.5) { done && done(); return; }
        this.active = true; this.t = 0; this.done = done;
        ['globeLobbyUI', 'cityChipsBar'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
        let skip = document.getElementById('freezeCineSkip');
        if (!skip) { skip = document.createElement('div'); skip.id = 'freezeCineSkip'; document.body.appendChild(skip); }
        skip.classList.remove('hidden');
        skip.onpointerdown = Gate.onInput((e) => { e.preventDefault(); this.finish(); });
        this._flakes(true);
        this._sound();
      },
      _flakes(on) {
        if (!on) { if (this.flakes) this.flakes.visible = false; return; }
        if (!this.flakes) {
          const n = 700, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
            seed[i * 3] = Math.atan2(r * Math.sin(a), r * Math.cos(a)); seed[i * 3 + 1] = Math.asin(u); seed[i * 3 + 2] = Math.random();
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          const cv = document.createElement('canvas'); cv.width = cv.height = 32;
          const cx = cv.getContext('2d'), gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
          gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(210,238,255,0.8)'); gr.addColorStop(1, 'rgba(180,225,255,0)');
          cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
          const mat = new THREE.PointsMaterial({ size: 0.42, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, sizeAttenuation: true });
          this.flakes = new THREE.Points(geo, mat); this.flakes.userData.seed = seed; this.flakes.renderOrder = 3;
          earthSphereMesh.add(this.flakes);
        }
        this.flakes.visible = true;
      },
      _sound() {
        const S = typeof SfxBank !== 'undefined' ? SfxBank : null;
        if (!S || !S.ctx) return;
        try { SoundStudio.duckMusic && SoundStudio.duckMusic(0.55, 5.5); } catch (e) {}
        S.play('lowboom_0', { rate: 0.55, lowpass: 900, gain: 0.55, rateVar: 0 });
        S.play('glass_heavy_0', { rate: 1.9, highpass: 1800, gain: 0.3, owner: this, delay: 0.15 });
        for (let i = 0; i < 14; i++) {
          S.play('glass_heavy_' + (i % 3), { rate: 2.4 + Math.random(), highpass: 3000, gain: 0.07 + Math.random() * 0.08, pan: Math.random() * 1.6 - 0.8, owner: this, delay: 0.8 + i * 0.29 + Math.random() * 0.15 });
        }
        S.play('glass_heavy_2', { rate: 3.8, highpass: 4500, gain: 0.22, owner: this, delay: 5.0, rateVar: 0 });
        // a cold wind that rises and dies away: band-passed noise sweeping upward
        const ctx = S.ctx, len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
        const g = ctx.createGain(), t0 = ctx.currentTime;
        bp.frequency.setValueAtTime(300, t0); bp.frequency.exponentialRampToValueAtTime(2600, t0 + 4.6);
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.2, t0 + 1.4); g.gain.linearRampToValueAtTime(0.12, t0 + 4.4); g.gain.linearRampToValueAtTime(0, t0 + 6.0);
        src.connect(bp).connect(g).connect(S.out); src.start(t0); src.stop(t0 + 6.2);
        this._wind = { src, g };
      },
      update(dt) {
        if (!this.active) return;
        this.t += dt;
        app.targetGlobeRotY += dt * 0.32;   // the globe turns under the spreading ice
        if (this.flakes) {
          const P = this.flakes.geometry.attributes.position, sd = this.flakes.userData.seed, n = P.count;
          for (let i = 0; i < n; i++) {
            const lon = sd[i * 3] + this.t * (0.12 + sd[i * 3 + 2] * 0.1), lat = sd[i * 3 + 1];
            // each fleck drifts down from high above onto the ice
            const r = 22.3 + Math.max(0, 5.5 - this.t * (1.2 + sd[i * 3 + 2])) ;
            P.setXYZ(i, r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon));
          }
          P.needsUpdate = true;
          this.flakes.material.opacity = Math.min(1, this.t / 0.6) * (1 - this._ease((this.t - 4.6) / 1.6)) * 0.9;
        }
        if (this.t >= this.DUR) this.finish();
      },
      // Camera on the globe: a slow push in, a short shake as the cold rings go out, back out at the end.
      camera() {
        if (!this.active) return;
        const push = this._ease(this.t / 2.4) * (1 - this._ease((this.t - 5.2) / 1.4));
        const sh = this.t > 0.15 && this.t < 1.2 ? (1.2 - this.t) * 0.35 : 0;
        camera.position.set((Math.random() - 0.5) * sh, 2 + (Math.random() - 0.5) * sh, 58 - push * 9);
        camera.lookAt(5, 0, 0);
      },
      cancel() {
        if (!this.active) return;
        this.done = null; // release the effects without launching the previous tour's city
        this.finish();
        Chapter.cover = 0;
        ['globeLobbyUI', 'cityChipsBar'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.remove('hidden'); });
      },
      finish() {
        if (!this.active) return;
        this.active = false; this.t = this.DUR;
        Chapter.cover = 1;
        this._flakes(false);
        if (typeof SfxBank !== 'undefined' && SfxBank.cancel) SfxBank.cancel(this);
        if (this._wind) { try { this._wind.g.gain.cancelScheduledValues(0); this._wind.g.gain.setTargetAtTime(0, this._wind.src.context.currentTime, 0.15); } catch (e) {} this._wind = null; }
        const skip = document.getElementById('freezeCineSkip'); if (skip) skip.classList.add('hidden');
        const done = this.done; this.done = null;
        done && done();
      }
    };

    // The ending's thaw: the world on the globe, still iced over, melts completely. The core has
    // turned warm again, so the Antarctic thaws first, then each city set free widens its circle in
    // turn (a breaking flash, a wet blue rim running out) until the circles meet, a warm sheen
    // crosses what is left and the last of the sheet fades. Golden motes rise off the globe.
    // Tap to skip. Entered through the ending session's step (playFullEnding).
    // The ending's thaw. The Titan fell in the Antarctic, and the warmth comes back from there: the ice round it
    // cracks with light, then breaks away along one front that runs over the whole globe to the far side, the
    // shards flying off it, while the camera rides up with it from under the pole. With the last of it gone the
    // world stands in its own colours again, bright, golden motes rising off it.
    //   0 to SPARK s      under the Antarctic: the cracks light up gold round the pole
    //   SPARK to GONE s   the front runs over the globe (front(), radians from the Antarctic)
    //   GONE s            the last ice goes in a flash
    //   then              the healed globe, the camera drawing back to the lobby's frame; the caption at CAP s
    const ThawCine = {
      active: false, t: 0, done: null, DUR: 10.5, motes: null, frags: null, corona: null, _snd: [],
      SPARK: 1.5, GONE: 6.3, CAP: 7.6, SKIP: 1.5, FAR: 3.75,   // FAR: past the far side of the globe, ragged edge and all
      _ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); },
      // How far the thaw has run from the Antarctic (radians on the globe): slowly at first, then sweeping.
      front(t = this.t) { const k = Math.max(0, Math.min(1, (t - this.SPARK) / (this.GONE - this.SPARK))); return 0.1 * this._ease(t / this.SPARK) + (this.FAR - 0.1) * k * k * (3 - 2 * k) * (0.35 + 0.65 * k); },
      // The cracks light up over the whole sheet as it starts to give.
      glow() { return 0.3 * this._ease((this.t - 0.3) / 1.6); },
      cover() { return this.t < this.GONE ? 1 : 0; },
      origin() {
        if (!this._o) this._o = latLonToSphereVec3(FINAL_CITY.lat, FINAL_CITY.lon, 1).normalize();
        return this._o;
      },
      play(done) {
        Chapter._build();
        if (this.active || !Chapter.shell || window.__qaSkipFlow) { done && done(); return; }
        this.active = true; this.t = 0; this.done = done; this._flashed = false;
        this._lit = (typeof dirLight !== 'undefined' && dirLight && hemiLight) ? { p: dirLight.position.clone(), tp: dirLight.target.position.clone(), c: dirLight.color.getHex(), i: dirLight.intensity, hc: hemiLight.color.getHex(), hg: hemiLight.groundColor.getHex(), hi: hemiLight.intensity } : null;
        app.mode = 'endingThaw'; app.paused = false; app.speed = 0;
        ['globeLobbyUI', 'cityChipsBar', 'drivingHud', 'stageFinishModal', 'highlightReplayOverlay', 'bossIntroOverlay'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
        document.body.classList.remove('phase-chase', 'phase-cruise', 'phase-bonus');
        // the globe on its dark sky, as on the lobby
        globeGroup.visible = true; cityWorldGroup.visible = false; playerRoot.visible = false;
        skyMesh.visible = false;
        if (sunOrbMesh) sunOrbMesh.visible = false;
        if (sunHaloSprite) sunHaloSprite.visible = false;
        if (weatherPointsMesh) weatherPointsMesh.visible = false;
        scene.fog = null; scene.background = new THREE.Color(0x061428);
        let el = document.getElementById('thawCine');
        if (!el) {
          el = document.createElement('div'); el.id = 'thawCine';
          el.innerHTML = '<div class="tc-flash"></div><div class="tc-cap"></div>';
          document.body.appendChild(el);
          // a tap skips it, but not the tap that was still closing the story before it
          el.addEventListener('pointerdown', Gate.onInput((e) => { if (e && e.preventDefault) e.preventDefault(); if (this.t > this.SKIP) this.finish(); }));
        }
        el.querySelector('.tc-cap').textContent = app.lang === 'en' ? 'The ice has melted all over the world' : '세상의 얼음이 모두 녹았어요';
        el.classList.remove('hidden', 'cap', 'flash');
        this._motes(true);
        this._fragments(true);
        this._sound();
      },
      _dot() {
        if (this._tex) return this._tex;
        const cv = document.createElement('canvas'); cv.width = cv.height = 32;
        const cx = cv.getContext('2d'), gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
        return (this._tex = new THREE.CanvasTexture(cv));
      },
      // Golden motes rising off the thawed globe.
      _motes(on) {
        if (!on) { if (this.motes) this.motes.visible = false; return; }
        if (!this.motes) {
          const n = 520, seed = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
            seed[i * 3] = a; seed[i * 3 + 1] = Math.asin(u); seed[i * 3 + 2] = Math.random();
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
          const mat = new THREE.PointsMaterial({ size: 0.5, color: 0xffd98a, map: this._dot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, sizeAttenuation: true });
          this.motes = new THREE.Points(geo, mat); this.motes.userData.seed = seed; this.motes.renderOrder = 3;
          earthSphereMesh.add(this.motes);
        }
        this.motes.visible = true; this.motes.material.opacity = 0;
      },
      // The ice that breaks off along the front: each shard leaves the globe where the front is at its moment,
      // flies out and on the way the thaw is going, and fades.
      _fragments(on) {
        if (!on) { if (this.frags) this.frags.visible = false; if (this.corona) this.corona.visible = false; return; }
        if (!this.frags) {
          const n = 1800, geo = new THREE.BufferGeometry(), sd = new Float32Array(n * 6);
          for (let i = 0; i < n; i++) {
            sd[i * 6] = this.SPARK * 0.4 + Math.pow(Math.random(), 0.8) * (this.GONE - this.SPARK * 0.4);   // when it breaks off
            sd[i * 6 + 1] = Math.random() * Math.PI * 2;                                                   // where along the front
            sd[i * 6 + 2] = 3 + Math.random() * 9; sd[i * 6 + 3] = 0.5 + Math.random() * 3.5;              // out, and onward
            sd[i * 6 + 4] = 0.9 + Math.random() * 1.1; sd[i * 6 + 5] = (Math.random() - 0.5) * 0.3;        // life; off the line
          }
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
          geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
          this.frags = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.25, map: this._dot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
          this.frags.userData.seed = sd; this.frags.renderOrder = 3; this.frags.frustumCulled = false;
          earthSphereMesh.add(this.frags);
          // the light behind the world when the last ice goes
          const cv = document.createElement('canvas'); cv.width = cv.height = 128;
          const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
          // (the globe's own edge is at 0.62 of the sprite: the light starts under it and thins out from there)
          gr.addColorStop(0, 'rgba(255,240,190,0.9)'); gr.addColorStop(0.6, 'rgba(255,240,190,0.9)'); gr.addColorStop(0.72, 'rgba(255,226,150,0.4)'); gr.addColorStop(0.86, 'rgba(255,210,120,0.12)'); gr.addColorStop(1, 'rgba(255,200,110,0)');
          cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
          this.corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
          this.corona.renderOrder = 1;
          earthSphereMesh.add(this.corona);
        }
        this.frags.visible = true; this.corona.visible = true; this.corona.material.opacity = 0;
      },
      _fragTick() {
        const f = this.frags;
        if (!f || !f.visible) return;
        const P = f.geometry.attributes.position, C = f.geometry.attributes.color, sd = f.userData.seed, n = P.count, a = this.origin();
        if (!this._e1) { this._e1 = new THREE.Vector3().crossVectors(a, new THREE.Vector3(0.3, 0.1, 1)).normalize(); this._e2 = new THREE.Vector3().crossVectors(a, this._e1); }
        const e1 = this._e1, e2 = this._e2;
        for (let i = 0; i < n; i++) {
          const age = this.t - sd[i * 6], life = sd[i * 6 + 4];
          if (age < 0 || age > life) { C.setXYZ(i, 0, 0, 0); continue; }
          const u = age / life, th = this.front(sd[i * 6]) + sd[i * 6 + 5] + sd[i * 6 + 3] * age / 22, ph = sd[i * 6 + 1];
          const r = 22.3 + sd[i * 6 + 2] * age * (1 - 0.4 * u), st = Math.sin(th), ct = Math.cos(th), cp = Math.cos(ph), sp = Math.sin(ph);
          P.setXYZ(i, (a.x * ct + (e1.x * cp + e2.x * sp) * st) * r, (a.y * ct + (e1.y * cp + e2.y * sp) * st) * r, (a.z * ct + (e1.z * cp + e2.z * sp) * st) * r);
          const k = (1 - u) * (1 - u) * (0.75 + 0.25 * Math.sin(age * 23 + i));   // glinting as it turns
          C.setXYZ(i, k, k * (0.92 + 0.08 * u), k * (1 - 0.35 * u));
        }
        P.needsUpdate = true; C.needsUpdate = true;
      },
      // Ice giving way under a warm chord that swells till the last of it goes, with a deep crack to start it and
      // the whole sheet breaking at the end.
      _sound() {
        const S = typeof SfxBank !== 'undefined' ? SfxBank : null;
        if (!S || !S.ctx) return;
        try { SoundStudio.duckMusic && SoundStudio.duckMusic(0.5, this.DUR - 1); } catch (e) {}
        S.play('lowboom_1', { rate: 0.6, gain: 0.5, owner: this, delay: 0.25 });
        S.play('glass_heavy_0', { rate: 1.1, gain: 0.5, owner: this, delay: 0.35 });
        for (let i = 0; i < 20; i++) {
          const at = this.SPARK + (this.GONE - this.SPARK) * (i + Math.random() * 0.6) / 20;
          S.play('glass_heavy_' + (i % 3), { rate: 1.5 + Math.random() * 1.5, highpass: 1400, gain: 0.07 + 0.1 * (i / 20) + Math.random() * 0.06, pan: Math.random() * 1.6 - 0.8, owner: this, delay: at });
        }
        S.play('break_0', { rate: 0.8, gain: 0.7, owner: this, delay: this.GONE - 0.05 });
        S.play('glass_heavy_2', { rate: 0.9, gain: 0.55, owner: this, delay: this.GONE });
        S.play('lowboom_1', { rate: 0.5, gain: 0.6, owner: this, delay: this.GONE });
        const ctx = S.ctx, t0 = ctx.currentTime, g = ctx.createGain(), lp = ctx.createBiquadFilter(), G = this.GONE, D = this.DUR;
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, t0); lp.frequency.exponentialRampToValueAtTime(4200, t0 + G + 0.4);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.05, t0 + G - 0.6); g.gain.exponentialRampToValueAtTime(0.11, t0 + G + 0.3);
        g.gain.setValueAtTime(0.11, t0 + G + 1.6); g.gain.exponentialRampToValueAtTime(0.0005, t0 + D - 0.1);
        lp.connect(g).connect(S.out);
        // D major, spread wide: D3 A3 D4 F#4 A4 D5, each a little detuned for warmth; the top comes in with the light
        const oscs = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33].map((f, i) => {
          const o = ctx.createOscillator(); o.type = i < 2 ? 'triangle' : 'sine';
          o.frequency.setValueAtTime(f, t0); o.detune.setValueAtTime((i % 2 ? 6 : -6), t0);
          o.connect(lp); o.start(t0 + (i === 5 ? G : i * 0.3)); o.stop(t0 + D + 0.1);
          return o;
        });
        this._snd = { g, oscs };
      },
      _hush() {
        const s = this._snd;
        if (!s || !s.g) return;
        try { const now = s.g.context.currentTime; s.g.gain.cancelScheduledValues(now); s.g.gain.setTargetAtTime(0, now, 0.15); s.oscs.forEach((o) => o.stop(now + 0.8)); } catch (e) {}
        this._snd = [];
      },
      update(dt) {
        if (!this.active) return;
        this.t += dt;
        const t = this.t, sweep = this._ease((t - this.SPARK) / 1.2) * (1 - this._ease((t - this.GONE) / 1.5));
        app.targetGlobeRotY += dt * (0.22 + 0.5 * sweep);
        this._fragTick();
        if (this.motes) {
          const P = this.motes.geometry.attributes.position, sd = this.motes.userData.seed, n = P.count;
          for (let i = 0; i < n; i++) {
            const k = ((t * (0.18 + sd[i * 3 + 2] * 0.22)) + sd[i * 3 + 2]) % 1;   // each rises, fades, starts again
            const lon = sd[i * 3] + t * 0.05, lat = sd[i * 3 + 1], r = 22.3 + k * 6;
            P.setXYZ(i, r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(lon));
          }
          P.needsUpdate = true;
          this.motes.material.opacity = this._ease((t - this.GONE + 0.3) / 1.2) * (1 - this._ease((t - this.DUR + 1.2) / 1.1)) * 0.9;
        }
        if (this.corona) {
          // light round the edge of the world: up as the last ice goes, then resting
          const up = this._ease((t - this.GONE + 0.5) / 0.6), rest = this._ease((t - this.GONE - 0.1) / 1.6);
          this.corona.scale.setScalar(44 / 0.62);
          this.corona.material.opacity = up * (1 - 0.55 * rest) * (1 - this._ease((t - this.DUR + 1.0) / 0.9));
        }
        if (!this._flashed && t >= this.GONE) {
          this._flashed = true;
          const el = document.getElementById('thawCine'); if (el) el.classList.add('flash');
          if (navigator.vibrate && (typeof Comfort === 'undefined' || Comfort.shake() > 0)) { try { navigator.vibrate([30, 50, 80]); } catch (e) {} }
        }
        if (t > this.CAP) { const el = document.getElementById('thawCine'); if (el) el.classList.add('cap'); }
        if (t >= this.DUR) this.finish();
      },
      // The camera starts under the Antarctic, close, and rides up round the globe with the front; once the ice is
      // gone it draws back to the lobby's frame (the whole globe in the middle of the screen).
      camera() {
        if (!this.active) return;
        if (!this._c) { this._c = new THREE.Vector3(); this._a = new THREE.Vector3(); this._g = new THREE.Vector3(); this._v = new THREE.Vector3(); this._p = new THREE.Vector3(); this._l = new THREE.Vector3(); }
        const c = earthSphereMesh.getWorldPosition(this._c), t = this.t;
        const a = this._a.copy(this.origin()).applyQuaternion(earthSphereMesh.quaternion).normalize();
        const v0 = this._v.set(0, 1 / 68, 1).normalize();                    // where the lobby's camera stands
        const g = this._g.copy(v0).addScaledVector(a, -v0.dot(a)).normalize();
        const end = Math.acos(Math.max(-1, Math.min(1, v0.dot(a))));         // the angle from the Antarctic to that place
        const psi = Math.min(end, 0.5 + (end - 0.5) * this._ease((this.front() - 0.15) / 2.0));
        const back = this._ease((t - this.GONE + 0.4) / 2.6);
        const dist = 47 + 9 * this._ease((t - this.SPARK) / 3.5) + 8 * back - 2.5 * this._ease(t / this.SPARK);
        const p = this._p.copy(c).addScaledVector(a, Math.cos(psi) * dist).addScaledVector(g, Math.sin(psi) * dist);
        const k = 1 - this._ease((psi - 0.5) / Math.max(0.01, end - 0.5));   // it looks at the Antarctic first, then at the whole globe
        const l = this._l.copy(c).addScaledVector(a, 13 * k);
        l.y -= 1.5 * back;
        camera.position.copy(p); camera.lookAt(l);
        if (this._lit) {
          // lit from beside the camera, brighter once the ice is off
          const day = this._ease((t - this.GONE + 0.6) / 1.2);
          dirLight.position.copy(p).addScaledVector(g, 20).addScaledVector(a, -14); dirLight.position.y += 18;
          dirLight.target.position.copy(c); dirLight.target.updateMatrixWorld();
          dirLight.intensity = this._lit.i * (0.92 + 0.16 * day);
          hemiLight.groundColor.setHex(0x3d5f86);   // from under the pole the lobby's dark ground light left the globe black
        }
      },
      // Leaves the globe ice as the healed world has it (no ice at all) and the scene to the next phase.
      _release() {
        this.active = false; this.t = this.DUR;
        const L = this._lit; this._lit = null;
        if (L) {
          dirLight.position.copy(L.p); dirLight.target.position.copy(L.tp); dirLight.target.updateMatrixWorld();
          dirLight.color.setHex(L.c); dirLight.intensity = L.i;
          hemiLight.color.setHex(L.hc); hemiLight.groundColor.setHex(L.hg); hemiLight.intensity = L.hi;
        }
        this._motes(false); this._fragments(false); this._hush();
        if (typeof SfxBank !== 'undefined' && SfxBank.cancel) SfxBank.cancel(this);
        const el = document.getElementById('thawCine'); if (el) el.classList.add('hidden');
        Chapter.cover = 0; Chapter._snap = true;
      },
      cancel() {
        if (!this.active) return;
        this.done = null;
        this._release();
      },
      finish() {
        if (!this.active) return;
        this._release();
        const done = this.done; this.done = null;
        done && done();
      }
    };

    // The final was won but the ending was cut short (the app closed during it): the globe offers
    // it once per session, as soon as the title is gone.
    const EndingResume = {
      asked: false,
      update() {
        if (this.asked || app.mode !== 'globe' || (typeof TitleIntro !== 'undefined' && TitleIntro.active)) return;
        if (!SpecialStages.state.finalBeaten || SpecialStages.state.endingSeen !== false || window.__qaSkipFlow) return;
        this.asked = true;
        const en = app.lang === 'en';
        let el = document.getElementById('endingResume');
        if (!el) { el = document.createElement('div'); el.id = 'endingResume'; document.body.appendChild(el); }
        el.innerHTML = `<div class="er-card"><b>${en ? 'Your ending is waiting' : '엔딩을 끝까지 보지 못했어요'}</b>`
          + `<p>${en ? 'The world is saved. Watch the rest of the journey?' : '세계는 구했어요. 여행의 마지막을 이어서 볼까요?'}</p>`
          + `<div class="er-actions"><button type="button" class="gold-btn rounded-2xl px-5 py-2 font-arcade text-sm" data-er-go>${en ? 'WATCH THE ENDING' : '엔딩 보기'}</button>`
          + `<button type="button" class="wood-round-btn rounded-2xl px-5 py-2 font-arcade text-sm text-amber-100" data-er-later>${en ? 'LATER' : '나중에'}</button></div></div>`;
        el.classList.remove('hidden');
        el.querySelector('[data-er-go]').addEventListener('click', Gate.onInput(() => { el.classList.add('hidden'); SoundStudio.playUiConfirmSweep && SoundStudio.playUiConfirmSweep(); playFullEnding(); }));
        el.querySelector('[data-er-later]').addEventListener('click', Gate.onInput(() => { el.classList.add('hidden'); SoundStudio.playUiTick && SoundStudio.playUiTick(); }));
      }
    };

    // Once the ending has been seen, its tour is over: the globe starts a new one, as on a first run
    // (difficulty first, then the opening). Best times, trophies and the difficulties cleared stay;
    // cities, stars, parts, story and the trip log start again (the owner's rule, 2026-12).
    // Asked every frame on the globe, so it holds whichever way the ending was left (the title after the
    // thank-you card, back out of the credits, a restart) and for a finished tour that arrives from the cloud.
    const AfterEnding = {
      tour: null, tell: false,
      due() {
        return SpecialStages.state.finalBeaten && SpecialStages.state.endingSeen === true && !Ending.active
          && app.mode === 'globe' && !app.cityLoading && this.tour !== currentTourId() && Gate.write() && !CloudSave.staleTab();
      },
      update() {
        if (this.due()) this.begin();
        if (this.tell && !(typeof TitleIntro !== 'undefined' && TitleIntro.active)) {
          this.tell = false;
          CloudSave._toast(app.lang === 'en' ? '🌍 A new journey begins. Your best times and trophies are kept.' : '🌍 새 여행이 시작됐어요. 최고 기록과 업적은 그대로예요.');
        }
      },
      begin() {
        this.tour = currentTourId();   // once for each finished tour
        Trophies.catchUp();            // what the finished tour earned is kept before its state goes
        // The next number, not the clock: two devices that finished the same tour go on in the same new one.
        resetProgressForNewGame(Number(this.tour) + 1);
        Parts.applyMount();
        syncWorldTourProgressUI(); renderCityChips(); refreshLobbyBestLabel();
        focusGlobeOnCity(firstOpenCity(), false, true);
        this.tell = true;
        CloudSave.flush();
      }
    };

    const JourneyRecap = {
      _t: [], _generation: 0,
      cancel() {
        this._generation++;
        this._t.forEach(h => TourScope.cancel(h)); this._t = [];
        const el = document.getElementById('journeyRecap');
        if (el) {
          el.classList.add('hidden');
          el.classList.remove('on', 's2', 's3');
        }
      },
      fmtTime(sec) { const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return app.lang === 'en' ? `${m} min ${s} s` : `${m}분 ${s}초`; },
      rows() {
        const en = app.lang === 'en', s = Journey.load(), rows = [];
        const stars = GLOBE_CITIES.reduce((a, c) => a + ((app.cityStars && app.cityStars[c.id]) || 0), 0);
        rows.push(['🌍', en ? 'Cities set free' : '되찾은 도시', `${countClearedWorldRegions()} / ${GLOBE_CITIES.length}`]);
        rows.push(['⭐', en ? 'Stars' : '모은 별', `${stars} / ${GLOBE_CITIES.length * 3}`]);
        const fav = Journey.favMount();
        if (MOUNTS[fav]) rows.push([MOUNTS[fav].emoji || '🏎️', en ? 'Favourite ride' : '가장 많이 탄 탈것', en ? (MOUNT_NAMES_EN[fav] || fav) : MOUNTS[fav].name]);
        const hard = Journey.hardest();
        if (hard) rows.push(['🔥', en ? 'Toughest stop' : '가장 힘들었던 곳', `${hard.flag} ${getCityDisplayName(hard)}`]);
        if (s.rams > 0) rows.push(['💥', en ? 'Rams landed' : '들이받은 횟수', String(s.rams)]);
        if (s.sec > 30) rows.push(['⏱️', en ? 'Time on the road' : '달린 시간', this.fmtTime(s.sec)]);
        if (GameMode.lastClear) rows.push(['🎮', en ? 'Difficulty' : '난이도', GameMode.label(GameMode.lastClear)]);
        return rows;
      },
      play(next) {
        this.cancel();
        const generation = this._generation;
        const en = app.lang === 'en', order = Journey.order();
        if (window.__qaSkipFlow || !order.length) { next && next(); return; }
        app.mode = 'endingRecap';
        ['highlightReplayOverlay', 'stageFinishModal', 'drivingHud', 'globeLobbyUI'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
        let el = document.getElementById('journeyRecap');
        if (!el) { el = document.createElement('div'); el.id = 'journeyRecap'; document.body.appendChild(el); }
        const first = order[0];
        el.innerHTML = `<div class="jr-in"><div class="jr-title">${en ? 'WORLD TOUR COMPLETE' : '세계 일주 완주'}</div>`
          + `<div class="jr-flags">${order.map((c, i) => `<span class="jr-flag" title="${getCityDisplayName(c)}">${c.flag}</span>${i < order.length - 1 ? '<i>›</i>' : ''}`).join('')}</div>`
          + `<div class="jr-from">${en ? `It began in ${first.flag} ${getCityDisplayName(first)}.` : `${first.flag} ${getCityDisplayName(first)}에서 시작한 여정이에요.`}</div>`
          + `<div class="jr-rows">${this.rows().map((r) => `<div class="jr-row"><span>${r[0]}</span><em>${r[1]}</em><b>${r[2]}</b></div>`).join('')}</div>`
          + `<div class="jr-end">${en ? 'You got the world moving again.' : '당신 덕분에 세상이 다시 달리기 시작했어요.'}</div>`
          + `<button type="button" class="jr-go gold-btn rounded-2xl px-5 py-2 font-arcade text-sm">${en ? 'CONTINUE ▶' : '계속 ▶'}</button></div>`;
        el.classList.remove('hidden');
        void el.offsetWidth; el.classList.add('on');
        const flags = el.querySelectorAll('.jr-flag');
        flags.forEach((f, i) => this._t.push(TourScope.later(() => f.classList.add('on'), 500 + i * 70, 'run')));
        const after = 500 + flags.length * 70;
        this._t.push(TourScope.later(() => el.classList.add('s2'), after + 300, 'run'));
        this._t.push(TourScope.later(() => el.classList.add('s3'), after + 1500, 'run'));
        const go = () => { if (generation !== this._generation) return; this.cancel(); next && next(); };
        el.querySelector('.jr-go').addEventListener('click', Gate.onInput(go));
        this._t.push(TourScope.later(go, after + 16000, 'run'));
      }
    };

    const EndingTour = {
      _generation: 0, _cancelClip: null, _cue: null, active: false, phase: 'off', t: 0, stops: [], i: 0, next: null, focus: null, clip: null, SHOT: 7,
      // Each city opens once (its name on black), then a run down its streets; the player's own
      // takedown there, if one was recorded, follows on the same card without a second title.
      // Which cities to go back to, and why. Three or four, in the order they were won.
      picks() {
        const en = app.lang === 'en', order = Journey.order(), s = Journey.load(), out = [];
        if (!order.length) return out;
        const add = (c, ko, eng) => { if (c && !c.isBonus && !c.isFinal && !out.some((o) => o.city.id === c.id)) out.push({ city: c, cap: en ? eng : ko }); };
        add(order[0], '여정이 시작된 곳', 'Where it began');
        const hard = Journey.hardest();
        if (hard && s.losses[hard.id] >= 2) add(hard, `${s.losses[hard.id]}번 넘어지고 다시 일어선 곳`, `Lost ${s.losses[hard.id]} times, won in the end`);
        const cl = s.clutch ? GLOBE_CITIES.find((c) => c.id === s.clutch.id) : null;   // the closest win, however close
        if (cl) add(cl, `${s.clutch.left.toFixed(1)}초를 남기고 이긴 곳`, `Won with ${s.clutch.left.toFixed(1)} s left`);
        if (order.length > 1) add(order[order.length - 1], '마지막 조각을 찾은 곳', 'Where the last shard was');
        // Not enough stories yet (an old save, or a smooth tour): the middle of the trip.
        if (out.length < 3 && order.length > 2) add(order[Math.floor(order.length / 2)], '여정의 한가운데', 'Halfway round the world');
        out.sort((a, b) => order.indexOf(a.city) - order.indexOf(b.city));
        return out.slice(0, 4);
      },
      _el() {
        let el = document.getElementById('endingTour');
        if (!el) {
          el = document.createElement('div'); el.id = 'endingTour';
          el.innerHTML = '<div class="et-veil"><div class="et-city"></div><div class="et-cap"></div></div><div class="et-tag"><b></b><span></span></div><button type="button" class="et-skip gold-btn rounded-2xl px-4 py-1.5 font-arcade text-xs"></button>';
          document.body.appendChild(el);
          el.querySelector('.et-skip').addEventListener('click', Gate.onInput(() => this.finish()));
        }
        el.querySelector('.et-skip').textContent = app.lang === 'en' ? 'SKIP ▶▶' : '건너뛰기 ▶▶';
        return el;
      },
      play(next) {
        this.cancel();
        this.stops = this.picks();
        if (window.__qaSkipFlow || !this.stops.length) { next && next(); return; }
        this.next = next; this.active = true; this.i = -1;
        app.mode = 'endingTour'; app.paused = false; app.speed = 0;
        ['highlightReplayOverlay', 'stageFinishModal', 'drivingHud', 'globeLobbyUI', 'bossIntroOverlay'].forEach((id) => { const e = document.getElementById(id); if (e) e.classList.add('hidden'); });
        document.body.classList.remove('phase-chase', 'phase-cruise', 'phase-bonus');
        this._el().classList.remove('hidden');
        try { SoundStudio.switchBgmMode('ending'); } catch (e) {}
        this._go();
      },
      // Fade to black with the city's name, build it, then open on the shot.
      async _go() {
        this.i++;
        if (!this.active) return;
        if (this.i >= this.stops.length) { this.finish(); return; }
        const st = this.stops[this.i], el = this._el(), my = this.i;
        const valid = this._validStop(my);
        this.phase = 'load';
        el.querySelector('.et-city').textContent = `${st.city.flag} ${getCityDisplayName(st.city)}`;
        el.querySelector('.et-cap').textContent = st.cap;
        el.querySelector('.et-tag b').textContent = `${st.city.flag} ${getCityDisplayName(st.city)}`;
        el.querySelector('.et-tag span').textContent = st.cap;
        el.classList.add('dark'); el.classList.remove('shot');
        const t0 = performance.now();
        const task = TourScope.task('run', valid);
        let ok = true;
        try {
          await task.wait(700);          // let the fade finish before the build blocks a frame
          // The player's own takedown of this city, if it was recorded: shown after the drive.
          this.clip = await task.until(WinClips.get(st.city.id), undefined, { ms: 3000, fallback: null });
          try { FinalDuel.cleanup(); CityEvents.reset(); StageFlow.abort(); } catch (e) {}
          // A clear day, whatever the weather was when the city was fought for.
          const city = Object.assign({}, st.city, { forceWeather: 'clear' });
          app.activeCity = city;
          syncLiveCityWeatherAndTime(city, true);
          const ride = Journey.load().rides[st.city.id] || Journey.favMount();
          if (MOUNTS[ride]) pickMount(ride, false);
          await task.until(buildCityOpenWorld(city, valid), undefined, { ms: 25000 });
        } catch (e) { if (TourScope.ended(e)) return; ok = false; }
        if (!task.valid()) return;
        if (!ok) { this._go(); return; }
        // The city at peace: no monster, the ride parked on its street.
        if (world.boss && world.boss.mesh) world.boss.mesh.visible = false;
        world.boss = null;
        (world.rampageVictims || []).forEach((v) => { if (v.mesh) v.mesh.visible = false; });
        // Park on the road by the city's landmark (its first attraction), facing it.
        (world.items || []).forEach((it) => { if (it.mesh) it.mesh.visible = false; });
        const spot = (world.landmarkSpots || [])[0];
        const lm = (spot && isFinite(spot.x) && isFinite(spot.z)) ? spot : ((st.city.attractions || []).find((l) => isFinite(l.x) && isFinite(l.z)) || null);
        if (lm && world.nodes && world.nodes.length) {
          // far enough back for the whole landmark to fit the frame (about 70 m)
          let best = null, bs = Infinity;
          world.nodes.forEach((n) => {
            const d = Math.hypot(n.x - lm.x, n.z - lm.z);
            if (d < 45 || d > 140 || !n.adj || !n.adj.length) return;
            if (queryEnvironmentAt(n.x, n.z).waterDepth > 0.05) return;
            const sc = Math.abs(d - 70);
            if (sc < bs) { bs = sc; best = n; }
          });
          if (best) { app.px = best.x; app.pz = best.z; app.heading = Math.atan2(lm.x - best.x, lm.z - best.z); }
        }
        app.py = 0; app.speed = 0;
        StageFlow._showCityWorld();
        this.focus = lm;
        // A joyride down the city's streets: the ride follows the road, the camera runs alongside.
        this.path = this._route(); this.s = 0; this.v = 14; this.hop = 0; this.hopT = 1.6; this.camP = null; this.t = 0;
        this._cueClip(el);
        const wait = Math.max(0, 1900 - (performance.now() - t0));   // the name stays readable even when the build is quick
        TourScope.later(() => { if (valid()) { this.phase = 'shot'; el.classList.remove('dark'); el.classList.add('shot'); } }, wait, 'run');
      },
      _validStop(my) {
        const generation = this._generation, ticket = TourScope.ticket('run');
        return () => this.active && generation === this._generation && my === this.i
          && TourScope.valid(ticket) && CloudSave._localNewGame() <= ticket.id;
      },
      // The clip is opened and decoded while the drive is on screen, so it is ready when the drive ends.
      // Opened only then, a slow phone needed longer than the start limit and the player's own takedown
      // was dropped without a word.
      _cueClip(el) {
        this._dropCue();
        if (!this.clip) return;
        try {
          const v = this._video(el), url = URL.createObjectURL(this.clip.blob);
          this._cue = { clip: this.clip, url, v };
          v.preload = 'auto'; v.src = url; v.load();
        } catch (e) { this._dropCue(); }
      },
      _dropCue() {
        const q = this._cue; this._cue = null;
        if (!q) return;
        try { q.v.removeAttribute('src'); q.v.load(); } catch (e) {}
        URL.revokeObjectURL(q.url);
      },
      _video(el) {
        let v = el.querySelector('video');
        if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); el.insertBefore(v, el.firstChild); }
        return v;
      },
      CLIP_START_MS: 6000,   // the street keeps moving while a slow phone starts the video
      // Plays a recorded takedown over the end of the drive, under the same city tag: the video
      // fades in over the moving street. Resolves true when it played (and then moves on), false
      // when the video would not start, so the drive's own ending takes over.
      _playClip(clip, el, my, valid = this._validStop(my)) {
        return new Promise((resolve) => {
          const v = this._video(el), cue = this._cue && this._cue.clip === clip ? this._cue : null;
          if (cue) this._cue = null; else this._dropCue();   // from here this playback owns the URL
          let url, started = false, over = false, cleaned = false;
          let fail, reveal, cap, advance;
          try { url = cue ? cue.url : URL.createObjectURL(clip.blob); } catch (e) { resolve(false); return; }
          const clean = () => {
            if (cleaned) return;
            cleaned = true;
            for (const timer of [fail, reveal, cap, advance]) TourScope.cancel(timer);
            if (this._cancelClip === cancel) this._cancelClip = null;
            v.onplaying = v.onended = v.onerror = null;
            try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
            v.classList.remove('on'); URL.revokeObjectURL(url);
          };
          const cancel = () => { over = true; clean(); resolve(false); };
          this._cancelClip = cancel;
          const done = () => {
            if (over) return;
            if (!started) { cancel(); return; }
            over = true;
            TourScope.cancel(cap); TourScope.cancel(fail); TourScope.cancel(reveal);
            if (!valid()) { clean(); return; }
            this.phase = 'out'; el.classList.add('dark'); el.classList.remove('shot');
            advance = TourScope.later(() => { clean(); if (valid()) this._go(); }, 800, 'run');
          };
          fail = TourScope.later(() => { if (!started) cancel(); }, this.CLIP_START_MS, 'run');
          v.onplaying = () => {
            if (started || over) return;
            if (!valid()) { cancel(); return; }
            started = true; TourScope.cancel(fail);
            this.phase = 'clip'; v.classList.add('on');
            v.playbackRate = 0.85;
            cap = TourScope.later(done, 8000, 'run');
            resolve(true);
          };
          v.onended = done;
          const failed = () => { if (over) return; if (!started) cancel(); else done(); };
          v.onerror = failed;
          try {
            if (!cue) v.src = url;
            const pr = v.play(); if (pr && pr.catch) pr.catch(failed);
          } catch (e) { failed(); }
        });
      },
      // From where the ride stands, the longest run of fairly straight dry road: about 500 m.
      _route() {
        const ns = world.nodes || [], es = world.edges || [];
        let cur = -1, bd = Infinity;
        ns.forEach((n, i) => { if (!n.adj || n.adj.length < 2) return; const d = Math.hypot(n.x - app.px, n.z - app.pz); if (d < bd) { bd = d; cur = i; } });
        if (cur < 0) return null;
        const pts = [{ x: ns[cur].x, z: ns[cur].z }], seen = new Set([cur]);
        let h = app.heading, len = 0;
        for (let step = 0; step < 60 && len < 520; step++) {
          let best = -1, bs = Infinity;
          ns[cur].adj.forEach((ei) => {
            const e = es[ei]; if (!e) return;
            const o = e.a === cur ? e.b : e.a, n = ns[o];
            if (!n || seen.has(o)) return;
            if (queryEnvironmentAt(n.x, n.z).waterDepth > 0.05) return;
            let dh = Math.atan2(n.x - ns[cur].x, n.z - ns[cur].z) - h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
            const sc = Math.abs(dh) + Math.random() * 0.25;
            if (Math.abs(dh) < (step === 0 ? Math.PI : 1.2) && sc < bs) { bs = sc; best = o; }
          });
          if (best < 0) break;
          const n = ns[best];
          h = Math.atan2(n.x - ns[cur].x, n.z - ns[cur].z);
          len += Math.hypot(n.x - ns[cur].x, n.z - ns[cur].z);
          pts.push({ x: n.x, z: n.z }); seen.add(best); cur = best;
        }
        if (pts.length < 2 || len < 60) return null;
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
        app.px = pts[0].x; app.pz = pts[0].z; app.heading = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
        return { pts, cum, len: cum[cum.length - 1] };
      },
      _at(s) {
        const P = this.path, n = P.pts.length;
        s = Math.max(0, Math.min(P.len - 0.01, s));
        let i = 1; while (i < n - 1 && P.cum[i] < s) i++;
        const a = P.pts[i - 1], b = P.pts[i], k = (s - P.cum[i - 1]) / Math.max(0.01, P.cum[i] - P.cum[i - 1]);
        return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
      },
      // The ride on the move: wheels turning, a happy hop now and then, a puff of exhaust.
      _ride(dt) {
        const P = this.path;
        this.v = Math.min(this.VMAX, this.v + dt * 9);
        this.s = Math.min(P.len - 1, this.s + this.v * dt);
        const q = this._at(this.s), ahead = this._at(this.s + 7);
        let want = Math.atan2(ahead.x - q.x, ahead.z - q.z), dh = want - app.heading;
        while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
        app.heading += dh * followK(4, dt);
        app.px = q.x; app.pz = q.z; app.speed = this.v;
        this.hopT -= dt;
        if (this.hopT <= 0) { this.hop = 0.001; this.hopT = 1.9 + Math.random() * 1.2; FXPool.spawnDriftPuff(app.px, 0.4, app.pz, 0xffffff); }
        if (this.hop > 0) { this.hop += dt / 0.55; if (this.hop >= 1) { this.hop = 0; FXPool.spawnGroundKick(app.px, 0.15, app.pz, 3.5); } }
        app.py = this.hop > 0 ? Math.sin(this.hop * Math.PI) * 1.1 : 0;
        playerRoot.position.set(app.px, app.py, app.pz);
        playerRoot.rotation.set(this.hop > 0 ? -0.18 * Math.sin(this.hop * Math.PI * 2) : 0, app.heading, -dh * 0.3);
        const m = typeof mountMeshes !== 'undefined' && mountMeshes[app.mountId], ud = m && m.userData;
        if (ud) {
          (ud.wheelSpins || []).forEach((w) => { w.rotation.x += this.v * dt * 3; });
          (ud.wheels || []).forEach((w) => { w.rotation.x += this.v * dt * 2.6; });
          if (ud.pedalA != null) ud.pedalA += (5.2 + this.v * 0.58) * dt;
          if (ud.legs) playerRoot.position.y += MountGait.animate(app.mountId, dt, this.v).bob;   // an animal's stride
        }
        if (Math.random() < 0.5) FXPool.spawnDriftPuff(app.px - Math.sin(app.heading) * 1.8, 0.35 + app.py, app.pz - Math.cos(app.heading) * 1.8, 0xe2e8f0);
      },
      VMAX: 34,   // about 120 km/h at the top of the run: quick enough to feel the wind
      // Where the camera goes for each city, in turn, so the run never looks the same twice.
      //   0: low by the front wheel, swinging round behind as the ride pulls away
      //   1: alongside at wheel height, tracking the ride down the street
      //   2: up the road ahead, looking back as the ride comes on, then craning up
      _camAt(e) {
        const style = this.i % 3;
        if (style === 1) {
          const side = app.heading + Math.PI / 2, ahead = 2.5 - e * 4;
          return { x: app.px + Math.sin(side) * (6 + e * 2) + Math.sin(app.heading) * ahead, y: 1.3 + e * 0.8, z: app.pz + Math.cos(side) * (6 + e * 2) + Math.cos(app.heading) * ahead,
            lx: app.px + Math.sin(app.heading) * 2, ly: 1.2, lz: app.pz + Math.cos(app.heading) * 2 };
        }
        if (style === 2) {
          const q = this._at(this.s + 18 - e * 8);
          return { x: q.x, y: 1.8 + e * 5.5, z: q.z, lx: app.px, ly: 1.2 + app.py * 0.5, lz: app.pz };
        }
        const ang = app.heading + Math.PI * (0.3 + 0.7 * e), r = 7.5 + e * 3.5;
        return { x: app.px + Math.sin(ang) * r, y: 1.6 + e * 2.2, z: app.pz + Math.cos(ang) * r,
          lx: app.px + Math.sin(app.heading) * 3, ly: 1.3 + app.py * 0.5, lz: app.pz + Math.cos(app.heading) * 3 };
      },
      // The drive is over: the recorded takedown if there is one, else straight to the next city.
      async _endShot() {
        const valid = this._validStop(this.i), clip = this.clip, el = this._el();
        this.clip = null;
        const out = () => {
          if (!valid()) return;
          this.phase = 'out';
          el.classList.add('dark'); el.classList.remove('shot');
          TourScope.later(() => { if (valid()) this._go(); }, 800, 'run');
        };
        if (!clip) { out(); return; }
        this.phase = 'clipWait';   // the drive goes on until the video starts
        const task = TourScope.task('run', valid);
        try { if (!(await task.until(this._playClip(clip, el, this.i, valid)))) out(); } catch (e) { if (!TourScope.ended(e)) throw e; }
      },
      // Called every frame in the endingTour mode. Returns false while there is nothing to draw.
      update(dt) {
        if (!this.active) return false;
        if (this.phase !== 'shot' && this.phase !== 'clipWait') return this.phase === 'out';
        this.t += dt;
        const p = Math.min(1, this.t / this.SHOT), e = p * p * (3 - 2 * p);
        camera.fov = 54; camera.updateProjectionMatrix();
        if (this.path) {
          this._ride(dt);
          const c = this._camAt(e);
          if (!this.camP) this.camP = new THREE.Vector3(c.x, c.y, c.z);
          this.camP.lerp(new THREE.Vector3(c.x, c.y, c.z), followK(6, dt));
          camera.position.copy(this.camP);
          camera.lookAt(c.lx, c.ly, c.lz);
        } else {
          // no road to run on: a slow swing round the parked ride
          const ang = app.heading + Math.PI - 0.55 + e * 1.1, r = 8 + e * 5;
          camera.position.set(app.px + Math.sin(ang) * r, 2.4 + e * 3, app.pz + Math.cos(ang) * r);
          camera.lookAt(app.px, 1.5, app.pz);
        }
        if (this.phase === 'shot' && this.t >= this.SHOT) this._endShot();
        return true;
      },
      _invalidate() {
        this._generation++; this.clip = null; this._dropCue();
        if (this._cancelClip) this._cancelClip();
        if (this.active && this.phase === 'load') {
          const banner = document.getElementById('osmLoadingBanner'); if (banner) banner.classList.add('hidden');
        }
        this.active = false; this.phase = 'off'; this.i = 1e9;
      },
      cancel() {
        this._invalidate(); this.next = null;
        const el = document.getElementById('endingTour');
        if (el) { el.classList.add('hidden'); el.classList.remove('dark', 'shot'); }
      },
      finish() {
        if (!this.active) return;
        this._invalidate();
        const generation = this._generation;
        const el = this._el(); el.classList.add('dark');
        const n = this.next; this.next = null;
        TourScope.later(() => { if (generation === this._generation) { el.classList.add('hidden'); el.classList.remove('dark', 'shot'); } }, 900, 'run');
        TourScope.later(() => { if (generation === this._generation && n) n(); }, 500, 'run');
      }
    };

    const WinClips = {
      DB: 'globerun_clips_v1', rec: null, _capture: null, _db: null,
      supported() { return typeof MediaRecorder !== 'undefined' && typeof indexedDB !== 'undefined' && !!(renderer && renderer.domElement && renderer.domElement.captureStream); },
      _open() {
        if (this._db) return this._db;
        this._db = new Promise((res, rej) => {
          try {
            const rq = indexedDB.open(this.DB, 1);
            rq.onupgradeneeded = () => rq.result.createObjectStore('clips');
            rq.onsuccess = () => res(rq.result);
            rq.onerror = () => rej(rq.error);
          } catch (e) { rej(e); }
        });
        this._db.catch(() => { this._db = null; });
        return this._db;
      },
      async _tx(mode, fn) {
        // Clips are tour progress too: a tab that lost the save to a newer tab keeps its hands off.
        if (mode !== 'readonly' && !TabLock.canWrite()) throw new Error('inactive_tab');
        const db = await this._open();
        if (mode !== 'readonly' && !TabLock.canWrite()) throw new Error('inactive_tab');
        return new Promise((res, rej) => {
          const tx = db.transaction('clips', mode), st = tx.objectStore('clips');
          const rq = fn(st);
          tx.oncomplete = () => res(rq && rq.result);
          tx.onerror = tx.onabort = () => rej(tx.error);
        });
      },
      _sameTour(tour) {
        return currentTourId() === tour && CloudSave._localNewGame() <= tour;
      },
      _canWrite(tour) { return TabLock.canWrite() && this._sameTour(tour); },
      // Older builds stored clips without a tour ID. Keep them readable until
      // the next reset; all new clips are tagged to prevent late old writes.
      _belongs(c, tour) { return c && (c.tour == null || c.tour === tour); },
      async get(id) {
        const tour = currentTourId();
        try {
          const c = await this._tx('readonly', st => st.get(id));
          return this._sameTour(tour) && this._belongs(c, tour) && c.blob && c.blob.size > 20000 ? c : null;
        } catch (e) { return null; }
      },
      async keys() { try { return (await this._tx('readonly', (st) => st.getAllKeys())) || []; } catch (e) { return []; } },
      async clear() {
        this.stop();
        const tour = currentTourId();
        // Opening the database can take time. Do not clear a clip already
        // recorded in the new tour by another tab while this cleanup waits.
        try {
          await this._tx('readwrite', st => {
            if (!this._canWrite(tour)) return;
            const rq = st.openCursor();
            rq.onsuccess = () => {
              const cur = rq.result;
              if (!cur || !this._canWrite(tour)) return;
              if (!cur.value || cur.value.tour == null || cur.value.tour < tour) cur.delete();
              cur.continue();
            };
            return rq;
          });
        } catch (e) {}
      },
      // Recorder stop/data/error events may arrive after another recording has
      // started. Each recorder owns its own chunks, metadata, timer and stream.
      _release(capture) {
        if (capture.closed) return false;
        capture.closed = true;
        TourScope.cancel(capture.timer);
        if (this._capture === capture) { this._capture = null; this.rec = null; }
        try { capture.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
        return true;
      },
      start() {
        const c = app.activeCity, tour = currentTourId();
        if (this.rec || !c || c.isBonus || c.isFinal || c.isTutorial || window.__noClips || !this._canWrite(tour)) return;
        let capture;
        try {
          if (!this.supported()) return;
          const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
          const type = types.find(t => MediaRecorder.isTypeSupported(t));
          if (!type) return;
          const stream = renderer.domElement.captureStream(30);
          capture = { stream, chunks: [], meta: { id: c.id, left: Math.max(0, app.timeLeft || 0), mount: app.mountId, type, tour } };
          const rec = capture.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2200000 });
          rec.ondataavailable = e => { if (!capture.closed && e.data && e.data.size) capture.chunks.push(e.data); };
          rec.onstop = () => { if (this._release(capture)) this._save(capture.meta, capture.chunks); };
          rec.onerror = () => { this._release(capture); capture.chunks = []; };
          this._capture = capture; this.rec = rec;
          rec.start();
          capture.timer = TourScope.later(() => { if (this._capture === capture) this.stop(); }, 6000, 'page');   // a recorder is always stopped
        } catch (e) { if (capture) this._release(capture); }
      },
      stop() {
        const capture = this._capture;
        if (!capture) return;
        TourScope.cancel(capture.timer);
        const r = capture.rec; this._capture = null; this.rec = null;
        if (r && r.state !== 'inactive') {
          try { r.stop(); } catch (e) { this._release(capture); }
        }
      },
      // Read and compare the existing closest win inside the same read-write
      // transaction as put. Two tabs must not overwrite a closer clip.
      async _save(m, chunks) {
        if (!m || !chunks.length || !this._canWrite(m.tour)) return;
        try {
          const blob = new Blob(chunks, { type: m.type.split(';')[0] });
          if (blob.size < 20000 || blob.size > 8000000) return;
          let stored = false, kept = false;
          await this._tx('readwrite', st => {
            if (!this._canWrite(m.tour)) return;
            const rq = st.get(m.id);
            rq.onsuccess = () => {
              if (!this._canWrite(m.tour)) return;
              const old = rq.result;
              if (this._belongs(old, m.tour) && old.blob && old.blob.size > 20000 && old.left <= m.left) { kept = true; return; }
              st.put({ blob, left: m.left, mount: m.mount, tour: m.tour, at: Date.now() }, m.id);
              stored = true;
            };
            return rq;
          });
          if (!this._canWrite(m.tour)) return;
          if (stored) {
            const keep = EndingTour.picks().map(p => p.city.id);
            await this._tx('readwrite', st => {
              if (!this._canWrite(m.tour)) return;
              const rq = st.openCursor();
              rq.onsuccess = () => {
                const cur = rq.result;
                if (!cur || !this._canWrite(m.tour)) return;
                if (this._belongs(cur.value, m.tour) && !keep.includes(cur.key)) cur.delete();
                cur.continue();
              };
              return rq;
            });
          }
          if ((stored || kept) && this._canWrite(m.tour)) this.saved = (this.saved || 0) + 1;
        } catch (e) {}
      }
    };
