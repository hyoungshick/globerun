    // =========================================================================
    // 8B. RENDER PIPELINE + GAME FEEL LAYER
    //     RenderFX : HDR composer (MSAA on WebGL2) -> selective bloom -> grade
    //                pass (chromatic aberration, radial speed blur, vignette,
    //                damage edge, hit flash, film grain, letterbox), image-based
    //                lighting from a procedural sky, adaptive quality tiers.
    //     SparkFX  : GPU streak sparks + HDR impact flares that bloom.
    //     FeelFX   : one place that turns game events into camera, post-FX,
    //                boss hit-flash and haptic feedback.
    //     Everything degrades gracefully: if the composer cannot be created
    //     the game renders directly exactly as before.
    // =========================================================================

    const GRADE_SHADER = {
      uniforms: {
        tDiffuse: { value: null },
        uRes: { value: new THREE.Vector2(1280, 720) },
        uTime: { value: 0 },
        uChroma: { value: 0 },
        uZoomBlur: { value: 0 },
        uZoomCenter: { value: new THREE.Vector2(0.5, 0.52) },
        uFlashColor: { value: new THREE.Color(1, 1, 1) },
        uFlash: { value: 0 },
        uDamage: { value: 0 },
        uVignette: { value: 0.26 },
        uSat: { value: 1.18 },
        uContrast: { value: 1.08 },
        uWarm: { value: 0.5 },
        uGrain: { value: 0.018 },
        uLetterbox: { value: 0 },
        uDesat: { value: 0 },
        uLift: { value: new THREE.Vector3(0.010, 0.012, 0.024) }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tDiffuse;',
        'uniform vec2 uRes; uniform float uTime; uniform float uChroma; uniform float uZoomBlur; uniform vec2 uZoomCenter;',
        'uniform vec3 uFlashColor; uniform float uFlash; uniform float uDamage; uniform float uVignette;',
        'uniform float uSat; uniform float uContrast; uniform float uWarm; uniform float uGrain; uniform float uLetterbox; uniform float uDesat;',
        'uniform vec3 uLift;',
        'varying vec2 vUv;',
        'vec3 sampleCA(vec2 uv, vec2 dir, float ca) {',
        '  return vec3(texture2D(tDiffuse, uv + dir * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dir * ca).b);',
        '}',
        'void main() {',
        '  vec2 uv = vUv;',
        '  vec2 dir = uv - uZoomCenter;',
        '  float r = length(dir);',
        '  float ca = uChroma * 0.010 * r * r * 2.0;',
        '  vec3 col;',
        '  if (uZoomBlur > 0.002) {',
        '    vec3 acc = vec3(0.0);',
        '    float edgeW = smoothstep(0.18, 0.72, r);',
        '    for (int i = 0; i < 8; i++) {',
        '      float t = float(i) / 7.0;',
        '      vec2 u2 = uZoomCenter + dir * (1.0 - uZoomBlur * 0.042 * t * edgeW);',
        '      acc += sampleCA(u2, dir, ca);',
        '    }',
        '    col = acc / 8.0;',
        '  } else {',
        '    col = sampleCA(uv, dir, ca);',
        '  }',
        '  col = clamp(col, 0.0, 1.0);',
        '  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  col = mix(vec3(l), col, max(0.0, uSat - uDesat));',
        '  col = (col - 0.5) * uContrast + 0.5;',
        '  col += uLift * (1.0 - l);',
        '  col *= vec3(1.0 + uWarm * 0.035, 1.0 + uWarm * 0.008, 1.0 - uWarm * 0.04);',
        '  vec2 vv = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);',
        '  float rad = length(vv);',
        '  float vig = smoothstep(1.05, 0.28, rad);',
        '  col *= mix(1.0, vig, uVignette);',
        '  float edge = smoothstep(0.32, 0.95, rad);',
        '  col = mix(col, vec3(0.78, 0.02, 0.06), clamp(uDamage * edge, 0.0, 0.85));',
        '  col = mix(col, uFlashColor, clamp(uFlash, 0.0, 1.0));',
        '  float n = fract(sin(dot(floor(uv * uRes) + fract(uTime * 7.13) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);',
        '  col += (n - 0.5) * uGrain;',
        '  float lb = uLetterbox * 0.105;',
        '  float bar = step(uv.y, lb) + step(1.0 - lb, uv.y);',
        '  col = mix(col, vec3(0.0), clamp(bar, 0.0, 1.0));',
        '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
        '}'
      ].join('\n')
    };


    // ------------------------------------------------------------------------
    // Procedural sky dome: zenith/horizon gradient, sun disc + Mie glow, two
    // drifting fbm cloud layers with sun-side rim, stars at night. Replaces the
    // static canvas sky that washed the horizon out to white.
    // ------------------------------------------------------------------------
    function createProceduralSkyMaterial() {
      return new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color(0x1f63d6) }, uHorizon: { value: new THREE.Color(0xcfe6fb) },
          uGround: { value: new THREE.Color(0x2b3d33) }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5) },
          uSunColor: { value: new THREE.Color(0xfff4d6) }, uCloud: { value: new THREE.Color(0xffffff) },
          uCloudShade: { value: new THREE.Color(0x9fb4cc) }, uTime: { value: 0 }, uNight: { value: 0 }, uCover: { value: 0.48 }
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
        fragmentShader: [
          'uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor, uCloud, uCloudShade; uniform float uTime, uNight, uCover; varying vec3 vDir;',
          'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
          'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
          '  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }',
          'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }',
          'void main(){',
          '  vec3 d = normalize(vDir); float y = d.y;',
          '  float hz = pow(1.0 - clamp(y, 0.0, 1.0), 5.0);',
          '  vec3 col = mix(uZenith, uHorizon, clamp(hz + 0.08, 0.0, 1.0));',
          '  if (y < 0.0) col = mix(uHorizon, uGround, clamp(pow(-y * 4.0, 0.6), 0.0, 1.0));',
          '  vec3 sd = normalize(uSunDir); float mu = max(dot(d, sd), 0.0);',
          '  col += uSunColor * (pow(mu, 8.0) * 0.22 + pow(mu, 64.0) * 0.35) * (1.0 - uNight * 0.7);',
          '  float disc = smoothstep(0.9993, 0.99965, mu);',
          '  col = mix(col, uSunColor * (uNight > 0.5 ? 1.1 : 2.6), disc);',
          '  if (y > 0.015) {',
          '    vec2 uv = d.xz / (y + 0.12);',
          '    float c1 = fbm(uv * 0.9 + vec2(uTime * 0.006, uTime * 0.002));',
          '    float c2 = fbm(uv * 2.3 - vec2(uTime * 0.01, 0.0));',
          '    float dens = smoothstep(uCover, uCover + 0.28, c1 * 0.78 + c2 * 0.32);',
          '    float shade = smoothstep(0.0, 0.5, fbm(uv * 0.9 + sd.xz * 0.35 + vec2(uTime * 0.006, uTime * 0.002)) - c1 + 0.25);',
          '    vec3 cc = mix(uCloudShade, uCloud, shade) + uSunColor * pow(mu, 6.0) * 0.35;',
          '    float fade = smoothstep(0.015, 0.22, y);',
          '    col = mix(col, cc, dens * fade * 0.92);',
          '    if (uNight > 0.01) {',
          '      vec2 sp = floor(d.xz / (y + 0.35) * 220.0);',
          '      float st = step(0.9965, h21(sp)) * (0.6 + 0.4 * sin(uTime * 2.0 + h21(sp + 3.1) * 40.0));',
          '      col += vec3(st) * uNight * (1.0 - dens) * smoothstep(0.05, 0.4, y);',
          '    }',
          '  }',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
    }

    function syncProceduralSky(mesh, opts) {
      if (!mesh || !mesh.material || !mesh.material.uniforms) return;
      const u = mesh.material.uniforms;
      u.uZenith.value.setHex(opts.zenith); u.uHorizon.value.setHex(opts.horizon); u.uGround.value.setHex(opts.ground);
      u.uSunDir.value.copy(opts.sunDir).normalize(); u.uSunColor.value.setHex(opts.sunColor);
      u.uCloud.value.setHex(opts.cloud); u.uCloudShade.value.setHex(opts.cloudShade);
      u.uNight.value = opts.night; u.uCover.value = opts.cover;
    }

    // ------------------------------------------------------------------------
    // LookShading: light that every solid shares, written into three's own shader chunks so no material
    // needs its own patch and it costs no extra pass.
    //  - the foot of a wall and the underside of a body get less sky light (ground occlusion);
    //  - the distance glows toward the sun;
    //  - materials marked by lift() (ride, monster, traffic) catch the sky along their outline.
    // ------------------------------------------------------------------------
    const LookShading = {
      RIM: 0.62,
      install() {
        const C = THREE.ShaderChunk;
        if (C.__look) return;
        C.__look = true;
        C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float fogDepth;', 'varying float fogDepth;\n\tvarying float vLookY;');
        // the height of the point above the street, from its place in the view
        C.fog_vertex = C.fog_vertex.replace('#endif', '\tvLookY = cameraPosition.y + dot(viewMatrix[1].xyz, mvPosition.xyz);\n#endif');
        C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float fogDepth;', 'varying float fogDepth;\n\tvarying float vLookY;');
        C.lights_fragment_end += `
#if defined( STANDARD ) && defined( USE_FOG ) && ( NUM_HEMI_LIGHTS > 0 )
	{
		float lookUp = dot( geometry.normal, hemisphereLights[ 0 ].direction );
		#ifdef LOOK_RIM
			float lookH = smoothstep( -0.1, 1.5, vLookY );
		#else
			float lookH = smoothstep( -0.4, 4.5, vLookY );
		#endif
		float lookAo = mix( 1.0, mix( 0.52, 1.0, lookH ), 1.0 - max( lookUp, 0.0 ) ) * ( 1.0 - 0.45 * max( - lookUp, 0.0 ) );
		reflectedLight.indirectDiffuse *= lookAo;
		reflectedLight.indirectSpecular *= lookAo;
		reflectedLight.directDiffuse *= mix( 1.0, lookAo, 0.35 );
		#ifdef LOOK_RIM
			float lookRim = pow( 1.0 - saturate( dot( geometry.normal, geometry.viewDir ) ), 3.2 );
			reflectedLight.indirectSpecular += hemisphereLights[ 0 ].skyColor * ( lookRim * LOOK_RIM * smoothstep( -0.35, 0.7, lookUp ) );
		#endif
	}
#endif
`;
        C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `
	vec3 lookFog = fogColor;
	#if defined( STANDARD ) && ( NUM_DIR_LIGHTS > 0 )
		float lookSun = max( dot( normalize( - vViewPosition ), directionalLights[ 0 ].direction ), 0.0 );
		lookFog += directionalLights[ 0 ].color * ( 0.10 * lookSun * lookSun * lookSun );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, lookFog, fogFactor );`);
      },
      // Open ground in broad patches of lighter and darker growth with a faint mown band, instead of one flat
      // colour to the horizon. k: how strong (sand takes less).
      ground(mat, k) {
        mat.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(position, 1.0)).xz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec2 vGroundXZ;
            float gHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
            float gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
            .replace('#include <map_fragment>', `#include <map_fragment>
            float gWide = gNoise(vGroundXZ / 43.0) * 0.62 + gNoise(vGroundXZ / 13.0 + 7.0) * 0.38;
            float gBand = smoothstep(-0.25, 0.25, sin((vGroundXZ.x + vGroundXZ.y * 0.35) * 0.55)) - 0.5;
            float gNear = 1.0 - smoothstep(60.0, 260.0, length(vViewPosition));
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.72, 0.84, 0.74), vec3(1.34, 1.2, 0.86), smoothstep(0.22, 0.78, gWide)) * (1.0 + gBand * 0.13 * gNear), ${k.toFixed(2)});`);
        };
        mat.customProgramCacheKey = () => 'groundPatches' + k;
      },
      // Marks the solid materials of a figure that should stand out from the scenery.
      lift(root, k) {
        if (!root) return;
        const v = (this.RIM * (k || 1)).toFixed(3);
        root.traverse((o) => {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            if (!m || !m.isMeshStandardMaterial || !m.defines || m.defines.LOOK_RIM === v) return;
            m.defines.LOOK_RIM = v; m.needsUpdate = true;
          });
        });
      }
    };
    LookShading.install();

    // ------------------------------------------------------------------------
    // SunRig: where the key light stands. The sky shows the sun at the city's real hour, but a low sun
    // lights a street flat and stretches every shadow into a blur, so the light itself never comes in
    // lower than MIN_ELEV. The shadow map covers the street ahead rather than the street behind, and it
    // moves in whole texels, so still shadows do not crawl while the ride moves.
    // ------------------------------------------------------------------------
    const SunRig = {
      MIN_ELEV: 40, DIST: 200,
      _d: null,
      // The light's direction for a sun at (x, y, z): the same side of the sky, lifted when it is low, and turned
      // off the line of the starting street (axis). A sun along the street lights everything from the front.
      ACROSS: 58, axis: null,
      direction(x, y, z, out) {
        const h = Math.hypot(x, z) || 1e-6, el = Math.max(Math.atan2(y, h), this.MIN_ELEV * Math.PI / 180), c = Math.cos(el);
        let az = Math.atan2(x, z);
        if (this.axis != null) {
          let off = (az - this.axis) % Math.PI;                       // against the street, whichever way it is driven
          if (off > Math.PI / 2) off -= Math.PI; else if (off < -Math.PI / 2) off += Math.PI;
          const min = this.ACROSS * Math.PI / 180;
          if (Math.abs(off) < min) az += (off < 0 ? -min : min) - off;
        }
        return out.set(Math.sin(az) * c, Math.sin(el), Math.cos(az) * c);
      },
      place(light, sx, sy, sz, px, pz, heading, ahead) {
        if (!this._d) { this._d = new THREE.Vector3(); this._r = new THREE.Vector3(); this._u = new THREE.Vector3(); this._c = new THREE.Vector3(); }
        const d = this.direction(sx, sy, sz, this._d), cam = light.shadow.camera, reach = cam.right;
        const c = this._c.set(px, 0, pz);
        if (ahead) { c.x += Math.sin(heading) * reach * 0.42; c.z += Math.cos(heading) * reach * 0.42; }
        const texel = (cam.right - cam.left) / light.shadow.mapSize.width;
        const r = this._r.set(d.z, 0, -d.x).normalize(), u = this._u.crossVectors(d, r);
        const a = c.dot(r), b = c.dot(u);
        c.addScaledVector(r, Math.round(a / texel) * texel - a).addScaledVector(u, Math.round(b / texel) * texel - b);
        light.target.position.copy(c);
        light.position.copy(c).addScaledVector(d, this.DIST);
        light.target.updateMatrixWorld();
        return d;
      }
    };

    // ------------------------------------------------------------------------
    // GroundContact: the soft dark patch where something meets the street. A cast shadow leans away from
    // the sun; this one stays under the body, so a car, a monster or a tree stands on the ground at any
    // hour and quality setting. All patches of a city are one instanced mesh, rebuilt with the city.
    // ------------------------------------------------------------------------
    const GroundContact = {
      MOVING: 40, NEAR: 130,
      mesh: null, fixed: 0, _m: null,
      build(parent, spots) {
        const n = spots.length + this.MOVING;
        const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
        const size = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        g.setAttribute('aSize', size);
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          vertexShader: `attribute vec3 aSize; varying vec2 vP; varying vec3 vS; varying float vD;
            void main() { vS = aSize; vP = position.xz * aSize.xy; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
          fragmentShader: `varying vec2 vP; varying vec3 vS; varying float vD;
            void main() {
              float soft = min(vS.x, vS.y) * 0.62;
              float d = length(max(abs(vP) - (vS.xy - soft), 0.0)) / soft;
              float a = 1.0 - smoothstep(0.0, 1.0, d);
              gl_FragColor = vec4(0.02, 0.025, 0.05, a * a * vS.z * (1.0 - smoothstep(90.0, 170.0, vD)));
            }`
        });
        const im = new THREE.InstancedMesh(g, mat, n);
        im.name = 'groundContact'; im.frustumCulled = false; im.renderOrder = -2; im.matrixAutoUpdate = false;
        this.mesh = im; this.fixed = spots.length; this._n = 0;
        spots.forEach((p, i) => this._set(i, p.x, 0.05, p.z, 0, p.hw, p.hl || p.hw, p.a));
        for (let i = spots.length; i < n; i++) this._set(i, 0, -50, 0, 0, 0.01, 0.01, 0);
        parent.add(im);
      },
      _set(i, x, y, z, yaw, hw, hl, a) {
        const im = this.mesh, k = this._m || (this._m = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) });
        im.setMatrixAt(i, k.m.compose(k.p.set(x, y, z), k.q.setFromAxisAngle(k.up, yaw), k.s.set(hw, 1, hl)));
        im.geometry.attributes.aSize.setXYZ(i, hw, hl, a);
      },
      // One moving body. lift: how far it is off the ground; the patch widens and fades with it.
      _body(x, y, z, yaw, hw, hl, a, lift) {
        if (this._n >= this.MOVING) return;
        const up = Math.max(0, lift || 0), k = 1 + Math.min(1.2, up * 0.16);
        this._set(this.fixed + this._n++, x, y + 0.05, z, yaw, hw * k, hl * k, a / (1 + up * 0.55));
      },
      update() {
        const im = this.mesh;
        if (!im || !im.parent || !cityWorldGroup.visible) return;
        const last = this._n; this._n = 0;
        if (playerRoot && playerRoot.visible) {
          const r = (MOUNTS[app.mountId] || {}).radius || 1.2, deck = PhysicsArena.grounded ? (this._deck = app.py) : (this._deck || 0);
          if ((app.waterSubmergeOffset || 0) > -0.05) this._body(playerRoot.position.x, deck, playerRoot.position.z, playerRoot.rotation.y, r * 1.12, r * (app.mountId === 'bike' ? 1.5 : 1.95), 0.66, app.py - deck);
        }
        const b = world.boss || (typeof StageFlow !== 'undefined' && StageFlow.boss);
        if (b && b.mesh && b.mesh.visible) {
          const F = b.life && b.life.foot, lift = b.life ? b.life.lift : 0;
          if (F) this._body(b.mesh.position.x, 0, b.mesh.position.z, b.mesh.rotation.y, F.hw * 1.15, F.hl * 1.1, 0.7, lift + Math.max(0, b.mesh.position.y));
        }
        const near = this.NEAR * this.NEAR;
        for (const list of [world.aiCars, world.trams]) if (Array.isArray(list)) for (const v of list) {
          const m = v.mesh;
          if (!m || !m.visible) continue;
          const dx = m.position.x - app.px, dz = m.position.z - app.pz;
          if (dx * dx + dz * dz > near) continue;
          const B = PhysicsArena.vehicleBox(v);
          this._body(m.position.x, 0, m.position.z, m.rotation.y, B.hw * 1.2, B.hl * 1.1, 0.62, m.position.y);
        }
        for (let i = this._n; i < last; i++) this._set(this.fixed + i, 0, -50, 0, 0, 0.01, 0.01, 0);
        im.instanceMatrix.needsUpdate = true; im.geometry.attributes.aSize.needsUpdate = true;
      }
    };

    const RenderFX = {
      renderer: null, scene: null, camera: null,
      composer: null, renderPass: null, bloomPass: null, gradePass: null,
      enabled: false,
      tier: 'high',            // 'high' | 'medium' | 'low'
      userTier: 'auto',        // persisted option
      hdr: false,
      envRT: null, pmrem: null, envKey: '',
      frameTimes: [], adaptClock: 0, lastAdaptMs: 0,
      // A tier lost to a slow spell comes back: after this many smooth seconds of driving, one step up at
      // the next screen without driving. A step up that does not hold doubles the wait.
      RAISE_AFTER: 25, RAISE_TRIAL: 60,
      smoothSec: 0, raiseWait: 1, trialSec: 0,
      basePixelRatio: 1,
      toneFixClock: 0,

      // The scene being drawn, with or without the post-processing composer.
      liveScene() { return this.scene || (typeof scene !== 'undefined' ? scene : null); },

      init(renderer, scene, camera) {
        this.renderer = renderer; this.scene = scene; this.camera = camera;
        try { this.userTier = localStorage.getItem('globerun_gfx_tier') || 'auto'; } catch (e) {}
        try { const q = new URLSearchParams(location.search).get('gfx'); if (q && /^(auto|high|medium|low)$/.test(q)) this.userTier = q; } catch (e) {}
        const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
        this.isMobile = isMobile;
        this.tier = this.userTier !== 'auto' ? this.userTier : (isMobile ? 'medium' : 'high');
        this.basePixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 2);
        renderer.setPixelRatio(this.basePixelRatio);
        try {
          // Try HDR+MSAA first, then 8-bit+MSAA, then plain 8-bit; keep the first framebuffer
          // the driver reports complete (some mobile GPUs refuse multisampled half-float).
          const attempts = [{ hdr: true, msaa: true }, { hdr: false, msaa: true }, { hdr: false, msaa: false }];
          let ok = false;
          for (let i = 0; i < attempts.length && !ok; i++) {
            this._buildComposer(attempts[i]);
            ok = this._fboOk(this.composer.renderTarget1) && this._fboOk(this.composer.renderTarget2);
            if (!ok) this._disposeComposer();
          }
          if (!ok) throw new Error('no complete framebuffer configuration');
          this.enabled = true;
        } catch (e) {
          console.warn('[RenderFX] composer unavailable, direct render', e);
          this.enabled = false;
        }
        this.applyTier(this.tier, true);
        try { this.pmrem = new THREE.PMREMGenerator(renderer); this.pmrem.compileEquirectangularShader(); } catch (e) { this.pmrem = null; }
      },

      // Offscreen work borrows renderer state, even if the driver rejects a
      // framebuffer, render or readback. Restore the complete target binding
      // (including cube face/mip), not just the target object.
      withTarget(r, target, draw) {
        const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
        const color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
        try {
          r.setRenderTarget(target);
          return draw();
        } finally {
          try { r.setRenderTarget(prev, face, mip); }
          finally { r.setClearColor(color, alpha); }
        }
      },

      // A preview may temporarily render an object that still belongs to the
      // live game or to a model cache. Never transfer its ownership or pose.
      withSceneObject(obj, target, draw) {
        const parent = obj.parent, index = parent ? parent.children.indexOf(obj) : -1;
        const pos = obj.position.clone(), rot = obj.rotation.clone(), scale = obj.scale.clone(), visible = obj.visible;
        try {
          target.add(obj);
          return draw();
        } finally {
          if (obj.parent !== parent) {
            if (parent) parent.add(obj);
            else if (obj.parent) obj.parent.remove(obj);
          }
          if (parent && index >= 0) {
            const i = parent.children.indexOf(obj);
            if (i !== index && i >= 0) { parent.children.splice(i, 1); parent.children.splice(index, 0, obj); }
          }
          obj.position.copy(pos); obj.rotation.copy(rot); obj.scale.copy(scale); obj.visible = visible;
          obj.updateMatrixWorld(true);
        }
      },

      _fboOk(rt) {
        const r = this.renderer, gl = r.getContext();
        try {
          return this.withTarget(r, rt, () => {
            r.clear();
            const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            return st === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
          });
        } catch (e) { return false; }
      },

      _disposeComposer() {
        if (!this.composer) return;
        try {
          this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose();
          this.composer.passes.forEach((p) => { if (p.dispose) p.dispose(); });
        } catch (e) {}
        this.composer = null; this.fxaaPass = null;
      },

      _buildComposer(opt) {
        const want = opt || { hdr: true, msaa: true };
        const r = this.renderer;
        const size = r.getSize(new THREE.Vector2());
        const pr = r.getPixelRatio();
        const w = Math.max(2, Math.floor(size.x * pr)), h = Math.max(2, Math.floor(size.y * pr));
        const gl = r.getContext();
        const isGL2 = r.capabilities.isWebGL2;
        const ext = r.extensions;
        this.hdr = want.hdr && (isGL2 ? !!(ext.get('EXT_color_buffer_float') || ext.get('EXT_color_buffer_half_float')) : !!ext.get('EXT_color_buffer_half_float'));
        const rtOpts = {
          minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
          type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, stencilBuffer: false
        };
        let rt;
        if (want.msaa && isGL2 && THREE.WebGLMultisampleRenderTarget) {
          rt = new THREE.WebGLMultisampleRenderTarget(w, h, rtOpts);
          rt.samples = this.isMobile ? 2 : 4;
        } else {
          rt = new THREE.WebGLRenderTarget(w, h, rtOpts);
        }
        this.composer = new THREE.EffectComposer(r, rt);
        this.renderPass = new THREE.RenderPass(this.scene, this.camera);
        this.composer.addPass(this.renderPass);
        // HDR: only values pushed above 1.0 (FX with toneMapped=false, additive overlaps) bloom.
        this.bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.4, 0.45, this.hdr ? 1.08 : 0.94);
        const bloomSetSize = this.bloomPass.setSize.bind(this.bloomPass);
        this.bloomPass.setSize = (bw, bh) => bloomSetSize(Math.max(2, Math.round(bw * this.bloomScale)), Math.max(2, Math.round(bh * this.bloomScale)));
        this.bloomScale = 1;
        this.composer.addPass(this.bloomPass);
        this.gradePass = new THREE.ShaderPass(GRADE_SHADER);
        this.composer.addPass(this.gradePass);
        this.gradePass.uniforms.uRes.value.set(w, h);
        if (!(want.msaa && isGL2)) {
          this.fxaaPass = new THREE.ShaderPass(THREE.FXAAShader);
          this.fxaaPass.material.uniforms.resolution.value.set(1 / w, 1 / h);
          this.composer.addPass(this.fxaaPass);
        }
      },

      applyTier(tier, silent) {
        this.tier = tier;
        if (this.bloomPass) {
          this.bloomPass.enabled = (tier !== 'low');
          this.bloomScale = tier === 'high' ? 0.75 : 0.5;
        }
        const prScale = tier === 'high' ? 1 : (tier === 'medium' ? 0.85 : 0.7);
        const pr = Math.max(0.75, this.basePixelRatio * prScale);
        this.renderer.setPixelRatio(pr);
        this.resize();
        this._applyShadowTier(tier);
        if (!silent) this._syncOptionLabel();
      },

      // Sun shadows scale with the tier: a smaller map over a smaller area keeps the same sharpness
      // near the player while drawing far fewer shadow pixels on phones.
      _applyShadowTier(tier) {
        if (typeof dirLight === 'undefined' || !dirLight || !dirLight.shadow) return;
        const size = tier === 'high' ? 2048 : (tier === 'medium' ? 1536 : 1024);
        const bound = tier === 'high' ? 95 : (tier === 'medium' ? 76 : 60);   // SunRig puts most of it ahead of the ride
        const sh = dirLight.shadow;
        if (sh.mapSize.width !== size) {
          sh.mapSize.set(size, size);
          if (sh.map) { sh.map.dispose(); sh.map = null; }
        }
        const c = sh.camera;
        if (c.right !== bound) { c.left = -bound; c.right = bound; c.top = bound; c.bottom = -bound; c.updateProjectionMatrix(); }
      },

      setUserTier(t) {
        this.userTier = t;
        try { localStorage.setItem('globerun_gfx_tier', t); } catch (e) {}
        this.applyTier(t === 'auto' ? (this.isMobile ? 'medium' : 'high') : t);
      },

      cycleUserTier() {
        const order = ['auto', 'high', 'medium', 'low'];
        this.setUserTier(order[(order.indexOf(this.userTier) + 1) % order.length]);
        this._syncOptionLabel();
      },

      _syncOptionLabel() {
        const el = document.getElementById('optGfxToggleBtn');
        if (!el) return;
        const ko = (typeof app !== 'undefined' && app.lang === 'ko');
        const names = ko ? { auto: '자동', high: '높음', medium: '보통', low: '낮음' } : { auto: 'AUTO', high: 'HIGH', medium: 'MED', low: 'LOW' };
        el.textContent = names[this.userTier] + (this.userTier === 'auto' ? ' · ' + names[this.tier] : '');
      },

      resize() {
        if (!this.renderer) return;
        const el = this.renderer.domElement.parentElement || document.body;
        const w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
        this.renderer.setSize(w, h);
        if (this.composer) {
          const pr = this.renderer.getPixelRatio();
          this.composer.setPixelRatio(pr);
          this.composer.setSize(w, h);
          this.gradePass.uniforms.uRes.value.set(w * pr, h * pr);
          if (this.fxaaPass) this.fxaaPass.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
        }
      },

      // Additive FX materials are excluded from tone mapping so they can exceed 1.0
      // in the HDR buffer and feed the bloom. Runs on a slow clock, flags each material once.
      _promoteFxMaterials() {
        if (!this.hdr) return;
        this.scene.traverse((o) => {
          const m = o.material;
          if (!m || Array.isArray(m)) return;
          if (m.__fxPromoted) return;
          m.__fxPromoted = true;
          if (m.blending === THREE.AdditiveBlending && m.toneMapped !== false) {
            m.toneMapped = false;
            m.needsUpdate = true;
          }
        });
      },

      // Image-based lighting from a procedural sky dome (sky / horizon / ground + sun),
      // so every MeshStandardMaterial gets soft ambient and believable reflections.
      updateEnvironment(skyHex, horizonHex, groundHex, sunDir, sunHex, sunStrength) {
        if (!this.pmrem || !this.scene) return;
        const key = [skyHex, horizonHex, groundHex, sunHex, Math.round(sunDir.x * 10), Math.round(sunDir.y * 10), Math.round(sunDir.z * 10)].join('|');
        if (key === this.envKey) return;
        this.envKey = key;
        const envScene = new THREE.Scene();
        const mat = new THREE.ShaderMaterial({
          side: THREE.BackSide, depthWrite: false,
          uniforms: {
            uSky: { value: new THREE.Color(skyHex) }, uHor: { value: new THREE.Color(horizonHex) },
            uGnd: { value: new THREE.Color(groundHex) }, uSunDir: { value: sunDir.clone().normalize() },
            uSun: { value: new THREE.Color(sunHex).multiplyScalar(sunStrength) }
          },
          vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: [
            'uniform vec3 uSky; uniform vec3 uHor; uniform vec3 uGnd; uniform vec3 uSunDir; uniform vec3 uSun; varying vec3 vDir;',
            'void main(){ float y = vDir.y;',
            ' vec3 c = y > 0.0 ? mix(uHor, uSky, pow(clamp(y,0.0,1.0), 0.55)) : mix(uHor * 0.75, uGnd, pow(clamp(-y,0.0,1.0), 0.35));',
            ' float s = max(0.0, dot(normalize(vDir), uSunDir));',
            ' c += uSun * (pow(s, 220.0) * 6.0 + pow(s, 9.0) * 0.35);',
            ' gl_FragColor = vec4(c, 1.0);',
            ' #include <encodings_fragment>',
            '}'
          ].join('\n')
        });
        const envGeo = new THREE.SphereGeometry(10, 32, 16);
        envScene.add(new THREE.Mesh(envGeo, mat));
        const rt = this.pmrem.fromScene(envScene, 0.02);
        if (this.envRT) this.envRT.dispose();
        this.envRT = rt;
        this.scene.environment = rt.texture;
        mat.dispose(); envGeo.dispose();
      },

      clearEnvironment() {
        if (this.scene) this.scene.environment = null;
        this.envKey = '';
      },

      // The best tier the automatic setting uses on this device: the one it starts with.
      _autoTop() { return this.isMobile ? 'medium' : 'high'; },

      _adapt(rawDtMs) {
        if (this.userTier !== 'auto') return;
        const now = performance.now(), driving = typeof app !== 'undefined' && app.mode === 'driving' && !app.paused;
        // Changing the tier rebuilds the buffers, so a step up waits for a screen without driving.
        if (!driving && this.tier !== this._autoTop() && this.smoothSec >= this.RAISE_AFTER * this.raiseWait) {
          this.smoothSec = 0; this.trialSec = this.RAISE_TRIAL; this.frameTimes.length = 0;
          this.lastAdaptMs = now;
          this.applyTier(this.tier === 'low' ? 'medium' : 'high');
          return;
        }
        if (driving) {
          this.trialSec = Math.max(0, this.trialSec - rawDtMs / 1000);
          this._winSec = (this._winSec || 0) + rawDtMs / 1000;
        }
        this.frameTimes.push(rawDtMs);
        if (this.frameTimes.length < 90) return;
        const sorted = this.frameTimes.slice().sort((a, b) => a - b);
        const p75 = sorted[Math.floor(sorted.length * 0.75)];
        this.frameTimes.length = 0;
        const drove = this._winSec || 0; this._winSec = 0;
        // Smooth means about 55 fps or more: a 60 Hz screen never shows more headroom than that.
        if (p75 > 24) this.smoothSec = 0;
        else if (p75 < 18) this.smoothSec += drove;
        if (now - this.lastAdaptMs < 4000) return;
        if (!Gate.foreground()) return;
        if (p75 > 24 && this.tier !== 'low') {
          this.lastAdaptMs = now;
          if (this.trialSec > 0) { this.raiseWait = Math.min(16, this.raiseWait * 2); this.trialSec = 0; }
          this.applyTier(this.tier === 'high' ? 'medium' : 'low');
        } else if (p75 < 13 && this.tier !== 'high' && !this.isMobile) {
          this.lastAdaptMs = now;
          this.applyTier(this.tier === 'low' ? 'medium' : 'high');
        }
      },

      render(rawDt) {
        const r = this.renderer;
        if (rawDt) this._adapt(rawDt * 1000);
        this.toneFixClock -= (rawDt || 0.016);
        if (!this.enabled) { r.render(this.scene, this.camera); return; }
        const u = this.gradePass.uniforms;
        FeelFX.writeUniforms(u, rawDt || 0.016);
        try {
          this.composer.render(rawDt || 0.016);
        } catch (e) {
          console.warn('[RenderFX] composer failed, falling back to direct render', e);
          this.enabled = false;
          r.setRenderTarget(null);
          r.render(this.scene, this.camera);
        }
      }
    };

    // ------------------------------------------------------------------------
    // Gets a new stage ready on the GPU before it is driven. A shader is compiled, a picture sent and a shape
    // uploaded the first time each is drawn, so a fresh city used to stall a frame whenever something new came into
    // view: two dozen shaders and over a thousand shapes during the free ride alone. StageWarm draws the stage a few
    // objects at a time into a tiny target while the ride is being picked, with the scene's own light and fog, so
    // the programs are the very ones the ride will use. First one object for every shader and every picture, then the rest from near to far. Whoever is quick at the pick waits once, before the ride moves.
    // ------------------------------------------------------------------------
    const StageWarm = {
      LAYER: 30, FIRST: 3, REST: 16, RIDE: 8, NEAR: 220,   // objects a frame: new shaders and pictures, the rest, while driving; metres
      queue: [], firsts: 0, ready: null, started: false, rt: null, cam: null,
      reset() { this.queue = []; this.firsts = 0; this.ready = null; this.started = false; },
      // Called whenever the city is put on show; a stage is listed once.
      begin() {
        if (!RenderFX.scene || !world.baseGround || this.ready === world.baseGround) return;
        this.ready = world.baseGround; this.started = false;
        if (StageFlow.boss && StageFlow.boss.spec && StageFlow.boss.spec.cityTheme === 'antarctic_titan') TitanRig.of(StageFlow.boss);   // its joints are part of its shader
        RoadFeel._ensure();   // its grass and dust are otherwise made the first time the ride leaves the road
        const scene = RenderFX.scene, seen = new Set(), first = [], rest = [], hidden = [], held = StageFlow.boss && StageFlow.boss.mesh, v = new THREE.Vector3();
        scene.updateMatrixWorld();
        // What a material brings that is new: its shader (its kind, its switches and which pictures it has) and those pictures.
        const news = (o) => [].concat(o.material).map((m) => {
          const pics = Object.keys(m).filter((k) => m[k] && m[k].isTexture);
          return [[m.type, m.vertexShader, m.fragmentShader, m.customProgramCacheKey(), JSON.stringify(m.defines), pics.map((k) => k + m[k].encoding), m.side, m.vertexColors, m.flatShading, m.fog,
            m.alphaTest, m.combine, m.toneMapped, m.premultipliedAlpha, m.clearcoat > 0, m.sizeAttenuation, !!o.isInstancedMesh, !!o.instanceColor, !!o.isSkinnedMesh].join()].concat(pics.map((k) => m[k].uuid));
        }).flat();
        const list = (o, shown) => {
          if (o === held) shown = true;                    // the monster waits out of sight and comes in whole
          else if (!o.visible || !(o.layers.mask & camera.layers.mask)) shown = false;   // InstanceMirror keeps its sources on a layer of their own
          if (o.material && (o.isMesh || o.isSprite || o.isPoints || o.isLine)) (shown ? rest : hidden).push(o);
          o.children.forEach((c) => list(c, shown));
        };
        list(scene, true);
        // Something hidden (a pool of sparks, the source of an instanced copy) only needs its material ready.
        const take = (o) => { const n = news(o).filter((k) => !seen.has(k)); if (!n.length) return false; n.forEach((k) => seen.add(k)); first.push(o); return true; };
        const far = rest.filter((o) => !take(o)).map((o) => {
          const b = o.geometry && o.geometry.boundingSphere;
          if (b) v.copy(b.center).applyMatrix4(o.matrixWorld); else v.setFromMatrixPosition(o.matrixWorld);
          return { o, d: Math.hypot(v.x - app.px, v.z - app.pz) - (b ? b.radius : 0) };
        }).sort((a, b) => a.d - b.d);
        hidden.forEach(take);
        this.firsts = first.length; this.near = first.length + far.filter((f) => f.d < this.NEAR).length;
        this.queue = first.concat(far.map((f) => f.o));
      },
      // One frame's share, from presentFrame.
      step() {
        if (!this.queue.length || !cityWorldGroup.visible) return;
        let n = this.firsts > 0 ? this.FIRST : this.REST;
        if (app.mode !== 'mountPick') {
          n = this.started ? this.RIDE : Math.max(this.RIDE, this.near);   // what is left of the shaders and the near streets, once
          this.started = true;
        }
        const part = this.queue.splice(0, n);
        this.firsts = Math.max(0, this.firsts - part.length); this.near = Math.max(0, this.near - part.length);
        this._draw(part);
      },
      _draw(part) {
        const r = RenderFX.renderer, scene = RenderFX.scene, undo = [];
        const put = (o, k, val) => { if (o[k] !== val) { const was = o[k]; undo.push(() => { o[k] = was; }); o[k] = val; } };
        if (!this.rt) {
          const like = RenderFX.composer && RenderFX.composer.renderTarget1 && RenderFX.composer.renderTarget1.texture;
          this.rt = new THREE.WebGLRenderTarget(4, 4, like ? { type: like.type, format: like.format, encoding: like.encoding } : { encoding: r.outputEncoding });
          this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(this.LAYER);
        }
        this.cam.position.copy(camera.position); this.cam.quaternion.copy(camera.quaternion); this.cam.projectionMatrix.copy(camera.projectionMatrix);
        const lights = (o) => {
          if (!o.visible) return;
          // Match the live camera's lights and undo their temporary warm
          // layer too. A later batch may reveal a now-hidden ancestor.
          if (o.isLight && o.layers.test(camera.layers)) put(o.layers, 'mask', o.layers.mask | (1 << this.LAYER));
          o.children.forEach(lights);
        };
        lights(scene);                                     // the lights that are on now, before anything hidden is opened
        part.forEach((o) => {
          let top = o; while (top.parent) top = top.parent;
          if (top !== scene) return;                       // taken away since it was listed
          const mask = o.layers.mask; undo.push(() => { o.layers.mask = mask; });
          o.layers.enable(this.LAYER); put(o, 'frustumCulled', false);
          for (let a = o; a; a = a.parent) put(a, 'visible', true);
        });
        put(scene, 'autoUpdate', false);
        const was = r.getRenderTarget();
        try { r.setRenderTarget(this.rt); r.render(scene, this.cam); }
        catch (e) { console.warn('[StageWarm] skipped', e); this.queue = []; }
        finally { r.setRenderTarget(was); while (undo.length) undo.pop()(); }
      }
    };

    // ------------------------------------------------------------------------
    // GPU streak sparks: each spark is a camera-facing quad stretched between
    // its head and its tail (head - velocity * streak), so fast sparks read as
    // glowing lines at any resolution. HDR colours (>1) feed the bloom.
    // ------------------------------------------------------------------------
    const SparkFX = {
      MAX: 720, mesh: null, geo: null, sparks: [], cursor: 0,
      flares: [], flareTex: null,

      init(scene) {
        const n = this.MAX;
        const geo = new THREE.BufferGeometry();
        const head = new Float32Array(n * 4 * 3), tail = new Float32Array(n * 4 * 3);
        const corner = new Float32Array(n * 4 * 2), color = new Float32Array(n * 4 * 4);
        const idx = new Uint16Array(n * 6);
        for (let i = 0; i < n; i++) {
          const v = i * 4;
          corner.set([0, -1, 0, 1, 1, -1, 1, 1], v * 2);
          idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
        }
        geo.setAttribute('position', new THREE.BufferAttribute(head, 3));
        geo.setAttribute('aTail', new THREE.BufferAttribute(tail, 3));
        geo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
        geo.setAttribute('aColor', new THREE.BufferAttribute(color, 4));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
          uniforms: { uRes: { value: new THREE.Vector2(1280, 720) }, uWidth: { value: 2.6 } },
          vertexShader: [
            'attribute vec3 aTail; attribute vec2 aCorner; attribute vec4 aColor;',
            'uniform vec2 uRes; uniform float uWidth; varying vec4 vColor; varying float vV;',
            'void main(){',
            '  vec4 h = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
            '  vec4 t = projectionMatrix * modelViewMatrix * vec4(aTail, 1.0);',
            '  vec2 hs = h.xy / max(h.w, 0.001) * uRes, ts = t.xy / max(t.w, 0.001) * uRes;',
            '  vec2 d = hs - ts; float len = length(d); d = len > 0.001 ? d / len : vec2(1.0, 0.0);',
            '  vec2 n = vec2(-d.y, d.x);',
            '  vec4 p = mix(t, h, aCorner.x);',
            '  float w = uWidth * aColor.a * (0.55 + 0.45 * aCorner.x) * clamp(60.0 / max(p.w, 1.0), 0.6, 3.5);',
            '  p.xy += (n * aCorner.y * w + d * (aCorner.x * 2.0 - 1.0) * w) / uRes * p.w;',
            '  gl_Position = p; vColor = aColor; vV = aCorner.y;',
            '}'
          ].join('\n'),
          fragmentShader: [
            'varying vec4 vColor; varying float vV;',
            'void main(){ float a = 1.0 - abs(vV); a = a * a; gl_FragColor = vec4(vColor.rgb * a * vColor.a, a * vColor.a); }'
          ].join('\n')
        });
        mat.__fxPromoted = true;
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 20;
        this.geo = geo;
        scene.add(this.mesh);
        for (let i = 0; i < this.MAX; i++) this.sparks.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, drag: 2, grav: 22, streak: 0.04 });

        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        const grd = g.createRadialGradient(32, 32, 1.5, 32, 32, 32);
        grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, 'rgba(255,255,255,0.75)');
        grd.addColorStop(0.45, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
        this.flareTex = new THREE.CanvasTexture(c);
        for (let i = 0; i < 10; i++) {
          const sm = new THREE.SpriteMaterial({ map: this.flareTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, fog: false });
          sm.__fxPromoted = true;
          const sp = new THREE.Sprite(sm); sp.visible = false; sp.renderOrder = 21;
          scene.add(sp);
          this.flares.push({ sprite: sp, life: 0, max: 0.15, size: 6, intensity: 3, base: new THREE.Color(1, 1, 1) });
        }
      },

      // Burst of sparks. hex = base colour, count, speed (m/s), opts: {up, spread, dirX, dirZ, hot}
      burst(x, y, z, hex, count, speed, opts) {
        if (!this.mesh) return;
        const o = opts || {};
        const col = new THREE.Color(hex);
        const hot = o.hot === undefined ? 3.2 : o.hot;
        const spread = o.spread === undefined ? 1 : o.spread;
        const n = Math.min(count, 160);
        for (let i = 0; i < n; i++) {
          const s = this.sparks[this.cursor];
          this.cursor = (this.cursor + 1) % this.MAX;
          const th = Math.random() * Math.PI * 2, ph = Math.acos(1 - Math.random() * (1 + (o.up || 0.35)));
          let dx = Math.sin(ph) * Math.cos(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.sin(th);
          if (o.dirX !== undefined) { dx = dx * spread + o.dirX; dz = dz * spread + o.dirZ; }
          const sp = speed * (0.35 + Math.random() * 0.9);
          s.x = x; s.y = y; s.z = z;
          s.vx = dx * sp; s.vy = Math.abs(dy) * sp * 0.8 + 2; s.vz = dz * sp;
          s.max = s.life = 0.35 + Math.random() * 0.55;
          const whiteMix = Math.random() * 0.6;
          s.r = (col.r + (1 - col.r) * whiteMix) * hot; s.g = (col.g + (1 - col.g) * whiteMix) * hot; s.b = (col.b + (1 - col.b) * whiteMix) * hot;
          s.drag = 1.6 + Math.random() * 1.4; s.grav = 20 + Math.random() * 10;
          s.streak = 0.028 + Math.random() * 0.03;
        }
      },

      flare(x, y, z, hex, size, intensity, life) {
        let best = this.flares[0];
        if (!best) return;
        for (let i = 0; i < this.flares.length; i++) if (this.flares[i].life <= 0) { best = this.flares[i]; break; }
        best.life = best.max = life || 0.16;
        best.size = size || 7; best.intensity = intensity || 3.2;
        best.sprite.position.set(x, y, z);
        best.base.setHex(hex === undefined ? 0xfff3c4 : hex);
        best.sprite.visible = true;
      },

      update(dt, rendererW, rendererH, pixelRatio) {
        if (!this.mesh) return;
        const pos = this.geo.attributes.position.array, tail = this.geo.attributes.aTail.array, colr = this.geo.attributes.aColor.array;
        let alive = 0;
        for (let i = 0; i < this.MAX; i++) {
          const s = this.sparks[i];
          const b3 = i * 12, b4 = i * 16;
          if (s.life <= 0) {
            if (colr[b4 + 3] !== 0) { for (let k = 0; k < 4; k++) colr[b4 + k * 4 + 3] = 0; }
            continue;
          }
          alive++;
          s.life -= dt;
          const dr = Math.exp(-s.drag * dt);
          s.vx *= dr; s.vz *= dr; s.vy = s.vy * dr - s.grav * dt;
          s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
          if (s.y < 0.05 && s.vy < 0) { s.y = 0.05; s.vy *= -0.38; s.vx *= 0.7; s.vz *= 0.7; }
          const k = Math.max(0, s.life / s.max);
          const a = Math.min(1, k * 1.6);
          const tx = s.x - s.vx * s.streak, ty = s.y - s.vy * s.streak, tz = s.z - s.vz * s.streak;
          for (let v = 0; v < 4; v++) {
            pos[b3 + v * 3] = s.x; pos[b3 + v * 3 + 1] = s.y; pos[b3 + v * 3 + 2] = s.z;
            tail[b3 + v * 3] = tx; tail[b3 + v * 3 + 1] = ty; tail[b3 + v * 3 + 2] = tz;
            colr[b4 + v * 4] = s.r * (0.6 + 0.4 * k); colr[b4 + v * 4 + 1] = s.g * k; colr[b4 + v * 4 + 2] = s.b * k * k; colr[b4 + v * 4 + 3] = a;
          }
        }
        this.mesh.visible = alive > 0;
        if (alive > 0) {
          this.geo.attributes.position.needsUpdate = true;
          this.geo.attributes.aTail.needsUpdate = true;
          this.geo.attributes.aColor.needsUpdate = true;
        }
        this.mesh.material.uniforms.uRes.value.set(rendererW * 0.5, rendererH * 0.5);
        this.mesh.material.uniforms.uWidth.value = 2.2 * (pixelRatio || 1);
        for (let i = 0; i < this.flares.length; i++) {
          const f = this.flares[i];
          if (f.life <= 0) { f.sprite.visible = false; continue; }
          f.life -= dt;
          const k = Math.max(0, f.life / f.max);
          const s = f.size * (1.0 + (1 - k) * 1.4);
          f.sprite.scale.set(s, s, 1);
          const e = f.intensity * Math.min(1, k * 1.5);
          f.sprite.material.color.setRGB(f.base.r * e, f.base.g * e, f.base.b * e);
          f.sprite.material.opacity = 1;
        }
      },

      clear() {
        this.sparks.forEach((s) => { s.life = 0; });
        this.flares.forEach((f) => { f.life = 0; f.sprite.visible = false; });
      }
    };

    // ------------------------------------------------------------------------
    // Comfort: the "reduce shake and flashes" option. Shake, roll, camera kicks and screen
    // flashes are scaled down where they are applied (camera and post-FX), so every effect in
    // the game obeys it, whoever raised it. Defaults to the device's reduced-motion setting.
    // ------------------------------------------------------------------------
    const Comfort = {
      KEY: 'globerun_comfort_v1', reduced: null,
      SHAKE_REDUCED: 0.25, FLASH_REDUCED: 0.2,
      isReduced() {
        if (this.reduced === null) {
          let v = null;
          try { v = localStorage.getItem(this.KEY); } catch (e) {}
          if (v === '1' || v === '0') this.reduced = v === '1';
          else { try { this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { this.reduced = false; } }
        }
        return this.reduced;
      },
      set(on) {
        this.reduced = !!on;
        try { localStorage.setItem(this.KEY, on ? '1' : '0'); } catch (e) {}
      },
      shake() { return this.isReduced() ? this.SHAKE_REDUCED : 1; },
      flash() { return this.isReduced() ? this.FLASH_REDUCED : 1; }
    };

    // ------------------------------------------------------------------------
    // FeelFX: event -> (post-FX pulse, camera roll/kick, boss flash, haptics)
    // ------------------------------------------------------------------------
    const FeelFX = {
      chroma: 0, flash: 0, flashColor: new THREE.Color(1, 1, 1), damage: 0, zoomKick: 0,
      rollTrauma: 0, kickBack: 0, letterbox: 0, desat: 0, time: 0,
      bossFlashT: 0, bossFlashMats: null, speedBlur: 0, lowHpPhase: 0,

      // One hit asks for a buzz from several places; the phone plays only the last one it was told. So the
      // strongest buzz of a moment stands, and a weaker one right behind it is dropped.
      vibrate(pattern) {
        const p = Array.isArray(pattern) ? pattern : [0, pattern], on = p.reduce((a, v, i) => a + (i % 2 ? v : 0), 0);
        if (this.time >= (this._vibAt || 0) && this.time - (this._vibAt || 0) < 0.12 && on < (this._vibOn || 0)) return;
        this._vibAt = this.time; this._vibOn = on;
        try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
      },

      // One place that sizes the feedback for a hit, so the game stays in proportion: a scrape
      // or a light bump is 'light', a solid ram 'medium', a dash hit or a big landing 'heavy', a
      // monster finished off 'finisher'. Each tier is a bundle: camera shake, roll, a short
      // freeze (hit-stop, at most HITSTOP_MAX) and a buzz. Visual flashes, sparks and sounds
      // stay with the event that knows its colour and place.
      TIERS: {
        light:    { trauma: 0.18, roll: 0.22, stop: 0,     vib: 15 },
        medium:   { trauma: 0.38, roll: 0.45, stop: 0.045, vib: [0, 35] },
        heavy:    { trauma: 0.62, roll: 0.7,  stop: 0.08,  vib: [0, 55, 25, 40] },
        finisher: { trauma: 0.85, roll: 0.95, stop: 0.13,  vib: [0, 80, 30, 80] }
      },
      feedback(tier) {
        const T = this.TIERS[tier];
        if (!T) return;
        PhysicsArena.camTrauma = Math.min(1, Math.max(PhysicsArena.camTrauma || 0, T.trauma));
        this.rollTrauma = Math.min(1, Math.max(this.rollTrauma, T.roll));
        if (T.stop > 0) PhysicsArena.freeze(T.stop);
        this.vibrate(T.vib);
      },
      tierFor(mag) { return mag >= 1.1 ? 'heavy' : (mag >= 0.55 ? 'medium' : 'light'); },

      impact(x, y, z, mag, colorStr) {
        const m = Math.min(1.8, Math.max(0.2, mag));
        this.feedback(this.tierFor(m));
        this.chroma = Math.min(1.6, this.chroma + m * 0.55);
        this.rollTrauma = Math.min(1, this.rollTrauma + m * 0.45);
        this.kickBack = Math.min(1.4, this.kickBack + m * 0.5);
        if (m >= 0.55) {
          this.zoomKick = Math.min(1.2, this.zoomKick + m * 0.45);
          this.flash = Math.max(this.flash, Math.min(0.16, m * 0.08));
          this.flashColor.set(colorStr && typeof colorStr === 'string' ? colorStr : '#fff6d5').lerp(new THREE.Color(1, 1, 1), 0.55);
        }
        const hex = typeof colorStr === 'string' ? new THREE.Color(colorStr).getHex() : (colorStr || 0xffd27a);
        SparkFX.burst(x, Math.max(0.4, y), z, hex, Math.floor(10 + m * 26), 9 + m * 10, { up: 0.5 });
        SparkFX.burst(x, Math.max(0.4, y), z, 0xffb347, Math.floor(6 + m * 10), 14 + m * 12, { up: 0.2, hot: 4.2 });
        SparkFX.flare(x, Math.max(0.6, y), z, 0xfff1c2, 1.2 + m * 1.4, 1.2, 0.06 + m * 0.03);
      },

      bossHit(b, x, y, z, isSuper, isFinal) {
        const m = isSuper ? 1.6 : 1.15;
        this.feedback(isFinal ? 'finisher' : (isSuper ? 'heavy' : 'medium'));
        this.chroma = Math.min(1.8, this.chroma + (isSuper ? 1.2 : 0.8));
        this.zoomKick = Math.min(1.5, this.zoomKick + (isSuper ? 1.2 : 0.75));
        this.flash = Math.max(this.flash, isSuper ? 0.22 : 0.13);
        this.flashColor.set(isSuper ? '#f5d0fe' : '#fffbe6');
        this.rollTrauma = Math.min(1, this.rollTrauma + 0.7);
        this.kickBack = Math.min(1.6, this.kickBack + 1.1);
        const hex = isSuper ? 0xe879f9 : 0xffc14d;
        SparkFX.burst(x, y + 0.6, z, hex, isSuper ? 120 : 80, isSuper ? 30 : 22, { up: 0.7, hot: 4.0 });
        SparkFX.burst(x, y + 0.4, z, 0xfff6d5, 40, 34, { up: 0.15, hot: 5.0 });
        SparkFX.flare(x, y + 1.0, z, isSuper ? 0xf5d0fe : 0xfff1c2, isSuper ? 6.5 : 4, 1.6, isSuper ? 0.13 : 0.08);
        if (b && b.mesh) this._flashBoss(b.mesh, isFinal ? 0.22 : 0.11);
      },

      // Side-swiping a facade: a fan of sparks trailing along the wall + grinding ticks.
      scrape(x, z, tx, tz, normalSpeed) {
        const ts = Math.hypot(tx, tz);
        if (ts < 3) return;
        const now = this.time;
        if (now - (this._scrapeT || 0) < 0.035) return;
        this._scrapeT = now;
        const ux = -tx / ts, uz = -tz / ts;
        SparkFX.burst(x, 0.7 + Math.random() * 0.6, z, 0xffb347, 6 + Math.min(10, ts * 0.25), 6 + ts * 0.35, { up: 0.25, dirX: ux * 1.4, dirZ: uz * 1.4, spread: 0.55, hot: 4.0 });
        this.rollTrauma = Math.min(0.45, this.rollTrauma + 0.06 + Math.min(0.12, normalSpeed * 0.01));
        if (now - (this._scrapeSndT || 0) > 0.085) {
          this._scrapeSndT = now;
          SfxBank.play(SfxBank.pick('metal_med', 3), { gain: Math.min(0.32, 0.1 + ts * 0.006), rate: 1.4 + Math.random() * 0.5, highpass: 900 });
        }
      },

      // What stands beside the road goes by with a rush of air, on its own side: the closer and the faster, the louder.
      _rushBy(dt) {
        const v = Math.abs(app.speed), P = StreetProps;
        this._rushT = Math.max(0, (this._rushT || 0) - dt);
        if (app.paused || v < 24 || this._rushT > 0 || !P.grid.size) return;
        const fx = Math.sin(app.heading), fz = Math.cos(app.heading), kx = Math.floor(app.px / P.CELL), kz = Math.floor(app.pz / P.CELL);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          for (const p of P.grid.get((kx + i) + ',' + (kz + j)) || []) {
            if (p.down || p.kind) continue;   // the tall ones: lamps, poles
            const dx = p.x - app.px, dz = p.z - app.pz, along = dx * fx + dz * fz, side = dx * fz - dz * fx;
            if (along > 0 || along < -v * dt * 1.5 || Math.abs(side) > 9) continue;
            this._rushT = 0.09;
            SoundStudio.playRushBy(Math.min(1, (v - 18) / 34) * (1 - Math.abs(side) / 13), -Math.sign(side));
            return;
          }
        }
      },

      // Exhaust sparks/embers while boosting; called every driving frame.
      _emitBoostTrail(dt) {
        if (typeof app === 'undefined' || app.mode !== 'driving') return;
        const sup = app.superDashTimer > 0 || app.hyperWarpTimer > 0;
        if (!(app.boostTimer > 0 || sup)) return;
        this._trailAcc = (this._trailAcc || 0) + dt * (sup ? 70 : 38);
        const n = Math.floor(this._trailAcc);
        if (n <= 0) return;
        this._trailAcc -= n;
        const bx = app.px - Math.sin(app.heading) * 2.1, bz = app.pz - Math.cos(app.heading) * 2.1;
        SparkFX.burst(bx, (app.py || 0) + 0.55, bz, sup ? 0xe879f9 : 0x38bdf8, n, 7, { up: 0.15, dirX: -Math.sin(app.heading) * 1.6, dirZ: -Math.cos(app.heading) * 1.6, spread: 0.45, hot: sup ? 4.5 : 3.4 });
      },

      hurt(amount) {
        this.feedback((amount || 0.5) >= 1 ? 'heavy' : 'medium');
        this.damage = Math.min(1.2, this.damage + 0.26 + (amount || 0.5) * 0.14);
        this.chroma = Math.min(1.6, this.chroma + 0.7);
        this.rollTrauma = Math.min(1, this.rollTrauma + 0.55);
        this.desat = Math.max(this.desat, 0.45);
      },

      boostStart(isSuper) {
        this.zoomKick = Math.min(1.6, this.zoomKick + (isSuper ? 1.3 : 0.7));
        this.chroma = Math.min(1.4, this.chroma + (isSuper ? 0.9 : 0.4));
        if (isSuper) { this.flash = Math.max(this.flash, 0.18); this.flashColor.set('#e9d5ff'); }
        this.vibrate(isSuper ? [0, 40, 25, 40, 25, 60] : 30);
      },

      pickup(x, y, z, hex) {
        SparkFX.burst(x, y + 0.8, z, hex || 0x7dd3fc, 26, 9, { up: 1.2, hot: 3.0 });
        SparkFX.flare(x, y + 1.0, z, hex || 0xbae6fd, 6, 3, 0.14);
        this.vibrate(18);
      },

      _flashBoss(root, dur) {
        if (!this.bossFlashMats || this.bossFlashRoot !== root) {
          this.bossFlashRoot = root;
          this.bossFlashMats = [];
          const seen = new Set();
          root.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((mt) => {
              if (!mt || seen.has(mt) || !mt.emissive) return;
              seen.add(mt);
              this.bossFlashMats.push({ m: mt, e: mt.emissive.clone(), ei: mt.emissiveIntensity });
            });
          });
        }
        this.bossFlashT = Math.max(this.bossFlashT, dur);
        this.bossFlashDur = dur;
      },

      _updateBossFlash(dt) {
        if (!this.bossFlashMats) return;
        if (this.bossFlashT > 0) {
          this.bossFlashT = Math.max(0, this.bossFlashT - dt);
          const k = this.bossFlashT / (this.bossFlashDur || 0.1);
          this.bossFlashMats.forEach((r) => {
            // a glint, not a white-out: the dent and the pieces have to be seen
            r.m.emissive.setRGB(r.e.r + (1 - r.e.r) * k * 0.42, r.e.g + (1 - r.e.g) * k * 0.4, r.e.b + (1 - r.e.b) * k * 0.34);
            r.m.emissiveIntensity = r.ei + k * 0.5;
          });
          if (this.bossFlashT === 0) this.bossFlashMats.forEach((r) => { r.m.emissive.copy(r.e); r.m.emissiveIntensity = r.ei; });
        }
      },

      resetForStage() {
        this.chroma = this.flash = this.damage = this.zoomKick = this.rollTrauma = this.kickBack = this.desat = 0;
        if (this.bossFlashMats) this.bossFlashMats.forEach((r) => { r.m.emissive.copy(r.e); r.m.emissiveIntensity = r.ei; });
        this.bossFlashMats = null; this.bossFlashRoot = null; this.bossFlashT = 0;
        SparkFX.clear();
      },

      // Called every frame before rendering. Adds rotational shake + recoil on top of
      // the existing positional trauma shake, then decays all pulses.
      update(rawDt, mode) {
        const dt = Math.min(0.05, rawDt);
        this.time += dt;
        this._updateBossFlash(dt);
        this._emitBoostTrail(dt);
        const driving = (mode === 'driving');
        // Speed feel: radial blur ramps in near top speed and during boosts.
        let targetBlur = 0;
        if (driving && typeof app !== 'undefined') {
          const mt = MOUNTS[app.mountId];
          const sn = mt ? Math.abs(app.speed) * 3.6 / mt.maxKmh : 0;
          // Keep the edges readable while dodging: strong tunnel blur only when invincible.
          targetBlur = Math.min(0.24, Math.max(0, (sn - 0.62) * 0.7));
          if (app.boostTimer > 0) targetBlur = Math.max(targetBlur, 0.38);
          this._rushBy(dt);
          if (app.superDashTimer > 0 || app.hyperWarpTimer > 0) targetBlur = Math.max(targetBlur, 0.85);
          // Low-health heartbeat edge pulse
          if (app.hearts > 0 && app.hearts <= 1.0) {
            this.lowHpPhase += dt * 7.2;
            const beat = Math.pow(Math.max(0, Math.sin(this.lowHpPhase)), 6) + 0.6 * Math.pow(Math.max(0, Math.sin(this.lowHpPhase - 0.7)), 8);
            this.damage = Math.max(this.damage, 0.16 + beat * 0.28);
          }
        } else if (mode === 'diving') {
          targetBlur = 0.9;
        }
        this.speedBlur += (targetBlur - this.speedBlur) * followK(6, dt);
        const wantLetterbox = (mode === 'bossIntro') ? 1 : 0;
        this.letterbox += (wantLetterbox - this.letterbox) * followK(5, dt);
        const slowMo = (typeof app !== 'undefined') && (app.reflexSlowTimer > 0) && mode === 'driving';
        this.desat += ((slowMo ? 0.28 : 0) - this.desat) * Math.min(1, dt * (slowMo ? 8 : 3));

        this.rollTrauma = Math.max(0, this.rollTrauma - dt * 2.2);
        this.kickBack *= Math.exp(-dt * 11);
        this.zoomKick *= Math.exp(-dt * 7.5);
        this.chroma *= Math.exp(-dt * 5.5);
        this.flash *= Math.exp(-dt * 13);
        this.damage *= Math.exp(-dt * 2.6);
      },

      // Transient camera offsets for this frame only (caller restores the camera after render).
      applyCamera(cam, mode) {
        if (!cam || !(mode === 'driving' || mode === 'finalTakedownCam')) return false;
        const tr = this.rollTrauma * this.rollTrauma;
        const t = this.time;
        const n1 = Math.sin(t * 37.1) * 0.6 + Math.sin(t * 61.7 + 1.3) * 0.4;
        const n2 = Math.sin(t * 43.3 + 2.1) * 0.6 + Math.sin(t * 71.9) * 0.4;
        const n3 = Math.sin(t * 29.7 + 4.2) * 0.7 + Math.sin(t * 53.1 + 0.4) * 0.3;
        const cs = Comfort.shake();
        if (tr > 0.0005) {
          cam.rotateZ(n1 * tr * 0.055 * cs);
          cam.rotateX(n2 * tr * 0.022 * cs);
          cam.rotateY(n3 * tr * 0.018 * cs);
        }
        if (this.kickBack > 0.001) cam.translateZ(this.kickBack * 0.38 * cs);
        const tk = (typeof TensionFX !== 'undefined') ? TensionFX.fovKick - TensionFX.hunt * 4.5 : 0;   // closing in on the monster opens the view: everything rushes by
        if (this.zoomKick > 0.001 || Math.abs(tk) > 0.01) {
          cam.fov = Math.max(30, cam.fov - (this.zoomKick * 3.2 + tk) * cs);
          cam.updateProjectionMatrix();
        }
        return true;
      },

      writeUniforms(u, dt) {
        u.uTime.value = this.time;
        u.uChroma.value = 0.12 + this.chroma + this.speedBlur * 0.35;
        u.uZoomBlur.value = Math.min(1.2, this.speedBlur + this.zoomKick * 0.45);
        u.uFlash.value = this.flash * Comfort.flash();
        u.uFlashColor.value.copy(this.flashColor);
        u.uDamage.value = this.damage;
        u.uLetterbox.value = this.letterbox;
        u.uDesat.value = this.desat;
        // Base vignette is re-set every frame; TensionFX adds on top of it (it used to pile up
        // frame after frame and black out everything but the centre).
        u.uVignette.value = 0.26;
        const tier = RenderFX.tier;
        u.uGrain.value = tier === 'low' ? 0 : 0.016;
        if (tier === 'low') { u.uZoomBlur.value = 0; u.uChroma.value *= 0.5; }
        if (typeof TensionFX !== 'undefined') TensionFX.writeUniforms(u);
      }
    };
