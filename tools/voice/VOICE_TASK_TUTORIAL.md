# Task: record the new tutorial voice lines with Gemini TTS

Same pipeline and voice as `VOICE_TASK.md` (voice **Kore**). Only these keys are new or changed; leave every other clip alone.

| Key | Variants | English (spoken) | Korean (subtitle) |
| --- | --- | --- | --- |
| `tut_welcome` | 1 (re-record) | Welcome to the tutorial. One move at a time. | 튜토리얼입니다. 하나씩 차근차근 익혀요. |
| `tut_skill2` | 1 (new) | Hold left and right together, then hit the red button. That is your skill. | 왼쪽과 오른쪽을 함께 누른 채 빨간 버튼. 그게 스킬이에요. |
| `tut_side` | 1 (new) | Tap one direction twice, fast. Side dash! | 한쪽 방향을 빠르게 두 번. 측면 대시! |
| `tut_dash2` | 1 (new) | Double tap the red button and hold. Dash into the target! | 빨간 버튼을 두 번 누르고 유지. 대시로 표적을 들이받아요! |
| `tut_solo` | 3 (new) | Now on your own. / Again, no help this time. / Your turn. Do it again. | 이번엔 혼자서. / 한 번 더, 이번엔 혼자서. / 이제 직접 해 봐요. |
| `tut_monster` | 1 (new) | Here it comes. Ram it down! | 몬스터 등장! 들이받아 쓰러뜨려요! |

The texts are already in `tools/voice/lines.py`.

## Steps

1. `python tools/voice/gemini_voice.py --voice Kore --only tut_welcome,tut_skill2,tut_side,tut_dash2,tut_solo,tut_monster`
   (delete `gemini_voice_out/tut_welcome_0.wav` first if it exists, so it is re-recorded).
2. Listen to each take; the words must match exactly. Re-generate any that add, drop or change words.
3. Convert each WAV to `assets/voice/<key>_<n>.mp3` with the ffmpeg chain in `VOICE_TASK.md` step 4.
4. In `assets/voice/manifest.json`: replace the `tut_welcome` entry's `en`, `ko` and `dur`, and add the five new keys
   with `{ "en", "ko", "dur" }` per variant in the order above (`dur` in seconds, two decimals, from `ffprobe`).
5. Run `npm run build`, commit `assets/voice/*`, `index.html` and `sw.js` on a new branch, and open a pull request.

The game already calls these keys. Until the clips exist it stays silent for them (`tut_dash2` falls back to the old `tut_dash` clip, the monster line to `warning`).
