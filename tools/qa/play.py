import os
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
"""Headless play-test harness for GlobeRun.

Usage: python3 play.py OUTDIR [drive_seconds] [city_index] [mount]
Captures lobby, dive, intro and driving screenshots plus console errors and FPS.
"""
import sys, time, json, os
from playwright.sync_api import sync_playwright

out = sys.argv[1]
drive_s = float(sys.argv[2]) if len(sys.argv) > 2 else 12
city = int(sys.argv[3]) if len(sys.argv) > 3 else -1
mount = sys.argv[4] if len(sys.argv) > 4 else ''
os.makedirs(out, exist_ok=True)
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(args=[
        '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    pg.on('console', lambda m: errors.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
    pg.goto(BASE + '?notitle&gfx=high')
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipPick = true")
    pg.wait_for_timeout(5000)
    pg.screenshot(path=f'{out}/01_lobby.png')
    if city >= 0:
        pg.evaluate(f'focusGlobeOnCity(GLOBE_CITIES[{city}], false, true)')
    if mount:
        pg.evaluate(f'pickMount("{mount}", true)')
    pg.click('#launchOpenWorldBtn')
    pg.wait_for_timeout(1800)
    pg.screenshot(path=f'{out}/02_dive.png')
    for _ in range(60):
        if pg.evaluate('app.mode') == 'bossIntro':
            break
        pg.wait_for_timeout(500)
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{out}/03_intro.png')
    pg.mouse.click(640, 360)
    pg.wait_for_timeout(800)
    pg.keyboard.down('ArrowUp')
    t0 = time.time(); shot = 0
    pg.evaluate('window.__fr=0; (function f(){window.__fr++; requestAnimationFrame(f)})()')
    while time.time() - t0 < drive_s:
        el = time.time() - t0
        k = ['ArrowLeft', None, 'ArrowRight', None][int(el / 1.5) % 4]
        if k: pg.keyboard.down(k)
        if int(el) % 4 == 2:
            pg.keyboard.press('Space'); pg.keyboard.press('Space')
        pg.wait_for_timeout(700)
        if k: pg.keyboard.up(k)
        pg.screenshot(path=f'{out}/10_drive_{shot:02d}.png'); shot += 1
    fr = pg.evaluate('window.__fr')
    info = pg.evaluate('({mode: app.mode, hearts: app.hearts, kmh: Math.round(app.speed*3.6||0), tier: RenderFX.tier, hdr: RenderFX.hdr, fx: RenderFX.enabled, env: !!scene.environment, gl2: renderer.capabilities.isWebGL2})')
    pg.keyboard.up('ArrowUp')
    b.close()

print(json.dumps({'fps_headless': round(fr / drive_s, 1), 'state': info}, ensure_ascii=False))
seen = set()
for e in errors:
    if e not in seen:
        seen.add(e); print(e[:300])
