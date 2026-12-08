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
    pg.keyboard.down('ArrowUp')
    log.append(('steps', pg.evaluate('TrainingRun.STEPS.join(",")')))
    at = lambda name: f"TrainingRun.name() === '{name}'"
    if pg.evaluate(at('gas')):
        ok = wait_for(pg, "TrainingRun.name() !== 'gas'", 40000); log.append(('gas', ok))
    pg.screenshot(path=f'{out}/1_steer.png')
    for k in ['ArrowLeft', 'ArrowRight'] * 5:
        if not pg.evaluate(at('steer')): break
        pg.keyboard.down(k); pg.wait_for_timeout(1800); pg.keyboard.up(k)
    ok = wait_for(pg, at('jump'), 30000); log.append(('steer', ok))
    pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/2_jump.png')
    for _ in range(10):
        if not pg.evaluate(at('jump')): break
        wait_for(pg, 'TrainingRun.okT <= 0', 6000)
        pg.keyboard.press('Space'); pg.wait_for_timeout(1700)
    ok = wait_for(pg, at('dash'), 20000); log.append(('jump', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/3_dash.png')
    for _ in range(40):
        if not pg.evaluate(at('dash')): break
        pg.evaluate("""()=>{ const p=TrainingRun.cratePos; if(!p) return; const d=Math.hypot(p.x-app.px,p.z-app.pz); if(d>40){ app.px=p.x-Math.sin(app.heading)*30; app.pz=p.z-Math.cos(app.heading)*30; } app.heading = Math.atan2(p.x-app.px, p.z-app.pz); app.keys.up=true; }""")
        pg.keyboard.press('Space'); pg.keyboard.down('Space'); pg.wait_for_timeout(600); pg.keyboard.up('Space')
    ok = wait_for(pg, at('skill'), 15000); log.append(('dash crates', ok))
    pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/4_skill.png')
    for _ in range(12):
        if not pg.evaluate(at('skill')): break
        wait_for(pg, 'TrainingRun.okT <= 0 && MountSkills.cdLeft <= 0', 6000)
        pg.keyboard.down('ArrowLeft'); pg.keyboard.down('ArrowRight'); pg.wait_for_timeout(120)
        pg.keyboard.press('Space')
        pg.keyboard.up('ArrowLeft'); pg.keyboard.up('ArrowRight')
        pg.wait_for_timeout(1500)
    ok = wait_for(pg, at('monster'), 15000); log.append(('skill', ok))
    pg.wait_for_timeout(600); pg.screenshot(path=f'{out}/5_monster_call.png')
    log.append(('no warning overlay', pg.evaluate("document.getElementById('warningOverlay').classList.contains('hidden')")))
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
