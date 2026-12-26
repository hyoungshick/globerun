"""Checks for the fixes from the December 2026 bug sweep.

A sandstorm that is still blowing when the chase ends stops, and its fog goes; an effect's own fog
holds only while driving (the win cut, replay and result use the normal fog). Trophy pop-ups wait
while the ending story or joyride plays and show once it is over.

Usage: python3 tools/qa/sweep_fixes.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
checks, errors = {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 844, 'height': 390}); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)

    st = json.loads(pg.evaluate("""(() => {
        const sc = RenderFX.liveScene(), keepMode = app.mode, keepPhase = app.phase, keepCity = app.activeCity, keepShown = cityWorldGroup.visible;
        cityWorldGroup.visible = true;   // a run is driven, won and shown in the city
        app.activeCity = GLOBE_CITIES.find((c) => c.id === 'cairo-giza');
        app.mode = 'driving'; app.phase = 'chase';
        MonsterKit.stormOn = 0; MonsterKit.stormT = 0; MonsterKit._storm(0.016);
        const during = { on: MonsterKit.stormOn > 0, owned: !!(sc.fog && sc.fog.owned), d: sc.fog && sc.fog.density };
        updateDynamicSunAndSky();
        const heldWhileDriving = sc.fog && sc.fog.owned && sc.fog.density > 0.01;
        // the run ends mid-storm: the sky stops honouring the effect's fog at once
        app.mode = 'stageClear'; updateDynamicSunAndSky();
        const afterWin = { owned: !!(sc.fog && sc.fog.owned), d: sc.fog && sc.fog.density };
        // and the storm itself stops once the chase is over
        app.mode = 'driving'; app.phase = 'result'; MonsterKit._storm(0.016);
        const stopped = { on: MonsterKit.stormOn > 0, owned: !!(sc.fog && sc.fog.owned) };
        app.mode = keepMode; app.phase = keepPhase; app.activeCity = keepCity; cityWorldGroup.visible = keepShown;
        return JSON.stringify({ during, heldWhileDriving, afterWin, stopped });
      })()"""))
    print('storm', st)
    checks['storm_fog_while_driving'] = st['during']['on'] and st['during']['owned'] and st['heldWhileDriving']
    checks['storm_fog_off_after_run'] = st['afterWin']['d'] < 0.002
    checks['storm_stops_after_chase'] = not st['stopped']['on'] and not st['stopped']['owned']

    pg.evaluate("Trophies.load(); delete Trophies.got.first; Trophies._queue = []; Trophies._showing = false; app.mode = 'endingStory'; Trophies.award('first')")
    pg.wait_for_timeout(900)
    held = pg.evaluate("!(document.getElementById('trophyToast') && document.getElementById('trophyToast').classList.contains('on'))")
    pg.evaluate("app.mode = 'endingRecap'"); pg.wait_for_timeout(1500)
    shown = pg.evaluate("!!document.getElementById('trophyToast') && document.getElementById('trophyToast').classList.contains('on')")
    checks['trophy_waits_for_ending'] = held and shown
    pg.evaluate("app.mode = 'globe'")
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
