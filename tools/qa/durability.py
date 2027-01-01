#!/usr/bin/env python3
"""Durability: what the player was shown is what a fresh start shows, whatever went wrong in between.

The real game is played in a browser while this script does to it what a phone does:

  kill      the page dies at an instant (the stored bytes of that instant are booted in a new page)
  torn      the page dies between two writes of one event (every prefix of the event's writes is booted)
  storage   writes throw, writes are silently ignored, or reads throw for a while, then work again
  dead      storage stays broken until the page dies (the player must have been told)

After each, a fresh page is booted from what was stored and its state is compared with what the
first page was showing (cities, stars, best times, bonus stages, parts, difficulty, trophies, story,
trip log, radio, options, guides). A difference is progress the player saw and lost.

  boot      storage is already broken when the game starts (blocked, full, or unreadable)
  garbage   one stored value is damaged when the game starts
  tabs      a second tab is opened, and the first one is taken back
  network   one kind of file (map, music, voice, sounds, pictures, models) fails, hangs or comes back as rubbish
  crash     the game's own code fails: every frame, a few frames, or at start-up

Usage: durability.py [OUTDIR] [family ...]     families: kill torn storage dead boot garbage tabs network crash   (default: all)
       GLOBERUN_URL overrides the page (default http://127.0.0.1:8080/index.html)
       DURABILITY_NET=voice runs the network family for one kind of file only
"""
import json, os, sys
from playwright.sync_api import sync_playwright

ALL = ('kill', 'torn', 'storage', 'dead', 'boot', 'garbage', 'tabs', 'network', 'crash')
ARGS = [a for a in sys.argv[1:]]
OUT = ARGS[0] if ARGS and ARGS[0] not in ALL else '/tmp/durability'
FAMILIES = [a for a in ARGS if a in ALL] or list(ALL)
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html') + '?notitle'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
VIEWPORT = dict(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)

# Under the game's own storage code: faults for game keys, a journal of every write, a raw dump.
FAULT_JS = """(() => {
  const P = Storage.prototype, get = P.getItem, set = P.setItem, rem = P.removeItem;
  const F = window.__fault = { write: null, read: null, hits: { w: 0, r: 0 }, journal: null };
  const mine = (s, k) => s === window.localStorage && typeof k === 'string' && k.startsWith('globerun_');
  P.setItem = function (k, v) {
    if (mine(this, k)) {
      if (F.write) { F.hits.w++; if (F.write === 'throw') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return; }
      if (F.journal) F.journal.push([k, String(v), Math.round(performance.now())]);
    }
    return set.call(this, k, v);
  };
  P.removeItem = function (k) {
    if (mine(this, k)) {
      if (F.write) { F.hits.w++; if (F.write === 'throw') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return; }
      if (F.journal) F.journal.push([k, null, Math.round(performance.now())]);
    }
    return rem.call(this, k);
  };
  P.getItem = function (k) {
    if (mine(this, k) && F.read) { F.hits.r++; throw new DOMException('The operation is insecure.', 'SecurityError'); }
    return get.call(this, k);
  };
  F.dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('globerun_')) o[k] = get.call(localStorage, k); } return o; };
})();"""

# What the game holds the player's progress and choices to be, right now.
VIEW_JS = """(() => {
  const S = (f) => { try { const v = f(); return v === undefined ? null : v; } catch (e) { return 'ERR ' + (e && e.message); } };
  const L = (k) => S(() => SaveStore.local(k));
  const sort = (o) => (o && typeof o === 'object' && !Array.isArray(o)) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sort(o[k])])) : o;
  return JSON.stringify(sort({
    tour: S(() => CloudSave.newGameAt),
    cleared: S(() => Object.keys(app.clearedRegions).filter((k) => app.clearedRegions[k]).sort()),
    stars: S(() => app.cityStars), records: S(() => app.records),
    special: S(() => SpecialStages.snapshot()), parts: S(() => Parts.snapshot()), mode: S(() => GameMode.snapshot()),
    trophies: S(() => Object.keys(Trophies.snapshot()).sort()), story: S(() => Story.snapshot()),
    journey: S(() => Journey.snapshot(undefined, false)),
    radio: S(() => (TourStory.queue != null ? TourStory.queue : SaveStore.local(TourStory.KEY)) || []),
    pace: S(() => Object.keys(SaveStore.read(PaceBook.KEY, PaceBook.book)).sort()),
    hints: S(() => Object.keys(SaveStore.read(FirstRun.HINTS, FirstRun._hintSeen)).sort()),
    lockedNext: S(() => app.lockedNextCityId || null), trained: S(() => SaveStore.trainingComplete()),
    trainingBest: L('globerun_training_best'), coach: L('globerun_coach_v1'), guide: L('globerun_first_guide_v1'),
    brief: L('globerun_chase_brief_v1'), garageHint: L('globerun_garage_hint'), clears: L('globerun_clears'),
    lang: S(() => app.lang), gfx: S(() => RenderFX.userTier), comfort: S(() => Comfort.isReduced()),
    autoFly: S(() => app.autoFly !== false), autoGas: S(() => !!app.autoGas),
  }));
})()"""

SEASONED = ("if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1');"
            "localStorage.setItem('globerun_story_v1', JSON.stringify({opening:1,rings:1,grandprix:1,escape:1,escape_after:1,final:1,ending:1}));"
            "localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1');"
            "localStorage.setItem('globerun_mode_v1', JSON.stringify({id:'normal',picked:true,tourMin:null,cleared:{easy:0,normal:0,hard:0}})); }")
