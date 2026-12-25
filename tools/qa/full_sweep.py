"""End-to-end sweep on one viewport: every main screen, the main flows and the special stages.

usage: python3 tools/qa/full_sweep.py phone|tablet|pc [out_dir]

For each screen it saves a screenshot, lists overlapping visible UI boxes and collects page
errors and console errors. Prints a JSON report at the end.
"""
import json, os, sys
from playwright.sync_api import sync_playwright
from reach_monster import reach

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
kind = sys.argv[1] if len(sys.argv) > 1 else 'phone'
out = sys.argv[2] if len(sys.argv) > 2 else f'/tmp/sweep_{kind}'
os.makedirs(out, exist_ok=True)
VIEW = {
    'phone': dict(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, device_scale_factor=2,
                  user_agent='Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'),
    'tablet': dict(viewport={'width': 850, 'height': 640}, is_mobile=True, has_touch=True, device_scale_factor=2,
                   user_agent='Mozilla/5.0 (Linux; Android 15; SM-F956N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'),
    'pc': dict(viewport={'width': 1280, 'height': 720}),
}[kind]
NOISE = ('ERR_TUNNEL', 'net::', 'Failed to load resource', 'favicon', 'tile.openstreetmap', 'ERR_CONNECTION', 'CORS', 'status of 4', 'status of 5')

OVERLAP_JS = r"""() => {
  const W = innerWidth, H = innerHeight;
  const vis = [...document.querySelectorAll('body *')].filter((e) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    if (!(s.position === 'fixed' || s.position === 'absolute')) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 24 || r.height < 16 || r.width > W * 0.9 && r.height > H * 0.9) return false;
    if (r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) return false;
    if (!(e.innerText || '').trim() && !e.matches('button')) return false;
    for (let p = e.parentElement; p; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.display === 'none' || ps.visibility === 'hidden' || +ps.opacity === 0) return false; }
    return true;
  });
  const boxes = vis.map((e) => ({ e, id: e.id || (e.className && String(e.className).split(' ')[0]) || e.tagName, r: e.getBoundingClientRect() }));
  const out = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
    const ox = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left), oy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
    if (ox > 10 && oy > 8) out.push(`${A.id} x ${B.id} (${Math.round(ox)}x${Math.round(oy)})`);
  }
  const clipped = boxes.filter((b) => b.e.matches('button') && (b.r.left < -2 || b.r.top < -2 || b.r.right > W + 2 || b.r.bottom > H + 2)).map((b) => b.id);
  return { overlaps: out.slice(0, 12), clipped };
}"""

report = {'kind': kind, 'screens': {}, 'checks': {}, 'errors': []}

def wait_for(pg, cond, ms=60000):
    t = 0
    while t < ms:
        try:
            if pg.evaluate(cond): return True
        except Exception:
            pass
        pg.wait_for_timeout(250); t += 250
    return False

def shot(pg, name):
    pg.screenshot(path=f'{out}/{name}.png')
    try: report['screens'][name] = pg.evaluate(OVERLAP_JS)
    except Exception as e: report['screens'][name] = {'err': str(e)[:120]}

def tap(pg, sel):
    if VIEW.get('has_touch'): pg.tap(sel)
    else: pg.click(sel)

def new_page(b):
    ctx = b.new_context(**VIEW)
    # Story cutscenes are tested on their own; mark them seen so the flow is not blocked.
    ctx.add_init_script("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}))")
    # The difficulty card at the start of a tour is tested in tools/qa/game_mode.py.
    ctx.add_init_script("if (!localStorage.getItem('globerun_mode_v1')) localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}))")
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: report['errors'].append('pageerror: ' + str(e)[:200]))
    pg.on('console', lambda m: (m.type == 'error' and not any(n in m.text for n in NOISE)) and report['errors'].append('console: ' + m.text[:200]))
    return pg

