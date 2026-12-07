"""Generate GlobeRun HQ radio voice clips with Kokoro (sherpa-onnx), verify each one
with ASR, and write processed mp3 files plus assets/voice/manifest.json.

Usage: python3 tools/voice/gen_voice.py [key_prefix] [--from-dir DIR_OF_WAVS]
Models are expected in $TTS_DIR (default /home/claude/tts):
  kokoro-multi-lang-v1_0/  (TTS, speaker 21 = bf_emma)
  sherpa-onnx-sense-voice-*/ (ASR check)
"""
import os, sys, re, json, glob, subprocess, difflib
import numpy as np, soundfile as sf, sherpa_onnx as s
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lines import LINES

TTS = os.environ.get('TTS_DIR', '/home/claude/tts')
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'voice')
TMP = '/tmp/gr_voice'
SID = int(os.environ.get('HQ_SID', '21'))
os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)

K = TTS + '/kokoro-multi-lang-v1_0/'
tts = s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(kokoro=s.OfflineTtsKokoroModelConfig(
  model=K + 'model.onnx', voices=K + 'voices.bin', tokens=K + 'tokens.txt', data_dir=K + 'espeak-ng-data',
  dict_dir=K + 'dict', lexicon=K + 'lexicon-us-en.txt,' + K + 'lexicon-gb-en.txt'), num_threads=2, provider='cpu')))
V = glob.glob(TTS + '/sherpa-onnx-sense-voice*/')[0]
asr = s.OfflineRecognizer.from_sense_voice(model=V + 'model.int8.onnx', tokens=V + 'tokens.txt', use_itn=False, language='en', num_threads=2)

WORDNUM = {'thirty': '30', 'fifteen': '15', 'ten': '10', 'five': '5', 'three': '3', 'two': '2', 'one': '1'}

def norm(t):
  t = ' '.join(re.sub(r"[^a-z0-9' ]", ' ', t.lower()).split())
  return ' '.join(WORDNUM.get(w, w) for w in t.split())

def urgency(en):
  # Short shouted lines get a faster read; calm lines stay near normal pace.
  if en.count('!') >= 1 and len(en) < 40: return 1.18
  if '!' in en: return 1.12
  return 1.04

def main(prefix='', from_dir=None):
  mp = os.path.join(OUT, 'manifest.json')
  manifest = json.load(open(mp)) if os.path.exists(mp) else {}
  low = []
  for key, variants in LINES.items():
    if prefix and not key.startswith(prefix): continue
    clips = []
    for i, (en, ko) in enumerate(variants):
      base = urgency(en); best = None
      if from_dir:
        # Externally recorded take (e.g. tools/voice/gemini_voice.py): verify only, no resynthesis.
        src = os.path.join(from_dir, f'{key}_{i}.wav')
        if not os.path.exists(src):
          print('missing', src); continue
        x, sr = sf.read(src, dtype='float32')
        if x.ndim > 1: x = x.mean(1)
        st = asr.create_stream(); st.accept_waveform(sr, x); asr.decode_stream(st)
        hyp = st.result.text
        best = (difflib.SequenceMatcher(None, norm(en), norm(hyp)).ratio(), x, sr, hyp)
      for sp in (() if from_dir else (base, base * 0.95, base * 1.05)):
        a = tts.generate(en, sid=SID, speed=sp)
        x = np.array(a.samples, dtype=np.float32); sr = a.sample_rate
        st = asr.create_stream(); st.accept_waveform(sr, x); asr.decode_stream(st)
        hyp = st.result.text
        sc = difflib.SequenceMatcher(None, norm(en), norm(hyp)).ratio()
        if not best or sc > best[0]: best = (sc, x, sr, hyp)
        if sc >= 0.92: break
      sc, x, sr, hyp = best
      raw = f'{TMP}/{key}_{i}.wav'; sf.write(raw, x, sr)
      out = os.path.join(OUT, f'{key}_{i}.mp3')
      # Radio chain: trim silence, band-limit, light grit, hard compression, loudness.
      af = ('silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
            'highpass=f=260,lowpass=f=4800,equalizer=f=1800:t=q:w=1.2:g=5,'
            'asoftclip=type=tanh:threshold=0.6,acompressor=threshold=-22dB:ratio=5:attack=3:release=60:makeup=2,'
            'loudnorm=I=-14:TP=-1.2:LRA=6,apad=pad_dur=0.05')
      subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw, '-af', af, '-ar', '24000', '-ac', '1',
                      '-c:a', 'libmp3lame', '-b:a', '48k', out], check=True)
      dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out],
                                 capture_output=True, text=True).stdout.strip() or 0)
      clips.append({'en': en, 'ko': ko, 'dur': round(dur, 2)})
      print(f'{sc:.2f} {key}_{i} | {en} | {hyp}', flush=True)
      if sc < 0.85: low.append((round(sc, 2), key, i, en, hyp))
    manifest[key] = clips
  json.dump(manifest, open(mp, 'w'), ensure_ascii=False, indent=1)
  print('LOW SCORE:', len(low))
  for r in low: print('  ', r)

if __name__ == '__main__':
  args = sys.argv[1:]
  fd = None
  if '--from-dir' in args:
    k = args.index('--from-dir'); fd = args[k + 1]; del args[k:k + 2]
  main(args[0] if args else '', fd)