NOISE = ('open-meteo', 'ERR_TUNNEL', 'net::ERR', 'favicon', 'Failed to load resource')

findings, checks, stats, errors = [], {}, {}, []


def note(family, where, what, detail=None):
    findings.append({'family': family, 'where': where, 'what': what, 'detail': detail})
    print('FINDING', family, '|', where, '|', what, '|', json.dumps(detail, ensure_ascii=False)[:600] if detail is not None else '', flush=True)


def wait_for(pg, cond, ms=60000):
    t = 0
    while t < ms:
        try:
            if pg.evaluate(cond): return True
        except Exception:
            pass
        pg.wait_for_timeout(250); t += 250
    return False


def open_page(b, init, label):
    ctx = b.new_context(**VIEWPORT)
    ctx.add_init_script(FAULT_JS)
    ctx.add_init_script(init)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:240]))
    pg.on('console', lambda m: (m.type == 'error' and not any(n in m.text for n in NOISE)) and errs.append('console: ' + m.text[:240]))
    pg.goto(URL)
    ok = wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe'", 120000)
    if not ok: note('boot', label, 'never reached the globe', {'errors': errs[:3]})
    pg.wait_for_timeout(1200)
    return ctx, pg, errs


def view(pg): return json.loads(pg.evaluate(VIEW_JS))
def dump(pg): return pg.evaluate("__fault.dump()")


def restore_script(snap):
    return ("if (!sessionStorage.getItem('__restored')) { sessionStorage.setItem('__restored', '1'); localStorage.clear();"
            f"const s = {json.dumps(snap)}; for (const k in s) localStorage.setItem(k, s[k]); }}")


def reboot(b, snap, label):
    """A fresh page started from the stored bytes: its view, whether it can still save, its errors."""
    ctx, pg, errs = open_page(b, restore_script(snap), label)
    try:
        v = view(pg)
        info = pg.evaluate("({ readOnly: !!SaveStore.readOnly, canWrite: TabLock.canWrite(), repaired: SaveStore.repaired.slice() })")
    finally:
        ctx.close()
    return v, info, errs


# Fields that are sampled on the road, not earned at a moment: they may trail by one save interval.
QUIET = ('journey.sec', 'journey.ride', 'journey.rides', 'journey.rams')


def diff(a, b, path=''):
    out = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            out += diff(a.get(k), b.get(k), f'{path}.{k}' if path else k)
    elif a != b:
        out.append((path, a, b))
    return out


def lost(shown, booted):
    """What the player was shown and a fresh start does not show. A list that only gained entries is not a
    loss: a fresh start goes on by itself (the first radio line plays on the globe)."""
    key = lambda v: json.dumps(v, sort_keys=True)
    gained = lambda a, c: isinstance(a, list) and isinstance(c, list) and {key(v) for v in a} <= {key(v) for v in c}
    return [d for d in diff(shown, booted) if not gained(d[1], d[2]) and not any(d[0] == q or d[0].startswith(q + '.') for q in QUIET)]


def check_point(b, family, label, snap, shown):
    v, info, errs = reboot(b, snap, label)
    d = lost(shown, v)
    if d: note(family, label, 'a fresh start shows something else', [{'at': p, 'shown': x, 'booted': y} for p, x, y in d[:8]])
    if errs: note(family, label, 'errors on the fresh start', errs[:3])
    if info['readOnly'] or not info['canWrite']: note(family, label, 'the fresh start cannot save', info)
    return not d and not errs and not info['readOnly']


# ---------------------------------------------------------------- playing
def to_chase(pg, city_index):
    pg.evaluate(f"focusGlobeOnCity(GLOBE_CITIES[{city_index}], false, false)"); pg.wait_for_timeout(400)
    pg.tap('#launchOpenWorldBtn')
    if not wait_for(pg, "app.mode === 'mountPick'", 200000): return False
    pg.wait_for_timeout(600); pg.tap('#mpGo')
    if not wait_for(pg, "app.phase === 'cruise'", 40000): return False
    pg.wait_for_timeout(600); pg.tap('#cruiseSkipBtn')
    if not wait_for(pg, "app.mode === 'bossIntro'", 40000): return False
    pg.evaluate('finishBossIntroAndStartChase()')
    return wait_for(pg, "app.phase === 'chase'", 40000)


RAM = """() => { const bb = world.boss; if (!bb) return; bb.hp = Math.min(bb.hp, 14); PhysicsArena.bossHitCooldown = 0;
  app.px = bb.x - Math.sin(bb.yaw) * 5.5; app.pz = bb.z - Math.cos(bb.yaw) * 5.5; app.heading = bb.yaw; app.speed = 55; DrivingInput.reset(); app.keys.up = true; }"""


def win(pg, sample=None):
    """Ram the monster down and go back to the globe. sample() is called all the way."""
    for _ in range(12):
        pg.evaluate(RAM)
        if wait_for(pg, "app.mode !== 'driving'", 4000): break
    t = 0
    while t < 90000 and not pg.evaluate("app.mode === 'stageClear'"):
        if sample: sample('ko+%.1fs' % (t / 1000))
        pg.evaluate("(() => { const b = document.getElementById('skipReplayBtn'); if (b && b.offsetParent) b.click(); })()")
        pg.wait_for_timeout(300); t += 300
    if not pg.evaluate("app.mode === 'stageClear'"): return False
    for i in range(8):
        if sample: sample('poster+%.1fs' % (i * 0.4))
        pg.wait_for_timeout(400)
    pg.tap('#modalGlobeBtn')
    ok = wait_for(pg, "app.mode === 'globe'", 40000)
    for i in range(6):
        if sample: sample('globe+%.1fs' % (i * 0.5))
        pg.wait_for_timeout(500)
    return ok


