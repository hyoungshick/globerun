"""Real Chromium regression: repeated garage mount selections must not leak GPU buffers.

Run against a local build (GLOBERUN_URL defaults to localhost:8080/index.html).
Use `phone` for the mobile landscape viewport (default: desktop).
The seeded, fully upgraded garage exercises every shared slot and mount core.
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
PHONE = len(sys.argv) > 1 and sys.argv[1] == 'phone'
INIT = """
localStorage.setItem('globerun_training_v1', '1');
localStorage.setItem('globerun_coach_v1', '1');
localStorage.setItem('globerun_stars_v1', JSON.stringify({'carry-tour': 60}));
localStorage.setItem('globerun_parts_v1', JSON.stringify({engine:3,body:3,ram:3,core:{car:2,bike:2,hippo:2,dino:2}}));
"""

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = browser.new_context(viewport={'width':844,'height':390} if PHONE else {'width':1280,'height':800},
                              is_mobile=PHONE, has_touch=PHONE, device_scale_factor=1)
    ctx.add_init_script(INIT)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(BASE + '?notitle')
    page.wait_for_function("typeof app!=='undefined' && app.mode==='globe' && TabLock.id", timeout=120000)
    # Wait for boot-time sculpt loads (or their 15 s fallback deadlines) so
    # a late GLB is not mistaken for a leaked kit in a full-assets checkout.
    page.evaluate("""async()=>{await Promise.race([Promise.all(Object.values(MonsterModelVault.pending)),
        new Promise(resolve=>setTimeout(resolve,16000))]);}""")
    page.locator('#garageBtn').click()
    page.wait_for_function('StarShop._r && StarShop._obj && StarShop._r.info.memory.geometries>0', timeout=60000)
    samples = []
    for _ in range(4):
        for mount in ('car','bike','hippo','dino'):
            page.locator(f'#shopMountRow [data-m={mount}]').click(timeout=30000)
            # Paint each replacement so its resources have actually reached WebGL.
            page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        samples.append(page.evaluate('({geom:StarShop._r.info.memory.geometries,tex:StarShop._r.info.memory.textures,programs:StarShop._r.info.programs.length})'))
        print('round', len(samples), samples[-1], flush=True)
    print(json.dumps({'memory':samples,'errors':errors}), flush=True)
    assert not errors
    # Once every ride has been uploaded, another complete cycle must not keep
    # allocating new kit buffers. A small allowance covers asynchronous models.
    assert samples[-1]['geom'] <= samples[0]['geom'] + 6, samples
    browser.close()
