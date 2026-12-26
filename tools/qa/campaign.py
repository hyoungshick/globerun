#!/usr/bin/env python3
"""Campaign checks: story radio queue, bonus and story progress saved at the right moment, the Hard
trophy, city events on a quick win, the counter hit, the final battle's own advice, the globe's
chapters, the ending's tour of a few cities and the journey recap before the credits.
Usage: campaign.py [out_dir]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/campaign'
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = ("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
        "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
        "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}}));")
checks, errors = {}, []

with sync_playwright() as p:
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
    ctx.add_init_script(BASE)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.wait_for_timeout(1500)
    ids = pg.evaluate("GLOBE_CITIES.map(c=>c.id)")

    # --- story radio: a saved queue, nothing overwritten, played on the flight too
    pg.evaluate("TourStory.reset(); TourStory.onShard(5); TourStory.onShard(6);")
    checks['radio_queue_keeps_both'] = pg.evaluate("JSON.stringify(TourStory.queue)") == '[5,6]'
    checks['radio_queue_saved'] = pg.evaluate("localStorage.getItem(TourStory.KEY)") == '[5,6]'
    checks['radio_on_flight'] = pg.evaluate("(()=>{ const m=app.mode; app.mode='flightTransit'; const r=TourStory.onFlight(); return new Promise(res=>setTimeout(()=>{ const t=document.querySelector('#radioLine'); const ok = r===true && t && t.classList.contains('rl-titan') && JSON.stringify(TourStory.queue)==='[6]'; app.mode=m; res(ok); }, 1100)); })()")
    pg.evaluate("TourStory.onGlobe()"); pg.wait_for_timeout(1400)
    checks['radio_on_globe_next'] = pg.evaluate("document.querySelector('#radioLine').classList.contains('rl-echo') && TourStory.queue.length===0")
    checks['flight_uses_story'] = pg.evaluate("StageTransit.begin.toString().includes('TourStory.onFlight')")

    # --- progress is saved when a thing ends, not when it starts
    checks['bonus_not_done_on_entry'] = pg.evaluate("!BonusRunner.start.toString().includes('done[')")
    checks['bonus_autofly_option'] = pg.evaluate("BonusRunner.finish.toString().includes('app.autoFly !== false')")
    pg.evaluate("Story._load(); delete Story.seenMap.rings; Story.play('rings', ()=>{ window.__storyDone = 1; })")
    pg.wait_for_timeout(400)
    checks['story_not_seen_at_start'] = pg.evaluate("!Story.seen('rings') && Story.active")
    pg.evaluate("Story.end()")
    checks['story_seen_at_end'] = pg.evaluate("Story.seen('rings') && window.__storyDone === 1")

    # --- Hard trophy goes by the tour's lowest difficulty
    hard = pg.evaluate("""(()=>{ Trophies.load(); delete Trophies.got.hard; const c=app.activeCity; app.activeCity=FINAL_CITY;
      GameMode.state.id='hard'; GameMode.state.tourMin='easy'; Trophies.onWin({stars:1,timeLeft:10}); const a=!!Trophies.got.hard;
      GameMode.state.tourMin='hard'; Trophies.onWin({stars:1,timeLeft:10}); const b2=!!Trophies.got.hard;
      delete Trophies.got.hard; GameMode.state.id='normal'; GameMode.state.tourMin=null; app.activeCity=c; return [a,b2]; })()""")
    checks['hard_trophy_needs_hard_tour'] = hard == [False, True]

    # --- final battle advice, counter hit
    tip = pg.evaluate("""(()=>{ const c=app.activeCity; app.activeCity=FINAL_CITY; app.telemetry={boostsUsed:1,cleanHits:9,avgSpeedRatio:0.4};
      const a=ResultBrief.tip('time',50); app.telemetry={boostsUsed:1,cleanHits:1}; const b2=ResultBrief.tip('time',50); const w=ResultBrief.tip('wreck',50); app.activeCity=c; return [a,b2,w]; })()""")
    checks['final_tip_ice'] = '빙판' in tip[0] and '풀밭' not in tip[0]
    checks['final_tip_opening'] = '빈틈' in tip[1]
    checks['final_tip_wreck'] = '빨간' in tip[2]
    cnt = pg.evaluate("(()=>{ app.telemetry=app.telemetry||{}; MountSkills.counterT=3; const a=MountSkills.damageMult(); const b2=MountSkills.damageMult(); return [a,b2]; })()")
    checks['counter_once'] = cnt == [1.5, 1]

    # --- chapters on the globe: iced over once the story has begun, thawed round each city set free
    def cleared(n, wait=4200):
        pg.evaluate("(ids)=>{ app.clearedRegions={}; ids.forEach(i=>app.clearedRegions[i]=true); }", ids[:n])
        pg.wait_for_timeout(wait)
        return json.loads(pg.evaluate("""JSON.stringify({vis: !!(Chapter.shell && Chapter.shell.visible), cover: Chapter.cover,
          melt: GLOBE_CITIES.map((c,i)=>+Chapter.melt[i].toFixed(3)), MELT: Chapter.MELT})"""))
    pg.evaluate("Story._load(); Story.seenMap.opening = 1")
    c0 = cleared(0); pg.screenshot(path=f'{OUT}/globe_0.png')
    c8 = cleared(8, 6000); pg.screenshot(path=f'{OUT}/globe_8.png')
    checks['chapter_iced_after_opening'] = c0['vis'] is True and c0['cover'] > 0.99 and max(c0['melt']) == 0
    checks['chapter_thaws_cleared'] = c8['vis'] is True and sum(1 for m in c8['melt'] if abs(m - c8['MELT']) < 0.01) == 8
    pg.evaluate("SpecialStages.state.finalBeaten = true"); pg.wait_for_timeout(5500)
    pg.wait_for_function("Chapter.cover === 0", timeout=20000)
    checks['chapter_healed_after_final'] = pg.evaluate("Chapter.cover === 0 && Chapter.shell.visible === false")
    pg.evaluate("SpecialStages.state.finalBeaten = false")

    # --- journey log and the recap before the credits
    pg.evaluate("""(ids)=>{ Journey.reset(); app.clearedRegions={}; app.cityStars={};
      const order=[ids[4],ids[0],ids[2]].concat(ids.filter((x,i)=>![4,0,2].includes(i)));
      order.forEach((id,i)=>{ app.activeCity=GLOBE_CITIES.find(c=>c.id===id); app.mountId = i%3===0 ? 'car' : 'dino'; Journey.won(app.activeCity,false); app.clearedRegions[id]=true; app.cityStars[id]=2+(i%2); });
      Journey.lost(ids[5]); Journey.lost(ids[5]); Journey.lost(ids[1]); for(let i=0;i<187;i++) Journey.ram(); Journey.s.sec=2538; Journey.save(); GameMode.lastClear='normal'; }""", ids)
    j = json.loads(pg.evaluate("JSON.stringify({first: Journey.order()[0].id, n: Journey.order().length, fav: Journey.favMount(), hard: Journey.hardest().id, saved: JSON.parse(localStorage.getItem(Journey.KEY)).rams})"))
    checks['journey_order_first'] = j['first'] == ids[4] and j['n'] == 15
    checks['journey_fav_and_hardest'] = j['fav'] == 'dino' and j['hard'] == ids[5]
    checks['journey_saved'] = j['saved'] == 187
    pg.evaluate("window.__qaSkipFlow = false; window.__recapDone = 0; JourneyRecap.play(()=>{ window.__recapDone = 1; })")
    # Capture the revealed panel, then exercise the click on a second showing.
    # Taking a screenshot can outlast the automatic continuation on software GL.
    pg.wait_for_selector('#journeyRecap.s3:not(.hidden) .jr-go')
    pg.screenshot(path=f'{OUT}/recap.png')
    checks['recap_restarts_clean'] = pg.evaluate("""() => {
        window.__recapDone = 0;
        JourneyRecap.play(()=>{ window.__recapDone++; });
        const c = document.getElementById('journeyRecap').classList;
        return c.contains('on') && !c.contains('s2') && !c.contains('s3');
    }""")
    pg.wait_for_selector('#journeyRecap.s3:not(.hidden) .jr-go')
    r = json.loads(pg.evaluate("""JSON.stringify((()=>{ const el=document.getElementById('journeyRecap'); const rc=el.querySelector('.jr-in').getBoundingClientRect(); const go=el.querySelector('.jr-go').getBoundingClientRect();
      return { flags: el.querySelectorAll('.jr-flag.on').length, rows: el.querySelectorAll('.jr-row').length, from: el.querySelector('.jr-from').textContent, fits: go.bottom <= innerHeight + 1 && rc.top >= -1, mode: app.mode }; })())"""))
    checks['recap_flags_all'] = r['flags'] == 15
    checks['recap_rows'] = r['rows'] == 7
    checks['recap_names_first_city'] = pg.evaluate("(id)=>getCityDisplayName(GLOBE_CITIES.find(c=>c.id===id))", ids[4]) in r['from']
    checks['recap_fits_phone'] = r['fits']
    pg.click('#journeyRecap .jr-go')
    pg.wait_for_function("window.__recapDone === 1")
    checks['recap_continues'] = pg.evaluate("window.__recapDone === 1 && document.getElementById('journeyRecap').classList.contains('hidden')")
    # --- the ending goes back to three or four cities of this tour
    pg.evaluate("""(ids)=>{ app.activeCity=GLOBE_CITIES.find(c=>c.id===ids[1]); app.mountId='bike'; app.timeLeft=2.4; Journey.won(app.activeCity,true); Journey.lost(ids[5]); }""", ids)
    picks = json.loads(pg.evaluate("JSON.stringify(EndingTour.picks().map(s=>s.city.id))"))
    checks['tour_picks_first_hard_clutch_last'] = picks == [ids[4], ids[1], ids[5], ids[14]] or (len(picks) == 4 and set(picks) == {ids[4], ids[1], ids[5], ids[14]} and picks[0] == ids[4])
    pg.evaluate("EndingTour.SHOT = 1.5; window.__tourDone = 0; EndingTour.play(()=>{ window.__tourDone = 1; })")
    seen = {'day': True, 'shots': set(), 'boss': False}
    for i in range(400):
        pg.wait_for_timeout(500)
        st = json.loads(pg.evaluate("JSON.stringify({i: EndingTour.i, ph: EndingTour.phase, done: window.__tourDone, day: app.timeIdx === 0 && WEATHER_MODES[app.weatherIdx].id === 'clear', boss: !!world.boss, mode: app.mode})"))
        if st['ph'] == 'shot':
            if st['i'] not in seen['shots']:
                seen['shots'].add(st['i'])
                if st['i'] == 0: pg.wait_for_timeout(700); pg.screenshot(path=f'{OUT}/tour.png')
            seen['day'] &= st['day']; seen['boss'] |= st['boss']
        if st['done']: break
    checks['tour_visits_each_stop'] = len(seen['shots']) == len(picks)
    checks['tour_clear_day_no_monster'] = seen['day'] and not seen['boss']
    checks['tour_hands_on'] = st['done'] == 1
    checks['ending_plays_tour'] = pg.evaluate("finishHighlightReplayToPoster.toString().includes('playFullEnding') && playFullEnding.toString().includes('EndingTour.play')")
    pg.evaluate("returnToEarthGlobe()"); pg.wait_for_function("app.mode==='globe'", timeout=60000); pg.wait_for_timeout(800)
    checks['ending_plays_recap'] = pg.evaluate("playFullEnding.toString().includes('JourneyRecap.play')")
    pg.evaluate("localStorage.setItem('globerun_cleared_v7','{}'); resetProgressForNewGame()")
    checks['new_tour_clears_journey'] = pg.evaluate("Journey.order().length === 0 && Journey.load().rams === 0 && TourStory.queue.length === 0")

    # --- a city's event also starts once the monster is down to 60%
    pg.evaluate("([c,m])=>{ pickMount(m,false); app.activeCity = GLOBE_CITIES.find(x=>x.id===c); window.__qaSkipFlow = true; launchDiveIntoCity(); }", ['seoul-gwanghwamun', 'car'])
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving'", timeout=60000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    pg.wait_for_timeout(2500)
    early = pg.evaluate("CityEvents.fired")
    pg.evaluate("app.timeLeft = app.stageMaxSec - 8; world.boss.hp = world.boss.maxHp * 0.55;")
    pg.wait_for_timeout(1500)
    checks['city_event_on_hurt_monster'] = early is False and pg.evaluate("CityEvents.fired === true && app.timeLeft > app.stageMaxSec * 0.55")

    # --- the takedown is recorded and the ending's tour plays it back
    checks['clutch_any_margin'] = pg.evaluate("(()=>{ const s=Journey.load(); const keep=s.clutch, o=s.order.slice(); s.order=['seoul-gwanghwamun','tokyo-minato','paris-eiffel']; ['seoul-gwanghwamun','tokyo-minato','paris-eiffel'].forEach(i=>app.clearedRegions[i]=true); s.clutch={id:'tokyo-minato',left:31.5}; Journey.save(true, s); const r=EndingTour.picks().some(p=>p.city.id==='tokyo-minato' && p.cap.includes('31.5')); s.clutch=keep; s.order=o; Journey.save(true, s); app.clearedRegions={}; return r; })()")
    if pg.evaluate("WinClips.supported()"):
        pg.evaluate("WinClips.clear().then(()=>{ app.timeLeft = 4.2; world.boss.hp = 0; onBossBustedVictory(); })")
        pg.wait_for_function("app.mode==='stageClear'", timeout=120000)
        pg.wait_for_function("WinClips.saved >= 1", timeout=30000)
        clip = json.loads(pg.evaluate("WinClips.get('seoul-gwanghwamun').then(c=>JSON.stringify(c ? {size: c.blob.size, left: c.left, type: c.blob.type} : null))"))
        checks['clip_recorded'] = bool(clip) and clip['size'] > 20000 and abs(clip['left'] - 4.2) < 0.5
        print('clip', clip, file=sys.stderr)
        pg.evaluate("document.getElementById('stageFinishModal').classList.add('hidden'); window.__qaSkipFlow = false; window.__tourDone = 0; EndingTour.play(()=>{ window.__tourDone = 1; })")
        saw = False
        for i in range(60):
            pg.wait_for_timeout(400)
            st = json.loads(pg.evaluate("JSON.stringify({ph: EndingTour.phase, on: !!document.querySelector('#endingTour video.on'), t: (document.querySelector('#endingTour video')||{}).currentTime || 0, done: window.__tourDone})"))
            if st['ph'] == 'clip' and st['on'] and st['t'] > 0.5 and not saw:
                saw = True; pg.screenshot(path=f'{OUT}/tour_clip.png')
            if st['done']: break
        checks['tour_plays_clip'] = saw
        checks['tour_clip_hands_on'] = st['done'] == 1
        pg.evaluate("resetProgressForNewGame()"); pg.wait_for_timeout(500)
        checks['new_tour_clears_clips'] = pg.evaluate("WinClips.keys().then(k=>k.length===0)")
    else:
        print('no MediaRecorder here: clip checks skipped', file=sys.stderr)
    b.close()

print(json.dumps({'checks': checks, 'errors': errors[:8]}, ensure_ascii=False))
