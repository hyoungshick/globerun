"""Training run QA: first START routes to Tongyeong training, each drill completes by input."""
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
    pg.click('#launchOpenWorldBtn')
    ok = wait_for(pg, "TrainingRun.active && app.mode === 'driving'")
    log.append(('training started', ok, pg.evaluate("app.activeCity.id")))
    pg.keyboard.down('ArrowUp'); ok = wait_for(pg, 'TrainingRun.step >= 1', 40000); log.append(('gas', ok))
    pg.screenshot(path=f'{out}/1_steer.png')
    for k in ['ArrowLeft', 'ArrowRight']:
        pg.keyboard.down(k); pg.wait_for_timeout(3500); pg.keyboard.up(k)
    ok = wait_for(pg, 'TrainingRun.step >= 2', 30000); log.append(('steer', ok))
    pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/2_jump.png')
    pg.keyboard.press('Space'); ok = wait_for(pg, 'TrainingRun.step >= 3', 20000); log.append(('jump', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/3_dash.png')
    # aim at the dummy and dash into it
    for _ in range(40):
        if pg.evaluate('TrainingRun.step >= 4'): break
        pg.evaluate("""()=>{ const b=world.boss; if(!b) return; app.heading = Math.atan2(b.x-app.px, b.z-app.pz); app.keys.up=true; }""")
        pg.keyboard.press('Space'); pg.keyboard.down('Space'); pg.wait_for_timeout(500); pg.keyboard.up('Space')
    log.append(('dash', pg.evaluate('TrainingRun.step >= 4')))
    pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/4_skill.png')
    pg.evaluate("""()=>{ const kd=(k)=>window.dispatchEvent(new KeyboardEvent('keydown',{key:k, code:k})); kd('ArrowLeft'); kd('ArrowRight'); }""")
    pg.wait_for_timeout(600)
    pg.evaluate("""()=>{ const ku=(k)=>window.dispatchEvent(new KeyboardEvent('keyup',{key:k, code:k})); ku('ArrowLeft'); ku('ArrowRight'); }""")
    ok = wait_for(pg, "!document.getElementById('trainingDone').classList.contains('hidden')", 20000); log.append(('skill/done', ok))
    pg.screenshot(path=f'{out}/5_done.png')
    log.append(('state', pg.evaluate('({step: TrainingRun.step, active: TrainingRun.active, okT: TrainingRun.okT, cd: MountSkills.cdLeft, mode: app.mode, phase: app.phase})')))
    if not ok:
        b.close()
        for l in log: print(l)
        print('errors', errs[:6]); sys.exit(1)
    pg.click('#trainingGoBtn')
    ok = wait_for(pg, "app.phase === 'cruise'", 60000)
    log.append(('first mission cruise', ok, pg.evaluate("app.activeCity.id"), pg.evaluate("localStorage.getItem('globerun_training_v1')")))
    b.close()
for l in log: print(l)
print('errors', errs[:6])
