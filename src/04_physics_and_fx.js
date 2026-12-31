    // Restarts a CSS animation class without forcing a layout (the old remove / read offsetWidth /
    // add trick made the browser lay out the whole page in the middle of a frame, a hitch on every
    // ram): the class comes off now and goes back on at the next frame.
    function restartAnim(el, cls) {
      if (!el) return;
      el.classList.remove(cls);
      if (el._raF) cancelAnimationFrame(el._raF);
      const apply = TourScope.bind(() => el.classList.add(cls), 'run');
      el._raF = requestAnimationFrame(() => { el._raF = 0; apply(); });
    }

    // =========================================================================
    // 7B. REAL-TIME 3D VEHICLE CRUMPLING (`CrumpleEngine`), OPENING JUMP/BOOST
    //     ACTION PADS, HIGHLIGHT REPLAY RECORDER (`ReplayDirector`) & COMBAT FX!
    // =========================================================================

    // Natural In-World Opening Jump & Dash Guide (Zero modal popups — pure physical play!)
    const OpeningActionGuide = {
      jumpPad: null,
      boostPad: null,
      jumpDone: false,
      boostDone: false,
      timer: 0,

      makeRoadBannerSprite(label, accentHex) {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = 'rgba(24, 16, 8, 0.88)';
        ctx.strokeStyle = accentHex || '#fbbf24';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(14, 14, 484, 100, 32) : ctx.rect(14, 14, 484, 100);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.font = '900 38px "Russo One", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 256, 66);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
        sp.scale.set(11.5, 2.9, 1);
        sp.renderOrder = 25;
        return sp;
      },

      // Start road: one boost pad (with the DASH cue). The rest of the region gets boost pads
      // and jump ramps spread over all roads; every pad is reusable after a short cooldown.
      pads: [],
      buildOnStartingRoad(parentGroup, startEdge) {
        this.jumpPad = null;
        this.boostPad = null;
        this.jumpDone = true;
        this.boostDone = false;
        this.timer = 0;
        this.pads = [];
        const cueEl = document.getElementById('openingSkillCue');
        if (cueEl) cueEl.classList.add('hidden');
        const touchUi = CoachTutorial.isTouch();
        if (startEdge && startEdge.len >= 50 && !(app.activeCity && app.activeCity.isTutorial)) {
          const ux = startEdge.dx / startEdge.len, uz = startEdge.dz / startEdge.len;
          const bDist = Math.min(startEdge.len * 0.4, 34);
          const bx = app.px + ux * bDist, bz = app.pz + uz * bDist;
          const pad = this._makePad(parentGroup, 'boost', bx, bz, Math.atan2(ux, uz));
          // The glowing chevrons explain themselves: no sign board over the pad.
          this.boostPad = pad;
        } else {
          this.boostDone = true;
        }
        if (app.activeCity && app.activeCity.isTutorial) return;  // tutorial: no pads or ramps on the road
        const avoid = (world.items || []).map((it) => ({ x: it.x, z: it.z, r: 14 }));
        if (this.boostPad) avoid.push({ x: this.boostPad.x, z: this.boostPad.z, r: 80 });
        const spots = scatterRoadSpots(12, 95, 120, 31, avoid);
        spots.forEach((sp, k) => {
          const kind = (sp.edge.isNarrow || sp.edge.len < 40 || k % 2 === 0) ? 'boost' : 'jump';
          this._makePad(parentGroup, kind, sp.x, sp.z, sp.yaw);
        });
      },

      _makePad(parentGroup, kind, x, z, yaw) {
        const g = new THREE.Group();
        if (kind === 'jump') {
          const rampMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.45, roughness: 0.3 });
          const shape = new THREE.Shape();
          shape.moveTo(-2.4, 0); shape.lineTo(2.4, 0); shape.lineTo(2.4, 1.15); shape.lineTo(-2.4, 0);
          const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 4.4, bevelEnabled: false }), rampMat);
          wedge.rotation.y = -Math.PI / 2; wedge.position.set(2.2, 0, 0);
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 0.4), new THREE.MeshStandardMaterial({ map: Tex.hurdleStripe }));
          stripe.position.set(0, 1.16, 2.35);
          g.add(wedge, stripe);
        } else {
          const c = document.createElement('canvas'); c.width = 64; c.height = 128;
          const x2 = c.getContext('2d');
          x2.fillStyle = 'rgba(250,204,21,0.35)'; x2.fillRect(0, 0, 64, 128);
          x2.strokeStyle = '#fde047'; x2.lineWidth = 9; x2.lineJoin = 'round';
          for (let i = 0; i < 3; i++) { x2.beginPath(); x2.moveTo(8, 104 - i * 38); x2.lineTo(32, 80 - i * 38); x2.lineTo(56, 104 - i * 38); x2.stroke(); }
          const tex = new THREE.CanvasTexture(c);
          const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.4).rotateX(-Math.PI / 2), mat);
          plane.position.y = 0.05;
          g.add(plane);
          g.userData.chevronTex = tex;
        }
        g.position.set(x, 0.02, z);
        g.rotation.y = yaw;
        parentGroup.add(g);
        const pad = { kind, group: g, x, z, yaw, cd: 0 };
        this.pads.push(pad);
        return pad;
      },

      update(dt) {
        if (app.mode !== 'driving') return;
        this.timer += dt;
        const cueEl = document.getElementById('openingSkillCue');
        const badgeEl = document.getElementById('skillCueBadge');
        const txtEl = document.getElementById('skillCueText');
        const d = I18N[app.lang] || I18N.ko;
        for (const p of this.pads) {
          if (p.group.userData.chevronTex) p.group.userData.chevronTex.offset.y = (this.timer * 1.6) % 1;
          if (p.cd > 0) { p.cd -= dt; continue; }
          const dx = app.px - p.x, dz = app.pz - p.z;
          if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
          // Pad-local coordinates: along the road / across it.
          const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
          const along = dx * fx + dz * fz, across = dx * fz - dz * fx;
          if (Math.abs(along) > (p.kind === 'jump' ? 2.4 : 3.2) || Math.abs(across) > 2.4) continue;
          if (p.kind === 'jump') {
            if (!PhysicsArena.grounded || Math.abs(app.speed) < 5) continue;
            p.cd = 2.5;
            const head = Math.cos(app.heading - p.yaw);
            PhysicsArena.vy = Math.max(PhysicsArena.vy, 9.5 + Math.min(5, Math.abs(app.speed) * 0.12) * Math.max(0.4, Math.abs(head)));
            PhysicsArena.grounded = false;
            PhysicsArena.airJumpsLeft = MOUNTS[app.mountId].maxAirJumps || 0;
            SoundStudio.playJumpSpring();
            FXPool.spawnGroundKick(p.x, 0.2, p.z, 6.5);
            FXPool.addFloatingText(app.lang === 'en' ? '🛹 RAMP!' : '🛹 점프대!', '#67e8f9');
            app.boostGauge = Math.min(100, (app.boostGauge || 0) + 6);
          } else {
            p.cd = 2.0;
            app.boostTimer = Math.max(app.boostTimer || 0, 0.9);
            app.speed = Math.max(app.speed, MOUNTS[app.mountId].boostKmh * KMH_TO_MPS * 0.95);
            app.boostGauge = Math.min(100, (app.boostGauge || 0) + 8);
            SoundStudio.playTurboShift && SoundStudio.playTurboShift();
            if (p === this.boostPad) { this.boostDone = true; if (p.sign) p.sign.visible = false; }
          }
        }
        if (!this.boostPad || this.boostDone || this.timer > 10.5) {
          if (cueEl && !this.boostDone) cueEl.classList.add('hidden');
          if (this.boostPad && this.boostPad.sign && this.timer > 10.5) this.boostPad.sign.visible = false;
          if (cueEl && this.boostDone) cueEl.classList.add('hidden');
          return;
        }
        // No text cue for the boost pad either; driving over it shows what it does.
      }
    };

    // =========================================================================
    // 7B-2. ACTION-REPLAY HIGHLIGHT CINEMA DIRECTOR (`Mission Complete 하이라이트 재연!`)
    // =========================================================================
    const ReplayDirector = {
      ringBuffer: [],
      maxFrames: 420,
      boostSegment: null,
      reelFrames: [],
      playCursor: 0,
      elapsed: 0,
      duration: 5.2,
      fxBurstClock: 0,

      reset() {
        this.ringBuffer = [];
        this.boostSegment = null;
        this.reelFrames = [];
        this.playCursor = 0;
        this.elapsed = 0;
        this.fxBurstClock = 0;
      },

      recordFrame() {
        if (app.mode !== 'driving') return;
        const b = world.boss;
        const snap = {
          px: app.px,
          py: app.py + (PhysicsArena.grounded ? app.waterSubmergeOffset : 0) + 0.04,
          pz: app.pz,
          heading: app.heading + PhysicsArena.driftSlip,
          pitch: PhysicsArena.suspPitch,
          roll: PhysicsArena.suspRoll + (PhysicsArena.barrelRollActive ? PhysicsArena.barrelRollAngle : 0) + MountSkills.dodgeRoll(),
          speed: app.speed,
          isSuper: app.superDashTimer > 0,
          isDash: app.boostTimer > 0,
          bx: b ? b.x : 0,
          by: b ? b.y : 0,
          bz: b ? b.z : 0,
          bYaw: b ? b.yaw : 0,
          bRotZ: b && b.mesh ? b.mesh.rotation.z : 0
        };
        this.ringBuffer.push(snap);
        if (this.ringBuffer.length > this.maxFrames) this.ringBuffer.shift();

        // Capture a thrilling mid-race Super-Boost / Jump clip once enough frames exist!
        if (!this.boostSegment && (snap.isSuper || app.py > 1.2) && this.ringBuffer.length >= 65) {
          this.boostSegment = this.ringBuffer.slice(-55).map((f) => Object.assign({}, f));
        }
      },

      buildHighlightReelOnVictory() {
        // Cut 1: Best High-Speed Boost/Jump sprint (~55 frames)
        // Cut 2: Final Takedown Approach + Slow-Mo Knockout Explosion (~95 frames + post-KO tumble)
        const tailApproach = this.ringBuffer.slice(-85).map((f) => Object.assign({ cut: 2 }, f));
        const cut1 = (this.boostSegment && this.boostSegment.length > 25)
          ? this.boostSegment.map((f) => Object.assign({ cut: 1 }, f))
          : this.ringBuffer.slice(0, Math.min(55, this.ringBuffer.length)).map((f) => Object.assign({ cut: 1 }, f));

        // Synthesize 40 post-impact skyward Boss tumble frames so Cut 2 finishes with dramatic explosion!
        const last = tailApproach.length > 0 ? tailApproach[tailApproach.length - 1] : {
          px: app.px, py: 0.04, pz: app.pz, heading: app.heading, pitch: 0, roll: 0, speed: app.speed,
          isSuper: true, isDash: true, bx: world.boss ? world.boss.x : app.px, by: 0.5, bz: world.boss ? world.boss.z : app.pz, bYaw: 0, bRotZ: 0
        };
        const koTail = [];
        let vy = 18.0, curBy = last.by + 0.4;
        for (let k = 1; k <= 42; k++) {
          const dtStep = 1 / 60;
          vy -= 19.0 * dtStep;
          curBy = Math.max(0.6, curBy + vy * dtStep);
          koTail.push({
            cut: 3,
            px: last.px + Math.sin(last.heading) * (last.speed * 0.48) * (k * dtStep),
            py: 0.04,
            pz: last.pz + Math.cos(last.heading) * (last.speed * 0.48) * (k * dtStep),
            heading: last.heading,
            pitch: 0,
            roll: 0,
            speed: last.speed * 0.65,
            isSuper: true,
            isDash: true,
            bx: last.bx,
            by: curBy,
            bz: last.bz,
            bYaw: last.bYaw + k * 0.22,
            bRotZ: k * 0.15
          });
        }
        this.reelFrames = cut1.concat(tailApproach, koTail);
        this.playCursor = 0;
        this.elapsed = 0;
        this.duration = 5.2;
      },

      stepReplay(rawDt, nowSec) {
        if (!this.reelFrames.length) return true;
        this.elapsed += rawDt;
        const prog = Math.min(1.0, this.elapsed / this.duration);

        const idxFloat = prog * (this.reelFrames.length - 1);
        const idx = Math.min(this.reelFrames.length - 1, Math.floor(idxFloat));
        const fr = this.reelFrames[idx];

        // Position Player & Boss along recorded highlight trajectory
        const fromX = playerRoot.position.x, fromZ = playerRoot.position.z;
        playerRoot.position.set(fr.px, fr.py, fr.pz);
        playerRoot.rotation.set(fr.pitch, fr.heading, fr.roll);
        // An animal mount strides with the replayed motion instead of gliding.
        if (rawDt > 0) { const g = MountGait.animate(app.mountId, rawDt, Math.hypot(fr.px - fromX, fr.pz - fromZ) / rawDt); playerRoot.position.y += g.bob; playerRoot.rotation.z += g.roll; }
        if (world.boss && world.boss.mesh) {
          world.boss.mesh.position.set(fr.bx, fr.by, fr.bz);
          world.boss.mesh.rotation.y = fr.bYaw;
          world.boss.mesh.rotation.z = fr.bRotZ;
        }

        // Spin wheels & flash exhaust flames during replay!
        if (app.mountId === 'car' && mountMeshes.car) {
          mountMeshes.car.userData.flameMat.opacity = 0.9;
          mountMeshes.car.userData.superFlameMat.opacity = fr.isSuper ? 0.95 : 0.4;
          mountMeshes.car.userData.wheelSpins.forEach((ws) => { ws.rotation.x += rawDt * 28; });
        }

        // Dynamic Multi-Angle Broadcast Camera Cuts + Slow-Mo Pyrotechnics!
        const camTag = document.getElementById('replayCameraTag');
        const spdBadge = document.getElementById('replaySpeedBadge');
        const progBar = document.getElementById('replayProgressBar');
        if (progBar) progBar.style.width = `${(prog * 100).toFixed(1)}%`;

        this.fxBurstClock -= rawDt;
        if (fr.cut === 1) {
          // Cut 1: Low-Slung Wheel-Arch / Roadside Sweeping Action Cam!
          if (camTag) camTag.textContent = 'CAM 01 · HIGH-SPEED PURSUIT';
          if (spdBadge) spdBadge.textContent = '1.15x TURBO CAM';
          camera.fov = 78;
          camera.updateProjectionMatrix();
          const sideX = Math.cos(fr.heading) * 3.4, sideZ = -Math.sin(fr.heading) * 3.4;
          const fwdX = Math.sin(fr.heading) * 3.8, fwdZ = Math.cos(fr.heading) * 3.8;
          camera.position.set(fr.px + sideX + fwdX, fr.py + 1.15, fr.pz + sideZ + fwdZ);
          camera.lookAt(fr.px, fr.py + 1.05, fr.pz);
          if (this.fxBurstClock <= 0) {
            this.fxBurstClock = 0.16;
            FXPool.spawnDriftPuff(fr.px, fr.py + 0.4, fr.pz, 0x38bdf8);
          }
        } else if (fr.cut === 2) {
          // Cut 2: Dramatic Low-Angle Chase-Into-Impact Cam!
          if (camTag) camTag.textContent = 'CAM 02 · FINAL IMPACT APPROACH';
          if (spdBadge) spdBadge.textContent = '0.50x ACTION CAM';
          camera.fov = 68;
          camera.updateProjectionMatrix();
          const orbit = fr.heading + Math.PI + Math.sin(nowSec * 1.6) * 0.42;
          camera.position.set(fr.px + Math.sin(orbit) * 5.8, fr.py + 2.0, fr.pz + Math.cos(orbit) * 5.8);
          camera.lookAt((fr.px + fr.bx) * 0.5, 1.25, (fr.pz + fr.bz) * 0.5);
        } else {
          // Cut 3: Ultra Slow-Motion 360° Helicopter Knockout Orbit + Pyrotechnics!
          if (camTag) camTag.textContent = 'CAM 03 · ULTRA SLOW-MO KNOCKOUT!';
          if (spdBadge) spdBadge.textContent = '0.25x ULTRA SLOW-MO';
          camera.fov = 56;
          camera.updateProjectionMatrix();
          const ang = nowSec * 1.85;
          camera.position.set(fr.bx + Math.cos(ang) * 9.2, 3.2, fr.bz + Math.sin(ang) * 9.2);
          camera.lookAt(fr.bx, fr.by + 1.0, fr.bz);
          if (this.fxBurstClock <= 0) {
            this.fxBurstClock = 0.14;
            FXPool.spawnBurst(fr.bx, fr.by + 1.0, fr.bz, Math.random() > 0.5 ? 0xfde047 : 0x38bdf8, 12);
            FXPool.spawnGroundKick(fr.bx, 0.25, fr.bz, 7.5);
          }
        }

        FXPool.update(rawDt * 0.55, 195);
        return this.elapsed >= this.duration;
      }
    };

    // BodySkin: what makes a sculpted body more than one rigid block. Its shader does three things:
    //  - flex: the body leans and bends a little against the motion (the higher or further out, the more), so
    //    a heavy monster sways into a turn and its tail follows (BossLife drives it with springs);
    //  - ripple: a hit sends a short wave through the skin from the point of contact;
    //  - wear: where the body was hit (the aWear attribute, painted by CrumpleEngine) the paint is torn
    //    to bare, scratched metal, and a fresh hit glows for a moment.
    // aWear is 1 on a fitted body and 1 + wear where it is damaged. A piece that only borrows the material has
    // no such attribute (0), so nothing here moves it.
    const BodySkin = {
      // body: the group whose axes the flex is measured in (z forward, y up); animal: no torn metal
      fit(body, meshes, animal) {
        if (!body || !meshes || !meshes.length) return null;
        const K = { flex: new THREE.Vector4(), hit: new THREE.Vector4(), dir: new THREE.Vector4(), heat: 0, amp: 0, t: 0, us: [], animal: !!animal };
        body.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), box = new THREE.Box3();
        const rel = meshes.map((m) => { const r = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(r)); return r; });
        K.box = box; K.H = Math.max(0.1, box.max.y - box.min.y); K.L = Math.max(0.1, box.max.z - box.min.z) / 2;
        K.zc = (box.max.z + box.min.z) / 2; K.y0 = box.min.y;
        meshes.forEach((m, i) => {
          const U = { uToBody: { value: rel[i] }, uFromBody: { value: new THREE.Matrix4().copy(rel[i]).invert() }, uFlex: { value: K.flex }, uHit: { value: K.hit },
            uDir: { value: K.dir }, uBox: { value: new THREE.Vector4(K.y0, K.H, K.zc, K.L) }, uHeat: { value: 0 }, uGrime: { value: 0 } };
          K.us.push(U);
          m.geometry.setAttribute('aWear', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count).fill(1), 1));
          m.material.onBeforeCompile = (sh) => this._patch(sh, U, true, !animal);
          m.material.customProgramCacheKey = () => 'bodySkin' + (animal ? 'A' : 'M'); m.material.needsUpdate = true;
          const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
          dm.onBeforeCompile = (sh) => this._patch(sh, U, false, false); dm.customProgramCacheKey = () => 'bodySkinDepth';
          m.customDepthMaterial = dm;
        });
        body.userData.skin = K;
        return K;
      },
      _patch(sh, U, colour, metal) {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute float aWear; varying float vWear; varying vec3 vBodyP; varying float vHitD;
          uniform mat4 uToBody, uFromBody; uniform vec4 uFlex, uHit, uDir, uBox;
          vec3 bodyFlex(vec3 q) {
            float h = clamp((q.y - uBox.x) / uBox.y, 0.0, 1.2), z = clamp((q.z - uBox.z) / uBox.w, -1.2, 1.2);
            vec3 o = vec3(uFlex.x * h * h * uBox.y + uFlex.z * z * z * uBox.w, 0.0, uFlex.y * h * h * uBox.y);
            float d = distance(q, uHit.xyz);
            o += uDir.xyz * uHit.w * sin(d * 7.0 / uBox.y - uDir.w) * exp(-d * 1.9 / uBox.y);
            return o;
          }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 bq = (uToBody * vec4(position, 1.0)).xyz; vWear = max(0.0, aWear - 1.0); vBodyP = bq; vHitD = distance(bq, uHit.xyz) / uBox.y;
            if (aWear > 0.5) transformed += (uFromBody * vec4(bodyFlex(bq), 0.0)).xyz; }`);
        if (!colour) return;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying float vWear; varying vec3 vBodyP; varying float vHitD; uniform float uHeat, uGrime; float gWorn = 0.0;
          float skH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          float skN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(skH(i), skH(i + vec3(1,0,0)), f.x), mix(skH(i + vec3(0,1,0)), skH(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(skH(i + vec3(0,0,1)), skH(i + vec3(1,0,1)), f.x), mix(skH(i + vec3(0,1,1)), skH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
          .replace('#include <map_fragment>', '#include <map_fragment>\n' + (metal ? `
          if (vWear > 0.01 || uGrime > 0.01) {
            float n = skN(vBodyP * 5.0) * 0.6 + skN(vBodyP * 14.0) * 0.4;
            float streak = skN(vec3(vBodyP.x * 34.0, vBodyP.y * 34.0, vBodyP.z * 9.0)) * 0.7 + skN(vBodyP * 60.0) * 0.3;
            float m = vWear + (n - 0.5) * 1.05;
            float w = max(smoothstep(0.40, 0.56, m) * smoothstep(0.04, 0.2, vWear), smoothstep(0.75 - 0.13 * uGrime, 0.79 - 0.12 * uGrime, n) * step(0.01, uGrime) * 0.7);
            float rim = smoothstep(0.16, 0.4, m) * smoothstep(0.02, 0.15, vWear);
            vec3 bare = mix(vec3(0.13, 0.125, 0.12), vec3(0.44, 0.43, 0.42), smoothstep(0.48, 0.78, streak));
            diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.5 * rim), bare, w * 0.88); gWorn = w;
          }` : ''))
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.42, gWorn);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.55, gWorn);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (metal ? ' totalEmissiveRadiance += vec3(1.7, 0.5, 0.1) * uHeat * smoothstep(0.2, 0.7, vWear) * exp(-vHitD * 9.0);' : ''));
      },
      // How far the flex moves a point given in the body's axes (for parts laid over the skin, like the face).
      offset(K, y, z, out) {
        const h = Math.max(0, Math.min(1.2, (y - K.y0) / K.H)), t = Math.max(-1.2, Math.min(1.2, (z - K.zc) / K.L));
        return out.set(K.flex.x * h * h * K.H + K.flex.z * t * t * K.L, 0, K.flex.y * h * h * K.H);
      },
      // A hit at a world point, pushing along (ux, uz): the wave starts there. amp is a share of the body height.
      strike(body, x, y, z, ux, uz, amp, heat) {
        const K = body && body.userData.skin;
        if (!K) return;
        body.updateMatrixWorld(true);
        const v = this._v || (this._v = new THREE.Vector3()), inv = (this._m || (this._m = new THREE.Matrix4())).copy(body.matrixWorld).invert();
        v.set(x, y, z).applyMatrix4(inv); K.hit.set(v.x, v.y, v.z, 0);
        v.set(ux, 0, uz).transformDirection(inv); K.dir.set(v.x, v.y, v.z, 0);
        K.amp = Math.min(0.06, amp) * K.H; K.t = 0; K.heat = Math.max(K.heat, heat || 0);
      },
      update(body, dt) {
        const K = body && body.userData.skin;
        if (!K) return;
        if (K.amp > 0) { K.t += dt; K.hit.w = K.amp * Math.exp(-K.t * 6.5); K.dir.w = K.t * 34; if (K.t > 0.9) { K.amp = 0; K.hit.w = 0; } }
        if (K.heat > 0) { K.heat = Math.max(0, K.heat - dt * 1.5); K.us.forEach((U) => { U.uHeat.value = K.heat * K.heat; }); }
      },
      grime(body, k) { const K = body && body.userData.skin; if (K) K.us.forEach((U) => { U.uGrime.value = k; }); },
      still(body) { const K = body && body.userData.skin; if (K) { K.flex.set(0, 0, 0, 0); K.hit.w = 0; K.amp = K.heat = 0; K.us.forEach((U) => { U.uHeat.value = U.uGrime.value = 0; }); } }
    };

    const CrumpleEngine = {
      _tmpVec: new THREE.Vector3(),

      // Re-shades only the triangles round the moved vertices and sends only the changed span of
      // the buffers to the GPU. The vertex-to-triangle table is built once per geometry.
      // Vertex -> triangle table for an indexed geometry, with scratch space for _reshade. Built
      // once; prepare() builds it while a stage loads so the first ram does not pay for it.
      _adj(g) {
        let A = g.userData.vf;
        if (A) return A;
        const idx = g.index.array, nv = g.attributes.position.count, nf = idx.length / 3, cnt = new Uint32Array(nv + 1);
        for (let i = 0; i < idx.length; i++) cnt[idx[i] + 1]++;
        for (let i = 0; i < nv; i++) cnt[i + 1] += cnt[i];
        const list = new Uint32Array(idx.length), fill = cnt.slice(0, nv);
        for (let i = 0; i < idx.length; i++) list[fill[idx[i]]++] = (i / 3) | 0;
        A = g.userData.vf = { start: cnt, list, fn: new Float32Array(nf * 3), fMark: new Uint32Array(nf), vMark: new Uint32Array(nv), fBuf: new Uint32Array(nf), vBuf: new Uint32Array(nv), gen: 0 };
        return A;
      },
      prepare(group) {
        if (!this._warm) {
          // Run the dent code a few times on a throwaway ball so the first real ram does not pay
          // for the engine warming up to it (about 35 ms on the first call otherwise).
          this._warm = true;
          try {
            const m = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshStandardMaterial());   // indexed, like the monsters
            const gq = new THREE.Group(); gq.add(m); gq.userData = { deformMeshes: [m] };
            for (let i = 0; i < 6; i++) this.deformVehicle(gq, Math.sin(i) * 0.5, Math.cos(i) * 0.5, 1.4, 0.3);
            m.geometry.dispose(); m.material.dispose();
          } catch (e) {}
        }
        const ud = group && group.userData;
        (ud && ud.deformMeshes || []).forEach((m) => { const g = m && m.geometry; if (g && g.index && g.attributes.position && g.attributes.normal) this._adj(g); });
      },
      _reshade(g, moved) {
        const pos = g.attributes.position, nrm = g.attributes.normal, P = pos.array;
        let lo = Infinity, hi = -1;
        if (!nrm) { g.computeVertexNormals(); pos.needsUpdate = true; return; }
        const N = nrm.array, idx = g.index ? g.index.array : null;
        const markVert = (v) => { if (v < lo) lo = v; if (v > hi) hi = v; };
        const fn = (a, b, c, out) => {
          const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
          const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
          const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
          out[0] = e1y * e2z - e1z * e2y; out[1] = e1z * e2x - e1x * e2z; out[2] = e1x * e2y - e1y * e2x;
        };
        const f = this._fn || (this._fn = [0, 0, 0]);
        if (!idx) {
          // separate triangles: each vertex takes its own face's normal
          const faces = new Set(); moved.forEach((v) => faces.add((v / 3) | 0));
          faces.forEach((t) => {
            fn(t * 3, t * 3 + 1, t * 3 + 2, f);
            const l = Math.hypot(f[0], f[1], f[2]) || 1;
            for (let k = 0; k < 3; k++) { const v = t * 3 + k; N[v * 3] = f[0] / l; N[v * 3 + 1] = f[1] / l; N[v * 3 + 2] = f[2] / l; markVert(v); }
          });
        } else {
          const A = this._adj(g), nf = idx.length / 3;
          // marks instead of sets: a face or vertex is in this pass when its mark equals gen
          const gen = (A.gen = (A.gen + 1) >>> 0) || (A.gen = 1, A.fMark.fill(0), A.vMark.fill(0), 1);
          const faces = A.fBuf, verts = A.vBuf;
          let nF = 0, nV = 0;
          for (let m = 0; m < moved.length; m++) {
            const v = moved[m];
            for (let k = A.start[v]; k < A.start[v + 1]; k++) { const t = A.list[k]; if (A.fMark[t] !== gen) { A.fMark[t] = gen; faces[nF++] = t; } }
          }
          for (let q = 0; q < nF; q++) {
            const t = faces[q];
            fn(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2], f);
            A.fn[t * 3] = f[0]; A.fn[t * 3 + 1] = f[1]; A.fn[t * 3 + 2] = f[2];
            for (let c = 0; c < 3; c++) { const v = idx[t * 3 + c]; if (A.vMark[v] !== gen) { A.vMark[v] = gen; verts[nV++] = v; } }
          }
          for (let q = 0; q < nV; q++) {
            const v = verts[q];
            let x = 0, y = 0, z = 0;
            for (let k = A.start[v]; k < A.start[v + 1]; k++) {
              const t = A.list[k];
              if (A.fMark[t] !== gen) { fn(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2], f); A.fn[t * 3] = f[0]; A.fn[t * 3 + 1] = f[1]; A.fn[t * 3 + 2] = f[2]; A.fMark[t] = gen; }
              x += A.fn[t * 3]; y += A.fn[t * 3 + 1]; z += A.fn[t * 3 + 2];
            }
            const l = Math.hypot(x, y, z) || 1;
            N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l; markVert(v);
          }
          if (nf === 0) return;
        }
        moved.forEach(markVert);
        if (hi < lo) return;
        // only the changed span goes up to the GPU
        [pos, nrm].forEach((a) => {
          const off = lo * 3, count = (hi - lo + 1) * 3;
          if (a.updateRange.count !== -1) {   // merge with a span already waiting this frame
            const e = Math.max(a.updateRange.offset + a.updateRange.count, off + count);
            a.updateRange.offset = Math.min(a.updateRange.offset, off); a.updateRange.count = e - a.updateRange.offset;
          } else { a.updateRange.offset = off; a.updateRange.count = count; }
          a.needsUpdate = true;
        });
      },

      // A dent in a sculpted body, where it was hit and the way it was hit: the panel nearest the contact is
      // pushed in along `dir` (world x, z; toward the middle of the body when not given), creased, with a
      // lip raised round it, its paint torn, and the panels and pillars around it buckle with it. Sizes are shares of the body length, so a dent looks right on
      // a small car and on a monster. How deep one may go follows how damaged the body already is (`dmg`, 0 to 1): sound
      // steel only takes a shallow knock and a scratch, a beaten one gives way. Dents add up, to at most MAX of the body length.
      MAX: 0.095,
      give(dmg) { return 0.2 + 0.8 * Math.max(0, Math.min(1, dmg)); },
      _dent(mesh, group, wx, wz, sev, dir, dmg) {
        const g = mesh.geometry, P = g.attributes.position.array, op = g.userData.origPos, n = g.attributes.position.count;
        if (!P || !op) return 0;
        if (!g.userData.origNrm && g.attributes.normal) g.userData.origNrm = new Float32Array(g.attributes.normal.array);
        if (!g.boundingBox) g.computeBoundingBox();
        const e = mesh.matrixWorld.elements, S = Math.hypot(e[0], e[1], e[2]) || 1, bb = g.boundingBox;
        const span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
        const h = this._tmpVec.set(wx, e[13] + (bb.min.y + (bb.max.y - bb.min.y) * 0.34) * S, wz); mesh.worldToLocal(h);
        const inv = (this._inv || (this._inv = new THREE.Matrix4())).copy(mesh.matrixWorld).invert(), D = this._dir || (this._dir = new THREE.Vector3());
        if (dir) D.set(dir.x, 0, dir.z); else D.set(e[12] - wx, 0, e[14] - wz);
        if (D.lengthSq() < 1e-6) D.set(0, 0, 1);
        D.transformDirection(inv);
        // the contact is where the panel is: the vertex nearest the reported point
        let bi = 0, bd = Infinity;
        for (let i = 0, j = 0; i < n; i++, j += 3) { const x = P[j] - h.x, y = P[j + 1] - h.y, z = P[j + 2] - h.z, q = x * x + y * y + z * z; if (q < bd) { bd = q; bi = j; } }
        const hx = P[bi], hy = P[bi + 1], hz = P[bi + 2];
        const give = this.give(dmg === undefined ? 1 : dmg), R = span * (0.1 + 0.03 * sev), depth = span * (0.034 + 0.034 * sev) * give, lim = span * this.MAX * give, wear = g.attributes.aWear, W = wear && wear.array;
        const RR = (R * 2.3) * (R * 2.3), f1 = 40 / span, f2 = 23 / span, ph = Math.random() * 6.28;
        const moved = this._moved || (this._moved = []); moved.length = 0;
        for (let i = 0, j = 0; i < n; i++, j += 3) {
          const dx = P[j] - hx, dy = P[j + 1] - hy, dz = P[j + 2] - hz, q = dx * dx + dy * dy + dz * dz;
          if (q > RR) continue;
          const r = Math.sqrt(q) / R, a = r < 1 ? (1 - r * r) * (1 - r * r) : 0;
          const lip = r > 0.72 && r < 1.4 ? Math.sin((r - 0.72) / 0.68 * Math.PI) * 0.16 : 0, wide = (1 - q / RR) * (1 - q / RR);
          const fold = 1 - 2 * Math.abs(Math.sin(P[j] * f1 + P[j + 1] * f2 + ph) * Math.cos(P[j + 2] * f1 * 0.8 - P[j + 1] * f2 * 0.6 + ph));
          const push = depth * (a * (0.86 + fold * 0.42) - lip + wide * (0.14 + fold * 0.1));
          let x = P[j] + D.x * push, y = P[j + 1] - depth * (a * 0.12 + wide * (0.05 + fold * 0.09)), z = P[j + 2] + D.z * push;
          const ox = x - op[j], oy = y - op[j + 1], oz = z - op[j + 2], l = Math.sqrt(ox * ox + oy * oy + oz * oz);
          if (l > lim) { const k = lim / l; x = op[j] + ox * k; y = op[j + 1] + oy * k; z = op[j + 2] + oz * k; }
          P[j] = x; P[j + 1] = y; P[j + 2] = z; moved.push(i);
          // the paint tears only where the panel folded hardest, a smaller patch than the dent
          if (W && r < 0.8) { const c = 1 - r / 0.8; W[i] = Math.min(1.85, W[i] + c * c * (0.38 + 0.24 * sev) * (0.4 + 0.6 * give)); }
        }
        if (moved.length) { this._reshade(g, moved); if (wear) wear.needsUpdate = true; }
        if (bd * S * S < this._atD) { this._atD = bd * S * S; (this.at || (this.at = new THREE.Vector3())).set(hx, hy, hz).applyMatrix4(mesh.matrixWorld); const uv = g.attributes.uv; this.at.skin = uv && mesh.material ? { map: mesh.material.map, u: uv.getX(bi / 3), v: uv.getY(bi / 3) } : null; }   // where on the skin it was struck: the nearest of its parts
        return moved.length;
      },
      // Hammers dents back out: k = 1 is as new. Torn paint heals with them.
      repair(group, k) {
        const ud = group && group.userData;
        if (!ud || !ud.crumpleCount) return;
        (ud.deformMeshes || []).forEach((m) => {
          const g = m && m.geometry, op = g && g.userData.origPos, A = g && g.attributes;
          if (!op || !A.aWear) return;
          const P = A.position.array, N = A.normal && A.normal.array, on = g.userData.origNrm, W = A.aWear.array;
          for (let i = 0; i < P.length; i++) { P[i] += (op[i] - P[i]) * k; if (on) N[i] += (on[i] - N[i]) * k; }
          for (let i = 0; i < W.length; i++) W[i] += (1 - W[i]) * k;
          [A.position, A.normal].forEach((a) => { if (a) { a.updateRange.offset = 0; a.updateRange.count = -1; a.needsUpdate = true; } }); A.aWear.needsUpdate = true;
          if (k >= 1 && m.material && m.userData_origRough !== undefined) m.material.roughness = m.userData_origRough;
        });
        if (k >= 1) { ud.crumpleCount = 0; BodySkin.still(group); }
      },

      deformVehicle(targetGroup, hitWorldX, hitWorldZ, severity, damageRatio, dir) {
        if (!targetGroup || !targetGroup.userData) return 0;
        const ud = targetGroup.userData;
        const sev = Math.min(2.4, Math.max(0.35, severity || 0.9));
        const dmg = Math.min(1.0, Math.max(0.0, damageRatio === undefined ? 0.25 : damageRatio)), give = this.give(dmg);
        ud.crumpleCount = (ud.crumpleCount || 0) + 1;

        targetGroup.updateMatrixWorld(true);
        this.at = null; this._atD = Infinity;
        let deformedVertices = 0;

        if (Array.isArray(ud.deformMeshes)) {
          ud.deformMeshes.forEach((mesh) => {
            if (!mesh || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) return;
            if (mesh.userData.deformUnit && mesh.geometry.attributes.aWear) { deformedVertices += this._dent(mesh, targetGroup, hitWorldX, hitWorldZ, sev, dir, dmg); return; }
            const pos = mesh.geometry.attributes.position;
            const localHit = this._tmpVec.set(hitWorldX, targetGroup.position.y + 0.9, hitWorldZ);
            mesh.worldToLocal(localHit);

            // Sculpted models are authored in their own small units: scale the dent to match.
            const unit = mesh.userData.deformUnit || 1;
            const radius = (1.85 + sev * 0.95) / unit;
            const rSq = radius * radius;
            let touched = false;

            // Straight on the arrays (no accessors), and only the dented part re-shaded and re-sent
            // to the GPU: recomputing every normal of a 15,000-vertex monster and uploading all
            // its buffers on each ram was the biggest cost of a hit.
            const P = pos.array, op = mesh.geometry.userData.origPos, cc = ud.crumpleCount;
            const moved = this._moved || (this._moved = []);
            moved.length = 0;
            if (pos.isInterleavedBufferAttribute || !P) return;
            const hx = localHit.x, hy = localHit.y, hz = localHit.z;
            for (let i = 0, j = 0; i < pos.count; i++, j += 3) {
              const vx = P[j], vy = P[j + 1], vz = P[j + 2];
              const dx = vx - hx, dy = vy - hy, dz = vz - hz;
              const dSq = dx * dx + dy * dy * 0.65 + dz * dz;
              if (dSq < rSq) {
                const falloff = 1.0 - Math.sqrt(dSq) / radius;
                const dent = falloff * falloff * 0.68 * sev * give;
                const crease = Math.sin(vx * 7.3 * unit + vz * 9.1 * unit + cc * 1.7) * 0.13 * sev * give * falloff / unit;
                const kd = unit > 1 ? 0.22 : 1;   // shells are thin: dent them less so they never fold through
                let nx = vx * (1.0 - dent * 0.55 * kd) + crease;
                let ny = vy + Math.abs(dent) * 0.28 / unit * kd + crease * 0.6;
                let nz = vz * (1.0 - dent * 0.38 * kd) - Math.sign(hz || 1) * dent * 0.26 / unit * kd;
                if (unit > 1 && op) {
                  // Wear accumulates, but a shell vertex never strays more than 7% of the model from its shape.
                  const ox = op[j], oy = op[j + 1], oz = op[j + 2], lim = 0.07;
                  const ddx = nx - ox, ddy = ny - oy, ddz = nz - oz, dl = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
                  if (dl > lim) { const f = lim / dl; nx = ox + ddx * f; ny = oy + ddy * f; nz = oz + ddz * f; }
                }
                P[j] = nx; P[j + 1] = ny; P[j + 2] = nz;
                moved.push(i);
                touched = true;
                deformedVertices++;
              }
            }
            if (touched) this._reshade(mesh.geometry, moved);
            if (mesh.material && mesh.material.roughness !== undefined) {
              mesh.material.roughness = Math.min(0.88, (mesh.userData_origRough || 0.22) + dmg * 0.52);
            }
          });
        }

        if (ud.hoodPivot) {
          ud.hoodPivot.rotation.x = -Math.min(0.58, dmg * dmg * 0.6);
          ud.hoodPivot.rotation.z = ((ud.crumpleCount % 2 === 0 ? 1 : -1) * Math.min(0.24, dmg * 0.22));
        }
        if (ud.wingMesh) {
          ud.wingMesh.rotation.z = ((ud.crumpleCount % 2 === 0 ? -1 : 1) * Math.min(0.36, dmg * 0.36));
          ud.wingMesh.rotation.x = -dmg * 0.18;
          if (dmg > 0.78 && ud.crumpleCount >= 3) ud.wingMesh.visible = false;
        }
        if (ud.bumperF) {
          ud.bumperF.rotation.z = -Math.min(0.28, dmg * 0.28);
          if (dmg > 0.62) ud.bumperF.visible = false;
        }
        if (Array.isArray(ud.wheels)) {
          ud.wheels.forEach((w, idx) => {
            w.rotation.z = ((idx % 2 === 0 ? 1 : -1) * Math.min(0.26, dmg * 0.24));
          });
        }
        return deformedVertices;
      }
    };

    // ScreenFlash: the brief full-screen colour wash on a hit (red when hurt, gold on a monster hit,
    // pink on a super dash), drawn on the 2D effect canvas. It fades by the frame time of the canvas
    // that draws it, in every mode, so a flash set on the last frame of a run cannot stay on the
    // result poster or the globe; a run boundary also clears it. Scaled by the reduce-flash option.
    const ScreenFlash = {
      alpha: 0, hex: '#ffffff', FADE: 3.0,
      side: 0, sideA: 0,   // where the last blow to the ride came from (0 ahead, + to the right), and how strongly it shows
      from(x, z, k) {
        const dx = x - app.px, dz = z - app.pz;
        if (!(Math.hypot(dx, dz) > 2)) { this.sideA = 0; return; }   // from right above or below: no side
        this.side = Math.atan2(dx, dz) - (app.camYaw ?? app.heading); this.sideA = Math.min(1, k);
      },
      set(alpha, hex) { if (alpha >= this.alpha) { this.alpha = alpha; this.hex = hex || '#ffffff'; } },
      draw(ctx, w, h, dt) {
        const a = this.alpha * (typeof Comfort !== 'undefined' ? Comfort.flash() : 1);
        if (a > 0.01) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = this.hex; ctx.fillRect(0, 0, w, h); ctx.restore(); }
        this.alpha = Math.max(0, this.alpha - Math.max(0, dt) * this.FADE);
        // The edge of the screen on that side burns red.
        const e = this.sideA * (typeof Comfort !== 'undefined' ? 0.4 + 0.6 * Comfort.flash() : 1);
        if (e > 0.02) {
          const ux = -Math.sin(this.side), uy = -Math.cos(this.side), R = Math.min(w, h) * 0.5;
          const k = 1 / Math.max(Math.abs(ux) / (w / 2), Math.abs(uy) / (h / 2)), x = w / 2 + ux * k, y = h / 2 + uy * k;
          const g = ctx.createRadialGradient(x, y, 0, x, y, R);
          g.addColorStop(0, `rgba(239,30,40,${0.85 * e})`); g.addColorStop(0.45, `rgba(220,20,40,${0.35 * e})`); g.addColorStop(1, 'rgba(220,20,40,0)');
          ctx.save(); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2); ctx.restore();
        }
        this.sideA = Math.max(0, this.sideA - Math.max(0, dt) * 1.5);
      },
      clear() { this.alpha = 0; this.sideA = 0; }
    };

    const PhysicsArena = {
      cannonWorld: null,
      propMaterial: null,
      buildingGrid: {},
      solidPropGrid: {},
      buildings: [],
      props: [],
      hurdles: [],
      puddles: [],
      hitStopTimer: 0,
      // A hit-stop freezes play for a moment. Longer than HITSTOP_MAX reads as lag, so every
      // freeze goes through stop(), which caps it and never shortens one already running.
      HITSTOP_MAX: 0.15,
      freeze(sec) { this.hitStopTimer = Math.max(this.hitStopTimer || 0, Math.min(this.HITSTOP_MAX, sec || 0)); },
      slowMoTimer: 0,
      camTrauma: 0,
      camWhipX: 0,
      camWhipY: 0,
      camWhipVelX: 0,
      camWhipVelY: 0,
      camFovKick: 0,
      vx: 0, vy: 0, vz: 0,
      prevSpeed: 0,
      // The heading points along the nose, not the direction of travel when
      // reversing. Attacks that lead the ride use this projection, while
      // preserving their own lead distance, side spread and stationary aim.
      travelSign() { return app.speed < 0 ? -1 : 1; },
      travelLead(distance, side = 0) {
        const h = app.heading, along = distance * this.travelSign();
        return { x: app.px + Math.sin(h) * along + Math.cos(h) * side,
          z: app.pz + Math.cos(h) * along - Math.sin(h) * side };
      },
      grounded: true,
      airJumpsLeft: 0,
      barrelRollAngle: 0,
      barrelRollActive: false,
      trickSpinAngle: 0,
      trickSpinActive: false,
      hippoSlamArmed: false,
      flameTrailClock: 0,
      dinoRoarClock: 0,
      playerSmokeClock: 0,
      lastSpaceTapMs: -9999,
      secondPressArmed: false,
      secondPressHoldSec: 0,
      holdDashActive: false,
      impVx: 0, impVz: 0, yawSpinVel: 0,
      suspPitch: 0, suspPitchVel: 0,
      suspRoll: 0, suspRollVel: 0,
      suspDisp: 0, suspVertVel: 0,
      squash: 0, squashVel: 0,
      camSwingX: 0,
      driftSlip: 0,
      vLat: 0,
      slipRatio: 0,
      surfaceMu: 1.14,
      rollingRes: 0.013,
      surfKind: 'asphalt',
      odomMeters: 0,
      lastJointIdx: 0,
      wasOnRoad: true,
      wasDriftingPrev: false,
      surfaceSprayClock: 0,
      tireMarkClock: 0,
      exhaustPuffClock: 0,
      playerBody: null,
      chassisContactMat: null,
      actionAnimTimer: 0,
      collisionCooldown: 0,
      bossHitCooldown: 0,
      waterSprayClock: 0,

      init() {
        if (window.CANNON) {
          this.cannonWorld = new CANNON.World();
          this.cannonWorld.gravity.set(0, -26.0, 0);
          this.cannonWorld.broadphase = new CANNON.NaiveBroadphase();
          this.cannonWorld.solver.iterations = 8;

          this.propMaterial = new CANNON.Material('propMat');
          const groundMat = new CANNON.Material('groundMat');
          const chassisMat = new CANNON.Material('chassisMat');
          this.cannonWorld.addContactMaterial(new CANNON.ContactMaterial(groundMat, this.propMaterial, {
            friction: 0.34,
            restitution: 0.56
          }));
          this.chassisContactMat = new CANNON.ContactMaterial(groundMat, chassisMat, {
            friction: 0.92,
            restitution: 0.04
          });
          this.cannonWorld.addContactMaterial(this.chassisContactMat);

          const groundBody = new CANNON.Body({ mass: 0, material: groundMat });
          groundBody.addShape(new CANNON.Plane());
          groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
          this.cannonWorld.addBody(groundBody);

          // Active Cannon.js chassis proxy body for physical prop collisions & surface contact!
          this.playerBody = new CANNON.Body({
            mass: 0,
            type: CANNON.Body.KINEMATIC,
            material: chassisMat,
            position: new CANNON.Vec3(0, 0.8, 0)
          });
          this.playerBody.addShape(new CANNON.Sphere(1.15));
          this.cannonWorld.addBody(this.playerBody);
        }
      },

      resetCityPhysics() {
        this.buildingGrid = {};
        this.solidPropGrid = {};
        this.buildings = [];
        if (this.cannonWorld) {
          this.props.forEach((p) => { if (p.body) this.cannonWorld.removeBody(p.body); });
        }
        this.props = [];
        this.hurdles = [];
        this.puddles = [];
        this.vx = 0; this.vy = 0; this.vz = 0; this.prevSpeed = 0;
        this.vLat = 0; this.slipRatio = 0; this.surfaceMu = 1.14; this.rollingRes = 0.013;
        this.surfKind = 'asphalt'; this.odomMeters = 0; this.lastJointIdx = 0;
        this.suspDisp = 0; this.suspVertVel = 0; this.wasOnRoad = true; this.wasDriftingPrev = false;
        this.impVx = 0; this.impVz = 0; this.yawSpinVel = 0; this.grind = null;
        this.wallX = null; this.wallZ = null; this.wallPush = null;
        this.grounded = true;
        this.airJumpsLeft = 0;
        this.barrelRollAngle = 0; this.barrelRollActive = false;
        this.trickSpinAngle = 0; this.trickSpinActive = false;
        this.hippoSlamArmed = false;
        this.lastSpaceTapMs = -9999;
        this.secondPressArmed = false;
        this.secondPressHoldSec = 0;
        this.holdDashActive = false;
        this.camTrauma = 0;
        this.camWhipX = 0; this.camWhipY = 0; this.camWhipVelX = 0; this.camWhipVelY = 0;
        this.camFovKick = 0;
        this.hitStopTimer = 0;
        this.slowMoTimer = 0;
        this.bossHitCooldown = 0;
        this.camSwingX = 0;
        RideDamage.mend(1);
        ReplayDirector.reset();
      },

      // A building collider. hw/hd are the world-axis half extents (used for the grid and quick
      // checks). opt.poly is the real footprint ([x0, z0, x1, z1, ...] in world metres); opt.yaw
      // turns a box (opt.lw/opt.ld are then its own half sizes).
      // A building collider. Its shape is, in order of preference: segs, the outline of the solid at
      // body height as wall segments [x1, z1, x2, z2, ...] (several loops allowed: the legs of an arch,
      // a ring); poly, one closed footprint [x, z, ...] (kept as its edges); or a box, turned by yaw.
      // opt.exact keeps a small box at its own size (landmark wall boxes); w/d are then the
      // world-axis extents of the (possibly turned) box.
      registerBuildingBox(cx, cz, w, d, h, opt) {
        const idx = this.buildings.length;
        const minHalf = opt && opt.exact ? 0.3 : 2.5;
        const hw = Math.max(minHalf, w * 0.5), hd = Math.max(minHalf, d * 0.5);
        const rec = { cx, cz, hw, hd, h };
        if (opt && opt.segs && opt.segs.length >= 12) rec.segs = opt.segs;
        else if (opt && opt.poly && opt.poly.length >= 6) {
          const P = opt.poly, n = P.length >> 1, segs = new Float32Array(n * 4);
          for (let i = 0, j = n - 1; i < n; j = i++) segs.set([P[j * 2], P[j * 2 + 1], P[i * 2], P[i * 2 + 1]], i * 4);
          rec.segs = segs;
        }
        else if (opt && opt.yaw) { rec.yaw = opt.yaw; rec.lw = opt.lw; rec.ld = opt.ld; rec.cs = Math.cos(opt.yaw); rec.sn = Math.sin(opt.yaw); }
        this.buildings.push(rec);
        const cell = 75;
        const minGx = Math.floor((cx - hw - 4) / cell), maxGx = Math.floor((cx + hw + 4) / cell);
        const minGz = Math.floor((cz - hd - 4) / cell), maxGz = Math.floor((cz + hd + 4) / cell);
        for (let gx = minGx; gx <= maxGx; gx++) {
          for (let gz = minGz; gz <= maxGz; gz++) {
            const k = `${gx},${gz}`;
            if (!this.buildingGrid[k]) this.buildingGrid[k] = [];
            this.buildingGrid[k].push(idx);
          }
        }
      },

      // Solid street scenery: tree trunks, bus shelters, planters, sign gantries, bridge towers and
      // railings. The ride hits them like walls, but they are kept apart from the buildings: only the
      // ride asks for them. The chase camera, the steering help, the monster's wall slam and the shore
      // line go by buildings alone. rec: a round post { cx, cz, r, h } or a turned box { cx, cz, lw, ld, yaw, h }.
      PROP_CELL: 40,
      registerSolidProp(rec) {
        if (rec.r) rec.hw = rec.hd = rec.r;
        else {
          rec.cs = Math.cos(rec.yaw); rec.sn = Math.sin(rec.yaw);
          rec.hw = Math.abs(rec.lw * rec.cs) + Math.abs(rec.ld * rec.sn); rec.hd = Math.abs(rec.lw * rec.sn) + Math.abs(rec.ld * rec.cs);
        }
        const C = this.PROP_CELL, pad = 3;
        for (let gx = Math.floor((rec.cx - rec.hw - pad) / C); gx <= Math.floor((rec.cx + rec.hw + pad) / C); gx++) {
          for (let gz = Math.floor((rec.cz - rec.hd - pad) / C); gz <= Math.floor((rec.cz + rec.hd + pad) / C); gz++) {
            const k = gx + ',' + gz;
            (this.solidPropGrid[k] || (this.solidPropGrid[k] = [])).push(rec);
          }
        }
        return rec;
      },
      solidPropsAt(x, z) { return this.solidPropGrid[Math.floor(x / this.PROP_CELL) + ',' + Math.floor(z / this.PROP_CELL)] || this._none; },
      _none: [],
      // Whether a circle of radius r at (x, z), at height y, touches a solid prop.
      propAt(x, z, r, y) { return this.solidPropsAt(x, z).some((b) => y < b.h && !!this.bldOverlap(b, x, z, r)); },

      WALL_E: 0.18,    // wall restitution: how much of the push into a wall comes back as a bounce
      TREE_MU: 0.2,    // the same for a tree trunk
      WALL_MU: 0.45,   // wall friction: speed lost along the wall per unit of the hit
      // The velocity after hitting a wall with outward normal (nx, nz): the push into the wall comes
      // back as a small bounce (WALL_E) and the slide along it loses WALL_MU of the push (Coulomb),
      // never more than it had. A hit never adds speed.
      wallBounce(vx, vz, nx, nz, mu = this.WALL_MU) {
        const vn = vx * nx + vz * nz;
        if (vn >= 0) return [vx, vz];
        const tx = vx - vn * nx, tz = vz - vn * nz, vt = Math.hypot(tx, tz);
        const keep = vt > 1e-4 ? Math.max(0, 1 - mu * (1 + this.WALL_E) * -vn / vt) : 0;
        return [tx * keep - this.WALL_E * vn * nx, tz * keep - this.WALL_E * vn * nz];
      },
      // Whether a circle of radius r at (x, z), at height y, touches any building wall.
      wallAt(x, z, r, y) {
        const gx = Math.floor(x / 75), gz = Math.floor(z / 75);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const list = this.buildingGrid[`${gx + ox},${gz + oz}`];
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const b = this.buildings[list[k]];
              if (y < b.h && this.bldOverlap(b, x, z, r)) return true;
            }
          }
        }
        return false;
      },

      // The ride met a solid (overlap ov): push it out, stop it as a wall does, and say so. True when the hit ended the run.
      // A tree (tree: its solid prop) is slim: the ride slides off it to the nearer side instead of standing against it,
      // the bark takes less speed than a wall, and it never costs hearts.
      _hitWall(ov, pRad, mat, tree) {
        const nx = ov.nx, nz = ov.nz;
        app.px += nx * (ov.pen + 0.08); app.pz += nz * (ov.pen + 0.08);
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
        const vxCur = fx * app.speed + this.impVx;
        const vzCur = fz * app.speed + this.impVz;
        const vn = vxCur * nx + vzCur * nz;
        if (vn < 0) {
          this.wallPush = { nx, nz };
          // A wall is a wall: the push into it is stopped with a little bounce (restitution),
          // and the slide along it loses speed to friction in proportion to how hard it hit
          // (Coulomb). A head-on hit stops the ride; a graze keeps most of its speed. The ride
          // keeps its heading (no snap along the wall); an off-centre hit only turns it a little.
          const tangX = vxCur - vn * nx, tangZ = vzCur - vn * nz;
          const [outX, outZ] = this.wallBounce(vxCur, vzCur, nx, nz, tree ? this.TREE_MU : this.WALL_MU);
          app.speed = outX * fx + outZ * fz;
          this.impVx = outX - fx * app.speed; this.impVz = outZ - fz * app.speed;
          if (tree) {
            const w = this.wayRound({ x: tree.cx, z: tree.cz }, nx, nz), k = Math.min(1, -vn / 14);
            this.impVx += w.x * 6 * k; this.impVz += w.z * 6 * k;
          }
          FeelFX.scrape(app.px - nx * pRad, app.pz - nz * pRad, tangX, tangZ, -vn);
          // What the wall sounds and looks like follows from how the ride met it: a slow nudge thuds, a fast one
          // rings and buckles the nose, a graze mostly slides.
          let wallP = null;
          if (-vn > 2.2) { const R = Impact.ride(); wallP = Impact.hit({ key: 'wall', gap: 0.25, x: app.px - nx * pRad, y: 0.9, z: app.pz - nz * pRad, nx, nz, vn: -vn, vt: Math.hypot(tangX, tangZ), tx: tangX, tz: tangZ, m1: R.m, a: R.mat, b: mat || 'stone' }); }
          // the jolt in the camera and the hand is by the same measure, from a nudge (nothing) to a full stop
          if (wallP && wallP.k > 0.3) this.addImpactFeedback(app.px - nx * pRad, 1.0, app.pz - nz * pRad, wallP.mag * 0.75, '#fde047', 'prop', nx, 0.3);
          // Yaw from the hit: the side of the nose that met the wall is pushed back.
          const side = fx * nz - fz * nx;
          this.yawSpinVel += Math.max(-1.6, Math.min(1.6, side * -vn * 0.06));
          // Scrapes & angled wall brushes deal ZERO damage! Only brutal head-on slams (>90 km/h perpendicular) chip 0.25 heart!
          if (this.collisionCooldown <= 0 && Math.abs(vn) > 9.5) {
            this.collisionCooldown = 1.65;
            FXPool.spawnBurst(app.px - nx * pRad, 0.9, app.pz - nz * pRad, 0xfde047, 8);
            if (tree || Math.abs(vn) <= 25.0) RideDamage.take(app.px - nx * pRad, app.pz - nz * pRad, nx, nz, 0.3 + Math.min(25, Math.abs(vn)) / 45);
            if (Math.abs(vn) > 25.0 && !tree) {
              this.losePlayerHearts(0.25, app.px - nx * pRad, app.pz - nz * pRad, 0.0);
              if (this.halted()) return true;
            }
          }
        }
        return false;
      },

      // How far a circle of radius r at (x, z) overlaps building b: { nx, nz, pen } pointing out of
      // the building, or null when they do not touch.
      bldOverlap(b, x, z, r) {
        if (Math.abs(x - b.cx) > b.hw + r || Math.abs(z - b.cz) > b.hd + r) return null;
        if (b.r) {
          const dx = x - b.cx, dz = z - b.cz, dd = Math.hypot(dx, dz);
          if (dd >= r + b.r) return null;
          return dd < 1e-4 ? { nx: 1, nz: 0, pen: r + b.r } : { nx: dx / dd, nz: dz / dd, pen: r + b.r - dd };
        }
        if (b.segs) {
          // Inside by crossing parity (a ray to +x), out along the nearest wall segment.
          const S = b.segs;
          let inside = false, best = Infinity, bx = 0, bz = 0;
          for (let k = 0; k < S.length; k += 4) {
            const xj = S[k], zj = S[k + 1], xi = S[k + 2], zi = S[k + 3];
            if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi) inside = !inside;
            const ex = xi - xj, ez = zi - zj, L2 = ex * ex + ez * ez || 1e-9;
            const t = Math.max(0, Math.min(1, ((x - xj) * ex + (z - zj) * ez) / L2));
            const qx = xj + ex * t, qz = zj + ez * t, dd = (x - qx) * (x - qx) + (z - qz) * (z - qz);
            if (dd < best) { best = dd; bx = qx; bz = qz; }
          }
          const dist = Math.sqrt(best);
          if (!inside && dist >= r) return null;
          let nx = x - bx, nz = z - bz;
          const l = Math.hypot(nx, nz);
          if (l < 1e-4) { nx = x - b.cx; nz = z - b.cz; const l2 = Math.hypot(nx, nz) || 1; nx /= l2; nz /= l2; } else { nx /= l; nz /= l; }
          if (inside) { nx = -nx; nz = -nz; return { nx, nz, pen: r + dist }; }
          return { nx, nz, pen: r - dist };
        }
        let lx = x - b.cx, lz = z - b.cz, ew = b.hw, ed = b.hd, cs = 1, sn = 0;
        if (b.yaw) { cs = b.cs; sn = b.sn; const tx = lx * cs - lz * sn, tz = lx * sn + lz * cs; lx = tx; lz = tz; ew = b.lw; ed = b.ld; }
        // Rounded box: closest point on the box, then the circle against it.
        const qx = Math.max(-ew, Math.min(ew, lx)), qz = Math.max(-ed, Math.min(ed, lz));
        let nx, nz, pen;
        if (qx === lx && qz === lz) {
          const px = ew - Math.abs(lx), pz = ed - Math.abs(lz);
          if (px < pz) { nx = lx >= 0 ? 1 : -1; nz = 0; pen = px + r; } else { nx = 0; nz = lz >= 0 ? 1 : -1; pen = pz + r; }
        } else {
          const dx = lx - qx, dz = lz - qz, dd = Math.hypot(dx, dz);
          if (dd >= r) return null;
          nx = dx / dd; nz = dz / dd; pen = r - dd;
        }
        if (b.yaw) { const wx = nx * cs + nz * sn, wz = -nx * sn + nz * cs; nx = wx; nz = wz; }
        return { nx, nz, pen };
      },

      // ---- Moving bodies (traffic, trams, the monster). Two separate questions:
      //   may this contact count as a hit?   its cooldown says so (one crash, one blow);
      //   is there something solid there?    always. A cooldown never opens a body to drive through.
      // A vehicle is a box as wide and as long as what is drawn (a tram is 13 m, not a disc in its middle).
      vehicleBox(v) {
        if (v._box) return v._box;
        const m = v.mesh, inv = new THREE.Matrix4(), M = new THREE.Matrix4(), one = new THREE.Box3(), all = new THREE.Box3();
        m.updateMatrixWorld(true); inv.copy(m.matrixWorld).invert();
        m.traverse((o) => {
          if (!o.isMesh || !o.geometry) return;
          const mt = Array.isArray(o.material) ? o.material[0] : o.material;
          if (mt && ((mt.transparent && mt.opacity < 0.9) || mt.blending === THREE.AdditiveBlending)) return;   // headlight beams, shadows, glass
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          all.union(one.copy(o.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld)));
        });
        // The inverse excludes the root's displayed scale; contact extents are in world metres.
        const hw = all.isEmpty() ? 1.1 : Math.max(-all.min.x, all.max.x) * Math.abs(m.scale.x);
        const hl = all.isEmpty() ? 2.2 : Math.max(-all.min.z, all.max.z) * Math.abs(m.scale.z);
        return (v._box = { hw: Math.max(0.6, Math.min(2.2, hw)) * 0.94, hl: Math.max(0.8, Math.min(8, hl)) * 0.96 });
      },
      // The ride's circle against a vehicle: { nx, nz (from the vehicle to the ride), pen } or null.
      vehicleTouch(v, x, z, r) {
        const B = this.vehicleBox(v), p = v.mesh.position, yaw = v.mesh.rotation.y;
        if (Math.hypot(x - p.x, z - p.z) > r + B.hl + B.hw) return null;
        const o = this._vb || (this._vb = {});
        o.cx = p.x; o.cz = p.z; o.hw = o.hd = B.hl + B.hw; o.lw = B.hw; o.ld = B.hl; o.yaw = yaw || 1e-6; o.cs = Math.cos(yaw); o.sn = Math.sin(yaw);
        const t = this.bldOverlap(o, x, z, r);
        if (!t || t.pen < r) return t;
        // Already deep inside (a long frame at speed): it went in where it came from, not out of the nearest side.
        const sign = this.travelSign(), fx = Math.sin(app.heading) * sign, fz = Math.cos(app.heading) * sign;
        for (let k = 0.5; k <= 5; k += 0.5) {
          const u = this.bldOverlap(o, x - fx * k, z - fz * k, r);
          if (!u) break;
          if (u.pen < r) { u.pen += Math.max(0, -(fx * u.nx + fz * u.nz)) * k; return u; }
        }
        return t;
      },
      // Keeps the ride out of a body it is already dealing with: no blow, no damage, just no way through.
      // (nx, nz) points from the body to the ride. Given a vehicle (v), the ride also slips round it: pressed
      // against a bus it slides toward the nearer corner and on past, scraping, and is never pinned there.
      holdOut(nx, nz, pen, dt, v) {
        app.px += nx * pen; app.pz += nz * pen;
        const into = -(Math.sin(app.heading) * nx + Math.cos(app.heading) * nz) * this.travelSign();
        if (into > 0) app.speed *= 1 - (v ? 0.4 : 0.8) * into * followK(9, dt);
        if (v && Math.abs(app.speed) > 1.5) {
          const w = this.wayRound(v.mesh.position, nx, nz), slip = (2 + 7 * Math.max(0, into)) * dt, along = Math.abs(Math.sin(app.heading) * w.x + Math.cos(app.heading) * w.z) * Math.abs(app.speed);
          app.px += w.x * slip; app.pz += w.z * slip;
          if (along > 6) FeelFX.scrape(app.px - nx * 1.1, app.pz - nz * 1.1, w.x * along, w.z * along, into * Math.abs(app.speed));
        }
        const vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= nx * vn; this.vz -= nz * vn; }
        const kn = this.impVx * nx + this.impVz * nz; if (kn < 0) { this.impVx -= nx * kn; this.impVz -= nz * kn; }
      },

      // Along the side of a vehicle, the way round it: the way the ride is already going, or, square on, toward the nearer corner.
      wayRound(v, nx, nz) {
        let x = -nz, z = nx;
        const go = (Math.sin(app.heading) * x + Math.cos(app.heading) * z) * this.travelSign(), off = (app.px - v.x) * x + (app.pz - v.z) * z;
        if ((Math.abs(go) > 0.2 ? go : off) < 0) { x = -x; z = -z; }
        return { x, z };
      },
      // A blow against something far heavier (a bus, a tram): it turns the ride aside instead of throwing it straight back.
      // Square on it costs a good part of the speed; along the flank next to none. Returns how square it was (0 to 1).
      glanceOff(v, nx, nz) {
        const sign = this.travelSign(), fx = Math.sin(app.heading) * sign, fz = Math.cos(app.heading) * sign, into = Math.max(0, Math.min(1, -(fx * nx + fz * nz))), w = this.wayRound(v.mesh.position, nx, nz);
        this.impVx = nx * (3 + 5 * into) + w.x * (3 + 8 * into); this.impVz = nz * (3 + 5 * into) + w.z * (3 + 8 * into);
        this.yawSpinVel = (fz * w.x - fx * w.z >= 0 ? 1 : -1) * (0.3 + 1.1 * into);   // the travelling end comes round toward the way out
        app.speed *= 1 - 0.42 * into * into;
        this.vx = fx * Math.abs(app.speed); this.vz = fz * Math.abs(app.speed);
        return into;
      },

      spawnSinglePropAt(parentGroup, px, pz, kindIdx) {
        const coneOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 });
        const coneWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
        const barrelYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });

        const pg = new THREE.Group();
        let baseY = 0.43, radius = 0.58;
        if (kindIdx === 0) {
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.62), coneOrange); base.position.y = -0.38;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.86, 12), coneOrange); cone.position.y = 0.04;
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.19, 12), coneWhite); band.position.y = 0.08;
          pg.add(base, cone, band);
        } else {
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 1.02, 14), barrelYellow);
          const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.475, 0.475, 0.24, 14), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
          pg.add(cyl, stripe); baseY = 0.51; radius = 0.68;
        }
        pg.position.set(px, baseY, pz);
        pg.traverse((c) => { if (c.isMesh) c.castShadow = true; });
        parentGroup.add(pg);

        let body = null;
        if (this.cannonWorld) {
          body = new CANNON.Body({
            mass: 10,
            material: this.propMaterial,
            position: new CANNON.Vec3(px, baseY, pz),
            linearDamping: 0.35,
            angularDamping: 0.38
          });
          body.addShape(new CANNON.Box(new CANNON.Vec3(0.40, baseY, 0.40)));
          body.sleep();
          this.cannonWorld.addBody(body);
        }
        const rec = { mesh: pg, body, baseY, radius, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, awake: false, hitCooldown: 0 };
        this.props.push(rec);
        return rec;
      },

      spawnRichRoadObstacles(parentGroup, startEdge) {
        if (!world.edges.length) return;
        let hurdleCount = 0, coneSpotCount = 0;
        for (let eIdx = 0; eIdx < world.edges.length; eIdx++) {
          const e = world.edges[eIdx];
          if (e === startEdge || e.len < 72) continue;
          const midX = (e.ax + e.bx) * 0.5, midZ = (e.az + e.bz) * 0.5;
          if (Math.hypot(midX - app.px, midZ - app.pz) < 110) continue;
          const yaw = Math.atan2(e.dx, e.dz);

          if (hurdleCount < 5 && eIdx % 8 === 3) {
            const frac = 0.5;
            const hx = e.ax + e.dx * frac + e.nx * (e.halfW * 0.55);
            const hz = e.az + e.dz * frac + e.nz * (e.halfW * 0.55);
            const hMesh = KenneyKayKitFactory.makeJumpableRoadblockHurdle(3.6);
            hMesh.position.set(hx, e.isBridge ? 0.22 : 0, hz);
            hMesh.rotation.y = yaw;
            parentGroup.add(hMesh);
            this.hurdles.push({ mesh: hMesh, x: hx, z: hz, yaw, halfW: 1.85, hitCooldown: 0 });
            hurdleCount++;
          }

          if (coneSpotCount < 10 && eIdx % 6 === 1 && !e.isBridge) {
            const frac = 0.35;
            const cx = e.ax + e.dx * frac - e.nx * (e.halfW - 0.55);
            const cz = e.az + e.dz * frac - e.nz * (e.halfW - 0.55);
            this.spawnSinglePropAt(parentGroup, cx, cz, 0);
            coneSpotCount++;
          }
        }
      },

      // Small heart loss without the hurt invulnerability or combo reset (ram recoil).
      chipHearts(amount) {
        if (app.mode !== 'driving' || app.invulnTimer > 0 || app.phase !== 'chase') return;
        app.hearts = Math.max(0, Math.round((app.hearts - amount) * 4) / 4);
        app.damageTaken = (app.damageTaken || 0) + amount;
        if (typeof renderTopRightHearts === 'function') renderTopRightHearts();
        if (app.hearts <= 0 && typeof onHeartsZeroFinishRun === 'function') onHeartsZeroFinishRun();
      },

      // Unit normal from the monster to the rider, including a landing or swept
      // ram whose centres coincide. There is no geometric entry face at zero
      // distance: use the previous travel direction (or the parked rider's
      // heading) to separate it backwards instead of leaving it inside.
      bossNormal(dx, dz) {
        const d = Math.hypot(dx, dz);
        if (d > 0) return { x: dx / d, z: dz / d };
        const v = Math.hypot(this.vx, this.vz);
        if (v > 0) return { x: -this.vx / v, z: -this.vz / v };
        return { x: -Math.sin(app.heading), z: -Math.cos(app.heading) };
      },

      // Radius of the body's ellipse along the same unit normal used for
      // separation, including exact centre contacts in pre-chase and escape.
      ellipseContactR(b, px, pz, a, c) {
        const { x, z } = this.bossNormal(px - b.x, pz - b.z);
        const lx = x * Math.cos(b.yaw) - z * Math.sin(b.yaw), lz = x * Math.sin(b.yaw) + z * Math.cos(b.yaw);
        return (a * c) / Math.sqrt(c * c * lx * lx + a * a * lz * lz);
      },

      grind: null,
      updateGrind(dt, pRad) {
        const g = this.grind;
        if (!g) return;
        const b = world.boss;
        const pushing = (app.keys.up || app.touch.up || app.autoGas) && !(app.keys.down || app.touch.down);
        if (!b || b.defeated || app.mode !== 'driving' || !pushing) { this._endGrind(b); return; }
        g.t -= dt;
        const dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz);
        const contact = (b.hitR || 4.35) + pRad + 0.5;
        if (d > contact + 7 || g.t <= 0) { this._endGrind(b); return; }
        // Stay pressed against the monster.
        this.bossHitCooldown = Math.max(this.bossHitCooldown, 0.4);  // the latch replaces normal contact checks
        const { x: ux, z: uz } = this.bossNormal(dx, dz), nd = d + (contact - d) * followK(9, dt);
        app.px = b.x + ux * nd; app.pz = b.z + uz * nd;
        const bs = b.curSpd || 8;
        app.speed = Math.min(Math.max(app.speed, bs + 1), bs + 3);
        this.vx = Math.sin(app.heading) * app.speed; this.vz = Math.cos(app.heading) * app.speed;
        this.impVx *= 0.5; this.impVz *= 0.5;
        g.next -= dt;
        if (g.next <= 0) {
          g.next = 0.15; g.ticks++;
          const power = (1 + ((typeof SpecialStages !== 'undefined' && SpecialStages.perks().power) || 0)) * Parts.ramMult();
          const dmg = Math.max(1, Math.round((2 + g.ticks * 0.4) * PaceDirector.damageMult(b) * power));
          b.hp = Math.max(0, b.hp - dmg);
          b.stunTimer = Math.max(b.stunTimer || 0, 0.22);
          RamCombo.addHit();
          const hx = b.x + ux * (b.hitR || 4.35) * 0.8, hz = b.z + uz * (b.hitR || 4.35) * 0.8;
          SparkFX.burst(hx, 1.0, hz, 0xffd27a, 28, 18, { up: 0.5, hot: 4.5 });
          FeelFX.rollTrauma = Math.min(1, FeelFX.rollTrauma + 0.18);
          this.camTrauma = Math.min(1, this.camTrauma + 0.14);
          if (typeof SfxBank !== 'undefined') SfxBank.play(SfxBank.pick('metal_med', 3), { gain: 0.42, rate: 1.15 + g.ticks * 0.05, rateVar: 0.06 });
          try { if (navigator.vibrate) navigator.vibrate(14); } catch (e) {}
          ComicHit.word(hx, 2.4, hz, g.ticks % 2 === 0 ? (g.ticks >= 5 ? 'DRRRAK!!' : 'DRRK!') : null, g.ticks >= 5 ? 'big' : 'combo', dmg);
          ImpactFeel.tick(b, hx, hz, ux, uz, g.ticks);
          if (b.hp <= 0 && typeof onBossBustedVictory === 'function') { this.grind = null; onBossBustedVictory(); return; }
          if (g.ticks >= 5) this._endGrind(b);
        }
      },
      _endGrind(b) {
        if (!this.grind) return;
        const ticks = this.grind.ticks;
        this.grind = null;
        // Breaking away is not a new crash: no glancing-hit penalty right after the latch.
        this.bossHitCooldown = Math.max(this.bossHitCooldown, 1.0);
        if (b && !b.defeated) {
          b.escapeSurgeTimer = Math.max(b.escapeSurgeTimer || 0, (CHALLENGE_PROFILE.escapeSurgeSec || 1.45) * 0.8);
          const { x: ux, z: uz } = this.bossNormal(app.px - b.x, app.pz - b.z), blow = ticks >= 3;
          this.impVx = ux * (blow ? 13.5 : 8); this.impVz = uz * (blow ? 13.5 : 8);
          if (blow) {
            // Pushed all the way through: the last heave throws the monster off down the road and you spring back.
            const R = b.hitR || 4.35, hx = b.x + ux * R * 0.8, hz = b.z + uz * R * 0.8, ride = Impact.ride(), heavy = Math.max(1, MonsterKit.mass(b.spec));
            const kick = Math.min(40, 16 + 22 / Math.sqrt(heavy));
            b.knockVx = -ux * kick; b.knockVz = -uz * kick; b.stunTimer = Math.max(b.stunTimer || 0, 0.3); b.spinEffect = 1.25;
            app.speed *= 0.72; this.suspPitchVel = -3.8; this.squash = 0.28;
            const p = Impact.hit({ x: hx, y: 1.4, z: hz, nx: ux, nz: uz, vn: 26, m1: ride.m, m2: heavy, a: ride.mat, b: 'metal', boost: 1.6 });
            FeelFX.bossHit(b, hx, 1.4, hz, false, false);
            this.addImpactFeedback(hx, 1.35, hz, Math.min(1.5, 0.2 + p.mag), '#fde047', 'prop', ux, 1);
            ImpactFeel.bump(b, hx, hz, ux, uz, 1.5);
            FXPool.spawnGroundKick(hx, 0.35, hz, 11);
          }
        }
      },

      // Where a collision costs hearts: the chase, the free ride before it (owner, 2026-12) and every bonus stage.
      // Not in the training ground, a countdown, the city drive (it has no hearts) or the first ride's lesson.
      costsHearts() {
        if (['training', 'trainchase', 'countdown', 'bonusintro'].includes(app.phase)) return false;
        if (app.phase === 'cruise' || app.phase === 'warning') return !app.cityDrive && !CoachTutorial.active;
        return true;
      },

      losePlayerHearts(heartDelta, hitX, hitZ, slowSec, fromMonster, what) {
        if (app.mode !== 'driving' || app.invulnTimer > 0 || heartDelta <= 0) return;
        if (app.superDashTimer <= 0) app.boostGauge = Math.max(0, (app.boostGauge || 0) - 10);  // a hit knocks the gauge back
        if (!this.costsHearts()) return;
        const loss = Math.max(0.25, Math.round(heartDelta * Parts.damageTakenMult() * GameMode.cur().dmg * (fromMonster ? MonsterKit.damageMult() : 1) * 4) / 4);
        app.hearts = Math.max(0, Math.round((app.hearts - loss) * 4) / 4);
        app.invulnTimer = 1.15 + Parts.extraInvuln();
        if (fromMonster && world.boss && world.boss.life) world.boss.life.tauntT = 1.8;   // it is pleased with itself
        app.hurtWinceTimer = 1.35;
        app.hitCombo = 0;
        RamCombo.reset();
        app.telemetry.crashesTaken = (app.telemetry.crashesTaken || 0) + 1;
        if (fromMonster) app.telemetry.monsterHits = (app.telemetry.monsterHits || 0) + 1; else app.telemetry.trafficHits = (app.telemetry.trafficHits || 0) + 1;
        app.damageTaken = (app.damageTaken || 0) + loss;

        if (app.mountId !== 'hippo' && slowSec > 0) {
          app.damageSlowTimer = Math.max(app.damageSlowTimer, slowSec);
        }

        const lostRatio = 1.0 - (app.hearts / Math.max(1, app.maxHearts));
        const activeM = mountMeshes[app.mountId];
        {
          const hx = hitX === undefined ? app.px : hitX, hz = hitZ === undefined ? app.pz : hitZ, dx = app.px - hx, dz = app.pz - hz, dl = Math.hypot(dx, dz);
          if (dl > 0.05) RideDamage.take(hx, hz, dx / dl, dz / dl, 0.65 + loss * 0.9);
          else RideDamage.take(app.px + Math.sin(app.heading), app.pz + Math.cos(app.heading), -Math.sin(app.heading), -Math.cos(app.heading), 0.65 + loss * 0.9);   // no side given: the nose takes it
        }
        const mHex = (activeM && activeM.userData && activeM.userData.primaryHex) || 0xf43f5e;
        FXPool.spawnMetalDebris(hitX || app.px, 1.0, hitZ || app.pz, mHex, 0xf8fafc, 6);
        syncMascotExpressionAndHeartDamage(false, performance.now() * 0.001);

        // Red at the edge the blow came from; the middle stays clear, to show what it does to the ride.
        ScreenFlash.set(0.12, '#ef4444');
        if (hitX !== undefined) ScreenFlash.from(hitX, hitZ, 0.55 + loss * 0.3);
        SoundStudio.playDamageHit();
        FeelFX.hurt(loss);
        // The hearts in the corner show the cost; only a named blow (the final boss's) is written out.
        if (what) FXPool.addFloatingText(what, '#fb7185');

        const rack = document.getElementById('topRightHeartsRack');
        if (rack) {
          rack.classList.remove('hearts-shake');
          void rack.offsetWidth;
          rack.classList.add('hearts-shake');
        }
        if (typeof renderTopRightHearts === 'function') renderTopRightHearts();

        if (app.hearts <= 0 && typeof onHeartsZeroFinishRun === 'function') {
          onHeartsZeroFinishRun();
        }
      },

      addImpactFeedback(worldX, worldY, worldZ, magnitude, flashColor, sfxKind, whipDirX, whipDirY) {
        const mag = Math.min(1.6, Math.max(0.25, magnitude));
        this.camTrauma = Math.min(1.0, this.camTrauma + mag * 0.68);
        this.camWhipVelX += (whipDirX || (Math.random() - 0.5) * 2) * mag * 14.0;
        this.camWhipVelY += (whipDirY || 0.8) * mag * 9.5;
        this.camFovKick = Math.max(this.camFovKick, mag * 11.5);

        if (mag >= 0.55) {
          ScreenFlash.set(Math.min(0.18, mag * 0.12), typeof flashColor === 'string' ? flashColor : '#fde047');
        }
        this.squashVel -= mag * 5.2;
        const hexNum = typeof flashColor === 'number' ? flashColor : 0xfacc15;
        FXPool.spawnBurst(worldX, worldY, worldZ, hexNum, Math.floor(6 + mag * 8));
        FXPool.spawnGroundKick(worldX, Math.max(0.15, worldY * 0.4), worldZ, 2.5 + mag * 3.0);
        FXPool.spawnSkidMark(app.px, app.pz, app.heading, 0x0f172a);
        FXPool.addImpactBurst2D(worldX, worldY, worldZ, typeof flashColor === 'string' ? flashColor : '#fde047', mag);
        if (mag > 0.35) FeelFX.vibrate(Math.round(28 + mag * 36));
        FeelFX.impact(worldX, worldY, worldZ, mag, flashColor);
        SoundStudio.playCollisionImpact(mag, sfxKind || 'vehicle');
      },

      handleSpaceDown() {
        if (app.mode === 'bossIntro') {
          if (typeof finishBossIntroAndStartChase === 'function') finishBossIntroAndStartChase();
          return;
        }
        if (app.mode === 'highlightReplay' || (app.mode === 'finalTakedownCam' && (app.takedownCamElapsed || 0) > 1.0)) {
          if (typeof finishHighlightReplayToPoster === 'function') finishHighlightReplayToPoster();
          return;
        }
        if (app.mode !== 'driving') return;
        const nowMs = performance.now();
        const deltaMs = nowMs - this.lastSpaceTapMs;
        const m = MOUNTS[app.mountId];

        if (!this.grounded && app.mountId === 'bike' && this.airJumpsLeft > 0) {
          this.airJumpsLeft--;
          this.vy = m.jumpVel * 0.96;
          this.trickSpinActive = true;
          this.trickSpinAngle = 0;
          if (app.superDashTimer <= 0 && app.boostTimer <= 0) app.boostGauge = Math.min(100, app.boostGauge + 5);
          SoundStudio.playDoubleJumpFlip();
          SoundStudio.playFemalePraise('jump');
          FXPool.spawnGroundKick(app.px, Math.max(0.3, app.py), app.pz, 4.2);
          FXPool.addFloatingText('🚲 2X JUMP!', '#34d399');
        }

        if (deltaMs <= 680) {
          this.secondPressArmed = true;
          this.secondPressHoldSec = 0;
          this.lastSpaceTapMs = -9999;
          return;
        }

        this.lastSpaceTapMs = nowMs;
        this.secondPressArmed = false;

        if (this.grounded || app.py <= 0.35) {
          CoachTutorial.notify('jump');
          this.vy = m.jumpVel || 10.5;
          this.grounded = false;
          this.airJumpsLeft = m.maxAirJumps || 0;
          this.squash = -0.26;
          this.suspPitch = -0.22;

          if (m.jumpForwardBoost) {
            app.speed = Math.min(m.boostKmh * KMH_TO_MPS, app.speed + m.jumpForwardBoost);
          }

          if (app.mountId === 'car') {
            this.barrelRollActive = true;
            this.barrelRollAngle = 0;
            SoundStudio.playDoubleJumpFlip();
            FXPool.spawnGroundKick(app.px, 0.15, app.pz, 4.4);
          } else if (app.mountId === 'hippo') {
            this.hippoSlamArmed = true;
            SoundStudio.playJumpSpring();
            FXPool.spawnGroundKick(app.px, 0.15, app.pz, 4.6);
          } else {
            SoundStudio.playJumpSpring();
            FXPool.spawnGroundKick(app.px, 0.15, app.pz, 4.0);
          }
        }
      },

      handleSpaceUp() {
        // A quick double tap (second press released at once) also dashes; holding keeps it going.
        if (this.secondPressArmed && !this.holdDashActive && app.mode === 'driving' && !app.paused) this.activateDashSurge();
        this.secondPressArmed = false;
        this.secondPressHoldSec = 0;
        this.holdDashActive = false;
      },

      onMountLanded(impactVy, inShallows) {
        this.barrelRollActive = false; this.barrelRollAngle = 0;
        this.trickSpinActive = false; this.trickSpinAngle = 0;
        // Physical spring-damper compression + rubber tire thump on landing!
        if (impactVy > 2.2) {
          const landMag = Math.min(1.1, impactVy / 14.0);
          this.squash = Math.max(this.squash, 0.16 + landMag * 0.22);
          this.suspPitchVel += landMag * 2.6;
          this.suspVertVel = Math.max(this.suspVertVel, landMag * 1.15);
          if (!inShallows) {
            SoundStudio.playCurbSuspensionThump(landMag * 0.95);
            if (this.surfKind !== 'offroad') FXPool.spawnDriftPuff(app.px, 0.16, app.pz, 0xe2e8f0);   // grass landings: RoadFeel's burst
          }
        }

        if (app.mountId === 'hippo' && this.hippoSlamArmed && impactVy > 5.0) {
          this.hippoSlamArmed = false;
          this.camTrauma = Math.max(this.camTrauma, 0.62);
          SoundStudio.playHippoBellySlam();
          FXPool.spawnGroundKick(app.px, 0.2, app.pz, 10.5);
          FXPool.spawnBurst(app.px, 0.8, app.pz, 0x22d3ee, 28);
          FXPool.addImpactBurst2D(app.px, 0.5, app.pz, '#c084fc', 1.1);
          world.aiCars.forEach((ac) => {
            const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
            const d = Math.hypot(dx, dz);
            if (d < 10.5 && d > 0.1) {
              ac.knockVx = (dx / d) * 24; ac.knockVy = 13; ac.knockVz = (dz / d) * 24;
              ac.spinVel = 10.5; ac.stunTimer = 2.1; ac.hitCooldown = 0.8;
              CrumpleEngine.deformVehicle(ac.mesh, app.px, app.pz, 0.8, 0.5);
            }
          });
          if (world.boss && !world.boss.defeated) {
            const db = Math.hypot(world.boss.x - app.px, world.boss.z - app.pz);
            if (db < 14.5) {
              world.boss.hp = Math.max(0, world.boss.hp - 30);
              world.boss.stunTimer = Math.max(world.boss.stunTimer, 0.9);
              if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(world.boss, false);
              CrumpleEngine.deformVehicle(world.boss.mesh, app.px, app.pz, 1.5, 1 - world.boss.hp / world.boss.maxHp);
              FXPool.spawnMetalDebris(world.boss.x, 1.2, world.boss.z, world.boss.spec.primaryHex, 0xfacc15, 10);
              SoundStudio.playFemalePraise('hit');
              FXPool.addFloatingText('🦛 SLAM!!', '#e879f9');
              if (world.boss.hp <= 0 && typeof onBossBustedVictory === 'function') onBossBustedVictory();
            }
          }
        } else if (inShallows && impactVy > 4.0) {
          SoundStudio.playSplash();
          FXPool.spawnBurst(app.px, 0.4, app.pz, 0xe0f2fe, 24);
        }
      },

      triggerDinoUltrasonicRoar() {
        SoundStudio.playDinoRoarWave();
        const fwdX = Math.sin(app.heading), fwdZ = Math.cos(app.heading);
        world.aiCars.forEach((ac) => {
          const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
          const dist = Math.hypot(dx, dz);
          if (dist < 26 && dist > 0.5 && (dx * fwdX + dz * fwdZ) / dist > 0.42) {
            const sideSign = (dx * fwdZ - dz * fwdX) >= 0 ? 1 : -1;
            ac.knockVx = fwdX * 18 + fwdZ * sideSign * 15;
            ac.knockVy = 10.0;
            ac.knockVz = fwdZ * 18 - fwdX * sideSign * 15;
            ac.spinVel = sideSign * 11; ac.stunTimer = 2.1; ac.hitCooldown = 0.9;
          }
        });
      },

      activateDashSurge() {
        if (app.superDashTimer > 0) return;
        const m = MOUNTS[app.mountId];
        const isMaxSuper = app.boostGauge >= 99.5;

        if (!isMaxSuper && app.boostGauge < 30) {
          this.holdDashActive = false;
          SoundStudio.playBoostEmptyClick();
          FXPool.addFloatingText(app.lang === 'en' ? '⚡ GAUGE TOO LOW' : '⚡ 게이지가 부족해요', '#fca5a5');
          if (typeof FirstRun !== 'undefined' && FirstRun.dashTooLow) FirstRun.dashTooLow();
          return;
        }

        if (!this.grounded && this.vy > 2.5) this.vy *= 0.35;
        app.telemetry.boostsUsed = (app.telemetry.boostsUsed || 0) + 1;
        CoachTutorial.notify('dash');

        if (isMaxSuper) {
          app.damageSlowTimer = 0;
          app.superDashTimer = 2.85;
          app.boostTimer = 2.85;
          app.boostRechargeDelay = 2.10;
          this.holdDashActive = true;
          this.actionAnimTimer = 1.45;
          this.squash = 0.30;
          this.suspPitch = -0.20;
          this.camTrauma = Math.max(this.camTrauma, 0.62);
          this.camFovKick = 22.0;
          ScreenFlash.set(0.30, '#e879f9');
          app.speed = Math.max(app.speed, m.superBoostKmh * KMH_TO_MPS * 0.96);

          SoundStudio.playSuperBoostSonicBoom(app.mountId);
          FeelFX.boostStart(true);
          SoundStudio.playMaleCommentary('hyper_warp', false);
          SoundStudio.playFemalePraise('warp');
          FXPool.spawnGroundKick(app.px, Math.max(0.2, app.py), app.pz, 13.5);
          FXPool.addImpactBurst2D(app.px, app.py + 1.0, app.pz, '#e879f9', 1.35);
          // A full gauge turns the dash into the mount's own skill.
          MountSkills.activate(false);
          try { if (navigator.vibrate) navigator.vibrate([40, 20, 80]); } catch (e) {}
        } else {
          app.boostGauge = Math.max(0, app.boostGauge - 24);
          app.boostTimer = 0.82;
          app.boostRechargeDelay = 1.75;
          this.holdDashActive = true;
          this.actionAnimTimer = 0.55;
          this.camFovKick = 7.5;
          app.speed = Math.max(app.speed, m.boostKmh * KMH_TO_MPS * 0.90);
          SoundStudio.playVoiceOrBoost(app.mountId);
          FeelFX.boostStart(false);
          if (app.mountId === 'dino') this.triggerDinoUltrasonicRoar();
          FXPool.spawnGroundKick(app.px, Math.max(0.2, app.py), app.pz, 5.8);
          FXPool.addFloatingText((app.lang === 'en' ? '💨 DASH!' : '💨 대시!'), '#38bdf8');
        }
      },

      // The run has ended (or paused) part-way through this frame: nothing more may happen to it.
      halted() { return app.mode !== 'driving' || app.paused || (typeof RunEnd !== 'undefined' && RunEnd.over()); },

      stepPhysics(dt, mount, steerInput, envInfo) {
        if (this.cannonWorld) this.cannonWorld.step(1 / 60, dt, 2);

        if (this.secondPressArmed && (app.keys.space || app.touch.action)) {
          this.secondPressHoldSec += dt;
          if (this.secondPressHoldSec >= 0.08 && !this.holdDashActive) {
            this.activateDashSurge();
            this.secondPressArmed = false;
          }
        }
        if (app.superDashTimer > 0 && app.hyperWarpTimer <= 0) {
          app.boostGauge = Math.max(0, app.boostGauge - (100 / 2.85) * dt);
          app.boostRechargeDelay = 2.05;
        } else if (this.holdDashActive && (app.keys.space || app.touch.boost || app.touch.action)) {
          if (app.boostGauge > 1.0) {
            app.boostGauge = Math.max(0, app.boostGauge - 36.0 * dt);
            app.boostTimer = Math.max(app.boostTimer, 0.22);
            app.boostRechargeDelay = 1.75;
          } else {
            app.boostGauge = 0;
            this.holdDashActive = false;
            app.boostTimer = Math.min(app.boostTimer, 0.08);
          }
        }

        if (this.barrelRollActive) {
          this.barrelRollAngle += dt * Math.PI * 3.9;
          if (this.barrelRollAngle >= Math.PI * 2) { this.barrelRollAngle = 0; this.barrelRollActive = false; }
        }
        if (this.trickSpinActive) {
          this.trickSpinAngle += dt * Math.PI * 4.3;
          if (this.trickSpinAngle >= Math.PI * 2) { this.trickSpinAngle = 0; this.trickSpinActive = false; }
        }

        if (this.playerBody) {
          this.playerBody.position.set(app.px, app.py + 0.85, app.pz);
          this.playerBody.velocity.set(this.vx, this.vy, this.vz);
          if (this.chassisContactMat) this.chassisContactMat.friction = this.surfaceMu * 0.85;
        }

        // Physical Curb Crossing Jolt, Bridge Expansion Joints & Surface Contact Spray!
        const spdAbs = Math.abs(app.speed);
        if (this.grounded && envInfo) {
          if (this.wasOnRoad !== envInfo.onRoad && spdAbs > 6.5 && envInfo.waterDepth <= 0.05) {
            const curbInt = Math.min(1.0, spdAbs / 38.0);
            this.suspVertVel += 1.55 * curbInt;
            this.suspRollVel += ((steerInput || (Math.random() > 0.5 ? 1 : -1)) * 2.35 * curbInt);
            this.camTrauma = Math.min(1.0, this.camTrauma + 0.15 * curbInt);
            SoundStudio.playCurbSuspensionThump(0.55 + curbInt * 0.45);
            if (envInfo.onRoad) FXPool.spawnSurfaceContactSpray(app.px, app.py + 0.12, app.pz, app.heading, spdAbs, 'asphalt', 0.65);
          }
          this.wasOnRoad = envInfo.onRoad;

          this.odomMeters += spdAbs * dt;
          const jointIdx = Math.floor(this.odomMeters / 22.0);
          if (jointIdx !== this.lastJointIdx) {
            this.lastJointIdx = jointIdx;
            if (envInfo.onBridge && spdAbs > 9.0) {
              this.suspPitchVel += 0.58;
              this.suspVertVel += 0.65;
              SoundStudio.playCurbSuspensionThump(0.32);
            }
          }

          // Continuous Exhaust Vapor/Smoke Puffs & Speed-Coupled Rear Dust Plumes!
          this.exhaustPuffClock -= dt;
          if (this.exhaustPuffClock <= 0 && (spdAbs > 1.5 || app.keys.up)) {
            this.exhaustPuffClock = app.mountId === 'car' ? (spdAbs > 24 ? 0.14 : 0.2) : 0.095;
            const cH = Math.cos(app.heading), sH = Math.sin(app.heading);
            if (app.mountId === 'car' && this.surfKind !== 'water') {   // no exhaust smoke with the pipes under water
              [-0.38, 0.38].forEach((exOff) => {
                FXPool.spawnDamageSmoke(
                  app.px + cH * exOff - sH * 2.05,
                  app.py + 0.36,
                  app.pz - sH * exOff - cH * 2.05,
                  app.hyperWarpTimer > 0 ? 0xe879f9 : (app.superDashTimer > 0 ? 0xfef08a : 0xe2e8f0),
                  !(app.hyperWarpTimer > 0 || app.superDashTimer > 0)
                );
              });
            }
            // Dust only off the tarmac; paved roads stay clean so the view behind the mount is clear.
            if (spdAbs > 8.5 && envInfo.waterDepth <= 0.05 && (this.surfKind === 'gravel' || this.surfKind === 'offroad')) {
              // gravel: soft dust behind the mount (grass is handled by RoadFeel, from the rear wheels)
              if (this.surfKind === 'gravel' && typeof RoadFeel !== 'undefined' && Math.random() < 0.5)
                RoadFeel.puff(app.px - sH * 1.45, app.py + 0.3, app.pz - cH * 1.45, -sH * 0, 0.6, 0, 0xcdb89a, 0.6, 2.2, 0.3, 0.7);
            }
          }

          // Continuous tire-ground friction marks & surface dust/smoke/mist!
          if (this.slipRatio > 0.28 && spdAbs > 7.5 && envInfo.waterDepth <= 0.05) {
            this.tireMarkClock -= dt;
            if (this.tireMarkClock <= 0) {
              this.tireMarkClock = 0.028;
              const markHex = envInfo.onRoad ? 0x0f172a : 0x57534e;
              FXPool.spawnSkidMark(app.px, app.pz, app.heading + this.driftSlip * 0.5, markHex, Math.min(0.78, 0.24 + this.slipRatio * 0.48));
            }
          }
          if (spdAbs > 6.0 && this.surfKind !== 'water' && this.surfKind !== 'offroad' && (this.slipRatio > 0.30 || this.surfKind === 'wet')) {
            this.surfaceSprayClock -= dt;
            if (this.surfaceSprayClock <= 0) {
              this.surfaceSprayClock = this.surfKind === 'offroad' ? 0.042 : 0.052;
              FXPool.spawnSurfaceContactSpray(app.px, app.py + 0.14, app.pz, app.heading, spdAbs, this.surfKind, this.slipRatio);
            }
          }
        }

        if (app.superDashTimer > 0 || app.boostTimer > 0.2) {
          if (app.mountId === 'car') {
            this.flameTrailClock -= dt;
            if (this.flameTrailClock <= 0) { this.flameTrailClock = 0.04; FXPool.spawnSkidMark(app.px, app.pz, app.heading, 0xf97316); }
          } else if (app.mountId === 'hippo') {
            if (Math.random() < 0.75) FXPool.spawnWaterSpray(app.px, Math.max(0.2, app.py + 0.6), app.pz, app.heading, Math.abs(app.speed) + 8);
          } else if (app.mountId === 'dino' && app.superDashTimer > 0) {
            this.dinoRoarClock -= dt;
            if (this.dinoRoarClock <= 0) { this.dinoRoarClock = 0.70; this.triggerDinoUltrasonicRoar(); }
          }
        }

        const hpRatio = app.hearts / Math.max(1, app.maxHearts);
        if (hpRatio < 0.65 && app.mode === 'driving') {
          this.playerSmokeClock -= dt;
          if (this.playerSmokeClock <= 0) {
            this.playerSmokeClock = hpRatio <= 0.35 ? 0.065 : 0.14;
            FXPool.spawnDamageSmoke(app.px, app.py + 0.95, app.pz, hpRatio <= 0.35 ? 0x334155 : 0xcbd5e1);
            if (hpRatio <= 0.35 && Math.random() < 0.45) {
              FXPool.spawnBurst(app.px, app.py + 0.8, app.pz, 0xf97316, 2);
            }
          }
        }

        if (envInfo && envInfo.waterDepth > 0.05 && app.py <= 0.15 && Math.abs(app.speed) > 2.0) {
          // (the spray itself comes from WaterSplashFX.drive)
          if (app.mountId === 'hippo' && app.superDashTimer <= 0 && app.boostTimer <= 0) app.boostGauge = Math.min(100, app.boostGauge + 4.0 * dt);
        }

        OpeningActionGuide.update(dt);
        ReplayDirector.recordFrame();

        const px = app.px, pz = app.pz;
        const pRad = mount.radius || 1.25;
        const isDashingAny = (app.superDashTimer > 0 || app.boostTimer > 0.15);

        if (this.collisionCooldown > 0) this.collisionCooldown -= dt;
        if (this.bossHitCooldown > 0) this.bossHitCooldown -= dt;
        this.updateGrind(dt, pRad);
        if (this.halted()) return;

        // =====================================================================
        // PURE KINETIC VEHICULAR COMBAT CLASH WITH CITY MONSTER BOSS!
        // =====================================================================
        if (world.boss && !world.boss.defeated && this.bossHitCooldown > 0 && !this.grind && !MonsterKit.charging(world.boss)) {
          const b = world.boss, dx = app.px - b.x, dz = app.pz - b.z, d = Math.hypot(dx, dz), R = pRad + (b.hitR || 4.35);
          if (d < R && Math.abs(app.py) < 5.2 && !(BossLife.isAirborne(b) && app.py < 1.2) && !MountSkills.ghosting()) {
            const n = this.bossNormal(dx, dz);
            this.holdOut(n.x, n.z, R - d, dt);
          }
        }
        if (world.boss && !world.boss.defeated && this.bossHitCooldown <= 0 && !MonsterKit.charging(world.boss)) {
          const b = world.boss;
          let dx = px - b.x, dz = pz - b.z;
          let dist = Math.hypot(dx, dz);
          const bossHitR = pRad + (b.hitR || 4.35);
          // Swept check: at dash and hyper speed the car can move several metres per frame (more on
          // slow phones), so test the closest approach during the frame, not just where it ended.
          if (dist >= bossHitR && this._sweepB === b && this._sweepPx != null) {
            const r0x = this._sweepPx - this._sweepBx, r0z = this._sweepPz - this._sweepBz;
            const mx = dx - r0x, mz = dz - r0z, mm = mx * mx + mz * mz;
            if (mm > 1e-4 && mm < 144) {   // ignore teleports (respawn, cutscenes): only real frame moves
              const t = Math.max(0, Math.min(1, -(r0x * mx + r0z * mz) / mm));
              const cx = r0x + mx * t, cz = r0z + mz * t, cd = Math.hypot(cx, cz);
              if (cd < bossHitR) { dx = cx; dz = cz; dist = cd; }
            }
          }
          this._sweepB = b; this._sweepPx = px; this._sweepPz = pz; this._sweepBx = b.x; this._sweepBz = b.z;

          // A pouncing / gliding monster is out of reach unless the player jumps too.
          const bossAirborne = BossLife.isAirborne(b) && app.py < 1.2;
          if (dist < bossHitR && Math.abs(app.py) < 5.2 && !bossAirborne) {
            const { x: ux, z: uz } = this.bossNormal(dx, dz);
            // the point of contact, on the skin of the monster (a sculpt is far wider than its middle)
            const skinR = Math.max(1.6, (b.life && b.life.foot ? b.hitR || 1.6 : 1.6) - 0.5);
            const hitWorldX = b.x + ux * skinR, hitWorldZ = b.z + uz * skinR;

            const pVelX = this.vx || (Math.sin(app.heading) * app.speed);
            const pVelZ = this.vz || (Math.cos(app.heading) * app.speed);
            const bVelX = Math.sin(b.yaw) * (b.curSpd || 22), bVelZ = Math.cos(b.yaw) * (b.curSpd || 22);

            // Capture the incoming direction before the collision impulse changes velocity.
            const lastRam = typeof FinalDuel !== 'undefined' && FinalDuel.b === b && FinalDuel.last && FinalDuel.canFinishRam(-ux, -uz, FinalDuel.last.t);
            const playerIntoBoss = pVelX * (-ux) + pVelZ * (-uz);
            const bossIntoPlayer = bVelX * ux + bVelZ * uz;
            const relImpactMps = Math.max(4.0, playerIntoBoss + bossIntoPlayer);

            const bFwdX = Math.sin(b.yaw), bFwdZ = Math.cos(b.yaw);
            const sideBroadside = Math.abs(ux * bFwdZ - uz * bFwdX);
            const atkMass = Math.max(CHALLENGE_PROFILE.minAttackMass || 1.0, mount.massFactor || 1.0, (b.spec && b.spec.isFinal) ? 1.2 : 0);

            const isHyperWarpNow = (app.hyperWarpTimer > 0);
            const isSuperDashHit = (app.superDashTimer > 0 || isHyperWarpNow);
            const playerAttackPower =
              (isSuperDashHit ? 110.0 : 0) +
              playerIntoBoss * atkMass *
              (isSuperDashHit ? 2.55 : (isDashingAny ? 1.42 : 1.0)) +
              (this.barrelRollActive || !this.grounded ? 14.0 : 0) +
              sideBroadside * 10.5;

            const bossCounterPower =
              Math.max(0, bossIntoPlayer) * (b.aiState === 'NITRO_DASH' ? 1.25 : 0.95);

            const relImpactKmh = relImpactMps * 3.6;
            const minFullKmh = CHALLENGE_PROFILE.minFullHitKmh || 34.0;
            if (typeof FinalDuel !== 'undefined' && FinalDuel.armored(b)) {
              // Final duel: armour everywhere but the red weak points. A clang and a bounce, no damage either way.
              this.bossHitCooldown = 0.55;
              app.px = b.x + ux * (bossHitR + 0.65); app.pz = b.z + uz * (bossHitR + 0.65);
              this.impVx = ux * 18; this.impVz = uz * 18;
              app.speed *= 0.5;
              this.vx = Math.sin(app.heading) * app.speed; this.vz = Math.cos(app.heading) * app.speed;
              Impact.hit({ x: app.px - ux * 1.5, y: 1.4, z: app.pz - uz * 1.5, nx: ux, nz: uz, vn: Math.max(10, relImpactMps), m1: mount.massFactor || 1, m2: MonsterKit.mass(b.spec), a: Impact.ride().mat, b: 'metal' });
              FXPool.spawnBurst(app.px - ux * 1.5, 1.6, app.pz - uz * 1.5, 0xe0f2fe, 12);
            } else if (isSuperDashHit || (playerAttackPower >= bossCounterPower * (CHALLENGE_PROFILE.counterRatio || 0.58) && playerIntoBoss > 4.8 && relImpactKmh >= minFullKmh)) {
              this.bossHitCooldown = CHALLENGE_PROFILE.cleanHitCooldown || 1.85;
              // Impact physics. Impulse along the contact normal: J = (1 + e) * mu * v_n, where
              // mu = mP * mB / (mP + mB) is the reduced mass and v_n the closing speed. Damage follows J,
              // so a heavier mount, a faster closing speed (head-on is fastest but hurts you too), a hit
              // into the monster's flank and a long straight run-up all count.
              // Against the final boss the light bike hits as if a little heavier: on its true weight
              // its rams only chipped the armour and the duel ran out of time.
              const mP = Math.max(mount.massFactor || 1, (b.spec && b.spec.isFinal) ? 1.2 : 0), mB = MonsterKit.mass(b.spec);
              const vN = Math.max(0, playerIntoBoss + bossIntoPlayer);
              const muRed = mP * mB / (mP + mB);
              const impulseJ = 1.35 * muRed * vN;
              const runUpMul = 1 + Math.min(0.3, (MountSkills.runUp || 0) / 250);
              const sideMul = 1 + 0.35 * sideBroadside;
              const baseRawDmg = (6 + impulseJ * 1.0) * runUpMul * sideMul;
              const baseClamped = Math.min(64, Math.max(16, Math.round(baseRawDmg)));
              b._lastImpulse = impulseJ; b._lastMass = mB;
              if (runUpMul > 1.12 || sideMul > 1.25) {
                const tags = [];
                if (runUpMul > 1.12) tags.push(app.lang === 'en' ? `run-up +${Math.round((runUpMul - 1) * 100)}%` : `도움닫기 +${Math.round((runUpMul - 1) * 100)}%`);
                if (sideMul > 1.25) tags.push(app.lang === 'en' ? `flank +${Math.round((sideMul - 1) * 100)}%` : `측면 +${Math.round((sideMul - 1) * 100)}%`);
                FXPool.addFloatingText(tags.join(' · '), '#fef08a');
              }
              MountSkills.runUp = 0;
              let finalDmg = isSuperDashHit ? (baseClamped * 2) : baseClamped;

              // TACTICAL STRATEGY #1: BRIDGE RING-OUT TAKEDOWN (`다리 밑으로 추락 격파!`)!
              const bEdge = world.edges[b.edgeIdx];
              const latPushOnBridge = bEdge && bEdge.isBridge
                ? Math.abs((-ux) * bEdge.nx + (-uz) * bEdge.nz)
                : 0;
              // A side hit on a bridge is a finisher: once the monster is down to 40% it goes over the
              // railing into the river; before that the railing slam only does heavy extra damage.
              // Only over real water: some mapped bridges are overpasses with ground below.
              const bridgeSide = bEdge && bEdge.isBridge && isWaterAt(b.x - ux * (bEdge.halfW + 8), b.z - uz * (bEdge.halfW + 8)) && (latPushOnBridge > 0.36 || Math.abs(b.laneOffset) > bEdge.halfW * 0.52 || isHyperWarpNow);
              if (bridgeSide && !(b.hp <= b.maxHp * 0.4 || isHyperWarpNow)) {
                finalDmg += Math.round(b.maxHp * 0.25);
                FXPool.addFloatingText(app.lang === 'en' ? '🌉 RAILING SLAM! Once more to throw it off!' : '🌉 난간 충돌! 한 번 더 밀면 추락!', '#38bdf8');
                FXPool.spawnGroundKick(b.x, 0.4, b.z, 9);
              }
              if (bridgeSide && (b.hp <= b.maxHp * 0.4 || isHyperWarpNow)) {
                b.hp = 0;
                b.bridgeRingOut = true;
                b.ringOutDirX = -ux; b.ringOutDirZ = -uz;
                SoundStudio.playHeavyMetalCrash(1.6, false);
                SoundStudio.playSplash();
                SoundStudio.playMaleCommentary('bridge_ko', true);
                SoundStudio.playFemalePraise('bridge_ko');
                FXPool.addFloatingText('🌉 BRIDGE KNOCKOUT!!', '#38bdf8');
                this.addImpactFeedback(hitWorldX, 1.5, hitWorldZ, 1.6, '#38bdf8', 'vehicle', ux, 1.1);
                if (typeof onBossBustedVictory === 'function') onBossBustedVictory();
                return;
              }

              app.hitCombo = Math.min(6, (app.hitCombo || 0) + 1);
              finalDmg = Math.round(finalDmg * RamCombo.onHit() * (1 + ((typeof SpecialStages !== 'undefined' && SpecialStages.perks().power) || 0)) * Parts.ramMult() * (mount.ramMult || 1));
              MountSkills.onBossRam();
              finalDmg = Math.round(finalDmg * BossLife.damageMult(b, ux, uz) * MountSkills.damageMult() * PaceDirector.damageMult(b));
              // Last-seconds comeback: a clean ram into the monster's rear can roll a CRITICAL.
              const rearDot = ux * bFwdX + uz * bFwdZ;  // u points monster -> player
              let isCrit = false;
              if (app.phase === 'chase' && app.timeLeft < 12 && !b.practice && rearDot < -0.55 && relImpactKmh > 45 && Math.random() < 0.4) {
                isCrit = true;
                finalDmg = Math.max(finalDmg * 3, Math.round(b.maxHp * 0.32));
              }
              if (MountSkills.bulldozing()) b.wallSlamArmed = 1.6;
              if (lastRam) FinalDuel._lastRam = true;
              b.hp = Math.max(0, b.hp - finalDmg);
              if (lastRam) FinalDuel._lastRam = false;
              BossLife.onHit(b, ux, uz, finalDmg);
              if (!isSuperDashHit) MountSkills.gain(RamCombo.count > 1 ? 25 : 20);
              b.stunTimer = 0.28;
              b.escapeSurgeTimer = CHALLENGE_PROFILE.escapeSurgeSec || 1.45;
              b.aiState = 'NITRO_DASH';
              b.spinEffect = 1.25;
              // Elastic Momentum Transfer: punches Boss forward/sideways (`20~48 m/s`) while recoiling player cleanly (`13.5 m/s`)!
              // Knockback is the velocity change J / mB: light monsters fly (into walls), heavy ones barely budge.
              const knockMag = Math.min(isSuperDashHit ? 56 : 44, (8 + (b._lastImpulse || 20) / (b._lastMass || 1) * 1.3) * (isSuperDashHit ? 1.6 : 1.0));
              b.knockVx = -ux * knockMag;
              b.knockVz = -uz * knockMag;
              b.wallSlamArmed = isSuperDashHit ? 1.40 : 1.05;
              if (isSuperDashHit) b.stunTimer = 0.65;
              app.telemetry.cleanHits = (app.telemetry.cleanHits || 0) + 1;
              Journey.ram();

              if (b.hp > 0 && b.hp <= b.maxHp * 0.30) {
                SoundStudio.playMaleCommentary('critical', false);
              }

              if (app.superDashTimer > 0.18) { app.superDashTimer = 0.18; app.boostGauge = 0; app.boostRechargeDelay = 1.25; }
              if (app.boostTimer > 0.20) app.boostTimer = 0.20;

              const bossDmgRatio = 1.0 - (b.hp / Math.max(1, b.maxHp));
              if (typeof detachBossArmorPanelsForHp === 'function') detachBossArmorPanelsForHp(b, false);
              CrumpleEngine.deformVehicle(b.mesh, hitWorldX, hitWorldZ, Math.min(1.9, 0.6 + finalDmg / 70) * (isSuperDashHit ? 1.25 : 1.0), bossDmgRatio, { x: -ux, z: -uz });
              MonsterWounds.mark(b, CrumpleEngine.at || { x: hitWorldX, y: 1.4, z: hitWorldZ }, finalDmg / Math.max(1, b.maxHp));
              RideDamage.take(hitWorldX, hitWorldZ, ux, uz, isSuperDashHit ? 0.8 : Math.min(2, 0.9 + relImpactMps / 34), true);
              // The sound, the sparks and the scrap of a ram come from the same numbers as its damage: the two masses
              // and the closing speed. A clean ram is never a tap, whatever the speeds were (both usually go the same way).
              const hitP = Impact.hit({ x: hitWorldX, y: 1.4, z: hitWorldZ, nx: ux, nz: uz, vn: Math.max(16, vN), m1: mP, m2: mB, a: Impact.ride().mat, b: 'metal',
                boost: 1.5 * (isSuperDashHit ? 2 : 1) * (isCrit ? 1.5 : 1) * (1 + 0.12 * Math.max(0, RamCombo.count - 1)) });
              FeelFX.bossHit(b, hitWorldX, 1.4, hitWorldZ, isSuperDashHit, b.hp <= 0);
              // The word over the monster uses the same count as the combo counter on screen (rams, not grind ticks).
              if (RamCombo.count >= 2 && !isCrit) ComicHit.word(hitWorldX, 2.6, hitWorldZ, `${RamCombo.count} HIT COMBO!`, RamCombo.count >= 3 ? 'big' : 'combo', finalDmg);
              else ComicHit.show(hitWorldX, 2.6, hitWorldZ, isCrit ? 'crit' : (isSuperDashHit || finalDmg >= 40 ? 'big' : 'hit'), { dmg: finalDmg });
              ImpactFeel.ram(b, hitWorldX, hitWorldZ, ux, uz, RamCombo.count, isSuperDashHit, finalDmg);
              if (isCrit) {
                FeelFX.flash = Math.max(FeelFX.flash, 0.45); FeelFX.flashColor.setHex(0xfde047);
                FeelFX.rollTrauma = 1; this.camTrauma = Math.max(this.camTrauma, 0.9);
                FXPool.spawnGroundKick(hitWorldX, 0.4, hitWorldZ, 18);
                FXPool.addFloatingText(app.lang === 'en' ? '💥 CRITICAL! COMEBACK HIT!' : '💥 크리티컬! 일발 역전!', '#fde047');
              }
              {   // scrap is squeezed out along the contact plane, to both sides, and some goes on with the monster: none of it at the camera
                const nScrap = Math.round(14 + 44 * hitP.crumple), side = Math.round(nScrap * 0.4);
                FXPool.spawnMetalDebris(hitWorldX, 1.85, hitWorldZ, b.spec.primaryHex, b.spec.accentHex, side, { x: -uz - ux * 0.3, z: ux - uz * 0.3 });
                FXPool.spawnMetalDebris(hitWorldX, 1.85, hitWorldZ, b.spec.primaryHex, b.spec.accentHex, side, { x: uz - ux * 0.3, z: -ux - uz * 0.3 });
                FXPool.spawnMetalDebris(hitWorldX, 2.1, hitWorldZ, b.spec.primaryHex, b.spec.accentHex, nScrap - side * 2, { x: -ux, z: -uz });
              }
              FXPool.spawnBurst(hitWorldX, 2.1, hitWorldZ, 0xfef08a, isSuperDashHit ? 24 : 12);
              FXPool.spawnGroundKick(hitWorldX, 0.35, hitWorldZ, isSuperDashHit ? 12 : 7.0);
              if (isSuperDashHit) {
                FXPool.spawnGroundKick(hitWorldX, 0.6, hitWorldZ, 14.0);
              }

              const isBrutalHeadOn = (bossIntoPlayer > 15.0 && !isSuperDashHit);
              if (isBrutalHeadOn) {
                this.losePlayerHearts(0.5, hitWorldX, hitWorldZ, 0.5);
                if (b.hp > 0 && this.halted()) return;
              }

              app.px = b.x + ux * (bossHitR + 1.25);
              app.pz = b.z + uz * (bossHitR + 1.25);
              // Ramming costs the rammer a little too (not while invincible).
              // Not against the final boss: there the danger is its attacks, and you bounce off and ram again and again.
              if (!isSuperDashHit && !MountSkills.ghosting() && RamCombo.count <= 1 && !(typeof FinalDuel !== 'undefined' && FinalDuel.b === b)) this.chipHearts(0.25);  // chain links are free
              if (b.hp > 0 && this.halted()) return;
              // Keep pushing after a clean ram: the mount stays latched to the monster and grinds
              // it for a few rapid ticks ("drrrrk"), each one a small hit in the combo.
              // Not against the final boss: it barely moves, so the latch would pin the racer to its
              // crawl speed and the ram would feel like hitting a wall. There you bounce off and come again.
              const grinding = b.hp > 0 && !isSuperDashHit && !(typeof FinalDuel !== 'undefined' && FinalDuel.b === b);
              this.impVx = ux * (grinding ? 4.5 : 13.5);
              this.impVz = uz * (grinding ? 4.5 : 13.5);
              if (grinding) {
                this.grind = { t: 1.2, ticks: 0, next: 0.18 };
                b.knockVx *= 0.6; b.knockVz *= 0.6;
              }
              this.suspPitchVel = -3.8;
              this.squash = 0.28;
              // The rammer loses speed in proportion to the mass it hit (J / mP).
              const keep = Math.min(1.1, 0.7 + 0.3 * mP / (b._lastMass || 1));
              const vsFinal = typeof FinalDuel !== 'undefined' && FinalDuel.b === b;
              app.speed *= vsFinal ? 0.62 : (grinding ? 0.78 : 0.44) * keep;
              this.vx = Math.sin(app.heading) * app.speed;
              this.vz = Math.cos(app.heading) * app.speed;

              if (b.hp <= 0 && typeof onBossBustedVictory === 'function') {
                this.addImpactFeedback(hitWorldX, 1.35, hitWorldZ, Math.min(1.8, 0.3 + hitP.mag), isSuperDashHit ? '#e879f9' : '#fde047', 'prop', ux, 1.15);
                // A K.O. from the recoil in this same frame gives way to the win (see RunEnd).
                onBossBustedVictory();
                return;
              } else {
                SoundStudio.playFemalePraise('hit');
                this.addImpactFeedback(hitWorldX, 1.35, hitWorldZ, Math.min(1.75, 0.25 + hitP.mag), isSuperDashHit ? '#e879f9' : '#fde047', 'prop', ux, isSuperDashHit ? 1.25 : 0.95);
                const comboTag = '';
                FXPool.addFloatingText(isSuperDashHit ? `💥 SUPER 2X!! -${finalDmg}!${comboTag}` : `💥 CRUSH -${finalDmg}!${comboTag}`, isSuperDashHit ? '#f0abfc' : '#fde047');
              }
            } else {
              this.bossHitCooldown = 0.65;
              const chipDmg = Math.max(8, Math.round(relImpactMps * 0.25));
              if (lastRam) FinalDuel._lastRam = true;
              b.hp = Math.max(6, b.hp - chipDmg);
              if (lastRam) FinalDuel._lastRam = false;
              const bossDmgRatio = 1.0 - (b.hp / Math.max(1, b.maxHp));
              CrumpleEngine.deformVehicle(b.mesh, hitWorldX, hitWorldZ, 0.55, bossDmgRatio, { x: -ux, z: -uz });
              RideDamage.take(hitWorldX, hitWorldZ, ux, uz, 0.6, true);
              ImpactFeel.bump(b, hitWorldX, hitWorldZ, ux, uz, 0.5);
              ComicHit.show(hitWorldX, 2.8, hitWorldZ, 'hit', { text: null, dmg: chipDmg });
              FeelFX.impact(hitWorldX, 1.2, hitWorldZ, 0.5, '#fde68a');
              FXPool.spawnMetalDebris(hitWorldX, 1.1, hitWorldZ, b.spec.primaryHex, 0xf8fafc, 8, { x: ux, z: uz });

              app.px = b.x + ux * (bossHitR + 0.65);
              app.pz = b.z + uz * (bossHitR + 0.65);
              this.impVx = ux * 15.0;
              this.impVz = uz * 15.0;
              this.yawSpinVel = (Math.random() > 0.5 ? 1 : -1) * 3.6;
              app.speed *= 0.45;
              this.vx = Math.sin(app.heading) * app.speed;
              this.vz = Math.cos(app.heading) * app.speed;

              Impact.hit({ x: hitWorldX, y: 1.2, z: hitWorldZ, nx: ux, nz: uz, vn: Math.max(4, relImpactMps), m1: mount.massFactor || 1, m2: MonsterKit.mass(b.spec), a: Impact.ride().mat, b: 'metal' });
              // A slow bump only bounces you off (it used to cost half a heart, the biggest and least
              // fair-feeling heart loss in bot playtests); the hint says what to do instead.
              this.addImpactFeedback(hitWorldX, 1.2, hitWorldZ, 0.8, '#fde68a', 'prop', ux * 1.3, 0.6);
              const nowS = performance.now() * 0.001;
              if (!(this._slowRamHintAt > nowS - 4)) {
                this._slowRamHintAt = nowS;
                FXPool.addFloatingText(app.lang === 'en' ? 'FASTER! Ram it at speed' : '더 빠르게 들이받아!', '#fde68a', hitWorldX, 3.4, hitWorldZ);
              }
            }
          }
        }

        // 1. Roadwork Hurdles
        for (let i = 0; i < this.hurdles.length; i++) {
          const h = this.hurdles[i];
          if (h.hitCooldown > 0) h.hitCooldown -= dt;
          const dx = px - h.x, dz = pz - h.z;
          if (dx * dx + dz * dz < (h.halfW + pRad) * (h.halfW + pRad) && h.hitCooldown <= 0) {
            const cY = Math.cos(h.yaw), sY = Math.sin(h.yaw);
            if (Math.abs(dx * cY - dz * sY) < h.halfW + pRad * 0.7 && Math.abs(dx * sY + dz * cY) < 0.85 + pRad * 0.65) {
              h.hitCooldown = 0.85;
              if (app.py >= 0.48) {
                if (app.superDashTimer <= 0 && app.boostTimer <= 0) app.boostGauge = Math.min(100, app.boostGauge + 6);
                SoundStudio.playFemalePraise('jump');
                FXPool.addFloatingText('✨ GREAT JUMP!', '#34d399');
              } else if (app.superDashTimer > 0) {
                h.mesh.rotation.x = 1.48;
                FXPool.spawnMetalDebris(h.x, 0.8, h.z, 0xf97316, 0xfacc15, 6);
                this.addImpactFeedback(h.x, 0.7, h.z, 0.65, '#fde047', 'prop');
              } else {
                h.mesh.rotation.x = 0.98;
                app.speed *= 0.56;
                this.addImpactFeedback(h.x, 0.6, h.z, 0.72, '#f97316', 'prop');
                this.losePlayerHearts(0.5, h.x, h.z, 1.1);
                if (this.halted()) return;
              }
            }
          }
        }

        // 2. Shoulder Cones
        for (let i = 0; i < this.props.length; i++) {
          const p = this.props[i];
          if (p.hitCooldown > 0) p.hitCooldown -= dt;
          const mx = p.body ? p.body.position.x : p.mesh.position.x;
          const mz = p.body ? p.body.position.z : p.mesh.position.z;
          const dx = mx - px, dz = mz - pz;
          const dSq = dx * dx + dz * dz;
          const hitR = pRad + p.radius;

          if (dSq < hitR * hitR && p.hitCooldown <= 0 && Math.abs(app.py - p.mesh.position.y) < 1.8) {
            p.hitCooldown = 0.45;
            const dist = Math.max(0.2, Math.sqrt(dSq));
            const nx = dx / dist, nz = dz / dist;
            const launchSpd = Math.max(20, Math.abs(app.speed) * 1.7 + 14);
            if (p.body) {
              p.body.wakeUp();
              p.body.velocity.set(nx * launchSpd, 11, nz * launchSpd);
              p.body.angularVelocity.set(14, 12, 14);
            } else {
              p.awake = true; p.vx = nx * launchSpd; p.vy = 11; p.vz = nz * launchSpd; p.rx = 12; p.rz = 10;
            }
            this.addImpactFeedback(mx, 0.8, mz, 0.35, 0xfb923c, 'prop');
          }

          if (p.body && p.body.sleepState !== 2) {
            p.mesh.position.set(p.body.position.x, Math.max(0.25, p.body.position.y), p.body.position.z);
            p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
          } else if (p.awake) {
            p.vy -= 24 * dt;
            p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
            if (p.mesh.position.y <= p.baseY) { p.mesh.position.y = p.baseY; p.vy = -p.vy * 0.4; p.vx *= 0.7; p.vz *= 0.7; if (Math.abs(p.vy) < 0.8) p.awake = false; }
          }
        }

        // 3. AI Traffic
        for (let i = 0; i < world.aiCars.length; i++) {
          const ac = world.aiCars[i];
          if (ac.hitCooldown > 0) ac.hitCooldown -= dt;
          if (ac.nearMissCooldown > 0) ac.nearMissCooldown -= dt;
          const dx = ac.mesh.position.x - px, dz = ac.mesh.position.z - pz;
          const hitR = pRad + (ac.hitR || (ac.isBus ? 2.35 : 1.68));
          const dSq = dx * dx + dz * dz;

          const touch = !ac.soft && app.py < (ac.hitH || (ac.isBus ? 2.8 : 1.95)) && ac.mesh.position.y < 1.2 ? this.vehicleTouch(ac, app.px, app.pz, pRad) : null;
          // Weave owns the whole solid traffic contact, including the ends of long vehicles.
          if (MountSkills.ghosting() && (touch || dSq < hitR * hitR)) {
            // Bike core II: every car phased through charges boost (once per car per weave).
            if (Parts.core('bike') >= 2 && app.mountId === 'bike' && ac._ghostBpAt !== MountSkills.weaveId) {
              ac._ghostBpAt = MountSkills.weaveId;
              app.boostGauge = Math.min(100, app.boostGauge + 8);
              FXPool.addFloatingText((app.lang === 'en' ? '👻 GAUGE UP' : '👻 게이지 충전'), '#67e8f9');
            }
            continue;
          }
          if (ac.soft && dSq < hitR * hitR && ac.hitCooldown <= 0 && app.py < (ac.hitH || 1.95)) {
            // Animals, cyclists and scooters scramble aside: a bump and a slowdown, never a heart.
            ac.hitCooldown = 1.0; ac.nearMissCooldown = 2.0;
            const dist = Math.max(0.25, Math.sqrt(dSq));
            const nx = dx / dist, nz = dz / dist;
            ac.knockVx = nx * 11 + Math.cos(app.heading) * (Math.random() - 0.5) * 6;
            ac.knockVy = 6.5;
            ac.knockVz = nz * 11 - Math.sin(app.heading) * (Math.random() - 0.5) * 6;
            ac.spinVel = (Math.random() > 0.5 ? 1 : -1) * 7; ac.stunTimer = 1.3;
            app.speed *= (app.superDashTimer > 0 || app.hyperWarpTimer > 0) ? 0.97 : 0.86;
            this.vx = Math.sin(app.heading) * app.speed; this.vz = Math.cos(app.heading) * app.speed;
            Impact.hit({ x: ac.mesh.position.x, y: 1.0, z: ac.mesh.position.z, nx: -nx, nz: -nz, vn: Math.max(4, Math.abs(app.speed) * 0.5), m1: mount.massFactor || 1, m2: 0.3, a: Impact.ride().mat, b: 'soft' });
            this.addImpactFeedback(ac.mesh.position.x, 1.0, ac.mesh.position.z, 0.32, '#fde68a', 'prop', -nx, 0.2);
            FXPool.addFloatingText(`${ac.label || '💨'} ${app.lang === 'en' ? 'BUMP!' : '쿵!'}`, '#fde68a');
            continue;
          }

          if (touch && ac.hitCooldown > 0) { this.holdOut(touch.nx, touch.nz, touch.pen, dt, ac); continue; }
          if (touch) {
            ac.hitCooldown = 0.55;
            ac.nearMissCooldown = 2.0;
            const nx = -touch.nx, nz = -touch.nz;   // from the ride into the vehicle
            const cx = app.px + nx * (pRad - touch.pen * 0.5), cz = app.pz + nz * (pRad - touch.pen * 0.5);

            CrumpleEngine.deformVehicle(ac.mesh, cx, cz, 1.05, 0.75);
            FXPool.spawnMetalDebris(cx, 1.1, cz, ac.colorHex || 0x38bdf8, 0xf8fafc, 9, { x: -nx * 0.5, z: -nz * 0.5 });

            if (app.hyperWarpTimer > 0 || app.superDashTimer > 0 || MountSkills.bulldozing() || (isDashingAny && (!ac.isBus || mount.massFactor >= 1.3))) {
              const blastMult = app.hyperWarpTimer > 0 ? 1.55 : 1.0;
              ac.knockVx = (nx * 36 + (Math.random() - 0.5) * 12) * blastMult;
              ac.knockVy = 16.5 * blastMult;
              ac.knockVz = (nz * 36 + (Math.random() - 0.5) * 12) * blastMult;
              ac.spinVel = (Math.random() > 0.5 ? 1 : -1) * 16.0;
              ac.stunTimer = 2.8;
              Impact.hit({ x: cx, y: 1.2, z: cz, nx: -nx, nz: -nz, vn: Math.max(14, Math.abs(app.speed) * 0.6), m1: mount.massFactor || 1, m2: ac.isBus ? 4.6 : 1.05, a: Impact.ride().mat, b: 'metal', boost: 1.5 });
              SoundStudio.playFemalePraise('hit');
              this.addImpactFeedback(cx, 1.2, cz, 0.95, app.hyperWarpTimer > 0 ? '#e879f9' : '#fde047', 'vehicle', -nx, 0.6);
              FXPool.addFloatingText(app.hyperWarpTimer > 0 ? '🌌 WARP BLAST!' : '💥 SMASH!', '#fde047');
            } else {
              // True Rigid-Body Mass-Ratio Impulse Conservation (`m1` Player vs `m2` Traffic Car/Bus)!
              const mPlayer = (mount.massFactor || 1.0) * 1250;
              const mTraffic = ac.isBus ? 5800 : 1320;
              const restitution = 0.48;
              const relSpd = Math.max(10.0, Math.abs(app.speed) + (ac.speed || 15) * 0.45);
              const impulseJ = ((1 + restitution) * relSpd) / (1 / mPlayer + 1 / mTraffic);
              const playerDv = Math.min(22.0, impulseJ / mPlayer);
              const trafficDv = Math.min(28.0, impulseJ / mTraffic);

              const pen = touch.pen + 0.22;
              app.px -= nx * pen * 0.70;
              app.pz -= nz * pen * 0.70;
              let square = 1;
              if (ac.isBus) {
                // A bus is shoved along and lurches; you are turned aside, round its corner.
                square = this.glanceOff(ac, -nx, -nz);
                const shove = trafficDv * 1.45 + 5 * square;
                ac.knockVx = nx * shove; ac.knockVy = 1.6; ac.knockVz = nz * shove;
                ac.spinVel = 0.7 * square * (Math.random() > 0.5 ? 1 : -1); ac.stunTimer = 1.1;
              } else {
                // A car is thrown out of the way and you plough on.
                const back = Math.min(11, playerDv * 0.6);
                this.impVx = -nx * back; this.impVz = -nz * back;
                this.yawSpinVel = ((nx * Math.cos(app.heading) - nz * Math.sin(app.heading)) >= 0 ? -1 : 1) * Math.min(2.4, playerDv * 0.13);
                app.speed *= 0.8;
                this.vx = Math.sin(app.heading) * app.speed;
                this.vz = Math.cos(app.heading) * app.speed;
                ac.knockVx = nx * trafficDv * 1.45; ac.knockVy = 7.8; ac.knockVz = nz * trafficDv * 1.45;
                ac.spinVel = 10.0 * (Math.random() > 0.5 ? 1 : -1); ac.stunTimer = 1.85;
              }

              // Glancing / same-direction contact only bumps; head-on and hard rear-end hits cost hearts.
              const cYaw = ac.mesh.rotation.y;
              const cVx = Math.sin(cYaw) * (ac.speed || 0), cVz = Math.cos(cYaw) * (ac.speed || 0);
              const pVx = this.vx || Math.sin(app.heading) * app.speed, pVz = this.vz || Math.cos(app.heading) * app.speed;
              const closing = (pVx - cVx) * nx + (pVz - cVz) * nz;
              const hardHit = closing > (ac.isBus ? 15 : 19); // a little more room before a scrape costs a heart
              // a bus is four cars' worth of weight: the same speed lands far lower and heavier
              const carP = Impact.hit({ x: cx, y: 1.0, z: cz, nx: -nx, nz: -nz, vn: Math.max(5, closing), m1: mount.massFactor || 1, m2: ac.isBus ? 4.6 : 1.05, a: Impact.ride().mat, b: 'metal' });
              this.addImpactFeedback(cx, 1.0, cz, Math.max(hardHit ? 0.7 : 0.35, carP.mag * 0.85), hardHit ? '#ff6b6b' : '#fde68a', 'vehicle', -nx, 0.55);
              if (hardHit) {
                this.losePlayerHearts(ac.isBus && square > 0.6 ? 1.0 : 0.5, cx, cz, 0.65);
                if (this.halted()) return;
              }
              else { RideDamage.take(cx, cz, -nx, -nz, 0.4); FXPool.addFloatingText(app.lang === 'en' ? '💢 BUMP!' : '💢 쿵!', '#fde68a'); }
            }
          } else if (dSq < (hitR + 2.8) * (hitR + 2.8) && ac.nearMissCooldown <= 0 && Math.abs(app.speed) > 14) {
            ac.nearMissCooldown = 2.85;
            const isBike = app.mountId === 'bike';
            const oncoming = (ac.speed || 0) > 4 && Math.cos(ac.mesh.rotation.y - app.heading) < -0.6;
            if (app.superDashTimer <= 0 && app.boostTimer <= 0 && !this.holdDashActive) {
              // Brushing past a car coming the other way is the dangerous line, and pays three times as much.
              app.boostGauge = Math.min(100, app.boostGauge + (isBike ? 7.5 : 4.2) * (MountSkills.ghosting() ? 2 : 1) * (oncoming ? 3 : 1));
            }
            SoundStudio.playSlipstreamWhoosh();
            SoundStudio.playMaleCommentary('traffic', false);
            if (oncoming) {
              this.camFovKick = Math.max(this.camFovKick || 0, 5);
              FeelFX.vibrate([14, 20, 22]);
              FXPool.addFloatingText(app.lang === 'en' ? '⚡ CLOSE CALL!' : '⚡ 아슬아슬!', '#fde047');
            } else FXPool.addFloatingText('💨 SLIPSTREAM!', '#7dd3fc');
          }
        }

        // 3B. European / San Francisco Street Trams (`유럽 노면 트램` 14,500kg Heavy Rail Collision & Brass Bell)!
        if (Array.isArray(world.trams)) {
          for (let i = 0; i < world.trams.length; i++) {
            const tr = world.trams[i];
            if (tr.hitCooldown > 0) tr.hitCooldown -= dt;
            if (tr.bellCooldown > 0) tr.bellCooldown -= dt;
            const dx = tr.mesh.position.x - px, dz = tr.mesh.position.z - pz;
            const d = Math.hypot(dx, dz);
            if (d < 28 && tr.bellCooldown <= 0 && Math.abs(app.speed) > 8) {
              tr.bellCooldown = 4.8;
              SoundStudio.playTramBell();
            }
            const touch = app.py < 3.1 ? this.vehicleTouch(tr, app.px, app.pz, pRad) : null;
            if (touch && tr.hitCooldown > 0) { if (!(app.hyperWarpTimer > 0)) this.holdOut(touch.nx, touch.nz, touch.pen, dt, tr); continue; }
            if (touch) {
              tr.hitCooldown = 0.75;
              const nx = -touch.nx, nz = -touch.nz;
              if (app.hyperWarpTimer > 0) {
                FXPool.spawnBurst(tr.mesh.position.x, 1.6, tr.mesh.position.z, 0xe879f9, 24);
                SoundStudio.playTramBell();
              } else {
                app.px -= nx * (touch.pen + 0.35);
                app.pz -= nz * (touch.pen + 0.35);
                const came = Math.abs(app.speed), square = this.glanceOff(tr, -nx, -nz);
                tr.rock = 1; tr.rockSide = Math.sin(tr.mesh.rotation.y) * nz - Math.cos(tr.mesh.rotation.y) * nx >= 0 ? 1 : -1;   // it sways on its rails
                Impact.hit({ x: px + nx * pRad, y: 1.3, z: pz + nz * pRad, nx: -nx, nz: -nz, vn: Math.max(6, came * square), m1: mount.massFactor || 1, m2: 8, a: Impact.ride().mat, b: 'metal' });
                SoundStudio.playTramBell();
                this.addImpactFeedback(px + nx * pRad, 1.3, pz + nz * pRad, 0.45 + 0.8 * square, '#facc15', 'vehicle', -nx, 0.85);
                if (square > 0.35) this.losePlayerHearts(0.5, px + nx * pRad, pz + nz * pRad, 1.0);   // along its flank it is only a scrape
                if (this.halted()) return;
              }
            }
          }
        }

        // 3C. Narrow Shortcut Alley Bollard Gates (`자전거 전용 지름길 골목!`)
        if (Array.isArray(world.narrowGates)) {
          for (let i = 0; i < world.narrowGates.length; i++) {
            const ng = world.narrowGates[i];
            if (ng.cd > 0) ng.cd -= dt;
            const dx = px - ng.x, dz = pz - ng.z;
            const d = Math.hypot(dx, dz);
            if (d < 3.2 && ng.cd <= 0 && app.py < 1.15) {
              ng.cd = 1.2;
              if (mount.isSmallMount || app.hyperWarpTimer > 0) {
                app.boostGauge = Math.min(100, app.boostGauge + 15);
                SoundStudio.playMaleCommentary('shortcut', false);
                SoundStudio.playFemalePraise('shortcut');
                FXPool.addFloatingText('🚲 SHORTCUT!', '#34d399');
              } else {
                // Wide vehicle (`car`, `hippo`, `dino`) clangs off the narrow alley bollards!
                const ux = dx / Math.max(0.2, d), uz = dz / Math.max(0.2, d);
                app.px = ng.x + ux * 3.45;
                app.pz = ng.z + uz * 3.45;
                this.impVx = ux * 11.5;
                this.impVz = uz * 11.5;
                app.speed *= 0.42;
                this.vx = Math.sin(app.heading) * app.speed;
                this.vz = Math.cos(app.heading) * app.speed;
                Impact.hit({ x: ng.x, y: 1.0, z: ng.z, nx: ux, nz: uz, vn: Math.max(6, Math.abs(app.speed) * 0.8), m1: mount.massFactor || 1, a: Impact.ride().mat, b: 'metal' });
                this.addImpactFeedback(ng.x, 1.0, ng.z, 0.75, '#38bdf8', 'vehicle', ux, 0.5);
                FXPool.addFloatingText('🚧 SMALL MOUNT ONLY!', '#fda4af');
              }
            }
          }
        }

        // 3D. Collectible Arcade Power-Up Items (`🌟 무적 광속`, `⚡ 가속`, `⏳ 타임`, `❤️ 하트`)!
        if (Array.isArray(world.items)) {
          const nowT = performance.now() * 0.004;
          for (let i = 0; i < world.items.length; i++) {
            const it = world.items[i];
            if (!it.active) {
              it.respawn -= dt;
              if (it.respawn <= 0) { it.active = true; it.mesh.visible = true; }
              continue;
            }
            const ud = it.mesh.userData;
            ud.core.rotation.y += dt * 2.35;
            ud.core.position.y = 2.15 + Math.sin(nowT + i * 0.7) * 0.30;
            if (ud.crate) ud.crate.rotation.x = 0.22 + Math.sin(nowT * 1.3 + i) * 0.16;
            if (ud.baseRing) ud.baseRing.scale.setScalar(0.94 + Math.sin(nowT * 1.8 + i) * 0.10);

            const dSq = (px - it.x) * (px - it.x) + (pz - it.z) * (pz - it.z);
            if (dSq < (pRad + 3.35) * (pRad + 3.35)) {
              it.active = false;
              it.respawn = 7.0 + Math.min(3.0, (app.currentStageStep || 0) * 0.2);
              it.mesh.visible = false;

              // Smash open the Giant '?' Mystery Box with golden/cyan crate splinters!
              FXPool.spawnMetalDebris(it.x, 2.0, it.z, 0xfbbf24, 0x38bdf8, 16);
              FXPool.spawnBurst(it.x, 2.1, it.z, 0xfef08a, 30);

              // Nail-Biting Arcade Mystery Box Roulette Roll!
              const wWarp = 7;
              const wBoost = 32;
              const wTime = app.timeLeft < 16.0 ? 36 : 19;
              const wHeart = app.hearts <= 1.25 ? 32 : (app.hearts < app.maxHearts ? 14 : 6);
              const totalW = wWarp + wBoost + wTime + wHeart;
              let roll = Math.random() * totalW;
              let rolledKind = 'boost';
              if (roll < wWarp) rolledKind = 'warp';
              else if ((roll -= wWarp) < wBoost) rolledKind = 'boost';
              else if ((roll -= wBoost) < wTime) rolledKind = 'time';
              else rolledKind = 'heart';

              // The box spins like a roulette first (under half a second), then the result applies.
              // The roulette names the result; there is no second line in the middle of the screen.
              const applyItem = () => {
                if (app.mode !== 'driving') return;
                const px = app.px, pz = app.pz, mount = MOUNTS[app.mountId];
                SoundStudio.playItemPickup(rolledKind);
                FeelFX.pickup(app.px, app.py, app.pz, rolledKind === 'heart' ? 0xfb7185 : (rolledKind === 'time' ? 0x86efac : (rolledKind === 'warp' ? 0xe879f9 : 0x7dd3fc)));
                if (rolledKind === 'warp') {
                  app.hyperWarpTimer = 4.6;
                  app.superDashTimer = Math.max(app.superDashTimer, 4.6);
                  app.boostTimer = Math.max(app.boostTimer, 4.6);
                  app.damageSlowTimer = 0;
                  app.invulnTimer = Math.max(app.invulnTimer, 4.6);
                  app.speed = Math.max(app.speed, (mount.warpKmh || 350) * KMH_TO_MPS * 0.88);
                  FXPool.spawnGroundKick(px, 0.25, pz, 14.0);
                  SoundStudio.playMaleCommentary('hyper_warp', true);
                  SoundStudio.playFemalePraise('warp');
                } else if (rolledKind === 'boost') {
                  app.boostGauge = Math.min(100, app.boostGauge + 26);
                  app.boostRechargeDelay = 0;  // gauge only: the player decides when to dash
                  SoundStudio.playFemalePraise('boost');
                } else if (rolledKind === 'time') {
                  app.timeLeft = Math.min(app.stageMaxSec, app.timeLeft + DIFF_TIME_BONUS);
                  HQVoice.say('time_bonus', { prio: 1, cd: 4000 });
                  FXPool.spawnGroundKick(px, 0.2, pz, 9.0);
                } else {
                  app.hearts = Math.min(app.maxHearts, app.hearts + 1.0);
                  RideDamage.mend(0.5);   // and the worst dents are hammered out
                  app.damageSlowTimer = 0;
                  if (typeof renderTopRightHearts === 'function') renderTopRightHearts();
                  syncMascotExpressionAndHeartDamage(true, performance.now() * 0.001);
                  SoundStudio.playFemalePraise('recovery');
                  FXPool.spawnGroundKick(px, 0.2, pz, 8.0);
                }
              };
              ItemRoulette.spin(rolledKind, applyItem);
            }
          }
        }

        // 3D. Boss Fired Weapon Projectiles (`몬스터 무기 발사체`: Jump over or Super-Dash smash!)
        if (Array.isArray(world.bossProjectiles)) {
          for (let pi = world.bossProjectiles.length - 1; pi >= 0; pi--) {
            const pr = world.bossProjectiles[pi];
            if (!pr.active) continue;
            const dSq = (px - pr.x) * (px - pr.x) + (pz - pr.z) * (pz - pr.z);
            if (dSq < (pRad + 1.55) * (pRad + 1.55)) {
              if (MountSkills.dodging()) {
                // Rolled through it.
                retireBossProjectile(pi);
                FXPool.spawnBurst(pr.x, 1.0, pr.z, 0xfde047, 14);
                MountSkills.onDodged('shot');
              } else if (app.py > 0.68 || app.superDashTimer > 0 || app.hyperWarpTimer > 0) {
                retireBossProjectile(pi);
                FXPool.spawnBurst(pr.x, 1.0, pr.z, 0x38bdf8, 20);
                MountSkills.gain(15);
                FXPool.addFloatingText(app.lang === 'en' ? '✨ DODGED!' : '✨ 피했다!', '#67e8f9');
              } else {
                retireBossProjectile(pi);
                FXPool.spawnBurst(pr.x, 1.0, pr.z, 0xff2a55, 26);
                FXPool.spawnGroundKick(pr.x, 0.2, pr.z, 6.5);
                SoundStudio.playHeavyMetalCrash(0.95, false);
                this.addImpactFeedback(pr.x, 1.0, pr.z, 0.72, '#fb7185', 'prop', 0, 0.45);
                this.losePlayerHearts(0.5, pr.x, pr.z, 0.35, true);
                if (this.halted()) return;
              }
            }
          }
        }

        // 4. Building Wall Collision
        // Swept first: at dash speed a frame moves the mount further than its own radius, so it
        // could jump over a wall, or land past the middle of a building and be pushed out of its
        // far side. The path from last frame's resolved spot is walked in steps of half the radius;
        // at the first step whose centre is inside a wall the mount is put back on the step before,
        // and the push-out below meets the wall it really reached. Sliding along a wall keeps its
        // centre a radius away, so it is not held back. A jump much longer than the velocity
        // explains (a respawn, a cut to a new spot) is a teleport and is not swept.
        const cell = 75;
        if (this.wallX != null) {
          const mx = app.px - this.wallX, mz = app.pz - this.wallZ, ml = Math.hypot(mx, mz);
          const explained = (Math.hypot(this.vx + this.impVx, this.vz + this.impVz) + Math.abs(app.speed)) * dt * 1.5 + 1.5;
          if (ml > pRad * 0.5 && ml <= explained) {
            const n = Math.min(64, Math.ceil(ml / (pRad * 0.5)));
            for (let s = 1; s <= n; s++) {
              if (this.wallAt(this.wallX + mx * s / n, this.wallZ + mz * s / n, 0.3, app.py)) {
                app.px = this.wallX + mx * (s - 1) / n; app.pz = this.wallZ + mz * (s - 1) / n;
                break;
              }
              // A thin solid (a trunk, a railing) is met with the ride's own width: it stops where it
              // touches, and the push-out below does the rest. Gliding along one keeps a radius away.
              if (this.propAt(this.wallX + mx * s / n, this.wallZ + mz * s / n, pRad * 0.9, app.py)) {
                app.px = this.wallX + mx * s / n; app.pz = this.wallZ + mz * s / n;
                break;
              }
            }
          }
        }
        const gx = Math.floor(app.px / cell), gz = Math.floor(app.pz / cell);
        // The wall this frame pushed into (outward normal), for WallUnstick; null when none.
        this.wallPush = null;
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const list = this.buildingGrid[`${gx + ox},${gz + oz}`];
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const b = this.buildings[list[k]];
              if (app.py >= b.h) continue;
              const ov = this.bldOverlap(b, app.px, app.pz, pRad);
              if (ov && this._hitWall(ov, pRad, 'stone')) return;
            }
          }
        }
        // Trees, shelters, bridge railings and other solid street scenery (registerSolidProp).
        for (const b of this.solidPropsAt(app.px, app.pz)) {
          if (app.py >= b.h) continue;
          const ov = this.bldOverlap(b, app.px, app.pz, pRad);
          if (!ov) continue;
          const v = Math.abs(app.speed);
          if (this._hitWall(ov, pRad, b.tree ? 'wood' : 'metal', b.tree ? b : null)) return;
          if (this.wallPush && b.flora) StreetProps.shake(b, v);
        }
        this.wallX = app.px; this.wallZ = app.pz;

        const longAccel = (app.speed - this.prevSpeed) / Math.max(0.008, dt);
        this.prevSpeed = app.speed;
        // Weight transfer: rear squat under acceleration, nose dive under braking, centrifugal body roll in corners!
        const latG = this.vLat * 0.012 + (steerInput || 0) * Math.min(1.35, Math.abs(app.speed) / 20) * 0.092;
        const roadGrainPitch = this.grounded ? Math.sin(this.odomMeters * 2.65) * (this.surfKind === 'offroad' ? 0.016 : 0.0045) * Math.min(1.2, Math.abs(app.speed) / 18) : 0;
        const targetPitchOffset = Math.max(-0.18, Math.min(0.18, -longAccel * 0.0055 + roadGrainPitch));
        const targetRollOffset = Math.max(-0.22, Math.min(0.22, -latG));

        this.impVx *= Math.pow(0.045, dt);
        this.impVz *= Math.pow(0.045, dt);
        this.yawSpinVel *= Math.pow(0.03, dt);
        app.heading += this.yawSpinVel * dt;

        // Spring-damper vertical suspension with road-surface micro-undulation (strictly >= 0 so never sinks below pavement!)
        const roadUndul = this.grounded
          ? (this.surfKind === 'offroad'
              ? (Math.abs(Math.sin(this.odomMeters * 1.45)) * 0.034 + Math.abs(Math.cos(this.odomMeters * 3.1)) * 0.015)
              : (Math.abs(Math.sin(this.odomMeters * 3.2)) * 0.0065)) * Math.min(1.2, Math.abs(app.speed) / 16)
          : 0;
        this.suspVertVel += ((roadUndul - this.suspDisp) * 92 - this.suspVertVel * 11.5) * dt;
        this.suspDisp = Math.max(0, Math.min(0.14, this.suspDisp + this.suspVertVel * dt));

        this.suspPitchVel += ((targetPitchOffset - this.suspPitch) * 48 - this.suspPitchVel * 8.6) * dt;
        this.suspPitch += this.suspPitchVel * dt;
        this.suspRollVel += ((targetRollOffset - this.suspRoll) * 52 - this.suspRollVel * 8.6) * dt;
        this.suspRoll += this.suspRollVel * dt;
        this.squashVel += (-this.squash * 58 - this.squashVel * 9.0) * dt;
        this.squash += this.squashVel * dt;

        this.camWhipVelX += (-this.camWhipX * 68 - this.camWhipVelX * 10.5) * dt;
        this.camWhipX += this.camWhipVelX * dt;
        this.camWhipVelY += (-this.camWhipY * 68 - this.camWhipVelY * 10.5) * dt;
        this.camWhipY += this.camWhipVelY * dt;
        this.camFovKick *= Math.pow(0.015, dt);

        const targetSwing = -(steerInput || 0) * Math.min(1.0, Math.abs(app.speed) / 22) * 0.92;
        this.camSwingX += (targetSwing - this.camSwingX) * followK(7.2, dt);

        if (this.camTrauma > 0) this.camTrauma = Math.max(0, this.camTrauma - dt * 2.0);
        if (this.actionAnimTimer > 0) this.actionAnimTimer = Math.max(0, this.actionAnimTimer - dt);
      }
    };

    // =========================================================================
    // 7D. POOLED 3D METAL DEBRIS, DAMAGE SMOKE, 3D AERO SPEED STREAKS & FX!
    // =========================================================================
    // The middle of the screen shows one message at a time. Two kinds of text go there: the big
    // callout (a title and a line, FirstRun.callout) and the short floating line
    // (FXPool.addFloatingText, from about ninety places). A callout holds the middle for its whole
    // animation; lines wait behind it and then show one after another, never stacked. A line that
    // waited longer than WAIT_MAX is dropped, since it described a moment that has passed, and a
    // line already showing or waiting is not queued twice. The combo prompt steps aside while a
    // callout holds. Words at the hit point (ComicHit) and the item roulette (under the hearts)
    // live elsewhere and are not part of this.
    const CenterStage = {
      LINE_S: 0.92, WAIT_MAX: 1.4, QUEUE_MAX: 3,
      CALLOUT_S: 3.4,   // the length of #firstRunCallout's animation
      lines: [], hold: 0,
      line(text, color) {
        const showing = this.current();
        if (!text || this.lines.some((l) => l.text === text)) return;
        if (this.lines.length >= this.QUEUE_MAX) TourScope.releaseRunEffect(this.lines[showing ? 1 : 0]);
        const line = { text, color: color || '#fde047', life: this.LINE_S, maxLife: this.LINE_S,
          started: false, offX: (Math.random() - 0.5) * 44 };
        this.lines.push(line);
        // A waiting line describes a real moment, not mission time. Use the
        // existing run-effect lifetime so pauses and slow motion cannot age it incorrectly.
        TourScope.runEffect(line, () => {
          const i = this.lines.indexOf(line);
          if (!line.started && i >= 0) this.lines.splice(i, 1);
        }, this.WAIT_MAX * 1000);
        this.current();
      },
      callout() {
        this.reset();
        this.hold = this.CALLOUT_S;
        // Match the CSS animation using the shared HUD-effect clock.
        TourScope.runEffect(this, () => { this.hold = 0; }, this.CALLOUT_S * 1000);
      },
      current() {
        if (this.hold > 0) return null;
        const showing = this.lines[0] || null;
        if (showing && !showing.started) {
          showing.started = true;
          TourScope.releaseRunEffect(showing);
        }
        return showing;
      },
      update(dt) {
        const showing = this.current();
        if (showing) {
          showing.life -= dt;
          if (showing.life <= 0) { this.lines.shift(); this.current(); }
        }
      },
      reset() {
        for (const l of [...this.lines]) TourScope.releaseRunEffect(l);
        this.lines.length = 0;
        TourScope.releaseRunEffect(this);
        this.hold = 0;
      }
    };

    const FXPool = {
      group: null,
      sparks: [],
      debris: [],
      smokePuffs: [],
      speedStreaks3D: [],
      rings: [],
      skidMarks: [],
      skidCursor: 0,
      windRibbons: [],
      impactBursts2D: [],

      init(sceneRef) {
        this.group = new THREE.Group();
        sceneRef.add(this.group);

        // The busy particle pools are each one instanced draw (see _pool): a ram used to light up
        // around a hundred separate meshes for a moment, a spike of draw calls on phones.
        this._pools = [];
        const sp = this._pool(new THREE.SphereGeometry(0.24, 9, 7), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), 140, 0xfacc15, 0, 0.95);
        for (let i = 0; i < 140; i++) this.sparks.push({ mesh: sp[i], vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, gravity: 18 });

        // Torn body panels (thin, bent, ragged) and broken lumps.
        const scrap = (seed) => new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.38, flatShading: true, side: seed ? THREE.FrontSide : THREE.DoubleSide });
        const db = this._pool(this._shardGeo(), scrap(0), 60, 0xfacc15), dl = this._pool(this._lumpGeo(), scrap(1), 30, 0x64748b);
        for (let i = 0; i < 90; i++) this.debris.push({ mesh: i % 3 === 2 ? dl[(i / 3) | 0] : db[i - ((i / 3) | 0)], lump: i % 3 === 2, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, life: 0, maxLife: 1.2, rest: false });

        const sk = this._pool(new THREE.PlaneGeometry(1.75, 1.75), new THREE.MeshBasicMaterial({ map: this._smokeTex(), transparent: true, depthWrite: false }), 90, 0x64748b, 0, 'billow');
        for (let i = 0; i < 90; i++) this.smokePuffs.push({ mesh: sk[i], vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.9 });

        const st = this._pool(new THREE.BoxGeometry(0.055, 0.055, 5.8), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), 36, 0xf0f9ff);
        for (let i = 0; i < 36; i++) {
          const m = st[i]; m.material.color.setHex(i % 3 === 0 ? 0x7dd3fc : 0xf0f9ff);
          this.speedStreaks3D.push({
            mesh: m,
            latOff: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 7) * 1.15),
            yOff: 0.7 + (i % 5) * 0.95,
            zPhase: (i / 36) * 42
          });
        }

        const rg = this._pool(new THREE.RingGeometry(0.65, 1.0, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }), 14, 0x38bdf8);
        for (let i = 0; i < 14; i++) this.rings.push({ mesh: rg[i], life: 0, maxLife: 0.45, maxRadius: 5 });

        [-1, 1].forEach((side) => {
          const rMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.24, 6.8).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
          );
          this.group.add(rMesh);
          this.windRibbons.push({ mesh: rMesh, side });
        });

        const sm = this._pool(new THREE.PlaneGeometry(0.34, 1.65).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), 96, 0x111827, -5);
        for (let i = 0; i < 96; i++) this.skidMarks.push({ mesh: sm[i], life: 0 });
      },

      // A ragged piece of sheet metal, bent along a line.
      // A billow of smoke: lumps of different sizes and densities, soft all round, lit a little from above.
      _smokeTex() {
        const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d');
        let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 46; i++) {
          const a = rnd() * 6.283, d = Math.sqrt(rnd()) * S * 0.27, r = S * (0.07 + rnd() * 0.13), x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, l = Math.round(178 + 77 * (1 - y / S) + rnd() * 20);
          const q = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r), k = Math.min(255, l);
          q.addColorStop(0, `rgba(${k},${k},${k},0.5)`); q.addColorStop(0.55, `rgba(${k},${k},${k},0.26)`); q.addColorStop(1, `rgba(${k},${k},${k},0)`);
          g.fillStyle = q; g.fillRect(0, 0, S, S);
        }
        return new THREE.CanvasTexture(c);
      },
      _shardGeo() {
        const rim = [[-0.27, -0.12], [-0.05, -0.2], [0.24, -0.1], [0.17, 0.03], [0.29, 0.15], [-0.02, 0.19], [-0.12, 0.08], [-0.25, 0.14]], pos = [];
        const y = (x, z) => Math.abs(x + z * 0.4) * 0.34;
        rim.forEach(([x, z], i) => { const [u, w] = rim[(i + 1) % rim.length]; pos.push(0, 0, 0, u, y(u, w), w, x, y(x, z), z); });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        return g;
      },
      _lumpGeo() {
        const g = new THREE.DodecahedronGeometry(0.15, 0), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * Math.abs(Math.sin(p.getX(i) * 37 + p.getY(i) * 53 + p.getZ(i) * 71)); p.setXYZ(i, p.getX(i) * k * 1.25, p.getY(i) * k * 0.8, p.getZ(i) * k); }
        g.computeVertexNormals();
        return g;
      },
      // At a new stage nothing of the last fight lies on the road.
      sweepDebris() { this.debris.forEach((d) => { d.life = 0; d.mesh.visible = false; }); },

      // A pool of n particles drawn as one InstancedMesh. Each particle is a stand-in object with
      // the fields the pool code uses (position, rotation, scale, visible, material.color and
      // material.opacity); _sync packs the visible ones into the instances once a frame, with the
      // colour per instance and the opacity in an instanced attribute.
      // soft (0 to 1) fades a round particle toward its outline, so smoke is a puff and not a disc.
      _pool(geo, mat, n, hex, order, soft = 0) {
        const alpha = !!mat.transparent, billow = soft === 'billow';   // billow: a flat picture that always faces the camera, turned by its own angle
        mat.color.setHex(0xffffff);
        if (alpha) {
          geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
          mat.onBeforeCompile = (sh) => {
            sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha; varying float vAlpha;')
              .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
              .replace('#include <project_vertex>', billow ? `
                vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
                vec2 bx = instanceMatrix[0].xy; mvPosition.xy += vec2(bx.x * position.x - bx.y * position.y, bx.y * position.x + bx.x * position.y);
                vAlpha *= smoothstep(2.0, 6.5, -mvPosition.z);   // thin right in front of the camera: it never blinds the driver
                gl_Position = projectionMatrix * mvPosition;` : '#include <project_vertex>' + (soft ? `
                float face = abs(dot(normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal), normalize(-mvPosition.xyz)));
                vAlpha *= mix(1.0, smoothstep(0.0, 0.95, face), ${(+soft).toFixed(2)});` : ''));
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlpha;')
              .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
          };
          mat.customProgramCacheKey = () => 'fxPoolAlpha' + soft;
        }
        const im = new THREE.InstancedMesh(geo, mat, n);
        const items = [], white = new THREE.Color(0xffffff);
        // the colour buffer is sized from im.count when it is first made, so fill it before count drops to 0
        for (let i = 0; i < n; i++) im.setColorAt(i, white);
        im.frustumCulled = false; im.count = 0; im.visible = false;
        if (order) im.renderOrder = order;
        for (let i = 0; i < n; i++) {
          const o = new THREE.Object3D(); o.visible = false;
          o.material = { color: new THREE.Color(hex), opacity: alpha ? 0 : 1 };
          items.push(o);
        }
        this.group.add(im);
        this._pools.push({ im, items, alpha: alpha ? geo.attributes.aAlpha : null });
        return items;
      },
      _sync() {
        (this._pools || []).forEach((P) => {
          const im = P.im, a = P.alpha;
          let k = 0;
          for (let i = 0; i < P.items.length; i++) {
            const o = P.items[i];
            if (!o.visible) continue;
            o.updateMatrix();
            im.setMatrixAt(k, o.matrix); im.setColorAt(k, o.material.color);
            if (a) a.array[k] = o.material.opacity;
            k++;
          }
          if (!k && !im.visible) return;
          im.count = k; im.visible = k > 0;
          im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
          if (a) a.needsUpdate = true;
        });
      },

      // Pieces knocked off at (x, y, z). dir (x, z): the way they are thrown (off the panel that was hit); without
      // it they fly to all sides. They tumble, bounce, clatter, slide to rest and lie on the road for a
      // while before they are gone. A piece at rest makes way when a new hit needs it.
      spawnMetalDebris(x, y, z, primaryHex, accentHex, count, dir) {
        let n = 0;
        const throwOne = (d) => {
          const base = dir ? Math.atan2(dir.x, dir.z) : 0, ang = dir ? base + (Math.random() + Math.random() - 1) * 1.5 : Math.random() * Math.PI * 2;
          const spd = (4.5 + Math.random() * Math.random() * 20) * (d.lump ? 0.8 : 1);
          d.mesh.position.set(x + (Math.random() - 0.5) * 0.9, y + (Math.random() - 0.3) * 0.9, z + (Math.random() - 0.5) * 0.9);
          d.mesh.material.color.setHex(n % 5 === 4 ? 0x3f4650 : (n % 3 === 0 ? (accentHex || 0xf8fafc) : (primaryHex || 0xfacc15)));
          const k = 0.55 + Math.random() * Math.random() * 1.7;
          d.size = [k * (0.8 + Math.random() * 0.7), k, k * (0.8 + Math.random() * 0.7)];
          d.mesh.scale.set(d.size[0], d.size[1], d.size[2]);
          d.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
          d.mesh.visible = true; d.rest = false; d.hits = 0;
          d.vx = Math.sin(ang) * spd; d.vz = Math.cos(ang) * spd;
          d.vy = 3.5 + Math.random() * 9.5;
          d.rx = (Math.random() - 0.5) * 26; d.ry = (Math.random() - 0.5) * 20; d.rz = (Math.random() - 0.5) * 26;
          d.life = d.maxLife = 2.1 + Math.random() * 1.5;
          n++;
        };
        for (const d of this.debris) { if (n >= count) return; if (d.life <= 0) throwOne(d); }
        for (const d of this.debris) { if (n >= count) return; if (d.rest) throwOne(d); }
      },

      // o (optional): { size, alpha, life, vx, vy, vz, spread } for smoke with a body of its own (MonsterWounds).
      spawnDamageSmoke(x, y, z, hexColor, light, o) {
        for (let i = 0; i < this.smokePuffs.length; i++) {
          const sm = this.smokePuffs[i];
          if (sm.life > 0) continue;
          sm.mesh.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
          sm.mesh.material.color.setHex(hexColor || 0x475569);
          // light = exhaust wisp: faint and small so it never clouds the view around the mount.
          sm.mesh.material.opacity = light ? 0.22 : 0.68;
          sm.mesh.scale.setScalar(light ? 0.22 : 0.55);
          sm.light = !!light;
          sm.mesh.visible = true;
          sm.vx = (Math.random() - 0.5) * 2.2;
          sm.vy = 2.6 + Math.random() * 2.4;
          sm.vz = (Math.random() - 0.5) * 2.2;
          sm.maxLife = 0.75 + Math.random() * 0.25;
          sm.size = 0; sm.alpha = 0;
          if (o) {
            const w = o.spread === undefined ? 0.5 : o.spread;
            sm.size = o.size || 1; sm.alpha = o.alpha || 0.5; sm.maxLife = (o.life || 0.9) * (0.8 + Math.random() * 0.4);
            sm.mesh.position.set(x + (Math.random() - 0.5) * w, y, z + (Math.random() - 0.5) * w);
            sm.vx = (o.vx || 0) + (Math.random() - 0.5) * 1.2; sm.vy = (o.vy || 2.2) * (0.8 + Math.random() * 0.4); sm.vz = (o.vz || 0) + (Math.random() - 0.5) * 1.2;
            sm.mesh.scale.setScalar(0.3 * sm.size); sm.mesh.material.opacity = 0;
          }
          sm.mesh.rotation.set(0, 0, Math.random() * 6.283); sm.turn = (Math.random() - 0.5) * 1.6;
          sm.life = sm.maxLife;
          break;
        }
      },

      spawnWaterSpray(x, y, z, heading, speedMps) {
        const cH = Math.cos(heading), sH = Math.sin(heading);
        [-1.05, 1.05].forEach((side) => {
          for (let i = 0; i < this.sparks.length; i++) {
            const s = this.sparks[i];
            if (s.life > 0) continue;
            s.mesh.position.set(x + cH * side - sH * 0.8, y, z - sH * side - cH * 0.8);
            s.mesh.material.color.setHex(Math.random() > 0.35 ? 0xf0f9ff : 0x67e8f9);
            s.mesh.material.opacity = 0.90;
            s.mesh.scale.setScalar(1.55);
            s.mesh.visible = true;
            s.vx = cH * side * 4.5 - sH * speedMps * 0.22 + (Math.random() - 0.5) * 2;
            s.vy = 3.2 + Math.min(5.8, speedMps * 0.24);
            s.vz = -sH * side * 4.5 - cH * speedMps * 0.22 + (Math.random() - 0.5) * 2;
            s.maxLife = 0.40; s.life = 0.40; s.gravity = 15;
            break;
          }
        });
      },

      spawnBurst(x, y, z, hexColor, count) {
        let n = 0;
        for (let i = 0; i < this.sparks.length && n < count; i++) {
          const s = this.sparks[i];
          if (s.life > 0) continue;
          const ang = Math.random() * Math.PI * 2, spd = 4.5 + Math.random() * 16;
          s.mesh.position.set(x, y, z);
          s.mesh.material.color.setHex(hexColor); s.mesh.material.opacity = 1;
          s.mesh.scale.setScalar(0.85 + Math.random() * 1.1); s.mesh.visible = true;
          s.vx = Math.cos(ang) * spd; s.vy = 4.5 + Math.random() * 10.5; s.vz = Math.sin(ang) * spd;
          s.maxLife = 0.42 + Math.random() * 0.30; s.life = s.maxLife; s.gravity = 20;
          n++;
        }
      },

      spawnDriftPuff(x, y, z, hexColor) {
        for (let i = 0; i < this.sparks.length; i++) {
          const s = this.sparks[i];
          if (s.life > 0) continue;
          s.mesh.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
          s.mesh.material.color.setHex(hexColor); s.mesh.material.opacity = 0.80;
          s.mesh.scale.setScalar(1.4); s.mesh.visible = true;
          s.vx = (Math.random() - 0.5) * 2.4; s.vy = 1.2 + Math.random() * 1.6; s.vz = (Math.random() - 0.5) * 2.4;
          s.maxLife = 0.30; s.life = 0.30; s.gravity = -2;
          break;
        }
      },

      // What a landing or a blow throws up off the ground: low billows of dust (white over ice), thrown out unevenly.
      // Never a ring running outwards (owner, 2026-12): it reads as an attack to be jumped.
      spawnGroundKick(x, y, z, size) {
        if (y > 2.4) return;
        const R = size || 5, n = Math.min(7, 2 + Math.floor(R / 5));
        const ice = typeof FinalDuel !== 'undefined' && !!FinalDuel.b;
        const hex = ice ? 0xf1f7ff : 0xcfc6b6;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.283, out = R * (0.35 + Math.random() * 0.75);
          this.spawnDamageSmoke(x + Math.cos(a) * R * 0.12, 0.35, z + Math.sin(a) * R * 0.12, hex, false,
            { size: Math.min(1.7, 0.5 + R * 0.05), alpha: 0.42, life: 0.7, vx: Math.cos(a) * out, vy: 1.6 + Math.random() * 1.4, vz: Math.sin(a) * out, spread: 0.3 });
        }
      },

      // The hoop of a collected ring in Ring Rush.
      spawnRingPop(x, y, z, hexColor, maxRadius) {
        for (let i = 0; i < this.rings.length; i++) {
          const r = this.rings[i];
          if (r.life > 0) continue;
          r.mesh.position.set(x, y, z);
          r.mesh.material.color.setHex(hexColor); r.mesh.material.opacity = 0.9;
          r.mesh.scale.setScalar(0.5); r.mesh.visible = true;
          r.maxRadius = maxRadius || 5.0; r.maxLife = 0.44; r.life = 0.44;
          break;
        }
      },

      spawnSurfaceContactSpray(x, y, z, heading, speedMps, surfKind, slipRatio) {
        const cH = Math.cos(heading), sH = Math.sin(heading);
        [-0.82, 0.82].forEach((side) => {
          for (let i = 0; i < this.sparks.length; i++) {
            const s = this.sparks[i];
            if (s.life > 0) continue;
            s.mesh.position.set(x + cH * side - sH * 1.05, y, z - sH * side - cH * 1.05);
            if (surfKind === 'offroad') {
              s.mesh.material.color.setHex(Math.random() > 0.42 ? 0xa8a29e : 0x4ade80);
              s.mesh.material.opacity = 0.82;
              s.mesh.scale.setScalar(0.95 + Math.random() * 0.65);
              s.vy = 1.8 + Math.min(4.2, speedMps * 0.14);
              s.gravity = 16;
            } else if (surfKind === 'wet') {
              s.mesh.material.color.setHex(0xe0f2fe);
              s.mesh.material.opacity = 0.72;
              s.mesh.scale.setScalar(1.35);
              s.vy = 2.2 + Math.min(4.5, speedMps * 0.16);
              s.gravity = 13;
            } else if (slipRatio > 0.80 && Math.random() < 0.35) {
              // Hot asphalt friction sparks on extreme hard cornering!
              s.mesh.material.color.setHex(0xfb923c);
              s.mesh.material.opacity = 0.95;
              s.mesh.scale.setScalar(0.70);
              s.vy = 2.4 + Math.random() * 2.5;
              s.gravity = 20;
            } else {
              // Warm tire rubber friction smoke!
              s.mesh.material.color.setHex(0xe2e8f0);
              s.mesh.material.opacity = Math.min(0.68, 0.25 + slipRatio * 0.42);
              s.mesh.scale.setScalar(1.25 + slipRatio * 0.45);
              s.vy = 0.9 + Math.random() * 1.2;
              s.gravity = -1.8;
            }
            s.mesh.visible = true;
            s.vx = cH * side * 1.8 - sH * speedMps * 0.18 + (Math.random() - 0.5) * 1.6;
            s.vz = -sH * side * 1.8 - cH * speedMps * 0.18 + (Math.random() - 0.5) * 1.6;
            s.maxLife = 0.32; s.life = 0.32;
            break;
          }
        });
      },

      spawnSkidMark(x, z, heading, hexCol, customOpacity) {
        const cH = Math.cos(heading), sH = Math.sin(heading);
        [-0.78, 0.78].forEach((lat) => {
          const rec = this.skidMarks[this.skidCursor];
          this.skidCursor = (this.skidCursor + 1) % this.skidMarks.length;
          rec.mesh.position.set(x + cH * lat - sH * 0.9, 0.032, z - sH * lat - cH * 0.9);
          rec.mesh.rotation.y = heading;
          rec.mesh.material.color.setHex(hexCol || 0x111827);
          rec.mesh.material.opacity = customOpacity !== undefined ? customOpacity : (hexCol === 0xf97316 ? 0.85 : 0.55);
          rec.mesh.visible = true;
          rec.life = hexCol === 0xf97316 ? 2.0 : 4.5;
        });
      },

      addImpactBurst2D(wx, wy, wz, colorStr, mag) {
        if (this.impactBursts2D.length > 6) this.impactBursts2D.shift();
        this.impactBursts2D.push({ wx, wy, wz, color: colorStr || '#fde047', life: 0.38, maxLife: 0.38, maxR: 70 + mag * 70, mag });
      },

      addFloatingText(text, color) { CenterStage.line(text, color); },

      update(dt, kmh) {
        for (let i = 0; i < this.sparks.length; i++) {
          const s = this.sparks[i];
          if (s.life <= 0) continue;
          s.life -= dt;
          if (s.life <= 0) { s.mesh.visible = false; continue; }
          s.vy -= s.gravity * dt;
          s.mesh.position.x += s.vx * dt; s.mesh.position.y = Math.max(0.06, s.mesh.position.y + s.vy * dt); s.mesh.position.z += s.vz * dt;
          s.mesh.material.opacity = s.life / s.maxLife;
        }

        for (let i = 0; i < this.debris.length; i++) {
          const d = this.debris[i];
          if (d.life <= 0) continue;
          d.life -= dt;
          if (d.life <= 0) { d.mesh.visible = false; continue; }
          if (d.life < 0.35 && d.size) { const k = d.life / 0.35; d.mesh.scale.set(d.size[0] * k, d.size[1] * k, d.size[2] * k); }
          if (d.rest) continue;
          d.vy -= 26.0 * dt;
          d.mesh.position.x += d.vx * dt;
          d.mesh.position.y += d.vy * dt;
          d.mesh.position.z += d.vz * dt;
          d.mesh.rotation.x += d.rx * dt;
          d.mesh.rotation.y += d.ry * dt;
          d.mesh.rotation.z += d.rz * dt;
          const floor = d.lump ? 0.12 : 0.05;
          if (d.mesh.position.y <= floor && d.vy < 0) {
            d.mesh.position.y = floor;
            d.hits = (d.hits || 0) + 1;
            d.vy = -d.vy * (0.24 + Math.random() * 0.2);
            d.vx *= 0.62; d.vz *= 0.62;
            // a bounce throws the spin another way
            d.rx = -d.rx * 0.5 + (Math.random() - 0.5) * 8; d.rz = -d.rz * 0.5 + (Math.random() - 0.5) * 8; d.ry *= 0.7;
            if (d.vy < 1.3) { d.rest = true; d.mesh.rotation.x = Math.round(d.mesh.rotation.x / Math.PI) * Math.PI + (Math.random() - 0.5) * 0.3; d.mesh.rotation.z = (Math.random() - 0.5) * 0.3; }
          }
        }

        for (let i = 0; i < this.smokePuffs.length; i++) {
          const sm = this.smokePuffs[i];
          if (sm.life <= 0) continue;
          sm.life -= dt;
          if (sm.life <= 0) { sm.mesh.visible = false; continue; }
          const p = 1.0 - sm.life / sm.maxLife;
          sm.mesh.position.x += sm.vx * dt;
          sm.mesh.position.y += sm.vy * dt;
          sm.mesh.position.z += sm.vz * dt;
          sm.mesh.rotation.z += (sm.turn || 0) * dt;
          if (sm.size) {   // wells up, slows, thins out
            const drag = Math.exp(-1.6 * dt); sm.vx *= drag; sm.vz *= drag; sm.vy *= Math.exp(-0.7 * dt);
            sm.mesh.scale.setScalar(sm.size * (0.3 + 1.9 * Math.sqrt(p)));
            sm.mesh.material.opacity = sm.alpha * Math.min(1, p * 9) * (1 - p) * (1 - p * 0.4);
            continue;
          }
          sm.mesh.scale.setScalar(sm.light ? (0.22 + p * 0.8) : (0.55 + p * 2.15));
          sm.mesh.material.opacity = (1.0 - p) * (sm.light ? 0.22 : 0.62);
        }

        const showAero3D = (app.mode === 'driving' || app.mode === 'highlightReplay') && (kmh > 62 || app.superDashTimer > 0 || app.boostTimer > 0);
        const sH = Math.sin(playerRoot ? playerRoot.rotation.y : app.heading);
        const cH = Math.cos(playerRoot ? playerRoot.rotation.y : app.heading);
        const refX = playerRoot ? playerRoot.position.x : app.px;
        const refY = playerRoot ? playerRoot.position.y : app.py;
        const refZ = playerRoot ? playerRoot.position.z : app.pz;
        const streakSpeed = Math.max(45, kmh * 0.85);
        for (let i = 0; i < this.speedStreaks3D.length; i++) {
          const st = this.speedStreaks3D[i];
          st.mesh.visible = showAero3D;
          if (showAero3D) {
            st.zPhase -= streakSpeed * dt;
            if (st.zPhase < -10) st.zPhase += 44;
            const fwdDist = st.zPhase;
            st.mesh.position.set(
              refX + sH * fwdDist + cH * st.latOff,
              refY + st.yOff,
              refZ + cH * fwdDist - sH * st.latOff
            );
            st.mesh.rotation.y = playerRoot ? playerRoot.rotation.y : app.heading;
            st.mesh.scale.z = app.superDashTimer > 0 ? 1.85 : (1.0 + Math.min(0.8, (kmh - 60) / 140));
            st.mesh.material.opacity = app.superDashTimer > 0 ? 0.78 : Math.min(0.55, (kmh - 60) / 160);
          }
        }

        for (let i = 0; i < this.rings.length; i++) {
          const r = this.rings[i];
          if (r.life <= 0) continue;
          r.life -= dt;
          if (r.life <= 0) { r.mesh.visible = false; continue; }
          const p = 1 - r.life / r.maxLife;
          r.mesh.scale.setScalar(0.5 + p * r.maxRadius);
          r.mesh.material.opacity = (1 - p) * 0.85;
        }
        const isSuper = app.superDashTimer > 0 || app.mode === 'highlightReplay';
        const showRibbon = (app.mode === 'driving' || app.mode === 'highlightReplay') && (kmh > 36 || app.boostTimer > 0 || isSuper);
        this.windRibbons.forEach((wr) => {
          wr.mesh.visible = showRibbon;
          if (showRibbon) {
            const lat = wr.side * 1.18, back = -2.8;
            wr.mesh.position.set(
              refX + cH * lat + sH * back,
              refY + 0.95,
              refZ - sH * lat + cH * back
            );
            wr.mesh.rotation.y = playerRoot ? playerRoot.rotation.y : app.heading;
            wr.mesh.material.color.setHex(isSuper ? 0xfde047 : 0xe0f2fe);
            wr.mesh.material.opacity = isSuper ? 0.90 : Math.min(0.68, (kmh - 32) / 90);
          }
        });

        for (let i = 0; i < this.skidMarks.length; i++) {
          const sk = this.skidMarks[i];
          if (sk.life <= 0) continue;
          sk.life -= dt;
          if (sk.life <= 0) sk.mesh.visible = false;
          else if (sk.life < 1.2) sk.mesh.material.opacity = sk.life * 0.35;
        }

        CenterStage.update(dt);
        for (let i = this.impactBursts2D.length - 1; i >= 0; i--) {
          this.impactBursts2D[i].life -= dt;
          if (this.impactBursts2D[i].life <= 0) this.impactBursts2D.splice(i, 1);
        }
        this._sync();
      }
    };
