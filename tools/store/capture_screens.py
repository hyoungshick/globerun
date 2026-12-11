"""Store screenshots (1920 x 1080) staged in the real game with the sculpted models.

usage: python3 tools/store/capture_screens.py [out_dir]   (needs the local server on :8080)
Never shows Antarctica, the final boss or the Titan escape stage (story twist).
"""
import os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/store_screens'
os.makedirs(out, exist_ok=True)
VIEW = dict(viewport={'width': 960, 'height': 540}, device_scale_factor=2, is_mobile=True, has_touch=True,
            user_agent='Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')

PREP = "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true"

# Puts the player `back` metres behind the monster on its road, `lat` metres to the side, facing it.
BEHIND = """([back, lat]) => { const b = world.boss; const e = world.edges[b.edgeIdx];
  const ux = e.dx / e.len * b.dir, uz = e.dz / e.len * b.dir;
  app.px = b.x - ux * back + uz * lat; app.pz = b.z - uz * back - ux * lat; app.heading = Math.atan2(ux, uz);
  return Math.hypot(b.x - app.px, b.z - app.pz); }"""
CLEAN = """(() => { document.getElementById('speedFXCanvas').style.visibility = 'hidden';
  const ud = world.boss && world.boss.mesh.userData; if (ud) ['bossArrow', 'bossSkyPillar', 'bossSkyCore'].forEach((k) => { if (ud[k]) ud[k].visible = false; }); })()"""
# Cinematic camera: offset from the player (side, up, back in metres), looking toward the monster.
CAM = """([side, up, back, w, fov]) => { FeelFX.applyCamera = function (cam) {
  const h = app.heading, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
  cam.position.set(app.px - fx * back + rx * side, up, app.pz - fz * back + rz * side);
  const b = world.boss || { x: app.px + fx * 20, z: app.pz + fz * 20 };
  cam.lookAt(app.px + (b.x - app.px) * w, 1.6 + 1.2 * w, app.pz + (b.z - app.pz) * w);
  if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  return true; }; }"""


def page(br):
    pg = br.new_page(**VIEW)
    pg.on('pageerror', lambda e: print('pageerror', str(e)[:160]))
    pg.goto(BASE + '?notitle&gfx=high'); pg.wait_for_timeout(4000)
    pg.evaluate(PREP)
    return pg


def wait(pg, cond, ms=200000):
    try:
        pg.wait_for_function(cond, timeout=ms); return True
    except Exception:
        return False


def chase(pg, city):
    pg.evaluate(f'focusGlobeOnCity(GLOBE_CITIES[{city}], false, true)')
    pg.click('#launchOpenWorldBtn')
    wait(pg, "app.mode==='bossIntro'")
    pg.evaluate('finishBossIntroAndStartChase()')
    pg.wait_for_timeout(1500)


def shot(pg, name):
    pg.screenshot(path=f'{out}/{name}.png'); print('saved', name, flush=True)


with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

    # 1. Globe lobby
    pg = page(br)
    pg.evaluate('focusGlobeOnCity(GLOBE_CITIES[0], false, true)'); pg.wait_for_timeout(2500)
    shot(pg, '01_globe'); pg.close()

    # 2. Monster intro: London bus close-up with its card
    pg = page(br)
    pg.evaluate('focusGlobeOnCity(GLOBE_CITIES[5], false, true)'); pg.click('#launchOpenWorldBtn')
    wait(pg, "app.mode==='bossIntro'"); pg.wait_for_timeout(2600)
    shot(pg, '02_monster_intro'); pg.close()

    # 3. Chase: right behind the London bus
    pg = page(br); chase(pg, 5)
    pg.evaluate(BEHIND, [22, 2.4]); pg.evaluate(CLEAN); pg.evaluate(CAM, [-3.2, 2.4, 6.5, 0.75, 46]); pg.wait_for_timeout(2500)
    shot(pg, '03_chase'); pg.close()

    # 4. Ram: the Seoul tiger wagon taking hits, shedding chunks
    pg = page(br); chase(pg, 0)
    pg.evaluate(BEHIND, [10, 1.5]); pg.evaluate(CLEAN); pg.evaluate(CAM, [3.6, 3.4, 7.5, 0.7, 50]); pg.wait_for_timeout(1500)
    pg.evaluate("""(() => { const b = world.boss; const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
      for (let i = 0; i < 3; i++) CrumpleEngine.deformVehicle(b.mesh, b.x - s * 3, b.z - c * 3, 1.6, 0.5);
      b.hp = b.maxHp * 0.5; detachBossArmorPanelsForHp(b);
      FXPool.spawnMetalDebris(b.x, 2, b.z, b.mesh.userData.primaryHex, b.mesh.userData.accentHex, 10);
      FXPool.spawnShockwave(b.x, 0.4, b.z, 0xfde047, 10);
      app.hitCombo = 4; })()""")
    pg.wait_for_timeout(450)
    shot(pg, '04_ram'); pg.close()

    # 5. Signature skill: Rio carnival fireworks barrage
    pg = page(br); chase(pg, 13)
    pg.evaluate(BEHIND, [26, 0]); pg.evaluate(CLEAN); pg.evaluate(CAM, [0, 7.5, 9, 0.55, 55]); pg.wait_for_timeout(1500)
    pg.evaluate("(() => { const b = world.boss; b.life.moveCd = 0; BossLife._startMove(b, 20); })()")
    wait(pg, "MonsterSignature.marks.length > 0 && MonsterSignature.marks.some((m) => m.t > m.delay - m.fly + 0.15)", 60000)
    shot(pg, '05_skill'); pg.close()

    # 6. Grand Prix with the monster rivals
    pg = page(br)
    pg.evaluate("app.activeCity = GP_CITY; window.__qaSkipPick = true; launchDiveIntoCity()")
    wait(pg, "BonusRunner.active && app.phase==='bonus'")
    pg.wait_for_timeout(5000); pg.evaluate(CLEAN)
    shot(pg, '06_grandprix'); pg.close()

    # 7. Garage with the roadster
    pg = page(br)
    pg.evaluate("app.clearedRegions[GLOBE_CITIES[0].id] = true; app.clearedRegions[GLOBE_CITIES[1].id] = true; StarShop.open()")
    pg.wait_for_timeout(2500)
    shot(pg, '07_garage'); pg.close()

    br.close()
