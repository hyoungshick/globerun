from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page(viewport={'width':900,'height':900}); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8080/index.html?notitle&gfx=high'); pg.wait_for_load_state('load'); pg.wait_for_timeout(4000)
    pg.evaluate("""() => {
      window.requestAnimationFrame = () => 0;
      const st = document.createElement('style'); st.textContent = '* { visibility: hidden !important; } canvas { visibility: visible !important; }'; document.head.appendChild(st);
      const S = new THREE.Scene(); S.background = new THREE.Color(0xe5e7eb);
      S.add(new THREE.HemisphereLight(0xffffff, 0x9ca3af, 0.85));
      const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(6, 12, 8); S.add(d);
      const m = mountMeshes.car.clone(); m.visible = true; m.position.set(0,0,0); m.rotation.set(0,0,0); S.add(m);
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3(), tmp = new THREE.Box3();
      m.traverse((o) => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); bb.union(tmp); } });
      window.__S = S; window.__bb = bb; window.__cam = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
      renderer.setSize(900, 900, false);
    }""")
    for name, yaw, elev, frac, zoom in [('face_front',0,4,0.74,0.58),('face_34',35,8,0.74,0.62),('body_34',30,10,0.62,0.75),('body_back',160,12,0.62,0.75)]:
        pg.evaluate("""([yaw, elev, frac, zoom]) => {
          const bb = window.__bb, cam = window.__cam, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
          const ty = bb.min.y + sz.y * frac, r = Math.max(sz.x, sz.y, sz.z) * zoom * 1.9;
          // driver sits a bit behind the car centre
          const tz = c.z - sz.z * 0.08;
          const a = yaw * Math.PI / 180, e = elev * Math.PI / 180;
          cam.position.set(c.x + Math.sin(a) * Math.cos(e) * r, ty + Math.sin(e) * r, tz + Math.cos(a) * Math.cos(e) * r);
          cam.lookAt(c.x, ty, tz); cam.updateProjectionMatrix(); renderer.render(window.__S, cam);
        }""", [yaw, elev, frac, zoom])
        pg.locator('canvas').first.screenshot(path=f'/tmp/refs/player-car_{name}.png')
    print(errs[:3]); b.close()
