"""What a run leaves behind: GPU objects and playing sounds after repeated runs.

Plays the same loop three times (a regular city lost twice with a retry, then the ring race, the
Grand Prix, the Titan escape and the final duel, each ended and left for the globe) and reads, on
the globe after each stage: the geometries and textures the renderer holds, the scene's object
count and the number of sound sources still playing. The first loop fills caches; from the second
loop on, the same stage must leave the same counts behind (small tolerance for pooled effects).

Usage: python3 tools/qa/leak_cycles.py [OUTDIR]   (server on 8080, or GLOBERUN_URL); about 25 minutes.
"""
import os, sys, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/leak_cycles'
os.makedirs(OUT, exist_ok=True)
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1})); localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}})); window.__qaSkipPick = true;"
        "(()=>{ const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; window.__aud = {live:0, set:new Set()}; const P = AC.prototype;"
        " for (const m of ['createOscillator','createBufferSource']) { const orig = P[m]; P[m] = function(...a){ const n = orig.apply(this,a); const st = n.start.bind(n); let on = false;"
        " const where=(new Error()).stack.split('\\n').slice(2,7).map(l=>l.trim().replace(/http:[^ )]*index.html[^:]*/,'')).join(' < ');"
        " n.start = (...x)=>{ const r = st(...x); if(!on){on=true; window.__aud.live++; n.__where=where; window.__aud.set.add(n);} return r; }; n.addEventListener('ended', ()=>{ if(on){on=false; window.__aud.live--; window.__aud.set.delete(n);} }); return n; }; } })();")
# The renderer only counts a geometry once it has been on screen, so its own number follows what the ride happened to
# drive past (502, 505, 514 of the same 1,550 in three identical runs). geo is therefore every geometry in the scene,
# seen or not, plus every one the renderer still holds that is no longer in the scene (left behind).
TRACK = """(()=>{ const P = THREE.BufferGeometry.prototype, add = P.addEventListener, rem = P.removeEventListener; window.__geo = new Set();
  P.addEventListener = function(t, f){ if (t === 'dispose') __geo.add(this); return add.call(this, t, f); };
  P.removeEventListener = function(t, f){ if (t === 'dispose') __geo.delete(this); return rem.call(this, t, f); }; })()"""
SNAP = """(()=>{ const m = renderer.info.memory, inScene = new Set(); let objs = 0, held = 0;
  RenderFX.liveScene().traverse(o => { objs++; if (o.geometry) inScene.add(o.geometry); });
  inScene.forEach(g => { if (__geo.has(g)) held++; });
  const left = m.geometries - held;
  return {geo: inScene.size + left, left, tex: m.textures, objs, sound: (window.__aud || {}).live, mode: app.mode}; })()"""
# A started source is held in __aud.set until it ends, and counted only once start() has taken it. The count used to
# rest on the 'ended' event alone. Chrome does not send it for a source nothing refers to when the page is busy as it
# finishes (the node is collected first): a music track fading out under a loading city stayed "playing" for good,
# and sounds_settle failed in one run out of two with nothing left playing.
rows, errors = [], []
seen = None

def wf(pg, e, ms):
    pg.wait_for_function(e, timeout=ms)

def to_poster(pg):
    for _ in range(40):
        if pg.evaluate("app.mode === 'stageClear'"): return
        pg.evaluate("const b = document.getElementById('skipReplayBtn'); if (b && b.offsetParent) b.click()")
        pg.wait_for_timeout(1500)
    raise RuntimeError('no result screen: ' + pg.evaluate("app.mode + '/' + app.phase + ' hearts ' + app.hearts + ' outcome ' + RunEnd.outcome"))

def to_globe(pg):
    pg.wait_for_timeout(600)
    pg.evaluate("document.getElementById('modalGlobeBtn').click()"); wf(pg, "app.mode === 'globe'", 60000)

def snap(pg, label):
    pg.wait_for_timeout(4500)   # what stays, not the tail of the last hit (up to 3 s)
    s = pg.evaluate(SNAP); s['at'] = label; rows.append(s); print(label, s, flush=True)
    # a source that is still playing and was not at the last look: where it was started (the lines of the built page)
    global seen
    live = pg.evaluate("[...window.__aud.set].map(n => (n.loop ? 'loop ' : '') + n.__where)")
    if seen is not None and not label.startswith('0:'):
        for w in live:
            if w not in seen: print('   still playing, started', w[:600], flush=True)
    seen = live

