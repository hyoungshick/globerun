#!/usr/bin/env python3
"""Every solid you can see is a solid you hit: for each city, every static scenery mesh that stands on
the ground is sampled on a grid at body height (1 m). A sample is inside the mesh when rays to +x and
-x both cross it an odd number of times. An inside sample that no building collider keeps the smallest
ride (radius 0.92 m) away from is a place a ride can drive through a wall. Only the race area counts
(within 80 m of a road, ROAD_REACH_MARGIN); water jets and flames are not solid. Reports, per city, the meshes
with such holes. A second check goes over the thin and low things beside the roads (posts, railings, furniture).
A third keeps every city as forgiving as the others: of the roadside 2 to 3 m off the road, what share a car (radius
1.25 m) finds blocked by a tree (at most 1%) and by any solid street scenery (at most 2.5%), and no planter is a wall.
Usage: collision_audit.py [city-id ...]   (GLOBERUN_URL overrides the page; default: every city)"""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle&nobatch&nomirror'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
MIN_HOLE = 3          # samples (about 7 m2 at the 1.5 m grid) before a hole is reported

AUDIT = r"""() => {
  const ray = new THREE.Raycaster(), box = new THREE.Box3(), o = new THREE.Vector3();
  const PX = new THREE.Vector3(1, 0, 0), NX = new THREE.Vector3(-1, 0, 0);
  // The race area: within 80 m of a road (ROAD_REACH_MARGIN), measured exactly; a 20 m grid of
  // cells lists the roads that can be that close.
  const AREA = 80, CELL = 20, near = new Map();
  world.edges.forEach((e, k) => {
    const n = Math.ceil(Math.hypot(e.dx, e.dz) / CELL) + 1, rc = Math.ceil(AREA / CELL) + 1;
    for (let i = 0; i <= n; i++) {
      const gx = Math.floor((e.ax + e.dx * i / n) / CELL), gz = Math.floor((e.az + e.dz * i / n) / CELL);
      for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) {
        const key = (gx + a) + ',' + (gz + b); if (!near.has(key)) near.set(key, new Set()); near.get(key).add(k);
      }
    }
  });
  const inArea = (x, z) => {
    const ks = near.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!ks) return false;
    for (const k of ks) {
      const e = world.edges[k], L2 = e.dx * e.dx + e.dz * e.dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - e.ax) * e.dx + (z - e.az) * e.dz) / L2));
      if (Math.hypot(x - (e.ax + e.dx * t), z - (e.az + e.dz * t)) <= AREA) return true;
    }
    return false;
  };
  const covered = (x, z) => {
    const list = PhysicsArena.buildingGrid[Math.floor(x / 75) + ',' + Math.floor(z / 75)] || [];
    return list.some((i) => { const b = PhysicsArena.buildings[i]; return b.h > 1 && !!PhysicsArena.bldOverlap(b, x, z, RIDE_R); });
  };
  const wet = (x, z) => { try { return queryEnvironmentAt(x, z).waterDepth > 0.4; } catch (e) { return false; } };
  const odd = (m, dir, far) => {
    ray.set(o, dir); ray.far = far;
    let n = 0, last = -1;
    ray.intersectObject(m, false).forEach((h) => { if (h.distance - last > 0.02) { n++; last = h.distance; } });
    return n % 2 === 1;
  };
  const label = (m) => {
    const names = [];
    for (let p = m; p && p !== cityWorldGroup; p = p.parent) {
      if (p.userData && p.userData.landmarkModel) names.push('landmark:' + p.userData.landmarkModel);
      else if (p.name) names.push(p.name);
    }
    return (names.join('<') || m.geometry.type) + ' ' + m.geometry.type;
  };
  const meshes = [];
  const notSolid = /^(water|flame|jet|spray|mist)/i;
  (StaticBatcher.pending || []).forEach((part) => part.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m.visible !== false && !notSolid.test(m.name || '')) meshes.push(m); }));
  const holes = []; let scanned = 0;
  for (const m of meshes) {
    m.updateMatrixWorld(true);
    box.setFromObject(m);
    if (box.min.y > 1.0 || box.max.y < 2.5) continue;                    // not a solid standing on the ground
    const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
    if (sx < 2 || sz < 2) continue;                                       // posts, poles, trunks
    scanned++;
    const step = Math.max(1.5, Math.sqrt(sx * sz / 2500));
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const sides = mats.map((mt) => mt.side); mats.forEach((mt) => { mt.side = THREE.DoubleSide; });
    let inside = 0, open = 0; const samples = [];
    for (let x = box.min.x + step / 2; x < box.max.x; x += step) {
      for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
        if (!inArea(x, z)) continue;                                      // outside the race area
        o.set(x, 1.0, z);
        if (!odd(m, PX, box.max.x - x + 1) || !odd(m, NX, x - box.min.x + 1)) continue;
        if (wet(x, z)) continue;
        inside++;
        if (!covered(x, z)) { open++; if (samples.length < 3) samples.push([+x.toFixed(1), +z.toFixed(1)]); }
      }
    }
    mats.forEach((mt, i) => { mt.side = sides[i]; });
    if (open >= MIN_HOLE) holes.push({ what: label(m), open, inside, area: +(open * step * step).toFixed(0),
      at: [+((box.min.x + box.max.x) / 2).toFixed(1), +((box.min.z + box.max.z) / 2).toFixed(1)],
      size: [+sx.toFixed(1), +(box.max.y - box.min.y).toFixed(1), +sz.toFixed(1)], samples });
  }
  holes.sort((a, b) => b.area - a.area);
  // Thin and low things beside the roads (posts, towers, railings, furniture): each one is solid
  // (registerSolidProp, a building) or gives way (StreetProps, which are not in this list).
  const thin = new Map();
  const beside = (x, z) => world.edges.some((e) => { const L2 = e.dx * e.dx + e.dz * e.dz || 1e-9, t = Math.max(0, Math.min(1, ((x - e.ax) * e.dx + (z - e.az) * e.dz) / L2));
    return Math.hypot(x - e.ax - e.dx * t, z - e.az - e.dz * t) < e.halfW + 8; });
  let props = 0;
  for (const m of meshes) {
    const e = m.matrixWorld.elements, mt = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mt.transparent && mt.opacity < 0.9) continue;
    const f = SolidScenery.footprint(m.geometry, e[13], e[5] || 1);
    if (!f || f.top < 0.7 || Math.min(f.lw, f.ld) > 1 || Math.max(f.lw, f.ld) < 0.07) continue;   // walls are above; wires are not solid
    for (const k of f.lw > 3 || f.ld > 3 ? [-0.8, 0, 0.8] : [0]) {
      const lx = f.cx + (f.lw > f.ld ? f.lw * k : 0), lz = f.cz + (f.lw > f.ld ? 0 : f.ld * k);
      const x = e[12] + e[0] * lx + e[8] * lz, z = e[14] + e[2] * lx + e[10] * lz;
      if (!beside(x, z) || (world.narrowGates || []).some((g) => Math.hypot(g.x - x, g.z - z) < 4)) continue;   // a gate has its own bump
      props++;
      if (PhysicsArena.wallAt(x, z, 0.9, 0.1) || PhysicsArena.propAt(x, z, 0.9, 0.1)) continue;
      const key = label(m) + ' ' + [f.lw * 2, f.top, f.ld * 2].map((v) => v.toFixed(1)).join('x');
      if (!thin.has(key)) thin.set(key, { n: 0, at: [+x.toFixed(1), +z.toFixed(1)] });
      thin.get(key).n++;
    }
  }
  // Room to run wide, the same in every city.
  const room = { n: 0, tree: 0, any: 0 };
  for (const e of world.edges) {
    if (e.isBridge) continue;
    for (let d = 6; d < e.len - 6; d++) for (const s of [-1, 1]) for (const o of [2, 2.5, 3]) {
      const x = e.ax + e.dx * d / e.len + e.nx * (e.halfW + o) * s, z = e.az + e.dz * d / e.len + e.nz * (e.halfW + o) * s;
      if (queryEnvironmentAt(x, z).onRoad) continue;
      room.n++;
      const hit = PhysicsArena.solidPropsAt(x, z).filter((b) => PhysicsArena.bldOverlap(b, x, z, 1.25));
      if (hit.length) room.any++;
      if (hit.some((b) => b.tree)) room.tree++;
    }
  }
  const pct = (v) => +(100 * v / Math.max(1, room.n)).toFixed(2);
  const planters = meshes.filter((m) => m.userData.solidProp && CityKit.models.planter_box && m.geometry === CityKit.models.planter_box.geo).length;
  return JSON.stringify({ room: { tree: pct(room.tree), any: pct(room.any), planters }, props, solidProps: new Set(Object.values(PhysicsArena.solidPropGrid).flat()).size, givesWay: StreetProps.list.length, open: [...thin].map(([what, v]) => ({ what, ...v })), scanned, colliders: PhysicsArena.buildings.length, holes });
}""".replace('MIN_HOLE', str(MIN_HOLE)).replace('RIDE_R', '0.9')

