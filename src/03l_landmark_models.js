    // =========================================================================
    // 3L. LANDMARK MODELS
    //     Sculpted landmark models (assets/landmarks/<city-id>__<landmark>.glb) replace the
    //     primitive landmark builds where a model exists. Each city's models load with the map
    //     and the ones no longer needed are released, like the monster bodies. Named parts move:
    //     wheel (observation wheels), hand_hour / hand_min (clock, local time), water (fountains),
    //     flame (torches), capsule and cabin (gondolas).
    // =========================================================================
    const LandmarkVault = {
      available: new Set([
        'busan-haeundae__gwangan-arch',
        'busan-haeundae__haeundae-beach',
        'busan-haeundae__lct-towers',
        'busan-haeundae__nurimaru',
        'busan-haeundae__sky-capsule',
        'cairo-giza__bab-zuweila-gate',
        'cairo-giza__great-pyramid',
        'cairo-giza__great-sphinx',
        'cairo-giza__khafre-pyramid',
        'cairo-giza__nile-felucca-pier',
        'cape-town__bo-kaap',
        'cape-town__cape-wheel',
        'cape-town__castle-of-good-hope',
        'cape-town__green-point-lighthouse',
        'cape-town__table-mountain',
        'dubai-downtown__ain-dubai-wheel',
        'dubai-downtown__burj-khalifa',
        'dubai-downtown__dubai-fountain',
        'dubai-downtown__museum-of-future',
        'dubai-downtown__royal-palm-gate',
        'london-westminster__big-ben',
        'london-westminster__london-eye',
        'london-westminster__piccadilly',
        'london-westminster__royal-fountain',
        'london-westminster__tower-bridge',
        'nyc-manhattan__brooklyn-pier',
        'nyc-manhattan__charging-bull',
        'nyc-manhattan__liberty-statue',
        'nyc-manhattan__one-world',
        'nyc-manhattan__times-square',
        'paris-eiffel__arc-de-triomphe',
        'paris-eiffel__eiffel-tower',
        'paris-eiffel__louvre-pyramid',
        'paris-eiffel__red-windmill',
        'paris-eiffel__seine-pier',
        'rio-copacabana__christ-redeemer',
        'rio-copacabana__copacabana-beach',
        'rio-copacabana__ipanema-point',
        'rio-copacabana__sambadrome-arch',
        'rio-copacabana__sugarloaf-cable',
        'rome-colosseum__colosseum',
        'rome-colosseum__pantheon',
        'rome-colosseum__roman-arch',
        'rome-colosseum__santangelo',
        'rome-colosseum__trevi-fountain',
        'san-francisco-gg__alcatraz',
        'san-francisco-gg__golden-gate',
        'san-francisco-gg__lombard-hill',
        'san-francisco-gg__palace-dome',
        'san-francisco-gg__pyramid-spire',
        'seoul-gwanghwamun__admiral-yi',
        'seoul-gwanghwamun__bosingak-bell',
        'seoul-gwanghwamun__bukchon-hanok',
        'seoul-gwanghwamun__gwanghwamun',
        'seoul-gwanghwamun__spring-tower',
        'shanghai-bund__nanjing-road',
        'shanghai-bund__oriental-pearl-tower',
        'shanghai-bund__shanghai-tower',
        'shanghai-bund__the-bund-facades',
        'shanghai-bund__yu-garden',
        'singapore-marina__helix-bridge',
        'singapore-marina__marina-bay-sands',
        'singapore-marina__merlion-park',
        'singapore-marina__singapore-flyer',
        'singapore-marina__supertree-grove',
        'sydney-harbour__bondi-surf-zone',
        'sydney-harbour__circular-quay',
        'sydney-harbour__harbour-bridge',
        'sydney-harbour__luna-park-wheel',
        'sydney-harbour__sydney-opera-house',
        'tokyo-minato__bay-deck',
        'tokyo-minato__neon-arcade',
        'tokyo-minato__odaiba-wheel',
        'tokyo-minato__tokyo-tower',
        'tokyo-minato__torii-gates'
      ]),
      // Cable-car lines (model space, metres) for cabins that ride a sloped cable between two peaks.
      TRACKS: {
        'rio-copacabana__sugarloaf-cable': [[-7.1, 51.0, -11.9], [13.4, 28.6, 15.6]]
      },
      templates: {},
      pending: {},
      _loader: null,
      slug(s) { return String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); },
      key(attr, city) { return city && attr ? city.id + '__' + this.slug(attr.nameEn || attr.name) : ''; },
      keysFor(city) { return ((city && city.attractions) || []).map((a) => this.key(a, city)).filter((k) => this.available.has(k)); },
      ensure(key, timeoutMs) {
        if (!this.available.has(key) || this.templates[key] || !THREE.GLTFLoader) return Promise.resolve();
        if (!this.pending[key]) {
          this.pending[key] = new Promise((resolve) => {
            if (!this._loader) this._loader = new THREE.GLTFLoader();
            try {
              this._loader.load('./assets/landmarks/' + key + '.glb', (gltf) => {
                try {
                  const sc = gltf && gltf.scene;
                  if (sc) {
                    sc.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material) o.material.envMapIntensity = 0.85; } });
                    this.templates[key] = sc;
                  }
                } catch (err) {}
                resolve();
              }, undefined, () => { delete this.pending[key]; resolve(); });
            } catch (err) { resolve(); }
          });
        }
        return Promise.race([this.pending[key], new Promise((r) => setTimeout(r, timeoutMs || 6000))]);
      },
      // Loads this city's models and releases the others (keeps memory flat on phones).
      ensureCity(city, timeoutMs) {
        const keys = this.keysFor(city), keep = new Set(keys);
        Object.keys(this.templates).forEach((k) => {
          if (keep.has(k)) return;
          this.templates[k].traverse((o) => {
            if (!o.isMesh) return;
            if (o.geometry) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => { if (!m) return; ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap'].forEach((t) => { if (m[t]) m[t].dispose(); }); m.dispose(); });
          });
          delete this.templates[k]; delete this.pending[k];
        });
        return Promise.all(keys.map((k) => this.ensure(k, timeoutMs)));
      },
      // Returns { group, anim } like CityAttractionFactory.buildAttraction, or null without a model.
      build(attr, city) {
        const key = this.key(attr, city), t = this.templates[key];
        if (!t) return null;
        const group = new THREE.Group();
        const model = t.clone(true);
        group.add(model);
        group.userData.landmarkModel = key;
        const find = (n) => model.getObjectByName(n);
        const spins = [], water = [], flames = [], movers = [];
        ['wheel'].forEach((n) => { const o = find(n); if (o) spins.push({ node: o, axis: 'x', speed: 0.22 }); });
        ['blades'].forEach((n) => { const o = find(n); if (o) spins.push({ node: o, axis: 'z', speed: 0.9 }); });   // windmill sails
        ['water'].forEach((n) => {
          const o = find(n);
          if (!o) return;
          // A high water jet (the Merlion spout) pulses in width so it stays attached to the mouth;
          // pools and low fountains pulse in height.
          const wb = new THREE.Box3().setFromObject(o);
          water.push({ node: o, sy: o.scale.y, sx: o.scale.x, jet: wb.max.y > 4, phase: Math.random() * 6 });
        });
        ['flame'].forEach((n) => { const o = find(n); if (o) flames.push({ node: o, s: o.scale.clone() }); });
        ['capsule', 'cabin'].forEach((n) => {
          const o = find(n);
          if (!o) return;
          // A cable car on a sloped line between two peaks rides that line (ends inset from the stations).
          const track = this.TRACKS[key];
          if (track) {
            const a = new THREE.Vector3().fromArray(track[0]), b = new THREE.Vector3().fromArray(track[1]);
            movers.push({ node: o, line: [a.clone().lerp(b, 0.15), a.clone().lerp(b, 0.85)], t: Math.random() });
            return;
          }
          // Travel along the gondola's own track: the longer horizontal side of the model's footprint.
          const box = new THREE.Box3().setFromObject(t), sz = new THREE.Vector3(); box.getSize(sz);
          const alongX = sz.x >= sz.z;
          movers.push({ node: o, base: o.position.clone(), axis: alongX ? 'x' : 'z', amp: (alongX ? sz.x : sz.z) * 0.28, t: Math.random() });
        });
        const hands = { h: find('hand_hour'), m: find('hand_min') };
        const handBase = { h: hands.h ? hands.h.rotation.z : 0, m: hands.m ? hands.m.rotation.z : 0 };
        const parts = spins.length + water.length + flames.length + movers.length + (hands.h || hands.m ? 1 : 0);
        const utc = (city && city.utcOffsetH) || 0;
        const anim = parts ? {
          type: 'glb',
          // Animated nodes are listed here so the static batcher leaves them movable.
          parts: [].concat(spins.map((s) => s.node), water.map((w) => w.node), flames.map((f) => f.node), movers.map((m) => m.node), [hands.h, hands.m].filter(Boolean)),
          tick(dt, now) {
            spins.forEach((s) => { if (s.axis === 'z') s.node.rotateZ(dt * s.speed); else s.node.rotateX(dt * s.speed); });   // about the part's own axle
            water.forEach((w) => {
              const k = Math.abs(Math.sin(now * 2.6 + w.phase));
              if (w.jet) w.node.scale.x = w.sx * (0.85 + 0.3 * k); else w.node.scale.y = w.sy * (0.82 + 0.22 * k);
            });
            flames.forEach((f) => { const k = 0.9 + 0.12 * Math.sin(now * 17) + 0.06 * Math.sin(now * 31); f.node.scale.set(f.s.x * k, f.s.y * (0.92 + 0.16 * Math.abs(Math.sin(now * 13))), f.s.z * k); });
            movers.forEach((m) => {
              m.t = (m.t + dt * 0.05) % 1;
              const u = Math.sin(m.t * Math.PI * 2);
              if (m.line) { m.node.position.copy(m.line[0]).lerp(m.line[1], 0.5 + 0.5 * u); return; }
              m.node.position.copy(m.base); m.node.position[m.axis] += u * m.amp;
            });
            if (hands.h || hands.m) {
              const d = new Date(Date.now() + utc * 3600000), mins = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
              if (hands.m) hands.m.rotation.z = handBase.m - ((mins % 60) / 60) * Math.PI * 2;
              if (hands.h) hands.h.rotation.z = handBase.h - ((mins % 720) / 720) * Math.PI * 2;
            }
          }
        } : null;
        return { group, anim, fromModel: true };
      }
    };

    // City vehicles (assets/vehicles/<city-id>__<vehicle>.glb) join the city-themed traffic: a black
    // cab in London, a yellow cab in New York, a tuk-tuk in Cairo. They load per city with the map,
    // fall back to the drawn traffic if a file is missing, and share geometry so they instance well.
    const VehicleVault = {
      CITY: {
        'seoul-gwanghwamun': ['orange-taxi'], 'busan-haeundae': ['city-bus'], 'tokyo-minato': ['black-taxi'],
        'shanghai-bund': ['electric-scooter'], 'paris-eiffel': ['hatchback'], 'london-westminster': ['black-cab', 'double-decker'],
        'nyc-manhattan': ['yellow-cab'], 'rome-colosseum': ['city-car', 'scooter'], 'san-francisco-gg': ['cable-tram'],
        'singapore-marina': ['electric-taxi'], 'dubai-downtown': ['luxury-suv'], 'cairo-giza': ['two-tone-taxi', 'tuk-tuk'],
        'cape-town': ['minibus'], 'rio-copacabana': ['striped-taxi'], 'sydney-harbour': ['ute']
      },
      // hitR, hitH, speed, label, soft, scale
      SPEC: {
        'city-bus': [2.6, 3.2, 12, '🚌', false, 1], 'double-decker': [2.6, 4.6, 12, '🚌', false, 1], 'cable-tram': [2.5, 3.4, 10, '🚋', false, 1],
        'minibus': [1.95, 2.4, 14, '🚐', false, 1.1], 'electric-scooter': [0.85, 1.9, 17, '🛵', true, 1.1], 'scooter': [0.85, 1.9, 17, '🛵', true, 1.1],
        'tuk-tuk': [1.2, 2.0, 13, '🛺', false, 1.1], 'luxury-suv': [1.75, 2.1, 16, '🚙', false, 1.12], 'city-car': [1.3, 1.9, 15, '🚗', false, 1.12]
      },
      templates: {}, pending: {}, _loader: null,
      keysFor(city) { return ((city && this.CITY[city.id]) || []).map((v) => city.id + '__' + v); },
      ensure(key, timeoutMs) {
        if (this.templates[key] || !THREE.GLTFLoader) return Promise.resolve();
        if (!this.pending[key]) {
          this.pending[key] = new Promise((resolve) => {
            if (!this._loader) this._loader = new THREE.GLTFLoader();
            try {
              this._loader.load('./assets/vehicles/' + key + '.glb', (gltf) => {
                if (gltf && gltf.scene) { gltf.scene.traverse((o) => { if (o.isMesh) o.castShadow = true; }); this.templates[key] = gltf.scene; }
                resolve();
              }, undefined, () => { delete this.pending[key]; resolve(); });
            } catch (err) { resolve(); }
          });
        }
        return Promise.race([this.pending[key], new Promise((r) => setTimeout(r, timeoutMs || 6000))]);
      },
      ensureCity(city, timeoutMs) {
        const keys = this.keysFor(city), keep = new Set(keys);
        Object.keys(this.templates).forEach((k) => {
          if (keep.has(k)) return;
          this.templates[k].traverse((o) => { if (o.isMesh) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } } });
          delete this.templates[k]; delete this.pending[k];
        });
        return Promise.all(keys.map((k) => this.ensure(k, timeoutMs)));
      },
      // About one car in four of the themed slots is a city vehicle, when its model is loaded.
      pick(city, i) {
        const keys = this.keysFor(city).filter((k) => this.templates[k]);
        if (!keys.length || i % 8 === 0 || i % 4 !== 2) return null;
        return 'astra:' + keys[(i >> 2) % keys.length];
      },
      build(key) {
        const t = this.templates[key];
        if (!t) return null;
        const name = key.split('__')[1];
        const sp = this.SPEC[name] || [1.65, 1.9, 15, /taxi|cab/.test(name) ? '🚕' : '🚗', false, 1.15];
        const g = new THREE.Group();
        const model = t.clone(true);
        model.scale.setScalar(sp[5]);
        g.add(model);
        const wheels = ['wheel_FL', 'wheel_FR', 'wheel_BL', 'wheel_BR'].map((n) => model.getObjectByName(n)).filter((o) => o && (o.isMesh || o.children.length));
        return { mesh: g, wheels, legs: [], hitR: sp[0], hitH: sp[1], soft: sp[4], speed: sp[2], label: sp[3], kind: 'astra_' + name };
      }
    };
