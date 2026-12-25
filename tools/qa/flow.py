"""Stage flow QA: free ride -> WARNING -> rampage -> 3-2-1 -> chase -> tension -> result debrief.
Usage: python3 flow.py OUTDIR [city_id] [win|time|wreck]"""
import os, sys, json
from playwright.sync_api import sync_playwright
from reach_monster import reach
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/flow'
city = sys.argv[2] if len(sys.argv) > 2 else ''
ending = sys.argv[3] if len(sys.argv) > 3 else 'time'
os.makedirs(out, exist_ok=True)
errs, log = [], []
def wait_for(pg, cond, ms=60000):
    t = 0
    while t < ms:
        if pg.evaluate(cond): return True
        pg.wait_for_timeout(250); t += 250
    return False
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('[console] ' + m.text) if m.type == 'error' else None)
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(4000)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1')")
    if city: pg.evaluate(f"focusGlobeOnCity(GLOBE_CITIES.find(c => c.id === '{city}'), false, true)")
    pg.click('#launchOpenWorldBtn')
    # a new tour first asks for the difficulty
    pg.wait_for_timeout(800)
    if pg.evaluate("!document.getElementById('modeModal').classList.contains('hidden')"): pg.click('#modeModal [data-gm-go]')
    ok = wait_for(pg, "app.mode === 'mountPick'")
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/00_pick.png')
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(600); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(600)
    log.append(('mount pick', ok, pg.evaluate("app.mountId"), pg.evaluate("document.querySelector('#mountPick [data-mp-aff]').textContent")))
    pg.keyboard.press('Enter')
    ok = wait_for(pg, "app.phase === 'cruise'", 30000)
    log.append(('cruise 10s', ok, pg.evaluate("StageFlow.cruiseDur")))
    pg.keyboard.down('ArrowUp'); pg.wait_for_timeout(2500); pg.screenshot(path=f'{out}/01_cruise.png')
    pg.click('#cruiseSkipBtn')
    ok = wait_for(pg, "app.phase === 'warning'", 30000)
    pg.wait_for_timeout(600); pg.screenshot(path=f'{out}/02_warning.png')
    log.append(('warning', ok))
    ok = wait_for(pg, "app.mode === 'bossIntro'", 20000)
    pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/03_rampage.png')
    log.append(('intro', ok, pg.evaluate("world.boss ? Math.round(Math.hypot(world.boss.x-app.px, world.boss.z-app.pz)) : -1")))
    ok = wait_for(pg, "app.phase === 'countdown'", 30000)
    pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/04_count.png')
    log.append(('countdown', ok, pg.evaluate("app.timeLeft")))
    pg.keyboard.down('ArrowUp')
    ok = reach(pg)   # after GO the ride drives up to the monster; the chase starts there
    log.append(('chase', ok, pg.evaluate("({t: app.timeLeft, max: app.stageMaxSec})")))
    pg.wait_for_timeout(2500)
    pg.screenshot(path=f'{out}/05_chase.png')
    t0 = pg.evaluate('app.timeLeft'); pg.wait_for_timeout(2000); t1 = pg.evaluate('app.timeLeft')
    log.append(('clock runs', round(t0 - t1, 2)))
    pg.evaluate('app.timeLeft = 9.5')
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/06_tension10.png')
    log.append(('tension', pg.evaluate("({lv: +TensionFX.level.toFixed(2), bpm: Math.round(TensionFX.bpm)})")))
    pg.evaluate('app.timeLeft = 4.2'); pg.wait_for_timeout(900); pg.screenshot(path=f'{out}/07_tension5.png')
    pg.keyboard.up('ArrowUp')
    if ending == 'win':
        pg.evaluate("app.timeLeft = 3.1; app.hearts = 1; world.boss.hp = 0; onBossBustedVictory()")
        ok = wait_for(pg, "app.mode === 'stageClear'", 60000)
    elif ending == 'wreck':
        pg.evaluate("world.boss.hp = world.boss.maxHp * 0.42; app.hearts = 0; onHeartsZeroFinishRun()")
        ok = True
    else:
        pg.evaluate("world.boss.hp = world.boss.maxHp * 0.12; app.timeLeft = 0.05")
        ok = wait_for(pg, "app.mode === 'stageClear'", 20000)
    pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/08_result.png')
    log.append(('result', ok, pg.evaluate("({v: document.querySelector('[data-db-verdict]').textContent, auto: !document.getElementById('resAutoNext').classList.contains('hidden')})")))
    if ending == 'win':
        ok = wait_for(pg, "app.mode === 'flightTransit'", 20000)
        log.append(('auto transit', ok))
    b.close()
for l in log: print(l)
print('errors', errs[:8])
