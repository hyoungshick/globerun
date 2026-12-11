"""Films promo scenes from the real game at 30 fps by stepping the game clock frame by frame.

usage: python3 tools/store/film_promo.py <scene,scene,...> [out_dir]
Each scene is written as JPEG frames to <out_dir>/<scene>/0000.jpg ... (1920 x 1080).
Needs the local server on :8080. Never films Antarctica, the final boss or the Titan escape stage.
"""
import os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
scenes = sys.argv[1].split(',')
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/promo'
FPS = 30
VIEW = dict(viewport={'width': 960, 'height': 540}, device_scale_factor=2, is_mobile=True, has_touch=True,
            user_agent='Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')
PREP = "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true"

# Stop the real loop; frames are advanced with step(ms).
FREEZE = """() => { window.__now = performance.now(); window.requestAnimationFrame = () => 0;
  window.step = (ms) => { window.__now += ms; tick(window.__now); }; return true; }"""
BEHIND = """([back, lat]) => { const b = world.boss; const e = world.edges[b.edgeIdx];
  const ux = e.dx / e.len * b.dir, uz = e.dz / e.len * b.dir;
  app.px = b.x - ux * back + uz * lat; app.pz = b.z - uz * back - ux * lat; app.heading = Math.atan2(ux, uz); return true; }"""
CAM = """([side, up, back, w, fov]) => { FeelFX.applyCamera = function (cam) {
  const h = app.heading, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
  cam.position.set(app.px - fx * back + rx * side, up, app.pz - fz * back + rz * side);
  const b = world.boss || { x: app.px + fx * 20, z: app.pz + fz * 20 };
  cam.lookAt(app.px + (b.x - app.px) * w, 1.6 + 1.2 * w, app.pz + (b.z - app.pz) * w);
  if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  return true; }; return true; }"""
TIDY = """() => { const ud = world.boss && world.boss.mesh.userData;
  if (ud) ['bossArrow', 'bossSkyPillar', 'bossSkyCore'].forEach((k) => { if (ud[k]) ud[k].visible = false; });
  document.getElementById('speedFXCanvas').style.visibility = 'hidden';
  if (OpeningActionGuide.jumpPad) OpeningActionGuide.jumpPad.group.visible = false;
  if (OpeningActionGuide.boostPad) OpeningActionGuide.boostPad.group.visible = false;
  (world.items || []).forEach((it) => { if (it.mesh) it.mesh.visible = false; });
  return true; }"""


def wait(pg, cond, ms=200000):
    try:
        pg.wait_for_function(cond, timeout=ms); return True
    except Exception:
        return False


def page(br):
    pg = br.new_page(**VIEW)
    pg.on('pageerror', lambda e: print('pageerror', str(e)[:160], flush=True))
    pg.goto(BASE + '?notitle&gfx=high'); pg.wait_for_timeout(4000)
    pg.evaluate(PREP)
    # Coach hints and callouts would fight the burnt-in captions.
    pg.evaluate("() => { const st = document.createElement('style'); st.textContent = '#firstRunCallout { display: none !important; }'; document.head.appendChild(st); }")
    return pg


def chase(pg, city):
    pg.evaluate(f'focusGlobeOnCity(GLOBE_CITIES[{city}], false, true)')
    pg.click('#launchOpenWorldBtn')
    wait(pg, "app.mode==='bossIntro'")
    pg.evaluate('finishBossIntroAndStartChase()')
    pg.wait_for_timeout(1200)


def film(pg, name, sec, each=None, at=None):
    """each(i): JS run before every frame; at: {frame: JS} one-off events."""
    d = f'{out}/{name}'; os.makedirs(d, exist_ok=True)
    pg.evaluate(FREEZE)
    n = int(sec * FPS)
    for i in range(n):
        if at and i in at: pg.evaluate(at[i])
        if each: pg.evaluate(each, i)
        pg.evaluate(f'step({1000 / FPS})')
        pg.screenshot(path=f'{d}/{i:04d}.jpg', type='jpeg', quality=92)
    print('filmed', name, n, flush=True)


