import os
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
import sys, json, time
from playwright.sync_api import sync_playwright
out=sys.argv[1]; superdash = len(sys.argv)>2 and sys.argv[2]=='super'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 960, 'height': 540}, device_scale_factor=float(__import__('os').environ.get('DPR','1')))
    logs=[]
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type=='error' and 'TUNNEL' not in m.text else None)
    pg.goto(BASE + '?notitle&gfx=high')
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true")
    pg.wait_for_timeout(4000)
    pg.click('#launchOpenWorldBtn')
    for _ in range(80):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(400)
    pg.evaluate('finishBossIntroAndStartChase()')
    pg.wait_for_timeout(1500)
    pg.keyboard.down('ArrowUp')
    setup = """(() => { const b = world.boss; b.evadeTimer = 0; 
      const hx = Math.sin(b.heading||0), hz = Math.cos(b.heading||0);
      app.px = b.x - (b.headingX||hx) * 9; app.pz = b.z - (b.headingZ||hz) * 9;
      app.heading = Math.atan2(b.x - app.px, b.z - app.pz);
      app.speed = 60; PhysicsArena.vx = Math.sin(app.heading)*60; PhysicsArena.vz = Math.cos(app.heading)*60;
      %s
      return {bx:b.x,bz:b.z,hp:b.hp}; })()""" % ("app.boostGauge=100; PhysicsArena.activateDashSurge();" if superdash else "app.boostTimer = 0.8;")
    print(pg.evaluate(setup))
    for i in range(7):
        pg.screenshot(path=f'{out}_{i}.png')
    print(pg.evaluate('({hp: world.boss.hp, chroma: FeelFX.chroma, flash: FeelFX.flash, sparks: SparkFX.sparks.filter(s=>s.life>0).length, mode: app.mode})'))
    b.close()
for l in logs[-10:]: print(l[:300])
