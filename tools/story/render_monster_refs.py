"""Renders every monster, the Cryo Titan and the player car from four angles on a plain studio
background (for art references). Needs the local server on :8080. Output: /tmp/refs/<id>_<view>.png"""
import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page(viewport={'width':900,'height':900}); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8080/index.html?notitle&gfx=high'); pg.wait_for_load_state('load'); pg.wait_for_timeout(4000)
    subjects = pg.evaluate("""() => {
      window.requestAnimationFrame = () => 0;
      const st = document.createElement('style'); st.textContent = '* { visibility: hidden !important; } canvas { visibility: visible !important; }'; document.head.appendChild(st);
      const list = GLOBE_CITIES.filter(c => c.boss && !c.isTutorial && c.id !== 'training-ground').map(c => ({ key: c.id, name: c.boss.name, nameEn: c.boss.nameEn, spec: c.boss }));
      list.push({ key: 'cryo-titan', name: FINAL_CITY.boss.name, nameEn: FINAL_CITY.boss.nameEn, spec: FINAL_CITY.boss });
      window.__subjects = list;
      const S = new THREE.Scene();
      S.background = new THREE.Color(0xe5e7eb);
      S.add(new THREE.HemisphereLight(0xffffff, 0x9ca3af, 0.85));
      const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(6, 12, 8); S.add(d);
      const d2 = new THREE.DirectionalLight(0xbfdbfe, 0.35); d2.position.set(-8, 6, -6); S.add(d2);
      const g = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshLambertMaterial({ color: 0xd1d5db }));
      g.rotation.x = -Math.PI / 2; S.add(g);
      window.__S = S;
      window.__cam = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
      renderer.setSize(900, 900, false);
      return list.map(x => [x.key, x.name, x.nameEn]);
    }""")
    views = [('front34', 35, 12), ('side', 90, 8), ('back34', 150, 12), ('front', 0, 6)]
    subjects = subjects + [['player-car', '레이서 (플레이어)', 'Racer (player)']]
    # Sculpted bodies load per stage in the game; load them all here before building.
    pg.evaluate("async () => { const t = window.__subjects.map(x => x.spec.cityTheme).concat(['player_car']); await MonsterModelVault.ensureMany(t, 20000); }")
    pg.wait_for_timeout(1500)
    for i,(key,name,nameEn) in enumerate(subjects):
        if key == 'player-car': i = -1
        info = pg.evaluate("""(i) => {
          const S = window.__S; if (window.__cur) S.remove(window.__cur);
          let m;
          if (i < 0) { m = mountMeshes.car.clone(); m.visible = true; }
          else { m = CityBossFactory.buildBoss3D(window.__subjects[i].spec); try { BossLife.attach({ mesh: m, spec: window.__subjects[i].spec, x: 0, z: 0, yaw: 0 }); } catch (e) { console.log('attach', e.message); } }
          const ud = m.userData || {};
          ['bossArrow','bossSkyPillar','bossSkyCore','bossGroundRing'].forEach(k => { if (ud[k]) ud[k].visible = false; });
          m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); S.add(m); window.__cur = m;
          m.updateMatrixWorld(true);
          const bb = new THREE.Box3(), tmp = new THREE.Box3();
          const vis = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
          m.traverse((o) => { if (o.isMesh && o.geometry && vis(o) && !(o.material && o.material.transparent && o.material.opacity < 0.5)) { o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); bb.union(tmp); } });
          const sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
          window.__fit = { r: Math.max(sz.x, sz.y, sz.z), cy: c.y, cx: c.x, cz: c.z };
          return [sz.x, sz.y, sz.z].map(v => +v.toFixed(1));
        }""", i)
        for vn, yaw, elev in views:
            pg.evaluate("""([yaw, elev]) => {
              const f = window.__fit, cam = window.__cam, a = yaw * Math.PI / 180, e = elev * Math.PI / 180;
              const dist = f.r * 1.9;
              cam.position.set(f.cx + Math.sin(a) * Math.cos(e) * dist, f.cy + Math.sin(e) * dist, f.cz + Math.cos(a) * Math.cos(e) * dist);
              cam.lookAt(f.cx, f.cy, f.cz); cam.aspect = 1; cam.updateProjectionMatrix();
              renderer.render(window.__S, cam);
            }""", [yaw, elev])
            pg.locator('canvas').first.screenshot(path=f'/tmp/refs/{key}_{vn}.png')
        print(key, name, nameEn, info, flush=True)
    # player car with driver
    pg.evaluate("""() => {}""")
    print('errors', errs[:3]); b.close()
json.dump(0, open('/tmp/refs/done.json','w'))
