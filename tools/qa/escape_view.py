"""The Titan escape keeps the Titan on screen: the whole point is watching it gain on you.

Plays the escape on a phone-sized landscape screen with the car (and again with the bike), holding the
throttle and dashing when the dash is ready, and samples twice a second whether the Titan's body is
inside the picture. After the first two seconds (the camera rising), while it chases from behind or
beside, it must be on screen in at least 85 samples of 100 (before the camera followed it back, 59 with the car and 54 with the bike).

Usage: python3 tools/qa/escape_view.py [OUTDIR]   (server on 8080, or GLOBERUN_URL)
"""
import os, sys, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/escape_view'
os.makedirs(OUT, exist_ok=True)
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
# Is the Titan's body (its middle, at a third of its height) inside the picture?
SEEN = """(() => { const b = BonusEscape.b; if (!b || !b.mesh) return null;
  const box = new THREE.Box3(); b.mesh.traverse(o => { if (o.isMesh && o.visible && !o.userData.isBossMarker) box.expandByObject(o); });
  const c = new THREE.Vector3(b.x, b.mesh.position.y + 2, b.z).project(camera);
  const d = Math.hypot(app.px - b.x, app.pz - b.z);
  return { on: c.z < 1 && Math.abs(c.x) < 0.98 && c.y > -0.98 && c.y < 0.98, x: +c.x.toFixed(2), y: +c.y.toFixed(2), d: +d.toFixed(1), t: +(app.stageMaxSec - app.timeLeft).toFixed(1), ex: +(app._escExtra||0).toFixed(1), bh: +BonusEscape.camBehind().toFixed(1), cv: +(app._escView||0).toFixed(2), st: +BonusEscape.stun.toFixed(1), ch: !!BonusEscape.charge, lp: !!BonusEscape.leap, sp: +BonusEscape.spd.toFixed(0), my: +app.speed.toFixed(0) }; })()"""
checks, errors, rows = {}, [], {}

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for mount in (os.environ.get('MOUNTS') or 'car,bike').split(','):
        ctx = br.new_context(viewport={'width': 800, 'height': 360}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
        pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app !== 'undefined' && app.mode === 'globe'", timeout=180000)
        pg.evaluate(f"pickMount('{mount}', false)")
        pg.evaluate("app.activeCity = BONUS_CITY; launchDiveIntoCity()")
        # Through the ride pick, as a player goes in: skipping it hid a stage that ran with no Titan.
        pg.wait_for_function("MountPick.active", timeout=300000); pg.wait_for_timeout(500)
        pg.evaluate(f"MountPick.idx = MountPick.ids.indexOf('{mount}'); MountPick._sync(true); MountPick.confirm()")
        pg.wait_for_function("BonusRunner.active && app.phase === 'bonus'", timeout=300000)
        samples = []
        for i in range(44):
            pg.evaluate("app.keys.up = true; app.invulnTimer = 9; if (app.mode === 'driving' && (app.boostGauge || 0) >= 100 && typeof DrivingInput !== 'undefined' && DrivingInput.dashDown) { DrivingInput.dashDown(); DrivingInput.dashUp && DrivingInput.dashUp(); }")
            s = pg.evaluate(SEEN)
            if s and pg.evaluate("app.mode === 'driving' && BonusRunner.active === BonusEscape"): samples.append(s)
            if i in (6, 20, 34): pg.screenshot(path=f'{OUT}/{mount}_{i}.png')
            pg.wait_for_timeout(500)
        # Counted: while it chases from behind or beside you. Not counted: when a charge has carried it
        # far up the road ahead of you (it waits there for you to come by; the view looks behind).
        late = [s for s in samples if s['t'] >= 2 and not (s['bh'] == 0 and s['d'] > 35)]
        share = sum(1 for s in late if s['on']) / max(1, len(late))
        rows[mount] = {'share': round(share, 2), 'n': len(late), 'far': max([s['d'] for s in late] or [0]), 'off': [s for s in late if not s['on']][:6]}
        print(mount, json.dumps(rows[mount]), flush=True)
        checks[f'titan_on_screen_{mount}'] = len(late) >= 10 and share >= 0.85
        ctx.close()
    br.close()

checks['no_page_errors'] = not errors
json.dump({'rows': rows, 'errors': errors}, open(f'{OUT}/escape_view.json', 'w'), indent=1)
print(json.dumps({'checks': checks, 'errors': errors[:3]}))
fails = [k for k, v in checks.items() if not v]
print('FAIL:', fails, 'PASS', len(checks) - len(fails), '/', len(checks))
sys.exit(1 if fails else 0)
