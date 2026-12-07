import sys
from playwright.sync_api import sync_playwright
city = sys.argv[1]; out = sys.argv[2]; shots = int(sys.argv[3]) if len(sys.argv) > 3 else 4
side = sys.argv[4] if len(sys.argv) > 4 else 'side'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 800, 'height': 450}); logs=[]
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.goto('http://127.0.0.1:8080/index.html?notitle&gfx=medium'); pg.wait_for_timeout(3500)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true")
    pg.evaluate(f'focusGlobeOnCity(GLOBE_CITIES[{city}], false, true)')
    pg.click('#launchOpenWorldBtn')
    for _ in range(80):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(300)
    pg.evaluate('finishBossIntroAndStartChase()')
    pg.evaluate("""(() => { window.__camSide = '%s'; FeelFX.applyCamera = function(cam){ const b = world.boss; if (!b) return false;
       const r = window.__camSide === 'front' ? 0 : (window.__camSide === 'back' ? Math.PI : Math.PI/2);
       const a = b.yaw + r; cam.position.set(b.x + Math.sin(a)*12, 3.2, b.z + Math.cos(a)*12); cam.lookAt(b.x, 2.6, b.z); return true; };
       document.getElementById('drivingHud').style.display='none'; document.getElementById('speedFXCanvas').style.display='none';
       const ud = world.boss.mesh.userData; ['bossArrow','bossGroundRing','bossSkyPillar','bossSkyCore'].forEach(k => { if (ud[k]) ud[k].visible = false; ud[k] = null; });
       world.items.forEach(it => { if (it.mesh) it.mesh.visible = false; });
       if (OpeningActionGuide.jumpPad) OpeningActionGuide.jumpPad.group.visible = false; if (OpeningActionGuide.boostPad) OpeningActionGuide.boostPad.group.visible = false; })()""" % side)
    pg.keyboard.down('ArrowUp')
    for i in range(shots):
        pg.wait_for_timeout(700); pg.screenshot(path=f'{out}_{i}.png')
    print(pg.evaluate('({hp: world.boss.hp, move: world.boss.life && world.boss.life.move, persona: world.boss.life && world.boss.life.persona.move, spd: world.boss.curSpd})'), logs[:3])
    b.close()