def buy_first_part(pg):
    return pg.evaluate("""(() => { const m = app.mountId; for (const k of Parts.SLOTS) { const lv = Parts.lv(k, m);
      if (lv < PART_SLOTS[k].prices.length && Parts.balance() >= PART_SLOTS[k].prices[lv]) return Parts.buy('slot', k, lv) ? k : 'refused:' + k; } return null; })()""")


def options(pg, n):
    pg.evaluate(f"""(() => {{ setLanguage({json.dumps('en' if n % 2 else 'ko')}); RenderFX.setUserTier({json.dumps(['low', 'medium', 'high'][n % 3])});
      Comfort.set({'true' if n % 2 else 'false'}); }})()""")


# ---------------------------------------------------------------- families
def family_kill(b):
    """The page dies at an instant with storage in order: nothing shown is lost."""
    ctx, pg, errs = open_page(b, SEASONED, 'kill session')
    points, seen = [], set()

    def sample(label):
        snap, shown = dump(pg), view(pg)
        loud = json.loads(json.dumps(shown)); loud.get('journey', {}).clear() if isinstance(loud.get('journey'), dict) else None
        key = json.dumps([snap, loud], sort_keys=True)      # a new instant: the stored bytes or what is shown changed
        if key in seen: return
        seen.add(key); points.append((label, snap, shown))

    sample('globe')
    options(pg, 1); sample('options changed')
    ok = to_chase(pg, 0); checks['kill_reaches_chase'] = ok
    pg.wait_for_timeout(2500); sample('mid chase')
    checks['kill_wins'] = ok and win(pg, sample)
    bought = buy_first_part(pg); sample('part bought: %s' % bought)
    checks['kill_buys_part'] = isinstance(bought, str) and not bought.startswith('refused')
    pg.evaluate("Story._load(); delete Story.seenMap.rings; Story.play('rings', () => {})"); pg.wait_for_timeout(500)
    pg.evaluate("Story.end()"); sample('story scene seen')
    pg.evaluate("TourStory.onShard(5); TourStory.onShard(6)"); sample('radio lines queued')
    ctx.close()
    if errs: note('kill', 'session', 'errors while playing', errs[:3])
    good = 0
    for label, snap, shown in points:
        good += check_point(b, 'kill', label, snap, shown)
    stats['kill_points'] = len(points)
    checks['kill_all_points_survive'] = good == len(points)
    print('kill:', good, 'of', len(points), 'instants survive', flush=True)


STORED_AS = {'radio': 'globerun_tourstory_v1'}     # view parts that are one stored value as it stands


def _same(value, stored):
    try: return json.loads(stored) == value
    except Exception: return False


def between(old, got, new):
    """A value booted from half an event: the new one, or one on the way to it. Nothing that was there is gone
    unless the event removes it, and nothing appears that the event does not bring."""
    if got == new or got == old: return True
    key = lambda v: json.dumps(v, sort_keys=True)
    if isinstance(got, list) and isinstance(old or [], list) and isinstance(new or [], list):
        o, g, n = ({key(v) for v in x or []} for x in (old, got, new))
        return (o & n) <= g <= (o | n)
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    if num(got) and num(old if old is not None else 0) and num(new if new is not None else 0):
        lo, hi = sorted((old or 0, new or 0))
        return lo <= got <= hi
    if isinstance(got, dict) and isinstance(new, dict): return all(between((old or {}).get(k) if isinstance(old, dict) else None, v, new.get(k)) for k, v in got.items())
    return False


def family_torn(b):
    """The page dies between two writes of one event: every prefix boots, saves and holds no nonsense."""
    ctx, pg, errs = open_page(b, SEASONED, 'torn session')
    events = []

    def record(label, act):
        before, shown_before = dump(pg), view(pg)
        pg.evaluate("__fault.journal = []")
        act()
        pg.wait_for_timeout(2600)          # the save interval, so late writes of the event are in
        journal = pg.evaluate("(() => { const j = __fault.journal; __fault.journal = null; return j; })()")
        events.append((label, before, shown_before, journal, view(pg)))

    record('options', lambda: options(pg, 1))
    ok = to_chase(pg, 0)
    record('city win', lambda: win(pg))
    record('part bought', lambda: buy_first_part(pg))
    record('new game', lambda: pg.evaluate("resetProgressForNewGame(); FirstGuide.again(); CloudSave.flush()"))
    ctx.close()
    checks['torn_reaches_chase'] = ok
    total = good = 0
    for label, before, shown_before, journal, shown_after in events:
        writes = [w for w in journal if w[0] not in ('globerun_tab_owner',)]
        print('torn:', label, len(writes), 'writes:', ' '.join(w[0].replace('globerun_', '') for w in writes)[:400], flush=True)
        state = dict(before)
        for n, w in enumerate(writes[:-1]):               # after all of them it is the kill family's case
            k, v = w[0], w[1]
            if v is None: state.pop(k, None)
            else: state[k] = v
            if k == 'globerun_save_backup': continue      # the backup is not read unless something is damaged
            total += 1
            v2, info, e2 = reboot(b, state, f'{label} after write {n + 1}/{len(writes)}')
            bad = []
            for path, a, c in diff(shown_before, v2):
                top = path.split('.')[0]
                after = shown_after
                for part in path.split('.'): after = after.get(part) if isinstance(after, dict) else None
                # each value is the old one, the new one, or between the two
                if between(a, c, after) or any(path == q or path.startswith(q + '.') for q in QUIET): continue
                # a queue is filled and emptied again within one event: a value the game itself stored on the way is a whole one
                if any(w[1] is not None and _same(c, w[1]) for w in writes if w[0] == STORED_AS.get(path)): continue
                bad.append({'at': path, 'before': a, 'booted': c, 'after': after})
            where = f'{label}: died after write {n + 1} of {len(writes)} ({k.replace("globerun_", "")})'
            if bad: note('torn', where, 'a value that is neither the old nor the new one', bad[:6])
            if e2: note('torn', where, 'errors on the fresh start', e2[:3])
            if info['readOnly'] or not info['canWrite']: note('torn', where, 'the fresh start cannot save', info)
            good += not bad and not e2 and not info['readOnly']
    stats['torn_points'] = total
    checks['torn_all_prefixes_boot_clean'] = good == total
    print('torn:', good, 'of', total, 'prefixes boot clean', flush=True)


