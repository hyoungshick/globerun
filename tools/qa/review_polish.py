#!/usr/bin/env python3
"""Checks for the review follow-ups: progress survives the ending, conquered cities can be
replayed, the first conquest gift, the softer second city, loss tips, the parts merge and the
graphics failure screen.  Usage: review_polish.py [out_dir]"""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html?notitle')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/review_polish'
os.makedirs(OUT, exist_ok=True)
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
checks, errors = {}, []


def page(p, init, args=GL):
    b = p.chromium.launch(args=args)
    ctx = b.new_context(viewport={'width': 844, 'height': 390})
    ctx.add_init_script(init)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    return b, pg


def ready(pg):
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.wait_for_timeout(800)


with sync_playwright() as p:
    # --- 1. tour finished: credits keep everything, replay and the final chip
    ALL = BASE + ("if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');"
                  "const ids=['seoul-gwanghwamun','busan-haeundae','tokyo-minato','shanghai-bund','paris-eiffel','london-westminster','nyc-manhattan','rome-colosseum','san-francisco-gg','singapore-marina','dubai-downtown','cairo-giza','cape-town','rio-copacabana','sydney-harbour'];"
                  "const cl={},st={};ids.forEach(i=>{cl[i]=true;st[i]=2;});"
                  "localStorage.setItem('globerun_cleared_v7',JSON.stringify(cl));localStorage.setItem('globerun_stars_v1',JSON.stringify(st));"
                  "localStorage.setItem('globerun_parts_v1',JSON.stringify({engine:2,body:1,ram:0,core:{car:1,bike:0,hippo:0,dino:0}}));"
                  "localStorage.setItem('globerun_special_v1',JSON.stringify({done:{'bonus-rings':true,'bonus-grandprix':true,'bonus-escape':true},finalBeaten:false,perks:{hearts:0,power:0}}));}")
    b, pg = page(p, ALL)
    ready(pg)
    key = pg.evaluate("SpecialStages.KEY")
    pg.evaluate("(k)=>{ const s=SpecialStages.state; ['bonus-rings','bonus-grandprix','bonus-escape'].concat(SpecialStages.BONUSES.map(b=>b.city.id)).forEach(i=>s.done[i]=true); SpecialStages.save(); }", key)
    checks['final_pending_default'] = pg.evaluate("returnToEarthGlobe(), app.activeCity && app.activeCity.isFinal === true")
    checks['final_chip_shown'] = pg.evaluate("renderCityChips(), !!document.querySelector('.city-chip.chip-final')")
    # no credits button before the final is beaten
    pg.evaluate("document.getElementById('worldTourProgressBtn').click()"); pg.wait_for_timeout(400)
    checks['no_credits_before_final'] = pg.evaluate("![...document.querySelectorAll('.cq-close')].some(b=>/크레딧|credits/i.test(b.textContent))")
    pg.evaluate("document.querySelectorAll('.cq-close').forEach(()=>{}); const m=[...document.querySelectorAll('[data-cq-list]')][0]; if(m) m.closest('div[id]').classList.add('hidden')")
    # a conquered city can be picked by hand and is launched instead of the final
    pg.evaluate("document.querySelector('.city-chip[data-city-id=\"seoul-gwanghwamun\"]').click()"); pg.wait_for_timeout(500)
    checks['replay_pick'] = pg.evaluate("app.activeCity.id==='seoul-gwanghwamun' && app._replayPick==='seoul-gwanghwamun'")
    checks['replay_step_is_last'] = pg.evaluate("stageStepFor(app.activeCity)===14 && stageStepFor(FINAL_CITY)===15")
    pg.evaluate("document.querySelector('.city-chip.chip-final').click()"); pg.wait_for_timeout(400)
    checks['final_chip_selects_final'] = pg.evaluate("app.activeCity.isFinal===true")
    # the final is beaten: the ending card keeps everything
    pg.evaluate("SpecialStages.state.finalBeaten=true; SpecialStages.save(); openGrandEndingCreditsModal(); app.mode='endingCredits'; showEndingThanks();")
    pg.wait_for_timeout(4200)
    pg.screenshot(path=f'{OUT}/ending.png')
    checks['ending_keeps_progress'] = pg.evaluate("countClearedWorldRegions()===15 && Parts.lv('engine')===2 && Parts.core('car')===1 && Object.keys(JSON.parse(localStorage.getItem('globerun_cleared_v7'))).length>=15")
    checks['ending_two_choices'] = pg.evaluate("!!document.getElementById('endTitleBtn') && !!document.getElementById('endNewBtn')")
    pg.evaluate("document.getElementById('endNewBtn').click()"); pg.wait_for_timeout(300)
    checks['new_tour_needs_second_tap'] = pg.evaluate("countClearedWorldRegions()===15 && /한 번 더|again/i.test(document.getElementById('endNewBtn').textContent)")
    pg.evaluate("document.getElementById('endNewBtn').click()"); pg.wait_for_timeout(400)
    checks['new_tour_resets'] = pg.evaluate("countClearedWorldRegions()===0 && Parts.lv('engine')===0")
    b.close()

    # --- 2. mid tour: replay, softer second city, tips, merge
    MID = BASE + ("if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');"
                  "localStorage.setItem('globerun_cleared_v7',JSON.stringify({'seoul-gwanghwamun':true,'busan-haeundae':true}));"
                  "localStorage.setItem('globerun_stars_v1',JSON.stringify({'seoul-gwanghwamun':1,'busan-haeundae':1}));}")
    b, pg = page(p, MID)
    ready(pg)
    pg.evaluate("document.querySelector('.city-chip[data-city-id=\"seoul-gwanghwamun\"]').click()"); pg.wait_for_timeout(500)
    checks['conquered_city_selectable'] = pg.evaluate("app.activeCity.id==='seoul-gwanghwamun'")
    checks['replay_step_mid'] = pg.evaluate("stageStepFor(app.activeCity)===1 && stageStepFor(GLOBE_CITIES.find(c=>c.id==='tokyo-minato'))===2")
    # replay the conquered city for real: stars go up, the tour count does not, no automatic flight
    pg.evaluate("window.__qaSkipFlow = true; launchDiveIntoCity()")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    checks['replay_runs_at_last_step'] = pg.evaluate("app.currentStageStep===1 && app.activeCity.id==='seoul-gwanghwamun'")
    pg.evaluate("app.damageTaken = 0; world.boss.hp = 0; onBossBustedVictory()")
    pg.wait_for_function("app.mode==='stageClear'", timeout=90000)
    pg.wait_for_timeout(1000)
    pg.screenshot(path=f'{OUT}/replay_win.png')
    checks['replay_raises_stars'] = pg.evaluate("app.cityStars['seoul-gwanghwamun']===3 && countClearedWorldRegions()===2")
    checks['replay_no_auto_flight'] = pg.evaluate("!AutoAdvance.target && !app.cityStars['gift-first']")
    pg.evaluate("app.telemetry={boostsUsed:0}; ResultBrief.show('time')")
    checks['loss_tip_on_card'] = pg.evaluate("(()=>{ const t=document.querySelector('#resDebrief [data-db-tip]'); return !!t && !t.classList.contains('hidden') && t.textContent.length>10; })()")
    pg.screenshot(path=f'{OUT}/loss_tip.png')
    hp = pg.evaluate("(()=>{ app.activeCity=GLOBE_CITIES[0]; return [0,1,2,3].map(s=>+FirstRun.soften(StageDifficulty.forStep(s)).bossHpMult.toFixed(3)); })()")
    checks['second_city_step_smaller'] = hp[0] < hp[1] < hp[2] < hp[3] and (hp[1] - hp[0]) / hp[0] < 0.22 and abs(hp[3] - 0.999) < 0.02
    tr = pg.evaluate("(()=>{ app.activeCity=GLOBE_CITIES[0]; return [0,1,2,3].map(s=>FirstRun.soften(StageDifficulty.forStep(s)).trafficUrban); })()")
    checks['traffic_grows_gently'] = tr[0] <= tr[1] <= tr[2] <= tr[3] and tr[1] - tr[0] <= 3
    tips = pg.evaluate("""(()=>{ app.activeCity=GLOBE_CITIES[2]; app.mountId='car'; RetryCushion.streak[app.activeCity.id]=1; const out=[];
      app.telemetry={boostsUsed:0}; out.push(ResultBrief.tip('time',50));
      app.telemetry={boostsUsed:3,trafficHits:4,monsterHits:1}; out.push(ResultBrief.tip('wreck',50));
      app.telemetry={boostsUsed:3,trafficHits:1,monsterHits:4}; out.push(ResultBrief.tip('wreck',50));
      app.telemetry={boostsUsed:3,cleanHits:9}; out.push(ResultBrief.tip('time',8));
      app.telemetry={boostsUsed:3,cleanHits:1}; out.push(ResultBrief.tip('time',60));
      RetryCushion.streak[app.activeCity.id]=3; app.telemetry={boostsUsed:3,cleanHits:9}; out.push(ResultBrief.tip('time',60));
      RetryCushion.streak[app.activeCity.id]=0; return out; })()""")
    checks['tips_differ_by_cause'] = len(set(tips)) == 6 and all(tips)
    checks['tip_no_dash'] = '대시' in tips[0]
    checks['tip_third_loss_offers_easy'] = '쉬움' in tips[5]
    merged = pg.evaluate("""(()=>{ app.cityStars={'seoul-gwanghwamun':1,'busan-haeundae':1}; Parts.state={engine:1,body:0,ram:0,core:{car:0,bike:0,hippo:0,dino:0}};
      Parts.merge({engine:0,body:1,ram:0,core:{}}); const before=Parts.spent(); const back=Parts.reconcile(); return [before, back, Parts.spent(), Parts.earned()]; })()""")
    checks['merge_cannot_overspend'] = merged[0] == 4 and merged[1] == 1 and merged[2] <= merged[3]
    checks['reconcile_leaves_valid_alone'] = pg.evaluate("(()=>{ app.cityStars={'a':3,'b':3}; Parts.state={engine:1,body:1,ram:0,core:{car:0,bike:0,hippo:0,dino:0}}; return Parts.reconcile()===0 && Parts.lv('engine')===1 && Parts.lv('body')===1; })()")
    b.close()

    # --- 3. the first conquest: gift stars, no automatic flight
    b, pg = page(p, BASE)
    ready(pg)
    pg.evaluate("app.activeCity = GLOBE_CITIES[0]; window.__qaSkipFlow = true; launchDiveIntoCity()")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    checks['second_chance_first_city'] = pg.evaluate("FirstRun.standOk()")
    pg.evaluate("world.boss.hp = 0; onBossBustedVictory()")
    pg.wait_for_function("app.mode==='stageClear'", timeout=90000)
    pg.wait_for_timeout(1200)
    pg.screenshot(path=f'{OUT}/first_win.png')
    checks['first_gift_stars'] = pg.evaluate("app.cityStars['gift-first']===2 && Parts.balance()>=2")
    checks['first_win_no_auto_flight'] = pg.evaluate("!AutoAdvance.target")
    checks['first_win_garage_button'] = pg.evaluate("!document.getElementById('posterGarageBtn').classList.contains('hidden')")
    checks['first_win_gift_line'] = pg.evaluate("!!document.querySelector('#firstConquest .fc-gift')")
    b.close()

    # --- 4. graphics cannot start: an explanation, not a dead title screen
    b, pg = page(p, BASE, args=['--disable-gpu', '--disable-software-rasterizer', '--disable-gpu-compositing'])
    pg.goto(URL.replace('?notitle', ''))
    pg.wait_for_timeout(6000)
    checks['gfx_failure_screen'] = pg.evaluate("(()=>{ const c=document.createElement('canvas'); const ok=!!(c.getContext('webgl')||c.getContext('experimental-webgl')); const el=document.getElementById('gfxTrouble'); return ok ? 'webgl-available' : !!(el && el.classList.contains('on') && el.querySelector('.gt-btn')); })()")
    pg.screenshot(path=f'{OUT}/gfx.png')
    b.close()

print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
