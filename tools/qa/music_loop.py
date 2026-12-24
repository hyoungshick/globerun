"""Music playback check: a loop wraps without a gap, a city change crossfades without silence, and the
Antarctic final and the ending play their remastered tracks.

Records the music bus (a ScriptProcessor tap) while
  1. the 16 s embedded coastal loop plays across its wrap point (about 19 s of audio), and
  2. the city changes from Seoul to Paris while the music plays.
For each it reports the longest run of near-silence (|x| < 1e-4) and the quietest 50 ms window.
Run against a local server: python3 tools/qa/music_loop.py [base url]
"""
import json, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8080/index.html'
JS = r"""
async () => {
  const S = SoundStudio; S.unlock();
  await new Promise(r => setTimeout(r, 1500));
  const ctx = S.ctx, sr = ctx.sampleRate;
  const tap = ctx.createScriptProcessor(4096, 2, 2), sink = ctx.createGain(); sink.gain.value = 0;
  let rec = null;
  tap.onaudioprocess = (e) => { if (rec) rec.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  S.musicBus.connect(tap); tap.connect(sink).connect(ctx.destination);
  const record = async (ms) => { rec = []; await new Promise(r => setTimeout(r, ms)); const out = rec; rec = null;
    const n = out.reduce((a, b) => a + b.length, 0), x = new Float32Array(n); let o = 0; for (const b of out) { x.set(b, o); o += b.length; } return x; };
  const stats = (x) => { let run = 0, longest = 0; for (const v of x) { if (Math.abs(v) < 1e-4) { run++; longest = Math.max(longest, run); } else run = 0; }
    const w = Math.round(sr * 0.05); let minDb = 0; for (let i = 0; i + w <= x.length; i += w) { let s = 0; for (let k = i; k < i + w; k++) s += x[k] * x[k]; minDb = Math.min(minDb, 10 * Math.log10(s / w + 1e-12)); }
    return { sec: +(x.length / sr).toFixed(1), longestSilenceMs: +(1000 * longest / sr).toFixed(1), quietest50msDb: +minDb.toFixed(1) }; };
  const out = { deck: !!(S.audioEl && S.audioEl.isDeck) };
  S.bgmOn = true; S.muted = false; S.silenceBgm = false; S.switchBgmMode('combat');
  // 1. a 16 s loop across its wrap
  S._cityMusic = null; S.activeBgmAssetKey = null;
  S.setCityBgmProfile({ id: 'busan-haeundae' });
  S._ensureBgmPlaying();
  await new Promise(r => setTimeout(r, 1200));
  out.loopWrap = stats(await record(19000));
  // 2. a city change while playing (the manifest tracks)
  await new Promise((res) => { S.loadCityMusicManifest(); const t0 = Date.now(); (function w() { if (S._cityMusic || Date.now() - t0 > 4000) res(); else setTimeout(w, 100); })(); });
  S.setCityBgmProfile({ id: 'seoul-gwanghwamun' }); await new Promise(r => setTimeout(r, 2500));
  const p = record(5000); await new Promise(r => setTimeout(r, 500)); S.setCityBgmProfile({ id: 'paris-eiffel' });
  out.cityChange = stats(await p);
  out.finalSrc = (S.setCityBgmProfile({ id: 'antarctica-final' }), String(S.audioEl.src).split('/').pop());
  out.endingSrc = String(S.endingAudioEl.src).slice(0, 40).split('/').pop();
  return out;
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(3000)
    pg.evaluate("localStorage.setItem('globerun_training_v1','1'); localStorage.setItem('globerun_coach_v1','1'); window.__qaSkipFlow = true; window.__qaSkipPick = true")
    pg.mouse.click(5, 5)
    r = pg.evaluate(JS)
    r['errors'] = errors[:5]
    print(json.dumps(r, indent=1))
    b.close()