FAULTS = {'writes throw': "__fault.write = 'throw'", 'writes ignored': "__fault.write = 'ignore'", 'reads throw': "__fault.read = 'throw'",
          'reads and writes throw': "__fault.write = 'throw'; __fault.read = 'throw'"}
HEAL = "__fault.write = null; __fault.read = null"


def family_storage(b, dead=False):
    """Storage fails during an event and (unless dead) works again: the event is saved late, not lost."""
    family = 'dead' if dead else 'storage'
    for fi, (fault, js) in enumerate(FAULTS.items()):
        ctx, pg, errs = open_page(b, SEASONED, f'{family} session ({fault})')
        told = []
        pg.evaluate("""(() => { window.__told = []; const t = CloudSave._toast; CloudSave._toast = function (m) { window.__told.push(String(m)); return t.apply(this, arguments); }; })()""")

        def event(label, act, settle=3200):
            before = view_safe(pg)
            pg.evaluate(js)
            try:
                ok = act()
                pg.wait_for_timeout(1200)
                pg.evaluate('1')
            except Exception as e:
                if 'context was destroyed' not in str(e) and 'navigation' not in str(e): raise
                # A save that cannot be read any more cannot be owned: the game stops on the standby page.
                # What counts is that it offers the way back and that nothing saved before is gone after it.
                pg.wait_for_timeout(2500)
                if not pg.evaluate("!!document.getElementById('tabLockTakeOver')"):
                    note(family, f'{label} ({fault})', 'the game reloaded itself in the middle of play and offers nothing', None)
                    raise Reloaded(False)
                pg.click('#tabLockTakeOver')
                wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe' && !document.getElementById('tabLockNotice')", 120000)
                pg.wait_for_timeout(1500)
                gone = lost(before, view(pg)) if before else ['the view before the fault could not be read']
                if gone: note(family, f'{label} ({fault})', 'taken back after the stop, what was saved before is gone', gone[:6])
                raise Reloaded(not gone)
            if dead:
                shown, snap = view_safe(pg), dump(pg)
                said = pg.evaluate("__told.slice()")
                pg.evaluate(HEAL)
                if not said: note(family, f'{label} ({fault})', 'progress exists only in memory and the player was not told', {'hits': pg.evaluate('__fault.hits')})
                return ok, snap, shown
            pg.evaluate(HEAL)
            pg.wait_for_timeout(settle)             # the game retries on its save interval
            return ok, dump(pg), view(pg)

        points = []
        try:
            ok, snap, shown = event('options', lambda: options(pg, 1) or True); points.append(('options', snap, shown))
            reached = to_chase(pg, fi % 3)
            ok, snap, shown = event('city win', lambda: win(pg)); points.append(('city win', snap, shown))
            checks[f'{family}_{fi}_wins'] = bool(reached and ok)
            ok, snap, shown = event('part bought', lambda: buy_first_part(pg)); points.append(('part bought', snap, shown))
            ok, snap, shown = event('story and radio', lambda: pg.evaluate("Story._load(); delete Story.seenMap.rings; Story.play('rings', () => {}); Story.end(); TourStory.onShard(5); TourStory.onShard(6); true"))
            points.append(('story and radio', snap, shown))
        except Reloaded as stop:
            checks[f'{family}_{fi}_stops_with_a_way_back'] = stop.ok
            ctx.close(); continue
        # afterwards the game must still be able to save
        if not dead:
            options(pg, 2); pg.wait_for_timeout(400)
            points.append(('options after recovery', dump(pg), view(pg)))
            state = pg.evaluate("({ readOnly: !!SaveStore.readOnly, canWrite: TabLock.canWrite(), pending: [...SaveStore._pendingWrites.keys()] })")
            if state['readOnly'] or not state['canWrite'] or state['pending']:
                note(family, f'after recovery ({fault})', 'the game is left unable to save, or still holding writes', state)
        if errs: note(family, f'session ({fault})', 'errors while playing', errs[:3])
        ctx.close()
        good = 0
        for label, snap, shown in points:
            if dead: continue                       # a dead page loses what was never stored; being told is the check
            good += check_point(b, family, f'{label} ({fault})', snap, shown)
        if not dead:
            checks[f'storage_{fi}_all_events_saved'] = good == len(points)
            print('storage:', fault, good, 'of', len(points), 'events saved after recovery', flush=True)
    if dead:
        checks['dead_player_always_told'] = not any(f['family'] == 'dead' for f in findings)


