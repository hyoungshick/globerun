"""Records what a ram sounds like in the game, exactly and repeatably.

Plays one scripted ram with the clock, the camera and the audio in lockstep: the game's whole mix is rendered by an
OfflineAudioContext that is paused every 1/60 s for one game frame. Prints the level
of the hit in the whole range and in the range a phone speaker plays (220 Hz to 9 kHz), and writes the wav
(--frames: pictures from the player's camera too). Music is off. Compare a change with main this way, over a few
seeds: loudness meters on single sounds missed that crashes had become thinner in the finished mix.

Usage: python3 tools/qa/impact_record.py <port> <out dir> ram|super [--frames]     (SEED=11 CITY=nyc-manhattan)
"""
import sys, os, json, base64, wave
from playwright.sync_api import sync_playwright
port, out, kind = sys.argv[1], sys.argv[2], sys.argv[3]; frames = '--frames' in sys.argv; SEC = 4.0
city = os.environ.get('CITY', 'nyc-manhattan'); SETUP = os.environ.get('SETUP', ''); TAG = os.environ.get('TAG', ''); SEED = os.environ.get('SEED', '11')
os.makedirs(out, exist_ok=True)
INIT = """localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow=true; window.__qaSkipPick=true;
 const OAC=window.OfflineAudioContext; window.__armed=false;
 [AudioBufferSourceNode,OscillatorNode].forEach(C=>{ const st=C.prototype.start, sp=C.prototype.stop; C.prototype.start=function(...a){ if(!window.__armed && !(this.loop)) { this.__dead=true; return; } return st.apply(this,a); }; C.prototype.stop=function(...a){ if(this.__dead) return; return sp.apply(this,a); }; }); window.__SEC=%f;
 window.AudioContext=window.webkitAudioContext=function(){ const c=new OAC(2, Math.round(48000*__SEC), 48000); window.__ctx=c; c.resume0=c.resume.bind(c); c.resume=()=>Promise.resolve(); return c; };""" % SEC
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 844, 'height': 390}); logs = []
    pg.on('pageerror', lambda e: logs.append(str(e)[:200])); pg.add_init_script(INIT)
    pg.goto(f'http://127.0.0.1:{port}/index.html?notitle&gfx=medium'); pg.wait_for_load_state('load'); pg.wait_for_timeout(3000)
    pg.evaluate("(id)=>{ app.activeCity=GLOBE_CITIES.find(c=>c.id===id); pickMount('car',false); launchDiveIntoCity(); }", city)
    for _ in range(200):
        if pg.evaluate('app.mode') == 'bossIntro': break
        pg.wait_for_timeout(300)
    pg.evaluate('finishBossIntroAndStartChase()'); pg.wait_for_timeout(400)
    pg.evaluate("""()=>{ SoundStudio.unlock(); SoundStudio.sfxOn=true; SoundStudio.muted=false; }"""); pg.wait_for_timeout(2500)
    n = pg.evaluate("Object.keys(SfxBank.buffers).length")
    pg.evaluate("window.__SEED=%s; window.__BGM=%s" % (SEED, os.environ.get("BGM","0"))); pg.evaluate("""([kind])=>{ window.requestAnimationFrame=()=>0; let seed=__SEED; Math.random=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647; };
      let T=performance.now()+200; performance.now=()=>T; const r=RenderFX.render.bind(RenderFX); window.__frame=(draw)=>{ RenderFX.render=(dt)=>{ if(draw) r(dt); }; T+=1000/60; tick(T); };
      if (typeof LifeSound!=='undefined') for(let i=0;i<60;i++) LifeSound.ensure();
      app.phase='chase'; app.keys.up=true; app.invulnTimer=0; app.timeLeft=50; app.hearts=app.maxHearts; app.boostGauge=0; app.superDashTimer=app.hyperWarpTimer=app.boostTimer=0;
      SoundStudio.setBgmOn(!!window.__BGM); SoundStudio.playFemalePraise=()=>{}; SoundStudio.playMaleCommentary=()=>{}; HQVoice.say=()=>{};
      window.__bossHold=true; window.__go=false; window.__hitAt=-1; window.__n=0; window.__hp=world.boss.hp;
      window.__drive=()=>{ const b=world.boss, i=__n++; app.timeLeft=50; if(kind==='super'&&i===20){ app.superDashTimer=2; }
        world.aiCars.forEach(c=>{ if(Math.hypot(c.mesh.position.x-b.x,c.mesh.position.z-b.z)<45) c.t=(c.t+.5)%1; });
        if(__hitAt<0){ b.evadeTimer=0; b.uturnTimer=0; b.stunTimer=0; if(b.life){b.life.move=null;b.life.tele=0;b.life.lift=0;} b.curSpd=16; const d=Math.max(2,30-i*.42); const sp=kind==='super'?62:44;
          app.px=b.x-Math.sin(b.yaw+.35)*d; app.pz=b.z-Math.cos(b.yaw+.35)*d; app.heading=b.yaw+.35; app.speed=sp; PhysicsArena.vx=Math.sin(app.heading)*sp; PhysicsArena.vz=Math.cos(app.heading)*sp; PhysicsArena.impVx=PhysicsArena.impVz=0; if(i<30) PhysicsArena.bossHitCooldown=1; else if(i===30) PhysicsArena.bossHitCooldown=0; }
        const hp=b.hp; __frame(true&&window.__draw); if(__hitAt<0&&b.hp<hp) __hitAt=i; }; }""", [kind])
    if SETUP: pg.evaluate(SETUP)
    # settle camera
    pg.evaluate("()=>{ window.__draw=false; for(let i=0;i<40;i++){ __n=0; __drive(); } __n=0; __hitAt=-1; }")
    N = int(SEC * 60) - 6
    pg.evaluate("""(N)=>{ window.__wait={}; window.__k=0; const c=__ctx; for(let k=0;k<N;k++) c.suspend((k+1)/60).then(()=>{ window.__at=k; window.__wait.r&&window.__wait.r(k); window.__held=true; });
       window.__run=(k)=>new Promise(res=>{ if(__held&&__at>=k) return res(k); __wait.r=res; }); window.__held=false; window.__rendered=c.startRendering(); }""", N)
    pg.evaluate("window.__armed=true; window.__draw=%s" % ('true' if frames else 'false'))
    for k in range(N):
        pg.evaluate("async(k)=>{ await __run(k); __held=false; __drive(); }", k)
        if frames and k % 2 == 0: pg.screenshot(path=f'{out}/{k // 2:04d}.jpg', type='jpeg', quality=88)
        pg.evaluate("()=>{ __ctx.resume0(); }")
    d = pg.evaluate("""async()=>{ const a=await __rendered; const L=a.getChannelData(0),R=a.getChannelData(1), i=new Float32Array(L.length*2); for(let k=0;k<L.length;k++){i[2*k]=L[k];i[2*k+1]=R[k];} const u=new Uint8Array(i.buffer); let s=''; for(let k=0;k<u.length;k+=32768) s+=String.fromCharCode.apply(null,u.subarray(k,k+32768)); return btoa(s); }""")
    raw = base64.b64decode(d)
    info = pg.evaluate("({hitAt:__hitAt, dmg:__hp-world.boss.hp, hearts:app.hearts, mode:app.mode})"); info.update(samples=n, errors=logs[:3])
    b.close()
import numpy as np
from scipy.signal import butter, sosfilt
x = np.frombuffer(raw, np.float32).reshape(-1, 2); h = int((info['hitAt'] + 1) / 60 * 48000)
with wave.open(f'{out}/{kind}{TAG}.wav', 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
m = x.mean(1); ph = sosfilt(butter(4, [220, 9000], 'band', fs=48000, output='sos'), m)
db = lambda y, a, c: round(float(20 * np.log10(np.sqrt((y[h + int(a * 48000):h + int(c * 48000)] ** 2).mean()) + 1e-9)), 1)
W = [(0, .03), (.03, .1), (.1, .25), (.25, .5), (.5, 1)]
info.update(full=[db(m, *w) for w in W], phone=[db(ph, *w) for w in W])
checks = {'hit_landed': info['hitAt'] >= 0, 'phone_punch': max(info['phone'][:2]) > -12, 'it_decays': info['phone'][4] < max(info['phone'][:2]) - 2.5, 'no_errors': not info['errors']}
print(json.dumps({'info': info, 'checks': checks})); print('FAIL:', [k for k, v in checks.items() if not v], 'PASS', sum(checks.values()), '/', len(checks))
