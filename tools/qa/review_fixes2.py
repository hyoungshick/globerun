"""Checks for the second review of December 2026.

Final duel with the post-processing composer turned off (direct rendering): the duel, its fog and a
city fog event run without errors; the last blow starts at the same share of the real health on
easy with the losing-streak ease; a hippo landing cannot end it while it gathers, only a ram; the
duel's fog thinning survives the sky update; a city event's fog survives it too. Also: the cleared
difficulty is kept after a reload, a 0-star bonus card shows no star, and a bonus result names the
same stop the NEXT button goes to.

Usage: python3 tools/qa/review_fixes2.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
BASE = ("if (!localStorage.getItem('globerun_mode_v1')) {" "localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'easy',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));" "}")
checks, errors = {}, []

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}); ctx.add_init_script(BASE)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)

    # difficulty of the last clear survives a reload
    pg.evaluate("GameMode.state.id='hard'; GameMode.state.tourMin='hard'; GameMode.onTourCleared()")
    pg.reload(); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    checks['clear_mode_kept'] = pg.evaluate("GameMode.lastClear === 'hard' && GameMode.endingLine().length > 0")
    pg.evaluate("GameMode.state.id='easy'; GameMode.save()")

    # a 0-star bonus result: the card shows no star, and the result names the stop NEXT goes to
    bn = json.loads(pg.evaluate("""(() => {
        app.autoFly = false; app.clearedRegions = {}; GLOBE_CITIES.slice(0, 7).forEach((c) => { app.clearedRegions[c.id] = true; });
        SpecialStages.state.done = {}; app.activeCity = SpecialStages.BONUSES[0].city;
        BonusRunner.active = { result: () => ({ stars: 0, stamp: '', value: 29, note: '', rules: ['a', 'b', 'c'] }), cleanup() {} };
        BonusRunner.finish(true);
        const nx = nextStopAfterWin();
        StageTransit.to = nx; StageTransit._card(true); const card = document.querySelector('#transitCard [data-tc-stars]').textContent; StageTransit._card(false);
        const out = { stars: app.pendingWinPoster.stars, card, text: app.pendingWinPoster.nextRandText, next: getCityDisplayName(nx) };
        document.getElementById('stageFinishModal').classList.add('hidden'); app.mode = 'globe';
        return JSON.stringify(out); })()"""))
    print('bonus', bn)
    checks['zero_star_card'] = bn['stars'] == 0 and bn['card'] == '☆☆☆'
    checks['bonus_next_matches'] = bn['next'] in (bn['text'] or '')

    # final duel with no composer
    pg.evaluate("Story._load(); Story.seenMap={opening:1,final:1}; GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true); window.__qaSkipFlow=true;"
                "RenderFX.dispose ? RenderFX.dispose() : (RenderFX.composer = null); RenderFX.composer = null;"
                "localStorage.setItem('globerun_retry_cushion', ''); app.activeCity=FINAL_CITY; pickMount('hippo',false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick'||app.mode==='driving'", timeout=300000)
    pg.evaluate("if(MountPick.active)MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' && FinalDuel.b", timeout=180000)
    checks['final_runs_without_composer'] = pg.evaluate("RenderFX.composer === null && !!RenderFX.liveScene().fog")
    pg.evaluate("FinalDuel.breakHit={ux:0,uz:1}; FinalDuel.form=2; world.boss.maxHp=FinalDuel.pool=FinalDuel._hp(1); FinalDuel._beginBreak()")
    pg.wait_for_function("FinalDuel.car && !FinalDuel.breaking", timeout=90000)
    pg.wait_for_timeout(600)
    # the last blow starts at the same share of the real health, here on easy with the ease on
    r = json.loads(pg.evaluate("""(() => { const b = world.boss, full = b.maxHp; let n = 0;
        while (!FinalDuel.last && n < 2000) { b.hp = b.hp - 1; n++; }
        return JSON.stringify({ full, left: FinalDuel.pool, at: FinalDuel.last ? (FinalDuel.pool / full) : null }); })()"""))
    checks['last_blow_share'] = r['at'] is not None and 0.10 <= r['at'] <= 0.125
    # a hippo landing while it gathers does nothing (the rage cut, crossed on the way down, ends first)
    pg.wait_for_function("app.mode === 'driving'", timeout=60000); pg.evaluate("FinalDuel.last.t = 0; FinalDuel.last.armed = false")
    r2 = json.loads(pg.evaluate("""(() => { const b = world.boss, h0 = b.hp; b.hp = Math.max(0, b.hp - 30);
        return JSON.stringify({ h0, h1: b.hp, mode: app.mode, armed: FinalDuel.last.armed }); })()"""))
    checks['landing_cannot_skip'] = r2['h1'] == r2['h0'] and r2['mode'] == 'driving'
    pg.evaluate("FinalDuel.last.t = 1.5"); pg.wait_for_timeout(500)
    r3 = json.loads(pg.evaluate("""(() => { const b = world.boss, h0 = b.hp; b.hp = Math.max(0, b.hp - 30);
        return JSON.stringify({ h0, h1: b.hp, mode: app.mode, armed: FinalDuel.last.armed }); })()"""))
    checks['landing_after_armed_still_no'] = r3['armed'] and r3['h1'] == r3['h0']
    # the fog thinning is not undone by the sky update
    fog = json.loads(pg.evaluate("""(() => { FinalDuel.fog.d = 0.0013; updateDynamicSunAndSky();
        return JSON.stringify({ d: RenderFX.liveScene().fog.density }); })()"""))
    checks['duel_fog_kept'] = abs(fog['d'] - 0.0013) < 1e-6
    # Drive the same approach test as gameplay, including the late assist.
    checks['cannot_reverse_to_win'] = pg.evaluate("""() => {
        const b = world.boss;
        b.x = app.px; b.z = app.pz + 6; app.heading = 0;
        FinalDuel.last.t = 9; app.speed = PhysicsArena.vz = -4; PhysicsArena.vx = 0;
        FinalDuel._lastUpdate(b, 0);
        const blocked = b.hp > 0 && app.mode === 'driving';
        app.speed = PhysicsArena.vz = 12; FinalDuel._lastUpdate(b, 0);
        return blocked;
    }""")
    pg.wait_for_timeout(800)
    checks['ram_ends_it'] = pg.evaluate("app.mode !== 'driving' && FinalDuel.pool === 0")

    # a city fog event with no composer, and its fog over the sky update
    ev = json.loads(pg.evaluate("""(() => {
        const sc = RenderFX.liveScene(); const keep = FinalDuel.fog; FinalDuel.fog = null; const mode = app.mode; app.mode = 'driving';
        CityEvents.state = null;
        CityEvents._start({ kind: 'fog', density: 0.02, ko: 'x', en: 'x', subKo: '', subEn: '' });
        const st = CityEvents.state; st.fog.density = st.fogBase + 0.02;
        updateDynamicSunAndSky();
        const d = sc.fog.density, own = sc.fog === st.fog;
        CityEvents._clear(); FinalDuel.fog = keep; app.mode = mode;
        return JSON.stringify({ d, own }); })()"""))
    checks['event_fog_kept'] = ev['own'] and ev['d'] > 0.015
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
