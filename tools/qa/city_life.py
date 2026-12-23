#!/usr/bin/env python3
"""City life: every city builds its cast (skyline, birds, flyers, stalls) without errors; the flock on the
road and the supply crate appear on the way to the monster, pay gauge once, and go at a run boundary.
Usage: city_life.py [out_dir] [city-id,...]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/citylife'
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle&gfx=medium'
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sea_run.py')).read()
BASE = eval('(' + src.split('BASE = (')[1].split('checks, errors')[0].strip())
checks, errors, cities = {}, [], {}

STEP = """(n) => { for (let i = 0; i < n; i++) CityLife.update(0.05); }"""
# Looks at a spot from the side of the road for the picture, without the game's own camera.
LOOK = """([x, y, z, tx, ty, tz]) => { const p = camera.position.clone(), q = camera.quaternion.clone(), f = camera.fov; camera.fov = 55; camera.updateProjectionMatrix(); camera.position.set(x, y, z); camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld(); CityLife.view(0.05); HorizonView.update(0.01); SkyShow.update(0.01); InstanceMirror.update(camera); renderer.setRenderTarget(null); RenderFX.render(0.016); const u = renderer.domElement.toDataURL('image/jpeg', 0.9); camera.position.copy(p); camera.quaternion.copy(q); camera.fov = f; camera.updateProjectionMatrix(); return u; }"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 960, 'height': 540}); ctx.add_init_script(BASE)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.on('console', lambda m: errors.append(m.text[:200]) if m.type == 'error' and ('Shader' in m.text or 'THREE' in m.text) else None)
    pg.goto(URL); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    want = sys.argv[2].split(',') if len(sys.argv) > 2 else pg.evaluate("GLOBE_CITIES.map(c=>c.id)")

    def shot(name, view):
        import base64
        open(f'{OUT}/{name}.jpg', 'wb').write(base64.b64decode(pg.evaluate(LOOK, view).split(',')[1]))

    for n, cid in enumerate(want):
        pg.evaluate("(id)=>{ window.__qaSkipFlow=true; if (app.mode!=='globe') returnToEarthGlobe(); app.activeCity=GLOBE_CITIES.find(c=>c.id===id); pickMount('car',false); launchDiveIntoCity(); }", cid)
        pg.wait_for_function("app.mode==='mountPick'||app.mode==='driving'", timeout=300000)
        pg.evaluate("if(MountPick.active)MountPick.confirm()")
        pg.wait_for_function("app.mode==='driving'", timeout=90000)
        pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
        pg.wait_for_function("app.phase==='chase'", timeout=90000); pg.evaluate("app.liveSyncEnabled=false; app.weatherIdx=0; app.timeIdx=" + str(n % 3) + "; applyTimeAndWeatherVisuals()"); pg.wait_for_timeout(1200)
        c = pg.evaluate("""(()=>({ city: app.activeCity.id, parts: CityLife.parts.length, sky: !!HorizonView.mesh, stalls: StreetProps.list.filter(p=>p.kind==='stall').length,
          dressed: StreetProps.list.filter(p=>!p.kind && p.mesh && p.mesh.children.length).length, path: world.gpsPathPoints.length }))()""")
        cities[cid] = c
        s = pg.evaluate("""(()=>{ const p=StreetProps.list.filter(p=>p.kind==='stall').sort((a,b)=>Math.hypot(a.x-app.px,a.z-app.pz)-Math.hypot(b.x-app.px,b.z-app.pz))[0]; if(!p) return null; const f=[Math.sin(p.yaw),Math.cos(p.yaw)]; return [p.x+f[0]*6+f[1]*2.5,2.2,p.z+f[1]*6-f[0]*2.5,p.x,1.3,p.z]; })()""")
        if s: shot(cid + '_stall', s)
        l = pg.evaluate("""(()=>{ const p=StreetProps.list.filter(p=>!p.kind&&p.mesh&&p.mesh.children.length).sort((a,b)=>Math.hypot(a.x-app.px,a.z-app.pz)-Math.hypot(b.x-app.px,b.z-app.pz))[0]; if(!p) return null; const e=queryEnvironmentAt(p.x,p.z).nearestEdge; return [p.x+e.dx/e.len*11-Math.sign((p.x-e.ax)*e.nx+(p.z-e.az)*e.nz)*e.nx*4,2.4,p.z+e.dz/e.len*11-Math.sign((p.x-e.ax)*e.nx+(p.z-e.az)*e.nz)*e.nz*4,p.x,3.4,p.z]; })()""")
        if l: shot(cid + '_lamp', l)
        if n: continue
        # The flock: it settles on the way to the monster, bursts up as the ride comes, and pays once.
        pg.evaluate("app.paused=true; window.__loop=LiveAtmosphere.update; CityLife.play=null; app.paused=false; world.boss.x+=0;")
        r = pg.evaluate("""(()=>{ const step=(n)=>{ for(let i=0;i<n;i++) CityLife.update(0.05); }; const out={}; CityLife.reset(); step(1);
          for (let i=0;i<400 && CityLife.play.flock.s!=='sit';i++) step(1);
          const F=CityLife.play.flock; out.sit=F.s==='sit'; out.onRoad=queryEnvironmentAt(F.x,F.z).onRoad; step(30); out.fx=F.x; out.fz=F.z; return out; })()""")
        checks['flock_settles_on_the_road'] = r['sit'] and r['onRoad']
        shot('flock', [r['fx'] + 9, 2.6, r['fz'] + 7, r['fx'], 0.8, r['fz']])
        r = pg.evaluate("""(()=>{ const F=CityLife.play.flock, k={x:app.px,z:app.pz,s:app.speed,g:app.boostGauge}; app.px=F.x; app.pz=F.z-2; app.speed=30; app.superDashTimer=0; app.boostGauge=20; CityLife.update(0.05); CityLife.update(0.05);
          const g1=app.boostGauge; for(let i=0;i<8;i++) CityLife.update(0.05); const o={up:F.s==='up',gain:g1-20,again:app.boostGauge-g1,x:F.x,z:F.z}; app.px=k.x; app.pz=k.z; app.speed=k.s; return o; })()""")
        checks['flock_bursts_up_and_pays_once'] = r['up'] and 0 < r['gain'] <= 6 and abs(r['again']) < 0.01
        shot('flock_up', [r['x'] + 10, 2.0, r['z'] - 9, r['x'], 3.2, r['z'] + 3])
        r = pg.evaluate("""(()=>{ const K=CityLife.play.crate; app.timeLeft=app.stageMaxSec*0.5; if (Math.hypot(world.boss.x-app.px,world.boss.z-app.pz)<80) { world.boss.x=app.px+160; } for(let i=0;i<600 && K.s!=='fall';i++) CityLife.update(0.05); const o={s:K.s,heli:CityLife.helis[0].on,x:K.x,z:K.z}; for(let i=0;i<22;i++) CityLife.update(0.05); return o; })()""")
        checks['supply_comes_by_helicopter'] = r['s'] == 'fall' and r['heli']
        shot('crate', [r['x'] + 16, 5, r['z'] + 14, r['x'], 11, r['z']])
        r = pg.evaluate("""(()=>{ const K=CityLife.play.crate, k={x:app.px,z:app.pz}; for(let i=0;i<60;i++) CityLife.update(0.05); app.px=K.x+1; app.pz=K.z; app.py=0; app.boostGauge=10; app.superDashTimer=0; CityLife.update(0.05); const g=app.boostGauge; CityLife.update(0.05); const o={s:K.s,gain:g-10,again:app.boostGauge-g,vis:CityLife.crate.visible}; app.px=k.x; app.pz=k.z; return o; })()""")
        checks['supply_pays_once'] = r['s'] == 'done' and r['gain'] >= 8 and abs(r['again']) < 0.01 and not r['vis']
        r = pg.evaluate("""(()=>{ CityLife.update(0.05); TourScope.newRun(); return {play:CityLife.play, f:CityLife.flockMesh.visible, c:CityLife.crate.visible, h:CityLife.helis[0].on}; })()""")
        checks['run_boundary_clears_them'] = r['play'] is None and not r['f'] and not r['c'] and not r['h']
        r = pg.evaluate("""(async()=>{ if (SoundStudio.init) await SoundStudio.init(); for(let i=0;i<100 && SFX_SAMPLE_NAMES.some((n)=>!SfxBank.buffers[n]);i++) await new Promise((r)=>setTimeout(r,100)); const o={}; SFX_SAMPLE_NAMES.forEach(n=>{ const b=SfxBank.buffers[n]; if(!b){o[n]=null;return;} const d=b.getChannelData(0); let pk=0,e=0; for(const v of d){pk=Math.max(pk,Math.abs(v)); e+=v*v;} o[n]=[+pk.toFixed(2),+Math.sqrt(e/d.length).toFixed(3)]; }); return o; })()""")
        print('sounds', json.dumps(r), file=sys.stderr)
        checks['every_recorded_sound_loads'] = all(v and v[0] > 0.08 and v[1] > 0.004 for v in r.values())
    b.close()
checks['every_city_has_a_skyline_and_a_cast'] = all(c['sky'] and c['parts'] >= 3 for c in cities.values())
checks['every_city_has_its_stalls'] = all(c['stalls'] >= 3 for c in cities.values())
checks['no_page_errors'] = not errors
print(json.dumps({'cities': cities}, ensure_ascii=False), file=sys.stderr)
print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
fails = [k for k, v in checks.items() if not v]
print('FAIL:', fails, 'PASS', len(checks) - len(fails), '/', len(checks))
sys.exit(1 if fails else 0)
