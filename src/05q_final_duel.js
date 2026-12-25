    // =====================================================================================
    // FINAL DUEL: one-on-one with the Cryo Titan in a blizzard.
    //  - Standoff first: the two face each other across the ice, cut like a western duel.
    //  - Only the wind until its second form (no line says so).
    //  - The Titan is huge. A ram anywhere on its body counts.
    //  - Form 1 wears glacier armour: slabs of it come off as it is hit, and when the form's
    //    health is gone the whole body shatters, falls, and rises again as the dark second form.
    //  - It fights, it does not flee: it turns to face you, circles, charges (and slides past,
    //    wide open, when it misses), raises ice spikes and pounces. The second
    //    form adds a sweeping frost beam, falling icicles and chained charges.
    //  - The arena is sheet ice: everything on it slides, the Titan included.
    // =====================================================================================
    const FinalDuel = {
      b: null, form: 1, R: 112, cx: 0, cz: 0, pool: 0,
      FORMS: [
        { hp: 520, move: 0.6, turn: 1.0, gap: [1.2, 1.8] },
        { hp: 400, move: 0.72, turn: 1.25, gap: [1.4, 2.0] }   // the core car
      ],
      // Hearts an attack takes. A blow of the Titan is meant to be felt: about three of them end a run.
      HIT: { leap: 1.75, charge: 1.4, beam: 1.4, ram: 1.4, spikes: 0.9, mine: 0.5 },
      // The other half of the bargain: a ram while its guard is down (after a missed blow) counts double.
      OPENING: 2,
      // Never more than half the ride's hearts at once, and a little less after each loss in a row.
      _bite(hearts) {
        const late = MonsterKit.damageMult();   // the late stages' own factor comes on top in losePlayerHearts
        return Math.min(hearts * late, Math.max(1, app.maxHearts * 0.5)) / late * (1 - 0.1 * this._ease());
      },
      // The last fight is meant to be the hardest in the game. After each loss in a row it eases a
      // little (up to three times): less HP and longer breaths between attacks.
      _ease() { const c = app.activeCity, n = (typeof RetryCushion !== 'undefined' && c) ? (RetryCushion.streak[c.id] || 0) : 0; return Math.min(3, n) * GameMode.cur().cushion; },
      _hp(i) { return Math.round(this.FORMS[i].hp * GameMode.cur().finalHp * (1 - 0.08 * this._ease())); },
      // The boss paces itself by what you ride, but only up to a point: fully matching the fast
      // car made it the hardest ride here (the same arena, with everything quicker).
      _ref() { const own = MOUNTS[app.mountId].maxKmh; return Math.min(own, own * 0.5 + 83) * KMH_TO_MPS; },

      // ---------------------------------------------------------------- standoff
      // quick: a retry skips the cut and goes straight to the count.
      // The rink is there from the first frame of the stage: the ride is picked standing on the ice, not on
      // the road that lies under it.
      stage() {
        this._ensureArena();
        if (!this.fog) this._atmosphere(true);
        app.px = this.cx - 32; app.pz = this.cz; app.heading = Math.PI / 2; app.speed = 0;
      },
      beginStandoff(done, quick) {
        const b = world.boss;
        if (!b || !b.mesh) return false;
        this._dim0 = null;
        this._ensureArena();
        this._atmosphere(true);
        // Both on the centre line, facing each other.
        app.px = this.cx - 32; app.pz = this.cz; app.heading = Math.PI / 2; app.speed = 0;
        PhysicsArena.vx = PhysicsArena.vz = 0;
        b.x = this.cx + 42; b.z = this.cz; b.yaw = -Math.PI / 2; b.curSpd = 0;
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        this._hideMarkers(b);
        b._duelR0 = b._duelR0 || b.hitR || 4.35; b._duelScale0 = b._duelScale0 || b.mesh.scale.x || 1;
        playerRoot.visible = true;
        if (mountMeshes[app.mountId]) mountMeshes[app.mountId].visible = true;
        app.camYaw = app.heading;
        this._setup(b);   // the armour is on from the first shot
        if (typeof MonsterModelVault !== 'undefined') { MonsterModelVault.ensure('titan_core', 30000); MonsterModelVault.ensure('player_car', 30000); }
        if (quick) { if (done) done(); return true; }
        this.so = { t: 0, t0: performance.now(), done, shot: -1 };
        app.mode = 'duelStandoff';
        document.getElementById('drivingHud').classList.add('hidden');
        let cap = document.getElementById('duelCaption');
        if (!cap) { cap = document.createElement('div'); cap.id = 'duelCaption'; document.body.appendChild(cap); }
        cap.className = ''; cap.innerHTML = '';
        this._skip = Gate.onInput(() => { if (this.so && this.so.t > 1.2) this.so.t0 = Math.min(this.so.t0, performance.now() - 7000); });
        window.addEventListener('pointerdown', this._skip);
        window.addEventListener('keydown', this._skip);
        return true;
      },

      updateStandoff(rawDt) {
        const so = this.so, b = world.boss;
        if (!so || !b) return;
        if (so.kind === 'break') { this._updateBreak(rawDt); return; }
        // Wall-clock timing so the cut lands the same on slow devices.
        so.t = Math.max(so.t, (performance.now() - so.t0) / 1000);
        const t = so.t, en = app.lang === 'en';
        // Player and Titan idle in place.
        playerRoot.position.set(app.px, 0.04, app.pz);
        playerRoot.rotation.set(0, app.heading, 0);
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, rawDt, performance.now() * 0.001);
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        const size = this._size(b), H = size.h;
        // The eyes, if the face rig has them; otherwise the upper front of the body.
        // The head of the sculpted Titan sits near the top of the body, just forward of centre.
        const eye = new THREE.Vector3(b.x + Math.sin(b.yaw) * size.hl * 0.6, this._dims(b).h * 0.84, b.z + Math.cos(b.yaw) * size.hl * 0.6);
        const shot = t < 2.4 ? 0 : (t < 3.8 ? 1 : (t < 5.2 ? 2 : (t < 6.6 ? 3 : 4)));
        if (shot !== so.shot) {
          so.shot = shot;
          if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: shot === 4 ? 0.55 : 0.18, rate: shot === 4 ? 0.5 : 0.8 });
          const cap = document.getElementById('duelCaption');
          if (cap) {
            if (shot === 2) { cap.className = 'dc-line'; cap.textContent = en ? '"So you came. Then freeze."' : '"왔구나. 그렇다면 얼어붙어라."'; HQVoice.say('story_fn2', { prio: 2, cd: 0, maxDelay: 1500, noSub: true }); }
            else if (shot === 4) { SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX(); cap.className = 'dc-title'; cap.innerHTML = `<b>${en ? 'DUEL' : '결투'}</b><small>${en ? 'Ram it. Break its armour.' : '들이받아 얼음 갑옷을 부숴라'}</small>`; }
            else { cap.className = ''; cap.textContent = ''; }
          }
        }
        const k = (a, b2) => Math.min(1, Math.max(0, (t - a) / (b2 - a)));
        const mx = (app.px + b.x) / 2;
        if (shot === 0) {
          // Low wide side shot, both in frame, slow push.
          const p = k(0, 2.4);
          camera.fov = 40; camera.position.set(mx, 3.2, this.cz + 78 - p * 12);
          camera.lookAt(mx + 10, H * 0.3, this.cz);
        } else if (shot === 1) {
          // The racer, from the front.
          const p = k(2.4, 3.8);
          camera.fov = 30; camera.position.set(app.px + 9 - p * 2, 2.1, app.pz + 1.2);
          camera.lookAt(app.px, 1.6, app.pz);
        } else if (shot === 2) {
          // The Titan's eyes.
          const p = k(3.8, 5.2);
          const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
          camera.fov = 26; camera.position.set(eye.x + fx * (16 - p * 4), eye.y + 0.5, eye.z + fz * (16 - p * 4) + 1.5);
          camera.lookAt(eye.x, eye.y, eye.z + 1.5);
        } else if (shot === 3) {
          // Over the racer's shoulder: the Titan fills the sky.
          camera.fov = 52; camera.position.set(app.px - 7, 1.8, app.pz - 2.5);
          camera.lookAt(b.x, H * 0.6, b.z);
        } else {
          const p = k(6.6, 8.2);
          camera.fov = 44; camera.position.set(app.px - 14 - p * 4, 4.5 + p * 2, app.pz);
          camera.lookAt(b.x, H * 0.4, b.z);
        }
        camera.updateProjectionMatrix();
        if (t > 8.2) this._endStandoff();
      },

      _endStandoff() {
        const so = this.so; this.so = null;
        window.removeEventListener('pointerdown', this._skip);
        window.removeEventListener('keydown', this._skip);
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        app.mode = 'driving';
        document.getElementById('drivingHud').classList.remove('hidden');
        if (so && so.done) so.done();
      },

      // No target arrow or sky beam over the Titan: you cannot miss it.
      _hideMarkers(b) {
        const ud = (b.mesh && b.mesh.userData) || {};
        ['bossArrow', 'bossSkyPillar', 'bossSkyCore', 'bossGroundRing'].forEach((k) => { if (ud[k]) ud[k].visible = false; });
      },

      // ---------------------------------------------------------------- arena and mood
      // Sheet ice in the ring, packed snow outside it. A lit standard material (so shadows and the
      // sunset fall on it) with its colour drawn in the shader: cloudy blue ice with white cracks,
      // the sky caught at grazing angles and glints that twinkle as you move; or soft snow.
      _iceMat(snow) {
        const U = { uTime: { value: 0 }, uC: { value: new THREE.Vector2(this.cx, this.cz) }, uR: { value: this.R } };
        const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: snow ? 0.95 : 0.16, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        m.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, U);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIceW;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIceW = (modelMatrix * vec4(position, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec3 vIceW; uniform float uTime; uniform vec2 uC; uniform float uR;
            float iH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float iN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(iH(i), iH(i + vec2(1.0, 0.0)), f.x), mix(iH(i + vec2(0.0, 1.0)), iH(i + vec2(1.0, 1.0)), f.x), f.y); }
            float iF(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * iN(p); p *= 2.03; a *= 0.5; } return s; }
            float iCrack(vec2 p) { vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
              for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = vec2(iH(i + g), iH(i + g + 17.3));
                vec2 r = g + o - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
              return sqrt(d2) - sqrt(d1); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
            vec2 ip = vIceW.xz; vec3 iV = normalize(cameraPosition - vIceW);
            float iCl = iF(ip * 0.03), iSw = iF(ip * 0.11 + iCl * 2.0);
            ${snow ? `
            vec3 iCol = mix(vec3(0.80, 0.88, 0.97), vec3(1.0), smoothstep(0.3, 0.75, iCl * 0.6 + iSw * 0.55));
            ` : `
            vec3 iCol = mix(vec3(0.14, 0.45, 0.82), vec3(0.66, 0.87, 1.0), smoothstep(0.25, 0.8, iCl * 0.7 + iSw * 0.5));
            iCol = mix(iCol, vec3(0.96, 0.99, 1.0), (1.0 - smoothstep(0.0, 0.035, iCrack(ip * 0.08))) * 0.6);
            iCol = mix(iCol, vec3(0.90, 0.96, 1.0), (1.0 - smoothstep(0.0, 0.035, iCrack(ip * 0.3 + 7.0))) * 0.35);
            iCol = mix(iCol, vec3(0.97, 0.99, 1.0), smoothstep(0.94, 1.0, length(ip - uC) / uR) * 0.85);
            `}
            diffuseColor.rgb *= iCol * ${snow ? '1.0' : '0.7'};`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            { float fr = pow(1.0 - clamp(iV.y, 0.0, 1.0), 4.0);
              totalEmissiveRadiance += iCol * ${snow ? '0.14' : '0.34'};   // the ice glows its own blue under any sky
              totalEmissiveRadiance += vec3(1.0, 0.88, 0.84) * fr * ${snow ? '0.1' : '0.16'};
              float g = iH(floor(ip * ${snow ? '2.2' : '1.5'}));
              float tw = step(${snow ? '0.992' : '0.986'}, g) * pow(0.5 + 0.5 * sin(uTime * 3.0 + g * 60.0 + dot(iV.xz, vec2(9.0, 7.0))), 8.0);
              totalEmissiveRadiance += vec3(1.0) * tw * 1.4; }`);
        };
        m.customProgramCacheKey = () => (snow ? 'duelSnow' : 'duelIce');
        this._iceU = this._iceU || []; this._iceU.push(U);
        return m;
      },
      // Anything lying flat on the ice: a warning circle, a shadow, cracks. The sheet ice is drawn with a depth offset
      // (it lies over the city ground), which hid marks a hand's width above it, so they are offset further than it is.
      _onIce(o) { return new THREE.MeshBasicMaterial(Object.assign({ polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }, o)); },
      _ensureArena() {
        if (this.arena && this.arena.parent) return;
        const g = new THREE.Group(), R = this.R;
        this._iceU = [];
        const rink = new THREE.Mesh(new THREE.CircleGeometry(R + 1, 96).rotateX(-Math.PI / 2), this._iceMat(false));
        rink.position.set(this.cx, -0.06, this.cz); rink.receiveShadow = true; rink.renderOrder = -9;
        const field = new THREE.Mesh(new THREE.RingGeometry(R + 0.5, 1100, 96, 1).rotateX(-Math.PI / 2), this._iceMat(true));
        field.position.set(this.cx, 0.12, this.cz); field.receiveShadow = true; field.renderOrder = -9;
        g.add(rink, field);
        // A bank of soft snow round the rink: overlapping mounds, the wall you bounce off.
        const nb = 72, bank = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 1 }), nb);
        const o = new THREE.Object3D();
        for (let i = 0; i < nb; i++) {
          const a = (i / nb) * Math.PI * 2, r = R + 4 + Math.sin(i * 2.3) * 0.8, sz = 4.6 + ((i * 37) % 7) * 0.35;
          o.position.set(this.cx + Math.cos(a) * r, -0.6, this.cz + Math.sin(a) * r);
          o.rotation.set(0, -a, 0); o.scale.set(sz * 1.25, sz * (0.42 + ((i * 13) % 5) * 0.03), sz); o.updateMatrix();
          bank.setMatrixAt(i, o.matrix);
        }
        bank.receiveShadow = true; g.add(bank);
        // Clusters of clear blue crystal standing out of the bank.
        const crys = new THREE.MeshStandardMaterial({ color: 0x8fe3ff, emissive: 0x22a6e8, emissiveIntensity: 0.32, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.86, flatShading: true });
        const body = new THREE.CylinderGeometry(0.62, 1, 1, 6); body.translate(0, 0.5, 0);
        const tip = new THREE.ConeGeometry(0.62, 0.5, 6); tip.translate(0, 1.25, 0);
        const nc = 26 * 3, ib = new THREE.InstancedMesh(body, crys, nc), it = new THREE.InstancedMesh(tip, crys, nc);
        for (let c = 0, k = 0; c < 26; c++) {
          const a = (c / 26) * Math.PI * 2 + 0.11, r = R + 9 + (c % 3) * 3;
          for (let j = 0; j < 3; j++, k++) {
            const h = (j === 0 ? 11 : 6) + ((c * 7 + j * 5) % 6), w = j === 0 ? 2.1 : 1.4;
            o.position.set(this.cx + Math.cos(a) * r + (j - 1) * 2.4, -0.4, this.cz + Math.sin(a) * r + (j === 1 ? 1.6 : -0.8));
            o.rotation.set((j - 1) * 0.32, a * 3 + j, (j === 2 ? -0.3 : 0.18) * (c % 2 ? 1 : -1));
            o.scale.set(w, h, w); o.updateMatrix();
            ib.setMatrixAt(k, o.matrix); it.setMatrixAt(k, o.matrix);
          }
        }
        ib.castShadow = it.castShadow = true;
        g.add(ib, it);
        cityWorldGroup.add(g); this.arena = g;
      },

      _atmosphere(on) {
        const sc = RenderFX.liveScene();
        let fx = document.getElementById('duelBlizzard');
        if (on) {
          if (!this._fogSaved) { this._fogSaved = true; this._oldFog = sc.fog; }
          this.fog = { d: 0.0028, hex: 0xcfe0f5 };
          sc.fog = new THREE.FogExp2(this.fog.hex, this.fog.d);
          if (!fx) { fx = document.createElement('div'); fx.id = 'duelBlizzard'; document.body.appendChild(fx); }
          fx.classList.remove('hidden');
          SoundStudio.silenceBgm = true; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          this._wind(true);
        } else {
          this.fog = null;
          if (this._fogSaved) { sc.fog = this._oldFog; this._fogSaved = false; }
          if (fx) fx.classList.add('hidden');
          SoundStudio.silenceBgm = false; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          this._wind(false);
        }
      },

      // Howling wind: looped noise through a wandering band-pass filter.
      _wind(on) {
        const ctx = SoundStudio.ctx;
        if (!on) {
          if (this._windNodes) {
            const { src, gain, lfo } = this._windNodes;
            try { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4); } catch (e) {}
            try { src.stop(ctx.currentTime + 1.5); } catch (e) {}
            try { if (lfo) lfo.stop(ctx.currentTime + 1.5); } catch (e) {}
            this._windNodes = null;
          }
          return;
        }
        if (!ctx || this._windNodes) return;
        const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
        const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
        lfo.connect(lfoGain).connect(bp.frequency);
        const gain = ctx.createGain(); gain.gain.value = 0;
        gain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.2);
        src.connect(bp).connect(gain).connect(SoundStudio.sfxGain || ctx.destination);
        src.start(); lfo.start();
        this._windNodes = { src, gain, lfo };
      },

      // ---------------------------------------------------------------- size and contact
      // Half-width, half-depth and height of the visible body, measured from the model itself.
      _dims(b) {
        if (this.car && b.mesh === this.car && this._carDim) return this._carDim;
        const k = (b.mesh.scale.x || 1) / (b._duelScale0 || b.mesh.scale.x || 1);
        if (!this._dim0 || this._dimFor !== b) {
          const ud = b.mesh.userData, ch = ud.chassis, S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
          const box = new THREE.Box3(), tb = new THREE.Box3(), inv = new THREE.Matrix4(), m = new THREE.Matrix4();
          b.mesh.updateMatrixWorld(true);
          if (ch && ud.deformMeshes && ud.deformMeshes.length) {
            if (inv.invert) inv.copy(ch.matrixWorld).invert(); else inv.getInverse(ch.matrixWorld);
            ud.deformMeshes.forEach((o) => {
              if (!o.geometry) return;
              if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
              m.multiplyMatrices(inv, o.matrixWorld);
              tb.copy(o.geometry.boundingBox).applyMatrix4(m); box.union(tb);
            });
          }
          const r = (b._duelR0 || 8.7);
          this._dimFor = b;
          this._dim0 = box.isEmpty()
            ? { hw: r * 1.1, hd: r * 0.6, h: r * 2.2 }
            : { hw: (box.max.x - box.min.x) / 2 * S0, hd: (box.max.z - box.min.z) / 2 * S0, h: box.max.y * S0 };
        }
        const d = this._dim0;
        return { hw: d.hw * k, hd: d.hd * k, h: d.h * k, k };
      },
      // Kept for the standoff shots.
      _size(b) { const d = this._dims(b); return { r: d.hw, h: d.h * 0.66, hw: d.hw, hl: d.hd }; },

      // The body is wide and shallow, so the contact outline is an ellipse, not a circle:
      // you touch it where you see it, from the front as well as from the side.
      _contactR(b, wx, wz) {
        const d = this._dims(b), a = d.hw * 0.82, c = Math.max(d.hd * 1.05, a * 0.5);
        const dx = wx - b.x, dz = wz - b.z, n = Math.hypot(dx, dz) || 1;
        const lx = (dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) / n, lz = (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / n;
        return (a * c) / Math.sqrt(c * c * lx * lx + a * a * lz * lz);
      },

      // How far the chase camera should tip up: full when the Titan is close and ahead.
      camLift() {
        const b = this.b;
        if (!b || app.mode !== 'driving' || (this.car && b.mesh === this.car)) return 0;
        const dx = b.x - app.px, dz = b.z - app.pz, d = Math.hypot(dx, dz) || 1;
        const ahead = (dx * Math.sin(app.heading) + dz * Math.cos(app.heading)) / d;
        return Math.max(0, Math.min(1, (100 - d) / 60)) * Math.max(0, Math.min(1, (ahead - 0.15) / 0.5));
      },

      // Over your head it cannot be rammed, and being run down by its charge is not a ram of yours
      // either (it used to cost the Titan health each time); a full dash into the charge still is.
      outOfReach() {
        return this.state === 'leapAir' || this.jumpY > 2.5 || (this.state === 'lunge' && app.superDashTimer <= 0);
      },

      // While it is in the air over you the camera drops back and looks up, so the dive is seen coming.
      camPounce() { return this.b && this.state === 'leapAir' && app.mode === 'driving' ? 1 : 0; },
      CAM: { back: 8, up: 0.24, fov: 8 },

      // Nothing is armoured: a ram anywhere on the body counts.
      armored() { return false; },

      // ---------------------------------------------------------------- ice shards
      _shardInit() {
        if (!this.sh) {
          const N = 170;
          const geo = new THREE.OctahedronGeometry(1, 0); geo.scale(0.55, 1.25, 0.4);
          const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x38bdf8, emissiveIntensity: 0.22, roughness: 0.12, metalness: 0.05, flatShading: true }), N);
          im.frustumCulled = false; im.visible = false;
          const o = new THREE.Object3D(), col = new THREE.Color(0xdbeafe);
          o.scale.setScalar(0); o.updateMatrix();
          const parts = [];
          for (let i = 0; i < N; i++) { im.setMatrixAt(i, o.matrix); im.setColorAt(i, col); parts.push({ life: 0 }); }
          this.sh = { im, parts, cur: 0, o, col, N, live: 0 };
        }
        if (!this.sh.im.parent) cityWorldGroup.add(this.sh.im);
      },
      _shard(x, y, z, vx, vy, vz, size, hex, life) {
        this._shardInit();
        const s = this.sh, i = s.cur, p = s.parts[i];
        s.cur = (s.cur + 1) % s.N;
        p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = size;
        p.rx = Math.random() * 6; p.ry = Math.random() * 6; p.wx = (Math.random() - 0.5) * 14; p.wy = (Math.random() - 0.5) * 14;
        s.im.setColorAt(i, s.col.setHex(hex));
        if (s.im.instanceColor) s.im.instanceColor.needsUpdate = true;
        s.im.visible = true;
      },
      // A spray of ice from a point, thrown mostly along (ux, uz).
      _shardBurst(x, y, z, n, power, size, ux, uz, dark) {
        const pal = dark ? [0x4338ca, 0x6d5bd0, 0xa5b4fc, 0xe0e7ff] : [0xffffff, 0xdbeafe, 0xbae6fd, 0x7dd3fc];
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, r = power * (0.35 + Math.random() * 0.65);
          this._shard(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, z + (Math.random() - 0.5) * 2,
            Math.cos(a) * r + (ux || 0) * power * 0.7, power * (0.3 + Math.random() * 0.75), Math.sin(a) * r + (uz || 0) * power * 0.7,
            size * 0.5 * (0.45 + Math.random() * 0.9), pal[Math.floor(Math.random() * pal.length)], 1.5 + Math.random() * 1.6);
        }
      },
      _shardTick(dt) {
        const s = this.sh;
        if (!s || !s.im.visible) return;
        let live = 0;
        const pull = this.pull;
        for (let i = 0; i < s.N; i++) {
          const p = s.parts[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          if (pull) {
            // Drawn back into the body (the re-forming Titan).
            const dx = pull.x - p.x, dy = pull.y - p.y, dz = pull.z - p.z, dd = Math.hypot(dx, dy, dz) || 1;
            p.vx += (dx / dd * 70 - p.vx) * followK(3, dt); p.vy += (dy / dd * 70 - p.vy) * followK(3, dt); p.vz += (dz / dd * 70 - p.vz) * followK(3, dt);
            if (dd < 3) p.life = 0;
          } else {
            p.vy -= 28 * dt;
          }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          const fl = p.s * 0.35;
          if (!pull && p.y < fl) {
            // Ice on ice: a small bounce, then a long slide.
            p.y = fl; p.vy = p.vy < -4 ? -p.vy * 0.32 : 0;
            const f = Math.exp(-0.9 * dt); p.vx *= f; p.vz *= f; p.wx *= 0.9; p.wy *= 0.9;
          }
          p.rx += p.wx * dt; p.ry += p.wy * dt;
          s.o.position.set(p.x, p.y, p.z); s.o.rotation.set(p.rx, p.ry, 0);
          s.o.scale.setScalar(p.life <= 0 ? 0 : p.s * Math.min(1, p.life / 0.4));
          s.o.updateMatrix(); s.im.setMatrixAt(i, s.o.matrix);
          if (p.life > 0) live++;
        }
        s.im.instanceMatrix.needsUpdate = true;
        if (!live) s.im.visible = false;
      },

      // ---------------------------------------------------------------- the two forms
      // Form 1 wears slabs of glacier ice that are knocked off in stages; form 2 is the dark
      // glacier itself with a crown of crystal.
      _buildArmour(b) {
        const ud = b.mesh.userData, ch = ud.chassis;
        if (!ch) return;
        const d = this._dims(b), S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
        const hw = d.hw / d.k / S0, hd = d.hd / d.k / S0, h = d.h / d.k / S0;
        const mat = new THREE.MeshStandardMaterial({ color: 0xd6f1ff, emissive: 0x38bdf8, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, flatShading: true });
        const geo = new THREE.CylinderGeometry(0.72, 1, 0.5, 6);
        // [angle round the body, height, size]: chest, shoulders, back, hips.
        const spots = [[0, 0.62, 0.3], [0.7, 0.78, 0.26], [-0.7, 0.78, 0.26], [Math.PI, 0.66, 0.32], [2.3, 0.74, 0.25], [-2.3, 0.74, 0.25], [1.5, 0.4, 0.24], [-1.5, 0.4, 0.24], [0, 0.36, 0.24]];
        this.armour = spots.map(([a, hy, sz], i) => {
          const m = new THREE.Mesh(geo, mat);
          const px = Math.sin(a) * hw * 0.86, pz = Math.cos(a) * hd * 1.02;
          m.position.set(px, h * hy, pz);
          m.lookAt(px * 3, h * hy, pz * 3 + (Math.abs(pz) < 0.01 ? 0.001 : 0));
          m.rotateX(Math.PI / 2);
          m.scale.set(hw * sz * 0.95, 1, hw * sz * 0.95);
          ch.add(m);
          return { m, a, gone: false, order: i, hy, h, side: Math.abs(px) > hw * 0.7 && hy < 0.7, p0: m.position.clone(), q0: m.quaternion.clone(), axis: new THREE.Vector3(1, 0, 0) };
        });
      },
      _retireArmour(pieces = this.armour || []) {
        const leaving = pieces.filter((p) => !p.gone);
        leaving.forEach((p) => { p.gone = true; });
        // The nine slabs share one geometry/material. Release them only when
        // the last live slab retires, including break, skip and cancellation.
        const live = (this.armour || []).find((p) => !p.gone);
        retireCityObjects(leaving.map((p) => p.m), live ? [live.m.geometry, live.m.material] : [], cityWorldGroup);
      },
      // Knocks off the n slabs nearest the side that was hit.
      _dropArmour(n, wx, wz) {
        const b = this.b;
        if (!this.armour || !b) return;
        const dx = wx - b.x, dz = wz - b.z;
        const ha = Math.atan2(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw), dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw));
        const left = this.armour.filter((p) => !p.gone).sort((p, q) => Math.abs(Math.atan2(Math.sin(p.a - ha), Math.cos(p.a - ha))) - Math.abs(Math.atan2(Math.sin(q.a - ha), Math.cos(q.a - ha))));
        const v = new THREE.Vector3();
        const leaving = left.slice(0, n);
        leaving.forEach((p) => {
          p.m.getWorldPosition(v);
          const ox = v.x - b.x, oz = v.z - b.z, on = Math.hypot(ox, oz) || 1;
          this._shardBurst(v.x, v.y, v.z, 12, 20, 1.5, ox / on, oz / on);
          FXPool.spawnGroundKick(v.x, Math.max(0.4, v.y * 0.4), v.z, 9);
        });
        this._retireArmour(leaving);
      },

      _saveLook(b) {
        this._orig = [];
        (b.mesh.userData.deformMeshes || []).forEach((o) => {
          const m = o.material;
          if (m && m.color) this._orig.push({ m, color: m.color.clone(), emissive: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity, emap: m.emissiveMap || null, rough: m.roughness });
        });
      },
      // k: 0 = form 1 as built, 1 = fully the dark glacier. dead > 0 greys it out (the broken beat).
      _tint(k, dead, glow) {
        (this._orig || []).forEach((r) => {
          const m = r.m;
          m.color.copy(r.color).lerp(this._c1 || (this._c1 = new THREE.Color(0x2b2a78)), k);
          if (dead) m.color.lerp(this._c2 || (this._c2 = new THREE.Color(0x4b5563)), dead);
          if (m.emissive) {
            if (k > 0 && m.map && m.emissiveMap !== m.map) { m.emissiveMap = m.map; m.needsUpdate = true; }
            m.emissive.setHex(0x7c3aed);
            m.emissiveIntensity = (glow != null ? glow : k * 0.3);
          }
        });
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;  // hit flash re-reads the new base
      },
      _restoreLook() {
        (this._orig || []).forEach((r) => {
          r.m.color.copy(r.color);
          if (r.emissive) r.m.emissive.copy(r.emissive);
          r.m.emissiveIntensity = r.ei;
          if (r.m.emissiveMap !== r.emap) { r.m.emissiveMap = r.emap; r.m.needsUpdate = true; }
        });
        this._orig = null;
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;
      },
      // The crown and the ring of ice that circles the second form.
      _buildCrown(b) {
        const ud = b.mesh.userData, ch = ud.chassis;
        if (!ch || this.crown) return;
        const d = this._dims(b), S0 = 1.92 * ((b.spec && b.spec.scaleMult) || 1) * (b._duelScale0 || 1);
        const hw = d.hw / d.k / S0, hd = d.hd / d.k / S0, h = d.h / d.k / S0;
        const g = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, toneMapped: false });
        const mat2 = new THREE.MeshStandardMaterial({ color: 0x312e81, emissive: 0x818cf8, emissiveIntensity: 0.9, roughness: 0.1, flatShading: true });
        for (let i = 0; i < 9; i++) {
          const t = (i - 4) / 4, len = hw * (0.75 - Math.abs(t) * 0.3);
          const m = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.09, len, 5), i % 2 ? mat2 : mat);
          m.position.set(t * hw * 0.8, h * (0.92 - Math.abs(t) * 0.16) + len * 0.3, -hd * 0.35);
          m.rotation.z = -t * 0.75; m.rotation.x = -0.3;
          g.add(m);
        }
        const halo = new THREE.Group(); halo.position.y = h * 0.5;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const m = new THREE.Mesh(new THREE.OctahedronGeometry(hw * (0.05 + (i % 3) * 0.02), 0), i % 2 ? mat : mat2);
          m.position.set(Math.sin(a) * hw * 1.25, Math.sin(a * 3) * h * 0.08, Math.cos(a) * hw * 1.25);
          halo.add(m);
        }
        // The heart of the glacier, bared in the chest and the back.
        [1, -1].forEach((sgn) => {
          const core = new THREE.Mesh(new THREE.OctahedronGeometry(hw * 0.13, 0), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, toneMapped: false, fog: false }));
          const glowM = new THREE.Mesh(new THREE.SphereGeometry(hw * 0.24, 14, 10), new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          core.position.set(0, h * 0.6, sgn * hd * 0.95); glowM.position.copy(core.position);
          g.add(core, glowM);
        });
        g.add(halo); g.userData.halo = halo;
        g.scale.setScalar(0.001);
        ch.add(g); this.crown = g;
      },

      _hud() {
        let el = document.getElementById('duelForm');
        if (!el) { el = document.createElement('div'); el.id = 'duelForm'; document.body.appendChild(el); }
        const en = app.lang === 'en';
        const key = this.form + (this.enraged ? 'e' : '') + app.lang;
        if (this._hudKey !== key) {
          this._hudKey = key;
          el.className = 'df-' + this.form + (this.enraged ? ' df-rage' : '');
          el.innerHTML = this.form === 1
            ? `<i></i><i class="off"></i><span>${en ? 'GLACIER ARMOUR' : '빙하 갑옷'}</span>`
            : `<i></i><i></i><span>${this.enraged ? (en ? 'ABSOLUTE ZERO' : '절대영도') : (en ? 'HEART OF THE GLACIER' : '빙하의 심장')}</span>`;
        }
        el.classList.toggle('hidden', app.mode !== 'driving' || !this.b);
      },

      // ---------------------------------------------------------------- damage
      _onDamage(dmg) {
        const b = this.b;
        if (!b || this.breaking) return;
        const F = this.FORMS[this.form - 1];
        const dx = app.px - b.x, dz = app.pz - b.z, dn = Math.hypot(dx, dz) || 1, ux = dx / dn, uz = dz / dn;
        const hx = app.px - ux * 2.2, hz = app.pz - uz * 2.2;
        const open = this.state === 'recover' && this.openBonus;
        this.rams = (this.rams || 0) + 1; this.evadeCd = Math.max(this.evadeCd || 0, 2.5); this.recoil = !this.car;
        // Met head on: a dash into its charge breaks the charge and leaves it reeling, guard down.
        if (!this.last && (this.car ? this.state === 'dash' : this.state === 'lunge')) { dmg *= this.CLASH; this._clash(b, ux, uz); }
        if (open) {
          dmg *= this.OPENING;
          FXPool.addFloatingText(app.lang === 'en' ? '💥 OPENING HIT!' : '💥 빈틈 공격!', '#fde047');
          HQVoice.say('duel_bonus', { prio: 1, cd: 9000, maxDelay: 800 });
        }
        // the form's real full health, after difficulty and the losing-streak ease
        const full = b.maxHp || this._hp(this.form - 1);
        const before = this.pool / full;
        // The last blow belongs to the player's ram: nothing else (a landing, a grind) can end it,
        // and nothing gets through while it gathers.
        if (this.last) {
          if (!this.last.armed || !this._lastRam) return;
          this._lastHit(); this.pool = 0; return;
        }
        this.pool = Math.max(0, this.pool - dmg);
        // Nearly done: the fight stops for the last blow, which is the player's to land.
        if (this.form === 2 && this.pool / full <= 0.12) { this.pool = Math.max(this.pool, full * 0.04); this._lastStart(); }
        const after = this.pool / full;
        const big = Math.min(1, dmg / 60);
        // Every hit: ice flies and glass cracks.
        this._shardBurst(hx, 2.4, hz, Math.round(8 + big * 14), 13 + big * 9, 0.7 + big * 0.5, ux, uz, this.form === 2);
        // No freeze frame: the whole game pausing on every ram reads as a stutter. The monster
        // shudders (ImpactFeel) and the camera kicks instead.
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.45 + big * 0.35);
        if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_' + Math.floor(Math.random() * 3), { gain: 0.5 + big * 0.3, rate: 0.85 + Math.random() * 0.3 });
        const stage = (f) => (f <= 0 ? 4 : (f <= 0.25 ? 3 : (f <= 0.5 ? 2 : (f <= 0.75 ? 1 : 0))));
        if (stage(after) > stage(before) && after > 0) {
          // A stage of damage: slabs come off (form 1) or the body cracks open further (form 2).
          const en = app.lang === 'en';
          if (this.form === 1) {
            this._dropArmour(3, app.px, app.pz);
            FXPool.addFloatingText(en ? '🧊 ARMOUR BREAKING!' : '🧊 얼음 갑옷이 떨어져 나간다!', '#bae6fd');
            HQVoice.say('duel_crack', { prio: 1, cd: 4000, maxDelay: 1000 });
          } else {
            this._shardBurst(b.x, this._dims(b).h * 0.5, b.z, 26, 24, 1.6, ux, uz, true);
            FXPool.addFloatingText(en ? '💥 IT IS CRACKING!' : '💥 몸이 갈라진다!', '#c4b5fd');
            HQVoice.say('duel_split', { prio: 1, cd: 4000, maxDelay: 1000 });
            this._cracks = stage(after);
          }
          if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, false);
          if (typeof SfxBank !== 'undefined') SfxBank.play('break_0', { gain: 0.8, rate: 0.8 });
          FeelFX.flash = Math.max(FeelFX.flash, 0.3); FeelFX.flashColor.setHex(0xe0f2fe);
          FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.6);
          FeelFX.vibrate([0, 60, 30, 90]);
          b.stunTimer = Math.max(b.stunTimer || 0, 0.9);
          this._cancelAttack();
        }
        if (this.form === 2 && !this.enraged && after <= 0.4 && after > 0) this._enrage();
        if (this.pool <= 0 && this.form === 1) {
          // The armour is gone: it shatters and comes back as its second form. The pool is
          // refilled now so the ram that broke it does not also end the fight.
          this.form = 2;
          this.pool = this._hp(1); b.maxHp = this.pool;
          this.breaking = true; this.breakHit = { ux, uz };
          this._cancelAttack();
        }
      },

      CLASH: 1.5,
      _clash(b, ux, uz) {
        this._hideAim(); this.chain = 0; this.lungeHit = true;
        this.state = 'recover'; this.st = 2.2; this.openBonus = true;
        if (this.car) { this.cv = 0; this.cvx = -ux * 14; this.cvz = -uz * 14; this.turnCd = 3; this.wp = null; }
        else { this.vx = -ux * 14; this.vz = -uz * 14; }
        this._shardBurst(b.x + ux * (b.hitR || 4), 2.6, b.z + uz * (b.hitR || 4), 30, 26, 1.3, ux, uz, this.form === 2);
        this._rumble(0.7);
        HQVoice.say('duel_open', { prio: 2, cd: 6000 });
      },

      // ---------------------------------------------------------------- the last blow
      // The core car is nearly spent. The storm stops, the music falls away, the fifteen shards
      // gathered on the tour light up round the player, Echo says the word, and the car stalls and
      // creeps toward you: the last ram is yours, and it cannot be missed or lost.
      _lastStart() {
        const b = this.b, en = app.lang === 'en';
        this.last = { t: 0, armed: false, shards: [] };
        this._cancelAttack(); this._clearHazards();
        (this.mines || []).slice().forEach(() => this._popMine(0, false));
        app.invulnTimer = Math.max(app.invulnTimer || 0, 30);
        this._clock(false);   // the clock is held (holdsClock) and put away
        // the storm stops
        const fx = document.getElementById('duelBlizzard'); if (fx) fx.classList.add('hidden');
        this._wind(false);
        if (SoundStudio.duckMusic) SoundStudio.duckMusic(0.12, 8);
        FeelFX.flash = Math.max(FeelFX.flash, 0.35); FeelFX.flashColor.setHex(0xffffff);
        // the shards, one per city of the tour
        const geo = new THREE.OctahedronGeometry(0.2, 0);
        for (let i = 0; i < 15; i++) {
          const c = GLOBE_CITIES[i] || {};
          const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(0.5 + (i / 15) * 0.35, 0.85, 0.7), transparent: true, opacity: 0, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }));
          m.scale.set(1, 1.7, 1); m.userData.city = c.id;
          scene.add(m); this.last.shards.push(m);
        }
        b.stunTimer = 99;
        this._tip('지금이에요! 모은 조각이 전부 함께해요. 들이받아요!', 'Now! Every shard you gathered is with you. Ram it!', 4, 'hit');
        HQVoice.say('duel_last', { prio: 3, cd: 0, maxDelay: 400 });
      },
      // The last blow cannot be lost: the clock stands still for it (and is not shown).
      holdsClock() { return !!this.last; },
      _clock(show) { const el = document.getElementById('topCountdownWrap'); if (el) el.classList.toggle('duel-held', !show); },
      // Both the cinematic assist and a physical contact require a forward approach.
      // A boss moving into a parked or reversing player must not trigger the ending.
      // Driving forward is always required (never parked or reversing). After 8 s of the car
      // coming in, pointing at it or closing on it is enough, and after 16 s any forward run near
      // it lands, so the last blow cannot go on for ever with the clock held.
      canFinishRam(ux, uz, t) {
        const facing = Math.sin(app.heading) * ux + Math.cos(app.heading) * uz;
        const approach = PhysicsArena.vx * ux + PhysicsArena.vz * uz;
        if (!(app.speed > 3)) return false;
        if (t > 16) return true;
        if (t > 8) return facing > 0.2 || approach > 1.5;
        return facing > 0.5 && approach > 1.5;
      },
      _lastUpdate(b, dt) {
        const L = this.last, now = performance.now() * 0.001;
        // a light bump landed the blow: finish here if the ram's own path did not
        if (L.hit) { if (app.mode === 'driving' && b.hp <= 0 && typeof onBossBustedVictory === 'function') onBossBustedVictory(); return; }
        L.t += dt;
        app.invulnTimer = Math.max(app.invulnTimer || 0, 2);
        // the fog thins: the sky clears over the ice
        // (the sky update applies FinalDuel.fog every frame, so the duel's own fog value is what thins)
        if (this.fog) this.fog.d = Math.max(0.0012, this.fog.d - dt * 0.0008);
        const sc = RenderFX.liveScene();
        if (sc.fog && this.fog) sc.fog.density = this.fog.d;
        // shards gather round the player and turn about them
        L.shards.forEach((m, i) => {
          const k = Math.min(1, L.t / 1.4), a = now * 1.3 + (i / L.shards.length) * Math.PI * 2, r = 2.1 + Math.sin(now * 2 + i) * 0.15;
          // a ring of light over the car, coming down from the sky
          m.position.set(app.px + Math.cos(a) * r, (app.py || 0) + 2.5 + Math.sin(now * 3 + i * 0.7) * 0.18 + (1 - k) * 8, app.pz + Math.sin(a) * r);
          m.rotation.y += dt * 3; m.material.opacity = 0.95 * k;
        });
        if (!L.armed && L.t > 1.2) L.armed = true;
        // the car sputters, turns to face you and creeps in, so the ram always lands
        const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz) || 1;
        const want = Math.atan2(dx, dz);
        let dy = want - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        b.yaw += L.t > 6 ? dy : dy * Math.min(1, dt * (L.t > 2.2 ? 6 : 2));   // later it never misses
        // after a short pause it drives in to meet you head on, so the ram always lands
        const creep = L.t > 2.2 ? Math.min(L.t > 6 ? Math.max(22, Math.abs(app.speed) + 8) : 22, (L.t - 2.2) * 9) : 0;
        if (d > 4) { b.x += Math.sin(b.yaw) * creep * dt; b.z += Math.cos(b.yaw) * creep * dt; }
        b.curSpd = creep;
        // the takedown cut stages the impact itself, so a run at the car from close by is enough
        const reach = (b.hitR || 3) + (MOUNTS[app.mountId].radius || 1.25);
        if (L.armed && !L.hit && app.mode === 'driving' && d < reach + (L.t > 8 ? 9 : 7) && this.canFinishRam(-dx / d, -dz / d, L.t)) {
          this._lastRam = true; b.hp = 0; this._lastRam = false;   // the setter runs _lastHit
          if (typeof onBossBustedVictory === 'function') onBossBustedVictory();
          return;
        }
        if (this.car) {
          this.car.position.set(b.x + (Math.random() - 0.5) * 0.08, 0.04, b.z + (Math.random() - 0.5) * 0.08);
          this.car.rotation.set(0, b.yaw, Math.sin(now * 20) * 0.02);
        }
        if (Math.random() < 0.35 && typeof RoadFeel !== 'undefined' && RoadFeel.puff) RoadFeel.puff(b.x - Math.sin(b.yaw) * 2.6, 0.7, b.z - Math.cos(b.yaw) * 2.6, 0, 1.2, 0, 0xcbd5e1, 1.2, 3.5, 0.5, 1.2);
        if (L.t > 7 && !L.nudged) { L.nudged = true; this._tip('가속해서 들이받아요!', 'Speed up and ram it!', 3, 'hit'); }
      },
      _lastHit() {
        const L = this.last, b = this.b;
        if (!L || L.hit) return;
        L.hit = true;
        // light spreads from the impact; the shards fly into the core
        FeelFX.flash = 1; FeelFX.flashColor.setHex(0xffffff); FeelFX.vibrate([0, 120, 40, 200]);
        FXPool.spawnGroundKick(b.x, 0.4, b.z, 60); FXPool.spawnGroundKick(b.x, 0.4, b.z, 90);
        if (this.fog) this.fog.d = 0.0008;
        const sc = RenderFX.liveScene();
        if (sc.fog && sc.fog.density) sc.fog.density = 0.0008;
        L.shards.forEach((m, i) => { const sx = m.position.x, sz = m.position.z; FXPool.spawnBurst && FXPool.spawnBurst(sx, m.position.y, sz, 0xffffff, 6); });
        this._lastClear(true);
      },
      _lastClear(keepFlag) {
        const L = this.last;
        if (L) L.shards.forEach((m) => { if (m.parent) m.parent.remove(m); m.material.dispose(); });
        if (L && L.shards[0]) L.shards[0].geometry.dispose();
        if (L) L.shards = [];
        if (!keepFlag) { this.last = null; this._clock(true); }
      },

      _enrage() {
        const b = this.b, en = app.lang === 'en';
        this.enraged = true;
        this._cancelAttack();
        b.stunTimer = Math.max(b.stunTimer || 0, 1.1);
        FXPool.spawnGroundKick(b.x, 0.4, b.z, 30);
        FXPool.spawnGroundKick(b.x, 4, b.z, 20);
        FeelFX.flash = Math.max(FeelFX.flash, 0.4); FeelFX.flashColor.setHex(0xc4b5fd);
        FeelFX.rollTrauma = 1;
        SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX();
        HQVoice.say('duel_phase3', { prio: 2, cd: 0, maxDelay: 2500 });
        this._banner(en ? 'THE TITAN RAGES' : '타이탄이 폭주한다', en ? 'ABSOLUTE ZERO' : '절대영도', 3);
        const sc = RenderFX.liveScene();
        if (this.fog) this.fog.d = 0.0058;
        if (sc.fog && sc.fog.density != null) sc.fog.density = 0.0058;
      },

      _banner(top, main, cls) {
        let el = document.getElementById('phaseBanner');
        if (!el) { el = document.createElement('div'); el.id = 'phaseBanner'; document.body.appendChild(el); }
        el.innerHTML = `<div class="pb-top">${top}</div><div class="pb-main">${main}</div>`;
        el.className = 'pb-' + cls;
        void el.offsetWidth; el.classList.add('pb-show');
        TourScope.runEffect(el, () => el.classList.remove('pb-show'), 2400);
      },

      // ---------------------------------------------------------------- break and transform
      // A short cut: the armour bursts, the Titan drops, the ice on the floor streams back into
      // it, and it rises as the second form. The stage clock is held while this plays.
      _beginBreak() {
        const b = this.b;
        this.breaking = false;
        this._clearHazards(); this._legRest(b);
        this.so = { kind: 'break', t: 0, t0: performance.now(), step: -1, ux: this.breakHit.ux, uz: this.breakHit.uz, side: Math.random() < 0.5 ? 1 : -1 };
        app.mode = 'duelStandoff';
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0; PhysicsArena.vLat = 0; PhysicsArena.impVx = PhysicsArena.impVz = 0;
        DrivingInput.releaseThrottle();
        document.getElementById('drivingHud').classList.add('hidden');
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        this._skip = Gate.onInput(() => { if (this.so && this.so.kind === 'break' && this.so.t > 1.0 && this.so.t < 3.4) this.so.t0 = performance.now() - 3400; });
        window.addEventListener('pointerdown', this._skip);
        window.addEventListener('keydown', this._skip);
        this._hud();
      },

      _updateBreak(rawDt) {
        const so = this.so, b = this.b;
        so.t = Math.max(so.t, (performance.now() - so.t0) / 1000);
        const t = so.t, en = app.lang === 'en', d = this._dims(b), H = d.h;
        const now = performance.now() * 0.001;
        const step = t < 0.6 ? 0 : (t < 2.3 ? 1 : (t < 3.5 ? 2 : (t < 6.6 ? 3 : 4)));
        const cap = document.getElementById('duelCaption');
        const k = (a, c) => Math.min(1, Math.max(0, (t - a) / (c - a)));
        if (step !== so.step) {
          so.step = step;
          if (step === 0) {
            FeelFX.flash = Math.max(FeelFX.flash, 0.55); FeelFX.flashColor.setHex(0xffffff);
            if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_0', { gain: 0.8, rate: 0.7 });
            HQVoice.say('duel_allbroken', { prio: 2, cd: 0, maxDelay: 800 });
          } else if (step === 1) {
            // The armour bursts.
            this._retireArmour();
            for (let i = 0; i < 6; i++) this._shardBurst(b.x + (Math.random() - 0.5) * d.hw, H * (0.2 + Math.random() * 0.7), b.z + (Math.random() - 0.5) * d.hw, 22, 34, 2.2, 0, 0);
            if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, true);
            FXPool.spawnGroundKick(b.x, 0.4, b.z, 34); FXPool.spawnGroundKick(b.x, H * 0.5, b.z, 24);
            FXPool.spawnMetalDebris(b.x, H * 0.5, b.z, b.spec.primaryHex, 0xffffff, 60);
            FeelFX.flash = Math.max(FeelFX.flash, 0.85); FeelFX.flashColor.setHex(0xe0f2fe);
            FeelFX.rollTrauma = 1; FeelFX.vibrate([0, 120, 40, 160]);
            SoundStudio.playHeavyMetalCrash(1.8, false);
            if (typeof SfxBank !== 'undefined') { SfxBank.play('break_0', { gain: 1, rate: 0.6 }); SfxBank.play('lowboom_1', { gain: 0.8, rate: 0.5 }); }
            if (cap) { cap.className = 'dc-title'; cap.innerHTML = `<b style="font-size:calc(var(--play-title) * 1.3);letter-spacing:0.12em;color:#e0f2fe">${en ? 'ARMOUR SHATTERED' : '빙하 갑옷 파괴'}</b>`; }
          } else if (step === 2) {
            // It is not over: the ice streams back in.
            this.pull = { x: b.x, y: H * 0.45, z: b.z };
            if (this.sh) this.sh.parts.forEach((p) => { if (p.life > 0) p.life = Math.max(p.life, 1.3); });
            HQVoice.say('duel_phase2', { prio: 2, cd: 0, maxDelay: 800, noSub: true });
            if (cap) { cap.className = 'dc-line'; cap.textContent = en ? '"You crack my ice... Then I will become the glacier itself!"' : '"내 얼음을 깨뜨렸구나... 그렇다면 빙하 그 자체가 되어 주마!"'; }
            if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.6, rate: 0.5 });
          } else if (step === 3) {
            // The shell bursts apart and its heart comes out as a small, fast ice car.
            this.pull = null;
            for (let i = 0; i < 7; i++) this._shardBurst(b.x + (Math.random() - 0.5) * d.hw, H * (0.15 + i * 0.12), b.z + (Math.random() - 0.5) * d.hw, 20, 40, 2.4, 0, 0, true);
            FXPool.spawnGroundKick(b.x, 0.4, b.z, 44); FXPool.spawnGroundKick(b.x, 0.6, b.z, 30); FXPool.spawnGroundKick(b.x, H * 0.4, b.z, 26);
            FXPool.spawnMetalDebris(b.x, H * 0.4, b.z, 0x1e3a8a, 0xbae6fd, 70);
            FeelFX.flash = Math.max(FeelFX.flash, 0.9); FeelFX.flashColor.setHex(0xc4b5fd);
            FeelFX.rollTrauma = 1; FeelFX.vibrate([0, 200]);
            SoundStudio.playBossTransformSFX && SoundStudio.playBossTransformSFX();
            if (typeof SfxBank !== 'undefined') { SfxBank.play('lowboom_1', { gain: 1, rate: 0.45 }); SfxBank.play('glass_heavy_1', { gain: 0.9, rate: 0.6 }); }
            if (cap) { cap.className = ''; cap.textContent = ''; }
            // The heart tears out of the chest; the shell crumbles round it (see below).
            this._heartMake(b, H);
          }
        }
        // Body: shudder, drop, lie dark, then rise.
        const base = b._duelScale0 || 1;
        let sc = base, sink = 0, lean = 0, tint = 0, dead = 0, glow = 0, jit = 0;
        if (step === 0) { jit = 0.5 * k(0, 0.6); glow = 0.9 * Math.abs(Math.sin(t * 40)); }
        else if (step === 1) { const p = k(0.6, 1.1); sink = p * H * 0.16; lean = p * 0.34; dead = p; jit = 0.15 * (1 - p); }
        else if (step === 2) { const p = k(2.3, 3.5); sink = H * 0.16; lean = 0.34; dead = 1 - p * 0.5; tint = p; glow = p * p * 1.6 * (0.7 + 0.3 * Math.sin(t * 30)); jit = 0.25 * p; }
        else {
          // The shell crumbles away round the heart: it shrinks, sinks and sheds ice, then is gone.
          const p = k(3.5, 4.6), e = p * p;
          sc = base * (1 - 0.55 * e); sink = H * (0.16 + 0.5 * e); lean = 0.34 * (1 - p); tint = 1; dead = 0.6 + 0.4 * p; glow = 0.4 * (1 - p);
          if (t < 4.6 && Math.random() < 0.8) this._shard(b.x + (Math.random() - 0.5) * d.hw * 1.6, H * (0.2 + Math.random() * 0.6) * (1 - e * 0.6), b.z + (Math.random() - 0.5) * d.hw * 1.6, (Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6, 0.9 + Math.random() * 1.4, Math.random() < 0.5 ? 0x1e3a8a : 0xbae6fd, 1.4);
          if (t >= 4.6 && !so.shellGone) {
            so.shellGone = true;
            b.mesh.visible = false;
            this._shardBurst(b.x, H * 0.2, b.z, 40, 26, 2.0, 0, 0, true);
            FXPool.spawnGroundKick(b.x, 0.4, b.z, 30);
            if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_2', { gain: 0.8, rate: 0.5 });
          }
          // Shards lift off the ice and stream into the falling heart: the new body gathering.
          if (t > 4.4 && t < 5.5 && this.heart) {
            for (let n = 0; n < 3; n++) {
              const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 22, hp = this.heart.position;
              const sx = b.x + Math.cos(a) * r, sz = b.z + Math.sin(a) * r, sy = 0.5 + Math.random() * 3, T = 0.55;
              this._shard(sx, sy, sz, (hp.x - sx) / T, (hp.y - sy) / T + 4, (hp.z - sz) / T, 0.6 + Math.random() * 0.8, Math.random() < 0.5 ? 0xc4b5fd : 0xe0f2fe, T);
            }
          }
          if (t >= 5.45 && !so.carBorn) {
            so.carBorn = true;
            this._swapToCar(b);
            this._banner(en ? 'FINAL FORM' : '최종 변신', en ? 'HEART OF THE GLACIER' : '빙하의 심장', 2);
            FeelFX.flash = Math.max(FeelFX.flash, 0.9); FeelFX.flashColor.setHex(0xc4b5fd); FeelFX.vibrate([0, 160]);
            FXPool.spawnGroundKick(b.x, 0.5, b.z, 26); FXPool.spawnGroundKick(b.x, 0.5, b.z, 40);
            if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 1, rate: 0.6 });
            // The silence ends here: the battle music comes in with the second form.
            SoundStudio.silenceBgm = false; SoundStudio._ensureBgmPlaying && SoundStudio._ensureBgmPlaying();
          }
          this._heartPose(b, H, t);
        }
        if (this.car && b.mesh === this.car) {
          // The car takes shape round the heart: it unfolds from a spark, overshoots, settles and revs.
          const p = k(5.45, 6.1), el = p < 1 ? 1 - Math.pow(2, -9 * p) * Math.cos(p * 9) : 1;
          this.car.scale.setScalar(Math.max(0.05, el));
          this.car.position.set(b.x + (Math.random() - 0.5) * 0.1 * (1 - p), 0.04 + Math.max(0, Math.sin(Math.min(1, p * 1.4) * Math.PI)) * 1.2, b.z);
          this.car.rotation.set(0, b.yaw + (1 - p) * 4.5 + Math.sin(t * 30) * 0.04, 0);
          if (t > 6.0 && Math.random() < 0.6) FXPool.spawnDriftPuff(b.x - Math.sin(b.yaw) * 3, 0.3, b.z - Math.cos(b.yaw) * 3, 0xe0f2fe);
        } else if (!(step === 3 && so.shellGone)) {
          this._tint(tint, dead, glow);
          b.mesh.scale.setScalar(sc);
          if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, rawDt, now);
          b.mesh.position.set(b.x + (Math.random() - 0.5) * jit, 0.04 - sink, b.z + (Math.random() - 0.5) * jit);
          b.mesh.rotation.set(lean, b.yaw, 0);
        }
        if (this.crown && this.crown.userData.halo) this.crown.userData.halo.rotation.y += rawDt * 1.4;
        if (step === 2 && Math.random() < 0.7) {
          // Ice lifts off the arena floor towards it.
          const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 40;
          this._shard(b.x + Math.cos(a) * r, 0.4, b.z + Math.sin(a) * r, 0, 6, 0, 0.8 + Math.random() * 1.2, Math.random() < 0.5 ? 0xbae6fd : 0x818cf8, 1.3);
        }
        this._shardTick(rawDt);
        playerRoot.position.set(app.px, 0.04, app.pz);
        // Camera: from beside the racer, then close on the fallen Titan, then low under the risen one.
        const ux = so.ux, uz = so.uz, sx = -uz * so.side, sz = ux * so.side;
        const shake = (step === 1 ? 0.6 * (1 - k(0.6, 1.4)) : (step === 2 ? 0.25 * k(2.3, 3.5) : (step === 3 ? 0.8 * (1 - k(3.5, 4.4)) : 0)));
        const jx = (Math.random() - 0.5) * shake, jy = (Math.random() - 0.5) * shake;
        if (step <= 1) {
          const p = k(0, 2.3), dist = d.hw + 30 + p * 6;
          camera.fov = 48; camera.position.set(b.x + ux * dist + sx * 16 + jx, 5 + p * 2 + jy, b.z + uz * dist + sz * 16);
          camera.lookAt(b.x, H * 0.36, b.z);
        } else if (step === 2) {
          const p = k(2.3, 3.5), dist = d.hw + 22 - p * 4;
          camera.fov = 40; camera.position.set(b.x + ux * dist - sx * 12 + jx, 3.2 + jy, b.z + uz * dist - sz * 12);
          camera.lookAt(b.x, H * 0.32, b.z);
        } else if (t < 5.35 && this.heart) {
          // Following the heart out of the chest, up, and down to the ice.
          const hp = this.heart.position, p = k(3.5, 5.35), dist = d.hw + 26 - p * 8;
          camera.fov = 46; camera.position.set(b.x + ux * dist - sx * 10 + jx, 3 + p * 1.5 + jy, b.z + uz * dist - sz * 10);
          camera.lookAt(hp.x, hp.y * 0.85 + 1, hp.z);
        } else {
          // Low and close on the car that came out of the Titan.
          const p = k(5.35, 6.6), dist = 11 + p * 5;
          camera.fov = 50; camera.position.set(b.x + Math.sin(b.yaw) * dist + Math.cos(b.yaw) * 4 + jx, 1.6 + p * 1.2 + jy, b.z + Math.cos(b.yaw) * dist - Math.sin(b.yaw) * 4);
          camera.lookAt(b.x, 1.2, b.z);
        }
        // Keep the camera inside the ring of ice peaks so nothing stands in front of the lens.
        const cd = Math.hypot(camera.position.x - this.cx, camera.position.z - this.cz), cl = this.R - 12;
        if (cd > cl) {
          camera.position.x = this.cx + (camera.position.x - this.cx) / cd * cl; camera.position.z = this.cz + (camera.position.z - this.cz) / cd * cl;
          if (step === 3 && t < 5.35 && this.heart) camera.lookAt(this.heart.position.x, this.heart.position.y * 0.85 + 1, this.heart.position.z); else camera.lookAt(b.x, step === 3 ? 1.2 : H * 0.34, b.z);
        }
        camera.updateProjectionMatrix();
        if (step === 4) this._endBreak();
      },

      // The glacier's heart: a bright crystal in a violet glow. It tears out of the chest, rises,
      // then drops to the ice, where the core car forms round it.
      _heartMake(b, H) {
        if (!this.heart) {
          const g = new THREE.Group();
          const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, toneMapped: false, fog: false }));
          core.scale.y = 1.5;
          const glowM = new THREE.Mesh(new THREE.SphereGeometry(2.4, 18, 12), new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.12, 6, 40), new THREE.MeshBasicMaterial({ color: 0xe0e7ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          g.add(core, glowM, ring); g.userData = { core, glowM, ring };
          this.heart = g;
        }
        this.heart.visible = true; this.heart.scale.setScalar(0.3);
        this.heart.position.set(b.x + Math.sin(b.yaw) * this._dims(b).hd * 0.9, H * 0.55, b.z + Math.cos(b.yaw) * this._dims(b).hd * 0.9);
        cityWorldGroup.add(this.heart);
      },
      _heartPose(b, H, t) {
        const g = this.heart;
        if (!g) return;
        const k = (a, c) => Math.min(1, Math.max(0, (t - a) / (c - a)));
        const out = k(3.5, 4.3), drop = k(4.6, 5.3), into = k(5.3, 5.7);
        const fx = b.x + Math.sin(b.yaw) * this._dims(b).hd * 0.9 * (1 - out), fz = b.z + Math.cos(b.yaw) * this._dims(b).hd * 0.9 * (1 - out);
        const y = H * 0.55 + out * H * 0.25 - drop * drop * (H * 0.8 - 1.8);
        g.position.set(fx, Math.max(1.6, y), fz);
        const pulse = 1 + 0.12 * Math.sin(t * 18);
        g.scale.setScalar(Math.max(0.01, (0.3 + 0.9 * out) * pulse * (1 - into)));
        g.rotation.y += 0.08 + drop * 0.3; g.userData.ring.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.4;
        g.userData.glowM.material.opacity = 0.35 + 0.25 * Math.sin(t * 9) ** 2;
        if (into >= 1) g.visible = false;
      },

      _endBreak() {
        const so = this.so, b = this.b; this.so = null;
        window.removeEventListener('pointerdown', this._skip);
        window.removeEventListener('keydown', this._skip);
        const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        if (!this.car || b.mesh !== this.car) this._swapToCar(b);
        if (this.heart) this.heart.visible = false;
        this.car.scale.setScalar(1); this.car.rotation.set(0, b.yaw, 0); this.car.position.set(b.x, 0.04, b.z);
        this.pull = null;
        this.cv = 0; this.cvx = 0; this.cvz = 0; this.mineCd = 2.2; this.turnCd = 4.5; this.wp = null; this.state = 'flee';
        this._tip('🚗 빙하의 심장을 쫓아가 들이받아요!', '🚗 Chase the Heart and ram it!', 2.6);
        HQVoice.say('duel_core', { prio: 2, cd: 0, maxDelay: 1500 });
        b.finalPhase = 3; b.isTransformed = true;
        // Thrown clear by the blast, facing it, a moment of safety, and straight back in.
        const d = this._dims(b), out = 30;
        let px = b.x + so.ux * out, pz = b.z + so.uz * out;
        const pd = Math.hypot(px - this.cx, pz - this.cz);
        if (pd > this.R - 8) { px = this.cx + (px - this.cx) / pd * (this.R - 8); pz = this.cz + (pz - this.cz) / pd * (this.R - 8); }
        app.px = px; app.pz = pz; app.heading = Math.atan2(b.x - px, b.z - pz); app.camYaw = app.heading;
        app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0; PhysicsArena.vLat = 0;
        app.invulnTimer = Math.max(app.invulnTimer || 0, 2.0);
        PhysicsArena.bossHitCooldown = Math.max(PhysicsArena.bossHitCooldown || 0, 0.6);
        if (PhysicsArena.grind) PhysicsArena.grind = null;
        this.gap = 1.6; this.lastAtk = '';
        app.mode = 'driving';
        document.getElementById('drivingHud').classList.remove('hidden');
        this._hud();
      },

      // ---------------------------------------------------------------- the fight
      _setup(b) {
        this.cleanup(true);
        this._ramSaid = false;
        this.b = b; this.form = 1; this.state = 'stalk'; this.st = 0; this.enraged = false; this.breaking = false; this._cracks = 0; this._lastClear();
        this.landT = 0; this.landBend = 0; this.beamPulse = 0;
        b._duelScale0 = b._duelScale0 || b.mesh.scale.x || 1; b._duelR0 = b._duelR0 || b.hitR || 8.7;
        b.finalPhase = 1; b.phaseSpeedMult = 1; b.phaseWeaponMult = 1; b.breaks = {};
        this.zones = []; this.mines = []; this.vx = 0; this.vz = 0;
        if (typeof MonsterModelVault !== 'undefined') MonsterModelVault.ensure('titan_core', 30000);
        this.rams = 0; this.recoil = false; this.holdT = 0; this.counter = false; this.evadeCd = 0; this.hopCd = 0; this.gap = 1.2; this.lastAtk = ''; this.chain = 0; this.sincePounce = 2; this.pounces = 0; this.pose = { curl: 0, arm: 0, pitch: 0 };
        this._dim0 = null;
        this._ensureArena();
        this._atmosphere(true);
        this._hideMarkers(b);
        this._saveLook(b);
        this._buildArmour(b);
        this.pool = this._hp(0); b.maxHp = this.pool;
        const self = this;
        b._hpRaw = b.hp;
        Object.defineProperty(b, 'hp', {
          configurable: true,
          get() { return self.b === b ? self.pool : b._hpRaw; },
          set(v) {
            if (self.b !== b) { b._hpRaw = v; return; }
            const dmg = self.pool - v;
            if (dmg > 0) self._onDamage(dmg);
          }
        });
        this._hud();
      },

      _safe() { return app.py > 0.7 || app.superDashTimer > 0 || app.hyperWarpTimer > 0 || app.invulnTimer > 0; },
      // cause: what hit you, said in plain words so the player learns each attack. dir: the way the blow drove, when
      // it is not simply away from (x, z), as a charge or a sweeping beam.
      _hurt(hearts, x, z, cause, dir) {
        if (MountSkills.dodging()) { MountSkills.onDodged('duel'); return false; }
        if (this._safe()) return false;
        const C = this.CAUSE[cause];
        PhysicsArena.losePlayerHearts(this._bite(hearts), x, z, 0.5, true, app.lang === 'en' ? C[1] : C[0]);
        this.hurtLog = this.hurtLog || {}; this.hurtLog[cause || '?'] = (this.hurtLog[cause || '?'] || 0) + 1;
        if (!PhysicsArena.halted()) this._tip(C[2], C[3], 1.6, 'hit');
        this._struck(cause, x, z, dir);
        return true;
      },
      // What each blow does to the ride, so that every attack is felt as what it is:
      //   out: thrown, m/s; up: off the ice, m/s; keep: share of its speed left; spin: seconds it turns round;
      //   press: squeezed flat; frost: seconds the ice stays on it; vn, m: how hard and how heavy the thing that hit was.
      BLOW: {
        leap:   { out: 44, up: 10.5, keep: 0.1, spin: 0.75, press: 0.5, vn: 34, m: 6, ice: 34 },   // stamped on and squirted out from under
        charge: { out: 48, up: 9, keep: 0.1, spin: 0.75, press: 0, vn: 34, m: 6, ice: 20 },      // carried off along the charge
        ram:    { out: 40, up: 6.5, keep: 0.15, spin: 0.7, press: 0, vn: 32, m: 2.2, ice: 10 },
        beam:   { out: 26, up: 0, keep: 0.25, spin: 0, press: 0, frost: 1.5, vn: 12, m: 1, ice: 26 },   // swept aside and frozen over
        spikes: { out: 7, up: 12.5, keep: 0.5, spin: 0, press: 0, tip: -4.5, vn: 20, m: 3, ice: 18 },    // tossed up from below
        icicle: { out: 6, up: 0, keep: 0.3, spin: 0, press: 0.55, vn: 26, m: 3, ice: 26 },              // hammered down from above
        mine:   { out: 14, up: 8, keep: 0.45, spin: 0.6, press: 0, vn: 14, m: 0.8, ice: 14 }
      },
      // A charge carries you along with it, and off to the side you were on.
      _driven(yaw, b) {
        const fx = Math.sin(yaw), fz = Math.cos(yaw), s = (app.px - b.x) * fz - (app.pz - b.z) * fx >= 0 ? 0.45 : -0.45;
        return { x: fx + fz * s, z: fz - fx * s };
      },
      _struck(cause, x, z, dir) {
        const B = this.BLOW[cause], P = PhysicsArena;
        let ux = dir ? dir.x : app.px - x, uz = dir ? dir.z : app.pz - z, n = Math.hypot(ux, uz);
        if (n < 0.05) { ux = -Math.sin(app.heading); uz = -Math.cos(app.heading); n = 1; }
        ux /= n; uz /= n;
        const ride = Impact.ride(), side = ux * Math.cos(app.heading) - uz * Math.sin(app.heading);
        // the blow itself: its sound and sparks follow from what hit and how hard; then the ice that comes with it
        Impact.hit({ x: app.px - ux, y: 1.1, z: app.pz - uz, nx: ux, nz: uz, vn: B.vn, m1: ride.m, m2: B.m, a: ride.mat, b: this.form === 2 && cause === 'ram' ? 'metal' : 'stone', boost: 1.3 });
        if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_' + (B.ice % 3), { gain: 0.45, rate: 0.85, delay: 0.03 });
        this._shardBurst(app.px, 1, app.pz, B.ice, 18, 0.9, ux, uz, this.form === 2);
        if (P.halted()) return;   // the last blow: the wreck takes over from here
        app.invulnTimer = Math.max(app.invulnTimer || 0, 1.9);   // nothing else hits a ride that is still being thrown about
        P.bossHitCooldown = Math.max(P.bossHitCooldown || 0, 0.9);   // being thrown against it is no ram
        app.speed *= B.keep;
        P.impVx = ux * B.out; P.impVz = uz * B.out;
        if (B.up) { P.vy = B.up; P.grounded = false; }
        if (B.press) P.squash = B.press;
        P.suspPitchVel += B.tip || (side * side > 0.5 ? 0 : -2.5 * B.vn / 30);
        P.suspRollVel += -side * B.vn * 0.16;
        if (B.spin) { MonsterKit.spinT = MonsterKit.spinTotal = B.spin; MonsterKit.spinDir = side >= 0 ? 1 : -1; MonsterKit.spinDrift = 0; }
        if (B.frost) { MonsterKit.slowT = Math.max(MonsterKit.slowT, B.frost); this.frostT = B.frost; }
      },
      // A blow of the boss is sharp and heavy (owner, 2026-12): it sets, then goes all at once, and where it comes
      // down or tears past the ice and the racer feel its weight, hit or not.
      //   _slam: something heavy meets the ice at (x, z). The sound and dust are that collision's (Impact), the ground
      //   shakes by distance, and a racer on the ice just outside r is heaved off their line (no hurt).
      _slam(x, z, r, w) {
        const dx = app.px - x, dz = app.pz - z, d = Math.hypot(dx, dz) || 1;
        Impact.hit({ x, y: 0.3, z, nx: dx / d, nz: dz / d, vn: 14 + 22 * w, m1: 2 + 6 * w, m2: 40, a: 'stone', b: 'stone', boost: 1.2 });
        this._rumble((0.35 + 0.5 * w) * Math.max(0, 1 - d / (70 + 50 * w)));
        const reach = r * 2.2 + 6;
        if (d < reach && d > r && app.py < 0.5 && !PhysicsArena.halted()) {
          const k = (1 - (d - r) / (reach - r)) * w;
          PhysicsArena.impVx += dx / d * 9 * k; PhysicsArena.impVz += dz / d * 9 * k;
          PhysicsArena.suspPitchVel -= 1.6 * k; app.speed *= 1 - 0.12 * k;
          FeelFX.vibrate(Math.round(18 + 30 * k));
        }
      },
      //   _windPast: a charge that misses still goes by like a train: a gust from its side, a shove away from it.
      _windPast(b, reach, yaw) {
        const dx = app.px - b.x, dz = app.pz - b.z, side = dx * Math.cos(yaw) - dz * Math.sin(yaw), along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        if (this.windDone || Math.abs(along) > 6 || Math.abs(side) > reach || app.py > 2) return;
        this.windDone = true;
        const k = 1 - Math.abs(side) / reach, sg = side >= 0 ? 1 : -1;
        SoundStudio.playRushBy(1, -sg);
        PhysicsArena.impVx += Math.cos(yaw) * sg * 7 * k; PhysicsArena.impVz -= Math.sin(yaw) * sg * 7 * k;
        PhysicsArena.suspRollVel += sg * 2.2 * k;
        this._rumble(0.3 + 0.3 * k);
      },
      // The boss's own weight shakes the ground without the freeze and flash of a hit, which only a blow to the racer has.
      _rumble(k) {
        PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, k);
        FeelFX.rollTrauma = Math.min(1, Math.max(FeelFX.rollTrauma, k));
      },
      // Ice frozen onto the ride by the beam; it stays while the ride is slowed and breaks off.
      _frostTick(dt) {
        if (!(this.frostT > 0)) return;
        if (!this.frost) {
          const g = this.frost = new THREE.Group(), geo = this._coneGeo || (this._coneGeo = new THREE.ConeGeometry(1, 1, 6));
          const mat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, emissive: 0x7c9cff, emissiveIntensity: 0.4, transparent: true, opacity: 0.88, roughness: 0.1, flatShading: true });
          [[-0.9, 0.5, 1.2, 0.5, 1.7], [0.9, 0.5, 1.0, 0.55, 1.9], [-1.0, 0.5, -0.9, 0.6, 1.8], [1.0, 0.5, -1.1, 0.5, 1.5], [0, 0.6, 1.9, 0.55, 1.4], [0, 0.6, -1.9, 0.6, 1.7], [-0.4, 1.0, 0.2, 0.4, 1.5]].forEach(([x, y, z, r, h]) => {
            const m = new THREE.Mesh(geo, mat); m.scale.set(r, h, r); m.position.set(x, y + h * 0.2, z); m.rotation.set(z * 0.35, 0, -x * 0.6); g.add(m);
          });
        }
        const g = this.frost;
        if (!g.parent) cityWorldGroup.add(g);
        this.frostT -= dt;
        g.visible = this.frostT > 0;
        g.position.set(app.px, app.py, app.pz); g.rotation.y = app.heading;
        if (!g.visible) { this._shardBurst(app.px, 1.2, app.pz, 16, 10, 0.7, 0, 0); if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_1', { gain: 0.3, rate: 1.3 }); }
      },
      _frostOff() { this.frostT = 0; if (this.frost) this.frost.visible = false; },
      // The broken ice where it came down: exactly the ground that was under it, left for a few seconds.
      _scarAt(x, z, r) {
        if (!this.scar) this.scar = new THREE.Mesh(this._discGeo || (this._discGeo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), this._onIce({ color: 0x0c4a6e, map: this._tex('scar'), transparent: true, opacity: 0, depthWrite: false, fog: false }));
        const s = this.scar;
        if (!s.parent) cityWorldGroup.add(s);
        s.position.set(x, 0.11, z); s.rotation.y = Math.random() * 6.28; s.scale.setScalar(r * 1.05); s.visible = true; this.scarT = 3.5;
      },
      _scarTick(dt) {
        if (!(this.scarT > 0)) return;
        this.scarT -= dt; this.scar.material.opacity = Math.min(0.9, Math.max(0, this.scarT)); this.scar.visible = this.scarT > 0;
      },

      _say(ko, en, color) { FXPool.addFloatingText(app.lang === 'en' ? en : ko, color || '#f87171'); },

      // [ko hit text, en hit text, ko tip, en tip]: what hit you and how to avoid it next time.
      CAUSE: {
        charge: ['💥 돌진에 맞았다!', '💥 Hit by the charge!', '몸을 웅크리면 곧 돌진해요, 옆으로 비켜요', 'When it crouches, it charges: steer aside'],
        spikes: ['💥 얼음 가시에 맞았다!', '💥 Hit by ice spikes!', '얼음에 금이 가면 가시가 솟아요, 금을 피해요', 'Spikes come up where the ice cracks'],
        icicle: ['💥 고드름에 맞았다!', '💥 Hit by an icicle!', '고드름은 그림자가 진 곳에 떨어져요, 멈추지 말고 달려요', 'Icicles fall on their shadows: keep moving'],
        beam: ['💥 냉기 광선에 맞았다!', '💥 Hit by the frost beam!', '빨갛게 칠해진 곳 밖으로, 광선이 도는 반대쪽으로 달려요', 'Leave the red fan: drive against the sweep'],
        leap: ['💥 타이탄이 덮쳤다!', '💥 The Titan landed on you!', '덮치기 직전에 옆으로 굴러요 (◀◀ 또는 ▶▶)', 'Roll aside just before it lands (◀◀ or ▶▶)'],
        mine: ['💥 얼음 지뢰를 밟았다!', '💥 You hit an ice mine!', '깜빡이는 지뢰는 피해서 달려요', 'Steer round the blinking mines'],
        ram: ['💥 정면으로 들이받혔다!', '💥 Rammed head-on!', '돌아서 바퀴를 헛돌리면 곧 돌진해요', 'When it spins its wheels, it is about to charge']
      },
      // A big instruction in the middle of the screen while an attack is coming (kind: warn or hit).
      _tip(ko, en, sec, kind) {
        if (this.last && kind !== 'hit') return;   // the last blow keeps its own words on screen
        let el = document.getElementById('duelTip');
        if (!el) { el = document.createElement('div'); el.id = 'duelTip'; document.body.appendChild(el); }
        el.textContent = app.lang === 'en' ? en : ko;
        el.className = 'dt-' + (kind || 'warn');
        restartAnim(el, 'dt-on');
        TourScope.runEffect(el, () => el.classList.remove('dt-on'), (sec || 1.4) * 1000);
      },

      // Picks the next attack: never the same one twice running, the second form has more.
      _pickAttack(d, hr) {
        const f2 = this.pool < this._hp(0) * 0.7;
        // The pounce is its signature: it opens the fight and never stays away for more than two attacks.
        if (this.sincePounce >= 2) return 'leap';
        const opts = [['charge', 3], ['spikes', 1.6], ['leap', 3], ['beam', (d < hr + 70 ? 1.4 : 0.5) * (f2 ? 1.8 : 1)]];
        if (f2) opts.push(['rain', 2.6]);
        const pool = opts.filter((o) => o[0] !== this.lastAtk);
        let r = Math.random() * pool.reduce((s, o) => s + o[1], 0);
        for (const o of pool) { r -= o[1]; if (r <= 0) return o[0]; }
        return pool[0][0];
      },

      _startAttack(kind, b, d) {
        this.lastAtk = kind;
        this.sincePounce = kind === 'leap' ? 0 : (this.sincePounce || 0) + 1;
        const f2 = this.pool < this._hp(0) * 0.7;   // the second half of the Titan fight is fiercer
        if (b.life) b.life.anger = 1;
        if (kind === 'charge') {
          this.chain = f2 ? (this.enraged ? 3 : 2) : 1;
          this._startLunge(b, 0.95);
        } else if (kind === 'spikes') {
          this._castPath(f2 ? 6 : 4);
          this.state = 'cast'; this.st = 0.7;
          if (b.life) b.life.squashV += 5;
          this._say('🧊 얼음 가시!', '🧊 ICE SPIKES!', '#bae6fd'); this._tip('🧊 얼음이 갈라지는 곳을 피해요!', '🧊 Keep off the cracking ice!', 1.6);
          HQVoice.say('esc_spikes', { prio: 1, cd: 14000, maxDelay: 1200 });
        } else if (kind === 'leap') {
          this.pounces = f2 ? (this.enraged || this.pool < this._hp(0) * 0.35 ? 3 : 2) : 1;
          this._startLeap(b);
        } else if (kind === 'beam') {
          // Warning first (BEAM.warn s): light gathers at its chest with a rising whine, and the
          // ground it will sweep turns red. Then it fires and turns the beam to the left.
          this.state = 'beamAim'; this.st = this.BEAM.warn;
          this.beamYaw = Math.atan2(app.px - b.x, app.pz - b.z);
          this._beamShow(true);
          this._tip('⚡ 광선이 왼쪽으로 돌아요! 빨간 곳 밖으로!', '⚡ The beam sweeps left! Get out of the red!', 2.2);
          HQVoice.say('duel_beam', { prio: 2, cd: 12000, maxDelay: 1000 });
          this._chargeUp(this.BEAM.warn);
        } else if (kind === 'rain') {
          this._castRain(this.enraged ? 13 : 10);
          this.state = 'cast'; this.st = 0.9;
          if (b.life) b.life.squashV += 6;
          this._tip('☄️ 고드름이 떨어져요! 그림자를 피해 달려요', '☄️ Icicles! Dodge their shadows', 2.0);
          HQVoice.say('duel_rain', { prio: 2, cd: 12000, maxDelay: 1000 });
          if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.4, rate: 0.6 });
        }
      },

      _releaseAttack() {
        this._hideAim(); this._beamShow(false, true); this._fanPose(null);
        this.leap = null; this.hop = null; this.jumpY = 0;
        if (this.leapMark) { this.leapMark.visible = false; this.leapShadow.visible = false; }
        if (typeof SfxBank !== 'undefined' && SfxBank.cancel) SfxBank.cancel(this);
      },

      _cancelAttack() {
        this._releaseAttack();
        if (this.state !== 'recover') { this.state = 'recover'; this.st = 0.8; this.openBonus = false; }
      },

      // Soft round blot ('soft'), a star of cracks ('crack') or stove-in ice ('scar'), drawn once.
      _tex(kind) {
        this._texs = this._texs || {};
        if (this._texs[kind]) return this._texs[kind];
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d');
        if (kind === 'soft') {
          const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
          gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        } else if (kind === 'scar') {
          // stove-in ice: a ragged dark patch, broken into plates by wide cracks
          const rim = Array.from({ length: 30 }, () => 50 + Math.random() * 13), at = (i, r) => [64 + Math.cos(i / 30 * 6.283) * r, 64 + Math.sin(i / 30 * 6.283) * r];
          g.beginPath(); rim.forEach((r, i) => g[i ? 'lineTo' : 'moveTo'](...at(i, r))); g.closePath();
          g.fillStyle = 'rgba(255,255,255,0.42)'; g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineJoin = 'round'; g.lineWidth = 2; g.stroke();
          for (let i = 0; i < 30; i += 3) { const j = i + (Math.random() - 0.5) * 2; g.lineWidth = 1.2 + Math.random() * 2; g.beginPath(); g.moveTo(...at(j, 3)); g.lineTo(...at(j + 0.8, 24)); g.lineTo(...at(j, rim[i])); g.stroke(); }
          [22, 40].forEach((r) => { g.lineWidth = 1.4; for (let i = 0; i < 30; i += 3) if (Math.random() < 0.75) { g.beginPath(); g.moveTo(...at(i, r + Math.random() * 6)); g.lineTo(...at(i + 3, r + Math.random() * 6)); g.stroke(); } });
        } else {
          g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2.6;
          for (let i = 0; i < 10; i++) {
            let a = (i / 10) * Math.PI * 2 + Math.random() * 0.4, r = 4;
            g.beginPath(); g.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
            while (r < 58) { r += 7 + Math.random() * 8; a += (Math.random() - 0.5) * 0.55; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
            g.stroke();
          }
          const gr = g.createRadialGradient(64, 64, 0, 64, 64, 26);
          gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        }
        return (this._texs[kind] = new THREE.CanvasTexture(c));
      },
      // An attack you can see coming: an icicle dropping out of the sky with its shadow growing
      // under it (fall), or the ice cracking open as spike tips break through (spikes).
      _zone(x, z, r, t, fall) {
        const lim = this.R - 4, pd = Math.hypot(x - this.cx, z - this.cz);
        if (pd > lim) { x = this.cx + (x - this.cx) / pd * lim; z = this.cz + (z - this.cz) / pd * lim; }
        const mark = new THREE.Mesh(this._discGeo || (this._discGeo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)),
          this._onIce({ color: fall ? 0x1e293b : 0x0369a1, map: this._tex(fall ? 'soft' : 'crack'), transparent: true, opacity: 0, depthWrite: false, fog: false }));
        mark.position.set(x, 0.1, z); mark.rotation.y = Math.random() * 6.28; mark.scale.setScalar(r * (fall ? 1 : 1.15));
        cityWorldGroup.add(mark);
        const mat = new THREE.MeshStandardMaterial({ color: fall ? 0xc7d2fe : 0xbae6fd, emissive: fall ? 0x818cf8 : 0x38bdf8, emissiveIntensity: 0.45, transparent: true, opacity: 0.95, roughness: 0.1, flatShading: true });
        const geo = this._coneGeo || (this._coneGeo = new THREE.ConeGeometry(1, 1, 6));
        const w = new THREE.Group(), h = fall ? 13 : 7;
        if (fall) {
          const m = new THREE.Mesh(geo, mat); m.scale.set(r * 0.42, h, r * 0.42); m.rotation.x = Math.PI; w.add(m);
        } else {
          // a main spike and a crown of smaller ones leaning out: the whole cracked patch is dangerous
          [[0, 0, 1, 1], [0.62, 0.3, 0.55, 0.6], [0.6, 1.5, 0.5, 0.55], [0.64, 2.6, 0.55, 0.62], [0.58, 3.8, 0.48, 0.5], [0.62, 5.0, 0.52, 0.58]].forEach(([rr, a, sz, hh]) => {
            const m = new THREE.Mesh(geo, mat);
            m.scale.set(r * 0.42 * sz, h * hh, r * 0.42 * sz);
            m.position.set(Math.cos(a) * rr * r, -h * (1 - hh) / 2, Math.sin(a) * rr * r);
            m.rotation.set(Math.sin(a) * 0.35 * rr, 0, -Math.cos(a) * 0.35 * rr);
            w.add(m);
          });
        }
        w.position.set(x, fall ? h / 2 + 45 : -h / 2, z);
        cityWorldGroup.add(w);
        this.zones.push({ x, z, r, t, t0: t, ring: mark, w, mat, ice: null, h, life: 0, fall: !!fall });
      },
      // Along where the racer will be.
      _castPath(count) {
        const v = Math.max(10, Math.abs(app.speed));
        for (let i = 0; i < count; i++) {
          const t = 0.85 + i * 0.5, side = (Math.random() - 0.5) * 7;
          const aim = PhysicsArena.travelLead(v * t, side);
          this._zone(aim.x, aim.z, 4.4, 1.0 + i * 0.2, false);
        }
        if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.3, rate: 0.7 });
      },
      // On the racer, round the racer and ahead: standing still is not safe, nor is a straight line.
      _castRain(count) {
        const v = Math.max(8, Math.abs(app.speed)), h = app.heading;
        for (let i = 0; i < count; i++) {
          let x, z;
          if (i === 0) { x = app.px; z = app.pz; }
          else if (i < 5) { const a = h + (i / 4) * Math.PI * 2 + 0.6, r = 13 + Math.random() * 6; x = app.px + Math.sin(a) * r; z = app.pz + Math.cos(a) * r; }
          else { const t = 0.7 + (i - 4) * 0.45, side = (Math.random() - 0.5) * 16; ({ x, z } = PhysicsArena.travelLead(v * t, side)); }
          this._zone(x, z, 5.2, 1.15 + i * 0.16, true);
        }
      },
      _updateZones(dt) {
        for (let i = this.zones.length - 1; i >= 0; i--) {
          const k = this.zones[i];
          if (!k.ice) {
            k.t -= dt;
            const p = Math.max(0, Math.min(1, 1 - k.t / k.t0));
            if (k.fall) {
              // falls from high up, faster and faster; its shadow darkens and gathers under it
              k.w.position.y = k.h / 2 + 45 * Math.pow(Math.max(0, k.t) / k.t0, 2);
              k.w.rotation.y += dt * 3;
              k.ring.material.opacity = 0.28 + 0.5 * p * p;
              k.ring.scale.setScalar(k.r * (0.55 + 0.45 * p));
            } else {
              // the ice cracks first, then the tips push up through it, shaking
              const rise = p < 0.3 ? 0 : (p - 0.3) / 0.7, j = 0.25 * rise;
              k.w.position.set(k.x + (Math.random() - 0.5) * j, -k.h / 2 + k.h * 0.17 * rise, k.z + (Math.random() - 0.5) * j);
              k.ring.material.opacity = 0.85 * Math.min(1, p * 1.8);
              k.ring.scale.setScalar(k.r * 1.15 * (0.6 + 0.4 * Math.min(1, p * 1.5)));
              if (Math.random() < 0.4 * p) this._shard(k.x + (Math.random() - 0.5) * k.r, 0.3, k.z + (Math.random() - 0.5) * k.r, (Math.random() - 0.5) * 3, 3 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.3, 0xe0f2fe, 0.5);
            }
            if (k.t <= 0) {
              k.ice = k.w;
              if (k.fall) { k.w.position.y = k.h / 2; k.ring.visible = false; }
              this._shardBurst(k.x, 1.2, k.z, k.fall ? 9 : 6, 15, 0.8, 0, 0, this.form === 2);
              FXPool.spawnGroundKick(k.x, 0.2, k.z, k.r * 1.3);
              if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_' + (i % 3), { gain: 0.35, rate: 1.1 });
              if (!MountSkills.ghosting() && Math.hypot(app.px - k.x, app.pz - k.z) < k.r + 0.5 && this._hurt(this.HIT.spikes, k.x, k.z, k.fall ? 'icicle' : 'spikes')) {
                if (PhysicsArena.halted()) return;
                MonsterKit.slowT = Math.max(MonsterKit.slowT, 0.7);
                if (k.fall) k.w.visible = false;   // it goes to pieces on the ride
              }
              this._slam(k.x, k.z, k.r, k.fall ? 0.5 : 0.3);
            }
          } else {
            k.life += dt;
            const up = Math.min(1, k.life * 9), gone = Math.max(0, k.life - 0.9);
            k.w.position.y = k.fall ? (k.h / 2 - gone * 14) : (-k.h / 2 + up * k.h * 0.75 - gone * 10);
            k.mat.opacity = Math.max(0, 0.95 - gone * 2);
            if (!k.fall) k.ring.material.opacity = Math.max(0, 0.85 - gone * 2);
            if (k.life > 1.4) this._dropZone(i);
          }
        }
      },
      // Individual attacks borrow these reusable templates. Retire only owned
      // buffers and materials on expiry, phase transition or cancellation.
      _retireHazards(objects) {
        retireCityObjects(objects, [this._discGeo, this._coneGeo, ...Object.values(this._texs || {})]);
      },
      _dropZone(i) {
        const k = this.zones[i];
        this._retireHazards([k.w, k.ring]);
        this.zones.splice(i, 1);
      },

      // The frost beam: a thin red line while it aims, then the real thing sweeping round.
      _beamShow(on, off) {
        if (!this.beam) {
          if (!on) return;
          const L = 90, g = new THREE.Group();
          // while it aims: a ball of cold light gathering at its chest (tele)
          const tele = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          // Fired: a white-hot core, a violet sheath and a wide cold haze around it, with a scorched violet strip on the ice beneath.
          const core = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, L, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, toneMapped: false, fog: false }));
          const glow = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, L, 12, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
          const haze = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, L, 12, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6d28d9, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
          const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, L).rotateX(-Math.PI / 2), this._onIce({ color: 0x7c3aed, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
          const flare = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf5f3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          floor.position.set(0, -2.2, L / 2); core.position.z = L / 2; glow.position.z = L / 2; haze.position.z = L / 2;
          g.add(tele, core, glow, haze, floor, flare); g.userData = { tele, core, glow, haze, floor, flare, L };
          this.beam = g;
        }
        const g = this.beam, u = g.userData;
        if (off) { g.visible = false; return; }
        if (!g.parent) cityWorldGroup.add(g);
        g.visible = true;
        u.tele.visible = on; u.core.visible = u.glow.visible = u.haze.visible = u.floor.visible = u.flare.visible = !on;
      },
      _beamPose(b) {
        const g = this.beam, r0 = this._dims(b).hd * 0.8;
        g.position.set(b.x + Math.sin(this.beamYaw) * r0, 2.4, b.z + Math.cos(this.beamYaw) * r0);
        g.rotation.y = this.beamYaw;
      },

      update(b, dt) {
        if (this.b !== b) this._setup(b);
        if (this.breaking && app.mode === 'driving') { this._beginBreak(); return; }
        if (this.car && b.mesh === this.car) { this._updateCar(b, dt); return; }
        this._hideMarkers(b);
        this._hud();
        const now = performance.now() * 0.001;
        if (typeof BossLife !== 'undefined' && b.life) BossLife.animate(b, dt, now);
        b.hitR = this._contactR(b, app.px, app.pz);
        const F = this.FORMS[this.form - 1], f2 = this.form === 2, rage = this.enraged ? 1.25 : 1;
        const fighting = app.phase === 'chase';
        // First moment of the fight: the one rule, in Echo's voice.
        if (fighting && !this._ramSaid) { this._ramSaid = true; HQVoice.say('duel_ram', { prio: 2, cd: 0, maxDelay: 1500 }); }
        const ref = this._ref();
        const dxp = app.px - b.x, dzp = app.pz - b.z, d = Math.hypot(dxp, dzp) || 1;
        const hr = b.hitR;
        const toYaw = Math.atan2(dxp, dzp);
        let dy = toYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        let tvx = 0, tvz = 0, grip = 1.7;
        if (b.stunTimer > 0) b.stunTimer -= dt;
        const stunned = (b.stunTimer || 0) > 0;
        if (fighting && !stunned) {
          this.st -= dt;
          const turn = (rate) => { b.yaw += Math.max(-rate * dt, Math.min(rate * dt, dy)); };
          if (this.state === 'stalk') {
            turn(F.turn * rage);
            // No circling at arm's length (owner, 2026-12): far off it strides straight in, and bounds when you
            // run; close, it plants its feet and faces you, to be rammed, or steps out of a charge it sees coming.
            // A ram drives it back: it gives ground with a bound along the line of the blow, and you come again
            // with a run-up rather than nudging it on the spot.
            const spd = ref * F.move * rage, fwd = d > hr + 44 && !(this.holdT > 0) ? 1 : 0;
            this.holdT = Math.max(0, (this.holdT || 0) - dt);
            tvx = Math.sin(b.yaw) * fwd * spd; tvz = Math.cos(b.yaw) * fwd * spd;
            this.gap -= dt;
            this.hopCd = (this.hopCd || 0) - dt; this.evadeCd = (this.evadeCd || 0) - dt;
            if (!this.hop) {
              if (this.recoil) this._startHop(b, d, hr, 'back');
              else if (this._chargedAt(b, d, hr)) this._startHop(b, d, hr, 'aside');
              else if (this.hopCd <= 0 && d > hr + 62 && this.gap > 0.4) this._startHop(b, d, hr, 'in');
            }
            if (this.gap <= 0 && !this.hop) {
              // after a sidestep it answers at once with a charge of its own
              const kind = this.counter ? 'charge' : this._pickAttack(d, hr);
              if (this.counter || kind !== 'charge' || (d < hr + 70 && Math.abs(dy) < 0.6)) this._startAttack(kind, b, d);
              this.counter = false;
            }
          } else if (this.state === 'cast') {
            turn(F.turn * 0.6);
            if (this.st <= 0) this._toStalk(F);
          } else if (this.state === 'aim') {
            // It follows you while it coils; for the last LUNGE.set s it is set, and goes where it was looking.
            if (this.st > this.LUNGE.set) turn(F.turn * 1.6);
            else if (!this.lungeSet) { this.lungeSet = true; if (typeof SfxBank !== 'undefined') SfxBank.play('laser_0', { gain: 0.35, rate: 1.7 }); if (b.life) b.life.squashV += 9; }
            // It crouches and paws at the ice, throwing frost back: the charge is coming.
            if (b.life) b.life.squashV += dt * 30 * Math.sin(now * 14);
            if (Math.random() < 0.7) { const bk = this._dims(b).hd; this._shard(b.x - Math.sin(b.yaw) * bk + (Math.random() - 0.5) * 4, 0.4, b.z - Math.cos(b.yaw) * bk + (Math.random() - 0.5) * 4, -Math.sin(b.yaw) * 9 + (Math.random() - 0.5) * 4, 4 + Math.random() * 5, -Math.cos(b.yaw) * 9 + (Math.random() - 0.5) * 4, 0.5, 0xe0f2fe, 0.8); }
            if (this.st <= 0) {
              this.state = 'lunge'; this.st = this.LUNGE.sec; this.lungeYaw = b.yaw; this.windDone = false; this._hideAim();
              // off the mark: the ice goes from under its feet and it is at full speed at once
              this.vx = Math.sin(b.yaw) * ref * this.LUNGE.burst; this.vz = Math.cos(b.yaw) * ref * this.LUNGE.burst;
              this._slam(b.x - Math.sin(b.yaw) * hr * 0.6, b.z - Math.cos(b.yaw) * hr * 0.6, hr, 0.55);
              SoundStudio.playRushBy(1, 0);
              if (b.life) b.life.squashV -= 12;
            }
          } else if (this.state === 'lunge') {
            // fastest off the mark, easing as it runs: the same ground as before in less time
            const spd = ref * (this.LUNGE.burst - (this.LUNGE.burst - this.LUNGE.end) * (1 - Math.max(0, this.st) / this.LUNGE.sec) + (f2 ? 0.14 : 0));
            tvx = Math.sin(this.lungeYaw) * spd; tvz = Math.cos(this.lungeYaw) * spd; grip = 12;
            if (!this.lungeHit) this._windPast(b, hr + 9, this.lungeYaw);
            if ((this.trailT = (this.trailT || 0) - dt) <= 0) { this.trailT = 0.07; FXPool.spawnGroundKick(b.x - tvx * 0.05, 0.3, b.z - tvz * 0.05, 9); }
            if (Math.random() < 0.7) this._shard(b.x + (Math.random() - 0.5) * hr, 0.5, b.z + (Math.random() - 0.5) * hr, -tvx * 0.2 + (Math.random() - 0.5) * 8, 5 + Math.random() * 6, -tvz * 0.2 + (Math.random() - 0.5) * 8, 0.5 + Math.random() * 0.6, 0xe0f2fe, 0.9);
            if (!this.lungeHit && d < hr + 2.4) {
              this.lungeHit = true;
              this._hurt(this.HIT.charge, b.x, b.z, 'charge', this._driven(this.lungeYaw, b));
              if (PhysicsArena.halted()) return;
            }
            if (this.st <= 0) {
              this.chain--;
              if (this.chain > 0 && !this.lungeHit) this._startLunge(b, 0.6);
              else {
                // A miss leaves it sliding on the ice with its guard down: it digs in to stop.
                this.state = 'recover'; this.st = this.lungeHit ? 0.9 : 2.0; this.openBonus = !this.lungeHit;
                if (!this.lungeHit) this._slam(b.x + Math.sin(this.lungeYaw) * hr * 0.7, b.z + Math.cos(this.lungeYaw) * hr * 0.7, hr, 0.45);
                if (!this.lungeHit) { this._say('💫 빗나갔어요! 빈틈이에요, 지금!', '💫 MISSED! It is open, strike now!', '#fde047'); HQVoice.say('duel_open', { prio: 2, cd: 6000 }); }
              }
            }
          } else if (this.state === 'beamAim') {
            // Tracks the racer, then locks a little before it fires; the red fan shows the sweep.
            if (this.st > 0.35) { turn(F.turn * 1.4); this.beamYaw = b.yaw; }
            this._beamPose(b);
            this._fanPose(b, this.beamYaw - this.BEAM.dir * this.BEAM.lead, this.BEAM.dir * this.BEAM.sweep, 1 - Math.max(0, this.st) / this.BEAM.warn, now);
            { const tl = this.beam.userData.tele, gp = 1 - Math.max(0, this.st) / 1.0;
              tl.scale.setScalar(0.6 + gp * 2.6 + 0.25 * Math.sin(now * 30)); tl.material.opacity = 0.55 + 0.35 * Math.abs(Math.sin(now * 20));
              // the ground trembles harder the closer it is to firing
              PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.06 + 0.22 * Math.max(0, gp));
              if (Math.random() < 0.9) { const a = Math.random() * 6.28, rr = 9 + Math.random() * 6, gx = this.beam.position.x, gz = this.beam.position.z, gy = this.beam.position.y;
                this._shard(gx + Math.cos(a) * rr, gy + (Math.random() - 0.3) * 6, gz + Math.sin(a) * rr, -Math.cos(a) * rr * 2.5, 0, -Math.sin(a) * rr * 2.5, 0.35, 0xc4b5fd, 0.4); } }
            if (this.st <= 0) {
              // Fires a little to the right of where it aimed and turns left through BEAM.sweep.
              this.state = 'beam'; this.st = this.beamDur = this.BEAM.dur * (this.enraged ? 0.85 : 1);
              this.beamDir = this.BEAM.dir;
              this.beamYaw -= this.beamDir * this.BEAM.lead; this.beamHit = false;
              this._beamShow(false); this._fanPose(null);
              // It fires: a blast at its chest, a flash, and a kick through the whole screen.
              if (typeof SfxBank !== 'undefined') { SfxBank.play('laser_1', { gain: 1.0, rate: 0.3 }); SfxBank.play('lowboom_1', { gain: 0.9, rate: 0.45 }); }
              const bp = this.beam.position;
              FXPool.spawnGroundKick(bp.x, 0.4, bp.z, 22);
              this._shardBurst(bp.x, bp.y, bp.z, 30, 26, 1.1, Math.sin(this.beamYaw), Math.cos(this.beamYaw));
              this._rumble(0.6);
              // the blast kicks it back across the ice
              this.vx -= Math.sin(b.yaw) * 16; this.vz -= Math.cos(b.yaw) * 16; if (b.life) b.life.squashV += 10;
            }
          } else if (this.state === 'beam') {
            this.beamYaw += this.beamDir * (this.BEAM.sweep / (this.beamDur || this.BEAM.dur)) * dt;
            b.yaw = this.beamYaw;
            this._beamPose(b);
            const u = this.beam.userData;
            u.glow.scale.set(1 + 0.25 * Math.sin(now * 40), 1 + 0.25 * Math.cos(now * 33), 1);
            u.haze.scale.set(1 + 0.15 * Math.sin(now * 23), 1 + 0.15 * Math.cos(now * 29), 1);
            u.core.scale.set(1 + 0.18 * Math.sin(now * 61), 1 + 0.18 * Math.sin(now * 61), 1);
            u.flare.scale.setScalar(3.2 + 0.9 * Math.abs(Math.sin(now * 25)));
            // The ice erupts all along the beam: bursts of frost where it passes.
            this.beamPulse = (this.beamPulse || 0) - dt;
            if (this.beamPulse <= 0) {
              this.beamPulse = 0.07;
              const r = 10 + Math.random() * (u.L - 14), ex = b.x + Math.sin(this.beamYaw) * r, ez = b.z + Math.cos(this.beamYaw) * r;
              for (let i = 0; i < 3; i++) this._shard(ex + (Math.random() - 0.5) * 3, 0.5, ez + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8, 10 + Math.random() * 10, (Math.random() - 0.5) * 8, 0.8 + Math.random() * 0.7, 0xddd6fe, 0.9);
            }
            let off = toYaw - this.beamYaw; while (off > Math.PI) off -= Math.PI * 2; while (off < -Math.PI) off += Math.PI * 2;
            if (!this.beamHit && d > hr * 0.5 && d < u.L && Math.abs(off) < Math.atan2(3.4, d) && app.py < 3) {
              if (this._hurt(this.HIT.beam, b.x, b.z, 'beam', { x: Math.cos(this.beamYaw) * this.beamDir, z: -Math.sin(this.beamYaw) * this.beamDir })) {
                this.beamHit = true;
                if (PhysicsArena.halted()) return;
                if (typeof ScreenFlash !== 'undefined') ScreenFlash.set(0.22, '#a78bfa');
                FXPool.spawnGroundKick(app.px, 0.4, app.pz, 12);
              }
              if (PhysicsArena.halted()) return;
            }
            if (Math.random() < 0.8) { const r = 12 + Math.random() * 70; this._shard(b.x + Math.sin(this.beamYaw) * r, 0.5, b.z + Math.cos(this.beamYaw) * r, (Math.random() - 0.5) * 10, 6 + Math.random() * 8, (Math.random() - 0.5) * 10, 0.5 + Math.random() * 0.5, 0xc4b5fd, 0.8); }
            PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.32);
            if (this.st <= 0) {
              // Spent: it has to gather itself.
              this._beamShow(false, true);
              this.state = 'recover'; this.st = 1.6; this.openBonus = true;
              this._say('💫 숨을 고르고 있어요! 지금 들이받아요', '💫 It is spent! Ram it now', '#fde047');
              HQVoice.say('duel_spent', { prio: 2, cd: 6000, maxDelay: 800 });
            }
          } else if (this.state === 'leapAim' || this.state === 'leapAir') {
            this._updateLeap(b, dt, now);
          } else if (this.state === 'recover') {
            if (this.st <= 0) this._toStalk(F);
          }
        }
        if (!this._advanceHazards(dt, 'zones')) return;
        (this._iceU || []).forEach((u) => { u.uTime.value = performance.now() * 0.001; });
        this._shardTick(dt); this._frostTick(dt); this._scarTick(dt);
        if (this.crown && this.crown.userData.halo) this.crown.userData.halo.rotation.y += dt * (this.enraged ? 2.6 : 1.2);
        if (f2 && this._orig) {
          // The second form breathes light; when enraged it flickers.
          const g = 0.3 + 0.06 * Math.sin(now * 3) + (this.enraged ? 0.3 * Math.abs(Math.sin(now * 11)) : 0) + (this.state === 'recover' && this.openBonus ? 0.35 : 0);
          this._orig.forEach((r) => { if (r.m.emissive && !(FeelFX.bossFlashT > 0)) r.m.emissiveIntensity = g; });
          if (this.enraged && Math.random() < 0.25) this._shard(b.x + (Math.random() - 0.5) * hr * 2, 0.4, b.z + (Math.random() - 0.5) * hr * 2, 0, 9 + Math.random() * 8, 0, 0.5, 0xc4b5fd, 0.9);
        }
        // It slides too: its feet do not bite the ice at once, least of all after a charge.
        const kk = followK(grip, dt);
        this.vx += (tvx - this.vx) * kk; this.vz += (tvz - this.vz) * kk;
        b.knockVx = (b.knockVx || 0) * Math.exp(-3 * dt); b.knockVz = (b.knockVz || 0) * Math.exp(-3 * dt);
        b.x += (this.vx + b.knockVx * 0.3) * dt; b.z += (this.vz + b.knockVz * 0.3) * dt;
        this.jumpY = this._updateHop(b, dt, stunned);
        if (this.leap && this.state === 'leapAir') this.jumpY = this.leap.y || 0;
        // The arena wall uses a fixed radius (the body's largest half-size). The contact radius
        // changes as the Titan turns, and using it here pushed the body up to 4.6 m in one frame.
        const dm = this._dims(b), wallR = Math.max(dm.hw * 0.82, dm.hd * 1.05);
        const bd = Math.hypot(b.x - this.cx, b.z - this.cz), lim = this.R - wallR - 4;
        if (bd > lim) {
          b.x = this.cx + (b.x - this.cx) / bd * lim; b.z = this.cz + (b.z - this.cz) / bd * lim;
          if (Math.hypot(this.vx, this.vz) > 25) { this._shardBurst(b.x, 3, b.z, 14, 18, 1.2, 0, 0); FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.4); SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(1.0, false); }
          this.vx *= 0.2; this.vz *= 0.2;
        }
        b.curSpd = Math.hypot(this.vx, this.vz);
        b.mesh.position.set(b.x, 0.04, b.z); b.mesh.rotation.y = b.yaw;
        this._legTick(b, dt, b.curSpd, this.state === 'aim' || this.state === 'leapAim' || !!(this.hop && this.hop.t < this.hop.crouch));
        this._crouchPose(b, dt);
        b.mesh.position.y += this.jumpY || 0;
        this._bodyPose(b, dt);
        this._fence();
        if (d < 40) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.12 * (1 - d / 40) * (b.curSpd > 5 ? 1 : 0.4));
      },

      // ---------------------------------------------------------------- moves before the change
      // Two bounds, both off the ice and back with a thump (about 15 m/s; never a teleport). Only the walker.
      //   closing in: when the racer keeps away, a jump of about 5 m high, `reach` m towards them;
      //   a sidestep: low and quick, out of the line of a racer charging at it (EVADE).
      HOP: { every: [1.2, 2.0], crouch: 0.18, air: 0.72, high: 5, reach: 16 },
      // every: seconds between sidesteps; a dash is too quick for it, and the first ram is never dodged.
      EVADE: { every: [6.5, 8.5], crouch: 0.12, air: 0.46, high: 2.2, speed: 14, from: 0.45, to: 1.3 },
      // The racer is coming straight at it, fast, and will be there in about a second.
      _chargedAt(b, d, hr) {
        const E = this.EVADE;
        if (this.form !== 1 || this.car || this.evadeCd > 0 || !(this.rams > 0) || app.superDashTimer > 0 || app.hyperWarpTimer > 0) return false;
        const closing = (PhysicsArena.vx * (b.x - app.px) + PhysicsArena.vz * (b.z - app.pz)) / d, eta = (d - hr) / Math.max(1, closing);
        return closing > E.speed && closing > Math.abs(app.speed) * 0.85 && eta > E.from && eta < E.to;
      },
      _startHop(b, d, hr, way) {
        if (this.form !== 1 || this.car) return;
        const H = this.HOP, E = this.EVADE, ux = (b.x - app.px) / d, uz = (b.z - app.pz) / d, quick = way !== 'in';
        const lim = this.R - 24, fit = (x, z) => { const r = Math.hypot(x - this.cx, z - this.cz); return r > lim ? [this.cx + (x - this.cx) / r * lim, this.cz + (z - this.cz) / r * lim] : [x, z]; };
        // across the racer's line, to the side with more of the rink
        const aside = () => {
          const room = (this.cx - b.x) * uz - (this.cz - b.z) * ux, side = Math.abs(room) < 12 ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(room), far = this._dims(b).hw + 10;
          return fit(b.x + uz * side * far, b.z - ux * side * far);
        };
        let to;
        if (way === 'back') {
          // away from the racer, to about 42 m off; with its back to the wall, out to the side instead
          this.recoil = false; this.holdT = 1.1;
          const step = Math.max(10, Math.min(30, hr + 42 - d));
          to = fit(b.x + ux * step, b.z + uz * step);
          if (Math.hypot(to[0] - b.x, to[1] - b.z) < 9) to = aside();
        } else if (way === 'aside') {
          to = aside();
          this.evadeCd = (E.every[0] + Math.random() * (E.every[1] - E.every[0])) * (this.enraged ? 0.7 : 1);
        } else {
          const step = Math.min(H.reach, d - hr - 40);
          to = fit(b.x - ux * step, b.z - uz * step);
          this.hopCd = H.every[0] + Math.random() * (H.every[1] - H.every[0]);
        }
        this.hop = { t: 0, crouch: quick ? E.crouch : H.crouch, dur: quick ? E.air : H.air, x0: b.x, z0: b.z, x1: to[0], z1: to[1], high: quick ? E.high : H.high * (0.8 + Math.random() * 0.4), aside: way === 'aside' };
        if (b.life) b.life.squashV += 6;
      },
      // Moves the body along the hop and returns its height; lands with a thump.
      _updateHop(b, dt, stunned) {
        const h = this.hop;
        if (!h) return 0;
        if (stunned || (this.state !== 'stalk')) { this.hop = null; return 0; }
        h.t += dt;
        if (h.t < h.crouch) { h.x0 = b.x; h.z0 = b.z; return 0; }
        const k = Math.min(1, (h.t - h.crouch) / h.dur);
        b.x = h.x0 + (h.x1 - h.x0) * k; b.z = h.z0 + (h.z1 - h.z0) * k;
        this.vx = (h.x1 - h.x0) / h.dur; this.vz = (h.z1 - h.z0) / h.dur;
        b.yaw += Math.max(-4 * dt, Math.min(4 * dt, Math.atan2(Math.sin(Math.atan2(app.px - b.x, app.pz - b.z) - b.yaw), Math.cos(Math.atan2(app.px - b.x, app.pz - b.z) - b.yaw))));
        if (k >= 1) {
          this.hop = null; this.vx *= 0.25; this.vz *= 0.25;
          if (h.aside) { this.counter = true; this.gap = Math.min(this.gap, 0.3); }
          if (b.life) b.life.squashV += 8;
          this.landT = this.CROUCH.land * 0.7; this.landBend = 0.55;
          FXPool.spawnGroundKick(b.x, 0.3, b.z, 9);
          this._shardBurst(b.x, 0.8, b.z, 10, 10, 0.8, 0, 0);
          const pd = Math.hypot(app.px - b.x, app.pz - b.z);
          if (pd < 80) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.25 * (1 - pd / 80));
          if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.45, rate: 0.9 });
          return 0;
        }
        return Math.sin(k * Math.PI) * h.high;
      },

      // The pounce: it coils right down, arms swept back, with a red circle under you that follows;
      // then it bursts off the ice, hangs over you for a beat with its arms up, and dives on the
      // circle. Out of the circle, in the air or in a roll you are clear. `again` is the short coil
      // between the pounces of one attack.
      LEAP: { crouch: 0.8, again: 0.42, air: 0.86, lock: 0.45, high: 9, r: 12, dive: 0.68 },
      // Height and way along the ground at k of the flight (both 0 to 1): up in the first third, a
      // short hang short of the target (in full view), then a dive onto it, faster and faster.
      _pounceAt(k) {
        const D = this.LEAP.dive, up = Math.min(1, k / 0.34), down = Math.max(0, (k - D) / (1 - D));
        return { y: (1 - (1 - up) * (1 - up)) * (1 - down * down * down), way: k < D ? 0.6 * Math.sin(k / D * Math.PI / 2) : 0.6 + 0.4 * down * down };
      },
      _startLeap(b, again) {
        const P = this.LEAP;
        if (!this.leapMark) {
          this.leapMark = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), this._onIce({ color: 0xef4444, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
          this.leapShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), this._onIce({ color: 0x0b1235, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        }
        [this.leapMark, this.leapShadow].forEach((m) => { if (!m.parent) cityWorldGroup.add(m); m.visible = true; });
        this.leapMark.scale.setScalar(P.r); this.leapShadow.scale.setScalar(0.1);
        this.state = 'leapAim'; this.st = again ? P.again : P.crouch;
        this.leapMark.material.color.setHex(0xef4444);
        this.leap = { t: 0, coil: this.st, x0: b.x, z0: b.z, x1: app.px, z1: app.pz, y: 0, locked: false };
        this._leapAimAt(1);
        if (b.life) b.life.squashV += 9;
        this._tip(again ? '⤴ 또 덮쳐요! 굴러요!' : '⤴ 웅크렸다가 덮쳐요! 빨간 원 밖으로!', again ? '⤴ Again! Roll!' : '⤴ It is about to pounce! Out of the red circle!', again ? 0.9 : 1.6);
        if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_0', { gain: 0.7, rate: 0.5 });
      },
      // The circle follows where you will be when it lands, until it locks.
      _leapAimAt(k) {
        const L = this.leap, P = this.LEAP;
        const tLeft = (this.state === 'leapAim' ? Math.max(0, this.st) : 0) + P.air * (1 - (L.k || 0));
        const v = Math.abs(app.speed);
        let { x: tx, z: tz } = PhysicsArena.travelLead(v * tLeft);
        const r = Math.hypot(tx - this.cx, tz - this.cz), lim = this.R - 14;
        if (r > lim) { tx = this.cx + (tx - this.cx) / r * lim; tz = this.cz + (tz - this.cz) / r * lim; }
        L.x1 += (tx - L.x1) * k; L.z1 += (tz - L.z1) * k;
        this.leapMark.position.set(L.x1, 0.18, L.z1); this.leapShadow.position.set(L.x1, 0.16, L.z1);
      },
      _updateLeap(b, dt, now) {
        const L = this.leap, P = this.LEAP;
        if (!L) { this.state = 'recover'; this.st = 0.5; return; }
        if (this.state === 'leapAim') {
          // sinks on both legs, frost blowing off it
          if (b.life) b.life.squashV += dt * 26 * Math.sin(now * 16);
          if (Math.random() < 0.8) { const a = Math.random() * 6.28, rr = 9 + Math.random() * 9; this._shard(b.x + Math.cos(a) * rr, 0.4, b.z + Math.sin(a) * rr, -Math.cos(a) * rr * 1.6, 3 + Math.random() * 5, -Math.sin(a) * rr * 1.6, 0.6, 0xe0f2fe, 0.5); }   // the frost is drawn in under it
          PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.22 * (1 - Math.max(0, this.st) / L.coil));
          this._leapAimAt(followK(6, dt));
          this.leapMark.material.opacity = 0.5 + 0.4 * Math.abs(Math.sin(now * 14));
          if (this.st <= 0) {
            this.state = 'leapAir'; L.t = 0; L.k = 0; L.x0 = b.x; L.z0 = b.z;
            // pushes off: the ice cracks out from under its feet
            this._shardBurst(b.x, 0.8, b.z, 40, 28, 1.4, 0, 0);
            FXPool.spawnGroundKick(b.x, 0.3, b.z, 24); FXPool.spawnGroundKick(b.x, 0.5, b.z, 14);
            this._rumble(0.45);
            if (b.life) b.life.squashV -= 10;   // springs out long
            if (typeof SfxBank !== 'undefined') { SfxBank.play('lowboom_1', { gain: 0.9, rate: 0.75 }); SfxBank.play('break_0', { gain: 0.6, rate: 1.1 }); }
          }
          return;
        }
        L.t += dt; L.k = Math.min(1, L.t / P.air);
        if (P.air * (1 - L.k) > P.lock) this._leapAimAt(followK(6, dt));
        else if (!L.locked) { L.locked = true; this.leapMark.material.color.setHex(0xff2d2d); }
        const at = this._pounceAt(L.k);
        if (!L.dived && L.k >= P.dive) { L.dived = true; SoundStudio.playRushBy(1, 0); if (typeof SfxBank !== 'undefined') SfxBank.play('laser_1', { gain: 0.3, rate: 0.55 }); }
        b.x = L.x0 + (L.x1 - L.x0) * at.way; b.z = L.z0 + (L.z1 - L.z0) * at.way;
        this.vx = this.vz = 0;
        b.yaw = Math.atan2(L.x1 - L.x0, L.z1 - L.z0) || b.yaw;
        L.y = at.y * P.high;
        this.leapMark.material.opacity = 0.55 + 0.4 * Math.abs(Math.sin(now * 18));
        this.leapShadow.material.opacity = 0.15 + 0.45 * L.k; this.leapShadow.scale.setScalar(P.r * (0.3 + 0.7 * L.k));
        if (L.k >= 1) {
          L.y = 0; this.leap = null;
          this.leapMark.visible = false; this.leapShadow.visible = false;
          if (b.life) b.life.squashV += 12;
          // The landing: knees buckle, the ice bursts up at the edge of what it came down on, and stays
          // broken there. The ground shakes; the freeze and the flash are kept for a racer who was under it.
          this.landT = this.CROUCH.land; this.landBend = 1;
          this._shardBurst(b.x, 1, b.z, 60, 34, 1.6, 0, 0);
          for (let i = 0; i < 18; i++) {
            const a = i / 18 * Math.PI * 2, rr = this.LEAP.r * (0.75 + Math.random() * 0.35);
            this._shard(b.x + Math.sin(a) * rr, 0.4, b.z + Math.cos(a) * rr, Math.sin(a) * 9, 14 + Math.random() * 10, Math.cos(a) * 9, 1.4 + Math.random() * 0.9, 0xe0f2fe, 1.1);
          }
          // slabs of the sheet thrown up round it
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2, rr = this.LEAP.r * (0.5 + Math.random() * 0.6);
            this._shard(b.x + Math.sin(a) * rr, 0.6, b.z + Math.cos(a) * rr, Math.sin(a) * 14, 20 + Math.random() * 12, Math.cos(a) * 14, 2.2 + Math.random() * 1.2, 0xcfe8ff, 1.5);
          }
          FXPool.spawnGroundKick(b.x, 0.4, b.z, 30);
          const pd = Math.hypot(app.px - b.x, app.pz - b.z);
          this._slam(b.x, b.z, P.r, 1);
          this._scarAt(b.x, b.z, P.r);
          if (typeof SfxBank !== 'undefined') { SfxBank.play('lowboom_1', { gain: 1.0, rate: 0.42 }); SfxBank.play('lowboom_0', { gain: 0.8, rate: 0.6 }); }
          // Down on the racer: no ram is counted for the body that just fell on them.
          PhysicsArena.bossHitCooldown = Math.max(PhysicsArena.bossHitCooldown || 0, 0.5);
          const hit = pd < P.r + (MOUNTS[app.mountId].radius || 1.2) && this._hurt(this.HIT.leap, b.x, b.z, 'leap');
          if (PhysicsArena.halted()) return;
          // The second half of the fight does not stop at one: it coils and springs again at once.
          this.pounces = hit ? 0 : (this.pounces || 1) - 1;
          if (this.pounces > 0) { this._startLeap(b, true); return; }
          // Spent: a moment with its guard down.
          this.state = 'recover'; this.st = hit ? 0.9 : 2.1; this.openBonus = true;
        }
      },

      // The frost beam's warning: a red fan on the ice over the arc it will sweep. Built once for
      // BEAM.sweep; turned to start at a0 (a yaw) and flipped for a sweep to the other side.
      BEAM: { warn: 1.4, dur: 1.8, sweep: 1.5, lead: 0.4, dir: -1 },
      _fanPose(b, a0, span, grow, now) {
        if (!b) { if (this.beamFan) this.beamFan.visible = false; return; }
        if (!this.beamFan) {
          const L = 90;
          this.beamFan = new THREE.Mesh(new THREE.CircleGeometry(L, 40, -Math.PI / 2, this.BEAM.sweep).rotateX(-Math.PI / 2), this._onIce({ color: 0xef4444, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        }
        const f = this.beamFan;
        if (!f.parent) cityWorldGroup.add(f);
        f.visible = true;
        f.position.set(b.x, 0.15, b.z);
        // the fan covers yaws [0, sweep] before turning; a negative span sweeps the other way
        f.rotation.set(0, span >= 0 ? a0 : a0 + span, 0);
        f.material.opacity = (0.12 + 0.2 * grow) * (0.75 + 0.25 * Math.abs(Math.sin(now * 12)));
      },
      // A rising whine while the beam gathers: the sound that says it is about to fire.
      _chargeUp(sec) {
        const ss = SoundStudio;
        if (!ss || !ss.ready || ss.muted || !ss.sfxOn || !ss.ctx) return;
        SfxBank.cancel(this);
        const ctx = ss.ctx, t = ctx.currentTime;
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth'; o2.type = 'square';
        o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(980, t + sec);
        o2.frequency.setValueAtTime(116, t); o2.frequency.exponentialRampToValueAtTime(1040, t + sec);
        f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5200, t + sec); f.Q.value = 6;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + sec * 0.8); g.gain.exponentialRampToValueAtTime(0.0005, t + sec + 0.12);
        o.connect(f); o2.connect(f); f.connect(g).connect(ss.sfxGain);
        o.start(t); o2.start(t); o.stop(t + sec + 0.15); o2.stop(t + sec + 0.15);
        SfxBank.track(o, t, this, true); SfxBank.track(o2, t, this, true);
      },

      // ---------------------------------------------------------------- legs
      // The Titan is one sculpted mesh with no rig. Its legs are bent in the vertex shader: every
      // vertex below the hip turns round the hip (and below the knee round the knee), left and
      // right legs in opposite phase, so it strides when it moves and stamps before a charge.
      _legRig(b) {
        if (b._legRig !== undefined) return b._legRig;
        let best = null;
        b.mesh.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position && (!best || o.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = o; });
        if (!best || best.geometry.attributes.position.count < 3000) return (b._legRig = null);
        best.geometry.computeBoundingBox();
        const bb = best.geometry.boundingBox, H = bb.max.y - bb.min.y;
        const U = {
          uLeg: { value: new THREE.Vector4() },
          uLegP: { value: new THREE.Vector4(bb.min.y + H * 0.29, bb.min.y + H * 0.15, (bb.min.z + bb.max.z) / 2, H) },
          uLegX: { value: (bb.min.x + bb.max.x) / 2 },
          uBody: { value: new THREE.Vector2() }   // x: the trunk curls forward, y: the arms swing (minus is forward and up)
        };
        const head = `uniform vec4 uLeg; uniform vec4 uLegP; uniform float uLegX; uniform vec2 uBody;
          vec2 legRot(vec2 p, vec2 c, float a) { p -= c; float cs = cos(a), sn = sin(a); return vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) + c; }
          vec2 legAng(vec3 p) {
            float side = smoothstep(uLegX - 0.03 * uLegP.w, uLegX + 0.03 * uLegP.w, p.x);
            float hipW = smoothstep(uLegP.x + 0.05 * uLegP.w, uLegP.x - 0.04 * uLegP.w, p.y);
            float kneeW = smoothstep(uLegP.y + 0.03 * uLegP.w, uLegP.y - 0.03 * uLegP.w, p.y);
            return vec2(mix(uLeg.x, uLeg.y, side) * hipW, mix(uLeg.z, uLeg.w, side) * kneeW);
          }
          // The trunk bends more the higher up; the arms (outside the trunk, hand to shoulder) turn round the shoulder.
          vec2 bodyAng(vec3 p) {
            float h = (p.y - uLegP.x) / uLegP.w + 0.29;
            float gap = 0.186 - 0.066 * clamp((h - 0.5) / 0.12, 0.0, 1.0);   // the open air between arm and trunk in the sculpt
            float arm = smoothstep(gap - 0.008, gap + 0.008, abs(p.x - uLegX) / uLegP.w) * smoothstep(0.295, 0.315, h) * (1.0 - smoothstep(0.62, 0.78, h));
            return vec2(uBody.x * smoothstep(0.27, 0.62, h), uBody.y * arm);
          }
`;
        const patch = (sh) => {
          Object.assign(sh.uniforms, U);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + head);
          if (sh.vertexShader.indexOf('#include <beginnormal_vertex>') >= 0) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec2 la = legAng(position); objectNormal.yz = legRot(objectNormal.yz, vec2(0.0), la.x + la.y); vec2 ba = bodyAng(position); objectNormal.yz = legRot(objectNormal.yz, vec2(0.0), ba.x + ba.y); }');
          sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec2 la = legAng(position); transformed.yz = legRot(transformed.yz, uLegP.yz, la.y); transformed.yz = legRot(transformed.yz, uLegP.xz, la.x); vec2 ba = bodyAng(position); transformed.yz = legRot(transformed.yz, vec2(uLegP.x + 0.41 * uLegP.w, uLegP.z), ba.y); transformed.yz = legRot(transformed.yz, uLegP.xz, ba.x); }');
        };
        const m = best.material;
        m.onBeforeCompile = patch; m.customProgramCacheKey = () => 'titanLegs'; m.needsUpdate = true;
        const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        dm.onBeforeCompile = patch; dm.customProgramCacheKey = () => 'titanLegsDepth';
        best.customDepthMaterial = dm;
        return (b._legRig = { mesh: best, U, ph: 0, amp: 0, lift: H * 0.29, lastS: 0 });
      },
      _legTick(b, dt, spd, stomp) {
        const R = this._legRig(b);
        if (!R) return;
        const run = Math.min(1, spd / 24);
        const want = stomp ? 0.32 : (spd > 1.5 ? 0.14 + 0.34 * run : 0);
        R.amp += (want - R.amp) * followK(5, dt);
        R.ph += dt * (stomp ? 9 : 2.4 + spd * 0.2);
        const sn = Math.sin(R.ph), cs = Math.cos(R.ph), A = R.amp;
        // forward is +Z: a negative hip angle swings the foot forward; the swinging leg bends its knee
        R.U.uLeg.value.set(-sn * A, sn * A, Math.max(0, cs) * A * 1.4, Math.max(0, -cs) * A * 1.4);
        // keep the standing foot on the ice
        const ws = new THREE.Vector3().setFromMatrixScale(R.mesh.matrixWorld).y;
        b.mesh.position.y -= R.lift * (1 - Math.cos(sn * A)) * ws * 0.9;
        // footfalls
        if (A > 0.12 && Math.sign(sn) !== Math.sign(R.lastS) && R.lastS !== 0) {
          const dmn = this._dims(b), side = sn > 0 ? 1 : -1;
          const fx = b.x + Math.cos(b.yaw) * dmn.hw * 0.35 * side, fz = b.z - Math.sin(b.yaw) * dmn.hw * 0.35 * side;
          FXPool.spawnGroundKick(fx, 0.2, fz, 4 + A * 6);
          for (let i = 0; i < 4; i++) this._shard(fx + (Math.random() - 0.5) * 3, 0.3, fz + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6, 3 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.4, 0xe0f2fe, 0.6);
          const pd = Math.hypot(app.px - b.x, app.pz - b.z);
          if (pd < 70) PhysicsArena.camTrauma = Math.max(PhysicsArena.camTrauma || 0, 0.12 * A * (1 - pd / 70) * 4);
          if (typeof SfxBank !== 'undefined' && pd < 90) SfxBank.play('lowboom_1', { gain: 0.25 * (1 - pd / 90), rate: 1.3 });
        }
        R.lastS = sn;
      },
      _legRest(b) { const R = b && b._legRig; if (R) { R.amp = 0; R.U.uLeg.value.set(0, 0, 0, 0); R.U.uBody.value.set(0, 0); } this.pose = { curl: 0, arm: 0, pitch: 0 }; },
      // Knees on top of the walk: it sinks deep on both legs before a jump, tucks them in the air
      // and takes the landing on bent knees. c: how deep it squats (0..1), tuck: legs drawn up in
      // the air (0..1). A squat lowers the body by what the bent legs no longer reach.
      // What the whole body does: trunk curl, arm swing, and the pitch of the body in the air.
      POSE: {
        coil: [0.95, 1.0, 0], launch: [-0.25, -2.2, -0.22], hang: [0.1, -2.4, 0.1], dive: [0.5, -1.5, 0.5], land: [0.8, -0.9, 0],
        aim: [0.7, 0.9, 0], lunge: [0.55, -1.4, 0.12], beam: [-0.15, 0.7, 0], hop: [0.25, -0.8, 0], rest: [0, 0, 0]
      },
      _poseNow() {
        const s = this.state, L = this.leap;
        if (s === 'leapAim') return ['coil', 9];
        if (s === 'leapAir' && L) return L.k < 0.3 ? ['launch', 22] : (L.k < 0.6 ? ['hang', 14] : ['dive', 20]);
        if (this.landT > 0 && (this.landBend || 0) >= 1) return ['land', 24];
        if (s === 'aim') return ['aim', 8];
        if (s === 'lunge') return ['lunge', 14];
        if (s === 'beamAim' || s === 'beam') return ['beam', 5];
        if (this.hop) return this.hop.t < this.hop.crouch ? ['coil', 10] : ['hop', 12];
        return ['rest', 5];
      },
      _bodyPose(b, dt) {
        const p = this.pose || (this.pose = { curl: 0, arm: 0, pitch: 0 });
        const [name, rate] = this._poseNow(), t = this.POSE[name], k = followK(rate, dt);
        p.curl += (t[0] - p.curl) * k; p.arm += (t[1] - p.arm) * k; p.pitch += (t[2] - p.pitch) * k;
        b.mesh.rotation.x = p.pitch;
        const R = this._legRig(b);
        if (R) R.U.uBody.value.set(p.curl, p.arm);
        // The ice slabs are pieces of their own: they ride on the bent body.
        (this.armour || []).forEach((a) => {
          if (a.gone || !a.p0 || !R) return;
          const c = p.curl * Math.max(0, Math.min(1, (a.hy - 0.27) / 0.35)), r = a.side ? p.arm : 0;
          const turn = (y, z, cy, q) => [cy + (y - cy) * Math.cos(q) - z * Math.sin(q), (y - cy) * Math.sin(q) + z * Math.cos(q)];
          let [y, z] = turn(a.p0.y, a.p0.z, a.h * 0.7, r); [y, z] = turn(y, z, a.h * 0.29, c);
          a.m.position.set(a.p0.x, y, z);
          a.m.quaternion.setFromAxisAngle(a.axis, c + r).multiply(a.q0);
        });
      },
      CROUCH: { hip: -0.85, knee: 1.75, drop: 0.36, tuckHip: -1.15, tuckKnee: 2.0, land: 0.5 },
      _crouchPose(b, dt) {
        const R = this._legRig(b), C = this.CROUCH;
        if (this.landT > 0) this.landT = Math.max(0, this.landT - dt);
        let c = 0, tuck = 0;
        const L = this.leap, h = this.hop;
        if (this.state === 'leapAim') { const k = Math.min(1, 1.6 * (1 - Math.max(0, this.st) / (L ? L.coil : this.LEAP.crouch))); c = k * k * (3 - 2 * k); }
        else if (L && this.state === 'leapAir') { const k = L.k || 0; tuck = k < 0.22 ? 0 : (k < 0.62 ? Math.min(1, (k - 0.22) * 6) : Math.max(0, 1 - (k - 0.62) / 0.2)); }   // legs long as it springs, tucked in the hang, down for the landing
        else if (h && h.t < h.crouch) c = 0.55 * h.t / h.crouch;
        else if (h) tuck = 0.45 * Math.sin(Math.min(1, (h.t - h.crouch) / h.dur) * Math.PI);
        if (this.landT > 0) c = Math.max(c, (this.landBend || 1) * this.landT / C.land);
        if (!R || (!c && !tuck)) return;
        const u = R.U.uLeg.value, hip = C.hip * c + C.tuckHip * tuck, knee = C.knee * c + C.tuckKnee * tuck;
        u.set(u.x * (1 - c) + hip, u.y * (1 - c) + hip, u.z * (1 - c) + knee, u.w * (1 - c) + knee);
        const ws = new THREE.Vector3().setFromMatrixScale(R.mesh.matrixWorld).y;
        b.mesh.position.y -= R.lift * C.drop * c * ws;
      },

      // ---------------------------------------------------------------- second form: the core car
      _buildCar() {
        const root = new THREE.Group(), ch = new THREE.Group();
        root.add(ch);
        let sc = MonsterModelVault.get('titan_core'), meshes = [];
        let len = 4.6;
        if (sc) { ch.add(sc.mesh); meshes = sc.meshes; len = sc.cfg.len; }
        else {
          // Fallback until the model is in: the racer's own car body, frozen dark blue.
          sc = MonsterModelVault.get('player_car');
          if (sc) {
            ch.add(sc.mesh); meshes = sc.meshes; len = sc.cfg.len;
            meshes.forEach((m) => { m.material.color.setHex(0x1e3a8a); if (m.material.emissive) { m.material.emissive.setHex(0x6d28d9); m.material.emissiveIntensity = 0.35; } });
          } else {
            const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 4.2), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x4c1d95, emissiveIntensity: 0.4, roughness: 0.2 }));
            body.position.y = 0.8; ch.add(body); meshes = [body]; len = 4.2;
          }
        }
        const S = 7.2 / len;   // about twice the length of the racer's car
        ch.scale.setScalar(S);
        // its heart glows through the ice
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: MonsterFace._textures().glow, color: 0xa78bfa, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        glow.scale.setScalar(4); ch.add(glow);
        root.updateMatrixWorld(true);
        const box = new THREE.Box3(); meshes.forEach((m) => box.expandByObject(m));
        glow.position.set(0, (box.max.y / S) * 0.75, 0);
        // exhaust: violet flames that follow its speed
        const fl = [];
        [-0.45, 0.45].forEach((x) => { const f = ExhaustFX.make(0.24, 2.0, 'violet', () => Math.min(1, (this.cv || 0) / 40)); f.position.set(x * 2 / S * 1.2, 0.5 / S * 1.4, box.min.z / S + 0.05); ch.add(f); fl.push(f); });
        // Vault copies own their geometry/material, not their texture maps.
        // The glow and exhaust also borrow page caches.
        this._carBorrowed = [glow.material.map, ExhaustFX.geo, ...Object.values(ExhaustFX.mats), ...Object.values(ExhaustFX.tex)];
        if (sc) meshes.forEach((m) => {
          for (const k in m.material) if (m.material[k] && m.material[k].isTexture) this._carBorrowed.push(m.material[k]);
        });
        root.userData = { chassis: ch, deformMeshes: meshes, wheels: [], legs: [], spinRotors: [], flapWings: [], detachablePanels: [], primaryHex: 0x1e3a8a, accentHex: 0xa78bfa, sculpted: false, coreGlow: glow };
        root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        this._carDim = { hw: (box.max.x - box.min.x) / 2, hd: (box.max.z - box.min.z) / 2, h: box.max.y, k: 1 };
        return root;
      },
      _swapToCar(b) {
        if (this.car && b.mesh === this.car) return;
        if (!this.car) this.car = this._buildCar();
        this.titanMesh = b.mesh;
        this.titanMesh.visible = false;
        this._retireArmour();
        this.car.position.set(b.x, 0.04, b.z); this.car.rotation.set(0, b.yaw, 0);
        cityWorldGroup.add(this.car);
        b.mesh = this.car;
        if (typeof FeelFX !== 'undefined') FeelFX.bossFlashMats = null;
      },

      _mine(x, z) {
        const g = new THREE.Group();
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x93c5fd, emissive: 0x6d28d9, emissiveIntensity: 0.6, roughness: 0.1, flatShading: true }));
        crystal.position.y = 0.9; crystal.scale.y = 1.4;
        const ring = new THREE.Mesh(this._discGeo || (this._discGeo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), this._onIce({ color: 0x8b5cf6, map: this._tex('soft'), transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
        ring.position.y = 0.12; ring.scale.setScalar(2.6);
        g.add(crystal, ring); g.position.set(x, 0, z);
        cityWorldGroup.add(g);
        this.mines.push({ x, z, t: 0, g, crystal, ring });
        if (this.mines.length > 9) this._popMine(0, false);
      },
      _popMine(i, boom) {
        const m = this.mines[i];
        if (boom) { this._shardBurst(m.x, 1, m.z, 14, 16, 0.9, 0, 0, true); FXPool.spawnGroundKick(m.x, 0.3, m.z, 7); if (typeof SfxBank !== 'undefined') SfxBank.play('glass_heavy_2', { gain: 0.6, rate: 1 }); }
        this._retireHazards([m.g]);
        this.mines.splice(i, 1);
      },
      _updateMines(dt) {
        const pR = MOUNTS[app.mountId].radius || 1.25;
        for (let i = this.mines.length - 1; i >= 0; i--) {
          const m = this.mines[i];
          m.t += dt;
          const armed = m.t > 0.6;
          m.crystal.rotation.y += dt * 2;
          m.ring.material.opacity = armed ? 0.45 + 0.45 * Math.abs(Math.sin(m.t * 9)) : 0.25;
          if (m.t > 11) { this._popMine(i, true); continue; }
          // The bike's Ghost Weave slips through mines and ground spikes, as it does through traffic.
          if (armed && !MountSkills.ghosting() && app.py < 1.5 && Math.hypot(app.px - m.x, app.pz - m.z) < 2.2 + pR) {
            if (this._hurt(this.HIT.mine, m.x, m.z, 'mine')) {
              if (PhysicsArena.halted()) { this._popMine(i, false); return; }
              MonsterKit.slowT = Math.max(MonsterKit.slowT, 0.9);
            }
            this._popMine(i, true);
          }
        }
      },

      // Preserve each form's attack order, but never advance the next hazard family
      // once the shared physics/outcome guard has halted play.
      _advanceHazards(dt, ...families) {
        const step = { mines: this._updateMines, zones: this._updateZones };
        for (const family of families) {
          if (PhysicsArena.halted()) return false;
          step[family].call(this, dt);
        }
        return !PhysicsArena.halted();
      },

      // The core car: runs from you across the ice, drops blinking mines behind it, and every few
      // seconds spins round and charges along a red line. A charge that misses leaves it open.
      _updateCar(b, dt) {
        this._hud();
        if (this.last) { this._lastUpdate(b, dt); return; }
        const now = performance.now() * 0.001, en = app.lang === 'en';
        const ref = this._ref(), cruise = ref * CRUISE_SPEED_MULT;
        const fighting = app.phase === 'chase';
        const dxp = app.px - b.x, dzp = app.pz - b.z, d = Math.hypot(dxp, dzp) || 1;
        b.hitR = this._contactR(b, app.px, app.pz);
        if (b.stunTimer > 0) b.stunTimer -= dt;
        const stunned = (b.stunTimer || 0) > 0;
        let wantSpd = 0, wantYaw = b.yaw, turnRate = 2.1;
        if (fighting && !stunned) {
          this.st -= dt;
          if (this.state === 'flee' || this.state === 'recover') {
            if (this.state === 'recover' && this.st <= 0) { this.state = 'flee'; this.openBonus = false; }
            // A joust, not a chase round the rink (owner, 2026-12). After a pass it does not flee: it rolls on
            // straight, turns and comes at you again. Only with the racer on top of it does it make room first,
            // in a straight line (_runOut).
            const close = d < 34;
            if (!close) this.wp = null;
            else if (!this.wp || Math.hypot(this.wp.x - b.x, this.wp.z - b.z) < 12) this.wp = this._runOut(b);
            this.runT = this.state === 'flee' ? (this.runT || 0) + dt : 0;
            const far = d > this.JOUST.from;   // too far off to charge from: it comes nearer first
            wantYaw = this.wp ? Math.atan2(this.wp.x - b.x, this.wp.z - b.z) : (far ? Math.atan2(dxp, dzp) : b.yaw);
            wantSpd = this.state === 'recover' ? cruise * 0.3 : cruise * (close ? (this.enraged ? 0.82 : 0.75) : (far ? 0.8 : 0.4));
            // mines behind it
            this.mineCd -= dt;
            if (this.mineCd <= 0 && this.state === 'flee') {
              this.mineCd = (this.enraged ? 1.7 : 2.4) + Math.random() * 0.7;
              this._mine(b.x - Math.sin(b.yaw) * (this._carDim.hd + 2.5), b.z - Math.cos(b.yaw) * (this._carDim.hd + 2.5));
              HQVoice.say('duel_mine', { prio: 1, cd: 15000, maxDelay: 1000 });
            }
            this.turnCd -= dt;
            if (this.state === 'flee' && d > 14 && !far && ((!close && this.runT > (this.lungeHit ? 1.6 : 0.5)) || this.turnCd <= 0)) {
              this.wp = null;
              this.state = 'spin'; this.st = 0.85; this.lungeHit = false;
              if (!this.aimLine) this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
              this.aimLine.visible = false;
              this._tip('돌아서 돌진해요! 비키거나 대시로 맞받아쳐요', 'It turns to charge! Steer aside, or meet it with a dash', 1.6);
              HQVoice.say('duel_turn', { prio: 1, cd: 9000 });
              if (typeof SfxBank !== 'undefined') SfxBank.play('laser_0', { gain: 0.4, rate: 0.6 });
            }
          } else if (this.state === 'spin') {
            // brakes into a skid and turns to face you
            wantYaw = Math.atan2(dxp, dzp); turnRate = 5.5; wantSpd = 0;
            if (Math.random() < 0.8) this._shard(b.x + (Math.random() - 0.5) * 3, 0.4, b.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8, 4 + Math.random() * 4, (Math.random() - 0.5) * 8, 0.5, 0xe0f2fe, 0.8);
            // spins its wheels before it goes: smoke off the back
            if (typeof RoadFeel !== 'undefined' && RoadFeel.puff && Math.random() < 0.8) { const bk = this._carDim.hd; RoadFeel.puff(b.x - Math.sin(b.yaw) * bk, 0.6, b.z - Math.cos(b.yaw) * bk, -Math.sin(b.yaw) * 5 + (Math.random() - 0.5) * 3, 1.5, -Math.cos(b.yaw) * 5 + (Math.random() - 0.5) * 3, 0xe9d5ff, 1.2, 4.5, 0.55, 0.8); }
            if (this.st <= 0) {
              this.state = 'dash'; this.st = this.JOUST.sec; this.dashYaw = b.yaw; this.aimLine.visible = false; this.windDone = false;
              this.cv = cruise * this.JOUST.burst;   // off the mark at once, not building up to it
              this.cvx = Math.sin(b.yaw) * this.cv; this.cvz = Math.cos(b.yaw) * this.cv;
              this._slam(b.x - Math.sin(b.yaw) * 3, b.z - Math.cos(b.yaw) * 3, 3, 0.35); SoundStudio.playRushBy(1, 0);
              if (typeof SfxBank !== 'undefined') SfxBank.play('lowboom_1', { gain: 0.6, rate: 0.9 });
            }
          } else if (this.state === 'dash') {
            wantYaw = this.dashYaw; turnRate = 0.4; wantSpd = cruise * (this.enraged ? 1.55 : 1.45);
            if (!this.lungeHit) this._windPast(b, b.hitR + 7, this.dashYaw);
            if (!this.lungeHit && d < b.hitR + (MOUNTS[app.mountId].radius || 1.25) + 0.6) {
              this.lungeHit = true; this._hurt(this.HIT.ram, b.x, b.z, 'ram', this._driven(this.dashYaw, b));
              if (PhysicsArena.halted()) return;
            }
            // It runs on well past you before it stops, so that you turn and meet it again down the rink
            // (a pass that ended beside you left the two of you circling each other).
            if (this.st <= 0 || -(dxp * Math.sin(this.dashYaw) + dzp * Math.cos(this.dashYaw)) > this.JOUST.past) {
              this.turnCd = (this.enraged ? 2.3 : 3.0) + Math.random() * 1.1;
              if (!this.lungeHit) {
                this.state = 'recover'; this.st = this.JOUST.open * (this.enraged ? 0.8 : 1); this.openBonus = true;
                this._say('💫 빗나갔어요! 빈틈이에요, 지금!', '💫 MISSED! It is open, strike now!', '#fde047');
                HQVoice.say('duel_open', { prio: 2, cd: 6000 });
              } else this.state = 'flee';
            }
          }
        }
        // drive: turn, speed, and a slide on the ice (the heading leads, the motion follows)
        let dy = wantYaw - b.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        const yawStep = Math.max(-turnRate * dt, Math.min(turnRate * dt, dy));
        b.yaw += yawStep;
        this.cv += Math.max(-40 * dt, Math.min(22 * dt, wantSpd - this.cv));
        const tvx = Math.sin(b.yaw) * this.cv, tvz = Math.cos(b.yaw) * this.cv, grip = this.state === 'dash' ? 6 : 2.2;
        this.cvx += (tvx - this.cvx) * followK(grip, dt); this.cvz += (tvz - this.cvz) * followK(grip, dt);
        b.knockVx = (b.knockVx || 0) * Math.exp(-3 * dt); b.knockVz = (b.knockVz || 0) * Math.exp(-3 * dt);
        b.x += (this.cvx + b.knockVx * 0.3) * dt; b.z += (this.cvz + b.knockVz * 0.3) * dt;
        const bd = Math.hypot(b.x - this.cx, b.z - this.cz), lim = this.R - 7;
        if (bd > lim) {
          b.x = this.cx + (b.x - this.cx) / bd * lim; b.z = this.cz + (b.z - this.cz) / bd * lim;
          this.cvx *= 0.3; this.cvz *= 0.3; this.wp = null;
          if (this.state === 'dash') this.st = 0;
        }
        b.curSpd = Math.hypot(this.cvx, this.cvz);
        // body: lean into turns, squat under acceleration, bob on the ice
        const ch = b.mesh.userData.chassis;
        ch.rotation.z += ((-yawStep / Math.max(dt, 1e-3)) * 0.06 - ch.rotation.z) * followK(6, dt);
        ch.rotation.x += (((wantSpd - this.cv) > 5 ? -0.05 : 0.02) - ch.rotation.x) * followK(5, dt);
        b.mesh.position.set(b.x, 0.04 + Math.abs(Math.sin(now * 13)) * 0.04 * Math.min(1, b.curSpd / 20), b.z);
        b.mesh.rotation.set(0, b.yaw, 0);
        const g = b.mesh.userData.coreGlow;
        if (g) g.material.opacity = 0.6 + 0.4 * Math.sin(now * (this.enraged ? 12 : 5)) + (this.state === 'recover' && this.openBonus ? 0.4 : 0);
        // ice spray when it slides
        const slip = Math.abs(this.cvx * Math.cos(b.yaw) - this.cvz * Math.sin(b.yaw));
        if (slip > 4 && Math.random() < 0.7) this._shard(b.x - Math.sin(b.yaw) * 3, 0.3, b.z - Math.cos(b.yaw) * 3, -this.cvx * 0.2 + (Math.random() - 0.5) * 6, 3 + Math.random() * 3, -this.cvz * 0.2 + (Math.random() - 0.5) * 6, 0.45, 0xe0f2fe, 0.8);
        if (!this._advanceHazards(dt, 'mines', 'zones')) return;
        (this._iceU || []).forEach((u) => { u.uTime.value = performance.now() * 0.001; });
        this._shardTick(dt); this._frostTick(dt); this._scarTick(dt);
        this._fence();
      },

      // The core car's charge: from at most `from` m off, for at most `sec` s or until it is `past` m beyond you;
      // a miss leaves it open for `open` s, far enough off to be run at in a straight line.
      JOUST: { from: 90, sec: 2.6, past: 55, open: 3.2, burst: 1.3 },
      // Where the core car runs to: straight away from the racer, about 78 m off; with the wall close that
      // way, across the middle of the rink instead (past the racer: a chance to meet it).
      _runOut(b) {
        const d = Math.hypot(b.x - app.px, b.z - app.pz) || 1, lim = this.R - 16;
        let x = app.px + (b.x - app.px) / d * 78, z = app.pz + (b.z - app.pz) / d * 78;
        const r = Math.hypot(x - this.cx, z - this.cz);
        if (r > lim) { x = this.cx + (x - this.cx) / r * lim; z = this.cz + (z - this.cz) / r * lim; }
        if (Math.hypot(x - b.x, z - b.z) < 28) { x = this.cx - (b.x - this.cx) * 0.75; z = this.cz - (b.z - this.cz) * 0.75; }
        return { x, z };
      },
      _toStalk(F) {
        this.state = 'stalk'; this.openBonus = false;
        this.gap = (F.gap[0] + Math.random() * (F.gap[1] - F.gap[0])) * (this.enraged ? 0.7 : 1) * (1 + 0.1 * this._ease()) * GameMode.cur().finalGap;
      },

      _startLunge(b, aimSec) {
        this.state = 'aim'; this.st = aimSec; this.lungeHit = false; this.lungeSet = false;
        if (!this.aimLine) {
          this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
        }
        this.aimLine.scale.x = this._dims(b).hw * 1.5;
        this.aimLine.visible = false;
        this._tip('돌진해 와요! 비키거나 대시로 맞받아쳐요', 'It is charging! Steer aside, or meet it with a dash', 1.6);
        HQVoice.say('duel_charge', { prio: 1, cd: 10000 });
        if (b.life) b.life.squashV += 7;
      },
      // The Titan's charge: set (no more turning) for `set` s, then `sec` s from `burst` down to `end` times the racer's pace.
      LUNGE: { set: 0.2, sec: 0.85, burst: 2.0, end: 1.0 },
      _hideAim() { if (this.aimLine) this.aimLine.visible = false; },

      // The racer cannot leave the arena: the ice wall bounces you back in.
      _fence() {
        const pd = Math.hypot(app.px - this.cx, app.pz - this.cz);
        if (pd > this.R - 2) {
          const ux = (app.px - this.cx) / pd, uz = (app.pz - this.cz) / pd;
          app.px = this.cx + ux * (this.R - 2.2); app.pz = this.cz + uz * (this.R - 2.2);
          PhysicsArena.impVx -= ux * 14; PhysicsArena.impVz -= uz * 14;
          app.speed *= 0.6;
          const now = performance.now();
          if (!this._wallAt || now - this._wallAt > 600) {
            this._wallAt = now;
            this._shardBurst(app.px + ux * 2, 1.5, app.pz + uz * 2, 8, 12, 0.7, -ux, -uz);
            SoundStudio.playHeavyMetalCrash && SoundStudio.playHeavyMetalCrash(0.7, false);
          }
        }
      },

      _clearHazards() {
        this._retireHazards((this.zones || []).flatMap((k) => [k.ring, k.w]));
        this.zones = [];
        this._frostOff(); this.scarT = 0; if (this.scar) this.scar.visible = false;
        this._releaseAttack();
      },

      cleanup(keepMood) {
        const b = this.b;
        (this.mines || []).slice().forEach(() => this._popMine(0, false));
        if (this.car) {
          retireCityObjects([this.car], this._carBorrowed || [], cityWorldGroup);
          if (b && b.mesh === this.car && this.titanMesh) b.mesh = this.titanMesh;
          this.car = null; this._carBorrowed = null;
        }
        if (this.titanMesh) { this.titanMesh.visible = true; this.titanMesh = null; }
        if (b) {
          const v = this.pool;
          delete b.hp; b.hp = (b._hpRaw != null ? v : 0);
          this._restoreLook();
          if (this.heart) this.heart.visible = false;
          if (b.mesh && b._duelScale0) { b.mesh.scale.setScalar(b._duelScale0); b.mesh.rotation.x = 0; }
          if (b._duelR0) b.hitR = b._duelR0;
        }
        this._retireArmour();
        retireCityObjects([this.crown], [], cityWorldGroup);
        this.armour = null; this.crown = null; this._dim0 = null; this.pull = null;
        this._clearHazards();
        if (this.sh) { this.sh.parts.forEach((p) => { p.life = 0; }); this.sh.im.visible = false; }
        this._lastClear();
        this.b = null; this.breaking = false; this.enraged = false; this.form = 1;
        const hud = document.getElementById('duelForm'); if (hud) hud.classList.add('hidden');
        this._hudKey = '';
        if (!keepMood) {
          retireCityObjects([this.arena, this.heart, this.sh && this.sh.im, this.beam, this.beamFan, this.leapMark, this.leapShadow, this.frost, this.scar], [this._coneGeo, this._discGeo, ...Object.values(this._texs || {})], cityWorldGroup);
          this.arena = null; this.heart = null; this.sh = null; this.beam = null; this.beamFan = null; this.leapMark = null; this.leapShadow = null; this.frost = null; this.scar = null;
          this._atmosphere(false);
          if (this.so) { window.removeEventListener('pointerdown', this._skip); window.removeEventListener('keydown', this._skip); this.so = null; }
          const cap = document.getElementById('duelCaption'); if (cap) { cap.className = ''; cap.textContent = ''; }
        }
      }
    };
