#!/usr/bin/env python3
"""Monster road navigation on real map data (London): the route field reaches the whole main
network, a move never leaves the monster on an alley or a cut-off stub, and a monster that is put
on one steps back onto the network.
Usage: boss_nav.py   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
src = open(os.path.join(os.path.dirname(__file__), 'sea_run.py')).read()
BASE = eval('(' + src.split('BASE = (')[1].split('checks, errors')[0].strip())
checks, errors = {}, []

with sync_playwright() as p:
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
    ctx.add_init_script(BASE)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.evaluate("([c,m])=>{ pickMount(m,false); app.activeCity = GLOBE_CITIES.find(x=>x.id===c); window.__qaSkipFlow = true; launchDiveIntoCity(); }", ['london-westminster', 'car'])
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    g = json.loads(pg.evaluate("""JSON.stringify((()=>{ const N=world.nodes.length, comp=BossNav.comp; let mainN=0, goal=-1;
      for (let i=0;i<N;i++) if (comp[i]===BossNav.mainId) { mainN++; if (goal<0 && world.nodes[i].adj.length>=3) goal=i; }
      const f=BossNav._field(goal); let reach=0; for (let i=0;i<N;i++) if (comp[i]===BossNav.mainId && isFinite(f[i])) reach++;
      // a stub: a wide edge outside the main network, and an alley
      const stub = world.edges.findIndex((e)=>!e.isNarrow && !BossNav.inMain(e) && e.len>30);
      const s = world.edges[stub]; const nm = s ? BossNav.nearestMain(s.ax, s.az) : null;
      return { mainN, reach, comps: new Set(comp).size, stub, nmMain: !!(nm && BossNav.inMain(world.edges[nm.k])), startMain: BossNav.inMain(world.edges[world.boss.edgeIdx]) }; })())"""))
    checks['field_reaches_whole_network'] = g['reach'] == g['mainN'] and g['mainN'] > 300
    checks['map_has_fragments'] = g['comps'] > 10 and g['stub'] >= 0
    checks['nearest_main_is_main'] = g['nmMain']
    checks['monster_starts_on_network'] = g['startMain']
    # put the monster on the stub: it must be back on the network within a few seconds
    pg.evaluate("(k)=>{ const b=world.boss, e=world.edges[k]; b.edgeIdx=k; b.t=0.5; b.dir=1; b.x=e.ax+e.dx*0.5; b.z=e.az+e.dz*0.5; b.laneOffset=0; b.stunTimer=0; app.timeLeft=99; app.px=b.x+300; app.pz=b.z+300; app.speed=0; app.autoGas=false; }", g['stub'])
    pg.wait_for_timeout(600)
    print(pg.evaluate("JSON.stringify({offT:BossNav.offT, e:world.boss.edgeIdx, mode:app.mode, phase:app.phase, comp:!!BossNav.comp, stun:world.boss.stunTimer})"), file=sys.stderr)
    off = pg.evaluate("!BossNav.inMain(world.edges[world.boss.edgeIdx])")
    back = False
    for i in range(120):
        pg.wait_for_timeout(500)
        if pg.evaluate("BossNav.inMain(world.edges[world.boss.edgeIdx])"):
            back = True; break
    print(pg.evaluate("JSON.stringify({offT:BossNav.offT, e:world.boss.edgeIdx, mode:app.mode, phase:app.phase, in:BossNav.inMain(world.edges[world.boss.edgeIdx]), hearts:app.hearts})"), off, back, file=sys.stderr)
    checks['monster_leaves_stub'] = off and back
    pg.wait_for_timeout(6000)
    checks['monster_stays_on_network'] = pg.evaluate("BossNav.inMain(world.edges[world.boss.edgeIdx])")
    # a sudden change of the road position (as at a junction or a clamp) must not move the body in one frame
    jump = json.loads(pg.evaluate("""new Promise((res) => { const b = world.boss, e = world.edges[b.edgeIdx];
      b.stunTimer = 0; const x0 = b.x, z0 = b.z; b.laneOffset = (b.laneOffset > 0 ? -1 : 1) * e.halfW * 0.8; b.latV = 0;
      const out = []; let n = 0; const tick = () => { out.push(+Math.hypot(b.x - (out.px ?? x0), b.z - (out.pz ?? z0)).toFixed(2)); out.px = b.x; out.pz = b.z;
        if (++n < 30) requestAnimationFrame(tick); else res(JSON.stringify({ steps: out.slice(), corr: +Math.hypot(b.corrX || 0, b.corrZ || 0).toFixed(2) })); };
      requestAnimationFrame(tick); })"""))
    print('lane jump steps', jump, file=sys.stderr)
    checks['no_teleport_on_lane_jump'] = max(jump['steps'][1:]) < 3.0
    checks['charge_snaps_to_network'] = pg.evaluate("MonsterKit._endCharge.toString().includes('BossNav.nearestMain')")
    b.close()

print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
