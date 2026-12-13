# GlobeRun 음성 대사 요청 v3 (제미나이): 남극 최종 결전 개편

최종 결전에서 약점 개념을 없애고, 얼음 갑옷 파괴 후 변신, 냉기 광선과 고드름 폭격 공격, 빙판 미끄러짐을 넣었습니다.
게임 쪽 연결은 이 브랜치(voice/duel-v3)에 이미 되어 있습니다. 파일을 넣고 매니페스트에 등록하면 바로 재생됩니다.

## 작업 방법

- 이 브랜치 voice/duel-v3에서 작업하고 같은 브랜치에 커밋, 푸시해 주세요. main에는 직접 푸시하지 않습니다.
- 녹음 언어는 영어(en 열)입니다. 한국어(ko 열)는 자막용이니 매니페스트에 그대로 넣어 주세요.
- 목소리와 처리 방식은 v2와 같습니다: 에코 = Kore, 기존 무전 필터, -14 LUFS, 끝부분 잘리지 않게.
- 파일: assets/voice/<key>_0.mp3 (24 kHz 모노, 48 kbps)
- 매니페스트 assets/voice/manifest.json에 "<key>": [{"en": ..., "ko": ..., "dur": 실제 길이(초)}] 형식으로 추가합니다.
- duel_allbroken은 기존 키를 새 대사로 다시 녹음해 덮어씁니다 (기존 대사는 약점 얘기라 맞지 않음).
- 더 이상 쓰지 않는 duel_armor, duel_moved, duel_break 세 키는 매니페스트와 파일에서 지워 주세요.
- 끝나면 node scripts/build.js를 실행해 index.html과 sw.js를 다시 만든 뒤 함께 커밋해 주세요.
- 같은 내용이 docs/gemini/voice_lines_v3.json에도 있습니다.

## 대사 목록 (9개)

| key | 화자(목소리) | en (녹음) | ko (자막) | 연출 |
|---|---|---|---|---|
| duel_ram | echo (Kore) | No weak spots this time. Just ram it, and knock that ice armor off! | 이번엔 약점 같은 거 없어요. 그냥 들이받아서 얼음 갑옷을 벗겨 내요! | final duel, first second of the fight, urgent but confident |
| duel_ice | echo (Kore) | It's sheet ice! Turn early, you'll slide! | 빙판이에요! 미끄러지니까 일찍 꺾어요! | final duel, first time the racer slides, quick warning |
| duel_crack | echo (Kore) | Its armor's cracking! Keep hitting it! | 갑옷에 금이 가요! 계속 들이받아요! | final duel, a slab of armor breaks off, excited |
| duel_allbroken | echo (Kore) | The armor's shattered! Wait... something's happening. | 갑옷이 산산조각 났어요! 잠깐... 뭔가 이상해요. | final duel, armor fully broken, excited then uneasy (replaces the old weak-point line) |
| duel_split | echo (Kore) | It's splitting apart! Don't let up! | 몸이 갈라지고 있어요! 몰아붙여요! | final duel second form, body cracking, intense |
| duel_beam | echo (Kore) | Frost beam! Keep moving, run around it! | 냉기 광선이에요! 멈추지 말고 옆으로 돌아요! | final duel, beam charging, urgent |
| duel_rain | echo (Kore) | Icicles falling! Get out of the red circles! | 고드름이 떨어져요! 빨간 원에서 벗어나요! | final duel, icicle storm, urgent |
| duel_spent | echo (Kore) | It's worn out! Ram it now! | 지쳤어요! 지금 들이받아요! | final duel, after the beam ends, eager |
| duel_bonus | echo (Kore) | Clean hit! Strike it when it's open! | 제대로 들어갔어요! 빈틈일 때 치면 더 세요! | final duel, hit during an opening, pleased |