def city(pg):
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES[1], false, false)"); pg.wait_for_timeout(300)
    pg.click('#launchOpenWorldBtn')
    for attempt in range(2):
        wf(pg, "app.mode === 'bossIntro' || app.phase === 'cruise' || app.phase === 'chase'", 300000)
        pg.evaluate("const b = document.getElementById('cruiseSkipBtn'); if (b) b.click()")
        wf(pg, "app.mode === 'bossIntro' || app.phase === 'chase'", 60000)
        pg.evaluate("app.mode === 'bossIntro' && finishBossIntroAndStartChase()")
        wf(pg, "app.phase === 'chase'", 60000); pg.wait_for_timeout(2000)
        # end it by losing every heart (the first-run last stand gives one back once, after a countdown)
        # and a second chance on an early city may restart the chase with its intro
        for _ in range(30):
            if pg.evaluate("app.mode === 'timeUp' || app.mode === 'stageClear'"): break
            pg.evaluate("""(() => {
              if (app.mode === 'bossIntro') { finishBossIntroAndStartChase(); return; }
              const b = document.getElementById('cruiseSkipBtn'); if (app.phase === 'cruise' && b) b.click();
              if (app.mode === 'driving' && app.phase === 'chase') { app.invulnTimer = 0; PhysicsArena.losePlayerHearts(9, app.px, app.pz, 0); }
            })()""")
            pg.wait_for_timeout(2500)
        to_poster(pg)
        if attempt == 0: pg.evaluate("document.getElementById('retryStageBtn').click()")
    to_globe(pg)

def special(pg, name):
    pg.evaluate(f"app.activeCity = {name}; launchDiveIntoCity()")
    if name == 'FINAL_CITY':
        wf(pg, "app.mode === 'duelStandoff' || (app.mode === 'driving' && app.phase === 'chase')", 300000); pg.mouse.click(300, 200)
        wf(pg, "app.mode === 'driving' && app.phase === 'chase'", 60000)
    else:
        wf(pg, "BonusRunner.active && app.phase === 'bonus'", 300000)
    pg.wait_for_timeout(3000); pg.evaluate("app.timeLeft = 0.05")
    to_poster(pg); to_globe(pg)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL + '?notitle'); wf(pg, "typeof app !== 'undefined' && app.mode === 'globe'", 180000)
    pg.evaluate("SoundStudio.unlock && SoundStudio.unlock()")
    pg.evaluate(TRACK)
    snap(pg, 'start')
    for cycle in range(3):
        city(pg); snap(pg, f'{cycle}:city')
        for sp in ('RING_CITY', 'GP_CITY', 'BONUS_CITY', 'FINAL_CITY'):
            special(pg, sp); snap(pg, f'{cycle}:{sp}')
    b.close()

json.dump({'rows': rows, 'errors': errors}, open(f'{OUT}/leak.json', 'w'), indent=1)
by = {r['at']: r for r in rows}
checks = {}
for stage in ('city', 'RING_CITY', 'GP_CITY', 'BONUS_CITY', 'FINAL_CITY'):
    a, c = by.get(f'1:{stage}'), by.get(f'2:{stage}')
    if not a or not c: checks[stage] = False; continue
    checks[stage] = (c['geo'] - a['geo'] <= 3 and c['tex'] - a['tex'] <= 2 and c['objs'] - a['objs'] <= 10 and c['sound'] - a['sound'] <= 1)
    print(stage, 'growth', {k: c[k] - a[k] for k in ('geo', 'tex', 'objs', 'sound')})
checks['sounds_settle'] = all(r['sound'] - rows[0]['sound'] <= 4 for r in rows)
checks['no_page_errors'] = not errors
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
bad = [k for k, v in checks.items() if not v]
print('FAIL:', bad, f'PASS {len(checks) - len(bad)} / {len(checks)}')
sys.exit(1 if bad else 0)