NET_TARGETS = {
    'city map': r'/assets/osm/', 'music': r'/assets/music/', 'voice': r'/assets/voice/', 'sound effects': r'/assets/sfx/',
    'story pictures': r'/assets/story/', '3D models': r'/assets/(citykit|kaykit|landmarks|monsters|vehicles)/',
}
NET_KINDS = ('fails', 'never answers', 'answers with rubbish')


def family_network(b):
    """A kind of file cannot be loaded (web: bad connection, half-updated cache): a city is still played to the end, or the player is told and can try again."""
    import re, time
    cases = [(t, k) for t in NET_TARGETS for k in NET_KINDS] + [('everything', 'fails')]
    only = os.environ.get('DURABILITY_NET')          # one kind of file, e.g. DURABILITY_NET=voice
    if only: cases = [c for c in cases if c[0] == only]
    base = None
    for target, kind in [('nothing', 'control')] + cases:
        ctx = b.new_context(**VIEWPORT); ctx.add_init_script(FAULT_JS); ctx.add_init_script(SEASONED)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:240]))
        pg.goto(URL)
        wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe'", 120000); pg.wait_for_timeout(1500)

        def handler(route):
            if kind == 'fails': route.abort('failed')
            elif kind == 'answers with rubbish': route.fulfill(status=200, body='<html>not what was asked for</html>', content_type='text/html')
            # 'never answers': the request is left open

        if target == 'everything': ctx.set_offline(True)
        elif target != 'nothing': ctx.route(re.compile(NET_TARGETS[target]), handler)
        pg.evaluate("window.__toasts = []; (() => { const el = document.getElementById('cloudToast'); if (el) new MutationObserver(() => { if (el.textContent) window.__toasts.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); })()")
        t0 = time.time(); reached = won = False; stuck = None
        try:
            reached = to_chase(pg, 0)
            t_chase = time.time() - t0
            won = reached and win(pg)
        except Exception as e:
            stuck = str(e)[:160]
        state = pg.evaluate("({ mode: app.mode, phase: app.phase, loading: !!app.cityLoading, start: !document.getElementById('launchOpenWorldBtn').disabled, toasts: (window.__toasts || []).slice(0, 3), built: (world.edges || []).length })")
        label = f'{target} {kind}'
        if target == 'nothing':
            base = t_chase if reached else None
            checks['network_control_plays'] = bool(won) and not errs
        elif won:
            if errs: note('network', label, 'errors while playing', errs[:3])
            if base and t_chase > base + 25: note('network', label, 'the city takes much longer to start', {'seconds': round(t_chase), 'normally': round(base)})
        else:
            # not played: the player must be back on the globe, told, and able to press START again
            told = bool(state['toasts'])
            ok_back = state['mode'] == 'globe' and not state['loading'] and state['start']
            if not (ok_back and told): note('network', label, 'the game is stuck, or went back without a word', {'state': state, 'stuck': stuck, 'errors': errs[:2]})
            elif errs: note('network', label, 'errors', errs[:3])
        print('network:', label, '| chase', reached, '| won', won, '| %.0fs' % (time.time() - t0), '|', state['mode'], state['toasts'][:1], flush=True)
        if target != 'nothing': checks['network_' + re.sub(r'\W+', '_', label)] = not any(f['family'] == 'network' and f['where'] == label for f in findings)
        ctx.close()


THROW_JS = """(n) => { window.__throwFrames = n; if (!window.__throwing) { window.__throwing = true; const f = RunClock.advance;
  RunClock.advance = function () { if (window.__throwFrames > 0) { window.__throwFrames--; throw new Error('injected frame failure'); } return f.apply(this, arguments); }; } }"""
RECOVERY = "(() => { const el = document.getElementById('gfxTrouble'); return !!(el && el.classList.contains('on')); })()"


