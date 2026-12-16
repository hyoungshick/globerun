#!/usr/bin/env python3
"""State flow across features, played through the real game loop (not by calling a scene
directly): story scenes play once when a stage is entered, the final win leads into the ending
with no result card, no auto-flight and no clock, the next stop on the result card is the one
the game goes to, a gap between frames is not counted as play time, the Titan does not jump at
the arena wall, cloud writes are not lost, and cloud merges keep the journey, the story seen
and the tour's lowest difficulty.
Usage: state_flow.py [out_dir]   (GLOBERUN_URL overrides the page)"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/stateflow'
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
src = open(os.path.join(os.path.dirname(__file__), 'sea_run.py')).read()
BASE = eval('(' + src.split('BASE = (')[1].split('checks, errors')[0].strip())
BASE += "localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1}));"   # stage stories not seen yet
checks, errors = {}, []


def boot(p):
    b = p.chromium.launch(args=GL)
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
    ctx.add_init_script(BASE)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
    pg.goto(URL)
    pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.wait_for_timeout(800)
    return b, pg


with sync_playwright() as p:
    b, pg = boot(p)
    # ---- 1. a bonus stage's story plays once, a tap moves it on, then the mount pick opens once
    pg.evaluate("window.__qaSkipFlow = false; window.__qaSkipPick = false; Story.plays = 0; app.activeCity = SpecialStages.BONUSES[0].city; launchDiveIntoCity();")
    pg.wait_for_function("Story.active", timeout=300000)
    pg.wait_for_timeout(2500)
    checks['bonus_story_starts_once'] = pg.evaluate("Story.plays") == 1
    pg.evaluate("Story.next()"); pg.wait_for_timeout(1200)
    checks['bonus_story_tap_advances'] = pg.evaluate("Story.active && Story.idx === 1 && Story.plays === 1")
    checks['no_mount_pick_under_story'] = pg.evaluate("!MountPick.active")
    pg.evaluate("Story.end()"); pg.wait_for_timeout(1500)
    checks['mount_pick_after_story'] = pg.evaluate("MountPick.active && Story.plays === 1 && Story.seen('rings')")
    pg.evaluate("MountPick.active && MountPick.close && MountPick.close(); BonusRunner.abort(); returnToEarthGlobe()")
    pg.wait_for_function("app.mode==='globe'", timeout=60000)

    # ---- 2. the final's story plays once and the mount pick waits for it
    pg.evaluate("Story.plays = 0; app.activeCity = FINAL_CITY; launchDiveIntoCity();")
    pg.wait_for_function("Story.active", timeout=300000)
    pg.wait_for_timeout(2500)
    checks['final_story_once_no_pick'] = pg.evaluate("Story.plays === 1 && !MountPick.active")
    pg.evaluate("Story.end()"); pg.wait_for_timeout(1500)
    checks['final_pick_after_story'] = pg.evaluate("MountPick.active || app.mode === 'duelStandoff' || app.mode === 'driving'")
    b.close()

    # ---- 3. winning the final: the ending holds the game still
    b, pg = boot(p)
    pg.evaluate("localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1, final:1}))")
    pg.evaluate("Story._load(); Story.seenMap = {opening:1, final:1}; GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true); app.autoFly = true; window.__qaSkipFlow = true; app.activeCity = FINAL_CITY; pickMount('car', false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' && world.boss", timeout=90000)
    pg.wait_for_timeout(1500)
    losses0 = pg.evaluate("(RetryCushion.streak[FINAL_CITY.id] || 0)")
    pg.evaluate("window.__qaSkipFlow = false; EndingTour.picks = () => []; Journey.reset(); Journey.s.order = [GLOBE_CITIES[4].id]; app.timeLeft = 0.8; FinalDuel.form = 2; world.boss.hp = 0; onBossBustedVictory();")
    pg.wait_for_function("app.mode === 'endingStory'", timeout=60000)
    bad = {'auto': False, 'card': False, 'flight': False, 'lost': False}
    for i in range(16):
        pg.wait_for_timeout(500)
        st = json.loads(pg.evaluate("JSON.stringify({m: app.mode, a: !!AutoAdvance.target, card: !document.getElementById('stageFinishModal').classList.contains('hidden'), won: app.lastRunWon, t: app.timeLeft})"))
        bad['auto'] |= st['a']; bad['card'] |= st['card']; bad['flight'] |= st['m'] == 'flightTransit'; bad['lost'] |= not st['won']
    checks['ending_no_result_card'] = not bad['card']
    checks['ending_no_autoflight'] = not bad['auto'] and not bad['flight']
    checks['ending_story_holds'] = pg.evaluate("app.mode === 'endingStory' && Story.active && Story.scene === 'ending'")
    pg.evaluate("Story.end()")
    pg.wait_for_function("app.mode === 'endingRecap'", timeout=30000)
    t0 = pg.evaluate("app.timeLeft")
    pg.wait_for_timeout(3000)
    checks['recap_clock_stopped'] = pg.evaluate("app.timeLeft") == t0 and pg.evaluate("app.timeLeft > 0 && app.lastRunWon")
    checks['recap_no_loss_counted'] = pg.evaluate("(RetryCushion.streak[FINAL_CITY.id] || 0)") == losses0
    pg.click('#journeyRecap .jr-go'); pg.wait_for_timeout(800)
    checks['credits_after_recap'] = pg.evaluate("app.mode === 'endingCredits' && getComputedStyle(document.getElementById('journeyRecap')).display === 'none'")
    b.close()

    # ---- 4. the next stop: the result card, the auto-flight and the continue button agree
    b, pg = boot(p)
    pg.evaluate("Story._load(); Story.seenMap = {opening:1}; app.clearedRegions = {}; ['seoul-gwanghwamun','tokyo-minato'].forEach(i=>app.clearedRegions[i]=true); app.autoFly = false; window.__qaSkipFlow = true; app.activeCity = GLOBE_CITIES.find(c=>c.id==='paris-eiffel'); pickMount('car', false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' && world.boss", timeout=90000)
    pg.evaluate("StageFlow.skipCruise && StageFlow.skipCruise()")
    pg.wait_for_function("app.phase==='chase'", timeout=90000)
    # a gap of 3 s between frames (tab hidden) is not play time
    e0 = pg.evaluate("app.elapsedSec")
    pg.evaluate("(()=>{ const t = performance.now(); while (performance.now() - t < 3000) {} })()")
    pg.wait_for_timeout(300)
    checks['frame_gap_not_counted'] = pg.evaluate("app.elapsedSec") - e0 < 1.2
    pg.evaluate("world.boss.hp = 0; onBossBustedVictory();")
    pg.wait_for_function("app.mode === 'stageClear'", timeout=120000)
    pg.wait_for_timeout(800)
    nx = json.loads(pg.evaluate("JSON.stringify({card: document.getElementById('resNextRandomBanner').textContent, want: getCityDisplayName(SpecialStages.BONUSES[0].city), next: nextStopAfterWin().id, auto: !!AutoAdvance.target})"))
    print('next', nx, file=sys.stderr)
    checks['card_names_bonus_stage'] = nx['want'] in nx['card'] and nx['next'] == 'bonus-rings'
    checks['autofly_off_respected'] = not nx['auto']
    # a story line still waiting plays on the way into the next stop (continue button, no flight)
    pg.evaluate("TourStory.reset(); TourStory.onShard(5); app.mode = 'diving'; TourStory.playNext()")
    pg.wait_for_timeout(1200)
    checks['radio_plays_without_flight'] = pg.evaluate("TourStory.queue.length === 0 && document.querySelector('#radioLine').classList.contains('on')")
    b.close()

    # ---- 5. cloud: a change during a write is sent after it; a failed write is retried; merges
    b, pg = boot(p)
    cloud = json.loads(pg.evaluate("""(async () => {
      const calls = []; let fail = 1;
      CloudSave.user = { uid: 't' }; CloudSave.ready = true;
      CloudSave.fb = { db: 0, fsM: { doc: () => 0, serverTimestamp: () => 0, setDoc: async (_d, data) => { const n = Object.keys(data.cleared).length; await new Promise(r => setTimeout(r, 300)); calls.push(n); } } };
      app.clearedRegions = { 'seoul-gwanghwamun': true }; CloudSave.markDirty(); const w = CloudSave._write();
      await new Promise(r => setTimeout(r, 50));
      app.clearedRegions['tokyo-minato'] = true; CloudSave.markDirty();
      await w; await new Promise(r => setTimeout(r, 2500));
      const afterRace = { calls: calls.slice(), state: CloudSave.state };
      CloudSave.fb.fsM.setDoc = async () => { throw new Error('offline'); };
      CloudSave.markDirty(); await CloudSave._write();
      const afterFail = { state: CloudSave.state, retryIn: CloudSave.dueT - performance.now() };
      CloudSave.user = null;
      return JSON.stringify({ afterRace, afterFail });
    })()"""))
    print('cloud', cloud, file=sys.stderr)
    checks['cloud_change_during_write_sent'] = cloud['afterRace']['calls'] == [1, 2] and cloud['afterRace']['state'] == 'synced'
    checks['cloud_failed_write_retried'] = cloud['afterFail']['state'] == 'error' and cloud['afterFail']['retryIn'] > 1000
    # sign-in while the progress changes, flush on close, and a new tour+ replacing the cloud copy
    cloud2 = json.loads(pg.evaluate("""(async () => {
      let store = null; const toasts = [];
      const mergeSet = (data, opts) => { if (opts && opts.merge && store) { const m = Object.assign({}, store); Object.keys(data).forEach((k) => { m[k] = (data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]) && store[k] && typeof store[k] === 'object') ? Object.assign({}, store[k], data[k]) : data[k]; }); store = m; } else store = JSON.parse(JSON.stringify(data)); };
      CloudSave._toast = (m) => toasts.push([m, store ? Object.keys(store.cleared || {}).length : -1]);
      CloudSave.ready = true; CloudSave.seq = 0; CloudSave.savedSeq = 0; CloudSave.pending = false;
      CloudSave.fb = { db: 0, fsM: { doc: () => 0, serverTimestamp: () => 0, getDoc: async () => ({ exists: () => false }),
        setDoc: async (_d, data, opts) => { const snap = JSON.parse(JSON.stringify(data)); await new Promise(r => setTimeout(r, 300)); mergeSet(snap, opts); } } };
      app.clearedRegions = { 'seoul-gwanghwamun': true };
      const login = CloudSave._onUser({ uid: 't' });
      await new Promise(r => setTimeout(r, 120));
      app.clearedRegions['tokyo-minato'] = true; CloudSave.markDirty();
      await login;
      const afterLogin = { stored: Object.keys(store.cleared).length, state: CloudSave.state, toast: toasts.slice() };
      // close: a change made during the flush still goes up
      app.clearedRegions['paris-eiffel'] = true; CloudSave.markDirty();
      const fl = CloudSave.flush();
      await new Promise(r => setTimeout(r, 100));
      app.clearedRegions['london-westminster'] = true; CloudSave.markDirty();
      const flushed = await fl;
      const afterFlush = { stored: Object.keys(store.cleared).length, flushed };
      // new tour+: the old tour's stars must not come back from the cloud
      GLOBE_CITIES.slice(0, 10).forEach((c) => { app.cityStars[c.id] = 3; app.clearedRegions[c.id] = true; });
      CloudSave.markDirty(); await CloudSave.flush();
      const before = Parts.earned();
      startNewTourPlus(); await CloudSave.flush();
      const cloudStars = Object.values(store.stars || {}).reduce((a, v) => a + (v || 0), 0);
      CloudSave._merge(JSON.parse(JSON.stringify(store)));
      const localStars = Object.values(app.cityStars || {}).reduce((a, v) => a + (v || 0), 0);
      CloudSave.user = null;
      return JSON.stringify({ afterLogin, afterFlush, tour: { before, cloudStars, localStars, cleared: Object.keys(store.cleared || {}).length } });
    })()"""))
    print('cloud2', cloud2, file=sys.stderr)
    checks['cloud_login_race_synced'] = cloud2['afterLogin']['stored'] == 2 and cloud2['afterLogin']['state'] == 'synced' and all(t[1] == 2 for t in cloud2['afterLogin']['toast'])
    checks['cloud_flush_sends_late_change'] = cloud2['afterFlush']['flushed'] is True and cloud2['afterFlush']['stored'] == 4
    t = cloud2['tour']
    checks['cloud_tourplus_no_double_stars'] = t['cloudStars'] == t['before'] and t['localStars'] == t['before'] and t['cleared'] == 0
    m = json.loads(pg.evaluate("""JSON.stringify((() => {
      Journey.reset(); Journey.s.order = []; Journey.merge({ order: ['paris-eiffel', 'seoul-gwanghwamun'], losses: { 'london-westminster': 3 }, ride: { bike: 500 }, rams: 90, sec: 1200, clutch: { id: 'rome-colosseum', left: 1.2 } });
      const j = { first: Journey.order.length !== undefined ? Journey.s.order[0] : null, loss: Journey.s.losses['london-westminster'], fav: Journey.favMount(), clutch: Journey.s.clutch.id };
      GameMode.state.tourMin = 'hard'; GameMode.merge({ cleared: {}, picked: true, id: 'hard', tourMin: 'easy' }); const tm = GameMode.state.tourMin; GameMode.state.tourMin = null;
      Story._load(); delete Story.seenMap.grandprix; Story.merge({ grandprix: 1 });
      return { j, tm, story: Story.seen('grandprix') };
    })())"""))
    print('merge', m, file=sys.stderr)
    checks['journey_merges_order_and_counts'] = m['j'] == {'first': 'paris-eiffel', 'loss': 3, 'fav': 'bike', 'clutch': 'rome-colosseum'}
    checks['tour_min_merges_lowest'] = m['tm'] == 'easy'
    checks['story_seen_merges'] = m['story'] is True
    checks['payload_has_journey_story'] = pg.evaluate("(() => { CloudSave.fb = { fsM: { serverTimestamp: () => 0 } }; const p = CloudSave._payload(); return !!p.journey && !!p.story; })()")
    b.close()

    # ---- 6. the Titan turning at the arena wall does not jump
    b, pg = boot(p)
    pg.evaluate("Story._load(); Story.seenMap = {opening:1, final:1}; GLOBE_CITIES.forEach(c=>app.clearedRegions[c.id]=true); window.__qaSkipFlow = true; app.activeCity = FINAL_CITY; pickMount('bike', false); launchDiveIntoCity();")
    pg.wait_for_function("app.mode==='mountPick' || app.mode==='driving'", timeout=300000)
    pg.evaluate("if (MountPick.active) MountPick.confirm()")
    pg.wait_for_function("app.mode==='driving' && world.boss && FinalDuel.b", timeout=90000)
    pg.wait_for_timeout(2000)
    wall = json.loads(pg.evaluate("""new Promise((res) => { const F = FinalDuel, b = F.b; const out = []; let n = 0, px = null, pz = null;
      const a = 0.7; b.x = F.cx + Math.cos(a) * (F.R - 2); b.z = F.cz + Math.sin(a) * (F.R - 2);
      const tick = () => { F.vx = F.vz = 0; b.knockVx = b.knockVz = 0; b.yaw += 0.35;   // standing at the wall, turning
        requestAnimationFrame(() => { if (px !== null) out.push(Math.hypot(b.x - px, b.z - pz)); px = b.x; pz = b.z; if (++n < 40) tick(); else res(JSON.stringify({ max: Math.max(...out.slice(3)), d: Math.hypot(b.x - F.cx, b.z - F.cz), R: F.R })); }); };
      tick(); })"""))
    print('wall', wall, file=sys.stderr)
    checks['titan_no_jump_at_wall'] = wall['max'] < 1.5
    b.close()

res = {'checks': checks, 'errors': errors[:8]}
open(os.path.join(OUT, 'result.json'), 'w').write(json.dumps(res, ensure_ascii=False, indent=1))
print(json.dumps(res, ensure_ascii=False))
print('FAIL:', [k for k, v in checks.items() if not v], 'PASS', sum(1 for v in checks.values() if v), '/', len(checks))
