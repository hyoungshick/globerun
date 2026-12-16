"""The ice round a freed city shatters on the flight that leaves it, and a ring counts as the car
goes through it (not as it comes near).

Thaw: the frost is drawn during the flight; a little after take-off the city just won shatters
its ice (burst running, shards thrown, melt growing to the full radius), and other freed cities
do not burst on that flight. Rings: a car parked 3 m in front of a ring does not take it; driving
on through it does, with the counter jump and the white pop shrinking into the car.

Usage: python3 tools/qa/thaw_ring.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
checks, errors = {}, []


def wf(pg, expr, ms):
    try:
        pg.wait_for_function(expr, timeout=ms); return True
    except Exception:
        return False


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); wf(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000); pg.wait_for_timeout(2000)

    # --- thaw on the flight -----------------------------------------------------------------
    pg.evaluate("""(() => {
        const a = GLOBE_CITIES[0], c = GLOBE_CITIES[1], other = GLOBE_CITIES[5];
        window.__ia = Chapter._cities().indexOf(a); window.__io = Chapter._cities().indexOf(other);
        app.clearedRegions[a.id] = true; app.clearedRegions[other.id] = true;   // both freed while away
        app.activeCity = a; window.__qaSkipFlow = true;
        StageTransit.begin(a, c);
      })()""")
    ok = wf(pg, "app.mode==='flightTransit' && Chapter.burst[__ia] >= 0", 20000)
    st = json.loads(pg.evaluate("JSON.stringify({ t: StageTransit.t, other: Chapter.burst[__io], shards: !!(Chapter.shards && Chapter.shards.visible) })"))
    wf(pg, "Chapter.burst[__ia] < 0", 20000)
    melt = pg.evaluate("Chapter.melt[__ia]")
    print('thaw', ok, st, melt)
    checks['thaw_bursts_on_flight'] = ok and st['t'] >= 0.3 and st['shards']
    checks['only_the_city_left'] = st['other'] < 0
    checks['thaw_reaches_full_melt'] = abs(melt - pg.evaluate("Chapter.MELT")) < 1e-6
    wf(pg, "app.mode!=='flightTransit'", 120000)
    pg.evaluate("returnToEarthGlobe()"); wf(pg, "app.mode==='globe'", 60000)

    # --- rings count on the pass ------------------------------------------------------------
    pg.evaluate("window.__qaSkipPick = true; pickMount('car', false); app.activeCity = RING_CITY; launchDiveIntoCity()")
    wf(pg, "BonusRunner.active && app.phase==='bonus'", 300000); pg.wait_for_timeout(1200)
    r = json.loads(pg.evaluate("""(() => {
        const r = RingRush.rings.find((x) => !x.got && x.y < 4); window.__r = r;
        app.timeLeft = 99; app.heading = Math.atan2(r.nx, r.nz);
        app.px = r.x - r.nx * 3; app.pz = r.z - r.nz * 3; app.speed = 0; PhysicsArena.vx = PhysicsArena.vz = 0;
        app.touch.up = false; app.paused = false;
        return JSON.stringify({ got0: RingRush.got });
      })()"""))
    pg.evaluate("RingRush.update(0.016, true); RingRush.update(0.016, true)")
    parked = pg.evaluate("JSON.stringify({ got: RingRush.got, taken: __r.got })")
    pg.evaluate("app.px = __r.x + __r.nx * 0.4; app.pz = __r.z + __r.nz * 0.4; RingRush.update(0.016, true)")
    through = json.loads(pg.evaluate("JSON.stringify({ got: RingRush.got, taken: __r.got, pop: !!document.querySelector('#bonusHud .bh-big') })"))
    pg.wait_for_timeout(200)
    pop = pg.evaluate("!!document.querySelector('#bonusHud .bh-big.pop')")
    print('rings', r, parked, through, pop)
    pj = json.loads(parked)
    checks['ring_not_taken_on_approach'] = not pj['taken'] and pj['got'] == r['got0']
    checks['ring_taken_on_pass'] = through['taken'] and through['got'] == r['got0'] + 1 and pop
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
