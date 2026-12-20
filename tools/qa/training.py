"""Training run QA: first START routes to the training ground, each drill completes by input."""
import os, sys
from playwright.sync_api import sync_playwright
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/train'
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
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(4000)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1')")
    pg.evaluate("localStorage.removeItem('globerun_training_v1')")
    pg.click('#lobbyTrainingBtn')
    ok = wait_for(pg, "TrainingRun.active && app.mode === 'driving'")
    log.append(('training started', ok, pg.evaluate("app.activeCity.id")))
    pg.keyboard.down('ArrowUp')
    log.append(('steps', pg.evaluate('TrainingRun.STEPS.join(",")')))
    at = lambda name: f"TrainingRun.name() === '{name}'"
    if pg.evaluate(at('gas')):
        ok = wait_for(pg, "TrainingRun.name() !== 'gas'", 40000); log.append(('gas', ok))
    pg.wait_for_timeout(600); pg.screenshot(path=f'{out}/1_left.png')
    log.append(('arrow shown', pg.evaluate("document.getElementById('tpSideArrow').className")))
    pg.keyboard.down('ArrowLeft'); ok = wait_for(pg, at('right'), 8000); pg.keyboard.up('ArrowLeft'); log.append(('left', ok))
    pg.wait_for_timeout(1800); pg.screenshot(path=f'{out}/1_right.png')
    pg.keyboard.down('ArrowRight'); wait_for(pg, at('jump'), 8000); pg.keyboard.up('ArrowRight')
    ok = wait_for(pg, at('jump'), 30000); log.append(('right', ok))
    pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/2_jump.png')
    for _ in range(10):
        if not pg.evaluate(at('jump')): break
        wait_for(pg, 'TrainingRun.okT <= 0', 6000)
        pg.keyboard.press('Space'); pg.wait_for_timeout(1700)
    ok = wait_for(pg, at('dash'), 20000); log.append(('jump', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/3_dash.png')
    for _ in range(40):
        if not pg.evaluate(at('dash')): break
        pg.evaluate("""()=>{ const p=TrainingRun.cratePos; if(!p) return; app.heading = Math.atan2(p.x-app.px, p.z-app.pz); app.keys.up=true; }""")
        d = pg.evaluate("TrainingRun.cratePos ? Math.hypot(TrainingRun.cratePos.x-app.px, TrainingRun.cratePos.z-app.pz) : 99")
        if d < 30:
            pg.keyboard.press('Space'); pg.wait_for_timeout(120); pg.keyboard.press('Space'); pg.wait_for_timeout(1200)
        else:
            pg.wait_for_timeout(300)
    ok = wait_for(pg, at('dodgeL'), 15000); log.append(('dash crates', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/4_dodge.png')
    # Rolls are taught one side at a time; the wrong side does not count.
    for drill, key, other in (('dodgeL', 'ArrowLeft', 'ArrowRight'), ('dodgeR', 'ArrowRight', 'ArrowLeft')):
        wait_for(pg, 'TrainingRun.okT <= 0', 6000)
        pg.keyboard.press(other); pg.wait_for_timeout(90); pg.keyboard.press(other); pg.wait_for_timeout(1300)
        log.append((drill + ' ignores the other side', pg.evaluate(at(drill))))
        for _ in range(20):
            if not pg.evaluate(at(drill)): break
            wait_for(pg, 'TrainingRun.okT <= 0', 6000)
            pg.keyboard.press(key); pg.wait_for_timeout(90); pg.keyboard.press(key)
            pg.wait_for_timeout(1330)
        log.append((drill, pg.evaluate(f"!({at(drill)}) || !TrainingRun.active")))
    ok = wait_for(pg, "!document.getElementById('trainingDone').classList.contains('hidden')", 20000); log.append(('dodge/done', ok))
    pg.screenshot(path=f'{out}/8_done.png')
    log.append(('state', pg.evaluate('({step: TrainingRun.step, active: TrainingRun.active, okT: TrainingRun.okT, g: app.boostGauge, mode: app.mode, phase: app.phase})')))
    if not ok:
        b.close()
        for l in log: print(l)
        print('errors', errs[:6]); sys.exit(1)
    pg.click('#trainingGoBtn')
    ok = wait_for(pg, "app.mode === 'globe' && !document.getElementById('globeLobbyUI').classList.contains('hidden')", 20000)
    pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/9_globe.png')
    log.append(('globe pick', ok, pg.evaluate("app.activeCity.id"), pg.evaluate("localStorage.getItem('globerun_training_v1')"), pg.evaluate("document.getElementById('randomTourLockedBanner') && document.getElementById('randomTourLockedBanner').classList.contains('hidden')")))
    b.close()
for l in log: print(l)
print('errors', errs[:6])
