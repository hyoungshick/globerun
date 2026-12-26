    // =========================================================================
    // 8. CITY-DISTINCTIVE OPEN WORLD, VILLAIN RAMPAGE INTRO DEMO ACTORS,
    //    EVASIVE MONSTER BOSS AI & BALANCED COASTAL WATERFRONTS (BUSAN FIX!)
    // =========================================================================
    const world = {
      nodes: [],
      edges: [],
      spatialGrid: {},
      waterRects: [],
      waterMeshes: [],
      waterShaderMats: [],
      watercraft: [],
      animatedAttractions: [],
      boss: null,
      rampageVictims: [],
      placeSprites: [],
      destinations: [],
      gpsPathPoints: [],
      aiCars: [],
      aiBikes: [],
      aiPeds: [],
      trams: [],
      items: [],
      narrowGates: [],
      fordZones: [],
      startEdgeRef: null,
      asphaltMaterial: null
    };

    const GRID_CELL = 90;
    const WATER_BANK_M = 12;   // dry bank kept beside a land road that runs through water
    const WATER_FIELD_M = 48;  // metres per unit of the baked shore field (0.5 = waterline)
    function addEdgeToSpatialGrid(edgeIdx, e) {
      const minGx = Math.floor((Math.min(e.ax, e.bx) - 24) / GRID_CELL);
      const maxGx = Math.floor((Math.max(e.ax, e.bx) + 24) / GRID_CELL);
      const minGz = Math.floor((Math.min(e.az, e.bz) - 24) / GRID_CELL);
      const maxGz = Math.floor((Math.max(e.az, e.bz) + 24) / GRID_CELL);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const k = `${gx},${gz}`;
          if (!world.spatialGrid[k]) world.spatialGrid[k] = [];
          world.spatialGrid[k].push(edgeIdx);
        }
      }
    }

    // Some cities have their main river or coast to the east or west. The arena only models
    // water on the north/south side, so the real OSM map is rotated about the origin (city.mapRotDeg)
    // until that water lies to the north. Geometry stays true to the map, only the compass turns.
    let mapRotRad = 0;
    function projectLatLonMeters(lat, lon, lat0, lon0, noRot) {
      const cosLat = Math.cos(lat0 * Math.PI / 180);
      const x = (lon - lon0) * cosLat * 111320;
      const z = -(lat - lat0) * 110940;
      if (!mapRotRad || noRot) return { x, z };
      const c = Math.cos(mapRotRad), s = Math.sin(mapRotRad);
      return { x: x * c + z * s, z: -x * s + z * c };
    }

    // A bay cut into the coast (Busan's Haeundae): half an ellipse of sea reaching inland from the
    // shoreline. Metres inside its edge (negative outside it); null where the city has no bay or
    // the spot is on the open-sea side of the shoreline.
    function bayInner(x, z) {
      const B = world.bay;
      if (!B || (z - B.cz) * B.sgn > 0) return null;
      const u = (x - B.cx) / B.rx, v = (z - B.cz) / B.rz;
      return (1 - Math.sqrt(u * u + v * v)) * Math.min(B.rx, B.rz);
    }
    function inBay(x, z) { const b = bayInner(x, z); return b !== null && b > 0; }

    // Is there river or sea under this spot? Boxes are cached per city build.
    function isWaterAt(x, z) {
      const ms = world.waterMeshes || [];
      if (!isWaterAt._boxes || isWaterAt._n !== ms.length || isWaterAt._src !== ms[0]) {
        isWaterAt._boxes = ms.map((m) => new THREE.Box3().setFromObject(m));
        isWaterAt._n = ms.length; isWaterAt._src = ms[0];
      }
      if (!isWaterAt._boxes.some((bb) => x > bb.min.x && x < bb.max.x && z > bb.min.z && z < bb.max.z)) return false;
      const bi = bayInner(x, z);
      if (bi !== null && bi <= 0) return false;   // inland of the shoreline, outside the bay
      // A road drawn there means solid ground (or another deck), not open water.
      const es = world.edges || [], ns = world.nodes || [];
      for (let i = 0; i < es.length; i++) {
        const e = es[i], a = ns[e.a]; if (!a || !e.lenSq) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * e.dx + (z - a.z) * e.dz) / e.lenSq));
        const px = a.x + e.dx * t - x, pz = a.z + e.dz * t - z;
        if (px * px + pz * pz < (e.halfW + 2) * (e.halfW + 2)) return false;
      }
      return true;
    }

    function getEffectiveBossSpec(city) {
      if (city && city.boss) return city.boss;
      return {
        kind: 'bosozoku_gt',
        emoji: '🚘',
        name: `${(city && city.name) || '월드'} 팬텀 GT`,
        nameEn: `${(city && (city.nameEn || city.name)) || 'World'} Phantom GT`,
        primaryHex: 0xf43f5e,
        accentHex: 0xfacc15,
        baseMps: 30.5,
        spdPct: 90,
        armPct: 85
      };
    }

    function getEffectiveCityAttractions(city) {
      if (city && (city.isTutorial || city.circuit) && Array.isArray(city.attractions)) return city.attractions.slice();
      if (Array.isArray(city.attractions) && city.attractions.length >= 5) {
        return city.attractions.slice(0, 5);
      }
      const signZ = (city.waterSide === 'south') ? 1 : -1;
      const nm = city.nameEn || city.name;
      return [
        { kind: 'one_world_spire', icon: '🏙️', name: `${city.name} 타워`, nameEn: `${nm} Tower`, x: 92, z: -68 },
        { kind: 'rainbow_fountain', icon: '⛲', name: `${city.name} 분수`, nameEn: `${nm} Fountain`, x: -120, z: -45 },
        { kind: 'arc_de_triomphe', icon: '🏛️', name: `${city.name} 개선문`, nameEn: `${nm} Arch`, x: -145, z: 85 },
        { kind: 'ferris_wheel_ride', icon: '🎡', name: `${city.name} 관람차`, nameEn: `${nm} Wheel`, x: 120, z: signZ * 136 },
        { kind: 'hansando_lighthouse', icon: '⛵', name: `${city.name} 마리나`, nameEn: `${nm} Marina`, x: -90, z: signZ * 144 }
      ];
    }

    // Training ground: a closed countryside circuit with a straight through the middle, no buildings.
    function buildTrainingGroundBlueprint(kind) {
      const nodes = [], rawEdges = [];
      const add = (x, z) => { nodes.push({ id: nodes.length, x, z }); return nodes.length - 1; };
      if (kind === 'gp') {
        // Grand Prix: one closed racing line, wide, no crossings.
        const line = gpCenterline(), ids = line.map((p) => add(p.x, p.z));
        for (let i = 0; i < ids.length; i++) rawEdges.push({ a: ids[i], b: ids[(i + 1) % ids.length], halfW: GP_HALF_W, name: 'Grand Prix Circuit', isBridge: false, surface: 'asphalt', isNarrow: false });
        return { nodes, rawEdges, buildings: [] };
      }
      if (!kind) {
        // Tutorial: one very wide oval and an open field inside. Nothing crosses it, nothing to get lost in.
        const ids = [];
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
          ids.push(add(Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 260, Math.sign(sn) * Math.pow(Math.abs(sn), 0.6) * 170));
        }
        for (let i = 0; i < ids.length; i++) rawEdges.push({ a: ids[i], b: ids[(i + 1) % ids.length], halfW: 18, name: 'Training Oval', isBridge: false, surface: 'asphalt', isNarrow: false });
        return { nodes, rawEdges, buildings: [] };
      }
      if (kind === 'bonus') {
        // Titan escape: a closed grid of walled roads (5 x 5 junctions, 800 x 600 m) with two
        // diagonals. You cannot simply run off in one direction: you pick turns at junctions while
        // the Titan, which strides straight over the walls, cuts the corners.
        const cols = 5, rows = 5, sx = 200, sz = 150, grid = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) grid.push(add((c - 2) * sx, (r - 2) * sz));
        const at = (c, r) => grid[r * cols + c];
        const road = (a, b, name) => rawEdges.push({ a, b, halfW: 10.5, name, isBridge: false, surface: 'asphalt', isNarrow: false });
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) road(at(c, r), at(c + 1, r), r === 2 ? 'Start Straight' : 'Ice Run');
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows - 1; r++) road(at(c, r), at(c, r + 1), 'Ice Run');
        road(at(0, 0), at(1, 1), 'Ice Diagonal'); road(at(4, 4), at(3, 3), 'Ice Diagonal');
        return { nodes, rawEdges, buildings: [] };
      }
      const loop = [];
      // Tutorial loop; the final battle uses a wider circuit.
      const RX = kind === 'bonus' ? 420 : (kind === 'final' ? 330 : (kind === 'rings' ? 300 : 240)), RZ = kind === 'bonus' ? 290 : (kind === 'final' ? 240 : (kind === 'rings' ? 200 : 170)), N = kind ? 24 : 16;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        // Rounded rectangle (superellipse) so the long sides are true straights.
        const c = Math.cos(a), sn = Math.sin(a);
        const x = Math.sign(c) * Math.pow(Math.abs(c), 0.45) * RX, z = Math.sign(sn) * Math.pow(Math.abs(sn), 0.45) * RZ;
        loop.push(add(x, z));
      }
      for (let i = 0; i < N; i++) rawEdges.push({ a: loop[i], b: loop[(i + 1) % N], halfW: 9.6, name: 'Training Loop', isBridge: false, surface: 'asphalt', isNarrow: false });
      // Centre straight from the west to the east side through the origin (the start line).
      // The final duel is fought in the open ice inside the loop: no roads, signs or crossings there.
      if (kind === 'final') return { nodes, rawEdges, buildings: [] };
      const w = loop[N / 2], e = loop[0];
      const m1 = add(-80, 0), m2 = add(80, 0);
      [[w, m1], [m1, m2], [m2, e]].forEach(([a, b]) => rawEdges.push({ a, b, halfW: 9.6, name: 'Start Straight', isBridge: false, surface: 'asphalt', isNarrow: false }));
      if (kind) {
        // A north-south straight crossing the middle gives escape and flanking routes.
        const nN = loop[Math.round(N * 0.25)], sN = loop[Math.round(N * 0.75)];
        const c0 = add(0, 0);
        rawEdges.push({ a: nN, b: c0, halfW: 9.6, name: 'Cross Straight', isBridge: false, surface: 'asphalt', isNarrow: false });
        rawEdges.push({ a: c0, b: sN, halfW: 9.6, name: 'Cross Straight', isBridge: false, surface: 'asphalt', isNarrow: false });
        // Split the centre straight at the crossing.
        const i = rawEdges.findIndex((r) => r.a === m1 && r.b === m2);
        if (i >= 0) { rawEdges.splice(i, 1, { a: m1, b: c0, halfW: 9.6, name: 'Start Straight', isBridge: false, surface: 'asphalt', isNarrow: false }, { a: c0, b: m2, halfW: 9.6, name: 'Start Straight', isBridge: false, surface: 'asphalt', isNarrow: false }); }
      }
      return { nodes, rawEdges, buildings: [] };
    }

    function buildStructuredOpenWorldBlueprint(city, attractionsList) {
      const nodes = [], rawEdges = [], buildings = [];
      const cols = 7, rows = 7, spacing = 128;
      const startX = -((cols - 1) * spacing) * 0.5;
      const startZ = -((rows - 1) * spacing) * 0.5;

      const cityRoadNames = {
        'seoul-gwanghwamun': ['세종대로', '종로', '사직로', '율곡로', '청계천로'],
        'busan-haeundae': ['해운대해변로', '구남로', '마린시티대로', '달맞이길', '광안대교'],
        'shanghai-bund': ['Zhongshan Rd E1', 'Nanjing Rd', 'Fuzhou Rd', 'Bund Promenade', 'Waibaidu Br'],
        'cape-town': ['Strand St', 'Long St', 'Buitengracht', 'Dock Rd', 'Helen Suzman Blvd'],
        'tokyo-minato': ['Sakurada-dori', 'Shiba-dori', 'Roppongi-dori', 'Odaiba Bay'],
        'paris-eiffel': ['Champs-Élysées', 'Quai Branly', 'Rue de Rivoli', 'Pont d’Iéna'],
        'london-westminster': ['Whitehall', 'Westminster Br', 'Embankment', 'Piccadilly'],
        'nyc-manhattan': ['Broadway', 'Wall Street', 'West St', '5th Avenue'],
        'rome-colosseum': ['Via dei Fori', 'Via del Corso', 'Piazza di Trevi'],
        'san-francisco-gg': ['Golden Gate Br', 'Lombard St', 'Marina Blvd', 'Market St'],
      };
      const namePool = cityRoadNames[city.id] || ['Central Blvd', 'Riverside Dr', 'Landmark Ave'];
      const isRuralOrMountain = (city.regionType === 'countryside' || city.regionType === 'mountain_pass');

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const jitterX = (r === 3 || c === 3) ? 0 : (((r * 17 + c * 31) % 16) - 8);
          const jitterZ = (r === 3 || c === 3) ? 0 : (((r * 23 + c * 13) % 16) - 8);
          nodes.push({ id: r * cols + c, x: startX + c * spacing + jitterX, z: startZ + r * spacing + jitterZ });
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const isGravelH = isRuralOrMountain ? (r !== 3) : (r === 1 || r === 5);
          const isGravelV = isRuralOrMountain ? (c !== 3) : (c === 1);
          if (c < cols - 1) rawEdges.push({ a: idx, b: idx + 1, halfW: r === 3 ? 15.0 : 9.6, name: namePool[r % namePool.length], surface: isGravelH ? 'gravel' : 'asphalt', hasTramRail: Boolean(city.hasTram && r === 3) });
          if (r < rows - 1) rawEdges.push({ a: idx, b: idx + cols, halfW: c === 3 ? 15.0 : 9.6, name: namePool[(c + 3) % namePool.length], surface: isGravelV ? 'gravel' : 'asphalt', hasTramRail: Boolean(city.hasTram && c === 3) });
        }
      }
      // 4 Narrow Shortcut Alleys (`자전거만 통과할 수 있는 작은 길목`) + Grand Diagonal Boulevards!
      for (let k = 0; k < cols - 1; k++) {
        const isNarrowShortcut = (k === 1 || k === 2 || k === 4);
        rawEdges.push({
          a: k * cols + k,
          b: (k + 1) * cols + (k + 1),
          halfW: isNarrowShortcut ? 2.45 : 8.8,
          name: isNarrowShortcut ? 'Shortcut Alley' : namePool[0],
          surface: (isRuralOrMountain || k === 1) ? 'gravel' : 'asphalt',
          isNarrow: isNarrowShortcut
        });
      }

      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          if (city.waterSide !== 'south' && r === 0) continue;
          if (city.waterSide === 'south' && r === rows - 2) continue;
          if (r === 3 && c === 3) continue;
          const cx = startX + (c + 0.5) * spacing, cz = startZ + (r + 0.5) * spacing;
          const isOuterSuburban = (r === 0 || r === rows - 2 || c === 0 || c === cols - 2);
          for (let qx = -1; qx <= 1; qx += 2) {
            for (let qz = -1; qz <= 1; qz += 2) {
              if (r === c && qx === qz) continue;
              const bx = cx + qx * 31, bz = cz + qz * 31;
              if (attractionsList.some((at) => Math.hypot(bx - at.x, bz - at.z) < 42)) continue;
              const bw = 20 + ((r * 7 + c * 5) % 10), bd = 18 + ((r * 11 + c * 3) % 10);
              const isCore = Math.abs(r - 3) <= 1 && Math.abs(c - 3) <= 1;
              const bh = isCore ? (40 + ((r * 19 + c * 29 + qx * 7) % 46)) : (18 + ((r * 13 + c * 17) % 24));
              buildings.push({
                cx: bx, cz: bz, w: bw, d: bd, h: bh,
                suburban: isOuterSuburban && !isCore,
                seed: r * 13 + c * 7 + (qx > 0 ? 3 : 1) + (qz > 0 ? 5 : 0)
              });
            }
          }
        }
      }
      return { nodes, rawEdges, buildings };
    }

    function makePlaceLabelSprite(titleText, iconEmoji, borderHex) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 112;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(67, 35, 11, 0.92)';
      ctx.strokeStyle = borderHex || '#fbbf24';
      ctx.lineWidth = 7;
      const r = 36;
      ctx.beginPath();
      ctx.moveTo(24 + r, 12); ctx.lineTo(488 - r, 12);
      ctx.quadraticCurveTo(488, 12, 488, 12 + r);
      ctx.lineTo(488, 84 - r);
      ctx.quadraticCurveTo(488, 84, 488 - r, 84);
      ctx.lineTo(270, 84); ctx.lineTo(256, 104); ctx.lineTo(242, 84);
      ctx.lineTo(24 + r, 84);
      ctx.quadraticCurveTo(24, 84, 24, 84 - r);
      ctx.lineTo(24, 12 + r);
      ctx.quadraticCurveTo(24, 12, 24 + r, 12);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#fff8eb';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${iconEmoji || '🏛️'} ${titleText}`.slice(0, 20), 256, 49);

      const tex = new THREE.CanvasTexture(c);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.scale.set(25, 5.5, 1);
      sp.renderOrder = 20;
      return sp;
    }

    function makeHighwayGantryPortal(roadName, attrName, halfW) {
      const grp = new THREE.Group();
      const span = (halfW + 1.8) * 2;
      const clearH = 6.6;
      const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.68, roughness: 0.32 });

      [-span * 0.5, span * 0.5].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, clearH + 1.2, 10), steelMat);
        post.position.set(px, (clearH + 1.2) * 0.5, 0); post.castShadow = true; post.userData.solidProp = true;
        grp.add(post);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.36, 0.36), steelMat);
      beam.position.set(0, clearH + 0.7, 0);
      grp.add(beam);

      const c = document.createElement('canvas');
      c.width = 512; c.height = 160;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#047857'; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 496, 144);
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 36px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`⬆ ${roadName.slice(0, 12)}`, 256, 58);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`🏛️ ${attrName.slice(0, 14)} ➡`, 256, 118);

      const boardW = Math.min(span - 1.6, 9.6);
      const board = new THREE.Mesh(new THREE.BoxGeometry(boardW, 2.35, 0.20), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
      board.position.set(-0.6, clearH + 0.65, 0);
      grp.add(board);
      return grp;
    }

    // Real map data baked into assets/osm/ by tools/osm/bake_osm.mjs (OpenStreetMap, ODbL).
    // The game never queries a map service at runtime.
    async function fetchRealOsmOpenWorld(lat, lon, cityId) {
      if (cityId) {
        let timer;
        try {
          const ctrl = new AbortController();
          // Keep the deadline active until the map body is read, not just the headers.
          timer = setTimeout(() => ctrl.abort(), 7000);
          const res = await fetch(`./assets/osm/${cityId}.json`, { signal: ctrl.signal });
          if (res.ok) {
            const j = await res.json();
            // Baked files were already checked for enough road length; a few long roads are fine.
            if (j && Array.isArray(j.elements) && j.elements.length > 0) return j.elements;
          }
        } catch (err) {}
        finally { clearTimeout(timer); }
      }
      // All cities ship with baked map data; without it the city falls back to its built-in layout.
      return null;
    }

    // =========================================================================
    // 8B. VILLAIN RAMPAGE DEMO ACTORS + EVASIVE MONSTER BOSS AI!
    // =========================================================================
    function computeAdaptiveSkillMultiplier() {
      const tel = app.telemetry || {};
      const speedSkill = Math.min(1.15, Math.max(0.75, tel.avgSpeedRatio || 0.88));
      const hitBonus = Math.min(0.06, (tel.cleanHits || 0) * 0.02);
      const crashRelief = Math.min(0.10, (tel.crashesTaken || 0) * 0.035);
      return Math.max(0.90, Math.min(1.08, 0.97 + (speedSkill - 0.88) * 0.25 + hitBonus - crashRelief));
    }

    // Spawns dedicated Civilian Cars & Pedestrians right ahead of the Villain for the Stage-Start Rampage Cutscene!
    function spawnVillainRampageDemoActors(parentGroup, e) {
      InstanceMirror.retire('victims', (world.rampageVictims || []).map(v => v.mesh), PedFactory.shared());
      world.rampageVictims = [];
      if (!e || !world.boss) return;

      const ux = e.dx / Math.max(1, e.len), uz = e.dz / Math.max(1, e.len);
      const yaw = Math.atan2(ux, uz);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.5 });

      // 2 Victim Civilian Cars parked/cruising in Villain's path (`+14m` and `+28m` ahead of Boss)
      [14, 28].forEach((aheadM, idx) => {
        const cg = new THREE.Group();
        const col = idx === 0 ? 0x38bdf8 : 0xfbbf24;
        const bodyMat = makeGlossyMat(col);
        const low = new THREE.Mesh(makeDeformableBoxGeo(1.82, 0.55, 4.1, 5, 2, 7), bodyMat); low.position.y = 0.60;
        const cab = new THREE.Mesh(makeDeformableBoxGeo(1.52, 0.48, 1.9, 4, 2, 4), bodyMat); cab.position.set(0, 1.08, -0.1);
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.38, 1.7), glassMat); win.position.copy(cab.position);
        cg.add(low, cab, win);
        [[-0.9, 0.35, 1.25], [0.9, 0.35, 1.25], [-0.9, 0.35, -1.25], [0.9, 0.35, -1.25]].forEach(([wx, wy, wz]) => {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12).rotateZ(Math.PI / 2), wheelMat);
          wh.position.set(wx, wy, wz); cg.add(wh);
        });
        cg.userData = { deformMeshes: [low, cab], crumpleCount: 0 };
        const lat = (idx === 0 ? -1.1 : 1.2);
        const vx = world.boss.x + ux * aheadM + e.nx * lat;
        const vz = world.boss.z + uz * aheadM + e.nz * lat;
        cg.position.set(vx, 0.04, vz);
        cg.rotation.y = yaw + (idx === 0 ? 0.18 : -0.15);
        parentGroup.add(cg);
        world.rampageVictims.push({
          kind: 'car', mesh: cg, x: vx, y: 0.04, z: vz, colorHex: col,
          struck: false, vx: 0, vy: 0, vz: 0, spinX: 0, spinY: 0, spinZ: 0
        });
      });

      // 5 Crosswalk Pedestrians fleeing/sent tumbling as the Villain barrels through!
      for (let p = 0; p < 5; p++) {
        const built = PedFactory.build(p * 4 + 1), pg = built.mesh;
        const aheadM = 9 + p * 5.2;
        const lat = (p % 2 === 0 ? -1 : 1) * (1.8 + (p % 3) * 0.7);
        const px = world.boss.x + ux * aheadM + e.nx * lat;
        const pz = world.boss.z + uz * aheadM + e.nz * lat;
        pg.position.set(px, 0.05, pz);
        parentGroup.add(pg);
        world.rampageVictims.push({
          kind: 'ped', mesh: pg, rig: built.rig, phase: built.phase, speed: 3.6, v: 0, x: px, y: 0.05, z: pz, sideSign: (p % 2 === 0 ? -1 : 1),
          yaw: yaw + Math.PI + (p - 2) * 0.5,
          struck: false, vx: 0, vy: 0, vz: 0, spinX: 0, spinY: 0, spinZ: 0
        });
      }
    }

    // City-wide roaming for runaway monsters. The road graph from map data has many small
    // fragments and dead ends, and a monster that only looked one junction ahead could get stuck
    // shuttling inside one pocket (London: one 200 m road between two dead ends). BossNav keeps
    // monsters on the largest connected road network and gives them a far destination to run to,
    // so the chase moves across the city and the next turn is hard to predict.
    const BossNav = {
      comp: null, mainId: -1, dist: null, goal: -1, goalT: 0,
      _wide(e) { return e && !e.isNarrow; },
      build() {
        const N = world.nodes.length, comp = new Int32Array(N).fill(-1), size = [];
        let id = 0;
        for (let s = 0; s < N; s++) {
          if (comp[s] >= 0) continue;
          let len = 0; const st = [s]; comp[s] = id;
          while (st.length) {
            const n = st.pop(), nd = world.nodes[n]; if (!nd) continue;
            nd.adj.forEach((ei) => { const e = world.edges[ei]; if (!this._wide(e)) return; len += e.len * 0.5; const o = e.a === n ? e.b : e.a; if (comp[o] < 0) { comp[o] = id; st.push(o); } });
          }
          size.push(len); id++;
        }
        this.comp = comp; this.mainId = size.indexOf(Math.max(...size)); this.dist = null; this.goal = -1; this.goalT = 0;
      },
      inMain(e) { return !!(this.comp && e && this._wide(e) && this.comp[e.a] === this.mainId); },
      // The closest point on a road of the main network (any road if there is no network).
      nearestMain(x, z) {
        if (!this.comp) this.build();
        let best = null;
        for (let pass = 0; pass < 2 && !best; pass++) {
          world.edges.forEach((e, k) => {
            if (pass === 0 && !this.inMain(e)) return;
            let t = ((x - e.ax) * e.dx + (z - e.az) * e.dz) / e.lenSq; t = Math.max(0.02, Math.min(0.98, t));
            const d = Math.hypot(x - (e.ax + e.dx * t), z - (e.az + e.dz * t));
            if (!best || d < best.d) best = { k, t, d };
          });
        }
        return best;
      },
      // Shortest road distance from every node to the goal (Dijkstra on a small binary heap).
      //   Float64 on purpose: a Float32 array rounds the stored distance, the popped distance then
      //   reads as stale and the search stops after a few nodes, so most junctions had no route to
      //   the destination and the monster fell back to picking exits by eye (London: it shuttled
      //   in and out of dead-end stubs).
      _field(goal) {
        const N = world.nodes.length, d = new Float64Array(N).fill(Infinity), h = [[0, goal]]; d[goal] = 0;
        const push = (x) => { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
        const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
        while (h.length) {
          const [dd, n] = pop(); if (dd > d[n]) continue;
          world.nodes[n].adj.forEach((ei) => { const e = world.edges[ei]; if (!this._wide(e)) return; const o = e.a === n ? e.b : e.a, nd2 = dd + e.len; if (nd2 < d[o]) { d[o] = nd2; push([nd2, o]); } });
        }
        return d;
      },
      // A new destination: a main-network junction 220-700 m away, on the side away from the
      // player, picked at random among the good ones.
      pickGoal(b) {
        if (!this.comp) this.build();
        const cand = [];
        world.nodes.forEach((n, i) => {
          if (this.comp[i] !== this.mainId || n.adj.length < 3) return;
          const db = Math.hypot(n.x - b.x, n.z - b.z); if (db < 220 || db > 700) return;
          const away = ((n.x - b.x) * (b.x - app.px) + (n.z - b.z) * (b.z - app.pz)) / (db * Math.max(1, Math.hypot(b.x - app.px, b.z - app.pz)));
          if (away < -0.2) return;   // never run back through the player
          cand.push(i);
        });
        if (!cand.length) world.nodes.forEach((n, i) => { if (this.comp[i] === this.mainId && n.adj.length >= 2 && Math.hypot(n.x - b.x, n.z - b.z) > 150) cand.push(i); });
        if (!cand.length) { this.goal = -1; this.dist = null; return; }
        this.goal = cand[(Math.random() * cand.length) | 0];
        this.dist = this._field(this.goal);
        this.goalT = 9 + Math.random() * 7;
      },
      update(b, dt) {
        // Safety net: a monster that is somehow off the main network for 3 s (knocked there, or
        // put there by a move) steps back onto it and picks a new destination.
        const cur = world.edges[b.edgeIdx];
        this.offT = (cur && this.comp && !this.inMain(cur)) ? (this.offT || 0) + dt : 0;
        if (this.offT > 3) {
          this.offT = 0;
          const nm = this.nearestMain(b.x, b.z);
          if (nm && this.inMain(world.edges[nm.k])) {
            const e = world.edges[nm.k];
            b.edgeIdx = nm.k; b.t = nm.t; b.laneOffset = 0; b.latV = 0;
            b.dir = (Math.sin(b.yaw) * e.dx + Math.cos(b.yaw) * e.dz) >= 0 ? 1 : -1;
            this.goalT = 0;
          }
        }
        this.goalT -= dt;
        const g = world.nodes[this.goal];
        if (this.goal < 0 || !this.dist || this.goalT <= 0 || (g && Math.hypot(g.x - b.x, g.z - b.z) < 45)) this.pickGoal(b);
      },
      // Road distance still to run if the monster takes this exit (Infinity off the network).
      cost(farNode) { return this.dist ? this.dist[farNode] : Infinity; }
    };

    function spawnRunawayCityBoss(parentGroup, city, startEdge) {
      const spec = MonsterKit.decorateSpec(getEffectiveBossSpec(city));
      const bossMesh = CityBossFactory.buildBoss3D(spec);
      BossNav.build();
      const eIdx = Math.max(0, world.edges.indexOf(startEdge));
      const e = world.edges[eIdx] || world.edges[0];

      // Start Boss at t = 0.22 so Act 1 Villain Rampage drives forward to ~0.52 while smashing cars & pedestrians!
      const startT = 0.22;
      const bx = e ? (e.ax + e.dx * startT) : 0;
      const bz = e ? (e.az + e.dz * startT) : 24;
      const yaw = e ? Math.atan2(e.dx, e.dz) : 0;

      bossMesh.position.set(bx, 0.04, bz);
      bossMesh.rotation.y = yaw;
      parentGroup.add(bossMesh);

      world.boss = {
        spec,
        mesh: bossMesh,
        edgeIdx: eIdx,
        dir: 1,
        t: startT,
        x: bx,
        y: 0.04,
        z: bz,
        yaw,
        hp: Math.round(CHALLENGE_PROFILE.bossHp * StageDifficulty.current().bossHpMult * (spec.hpMult || 1) * MonsterKit.hpMult(spec)),
        maxHp: Math.round(CHALLENGE_PROFILE.bossHp * StageDifficulty.current().bossHpMult * (spec.hpMult || 1) * MonsterKit.hpMult(spec)),
        hitR: 4.35 * (spec.scaleMult || 1),
        baseMps: spec.baseMps || 30.5,
        curSpd: 0,
        aiState: 'CRUISE',
        dashTimer: 0,
        dashCooldown: CHALLENGE_PROFILE.dashInterval * 0.55,
        escapeSurgeTimer: 0,
        uturnTimer: 0,
        uturnStartYaw: yaw,
        uturnCooldown: CHALLENGE_PROFILE.uturnCooldown * 0.65,
        dodgeCooldown: 1.5,
        laneOffset: 0,
        targetLaneOffset: 0,
        knockVx: 0,
        knockVz: 0,
        stunTimer: 0,
        spinEffect: 0,
        transformLerp: 0,
        isTransformed: false,
        walkPhase: 0,
        weaponCooldown: 3.2,
        defeated: false,
        flyVy: 0
      };
      try { CrumpleEngine.prepare(bossMesh); } catch (e) {}   // dent tables built now, not on the first ram

      BossLife.attach(world.boss);
      spawnVillainRampageDemoActors(parentGroup, e);
    }

    function updateVillainRampageDemo(dt, nowSec) {
      const b = world.boss;
      if (!b || !b.mesh) return;
      updateVillainRampageDemoInner(b, dt, nowSec);
      BossLife.animate(b, dt, nowSec);
    }

    // The people on the crosswalk in the opening: they stare, turn and run for the kerb, and the ones the
    // monster is about to reach throw themselves aside (PedDodge).
    function fleeRampage(v, b, e, dt) {
      const d = Math.hypot(v.x - b.x, v.z - b.z), ox = e.nx * v.sideSign, oz = e.nz * v.sideSign;
      if (!v.struck && d < 4.8) { v.struck = true; b._stompT = 0.35; v.dodge = { t: 0, ox, oz }; FXPool.spawnGroundKick(v.x, 0.2, v.z, 3.2); }
      v.mesh.position.set(v.x, 0.05, v.z);
      if (v.dodge) { v.dodge.t += dt; if (PedDodge.pose(v)) return; v.x += v.dodgeX; v.z += v.dodgeZ; v.dodgeX = v.dodgeZ = 0; v.yaw = v.mesh.rotation.y; v.mesh.position.set(v.x, 0.05, v.z); }
      const lat = Math.abs((v.x - e.ax) * e.nx + (v.z - e.az) * e.nz), flee = v.struck || d < 19;
      const want = flee ? Math.atan2(ox * 1.3 + e.dx / Math.max(1, e.len) * 0.5, oz * 1.3 + e.dz / Math.max(1, e.len) * 0.5) : Math.atan2(b.x - v.x, b.z - v.z);
      const go = flee && lat < e.halfW + 3 ? v.speed : 0, dy = Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw));
      v.v += (go - v.v) * followK(4.5, dt); v.yaw += Math.max(-6 * dt, Math.min(6 * dt, dy * 6 * dt));
      v.x += Math.sin(v.yaw) * v.v * dt; v.z += Math.cos(v.yaw) * v.v * dt;
      v.mesh.position.set(v.x, 0.05, v.z); v.mesh.rotation.set(0, v.yaw, 0);
      const a = Math.atan2(b.x - v.x, b.z - v.z) - v.yaw; v.lookAt = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(a), Math.cos(a))));
      PedFactory.animate(v, dt);
    }

    function updateVillainRampageDemoInner(b, dt, nowSec) {
      const e = world.edges[b.edgeIdx];
      if (!e) return;

      // During Act 1 (`bossIntroElapsed < 2.75s`), Villain roars down the street smashing cars & scattering pedestrians!
      const act1 = app.introAct1Sec || 2.85;
      if (app.bossIntroElapsed < act1) {
        // Longer rampage (StageFlow): slower, with a short stomp pause after each smash.
        const long = act1 > 3.5;
        b._stompT = Math.max(0, (b._stompT || 0) - dt);
        const rampageSpd = long ? (b._stompT > 0 ? 2.5 : 10.5) : 17.5;
        b.t = Math.min(long ? 0.9 : 0.58, b.t + (rampageSpd * dt) / Math.max(15, e.len));
        const swerve = Math.sin(nowSec * 5.2) * 1.45; // Aggressive menacing swerve toward victims!
        b.x = e.ax + e.dx * b.t + e.nx * swerve;
        b.z = e.az + e.dz * b.t + e.nz * swerve;
        b.yaw = Math.atan2(e.dx, e.dz) + Math.cos(nowSec * 5.2) * 0.12;
        b.mesh.position.set(b.x, 0.04, b.z);
        b.mesh.rotation.y = b.yaw;
        b.mesh.userData.wheels.forEach((w) => { w.rotation.x += rampageSpd * dt * 2.5; });
        if (b.mesh.userData.nitroBlueMat) b.mesh.userData.nitroBlueMat.opacity = 0.92;
        if (Math.random() < 0.55) FXPool.spawnDriftPuff(b.x - Math.sin(b.yaw) * 2.6, 0.28, b.z - Math.cos(b.yaw) * 2.6, 0xf97316);

        // Check collisions between Rampaging Villain and Demo Cars / Pedestrians!
        world.rampageVictims.forEach((v) => {
          if (v.kind === 'ped') { fleeRampage(v, b, e, dt); return; }
          if (!v.struck) {
            const dist = Math.hypot(v.x - b.x, v.z - b.z);
            if (dist < 4.4) {
              v.struck = true;
              b._stompT = 0.35;
              const latSign = v.sideSign || (Math.random() > 0.5 ? 1 : -1);
              {
                CrumpleEngine.deformVehicle(v.mesh, b.x, b.z, 1.35, 0.85);
                FXPool.spawnMetalDebris(v.x, 1.2, v.z, v.colorHex, 0xfacc15, 14);
                FXPool.spawnBurst(v.x, 1.3, v.z, 0xfde047, 26);
                FXPool.spawnGroundKick(v.x, 0.25, v.z, 7.0);
                SoundStudio.playHeavyMetalCrash(1.1, false);
                v.vx = e.nx * latSign * 15 + Math.sin(b.yaw) * 12;
                v.vy = 12.5;
                v.vz = e.nz * latSign * 15 + Math.cos(b.yaw) * 12;
                v.spinX = 5.5; v.spinY = 9.5 * latSign; v.spinZ = 6.5;
              }
            }
          } else {
            v.vy -= 25.0 * dt;
            v.x += v.vx * dt;
            v.y = Math.max(0.08, v.y + v.vy * dt);
            v.z += v.vz * dt;
            if (v.y <= 0.09 && v.vy < 0) {
              v.vy = -v.vy * 0.35;
              v.vx *= 0.68; v.vz *= 0.68;
              v.spinX *= 0.6; v.spinZ *= 0.6;
            }
            v.mesh.position.set(v.x, v.y, v.z);
            v.mesh.rotation.x += v.spinX * dt;
            v.mesh.rotation.y += v.spinY * dt;
            v.mesh.rotation.z += v.spinZ * dt;
          }
        });
      } else {
        // Act 2 (after act 1): Villain idles menacingly up the street while Camera showcases YOUR Rider revving!
        b.mesh.userData.wheels.forEach((w) => { w.rotation.x += dt * 16; });
        if (b.life) b.life.anger = 1;
        world.rampageVictims.forEach((v) => {
          if (v.kind === 'ped') { fleeRampage(v, b, e, dt); return; }
          if (v.struck && v.y > 0.1) {
            v.vy -= 25.0 * dt;
            v.y = Math.max(0.08, v.y + v.vy * dt);
            v.mesh.position.y = v.y;
          }
        });
      }
    }

    // A unit glacier peak (radius 1, height 1, base at y 0): a 24-sided cone pushed into ridges and
    // gullies, white where it faces up and pale blue ice in the steep folds. Four shapes, made once.
    // ExtrudeGeometry's side walls take v = 1 - height, so a facade came out upside down and the
    // 6 m ground-floor strip used only its first sixth. This sets v from the height on the walls
    // (group 1; the caps keep theirs): 0 at the ground, 1 at `span` metres up.
    function wallUvFromHeight(g, span, clamp) {
      const uv = g.attributes.uv, pos = g.attributes.position, side = (g.groups || []).find((gr) => gr.materialIndex === 1);
      if (!uv || !side) return;
      for (let i = side.start; i < side.start + side.count; i++) {
        let v = pos.getZ(i) / span;
        if (clamp) v = Math.min(0.999, Math.max(0.001, v));
        uv.setY(i, v);
      }
      uv.needsUpdate = true;
    }

    const _glacierGeos = [];
    function glacierPeakGeo(v) {
      if (_glacierGeos[v]) return _glacierGeos[v];
      const g = new THREE.ConeGeometry(1, 1, 28, 10); g.translate(0, 0.5, 0);
      const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
      const sd = v * 1.37 + 0.4;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, z);
        if (r < 1e-4) { col.set([0.98, 0.99, 1.0], i * 3); continue; }
        const a = Math.atan2(z, x);
        const ridge = 0.16 * Math.sin(a * 5 + sd) + 0.09 * Math.sin(a * 11 + sd * 2.1) + 0.05 * Math.sin(a * 23 + y * 9);
        const k = 1 + ridge * (0.4 + y);
        const yy = y + 0.06 * Math.sin(a * 3 + sd) * (1 - y);
        pos.setXYZ(i, x * k, yy * (1 + 0.12 * Math.sin(sd * 3)), z * k);
        // snow where it faces up (the ridges, the top), ice in the folds
        const snow = Math.min(1, Math.max(0, 0.45 + ridge * 2.6 + y * 0.6));
        col.set([0.62 + 0.36 * snow, 0.78 + 0.21 * snow, 0.92 + 0.08 * snow], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return (_glacierGeos[v] = g);
    }
    function buildDistantHorizonPanorama(city, parentGroup) {
      const isMountain = city.regionType === 'mountain_pass';
      const isRural = city.regionType === 'countryside';
      const isDesert = city.id === 'cairo-giza' || city.id === 'dubai-downtown';
      const hillHex = isMountain ? 0x475569 : (isDesert ? 0xb45309 : (isRural ? 0x3f6212 : 0x1e3a5f));
      const hillMat = new THREE.MeshStandardMaterial({ color: hillHex, roughness: 0.88, fog: true });
      const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
      const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0f172a, roughness: 0.5 });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false });

      // 360° Horizon Ridges & Distant City Skyline Silhouette
      let glacierMat = null;
      const count = 40;
      const farLandmarks = getEffectiveCityAttractions(city).filter((a) => Math.hypot(a.x, a.z) > 450);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const dist = 590 + (i % 3) * 55;
        const hx = Math.cos(ang) * dist, hz = Math.sin(ang) * dist;
        // Keep the silhouette ring clear of landmarks placed out on the horizon.
        if (farLandmarks.some((a) => Math.hypot(a.x - hx, a.z - hz) < 130)) continue;
        if (!isRural && !isMountain && (i % 2 === 0 || city.horizon === 'skyline') && city.id !== 'cairo-giza') {
          const th = 55 + ((i * 29) % 95);
          const tw = 24 + (i % 4) * 8;
          const bldg = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), towerMat);
          bldg.position.set(hx, th * 0.5 - 2, hz);
          bldg.lookAt(0, th * 0.5, 0);
          bldg.userData.horizon = true;
          parentGroup.add(bldg);
          if (th > 95) {
            const bcn = new THREE.Mesh(new THREE.SphereGeometry(1.6, 6, 6), beaconMat);
            bcn.position.set(hx, th + 2, hz);
            bcn.userData.horizon = true;
            parentGroup.add(bcn);
          }
        } else {
          const mh = isMountain ? (135 + (i % 5) * 38) : (65 + (i % 4) * 26);
          const mr = isMountain ? 92 : 78;
          if (city.isFinal) {
            // Antarctica: rugged glacier peaks, snow on the tops and blue ice in the gullies.
            const pk = new THREE.Mesh(glacierPeakGeo(i % 4), glacierMat || (glacierMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
            pk.scale.set(mr * 1.25, mh * 0.9, mr * 1.25); pk.rotation.y = i * 1.7;
            pk.position.set(hx, -4, hz);
            pk.userData.horizon = true;
            parentGroup.add(pk);
            continue;
          }
          if (typeof HorizonView !== 'undefined' && HorizonView.CITIES[city.id]) continue;   // the painted skyline has this stage's own hills
          const pk = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 7), hillMat);
          pk.position.set(hx, mh * 0.46 - 4, hz);
          pk.userData.horizon = true;
          parentGroup.add(pk);
          if (isMountain || (i % 7 === 0 && !isDesert && !isRural)) {
            const cap = new THREE.Mesh(new THREE.ConeGeometry(mr * 0.38, mh * 0.38, 7), snowCapMat);
            cap.position.set(hx, mh * 0.78 - 4, hz);
            cap.userData.horizon = true;
            parentGroup.add(cap);
          }
        }
      }
    }

    // Catastrophic 3D Boss Disassembly Shatter Engine (`마지막 격파 시 산산조각 분해 폭발!`)!
    function shatterBossIntoPieces(b) {
      if (!b || !b.mesh || b.shatteredCompletely) return;
      b.shatteredCompletely = true;
      b.mesh.updateMatrixWorld(true);
      const centerW = new THREE.Vector3(b.x, Math.max(1.8, b.y + 2.2), b.z);

      // 1) Detach EVERY real 3D mesh from Boss chassis (wheels, legs, hull, cabin, wings, rotors, horns, turrets!)
      const chassisRoot = (b.mesh.userData && b.mesh.userData.chassis) ? b.mesh.userData.chassis : b.mesh;
      const realMeshes = [];
      chassisRoot.traverse((ch) => {
        if (ch.isMesh && ch.visible && !ch.userData.noShadow && realMeshes.length < 38) {
          realMeshes.push(ch);
        }
      });

      realMeshes.forEach((srcM, idx) => {
        const wPos = new THREE.Vector3();
        const wQuat = new THREE.Quaternion();
        const wScale = new THREE.Vector3();
        srcM.getWorldPosition(wPos);
        srcM.getWorldQuaternion(wQuat);
        srcM.getWorldScale(wScale);

        const piece = new THREE.Mesh(srcM.geometry, srcM.material);
        piece.position.copy(wPos);
        piece.quaternion.copy(wQuat);
        piece.scale.copy(wScale).multiplyScalar(0.92);
        cityWorldGroup.add(piece);

        let dirX = wPos.x - centerW.x, dirZ = wPos.z - centerW.z;
        const dLen = Math.hypot(dirX, dirZ);
        if (dLen < 0.25) {
          const randA = (idx / Math.max(1, realMeshes.length)) * Math.PI * 2;
          dirX = Math.cos(randA); dirZ = Math.sin(randA);
        } else {
          dirX /= dLen; dirZ /= dLen;
        }
        const outSpd = 17.5 + Math.random() * 25.0;
        const impFwdX = Math.sin(app.heading || 0) * 11.5;
        const impFwdZ = Math.cos(app.heading || 0) * 11.5;
        world.flyingArmorParts.push({
          mesh: piece, borrowed: cityResourceRefs([piece]),
          vx: dirX * outSpd + impFwdX + (Math.random() - 0.5) * 8,
          vy: 11.5 + Math.random() * 17.5,
          vz: dirZ * outSpd + impFwdZ + (Math.random() - 0.5) * 8,
          rx: (Math.random() - 0.5) * 18,
          ry: (Math.random() - 0.5) * 18,
          rz: (Math.random() - 0.5) * 18,
          smokeTrail: (idx % 3 === 0),
          life: 8.0
        });
      });

      // 2) Add 22 Jagged Molten-Rimmed Hull Shards & Glowing Core Chunks!
      const moltenMat = new THREE.MeshStandardMaterial({ color: b.spec.primaryHex || 0xfacc15, emissive: 0xf97316, emissiveIntensity: 0.65, metalness: 0.7, roughness: 0.25 });
      const glassShardMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, fog: false });
      for (let s = 0; s < 26; s++) {
        const isGlass = s >= 16;
        const shGeo = isGlass ? new THREE.TetrahedronGeometry(0.42 + Math.random() * 0.35, 0) : new THREE.OctahedronGeometry(0.55 + Math.random() * 0.65, 0);
        const shMesh = new THREE.Mesh(shGeo, isGlass ? glassShardMat : moltenMat);
        shMesh.scale.set(1.3, 0.55, 1.0);
        shMesh.position.set(centerW.x + (Math.random() - 0.5) * 2.5, centerW.y + (Math.random() - 0.5) * 1.8, centerW.z + (Math.random() - 0.5) * 2.5);
        cityWorldGroup.add(shMesh);
        const a = Math.random() * Math.PI * 2;
        const sp = 20 + Math.random() * 26;
        world.flyingArmorParts.push({
          mesh: shMesh, borrowed: [],
          vx: Math.cos(a) * sp,
          vy: 12 + Math.random() * 18,
          vz: Math.sin(a) * sp,
          rx: (Math.random() - 0.5) * 24,
          ry: (Math.random() - 0.5) * 24,
          rz: (Math.random() - 0.5) * 24,
          smokeTrail: !isGlass && (s % 2 === 0),
          life: 7.5
        });
      }

      // 3) Expanding 3D Golden-Crimson Fireball Sphere + Hide Intact Boss Body!
      const fbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const fbMesh = new THREE.Mesh(new THREE.SphereGeometry(2.2, 32, 22), fbMat);
      fbMesh.position.copy(centerW);
      cityWorldGroup.add(fbMesh);
      world.shatterFireballs.push({ mesh: fbMesh, mat: fbMat, age: 0, maxAge: 0.5 });

      b.mesh.visible = false;
      FXPool.spawnBurst(centerW.x, centerW.y, centerW.z, 0xfef08a, 85);
      FXPool.spawnBurst(centerW.x, centerW.y + 0.8, centerW.z, 0xff2a55, 65);
      FXPool.spawnGroundKick(centerW.x, 0.4, centerW.z, 24.0);
      FXPool.spawnGroundKick(centerW.x, 1.6, centerW.z, 18.0);
    }

    function detachBossArmorPanelsForHp(b, forceAll) {
      if (!b || !b.mesh || !b.mesh.userData || !Array.isArray(b.mesh.userData.detachablePanels)) return;
      const hpFrac = Math.max(0, b.hp / Math.max(1, b.maxHp));
      b.mesh.updateMatrixWorld(true);
      b.mesh.userData.detachablePanels.forEach((ap, idx) => {
        if (ap.detached) return;
        if (forceAll || hpFrac <= ap.hpThresh) {
          ap.detached = true;
          const wPos = new THREE.Vector3();
          let flyMesh;
          if (ap.virtual) {
            // A chunk of the sculpted skin: a rough box wearing the model's own texture.
            wPos.copy(ap.local); b.mesh.userData.chassis.localToWorld(wPos);
            const g = new THREE.DodecahedronGeometry(0.62, 0); g.scale(1.3, 0.75, 1.0);
            flyMesh = new THREE.Mesh(g, ap.mat || new THREE.MeshStandardMaterial({ color: b.mesh.userData.primaryHex || 0x888888 }));
            flyMesh.scale.setScalar(1.15);
            FXPool.spawnMetalDebris(wPos.x, wPos.y, wPos.z, b.mesh.userData.primaryHex, b.mesh.userData.accentHex, 14);
            FXPool.spawnGroundKick(wPos.x, Math.max(0.3, wPos.y - 1), wPos.z, 6);
          } else {
            ap.mesh.getWorldPosition(wPos);
            ap.mesh.visible = false;
            flyMesh = new THREE.Mesh(ap.mesh.geometry.clone(), ap.mesh.material);
            flyMesh.scale.setScalar(1.92);
          }
          flyMesh.position.copy(wPos);
          cityWorldGroup.add(flyMesh);
          // Thrown away from the player (never into the camera), fanning out to the sides.
          const awayA = Math.atan2(b.z - app.pz, b.x - app.px);
          const ang = awayA + (Math.random() - 0.5) * 2.2;
          const spdOut = 10 + Math.random() * 14;
          world.flyingArmorParts.push({
            mesh: flyMesh, borrowed: [].concat((ap.virtual ? ap.mat : ap.mesh.material) || []),
            vx: Math.cos(ang) * spdOut,
            vy: 9.5 + Math.random() * 8.5,
            vz: Math.sin(ang) * spdOut,
            rx: (Math.random() - 0.5) * 14,
            ry: (Math.random() - 0.5) * 14,
            rz: (Math.random() - 0.5) * 14,
            life: 6.5
          });
          FXPool.spawnBurst(wPos.x, wPos.y, wPos.z, 0xf97316, 18);
        }
      });
    }

    function spawnBossWeaponProjectile(b) {
      if (!b || !cityWorldGroup) return;
      const wKind = (b.spec && b.spec.weaponKind) || 'plasma';
      const colHex = wKind === 'cryo' ? 0x38bdf8 : (wKind === 'fire_arrow' ? 0xf97316 : (wKind === 'mine' ? 0xef4444 : 0xe879f9));
      const pGrp = new THREE.Group();
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.85, 1),
        new THREE.MeshBasicMaterial({ color: colHex, fog: false })
      );
      orb.position.y = 1.05;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.25, 0.12, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false })
      );
      halo.position.y = 1.05;
      const warnRing = new THREE.Mesh(
        new THREE.RingGeometry(1.45, 2.05, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      warnRing.position.y = 0.08;
      pGrp.add(orb, halo, warnRing);
      pGrp.userData = { orb, halo };

      const backX = -Math.sin(b.yaw), backZ = -Math.cos(b.yaw);
      const sx = b.x + backX * 4.2, sz = b.z + backZ * 4.2;
      pGrp.position.set(sx, b.y || 0.04, sz);
      cityWorldGroup.add(pGrp);

      // Aim generally backward along street with slight spread so player can clearly see & dodge it!
      const spread = (Math.random() - 0.5) * 0.26;
      const dirAng = Math.atan2(backX, backZ) + spread;
      const projSpd = wKind === 'mine' ? 4.5 : 14.5;
      world.bossProjectiles.push({
        mesh: pGrp,
        x: sx,
        z: sz,
        vx: Math.sin(dirAng) * projSpd,
        vz: Math.cos(dirAng) * projSpd,
        life: 4.8,
        active: true
      });
      SoundStudio.playBossWeaponFireSFX();
    }

    // All projectile terminal paths go through the same retirement (collision,
    // expiration and inactive cleanup), not separate remove/splice pairs.
    function retireBossProjectile(index) {
      const pr = world.bossProjectiles[index];
      if (!pr) return;
      pr.active = false;
      retireCityObjects([pr.mesh]);
      world.bossProjectiles.splice(index, 1);
    }

    function updateBossProjectilesAndFlyingArmor(dt) {
      if (Array.isArray(world.flyingArmorParts)) {
        const expired = [];
        for (let i = world.flyingArmorParts.length - 1; i >= 0; i--) {
          const fp = world.flyingArmorParts[i];
          fp.life -= dt;
          if (fp.life <= 0) {
            expired.push(fp);
            world.flyingArmorParts.splice(i, 1);
            continue;
          }
          fp.vy -= 24.0 * dt;
          fp.mesh.position.x += fp.vx * dt;
          fp.mesh.position.y += fp.vy * dt;
          fp.mesh.position.z += fp.vz * dt;
          fp.mesh.rotation.x += fp.rx * dt;
          fp.mesh.rotation.y += fp.ry * dt;
          fp.mesh.rotation.z += fp.rz * dt;
          if (fp.smokeTrail && Math.random() < 0.42) {
            FXPool.spawnDamageSmoke(fp.mesh.position.x, fp.mesh.position.y, fp.mesh.position.z, Math.random() > 0.35 ? 0x1e293b : 0xf97316);
          }
          if (fp.mesh.position.y < 0.25 && fp.vy < 0) {
            fp.mesh.position.y = 0.25;
            fp.vy = -fp.vy * 0.48;
            fp.vx *= 0.74;
            fp.vz *= 0.74;
            FXPool.spawnBurst(fp.mesh.position.x, 0.3, fp.mesh.position.z, 0xfde047, 7);
          }
        }
        // A batch of shards may share a new material. Keep it while any shard
        // still uses it; source-body resources are borrowed until city teardown.
        if (expired.length) retireCityObjects(expired.map(fp => fp.mesh), [
          ...expired.flatMap(fp => fp.borrowed || []),
          ...cityResourceRefs(world.flyingArmorParts.map(fp => fp.mesh))
        ]);
      }
      if (Array.isArray(world.shatterFireballs)) {
        for (let f = world.shatterFireballs.length - 1; f >= 0; f--) {
          const fb = world.shatterFireballs[f];
          fb.age += dt;
          const p = fb.age / fb.maxAge;
          if (p >= 1.0) {
            retireCityObjects([fb.mesh]);
            world.shatterFireballs.splice(f, 1);
            continue;
          }
          // A flash the racer rides out of, not a dome that swallows the ride for the rest of the shot.
          const sc = 1.0 + (1 - (1 - p) * (1 - p)) * 2.4;
          fb.mesh.scale.setScalar(sc);
          fb.mat.color.setHex(p < 0.35 ? 0xffffff : (p < 0.7 ? 0xfbbf24 : 0xef4444));
          fb.mat.opacity = (1.0 - p) * (1.0 - p) * 0.90;
        }
      }
      if (Array.isArray(world.bossProjectiles)) {
        for (let i = world.bossProjectiles.length - 1; i >= 0; i--) {
          const pr = world.bossProjectiles[i];
          pr.life -= dt;
          if (!pr.active || pr.life <= 0) {
            retireBossProjectile(i);
            continue;
          }
          pr.x += pr.vx * dt;
          pr.z += pr.vz * dt;
          pr.mesh.position.x = pr.x;
          pr.mesh.position.z = pr.z;
          pr.mesh.userData.orb.rotation.y += dt * 6.5;
          pr.mesh.userData.halo.rotation.x += dt * 7.5;
        }
      }
    }

    function updateRunawayBossAI(dt, nowSec) {
      updateBossProjectilesAndFlyingArmor(dt);
      const b = world.boss;
      if (!b || !b.mesh) return;
      const tDict = I18N[app.lang] || I18N.ko;
      const ud = b.mesh.userData;

      if (ud.bossArrow && !b.defeated) {
        ud.bossArrow.rotation.y += dt * 4.4;
        ud.bossArrow.position.y = 10.6 + Math.sin(nowSec * 6.5) * 0.95;
      }
      // (not under the final boss: the duel shows its own attacks)
      if (app.mode === 'driving' && !b.defeated && !(typeof FinalDuel !== 'undefined' && FinalDuel.b === b)) {
        b.trailClock = (b.trailClock || 0) - dt;
        if (b.trailClock <= 0) {
          b.trailClock = 0.22;
          FXPool.spawnGroundKick(b.x, 0.14, b.z, 4.8);
        }
      }

      if (b.defeated) {
        if (ud.bossArrow) ud.bossArrow.visible = false;
        if (ud.bossSkyPillar) ud.bossSkyPillar.visible = false;
        if (ud.bossSkyCore) ud.bossSkyCore.visible = false;
        if (ud.bossGroundRing) ud.bossGroundRing.visible = false;

        b.flyVy -= 19.5 * dt;
        const minDefeatY = b.bridgeRingOut ? -5.5 : 0.75;
        if (b.y + b.flyVy * dt <= minDefeatY && b.flyVy < -3.0 && !b.bridgeRingOut) {
          b.y = minDefeatY;
          b.flyVy = -b.flyVy * 0.36; // Heavy metallic ground bounce!
          FXPool.spawnBurst(b.x, 1.2, b.z, 0xf97316, 32);
          FXPool.spawnGroundKick(b.x, 0.25, b.z, 11.0);
        } else {
          b.y = Math.max(minDefeatY, b.y + b.flyVy * dt);
        }
        b.x += (b.knockVx || 0) * dt * 0.45;
        b.z += (b.knockVz || 0) * dt * 0.45;
        b.mesh.position.set(b.x, b.y, b.z);
        b.mesh.rotation.y += dt * 8.5;
        b.mesh.rotation.z += dt * 5.8;
        b.mesh.rotation.x += dt * 3.4;
        if (Math.random() < 0.75) {
          FXPool.spawnDamageSmoke(b.x + (Math.random() - 0.5) * 3, b.y + 1.8, b.z + (Math.random() - 0.5) * 3, 0x1e293b);
        }
        return;
      }

      if (app.mode === 'bossIntro') {
        updateVillainRampageDemo(dt, nowSec);
        return;
      }

      if (app.mode !== 'driving') return;
      MonsterKit.update(dt);
      if (PhysicsArena.halted()) return;
      // The final battle is a one-on-one duel with its own fight logic.
      if (b.spec && b.spec.isFinal && !b.practice) { FinalDuel.update(b, dt); return; }

      const edge = world.edges[b.edgeIdx];
      if (!edge) return;
      const prevX = b.x, prevZ = b.z;   // where the body was last frame (see "No teleports" below)
      // Hint once per bridge crossing: this is where a side ram can throw the monster into the river.
      if (edge.isBridge && !b.practice && (edge._waterSide !== undefined ? edge._waterSide : (edge._waterSide = isWaterAt(b.x + edge.nx * (edge.halfW + 8), b.z + edge.nz * (edge.halfW + 8)) || isWaterAt(b.x - edge.nx * (edge.halfW + 8), b.z - edge.nz * (edge.halfW + 8))))) {
        const ready = b.hp <= b.maxHp * 0.4;
        const key = b.edgeIdx + (ready ? ':ready' : ':early');
        if (b._bridgeHint !== key && Math.hypot(b.x - app.px, b.z - app.pz) < 70) {
          b._bridgeHint = key;
          FXPool.addFloatingText(ready
            ? (app.lang === 'en' ? '🌉 NOW! Ram it from the side into the river!' : '🌉 지금이야! 옆에서 받아 강물로 떨어뜨려!')
            : (app.lang === 'en' ? '🌉 On the bridge: a side ram slams it into the railing' : '🌉 다리 위! 옆에서 받으면 난간에 크게 부딪혀요'), '#38bdf8');
        }
      } else if (b._bridgeHint) b._bridgeHint = null;

      const diffCfg = CHALLENGE_PROFILE;
      const adaptiveMult = computeAdaptiveSkillMultiplier();
      const distToPlayer = Math.hypot(b.x - app.px, b.z - app.pz);
      const mountTopMps = MOUNTS[app.mountId].maxKmh * KMH_TO_MPS;

      const hpPct = b.hp / Math.max(1, b.maxHp);
      MonsterWounds.update(b, dt);

      if (!b.practice) BossLife.updateAI(b, dt, edge, distToPlayer);
      // Busan: twice a chase the shark runs round the bay (only the hippo can cut across).
      SeaRun.update(b, dt);
      // Assault monsters: a telegraphed head-on charge takes over movement while it runs.
      if (MonsterKit.updateCharge(b, dt, distToPlayer)) return;
      if (b.dashCooldown > 0) b.dashCooldown -= dt;
      if (b.uturnCooldown > 0) b.uturnCooldown -= dt;
      if (b.dodgeCooldown > 0) b.dodgeCooldown -= dt;
      if (b.evadeTimer > 0) b.evadeTimer = Math.max(0, b.evadeTimer - dt);

      const toPx = app.px - b.x, toPz = app.pz - b.z;
      const bFwdX = Math.sin(b.yaw), bFwdZ = Math.cos(b.yaw);
      const bRightX = Math.cos(b.yaw), bRightZ = -Math.sin(b.yaw);
      const playerBehindDot = -(toPx * bFwdX + toPz * bFwdZ) / Math.max(1, distToPlayer);
      const playerLatSide = (toPx * bRightX + toPz * bRightZ);
      const isPlayerChargingFast = Boolean(app.boostTimer > 0 || app.superDashTimer > 0 || app.hyperWarpTimer > 0 || app.speed > mountTopMps * 0.86);

      // 180° Handbrake U-Turn Evade (only when not already post-hit surging!)
      if (
        b.uturnTimer <= 0 &&
        b.stunTimer <= 0 &&
        (!b.escapeSurgeTimer || b.escapeSurgeTimer <= 0) &&
        b.uturnCooldown <= 0 &&
        distToPlayer < 18.0 &&
        playerBehindDot > 0.48 &&
        app.speed > mountTopMps * 0.75 &&
        b.t > 0.20 && b.t < 0.80
      ) {
        if (Math.random() < diffCfg.uturnChance) {
          b.aiState = 'UTURN';
          b.uturnTimer = 0.62;
          b.uturnStartYaw = b.yaw;
          b.dir *= -1;
          b.uturnCooldown = diffCfg.uturnCooldown;
          b.dashTimer = 0.85;
          b.targetLaneOffset = (playerLatSide >= 0 ? -1 : 1) * (edge.halfW * 0.65);
          SoundStudio.playTireScreechUTurn();
          FXPool.spawnGroundKick(b.x, 0.2, b.z, 6.5);
          FXPool.addFloatingText(tDict.bossUturn, '#fda4af');
        } else {
          b.uturnCooldown = 3.0;
        }
      }

      // Active Reactive Proximity Evasive Juke & Double-Feint Swerve (`몬스터카 회피 기동`)!
      const evadeDetectDist = isPlayerChargingFast ? 44.0 : 34.0;
      if (
        b.uturnTimer <= 0 &&
        b.stunTimer <= 0 &&
        b.dodgeCooldown <= 0 &&
        distToPlayer < evadeDetectDist &&
        playerBehindDot > 0.24 &&
        Math.abs(playerLatSide) < 4.8 &&
        app.speed > mountTopMps * 0.50
      ) {
        b.dodgeCooldown = isPlayerChargingFast ? 1.18 : Math.max(1.35, 2.35 - diffCfg.dodgeStrength * 0.85);
        // Choose sharpest open lane away from player; if already pinned near road edge, snap across center!
        let evadeDir = (playerLatSide >= 0) ? -1 : 1;
        if (Math.abs(b.laneOffset || 0) > edge.halfW * 0.52 && Math.sign(b.laneOffset) === evadeDir) {
          evadeDir *= -1;
        }
        b.evadeDir = evadeDir;
        b.evadeTimer = isPlayerChargingFast ? 1.05 : 0.92;
        b.evadeFeintArmed = (Math.random() < (hpPct <= 0.60 ? 0.52 : 0.36));
        b.evadeFeintFlipped = false;
        b.evadeTargetLane = evadeDir * edge.halfW * 0.82;
        b.targetLaneOffset = b.evadeTargetLane;
        FXPool.spawnDriftPuff(b.x, 0.38, b.z, 0xfef08a);
        FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x0f172a);
        if (distToPlayer < 28.0) {
          SoundStudio.playTireScreechUTurn();
          FXPool.addFloatingText(tDict.bossEvade || '💨 EVASIVE JUKE!', '#67e8f9');
          if (Math.random() < 0.45) SoundStudio.playMaleCommentary('boss_evade', false);
        }
      } else if (
        b.evadeTimer > 0.18 &&
        b.evadeTimer < 0.54 &&
        b.evadeFeintArmed &&
        !b.evadeFeintFlipped &&
        distToPlayer < 26.0 &&
        Math.abs(playerLatSide) < 2.9
      ) {
        // Double-Feint Counter-Swerve: player tracked the first juke, so snap across to the opposite side!
        b.evadeFeintFlipped = true;
        b.evadeDir = -(b.evadeDir || 1);
        b.evadeTargetLane = b.evadeDir * edge.halfW * 0.82;
        b.targetLaneOffset = b.evadeTargetLane;
        FXPool.spawnDriftPuff(b.x, 0.42, b.z, 0x38bdf8);
        FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x0f172a);
      }

      // Nitro Dash Surge
      if (
        b.uturnTimer <= 0 &&
        b.stunTimer <= 0 &&
        b.dashCooldown <= 0 &&
        distToPlayer < 56.0
      ) {
        b.aiState = 'NITRO_DASH';
        b.dashTimer = 1.45;
        b.dashCooldown = diffCfg.dashInterval / adaptiveMult;
        SoundStudio.playBossNitroSurge();
      }

      // Realistic 5-Pattern Boss Driving Cycle: CRUISE -> WEAVE -> NITRO_DASH -> TAUNT (Overheat Catch-up Window)!
      if (b.patternTimer === undefined) { b.pattern = 'CRUISE'; b.patternTimer = 3.6; }
      b.patternTimer -= dt;
      if (b.patternTimer <= 0 && b.uturnTimer <= 0 && b.stunTimer <= 0) {
        const cycle = ['CRUISE', 'WEAVE', 'NITRO_DASH', 'TAUNT'];
        const nextPat = cycle[(cycle.indexOf(b.pattern) + 1) % cycle.length];
        b.pattern = nextPat;
        b.patternTimer = nextPat === 'CRUISE' ? 3.8 : (nextPat === 'WEAVE' ? 2.9 : (nextPat === 'NITRO_DASH' ? 1.65 : 2.35));
        if (nextPat === 'WEAVE' && distToPlayer < 65) {
          SoundStudio.playMaleCommentary('boss_evade', false);
        } else if (nextPat === 'NITRO_DASH' && distToPlayer < 60) {
          b.dashTimer = 1.50;
          SoundStudio.playBossNitroSurge();
        }
      }

      let bossTrafficSlow = 1.0;
      if (b.uturnTimer <= 0 && b.stunTimer <= 0 && world.aiCars.length > 0) {
        for (let ci = 0; ci < world.aiCars.length; ci++) {
          const ac = world.aiCars[ci];
          const cdx = ac.mesh.position.x - b.x, cdz = ac.mesh.position.z - b.z;
          const cfwd = cdx * bFwdX + cdz * bFwdZ;
          if (cfwd > 1.5 && cfwd < 27.0) {
            const clat = cdx * bRightX + cdz * bRightZ;
            if (Math.abs(clat) < 3.0) {
              const steerSide = clat >= 0 ? -1 : 1;
              b.targetLaneOffset = steerSide * Math.min(edge.halfW * 0.70, 4.2);
              bossTrafficSlow = Math.min(bossTrafficSlow, cfwd < 11.0 ? 0.68 : 0.79);
              if (cfwd < 4.3 && Math.abs(clat) < 2.1 && ac.stunTimer <= 0) {
                ac.knockVx = bFwdX * 14 + bRightX * (clat >= 0 ? 10 : -10);
                ac.knockVy = 5.5;
                ac.knockVz = bFwdZ * 14 + bRightZ * (clat >= 0 ? 10 : -10);
                ac.spinVel = 8.0; ac.stunTimer = 1.4;
                bossTrafficSlow = Math.min(bossTrafficSlow, 0.62);
              }
            }
          }
        }
      }

      const bossRefMps = (158.0 * KMH_TO_MPS) * 0.18 + mountTopMps * 0.82;
      const patRatio = b.pattern === 'WEAVE' ? (diffCfg.weaveRatio || 0.86)
        : (b.pattern === 'TAUNT' ? (diffCfg.tauntRatio || 0.66) : (diffCfg.cruiseRatio || 0.82));
      const cornerBrakeMult = (b.t > 0.86 || b.t < 0.14) ? 0.76 : 1.0;
      let targetBossSpd = bossRefMps * patRatio * cornerBrakeMult * bossTrafficSlow * adaptiveMult;

      // Far ahead it eases off so you can find it again: gradually, never a sudden brake at some distance.
      if (distToPlayer > 58) targetBossSpd *= 1 - 0.52 * THREE.MathUtils.smoothstep(distToPlayer, 58, 112);
      else if (playerBehindDot < -0.30 && distToPlayer > 14) {
        targetBossSpd *= 1.18;
      }

      if (b.stunTimer > 0) {
        b.stunTimer -= dt;
        targetBossSpd *= 0.42;
      } else if (b.escapeSurgeTimer && b.escapeSurgeTimer > 0) {
        b.escapeSurgeTimer -= dt;
        targetBossSpd = bossRefMps * (diffCfg.postHitSurge || 1.14) * Math.max(0.84, bossTrafficSlow);
        if (b.dashTimer > 0) b.dashTimer = Math.max(0, b.dashTimer - dt);
      } else if (b.dashTimer > 0) {
        b.dashTimer -= dt;
        targetBossSpd = bossRefMps * 1.02 * bossTrafficSlow;
        if (b.dashTimer <= 0 && b.uturnTimer <= 0) b.aiState = 'CRUISE';
      }

      // PROGRESSIVE DAMAGE SLOWDOWN (`부서지면서 점차 속도도 느려진다`): 100% HP -> 1.00x, near-0% HP -> 0.74x (still dangerous to the wire!)
      const damageSpeedMult = 0.74 + 0.26 * Math.max(0, hpPct);
      const isPostHitEscape = Boolean(b.escapeSurgeTimer && b.escapeSurgeTimer > 0);
      const effDmgSlow = isPostHitEscape ? Math.max(0.85, damageSpeedMult) : damageSpeedMult;
      const bossHardCeiling = mountTopMps * (bossTrafficSlow < 0.95 ? 0.80 : (isPostHitEscape ? 1.16 : (b.dashTimer > 0 ? 1.01 : 0.94))) * effDmgSlow;
      targetBossSpd = Math.min(targetBossSpd * effDmgSlow, bossHardCeiling) * BossLife.speedMult(b, dt) * StageDifficulty.current().bossSpeedMult * MonsterKit.speedMult(b);
      if (b.practice) targetBossSpd *= 0.58;  // tutorial dummy: slow and catchable
      if (b.phaseSpeedMult) targetBossSpd *= b.phaseSpeedMult;  // final boss phases

      // 3D MECH TRANSFORMATION (`변신 모드`: Unfolds Gullwing Plasma Wings & Dorsal Cannon at <= 58% HP or Dash!)
      const wantsTransform = Boolean(!b.practice && b.spec && b.spec.canTransform !== false && (hpPct <= 0.58 || b.dashTimer > 0));
      if (wantsTransform && !b.isTransformed && hpPct <= 0.58) {
        b.isTransformed = true;
        SoundStudio.playBossTransformSFX();
        FXPool.spawnGroundKick(b.x, 1.8, b.z, 12.5);
        FXPool.addFloatingText(tDict.bossTransform || '🤖 MECH TRANSFORM!', '#f0abfc');
      }
      const targetTL = (wantsTransform || b.isTransformed) ? 1.0 : 0.0;
      b.transformLerp = (b.transformLerp || 0) + (targetTL - (b.transformLerp || 0)) * followK(4.2, dt);
      if (ud.transformLeft && ud.transformRight && ud.transformTop) {
        const tl = b.transformLerp;
        ud.transformLeft.rotation.z = 0.58 * tl;
        ud.transformLeft.position.y = 1.55 + 0.45 * tl;
        ud.transformRight.rotation.z = -0.58 * tl;
        ud.transformRight.position.y = 1.55 + 0.45 * tl;
        const scT = Math.max(0.01, tl);
        ud.transformTop.scale.setScalar(scT);
        if (ud.sculpted) {
          // Folded slab wings look pasted on over a sculpt: only the glowing core rises out of it.
          ud.transformLeft.visible = ud.transformRight.visible = false;
        }
        ud.transformTop.position.y = ud.sculpted ? (ud.sculptTop || 2.4) + 0.2 + 0.65 * tl : 1.75 + 0.65 * tl;
        ud.transformTop.rotation.y += dt * 3.5;
      }

      // CITY BOSS WEAPON FIRING (`무기 발사`: Fires dodgeable/jumpable energy orbs & mines!)
      if (!b.practice && b.spec && b.spec.weaponKind && b.stunTimer <= 0 && distToPlayer < 82.0 && distToPlayer > 10.5) {
        b.weaponCooldown = (b.weaponCooldown === undefined ? 2.6 : b.weaponCooldown) - dt;
        // Wind-up tell so a dodge can be timed: a bright ring and a rising chirp 0.4 s before the shot.
        if (b.weaponCooldown <= 0.4 && !b._tell) {
          b._tell = true;
          FXPool.spawnGroundKick(b.x, 2.2, b.z, 4.5);
          FXPool.spawnBurst(b.x, 3.0, b.z, 0xfde047, 10);
          if (typeof SfxBank !== 'undefined') SfxBank.play('forcefield_0', { gain: 0.22, rate: 2.6 });
        }
        if (b.weaponCooldown <= 0) {
          b._tell = false;
          b.weaponCooldown = (b.isTransformed ? 3.1 : 4.1) * StageDifficulty.current().weaponCdMult * (b.phaseWeaponMult || 1) * MonsterKit.weaponCdMult(b.spec);
          // Monsters with a special attack (bubble, sonic, banana, oil) use it every other shot.
          b._shotN = (b._shotN || 0) + 1;
          if (!(b._shotN % 2 === 0 && MonsterKit.fireSpecial(b))) spawnBossWeaponProjectile(b);
        }
      }

      if (b.uturnTimer > 0) {
        b.uturnTimer -= dt;
        targetBossSpd *= 0.50;
        FXPool.spawnDriftPuff(b.x, 0.3, b.z, 0xf8fafc);
        FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x0f172a);
        if (b.uturnTimer <= 0) b.aiState = b.dashTimer > 0 ? 'NITRO_DASH' : 'CRUISE';
      }

      // Smooth physical Boss acceleration/braking inertia (never robotic instant jumps!)
      // Acceleration-limited speed (a real vehicle cannot jump from cruise to surge instantly):
      // up to 7.5 m/s^2 (11 with nitro or post-hit surge), braking up to 15 m/s^2.
      {
        const cur = (b.curSpd === undefined) ? targetBossSpd : b.curSpd;
        const surging = (b.dashTimer > 0) || (b.escapeSurgeTimer > 0);
        const aUp = (surging ? 11 : 7.5) * dt, aDown = 15 * dt;
        const dv = targetBossSpd - cur;
        b.curSpd = cur + Math.max(-aDown, Math.min(aUp, dv));
      }
      if (!b.practice) BossNav.update(b, dt);
      b.t += ((b.curSpd * dt) / Math.max(10, edge.len)) * b.dir;

      if (b.t > 1 || b.t < 0) {
        const atNodeIdx = b.t > 1 ? edge.b : edge.a;
        const nd = world.nodes[atNodeIdx];
        if (nd && nd.adj.length > 0) {
          // Boss is too wide to enter `isNarrow` shortcut alleys!
          const wideAdj = nd.adj.filter((ei) => !world.edges[ei].isNarrow);
          const pool = wideAdj.length > 0 ? wideAdj : nd.adj;
          const candidates = pool.length > 1 ? pool.filter((ei) => ei !== b.edgeIdx) : pool;
          let bestEi = candidates[0], bestScore = -Infinity;
          const pFwdX = Math.sin(app.heading), pFwdZ = Math.cos(app.heading);
          candidates.forEach((ei) => {
            const ce = world.edges[ei];
            const farNode = world.nodes[ce.a === atNodeIdx ? ce.b : ce.a];
            if (!farNode) return;
            const dPlayer = Math.hypot(farNode.x - app.px, farNode.z - app.pz);
            const edgeDirX = (farNode.x - nd.x) / Math.max(1, ce.len);
            const edgeDirZ = (farNode.z - nd.z) / Math.max(1, ce.len);
            const turnSharpness = distToPlayer < 35 ? (1.0 - Math.abs(edgeDirX * pFwdX + edgeDirZ * pFwdZ)) * 24 : 0;
            let score = dPlayer * 0.8 + turnSharpness + Math.random() * 28;
            // Head for the current destination across the city; a road that leads toward the
            // player is still avoided, and off-network pockets and dead ends are never entered.
            const rc = BossNav.cost(ce.a === atNodeIdx ? ce.b : ce.a);
            if (BossNav.dist && isFinite(BossNav.cost(atNodeIdx))) score = isFinite(rc) ? -rc + Math.min(dPlayer, 60) * 1.2 + turnSharpness + Math.random() * 12 : -1e6;
            if (b.practice) score = dPlayer * 0.8 + Math.random() * 28;
            if (score > bestScore) { bestScore = score; bestEi = ei; }
          });
          const nextEdge = world.edges[bestEi];
          b.edgeIdx = bestEi;
          if (nextEdge.a === atNodeIdx) { b.dir = 1; b.t = 0.01; }
          else { b.dir = -1; b.t = 0.99; }
          // Re-express the lateral offset on the new road so the body does not jump sideways
          // at the junction (the old lane offset was measured against the previous road's normal).
          const px0 = b.x - (b.knockDispX || 0), pz0 = b.z - (b.knockDispZ || 0);
          const cx0 = nextEdge.ax + nextEdge.dx * b.t, cz0 = nextEdge.az + nextEdge.dz * b.t;
          b.laneOffset = Math.max(-nextEdge.halfW * 0.84, Math.min(nextEdge.halfW * 0.84, (px0 - cx0) * nextEdge.nx + (pz0 - cz0) * nextEdge.nz));
          b.latV = 0;
        } else {
          b.dir *= -1;
          b.t = Math.max(0, Math.min(1, b.t));
        }
      }

      const curE = world.edges[b.edgeIdx] || edge;
      const prevLaneOff = b.laneOffset || 0;
      // Lateral motion is a tyre-limited second-order system: the monster steers toward a target
      // lane, but its sideways speed is capped by its forward speed (slip angle) and its sideways
      // acceleration by grip, so dodges and weaves are quick but physically possible.
      let laneGoal;
      if (b.evadeTimer > 0) {
        laneGoal = Math.max(-curE.halfW * 0.84, Math.min(curE.halfW * 0.84, b.evadeTargetLane || b.targetLaneOffset));
        if (Math.random() < 0.4) {
          FXPool.spawnDriftPuff(b.x, 0.28, b.z, 0xe2e8f0);
          FXPool.spawnSkidMark(b.x, b.z, b.yaw, 0x111827);
        }
      } else {
        const weaveAmp = b.pattern === 'WEAVE' ? curE.halfW * 0.45 : (distToPlayer < 45 ? curE.halfW * 0.22 : 0.8);
        const weaveTarget = Math.sin(nowSec * (b.pattern === 'WEAVE' ? 1.7 : 1.1)) * weaveAmp;
        laneGoal = Math.max(-curE.halfW * 0.80, Math.min(curE.halfW * 0.80, b.targetLaneOffset * 0.82 + weaveTarget * 0.58));
        b.targetLaneOffset *= Math.pow(0.28, dt);
      }
      {
        const fwd = Math.abs(b.curSpd || 0);
        const maxLatV = Math.max(2.2, fwd * 0.30);
        const aLat = (b.evadeTimer > 0 ? 10.5 : 6.5) * dt;
        const wantV = Math.max(-maxLatV, Math.min(maxLatV, (laneGoal - b.laneOffset) * 2.6));
        b.latV = (b.latV || 0) + Math.max(-aLat, Math.min(aLat, wantV - (b.latV || 0)));
        b.laneOffset += b.latV * dt;
        const lim = curE.halfW * 0.86;
        if (Math.abs(b.laneOffset) > lim) { b.laneOffset = Math.sign(b.laneOffset) * lim; b.latV *= -0.2; }
      }
      const bossLatVel = (b.laneOffset - prevLaneOff) / Math.max(0.008, dt);
      b.evadeLatVel = (b.evadeLatVel || 0) + (bossLatVel - (b.evadeLatVel || 0)) * followK(13, dt);

      if (b.wallSlamArmed && b.wallSlamArmed > 0) b.wallSlamArmed -= dt;
      b.knockDispX = (b.knockDispX || 0) + b.knockVx * dt;
      b.knockDispZ = (b.knockDispZ || 0) + b.knockVz * dt;
      b.knockDispX *= Math.pow(0.08, dt);
      b.knockDispZ *= Math.pow(0.08, dt);
      b.knockVx *= Math.pow(0.04, dt);
      b.knockVz *= Math.pow(0.04, dt);

      b.x = curE.ax + curE.dx * b.t + curE.nx * b.laneOffset + b.knockDispX;
      b.z = curE.az + curE.dz * b.t + curE.nz * b.laneOffset + b.knockDispZ;
      b.y = curE.isBridge ? 0.26 : 0.04;
      // No teleports. The road position above jumps when the lane offset is re-expressed on the
      // next road at a junction, when it is clamped to a narrower road, when a wall slam cuts the
      // knock-back short, or when a move ends: the body slid 3 to 14 m in a single frame, which
      // read as a jump. The body now keeps a correction that takes up the jump and fades in about
      // 0.3 s, and it never moves further in a frame than its speed, a hard swerve and the
      // knock-back allow.
      {
        const fade = Math.pow(0.002, dt);
        b.corrX = (b.corrX || 0) * fade; b.corrZ = (b.corrZ || 0) * fade;
        let cx = b.x + b.corrX, cz = b.z + b.corrZ;
        const sx = cx - prevX, sz = cz - prevZ, step = Math.hypot(sx, sz);
        const allow = (Math.abs(b.curSpd || 0) * 1.25 + 16 + Math.hypot(b.knockVx || 0, b.knockVz || 0)) * dt + 0.15;
        if (step > 30) { b.corrX = b.corrZ = 0; }          // a deliberate placement, not a glitch
        else if (step > allow) {
          const k = allow / step;
          cx = prevX + sx * k; cz = prevZ + sz * k;
          b.corrX = cx - b.x; b.corrZ = cz - b.z;
        }
        if (Math.hypot(b.corrX, b.corrZ) > 0.01) { b.x += b.corrX; b.z += b.corrZ; } else { b.corrX = b.corrZ = 0; }
      }

      // TACTICAL STRATEGY #2: BUILDING WALL-SLAM BONUS DAMAGE (`박치기로 건물에 부딪치게 해 추가 데미지!`)!
      if (b.wallSlamArmed > 0 && (Math.hypot(b.knockVx, b.knockVz) > 4.5 || Math.abs(b.laneOffset) + Math.hypot(b.knockDispX, b.knockDispZ) > curE.halfW + 0.8)) {
        const bgx = Math.floor(b.x / 75), bgz = Math.floor(b.z / 75);
        let hitWall = false;
        for (let ox = -1; ox <= 1 && !hitWall; ox++) {
          for (let oz = -1; oz <= 1 && !hitWall; oz++) {
            const blist = PhysicsArena.buildingGrid[`${bgx + ox},${bgz + oz}`];
            if (!blist) continue;
            for (let k = 0; k < blist.length; k++) {
              const bld = PhysicsArena.buildings[blist[k]];
              if (PhysicsArena.bldOverlap(bld, b.x, b.z, 3.2)) {
                hitWall = true;
                break;
              }
            }
          }
        }
        // Also award Wall-Slam if slammed violently past sidewalk curb into building line (`> halfW + 2.6m`)!
        if (!hitWall && !curE.isBridge && Math.hypot(b.knockDispX, b.knockDispZ) > 3.2 && Math.abs(b.laneOffset) > curE.halfW * 0.55) {
          hitWall = true;
        }
        if (hitWall) {
          b.wallSlamArmed = 0;
          b.knockVx = 0; b.knockVz = 0; b.knockDispX *= 0.3; b.knockDispZ *= 0.3;
          const bonus = Math.round((CHALLENGE_PROFILE.wallSlamBonus || 28) * PaceDirector.damageMult(b) * ((app.mountId === 'hippo' && Parts.core('hippo') >= 2) ? 2 : 1));
          b.hp = Math.max(0, b.hp - bonus);
          b.stunTimer = 0.92;
          detachBossArmorPanelsForHp(b, false);
          {   // the side that met the wall caves in
            const kd = Math.hypot(b.knockDispX, b.knockDispZ) || 1, wx = b.knockDispX / kd, wz = b.knockDispZ / kd, wr = BossLife.contactR(b, b.x + wx * 9, b.z + wz * 9) - 0.5;
            CrumpleEngine.deformVehicle(b.mesh, b.x + wx * wr, b.z + wz * wr, 2.0, 1.0 - b.hp / Math.max(1, b.maxHp), { x: -wx, z: -wz });
            ImpactFeel.bump(b, b.x + wx * wr, b.z + wz * wr, -wx, -wz, 1.3);
          }
          FXPool.spawnMetalDebris(b.x, 1.5, b.z, 0xfacc15, 0xf97316, 18);
          FXPool.spawnGroundKick(b.x, 0.3, b.z, 9.5);
          // the monster's whole weight into a wall: nothing of the ride is in this one
          Impact.hit({ vn: 24, m1: MonsterKit.mass(b.spec), a: 'metal', b: 'stone', boost: 1.4 });
          SoundStudio.playMaleCommentary('wall_slam', true);
          SoundStudio.playFemalePraise('wall_slam');
          FXPool.addFloatingText(`🏢 WALL SLAM -${bonus}!!`, '#fb923c');
          if (b.hp <= 0 && typeof onBossBustedVictory === 'function') {
            onBossBustedVictory();
            return;
          }
        }
      }

      if (b.pattern === 'TAUNT' && Math.random() < 0.35) {
        FXPool.spawnDamageSmoke(b.x, b.y + 0.9, b.z, 0xf97316);
      }

      const roadYaw = Math.atan2(curE.dx * b.dir, curE.dz * b.dir);
      if (b.spinEffect > 0) b.spinEffect = Math.max(0, b.spinEffect - dt * 2.5);

      const evadeYawSlip = Math.max(-0.34, Math.min(0.34, (b.evadeLatVel || 0) * 0.024 * b.dir));
      const evadeBodyRoll = Math.max(-0.22, Math.min(0.22, -(b.evadeLatVel || 0) * 0.015 * b.dir));
      if (b.uturnTimer > 0) {
        // a handbrake turn winds up and catches itself; it does not turn like a clock hand
        const uProg = Math.max(0, Math.min(1, 1.0 - (b.uturnTimer / 0.62)));
        b.yaw = b.uturnStartYaw + uProg * uProg * (3 - 2 * uProg) * Math.PI; b._yawV = 0;
      } else {
        // Heading follows the actual path (road direction plus sideways slip), turning at a
        // limited yaw rate so junction turns sweep round instead of snapping.
        const slip = Math.atan2((b.latV || 0) * b.dir, Math.max(4, Math.abs(b.curSpd || 0)));
        const want = roadYaw + Math.max(-0.45, Math.min(0.45, slip)) + Math.sin(b.spinEffect * Math.PI * 4) * b.spinEffect * 0.55;
        if (b._physYaw === undefined) b._physYaw = want;
        let dy = want - b._physYaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        // The body has weight: its turning speed builds up and dies away (a damped spring with a limited
        // rate and a limited push), instead of starting and stopping at once.
        const maxRate = 2.2 + Math.abs(b.curSpd || 0) * 0.05, steps = Math.max(1, Math.ceil(dt * 90)), hd = dt / steps;
        for (let i = 0; i < steps; i++) {
          const push = Math.max(-22, Math.min(22, dy * 46 - (b._yawV || 0) * 11.5));
          b._yawV = Math.max(-maxRate, Math.min(maxRate, (b._yawV || 0) + push * hd));
          b._physYaw += b._yawV * hd; dy -= b._yawV * hd;
        }
        b.yaw = b._physYaw + evadeYawSlip * 0.4;
      }
      if (b.uturnTimer > 0) b._physYaw = b.yaw;

      // Animate Moving Wheels, 6-Leg / 4-Leg Hydraulic Walking Limbs, Spinning Rotors & Flapping Wings!
      b.walkPhase = (b.walkPhase || 0) + (3.2 + b.curSpd * 0.36) * dt;
      const walkerBob = (ud.legs && ud.legs.length > 0) ? Math.abs(Math.sin(b.walkPhase)) * 0.24 : 0;
      // A battered machine shakes unevenly, more the faster it goes (it used to buzz at one fixed rate).
      const damageWobble = (1.0 - hpPct) * (0.35 + 0.65 * Math.min(1, b.curSpd / 22)) * (Math.sin(nowSec * 11.3) * 0.5 + Math.sin(nowSec * 17.9 + 1.3) * 0.3 + Math.sin(nowSec * 5.1 + 0.4) * 0.45) * 0.06;
      b._rootRoll = (b._rootRoll || 0) + ((b.uturnTimer > 0 ? 0.16 : evadeBodyRoll) - (b._rootRoll || 0)) * followK(9, dt);

      b.mesh.position.set(b.x, b.y + walkerBob, b.z);
      b.mesh.rotation.y = b.yaw;
      b.mesh.rotation.z = b._rootRoll + Math.sin(b.spinEffect * 10) * b.spinEffect * 0.14 + damageWobble;
      b.mesh.rotation.x = 0;

      if (ud.wheels) {
        ud.wheels.forEach((w) => { w.rotation.x += b.curSpd * dt * 2.4; });
      }
      if (ud.legs && ud.legs.length > 0) {
        ud.legs.forEach((lg) => {
          const ph = b.walkPhase + lg.phaseOffset;
          lg.hipPivot.rotation.y = Math.sin(ph) * 0.42 * lg.sideSign;
          lg.hipPivot.rotation.z = Math.max(-0.15, Math.cos(ph) * 0.28) * -lg.sideSign;
          lg.shinPivot.rotation.z = Math.sin(ph) * 0.32 * lg.sideSign;
        });
      }
      if (ud.spinRotors && ud.spinRotors.length > 0) {
        ud.spinRotors.forEach((sr) => {
          sr.mesh.rotation[sr.axis] += sr.speed * dt;
        });
      }
      if (ud.flapWings && ud.flapWings.length > 0) {
        ud.flapWings.forEach((fw) => {
          fw.mesh.rotation[fw.axis] = fw.base + Math.sin(nowSec * 8.5) * fw.amp;
        });
      }
      BossLife.animate(b, dt, nowSec);

      if (b.mesh.userData.nitroBlueMat) {
        b.mesh.userData.nitroBlueMat.opacity = b.dashTimer > 0 ? 1 : 0.0;
      }

      const stateBadge = document.getElementById('hudBossStateBadge');
      if (stateBadge) {
        stateBadge.textContent = b.uturnTimer > 0 ? tDict.bossUturn
          : (b.evadeTimer > 0 ? (tDict.bossEvade || '💨 EVADE!')
            : (b.dashTimer > 0 ? tDict.bossDash
              : (b.pattern === 'TAUNT' ? tDict.bossTaunt
                : (b.pattern === 'WEAVE' ? tDict.bossWeave : tDict.armor))));
      }
    }

    function spawnLivingCityAgents(parentGroup, city) {
      world.aiCars = [];
      world.aiBikes = [];
      world.aiPeds = [];
      world.trams = [];
      world.items = [];
      if (world.edges.length < 3) return;

      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
      const alloyMat = new THREE.MeshStandardMaterial({ map: Tex.alloyRim, roughness: 0.28, metalness: 0.65 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.14, metalness: 0.55, transparent: true, opacity: 0.72 });
      const carPalette = [0xfacc15, 0x38bdf8, 0xfb7185, 0x4ade80, 0xfb923c, 0xf8fafc];
      const cityTaxiHex = 0xfde047;
      const cityBusHex = city.busHex || 0x0ea5e9;
      const isLondonDoubleDecker = (city.id === 'london-westminster');
      const whiteRoofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x475569, emissiveIntensity: 0.28, roughness: 0.25 });
      const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false });
      const tailLedMat = new THREE.MeshBasicMaterial({ color: 0xff1e42, fog: false });
      const headBeamMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false });
      const laneHaloMatOncoming = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false, fog: false });
      const laneHaloMatSame = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false, fog: false });
      LiveAtmosphere.trafficMats = { head: headLampMat, beam: headBeamMat, tail: tailLedMat };

      const wideEdgeIndices = world.edges.map((e, idx) => (!e.isNarrow ? idx : -1)).filter((idx) => idx >= 0);
      const chevShape = new THREE.Shape();
      chevShape.moveTo(0, 1.45);
      chevShape.lineTo(1.55, -0.85);
      chevShape.lineTo(0.85, -1.25);
      chevShape.lineTo(0, 0.25);
      chevShape.lineTo(-0.85, -1.25);
      chevShape.lineTo(-1.55, -0.85);
      chevShape.closePath();
      const chevGeo = new THREE.ShapeGeometry(chevShape);
      chevGeo.rotateX(-Math.PI / 2);
      for (let nc = 0; nc < 18; nc++) {
        const cm = new THREE.Mesh(
          chevGeo,
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false })
        );
        cm.visible = false;
        cityWorldGroup.add(cm);
        world.navChevrons.push(cm);
      }

      const stageStep = typeof stageStepFor === 'function' ? stageStepFor(city) : 0;
      app.currentStageStep = stageStep;
      const diff = (typeof FirstRun !== "undefined") ? FirstRun.soften(StageDifficulty.forStep(stageStep)) : StageDifficulty.forStep(stageStep);
      const isRuralRegion = (city.regionType === 'countryside' || city.regionType === 'mountain_pass');
      const carCount = city.noTraffic ? 0 : (isRuralRegion ? diff.trafficRural : diff.trafficUrban);
      const startEiForTraffic = Math.max(0, world.edges.indexOf(world.startEdgeRef));
      for (let i = 0; i < carCount; i++) {
        // City-themed traffic (scooters, black cabs, camels ...) mixed into the regular cars.
        const themedKind = CityTraffic.pickKind(city, i);
        const themed = themedKind ? CityTraffic.build(themedKind, i) : null;
        if (themed) {
          parentGroup.add(themed.mesh);
          let teIdx = wideEdgeIndices.length > 0 ? wideEdgeIndices[(i * 3 + 1) % wideEdgeIndices.length] : ((i * 5 + 3) % world.edges.length);
          let tT = (i * 0.19 + 0.12) % 0.92;
          if (teIdx === startEiForTraffic && tT < 0.35) tT = 0.68;
          const baseSpd = themed.speed * diff.trafficSpeedMult * (0.9 + (i % 5) * 0.05);
          world.aiCars.push({
            mesh: themed.mesh, wheels: themed.wheels, legs: themed.legs, isBus: themed.hitR > 2.2, colorHex: 0xf8fafc,
            kind: themed.kind, soft: themed.soft, hitR: themed.hitR, hitH: themed.hitH, label: themed.label,
            edgeIdx: teIdx, dir: i % 2 === 0 ? 1 : -1, t: tT, seed: i,
            speed: baseSpd, baseSpeed: baseSpd, speedMul: 1,
            whooshCooldown: 0, hitCooldown: 0, nearMissCooldown: 0,
            knockVx: 0, knockVy: 0, knockVz: 0, spinVel: 0, stunTimer: 0
          });
          continue;
        }
        const isBus = (i % 8 === 0);
        const isTaxi = (!isBus && i % 2 === 1);
        const cg = new THREE.Group();
        const col = isBus ? cityBusHex : (isTaxi ? cityTaxiHex : carPalette[i % carPalette.length]);
        const bodyMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.05, roughness: 0.3, metalness: 0.12 });
        const deformMeshes = [];
        let zWheel = 1.30;
        const zFrontLocal = isBus ? 3.92 : 2.16;
        const zRearLocal = isBus ? -3.92 : -2.16;
        const halfBodyW = isBus ? 1.25 : 0.94;

        const groundHalo = new THREE.Mesh(
          new THREE.PlaneGeometry(halfBodyW * 2.35, (zFrontLocal * 2) + 0.9).rotateX(-Math.PI / 2),
          (i % 2 === 0) ? laneHaloMatSame : laneHaloMatOncoming
        );
        groundHalo.position.y = 0.03;
        const innerMask = new THREE.Mesh(
          new THREE.PlaneGeometry(halfBodyW * 1.85, (zFrontLocal * 2) + 0.15).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x111827, transparent: true, opacity: 0.55, depthWrite: false })
        );
        innerMask.position.y = 0.035;
        cg.add(groundHalo, innerMask);

        if (isBus) {
          zWheel = 2.35;
          const busH = isLondonDoubleDecker ? 3.85 : 2.55;
          const b = new THREE.Mesh(makeRoundedBodyGeo(2.48, busH, 7.8, 0.3), bodyMat); b.position.y = 0.28 + busH * 0.5; b.castShadow = true;
          const roofCap = new THREE.Mesh(makeRoundedBodyGeo(2.1, 0.26, 7.1, 0.12), whiteRoofMat); roofCap.position.y = 0.30 + busH;
          const wSide = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.88, 6.6), glassMat); wSide.position.y = 1.85;
          const wFront = new THREE.Mesh(makeRoundedBodyGeo(2.0, 0.95, 7.9, 0.12), glassMat); wFront.position.y = busH - 0.45; cg.add(wFront);
          cg.add(b, roofCap, wSide);
          deformMeshes.push(b);
          if (isLondonDoubleDecker) {
            const wUpper = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.85, 6.8), glassMat); wUpper.position.y = 3.35;
            cg.add(wUpper);
          }
        } else {
          // A small round city car: the nose and tail fall away, the sides draw in at the ends, and the
          // cabin leans in toward its roof on every side.
          const ends = (z) => Math.max(0, (Math.abs(z) - 1.15) / 1.0);
          const low = new THREE.Mesh(makeRoundedBodyGeo(1.92, 0.68, 4.32, 0.26, (p) => {
            const e = Math.min(1, ends(p.z)), up = Math.max(0, p.y / 0.34);
            p.y -= up * e * e * (p.z > 0 ? 0.17 : 0.08); p.x *= 1 - 0.13 * e * e - 0.05 * up;
          }), bodyMat);
          low.position.y = 0.62; low.castShadow = true;
          const lean = (front, back, side) => (p) => { const t = p.y / 0.62 + 0.5; p.z = p.z * (1 - t * (p.z > 0 ? front : back)); p.x *= 1 - t * side; };
          const cab = new THREE.Mesh(makeRoundedBodyGeo(1.66, 0.62, 2.34, 0.2, lean(0.36, 0.26, 0.16)), bodyMat); cab.position.set(0, 1.14, -0.16); cab.castShadow = true;
          const roofCap = new THREE.Mesh(makeRoundedBodyGeo(1.3, 0.14, 1.42, 0.06), whiteRoofMat); roofCap.position.set(0, 1.42, -0.2);
          // the same cabin a touch larger, cut to the window line
          const wGlass = new THREE.Mesh(makeRoundedBodyGeo(1.69, 0.62, 2.38, 0.2, (p) => { lean(0.36, 0.26, 0.16)(p); p.y = Math.max(-0.12, Math.min(0.17, p.y)); }), glassMat); wGlass.position.copy(cab.position);
          const arch = new THREE.CylinderGeometry(0.43, 0.43, 1.7, 18).rotateZ(Math.PI / 2);
          [zWheel, -zWheel].forEach((z) => { const m = new THREE.Mesh(arch, wheelMat); m.position.set(0, 0.42, z); m.userData.noShadow = true; cg.add(m); });
          cg.add(low, cab, roofCap, wGlass);
          deformMeshes.push(low, cab);
          if (isTaxi) {
            const crown = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.30), new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false }));
            crown.position.set(0, 1.54, -0.05); cg.add(crown);
          }
        }

        [-halfBodyW * 0.68, halfBodyW * 0.68].forEach((lx) => {
          const hl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8).scale(1.1, 0.85, 0.5), headLampMat);
          hl.position.set(lx, isBus ? 0.78 : 0.64, zFrontLocal - (isBus ? 0.02 : 0.08));
          cg.add(hl);
        });
        const roadBeam = new THREE.Mesh(new THREE.PlaneGeometry(halfBodyW * 2.4, 5.2).rotateX(-Math.PI / 2), headBeamMat);
        roadBeam.position.set(0, 0.05, zFrontLocal + 2.7);
        const tailBar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, halfBodyW * 1.3, 10).rotateZ(Math.PI / 2), tailLedMat);
        tailBar.position.set(0, 0.74, zRearLocal + (isBus ? 0 : 0.05));
        cg.add(roadBeam, tailBar);

        const wheels = [];
        const wGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateZ(Math.PI / 2);
        [[-0.95, 0.36, zWheel], [0.95, 0.36, zWheel], [-0.95, 0.36, -zWheel], [0.95, 0.36, -zWheel]].forEach(([wx, wy, wz]) => {
          const wh = new THREE.Mesh(wGeo, [wheelMat, alloyMat, alloyMat]); wh.position.set(wx, wy, wz); cg.add(wh); wheels.push(wh);
        });
        cg.scale.setScalar(isBus ? 1.12 : 1.24);
        cg.userData = { deformMeshes, wheels, crumpleCount: 0 };

        parentGroup.add(cg);
        const startEi = Math.max(0, world.edges.indexOf(world.startEdgeRef));
        let eIdx = wideEdgeIndices.length > 0 ? wideEdgeIndices[(i * 3 + 1) % wideEdgeIndices.length] : ((i * 5 + 3) % world.edges.length);
        let initT = (i * 0.19 + 0.12) % 0.92;
        if (eIdx === startEi && initT < 0.35) initT = 0.68;

        world.aiCars.push({
          mesh: cg, wheels, isBus, colorHex: col,
          edgeIdx: eIdx, dir: i % 2 === 0 ? 1 : -1, t: initT, seed: i, speedMul: 1,
          speed: (isBus ? 13.5 : (16.2 + (i % 6) * 2.5)) * diff.trafficSpeedMult,
          baseSpeed: (isBus ? 13.5 : (16.2 + (i % 6) * 2.5)) * diff.trafficSpeedMult,
          whooshCooldown: 0, hitCooldown: 0, nearMissCooldown: 0,
          knockVx: 0, knockVy: 0, knockVz: 0, spinVel: 0, stunTimer: 0
        });
      }

      // Spawn Authentic European Articulated Trams & San Francisco Cable Cars!
      if (city.hasTram && wideEdgeIndices.length > 0) {
        const tramEdges = world.edges
          .map((e, idx) => ((e.hasTramRail || (!e.isNarrow && e.halfW >= 8.5)) ? idx : -1))
          .filter((idx) => idx >= 0);
        const tPool = tramEdges.length > 0 ? tramEdges : wideEdgeIndices;
        const isSf = (city.id === 'san-francisco-gg');
        for (let trIdx = 0; trIdx < 5; trIdx++) {
          const trMesh = KenneyKayKitFactory.makeStreetTram3D(isSf, trIdx);
          parentGroup.add(trMesh);
          const tei = tPool[(trIdx * 2 + 1) % tPool.length];
          world.trams.push({
            mesh: trMesh,
            wheels: trMesh.userData.wheels || [],
            edgeIdx: tei,
            dir: trIdx % 2 === 0 ? 1 : -1,
            t: (0.22 + trIdx * 0.21) % 0.88,
            speed: isSf ? 11.5 : 13.5,
            hitCooldown: 0,
            bellCooldown: 0
          });
        }
      }

      // Mystery boxes are spread over the whole region by road length (stratified sampling with
      // a minimum gap), so they never bunch up on the starting road.
      // Bonus stages have no item boxes: only the boost pads and jump ramps.
      const dynamicBoxCount = (city.isBonus || city.isTutorial || city.isFinal) ? 0 : StageDifficulty.forStep(app.currentStageStep || 0).itemBoxes;
      const boxSpots = scatterRoadSpots(dynamicBoxCount, 24, 55, 7);
      boxSpots.forEach((sp, k) => {
        const lat = sp.edge.isNarrow ? 0 : ((k % 3 === 0 ? 0 : (k % 2 === 0 ? 1 : -1)) * Math.min(3.0, sp.edge.halfW * 0.32));
        const ix = sp.x + sp.edge.nx * lat, iz = sp.z + sp.edge.nz * lat;
        const iMesh = KenneyKayKitFactory.makePowerupItem3D('mystery');
        iMesh.position.set(ix, sp.edge.isBridge ? 0.26 : 0.04, iz);
        parentGroup.add(iMesh);
        world.items.push({ kind: 'mystery', x: ix, z: iz, mesh: iMesh, active: true, respawn: 0 });
      });

      const pedCount = city.noTraffic ? 0 : StageDifficulty.forStep(app.currentStageStep || 0).pedCount;
      for (let i = 0; i < pedCount; i++) {
        const ped = PedFactory.build(i);
        parentGroup.add(ped.mesh);
        world.aiPeds.push({
          mesh: ped.mesh, rig: ped.rig, phase: ped.phase, edgeIdx: (i * 3 + 1) % world.edges.length,
          dir: i % 2 === 0 ? 1 : -1, side: i % 3 === 0 ? -1 : 1,
          t: (i * 0.19) % 1, speed: (i % 5 === 0) ? 3.1 : (1.3 + (i % 4) * 0.12)
        });
      }
    }

    // Evenly spread spots along the road network: walk the total road length in equal strides
    // with jitter, skip spots near the start or too close to an earlier spot.
    function scatterRoadSpots(count, minGap, avoidStartR, seed, extraAvoid) {
      const edges = (world.edges || []).filter((e) => e.len > 14 && !e.isBridge);
      if (!edges.length || count <= 0) return [];
      let total = 0;
      const cum = edges.map((e) => (total += e.len));
      let rs = (seed || 1) * 9301 + 49297;
      const rnd = () => { rs = (rs * 9301 + 49297) % 233280; return rs / 233280; };
      const out = [];
      const avoid = (extraAvoid || []).slice();
      const tries = count * 3;
      for (let k = 0; k < tries && out.length < count; k++) {
        const pos = ((k + 0.25 + rnd() * 0.5) / tries) * total;
        let lo = 0, hi = cum.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < pos) lo = mid + 1; else hi = mid; }
        const e = edges[lo];
        const frac = Math.max(0.14, Math.min(0.86, 1 - (cum[lo] - pos) / e.len));
        const x = e.ax + e.dx * frac, z = e.az + e.dz * frac;
        if (Math.hypot(x - app.px, z - app.pz) < avoidStartR) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < minGap)) continue;
        if (avoid.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || minGap))) continue;
        out.push({ edge: e, frac, x, z, yaw: Math.atan2(e.dx, e.dz) });
      }
      return out;
    }

    function advanceGraphAgent(agent, dt) {
      const edge = world.edges[agent.edgeIdx];
      if (!edge) return;
      const stepT = (agent.speed * dt) / Math.max(8, edge.len);
      agent.t += stepT * agent.dir;
      if (agent.t > 1 || agent.t < 0) {
        const atNodeIdx = agent.t > 1 ? edge.b : edge.a;
        const nd = world.nodes[atNodeIdx];
        if (nd && nd.adj.length > 0) {
          const wideOnly = nd.adj.filter((ei) => !world.edges[ei].isNarrow);
          const baseAdj = wideOnly.length > 0 ? wideOnly : nd.adj;
          const choices = baseAdj.length > 1 ? baseAdj.filter((ei) => ei !== agent.edgeIdx) : baseAdj;
          const nextEi = choices[Math.floor(Math.random() * choices.length)];
          const nextEdge = world.edges[nextEi];
          agent.edgeIdx = nextEi;
          if (nextEdge.a === atNodeIdx) { agent.dir = 1; agent.t = 0.01; }
          else { agent.dir = -1; agent.t = 0.99; }
        } else {
          agent.dir *= -1; agent.t = Math.max(0, Math.min(1, agent.t));
        }
      }
    }

    // =========================================================================
    // 8C. SCENIC WATERFRONT & BRIDGE (Pulled cleanly past streets for Busan!)
    // =========================================================================
    // WATER SHORES. The water is one big rectangle, but real roads run through it on causeways.
    // Once the roads exist this bakes, per water body:
    //  - the base ground rebuilt with a hole under the water, keeping land only along those roads
    //    (the ground used to run on just under the surface, so wave troughs showed grass);
    //  - a land mask for the water shader: no water drawn on the banks, foam along them;
    //  - a per-vertex land factor that calms the waves near any bank.
    // The mask uses the same rule as the physics (queryEnvironmentAt), so what looks like water is water.
    function bakeWaterShores() {
      const g = world.baseGround;
      if (!g || !world.waterRects.length) return;
      const CELL = 5, G = 3600, pos = [], uv = [], nor = [];
      const quad = (xa, za, xb, zb) => {
        if (xb - xa < 0.01 || zb - za < 0.01) return;
        [[xa, za], [xa, zb], [xb, zb], [xa, za], [xb, zb], [xb, za]].forEach(([x, z]) => { pos.push(x, 0, z); nor.push(0, 1, 0); uv.push((x + G) / (2 * G), 1 - (z + G) / (2 * G)); });
      };
      // Metres to the nearest land: a road standing on land counts from 12 m off its asphalt
      // (WATER_BANK_M), a building from 7 m off its walls. Zero is the waterline.
      const offshore = (x, z) => {
        let m = queryEnvironmentAt(x, z, true).landMargin - WATER_BANK_M;
        const gx = Math.floor(x / 75), gz = Math.floor(z / 75);
        for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
          const list = PhysicsArena.buildingGrid[`${gx + ox},${gz + oz}`];
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const ov = PhysicsArena.bldOverlap(PhysicsArena.buildings[list[k]], x, z, 40);
            if (ov) m = Math.min(m, 40 - ov.pen - 7);
          }
        }
        // Inland of the shoreline everything is ground except the bay.
        const bi = bayInner(x, z);
        if (bi !== null) m = Math.min(m, bi);
        return m;
      };
      const wr = world.waterRects[0], wm = world.waterMeshes[0], mat = world.waterShaderMats[0];
      // The beach side keeps 3 m of ground under the first waves; the other sides end at the rect.
      // With a bay the grid reaches inland over it, so its ground gets the hole and the mask.
      const shoreZ = wr.shoreZ, sgn = wr.shoreSign;
      const x0 = wr.cx - wr.hw + 2, x1 = wr.cx + wr.hw - 2;
      const za = world.bay ? shoreZ - sgn * (world.bay.rz + 8) : shoreZ + sgn * 3;
      const zb = wr.cz + sgn * (wr.hd - 2), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
      quad(-G, -G, G, z0); quad(-G, z1, G, G); quad(-G, z0, x0, z1); quad(x1, z0, G, z1);
      const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL), cw = (x1 - x0) / nx, ch = (z1 - z0) / nz;
      // land field: 0.5 at the waterline, falling to 0 at 24 m offshore (WATER_FIELD_M per unit)
      const data = new Uint8Array(nx * nz), calm = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) {
        let run = -1;
        for (let i = 0; i <= nx; i++) {
          let m = 999;
          if (i < nx) {
            const x = x0 + (i + 0.5) * cw, z = z0 + (j + 0.5) * ch;
            m = offshore(x, z);
            data[j * nx + i] = Math.round(Math.max(0, Math.min(1, 0.5 - m / WATER_FIELD_M)) * 255);
            const bm = queryEnvironmentAt(x, z, true).bridgeMargin;
            calm[j * nx + i] = Math.round(Math.max(Math.max(0, Math.min(1, 1 - (m - 2) / 12)), Math.max(0, Math.min(1, 1 - (bm - 6) / 14))) * 255);
          }
          // ground reaches a little under the water's edge (where the waves are calmed flat over it)
          if (m < 2.5 && run < 0) run = i;
          else if (m >= 2.5 && run >= 0) { quad(x0 + run * cw, z0 + j * ch, x0 + i * cw, z0 + (j + 1) * ch); run = -1; }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
      g.geometry.dispose(); g.geometry = geo;
      // kept for the physics (queryEnvironmentAt) and for WaterSurface.heightAt
      wr.calm = { data: calm, nx, nz, x0, z0, w: x1 - x0, h: z1 - z0 };
      wr.land = { data, nx, nz, x0, z0, w: x1 - x0, h: z1 - z0 };
      if (!wm || !mat) return;
      const tex = new THREE.DataTexture(data, nx, nz, THREE.LuminanceFormat);
      tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
      // every water surface of the body (the sea, and a bay if there is one) shares the mask
      world.waterMeshes.forEach((mesh, k) => {
        const mt = world.waterShaderMats[k];
        if (!mt) return;
        mt.uniforms.uLandMask.value = tex; mt.uniforms.uHasMask.value = 1;
        mt.uniforms.uMaskMin.value.set(x0, z0); mt.uniforms.uMaskSize.value.set(x1 - x0, z1 - z0);
        const P = mesh.geometry.attributes.position, aLand = new Float32Array(P.count);
        for (let i = 0; i < P.count; i++) {
          const x = P.getX(i) + mesh.position.x, z = P.getZ(i) + mesh.position.z;
          // Bridges make no land, but the water under and beside a deck lies flat so no crest pokes through it.
          aLand[i] = WaterSurface.gridAt(wr.calm, x, z);
        }
        mesh.geometry.setAttribute('aLand', new THREE.BufferAttribute(aLand, 1));
      });
    }

    // How far out (metres, on the water side) the shore of the city's water band lies. The band is
    // scenery, not mapped water, so it must cover no real street: it starts past the streets near the
    // centre, then moves outward past every road it would cover until it lies over open ground or
    // under a mapped bridge. Roads beyond it (a far bank that was mapped) stay dry. 42 m of beach separates it from a road.
    function waterShoreDepth(rawNodes, rawEdges, signZ, halfDepth) {
      const BEACH = 42, HALF_W = 1300;
      const spans = [];
      rawEdges.forEach((e) => {
        const a = rawNodes[e.a], b = rawNodes[e.b];
        if (e.isBridge) return;   // a mapped bridge may span the water (the Golden Gate does)
        if (!a || !b) return;
        // A street can cross the band with both endpoints outside it, and
        // its asphalt/kerb can reach inside even when its centreline does not.
        const reach = HALF_W + (e.halfW || 7.8) + 2;
        if (Math.min(a.x, b.x) > reach || Math.max(a.x, b.x) < -reach) return;
        const za = a.z * signZ, zb = b.z * signZ;
        spans.push([Math.min(za, zb), Math.max(za, zb)]);
      });
      let near = 290;
      rawNodes.forEach((n) => { const z = n.z * signZ; if (z > near && z < 490 && Math.abs(n.x) <= HALF_W) near = z; });
      let shore = near + BEACH;
      for (let moved = true; moved;) {
        moved = false;
        for (const [lo, hi] of spans) {
          if (hi > shore - BEACH && lo < shore + halfDepth * 2 + 22) { shore = hi + BEACH; moved = true; }
        }
      }
      return shore;
    }

    function buildRealisticWaterfrontAndBridge(city, rawNodes, rawEdges, parentGroup) {
      const isOcean = (city.waterKind === 'ocean');
      const signZ = (city.waterSide === 'south') ? 1 : -1;
      const waterHalfDepth = 110;
      const shoreEdgeZ = signZ * waterShoreDepth(rawNodes, rawEdges, signZ, waterHalfDepth);
      const wz = shoreEdgeZ + signZ * waterHalfDepth;

      const waterMat = createRealisticWaterShaderMaterial(isOcean);
      // Ocean: rolling swell breaking on the beach (the shore is the plane edge nearest the city).
      waterMat.uniforms.uSwell.value = isOcean ? 0.75 : 0.0;
      waterMat.uniforms.uShoreSide.value = signZ > 0 ? 1.0 : 0.0;
      waterMat.uniforms.uDepthM.value = waterHalfDepth * 2;
      world.waterShaderMats.push(waterMat);
      const waterGeo = new THREE.PlaneGeometry(2600, waterHalfDepth * 2, 320, isOcean ? 72 : 36).rotateX(-Math.PI / 2);
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.set(0, -0.04, wz);
      waterMesh.renderOrder = -3;
      parentGroup.add(waterMesh);
      world.waterMeshes.push(waterMesh);

      const bedMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2600, waterHalfDepth * 2 + 40).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: Tex.shoreSand, color: isOcean ? 0xdde7c7 : 0x94a3b8, roughness: 0.9 })
      );
      bedMesh.position.set(0, -1.85, wz);
      bedMesh.renderOrder = -9;
      parentGroup.add(bedMesh);

      world.waterRects.push({ cx: 0, cz: wz, hw: 1300, hd: waterHalfDepth, isOcean, shoreZ: shoreEdgeZ, shoreSign: signZ });

      const sandMat = new THREE.MeshStandardMaterial({ map: Tex.shoreSand, roughness: 0.85, depthWrite: false });
      // A bay (Busan): half an ellipse of sea reaching inland from the shoreline, with its own
      // water surface and sea bed, a sandy rim, and the straight beach broken where it opens.
      const bay = city.bay ? { cx: city.bay.cx, cz: shoreEdgeZ, rx: city.bay.rx, rz: city.bay.rz, sgn: signZ } : null;
      world.bay = bay;
      const beachStrip = (xa, xb) => {
        if (xb - xa < 4) return;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, 62).rotateX(-Math.PI / 2), sandMat);
        m.renderOrder = -8;
        m.position.set((xa + xb) / 2, 0.01, shoreEdgeZ - signZ * 18);
        parentGroup.add(m);
      };
      if (!bay) beachStrip(-1100, 1100);
      else {
        beachStrip(-1100, bay.cx - bay.rx - 2);
        beachStrip(bay.cx + bay.rx + 2, 1100);
        const D = bay.rz + 14;
        const bayMat = createRealisticWaterShaderMaterial(true);
        bayMat.uniforms.uSwell.value = 0.25;
        bayMat.uniforms.uShoreSide.value = signZ > 0 ? 1.0 : 0.0;   // waves run in from the open sea and break inland
        bayMat.uniforms.uDepthM.value = D;
        world.waterShaderMats.push(bayMat);
        const bayMesh = new THREE.Mesh(new THREE.PlaneGeometry(bay.rx * 2 + 24, D, 120, 48).rotateX(-Math.PI / 2), bayMat);
        bayMesh.position.set(bay.cx, -0.045, shoreEdgeZ - signZ * (D / 2 - 6));
        bayMesh.renderOrder = -3;
        parentGroup.add(bayMesh);
        world.waterMeshes.push(bayMesh);
        const bayBed = new THREE.Mesh(new THREE.PlaneGeometry(bay.rx * 2 + 40, D + 20).rotateX(-Math.PI / 2),
          new THREE.MeshStandardMaterial({ map: Tex.shoreSand, color: 0xdde7c7, roughness: 0.9 }));
        bayBed.position.set(bay.cx, -1.85, shoreEdgeZ - signZ * (D / 2));
        bayBed.renderOrder = -9;
        parentGroup.add(bayBed);
        // the sandy rim: a half ring on the land side, about 22 m wide
        const k = 1 + 22 / Math.min(bay.rx, bay.rz);
        const rim = new THREE.Mesh(new THREE.RingGeometry(0.985, k, 96, 1, signZ > 0 ? 0 : Math.PI, Math.PI).rotateX(-Math.PI / 2), sandMat);
        rim.scale.set(bay.rx, 1, bay.rz);
        rim.position.set(bay.cx, 0.012, shoreEdgeZ);
        rim.renderOrder = -8;
        parentGroup.add(rim);
      }

      [-135, 145].forEach((pierX) => {
        if (bay && Math.abs(pierX - bay.cx) < bay.rx + 30) return;   // no pier standing in the bay mouth
        const pier = KenneyKayKitFactory.makeMarinaPierAndParasols();
        pier.position.set(pierX, 0.05, shoreEdgeZ + signZ * 12);
        if (signZ < 0) pier.rotation.y = Math.PI;
        parentGroup.add(pier);
      });

      // Boats sail to and fro on their own side of the bridge; the deck sits at the waterline, so a
      // boat that crossed it would seem to drive over the road.
      const bridgeX = 18, BRIDGE_CLEAR = 34;
      for (let b = 0; b < 7; b++) {
        const isFerry = (b % 3 === 0);
        const boat = KenneyKayKitFactory.makeWatercraft(isFerry, b);
        const bx = -390 + b * 125;
        const bz = wz + ((b % 2 === 0 ? -1 : 1) * (28 + (b % 3) * 20));
        const dir = (b % 2 === 0) ? 1 : -1;
        boat.position.set(bx, -0.02, bz);
        boat.rotation.y = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        parentGroup.add(boat);
        const west = bx < bridgeX;
        world.watercraft.push({ mesh: boat, baseZ: bz, dir, speed: isFerry ? 6.5 : 4.4, phase: b * 1.15, isFerry,
          minX: west ? -620 : bridgeX + BRIDGE_CLEAR, maxX: west ? bridgeX - BRIDGE_CLEAR : 620 });
      }

      const nearShoreZ = shoreEdgeZ - signZ * 16;
      const farShoreZ = wz + signZ * (waterHalfDepth + 22);
      const bridgeSpan = Math.abs(farShoreZ - nearShoreZ);

      let nearestIdx = -1, bestDist = Infinity;
      for (let i = 0; i < rawNodes.length; i++) {
        const d = Math.hypot(rawNodes[i].x - bridgeX, rawNodes[i].z - nearShoreZ);
        if (d < bestDist) { bestDist = d; nearestIdx = i; }
      }
      const nNear = rawNodes.length; rawNodes.push({ id: nNear, x: bridgeX, z: nearShoreZ });
      const nFar = rawNodes.length; rawNodes.push({ id: nFar, x: bridgeX, z: farShoreZ });
      const nFarPromL = rawNodes.length; rawNodes.push({ id: nFarPromL, x: bridgeX - 180, z: farShoreZ });
      const nFarPromR = rawNodes.length; rawNodes.push({ id: nFarPromR, x: bridgeX + 180, z: farShoreZ });

      const cTitle = app.lang === 'en' ? (city.nameEn || city.name) : city.name;
      if (nearestIdx >= 0) rawEdges.push({ a: nearestIdx, b: nNear, halfW: 9.2, name: `${cTitle} Bay` });
      rawEdges.push({ a: nNear, b: nFar, halfW: 9.6, name: `${cTitle} Bridge`, isBridge: true });
      rawEdges.push({ a: nFar, b: nFarPromL, halfW: 8.4, name: `${cTitle} Deck` });
      rawEdges.push({ a: nFar, b: nFarPromR, halfW: 8.4, name: `${cTitle} Park` });

      // The railings stop short of the roads at both ends (the shore road at the near end, the
      // promenade crossing at the far end), so no railing stands across a road a ride drives on.
      const RAIL_CLEAR = 1.6;
      const nearCut = 9.2 + RAIL_CLEAR, farCut = 8.4 + RAIL_CLEAR;
      const farIsMax = farShoreZ > nearShoreZ;
      const bridgePylons = KenneyKayKitFactory.makeCableStayedBridgePylons(bridgeSpan, 9.6, city.id === 'san-francisco-gg',
        { minZ: farIsMax ? nearCut : farCut, maxZ: farIsMax ? farCut : nearCut });
      bridgePylons.position.set(bridgeX, 0.05, (nearShoreZ + farShoreZ) * 0.5);
      parentGroup.add(bridgePylons);
    }

    function isFootprintClearOfRawRoads(cx, cz, radBox, rawNodes, rawEdges, padM) {
      for (let i = 0; i < rawEdges.length; i++) {
        const re = rawEdges[i];
        const na = rawNodes[re.a], nb = rawNodes[re.b];
        if (!na || !nb) continue;
        const dx = nb.x - na.x, dz = nb.z - na.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 1e-3) continue;
        let t = ((cx - na.x) * dx + (cz - na.z) * dz) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const px = na.x + dx * t, pz = na.z + dz * t;
        const dist = Math.hypot(cx - px, cz - pz);
        if (dist < (re.halfW || 8.5) + radBox + (padM || 2.5)) return false;
      }
      return true;
    }

    // How far from a road a ride can be. Horizon scenery is kept beyond it, and the collision audit
    // (tools/qa/collision_audit.py) checks every solid within it.
    const ROAD_REACH_MARGIN = 80;
    // Horizon scenery (ridges, glacier peaks, skyline silhouettes) is placed by its centre, but its
    // foot can be hundreds of metres wide. Any piece whose foot comes within the margin of a road is
    // moved straight outward until it clears, so no mountain stands where a ride can drive into it.
    function clearHorizonFromRoads(margin) {
      const edges = world.edges || [];
      if (!edges.length) return;
      const box = new THREE.Box3();
      const nearest = (x, z) => {
        let best = Infinity;
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i], L2 = e.dx * e.dx + e.dz * e.dz || 1e-9;
          const t = Math.max(0, Math.min(1, ((x - e.ax) * e.dx + (z - e.az) * e.dz) / L2));
          best = Math.min(best, Math.hypot(x - (e.ax + e.dx * t), z - (e.az + e.dz * t)));
        }
        return best;
      };
      // A radial push can follow a long road rather than get away from it. If the
      // local pushes do not clear it, every road segment lies inside this outer radius.
      const outer = edges.reduce((r, e) => Math.max(r, Math.hypot(e.ax, e.az),
        Math.hypot(e.ax + e.dx, e.az + e.dz)), 0);
      cityWorldGroup.children.forEach((ch) => {
        if (!ch.userData || !ch.userData.horizon) return;
        box.setFromObject(ch);
        if (box.isEmpty()) return;
        let x = (box.min.x + box.max.x) / 2, z = (box.min.z + box.max.z) / 2;
        // The farthest corner, not the longest side, must clear the ride's margin.
        const foot = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
        const d = Math.hypot(x, z);
        const ux = d ? x / d : 1, uz = d ? z / d : 0;
        const push = (n) => { ch.position.x += ux * n; ch.position.z += uz * n; x += ux * n; z += uz * n; };
        const clear = foot + margin;
        for (let k = 0; k < 4; k++) {
          const need = clear - nearest(x, z);
          if (need <= 0) return;
          push(need + 0.01);
        }
        if (nearest(x, z) < clear) push(Math.max(0, outer + clear + 0.01 - Math.hypot(x, z)));
      });
    }

    // The parts of a landmark a car can hit, as boxes: every triangle of the model between a car's
    // knees and its roof (0.6 m to 3 m) is drawn onto a 1.5 m grid in the model's own frame. Gaps
    // narrower than a car are closed, enclosed courtyards filled, specks up to 3 m across (a lamp
    // post, a flag pole) dropped, and the cells merged into boxes turned with the model. Returns null when the model
    // shows nothing at that height or is too large to grid.
    function landmarkWallBoxes(group, C = 1.5, y0 = 0.6, y1 = 3.0) {
      const yaw = group.rotation.y;
      group.rotation.y = 0; group.updateMatrixWorld(true);
      const ox = group.position.x, oz = group.position.z;
      const bb = new THREE.Box3().setFromObject(group);
      const restore = () => { group.rotation.y = yaw; group.updateMatrixWorld(true); };
      if (bb.isEmpty() || !isFinite(bb.min.x)) { restore(); return null; }
      const minX = bb.min.x - ox - 2 * C, minZ = bb.min.z - oz - 2 * C;
      const nx = Math.ceil((bb.max.x - bb.min.x) / C) + 5, nz = Math.ceil((bb.max.z - bb.min.z) / C) + 5;
      if (nx * nz > 400000) { restore(); return null; }
      const grid = new Uint8Array(nx * nz);
      const mark = (x, z) => {
        const i = Math.floor((x - minX) / C), j = Math.floor((z - minZ) / C);
        if (i >= 0 && j >= 0 && i < nx && j < nz) grid[j * nx + i] = 1;
      };
      const clipY = (pts, lim, keepAbove) => {
        const out = [];
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k], b = pts[(k + 1) % pts.length];
          const ina = keepAbove ? a.y >= lim : a.y <= lim, inb = keepAbove ? b.y >= lim : b.y <= lim;
          if (ina) out.push(a);
          if (ina !== inb) { const t = (lim - a.y) / ((b.y - a.y) || 1e-9); out.push({ x: a.x + (b.x - a.x) * t, y: lim, z: a.z + (b.z - a.z) * t }); }
        }
        return out;
      };
      const drawPoly = (P) => {
        for (let k = 0; k < P.length; k++) {
          const a = P[k], b = P[(k + 1) % P.length], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / (C * 0.4)));
          for (let s = 0; s <= n; s++) mark(a.x + (b.x - a.x) * s / n, a.z + (b.z - a.z) * s / n);
        }
        if (P.length < 3) return;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        P.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
        if (x1 - x0 < C || z1 - z0 < C) return;
        for (let x = x0 + C * 0.5; x < x1; x += C * 0.5) {
          for (let z = z0 + C * 0.5; z < z1; z += C * 0.5) {
            let inside = false;
            for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
              if ((P[i].z > z) !== (P[j].z > z) && x < (P[j].x - P[i].x) * (z - P[i].z) / ((P[j].z - P[i].z) || 1e-9) + P[i].x) inside = !inside;
            }
            if (inside) mark(x, z);
          }
        }
      };
      const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), im = new THREE.Matrix4(), mw = new THREE.Matrix4();
      let any = false;
      group.traverseVisible((m) => {
        if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return;
        const pos = m.geometry.attributes.position, idx = m.geometry.index;
        const triCount = idx ? idx.count / 3 : pos.count / 3;
        const copies = m.isInstancedMesh ? m.count : 1;
        for (let c = 0; c < copies; c++) {
          if (m.isInstancedMesh) { m.getMatrixAt(c, im); mw.multiplyMatrices(m.matrixWorld, im); } else mw.copy(m.matrixWorld);
          for (let t = 0; t < triCount; t++) {
            const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
            va.fromBufferAttribute(pos, ia).applyMatrix4(mw); vb.fromBufferAttribute(pos, ib).applyMatrix4(mw); vc.fromBufferAttribute(pos, ic).applyMatrix4(mw);
            if (Math.max(va.y, vb.y, vc.y) < y0 || Math.min(va.y, vb.y, vc.y) > y1) continue;
            let P = [{ x: va.x - ox, y: va.y, z: va.z - oz }, { x: vb.x - ox, y: vb.y, z: vb.z - oz }, { x: vc.x - ox, y: vc.y, z: vc.z - oz }];
            P = clipY(P, y0, true); if (P.length < 2) continue;
            P = clipY(P, y1, false); if (P.length < 2) continue;
            drawPoly(P); any = true;
          }
        }
      });
      const h = Math.max(4, bb.max.y - Math.max(0, bb.min.y));
      restore();
      if (!any) return null;
      // Close gaps narrower than a car: dilate one cell, fill what the outside cannot reach, erode.
      const at = (g, i, j) => i >= 0 && j >= 0 && i < nx && j < nz && g[j * nx + i] === 1;
      const dil = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        let v = 0;
        for (let dj = -1; dj <= 1 && !v; dj++) for (let di = -1; di <= 1 && !v; di++) if (at(grid, i + di, j + dj)) v = 1;
        dil[j * nx + i] = v;
      }
      const outside = new Uint8Array(nx * nz), stack = [];
      for (let i = 0; i < nx; i++) { stack.push(i, (nz - 1) * nx + i); }
      for (let j = 0; j < nz; j++) { stack.push(j * nx, j * nx + nx - 1); }
      while (stack.length) {
        const k = stack.pop();
        if (outside[k] || dil[k]) continue;
        outside[k] = 1;
        const i = k % nx, j = (k - i) / nx;
        if (i > 0) stack.push(k - 1); if (i < nx - 1) stack.push(k + 1);
        if (j > 0) stack.push(k - nx); if (j < nz - 1) stack.push(k + nx);
      }
      const filled = new Uint8Array(nx * nz);
      for (let k = 0; k < nx * nz; k++) filled[k] = outside[k] ? 0 : 1;
      const solid = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (!filled[j * nx + i]) continue;
        let all = true;
        for (let dj = -1; dj <= 1 && all; dj++) for (let di = -1; di <= 1 && all; di++) if (!at(filled, i + di, j + dj)) all = false;
        if (all || grid[j * nx + i]) solid[j * nx + i] = 1;
      }
      // Drop specks, pieces no more than two cells (3 m) across: a lamp, a flag pole or a sign is
      // not a wall to stop a car.
      const comp = new Int32Array(nx * nz).fill(-1);
      for (let k0 = 0; k0 < nx * nz; k0++) {
        if (!solid[k0] || comp[k0] >= 0) continue;
        const members = [k0]; comp[k0] = k0;
        let i0 = nx, i1 = -1, j0 = nz, j1 = -1;
        for (let q = 0; q < members.length; q++) {
          const k = members[q], i = k % nx, j = (k - i) / nx;
          i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
            const kk = jj * nx + ii;
            if (solid[kk] && comp[kk] < 0) { comp[kk] = k0; members.push(kk); }
          }
        }
        if (i1 - i0 < 2 && j1 - j0 < 2) members.forEach((k) => { solid[k] = 0; });
      }
      // Merge cells into boxes: runs along each row, stacked while the next row has the same run.
      const boxes = [], open = new Map();
      for (let j = 0; j <= nz; j++) {
        const runs = new Set();
        if (j < nz) {
          let i = 0;
          while (i < nx) {
            if (!solid[j * nx + i]) { i++; continue; }
            const s = i; while (i < nx && solid[j * nx + i]) i++;
            runs.add(s + ',' + (i - 1));
          }
        }
        for (const [key, r] of open) if (!runs.has(key)) { boxes.push(r); open.delete(key); }
        runs.forEach((key) => {
          if (open.has(key)) open.get(key).j1 = j;
          else { const [a, b] = key.split(',').map(Number); open.set(key, { i0: a, i1: b, j0: j, j1: j }); }
        });
      }
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      return boxes.map((r) => {
        const lcx = minX + (r.i0 + r.i1 + 1) * 0.5 * C, lcz = minZ + (r.j0 + r.j1 + 1) * 0.5 * C;
        const lw = (r.i1 - r.i0 + 1) * 0.5 * C, ld = (r.j1 - r.j0 + 1) * 0.5 * C;
        return {
          cx: ox + lcx * cs + lcz * sn, cz: oz - lcx * sn + lcz * cs, lw, ld, h, yaw,
          ex: Math.abs(lw * cs) + Math.abs(ld * sn), ez: Math.abs(lw * sn) + Math.abs(ld * cs)
        };
      });
    }

    // Register the same measured, car-height wall geometry for all mesh-built city buildings.
    function registerMeasuredWalls(walls) {
      if (!walls) return;
      walls.forEach((w) => PhysicsArena.registerBuildingBox(w.cx, w.cz, w.ex * 2, w.ez * 2, w.h, { yaw: w.yaw, lw: w.lw, ld: w.ld, exact: true }));
    }

    function buildCityLandmarkAttractions(city, attractionsList, parentGroup, rawNodes, rawEdges) {
      world.animatedAttractions = [];
      world.landmarkSpots = [];
      attractionsList.forEach((attr, idx) => {
        let lx = attr.x, lz = attr.z;
        const isDriveThroughArch = (attr.kind === 'arc_de_triomphe' || attr.kind === 'roman_triumph_arch' || attr.kind === 'torii_shrine_avenue' || attr.kind === 'arc_triomphe');
        if (!isDriveThroughArch && Array.isArray(rawEdges) && Array.isArray(rawNodes)) {
          for (let pass = 0; pass < 3; pass++) {
            let pushed = false;
            for (let i = 0; i < rawEdges.length; i++) {
              const re = rawEdges[i];
              const na = rawNodes[re.a], nb = rawNodes[re.b];
              if (!na || !nb) continue;
              const dx = nb.x - na.x, dz = nb.z - na.z;
              const len = Math.hypot(dx, dz);
              if (len < 1) continue;
              let t = ((lx - na.x) * dx + (lz - na.z) * dz) / (len * len);
              t = Math.max(0, Math.min(1, t));
              const px = na.x + dx * t, pz = na.z + dz * t;
              const dist = Math.hypot(lx - px, lz - pz);
              const minClear = (re.halfW || 8.5) + 13.5;
              if (dist < minClear) {
                const nx = dist > 0.2 ? (lx - px) / dist : (-dz / len);
                const nz = dist > 0.2 ? (lz - pz) / dist : (dx / len);
                lx = px + nx * (minClear + 2.0);
                lz = pz + nz * (minClear + 2.0);
                pushed = true;
              }
            }
            if (!pushed) break;
          }
        }

        const built = CityAttractionFactory.buildAttraction(attr, city, idx);
        built.group.position.set(lx, 0, lz);
        // Sculpted models have a front (+Z): turn it toward the nearest road so players see it.
        if (built.fromModel && !isDriveThroughArch && Array.isArray(rawEdges) && Array.isArray(rawNodes)) {
          let best = Infinity, fx = 0, fz = 0;
          for (let i = 0; i < rawEdges.length; i++) {
            const re = rawEdges[i], na = rawNodes[re.a], nb = rawNodes[re.b];
            if (!na || !nb) continue;
            const dx = nb.x - na.x, dz = nb.z - na.z, len2 = dx * dx + dz * dz;
            if (len2 < 1) continue;
            const t = Math.max(0, Math.min(1, ((lx - na.x) * dx + (lz - na.z) * dz) / len2));
            const px = na.x + dx * t, pz = na.z + dz * t, d = Math.hypot(lx - px, lz - pz);
            if (d < best) { best = d; fx = px - lx; fz = pz - lz; }
          }
          if (best < Infinity && Math.hypot(fx, fz) > 0.5) built.group.rotation.y = Math.atan2(fx, fz);
        }
        parentGroup.add(built.group);
        world.landmarkSpots.push({ name: attr.nameEn || attr.name, nameKo: attr.name, x: lx, z: lz, model: !!built.fromModel });
        if (built.anim && built.anim.type !== 'none') world.animatedAttractions.push(built.anim);

        const labelY = (attr.kind.includes('tower') || attr.kind === 'eiffel_grand' || attr.kind === 'one_world_spire' || attr.kind === 'big_ben_clock' || attr.kind === 'lct_triple_towers' || attr.kind === 'burj_khalifa') ? 90 : 38;
        const dispTitle = app.lang === 'en' ? (attr.nameEn || attr.name) : attr.name;
        const sp = makePlaceLabelSprite(dispTitle, attr.icon, '#fbbf24');
        sp.position.set(lx, labelY, lz);
        parentGroup.add(sp);
        world.placeSprites.push(sp);

        // Collide with what the model shows at a car's height: its walls, pillars and legs.
        // Openings a car fits through (an arch, between the legs of a tower) stay open.
        let walls = landmarkWallBoxes(built.group);
        // A drive-through arch is meant to be driven through: turn it so its passage runs along the
        // road under it (of the turns along and across the nearest road, the one whose pillars
        // stand on the least road), rather than leaving a pillar across the carriageway.
        if (walls && isDriveThroughArch && Array.isArray(rawEdges) && Array.isArray(rawNodes)) {
          const samples = [];
          rawEdges.forEach((re) => {
            const na = rawNodes[re.a], nb = rawNodes[re.b];
            if (!na || !nb) return;
            const len = Math.hypot(nb.x - na.x, nb.z - na.z);
            for (let d = 0; d <= len; d += 1.5) {
              const x = na.x + (nb.x - na.x) * d / (len || 1), z = na.z + (nb.z - na.z) * d / (len || 1);
              if (Math.hypot(x - lx, z - lz) < 45) samples.push({ x, z, re });
            }
          });
          const onRoad = (ws) => samples.filter((p) => ws.some((w) => {
            const dx = p.x - w.cx, dz = p.z - w.cz, c = Math.cos(w.yaw), sn = Math.sin(w.yaw);
            return Math.abs(dx * c - dz * sn) < w.lw + 1.25 && Math.abs(dx * sn + dz * c) < w.ld + 1.25;
          })).length;
          let near = null, nd = Infinity;
          samples.forEach((p) => { const d = Math.hypot(p.x - lx, p.z - lz); if (d < nd) { nd = d; near = p.re; } });
          if (near && onRoad(walls) > 0) {
            const na = rawNodes[near.a], nb = rawNodes[near.b], along = Math.atan2(nb.x - na.x, nb.z - na.z);
            let best = { yaw: built.group.rotation.y, walls, n: onRoad(walls) };
            [along, along + Math.PI / 2].forEach((yaw) => {
              built.group.rotation.y = yaw;
              const ws = landmarkWallBoxes(built.group);
              const n = ws ? onRoad(ws) : Infinity;
              if (n < best.n) best = { yaw, walls: ws, n };
            });
            built.group.rotation.y = best.yaw; built.group.updateMatrixWorld(true);
            walls = best.walls;
          }
        }
        if (walls) {
          registerMeasuredWalls(walls);
        } else if (!isDriveThroughArch) {
          PhysicsArena.registerBuildingBox(lx, lz, 13, 13, 45);
        }
      });
    }

    // Frees the GPU buffers of the previous city. Without this every stage left its
    // geometries, materials and canvas textures behind (about 1,500 geometries a stage), which
    // ends in an out-of-memory crash on phones after a long session. Shared textures (Tex) stay;
    // anything that is drawn again later is simply uploaded again.
    function disposeCityObjects(group, borrowed = []) {
      const shared = new Set(borrowed);
      try { Object.keys(Tex).forEach((k) => { if (Tex[k] && Tex[k].isTexture) shared.add(Tex[k]); }); } catch (err) {}
      const geos = new Set(), mats = new Set(), texs = new Set(), instances = new Set();
      const roots = Array.isArray(group) ? group : [group];
      roots.forEach((root) => root.traverse((o) => {
        // Sprite uses one internal quad shared by every Sprite in three.js.
        if (o.geometry && !o.isSprite && !shared.has(o.geometry)) geos.add(o.geometry);
        if (o.isInstancedMesh) instances.add(o);
        const ms = (Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []))
          .concat([o.customDepthMaterial, o.customDistanceMaterial].filter(Boolean));
        ms.forEach((m) => {
          if (shared.has(m)) return;
          mats.add(m);
          for (const k in m) { const v = m[k]; if (v && v.isTexture && !shared.has(v)) texs.add(v); }
          if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture && !shared.has(v)) texs.add(v); }
        });
      }));
      // InstancedMesh has additional per-instance GPU attributes.
      instances.forEach((o) => { try { o.dispose(); } catch (err) {} });
      geos.forEach((g) => { try { g.dispose(); } catch (err) {} });
      mats.forEach((m) => { try { m.dispose(); } catch (err) {} });
      texs.forEach((t) => { try { t.dispose(); } catch (err) {} });
      return { geos: geos.size, mats: mats.size, texs: texs.size };
    }

    // Resources borrowed by clones/other still-live instances. They are
    // not the retiring object's to dispose (including shared material maps).
    function cityResourceRefs(roots) {
      const refs = new Set();
      roots.filter(Boolean).forEach(root => root.traverse(o => {
        if (o.geometry) refs.add(o.geometry);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.filter(Boolean).forEach(m => {
          refs.add(m);
          for (const k in m) if (m[k] && m[k].isTexture) refs.add(m[k]);
          if (m.uniforms) for (const k in m.uniforms) {
            const v = m.uniforms[k] && m.uniforms[k].value;
            if (v && v.isTexture) refs.add(v);
          }
        });
      }));
      return [...refs];
    }

    // Permanent removal of transient city effects: dispose before detaching, or the
    // city rebuild can no longer find their GPU resources. Borrowed geometry, materials
    // and textures belong to the caller's cache, not to an individual effect. Already
    // detached roots were retired (or swept by buildCityOpenWorld) and need no second disposal.
    function retireCityObjects(objects, borrowed = [], owner = null) {
      const roots = [...new Set(objects.filter((o) => o && o.parent))];
      if (!roots.length) return;
      // Nested props can still have a parent after the city graph was swept.
      // With an owner supplied, only release resources still in its live graph.
      const live = owner ? roots.filter((o) => {
        while (o && o !== owner) o = o.parent;
        return o === owner;
      }) : roots;
      if (live.length) disposeCityObjects(live, borrowed);
      roots.forEach((o) => { if (o.parent) o.parent.remove(o); });
    }

    // Map data arrives as many separate pieces: ways that cross without sharing a node, short
    // stubs, and segments under 3 m that are dropped when edges are built. Left alone, the city is
    // dozens of small road islands (London: 25 km of road, the largest connected piece 2.6 km), so
    // traffic and monsters circle inside one block. This joins the pieces where roads visibly meet:
    // nodes closer than 3 m are merged, and each dead end is linked to the nearest road node within
    // 14 m. Real dead ends further away stay as they are.
    function knitRoadNetwork(nodes, edges) {
      const N = nodes.length, par = new Int32Array(N); for (let i = 0; i < N; i++) par[i] = i;
      const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const len = (a, b) => (nodes[a] && nodes[b]) ? Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z) : 1e9;
      edges.forEach((e) => { if (!e.isBridge && len(e.a, e.b) < 3) { const ra = find(e.a), rb = find(e.b); if (ra !== rb) par[rb] = ra; } });
      const seen = new Set(), out = [];
      const add = (e) => {
        const a = find(e.a), b = find(e.b); if (a === b || len(a, b) < 3) return;
        const k = a < b ? a + ':' + b : b + ':' + a; if (seen.has(k)) return; seen.add(k);
        out.push(Object.assign({}, e, { a, b }));
      };
      edges.forEach(add);
      const deg = new Int32Array(N), wide = new Float32Array(N), nb = new Map();
      out.forEach((e) => { deg[e.a]++; deg[e.b]++; wide[e.a] = Math.max(wide[e.a], e.halfW || 7.8); wide[e.b] = Math.max(wide[e.b], e.halfW || 7.8);
        (nb.get(e.a) || nb.set(e.a, new Set()).get(e.a)).add(e.b); (nb.get(e.b) || nb.set(e.b, new Set()).get(e.b)).add(e.a); });
      const CELL = 16, grid = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
      for (let i = 0; i < N; i++) if (deg[i] > 0 && find(i) === i) { const k = key(nodes[i].x, nodes[i].z); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
      const firstHop = (i) => (nb.get(i) ? [...nb.get(i)] : []);
      for (let i = 0; i < N; i++) {
        if (deg[i] !== 1 || find(i) !== i) continue;
        const p = nodes[i], gx = Math.floor(p.x / CELL), gz = Math.floor(p.z / CELL);
        // Skip the node itself and the next two nodes back along its own road.
        const own = new Set([i]); firstHop(i).forEach((j) => { own.add(j); firstHop(j).forEach((k) => own.add(k)); });
        let best = -1, bd = 14;
        for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) (grid.get((gx + ox) + ',' + (gz + oz)) || []).forEach((j) => {
          if (own.has(j)) return; const d = len(i, j); if (d < bd) { bd = d; best = j; }
        });
        if (best < 0) continue;
        const base = out.find((e) => e.a === i || e.b === i) || {};
        add({ a: i, b: best, halfW: Math.min(wide[i] || 7.8, wide[best] || 7.8), name: base.name || 'Link', surface: base.surface, isNarrow: !!base.isNarrow, isBridge: false, isLink: true });
        deg[i]++; deg[best]++;
      }
      // Roads that end against the side of another road (a T junction without a shared node):
      // split that road at the closest point and link the end to it.
      const SC = 24, sgrid = new Map(), skey = (x, z) => Math.floor(x / SC) + ',' + Math.floor(z / SC);
      const indexSeg = (ei) => { const e = out[ei], A = nodes[e.a], B = nodes[e.b];
        for (let x = Math.floor(Math.min(A.x, B.x) / SC); x <= Math.floor(Math.max(A.x, B.x) / SC); x++)
          for (let z = Math.floor(Math.min(A.z, B.z) / SC); z <= Math.floor(Math.max(A.z, B.z) / SC); z++) { const k = x + ',' + z; (sgrid.get(k) || sgrid.set(k, []).get(k)).push(ei); } };
      for (let ei = 0; ei < out.length; ei++) indexSeg(ei);
      for (let i = 0; i < N; i++) {
        if (deg[i] !== 1 || find(i) !== i) continue;
        const p = nodes[i], gx = Math.floor(p.x / SC), gz = Math.floor(p.z / SC);
        let best = -1, bd = 18, bt = 0;
        for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) (sgrid.get((gx + ox) + ',' + (gz + oz)) || []).forEach((ei) => {
          const e = out[ei]; if (!e || e.dead || e.a === i || e.b === i || e.isBridge) return;
          const A = nodes[e.a], B = nodes[e.b], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz; if (L2 < 1) return;
          const t = ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2; if (t <= 0.08 || t >= 0.92) return;
          const d = Math.hypot(A.x + dx * t - p.x, A.z + dz * t - p.z); if (d < bd) { bd = d; best = ei; bt = t; }
        });
        if (best < 0) continue;
        const e = out[best], A = nodes[e.a], B = nodes[e.b];
        const m = nodes.length; nodes.push({ id: m, x: A.x + (B.x - A.x) * bt, z: A.z + (B.z - A.z) * bt }); par.length; // new junction node
        e.dead = true;
        const e1 = Object.assign({}, e, { a: e.a, b: m }), e2 = Object.assign({}, e, { a: m, b: e.b }); delete e1.dead; delete e2.dead;
        out.push(e1, e2); indexSeg(out.length - 2); indexSeg(out.length - 1);
        const base = out.find((q) => !q.dead && (q.a === i || q.b === i)) || {};
        out.push({ a: i, b: m, halfW: Math.min(wide[i] || 7.8, e.halfW || 7.8), name: base.name || 'Link', surface: base.surface, isNarrow: !!base.isNarrow, isBridge: false, isLink: true });
        indexSeg(out.length - 1); deg[i]++;
      }
      // Islands: pieces still separate after that (often cut at the edge of the map tile) are
      // joined to a neighbouring piece by the shortest clear link up to 70 m, never through a
      // building or over water.
      let live = out.filter((e) => !e.dead);
      const clear = (A, B) => {
        for (let k = 1; k < 8; k++) {
          const x = A.x + (B.x - A.x) * k / 8, z = A.z + (B.z - A.z) * k / 8;
          if ((world.waterRects || []).some((w) => w.hw !== undefined && Math.abs(x - w.cx) < w.hw && Math.abs(z - w.cz) < w.hd)) return false;
          if (inBay(x, z)) return false;
          const list = PhysicsArena.buildingGrid && PhysicsArena.buildingGrid[Math.floor(x / 75) + ',' + Math.floor(z / 75)];
          if (list && list.some((bi) => PhysicsArena.bldOverlap(PhysicsArena.buildings[bi], x, z, 2.5))) return false;
        }
        return true;
      };
      for (let round = 0; round < 6; round++) {
        const M = nodes.length, cp = new Int32Array(M).fill(-1), adj = new Map(), clen = [];
        // Wide roads only: monsters and traffic cannot use the narrow shortcut alleys.
        live.forEach((e) => { if (e.isNarrow) return; (adj.get(e.a) || adj.set(e.a, []).get(e.a)).push(e); (adj.get(e.b) || adj.set(e.b, []).get(e.b)).push(e); });
        let cid = 0;
        adj.forEach((_, s0) => { if (cp[s0] >= 0) return; let L = 0; const st = [s0]; cp[s0] = cid;
          while (st.length) { const n = st.pop(); adj.get(n).forEach((e) => { L += len(e.a, e.b) / 2; const o = e.a === n ? e.b : e.a; if (cp[o] < 0) { cp[o] = cid; st.push(o); } }); }
          clen.push(L); cid++; });
        if (cid < 2) break;
        const CG = 70, ng = new Map(); adj.forEach((_, n) => { const k = Math.floor(nodes[n].x / CG) + ',' + Math.floor(nodes[n].z / CG); (ng.get(k) || ng.set(k, []).get(k)).push(n); });
        const bestFor = new Map();
        adj.forEach((_, n) => { const c0 = cp[n]; if (clen[c0] < 60) return; const P = nodes[n], gx = Math.floor(P.x / CG), gz = Math.floor(P.z / CG);
          for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) (ng.get((gx + ox) + ',' + (gz + oz)) || []).forEach((j) => {
            const c1 = cp[j]; if (c1 === c0 || clen[c1] < 60) return; const d = len(n, j); if (d > 70) return;
            const small = clen[c0] <= clen[c1] ? c0 : c1;
            (bestFor.get(small) || bestFor.set(small, []).get(small)).push({ a: n, b: j, d });
          }); });
        let added = 0;
        const tries = [];
        bestFor.forEach((list) => { list.sort((x, y) => x.d - y.d); tries.push(...list.slice(0, 12)); });
        tries.sort((x, y) => x.d - y.d).forEach((L) => {
          if (cp[L.a] === cp[L.b] || !clear(nodes[L.a], nodes[L.b])) return;
          const ea = adj.get(L.a)[0], eb = adj.get(L.b)[0];
          live.push({ a: L.a, b: L.b, halfW: Math.min(ea.halfW || 7.8, eb.halfW || 7.8), name: ea.name || 'Link', surface: ea.surface, isNarrow: false, isBridge: false, isLink: true });
          const from = cp[L.b], to = cp[L.a]; for (let q = 0; q < M; q++) if (cp[q] === from) cp[q] = to;   // keep this round consistent
          added++;
        });
        if (!added) break;
      }
      return live;
    }

    async function buildCityOpenWorld(city, isCurrent = () => true) {
      if (!isCurrent()) return;
      InstanceMirror.reset();
      if (typeof RoadFeel !== 'undefined') RoadFeel.reset(city);
      disposeCityObjects(cityWorldGroup);
      while (cityWorldGroup.children.length > 0) {
        cityWorldGroup.remove(cityWorldGroup.children[0]);
      }
      PhysicsArena.resetCityPhysics();

      world.nodes = []; world.edges = []; world.spatialGrid = {}; world._roofProps = 0; world._kitFacadeMats = null; world._kitProps = 0;
      world.waterRects = []; world.waterMeshes = []; world.waterShaderMats = []; world.bay = null;
      world.watercraft = []; world.animatedAttractions = []; world.boss = null; world.rampageVictims = [];
      if (typeof StageFlow !== 'undefined') StageFlow.boss = null;   // the last city's monster is not held over into this one
      world.trams = []; world.items = []; world.narrowGates = []; world.fordZones = []; world.navChevrons = [];
      if (typeof StreetProps !== 'undefined') StreetProps.clear();
      world.bossProjectiles = []; world.flyingArmorParts = []; world.skyBirds = []; world.shatterFireballs = [];
      world.destinations = [{ id: 'stage-1', name: city.name, x: 0, z: 0, nodeIdx: 0 }];
      LiveAtmosphere.resetCity();
      world.placeSprites = []; world.gpsPathPoints = [];
      if (typeof FloraLOD !== 'undefined') FloraLOD.reset();
      world.startEdgeRef = null; world.asphaltMaterial = null; world._crosswalkMat = null;

      mapRotRad = ((city && city.mapRotDeg) || 0) * Math.PI / 180;
      const attractionsList = getEffectiveCityAttractions(city);

      const sand = typeof HorizonView !== 'undefined' ? HorizonView.sand(city) : null;   // Cairo and Dubai
      const baseGround = new THREE.Mesh(
        new THREE.PlaneGeometry(7200, 7200).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: sand || (city.plainGround ? null : Tex.ground), color: sand ? 0xffffff : (city.groundHex || 0x2f6f44), roughness: 0.92, depthWrite: true })
      );
      baseGround.renderOrder = -10; baseGround.position.y = -0.10; baseGround.receiveShadow = true;
      if (!city.isFinal) LookShading.ground(baseGround.material, sand ? 0.3 : 1);
      cityWorldGroup.add(baseGround);
      world.baseGround = baseGround;
      buildDistantHorizonPanorama(city, cityWorldGroup);
      if (typeof CityProps !== 'undefined') CityProps.begin(city);

      CloudField.build(cityWorldGroup);

      const loadingBanner = document.getElementById('osmLoadingBanner');
      loadingBanner.classList.remove('hidden');
      TourScope.runEffect(loadingBanner, () => loadingBanner.classList.add('hidden'));
      // Sculpted monster bodies for this stage load alongside the map.
      let monsterThemes = [];
      try {
        monsterThemes = [(getEffectiveBossSpec(city) || {}).cityTheme];
        if (city.bonusKind === 'grandprix' && typeof GrandPrix !== 'undefined') monsterThemes = monsterThemes.concat(GrandPrix._pickRivals().map((c) => c.boss && c.boss.cityTheme));
      } catch (err) {}
      MonsterModelVault.keepOnly(monsterThemes);
      const monsterLoad = MonsterModelVault.ensureMany(monsterThemes, 8000);
      const landmarkLoad = typeof LandmarkVault !== 'undefined' ? Promise.all([LandmarkVault.ensureCity(city, 8000), VehicleVault.ensureCity(city, 8000), CityKit.ensureCity(city, 8000)]) : Promise.resolve();
      // Ending playback can be skipped while the async assets are loading.
      // Do not populate a shared world that now belongs to another scene.
      const task = TourScope.task('run', isCurrent);
      let liveElements = null;
      try {
        liveElements = city.noOsm ? null : await task.until(fetchRealOsmOpenWorld(city.lat, city.lon, city.id));
        await task.until(monsterLoad);
        await task.until(landmarkLoad);
      } catch (e) { if (TourScope.ended(e)) return; throw e; }
      if (!task.valid()) return;
      TourScope.releaseRunEffect(loadingBanner);

      let rawNodes = [], rawEdges = [], extrudedOsmBuildings = 0;

      if (liveElements) {
        const nodeMap = new Map();
        function getOrAddNode(lat, lon) {
          const p = projectLatLonMeters(lat, lon, city.lat, city.lon);
          const key = `${Math.round(p.x / 4.5)},${Math.round(p.z / 4.5)}`;
          if (nodeMap.has(key)) return nodeMap.get(key);
          const idx = rawNodes.length;
          rawNodes.push({ id: idx, x: p.x, z: p.z });
          nodeMap.set(key, idx);
          return idx;
        }

        liveElements.forEach((el) => {
          if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) return;
          const tags = el.tags || {};
          if (!tags.highway) return;
          const hw = tags.highway;
          const isPedNarrow = (hw === 'pedestrian' || hw === 'footway' || hw === 'path');
          const isGravelOsm = (tags.surface === 'gravel' || tags.surface === 'unpaved' || hw === 'track' || ((city.regionType === 'countryside' || city.regionType === 'mountain_pass') && hw !== 'primary' && hw !== 'trunk'));
          // Grand avenues get 3 lanes each way (30 m), secondary 2 lanes, residential 2 narrower lanes.
          const halfW = isPedNarrow ? 2.65 : ((hw === 'motorway' || hw === 'trunk' || hw === 'primary') ? 14.5
            : (hw === 'secondary' || hw === 'tertiary') ? 10.4 : 8.8);
          const rName = app.lang === 'en' ? (tags['name:en'] || tags.name || 'Blvd') : (tags['name:ko'] || tags.name || '대로');
          const isOsmBridge = (tags.bridge === 'yes' || tags.bridge === 'viaduct');
          for (let i = 0; i < el.geometry.length - 1; i++) {
            const g1 = el.geometry[i], g2 = el.geometry[i + 1];
            const a = getOrAddNode(g1.lat, g1.lon), b = getOrAddNode(g2.lat, g2.lon);
            if (a !== b) rawEdges.push({
              a, b, halfW, name: rName, isBridge: isOsmBridge,
              surface: isGravelOsm ? 'gravel' : 'asphalt',
              isNarrow: isPedNarrow,
              hasTramRail: Boolean(city.hasTram && (hw === 'primary' || hw === 'secondary'))
            });
          }
        });

        liveElements.forEach((el) => {
          if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 4) return;
          const tags = el.tags || {};
          if (!tags.building || extrudedOsmBuildings >= 210) return;
          const pts2D = el.geometry.map((g) => projectLatLonMeters(g.lat, g.lon, city.lat, city.lon));
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          const shape = new THREE.Shape();
          pts2D.forEach((pt, idx) => {
            if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
            if (pt.z < minZ) minZ = pt.z; if (pt.z > maxZ) maxZ = pt.z;
            if (idx === 0) shape.moveTo(pt.x, -pt.z); else shape.lineTo(pt.x, -pt.z);
          });
          const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
          const bw = maxX - minX, bd = maxZ - minZ;
          if (bw < 4 || bd < 4 || bw > 95 || bd > 95) return;
          if (attractionsList.some((at) => Math.hypot(cx - at.x, cz - at.z) < 38)) return;
          const approxRad = Math.hypot(bw * 0.42, bd * 0.42);
          if (!isFootprintClearOfRawRoads(cx, cz, approxRad, rawNodes, rawEdges, 2.6)) return;

          let bh = parseFloat(tags.height);
          if (!isFinite(bh)) {
            const lv = parseFloat(tags['building:levels']);
            bh = isFinite(lv) ? lv * 3.5 : (tags.building === 'apartments' ? 32 : 16 + (extrudedOsmBuildings % 22));
          }
          bh = Math.max(6, Math.min(125, bh)) + (extrudedOsmBuildings % 11) * 0.04;
          // Facades from the city kit (24 m x 48 m tiles, night window masks, a ground-floor strip
          // and a roof tile); the generated textures remain the fallback.
          const kitFac = CityKit.facadeFor(city, bh, extrudedOsmBuildings);
          const extGeo = new THREE.ExtrudeGeometry(shape, { depth: bh, bevelEnabled: false });
          const bUv = extGeo.attributes.uv, vScale = kitFac ? 48 : 42;
          if (bUv) { for (let ui = 0; ui < bUv.count; ui++) bUv.setXY(ui, bUv.getX(ui) / 24, bUv.getY(ui) / vScale); }
          wallUvFromHeight(extGeo, vScale, false);
          extGeo.rotateX(-Math.PI / 2);
          const isEuro = (city.id === 'paris-eiffel' || city.id === 'london-westminster' || city.id === 'rome-colosseum');
          const facTex = kitFac ? kitFac.color : (isEuro ? Tex.euroStone : (bh > 34 ? Tex.glassTower : Tex.aptBlock));
          const kitMats = world._kitFacadeMats || (world._kitFacadeMats = new Map());
          const matFor = (key, make) => { if (!kitMats.has(key)) kitMats.set(key, make()); return kitMats.get(key); };
          const roofMat = kitFac && CityKit.roofTex
            ? matFor('roof', () => new THREE.MeshStandardMaterial({ map: CityKit.roofTex, roughness: 0.9 }))
            : new THREE.MeshStandardMaterial({ color: isEuro ? 0x9a3412 : 0xe2e8f0, roughness: 0.65 });
          const wallMat = kitFac
            ? matFor(facTex.uuid, () => new THREE.MeshStandardMaterial({ map: facTex, roughness: bh > 34 ? 0.3 : 0.75, metalness: facTex === (CityKit.facades.glass_tower || {}).color ? 0.25 : 0.02 }))
            : new THREE.MeshStandardMaterial({ map: facTex, roughness: 0.35, metalness: bh > 34 ? 0.30 : 0.08 });
          const bMesh = new THREE.Mesh(extGeo, [roofMat, wallMat]);
          bMesh.castShadow = true; bMesh.receiveShadow = true;
          cityWorldGroup.add(bMesh);
          if (kitFac && kitFac.ground) {
            // Ground floor: shop fronts and entrances on a 6 m ring just proud of the wall.
            const ring = CityKit.inflate(pts2D, 0.07), gShape = new THREE.Shape();
            ring.forEach((pt, i) => { if (i === 0) gShape.moveTo(pt.x, -pt.z); else gShape.lineTo(pt.x, -pt.z); });
            const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: 6, bevelEnabled: false });
            const gUv = gGeo.attributes.uv;
            for (let ui = 0; ui < gUv.count; ui++) gUv.setX(ui, gUv.getX(ui) / 24);
            wallUvFromHeight(gGeo, 6, true);
            gGeo.rotateX(-Math.PI / 2);
            const gMesh = new THREE.Mesh(gGeo, matFor(kitFac.ground.uuid, () => new THREE.MeshStandardMaterial({ map: kitFac.ground, roughness: 0.7 })));
            gMesh.receiveShadow = true;
            cityWorldGroup.add(gMesh);
          }
          // A few roof props on the flat tops of mid-rise blocks.
          if (kitFac && bh < 60 && bw > 14 && bd > 14 && (world._roofProps || 0) < 140) {
            const kinds = ['roof_ac_unit', 'roof_water_tank', 'roof_stair_hut', 'roof_antenna', 'roof_ac_unit', 'roof_garden'];
            const n = 1 + (extrudedOsmBuildings % 3);
            for (let k = 0; k < n; k++) {
              const kind = kinds[(extrudedOsmBuildings * 3 + k) % kinds.length];
              if (kind === 'roof_garden' && (bw < 22 || bd < 22)) continue;
              const rx = cx + (((extrudedOsmBuildings * 7 + k * 13) % 9) / 9 - 0.45) * bw * 0.5;
              const rz = cz + (((extrudedOsmBuildings * 11 + k * 5) % 9) / 9 - 0.45) * bd * 0.5;
              if (!CityKit.inside(pts2D, rx, rz) || !CityKit.inside(pts2D, rx + 3, rz) || !CityKit.inside(pts2D, rx - 3, rz) || !CityKit.inside(pts2D, rx, rz + 3) || !CityKit.inside(pts2D, rx, rz - 3)) continue;
              const rp = CityKit.mesh(kind);
              if (!rp) break;
              rp.position.set(rx, bh, rz); rp.rotation.y = ((extrudedOsmBuildings + k) % 4) * Math.PI / 2;
              rp.castShadow = false;
              cityWorldGroup.add(rp);
              world._roofProps = (world._roofProps || 0) + 1;
            }
          }
          // The collider is the real footprint, so the walls you see are the walls you hit.
          const poly = []; pts2D.forEach((pt) => poly.push(pt.x, pt.z));
          PhysicsArena.registerBuildingBox(cx, cz, bw, bd, bh, { poly });
          extrudedOsmBuildings++;
        });
      }

      if (rawEdges.length < 10) {
        const bp = (city.isTutorial || city.circuit) ? buildTrainingGroundBlueprint(city.circuit) : buildStructuredOpenWorldBlueprint(city, attractionsList);
        rawNodes = bp.nodes; rawEdges = bp.rawEdges;
        bp.buildings.forEach((b) => {
          const bRad = Math.hypot(b.w * 0.42, b.d * 0.42);
          if (!isFootprintClearOfRawRoads(b.cx, b.cz, bRad, rawNodes, rawEdges, 2.2)) return;
          const bObj = b.suburban
            ? KenneyKayKitFactory.makeSuburbanHouse(b.w, b.d, b.seed)
            : KenneyKayKitFactory.makeCommercialBuilding(b.w, b.d, b.h, b.seed);
          bObj.position.set(b.cx, 0, b.cz);
          cityWorldGroup.add(bObj);
          registerMeasuredWalls(landmarkWallBoxes(bObj));
        });
      }

      // Real road networks can reach past the decorative horizon ring (sparse places are baked with a
      // wider radius): clear silhouettes and hills that would stand on top of real roads.
      let roadReach = 0;
      rawNodes.forEach((n) => { const r = Math.hypot(n.x, n.z); if (r > roadReach) roadReach = r; });
      if (roadReach > 520) {
        cityWorldGroup.children.slice().forEach((ch) => {
          if (ch.userData && ch.userData.horizon && Math.hypot(ch.position.x, ch.position.z) < roadReach + 90) cityWorldGroup.remove(ch);
        });
      }

      if (!city.noWater) buildRealisticWaterfrontAndBridge(city, rawNodes, rawEdges, cityWorldGroup);
      buildCityLandmarkAttractions(city, attractionsList, cityWorldGroup, rawNodes, rawEdges);

      if (!city.isTutorial && !city.circuit) rawEdges = knitRoadNetwork(rawNodes, rawEdges);
      world.nodes = rawNodes.map((n) => ({ id: n.id, x: n.x, z: n.z, adj: [] }));
      const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.82, depthWrite: false });
      const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
      const asphaltMat = new THREE.MeshStandardMaterial({
        // A deep, slightly warm grey with little sky reflection, so the kerbs, lines and karts pop.
        map: Tex.asphaltFill, color: 0xb9b6b2,
        roughness: WEATHER_MODES[app.weatherIdx].id === 'rain' ? 0.22 : 0.9,
        metalness: WEATHER_MODES[app.weatherIdx].id === 'rain' ? 0.28 : 0.0,
        depthWrite: false
      });
      world.asphaltMaterial = asphaltMat;
      const gravelMat = new THREE.MeshStandardMaterial({ map: Tex.gravelRoad, roughness: 0.94, metalness: 0.02, depthWrite: false });
      const tramRailMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.22 });
      const laneLineMat = new THREE.MeshStandardMaterial({ map: Tex.road, roughness: 0.72, alphaTest: 0.42, depthWrite: false });

      rawEdges.forEach((re, rIdx) => {
        const na = world.nodes[re.a], nb = world.nodes[re.b];
        if (!na || !nb) return;
        const dx = nb.x - na.x, dz = nb.z - na.z, len = Math.hypot(dx, dz);
        if (len < 3) return;
        const eIdx = world.edges.length;
        // Ensure every city also has a couple of scenic gravel park/alley stretches so all 4 surfaces can be felt!
        const surfType = re.surface || ((!re.isBridge && rIdx % 9 === 4) ? 'gravel' : 'asphalt');
        const edgeObj = {
          a: re.a, b: re.b, ax: na.x, az: na.z, bx: nb.x, bz: nb.z,
          dx, dz, len, lenSq: len * len, nx: -dz / len, nz: dx / len,
          halfW: re.halfW || 7.8, name: re.name || 'Blvd',
          isBridge: Boolean(re.isBridge),
          isNarrow: Boolean(re.isNarrow),
          hasTramRail: Boolean(re.hasTramRail),
          isLink: Boolean(re.isLink),
          surface: surfType
        };
        world.edges.push(edgeObj);
        na.adj.push(eIdx); nb.adj.push(eIdx);
        addEdgeToSpatialGrid(eIdx, edgeObj);
      });

      const rawTreeCandidates = [], TREE_ROW = 4.6;   // metres from the road's edge to the street trees: room to run wide
      const sidewalkWidthPad = 1.85;
      // Racing kerbs along every road edge: the red and white band marks where the road ends.
      // Drawn just under the asphalt layer, so crossing roads and junctions cover them cleanly.
      const kerbMat = new THREE.MeshStandardMaterial({ map: Tex.kerb, roughness: 0.6, metalness: 0.02, depthWrite: false });
      const nodeMaxHW = world.nodes.map((n) => n.adj.reduce((m, ei) => Math.max(m, world.edges[ei].halfW), 0));
      let portalSignCount = 0, trafficLightCount = 0;

      world.edges.forEach((edgeObj, eIdx) => {
        const na = world.nodes[edgeObj.a], nb = world.nodes[edgeObj.b];
        const yaw = Math.atan2(edgeObj.dx, edgeObj.dz);
        const midX = (na.x + nb.x) * 0.5, midZ = (na.z + nb.z) * 0.5;
        const roadY = edgeObj.isBridge ? 0.24 : 0.02;

        // A bridge that ends at a crossing road (a T or a cross) stops where that road's asphalt begins:
        // its raised deck and surface would otherwise lie across the other road.
        const crossEnd = (n) => world.nodes[n].adj.length >= 3
          ? world.nodes[n].adj.reduce((m, ei) => (world.edges[ei] === edgeObj ? m : Math.max(m, world.edges[ei].halfW)), 0) : 0;
        const bEndA = edgeObj.isBridge ? crossEnd(edgeObj.a) : 0, bEndB = edgeObj.isBridge ? crossEnd(edgeObj.b) : 0;
        const surfLen = Math.max(1, edgeObj.len - bEndA - bEndB);
        const surfX = na.x + edgeObj.dx * ((bEndA + surfLen * 0.5) / edgeObj.len), surfZ = na.z + edgeObj.dz * ((bEndA + surfLen * 0.5) / edgeObj.len);
        if (edgeObj.isBridge) {
          const deck = new THREE.Mesh(new THREE.BoxGeometry((edgeObj.halfW + 1.6) * 2, 0.36, surfLen), bridgeDeckMat);
          deck.position.set(surfX, 0.05, surfZ); deck.rotation.y = yaw; deck.receiveShadow = true;
          cityWorldGroup.add(deck);
        } else {
          const swMesh = new THREE.Mesh(new THREE.PlaneGeometry((edgeObj.halfW + sidewalkWidthPad) * 2, edgeObj.len).rotateX(-Math.PI / 2), sidewalkMat);
          swMesh.renderOrder = -8; swMesh.receiveShadow = true; swMesh.position.set(midX, 0.015, midZ); swMesh.rotation.y = yaw;
          cityWorldGroup.add(swMesh);
        }

        if (!edgeObj.isBridge) {
          const kA = na.adj.length >= 2 ? nodeMaxHW[edgeObj.a] + sidewalkWidthPad : 0;
          const kB = nb.adj.length >= 2 ? nodeMaxHW[edgeObj.b] + sidewalkWidthPad : 0;
          const kLen = edgeObj.len - kA - kB;
          if (kLen > 5) {
            const kux = edgeObj.dx / edgeObj.len, kuz = edgeObj.dz / edgeObj.len, kMid = kA + kLen * 0.5;
            const kW = edgeObj.isNarrow ? 0.5 : 0.85;
            [-1, 1].forEach((sd) => {
              const kGeo = new THREE.PlaneGeometry(kW, kLen).rotateX(-Math.PI / 2);
              const kUv = kGeo.attributes.uv, kRep = Math.max(1, Math.round(kLen / 3.4));
              for (let k = 0; k < kUv.count; k++) kUv.setY(k, kUv.getY(k) * kRep);
              const kerb = new THREE.Mesh(kGeo, kerbMat);
              kerb.userData.batchWide = true;
              const off = sd * (edgeObj.halfW + kW * 0.5 - 0.18);
              kerb.renderOrder = -7.5; kerb.receiveShadow = true;
              kerb.position.set(na.x + kux * kMid + edgeObj.nx * off, 0.018, na.z + kuz * kMid + edgeObj.nz * off);
              kerb.rotation.y = yaw;
              cityWorldGroup.add(kerb);
            });
          }
        }

        const aspGeo = new THREE.PlaneGeometry(edgeObj.halfW * 2, surfLen).rotateX(-Math.PI / 2);
        const aUv = aspGeo.attributes.uv, aRep = Math.max(1, surfLen / 14);
        for (let k = 0; k < aUv.count; k++) aUv.setXY(k, aUv.getX(k) * 2, aUv.getY(k) * aRep);
        const aspMesh = new THREE.Mesh(aspGeo, edgeObj.surface === 'gravel' ? gravelMat : asphaltMat);
        aspMesh.renderOrder = edgeObj.isBridge ? -1 : -7;
        aspMesh.receiveShadow = true;
        aspMesh.position.set(surfX, roadY, surfZ);
        aspMesh.rotation.y = yaw;
        cityWorldGroup.add(aspMesh);

        // Twin Grooved Steel Tram Rails on European / SF Tram Boulevards!
        if (edgeObj.hasTramRail && !edgeObj.isNarrow) {
          [-0.95, 0.95].forEach((rx) => {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, edgeObj.len), tramRailMat);
            rail.position.set(midX + edgeObj.nx * rx, roadY + 0.015, midZ + edgeObj.nz * rx);
            rail.rotation.y = yaw;
            cityWorldGroup.add(rail);
          });
        }

        // Narrow Shortcut Alley Bollard Gate (`작은 길목` — Small Mounts Only)!
        if (edgeObj.isNarrow && edgeObj.len > 38 && world.narrowGates.length < 8) {
          [0.08, 0.92].forEach((gf) => {
            const gx = na.x + edgeObj.dx * gf, gz = na.z + edgeObj.dz * gf;
            const gate = KenneyKayKitFactory.makeNarrowShortcutGate();
            gate.position.set(gx, 0, gz);
            gate.rotation.y = yaw;
            cityWorldGroup.add(gate);
            world.narrowGates.push({ x: gx, z: gz, yaw, cd: 0 });
          });
        }

        // Scenic Shallow Creek / Splash Ford (`물길`) across 2 low road crossings!
        if (!edgeObj.isBridge && !edgeObj.isNarrow && edgeObj.len > 75 && world.fordZones.length < 2 && eIdx % 13 === 6) {
          const fordMesh = new THREE.Mesh(
            new THREE.CircleGeometry(edgeObj.halfW * 1.15, 24).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.52, depthWrite: false })
          );
          fordMesh.position.set(midX, roadY + 0.018, midZ);
          cityWorldGroup.add(fordMesh);
          world.fordZones.push({ x: midX, z: midZ, r: edgeObj.halfW * 1.15 });
        }

        const trimA = na.adj.length >= 2 ? (edgeObj.halfW + 3.4) : 1.5;
        const trimB = nb.adj.length >= 2 ? (edgeObj.halfW + 3.4) : 1.5;
        const markLen = edgeObj.len - trimA - trimB;
        if (markLen > 8) {
          const ux = edgeObj.dx / edgeObj.len, uz = edgeObj.dz / edgeObj.len;
          const mCenterDist = trimA + markLen * 0.5;
          const lineGeo = new THREE.PlaneGeometry((edgeObj.halfW - 0.35) * 2, markLen).rotateX(-Math.PI / 2);
          const lUv = lineGeo.attributes.uv, lRep = Math.max(1, markLen / 18);
          for (let k = 0; k < lUv.count; k++) lUv.setY(k, lUv.getY(k) * lRep);
          const lineMesh = new THREE.Mesh(lineGeo, laneLineMat);
          lineMesh.renderOrder = edgeObj.isBridge ? 0 : -6;
          lineMesh.position.set(na.x + ux * mCenterDist, roadY + 0.005, na.z + uz * mCenterDist);
          lineMesh.rotation.y = yaw;
          cityWorldGroup.add(lineMesh);
          // Planted median on grand avenues (visual only, drivable) so wide roads read as boulevards.
          if (edgeObj.halfW >= 13 && !edgeObj.isBridge && !edgeObj.hasTramRail) {
            if (!world._medianMat) world._medianMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 });
            if (!world._medianCurbMat) world._medianCurbMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
            const med = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, markLen * 0.96), world._medianMat);
            med.position.set(na.x + ux * mCenterDist, roadY + 0.06, na.z + uz * mCenterDist);
            med.rotation.y = yaw; med.receiveShadow = true;
            cityWorldGroup.add(med);
            [-0.82, 0.82].forEach((off) => {
              const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, markLen * 0.96), world._medianCurbMat);
              curb.position.set(na.x + ux * mCenterDist + edgeObj.nx * off, roadY + 0.05, na.z + uz * mCenterDist + edgeObj.nz * off);
              curb.rotation.y = yaw;
              cityWorldGroup.add(curb);
            });
          }
        }

        if (!edgeObj.isBridge && edgeObj.len >= 58 && portalSignCount < 14 && eIdx % 5 === 0) {
          const attrRef = attractionsList[portalSignCount % attractionsList.length];
          const aName = app.lang === 'en' ? (attrRef.nameEn || attrRef.name) : attrRef.name;
          const portal = makeHighwayGantryPortal(edgeObj.name, aName, edgeObj.halfW);
          portal.position.set(midX, 0, midZ); portal.rotation.y = yaw;
          cityWorldGroup.add(portal);
          portalSignCount++;
        }

        if (!edgeObj.isBridge && !edgeObj.isNarrow && edgeObj.len >= 40 && CityKit.has('bench') && (world._kitProps || 0) < 260) {
          // Street furniture on the sidewalk, between the trees: benches, bins, planters, hydrants,
          // bollards, and a bus shelter on wide roads. Placed later, once the map can say where is clear.
          const cycle = edgeObj.halfW >= 7 ? ['bench', 'bin', 'bus_shelter', 'planter_box', 'hydrant', 'bench', 'bollard'] : ['bench', 'bin', 'planter_box', 'hydrant', 'bollard'];
          for (let d = 31; d < edgeObj.len - 14; d += 52) {
            const frac = d / edgeObj.len, side = ((eIdx + d) % 2) ? 1 : -1, kind = cycle[(eIdx * 3 + Math.round(d / 52)) % cycle.length];
            const off = edgeObj.halfW + (kind === 'bus_shelter' ? 2.4 : 1.7);
            (world._kitPropSpots || (world._kitPropSpots = [])).push({ kind, x: na.x + edgeObj.dx * frac + edgeObj.nx * off * side, z: na.z + edgeObj.dz * frac + edgeObj.nz * off * side, tx: -edgeObj.nx * side, tz: -edgeObj.nz * side });
            world._kitProps = (world._kitProps || 0) + 1;
          }
        }
        if (!edgeObj.isBridge) {
          for (let d = 18; d < edgeObj.len - 16; d += 26) {
            const frac = d / edgeObj.len;
            const sx = na.x + edgeObj.dx * frac, sz = na.z + edgeObj.dz * frac;
            rawTreeCandidates.push({ x: sx + edgeObj.nx * (edgeObj.halfW + TREE_ROW), z: sz + edgeObj.nz * (edgeObj.halfW + TREE_ROW) });
            rawTreeCandidates.push({ x: sx - edgeObj.nx * (edgeObj.halfW + TREE_ROW), z: sz - edgeObj.nz * (edgeObj.halfW + TREE_ROW) });
          }
          // Ornate Curved-Arm Glowing Streetlamps & Sidewalk Café Parasols outside driving lanes!
          if (!edgeObj.isNarrow && edgeObj.len >= 48 && eIdx % 2 === 0 && CityKit.has('lamp_single')) {
            // City-kit street lamps: the arm reaches over the road, the head glows at night.
            const kind = edgeObj.halfW >= 9 && CityKit.has('lamp_double') ? 'lamp_double' : 'lamp_single';
            const head = CityKit.partCentre(kind, 'lamp_glow') || new THREE.Vector3(0, 5, 1);
            if (!world._kitPoolMat) world._kitPoolMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
            [0.28, 0.72].forEach((lf, lIdx) => {
              const sideS = lIdx === 0 ? 1 : -1;
              const lx = na.x + edgeObj.dx * lf + edgeObj.nx * (edgeObj.halfW + 1.55) * sideS;
              const lz = na.z + edgeObj.dz * lf + edgeObj.nz * (edgeObj.halfW + 1.55) * sideS;
              if (queryEnvironmentAt(lx, lz).onRoad) return;         // a pole stands on the sidewalk, never in another road
              const lamp = CityKit.mesh(kind);
              lamp.position.set(lx, 0, lz);
              // a double lamp reaches both ways (along the road); a single one reaches over the road
              lamp.rotation.y = kind === 'lamp_double' ? CityKit.yawFor(1, 0, edgeObj.dx, edgeObj.dz) : CityKit.yawFor(head.x, head.z, -edgeObj.nx * sideS, -edgeObj.nz * sideS);
              if (typeof CityProps !== 'undefined') CityProps.dressLamp(lamp);
              cityWorldGroup.add(lamp);
              if (typeof StreetProps !== 'undefined') StreetProps.add(lamp, lx, lz);
              LiveAtmosphere.registerLamp(world._kitPoolMat, lx - edgeObj.nx * sideS * 2.2, lz - edgeObj.nz * sideS * 2.2, cityWorldGroup);
            });
          } else if (!edgeObj.isNarrow && edgeObj.len >= 48 && eIdx % 2 === 0) {
            const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 });
            const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false });
            [0.28, 0.72].forEach((lf, lIdx) => {
              const sideS = lIdx === 0 ? 1 : -1;
              const lx = na.x + edgeObj.dx * lf + edgeObj.nx * (edgeObj.halfW + 1.55) * sideS;
              const lz = na.z + edgeObj.dz * lf + edgeObj.nz * (edgeObj.halfW + 1.55) * sideS;
              if (queryEnvironmentAt(lx, lz).onRoad) return;
              const lGrp = new THREE.Group();
              const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6), lampPoleMat); post.position.y = 2.6;
              const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), lampPoleMat); arm.position.set(-sideS * 0.45, 5.1, 0);
              const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lampBulbMat); globe.position.set(-sideS * 0.92, 4.95, 0);
              lGrp.add(post, arm, globe);
              LiveAtmosphere.registerLamp(lampBulbMat, lx - edgeObj.nx * sideS * 2.2, lz - edgeObj.nz * sideS * 2.2, cityWorldGroup);
              lGrp.position.set(lx, 0, lz);
              lGrp.rotation.y = yaw;
              cityWorldGroup.add(lGrp);
              if (typeof StreetProps !== 'undefined') StreetProps.add(lGrp, lx, lz);
            });
          }
        }
      });

      world.nodes.forEach((nd) => {
        if (nd.adj.length === 0) return;
        let maxHW = 6.0;
        nd.adj.forEach((ei) => { if (world.edges[ei].halfW > maxHW) maxHW = world.edges[ei].halfW; });
        const swCap = new THREE.Mesh(new THREE.CircleGeometry(maxHW + sidewalkWidthPad, 20).rotateX(-Math.PI / 2), sidewalkMat);
        swCap.renderOrder = -8; swCap.position.set(nd.x, 0.015, nd.z); cityWorldGroup.add(swCap);

        const aspCap = new THREE.Mesh(new THREE.CircleGeometry(maxHW, 20).rotateX(-Math.PI / 2), asphaltMat);
        aspCap.renderOrder = -7; aspCap.receiveShadow = true; aspCap.position.set(nd.x, 0.02, nd.z); cityWorldGroup.add(aspCap);

        // Crisp White Zebra Crosswalks at Major Intersections!
        if (nd.adj.length >= 3) {
          // One stripe material for the whole city, so the stripes can be drawn as one batch.
          const cwMat = world._crosswalkMat || (world._crosswalkMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.78, depthWrite: false }));
          nd.adj.slice(0, 4).forEach((aei) => {
            const ae = world.edges[aei];
            if (!ae || ae.isNarrow || ae.isBridge || ae.len < 28) return;
            const dirOut = ae.a === nd.id ? 1 : -1;
            const ux = (ae.dx / ae.len) * dirOut, uz = (ae.dz / ae.len) * dirOut;
            const cx = nd.x + ux * (maxHW + 1.6), cz = nd.z + uz * (maxHW + 1.6);
            const ayaw = Math.atan2(ux, uz);
            for (let st = -3; st <= 3; st++) {
              const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 2.6).rotateX(-Math.PI / 2), cwMat);
              stripe.renderOrder = -5;
              stripe.position.set(cx + ae.nx * (st * (ae.halfW * 0.24)), 0.026, cz + ae.nz * (st * (ae.halfW * 0.24)));
              stripe.rotation.y = ayaw;
              cityWorldGroup.add(stripe);
            }
          });
        }
        if (nd.adj.length >= 3 && trafficLightCount < 26) {
          const e0 = world.edges[nd.adj[0]];
          const tx = nd.x + e0.nx * (maxHW + 1.45), tz = nd.z + e0.nz * (maxHW + 1.45);
          if (!queryEnvironmentAt(tx, tz).onRoad) {
            const dirOut = e0.a === nd.id ? 1 : -1;
            const tl = CityKit.mesh('traffic_light') || KenneyKayKitFactory.makeTrafficLightPole();
            // the city-kit light faces +Z: turn it to face the traffic coming in along this road
            tl.position.set(tx, 0, tz); tl.rotation.y = tl.isMesh ? Math.atan2(e0.dx * dirOut, e0.dz * dirOut) : Math.atan2(e0.dx, e0.dz);
            cityWorldGroup.add(tl);
            if (typeof StreetProps !== 'undefined') StreetProps.add(tl, tx, tz);
            trafficLightCount++;
          }
        }
      });

      if (city.isTutorial) {
        // Woodland all around the circuit so the training ground reads as open countryside.
        for (let i = 0; i < 700; i++) {
          const a = i * 2.39996, r = 330 + Math.sqrt(i / 700) * 300;   // only outside the oval
          rawTreeCandidates.unshift({ x: Math.cos(a) * r + ((i * 37) % 11) - 5, z: Math.sin(a) * r + ((i * 53) % 13) - 6 });
        }
      }
      if (city.noFlora) rawTreeCandidates.length = 0;
      const treeCoords = rawTreeCandidates.filter((pt) => {
        const env = queryEnvironmentAt(pt.x, pt.z);
        // A trunk is solid, so it keeps clear of every road, not only the one it lines (most of all outside a corner,
        // where a ride runs wide), and never stands in a building.
        return !env.onRoad && env.waterDepth <= 0.02 && !PhysicsArena.wallAt(pt.x, pt.z, 0.9, 0) &&
          ![[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]].some(([ox, oz]) => queryEnvironmentAt(pt.x + ox * 2.9, pt.z + oz * 2.9).onRoad);
      }).slice(0, 680);
      CityAttractionFactory.buildCityStreetFlora(city.floraKind || 'manicured_avenue', treeCoords, cityWorldGroup);
      (world._kitPropSpots || []).forEach((sp) => {
        const env = queryEnvironmentAt(sp.x, sp.z);
        if (env.onRoad || env.waterDepth > 0.02) return;
        if (attractionsList.some((at) => Math.hypot(sp.x - at.x, sp.z - at.z) < 26)) return;
        if (treeCoords.some((t) => Math.abs(t.x - sp.x) < 2.4 && Math.abs(t.z - sp.z) < 2.4)) return;
        const m = CityKit.mesh(sp.kind);
        if (!m) return;
        m.position.set(sp.x, 0, sp.z); m.rotation.y = Math.atan2(sp.tx, sp.tz);   // front (+Z) to the road
        if (sp.kind === 'bollard' || sp.kind === 'hydrant' || sp.kind === 'bin') m.castShadow = false;
        cityWorldGroup.add(m);
        if (sp.kind === 'bus_shelter') m.userData.solidProp = true;
        else { const f = SolidScenery.footprint(m.geometry); StreetProps.add(m, sp.x, sp.z, sp.kind, f ? (f.lw + f.ld) / 2 : 0.3); }
      });
      world._kitPropSpots = [];
      if (typeof CityProps !== 'undefined') CityProps.place(cityWorldGroup, treeCoords, attractionsList);

      const isAlps = (city.regionType === 'mountain_pass');
      const isTuscany = (city.regionType === 'countryside');
      const mtMat = new THREE.MeshStandardMaterial({ color: isAlps ? 0x475569 : (isTuscany ? 0x7cb82f : 0x3a9a4a), roughness: 0.9, flatShading: isAlps });
      const mtFarMat = new THREE.MeshStandardMaterial({ color: isAlps ? 0x64748b : 0x4f8f8a, roughness: 0.95, flatShading: isAlps });
      const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, flatShading: true });
      // Flat delta cities (Shanghai) get no distant mountain ring.
      let mtFinalMat = null;
      const mtCount = city.horizon === 'skyline' ? 0 : (isAlps ? 18 : 12);
      for (let m = 0; m < mtCount; m++) {
        const ang = (m / mtCount) * Math.PI * 2 + 0.25;
        const dist = isAlps ? (440 + (m % 3) * 95) : (740 + (m % 3) * 110);
        const mh = isAlps ? (145 + (m % 4) * 55) : (isTuscany ? (38 + (m % 3) * 18) : (64 + (m % 4) * 32));
        const mr = isAlps ? (135 + (m % 3) * 42) : (148 + (m % 3) * 38);
        // Alpine peaks stay pointed; elsewhere the horizon is soft rolling hills, not pyramids.
        if (city.isFinal) {
          // the Antarctic range: glacier peaks like the far ring, larger and nearer
          const gp = new THREE.Mesh(glacierPeakGeo(m % 4), mtFinalMat || (mtFinalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
          gp.scale.set(mr * 1.05, mh * 1.05, mr * 1.05); gp.rotation.y = m * 2.1;
          // The foot of a peak is wider than its nominal radius: place it by its real base so the
          // mountain never stands inside the race area (a ride could drive into its foot), moving
          // a peak outward rather than dropping it.
          gp.geometry.computeBoundingBox();
          const gb = gp.geometry.boundingBox, foot = Math.max(-gb.min.x, gb.max.x, -gb.min.z, gb.max.z) * mr * 1.05;
          const d = Math.max(dist, roadReach + 60 + foot);
          gp.position.set(Math.cos(ang) * d, -2, Math.sin(ang) * d); gp.userData.horizon = true;
          cityWorldGroup.add(gp);
          continue;
        }
        const cone = isAlps
          ? new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 18), m % 2 === 0 ? mtMat : mtFarMat)
          : new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), m % 2 === 0 ? mtMat : mtFarMat);
        if (isAlps) cone.position.set(Math.cos(ang) * dist, mh * 0.44 - 2, Math.sin(ang) * dist);
        else { cone.scale.set(mr * 1.15, mh * 0.8, mr * (0.8 + (m % 3) * 0.15)); cone.rotation.y = ang; cone.position.set(Math.cos(ang) * dist, -2, Math.sin(ang) * dist); }
        cone.userData.horizon = true;
        if (dist < roadReach + 120) continue;  // never on top of real roads
        cityWorldGroup.add(cone);
        if (isAlps) {
          const cap = new THREE.Mesh(new THREE.ConeGeometry(mr * 0.42, mh * 0.42, 16), snowCapMat);
          cap.position.set(cone.position.x, mh * 0.72, cone.position.z);
          cityWorldGroup.add(cap);
        }
      }

      try { bakeWaterShores(); } catch (e) { console.warn('[water shores] skipped', e); }
      SolidScenery.scan(cityWorldGroup);
      clearHorizonFromRoads(ROAD_REACH_MARGIN);
      const staticCityParts = cityWorldGroup.children.slice();  // everything built so far is scenery
      // ...except the street poles a ride can knock over: they move, so they are drawn as instances
      for (let i = staticCityParts.length - 1; i >= 0; i--) if (staticCityParts[i].userData && staticCityParts[i].userData.streetProp) staticCityParts.splice(i, 1);
      StaticBatcher.pending = staticCityParts;
      // Other tabs can earn stars, perks or buy parts while assets are loading.
      // Reconcile before computing the next city's starting stats, not mid-race.
      // Ending playback is a replay, not a new playable run.
      if (app.mode !== 'endingTour') {
        refreshStoredTourProgress();
        Parts.refreshLocal();
      }
      placePlayerOnStartingStreet();
      app.currentStageStep = typeof stageStepFor === 'function' ? stageStepFor(city) : 0;
      spawnRunawayCityBoss(cityWorldGroup, city, world.startEdgeRef);
      spawnLivingCityAgents(cityWorldGroup, city);
      PhysicsArena.spawnRichRoadObstacles(cityWorldGroup, world.startEdgeRef);
      OpeningActionGuide.buildOnStartingRoad(cityWorldGroup, world.startEdgeRef);
      try { ShadowCasters.trim(cityWorldGroup); } catch (e) {}
      if (!/[?&]nobatch\b/.test(location.search)) {
        try { const r = StaticBatcher.merge(cityWorldGroup, staticCityParts); console.log('[StaticBatcher]', JSON.stringify(r)); }
        catch (e) { console.warn('[StaticBatcher] skipped', e); }
      }
      // Repeated moving parts (pedestrians, item boxes, trams, cloud puffs) draw as instances.
      if (!/[?&]nomirror\b/.test(location.search)) {
        try {
          const r = {
            peds: InstanceMirror.add(world.aiPeds.map((p) => p.mesh), cityWorldGroup, 'peds'),
            items: InstanceMirror.add(world.items.map((it) => it.mesh), cityWorldGroup, 'items'),
            trams: InstanceMirror.add(world.trams.map((t) => t.mesh), cityWorldGroup, 'trams'),
            cars: InstanceMirror.add(world.aiCars.map((c) => c.mesh), cityWorldGroup, 'cars'),
            victims: InstanceMirror.add((world.rampageVictims || []).map((v) => v.mesh), cityWorldGroup, 'victims'),
            lampPools: InstanceMirror.add(LiveAtmosphere.lampPools || [], cityWorldGroup, 'lampPools'),
            poles: InstanceMirror.add(typeof StreetProps !== 'undefined' ? StreetProps.list.map((p) => p.mesh).filter(Boolean) : [], cityWorldGroup, 'poles')
          };
          console.log('[InstanceMirror]', JSON.stringify(r));
        } catch (e) { console.warn('[InstanceMirror] skipped', e); }
      }
      GrassField.build(cityWorldGroup, city);
      GroundContact.build(cityWorldGroup, treeCoords.map((t) => ({ x: t.x, z: t.z, hw: 1.9, a: 0.55 })));
      world.aiCars.concat(world.trams).forEach((v) => LookShading.lift(v.mesh, 0.7));
      LookShading.lift(playerRoot);   // the sculpted ride and rider have replaced the first shapes by now
      // The backdrop and the cast are not scenery to batch or collide with: they come last.
      if (typeof HorizonView !== 'undefined') { HorizonView.build(city, cityWorldGroup); SkyShow.build(city, cityWorldGroup); }
      if (typeof CityLife !== 'undefined') CityLife.build(city, cityWorldGroup);
      LiveAtmosphere.prepareCity();
    }

    let _navPathTimer = 0;
    function updateRoadChasePathToBoss(dt, nowSec, envInfo) {
      if (!world.boss || world.boss.defeated || !world.edges.length || !world.nodes.length) {
        if (world.navChevrons) world.navChevrons.forEach((c) => { c.visible = false; });
        return;
      }
      _navPathTimer -= dt;
      if (_navPathTimer <= 0 || !world.gpsPathPoints || world.gpsPathPoints.length < 2) {
        _navPathTimer = 0.22;
        const b = world.boss;
        const pEdge = (envInfo && envInfo.nearestEdge) ? envInfo.nearestEdge : world.edges[0];
        const bEdge = world.edges[b.edgeIdx] || world.edges[0];
        const allowNarrow = Boolean(MOUNTS[app.mountId].isSmallMount || app.superDashTimer > 0 || app.hyperWarpTimer > 0);

        if (pEdge === bEdge) {
          world.gpsPathPoints = [
            { x: app.px, z: app.pz, bridge: pEdge.isBridge },
            { x: b.x, z: b.z, bridge: bEdge.isBridge }
          ];
        } else {
          const nCount = world.nodes.length;
          const distArr = new Float32Array(nCount).fill(1e9);
          const prevNode = new Int32Array(nCount).fill(-1);
          const visited = new Uint8Array(nCount);

          [pEdge.a, pEdge.b].forEach((nid) => {
            const nd = world.nodes[nid];
            if (nd) distArr[nid] = Math.hypot(nd.x - app.px, nd.z - app.pz);
          });

          for (let step = 0; step < nCount; step++) {
            let u = -1, bestD = 1e9;
            for (let i = 0; i < nCount; i++) {
              if (!visited[i] && distArr[i] < bestD) { bestD = distArr[i]; u = i; }
            }
            if (u === -1 || bestD >= 1e9) break;
            if (u === bEdge.a || u === bEdge.b) break;
            visited[u] = 1;
            const adj = world.nodes[u].adj;
            for (let k = 0; k < adj.length; k++) {
              const e = world.edges[adj[k]];
              if (!e || (e.isNarrow && !allowNarrow)) continue;
              const v = e.a === u ? e.b : e.a;
              const nd = bestD + e.len;
              if (nd < distArr[v]) { distArr[v] = nd; prevNode[v] = u; }
            }
          }

          const endNode = (distArr[bEdge.a] + Math.hypot(world.nodes[bEdge.a].x - b.x, world.nodes[bEdge.a].z - b.z)) <=
                          (distArr[bEdge.b] + Math.hypot(world.nodes[bEdge.b].x - b.x, world.nodes[bEdge.b].z - b.z))
            ? bEdge.a : bEdge.b;

          const chain = [];
          let cur = endNode, guard = 0;
          while (cur !== -1 && guard++ < nCount + 2) {
            chain.push(world.nodes[cur]);
            cur = prevNode[cur];
          }
          chain.reverse();
          const pts = [{ x: app.px, z: app.pz, bridge: Boolean(pEdge.isBridge) }];
          chain.forEach((nd) => { if (nd) pts.push({ x: nd.x, z: nd.z, bridge: false }); });
          pts.push({ x: b.x, z: b.z, bridge: Boolean(bEdge.isBridge) });
          world.gpsPathPoints = pts;
        }
      }

      const pts = world.gpsPathPoints || [];
      let accum = 0;
      let nextTargetDist = 8.5;
      let chevIdx = 0;
      let setWaypoint = false;
      for (let i = 0; i < pts.length - 1 && chevIdx < world.navChevrons.length; i++) {
        const A = pts[i], B = pts[i + 1];
        const segX = B.x - A.x, segZ = B.z - A.z;
        const segLen = Math.hypot(segX, segZ);
        if (segLen < 0.5) continue;
        const yaw = Math.atan2(segX, segZ);
        while (accum + segLen >= nextTargetDist && chevIdx < world.navChevrons.length) {
          const f = (nextTargetDist - accum) / segLen;
          const cx = A.x + segX * f, cz = A.z + segZ * f;
          if (!setWaypoint && nextTargetDist >= 15.0) {
            app.navNextX = cx;
            app.navNextZ = cz;
            setWaypoint = true;
          }
          const cm = world.navChevrons[chevIdx++];
          cm.visible = true;
          cm.position.set(cx, 0.22, cz);
          cm.rotation.y = yaw;
          const wave = 0.5 + 0.5 * Math.sin(nowSec * 9.0 - chevIdx * 0.55);
          cm.material.color.setHex(wave > 0.55 ? 0xfde047 : 0x38bdf8);
          cm.material.opacity = Math.max(0.22, (0.92 - chevIdx * 0.035) * (0.65 + wave * 0.35));
          const sc = 1.05 + wave * 0.22;
          cm.scale.set(sc, 1, sc);
          nextTargetDist += 7.5;
        }
        accum += segLen;
      }
      if (!setWaypoint && world.boss) {
        app.navNextX = world.boss.x;
        app.navNextZ = world.boss.z;
      }
      for (let r = chevIdx; r < world.navChevrons.length; r++) {
        world.navChevrons[r].visible = false;
      }
    }

    // raw = true skips the baked shore field (used while baking it).
    function queryEnvironmentAt(px, pz, raw) {
      const gx = Math.floor(px / GRID_CELL), gz = Math.floor(pz / GRID_CELL);
      let minLatDist = Infinity, bestEdge = null, minLandDist = Infinity, minBridgeDist = Infinity;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = world.spatialGrid[`${gx + dx},${gz + dz}`];
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const e = world.edges[list[i]];
            let t = ((px - e.ax) * e.dx + (pz - e.az) * e.dz) / e.lenSq;
            t = Math.max(0, Math.min(1, t));
            const dist = Math.hypot(px - (e.ax + e.dx * t), pz - (e.az + e.dz * t));
            const margin = dist - e.halfW;
            if (margin < minLatDist) { minLatDist = margin; bestEdge = e; }
            if (e.isBridge) { if (margin < minBridgeDist) minBridgeDist = margin; } else if (margin < minLandDist) minLandDist = margin;
          }
        }
      }
      const onRoad = minLatDist <= 1.4;
      // A road standing on land keeps a 12 m bank of dry ground on each side (WATER_BANK_M). A bridge
      // does not: beside and under it is water.
      const nearAnyRoadBuffer = minLandDist <= WATER_BANK_M;
      const onBridge = Boolean(onRoad && bestEdge && bestEdge.isBridge);

      let waterDepth = 0;
      let distToWater = 999;
      for (let i = 0; i < world.waterRects.length; i++) {
        const wr = world.waterRects[i];
        const dxOut = Math.max(0, Math.abs(px - wr.cx) - wr.hw);
        const dzOut = Math.max(0, Math.abs(pz - wr.cz) - wr.hd);
        const outDist = Math.hypot(dxOut, dzOut);
        if (outDist < distToWater) distToWater = outDist;

        // Land inside the water: the baked shore field (banks of roads and buildings) once it exists,
        // otherwise the plain 12 m bank beside land roads.
        const f = (!raw && wr.land) ? WaterSurface.gridAt(wr.land, px, pz) : -1;
        const offM = f >= 0 ? (0.5 - f) * WATER_FIELD_M : minLandDist - WATER_BANK_M;   // metres offshore
        if (!onRoad && !onBridge && offM > 0) {
          const inX = wr.hw - Math.abs(px - wr.cx), inZ = wr.hd - Math.abs(pz - wr.cz);
          if (inX > 0 && inZ > 0) {
            let shoreIn = Math.min(inX, inZ);
            // In front of a bay the sea is as deep as the bay's middle: no sandbar to wade across its mouth.
            if (i === 0 && world.bay && Math.abs(px - world.bay.cx) < world.bay.rx) shoreIn = Math.max(shoreIn, (1 - Math.abs(px - world.bay.cx) / world.bay.rx) * Math.min(world.bay.rx, world.bay.rz));
            // Gentle 55m shallow wading surf before deep channel!
            let depthHere = shoreIn <= 58 ? (0.24 + shoreIn * 0.032) : (2.10 + (shoreIn - 58) * 0.06);
            // The bed also slopes away from every bank, and stays wadeable right beside a bridge
            // (so slipping off the deck gets you pushed back, not drowned).
            if (offM < WATER_FIELD_M * 0.5 - 0.5) depthHere = Math.min(depthHere, 0.24 + offM * 0.09);
            if (minBridgeDist < 14) depthHere = Math.min(depthHere, 1.3 + Math.max(0, minBridgeDist - 1.4) * 0.1);
            waterDepth = Math.max(waterDepth, Math.min(3.4, depthHere));
          }
        }
        // The bay: deepening away from its sandy rim, the same slope as the open-sea beach.
        if (i === 0 && world.bay && !onRoad && !onBridge && offM > 0) {
          const bi = bayInner(px, pz);
          if (bi !== null && bi > 0) {
            let depthHere = bi <= 58 ? (0.24 + bi * 0.032) : (2.10 + (bi - 58) * 0.06);
            if (offM < WATER_FIELD_M * 0.5 - 0.5) depthHere = Math.min(depthHere, 0.24 + offM * 0.09);
            waterDepth = Math.max(waterDepth, Math.min(3.4, depthHere));
            distToWater = 0;
          }
        }
      }

      // Shallow splash ford (`물길`) check on road crossings!
      for (let f = 0; f < world.fordZones.length; f++) {
        const fz = world.fordZones[f];
        if ((px - fz.x) * (px - fz.x) + (pz - fz.z) * (pz - fz.z) < fz.r * fz.r) {
          waterDepth = Math.max(waterDepth, 0.34);
          distToWater = 0;
        }
      }
      const roadSurface = !onRoad ? 'offroad' : (waterDepth > 0.08 ? 'water' : ((bestEdge && bestEdge.surface) || 'asphalt'));
      return {
        onRoad,
        onBridge,
        waterDepth,
        distToWater,
        roadSurface,
        nearestEdge: bestEdge,
        // Metres past the asphalt edge of the nearest road (negative while on the asphalt).
        roadMargin: minLatDist,
        // Same, to the nearest road that stands on land (bridges excluded).
        landMargin: minLandDist,
        bridgeMargin: minBridgeDist
      };
    }