def family_crash(b):
    """Code fails: every frame of a chase, a few frames only, or at start-up. The player gets a way back, never a frozen picture."""
    # every frame of a chase
    ctx, pg, errs = open_page(b, SEASONED, 'crash session')
    reached = to_chase(pg, 0); pg.wait_for_timeout(1500)
    before = view(pg)
    pg.evaluate(THROW_JS, 10 ** 9)
    shown = wait_for(pg, RECOVERY, 6000)
    pg.screenshot(path=f'{OUT}/crash_chase.png')
    checks['crash_chase_offers_a_way_back'] = bool(reached and shown)
    if not shown: note('crash', 'every frame of a chase fails', 'the picture freezes and nothing is offered', {'mode': pg.evaluate('app.mode'), 'errors': len(errs)})
    else:
        pg.tap('#gfxTrouble .gt-btn')
        back = wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe' && !window.__throwing", 60000)
        checks['crash_chase_comes_back'] = back
        if back:
            pg.wait_for_timeout(1200)
            d = lost(before, view(pg))
            if d: note('crash', 'after the way back', 'progress differs', [{'at': p_, 'before': x, 'after': y} for p_, x, y in d[:5]])
            checks['crash_chase_keeps_progress'] = not d
        else: note('crash', 'the way back', 'the game did not return to the globe', None)
    ctx.close()
    # the first steps of a frame fail (before the drive itself): the same card, not a frozen picture
    ctx, pg, errs = open_page(b, SEASONED, 'crash session first steps')
    reached = to_chase(pg, 0); pg.wait_for_timeout(1500)
    pg.evaluate("(() => { RunEnd.tick = () => { throw new Error('injected failure in the first steps of a frame'); }; })()")
    shown = wait_for(pg, RECOVERY, 6000)
    checks['crash_first_steps_offer_a_way_back'] = bool(reached and shown)
    if not shown: note('crash', 'the first steps of every frame fail', 'the picture freezes and nothing is offered', {'mode': pg.evaluate('app.mode'), 'errors': len(errs)})
    # once the game has stopped, nothing of it acts: a key opens no menu, a timer set before does not fire
    pg.evaluate("(() => { window.__late = 0; TourScope.later(() => { window.__late++; }, 400, 'page'); })()")
    if not shown: pg.evaluate("(() => { FrameGuard.fail(new Error('injected stop')); })()")
    pg.keyboard.press('Escape'); pg.wait_for_timeout(900)
    acted = pg.evaluate("({ menu: !document.getElementById('optionsModal').classList.contains('hidden'), paused: !!app.paused, timer: window.__late })")
    quiet = not (acted['menu'] or acted['timer'])
    checks['crash_nothing_acts_after_the_stop'] = quiet
    if not quiet: note('crash', 'after the game stopped', 'the game still answers a key or runs a timer under the card', acted)
    # the graphics go and come back while the card is up: the card stays, the game cannot go on
    lost_gl = pg.evaluate("""(() => { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_lose_context'); if (!x) return false;
      window.__glx = x; x.loseContext(); return true; })()""")
    if lost_gl:
        pg.wait_for_timeout(700); pg.evaluate("(() => { window.__glx.restoreContext(); })()"); pg.wait_for_timeout(1500)
        still = pg.evaluate(RECOVERY)
        pg.screenshot(path=f'{OUT}/crash_gpu_back.png')
        checks['crash_card_stays_when_graphics_return'] = bool(still)
        if not still: note('crash', 'graphics lost and restored after the stop', 'the card is gone and the stopped game offers nothing', {'stuck': pg.evaluate('FrameGuard.stuck'), 'mode': pg.evaluate('app.mode')})
        else:
            pg.tap('#gfxTrouble .gt-btn')
            checks['crash_card_still_starts_again'] = wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe' && !FrameGuard.stuck && typeof window.__glx === 'undefined'", 60000)
    else: stats['crash_graphics_loss_not_available'] = 1
    ctx.close()
    # a few frames only: the run goes on
    ctx, pg, errs = open_page(b, SEASONED, 'crash session 2')
    reached = to_chase(pg, 0); pg.wait_for_timeout(1500)
    pg.evaluate(THROW_JS, 8); pg.wait_for_timeout(2500)
    going = pg.evaluate("app.mode === 'driving' && app.phase === 'chase'") and not pg.evaluate(RECOVERY)
    won = going and win(pg)
    checks['crash_a_few_bad_frames_pass'] = bool(reached and won)
    if not won: note('crash', 'eight frames fail', 'the run does not go on', {'mode': pg.evaluate('app.mode'), 'card': pg.evaluate(RECOVERY)})
    ctx.close()
    # start-up fails
    ctx = b.new_context(**VIEWPORT); ctx.add_init_script(FAULT_JS); ctx.add_init_script(SEASONED)
    ctx.add_init_script("addEventListener('load', () => { PhysicsArena.init = () => { throw new Error('injected start-up failure'); }; }, { capture: true });")
    pg = ctx.new_page(); pg.goto(URL)
    shown = wait_for(pg, RECOVERY, 15000)
    pg.screenshot(path=f'{OUT}/crash_boot.png')
    checks['crash_startup_says_so'] = shown
    if not shown: note('crash', 'start-up fails', 'a dead title screen, nothing is offered', {'mode': pg.evaluate("typeof app !== 'undefined' ? app.mode : null")})
    ctx.close()


class Reloaded(Exception):
    def __init__(self, ok=False): self.ok = ok



def first_city(pg, limit=330):
    """A first start played as a new player would: START, the difficulty, the opening, the free-ride lesson, the chase, a win."""
    pg.evaluate("focusGlobeOnCity(GLOBE_CITIES[0], false, false)"); pg.wait_for_timeout(400)
    pg.tap('#launchOpenWorldBtn'); pg.wait_for_timeout(1200)
    for _ in range(limit):
        st = pg.evaluate("""({ mode: app.mode, phase: app.phase, picker: !document.getElementById('modeModal').classList.contains('hidden'),
          brief: typeof ChaseBrief !== 'undefined' && ChaseBrief.open, skip: !!(document.getElementById('cruiseSkipBtn') || {}).offsetParent })""")
        if st['picker']: pg.tap('.gm-go')
        elif st['mode'] == 'mountPick': pg.tap('#mpGo')
        elif st['mode'] == 'bossIntro': pg.evaluate('finishBossIntroAndStartChase()')
        elif st['brief']: pg.evaluate("(() => { const b = document.querySelector('#chaseBrief button'); if (b) b.click(); })()")
        elif st['mode'] == 'driving' and st['phase'] == 'cruise':
            if st['skip']: pg.tap('#cruiseSkipBtn')
            else: pg.evaluate("app.keys.up = true")           # the free-ride lesson moves on by itself
        elif st['mode'] == 'driving' and st['phase'] == 'chase': return win(pg)
        elif st['mode'] == 'globe' and (pg.evaluate("!!Story.active")): pg.mouse.click(420, 200)   # the opening pages
        pg.wait_for_timeout(1500)
    return False


