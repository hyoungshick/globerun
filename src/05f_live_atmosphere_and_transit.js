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
          const clk = computeLocalClockFromOffset(app.liveUtcOffsetSec || 0);
          const dayPhase = Math.sin(((clk.decimalHour - 6) / 12) * Math.PI);
          n = dayPhase > 0.06 ? 0 : (dayPhase > -0.18 ? 0.5 : 1);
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
          app.diveProgress = 0; app.diveStarted = false;
        }
      }
    };
