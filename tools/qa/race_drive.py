"""Grand prix standings and the city drive.

Intro: the grand prix opens on the real racers on the grid (no picture story), with the story
lines as captions the first time, and runs into the countdown.
Standings: the big place number and the column of racer portraits show from the grid, follow
the race order, pop on a change of place, and go away at the podium.
City drive: DRIVE shows in the lobby only for a freed city; it drives the city with no monster
and no clock, past the free-ride time; a landmark is named when the car comes near; RESTART is
not offered; EXIT goes back to the globe; START on the same city still runs the normal stage.

Usage: python3 tools/qa/race_drive.py [OUTDIR]   (server on 8080, or GLOBERUN_URL)
"""
import os, sys, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/race_drive'
os.makedirs(OUT, exist_ok=True)
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}})); window.__qaSkipPick = true;")
checks, errors = {}, []


def wf(pg, expr, ms):
    try:
        pg.wait_for_function(expr, timeout=ms); return True
    except Exception:
        return False


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); wf(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000); pg.wait_for_timeout(1500)

    # --- city drive --------------------------------------------------------------------------
    vis = "(() => { const b = document.getElementById('lobbyDriveBtn'); return !!b && !b.classList.contains('hidden') && b.offsetWidth > 0; })()"
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES[1], false, false)")
    checks['no_drive_for_held_city'] = not pg.evaluate(vis)
    pg.evaluate("app.clearedRegions[GLOBE_CITIES[1].id] = true; focusGlobeOnCity(GLOBE_CITIES[1], false, false)")
    pg.wait_for_timeout(400)
    checks['drive_for_freed_city'] = pg.evaluate(vis)
    pg.screenshot(path=f'{OUT}/lobby.jpg', quality=85)
    pg.click('#lobbyDriveBtn')
    ok = wf(pg, "app.cityDrive && app.phase === 'cruise' && app.mode === 'driving'", 240000)
    pg.evaluate("app.touch.up = true")
    pg.wait_for_timeout(13000)   # longer than the stage's free ride
    st = json.loads(pg.evaluate("JSON.stringify({ phase: app.phase, boss: !!world.boss, cls: document.body.classList.contains('city-drive'), clock: getComputedStyle(document.getElementById('topCountdownWrap')).visibility })"))
    print('drive', ok, st)
    checks['drive_starts'] = ok
    checks['drive_has_no_monster'] = st['phase'] == 'cruise' and not st['boss'] and st['cls'] and st['clock'] == 'hidden'
    # StageFlow counts capped frame time. On software GL the initial 13 wall
    # seconds need not yet include the 2.5 seconds before landmarks unlock.
    pg.wait_for_function("StageFlow.t > 2.5 && world.landmarkSpots.length > 0", timeout=120000)
    pg.evaluate("""() => {
        app.touch.up = false;
        const i = world.landmarkSpots.findIndex((_, i) => !StageFlow.seenSpots[i]);
        if (i < 0) return;
        const s = world.landmarkSpots[i];
        app.px = s.x + 30; app.pz = s.z + 30;
    }""")
    named = wf(pg, "(() => { const e = document.getElementById('driveSpot'); return !!e && e.classList.contains('on') && e.textContent.length > 3; })()", 8000)
    print('spot', pg.evaluate("(document.getElementById('driveSpot') || {}).textContent"))
    pg.screenshot(path=f'{OUT}/drive.jpg', quality=85)
    checks['landmark_named'] = named
    pg.evaluate("openOptionsModal()"); pg.wait_for_timeout(400)
    checks['no_restart_in_drive'] = pg.evaluate("document.getElementById('optRestartBtn').classList.contains('hidden') && !document.getElementById('optExitBtn').classList.contains('hidden')")
    pg.click('#optExitBtn')
    back = wf(pg, "app.mode === 'globe' && !app.cityDrive && !document.body.classList.contains('city-drive')", 60000)
    checks['exit_to_globe'] = back
    pg.wait_for_timeout(800)
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES[1], false, false)")
    pg.click('#launchOpenWorldBtn')
    staged = wf(pg, "app.mode === 'driving' && (app.phase === 'warning' || app.phase === 'chase' || app.phase === 'countdown')", 240000)
    checks['start_still_runs_stage'] = staged and not pg.evaluate("!!app.cityDrive")
    pg.evaluate("returnToEarthGlobe()"); wf(pg, "app.mode === 'globe'", 60000); pg.wait_for_timeout(800)

    # --- grand prix standings ----------------------------------------------------------------
    pg.evaluate("Story.seenMap = Object.assign({}, Story.seenMap, { grandprix: 0 }); pickMount('car', false); app.activeCity = SpecialStages.BONUSES[1].city; launchDiveIntoCity()")
    intro = wf(pg, "app.mode === 'gpIntro'", 300000)
    pg.wait_for_timeout(1800)
    fly = json.loads(pg.evaluate("JSON.stringify({ name: document.querySelector('#gpFly .gpf-name').textContent, line: document.querySelector('#gpFly .gpf-line').textContent, story: !!Story.active, near: (() => { const r = GrandPrix.racers.find((x) => Math.hypot(camera.position.x - x.x, camera.position.z - x.z) < 14); return !!r; })() })"))
    pg.screenshot(path=f'{OUT}/flyby.jpg', quality=85)
    print('flyby', intro, fly)
    checks['intro_shows_real_racers'] = intro and fly['near'] and len(fly['name']) > 2 and len(fly['line']) > 5 and not fly['story']
    ended = wf(pg, "app.mode === 'driving' && BonusRunner.phase !== 'intro' || BonusRunner.phase === 'count'", 120000)
    checks['intro_ends_into_countdown'] = ended and pg.evaluate("Story.seen('grandprix') && !document.body.classList.contains('gp-flyby')")
    wf(pg, "BonusRunner.active && app.phase === 'bonusintro'", 300000)
    grid = json.loads(pg.evaluate("JSON.stringify({ on: !document.getElementById('gpStand').classList.contains('hidden'), rows: document.querySelectorAll('#gpStand .gps-row').length, faces: document.querySelectorAll('#gpStand img').length, num: document.querySelector('#gpStand .gps-num').textContent })"))
    print('grid', grid)
    checks['standings_on_grid'] = grid['on'] and grid['rows'] == 6 and grid['faces'] >= 5 and grid['num'] == '3'
    wf(pg, "app.phase === 'bonus'", 60000)
    pg.evaluate("app.touch.up = true"); pg.wait_for_timeout(3000)
    # move the player just past the car in front
    moved = json.loads(pg.evaluate("""(() => { const g = GrandPrix, before = g.pos;
        const ahead = g.racers.map((r) => r.s).filter((s) => s > g.pProg).sort((a, b) => a - b)[0];
        if (ahead == null) return JSON.stringify({ before, skip: true });
        const p = g._at(ahead + 6 - g.pLap * g.L, g.pLat || 0); app.px = p.x; app.pz = p.z;
        return JSON.stringify({ before }); })()"""))
    pg.wait_for_timeout(150)
    after = json.loads(pg.evaluate("""JSON.stringify({ pos: GrandPrix.pos, num: document.querySelector('#gpStand .gps-num').textContent,
        meRow: +getComputedStyle(document.querySelector('#gpStand .gps-row.me')).getPropertyValue('--i'),
        up: document.querySelector('#gpStand .gps-move').classList.contains('up') })"""))
    print('pass', moved, after)
    checks['overtake_shown'] = moved.get('skip') or (after['pos'] < moved['before'] and after['num'] == str(after['pos']) and after['meRow'] == after['pos'] - 1 and after['up'])
    pg.screenshot(path=f'{OUT}/race.jpg', quality=85)
    pg.evaluate("BonusRunner.finish(true)")
    pod = wf(pg, "!!GrandPrix._pod", 30000)
    checks['standings_gone_at_podium'] = pod and pg.evaluate("document.getElementById('gpStand').classList.contains('hidden')")
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
