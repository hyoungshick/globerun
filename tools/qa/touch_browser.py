"""Touch controls in the browser, with real pointer events on the on-screen buttons while driving.

A cancelled touch on JUMP does not arm the double-tap dash, and a real double tap still does; two fingers on JUMP jump once and
release only when both lift; two fingers on GO keep the gas on until both lift; SPACE and JUMP
held together send one press and one release; a touch while paused does nothing.

Usage: python3 tools/qa/touch_browser.py   (server on 8080, or GLOBERUN_URL)
"""
import os, json
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
checks, errors = {}, []

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    pg.goto(URL + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.evaluate("window.__qaSkipFlow = true; app.activeCity = GLOBE_CITIES[0]; pickMount('car', false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving' || app.mode==='bossIntro'", timeout=300000)
    pg.evaluate("if (typeof MountPick!=='undefined' && MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' || app.mode==='bossIntro'", timeout=120000)
    pg.evaluate("try{ StageFlow.skipCruise(); }catch(e){}")
    pg.wait_for_timeout(1500)
    pg.evaluate("try{ if(app.mode==='bossIntro') finishBossIntroAndStartChase(); }catch(e){}")
    pg.wait_for_function("app.mode==='driving'", timeout=120000)
    pg.evaluate("""(() => {
        app.timeLeft = 999;
        window.__sp = { down: 0, up: 0 };
        const d = PhysicsArena.handleSpaceDown.bind(PhysicsArena), u = PhysicsArena.handleSpaceUp.bind(PhysicsArena);
        PhysicsArena.handleSpaceDown = function () { __sp.down++; return d(); };
        PhysicsArena.handleSpaceUp = function () { __sp.up++; return u(); };
        window.__pe = (id, type, pid) => document.getElementById(id).dispatchEvent(new PointerEvent(type, { pointerId: pid, bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: pid === 1 }));
        window.__reset = () => { DrivingInput.reset(); __sp.down = 0; __sp.up = 0; };
      })()""")
    ev = lambda js: json.loads(pg.evaluate("JSON.stringify((() => {" + js + "})())"))

    # a cancelled touch on JUMP never arms the double-tap dash
    r = ev("""__reset(); __pe('mJumpBtn','pointerdown',11); __pe('mJumpBtn','pointercancel',11);
        const afterCancel = { up: __sp.up, tap: PhysicsArena.lastSpaceTapMs, action: app.touch.action };
        __pe('mJumpBtn','pointerdown',12);
        const second = { armed: PhysicsArena.secondPressArmed, dash: PhysicsArena.holdDashActive };
        __pe('mJumpBtn','pointerup',12);
        return { afterCancel, second, down: __sp.down };""")
    print('cancel', r)
    checks['cancel_no_dash'] = r['afterCancel']['up'] == 0 and r['afterCancel']['tap'] < 0 and not r['afterCancel']['action'] and not r['second']['armed'] and not r['second']['dash'] and r['down'] == 2

    # two fingers on JUMP: one press, released only when both lift
    pg.wait_for_timeout(700)
    r = ev("""__reset(); __pe('mJumpBtn','pointerdown',21); __pe('mJumpBtn','pointerdown',22);
        const both = { down: __sp.down, action: app.touch.action };
        __pe('mJumpBtn','pointerup',22); const one = { up: __sp.up, action: app.touch.action };
        __pe('mJumpBtn','pointerup',21); const none = { up: __sp.up, action: app.touch.action };
        return { both, one, none };""")
    print('two jump', r)
    checks['two_fingers_jump_once'] = r['both']['down'] == 1 and r['both']['action'] and r['one']['up'] == 0 and r['one']['action'] and r['none']['up'] == 1 and not r['none']['action']

    # two fingers on GO: the gas stays on until both lift
    r = ev("""__reset(); __pe('mGasBtn','pointerdown',31); __pe('mGasBtn','pointerdown',32);
        __pe('mGasBtn','pointerup',31); const one = app.touch.up;
        __pe('mGasBtn','pointerleave',32); return { one, none: app.touch.up };""")
    print('two gas', r)
    checks['two_fingers_gas'] = r['one'] is True and r['none'] is False

    # SPACE and JUMP together: one press and one release
    pg.wait_for_timeout(700)
    pg.evaluate("__reset()")
    pg.keyboard.down('Space')
    r1 = ev("__pe('mJumpBtn','pointerdown',41); __pe('mJumpBtn','pointerup',41); return { down: __sp.down, up: __sp.up, space: app.keys.space };")
    pg.keyboard.up('Space')
    r2 = ev("return { down: __sp.down, up: __sp.up, space: app.keys.space, action: app.touch.action };")
    print('space+jump', r1, r2)
    checks['keyboard_and_touch'] = r1['down'] == 1 and r1['up'] == 0 and r1['space'] and r2['down'] == 1 and r2['up'] == 1 and not r2['space'] and not r2['action']

    # a real double tap still arms the dash
    pg.wait_for_timeout(700)
    r = ev("__reset(); __pe('mJumpBtn','pointerdown',61); __pe('mJumpBtn','pointerup',61); __pe('mJumpBtn','pointerdown',62); const armed = PhysicsArena.secondPressArmed || PhysicsArena.holdDashActive; __pe('mJumpBtn','pointerup',62); return { armed };")
    print('double tap', r)
    checks['double_tap_still_dashes'] = r['armed'] is True

    # a touch on JUMP while paused does nothing
    r = ev("__reset(); app.paused = true; __pe('mJumpBtn','pointerdown',51); const res = { down: __sp.down, action: app.touch.action }; __pe('mJumpBtn','pointerup',51); app.paused = false; return res;")
    checks['paused_ignores_touch'] = r['down'] == 0 and not r['action']
    # Run each sequence within a frame. Slow renderers must not change tap timing.
    checks.update(ev("""
        const l = document.getElementById('mLeftBtn'), r = document.getElementById('mRightBtn');
        const mid = (l.getBoundingClientRect().right + r.getBoundingClientRect().left) / 2;
        const pad = (type, x) => l.dispatchEvent(new PointerEvent(type, {
            pointerId: 81, bubbles: true, cancelable: true, pointerType: 'touch', clientX: mid+x
        }));
        const key = type => window.dispatchEvent(new KeyboardEvent(type, {code:'KeyA', bubbles:true}));
        const start = () => {
            DrivingInput.reset(); app.speed=20; app.boostGauge=50; MountSkills.dodgeT=0;
        };
        start(); key('keydown'); pad('pointerdown', 50);
        const chord = app.keys.left && app.touch.right;
        key('keyup'); pad('pointerup', 50); pad('pointerdown', 50);
        const mixed = chord && app.touch.right && app.boostGauge===50;
        start(); pad('pointerdown', -50); pad('pointermove', 50);
        const moved = !app.touch.left && app.touch.right;
        pad('pointerup', 50); pad('pointerdown', 50);
        const slide = moved && app.boostGauge===50;
        start(); key('keydown'); key('keyup'); pad('pointerdown', -50);
        const roll = app.boostGauge===40 && MountSkills.dodgeT>0;
        DrivingInput.reset();
        return {mixed_chord_preserves_boost:mixed, slide_is_not_tap:slide, cross_device_roll:roll};
    """))
    b.close()

bad = [k for k, v in checks.items() if not v]
print(json.dumps({'checks': checks, 'errors': errors[:5]}))
print('FAIL:', bad, 'PASS', len(checks) - len(bad), '/', len(checks))
