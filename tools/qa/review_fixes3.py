"""Checks for the third review (December 2026), in the browser.

NEW GAME asks on a card (cancel, tap outside, reopening the settings never leave a one-tap reset;
yes erases the tour). The final counts the moment it falls: reload during the takedown and the
ending is offered, not the battle. START twice while a city loads loads it once, and START is
disabled meanwhile. With all 15 cities but no Titan escape, the escape comes before the final.
The save and tour logic across devices is checked in save_and_controls.cjs (node --test).

Usage: python3 tools/qa/review_fixes3.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("if (!localStorage.getItem('globerun_mode_v1')) {"
        "localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:'normal',cleared:{easy:0,normal:0,hard:0}}));}")
checks, errors = {}, []


def wf(pg, expr, ms):
    try:
        pg.wait_for_function(expr, timeout=ms); return True
    except Exception:
        return False


def globe(pg):
    return wf(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); globe(pg); pg.wait_for_timeout(1200)

    # --- NEW GAME confirmation -------------------------------------------------------------
    pg.evaluate("app.clearedRegions['seoul-gwanghwamun'] = true; app.clearedRegions['tokyo-minato'] = true; app.cityStars['seoul-gwanghwamun'] = 3; app.cityStars['tokyo-minato'] = 2; savePbRecords()")
    n = lambda: pg.evaluate("countClearedWorldRegions()")
    card = lambda: pg.evaluate("!!document.getElementById('confirmCard') && !document.getElementById('confirmCard').classList.contains('hidden')")
    pg.evaluate("openOptionsModal()"); pg.click('#optNewGameBtn'); pg.wait_for_timeout(200)
    first = card() and n() == 2
    pg.click('#confirmCard [data-c-no]'); pg.wait_for_timeout(200)
    cancelled = not card() and n() == 2
    pg.evaluate("closeOptionsModal()"); pg.wait_for_timeout(300); pg.evaluate("openOptionsModal()"); pg.wait_for_timeout(200)
    pg.click('#optNewGameBtn'); pg.wait_for_timeout(200)
    reopened_asks = card() and n() == 2
    pg.mouse.click(10, 10); pg.wait_for_timeout(200)
    outside = not card() and n() == 2
    checks['newgame_asks_every_time'] = first and cancelled and reopened_asks and outside
    pg.click('#optNewGameBtn'); pg.wait_for_timeout(200)
    pg.keyboard.press('Escape')
    checks['escape_cancels_only_reset'] = not card() and pg.is_visible('#optionsModal') and n() == 2
    pg.click('#optNewGameBtn')
    pg.click('#confirmCard [data-c-yes]')
    pg.wait_for_timeout(2500); globe(pg); pg.wait_for_timeout(1500)
    checks['newgame_yes_resets'] = n() == 0

    # --- the Titan escape before the final, with all 15 cities ------------------------------
    pg.evaluate("GameMode.state.picked = true; GameMode.save(); GLOBE_CITIES.forEach((c) => { app.clearedRegions[c.id] = true; }); SpecialStages.BONUSES.forEach((x) => { if (x.city !== BONUS_CITY) SpecialStages.state.done[x.city.id] = true; }); SpecialStages.save(); savePbRecords()")
    checks['escape_before_final'] = pg.evaluate("pendingSpecialCity() === BONUS_CITY && nextStopAfterWin() === BONUS_CITY && SpecialStages.pickNext() === BONUS_CITY")

    # --- START twice while the city loads ---------------------------------------------------
    r = json.loads(pg.evaluate("""(() => {
        SpecialStages.state.done[BONUS_CITY.id] = true; SpecialStages.save();
        app.activeCity = GLOBE_CITIES[0]; window.__qaSkipFlow = true;
        const p1 = launchDiveIntoCity(), p2 = launchDiveIntoCity();
        const btn = document.getElementById('launchOpenWorldBtn');
        const city = app.activeCity.id;
        TrainingRun.start();
        focusGlobeOnCity(GLOBE_CITIES[5], false, false);
        return JSON.stringify({ same: p1 === p2, disabled: !!btn.disabled, loading: !!app.cityLoading, keptCity: app.activeCity.id === city });
      })()"""))
    wf(pg, "!app.cityLoading", 240000)
    r['enabledAfter'] = pg.evaluate("!document.getElementById('launchOpenWorldBtn').disabled")
    print('start', r)
    checks['start_loads_once'] = r['same'] and r['disabled'] and r['loading'] and r['keptCity'] and r['enabledAfter']
    pg.evaluate("returnToEarthGlobe()"); globe(pg)

    # --- the final counts at the takedown -----------------------------------------------------
    pg.evaluate("app.activeCity = FINAL_CITY; pickMount('car', false); launchDiveIntoCity();")
    wf(pg, "app.mode==='mountPick' || app.mode==='driving'", 300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    wf(pg, "app.mode==='driving' && FinalDuel.b", 180000)
    pg.evaluate("FinalDuel.breakHit={ux:0,uz:1}; FinalDuel.form=2; FinalDuel.pool=FinalDuel._hp(1); FinalDuel._beginBreak()")
    wf(pg, "FinalDuel.car && !FinalDuel.breaking && app.mode==='driving'", 120000)
    pg.evaluate("(() => { const b = world.boss; let n = 0; while (!FinalDuel.last && n < 3000) { b.hp = b.hp - 1; n++; } })()")
    wf(pg, "app.mode==='driving'", 60000); pg.evaluate("FinalDuel.last.t = 3")
    for k in range(40):
        if pg.evaluate("app.mode !== 'driving'"): break
        pg.evaluate("()=>{ const b=world.boss; const dx=b.x-app.px, dz=b.z-app.pz, d=Math.hypot(dx,dz); app.heading=Math.atan2(dx,dz); if(d>9){app.px=b.x-dx/d*9; app.pz=b.z-dz/d*9;} app.speed=40; PhysicsArena.vx=Math.sin(app.heading)*40; PhysicsArena.vz=Math.cos(app.heading)*40; app.touch.up=true; }")
        pg.wait_for_timeout(150)
    at = json.loads(pg.evaluate("JSON.stringify({ mode: app.mode, saved: JSON.parse(localStorage.getItem(SpecialStages.KEY) || '{}'), last: JSON.parse(localStorage.getItem(GameMode.KEY) || '{}').lastClear })"))
    print('takedown', at['mode'], at['saved'].get('finalBeaten'), at['saved'].get('endingSeen'), at['last'])
    checks['final_saved_at_takedown'] = at['mode'] in ('finalTakedownCam', 'highlightReplay') and at['saved'].get('finalBeaten') is True and at['saved'].get('endingSeen') is False and at['last'] == 'normal'
    pg.reload(); globe(pg); pg.wait_for_timeout(2500)
    checks['reload_offers_ending'] = pg.evaluate("!document.getElementById('endingResume').classList.contains('hidden') && SpecialStages.state.finalBeaten && pendingSpecialCity() === null")
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
if bad or errors:
    raise SystemExit(1)