def to_chase(pg):
    wait_for(pg, "app.mode==='mountPick'", 200000); pg.wait_for_timeout(800)
    tap(pg, '#mpGo')
    wait_for(pg, "app.phase==='cruise'", 30000); pg.wait_for_timeout(700)
    tap(pg, '#cruiseSkipBtn')
    wait_for(pg, "app.mode==='bossIntro'", 30000)
    pg.evaluate('finishBossIntroAndStartChase()')
    return reach(pg)   # after GO the ride drives up to the monster; the chase starts there

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    pg = new_page(b)
    pg.goto(BASE); pg.wait_for_timeout(4500)
    shot(pg, '00_gate')
    tap(pg, '#titleIntro'); pg.wait_for_timeout(3600); tap(pg, '#titleIntro'); pg.wait_for_timeout(2500)
    shot(pg, '01_globe')

    # Skill training (optional, from the lobby)
    tap(pg, '#lobbyTrainingBtn')
    report['checks']['tutorial_starts'] = wait_for(pg, "TrainingRun.active && app.mode==='driving'", 200000)
    pg.wait_for_timeout(1500); shot(pg, '02_tutorial')
    tap(pg, '#trainingSkipBtn')
    report['checks']['tutorial_skip_to_globe'] = wait_for(pg, "app.mode==='globe'", 30000)
    pg.wait_for_timeout(1200)

    # Normal stage
    tap(pg, '#launchOpenWorldBtn')
    report['checks']['mountpick'] = wait_for(pg, "app.mode==='mountPick'", 200000)
    pg.wait_for_timeout(1000); shot(pg, '03_mountpick')
    tap(pg, '#mpGo')
    report['checks']['cruise'] = wait_for(pg, "app.phase==='cruise'", 30000)
    pg.wait_for_timeout(1500); shot(pg, '04_cruise')
    tap(pg, '#cruiseSkipBtn')
    report['checks']['warning'] = wait_for(pg, "app.phase==='warning'", 30000)
    pg.wait_for_timeout(600); shot(pg, '05_warning')
    report['checks']['intro'] = wait_for(pg, "app.mode==='bossIntro'", 30000)
    pg.wait_for_timeout(1500); shot(pg, '06_rampage')
    pg.evaluate('finishBossIntroAndStartChase()')
    report['checks']['countdown'] = wait_for(pg, "app.phase==='countdown'", 10000)
    pg.wait_for_timeout(500); shot(pg, '07_countdown')
    report['checks']['hunt_after_go'] = wait_for(pg, "app.phase==='hunt' || app.phase==='chase'", 30000)
    report['checks']['clock_waits_for_the_chase'] = pg.evaluate("app.phase!=='hunt' || (app.elapsedSec===0 && StageFlow.holdsClock())")
    report['checks']['chase'] = reach(pg)
    pg.wait_for_timeout(2500); shot(pg, '08_chase')
    report['checks']['boss_visible'] = pg.evaluate("!!(world.boss && world.boss.mesh && world.boss.mesh.visible)")

    # Pause menu
    tap(pg, '#hudPauseBtn'); pg.wait_for_timeout(700); shot(pg, '09_pause')
    report['checks']['paused'] = pg.evaluate("!!app.paused || !document.getElementById('optionsModal').classList.contains('hidden')")
    tap(pg, '#optCamBtn'); pg.wait_for_timeout(300)
    report['checks']['cam_toggled'] = pg.evaluate("app.camMode")
    tap(pg, '#optCamBtn'); pg.wait_for_timeout(300)
    tap(pg, '#optResumeBtn'); pg.wait_for_timeout(800)
    report['checks']['resumed'] = pg.evaluate("!app.paused && document.getElementById('optionsModal').classList.contains('hidden')")

    # Ram combo then win by ramming (once the monster has turned and is rolling: it starts the chase from a standstill)
    wait_for(pg, "world.boss && !(world.boss.uturnTimer > 0) && world.boss.curSpd > 6", 60000)
    pg.evaluate("""()=>{ const bb=world.boss; bb.hp=Math.min(bb.hp, 14); PhysicsArena.bossHitCooldown=0; app.px=bb.x-Math.sin(bb.yaw)*5.5; app.pz=bb.z-Math.cos(bb.yaw)*5.5; app.heading=bb.yaw; app.speed=55; app.keys.up=true; }""")
    report['checks']['win_by_ram'] = wait_for(pg, "app.mode!=='driving'", 15000)
    pg.wait_for_timeout(900); shot(pg, '10_takedown')
    pg.wait_for_timeout(2500); shot(pg, '11_replay')
    report['checks']['combo_prompt_hidden_after_win'] = pg.evaluate("document.getElementById('comboPrompt') ? document.getElementById('comboPrompt').classList.contains('hidden') : true")
    report['checks']['poster_after_win'] = wait_for(pg, "app.mode==='stageClear'", 40000)
    pg.wait_for_timeout(1500); shot(pg, '12_poster_win')
    report['checks']['stars_saved'] = pg.evaluate("JSON.stringify(app.cityStars||{}).length>2")
    tap(pg, '#modalGlobeBtn')
    report['checks']['back_to_globe'] = wait_for(pg, "app.mode==='globe'", 30000)
    pg.wait_for_timeout(1500); shot(pg, '13_globe_after')

    # Time-up flow and retry
    tap(pg, '#launchOpenWorldBtn')
    report['checks']['chase2'] = to_chase(pg)
    pg.wait_for_timeout(1000)
    pg.evaluate("app.timeLeft = 0.05")
    report['checks']['timeup'] = wait_for(pg, "app.mode==='timeUp'", 15000)
    pg.wait_for_timeout(1200); shot(pg, '14_timeup')
    report['checks']['poster_after_timeup'] = wait_for(pg, "app.mode==='stageClear'", 30000)
    pg.wait_for_timeout(1500); shot(pg, '15_poster_timeup')
    tap(pg, '#retryStageBtn')
    report['checks']['retry_rampage'] = wait_for(pg, "app.mode==='bossIntro'", 60000)
    pg.wait_for_timeout(1200)
    report['checks']['retry_boss_visible'] = pg.evaluate("!!(world.boss && world.boss.mesh && world.boss.mesh.visible)")
    shot(pg, '16_retry_rampage')
    pg.evaluate('finishBossIntroAndStartChase()')
    report['checks']['retry_chase'] = reach(pg)

    # Hearts to zero
    pg.wait_for_timeout(800)
    pg.evaluate("app.invulnTimer=0; app.hearts=0.5; PhysicsArena.losePlayerHearts(1, app.px, app.pz, 0.2)")
    # The second city still has the one second chance: the first knockout gives a heart back.
    pg.wait_for_timeout(500)
    report['checks']['second_city_second_chance'] = pg.evaluate("app.mode==='driving' && app.hearts===1")
    pg.evaluate("app.invulnTimer=0; app.hearts=0.5; PhysicsArena.losePlayerHearts(1, app.px, app.pz, 0.2)")
    report['checks']['dead_poster'] = wait_for(pg, "app.mode==='stageClear' || app.mode==='timeUp'", 30000)
    wait_for(pg, "app.mode==='stageClear'", 30000)
    pg.wait_for_timeout(1500); shot(pg, '17_poster_dead')
    tap(pg, '#modalGlobeBtn'); wait_for(pg, "app.mode==='globe'", 30000); pg.wait_for_timeout(1000)

    # Trophy modal
    try:
        pg.evaluate("openConquestModal && openConquestModal()"); pg.wait_for_timeout(800); shot(pg, '18_trophy')
        pg.keyboard.press('Escape'); pg.evaluate("document.querySelectorAll('[id$=Modal]').forEach(m=>{ if(m.id==='conquestModal') m.classList.add('hidden'); })")
    except Exception as e:
        report['errors'].append('trophy: ' + str(e)[:120])

    # Special stages
    for key, city in (('rings', 'RING_CITY'), ('grandprix', 'GP_CITY'), ('escape', 'BONUS_CITY'), ('final', 'FINAL_CITY')):
        pg.evaluate(f"app.activeCity = {city}; window.__qaSkipPick = true; launchDiveIntoCity()")
        if key == 'final':
            # No free ride in the final: the dive goes straight to the standoff cut, then the count.
            okk = wait_for(pg, "app.mode==='duelStandoff' || (app.mode==='driving' && (app.phase==='countdown' || app.phase==='chase'))", 200000)
            report['checks']['final_no_cruise'] = pg.evaluate("app.phase!=='cruise' && app.phase!=='warning'")
            pg.wait_for_timeout(1500); shot(pg, '19_final_standoff')
            pg.mouse.click(300, 200)   # a tap skips the cut
            okk = wait_for(pg, "app.mode==='driving' && app.phase==='chase'", 40000)
        else:
            okk = wait_for(pg, "BonusRunner.active && app.phase==='bonus'", 200000)
        report['checks'][f'{key}_starts'] = okk
        pg.wait_for_timeout(2500); shot(pg, f'19_{key}')
        pg.evaluate("app.timeLeft = 0.05")
        report['checks'][f'{key}_ends'] = wait_for(pg, "app.mode==='stageClear'", 40000)
        pg.wait_for_timeout(1500); shot(pg, f'20_{key}_poster')
        tap(pg, '#modalGlobeBtn'); wait_for(pg, "app.mode==='globe'", 30000); pg.wait_for_timeout(1000)
    b.close()

json.dump(report, open(f'{out}/report.json', 'w'), indent=1, ensure_ascii=False)
print(json.dumps({'checks': report['checks'], 'errors': report['errors'][:15]}, ensure_ascii=False))
for k, v in report['screens'].items():
    if v.get('overlaps') or v.get('clipped'): print(k, v)
