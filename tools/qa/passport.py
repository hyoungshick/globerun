#!/usr/bin/env python3
"""Checks for the passport update: records per difficulty, pace against the best run, trophies,
the passport (cities, monster album, trophies), the lobby city tip, the auto-flight option, the
start facing a landmark and the new tour after the ending.  Usage: passport.py [out_dir]"""
import json, math, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html?notitle')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/passport_qa'
os.makedirs(OUT, exist_ok=True)
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
MID = BASE + ("if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');"
              "localStorage.setItem('globerun_cleared_v7',JSON.stringify({'seoul-gwanghwamun':true,'busan-haeundae':true,'tokyo-minato':true}));"
              "localStorage.setItem('globerun_stars_v1',JSON.stringify({'seoul-gwanghwamun':3,'busan-haeundae':2,'tokyo-minato':1}));"
              "localStorage.setItem('globerun_boss_records_v7',JSON.stringify({'seoul-gwanghwamun__car':41.2,'seoul-gwanghwamun__bike__hard':47.9,'busan-haeundae__hippo__easy':39.5}));}")
checks, errors = {}, []


def page(p, init, w=844, h=390):
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': w, 'height': h})
    ctx.add_init_script(init)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    return b, pg


def ready(pg):
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.wait_for_timeout(800)


def to_chase(pg):
    pg.evaluate("window.__qaSkipFlow = true; launchDiveIntoCity()")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)


