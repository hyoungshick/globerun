# GlobeRun 음성 대사 요청 v5 (제미나이): 엔딩 문장과 최종 결전 경고

최종 결전에서 빨간 원과 빨간 선 표시가 사라지고 실제 공격 동작(웅크림, 그림자, 헛도는 바퀴)을 보고 피하도록 바뀌었습니다. 그래서 빨간 선이나 원을 말하는 기존 대사 세 개를 다시 녹음해야 합니다. 엔딩 두 번째 장면의 문장도 바뀌었고, 마지막 일격 연출에 새 대사가 하나 들어갑니다.
게임 쪽 연결은 main에 이미 되어 있습니다. 해당 키는 매니페스트에서 빠져 있어 지금은 음성 없이 자막만 나옵니다.

## 작업 방법

- main에서 voice/v5 브랜치를 만들어 작업하고 같은 브랜치에 커밋, 푸시해 주세요. main에는 직접 푸시하지 않습니다.
- 녹음 언어는 영어(en 열)입니다. 한국어(ko 열)는 자막용이니 매니페스트에 그대로 넣어 주세요.
- 목소리와 처리는 이전과 같습니다. 에코 = Kore(기존 무전 필터), 내레이터 = Charon. -14 LUFS, 끝부분 잘리지 않게.
- 파일: assets/voice/<key>_0.mp3 (24 kHz 모노, 48 kbps). story_ed2, duel_charge, duel_rain, duel_turn은 기존 파일을 덮어씁니다.
- 매니페스트 assets/voice/manifest.json에 "<key>": [{"en": ..., "ko": ..., "dur": 실제 길이(초)}] 형식으로 다시 넣습니다.
- 끝나면 node scripts/build.js를 실행해 index.html과 sw.js를 다시 만든 뒤 함께 커밋해 주세요.
- 같은 내용이 docs/gemini/voice_lines_v5.json에도 있습니다.

## 대사 목록 (5개)

| key | 화자(목소리) | en (녹음) | ko (자막) | 연출 |
|---|---|---|---|---|
| story_ed2 | narrator (Charon) | Freed from the Core, the monsters became the guardians of their cities again. | 코어에서 풀려난 몬스터들은 다시 자기 도시를 지키는 수호자가 되었다. | ending story, second panel, calm and warm, re-record (replaces the old line about landmarks coming home) |
| duel_charge | echo (Kore) | It's crouching to charge! Get out of its way! | 웅크렸어요, 돌진해요! 옆으로 비켜요! | final duel, the Titan crouches before a charge, urgent, re-record (old line mentioned a red line) |
| duel_rain | echo (Kore) | Icicles falling! Watch for their shadows! | 고드름이 떨어져요! 그림자를 피해요! | final duel, icicles start falling, urgent, re-record (old line mentioned red circles) |
| duel_turn | echo (Kore) | It's spinning its wheels! Get out of its way! | 바퀴를 헛돌려요! 옆으로 비켜요! | final duel, the ice car spins its wheels before charging, urgent, re-record (old line mentioned a red line) |
| duel_last | echo (Kore) | Now, racer! Every shard you gathered is with you. Ram it! | 지금이에요, 레이서! 모은 조각이 전부 함께해요. 들이받아요! | final duel, last blow: everything goes quiet, shards of light gather around the player's car, determined and moved, not shouting |
