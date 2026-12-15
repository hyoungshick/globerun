    // =====================================================================================
    // CAMPAIGN: what ties the fifteen cities into one trip.
    //  - Journey: a log of this tour (order of conquests, wins per ride, losses per city, rams,
    //    time on the road). The ending reads it back to the player.
    //  - Chapter: the globe changes as shards come in. Patches of cracked ice spread over it after
    //    4, 8, 11 and 14 cities (a little thicker towards the south) and from 11 the globe and its
    //    light turn colder; all of it clears when the final battle is won.
    //  - JourneyRecap: the card between the ending scene and the credits.
    // =====================================================================================
    const Journey = {
      KEY: 'globerun_journey_v1', s: null, _last: 0, _dirty: 0,
      _blank() { return { order: [], mounts: {}, losses: {}, rams: 0, sec: 0 }; },
      load() {
        if (this.s) return this.s;
        try { this.s = Object.assign(this._blank(), JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}); } catch (e) { this.s = this._blank(); }
        return this.s;
      },
      save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.s)); } catch (e) {} this._dirty = 0; },
      reset() { this.s = this._blank(); this.save(); },
      won(city, already) {
        const s = this.load();
        if (!city || city.isTutorial) return;
        s.mounts[app.mountId] = (s.mounts[app.mountId] || 0) + 1;
        if (!already && !city.isBonus && !city.isFinal && !s.order.includes(city.id)) s.order.push(city.id);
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
        if (++this._dirty > 600) this.save();
      },
      // Conquest order; saves from before the log fall back to the globe's own order.
      order() {
        const s = this.load(), seen = {}, out = [];
        s.order.forEach((id) => { const c = GLOBE_CITIES.find((x) => x.id === id); if (c && app.clearedRegions[id] && !seen[id]) { seen[id] = 1; out.push(c); } });
        GLOBE_CITIES.forEach((c) => { if (app.clearedRegions[c.id] && !seen[c.id]) out.push(c); });
        return out;
      },
      favMount() {
        const m = this.load().mounts; let best = null;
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
      shell: null, veil: null, _n: -1, _f: 0,
      // Share of the globe under cracked ice, by shards held (-2 = none).
      reach(n) { return n >= 14 ? 0.8 : n >= 11 ? 0.6 : n >= 8 ? 0.42 : n >= 4 ? 0.26 : -2; },
      _build() {
        if (this.shell || typeof earthSphereMesh === 'undefined' || !earthSphereMesh) return;
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false,
          uniforms: { uReach: { value: -2 }, uTime: { value: 0 } },
          vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: [
            'uniform float uReach; uniform float uTime; varying vec3 vP;',
            'vec3 h3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }',
            // distance to the nearest cell border of a 3D Voronoi: thin lines that branch like cracks
            'float crack(vec3 x){ vec3 p = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;',
            '  for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec3 g = vec3(float(i),float(j),float(k)); vec3 r = g + h3(p+g) - f; float d = dot(r,r); if(d<d1){ d2=d1; d1=d; } else if(d<d2){ d2=d; } }',
            '  return sqrt(d2) - sqrt(d1); }',
            'float vn(vec3 x){ vec3 p = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); float n = 0.0;',
            '  for(int k=0;k<=1;k++) for(int j=0;j<=1;j++) for(int i=0;i<=1;i++){ vec3 g = vec3(float(i),float(j),float(k)); vec3 w = mix(1.0-f, f, g); n += h3(p+g).x * w.x*w.y*w.z; }',
            '  return n; }',
            'void main(){',
            '  if (uReach < 0.0) discard;',
            // patches: low-frequency noise, leaning south
            '  float field = 0.72 * (0.65 * vn(vP * 2.3 + 11.0) + 0.35 * vn(vP * 5.1)) + 0.28 * (0.5 - 0.5 * vP.y);',
            '  float m = smoothstep(1.0 - uReach - 0.16, 1.0 - uReach + 0.02, field + 0.18);',
            '  if (m <= 0.001) discard;',
            '  float c = crack(vP * 8.0), c2 = crack(vP * 19.0 + 3.0);',
            '  float line = (1.0 - smoothstep(0.0, 0.05, c)) + 0.45 * (1.0 - smoothstep(0.0, 0.05, c2));',
            '  float frost = 0.22 * m;',
            '  float pulse = 0.85 + 0.15 * sin(uTime * 1.6 + vP.x * 9.0);',
            '  float a = clamp(line * m * pulse * 0.95 + frost, 0.0, 0.95);',
            '  gl_FragColor = vec4(mix(vec3(0.62,0.88,1.0), vec3(1.0), line * 0.6), a);',
            '}'].join('\n')
        });
        this.shell = new THREE.Mesh(new THREE.SphereGeometry(22.14, 56, 40), mat);
        this.shell.renderOrder = 2; this.shell.visible = false;
        earthSphereMesh.add(this.shell);
        const ui = document.getElementById('globeLobbyUI');
        if (ui && !this.veil) {
          this.veil = document.createElement('div'); this.veil.id = 'chapterVeil';
          this.veil.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:0;transition:opacity 1.5s;background:radial-gradient(ellipse at 50% 55%, rgba(0,0,0,0) 42%, rgba(125,211,252,0.16) 78%, rgba(186,230,253,0.30) 100%)';
          ui.appendChild(this.veil);
        }
      },
      // Called every frame on the globe.
      update(nowSec) {
        this._build();
        if (!this.shell) return;
        if ((this._f++ % 30) === 0) {
          const healed = !!(SpecialStages.state && SpecialStages.state.finalBeaten);
          const n = healed ? 0 : countClearedWorldRegions();
          if (n !== this._n) {
            this._n = n;
            this.target = this.reach(n);
            if (this.veil) this.veil.style.opacity = n >= 11 ? '1' : '0';
            const atmo = globeGroup.userData.atmoMat;
            if (atmo) atmo.uniforms.uColor.value.setHex(n >= 11 ? 0xd6f1ff : 0x5ec8ff);
            if (earthSphereMesh.material && earthSphereMesh.material.color) earthSphereMesh.material.color.setHex(n >= 11 ? 0xa9c6e8 : 0xffffff);
          }
        }
        const u = this.shell.material.uniforms;
        const tg = this.target === undefined ? -2 : this.target;
        if (tg < 0) u.uReach.value = -2; else { if (u.uReach.value < 0) u.uReach.value = 0.05; u.uReach.value += (tg - u.uReach.value) * 0.02; }
        u.uTime.value = nowSec;
        this.shell.visible = u.uReach.value > 0;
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
        flags.forEach((f, i) => this._t.push(setTimeout(() => { f.classList.add('on'); if (SoundStudio.playUiTick) SoundStudio.playUiTick(); }, 900 + i * 260)));
        const after = 900 + flags.length * 260;
        this._t.push(setTimeout(() => el.classList.add('s2'), after + 300));
        this._t.push(setTimeout(() => el.classList.add('s3'), after + 1500));
        let gone = false;
        const go = () => { if (gone) return; gone = true; this._t.forEach(clearTimeout); el.classList.add('hidden'); next && next(); };
        el.querySelector('.jr-go').addEventListener('click', go);
        this._t.push(setTimeout(go, after + 16000));
      }
    };