result, errors = {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': 844, 'height': 390})
    ctx.add_init_script(BASE)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    ids = sys.argv[1:] or pg.evaluate("GLOBE_CITIES.map(c=>c.id).concat([FINAL_CITY.id], SpecialStages.BONUSES.map(b=>b.city.id))")
    for cid in ids:
        pg.evaluate("""(c) => { pickMount('car', false); window.__qaSkipFlow = true;
          app.activeCity = GLOBE_CITIES.concat([FINAL_CITY], SpecialStages.BONUSES.map(b => b.city)).find(x => x.id === c); launchDiveIntoCity(); }""", cid)
        pg.wait_for_function("!app.cityLoading && (app.mode==='mountPick' || app.mode==='driving' || app.mode==='diving' || app.mode==='bossIntro')", timeout=300000)
        r = json.loads(pg.evaluate(AUDIT))
        result[cid] = r
        print(cid, 'scanned', r['scanned'], 'colliders', r['colliders'], 'holes', len(r['holes']), file=sys.stderr)
        print('   props', r['props'], 'solid', r['solidProps'], 'give way', r['givesWay'], 'open', r['open'][:8], 'roadside blocked %', r['room'], file=sys.stderr)
        for h in r['holes'][:8]:
            print('   ', h, file=sys.stderr)
        pg.evaluate("if (MountPick.active) MountPick.cancel && MountPick.cancel(); returnToEarthGlobe()")
        pg.wait_for_function("app.mode==='globe'", timeout=60000)
    b.close()

holes = {c: len(r['holes']) for c, r in result.items()}
print(json.dumps({'checks': {'every_visible_solid_collides': all(n == 0 for n in holes.values()),
                             'every_street_thing_reacts': all(not r['open'] for r in result.values()),
                             'every_city_has_room_beside_its_roads': all(r['room']['tree'] <= 1 and r['room']['any'] <= 2.5 and not r['room']['planters'] for r in result.values())}, 'holes': holes,
                  'detail': result, 'errors': errors}))
