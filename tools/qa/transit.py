from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 960, 'height': 540}); logs=[]
    pg.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
    pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type=='error' and 'TUNNEL' not in m.text else None)
    pg.goto('http://127.0.0.1:8080/index.html?notitle&gfx=low'); pg.wait_for_timeout(3500)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipPick = true")
    pg.mouse.click(5,5); pg.click('#launchOpenWorldBtn')
    for _ in range(80):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(300)
    pg.evaluate('finishBossIntroAndStartChase()'); pg.wait_for_timeout(800)
    pg.evaluate('onBossBustedVictory()')
    modes=[]; shot=0
    for i in range(140):
        m = pg.evaluate('app.mode')
        if not modes or modes[-1] != m: modes.append(m)
        if m == 'flightTransit' and shot < 3 and i % 3 == 0:
            pg.screenshot(path=f'/tmp/tr_{shot}.png'); shot += 1
        if m == 'bossIntro' and len(modes) > 2:
            pg.screenshot(path='/tmp/tr_intro.png'); break
        pg.wait_for_timeout(400)
    print(modes, pg.evaluate('({city: app.activeCity.id, cleared: countClearedWorldRegions(), step: app.currentStageStep, hp: world.boss && world.boss.maxHp})'))
    b.close()
for l in logs[:10]: print(l[:300])
