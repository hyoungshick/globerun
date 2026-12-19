"""Commentary and praise clips play from decoded WebAudio buffers, not <audio> elements.

The 26 short clips (vo_, mc_, fe_) used to be one <audio> element each. On Android every media
element is a media player of its own, and waking an idle one on play() stalled the frame mid-chase,
where these lines fire. Checks: no <audio> element is made for them, each clip decodes, plays into
the voice bus, reports paused/duration like before, and is stopped at a run boundary.
Prints {"checks": {...}} and exits non-zero on a failure.

Usage: python3 tools/qa/voice_buffers.py   (server on 8080, or GLOBERUN_URL)
"""
import sys, os, json
from playwright.sync_api import sync_playwright
url = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
INIT = r"""
window.__audioMade = [];
const A = window.Audio;
window.Audio = function (src) { window.__audioMade.push(String(src || '').slice(0, 30)); return new A(src); };
window.Audio.prototype = A.prototype;
"""
checks, errs = {}, []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 844, 'height': 390})
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.add_init_script(INIT)
    pg.goto(url + '?notitle'); pg.wait_for_function("typeof app!=='undefined' && app.mode==='globe'", timeout=180000)
    pg.mouse.click(422, 200); pg.wait_for_timeout(300)
    pg.evaluate("SoundStudio.unlock()")
    pg.wait_for_function("SoundStudio.ready", timeout=20000)
    keys = pg.evaluate("Object.keys(SoundStudio.voicePlayers)")
    checks['has_voice_clips'] = len(keys) >= 20
    made = pg.evaluate("window.__audioMade.filter((s) => s.startsWith('data:audio'))")
    checks['no_audio_element_per_clip'] = len(made) == 0
    checks['clips_are_not_media_elements'] = pg.evaluate("Object.values(SoundStudio.voicePlayers).every((v) => !(v instanceof HTMLMediaElement))")
    decoded = False
    try:
        pg.wait_for_function("Object.values(SoundStudio.voicePlayers).every((v) => v.buffer)", timeout=20000); decoded = True
    except Exception: pass
    checks['all_clips_decode'] = decoded
    r = pg.evaluate("""() => {
      SoundStudio.muted = false; SoundStudio.sfxOn = true;
      const k = 'fe_keep_pushing', v = SoundStudio.voicePlayers[k];
      const ok = SoundStudio.playVoiceClip(k, 0.9, true, { role: 'female', text: 'x' });
      const playing = !v.paused, dur = v.duration, vol = v.volume;
      TourScope.newRun();
      return { ok, playing, dur, vol, stopped: v.paused, busy: SoundStudio.voiceBusyUntilMs };
    }""")
    checks['clip_plays'] = bool(r['ok'] and r['playing'])
    checks['clip_reports_duration'] = isinstance(r['dur'], (int, float)) and r['dur'] > 0.3
    checks['clip_volume_set'] = abs(r['vol'] - 0.9) < 1e-6
    checks['run_boundary_stops_clip'] = bool(r['stopped']) and r['busy'] == 0
    b.close()
checks['no_page_errors'] = not errs
print(json.dumps({'checks': checks, 'errors': errs[:5]}, indent=1))
sys.exit(0 if all(checks.values()) else 1)
