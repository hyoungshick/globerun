"""The world freezing over after the opening story (FreezeCine, 05zc_campaign.js).

First START: the opening story, then the freeze on the globe with the lobby hidden and a tap
layer over it, then the first dive. A tap skips to the frozen globe and goes on to the dive.
Played to the end it calls back once, leaves the ice fully on, and turns its shader effects off.
Already frozen (a reload) it does not play.

Usage: python3 tools/qa/freeze_cine.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("if (!localStorage.getItem('globerun_mode_v1')) {"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));}")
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
    pg.goto(URL + '?notitle'); wf(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000); pg.wait_for_timeout(1200)

    # first START: story, then the freeze, then (after a tap) the dive
    pg.evaluate("SpecialStages.mandatory = () => null; TrainingRun.launchFromLobby()")
    checks['story_first'] = wf(pg, "Story.active && Story.scene === 'opening'", 20000)
    pg.evaluate("Story.end()")
    ok = wf(pg, "FreezeCine.active", 10000)
    st = json.loads(pg.evaluate("JSON.stringify({ lobby: document.getElementById('globeLobbyUI').classList.contains('hidden'), skip: !document.getElementById('freezeCineSkip').classList.contains('hidden'), cover0: Chapter.cover })"))
    checks['freeze_after_story'] = ok and st['lobby'] and st['skip']
    pg.wait_for_timeout(1500)
    checks['ice_spreading'] = pg.evaluate("Chapter.shell.visible && Chapter.shell.material.uniforms.uFx.value > 0.9")
    pg.mouse.click(422, 200)
    checks['tap_skips_to_dive'] = wf(pg, "!FreezeCine.active && Chapter.cover === 1 && (app.cityLoading || ['diving','mountPick','bossIntro','driving'].includes(app.mode))", 10000)
    wf(pg, "!app.cityLoading", 240000)
    pg.evaluate("returnToEarthGlobe()"); wf(pg, "app.mode==='globe'", 60000); pg.wait_for_timeout(1000)

    # played to the end: one callback, ice fully on, effects off
    r = json.loads(pg.evaluate("""(async () => {
        Chapter.cover = 0; let calls = 0;
        FreezeCine.play(() => { calls++; });
        const t0 = performance.now();
        while (FreezeCine.active && performance.now() - t0 < 60000) { FreezeCine.t = Math.max(FreezeCine.t, (performance.now() - t0) / 1000 * 3); await new Promise((r) => setTimeout(r, 100)); }
        await new Promise((r) => setTimeout(r, 400));
        const U = Chapter.shell.material.uniforms;
        return JSON.stringify({ calls, cover: Chapter.cover, fx: U.uFx.value, ring: U.uRing.value, sweep: U.uSweep.value, flakes: FreezeCine.flakes ? FreezeCine.flakes.visible : false });
      })()"""))
    print('end', r)
    checks['plays_through_once'] = r['calls'] == 1 and r['cover'] == 1 and r['fx'] == 0 and r['ring'] == -1 and r['sweep'] == -9 and not r['flakes']

    # already frozen: no second cinematic
    r = pg.evaluate("(() => { let calls = 0; FreezeCine.play(() => { calls++; }); return calls === 1 && !FreezeCine.active; })()")
    checks['not_twice'] = r
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
