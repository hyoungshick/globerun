"""Daily challenge check: locked for new players, unlocks with two conquered cities, a run with
each rule, the win reward (once a day), the streak bonus, and that the tour is left untouched.

usage: python3 tools/qa/daily_challenge.py [out_dir]
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/daily_check'
os.makedirs(out, exist_ok=True)
VIEW = dict(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, device_scale_factor=2)
SEEN = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');")
PROG = SEEN + """if (!localStorage.getItem('globerun_cleared_v7')) {
localStorage.setItem('globerun_cleared_v7', JSON.stringify({'seoul-gwanghwamun':true,'busan-haeundae':true,'tokyo-minato':true,'paris-eiffel':true}));
localStorage.setItem('globerun_stars_v1', JSON.stringify({'seoul-gwanghwamun':3,'busan-haeundae':2,'tokyo-minato':2,'paris-eiffel':1}));
localStorage.setItem('globerun_boss_records_v7', JSON.stringify({'seoul-gwanghwamun__car':30,'busan-haeundae__car':33,'tokyo-minato__bike':35,'paris-eiffel__car':36})); }"""
checks, errors = {}, []

def boot(b, init):
    ctx = b.new_context(**VIEW); ctx.add_init_script(init); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(BASE + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=120000); pg.wait_for_timeout(1000)
    return pg

def to_chase(pg):
    pg.wait_for_function("app.mode==='bossIntro' || (app.mode==='driving' && app.phase==='chase')", timeout=300000)
    pg.evaluate("if (app.mode==='bossIntro') finishBossIntroAndStartChase()")
    pg.wait_for_function("app.mode==='driving' && app.phase==='chase'", timeout=120000); pg.wait_for_timeout(600)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = boot(b, SEEN)
    checks['hidden_for_new_player'] = pg.evaluate("document.getElementById('dailyBtn').classList.contains('hidden')")
    pg.context.close()

    pg = boot(b, PROG)
    checks['unlocked'] = pg.evaluate("DailyChallenge.unlocked() && !document.getElementById('dailyBtn').classList.contains('hidden')")
    before = pg.evaluate("JSON.stringify([app.activeCity.id, app.mountId, app.lockedNextCityId, Object.keys(app.clearedRegions).length])")
    pg.screenshot(path=f'{out}/lobby.png')
    base = None
    for rule in ['rush', 'time', 'glass', 'rage']:
        pg.evaluate("(r) => { const D = DailyChallenge; D._op = D._op || D.pick; D.pick = function () { const c = D._op.call(D); c.rule = r; c.mount = 'car'; return c; }; window.__qaSkipFlow = true; }", rule)
        pg.tap('#dailyBtn'); pg.wait_for_timeout(300)
        if rule == 'rush': pg.screenshot(path=f'{out}/card.png')
        pg.tap('#dailyGoBtn'); to_chase(pg)
        v = json.loads(pg.evaluate("JSON.stringify({sec: app.stageMaxSec, hearts: app.maxHearts, hp: StageDifficulty.current().bossHpMult, cars: world.aiCars.length, active: DailyChallenge.active})"))
        if rule == 'rush': base = v
        checks['run_' + rule] = v['active'] and {'rush': v['cars'] > 15, 'time': v['sec'] == base['sec'] - 6, 'glass': v['hearts'] == base['hearts'] - 1, 'rage': v['hp'] > base['hp'] * 1.15}[rule]
        if rule == 'rage':
            pg.evaluate("onBossBustedVictory()"); pg.wait_for_function("app.mode==='stageClear'", timeout=120000); pg.wait_for_timeout(1200)
            pg.screenshot(path=f'{out}/poster.png')
            st = json.loads(pg.evaluate("JSON.stringify([DailyChallenge.state, document.getElementById('resNextRandomBanner').textContent, !!AutoAdvance.target])"))
            checks['win_pays_once'] = st[0]['bonus'] == 1 and st[0]['streak'] == 1 and '⭐ +1' in st[1] and not st[2]
            checks['poster_globe_only'] = pg.evaluate("document.getElementById('nextDestContinueBtn').classList.contains('hidden')")
            pg.tap('#modalGlobeBtn')
        else:
            pg.evaluate("returnToEarthGlobe()")
        pg.wait_for_function("app.mode==='globe'", timeout=30000); pg.wait_for_timeout(800)
    after = pg.evaluate("JSON.stringify([app.activeCity.id, app.mountId, app.lockedNextCityId, Object.keys(app.clearedRegions).length])")
    checks['tour_untouched'] = before == after
    checks['button_done'] = pg.evaluate("document.getElementById('dailyBtn').classList.contains('daily-done') && document.getElementById('shopStarText').textContent === String(Parts.balance())")
    pg.screenshot(path=f'{out}/lobby_done.png')
    checks['streak_bonus'] = pg.evaluate("""(() => { const D = DailyChallenge, n = D._dayNum(); D.state.lastWin = D._dayKey(n - 1); D.state.streak = 2; D.active = true; const w = D.onWin(); D.active = false;
      const ok = w.stars === 2 && w.streak === 3; D.state.lastWin = D._dayKey(n - 3); return ok && D.liveStreak() === 0; })()""")
    checks['cloud_merge'] = pg.evaluate("(() => { const D = DailyChallenge; D.merge({ wins: 99, bonus: 40, streak: 5, best: 9, lastWin: '2026-01-01' }); return D.state.wins === 99 && D.state.bonus === 40 && D.state.best === 9; })()")
    checks['kept_through_new_game'] = pg.evaluate("(() => { resetProgressForNewGame(); return Parts.earned() === 40 && DailyChallenge.unlocked(); })()")
    b.close()
print(json.dumps({'checks': checks, 'errors': errors}, ensure_ascii=False))
