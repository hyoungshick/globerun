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
    pg.click('#launchOpenWorldBtn')
    ok = wait_for(pg, "TrainingRun.active && app.mode === 'driving'")
    log.append(('training started', ok, pg.evaluate("app.activeCity.id")))
    pg.keyboard.down('ArrowUp'); ok = wait_for(pg, 'TrainingRun.step >= 1', 40000); log.append(('gas', ok))
    pg.screenshot(path=f'{out}/1_steer.png')
    # Each drill runs twice (guided, then on your own), so keep doing it until the step advances.
    for k in ['ArrowLeft', 'ArrowRight'] * 5:
        if pg.evaluate('TrainingRun.step >= 2'): break
        pg.keyboard.down(k); pg.wait_for_timeout(1800); pg.keyboard.up(k)
    ok = wait_for(pg, 'TrainingRun.step >= 2', 30000); log.append(('steer x2', ok))
    pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/2_jump.png')
    for _ in range(10):
        if pg.evaluate('TrainingRun.step >= 3'): break
        wait_for(pg, 'TrainingRun.okT <= 0', 6000)
        pg.keyboard.press('Space'); pg.wait_for_timeout(1700)
    ok = wait_for(pg, 'TrainingRun.step >= 3', 20000); log.append(('jump x2', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/3_skill.png')
    # skill chord: hold <- and -> together, then SPACE
    for _ in range(12):
        if pg.evaluate('TrainingRun.step >= 4'): break
        wait_for(pg, 'TrainingRun.okT <= 0 && MountSkills.cdLeft <= 0', 6000)
        pg.keyboard.down('ArrowLeft'); pg.keyboard.down('ArrowRight'); pg.wait_for_timeout(120)
        pg.keyboard.press('Space')
        pg.keyboard.up('ArrowLeft'); pg.keyboard.up('ArrowRight')
        pg.wait_for_timeout(1500)
    log.append(('chord skill x2', pg.evaluate('TrainingRun.step >= 4'), 'cd', round(pg.evaluate('MountSkills.cdLeft'), 1)))
    pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/4_side.png')
    # Software rendering runs the game slower than wall time: wait out the side-dash cooldown each time.
    for side in ['ArrowLeft', 'ArrowRight'] * 4:
        if pg.evaluate('TrainingRun.step >= 5'): break
        wait_for(pg, 'MountSkills.sideCd <= 0 && TrainingRun.okT <= 0', 8000)
        pg.evaluate("""(k)=>{ const ev=(t)=>window.dispatchEvent(new KeyboardEvent(t,{key:k, code:k})); ev('keydown'); ev('keyup'); ev('keydown'); ev('keyup'); }""", side); pg.wait_for_timeout(1400)
    ok = wait_for(pg, 'TrainingRun.step >= 5', 6000); log.append(('side dash x2', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/5_dash.png')
    for _ in range(40):
        if pg.evaluate('TrainingRun.step >= 6'): break
        pg.evaluate("""()=>{ const b=world.boss; if(!b) return; app.heading = Math.atan2(b.x-app.px, b.z-app.pz); app.keys.up=true; }""")
        pg.keyboard.press('Space'); pg.keyboard.down('Space'); pg.wait_for_timeout(500); pg.keyboard.up('Space')
    log.append(('dash', pg.evaluate('TrainingRun.step >= 6')))
    pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/6_warning.png')
    ok = wait_for(pg, 'TrainingRun.monsterLive', 15000); log.append(('practice monster live', ok, pg.evaluate('app.phase')))
    pg.wait_for_timeout(2500); pg.screenshot(path=f'{out}/7_chase.png')
    log.append(('boss moving', pg.evaluate('world.boss && Math.round(world.boss.speed||0)')))
    for _ in range(90):
        if pg.evaluate("!document.getElementById('trainingDone').classList.contains('hidden')"): break
        pg.evaluate("""()=>{ const b=world.boss; if(!b) return; const d=Math.hypot(b.x-app.px,b.z-app.pz); if(d>30){ app.px=b.x-Math.sin(b.yaw)*14; app.pz=b.z-Math.cos(b.yaw)*14; } app.heading = Math.atan2(b.x-app.px, b.z-app.pz); app.keys.up=true; app.boostGauge=80; }""")
        pg.keyboard.press('Space'); pg.keyboard.down('Space'); pg.wait_for_timeout(450); pg.keyboard.up('Space')
    ok = wait_for(pg, "!document.getElementById('trainingDone').classList.contains('hidden')", 20000); log.append(('monster down/done', ok))
    pg.screenshot(path=f'{out}/8_done.png')
    log.append(('state', pg.evaluate('({step: TrainingRun.step, active: TrainingRun.active, okT: TrainingRun.okT, cd: MountSkills.cdLeft, mode: app.mode, phase: app.phase, hp: world.boss && world.boss.hp})')))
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
