"""Mobile fit on a phone (844x390, touch) with a camera cutout emulated on both long edges.

Checks on the main screens (lobby, options, controls, passport, garage, mount pick, the race HUD,
pause, the monster intro, the result poster and the grand prix):
- touch targets: every control a finger can reach answers over at least 38 x 38 CSS px (the hit
  area is widened to 44 where neighbours leave room); a wide bar button may be 34 px tall;
- camera cutout: no control and no line of text sits under an emulated 44 px cutout on either long
  edge or the 20 px home-indicator strip (3 px tolerance); scrolling lists are exempt;
- no backdrop blur over the game.

Usage: python3 tools/qa/touch_targets.py [OUTDIR]   (server on 8080, or GLOBERUN_URL)
"""
import os, sys, json
from playwright.sync_api import sync_playwright
from reach_monster import reach

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/touch_targets'
os.makedirs(OUT, exist_ok=True)
SAFE = {'left': 44, 'right': 44, 'top': 0, 'bottom': 20}
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));"
        f"window.__safe = {json.dumps(SAFE)};")

AUDIT = r"""() => {
  const W = innerWidth, H = innerHeight, S = window.__safe, TOL = 3;
  const shown = (e) => { for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
  const name = (e) => '#' + (e.id || '') + '.' + String(e.className || '').split(' ').filter(Boolean).slice(0, 2).join('.') + ' "' + (e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 16) + '"';
  const owns = (e, x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
  const scroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1)) return true; } return false; };
  const targets = [...document.querySelectorAll('button, [role=button], .city-chip, input, select')].filter((e) => {
    if (!shown(e) || e.disabled || getComputedStyle(e).pointerEvents === 'none') return false;
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return false;
    return owns(e, r.left + r.width / 2, r.top + r.height / 2);
  });
  const small = [];
  targets.forEach((e) => {
    if (scroller(e) && !e.matches('.city-chip')) return;
    const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let w = 0, h = 0; for (let k = -40; k <= 40; k++) { if (owns(e, cx + k, cy)) w++; if (owns(e, cx, cy + k)) h++; }
    const ok = (w >= 38 && h >= 38) || (w >= 80 && h >= 34 && r.width >= 120);
    if (!ok) small.push(`${name(e)} drawn ${Math.round(r.width)}x${Math.round(r.height)} hit ${w}x${h}`);
  });
  const bad = (r) => r.width > 0 && r.height > 0 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < H &&
    (r.left < S.left - TOL || r.right > W - S.right + TOL || r.top < S.top - TOL || r.bottom > H - S.bottom + TOL);
  const cut = [];
  targets.forEach((e) => { if (!scroller(e) && bad(e.getBoundingClientRect())) cut.push(name(e)); });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.textContent.trim() || !n.parentElement || !shown(n.parentElement) || scroller(n.parentElement)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) if (bad(r)) { cut.push(name(n.parentElement) + ' text'); break; }
  }
  const blur = [...document.querySelectorAll('body *')].filter((e) => shown(e) && /blur/.test(getComputedStyle(e).backdropFilter || '')).map(name);
  return { small, cut: [...new Set(cut)], blur };
}"""

checks, errors, found = {}, [], {}

def wf(pg, expr, ms):
    try: pg.wait_for_function(expr, timeout=ms); return True
    except Exception: return False

def look(pg, key):
    pg.screenshot(path=f'{OUT}/{key}.jpg', quality=80)
    r = pg.evaluate(AUDIT); found[key] = r
    checks[key] = not (r['small'] or r['cut'] or r['blur'])

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    ctx.new_cdp_session(pg).send('Emulation.setSafeAreaInsetsOverride', {'insets': SAFE})
    pg.goto(URL + '?notitle'); wf(pg, "typeof app!=='undefined' && app.mode==='globe'", 180000); pg.wait_for_timeout(1500)
    look(pg, 'lobby')
    pg.evaluate("openOptionsModal()"); pg.wait_for_timeout(500); look(pg, 'options')
    pg.evaluate("ControlsHelp.show(true)"); pg.wait_for_timeout(500); look(pg, 'controls')
    pg.evaluate("ControlsHelp.show(false); closeOptionsModal()"); pg.wait_for_timeout(300)
    pg.evaluate("Passport.open()"); pg.wait_for_timeout(800); look(pg, 'passport')
    pg.evaluate("document.querySelector('#passportModal [data-pp-close]').click()"); pg.wait_for_timeout(400)
    pg.evaluate("app.clearedRegions[GLOBE_CITIES[0].id] = true; Parts.syncButton && Parts.syncButton(); document.getElementById('garageBtn').click()"); pg.wait_for_timeout(800); look(pg, 'garage')
    pg.evaluate("document.getElementById('shopCloseBtn').click(); delete app.clearedRegions[GLOBE_CITIES[0].id]"); pg.wait_for_timeout(400)
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES[1], false, false)"); pg.wait_for_timeout(300)
    pg.click('#launchOpenWorldBtn')
    if wf(pg, "app.mode==='mountPick'", 240000):
        pg.wait_for_timeout(800); look(pg, 'mountpick'); pg.click('#mpGo')
    wf(pg, "app.phase==='cruise'", 60000); pg.wait_for_timeout(1500); look(pg, 'cruise')
    pg.evaluate("document.getElementById('cruiseSkipBtn').click()")
    if wf(pg, "app.mode==='bossIntro'", 60000): pg.wait_for_timeout(1500); look(pg, 'intro')
    pg.evaluate("finishBossIntroAndStartChase()"); reach(pg); pg.wait_for_timeout(1500); look(pg, 'chase')
    pg.evaluate("openOptionsModal()"); pg.wait_for_timeout(500); look(pg, 'pause')
    pg.evaluate("document.getElementById('optResumeBtn').click()"); pg.wait_for_timeout(500)
    pg.evaluate("app.timeLeft = 0.05"); wf(pg, "app.mode==='stageClear'", 40000); pg.wait_for_timeout(1500); look(pg, 'poster')
    pg.evaluate("document.getElementById('modalGlobeBtn').click()"); wf(pg, "app.mode==='globe'", 60000); pg.wait_for_timeout(800)
    pg.evaluate("pickMount('car', false); app.activeCity = SpecialStages.BONUSES[1].city; window.__qaSkipPick = true; launchDiveIntoCity()")
    if wf(pg, "BonusRunner.active && app.phase==='bonus'", 300000): pg.wait_for_timeout(1500); look(pg, 'grandprix')
    b.close()

checks['no_page_errors'] = not errors
for k, v in found.items():
    if v['small'] or v['cut'] or v['blur']: print(k, json.dumps(v, ensure_ascii=False))
print(json.dumps({'checks': checks, 'errors': errors[:5]}, ensure_ascii=False))
bad = [k for k, v in checks.items() if not v]
print('FAIL:', bad, f'PASS {len(checks) - len(bad)} / {len(checks)}')
sys.exit(1 if bad else 0)
