# Task: re-record the HQ (mission control) voice lines with Gemini TTS

This file is the brief for an agent (or a person) replacing the HQ radio voice in GlobeRun.

## What exists

| Path | What it is |
| --- | --- |
| `tools/voice/lines.py` | The script. `LINES[key] = [(english_line, korean_subtitle), ...]`. 86 lines. Audio is English only; the Korean text is only a subtitle. |
| `assets/voice/<key>_<n>.mp3` | The current clips (made with Kokoro TTS). `<n>` is the index of the variant in `LINES[key]`, starting at 0. |
| `assets/voice/manifest.json` | `{ key: [ { "en", "ko", "dur" }, ... ] }`. The game reads this to pick a variant and show the subtitle. `dur` is the clip length in seconds. |
| `tools/voice/gemini_voice.py` | Generates every line with Gemini TTS into `gemini_voice_out/<key>_<n>.wav`, with the voice direction and a mood per line group already written in. |
| `tools/voice/gen_voice.py --from-dir DIR` | Applies the radio filter and loudness to WAVs in `DIR`, checks each against its text with speech recognition, writes `assets/voice/*.mp3` and `manifest.json`. Needs local sherpa-onnx models; if you cannot run it, use the ffmpeg step below instead. |

Do not touch anything else. The existing caster (`mc_*`) and co-driver (`fe_*`, `vo_*`) clips live inside `src/01b_gemini_audio_assets.js` and stay as they are.

## Steps

1. Audition first. Generate only `t10,close,win_clutch,lose_near` with two or three prebuilt voices and pick one:
   `python tools/voice/gemini_voice.py --only t10,close,win_clutch,lose_near --voice <Name> --out audition_<Name>`
2. Generate everything with the chosen voice: `python tools/voice/gemini_voice.py --voice <Name>`.
   It skips files that already exist, so it can be re-run after rate limits.
3. Listen to every file. Re-generate any take that changes the words, adds words, laughs or sounds flat
   (delete the WAV and run step 2 again). The words must match `lines.py` exactly.
4. Convert each `gemini_voice_out/<key>_<n>.wav` to `assets/voice/<key>_<n>.mp3` with exactly this chain
   (it trims silence, adds the radio colour and sets loudness):
   ```
   ffmpeg -y -i IN.wav -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=260,lowpass=f=4800,equalizer=f=1800:t=q:w=1.2:g=5,asoftclip=type=tanh:threshold=0.6,acompressor=threshold=-22dB:ratio=5:attack=3:release=60:makeup=2,loudnorm=I=-14:TP=-1.2:LRA=6,apad=pad_dur=0.05" -ar 24000 -ac 1 -c:a libmp3lame -b:a 48k OUT.mp3
   ```
5. In `assets/voice/manifest.json`, update only the `dur` of each replaced clip (seconds, two decimals, from `ffprobe`).
   Keep every key, the order of variants, and the `en` and `ko` texts unchanged.
6. Do not edit `index.html` or `sw.js` by hand. If Node is available run `npm run build` (it refreshes the service-worker cache list); otherwise leave it and say so.
7. Commit only `assets/voice/*` (and the rebuilt `index.html`/`sw.js` if step 6 ran) on a new branch, open a pull request, and state the voice name and model used.

## Acceptance

- 86 mp3 files, names unchanged, every key in `manifest.json` still present.
- Words match `lines.py` exactly; no clipping; each clip starts within 50 ms of speech.
- Countdown lines (`count3`, `count2`, `count1`, `countgo`) are each under 1 second.
