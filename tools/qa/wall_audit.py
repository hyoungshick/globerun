"""Wall audit: horizontal rays at a car's height (1.0 m and 2.4 m) find every wall surface in a
city and report clusters of wall points (4 m cells) that no building collider covers, that is,
walls a car would drive through. Trees, clouds, items, vehicles and the horizon are skipped.

Usage: python3 tools/qa/wall_audit.py CITY[,CITY...] OUT.json   (server on 8080, or GLOBERUN_URL)
Each city prints: colliders, uncovered wall cells, clusters of 3+ cells. December 2026, all 15
cities: 2,499 cells before the landmark wall boxes, 1,156 after (bridge parapets, boats, small
props); 7 of them near a landmark.
"""
import sys, json
from playwright.sync_api import sync_playwright
import os
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}})); window.__qaSkipPick = true;")
AUDIT = r"""() => {
  const bs = PhysicsArena.buildings;
  const covered = (x, z, r) => { const gx = Math.floor(x/75), gz = Math.floor(z/75); for (let ox=-1;ox<=1;ox++) for (let oz=-1;oz<=1;oz++) { const l = PhysicsArena.buildingGrid[(gx+ox)+','+(gz+oz)]||[]; for (const i of l) if (bs[i].h > 1.2 && PhysicsArena.bldOverlap(bs[i], x, z, r)) return true; } return false; };
  const skip = (o) => { for (let p = o; p && p !== cityWorldGroup; p = p.parent) { const u = p.userData || {}; if (u.floraChunk || u.mirror || u.horizon || u.chassis || u.deformMeshes || u.sculptMeshes || p.isSprite) return true; } return !o.visible; };
  scene.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(); rc.camera = camera;
  const R = 560, step = 3, cells = new Map();
  const H = [1.0, 2.4];
  const cast = (ox, oz, dx, dz, y) => {
    rc.set(new THREE.Vector3(ox, y, oz), new THREE.Vector3(dx, 0, dz)); rc.far = 2 * R;
    const hs = rc.intersectObject(cityWorldGroup, true);
    for (const h of hs) {
      if (skip(h.object)) continue;
      const n = h.face && h.face.normal ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null;
      if (n && Math.abs(n.y) > 0.8) continue;  // floors/slopes, not walls
      const x = h.point.x, z = h.point.z;
      if (Math.hypot(x, z) > R) continue;
      if (covered(x, z, 1.6)) continue;
      const k = Math.floor(x/4)+','+Math.floor(z/4);
      if (!cells.has(k)) { let o = h.object, tag = ''; while (o && o !== cityWorldGroup) { const u = o.userData||{}; if (u.staticBatch) tag = 'batch'; if (o.name) tag = o.name; o = o.parent; } cells.set(k, { x: Math.round(x), z: Math.round(z), tag: tag || h.object.type, y }); }
    }
  };
  for (const y of H) for (let c = -R; c <= R; c += step) { cast(-R, c, 1, 0, y); cast(R, c, -1, 0, y); cast(c, -R, 0, 1, y); cast(c, R, 0, -1, y); }
  // cluster 4 m cells (8-neighbour)
  const seen = new Set(), clusters = [];
  for (const [k, v] of cells) {
    if (seen.has(k)) continue; const q = [k]; seen.add(k); const mem = [];
    while (q.length) { const c = q.pop(); mem.push(cells.get(c)); const [a, b] = c.split(',').map(Number); for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) { const kk = (a+i)+','+(b+j); if (cells.has(kk) && !seen.has(kk)) { seen.add(kk); q.push(kk); } } }
    if (mem.length < 3) continue;
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9; const tags = {}; mem.forEach(m => { x0=Math.min(x0,m.x); x1=Math.max(x1,m.x); z0=Math.min(z0,m.z); z1=Math.max(z1,m.z); tags[m.tag]=(tags[m.tag]||0)+1; });
    const cx = (x0+x1)/2, cz = (z0+z1)/2;
    let near = null, nd = 1e9; (world.landmarkSpots||[]).forEach(s => { const d = Math.hypot(s.x-cx, s.z-cz); if (d < nd) { nd = d; near = s.name; } });
    clusters.push({ n: mem.length, box: [x0, z0, x1, z1], tags, near: nd < 90 ? near : null });
  }
  clusters.sort((a, b) => b.n - a.n);
  return { colliders: bs.length, uncoveredCells: cells.size, clusters: clusters.slice(0, 30), spots: (world.landmarkSpots||[]).map(s => [s.name, Math.round(s.x), Math.round(s.z)]) };
}"""
cities = sys.argv[1].split(',')
out = sys.argv[2]
res = {}
with sync_playwright() as p:
    for city in cities:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(INIT)
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        try:
            pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
            pg.evaluate(f"(() => {{ const c = GLOBE_CITIES.find(c => c.id === '{city}'); app.clearedRegions[c.id] = true; focusGlobeOnCity(c, false, false); }})()")
            pg.wait_for_timeout(500); pg.click('#lobbyDriveBtn')
            pg.wait_for_function("app.cityDrive && app.mode === 'driving'", timeout=240000)
            pg.wait_for_timeout(2500)
            r = pg.evaluate(AUDIT); r['errors'] = errs
        except Exception as e:
            r = {'fail': str(e)[:300]}
        res[city] = r
        print(city, r.get('colliders'), r.get('uncoveredCells'), len(r.get('clusters', [])), flush=True)
        json.dump(res, open(out, 'w'), ensure_ascii=False, indent=1)
        b.close()
