    // =====================================================================================
    // CAMPAIGN: what ties the fifteen cities into one trip.
    //  - Journey: a log of this tour (order of conquests, wins per ride, losses per city, rams,
    //    time on the road). The ending reads it back to the player.
    //  - Chapter: the globe on the title is the world as it was. Once the opening story has run
    //    (the monsters have come) a thin sheet of ice spreads over it from the cities they hold, and
    //    each city set free thaws a circle round it; the last of the ice melts when the final is won.
    //  - EndingTour: before that card the ending goes back to three or four cities of this tour
    //    (where it began, the hardest, the closest win, the last) for a slow look at each, at peace.
    //  - WinClips: the slow-motion takedown of a city win is recorded from the canvas (3 to 6 s,
    //    after the win is settled, so the chase itself is untouched) and kept for the cities the
    //    ending will go back to. The tour plays the clip where there is one and stages the shot
    //    where there is none (no recorder on the device, an older save, a failed recording).
    //  - JourneyRecap: the card between the ending scene and the credits.
    // =====================================================================================
    const Journey = {
      KEY: 'globerun_journey_v1', s: null, _last: 0, _dirty: 0,
      _blank() { return { order: [], mounts: {}, ride: {}, losses: {}, rides: {}, clutch: null, rams: 0, sec: 0 }; },
      load() {
        if (this.s) return this.s;
        try { this.s = Object.assign(this._blank(), JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}); } catch (e) { this.s = this._blank(); }
        return this.s;
      },
      save(quiet) { try { localStorage.setItem(this.KEY, JSON.stringify(this.s)); } catch (e) {} this._dirty = 0; if (!quiet && typeof CloudSave !== 'undefined') CloudSave.markDirty(); },
      // Cloud merge (BUG-07): the order this device knows comes first, the other device's extra
      // cities follow; counts take the larger value, the closest win the smaller margin.
      merge(o) {
        if (!o || typeof o !== 'object') return;
        const s = this.load();
        (o.order || []).forEach((id) => { if (!s.order.includes(id)) s.order.push(id); });
        ['mounts', 'ride', 'losses'].forEach((k) => { s[k] = s[k] || {}; Object.keys(o[k] || {}).forEach((id) => { s[k][id] = Math.max(s[k][id] || 0, o[k][id] || 0); }); });
        s.rides = s.rides || {}; Object.keys(o.rides || {}).forEach((id) => { if (!s.rides[id]) s.rides[id] = o.rides[id]; });
        if (o.clutch && (!s.clutch || o.clutch.left < s.clutch.left)) s.clutch = o.clutch;
        s.rams = Math.max(s.rams || 0, o.rams || 0); s.sec = Math.max(s.sec || 0, o.sec || 0);
        try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) {}
      },
      reset() { this.s = this._blank(); this.save(); },
      won(city, already) {
        const s = this.load();
        if (!city || city.isTutorial) return;
        s.mounts[app.mountId] = (s.mounts[app.mountId] || 0) + 1;
        if (!already && !city.isBonus && !city.isFinal && !s.order.includes(city.id)) s.order.push(city.id);
        if (!city.isBonus && !city.isFinal) {
          s.rides[city.id] = app.mountId;                    // the ride this city was last won on
          const left = Math.max(0, app.timeLeft || 0);       // the closest win of the tour
          if (!s.clutch || left < s.clutch.left) s.clutch = { id: city.id, left: Math.round(left * 10) / 10 };
        }
        this.save();
      },
      lost(id) { const s = this.load(); if (!id) return; s.losses[id] = (s.losses[id] || 0) + 1; this.save(); },
      ram() { this.load().rams++; this._dirty++; },
      // Time on the road, counted while a stage is being driven.
      tick() {
        const now = performance.now(), dt = this._last ? Math.min(1, (now - this._last) / 1000) : 0;
        this._last = now;
        if (app.mode !== 'driving' || app.paused) return;
        const s = this.load(); s.sec += dt;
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
          uniforms: { uCover: { value: 0 }, uTime: { value: 0 }, uMelt: { value: this.MELT }, uC: { value: cs } },
          vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: [
            'uniform float uCover; uniform float uTime; uniform float uMelt; uniform vec4 uC[20]; varying vec3 vP;',
            // A thin sheet of ice that spreads over the world from the cities the monsters hold, and
            // thaws back round each city as it is set free (a wet rim where it is melting).
            'vec3 h3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }',
            'float vn(vec3 x){ vec3 p = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); float n = 0.0;',
            '  for(int k=0;k<=1;k++) for(int j=0;j<=1;j++) for(int i=0;i<=1;i++){ vec3 g = vec3(float(i),float(j),float(k)); vec3 w = mix(1.0-f, f, g); n += h3(p+g).x * w.x*w.y*w.z; }',
            '  return n; }',
            'float fbm(vec3 x){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a * vn(x); x = x * 2.03 + 7.1; a *= 0.5; } return s; }',
            'void main(){',
            '  if (uCover <= 0.001) discard;',
            '  float n = fbm(vP * 3.0 + 5.0);',
            '  float seed = 9.0, hole = 0.0, wet = 0.0, rim = 0.0;',
            '  for (int i = 0; i < 20; i++) {',
            '    vec4 c = uC[i]; if (c.w < -1.5) continue;',
            '    float ang = acos(clamp(dot(vP, c.xyz), -1.0, 1.0));',
            '    if (c.w < 0.0) { seed = min(seed, ang); continue; }',
            '    float d = ang + (n - 0.5) * 0.12;',
            '    hole = max(hole, 1.0 - smoothstep(c.w * 0.82, c.w, d));',
            '    float r = exp(-pow((d - c.w) / 0.025, 2.0)) * step(0.01, c.w);',
            '    wet = max(wet, r * (1.0 - smoothstep(uMelt * 0.8, uMelt, c.w)));',   // only while it is thawing
            '    rim = max(rim, r);',
            '  }',
            '  if (seed > 8.0) seed = 0.0;',
            '  float front = pow(uCover, 1.6) * 3.4;',
            '  float df = seed + (n - 0.5) * 0.5;',
            '  float cov = 1.0 - smoothstep(front - 0.1, front, df);',
            '  float edge = exp(-pow((df - front + 0.05) / 0.05, 2.0)) * step(uCover, 0.98);',
            '  float ice = cov * (1.0 - hole);',
            '  if (ice + edge + wet <= 0.003) discard;',
            '  float grain = fbm(vP * 16.0 + 3.0);',
            '  vec3 g = floor(vP * 160.0); float spark = step(0.992, h3(g).x) * (0.5 + 0.5 * sin(uTime * 2.5 + h3(g).y * 40.0));',
            '  float a = ice * (0.26 + 0.26 * grain + spark * 0.8) + edge * 0.6 * cov + wet * 0.4 * cov + rim * 0.18 * cov;',
            '  vec3 col = mix(vec3(0.74, 0.90, 1.0), vec3(1.0), clamp(0.3 + grain * 0.6 + spark + edge, 0.0, 1.0));',
            '  col = mix(col, vec3(0.45, 0.74, 0.96), clamp(wet * cov * 0.8, 0.0, 1.0));',   // melting: wet and blue
            '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.8));',
            '}'].join('\n')
        });
        this.shell = new THREE.Mesh(new THREE.SphereGeometry(22.14, 64, 44), mat);
        this.shell.renderOrder = 2; this.shell.visible = false;
        earthSphereMesh.add(this.shell);
        this.melt = new Array(N).fill(0);
      },
      // Called every frame on the globe.
      update(nowSec) {
        this._build();
        if (!this.shell) return;
        const dt = Math.min(0.1, this._last ? nowSec - this._last : 0); this._last = nowSec;
        const title = typeof TitleIntro !== 'undefined' && TitleIntro.active;
        const healed = !!(SpecialStages.state && SpecialStages.state.finalBeaten);
        const begun = (typeof Story !== 'undefined' && Story.seen('opening')) || countClearedWorldRegions() > 0;
        // The title shows the world as it was; once the monsters have come it is iced over.
        const want = (!title && begun && !healed) ? 1 : 0;
        const cs = this._cities(), U = this.shell.material.uniforms;
        if (title) this._sawTitle = true;
        if (title || this._snap) { this.cover = (title || this._sawTitle) ? 0 : want; }
        else {
          // freezing over takes a few seconds; the final thaw takes longer
          this.cover = want > this.cover ? Math.min(want, this.cover + dt / 4.5) : Math.max(want, this.cover - dt / 4.5);
        }
        cs.forEach((c, i) => {
          const free = !!app.clearedRegions[c.id] || (c.isFinal && healed);
          const tg = free ? this.MELT : 0;
          if (this._snap) this.melt[i] = tg;
          // a city set free while you were away thaws once the ice is back on screen
          else if (this.cover > 0.7 || tg < this.melt[i]) this.melt[i] += Math.sign(tg - this.melt[i]) * Math.min(Math.abs(tg - this.melt[i]), dt * this.MELT / 2.6);
          U.uC.value[i].w = free || this.melt[i] > 0.001 ? this.melt[i] : -1;
        });
        if (!title) this._snap = false;
        U.uCover.value = this.cover; U.uTime.value = nowSec;
        this.shell.visible = this.cover > 0.001;
      }
    };

    const JourneyRecap = {
      _t: [],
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
        el.classList.remove('hidden', 'on');
        void el.offsetWidth; el.classList.add('on');
        this._t.forEach(clearTimeout); this._t = [];
        const flags = el.querySelectorAll('.jr-flag');
        flags.forEach((f, i) => this._t.push(setTimeout(() => f.classList.add('on'), 500 + i * 70)));
        const after = 500 + flags.length * 70;
        this._t.push(setTimeout(() => el.classList.add('s2'), after + 300));
        this._t.push(setTimeout(() => el.classList.add('s3'), after + 1500));
        let gone = false;
        const go = () => { if (gone) return; gone = true; this._t.forEach(clearTimeout); el.classList.add('hidden'); next && next(); };
        el.querySelector('.jr-go').addEventListener('click', go);
        this._t.push(setTimeout(go, after + 16000));
      }
    };

    const EndingTour = {
      active: false, phase: 'off', t: 0, stops: [], i: 0, next: null, focus: null, SHOT: 6.5,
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
          el.querySelector('.et-skip').addEventListener('click', () => this.finish());
        }
        el.querySelector('.et-skip').textContent = app.lang === 'en' ? 'SKIP ▶▶' : '건너뛰기 ▶▶';
        return el;
      },
      play(next) {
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
        this.phase = 'load';
        el.querySelector('.et-city').textContent = `${st.city.flag} ${getCityDisplayName(st.city)}`;
        el.querySelector('.et-cap').textContent = st.cap;
        el.querySelector('.et-tag b').textContent = `${st.city.flag} ${getCityDisplayName(st.city)}`;
        el.querySelector('.et-tag span').textContent = st.cap;
        el.classList.add('dark'); el.classList.remove('shot');
        const t0 = performance.now();
        let ok = true;
        try {
          await new Promise((r) => setTimeout(r, 700));          // let the fade finish before the build blocks a frame
          if (!this.active || my !== this.i) return;
          // The player's own takedown of this city, if it was recorded.
          const clip = await WinClips.get(st.city.id);
          if (!this.active || my !== this.i) return;
          if (clip && await this._playClip(clip, el, my, t0)) return;
          if (!this.active || my !== this.i) return;
          try { FinalDuel.cleanup(); CityEvents.reset(); StageFlow.abort(); BonusRunner.abort(); } catch (e) {}
          // A clear day, whatever the weather was when the city was fought for.
          const city = Object.assign({}, st.city, { forceWeather: 'clear' });
          app.activeCity = city;
          syncLiveCityWeatherAndTime(city, true);
          const ride = Journey.load().rides[st.city.id] || Journey.favMount();
          if (MOUNTS[ride]) pickMount(ride, false);
          await Promise.race([buildCityOpenWorld(city), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 25000))]);
        } catch (e) { ok = false; }
        if (!this.active || my !== this.i) return;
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
        // The camera starts behind the ride, on the far side from the landmark, and swings round.
        this.ang0 = (lm ? Math.atan2(app.px - lm.x, app.pz - lm.z) : app.heading + Math.PI) - 0.55; this.t = 0;
        const wait = Math.max(0, 1900 - (performance.now() - t0));   // the name stays readable even when the build is quick
        setTimeout(() => { if (this.active && my === this.i) { this.phase = 'shot'; el.classList.remove('dark'); el.classList.add('shot'); } }, wait);
      },
      // Plays a recorded takedown over the tour. Resolves true when it played (and moved on),
      // false when the video would not start, so the staged shot can take over.
      _playClip(clip, el, my, t0) {
        return new Promise((resolve) => {
          let v = el.querySelector('video');
          if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); el.insertBefore(v, el.firstChild); }
          let url = null, started = false, over = false;
          try { url = URL.createObjectURL(clip.blob); } catch (e) { resolve(false); return; }
          const clean = () => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} v.classList.remove('on'); if (url) URL.revokeObjectURL(url); };
          const done = () => {
            if (over) return; over = true;
            clearTimeout(cap);
            if (!this.active || my !== this.i) { clean(); return; }
            this.phase = 'out'; el.classList.add('dark'); el.classList.remove('shot');
            setTimeout(() => { clean(); if (this.active && my === this.i) this._go(); }, 800);
          };
          const fail = setTimeout(() => { if (!started) { over = true; clean(); resolve(false); } }, 3000);
          let cap = 0;
          v.onplaying = () => {
            if (started || over) return; started = true; clearTimeout(fail);
            const wait = Math.max(0, 1900 - (performance.now() - t0));
            v.pause();
            setTimeout(() => {
              if (!this.active || my !== this.i) { clean(); return; }
              this.phase = 'clip'; v.classList.add('on'); el.classList.remove('dark'); el.classList.add('shot');
              v.playbackRate = 0.85; v.play().catch(() => {});
              cap = setTimeout(done, 9000);
            }, wait);
            resolve(true);
          };
          v.onended = done;
          v.onerror = () => { if (!started) { clearTimeout(fail); over = true; clean(); resolve(false); } else done(); };
          v.src = url;
          const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
        });
      },
      // Called every frame in the endingTour mode. Returns false while there is nothing to draw.
      update(dt) {
        if (!this.active || this.phase !== 'shot') return this.phase === 'out';
        this.t += dt;
        const p = Math.min(1, this.t / this.SHOT), e = p * p * (3 - 2 * p);
        const ang = this.ang0 + e * 1.1, r = 8 + e * 8, h = 2.4 + e * 6.5;
        const f = this.focus, k = f ? 0.22 + 0.2 * e : 0;
        const lx = app.px + (f ? (f.x - app.px) * k : 0), lz = app.pz + (f ? (f.z - app.pz) * k : 0);
        camera.fov = 52; camera.updateProjectionMatrix();
        camera.position.set(app.px + Math.sin(ang) * r, h, app.pz + Math.cos(ang) * r);
        camera.lookAt(lx, 2.2 + e * 5.5, lz);
        if (this.t >= this.SHOT) {
          this.phase = 'out';
          this._el().classList.add('dark'); this._el().classList.remove('shot');
          const my = this.i;
          setTimeout(() => { if (this.active && my === this.i) this._go(); }, 800);
        }
        return true;
      },
      finish() {
        if (!this.active) return;
        this.active = false; this.phase = 'off'; this.i = 1e9;
        const el = this._el(); el.classList.add('dark');
        const n = this.next; this.next = null;
        setTimeout(() => { el.classList.add('hidden'); el.classList.remove('dark', 'shot'); }, 900);
        setTimeout(() => { n && n(); }, 500);
      }
    };

    const WinClips = {
      DB: 'globerun_clips_v1', rec: null, chunks: [], meta: null, _stopT: 0, _db: null,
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
        const db = await this._open();
        return new Promise((res, rej) => {
          const tx = db.transaction('clips', mode), st = tx.objectStore('clips');
          const rq = fn(st);
          tx.oncomplete = () => res(rq && rq.result);
          tx.onerror = tx.onabort = () => rej(tx.error);
        });
      },
      async get(id) { try { const c = await this._tx('readonly', (st) => st.get(id)); return (c && c.blob && c.blob.size > 20000) ? c : null; } catch (e) { return null; } },
      async keys() { try { return (await this._tx('readonly', (st) => st.getAllKeys())) || []; } catch (e) { return []; } },
      async clear() { try { await this._tx('readwrite', (st) => st.clear()); } catch (e) {} },
      // The takedown camera has just started on a city win.
      start() {
        const c = app.activeCity;
        if (this.rec || !c || c.isBonus || c.isFinal || c.isTutorial || window.__noClips) return;
        try {
          if (!this.supported()) return;
          const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
          const type = types.find((t) => MediaRecorder.isTypeSupported(t));
          if (!type) return;
          const stream = renderer.domElement.captureStream(30);
          const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2200000 });
          this.chunks = []; this.meta = { id: c.id, left: Math.max(0, app.timeLeft || 0), mount: app.mountId, type };
          rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
          rec.onstop = () => { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} this._save(); };
          rec.onerror = () => { this.rec = null; this.chunks = []; };
          rec.start();
          this.rec = rec;
          clearTimeout(this._stopT);
          this._stopT = setTimeout(() => this.stop(), 6000);     // never longer than this
        } catch (e) { this.rec = null; }
      },
      stop() {
        clearTimeout(this._stopT);
        const r = this.rec; this.rec = null;
        if (r && r.state !== 'inactive') { try { r.stop(); } catch (e) {} }
      },
      // Keep the clip, then only the clips of the cities the ending would visit as things stand.
      async _save() {
        const m = this.meta, chunks = this.chunks; this.meta = null; this.chunks = [];
        if (!m || !chunks.length) return;
        try {
          const blob = new Blob(chunks, { type: m.type.split(';')[0] });
          if (blob.size < 20000 || blob.size > 8000000) return;
          const old = await this.get(m.id);
          if (old && old.left <= m.left) { this.saved = (this.saved || 0) + 1; return; }   // the closer win of this city stays
          await this._tx('readwrite', (st) => st.put({ blob, left: m.left, mount: m.mount, at: Date.now() }, m.id));
          const keep = EndingTour.picks().map((p) => p.city.id);
          const all = await this.keys();
          for (const k of all) if (!keep.includes(k)) await this._tx('readwrite', (st) => st.delete(k));
          this.saved = (this.saved || 0) + 1;
        } catch (e) {}
      }
    };
