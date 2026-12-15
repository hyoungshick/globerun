#!/usr/bin/env python3
"""Off-road ground spray: driving on the grass throws soft dust puffs and small clippings from the
rear wheels; nothing big hangs in front of the camera; the old solid green spray balls are gone.
Usage: ground_fx.py [out_dir]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/groundfx'
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle'
src = open(os.path.join(os.path.dirname(__file__), 'sea_run.py')).read()
BASE = eval('(' + src.split('BASE = (')[1].split('checks, errors')[0].strip())
checks, errors = {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(BASE)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.evaluate("window.__qaSkipFlow=true; app.activeCity=GLOBE_CITIES.find(c=>c.id==='paris-eiffel'); pickMount('car',false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick'||app.mode==='driving'", timeout=300000)
    pg.evaluate("if(MountPick.active)MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=90000); pg.wait_for_timeout(1500)
    spot = pg.evaluate("""(()=>{ for (let r=30;r<300;r+=10) for (let a=0;a<6.28;a+=0.3){ const x=app.px+Math.cos(a)*r, z=app.pz+Math.sin(a)*r; let ok=true;
        for (let d=0; d<=40; d+=4){ const e=queryEnvironmentAt(x+Math.sin(a)*d, z+Math.cos(a)*d); if (e.onRoad||e.distToWater<60||e.waterDepth>0.05) {ok=false;break;} }
        if (ok) return {x,z,h:a}; } return null; })()""")
    pg.evaluate("(s)=>{ app.px=s.x; app.pz=s.z; app.heading=s.h; app.speed=30; if (world.boss) world.boss.x+=500; app.keys.up=true; }", spot)
    st = {'dust': 0, 'clip': 0, 'maxClip': 0, 'nearCam': 0, 'greenBalls': 0}
    for i in range(8):
        pg.wait_for_timeout(180)
        s = json.loads(pg.evaluate("""JSON.stringify((()=>{ const R=RoadFeel, cam=camera.position; let d=0,c=0,mx=0,near=0;
          R.dparts.forEach(p=>{ if (p.life>0) d++; });
          R.parts.forEach(p=>{ if (p.life>0) { c++; mx=Math.max(mx,p.s); if (Math.hypot(p.x-cam.x,p.y-cam.y,p.z-cam.z)<2.2) near++; } });
          const g=FXPool.sparks.filter(s=>s.life>0 && s.mesh.visible && s.mesh.material.color.getHex()===0x4ade80).length;
          return {d,c,mx,near,g}; })())"""))
        st['dust'] = max(st['dust'], s['d']); st['clip'] = max(st['clip'], s['c']); st['maxClip'] = max(st['maxClip'], s['mx'])
        st['nearCam'] += s['near']; st['greenBalls'] += s['g']
        if i == 5: pg.screenshot(path=f'{OUT}/offroad.png')
    near_scale = pg.evaluate("""(()=>{ const R=RoadFeel; R._tuft(camera.position.x, camera.position.y, camera.position.z, 0,0,0, 0x6fb874, 1.5, false);
      R._tickPool(0.016, R.mesh, R.parts, R.N, camera); const i=(R.cursor+R.N-1)%R.N; const m=new THREE.Matrix4(); R.mesh.getMatrixAt(i,m);
      const s=new THREE.Vector3(); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return s.x; })()""")
    print('stats', st, 'near_scale', near_scale, file=sys.stderr)
    checks['dust_puffs_off_road'] = st['dust'] >= 6
    checks['clippings_off_road'] = st['clip'] >= 6
    checks['clippings_small'] = st['maxClip'] <= 2.1
    checks['no_solid_green_spray'] = st['greenBalls'] == 0
    checks['shrinks_at_camera'] = near_scale < 0.01
    b.close()
print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
