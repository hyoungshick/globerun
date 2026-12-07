import os
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
import json
from playwright.sync_api import sync_playwright
JS = r"""
async () => {
  const S = SoundStudio; S.unlock();
  await new Promise(r => setTimeout(r, 2500));
  const an = S.ctx.createAnalyser(); an.fftSize = 32768; S.masterGain.connect(an);
  const mu = S.ctx.createAnalyser(); mu.fftSize = 32768; S.musicBus.connect(mu);
  const buf = new Float32Array(32768);
  const meas = async (node, ms) => { let pk = 0, ss = 0, n = 0; const t0 = performance.now();
    while (performance.now() - t0 < ms) { node.getFloatTimeDomainData(buf); for (const v of buf) { pk = Math.max(pk, Math.abs(v)); ss += v*v; n++; } await new Promise(r => setTimeout(r, 300)); }
    return { peakDb: +(20*Math.log10(pk+1e-9)).toFixed(1), rmsDb: +(10*Math.log10(ss/n+1e-12)).toFixed(1) }; };
  const out = { ctx: S.ctx.state, samples: Object.keys(SfxBank.buffers).length, routed: !!(S.audioEl && S.audioEl.__mixRouted) };
  S.switchBgmMode('combat'); S._ensureBgmPlaying();
  await new Promise(r => setTimeout(r, 1200));
  out.bgmPaused = S.audioEl.paused; out.music = await meas(mu, 1500); out.masterWithMusic = await meas(an, 1000);
  S.setBgmOn(false); await new Promise(r => setTimeout(r, 400));
  const ev = { crash: () => S.playHeavyMetalCrash(1.4, false), shatter: () => S.playCatastrophicBossShatter(), damage: () => S.playDamageHit(),
    ui: () => S.playUiTick(), pickup: () => S.playItemPickup('boost'), sonic: () => S.playSuperBoostSonicBoom('car'), laser: () => S.playBossWeaponFireSFX(),
    lightProp: () => S.playCollisionImpact(0.4, 'prop') };
  for (const k of Object.keys(ev)) { ev[k](); out[k] = await meas(an, 700); await new Promise(r => setTimeout(r, 300)); }
  // stacked worst case: 4 crashes + shatter in 100 ms
  for (let i = 0; i < 4; i++) { S._lastCrashT = undefined; S.playHeavyMetalCrash(1.8, false); await new Promise(r => setTimeout(r, 25)); }
  S.playCatastrophicBossShatter(); out.stack = await meas(an, 900);
  return out;
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(); logs=[]
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(3000)
    pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true")
    pg.mouse.click(5, 5)
    print(json.dumps(pg.evaluate(JS), indent=0))
    print(logs[:5]); b.close()