BOOT_FAULTS = {
    'writes throw from the start (storage full)': "__fault.write = 'throw';",
    'writes ignored from the start': "__fault.write = 'ignore';",
    'reads throw from the start': "__fault.read = 'throw';",
    'no storage at all (blocked by the browser)': "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });",
    'storage is null (a web view without it)': "Object.defineProperty(window, 'localStorage', { get() { return null; } });",
}


def family_boot(b):
    """Storage is broken before the game starts: it still starts, plays a city to the end, and says once that it cannot save."""
    for fi, (fault, js) in enumerate(BOOT_FAULTS.items()):
        ctx = b.new_context(**VIEWPORT)
        if 'localStorage' not in js: ctx.add_init_script(FAULT_JS)
        ctx.add_init_script(js)
        ctx.add_init_script("window.__toasts = []; addEventListener('DOMContentLoaded', () => { const el = document.getElementById('cloudToast'); if (el) new MutationObserver(() => { if (el.textContent) window.__toasts.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); });")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:240]))
        pg.goto(URL)
        ok = wait_for(pg, "typeof app !== 'undefined' && app.mode === 'globe'", 60000)
        if not ok:
            note('boot', fault, 'the game does not start', {'errors': errs[:3], 'standby': pg.evaluate("!!document.getElementById('tabLockNotice')")})
            checks[f'boot_{fi}_starts'] = False; ctx.close(); continue
        pg.wait_for_timeout(1500)
        played = False
        try:
            played = first_city(pg)
        except Exception as e:
            note('boot', fault, 'the game stopped while playing', str(e)[:200])
        told = pg.evaluate("(window.__toasts || []).slice()")
        print('boot:', fault, '| played', played, '| told', told[:3], flush=True)
        shown_notice = pg.evaluate("(() => { const el = document.getElementById('cloudToast'); return el ? el.textContent : ''; })()")
        if not played: note('boot', fault, 'a city cannot be played to the end', {'mode': view_safe(pg).get('cleared'), 'errors': errs[:3]})
        if errs: note('boot', fault, 'errors', errs[:3])
        if played and not told and not shown_notice: note('boot', fault, 'the player wins a city that will not be kept and is not told', None)
        checks[f'boot_{fi}_plays'] = bool(played) and not errs
        ctx.close()


def family_garbage(b):
    """One stored value is damaged at the start: the game starts, keeps the rest and can save."""
    ctx, pg, errs = open_page(b, SEASONED, 'garbage session')
    to_chase(pg, 0); win(pg); buy_first_part(pg); options(pg, 1)
    pg.wait_for_timeout(2600)
    good_snap, good_view = dump(pg), view(pg)
    ctx.close()
    damage = ['{', '', 'null', '[]', '"x"', '{"a":', '0', 'true', '{"__proto__":{"x":1}}', '\u0000\uffff', 'x' * 20000]
    total = bad = 0
    for key in sorted(good_snap):
        if key in ('globerun_tab_owner',): continue
        for g in damage:
            snap = dict(good_snap); snap[key] = g
            ctx2 = b.new_context(**VIEWPORT); ctx2.add_init_script(FAULT_JS); ctx2.add_init_script(restore_script(snap))
            pg2 = ctx2.new_page(); e2 = []
            pg2.on('pageerror', lambda e: e2.append(str(e)[:240]))
            pg2.goto(URL)
            ok = wait_for(pg2, "typeof app !== 'undefined' && app.mode === 'globe'", 30000)
            total += 1
            where = f'{key.replace("globerun_", "")} = {g[:24]!r}'
            if not ok or e2:
                bad += 1; note('garbage', where, 'the game does not start cleanly', {'reached_globe': ok, 'errors': e2[:2]}); ctx2.close(); continue
            pg2.wait_for_timeout(300)
            v = json.loads(pg2.evaluate(VIEW_JS))
            info = pg2.evaluate("({ readOnly: !!SaveStore.readOnly, canWrite: TabLock.canWrite(), repaired: SaveStore.repaired.slice() })")
            # everything but the damaged value's own part of the view is as it was
            own = OWN.get(key, ())
            d = [x for x in lost(good_view, v) if not any(x[0] == o or x[0].startswith(o + '.') for o in own)]
            if d: bad += 1; note('garbage', where, 'damage to one value cost another', [{'at': p_, 'was': x, 'now': y} for p_, x, y in d[:5]])
            elif info['readOnly'] or not info['canWrite']: bad += 1; note('garbage', where, 'the game starts but cannot save', info)
            ctx2.close()
    stats['garbage_boots'] = total
    checks['garbage_never_spreads'] = bad == 0
    print('garbage:', total - bad, 'of', total, 'damaged starts are clean', flush=True)


