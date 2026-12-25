"""Hit cost (JS) during a chase: rams the monster about 20 times with drawing turned off and
reports the frame time round each hit, forced layouts and the dent cost.

Usage: python3 tools/qa/hit_perf.py [city_id] [out.json]   (server on 8080, or GLOBERUN_URL)
"""
import sys, os, json
from playwright.sync_api import sync_playwright
url=os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html'); city=sys.argv[1] if len(sys.argv) > 1 else 'paris-eiffel'; out=sys.argv[2] if len(sys.argv) > 2 else '/tmp/hit_perf.json'
INIT = r"""
localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));
localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));
localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');
(function(){ const raf = window.requestAnimationFrame.bind(window); window.__ft = []; window.__rec = false;
  window.requestAnimationFrame = (cb) => raf((t) => { try { if (window.__MODE!=='norender' && renderer && !renderer.info.autoReset) renderer.info.reset(); } catch(e){} const s = performance.now(); cb(t);
    if (window.__rec) { let hp = -1, pr = -1; try { hp = world.boss ? world.boss.hp : -1; pr = renderer.info.render.calls * 1e7 + renderer.info.render.triangles; } catch(e){}
      window.__ft.push([s, performance.now() - s, hp, pr, (window.__mark||0)]); window.__mark = 0; } }); })();
"""
def wait_for(pg, expr, ms):
    try: pg.wait_for_function(expr, timeout=ms); return True
    except Exception: return False
def agg(prof):
    nodes={n['id']:n for n in prof['nodes']}; tot={}
    dt=(prof['endTime']-prof['startTime'])/max(1,len(prof['samples']))
    cnt={}
    for s in prof['samples']: cnt[s]=cnt.get(s,0)+1
    for nid,c in cnt.items():
        cf=nodes[nid]['callFrame']; k=f"{cf['functionName'] or '(anon)'}:{cf['lineNumber']+1}:{cf['url'].split('/')[-1][:14]}"
        tot[k]=tot.get(k,0)+c*dt/1000
    return tot, (prof['endTime']-prof['startTime'])/1e6
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
    ctx=b.new_context(viewport={'width':844,'height':390}); ctx.add_init_script(INIT)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)[:200]))
    pg.add_init_script("window.__MODE='"+os.environ.get('MODE','norender')+"'"); pg.goto(url+'?notitle'); wait_for(pg,"typeof app!=='undefined' && app.mode==='globe'",180000); pg.wait_for_timeout(1500)
    pg.evaluate("(id)=>{ app.activeCity = GLOBE_CITIES.find(c=>c.id===id); pickMount('car', false); launchDiveIntoCity(); }", city)
    wait_for(pg, "app.mode==='mountPick'", 240000); pg.wait_for_timeout(800)
    pg.click('#mpGo'); wait_for(pg, "app.phase==='cruise'", 30000); pg.wait_for_timeout(700)
    pg.click('#cruiseSkipBtn'); wait_for(pg, "app.mode==='bossIntro'", 30000)
    pg.evaluate('finishBossIntroAndStartChase()'); wait_for(pg, "app.phase==='chase'", 30000)
    pg.wait_for_timeout(2000)
    # no drawing: JS cost only, many frames
    pg.evaluate("""()=>{ app.timeLeft=999; if (window.__MODE==='norender') { renderer.render=()=>{}; if (RenderFX.composer) RenderFX.composer.render=()=>{}; } else { renderer.setPixelRatio(0.35); renderer.info.autoReset=false; } }""")
    pg.wait_for_timeout(1500)
    pg.evaluate('''()=>{ window.__T={}; const W=(obj,name,key)=>{ const f=obj[name]; if(typeof f!=='function') return; obj[name]=function(){ const s=performance.now(); try { return f.apply(this, arguments); } finally { const d=performance.now()-s; const r=__T[key]||(__T[key]=[0,0,0]); r[0]+=d; r[1]++; r[2]=Math.max(r[2],d); } }; };
      W(CrumpleEngine,'deformVehicle','crumple'); W(ImpactFeel,'ram','impactRam'); W(ComicHit,'show','comicShow'); W(ComicHit,'word','comicWord');
      ['spawnMetalDebris','spawnBurst','spawnGroundKick','addFloatingText'].forEach(n=>W(FXPool,n,n)); W(SfxBank,'play','sfx'); W(SoundStudio,'playHeavyMetalCrash','crashSnd');
      W(MountSkills,'gain','gain'); if (window.RamCombo) W(RamCombo,'onHit','combo'); W(window,'detachBossArmorPanelsForHp','armorPanels'); W(SparkFX,'burst','sparkBurst'); W(FeelFX,'vibrate','vibrate');
      if (typeof RamCombo!=='undefined') W(RamCombo,'onHit','combo'); if (typeof BossLife!=='undefined') { W(BossLife,'onHit','bossLifeHit'); } }''')
    cdp=ctx.new_cdp_session(pg); cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval',{'interval':200})
    res={}
    for phase in ['base','hits']:
        pg.evaluate("window.__ft=[]; window.__rec=true")
        cdp.send('Profiler.start')
        if phase=='base': pg.wait_for_timeout(12000)
        else:
            for i in range(20):
                pg.evaluate("""()=>{ const b=world.boss; if(!b) return; b.hp=Math.max(b.hp, b.maxHp*0.9); const s=Math.sin(b.yaw), c=Math.cos(b.yaw);
                  app.px=b.x-s*7; app.pz=b.z-c*7; app.heading=b.yaw; const v=(b.curSpd||18)+16; app.speed=v; PhysicsArena.vx=s*v; PhysicsArena.vz=c*v; window.__mark=1; }""")
                pg.wait_for_timeout(600)
        prof=cdp.send('Profiler.stop')['profile']
        tot,secs=agg(prof)
        ft=pg.evaluate("window.__rec=false; window.__ft")
        res[phase]={'tot':tot,'secs':secs,'ft':ft}
    res['T']=pg.evaluate('window.__T')
    json.dump({'res':res,'errs':errs}, open(out,'w'))
    b.close()

# --- summary and checks
import statistics as st
r = res
ft = r['hits']['ft']; durs = [f[1] for f in ft]
hit = [i for i in range(1, len(ft)) if ft[i][2] >= 0 and ft[i-1][2] >= 0 and ft[i][2] < ft[i-1][2] - 0.5]
win = sorted(max(durs[i-1:i+3]) for i in hit)
layout = r['hits']['tot'].get('get offsetWidth:0:', 0)
T = r['T']; cr = T.get('crumple', [0, 1, 0])
summary = {'hits': len(hit), 'hit_frame_median_ms': round(st.median(win), 1) if win else None, 'hit_frame_max_ms': round(max(win), 1) if win else None,
           'base_frame_median_ms': round(st.median([f[1] for f in r['base']['ft']]), 2), 'forced_layout_ms': round(layout, 1),
           'crumple_avg_ms': round(cr[0] / max(1, cr[1]), 1), 'errors': errs[:3]}
checks = {'enough_hits': len(hit) >= 5, 'no_forced_layout_on_hits': layout < 5, 'no_errors': not errs}
print(json.dumps({'summary': summary, 'checks': checks}))
