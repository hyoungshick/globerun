"""A ride driven head-on into a building with auto-gas (the touch default) backs out by itself.

Touch has no reverse control. Before WallUnstick, auto-gas kept the ride pressed into the wall,
too slow to turn, for good. For each mount the ride is put a few metres from a building, facing it,
in a chase with auto-gas on and nothing held; after 5 s of play it must have left the wall
(turned away and moved off). Prints {"checks": {...}} and exits non-zero on a failure.

Usage: python3 tools/qa/wall_unstick.py [city_id]   (server on 8080, or GLOBERUN_URL)
"""
import sys, os, json
from playwright.sync_api import sync_playwright
url = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
city = sys.argv[1] if len(sys.argv) > 1 else 'seoul-gwanghwamun'
INIT = r"""
localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));
localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));
localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');
localStorage.setItem('globerun_autogas','1');
"""
# Find a building whose side can be reached head-on from a clear spot 7 m away, and put the ride there.
PLACE = r"""() => {
  const P = PhysicsArena, r = 1.4;
  const b0 = world.boss;
  for (let i = 0; i < P.buildings.length; i++) {
    const b = P.buildings[i];
    if (b.h < 4 || b.hw < 5 || b.hd < 5) continue;
    for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      // walk out from the centre until clear of this building, then 7 m more
      let d = 0; while (d < 80 && P.wallAt(b.cx + dx * d, b.cz + dz * d, 0.3, 1)) d += 0.5;
      if (d >= 80) continue;
      const x = b.cx + dx * (d + 7), z = b.cz + dz * (d + 7);
      if (P.wallAt(x, z, r + 1.5, 1)) continue;
      if (b0 && Math.hypot(b0.x - x, b0.z - z) < 60) continue;
      app.px = x; app.pz = z; app.py = 0.6; app.heading = Math.atan2(-dx, -dz);
      app.speed = 0; P.vx = P.vz = 0; P.impVx = P.impVz = 0; P.yawSpinVel = 0; app.yawVel = 0;
      P.wallX = null; P.wallZ = null;
      return { x, z, heading: app.heading, i };
    }
  }
  return null;
}"""

def wait_for(pg, expr, ms):
    try: pg.wait_for_function(expr, timeout=ms); return True
    except Exception: return False

checks, detail, errs = {}, {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    for mount in ['car', 'bike', 'hippo', 'dino']:
        ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(INIT)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(url + '?notitle'); wait_for(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000); pg.wait_for_timeout(1000)
        pg.evaluate("([id, m]) => { app.activeCity = GLOBE_CITIES.find(c => c.id === id); pickMount(m, false); launchDiveIntoCity(); }", [city, mount])
        wait_for(pg, "app.mode==='mountPick'", 240000); pg.wait_for_timeout(600)
        pg.click('#mpGo'); wait_for(pg, "app.phase==='cruise'", 30000); pg.wait_for_timeout(500)
        pg.click('#cruiseSkipBtn'); wait_for(pg, "app.mode==='bossIntro'", 30000)
        pg.evaluate('finishBossIntroAndStartChase()'); wait_for(pg, "app.phase==='chase'", 30000)
        pg.wait_for_timeout(1200)
        pg.evaluate("() => { app.timeLeft = 999; app.autoGas = true; renderer.setPixelRatio(0.35); }")
        start = pg.evaluate(PLACE)
        if not start:
            checks[mount + '_placed'] = False; ctx.close(); continue
        # Time played, not wall time: software rendering is slow, so wait for 5 s of game time.
        pg.evaluate("() => { window.__t0 = app.elapsedSec; window.__minSpd = 99; window.__hit = false; window.__iv = setInterval(() => { if (PhysicsArena.wallPush || (typeof WallUnstick !== 'undefined' && WallUnstick.sinceWall < 0.05)) window.__hit = true; }, 16); }")
        wait_for(pg, "app.elapsedSec - window.__t0 > 5", 120000)
        end = pg.evaluate("() => ({ x: app.px, z: app.pz, heading: app.heading, speed: app.speed, played: app.elapsedSec - window.__t0, hit: window.__hit })")
        dh = abs((end['heading'] - start['heading'] + 3.14159) % 6.28318 - 3.14159)
        moved = ((end['x'] - start['x']) ** 2 + (end['z'] - start['z']) ** 2) ** 0.5
        # Still facing the wall and within the 7 m approach = stuck.
        left_wall = dh > 0.9 and end['speed'] > 3
        detail[mount] = {'turned_rad': round(dh, 2), 'moved_m': round(moved, 1), 'speed': round(end['speed'], 1), 'played_s': round(end['played'], 1), 'hit_wall': end['hit']}
        checks[mount + '_reached_wall'] = bool(end['hit'])
        checks[mount + '_backed_out'] = bool(left_wall)
        ctx.close()
    b.close()
checks['no_page_errors'] = not errs
print(json.dumps({'checks': checks, 'detail': detail, 'errors': errs[:5]}, indent=1))
sys.exit(0 if all(checks.values()) else 1)
