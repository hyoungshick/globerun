"""The Titan's moves before it changes, played through the real game loop in a phone-sized page:
it hops between attacks, the frost beam warns and then sweeps from the racer's right to their left
on screen, and the leap lands on a racer who stays put.
Usage: duel_moves.py [out_dir]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/duel_moves'
os.makedirs(OUT, exist_ok=True)
URL=os.environ.get('GLOBERUN_URL','http://127.0.0.1:8080/index.html')+'?notitle'
checks={}
GL=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'sea_run.py')).read()
BASE=eval('('+src.split('BASE = (')[1].split('checks, errors')[0].strip())
errors=[]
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
    P('in duel')
    pg.evaluate("""window.requestAnimationFrame=()=>0; window.__R=RenderFX.render.bind(RenderFX); RenderFX.render=()=>{}; window.__simNow=performance.now()+1000;
      window.stepT=(ms)=>{window.__simNow+=ms; tick(window.__simNow);}; window.drawNow=()=>{RenderFX.render=window.__R; stepT(16.7); RenderFX.render=()=>{};};""")
    for _ in range(60): pg.evaluate("stepT(16.7)")
    hop=json.loads(pg.evaluate("""(()=>{const F=FinalDuel;let n=0,maxY=0,was=false;const pick=F._pickAttack;F._pickAttack=()=> 'charge';
      for(let i=0;i<60*12;i++){F.gap=9; app.hearts=9; stepT(16.7); if(F.hop&&!was)n++; was=!!F.hop; maxY=Math.max(maxY,F.jumpY||0);}
      F._pickAttack=pick; return JSON.stringify({n,maxY:+maxY.toFixed(2),state:F.state});})()"""))
    P('hops in 12s', hop)
    checks['titan_hops_often']=hop['n']>=4 and hop['maxY']>3
    # mid-hop picture
    pg.evaluate("(()=>{const F=FinalDuel;for(let i=0;i<400;i++){F.gap=9;stepT(16.7); if(F.hop && F.jumpY>3) break;}})()")
    pg.evaluate("drawNow()"); pg.screenshot(path=OUT+'/hop.png')
    setup="(()=>{const F=FinalDuel,b=F.b; F.gap=99; F.hop=null; F.jumpY=0; F.state='stalk'; app.speed=0; app.px=b.x+Math.sin(b.yaw)*45; app.pz=b.z+Math.cos(b.yaw)*45; app.heading=Math.atan2(b.x-app.px,b.z-app.pz); F._startAttack('%s',b,45);})()"
    # the racer parked 45 m in front of the Titan, the camera settled behind it
    pg.evaluate("(()=>{const F=FinalDuel,b=F.b; F.gap=99; F.hop=null; F.hopCd=99; F.state='stalk'; app.speed=0; app.px=b.x+Math.sin(b.yaw)*45; app.pz=b.z+Math.cos(b.yaw)*45; app.heading=Math.atan2(b.x-app.px,b.z-app.pz); for(let i=0;i<150;i++){F.gap=99;F.hopCd=99;app.hearts=9;app.speed=0;stepT(16.7);} F._startAttack('beam',b,45);})()")
    for _ in range(50): pg.evaluate("app.hearts=9; app.speed=0; stepT(16.7)")
    pg.evaluate("drawNow()"); pg.screenshot(path=OUT+'/beam_warn.png')
    track=json.loads(pg.evaluate("""(()=>{const F=FinalDuel,b=F.b,out=[];for(let i=0;i<400;i++){app.hearts=9; app.invulnTimer=9; app.speed=0; stepT(16.7);   // held still: this is about the way the beam turns, not its hit
      if(F.state==='beam'){
        // where the beam's point 30 m out sits for the racer looking at the Titan: + is their right
        const px=b.x+Math.sin(F.beamYaw)*30, pz=b.z+Math.cos(F.beamYaw)*30, fx=b.x-app.px, fz=b.z-app.pz, fl=Math.hypot(fx,fz);
        out.push(+(((px-app.px)*(-fz/fl)+(pz-app.pz)*(fx/fl))/30).toFixed(2)); if(out.length===50) {RenderFX.render=window.__R;}}
      else if(out.length) break; if(out.length===51) break;} return JSON.stringify(out);})()"""))
    pg.screenshot(path=OUT+'/beam_fire.png'); pg.evaluate("RenderFX.render=()=>{}")
    P('beam screen x', track[:3], '...', track[-3:], len(track))
    checks['beam_sweeps_right_to_left_for_the_racer']=len(track)>20 and track[0]>0.2 and all(track[i+1]<=track[i]+1e-6 for i in range(len(track)-1)) and track[-1]<track[0]-0.5
    for _ in range(200): pg.evaluate("app.hearts=9; app.invulnTimer=0; stepT(16.7)")
    pg.evaluate(setup%'leap')
    for _ in range(30): pg.evaluate("stepT(16.7)")
    pg.evaluate("drawNow()"); pg.screenshot(path=OUT+'/leap_crouch.png')
    for _ in range(50): pg.evaluate("app.speed=0; stepT(16.7)")
    P('air', pg.evaluate("JSON.stringify({s:FinalDuel.state,y:FinalDuel.jumpY})"))
    pg.evaluate("drawNow()"); pg.screenshot(path=OUT+'/leap_air.png')
    h0=pg.evaluate("app.hearts")
    for _ in range(60): pg.evaluate("app.speed=0; stepT(16.7)")
    land=json.loads(pg.evaluate("JSON.stringify({h:app.hearts})"))
    checks['leap_lands_on_a_still_racer']=land['h']<h0
    P('land', h0, pg.evaluate("JSON.stringify({s:FinalDuel.state,y:FinalDuel.jumpY,h:app.hearts,mark:FinalDuel.leapMark.visible})"))
    b.close()
checks['no_page_errors']=not errors
print(json.dumps(checks,indent=1),'errors',errors)
sys.exit(0 if all(checks.values()) else 1)
