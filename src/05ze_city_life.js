    // =====================================================================================
    // CITY LIFE: what moves over and round a city besides its traffic.
    //   LifeSound : the calls and engines of all this, synthesized once into the sample bank
    //   CityLife  : birds, helicopters, balloons, a blimp, a jet team, kites, gliders, sky lanterns,
    //               dolphins and whales, each city with its own cast; and two things to play with:
    //               a flock resting on the road ahead that you burst through for gauge, and a helicopter
    //               that drops a supply crate once a chase.
    // Everything is instanced or one merged mesh with vertex colours, so a full cast costs about a dozen
    // draw calls. Where a thing is comes from the time and a fixed path, never from the race; only the
    // flock on the road and the crate give anything, and both live in one object per run (`play`).
    // =====================================================================================
    const LifeSound = {
      done: false, _i: 0,
      // name: [seconds, sample(t, noise)]; a *_loop is padded and its body repeats exactly.
      DEFS: (() => {
        const T = Math.PI * 2, env = (t, a, d) => (t < 0 ? 0 : Math.min(1, t / a) * Math.exp(-Math.max(0, t - a) / d));
        // a cry: several harmonics on one gliding pitch
        const cry = (f, harm) => { let ph = 0; return (t, dt, hz, amp) => { ph += hz * dt * T; let s = 0; for (let h = 1; h <= harm.length; h++) s += Math.sin(ph * h) * harm[h - 1]; return s * amp * f; }; };
        const calls = (list, harm) => {   // list of [start, length, hz0, hzPeak, hz1]
          const v = cry(0.4, harm);
          return (t, n, dt) => { for (const [s, l, a, b, c] of list) if (t >= s && t < s + l) { const u = (t - s) / l, hz = u < 0.35 ? a + (b - a) * Math.sin(u / 0.35 * T / 4) : b + (c - b) * (u - 0.35) / 0.65; return v(t, dt, hz * (1 + 0.012 * Math.sin(t * 190)), Math.pow(Math.sin(Math.PI * u), 0.6)); } return 0; };
        };
        // Impact sounds (SoundStudio.playPanelCrush). ring: a struck steel panel, its plate modes [ratio, level, decay];
        // fold: sheet metal buckling, a dense crackle that thins out over a low groan; rain: scrap landing.
        const ring = (f, modes) => () => (t, n) => (modes.reduce((s, [r, a, d]) => s + Math.sin(T * f * r * t * (1 - 0.02 * Math.min(1, t * 6))) * a * Math.exp(-t / d), 0) * 0.27 + n * 0.5 * Math.exp(-t * 260)) * Math.min(1, t * 900);
        const crackle = (rate, len, tone, seed) => () => { let e = 0, bp = 0, lp = 0, r = seed, ph = 0; return (t, n, dt) => {
          r = (r * 16807) % 2147483647; const u = t / len;
          if (u < 1 && r / 2147483647 < rate * Math.pow(1 - u, 1.6) * dt) e = 0.45 + 0.55 * ((r >> 8) % 97) / 97;
          e *= Math.exp(-dt * 210); lp += (n * e - lp) * 0.42; bp += (lp - bp) * 0.045; ph += (tone * (1 - 0.45 * u) + 14 * Math.sin(t * 47)) * dt * T;
          return ((lp - bp) * 2.7 + Math.sin(ph + 1.4 * Math.sin(ph * 0.5)) * 0.2 * env(t, 0.02, len * 0.3)) * Math.min(1, (len * 1.25 - t) * 20); }; };
        return {
          hit_thud: [0.55, () => { let p = 0, lp = 0; return (t, n, dt) => { p += (38 + 92 * Math.exp(-t * 34)) * dt * T; lp += (n - lp) * 0.09; return Math.tanh(Math.sin(p) * 1.7) * 0.82 * env(t, 0.002, 0.11) + lp * 1.5 * Math.exp(-t * 42); }; }],
          hit_ring_0: [0.9, ring(196, [[1, 0.9, 0.2], [1.58, 0.8, 0.16], [2.24, 0.62, 0.2], [2.92, 0.5, 0.11], [4.16, 0.36, 0.08], [6.7, 0.2, 0.05]])],
          hit_ring_1: [0.9, ring(233, [[1, 0.7, 0.15], [1.41, 0.9, 0.2], [2.61, 0.6, 0.14], [3.37, 0.45, 0.12], [5.23, 0.32, 0.07], [7.9, 0.16, 0.04]])],
          hit_fold_0: [0.6, crackle(260, 0.5, 118, 7717)],
          hit_fold_1: [0.72, crackle(200, 0.6, 96, 40127)],
          hit_rain: [1.3, () => { const hits = [0.02, 0.09, 0.15, 0.24, 0.31, 0.43, 0.5, 0.66, 0.84, 1.02].map((s, i) => [s, 1900 + ((i * 1357) % 2900), 0.5 * Math.pow(0.86, i)]);
            return (t, n) => hits.reduce((s, [a, f, g]) => { const d = t - a; return d < 0 || d > 0.2 ? s : s + (Math.sin(T * f * d) * 0.6 + Math.sin(T * f * 1.52 * d) * 0.4 + n * Math.exp(-d * 500)) * g * Math.exp(-d * 34); }, 0) * Math.min(1, (1.3 - t) * 8); }],
          life_gull_0: [1.5, () => calls([[0, 0.34, 900, 1720, 1180], [0.42, 0.24, 1100, 1640, 1200], [0.72, 0.2, 1100, 1560, 1150], [0.98, 0.18, 1080, 1480, 1100], [1.22, 0.16, 1000, 1380, 1050]], [0.5, 1, 0.7, 0.42, 0.2])],
          life_gull_1: [0.9, () => calls([[0, 0.55, 780, 1380, 900], [0.62, 0.22, 900, 1250, 940]], [0.6, 1, 0.55, 0.36, 0.16])],
          life_crow_0: [1.1, () => { const c = calls([[0, 0.28, 520, 640, 480], [0.4, 0.28, 520, 630, 470], [0.78, 0.26, 500, 600, 450]], [0.8, 1, 0.9, 0.7, 0.6, 0.4]); return (t, n, dt) => c(t, n, dt) * (0.55 + 0.45 * Math.sign(Math.sin(t * T * 92))) + 0; }],
          life_chirp_0: [0.9, () => calls([[0, 0.09, 2600, 3900, 3000], [0.14, 0.08, 2800, 4200, 3200], [0.28, 0.13, 3300, 4000, 2500], [0.55, 0.08, 2700, 4100, 3100], [0.68, 0.12, 3200, 3900, 2600]], [1, 0.25, 0.1])],
          life_parrot_0: [0.9, () => { const c = calls([[0, 0.3, 1100, 1900, 1300], [0.38, 0.34, 1200, 2050, 1150]], [0.7, 1, 0.8, 0.6, 0.4]); return (t, n, dt) => c(t, n, dt) * (0.6 + 0.4 * Math.sin(t * T * 74)); }],
          life_falcon_0: [1.3, () => calls([[0, 1.1, 2100, 2900, 1700]], [0.8, 0.6, 0.3])],
          life_flutter: [0.9, () => { let lp = 0; return (t, n) => { lp += (n - lp) * 0.34; const f = 15 - t * 5; return lp * 1.7 * Math.pow(Math.max(0, Math.sin(t * T * f)), 2) * Math.exp(-t * 3.2) * Math.min(1, t * 60); }; }],
          life_whale: [3.4, () => { let p = 0; return (t, n, dt) => { const hz = 96 + 62 * Math.sin(t * 1.7) * Math.sin(t * 0.8) + 34 * t; p += hz * dt * T; return (Math.sin(p) + 0.42 * Math.sin(p * 2.01) + 0.2 * Math.sin(p * 3.02)) * 0.34 * Math.sin(Math.PI * t / 3.4); }; }],
          life_horn: [2.6, () => (t) => [87.3, 110, 130.8].reduce((s, f) => s + Math.sin(T * f * t) + 0.55 * Math.sin(T * f * 2 * t) + 0.32 * Math.sin(T * f * 3 * t), 0) * 0.12 * Math.min(1, t * 9) * Math.min(1, (2.6 - t) * 2.4)],
          life_jet: [3.2, () => { let a = 0, b = 0; return (t, n) => { const u = t / 3.2, k = 0.05 + 0.5 * Math.exp(-Math.pow((u - 0.42) * 5, 2)); a += (n - a) * k; b += (a - b) * 0.5; return b * 1.9 * Math.exp(-Math.pow((u - 0.45) * 3.1, 2)); }; }],
          life_boom: [1.9, () => { let lp = 0; return (t, n) => { lp += (n - lp) * (0.02 + 0.16 * Math.exp(-t * 9)); const crackle = t > 0.28 && Math.abs(n) > 0.986 ? n * 0.6 * Math.exp(-(t - 0.28) * 2.2) : 0; return lp * 3.1 * env(t, 0.004, 0.3) + Math.sin(T * (62 - 14 * t) * t) * 0.6 * env(t, 0.003, 0.2) + crackle; }; }],
          life_burner: [1.7, () => { let lp = 0; return (t, n) => { lp += (n - lp) * 0.16; return lp * 1.3 * Math.min(1, t * 7) * Math.min(1, (1.7 - t) * 3) * (0.86 + 0.14 * Math.sin(t * 61)); }; }],
          life_bell: [4.2, () => (t) => [[0.5, 0.5, 2.6], [1, 1, 1.9], [1.19, 0.7, 1.5], [1.5, 0.4, 1.1], [2, 0.55, 0.9], [2.67, 0.26, 0.5], [3.01, 0.2, 0.3]].reduce((s, [r, a, d]) => s + Math.sin(T * 311 * r * t) * a * Math.exp(-t / d), 0) * 0.2 * Math.min(1, t * 300)],
          life_drop: [1.1, () => (t) => [523.3, 659.3, 784, 1046.5].reduce((s, f, i) => s + (t > i * 0.09 ? Math.sin(T * f * (t - i * 0.09)) * Math.exp(-(t - i * 0.09) * 5.5) : 0), 0) * 0.3],
          life_riser: [2.6, () => { let lp = 0, p = 0; return (t, n, dt) => { const u = t / 2.6; lp += (n - lp) * (0.03 + 0.5 * u * u); p += (110 * Math.pow(2, u * 2)) * dt * T; return (lp * 0.9 + 0.22 * Math.sin(p) + 0.12 * Math.sin(p * 1.5)) * u * u * Math.min(1, (2.6 - t) * 22); }; }],
          // rotor: 13 blade slaps a second over a turbine; two seconds that repeat exactly
          life_heli_loop: [2, () => { let lp = 0; return (t, n) => { lp += (n - lp) * 0.13; const b = (t * 13) % 1, slap = Math.exp(-b * 7) * (1 - Math.exp(-b * 90)); return lp * 1.5 * slap + Math.sin(T * 39 * t) * 0.4 * slap + Math.sin(T * 412 * t) * 0.018 + Math.sin(T * 52 * t) * 0.05; }; }]
        };
      })(),
      // One sound a frame, once the audio is unlocked: all of them together would drop a frame.
      ensure() {
        if (this.done || typeof SfxBank === 'undefined' || !SfxBank.ctx) return;
        const names = Object.keys(this.DEFS), name = names[this._i++];
        if (!name) { this.done = true; return; }
        try { SfxBank.buffers[name] = this._render(SfxBank.ctx, name); } catch (e) { console.warn('[LifeSound]', name, e); }
      },
      _render(ctx, name) {
        const [sec, make] = this.DEFS[name], sr = ctx.sampleRate, dt = 1 / sr, loop = /_loop$/.test(name), pad = loop ? Math.round(SFX_LOOP_PAD_SEC * sr) : 0;
        const n = Math.round(sec * sr), body = new Float32Array(n), f = make();
        let s = 22222;
        const noise = new Float32Array(n);
        for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; noise[i] = s / 1073741823.5 - 1; }
        if (loop) for (let i = 0; i < n; i++) f(i * dt, noise[i], dt);   // one lap first, so the filters start where they end
        for (let i = 0; i < n; i++) body[i] = Math.max(-1, Math.min(1, f(i * dt, noise[i], dt)));
        const buf = ctx.createBuffer(1, n + pad * 2, sr), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = body[(((i - pad) % n) + n) % n];
        return buf;
      }
    };

    // Small shapes merged into one mesh with a colour per vertex. `flap` marks how far out on a wing a
    // vertex is, for the birds' wing beat.
    class LifeShape {
      constructor() { this.p = []; this.n = []; this.c = []; this.f = []; }
      add(geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
        const g = geo.index ? geo.toNonIndexed() : geo, m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
        g.applyMatrix4(m);
        const c = new THREE.Color(hex), a = g.attributes;
        for (let i = 0; i < a.position.count; i++) {
          this.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); this.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
          this.c.push(c.r, c.g, c.b); this.f.push(0);
        }
        return this;
      }
      tri(a, b, c, hex, flap) {
        const u = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), v = new THREE.Vector3(...c).sub(new THREE.Vector3(...a)), n = u.cross(v).normalize(), k = new THREE.Color(hex);
        [a, b, c].forEach((q, i) => { this.p.push(...q); this.n.push(n.x, n.y, n.z); this.c.push(k.r, k.g, k.b); this.f.push(flap ? flap[i] : 0); });
        return this;
      }
      quad(a, b, c, d, hex, flap) { this.tri(a, b, c, hex, flap && [flap[0], flap[1], flap[2]]); return this.tri(a, c, d, hex, flap && [flap[0], flap[2], flap[3]]); }
      geometry(uv) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.p.length / 3 * 2), 2));
        else g.setAttribute('aFlap', new THREE.Float32BufferAttribute(this.f, 1));
        return g;
      }
    }

    const CityLife = {
      BIRDS: {
        gull: { body: 0xffffff, wing: 0xcfd8e3, tip: 0x1f2937, beak: 0xfbbf24, size: 1.5, beat: 5.2, glide: 0.72, call: ['life_gull_0', 'life_gull_1'] },
        pigeon: { body: 0x8a97a8, wing: 0xaab6c5, tip: 0x4b5563, beak: 0x374151, size: 0.72, beat: 12, glide: 0.1, call: ['life_flutter'] },
        dove: { body: 0xffffff, wing: 0xf4f7fb, tip: 0xdfe7f0, beak: 0xf0abab, size: 0.75, beat: 11, glide: 0.15, call: ['life_flutter'] },
        magpie: { body: 0x18202e, wing: 0xf8fafc, tip: 0x1e3a5f, beak: 0x111827, size: 0.85, beat: 9, glide: 0.25, call: ['life_chirp_0'] },
        crow: { body: 0x1b2130, wing: 0x232b3d, tip: 0x0f1420, beak: 0x0b0f19, size: 1.0, beat: 6, glide: 0.35, call: ['life_crow_0'] },
        starling: { body: 0x2b2f45, wing: 0x3b4260, tip: 0x1b1f30, beak: 0xd9a441, size: 0.55, beat: 14, glide: 0.1, call: ['life_chirp_0'] },
        falcon: { body: 0x8b5e34, wing: 0xa9743f, tip: 0x3b2412, beak: 0xfbbf24, size: 1.55, beat: 3.6, glide: 0.86, call: ['life_falcon_0'] },
        macaw: { body: 0xe11d48, wing: 0xfacc15, tip: 0x2563eb, beak: 0xf8fafc, size: 1.05, beat: 7, glide: 0.2, call: ['life_parrot_0'] },
        cockatoo: { body: 0xffffff, wing: 0xfffbe6, tip: 0xfde68a, beak: 0x374151, size: 1.0, beat: 7, glide: 0.25, call: ['life_parrot_0'] }
      },
      // The cast. sky: birds soaring round; pass: birds crossing in formation; road: the flock on the road.
      CITIES: {
        'seoul-gwanghwamun': { sky: ['magpie', 14], pass: ['dove', 9], road: 'magpie', kites: 9, lanterns: 26, heli: [0x1d4ed8, 0xffffff] },
        'busan-haeundae': { sky: ['gull', 46], pass: ['gull', 13], road: 'gull', glider: [4, 0xf97316], sea: 'dolphin', heli: [0xdc2626, 0xffffff], horn: true },
        'tokyo-minato': { sky: ['crow', 14], pass: ['dove', 9], road: 'pigeon', blimp: [0xf472b6, 0xffffff], petals: true, heli: [0xffffff, 0xdb2777] },
        'shanghai-bund': { sky: ['dove', 18], pass: ['dove', 11], road: 'dove', dragon: true, lanterns: 34, horn: true, heli: [0xdc2626, 0xfacc15] },
        'paris-eiffel': { sky: ['dove', 16], pass: ['dove', 9], road: 'pigeon', balloons: 6, jets: [0x2563eb, 0xffffff, 0xef4444], bell: true, heli: [0x1e3a8a, 0xffffff] },
        'london-westminster': { sky: ['crow', 16], pass: ['pigeon', 11], road: 'pigeon', jets: [0xef4444, 0xffffff, 0x2563eb], blimp: [0xdc2626, 0xffffff], bell: true, heli: [0xfacc15, 0x1e293b] },
        'nyc-manhattan': { sky: ['pigeon', 20], pass: ['pigeon', 13], road: 'pigeon', patrol: 2, blimp: [0x2563eb, 0xfacc15], heli: [0x1e293b, 0xfacc15] },
        'rome-colosseum': { sky: ['starling', 130, 'swarm'], pass: ['dove', 9], road: 'dove', balloons: 4, bell: true, heli: [0x15803d, 0xffffff] },
        'san-francisco-gg': { sky: ['gull', 40], pass: ['gull', 11], road: 'gull', patrol: 2, sea: 'whale', glider: [2, 0xfacc15], horn: true, heli: [0xea580c, 0xffffff] },
        'singapore-marina': { sky: ['macaw', 12], pass: ['dove', 9], road: 'dove', jets: [0xef4444, 0xffffff, 0xef4444], lanterns: 16, horn: true, heli: [0x0e7490, 0xffffff] },
        'dubai-downtown': { sky: ['falcon', 9], pass: ['dove', 9], road: 'dove', glider: [5, 0xf43f5e], patrol: 1, balloons: 3, heli: [0xfbbf24, 0x1e293b] },
        'cairo-giza': { sky: ['falcon', 10], pass: ['dove', 11], road: 'dove', balloons: 9, heli: [0xd97706, 0xffffff] },
        'cape-town': { sky: ['gull', 34], pass: ['gull', 11], road: 'gull', glider: [5, 0x22c55e], sea: 'whale', horn: true, heli: [0x16a34a, 0xfacc15] },
        'rio-copacabana': { sky: ['macaw', 22], pass: ['macaw', 9], road: 'macaw', glider: [5, 0xfacc15], patrol: 1, sea: 'dolphin', heli: [0x16a34a, 0xfde047] },
        'sydney-harbour': { sky: ['cockatoo', 26], pass: ['gull', 11], road: 'cockatoo', patrol: 1, sea: 'dolphin', horn: true, heli: [0x0284c7, 0xffffff] },
        'bonus-rings': { sky: ['macaw', 16], pass: ['gull', 11], balloons: 7, sea: 'dolphin' },
        'bonus-grandprix': { sky: ['dove', 12], pass: ['dove', 11], balloons: 7, blimp: [0xef4444, 0xffffff], jets: [0xef4444, 0xfacc15, 0x22c55e], patrol: 1, heli: [0xffffff, 0xef4444] },
        'training-ground': { sky: ['dove', 14], pass: ['dove', 9], balloons: 6 }
      },
      cast: null, city: null, root: null, parts: [], t: 0, glow: { value: 0 }, time: { value: 0 }, play: null, callIn: 4,

      _some(n) { return RenderFX.tier === 'high' ? n : Math.max(1, Math.round(n * (RenderFX.tier === 'medium' ? 0.65 : 0.35))); },

      // Lit like everything else, with a little light of its own: seen from below by day it would take the
      // green of the ground, and after dark it would be lost in the sky.
      _mat(opts = {}) {
        const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), glow = this.glow, time = this.time, lamp = (opts.lamp === undefined ? 0.24 : opts.lamp).toFixed(2);
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uGlow = glow; sh.uniforms.uTime = time;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (opts.flap ? 'attribute float aFlap; attribute vec3 aBeat; uniform float uTime;' : ''));
          // aBeat: phase, beats a second, and how much the bird glides (its wings held still between beats);
          // a glide below zero is a bird on the ground, its wings folded along its back.
          if (opts.flap) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            float cyc = sin(uTime * aBeat.y + aBeat.x), rest = smoothstep(aBeat.z * 2.0 - 1.0, aBeat.z * 2.0 - 0.6, sin(uTime * 0.7 + aBeat.x * 1.9));
            float lift = mix(0.16, cyc * 0.95, rest) - 0.35 * max(0.0, aFlap - 0.5) * cos(uTime * aBeat.y + aBeat.x) * rest;
            if (aBeat.z < 0.0) { if (aFlap > 0.0) { transformed.x *= 0.24; transformed.z -= aFlap * 0.34; transformed.y -= aFlap * 0.06; } }
            else { transformed.y += abs(aFlap) * lift; transformed.x *= 1.0 - 0.18 * abs(lift) * step(0.01, aFlap); }`);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;')
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (uGlow * ${(opts.night || 0.32).toFixed(2)} + ${lamp});`);
        };
        mat.customProgramCacheKey = () => 'cityLife' + (opts.flap ? 'F' : '') + lamp + (opts.night || 0.32);
        return mat;
      },
      _inst(geo, mat, n, name) {
        const im = new THREE.InstancedMesh(geo, mat, n);
        im.frustumCulled = false; im.name = name; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.root.add(im);
        return im;
      },
      _mesh(geo, mat, name) { const m = new THREE.Mesh(geo, mat); m.name = name; m.frustumCulled = false; this.root.add(m); return m; },
      _put(im, i, x, y, z, yaw, pitch, roll, s) {
        const d = this._d || (this._d = new THREE.Object3D());
        d.position.set(x, y, z); d.rotation.set(pitch || 0, yaw || 0, roll || 0, 'YXZ'); d.scale.setScalar(s === undefined ? 1 : s); d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      },

      _birdGeo(b) {
        const s = new LifeShape(), W = 1.05;
        s.add(new THREE.SphereGeometry(0.2, 7, 5), b.body, 0, 0, 0, 0, 0, 0, 0.9, 0.85, 2.3);
        s.add(new THREE.SphereGeometry(0.15, 6, 5), b.body, 0, 0.07, 0.5);
        s.add(new THREE.ConeGeometry(0.055, 0.2, 4), b.beak, 0, 0.05, 0.7, Math.PI / 2);
        s.quad([-0.07, 0.02, -0.38], [0.07, 0.02, -0.38], [0.17, 0.03, -0.82], [-0.17, 0.03, -0.82], b.tip === 0x1f2937 ? b.body : b.tip);
        [1, -1].forEach((d) => {
          s.quad([d * 0.1, 0.06, 0.26], [d * W * 0.55, 0.06, 0.33], [d * W * 0.55, 0.06, -0.13], [d * 0.1, 0.06, -0.24], b.wing, [0, 0.5, 0.5, 0]);
          s.quad([d * W * 0.55, 0.06, 0.33], [d * W * 0.92, 0.06, 0.16], [d * W * 0.9, 0.06, -0.12], [d * W * 0.55, 0.06, -0.13], b.wing, [0.5, 0.86, 0.86, 0.5]);
          s.tri([d * W * 0.92, 0.06, 0.16], [d * W * 1.24, 0.06, -0.14], [d * W * 0.9, 0.06, -0.12], b.tip, [0.86, 1.2, 0.86]);
        });
        const g = s.geometry();
        g.scale(b.size, b.size, b.size);
        return g;
      },
      _flock(kind, n, name) {
        const b = this.BIRDS[kind], g = this._birdGeo(b), beat = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) beat.set([i * 2.4, b.beat * (0.9 + (i * 7 % 5) * 0.05) * 1.9, b.glide], i * 3);
        g.setAttribute('aBeat', new THREE.InstancedBufferAttribute(beat, 3));
        const im = this._inst(g, this._mat({ flap: true, night: 0.3, lamp: 0.46 }), n, name);
        im.userData.bird = kind;
        return im;
      },

      build(city, parent) {
        this.cast = null; this.root = null; this.parts = []; this.city = city; this.play = null; this.flockMesh = this.crate = this.helis = null; this.t = 0; this.callIn = 3;
        const C = this.CITIES[city.id];
        if (!C) return;
        this.cast = C;
        const root = this.root = new THREE.Group(); root.name = 'cityLife';
        parent.add(root);
        const water = city.waterSide === 'south' ? 1 : -1, low = RenderFX.tier === 'low';
        if (C.sky) this.parts.push(C.sky[2] === 'swarm' ? this._swarm(C.sky[0], this._some(C.sky[1])) : this._soar(C.sky[0], this._some(C.sky[1])));
        if (C.pass) this.parts.push(this._pass(C.pass[0], C.pass[1]));
        if (C.balloons) this.parts.push(this._balloons(C.balloons));
        if (C.blimp) this.parts.push(this._blimp(C.blimp));
        if (C.kites) this.parts.push(this._kites(C.kites));
        if (C.glider) this.parts.push(this._gliders(...C.glider));
        if (C.dragon) this.parts.push(this._dragon());
        if (C.lanterns && !low) this.parts.push(this._lanterns(C.lanterns));
        if (C.jets && !low) this.parts.push(this._jets(C.jets));
        if (C.petals && !low) this.parts.push(this._petals());
        if (C.sea && !city.noWater) this.parts.push(this._sea(C.sea, water));
        if (C.heli) this.parts.push(this._helis(C.heli, C.patrol || 0));
        if (C.road) this._roadFlock(C.road);
        this.parts.forEach((p) => p(0, 0));
      },

      // ---- the sky's cast: each returns its own update(t, dt) ----

      // Birds that ride the air round fixed places. Their places repeat every 2R metres, so there are
      // always some near the ride, and one that would jump from side to side is too small to see there.
      _soar(kind, n) {
        const im = this._flock(kind, n, 'birds'), R = 130, big = this.BIRDS[kind].glide > 0.5;
        const B = Array.from({ length: n }, (_, i) => ({ x: (i * 97.3) % (2 * R), z: (i * 61.7) % (2 * R), r: 9 + (i * 5 % 7) * 3.1, y: (big ? 11 : 13) + (i * 11 % 9) * 3.1, w: (i % 2 ? 1 : -1) * (0.3 + (i * 3 % 5) * 0.055), p: i * 1.7 }));
        const wrap = (v, c) => c + ((((v - c + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
        return (t) => {
          const cx = camera.position.x, cz = camera.position.z;
          B.forEach((b, i) => {
            const X = wrap(b.x + t * 2.2, cx), Z = wrap(b.z + t * 1.1, cz), a = b.p + t * b.w, edge = Math.min(1, (R - Math.max(Math.abs(X - cx), Math.abs(Z - cz))) / 22);
            this._put(im, i, X + Math.cos(a) * b.r, b.y + Math.sin(t * 0.6 + b.p) * 2.4, Z + Math.sin(a) * b.r, -a + (b.w > 0 ? 0 : Math.PI), 0, b.w > 0 ? -0.38 : 0.38, Math.max(0, edge));
          });
          im.instanceMatrix.needsUpdate = true;
        };
      },
      // A murmuration: one cloud of birds that stretches and folds as it turns.
      _swarm(kind, n) {
        const im = this._flock(kind, n, 'birds'), P = Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963, k = 0.55 + 0.45 * ((i * 0.618) % 1); return [Math.cos(a) * r * k, y * k, Math.sin(a) * r * k]; });
        const o = { x: camera.position.x + 60, z: camera.position.z + 60 };
        return (t, dt) => {
          const a = t * 0.13, tx = camera.position.x + Math.sin(a) * 95, tz = camera.position.z + Math.cos(a) * 95;
          o.x += (tx - o.x) * followK(0.5, dt); o.z += (tz - o.z) * followK(0.5, dt);
          const at = (p, tt) => { const f = 1 + 0.55 * Math.sin(tt * 0.9 + p[0] * 2.2), g = 1 + 0.5 * Math.sin(tt * 0.7 + p[2] * 2.6 + 1), c = Math.cos(tt * 0.5), s = Math.sin(tt * 0.5); const x = p[0] * 27 * f, z = p[2] * 15 * g; return [x * c - z * s, 40 + p[1] * 11 * (2.1 - f) + 6 * Math.sin(tt * 0.6 + p[0] * 3), x * s + z * c]; };
          P.forEach((p, i) => { const q = at(p, t), w = at(p, t + 0.12); this._put(im, i, o.x + q[0], q[1], o.z + q[2], Math.atan2(w[0] - q[0], w[2] - q[2]), 0, 0, 1); });
          im.instanceMatrix.needsUpdate = true;
        };
      },
      // A skein in V formation that crosses the road ahead every little while.
      _pass(kind, n) {
        const im = this._flock(kind, n, 'skein'); let s = -1, x = 0, z = 0, a = 0, wait = 3; const v = 15;
        return (t, dt) => {
          if (s < 0) {
            im.visible = false; wait -= dt;
            if (wait > 0) return;
            const f = camera.getWorldDirection(this._v || (this._v = new THREE.Vector3())), h = Math.atan2(f.x, f.z), side = Math.random() < 0.5 ? 1 : -1, d = 55 + Math.random() * 45;
            a = h + side * (Math.PI / 2 + (Math.random() - 0.5) * 0.7); x = camera.position.x + Math.sin(h) * d - Math.sin(a) * 120; z = camera.position.z + Math.cos(h) * d - Math.cos(a) * 120; s = 0;
          }
          s += v * dt; im.visible = true;
          for (let i = 0; i < n; i++) {
            const k = Math.ceil(i / 2), sd = i % 2 ? 1 : -1, back = s - k * 2.7, off = sd * k * 2.1;
            this._put(im, i, x + Math.sin(a) * back + Math.cos(a) * off, 12.5 + Math.sin(t * 1.1 + i * 0.6) * 0.5 + k * 0.12, z + Math.cos(a) * back - Math.sin(a) * off, a, 0, 0, Math.min(1, s / 25, (250 - s) / 25));
          }
          im.instanceMatrix.needsUpdate = true;
          if (s > 250) { s = -1; wait = 7 + Math.random() * 7; }
        };
      },

      _balloons(n) {
        const s = new LifeShape(), gore = new THREE.SphereGeometry(1, 16, 12);
        // sixteen gores, coloured two and two; the bottom drawn in to the mouth
        const p = gore.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = 1 + p.getY(i) * 0.62 * -p.getY(i); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 1.28, p.getZ(i) * k); }
        gore.computeVertexNormals();
        const g = gore.toNonIndexed(); s.add(g, 0xffffff, 0, 0, 0, 0, 0, 0, 9, 9.6, 9);
        for (let i = 0; i < s.p.length / 9; i++) { const j = i * 9, a = Math.atan2(s.p[j + 2] + s.p[j + 5] + s.p[j + 8], s.p[j] + s.p[j + 3] + s.p[j + 6]), k = Math.floor((a / Math.PI + 1) * 8); if (k % 2) for (let q = 0; q < 9; q++) s.c[j + q] = q % 3 === 2 ? 0.45 : 0.62; }
        s.add(new THREE.BoxGeometry(1.9, 1.3, 1.9), 0x7c4a21, 0, -15.4, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => s.add(new THREE.CylinderGeometry(0.05, 0.05, 4.4, 3), 0x3f2a14, x * 1.1, -13, z * 1.1, z * 0.12, 0, -x * 0.12));
        const im = this._inst(s.geometry(), this._mat({ night: 0.75 }), n, 'balloons'), cols = [0xff5d5d, 0xffc93c, 0x4aa8ff, 0x62d26f, 0xc77dff, 0xff9f43, 0x38d9c9], c = new THREE.Color();
        const B = Array.from({ length: n }, (_, i) => { const a = i * 2.399963 + 0.6, r = 150 + (i * 83 % 5) * 62; im.setColorAt(i, c.setHex(cols[i % cols.length])); return { x: Math.sin(a) * r, z: Math.cos(a) * r, y: 52 + (i * 37 % 6) * 13, p: i * 1.3, s: 0.9 + (i % 3) * 0.22 }; });
        const o = { x: app.px || 0, z: app.pz || 0 }, R = 430, wrap = (v, k) => k + ((((v - k + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
        return (t) => {
          B.forEach((b, i) => { const X = wrap(o.x + b.x + t * 1.3, camera.position.x), Z = wrap(o.z + b.z + t * 0.5, camera.position.z); this._put(im, i, X, b.y + Math.sin(t * 0.22 + b.p) * 5, Z, b.p + t * 0.05, 0, Math.sin(t * 0.5 + b.p) * 0.03, b.s * Math.max(0, Math.min(1, (R - Math.max(Math.abs(X - camera.position.x), Math.abs(Z - camera.position.z))) / 40))); });
          im.instanceMatrix.needsUpdate = true;
        };
      },

      _blimp([a, b]) {
        const s = new LifeShape();
        s.add(new THREE.SphereGeometry(1, 20, 14), a, 0, 0, 0, 0, 0, 0, 7, 7, 23);
        s.add(new THREE.CylinderGeometry(7.05, 7.05, 5, 20, 1, true), b, 0, 0, 0, Math.PI / 2);
        [0, 1, 2, 3].forEach((k) => s.add(new THREE.BoxGeometry(0.5, 7, 6.5), b, Math.sin(k * Math.PI / 2) * 5.4, Math.cos(k * Math.PI / 2) * 5.4, -18.5, 0, 0, -k * Math.PI / 2));
        s.add(new THREE.BoxGeometry(2.6, 2.2, 8), 0xf1f5f9, 0, -7.6, 3); s.add(new THREE.BoxGeometry(2.7, 0.8, 7), 0x1e3a5f, 0, -7.3, 3);
        const m = this._mesh(s.geometry(), this._mat({ night: 0.6 }), 'blimp');
        // a lit screen on each side
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
        const x = cv.getContext('2d'); x.fillStyle = '#0b1530'; x.fillRect(0, 0, 512, 128); x.font = '900 82px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe066'; x.fillText('GLOBERUN', 256, 70, 480);
        const map = new THREE.CanvasTexture(cv), mat = new THREE.MeshBasicMaterial({ map, fog: false });
        [1, -1].forEach((d) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 5), mat); p.position.set(d * 7.15, 0.4, 0); p.rotation.y = d * Math.PI / 2; m.add(p); });
        const o = { x: app.px || 0, z: app.pz || 0 };
        return (t, dt) => {
          o.x += (camera.position.x - o.x) * followK(0.06, dt); o.z += (camera.position.z - o.z) * followK(0.06, dt);
          const w = t * 0.045; m.position.set(o.x + Math.sin(w) * 190, 74 + Math.sin(t * 0.3) * 2, o.z + Math.cos(w) * 190); m.rotation.set(0, w + Math.PI / 2, Math.sin(t * 0.4) * 0.03);
        };
      },

      // The shield kite: a paper rectangle with a round hole, bright bands and tails.
      _kites(n) {
        const s = new LifeShape(), W = 1.7, H = 2.2, I = 0.62, N = 16;
        for (let k = 0; k < N; k++) {
          const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, e = (a) => { const c = Math.cos(a), q = Math.sin(a), m = Math.min(W / Math.max(1e-6, Math.abs(c)), H / Math.max(1e-6, Math.abs(q))); return [c * m, q * m, 0]; };
          s.quad([Math.cos(a0) * I, Math.sin(a0) * I, 0], [Math.cos(a1) * I, Math.sin(a1) * I, 0], e(a1), e(a0), k < N / 2 ? 0xffffff : (k % 4 < 2 ? 0xe11d48 : 0x2563eb));
        }
        s.quad([-W, H, 0.01], [W, H, 0.01], [W, H - 0.5, 0.01], [-W, H - 0.5, 0.01], 0x2563eb); s.quad([-W, H - 0.5, 0.012], [W, H - 0.5, 0.012], [W, H - 0.8, 0.012], [-W, H - 0.8, 0.012], 0xe11d48);
        [-1, 0, 1].forEach((d) => { for (let k = 0; k < 6; k++) s.quad([d * 1.2 - 0.12, -H - k, -k * 0.24], [d * 1.2 + 0.12, -H - k, -k * 0.24], [d * 1.2 + 0.1 + 0.12 * Math.sin(k), -H - k - 1, -(k + 1) * 0.24], [d * 1.2 - 0.1 + 0.12 * Math.sin(k), -H - k - 1, -(k + 1) * 0.24], k % 2 ? 0xfacc15 : [0xe11d48, 0x22c55e, 0x2563eb][d + 1]); });
        const im = this._inst(s.geometry(), this._mat({ night: 0.6 }), n, 'kites');
        return this._float(im, n, 115, 19, 4.2, (t, k) => [0.25 * Math.sin(t * 1.7 + k), Math.sin(t * 0.8 + k) * 0.35]);
      },
      // Things that hang in the wind over fixed places near the ride.
      _float(im, n, R, y0, dy, sway, yawOf) {
        const wrap = (v, c) => c + ((((v - c + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
        return (t) => {
          const cx = camera.position.x, cz = camera.position.z;
          for (let i = 0; i < n; i++) {
            const X = wrap(i * 71.3 + 17, cx), Z = wrap(i * 113.9 + 31, cz), [pitch, roll] = sway(t, i * 1.9), e = Math.max(0, Math.min(1, (R - Math.max(Math.abs(X - cx), Math.abs(Z - cz))) / 18));
            this._put(im, i, X + Math.sin(t * 0.5 + i) * 3.5, y0 + (i * 7 % 5) * dy + Math.sin(t * 0.9 + i * 2) * 1.6, Z + Math.cos(t * 0.4 + i) * 2.5, yawOf ? yawOf(t, i) : 0.6 + 0.3 * Math.sin(t * 0.3 + i), pitch, roll, e);
          }
          im.instanceMatrix.needsUpdate = true;
        };
      },

      _gliders(n, hex) {
        const s = new LifeShape(), N = 9;
        for (let k = 0; k < N; k++) { const f = (u) => { const a = (u / N - 0.5) * 2.2; return [Math.sin(a) * 5.2, Math.cos(a) * 3.2 + 1.4]; }, a = f(k), b = f(k + 1); s.quad([a[0], a[1], 1.2], [b[0], b[1], 1.2], [b[0], b[1] - 0.1, -1.1], [a[0], a[1] - 0.1, -1.1], k % 3 === 1 ? 0xffffff : hex); if (k % 2 === 0) s.tri([a[0], a[1], 0.3], [a[0] + 0.07, a[1], 0.3], [0, 0, 0], 0xcbd5e1); }
        s.add(new THREE.SphereGeometry(0.3, 6, 5), 0xf8d2b0, 0, 0.35, 0); s.add(new THREE.CylinderGeometry(0.32, 0.26, 1.2, 6), 0x1e3a8a, 0, -0.45, 0); s.add(new THREE.BoxGeometry(0.5, 0.25, 1.4), 0x334155, 0, -1.05, 0.5);
        const im = this._inst(s.geometry(), this._mat({ night: 0.45 }), n, 'gliders');
        const R = 190, wrap = (v, c) => c + ((((v - c + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
        return (t) => {
          for (let i = 0; i < n; i++) { const a = t * 0.22 * (i % 2 ? 1 : -1) + i * 2, X = wrap(i * 131 + 40, camera.position.x), Z = wrap(i * 87 + 70, camera.position.z), e = Math.max(0, Math.min(1, (R - Math.max(Math.abs(X - camera.position.x), Math.abs(Z - camera.position.z))) / 25)); this._put(im, i, X + Math.cos(a) * 26, 30 + (i % 3) * 9 + Math.sin(t * 0.35 + i) * 5, Z + Math.sin(a) * 26, -a + (i % 2 ? 0 : Math.PI), 0, i % 2 ? -0.22 : 0.22, 1.15 * e); }
          im.instanceMatrix.needsUpdate = true;
        };
      },

      // A dragon kite: a head and a long tail of discs that follow it through the air.
      _dragon() {
        const N = 30, d = new LifeShape(), h = new LifeShape();
        d.add(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 14), 0xffffff, 0, 0, 0, Math.PI / 2); d.add(new THREE.CylinderGeometry(0.85, 0.85, 0.2, 12), 0xffe066, 0, 0, 0, Math.PI / 2);
        [-1, 1].forEach((k) => { d.add(new THREE.CylinderGeometry(0.05, 0.05, 2, 4), 0xffffff, k * 2.2, 0, 0, 0, 0, Math.PI / 2); d.tri([k * 3.1, 0.35, 0], [k * 3.1, -0.35, 0], [k * 4, -0.1, -0.2], 0xffe066); });
        h.add(new THREE.SphereGeometry(1.7, 10, 8), 0xdc2626, 0, 0, 0, 0, 0, 0, 1, 0.9, 1.25); h.add(new THREE.BoxGeometry(1.9, 0.75, 1.9), 0xf59e0b, 0, -0.35, 1.8); h.add(new THREE.BoxGeometry(1.6, 0.2, 1.7), 0x7f1d1d, 0, -0.85, 1.6);
        [-1, 1].forEach((k) => { h.add(new THREE.SphereGeometry(0.45, 8, 6), 0xffffff, k * 0.85, 0.75, 1.2); h.add(new THREE.SphereGeometry(0.22, 6, 5), 0x111827, k * 0.95, 0.8, 1.55); h.add(new THREE.ConeGeometry(0.24, 2, 5), 0xfde047, k * 0.8, 1.9, -0.5, -0.7, 0, -k * 0.25); h.tri([k * 0.9, -0.2, 2.6], [k * 0.9, -0.1, 2.6], [k * 3, 0.7, 0.4], 0xfde047); });
        const im = this._inst(d.geometry(), this._mat({ night: 0.8 }), N, 'dragon'), hm = this._mesh(h.geometry(), this._mat({ night: 0.8 }), 'dragonHead'), c = new THREE.Color();
        for (let i = 0; i < N; i++) im.setColorAt(i, c.setHSL((0.0 + i * 0.022) % 1, 0.9, 0.56));
        const o = { x: app.px || 0, z: app.pz || 0 };
        const at = (s) => [Math.sin(s * 0.23) * 66 + Math.sin(s * 0.61) * 12, 30 + Math.sin(s * 0.9) * 5.5 + Math.sin(s * 0.37) * 5, Math.cos(s * 0.23) * 66 + Math.cos(s * 0.53) * 12];
        return (t, dt) => {
          o.x += (camera.position.x - o.x) * followK(0.35, dt); o.z += (camera.position.z - o.z) * followK(0.35, dt);
          for (let i = -1; i < N; i++) { const s = t - (i + 1) * 0.13, p = at(s), q = at(s + 0.05), yaw = Math.atan2(q[0] - p[0], q[2] - p[2]), pitch = -Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2])); if (i < 0) { hm.position.set(o.x + p[0], p[1], o.z + p[2]); hm.rotation.set(pitch, yaw, 0, 'YXZ'); hm.scale.setScalar(1.25); } else this._put(im, i, o.x + p[0], p[1], o.z + p[2], yaw, pitch, 0, 1.1 - i * 0.022); }
          im.instanceMatrix.needsUpdate = true;
        };
      },

      // Paper lanterns rising after dark.
      _lanterns(n) {
        const s = new LifeShape();
        s.add(new THREE.CylinderGeometry(0.95, 0.62, 1.7, 8, 1, true), 0xffa94d); s.add(new THREE.SphereGeometry(0.95, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xffc078, 0, 0.84, 0, 0, 0, 0, 1, 0.42, 1); s.add(new THREE.SphereGeometry(0.3, 6, 4), 0xfff3bf, 0, -0.6, 0);
        const im = this._inst(s.geometry(), this._mat({ lamp: 0.95 }), n, 'lanterns'), R = 150, H = 95, wrap = (v, c) => c + ((((v - c + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
        return (t) => {
          im.visible = LiveAtmosphere.night > 0.3;
          if (!im.visible) return;
          for (let i = 0; i < n; i++) { const y = (i * 23.7 + t * 1.7) % H; this._put(im, i, wrap(i * 47.1 + t * 0.8, camera.position.x) + Math.sin(t * 0.5 + i) * 1.5, 9 + y, wrap(i * 89.9, camera.position.z), i, 0, Math.sin(t * 0.9 + i) * 0.08, Math.min(1, y / 8, (H - y) / 20)); }
          im.instanceMatrix.needsUpdate = true;
        };
      },

      // Cherry petals on the wind, round the camera.
      _petals() {
        const n = 150, g = new LifeShape().quad([-0.09, 0, -0.06], [0.09, 0, -0.06], [0.06, 0.03, 0.1], [-0.06, 0.03, 0.1], 0xffb7d5).geometry(), im = this._inst(g, this._mat({ night: 0.6 }), n, 'petals'), R = 21, H = 11, w = (v, c, r) => c + ((((v - c + r) % (2 * r)) + 2 * r) % (2 * r)) - r;
        return (t) => { for (let i = 0; i < n; i++) this._put(im, i, w(i * 7.31 + t * 2.3, camera.position.x, R), ((i * 3.7 - t * 1.05) % H + H) % H, w(i * 11.9 + t * 1.2 + Math.sin(t + i), camera.position.z, R), t * 2 + i, t * 2.6 + i, i, 1 + (i % 3) * 0.25); im.instanceMatrix.needsUpdate = true; };
      },

      // Three jets in formation trailing coloured smoke, straight across the view.
      _jets(cols) {
        const s = new LifeShape();
        s.add(new THREE.CylinderGeometry(0.75, 0.55, 8, 8), 0xf8fafc, 0, 0, 0, Math.PI / 2); s.add(new THREE.ConeGeometry(0.75, 3, 8), 0xe2483d, 0, 0, 5.5, Math.PI / 2); s.add(new THREE.SphereGeometry(0.6, 8, 5), 0x1e3a5f, 0, 0.6, 2.4, 0, 0, 0, 0.8, 0.8, 1.9);
        [1, -1].forEach((d) => { s.quad([d * 0.5, 0, 1.6], [d * 4.4, 0, -2], [d * 4.4, 0, -3.1], [d * 0.5, 0, -2.6], 0xe2483d); s.quad([d * 0.4, 0, -2.9], [d * 1.9, 0, -4.2], [d * 1.9, 0, -4.7], [d * 0.4, 0, -4.1], 0xf8fafc); });
        s.quad([0, 0.4, -2], [0, 2.7, -4], [0, 2.7, -4.8], [0, 0.4, -4], 0xe2483d);
        const im = this._inst(s.geometry(), this._mat({ night: 0.5 }), 3, 'jets');
        const g = new THREE.CylinderGeometry(3.1, 0.8, 1, 9, 1, true); g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.5);   // from the jet (0) back to where it came in (-1)
        const tr = cols.map((h) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { uCol: { value: new THREE.Color(h) }, uA: { value: 0 } }, vertexShader: 'varying float vZ, vF; void main(){ vZ = -position.z; vec4 mv = modelViewMatrix * vec4(position,1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vZ, vF; void main(){ gl_FragColor = vec4(uCol, uA * smoothstep(0.0, 0.85, vF) * (1.0 - vZ * 0.75)); }' })); m.name = 'jetSmoke'; m.frustumCulled = false; m.renderOrder = 1; this.root.add(m); return m; });
        let s0 = -1, wait = 7, x = 0, z = 0, a = 0, sung = false; const L = 640, V = 125;
        return (t, dt) => {
          if (s0 < 0) {
            im.visible = false; tr.forEach((m) => { m.visible = false; }); wait -= dt;
            if (wait > 0) return;
            const f = camera.getWorldDirection(this._v || (this._v = new THREE.Vector3())), h = Math.atan2(f.x, f.z), sd = Math.random() < 0.5 ? 1 : -1, d = 190;
            a = h + sd * 1.25; x = camera.position.x + Math.sin(h) * d - Math.sin(a) * L / 2; z = camera.position.z + Math.cos(h) * d - Math.cos(a) * L / 2; s0 = 0; sung = false;
          }
          s0 += V * dt; const fly = Math.min(s0, L), fade = s0 > L ? Math.max(0, 1 - (s0 - L) / (V * 3)) : 1;
          im.visible = s0 < L;
          if (!sung && s0 > L * 0.24) { sung = true; SfxBank.play('life_jet', { gain: 0.3, rateVar: 0.03 }); }
          for (let i = 0; i < 3; i++) { const k = Math.ceil(i / 2), o = (i % 2 ? 1 : -1) * k * 11, b = fly - k * 9, px = x + Math.sin(a) * b + Math.cos(a) * o, pz = z + Math.cos(a) * b - Math.sin(a) * o, y = 66 + 26 * Math.pow(b / L - 0.35, 2) * 3; this._put(im, i, px, y, pz, a, 0, 0, 1.25); const m = tr[i]; m.visible = b > 4; m.position.set(px, y, pz); m.rotation.y = a; m.scale.set(1, 1, Math.max(1, b)); m.material.uniforms.uA.value = 0.62 * fade; }
          im.instanceMatrix.needsUpdate = true;
          if (fade <= 0) { s0 = -1; wait = 16 + Math.random() * 10; }
        };
      },

      // Dolphins in a pod, or one whale, leaping out of the water you can see.
      _sea(kind, side) {
        const whale = kind === 'whale', s = new LifeShape(), dark = whale ? 0x34506b : 0x6b87a5, pale = whale ? 0xdbe5ee : 0xe8f0f7;
        s.add(new THREE.SphereGeometry(1, 12, 8), dark, 0, 0, 0, 0, 0, 0, 0.62, 0.62, 2.4); s.add(new THREE.SphereGeometry(1, 10, 7), pale, 0, -0.16, 0.35, 0, 0, 0, 0.54, 0.54, 1.9);
        if (!whale) s.add(new THREE.ConeGeometry(0.2, 0.9, 6), dark, 0, -0.05, 2.5, Math.PI / 2);
        s.tri([0, 0.5, 0.25], [0, 0.5, -0.65], [0, 1.15, -0.75], dark); [1, -1].forEach((d) => { s.quad([d * 0.45, -0.2, 1], [d * 0.45, -0.2, 0.4], [d * (whale ? 2.1 : 1.15), -0.55, -0.35], [d * (whale ? 1.9 : 1.05), -0.55, 0.1], whale ? pale : dark); s.tri([0, 0, -2.2], [d * 1.15, 0.05, -3.2], [0, 0.02, -2.75], dark); });
        const n = whale ? 1 : 4, im = this._inst(s.geometry(), this._mat({ night: 0.4 }), n, 'seaLife'), S = whale ? 3.6 : 1.15;
        let wait = 5, u = -1, x = 0, z = 0, a = 0; const wet = new Array(n).fill(0);
        const DUR = whale ? 3.6 : 1.7, HOPS = whale ? 1 : 3;
        const find = () => {   // open water in view: a few tries, then again later
          const f = camera.getWorldDirection(this._v || (this._v = new THREE.Vector3())), h = Math.atan2(f.x, f.z);
          for (let k = 0; k < 14; k++) { const b = h + (Math.random() - 0.5) * 2, d = (whale ? 70 : 38) + Math.random() * (whale ? 130 : 95), X = camera.position.x + Math.sin(b) * d, Z = camera.position.z + Math.cos(b) * d; if (isWaterAt(X, Z) && isWaterAt(X + 22, Z) && isWaterAt(X - 22, Z)) { x = X; z = Z; a = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2; return true; } }
          return false;
        };
        return (t, dt) => {
          if (u < 0) { im.visible = false; if ((wait -= dt) > 0) return; if (!find()) { wait = 2.5; return; } u = 0; wet.fill(0); }
          u += dt; im.visible = true; let live = false;
          for (let i = 0; i < n; i++) {
            const k = (u - i * 0.32) / DUR, hop = Math.floor(k), f = k - hop, on = k >= 0 && hop < HOPS, top = whale ? 9.5 : 3.1, len = whale ? 15 : 10;
            if (k < HOPS) live = true;
            const adv = (k - HOPS / 2) * len, X = x + Math.sin(a) * adv, Z = z + i * 2.6;
            this._put(im, i, X, on ? -2.2 * S * 0.4 + Math.sin(f * Math.PI) * top : -30, Z, a, -Math.cos(f * Math.PI) * (whale ? 1.05 : 0.95), whale ? f * 1.3 : 0, S);
            const sp = on ? hop * 2 + (f > 0.88 ? 2 : (f > 0.08 ? 1 : 0)) : 0;
            if (sp > wet[i]) { wet[i] = sp; this._splash(X, Z, whale, sp % 2 === 0); }
          }
          im.instanceMatrix.needsUpdate = true;
          if (!live) { u = -1; wait = whale ? 11 : 7; }
        };
      },
      _splash(x, z, big, down) {
        FXPool.spawnBurst(x, 0.8, z, 0xe0f7ff, big ? 40 : 10); FXPool.spawnShockwave(x, 0.12, z, 0xbae6fd, big ? 15 : 5);
        if (big) { for (let k = 0; k < 5; k++) FXPool.spawnDriftPuff(x + (k - 2) * 1.6, 1.4, z, 0xe0f2fe); SfxBank.play(down ? 'life_boom' : 'life_whale', { at: { x, z }, gain: down ? 0.5 : 0.75, lowpass: down ? 700 : 0 }); }
      },

      _heliGeo([a, b]) {
        const s = new LifeShape();
        s.add(new THREE.SphereGeometry(1, 12, 9), a, 0, 0, 0.3, 0, 0, 0, 1.25, 1.25, 2.1); s.add(new THREE.SphereGeometry(0.98, 10, 7), 0x16324f, 0, 0.18, 1.05, 0, 0, 0, 1.08, 1.0, 1.55);
        s.add(new THREE.CylinderGeometry(0.42, 0.16, 5, 8), b, 0, 0.42, -3.7, -Math.PI / 2 + 0.05); s.add(new THREE.BoxGeometry(2.62, 0.3, 2.6), b, 0, -0.35, -0.2);
        s.add(new THREE.BoxGeometry(0.16, 1.9, 1), a, 0, 1.2, -6.1, -0.4); s.add(new THREE.BoxGeometry(2, 0.12, 0.6), a, 0, 0.5, -5.4);
        s.add(new THREE.CylinderGeometry(0.16, 0.24, 0.7, 6), 0x475569, 0, 1.55, 0);
        [1, -1].forEach((d) => { s.add(new THREE.CylinderGeometry(0.08, 0.08, 4, 5), 0x334155, d * 1.05, -1.75, 0.2, Math.PI / 2); [0.9, -0.7].forEach((z) => s.add(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 4), 0x334155, d * 0.95, -1.35, z, 0, 0, d * 0.2)); });
        return s.geometry();
      },
      _rotorGeo() {
        const s = new LifeShape();
        for (let k = 0; k < 3; k++) s.add(new THREE.BoxGeometry(0.32, 0.05, 5.4), k ? 0x3b4657 : 0xfacc15, Math.sin(k * 2.094) * 2.7, 0, Math.cos(k * 2.094) * 2.7, 0, k * 2.094);
        return s.geometry();
      },
      // Helicopter 0 brings the supply crate; the others keep over the monster, with a light on it at night.
      _helis(cols, patrol) {
        const n = 1 + patrol, im = this._inst(this._heliGeo(cols), this._mat({ night: 0.5 }), n, 'heli'), rot = this._inst(this._rotorGeo(), this._mat({ night: 0.5 }), n * 2, 'rotor');
        const cg = new THREE.CylinderGeometry(0.4, 5.6, 1, 18, 1, true); cg.translate(0, -0.5, 0);
        const spot = new THREE.Mesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uA: { value: 0 } }, vertexShader: 'varying float vH, vF; void main(){ vH = -position.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform float uA; varying float vH, vF; void main(){ gl_FragColor = vec4(1.0, 0.95, 0.78, uA * smoothstep(0.0, 0.8, vF) * (1.0 - 0.72 * vH)); }' }));
        spot.name = 'spotlight'; spot.frustumCulled = false; spot.visible = false; spot.renderOrder = 2; this.root.add(spot);
        const P = Array.from({ length: n }, (_, i) => ({ x: (app.px || 0) + 90 * i, y: 34 + i * 7, z: (app.pz || 0) - 90, yaw: 0, tilt: 0, roll: 0, on: i > 0 }));
        this.helis = P;
        const set = (i, h, t) => {
          const s = h.on ? 1.05 : 0;
          this._put(im, i, h.x, h.y, h.z, h.yaw, h.tilt, h.roll, s);
          this._put(rot, i * 2, h.x + Math.sin(h.yaw) * 1.9 * h.tilt, h.y + 2.0, h.z + Math.cos(h.yaw) * 1.9 * h.tilt, t * 31, 0, 0, s);
          this._put(rot, i * 2 + 1, h.x - Math.sin(h.yaw) * 6.5, h.y + 1.9, h.z - Math.cos(h.yaw) * 6.5, h.yaw, t * 37, Math.PI / 2, s * 0.2);
        };
        const fly = (h, x, y, z, rate, dt) => {   // eases toward a point, nose down with its speed
          const k = followK(rate, dt), dx = (x - h.x) * k, dz = (z - h.z) * k, v = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
          h.x += dx; h.z += dz; h.y += (y - h.y) * k;
          if (v > 1.5) { const w = Math.atan2(dx, dz), e = Math.atan2(Math.sin(w - h.yaw), Math.cos(w - h.yaw)); h.yaw += e * followK(2.2, dt); h.roll += (-e * 0.5 - h.roll) * followK(3, dt); }
          h.tilt += (Math.min(0.32, v * 0.011) - h.tilt) * followK(2.5, dt);
        };
        this._flyHeli = fly;
        return (t, dt) => {
          const b = world.boss, live = b && !b.defeated && !b.practice, cx = live ? b.x : camera.position.x, cz = live ? b.z : camera.position.z;
          for (let i = 1; i < n; i++) { const a = t * 0.34 * (i % 2 ? 1 : -1) + i * 2.4; fly(P[i], cx + Math.sin(a) * (17 + i * 7), 20 + i * 6 + Math.sin(t * 0.7 + i) * 1.6, cz + Math.cos(a) * (17 + i * 7), 1.1, dt); }
          P.forEach((h, i) => set(i, h, t));
          im.instanceMatrix.needsUpdate = rot.instanceMatrix.needsUpdate = true;
          const p = P[1], lit = p && live && LiveAtmosphere.night > 0.3 && RenderFX.tier !== 'low';
          spot.visible = !!lit;
          if (lit) {
            const v = this._w || (this._w = new THREE.Vector3()), dn = this._dn || (this._dn = new THREE.Vector3(0, -1, 0));
            v.set(b.x - p.x, (b.y || 0) + 0.2 - (p.y - 1.4), b.z - p.z); const L = v.length();
            spot.position.set(p.x, p.y - 1.4, p.z); spot.quaternion.setFromUnitVectors(dn, v.divideScalar(L || 1)); spot.scale.set(1, L, 1); spot.material.uniforms.uA.value = 0.34 * Math.min(1, (LiveAtmosphere.night - 0.3) * 3);
          }
          this._heliSound(P);
        };
      },
      _heliSound(P) {
        if (app.mode !== 'driving' || app.paused) return;
        let best = null;
        P.forEach((h) => { if (h.on) { const s = SfxBank.hear(h.x, h.z); if (!best || s.gain > best.gain) best = s; } });
        if (best && best.gain > 0.06 && SoundStudio.sfxOn && !SoundStudio.muted) SfxBank.loop('life_heli_loop').set(0.17 * best.gain, 1, 900 + best.gain * 2600, 0.12, best.pan);
      },

      // Calls near the ride, now and then: a bird overhead, a ship's horn, a bell.
      _calls(dt) {
        if ((this.callIn -= dt) > 0 || !this.cast) return;
        this.callIn = 4 + Math.random() * 6;
        const C = this.cast, r = Math.random(), kind = this.BIRDS[C.sky[0]], a = Math.random() * Math.PI * 2, d = 14 + Math.random() * 26, at = { x: app.px + Math.sin(a) * d, z: app.pz + Math.cos(a) * d };
        if (C.horn && r < 0.16) SfxBank.play('life_horn', { gain: 0.16, lowpass: 900, pan: SfxBank.hear(at.x, at.z).pan });
        else if (C.bell && r < 0.18) { for (let k = 0; k < 3; k++) SfxBank.play('life_bell', { gain: 0.11, delay: k * 1.5, rateVar: 0, lowpass: 2600 }); }
        else if (C.balloons && r < 0.26) SfxBank.play('life_burner', { gain: 0.12, pan: SfxBank.hear(at.x, at.z).pan });
        else SfxBank.play(kind.call[(Math.random() * kind.call.length) | 0], { at, gain: 0.26, rateVar: 0.12 });
      },

      // ---- what you can play with ----
      FLOCK: { n: 14, ahead: [85, 150], gauge: 5, again: 8, reach: 15 },
      CRATE: { from: 9, gauge: 35, reach: 4.6, fall: 3.2, life: 26 },
      _fresh() { return { flock: { s: 'wait', t: 0, wait: 3, x: 0, z: 0, B: [] }, crate: { s: 'wait', t: 0, x: 0, z: 0 }, hits: 0 }; },

      // A spot on the road d metres ahead: along the way to the monster, and past it straight on down the
      // road (it is often closer than that). null when that spot is water or off the road.
      _ahead(d) {
        const pts = world.gpsPathPoints || [], ok = (x, z) => (isWaterAt(x, z) || !queryEnvironmentAt(x, z).onRoad ? null : { x, z });
        let x = app.px, z = app.pz, left = d, ux = Math.sin(app.heading), uz = Math.cos(app.heading);
        for (let i = 1; i < pts.length; i++) {
          const dx = pts[i].x - x, dz = pts[i].z - z, l = Math.hypot(dx, dz);
          if (l < 0.01) continue;
          ux = dx / l; uz = dz / l;
          if (l >= left) return ok(x + ux * left, z + uz * left);
          left -= l; x = pts[i].x; z = pts[i].z;
        }
        let e = queryEnvironmentAt(x, z).nearestEdge;
        for (let hop = 0; e && hop < 24; hop++) {
          const fwd = e.dx * ux + e.dz * uz >= 0, end = fwd ? e.b : e.a, nd = world.nodes[end];
          if (!nd) return null;
          const dx = nd.x - x, dz = nd.z - z, l = Math.hypot(dx, dz) || 0.01;
          if (l >= left) return ok(x + dx * left / l, z + dz * left / l);
          left -= l; x = nd.x; z = nd.z;
          if (l > 1) { ux = dx / l; uz = dz / l; }
          let best = null, turn = -0.2;   // straight on, or the gentlest turn; never back
          (nd.adj || []).forEach((k) => {
            const n = world.edges[k];
            if (!n || n === e || n.isNarrow) return;
            const sg = n.a === end ? 1 : -1, dot = sg * (n.dx * ux + n.dz * uz) / (n.len || 1);
            if (dot > turn) { turn = dot; best = n; }
          });
          if (best) { const sg = best.a === end ? 1 : -1; ux = sg * best.dx / best.len; uz = sg * best.dz / best.len; }
          e = best;
        }
        return null;
      },

      _fold(on) {
        const a = this.flockMesh.geometry.attributes.aBeat, g = on ? -1 : this.BIRDS[this.flockKind].glide * 0.2;
        for (let i = 0; i < a.count; i++) a.setZ(i, g);
        a.needsUpdate = true;
      },
      _roadFlock(kind) {
        this.flockMesh = this._flock(kind, this.FLOCK.n, 'roadFlock');
        this.flockMesh.visible = false; this.flockKind = kind;
        const s = new LifeShape();
        s.add(new THREE.BoxGeometry(2.1, 1.7, 2.1), 0xf59e0b, 0, 0.85, 0); [[0, 1.06], [1.06, 0], [0, -1.06], [-1.06, 0]].forEach(([x, z]) => s.add(new THREE.BoxGeometry(x ? 0.06 : 0.5, 1.74, z ? 0.06 : 0.5), 0xffffff, x, 0.85, z)); s.add(new THREE.BoxGeometry(2.2, 0.2, 0.5), 0xffffff, 0, 1.68, 0); s.add(new THREE.BoxGeometry(0.5, 0.2, 2.2), 0xffffff, 0, 1.68, 0);
        this.crate = this._mesh(s.geometry(), this._mat({ night: 0.7, lamp: 0.18 }), 'supplyCrate');
        const c = new LifeShape(), N = 12;
        for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, b = (k + 1) / N * Math.PI * 2, h = k % 2 ? 0xffffff : 0xef4444, P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; c.quad(P(a, 3.4, 6.2), P(b, 3.4, 6.2), P(b, 2.5, 7.7), P(a, 2.5, 7.7), h); c.tri(P(a, 2.5, 7.7), P(b, 2.5, 7.7), [0, 8.4, 0], h); if (k % 3 === 0) c.tri(P(a, 3.4, 6.2), P(a + 0.02, 3.4, 6.2), [0, 1.8, 0], 0xe2e8f0); }
        this.chute = new THREE.Mesh(c.geometry(), this.crate.material); this.crate.add(this.chute);
        const g = new THREE.CylinderGeometry(1.5, 2.1, 26, 16, 1, true); g.translate(0, 13, 0);
        this.beacon = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uTime: this.time }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'uniform float uTime; varying vec2 vUv; void main(){ float s = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 7.0); gl_FragColor = vec4(1.0, 0.78, 0.25, pow(1.0 - vUv.y, 1.7) * 0.6 * s); }' }));
        this.beacon.name = 'supplyBeam'; this.beacon.frustumCulled = false; this.crate.add(this.beacon);
        this.crate.visible = false;
      },

      // Only while the chase is on; everything here ends with the run.
      update(dt) {
        if (!this.root || !this.flockMesh || app.mode !== 'driving' || app.paused || app.phase !== 'chase' || PhysicsArena.halted()) return;
        const p = this.play || (this.play = this._fresh());
        this._flockStep(p, dt);
        this._crateStep(p, dt);
      },
      _flockStep(p, dt) {
        const F = p.flock, K = this.FLOCK, im = this.flockMesh;
        F.t += dt;
        if (F.s === 'wait') {
          if (F.t < F.wait) return;
          const at = this._ahead(K.ahead[0] + Math.random() * (K.ahead[1] - K.ahead[0]));
          if (!at) { F.t = 0; F.wait = 1; return; }
          F.x = at.x; F.z = at.z; F.s = 'sit'; F.t = 0; F.age = 0;
          F.B = Array.from({ length: K.n }, (_, i) => { const a = i * 2.399963, r = (0.7 + Math.sqrt(i) * 0.95) * Math.max(1, this.BIRDS[this.flockKind].size); return { x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: i * 2.1, p: i * 1.7 }; });
          im.visible = true; F.folded = false; this._fold(false);
        }
        const d = Math.hypot(app.px - F.x, app.pz - F.z);
        if (F.s === 'sit') {
          F.age += dt;
          const land = Math.min(1, F.t / 1.1);   // they drop in and settle
          if (land >= 1 && !F.folded) { F.folded = true; this._fold(true); }
          F.B.forEach((b, i) => { const hop = Math.max(0, Math.sin(F.t * 5 + b.p) - 0.8) * 1.3, peck = Math.max(0, Math.sin(F.t * 3.1 + b.p * 2)) * 0.5; this._put(im, i, F.x + b.x, 0.26 + hop + (1 - land) * 9, F.z + b.z, b.yaw + Math.sin(F.t * 0.7 + b.p) * 0.6, peck * land, 0, land); });
          if (d < K.reach * Math.max(1, Math.abs(app.speed) / 26)) {
            F.s = 'up'; F.t = 0; this._fold(false); F.vx = Math.sin(app.heading) * Math.abs(app.speed) * 0.45; F.vz = Math.cos(app.heading) * Math.abs(app.speed) * 0.45; F.paid = false;
            SfxBank.play('life_flutter', { gain: 0.55, rate: 0.95 }); SfxBank.play('life_flutter', { gain: 0.35, rate: 1.25, delay: 0.12 });
            const call = this.BIRDS[this.flockKind].call[0]; if (call !== 'life_flutter') SfxBank.play(call, { gain: 0.3, delay: 0.1 });
          } else if (F.age > 30 || d > 260) { F.s = 'wait'; F.t = 0; F.wait = 1; im.visible = false; }
        } else if (F.s === 'up') {
          F.B.forEach((b, i) => { const l = Math.hypot(b.x, b.z) || 1, out = 3 + 11 * F.t + (i % 4), X = F.x + b.x + b.x / l * out * F.t + F.vx * F.t, Z = F.z + b.z + b.z / l * out * F.t + F.vz * F.t; this._put(im, i, X, 0.3 + F.t * (6.5 + (i * 3 % 5) * 1.3), Z, Math.atan2(b.x / l * out + F.vx, b.z / l * out + F.vz), -0.5 * Math.max(0, 1 - F.t), 0, Math.min(1, (3 - F.t) * 1.4)); });
          if (!F.paid && d < 6.5 && Math.abs(app.speed) > 9) {   // right through the middle of them
            F.paid = true; p.hits++;
            MountSkills.gain(this.FLOCK.gauge, F.x, F.z);
            const b = this.BIRDS[this.flockKind];
            FXPool.spawnBurst(app.px, 1.4, app.pz, b.wing, 16); FXPool.spawnBurst(app.px, 2, app.pz, b.body, 10);
            FXPool.addFloatingText(app.lang === 'en' ? '🕊️ Through the flock! Gauge up' : '🕊️ 새 떼 돌파! 게이지 상승', '#e0f2fe');
          }
          if (F.t > 3) { F.s = 'wait'; F.t = 0; F.wait = this.FLOCK.again; im.visible = false; }
        }
        im.instanceMatrix.needsUpdate = true;
      },
      _crateStep(p, dt) {
        const K = p.crate, C = this.CRATE, h = this.helis && this.helis[0], en = app.lang === 'en';
        if (!h || K.s === 'done') return;
        K.t += dt;
        if (K.s === 'wait') {
          const b = world.boss, far = b && Math.hypot(b.x - app.px, b.z - app.pz) > 70;
          if (K.t < C.from || !(far || app.timeLeft < app.stageMaxSec * 0.6) || app.timeLeft < 12) return;
          const at = this._ahead(105 + Math.abs(app.speed) * 1.2);
          if (!at) { K.t = C.from - 1; return; }
          K.x = at.x; K.z = at.z; K.s = 'come'; K.t = 0;
          h.on = true; h.x = app.px - Math.sin(app.heading) * 60; h.z = app.pz - Math.cos(app.heading) * 60; h.y = 36; h.yaw = app.heading;
          FXPool.addFloatingText(en ? '🚁 Supply drop ahead!' : '🚁 앞에 보급 상자 투하!', '#fde68a');
          SfxBank.play('life_drop', { gain: 0.4, rate: 0.8 });
        } else if (K.s === 'come') {
          this._flyHeli(h, K.x, 21, K.z, 1.6, dt);
          if (Math.hypot(h.x - K.x, h.z - K.z) < 6 || K.t > 4) { K.s = 'fall'; K.t = 0; this.crate.visible = true; this.chute.visible = true; this.beacon.visible = false; }
        } else {
          const land = Math.min(1, K.t / C.fall);
          this._flyHeli(h, K.x + Math.sin(h.yaw) * 260, 60, K.z + Math.cos(h.yaw) * 260, 0.35, dt);
          if (K.t > 7) h.on = false;
          this.chute.visible = land < 1; this.beacon.visible = land >= 1;
          this.crate.position.set(K.x, land < 1 ? 19 * (1 - land) : 0.25 + 0.25 * Math.abs(Math.sin(K.t * 2.4)), K.z);
          this.crate.rotation.set(land < 1 ? Math.sin(K.t * 2.3) * 0.1 : 0, K.t * 0.8, land < 1 ? Math.cos(K.t * 1.9) * 0.1 : 0);
          if (land >= 1 && !K.down) { K.down = true; FXPool.spawnShockwave(K.x, 0.2, K.z, 0xfde68a, 7); SfxBank.play('punch_heavy_0', { at: K, gain: 0.5 }); }
          if (land > 0.55 && Math.hypot(app.px - K.x, app.pz - K.z) < C.reach && app.py < 3) {
            K.s = 'done'; this.crate.visible = false;
            MountSkills.gain(C.gauge, K.x, K.z);
            FeelFX.pickup(app.px, app.py, app.pz, 0xfde047);
            FXPool.spawnBurst(K.x, 1.4, K.z, 0xfde047, 34); FXPool.spawnShockwave(K.x, 0.25, K.z, 0xfacc15, 11);
            SfxBank.play('life_drop', { gain: 0.6, rateVar: 0 }); SfxBank.play('break_0', { gain: 0.4 });
            FXPool.addFloatingText(en ? '🎁 Supplies! Gauge way up' : '🎁 보급 획득! 게이지 대폭 상승', '#fde047');
          } else if (K.t > C.life) { K.s = 'done'; this.crate.visible = false; }
          if (K.s === 'done') h.on = false;
        }
      },

      // Every drawn frame, in any scene that shows the city.
      view(dt) {
        LifeSound.ensure();
        if (!this.root || !this.root.parent || !this.root.parent.visible || app.paused) return;
        this.t += dt; this.time.value = this.t; this.glow.value = LiveAtmosphere.night;
        this.parts.forEach((p) => p(this.t, dt));
        if (app.mode === 'driving') this._calls(dt);
      },

      // Run boundary: the flock and the crate of the last run go; the birds in the sky stay with the city.
      reset() {
        this.play = null; this.callIn = 3;
        if (this.flockMesh) this.flockMesh.visible = false;
        if (this.crate) this.crate.visible = false;
        if (this.helis && this.helis[0]) this.helis[0].on = false;
      }
    };
