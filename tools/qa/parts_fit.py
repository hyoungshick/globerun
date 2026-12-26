"""Garage parts are bolted to the ride (owner, 2026-12: nothing hangs in the air).

For every ride with its sculpted body and every part at its top level: each mesh of the kit must touch the
ride's body, or another part that does. Flames and the glow of the core are light, not parts. Also: a part bought
for one ride is on no other. Saves a picture of every ride from four sides.
Usage: python3 tools/qa/parts_fit.py [OUTDIR]   (server on 8080, or GLOBERUN_URL)
"""
import base64, json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/parts_fit'
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
CHECK = r"""(id) => {
  const m = mountMeshes[id], kit = m.userData.partsKit, TOL = 0.05;
  m.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(m.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  // points over the surface of a mesh, in the ride's space (corners alone would miss a long bar's middle)
  const points = (o, step) => {
    M.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, out = [];
    const at = (i, t) => t.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      at(i, a); at(i + 1, b); at(i + 2, c);
      const k = Math.min(24, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step)));
      for (let x = 0; x <= k; x++) for (let y = 0; y <= k - x; y++) out.push([a.x + (b.x - a.x) * x / k + (c.x - a.x) * y / k, a.y + (b.y - a.y) * x / k + (c.y - a.y) * y / k, a.z + (b.z - a.z) * x / k + (c.z - a.z) * y / k]);
    }
    return out;
  };
  const cell = (q) => q.map((x) => Math.floor(x / TOL)).join();
  const grid = (pts) => { const s = new Set(); pts.forEach((q) => s.add(cell(q))); return s; };
  const near = (pts, g) => pts.some((q) => { const c = q.map((x) => Math.floor(x / TOL)); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) if (g.has([c[0] + i, c[1] + j, c[2] + k].join())) return true; return false; });
  const body = new Set(); Parts._box(m).solids.forEach((o) => grid(points(o, 0.04)).forEach((c) => body.add(c)));
  const parts = [];
  kit.traverse((o) => { if (o.isMesh && !kit.userData.flames.includes(o) && o.material.blending !== THREE.AdditiveBlending) { const p = points(o, 0.04); parts.push({ o, p, g: grid(p), held: false }); } });
  parts.forEach((q) => { q.held = near(q.p, body); });
  for (let go = true; go;) { go = false; parts.forEach((q) => { if (!q.held && parts.some((r) => r.held && near(q.p, r.g))) { q.held = go = true; } }); }
  return { parts: parts.length, loose: parts.filter((q) => !q.held).map((q) => q.o.geometry.type + '@' + q.p[0].map((x) => x.toFixed(2)).join()) };
}"""
SHOT = r"""([id, yaw, pitch]) => {
  const o = mountMeshes[id];
  if (!window.__v) { const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(480, 420); r.outputEncoding = THREE.sRGBEncoding; const s = new THREE.Scene(); s.background = new THREE.Color(0x9db4c8);
    s.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1)); const d = new THREE.DirectionalLight(0xffffff, 1); d.position.set(3, 5, 4); s.add(d); window.__v = { r, s, c: new THREE.PerspectiveCamera(30, 480 / 420, .1, 100) }; }
  const V = window.__v, par = o.parent, vis = o.visible, P = o.position.clone(), Q = o.rotation.clone();
  V.s.add(o); o.visible = true; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0);
  const h = id === 'dino' ? 2.2 : 1.25, dist = id === 'dino' ? 10.5 : 8;
  V.c.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, h + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); V.c.lookAt(0, h, 0); V.r.render(V.s, V.c);
  const u = V.r.domElement.toDataURL('image/jpeg', 0.9);
  par.add(o); o.visible = vis; o.position.copy(P); o.rotation.copy(Q); return u;
}"""
checks, errors = {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(); pg.add_init_script(INIT); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app !== 'undefined' && app.mode === 'globe'", timeout=180000)
    pg.wait_for_function("['car','bike','hippo','dino'].every((id) => mountMeshes[id].userData.sculpted)", timeout=120000); pg.wait_for_timeout(1500)
    for own in ('car', 'bike', 'hippo', 'dino'):
        n = pg.evaluate("""(own) => { const one = { [own]: 3 }; Parts.state = Parts._mergeLevels({ engine: one, body: one, ram: one, core: { [own]: 2 } }); Parts.applyMount();
          return Object.keys(mountMeshes).map((id) => { let n = 0; mountMeshes[id].userData.partsKit.traverse((o) => { if (o.isMesh) n++; }); return [id, n]; }); }""", own)
        checks[f'only_the_{own}_wears_its_parts'] = all((c > 0) == (i == own) for i, c in n)
    for lv in (1, 2, 3):
        pg.evaluate("""(L) => { const all = (n) => ({ car: n, bike: n, hippo: n, dino: n }); Parts.state = Parts._mergeLevels({ engine: all(L), body: all(L), ram: all(L), core: all(Math.min(2, L)) }); Parts.applyMount(); }""", lv)
        for id in ('car', 'bike', 'hippo', 'dino'):
            r = pg.evaluate(CHECK, id); print(id, 'level', lv, r, flush=True)
            checks[f'{id}_level_{lv}_nothing_loose'] = r['parts'] > 5 and not r['loose']
    for id in ('car', 'bike', 'hippo', 'dino'):
        for n, (y, t) in enumerate([(0.5, 0.15), (1.57, 0.08), (2.5, 0.25), (3.14, 0.3)]):
            open(f'{OUT}/{id}_{n}.jpg', 'wb').write(base64.b64decode(pg.evaluate(SHOT, [id, y, t]).split(',')[1]))
    # the garage: the turntable draws every ride with its parts, and its frame loop runs clean
    pg.evaluate("app.cityStars = { 'carry-tour': 60 }; savePbRecords(); Parts.save(); StarShop.open()")
    drawn = {}
    for id in ('car', 'bike', 'hippo', 'dino'):
        pg.evaluate("(id) => document.querySelector(`#shopMountRow [data-m=${id}]`).click()", id); pg.wait_for_timeout(2500)
        drawn[id] = pg.evaluate("StarShop._r.info.render.triangles")
    print('garage', drawn); pg.screenshot(path=f'{OUT}/garage.png')
    checks['garage_draws_every_ride'] = all(n > 5000 for n in drawn.values())
    b.close()
checks['no_page_errors'] = not errors
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
bad = [k for k, v in checks.items() if not v]
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