# Drive along at about the monster's pace so the shot holds its framing.
DRIVE = "(i) => { app.keys.up = true; const b = world.boss; if (b) { const d = Math.hypot(b.x - app.px, b.z - app.pz); app.speed = Math.min(app.speed, (b.curSpd || 25) + (d > 26 ? 3 : -3)); app.boostTimer = 0; } }"

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for sc in scenes:
        pg = page(br)
        if sc == 's1_globe':
            pg.evaluate('focusGlobeOnCity(GLOBE_CITIES[5], false, true)'); pg.wait_for_timeout(1500)
            film(pg, sc, 4.0, at={30: 'focusGlobeOnCity(GLOBE_CITIES[0], false, false)', 75: 'focusGlobeOnCity(GLOBE_CITIES[4], false, false)'})
        elif sc == 's2_intro':
            pg.evaluate('focusGlobeOnCity(GLOBE_CITIES[5], false, true)'); pg.click('#launchOpenWorldBtn')
            wait(pg, "app.mode==='bossIntro'"); pg.wait_for_timeout(300)
            film(pg, sc, 4.0)
        elif sc == 's3_chase':
            chase(pg, 5); pg.evaluate(BEHIND, [24, 2.4]); pg.evaluate(TIDY); pg.evaluate(CAM, [-3.0, 2.4, 6.5, 0.7, 48])
            film(pg, sc, 4.5, each=DRIVE)
        elif sc == 's3b_dash':
            # Full-gauge super dash with the game's own speed lines, FOV kick and flames.
            chase(pg, 5); pg.evaluate(BEHIND, [70, 1.0])
            pg.evaluate("() => { const ud = world.boss.mesh.userData; ['bossArrow', 'bossSkyPillar', 'bossSkyCore'].forEach((k) => { if (ud[k]) ud[k].visible = false; }); if (OpeningActionGuide.jumpPad) OpeningActionGuide.jumpPad.group.visible = false; if (OpeningActionGuide.boostPad) OpeningActionGuide.boostPad.group.visible = false; return true; }")
            film(pg, sc, 3.8, each="(i) => { app.keys.up = true; if (i < 8) app.speed = Math.min(app.speed, 22); }",
                 at={8: "(() => { app.boostGauge = 100; PhysicsArena.activateDashSurge(); })()"})
        elif sc == 's4_skill':
            chase(pg, 13); pg.evaluate(BEHIND, [26, 0]); pg.evaluate(TIDY); pg.evaluate(CAM, [0, 7.0, 9, 0.55, 55])
            film(pg, sc, 4.0, each=DRIVE, at={6: "(() => { const b = world.boss; b.life.moveCd = 0; BossLife._startMove(b, 20); })()"})
        elif sc == 's5_dive':
            chase(pg, 1); pg.evaluate(BEHIND, [22, 2.0]); pg.evaluate(TIDY); pg.evaluate(CAM, [-6, 3.2, 4, 0.75, 50])
            film(pg, sc, 3.5, each=DRIVE, at={4: "(() => { const b = world.boss; b.life.moveCd = 0; BossLife._startMove(b, 20); })()"})
        elif sc == 's6_ram':
            # A real takedown: the last ram on the Seoul tiger wagon, then the game's own action replay.
            chase(pg, 0); pg.evaluate(TIDY)
            pg.evaluate("""() => { const bb = world.boss; bb.hp = Math.min(bb.hp, 14); PhysicsArena.bossHitCooldown = 0;
              app.px = bb.x - Math.sin(bb.yaw) * 7; app.pz = bb.z - Math.cos(bb.yaw) * 7; app.heading = bb.yaw; app.speed = 55; app.keys.up = true; }""")
            film(pg, sc, 5.5, each="(i) => { if (app.mode === 'driving') app.keys.up = true; }")
        elif sc == 's7_gp':
            pg.evaluate("app.activeCity = GP_CITY; window.__qaSkipPick = true; launchDiveIntoCity()")
            wait(pg, "BonusRunner.active && app.phase==='bonus'"); pg.wait_for_timeout(800)
            film(pg, sc, 3.0, each=DRIVE)
        pg.close()
    br.close()