with sync_playwright() as p:
    b, pg = page(p, MID)
    ready(pg)
    # --- lobby tip
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES.find(c=>c.id==='seoul-gwanghwamun'), false, false)")
    pg.wait_for_timeout(600)
    tip = pg.evaluate("document.getElementById('lobbyCityTip').textContent")
    checks['lobby_tip'] = '신기전' in tip and '추천' in tip
    pg.screenshot(path=f'{OUT}/lobby.png')
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES.find(c=>c.id==='cairo-giza'), false, false)")
    checks['lobby_tip_sandstorm'] = '모래폭풍' in pg.evaluate("document.getElementById('lobbyCityTip').textContent")

    # --- records per difficulty
    keys = pg.evaluate("""(()=>{ const keep=app.activeCity; app.activeCity=GLOBE_CITIES[0]; app.mountId='car'; const out=[];
      ['easy','normal','hard'].forEach(m=>{ GameMode.state.id=m; out.push(currentStageKey()); }); GameMode.state.id='normal'; app.activeCity=keep; return out; })()""")
    checks['record_keys'] = keys == ['seoul-gwanghwamun__car__easy', 'seoul-gwanghwamun__car', 'seoul-gwanghwamun__car__hard']
    b2 = pg.evaluate("JSON.stringify(Passport.bests('seoul-gwanghwamun'))")
    bd = json.loads(b2)
    checks['bests_per_mode'] = bd.get('normal', {}).get('sec') == 41.2 and bd.get('hard', {}).get('mount') == 'bike' and 'easy' not in bd

    # --- passport: list, thumbnails, detail, trophies
    pg.evaluate("document.getElementById('worldTourProgressBtn').click()")
    pg.wait_for_timeout(500)
    checks['passport_opens'] = pg.evaluate("!document.getElementById('passportModal').classList.contains('hidden') && document.querySelectorAll('#passportModal .pp-card').length===15")
    checks['passport_done_cards'] = pg.evaluate("document.querySelectorAll('#passportModal .pp-card.done').length===3")
    pg.wait_for_function("document.querySelectorAll('#passportModal .pp-thumb.pic').length>=15", timeout=240000)
    checks['thumbs_drawn'] = True
    checks['unmet_named_hidden'] = pg.evaluate("[...document.querySelectorAll('#passportModal .pp-card:not(.done) .pp-mname')].every(e=>/아직|Not met/.test(e.textContent))")
    pg.screenshot(path=f'{OUT}/passport_list.png')
    pg.evaluate("document.querySelector('#passportModal [data-pp-city=\"seoul-gwanghwamun\"]').click()")
    pg.wait_for_timeout(2500)
    lit = pg.evaluate("""(()=>{ const c=document.querySelector('#passportModal [data-pp-view]'); if(!c||!c.width) return 0;
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=16) if(d[i]>0) n++; return n; })()""")
    checks['detail_model_drawn'] = lit > 200
    txt = pg.evaluate("document.querySelector('#passportModal .pp-info').textContent")
    checks['detail_info'] = all(s in txt for s in ['필살기', '도시 이벤트', '추천 탈것', '00:41.20', '00:47.90'])
    pg.screenshot(path=f'{OUT}/passport_detail.png')
    pg.evaluate("document.querySelector('#passportModal [data-pp-back]').click()"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#passportModal [data-pp-city=\"paris-eiffel\"]').click()"); pg.wait_for_timeout(1500)
    checks['locked_detail_hides_name'] = pg.evaluate("document.querySelector('#passportModal .pp-dname').textContent.includes('???') && !!document.querySelector('#passportModal .pp-lock')")
    pg.screenshot(path=f'{OUT}/passport_locked.png')
    pg.evaluate("document.querySelector('#passportModal [data-pp-tab=\"trophies\"]').click()"); pg.wait_for_timeout(400)
    checks['trophy_list'] = pg.evaluate("document.querySelectorAll('#passportModal .pp-tro').length===16")
    checks['trophy_state_awarded'] = pg.evaluate("Trophies.has('first') && Trophies.has('perfect')===false && !Trophies.has('half') && !document.querySelector('#trophyToast.on')")
    checks['secret_trophy_hidden'] = pg.evaluate("[...document.querySelectorAll('#passportModal .pp-tro b')].some(e=>e.textContent==='???')")
    pg.screenshot(path=f'{OUT}/passport_trophies.png')
    pg.evaluate("document.querySelector('#passportModal [data-pp-close]').click()")
    checks['passport_closes'] = pg.evaluate("document.getElementById('passportModal').classList.contains('hidden') && Passport._r===null")

    # --- cloud: trophies in the payload and merged as a union
    checks['cloud_trophies'] = pg.evaluate("""(()=>{ CloudSave.fb = CloudSave.fb || {}; CloudSave.fb.fsM = CloudSave.fb.fsM || { serverTimestamp: ()=>0 };
      const pay = CloudSave._payload(); Trophies.merge({ gp: 123, bogus: 1 });
      return !!pay.trophies && !!pay.trophies.first && Trophies.has('gp') && !Trophies.got.bogus; })()""")

    # --- a chase: pace, combo trophy, a win that stores the curve and awards trophies
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES.find(c=>c.id==='seoul-gwanghwamun'), false, false); app.mountId='car'")
    pg.evaluate("PaceBook._load(); PaceBook.book[currentStageKey()] = { hp: [1000,950,900,850,800,750,700,650,600,550,500,450,400,350,300,250,200,150,100,50,0], at: 1 }; PaceBook._save()")
    to_chase(pg)
    pg.wait_for_timeout(300)
    pg.evaluate("app.elapsedSec = 10; world.boss.hp = world.boss.maxHp * 0.3")
    pg.wait_for_timeout(500)
    checks['pace_ahead'] = pg.evaluate("(()=>{ const e=document.getElementById('hudPace'); return e.classList.contains('ahead') && /▲/.test(e.textContent); })()")
    pg.screenshot(path=f'{OUT}/hud_pace.png')
    pg.evaluate("world.boss.hp = world.boss.maxHp * 0.9")
    pg.wait_for_timeout(500)
    checks['pace_behind'] = pg.evaluate("document.getElementById('hudPace').classList.contains('behind')")
    pg.evaluate("for (let i=0;i<5;i++) RamCombo.onHit()")
    pg.wait_for_timeout(400)
    checks['combo_trophy_toast'] = pg.evaluate("Trophies.has('combo5') && !!document.querySelector('#trophyToast.on')")
    pg.screenshot(path=f'{OUT}/trophy_toast.png')
    pg.evaluate("app.records[currentStageKey()] = 999; app.damageTaken = 0; app.timeLeft = 2.5; app.superDashTimer = 1; world.boss.hp = 0; onBossBustedVictory()")
    pg.wait_for_function("app.mode==='stageClear'", timeout=90000)
    checks['pace_curve_saved'] = pg.evaluate("(()=>{ const e=PaceBook.book[currentStageKey()]; return !!e && e.at>1 && e.hp[e.hp.length-1]===0 && e.hp.length>=10; })()")
    checks['win_trophies'] = pg.evaluate("['perfect','maxfinish','clutch'].every(t=>Trophies.has(t)) && !Trophies.has('swift')")
    checks['replay_trophy_not_without_gain'] = pg.evaluate("!Trophies.has('better')")
    checks['replay_no_autofly_anyway'] = pg.evaluate("!AutoAdvance.target")
    b.close()

    # --- auto flight option on a new city win
    b, pg = page(p, MID)
    ready(pg)
    pg.evaluate("document.getElementById('optAutoFlyBtn').click()")
    checks['autofly_off_saved'] = pg.evaluate("app.autoFly===false && localStorage.getItem('globerun_autofly')==='0' && document.getElementById('optAutoFlyBtn').textContent==='OFF'")
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES.find(c=>c.id==='shanghai-bund'), false, false)")
    to_chase(pg)
    pg.evaluate("world.boss.hp = 0; onBossBustedVictory()")
    pg.wait_for_function("app.mode==='stageClear'", timeout=90000)
    pg.wait_for_timeout(1000)
    checks['autofly_off_no_flight'] = pg.evaluate("!AutoAdvance.target")
    b.close()

    # --- start facing the signature landmark
    b, pg = page(p, BASE)
    ready(pg)
    angs = {}
    for cid in ['paris-eiffel', 'london-westminster', 'sydney-harbour']:
        pg.evaluate("(c)=>{ app.activeCity=GLOBE_CITIES.find(x=>x.id===c); window.__qaSkipFlow=true; launchDiveIntoCity(); }", cid)
        pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
        a = pg.evaluate("""(()=>{ const s=(world.landmarkSpots||[]).find(x=>x.model)||(world.landmarkSpots||[])[0]; if(!s) return null;
          const e=world.startEdgeRef, lx=s.x-e.ax, lz=s.z-e.az; const hx=Math.sin(app.heading), hz=Math.cos(app.heading);
          return Math.acos(Math.max(-1,Math.min(1,(lx*hx+lz*hz)/Math.hypot(lx,lz))))*180/Math.PI; })()""")
        angs[cid] = a
        pg.screenshot(path=f'{OUT}/start_{cid}.png')
        pg.evaluate("returnToEarthGlobe()"); pg.wait_for_timeout(800)
    checks['start_faces_landmark'] = all(v is not None and v < 70 for v in angs.values())
    b.close()

    # --- the ending and the new tour after it
    FULL = ("if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');" + BASE +
                   "const ids=['seoul-gwanghwamun','busan-haeundae','tokyo-minato','shanghai-bund','paris-eiffel','london-westminster','nyc-manhattan','rome-colosseum','san-francisco-gg','singapore-marina','dubai-downtown','cairo-giza','cape-town','rio-copacabana','sydney-harbour'];"
                   "const cl={},st={};ids.forEach(i=>{cl[i]=true;st[i]=3;});"
                   "localStorage.setItem('globerun_cleared_v7',JSON.stringify(cl));localStorage.setItem('globerun_stars_v1',JSON.stringify(st));"
                   "localStorage.setItem('globerun_parts_v1',JSON.stringify({engine:3,body:2,ram:1,core:{car:2,bike:0,hippo:1,dino:0}}));"
                   "localStorage.setItem('globerun_special_v1',JSON.stringify({done:{},finalBeaten:true,perks:{hearts:1,power:1}}));}")
    b, pg = page(p, FULL)
    ready(pg)
    before = pg.evaluate("[Parts.earned(), Parts.spent(), Parts.balance()]")
    pg.evaluate("SpecialStages.state.finalBeaten=true; openGrandEndingCreditsModal(); app.mode='endingCredits'; showEndingThanks();")
    pg.wait_for_timeout(4200)
    checks['ending_has_no_choices'] = pg.evaluate("!document.querySelector('#endingThanks button')")
    pg.screenshot(path=f'{OUT}/ending.png')
    # Back on the globe the seen ending starts a new tour: records and trophies stay, the rest starts over
    pg.evaluate("app.records['seoul-gwanghwamun__car']=41.2; savePbRecords(); releaseEndingCredits(); SpecialStages.state.endingSeen=true; SpecialStages.save();")
    ready(pg); pg.wait_for_timeout(600)
    after = pg.evaluate("[countClearedWorldRegions(), Parts.lv('engine'), Parts.core('car'), Parts.earned(), SpecialStages.state.finalBeaten, app.records['seoul-gwanghwamun__car'], GameMode.state.picked]")
    checks['new_tour_after_ending'] = before[0] > 0 and after == [0, 0, 0, 0, False, 41.2, False]
    pg.evaluate("window.__qaSkipFlow=false; app.mode='globe'; document.getElementById('launchOpenWorldBtn').click()")
    pg.wait_for_timeout(700)
    checks['start_asks_difficulty'] = pg.evaluate("!document.getElementById('modeModal').classList.contains('hidden')")
    pg.screenshot(path=f'{OUT}/new_tour.png')
    pg.evaluate("GameMode.dismissPicker(); Passport.open()"); pg.wait_for_timeout(500)
    checks['passport_keeps_records'] = pg.evaluate("document.querySelector('[data-pp-city=\"seoul-gwanghwamun\"]').textContent.includes('41.2')")
    pg.screenshot(path=f'{OUT}/new_tour_passport.png')
    checks['trophies_survive_new_tour'] = pg.evaluate("Trophies.has('tour') && Trophies.has('allstars')")
    b.close()

print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
