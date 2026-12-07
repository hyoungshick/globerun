import os
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 960, 'height': 540}); logs=[]
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error','warning') and 'TUNNEL' not in m.text and 'GL Driver' not in m.text else None)
    pg.goto(BASE + '?notitle&gfx=high'); pg.wait_for_timeout(4000)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true")
    pg.mouse.click(5,5)
    pg.click('#launchOpenWorldBtn')
    for _ in range(80):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(300)
    pg.evaluate('finishBossIntroAndStartChase()'); pg.wait_for_timeout(1200)
    pg.keyboard.down('ArrowUp')
    pg.evaluate("""(() => { const b = world.boss; b.hp = 20; b.evadeTimer = 0;
      app.px = b.x - Math.sin(b.yaw)*8; app.pz = b.z - Math.cos(b.yaw)*8; app.heading = Math.atan2(b.x-app.px, b.z-app.pz);
      app.speed = 60; app.boostTimer = 0.8; })()""")
    for i in range(16):
        pg.screenshot(path=f'/tmp/fin_{i:02d}.png'); pg.wait_for_timeout(250)
        m = pg.evaluate('app.mode')
        if i % 4 == 0: print(i, m)
    for _ in range(40):
        if pg.evaluate('app.mode') == 'stageClear': break
        pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/fin_end.png')
    print('end mode', pg.evaluate('app.mode'))
    b.close()
for l in logs[:12]: print(l[:300])