# The part of the view each stored value feeds (damage to it may cost that part, nothing else).
OWN = {
    'globerun_cleared_v7': ('cleared', 'trophies', 'lockedNext'), 'globerun_stars_v1': ('stars',), 'globerun_boss_records_v7': ('records', 'trophies'),
    'globerun_special_v1': ('special',), 'globerun_parts_v1': ('parts',), 'globerun_mode_v1': ('mode',), 'globerun_trophies_v1': ('trophies',),
    'globerun_trophy_witness_v1': ('trophies',), 'globerun_story_v1': ('story',), 'globerun_journey_v1': ('journey',), 'globerun_tourstory_v1': ('radio',),
    'globerun_pace_v1': ('pace',), 'globerun_hints': ('hints',), 'globerun_locked_next_v8': ('lockedNext',), 'globerun_training_v1': ('trained', 'coach'),
    'globerun_training_best': ('trainingBest',), 'globerun_coach_v1': ('coach',), 'globerun_first_guide_v1': ('guide',), 'globerun_chase_brief_v1': ('brief',),
    'globerun_garage_hint': ('garageHint',), 'globerun_clears': ('clears',), 'globerun_lang_v6': ('lang',), 'globerun_gfx_tier': ('gfx',),
    'globerun_comfort_v1': ('comfort',), 'globerun_autofly': ('autoFly',), 'globerun_autogas': ('autoGas',),
    'globerun_newgame_at': ('tour', 'cleared', 'stars', 'special', 'parts', 'mode', 'story', 'journey', 'radio', 'lockedNext', 'garageHint', 'trophies'),
    'globerun_save_v': (), 'globerun_save_backup': (), 'globerun_tour_reset_v1': (),
}


def family_tabs(b):
    """A second tab opens while the first plays; the first is taken back: one tab plays, nothing is written by the other, nothing is lost."""
    ctx = b.new_context(**VIEWPORT); ctx.add_init_script(FAULT_JS); ctx.add_init_script(SEASONED)
    e1, e2 = [], []
    a = ctx.new_page(); a.on('pageerror', lambda e: e1.append(str(e)[:240]))
    a.goto(URL); wait_for(a, "typeof app !== 'undefined' && app.mode === 'globe'", 120000); a.wait_for_timeout(1000)
    reached = to_chase(a, 0)
    a.wait_for_timeout(1500)
    shown_a = view(a)
    # the second tab opens in the middle of the first one's chase
    bpg = ctx.new_page(); bpg.on('pageerror', lambda e: e2.append(str(e)[:240]))
    bpg.goto(URL); ok_b = wait_for(bpg, "typeof app !== 'undefined' && app.mode === 'globe'", 120000); bpg.wait_for_timeout(1500)
    a.bring_to_front(); a.wait_for_timeout(2500)
    standby_a = a.evaluate("!!document.getElementById('tabLockNotice')")
    checks['tabs_first_tab_stands_by'] = standby_a
    if not standby_a: note('tabs', 'second tab opened mid chase', 'the first tab did not stand by', {'mode': a.evaluate("typeof app !== 'undefined' ? app.mode : null")})
    # the second tab plays and wins
    bpg.bring_to_front()
    won = to_chase(bpg, 0) and win(bpg)
    checks['tabs_second_tab_wins'] = bool(reached and ok_b and won)
    bought = buy_first_part(bpg); bpg.wait_for_timeout(2600)
    shown_b, snap_b = view(bpg), dump(bpg)
    # the first tab is taken back: it starts from what the second one saved
    a.bring_to_front(); a.wait_for_timeout(500)
    if standby_a:
        a.tap('#tabLockTakeOver')
        back = wait_for(a, "typeof app !== 'undefined' && app.mode === 'globe' && !document.getElementById('tabLockNotice')", 60000)
        checks['tabs_first_tab_takes_back'] = back
        if back:
            a.wait_for_timeout(1500)
            d = lost(shown_b, view(a))
            if d: note('tabs', 'first tab taken back', 'it does not show what the second tab saved', [{'at': p_, 'second': x, 'first': y} for p_, x, y in d[:6]])
            checks['tabs_nothing_lost_on_take_back'] = not d
            bpg.bring_to_front(); bpg.wait_for_timeout(2500)
            checks['tabs_second_tab_stands_by_in_turn'] = bpg.evaluate("!!document.getElementById('tabLockNotice')")
        else:
            note('tabs', 'take back', 'the first tab did not come back to the globe', {'errors': e1[:3]})
    if e1 or e2: note('tabs', 'session', 'errors', (e1 + e2)[:4])
    ctx.close()


def view_safe(pg):
    try: return view(pg)
    except Exception as e: return {'error': str(e)[:120]}


with sync_playwright() as p:
    br = p.chromium.launch(args=GL)
    if 'kill' in FAMILIES: family_kill(br)
    if 'torn' in FAMILIES: family_torn(br)
    if 'storage' in FAMILIES: family_storage(br)
    if 'dead' in FAMILIES: family_storage(br, dead=True)
    if 'boot' in FAMILIES: family_boot(br)
    if 'garbage' in FAMILIES: family_garbage(br)
    if 'tabs' in FAMILIES: family_tabs(br)
    if 'network' in FAMILIES: family_network(br)
    if 'crash' in FAMILIES: family_crash(br)
    br.close()

checks['nothing_shown_is_lost'] = not findings
json.dump({'checks': checks, 'stats': stats, 'findings': findings}, open(f'{OUT}/durability.json', 'w'), indent=1, ensure_ascii=False)
print(json.dumps({'checks': checks, 'stats': stats, 'errors': errors}, ensure_ascii=False))
fails = [k for k, v in checks.items() if v is not True]
print('FAIL:' if fails or findings else 'OK:', fails, 'findings', len(findings))
sys.exit(1 if fails or findings else 0)
