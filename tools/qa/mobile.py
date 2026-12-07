from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True,
        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    pg = ctx.new_page(); logs=[]
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.goto('http://127.0.0.1:8080/index.html?notitle&coach=1'); pg.wait_for_timeout(4500)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipPick = true")
    pg.screenshot(path='/tmp/mob_lobby.png')
    pg.tap('#launchOpenWorldBtn')
    for _ in range(80):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(300)
    pg.evaluate('finishBossIntroAndStartChase()'); pg.wait_for_timeout(1500)
    pg.screenshot(path='/tmp/mob_drive.png')
    print(pg.evaluate('({autoGas: app.autoGas, coach: CoachTutorial.step, tier: RenderFX.tier, spd: Math.round(app.speed*2.65)})'), logs[:3])
    b.close()
