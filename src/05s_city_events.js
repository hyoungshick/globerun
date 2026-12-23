    // =====================================================================================
    // CITY EVENTS: one signature event per city, once per chase, around the middle of the clock.
    // Each is built from a few physical effects so it changes how you drive, not just the look:
    //  - volley    : telegraphed impact circles land on your path (jump or roll out)
    //  - crosswind : a steady side push while it blows; streaks across the screen
    //  - fog / rain: sight shortens, rain streaks
    //  - blackout  : the city goes dark, only the monster's eyes and your headlights show
    //  - confetti  : a carnival burst that hides the road for a moment
    // (Dubai and Cairo already have their sandstorms.)
    // =====================================================================================
    const CityEvents = {
      DEFS: {
        'seoul-gwanghwamun': { kind: 'volley', color: 0xf97316, ko: '🏹 신기전 화살비!', en: '🏹 FIRE-ARROW RAIN!', subKo: '빨간 원을 피해요', subEn: 'Stay out of the red circles' },
        'busan-haeundae': { kind: 'crosswind', dir: 1, ko: '🌊 해풍 돌풍!', en: '🌊 SEA GALE!', subKo: '바람에 밀려요, 반대로 조향', subEn: 'The wind pushes you, steer against it' },
        'tokyo-minato': { kind: 'blackout', ko: '🌃 도쿄 대정전!', en: '🌃 TOKYO BLACKOUT!', subKo: '몬스터의 눈빛을 쫓아요', subEn: 'Follow the glowing eyes' },
        'shanghai-bund': { kind: 'volley', color: 0xf43f5e, rainbow: true, ko: '🎆 와이탄 불꽃놀이!', en: '🎆 BUND FIREWORKS!', subKo: '떨어지는 불꽃을 피해요', subEn: 'Dodge the falling fireworks' },
        // The Seine mist is a soft river haze: thin, a little blue, and it drifts in and out slowly.
        'paris-eiffel': { kind: 'fog', density: 0.011, color: 0xdbe3ec, ease: 2.4, ko: '🌫️ 센강 안개!', en: '🌫️ SEINE FOG!', subKo: '미니맵으로 쫓아요', subEn: 'Chase it by the minimap' },
        'london-westminster': { kind: 'rain', density: 0.012, ko: '🌧️ 런던 폭우!', en: '🌧️ LONDON DOWNPOUR!', subKo: '길이 미끄러워요', subEn: 'The roads are slippery' },
        'nyc-manhattan': { kind: 'crosswind', dir: -1, ko: '🏙️ 빌딩 돌풍!', en: '🏙️ SKYSCRAPER GUSTS!', subKo: '빌딩 사이 바람에 밀려요', subEn: 'Gusts between the towers push you' },
        'rome-colosseum': { kind: 'volley', color: 0xa8a29e, ko: '🪨 투석기 공격!', en: '🪨 CATAPULT BARRAGE!', subKo: '떨어지는 돌을 피해요', subEn: 'Dodge the falling stones' },
        'san-francisco-gg': { kind: 'fog', density: 0.024, ko: '🌁 금문교 해무!', en: '🌁 GOLDEN GATE FOG!', subKo: '미니맵으로 쫓아요', subEn: 'Chase it by the minimap' },
        'singapore-marina': { kind: 'rain', density: 0.01, ko: '⛈️ 열대 스콜!', en: '⛈️ TROPICAL SQUALL!', subKo: '길이 미끄러워요', subEn: 'The roads are slippery' },
        'cape-town': { kind: 'crosswind', dir: 1, ko: '🌬️ 테이블마운틴 돌풍!', en: '🌬️ CAPE DOCTOR WIND!', subKo: '바람에 밀려요, 반대로 조향', subEn: 'The wind pushes you, steer against it' },
        'rio-copacabana': { kind: 'confetti', ko: '🎉 카니발 퍼레이드!', en: '🎉 CARNIVAL PARADE!', subKo: '꽃가루 너머로 쫓아요', subEn: 'Keep chasing through the confetti' },
        'sydney-harbour': { kind: 'volley', color: 0x22d3ee, ko: '🪃 부메랑 세례!', en: '🪃 BOOMERANG STORM!', subKo: '파란 원을 피해요', subEn: 'Stay out of the blue circles' }
      },
      DUR: 9,

      reset() { this._clear(); this.state = null; this.fired = false; },

      update(dt) {
        const c = app.activeCity;
        if (!c || app.mode !== 'driving' || app.phase !== 'chase') { if (this.state) this._clear(); return; }
        const def = this.DEFS[c.id];
        if (!def) return;
        const b = world.boss, hurt = b && b.maxHp > 0 && b.hp / b.maxHp <= 0.6 && (app.stageMaxSec - app.timeLeft) > 6;
        if (!this.fired && (hurt || app.timeLeft <= app.stageMaxSec * 0.55) && app.timeLeft > 12) this._start(def);
        const st = this.state;
        if (!st) return;
        st.t += dt;
        if (st.t > this.DUR) { this._clear(); return; }
        const ease = def.ease || 0.8, lin = Math.max(0, Math.min(1, st.t / ease, (this.DUR - st.t) / ease));
        const fade = def.ease ? lin * lin * (3 - 2 * lin) : lin;   // an eased event comes and goes smoothly
        if (def.kind === 'volley') {
          this._volley(dt, def);
          if (PhysicsArena.halted()) return;
        }
        else if (def.kind === 'crosswind') {
          const gust = (0.7 + 0.3 * Math.sin(st.t * 2.3)) * fade;
          const h = app.heading, px = Math.cos(h) * def.dir, pz = -Math.sin(h) * def.dir;
          PhysicsArena.impVx += px * 9 * gust * dt; PhysicsArena.impVz += pz * 9 * gust * dt;
        } else if (def.kind === 'confetti') {
          if (Math.random() < 0.7) {
            const cols = [0xf43f5e, 0xfacc15, 0x22c55e, 0x3b82f6, 0xa855f7];
            const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 20;
            FXPool.spawnBurst(app.px + Math.sin(app.heading) * 14 + Math.cos(a) * r, 3 + Math.random() * 4, app.pz + Math.cos(app.heading) * 14 + Math.sin(a) * r, cols[(Math.random() * cols.length) | 0], 6);
          }
        }
        if (st.fog) st.fog.density = st.fogBase + (def.density || 0) * fade;
        if (st.overlay) st.overlay.style.opacity = String(fade * (def.kind === 'blackout' ? 0.88 : 0.6));
      },

      _start(def) {
        this.fired = true;
        this.state = { t: 0, circles: [], next: 0.6 };
        const en = app.lang === 'en';
        if (typeof FirstRun !== 'undefined') FirstRun.callout(en ? def.en : def.ko, en ? def.subEn : def.subKo, '#fde047');
        HQVoice.say('ev_' + app.activeCity.id, { prio: 2, cd: 0, maxDelay: 2500, noSub: true });
        if (typeof SfxBank !== 'undefined') {
          SfxBank.play('lowboom_1', { gain: 0.4, rate: 0.9 });
          if (def.kind === 'crosswind') SfxBank.play('gust', { gain: 0.8, rateVar: 0.05 });
          else if (def.kind === 'rain') SfxBank.play('thunder_1', { gain: 0.7 });
          else if (def.kind === 'confetti') { SfxBank.play('crowd_cheer', { gain: 0.6 }); SfxBank.play('fw_finale', { gain: 0.4, delay: 1.2 }); }
        }
        if (def.kind === 'fog' || def.kind === 'rain') {
          const sc = RenderFX.liveScene();
          this.state.oldFog = sc.fog;
          sc.fog = new THREE.FogExp2(def.color || (def.kind === 'fog' ? 0xe5e7eb : 0x64748b), sc.fog && sc.fog.density ? sc.fog.density : 0.002);
          sc.fog.owned = true; this.state.fog = sc.fog; this.state.fogBase = sc.fog.density;
          if (def.kind === 'rain') { this.state.overlay = this._overlay('ceRain'); this.state.oldGrip = true; app.wetGrip = 0.82; }
        } else if (def.kind === 'blackout') {
          this.state.overlay = this._overlay('ceBlackout');
        } else if (def.kind === 'crosswind') {
          this.state.overlay = this._overlay(def.dir > 0 ? 'ceWindR' : 'ceWindL');
        }
      },

      _overlay(cls) {
        let el = document.getElementById('cityEventFx');
        if (!el) { el = document.createElement('div'); el.id = 'cityEventFx'; document.body.appendChild(el); }
        el.className = cls; el.style.opacity = '0';
        return el;
      },

      // Impact circles a little ahead of you; each lands 1.1 s after it appears.
      _volley(dt, def) {
        const st = this.state;
        st.next -= dt;
        if (st.next <= 0 && st.t < this.DUR - 1.5) {
          st.next = 0.75;
          const v = Math.max(10, Math.abs(app.speed)), t = 0.9 + Math.random() * 0.7, side = (Math.random() - 0.5) * 10;
          const { x, z } = PhysicsArena.travelLead(v * t, side);
          const col = def.rainbow ? [0xf43f5e, 0xfacc15, 0x22d3ee, 0xa855f7][(Math.random() * 4) | 0] : def.color;
          const ring = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.6, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
          ring.position.set(x, 0.12, z); cityWorldGroup.add(ring);
          st.circles.push({ x, z, r: 3.3, t: 1.1, ring, col });
        }
        for (let i = st.circles.length - 1; i >= 0; i--) {
          const k = st.circles[i];
          k.t -= dt;
          k.ring.material.opacity = 0.4 + 0.45 * Math.abs(Math.sin(performance.now() * 0.02));
          if (k.t <= 0) {
            FXPool.spawnBurst(k.x, 1.2, k.z, k.col, 18);
            FXPool.spawnShockwave(k.x, 0.2, k.z, k.col, 5);
            if (typeof SfxBank !== 'undefined') SfxBank.play(def.rainbow ? SfxBank.pick('fw_burst', 4) : 'blast_2', { at: k, gain: def.rainbow ? 0.6 : 0.42, rate: def.rainbow ? 1.1 : 1.35, rateVar: 0.1 });
            if (Math.hypot(app.px - k.x, app.pz - k.z) < k.r + 0.6) {
              if (MountSkills.dodging()) MountSkills.onDodged('volley');
              else if (app.py < 0.7 && app.superDashTimer <= 0 && app.invulnTimer <= 0) {
                PhysicsArena.losePlayerHearts(0.5, k.x, k.z, 0.5, true);
                if (!PhysicsArena.halted()) app.speed *= 0.6;
              }
            }
            retireCityObjects([k.ring]);
            st.circles.splice(i, 1);
            if (PhysicsArena.halted()) return;
          }
        }
      },

      _clear() {
        const st = this.state;
        if (!st) return;
        retireCityObjects((st.circles || []).map(k => k.ring));
        if (st.fog) { const sc = RenderFX.liveScene(); sc.fog = st.oldFog; }
        if (st.oldGrip) app.wetGrip = 1;
        const el = document.getElementById('cityEventFx'); if (el) { el.style.opacity = '0'; el.className = ''; }
        this.state = null;
      }
    };
