"""Difficulty (EASY / NORMAL / HARD) check: the card at the start of a tour, what each mode
changes, the Options switch, the clear record and that players already in a tour are not asked.

usage: python3 tools/qa/game_mode.py [out_dir]
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/mode_check'
os.makedirs(out, exist_ok=True)
VIEW = dict(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, device_scale_factor=2)
SEEN = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');")
MID = SEEN + """if (!localStorage.getItem('globerun_cleared_v7')) {
localStorage.setItem('globerun_cleared_v7', JSON.stringify({'seoul-gwanghwamun':true,'busan-haeundae':true,'tokyo-minato':true}));
localStorage.setItem('globerun_stars_v1', JSON.stringify({'seoul-gwanghwamun':3,'busan-haeundae':2,'tokyo-minato':2})); }"""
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

VALS = "JSON.stringify({sec: app.stageMaxSec, hearts: app.maxHearts, hp: StageDifficulty.current().bossHpMult, cars: world.aiCars.length, mode: GameMode.state.id})"

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

    # New player: START asks for the difficulty first.
    pg = boot(b, SEEN)
    checks['tag_hidden_before_pick'] = pg.evaluate("document.getElementById('lobbyModeTag').classList.contains('hidden')")
    pg.evaluate("window.__qaSkipPick = true")
    pg.tap('#launchOpenWorldBtn'); pg.wait_for_timeout(500)
    checks['card_on_new_tour'] = pg.evaluate("!document.getElementById('modeModal').classList.contains('hidden') && app.mode === 'globe'")
    pg.screenshot(path=f'{out}/card.png')
    pg.tap('#modeModal .gm-card[data-mode="hard"]')   # focus
    pg.tap('#modeModal [data-gm-go]')                  # start
    pg.wait_for_function("app.mode==='driving' && (app.phase==='cruise' || app.phase==='chase')", timeout=300000); pg.wait_for_timeout(500)
    hard = json.loads(pg.evaluate(VALS))
    checks['hard_applied'] = hard['mode'] == 'hard' and hard['sec'] == 50 + 8 - 4
    pg.evaluate("returnToEarthGlobe()"); pg.wait_for_function("app.mode==='globe'", timeout=30000); pg.wait_for_timeout(800)
    checks['tag_shows_mode'] = pg.evaluate("document.getElementById('lobbyModeTag').textContent.includes('어려움')")
    pg.screenshot(path=f'{out}/lobby_hard.png')
    # Options: the switch steps through the three modes and START does not ask again.
    pg.tap('#lobbyOptionsBtn'); pg.wait_for_timeout(300)
    pg.tap('#optModeBtn'); pg.wait_for_timeout(150)
    checks['options_cycle'] = pg.evaluate("GameMode.state.id === 'easy' && document.getElementById('optModeBtn').textContent.includes('쉬움')")
    pg.screenshot(path=f'{out}/options.png')
    pg.tap('#optResumeBtn'); pg.wait_for_timeout(200)
    pg.evaluate("window.__qaSkipFlow = true"); pg.tap('#launchOpenWorldBtn'); to_chase(pg)
    easy = json.loads(pg.evaluate(VALS))
    checks['no_second_ask'] = pg.evaluate("document.getElementById('modeModal').classList.contains('hidden')")
    checks['easy_applied'] = easy['mode'] == 'easy' and easy['sec'] == 50 + 8 + 20 and easy['hearts'] == hard['hearts'] + 1 and easy['hp'] < hard['hp'] * 0.75 and easy['cars'] < hard['cars']
    checks['options_locked_in_stage'] = pg.evaluate("(() => { openOptionsModal(); const h = document.getElementById('optModeRow').classList.contains('hidden'); closeOptionsModal(); return h; })()")
    # A win on EASY after HARD makes the tour an EASY clear; the mark survives a new game.
    checks['clear_record'] = pg.evaluate("""(() => { GameMode.state.tourMin = 'hard'; GameMode.noteWin(); const k = GameMode.onTourCleared();
      const line = GameMode.endingLine(); resetProgressForNewGame();
      return k === 'easy' && GameMode.state.cleared.easy === 1 && !GameMode.state.picked && GameMode.state.tourMin === null && line.includes('쉬움'); })()""")
    checks['cloud_merge'] = pg.evaluate("(() => { GameMode.merge({ id: 'hard', picked: true, tourMin: 'hard', cleared: { hard: 2 } }); return GameMode.state.id === 'hard' && GameMode.state.picked && GameMode.state.cleared.hard === 2 && GameMode.state.cleared.easy === 1; })()")
    pg.evaluate("returnToEarthGlobe(); GameMode.state.picked = false; window.__qaSkipFlow = false")
    pg.wait_for_function("app.mode==='globe'", timeout=30000); pg.wait_for_timeout(600)
    pg.tap('#launchOpenWorldBtn'); pg.wait_for_timeout(500)
    checks['card_shows_clears'] = pg.evaluate("document.querySelector('#modeModal .gm-card[data-mode=\"easy\"] .gm-done').textContent.includes('클리어')")
    pg.screenshot(path=f'{out}/card_cleared.png')
    pg.context.close()

    # A player already in a tour from an older version: NORMAL, no card.
    pg = boot(b, MID)
    pg.evaluate("window.__qaSkipFlow = true"); pg.tap('#launchOpenWorldBtn'); to_chase(pg)
    mid = json.loads(pg.evaluate(VALS))
    checks['old_save_stays_normal'] = mid['mode'] == 'normal' and pg.evaluate("document.getElementById('modeModal').classList.contains('hidden')") and mid['sec'] == 50 + 4   # fourth city: 4 extra seconds of the onboarding cushion
    b.close()
print(json.dumps({'checks': checks, 'errors': errors}, ensure_ascii=False))
