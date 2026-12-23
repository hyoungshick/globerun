import os
"""Headless difficulty simulator for GlobeRun.

Runs scripted bot chases with rendering stubbed out and the game loop stepped
manually at 60 Hz, so a 60 s stage takes a few seconds. Reports win rate,
clear time, hearts lost, traffic hits and boss hits per stage step and mount.

Usage: python3 tools/qa/sim.py [runs_per_cell] [steps,comma] [mounts,comma] [skill]
  skill: novice | casual | expert  (reaction noise, boost and skill usage)
SIM_SEED=100 starts the seeds at 101, for a second, independent sample.
Needs a local server (python3 -m http.server 8080) and Playwright.
"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3
steps = [int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else '0,4,8,12').split(',')]
mounts = (sys.argv[3] if len(sys.argv) > 3 else 'car,hippo').split(',')
skill = sys.argv[4] if len(sys.argv) > 4 else 'casual'

SETUP = r"""
() => {
  window.requestAnimationFrame = () => 0;           // stop the real loop; we step it manually
  RenderFX.render = () => {};
  window.__simNow = performance.now() + 1000;
  localStorage.setItem('globerun_coach_v1', '1');
  return true;
}
"""

RUN = r"""
async ([cityIdx, step, mount, skill, seed]) => {
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const prof = { novice: { noise: 0.5, react: 0.35, boost: 0.35, skill: 0.2, avoid: 0.35 },
                 casual: { noise: 0.25, react: 0.18, boost: 0.7, skill: 0.6, avoid: 0.65 },
                 expert: { noise: 0.08, react: 0.06, boost: 1.0, skill: 1.0, avoid: 0.9 } }[skill];
  app.clearedRegions = {};
  const C = cityIdx < 0 ? FINAL_CITY : GLOBE_CITIES[cityIdx];
  const others = GLOBE_CITIES.filter((c) => c !== C);
  for (let i = 0; i < step && i < others.length; i++) app.clearedRegions[others[i].id] = true;
  if (window.__simParts != null) { const L = window.__simParts; Parts.state.engine = L; Parts.state.body = L; Parts.state.ram = L; Object.keys(Parts.state.core).forEach((k) => { Parts.state.core[k] = Math.min(2, L); }); }
  if (window.__simMode && typeof GameMode !== 'undefined') GameMode.state.id = window.__simMode;
  pickMount(mount, false);
  app.activeCity = C; focusGlobeOnCity(C, false, true);
  app.timeIdx = 0; app.weatherIdx = 0;
  await buildCityOpenWorld(C);
  enterBossIntroCutscene();
  const stepT = (ms) => { window.__simNow += ms; tick(window.__simNow); };
  for (let i = 0; i < 20; i++) stepT(16.7);
  finishBossIntroAndStartChase();
  if (window.__simTraceOn) window.__simTrace = [];
  const stats = { trafficHits: 0, bossHits: 0, heartsStart: app.hearts, maxHearts: app.maxHearts, bossHpStart: world.boss.maxHp };
  const origLose = PhysicsArena.losePlayerHearts.bind(PhysicsArena);
  stats.sources = {};
  PhysicsArena.losePlayerHearts = function (d, x, z, sl) {
    if (app.invulnTimer <= 0 && app.mode === 'driving' && d > 0) {
      const ln = ((new Error().stack || '').split('\n')[2] || '').match(/:(\d+):\d+\)?$/);
      const key = ln ? ln[1] : '?';
      stats.sources[key] = (stats.sources[key] || 0) + 1;
    }
    return origLose(d, x, z, sl);
  };
  let prevHp = world.boss.hp, react = 0, steerCmd = 0, frames = 0;
  stats.gauge = 0; stats.cityGauge = 0; let gPrev = app.boostGauge || 0;
  if (typeof CityLife !== 'undefined' && !window.__cityGain) { window.__cityGain = MountSkills.gain; MountSkills.gain = function (n, x, z) { const from = new Error().stack || '', b = app.boostGauge; const r = window.__cityGain.call(this, n, x, z); if (/_flockStep|_crateStep/.test(from)) window.__cityGauge = (window.__cityGauge || 0) + app.boostGauge - b; return r; }; }
  window.__cityGauge = 0;
  while ((app.mode === 'driving' || app.mode === 'duelStandoff') && frames < 60 * (cityIdx < 0 ? 130 : 90)) {
    // The final duel's break-and-transform cut runs on the wall clock: skip through it.
    if (app.mode === 'duelStandoff') { if (FinalDuel.so) FinalDuel.so.t0 -= 400; stepT(16.7); stats.cuts = (stats.cuts || 0) + 1; continue; }
    frames++;
    const b = world.boss;
    if (!b) break;
    // Target: next GPS route point towards the boss, else the boss itself
    let tx = b.x, tz = b.z;
    const gp = world.gpsPathPoints;
    if (gp && gp.length > 1 && cityIdx >= 0) {
      for (let k = 0; k < gp.length; k++) { const p = gp[k]; const d = Math.hypot(p.x - app.px, p.z - app.pz); if (d > 14) { tx = p.x; tz = p.z; break; } }
    }
    if (Math.hypot(b.x - app.px, b.z - app.pz) < 45) { tx = b.x; tz = b.z; }
    // Traffic avoidance
    const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
    let avoid = 0;
    if (rnd() < prof.avoid) {
      for (const ac of world.aiCars) {
        if (ac.soft) continue;
        const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
        const along = dx * fx + dz * fz, lat = dx * fz - dz * fx;
        if (along > 2 && along < 16 + Math.abs(app.speed) * 0.4 && Math.abs(lat) < 3.0) { avoid = lat > 0 ? 1 : -1; break; }
      }
    }
    // Final duel: a person reads the red warnings. Step out of a charge lane, and roll when a
    // circle, ring or beam is about to land (as often as this skill level reacts).
    if (typeof FinalDuel !== 'undefined' && FinalDuel.b === b && rnd() < prof.avoid) {
      const F = FinalDuel, dxp = app.px - b.x, dzp = app.pz - b.z, dd = Math.hypot(dxp, dzp);
      let roll = false;
      if (F.state === 'aim' || F.state === 'lunge') {
        const yaw = F.state === 'lunge' ? F.lungeYaw : b.yaw;
        const along = dxp * Math.sin(yaw) + dzp * Math.cos(yaw), lat = dxp * Math.cos(yaw) - dzp * Math.sin(yaw);
        if (along > 0 && Math.abs(lat) < 11) { tx = app.px + Math.cos(yaw) * (lat >= 0 ? 30 : -30); tz = app.pz - Math.sin(yaw) * (lat >= 0 ? 30 : -30); if (F.state === 'lunge' && dd < 26) roll = true; }
      }
      if ((F.zones || []).some((k) => !k.ice && k.t < 0.35 && Math.hypot(app.px - k.x, app.pz - k.z) < k.r + 0.5)) roll = true;
      if ((F.rings || []).some((r) => r.delay <= 0 && !r.hit && Math.abs(dd - r.r) < 5 && Math.hypot(app.px - r.x, app.pz - r.z) > 1)) roll = true;
      (F.mines || []).forEach((m) => {
        const vx = m.x - app.px, vz = m.z - app.pz, along = vx * Math.sin(app.heading) + vz * Math.cos(app.heading), lat = vx * Math.cos(app.heading) - vz * Math.sin(app.heading);
        if (along > 0 && along < 16 && Math.abs(lat) < 4.5) { const s2 = lat >= 0 ? -1 : 1; tx = app.px + Math.sin(app.heading) * 10 + Math.cos(app.heading) * 6 * s2; tz = app.pz + Math.cos(app.heading) * 10 - Math.sin(app.heading) * 6 * s2; }
      });
      // The pounce: roll just before it lands, if this pounce was read in time (decided once for each).
      if (F.leap && F.state === 'leapAir' && F.leap.seen === undefined) F.leap.seen = rnd() < 0.8;
      if (F.leap && F.leap.seen && F.state === 'leapAir' && (1 - F.leap.k) * F.LEAP.air < 0.3 && Math.hypot(app.px - F.leap.x1, app.pz - F.leap.z1) < F.LEAP.r + 1) roll = true;
      if (F.state === 'beam') { let off = Math.atan2(dxp, dzp) - F.beamYaw; off = Math.atan2(Math.sin(off), Math.cos(off)); if (Math.abs(off) < 0.22 && off * F.beamDir > -0.05) roll = true; }
      if (roll && !MountSkills.dodging() && app.boostGauge >= 10 && rnd() < 0.5) { MountSkills.dodge(rnd() < 0.5 ? 1 : -1); stats.dodges = (stats.dodges || 0) + 1; }
    }
    let desired = Math.atan2(tx - app.px, tz - app.pz);
    let diff = desired - app.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    react -= 1 / 60;
    if (react <= 0) {
      react = prof.react * (0.5 + rnd());
      const noisy = diff + (rnd() - 0.5) * prof.noise;
      steerCmd = avoid !== 0 ? avoid : (noisy > 0.15 ? 1 : (noisy < -0.15 ? -1 : 0));
    }
    // Ease off the throttle in sharp turns like a person would
    app.keys.up = Math.abs(diff) < 0.7 || Math.abs(app.speed) < 25;
    app.keys.down = Math.abs(diff) > 1.4 && Math.abs(app.speed) > 40;
    app.keys.left = steerCmd > 0; app.keys.right = steerCmd < 0;
    const dist = Math.hypot(b.x - app.px, b.z - app.pz);
    if (app.boostGauge >= 30 && (app.boostGauge < 99.5 || rnd() < prof.skill) && dist < 55 && Math.abs(diff) < 0.25 && app.boostTimer <= 0 && rnd() < prof.boost * 0.05) PhysicsArena.activateDashSurge();
    // Dodge roll: react to a shot, hazard or charge closing in (costs 10% gauge).
    if (!MountSkills.dodging() && app.boostGauge >= 10 && rnd() < prof.avoid * 0.25) {
      const near = (world.bossProjectiles || []).some((q) => q.active && Math.hypot(q.x - app.px, q.z - app.pz) < 5) ||
        MonsterKit.hazards.some((h) => h.kind !== 'oil' && Math.hypot(h.x - app.px, h.z - app.pz) < 5) ||
        (b.life && b.life.charge && b.life.charge.phase === 'run' && dist < 10);
      if (near) { MountSkills.dodge(rnd() < 0.5 ? 1 : -1); stats.dodges = (stats.dodges || 0) + 1; }
    }
    const jb = window.__simJumps && world.boss, j0 = jb ? { x: world.boss.x, z: world.boss.z, e: world.boss.edgeIdx, t: world.boss.t, off: BossNav.offT || 0, ch: !!(world.boss.life && world.boss.life.charge), mv: world.boss.life && world.boss.life.move } : null;
    stepT(16.7);
    if (j0 && world.boss) {
      const B = world.boss, d = Math.hypot(B.x - j0.x, B.z - j0.z), lim = Math.max(2.0, Math.abs(B.curSpd || 0) * 0.0167 * 2.5 + 0.6);
      if (d > lim && !B.defeated && app.mode === 'driving') (stats.jumps = stats.jumps || []).push({ t: +(frames / 60).toFixed(1), d: +d.toFixed(1), spd: +(B.curSpd || 0).toFixed(1), e0: j0.e, e1: B.edgeIdx, t0: +j0.t.toFixed(2), t1: +B.t.toFixed(2), offReset: j0.off > 2.9 && (BossNav.offT || 0) < 0.1, ch0: j0.ch, ch1: !!(B.life && B.life.charge), mv0: j0.mv || null, mv1: (B.life && B.life.move) || null, lift: +((B.life && B.life.lift) || 0).toFixed(1), uturn: +(B.uturnTimer || 0).toFixed(2), dir: B.dir, knock: +Math.hypot(B.knockDispX || 0, B.knockDispZ || 0).toFixed(1), stun: +(B.stunTimer || 0).toFixed(1), evade: +(B.evadeTimer || 0).toFixed(2) });
    }
    if (cityIdx < 0 && FinalDuel.b) { if (FinalDuel.form === 2 && stats.form !== 2) { stats.form2At = +(frames / 60).toFixed(1); prevHp = world.boss.hp; } stats.form = FinalDuel.form; }
    if (app.boostGauge > gPrev) stats.gauge += app.boostGauge - gPrev; gPrev = app.boostGauge;
    if (world.boss && world.boss.hp < prevHp) { stats.bossHits++; if (cityIdx < 0) { const k = stats.form === 2 ? 'dm2' : 'dm1'; (stats[k] = stats[k] || []).push(Math.round(prevHp - world.boss.hp)); } if (stats.form === 2) stats.f2hits = (stats.f2hits || 0) + 1; prevHp = world.boss.hp; }
    if (cityIdx < 0 && FinalDuel.form === 2 && frames % 60 === 0) { const b = world.boss; stats.f2d = (stats.f2d || []); if (stats.f2d.length < 40) stats.f2d.push(Math.round(Math.hypot(app.px - b.x, app.pz - b.z)) + ':' + FinalDuel.state[0]); }
    if (frames % 60 === 0 && b) { stats._bp = stats._bp || []; stats._bp.push([b.x, b.z]); stats._edges = stats._edges || {}; stats._edges[b.edgeIdx] = 1; if (!BossNav.inMain(world.edges[b.edgeIdx])) stats.offMain = (stats.offMain || 0) + 1; } if (window.__btrace && frames % 30 === 0 && b) { const e = world.edges[b.edgeIdx]; (stats.bt = stats.bt || []).push([Math.round(frames/60*10)/10, b.edgeIdx, +b.t.toFixed(2), b.dir, e ? world.nodes[e.a].adj.length + '/' + world.nodes[e.b].adj.length : '-', e ? Math.round(e.len) : 0, Math.round(b.curSpd || 0), Math.round(dist), b.aiState, b.life && b.life.move, (b.stunTimer > 0 ? 'S' : '')].join(' ')); }
    if (window.__simTrace && frames % 60 === 0) window.__simTrace.push([frames / 60, Math.round(dist), Math.round(app.speed * 2.65), app.hearts, Math.round(diff * 100) / 100, (world.gpsPathPoints || []).length]);
  }
  // Let the finale/result settle
  for (let i = 0; i < 30; i++) stepT(16.7);
  stats.won = !!app.lastRunWon;
  stats.gauge = Math.round(stats.gauge); stats.cityGauge = Math.round(window.__cityGauge || 0);
  stats.perfect = (app.telemetry && app.telemetry.perfectDodges) || 0;
  stats.time = +(frames / 60).toFixed(1);
  stats.heartsLost = +(stats.heartsStart - app.hearts).toFixed(2);
  stats.seaRuns = (typeof SeaRun !== 'undefined') ? SeaRun.loops + (SeaRun.active() ? 0.5 : 0) : 0;
  stats.crashes = app.telemetry.crashesTaken || 0;
  stats.bossHpLeft = world.boss ? Math.round(world.boss.hp) : 0;
  if (cityIdx < 0) stats.causes = JSON.stringify(FinalDuel.hurtLog || {});
  stats.timeLeft = +Math.max(0, app.timeLeft).toFixed(1);
  if (stats._bp && stats._bp.length > 3) {   // how much of the city the monster used
    const P = stats._bp, xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
    stats.roamSpan = Math.round(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)));
    let back = 0; for (let i = 20; i < P.length; i++) { for (let j = 0; j <= i - 20; j++) if (Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) < 50) { back++; break; } }
    stats.revisit = +(back / Math.max(1, P.length - 20)).toFixed(2);
    stats.edgesSeen = Object.keys(stats._edges).length;
    // longest time (s) the monster stayed within 70 m of where it had been
    let stay = 0; for (let i = 0; i < P.length; i++) { let j = i; while (j + 1 < P.length && Math.hypot(P[j + 1][0] - P[i][0], P[j + 1][1] - P[i][1]) < 70) j++; stay = Math.max(stay, j - i); }
    stats.maxStay = stay;
  }
  delete stats._bp; delete stats._edges;
  stats.heartsLeft = app.hearts;
  stats.bossFrac = world.boss && world.boss.maxHp ? +(Math.max(0, world.boss.hp) / world.boss.maxHp).toFixed(2) : 0;
  stats.traffic = world.aiCars.length;
  if (window.__simTrace) stats.trace = window.__simTrace;
  app.keys.up = app.keys.left = app.keys.right = false;
  return stats;
}
"""

results = {}
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for mount in mounts:
        for step in steps:
            cell = []
            for r in range(runs):
                pg = br.new_page(viewport={'width': 640, 'height': 360})
                errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto(BASE + '?notitle&gfx=low')
                pg.wait_for_load_state('load'); pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipPick = true")
                pg.wait_for_timeout(2500)
                pg.evaluate(SETUP)
                if os.environ.get('SIM_BTRACE'): pg.evaluate('window.__btrace = 1')
                if os.environ.get('SIM_JUMPS'): pg.evaluate('window.__simJumps = 1')
                if os.environ.get('SIM_MODE'): pg.evaluate('(m) => { window.__simMode = m; }', os.environ['SIM_MODE'])
                if os.environ.get("SIM_PARTS"): pg.evaluate("(L) => { window.__simParts = L; }", int(os.environ["SIM_PARTS"]))
                city = [0, 2, 4, 6, 7, 11, 14][(r + step) % 7]
                if os.environ.get('SIM_CITY') == 'final':
                    city = -1
                elif os.environ.get('SIM_CITY'):
                    city = pg.evaluate("(id) => GLOBE_CITIES.findIndex((c) => c.id === id)", os.environ['SIM_CITY'])
                try:
                    st = pg.evaluate(RUN, [city, step, mount, skill, r + 1 + int(os.environ.get('SIM_SEED', '0'))])
                except Exception as e:
                    st = {'error': str(e)[:200]}
                st['city'] = city
                if errs: st['errs'] = errs[:2]
                cell.append(st)
                pg.close()
            won = [c for c in cell if c.get('won')]
            summary = {
                'win': f"{len(won)}/{len(cell)}",
                'avgTime': round(sum(c.get('time', 0) for c in won) / max(1, len(won)), 1),
                'heartsLost': round(sum(c.get('heartsLost', 0) for c in cell) / len(cell), 2),
                'seaRuns': round(sum(c.get('seaRuns', 0) for c in cell) / len(cell), 2),
                'crashes': round(sum(c.get('crashes', 0) for c in cell) / len(cell), 1),
                'bossHits': round(sum(c.get('bossHits', 0) for c in cell) / len(cell), 1),
                'roamSpan': round(sum(c.get('roamSpan', 0) for c in cell) / len(cell)), 'revisit': round(sum(c.get('revisit', 0) for c in cell) / len(cell), 2), 'edgesSeen': round(sum(c.get('edgesSeen', 0) for c in cell) / len(cell), 1),
                'bossHp': cell[0].get('bossHpStart'), 'traffic': cell[0].get('traffic'),
                # Tension: wins with little time or health left, losses with the monster nearly down.
                'leftOnWin': round(sum(c.get('timeLeft', 0) for c in won) / max(1, len(won)), 1),
                'clutchWins': sum(1 for c in won if c.get('timeLeft', 99) <= 12 or c.get('heartsLeft', 9) <= 1.5),
                'dodges': round(sum(c.get('dodges', 0) for c in cell) / len(cell), 1),
                'perfect': round(sum(c.get('perfect', 0) for c in cell) / len(cell), 1),
                'gauge': round(sum(c.get('gauge', 0) for c in cell) / len(cell)), 'cityGauge': round(sum(c.get('cityGauge', 0) for c in cell) / len(cell)), 'hpLeft': round(sum(c.get('bossFrac', 0) for c in cell) / len(cell), 2),
                'nearLosses': sum(1 for c in cell if not c.get('won') and c.get('bossFrac', 1) <= 0.3),
                'form2': sum(1 for c in cell if c.get('form') == 2), 'form2At': round(sum(c.get('form2At', 0) for c in cell if c.get('form2At')) / max(1, sum(1 for c in cell if c.get('form2At'))), 1)
            }
            results[f'{mount}@{step}'] = summary
            src = {}
            for c in cell:
                for k, v in (c.get('sources') or {}).items(): src[k] = src.get(k, 0) + v
            summary['src'] = dict(sorted(src.items(), key=lambda kv: -kv[1])[:5])
            if os.environ.get('SIM_DEBUG'):
                for c in cell: [print('   ', x) for x in (c.get('bt') or [])]; print('  run', c.get('won'), 'hp', c.get('bossHpLeft'), 'left', c.get('timeLeft'), 'lost', c.get('heartsLost'), 'f2at', c.get('form2At'), c.get('causes'), 'dm1', c.get('dm1'), 'dm2', c.get('dm2'))
            if os.environ.get('SIM_ROWS'):
                for c in cell: print('ROW', json.dumps({'mount': mount, 'step': step, 'city': c.get('city'), 'won': bool(c.get('won')), 'bossFrac': c.get('bossFrac'), 'timeLeft': c.get('timeLeft'), 'heartsLost': c.get('heartsLost'), 'hits': c.get('bossHits'), 'span': c.get('roamSpan'), 'revisit': c.get('revisit'), 'edges': c.get('edgesSeen'), 'stay': c.get('maxStay'), 'offMain': c.get('offMain', 0), 'time': c.get('time'), 'jumps': c.get('jumps', [])}), flush=True)
            print(mount, step, json.dumps(summary), [c.get('errs') or c.get('error') for c in cell if c.get('errs') or c.get('error')], flush=True)
    br.close()
