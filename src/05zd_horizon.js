    // =====================================================================================
    // THE STAGE'S BACKDROP
    //   HorizonView : the far skyline round every stage, drawn from each city's own shapes
    //                 (Mt. Fuji, the Shard, the Bay Bridge...). One ring, one draw call.
    //   SkyShow     : what happens in the sky after dark: fireworks, searchlights, a drone show
    //                 and, over Antarctica, the aurora.
    // Both are scenery only: they are built with the city, die with it (disposeCityObjects), touch
    // nothing of the race and are drawn behind everything else.
    // =====================================================================================
    const HorizonView = {
      R: 1500, H: 420, W: 4096, PX: 384,
      mesh: null, mat: null,

      // What stands where, in degrees round the ring: 0 is the middle of the land side, 180 the middle of
      // the water side. [kind, from, to, ...numbers] for a stretch, [kind, at, height, near] for one thing.
      // near runs from 0 (almost lost in the haze) to 1.
      CITIES: {
        'seoul-gwanghwamun': [['ridge', -180, 180, 150, 0.1], ['rock', 8, 300, 0.25], ['rock', -22, 250, 0.2], ['rock', 34, 235, 0.2], ['towers', 60, 300, 60, 170, 0.5], ['ridge', 140, 215, 120, 0.55], ['needle', 176, 250, 0.7], ['shard', 236, 390, 0.5], ['towers', -60, 60, 30, 90, 0.75]],
        'busan-haeundae': [['ridge', -110, 110, 170, 0.2], ['ridge', -80, 60, 110, 0.4], ['towers', -70, 75, 90, 250, 0.7], ['bridge', 158, 260, 0.6], ['isle', 200, 60, 0.35], ['isle', 208, 85, 0.35], ['isle', 214, 50, 0.35], ['ridge', 222, 262, 90, 0.3], ['ridge', 95, 128, 100, 0.35]],
        'tokyo-minato': [['volcano', -38, 330, 0.12], ['towers', -180, 180, 40, 130, 0.4], ['towers', -95, 95, 80, 230, 0.6], ['needle', 42, 400, 0.55], ['bridge', 172, 210, 0.6], ['towers', 110, 150, 60, 120, 0.7]],
        'shanghai-bund': [['towers', -180, 180, 50, 130, 0.35], ['towers', 125, 235, 110, 270, 0.6], ['bottle', 172, 380, 0.65], ['deco', 184, 330, 0.65], ['shard', 194, 410, 0.55], ['towers', -90, 90, 40, 110, 0.7]],
        'paris-eiffel': [['ridge', -180, 180, 60, 0.12], ['roofs', -180, 180, 46, 0.5], ['hilldome', 24, 170, 0.45], ['towers', -76, -50, 110, 230, 0.35], ['dome', -14, 125, 0.6], ['dome', 74, 105, 0.6], ['roofs', -180, 180, 30, 0.8]],
        'london-westminster': [['ridge', -180, 180, 50, 0.12], ['towers', -180, 180, 34, 105, 0.3], ['towers', 20, 80, 110, 250, 0.4], ['gherkin', 46, 230, 0.55], ['shard', 128, 370, 0.5], ['dome', 28, 190, 0.7], ['shard', -20, 330, 0.45], ['needle', -34, 250, 0.5], ['towers', -80, -50, 90, 230, 0.35], ['roofs', -180, 180, 34, 0.8]],
        'nyc-manhattan': [['towers', -180, 180, 60, 150, 0.35], ['towers', -80, 80, 140, 330, 0.6], ['deco', -12, 400, 0.7], ['deco', 16, 345, 0.65], ['shard', 40, 380, 0.5], ['bridge', 160, 240, 0.65], ['towers', -60, 60, 60, 150, 0.9]],
        'rome-colosseum': [['ridge', -180, 180, 130, 0.15], ['ridge', -90, 60, 70, 0.35], ['dome', -24, 200, 0.55], ['dome', 38, 110, 0.6], ['dome', 52, 95, 0.65], ['pines', -180, 180, 46, 0.75], ['roofs', -180, 180, 24, 0.85]],
        'san-francisco-gg': [['ridge', 100, 262, 210, 0.3], ['ridge', 120, 178, 150, 0.5], ['ridge', -110, 40, 130, 0.25], ['mast', -46, 330, 0.5], ['towers', -12, 62, 80, 270, 0.6], ['shard', 22, 345, 0.7], ['bridge', 84, 200, 0.5], ['isle', 214, 55, 0.6], ['roofs', -90, 80, 30, 0.8]],
        'singapore-marina': [['towers', -180, 180, 40, 120, 0.35], ['towers', -70, 70, 130, 290, 0.6], ['cranes', 142, 222, 85, 0.6], ['isle', 238, 50, 0.4], ['pines', -160, 90, 40, 0.8]],
        'dubai-downtown': [['dunes', -180, 180, 70, 0.15], ['towers', -90, 90, 90, 300, 0.45], ['shard', -30, 390, 0.5], ['bottle', 26, 330, 0.55], ['sail', 176, 290, 0.65], ['dunes', -180, 180, 36, 0.5]],
        'cairo-giza': [['dunes', -180, 180, 110, 0.15], ['pyramid', 158, 250, 0.3], ['pyramid', 176, 210, 0.35], ['pyramid', 190, 130, 0.4], ['needle', 34, 250, 0.4], ['minarets', -50, 80, 130, 0.5], ['dunes', -180, 180, 44, 0.6]],
        'cape-town': [['ridge', -140, 140, 180, 0.15], ['mesa', 0, 390, 0.4], ['rock', -52, 330, 0.4], ['rock', 48, 280, 0.35], ['towers', -36, 40, 50, 140, 0.75], ['isle', 170, 34, 0.35]],
        'rio-copacabana': [['ridge', -180, 100, 190, 0.15], ['loaf', -46, 330, 0.3], ['loaf', -16, 390, 0.35], ['loaf', 12, 280, 0.3], ['loaf', 118, 300, 0.5], ['loaf', 129, 170, 0.5], ['loaf', 228, 240, 0.35], ['isle', 186, 60, 0.35], ['towers', -80, 80, 40, 90, 0.75]],
        'sydney-harbour': [['ridge', -180, 180, 70, 0.12], ['towers', -70, 70, 110, 270, 0.55], ['needle', -8, 360, 0.65], ['arch', 166, 200, 0.6], ['ridge', 196, 262, 60, 0.45], ['ridge', 98, 140, 60, 0.45], ['pines', -160, 160, 36, 0.8]],
        'antarctica-final': [['ice', -180, 180, 330, 0.2], ['volcano', 24, 400, 0.18], ['ice', -180, 180, 190, 0.5]],
        'bonus-escape': [['mesas', -180, 180, 210, 0.3], ['ridge', -180, 180, 110, 0.15], ['dunes', -180, 180, 60, 0.6]],
        'bonus-rings': [['volcano', -30, 300, 0.25], ['ridge', -120, 90, 240, 0.35], ['loaf', 96, 200, 0.45], ['isle', 170, 60, 0.3], ['isle', 214, 44, 0.3], ['pines', -100, 90, 40, 0.8]],
        'bonus-grandprix': [['ridge', -180, 180, 210, 0.15], ['ridge', -180, 180, 130, 0.4], ['pines', -180, 180, 60, 0.75]],
        'training-ground': [['ridge', -180, 180, 190, 0.15], ['ridge', -180, 180, 110, 0.4], ['pines', -180, 180, 46, 0.75]]
      },

      // The drawing is data, not colour: red is how near a shape is, green the light of a window, blue what
      // shines by day (snow, a white sail). The shader colours it with the sky of the hour.
      _paint(g, spec) {
        const M = this.R * Math.PI * 2;
        let seed = 7;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const at = (deg) => (((deg + 180) % 360) + 360) % 360 / 360 * M;   // degrees to metres along the ring
        const col = (near, hi = 0, lit = 0) => 'rgb(' + Math.round(40 + near * 215) + ',' + Math.round(lit * 255) + ',' + Math.round(hi * 255) + ')';
        // Everything is drawn three times, a ring apart, so a shape across the seam is whole.
        const poly = (pts, fill) => {
          for (const o of [-M, 0, M]) {
            g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + o, p[1]) : g.moveTo(p[0] + o, p[1]))); g.closePath(); g.fillStyle = fill; g.fill();
          }
        };
        const box = (x, y, w, h, fill) => poly([[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]], fill);
        const blob = (x, y, rx, ry, fill, a0 = 0, a1 = Math.PI) => { const p = []; for (let i = 0; i <= 18; i++) { const a = a0 + (a1 - a0) * i / 18; p.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); } poly(p, fill); };
        const windows = (x, w, h, near, density = 0.34) => {
          for (let yy = 10; yy < h - 8; yy += 11) for (let xx = -w / 2 + 6; xx < w / 2 - 4; xx += 9) if (rnd() < density) box(x + xx, yy, 5, 5.5, col(near, 0, 0.45 + rnd() * 0.55));
        };
        const tower = (x, w, h, near) => {
          const top = rnd();
          box(x, -20, w, h + 20, col(near));
          if (top < 0.3) box(x, h, w * 0.55, h * 0.09, col(near));
          else if (top < 0.45) { box(x, h, 2.6, h * 0.16, col(near)); box(x, h * 1.16, 5, 5, col(near, 0, 1)); }
          windows(x, w, h, near);
        };
        // a rolling outline: several waves of its own for every stretch
        // (whole turns per ring, so an outline that goes all the way round meets itself)
        const Q = Math.PI * 2 / M;
        const wave = (x, s) => 0.5 + 0.27 * Math.sin(x * Q * 6 + s) + 0.15 * Math.sin(x * Q * 17 + s * 2.3) + 0.08 * Math.sin(x * Q * 46 + s * 4.1);
        const stretch = (a, b, near, hAt, hi) => {
          const x0 = at(a), span = (b - a) / 360 * M, pts = [[x0, -20]], full = b - a >= 360;
          for (let x = 0; x <= span + (full ? 28 : 0); x += 14) {        // a full ring runs a little over its own start, or a hairline of sky shows at the seam
            const edge = full ? 1 : Math.min(1, x / 500, (span - x) / 500);
            pts.push([x0 + x, Math.max(-20, hAt(x0 + x) * Math.sin(edge * Math.PI / 2))]);
          }
          pts.push([x0 + span + (full ? 28 : 0), -20]);
          poly(pts, col(near, hi || 0));
          return pts;
        };
        const DRAW = {
          ridge(a, b, h, near) { const s = rnd() * 9; stretch(a, b, near, (x) => h * wave(x, s)); },
          dunes(a, b, h, near) { const s = rnd() * 9; stretch(a, b, near, (x) => h * (0.45 + 0.3 * Math.abs(Math.sin(x * Q * 3 + s)) + 0.18 * Math.abs(Math.sin(x * Q * 8 + s * 2))), 0.16); },
          ice(a, b, h, near) { const s = rnd() * 9, pts = stretch(a, b, near, (x) => h * (0.4 + 0.42 * Math.abs(Math.sin(x * Q * 9 + s)) + 0.18 * Math.abs(Math.sin(x * Q * 25 + s * 3))), 0.75);
            for (let i = 6; i < pts.length - 8; i += 9) poly([[pts[i][0], pts[i][1]], [pts[i][0] + 70, pts[i][1] * 0.35], [pts[i][0] + 26, pts[i][1] * 0.2]], col(near, 0.2)); },
          mesas(a, b, h, near) { const M0 = at(a), n = 15; for (let i = 0; i < n; i++) { const x = M0 + (i + rnd() * 0.6) / n * (b - a) / 360 * M, w = 160 + rnd() * 330, hh = h * (0.45 + rnd() * 0.55); poly([[x - w * 0.72, -20], [x - w / 2, hh * 0.5], [x - w * 0.44, hh], [x + w * 0.42, hh * 0.97], [x + w / 2, hh * 0.5], [x + w * 0.75, -20]], col(near, 0.12)); box(x, hh * 0.62, w * 0.86, hh * 0.07, col(near + 0.18)); } },
          towers(a, b, lo, hi, near) {
            const x0 = at(a), span = (b - a) / 360 * M;
            for (let x = 0; x < span; x += 26 + rnd() * 44) { const mid = 1 - Math.abs(x / span * 2 - 1), k = b - a >= 360 ? rnd() : rnd() * (0.35 + 0.65 * mid); tower(x0 + x, 24 + rnd() * 26, lo + (hi - lo) * k, near + (rnd() - 0.5) * 0.12); }
          },
          roofs(a, b, h, near) {
            const x0 = at(a), span = (b - a) / 360 * M;
            for (let x = 0; x < span; x += 52) { const hh = h * (0.7 + rnd() * 0.5), w = 58, c = x0 + x; poly([[c - w / 2, -20], [c - w / 2, hh], [c - w * 0.32, hh * 1.35], [c + w * 0.32, hh * 1.35], [c + w / 2, hh], [c + w / 2, -20]], col(near)); if (rnd() < 0.5) box(c + 12, hh * 1.3, 6, 10, col(near)); windows(c, w, hh, near, 0.42); }
          },
          pines(a, b, h, near) { const x0 = at(a), span = (b - a) / 360 * M; for (let x = 0; x < span; x += 26 + rnd() * 40) { const hh = h * (0.6 + rnd() * 0.6); blob(x0 + x, hh * 0.35, 24 + rnd() * 16, hh * 0.65, col(near)); box(x0 + x, -20, 40, hh * 0.45 + 20, col(near)); } },
          minarets(a, b, h, near) { const x0 = at(a), span = (b - a) / 360 * M; for (let x = 0; x < span; x += 60 + rnd() * 60) { const hh = 34 + rnd() * 34; box(x0 + x, -20, 66, hh + 20, col(near)); windows(x0 + x, 60, hh, near, 0.3); if (rnd() < 0.4) blob(x0 + x, hh, 20, 24, col(near)); if (rnd() < 0.42) { const t = h * (0.7 + rnd() * 0.4); box(x0 + x + 40, -20, 9, t + 20, col(near)); box(x0 + x + 40, t * 0.72, 15, 5, col(near, 0, 0.8)); poly([[x0 + x + 34, t], [x0 + x + 40, t + 24], [x0 + x + 46, t]], col(near)); } } },
          cranes(a, b, h, near) { const x0 = at(a), span = (b - a) / 360 * M; for (let x = 0; x < span; x += 120) { const c = x0 + x; box(c - 18, -20, 6, h + 20, col(near)); box(c + 18, -20, 6, h + 20, col(near)); box(c + 20, h, 130, 7, col(near)); poly([[c - 4, h], [c, h + 42], [c + 6, h]], col(near)); poly([[c, h + 42], [c + 84, h + 5], [c + 80, h + 5]], col(near)); box(c + 84, h + 8, 5, 5, col(near, 0, 1)); box(c, -20, 110, 34, col(near)); } },
          rock(p, h, near) { const c = at(p), w = h * 1.55; poly([[c - w, -20], [c - w * 0.52, h * 0.42], [c - w * 0.3, h * 0.62], [c - w * 0.1, h * 0.96], [c + w * 0.03, h], [c + w * 0.16, h * 0.86], [c + w * 0.34, h * 0.6], [c + w * 0.6, h * 0.34], [c + w, -20]], col(near)); poly([[c - w * 0.1, h * 0.96], [c + w * 0.03, h], [c + w * 0.16, h * 0.86], [c + w * 0.05, h * 0.55]], col(near, 0.22)); },
          volcano(p, h, near) { const c = at(p), L = [], n = 26; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; L.push([c + u * h * 2.7, h * Math.pow(Math.max(0, 1 - Math.abs(u)), 1.55) * (Math.abs(u) < 0.045 ? 0.95 : 1) - 10]); } poly([[c - h * 2.7, -20]].concat(L, [[c + h * 2.7, -20]]), col(near));
            poly([[c - h * 0.5, h * 0.7], [c - h * 0.19, h * 0.9], [c, h * 0.93], [c + h * 0.19, h * 0.9], [c + h * 0.5, h * 0.7], [c + h * 0.3, h * 0.72], [c + h * 0.2, h * 0.64], [c + h * 0.06, h * 0.74], [c - h * 0.1, h * 0.62], [c - h * 0.24, h * 0.73]], col(near, 1)); },
          mesa(p, h, near) { const c = at(p), w = h * 2.5; poly([[c - w * 1.35, -20], [c - w * 0.98, h * 0.4], [c - w * 0.74, h * 0.92], [c - w * 0.6, h], [c + w * 0.62, h * 0.98], [c + w * 0.74, h * 0.88], [c + w * 0.95, h * 0.42], [c + w * 1.35, -20]], col(near)); for (let i = -5; i <= 5; i++) poly([[c + i * w * 0.12, h * 0.96], [c + i * w * 0.12 + 26, h * 0.96], [c + i * w * 0.13 + 6, h * 0.5]], col(near + 0.14)); box(c, h * 0.95, w * 1.24, h * 0.07, col(near, 0.55)); },
          loaf(p, h, near) { const c = at(p), L = []; for (let i = 0; i <= 24; i++) { const u = i / 24 * 2 - 1; L.push([c + u * h * 0.72 + h * 0.08 * (1 - u * u), h * Math.pow(1 - Math.pow(Math.abs(u), 2.4), 0.62)]); } poly([[c - h * 0.9, -20]].concat(L, [[c + h * 1.0, -20]]), col(near)); poly([[c - h * 0.1, h * 0.95], [c + h * 0.2, h * 0.93], [c + h * 0.4, h * 0.6], [c + h * 0.24, h * 0.3]], col(near, 0.16)); },
          isle(p, h, near) { const c = at(p); blob(c, -6, h * 2.4, h, col(near)); blob(c + h * 1.5, -6, h * 1.6, h * 0.55, col(near)); },
          pyramid(p, h, near) { const c = at(p); poly([[c - h * 1.05, -4], [c, h], [c + h * 1.05, -4]], col(near, 0.34)); poly([[c, h], [c + h * 1.05, -4], [c + h * 0.25, -4]], col(near + 0.2)); },
          needle(p, h, near) { const c = at(p); poly([[c - 13, -20], [c - 4, h * 0.66], [c + 4, h * 0.66], [c + 13, -20]], col(near)); blob(c, h * 0.62, 19, 15, col(near), 0, Math.PI * 2); box(c, h * 0.62, 34, 4, col(near, 0, 1)); box(c, h * 0.68, 11, h * 0.08, col(near)); box(c, h * 0.7, 2.8, h * 0.3, col(near)); box(c, h, 6, 6, col(near, 0, 1)); },
          mast(p, h, near) { const c = at(p); [-26, 0, 26].forEach((o) => { box(c + o, -20, 5, h + 20, col(near)); box(c + o, h, 5, 6, col(near, 0, 1)); }); [0.34, 0.6, 0.8].forEach((k) => box(c, h * k, 64, 6, col(near))); },
          shard(p, h, near) { const c = at(p), w = h * 0.17; poly([[c - w, -20], [c - w * 0.12, h], [c + w * 0.05, h * 0.94], [c + w, -20]], col(near, 0.12)); for (let y = 12; y < h * 0.88; y += 12) { const ww = w * (1 - y / h) * 1.7; for (let x = -ww / 2; x < ww / 2; x += 9) if (rnd() < 0.36) box(c + x, y, 5, 6, col(near, 0, 0.8)); } },
          gherkin(p, h, near) { const c = at(p), L = []; for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI; L.push([c - Math.cos(a) * 34 * (0.75 + 0.25 * Math.sin(a)), h * Math.pow(Math.sin(a), 0.62)]); } poly(L.concat([[c + 26, -20], [c - 26, -20]]), col(near, 0.1)); windows(c, 44, h * 0.86, near, 0.42); },
          deco(p, h, near) { const c = at(p); [[70, 0.52], [52, 0.68], [36, 0.78], [18, 0.85]].forEach(([w, k]) => box(c, -20, w, h * k + 20, col(near))); poly([[c - 6, h * 0.85], [c, h], [c + 6, h * 0.85]], col(near)); windows(c, 60, h * 0.5, near); windows(c, 34, h * 0.76, near); box(c, h * 0.79, 30, 7, col(near, 0, 1)); },
          bottle(p, h, near) { const c = at(p); poly([[c - 36, -20], [c - 21, h], [c - 13, h], [c - 11, h * 0.88], [c + 11, h * 0.88], [c + 13, h], [c + 21, h], [c + 36, -20]], col(near)); windows(c, 40, h * 0.82, near); },
          sail(p, h, near) { const c = at(p), L = [[c - 8, -10]]; for (let i = 0; i <= 16; i++) { const u = i / 16; L.push([c + 92 * Math.sin((1 - u) * Math.PI / 2) * Math.pow(1 - u, 0.25), h * u * 0.92]); } poly(L.concat([[c - 8, h * 0.92]]), col(near, 0.95)); box(c - 8, -20, 7, h + 20, col(near)); box(c + 10, h * 0.76, 40, 6, col(near, 0, 0.9)); box(c, -20, 260, 26, col(near)); },
          dome(p, h, near) { const c = at(p), w = h * 0.36; box(c, -20, w * 3.6, h * 0.36 + 20, col(near)); box(c, h * 0.3, w * 1.8, h * 0.2, col(near)); blob(c, h * 0.5, w * 0.86, h * 0.34, col(near, 0.18)); box(c, h * 0.82, 9, h * 0.1, col(near)); box(c, h * 0.9, 3, h * 0.12, col(near)); windows(c, w * 3.2, h * 0.34, near, 0.3); box(c, h * 0.47, w * 1.7, 4, col(near, 0, 0.8)); },
          hilldome(p, h, near) { const c = at(p); blob(c, -10, 520, h * 0.62, col(near)); [[0, 1, 26], [-46, 0.8, 13], [46, 0.8, 13]].forEach(([o, k, r]) => { box(c + o, h * 0.4, r * 1.6, h * 0.3 * k, col(near, 0.9)); blob(c + o, h * (0.4 + 0.28 * k), r * 0.9, h * 0.3 * k, col(near, 1)); }); },
          bridge(p, h, near) { const c = at(p), L = 780, d = h * 0.24; box(c, d, L * 2, 7, col(near)); [-1, 1].forEach((s) => { const t = c + s * L * 0.42; box(t - 9, -20, 6, h + 20, col(near)); box(t + 9, -20, 6, h + 20, col(near)); [0.55, 0.78, 0.98].forEach((k) => box(t, h * k, 24, 6, col(near))); box(t, h, 5, 6, col(near, 0, 1)); });
            const cable = (x0, y0, x1, y1, sag) => { for (let i = 0; i < 30; i++) { const f = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - sag * 4 * u * (1 - u)], a = f(i / 30), b = f((i + 1) / 30); poly([[a[0], a[1] - 2.4], [b[0], b[1] - 2.4], [b[0], b[1] + 2.4], [a[0], a[1] + 2.4]], col(near)); if (i % 2) { box(a[0], d, 1.8, Math.max(0, a[1] - d), col(near)); box(a[0], a[1] - 2, 4, 5, col(near, 0, 0.9)); } } };
            cable(c - L * 0.42, h, c + L * 0.42, h, h * 0.68); cable(c - L, d, c - L * 0.42, h, h * 0.12); cable(c + L * 0.42, h, c + L, d, h * 0.12);
            for (let x = -L; x < L; x += 44) box(c + x, d + 8, 5, 5, col(near, 0, 0.8)); },
          arch(p, h, near) { const c = at(p), w = 430, d = h * 0.32; const f = (u, k) => [c + u * w, k * (1 - u * u)]; for (let i = -16; i < 16; i++) { const a = f(i / 16, h), b = f((i + 1) / 16, h), a2 = f(i / 16, h * 0.8), b2 = f((i + 1) / 16, h * 0.8); poly([[a[0], a[1] - 5], [b[0], b[1] - 5], b, a], col(near)); poly([[a2[0], a2[1] - 5], [b2[0], b2[1] - 5], b2, a2], col(near)); poly([[a[0], a[1]], [a[0] + 4, a[1]], [b2[0], b2[1]], [b2[0] - 4, b2[1]]], col(near)); if (a2[1] > d) box(a[0], d, 3, a2[1] - d, col(near)); } box(c, d, w * 2.4, 9, col(near)); [-1, 1].forEach((s) => box(c + s * w * 0.98, -20, 46, h * 0.52 + 20, col(near, 0.15))); for (let x = -w; x <= w; x += 40) box(c + x, d + 9, 5, 5, col(near, 0, 0.8)); }
        };
        spec.forEach(([kind, ...a]) => DRAW[kind](...a));
      },

      // Cairo and Dubai stand on sand, not on the lawn the other cities share: soft ripples and grains, made
      // with the city and disposed with it. null for every other city.
      sand(city) {
        if ((city.id !== 'cairo-giza' && city.id !== 'dubai-downtown') || typeof document === 'undefined') return null;
        const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n;
        const g = cv.getContext && cv.getContext('2d');
        if (!g) return null;
        const im = g.createImageData(n, n), Q = Math.PI * 2 / n;
        let s = 11;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          s = (s * 16807) % 2147483647;
          const ripple = Math.sin((y * 9 + 14 * Math.sin(x * Q * 2) + 7 * Math.sin(x * Q * 5 + 1)) * Q), patch = Math.sin(x * Q * 2 + 1.3) * Math.sin(y * Q * 2 + 0.4);
          const k = 1 + ripple * 0.045 + patch * 0.05 + (s / 2147483647 - 0.5) * 0.07, i = (y * n + x) * 4;
          im.data[i] = 214 * k; im.data[i + 1] = 176 * k; im.data[i + 2] = 118 * k; im.data[i + 3] = 255;
        }
        g.putImageData(im, 0, 0);
        const t = new THREE.CanvasTexture(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(330, 330); t.anisotropy = 4;
        return t;
      },

      build(city, parent) {
        this.mesh = null; this.mat = null;
        const spec = this.CITIES[city.id];
        if (!spec || typeof document === 'undefined') return;
        const cv = document.createElement('canvas');
        cv.width = RenderFX.tier === 'low' ? this.W / 2 : this.W; cv.height = this.PX;
        const g = cv.getContext && cv.getContext('2d');
        if (!g) return;
        g.translate(0, cv.height); g.scale(cv.width / (this.R * Math.PI * 2), -cv.height / this.H);
        this._paint(g, spec);
        const map = new THREE.CanvasTexture(cv);
        map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
        // The ring turns so that 180 degrees (the middle of the drawing's edge) faces the water.
        const water = city.waterSide === 'south' ? 0 : Math.PI;   // the angle of +z or -z on the ring
        this.mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, fog: false, side: THREE.BackSide,
          uniforms: { map: { value: map }, uHor: { value: new THREE.Color(0xcde5fb) }, uZen: { value: new THREE.Color(0x1d64d8) }, uSun: { value: new THREE.Color(0xffffff) }, uNight: { value: 0 }, uHaze: { value: 0 }, uTime: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2(1.0 - uv.x, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform sampler2D map; uniform vec3 uHor, uZen, uSun; uniform float uNight, uHaze, uTime; varying vec2 vUv;
            void main() {
              vec4 t = texture2D(map, vUv);
              if (t.a < 0.02) discard;
              float near = clamp((t.r - 0.157) / 0.843, 0.0, 1.0);
              vec3 dark = mix(uZen * 0.34, vec3(0.16, 0.2, 0.27), 0.45) * (1.0 - uNight * 0.45);
              vec3 c = mix(uHor, dark, 0.22 + near * 0.62);
              c = mix(c, uSun * mix(0.98, 0.42, uNight), t.b * (0.75 - near * 0.2));
              c = mix(c, uHor, smoothstep(0.24, 0.0, vUv.y) * 0.55);               // haze lies along the ground
              float wink = 0.8 + 0.2 * sin(uTime * 1.7 + floor(vUv.x * 900.0) * 2.4);
              c += mix(vec3(1.0, 0.72, 0.36), vec3(0.75, 0.88, 1.0), step(0.66, fract(floor(vUv.x * 420.0) * 0.618))) * t.g * uNight * wink * 1.25;
              gl_FragColor = vec4(c, t.a * (1.0 - uHaze));
            }`
        });
        const geo = new THREE.CylinderGeometry(this.R, this.R, this.H, 72, 1, true);
        geo.translate(0, this.H / 2 - 4, 0);
        const m = new THREE.Mesh(geo, this.mat);
        m.name = 'skyline'; m.frustumCulled = false; m.renderOrder = -9.5;   // over the sky, behind the clouds
        // u runs from +z round the ring; the drawing starts and ends (u = 0) at 180 degrees, the water.
        m.rotation.y = water;
        parent.add(m);
        this.mesh = m;
      },

      update(dt) {
        const m = this.mesh;
        if (!m || !m.parent || !skyMesh || !skyMesh.material.uniforms) return;
        const s = skyMesh.material.uniforms, u = this.mat.uniforms;
        // It follows the ride almost all the way: near enough to infinity, with a little parallax left.
        m.position.set(camera.position.x * 0.94, 0, camera.position.z * 0.94);
        u.uHor.value.copy(s.uHorizon.value); u.uZen.value.copy(s.uZenith.value); u.uSun.value.copy(s.uSunColor.value);
        u.uNight.value = LiveAtmosphere.night;
        u.uTime.value += dt;
        const f = RenderFX.liveScene() && RenderFX.liveScene().fog;
        u.uHaze.value = f && f.density ? Math.max(0, Math.min(1, (f.density - 0.0018) * 180)) : 0;   // a fog event swallows it
      }
    };

    const SkyShow = {
      SHELLS: 7, SPARKS: 140,
      // What a city puts in its night sky.
      CITIES: {
        'seoul-gwanghwamun': { drones: ['heart', 'star', 'ring'] }, 'busan-haeundae': { fireworks: 1, drones: ['gull', 'wave', 'heart'] },
        'tokyo-minato': { beams: [0x93c5fd, 0xf9a8d4] }, 'shanghai-bund': { fireworks: 1, beams: [0xfca5a5, 0xfde68a] },
        'paris-eiffel': { beams: [0xfff3c4, 0xfff3c4] }, 'london-westminster': { beams: [0xdbeafe] },
        'nyc-manhattan': { beams: [0xe0f2fe, 0xe0f2fe] }, 'rome-colosseum': {},
        'san-francisco-gg': { beams: [0xfed7aa] }, 'singapore-marina': { fireworks: 0.6, beams: [0x99f6e4, 0xc4b5fd], drones: ['star', 'ring', 'wave'] },
        'dubai-downtown': { fireworks: 0.6, beams: [0xfde68a, 0xffffff], drones: ['gull', 'star', 'ring'] }, 'cairo-giza': { beams: [0xfcd34d] },
        'cape-town': {}, 'rio-copacabana': { fireworks: 1 }, 'sydney-harbour': { fireworks: 1, beams: [0xbfdbfe] },
        'bonus-rings': {}, 'bonus-grandprix': { fireworks: 0.5 }, 'antarctica-final': { aurora: true }
      },
      spec: null, pts: null, beams: [], drones: null, aurora: null, t: 0, next: 0, cursor: 0, party: 0, booms: [],

      build(city, parent) {
        this.spec = this.CITIES[city.id] || null;
        this.pts = null; this.beams = []; this.drones = null; this.aurora = null; this.t = 0; this.next = 1.5; this.cursor = 0; this.party = 0; this.rise = 0; this.booms = [];
        if (!this.spec || RenderFX.tier === 'low') return;
        this._buildShells(parent);
        if (this.spec.beams) this._buildBeams(parent, this.spec.beams);
        if (this.spec.drones) this._buildDrones(parent, city, this.spec.drones);
        if (this.spec.aurora) this._buildAurora(parent);
      },

      // All shells share one Points object: a spark's flight is worked out on the GPU from when and where
      // its shell went off, so nothing is written while it burns.
      _buildShells(parent) {
        const N = this.SHELLS * this.SPARKS, g = new THREE.BufferGeometry();
        const dir = new Float32Array(N * 3), seed = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const k = i % this.SPARKS, y = 1 - 2 * (k + 0.5) / this.SPARKS, r = Math.sqrt(1 - y * y), a = k * 2.399963;
          dir.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); seed[i] = (k * 0.618) % 1;
        }
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
        g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
        g.setAttribute('aBorn', new THREE.BufferAttribute(new Float32Array(N).fill(-99), 1));
        g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N).fill(40), 1));
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uPow: { value: 1 } },
          vertexShader: `attribute vec3 aDir, color; attribute float aSeed, aBorn, aSize; uniform float uTime, uPx; varying vec3 vC; varying float vA;
            void main() {
              float t = uTime - aBorn, life = 1.9 + aSeed * 0.7, k = clamp(t / life, 0.0, 1.0);
              vec3 p = position + aDir * aSize * (1.0 - exp(-t * 2.6)) * (0.86 + 0.28 * aSeed);
              p.y -= 3.2 * t * t;
              vA = t < 0.0 || k >= 1.0 ? 0.0 : (1.0 - k * k) * (k > 0.55 ? 0.55 + 0.45 * sin(uTime * 31.0 + aSeed * 90.0) : 1.0);
              vC = mix(vec3(1.0), color, smoothstep(0.0, 0.16, k));
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_PointSize = vA <= 0.0 ? 0.0 : uPx * (3600.0 / -mv.z) * (1.0 - k * 0.45);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: 'uniform float uPow; varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vC * (0.7 + a) * uPow, a * vA); }'
        });
        const p = new THREE.Points(g, mat);
        p.frustumCulled = false; p.renderOrder = 3; p.name = 'fireworks';
        parent.add(p); this.pts = p;
      },
      PALETTE: [[0xff5d73, 0xffd166], [0x4cc9f0, 0xffffff], [0xb388ff, 0xff8ad8], [0x7ae582, 0xfff3b0], [0xffa94d, 0xffe066], [0xff6b6b, 0x74c0fc]],
      shell(x, y, z, size) {
        if (!this.pts) return;
        const n = this.SPARKS, o = (this.cursor++ % this.SHELLS) * n, A = this.pts.geometry.attributes;
        const pair = this.PALETTE[(Math.random() * this.PALETTE.length) | 0].map((h) => new THREE.Color(h));
        const two = Math.random() < 0.5;
        for (let i = o; i < o + n; i++) {
          const c = pair[two ? (i % 3 ? 0 : 1) : (A.aDir.array[i * 3 + 1] > 0 ? 0 : 1)];
          A.position.setXYZ(i, x, y, z); A.color.setXYZ(i, c.r, c.g, c.b); A.aBorn.setX(i, this.t); A.aSize.setX(i, size);
        }
        [A.position, A.color, A.aBorn, A.aSize].forEach((a) => { a.needsUpdate = true; });
        const d = Math.hypot(x - camera.position.x, z - camera.position.z);
        this.booms.push({ t: this.t + Math.min(1.1, d / 340), gain: Math.max(0.1, 0.46 * (1 - d / 700)), far: Math.max(1400, 9000 - d * 16), x, z });   // light first, then the bang
      },
      // A shell somewhere in the part of the sky the player is looking at.
      _launch() {
        const f = camera.getWorldDirection(this._v || (this._v = new THREE.Vector3())), a = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 1.1, d = 260 + Math.random() * 170;
        this.shell(camera.position.x + Math.sin(a) * d, 92 + Math.random() * 78, camera.position.z + Math.cos(a) * d, 46 + Math.random() * 32);
      },
      // The city celebrates (a monster beaten): fireworks at any hour, in every city.
      celebrate(sec) {
        this.party = Math.max(this.party, sec); this.next = 0;
        SfxBank.play('crowd_cheer', { gain: 0.5, delay: 3.2, rateVar: 0.03 }); SfxBank.play('fw_finale', { gain: 0.45, delay: 4.4, rateVar: 0.04 });   // as the wreck comes down
      },

      _buildBeams(parent, cols) {
        const g = new THREE.CylinderGeometry(15, 2.2, 340, 14, 1, true); g.translate(0, 170, 0);
        for (let i = 0; i < 4; i++) {
          const mat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
            uniforms: { uCol: { value: new THREE.Color(cols[i % cols.length]) }, uA: { value: 0 } },
            vertexShader: 'varying float vH, vF; void main(){ vH = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
            fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vH, vF; void main(){ gl_FragColor = vec4(uCol, uA * pow(1.0 - vH, 1.6) * smoothstep(0.0, 0.7, vF)); }'
          });
          const m = new THREE.Mesh(g, mat), a = 0.7 + i * 1.62;
          m.position.set(Math.sin(a) * 520, 0, Math.cos(a) * 520); m.userData.ph = i * 1.9; m.name = 'searchlight'; m.renderOrder = 2; m.frustumCulled = false;
          parent.add(m); this.beams.push(m);
        }
      },

      DRONES: 260,
      // The figures the drones fly, as points in a square from -1 to 1.
      _figure(kind) {
        const n = this.DRONES, out = [];
        const line = (P, m) => { let L = 0; const seg = []; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(l); L += l; } for (let k = 0; k < m; k++) { let s = (k + 0.5) / m * L, i = 0; while (i < seg.length - 1 && s > seg[i]) s -= seg[i++]; const u = s / seg[i]; out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u]); } };
        const curve = (f, m, a0 = 0, a1 = Math.PI * 2) => { for (let k = 0; k < m; k++) out.push(f(a0 + (a1 - a0) * (k + 0.5) / m)); };
        if (kind === 'heart') [1, 0.72, 0.42].forEach((s, i) => curve((a) => [s * Math.pow(Math.sin(a), 3), s * (0.8125 * Math.cos(a) - 0.3125 * Math.cos(2 * a) - 0.125 * Math.cos(3 * a) - 0.0625 * Math.cos(4 * a))], [130, 84, 46][i]));
        else if (kind === 'star') [1, 0.62].forEach((s, i) => { const P = []; for (let k = 0; k <= 10; k++) { const a = k / 10 * Math.PI * 2, r = s * (k % 2 ? 0.42 : 1); P.push([Math.sin(a) * r, Math.cos(a) * r]); } line(P, [170, 90][i]); });
        else if (kind === 'ring') { curve((a) => [Math.cos(a), Math.sin(a)], 110); curve((a) => [Math.cos(a) * 0.45, Math.sin(a)], 80); line([[-1, 0], [1, 0]], 30); line([[-0.85, 0.5], [0.85, 0.5]], 20); line([[-0.85, -0.5], [0.85, -0.5]], 20); }
        else if (kind === 'gull') { [0, 0.09].forEach((o) => { curve((a) => [-0.5 + Math.cos(a) * 0.5, o + Math.sin(a) * 0.42], 60, 0, Math.PI); curve((a) => [0.5 + Math.cos(a) * 0.5, o + Math.sin(a) * 0.42], 60, 0, Math.PI); }); curve((a) => [Math.cos(a) * 0.1, -0.05 + Math.sin(a) * 0.1], 20); }
        else [0.5, 0, -0.5].forEach((o, i) => curve((a) => [a, o + 0.16 * Math.sin(a * 6 + i)], [87, 87, 86][i], -1, 1));
        while (out.length < n) out.push(out[out.length % 40]);
        return out.slice(0, n);
      },
      _buildDrones(parent, city, kinds) {
        const n = this.DRONES, g = new THREE.BufferGeometry(), S = 80, side = city.waterSide === 'south' ? 1 : -1;
        const F = kinds.map((k) => this._figure(k)), cols = [0xff6b9d, 0x7ce7ff, 0xffe066], col = new Float32Array(n * 3);
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 5.2, map: this._dot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        m.frustumCulled = false; m.name = 'drones'; m.renderOrder = 2;
        parent.add(m);
        this.drones = { m, F, S, side, cols: cols.map((c) => new THREE.Color(c)), last: -1 };
      },
      _dot() {
        const c = document.createElement('canvas'); c.width = c.height = 32;
        const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 1, 16, 16, 16);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
        return new THREE.CanvasTexture(c);
      },
      _flyDrones(night) {
        const D = this.drones, HOLD = 7, MOVE = 3.2, k = this.t / (HOLD + MOVE), i = Math.floor(k), into = (k - i) * (HOLD + MOVE);
        D.m.visible = night > 0.3;
        if (!D.m.visible) return;
        const u = Math.max(0, (into - HOLD) / MOVE), e = u * u * (3 - 2 * u), A = D.F[i % D.F.length], B = D.F[(i + 1) % D.F.length], p = D.m.geometry.attributes.position;
        for (let j = 0; j < this.DRONES; j++) {
          const w = Math.sin(j * 12.9) * 0.5, out = Math.sin(u * Math.PI) * 14;
          p.setXYZ(j, (A[j][0] + (B[j][0] - A[j][0]) * e) * D.S + w * out, (A[j][1] + (B[j][1] - A[j][1]) * e) * D.S + Math.sin(this.t * 1.3 + j) * 0.5, Math.cos(j * 7.7) * out);
        }
        p.needsUpdate = true;
        const c = this._c || (this._c = new THREE.Color());
        c.copy(D.cols[i % 3]).lerp(D.cols[(i + 1) % 3], e);
        const ca = D.m.geometry.attributes.color;
        for (let j = 0; j < this.DRONES; j++) ca.setXYZ(j, c.r, c.g, c.b);
        ca.needsUpdate = true;
        D.m.position.set(camera.position.x * 0.8, 150, camera.position.z * 0.8 + D.side * 330);
        D.m.material.opacity = Math.min(1, (night - 0.3) * 3);
      },

      _buildAurora(parent) {
        const g = new THREE.PlaneGeometry(1, 1, 120, 1), pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const a = pos.getX(i) * Math.PI * 1.5, r = 900 + 130 * Math.sin(a * 3.1);
          pos.setXYZ(i, Math.sin(a) * r, 230 + (pos.getY(i) + 0.5) * 520, -Math.cos(a) * r);
        }
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { uTime: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: `uniform float uTime; varying vec2 vUv;
            void main() {
              float x = vUv.x * 46.0, t = uTime * 0.22;
              float fold = 0.5 + 0.5 * sin(x + 1.7 * sin(x * 0.31 + t * 2.0) + t * 3.0);
              float ray = 0.62 + 0.38 * sin(x * 5.3 + 2.0 * sin(x * 0.8 - t * 4.0));
              float band = smoothstep(0.0, 0.1, vUv.y) * pow(1.0 - vUv.y, 1.5) * (0.45 + 0.55 * sin(vUv.x * 9.0 + t) * sin(vUv.x * 9.0 + t));
              vec3 c = mix(vec3(0.16, 1.0, 0.56), vec3(0.62, 0.3, 1.0), smoothstep(0.12, 0.75, vUv.y));
              gl_FragColor = vec4(c, fold * ray * band * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * 1.25);
            }`
        });
        const m = new THREE.Mesh(g, mat);
        m.name = 'aurora'; m.frustumCulled = false; m.renderOrder = -9.2;
        parent.add(m); this.aurora = m;
      },

      update(dt) {
        if (!this.spec || !this.pts || !this.pts.parent) return;
        const on = RenderFX.tier !== 'low', night = LiveAtmosphere.night;   // a phone that drops a tier drops the show
        this.t += dt;
        this.pts.visible = on; this.beams.forEach((b) => { b.visible = on && night > 0.3; });
        if (this.drones) { if (on) this._flyDrones(night); else this.drones.m.visible = false; }
        if (this.aurora) { this.aurora.visible = on; this.aurora.material.uniforms.uTime.value = this.t; this.aurora.position.set(camera.position.x, 0, camera.position.z); }
        if (!on) return;
        const u = this.pts.material.uniforms;
        u.uTime.value = this.t; u.uPx.value = renderer.domElement.height / 720; u.uPow.value = 0.6 + 0.4 * Comfort.flash();
        this.beams.forEach((b) => {
          if (!b.visible) return;
          const s = this.t * 0.32 + b.userData.ph;
          b.rotation.set(0.42 * Math.sin(s), 0, 0.5 * Math.cos(s * 0.83));
          b.material.uniforms.uA.value = 0.3 * Math.min(1, (night - 0.3) * 2.5);
        });
        this.party = Math.max(0, this.party - dt);
        const rate = this.party > 0 ? 3.2 : (night > 0.3 ? (this.spec.fireworks || 0) * 0.34 : 0);
        if (this.rise && (this.rise -= dt) <= 0) { this.rise = 0; this._launch(); }
        if (rate > 0 && (this.next -= dt) <= 0) {
          this.next = (0.55 + Math.random() * 0.9) / rate;
          if (!this.rise && Math.random() < 0.4) { this.rise = 1.35; SfxBank.play('fw_launch', { gain: 0.16, rateVar: 0.12, pan: Math.random() - 0.5 }); }   // one you hear go up first
          else this._launch();
        }
        for (let i = this.booms.length - 1; i >= 0; i--) {
          const b = this.booms[i];
          if (this.t < b.t) continue;
          this.booms.splice(i, 1);
          const pan = SfxBank.hear(b.x, b.z).pan;
          SfxBank.play(SfxBank.pick('fw_burst', 4), { gain: b.gain, rate: 0.95, rateVar: 0.14, lowpass: b.far, pan });   // the air takes the top off a far one
          if (Math.random() < 0.35) SfxBank.play('fw_crackle', { gain: b.gain * 0.5, delay: 0.35, pan });
        }
      },
      // Run boundary: the party for the last win is over.
      reset() { this.party = 0; this.rise = 0; this.booms = []; }
    };
