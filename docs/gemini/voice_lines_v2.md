# GlobeRun 음성 대사 요청 v2 (제미나이)

게임 쪽 연결은 끝나 있습니다. 아래 파일을 넣고 매니페스트에 등록하면 바로 재생됩니다.

## 규칙

- 녹음 언어는 영어(en 열)입니다. 한국어(ko 열)는 게임 자막에 쓰니 매니페스트에 그대로 넣어 주세요.
- 목소리: 에코 = Kore, 타이탄 = Fenrir, 내레이터 = Charon. 기존 클립과 같은 목소리입니다.
- 에코 대사는 기존 무전 필터, 음량은 -14 LUFS로 기존 클립에 맞춥니다. 끝부분이 잘리지 않게 해 주세요.
- 타이탄은 낮고 느리게, 얼음 공간의 잔향을 살짝 넣습니다. tour_5, tour_9, tour_14는 혼선처럼 잡음을 약간 섞습니다.
- ending_thanks는 무전 필터 없이 부드럽게 녹음합니다.
- 파일 이름: assets/voice/<key>_0.mp3 (24 kHz 모노, 48 kbps, 기존 클립과 같은 형식)
- 매니페스트 assets/voice/manifest.json에 "<key>": [{"en": ..., "ko": ..., "dur": 실제 길이(초)}] 형식으로 추가합니다.
- 같은 내용을 기계가 읽기 쉽게 docs/gemini/voice_lines_v2.json에도 넣어 두었습니다.

## 대사 목록 (43개)

