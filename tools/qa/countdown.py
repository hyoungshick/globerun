"""Checks the low-time countdown HUD: visibility, digit updates and pulse, sampled each 0.5 s."""
import os, sys, json
from playwright.sync_api import sync_playwright
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cd'
os.makedirs(out, exist_ok=True)
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(4000)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipPick = true")
    pg.evaluate("window.__qaSkipFlow = true")
    pg.click('#launchOpenWorldBtn')
    for _ in range(80):
        m = pg.evaluate('app.mode')
        if m in ('bossIntro', 'cruise', 'driving'): break
        pg.wait_for_timeout(400)
    pg.evaluate("typeof StageFlow!=='undefined' && StageFlow.skipToChase ? StageFlow.skipToChase() : (app.mode==='bossIntro' && finishBossIntroAndStartChase())")
    pg.wait_for_timeout(500)
    pg.evaluate('app.timeLeft = 20.6')
    rows = []
    for i in range(40):
        r = pg.evaluate("""({t: +app.timeLeft.toFixed(2), mode: app.mode,
          red: !document.getElementById('topRedUrgentStage').classList.contains('hidden'),
          num: document.getElementById('topGiantRedNum').textContent,
          pill: !document.getElementById('topTimeNormalPill').classList.contains('hidden'),
          hud: !document.getElementById('drivingHud').classList.contains('hidden')})""")
        rows.append(r)
        if i in (6, 14, 24, 34): pg.screenshot(path=f'{out}/cd_{i:02d}.png')
        if i == 14: pg.evaluate('app.timeLeft = Math.min(app.stageMaxSec + 12, app.timeLeft + 7)')
        if i == 26: pg.evaluate('app.timeLeft = 12.3')
        pg.wait_for_timeout(500)
    b.close()
for r in rows: print(r)
print('errors', errs[:5])
