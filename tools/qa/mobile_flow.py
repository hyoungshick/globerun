"""Phone landscape QA (844x390, touch): title, lobby, training panel, free ride, countdown, result debrief."""
import os
from playwright.sync_api import sync_playwright
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = '/tmp/mob'; os.makedirs(out, exist_ok=True)
def wait_for(pg, cond, ms=60000):
    t = 0
    while t < ms:
        if pg.evaluate(cond): return True
        pg.wait_for_timeout(250); t += 250
    return False
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True,
        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    pg = ctx.new_page(); logs = []
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(5000)
    pg.screenshot(path=f'{out}/0_gate.png')
    pg.tap('#titleIntro'); pg.wait_for_timeout(1200)
    pg.screenshot(path=f'{out}/0b_ident.png')
    pg.wait_for_timeout(2400)
    pg.screenshot(path=f'{out}/1_title.png')
    pg.tap('#titleIntro'); pg.wait_for_timeout(2500)
    pg.screenshot(path=f'{out}/2_lobby.png')
    # training is optional practice from the lobby (the first START goes to the difficulty card,
    # the opening story, then the city)
    pg.tap('#lobbyTrainingBtn')
    wait_for(pg, "TrainingRun.active && app.mode==='driving'"); pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{out}/3_training.png')
    pg.tap('#trainingSkipBtn')
    wait_for(pg, "app.mode==='globe'", 20000); pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{out}/3b_globe.png')
    pg.evaluate("Story._load(); Story.seenMap.opening = 1")
    pg.tap('#launchOpenWorldBtn')
    pg.wait_for_timeout(800)
    if pg.evaluate("!document.getElementById('modeModal').classList.contains('hidden')"): pg.tap('#modeModal [data-gm-go]')
    wait_for(pg, "app.mode==='mountPick'"); pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{out}/3c_pick.png')
    pg.tap('#mpNext'); pg.wait_for_timeout(500); pg.tap('#mpGo')
    wait_for(pg, "app.phase==='cruise'", 30000); pg.wait_for_timeout(1200)
    pg.screenshot(path=f'{out}/4_cruise.png')
    pg.tap('#cruiseSkipBtn'); wait_for(pg, "app.phase==='warning'", 30000); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/5_warning.png')
    wait_for(pg, "app.mode==='bossIntro'"); pg.evaluate('finishBossIntroAndStartChase()')
    wait_for(pg, "app.phase==='countdown'", 10000); pg.wait_for_timeout(400)
    pg.screenshot(path=f'{out}/6_count.png')
    wait_for(pg, "app.phase==='chase'", 30000)
    pg.evaluate('app.timeLeft = 4.5'); pg.wait_for_timeout(1200)
    pg.screenshot(path=f'{out}/7_tension.png')
    pg.evaluate("world.boss.hp = world.boss.maxHp*0.08; app.timeLeft = 0.05"); wait_for(pg, "app.mode==='stageClear'", 20000); pg.wait_for_timeout(1200)
    pg.screenshot(path=f'{out}/8_result.png')
    box = pg.evaluate("(()=>{const r=document.getElementById('resultPosterBox').getBoundingClientRect(); return {top:r.top, bottom:r.bottom, h: innerHeight}})()")
    print('poster', box, 'errors', logs[:4])
    b.close()
