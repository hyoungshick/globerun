"""Bot runs of the two bonus stages (Ring Rush, Monster Escape).

usage: python3 tools/qa/bonus_sim.py RUNS rings|escape [car,hippo] [casual]
Ring Rush bot flies at the nearest ring roughly ahead; Escape bot drives the road graph,
preferring the straightest exit at every junction. Prints per-run results and a summary.
"""
import json, sys
from playwright.sync_api import sync_playwright

import os
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3
which = sys.argv[2] if len(sys.argv) > 2 else 'rings'
mounts = (sys.argv[3] if len(sys.argv) > 3 else 'car').split(',')
skill = sys.argv[4] if len(sys.argv) > 4 else 'casual'

RUN = r"""
async ([which, skill, seed]) => {
  window.requestAnimationFrame = () => 0; RenderFX.render = () => {};
  window.__simNow = performance.now() + 1000;
  const stepT = (ms) => { window.__simNow += ms; tick(window.__simNow); };
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const prof = { novice: { noise: 0.5, react: 0.35, avoid: 0.35, boost: 0.3 }, casual: { noise: 0.25, react: 0.18, avoid: 0.65, boost: 0.7 }, expert: { noise: 0.08, react: 0.06, avoid: 0.9, boost: 1 } }[skill];
  let guard = 0;
  while (app.phase !== 'bonus' && guard++ < 60 * 8) stepT(16.7);
  let gapSum = 0, gapN = 0, near40 = 0; const gapLog = []; let frames = 0, react = 0, steerCmd = 0, edge = null, fwd = true, target = null, minGap = 999;
  const pickNextEdge = (nodeIdx, fromE) => {
    const nd = world.nodes[nodeIdx];
    const opts = nd.adj.filter((ei) => ei !== fromE);
    if (!opts.length) return { e: fromE, fwd: world.edges[fromE].a === nodeIdx };
    let best = null, bestScore = -9;
    for (const ei of opts) {
      const e = world.edges[ei], f = e.a === nodeIdx;
      const ox = (f ? e.bx - e.ax : e.ax - e.bx) / e.len, oz = (f ? e.bz - e.az : e.az - e.bz) / e.len;
      const score = ox * Math.sin(app.heading) + oz * Math.cos(app.heading) + (rnd() - 0.5) * 0.8;
      if (score > bestScore) { bestScore = score; best = { e: ei, fwd: f }; }
    }
    return best;
  };
  while (app.mode === 'driving' && frames < 60 * 80) {
    frames++;
    let tx, tz;
    if (which === 'rings') {
      let best = null, bs = 1e9;
      for (const r of RingRush.rings) {
        if (r.got) continue;
        const dx = r.x - app.px, dz = r.z - app.pz, d = Math.hypot(dx, dz);
        let a = Math.atan2(dx, dz) - app.heading; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
        if (Math.abs(a) > 1.3 && d < 25) continue;  // missed it: a driver lets it go
        const sc = d * (1 + Math.abs(a) * 2.2);
        if (sc < bs) { bs = sc; best = r; }
      }
      if (!best) { const r = RingRush.rings.find((q) => !q.got); if (!r) break; best = r; }
      tx = best.x; tz = best.z;
    } else {
      if (!edge) {
        // Start on the nearest edge, heading the way the mount faces.
        let be = 0, bd = 1e9;
        world.edges.forEach((e, i) => { const t = Math.max(0, Math.min(1, ((app.px - e.ax) * e.dx + (app.pz - e.az) * e.dz) / e.lenSq)); const d = Math.hypot(e.ax + e.dx * t - app.px, e.az + e.dz * t - app.pz); if (d < bd) { bd = d; be = i; } });
        const e = world.edges[be];
        edge = be; fwd = (e.dx * Math.sin(app.heading) + e.dz * Math.cos(app.heading)) > 0;
      }
      const e = world.edges[edge];
      const ex = fwd ? e.bx : e.ax, ez = fwd ? e.bz : e.az;
      if (Math.hypot(ex - app.px, ez - app.pz) < 10) { const nx = pickNextEdge(fwd ? e.b : e.a, edge); edge = nx.e; fwd = nx.fwd; }
      const e2 = world.edges[edge];
      tx = fwd ? e2.bx : e2.ax; tz = fwd ? e2.bz : e2.az;
      { const g = BonusEscape.b ? Math.hypot(app.px - BonusEscape.b.x, app.pz - BonusEscape.b.z) : 999; minGap = Math.min(minGap, g); gapSum = (gapSum || 0) + g; gapN = (gapN || 0) + 1; if (g < 40) near40 = (near40 || 0) + 1; if (frames % 120 === 0) gapLog.push(Math.round(g) + (BonusEscape.leap ? 'L' : '') + '/' + Math.round(BonusEscape.spd) + '/' + Math.round(Math.abs(app.speed))); }
    }
    const fx = Math.sin(app.heading), fz = Math.cos(app.heading);
    let avoid = 0;
    if (rnd() < prof.avoid) for (const ac of world.aiCars) {
      if (ac.soft) continue;
      const dx = ac.mesh.position.x - app.px, dz = ac.mesh.position.z - app.pz;
      const along = dx * fx + dz * fz, lat = dx * fz - dz * fx;
      if (along > 2 && along < 16 + Math.abs(app.speed) * 0.4 && Math.abs(lat) < 3.0) { avoid = lat > 0 ? 1 : -1; break; }
    }
    // Escape: a driver who sees the red circle steers out from under it, drives round the Titan
    // when it stands ahead, and dashes when it roars into a charge (as often as the profile allows).
    if (which === 'escape' && BonusEscape.b) {
      const L = BonusEscape.leap, B = BonusEscape.b;
      const dodge = (x, z, r) => { const dx = x - app.px, dz = z - app.pz, along = dx * fx + dz * fz, lat = dx * fz - dz * fx; return (along > -4 && along < 70 && Math.abs(lat) < r) ? (lat > 0 ? -1 : 1) : 0; };
      if (L && rnd() < prof.avoid + 0.25) avoid = dodge(L.x1, L.z1, BonusEscape.P.leap.r + 2.5) || avoid;
      else if (!L) avoid = dodge(B.x, B.z, 6) || avoid;
      const C = BonusEscape.charge;
      if (C && app.boostGauge >= 30 && app.boostTimer <= 0 && rnd() < prof.boost * 0.08) PhysicsArena.activateDashSurge();
      else if (C && C.t > BonusEscape.P.charge.warn * 0.5 && rnd() < prof.avoid) {
        // swerve out of its line: steer to the side of the road away from the Titan's heading
        const lat = (app.px - B.x) * Math.cos(B.yaw) - (app.pz - B.z) * Math.sin(B.yaw);
        if (Math.abs(lat) < 6) avoid = lat >= 0 ? -1 : 1;
      }
    }
    let diff = Math.atan2(tx - app.px, tz - app.pz) - app.heading;
    while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    react -= 1 / 60;
    if (react <= 0) { react = prof.react * (0.5 + rnd()); const n = diff + (rnd() - 0.5) * prof.noise; steerCmd = avoid || (n > 0.15 ? 1 : (n < -0.15 ? -1 : 0)); }
    app.keys.up = Math.abs(diff) < 0.7 || Math.abs(app.speed) < 25;
    app.keys.down = Math.abs(diff) > 1.4 && Math.abs(app.speed) > 40;
    app.keys.left = steerCmd > 0; app.keys.right = steerCmd < 0;
    if (app.boostGauge >= 30 && Math.abs(diff) < 0.25 && app.boostTimer <= 0 && rnd() < prof.boost * 0.03) PhysicsArena.activateDashSurge();
    stepT(16.7);
  }
  const res = { won: !!app.lastRunWon, time: +(frames / 60).toFixed(1), hearts: app.hearts, maxHearts: app.maxHearts, mode: app.mode };
  if (which === 'rings') Object.assign(res, { got: RingRush.got, goal: RingRush.goal, total: RingRush.total });
  else Object.assign(res, { hitsBy: BonusEscape.hitsBy, hits: BonusRunner.hits, minGap: Math.round(minGap), avgGap: Math.round(gapSum / Math.max(1, gapN)), near40: +(near40 / Math.max(1, gapN)).toFixed(2), gapLog: gapLog.join(' ') });
  res.perks = SpecialStages.perks();
  return res;
}
"""

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for mount in mounts:
        out = []
        for r in range(runs):
            pg = br.new_page(viewport={'width': 640, 'height': 360}); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(2500)
            pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); localStorage.removeItem('globerun_special_v1'); window.__qaSkipPick=true")
            pg.evaluate(f"pickMount('{mount}', false); app.activeCity = {'RING_CITY' if which == 'rings' else 'BONUS_CITY'}; launchDiveIntoCity()")
            pg.wait_for_function("BonusRunner.active && app.phase==='bonusintro'", timeout=200000)
            st = pg.evaluate(RUN, [which, skill, r + 1])
            st['errs'] = errs[:2]
            print(mount, json.dumps(st), flush=True); out.append(st)
            pg.close()
        print('SUMMARY', mount, which, f"{sum(1 for o in out if o['won'] if which=='escape') if which=='escape' else sum(1 for o in out if o['got'] >= o['goal'])}/{len(out)}", flush=True)
    br.close()
