"""After GO the monster waits where it stands until the ride comes close (StageFlow phase 'hunt'); the chase and
its clock start there. A script that needs the chase drives up to it the short way: reach() puts the ride on the
monster's own road, inside the distance at which it runs, and waits for the chase."""
REACH = """(() => { if (typeof StageFlow === 'undefined' || app.phase !== 'hunt' || !world.boss) return false;
  const b = world.boss, e = world.edges[b.edgeIdx]; if (!e) return false;
  const ux = e.dx / e.len, uz = e.dz / e.len, s = b.t * e.len > 55 ? -1 : 1, d = Math.max(12, Math.min(50, (s < 0 ? b.t : 1 - b.t) * e.len - 3));
  app.px = b.x + ux * s * d; app.pz = b.z + uz * s * d; app.heading = Math.atan2(-ux * s, -uz * s); return true; })()"""


def reach(pg, timeout=60000):
    """Waits for the hunt or the chase; in the hunt, drives up to the monster. True once the chase is on."""
    try:
        pg.wait_for_function("app.phase==='hunt' || app.phase==='chase'", timeout=timeout)
        pg.evaluate(REACH)
        pg.wait_for_function("app.phase==='chase'", timeout=timeout)
        return True
    except Exception:
        return False
