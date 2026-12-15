#!/usr/bin/env python3
"""Checks Busan's bay and the shark's sea run: the bay is water where drawn and only there, no road
runs through it, its mouth is too deep to wade, other cities are unchanged, the hippo swims it and
the car does not, the buoy lane is far shorter than the road round, and in a bay run the shark goes
round by road to the far side.
Usage: sea_run.py [out_dir]"""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html?notitle')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/sea_run_qa'
os.makedirs(OUT, exist_ok=True)
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
checks, errors = {}, []


def city(pg, cid, mount):
    pg.evaluate("([c,m])=>{ pickMount(m,false); app.activeCity = GLOBE_CITIES.find(x=>x.id===c); window.__qaSkipFlow = true; launchDiveIntoCity(); }", [cid, mount])
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    pg.wait_for_timeout(400)


with sync_playwright() as p:
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
    ctx.add_init_script(BASE)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.wait_for_timeout(800)

    # --- other cities keep their straight coast
    city(pg, 'tokyo-minato', 'car')
    checks['other_city_no_bay'] = pg.evaluate("world.bay === null && SeaRun._sides().length === 0 || (world.bay === null)")
    pg.evaluate("returnToEarthGlobe()"); pg.wait_for_timeout(800)

    # --- Busan's bay
    city(pg, 'busan-haeundae', 'hippo')
    geo = json.loads(pg.evaluate("""JSON.stringify((()=>{ const B=world.bay; if(!B) return null;
      const roads = world.edges.filter(e=>{ for(let k=0;k<=12;k++){ const x=e.ax+e.dx*k/12, z=e.az+e.dz*k/12; const bi=bayInner(x,z); if(bi!==null && bi>-e.halfW-4) return true;} return false; }).length;
      const mid = queryEnvironmentAt(B.cx, B.cz - B.sgn*B.rz*0.5).waterDepth;
      const mouth = [0.6,0.3,0,-0.3,-0.6].map(f=>queryEnvironmentAt(B.cx + f*B.rx, B.cz + B.sgn*8).waterDepth);
      const inland = [[B.cx - B.rx - 40, B.cz - B.sgn*60],[B.cx + B.rx + 40, B.cz - B.sgn*60],[B.cx, B.cz - B.sgn*(B.rz + 40)]].map(([x,z])=>[queryEnvironmentAt(x,z).waterDepth, isWaterAt(x,z)]);
      const inside = isWaterAt(B.cx, B.cz - B.sgn*B.rz*0.5);
      return { roads, mid, mouth, inland, inside, sides: SeaRun._sides().length }; })())"""))
    checks['bay_exists'] = geo is not None
    checks['bay_no_roads'] = geo['roads'] == 0
    checks['bay_deep_middle'] = geo['mid'] >= 2.45 and geo['inside']
    checks['bay_mouth_not_wadeable'] = min(geo['mouth']) >= 2.45
    checks['inland_stays_dry'] = all(d == 0 and not w for d, w in geo['inland'])
    checks['bay_two_sides'] = geo['sides'] == 2

    # --- the hippo swims it
    pg.evaluate("(()=>{ const B=world.bay; app.px=B.cx; app.pz=B.cz - B.sgn*B.rz*0.5; app.speed=10; })()")
    pg.wait_for_timeout(1500)
    checks['hippo_swims_bay'] = pg.evaluate("app.mode==='driving' && queryEnvironmentAt(app.px, app.pz).waterDepth > 1.5")

    # --- the bay run: the shark goes round by road, the buoy lane is the short way across
    lane = json.loads(pg.evaluate("""JSON.stringify((()=>{ const [s0,s1]=SeaRun._sides(); const pts=SeaRun.lanePts();
      let L=0; for(let i=1;i<pts.length;i++) L+=Math.hypot(pts[i].x-pts[i-1].x, pts[i].z-pts[i-1].z);
      const road = BossNav._field(s1.node, true)[s0.node];
      const wet = pts.slice(1,-1).every(q=>queryEnvironmentAt(q.x,q.z).waterDepth>=1.25);
      return { buoys: SeaRun.lane.length, L, road, wet }; })())"""))
    checks['buoys_shown'] = lane['buoys'] >= 8
    checks['lane_through_water'] = lane['wet']
    checks['lane_much_shorter'] = lane['L'] < 0.6 * lane['road']
    pg.evaluate("""(()=>{ const s=SeaRun._sides()[0]; const n=world.nodes[s.node]; const b=world.boss;
      const ei=n.adj[0], e=world.edges[ei]; b.edgeIdx=ei; b.t = e.a===s.node?0.05:0.95; b.x=n.x; b.z=n.z; b.laneOffset=0; b.stunTimer=0;
      SeaRun.cd=0; SeaRun.loops=0; b.hp=b.maxHp; app.timeLeft = 99; app.autoGas=false; app.keys.up=false;
      const B=world.bay; app.px=B.cx; app.pz=B.cz - B.sgn*B.rz*0.4; app.speed=0; })()""")
    seen = {'started': False, 'goal': False, 'flag': False, 'wet': False, 'shot': False}
    for i in range(480):
        pg.wait_for_timeout(250)
        st = json.loads(pg.evaluate("""JSON.stringify((()=>{ const b=world.boss, S=SeaRun.S;
          return { on: !!S, goal: !!S && BossNav.goal===S.to.node, flag: !!SeaRun.flag, wet: inBay(b.x,b.z), loops: SeaRun.loops }; })())"""))
        if st['on']:
            seen['started'] = True; seen['goal'] |= st['goal']; seen['flag'] |= st['flag']
            if not seen['shot']:
                seen['shot'] = True
                pg.evaluate("app.timeLeft = 99")
                pg.evaluate("(()=>{ const B=world.bay, f=SeaRun.flag; app.px=B.cx; app.pz=B.cz - B.sgn*(B.rz+30); app.heading=Math.atan2(f.position.x-app.px, f.position.z-app.pz); })()")
                pg.wait_for_timeout(500)
                pg.screenshot(path=f'{OUT}/bay_run.png')
                pg.evaluate("(()=>{ const B=world.bay; app.px=B.cx; app.pz=B.cz - B.sgn*B.rz*0.4; })()")
        seen['wet'] |= st['wet']
        if st['on'] and seen['shot'] and 'jump' not in seen:
            # the full loop is about 1.3 km of road; move the shark to the last stretch of its route
            seen['jump'] = pg.evaluate("""(()=>{ const S=SeaRun.S, d=BossNav._field(S.to.node, true), b=world.boss;
              let best=-1, bd=Infinity; world.edges.forEach((e,i)=>{ if(e.isNarrow) return; const far=Math.max(d[e.a],d[e.b]), near=Math.min(d[e.a],d[e.b]);
                if (isFinite(far) && far>120 && near<far && Math.abs(far-220)<bd) { bd=Math.abs(far-220); best=i; } });
              if (best<0) return false; const e=world.edges[best], fwd=d[e.b]<d[e.a]; b.edgeIdx=best; b.dir=fwd?1:-1; b.t=fwd?0.05:0.95;
              b.x=e.ax+e.dx*b.t; b.z=e.az+e.dz*b.t; b.laneOffset=0; return true; })()""")
        if st['loops'] >= 1: break
    checks['bay_run_starts'] = seen['started']
    checks['bay_run_heads_other_side'] = seen['goal'] and seen['flag'] and seen.get('jump') is True
    checks['shark_stays_on_land'] = not seen['wet']
    fin = json.loads(pg.evaluate("JSON.stringify({ arrived: SeaRun.lastArrived, loops: SeaRun.loops, on: SeaRun.active(), flag: !!SeaRun.flag, t: SeaRun.S && SeaRun.S.t })"))
    print('bay run end', fin, file=sys.stderr)
    checks['bay_run_finishes'] = fin['loops'] == 1 and fin['arrived'] is True and not fin['on'] and not fin['flag']
    checks['ai_resumes'] = pg.evaluate("(()=>{ const b=world.boss; const x=b.x, z=b.z; return new Promise(r=>setTimeout(()=>r(Math.hypot(b.x-x,b.z-z)>1), 1500)); })()")

    # --- hints
    checks['passport_busan_shortcut'] = pg.evaluate("(()=>{ Passport.open(); Passport.sel='busan-haeundae'; Passport.render(); const t=document.querySelector('#passportModal .pp-info').textContent; Passport.close(); return t.includes('지름길'); })()")
    checks['lobby_tip_busan'] = pg.evaluate("(()=>{ Passport.lobbyTip(GLOBE_CITIES.find(c=>c.id==='busan-haeundae')); return document.getElementById('lobbyCityTip').textContent.includes('바다 지름길'); })()")
    pg.evaluate("returnToEarthGlobe()"); pg.wait_for_timeout(800)

    # --- the car cannot use the bay
    city(pg, 'busan-haeundae', 'car')
    pg.evaluate("(()=>{ const B=world.bay; app.px=B.cx; app.pz=B.cz - B.sgn*B.rz*0.5; app.speed=10; })()")
    pg.wait_for_timeout(1500)
    checks['car_cannot_swim_bay'] = pg.evaluate("app.mode==='respawning' || app.hearts < app.maxHearts || queryEnvironmentAt(app.px, app.pz).waterDepth < 1.3")
    b.close()

print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
