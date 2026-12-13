# GlobeRun 음성 대사 요청 v4 (제미나이): 최종 결전 2형태

최종 결전의 2형태가 바뀌었습니다. 빙하 갑옷이 깨지면 타이탄의 심장이 작은 얼음 자동차(빙하의 심장)로 튀어나와 도망치고, 얼음 지뢰를 떨어뜨리며, 가끔 돌아서 돌진합니다.
게임 쪽 연결은 이 브랜치(voice/duel-v4)에 이미 되어 있습니다.

## 작업 방법

- 이 브랜치 voice/duel-v4에서 작업하고 같은 브랜치에 커밋, 푸시해 주세요. main에는 직접 푸시하지 않습니다.
- 녹음 언어는 영어(en 열)입니다. 한국어(ko 열)는 자막용이니 매니페스트에 그대로 넣어 주세요.
- 목소리와 처리는 v2, v3과 같습니다. 에코 = Kore(기존 무전 필터), 타이탄 = Fenrir(낮고 느리게, 얼음 공간 잔향). -14 LUFS, 끝부분 잘리지 않게.
- 파일: assets/voice/<key>_0.mp3 (24 kHz 모노, 48 kbps)
- 매니페스트 assets/voice/manifest.json에 "<key>": [{"en": ..., "ko": ..., "dur": 실제 길이(초)}] 형식으로 넣습니다.
- duel_phase2는 기존 키를 새 대사로 다시 녹음해 덮어씁니다 (기존 대사는 빙하 그 자체가 된다는 내용이라 자동차 형태와 맞지 않음).
- 끝나면 node scripts/build.js를 실행해 index.html과 sw.js를 다시 만든 뒤 함께 커밋해 주세요.
- 같은 내용이 docs/gemini/voice_lines_v4.json에도 있습니다.

## 대사 목록 (4개)

| key | 화자(목소리) | en (녹음) | ko (자막) | 연출 |
|---|---|---|---|---|
| duel_phase2 | titan (Fenrir) | You crack my ice... Then my heart will run you down itself! | 내 얼음을 깨뜨렸구나... 그렇다면 내 심장이 직접 너를 쫓아가 주마! | final duel, the armor has just shattered, angry, re-record (replaces the old line about becoming the glacier) |
| duel_core | echo (Kore) | That's its heart! It's a car now. Chase it down and ram it! | 저게 녀석의 심장이에요! 이제 차예요. 쫓아가서 들이받아요! | final duel, the ice car has just burst out, urgent |
| duel_mine | echo (Kore) | It's dropping ice mines! Steer around the blinking ones! | 얼음 지뢰를 떨어뜨려요! 깜빡이는 건 피해서 달려요! | final duel, first mines behind the ice car |
| duel_turn | echo (Kore) | It's turning on you! Get off the red line! | 돌아서 달려들어요! 빨간 선에서 비켜요! | final duel, the ice car spins round to charge, urgent |
