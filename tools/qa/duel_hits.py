"""What each blow of the final boss does to the ride, through the real game loop in a phone-sized page: from full
health no single blow, a leap included, ends the run on any difficulty or ride, and each blow throws the ride its
own way. Usage: duel_hits.py [out_dir]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/duel_hits'
os.makedirs(OUT, exist_ok=True)
URL=os.environ.get('GLOBERUN_URL','http://127.0.0.1:8080/index.html')+'?notitle'
checks={}; errors=[]
GL=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'sea_run.py')).read()
BASE=eval('('+src.split('BASE = (')[1].split('checks, errors')[0].strip())
def P(*a): print(*a, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(args=GL)
    ctx=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True)
    ctx.add_init_script(BASE)
    pg=ctx.new_page(); pg.on('pageerror',lambda e: errors.append(str(e)[:300]))
    pg.goto(URL); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'",timeout=180000)
    pg.evaluate("Story._load(); Story.seenMap = {opening:1, final:1}; GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true); window.__qaSkipFlow = true; app.activeCity = FINAL_CITY; pickMount('car', false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'",timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' && world.boss && FinalDuel.b",timeout=90000)
    pg.evaluate("""window.requestAnimationFrame=()=>0; window.__R=RenderFX.render.bind(RenderFX); RenderFX.render=()=>{}; window.__simNow=performance.now()+1000;
      window.stepT=(ms)=>{window.__simNow+=ms; tick(window.__simNow);}; window.drawNow=()=>{RenderFX.render=window.__R; stepT(16.7); RenderFX.render=()=>{};};
      FinalDuel._pickAttack=()=>'charge';
      // the racer 40 m in front of the Titan, looking at it, rested
      window.place=(d,v)=>{const F=FinalDuel,b=F.b; F._clearHazards(); F._cancelAttack(); b.x=F.cx; b.z=F.cz; b.yaw=0; b.stunTimer=0; F.vx=F.vz=0; F.gap=99; F.hop=null; F.hopCd=99; F.state='stalk'; F.jumpY=0;
        app.px=b.x; app.pz=b.z+(d||40); app.py=0; app.heading=Math.PI; app.camYaw=Math.PI; app.speed=v||0; app.hearts=app.maxHearts; app.invulnTimer=0; app.timeLeft=60; PhysicsArena.impVx=PhysicsArena.impVz=0; PhysicsArena.vx=PhysicsArena.vz=0; PhysicsArena.vy=0; PhysicsArena.grounded=true; PhysicsArena.wallX=null; MonsterKit.slowT=MonsterKit.spinT=0; app.superDashTimer=0;};
      // runs an attack until it lands or 5 s pass, then 1.2 s more
      window.run=(start,shoot)=>{const F=FinalDuel; start(F,F.b); const h0=app.hearts; let i=0; for(;i<300&&app.hearts===h0&&app.mode==='driving';i++){F.gap=99;F.hopCd=99;stepT(16.7);} 
        const at={x:app.px,z:app.pz}; let maxY=0,spin=0,frost=0,press=0,hits=1,h=app.hearts; const loss=h0-h;
        window.__at=at; return {loss,max:app.maxHearts,left:h,frames:i,mode:app.mode};};
      window.after=(n)=>{let maxY=0,spin=0,frost=0,press=0,more=0,h=app.hearts;for(let i=0;i<n;i++){FinalDuel.gap=99;FinalDuel.hopCd=99;stepT(16.7);maxY=Math.max(maxY,app.py);spin=Math.max(spin,Math.abs(MonsterKit.spinYaw));frost=Math.max(frost,FinalDuel.frostT||0);press=Math.max(press,PhysicsArena.squash);more+=Math.max(0,h-app.hearts);h=app.hearts;}
        return {maxY:+maxY.toFixed(1),spin:+spin.toFixed(1),frost:+frost.toFixed(1),press:+press.toFixed(2),more,thrown:+Math.hypot(app.px-__at.x,app.pz-__at.z).toFixed(1),dx:+(app.px-__at.x).toFixed(1),dz:+(app.pz-__at.z).toFixed(1),mode:app.mode};}; 0""")
    A={'leap':"place(40); run((F,b)=>F._startAttack('leap',b,40))",
       'charge':"place(34); run((F,b)=>{F.lastAtk='';F._startLunge(b,0.6);F.chain=1;})",
       'beam':"place(40); run((F,b)=>F._startAttack('beam',b,40))",
       'spikes':"place(40); run((F,b)=>F._zone(app.px,app.pz,4.4,0.8,false))",
       'icicle':"place(40); run((F,b)=>F._zone(app.px,app.pz,5.2,0.9,true))"}
    got={}
    for k,js in A.items():
        r=pg.evaluate(js); 
        for i,n in enumerate([2,8,16]):
            pg.evaluate(f"after({n}); drawNow()"); pg.screenshot(path=f'{OUT}/{k}_{i}.png')
        pg.evaluate(js); got[k]={**r,**pg.evaluate("after(66)")}; P(k,got[k])
    checks['a_leap_flattens_and_throws_clear']=got['leap']['press']>0.3 and got['leap']['thrown']>8 and got['leap']['spin']>3
    checks['a_charge_carries_you_with_it']=got['charge']['dz']>5 and got['charge']['spin']>3
    checks['the_beam_freezes_and_sweeps_aside']=got['beam']['frost']>1 and abs(got['beam']['dx'])>4
    checks['spikes_toss_up']=got['spikes']['maxY']>1.2
    checks['an_icicle_hammers_down']=got['icicle']['press']>0.3 and got['icicle']['maxY']<0.5
    checks['one_blow_counts_once']=all(v['more']==0 for v in got.values())
    table={}
    for mode in ['easy','normal','hard']:
        for m in ['car','bike','hippo','dino']:
            r=pg.evaluate("""([mode,m])=>{GameMode.state.id=mode; app.mountId=m; Object.keys(mountMeshes).forEach(k=>{if(mountMeshes[k])mountMeshes[k].visible=k===m;}); app.maxHearts=GameMode.hearts(MOUNTS[m].maxHearts,app.activeCity); place(40); return run((F,b)=>F._startAttack('leap',b,40));}""",[mode,m])
            table[mode+' '+m]=r; P(mode,m,'hearts',r['max'],'one leap costs',r['loss'],'left',r['left'])
    checks['one_leap_never_ends_a_full_run']=all(r['loss']>0 and r['left']>0 and r['mode']=='driving' for r in table.values())
    b.close()
checks['no_page_errors']=not errors
print(json.dumps({'checks':checks,'errors':errors}))
sys.exit(0 if all(checks.values()) else 1)
