'''Checks for the review fixes of December 2026: interrupted ending offered again, Story reset on a
new game, shopfront ring grows outward for both windings, wall UVs run bottom to top over the strip.

Usage: python3 tools/qa/review_fixes.py   (server on 8080, or GLOBERUN_URL)
'''
import sys, os, json
from playwright.sync_api import sync_playwright
url=os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':844,'height':390})
    ctx.add_init_script("""localStorage.setItem('globerun_special_v1', JSON.stringify({done:{},finalBeaten:true,endingSeen:false,perks:{hearts:0,power:0}}));
      localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1}));
      localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));""")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)[:200]))
    pg.goto(url+'?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'",timeout=180000); pg.wait_for_timeout(2500)
    r={}
    r['resume_shown']=pg.evaluate("!!document.getElementById('endingResume') && !document.getElementById('endingResume').classList.contains('hidden')")
    r['inflate_out']=pg.evaluate("""()=>{ const sq=[{x:0,z:0},{x:10,z:0},{x:10,z:10},{x:0,z:10}]; const a=CityKit.inflate(sq,1), b=CityKit.inflate(sq.slice().reverse(),1);
       const outside=(o)=>o.every(p=>p.x<0||p.x>10||p.z<0||p.z>10); return [outside(a), outside(b)]; }""")
    r['uv']=pg.evaluate("""()=>{ const sh=new THREE.Shape(); sh.moveTo(0,0); sh.lineTo(10,0); sh.lineTo(10,10); sh.lineTo(0,10); const g=new THREE.ExtrudeGeometry(sh,{depth:6,bevelEnabled:false});
       wallUvFromHeight(g,6,true); const uv=g.attributes.uv, pos=g.attributes.position, side=g.groups.find(x=>x.materialIndex===1); let lo=9,hi=-9, top=null, bot=null;
       for(let i=side.start;i<side.start+side.count;i++){ const v=uv.getY(i); lo=Math.min(lo,v); hi=Math.max(hi,v); if(pos.getZ(i)>5.9) top=v; if(pos.getZ(i)<0.1) bot=v; } return [lo,hi,bot,top]; }""")
    # cloud payload story after a new game
    r['story_after_reset']=pg.evaluate("()=>{ Story._load(); Story.seenMap.ending=1; resetProgressForNewGame(); return JSON.stringify(Story.seenMap) + ' ' + localStorage.getItem(Story.KEY); }")
    pg.reload(); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'",timeout=180000); pg.wait_for_timeout(1500)
    # resume -> full chain starts
    pg.evaluate("SpecialStages.state.finalBeaten=true; SpecialStages.state.endingSeen=false; SpecialStages.save(); EndingResume.asked=false")
    pg.wait_for_timeout(800)
    pg.click('[data-er-go]'); pg.wait_for_timeout(800)
    r['after_go']=pg.evaluate("JSON.stringify({mode: app.mode, story: Story.active, scene: Story.scene})")
    # passport button
    pg.evaluate("Story.end && Story.end()"); pg.wait_for_timeout(300)
    a=json.loads(r['after_go'])
    checks={'resume_shown': r['resume_shown'], 'inflate_out': r['inflate_out']==[True,True],
      'wall_uv_up': r['uv'][2] < 0.01 and r['uv'][3] > 0.99, 'story_reset': r['story_after_reset'].startswith('{} '),
      'resume_plays_ending': a['mode']=='endingStory' and a['story'] and a['scene']=='ending'}
    print(json.dumps({'checks': checks, 'errors': errs[:3]}))
    bad=[k for k,v in checks.items() if not v]; print('FAIL:', bad, 'PASS', len(checks)-len(bad), '/', len(checks)); b.close()