| key | 화자(목소리) | en (녹음) | ko (자막) | 연출 |
|---|---|---|---|---|
| mission | narrator (Charon) | Fifteen cities. Fifteen monsters. Ram them down, take back every Core shard, and face the Titan in Antarctica. | 15개 도시, 15마리 괴물. 들이받아 쓰러뜨리고 코어 조각을 모두 되찾아, 남극의 타이탄과 맞서라. | opening mission card, calm and clear |
| tour_1 | echo (Kore) | First shard recovered! The Core reacted the moment you touched it. | 첫 번째 조각 회수! 조각에 손이 닿자마자 코어가 반응했어요. | radio after a new shard |
| tour_2 | echo (Kore) | Two shards. Every monster you stop gives a city its landmark back. | 조각 두 개. 괴물을 멈출 때마다 도시의 상징물이 제자리로 돌아와요. | radio after a new shard |
| tour_4 | echo (Kore) | The shards grow colder the more of them we hold. Keep moving. | 조각이 모일수록 점점 차가워져요. 멈추지 말아요. | radio after a new shard |
| tour_5 | titan (Fenrir) | ...Little racer. Gather my shards if you like. They will lead you to me. | ...작은 레이서여. 내 조각을 모아 보아라. 결국 그 조각이 너를 내게 데려올 것이다. | radio after a new shard (intercepted, heavy and slow, a little static) |
| tour_6 | echo (Kore) | That voice came from Antarctica. Whatever it is, it knows about you now. | 방금 그 목소리, 남극에서 왔어요. 그게 뭐든 이제 당신을 알아요. | radio after a new shard |
| tour_8 | echo (Kore) | Eight shards. The signal from the south is getting stronger. | 조각 여덟 개. 남쪽에서 오는 신호가 점점 강해지고 있어요. | radio after a new shard |
| tour_9 | titan (Fenrir) | You are fast. I have seen enough. Soon I will come to see you myself. | 빠르구나. 충분히 지켜보았다. 곧 내가 직접 너를 보러 가겠다. | radio after a new shard (intercepted, heavy and slow, a little static) |
| tour_10 | echo (Kore) | Racer, it is moving. Stay sharp out there. | 레이서, 그게 움직이기 시작했어요. 정신 바짝 차려요. | radio after a new shard |
| tour_12 | echo (Kore) | You outran the Titan itself. Three more shards and we can face it. | 타이탄에게서 살아 돌아왔어요. 조각 세 개만 더 모으면 맞설 수 있어요. | radio after a new shard |
| tour_13 | echo (Kore) | Two left. The Core is almost whole again. | 두 개 남았어요. 코어가 거의 다 모였어요. | radio after a new shard |
| tour_14 | titan (Fenrir) | One shard left. Come to the ice, racer. I will be waiting. | 조각 하나 남았구나. 얼음으로 오라, 레이서여. 기다리고 있겠다. | radio after a new shard (intercepted, heavy and slow, a little static) |
| tour_15 | echo (Kore) | All fifteen! The Core is whole. Next stop: Antarctica. | 열다섯 개 전부! 코어가 다 모였어요. 다음 목적지는 남극이에요. | radio after a new shard |
| hint_ram | echo (Kore) | Ram it! Drive straight into the monster! | 들이받아요! 괴물에게 그대로 돌진해요! | first-time hint, urgent |
| hint_dash | echo (Kore) | Gauge is up. Double tap and hold to dash! | 게이지가 찼어요. 두 번 누르고 꾹, 대시! | first-time hint |
| hint_dodge | echo (Kore) | Incoming! Tap a direction twice to roll! | 공격이 와요! 방향을 두 번 눌러 굴러요! | first-time hint, urgent |
| hint_skill | echo (Kore) | Full gauge! Dash now and unleash your skill! | 게이지 MAX! 지금 대시하면 기술이 나가요! | first-time hint, excited |
| desperate | echo (Kore) | Ten seconds! It's running for its life. Don't let it go! | 10초 남았어요! 필사적으로 도망쳐요. 놓치지 마요! | last 10 s of a chase, tense |
| esc_spikes | echo (Kore) | Ice spikes! Get out of the red circles! | 얼음 가시! 빨간 원에서 벗어나요! | Titan escape stage |
| esc_roar | echo (Kore) | Frost roar! Jump or roll through it! | 냉기 포효! 점프하거나 굴러서 넘겨요! | Titan escape stage |
| duel_start | narrator (Charon) | No music. No crowd. Only the wind... and the two of them. | 음악도, 관중도 없다. 바람 소리와 둘뿐. | final duel standoff, slow, western style |
| duel_armor | echo (Kore) | That's solid armor. Hit the red weak points! | 단단한 갑옷이에요. 빨간 약점을 노려요! | final duel |
| duel_moved | echo (Kore) | The weak point moved. Find it again! | 약점이 옮겨 갔어요. 다시 찾아요! | final duel |
| duel_break | echo (Kore) | Weak point destroyed! Keep going! | 약점 파괴! 계속 가요! | final duel |
| duel_allbroken | echo (Kore) | That's all of them! Something's happening... | 전부 부쉈어요! 뭔가 일어나고 있어요... | final duel, before a transformation |
| duel_phase2 | titan (Fenrir) | You crack my ice... Then I will become the glacier itself! | 내 얼음을 깨뜨렸구나... 그렇다면 빙하 그 자체가 되어 주마! | final duel, transformation 2, angry |
| duel_phase3 | titan (Fenrir) | Absolute zero. Nothing moves here but me. | 절대영도. 여기서 움직이는 건 나뿐이다. | final duel, final form, cold and quiet |
| duel_charge | echo (Kore) | It's charging! Get out of the red line! | 돌진해요! 빨간 선에서 벗어나요! | final duel |
| duel_open | echo (Kore) | It missed! It's wide open, hit it now! | 빗나갔어요! 빈틈이에요, 지금 쳐요! | final duel |
| ending_thanks | echo (Kore) | Thank you, racer. The world is warm again... because of you. | 고마워요, 레이서. 당신 덕분에 세상이 다시 따뜻해졌어요. | after the credits, soft and warm, no radio filter |
| ev_seoul-gwanghwamun | echo (Kore) | Fire arrows from the sky! Stay out of the red circles! | 하늘에서 신기전 화살비예요! 빨간 원을 피해요! | city signature event, urgent radio |
| ev_busan-haeundae | echo (Kore) | Sea gale! The wind's pushing you, steer against it! | 해풍 돌풍이에요! 바람 반대쪽으로 조향해요! | city signature event, urgent radio |
| ev_tokyo-minato | echo (Kore) | Blackout! Follow its glowing eyes! | 정전이에요! 괴물의 눈빛을 쫓아가요! | city signature event, urgent radio |
| ev_shanghai-bund | echo (Kore) | Fireworks are coming down! Dodge them! | 불꽃이 떨어져요! 피해요! | city signature event, urgent radio |
| ev_paris-eiffel | echo (Kore) | Fog on the Seine. Use your minimap! | 센강에 안개가 꼈어요. 미니맵을 봐요! | city signature event, urgent radio |
| ev_london-westminster | echo (Kore) | Downpour! The roads are slick, ease into the turns! | 폭우예요! 길이 미끄러우니 코너는 부드럽게! | city signature event, urgent radio |
| ev_nyc-manhattan | echo (Kore) | Gusts between the towers! Hold your line! | 빌딩 사이 돌풍이에요! 라인을 지켜요! | city signature event, urgent radio |
| ev_rome-colosseum | echo (Kore) | Catapults! Rocks incoming! | 투석기예요! 돌이 날아와요! | city signature event, urgent radio |
| ev_san-francisco-gg | echo (Kore) | The fog's rolling in over the bridge. Watch the minimap! | 금문교에 해무가 몰려와요. 미니맵을 봐요! | city signature event, urgent radio |
| ev_singapore-marina | echo (Kore) | Tropical squall! Careful, it's slippery! | 열대 스콜이에요! 미끄러우니 조심해요! | city signature event, urgent radio |
| ev_cape-town | echo (Kore) | The Cape Doctor's blowing! Steer against the wind! | 테이블마운틴 돌풍이에요! 바람 반대로 조향해요! | city signature event, urgent radio |
| ev_rio-copacabana | echo (Kore) | It's carnival! Keep chasing through the confetti! | 카니발이에요! 꽃가루 사이로 계속 쫓아가요! | city signature event, urgent radio |
| ev_sydney-harbour | echo (Kore) | Boomerangs! Stay out of the blue circles! | 부메랑이 날아와요! 파란 원을 피해요! | city signature event, urgent radio |
